// src/optimizer/MeshSimplifier.js
// Async Web Worker manager for meshoptimizer WASM decimation with Transferable ArrayBuffers,
// SkinnedMesh attribute & skeleton preservation, cancellation, and main-thread/SimplifyModifier fallback.

import * as THREE from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';
import { SimplifyModifier } from 'three/examples/jsm/modifiers/SimplifyModifier.js';

let sharedWorker = null;
let jobSeq = 0;
const pendingJobs = new Map();

function getOrCreateWorker() {
  if (typeof Worker === 'undefined') return null;
  if (!sharedWorker) {
    try {
      sharedWorker = new Worker(
        new URL('./meshSimplifier.worker.js', import.meta.url),
        { type: 'module' }
      );
      sharedWorker.onmessage = (event) => {
        const { jobId, ok, result, error } = event.data || {};
        const entry = pendingJobs.get(jobId);
        if (!entry) return;
        pendingJobs.delete(jobId);
        if (ok) entry.resolve(result);
        else entry.reject(new Error(error || 'Mesh simplification worker failed'));
      };
      sharedWorker.onerror = (err) => {
        const msg = err?.message || 'Mesh simplifier worker error';
        pendingJobs.forEach((entry) => entry.reject(new Error(msg)));
        pendingJobs.clear();
        try { sharedWorker.terminate(); } catch { /* ignore */ }
        sharedWorker = null;
      };
    } catch {
      sharedWorker = null;
    }
  }
  return sharedWorker;
}

/**
 * Immediately terminates any active decimation worker jobs (e.g. when user clicks Cancel
 * or adjusts slider mid-job).
 */
export function cancelActiveSimplificationJobs() {
  pendingJobs.forEach((entry) => {
    entry.reject(new DOMException('Simplification cancelled', 'AbortError'));
  });
  pendingJobs.clear();
  if (sharedWorker) {
    try { sharedWorker.terminate(); } catch { /* ignore */ }
    sharedWorker = null;
  }
}

/**
 * Extracts typed-array copies of a BufferGeometry's attributes for safe Worker transfer
 * (leaves the source geometry completely untouched for non-destructive preview).
 */
function extractGeometryBuffers(geometry) {
  const posAttr = geometry.getAttribute('position');
  if (!posAttr || posAttr.count < 3) return null;

  const vertCount = posAttr.count;
  const positions = new Float32Array(vertCount * 3);
  for (let i = 0; i < vertCount; i++) {
    positions[i * 3] = posAttr.getX(i);
    positions[i * 3 + 1] = posAttr.getY(i);
    positions[i * 3 + 2] = posAttr.getZ(i);
  }

  const normAttr = geometry.getAttribute('normal');
  let normals = null;
  if (normAttr && normAttr.count === vertCount) {
    normals = new Float32Array(vertCount * 3);
    for (let i = 0; i < vertCount; i++) {
      normals[i * 3] = normAttr.getX(i);
      normals[i * 3 + 1] = normAttr.getY(i);
      normals[i * 3 + 2] = normAttr.getZ(i);
    }
  }

  const uvAttr = geometry.getAttribute('uv');
  let uvs = null;
  if (uvAttr && uvAttr.count === vertCount) {
    uvs = new Float32Array(vertCount * 2);
    for (let i = 0; i < vertCount; i++) {
      uvs[i * 2] = uvAttr.getX(i);
      uvs[i * 2 + 1] = uvAttr.getY(i);
    }
  }

  const skinIdxAttr = geometry.getAttribute('skinIndex');
  const skinWgtAttr = geometry.getAttribute('skinWeight');
  let skinIndices = null;
  let skinWeights = null;
  if (skinIdxAttr && skinWgtAttr && skinIdxAttr.count === vertCount && skinWgtAttr.count === vertCount) {
    skinIndices = new Float32Array(vertCount * 4);
    skinWeights = new Float32Array(vertCount * 4);
    for (let i = 0; i < vertCount; i++) {
      skinIndices[i * 4] = skinIdxAttr.getX(i);
      skinIndices[i * 4 + 1] = skinIdxAttr.getY(i);
      skinIndices[i * 4 + 2] = skinIdxAttr.getZ(i);
      skinIndices[i * 4 + 3] = skinIdxAttr.getW(i);
      skinWeights[i * 4] = skinWgtAttr.getX(i);
      skinWeights[i * 4 + 1] = skinWgtAttr.getY(i);
      skinWeights[i * 4 + 2] = skinWgtAttr.getZ(i);
      skinWeights[i * 4 + 3] = skinWgtAttr.getW(i);
    }
  }

  let indices = null;
  if (geometry.index && geometry.index.count >= 3) {
    const idxCount = geometry.index.count;
    indices = new Uint32Array(idxCount);
    for (let i = 0; i < idxCount; i++) {
      indices[i] = geometry.index.getX(i);
    }
  }

  return { positions, normals, uvs, indices, skinIndices, skinWeights };
}

/**
 * Rebuilds a THREE_LIB.BufferGeometry from simplified typed arrays.
 */
function buildGeometryFromBuffers(res, THREE_LIB = THREE) {
  const geom = new THREE_LIB.BufferGeometry();
  geom.setAttribute('position', new THREE_LIB.BufferAttribute(res.positions, 3));
  if (res.normals && res.normals.length === res.positions.length) {
    geom.setAttribute('normal', new THREE_LIB.BufferAttribute(res.normals, 3));
  }
  if (res.uvs && res.uvs.length === (res.positions.length / 3) * 2) {
    geom.setAttribute('uv', new THREE_LIB.BufferAttribute(res.uvs, 2));
  }
  if (res.skinIndices && res.skinWeights) {
    const idxUint16 = new Uint16Array(res.skinIndices.length);
    for (let i = 0; i < res.skinIndices.length; i++) {
      idxUint16[i] = Math.max(0, Math.round(res.skinIndices[i]));
    }
    geom.setAttribute('skinIndex', new THREE_LIB.BufferAttribute(idxUint16, 4));
    geom.setAttribute('skinWeight', new THREE_LIB.BufferAttribute(res.skinWeights, 4));
  }

  if (res.indices && res.indices.length >= 3) {
    const maxVertex = res.positions.length / 3;
    if (maxVertex < 65535) {
      const idx16 = new Uint16Array(res.indices.length);
      for (let i = 0; i < res.indices.length; i++) idx16[i] = res.indices[i];
      geom.setIndex(new THREE_LIB.BufferAttribute(idx16, 1));
    } else {
      geom.setIndex(new THREE_LIB.BufferAttribute(res.indices, 1));
    }
  }

  if (!geom.getAttribute('normal')) {
    geom.computeVertexNormals();
  }
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

/**
 * Main-thread fallback using MeshoptSimplifier directly (for Node tests or worker-blocked environments)
 * and finally Three.js SimplifyModifier if WASM cannot initialize.
 */
async function simplifyOnMainThread(buffers, options, THREE_LIB = THREE) {
  const { targetRatio = 0.5, preserveUvSeams = true, weldEpsilon = 1e-4, targetError = 0.05 } = options;
  try {
    await MeshoptSimplifier.ready;
    const origVertCount = Math.floor(buffers.positions.length / 3);
    const srcIdx = buffers.indices || (() => {
      const arr = new Uint32Array(origVertCount);
      for (let i = 0; i < origVertCount; i++) arr[i] = i;
      return arr;
    })();

    // Simple vertex weld for non-indexed geometries
    const invEps = weldEpsilon > 0 ? 1 / weldEpsilon : 1e4;
    const invUvEps = 1e3;
    const map = new Map();
    const oldToNew = new Uint32Array(origVertCount);
    const wPos = [];
    const wNorm = buffers.normals ? [] : null;
    const wUv = buffers.uvs ? [] : null;
    const wSI = buffers.skinIndices ? [] : null;
    const wSW = buffers.skinWeights ? [] : null;
    let next = 0;

    for (let i = 0; i < origVertCount; i++) {
      const px = buffers.positions[i * 3];
      const py = buffers.positions[i * 3 + 1];
      const pz = buffers.positions[i * 3 + 2];
      let k = `${Math.round(px * invEps)},${Math.round(py * invEps)},${Math.round(pz * invEps)}`;
      if (preserveUvSeams && buffers.uvs) {
        k += `|${Math.round(buffers.uvs[i * 2] * invUvEps)},${Math.round(buffers.uvs[i * 2 + 1] * invUvEps)}`;
      }
      if (buffers.skinIndices) {
        k += `|${buffers.skinIndices[i * 4]},${buffers.skinIndices[i * 4 + 1]},${buffers.skinIndices[i * 4 + 2]},${buffers.skinIndices[i * 4 + 3]}`;
      }
      let m = map.get(k);
      if (m === undefined) {
        m = next++;
        map.set(k, m);
        wPos.push(px, py, pz);
        if (wNorm) wNorm.push(buffers.normals[i * 3], buffers.normals[i * 3 + 1], buffers.normals[i * 3 + 2]);
        if (wUv) wUv.push(buffers.uvs[i * 2], buffers.uvs[i * 2 + 1]);
        if (wSI && wSW) {
          wSI.push(buffers.skinIndices[i * 4], buffers.skinIndices[i * 4 + 1], buffers.skinIndices[i * 4 + 2], buffers.skinIndices[i * 4 + 3]);
          wSW.push(buffers.skinWeights[i * 4], buffers.skinWeights[i * 4 + 1], buffers.skinWeights[i * 4 + 2], buffers.skinWeights[i * 4 + 3]);
        }
      }
      oldToNew[i] = m;
    }

    const cleanIdxList = [];
    for (let t = 0; t < Math.floor(srcIdx.length / 3); t++) {
      const a = oldToNew[srcIdx[t * 3]];
      const b = oldToNew[srcIdx[t * 3 + 1]];
      const c = oldToNew[srcIdx[t * 3 + 2]];
      if (a !== b && b !== c && a !== c) cleanIdxList.push(a, b, c);
    }

    const posArr = new Float32Array(wPos);
    const idxArr = new Uint32Array(cleanIdxList);
    const targetIdxCount = Math.max(12, Math.floor((idxArr.length / 3) * Math.max(0.05, Math.min(1, targetRatio))) * 3);
    const flags = preserveUvSeams ? ['LockBorder'] : [];

    let [simpIdx] = MeshoptSimplifier.simplify(idxArr, posArr, 3, targetIdxCount, targetError, flags);
    if (simpIdx.length > targetIdxCount * 1.4) {
      const [relaxed] = MeshoptSimplifier.simplify(idxArr, posArr, 3, targetIdxCount, 0.35, []);
      if (relaxed.length >= 12 && relaxed.length < simpIdx.length) simpIdx = relaxed;
    }

    const [remap, uniqueCount] = MeshoptSimplifier.compactMesh(simpIdx);
    const outPos = new Float32Array(uniqueCount * 3);
    const outNorm = wNorm ? new Float32Array(uniqueCount * 3) : null;
    const outUv = wUv ? new Float32Array(uniqueCount * 2) : null;
    const outSI = wSI ? new Float32Array(uniqueCount * 4) : null;
    const outSW = wSW ? new Float32Array(uniqueCount * 4) : null;

    for (let o = 0; o < remap.length; o++) {
      const n = remap[o];
      if (n === 0xffffffff || n >= uniqueCount) continue;
      outPos[n * 3] = posArr[o * 3];
      outPos[n * 3 + 1] = posArr[o * 3 + 1];
      outPos[n * 3 + 2] = posArr[o * 3 + 2];
      if (outNorm) { outNorm[n * 3] = wNorm[o * 3]; outNorm[n * 3 + 1] = wNorm[o * 3 + 1]; outNorm[n * 3 + 2] = wNorm[o * 3 + 2]; }
      if (outUv) { outUv[n * 2] = wUv[o * 2]; outUv[n * 2 + 1] = wUv[o * 2 + 1]; }
      if (outSI && outSW) {
        outSI[n * 4] = wSI[o * 4]; outSI[n * 4 + 1] = wSI[o * 4 + 1]; outSI[n * 4 + 2] = wSI[o * 4 + 2]; outSI[n * 4 + 3] = wSI[o * 4 + 3];
        let w0 = Math.max(0, wSW[o * 4] || 0);
        let w1 = Math.max(0, wSW[o * 4 + 1] || 0);
        let w2 = Math.max(0, wSW[o * 4 + 2] || 0);
        let w3 = Math.max(0, wSW[o * 4 + 3] || 0);
        const sum = w0 + w1 + w2 + w3;
        if (sum > 1e-6) { w0 /= sum; w1 /= sum; w2 /= sum; w3 /= sum; } else { w0 = 1; w1 = 0; w2 = 0; w3 = 0; }
        outSW[n * 4] = w0; outSW[n * 4 + 1] = w1; outSW[n * 4 + 2] = w2; outSW[n * 4 + 3] = w3;
      }
    }

    return buildGeometryFromBuffers({
      positions: outPos,
      normals: outNorm,
      uvs: outUv,
      skinIndices: outSI,
      skinWeights: outSW,
      indices: simpIdx
    }, THREE_LIB);
  } catch (wasmErr) {
    console.warn('[MeshSimplifier] WASM simplify unavailable, falling back to SimplifyModifier:', wasmErr);
    const modifier = new SimplifyModifier();
    const tempGeom = buildGeometryFromBuffers(buffers, THREE);
    const vertCount = tempGeom.attributes.position.count;
    const removeCount = Math.max(0, Math.floor(vertCount * (1 - Math.max(0.1, Math.min(1, targetRatio)))));
    const simplified = modifier.modify(tempGeom, removeCount);
    tempGeom.dispose();
    const outBuf = extractGeometryBuffers(simplified);
    simplified.dispose();
    return outBuf ? buildGeometryFromBuffers(outBuf, THREE_LIB) : null;
  }
}

/**
 * Asynchronously simplifies a BufferGeometry inside the dedicated Web Worker (with automatic fallback).
 * Preserves UV seams, hard edges, and SkinnedMesh skinIndex/skinWeight attributes.
 */
export async function simplifyBufferGeometry(geometry, options = {}, THREE_LIB = THREE) {
  if (!geometry || !geometry.attributes?.position) return null;

  // Guardrail: preserve morph-target meshes untouched so facial/blendshape rigs never break
  if (geometry.morphAttributes && Object.keys(geometry.morphAttributes).length > 0) {
    return geometry.clone();
  }

  const targetRatio = Math.max(0.05, Math.min(1.0, Number(options.targetRatio ?? 0.5)));
  if (targetRatio >= 0.995) {
    return geometry.clone();
  }

  const buffers = extractGeometryBuffers(geometry);
  if (!buffers) return geometry.clone();

  const signal = options.signal || null;
  if (signal?.aborted) {
    throw new DOMException('Simplification cancelled', 'AbortError');
  }

  const worker = getOrCreateWorker();
  if (!worker) {
    return simplifyOnMainThread(buffers, options, THREE_LIB);
  }

  const jobId = ++jobSeq;
  const payload = {
    positions: buffers.positions,
    normals: buffers.normals,
    uvs: buffers.uvs,
    indices: buffers.indices,
    skinIndices: buffers.skinIndices,
    skinWeights: buffers.skinWeights,
    targetRatio,
    preserveUvSeams: options.preserveUvSeams !== false,
    weldEpsilon: options.weldEpsilon ?? 1e-4,
    targetError: options.targetError ?? 0.05
  };

  const transferables = [payload.positions.buffer];
  if (payload.normals) transferables.push(payload.normals.buffer);
  if (payload.uvs) transferables.push(payload.uvs.buffer);
  if (payload.indices) transferables.push(payload.indices.buffer);
  if (payload.skinIndices) transferables.push(payload.skinIndices.buffer);
  if (payload.skinWeights) transferables.push(payload.skinWeights.buffer);

  const workerResult = await new Promise((resolve, reject) => {
    const onAbort = () => {
      pendingJobs.delete(jobId);
      reject(new DOMException('Simplification cancelled', 'AbortError'));
    };
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }
    pendingJobs.set(jobId, {
      resolve: (res) => {
        if (signal) signal.removeEventListener('abort', onAbort);
        resolve(res);
      },
      reject: (err) => {
        if (signal) signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    });
    worker.postMessage({ jobId, payload }, transferables);
  });

  return buildGeometryFromBuffers(workerResult, THREE_LIB);
}

/**
 * Rebinds a simplified BufferGeometry to a Mesh or SkinnedMesh safely without altering boneInverses.
 */
export function assignGeometryPreservingSkin(mesh, newGeometry) {
  if (!mesh || !newGeometry) return;
  mesh.geometry = newGeometry;
  if (mesh.isSkinnedMesh && mesh.skeleton) {
    // Re-bind cleanly using the existing bindMatrix without touching skeleton.boneInverses
    if (mesh.bindMatrix) {
      mesh.bind(mesh.skeleton, mesh.bindMatrix);
    }
  }
}
