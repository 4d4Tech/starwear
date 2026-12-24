/**
 * LookaheadScheduler — Sample-Accurate Web Audio Sequencer Clock
 *
 * Implements the classic Web Audio lookahead scheduling pattern:
 * - scheduleAheadTime = 0.1s (100ms lookahead window)
 * - lookaheadMs = 25ms JS timer interval
 * - Supports 16 / 32 / 64 steps, 0%-75% swing on odd 16th notes,
 *   per-track stepLength (polyrhythms), mute/solo, and per-step probability.
 */

export class LookaheadScheduler {
  constructor({
    getAudioContext,
    getConfig,
    onScheduleStep,
    onVisualStep = null
  }) {
    this._getAudioContext = getAudioContext;
    this._getConfig = getConfig;
    this._onScheduleStep = onScheduleStep;
    this._onVisualStep = onVisualStep;

    this.scheduleAheadTime = 0.1;
    this.lookaheadMs = 25;

    this.isPlaying = false;
    this.currentStep = 0;
    this.nextNoteTime = 0;
    this._timerId = null;
    this._visualTimers = new Set();
  }

  start() {
    const ctx = this._getAudioContext();
    if (!ctx) return false;
    if (this.isPlaying) return true;

    this.isPlaying = true;
    this.nextNoteTime = ctx.currentTime + 0.03;
    this._scheduleLoop();
    this._timerId = setInterval(() => this._scheduleLoop(), this.lookaheadMs);
    return true;
  }

  pause() {
    this.isPlaying = false;
    if (this._timerId) {
      clearInterval(this._timerId);
      this._timerId = null;
    }
    this._clearVisualTimers();
  }

  stop() {
    this.pause();
    this.currentStep = 0;
    if (typeof this._onVisualStep === 'function') {
      this._onVisualStep(-1);
    }
  }

  dispose() {
    this.stop();
  }

  _clearVisualTimers() {
    this._visualTimers.forEach((id) => clearTimeout(id));
    this._visualTimers.clear();
  }

  _scheduleLoop() {
    if (!this.isPlaying) return;
    const ctx = this._getAudioContext();
    const config = this._getConfig();
    if (!ctx || !config) return;

    while (this.nextNoteTime < ctx.currentTime + this.scheduleAheadTime) {
      this._scheduleCurrentStep(this.currentStep, this.nextNoteTime, config, ctx);
      this._advanceStep(config);
      if (!this.isPlaying) break;
    }
  }

  _scheduleCurrentStep(globalStep, exactTime, config, ctx) {
    const tracks = Array.isArray(config.tracks) ? config.tracks : [];
    const hasSolo = tracks.some((t) => t && t.solo);

    for (let i = 0; i < tracks.length; i++) {
      const track = tracks[i];
      if (!track || track.muted) continue;
      if (hasSolo && !track.solo) continue;
      if (track.binding?.mode === 'one_shot_trigger') continue;

      const trackLen = Math.max(4, Number(track.stepLength) || Number(config.totalSteps) || 16);
      const localStepIndex = globalStep % trackLen;
      const stepObj = Array.isArray(track.steps)
        ? track.steps.find((s) => s.index === localStepIndex)
        : null;

      if (!stepObj) continue;

      const prob = stepObj.probability !== undefined ? Number(stepObj.probability) : 1.0;
      if (prob < 1.0 && Math.random() > prob) continue;

      try {
        this._onScheduleStep(track, stepObj, exactTime, globalStep);
      } catch (err) {
        console.warn('[LookaheadScheduler] Step schedule error:', err);
      }
    }

    // Queue synchronized UI playhead highlight
    if (typeof this._onVisualStep === 'function') {
      const delayMs = Math.max(0, Math.round((exactTime - ctx.currentTime) * 1000));
      const stepForUi = globalStep;
      const tid = setTimeout(() => {
        this._visualTimers.delete(tid);
        if (this.isPlaying) {
          this._onVisualStep(stepForUi);
        }
      }, delayMs);
      this._visualTimers.add(tid);
    }
  }

  _advanceStep(config) {
    const bpm = Math.max(50, Math.min(200, Number(config.bpm) || 124));
    const swing = Math.max(0, Math.min(0.75, Number(config.swing) || 0));
    const totalSteps = Math.max(4, Number(config.totalSteps) || 16);

    const sixteenthSec = 60.0 / bpm / 4.0;
    // Apply swing offset to odd 16th notes
    const isEvenStep = this.currentStep % 2 === 0;
    const swingOffset = sixteenthSec * (swing * 0.5);
    const stepDur = isEvenStep ? sixteenthSec + swingOffset : Math.max(0.02, sixteenthSec - swingOffset);

    this.nextNoteTime += stepDur;
    this.currentStep += 1;

    if (this.currentStep >= totalSteps) {
      if (config.loop !== false) {
        this.currentStep = 0;
      } else {
        this.stop();
      }
    }
  }
}

export default LookaheadScheduler;
