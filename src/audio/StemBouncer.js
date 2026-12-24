/**
 * StemBouncer — Browser-Side OfflineAudioContext WAV Stem Renderer & Uploader
 *
 * Renders the full active loop (1, 2, or 4 bars) through the exact same SynthEngine
 * into a 16-bit PCM stereo WAV Blob (pure JS, zero external packages), and uploads
 * `master-loop.wav` + `audio-manifest.json` to Firebase Storage under `batches/{batchId}/audio/`.
 */

import { SynthEngine } from './SynthEngine.js';
import { exportAudioManifestJson, normalizeAudioConfig } from './audioSchema.js';

const MAX_SAMPLE_BYTES = 15 * 1024 * 1024; // 15 MB

function writeAsciiString(view, offset, str) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

/**
 * Pure-JS 16-bit PCM Stereo WAV encoder.
 * Accepts any Web Audio AudioBuffer (or mock `{ numberOfChannels, sampleRate, length, getChannelData }`).
 */
export function encodeAudioBufferToWavArrayBuffer(audioBuffer) {
  const numChannels = Math.min(2, audioBuffer.numberOfChannels || 2);
  const sampleRate = audioBuffer.sampleRate || 44100;
  const numFrames = audioBuffer.length;
  const bytesPerSample = 2; // 16-bit PCM
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = numFrames * blockAlign;
  const totalSize = 44 + dataSize;

  const buffer = new ArrayBuffer(totalSize);
  const view = new DataView(buffer);

  // RIFF header
  writeAsciiString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAsciiString(view, 8, 'WAVE');

  // fmt chunk
  writeAsciiString(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // AudioFormat = PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // BitsPerSample

  // data chunk
  writeAsciiString(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  const ch0 = audioBuffer.getChannelData(0);
  const ch1 = numChannels > 1 ? audioBuffer.getChannelData(1) : ch0;

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    const s0 = Math.max(-1, Math.min(1, ch0[i] || 0));
    view.setInt16(offset, s0 < 0 ? s0 * 0x8000 : s0 * 0x7fff, true);
    offset += 2;
    if (numChannels > 1) {
      const s1 = Math.max(-1, Math.min(1, ch1[i] || 0));
      view.setInt16(offset, s1 < 0 ? s1 * 0x8000 : s1 * 0x7fff, true);
      offset += 2;
    }
  }

  return buffer;
}

export function encodeAudioBufferToWavBlob(audioBuffer) {
  const wavArrayBuffer = encodeAudioBufferToWavArrayBuffer(audioBuffer);
  return new Blob([wavArrayBuffer], { type: 'audio/wav' });
}

/**
 * Renders the full active loop of `audioConfig` via `OfflineAudioContext`.
 */
export async function renderAudioConfigToBuffer(rawConfig, { sampleRate = 44100 } = {}) {
  if (typeof window === 'undefined') {
    throw new Error('OfflineAudioContext requires a browser environment.');
  }
  const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!OfflineCtx) {
    throw new Error('OfflineAudioContext is not supported in this browser.');
  }

  const config = normalizeAudioConfig(rawConfig);
  const bpm = Math.max(50, Math.min(200, config.bpm || 124));
  const swing = Math.max(0, Math.min(0.75, config.swing || 0));
  const totalSteps = Math.max(16, config.totalSteps || 16);
  const sixteenthSec = 60.0 / bpm / 4.0;
  const loopDurationSec = totalSteps * sixteenthSec;
  const tailSec = 0.25; // tiny clean fade tail
  const totalSamples = Math.ceil((loopDurationSec + tailSec) * sampleRate);

  const offlineCtx = new OfflineCtx(2, totalSamples, sampleRate);
  const synth = new SynthEngine(offlineCtx, offlineCtx.destination);
  synth.updateMasterSettings({
    masterVolume: config.masterVolume,
    masterFx: config.masterFx,
    bpm
  });

  await synth.preloadTrackSamples(config.tracks);

  const tracks = config.tracks || [];
  const hasSolo = tracks.some((t) => t && t.solo);

  let cursorTime = 0.01;
  for (let stepIdx = 0; stepIdx < totalSteps; stepIdx++) {
    for (let tIdx = 0; tIdx < tracks.length; tIdx++) {
      const track = tracks[tIdx];
      if (!track || track.muted) continue;
      if (hasSolo && !track.solo) continue;
      if (track.binding?.mode === 'one_shot_trigger') continue;

      const trackLen = Math.max(4, Number(track.stepLength) || totalSteps);
      const localIdx = stepIdx % trackLen;
      const stepObj = Array.isArray(track.steps)
        ? track.steps.find((s) => s.index === localIdx)
        : null;
      if (!stepObj) continue;

      synth.triggerTrackStep(track, stepObj, cursorTime);
    }

    const isEven = stepIdx % 2 === 0;
    const swingOffset = sixteenthSec * (swing * 0.5);
    cursorTime += isEven ? sixteenthSec + swingOffset : Math.max(0.02, sixteenthSec - swingOffset);
  }

  const renderedBuffer = await offlineCtx.startRendering();
  return {
    buffer: renderedBuffer,
    durationSec: Number(loopDurationSec.toFixed(2))
  };
}

/**
 * Bounces the current AudioConfig to WAV + manifest JSON and uploads both to Firebase Storage
 * under `batches/{batchId}/audio/`.
 */
export async function bounceAndUploadAudioStems(batchId, rawConfig) {
  const [{ ref, uploadBytes, getDownloadURL }, { storage }] = await Promise.all([
    import('firebase/storage'),
    import('../firebase.js')
  ]);
  const safeBatchId = String(batchId || `draft_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '_');
  const config = normalizeAudioConfig(rawConfig);

  const { buffer, durationSec } = await renderAudioConfigToBuffer(config);
  const wavBlob = encodeAudioBufferToWavBlob(buffer);

  const wavPath = `batches/${safeBatchId}/audio/master-loop.wav`;
  const wavRef = ref(storage, wavPath);
  await uploadBytes(wavRef, wavBlob, { contentType: 'audio/wav' });
  const masterMixUrl = await getDownloadURL(wavRef);

  const bouncedAt = new Date().toISOString();
  const updatedConfig = normalizeAudioConfig({
    ...config,
    bouncedStems: {
      masterMixUrl,
      manifestUrl: null,
      bouncedAt,
      durationSec
    }
  });

  const manifestJson = exportAudioManifestJson(updatedConfig);
  const manifestBlob = new Blob([manifestJson], { type: 'application/json' });
  const manifestPath = `batches/${safeBatchId}/audio/audio-manifest.json`;
  const manifestRef = ref(storage, manifestPath);
  await uploadBytes(manifestRef, manifestBlob, { contentType: 'application/json' });
  const manifestUrl = await getDownloadURL(manifestRef);

  return {
    masterMixUrl,
    manifestUrl,
    bouncedAt,
    durationSec,
    byteSize: wavBlob.size
  };
}

/**
 * Uploads a custom user audio sample (.mp3, .wav, .ogg; max 15 MB) to Firebase Storage.
 */
export async function uploadCustomAudioSample(batchId, file) {
  if (!file) throw new Error('No audio file selected.');
  if (file.size > MAX_SAMPLE_BYTES) {
    throw new Error('Audio sample exceeds the 15 MB file limit.');
  }
  const extMatch = String(file.name || '').toLowerCase().match(/\.(mp3|wav|ogg)$/);
  if (!extMatch) {
    throw new Error('Supported sample formats are .mp3, .wav, and .ogg.');
  }

  const [{ ref, uploadBytes, getDownloadURL }, { storage }] = await Promise.all([
    import('firebase/storage'),
    import('../firebase.js')
  ]);
  const safeBatchId = String(batchId || 'shared').replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeName = String(file.name || 'sample.wav').replace(/[^a-zA-Z0-9._-]/g, '_');
  const sampleId = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const path = `batches/${safeBatchId}/audio/samples/${sampleId}_${safeName}`;

  const storageRef = ref(storage, path);
  await uploadBytes(storageRef, file, { contentType: file.type || 'audio/mpeg' });
  const url = await getDownloadURL(storageRef);

  return {
    url,
    storagePath: path,
    name: file.name.replace(/\.(mp3|wav|ogg)$/i, '')
  };
}
