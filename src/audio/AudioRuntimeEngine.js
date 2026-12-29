/**
 * AudioRuntimeEngine — Lightweight Production WebAR & 3D Preview Audio Runtime
 *
 * Shared across `ARTest.jsx`, `ProductViewer.jsx`, and `ARExperience.jsx`.
 * - Hydrates from `ar_config.audioConfig` (`starwear-ar-audio/v2`)
 * - Prefers streaming/playing bounced WAV stem (`bouncedStems.masterMixUrl`) when present,
 *   with seamless fallback to procedural `LookaheadScheduler` + `SynthEngine`
 * - Supports 3D spatial audio anchoring (`PannerNode` / `THREE.AudioListener`)
 * - Handles MindAR `onTargetFound` / `onTargetLost` smooth gain ramps
 * - Drives real-time FFT `reactiveBindings` in `update()`
 * - Exposes InteractionRuntime hooks: `playCue`, `stopCue`, `crossfadeTrack`, `setAudioEnergy`, `setMuted`
 */

import { normalizeAudioConfig } from './audioSchema.js';
import { audioContextManager } from './AudioContextManager.js';
import { SynthEngine } from './SynthEngine.js';
import { LookaheadScheduler } from './LookaheadScheduler.js';
import { AudioReactiveAnalyzer, applyReactiveBindingsToScene } from './AudioReactiveAnalyzer.js';

export class AudioRuntimeEngine {
  constructor(rawConfig = null, {
    THREE_LIB = null,
    getCamera = null,
    resolveTarget = null,
    startMuted = false,
    syncGlobalMute = false
  } = {}) {
    this._config = normalizeAudioConfig(rawConfig);
    this._THREE = THREE_LIB;
    this._getCamera = getCamera;
    this._resolveTarget = resolveTarget;
    this._syncGlobalMute = syncGlobalMute;

    this._muted = Boolean(startMuted);
    this._isPlaying = false;
    this._energyMultiplier = 1.0;
    this._fadeTimer = null;
    this._pendingPlayRequest = null;
    this._disposed = false;

    this._runtimeGain = null;
    this._synth = null;
    this._scheduler = null;
    this._analyzer = null;

    // Bounced WAV loop playback state
    this._stemBuffer = null;
    this._stemSource = null;
    this._stemLoadPromise = null;

    // Spatial PannerNodes keyed by trackId
    this._spatialNodes = new Map();
    this._tempWorldPos = THREE_LIB ? new THREE_LIB.Vector3() : null;
    this._tempCamPos = THREE_LIB ? new THREE_LIB.Vector3() : null;
    this._tempCamForward = THREE_LIB ? new THREE_LIB.Vector3() : null;
    this._tempCamUp = THREE_LIB ? new THREE_LIB.Vector3() : null;

    this._unsubGlobalMute = null;
    if (this._syncGlobalMute) {
      this._unsubGlobalMute = audioContextManager.onMuteChange((muted) => {
        this.setMuted(muted);
      });
    }

    this._unsubUnlock = audioContextManager.onUnlock(() => {
      if (this._disposed || this._muted || !this._pendingPlayRequest) return;
      const req = this._pendingPlayRequest;
      this._pendingPlayRequest = null;
      this.play(req);
    });
  }

  hasPlayableAudio() {
    if (!this._config?.enabled) return false;
    const hasTracks = Array.isArray(this._config.tracks) && this._config.tracks.length > 0;
    const hasStem = Boolean(this._config.bouncedStems?.masterMixUrl);
    return hasTracks || hasStem;
  }

  getConfig() {
    return this._config;
  }

  isMuted() {
    return this._muted;
  }

  isPlaying() {
    return this._isPlaying;
  }

  _ensureGraph() {
    if (this._disposed) return null;
    const ctx = audioContextManager.getContext();
    if (!ctx) return null;

    if (!this._runtimeGain || this._runtimeGain.context !== ctx) {
      this._runtimeGain = ctx.createGain();
      this._runtimeGain.gain.value = this._muted ? 0 : this._effectiveGain();
      this._runtimeGain.connect(audioContextManager.getMasterGain());

      this._synth = new SynthEngine(ctx, this._runtimeGain);
      this._analyzer = new AudioReactiveAnalyzer(ctx, this._runtimeGain);
      this._scheduler = new LookaheadScheduler({
        getAudioContext: () => audioContextManager.getContext(),
        getConfig: () => this._config,
        onScheduleStep: (track, stepObj, exactTime) => {
          const spatialOutput = this._getOrCreateSpatialNode(track, ctx);
          this._synth.triggerTrackStep(track, stepObj, exactTime, {
            outputNode: spatialOutput
          });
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

  _effectiveGain() {
    return Math.min(1.25, Math.max(0, (this._config.masterVolume ?? 0.82) * this._energyMultiplier));
  }

  _getOrCreateSpatialNode(track, ctx) {
    if (!track?.spatial?.enabled || typeof ctx.createPanner !== 'function') {
      return null;
    }
    if (this._spatialNodes.has(track.id)) {
      return this._spatialNodes.get(track.id).panner;
    }

    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = track.spatial.refDistance ?? 1.0;
    panner.maxDistance = track.spatial.maxDistance ?? 12.0;
    panner.rolloffFactor = track.spatial.rolloffFactor ?? 1.2;
    panner.connect(this._runtimeGain);

    this._spatialNodes.set(track.id, {
      panner,
      anchorTargetId: track.spatial.anchorTargetId || 'model'
    });
    return panner;
  }

  async _preloadBouncedStem() {
    const url = this._config?.bouncedStems?.masterMixUrl;
    if (!url || this._stemBuffer) return this._stemBuffer;
    if (this._stemLoadPromise) return this._stemLoadPromise;

    const ctx = this._ensureGraph();
    if (!ctx) return null;

    this._stemLoadPromise = (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(buf);
        if (!this._disposed) {
          this._stemBuffer = decoded;
        }
        return decoded;
      } catch (err) {
        console.warn('[AudioRuntimeEngine] Bounced stem load fallback to procedural:', err?.message || err);
        return null;
      } finally {
        this._stemLoadPromise = null;
      }
    })();

    return this._stemLoadPromise;
  }

  _stopStemSource() {
    if (this._stemSource) {
      try {
        this._stemSource.stop();
        this._stemSource.disconnect();
      } catch {
        /* ignore */
      }
      this._stemSource = null;
    }
  }

  async play({ fadeInMs = 0, triggerTargetFoundOneShots = false } = {}) {
    if (this._disposed || !this.hasPlayableAudio()) return false;
    const ctx = this._ensureGraph();
    if (!ctx) return false;

    const unlocked = await audioContextManager.unlock();
    if (this._disposed) return false;
    if (!unlocked || ctx.state !== 'running') {
      // Browser autoplay policy blocked AudioContext until a user gesture — resume automatically once unlocked
      this._pendingPlayRequest = { fadeInMs, triggerTargetFoundOneShots };
      return false;
    }

    this._pendingPlayRequest = null;

    // Cancel pending targetLost pause timer
    if (this._fadeTimer) {
      clearTimeout(this._fadeTimer);
      this._fadeTimer = null;
    }

    // Prefer bounced WAV loop if available; fall back seamlessly to procedural LookaheadScheduler
    const stem = await this._preloadBouncedStem();
    if (this._disposed) return false;

    if (stem) {
      this._scheduler?.pause();
      if (!this._stemSource) {
        const src = ctx.createBufferSource();
        src.buffer = stem;
        src.loop = this._config.loop !== false;
        src.connect(this._runtimeGain);
        src.start(0);
        this._stemSource = src;
      }
    } else {
      await this._synth.preloadTrackSamples(this._config.tracks);
      if (this._disposed) return false;
      this._scheduler.start();
    }

    this._isPlaying = true;

    const now = ctx.currentTime;
    const targetGain = this._muted ? 0 : this._effectiveGain();
    this._runtimeGain.gain.cancelScheduledValues(now);
    if (fadeInMs > 20 && !this._muted) {
      this._runtimeGain.gain.setValueAtTime(0.001, now);
      this._runtimeGain.gain.linearRampToValueAtTime(targetGain, now + fadeInMs / 1000);
    } else {
      this._runtimeGain.gain.setTargetAtTime(targetGain, now, 0.03);
    }

    if (triggerTargetFoundOneShots && !this._muted) {
      (this._config.tracks || []).forEach((t) => {
        if (t.binding?.mode === 'one_shot_trigger' && t.binding?.triggerEvent === 'mindar:targetFound') {
          this.playCue(t.id);
        }
      });
    }

    return true;
  }

  pause({ fadeOutMs = 0 } = {}) {
    this._pendingPlayRequest = null;
    if (!this._isPlaying) return;
    const ctx = audioContextManager.getContext();

    if (fadeOutMs > 20 && ctx && this._runtimeGain) {
      const now = ctx.currentTime;
      this._runtimeGain.gain.cancelScheduledValues(now);
      this._runtimeGain.gain.setValueAtTime(this._runtimeGain.gain.value, now);
      this._runtimeGain.gain.linearRampToValueAtTime(0.0005, now + fadeOutMs / 1000);

      if (this._fadeTimer) clearTimeout(this._fadeTimer);
      this._fadeTimer = setTimeout(() => {
        this._fadeTimer = null;
        this._scheduler?.pause();
        this._stopStemSource();
        this._isPlaying = false;
      }, fadeOutMs + 35);
    } else {
      this._scheduler?.pause();
      this._stopStemSource();
      this._isPlaying = false;
    }
  }

  stop() {
    this._pendingPlayRequest = null;
    if (this._fadeTimer) {
      clearTimeout(this._fadeTimer);
      this._fadeTimer = null;
    }
    this._scheduler?.stop();
    this._stopStemSource();
    this._isPlaying = false;
  }

  setMuted(muted) {
    const next = Boolean(muted);
    this._muted = next;
    const ctx = audioContextManager.getContext();
    if (ctx && this._runtimeGain) {
      const now = ctx.currentTime;
      this._runtimeGain.gain.cancelScheduledValues(now);
      this._runtimeGain.gain.setTargetAtTime(next ? 0 : this._effectiveGain(), now, 0.025);
    }
  }

  // MindAR Lifecycle Hooks
  async onTargetFound() {
    if (this._disposed || !this.hasPlayableAudio()) return;
    const foundCfg = this._config.lifecycle?.onTargetFound || { action: 'fadeInAndPlay', durationMs: 600 };

    if (foundCfg.action === 'fadeInAndPlay') {
      await this.play({ fadeInMs: foundCfg.durationMs ?? 600, triggerTargetFoundOneShots: true });
    } else if (foundCfg.action === 'playImmediate') {
      await this.play({ fadeInMs: 0, triggerTargetFoundOneShots: true });
    } else if (!this._muted) {
      (this._config.tracks || []).forEach((t) => {
        if (t.binding?.mode === 'one_shot_trigger' && t.binding?.triggerEvent === 'mindar:targetFound') {
          this.playCue(t.id);
        }
      });
    }
  }

  onTargetLost() {
    if (this._disposed) return;
    const lostCfg = this._config.lifecycle?.onTargetLost || { action: 'fadeOutAndPause', durationMs: 800 };
    if (lostCfg.action === 'fadeOutAndPause' || lostCfg.action === 'fadeOutAndStop') {
      this.pause({ fadeOutMs: lostCfg.durationMs ?? 800 });
    }
  }

  // InteractionRuntime Action Hooks
  async playCue(cueId, { targetObjectKey = null } = {}) {
    if (this._disposed || !cueId) return false;
    const ctx = this._ensureGraph();
    if (!ctx) return false;
    await audioContextManager.unlock();
    if (this._disposed) return false;

    const matchedTrack = (this._config.tracks || []).find(
      (t) => t.id === cueId || t.binding?.interactionCueId === cueId || t.presetId === cueId
    );

    if (matchedTrack) {
      if (matchedTrack.customSampleUrl) {
        await this._synth.loadSampleBuffer(matchedTrack.customSampleUrl);
      }
      const spatialOut = this._getOrCreateSpatialNode(
        targetObjectKey
          ? { ...matchedTrack, spatial: { ...(matchedTrack.spatial || {}), enabled: true, anchorTargetId: targetObjectKey } }
          : matchedTrack,
        ctx
      );
      this._synth.triggerTrackStep(matchedTrack, { velocity: 0.94 }, ctx.currentTime, {
        outputNode: spatialOut
      });
      return true;
    }

    return this._synth.triggerPreset(cueId, { velocity: 0.94 });
  }

  stopCue(cueId) {
    if (!cueId) {
      this.stop();
      return true;
    }
    const track = (this._config.tracks || []).find(
      (t) => t.id === cueId || t.binding?.interactionCueId === cueId
    );
    if (track) {
      track.muted = true;
      return true;
    }
    return false;
  }

  crossfadeTrack(trackId, targetVolume = 0.8) {
    const track = (this._config.tracks || []).find(
      (t) => t.id === trackId || t.name === trackId
    );
    if (!track) return false;
    const vol = Math.min(1.25, Math.max(0, Number(targetVolume) || 0));
    track.volume = vol;
    track.muted = vol <= 0.001;
    return true;
  }

  setAudioEnergy(level = 1.0) {
    this._energyMultiplier = Math.min(1.5, Math.max(0, Number(level) || 0));
    const ctx = audioContextManager.getContext();
    if (ctx && this._runtimeGain && !this._muted) {
      this._runtimeGain.gain.setTargetAtTime(this._effectiveGain(), ctx.currentTime, 0.08);
    }
    return true;
  }

  /**
   * Per-frame update: syncs Web Audio listener + 3D spatial panner positions
   * and applies FFT reactive bindings to scene objects.
   */
  update() {
    if (this._disposed || !this._runtimeGain) return null;

    // 1. Update 3D spatial audio listener & anchored panner positions
    const ctx = audioContextManager.getContext();
    const camera = typeof this._getCamera === 'function' ? this._getCamera() : null;
    if (ctx && camera && this._spatialNodes.size > 0 && this._tempCamPos && this._tempWorldPos) {
      camera.getWorldPosition(this._tempCamPos);
      camera.getWorldDirection(this._tempCamForward);
      this._tempCamUp.set(0, 1, 0).applyQuaternion(camera.quaternion);

      const listener = ctx.listener;
      if (listener) {
        if (listener.positionX) {
          listener.positionX.value = this._tempCamPos.x;
          listener.positionY.value = this._tempCamPos.y;
          listener.positionZ.value = this._tempCamPos.z;
          listener.forwardX.value = this._tempCamForward.x;
          listener.forwardY.value = this._tempCamForward.y;
          listener.forwardZ.value = this._tempCamForward.z;
          listener.upX.value = this._tempCamUp.x;
          listener.upY.value = this._tempCamUp.y;
          listener.upZ.value = this._tempCamUp.z;
        } else if (typeof listener.setPosition === 'function') {
          listener.setPosition(this._tempCamPos.x, this._tempCamPos.y, this._tempCamPos.z);
        }
      }

      this._spatialNodes.forEach(({ panner, anchorTargetId }) => {
        const obj = typeof this._resolveTarget === 'function' ? this._resolveTarget(anchorTargetId) : null;
        if (!obj || typeof obj.getWorldPosition !== 'function') return;
        obj.getWorldPosition(this._tempWorldPos);
        if (panner.positionX) {
          panner.positionX.value = this._tempWorldPos.x;
          panner.positionY.value = this._tempWorldPos.y;
          panner.positionZ.value = this._tempWorldPos.z;
        } else if (typeof panner.setPosition === 'function') {
          panner.setPosition(this._tempWorldPos.x, this._tempWorldPos.y, this._tempWorldPos.z);
        }
      });
    }

    // 2. Sample FFT bands & apply audio-reactive bindings
    if (this._analyzer && this._isPlaying && !this._muted) {
      const bands = this._analyzer.sample();
      if (this._config.reactiveBindings?.length > 0 && typeof this._resolveTarget === 'function') {
        applyReactiveBindingsToScene(this._config.reactiveBindings, bands, this._resolveTarget);
      }
      return bands;
    }

    return null;
  }

  dispose() {
    this._disposed = true;
    this.stop();
    if (this._unsubGlobalMute) {
      this._unsubGlobalMute();
      this._unsubGlobalMute = null;
    }
    if (this._unsubUnlock) {
      this._unsubUnlock();
      this._unsubUnlock = null;
    }
    this._spatialNodes.forEach(({ panner }) => {
      try {
        panner.disconnect();
      } catch {
        /* ignore */
      }
    });
    this._spatialNodes.clear();
    if (this._runtimeGain) {
      try {
        this._runtimeGain.disconnect();
      } catch {
        /* ignore */
      }
      this._runtimeGain = null;
    }
  }
}

export default AudioRuntimeEngine;
