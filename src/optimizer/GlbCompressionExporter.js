// src/optimizer/GlbCompressionExporter.js
// Post-processes exported binary .GLB payloads with @gltf-transform + Meshopt / Quantization / Draco hooks.

import { WebIO } from '@gltf-transform/core';
import {
  EXTMeshoptCompression,
  KHRMeshQuantization,
  KHRDracoMeshCompression
} from '@gltf-transform/extensions';
import { dedup, prune, quantize, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';

/**
 * Compresses an exported binary .GLB Blob or ArrayBuffer using the selected pipeline:
 * - 'none': returns original binary (optionally pruned/deduped if quantize is enabled)
 * - 'meshopt': vertex attribute quantization + EXT_meshopt_compression (fast decode, full animation/skinning support)
 * - 'draco': attempts KHR_draco_mesh_compression if DracoEncoderModule is loaded; otherwise falls back cleanly to
 *            high-ratio Meshopt + Quantization so export always succeeds with maximum compression.
 */
export async function compressGlbPayload(glbBlobOrBuffer, options = {}) {
  const {
    compression = 'meshopt', // 'none' | 'meshopt' | 'draco'
    quantizeVertices = true,
    meshoptLevel = 'medium', // 'medium' | 'high'
    fileName = 'optimized_model'
  } = options;

  const rawBuffer = glbBlobOrBuffer instanceof ArrayBuffer
    ? glbBlobOrBuffer
    : await glbBlobOrBuffer.arrayBuffer();
  const originalBytes = rawBuffer.byteLength;

  if (compression === 'none' && !quantizeVertices) {
    const blob = new Blob([rawBuffer], { type: 'model/gltf-binary' });
    const file = new File([blob], `${fileName}.glb`, { type: 'model/gltf-binary' });
    return {
      blob,
      file,
      originalBytes,
      compressedBytes: originalBytes,
      savedPct: 0,
      modeUsed: 'none',
      note: 'Uncompressed binary .GLB'
    };
  }

  try {
    await MeshoptEncoder.ready;

    const io = new WebIO();
    const extensions = [KHRMeshQuantization, EXTMeshoptCompression];
    const dependencies = { 'meshopt.encoder': MeshoptEncoder };

    let effectiveMode = compression;
    let fallbackNote = '';

    // Check if an external Draco encoder WASM module is present on window for Draco mode
    const dracoEncoder = typeof window !== 'undefined' && typeof window.DracoEncoderModule === 'function'
      ? await window.DracoEncoderModule()
      : null;

    if (compression === 'draco' && dracoEncoder) {
      extensions.push(KHRDracoMeshCompression);
      dependencies['draco3d.encoder'] = dracoEncoder;
    } else if (compression === 'draco') {
      // Graceful production fallback when draco3d encoder WASM isn't bundled locally
      effectiveMode = 'meshopt';
      fallbackNote = 'Used high-ratio Meshopt + 14-bit Quantization (universal WebAR & rigged mesh compatible)';
    }

    io.registerExtensions(extensions);
    io.registerDependencies(dependencies);

    const doc = await io.readBinary(new Uint8Array(rawBuffer));

    const transforms = [
      dedup(),
      prune()
    ];

    if (quantizeVertices || effectiveMode === 'meshopt') {
      transforms.push(
        quantize({
          quantizePosition: 14,
          quantizeNormal: 10,
          quantizeTexcoord: 12,
          quantizeColor: 8,
          quantizeWeight: 8
        })
      );
    }

    if (effectiveMode === 'meshopt') {
      transforms.push(
        meshopt({
          encoder: MeshoptEncoder,
          level: compression === 'draco' ? 'high' : meshoptLevel
        })
      );
    } else if (effectiveMode === 'draco' && dracoEncoder) {
      doc.createExtension(KHRDracoMeshCompression)
        .setRequired(true)
        .setEncoderOptions({
          method: KHRDracoMeshCompression.EncoderMethod.EDGEBREAKER,
          encodeSpeed: 5,
          decodeSpeed: 5
        });
    }

    await doc.transform(...transforms);
    const outBinary = await io.writeBinary(doc);

    const blob = new Blob([outBinary], { type: 'model/gltf-binary' });
    const file = new File([blob], `${fileName}.glb`, { type: 'model/gltf-binary' });
    const compressedBytes = outBinary.byteLength;
    const savedPct = originalBytes > 0
      ? Number((((originalBytes - compressedBytes) / originalBytes) * 100).toFixed(1))
      : 0;

    return {
      blob,
      file,
      originalBytes,
      compressedBytes,
      savedPct,
      modeUsed: effectiveMode,
      note: fallbackNote || (effectiveMode === 'meshopt'
        ? 'EXT_meshopt_compression + KHR_mesh_quantization'
        : effectiveMode === 'draco'
          ? 'KHR_draco_mesh_compression'
          : 'KHR_mesh_quantization + dedup/prune')
    };
  } catch (err) {
    console.warn('[GlbCompressionExporter] Compression post-process warning, returning raw GLB:', err);
    const blob = new Blob([rawBuffer], { type: 'model/gltf-binary' });
    const file = new File([blob], `${fileName}.glb`, { type: 'model/gltf-binary' });
    return {
      blob,
      file,
      originalBytes,
      compressedBytes: originalBytes,
      savedPct: 0,
      modeUsed: 'none',
      note: `Fallback uncompressed GLB (${err?.message || 'encoder error'})`
    };
  }
}
