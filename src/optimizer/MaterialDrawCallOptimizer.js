// src/optimizer/MaterialDrawCallOptimizer.js
// Non-destructive Material Deduplication and Safe Static Mesh Merging via BufferGeometryUtils.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MATERIAL_TEXTURE_SLOTS } from './SceneMetricsCollector.js';

/**
 * Generates a deterministic comparison key for a Three.js material based on type,
 * PBR scalar/color parameters, and active texture UUIDs.
 */
export function buildMaterialSignature(mat, textureMap = null) {
  if (!mat) return 'null';
  const parts = [
    mat.type || 'Material',
    mat.color ? mat.color.getHexString() : '',
    mat.emissive ? mat.emissive.getHexString() : '',
    Number(mat.emissiveIntensity ?? 1).toFixed(3),
    Number(mat.roughness ?? 1).toFixed(3),
    Number(mat.metalness ?? 0).toFixed(3),
    Number(mat.opacity ?? 1).toFixed(3),
    mat.transparent ? 'T' : 'O',
    mat.wireframe ? 'W' : 'S',
    mat.flatShading ? 'F' : 'G',
    String(mat.side ?? 0),
    Number(mat.transmission ?? 0).toFixed(3),
    Number(mat.clearcoat ?? 0).toFixed(3),
    Number(mat.sheen ?? 0).toFixed(3),
    mat.alphaTest ? Number(mat.alphaTest).toFixed(3) : '0',
    mat.vertexColors ? 'VC' : ''
  ];

  for (let i = 0; i < MATERIAL_TEXTURE_SLOTS.length; i++) {
    const slot = MATERIAL_TEXTURE_SLOTS[i];
    const tex = mat[slot];
    if (tex) {
      const resolvedTex = textureMap?.get(tex.uuid) || tex;
      parts.push(`${slot}:${resolvedTex.uuid}`);
    }
  }
  return parts.join('|');
}

/**
 * Deduplicates identical materials across the target meshes and applies any optimized texture swaps
 * onto cloned preview materials (never mutating the user's original material references).
 */
export function buildOptimizedMaterialsForMeshes(meshes, {
  deduplicate = true,
  textureMap = null
} = {}) {
  const sigToMat = new Map();
  const meshMaterialMap = new Map(); // meshUuid -> newMaterial (or Array)
  const createdMaterials = [];
  const originalMatUuids = new Set();
  const resultMatUuids = new Set();

  const processSingleMaterial = (origMat) => {
    if (!origMat) return origMat;
    originalMatUuids.add(origMat.uuid);

    const hasTextureSwap = Boolean(
      textureMap &&
      textureMap.size > 0 &&
      MATERIAL_TEXTURE_SLOTS.some((slot) => origMat[slot] && textureMap.has(origMat[slot].uuid))
    );

    const sig = buildMaterialSignature(origMat, textureMap);

    if (deduplicate && sigToMat.has(sig)) {
      const shared = sigToMat.get(sig);
      resultMatUuids.add(shared.uuid);
      return shared;
    }

    if (hasTextureSwap) {
      const cloned = origMat.clone();
      MATERIAL_TEXTURE_SLOTS.forEach((slot) => {
        const oldTex = origMat[slot];
        if (oldTex && textureMap.has(oldTex.uuid)) {
          cloned[slot] = textureMap.get(oldTex.uuid);
        }
      });
      cloned.userData = { ...(origMat.userData || {}), __optimizerCreated: true };
      cloned.needsUpdate = true;
      createdMaterials.push(cloned);
      if (deduplicate) sigToMat.set(sig, cloned);
      resultMatUuids.add(cloned.uuid);
      return cloned;
    }

    if (deduplicate) {
      sigToMat.set(sig, origMat);
    }
    resultMatUuids.add(origMat.uuid);
    return origMat;
  };

  meshes.forEach((mesh) => {
    if (!mesh || !mesh.material) return;
    if (Array.isArray(mesh.material)) {
      meshMaterialMap.set(mesh.uuid, mesh.material.map(processSingleMaterial));
    } else {
      meshMaterialMap.set(mesh.uuid, processSingleMaterial(mesh.material));
    }
  });

  return {
    meshMaterialMap,
    createdMaterials,
    stats: {
      originalMaterialCount: originalMatUuids.size,
      optimizedMaterialCount: resultMatUuids.size,
      deduplicatedMaterials: Math.max(0, originalMatUuids.size - resultMatUuids.size)
    }
  };
}

/**
 * Checks if a mesh is strictly eligible for static merging per spec guardrails:
 * Never merge SkinnedMesh, InstancedMesh, morph-target meshes, animated meshes, or interactive/locked meshes.
 */
export function isEligibleForStaticMerge(mesh, animatedUuids = null) {
  if (!mesh || !mesh.isMesh || !mesh.geometry) return false;
  if (mesh.isSkinnedMesh || mesh.isInstancedMesh) return false;
  if (Array.isArray(mesh.material)) return false;
  if (mesh.geometry.morphAttributes && Object.keys(mesh.geometry.morphAttributes).length > 0) return false;
  if (animatedUuids && animatedUuids.has(mesh.uuid)) return false;

  // Walk up parent chain to make sure no ancestor is animated, skinned, locked, or interactive
  let curr = mesh;
  while (curr && !curr.isScene) {
    if (animatedUuids && animatedUuids.has(curr.uuid)) return false;
    const ud = curr.userData || {};
    if (ud.locked || ud.isInteractive || ud.excludeFromMerge || ud.isScatterLayer || ud.isVideoScreen) {
      return false;
    }
    curr = curr.parent;
  }
  return true;
}

/**
 * Normalizes a cloned geometry into a consistent non-indexed format (position, normal, uv)
 * in THREE (0.184) so BufferGeometryUtils.mergeGeometries succeeds cleanly even when mixing
 * indexed & non-indexed meshes across different creators, then converts back to THREE_LIB.
 */
function normalizeGeometryForMerge(srcGeom, matrix, includeUv) {
  const posAttr = srcGeom.getAttribute('position');
  if (!posAttr || posAttr.count < 3) return null;

  const temp = new THREE.BufferGeometry();
  const vertCount = posAttr.count;
  const posArr = new Float32Array(vertCount * 3);
  for (let i = 0; i < vertCount; i++) {
    posArr[i * 3] = posAttr.getX(i);
    posArr[i * 3 + 1] = posAttr.getY(i);
    posArr[i * 3 + 2] = posAttr.getZ(i);
  }
  temp.setAttribute('position', new THREE.BufferAttribute(posArr, 3));

  const normAttr = srcGeom.getAttribute('normal');
  if (normAttr && normAttr.count === vertCount) {
    const normArr = new Float32Array(vertCount * 3);
    for (let i = 0; i < vertCount; i++) {
      normArr[i * 3] = normAttr.getX(i);
      normArr[i * 3 + 1] = normAttr.getY(i);
      normArr[i * 3 + 2] = normAttr.getZ(i);
    }
    temp.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  }

  if (includeUv) {
    const uvAttr = srcGeom.getAttribute('uv');
    const uvArr = new Float32Array(vertCount * 2);
    if (uvAttr && uvAttr.count === vertCount) {
      for (let i = 0; i < vertCount; i++) {
        uvArr[i * 2] = uvAttr.getX(i);
        uvArr[i * 2 + 1] = uvAttr.getY(i);
      }
    }
    temp.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  }

  if (srcGeom.index && srcGeom.index.count >= 3) {
    const idxArr = new Uint32Array(srcGeom.index.count);
    for (let i = 0; i < srcGeom.index.count; i++) idxArr[i] = srcGeom.index.getX(i);
    temp.setIndex(new THREE.BufferAttribute(idxArr, 1));
  }

  const nonIdx = temp.index ? temp.toNonIndexed() : temp;
  if (nonIdx !== temp) temp.dispose();

  const mat4 = new THREE.Matrix4().fromArray(matrix.elements);
  nonIdx.applyMatrix4(mat4);
  if (!nonIdx.getAttribute('normal')) {
    nonIdx.computeVertexNormals();
  }
  return nonIdx;
}

function convertMergedToThreeLib(mergedThreeGeom, THREE_LIB = THREE) {
  if (THREE_LIB === THREE) return mergedThreeGeom;
  const out = new THREE_LIB.BufferGeometry();
  ['position', 'normal', 'uv'].forEach((attrName) => {
    const attr = mergedThreeGeom.getAttribute(attrName);
    if (attr) {
      out.setAttribute(attrName, new THREE_LIB.BufferAttribute(new Float32Array(attr.array), attr.itemSize));
    }
  });
  out.computeBoundingBox();
  out.computeBoundingSphere();
  mergedThreeGeom.dispose();
  return out;
}

/**
 * Builds non-destructive static merged meshes grouped by shared material.
 * Only merges groups of >= 2 eligible static meshes sharing the exact same material.
 */
export function buildStaticMergedMeshes(meshes, {
  geometryMap = null,
  materialMap = null,
  animatedUuids = null,
  THREE_LIB = THREE
} = {}) {
  const eligible = meshes.filter((m) => isEligibleForStaticMerge(m, animatedUuids));
  const groupsByMat = new Map();

  eligible.forEach((mesh) => {
    const mat = materialMap?.get(mesh.uuid) || mesh.material;
    if (!mat) return;
    const key = mat.uuid;
    if (!groupsByMat.has(key)) {
      groupsByMat.set(key, { material: mat, meshes: [] });
    }
    groupsByMat.get(key).meshes.push(mesh);
  });

  const mergedEntries = []; // { mergedMesh, parent, sourceMeshes }
  let drawCallsSaved = 0;

  groupsByMat.forEach(({ material, meshes: groupMeshes }) => {
    if (groupMeshes.length < 2) return;

    // Anchor merged mesh under the first mesh's parent so coordinates stay in that parent's local frame
    const anchorParent = groupMeshes[0].parent;
    if (!anchorParent) return;
    anchorParent.updateWorldMatrix(true, false);
    const invParent = new THREE_LIB.Matrix4().copy(anchorParent.matrixWorld).invert();

    const anyHasUv = groupMeshes.some((m) => {
      const g = geometryMap?.get(m.uuid) || m.geometry;
      return Boolean(g?.getAttribute?.('uv'));
    });

    const normalizedParts = [];
    const includedMeshes = [];

    groupMeshes.forEach((mesh) => {
      const srcGeom = geometryMap?.get(mesh.uuid) || mesh.geometry;
      if (!srcGeom) return;
      mesh.updateWorldMatrix(true, false);
      const localMat = new THREE_LIB.Matrix4().multiplyMatrices(invParent, mesh.matrixWorld);
      const normGeom = normalizeGeometryForMerge(srcGeom, localMat, anyHasUv);
      if (normGeom) {
        normalizedParts.push(normGeom);
        includedMeshes.push(mesh);
      }
    });

    if (normalizedParts.length < 2) {
      normalizedParts.forEach((g) => g.dispose());
      return;
    }

    const mergedThree = mergeGeometries(normalizedParts, false);
    normalizedParts.forEach((g) => g.dispose());
    if (!mergedThree) return;

    const finalGeom = convertMergedToThreeLib(mergedThree, THREE_LIB);
    const mergedMesh = new THREE_LIB.Mesh(finalGeom, material);
    mergedMesh.name = `opt_merged_${material.name || 'static'}_${includedMeshes.length}`;
    mergedMesh.castShadow = includedMeshes.some((m) => m.castShadow);
    mergedMesh.receiveShadow = includedMeshes.some((m) => m.receiveShadow);
    mergedMesh.pivot = null;
    mergedMesh.userData = {
      __optimizerCreated: true,
      __optimizerMergedMesh: true,
      __sourceMeshUuids: includedMeshes.map((m) => m.uuid)
    };

    mergedEntries.push({
      mergedMesh,
      parent: anchorParent,
      sourceMeshes: includedMeshes
    });
    drawCallsSaved += includedMeshes.length - 1;
  });

  return {
    mergedEntries,
    drawCallsSaved
  };
}
