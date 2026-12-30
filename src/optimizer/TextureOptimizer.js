// src/optimizer/TextureOptimizer.js
// Non-destructive Texture Optimizer: OffscreenCanvas / Canvas POT resizing,
// pixel alpha inspection, WebP/JPEG transcoding, and duplicate texture deduplication.

import * as THREE from 'three';
import {
  MATERIAL_TEXTURE_SLOTS,
  getTextureDimensions,
  estimateTextureVramBytes
} from './SceneMetricsCollector.js';

function nearestPowerOfTwoCapped(value, maxSize) {
  const capped = Math.min(Math.max(16, value), maxSize);
  let pot = 16;
  while (pot * 2 <= capped) {
    pot *= 2;
  }
  // Choose closest POT without exceeding maxSize
  if (pot * 2 <= maxSize && Math.abs(capped - pot * 2) < Math.abs(capped - pot)) {
    pot *= 2;
  }
  return Math.min(maxSize, pot);
}

function createCanvas2D(width, height) {
  if (typeof OffscreenCanvas !== 'undefined') {
    try {
      const oc = new OffscreenCanvas(width, height);
      const ctx = oc.getContext('2d', { willReadFrequently: true });
      if (ctx) return { canvas: oc, ctx, isOffscreen: true };
    } catch {
      // Fallback to HTMLCanvasElement
    }
  }
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (ctx) return { canvas: c, ctx, isOffscreen: false };
  }
  return null;
}

/**
 * Scans canvas pixels to determine if any pixel uses real transparency (alpha < 252).
 * Safely catches tainted CORS canvas errors and assumes alpha may be present.
 */
function detectUsesAlpha(ctx, width, height) {
  try {
    const imgData = ctx.getImageData(0, 0, width, height).data;
    // Sample stride for fast scanning on 2K/4K images while staying thorough
    const pixelCount = width * height;
    const step = pixelCount > 262144 ? 4 : 1;
    for (let p = 0; p < pixelCount; p += step) {
      if (imgData[p * 4 + 3] < 252) {
        return true;
      }
    }
    return false;
  } catch {
    // Tainted cross-origin texture: cannot inspect pixels safely
    return true;
  }
}

/**
 * Computes a lightweight content fingerprint for deduplicating identical textures.
 */
function computeTextureFingerprint(texture, ctx, width, height) {
  const img = texture.image || texture.source?.data;
  const srcKey = typeof img?.currentSrc === 'string' && img.currentSrc
    ? img.currentSrc
    : (typeof img?.src === 'string' && img.src ? img.src : '');

  let pixelHash = '';
  if (ctx) {
    try {
      const data = ctx.getImageData(0, 0, Math.min(32, width), Math.min(32, height)).data;
      let h = 2166136261;
      for (let i = 0; i < data.length; i += 4) {
        h ^= data[i]; h = Math.imul(h, 16777619);
        h ^= data[i + 1]; h = Math.imul(h, 16777619);
        h ^= data[i + 2]; h = Math.imul(h, 16777619);
        h ^= data[i + 3]; h = Math.imul(h, 16777619);
      }
      pixelHash = (h >>> 0).toString(16);
    } catch {
      pixelHash = '';
    }
  }

  return `${srcKey || pixelHash || texture.uuid}|${width}x${height}|${texture.colorSpace || ''}|${texture.flipY ? 1 : 0}`;
}

/**
 * Encodes a 2D canvas into an HTMLImageElement (or falls back to the canvas itself)
 * using the requested format ('webp' | 'jpeg' | 'keep') and quality.
 */
async function transcodeCanvasToImage(canvasObj, { format = 'webp', quality = 0.85, usesAlpha = false }) {
  const { canvas, isOffscreen } = canvasObj;
  let mime = 'image/webp';
  if (format === 'jpeg') {
    mime = usesAlpha ? 'image/png' : 'image/jpeg';
  } else if (format === 'keep') {
    mime = usesAlpha ? 'image/png' : 'image/jpeg';
  } else {
    mime = 'image/webp';
  }

  try {
    let blob = null;
    if (isOffscreen && typeof canvas.convertToBlob === 'function') {
      blob = await canvas.convertToBlob({ type: mime, quality });
    } else if (typeof canvas.toBlob === 'function') {
      blob = await new Promise((resolve) => canvas.toBlob(resolve, mime, quality));
    }

    if (blob && typeof createImageBitmap === 'function' && typeof Image === 'undefined') {
      const bmp = await createImageBitmap(blob);
      return { image: bmp, blob, mime };
    }

    if (blob && typeof URL !== 'undefined' && typeof Image !== 'undefined') {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = 'anonymous';
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = dataUrl;
      });
      return { image: img, blob, mime };
    }
  } catch {
    // Fallback to raw canvas if CORS tainted or codec unsupported
  }

  // If OffscreenCanvas wasn't converted, mirror to HTMLCanvasElement for Three.js Texture compatibility
  if (isOffscreen && typeof document !== 'undefined') {
    const fallback = document.createElement('canvas');
    fallback.width = canvas.width;
    fallback.height = canvas.height;
    const fCtx = fallback.getContext('2d');
    if (fCtx) fCtx.drawImage(canvas, 0, 0);
    return { image: fallback, blob: null, mime: 'image/png' };
  }

  return { image: canvas, blob: null, mime: 'image/png' };
}

/**
 * Optimizes all unique textures referenced by a list of meshes non-destructively.
 * Returns a mapping from original texture UUID -> optimized THREE_LIB.Texture (leaving originals intact).
 */
export async function optimizeTexturesForMeshes(meshes, options = {}, THREE_LIB = THREE) {
  const {
    maxTextureSize = 1024,
    format = 'webp', // 'webp' | 'jpeg' | 'keep'
    quality = 0.85,
    snapToPOT = true,
    deduplicate = true,
    signal = null,
    onProgress = () => {}
  } = options;

  // Gather all unique non-video, non-compressed textures
  const uniqueTextures = new Map();
  meshes.forEach((mesh) => {
    const mats = Array.isArray(mesh.material) ? mesh.material : (mesh.material ? [mesh.material] : []);
    mats.forEach((mat) => {
      if (!mat) return;
      MATERIAL_TEXTURE_SLOTS.forEach((slot) => {
        const tex = mat[slot];
        if (!tex || !tex.isTexture || tex.isVideoTexture || tex.isCompressedTexture) return;
        if (!uniqueTextures.has(tex.uuid)) {
          uniqueTextures.set(tex.uuid, { texture: tex, slot });
        }
      });
    });
  });

  const entries = Array.from(uniqueTextures.values());
  const textureMap = new Map(); // oldTexUuid -> optimizedTexture
  const createdTextures = [];
  const fingerprintToOptTex = new Map();

  let originalVramBytes = 0;
  let optimizedVramBytes = 0;
  let resizedCount = 0;
  let deduplicatedCount = 0;
  let droppedAlphaCount = 0;

  for (let i = 0; i < entries.length; i++) {
    if (signal?.aborted) {
      createdTextures.forEach((t) => { try { t.dispose(); } catch { /* ignore */ } });
      throw new DOMException('Texture optimization cancelled', 'AbortError');
    }

    const { texture: srcTex, slot } = entries[i];
    const { width, height } = getTextureDimensions(srcTex);
    const origVram = estimateTextureVramBytes(srcTex);
    originalVramBytes += origVram;

    onProgress({
      phase: 'textures',
      current: i + 1,
      total: entries.length,
      message: `Optimizing texture ${i + 1}/${entries.length} (${width}×${height})...`
    });

    if (width <= 0 || height <= 0 || !srcTex.image) {
      optimizedVramBytes += origVram;
      continue;
    }

    // Calculate target dimensions (aspect-preserving or POT capped)
    let targetW = width;
    let targetH = height;
    const needsResize = width > maxTextureSize || height > maxTextureSize;
    if (needsResize) {
      const ratio = width / height;
      if (width >= height) {
        targetW = maxTextureSize;
        targetH = Math.max(16, Math.round(maxTextureSize / ratio));
      } else {
        targetH = maxTextureSize;
        targetW = Math.max(16, Math.round(maxTextureSize * ratio));
      }
    }
    if (snapToPOT && (needsResize || (targetW & (targetW - 1)) !== 0 || (targetH & (targetH - 1)) !== 0)) {
      targetW = nearestPowerOfTwoCapped(targetW, maxTextureSize);
      targetH = nearestPowerOfTwoCapped(targetH, maxTextureSize);
    }

    const canvasObj = createCanvas2D(targetW, targetH);
    if (!canvasObj) {
      optimizedVramBytes += origVram;
      continue;
    }

    let drewOk = false;
    try {
      canvasObj.ctx.imageSmoothingEnabled = true;
      canvasObj.ctx.imageSmoothingQuality = 'high';
      canvasObj.ctx.drawImage(srcTex.image, 0, 0, targetW, targetH);
      drewOk = true;
    } catch {
      drewOk = false;
    }

    if (!drewOk) {
      optimizedVramBytes += origVram;
      continue;
    }

    // Deduplicate identical textures via content/source fingerprint
    const fp = computeTextureFingerprint(srcTex, canvasObj.ctx, targetW, targetH);
    if (deduplicate && fingerprintToOptTex.has(fp)) {
      const sharedTex = fingerprintToOptTex.get(fp);
      textureMap.set(srcTex.uuid, sharedTex);
      deduplicatedCount += 1;
      continue;
    }

    const usesAlpha = slot === 'alphaMap' ? true : detectUsesAlpha(canvasObj.ctx, targetW, targetH);
    const shouldTranscode = format !== 'keep';
    const didResize = targetW !== width || targetH !== height;

    if (!didResize && !shouldTranscode) {
      fingerprintToOptTex.set(fp, srcTex);
      optimizedVramBytes += origVram;
      continue;
    }

    if (!usesAlpha && shouldTranscode) {
      droppedAlphaCount += 1;
    }
    if (didResize) {
      resizedCount += 1;
    }

    const encoded = await transcodeCanvasToImage(canvasObj, {
      format,
      quality: Number(quality) || 0.85,
      usesAlpha
    });

    const newTex = new THREE_LIB.Texture(encoded.image);
    newTex.name = srcTex.name || `opt_${slot}`;
    newTex.wrapS = srcTex.wrapS;
    newTex.wrapT = srcTex.wrapT;
    if (srcTex.repeat && newTex.repeat) newTex.repeat.copy(srcTex.repeat);
    if (srcTex.offset && newTex.offset) newTex.offset.copy(srcTex.offset);
    if (srcTex.center && newTex.center) newTex.center.copy(srcTex.center);
    newTex.rotation = srcTex.rotation || 0;
    newTex.flipY = srcTex.flipY;
    if (srcTex.colorSpace !== undefined) newTex.colorSpace = srcTex.colorSpace;
    newTex.anisotropy = srcTex.anisotropy || 1;
    newTex.generateMipmaps = srcTex.generateMipmaps !== false;
    newTex.minFilter = srcTex.minFilter;
    newTex.magFilter = srcTex.magFilter;
    newTex.userData = {
      ...(srcTex.userData || {}),
      __optimizerCreated: true,
      __sourceTextureKey: srcTex.userData?.__sourceTextureKey || srcTex.uuid,
      __optimizedFormat: encoded.mime,
      __originalDimensions: [width, height],
      __optimizedDimensions: [targetW, targetH]
    };
    newTex.needsUpdate = true;

    createdTextures.push(newTex);
    fingerprintToOptTex.set(fp, newTex);
    textureMap.set(srcTex.uuid, newTex);
    optimizedVramBytes += Math.round(targetW * targetH * 4 * 1.33);
  }

  return {
    textureMap,
    createdTextures,
    stats: {
      originalCount: entries.length,
      deduplicatedCount,
      resizedCount,
      droppedAlphaCount,
      originalVramBytes,
      optimizedVramBytes
    }
  };
}

/**
 * Optimizes a single THREE.Texture (resize + POT snap + alpha check + WebP/JPEG transcode).
 * Preserves a stable `__sourceTextureKey` in userData so repeated per-asset optimizations
 * can always trace back to the pristine original texture.
 */
export async function optimizeSingleTexture(srcTex, options = {}, THREE_LIB = THREE) {
  if (!srcTex || !srcTex.isTexture || srcTex.isVideoTexture || srcTex.isCompressedTexture) {
    return null;
  }

  const {
    maxTextureSize = 1024,
    format = 'webp', // 'webp' | 'jpeg' | 'keep'
    quality = 0.85,
    snapToPOT = true,
    slot = 'map'
  } = options;

  const { width, height } = getTextureDimensions(srcTex);
  const origVram = estimateTextureVramBytes(srcTex);
  if (width <= 0 || height <= 0 || !srcTex.image) {
    return null;
  }

  let targetW = width;
  let targetH = height;
  const needsResize = width > maxTextureSize || height > maxTextureSize;
  if (needsResize) {
    const ratio = width / height;
    if (width >= height) {
      targetW = maxTextureSize;
      targetH = Math.max(16, Math.round(maxTextureSize / ratio));
    } else {
      targetH = maxTextureSize;
      targetW = Math.max(16, Math.round(maxTextureSize * ratio));
    }
  }
  if (snapToPOT && (needsResize || (targetW & (targetW - 1)) !== 0 || (targetH & (targetH - 1)) !== 0)) {
    targetW = nearestPowerOfTwoCapped(targetW, maxTextureSize);
    targetH = nearestPowerOfTwoCapped(targetH, maxTextureSize);
  }

  const canvasObj = createCanvas2D(targetW, targetH);
  if (!canvasObj) return null;

  try {
    canvasObj.ctx.imageSmoothingEnabled = true;
    canvasObj.ctx.imageSmoothingQuality = 'high';
    canvasObj.ctx.drawImage(srcTex.image, 0, 0, targetW, targetH);
  } catch {
    return null;
  }

  const usesAlpha = slot === 'alphaMap' ? true : detectUsesAlpha(canvasObj.ctx, targetW, targetH);
  const shouldTranscode = format !== 'keep';
  const didResize = targetW !== width || targetH !== height;

  if (!didResize && !shouldTranscode) {
    return {
      texture: srcTex,
      unchanged: true,
      beforeWidth: width,
      beforeHeight: height,
      afterWidth: width,
      afterHeight: height,
      beforeVramBytes: origVram,
      afterVramBytes: origVram,
      mime: 'original'
    };
  }

  const encoded = await transcodeCanvasToImage(canvasObj, {
    format,
    quality: Number(quality) || 0.85,
    usesAlpha
  });

  const newTex = new THREE_LIB.Texture(encoded.image);
  newTex.name = srcTex.name || `opt_${slot}`;
  newTex.wrapS = srcTex.wrapS;
  newTex.wrapT = srcTex.wrapT;
  if (srcTex.repeat && newTex.repeat) newTex.repeat.copy(srcTex.repeat);
  if (srcTex.offset && newTex.offset) newTex.offset.copy(srcTex.offset);
  if (srcTex.center && newTex.center) newTex.center.copy(srcTex.center);
  newTex.rotation = srcTex.rotation || 0;
  newTex.flipY = srcTex.flipY;
  if (srcTex.colorSpace !== undefined) newTex.colorSpace = srcTex.colorSpace;
  newTex.anisotropy = srcTex.anisotropy || 1;
  newTex.generateMipmaps = srcTex.generateMipmaps !== false;
  newTex.minFilter = srcTex.minFilter;
  newTex.magFilter = srcTex.magFilter;
  newTex.userData = {
    ...(srcTex.userData || {}),
    __optimizerCreated: true,
    __sourceTextureKey: srcTex.userData?.__sourceTextureKey || srcTex.uuid,
    __optimizedFormat: encoded.mime,
    __originalDimensions: [width, height],
    __optimizedDimensions: [targetW, targetH]
  };
  newTex.needsUpdate = true;

  const afterVram = Math.round(targetW * targetH * 4 * 1.33);
  return {
    texture: newTex,
    unchanged: false,
    beforeWidth: width,
    beforeHeight: height,
    afterWidth: targetW,
    afterHeight: targetH,
    beforeVramBytes: origVram,
    afterVramBytes: afterVram,
    mime: encoded.mime
  };
}
