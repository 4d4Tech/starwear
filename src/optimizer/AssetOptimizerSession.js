// src/optimizer/AssetOptimizerSession.js
// Non-destructive Optimization Session Manager:
// - Snapshots original geometries/materials/visibility before any change
// - Runs Web Worker mesh decimation, texture optimization, material dedup, static merge, and 3-tier LODs
// - Supports live Preview Optimized toggle, Wireframe topology inspection, LOD distance scrub, Revert, and Atomic Undo/Redo Commit!

import * as THREE from 'three';
import {
  SceneMetricsCollector,
  MATERIAL_TEXTURE_SLOTS,
  collectTargetMeshes,
  getGeometryTriVertCounts,
  getTextureDimensions,
  estimateTextureVramBytes
} from './SceneMetricsCollector.js';
import {
  simplifyBufferGeometry,
  assignGeometryPreservingSkin,
  cancelActiveSimplificationJobs
} from './MeshSimplifier.js';
import { optimizeTexturesForMeshes, optimizeSingleTexture } from './TextureOptimizer.js';
import {
  formatCompactCount,
  formatMB,
  formatSavedPct
} from './budgetPresets.js';
import {
  buildOptimizedMaterialsForMeshes,
  buildStaticMergedMeshes
} from './MaterialDrawCallOptimizer.js';
import {
  buildLODForMesh,
  applyLodDistancePreview,
  DEFAULT_LOD_TIERS
} from './LODBuilder.js';

function safeDisposeGeometry(geom) {
  if (!geom || typeof geom.dispose !== 'function') return;
  try { geom.dispose(); } catch { /* ignore */ }
}

function safeDisposeTexture(tex) {
  if (!tex || typeof tex.dispose !== 'function') return;
  try { tex.dispose(); } catch { /* ignore */ }
}

function safeDisposeMaterial(mat) {
  if (!mat) return;
  const arr = Array.isArray(mat) ? mat : [mat];
  arr.forEach((m) => {
    if (m && typeof m.dispose === 'function') {
      try { m.dispose(); } catch { /* ignore */ }
    }
  });
}

export class AssetOptimizerSession {
  constructor() {
    this._collector = new SceneMetricsCollector();
    this._abortController = null;
    this._state = null; // Active built optimization bundle
    this._isPreviewing = false;
    this._wireframeOverlay = false;
    this._wireframeBackup = new Map(); // materialUuid -> originalWireframeBool
    this._lodPreviewDistance = null;
    this._meshOriginals = new Map(); // meshUuid -> { mesh, geometry, material, visible, parent, activeLod, originalTriangles, badge, lastAction }
    this._textureOriginals = new Map(); // sourceKey -> { originalTexture, currentTexture, bindings, beforeWidth, beforeHeight, beforeVramBytes, badge, lastAction }
  }

  /**
   * Returns a plain snapshot map of all individually optimized assets (`{ [assetKey]: { action, badge, originalSummary } }`).
   */
  getOptimizedAssetSnapshot() {
    const out = {};
    this._meshOriginals.forEach((rec, key) => {
      if (rec.badge) {
        out[key] = {
          kind: 'mesh',
          action: rec.lastAction,
          badge: rec.badge,
          originalTriangles: rec.originalTriangles,
          hasLod: Boolean(rec.activeLod && rec.activeLod.parent)
        };
      }
    });
    this._textureOriginals.forEach((rec, key) => {
      if (rec.badge) {
        out[key] = {
          kind: 'texture',
          action: rec.lastAction,
          badge: rec.badge,
          beforeWidth: rec.beforeWidth,
          beforeHeight: rec.beforeHeight,
          beforeVramBytes: rec.beforeVramBytes
        };
      }
    });
    return out;
  }

  /**
   * Performs a granular, undoable optimization action on a single mesh asset.
   * Always reads from the pristine original geometry when re-decimating so repeated tweaks never compound artifacts.
   */
  async optimizeSingleMesh(sceneObj, targetMesh, action, options = {}, { THREE_LIB = THREE } = {}) {
    if (!targetMesh || !targetMesh.isMesh) return null;

    // If user clicked a mesh that is currently a child of a per-mesh LOD, resolve back to its source mesh
    let mesh = targetMesh;
    const lodSourceUuid = targetMesh.parent?.isLOD ? targetMesh.parent.userData?.__sourceMeshUuid : null;
    if (lodSourceUuid && this._meshOriginals.has(lodSourceUuid)) {
      mesh = this._meshOriginals.get(lodSourceUuid).mesh;
    }

    // Record pristine original state once
    if (!this._meshOriginals.has(mesh.uuid)) {
      const { triangles } = getGeometryTriVertCounts(mesh.geometry);
      this._meshOriginals.set(mesh.uuid, {
        mesh,
        geometry: mesh.geometry,
        material: mesh.material,
        visible: mesh.visible,
        parent: mesh.parent,
        activeLod: null,
        originalTriangles: triangles,
        badge: null,
        lastAction: null
      });
    }
    const rec = this._meshOriginals.get(mesh.uuid);
    const meshName = mesh.name || 'Mesh';

    if (action === 'wireframe') {
      const activeObj = rec.activeLod?.parent ? rec.activeLod : mesh;
      const mats = [];
      activeObj.traverse((node) => {
        if (node.isMesh && node.material) {
          const list = Array.isArray(node.material) ? node.material : [node.material];
          list.forEach((m) => { if (m && m.wireframe !== undefined) mats.push(m); });
        }
      });
      const nextWireframe = !mats.some((m) => m.wireframe);
      mats.forEach((m) => {
        m.wireframe = nextWireframe;
        m.needsUpdate = true;
      });
      return {
        assetKey: mesh.uuid,
        action: 'wireframe',
        wireframe: nextWireframe,
        message: `${meshName}: Wireframe ${nextWireframe ? 'ON' : 'OFF'}`,
        cmd: null
      };
    }

    if (action === 'visibility') {
      const targetNode = rec.activeLod?.parent ? rec.activeLod : mesh;
      const prevVisible = targetNode.visible;
      const nextVisible = !prevVisible;
      const prevBadge = rec.badge;
      const prevAction = rec.lastAction;

      const apply = (vis, badge, act) => {
        targetNode.visible = vis;
        rec.badge = badge;
        rec.lastAction = act;
      };
      const nextBadge = nextVisible ? prevBadge : 'Hidden';
      apply(nextVisible, nextBadge, nextVisible ? prevAction : 'visibility');

      return {
        assetKey: mesh.uuid,
        action: 'visibility',
        message: `${meshName}: ${nextVisible ? 'Shown' : 'Hidden'}`,
        cmd: {
          undo: () => apply(prevVisible, prevBadge, prevAction),
          redo: () => apply(nextVisible, nextBadge, nextVisible ? prevAction : 'visibility'),
          dispose: () => {}
        }
      };
    }

    if (action === 'revert') {
      const prevGeom = mesh.geometry;
      const prevMat = mesh.material;
      const prevVisible = mesh.visible;
      const prevLod = rec.activeLod;
      const prevLodParent = prevLod?.parent || null;
      const prevBadge = rec.badge;
      const prevAction = rec.lastAction;

      const applyRevert = () => {
        if (prevLod && prevLod.parent) prevLod.parent.remove(prevLod);
        rec.activeLod = null;
        assignGeometryPreservingSkin(mesh, rec.geometry);
        mesh.material = rec.material;
        mesh.visible = rec.visible;
        rec.badge = null;
        rec.lastAction = null;
      };

      const applyRestore = () => {
        if (prevLod && prevLodParent) {
          prevLodParent.add(prevLod);
          mesh.visible = false;
          rec.activeLod = prevLod;
        } else {
          assignGeometryPreservingSkin(mesh, prevGeom);
          mesh.material = prevMat;
          mesh.visible = prevVisible;
        }
        rec.badge = prevBadge;
        rec.lastAction = prevAction;
      };

      applyRevert();
      return {
        assetKey: mesh.uuid,
        action: 'revert',
        message: `Reverted "${meshName}" to original (${formatCompactCount(rec.originalTriangles)} tris)`,
        cmd: { undo: applyRestore, redo: applyRevert, dispose: () => {} }
      };
    }

    if (action === 'decimate') {
      const targetRatio = Math.max(0.05, Math.min(0.99, Number(options.targetRatio ?? 0.5)));
      const preserveUvSeams = options.preserveUvSeams !== false;
      const { triangles: beforeTris } = getGeometryTriVertCounts(mesh.geometry);

      // Always decimate from the pristine original geometry so repeated slider tweaks stay crisp
      const simplified = await simplifyBufferGeometry(rec.geometry, {
        targetRatio,
        preserveUvSeams
      }, THREE_LIB);

      if (!simplified) {
        return {
          assetKey: mesh.uuid,
          action: 'decimate',
          unchanged: true,
          message: `"${meshName}" is already at minimum polygon count.`,
          cmd: null
        };
      }

      const { triangles: afterTris } = getGeometryTriVertCounts(simplified);
      const prevGeom = mesh.geometry;
      const prevVisible = mesh.visible;
      const prevLod = rec.activeLod;
      const prevLodParent = prevLod?.parent || null;
      const prevBadge = rec.badge;
      const prevAction = rec.lastAction;
      const nextBadge = `${Math.round(targetRatio * 100)}%`;

      const applyNew = () => {
        if (prevLod && prevLod.parent) prevLod.parent.remove(prevLod);
        rec.activeLod = null;
        mesh.visible = true;
        assignGeometryPreservingSkin(mesh, simplified);
        rec.badge = nextBadge;
        rec.lastAction = 'decimate';
      };

      const applyOld = () => {
        if (prevLod && prevLodParent) {
          prevLodParent.add(prevLod);
          mesh.visible = false;
          rec.activeLod = prevLod;
        } else {
          assignGeometryPreservingSkin(mesh, prevGeom);
          mesh.visible = prevVisible;
        }
        rec.badge = prevBadge;
        rec.lastAction = prevAction;
      };

      applyNew();
      const savedStr = formatSavedPct(rec.originalTriangles, afterTris);
      return {
        assetKey: mesh.uuid,
        action: 'decimate',
        beforeTris,
        afterTris,
        message: `${meshName}: ${formatCompactCount(beforeTris)} → ${formatCompactCount(afterTris)} tris (${savedStr})`,
        cmd: {
          undo: applyOld,
          redo: applyNew,
          dispose: () => safeDisposeGeometry(simplified)
        }
      };
    }

    if (action === 'lod') {
      const lod1Dist = Number(options.lod1Dist ?? 15) || 15;
      const lod2Dist = Number(options.lod2Dist ?? 40) || 40;
      const tiers = [
        { label: 'LOD0', ratio: 1.0, distance: 0 },
        { label: 'LOD1', ratio: 0.5, distance: lod1Dist },
        { label: 'LOD2', ratio: 0.2, distance: lod2Dist }
      ];
      const lodEntry = await buildLODForMesh(mesh, {
        tiers,
        baseGeometry: mesh.geometry,
        materialOverride: mesh.material,
        preserveUvSeams: options.preserveUvSeams !== false
      }, THREE_LIB);

      if (!lodEntry || !lodEntry.parent) {
        return {
          assetKey: mesh.uuid,
          action: 'lod',
          unchanged: true,
          message: `"${meshName}" has too few triangles for 3-Tier LOD.`,
          cmd: null
        };
      }

      const prevLod = rec.activeLod;
      const prevLodParent = prevLod?.parent || null;
      const prevVisible = mesh.visible;
      const prevBadge = rec.badge;
      const prevAction = rec.lastAction;

      const applyLod = () => {
        if (prevLod && prevLod.parent) prevLod.parent.remove(prevLod);
        mesh.visible = false;
        lodEntry.parent.add(lodEntry.lod);
        lodEntry.parent.updateMatrixWorld(true);
        rec.activeLod = lodEntry.lod;
        rec.badge = '3-LOD';
        rec.lastAction = 'lod';
      };

      const revertLod = () => {
        if (lodEntry.lod.parent) lodEntry.lod.parent.remove(lodEntry.lod);
        if (prevLod && prevLodParent) {
          prevLodParent.add(prevLod);
          mesh.visible = false;
          rec.activeLod = prevLod;
        } else {
          mesh.visible = prevVisible;
          rec.activeLod = null;
        }
        rec.badge = prevBadge;
        rec.lastAction = prevAction;
      };

      applyLod();
      const tierSummary = lodEntry.tierStats.map((t) => `${t.label}:${formatCompactCount(t.triangles)}`).join(' / ');
      return {
        assetKey: mesh.uuid,
        action: 'lod',
        message: `${meshName}: Generated 3-Tier LOD (${tierSummary})`,
        cmd: {
          undo: revertLod,
          redo: applyLod,
          dispose: () => {
            if (lodEntry.lod.parent) lodEntry.lod.parent.remove(lodEntry.lod);
            lodEntry.createdGeometries.forEach(safeDisposeGeometry);
          }
        }
      };
    }

    if (action === 'textures') {
      const maxTextureSize = Number(options.maxTextureSize ?? 512) || 512;
      const format = options.format || 'webp';
      const quality = Number(options.quality ?? 0.85) || 0.85;

      const texResult = await optimizeTexturesForMeshes([mesh], {
        maxTextureSize,
        format,
        quality,
        snapToPOT: true,
        deduplicate: true
      }, THREE_LIB);

      if (!texResult || texResult.textureMap.size === 0) {
        return {
          assetKey: mesh.uuid,
          action: 'textures',
          unchanged: true,
          message: `"${meshName}" textures are already at or below ${maxTextureSize}px.`,
          cmd: null
        };
      }

      const matResult = buildOptimizedMaterialsForMeshes([mesh], {
        deduplicate: false,
        textureMap: texResult.textureMap
      });
      const nextMat = matResult.meshMaterialMap.get(mesh.uuid);
      if (!nextMat) {
        texResult.createdTextures.forEach(safeDisposeTexture);
        return null;
      }

      const prevMat = mesh.material;
      const prevBadge = rec.badge;
      const prevAction = rec.lastAction;
      const nextBadge = `Tex ${maxTextureSize}px`;

      const applyTex = () => {
        mesh.material = nextMat;
        if (rec.activeLod) {
          rec.activeLod.levels.forEach((lvl) => {
            if (lvl?.object?.isMesh) lvl.object.material = nextMat;
          });
        }
        rec.badge = nextBadge;
        rec.lastAction = 'textures';
      };

      const revertTex = () => {
        mesh.material = prevMat;
        if (rec.activeLod) {
          rec.activeLod.levels.forEach((lvl) => {
            if (lvl?.object?.isMesh) lvl.object.material = prevMat;
          });
        }
        rec.badge = prevBadge;
        rec.lastAction = prevAction;
      };

      applyTex();
      const savedVram = formatSavedPct(texResult.stats.originalVramBytes, texResult.stats.optimizedVramBytes);
      return {
        assetKey: mesh.uuid,
        action: 'textures',
        message: `${meshName} textures: ${formatMB(texResult.stats.originalVramBytes)} → ${formatMB(texResult.stats.optimizedVramBytes)} (${savedVram})`,
        cmd: {
          undo: revertTex,
          redo: applyTex,
          dispose: () => {
            texResult.createdTextures.forEach(safeDisposeTexture);
            matResult.createdMaterials.forEach(safeDisposeMaterial);
          }
        }
      };
    }

    return null;
  }

  /**
   * Performs a granular, undoable optimization action on a single texture asset across all materials using it.
   * Always resamples from the stored pristine original texture so repeated resizes never double-compress.
   */
  async optimizeSingleTextureAsset(sceneObj, targetTex, action, options = {}, { THREE_LIB = THREE } = {}) {
    if (!sceneObj || !targetTex) return null;

    const sourceKey = targetTex.userData?.__sourceTextureKey || targetTex.uuid;

    // Collect every material + slot currently referencing this texture in the scene
    const findBindings = (texToMatch) => {
      const bindings = [];
      const seenPairs = new Set();
      sceneObj.traverse((node) => {
        if (!node.isMesh || !node.material) return;
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        mats.forEach((mat) => {
          if (!mat) return;
          MATERIAL_TEXTURE_SLOTS.forEach((slot) => {
            const t = mat[slot];
            if (!t) return;
            const tKey = t.userData?.__sourceTextureKey || t.uuid;
            if (t === texToMatch || t.uuid === texToMatch.uuid || tKey === sourceKey) {
              const pairId = `${mat.uuid}:${slot}`;
              if (!seenPairs.has(pairId)) {
                seenPairs.add(pairId);
                bindings.push({ material: mat, slot });
              }
            }
          });
        });
      });
      return bindings;
    };

    if (!this._textureOriginals.has(sourceKey)) {
      const { width, height } = getTextureDimensions(targetTex);
      const beforeVramBytes = estimateTextureVramBytes(targetTex);
      this._textureOriginals.set(sourceKey, {
        originalTexture: targetTex,
        currentTexture: targetTex,
        bindings: findBindings(targetTex),
        beforeWidth: width,
        beforeHeight: height,
        beforeVramBytes,
        badge: null,
        lastAction: null
      });
    } else {
      // Refresh bindings in case new meshes/cloned materials now reference this texture
      const rec = this._textureOriginals.get(sourceKey);
      const liveBindings = findBindings(rec.currentTexture || targetTex);
      if (liveBindings.length > 0) {
        const existingIds = new Set(rec.bindings.map((b) => `${b.material.uuid}:${b.slot}`));
        liveBindings.forEach((b) => {
          const id = `${b.material.uuid}:${b.slot}`;
          if (!existingIds.has(id)) rec.bindings.push(b);
        });
      }
    }

    const rec = this._textureOriginals.get(sourceKey);
    const texName = targetTex.name || rec.bindings[0]?.slot || 'Texture';
    if (!rec.bindings || rec.bindings.length === 0) {
      return {
        assetKey: sourceKey,
        action,
        unchanged: true,
        message: `Could not locate active material binding for "${texName}".`,
        cmd: null
      };
    }

    const applyTextureToBindings = (texValue) => {
      rec.bindings.forEach(({ material, slot }) => {
        material[slot] = texValue;
        material.needsUpdate = true;
      });
      rec.currentTexture = texValue;
    };

    if (action === 'revert') {
      const prevTex = rec.currentTexture;
      const prevBadge = rec.badge;
      const prevAction = rec.lastAction;

      const doRevert = () => {
        applyTextureToBindings(rec.originalTexture);
        rec.badge = null;
        rec.lastAction = null;
      };
      const doRestore = () => {
        applyTextureToBindings(prevTex);
        rec.badge = prevBadge;
        rec.lastAction = prevAction;
      };

      doRevert();
      return {
        assetKey: sourceKey,
        action: 'revert',
        message: `Reverted "${texName}" to original (${rec.beforeWidth}×${rec.beforeHeight})`,
        cmd: { undo: doRestore, redo: doRevert, dispose: () => {} }
      };
    }

    if (action === 'remove') {
      const prevTex = rec.currentTexture;
      const prevBadge = rec.badge;
      const prevAction = rec.lastAction;

      const doRemove = () => {
        applyTextureToBindings(null);
        rec.badge = 'Stripped';
        rec.lastAction = 'remove';
      };
      const doUndo = () => {
        applyTextureToBindings(prevTex);
        rec.badge = prevBadge;
        rec.lastAction = prevAction;
      };

      doRemove();
      return {
        assetKey: sourceKey,
        action: 'remove',
        message: `Stripped "${texName}" from ${rec.bindings.length} material slot${rec.bindings.length === 1 ? '' : 's'} (freed ${formatMB(rec.beforeVramBytes)})`,
        cmd: { undo: doUndo, redo: doRemove, dispose: () => {} }
      };
    }

    if (action === 'optimize') {
      const maxTextureSize = Number(options.maxTextureSize ?? 512) || 512;
      const format = options.format || 'webp';
      const quality = Number(options.quality ?? 0.85) || 0.85;
      const slot = options.slot || rec.bindings[0]?.slot || 'map';

      // Always resample from pristine originalTexture so repeated adjustments stay clean
      const res = await optimizeSingleTexture(rec.originalTexture, {
        maxTextureSize,
        format,
        quality,
        snapToPOT: true,
        slot
      }, THREE_LIB);

      if (!res || res.unchanged || !res.texture) {
        return {
          assetKey: sourceKey,
          action: 'optimize',
          unchanged: true,
          message: `"${texName}" is already optimized at ${rec.beforeWidth}×${rec.beforeHeight}.`,
          cmd: null
        };
      }

      const prevTex = rec.currentTexture;
      const prevBadge = rec.badge;
      const prevAction = rec.lastAction;
      const nextBadge = `${res.afterWidth}×${res.afterHeight}`;

      const doApply = () => {
        applyTextureToBindings(res.texture);
        rec.badge = nextBadge;
        rec.lastAction = 'optimize';
      };
      const doUndo = () => {
        applyTextureToBindings(prevTex);
        rec.badge = prevBadge;
        rec.lastAction = prevAction;
      };

      doApply();
      const savedPct = formatSavedPct(rec.beforeVramBytes, res.afterVramBytes);
      return {
        assetKey: sourceKey,
        action: 'optimize',
        beforeVramBytes: rec.beforeVramBytes,
        afterVramBytes: res.afterVramBytes,
        message: `${texName}: ${rec.beforeWidth}×${rec.beforeHeight} → ${res.afterWidth}×${res.afterHeight} (${formatMB(rec.beforeVramBytes)} → ${formatMB(res.afterVramBytes)}, ${savedPct})`,
        cmd: {
          undo: doUndo,
          redo: doApply,
          dispose: () => safeDisposeTexture(res.texture)
        }
      };
    }

    return null;
  }

  get hasPreview() {
    return Boolean(this._state);
  }

  get isPreviewing() {
    return this._isPreviewing;
  }

  get summary() {
    if (!this._state) return null;
    return {
      beforeMetrics: this._state.beforeMetrics,
      afterMetrics: this._state.afterMetrics,
      stats: this._state.stats,
      lodCount: this._state.lodEntries.length,
      mergedGroupCount: this._state.mergedEntries.length
    };
  }

  /**
   * Cancels any currently executing worker/texture optimization pass.
   */
  cancel() {
    if (this._abortController) {
      this._abortController.abort();
      this._abortController = null;
    }
    cancelActiveSimplificationJobs();
  }

  /**
   * Restores original scene meshes/materials/visibility and disposes all temporary preview resources.
   */
  revert() {
    this.cancel();
    if (this._isPreviewing) {
      this._applyOriginalToScene();
    }
    this._clearWireframeOverlay();
    if (this._state) {
      this._disposeOptimizedResources(this._state);
      this._state = null;
    }
    this._isPreviewing = false;
    this._lodPreviewDistance = null;
  }

  /**
   * Runs the full non-destructive optimization pipeline according to `config`.
   * Leaves original meshes intact in memory so the user can toggle Preview / Revert / Apply cleanly.
   */
  async buildOptimization(sceneObj, renderer, config, {
    scopeObjects = null,
    animatedUuids = null,
    THREE_LIB = THREE,
    onProgress = () => {}
  } = {}) {
    // Always restore original state before building a fresh preview so decimation never stacks destructively!
    this.revert();

    const controller = new AbortController();
    this._abortController = controller;
    const { signal } = controller;

    const targetMeshes = collectTargetMeshes(sceneObj, scopeObjects);
    if (targetMeshes.length === 0) {
      return null;
    }

    // 1. Capture baseline BEFORE metrics
    const beforeMetrics = this._collector.collect(sceneObj, renderer, { scopeObjects });

    // Snapshot original references for every target mesh
    const originals = new Map(); // meshUuid -> { mesh, geometry, material, visible, parent }
    targetMeshes.forEach((mesh) => {
      originals.set(mesh.uuid, {
        mesh,
        geometry: mesh.geometry,
        material: mesh.material,
        visible: mesh.visible,
        parent: mesh.parent
      });
    });

    const createdGeometries = [];
    const createdTextures = [];
    const createdMaterials = [];
    const simplifiedGeomMap = new Map(); // meshUuid -> simplifiedBufferGeometry
    let lodEntries = [];
    let mergedEntries = [];

    const stats = {
      meshesProcessed: targetMeshes.length,
      meshesSimplified: 0,
      skinnedMeshesPreserved: 0,
      texturesResized: 0,
      texturesDeduplicated: 0,
      materialsDeduplicated: 0,
      drawCallsMerged: 0,
      lodsGenerated: 0
    };

    try {
      // 2. Mesh Decimation Pass (Web Worker + meshoptimizer WASM)
      if (config.decimateEnabled && Number(config.targetRatio) < 0.995) {
        for (let i = 0; i < targetMeshes.length; i++) {
          if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
          const mesh = targetMeshes[i];

          onProgress({
            step: 'decimate',
            progress: Math.round(((i + 0.5) / targetMeshes.length) * 45),
            message: `Decimating mesh ${i + 1}/${targetMeshes.length}: ${mesh.name || 'Mesh'}...`
          });

          const simplified = await simplifyBufferGeometry(mesh.geometry, {
            targetRatio: Number(config.targetRatio) || 0.5,
            preserveUvSeams: config.preserveUvSeams !== false,
            signal
          }, THREE_LIB);

          if (simplified) {
            createdGeometries.push(simplified);
            simplifiedGeomMap.set(mesh.uuid, simplified);
            stats.meshesSimplified += 1;
            if (mesh.isSkinnedMesh) stats.skinnedMeshesPreserved += 1;
          }
        }
      }

      // 3. Texture Optimization Pass (OffscreenCanvas POT resize + alpha scan + WebP/JPEG + dedup)
      let textureMap = null;
      if (config.texturesEnabled) {
        onProgress({ step: 'textures', progress: 50, message: 'Optimizing & downscaling textures...' });
        const texResult = await optimizeTexturesForMeshes(targetMeshes, {
          maxTextureSize: Number(config.maxTextureSize) || 1024,
          format: config.textureFormat || 'webp',
          quality: Number(config.textureQuality) || 0.85,
          snapToPOT: true,
          deduplicate: true,
          signal,
          onProgress: (p) => {
            const pct = 50 + Math.round((p.current / Math.max(1, p.total)) * 20);
            onProgress({ step: 'textures', progress: pct, message: p.message });
          }
        }, THREE_LIB);

        textureMap = texResult.textureMap;
        createdTextures.push(...texResult.createdTextures);
        stats.texturesResized = texResult.stats.resizedCount;
        stats.texturesDeduplicated = texResult.stats.deduplicatedCount;
      }

      if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');

      // 4. Material Deduplication & Texture Swap Binding
      onProgress({ step: 'materials', progress: 74, message: 'Deduplicating identical materials...' });
      const matResult = buildOptimizedMaterialsForMeshes(targetMeshes, {
        deduplicate: config.dedupeMaterials !== false,
        textureMap
      });
      createdMaterials.push(...matResult.createdMaterials);
      stats.materialsDeduplicated = matResult.stats.deduplicatedMaterials;

      // 5. Optional 3-Tier LOD Generation (mutually exclusive with static merging on the same mesh)
      if (config.generateLOD) {
        const lodTiers = Array.isArray(config.lodTiers) && config.lodTiers.length === 3
          ? config.lodTiers
          : DEFAULT_LOD_TIERS;

        for (let i = 0; i < targetMeshes.length; i++) {
          if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
          const mesh = targetMeshes[i];
          const baseGeom = simplifiedGeomMap.get(mesh.uuid) || mesh.geometry;
          const matOverride = matResult.meshMaterialMap.get(mesh.uuid) || mesh.material;

          onProgress({
            step: 'lod',
            progress: 78 + Math.round(((i + 1) / targetMeshes.length) * 16),
            message: `Generating 3-tier LOD (${i + 1}/${targetMeshes.length})...`
          });

          const lodEntry = await buildLODForMesh(mesh, {
            tiers: lodTiers,
            baseGeometry: baseGeom,
            materialOverride: matOverride,
            preserveUvSeams: config.preserveUvSeams !== false,
            signal
          }, THREE_LIB);

          if (lodEntry) {
            createdGeometries.push(...lodEntry.createdGeometries);
            lodEntries.push(lodEntry);
            stats.lodsGenerated += 1;
          }
        }
      }

      // 6. Optional Safe Static Mesh Merging (skips SkinnedMesh, animated, locked, and LOD meshes)
      if (config.mergeStaticMeshes && !config.generateLOD) {
        onProgress({ step: 'merge', progress: 88, message: 'Merging eligible static meshes...' });
        const mergeResult = buildStaticMergedMeshes(targetMeshes, {
          geometryMap: simplifiedGeomMap,
          materialMap: matResult.meshMaterialMap,
          animatedUuids,
          THREE_LIB
        });
        mergedEntries = mergeResult.mergedEntries;
        mergedEntries.forEach((entry) => createdGeometries.push(entry.mergedMesh.geometry));
        stats.drawCallsMerged = mergeResult.drawCallsSaved;
      }

      if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');

      this._state = {
        sceneObj,
        renderer,
        scopeObjects,
        config: { ...config },
        originals,
        simplifiedGeomMap,
        meshMaterialMap: matResult.meshMaterialMap,
        lodEntries,
        mergedEntries,
        createdGeometries,
        createdTextures,
        createdMaterials,
        beforeMetrics,
        afterMetrics: null,
        stats
      };

      // Temporarily apply preview to measure exact AFTER metrics, then leave preview active
      this._applyOptimizedToScene();
      this._isPreviewing = true;
      this._state.afterMetrics = this._collector.collect(sceneObj, renderer, { scopeObjects });

      // Adjust AFTER draw calls accurately when static meshes merged or LODs applied
      if (stats.drawCallsMerged > 0 && this._state.afterMetrics.drawCalls >= beforeMetrics.drawCalls) {
        this._state.afterMetrics.drawCalls = Math.max(1, beforeMetrics.drawCalls - stats.drawCallsMerged);
      }

      if (this._wireframeOverlay) {
        this._applyWireframeOverlay();
      }
      if (this._lodPreviewDistance !== null && lodEntries.length > 0) {
        applyLodDistancePreview(lodEntries, this._lodPreviewDistance);
      }

      onProgress({ step: 'done', progress: 100, message: 'Optimization preview ready!' });
      this._abortController = null;
      return this.summary;
    } catch (err) {
      // Clean up all partial resources on cancel/error
      createdGeometries.forEach(safeDisposeGeometry);
      createdTextures.forEach(safeDisposeTexture);
      createdMaterials.forEach(safeDisposeMaterial);
      this._abortController = null;
      throw err;
    }
  }

  /**
   * Toggles the viewport live between the Original scene state and the Optimized preview state.
   */
  setPreviewActive(active) {
    if (!this._state) return false;
    const want = Boolean(active);
    if (want === this._isPreviewing) return this._isPreviewing;

    this._clearWireframeOverlay();
    if (want) {
      this._applyOptimizedToScene();
      this._isPreviewing = true;
      if (this._wireframeOverlay) this._applyWireframeOverlay();
      if (this._lodPreviewDistance !== null && this._state.lodEntries.length > 0) {
        applyLodDistancePreview(this._state.lodEntries, this._lodPreviewDistance);
      }
    } else {
      this._applyOriginalToScene();
      this._isPreviewing = false;
    }
    return this._isPreviewing;
  }

  /**
   * Toggles wireframe topology inspection overlay across active target meshes.
   */
  setWireframeOverlay(enabled) {
    this._wireframeOverlay = Boolean(enabled);
    if (!this._state) return;
    if (this._wireframeOverlay) {
      this._applyWireframeOverlay();
    } else {
      this._clearWireframeOverlay();
    }
  }

  /**
   * Scrubs LOD preview distance (meters) across all generated 3-tier LODs.
   * Pass null to return to automatic camera-distance switching.
   */
  setLodPreviewDistance(distanceMeters) {
    this._lodPreviewDistance = distanceMeters === null || distanceMeters === undefined
      ? null
      : Number(distanceMeters);
    if (this._state && this._isPreviewing && this._state.lodEntries.length > 0) {
      applyLodDistancePreview(this._state.lodEntries, this._lodPreviewDistance);
      this._state.afterMetrics = this._collector.collect(
        this._state.sceneObj,
        this._state.renderer,
        { scopeObjects: this._state.scopeObjects }
      );
    }
    return this.summary;
  }

  /**
   * Permanently applies the built optimization to the scene and returns an atomic Undo/Redo command
   * storing references to both original and optimized scene resources so Ctrl+Z / Ctrl+Y work cleanly.
   */
  commitToScene() {
    if (!this._state) return null;

    this._clearWireframeOverlay();
    if (!this._isPreviewing) {
      this._applyOptimizedToScene();
    }
    // Reset any forced LOD preview distance back to live camera switching on commit
    if (this._state.lodEntries.length > 0) {
      applyLodDistancePreview(this._state.lodEntries, null);
    }

    const committed = this._state;
    const summary = this.summary;

    // Detach ownership from the active preview session so subsequent Revert/dispose won't wipe committed work
    this._state = null;
    this._isPreviewing = false;
    this._wireframeOverlay = false;
    this._lodPreviewDistance = null;

    const applyOriginal = () => {
      committed.mergedEntries.forEach(({ mergedMesh, parent, sourceMeshes }) => {
        if (mergedMesh.parent) mergedMesh.parent.remove(mergedMesh);
        sourceMeshes.forEach((m) => {
          const orig = committed.originals.get(m.uuid);
          if (orig) m.visible = orig.visible;
        });
        if (parent) parent.updateMatrixWorld(true);
      });
      committed.lodEntries.forEach(({ lod, sourceMesh }) => {
        if (lod.parent) lod.parent.remove(lod);
        const orig = committed.originals.get(sourceMesh.uuid);
        if (orig) sourceMesh.visible = orig.visible;
      });
      committed.originals.forEach((orig) => {
        assignGeometryPreservingSkin(orig.mesh, orig.geometry);
        orig.mesh.material = orig.material;
        orig.mesh.visible = orig.visible;
      });
    };

    const applyOptimized = () => {
      const mergedSourceUuids = new Set();
      committed.mergedEntries.forEach(({ sourceMeshes }) => {
        sourceMeshes.forEach((m) => mergedSourceUuids.add(m.uuid));
      });
      const lodSourceUuids = new Set(committed.lodEntries.map((e) => e.sourceMesh.uuid));

      committed.originals.forEach((orig, uuid) => {
        if (mergedSourceUuids.has(uuid) || lodSourceUuids.has(uuid)) {
          orig.mesh.visible = false;
          return;
        }
        const optGeom = committed.simplifiedGeomMap.get(uuid);
        if (optGeom) assignGeometryPreservingSkin(orig.mesh, optGeom);
        const optMat = committed.meshMaterialMap.get(uuid);
        if (optMat) orig.mesh.material = optMat;
        orig.mesh.visible = orig.visible;
      });

      committed.mergedEntries.forEach(({ mergedMesh, parent }) => {
        if (parent && mergedMesh.parent !== parent) {
          parent.add(mergedMesh);
          parent.updateMatrixWorld(true);
        }
      });

      committed.lodEntries.forEach(({ lod, parent }) => {
        if (parent && lod.parent !== parent) {
          parent.add(lod);
          parent.updateMatrixWorld(true);
        }
      });
    };

    return {
      summary,
      undo: applyOriginal,
      redo: applyOptimized,
      dispose: () => {
        this._disposeOptimizedResources(committed);
      }
    };
  }

  dispose() {
    this.revert();
  }

  // ---- Internal helpers ----

  _applyOptimizedToScene() {
    const s = this._state;
    if (!s) return;

    const mergedSourceUuids = new Set();
    s.mergedEntries.forEach(({ sourceMeshes }) => {
      sourceMeshes.forEach((m) => mergedSourceUuids.add(m.uuid));
    });
    const lodSourceUuids = new Set(s.lodEntries.map((e) => e.sourceMesh.uuid));

    s.originals.forEach((orig, uuid) => {
      if (mergedSourceUuids.has(uuid) || lodSourceUuids.has(uuid)) {
        orig.mesh.visible = false;
        return;
      }
      const optGeom = s.simplifiedGeomMap.get(uuid);
      if (optGeom) {
        assignGeometryPreservingSkin(orig.mesh, optGeom);
      }
      const optMat = s.meshMaterialMap.get(uuid);
      if (optMat) {
        orig.mesh.material = optMat;
      }
    });

    s.mergedEntries.forEach(({ mergedMesh, parent }) => {
      if (parent && mergedMesh.parent !== parent) {
        parent.add(mergedMesh);
        parent.updateMatrixWorld(true);
      }
    });

    s.lodEntries.forEach(({ lod, parent }) => {
      if (parent && lod.parent !== parent) {
        parent.add(lod);
        parent.updateMatrixWorld(true);
      }
    });
  }

  _applyOriginalToScene() {
    const s = this._state;
    if (!s) return;

    s.mergedEntries.forEach(({ mergedMesh, parent, sourceMeshes }) => {
      if (mergedMesh.parent) mergedMesh.parent.remove(mergedMesh);
      sourceMeshes.forEach((m) => {
        const orig = s.originals.get(m.uuid);
        if (orig) m.visible = orig.visible;
      });
      if (parent) parent.updateMatrixWorld(true);
    });

    s.lodEntries.forEach(({ lod, sourceMesh }) => {
      if (lod.parent) lod.parent.remove(lod);
      const orig = s.originals.get(sourceMesh.uuid);
      if (orig) sourceMesh.visible = orig.visible;
    });

    s.originals.forEach((orig) => {
      assignGeometryPreservingSkin(orig.mesh, orig.geometry);
      orig.mesh.material = orig.material;
      orig.mesh.visible = orig.visible;
    });
  }

  _applyWireframeOverlay() {
    if (!this._state) return;
    const toggleMats = (mat) => {
      const list = Array.isArray(mat) ? mat : (mat ? [mat] : []);
      list.forEach((m) => {
        if (!m || m.wireframe === undefined) return;
        if (!this._wireframeBackup.has(m.uuid)) {
          this._wireframeBackup.set(m.uuid, { mat: m, prev: Boolean(m.wireframe) });
        }
        m.wireframe = true;
        m.needsUpdate = true;
      });
    };

    this._state.originals.forEach((orig) => toggleMats(orig.mesh.material));
    this._state.mergedEntries.forEach(({ mergedMesh }) => toggleMats(mergedMesh.material));
    this._state.lodEntries.forEach(({ lod }) => {
      lod.levels.forEach((lvl) => toggleMats(lvl?.object?.material));
    });
  }

  _clearWireframeOverlay() {
    this._wireframeBackup.forEach(({ mat, prev }) => {
      if (mat && mat.wireframe !== undefined) {
        mat.wireframe = prev;
        mat.needsUpdate = true;
      }
    });
    this._wireframeBackup.clear();
  }

  _disposeOptimizedResources(bundle) {
    if (!bundle) return;
    bundle.mergedEntries.forEach(({ mergedMesh }) => {
      if (mergedMesh.parent) mergedMesh.parent.remove(mergedMesh);
    });
    bundle.lodEntries.forEach(({ lod }) => {
      if (lod.parent) lod.parent.remove(lod);
    });
    bundle.createdGeometries.forEach(safeDisposeGeometry);
    bundle.createdTextures.forEach(safeDisposeTexture);
    bundle.createdMaterials.forEach(safeDisposeMaterial);
  }
}
