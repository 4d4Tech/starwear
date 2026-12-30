import 'aframe';
import * as THREE from 'three';
import { CSS3DRenderer, CSS3DObject } from 'three/examples/jsm/renderers/CSS3DRenderer.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  createPrimitiveMesh,
  createPrimitiveThreeGeometry,
  createPrimitiveMaterial,
  computeGeometrySurfaceFrame,
  hasDualToneBevelMaterial,
  resolveBevelMaterialProps
} from './geometryHelper.js';
import { create3DTextMesh, loadTypefaceFont } from './text3DHelper.js';
import { createDefaultMarkerDataUrl } from './markerHelper.js';
import { AnimationManager } from './AnimationManager.js';
import { syncAllSceneScatterLayers } from './surfaceScatter.js';
import { applyInteractionGovernanceToAnimationManager } from '../interactions/index.js';
import {
  buildPortalApertureAndFrame,
  createPortalVortexMaterial,
  buildPortalArtifact,
  stepPortalParticles,
  generateProceduralAuroraTexture,
  generateProceduralSynthwaveTexture
} from './portalThreeHelper.js';


// =========================================================================
// YOUTUBE PARSING & DETECTION HELPERS (CORS SAFE)
// Prevents HTML5 <video> elements from ever touching YouTube URLs,
// completely eliminating browser CORS policy violations.
// =========================================================================
export const isYouTubeUrl = (urlOrId) => {
  if (!urlOrId || typeof urlOrId !== 'string') return false;
  const trimmed = urlOrId.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return true;
  return /^(https?:\/\/)?(www\.|m\.)?(youtube\.com|youtu\.be|youtube-nocookie\.com)\/.+/i.test(trimmed);
};

export const isYouTubeShortUrl = (urlOrId) => {
  if (!urlOrId || typeof urlOrId !== 'string') return false;
  const trimmed = urlOrId.trim();
  return /youtube\.com\/shorts\/([a-zA-Z0-9_-]+)/i.test(trimmed) || /youtu\.be\/shorts\/([a-zA-Z0-9_-]+)/i.test(trimmed);
};

export const extractYouTubeId = (urlOrId) => {
  if (!urlOrId || typeof urlOrId !== 'string') return '';
  const trimmed = urlOrId.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  const shortsMatch = trimmed.match(/\/shorts\/([a-zA-Z0-9_-]{11})/i);
  if (shortsMatch && shortsMatch[1]) return shortsMatch[1];
  const regExp = /^.*(youtu\.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=|live\/|shorts\/)([^#&?]*).*/i;
  const match = trimmed.match(regExp);
  return (match && match[2].length === 11) ? match[2] : (trimmed.length === 11 ? trimmed : '');
};

// =========================================================================
// 3D GEOMETRY & SURFACE FRAME COMPUTATION HELPER (RE-EXPORTED)
// =========================================================================
export { computeGeometrySurfaceFrame } from './geometryHelper';


// =========================================================================
// SCENE VIDEO LAYER CACHE & COMPREHENSIVE PURGE HELPER (MODULE LEVEL)
// =========================================================================
export const videoElementCache = new Map();

export function purgeAllSceneVideoLayers(sceneEl) {
  // 1. Clear videoElementCache
  videoElementCache.forEach((vid) => {
    try {
      vid.pause();
      vid.removeAttribute('src');
      vid.load();
      vid.remove();
    } catch {}
  });
  videoElementCache.clear();

  // 2. Remove hidden box and active video elements from DOM
  if (typeof document !== 'undefined') {
    const box = document.getElementById('aframe-video-hidden-box');
    if (box) {
      box.querySelectorAll('video').forEach((v) => {
        try {
          v.pause();
          v.removeAttribute('src');
          v.load();
        } catch {}
      });
      box.remove();
    }

    const artestVid = document.getElementById('artest-active-video-element');
    if (artestVid) {
      try {
        artestVid.pause();
        artestVid.removeAttribute('src');
        artestVid.load();
      } catch {}
      artestVid.remove();
    }

    // Any other video elements in the DOM created for WebGL textures
    document.querySelectorAll('video').forEach((v) => {
      if (v.id.includes('video') || v.parentElement?.id === 'aframe-video-hidden-box' || v.classList.contains('video-player') || v.classList.contains('video-texture-source')) {
        try {
          v.pause();
          v.removeAttribute('src');
          v.load();
          v.remove();
        } catch {}
      }
    });
  }

  // 3. Remove all CSS3D YouTube overlays
  const scene = sceneEl || (typeof document !== 'undefined' ? document.querySelector('a-scene') : null);
  if (scene) {
    if (scene._css3dScene) {
      const toRemove = [];
      scene._css3dScene.traverse((child) => {
        if (child.isCSS3DObject) toRemove.push(child);
      });
      toRemove.forEach((c) => {
        try {
          if (c.element && c.element.parentElement) {
            c.element.parentElement.remove();
          }
          scene._css3dScene.remove(c);
        } catch {}
      });
    }
    if (typeof document !== 'undefined') {
      const cssOverlay = document.getElementById('aframe-css3d-canvas-overlay');
      if (cssOverlay) {
        cssOverlay.querySelectorAll('iframe').forEach((ifr) => ifr.remove());
        cssOverlay.querySelectorAll('.aframe-youtube-sound-toggle').forEach((btn) => btn.remove());
      }
    }

    // 4. Strip all video textures and video metadata from all objects in scene.object3D
    if (scene.object3D) {
      scene.object3D.traverse((node) => {
        if (node.userData) {
          delete node.userData.videoUrl;
          delete node.userData.videoSrc;
          delete node.userData.video;
          delete node.userData.videoId;
          delete node.userData.youtubeId;
          delete node.userData.hasVideo;
          delete node.userData.isVideoLayer;
        }
        if (node.isMesh && node.material) {
          const mats = Array.isArray(node.material) ? node.material : [node.material];
          mats.forEach((mat) => {
            if (mat.userData) {
              delete mat.userData.videoUrl;
              delete mat.userData.videoSrc;
              delete mat.userData.video;
              delete mat.userData.videoId;
              delete mat.userData.youtubeId;
              delete mat.userData.hasVideo;
              delete mat.userData.isVideoLayer;
            }
            const maps = ['map', 'emissiveMap', 'alphaMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'bumpMap', 'normalMap', 'displacementMap', 'lightMap'];
            maps.forEach((mapName) => {
              if (mat[mapName]) {
                const tex = mat[mapName];
                if (tex.isVideoTexture || (tex.image && (tex.image.tagName === 'VIDEO' || tex.image instanceof HTMLVideoElement)) || (tex.source?.data && (tex.source.data.tagName === 'VIDEO' || tex.source.data instanceof HTMLVideoElement))) {
                  try { tex.dispose(); } catch {}
                  mat[mapName] = null;
                  mat.needsUpdate = true;
                }
              }
            });
          });
          restoreMeshPreVideoMaterial(node);
        }
      });
    }

    // 5. Clean play-gltf-video component on any entity in scene
    const entities = scene.querySelectorAll('[play-gltf-video]');
    entities.forEach((el) => {
      const comp = el.components?.['play-gltf-video'];
      if (comp) {
        if (comp.videos) {
          comp.videos.forEach((v) => {
            try { v.pause(); v.removeAttribute('src'); v.load(); v.remove(); } catch {}
          });
          comp.videos = [];
        }
        if (comp.videoTextures) {
          comp.videoTextures.forEach((t) => {
            try { t.dispose(); } catch {}
          });
          comp.videoTextures = [];
        }
        comp._activeVideoSrc = '';
        comp._activeVideoEl = null;
        comp._activeYoutubeKey = '';
        comp.cssTargetNode = null;
        if (comp.cssObject && scene._css3dScene) {
          try { scene._css3dScene.remove(comp.cssObject); } catch {}
          comp.cssObject = null;
        }
        if (comp.youtubeIframe && comp.youtubeIframe.parentElement) {
          try { comp.youtubeIframe.parentElement.remove(); } catch {}
          comp.youtubeIframe = null;
        }
        comp.data.src = '';
      }
      el.setAttribute('play-gltf-video', 'src: ;');
    });
  }
}

// =========================================================================
// SHARED SCENE VIDEO LAYER TARGETING & MATERIAL BACKUP/RESTORE HELPERS
// Supports mapping video layers (WebGL VideoTexture & CSS3D YouTube) to ALL
// scene objects: root GLTF models, submeshes, shapes & planes, external 3D
// models, 3D typography layers, surface scatter layers, and scene groups.
// =========================================================================
export function isProceduralNonGltfMesh(node) {
  let cur = node;
  while (cur) {
    const ud = cur.userData;
    if (ud && (ud.isAdditionalGeometry || ud.geometryId || ud.is3DText || ud.textId || ud.scatterLayerId)) {
      return true;
    }
    if (cur.name && cur.name.startsWith('ar_scatter_layer_')) {
      return true;
    }
    cur = cur.parent;
  }
  return false;
}

export function getVideoTargetMaterialSlots(node, materials) {
  if (!Array.isArray(materials) || materials.length === 0) return [];
  if (typeof node?.userData?.videoTargetMaterialIndex === 'number') {
    const slot = node.userData.videoTargetMaterialIndex;
    return slot >= 0 && slot < materials.length ? [slot] : [0];
  }
  if (materials.length === 1) return [0];

  const dedicatedSlots = [];
  materials.forEach((mat, idx) => {
    if (
      mat?.userData?.hasVideo ||
      mat?.userData?.isVideoLayer ||
      (node?.userData?.archetype === 'VIDEO_SCREEN' && idx === 4)
    ) {
      dedicatedSlots.push(idx);
    }
  });
  if (dedicatedSlots.length > 0) return dedicatedSlots;

  // Dual-material procedural extrusions / 3D text assign index 0 to front/back caps and index 1 to bevels/sides
  if ((node?.userData?.isAdditionalGeometry || node?.userData?.is3DText) && materials.length === 2) {
    return [0];
  }

  return materials.map((_, idx) => idx);
}

export function backupMaterialPreVideoState(mat) {
  if (!mat) return;
  mat.userData = mat.userData || {};
  if (!mat.userData.__preVideoState) {
    const isVidTex = (t) => !!(
      t && (
        t.isVideoTexture ||
        (t.image && (t.image.tagName === 'VIDEO' || t.image instanceof HTMLVideoElement)) ||
        (t.source?.data && (t.source.data.tagName === 'VIDEO' || t.source.data instanceof HTMLVideoElement))
      )
    );
    mat.userData.__preVideoState = {
      colorHex: mat.color && typeof mat.color.getHex === 'function' ? mat.color.getHex() : null,
      emissiveHex: mat.emissive && typeof mat.emissive.getHex === 'function' ? mat.emissive.getHex() : null,
      emissiveIntensity: mat.emissiveIntensity,
      roughness: mat.roughness,
      metalness: mat.metalness,
      map: mat.map && !isVidTex(mat.map) ? mat.map : null,
      emissiveMap: mat.emissiveMap && !isVidTex(mat.emissiveMap) ? mat.emissiveMap : null
    };
  }
  mat.userData.__hasMappedVideo = true;
}

export function restoreMeshPreVideoMaterial(node) {
  if (!node || !node.isMesh || !node.material) return;
  const mats = Array.isArray(node.material) ? node.material : [node.material];
  mats.forEach((mat) => {
    if (!mat) return;
    const isVidTex = (t) => !!(
      t && (
        t.isVideoTexture ||
        (t.image && (t.image.tagName === 'VIDEO' || t.image instanceof HTMLVideoElement)) ||
        (t.source?.data && (t.source.data.tagName === 'VIDEO' || t.source.data instanceof HTMLVideoElement))
      )
    );
    const saved = mat.userData?.__preVideoState;
    if (saved) {
      if (isVidTex(mat.map)) {
        mat.map = saved.map || null;
      } else if (!mat.map && saved.map) {
        mat.map = saved.map;
      }
      if (isVidTex(mat.emissiveMap)) {
        mat.emissiveMap = saved.emissiveMap || null;
      } else if (!mat.emissiveMap && saved.emissiveMap) {
        mat.emissiveMap = saved.emissiveMap;
      }
      if (saved.colorHex !== null && saved.colorHex !== undefined && mat.color && typeof mat.color.setHex === 'function') {
        mat.color.setHex(saved.colorHex);
      }
      if (saved.emissiveHex !== null && saved.emissiveHex !== undefined && mat.emissive && typeof mat.emissive.setHex === 'function') {
        mat.emissive.setHex(saved.emissiveHex);
      }
      if (saved.emissiveIntensity !== undefined) mat.emissiveIntensity = saved.emissiveIntensity;
      if (saved.roughness !== undefined) mat.roughness = saved.roughness;
      if (saved.metalness !== undefined) mat.metalness = saved.metalness;
      delete mat.userData.__preVideoState;
      delete mat.userData.__hasMappedVideo;
      mat.needsUpdate = true;
    } else {
      if (isVidTex(mat.map)) {
        mat.map = null;
        mat.needsUpdate = true;
      }
      if (isVidTex(mat.emissiveMap)) {
        mat.emissiveMap = null;
        mat.needsUpdate = true;
      }
      if (mat.userData) {
        delete mat.userData.__hasMappedVideo;
      }
    }
  });
}

export function collectSceneMappableObjects({ rootModelObj = null, scopeEl = null } = {}) {
  const entries = [];
  const seenMeshes = new Set();

  const pushNode = (node, meta) => {
    if (!node || !node.isMesh || !node.material || seenMeshes.has(node)) return;
    seenMeshes.add(node);
    entries.push({ node, ...meta });
  };

  if (rootModelObj && typeof rootModelObj.traverse === 'function') {
    rootModelObj.traverse((node) => {
      if (node.isMesh && node.material) {
        pushNode(node, {
          sourceType: 'rootModel',
          objectId: node.uuid,
          isProcedural: false
        });
      }
    });
  }

  const resolvedScope = scopeEl || (typeof document !== 'undefined' ? document.querySelector('a-scene') : null);
  if (resolvedScope && typeof resolvedScope.querySelectorAll === 'function') {
    // 1. Shapes & Planes (ar-additional-geometries)
    resolvedScope.querySelectorAll('[ar-additional-geometries]').forEach((el) => {
      const root = el.getObject3D?.('additionalGeometriesRoot') || el.components?.['ar-additional-geometries']?.rootGroup;
      if (root && typeof root.traverse === 'function') {
        root.traverse((node) => {
          if (node.isMesh && node.material) {
            pushNode(node, {
              sourceType: 'geometry',
              objectId: node.userData?.geometryId || node.uuid,
              geometryType: node.userData?.type || '',
              isProcedural: true
            });
          }
        });
      }
    });

    // 2. External / Custom 3D Models (ar-custom-models)
    resolvedScope.querySelectorAll('[ar-custom-models]').forEach((el) => {
      const root = el.getObject3D?.('customModelsRoot') || el.components?.['ar-custom-models']?.rootGroup;
      if (root && Array.isArray(root.children)) {
        root.children.forEach((wrapper) => {
          const modelId = wrapper?.userData?.modelId || '';
          const modelName = wrapper?.userData?.name || wrapper?.name || '';
          wrapper.traverse?.((node) => {
            if (node.isMesh && node.material) {
              pushNode(node, {
                sourceType: 'customModel',
                objectId: modelId || node.userData?.modelId || node.uuid,
                parentName: modelName,
                wrapperNode: wrapper,
                isProcedural: false
              });
            }
          });
        });
      }
    });

    // 3. Extruded 3D Typography Layers (ar-3d-texts)
    resolvedScope.querySelectorAll('[ar-3d-texts]').forEach((el) => {
      const root = el.getObject3D?.('texts3DRoot') || el.components?.['ar-3d-texts']?.rootGroup;
      if (root && typeof root.traverse === 'function') {
        root.traverse((node) => {
          if (node.isMesh && node.material) {
            pushNode(node, {
              sourceType: 'text3d',
              objectId: node.userData?.textId || node.uuid,
              isProcedural: true
            });
          }
        });
      }
    });

    // 4. Surface Scatter Layers (surface-scatter)
    resolvedScope.querySelectorAll('[surface-scatter]').forEach((el) => {
      const layerId = el.getAttribute?.('data-layer-id') || el.components?.['surface-scatter']?.data?.layerId || el.id || '';
      const root = el.getObject3D?.('scatterRoot') || el.object3D;
      if (root && typeof root.traverse === 'function') {
        root.traverse((node) => {
          if (node.isMesh && node.material) {
            pushNode(node, {
              sourceType: 'scatterLayer',
              objectId: node.userData?.scatterLayerId || layerId || node.uuid,
              isProcedural: true
            });
          }
        });
      }
    });
  }

  return entries;
}

export function resolveSceneVideoTargets(
  targetMeshParam = 'auto',
  { rootModelObj = null, scopeEl = null, selectedObjectHint = null, sceneGroups = null } = {}
) {
  const entries = collectSceneMappableObjects({ rootModelObj, scopeEl });
  const allMeshes = entries.map((e) => e.node);
  const rawTarget = (targetMeshParam || 'auto').trim();
  const lowerTarget = rawTarget.toLowerCase();

  const screenKeywords = ['video', 'screen', 'display', 'cinema', 'videomat', 'screenmat'];
  const matchedEntries = [];
  const autoScreenEntries = [];
  const planeEntries = [];

  // Check if target references a Scene Group
  let groupMemberMatchers = null;
  if (Array.isArray(sceneGroups) && rawTarget && lowerTarget !== 'auto' && lowerTarget !== 'all' && lowerTarget !== 'all-scene') {
    const matchedGroup = sceneGroups.find(
      (g) => g && (g.id === rawTarget || (g.name && g.name.toLowerCase() === lowerTarget))
    );
    if (matchedGroup && Array.isArray(matchedGroup.itemIds)) {
      groupMemberMatchers = matchedGroup.itemIds;
    }
  }

  // Support customModel submesh composite key: "modelId::meshNameOrUuid"
  let compositeModelId = null;
  let compositeSubmeshKey = null;
  if (rawTarget.includes('::')) {
    const parts = rawTarget.split('::');
    compositeModelId = (parts[0] || '').trim().toLowerCase();
    compositeSubmeshKey = parts.slice(1).join('::').trim().toLowerCase();
  }

  const rootModelEntries = entries.filter((e) => e.sourceType === 'rootModel');

  entries.forEach((entry) => {
    const { node, sourceType, objectId, parentName, geometryType } = entry;
    const nodeName = (node.name || '').toLowerCase();
    const nodeUuid = (node.uuid || '').toLowerCase();
    const objIdLower = (objectId || '').toLowerCase();
    const parentNameLower = (parentName || '').toLowerCase();

    if (geometryType === 'plane') {
      planeEntries.push(entry);
    }

    const hasVideoMeta = !!(
      node.userData?.hasVideo ||
      node.userData?.videoUrl ||
      node.userData?.videoId ||
      (Array.isArray(node.material)
        ? node.material.some((m) => m?.userData?.hasVideo || m?.userData?.isVideoLayer || m?.userData?.videoId)
        : (node.material?.userData?.hasVideo || node.material?.userData?.isVideoLayer || node.material?.userData?.videoId))
    );
    if (hasVideoMeta || screenKeywords.some((kw) => nodeName.includes(kw))) {
      autoScreenEntries.push(entry);
    }

    if (lowerTarget === 'all-scene') {
      matchedEntries.push(entry);
      return;
    }

    if (lowerTarget === 'all' || lowerTarget === 'root-model') {
      if (sourceType === 'rootModel' || rootModelEntries.length === 0) {
        matchedEntries.push(entry);
      }
      return;
    }

    if (groupMemberMatchers) {
      const isMember = groupMemberMatchers.some((it) => {
        if (!it || !it.id) return false;
        const itemIdLower = String(it.id).toLowerCase();
        if (it.type === 'mesh') return sourceType === 'rootModel' && (nodeUuid === itemIdLower || nodeName === itemIdLower);
        if (it.type === 'geometry') return sourceType === 'geometry' && objIdLower === itemIdLower;
        if (it.type === 'customModel') return sourceType === 'customModel' && objIdLower === itemIdLower;
        if (it.type === 'text3d') return sourceType === 'text3d' && objIdLower === itemIdLower;
        if (it.type === 'scatterLayer') return sourceType === 'scatterLayer' && objIdLower === itemIdLower;
        if (it.type === 'model') return sourceType === 'rootModel';
        return objIdLower === itemIdLower || nodeUuid === itemIdLower;
      });
      if (isMember) matchedEntries.push(entry);
      return;
    }

    if (compositeModelId && compositeSubmeshKey) {
      if (
        sourceType === 'customModel' &&
        objIdLower === compositeModelId &&
        (nodeName === compositeSubmeshKey || nodeUuid === compositeSubmeshKey)
      ) {
        matchedEntries.push(entry);
      }
      return;
    }

    if (lowerTarget !== 'auto') {
      if (
        nodeName === lowerTarget ||
        nodeUuid === lowerTarget ||
        (objIdLower && objIdLower === lowerTarget) ||
        (parentNameLower && parentNameLower === lowerTarget) ||
        `geometry:${objIdLower}` === lowerTarget ||
        `shape:${objIdLower}` === lowerTarget ||
        `model:${objIdLower}` === lowerTarget ||
        `text:${objIdLower}` === lowerTarget ||
        `scatter:${objIdLower}` === lowerTarget
      ) {
        matchedEntries.push(entry);
      }
    }
  });

  let finalEntries = matchedEntries;

  if (finalEntries.length === 0 && lowerTarget === 'auto') {
    if (selectedObjectHint) {
      const hintLower = String(selectedObjectHint).trim().toLowerCase();
      const hinted = entries.filter((e) => {
        const nName = (e.node.name || '').toLowerCase();
        const nUuid = (e.node.uuid || '').toLowerCase();
        const oId = (e.objectId || '').toLowerCase();
        return nName === hintLower || nUuid === hintLower || (oId && oId === hintLower);
      });
      if (hinted.length > 0) finalEntries = hinted;
    }
    if (finalEntries.length === 0 && autoScreenEntries.length > 0) {
      finalEntries = autoScreenEntries;
    }
    if (finalEntries.length === 0 && planeEntries.length > 0 && rootModelEntries.length === 0) {
      finalEntries = [planeEntries[0]];
    }
    if (finalEntries.length === 0 && rootModelEntries.length === 0 && entries.length > 0) {
      finalEntries = [entries[0]];
    }
  }

  const finalTargetMeshes = finalEntries.map((e) => e.node);
  const primaryEntry = finalEntries[0] || null;
  let primaryTargetNode = primaryEntry?.node || null;
  if (lowerTarget === 'all' && rootModelObj) {
    primaryTargetNode = rootModelObj;
  } else if (primaryEntry?.sourceType === 'customModel' && !compositeSubmeshKey && finalEntries.length > 1 && primaryEntry.wrapperNode) {
    primaryTargetNode = primaryEntry.wrapperNode;
  }

  return {
    entries,
    finalEntries,
    finalTargetMeshes,
    targetMeshes: finalTargetMeshes,
    allMeshes,
    primaryTargetNode
  };
}

// Global user-interaction listener to unlock mobile/Safari video autoplay
export const unlockAllVideos = () => {
  videoElementCache.forEach((video) => {
    if (video) {
      video.muted = true;
      video.playsInline = true;
      const p = video.play();
      if (p && p.catch) p.catch(() => {});
    }
  });
};

if (typeof window !== 'undefined') {
  ['touchstart', 'touchend', 'pointerdown', 'click'].forEach((evt) => {
    window.addEventListener(evt, unlockAllVideos, { passive: true });
    document.addEventListener(evt, unlockAllVideos, { passive: true });
  });
}

// Module-level Video Element Resolver for WebGL VideoTextures (CORS & Safari Safe)
export const createOrActivateVideoElement = (videoOrUrl) => {
  if (!videoOrUrl) return null;
  if (videoOrUrl.tagName === 'VIDEO' || videoOrUrl instanceof HTMLVideoElement) {
    return videoOrUrl;
  }
  if (typeof videoOrUrl !== 'string' || videoOrUrl.trim() === '') {
    return null;
  }

  const url = videoOrUrl.trim();

  // YouTube Guard: Never load YouTube URLs into HTML5 <video> elements!
  if (isYouTubeUrl(url)) {
    return null;
  }

  if (videoElementCache.has(url)) {
    const cached = videoElementCache.get(url);
    if (cached && cached.isConnected) {
      cached.muted = true;
      if (cached.paused) cached.play().catch(() => {});
      return cached;
    }
  }

  const video = document.createElement('video');
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.autoplay = true;
  video.loop = true;
  video.volume = 0;
  video.preload = 'auto';
  video.setAttribute('playsinline', '');
  video.setAttribute('webkit-playsinline', '');
  video.setAttribute('x5-playsinline', '');
  video.setAttribute('x5-video-player-type', 'h5-page');
  video.setAttribute('muted', '');
  video.setAttribute('autoplay', '');
  video.setAttribute('loop', '');
  video.setAttribute('preload', 'auto');

  if (/^https?:\/\//i.test(url)) {
    video.crossOrigin = 'anonymous';
  }
  video.src = url;

  let container = document.getElementById('aframe-video-hidden-box');
  if (!container && typeof document !== 'undefined') {
    container = document.createElement('div');
    container.id = 'aframe-video-hidden-box';
    container.style.cssText = 'position:fixed;top:0;left:0;width:4px;height:4px;opacity:0.01;pointer-events:none;z-index:-999;overflow:hidden;';
    document.body.appendChild(container);
  }
  if (container) {
    container.appendChild(video);
  }

  try {
    video.load();
  } catch {}

  const tryPlay = () => {
    video.muted = true;
    const p = video.play();
    if (p && p.catch) {
      p.catch(() => {});
    }
  };

  video.addEventListener('canplay', tryPlay);
  video.addEventListener('canplaythrough', tryPlay);
  video.addEventListener('loadeddata', tryPlay);
  video.addEventListener('loadedmetadata', tryPlay);
  tryPlay();

  videoElementCache.set(url, video);
  return video;
};

const AFRAME = typeof window !== 'undefined' ? window.AFRAME : undefined;

if (typeof AFRAME !== 'undefined') {
  // =========================================================================
  // ORBIT CAMERA CONTROLS COMPONENT (ROTATION, PAN, ZOOM, DAMPING)
  // Replicates the exact Three.js OrbitControls experience from ProductViewer
  // =========================================================================
  if (!AFRAME.components['orbit-camera-controls']) {
    AFRAME.registerComponent('orbit-camera-controls', {
      schema: {
        enabled: { type: 'boolean', default: true },
        enableDamping: { type: 'boolean', default: true },
        dampingFactor: { type: 'number', default: 0.08 },
        screenSpacePanning: { type: 'boolean', default: true },
        minDistance: { type: 'number', default: 0.2 },
        maxDistance: { type: 'number', default: 100 },
        autoRotate: { type: 'boolean', default: false },
        autoRotateSpeed: { type: 'number', default: 1.2 },
        enableRotate: { type: 'boolean', default: true },
        enablePan: { type: 'boolean', default: true },
        enableZoom: { type: 'boolean', default: true },
        rotateSpeed: { type: 'number', default: 1.0 },
        zoomSpeed: { type: 'number', default: 1.0 },
        panSpeed: { type: 'number', default: 1.0 }
      },

      init: function () {
        this.controls = null;

        const setup = () => {
          if (this.controls) return;
          const sceneEl = this.el.sceneEl;
          if (!sceneEl) return;

          const canvas = sceneEl.canvas;
          const camera = this.el.getObject3D('camera') || sceneEl.camera;
          if (!canvas || !camera) {
            setTimeout(setup, 50);
            return;
          }

          // Ensure entity root stays at origin (0,0,0) so camera is purely in world space (matching Studio4D4)
          if (this.el.object3D) {
            this.el.object3D.position.set(0, 0, 0);
            this.el.object3D.rotation.set(0, 0, 0);
            this.el.object3D.scale.set(1, 1, 1);
          }

          // Studio4D4: Prevent native gesture interference
          canvas.style.touchAction = 'none';

          const isEnabled = this.data.enabled !== undefined ? this.data.enabled : true;
          if (isEnabled && camera.position.lengthSq() < 0.001) {
            camera.position.set(0, 0.4, 2.5);
            camera.lookAt(0, 0, 0);
            camera.updateMatrixWorld();
          }

          const controls = new OrbitControls(camera, canvas);
          controls.enabled = isEnabled;
          controls.enableDamping = this.data.enableDamping;
          controls.dampingFactor = this.data.dampingFactor;
          controls.screenSpacePanning = this.data.screenSpacePanning;
          controls.autoRotate = this.data.autoRotate;
          controls.autoRotateSpeed = this.data.autoRotateSpeed;
          controls.minDistance = this.data.minDistance;
          controls.maxDistance = this.data.maxDistance;
          controls.enableRotate = this.data.enableRotate;
          controls.enablePan = this.data.enablePan;
          controls.enableZoom = this.data.enableZoom;
          controls.rotateSpeed = this.data.rotateSpeed;
          controls.zoomSpeed = this.data.zoomSpeed;
          controls.panSpeed = this.data.panSpeed;
          controls.target.set(0, 0, 0);
          if (isEnabled) {
            controls.update();
          }

          this.controls = controls;
          this.el.orbitControls = controls;

          if (typeof window !== 'undefined') {
            window.__arOrbitControls = controls;
            window.__arOrbitCamera = camera;
          }
        };

        const sceneEl = this.el.sceneEl;
        if (sceneEl) {
          if (sceneEl.canvas && (this.el.getObject3D('camera') || sceneEl.camera)) {
            setup();
          } else {
            sceneEl.addEventListener('loaded', setup);
            sceneEl.addEventListener('render-target-loaded', setup);
            sceneEl.addEventListener('camera-set-active', setup);
            let attempts = 0;
            const interval = setInterval(() => {
              attempts++;
              if (this.controls || attempts > 60) {
                clearInterval(interval);
              } else if (sceneEl.canvas && (this.el.getObject3D('camera') || sceneEl.camera)) {
                clearInterval(interval);
                setup();
              }
            }, 50);
          }
        }
      },

      update: function () {
        if (!this.controls) return;
        if (this.data.enabled !== undefined) {
          const wasEnabled = this.controls.enabled;
          this.controls.enabled = this.data.enabled;
          if (!wasEnabled && this.data.enabled) {
            const camera = this.el.getObject3D('camera') || this.el.sceneEl?.camera;
            if (camera && camera.position.lengthSq() < 0.001) {
              camera.position.set(0, 1.2, 3.5);
              camera.lookAt(0, 0, 0);
            }
            this.controls.target.set(0, 0, 0);
            this.controls.update();
          }
        }
        if (this.data.autoRotate !== undefined) {
          this.controls.autoRotate = this.data.autoRotate;
        }
        if (this.data.autoRotateSpeed !== undefined) {
          this.controls.autoRotateSpeed = this.data.autoRotateSpeed;
        }
        if (this.data.enableDamping !== undefined) {
          this.controls.enableDamping = this.data.enableDamping;
        }
        if (this.data.dampingFactor !== undefined) {
          this.controls.dampingFactor = this.data.dampingFactor;
        }
        if (this.data.screenSpacePanning !== undefined) {
          this.controls.screenSpacePanning = this.data.screenSpacePanning;
        }
        if (this.data.minDistance !== undefined) {
          this.controls.minDistance = this.data.minDistance;
        }
        if (this.data.maxDistance !== undefined) {
          this.controls.maxDistance = this.data.maxDistance;
        }
        if (this.data.enableRotate !== undefined) {
          this.controls.enableRotate = this.data.enableRotate;
        }
        if (this.data.enablePan !== undefined) {
          this.controls.enablePan = this.data.enablePan;
        }
        if (this.data.enableZoom !== undefined) {
          this.controls.enableZoom = this.data.enableZoom;
        }
        if (this.data.rotateSpeed !== undefined) {
          this.controls.rotateSpeed = this.data.rotateSpeed;
        }
        if (this.data.zoomSpeed !== undefined) {
          this.controls.zoomSpeed = this.data.zoomSpeed;
        }
        if (this.data.panSpeed !== undefined) {
          this.controls.panSpeed = this.data.panSpeed;
        }
      },

      tick: function () {
        if (this.controls && this.controls.enabled) {
          if (this.el.object3D && this.el.object3D.position.lengthSq() > 0.0001) {
            this.el.object3D.position.set(0, 0, 0);
          }
          this.controls.update();
        }
      },

      remove: function () {
        if (this.controls) {
          this.controls.dispose();
          this.controls = null;
        }
        this.el.orbitControls = null;
        if (typeof window !== 'undefined' && window.__arOrbitControls === this.controls) {
          window.__arOrbitControls = null;
          window.__arOrbitCamera = null;
        }
      }
    });
  }

  // =========================================================================
  // 1. SCENE-ENVIRONMENT COMPONENT
  // Sets up procedural Image-Based Lighting (IBL) via PMREMGenerator & RoomEnvironment,
  // ACESFilmic Tone Mapping, and sRGB color management on the WebGL scene.
  // =========================================================================
  // 1. SCENE-ENVIRONMENT COMPONENT (RoomEnvironment & HDR Reflections)
  // =========================================================================
  // Helper: Builds a procedural RoomEnvironment scene using the active THREE_LIB instance
  // (avoids cross-bundle Three.js class mismatches between standalone three and AFRAME.THREE,
  // and returns a dispose() handle so temporary bake meshes never leak GPU memory).
  const createRoomEnvironmentScene = (THREE_LIB) => {
    const envScene = new THREE_LIB.Scene();
    envScene.name = 'RoomEnvironment';
    envScene.position.y = -3.5;

    const geometry = new THREE_LIB.BoxGeometry();
    geometry.deleteAttribute('uv');

    const roomMaterial = new THREE_LIB.MeshStandardMaterial({ side: THREE_LIB.BackSide });
    const boxMaterial = new THREE_LIB.MeshStandardMaterial();

    const createAreaLightMat = (intensity) => {
      const mat = new THREE_LIB.MeshLambertMaterial({
        color: 0x000000,
        emissive: 0xffffff,
        emissiveIntensity: intensity
      });
      return mat;
    };

    const mainLight = new THREE_LIB.PointLight(0xffffff, 900, 28, 2);
    mainLight.position.set(0.418, 16.199, 0.300);
    envScene.add(mainLight);

    const room = new THREE_LIB.Mesh(geometry, roomMaterial);
    room.position.set(-0.757, 13.219, 0.717);
    room.scale.set(31.713, 28.305, 28.591);
    envScene.add(room);

    const boxTransforms = [
      { pos: [-10.906, 2.009, 1.846], rotY: -0.195, scale: [2.328, 7.905, 4.651] },
      { pos: [-5.607, -0.754, -0.758], rotY: 0.994, scale: [1.970, 1.534, 3.955] },
      { pos: [6.167, 0.857, 7.803], rotY: 0.561, scale: [3.927, 6.285, 3.687] },
      { pos: [-2.017, 0.018, 6.124], rotY: 0.333, scale: [2.002, 4.566, 2.064] },
      { pos: [2.291, -0.756, -2.621], rotY: -0.286, scale: [1.546, 1.552, 1.496] },
      { pos: [-2.193, -0.369, -5.547], rotY: 0.516, scale: [3.875, 3.487, 2.986] }
    ];
    boxTransforms.forEach(({ pos, rotY, scale }) => {
      const b = new THREE_LIB.Mesh(geometry, boxMaterial);
      b.position.set(pos[0], pos[1], pos[2]);
      b.rotation.set(0, rotY, 0);
      b.scale.set(scale[0], scale[1], scale[2]);
      envScene.add(b);
    });

    const areaPanels = [
      { intensity: 50, pos: [-16.116, 14.37, 8.208], scale: [0.1, 2.428, 2.739] },
      { intensity: 50, pos: [-16.109, 18.021, -8.207], scale: [0.1, 2.425, 2.751] },
      { intensity: 17, pos: [14.904, 12.198, -1.832], scale: [0.15, 4.265, 6.331] },
      { intensity: 43, pos: [-0.462, 8.89, 14.520], scale: [4.38, 5.441, 0.088] },
      { intensity: 20, pos: [3.235, 11.486, -12.541], scale: [2.5, 2.0, 0.1] },
      { intensity: 100, pos: [0.0, 20.0, 0.0], scale: [1.0, 0.1, 1.0] }
    ];
    const extraMats = [];
    areaPanels.forEach(({ intensity, pos, scale }) => {
      const m = createAreaLightMat(intensity);
      extraMats.push(m);
      const panel = new THREE_LIB.Mesh(geometry, m);
      panel.position.set(pos[0], pos[1], pos[2]);
      panel.scale.set(scale[0], scale[1], scale[2]);
      envScene.add(panel);
    });

    const disposeEnvScene = () => {
      geometry.dispose();
      roomMaterial.dispose();
      boxMaterial.dispose();
      extraMats.forEach((m) => m.dispose());
    };

    return { envScene, disposeEnvScene };
  };

  if (!AFRAME.components['scene-environment']) {
    AFRAME.registerComponent('scene-environment', {
      schema: {
        exposure: { type: 'number', default: 1.1 },
        hdrIntensity: { type: 'number', default: 1.0 },
        enabled: { type: 'boolean', default: false },
        preset: { type: 'string', default: 'none' }, // 'studio-chrome' | 'city' | 'sunset' | 'forest' | 'night' | 'cyber' | 'neutral' | 'none'
        envImage: { type: 'string', default: '' }, // Custom environmental equirectangular image URL or data URL
        rotation: { type: 'number', default: 0 }, // 0 to 360 turntable degrees
        showBackground: { type: 'boolean', default: false },
        backgroundBlur: { type: 'number', default: 0.0 }
      },
      init: function () {
        this.setupEnvironment = this.setupEnvironment.bind(this);
        const sceneEl = this.el;

        if (sceneEl.hasLoaded) {
          this.setupEnvironment();
        } else {
          sceneEl.addEventListener('loaded', this.setupEnvironment);
          sceneEl.addEventListener('render-target-loaded', this.setupEnvironment);
        }
      },
      refreshEnvMaterials: function () {
        const scene = this.el?.object3D;
        if (!scene) return;
        const intensity = Number(this.data.hdrIntensity ?? 1.2);
        const envTex = scene.environment || this.envTexture;
        scene.traverse((node) => {
          if (node.isMesh && node.material) {
            const mats = Array.isArray(node.material) ? node.material : [node.material];
            mats.forEach((m) => {
              if (m && (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial)) {
                if (envTex) {
                  m.envMap = envTex;
                }
                const customIntensity = (m.userData?.envMapIntensity !== undefined && m.userData.envMapIntensity >= 0)
                  ? Number(m.userData.envMapIntensity)
                  : intensity;
                m.envMapIntensity = customIntensity;
                m.needsUpdate = true;
              }
            });
          }
        });
      },
      applyRotationAndBackground: function (THREE_LIB, scene) {
        if (!scene) return;
        const rotRad = ((Number(this.data.rotation || 0)) * Math.PI) / 180;
        if (THREE_LIB.Euler) {
          if (scene.environmentRotation !== undefined) {
            if (!scene.environmentRotation) scene.environmentRotation = new THREE_LIB.Euler(0, rotRad, 0);
            else scene.environmentRotation.set(0, rotRad, 0);
          }
          if (scene.backgroundRotation !== undefined) {
            if (!scene.backgroundRotation) scene.backgroundRotation = new THREE_LIB.Euler(0, rotRad, 0);
            else scene.backgroundRotation.set(0, rotRad, 0);
          }
        }
        const envTex = scene.environment || this.envTexture;
        if (this.data.showBackground && envTex) {
          scene.background = envTex;
          if (scene.backgroundBlurriness !== undefined) {
            scene.backgroundBlurriness = Math.max(0, Math.min(1, Number(this.data.backgroundBlur || 0)));
          }
        } else if (!this.data.showBackground && scene.background && scene.background === envTex) {
          scene.background = null;
        }
      },
      update: function (oldData) {
        const renderer = this.el.renderer;
        const THREE_LIB = (AFRAME && AFRAME.THREE) ? AFRAME.THREE : THREE;
        if (renderer) {
          if (THREE_LIB.ACESFilmicToneMapping !== undefined) {
            renderer.toneMapping = THREE_LIB.ACESFilmicToneMapping;
          }
          renderer.toneMappingExposure = this.data.exposure !== undefined ? Number(this.data.exposure) : 1.1;
          if (renderer.outputColorSpace !== undefined && THREE_LIB.SRGBColorSpace !== undefined) {
            renderer.outputColorSpace = THREE_LIB.SRGBColorSpace;
          }
        }

        const normalizedPreset = String(this.data.preset || 'none').trim().toLowerCase();
        const hasCustomEnvImage = Boolean(this.data.envImage && String(this.data.envImage).trim() !== '');
        const isEnabled =
          Boolean(this.data.enabled) &&
          (hasCustomEnvImage || (normalizedPreset !== '' && normalizedPreset !== 'none')) &&
          Number(this.data.hdrIntensity) > 0;

        if (!isEnabled) {
          if (this.el.object3D && this.el.object3D.environment) {
            this.el.object3D.environment = null;
            if (this.el.object3D.background === this.envTexture) this.el.object3D.background = null;
            this.refreshEnvMaterials();
          }
        } else {
          if (
            !oldData ||
            oldData.envImage !== this.data.envImage ||
            oldData.preset !== this.data.preset ||
            oldData.hdrIntensity !== this.data.hdrIntensity ||
            oldData.enabled !== this.data.enabled ||
            !this.el.object3D?.environment
          ) {
            this.setupEnvironment();
          } else if (this.el.object3D) {
            if (this.el.object3D.environmentIntensity !== undefined) {
              this.el.object3D.environmentIntensity = Number(this.data.hdrIntensity || 1.0);
            }
            this.applyRotationAndBackground(THREE_LIB, this.el.object3D);
            this.refreshEnvMaterials();
          }
        }
      },
      setupEnvironment: function () {
        const scene = this.el.object3D;
        const renderer = this.el.renderer;
        if (!renderer || !scene) return;

        const THREE_LIB = (AFRAME && AFRAME.THREE) ? AFRAME.THREE : THREE;

        // Configure Tone Mapping & Color Space (matching ProductViewer)
        if (THREE_LIB.ACESFilmicToneMapping !== undefined) {
          renderer.toneMapping = THREE_LIB.ACESFilmicToneMapping;
        }
        renderer.toneMappingExposure = this.data.exposure !== undefined ? Number(this.data.exposure) : 1.1;

        if (renderer.outputColorSpace !== undefined && THREE_LIB.SRGBColorSpace !== undefined) {
          renderer.outputColorSpace = THREE_LIB.SRGBColorSpace;
        }

        const normalizedPreset = String(this.data.preset || 'none').trim().toLowerCase();
        const customEnvUrl = this.data.envImage ? String(this.data.envImage).trim() : '';
        const isEnabled =
          Boolean(this.data.enabled) &&
          (customEnvUrl !== '' || (normalizedPreset !== '' && normalizedPreset !== 'none')) &&
          Number(this.data.hdrIntensity) > 0;

        const hadEnv = Boolean(scene.environment);

        if (isEnabled) {
          const pmremGenerator = this.pmremGenerator || new THREE_LIB.PMREMGenerator(renderer);
          this.pmremGenerator = pmremGenerator;
          pmremGenerator.compileEquirectangularShader();

          // 1. If custom environmental image URL is supplied, load and bake as equirectangular reflection map
          if (customEnvUrl !== '') {
            const textureLoader = new THREE_LIB.TextureLoader();
            textureLoader.crossOrigin = 'anonymous';
            textureLoader.load(
              customEnvUrl,
              (loadedTex) => {
                if (THREE_LIB.EquirectangularReflectionMapping !== undefined) {
                  loadedTex.mapping = THREE_LIB.EquirectangularReflectionMapping;
                }
                if (THREE_LIB.SRGBColorSpace !== undefined) {
                  loadedTex.colorSpace = THREE_LIB.SRGBColorSpace;
                }
                let envTexture = null;
                try {
                  envTexture = pmremGenerator.fromEquirectangular(loadedTex).texture;
                } catch (pmremErr) {
                  console.warn('[scene-environment] PMREM equirectangular processing error:', pmremErr);
                  envTexture = loadedTex;
                }
                if (this.envTexture && this.envTexture !== envTexture) {
                  this.envTexture.dispose();
                }
                this.envTexture = envTexture;
                scene.environment = envTexture;
                if (scene.environmentIntensity !== undefined) {
                  scene.environmentIntensity = Number(this.data.hdrIntensity || 1.2);
                }
                this.applyRotationAndBackground(THREE_LIB, scene);
                this.refreshEnvMaterials();
                loadedTex.dispose();
              },
              undefined,
              (loadErr) => {
                console.warn('[scene-environment] Error loading custom environmental image, falling back to procedural preset:', loadErr);
                this.setupProceduralEnvironment(THREE_LIB, renderer, scene, pmremGenerator);
              }
            );
            return;
          }

          // 2. Fall back to procedural studio RoomEnvironment preset
          this.setupProceduralEnvironment(THREE_LIB, renderer, scene, pmremGenerator);
        } else {
          scene.environment = null;
          if (hadEnv) {
            this.refreshEnvMaterials();
          }
        }
      },
      setupProceduralEnvironment: function (THREE_LIB, renderer, scene, pmremGenerator) {
        let disposeEnvScene = null;
        try {
          const built = createRoomEnvironmentScene(THREE_LIB);
          const roomEnv = built.envScene;
          disposeEnvScene = built.disposeEnvScene;
          const preset = String(this.data.preset || 'studio-chrome').toLowerCase();

          if (preset === 'sunset') {
            const sunLight = new THREE_LIB.DirectionalLight(0xff8844, 2.5);
            sunLight.position.set(2, 1, 1);
            roomEnv.add(sunLight);
          } else if (preset === 'cyber' || preset === 'night') {
            const neonCyan = new THREE_LIB.PointLight(0x06b6d4, 4.0, 10);
            neonCyan.position.set(3, 2, 2);
            roomEnv.add(neonCyan);
            const neonPink = new THREE_LIB.PointLight(0xec4899, 4.0, 10);
            neonPink.position.set(-3, -1, -2);
            roomEnv.add(neonPink);
          } else if (preset === 'city') {
            const amberFill = new THREE_LIB.DirectionalLight(0xf59e0b, 1.8);
            amberFill.position.set(3, 4, 2);
            roomEnv.add(amberFill);
            const blueSky = new THREE_LIB.DirectionalLight(0x38bdf8, 1.2);
            blueSky.position.set(-2, 3, -2);
            roomEnv.add(blueSky);
          } else if (preset === 'forest') {
            const canopyLight = new THREE_LIB.DirectionalLight(0x10b981, 2.0);
            canopyLight.position.set(1, 4, 1);
            roomEnv.add(canopyLight);
            const earthBounce = new THREE_LIB.DirectionalLight(0xb45309, 0.9);
            earthBounce.position.set(0, -3, 0);
            roomEnv.add(earthBounce);
          }

          const envTexture = pmremGenerator.fromScene(roomEnv, 0.04).texture;
          if (this.envTexture && this.envTexture !== envTexture) {
            this.envTexture.dispose();
          }
          this.envTexture = envTexture;
          scene.environment = envTexture;
          if (scene.environmentIntensity !== undefined) {
            scene.environmentIntensity = Number(this.data.hdrIntensity || 1.2);
          }
          this.applyRotationAndBackground(THREE_LIB, scene);
          this.refreshEnvMaterials();
        } catch (err) {
          console.warn('[scene-environment] Could not initialize RoomEnvironment:', err);
        } finally {
          if (disposeEnvScene) {
            try { disposeEnvScene(); } catch { /* ignore */ }
          }
        }
      },
      remove: function () {
        if (this.envTexture) {
          this.envTexture.dispose();
          this.envTexture = null;
        }
        if (this.pmremGenerator) {
          this.pmremGenerator.dispose();
          this.pmremGenerator = null;
        }
      }
    });
  }

  // =========================================================================
  // 2. DYNAMIC-MATERIALS COMPONENT
  // Traverses the 3D model hierarchy, safely preserving all embedded GLTF/GLB
  // texture maps (diffuse, normal, roughness, metalness, emissive, ao, alpha)
  // while applying PBR lighting parameters and DoubleSide rendering.
  // =========================================================================
  if (!AFRAME.components['dynamic-materials']) {
    AFRAME.registerComponent('dynamic-materials', {
      schema: {
        metalness: { type: 'number', default: -1 },
        roughness: { type: 'number', default: -1 },
        emissive: { type: 'color', default: '' },
        emissiveIntensity: { type: 'number', default: -1 },
        wireframe: { type: 'boolean', default: false },
        opacity: { type: 'number', default: 1.0 },
        transmission: { type: 'number', default: 0.0 },
        ior: { type: 'number', default: 1.5 },
        thickness: { type: 'number', default: 0.5 },
        clearcoat: { type: 'number', default: 0.0 },
        clearcoatRoughness: { type: 'number', default: 0.1 },
        sheen: { type: 'number', default: 0.0 },
        sheenRoughness: { type: 'number', default: 0.5 },
        sheenColor: { type: 'color', default: '#ffffff' },
        normalScale: { type: 'number', default: 1.0 },
        normalMap: { type: 'string', default: '' },
        displacementScale: { type: 'number', default: 0.0 },
        displacementBias: { type: 'number', default: 0.0 },
        displacementMap: { type: 'string', default: '' },
        emissiveMap: { type: 'string', default: '' },
        envMapIntensity: { type: 'number', default: -1 }
      },
      init: function () {
        this.applyMaterials = this.applyMaterials.bind(this);
        this.el.addEventListener('model-loaded', this.applyMaterials);

        if (this.el.getObject3D('mesh')) {
          this.applyMaterials();
        }
      },
      update: function () {
        this.applyMaterials();
      },
      applyMaterials: function () {
        const obj = this.el.getObject3D('mesh');
        if (!obj) return;

        const THREE_LIB = (AFRAME && AFRAME.THREE) ? AFRAME.THREE : THREE;
        const data = this.data;

        obj.traverse((node) => {
          if (node.isMesh) {
            // Ensure smooth normals for realistic surface specular highlights
            if (node.geometry && !node.geometry.attributes.normal) {
              node.geometry.computeVertexNormals();
            }

            if (node.material) {
              const isMulti = Array.isArray(node.material);
              const materials = isMulti ? node.material : [node.material];

              materials.forEach((mat, idx) => {
                let currentMat = mat;

                // Upgrade to MeshPhysicalMaterial if transmission, clearcoat, or sheen are used
                const needsPhysical = (
                  (data.transmission !== undefined && Number(data.transmission) > 0) ||
                  (data.clearcoat !== undefined && Number(data.clearcoat) > 0) ||
                  (data.sheen !== undefined && Number(data.sheen) > 0)
                );

                if (needsPhysical && !currentMat.isMeshPhysicalMaterial) {
                  const physMat = new THREE_LIB.MeshPhysicalMaterial();
                  physMat.copy(currentMat);
                  currentMat = physMat;
                  if (isMulti) {
                    node.material[idx] = currentMat;
                  } else {
                    node.material = currentMat;
                  }
                }

                // Ensure double-sided rendering to prevent backface culling darkness
                currentMat.side = THREE_LIB.DoubleSide;

                // Explicitly sync material fog with Three.js scene fog state
                const sceneEl = this.el?.sceneEl;
                const hasActiveFog = Boolean(sceneEl?.object3D?.fog);
                currentMat.fog = hasActiveFog;

                // Directly bind PBR environment map & intensity to guarantee rich surface reflections
                const envTex = sceneEl?.object3D?.environment;
                if (envTex && (currentMat.isMeshStandardMaterial || currentMat.isMeshPhysicalMaterial)) {
                  currentMat.envMap = envTex;
                  currentMat.envMapIntensity = Number(sceneEl?.object3D?.environmentIntensity || 1.2);
                }

                // Configure color spaces on texture maps
                if (currentMat.map) {
                  if (THREE_LIB.SRGBColorSpace !== undefined) {
                    currentMat.map.colorSpace = THREE_LIB.SRGBColorSpace;
                  } else if (THREE_LIB.sRGBEncoding !== undefined) {
                    currentMat.map.encoding = THREE_LIB.sRGBEncoding;
                  }
                  currentMat.map.needsUpdate = true;
                }

                // Handle custom texture map overrides (normalMap, displacementMap, emissiveMap)
                if (data.normalMap && typeof data.normalMap === 'string' && data.normalMap.trim() !== '') {
                  const cleanUrl = decodeURIComponent(data.normalMap.trim());
                  if (!currentMat.userData.__loadedNormalUrl || currentMat.userData.__loadedNormalUrl !== cleanUrl) {
                    const loader = new THREE_LIB.TextureLoader();
                    loader.load(cleanUrl, (tex) => {
                      tex.wrapS = THREE_LIB.RepeatWrapping;
                      tex.wrapT = THREE_LIB.RepeatWrapping;
                      tex.flipY = false;
                      currentMat.normalMap = tex;
                      currentMat.userData.__loadedNormalUrl = cleanUrl;
                      currentMat.needsUpdate = true;
                    });
                  }
                }

                if (data.displacementMap && typeof data.displacementMap === 'string' && data.displacementMap.trim() !== '') {
                  const cleanUrl = decodeURIComponent(data.displacementMap.trim());
                  if (!currentMat.userData.__loadedDisplacementUrl || currentMat.userData.__loadedDisplacementUrl !== cleanUrl) {
                    const loader = new THREE_LIB.TextureLoader();
                    loader.load(cleanUrl, (tex) => {
                      tex.wrapS = THREE_LIB.RepeatWrapping;
                      tex.wrapT = THREE_LIB.RepeatWrapping;
                      tex.flipY = false;
                      currentMat.displacementMap = tex;
                      currentMat.userData.__loadedDisplacementUrl = cleanUrl;
                      currentMat.needsUpdate = true;
                    });
                  }
                }

                if (data.emissiveMap && typeof data.emissiveMap === 'string' && data.emissiveMap.trim() !== '') {
                  const cleanUrl = decodeURIComponent(data.emissiveMap.trim());
                  if (!currentMat.userData.__loadedEmissiveUrl || currentMat.userData.__loadedEmissiveUrl !== cleanUrl) {
                    const loader = new THREE_LIB.TextureLoader();
                    loader.load(cleanUrl, (tex) => {
                      if (THREE_LIB.SRGBColorSpace !== undefined) {
                        tex.colorSpace = THREE_LIB.SRGBColorSpace;
                      }
                      tex.wrapS = THREE_LIB.RepeatWrapping;
                      tex.wrapT = THREE_LIB.RepeatWrapping;
                      tex.flipY = false;
                      currentMat.emissiveMap = tex;
                      currentMat.userData.__loadedEmissiveUrl = cleanUrl;
                      currentMat.needsUpdate = true;
                    });
                  }
                }

                if (currentMat.emissiveMap) {
                  if (THREE_LIB.SRGBColorSpace !== undefined) {
                    currentMat.emissiveMap.colorSpace = THREE_LIB.SRGBColorSpace;
                  } else if (THREE_LIB.sRGBEncoding !== undefined) {
                    currentMat.emissiveMap.encoding = THREE_LIB.sRGBEncoding;
                  }
                  currentMat.emissiveMap.needsUpdate = true;
                }

                if (currentMat.normalMap) currentMat.normalMap.needsUpdate = true;
                if (currentMat.roughnessMap) currentMat.roughnessMap.needsUpdate = true;
                if (currentMat.metalnessMap) currentMat.metalnessMap.needsUpdate = true;
                if (currentMat.aoMap) currentMat.aoMap.needsUpdate = true;
                if (currentMat.alphaMap) currentMat.alphaMap.needsUpdate = true;

                // Apply explicit user overrides only if configured (>= 0 or non-empty)
                if (data.metalness >= 0 && currentMat.metalness !== undefined) {
                  currentMat.metalness = data.metalness;
                }
                if (data.roughness >= 0 && currentMat.roughness !== undefined) {
                  currentMat.roughness = data.roughness;
                }

                if (data.emissive && data.emissive.trim() !== '' && currentMat.emissive && typeof currentMat.emissive.set === 'function') {
                  currentMat.emissive.set(data.emissive);
                }
                if (data.emissiveIntensity >= 0 && currentMat.emissiveIntensity !== undefined) {
                  currentMat.emissiveIntensity = data.emissiveIntensity;
                }

                currentMat.wireframe = !!data.wireframe;

                if (data.opacity !== undefined && data.opacity < 1.0) {
                  currentMat.opacity = data.opacity;
                  currentMat.transparent = true;
                }

                // Normal map scale depth
                if (data.normalScale !== undefined && currentMat.normalScale) {
                  const ns = Number(data.normalScale);
                  currentMat.normalScale.set(ns, ns);
                }

                // Displacement scale and bias
                if (data.displacementScale !== undefined && currentMat.displacementScale !== undefined) {
                  currentMat.displacementScale = Number(data.displacementScale);
                }
                if (data.displacementBias !== undefined && currentMat.displacementBias !== undefined) {
                  currentMat.displacementBias = Number(data.displacementBias);
                }

                // Transmission & Glass Refraction (MeshPhysicalMaterial)
                if (currentMat.isMeshPhysicalMaterial) {
                  if (data.transmission !== undefined && Number(data.transmission) > 0) {
                    currentMat.transmission = Number(data.transmission);
                    currentMat.transparent = true;
                  }
                  if (data.ior !== undefined) {
                    currentMat.ior = Number(data.ior);
                  }
                  if (data.thickness !== undefined) {
                    currentMat.thickness = Number(data.thickness);
                  }

                  // Clearcoat
                  if (data.clearcoat !== undefined) {
                    currentMat.clearcoat = Number(data.clearcoat);
                  }
                  if (data.clearcoatRoughness !== undefined) {
                    currentMat.clearcoatRoughness = Number(data.clearcoatRoughness);
                  }

                  // Sheen
                  if (data.sheen !== undefined) {
                    currentMat.sheen = Number(data.sheen);
                  }
                  if (data.sheenRoughness !== undefined) {
                    currentMat.sheenRoughness = Number(data.sheenRoughness);
                  }
                  if (data.sheenColor && currentMat.sheenColor) {
                    currentMat.sheenColor.set(data.sheenColor);
                  }
                }

                if (data.envMapIntensity !== undefined && Number(data.envMapIntensity) >= 0) {
                  currentMat.envMapIntensity = Number(data.envMapIntensity);
                }

                currentMat.needsUpdate = true;
              });
            }
          }
        });
      },
      remove: function () {
        this.el.removeEventListener('model-loaded', this.applyMaterials);
      }
    });
  }

  // =========================================================================
  // 3. MODEL-AUTO-CENTER COMPONENT
  // Centers the 3D model bounding box to the target anchor coordinate frame
  // and normalizes any abnormal coordinate dimensions.
  // =========================================================================
  if (!AFRAME.components['model-auto-center']) {
    AFRAME.registerComponent('model-auto-center', {
      schema: {
        enabled: { type: 'boolean', default: true },
        targetSize: { type: 'number', default: 1.0 }
      },
      init: function () {
        this.centerModel = this.centerModel.bind(this);
        this.el.addEventListener('model-loaded', this.centerModel);
        if (this.el.getObject3D('mesh')) {
          this.centerModel();
        }
      },
      centerModel: function () {
        if (!this.data.enabled) return;
        const mesh = this.el.getObject3D('mesh');
        if (!mesh) return;

        let shouldPreserveOrigin = Boolean(mesh.userData?.preserveSceneOrigin);
        if (!shouldPreserveOrigin) {
          mesh.traverse((child) => {
            if (child.userData?.preserveSceneOrigin) {
              shouldPreserveOrigin = true;
            }
          });
        }
        if (shouldPreserveOrigin) return;

        const THREE_LIB = (AFRAME && AFRAME.THREE) ? AFRAME.THREE : THREE;
        const box = new THREE_LIB.Box3();
        let hasMeshes = false;
        mesh.traverse((child) => {
          if (child.isMesh && child.geometry) {
            const name = (child.name || '').toLowerCase();
            const isScreen = /screen|video|display|cinema|tv|bezel/i.test(name) || child.userData?.archetype === 'VIDEO_SCREEN' || child.userData?.archetype === 'CSS3D_YOUTUBE';
            if (!isScreen) {
              box.expandByObject(child);
              hasMeshes = true;
            }
          }
        });
        if (!hasMeshes || box.isEmpty()) {
          box.setFromObject(mesh);
        }
        if (box.isEmpty()) return;

        const size = new THREE_LIB.Vector3();
        box.getSize(size);
        const maxDim = Math.max(size.x, size.y, size.z);

        if (isFinite(maxDim) && maxDim > 0) {
          // Normalize models authored in millimeters (>10 units) or sub-millimeter (<0.05 units)
          if (maxDim > 10 || maxDim < 0.05) {
            const autoScale = this.data.targetSize / maxDim;
            if (isFinite(autoScale) && autoScale > 0) {
              mesh.scale.set(autoScale, autoScale, autoScale);
            }
          }
        }

        // Recompute center after scale normalization and align pivot (ignoring screens)
        const newBox = new THREE_LIB.Box3();
        let hasNewMeshes = false;
        mesh.traverse((child) => {
          if (child.isMesh && child.geometry) {
            const name = (child.name || '').toLowerCase();
            const isScreen = /screen|video|display|cinema|tv|bezel/i.test(name) || child.userData?.archetype === 'VIDEO_SCREEN' || child.userData?.archetype === 'CSS3D_YOUTUBE';
            if (!isScreen) {
              newBox.expandByObject(child);
              hasNewMeshes = true;
            }
          }
        });
        if (!hasNewMeshes || newBox.isEmpty()) {
          newBox.setFromObject(mesh);
        }

        const center = new THREE_LIB.Vector3();
        newBox.getCenter(center);

        if (isFinite(center.x) && isFinite(center.y) && isFinite(center.z)) {
          mesh.position.x -= center.x;
          mesh.position.y -= center.y;
          mesh.position.z -= center.z;
        }
      },
      remove: function () {
        this.el.removeEventListener('model-loaded', this.centerModel);
      }
    });
  }

  // =========================================================================
  // 4. PLAY-GLTF-VIDEO COMPONENT
  // Finds and decodes video textures embedded in GLTF materials or supplied via src,
  // ensures iOS Safari WebKit mobile compatibility (playsinline before src, muted,
  // DOM attached, user gesture unlocking), and forces WebGL texture memory sync on every render frame.
  // =========================================================================
  if (!AFRAME.components['play-gltf-video']) {
    AFRAME.registerComponent('play-gltf-video', {
      schema: {
        src: { type: 'string', default: '' },
        playing: { type: 'boolean', default: true },
        muted: { type: 'boolean', default: false },
        targetMesh: { type: 'string', default: 'auto' },
        flipX: { type: 'boolean', default: false },
        videoScale: { type: 'number', default: 1.0 },
        videoOrientationMode: { type: 'string', default: 'OBJECT_LOCK' },
        videoOffsetX: { type: 'number', default: 0.0 },
        videoOffsetY: { type: 'number', default: 0.0 },
        videoOffsetZ: { type: 'number', default: 0.0 },
        videoRotation: { type: 'number', default: 0.0 },
        videoRotationX: { type: 'number', default: 0.0 },
        videoRotationY: { type: 'number', default: 0.0 },
        videoRotationZ: { type: 'number', default: 0.0 },
        videoOcclusionEnabled: { type: 'boolean', default: true },
        videoTextureRepeatX: { type: 'number', default: 1.0 },
        videoTextureRepeatY: { type: 'number', default: 1.0 },
        videoTextureOffsetX: { type: 'number', default: 0.0 },
        videoTextureOffsetY: { type: 'number', default: 0.0 },
        aspectRatio: { type: 'string', default: '16:9' }
      },
      init: function () {
        this.videos = [];
        this.videoTextures = [];
        this._activeVideoSrc = '';
        this._activeVideoEl = null;
        this._activeYoutubeKey = '';
        this.cssObject = null;
        this.cssTargetNode = null;
        this.youtubeIframe = null;
        this.containerDiv = null;
        this.iframeW = 640;
        this.iframeH = 360;
        this.baseScale = 0.003125;
        this.isMuted = this.data.muted !== undefined ? this.data.muted : false;

        const THREE_LIB = (AFRAME && AFRAME.THREE) ? AFRAME.THREE : THREE;
        this._vWorld = new THREE_LIB.Vector3();
        this._qWorld = new THREE_LIB.Quaternion();
        this._sWorld = new THREE_LIB.Vector3();
        this._vForward = new THREE_LIB.Vector3();

        this.applyVideo = this.applyVideo.bind(this);
        this.unlockVideos = this.unlockVideos.bind(this);
        this.setMuted = this.setMuted.bind(this);
        this.applyCSS3DYouTube = this.applyCSS3DYouTube.bind(this);

        this._getScopeEl = () => {
          const p = this.el?.parentElement;
          if (p && p.tagName !== 'A-SCENE' && typeof p.querySelector === 'function' && p.querySelector('[ar-additional-geometries], [ar-custom-models], [ar-3d-texts], [surface-scatter]')) {
            return p;
          }
          return this.el?.sceneEl || null;
        };

        this.onSceneObjectsUpdated = () => {
          if (this.data?.src && this.data.src.trim() !== '') {
            this.applyVideo();
          }
        };

        this.onSetMute = (e) => {
          const nextMuted = (e && e.detail && e.detail.muted !== undefined) ? e.detail.muted : !this.isMuted;
          this.setMuted(nextMuted);
        };
        this.el.addEventListener('set-video-mute', this.onSetMute);
        window.addEventListener('starwear-set-video-mute', this.onSetMute);
        window.addEventListener('starwear-custom-model-loaded', this.onSceneObjectsUpdated);
        window.addEventListener('starwear-scene-objects-updated', this.onSceneObjectsUpdated);

        this.el.addEventListener('model-loaded', this.applyVideo);
        this.applyVideo();

        // Global interaction listeners to unlock mobile autoplay restrictions and sound if unmuted
        ['pointerdown', 'touchstart', 'click', 'keydown'].forEach((evt) => {
          window.addEventListener(evt, this.unlockVideos, { passive: true });
        });

        // Listen for targetFound and arReady on parent scene
        const sceneEl = this.el.sceneEl;
        if (sceneEl) {
          sceneEl.addEventListener('targetFound', this.applyVideo);
          sceneEl.addEventListener('arReady', this.applyVideo);
          sceneEl.addEventListener('set-video-mute', this.onSetMute);
        }
      },
      setMuted: function (muted) {
        this.isMuted = !!muted;
        if (this.youtubeIframe && this.youtubeIframe.contentWindow) {
          try {
            const func = this.isMuted ? 'mute' : 'unMute';
            this.youtubeIframe.contentWindow.postMessage(
              JSON.stringify({ event: 'command', func: func, args: [] }),
              '*'
            );
            if (!this.isMuted) {
              this.youtubeIframe.contentWindow.postMessage(
                JSON.stringify({ event: 'command', func: 'setVolume', args: [100] }),
                '*'
              );
            }
          } catch (e) {}
        }
        if (this.videos && this.videos.length > 0) {
          this.videos.forEach((v) => {
            if (v) {
              v.muted = this.isMuted;
              if (!this.isMuted) {
                v.volume = 1.0;
                if (this.data.playing && v.paused) {
                  v.play().catch(() => {});
                }
              }
            }
          });
        }
        if (typeof this._updateMuteBadge === 'function') {
          this._updateMuteBadge();
        }
        window.dispatchEvent(
          new CustomEvent('starwear-video-mute-status', { detail: { muted: this.isMuted } })
        );
      },
      unlockVideos: function () {
        if (!this.data.playing) return;
        if (this.videos && this.videos.length > 0) {
          this.videos.forEach((v) => {
            if (v && v.paused) {
              v.play().catch(() => {});
            }
            if (!this.isMuted) {
              v.muted = false;
              v.volume = 1.0;
            }
          });
        }
        if (this.youtubeIframe && this.youtubeIframe.contentWindow) {
          try {
            this.youtubeIframe.contentWindow.postMessage(
              JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
              '*'
            );
            if (!this.isMuted) {
              this.youtubeIframe.contentWindow.postMessage(
                JSON.stringify({ event: 'command', func: 'unMute', args: [] }),
                '*'
              );
              this.youtubeIframe.contentWindow.postMessage(
                JSON.stringify({ event: 'command', func: 'setVolume', args: [100] }),
                '*'
              );
            }
          } catch {}
        }
      },
      update: function (oldData) {
        if (!oldData || oldData.src !== this.data.src || oldData.targetMesh !== this.data.targetMesh || oldData.flipX !== this.data.flipX || oldData.aspectRatio !== this.data.aspectRatio) {
          this.applyVideo();
        } else if (
          oldData && (
            oldData.videoTextureRepeatX !== this.data.videoTextureRepeatX ||
            oldData.videoTextureRepeatY !== this.data.videoTextureRepeatY ||
            oldData.videoTextureOffsetX !== this.data.videoTextureOffsetX ||
            oldData.videoTextureOffsetY !== this.data.videoTextureOffsetY ||
            oldData.videoRotation !== this.data.videoRotation
          )
        ) {
          if (this.videoTextures) {
            this.videoTextures.forEach((tex) => this.applyTextureFlip(tex, this.data.flipX));
          }
        }
        if (oldData && oldData.muted !== this.data.muted) {
          this.setMuted(this.data.muted);
        }
        if (!oldData || oldData.playing !== this.data.playing) {
          if (this.youtubeIframe && this.youtubeIframe.contentWindow) {
            const cmd = this.data.playing ? 'playVideo' : 'pauseVideo';
            try {
              this.youtubeIframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: cmd, args: [] }), '*');
            } catch {}
          }
          if (this.data.playing) {
            if (this.videos) {
              this.videos.forEach((v) => {
                if (v && v.paused) v.play().catch(() => {});
              });
            }
          } else {
            if (this.videos) {
              this.videos.forEach((v) => {
                if (v && !v.paused) v.pause();
              });
            }
          }
        }
      },
      applyTextureFlip: function (tex, isFlipX) {
        if (!tex) return;
        const THREE_LIB = (AFRAME && AFRAME.THREE) ? AFRAME.THREE : THREE;
        const flip = isFlipX !== undefined ? isFlipX : this.data.flipX;
        const repX = (this.data.videoTextureRepeatX || 1.0) * (flip ? -1 : 1);
        const repY = this.data.videoTextureRepeatY || 1.0;
        const offX = (this.data.videoTextureOffsetX || 0.0) + (flip ? 1.0 : 0.0);
        const offY = this.data.videoTextureOffsetY || 0.0;
        const rot = ((this.data.videoRotation || 0.0) * Math.PI) / 180;

        tex.wrapS = THREE_LIB.RepeatWrapping;
        tex.wrapT = THREE_LIB.RepeatWrapping;
        tex.repeat.set(repX, repY);
        tex.offset.set(offX, offY);
        tex.center.set(0.5, 0.5);
        tex.rotation = rot;
        tex.matrixAutoUpdate = true;
        if (tex.updateMatrix) tex.updateMatrix();
        tex.needsUpdate = true;
      },
      applyCSS3DYouTube: function (youtubeId, targetNode, aspectRatio = '16:9') {
        if (!youtubeId) return;
        const sceneEl = this.el.sceneEl;
        if (!sceneEl) return;

        const THREE_LIB = (AFRAME && AFRAME.THREE) ? AFRAME.THREE : THREE;
        this.youtubeId = youtubeId;
        this.cssTargetNode = targetNode || this.el.getObject3D('mesh');

        const styleTargetBezel = (nodeToStyle) => {
          if (!nodeToStyle) return;
          const applyBezelToMesh = (meshNode) => {
            if (!meshNode || !meshNode.isMesh || !meshNode.material) return;
            const materials = Array.isArray(meshNode.material) ? meshNode.material : [meshNode.material];
            const targetSlots = getVideoTargetMaterialSlots(meshNode, materials);
            materials.forEach((mat, idx) => {
              if (targetSlots.includes(idx)) {
                backupMaterialPreVideoState(mat);
                if (mat.color) mat.color.setHex(0x0e1322);
                mat.roughness = 0.3;
                mat.metalness = 0.8;
                if (mat.emissive) mat.emissive.setHex(0x1e1b4b);
                mat.emissiveIntensity = 0.2;
                mat.needsUpdate = true;
              }
            });
          };
          if (nodeToStyle.isMesh) {
            applyBezelToMesh(nodeToStyle);
          } else if (typeof nodeToStyle.traverse === 'function') {
            nodeToStyle.traverse(applyBezelToMesh);
          }
        };

        const computeTargetBaseScale = (nodeRef, wPx) => {
          let calcMesh = nodeRef;
          if (calcMesh && !calcMesh.isMesh && calcMesh.traverse) {
            calcMesh.traverse((c) => {
              if (!calcMesh.isMesh && c.isMesh && c.geometry) calcMesh = c;
            });
          }
          let targetW = 0.5;
          let spawnPos = new THREE_LIB.Vector3(0, 1.2, 0);
          if (calcMesh && calcMesh.geometry) {
            if (!calcMesh.geometry.boundingBox) calcMesh.geometry.computeBoundingBox();
            if (calcMesh.geometry.boundingBox) {
              const bBox = calcMesh.geometry.boundingBox;
              const bSize = new THREE_LIB.Vector3();
              const bCenter = new THREE_LIB.Vector3();
              bBox.getSize(bSize);
              bBox.getCenter(bCenter);
              targetW = Math.max(bSize.x, 0.05);
              const localCenter = bCenter.clone();
              localCenter.applyMatrix4(calcMesh.matrixWorld);
              spawnPos.copy(localCenter);
            }
          }
          return { baseScale: targetW / wPx, spawnPos, calcMesh };
        };

        const ytKey = `${youtubeId}|${aspectRatio}`;

        // 1. Ensure scene-wide CSS3DRenderer overlay exists
        let cssRenderer = sceneEl._css3dRenderer;
        let cssScene = sceneEl._css3dScene;

        if (!cssRenderer) {
          cssRenderer = new CSS3DRenderer();
          const container = sceneEl.canvas?.parentElement || sceneEl;
          const w = container.clientWidth || window.innerWidth;
          const h = container.clientHeight || window.innerHeight;
          cssRenderer.setSize(w, h);

          const dom = cssRenderer.domElement;
          dom.id = 'aframe-css3d-canvas-overlay';
          dom.style.position = 'absolute';
          dom.style.top = '0';
          dom.style.left = '0';
          dom.style.width = '100%';
          dom.style.height = '100%';
          dom.style.pointerEvents = 'none';
          dom.style.zIndex = '10';

          container.appendChild(dom);

          cssScene = new THREE_LIB.Scene();
          sceneEl._css3dRenderer = cssRenderer;
          sceneEl._css3dScene = cssScene;

          const handleResize = () => {
            if (sceneEl.canvas && cssRenderer) {
              const rw = sceneEl.canvas.parentElement ? sceneEl.canvas.parentElement.clientWidth : window.innerWidth;
              const rh = sceneEl.canvas.parentElement ? sceneEl.canvas.parentElement.clientHeight : window.innerHeight;
              cssRenderer.setSize(rw, rh);
            }
          };
          window.addEventListener('resize', handleResize);
          sceneEl._css3dResizeHandler = handleResize;
        }

        // Reuse existing YouTube iframe if the video ID and aspect ratio have not changed
        if (this.cssObject && cssScene && this._activeYoutubeKey === ytKey) {
          const { baseScale, spawnPos, calcMesh } = computeTargetBaseScale(this.cssTargetNode, this.iframeW || 640);
          this.baseScale = baseScale;
          this.cssObject.scale.set(baseScale, baseScale, baseScale);
          this.cssObject.position.copy(spawnPos);
          if (calcMesh) {
            calcMesh.getWorldQuaternion(this.cssObject.quaternion);
          }
          styleTargetBezel(this.cssTargetNode);
          return;
        }

        // 2. Remove existing CSS3DObject if present on this component
        if (this.cssObject && cssScene) {
          cssScene.remove(this.cssObject);
          this.cssObject = null;
        }
        this._activeYoutubeKey = ytKey;

        // 3. Aspect ratio sizing
        let iframeW = 640;
        let iframeH = 360;
        if (aspectRatio === '9:16') {
          iframeW = 360;
          iframeH = 640;
        } else if (aspectRatio === '21:9') {
          iframeW = 840;
          iframeH = 360;
        }

        // 4. Create HTML iframe wrapper
        const containerDiv = document.createElement('div');
        containerDiv.style.width = `${iframeW}px`;
        containerDiv.style.height = `${iframeH}px`;
        containerDiv.style.background = '#090d16';
        containerDiv.style.borderRadius = '12px';
        containerDiv.style.overflow = 'hidden';
        containerDiv.style.position = 'relative';
        containerDiv.style.pointerEvents = 'auto'; // allow user interaction with YouTube player
        containerDiv.style.boxShadow = '0 20px 50px rgba(0,0,0,0.85)';
        containerDiv.style.border = '2px solid rgba(99, 102, 241, 0.5)';
        containerDiv.style.backfaceVisibility = 'hidden';
        containerDiv.style.webkitBackfaceVisibility = 'hidden';
        containerDiv.style.transition = 'opacity 0.12s ease-out';

        const iframe = document.createElement('iframe');
        iframe.style.width = '100%';
        iframe.style.height = '100%';
        iframe.style.border = '0px';
        const originParam = typeof window !== 'undefined' ? `&origin=${encodeURIComponent(window.location.origin)}` : '';
        iframe.src = `https://www.youtube-nocookie.com/embed/${youtubeId}?enablejsapi=1&autoplay=1&mute=1&controls=1&loop=1&playlist=${youtubeId}${originParam}`;
        iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
        iframe.allowFullscreen = true;

        iframe.addEventListener('load', () => {
          if (!this.isMuted) {
            setTimeout(() => {
              try {
                iframe.contentWindow?.postMessage(
                  JSON.stringify({ event: 'command', func: 'unMute', args: [] }),
                  '*'
                );
                iframe.contentWindow?.postMessage(
                  JSON.stringify({ event: 'command', func: 'setVolume', args: [100] }),
                  '*'
                );
              } catch (e) {}
            }, 600);
          }
        });

        containerDiv.appendChild(iframe);
        this.youtubeIframe = iframe;
        this.containerDiv = containerDiv;
        this.iframeW = iframeW;
        this.iframeH = iframeH;

        // Floating Sound Badge on the 3D screen overlay
        const muteBadge = document.createElement('button');
        muteBadge.type = 'button';
        muteBadge.className = 'aframe-youtube-sound-toggle';
        muteBadge.style.cssText = 'position:absolute;top:12px;right:12px;z-index:99;background:rgba(15,23,42,0.9);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);color:white;border:1px solid rgba(255,255,255,0.3);border-radius:9999px;padding:6px 12px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:12px;font-weight:700;cursor:pointer;display:flex;align-items:center;gap:6px;box-shadow:0 4px 15px rgba(0,0,0,0.7);pointer-events:auto;user-select:none;transition:transform 0.15s ease;';

        const updateMuteBadgeUI = () => {
          if (this.isMuted) {
            muteBadge.innerHTML = '<span style="font-size:14px;">🔇</span><span>Sound Off (Tap to Unmute)</span>';
            muteBadge.style.background = 'rgba(225, 29, 72, 0.9)';
            muteBadge.style.borderColor = 'rgba(253, 164, 175, 0.5)';
          } else {
            muteBadge.innerHTML = '<span style="font-size:14px;">🔊</span><span>Sound On (Tap to Mute)</span>';
            muteBadge.style.background = 'rgba(16, 185, 129, 0.9)';
            muteBadge.style.borderColor = 'rgba(110, 231, 183, 0.5)';
          }
        };
        this._updateMuteBadge = updateMuteBadgeUI;
        updateMuteBadgeUI();

        const handleBadgeToggle = (e) => {
          e.stopPropagation();
          e.preventDefault();
          this.setMuted(!this.isMuted);
        };
        muteBadge.addEventListener('click', handleBadgeToggle);
        muteBadge.addEventListener('touchend', handleBadgeToggle);
        containerDiv.appendChild(muteBadge);

        // 5. Create CSS3DObject
        const cssObject = new CSS3DObject(containerDiv);
        let calcMesh = this.cssTargetNode;
        if (calcMesh && !calcMesh.isMesh && calcMesh.traverse) {
          calcMesh.traverse((c) => {
            if (!calcMesh.isMesh && c.isMesh && c.geometry) calcMesh = c;
          });
        }

        let targetW = 0.5;
        let spawnPos = new THREE_LIB.Vector3(0, 1.2, 0);
        if (calcMesh && calcMesh.geometry) {
          if (!calcMesh.geometry.boundingBox) calcMesh.geometry.computeBoundingBox();
          if (calcMesh.geometry.boundingBox) {
            const bBox = calcMesh.geometry.boundingBox;
            const bSize = new THREE_LIB.Vector3();
            const bCenter = new THREE_LIB.Vector3();
            bBox.getSize(bSize);
            bBox.getCenter(bCenter);
            targetW = Math.max(bSize.x, 0.05);
            const localCenter = bCenter.clone();
            localCenter.applyMatrix4(calcMesh.matrixWorld);
            spawnPos.copy(localCenter);
          }
        }
        const baseScale = targetW / iframeW;

        cssObject.scale.set(baseScale, baseScale, baseScale);
        cssObject.position.copy(spawnPos);
        if (calcMesh) {
          calcMesh.getWorldQuaternion(cssObject.quaternion);
        }

        cssScene.add(cssObject);
        this.cssObject = cssObject;
        this.baseScale = baseScale;

        // Wire targetFound and targetLost tracking sync listeners
        if (!this._onTargetFound) {
          this._onTargetFound = () => {
            this.isTargetLost = false;
            if (this.cssObject) {
              this.cssObject.visible = true;
              if (this.cssObject.element) this.cssObject.element.style.display = 'block';
            }
          };
          this._onTargetLost = () => {
            this.isTargetLost = true;
            if (this.cssObject) {
              this.cssObject.visible = false;
              if (this.cssObject.element) this.cssObject.element.style.display = 'none';
            }
          };
          sceneEl.addEventListener('targetFound', this._onTargetFound);
          sceneEl.addEventListener('targetLost', this._onTargetLost);
          this.el.addEventListener('targetFound', this._onTargetFound);
          this.el.addEventListener('targetLost', this._onTargetLost);
          if (this.el.parentElement) {
            this.el.parentElement.addEventListener('targetFound', this._onTargetFound);
            this.el.parentElement.addEventListener('targetLost', this._onTargetLost);
          }
        }

        // 6. Style backing WebGL screen mesh so it acts as bezel
        styleTargetBezel(this.cssTargetNode);
      },
      applyVideo: function () {
        const obj = this.el.getObject3D('mesh') || null;
        const scopeEl = typeof this._getScopeEl === 'function' ? this._getScopeEl() : this.el.sceneEl;
        const THREE_LIB = (AFRAME && AFRAME.THREE) ? AFRAME.THREE : THREE;
        const srcTrimmed = (this.data.src || '').trim();

        const teardownWebGLVideo = () => {
          if (this.videos && this.videos.length > 0) {
            this.videos.forEach((v) => {
              try {
                v.pause();
                v.removeAttribute('src');
                v.load();
                v.remove();
              } catch { /* ignore */ }
            });
          }
          if (this.videoTextures && this.videoTextures.length > 0) {
            this.videoTextures.forEach((t) => {
              try { t.dispose(); } catch { /* ignore */ }
            });
          }
          this.videos = [];
          this.videoTextures = [];
          this._activeVideoSrc = '';
          this._activeVideoEl = null;
        };

        const teardownCSS3D = () => {
          if (this.cssObject && this.el.sceneEl?._css3dScene) {
            try { this.el.sceneEl._css3dScene.remove(this.cssObject); } catch { /* ignore */ }
            this.cssObject = null;
          }
          if (this.youtubeIframe && this.youtubeIframe.parentElement) {
            try { this.youtubeIframe.parentElement.remove(); } catch { /* ignore */ }
            this.youtubeIframe = null;
          }
          this._activeYoutubeKey = '';
          this.cssTargetNode = null;
        };

        const {
          finalTargetMeshes,
          allMeshes,
          primaryTargetNode
        } = resolveSceneVideoTargets(this.data.targetMesh || 'auto', {
          rootModelObj: obj,
          scopeEl,
          sceneGroups: typeof window !== 'undefined' ? window.__starwearSceneGroups : null
        });

        // Check if GLTF root model has embedded video metadata when explicit src is empty
        let hasEmbeddedModelVideo = false;
        if (!srcTrimmed && obj) {
          if (obj.userData && (obj.userData.videoId || obj.userData.youtubeId || obj.userData.videoUrl || obj.userData.videoSrc)) {
            hasEmbeddedModelVideo = true;
          } else {
            obj.traverse((n) => {
              if (hasEmbeddedModelVideo) return;
              const u = n.userData || {};
              if (u.videoId || u.youtubeId || u.videoUrl || u.videoSrc || u.video) {
                hasEmbeddedModelVideo = true;
                return;
              }
              if (n.isMesh && n.material) {
                const mats = Array.isArray(n.material) ? n.material : [n.material];
                for (const m of mats) {
                  const md = m?.userData || {};
                  if (md.videoId || md.youtubeId || md.videoUrl || md.videoSrc || md.video) {
                    hasEmbeddedModelVideo = true;
                    break;
                  }
                  if (m?.map?.isVideoTexture || m?.map?.image instanceof HTMLVideoElement) {
                    hasEmbeddedModelVideo = true;
                    break;
                  }
                }
              }
            });
          }
        }

        // If src is explicitly empty and no embedded video exists, tear down overlays / textures and restore materials
        if (!srcTrimmed && !hasEmbeddedModelVideo) {
          teardownWebGLVideo();
          teardownCSS3D();
          allMeshes.forEach((node) => restoreMeshPreVideoMaterial(node));
          return;
        }

        if (!obj && allMeshes.length === 0) return;

        // Check for YouTube video source (via component src, or embedded model userData)
        let ytId = '';
        let ytTargetNode = primaryTargetNode || finalTargetMeshes[0] || null;
        let ytAspect = this.data.aspectRatio || '16:9';

        if (srcTrimmed && isYouTubeUrl(srcTrimmed)) {
          ytId = extractYouTubeId(srcTrimmed);
          if (isYouTubeShortUrl(srcTrimmed) && (!this.data.aspectRatio || this.data.aspectRatio === '16:9')) {
            ytAspect = '9:16';
          }
        }

        // 1. Check root group/model obj.userData
        if (!ytId && obj && obj.userData) {
          const rootData = obj.userData;
          if (rootData.videoId || rootData.youtubeId) {
            ytId = rootData.videoId || rootData.youtubeId;
            if (rootData.aspectRatio) ytAspect = rootData.aspectRatio;
          } else if (rootData.videoUrl && isYouTubeUrl(rootData.videoUrl)) {
            ytId = extractYouTubeId(rootData.videoUrl);
            if (rootData.aspectRatio) ytAspect = rootData.aspectRatio;
            else if (isYouTubeShortUrl(rootData.videoUrl)) ytAspect = '9:16';
          } else if (rootData.videoSrc && isYouTubeUrl(rootData.videoSrc)) {
            ytId = extractYouTubeId(rootData.videoSrc);
            if (rootData.aspectRatio) ytAspect = rootData.aspectRatio;
            else if (isYouTubeShortUrl(rootData.videoSrc)) ytAspect = '9:16';
          }

          if (ytId && (rootData.videoTargetMeshName || rootData.videoTargetMeshUuid)) {
            const targetName = (rootData.videoTargetMeshName || '').toLowerCase();
            const targetUuid = (rootData.videoTargetMeshUuid || '').toLowerCase();
            obj.traverse((node) => {
              if (node.isMesh && ((node.name && node.name.toLowerCase() === targetName) || (node.uuid && node.uuid.toLowerCase() === targetUuid))) {
                ytTargetNode = node;
              }
            });
          }
        }

        // 2. Check child meshes, groups, and material slots
        if (!ytId && obj) {
          obj.traverse((node) => {
            if (ytId) return;
            const uData = node.userData || {};
            if (uData.videoId || uData.youtubeId) {
              ytId = uData.videoId || uData.youtubeId;
              ytTargetNode = node.isMesh ? node : (node.children?.find((c) => c.isMesh) || node);
              if (uData.aspectRatio) ytAspect = uData.aspectRatio;
            } else if (uData.videoUrl && isYouTubeUrl(uData.videoUrl)) {
              ytId = extractYouTubeId(uData.videoUrl);
              ytTargetNode = node.isMesh ? node : (node.children?.find((c) => c.isMesh) || node);
              if (uData.aspectRatio) ytAspect = uData.aspectRatio;
            } else if (uData.videoSrc && isYouTubeUrl(uData.videoSrc)) {
              ytId = extractYouTubeId(uData.videoSrc);
              ytTargetNode = node.isMesh ? node : (node.children?.find((c) => c.isMesh) || node);
              if (uData.aspectRatio) ytAspect = uData.aspectRatio;
              else if (isYouTubeShortUrl(uData.videoSrc)) ytAspect = '9:16';
            } else if (node.isMesh && node.material) {
              const mats = Array.isArray(node.material) ? node.material : [node.material];
              for (const m of mats) {
                const mData = m?.userData || {};
                if (mData.videoId || mData.youtubeId) {
                  ytId = mData.videoId || mData.youtubeId;
                  ytTargetNode = node;
                  if (mData.aspectRatio) ytAspect = mData.aspectRatio;
                  break;
                } else if (mData.videoUrl && isYouTubeUrl(mData.videoUrl)) {
                  ytId = extractYouTubeId(mData.videoUrl);
                  ytTargetNode = node;
                  if (mData.aspectRatio) ytAspect = mData.aspectRatio;
                  else if (isYouTubeShortUrl(mData.videoUrl)) ytAspect = '9:16';
                  break;
                } else if (mData.videoSrc && isYouTubeUrl(mData.videoSrc)) {
                  ytId = extractYouTubeId(mData.videoSrc);
                  ytTargetNode = node;
                  if (mData.aspectRatio) ytAspect = mData.aspectRatio;
                  else if (isYouTubeShortUrl(mData.videoSrc)) ytAspect = '9:16';
                  break;
                }
              }
            }
          });
        }

        if (ytId && !ytTargetNode && finalTargetMeshes.length > 0) {
          ytTargetNode = finalTargetMeshes[0];
        }

        if (ytId && ytTargetNode) {
          teardownWebGLVideo();
          const ytMeshes = new Set();
          if (ytTargetNode.isMesh) ytMeshes.add(ytTargetNode);
          else ytTargetNode.traverse?.((n) => { if (n.isMesh) ytMeshes.add(n); });
          allMeshes.forEach((node) => {
            if (!ytMeshes.has(node)) {
              restoreMeshPreVideoMaterial(node);
            }
          });
          this.applyCSS3DYouTube(ytId, ytTargetNode, ytAspect);
          return;
        } else if (this.cssObject) {
          teardownCSS3D();
        }

        const isFlip = !!this.data.flipX;

        // 1. If explicit video src is provided on component, create/reuse VideoTexture and map to target object(s)
        if (srcTrimmed !== '' && !isYouTubeUrl(srcTrimmed)) {
          let video = this._activeVideoEl;
          if (!video || this._activeVideoSrc !== srcTrimmed) {
            teardownWebGLVideo();
            video = createOrActivateVideoElement(srcTrimmed);
            if (video) {
              video.muted = this.isMuted;
              this._activeVideoSrc = srcTrimmed;
              this._activeVideoEl = video;
              this.videos.push(video);
            }
          }

          if (video) {
            const ensureOrientationTex = (wantFlipY) => {
              let existing = this.videoTextures.find((t) => Boolean(t.flipY) === Boolean(wantFlipY));
              if (!existing) {
                existing = new THREE_LIB.VideoTexture(video);
                if (THREE_LIB.SRGBColorSpace !== undefined) {
                  existing.colorSpace = THREE_LIB.SRGBColorSpace;
                }
                existing.minFilter = THREE_LIB.LinearFilter;
                existing.magFilter = THREE_LIB.LinearFilter;
                existing.generateMipmaps = false;
                existing.flipY = Boolean(wantFlipY);
                this.videoTextures.push(existing);
              }
              this.applyTextureFlip(existing, isFlip);
              return existing;
            };

            // Restore any non-target meshes back to their pre-video materials
            allMeshes.forEach((node) => {
              if (!finalTargetMeshes.includes(node)) {
                restoreMeshPreVideoMaterial(node);
              }
            });

            finalTargetMeshes.forEach((node) => {
              const materials = Array.isArray(node.material) ? node.material : [node.material];
              const targetSlots = getVideoTargetMaterialSlots(node, materials);
              // Procedural shapes/planes/3D texts use standard OpenGL UVs (flipY = true); GLTF models use glTF UVs (flipY = false)
              const texForNode = ensureOrientationTex(isProceduralNonGltfMesh(node));

              materials.forEach((mat, idx) => {
                if (targetSlots.includes(idx)) {
                  backupMaterialPreVideoState(mat);
                  mat.map = texForNode;
                  mat.emissiveMap = texForNode;
                  if (mat.color && typeof mat.color.set === 'function') {
                    mat.color.set(0xffffff);
                  }
                  if (mat.emissive && typeof mat.emissive.set === 'function') {
                    mat.emissive.set(0xffffff);
                  }
                  mat.emissiveIntensity = 0.5;
                  mat.needsUpdate = true;
                } else if (mat?.userData?.__hasMappedVideo) {
                  restoreMeshPreVideoMaterial({ isMesh: true, material: mat });
                }
              });
            });
          }
          return;
        }

        // 2. Discover embedded video textures, node.userData video URLs, and texture video URIs (only if no explicit src)
        if (!srcTrimmed && obj) {
          teardownWebGLVideo();
          obj.traverse((node) => {
            if (node.isMesh && node.material) {
              const materials = Array.isArray(node.material) ? node.material : [node.material];
              
              // Check if node or material has a videoUrl in userData (e.g. from Studio 4D*4 export)
              const nodeVideoUrl = node.userData?.videoUrl || node.userData?.videoSrc || node.userData?.video ||
                materials.find((m) => m?.userData?.videoUrl)?.userData?.videoUrl || '';

              if (nodeVideoUrl) {
                const video = createOrActivateVideoElement(nodeVideoUrl);
                if (video) {
                  const vTex = new THREE_LIB.VideoTexture(video);
                  if (THREE_LIB.SRGBColorSpace !== undefined) {
                    vTex.colorSpace = THREE_LIB.SRGBColorSpace;
                  }
                  vTex.minFilter = THREE_LIB.LinearFilter;
                  vTex.magFilter = THREE_LIB.LinearFilter;
                  vTex.generateMipmaps = false;
                  vTex.flipY = false;
                  this.applyTextureFlip(vTex, isFlip);

                  const targetSlot = typeof node.userData?.videoTargetMaterialIndex === 'number'
                    ? node.userData.videoTargetMaterialIndex
                    : null;

                  materials.forEach((mat, idx) => {
                    const isTarget = targetSlot !== null
                      ? idx === targetSlot
                      : (mat?.userData?.hasVideo || mat?.userData?.isVideoLayer || materials.length === 1 || (node.userData?.archetype === 'VIDEO_SCREEN' && idx === 4));

                    if (isTarget) {
                      mat.map = vTex;
                      mat.emissiveMap = vTex;
                      if (mat.color && typeof mat.color.set === 'function') {
                        mat.color.set(0xffffff);
                      }
                      if (mat.emissive && typeof mat.emissive.set === 'function') {
                        mat.emissive.set(0xffffff);
                      }
                      mat.emissiveIntensity = 0.4;
                      mat.needsUpdate = true;
                    }
                  });

                  if (!this.videos.includes(video)) this.videos.push(video);
                  if (!this.videoTextures.includes(vTex)) this.videoTextures.push(vTex);
                }
              }

              materials.forEach((mat) => {
                const maps = [
                  'map',
                  'emissiveMap',
                  'alphaMap',
                  'roughnessMap',
                  'metalnessMap',
                  'aoMap',
                  'bumpMap',
                  'normalMap',
                  'displacementMap'
                ];
                maps.forEach((mapName) => {
                  if (mat[mapName]) {
                    const tex = mat[mapName];
                    let video = null;
                    let vTex = null;

                    // Case A: Texture is already a VideoTexture or image is a video tag
                    if (tex.image && (tex.image.tagName === 'VIDEO' || tex.image instanceof HTMLVideoElement)) {
                      video = createOrActivateVideoElement(tex.image);
                      vTex = tex;
                    } else if (tex.source && tex.source.data && (tex.source.data.tagName === 'VIDEO' || tex.source.data instanceof HTMLVideoElement)) {
                      video = createOrActivateVideoElement(tex.source.data);
                      vTex = tex;
                    } else if (mat.userData && mat.userData.video) {
                      video = createOrActivateVideoElement(mat.userData.video);
                      vTex = tex;
                    } else if (tex.isVideoTexture && tex.image) {
                      video = createOrActivateVideoElement(tex.image);
                      vTex = tex;
                    }
                    // Case B: Texture image URL is a video file (.mp4, .webm, .mov, etc.)
                    else if (tex.image && typeof tex.image.src === 'string' && /\.(mp4|webm|mov|ogg)($|\?)/i.test(tex.image.src)) {
                      video = createOrActivateVideoElement(tex.image.src);
                      vTex = new THREE_LIB.VideoTexture(video);
                      if (THREE_LIB.SRGBColorSpace !== undefined) {
                        vTex.colorSpace = THREE_LIB.SRGBColorSpace;
                      }
                      vTex.minFilter = THREE_LIB.LinearFilter;
                      vTex.magFilter = THREE_LIB.LinearFilter;
                      vTex.generateMipmaps = false;
                      vTex.flipY = false;
                      mat[mapName] = vTex;
                      mat.needsUpdate = true;
                    }

                    if (video && vTex) {
                      this.applyTextureFlip(vTex, isFlip);
                      if (!this.videos.includes(video)) {
                        this.videos.push(video);
                      }
                      if (!this.videoTextures.includes(vTex)) {
                        this.videoTextures.push(vTex);
                      }
                      if (this.data.playing) {
                        video.play().catch(() => {});
                      }
                    }
                  }
                });
              });
            }
          });
        }
      },
      tick: function () {
        // 1. Synchronize CSS3D YouTube overlay with target 3D screen mesh
        if (this.cssObject && this.cssTargetNode) {
          const sceneEl = this.el.sceneEl;
          const THREE_LIB = (AFRAME && AFRAME.THREE) ? AFRAME.THREE : THREE;

          if (!this._tempWorldPos) {
            this._tempWorldPos = new THREE_LIB.Vector3();
            this._tempWorldQuat = new THREE_LIB.Quaternion();
            this._tempWorldScale = new THREE_LIB.Vector3();
          }

          let target = this.cssTargetNode;
          if (!target.isMesh) {
            target.traverse?.((c) => {
              if (!target.isMesh && c.isMesh && c.geometry) target = c;
            });
          }

          target.getWorldPosition(this._tempWorldPos);
          target.getWorldQuaternion(this._tempWorldQuat);
          target.getWorldScale(this._tempWorldScale);

          // Base orientation locked 1:1 to target object's world quaternion
          const orientMode = this.data.videoOrientationMode || target.userData?.videoOrientationMode || 'OBJECT_LOCK';
          let baseQuat = this._tempWorldQuat.clone();

          if (orientMode === 'BACK_FACE') {
            baseQuat.multiply(new THREE_LIB.Quaternion().setFromAxisAngle(new THREE_LIB.Vector3(0, 1, 0), Math.PI));
          } else if (orientMode === 'TOP_FACE') {
            baseQuat.multiply(new THREE_LIB.Quaternion().setFromAxisAngle(new THREE_LIB.Vector3(1, 0, 0), -Math.PI / 2));
          } else if (orientMode === 'BOTTOM_FACE') {
            baseQuat.multiply(new THREE_LIB.Quaternion().setFromAxisAngle(new THREE_LIB.Vector3(1, 0, 0), Math.PI / 2));
          } else if (orientMode === 'RIGHT_FACE') {
            baseQuat.multiply(new THREE_LIB.Quaternion().setFromAxisAngle(new THREE_LIB.Vector3(0, 1, 0), Math.PI / 2));
          } else if (orientMode === 'LEFT_FACE') {
            baseQuat.multiply(new THREE_LIB.Quaternion().setFromAxisAngle(new THREE_LIB.Vector3(0, 1, 0), -Math.PI / 2));
          } else if (orientMode === 'SURFACE_NORMAL' && target && target.geometry) {
            const slotIdx = typeof target.userData?.videoTargetMaterialIndex === 'number'
              ? target.userData.videoTargetMaterialIndex
              : 0;
            const frame = computeGeometrySurfaceFrame(target, slotIdx);
            baseQuat.copy(frame.worldQuat);
          }

          // 3-Axis Euler Rotation in Object Space (Pitch X, Yaw Y, Roll Z)
          const rotXDeg = this.data.videoRotationX !== undefined && this.data.videoRotationX !== 0
            ? this.data.videoRotationX
            : Number(target.userData?.videoRotationX || 0);
          const rotYDeg = this.data.videoRotationY !== undefined && this.data.videoRotationY !== 0
            ? this.data.videoRotationY
            : Number(target.userData?.videoRotationY || 0);
          const rotZDeg = this.data.videoRotationZ !== undefined && this.data.videoRotationZ !== 0
            ? this.data.videoRotationZ
            : Number(target.userData?.videoRotationZ ?? (target.userData?.videoRotation ?? (this.data.videoRotation || 0)));

          const rotX = THREE_LIB.MathUtils.degToRad(rotXDeg);
          const rotY = THREE_LIB.MathUtils.degToRad(rotYDeg);
          const rotZ = THREE_LIB.MathUtils.degToRad(rotZDeg);

          if (rotX !== 0 || rotY !== 0 || rotZ !== 0) {
            const userRotQuat = new THREE_LIB.Quaternion().setFromEuler(new THREE_LIB.Euler(rotX, rotY, rotZ, 'YXZ'));
            baseQuat.multiply(userRotQuat);
          }
          this.cssObject.quaternion.copy(baseQuat);

          // Local center calculation from geometry bounding box
          let localCenter = new THREE_LIB.Vector3(0, 0, 0);
          let localNormal = new THREE_LIB.Vector3(0, 0, 1);
          let localRight = new THREE_LIB.Vector3(1, 0, 0);
          let localUp = new THREE_LIB.Vector3(0, 1, 0);

          if (target && target.geometry) {
            if (!target.geometry.boundingBox) target.geometry.computeBoundingBox();
            const bBox = target.geometry.boundingBox;
            if (bBox) {
              bBox.getCenter(localCenter);
              if (orientMode === 'FRONT_FACE') {
                localCenter.z = bBox.max.z;
              } else if (orientMode === 'BACK_FACE') {
                localCenter.z = bBox.min.z;
              } else if (orientMode === 'TOP_FACE') {
                localCenter.y = bBox.max.y;
              } else if (orientMode === 'BOTTOM_FACE') {
                localCenter.y = bBox.min.y;
              } else if (orientMode === 'RIGHT_FACE') {
                localCenter.x = bBox.max.x;
              } else if (orientMode === 'LEFT_FACE') {
                localCenter.x = bBox.min.x;
              } else if (orientMode === 'SURFACE_NORMAL') {
                const slotIdx = typeof target.userData?.videoTargetMaterialIndex === 'number'
                  ? target.userData.videoTargetMaterialIndex
                  : 0;
                const frame = computeGeometrySurfaceFrame(target, slotIdx);
                localCenter.copy(frame.localCenter);
                localNormal.copy(frame.localNormal);
                localRight.copy(frame.localRight);
                localUp.copy(frame.localUp);
              }
            }
          }

          // User spatial offsets in meters
          const uOffsetX = this.data.videoOffsetX !== undefined && this.data.videoOffsetX !== 0
            ? this.data.videoOffsetX
            : Number(target.userData?.videoOffsetX || 0);
          const uOffsetY = this.data.videoOffsetY !== undefined && this.data.videoOffsetY !== 0
            ? this.data.videoOffsetY
            : Number(target.userData?.videoOffsetY || 0);
          const uOffsetZ = this.data.videoOffsetZ !== undefined && this.data.videoOffsetZ !== 0
            ? this.data.videoOffsetZ
            : Number(target.userData?.videoOffsetZ || 0);

          const localFinal = localCenter.clone();
          if (orientMode === 'SURFACE_NORMAL') {
            localFinal.addScaledVector(localNormal, uOffsetZ);
            localFinal.addScaledVector(localRight, uOffsetX);
            localFinal.addScaledVector(localUp, uOffsetY);
          } else {
            localFinal.add(new THREE_LIB.Vector3(uOffsetX, uOffsetY, uOffsetZ));
          }
          localFinal.applyMatrix4(target.matrixWorld);
          this.cssObject.position.copy(localFinal);

          // User scale multiplier (recompute dynamically from target geometry width if resized)
          let rawBaseScale = this.baseScale || 0.0006;
          if (target && target.geometry && target.geometry.boundingBox) {
            const bBox = target.geometry.boundingBox;
            const localWidth = Math.max(bBox.max.x - bBox.min.x, 0.05);
            rawBaseScale = localWidth / (this.iframeW || 640);
          }
          const uScale = (this.data.videoScale !== undefined && this.data.videoScale > 0)
            ? this.data.videoScale
            : (target.userData?.videoScale || 1.0);
          const baseScale = rawBaseScale * uScale;

          this.cssObject.scale.set(
            baseScale * Math.abs(this._tempWorldScale.x || 1),
            baseScale * Math.abs(this._tempWorldScale.y || 1),
            baseScale * Math.abs(this._tempWorldScale.z || 1)
          );

          // Backface Culling & Depth Occlusion check for AR camera
          const camera = sceneEl.camera;
          const occlusionEnabled = (this.data.videoOcclusionEnabled !== false) && (target.userData?.videoOcclusionEnabled !== false);
          if (this.containerDiv && !this.isTargetLost) {
            if (!occlusionEnabled) {
              this.containerDiv.style.opacity = '1';
              this.containerDiv.style.pointerEvents = 'auto';
              this.containerDiv.style.visibility = 'visible';
            } else if (camera) {
              if (!this._screenNormal) {
                this._screenNormal = new THREE_LIB.Vector3();
                this._camToScreen = new THREE_LIB.Vector3();
              }
              this._screenNormal.set(0, 0, 1).applyQuaternion(this.cssObject.quaternion).normalize();
              this._camToScreen.copy(this.cssObject.position).sub(camera.position).normalize();
              const facingDot = this._screenNormal.dot(this._camToScreen);

              if (facingDot >= -0.02) {
                // Facing away or glancing angle: cull backface
                this.containerDiv.style.opacity = '0';
                this.containerDiv.style.pointerEvents = 'none';
                this.containerDiv.style.visibility = 'hidden';
              } else {
                this.containerDiv.style.opacity = '1';
                this.containerDiv.style.pointerEvents = 'auto';
                this.containerDiv.style.visibility = 'visible';
              }
            }
          }

          if (sceneEl && sceneEl._css3dRenderer && sceneEl._css3dScene && sceneEl.camera) {
            // Force world matrix and inverse updates on A-Frame camera so CSS3DRenderer projections match WebGL identically
            sceneEl.camera.updateWorldMatrix(true, false);
            if (sceneEl.camera.matrixWorldInverse) {
              sceneEl.camera.matrixWorldInverse.copy(sceneEl.camera.matrixWorld).invert();
            }
            sceneEl._css3dRenderer.render(sceneEl._css3dScene, sceneEl.camera);
          }
        }

        // 2. Synchronize WebGL VideoTextures
        if (this.data.playing && this.videoTextures.length > 0) {
          for (let i = 0; i < this.videoTextures.length; i++) {
            const tex = this.videoTextures[i];
            const vid = tex?.image || this.videos[i] || this.videos[0];
            if (vid) {
              if (vid.paused && vid.readyState >= 2) {
                vid.play().catch(() => {});
              }
              if (!vid.paused) {
                tex.needsUpdate = true;
              }
            }
          }
        }
      },
      remove: function () {
        this.el.removeEventListener('model-loaded', this.applyVideo);
        if (this.onSceneObjectsUpdated) {
          window.removeEventListener('starwear-custom-model-loaded', this.onSceneObjectsUpdated);
          window.removeEventListener('starwear-scene-objects-updated', this.onSceneObjectsUpdated);
        }
        if (this.onSetMute) {
          this.el.removeEventListener('set-video-mute', this.onSetMute);
          window.removeEventListener('starwear-set-video-mute', this.onSetMute);
        }
        const sceneEl = this.el.sceneEl;
        if (sceneEl) {
          sceneEl.removeEventListener('targetFound', this.applyVideo);
          sceneEl.removeEventListener('arReady', this.applyVideo);
          if (this.onSetMute) {
            sceneEl.removeEventListener('set-video-mute', this.onSetMute);
          }
          if (this._onTargetFound && this._onTargetLost) {
            sceneEl.removeEventListener('targetFound', this._onTargetFound);
            sceneEl.removeEventListener('targetLost', this._onTargetLost);
          }
          if (this.cssObject && sceneEl._css3dScene) {
            sceneEl._css3dScene.remove(this.cssObject);
            this.cssObject = null;
          }
        }
        if (this._onTargetFound && this._onTargetLost) {
          this.el.removeEventListener('targetFound', this._onTargetFound);
          this.el.removeEventListener('targetLost', this._onTargetLost);
          if (this.el.parentElement) {
            this.el.parentElement.removeEventListener('targetFound', this._onTargetFound);
            this.el.parentElement.removeEventListener('targetLost', this._onTargetLost);
          }
        }
        if (this.youtubeIframe && this.youtubeIframe.parentElement) {
          this.youtubeIframe.parentElement.remove();
          this.youtubeIframe = null;
        }
        ['pointerdown', 'touchstart', 'click', 'keydown'].forEach((evt) => {
          window.removeEventListener(evt, this.unlockVideos);
        });
        this.videos.forEach((v) => v.pause());
      }
    });
  }

  // =========================================================================
  // 5. PLAY-GLTF-ANIMATION COMPONENT
  // Drives skeletal and morph target animation clips embedded inside GLTF/GLB models.
  // =========================================================================
  if (!AFRAME.components['play-gltf-animation']) {
    AFRAME.registerComponent('play-gltf-animation', {
      schema: { playing: { type: 'boolean', default: true } },
      init: function () {
        this.mixer = null;
        this.applyAnimation = this.applyAnimation.bind(this);
        this.el.addEventListener('model-loaded', this.applyAnimation);
        if (this.el.getObject3D('mesh')) {
          this.applyAnimation();
        }
      },
      applyAnimation: function () {
        const obj = this.el.getObject3D('mesh');
        if (!obj || !obj.animations || obj.animations.length === 0) return;
        const THREE_LIB = (AFRAME && AFRAME.THREE) ? AFRAME.THREE : THREE;
        this.mixer = new THREE_LIB.AnimationMixer(obj);
        obj.animations.forEach((clip) => {
          this.mixer.clipAction(clip).play();
        });
        if (!this.data.playing) {
          this.mixer.timeScale = 0;
        }
      },
      update: function () {
        if (this.mixer) {
          this.mixer.timeScale = this.data.playing ? 1 : 0;
        }
      },
      tick: function (time, timeDelta) {
        // Defer to ar-animation-system if active so two mixers never conflict on the same model
        const animHost = this.el.sceneEl?.querySelector('[ar-animation-system]');
        if (animHost?.components?.['ar-animation-system']?.manager) {
          if (this.mixer) {
            this.mixer.stopAllAction();
            this.mixer = null;
          }
          return;
        }
        if (this.mixer && this.data.playing) {
          this.mixer.update(timeDelta / 1000);
        }
      },
      remove: function () {
        this.el.removeEventListener('model-loaded', this.applyAnimation);
        if (this.mixer) {
          this.mixer.stopAllAction();
        }
      }
    });
  }

  // =========================================================================
  // 6. PROCEDURAL TEXTURE GENERATORS FOR AR PORTAL
  // =========================================================================
  const getPortalThree = () => ((typeof window !== 'undefined' && window.AFRAME && window.AFRAME.THREE) ? window.AFRAME.THREE : THREE);

  const decodePortalAttrString = (val) => {
    if (typeof val !== 'string' || !val) return '';
    try {
      return val.includes('%') ? decodeURIComponent(val) : val;
    } catch {
      return val;
    }
  };

  function generateProceduralNebulaTexture() {
    if (typeof document === 'undefined') return null;
    const THREE_LIB = getPortalThree();
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Dark cosmic gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    bgGrad.addColorStop(0, '#02030a');
    bgGrad.addColorStop(0.5, '#070b1e');
    bgGrad.addColorStop(1, '#02030a');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Luminous cosmic dust clouds
    const drawCloud = (cx, cy, r, c1, c2) => {
      const g = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
      g.addColorStop(0, c1);
      g.addColorStop(0.5, c2);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    };

    drawCloud(280, 200, 240, 'rgba(168, 85, 247, 0.45)', 'rgba(59, 130, 246, 0.15)');
    drawCloud(720, 310, 260, 'rgba(6, 182, 212, 0.4)', 'rgba(99, 102, 241, 0.15)');
    drawCloud(460, 280, 190, 'rgba(236, 72, 153, 0.35)', 'rgba(147, 51, 234, 0.1)');
    drawCloud(860, 180, 210, 'rgba(56, 189, 248, 0.35)', 'rgba(30, 58, 138, 0.1)');

    // Star specks
    for (let i = 0; i < 450; i++) {
      const x = Math.random() * canvas.width;
      const y = Math.random() * canvas.height;
      const radius = Math.random() * 1.5 + 0.3;
      const alpha = Math.random() * 0.85 + 0.15;
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE_LIB.CanvasTexture(canvas);
    tex.wrapS = THREE_LIB.RepeatWrapping;
    tex.wrapT = THREE_LIB.ClampToEdgeWrapping;
    return tex;
  }

  function generateProceduralGridTexture(gridColor = '#38bdf8', bgColor = '#020617') {
    if (typeof document === 'undefined') return null;
    const THREE_LIB = getPortalThree();
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 4;
    ctx.strokeRect(0, 0, 256, 256);

    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(128, 0); ctx.lineTo(128, 256);
    ctx.moveTo(0, 128); ctx.lineTo(256, 128);
    ctx.stroke();

    const tex = new THREE_LIB.CanvasTexture(canvas);
    tex.wrapS = THREE_LIB.RepeatWrapping;
    tex.wrapT = THREE_LIB.RepeatWrapping;
    tex.repeat.set(6, 6);
    return tex;
  }

  function generateHolographicTextTexture(text = 'STAR weAR', color = '#38bdf8') {
    if (typeof document === 'undefined') return null;
    const THREE_LIB = getPortalThree();
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.clearRect(0, 0, 512, 128);

    // Glowing capsule frame
    ctx.fillStyle = 'rgba(8, 14, 29, 0.8)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(16, 16, 480, 96, 24);
    } else {
      ctx.rect(16, 16, 480, 96);
    }
    ctx.fill();
    ctx.stroke();

    // Text with soft glow
    ctx.shadowColor = color;
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px "Inter", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 64);

    const tex = new THREE_LIB.CanvasTexture(canvas);
    return tex;
  }

  // =========================================================================
  // 7. AR-PORTAL COMPONENT (VIRTUAL WINDOW & DIMENSIONAL GATEWAY)
  // Optical illusion portal using hardware WebGL Stencil Buffer.
  // Interior objects are strictly rendered where aperture stencil = 1.
  // Features camera pass-through immersion & customizable interior world.
  // =========================================================================
  if (!AFRAME.components['ar-portal']) {
    AFRAME.registerComponent('ar-portal', {
      schema: {
        enabled: { type: 'boolean', default: false },
        shape: { type: 'string', default: 'arch' }, // 'arch' | 'rectangle' | 'rounded-rect' | 'circle' | 'hexagon' | 'diamond' | 'octagon'
        width: { type: 'number', default: 1.1 },
        height: { type: 'number', default: 1.8 },
        radius: { type: 'number', default: 0.7 },
        depth: { type: 'number', default: 3.2 },
        frameStyle: { type: 'string', default: 'solid' }, // 'solid' | 'double-rim' | 'segmented'
        frameColor: { type: 'color', default: '#38bdf8' },
        frameWidth: { type: 'number', default: 0.08 },
        frameDepth: { type: 'number', default: 0.08 },
        frameMetalness: { type: 'number', default: 0.85 },
        frameRoughness: { type: 'number', default: 0.22 },
        frameEmissive: { type: 'color', default: '#0284c7' },
        frameEmissiveIntensity: { type: 'number', default: 1.5 },
        framePulseSpeed: { type: 'number', default: 0 },
        frameGlow: { type: 'boolean', default: true },
        glassTint: { type: 'color', default: '#38bdf8' },
        glassOpacity: { type: 'number', default: 0.05 },
        vortexEnabled: { type: 'boolean', default: false },
        vortexColor: { type: 'color', default: '#38bdf8' },
        vortexSpeed: { type: 'number', default: 1.0 },
        vortexIntensity: { type: 'number', default: 0.45 },
        interiorType: { type: 'string', default: 'nebula' }, // 'nebula' | 'starfield' | 'aurora' | 'synthwave' | 'grid-room' | 'matrix' | 'skybox' | 'void'
        skyboxUrl: { type: 'string', default: '' },
        skyboxScale: { type: 'number', default: 1.0 },
        skyboxPosX: { type: 'number', default: 0.0 },
        skyboxPosY: { type: 'number', default: 0.0 },
        skyboxPosZ: { type: 'number', default: 0.0 },
        skyboxRotX: { type: 'number', default: 0 },
        skyboxRotY: { type: 'number', default: 0 },
        skyboxRotZ: { type: 'number', default: 0 },
        skyboxBlur: { type: 'number', default: 0.0 },
        interiorColor: { type: 'color', default: '#050714' },
        wallColor: { type: 'color', default: '#0f172a' },
        floorColor: { type: 'color', default: '#020617' },
        gridColor: { type: 'color', default: '#38bdf8' },
        interiorLightColor: { type: 'color', default: '#e0f2fe' },
        interiorLightIntensity: { type: 'number', default: 2.0 },
        interiorModelType: { type: 'string', default: 'artifact' }, // 'none' | 'artifact' | 'current-product' | 'custom-glb'
        artifactType: { type: 'string', default: 'crystal' }, // 'crystal' | 'cyber-core' | 'star-emblem' | 'floating-rings' | 'holo-planet' | 'pedestal'
        customModelUrl: { type: 'string', default: '' },
        currentModelUrl: { type: 'string', default: '' },
        modelScale: { type: 'number', default: 0.4 },
        modelPosX: { type: 'number', default: 0.0 },
        modelPosY: { type: 'number', default: 0.0 },
        modelPosZ: { type: 'number', default: -1.3 },
        modelRotSpeed: { type: 'number', default: 0 },
        modelRotX: { type: 'number', default: 0 },
        modelRotY: { type: 'number', default: 0 },
        modelRotZ: { type: 'number', default: 0 },
        showVideo: { type: 'boolean', default: false },
        videoUrl: { type: 'string', default: '' },
        videoScale: { type: 'number', default: 1.0 },
        videoPosY: { type: 'number', default: 0.0 },
        videoPosZ: { type: 'number', default: -1.8 },
        particles: { type: 'string', default: 'stars' }, // 'stars' | 'embers' | 'cyber' | 'none'
        particleCount: { type: 'number', default: 160 },
        particleColor: { type: 'color', default: '#38bdf8' },
        particleSpeed: { type: 'number', default: 1.0 },
        floatingText: { type: 'string', default: 'STAR weAR' },
        textColor: { type: 'color', default: '#38bdf8' },
        textScale: { type: 'number', default: 1.0 },
        textPosY: { type: 'number', default: 0.65 },
        textPosZ: { type: 'number', default: -1.2 },
        posX: { type: 'number', default: 0.0 },
        posY: { type: 'number', default: 0.0 },
        posZ: { type: 'number', default: 0.0 },
        rotX: { type: 'number', default: 0 },
        rotY: { type: 'number', default: 0 },
        rotZ: { type: 'number', default: 0 }
      },

      init: function () {
        const THREE_LIB = getPortalThree();
        this.rootGroup = new THREE_LIB.Group();
        this.portalFrameGroup = new THREE_LIB.Group();
        this.interiorGroup = new THREE_LIB.Group();

        this.rootGroup.add(this.portalFrameGroup);
        this.rootGroup.add(this.interiorGroup);
        this.el.setObject3D('portalRoot', this.rootGroup);

        this.tempCamWorld = new THREE_LIB.Vector3();
        this.tempCamLocal = new THREE_LIB.Vector3();
        this.isCameraInside = false;
        this.activeArtifact = null;
        this.cyberCoreRings = [];
        this.artifactPlanet = null;
        this.artifactMoonOrbit = null;
        this.frameMat = null;
        this.glowMat = null;
        this.glassMat = null;
        this.vortexMat = null;
        this.interiorLight = null;
        this.particlesObj = null;
        this.particleVelocities = [];
        this.loadedCustomModel = null;
        this.skyboxMesh = null;

        // Video Screen properties & CSS3D state
        this.portalVideo = null;
        this.portalVideoTexture = null;
        this.portalCssObject = null;
        this.portalYoutubeIframe = null;
        this.portalContainerDiv = null;
        this.portalVideoMesh = null;
        this.portalBaseScale = 0.0025;
        this._portalQuat = new THREE_LIB.Quaternion();
        this._portalScale = new THREE_LIB.Vector3();
        this._portalForward = new THREE_LIB.Vector3();
        this._portalPos = new THREE_LIB.Vector3();
        this._portalCamToScreen = new THREE_LIB.Vector3();
        this.isTargetLost = false;

        const LoaderClass = (THREE_LIB && THREE_LIB.GLTFLoader) ? THREE_LIB.GLTFLoader : GLTFLoader;
        this.gltfLoader = new LoaderClass();
        this._hasBuiltPortal = false;

        this.onTargetFound = () => {
          this.isTargetLost = false;
          if (this.el?.object3D) this.el.object3D.visible = true;
          if (this.rootGroup && this.data.enabled) {
            this.rootGroup.visible = true;
            this.portalFrameGroup.visible = true;
            this.interiorGroup.visible = true;
            if (!this._hasBuiltPortal || this.portalFrameGroup.children.length === 0) {
              this.buildPortal();
            }
            this.rootGroup.updateMatrixWorld(true);
            if (this.portalCssObject) {
              this.portalCssObject.visible = true;
              if (this.portalContainerDiv) this.portalContainerDiv.style.opacity = '1';
            }
          }
        };

        this.onTargetLost = () => {
          this.isTargetLost = true;
          if (this.portalCssObject) {
            this.portalCssObject.visible = false;
            if (this.portalContainerDiv) this.portalContainerDiv.style.opacity = '0';
          }
        };

        const sceneEl = this.el.sceneEl;
        if (sceneEl) {
          sceneEl.addEventListener('targetFound', this.onTargetFound);
          sceneEl.addEventListener('targetLost', this.onTargetLost);
        }
        if (this.el.parentEl) {
          this.el.parentEl.addEventListener('targetFound', this.onTargetFound);
          this.el.parentEl.addEventListener('targetLost', this.onTargetLost);
        }
      },

      cleanupPortalVideo: function () {
        if (this.portalCssObject) {
          const sceneEl = this.el.sceneEl;
          if (sceneEl && sceneEl._css3dScene) {
            try { sceneEl._css3dScene.remove(this.portalCssObject); } catch {}
          }
          this.portalCssObject = null;
        }
        if (this.portalYoutubeIframe && this.portalYoutubeIframe.parentElement) {
          try { this.portalYoutubeIframe.parentElement.remove(); } catch {}
          this.portalYoutubeIframe = null;
        }
        if (this.portalContainerDiv) {
          try { this.portalContainerDiv.remove(); } catch {}
          this.portalContainerDiv = null;
        }
        if (this.portalVideo) {
          try {
            this.portalVideo.pause();
            this.portalVideo.removeAttribute('src');
            this.portalVideo.load();
            this.portalVideo.remove();
          } catch {}
          this.portalVideo = null;
        }
        if (this.portalVideoTexture) {
          try { this.portalVideoTexture.dispose(); } catch {}
          this.portalVideoTexture = null;
        }
        this.portalVideoMesh = null;
      },

      setupPortalCSS3DYouTube: function (youtubeId, targetMesh, screenW, screenH) {
        if (!youtubeId || !targetMesh) return;
        const sceneEl = this.el.sceneEl;
        if (!sceneEl) return;
        const THREE_LIB = getPortalThree();

        // 1. Ensure scene-wide CSS3DRenderer overlay exists
        let cssRenderer = sceneEl._css3dRenderer;
        let cssScene = sceneEl._css3dScene;

        if (!cssRenderer) {
          cssRenderer = new CSS3DRenderer();
          const container = sceneEl.canvas?.parentElement || sceneEl;
          const w = container.clientWidth || window.innerWidth;
          const h = container.clientHeight || window.innerHeight;
          cssRenderer.setSize(w, h);

          const dom = cssRenderer.domElement;
          dom.id = 'aframe-css3d-canvas-overlay';
          dom.style.position = 'absolute';
          dom.style.top = '0';
          dom.style.left = '0';
          dom.style.width = '100%';
          dom.style.height = '100%';
          dom.style.pointerEvents = 'none';
          dom.style.zIndex = '10';

          container.appendChild(dom);

          cssScene = new THREE_LIB.Scene();
          sceneEl._css3dRenderer = cssRenderer;
          sceneEl._css3dScene = cssScene;

          const handleResize = () => {
            if (sceneEl.canvas && cssRenderer) {
              const rw = sceneEl.canvas.parentElement ? sceneEl.canvas.parentElement.clientWidth : window.innerWidth;
              const rh = sceneEl.canvas.parentElement ? sceneEl.canvas.parentElement.clientHeight : window.innerHeight;
              cssRenderer.setSize(rw, rh);
            }
          };
          window.addEventListener('resize', handleResize);
          sceneEl._css3dResizeHandler = handleResize;
        }

        const iframeW = 640;
        const iframeH = 360;

        const containerDiv = document.createElement('div');
        containerDiv.style.width = `${iframeW}px`;
        containerDiv.style.height = `${iframeH}px`;
        containerDiv.style.background = '#090d16';
        containerDiv.style.borderRadius = '10px';
        containerDiv.style.overflow = 'hidden';
        containerDiv.style.position = 'relative';
        containerDiv.style.pointerEvents = 'auto';
        containerDiv.style.boxShadow = '0 10px 30px rgba(0,0,0,0.85)';
        containerDiv.style.border = `2px solid ${this.data.frameColor || '#38bdf8'}`;
        containerDiv.style.backfaceVisibility = 'hidden';
        containerDiv.style.webkitBackfaceVisibility = 'hidden';
        containerDiv.style.transition = 'opacity 0.15s ease-out';

        const iframe = document.createElement('iframe');
        iframe.style.width = '100%';
        iframe.style.height = '100%';
        iframe.style.border = '0px';
        const originParam = typeof window !== 'undefined' ? `&origin=${encodeURIComponent(window.location.origin)}` : '';
        iframe.src = `https://www.youtube-nocookie.com/embed/${youtubeId}?enablejsapi=1&autoplay=1&mute=1&controls=1&loop=1&playlist=${youtubeId}${originParam}`;
        iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
        iframe.allowFullscreen = true;

        containerDiv.appendChild(iframe);

        // Floating sound unmute toggle
        const muteBadge = document.createElement('button');
        muteBadge.type = 'button';
        muteBadge.style.cssText = 'position:absolute;top:10px;right:10px;z-index:99;background:rgba(15,23,42,0.9);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);color:white;border:1px solid rgba(255,255,255,0.3);border-radius:9999px;padding:4px 10px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:11px;font-weight:700;cursor:pointer;display:flex;align-items:center;gap:4px;box-shadow:0 4px 15px rgba(0,0,0,0.7);pointer-events:auto;user-select:none;';
        muteBadge.innerHTML = '<span>🔊</span><span>Tap for Sound</span>';

        let isSoundOn = false;
        muteBadge.addEventListener('click', (e) => {
          e.stopPropagation();
          e.preventDefault();
          isSoundOn = !isSoundOn;
          const func = isSoundOn ? 'unMute' : 'mute';
          try {
            iframe.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args: [] }), '*');
            if (isSoundOn) {
              iframe.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: 'setVolume', args: [100] }), '*');
            }
          } catch {}
          muteBadge.innerHTML = isSoundOn ? '<span>🔊</span><span>Sound On</span>' : '<span>🔇</span><span>Sound Off</span>';
          muteBadge.style.background = isSoundOn ? 'rgba(16, 185, 129, 0.9)' : 'rgba(225, 29, 72, 0.9)';
        });
        containerDiv.appendChild(muteBadge);

        const cssObject = new CSS3DObject(containerDiv);
        const baseScale = screenW / iframeW;
        cssObject.scale.set(baseScale, baseScale, baseScale);

        if (targetMesh) {
          try {
            targetMesh.updateMatrixWorld(true);
            targetMesh.getWorldPosition(this._portalPos);
            targetMesh.getWorldQuaternion(this._portalQuat);
            cssObject.position.copy(this._portalPos);
            cssObject.quaternion.copy(this._portalQuat);
          } catch {}
        }

        cssScene.add(cssObject);
        this.portalCssObject = cssObject;
        this.portalYoutubeIframe = iframe;
        this.portalContainerDiv = containerDiv;
        this.portalBaseScale = baseScale;
      },

      update: function (oldData) {
        if (!this.data.enabled) {
          this.rootGroup.visible = false;
          if (this.portalCssObject) {
            this.portalCssObject.visible = false;
            if (this.portalContainerDiv) this.portalContainerDiv.style.opacity = '0';
          }
          return;
        }
        this.rootGroup.visible = true;

        // Apply portal root placement & rotation
        this.rootGroup.position.set(this.data.posX, this.data.posY, this.data.posZ);
        this.rootGroup.rotation.set(
          (this.data.rotX * Math.PI) / 180,
          (this.data.rotY * Math.PI) / 180,
          (this.data.rotZ * Math.PI) / 180
        );

        const needRebuild = !this._hasBuiltPortal || !oldData ||
          oldData.shape !== this.data.shape ||
          oldData.width !== this.data.width ||
          oldData.height !== this.data.height ||
          oldData.radius !== this.data.radius ||
          oldData.depth !== this.data.depth ||
          oldData.frameStyle !== this.data.frameStyle ||
          oldData.frameWidth !== this.data.frameWidth ||
          oldData.frameDepth !== this.data.frameDepth ||
          oldData.frameGlow !== this.data.frameGlow ||
          oldData.vortexEnabled !== this.data.vortexEnabled ||
          ((oldData.glassOpacity > 0.001) !== (this.data.glassOpacity > 0.001)) ||
          oldData.interiorType !== this.data.interiorType ||
          oldData.skyboxUrl !== this.data.skyboxUrl ||
          oldData.interiorColor !== this.data.interiorColor ||
          oldData.wallColor !== this.data.wallColor ||
          oldData.floorColor !== this.data.floorColor ||
          oldData.gridColor !== this.data.gridColor ||
          oldData.interiorModelType !== this.data.interiorModelType ||
          oldData.artifactType !== this.data.artifactType ||
          oldData.customModelUrl !== this.data.customModelUrl ||
          oldData.currentModelUrl !== this.data.currentModelUrl ||
          oldData.particles !== this.data.particles ||
          oldData.particleCount !== this.data.particleCount ||
          oldData.floatingText !== this.data.floatingText ||
          oldData.textColor !== this.data.textColor ||
          oldData.textScale !== this.data.textScale ||
          oldData.textPosY !== this.data.textPosY ||
          oldData.textPosZ !== this.data.textPosZ ||
          oldData.showVideo !== this.data.showVideo ||
          oldData.videoUrl !== this.data.videoUrl ||
          oldData.videoScale !== this.data.videoScale ||
          oldData.videoPosY !== this.data.videoPosY ||
          oldData.videoPosZ !== this.data.videoPosZ;

        if (needRebuild) {
          this.buildPortal();
        } else {
          // Fast live in-place updates for materials, lighting, transforms, vortex & skybox (zero geometry rebuild)
          if (this.frameMat) {
            this.frameMat.color.set(this.data.frameColor);
            this.frameMat.emissive.set(this.data.frameEmissive);
            this.frameMat.emissiveIntensity = Number(this.data.frameEmissiveIntensity ?? 1.5);
            this.frameMat.metalness = Number(this.data.frameMetalness ?? 0.85);
            this.frameMat.roughness = Number(this.data.frameRoughness ?? 0.22);
            this.frameMat.needsUpdate = true;
          }
          if (this.glowMat) {
            this.glowMat.color.set(this.data.frameEmissive);
            this.glowMat.needsUpdate = true;
          }
          if (this.glassMat) {
            this.glassMat.color.set(this.data.glassTint);
            this.glassMat.opacity = Number(this.data.glassOpacity ?? 0.05);
            this.glassMat.needsUpdate = true;
          }
          if (this.vortexMat?.uniforms) {
            this.vortexMat.uniforms.uColor.value.set(this.data.vortexColor || this.data.frameEmissive || '#38bdf8');
            this.vortexMat.uniforms.uIntensity.value = Math.max(0, Number(this.data.vortexIntensity ?? 0.45));
            this.vortexMat.uniforms.uSpeed.value = Math.max(0, Number(this.data.vortexSpeed ?? 1.0));
          }
          if (this.interiorLight) {
            this.interiorLight.color.set(this.data.interiorLightColor);
            this.interiorLight.intensity = Number(this.data.interiorLightIntensity ?? 2.0);
          }
          if (this.particlesObj?.material?.color) {
            this.particlesObj.material.color.set(this.data.particleColor);
          }
          if (this.activeArtifact) {
            this.activeArtifact.scale.setScalar(this.data.modelScale);
            this.activeArtifact.position.set(this.data.modelPosX, this.data.modelPosY, this.data.modelPosZ);
            this.activeArtifact.rotation.set(
              (this.data.modelRotX * Math.PI) / 180,
              (this.data.modelRotY * Math.PI) / 180,
              (this.data.modelRotZ * Math.PI) / 180
            );
          }
          if (this.loadedCustomModel) {
            this.loadedCustomModel.scale.setScalar(this.data.modelScale);
            this.loadedCustomModel.position.set(this.data.modelPosX, this.data.modelPosY, this.data.modelPosZ);
            this.loadedCustomModel.rotation.set(
              (this.data.modelRotX * Math.PI) / 180,
              (this.data.modelRotY * Math.PI) / 180,
              (this.data.modelRotZ * Math.PI) / 180
            );
          }
          if (this.skyboxMesh) {
            const s = Math.max(0.05, this.data.skyboxScale || 1.0);
            this.skyboxMesh.scale.set(s, s, s);
            const depth = Math.max(1.0, this.data.depth);
            this.skyboxMesh.position.set(
              this.data.skyboxPosX || 0,
              this.data.skyboxPosY || 0,
              (-depth / 2) + (this.data.skyboxPosZ || 0)
            );
            this.skyboxMesh.rotation.set(
              (this.data.skyboxRotX * Math.PI) / 180,
              (this.data.skyboxRotY * Math.PI) / 180,
              (this.data.skyboxRotZ * Math.PI) / 180
            );
            if (this.skyboxMesh.material && this.skyboxMesh.material.userData && this.skyboxMesh.material.userData.uSkyboxBlur) {
              this.skyboxMesh.material.userData.uSkyboxBlur.value = Math.max(0, Number(this.data.skyboxBlur) || 0);
            }
          }
        }
      },

      applyStencilToMesh: function (mesh, stencilFunc) {
        if (!mesh) return;
        const THREE_LIB = getPortalThree();
        const gl = this.el?.sceneEl?.renderer?.getContext?.();
        const hasStencilBuffer = !gl || gl.getContextAttributes?.()?.stencil !== false;
        const func = !hasStencilBuffer
          ? THREE_LIB.AlwaysStencilFunc
          : (stencilFunc !== undefined ? stencilFunc : THREE_LIB.EqualStencilFunc);
        mesh.renderOrder = 3;
        mesh.frustumCulled = false;
        mesh.traverse((node) => {
          node.frustumCulled = false;
          if ((node.isMesh || node.isPoints || node.isLine) && node.material) {
            node.renderOrder = 3;
            const mats = Array.isArray(node.material) ? node.material : [node.material];
            mats.forEach((m) => {
              m.stencilWrite = hasStencilBuffer;
              m.stencilRef = 1;
              m.stencilFunc = func;
              m.stencilZPass = THREE_LIB.KeepStencilOp;
              m.stencilFail = THREE_LIB.KeepStencilOp;
              m.stencilZFail = THREE_LIB.KeepStencilOp;
            });
          }
        });
      },

      setStencilPassMode: function (isInside) {
        const THREE_LIB = getPortalThree();
        const gl = this.el?.sceneEl?.renderer?.getContext?.();
        const hasStencilBuffer = !gl || gl.getContextAttributes?.()?.stencil !== false;
        const func = (!hasStencilBuffer || isInside) ? THREE_LIB.AlwaysStencilFunc : THREE_LIB.EqualStencilFunc;
        this.interiorGroup.traverse((node) => {
          if ((node.isMesh || node.isPoints || node.isLine) && node.material) {
            const mats = Array.isArray(node.material) ? node.material : [node.material];
            mats.forEach((m) => {
              m.stencilFunc = func;
              m.needsUpdate = true;
            });
          }
        });
      },

      clearGroup: function (group) {
        while (group.children.length > 0) {
          const child = group.children[0];
          group.remove(child);
          if (child.geometry) child.geometry.dispose();
          if (child.material) {
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            mats.forEach((m) => {
              if (m.map) m.map.dispose();
              m.dispose();
            });
          }
        }
      },

      buildPortal: function () {
        const THREE_LIB = getPortalThree();
        this.clearGroup(this.portalFrameGroup);
        this.clearGroup(this.interiorGroup);
        this.cyberCoreRings = [];
        this.activeArtifact = null;
        this.artifactPlanet = null;
        this.artifactMoonOrbit = null;
        this.loadedCustomModel = null;
        this.skyboxMesh = null;
        this.frameMat = null;
        this.glowMat = null;
        this.glassMat = null;
        this.vortexMat = null;
        this.interiorLight = null;
        this._hasBuiltPortal = true;

        const data = this.data;
        const resolvedSkyboxUrl = decodePortalAttrString(data.skyboxUrl).trim();
        const resolvedCustomModelUrl = decodePortalAttrString(data.customModelUrl).trim();
        const resolvedCurrentModelUrl = decodePortalAttrString(data.currentModelUrl).trim();
        const resolvedVideoUrl = decodePortalAttrString(data.videoUrl).trim();
        const resolvedFloatingText = decodePortalAttrString(data.floatingText).trim();
        const width = Math.max(0.2, data.width);
        const height = Math.max(0.2, data.height);

        // ---------------------------------------------------------------------
        // 1. APERTURE & 3D FRAME GEOMETRIES (SHARED 7-SHAPE + 3-STYLE BUILDER)
        // ---------------------------------------------------------------------
        const { apertureGeom, frameMesh, glowMesh, accentMeshes, frameMat, glowMat } =
          buildPortalApertureAndFrame(data, THREE_LIB);
        this.frameMat = frameMat;
        this.glowMat = glowMat;

        // ---------------------------------------------------------------------
        // 2. APERTURE MASK MESH (STENCIL WRITE AT RENDERORDER 1) + GLASS + VORTEX
        // ---------------------------------------------------------------------
        if (apertureGeom) {
          const maskMat = new THREE_LIB.MeshBasicMaterial({
            colorWrite: false,
            depthWrite: false,
            stencilWrite: true,
            stencilRef: 1,
            stencilFunc: THREE_LIB.AlwaysStencilFunc,
            stencilZPass: THREE_LIB.ReplaceStencilOp,
            side: THREE_LIB.DoubleSide
          });
          const maskMesh = new THREE_LIB.Mesh(apertureGeom, maskMat);
          maskMesh.renderOrder = 1;
          maskMesh.frustumCulled = false;
          this.portalFrameGroup.add(maskMesh);

          // Subtle glass pane tint layer
          if (data.glassOpacity > 0.001) {
            const glassMat = new THREE_LIB.MeshBasicMaterial({
              color: new THREE_LIB.Color(data.glassTint),
              transparent: true,
              opacity: data.glassOpacity,
              side: THREE_LIB.DoubleSide,
              blending: THREE_LIB.AdditiveBlending,
              depthWrite: false
            });
            const glassMesh = new THREE_LIB.Mesh(apertureGeom.clone(), glassMat);
            glassMesh.renderOrder = 12;
            glassMesh.frustumCulled = false;
            this.portalFrameGroup.add(glassMesh);
            this.glassMat = glassMat;
          }

          // Optional GPU GLSL Energy Vortex / Dimensional Ripple Membrane
          if (data.vortexEnabled && data.vortexIntensity > 0.001) {
            const vMat = createPortalVortexMaterial(
              data.vortexColor || data.frameEmissive || '#38bdf8',
              data.vortexIntensity,
              data.vortexSpeed,
              THREE_LIB
            );
            const vortexMesh = new THREE_LIB.Mesh(apertureGeom.clone(), vMat);
            vortexMesh.position.z = 0.003;
            vortexMesh.renderOrder = 13;
            vortexMesh.frustumCulled = false;
            this.portalFrameGroup.add(vortexMesh);
            this.vortexMat = vMat;
          }
        }

        // ---------------------------------------------------------------------
        // 3. 3D PORTAL FRAME, HALO GLOW & STYLE ACCENTS (RENDERORDER 15-16)
        // ---------------------------------------------------------------------
        if (frameMesh) {
          frameMesh.frustumCulled = false;
          this.portalFrameGroup.add(frameMesh);
        }
        if (glowMesh) {
          glowMesh.frustumCulled = false;
          this.portalFrameGroup.add(glowMesh);
        }
        for (let i = 0; i < accentMeshes.length; i++) {
          accentMeshes[i].frustumCulled = false;
          this.portalFrameGroup.add(accentMeshes[i]);
        }

        // ---------------------------------------------------------------------
        // 4. INTERIOR ENVIRONMENT & CHAMBER (RENDERORDER 3, STENCIL = 1)
        // ---------------------------------------------------------------------
        const depth = Math.max(1.0, data.depth);
        const chamberWidth = Math.max(width * 2.2, 3.0);
        const chamberHeight = Math.max(height * 2.2, 3.0);

        if (data.interiorType === 'nebula' || data.interiorType === 'starfield') {
          const sphereGeom = new THREE_LIB.SphereGeometry(14, 32, 32);
          let envTexture = null;
          if (resolvedSkyboxUrl !== '') {
            const loader = new THREE_LIB.TextureLoader();
            envTexture = loader.load(resolvedSkyboxUrl);
            envTexture.colorSpace = THREE_LIB.SRGBColorSpace;
          } else {
            envTexture = generateProceduralNebulaTexture();
          }

          const sphereMat = new THREE_LIB.MeshBasicMaterial({
            map: envTexture,
            color: new THREE_LIB.Color(data.interiorColor),
            side: THREE_LIB.DoubleSide
          });
          const sphereMesh = new THREE_LIB.Mesh(sphereGeom, sphereMat);
          sphereMesh.position.set(0, 0, -depth / 2);
          this.applyStencilToMesh(sphereMesh);
          this.interiorGroup.add(sphereMesh);

        } else if (data.interiorType === 'aurora' || data.interiorType === 'synthwave') {
          const sphereGeom = new THREE_LIB.SphereGeometry(14, 32, 32);
          const envTex = data.interiorType === 'aurora'
            ? generateProceduralAuroraTexture(THREE_LIB)
            : generateProceduralSynthwaveTexture(THREE_LIB);
          const sphereMat = new THREE_LIB.MeshBasicMaterial({
            map: envTex,
            side: THREE_LIB.DoubleSide
          });
          const sphereMesh = new THREE_LIB.Mesh(sphereGeom, sphereMat);
          sphereMesh.position.set(0, 0, -depth / 2);
          this.applyStencilToMesh(sphereMesh);
          this.interiorGroup.add(sphereMesh);

          if (data.interiorType === 'synthwave') {
            const floorTex = generateProceduralGridTexture(data.gridColor || '#ec4899', '#090218');
            const floorMesh = new THREE_LIB.Mesh(
              new THREE_LIB.PlaneGeometry(chamberWidth * 1.4, depth * 1.6),
              new THREE_LIB.MeshStandardMaterial({
                color: new THREE_LIB.Color('#14042b'),
                map: floorTex,
                emissive: new THREE_LIB.Color(data.gridColor || '#ec4899'),
                emissiveIntensity: 0.45,
                roughness: 0.25,
                metalness: 0.65,
                side: THREE_LIB.DoubleSide
              })
            );
            floorMesh.rotation.x = -Math.PI / 2;
            floorMesh.position.set(0, -height * 0.52, -depth * 0.6);
            this.applyStencilToMesh(floorMesh);
            this.interiorGroup.add(floorMesh);
          }

        } else if (data.interiorType === 'grid-room' || data.interiorType === 'matrix') {
          const boxGeom = new THREE_LIB.BoxGeometry(chamberWidth, chamberHeight, depth);
          const gridColor = data.interiorType === 'matrix' ? '#10b981' : data.gridColor;
          const wallColor = data.interiorType === 'matrix' ? '#021810' : data.wallColor;
          const gridTexture = generateProceduralGridTexture(gridColor, data.floorColor);

          // Multi-material box with cyber grid on floor
          const wallMat = new THREE_LIB.MeshStandardMaterial({
            color: new THREE_LIB.Color(wallColor),
            roughness: 0.8,
            metalness: 0.2,
            side: THREE_LIB.DoubleSide
          });
          const floorMat = new THREE_LIB.MeshStandardMaterial({
            color: new THREE_LIB.Color(data.floorColor),
            map: gridTexture,
            roughness: 0.3,
            metalness: 0.6,
            emissive: new THREE_LIB.Color(gridColor),
            emissiveIntensity: 0.35,
            side: THREE_LIB.DoubleSide
          });

          // Box faces: [Right, Left, Top, Bottom, Front, Back]
          const roomMaterials = [wallMat, wallMat, wallMat, floorMat, wallMat, wallMat];
          const roomMesh = new THREE_LIB.Mesh(boxGeom, roomMaterials);
          roomMesh.position.set(0, 0, -depth / 2);
          this.applyStencilToMesh(roomMesh);
          this.interiorGroup.add(roomMesh);

          // Add glowing horizontal accent lines on chamber walls
          const lineGeom = new THREE_LIB.BufferGeometry();
          const lineY = [-height * 0.3, 0, height * 0.3];
          const linePoints = [];
          lineY.forEach((y) => {
            linePoints.push(-chamberWidth / 2 + 0.05, y, 0);
            linePoints.push(-chamberWidth / 2 + 0.05, y, -depth);
            linePoints.push(chamberWidth / 2 - 0.05, y, 0);
            linePoints.push(chamberWidth / 2 - 0.05, y, -depth);
          });
          lineGeom.setAttribute('position', new THREE_LIB.Float32BufferAttribute(linePoints, 3));
          const lineMat = new THREE_LIB.LineBasicMaterial({
            color: new THREE_LIB.Color(gridColor),
            linewidth: 2,
            transparent: true,
            opacity: 0.8
          });
          const lines = new THREE_LIB.LineSegments(lineGeom, lineMat);
          this.applyStencilToMesh(lines);
          this.interiorGroup.add(lines);

        } else if (data.interiorType === 'skybox') {
          const sphereGeom = new THREE_LIB.SphereGeometry(15, 32, 32);
          let skyTex = null;
          if (resolvedSkyboxUrl !== '') {
            const loader = new THREE_LIB.TextureLoader();
            skyTex = loader.load(resolvedSkyboxUrl);
            skyTex.colorSpace = THREE_LIB.SRGBColorSpace;
          } else {
            skyTex = generateProceduralNebulaTexture();
          }
          const sphereMat = new THREE_LIB.MeshBasicMaterial({
            map: skyTex,
            side: THREE_LIB.DoubleSide
          });
          if (skyTex) {
            skyTex.minFilter = THREE_LIB.LinearMipmapLinearFilter;
            skyTex.generateMipmaps = true;
          }

          // Gaussian blur shader integration
          const blurUniform = { value: Math.max(0, Number(data.skyboxBlur) || 0) };
          sphereMat.userData.uSkyboxBlur = blurUniform;
          sphereMat.customProgramCacheKey = () => 'ar-portal-skybox-blur';
          sphereMat.onBeforeCompile = (shader) => {
            shader.uniforms.uSkyboxBlur = blurUniform;
            shader.fragmentShader = `
              uniform float uSkyboxBlur;
              vec2 sampleEquirectBlur(vec2 uv, vec2 offset) {
                return vec2(fract(uv.x + offset.x), clamp(uv.y + offset.y, 0.001, 0.999));
              }
            ` + shader.fragmentShader;

            const blurCode = `
              vec4 sampledDiffuseColor;
              if (uSkyboxBlur <= 0.001) {
                sampledDiffuseColor = texture2D( map, vMapUv );
              } else {
                float blurFactor = uSkyboxBlur;
                float lod = min(4.5, blurFactor * 0.22);
                vec2 bStep = vec2(blurFactor * 0.0006, blurFactor * 0.0012);

                sampledDiffuseColor = texture2D( map, vMapUv, lod ) * 0.1636;
                sampledDiffuseColor += texture2D( map, sampleEquirectBlur(vMapUv, vec2(bStep.x, 0.0)), lod ) * 0.1091;
                sampledDiffuseColor += texture2D( map, sampleEquirectBlur(vMapUv, vec2(-bStep.x, 0.0)), lod ) * 0.1091;
                sampledDiffuseColor += texture2D( map, sampleEquirectBlur(vMapUv, vec2(0.0, bStep.y)), lod ) * 0.1091;
                sampledDiffuseColor += texture2D( map, sampleEquirectBlur(vMapUv, vec2(0.0, -bStep.y)), lod ) * 0.1091;

                sampledDiffuseColor += texture2D( map, sampleEquirectBlur(vMapUv, vec2(bStep.x * 0.707, bStep.y * 0.707)), lod ) * 0.0636;
                sampledDiffuseColor += texture2D( map, sampleEquirectBlur(vMapUv, vec2(-bStep.x * 0.707, bStep.y * 0.707)), lod ) * 0.0636;
                sampledDiffuseColor += texture2D( map, sampleEquirectBlur(vMapUv, vec2(bStep.x * 0.707, -bStep.y * 0.707)), lod ) * 0.0636;
                sampledDiffuseColor += texture2D( map, sampleEquirectBlur(vMapUv, vec2(-bStep.x * 0.707, -bStep.y * 0.707)), lod ) * 0.0636;

                sampledDiffuseColor += texture2D( map, sampleEquirectBlur(vMapUv, vec2(bStep.x * 1.6, 0.0)), lod ) * 0.0364;
                sampledDiffuseColor += texture2D( map, sampleEquirectBlur(vMapUv, vec2(-bStep.x * 1.6, 0.0)), lod ) * 0.0364;
                sampledDiffuseColor += texture2D( map, sampleEquirectBlur(vMapUv, vec2(0.0, bStep.y * 1.6)), lod ) * 0.0364;
                sampledDiffuseColor += texture2D( map, sampleEquirectBlur(vMapUv, vec2(0.0, -bStep.y * 1.6)), lod ) * 0.0364;
              }
            `;

            if (shader.fragmentShader.includes('vec4 sampledDiffuseColor = texture2D( map, vMapUv );')) {
              shader.fragmentShader = shader.fragmentShader.replace(
                'vec4 sampledDiffuseColor = texture2D( map, vMapUv );',
                blurCode
              );
            } else if (shader.fragmentShader.includes('vec4 sampledDiffuseColor = texture2D(map, vMapUv);')) {
              shader.fragmentShader = shader.fragmentShader.replace(
                'vec4 sampledDiffuseColor = texture2D(map, vMapUv);',
                blurCode
              );
            } else {
              shader.fragmentShader = shader.fragmentShader.replace(
                '#include <map_fragment>',
                `#ifdef USE_MAP
                  ${blurCode}
                  #ifdef DECODE_VIDEO_TEXTURE
                    sampledDiffuseColor = colorToOutput( sampledDiffuseColor );
                  #endif
                  diffuseColor *= sampledDiffuseColor;
                #endif`
              );
            }
          };
          const skyMesh = new THREE_LIB.Mesh(sphereGeom, sphereMat);
          const s = Math.max(0.05, data.skyboxScale || 1.0);
          skyMesh.scale.set(s, s, s);
          skyMesh.position.set(
            data.skyboxPosX || 0,
            data.skyboxPosY || 0,
            (-depth / 2) + (data.skyboxPosZ || 0)
          );
          skyMesh.rotation.set(
            (data.skyboxRotX * Math.PI) / 180,
            (data.skyboxRotY * Math.PI) / 180,
            (data.skyboxRotZ * Math.PI) / 180
          );
          this.applyStencilToMesh(skyMesh);
          this.interiorGroup.add(skyMesh);
          this.skyboxMesh = skyMesh;

        } else {
          // Minimalist Smooth Void
          const sphereGeom = new THREE_LIB.SphereGeometry(12, 32, 32);
          const sphereMat = new THREE_LIB.MeshStandardMaterial({
            color: new THREE_LIB.Color(data.interiorColor),
            roughness: 0.9,
            metalness: 0.1,
            side: THREE_LIB.DoubleSide
          });
          const voidMesh = new THREE_LIB.Mesh(sphereGeom, sphereMat);
          voidMesh.position.set(0, 0, -depth / 2);
          this.applyStencilToMesh(voidMesh);
          this.interiorGroup.add(voidMesh);
        }

        // Interior Lighting (distance = 0 so it works identically at 1x preview scale and ~1000x MindAR marker pixel scale)
        const pointLight = new THREE_LIB.PointLight(
          new THREE_LIB.Color(data.interiorLightColor),
          data.interiorLightIntensity,
          0
        );
        pointLight.position.set(0, 0.4, -depth * 0.4);
        this.interiorGroup.add(pointLight);
        this.interiorLight = pointLight;

        // ---------------------------------------------------------------------
        // 5. INTERIOR 3D CONTENT & OBJECTS (RENDERORDER 3, STENCIL = 1)
        // ---------------------------------------------------------------------
        if (data.interiorModelType === 'artifact') {
          const built = buildPortalArtifact(data, THREE_LIB);
          this.activeArtifact = built.artifactGroup;
          this.cyberCoreRings = built.rings;
          this.artifactPlanet = built.planet;
          this.artifactMoonOrbit = built.moonOrbit;
          this.applyStencilToMesh(built.artifactGroup);
          this.interiorGroup.add(built.artifactGroup);

        } else if ((data.interiorModelType === 'custom-glb' && resolvedCustomModelUrl) ||
                   (data.interiorModelType === 'current-product' && resolvedCurrentModelUrl)) {
          const modelUrl = data.interiorModelType === 'current-product' ? resolvedCurrentModelUrl : resolvedCustomModelUrl;
          this.gltfLoader.load(
            modelUrl,
            (gltf) => {
              const model = gltf.scene;
              model.position.set(data.modelPosX, data.modelPosY, data.modelPosZ);
              model.scale.setScalar(data.modelScale);
              model.rotation.set(
                (data.modelRotX * Math.PI) / 180,
                (data.modelRotY * Math.PI) / 180,
                (data.modelRotZ * Math.PI) / 180
              );
              this.applyStencilToMesh(model);
              this.interiorGroup.add(model);
              this.loadedCustomModel = model;
            },
            undefined,
            (err) => {
              console.warn('Could not load portal GLB model:', err);
            }
          );
        }

        // ---------------------------------------------------------------------
        // 6. INTERIOR PARTICLES SYSTEM (RENDERORDER 3, STENCIL = 1)
        // ---------------------------------------------------------------------
        if (data.particles !== 'none' && data.particleCount > 0) {
          const count = Math.max(10, Math.min(400, data.particleCount));
          const pGeom = new THREE_LIB.BufferGeometry();
          const posArray = new Float32Array(count * 3);
          this.particleVelocities = [];

          for (let i = 0; i < count; i++) {
            posArray[i * 3 + 0] = (Math.random() - 0.5) * (chamberWidth * 0.9);
            posArray[i * 3 + 1] = (Math.random() - 0.5) * (chamberHeight * 0.9);
            posArray[i * 3 + 2] = -Math.random() * depth;
            this.particleVelocities.push({
              vx: (Math.random() - 0.5) * 0.005,
              vy: (Math.random() - 0.5) * 0.005,
              vz: Math.random() * 0.008 + 0.002,
              phase: Math.random() * Math.PI * 2
            });
          }
          pGeom.setAttribute('position', new THREE_LIB.BufferAttribute(posArray, 3));
          const spriteTex = generateParticleSprite(data.particles === 'embers' ? 'circle' : 'sparkle', THREE_LIB);
          const pMat = new THREE_LIB.PointsMaterial({
            color: new THREE_LIB.Color(data.particleColor),
            map: spriteTex,
            size: data.particles === 'cyber' ? 0.045 : 0.035,
            transparent: true,
            opacity: 0.85,
            blending: THREE_LIB.AdditiveBlending,
            depthWrite: false
          });
          this.particlesObj = new THREE_LIB.Points(pGeom, pMat);
          this.particlesObj.frustumCulled = false;
          this.applyStencilToMesh(this.particlesObj);
          this.interiorGroup.add(this.particlesObj);
        }

        // ---------------------------------------------------------------------
        // 7. FLOATING 3D HOLOGRAPHIC BANNER (RENDERORDER 3, STENCIL = 1)
        // ---------------------------------------------------------------------
        if (resolvedFloatingText.length > 0) {
          const textTex = generateHolographicTextTexture(resolvedFloatingText, data.textColor);
          if (textTex) {
            const textGeom = new THREE_LIB.PlaneGeometry(1.2 * data.textScale, 0.3 * data.textScale);
            const textMat = new THREE_LIB.MeshBasicMaterial({
              map: textTex,
              transparent: true,
              side: THREE_LIB.DoubleSide,
              depthWrite: false
            });
            const textMesh = new THREE_LIB.Mesh(textGeom, textMat);
            textMesh.position.set(0, data.textPosY, data.textPosZ);
            this.applyStencilToMesh(textMesh);
            this.interiorGroup.add(textMesh);
          }
        }

        // ---------------------------------------------------------------------
        // 8. INTERIOR VIDEO SCREEN (RENDERORDER 3, STENCIL = 1)
        // ---------------------------------------------------------------------
        this.cleanupPortalVideo();

        if (data.showVideo && resolvedVideoUrl !== '') {
          const cleanUrl = resolvedVideoUrl;
          const screenScale = Math.max(0.1, data.videoScale || 1.0);
          const screenW = 1.6 * screenScale;
          const screenH = 0.9 * screenScale;

          // 1. Sleek dark metallic bezel mesh with stencil clipping
          const bezelGeom = new THREE_LIB.BoxGeometry(screenW + 0.06, screenH + 0.06, 0.02);
          const bezelMat = new THREE_LIB.MeshStandardMaterial({
            color: new THREE_LIB.Color('#0a0e1a'),
            metalness: 0.85,
            roughness: 0.25,
            emissive: new THREE_LIB.Color(data.frameColor || '#38bdf8'),
            emissiveIntensity: 0.15
          });
          const bezelMesh = new THREE_LIB.Mesh(bezelGeom, bezelMat);
          bezelMesh.position.set(0, data.videoPosY, data.videoPosZ - 0.01);
          this.applyStencilToMesh(bezelMesh);
          this.interiorGroup.add(bezelMesh);

          // 2. Interior video screen mesh
          const vidGeom = new THREE_LIB.PlaneGeometry(screenW, screenH);

          if (isYouTubeUrl(cleanUrl)) {
            const ytId = extractYouTubeId(cleanUrl);
            const vidMat = new THREE_LIB.MeshBasicMaterial({
              color: new THREE_LIB.Color(0xffffff),
              side: THREE_LIB.DoubleSide
            });

            if (ytId) {
              const texLoader = new THREE_LIB.TextureLoader();
              texLoader.load(
                `https://img.youtube.com/vi/${ytId}/maxresdefault.jpg`,
                (tex) => {
                  if (THREE_LIB.SRGBColorSpace !== undefined) {
                    tex.colorSpace = THREE_LIB.SRGBColorSpace;
                  }
                  vidMat.map = tex;
                  vidMat.needsUpdate = true;
                },
                undefined,
                () => {
                  texLoader.load(`https://img.youtube.com/vi/${ytId}/hqdefault.jpg`, (fallbackTex) => {
                    if (THREE_LIB.SRGBColorSpace !== undefined) {
                      fallbackTex.colorSpace = THREE_LIB.SRGBColorSpace;
                    }
                    vidMat.map = fallbackTex;
                    vidMat.needsUpdate = true;
                  });
                }
              );
            }

            const vidMesh = new THREE_LIB.Mesh(vidGeom, vidMat);
            vidMesh.position.set(0, data.videoPosY, data.videoPosZ);
            this.applyStencilToMesh(vidMesh);
            this.interiorGroup.add(vidMesh);
            this.portalVideoMesh = vidMesh;

            if (ytId) {
              this.setupPortalCSS3DYouTube(ytId, vidMesh, screenW, screenH);
            }
          } else {
            // Direct video file (mp4, webm, mov, Firebase Storage URL)
            const videoEl = createOrActivateVideoElement(cleanUrl);
            if (videoEl) {
              this.portalVideo = videoEl;
              const vTex = new THREE_LIB.VideoTexture(videoEl);
              if (THREE_LIB.SRGBColorSpace !== undefined) {
                vTex.colorSpace = THREE_LIB.SRGBColorSpace;
              }
              vTex.minFilter = THREE_LIB.LinearFilter;
              vTex.magFilter = THREE_LIB.LinearFilter;
              vTex.generateMipmaps = false;
              this.portalVideoTexture = vTex;

              const vidMat = new THREE_LIB.MeshBasicMaterial({
                map: vTex,
                side: THREE_LIB.DoubleSide
              });
              const vidMesh = new THREE_LIB.Mesh(vidGeom, vidMat);
              vidMesh.position.set(0, data.videoPosY, data.videoPosZ);
              this.applyStencilToMesh(vidMesh);
              this.interiorGroup.add(vidMesh);
              this.portalVideoMesh = vidMesh;
            } else {
              const fallbackMat = new THREE_LIB.MeshStandardMaterial({
                color: new THREE_LIB.Color('#1e293b'),
                metalness: 0.3,
                roughness: 0.5,
                side: THREE_LIB.DoubleSide
              });
              const vidMesh = new THREE_LIB.Mesh(vidGeom, fallbackMat);
              vidMesh.position.set(0, data.videoPosY, data.videoPosZ);
              this.applyStencilToMesh(vidMesh);
              this.interiorGroup.add(vidMesh);
              this.portalVideoMesh = vidMesh;
            }
          }
        }
      },

      tick: function (time, timeDelta) {
        if (!this.data.enabled) return;
        const dt = (timeDelta || 16) / 1000;
        const timeSec = (time || 0) / 1000;

        // 0. Frame Emissive Breathing Pulse & Energy Vortex Shader
        if (this.frameMat && this.data.framePulseSpeed > 0) {
          const wave = 0.5 + 0.5 * Math.sin(timeSec * Math.PI * 2 * this.data.framePulseSpeed);
          this.frameMat.emissiveIntensity = Number(this.data.frameEmissiveIntensity ?? 1.5) * (0.65 + wave * 0.7);
          if (this.glowMat) this.glowMat.opacity = 0.14 + wave * 0.22;
        }
        if (this.vortexMat?.uniforms?.uTime) {
          this.vortexMat.uniforms.uTime.value = timeSec;
          this.vortexMat.uniforms.uInsideFade.value = this.isCameraInside ? 0.0 : 1.0;
        }

        // 1. Rotate active 3D Artifact
        if (this.activeArtifact && this.data.modelRotSpeed > 0) {
          const radPerSec = (Math.PI * 2) / (this.data.modelRotSpeed / 1000);
          this.activeArtifact.rotation.y += radPerSec * dt;
          // Gentle vertical floating bobbing
          const bobOffset = Math.sin(time / 800) * 0.04;
          this.activeArtifact.position.y = this.data.modelPosY + bobOffset;
        }

        // 2. Spin nested gyroscopic Cyber Core / Astrolabe rings & Holo Planet
        if (this.cyberCoreRings.length >= 2) {
          this.cyberCoreRings[0].rotation.x += dt * 1.8;
          this.cyberCoreRings[1].rotation.y += dt * 2.2;
          if (this.cyberCoreRings[2]) this.cyberCoreRings[2].rotation.z -= dt * 1.4;
        }
        if (this.artifactPlanet) this.artifactPlanet.rotation.y += dt * 0.55;
        if (this.artifactMoonOrbit) this.artifactMoonOrbit.rotation.y += dt * 1.25;

        // 3. Rotate loaded custom model if present
        if (this.loadedCustomModel && this.data.modelRotSpeed > 0) {
          const radPerSec = (Math.PI * 2) / (this.data.modelRotSpeed / 1000);
          this.loadedCustomModel.rotation.y += radPerSec * dt;
        }

        // 4. Drift and wrap interior particles (stars / embers / cyber / vortex)
        const depth = Math.max(1.0, this.data.depth);
        const chamberWidth = Math.max(Math.max(0.2, this.data.width) * 2.2, 3.0);
        const chamberHeight = Math.max(Math.max(0.2, this.data.height) * 2.2, 3.0);
        stepPortalParticles(
          this.particlesObj,
          this.particleVelocities,
          this.data.particles,
          this.data.particleSpeed,
          depth,
          chamberWidth,
          chamberHeight,
          timeSec
        );

        // 5. Camera Walk-Through & Step-Through Detection
        const scene = this.el.sceneEl;
        const cam = scene ? scene.camera : null;
        let isHierarchyVisible = Boolean(this.el.object3D);
        for (let p = this.el.object3D; p && isHierarchyVisible; p = p.parent) {
          if (p.visible === false) isHierarchyVisible = false;
        }
        if (cam && this.rootGroup && this.interiorGroup && isHierarchyVisible) {
          try {
            this.rootGroup.updateMatrixWorld(true);
            const det = this.rootGroup.matrixWorld.determinant();
            if (Math.abs(det) > 1e-12) {
              cam.getWorldPosition(this.tempCamWorld);
              this.rootGroup.worldToLocal(this.tempCamLocal.copy(this.tempCamWorld));

              if (!Number.isNaN(this.tempCamLocal.z)) {
                // When camera enters chamber behind portal plane (local z < -0.05 and within chamber volume):
                const isInside = this.tempCamLocal.z < -0.05 &&
                  this.tempCamLocal.z > -this.data.depth - 1.5 &&
                  Math.abs(this.tempCamLocal.x) < (this.data.width * 1.5 + 1.2) &&
                  Math.abs(this.tempCamLocal.y) < (this.data.height * 1.5 + 1.2);

                if (isInside !== this.isCameraInside) {
                  this.isCameraInside = isInside;
                  this.setStencilPassMode(isInside);
                }
              }
            }
          } catch {}
        }

        // 6. Update Interior Video Stream & CSS3D YouTube Overlay Synchronization
        if (this.portalVideo && this.portalVideoTexture) {
          if (this.portalVideo.paused && this.portalVideo.readyState >= 2) {
            this.portalVideo.play().catch(() => {});
          }
          if (!this.portalVideo.paused) {
            this.portalVideoTexture.needsUpdate = true;
          }
        }

        if (this.portalCssObject && this.portalVideoMesh) {
          const sceneEl = this.el.sceneEl;
          const cam = sceneEl ? sceneEl.camera : null;

          this.portalVideoMesh.getWorldPosition(this._portalPos);
          this.portalVideoMesh.getWorldQuaternion(this._portalQuat);
          this.portalVideoMesh.getWorldScale(this._portalScale);

          this.portalCssObject.position.copy(this._portalPos);
          this.portalCssObject.quaternion.copy(this._portalQuat);
          const s = this.portalBaseScale * (this._portalScale.x || 1.0);
          this.portalCssObject.scale.set(s, s, s);

          // Culling check based on marker tracking, real-world card occlusion, & facing angle
          if (cam && this.portalContainerDiv) {
            if (this.isTargetLost || !this.data.enabled || (this.el.object3D && this.el.object3D.visible === false)) {
              this.portalContainerDiv.style.opacity = '0';
              this.portalContainerDiv.style.pointerEvents = 'none';
            } else {
              const isBehindPortalBack = !this.isCameraInside && this.tempCamLocal.z < -0.05;
              this._portalForward.set(0, 0, 1).applyQuaternion(this._portalQuat).normalize();
              this._portalCamToScreen.copy(this._portalPos).sub(cam.position).normalize();
              const facingDot = this._portalForward.dot(this._portalCamToScreen);

              if (isBehindPortalBack || facingDot >= -0.02) {
                this.portalContainerDiv.style.opacity = '0';
                this.portalContainerDiv.style.pointerEvents = 'none';
              } else {
                this.portalContainerDiv.style.opacity = '1';
                this.portalContainerDiv.style.pointerEvents = 'auto';
              }
            }
          }

          if (sceneEl && sceneEl._css3dRenderer && sceneEl._css3dScene && cam) {
            cam.updateWorldMatrix(true, false);
            if (cam.matrixWorldInverse) {
              cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
            }
            sceneEl._css3dRenderer.render(sceneEl._css3dScene, cam);
          }
        }
      },

      remove: function () {
        this.cleanupPortalVideo();
        if (this.onTargetFound) {
          const sceneEl = this.el.sceneEl;
          if (sceneEl) {
            sceneEl.removeEventListener('targetFound', this.onTargetFound);
            sceneEl.removeEventListener('targetLost', this.onTargetLost);
          }
          if (this.el.parentEl) {
            this.el.parentEl.removeEventListener('targetFound', this.onTargetFound);
            this.el.parentEl.removeEventListener('targetLost', this.onTargetLost);
          }
        }
        if (this.rootGroup) {
          this.clearGroup(this.portalFrameGroup);
          this.clearGroup(this.interiorGroup);
          this.el.removeObject3D('portalRoot');
        }
      }
    });
  }

  // =========================================================================
  // 8. AR-PARTICLE-SYSTEM COMPONENT (STANDALONE SCENE PARTICLE FX)
  // Renders rich procedural particle FX (stardust, embers, snow, rain,
  // fireflies, vortex, hearts) in 3D AR space with dual-color gradients,
  // procedural sprite texturing, physics velocities, and boundary wrapping.
  // =========================================================================
  function generateParticleSprite(shape = 'sparkle') {
    if (typeof document === 'undefined') return null;
    const THREE_LIB = getPortalThree();
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.clearRect(0, 0, 64, 64);

    if (shape === 'circle') {
      const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
      grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
      grad.addColorStop(0.3, 'rgba(255, 255, 255, 0.85)');
      grad.addColorStop(0.7, 'rgba(255, 255, 255, 0.25)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(32, 32, 30, 0, Math.PI * 2);
      ctx.fill();
    } else if (shape === 'diamond') {
      ctx.save();
      ctx.translate(32, 32);
      ctx.rotate(Math.PI / 4);
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 26);
      grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
      grad.addColorStop(0.4, 'rgba(255, 255, 255, 0.8)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(-18, -18, 36, 36);
      ctx.restore();
    } else if (shape === 'heart') {
      ctx.save();
      ctx.translate(32, 34);
      ctx.beginPath();
      const d = 1.3;
      ctx.moveTo(0, 5 * d);
      ctx.bezierCurveTo(0, 0, -16 * d, -8 * d, -16 * d, -18 * d);
      ctx.bezierCurveTo(-16 * d, -26 * d, -6 * d, -28 * d, 0, -20 * d);
      ctx.bezierCurveTo(6 * d, -28 * d, 16 * d, -26 * d, 16 * d, -18 * d);
      ctx.bezierCurveTo(16 * d, -8 * d, 0, 0, 0, 5 * d);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
      ctx.shadowColor = 'rgba(255, 255, 255, 0.8)';
      ctx.shadowBlur = 8;
      ctx.fill();
      ctx.restore();
    } else {
      // 'sparkle' | 'star' (4-point flare + core)
      const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
      grad.addColorStop(0.25, 'rgba(255, 255, 255, 0.6)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(32, 2);
      ctx.quadraticCurveTo(32, 32, 62, 32);
      ctx.quadraticCurveTo(32, 32, 32, 62);
      ctx.quadraticCurveTo(32, 32, 2, 32);
      ctx.quadraticCurveTo(32, 32, 32, 2);
      ctx.closePath();
      ctx.fill();

      // Central core
      ctx.beginPath();
      ctx.arc(32, 32, 8, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
      ctx.fill();
    }

    const texture = new THREE_LIB.CanvasTexture(canvas);
    if (THREE_LIB.SRGBColorSpace) {
      texture.colorSpace = THREE_LIB.SRGBColorSpace;
    }
    texture.needsUpdate = true;
    return texture;
  }

  if (!AFRAME.components['ar-particle-system']) {
    AFRAME.registerComponent('ar-particle-system', {
      schema: {
        enabled: { type: 'boolean', default: false },
        preset: { type: 'string', default: 'cosmic-stardust' },
        count: { type: 'number', default: 300 },
        size: { type: 'number', default: 0.04 },
        color: { type: 'color', default: '#38bdf8' },
        colorSecondary: { type: 'color', default: '#c084fc' },
        opacity: { type: 'number', default: 0.85 },
        blending: { type: 'string', default: 'additive' },
        speed: { type: 'number', default: 1.0 },
        spreadX: { type: 'number', default: 3.0 },
        spreadY: { type: 'number', default: 3.0 },
        spreadZ: { type: 'number', default: 3.0 },
        direction: { type: 'string', default: 'float' },
        shape: { type: 'string', default: 'sparkle' },
        posX: { type: 'number', default: 0.0 },
        posY: { type: 'number', default: 0.0 },
        posZ: { type: 'number', default: 0.0 },
        rotX: { type: 'number', default: 0.0 },
        rotY: { type: 'number', default: 0.0 },
        rotZ: { type: 'number', default: 0.0 },
        rotationSpeed: { type: 'number', default: 0.2 },
        twinkle: { type: 'boolean', default: true }
      },

      init: function () {
        const THREE_LIB = getPortalThree();
        this.particleGroup = new THREE_LIB.Group();
        this.particleGroup.name = 'ar_particle_group';
        this.el.setObject3D('particleSystemRoot', this.particleGroup);
        this.particlesObj = null;
        this.velocities = [];

        this.onTargetFound = () => {
          if (this.particleGroup && this.data.enabled) {
            this.el.object3D.visible = true;
            this.particleGroup.visible = true;
            if (this.particlesObj) {
              this.particlesObj.visible = true;
            }
            this.particleGroup.updateMatrixWorld(true);
          }
        };

        const sceneEl = this.el.sceneEl;
        if (sceneEl) {
          sceneEl.addEventListener('targetFound', this.onTargetFound);
          sceneEl.addEventListener('targetUpdate', this.onTargetFound);
        }
        if (this.el.parentEl) {
          this.el.parentEl.addEventListener('targetFound', this.onTargetFound);
          this.el.parentEl.addEventListener('targetUpdate', this.onTargetFound);
        }
        const targetEl = document.getElementById('target-entity');
        if (targetEl && targetEl !== this.el.parentEl) {
          targetEl.addEventListener('targetFound', this.onTargetFound);
          targetEl.addEventListener('targetUpdate', this.onTargetFound);
        }

        this.buildParticles();
      },

      update: function (oldData) {
        if (!this.data.enabled) {
          this.particleGroup.visible = false;
          return;
        }
        this.el.object3D.visible = true;
        this.particleGroup.visible = true;
        if (this.particlesObj) {
          this.particlesObj.visible = true;
        }
        this.particleGroup.position.set(this.data.posX, this.data.posY, this.data.posZ);
        this.particleGroup.rotation.set(
          (this.data.rotX * Math.PI) / 180,
          (this.data.rotY * Math.PI) / 180,
          (this.data.rotZ * Math.PI) / 180
        );

        const needRebuild = !oldData ||
          oldData.count !== this.data.count ||
          oldData.shape !== this.data.shape ||
          oldData.color !== this.data.color ||
          oldData.colorSecondary !== this.data.colorSecondary ||
          oldData.blending !== this.data.blending ||
          oldData.spreadX !== this.data.spreadX ||
          oldData.spreadY !== this.data.spreadY ||
          oldData.spreadZ !== this.data.spreadZ ||
          oldData.direction !== this.data.direction;

        if (needRebuild) {
          this.buildParticles();
        } else {
          if (this.particlesObj && this.particlesObj.material) {
            this.particlesObj.material.size = Math.max(0.02, Number(this.data.size) || 0.06);
            this.particlesObj.material.opacity = Math.max(0.05, Number(this.data.opacity) || 0.85);
          }
        }
      },

      buildParticles: function () {
        const THREE_LIB = getPortalThree();
        while (this.particleGroup.children.length > 0) {
          const child = this.particleGroup.children[0];
          if (child.geometry) child.geometry.dispose();
          if (child.material) {
            if (child.material.map) child.material.map.dispose();
            child.material.dispose();
          }
          this.particleGroup.remove(child);
        }
        this.particlesObj = null;
        this.velocities = [];

        if (!this.data.enabled) return;

        const count = Math.max(10, Math.min(2500, Number(this.data.count) || 300));
        const geom = new THREE_LIB.BufferGeometry();
        const posArr = new Float32Array(count * 3);
        const colArr = new Float32Array(count * 3);

        const colA = new THREE_LIB.Color(this.data.color || '#38bdf8');
        const colB = new THREE_LIB.Color(this.data.colorSecondary || this.data.color || '#c084fc');
        const tempCol = new THREE_LIB.Color();

        const spreadX = Math.max(0.2, Number(this.data.spreadX) || 3.0);
        const spreadY = Math.max(0.2, Number(this.data.spreadY) || 3.0);
        const spreadZ = Math.max(0.2, Number(this.data.spreadZ) || 3.0);
        const speed = Math.max(0.05, Number(this.data.speed) || 1.0);

        for (let i = 0; i < count; i++) {
          posArr[i * 3 + 0] = (Math.random() - 0.5) * spreadX;
          posArr[i * 3 + 1] = (Math.random() - 0.5) * spreadY;
          posArr[i * 3 + 2] = (Math.random() - 0.5) * spreadZ;

          const t = Math.random();
          tempCol.copy(colA).lerp(colB, t);
          colArr[i * 3 + 0] = tempCol.r;
          colArr[i * 3 + 1] = tempCol.g;
          colArr[i * 3 + 2] = tempCol.b;

          let vx = (Math.random() - 0.5) * 0.008 * speed;
          let vy = (Math.random() - 0.5) * 0.008 * speed;
          let vz = (Math.random() - 0.5) * 0.008 * speed;

          if (this.data.direction === 'up') vy = (Math.random() * 0.015 + 0.005) * speed;
          else if (this.data.direction === 'down') vy = -(Math.random() * 0.015 + 0.005) * speed;
          else if (this.data.direction === 'vortex') {
            vx = (Math.random() - 0.5) * 0.01 * speed;
            vy = (Math.random() * 0.006 + 0.002) * speed;
          } else if (this.data.direction === 'explode') {
            vx = (Math.random() - 0.5) * 0.02 * speed;
            vy = (Math.random() - 0.5) * 0.02 * speed;
            vz = (Math.random() - 0.5) * 0.02 * speed;
          }

          this.velocities.push({
            vx,
            vy,
            vz,
            phase: Math.random() * Math.PI * 2
          });
        }

        geom.setAttribute('position', new THREE_LIB.BufferAttribute(posArr, 3));
        geom.setAttribute('color', new THREE_LIB.BufferAttribute(colArr, 3));

        const spriteTex = generateParticleSprite(this.data.shape, THREE_LIB);
        const particleSize = Math.max(0.04, Number(this.data.size) || 0.08);

        const pMat = new THREE_LIB.PointsMaterial({
          size: particleSize,
          map: spriteTex,
          vertexColors: true,
          transparent: true,
          opacity: Math.max(0.1, Number(this.data.opacity) || 0.85),
          depthWrite: false,
          depthTest: false, // In AR camera feed mode, prevent depth occluders from hiding floating particles
          fog: false
        });

        if (this.data.blending === 'normal') {
          pMat.blending = THREE_LIB.NormalBlending;
        } else {
          // Additive blending for transparent WebGL canvas over live camera feed:
          // blendSrcAlpha = OneFactor and blendDstAlpha = OneMinusSrcAlphaFactor
          // ensures alpha writes to the canvas framebuffer so phone compositors
          // properly render particle luminance on top of real-world camera video.
          pMat.blending = THREE_LIB.CustomBlending;
          pMat.blendSrc = THREE_LIB.SrcAlphaFactor;
          pMat.blendDst = THREE_LIB.OneFactor;
          pMat.blendSrcAlpha = THREE_LIB.OneFactor;
          pMat.blendDstAlpha = THREE_LIB.OneMinusSrcAlphaFactor;
          pMat.blendEquation = THREE_LIB.AddEquation;
          pMat.blendEquationAlpha = THREE_LIB.AddEquation;
        }

        const pointsMesh = new THREE_LIB.Points(geom, pMat);
        pointsMesh.frustumCulled = false;
        pointsMesh.renderOrder = 9999;
        this.particlesObj = pointsMesh;
        this.particleGroup.add(pointsMesh);
      },

      tick: function (time, timeDelta) {
        if (!this.data.enabled || !this.particlesObj || !this.particlesObj.geometry) return;
        if (!this.el.object3D.visible) {
          this.el.object3D.visible = true;
        }
        if (!this.particleGroup.visible) {
          this.particleGroup.visible = true;
        }
        if (!this.particlesObj.visible) {
          this.particlesObj.visible = true;
        }

        const posAttr = this.particlesObj.geometry.attributes.position;
        if (!posAttr) return;
        const pos = posAttr.array;

        const count = this.velocities.length;
        const spreadX = Math.max(0.2, Number(this.data.spreadX) || 3.0);
        const spreadY = Math.max(0.2, Number(this.data.spreadY) || 3.0);
        const spreadZ = Math.max(0.2, Number(this.data.spreadZ) || 3.0);
        const halfX = spreadX / 2;
        const halfY = spreadY / 2;
        const halfZ = spreadZ / 2;
        const speed = Math.max(0.05, Number(this.data.speed) || 1.0);
        const rotSpeed = Number(this.data.rotationSpeed ?? 0.2);

        for (let i = 0; i < count; i++) {
          const v = this.velocities[i];
          if (this.data.direction === 'vortex') {
            const x = pos[i * 3 + 0];
            const z = pos[i * 3 + 2];
            const angle = 0.02 * rotSpeed;
            pos[i * 3 + 0] = x * Math.cos(angle) - z * Math.sin(angle);
            pos[i * 3 + 2] = x * Math.sin(angle) + z * Math.cos(angle);
            pos[i * 3 + 1] += v.vy;
          } else {
            pos[i * 3 + 0] += v.vx;
            pos[i * 3 + 1] += v.vy;
            pos[i * 3 + 2] += v.vz;
          }

          // Boundary wrap
          if (pos[i * 3 + 0] > halfX) pos[i * 3 + 0] = -halfX;
          else if (pos[i * 3 + 0] < -halfX) pos[i * 3 + 0] = halfX;

          if (pos[i * 3 + 1] > halfY) pos[i * 3 + 1] = -halfY;
          else if (pos[i * 3 + 1] < -halfY) pos[i * 3 + 1] = halfY;

          if (pos[i * 3 + 2] > halfZ) pos[i * 3 + 2] = -halfZ;
          else if (pos[i * 3 + 2] < -halfZ) pos[i * 3 + 2] = halfZ;
        }
        posAttr.needsUpdate = true;

        if (rotSpeed > 0) {
          this.particleGroup.rotation.y += 0.005 * rotSpeed;
        }

        // Subtle shimmering twinkle
        if (this.data.twinkle && this.particlesObj.material) {
          const shimmer = 0.85 + Math.sin(time * 0.005) * 0.15;
          this.particlesObj.material.opacity = (Number(this.data.opacity) || 0.85) * shimmer;
        } else if (!this.data.twinkle && this.particlesObj.material) {
          this.particlesObj.material.opacity = Number(this.data.opacity) || 0.85;
        }
      },

      remove: function () {
        if (this.onTargetFound) {
          const sceneEl = this.el.sceneEl;
          if (sceneEl) {
            sceneEl.removeEventListener('targetFound', this.onTargetFound);
          }
          if (this.el.parentEl) {
            this.el.parentEl.removeEventListener('targetFound', this.onTargetFound);
          }
          const targetEl = document.getElementById('target-entity');
          if (targetEl && targetEl !== this.el.parentEl) {
            targetEl.removeEventListener('targetFound', this.onTargetFound);
          }
        }
        if (this.particleGroup) {
          while (this.particleGroup.children.length > 0) {
            const child = this.particleGroup.children[0];
            if (child.geometry) child.geometry.dispose();
            if (child.material) {
              if (child.material.map) child.material.map.dispose();
              child.material.dispose();
            }
            this.particleGroup.remove(child);
          }
          this.el.removeObject3D('particleSystemRoot');
        }
      }
    });
  }
}

// =========================================================================
// 8. EXPORTED AR PORTAL CONFIGURATION PRESETS
// =========================================================================
export const PORTAL_PRESETS = {
  'cosmic-nebula': {
    name: 'Cosmic Nebula',
    shape: 'arch',
    width: 1.1,
    height: 1.8,
    radius: 0.7,
    depth: 3.5,
    frameColor: '#38bdf8',
    frameWidth: 0.08,
    frameEmissive: '#0284c7',
    frameEmissiveIntensity: 1.5,
    frameGlow: true,
    interiorType: 'nebula',
    skyboxUrl: '',
    interiorColor: '#050714',
    wallColor: '#0f172a',
    floorColor: '#020617',
    gridColor: '#38bdf8',
    interiorLightColor: '#e0f2fe',
    interiorLightIntensity: 2.0,
    interiorModelType: 'artifact',
    artifactType: 'crystal',
    modelScale: 0.4,
    modelPosX: 0.0,
    modelPosY: 0.0,
    modelPosZ: -1.3,
    modelRotSpeed: 0,
    showVideo: false,
    particles: 'stars',
    particleCount: 180,
    particleColor: '#38bdf8',
    particleSpeed: 1.0,
    floatingText: 'STAR weAR',
    textColor: '#38bdf8'
  },
  'cyber-matrix': {
    name: 'Cyberpunk Matrix',
    shape: 'hexagon',
    width: 1.2,
    height: 1.4,
    radius: 0.8,
    depth: 4.0,
    frameColor: '#10b981',
    frameWidth: 0.08,
    frameEmissive: '#059669',
    frameEmissiveIntensity: 1.8,
    frameGlow: true,
    interiorType: 'grid-room',
    skyboxUrl: '',
    interiorColor: '#021810',
    wallColor: '#022c22',
    floorColor: '#020617',
    gridColor: '#10b981',
    interiorLightColor: '#6ee7b7',
    interiorLightIntensity: 2.5,
    interiorModelType: 'artifact',
    artifactType: 'cyber-core',
    modelScale: 0.45,
    modelPosX: 0.0,
    modelPosY: 0.0,
    modelPosZ: -1.4,
    modelRotSpeed: 0,
    showVideo: false,
    particles: 'cyber',
    particleCount: 180,
    particleColor: '#34d399',
    particleSpeed: 1.2,
    floatingText: 'CYBER DIMENSION',
    textColor: '#10b981'
  },
  'virtual-window': {
    name: 'Virtual Window',
    shape: 'rectangle',
    width: 1.4,
    height: 1.0,
    radius: 0.7,
    depth: 3.0,
    frameColor: '#cbd5e1',
    frameWidth: 0.06,
    frameEmissive: '#475569',
    frameEmissiveIntensity: 0.6,
    frameGlow: false,
    interiorType: 'nebula',
    skyboxUrl: '',
    interiorColor: '#0a0f1d',
    wallColor: '#0f172a',
    floorColor: '#020617',
    gridColor: '#38bdf8',
    interiorLightColor: '#ffffff',
    interiorLightIntensity: 1.8,
    interiorModelType: 'none',
    artifactType: 'crystal',
    modelScale: 0.35,
    modelPosX: 0.0,
    modelPosY: 0.0,
    modelPosZ: -1.2,
    modelRotSpeed: 0,
    showVideo: false,
    particles: 'none',
    particleCount: 50,
    particleColor: '#ffffff',
    particleSpeed: 0.5,
    floatingText: 'VIRTUAL WINDOW',
    textColor: '#e2e8f0'
  },
  'luxury-gallery': {
    name: 'Luxury Gallery',
    shape: 'arch',
    width: 1.2,
    height: 1.9,
    radius: 0.7,
    depth: 3.5,
    frameColor: '#f59e0b',
    frameWidth: 0.09,
    frameEmissive: '#b45309',
    frameEmissiveIntensity: 1.4,
    frameGlow: true,
    interiorType: 'void',
    skyboxUrl: '',
    interiorColor: '#0c0a09',
    wallColor: '#1c1917',
    floorColor: '#0c0a09',
    gridColor: '#f59e0b',
    interiorLightColor: '#fef3c7',
    interiorLightIntensity: 2.2,
    interiorModelType: 'artifact',
    artifactType: 'pedestal',
    modelScale: 0.4,
    modelPosX: 0.0,
    modelPosY: -0.15,
    modelPosZ: -1.4,
    modelRotSpeed: 0,
    showVideo: false,
    particles: 'embers',
    particleCount: 120,
    particleColor: '#fbbf24',
    particleSpeed: 0.8,
    floatingText: 'VIP SHOWROOM',
    textColor: '#f59e0b'
  },
  'stargate-ring': {
    name: 'Sci-Fi Stargate',
    shape: 'circle',
    width: 1.5,
    height: 1.5,
    radius: 0.85,
    depth: 4.5,
    frameColor: '#a855f7',
    frameWidth: 0.08,
    frameEmissive: '#7e22ce',
    frameEmissiveIntensity: 2.0,
    frameGlow: true,
    interiorType: 'starfield',
    skyboxUrl: '',
    interiorColor: '#05021a',
    wallColor: '#1e1035',
    floorColor: '#090314',
    gridColor: '#a855f7',
    interiorLightColor: '#f3e8ff',
    interiorLightIntensity: 2.5,
    interiorModelType: 'artifact',
    artifactType: 'star-emblem',
    modelScale: 0.42,
    modelPosX: 0.0,
    modelPosY: 0.0,
    modelPosZ: -1.5,
    modelRotSpeed: 0,
    showVideo: false,
    particles: 'stars',
    particleCount: 220,
    particleColor: '#c084fc',
    particleSpeed: 1.4,
    floatingText: 'STARGATE DIMENSION',
    textColor: '#c084fc',
    frameStyle: 'segmented',
    frameDepth: 0.12,
    framePulseSpeed: 0.8,
    vortexEnabled: true,
    vortexColor: '#a855f7',
    vortexSpeed: 1.2,
    vortexIntensity: 0.5
  },
  'inferno-rift': {
    name: 'Inferno Rift',
    shape: 'diamond',
    width: 1.25,
    height: 1.85,
    radius: 0.8,
    depth: 4.0,
    frameStyle: 'double-rim',
    frameColor: '#fb923c',
    frameWidth: 0.08,
    frameDepth: 0.11,
    frameMetalness: 0.9,
    frameRoughness: 0.2,
    frameEmissive: '#ea580c',
    frameEmissiveIntensity: 2.2,
    framePulseSpeed: 1.2,
    frameGlow: true,
    glassTint: '#f97316',
    glassOpacity: 0.06,
    vortexEnabled: true,
    vortexColor: '#f97316',
    vortexSpeed: 1.4,
    vortexIntensity: 0.55,
    interiorType: 'void',
    skyboxUrl: '',
    interiorColor: '#1a0602',
    wallColor: '#270a04',
    floorColor: '#0c0402',
    gridColor: '#f97316',
    interiorLightColor: '#fed7aa',
    interiorLightIntensity: 2.6,
    interiorModelType: 'artifact',
    artifactType: 'floating-rings',
    modelScale: 0.45,
    modelPosX: 0.0,
    modelPosY: 0.0,
    modelPosZ: -1.4,
    modelRotSpeed: 8000,
    showVideo: false,
    particles: 'embers',
    particleCount: 220,
    particleColor: '#fb923c',
    particleSpeed: 1.3,
    floatingText: 'SOLAR RIFT',
    textColor: '#fb923c'
  },
  'aurora-sanctuary': {
    name: 'Aurora Sanctuary',
    shape: 'rounded-rect',
    width: 1.3,
    height: 1.75,
    radius: 0.75,
    depth: 4.2,
    frameStyle: 'double-rim',
    frameColor: '#2dd4bf',
    frameWidth: 0.07,
    frameDepth: 0.1,
    frameMetalness: 0.82,
    frameRoughness: 0.18,
    frameEmissive: '#0d9488',
    frameEmissiveIntensity: 1.4,
    framePulseSpeed: 0.5,
    frameGlow: true,
    glassTint: '#5eead4',
    glassOpacity: 0.04,
    vortexEnabled: false,
    vortexColor: '#2dd4bf',
    vortexSpeed: 0.8,
    vortexIntensity: 0.35,
    interiorType: 'aurora',
    skyboxUrl: '',
    interiorColor: '#041226',
    wallColor: '#042f2e',
    floorColor: '#020617',
    gridColor: '#2dd4bf',
    interiorLightColor: '#ccfbf1',
    interiorLightIntensity: 2.2,
    interiorModelType: 'artifact',
    artifactType: 'holo-planet',
    modelScale: 0.45,
    modelPosX: 0.0,
    modelPosY: 0.0,
    modelPosZ: -1.4,
    modelRotSpeed: 10000,
    showVideo: false,
    particles: 'vortex',
    particleCount: 200,
    particleColor: '#5eead4',
    particleSpeed: 0.9,
    floatingText: 'AURORA REALM',
    textColor: '#5eead4'
  },
  'synthwave-arcade': {
    name: 'Synthwave Horizon',
    shape: 'octagon',
    width: 1.35,
    height: 1.5,
    radius: 0.85,
    depth: 4.5,
    frameStyle: 'segmented',
    frameColor: '#ec4899',
    frameWidth: 0.08,
    frameDepth: 0.12,
    frameMetalness: 0.88,
    frameRoughness: 0.16,
    frameEmissive: '#db2777',
    frameEmissiveIntensity: 2.0,
    framePulseSpeed: 1.0,
    frameGlow: true,
    glassTint: '#ec4899',
    glassOpacity: 0.05,
    vortexEnabled: true,
    vortexColor: '#f472b6',
    vortexSpeed: 1.1,
    vortexIntensity: 0.4,
    interiorType: 'synthwave',
    skyboxUrl: '',
    interiorColor: '#120324',
    wallColor: '#1e0538',
    floorColor: '#090218',
    gridColor: '#ec4899',
    interiorLightColor: '#fbcfe8',
    interiorLightIntensity: 2.4,
    interiorModelType: 'artifact',
    artifactType: 'cyber-core',
    modelScale: 0.42,
    modelPosX: 0.0,
    modelPosY: 0.05,
    modelPosZ: -1.4,
    modelRotSpeed: 7000,
    showVideo: false,
    particles: 'vortex',
    particleCount: 210,
    particleColor: '#f472b6',
    particleSpeed: 1.2,
    floatingText: 'OUTRUN 2099',
    textColor: '#f472b6'
  }
};

// =========================================================================
// 9. EXPORTED AR SCENE PARTICLE CONFIGURATION PRESETS
// =========================================================================
export const PARTICLE_PRESETS = {
  'cosmic-stardust': {
    name: 'Cosmic Stardust',
    icon: 'auto_awesome',
    preset: 'cosmic-stardust',
    count: 320,
    size: 0.045,
    color: '#38bdf8',
    colorSecondary: '#c084fc',
    opacity: 0.85,
    blending: 'additive',
    speed: 1.0,
    spreadX: 3.2,
    spreadY: 2.8,
    spreadZ: 3.2,
    direction: 'float',
    shape: 'sparkle',
    rotationSpeed: 0.25,
    twinkle: true
  },
  'golden-embers': {
    name: 'Golden Embers',
    icon: 'local_fire_department',
    preset: 'golden-embers',
    count: 240,
    size: 0.04,
    color: '#f59e0b',
    colorSecondary: '#ef4444',
    opacity: 0.9,
    blending: 'additive',
    speed: 1.4,
    spreadX: 2.2,
    spreadY: 3.5,
    spreadZ: 2.2,
    direction: 'up',
    shape: 'circle',
    rotationSpeed: 0.1,
    twinkle: true
  },
  'winter-snow': {
    name: 'Winter Snow',
    icon: 'ac_unit',
    preset: 'winter-snow',
    count: 380,
    size: 0.035,
    color: '#ffffff',
    colorSecondary: '#e0f2fe',
    opacity: 0.8,
    blending: 'normal',
    speed: 0.7,
    spreadX: 3.5,
    spreadY: 3.5,
    spreadZ: 3.5,
    direction: 'down',
    shape: 'circle',
    rotationSpeed: 0.05,
    twinkle: false
  },
  'cyber-rain': {
    name: 'Cyber Rain',
    icon: 'terminal',
    preset: 'cyber-rain',
    count: 300,
    size: 0.05,
    color: '#10b981',
    colorSecondary: '#06b6d4',
    opacity: 0.9,
    blending: 'additive',
    speed: 2.2,
    spreadX: 2.8,
    spreadY: 4.0,
    spreadZ: 2.8,
    direction: 'down',
    shape: 'diamond',
    rotationSpeed: 0.0,
    twinkle: true
  },
  'magic-fireflies': {
    name: 'Magic Fireflies',
    icon: 'brightness_5',
    preset: 'magic-fireflies',
    count: 160,
    size: 0.065,
    color: '#a3e635',
    colorSecondary: '#fbbf24',
    opacity: 0.95,
    blending: 'additive',
    speed: 0.5,
    spreadX: 3.0,
    spreadY: 2.5,
    spreadZ: 3.0,
    direction: 'float',
    shape: 'sparkle',
    rotationSpeed: 0.15,
    twinkle: true
  },
  'galaxy-vortex': {
    name: 'Galaxy Vortex',
    icon: 'cyclone',
    preset: 'galaxy-vortex',
    count: 420,
    size: 0.04,
    color: '#ec4899',
    colorSecondary: '#8b5cf6',
    opacity: 0.9,
    blending: 'additive',
    speed: 1.5,
    spreadX: 3.6,
    spreadY: 2.0,
    spreadZ: 3.6,
    direction: 'vortex',
    shape: 'star',
    rotationSpeed: 0.8,
    twinkle: true
  },
  'romantic-hearts': {
    name: 'Romantic Hearts',
    icon: 'favorite',
    preset: 'romantic-hearts',
    count: 140,
    size: 0.07,
    color: '#f43f5e',
    colorSecondary: '#fda4af',
    opacity: 0.9,
    blending: 'normal',
    speed: 0.8,
    spreadX: 2.5,
    spreadY: 3.2,
    spreadZ: 2.5,
    direction: 'up',
    shape: 'heart',
    rotationSpeed: 0.2,
    twinkle: true
  }
};

// =========================================================================
// AR STUDIO LIGHTING COMPONENT
// Multi-source studio lighting rig (Ambient + Key Directional + Fill Directional)
// that anchors directly to the model's parent entity (e.g. #target-entity in WebAR
// or #preview-anchor in 3D). Directional light targets are explicitly parented to
// the rig's Three.js group so their world-space positions track the model 1:1,
// eliminating unanchored Three.js directional target bugs and camera headlight washout.
// =========================================================================
if (typeof AFRAME !== 'undefined' && !AFRAME.components['mindar-target-sync']) {
  AFRAME.registerComponent('mindar-target-sync', {
    init: function () {
      this._wasVisible = false;
      this.refreshMaterials = () => {
        const sceneEl = this.el?.sceneEl;
        if (!sceneEl) return;
        if (sceneEl.renderer?.renderLists?.dispose) {
          try { sceneEl.renderer.renderLists.dispose(); } catch { /* ignore */ }
        }
        const sObj = sceneEl.object3D;
        if (!sObj) return;
        const hasActiveFog = Boolean(sObj?.fog);
        const envTex = sObj.environment;
        const envIntensity = Number(sObj.environmentIntensity || 1.2);
        sObj.traverse((node) => {
          if (node.isMesh && node.material) {
            const mats = Array.isArray(node.material) ? node.material : [node.material];
            mats.forEach((m) => {
              if (m) {
                m.fog = Boolean(hasActiveFog);
                if (envTex && (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial)) {
                  m.envMap = envTex;
                  m.envMapIntensity = envIntensity;
                }
                m.needsUpdate = true;
              }
            });
          }
        });
      };
    },
    tick: function () {
      const obj = this.el?.object3D;
      if (!obj) return;
      if (obj.visible) {
        // MindAR assigns el.object3D.matrix directly with matrixAutoUpdate=false
        // without setting matrixWorldNeedsUpdate=true. Force propagation every frame
        // so all child models, studio directional lights/targets, and custom lights
        // maintain exact world-space transforms before WebGLRenderer renders.
        obj.matrixWorldNeedsUpdate = true;
        obj.updateMatrixWorld(true);
        if (!this._wasVisible) {
          this._wasVisible = true;
          this.refreshMaterials();
          requestAnimationFrame(this.refreshMaterials);
        }
      } else if (this._wasVisible) {
        this._wasVisible = false;
      }
    }
  });
}

if (typeof AFRAME !== 'undefined' && !AFRAME.components['ar-studio-lighting']) {
  AFRAME.registerComponent('ar-studio-lighting', {
    schema: {
      enabled: { type: 'boolean', default: true },
      includeAmbient: { type: 'boolean', default: true },
      ambientColor: { type: 'string', default: '#ffffff' },
      ambientIntensity: { type: 'number', default: 2.2 },
      dir1Color: { type: 'string', default: '#ffffff' },
      dir1Intensity: { type: 'number', default: 2.5 },
      dir1Position: { type: 'string', default: '2 4 3' },
      dir2Color: { type: 'string', default: '#ffffff' },
      dir2Intensity: { type: 'number', default: 1.2 },
      dir2Position: { type: 'string', default: '-2 -1 -2' },
      rimColor: { type: 'string', default: '#818cf8' },
      rimIntensity: { type: 'number', default: 1.0 },
      rimPosition: { type: 'string', default: '0 3 -3' }
    },

    init: function () {
      const THREE_LIB = (typeof window !== 'undefined' && window.AFRAME && window.AFRAME.THREE)
        ? window.AFRAME.THREE
        : THREE;

      this.lightingGroup = new THREE_LIB.Group();
      this.lightingGroup.name = 'ar_studio_lighting_group';
      this.lightingGroup.visible = this.data.enabled !== false;

      const rigPrefix = this.el?.id || 'studio';

      // 1. Ambient Light
      this.ambientLight = new THREE_LIB.AmbientLight(this.data.ambientColor || '#ffffff', Number(this.data.ambientIntensity ?? 1.4));
      this.ambientLight.name = 'Studio Ambient Light';
      this.ambientLight.userData = { isStudioLight: true, lightId: `${rigPrefix}_ambient` };
      this.lightingGroup.add(this.ambientLight);

      // 2. Key Light (Directional 1)
      this.dir1Light = new THREE_LIB.DirectionalLight(this.data.dir1Color || '#ffffff', Number(this.data.dir1Intensity ?? 2.2));
      this.dir1Light.name = 'Studio Key Light (Dir 1)';
      this.dir1Light.userData = { isStudioLight: true, lightId: `${rigPrefix}_dir1` };
      this.dir1Target = new THREE_LIB.Object3D();
      this.dir1Target.name = 'studio_dir1_target';
      this.dir1Target.position.set(0, 0, 0);
      this.dir1Light.target = this.dir1Target;
      this.lightingGroup.add(this.dir1Light);
      this.lightingGroup.add(this.dir1Target);

      // 3. Fill Light (Directional 2)
      this.dir2Light = new THREE_LIB.DirectionalLight(this.data.dir2Color || '#ffffff', Number(this.data.dir2Intensity ?? 1.2));
      this.dir2Light.name = 'Studio Fill Light (Dir 2)';
      this.dir2Light.userData = { isStudioLight: true, lightId: `${rigPrefix}_dir2` };
      this.dir2Target = new THREE_LIB.Object3D();
      this.dir2Target.name = 'studio_dir2_target';
      this.dir2Target.position.set(0, 0, 0);
      this.dir2Light.target = this.dir2Target;
      this.lightingGroup.add(this.dir2Light);
      this.lightingGroup.add(this.dir2Target);

      // 4. Rim / Specular Backlight (Directional 3 - matches ProductViewer signature edge sheen)
      this.rimLight = new THREE_LIB.DirectionalLight(this.data.rimColor || '#818cf8', Number(this.data.rimIntensity ?? 1.0));
      this.rimLight.name = 'Studio Rim Light';
      this.rimLight.userData = { isStudioLight: true, lightId: `${rigPrefix}_rim` };
      this.rimTarget = new THREE_LIB.Object3D();
      this.rimTarget.name = 'studio_rim_target';
      this.rimTarget.position.set(0, 0, 0);
      this.rimLight.target = this.rimTarget;
      this.lightingGroup.add(this.rimLight);
      this.lightingGroup.add(this.rimTarget);

      if (this.el) {
        if (typeof this.el.setObject3D === 'function') {
          this.el.setObject3D('lightingGroup', this.lightingGroup);
        } else if (this.el.object3D) {
          this.el.object3D.add(this.lightingGroup);
        }
      }

      // Purge any default A-Frame ambient / directional lights so user lighting is 100% pure
      this.removeDefaultLights = () => {
        try {
          if (this.el && this.el.sceneEl && this.el.sceneEl.systems && this.el.sceneEl.systems.light) {
            this.el.sceneEl.systems.light.removeDefaultLights();
            this.el.sceneEl.systems.light.userDefinedLights = true;
          }
          const defLights = document.querySelectorAll('[data-aframe-default-light]');
          defLights.forEach((l) => {
            if (l && l.parentNode) l.parentNode.removeChild(l);
          });
        } catch {}
      };

      this.refreshSceneShaders = () => {
        const sceneEl = this.el?.sceneEl;
        if (!sceneEl) return;
        if (sceneEl.renderer?.renderLists?.dispose) {
          try { sceneEl.renderer.renderLists.dispose(); } catch { /* ignore */ }
        }
        const sObj = sceneEl.object3D;
        if (!sObj) return;
        const hasActiveFog = Boolean(sObj?.fog);
        const envTex = sObj.environment;
        const envIntensity = Number(sObj.environmentIntensity || 1.2);
        sObj.traverse((node) => {
          if (node.isMesh && node.material) {
            const mats = Array.isArray(node.material) ? node.material : [node.material];
            mats.forEach((m) => {
              if (m) {
                m.fog = Boolean(hasActiveFog);
                if (envTex && (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial)) {
                  m.envMap = envTex;
                  m.envMapIntensity = envIntensity;
                }
                m.needsUpdate = true;
              }
            });
          }
        });
      };

      this.removeDefaultLights();
      if (this.el && this.el.sceneEl) {
        this.el.sceneEl.addEventListener('loaded', this.removeDefaultLights);
        this.el.sceneEl.addEventListener('render-target-loaded', this.removeDefaultLights);
      }

      this.updateLights();
      this.refreshSceneShaders();
      requestAnimationFrame(this.refreshSceneShaders);
    },

    update: function (oldData) {
      if (this.removeDefaultLights) this.removeDefaultLights();
      this.updateLights();
      if (oldData && (oldData.enabled !== this.data.enabled || oldData.includeAmbient !== this.data.includeAmbient)) {
        if (this.refreshSceneShaders) {
          this.refreshSceneShaders();
          requestAnimationFrame(this.refreshSceneShaders);
        }
      }
    },

    updateLights: function () {
      if (!this.lightingGroup) return;
      const THREE_LIB = (typeof window !== 'undefined' && window.AFRAME && window.AFRAME.THREE)
        ? window.AFRAME.THREE
        : THREE;

      this.lightingGroup.visible = this.data.enabled !== false;

      // 1. Ambient Light
      if (this.ambientLight) {
        const useAmbient = this.data.includeAmbient !== false;
        this.ambientLight.visible = useAmbient;
        this.ambientLight.color.set(this.data.ambientColor || '#ffffff');
        const ambBase = useAmbient ? Math.max(0, Number(this.data.ambientIntensity ?? 1.4)) : 0;
        this.ambientLight.userData.__baseIntensity = ambBase;
        const ambMult = this.ambientLight.userData.__devIntensityMultiplier !== undefined
          ? Number(this.ambientLight.userData.__devIntensityMultiplier)
          : 1.0;
        this.ambientLight.intensity = ambBase * ambMult;
      }

      const parsePos = (posStr, fallback) => {
        if (!posStr) return fallback;
        if (typeof posStr === 'object' && posStr !== null && typeof posStr.x === 'number') {
          return new THREE_LIB.Vector3(posStr.x, posStr.y, posStr.z);
        }
        if (Array.isArray(posStr) && posStr.length === 3) {
          return new THREE_LIB.Vector3(Number(posStr[0]), Number(posStr[1]), Number(posStr[2]));
        }
        const parts = String(posStr).replace(/,/g, ' ').trim().split(/\s+/).map(Number);
        if (parts.length === 3 && !parts.some(isNaN)) {
          return new THREE_LIB.Vector3(parts[0], parts[1], parts[2]);
        }
        return fallback;
      };

      this.p1 = parsePos(this.data.dir1Position, new THREE_LIB.Vector3(2, 4, 3));
      this.p2 = parsePos(this.data.dir2Position, new THREE_LIB.Vector3(-2, -1, -2));
      this.rimP = parsePos(this.data.rimPosition, new THREE_LIB.Vector3(0, 3, -3));

      const applyDirConfig = (light, target, colorVal, fallbackColor, intensityVal, fallbackIntensity, posVec) => {
        if (!light) return;
        light.color.set(colorVal || fallbackColor);
        const baseInt = Math.max(0, Number(intensityVal ?? fallbackIntensity));
        light.userData.__baseIntensity = baseInt;
        const mult = light.userData.__devIntensityMultiplier !== undefined
          ? Number(light.userData.__devIntensityMultiplier)
          : 1.0;
        light.intensity = baseInt * mult;
        const off = light.userData.__devPosOffset;
        if (off) {
          light.position.set(posVec.x + (off.x || 0), posVec.y + (off.y || 0), posVec.z + (off.z || 0));
        } else {
          light.position.copy(posVec);
        }
        if (target) {
          target.position.set(0, 0, 0);
          target.updateMatrixWorld(true);
        }
        light.updateMatrixWorld(true);
      };

      // 2. Key Light
      applyDirConfig(this.dir1Light, this.dir1Target, this.data.dir1Color, '#ffffff', this.data.dir1Intensity, 2.2, this.p1);
      // 3. Fill Light
      applyDirConfig(this.dir2Light, this.dir2Target, this.data.dir2Color, '#ffffff', this.data.dir2Intensity, 1.2, this.p2);
      // 4. Rim Light
      applyDirConfig(this.rimLight, this.rimTarget, this.data.rimColor, '#818cf8', this.data.rimIntensity, 1.0, this.rimP);
    },

    tick: function () {
      if (!this.lightingGroup || this.data.enabled === false) return;
      const THREE_LIB = (typeof window !== 'undefined' && window.AFRAME && window.AFRAME.THREE)
        ? window.AFRAME.THREE
        : THREE;

      const p1 = this.p1 || new THREE_LIB.Vector3(2, 4, 3);
      const p2 = this.p2 || new THREE_LIB.Vector3(-2, -1, -2);
      const rimP = this.rimP || new THREE_LIB.Vector3(0, 3, -3);

      const parentEl = this.el?.parentElement;
      const isAnchoredToParent = Boolean(parentEl && parentEl.tagName !== 'A-SCENE');

      if (isAnchoredToParent) {
        // Mounted directly inside a local anchor (#target-entity, #preview-anchor, or forced anchor):
        // Keep lights at their authored local positions and targets at local (0, 0, 0) so
        // light directions rotate and translate 1:1 with the parent anchor's world matrix.
        const targetEntityEl = this.el.closest('#target-entity') || this.el.closest('#preview-anchor') || this.el.closest('#force-preview-anchor');
        if (targetEntityEl && targetEntityEl.object3D && targetEntityEl.object3D.visible) {
          targetEntityEl.object3D.matrixWorldNeedsUpdate = true;
          targetEntityEl.object3D.updateMatrixWorld(true);
        }
        if (this.lightingGroup) {
          this.lightingGroup.updateMatrixWorld(true);
        }
        const syncLocalDir = (light, target, posVec) => {
          if (!light || !target) return;
          target.position.set(0, 0, 0);
          const off = light.userData.__devPosOffset;
          if (off) {
            light.position.set(posVec.x + (off.x || 0), posVec.y + (off.y || 0), posVec.z + (off.z || 0));
          } else {
            light.position.copy(posVec);
          }
          const baseInt = light.userData.__baseIntensity ?? light.intensity;
          const mult = light.userData.__devIntensityMultiplier !== undefined
            ? Number(light.userData.__devIntensityMultiplier)
            : 1.0;
          light.intensity = baseInt * mult;
          target.updateMatrixWorld(true);
          light.updateMatrixWorld(true);
        };
        syncLocalDir(this.dir1Light, this.dir1Target, p1);
        syncLocalDir(this.dir2Light, this.dir2Target, p2);
        syncLocalDir(this.rimLight, this.rimTarget, rimP);
        return;
      }

      if (!this.tempTargetPos) this.tempTargetPos = new THREE_LIB.Vector3();

      // Root scene rig (e.g. ARTest.jsx, ARExperience.jsx): track the active 3D model entity in world space
      let targetObj = null;
      const candidates = ['ar-model', 'preview-model', 'ar-model-forced', 'target-entity', 'preview-anchor', 'force-preview-anchor'];
      for (let i = 0; i < candidates.length; i++) {
        const candidateEl = document.getElementById(candidates[i]);
        if (candidateEl && candidateEl.object3D) {
          let isVis = true;
          let cur = candidateEl.object3D;
          while (cur) {
            if (cur.visible === false) {
              isVis = false;
              break;
            }
            cur = cur.parent;
          }
          if (isVis) {
            targetObj = candidateEl.object3D;
            break;
          }
        }
      }

      if (targetObj) {
        targetObj.getWorldPosition(this.tempTargetPos);
      } else {
        this.tempTargetPos.set(0, 0, 0);
      }

      const tX = this.tempTargetPos.x;
      const tY = this.tempTargetPos.y;
      const tZ = this.tempTargetPos.z;

      if (this.dir1Light && this.dir1Target) {
        this.dir1Target.position.set(tX, tY, tZ);
        const off1 = this.dir1Light.userData.__devPosOffset;
        this.dir1Light.position.set(tX + p1.x + (off1?.x || 0), tY + p1.y + (off1?.y || 0), tZ + p1.z + (off1?.z || 0));
        this.dir1Target.updateMatrixWorld(true);
        this.dir1Light.updateMatrixWorld(true);
      }

      if (this.dir2Light && this.dir2Target) {
        this.dir2Target.position.set(tX, tY, tZ);
        const off2 = this.dir2Light.userData.__devPosOffset;
        this.dir2Light.position.set(tX + p2.x + (off2?.x || 0), tY + p2.y + (off2?.y || 0), tZ + p2.z + (off2?.z || 0));
        this.dir2Target.updateMatrixWorld(true);
        this.dir2Light.updateMatrixWorld(true);
      }

      if (this.rimLight && this.rimTarget) {
        this.rimTarget.position.set(tX, tY, tZ);
        const offRim = this.rimLight.userData.__devPosOffset;
        this.rimLight.position.set(tX + rimP.x + (offRim?.x || 0), tY + rimP.y + (offRim?.y || 0), tZ + rimP.z + (offRim?.z || 0));
        this.rimTarget.updateMatrixWorld(true);
        this.rimLight.updateMatrixWorld(true);
      }
    },

    remove: function () {
      const sceneEl = this.el?.sceneEl;
      if (this.lightingGroup && this.el) {
        if (typeof this.el.removeObject3D === 'function') {
          this.el.removeObject3D('lightingGroup');
        } else if (this.el.object3D) {
          this.el.object3D.remove(this.lightingGroup);
        }
        if (this.ambientLight && typeof this.ambientLight.dispose === 'function') this.ambientLight.dispose();
        if (this.dir1Light && typeof this.dir1Light.dispose === 'function') this.dir1Light.dispose();
        if (this.dir2Light && typeof this.dir2Light.dispose === 'function') this.dir2Light.dispose();
        if (this.rimLight && typeof this.rimLight.dispose === 'function') this.rimLight.dispose();
      }
      if (sceneEl && this.removeDefaultLights) {
        sceneEl.removeEventListener('loaded', this.removeDefaultLights);
        sceneEl.removeEventListener('render-target-loaded', this.removeDefaultLights);
      }
      if (sceneEl?.object3D) {
        requestAnimationFrame(() => {
          if (sceneEl.renderer?.renderLists?.dispose) {
            try { sceneEl.renderer.renderLists.dispose(); } catch { /* ignore */ }
          }
          sceneEl.object3D.traverse((node) => {
            if (node.isMesh && node.material) {
              const mats = Array.isArray(node.material) ? node.material : [node.material];
              mats.forEach((m) => {
                if (m) m.needsUpdate = true;
              });
            }
          });
        });
      }
    }
  });
}

// =========================================================================
// AR ADDITIONAL 3D GEOMETRIES RIG
// Renders user-defined primitive 3D geometries (Cube, Sphere, Cylinder, Cone,
// Torus, Torus Knot, Capsule, Plane, Ring, Polyhedra) locked into the AR/3D scene.
// Works seamlessly in ARTest, marker-scanned WebAR, and 3D preview.
// =========================================================================
if (typeof AFRAME !== 'undefined' && !AFRAME.components['ar-additional-geometries']) {
  AFRAME.registerComponent('ar-additional-geometries', {
    schema: {
      geometries: { type: 'string', default: '[]' }
    },

    init: function () {
      const THREE_LIB = (typeof window !== 'undefined' && window.AFRAME && window.AFRAME.THREE)
        ? window.AFRAME.THREE
        : THREE;

      this.rootGroup = new THREE_LIB.Group();
      this.rootGroup.name = 'ar_additional_geometries_group';
      this.el.setObject3D('additionalGeometriesRoot', this.rootGroup);

      this.onTargetFound = () => {
        if (this.rootGroup && this.el && this.el.object3D) {
          this.el.object3D.visible = true;
          this.rootGroup.visible = true;
          this.rootGroup.children.forEach((mesh) => {
            mesh.visible = mesh.userData?.visible !== false;
          });
          this.rootGroup.updateMatrixWorld(true);
        }
      };

      const sceneEl = this.el.sceneEl;
      if (sceneEl) {
        sceneEl.addEventListener('targetFound', this.onTargetFound);
      }
      if (this.el.parentEl) {
        this.el.parentEl.addEventListener('targetFound', this.onTargetFound);
      }
      const targetEl = document.getElementById('target-entity');
      if (targetEl && targetEl !== this.el.parentEl) {
        targetEl.addEventListener('targetFound', this.onTargetFound);
      }

      this.rebuildGeometries();
    },

    rebuildGeometries: function () {
      const THREE_LIB = (typeof window !== 'undefined' && window.AFRAME && window.AFRAME.THREE)
        ? window.AFRAME.THREE
        : THREE;

      if (!this.rootGroup) return;

      let items = [];
      try {
        let raw = this.data?.geometries || this.data;
        if (typeof raw === 'string') {
          if (raw.startsWith('geometries:')) {
            raw = raw.replace(/^geometries:\s*/, '');
          }
          raw = raw.trim();
          if (raw.endsWith(';')) raw = raw.slice(0, -1).trim();
          if (raw.startsWith('%5B') || raw.startsWith('%7B') || raw.includes('%22') || raw.includes('%7D')) {
            try { raw = decodeURIComponent(raw); } catch {}
          }
          items = JSON.parse(raw);
        } else if (Array.isArray(raw)) {
          items = raw;
        }
      } catch (err) {
        console.warn('[ar-additional-geometries] Failed to parse geometries JSON:', err);
        return; // Guard: Never destroy scene meshes if JSON attribute parsing encounters a temporary glitch
      }

      if (!Array.isArray(items)) items = [];

      const newItemsMap = new Map();
      items.forEach((item) => {
        if (item && item.id) newItemsMap.set(item.id, item);
      });

      // Remove meshes that are no longer in items, and clean up any duplicate meshes sharing the same geometryId
      const seenIds = new Set();
      const toRemove = [];
      for (let i = 0; i < this.rootGroup.children.length; i++) {
        const child = this.rootGroup.children[i];
        const id = child.userData?.geometryId;
        if (!id || !newItemsMap.has(id) || seenIds.has(id)) {
          toRemove.push(child);
        } else {
          seenIds.add(id);
        }
      }

      const serializeGeomOnlyParams = (rawParams) => {
        if (!rawParams || typeof rawParams !== 'object') return '{}';
        const {
          bevelColor: _bc,
          bevelMetalness: _bm,
          bevelRoughness: _br,
          pattern: _pat,
          patternScale: _ps,
          patternColor: _pc,
          patternSecondaryColor: _psc,
          patternOpacity: _po,
          ...geomOnly
        } = rawParams;
        return JSON.stringify(geomOnly);
      };

      const disposeMaterialSafely = (mat) => {
        if (!mat) return;
        const list = Array.isArray(mat) ? mat : [mat];
        list.forEach((m) => {
          if (!m) return;
          if (m.map && !m.map.isVideoTexture && !m.map.userData?.__isCachedPatternTexture) m.map.dispose();
          if (m.bumpMap && !m.bumpMap.userData?.__isCachedPatternTexture) m.bumpMap.dispose();
          if (m.normalMap) m.normalMap.dispose();
          if (m.displacementMap) m.displacementMap.dispose();
          if (m.emissiveMap) m.emissiveMap.dispose();
          m.dispose();
        });
      };

      let didMutateSceneObjects = toRemove.length > 0;
      toRemove.forEach((child) => {
        this.rootGroup.remove(child);
        if (child.geometry) child.geometry.dispose();
        if (child.material) {
          disposeMaterialSafely(child.material);
        }
      });

      items.forEach((item) => {
        if (!item) return;
        const existingMesh = this.rootGroup.children.find(
          (c) => c.userData?.geometryId === item.id
        );

        if (existingMesh) {
          // Check if geometry type, dimensions, or local origin pivot changed (ignore material-only params for fast 60fps updates)
          const oldParamsJson = existingMesh.userData?._paramsCache;
          const newParamsJson = serializeGeomOnlyParams(item.params);
          const typeChanged = existingMesh.userData?.type !== item.type;
          const prevOrigin = Array.isArray(existingMesh.userData?.__appliedOriginOffset)
            ? existingMesh.userData.__appliedOriginOffset
            : [0, 0, 0];
          const nextOriginRaw = Array.isArray(item.originOffset) ? item.originOffset : [0, 0, 0];
          const nextOrigin = [
            Number(nextOriginRaw[0]) || 0,
            Number(nextOriginRaw[1]) || 0,
            Number(nextOriginRaw[2]) || 0
          ];

          if (typeChanged || oldParamsJson !== newParamsJson) {
            if (existingMesh.geometry) existingMesh.geometry.dispose();
            const svgContent = item.svg || item.params?.svg || item.svgPath || item.params?.svgPath || item.svgCode || item.params?.svgCode;
            const customTopo = item.customTopology || item.params?.customTopology || item.customMesh || item.params?.customMesh;
            const mergedParams = {
              ...(item.params || {}),
              ...(customTopo ? { customTopology: customTopo } : {}),
              ...(svgContent ? { svg: svgContent, svgPath: svgContent, svgCode: svgContent } : {}),
              ...(item.points ? { points: item.points } : {}),
              ...(item.depth !== undefined ? { depth: item.depth } : {}),
              preserveOrigin: item.preserveOrigin || item.params?.preserveOrigin || item.keepOrigin || item.params?.keepOrigin
            };
            const rebuiltGeom = createPrimitiveThreeGeometry(item.type, mergedParams, THREE_LIB);
            if (rebuiltGeom && (Math.abs(nextOrigin[0]) > 1e-6 || Math.abs(nextOrigin[1]) > 1e-6 || Math.abs(nextOrigin[2]) > 1e-6)) {
              rebuiltGeom.translate(-nextOrigin[0], -nextOrigin[1], -nextOrigin[2]);
              rebuiltGeom.computeBoundingBox();
              rebuiltGeom.computeBoundingSphere();
            }
            existingMesh.geometry = rebuiltGeom;
          } else if (
            existingMesh.geometry &&
            (Math.abs(prevOrigin[0] - nextOrigin[0]) > 1e-6 ||
              Math.abs(prevOrigin[1] - nextOrigin[1]) > 1e-6 ||
              Math.abs(prevOrigin[2] - nextOrigin[2]) > 1e-6)
          ) {
            existingMesh.geometry.translate(
              prevOrigin[0] - nextOrigin[0],
              prevOrigin[1] - nextOrigin[1],
              prevOrigin[2] - nextOrigin[2]
            );
            existingMesh.geometry.computeBoundingBox();
            existingMesh.geometry.computeBoundingSphere();
          }

          // Check if material appearance, procedural pattern, dual-tone bevel, or texture changed
          const textureUrlChanged = existingMesh.userData?.textureUrl !== item.textureUrl;
          const normalMapChanged = existingMesh.userData?.normalMap !== item.normalMap;
          const displacementMapChanged = existingMesh.userData?.displacementMap !== item.displacementMap;
          const emissiveMapChanged = existingMesh.userData?.emissiveMap !== item.emissiveMap;
          const mapsChanged = textureUrlChanged || normalMapChanged || displacementMapChanged || emissiveMapChanged;

          const prevPattern = existingMesh.userData?.pattern || existingMesh.userData?.params?.pattern || 'none';
          const nextPattern = item.pattern || item.params?.pattern || 'none';
          const patternChanged = (
            prevPattern !== nextPattern ||
            (existingMesh.userData?.patternScale ?? existingMesh.userData?.params?.patternScale) !== (item.patternScale ?? item.params?.patternScale) ||
            (existingMesh.userData?.patternColor ?? existingMesh.userData?.params?.patternColor) !== (item.patternColor ?? item.params?.patternColor) ||
            (existingMesh.userData?.patternSecondaryColor ?? existingMesh.userData?.params?.patternSecondaryColor) !== (item.patternSecondaryColor ?? item.params?.patternSecondaryColor) ||
            (existingMesh.userData?.patternOpacity ?? existingMesh.userData?.params?.patternOpacity) !== (item.patternOpacity ?? item.params?.patternOpacity)
          );

          const prevHasBevelMat = Array.isArray(existingMesh.material) && existingMesh.material.length >= 2;
          const nextHasBevelMat = hasDualToneBevelMaterial(item);
          const bevelModeChanged = prevHasBevelMat !== nextHasBevelMat;

          const prevBevelProps = prevHasBevelMat ? resolveBevelMaterialProps(existingMesh.userData || {}) : null;
          const nextBevelProps = nextHasBevelMat ? resolveBevelMaterialProps(item) : null;
          const bevelPropsChanged = nextHasBevelMat && prevHasBevelMat && (
            prevBevelProps.color !== nextBevelProps.color ||
            prevBevelProps.metalness !== nextBevelProps.metalness ||
            prevBevelProps.roughness !== nextBevelProps.roughness
          );

          const textureTransformChanged = (
            existingMesh.userData?.textureRepeatX !== item.textureRepeatX ||
            existingMesh.userData?.textureRepeatY !== item.textureRepeatY ||
            existingMesh.userData?.textureOffsetX !== item.textureOffsetX ||
            existingMesh.userData?.textureOffsetY !== item.textureOffsetY ||
            existingMesh.userData?.textureRotation !== item.textureRotation ||
            existingMesh.userData?.textureFlipX !== item.textureFlipX ||
            existingMesh.userData?.textureFlipY !== item.textureFlipY
          );
          const matSurfaceChanged = (
            existingMesh.userData?.color !== item.color ||
            existingMesh.userData?.roughness !== item.roughness ||
            existingMesh.userData?.metalness !== item.metalness ||
            existingMesh.userData?.emissive !== item.emissive ||
            existingMesh.userData?.emissiveIntensity !== item.emissiveIntensity ||
            existingMesh.userData?.envMapIntensity !== item.envMapIntensity ||
            existingMesh.userData?.wireframe !== item.wireframe ||
            existingMesh.userData?.flatShading !== item.flatShading ||
            existingMesh.userData?.opacity !== item.opacity ||
            existingMesh.userData?.transparent !== item.transparent ||
            existingMesh.userData?.transmission !== item.transmission ||
            existingMesh.userData?.ior !== item.ior ||
            existingMesh.userData?.thickness !== item.thickness ||
            existingMesh.userData?.clearcoat !== item.clearcoat ||
            existingMesh.userData?.clearcoatRoughness !== item.clearcoatRoughness ||
            existingMesh.userData?.sheen !== item.sheen ||
            existingMesh.userData?.sheenRoughness !== item.sheenRoughness ||
            existingMesh.userData?.sheenColor !== item.sheenColor ||
            existingMesh.userData?.normalScale !== item.normalScale ||
            existingMesh.userData?.displacementScale !== item.displacementScale ||
            existingMesh.userData?.displacementBias !== item.displacementBias
          );

          const needsPhysicalUpgrade = (
            (Number(item.transmission || 0) > 0 || Number(item.clearcoat || 0) > 0 || Number(item.sheen || 0) > 0) &&
            existingMesh.material &&
            !(Array.isArray(existingMesh.material) ? existingMesh.material[0]?.isMeshPhysicalMaterial : existingMesh.material.isMeshPhysicalMaterial)
          );

          if (mapsChanged || patternChanged || bevelModeChanged || needsPhysicalUpgrade || (matSurfaceChanged && !existingMesh.material)) {
            disposeMaterialSafely(existingMesh.material);
            existingMesh.material = createPrimitiveMaterial(item, THREE_LIB);
            didMutateSceneObjects = true;
          } else if (existingMesh.material) {
            const isDualMat = Array.isArray(existingMesh.material) && existingMesh.material.length >= 2;
            const mats = Array.isArray(existingMesh.material) ? existingMesh.material : [existingMesh.material];

            if (matSurfaceChanged || bevelPropsChanged) {
              mats.forEach((m, matIdx) => {
                if (!m) return;
                const isSideBevelSlot = isDualMat && matIdx === 1;

                if (isSideBevelSlot && nextBevelProps) {
                  // Preserve dedicated Dual-Tone Bevel Material color/metalness/roughness on slot 1
                  if (m.color) m.color.set(nextBevelProps.color);
                  m.metalness = nextBevelProps.metalness;
                  m.roughness = nextBevelProps.roughness;
                  if (item.emissive && m.emissive) m.emissive.set(item.emissive);
                  if (item.emissiveIntensity !== undefined) m.emissiveIntensity = Number(item.emissiveIntensity);
                } else {
                  if (m.userData?.__hasMappedVideo && m.userData?.__preVideoState) {
                    if (item.color) {
                      const tmpColor = new THREE_LIB.Color(item.color);
                      m.userData.__preVideoState.colorHex = tmpColor.getHex();
                    }
                    if (item.emissive !== undefined) {
                      const tmpEmissive = new THREE_LIB.Color(item.emissive || '#000000');
                      m.userData.__preVideoState.emissiveHex = tmpEmissive.getHex();
                    }
                    if (item.emissiveIntensity !== undefined) {
                      m.userData.__preVideoState.emissiveIntensity = Number(item.emissiveIntensity);
                    }
                  } else {
                    if (item.color && m.color) m.color.set(item.color);
                    if (item.emissive && m.emissive) m.emissive.set(item.emissive);
                    if (item.emissiveIntensity !== undefined) m.emissiveIntensity = Number(item.emissiveIntensity);
                  }
                  if (item.roughness !== undefined) m.roughness = Number(item.roughness);
                  if (item.metalness !== undefined) m.metalness = Number(item.metalness);
                }

                if (item.envMapIntensity !== undefined && Number(item.envMapIntensity) >= 0) {
                  m.envMapIntensity = Number(item.envMapIntensity);
                }
                if (item.wireframe !== undefined) m.wireframe = Boolean(item.wireframe);
                if (item.flatShading !== undefined) m.flatShading = Boolean(item.flatShading);
                if (item.opacity !== undefined) {
                  m.opacity = Number(item.opacity);
                  m.transparent = Boolean(item.transparent) || m.opacity < 1.0 || Number(item.transmission || 0) > 0;
                }
                if (item.transmission !== undefined && m.transmission !== undefined) {
                  m.transmission = Number(item.transmission);
                }
                if (item.ior !== undefined && m.ior !== undefined) {
                  m.ior = Number(item.ior);
                }
                if (item.thickness !== undefined && m.thickness !== undefined) {
                  m.thickness = Number(item.thickness);
                }
                if (item.clearcoat !== undefined && m.clearcoat !== undefined) {
                  m.clearcoat = Number(item.clearcoat);
                }
                if (item.clearcoatRoughness !== undefined && m.clearcoatRoughness !== undefined) {
                  m.clearcoatRoughness = Number(item.clearcoatRoughness);
                }
                if (item.sheen !== undefined && m.sheen !== undefined) {
                  m.sheen = Number(item.sheen);
                }
                if (item.sheenRoughness !== undefined && m.sheenRoughness !== undefined) {
                  m.sheenRoughness = Number(item.sheenRoughness);
                }
                if (item.sheenColor && m.sheenColor) {
                  m.sheenColor.set(item.sheenColor);
                }
                if (!isSideBevelSlot) {
                  if (item.normalScale !== undefined && m.normalScale) {
                    m.normalScale.set(Number(item.normalScale), Number(item.normalScale));
                  }
                  if (item.displacementScale !== undefined && m.displacementScale !== undefined) {
                    m.displacementScale = Number(item.displacementScale);
                  }
                  if (item.displacementBias !== undefined && m.displacementBias !== undefined) {
                    m.displacementBias = Number(item.displacementBias);
                  }
                }
                m.transparent = Boolean(item.transparent) || Number(m.opacity ?? 1.0) < 1.0 || Number(m.transmission ?? 0) > 0;
                m.needsUpdate = true;
              });
            }
            if (textureTransformChanged) {
              mats.forEach((m) => {
                if (m.map && !m.map.isVideoTexture) {
                  const tex = m.map;
                  const repX = item.textureRepeatX !== undefined && item.textureRepeatX !== null ? Number(item.textureRepeatX) : 1.0;
                  const repY = item.textureRepeatY !== undefined && item.textureRepeatY !== null ? Number(item.textureRepeatY) : 1.0;
                  const flipX = Boolean(item.textureFlipX);
                  const flipY = Boolean(item.textureFlipY);
                  const offX = item.textureOffsetX !== undefined && item.textureOffsetX !== null ? Number(item.textureOffsetX) : 0.0;
                  const offY = item.textureOffsetY !== undefined && item.textureOffsetY !== null ? Number(item.textureOffsetY) : 0.0;
                  const rotDeg = item.textureRotation !== undefined && item.textureRotation !== null ? Number(item.textureRotation) : 0.0;

                  if (tex.repeat) tex.repeat.set(flipX ? -repX : repX, flipY ? -repY : repY);
                  if (tex.offset) tex.offset.set(offX, offY);
                  tex.rotation = (rotDeg * Math.PI) / 180;
                  tex.needsUpdate = true;
                  m.needsUpdate = true;
                }
              });
            }
          }

          // Update position/rotation/scale only if NOT currently being dragged by user via gizmo
          const isBeingManipulated = Boolean(
            window.__isGizmoDragging &&
            (window.__activeGizmoTarget === existingMesh || window.__activeGizmoTarget?.userData?.geometryId === item.id)
          );
          if (!isBeingManipulated) {
            existingMesh.position.set(
              Number(item.posX ?? 0),
              Number(item.posY ?? 0),
              Number(item.posZ ?? 0)
            );
            existingMesh.rotation.set(
              ((Number(item.rotX ?? 0)) * Math.PI) / 180,
              ((Number(item.rotY ?? 0)) * Math.PI) / 180,
              ((Number(item.rotZ ?? 0)) * Math.PI) / 180
            );
            const scale = Number(item.scale ?? 1);
            existingMesh.scale.set(
              Number(item.scaleX ?? scale),
              Number(item.scaleY ?? scale),
              Number(item.scaleZ ?? scale)
            );
          }

          existingMesh.visible = item.visible !== false;
          existingMesh.userData = {
            ...(item || {}),
            originOffset: nextOrigin,
            __appliedOriginOffset: nextOrigin,
            animateFromOrigin: item.animateFromOrigin !== false,
            _paramsCache: newParamsJson,
            isAdditionalGeometry: true,
            geometryId: item.id
          };
        } else {
          // Newly added mesh
          const mesh = createPrimitiveMesh(item, THREE_LIB);
          if (mesh) {
            const initOriginRaw = Array.isArray(item.originOffset) ? item.originOffset : [0, 0, 0];
            const initOrigin = [
              Number(initOriginRaw[0]) || 0,
              Number(initOriginRaw[1]) || 0,
              Number(initOriginRaw[2]) || 0
            ];
            mesh.visible = item.visible !== false;
            mesh.userData = {
              ...(item || {}),
              originOffset: initOrigin,
              __appliedOriginOffset: initOrigin,
              animateFromOrigin: item.animateFromOrigin !== false,
              _paramsCache: serializeGeomOnlyParams(item.params),
              isAdditionalGeometry: true,
              geometryId: item.id
            };
            this.rootGroup.add(mesh);
            didMutateSceneObjects = true;
          }
        }
      });

      this.rootGroup.updateMatrixWorld(true);
      if (didMutateSceneObjects && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('starwear-scene-objects-updated'));
      }
    },

    update: function (oldData) {
      if (!oldData || oldData.geometries !== this.data.geometries) {
        this.rebuildGeometries();
      }
    },

    tick: function (time, timeDelta) {
      if (!this.rootGroup || !this.rootGroup.visible) return;
      const deltaSec = (timeDelta || 16) / 1000;

      const activeMgr = this.el?.sceneEl?.querySelector?.('[ar-animation-system]')?.components?.['ar-animation-system']?.manager;
      for (let i = 0; i < this.rootGroup.children.length; i++) {
        const mesh = this.rootGroup.children[i];
        const gKey = mesh?.userData?.geometryId ? `geometry:${mesh.userData.geometryId}` : null;
        if (gKey && activeMgr?.targets?.get(gKey)?.clips?.some((c) => c.enabled)) continue;
        if (mesh && mesh.userData && Number(mesh.userData.rotationSpeed)) {
          mesh.rotation.y += Number(mesh.userData.rotationSpeed) * deltaSec;
        }
      }
    },

    remove: function () {
      if (this.rootGroup) {
        while (this.rootGroup.children.length > 0) {
          const child = this.rootGroup.children[0];
          this.rootGroup.remove(child);
          if (child.geometry) child.geometry.dispose();
          if (child.material) {
            if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
            else child.material.dispose();
          }
        }
        if (this.el) {
          if (typeof this.el.removeObject3D === 'function') {
            this.el.removeObject3D('additionalGeometriesRoot');
          } else if (this.el.object3D) {
            this.el.object3D.remove(this.rootGroup);
          }
        }
      }
      const sceneEl = this.el && this.el.sceneEl;
      if (sceneEl && this.onTargetFound) {
        sceneEl.removeEventListener('targetFound', this.onTargetFound);
      }
    }
  });
}

// =========================================================================
// 10.5. AR-CUSTOM-MODELS RIG
// Renders user-added external 3D models (.glb/.gltf from local file, web URL, or presets)
// locked into the AR/3D scene with transform gizmo and matrix sync.
// =========================================================================
if (typeof AFRAME !== 'undefined' && !AFRAME.components['ar-custom-models']) {
  AFRAME.registerComponent('ar-custom-models', {
    schema: {
      models: { type: 'string', default: '[]' }
    },

    init: function () {
      const THREE_LIB = (typeof window !== 'undefined' && window.AFRAME && window.AFRAME.THREE)
        ? window.AFRAME.THREE
        : THREE;

      this.rootGroup = new THREE_LIB.Group();
      this.rootGroup.name = 'ar_custom_models_group';
      this.el.setObject3D('customModelsRoot', this.rootGroup);

      this.gltfLoader = new GLTFLoader();
      this.loadedModels = new Map();
      this.loadingModelIds = new Map(); // modelId -> { url, token } to prevent async duplicate loads
      this.latestItemsMap = new Map();  // modelId -> latest item config
      this._loadTokenSeq = 0;
      this._isRemoved = false;

      this.onTargetFound = () => {
        if (this.rootGroup && this.el && this.el.object3D) {
          this.el.object3D.visible = true;
          this.rootGroup.visible = true;
          this.rootGroup.children.forEach((wrapper) => {
            wrapper.visible = wrapper.userData?.visible !== false;
          });
          this.rootGroup.updateMatrixWorld(true);
        }
      };

      const sceneEl = this.el.sceneEl;
      if (sceneEl) {
        sceneEl.addEventListener('targetFound', this.onTargetFound);
      }
      // Note: A-Frame automatically invokes update() immediately after init(), which calls rebuildModels().
    },

    rebuildModels: function () {
      if (!this.rootGroup) return;

      const THREE_LIB = (typeof window !== 'undefined' && window.AFRAME && window.AFRAME.THREE)
        ? window.AFRAME.THREE
        : THREE;

      let items = [];
      try {
        let raw = this.data.models;
        if (typeof raw === 'string') {
          if (raw.startsWith('%5B') || raw.startsWith('%7B') || raw.includes('%22')) {
            raw = decodeURIComponent(raw);
          }
          items = JSON.parse(raw);
        } else if (Array.isArray(raw)) {
          items = raw;
        }
      } catch (err) {
        console.warn('[ar-custom-models] Failed to parse models JSON:', err);
        items = [];
      }

      if (!Array.isArray(items)) items = [];

      const currentChildren = [...this.rootGroup.children];
      const newItemsMap = new Map();
      items.forEach((item) => {
        if (item && item.id) newItemsMap.set(item.id, item);
      });
      this.latestItemsMap = newItemsMap;

      // Cancel in-flight load entries for deleted models
      if (this.loadingModelIds) {
        Array.from(this.loadingModelIds.keys()).forEach((id) => {
          if (!newItemsMap.has(id)) {
            this.loadingModelIds.delete(id);
          }
        });
      }

      // Remove deleted models AND deduplicate any accidental duplicate wrappers sharing the same modelId
      const seenModelIds = new Set();
      currentChildren.forEach((child) => {
        const id = child.userData?.modelId;
        if (!id || !newItemsMap.has(id) || seenModelIds.has(id)) {
          this.rootGroup.remove(child);
          if (!newItemsMap.has(id)) {
            this.loadedModels.delete(id);
          }
          child.traverse((node) => {
            if (node.geometry) node.geometry.dispose();
            if (node.material) {
              if (Array.isArray(node.material)) node.material.forEach((m) => m.dispose());
              else node.material.dispose();
            }
          });
        } else {
          seenModelIds.add(id);
        }
      });

      items.forEach((item) => {
        if (!item || !item.url) return;
        const existingWrapper = this.rootGroup.children.find(
          (c) => c.userData?.modelId === item.id
        );

        if (existingWrapper) {
          const isBeingManipulated = Boolean(window.__isGizmoDragging && window.__activeGizmoTarget === existingWrapper);
          const nextOriginRaw = Array.isArray(item.originOffset) ? item.originOffset : [0, 0, 0];
          const nextOrigin = [
            Number(nextOriginRaw[0]) || 0,
            Number(nextOriginRaw[1]) || 0,
            Number(nextOriginRaw[2]) || 0
          ];
          const prevOrigin = Array.isArray(existingWrapper.userData?.__appliedOriginOffset)
            ? existingWrapper.userData.__appliedOriginOffset
            : [0, 0, 0];
          if (
            Math.abs(prevOrigin[0] - nextOrigin[0]) > 1e-6 ||
            Math.abs(prevOrigin[1] - nextOrigin[1]) > 1e-6 ||
            Math.abs(prevOrigin[2] - nextOrigin[2]) > 1e-6
          ) {
            const innerScene = existingWrapper.children?.[0];
            if (innerScene) {
              const baseC = innerScene.userData?.__baseCenterOffset || [0, 0, 0];
              innerScene.position.set(
                -Number(baseC[0] || 0) - nextOrigin[0],
                -Number(baseC[1] || 0) - nextOrigin[1],
                -Number(baseC[2] || 0) - nextOrigin[2]
              );
            }
          }
          if (!isBeingManipulated) {
            existingWrapper.position.set(
              Number(item.posX ?? 0),
              Number(item.posY ?? 0),
              Number(item.posZ ?? 0)
            );
            existingWrapper.rotation.set(
              ((Number(item.rotX ?? 0)) * Math.PI) / 180,
              ((Number(item.rotY ?? 0)) * Math.PI) / 180,
              ((Number(item.rotZ ?? 0)) * Math.PI) / 180
            );
            const scale = Number(item.scale ?? 1);
            existingWrapper.scale.set(
              Number(item.scaleX ?? scale),
              Number(item.scaleY ?? scale),
              Number(item.scaleZ ?? scale)
            );
          }
          existingWrapper.visible = item.visible !== false;
          existingWrapper.userData = {
            ...(item || {}),
            originOffset: nextOrigin,
            __appliedOriginOffset: nextOrigin,
            animateFromOrigin: item.animateFromOrigin !== false,
            isCustomModel: true,
            modelId: item.id
          };
        } else {
          // Skip starting a duplicate async load if this modelId + url is already in-flight!
          const inFlight = this.loadingModelIds?.get(item.id);
          if (inFlight && inFlight.url === item.url) {
            return;
          }
          const loadToken = ++this._loadTokenSeq;
          if (!this.loadingModelIds) this.loadingModelIds = new Map();
          this.loadingModelIds.set(item.id, { url: item.url, token: loadToken });

          const disposeDetached = (obj) => {
            obj?.traverse?.((node) => {
              if (node.geometry) node.geometry.dispose();
              if (node.material) {
                if (Array.isArray(node.material)) node.material.forEach((m) => m.dispose());
                else node.material.dispose();
              }
            });
          };

          // Load new GLTF/GLB
          this.gltfLoader.load(
            item.url,
            (gltf) => {
              const currentInFlight = this.loadingModelIds?.get(item.id);
              if (currentInFlight && currentInFlight.token === loadToken) {
                this.loadingModelIds.delete(item.id);
              }

              const modelScene = gltf.scene || gltf.scenes[0];
              if (!modelScene) return;

              // Guard against unmounted component, stale load token, deleted model, or already-mounted wrapper
              if (
                this._isRemoved ||
                !this.rootGroup ||
                !this.latestItemsMap?.has(item.id) ||
                (currentInFlight && currentInFlight.token !== loadToken) ||
                this.rootGroup.children.some((c) => c.userData?.modelId === item.id)
              ) {
                disposeDetached(modelScene);
                return;
              }

              const latestItem = this.latestItemsMap.get(item.id) || item;
              const embeddedAnimations = Array.isArray(gltf.animations) ? gltf.animations : [];
              modelScene.animations = embeddedAnimations;

              const wrapper = new THREE_LIB.Group();
              wrapper.name = `custom_model_${latestItem.name || latestItem.id}`;
              wrapper.animations = embeddedAnimations;
              wrapper.userData = {
                ...(latestItem || {}),
                isCustomModel: true,
                modelId: latestItem.id,
                animations: embeddedAnimations
              };

              // Auto-center geometry inside wrapper and apply custom Point of Origin offset
              const initOriginRaw = Array.isArray(latestItem.originOffset) ? latestItem.originOffset : [0, 0, 0];
              const initOrigin = [
                Number(initOriginRaw[0]) || 0,
                Number(initOriginRaw[1]) || 0,
                Number(initOriginRaw[2]) || 0
              ];
              const box = new THREE_LIB.Box3().setFromObject(modelScene);
              const center = new THREE_LIB.Vector3();
              if (!box.isEmpty()) {
                box.getCenter(center);
                modelScene.position.set(
                  modelScene.position.x - center.x - initOrigin[0],
                  modelScene.position.y - center.y - initOrigin[1],
                  modelScene.position.z - center.z - initOrigin[2]
                );
              } else if (Math.abs(initOrigin[0]) > 1e-6 || Math.abs(initOrigin[1]) > 1e-6 || Math.abs(initOrigin[2]) > 1e-6) {
                modelScene.position.set(
                  modelScene.position.x - initOrigin[0],
                  modelScene.position.y - initOrigin[1],
                  modelScene.position.z - initOrigin[2]
                );
              }
              modelScene.userData.__baseCenterOffset = [center.x, center.y, center.z];
              wrapper.userData.originOffset = initOrigin;
              wrapper.userData.__appliedOriginOffset = initOrigin;
              wrapper.userData.animateFromOrigin = latestItem.animateFromOrigin !== false;

              modelScene.traverse((node) => {
                if (node.isMesh) {
                  node.castShadow = true;
                  node.receiveShadow = true;
                  node.userData.modelId = latestItem.id;
                  node.userData.isCustomModel = true;
                }
              });

              wrapper.add(modelScene);

              wrapper.position.set(
                Number(latestItem.posX ?? 0),
                Number(latestItem.posY ?? 0),
                Number(latestItem.posZ ?? 0)
              );
              wrapper.rotation.set(
                ((Number(latestItem.rotX ?? 0)) * Math.PI) / 180,
                ((Number(latestItem.rotY ?? 0)) * Math.PI) / 180,
                ((Number(latestItem.rotZ ?? 0)) * Math.PI) / 180
              );
              const scale = Number(latestItem.scale ?? 1);
              wrapper.scale.set(
                Number(latestItem.scaleX ?? scale),
                Number(latestItem.scaleY ?? scale),
                Number(latestItem.scaleZ ?? scale)
              );
              wrapper.visible = latestItem.visible !== false;

              this.rootGroup.add(wrapper);
              this.loadedModels.set(latestItem.id, wrapper);
              this.rootGroup.updateMatrixWorld(true);

              // Notify listeners that this custom model has loaded and mounted
              this.el.emit('custom-model-loaded', { modelId: latestItem.id, wrapper, animations: embeddedAnimations });
              if (this.el.sceneEl) {
                this.el.sceneEl.emit('custom-model-loaded', { modelId: latestItem.id, wrapper, animations: embeddedAnimations });
              }
              if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('starwear-custom-model-loaded', { detail: { modelId: latestItem.id, wrapper, animations: embeddedAnimations } }));
              }
            },
            undefined,
            (err) => {
              const currentInFlight = this.loadingModelIds?.get(item.id);
              if (currentInFlight && currentInFlight.token === loadToken) {
                this.loadingModelIds.delete(item.id);
              }
              console.warn(`[ar-custom-models] Could not load model: ${item.url}`, err);
            }
          );
        }
      });

      this.rootGroup.updateMatrixWorld(true);
    },

    update: function (oldData) {
      if (!oldData || oldData.models !== this.data.models) {
        if (typeof window !== 'undefined' && window.__isGizmoDragging && window.__activeGizmoTarget?.userData?.isCustomModel) {
          return;
        }
        this.rebuildModels();
      }
    },

    tick: function (time, timeDelta) {
      if (!this.rootGroup || !this.rootGroup.visible) return;
      const deltaSec = (timeDelta || 16) / 1000;

      const activeMgr = this.el?.sceneEl?.querySelector?.('[ar-animation-system]')?.components?.['ar-animation-system']?.manager;
      for (let i = 0; i < this.rootGroup.children.length; i++) {
        const wrapper = this.rootGroup.children[i];
        if (!wrapper || !wrapper.userData) continue;
        const mKey = wrapper.userData.modelId ? `customModel:${wrapper.userData.modelId}` : null;
        if (mKey && activeMgr?.targets?.get(mKey)?.clips?.some((c) => c.enabled)) continue;
        if (wrapper.userData.autoRotate && Number(wrapper.userData.rotationSpeed)) {
          if (typeof window !== 'undefined' && window.__isGizmoDragging && window.__activeGizmoTarget === wrapper) {
            continue;
          }
          wrapper.rotation.y += ((Number(wrapper.userData.rotationSpeed)) * Math.PI / 180) * deltaSec;
        }
      }
    },

    remove: function () {
      this._isRemoved = true;
      if (this.loadingModelIds) this.loadingModelIds.clear();
      if (this.latestItemsMap) this.latestItemsMap.clear();
      if (this.loadedModels) this.loadedModels.clear();
      if (this.rootGroup) {
        while (this.rootGroup.children.length > 0) {
          const child = this.rootGroup.children[0];
          this.rootGroup.remove(child);
          child.traverse((node) => {
            if (node.geometry) node.geometry.dispose();
            if (node.material) {
              if (Array.isArray(node.material)) node.material.forEach((m) => m.dispose());
              else node.material.dispose();
            }
          });
        }
        if (this.el) {
          if (typeof this.el.removeObject3D === 'function') {
            this.el.removeObject3D('customModelsRoot');
          } else if (this.el.object3D) {
            this.el.object3D.remove(this.rootGroup);
          }
        }
      }
      const sceneEl = this.el && this.el.sceneEl;
      if (sceneEl && this.onTargetFound) {
        sceneEl.removeEventListener('targetFound', this.onTargetFound);
      }
    }
  });
}

  // =========================================================================
  // 11. AR-MARKER-REFERENCE COMPONENT
  // Renders a 3D visual reference plane of the physical MindAR target marker
  // positioned at (0, 0, 0) in the XY plane. Allows users in ARTest to visually
  // calibrate and position 3D models, portals, particles, and geometries
  // relative to where they will physically appear when the real marker is scanned.
  // =========================================================================
  if (!AFRAME.components['ar-marker-reference']) {
    AFRAME.registerComponent('ar-marker-reference', {
      schema: {
        enabled: { type: 'boolean', default: true },
        imageUrl: { type: 'string', default: '' },
        src: { type: 'string', default: '' },
        width: { type: 'number', default: 1.0 },
        height: { type: 'number', default: 0 },
        aspectRatio: { type: 'number', default: 0.5926 },
        opacity: { type: 'number', default: 0.85 },
        showFrame: { type: 'boolean', default: true },
        showBorder: { type: 'boolean', default: true },
        showAxes: { type: 'boolean', default: true },
        showTriad: { type: 'boolean', default: true },
        frameColor: { type: 'color', default: '#10b981' }
      },

      init: function () {
        this.rootGroup = null;
        this.planeMesh = null;
        this.frameGroup = null;
        this.axesGroup = null;
        this.texture = null;
        this.buildMarker();
      },

      buildMarker: function () {
        const THREE_LIB = (AFRAME && AFRAME.THREE) ? AFRAME.THREE : THREE;
        this.cleanUp();

        if (!this.data.enabled) {
          if (this.rootGroup) this.rootGroup.visible = false;
          return;
        }

        this.rootGroup = new THREE_LIB.Group();
        this.rootGroup.name = 'ar-marker-reference-root';

        const width = Math.max(0.1, Number(this.data.width) || 1.0);
        const ar = Number(this.data.aspectRatio) > 0 ? Number(this.data.aspectRatio) : 0.5926;
        const height = Number(this.data.height) > 0 ? Number(this.data.height) : (width * ar);
        const opacity = Math.min(1.0, Math.max(0.05, Number(this.data.opacity) || 0.85));
        const frameColor = new THREE_LIB.Color(this.data.frameColor || '#10b981');

        let imgUrl = this.data.imageUrl || this.data.src || '';
        if (typeof imgUrl === 'string' && imgUrl.startsWith('blob:')) {
          imgUrl = '';
        }
        // Semicolon-truncated URL safeguard (from A-Frame styleParser)
        if (!imgUrl || imgUrl === 'data:image/png' || (imgUrl.startsWith('data:') && !imgUrl.includes('base64,'))) {
          if (typeof window !== 'undefined' && window.__starwear_active_marker_image && typeof window.__starwear_active_marker_image === 'string' && !window.__starwear_active_marker_image.startsWith('blob:')) {
            imgUrl = window.__starwear_active_marker_image;
          }
        }
        if (!imgUrl && typeof window !== 'undefined' && window.__starwear_active_marker_image && typeof window.__starwear_active_marker_image === 'string' && !window.__starwear_active_marker_image.startsWith('blob:')) {
          imgUrl = window.__starwear_active_marker_image;
        }
        if (!imgUrl) {
          try {
            const defMarker = createDefaultMarkerDataUrl('STAR weAR');
            imgUrl = defMarker.dataUrl;
            if (typeof window !== 'undefined') {
              window.__starwear_active_marker_image = imgUrl;
            }
          } catch {}
        }

        // 1. Target Marker Image Plane (in XY plane, matching MindAR anchor orientation)
        const planeGeo = new THREE_LIB.PlaneGeometry(width, height);
        let planeMat;

        if (imgUrl && typeof imgUrl === 'string' && !imgUrl.startsWith('blob:')) {
          const img = new Image();
          if (imgUrl.startsWith('http')) {
            img.crossOrigin = 'anonymous';
          }
          img.onload = () => {
            if (this.texture) this.texture.dispose();
            const tex = new THREE_LIB.Texture(img);
            tex.colorSpace = THREE_LIB.SRGBColorSpace || THREE_LIB.sRGBEncoding;
            tex.minFilter = THREE_LIB.LinearFilter;
            tex.magFilter = THREE_LIB.LinearFilter;
            tex.generateMipmaps = false;
            tex.needsUpdate = true;
            this.texture = tex;
            if (this.planeMesh && this.planeMesh.material) {
              this.planeMesh.material.map = tex;
              this.planeMesh.material.color.set(0xffffff);
              this.planeMesh.material.needsUpdate = true;
            }
          };
          img.onerror = () => {
            if (this.planeMesh && this.planeMesh.material) {
              this.planeMesh.material.color.set('#0f172a');
              this.planeMesh.material.needsUpdate = true;
            }
          };
          img.src = imgUrl;

          planeMat = new THREE_LIB.MeshBasicMaterial({
            color: new THREE_LIB.Color('#ffffff'),
            transparent: true,
            opacity: opacity,
            side: THREE_LIB.DoubleSide,
            depthWrite: false
          });
        } else {
          // Subtle dark blueprint plane if texture is not yet loaded
          planeMat = new THREE_LIB.MeshBasicMaterial({
            color: new THREE_LIB.Color('#0f172a'),
            transparent: true,
            opacity: opacity,
            side: THREE_LIB.DoubleSide,
            depthWrite: false
          });
        }

        this.planeMesh = new THREE_LIB.Mesh(planeGeo, planeMat);
        this.planeMesh.name = 'ar-marker-plane';
        this.planeMesh.renderOrder = -1; // Render before 3D elements for clean transparency sorting
        this.rootGroup.add(this.planeMesh);

        // 2. High-Tech Calibration Frame (Border, Ticks & Corner Brackets)
        const showFrame = this.data.showFrame !== false && this.data.showBorder !== false;
        if (showFrame) {
          this.frameGroup = new THREE_LIB.Group();
          this.frameGroup.name = 'ar-marker-frame';

          const halfW = width / 2;
          const halfH = height / 2;
          const bracketLen = Math.min(halfW, halfH) * 0.25;

          const lineMat = new THREE_LIB.LineBasicMaterial({
            color: frameColor,
            transparent: true,
            opacity: Math.min(1.0, opacity + 0.15),
            linewidth: 2,
            depthWrite: false
          });

          // Outer border rectangle
          const borderPoints = [
            new THREE_LIB.Vector3(-halfW, -halfH, 0.001),
            new THREE_LIB.Vector3(halfW, -halfH, 0.001),
            new THREE_LIB.Vector3(halfW, halfH, 0.001),
            new THREE_LIB.Vector3(-halfW, halfH, 0.001),
            new THREE_LIB.Vector3(-halfW, -halfH, 0.001)
          ];
          const borderGeo = new THREE_LIB.BufferGeometry().setFromPoints(borderPoints);
          const borderLine = new THREE_LIB.Line(borderGeo, lineMat);
          this.frameGroup.add(borderLine);

          // 4 Corner Brackets (L-shapes standing out for visual recognition)
          const bracketPoints = [];
          // Top-Left
          bracketPoints.push(new THREE_LIB.Vector3(-halfW, halfH - bracketLen, 0.002), new THREE_LIB.Vector3(-halfW, halfH, 0.002));
          bracketPoints.push(new THREE_LIB.Vector3(-halfW, halfH, 0.002), new THREE_LIB.Vector3(-halfW + bracketLen, halfH, 0.002));
          // Top-Right
          bracketPoints.push(new THREE_LIB.Vector3(halfW - bracketLen, halfH, 0.002), new THREE_LIB.Vector3(halfW, halfH, 0.002));
          bracketPoints.push(new THREE_LIB.Vector3(halfW, halfH, 0.002), new THREE_LIB.Vector3(halfW, halfH - bracketLen, 0.002));
          // Bottom-Right
          bracketPoints.push(new THREE_LIB.Vector3(halfW, -halfH + bracketLen, 0.002), new THREE_LIB.Vector3(halfW, -halfH, 0.002));
          bracketPoints.push(new THREE_LIB.Vector3(halfW, -halfH, 0.002), new THREE_LIB.Vector3(halfW - bracketLen, -halfH, 0.002));
          // Bottom-Left
          bracketPoints.push(new THREE_LIB.Vector3(-halfW + bracketLen, -halfH, 0.002), new THREE_LIB.Vector3(-halfW, -halfH, 0.002));
          bracketPoints.push(new THREE_LIB.Vector3(-halfW, -halfH, 0.002), new THREE_LIB.Vector3(-halfW, -halfH + bracketLen, 0.002));

          // Center Crosshair Reticle (+)
          const crossSize = Math.min(width, height) * 0.08;
          bracketPoints.push(new THREE_LIB.Vector3(-crossSize, 0, 0.002), new THREE_LIB.Vector3(crossSize, 0, 0.002));
          bracketPoints.push(new THREE_LIB.Vector3(0, -crossSize, 0.002), new THREE_LIB.Vector3(0, crossSize, 0.002));

          // Metric edge ticks (quarter and midpoint marks along top and left)
          const tickLen = Math.min(width, height) * 0.03;
          bracketPoints.push(new THREE_LIB.Vector3(0, halfH - tickLen, 0.002), new THREE_LIB.Vector3(0, halfH + tickLen, 0.002));
          bracketPoints.push(new THREE_LIB.Vector3(-halfW / 2, halfH - (tickLen * 0.6), 0.002), new THREE_LIB.Vector3(-halfW / 2, halfH + (tickLen * 0.6), 0.002));
          bracketPoints.push(new THREE_LIB.Vector3(halfW / 2, halfH - (tickLen * 0.6), 0.002), new THREE_LIB.Vector3(halfW / 2, halfH + (tickLen * 0.6), 0.002));

          bracketPoints.push(new THREE_LIB.Vector3(-halfW - tickLen, 0, 0.002), new THREE_LIB.Vector3(-halfW + tickLen, 0, 0.002));
          bracketPoints.push(new THREE_LIB.Vector3(-halfW - (tickLen * 0.6), -halfH / 2, 0.002), new THREE_LIB.Vector3(-halfW + (tickLen * 0.6), -halfH / 2, 0.002));
          bracketPoints.push(new THREE_LIB.Vector3(-halfW - (tickLen * 0.6), halfH / 2, 0.002), new THREE_LIB.Vector3(-halfW + (tickLen * 0.6), halfH / 2, 0.002));

          const bracketsGeo = new THREE_LIB.BufferGeometry().setFromPoints(bracketPoints);
          const bracketsSegments = new THREE_LIB.LineSegments(bracketsGeo, lineMat);
          this.frameGroup.add(bracketsSegments);

          // Center origin ring
          const ringGeo = new THREE_LIB.RingGeometry(crossSize * 0.2, crossSize * 0.28, 24);
          const ringMat = new THREE_LIB.MeshBasicMaterial({ color: frameColor, side: THREE_LIB.DoubleSide, depthWrite: false });
          const ringMesh = new THREE_LIB.Mesh(ringGeo, ringMat);
          ringMesh.position.z = 0.002;
          this.frameGroup.add(ringMesh);

          // 3D Dimension Badge sprite below bottom border
          if (typeof document !== 'undefined') {
            try {
              const labelCanvas = document.createElement('canvas');
              labelCanvas.width = 512;
              labelCanvas.height = 64;
              const lCtx = labelCanvas.getContext('2d');
              lCtx.fillStyle = 'rgba(6, 9, 19, 0.88)';
              if (typeof lCtx.roundRect === 'function') {
                lCtx.roundRect(4, 4, 504, 56, 12);
              } else {
                lCtx.rect(4, 4, 504, 56);
              }
              lCtx.fill();
              lCtx.strokeStyle = this.data.frameColor || '#10b981';
              lCtx.lineWidth = 3;
              lCtx.stroke();
              lCtx.fillStyle = this.data.frameColor || '#10b981';
              lCtx.font = 'bold 22px monospace';
              lCtx.textAlign = 'center';
              lCtx.textBaseline = 'middle';
              const wCm = (width * 100).toFixed(1);
              const hCm = (height * 100).toFixed(1);
              lCtx.fillText(`MARKER: ${wCm}cm × ${hCm}cm (${width.toFixed(2)}m × ${height.toFixed(2)}m)`, 256, 32);
              const labelTex = new THREE_LIB.CanvasTexture(labelCanvas);
              const labelMat = new THREE_LIB.SpriteMaterial({ map: labelTex, transparent: true, opacity: 0.95 });
              const labelSprite = new THREE_LIB.Sprite(labelMat);
              const labelW = Math.min(width * 0.85, 0.7);
              labelSprite.scale.set(labelW, labelW * (64 / 512), 1);
              labelSprite.position.set(0, -halfH - (labelSprite.scale.y / 2) - 0.02, 0.005);
              this.frameGroup.add(labelSprite);
            } catch (errBadge) {
              console.warn('[ar-marker-reference] Could not create 3D dimension badge:', errBadge);
            }
          }

          this.rootGroup.add(this.frameGroup);
        }

        // 3. Coordinate Triad Indicator (+X Red, +Y Green, +Z Blue)
        const showAxes = this.data.showAxes !== false && this.data.showTriad !== false;
        if (showAxes) {
          this.axesGroup = new THREE_LIB.Group();
          this.axesGroup.name = 'ar-marker-axes';

          const axisLen = Math.min(width, height) * 0.18;
          const axisWidth = 2;

          // +X Axis (Right) - Red
          const xPoints = [new THREE_LIB.Vector3(0, 0, 0.003), new THREE_LIB.Vector3(axisLen, 0, 0.003)];
          const xGeo = new THREE_LIB.BufferGeometry().setFromPoints(xPoints);
          const xMat = new THREE_LIB.LineBasicMaterial({ color: 0xef4444, linewidth: axisWidth, depthWrite: false });
          this.axesGroup.add(new THREE_LIB.Line(xGeo, xMat));

          // +Y Axis (Up) - Green
          const yPoints = [new THREE_LIB.Vector3(0, 0, 0.003), new THREE_LIB.Vector3(0, axisLen, 0.003)];
          const yGeo = new THREE_LIB.BufferGeometry().setFromPoints(yPoints);
          const yMat = new THREE_LIB.LineBasicMaterial({ color: 0x10b981, linewidth: axisWidth, depthWrite: false });
          this.axesGroup.add(new THREE_LIB.Line(yGeo, yMat));

          // +Z Axis (Forward / Out of Marker toward Camera) - Blue
          const zPoints = [new THREE_LIB.Vector3(0, 0, 0.003), new THREE_LIB.Vector3(0, 0, axisLen + 0.003)];
          const zGeo = new THREE_LIB.BufferGeometry().setFromPoints(zPoints);
          const zMat = new THREE_LIB.LineBasicMaterial({ color: 0x38bdf8, linewidth: axisWidth, depthWrite: false });
          this.axesGroup.add(new THREE_LIB.Line(zGeo, zMat));

          this.rootGroup.add(this.axesGroup);
        }

        if (this.el) {
          this.el.setObject3D('markerReferenceRoot', this.rootGroup);
        }
      },

      update: function (oldData) {
        if (!oldData) return;
        if (
          oldData.enabled !== this.data.enabled ||
          oldData.imageUrl !== this.data.imageUrl ||
          oldData.src !== this.data.src ||
          oldData.width !== this.data.width ||
          oldData.height !== this.data.height ||
          oldData.aspectRatio !== this.data.aspectRatio ||
          oldData.opacity !== this.data.opacity ||
          oldData.showFrame !== this.data.showFrame ||
          oldData.showBorder !== this.data.showBorder ||
          oldData.showAxes !== this.data.showAxes ||
          oldData.showTriad !== this.data.showTriad ||
          oldData.frameColor !== this.data.frameColor
        ) {
          this.buildMarker();
        }
      },

      cleanUp: function () {
        if (this.texture) {
          this.texture.dispose();
          this.texture = null;
        }
        if (this.rootGroup) {
          while (this.rootGroup.children.length > 0) {
            const child = this.rootGroup.children[0];
            this.rootGroup.remove(child);
            if (child.geometry) child.geometry.dispose();
            if (child.material) {
              if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
              else child.material.dispose();
            }
          }
          if (this.el && typeof this.el.removeObject3D === 'function') {
            this.el.removeObject3D('markerReferenceRoot');
          }
          this.rootGroup = null;
        }
      },

      remove: function () {
        this.cleanUp();
      }
    });
  }

  // =========================================================================
  // 12. AR-WEBSITE-LAYER COMPONENT
  // Renders a live, interactive 3D website layer (virtual browser viewport)
  // in AR/3D scenes using CSS3DObject + CSS3DRenderer with customizable
  // physical 3D enclosures, address bar navigation, pointer-events interactivity,
  // responsive aspect ratio sizing, and world matrix synchronization.
  // =========================================================================
  if (!AFRAME.components['ar-website-layer']) {
    AFRAME.registerComponent('ar-website-layer', {
      schema: {
        enabled: { type: 'boolean', default: true },
        url: { type: 'string', default: 'https://starwear.app' },
        width: { type: 'number', default: 1.2 },
        height: { type: 'number', default: 0.675 },
        aspectRatio: { type: 'string', default: '16:9' },
        resolution: { type: 'string', default: '1280x720' },
        interactive: { type: 'boolean', default: true },
        opacity: { type: 'number', default: 1.0 },
        frameStyle: { type: 'string', default: 'cyber_bezel' }, // cyber_bezel | obsidian | minimal_glass | frameless
        frameColor: { type: 'color', default: '#6366f1' },
        frameGlow: { type: 'boolean', default: true },
        curved: { type: 'boolean', default: false },
        curveRadius: { type: 'number', default: 3.0 },
        billboard: { type: 'boolean', default: false },
        posX: { type: 'number', default: 0 },
        posY: { type: 'number', default: 0.8 },
        posZ: { type: 'number', default: 0.05 },
        rotX: { type: 'number', default: 0 },
        rotY: { type: 'number', default: 0 },
        rotZ: { type: 'number', default: 0 },
        scale: { type: 'number', default: 1.0 },
        showAddressBar: { type: 'boolean', default: true }
      },

      init: function () {
        this.rootMesh = null;
        this.cssObject = null;
        this.containerDiv = null;
        this.iframe = null;
        this._tempWorldPos = new THREE.Vector3();
        this._tempWorldQuat = new THREE.Quaternion();
        this._tempWorldScale = new THREE.Vector3();
        this.buildLayer();
      },

      ensureCSS3D: function () {
        const sceneEl = this.el.sceneEl;
        if (!sceneEl) return null;
        const THREE_LIB = (AFRAME && AFRAME.THREE) ? AFRAME.THREE : THREE;

        let cssRenderer = sceneEl._css3dRenderer;
        let cssScene = sceneEl._css3dScene;

        if (!cssRenderer) {
          cssRenderer = new CSS3DRenderer();
          const container = sceneEl.canvas?.parentElement || sceneEl;
          const w = container.clientWidth || window.innerWidth;
          const h = container.clientHeight || window.innerHeight;
          cssRenderer.setSize(w, h);

          const dom = cssRenderer.domElement;
          dom.id = 'aframe-css3d-canvas-overlay';
          dom.style.position = 'absolute';
          dom.style.top = '0';
          dom.style.left = '0';
          dom.style.width = '100%';
          dom.style.height = '100%';
          dom.style.pointerEvents = 'none';
          dom.style.zIndex = '10';

          container.appendChild(dom);

          cssScene = new THREE_LIB.Scene();
          sceneEl._css3dRenderer = cssRenderer;
          sceneEl._css3dScene = cssScene;

          const handleResize = () => {
            if (sceneEl.canvas && cssRenderer) {
              const rw = sceneEl.canvas.parentElement ? sceneEl.canvas.parentElement.clientWidth : window.innerWidth;
              const rh = sceneEl.canvas.parentElement ? sceneEl.canvas.parentElement.clientHeight : window.innerHeight;
              cssRenderer.setSize(rw, rh);
            }
          };
          window.addEventListener('resize', handleResize);
          sceneEl._css3dResizeHandler = handleResize;
        }

        return { cssRenderer, cssScene };
      },

      buildLayer: function () {
        this.cleanUp();
        if (!this.data.enabled) return;

        const THREE_LIB = (AFRAME && AFRAME.THREE) ? AFRAME.THREE : THREE;
        const sceneEl = this.el.sceneEl;
        if (!sceneEl) return;

        const cssSetup = this.ensureCSS3D();
        if (!cssSetup) return;
        const { cssScene } = cssSetup;

        // 1. Resolve URL
        let rawUrl = (this.data.url || '').trim();
        if (rawUrl.startsWith('http%3A') || rawUrl.startsWith('https%3A') || rawUrl.includes('%2F')) {
          try { rawUrl = decodeURIComponent(rawUrl); } catch {}
        }
        if (rawUrl && !/^https?:\/\//i.test(rawUrl) && !rawUrl.startsWith('about:')) {
          rawUrl = 'https://' + rawUrl;
        }
        if (!rawUrl) rawUrl = 'https://starwear.app';

        // 2. Resolve virtual pixel resolution
        let resW = 1280;
        let resH = 720;
        if (this.data.resolution && this.data.resolution.includes('x')) {
          const parts = this.data.resolution.split('x').map(Number);
          if (parts.length === 2 && parts[0] > 0 && parts[1] > 0) {
            resW = parts[0];
            resH = parts[1];
          }
        } else {
          switch (this.data.aspectRatio) {
            case '9:16': resW = 720; resH = 1280; break;
            case '4:3': resW = 1024; resH = 768; break;
            case '1:1': resW = 800; resH = 800; break;
            case '21:9': resW = 1680; resH = 720; break;
            case '16:9':
            default: resW = 1280; resH = 720; break;
          }
        }

        // 3. Resolve physical dimensions in 3D scene (meters)
        const physicalW = Math.max(0.1, Number(this.data.width) || 1.2);
        let physicalH = Number(this.data.height);
        if (!physicalH || physicalH <= 0) {
          physicalH = physicalW * (resH / resW);
        }

        const baseScale = physicalW / resW;
        this.baseScale = baseScale;
        this.resW = resW;
        this.resH = resH;
        this.physicalW = physicalW;
        this.physicalH = physicalH;

        // 4. Build 3D Physical Enclosure Frame in Three.js
        this.rootMesh = new THREE_LIB.Group();
        this.rootMesh.name = 'ar-website-layer-root';

        const frameStyle = this.data.frameStyle || 'cyber_bezel';
        const frameColor = new THREE_LIB.Color(this.data.frameColor || '#6366f1');
        const showBar = this.data.showAddressBar !== false;
        const barHeightOffset = showBar ? 0.08 : 0.0;
        const totalFrameH = physicalH + barHeightOffset + 0.04;
        const totalFrameW = physicalW + 0.04;
        const frameDepth = frameStyle === 'frameless' ? 0.005 : 0.035;

        let frameMat;
        if (frameStyle === 'obsidian') {
          frameMat = new THREE_LIB.MeshStandardMaterial({
            color: 0x09090b,
            metalness: 0.9,
            roughness: 0.15,
            side: THREE_LIB.DoubleSide
          });
        } else if (frameStyle === 'minimal_glass') {
          frameMat = new THREE_LIB.MeshPhysicalMaterial({
            color: 0x1e293b,
            metalness: 0.1,
            roughness: 0.2,
            transmission: 0.7,
            transparent: true,
            opacity: 0.85,
            side: THREE_LIB.DoubleSide
          });
        } else if (frameStyle === 'frameless') {
          frameMat = new THREE_LIB.MeshBasicMaterial({
            color: 0x020617,
            transparent: true,
            opacity: 0.4,
            side: THREE_LIB.DoubleSide
          });
        } else {
          // cyber_bezel default
          frameMat = new THREE_LIB.MeshStandardMaterial({
            color: 0x0f172a,
            metalness: 0.8,
            roughness: 0.25,
            side: THREE_LIB.DoubleSide
          });
        }

        const boxGeo = new THREE_LIB.BoxGeometry(totalFrameW, totalFrameH, frameDepth);
        const backingMesh = new THREE_LIB.Mesh(boxGeo, frameMat);
        backingMesh.position.set(0, barHeightOffset / 2, -frameDepth / 2);
        this.rootMesh.add(backingMesh);

        // Glowing perimeter frame border
        if (frameStyle !== 'frameless' && this.data.frameGlow !== false) {
          const borderPoints = [
            new THREE_LIB.Vector3(-totalFrameW / 2, -totalFrameH / 2 + barHeightOffset / 2, 0.002),
            new THREE_LIB.Vector3(totalFrameW / 2, -totalFrameH / 2 + barHeightOffset / 2, 0.002),
            new THREE_LIB.Vector3(totalFrameW / 2, totalFrameH / 2 + barHeightOffset / 2, 0.002),
            new THREE_LIB.Vector3(-totalFrameW / 2, totalFrameH / 2 + barHeightOffset / 2, 0.002),
            new THREE_LIB.Vector3(-totalFrameW / 2, -totalFrameH / 2 + barHeightOffset / 2, 0.002)
          ];
          const borderGeo = new THREE_LIB.BufferGeometry().setFromPoints(borderPoints);
          const borderLineMat = new THREE_LIB.LineBasicMaterial({
            color: frameColor,
            linewidth: 2,
            transparent: true,
            opacity: 0.9
          });
          const borderLine = new THREE_LIB.Line(borderGeo, borderLineMat);
          this.rootMesh.add(borderLine);
        }

        // Apply initial local transforms to rootMesh
        this.rootMesh.position.set(
          Number(this.data.posX) || 0,
          Number(this.data.posY) || 0.8,
          Number(this.data.posZ) || 0.05
        );
        const rotXRad = (Number(this.data.rotX) || 0) * (Math.PI / 180);
        const rotYRad = (Number(this.data.rotY) || 0) * (Math.PI / 180);
        const rotZRad = (Number(this.data.rotZ) || 0) * (Math.PI / 180);
        this.rootMesh.rotation.set(rotXRad, rotYRad, rotZRad);
        const s = Math.max(0.01, Number(this.data.scale) || 1.0);
        this.rootMesh.scale.set(s, s, s);
        this.rootMesh.updateMatrixWorld(true);

        this.el.setObject3D('websiteLayerRoot', this.rootMesh);

        // 5. Build HTML DOM Container for CSS3D
        const containerDiv = document.createElement('div');
        containerDiv.style.width = `${resW}px`;
        containerDiv.style.height = `${resH}px`;
        containerDiv.style.background = '#0a0e17';
        containerDiv.style.borderRadius = frameStyle === 'frameless' ? '6px' : '14px';
        containerDiv.style.overflow = 'hidden';
        containerDiv.style.position = 'relative';
        containerDiv.style.display = 'flex';
        containerDiv.style.flexDirection = 'column';
        containerDiv.style.boxShadow = '0 25px 60px rgba(0,0,0,0.85)';
        containerDiv.style.border = `2px solid ${this.data.frameColor || '#6366f1'}`;
        containerDiv.style.pointerEvents = this.data.interactive ? 'auto' : 'none';
        containerDiv.style.backfaceVisibility = 'hidden';
        containerDiv.style.webkitBackfaceVisibility = 'hidden';
        containerDiv.style.transition = 'opacity 0.15s ease-out';
        containerDiv.style.opacity = String(this.data.opacity ?? 1.0);

        // Optional Top Cyber Address / Controls Bar
        if (showBar) {
          const header = document.createElement('div');
          header.style.cssText = 'height:46px;background:rgba(15,23,42,0.95);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:space-between;padding:0 14px;border-bottom:1px solid rgba(255,255,255,0.1);user-select:none;gap:12px;box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;shrink:0;';

          // macOS style window control dots
          const dots = document.createElement('div');
          dots.style.cssText = 'display:flex;align-items:center;gap:6px;';
          dots.innerHTML = '<span style="width:10px;height:10px;border-radius:50%;background:#ef4444;display:inline-block;"></span><span style="width:10px;height:10px;border-radius:50%;background:#f59e0b;display:inline-block;"></span><span style="width:10px;height:10px;border-radius:50%;background:#10b981;display:inline-block;"></span>';
          header.appendChild(dots);

          // URL Pill
          const urlPill = document.createElement('div');
          urlPill.style.cssText = 'flex:1;background:rgba(2,6,23,0.7);border:1px solid rgba(255,255,255,0.12);border-radius:8px;padding:4px 12px;font-size:12px;font-family:monospace;color:#93c5fd;display:flex;align-items:center;gap:8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
          urlPill.innerHTML = `<span style="font-size:11px;">🔒</span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${rawUrl}</span>`;
          header.appendChild(urlPill);

          // Action Buttons: Reload, Popout, Interactivity Lock
          const actions = document.createElement('div');
          actions.style.cssText = 'display:flex;align-items:center;gap:6px;';

          // Interactive lock toggle
          const lockBtn = document.createElement('button');
          lockBtn.type = 'button';
          lockBtn.style.cssText = `padding:4px 10px;border-radius:6px;font-size:11px;font-weight:700;border:1px solid ${this.data.interactive ? 'rgba(16,185,129,0.5)' : 'rgba(239,68,68,0.5)'};background:${this.data.interactive ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)'};color:${this.data.interactive ? '#34d399' : '#f87171'};cursor:pointer;`;
          lockBtn.textContent = this.data.interactive ? '🖱️ Touch On' : '🔒 Orbit Locked';
          lockBtn.onclick = (e) => {
            e.stopPropagation();
            const next = !this.data.interactive;
            this.data.interactive = next;
            containerDiv.style.pointerEvents = next ? 'auto' : 'none';
            if (this.iframe) this.iframe.style.pointerEvents = next ? 'auto' : 'none';
            lockBtn.textContent = next ? '🖱️ Touch On' : '🔒 Orbit Locked';
            lockBtn.style.borderColor = next ? 'rgba(16,185,129,0.5)' : 'rgba(239,68,68,0.5)';
            lockBtn.style.background = next ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)';
            lockBtn.style.color = next ? '#34d399' : '#f87171';
          };
          actions.appendChild(lockBtn);

          // Reload button
          const reloadBtn = document.createElement('button');
          reloadBtn.type = 'button';
          reloadBtn.style.cssText = 'padding:4px 8px;border-radius:6px;font-size:12px;border:1px solid rgba(255,255,255,0.15);background:rgba(255,255,255,0.06);color:#cbd5e1;cursor:pointer;';
          reloadBtn.textContent = '🔄';
          reloadBtn.title = 'Reload page';
          reloadBtn.onclick = (e) => {
            e.stopPropagation();
            if (this.iframe) this.iframe.src = rawUrl;
          };
          actions.appendChild(reloadBtn);

          // Popout external button
          const popoutBtn = document.createElement('button');
          popoutBtn.type = 'button';
          popoutBtn.style.cssText = 'padding:4px 8px;border-radius:6px;font-size:12px;border:1px solid rgba(255,255,255,0.15);background:rgba(255,255,255,0.06);color:#cbd5e1;cursor:pointer;';
          popoutBtn.textContent = '↗';
          popoutBtn.title = 'Open URL in new tab';
          popoutBtn.onclick = (e) => {
            e.stopPropagation();
            window.open(rawUrl, '_blank', 'noopener,noreferrer');
          };
          actions.appendChild(popoutBtn);

          header.appendChild(actions);
          containerDiv.appendChild(header);
        }

        // Live IFrame
        const iframe = document.createElement('iframe');
        iframe.style.flex = '1';
        iframe.style.width = '100%';
        iframe.style.height = showBar ? `calc(100% - 46px)` : '100%';
        iframe.style.border = '0px';
        iframe.style.background = '#ffffff';
        iframe.style.pointerEvents = this.data.interactive ? 'auto' : 'none';
        iframe.src = rawUrl;
        iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
        iframe.allowFullscreen = true;
        iframe.sandbox = 'allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads allow-presentation';
        containerDiv.appendChild(iframe);

        this.iframe = iframe;
        this.containerDiv = containerDiv;

        // 6. Create CSS3DObject and add to cssScene
        this.cssObject = new CSS3DObject(containerDiv);
        this.cssObject.scale.set(baseScale, baseScale, baseScale);
        cssScene.add(this.cssObject);
      },

      tick: function () {
        if (!this.rootMesh || !this.cssObject || !this.data.enabled) return;
        const sceneEl = this.el.sceneEl;
        if (!sceneEl) return;
        const THREE_LIB = (AFRAME && AFRAME.THREE) ? AFRAME.THREE : THREE;

        // Update local transform of 3D frame
        this.rootMesh.position.set(
          Number(this.data.posX) || 0,
          Number(this.data.posY) || 0.8,
          Number(this.data.posZ) || 0.05
        );
        const rotXRad = (Number(this.data.rotX) || 0) * (Math.PI / 180);
        const rotYRad = (Number(this.data.rotY) || 0) * (Math.PI / 180);
        const rotZRad = (Number(this.data.rotZ) || 0) * (Math.PI / 180);
        this.rootMesh.rotation.set(rotXRad, rotYRad, rotZRad);
        const s = Math.max(0.01, Number(this.data.scale) || 1.0);
        this.rootMesh.scale.set(s, s, s);

        // Billboard mode (face camera)
        if (this.data.billboard && sceneEl.camera) {
          const camWorldPos = new THREE_LIB.Vector3();
          sceneEl.camera.getWorldPosition(camWorldPos);
          this.rootMesh.lookAt(camWorldPos.x, this.rootMesh.position.y, camWorldPos.z);
        }

        this.rootMesh.updateMatrixWorld(true);

        // Compute world position & quaternion
        this.rootMesh.getWorldPosition(this._tempWorldPos);
        this.rootMesh.getWorldQuaternion(this._tempWorldQuat);
        this.rootMesh.getWorldScale(this._tempWorldScale);

        // Position CSS3DObject slightly forward (+Z * 0.02) to sit on the front surface of the bezel
        const forward = new THREE_LIB.Vector3(0, 0, 0.02).applyQuaternion(this._tempWorldQuat);
        const targetPos = this._tempWorldPos.clone().add(forward);

        this.cssObject.position.copy(targetPos);
        this.cssObject.quaternion.copy(this._tempWorldQuat);
        const finalScale = (this.baseScale || 0.001) * this._tempWorldScale.x;
        this.cssObject.scale.set(finalScale, finalScale, finalScale);

        // Backface Culling (prevent reversed backwards text when behind the frame)
        if (sceneEl.camera && this.containerDiv) {
          const camPos = new THREE_LIB.Vector3();
          sceneEl.camera.getWorldPosition(camPos);
          const viewDir = camPos.sub(targetPos).normalize();
          const normal = new THREE_LIB.Vector3(0, 0, 1).applyQuaternion(this._tempWorldQuat);
          const dot = normal.dot(viewDir);

          if (dot < -0.05) {
            this.containerDiv.style.opacity = '0';
            this.containerDiv.style.pointerEvents = 'none';
          } else {
            this.containerDiv.style.opacity = String(this.data.opacity ?? 1.0);
            this.containerDiv.style.pointerEvents = this.data.interactive ? 'auto' : 'none';
          }
        }

        // Render CSS3D scene
        if (sceneEl._css3dRenderer && sceneEl._css3dScene && sceneEl.camera) {
          sceneEl.camera.updateMatrixWorld(true);
          sceneEl.camera.matrixWorldInverse.copy(sceneEl.camera.matrixWorld).invert();
          sceneEl._css3dRenderer.render(sceneEl._css3dScene, sceneEl.camera);
        }
      },

      update: function (oldData) {
        if (!oldData) return;
        if (
          oldData.enabled !== this.data.enabled ||
          oldData.url !== this.data.url ||
          oldData.width !== this.data.width ||
          oldData.height !== this.data.height ||
          oldData.aspectRatio !== this.data.aspectRatio ||
          oldData.resolution !== this.data.resolution ||
          oldData.frameStyle !== this.data.frameStyle ||
          oldData.frameColor !== this.data.frameColor ||
          oldData.frameGlow !== this.data.frameGlow ||
          oldData.showAddressBar !== this.data.showAddressBar
        ) {
          this.buildLayer();
        } else {
          if (this.containerDiv) {
            this.containerDiv.style.pointerEvents = this.data.interactive ? 'auto' : 'none';
            this.containerDiv.style.opacity = String(this.data.opacity ?? 1.0);
          }
          if (this.iframe) {
            this.iframe.style.pointerEvents = this.data.interactive ? 'auto' : 'none';
          }
        }
      },

      cleanUp: function () {
        const sceneEl = this.el && this.el.sceneEl;
        if (this.cssObject && sceneEl && sceneEl._css3dScene) {
          try {
            sceneEl._css3dScene.remove(this.cssObject);
          } catch {}
          this.cssObject = null;
        }
        if (this.rootMesh) {
          while (this.rootMesh.children.length > 0) {
            const child = this.rootMesh.children[0];
            this.rootMesh.remove(child);
            if (child.geometry) child.geometry.dispose();
            if (child.material) {
              if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
              else child.material.dispose();
            }
          }
          if (this.el && typeof this.el.removeObject3D === 'function') {
            this.el.removeObject3D('websiteLayerRoot');
          }
          this.rootMesh = null;
        }
      },

      remove: function () {
        this.cleanUp();
      }
    });
  }

  // =========================================================================
  // 13. AR-3D-TEXTS COMPONENT
  // Renders extruded 3D typography using TextGeometry in AR/3D space with
  // custom fonts, bevels, PBR materials, glowing emissives, and motion.
  // =========================================================================
  if (!AFRAME.components['ar-3d-texts']) {
    AFRAME.registerComponent('ar-3d-texts', {
      schema: {
        texts: { type: 'string', default: '[]' }
      },

      init: function () {
        const THREE_LIB = (typeof window !== 'undefined' && window.AFRAME && window.AFRAME.THREE)
          ? window.AFRAME.THREE
          : THREE;

        this.rootGroup = new THREE_LIB.Group();
        this.rootGroup.name = 'ar_3d_texts_group';
        this.el.setObject3D('texts3DRoot', this.rootGroup);

        this.onTargetFound = () => {
          if (this.rootGroup && this.el && this.el.object3D) {
            this.el.object3D.visible = true;
            this.rootGroup.visible = true;
            this.rootGroup.children.forEach((mesh) => {
              mesh.visible = mesh.userData?.visible !== false;
            });
            this.rootGroup.updateMatrixWorld(true);
            if (this.el.sceneEl?.renderer?.renderLists?.dispose) {
              try { this.el.sceneEl.renderer.renderLists.dispose(); } catch (e) {}
            }
            this.rootGroup.traverse((node) => {
              if (node.isMesh && node.material) {
                const mats = Array.isArray(node.material) ? node.material : [node.material];
                mats.forEach((m) => {
                  m.needsUpdate = true;
                });
              }
            });
          }
        };

        const sceneEl = this.el.sceneEl;
        if (sceneEl) {
          sceneEl.addEventListener('targetFound', this.onTargetFound);
        }
        document.addEventListener('targetFound', this.onTargetFound, true);
        if (this.el.parentEl) {
          this.el.parentEl.addEventListener('targetFound', this.onTargetFound);
        }

        this.rebuildTexts();
      },

      rebuildTexts: async function () {
        const THREE_LIB = (typeof window !== 'undefined' && window.AFRAME && window.AFRAME.THREE)
          ? window.AFRAME.THREE
          : THREE;

        if (!this.rootGroup) return;

        const currentGen = (this._rebuildGen = (this._rebuildGen || 0) + 1);

        let items = [];
        try {
          let raw = this.data.texts;
          if (typeof raw === 'string') {
            if (raw.startsWith('%5B') || raw.startsWith('%7B') || raw.includes('%22')) {
              raw = decodeURIComponent(raw);
            }
            items = JSON.parse(raw);
          } else if (Array.isArray(raw)) {
            items = raw;
          }
        } catch (err) {
          console.warn('[ar-3d-texts] Failed to parse texts JSON:', err);
          items = [];
        }

        if (!Array.isArray(items)) items = [];

        const builtMeshes = [];
        for (const item of items) {
          if (!item) continue;
          try {
            const font = await loadTypefaceFont(item.fontFamily || 'helvetiker_bold', item);
            if (currentGen !== this._rebuildGen || !this.rootGroup) {
              builtMeshes.forEach((m) => {
                if (m.geometry) m.geometry.dispose();
                if (m.material) {
                  if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
                  else m.material.dispose();
                }
              });
              return;
            }
            const mesh = create3DTextMesh(item, THREE_LIB, font);
            if (mesh) {
              mesh.visible = item.visible !== false;
              builtMeshes.push(mesh);
            }
          } catch (err) {
            console.warn('[ar-3d-texts] Could not load font or build mesh for text item:', item, err);
          }
        }

        if (currentGen !== this._rebuildGen || !this.rootGroup) return;

        // Clean up previous meshes atomically right before swapping in newly built meshes
        while (this.rootGroup.children.length > 0) {
          const child = this.rootGroup.children[0];
          this.rootGroup.remove(child);
          if (child.geometry) child.geometry.dispose();
          if (child.material) {
            if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
            else child.material.dispose();
          }
        }

        builtMeshes.forEach((mesh) => this.rootGroup.add(mesh));

        this.rootGroup.updateMatrixWorld(true);

        // Force renderer renderLists and material recompile so 3D typography immediately receives scene lights
        if (this.el?.sceneEl?.renderer?.renderLists?.dispose) {
          try { this.el.sceneEl.renderer.renderLists.dispose(); } catch (e) {}
        }
        this.rootGroup.traverse((node) => {
          if (node.isMesh && node.material) {
            const mats = Array.isArray(node.material) ? node.material : [node.material];
            mats.forEach((m) => {
              m.needsUpdate = true;
            });
          }
        });
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('starwear-scene-objects-updated'));
        }
      },

      update: function (oldData) {
        if (oldData && oldData.texts !== this.data.texts) {
          if (typeof window !== 'undefined' && window.__isGizmoDragging && window.__activeGizmoTarget?.userData?.is3DText) {
            return;
          }
          this.rebuildTexts();
        }
      },

      tick: function (time, timeDelta) {
        if (!this.rootGroup || !this.rootGroup.visible) return;
        const deltaSec = (timeDelta || 16) / 1000;
        const timeSec = (time || 0) / 1000;

        const activeMgr = this.el?.sceneEl?.querySelector?.('[ar-animation-system]')?.components?.['ar-animation-system']?.manager;
        for (let i = 0; i < this.rootGroup.children.length; i++) {
          const mesh = this.rootGroup.children[i];
          if (!mesh || !mesh.userData) continue;
          const tKey = mesh.userData.textId ? `text3d:${mesh.userData.textId}` : null;
          if (tKey && activeMgr?.targets?.get(tKey)?.clips?.some((c) => c.enabled)) continue;

          // Rotation animation
          if (Number(mesh.userData.rotationSpeed)) {
            mesh.rotation.y += Number(mesh.userData.rotationSpeed) * deltaSec;
          }

          // Floating / bobbing animation
          if (Number(mesh.userData.bobbingSpeed) > 0 && Number(mesh.userData.bobbingHeight) > 0) {
            const basePosY = mesh.userData.initialY ?? mesh.userData.posY ?? 0.6;
            const bSpeed = Number(mesh.userData.bobbingSpeed);
            const bHeight = Number(mesh.userData.bobbingHeight);
            mesh.position.y = basePosY + Math.sin(timeSec * bSpeed * 3) * bHeight;
          }
        }
      },

      remove: function () {
        document.removeEventListener('targetFound', this.onTargetFound, true);
        if (this.el && this.el.sceneEl) {
          this.el.sceneEl.removeEventListener('targetFound', this.onTargetFound);
        }
        if (this.el && this.el.parentEl) {
          this.el.parentEl.removeEventListener('targetFound', this.onTargetFound);
        }
        if (this.rootGroup) {
          while (this.rootGroup.children.length > 0) {
            const child = this.rootGroup.children[0];
            this.rootGroup.remove(child);
            if (child.geometry) child.geometry.dispose();
            if (child.material) {
              if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
              else child.material.dispose();
            }
          }
          if (this.el && typeof this.el.removeObject3D === 'function') {
            this.el.removeObject3D('texts3DRoot');
          }
          this.rootGroup = null;
        }
      }
    });
  }

  // =========================================================================
  // 14. AR-CUSTOM-LIGHTS COMPONENT
  // Renders dynamic custom multi-source lighting (Point, Spot, Directional,
  // Hemisphere) in AR/3D space with visual helpers and clickable 3D anchors.
  // Renders luminous 3D light emitters/bulbs with emissive materials in ARExperience.
  // =========================================================================
  if (!AFRAME.components['ar-custom-lights']) {
    AFRAME.registerComponent('ar-custom-lights', {
      schema: {
        lights: { type: 'string', default: '[]' },
        showHelpers: { type: 'boolean', default: false },
        showBulbs: { type: 'boolean', default: false }
      },

      init: function () {
        const THREE_LIB = (typeof window !== 'undefined' && window.AFRAME && window.AFRAME.THREE)
          ? window.AFRAME.THREE
          : THREE;

        this.rootGroup = new THREE_LIB.Group();
        this.rootGroup.name = 'ar_custom_lights_group';
        this.el.setObject3D('lightsRoot', this.rootGroup);
        this.helpers = [];
        this.customLightNodes = [];
        this._tempScale = new THREE_LIB.Vector3(1, 1, 1);

        this.onTargetFound = this.onTargetFound.bind(this);
        this.refreshSceneMaterials = this.refreshSceneMaterials.bind(this);

        const sceneEl = this.el.sceneEl;
        if (sceneEl) {
          sceneEl.addEventListener('targetFound', this.onTargetFound);
          sceneEl.addEventListener('model-loaded', this.refreshSceneMaterials);
        }
        // Capture phase listeners guarantee catching targetFound and model-loaded events anywhere in DOM
        document.addEventListener('targetFound', this.onTargetFound, true);
        document.addEventListener('model-loaded', this.refreshSceneMaterials, true);
        window.addEventListener('starwear-model-loaded', this.refreshSceneMaterials);
        if (this.el.parentEl) {
          this.el.parentEl.addEventListener('targetFound', this.onTargetFound);
        }

        this.rebuildLights();
      },

      refreshSceneMaterials: function () {
        if (!this.el || !this.el.sceneEl) return;
        const triggerUpdate = () => {
          if (this.el?.sceneEl?.renderer?.renderLists?.dispose) {
            try { this.el.sceneEl.renderer.renderLists.dispose(); } catch (e) {}
          }
          const sObj = this.el?.sceneEl?.object3D;
          if (!sObj) return;
          sObj.traverse((node) => {
            if (node.isMesh && node.material) {
              const mats = Array.isArray(node.material) ? node.material : [node.material];
              mats.forEach((m) => {
                m.needsUpdate = true;
              });
            }
          });
        };

        triggerUpdate();
        requestAnimationFrame(triggerUpdate);
        setTimeout(triggerUpdate, 80);
        setTimeout(triggerUpdate, 250);
        setTimeout(triggerUpdate, 600);
      },

      syncLightWorldScale: function () {
        if (!this.rootGroup || !this.customLightNodes || this.customLightNodes.length === 0) return;

        let worldScale = 1.0;
        if (this._tempScale) {
          this.rootGroup.getWorldScale(this._tempScale);
          const rawS = Math.abs(this._tempScale.x);
          if (Number.isFinite(rawS) && rawS > 0.0001) {
            worldScale = rawS;
          }
        }

        for (let i = 0; i < this.customLightNodes.length; i++) {
          const light = this.customLightNodes[i];
          if (!light) continue;
          const ud = light.userData || {};

          if (ud.__origPos && ud.__devPosOffset) {
            light.position.set(
              ud.__origPos.x + (ud.__devPosOffset.x || 0),
              ud.__origPos.y + (ud.__devPosOffset.y || 0),
              ud.__origPos.z + (ud.__devPosOffset.z || 0)
            );
          }

          const mult = ud.__devIntensityMultiplier !== undefined ? Number(ud.__devIntensityMultiplier) : 1.0;

          if (light.isPointLight || light.isSpotLight) {
            // Compensate for MindAR's marker pixel-width scale S (often 500–1024 units) in view space:
            // Setting distance = baseDistance * S and intensity = baseIntensity * S^decay cancels S
            // identically inside Three.js's getDistanceAttenuation(), giving exact 1:1 lighting parity
            // across ARTest, ProductViewer, 3D Preview (S=1), and Live Camera WebAR (S=markerWidthPx).
            const baseDecay = ud.__baseDecay !== undefined ? Number(ud.__baseDecay) : 1.0;
            const effectiveDecay = (ud.__devDecayOverride !== undefined && ud.__devDecayOverride !== null)
              ? Math.max(0, Number(ud.__devDecayOverride))
              : baseDecay;

            const baseDistance = ud.__baseDistance !== undefined ? Number(ud.__baseDistance) : 0;
            const localDist = (ud.__devDistanceOverride !== undefined && ud.__devDistanceOverride !== null)
              ? Math.max(0, Number(ud.__devDistanceOverride))
              : baseDistance;

            const baseIntensity = ud.__baseIntensity !== undefined ? Number(ud.__baseIntensity) : 2.5;
            const scaleFactor = (worldScale > 1.0 && effectiveDecay > 0) ? Math.pow(worldScale, effectiveDecay) : 1.0;

            light.decay = effectiveDecay;
            light.distance = localDist > 0 ? localDist * worldScale : 0;
            if (!ud.__isIntensityAnimated) {
              light.intensity = (baseIntensity * mult) * scaleFactor;
            }
          } else {
            const baseIntensity = ud.__baseIntensity !== undefined ? Number(ud.__baseIntensity) : light.intensity;
            if (!ud.__isIntensityAnimated) {
              light.intensity = baseIntensity * mult;
            }
          }

          if (light.target) {
            light.target.updateMatrixWorld(true);
          }
          light.updateMatrixWorld(true);
        }
      },

      rebuildLights: function () {
        const THREE_LIB = (typeof window !== 'undefined' && window.AFRAME && window.AFRAME.THREE)
          ? window.AFRAME.THREE
          : THREE;

        if (!this.rootGroup) return;

        // Clean up previous lights and helpers
        while (this.rootGroup.children.length > 0) {
          const child = this.rootGroup.children[0];
          this.rootGroup.remove(child);
          if (child.dispose) child.dispose();
          if (child.geometry) child.geometry.dispose();
          if (child.material) {
            if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
            else child.material.dispose();
          }
        }
        this.helpers = [];
        this.customLightNodes = [];

        let items = [];
        try {
          let raw = this.data.lights;
          if (typeof raw === 'string') {
            raw = raw.trim();
            if (raw.startsWith('lights:')) {
              raw = raw.slice('lights:'.length).trim();
            }
            if (raw.endsWith(';')) {
              raw = raw.slice(0, -1).trim();
            }
            if (raw.startsWith('%5B') || raw.startsWith('%7B') || raw.includes('%22')) {
              raw = decodeURIComponent(raw);
            }
            items = raw ? JSON.parse(raw) : [];
          } else if (Array.isArray(raw)) {
            items = raw;
          }
        } catch (err) {
          console.warn('[ar-custom-lights] Failed to parse lights JSON:', err);
          items = [];
        }

        if (!Array.isArray(items)) items = [];

        items.forEach((item) => {
          if (!item) return;

          const color = new THREE_LIB.Color(item.color || '#ffffff');
          const intensity = item.intensity !== undefined ? Number(item.intensity) : 2.5;
          let light = null;
          let helper = null;
          let baseIntensity = intensity;
          let baseDecay = 0;
          let baseDistance = 0;

          switch (item.type) {
            case 'point': {
              // Exact 1:1 parity with createCustomLightsGroup in lightingHelper.js:
              // World-scale compensation for MindAR pixel coordinates is applied dynamically in syncLightWorldScale().
              baseDistance = (item.distance !== undefined && item.distance !== null && Number(item.distance) > 0)
                ? Number(item.distance)
                : 0;
              const userDecay = item.decay !== undefined ? Number(item.decay) : 1.0;
              baseDecay = userDecay > 1.2 ? 1.0 : Math.max(0, userDecay);
              baseIntensity = intensity * (userDecay >= 1.5 ? 2.5 : 1.5);

              light = new THREE_LIB.PointLight(color, baseIntensity, baseDistance, baseDecay);
              light.position.set(Number(item.posX ?? 0), Number(item.posY ?? 2), Number(item.posZ ?? 2));
              if (this.data.showHelpers && item.showHelper !== false) {
                helper = new THREE_LIB.PointLightHelper(light, 0.25, color);
                if (baseDistance > 0) {
                  const distGeo = new THREE_LIB.SphereGeometry(baseDistance, 16, 8);
                  const distMat = new THREE_LIB.MeshBasicMaterial({
                    color: color,
                    wireframe: true,
                    transparent: true,
                    opacity: 0.2,
                    depthWrite: false
                  });
                  const distSphere = new THREE_LIB.Mesh(distGeo, distMat);
                  distSphere.name = `DistanceSphere_${item.id}`;
                  helper.add(distSphere);
                }
              }
              break;
            }
            case 'spot': {
              baseDistance = (item.distance !== undefined && item.distance !== null && Number(item.distance) > 0)
                ? Number(item.distance)
                : 0;
              const angleRad = ((Number(item.angle || 45)) * Math.PI) / 180;
              const penumbra = item.penumbra !== undefined ? Number(item.penumbra) : 0.35;
              const userDecay = item.decay !== undefined ? Number(item.decay) : 1.0;
              baseDecay = userDecay > 1.2 ? 1.0 : Math.max(0, userDecay);
              baseIntensity = intensity * (userDecay >= 1.5 ? 2.5 : 1.5);

              light = new THREE_LIB.SpotLight(color, baseIntensity, baseDistance, angleRad, penumbra, baseDecay);
              light.position.set(Number(item.posX ?? 0), Number(item.posY ?? 2.5), Number(item.posZ ?? 2));
              light.target.position.set(Number(item.targetX ?? 0), Number(item.targetY ?? 0), Number(item.targetZ ?? 0));
              this.rootGroup.add(light.target);
              if (this.data.showHelpers && item.showHelper !== false) {
                helper = new THREE_LIB.SpotLightHelper(light, color);
              }
              break;
            }
            case 'directional': {
              baseIntensity = intensity;
              light = new THREE_LIB.DirectionalLight(color, intensity);
              light.position.set(Number(item.posX ?? 1.5), Number(item.posY ?? 3), Number(item.posZ ?? 2));
              light.target.position.set(Number(item.targetX ?? 0), Number(item.targetY ?? 0), Number(item.targetZ ?? 0));
              this.rootGroup.add(light.target);
              if (this.data.showHelpers && item.showHelper !== false) {
                helper = new THREE_LIB.DirectionalLightHelper(light, 0.4, color);
              }
              break;
            }
            case 'hemisphere': {
              baseIntensity = intensity;
              const groundColor = new THREE_LIB.Color(item.groundColor || '#1e293b');
              light = new THREE_LIB.HemisphereLight(color, groundColor, intensity);
              light.position.set(Number(item.posX ?? 0), Number(item.posY ?? 3), Number(item.posZ ?? 0));
              if (this.data.showHelpers && item.showHelper !== false) {
                helper = new THREE_LIB.HemisphereLightHelper(light, 0.4);
              }
              break;
            }
            default:
              break;
          }

          if (light) {
            light.name = item.name || `Light - ${item.type || 'Custom'}`;
            light.visible = item.visible !== false;
            light.castShadow = Boolean(item.castShadow);
            light.userData = {
              ...(item || {}),
              isCustomLight: true,
              lightId: item.id,
              __baseIntensity: baseIntensity,
              __baseDecay: baseDecay,
              __baseDistance: baseDistance,
              __origPos: light.position.clone()
            };

            this.rootGroup.add(light);
            this.customLightNodes.push(light);

            // Add Visual Glowing 3D Light Source Emitter / Bulb ONLY when showBulbs is explicitly enabled
            const shouldRenderBulb = (this.data.showBulbs === true) &&
              (item.showBulb !== false) &&
              (item.visible !== false);

            if (shouldRenderBulb) {
              const bulbGroup = new THREE_LIB.Group();
              bulbGroup.name = `Bulb_${item.id}`;

              const bulbSize = item.bulbSize !== undefined ? Number(item.bulbSize) : 0.06;
              const bulbEmissiveIntensity = item.bulbIntensity !== undefined
                ? Number(item.bulbIntensity)
                : (item.emissiveIntensity !== undefined ? Number(item.emissiveIntensity) : 3.0);

              const coreGeo = new THREE_LIB.SphereGeometry(bulbSize, 16, 16);
              const coreMat = new THREE_LIB.MeshStandardMaterial({
                color: color,
                emissive: color,
                emissiveIntensity: bulbEmissiveIntensity,
                roughness: 0.1,
                metalness: 0.2
              });
              bulbGroup.add(new THREE_LIB.Mesh(coreGeo, coreMat));

              // Halo aura
              const auraGeo = new THREE_LIB.SphereGeometry(bulbSize * 1.5, 16, 16);
              let auraMat;
              if (this.data.showHelpers) {
                auraMat = new THREE_LIB.MeshBasicMaterial({
                  color: color,
                  wireframe: true,
                  transparent: true,
                  opacity: 0.6
                });
              } else {
                auraMat = new THREE_LIB.MeshBasicMaterial({
                  color: color,
                  transparent: true,
                  opacity: 0.45,
                  blending: THREE_LIB.AdditiveBlending,
                  depthWrite: false,
                  side: THREE_LIB.DoubleSide
                });
              }
              bulbGroup.add(new THREE_LIB.Mesh(auraGeo, auraMat));
              bulbGroup.position.copy(light.position);
              bulbGroup.userData = {
                ...(item || {}),
                isCustomLight: true,
                lightId: item.id,
                lightRef: light
              };
              bulbGroup.traverse((child) => {
                child.userData = {
                  ...(item || {}),
                  isCustomLight: true,
                  lightId: item.id,
                  lightRef: light
                };
              });
              this.rootGroup.add(bulbGroup);
            }

            // Always add a Clickable 3D Anchor Mesh for raycasting and visual selection in editor mode
            const anchorGeo = new THREE_LIB.SphereGeometry(0.2, 16, 12);
            const anchorMat = new THREE_LIB.MeshBasicMaterial({
              color: color,
              wireframe: true,
              transparent: true,
              opacity: (this.data.showHelpers && item.showHelper !== false) ? 0.9 : 0.02,
              depthWrite: false
            });
            const anchorMesh = new THREE_LIB.Mesh(anchorGeo, anchorMat);
            anchorMesh.name = `LightAnchor_${item.id}`;
            anchorMesh.position.copy(light.position);
            anchorMesh.userData = {
              ...(item || {}),
              isCustomLight: true,
              lightId: item.id,
              lightRef: light
            };
            this.rootGroup.add(anchorMesh);

            if (helper) {
              helper.name = `LightHelper_${item.id}`;
              helper.userData = {
                ...(item || {}),
                isCustomLight: true,
                lightId: item.id,
                lightRef: light
              };
              helper.traverse((child) => {
                child.userData = {
                  ...(item || {}),
                  isCustomLight: true,
                  lightId: item.id,
                  lightRef: light
                };
              });
              this.rootGroup.add(helper);
              this.helpers.push(helper);
            }
          }
        });

        this.rootGroup.updateMatrixWorld(true);
        this.syncLightWorldScale();

        // Force scene model materials to recompile shaders to receive custom lights
        this.refreshSceneMaterials();
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('starwear-scene-objects-updated'));
        }
      },

      update: function (oldData) {
        if (oldData && (
          oldData.lights !== this.data.lights ||
          oldData.showHelpers !== this.data.showHelpers ||
          oldData.showBulbs !== this.data.showBulbs
        )) {
          this.rebuildLights();
        }
      },

      onTargetFound: function () {
        const targetEl = this.el.closest('#target-entity');
        if (targetEl && targetEl.object3D) {
          targetEl.object3D.visible = true;
          targetEl.object3D.matrixWorldNeedsUpdate = true;
          targetEl.object3D.updateMatrixWorld(true);
        }
        if (this.rootGroup) {
          this.rootGroup.visible = true;
          this.rootGroup.children.forEach((c) => {
            c.visible = c.userData?.visible !== false;
          });
          this.rootGroup.updateMatrixWorld(true);
          this.syncLightWorldScale();
        }
        this.refreshSceneMaterials();
      },

      tick: function () {
        if (!this.rootGroup) return;

        // Force ancestor target-entity (ONLY if this rig lives inside #target-entity)
        // to update its matrixWorld with MindAR's camera tracking
        const targetEl = this.el.closest('#target-entity');
        if (targetEl && targetEl.object3D) {
          if (targetEl.object3D.visible) {
            targetEl.object3D.matrixWorldNeedsUpdate = true;
            targetEl.object3D.updateMatrixWorld(true);
          }
        } else {
          this.rootGroup.updateMatrixWorld(true);
        }

        this.syncLightWorldScale();

        // Keep bulb and anchor positions synced with their light positions in case of gizmo movement
        for (let i = 0; i < this.rootGroup.children.length; i++) {
          const child = this.rootGroup.children[i];
          if (child.userData?.lightRef) {
            child.position.copy(child.userData.lightRef.position);
          }
        }

        for (let i = 0; i < this.helpers.length; i++) {
          if (this.helpers[i] && typeof this.helpers[i].update === 'function') {
            this.helpers[i].update();
          }
        }
      },

      remove: function () {
        const sceneEl = this.el?.sceneEl;
        document.removeEventListener('targetFound', this.onTargetFound, true);
        document.removeEventListener('model-loaded', this.refreshSceneMaterials, true);
        window.removeEventListener('starwear-model-loaded', this.refreshSceneMaterials);
        if (sceneEl) {
          sceneEl.removeEventListener('targetFound', this.onTargetFound);
          sceneEl.removeEventListener('model-loaded', this.refreshSceneMaterials);
        }
        if (this.el && this.el.parentEl) {
          this.el.parentEl.removeEventListener('targetFound', this.onTargetFound);
        }

        if (this.rootGroup) {
          while (this.rootGroup.children.length > 0) {
            const child = this.rootGroup.children[0];
            this.rootGroup.remove(child);
            if (child.dispose) child.dispose();
            if (child.geometry) child.geometry.dispose();
            if (child.material) {
              if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
              else child.material.dispose();
            }
          }
          if (this.el && typeof this.el.removeObject3D === 'function') {
            this.el.removeObject3D('lightsRoot');
          }
          this.rootGroup = null;
          this.helpers = [];
          this.customLightNodes = [];
        }

        if (sceneEl?.object3D) {
          requestAnimationFrame(() => {
            if (sceneEl.renderer?.renderLists?.dispose) {
              try { sceneEl.renderer.renderLists.dispose(); } catch { /* ignore */ }
            }
            sceneEl.object3D.traverse((node) => {
              if (node.isMesh && node.material) {
                const mats = Array.isArray(node.material) ? node.material : [node.material];
                mats.forEach((m) => {
                  if (m) m.needsUpdate = true;
                });
              }
            });
          });
        }
      }
    });
  }

  // =========================================================================
  // 16. UNIFIED 3D ANIMATION SYSTEM COMPONENT (ar-animation-system)
  // Connects AnimationManager directly to A-Frame's render loop in both
  // ARTest Studio and live ARExperience (scanned marker & 3D preview).
  // =========================================================================
  if (typeof AFRAME !== 'undefined' && !AFRAME.components['ar-animation-system']) {
    AFRAME.registerComponent('ar-animation-system', {
      schema: {
        config: { type: 'string', default: '' },
        scopeId: { type: 'string', default: '' },
        autoPlay: { type: 'boolean', default: false },
        instanceId: { type: 'string', default: 'primary' }
      },

      init: function () {
        const THREE_LIB = (typeof window !== 'undefined' && window.AFRAME && window.AFRAME.THREE)
          ? window.AFRAME.THREE
          : THREE;

        this.manager = new AnimationManager({ THREE_LIB, isPlaying: Boolean(this.data.autoPlay) });
        this._lastConfigStr = '';
        this._scanTimer = 0;

        if (typeof window !== 'undefined') {
          window.__starwearAnimationManagers = window.__starwearAnimationManagers || {};
          window.__starwearAnimationManagers[this.data.instanceId || 'primary'] = this.manager;
          window.__starwearAnimationManager = this.manager;
          window.dispatchEvent(new CustomEvent('starwear-animation-manager-ready', {
            detail: { manager: this.manager, instanceId: this.data.instanceId || 'primary' }
          }));
        }

        this.syncSceneTargets = this.syncSceneTargets.bind(this);
        // Zero-frame-lag sync: keep all surface-scatter layers glued to their Host Target Surface
        // whenever any animation plays, scrubs, resets, or evaluates!
        this._unsubPostEval = this.manager.onPostEvaluate(() => {
          syncAllSceneScatterLayers(this.getScopeRoot());
        });
        this.onModelLoaded = () => {
          this.syncSceneTargets();
        };
        this.onTargetFound = () => {
          this.syncSceneTargets();
          const applyGov = () => {
            if (!this.manager) return;
            applyInteractionGovernanceToAnimationManager(this.manager, this._interactionsGraph || null, {
              autoPlayAllowed: Boolean(this.data.autoPlay && this.manager.autoPlayOnMarker !== false),
              userPaused: Boolean(this._userPausedInAR)
            });
          };
          // Deferred re-sync after MindAR writes target matrix & child entities become visible
          requestAnimationFrame(() => {
            this.syncSceneTargets();
            applyGov();
          });
          applyGov();
        };

        const sceneEl = this.el.sceneEl;
        if (sceneEl) {
          sceneEl.addEventListener('model-loaded', this.onModelLoaded);
          sceneEl.addEventListener('custom-model-loaded', this.onModelLoaded);
          sceneEl.addEventListener('targetFound', this.onTargetFound);
        }
        // MindAR dispatches non-bubbling targetFound on #target-entity — listen in capture phase on document!
        if (typeof document !== 'undefined') {
          document.addEventListener('targetFound', this.onTargetFound, true);
        }
        if (typeof window !== 'undefined') {
          window.addEventListener('starwear-custom-model-loaded', this.onModelLoaded);
          window.addEventListener('starwear-scene-objects-updated', this.onModelLoaded);
        }

        this.applyConfigString(this.data.config);
        this.syncSceneTargets();
        setTimeout(() => this.syncSceneTargets(), 350);
        setTimeout(() => this.syncSceneTargets(), 1000);
      },

      applyConfigObject: function (parsedObj) {
        if (!this.manager || !parsedObj || typeof parsedObj !== 'object') return;
        let sig = '';
        try {
          sig = JSON.stringify(parsedObj);
        } catch {
          return;
        }
        if (!sig || sig === this._lastConfigObjSig) return;
        this._lastConfigObjSig = sig;
        this.manager.importStateJSON(parsedObj);
        this.syncSceneTargets();
        if (this.data.instanceId === 'arexperience' && typeof this.manager.ensureForwardPlayback === 'function') {
          this.manager.ensureForwardPlayback();
        }
        applyInteractionGovernanceToAnimationManager(this.manager, this._interactionsGraph || null, {
          autoPlayAllowed: Boolean(this.data.autoPlay && parsedObj.autoPlayOnMarker !== false),
          userPaused: Boolean(this._userPausedInAR)
        });
      },

      setInteractionGraph: function (graph) {
        this._interactionsGraph = graph || null;
        if (this.manager) {
          applyInteractionGovernanceToAnimationManager(this.manager, this._interactionsGraph, {
            autoPlayAllowed: Boolean(this.data.autoPlay && this.manager.autoPlayOnMarker !== false),
            userPaused: Boolean(this._userPausedInAR)
          });
        }
      },

      setGroups: function (groupsArray) {
        if (!Array.isArray(groupsArray)) {
          this._groups = [];
        } else {
          this._groups = groupsArray;
        }
        this.syncSceneTargets();
      },

      applyConfigString: function (rawConfig) {
        if (!rawConfig || rawConfig === this._lastConfigStr) return;
        this._lastConfigStr = rawConfig;
        try {
          let decoded = rawConfig;
          if (decoded.startsWith('%7B') || decoded.includes('%22')) {
            decoded = decodeURIComponent(decoded);
          }
          const parsed = JSON.parse(decoded);
          if (parsed && typeof parsed === 'object') {
            this.applyConfigObject(parsed);
          }
        } catch (err) {
          console.warn('[ar-animation-system] Failed to parse config:', err);
        }
      },

      getScopeRoot: function () {
        if (this.data.scopeId) {
          const scoped = document.getElementById(this.data.scopeId);
          if (scoped) return scoped;
        }
        return this.el.sceneEl || document;
      },

      syncSceneTargets: function () {
        if (!this.manager) return;
        const THREE_LIB = (typeof window !== 'undefined' && window.AFRAME && window.AFRAME.THREE)
          ? window.AFRAME.THREE
          : THREE;
        const scope = this.getScopeRoot();
        if (!scope || typeof scope.querySelectorAll !== 'function') return;

        const validKeys = new Set();

        // 1. Primary GLTF model (#ar-model, #preview-model, #ar-model-preview, #ar-model-forced) + its Sub-Mesh Parts
        const primaryEl =
          scope.querySelector('#ar-model, #preview-model, #ar-model-preview, #ar-model-forced') ||
          scope.querySelector('a-gltf-model');
        if (primaryEl) {
          const meshObj = primaryEl.getObject3D?.('mesh') || primaryEl.object3D;
          if (meshObj) {
            validKeys.add('model');
            const embedded = Array.isArray(meshObj.animations) ? meshObj.animations : [];
            // Register on entity object3D for transform tracks, or meshObj if it has skeletal/embedded clips
            const animRoot = embedded.length > 0 ? meshObj : primaryEl.object3D;
            this.manager.registerObject('model', animRoot, {
              name: 'Primary 3D Model',
              type: 'model',
              embeddedClips: embedded,
              THREE_LIB
            });

            // Register individual sub-meshes inside the primary model so users can animate specific parts
            const rawModelMesh = primaryEl.getObject3D?.('mesh');
            if (rawModelMesh && typeof rawModelMesh.traverse === 'function') {
              let meshIndex = 0;
              const usedNames = new Map();
              rawModelMesh.traverse((node) => {
                if (!node.isMesh || node.userData?.isHelper || node.userData?.isGizmo) return;
                meshIndex++;
                if (meshIndex > 60) return; // Keep large CAD models responsive
                const baseName = (node.name && node.name.trim()) ? node.name.trim() : `Part_${meshIndex}`;
                const seenCount = usedNames.get(baseName) || 0;
                usedNames.set(baseName, seenCount + 1);
                const stableKey = seenCount === 0 ? baseName : `${baseName}__${seenCount + 1}`;
                const key = `mesh:${stableKey}`;
                validKeys.add(key);
                this.manager.registerObject(key, node, {
                  name: baseName,
                  type: 'mesh',
                  meshUuid: node.uuid,
                  THREE_LIB
                });
              });
            }
          }
        }

        // 2. Studio Shapes & Procedural Geometries
        scope.querySelectorAll('[ar-additional-geometries]').forEach((el) => {
          const root = el.getObject3D?.('additionalGeometriesRoot') || el.components?.['ar-additional-geometries']?.rootGroup;
          if (root && Array.isArray(root.children)) {
            root.children.forEach((mesh) => {
              const id = mesh.userData?.geometryId;
              if (!id) return;
              const key = `geometry:${id}`;
              validKeys.add(key);
              const friendlyType = mesh.userData?.type
                ? String(mesh.userData.type).replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
                : 'Shape';
              this.manager.registerObject(key, mesh, {
                name: mesh.userData?.name || mesh.userData?.label || friendlyType || mesh.name || 'Shape',
                type: 'geometry',
                THREE_LIB
              });
            });
          }
        });

        // 3. External Imported Custom Models (with embedded GLTF skeletal & morph clips!)
        scope.querySelectorAll('[ar-custom-models]').forEach((el) => {
          const root = el.getObject3D?.('customModelsRoot') || el.components?.['ar-custom-models']?.rootGroup;
          if (root && Array.isArray(root.children)) {
            root.children.forEach((wrapper) => {
              const id = wrapper.userData?.modelId;
              if (!id) return;
              const key = `customModel:${id}`;
              validKeys.add(key);
              const embedded = Array.isArray(wrapper.userData?.animations)
                ? wrapper.userData.animations
                : (Array.isArray(wrapper.animations) ? wrapper.animations : []);
              this.manager.registerObject(key, wrapper, {
                name: wrapper.userData?.name || wrapper.name || 'External Model',
                type: 'customModel',
                embeddedClips: embedded,
                THREE_LIB
              });
            });
          }
        });

        // 4. Custom 3D Extruded Typography Texts
        scope.querySelectorAll('[ar-3d-texts]').forEach((el) => {
          const root = el.getObject3D?.('texts3DRoot') || el.components?.['ar-3d-texts']?.rootGroup;
          if (root && Array.isArray(root.children)) {
            root.children.forEach((mesh) => {
              const id = mesh.userData?.textId;
              if (!id) return;
              const key = `text3d:${id}`;
              validKeys.add(key);
              this.manager.registerObject(key, mesh, {
                name: mesh.userData?.name || mesh.userData?.text || mesh.name || '3D Text',
                type: 'text3d',
                THREE_LIB
              });
            });
          }
        });

        // 5. Custom Scene Lights (Point, Spot, Directional, Hemisphere)
        scope.querySelectorAll('[ar-custom-lights]').forEach((el) => {
          const comp = el.components?.['ar-custom-lights'];
          const lightNodes = Array.isArray(comp?.customLightNodes) ? comp.customLightNodes : [];
          lightNodes.forEach((light) => {
            const id = light?.userData?.lightId;
            if (!id) return;
            const key = `light:${id}`;
            validKeys.add(key);
            this.manager.registerObject(key, light, {
              name: light.userData?.name || light.name || 'Custom Light',
              type: 'light',
              THREE_LIB
            });
          });
        });

        // 6. Surface Scatter / Foliage Layers
        scope.querySelectorAll('[surface-scatter]').forEach((el) => {
          const scatterComp = el.components?.['surface-scatter'];
          const layerId = el.getAttribute('data-layer-id') || scatterComp?.data?.layerId || 'default';
          const obj = el.object3D;
          if (!obj) return;
          const key = `scatterLayer:${layerId}`;
          validKeys.add(key);
          const proto = scatterComp?.data?.prototype || 'Scatter';
          const displayName = `Scatter: ${String(proto).charAt(0).toUpperCase() + String(proto).slice(1)}`;
          this.manager.registerObject(key, obj, {
            name: displayName,
            type: 'scatterLayer',
            THREE_LIB
          });
        });

        // 7. AR Portal / Virtual Window
        const portalEl = scope.querySelector('[ar-portal]');
        if (portalEl) {
          const portalObj = portalEl.getObject3D?.('portalRoot') || portalEl.object3D;
          if (portalObj && portalEl.components?.['ar-portal']?.data?.enabled !== false) {
            validKeys.add('portal');
            this.manager.registerObject('portal', portalObj, {
              name: 'AR Portal',
              type: 'portal',
              THREE_LIB
            });
          }
        }

        // 8. Standalone AR Particle System
        const particlesEl = scope.querySelector('[ar-particle-system]');
        if (particlesEl) {
          const particlesObj = particlesEl.getObject3D?.('particleSystemRoot') || particlesEl.object3D;
          if (particlesObj && particlesEl.components?.['ar-particle-system']?.data?.enabled !== false) {
            validKeys.add('particles');
            this.manager.registerObject('particles', particlesObj, {
              name: 'Particle System',
              type: 'particles',
              THREE_LIB
            });
          }
        }

        // 9. Live 3D Website Layer
        const websiteEl = scope.querySelector('[ar-website-layer]');
        if (websiteEl) {
          const webObj = websiteEl.getObject3D?.('websiteLayerRoot') || websiteEl.object3D;
          if (webObj && websiteEl.components?.['ar-website-layer']?.data?.enabled !== false) {
            validKeys.add('websiteLayer');
            this.manager.registerObject('websiteLayer', webObj, {
              name: '3D Website Layer',
              type: 'websiteLayer',
              THREE_LIB
            });
          }
        }

        // 10. Scene Groups (first-class animated group pivots propagating to all member objects)
        const groupsList = Array.isArray(this._groups)
          ? this._groups
          : (typeof window !== 'undefined' && Array.isArray(window.__starwearSceneGroups)
            ? window.__starwearSceneGroups
            : []);

        groupsList.forEach((grp) => {
          if (!grp || !grp.id) return;
          const rawMembers = Array.isArray(grp.itemIds)
            ? grp.itemIds
            : (Array.isArray(grp.members) ? grp.members : []);
          const memberKeys = [];
          rawMembers.forEach((item) => {
            if (!item) return;
            if (item.type === 'model') memberKeys.push('model');
            else if (item.type === 'geometry' && item.id) memberKeys.push(`geometry:${item.id}`);
            else if (item.type === 'customModel' && item.id) memberKeys.push(`customModel:${item.id}`);
            else if (item.type === 'text3d' && item.id) memberKeys.push(`text3d:${item.id}`);
            else if (item.type === 'light' && item.id) memberKeys.push(`light:${item.id}`);
            else if (item.type === 'scatterLayer' && item.id) memberKeys.push(`scatterLayer:${item.id}`);
            else if (item.type === 'mesh' && item.id) {
              // Match registered sub-mesh by uuid or name
              this.manager.targets.forEach((entry, k) => {
                if (entry.type === 'mesh' && (entry.meshUuid === item.id || entry.name === item.id)) {
                  memberKeys.push(k);
                }
              });
            }
          });
          const key = `group:${grp.id}`;
          validKeys.add(key);
          this.manager.registerGroup(grp, memberKeys, {
            THREE_LIB,
            scopeObject: scope?.object3D || null
          });
        });

        // 11. Armature Rigs (skeletal bone hierarchies mounted in the scene graph)
        const rigSearchRoots = [];
        if (scope.object3D) rigSearchRoots.push(scope.object3D);
        if (this.el?.sceneEl?.object3D && this.el.sceneEl.object3D !== scope.object3D) {
          rigSearchRoots.push(this.el.sceneEl.object3D);
        }
        rigSearchRoots.forEach((searchRoot) => {
          if (typeof searchRoot.traverse !== 'function') return;
          searchRoot.traverse((node) => {
            if (!node?.userData?.isArmatureRoot || !node.userData.armatureId) return;
            const key = `armature:${node.userData.armatureId}`;
            validKeys.add(key);
            this.manager.registerObject(key, node, {
              name: node.name || 'Armature Rig',
              type: 'armature',
              THREE_LIB
            });
          });
        });
        // Preserve any already-registered armature whose rootGroup is still mounted
        this.manager.targets.forEach((entry, key) => {
          if (entry?.type === 'armature' && entry.object?.parent) {
            validKeys.add(key);
          }
        });

        // Clean up deleted objects (preserving clips to pendingConfigs during scope switches/rebuilds)
        this.manager.pruneTargets(validKeys, { preserveToPending: Boolean(this.data.scopeId) });

        // Apply interaction & timeline governance (only ungated timeline clips auto-play; trigger-governed clips wait!)
        applyInteractionGovernanceToAnimationManager(this.manager, this._interactionsGraph || null, {
          autoPlayAllowed: Boolean(this.data.autoPlay && this.manager.autoPlayOnMarker !== false),
          userPaused: Boolean(this._userPausedInAR)
        });
      },

      update: function (oldData) {
        if (!oldData || oldData.config !== this.data.config) {
          this.applyConfigString(this.data.config);
        }
        if (oldData && oldData.scopeId !== this.data.scopeId) {
          this.syncSceneTargets();
        }
      },

      tick: function (time, timeDelta) {
        if (!this.manager) return;
        this._scanTimer += (timeDelta || 16);
        if (this._scanTimer >= 750) {
          this._scanTimer = 0;
          this.syncSceneTargets();
        }
        this.manager.update((timeDelta || 16) / 1000);
      },

      remove: function () {
        const sceneEl = this.el.sceneEl;
        if (sceneEl) {
          sceneEl.removeEventListener('model-loaded', this.onModelLoaded);
          sceneEl.removeEventListener('custom-model-loaded', this.onModelLoaded);
          sceneEl.removeEventListener('targetFound', this.onTargetFound);
        }
        if (typeof document !== 'undefined') {
          document.removeEventListener('targetFound', this.onTargetFound, true);
        }
        if (typeof window !== 'undefined') {
          window.removeEventListener('starwear-custom-model-loaded', this.onModelLoaded);
          window.removeEventListener('starwear-scene-objects-updated', this.onModelLoaded);
          if (window.__starwearAnimationManager === this.manager) {
            window.__starwearAnimationManager = null;
          }
          if (window.__starwearAnimationManagers?.[this.data.instanceId || 'primary'] === this.manager) {
            delete window.__starwearAnimationManagers[this.data.instanceId || 'primary'];
          }
        }
        if (this._unsubPostEval) {
          this._unsubPostEval();
          this._unsubPostEval = null;
        }
        if (this.manager) {
          this.manager.dispose();
          this.manager = null;
        }
      }
    });
  }
