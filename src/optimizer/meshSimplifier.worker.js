// src/optimizer/meshSimplifier.worker.js
// Dedicated Web Worker running meshoptimizer WASM decimation with Transferable ArrayBuffers.
// Preserves UV seams, hard edges, and SkinnedMesh (skinIndex / skinWeight) bindings.

import { MeshoptSimplifier } from 'meshoptimizer';

let wasmReadyPromise = null;

async function ensureMeshoptReady() {
  if (!wasmReadyPromise) {
    wasmReadyPromise = MeshoptSimplifier.ready;
  }
  await wasmReadyPromise;
}

/**
 * Welds duplicate vertices while respecting UV seams and skinning bone assignments.
 * Crucial for non-indexed geometries (ExtrudeGeometry, flat-shaded models, STL, etc.) so
 * meshoptimizer can collapse edges cleanly without tearing UV islands.
 */
function weldVertices({
  positions,
  normals,
  uvs,
  indices,
  skinIndices,
  skinWeights,
  weldEpsilon = 1e-4,
  preserveUvSeams = true
}) {
  const origVertCount = Math.floor(positions.length / 3);
  const srcIndices = indices && indices.length > 0
    ? indices
    : (() => {
        const seq = new Uint32Array(origVertCount);
        for (let i = 0; i < origVertCount; i++) seq[i] = i;
        return seq;
      })();

  const invEps = weldEpsilon > 0 ? 1 / weldEpsilon : 1e4;
  const invUvEps = 1 / 1e-3;
  const map = new Map();
  const oldToNew = new Uint32Array(origVertCount);

  const outPos = [];
  const outNorm = normals ? [] : null;
  const outUv = uvs ? [] : null;
  const outSkinIdx = skinIndices ? [] : null;
  const outSkinWgt = skinWeights ? [] : null;

  let nextIdx = 0;

  for (let i = 0; i < origVertCount; i++) {
    const px = positions[i * 3];
    const py = positions[i * 3 + 1];
    const pz = positions[i * 3 + 2];

    let key = `${Math.round(px * invEps)},${Math.round(py * invEps)},${Math.round(pz * invEps)}`;

    if (preserveUvSeams && uvs) {
      const u = uvs[i * 2];
      const v = uvs[i * 2 + 1];
      key += `|${Math.round(u * invUvEps)},${Math.round(v * invUvEps)}`;
    }

    if (skinIndices && skinWeights) {
      const s0 = skinIndices[i * 4];
      const s1 = skinIndices[i * 4 + 1];
      const s2 = skinIndices[i * 4 + 2];
      const s3 = skinIndices[i * 4 + 3];
      key += `|${s0},${s1},${s2},${s3}`;
    }

    let mapped = map.get(key);
    if (mapped === undefined) {
      mapped = nextIdx++;
      map.set(key, mapped);
      outPos.push(px, py, pz);
      if (outNorm) {
        outNorm.push(normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]);
      }
      if (outUv) {
        outUv.push(uvs[i * 2], uvs[i * 2 + 1]);
      }
      if (outSkinIdx && outSkinWgt) {
        outSkinIdx.push(
          skinIndices[i * 4],
          skinIndices[i * 4 + 1],
          skinIndices[i * 4 + 2],
          skinIndices[i * 4 + 3]
        );
        outSkinWgt.push(
          skinWeights[i * 4],
          skinWeights[i * 4 + 1],
          skinWeights[i * 4 + 2],
          skinWeights[i * 4 + 3]
        );
      }
    }
    oldToNew[i] = mapped;
  }

  // Remap triangle indices and drop degenerate triangles
  const triCount = Math.floor(srcIndices.length / 3);
  const cleanIndices = [];
  for (let t = 0; t < triCount; t++) {
    const a = oldToNew[srcIndices[t * 3]];
    const b = oldToNew[srcIndices[t * 3 + 1]];
    const c = oldToNew[srcIndices[t * 3 + 2]];
    if (a !== b && b !== c && a !== c) {
      cleanIndices.push(a, b, c);
    }
  }

  return {
    positions: new Float32Array(outPos),
    normals: outNorm ? new Float32Array(outNorm) : null,
    uvs: outUv ? new Float32Array(outUv) : null,
    skinIndices: outSkinIdx ? new Float32Array(outSkinIdx) : null,
    skinWeights: outSkinWgt ? new Float32Array(outSkinWgt) : null,
    indices: new Uint32Array(cleanIndices)
  };
}

/**
 * Core simplification routine using MeshoptSimplifier WASM.
 */
async function runMeshoptSimplification(payload) {
  await ensureMeshoptReady();

  const {
    positions: rawPositions,
    normals: rawNormals,
    uvs: rawUvs,
    indices: rawIndices,
    skinIndices: rawSkinIndices,
    skinWeights: rawSkinWeights,
    targetRatio = 0.5,
    preserveUvSeams = true,
    weldEpsilon = 1e-4,
    targetError = 0.05
  } = payload;

  const welded = weldVertices({
    positions: rawPositions,
    normals: rawNormals,
    uvs: rawUvs,
    indices: rawIndices,
    skinIndices: rawSkinIndices,
    skinWeights: rawSkinWeights,
    weldEpsilon,
    preserveUvSeams
  });

  const srcTriCount = Math.floor(welded.indices.length / 3);
  if (srcTriCount <= 4 || targetRatio >= 0.995) {
    return {
      positions: welded.positions,
      normals: welded.normals,
      uvs: welded.uvs,
      skinIndices: welded.skinIndices,
      skinWeights: welded.skinWeights,
      indices: welded.indices,
      originalTriangles: Math.floor((rawIndices ? rawIndices.length : rawPositions.length / 3) / 3),
      simplifiedTriangles: srcTriCount,
      error: 0
    };
  }

  const clampedRatio = Math.max(0.05, Math.min(1.0, Number(targetRatio) || 0.5));
  const targetTriCount = Math.max(4, Math.floor(srcTriCount * clampedRatio));
  const targetIndexCount = targetTriCount * 3;
  const flags = preserveUvSeams ? ['LockBorder'] : [];

  const vertCount = Math.floor(welded.positions.length / 3);
  let simplifiedIndices = null;
  let achievedError = 0;

  // Use attribute-aware simplification when UVs or normals are present
  const hasAttrs = Boolean(welded.normals || welded.uvs);
  if (hasAttrs && typeof MeshoptSimplifier.simplifyWithAttributes === 'function') {
    const stride = (welded.normals ? 3 : 0) + (welded.uvs ? 2 : 0);
    const attrBuf = new Float32Array(vertCount * stride);
    const weights = [];
    if (welded.normals) weights.push(0.5, 0.5, 0.5);
    if (welded.uvs) weights.push(preserveUvSeams ? 1.0 : 0.35, preserveUvSeams ? 1.0 : 0.35);

    for (let i = 0; i < vertCount; i++) {
      let off = i * stride;
      if (welded.normals) {
        attrBuf[off++] = welded.normals[i * 3];
        attrBuf[off++] = welded.normals[i * 3 + 1];
        attrBuf[off++] = welded.normals[i * 3 + 2];
      }
      if (welded.uvs) {
        attrBuf[off++] = welded.uvs[i * 2];
        attrBuf[off++] = welded.uvs[i * 2 + 1];
      }
    }

    [simplifiedIndices, achievedError] = MeshoptSimplifier.simplifyWithAttributes(
      welded.indices,
      welded.positions,
      3,
      attrBuf,
      stride,
      weights,
      null,
      targetIndexCount,
      targetError,
      flags
    );

    // If strict error bound stopped well short of the requested reduction, relax error gently
    if (simplifiedIndices.length > targetIndexCount * 1.35 && targetError < 0.25) {
      const [relaxedIndices, relaxedErr] = MeshoptSimplifier.simplifyWithAttributes(
        welded.indices,
        welded.positions,
        3,
        attrBuf,
        stride,
        weights,
        null,
        targetIndexCount,
        0.25,
        flags
      );
      if (relaxedIndices.length >= 12 && relaxedIndices.length < simplifiedIndices.length) {
        simplifiedIndices = relaxedIndices;
        achievedError = relaxedErr;
      }
    }
  } else {
    [simplifiedIndices, achievedError] = MeshoptSimplifier.simplify(
      welded.indices,
      welded.positions,
      3,
      targetIndexCount,
      targetError,
      flags
    );
  }

  // Fallback to permissive simplify if still over target on heavily segmented geometry
  if (simplifiedIndices.length > targetIndexCount * 1.6 && typeof MeshoptSimplifier.simplify === 'function') {
    const [permIndices, permErr] = MeshoptSimplifier.simplify(
      welded.indices,
      welded.positions,
      3,
      targetIndexCount,
      0.5,
      []
    );
    if (permIndices.length >= 12 && permIndices.length < simplifiedIndices.length) {
      simplifiedIndices = permIndices;
      achievedError = permErr;
    }
  }

  // Compact mesh vertex buffers using meshoptimizer's remap table
  const [remap, uniqueVertCount] = MeshoptSimplifier.compactMesh(simplifiedIndices);

  const outPositions = new Float32Array(uniqueVertCount * 3);
  const outNormals = welded.normals ? new Float32Array(uniqueVertCount * 3) : null;
  const outUvs = welded.uvs ? new Float32Array(uniqueVertCount * 2) : null;
  const outSkinIndices = welded.skinIndices ? new Float32Array(uniqueVertCount * 4) : null;
  const outSkinWeights = welded.skinWeights ? new Float32Array(uniqueVertCount * 4) : null;

  for (let oldIdx = 0; oldIdx < remap.length; oldIdx++) {
    const newIdx = remap[oldIdx];
    if (newIdx === 0xffffffff || newIdx >= uniqueVertCount) continue;

    outPositions[newIdx * 3] = welded.positions[oldIdx * 3];
    outPositions[newIdx * 3 + 1] = welded.positions[oldIdx * 3 + 1];
    outPositions[newIdx * 3 + 2] = welded.positions[oldIdx * 3 + 2];

    if (outNormals) {
      outNormals[newIdx * 3] = welded.normals[oldIdx * 3];
      outNormals[newIdx * 3 + 1] = welded.normals[oldIdx * 3 + 1];
      outNormals[newIdx * 3 + 2] = welded.normals[oldIdx * 3 + 2];
    }
    if (outUvs) {
      outUvs[newIdx * 2] = welded.uvs[oldIdx * 2];
      outUvs[newIdx * 2 + 1] = welded.uvs[oldIdx * 2 + 1];
    }
    if (outSkinIndices && outSkinWeights) {
      outSkinIndices[newIdx * 4] = welded.skinIndices[oldIdx * 4];
      outSkinIndices[newIdx * 4 + 1] = welded.skinIndices[oldIdx * 4 + 1];
      outSkinIndices[newIdx * 4 + 2] = welded.skinIndices[oldIdx * 4 + 2];
      outSkinIndices[newIdx * 4 + 3] = welded.skinIndices[oldIdx * 4 + 3];

      // Strictly re-normalize skinWeights so sum(w_0..w_3) == 1.0
      let w0 = Math.max(0, welded.skinWeights[oldIdx * 4] || 0);
      let w1 = Math.max(0, welded.skinWeights[oldIdx * 4 + 1] || 0);
      let w2 = Math.max(0, welded.skinWeights[oldIdx * 4 + 2] || 0);
      let w3 = Math.max(0, welded.skinWeights[oldIdx * 4 + 3] || 0);
      const sum = w0 + w1 + w2 + w3;
      if (sum > 1e-6) {
        const inv = 1 / sum;
        w0 *= inv;
        w1 *= inv;
        w2 *= inv;
        w3 *= inv;
      } else {
        w0 = 1;
        w1 = 0;
        w2 = 0;
        w3 = 0;
      }
      outSkinWeights[newIdx * 4] = w0;
      outSkinWeights[newIdx * 4 + 1] = w1;
      outSkinWeights[newIdx * 4 + 2] = w2;
      outSkinWeights[newIdx * 4 + 3] = w3;
    }
  }

  return {
    positions: outPositions,
    normals: outNormals,
    uvs: outUvs,
    skinIndices: outSkinIndices,
    skinWeights: outSkinWeights,
    indices: simplifiedIndices,
    originalTriangles: Math.floor((rawIndices ? rawIndices.length : rawPositions.length / 3) / 3),
    simplifiedTriangles: Math.floor(simplifiedIndices.length / 3),
    error: achievedError
  };
}

self.onmessage = async (event) => {
  const { jobId, payload } = event.data || {};
  try {
    const result = await runMeshoptSimplification(payload);
    const transferables = [
      result.positions.buffer,
      result.indices.buffer
    ];
    if (result.normals) transferables.push(result.normals.buffer);
    if (result.uvs) transferables.push(result.uvs.buffer);
    if (result.skinIndices) transferables.push(result.skinIndices.buffer);
    if (result.skinWeights) transferables.push(result.skinWeights.buffer);

    self.postMessage({ jobId, ok: true, result }, transferables);
  } catch (err) {
    self.postMessage({
      jobId,
      ok: false,
      error: err?.message || String(err)
    });
  }
};
