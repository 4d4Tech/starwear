// src/optimizer/LODBuilder.js
// Automatic 3-Tier THREE.LOD generator (LOD0 = 100%, LOD1 = 50%, LOD2 = 20%)
// with SkinnedMesh preservation and live distance-preview scrubbing.

import * as THREE from 'three';
import { simplifyBufferGeometry, assignGeometryPreservingSkin } from './MeshSimplifier.js';
import { getGeometryTriVertCounts } from './SceneMetricsCollector.js';

export const DEFAULT_LOD_TIERS = [
  { label: 'LOD0', ratio: 1.0, distance: 0 },
  { label: 'LOD1', ratio: 0.5, distance: 15 },
  { label: 'LOD2', ratio: 0.2, distance: 40 }
];

/**
 * Generates a native THREE_LIB.LOD wrapping 3 detail tiers for a single mesh.
 * Preserves SkinnedMesh bindings on all tiers without altering skeleton.boneInverses.
 */
export async function buildLODForMesh(sourceMesh, options = {}, THREE_LIB = THREE) {
  if (!sourceMesh || !sourceMesh.isMesh || !sourceMesh.geometry) return null;

  const {
    tiers = DEFAULT_LOD_TIERS,
    baseGeometry = null,
    materialOverride = null,
    preserveUvSeams = true,
    signal = null,
    onProgress = () => {}
  } = options;

  const srcGeom = baseGeometry || sourceMesh.geometry;
  const srcMat = materialOverride || sourceMesh.material;
  const { triangles: baseTris } = getGeometryTriVertCounts(srcGeom);

  // Skip LOD generation for very low-poly primitives (< 40 triangles)
  if (baseTris < 40) return null;

  const lod = new THREE_LIB.LOD();
  lod.name = `${sourceMesh.name || 'mesh'}_LOD`;
  lod.position.copy(sourceMesh.position);
  lod.quaternion.copy(sourceMesh.quaternion);
  lod.scale.copy(sourceMesh.scale);
  lod.pivot = null;
  lod.userData = {
    ...(sourceMesh.userData || {}),
    __optimizerCreated: true,
    __optimizerLOD: true,
    __sourceMeshUuid: sourceMesh.uuid
  };

  const createdGeometries = [];
  const tierStats = [];

  for (let i = 0; i < tiers.length; i++) {
    if (signal?.aborted) {
      createdGeometries.forEach((g) => { try { g.dispose(); } catch { /* ignore */ } });
      throw new DOMException('LOD generation cancelled', 'AbortError');
    }

    const tier = tiers[i];
    const ratio = Math.max(0.05, Math.min(1.0, Number(tier.ratio ?? 1.0)));
    const distance = Math.max(0, Number(tier.distance ?? (i * 15)));

    onProgress({
      phase: 'lod',
      tierIndex: i,
      tierTotal: tiers.length,
      message: `Building ${tier.label || `LOD${i}`} (${Math.round(ratio * 100)}%) for ${sourceMesh.name || 'mesh'}...`
    });

    let tierGeom = null;
    if (ratio >= 0.995) {
      tierGeom = srcGeom.clone();
    } else {
      tierGeom = await simplifyBufferGeometry(srcGeom, {
        targetRatio: ratio,
        preserveUvSeams,
        signal
      }, THREE_LIB);
    }

    if (!tierGeom) continue;
    createdGeometries.push(tierGeom);

    let tierMesh;
    if (sourceMesh.isSkinnedMesh && sourceMesh.skeleton) {
      tierMesh = new THREE_LIB.SkinnedMesh(tierGeom, srcMat);
      assignGeometryPreservingSkin(tierMesh, tierGeom);
      tierMesh.bind(sourceMesh.skeleton, sourceMesh.bindMatrix);
    } else {
      tierMesh = new THREE_LIB.Mesh(tierGeom, srcMat);
    }

    tierMesh.name = `${sourceMesh.name || 'mesh'}_${tier.label || `LOD${i}`}`;
    tierMesh.castShadow = sourceMesh.castShadow;
    tierMesh.receiveShadow = sourceMesh.receiveShadow;
    tierMesh.pivot = null;
    tierMesh.userData = {
      __optimizerCreated: true,
      __lodTierIndex: i,
      __lodDistance: distance
    };

    lod.addLevel(tierMesh, distance);
    const { triangles } = getGeometryTriVertCounts(tierGeom);
    tierStats.push({
      label: tier.label || `LOD${i}`,
      ratio,
      distance,
      triangles
    });
  }

  if (lod.levels.length < 2) {
    createdGeometries.forEach((g) => { try { g.dispose(); } catch { /* ignore */ } });
    return null;
  }

  return {
    lod,
    sourceMesh,
    parent: sourceMesh.parent,
    createdGeometries,
    tierStats
  };
}

/**
 * Scrubs all generated LOD entries to display the exact tier corresponding to `previewDistance` (meters)
 * without moving the viewport camera. Pass `null` to restore automatic camera-distance switching.
 */
export function applyLodDistancePreview(lodEntries, previewDistance = null) {
  if (!Array.isArray(lodEntries)) return;
  lodEntries.forEach(({ lod }) => {
    if (!lod || !Array.isArray(lod.levels) || lod.levels.length === 0) return;

    if (previewDistance === null || previewDistance === undefined) {
      lod.autoUpdate = true;
      lod.levels.forEach((lvl, idx) => {
        if (lvl?.object) lvl.object.visible = idx === 0;
      });
      return;
    }

    lod.autoUpdate = false;
    const dist = Math.max(0, Number(previewDistance) || 0);
    let activeIdx = 0;
    for (let i = 0; i < lod.levels.length; i++) {
      if (dist >= (lod.levels[i].distance || 0)) {
        activeIdx = i;
      }
    }
    lod.levels.forEach((lvl, idx) => {
      if (lvl?.object) {
        lvl.object.visible = idx === activeIdx;
      }
    });
  });
}
