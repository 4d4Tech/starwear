/**
 * SynthEngine — Procedural Web Audio Synthesizer & Master FX Bus
 *
 * Works identically on both live `AudioContext` and `OfflineAudioContext`
 * (for 100% WYSIWYG WAV stem bouncing). Zero external dependencies.
 */

import { getPresetById, noteNameToFrequency, transposeFrequency } from './soundLibrary.js';

function createNoiseBuffer(ctx, durationSec = 2.0, type = 'white') {
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      if (type === 'pink') {
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
        b6 = white * 0.115926;
      } else {
        data[i] = white;
      }
    }
  }
  return buffer;
}

function createSyntheticImpulseResponse(ctx, durationSec = 2.4, decay = 2.6) {
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const impulse = ctx.createBuffer(2, length, sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const channelData = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const env = Math.pow(1 - i / length, decay);
      channelData[i] = (Math.random() * 2 - 1) * env;
    }
  }
  return impulse;
}

function createSaturationCurve(drive = 1.4) {
  const samples = 256;
  const curve = new Float32Array(samples);
  const k = Math.max(0.5, drive) * 8;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

export class SynthEngine {
  constructor(audioCtx, destinationNode = null) {
    this.ctx = audioCtx;
    this.destination = destinationNode || audioCtx.destination;
    this._sampleCache = new Map(); // url -> AudioBuffer
    this._whiteNoiseBuffer = createNoiseBuffer(audioCtx, 2.0, 'white');
    this._pinkNoiseBuffer = createNoiseBuffer(audioCtx, 2.5, 'pink');

    this._buildMasterBus();
  }

  _buildMasterBus() {
    const ctx = this.ctx;

    this.dryBus = ctx.createGain();
    this.dryBus.gain.value = 1.0;

    // Master Reverb Send Bus
    this.reverbSendBus = ctx.createGain();
    this.reverbSendBus.gain.value = 1.0;
    this.convolver = ctx.createConvolver();
    this.convolver.buffer = createSyntheticImpulseResponse(ctx, 2.2, 2.5);
    this.reverbReturn = ctx.createGain();
    this.reverbReturn.gain.value = 0.25;
    this.reverbSendBus.connect(this.convolver);
    this.convolver.connect(this.reverbReturn);

    // Master Delay Send Bus
    this.delaySendBus = ctx.createGain();
    this.delaySendBus.gain.value = 1.0;
    this.delayNode = ctx.createDelay(2.0);
    this.delayNode.delayTime.value = 0.242; // 8th note at 124 BPM
    this.delayFilter = ctx.createBiquadFilter();
    this.delayFilter.type = 'lowpass';
    this.delayFilter.frequency.value = 3400;
    this.delayFeedback = ctx.createGain();
    this.delayFeedback.gain.value = 0.35;
    this.delayReturn = ctx.createGain();
    this.delayReturn.gain.value = 0.15;

    this.delaySendBus.connect(this.delayNode);
    this.delayNode.connect(this.delayFilter);
    this.delayFilter.connect(this.delayFeedback);
    this.delayFeedback.connect(this.delayNode);
    this.delayFilter.connect(this.delayReturn);

    // Master Limiter / Glue Compressor
    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -1.5;
    this.compressor.knee.value = 10;
    this.compressor.ratio.value = 6;
    this.compressor.attack.value = 0.004;
    this.compressor.release.value = 0.14;

    this.masterOutput = ctx.createGain();
    this.masterOutput.gain.value = 0.82;

    this.dryBus.connect(this.compressor);
    this.reverbReturn.connect(this.compressor);
    this.delayReturn.connect(this.compressor);
    this.compressor.connect(this.masterOutput);
    this.masterOutput.connect(this.destination);
  }

  getOutputNode() {
    return this.masterOutput;
  }

  updateMasterSettings({ masterVolume, masterFx, bpm = 124 } = {}) {
    const now = this.ctx.currentTime;
    if (Number.isFinite(Number(masterVolume))) {
      this.masterOutput.gain.setTargetAtTime(
        Math.min(1.25, Math.max(0, Number(masterVolume))),
        now,
        0.02
      );
    }
    if (masterFx) {
      if (Number.isFinite(Number(masterFx.reverbMix))) {
        this.reverbReturn.gain.setTargetAtTime(
          Math.min(1, Math.max(0, Number(masterFx.reverbMix))),
          now,
          0.03
        );
      }
      if (Number.isFinite(Number(masterFx.delayMix))) {
        this.delayReturn.gain.setTargetAtTime(
          Math.min(1, Math.max(0, Number(masterFx.delayMix))),
          now,
          0.03
        );
      }
      if (Number.isFinite(Number(masterFx.delayFeedback))) {
        this.delayFeedback.gain.setTargetAtTime(
          Math.min(0.85, Math.max(0, Number(masterFx.delayFeedback))),
          now,
          0.03
        );
      }
      if (Number.isFinite(Number(masterFx.limiterThresholdDb))) {
        this.compressor.threshold.setTargetAtTime(
          Math.min(0, Math.max(-24, Number(masterFx.limiterThresholdDb))),
          now,
          0.03
        );
      }
      const beatSec = 60 / Math.max(50, Math.min(200, Number(bpm) || 124));
      let mult = 0.5; // 8n
      if (masterFx.delayDivision === '16n') mult = 0.25;
      else if (masterFx.delayDivision === '8nd') mult = 0.75;
      else if (masterFx.delayDivision === '4n') mult = 1.0;
      this.delayNode.delayTime.setTargetAtTime(Math.min(1.8, beatSec * mult), now, 0.04);
    }
  }

  async loadSampleBuffer(url) {
    if (!url) return null;
    if (this._sampleCache.has(url)) {
      return this._sampleCache.get(url);
    }
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const arrayBuffer = await response.arrayBuffer();
      const decoded = await this.ctx.decodeAudioData(arrayBuffer);
      this._sampleCache.set(url, decoded);
      return decoded;
    } catch (err) {
      console.warn('[SynthEngine] Sample decode notice:', url, err?.message || err);
      return null;
    }
  }

  preloadTrackSamples(tracks = []) {
    const urls = new Set();
    tracks.forEach((t) => {
      if (t?.customSampleUrl) urls.add(t.customSampleUrl);
    });
    return Promise.all(Array.from(urls).map((u) => this.loadSampleBuffer(u)));
  }

  /**
   * Builds per-voice channel strip (filter -> gain -> pan -> dry/reverb/delay sends or custom spatial output).
   */
  _createVoiceStrip(track = {}, velocity = 0.85, customOutputNode = null) {
    const ctx = this.ctx;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = Math.min(
      18000,
      Math.max(80, Number(track.filterCutoffHz ?? 14000))
    );
    filter.Q.value = Math.min(16, Math.max(0.2, Number(track.filterResonance ?? 1.0)));

    const voiceGain = ctx.createGain();
    const vol = Math.min(1.25, Math.max(0, Number(track.volume ?? 0.8))) * Math.min(1.2, Math.max(0.05, velocity));
    voiceGain.gain.value = vol;

    let outNode = voiceGain;
    if (typeof ctx.createStereoPanner === 'function' && !customOutputNode) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.min(1, Math.max(-1, Number(track.pan ?? 0)));
      voiceGain.connect(panner);
      outNode = panner;
    }

    filter.connect(voiceGain);

    if (customOutputNode) {
      outNode.connect(customOutputNode);
    } else {
      outNode.connect(this.dryBus);

      const revSend = Math.min(1, Math.max(0, Number(track.reverbSend ?? 0.15)));
      if (revSend > 0.005) {
        const revGain = ctx.createGain();
        revGain.gain.value = revSend;
        outNode.connect(revGain);
        revGain.connect(this.reverbSendBus);
      }

      const delSend = Math.min(1, Math.max(0, Number(track.delaySend ?? 0.05)));
      if (delSend > 0.005) {
        const delGain = ctx.createGain();
        delGain.gain.value = delSend;
        outNode.connect(delGain);
        delGain.connect(this.delaySendBus);
      }
    }

    return { input: filter, filter, voiceGain };
  }

  /**
   * Sample-accurate trigger for any track, preset, chord, or custom audio sample.
   */
  triggerTrackStep(track, step = {}, time = null, options = {}) {
    const startTime = Math.max(this.ctx.currentTime, Number.isFinite(time) ? time : this.ctx.currentTime);
    const velocity = step.velocity !== undefined ? Number(step.velocity) : 0.85;
    const customOutputNode = options.outputNode || null;
    const strip = this._createVoiceStrip(track, velocity, customOutputNode);

    // 1. Custom Audio Sample Track
    if (track.customSampleUrl && this._sampleCache.has(track.customSampleUrl)) {
      const buf = this._sampleCache.get(track.customSampleUrl);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = Math.pow(2, (Number(track.pitchSemitones) || 0) / 12);
      src.connect(strip.input);
      src.start(startTime);
      return;
    }

    // 2. Preset Synthesis Lookup
    const preset = getPresetById(track.presetId);
    const params = preset?.synthParams || { engine: 'synth', oscType: 'triangle', duration: 0.35 };
    const pitchShift = Number(track.pitchSemitones) || 0;
    const noteName = step.note || preset?.defaultNote || 'C3';
    const chordNotes = Array.isArray(step.chordNotes) && step.chordNotes.length > 0 ? step.chordNotes : null;

    switch (params.engine) {
      case 'drum_kick':
        this._synthKick(params, startTime, pitchShift, strip.input);
        break;
      case 'drum_snare':
        this._synthSnare(params, startTime, pitchShift, strip.input);
        break;
      case 'drum_clap':
        this._synthClap(params, startTime, strip.input);
        break;
      case 'drum_hat':
        this._synthHat(params, startTime, strip.input);
        break;
      case 'drum_tonal':
        this._synthTonalPerc(params, startTime, pitchShift, strip.input);
        break;
      case 'drum_808_bass':
        this._synth808Bass(params, noteName, startTime, pitchShift, strip.input);
        break;
      case 'drum_metal':
        this._synthMetalHit(params, startTime, pitchShift, strip.input);
        break;
      case 'soundscape':
        this._synthSoundscape(params, chordNotes || [noteName], startTime, pitchShift, strip.input);
        break;
      case 'sfx':
        this._synthSfx(params.sfxType, startTime, pitchShift, strip.input);
        break;
      case 'synth':
      default:
        this._synthMelodic(params, chordNotes || [noteName], startTime, pitchShift, strip.input);
        break;
    }
  }

  /**
   * Direct one-shot preset audition (e.g. clicking a preset in the Sound Library or firing an SFX cue).
   */
  triggerPreset(presetId, { time = null, velocity = 0.9, note = null, volume = 0.85, outputNode = null } = {}) {
    const preset = getPresetById(presetId);
    if (!preset) return false;
    const virtualTrack = {
      presetId: preset.id,
      category: preset.category,
      volume,
      pan: 0,
      pitchSemitones: 0,
      filterCutoffHz: preset.synthParams?.cutoffHz || 15000,
      filterResonance: preset.synthParams?.resonance || 1.0,
      reverbSend: preset.synthParams?.reverbSend ?? (preset.category === 'sfx' ? 0.35 : 0.2),
      delaySend: preset.category === 'sfx' ? 0.18 : 0.08
    };
    this.triggerTrackStep(
      virtualTrack,
      { note: note || preset.defaultNote || 'C3', velocity },
      time ?? this.ctx.currentTime,
      { outputNode }
    );
    return true;
  }

  // --------------------------------------------------------------------------
  // DRUM & PERCUSSION SYNTHESIS
  // --------------------------------------------------------------------------
  _synthKick(p, t, pitchShift, dest) {
    const ctx = this.ctx;
    const dur = p.duration || 0.35;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const startFreq = transposeFrequency(p.startFreq || 165, pitchShift);
    const endFreq = transposeFrequency(p.endFreq || 44, pitchShift);

    osc.frequency.setValueAtTime(startFreq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), t + (p.pitchDecay || 0.06));

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, t);
    env.gain.linearRampToValueAtTime(1.0, t + 0.004);
    env.gain.exponentialRampToValueAtTime(0.001, t + dur);

    if (p.drive && p.drive > 1.05) {
      const shaper = ctx.createWaveShaper();
      shaper.curve = createSaturationCurve(p.drive);
      osc.connect(shaper);
      shaper.connect(env);
    } else {
      osc.connect(env);
    }

    if (p.cutoffHz) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = p.cutoffHz;
      env.connect(lp);
      lp.connect(dest);
    } else {
      env.connect(dest);
    }

    osc.start(t);
    osc.stop(t + dur + 0.03);

    // Optional beater transient click
    if (p.clickMix && p.clickMix > 0.02) {
      const noise = ctx.createBufferSource();
      noise.buffer = this._whiteNoiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2800;
      const clickGain = ctx.createGain();
      clickGain.gain.setValueAtTime(p.clickMix, t);
      clickGain.gain.exponentialRampToValueAtTime(0.001, t + 0.018);
      noise.connect(bp);
      bp.connect(clickGain);
      clickGain.connect(dest);
      noise.start(t);
      noise.stop(t + 0.025);
    }
  }

  _synthSnare(p, t, pitchShift, dest) {
    const ctx = this.ctx;
    // Tonal body
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    const f = transposeFrequency(p.toneFreq || 210, pitchShift);
    osc.frequency.setValueAtTime(f * 1.15, t);
    osc.frequency.exponentialRampToValueAtTime(f * 0.65, t + (p.toneDecay || 0.09));

    const toneEnv = ctx.createGain();
    toneEnv.gain.setValueAtTime(0.7, t);
    toneEnv.gain.exponentialRampToValueAtTime(0.001, t + (p.toneDecay || 0.09));
    osc.connect(toneEnv);
    toneEnv.connect(dest);
    osc.start(t);
    osc.stop(t + (p.toneDecay || 0.09) + 0.02);

    // Noise snap
    const noise = ctx.createBufferSource();
    noise.buffer = this._whiteNoiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = p.noiseCutoff || 2000;

    const noiseEnv = ctx.createGain();
    noiseEnv.gain.setValueAtTime(p.noiseMix || 0.8, t);
    noiseEnv.gain.exponentialRampToValueAtTime(0.001, t + (p.noiseDecay || 0.18));

    noise.connect(hp);
    if (p.lowpassHz) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = p.lowpassHz;
      hp.connect(lp);
      lp.connect(noiseEnv);
    } else {
      hp.connect(noiseEnv);
    }
    noiseEnv.connect(dest);
    noise.start(t);
    noise.stop(t + (p.noiseDecay || 0.18) + 0.03);
  }

  _synthClap(p, t, dest) {
    const ctx = this.ctx;
    const bursts = p.burstCount || 3;
    const spacing = p.burstSpacing || 0.014;
    const decay = p.decay || 0.22;

    for (let i = 0; i < bursts; i++) {
      const bt = t + i * spacing;
      const src = ctx.createBufferSource();
      src.buffer = this._whiteNoiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = p.bandHz || 1550;
      bp.Q.value = 1.6;

      const env = ctx.createGain();
      const isLast = i === bursts - 1;
      const d = isLast ? decay : 0.024;
      env.gain.setValueAtTime(isLast ? 0.85 : 0.6, bt);
      env.gain.exponentialRampToValueAtTime(0.001, bt + d);

      src.connect(bp);
      bp.connect(env);
      env.connect(dest);
      src.start(bt);
      src.stop(bt + d + 0.02);
    }
  }

  _synthHat(p, t, dest) {
    const ctx = this.ctx;
    const decay = p.decay || 0.06;
    const attack = p.attack || 0.002;
    const noise = ctx.createBufferSource();
    noise.buffer = this._whiteNoiseBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = p.highpassHz || 7000;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, t);
    env.gain.linearRampToValueAtTime(0.65, t + attack);
    env.gain.exponentialRampToValueAtTime(0.001, t + decay);

    noise.connect(hp);
    hp.connect(env);
    env.connect(dest);
    noise.start(t);
    noise.stop(t + decay + 0.03);

    if (p.metallicMix && p.metallicMix > 0.1) {
      const ratios = [2.0, 3.16, 4.16];
      ratios.forEach((r) => {
        const osc = ctx.createOscillator();
        osc.type = 'square';
        osc.frequency.value = 420 * r;
        const mGain = ctx.createGain();
        mGain.gain.setValueAtTime(p.metallicMix * 0.16, t);
        mGain.gain.exponentialRampToValueAtTime(0.001, t + decay * 0.85);
        osc.connect(hp);
        osc.start(t);
        osc.stop(t + decay + 0.02);
      });
    }
  }

  _synthTonalPerc(p, t, pitchShift, dest) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = p.oscType || 'sine';
    const base = transposeFrequency(p.baseFreq || 1380, pitchShift);
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.exponentialRampToValueAtTime(base * (p.pitchDrop || 0.88), t + (p.decay || 0.05));

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.6, t);
    env.gain.exponentialRampToValueAtTime(0.001, t + (p.decay || 0.05));

    osc.connect(env);
    env.connect(dest);
    osc.start(t);
    osc.stop(t + (p.decay || 0.05) + 0.02);
  }

  _synth808Bass(p, noteName, t, pitchShift, dest) {
    const ctx = this.ctx;
    const freq = transposeFrequency(noteNameToFrequency(noteName), pitchShift);
    const dur = p.duration || 0.52;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 1.35, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(28, freq), t + (p.glideSec || 0.045));

    const shaper = ctx.createWaveShaper();
    shaper.curve = createSaturationCurve(p.drive || 1.6);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = p.cutoffHz || 650;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, t);
    env.gain.linearRampToValueAtTime(0.95, t + 0.01);
    env.gain.exponentialRampToValueAtTime(0.001, t + dur);

    osc.connect(shaper);
    shaper.connect(lp);
    lp.connect(env);
    env.connect(dest);

    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  _synthMetalHit(p, t, pitchShift, dest) {
    const ctx = this.ctx;
    const base = transposeFrequency(p.baseFreq || 310, pitchShift);
    const dur = p.decay || 0.48;
    const partials = [1.0, 1.47, 2.09, 2.76, 3.84];

    partials.forEach((ratio, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'square' : 'triangle';
      osc.frequency.value = base * ratio;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.24 / (idx + 1), t);
      env.gain.exponentialRampToValueAtTime(0.001, t + dur * (1 - idx * 0.1));

      osc.connect(env);
      env.connect(dest);
      osc.start(t);
      osc.stop(t + dur + 0.04);
    });
  }

  // --------------------------------------------------------------------------
  // MELODIC SYNTHS & SOUNDSCAPE BEDS
  // --------------------------------------------------------------------------
  _synthMelodic(p, notes, t, pitchShift, dest) {
    const ctx = this.ctx;
    const attack = p.attack || 0.01;
    const decay = p.decay || 0.2;
    const sustain = p.sustain ?? 0.45;
    const release = p.release || 0.18;
    const duration = p.duration || 0.35;
    const noteGainScale = 0.6 / Math.max(1, Math.sqrt(notes.length));

    notes.forEach((n) => {
      const freq = transposeFrequency(noteNameToFrequency(n), pitchShift);
      const osc1 = ctx.createOscillator();
      osc1.type = p.oscType || 'sawtooth';
      osc1.frequency.setValueAtTime(freq, t);
      if (p.detuneCents) osc1.detune.value = -p.detuneCents;

      const voiceFilter = ctx.createBiquadFilter();
      voiceFilter.type = 'lowpass';
      const baseCut = p.cutoffHz || 2200;
      const envHz = p.filterEnvHz || 0;
      voiceFilter.Q.value = p.resonance || 1.2;
      voiceFilter.frequency.setValueAtTime(baseCut, t);
      if (envHz > 0) {
        voiceFilter.frequency.linearRampToValueAtTime(Math.min(16000, baseCut + envHz), t + attack + 0.01);
        voiceFilter.frequency.exponentialRampToValueAtTime(Math.max(120, baseCut), t + attack + decay);
      }

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0008, t);
      env.gain.linearRampToValueAtTime(noteGainScale, t + attack);
      env.gain.exponentialRampToValueAtTime(Math.max(0.001, noteGainScale * sustain), t + attack + decay);
      env.gain.setValueAtTime(Math.max(0.001, noteGainScale * sustain), t + duration);
      env.gain.exponentialRampToValueAtTime(0.0008, t + duration + release);

      osc1.connect(voiceFilter);

      if (p.detuneCents && p.detuneCents > 0) {
        const osc2 = ctx.createOscillator();
        osc2.type = p.oscType || 'sawtooth';
        osc2.frequency.setValueAtTime(freq, t);
        osc2.detune.value = p.detuneCents;
        osc2.connect(voiceFilter);
        osc2.start(t);
        osc2.stop(t + duration + release + 0.04);
      }

      if (p.subMix && p.subMix > 0) {
        const sub = ctx.createOscillator();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(freq * 0.5, t);
        const sg = ctx.createGain();
        sg.gain.value = p.subMix;
        sub.connect(sg);
        sg.connect(voiceFilter);
        sub.start(t);
        sub.stop(t + duration + release + 0.04);
      }

      if (p.fmRatio && p.fmIndex) {
        const mod = ctx.createOscillator();
        mod.type = 'sine';
        mod.frequency.setValueAtTime(freq * p.fmRatio, t);
        const modGain = ctx.createGain();
        modGain.gain.setValueAtTime(p.fmIndex, t);
        modGain.gain.exponentialRampToValueAtTime(1, t + decay + 0.15);
        mod.connect(modGain);
        modGain.connect(osc1.frequency);
        mod.start(t);
        mod.stop(t + duration + release + 0.04);
      }

      voiceFilter.connect(env);
      env.connect(dest);
      osc1.start(t);
      osc1.stop(t + duration + release + 0.04);
    });
  }

  _synthSoundscape(p, notes, t, pitchShift, dest) {
    const ctx = this.ctx;
    const dur = p.duration || 2.8;
    const attack = p.attack || 0.75;
    const release = p.release || 1.5;
    const total = dur + release;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(p.cutoffHz || 1400, t);
    filter.Q.value = p.resonance || 1.8;

    // LFO sweep on filter cutoff
    if (p.lfoRateHz && p.lfoDepthHz) {
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = p.lfoRateHz;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = p.lfoDepthHz;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start(t);
      lfo.stop(t + total + 0.05);
    }

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0008, t);
    env.gain.linearRampToValueAtTime(0.42, t + attack);
    env.gain.setValueAtTime(0.36, t + dur);
    env.gain.exponentialRampToValueAtTime(0.0008, t + total);

    filter.connect(env);
    env.connect(dest);

    notes.forEach((n) => {
      const baseFreq = transposeFrequency(noteNameToFrequency(n), pitchShift);
      const layers = [
        { type: p.oscType || 'sawtooth', freq: baseFreq, detune: -(p.detuneCents || 10), gain: 0.45 },
        { type: p.subOscType || 'triangle', freq: baseFreq * 0.5, detune: p.detuneCents || 8, gain: 0.4 }
      ];
      if (p.fifthMix) {
        layers.push({ type: 'triangle', freq: baseFreq * 1.498, detune: 6, gain: p.fifthMix * 0.45 });
      }
      if (p.octaveMix) {
        layers.push({ type: 'sine', freq: baseFreq * 2.0, detune: -5, gain: p.octaveMix * 0.35 });
      }

      layers.forEach((l) => {
        const osc = ctx.createOscillator();
        osc.type = l.type;
        osc.frequency.setValueAtTime(l.freq, t);
        osc.detune.value = l.detune;
        const g = ctx.createGain();
        g.gain.value = l.gain / Math.max(1, Math.sqrt(notes.length));
        osc.connect(g);
        g.connect(filter);
        osc.start(t);
        osc.stop(t + total + 0.05);
      });
    });

    if (p.noiseMix && p.noiseMix > 0.01) {
      const noise = ctx.createBufferSource();
      noise.buffer = p.noiseType === 'pink' ? this._pinkNoiseBuffer : this._whiteNoiseBuffer;
      noise.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = p.noiseBandHz || 2200;
      bp.Q.value = 1.1;
      const ng = ctx.createGain();
      ng.gain.value = p.noiseMix * 0.45;
      noise.connect(bp);
      bp.connect(ng);
      ng.connect(env);
      noise.start(t);
      noise.stop(t + total + 0.05);
    }
  }

  // --------------------------------------------------------------------------
  // 16 SPATIAL AR SFX & INTERACTION CUES
  // --------------------------------------------------------------------------
  _synthSfx(type, t, pitchShift, dest) {
    const ctx = this.ctx;
    const shift = (f) => transposeFrequency(f, pitchShift);

    switch (type) {
      case 'hologram_materialize': {
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, idx) => {
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(shift(f * 0.8), t + idx * 0.07);
          osc.frequency.exponentialRampToValueAtTime(shift(f), t + idx * 0.07 + 0.4);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.001, t + idx * 0.07);
          g.gain.linearRampToValueAtTime(0.22, t + idx * 0.07 + 0.08);
          g.gain.exponentialRampToValueAtTime(0.001, t + 1.1);
          osc.connect(g);
          g.connect(dest);
          osc.start(t + idx * 0.07);
          osc.stop(t + 1.15);
        });
        this._noiseSweep(t, 1.0, 400, 6200, 0.25, dest);
        break;
      }

      case 'portal_whoosh': {
        this._noiseSweep(t, 0.9, 180, 2800, 0.55, dest, 3.2);
        const sub = ctx.createOscillator();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(shift(55), t);
        sub.frequency.exponentialRampToValueAtTime(shift(110), t + 0.45);
        sub.frequency.exponentialRampToValueAtTime(shift(45), t + 0.9);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.4, t + 0.3);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.92);
        sub.connect(g);
        g.connect(dest);
        sub.start(t);
        sub.stop(t + 0.95);
        break;
      }

      case 'diamond_sparkle': {
        const freqs = [2093, 2637, 3136, 3520, 4186, 5274];
        freqs.forEach((f, i) => {
          const st = t + i * 0.055;
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(shift(f), st);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.001, st);
          g.gain.linearRampToValueAtTime(0.18, st + 0.01);
          g.gain.exponentialRampToValueAtTime(0.0008, st + 0.42);
          osc.connect(g);
          g.connect(dest);
          osc.start(st);
          osc.stop(st + 0.45);
        });
        break;
      }

      case 'cyber_lock': {
        [880, 1318.5].forEach((f, i) => {
          const st = t + i * 0.075;
          const osc = ctx.createOscillator();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(shift(f), st);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.38, st);
          g.gain.exponentialRampToValueAtTime(0.001, st + 0.14);
          osc.connect(g);
          g.connect(dest);
          osc.start(st);
          osc.stop(st + 0.16);
        });
        break;
      }

      case 'bass_drop': {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(shift(155), t);
        osc.frequency.exponentialRampToValueAtTime(shift(32), t + 0.95);
        const shaper = ctx.createWaveShaper();
        shaper.curve = createSaturationCurve(1.8);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.95, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
        osc.connect(shaper);
        shaper.connect(g);
        g.connect(dest);
        osc.start(t);
        osc.stop(t + 1.25);
        break;
      }

      case 'glass_shimmer': {
        [1567.98, 2349.32, 3135.96].forEach((f) => {
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(shift(f), t);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.001, t);
          g.gain.linearRampToValueAtTime(0.22, t + 0.015);
          g.gain.exponentialRampToValueAtTime(0.0008, t + 0.85);
          osc.connect(g);
          g.connect(dest);
          osc.start(t);
          osc.stop(t + 0.9);
        });
        break;
      }

      case 'neon_flicker': {
        [0, 0.06, 0.14, 0.2].forEach((offset, idx) => {
          const osc = ctx.createOscillator();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(shift(120 + idx * 15), t + offset);
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = 1800;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.32, t + offset);
          g.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.05);
          osc.connect(bp);
          bp.connect(g);
          g.connect(dest);
          osc.start(t + offset);
          osc.stop(t + offset + 0.06);
        });
        break;
      }

      case 'laser_sweep': {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(shift(2600), t);
        osc.frequency.exponentialRampToValueAtTime(shift(140), t + 0.4);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.4, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
        osc.connect(g);
        g.connect(dest);
        osc.start(t);
        osc.stop(t + 0.45);
        break;
      }

      case 'velvet_swish': {
        this._noiseSweep(t, 0.5, 650, 2600, 0.35, dest, 1.8);
        break;
      }

      case 'vault_chime': {
        [261.63, 329.63, 392.0, 493.88, 587.33].forEach((f, idx) => {
          const st = t + idx * 0.045;
          const osc = ctx.createOscillator();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(shift(f), st);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.001, st);
          g.gain.linearRampToValueAtTime(0.24, st + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0008, st + 0.95);
          osc.connect(g);
          g.connect(dest);
          osc.start(st);
          osc.stop(st + 1.0);
        });
        break;
      }

      case 'glitch_stutter': {
        for (let i = 0; i < 6; i++) {
          const st = t + i * 0.065;
          const osc = ctx.createOscillator();
          osc.type = 'square';
          osc.frequency.setValueAtTime(shift(220 * (1 + (i % 3))), st);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.28, st);
          g.gain.exponentialRampToValueAtTime(0.001, st + 0.045);
          osc.connect(g);
          g.connect(dest);
          osc.start(st);
          osc.stop(st + 0.05);
        }
        break;
      }

      case 'energy_charge': {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(shift(110), t);
        osc.frequency.exponentialRampToValueAtTime(shift(980), t + 0.85);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.Q.value = 5.5;
        lp.frequency.setValueAtTime(300, t);
        lp.frequency.exponentialRampToValueAtTime(5200, t + 0.85);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.42, t + 0.8);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
        osc.connect(lp);
        lp.connect(g);
        g.connect(dest);
        osc.start(t);
        osc.stop(t + 0.92);
        break;
      }

      case 'magnetic_snap': {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(shift(680), t);
        osc.frequency.exponentialRampToValueAtTime(shift(95), t + 0.07);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.65, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
        osc.connect(g);
        g.connect(dest);
        osc.start(t);
        osc.stop(t + 0.14);
        break;
      }

      case 'reverse_riser': {
        this._noiseSweep(t, 1.35, 220, 7200, 0.48, dest, 2.6, true);
        break;
      }

      case 'heartbeat_pulse': {
        [0, 0.22].forEach((offset, idx) => {
          const st = t + offset;
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(shift(idx === 0 ? 78 : 64), st);
          osc.frequency.exponentialRampToValueAtTime(shift(36), st + 0.16);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.001, st);
          g.gain.linearRampToValueAtTime(idx === 0 ? 0.78 : 0.56, st + 0.015);
          g.gain.exponentialRampToValueAtTime(0.001, st + 0.22);
          osc.connect(g);
          g.connect(dest);
          osc.start(st);
          osc.stop(st + 0.25);
        });
        break;
      }

      case 'warp_portal_exit': {
        this._noiseSweep(t, 0.95, 3200, 160, 0.5, dest, 3.0);
        const sub = ctx.createOscillator();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(shift(140), t);
        sub.frequency.exponentialRampToValueAtTime(shift(42), t + 0.85);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.45, t + 0.08);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.95);
        sub.connect(g);
        g.connect(dest);
        sub.start(t);
        sub.stop(t + 1.0);
        break;
      }

      case 'crystal_chime_arp': {
        const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
        notes.forEach((f, idx) => {
          const st = t + idx * 0.065;
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(shift(f), st);
          const overtone = ctx.createOscillator();
          overtone.type = 'triangle';
          overtone.frequency.setValueAtTime(shift(f * 2.0), st);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.001, st);
          g.gain.linearRampToValueAtTime(0.2, st + 0.012);
          g.gain.exponentialRampToValueAtTime(0.0008, st + 0.65);
          const og = ctx.createGain();
          og.gain.value = 0.25;
          osc.connect(g);
          overtone.connect(og);
          og.connect(g);
          g.connect(dest);
          osc.start(st);
          overtone.start(st);
          osc.stop(st + 0.7);
          overtone.stop(st + 0.7);
        });
        break;
      }

      case 'cyber_scan_beam': {
        for (let i = 0; i < 4; i++) {
          const st = t + i * 0.14;
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(shift(420 + i * 160), st);
          osc.frequency.exponentialRampToValueAtTime(shift(960 + i * 180), st + 0.11);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.001, st);
          g.gain.linearRampToValueAtTime(0.28, st + 0.02);
          g.gain.exponentialRampToValueAtTime(0.001, st + 0.13);
          osc.connect(g);
          g.connect(dest);
          osc.start(st);
          osc.stop(st + 0.14);
        }
        break;
      }

      case 'power_down': {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(shift(720), t);
        osc.frequency.exponentialRampToValueAtTime(shift(48), t + 0.85);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.Q.value = 3.5;
        lp.frequency.setValueAtTime(3600, t);
        lp.frequency.exponentialRampToValueAtTime(140, t + 0.85);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.42, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
        osc.connect(lp);
        lp.connect(g);
        g.connect(dest);
        osc.start(t);
        osc.stop(t + 0.95);
        break;
      }

      case 'plasma_ignition': {
        this._noiseSweep(t, 0.55, 900, 6800, 0.45, dest, 4.0);
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(shift(95), t);
        osc.frequency.exponentialRampToValueAtTime(shift(260), t + 0.18);
        osc.frequency.exponentialRampToValueAtTime(shift(110), t + 0.65);
        const shaper = ctx.createWaveShaper();
        shaper.curve = createSaturationCurve(2.4);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.48, t + 0.03);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.68);
        osc.connect(shaper);
        shaper.connect(g);
        g.connect(dest);
        osc.start(t);
        osc.stop(t + 0.72);
        break;
      }

      case 'metallic_clang': {
        const partials = [1.0, 1.56, 2.34, 3.19, 4.62, 5.88];
        partials.forEach((ratio, idx) => {
          const osc = ctx.createOscillator();
          osc.type = idx % 2 === 0 ? 'square' : 'triangle';
          osc.frequency.setValueAtTime(shift(245 * ratio), t);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.26 / (idx + 1), t);
          g.gain.exponentialRampToValueAtTime(0.0008, t + 0.95 - idx * 0.09);
          osc.connect(g);
          g.connect(dest);
          osc.start(t);
          osc.stop(t + 1.0);
        });
        break;
      }

      case 'digital_confirm': {
        [659.25, 880.0, 1318.51].forEach((f, idx) => {
          const st = t + idx * 0.055;
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(shift(f), st);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.001, st);
          g.gain.linearRampToValueAtTime(0.32, st + 0.008);
          g.gain.exponentialRampToValueAtTime(0.001, st + 0.16);
          osc.connect(g);
          g.connect(dest);
          osc.start(st);
          osc.stop(st + 0.18);
        });
        break;
      }

      case 'error_buzz': {
        [0, 0.14].forEach((offset) => {
          const st = t + offset;
          const osc = ctx.createOscillator();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(shift(145), st);
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = 620;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.38, st);
          g.gain.exponentialRampToValueAtTime(0.001, st + 0.11);
          osc.connect(lp);
          lp.connect(g);
          g.connect(dest);
          osc.start(st);
          osc.stop(st + 0.12);
        });
        break;
      }

      case 'camera_shutter': {
        [0, 0.055].forEach((offset, idx) => {
          const st = t + offset;
          const src = ctx.createBufferSource();
          src.buffer = this._whiteNoiseBuffer;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = idx === 0 ? 3400 : 2100;
          bp.Q.value = 1.8;
          const g = ctx.createGain();
          g.gain.setValueAtTime(idx === 0 ? 0.65 : 0.45, st);
          g.gain.exponentialRampToValueAtTime(0.001, st + 0.045);
          src.connect(bp);
          bp.connect(g);
          g.connect(dest);
          src.start(st);
          src.stop(st + 0.05);
        });
        break;
      }

      case 'water_droplet': {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(shift(460), t);
        osc.frequency.exponentialRampToValueAtTime(shift(1420), t + 0.11);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.46, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        osc.connect(g);
        g.connect(dest);
        osc.start(t);
        osc.stop(t + 0.2);
        break;
      }

      case 'wind_gust': {
        this._noiseSweep(t, 1.35, 320, 1450, 0.36, dest, 1.6);
        break;
      }

      case 'fire_crackle': {
        [0, 0.07, 0.13, 0.24, 0.32].forEach((offset, idx) => {
          const st = t + offset;
          const src = ctx.createBufferSource();
          src.buffer = this._whiteNoiseBuffer;
          const hp = ctx.createBiquadFilter();
          hp.type = 'bandpass';
          hp.frequency.value = 2600 + idx * 550;
          hp.Q.value = 2.4;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.32 - idx * 0.03, st);
          g.gain.exponentialRampToValueAtTime(0.001, st + 0.045);
          src.connect(hp);
          hp.connect(g);
          g.connect(dest);
          src.start(st);
          src.stop(st + 0.055);
        });
        break;
      }

      case 'coin_collect': {
        [987.77, 1318.51].forEach((f, idx) => {
          const st = t + idx * 0.075;
          const osc = ctx.createOscillator();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(shift(f), st);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.001, st);
          g.gain.linearRampToValueAtTime(0.42, st + 0.008);
          g.gain.exponentialRampToValueAtTime(0.0008, st + (idx === 0 ? 0.1 : 0.42));
          osc.connect(g);
          g.connect(dest);
          osc.start(st);
          osc.stop(st + (idx === 0 ? 0.12 : 0.45));
        });
        break;
      }

      case 'teleport_blink': {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(shift(240), t);
        osc.frequency.exponentialRampToValueAtTime(shift(2400), t + 0.09);
        osc.frequency.exponentialRampToValueAtTime(shift(520), t + 0.24);
        const mod = ctx.createOscillator();
        mod.type = 'triangle';
        mod.frequency.value = 48;
        const mg = ctx.createGain();
        mg.gain.value = 260;
        mod.connect(mg);
        mg.connect(osc.frequency);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.42, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        osc.connect(g);
        g.connect(dest);
        osc.start(t);
        mod.start(t);
        osc.stop(t + 0.3);
        mod.stop(t + 0.3);
        break;
      }

      case 'shield_activate': {
        [196.0, 293.66, 392.0].forEach((f, idx) => {
          const osc = ctx.createOscillator();
          osc.type = idx === 0 ? 'sawtooth' : 'triangle';
          osc.frequency.setValueAtTime(shift(f * 0.75), t);
          osc.frequency.exponentialRampToValueAtTime(shift(f), t + 0.25);
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(420, t);
          lp.frequency.exponentialRampToValueAtTime(2800, t + 0.3);
          lp.frequency.exponentialRampToValueAtTime(850, t + 0.85);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.001, t);
          g.gain.linearRampToValueAtTime(0.24, t + 0.14);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
          osc.connect(lp);
          lp.connect(g);
          g.connect(dest);
          osc.start(t);
          osc.stop(t + 0.95);
        });
        break;
      }

      case 'sub_thud': {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(shift(115), t);
        osc.frequency.exponentialRampToValueAtTime(shift(36), t + 0.12);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.85, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        osc.connect(g);
        g.connect(dest);
        osc.start(t);
        osc.stop(t + 0.25);
        break;
      }

      case 'starlight_twinkle': {
        const freqs = [1760, 2637, 3520, 4186, 5274, 3951];
        freqs.forEach((f, idx) => {
          const st = t + idx * 0.08;
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(shift(f), st);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.001, st);
          g.gain.linearRampToValueAtTime(0.15, st + 0.015);
          g.gain.exponentialRampToValueAtTime(0.0008, st + 0.55);
          osc.connect(g);
          g.connect(dest);
          osc.start(st);
          osc.stop(st + 0.6);
        });
        break;
      }

      case 'vinyl_scratch': {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(shift(380), t);
        osc.frequency.exponentialRampToValueAtTime(shift(1280), t + 0.08);
        osc.frequency.exponentialRampToValueAtTime(shift(260), t + 0.19);
        osc.frequency.exponentialRampToValueAtTime(shift(740), t + 0.27);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1400;
        bp.Q.value = 2.6;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.45, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
        osc.connect(bp);
        bp.connect(g);
        g.connect(dest);
        osc.start(t);
        osc.stop(t + 0.32);
        break;
      }

      case 'cosmic_ping':
      default: {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(shift(1174.66), t);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.45, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 1.05);
        osc.connect(g);
        g.connect(dest);
        osc.start(t);
        osc.stop(t + 1.1);
        break;
      }
    }
  }

  _noiseSweep(t, duration, startHz, endHz, peakGain, dest, q = 2.0, exponentialGain = false) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this._pinkNoiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = q;
    bp.frequency.setValueAtTime(startHz, t);
    bp.frequency.exponentialRampToValueAtTime(endHz, t + duration);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    if (exponentialGain) {
      g.gain.exponentialRampToValueAtTime(peakGain, t + duration * 0.92);
      g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    } else {
      g.gain.linearRampToValueAtTime(peakGain, t + duration * 0.45);
      g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    }

    src.connect(bp);
    bp.connect(g);
    g.connect(dest);
    src.start(t);
    src.stop(t + duration + 0.04);
  }
}

export default SynthEngine;
