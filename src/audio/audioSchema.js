/**
 * Star weAR Audio Design Engine — Schema v2 (`starwear-ar-audio/v2`)
 *
 * Pure serializable data structures, validation, v1->v2 migration, and
 * audio-manifest.json export helpers.
 */

export const AUDIO_SCHEMA_ID = 'starwear-ar-audio/v2';
export const SUPPORTED_STEP_COUNTS = [16, 32, 64];
export const MUSICAL_KEYS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export const MUSICAL_SCALES = [
  { id: 'minor', label: 'Natural Minor' },
  { id: 'major', label: 'Major' },
  { id: 'dorian', label: 'Dorian' },
  { id: 'phrygian', label: 'Phrygian' },
  { id: 'pentatonic_minor', label: 'Minor Pentatonic' }
];
export const TRACK_CATEGORIES = ['soundscape', 'drums', 'synth', 'sfx', 'custom'];
export const BINDING_MODES = [
  { id: 'lifecycle_loop', label: 'Lifecycle Loop (Target Found)' },
  { id: 'one_shot_trigger', label: 'One-Shot / Interaction Cue' },
  { id: 'ambient_bed', label: 'Continuous Ambient Bed' }
];
export const REACTIVE_BANDS = [
  { id: 'bass', label: 'Bass (20–250 Hz)' },
  { id: 'mid', label: 'Mid (250–2k Hz)' },
  { id: 'high', label: 'High (2k–12k Hz)' },
  { id: 'rms', label: 'Overall Energy (RMS)' },
  { id: 'beatHit', label: 'Beat Transient Hit' }
];
export const REACTIVE_PROPERTIES = [
  { id: 'emissiveIntensity', label: 'Emissive Glow Intensity' },
  { id: 'scalePulse', label: 'Scale Pulse Multiplier' },
  { id: 'scatterShimmer', label: 'Scatter Shimmer Boost' },
  { id: 'lightIntensity', label: 'Light Intensity' },
  { id: 'rotationPulse', label: 'Rotation Energy' }
];

function clamp(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function generateAudioId(prefix = 'trk') {
  const rand = Math.random().toString(36).slice(2, 7);
  const ts = Date.now().toString(36).slice(-4);
  return `${prefix}_${ts}_${rand}`;
}

export function createDefaultMasterFx(overrides = {}) {
  return {
    reverbMix: clamp(overrides.reverbMix, 0, 1, 0.25),
    delayMix: clamp(overrides.delayMix, 0, 1, 0.15),
    delayFeedback: clamp(overrides.delayFeedback, 0, 0.85, 0.35),
    delayDivision: ['16n', '8n', '8nd', '4n'].includes(overrides.delayDivision)
      ? overrides.delayDivision
      : '8n',
    compressorEnabled: overrides.compressorEnabled !== false,
    limiterThresholdDb: clamp(overrides.limiterThresholdDb, -18, 0, -1.5)
  };
}

export function createDefaultLifecycle(overrides = {}) {
  const onFound = overrides.onTargetFound || {};
  const onLost = overrides.onTargetLost || {};
  return {
    onTargetFound: {
      action: ['fadeInAndPlay', 'playImmediate', 'none'].includes(onFound.action)
        ? onFound.action
        : 'fadeInAndPlay',
      durationMs: Math.round(clamp(onFound.durationMs, 0, 5000, 600))
    },
    onTargetLost: {
      action: ['fadeOutAndPause', 'fadeOutAndStop', 'continue', 'none'].includes(onLost.action)
        ? onLost.action
        : 'fadeOutAndPause',
      durationMs: Math.round(clamp(onLost.durationMs, 0, 5000, 800))
    },
    autoPlayInPreview: Boolean(overrides.autoPlayInPreview)
  };
}

export function sanitizeStep(step = {}, maxSteps = 64) {
  const index = Math.floor(clamp(step.index, 0, maxSteps - 1, 0));
  return {
    index,
    velocity: clamp(step.velocity, 0.05, 1.0, 0.85),
    note: typeof step.note === 'string' && step.note.trim() ? step.note.trim() : 'C3',
    probability: clamp(step.probability, 0.05, 1.0, 1.0),
    ...(Array.isArray(step.chordNotes) && step.chordNotes.length > 0
      ? { chordNotes: step.chordNotes.filter((n) => typeof n === 'string' && n.trim()) }
      : {})
  };
}

export function createAudioTrack(input = {}) {
  const category = TRACK_CATEGORIES.includes(input.category) ? input.category : 'drums';
  const stepLength = Math.floor(clamp(input.stepLength, 4, 64, 16));
  const rawSteps = Array.isArray(input.steps) ? input.steps : [];

  // Deduplicate by step index
  const stepMap = new Map();
  rawSteps.forEach((s) => {
    const clean = sanitizeStep(s, 64);
    if (clean.index < stepLength) {
      stepMap.set(clean.index, clean);
    }
  });
  const steps = Array.from(stepMap.values()).sort((a, b) => a.index - b.index);

  const rawSpatial = input.spatial || {};
  const rawBinding = input.binding || {};

  return {
    id: typeof input.id === 'string' && input.id.trim() ? input.id.trim() : generateAudioId('trk'),
    name: typeof input.name === 'string' && input.name.trim() ? input.name.trim().slice(0, 80) : 'Untitled Track',
    category,
    presetId: typeof input.presetId === 'string' && input.presetId.trim() ? input.presetId.trim() : null,
    customSampleUrl:
      typeof input.customSampleUrl === 'string' && input.customSampleUrl.trim()
        ? input.customSampleUrl.trim()
        : null,
    volume: clamp(input.volume, 0, 1.25, 0.78),
    pan: clamp(input.pan, -1, 1, 0),
    muted: Boolean(input.muted),
    solo: Boolean(input.solo),
    pitchSemitones: Math.round(clamp(input.pitchSemitones, -24, 24, 0)),
    filterCutoffHz: Math.round(clamp(input.filterCutoffHz, 80, 18000, 14000)),
    filterResonance: clamp(input.filterResonance, 0.2, 16, 1.0),
    reverbSend: clamp(input.reverbSend, 0, 1, category === 'soundscape' ? 0.45 : 0.15),
    delaySend: clamp(input.delaySend, 0, 1, category === 'synth' ? 0.2 : 0.05),
    stepLength,
    steps,
    spatial: {
      enabled: Boolean(rawSpatial.enabled),
      anchorTargetId:
        typeof rawSpatial.anchorTargetId === 'string' && rawSpatial.anchorTargetId.trim()
          ? rawSpatial.anchorTargetId.trim()
          : null,
      refDistance: clamp(rawSpatial.refDistance, 0.1, 20, 1.0),
      maxDistance: clamp(rawSpatial.maxDistance, 1, 100, 12.0),
      rolloffFactor: clamp(rawSpatial.rolloffFactor, 0.1, 5, 1.2)
    },
    binding: {
      mode: ['lifecycle_loop', 'one_shot_trigger', 'ambient_bed'].includes(rawBinding.mode)
        ? rawBinding.mode
        : category === 'sfx'
        ? 'one_shot_trigger'
        : 'lifecycle_loop',
      triggerEvent:
        typeof rawBinding.triggerEvent === 'string' && rawBinding.triggerEvent.trim()
          ? rawBinding.triggerEvent.trim()
          : 'mindar:targetFound',
      interactionCueId:
        typeof rawBinding.interactionCueId === 'string' && rawBinding.interactionCueId.trim()
          ? rawBinding.interactionCueId.trim()
          : null
    }
  };
}

export function createReactiveBinding(input = {}) {
  return {
    id: typeof input.id === 'string' && input.id.trim() ? input.id.trim() : generateAudioId('react'),
    band: ['bass', 'mid', 'high', 'rms', 'beatHit'].includes(input.band) ? input.band : 'bass',
    threshold: clamp(input.threshold, 0, 1, 0.55),
    smoothing: clamp(input.smoothing, 0, 0.96, 0.78),
    targetId: typeof input.targetId === 'string' ? input.targetId.trim() : 'model',
    property: [
      'emissiveIntensity',
      'scalePulse',
      'scatterShimmer',
      'lightIntensity',
      'rotationPulse'
    ].includes(input.property)
      ? input.property
      : 'emissiveIntensity',
    min: clamp(input.min, 0, 10, 0.2),
    max: clamp(input.max, 0, 20, 2.2)
  };
}

export function createDefaultAudioConfig(overrides = {}) {
  const totalSteps = SUPPORTED_STEP_COUNTS.includes(Number(overrides.totalSteps))
    ? Number(overrides.totalSteps)
    : 16;

  return {
    schema: AUDIO_SCHEMA_ID,
    enabled: overrides.enabled !== undefined ? Boolean(overrides.enabled) : true,
    projectTitle:
      typeof overrides.projectTitle === 'string' && overrides.projectTitle.trim()
        ? overrides.projectTitle.trim().slice(0, 100)
        : 'Studio 44 Spatial Score',
    bpm: Math.round(clamp(overrides.bpm, 50, 200, 124)),
    swing: clamp(overrides.swing, 0, 0.75, 0.08),
    loop: overrides.loop !== false,
    totalSteps,
    key: MUSICAL_KEYS.includes(overrides.key) ? overrides.key : 'C',
    scale: MUSICAL_SCALES.some((s) => s.id === overrides.scale) ? overrides.scale : 'minor',
    masterVolume: clamp(overrides.masterVolume, 0, 1.25, 0.82),
    masterFx: createDefaultMasterFx(overrides.masterFx),
    lifecycle: createDefaultLifecycle(overrides.lifecycle),
    reactiveBindings: Array.isArray(overrides.reactiveBindings)
      ? overrides.reactiveBindings.map(createReactiveBinding)
      : [],
    bouncedStems: overrides.bouncedStems && typeof overrides.bouncedStems === 'object'
      ? {
          masterMixUrl: overrides.bouncedStems.masterMixUrl || null,
          manifestUrl: overrides.bouncedStems.manifestUrl || null,
          bouncedAt: overrides.bouncedStems.bouncedAt || null,
          durationSec: Number.isFinite(Number(overrides.bouncedStems.durationSec))
            ? Number(overrides.bouncedStems.durationSec)
            : 0
        }
      : {
          masterMixUrl: null,
          manifestUrl: null,
          bouncedAt: null,
          durationSec: 0
        },
    tracks: Array.isArray(overrides.tracks) ? overrides.tracks.map(createAudioTrack) : []
  };
}

/**
 * Migrates legacy v1 audio manifests or partial configs into normalized starwear-ar-audio/v2.
 */
export function normalizeAudioConfig(raw) {
  if (!raw || typeof raw !== 'object') {
    return createDefaultAudioConfig({ enabled: false });
  }

  // Handle v1 prototype format if encountered (e.g. `tracks` with `activeSteps: number[]`)
  if (raw.schema === 'starwear-ar-audio/v1' || (!raw.schema && Array.isArray(raw.tracks))) {
    const migratedTracks = (raw.tracks || []).map((t) => {
      if (Array.isArray(t.activeSteps) && !Array.isArray(t.steps)) {
        return createAudioTrack({
          ...t,
          steps: t.activeSteps.map((idx) => ({ index: idx, velocity: 0.85, note: t.note || 'C3' }))
        });
      }
      return createAudioTrack(t);
    });
    return createDefaultAudioConfig({
      ...raw,
      schema: AUDIO_SCHEMA_ID,
      tracks: migratedTracks
    });
  }

  return createDefaultAudioConfig(raw);
}

/**
 * Validates a starwear-ar-audio/v2 config and returns `{ valid, errors, config }`.
 */
export function validateAudioConfig(raw) {
  const errors = [];
  if (!raw || typeof raw !== 'object') {
    return { valid: false, errors: ['Audio config must be a JSON object.'], config: null };
  }
  if (raw.bpm !== undefined && (Number(raw.bpm) < 50 || Number(raw.bpm) > 200)) {
    errors.push('BPM must be between 50 and 200.');
  }
  if (raw.totalSteps !== undefined && !SUPPORTED_STEP_COUNTS.includes(Number(raw.totalSteps))) {
    errors.push('totalSteps must be 16, 32, or 64.');
  }
  if (raw.tracks !== undefined && !Array.isArray(raw.tracks)) {
    errors.push('tracks must be an array.');
  }

  const normalized = normalizeAudioConfig(raw);
  return {
    valid: errors.length === 0,
    errors,
    config: normalized
  };
}

/**
 * Produces deterministic `audio-manifest.json` payload string for Firebase Storage or API export.
 */
export function exportAudioManifestJson(config) {
  const normalized = normalizeAudioConfig(config);
  return JSON.stringify(
    {
      ...normalized,
      exportedAt: new Date().toISOString()
    },
    null,
    2
  );
}
