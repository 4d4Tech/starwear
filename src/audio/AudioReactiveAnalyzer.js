/**
 * AudioReactiveAnalyzer — Real-Time Web Audio FFT Band Splitter
 *
 * Extracts normalized frequency energy bands (`bass`, `mid`, `high`, `rms`, `beatHit`)
 * at 60fps with zero per-frame allocations, and applies audio-reactive bindings
 * to Three.js scene objects (emissive glow, scatter shimmer, scale pulse, light intensity).
 */

export class AudioReactiveAnalyzer {
  constructor(audioCtx, sourceNode = null, { fftSize = 256 } = {}) {
    this.ctx = audioCtx;
    this.analyser = audioCtx.createAnalyser();
    this.analyser.fftSize = fftSize;
    this.analyser.smoothingTimeConstant = 0.78;

    this._freqData = new Uint8Array(this.analyser.frequencyBinCount);
    this._smoothed = { bass: 0, mid: 0, high: 0, rms: 0, beatHit: 0 };
    this._rollingBassAvg = 0.15;
    this._lastBeatTimeMs = 0;

    if (sourceNode) {
      this.connectSource(sourceNode);
    }
  }

  connectSource(node) {
    if (!node || !this.analyser) return;
    try {
      node.connect(this.analyser);
    } catch {
      /* already connected */
    }
  }

  getNode() {
    return this.analyser;
  }

  /**
   * Computes current normalized FFT energy bands (0.0 – 1.0).
   */
  sample() {
    if (!this.analyser) return this._smoothed;
    this.analyser.getByteFrequencyData(this._freqData);

    const sampleRate = this.ctx?.sampleRate || 44100;
    const binHz = sampleRate / this.analyser.fftSize;
    const len = this._freqData.length;

    let bassSum = 0;
    let bassCount = 0;
    let midSum = 0;
    let midCount = 0;
    let highSum = 0;
    let highCount = 0;
    let totalSq = 0;

    for (let i = 0; i < len; i++) {
      const norm = this._freqData[i] / 255;
      totalSq += norm * norm;
      const hz = i * binHz;
      if (hz >= 20 && hz < 250) {
        bassSum += norm;
        bassCount++;
      } else if (hz >= 250 && hz < 2000) {
        midSum += norm;
        midCount++;
      } else if (hz >= 2000 && hz <= 12000) {
        highSum += norm;
        highCount++;
      }
    }

    const rawBass = bassCount > 0 ? bassSum / bassCount : 0;
    const rawMid = midCount > 0 ? midSum / midCount : 0;
    const rawHigh = highCount > 0 ? highSum / highCount : 0;
    const rawRms = Math.sqrt(totalSq / Math.max(1, len));

    // Adaptive transient beat detection
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this._rollingBassAvg = this._rollingBassAvg * 0.94 + rawBass * 0.06;
    const isHit =
      rawBass > 0.32 &&
      rawBass > this._rollingBassAvg * 1.32 &&
      nowMs - this._lastBeatTimeMs > 180;

    if (isHit) {
      this._lastBeatTimeMs = nowMs;
      this._smoothed.beatHit = 1.0;
    } else {
      this._smoothed.beatHit = Math.max(0, this._smoothed.beatHit * 0.84);
    }

    this._smoothed.bass = this._smoothed.bass * 0.55 + rawBass * 0.45;
    this._smoothed.mid = this._smoothed.mid * 0.55 + rawMid * 0.45;
    this._smoothed.high = this._smoothed.high * 0.55 + rawHigh * 0.45;
    this._smoothed.rms = this._smoothed.rms * 0.55 + rawRms * 0.45;

    return {
      bass: Number(this._smoothed.bass.toFixed(3)),
      mid: Number(this._smoothed.mid.toFixed(3)),
      high: Number(this._smoothed.high.toFixed(3)),
      rms: Number(this._smoothed.rms.toFixed(3)),
      beatHit: Number(this._smoothed.beatHit.toFixed(3))
    };
  }
}

/**
 * Applies `reactiveBindings` from `ar_config.audioConfig` to Three.js scene objects
 * cleanly without mutating saved configuration state.
 */
export function applyReactiveBindingsToScene(bindings = [], bands = null, resolveTarget = null) {
  if (!Array.isArray(bindings) || bindings.length === 0 || !bands || typeof resolveTarget !== 'function') {
    return;
  }

  for (let i = 0; i < bindings.length; i++) {
    const b = bindings[i];
    if (!b || !b.targetId) continue;
    const rawVal = Number(bands[b.band] ?? 0);
    const threshold = Number(b.threshold ?? 0.5);
    const active = rawVal >= threshold ? (rawVal - threshold) / Math.max(0.05, 1 - threshold) : 0;
    const min = Number(b.min ?? 0);
    const max = Number(b.max ?? 1);
    const mapped = min + Math.min(1, Math.max(0, active)) * (max - min);

    const obj = resolveTarget(b.targetId);
    if (!obj) continue;

    if (b.property === 'emissiveIntensity') {
      const applyMat = (node) => {
        if (!node?.isMesh || !node.material) return;
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        mats.forEach((m) => {
          if ('emissiveIntensity' in m) {
            m.emissiveIntensity = mapped;
          }
        });
      };
      if (obj.isMesh) applyMat(obj);
      if (typeof obj.traverse === 'function') obj.traverse(applyMat);
    } else if (b.property === 'scalePulse') {
      if (!obj.userData.__audioBaseScale && obj.scale) {
        obj.userData.__audioBaseScale = obj.scale.clone();
      }
      const base = obj.userData.__audioBaseScale;
      if (base && obj.scale) {
        const s = Math.max(0.1, mapped);
        obj.scale.set(base.x * s, base.y * s, base.z * s);
      }
    } else if (b.property === 'scatterShimmer') {
      const shimmer = obj.userData?.__scatterInstancedMesh?.userData?.__shimmerData;
      if (shimmer) {
        shimmer.intensity = mapped;
      }
    } else if (b.property === 'lightIntensity' && obj.isLight) {
      obj.intensity = mapped;
    } else if (b.property === 'rotationPulse' && obj.rotation) {
      obj.rotation.y += mapped * 0.015;
    }
  }
}

export default AudioReactiveAnalyzer;
