/**
 * AudioEngineController — Headless API-First Studio 44 Audio Controller
 *
 * Framework-agnostic pure JS controller powering both Studio 44 UI (`AudioStudioPanel`)
 * and upcoming `arSceneApi.js` / `window.StarWeAR.audio` programmatic bindings.
 * Every command method returns `{ ok: true, data }` or `{ ok: false, error }`.
 */

import {
  createAudioTrack,
  createDefaultAudioConfig,
  createReactiveBinding,
  exportAudioManifestJson,
  normalizeAudioConfig,
  sanitizeStep,
  validateAudioConfig
} from './audioSchema.js';
import {
  getCadenceById,
  getPresetById,
  getProgressionById
} from './soundLibrary.js';
import { audioContextManager } from './AudioContextManager.js';
import { SynthEngine } from './SynthEngine.js';
import { LookaheadScheduler } from './LookaheadScheduler.js';
import { AudioReactiveAnalyzer } from './AudioReactiveAnalyzer.js';
import { bounceAndUploadAudioStems } from './StemBouncer.js';

const MAX_HISTORY = 35;

export class AudioEngineController {
  constructor(initialConfig = null, { onConfigChange = null } = {}) {
    this._config = initialConfig
      ? normalizeAudioConfig(initialConfig)
      : createDefaultAudioConfig({ enabled: true });

    this._onConfigChange = onConfigChange;
    this._listeners = new Set();
    this._undoStack = [];
    this._redoStack = [];

    this._synth = null;
    this._scheduler = null;
    this._analyzer = null;
    this._fftRafId = null;

    this._state = {
      isPlaying: false,
      currentStep: -1,
      isBouncing: false,
      lifecycleSimState: 'idle', // 'idle' | 'found' | 'lost'
      bands: { bass: 0, mid: 0, high: 0, rms: 0, beatHit: 0 }
    };
  }

  _cloneConfig(cfg = this._config) {
    return JSON.parse(JSON.stringify(cfg));
  }

  _pushHistory() {
    this._undoStack.push(this._cloneConfig());
    if (this._undoStack.length > MAX_HISTORY) {
      this._undoStack.shift();
    }
    this._redoStack = [];
  }

  _ensureAudioGraph() {
    const ctx = audioContextManager.getContext();
    if (!ctx) return null;

    if (!this._synth || this._synth.ctx !== ctx) {
      this._synth = new SynthEngine(ctx, audioContextManager.getMasterGain());
      this._analyzer = new AudioReactiveAnalyzer(ctx, this._synth.getOutputNode());
      this._scheduler = new LookaheadScheduler({
        getAudioContext: () => audioContextManager.getContext(),
        getConfig: () => this._config,
        onScheduleStep: (track, stepObj, exactTime) => {
          this._synth.triggerTrackStep(track, stepObj, exactTime);
        },
        onVisualStep: (stepIndex) => {
          this._state.currentStep = stepIndex;
          this._emit();
        }
      });
    }

    this._synth.updateMasterSettings({
      masterVolume: this._config.masterVolume,
      masterFx: this._config.masterFx,
      bpm: this._config.bpm
    });
    return ctx;
  }

  _startFftLoop() {
    if (typeof window === 'undefined' || this._fftRafId) return;
    const tick = () => {
      if (this._analyzer) {
        this._state.bands = this._analyzer.sample();
        this._emit();
      }
      if (this._state.isPlaying || this._state.bands.rms > 0.008) {
        this._fftRafId = window.requestAnimationFrame(tick);
      } else {
        this._fftRafId = null;
      }
    };
    this._fftRafId = window.requestAnimationFrame(tick);
  }

  _stopFftLoop() {
    if (typeof window !== 'undefined' && this._fftRafId) {
      window.cancelAnimationFrame(this._fftRafId);
      this._fftRafId = null;
    }
  }

  _commitConfig(nextConfig, { recordHistory = true, notifyHost = true } = {}) {
    if (recordHistory) {
      this._pushHistory();
    }
    this._config = normalizeAudioConfig(nextConfig);
    if (this._synth) {
      this._synth.updateMasterSettings({
        masterVolume: this._config.masterVolume,
        masterFx: this._config.masterFx,
        bpm: this._config.bpm
      });
      this._synth.preloadTrackSamples(this._config.tracks);
    }
    if (notifyHost && typeof this._onConfigChange === 'function') {
      try {
        this._onConfigChange(this._cloneConfig());
      } catch (err) {
        console.warn('[AudioEngineController] onConfigChange error:', err);
      }
    }
    this._emit();
  }

  _emit() {
    const snapshot = this.getSnapshot();
    this._listeners.forEach((listener) => {
      try {
        listener(snapshot);
      } catch {
        /* ignore subscriber errors */
      }
    });
  }

  getSnapshot() {
    return {
      config: this._cloneConfig(),
      isPlaying: this._state.isPlaying,
      currentStep: this._state.currentStep,
      isBouncing: this._state.isBouncing,
      lifecycleSimState: this._state.lifecycleSimState,
      bands: { ...this._state.bands },
      canUndo: this._undoStack.length > 0,
      canRedo: this._redoStack.length > 0,
      isMuted: audioContextManager.isMuted()
    };
  }

  // ==========================================================================
  // SECTION 7 — API-FIRST PUBLIC CONTRACT
  // ==========================================================================

  getConfig() {
    return { ok: true, data: this._cloneConfig() };
  }

  loadConfig(audioConfigJson, { notifyHost = false } = {}) {
    try {
      const parsed =
        typeof audioConfigJson === 'string' ? JSON.parse(audioConfigJson) : audioConfigJson;
      const { valid, errors, config } = validateAudioConfig(parsed);
      if (!valid) {
        return { ok: false, error: errors.join(' ') };
      }
      this._commitConfig(config, { recordHistory: false, notifyHost });
      return { ok: true, data: this._cloneConfig() };
    } catch (err) {
      return { ok: false, error: err?.message || 'Invalid audio config payload.' };
    }
  }

  setTransport({ bpm, swing, loop, totalSteps, masterVolume, key, scale, projectTitle, enabled } = {}) {
    const next = {
      ...this._config,
      ...(bpm !== undefined ? { bpm } : {}),
      ...(swing !== undefined ? { swing } : {}),
      ...(loop !== undefined ? { loop } : {}),
      ...(totalSteps !== undefined ? { totalSteps } : {}),
      ...(masterVolume !== undefined ? { masterVolume } : {}),
      ...(key !== undefined ? { key } : {}),
      ...(scale !== undefined ? { scale } : {}),
      ...(projectTitle !== undefined ? { projectTitle } : {}),
      ...(enabled !== undefined ? { enabled } : {})
    };
    this._commitConfig(next);
    return { ok: true, data: this._cloneConfig() };
  }

  updateMasterFx(patch = {}) {
    const next = {
      ...this._config,
      masterFx: { ...this._config.masterFx, ...patch }
    };
    this._commitConfig(next);
    return { ok: true, data: next.masterFx };
  }

  updateLifecycle(patch = {}) {
    const next = {
      ...this._config,
      lifecycle: {
        ...this._config.lifecycle,
        ...patch,
        onTargetFound: {
          ...this._config.lifecycle.onTargetFound,
          ...(patch.onTargetFound || {})
        },
        onTargetLost: {
          ...this._config.lifecycle.onTargetLost,
          ...(patch.onTargetLost || {})
        }
      }
    };
    this._commitConfig(next);
    return { ok: true, data: this._config.lifecycle };
  }

  async play() {
    const ctx = this._ensureAudioGraph();
    if (!ctx) {
      return { ok: false, error: 'Web Audio API is unavailable in this environment.' };
    }
    await audioContextManager.unlock();
    await this._synth.preloadTrackSamples(this._config.tracks);

    this._scheduler.start();
    this._state.isPlaying = true;
    this._startFftLoop();
    this._emit();
    return { ok: true, data: { isPlaying: true } };
  }

  pause() {
    if (this._scheduler) this._scheduler.pause();
    this._state.isPlaying = false;
    this._emit();
    return { ok: true, data: { isPlaying: false } };
  }

  stop() {
    if (this._scheduler) this._scheduler.stop();
    this._state.isPlaying = false;
    this._state.currentStep = -1;
    this._stopFftLoop();
    this._state.bands = { bass: 0, mid: 0, high: 0, rms: 0, beatHit: 0 };
    this._emit();
    return { ok: true, data: { isPlaying: false, currentStep: -1 } };
  }

  addTrack({ presetId = null, name = '', category = null, customSampleUrl = null, steps = null, binding = null } = {}) {
    const preset = presetId ? getPresetById(presetId) : null;
    const resolvedCategory = category || preset?.category || (customSampleUrl ? 'custom' : 'drums');
    const resolvedName = name || preset?.name || 'Custom Audio Track';

    // Give soundscapes a starter step at index 0 so hitting Play works immediately
    let starterSteps = Array.isArray(steps) ? steps : [];
    if (starterSteps.length === 0 && resolvedCategory === 'soundscape') {
      starterSteps = [
        { index: 0, velocity: 0.85, note: preset?.defaultNote || 'C2', probability: 1.0 }
      ];
    }

    const newTrack = createAudioTrack({
      name: resolvedName,
      category: resolvedCategory,
      presetId: preset?.id || presetId || null,
      customSampleUrl,
      stepLength: this._config.totalSteps || 16,
      steps: starterSteps,
      reverbSend: preset?.synthParams?.reverbSend ?? (resolvedCategory === 'soundscape' ? 0.5 : 0.15),
      binding: binding || {
        mode: resolvedCategory === 'sfx' ? 'one_shot_trigger' : 'lifecycle_loop',
        triggerEvent: resolvedCategory === 'sfx' ? 'interaction:click' : 'mindar:targetFound',
        interactionCueId: resolvedCategory === 'sfx' ? preset?.id || null : null
      }
    });

    this._commitConfig({
      ...this._config,
      enabled: true,
      tracks: [...this._config.tracks, newTrack]
    });

    return { ok: true, data: newTrack };
  }

  updateTrack(trackId, patch = {}) {
    const idx = this._config.tracks.findIndex((t) => t.id === trackId);
    if (idx === -1) {
      return { ok: false, error: `Track "${trackId}" not found.` };
    }
    const existing = this._config.tracks[idx];
    const updated = createAudioTrack({
      ...existing,
      ...patch,
      id: existing.id,
      spatial: patch.spatial ? { ...existing.spatial, ...patch.spatial } : existing.spatial,
      binding: patch.binding ? { ...existing.binding, ...patch.binding } : existing.binding
    });
    const tracks = [...this._config.tracks];
    tracks[idx] = updated;
    this._commitConfig({ ...this._config, tracks });
    return { ok: true, data: updated };
  }

  removeTrack(trackId) {
    const exists = this._config.tracks.some((t) => t.id === trackId);
    if (!exists) {
      return { ok: false, error: `Track "${trackId}" not found.` };
    }
    const tracks = this._config.tracks.filter((t) => t.id !== trackId);
    this._commitConfig({ ...this._config, tracks });
    return { ok: true, data: { removedTrackId: trackId } };
  }

  toggleStep(trackId, stepIndex, { velocity = 0.85, note = null, forceActive = null } = {}) {
    const idx = this._config.tracks.findIndex((t) => t.id === trackId);
    if (idx === -1) {
      return { ok: false, error: `Track "${trackId}" not found.` };
    }
    const track = this._config.tracks[idx];
    const stepNum = Math.floor(Number(stepIndex));
    if (!Number.isFinite(stepNum) || stepNum < 0 || stepNum >= track.stepLength) {
      return { ok: false, error: `Invalid step index ${stepIndex}.` };
    }

    const existingStepIdx = track.steps.findIndex((s) => s.index === stepNum);
    let nextSteps = [...track.steps];
    let active = false;

    if (existingStepIdx >= 0 && forceActive !== true) {
      nextSteps.splice(existingStepIdx, 1);
      active = false;
    } else if (forceActive !== false) {
      const preset = track.presetId ? getPresetById(track.presetId) : null;
      const cleanStep = sanitizeStep({
        index: stepNum,
        velocity,
        note: note || preset?.defaultNote || 'C3',
        probability: 1.0
      });
      if (existingStepIdx >= 0) {
        nextSteps[existingStepIdx] = cleanStep;
      } else {
        nextSteps.push(cleanStep);
      }
      active = true;
    }

    const updatedTrack = createAudioTrack({ ...track, steps: nextSteps });
    const tracks = [...this._config.tracks];
    tracks[idx] = updatedTrack;
    this._commitConfig({ ...this._config, tracks });
    return { ok: true, data: { trackId, stepIndex: stepNum, active } };
  }

  loadCadencePreset(cadenceId, { replaceExistingDrums = true } = {}) {
    const cadence = getCadenceById(cadenceId);
    if (!cadence) {
      return { ok: false, error: `Cadence preset "${cadenceId}" not found.` };
    }

    const keptTracks = replaceExistingDrums
      ? this._config.tracks.filter((t) => t.category === 'soundscape' || t.category === 'sfx')
      : [...this._config.tracks];

    const cadenceTracks = cadence.tracks.map((t) =>
      createAudioTrack({
        ...t,
        stepLength: cadence.totalSteps || 16
      })
    );

    this._commitConfig({
      ...this._config,
      enabled: true,
      projectTitle: cadence.name,
      bpm: cadence.bpm,
      swing: cadence.swing,
      totalSteps: cadence.totalSteps || 16,
      key: cadence.key || this._config.key,
      scale: cadence.scale || this._config.scale,
      tracks: [...cadenceTracks, ...keptTracks]
    });

    return { ok: true, data: this._cloneConfig() };
  }

  loadChordProgression(progressionId) {
    const prog = getProgressionById(progressionId);
    if (!prog) {
      return { ok: false, error: `Chord progression "${progressionId}" not found.` };
    }

    const newTrack = createAudioTrack({
      name: `${prog.name} Chords`,
      category: 'synth',
      presetId: prog.presetId,
      volume: 0.72,
      reverbSend: 0.42,
      delaySend: 0.22,
      stepLength: 16,
      steps: prog.steps
    });

    this._commitConfig({
      ...this._config,
      enabled: true,
      key: prog.key || this._config.key,
      scale: prog.scale || this._config.scale,
      tracks: [...this._config.tracks, newTrack]
    });

    return { ok: true, data: newTrack };
  }

  async triggerCue(trackIdOrPresetId) {
    const ctx = this._ensureAudioGraph();
    if (!ctx) {
      return { ok: false, error: 'Web Audio API is unavailable.' };
    }
    await audioContextManager.unlock();

    const matchedTrack = this._config.tracks.find(
      (t) => t.id === trackIdOrPresetId || t.binding?.interactionCueId === trackIdOrPresetId
    );
    if (matchedTrack) {
      if (matchedTrack.customSampleUrl) {
        await this._synth.loadSampleBuffer(matchedTrack.customSampleUrl);
      }
      this._synth.triggerTrackStep(matchedTrack, { velocity: 0.92 }, ctx.currentTime);
      this._startFftLoop();
      return { ok: true, data: { triggered: matchedTrack.id } };
    }

    const triggeredPreset = this._synth.triggerPreset(trackIdOrPresetId);
    if (triggeredPreset) {
      this._startFftLoop();
      return { ok: true, data: { triggered: trackIdOrPresetId } };
    }

    return { ok: false, error: `Audio cue "${trackIdOrPresetId}" not found.` };
  }

  addReactiveBinding(bindingSpec = {}) {
    const binding = createReactiveBinding(bindingSpec);
    this._commitConfig({
      ...this._config,
      reactiveBindings: [...this._config.reactiveBindings, binding]
    });
    return { ok: true, data: binding };
  }

  updateReactiveBinding(bindingId, patch = {}) {
    const idx = this._config.reactiveBindings.findIndex((b) => b.id === bindingId);
    if (idx === -1) return { ok: false, error: `Reactive binding "${bindingId}" not found.` };
    const nextList = [...this._config.reactiveBindings];
    nextList[idx] = createReactiveBinding({ ...nextList[idx], ...patch, id: bindingId });
    this._commitConfig({ ...this._config, reactiveBindings: nextList });
    return { ok: true, data: nextList[idx] };
  }

  removeReactiveBinding(bindingId) {
    const nextList = this._config.reactiveBindings.filter((b) => b.id !== bindingId);
    this._commitConfig({ ...this._config, reactiveBindings: nextList });
    return { ok: true, data: { removedBindingId: bindingId } };
  }

  async bounceAndSave(batchId) {
    if (this._state.isBouncing) {
      return { ok: false, error: 'Stem bounce already in progress.' };
    }
    this._state.isBouncing = true;
    this._emit();

    try {
      const result = await bounceAndUploadAudioStems(batchId, this._config);
      this._commitConfig({
        ...this._config,
        bouncedStems: {
          masterMixUrl: result.masterMixUrl,
          manifestUrl: result.manifestUrl,
          bouncedAt: result.bouncedAt,
          durationSec: result.durationSec
        }
      });
      return { ok: true, data: result };
    } catch (err) {
      return { ok: false, error: err?.message || 'Stem bounce failed.' };
    } finally {
      this._state.isBouncing = false;
      this._emit();
    }
  }

  exportManifest() {
    return { ok: true, data: exportAudioManifestJson(this._config) };
  }

  // Lifecycle simulation helpers for Studio 44 AR Lifecycle Preview Dock
  async simulateTargetFound() {
    const ctx = this._ensureAudioGraph();
    if (!ctx) return { ok: false, error: 'Web Audio unavailable.' };
    await audioContextManager.unlock();

    const foundCfg = this._config.lifecycle?.onTargetFound || { action: 'fadeInAndPlay', durationMs: 600 };
    const fadeSec = Math.max(0.05, (foundCfg.durationMs || 600) / 1000);
    const outGain = this._synth.getOutputNode().gain;
    const targetVol = this._config.masterVolume ?? 0.82;

    if (foundCfg.action === 'fadeInAndPlay') {
      outGain.cancelScheduledValues(ctx.currentTime);
      outGain.setValueAtTime(0.001, ctx.currentTime);
      outGain.linearRampToValueAtTime(targetVol, ctx.currentTime + fadeSec);
    }

    if (foundCfg.action !== 'none') {
      await this.play();
    }

    // Fire any track bound to mindar:targetFound as a one-shot cue
    this._config.tracks.forEach((t) => {
      if (t.binding?.mode === 'one_shot_trigger' && t.binding?.triggerEvent === 'mindar:targetFound') {
        this._synth.triggerTrackStep(t, { velocity: 0.92 }, ctx.currentTime);
      }
    });

    this._state.lifecycleSimState = 'found';
    this._emit();
    return { ok: true, data: { lifecycleSimState: 'found' } };
  }

  simulateTargetLost() {
    const ctx = audioContextManager.getContext();
    const lostCfg = this._config.lifecycle?.onTargetLost || { action: 'fadeOutAndPause', durationMs: 800 };
    const fadeSec = Math.max(0.05, (lostCfg.durationMs || 800) / 1000);

    if (ctx && this._synth && (lostCfg.action === 'fadeOutAndPause' || lostCfg.action === 'fadeOutAndStop')) {
      const outGain = this._synth.getOutputNode().gain;
      outGain.cancelScheduledValues(ctx.currentTime);
      outGain.setValueAtTime(outGain.value, ctx.currentTime);
      outGain.linearRampToValueAtTime(0.001, ctx.currentTime + fadeSec);

      setTimeout(() => {
        if (lostCfg.action === 'fadeOutAndStop') {
          this.stop();
        } else {
          this.pause();
        }
        if (this._synth && audioContextManager.getContext()) {
          this._synth.getOutputNode().gain.setValueAtTime(
            this._config.masterVolume ?? 0.82,
            audioContextManager.getContext().currentTime
          );
        }
      }, Math.round(fadeSec * 1000) + 30);
    }

    this._state.lifecycleSimState = 'lost';
    this._emit();
    return { ok: true, data: { lifecycleSimState: 'lost' } };
  }

  undo() {
    if (this._undoStack.length === 0) return { ok: false, error: 'Nothing to undo.' };
    this._redoStack.push(this._cloneConfig());
    const prev = this._undoStack.pop();
    this._commitConfig(prev, { recordHistory: false });
    return { ok: true, data: this._cloneConfig() };
  }

  redo() {
    if (this._redoStack.length === 0) return { ok: false, error: 'Nothing to redo.' };
    this._undoStack.push(this._cloneConfig());
    const next = this._redoStack.pop();
    this._commitConfig(next, { recordHistory: false });
    return { ok: true, data: this._cloneConfig() };
  }

  getBands() {
    return { ...this._state.bands };
  }

  subscribe(listener) {
    if (typeof listener !== 'function') return () => {};
    this._listeners.add(listener);
    listener(this.getSnapshot());
    return () => this._listeners.delete(listener);
  }

  dispose() {
    this.stop();
    this._stopFftLoop();
    this._listeners.clear();
  }
}

export default AudioEngineController;
