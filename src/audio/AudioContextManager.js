/**
 * AudioContextManager — Singleton Web Audio lifecycle manager
 *
 * Handles:
 * - Lazy singleton AudioContext creation
 * - Reliable iOS Safari & Android Chrome first-gesture unlock
 * - Automatic suspend/resume on document.visibilitychange
 * - Global mute synchronization with ARExperience floating mute toggle
 */

class AudioContextManager {
  constructor() {
    this._ctx = null;
    this._masterGain = null;
    this._globalMuted = false;
    this._masterVolume = 0.82;
    this._gestureListenersAttached = false;
    this._visibilityListenerAttached = false;
    this._muteListeners = new Set();
    this._unlockListeners = new Set();
    this._suspendedByVisibility = false;

    this._boundUnlock = this._handleUserGesture.bind(this);
    this._boundVisibility = this._handleVisibilityChange.bind(this);
    this._boundExternalMute = this._handleExternalMuteEvent.bind(this);
  }

  isSupported() {
    if (typeof window === 'undefined') return false;
    return Boolean(window.AudioContext || window.webkitAudioContext);
  }

  getContext() {
    if (!this.isSupported()) return null;

    if (!this._ctx || this._ctx.state === 'closed') {
      const AudioCtxCtor = window.AudioContext || window.webkitAudioContext;
      this._ctx = new AudioCtxCtor();
      this._masterGain = this._ctx.createGain();
      this._masterGain.gain.value = this._globalMuted ? 0 : this._masterVolume;
      this._masterGain.connect(this._ctx.destination);
      this._attachSystemListeners();
    }

    return this._ctx;
  }

  getMasterGain() {
    const ctx = this.getContext();
    if (!ctx) return null;
    return this._masterGain;
  }

  getState() {
    return this._ctx ? this._ctx.state : 'uninitialized';
  }

  isMuted() {
    return this._globalMuted;
  }

  setMasterVolume(volume) {
    const clamped = Math.min(1.25, Math.max(0, Number(volume) || 0));
    this._masterVolume = clamped;
    if (this._ctx && this._masterGain && !this._globalMuted) {
      const now = this._ctx.currentTime;
      this._masterGain.gain.cancelScheduledValues(now);
      this._masterGain.gain.setTargetAtTime(clamped, now, 0.02);
    }
  }

  setGlobalMute(muted, { broadcast = false } = {}) {
    const next = Boolean(muted);
    this._globalMuted = next;

    if (this._ctx && this._masterGain) {
      const now = this._ctx.currentTime;
      this._masterGain.gain.cancelScheduledValues(now);
      this._masterGain.gain.setTargetAtTime(next ? 0 : this._masterVolume, now, 0.025);
    }

    this._muteListeners.forEach((fn) => {
      try {
        fn(next);
      } catch {
        /* ignore subscriber error */
      }
    });

    if (broadcast && typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('starwear-audio-mute-status', { detail: { muted: next } })
      );
    }
  }

  async unlock() {
    const ctx = this.getContext();
    if (!ctx) return false;

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        return false;
      }
    }

    // Play a silent 1-sample buffer to ensure iOS Safari WebAudio hardware unlocks
    try {
      const silent = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = silent;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      /* ignore */
    }

    const unlocked = ctx.state === 'running';
    if (unlocked) {
      this._unlockListeners.forEach((fn) => {
        try {
          fn(ctx);
        } catch {
          /* ignore */
        }
      });
    }
    return unlocked;
  }

  onMuteChange(listener) {
    if (typeof listener !== 'function') return () => {};
    this._muteListeners.add(listener);
    return () => this._muteListeners.delete(listener);
  }

  onUnlock(listener) {
    if (typeof listener !== 'function') return () => {};
    this._unlockListeners.add(listener);
    return () => this._unlockListeners.delete(listener);
  }

  _attachSystemListeners() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    if (!this._gestureListenersAttached) {
      window.addEventListener('pointerdown', this._boundUnlock, { passive: true });
      window.addEventListener('touchstart', this._boundUnlock, { passive: true });
      window.addEventListener('keydown', this._boundUnlock, { passive: true });
      window.addEventListener('starwear-set-video-mute', this._boundExternalMute);
      this._gestureListenersAttached = true;
    }

    if (!this._visibilityListenerAttached) {
      document.addEventListener('visibilitychange', this._boundVisibility);
      this._visibilityListenerAttached = true;
    }
  }

  _handleUserGesture() {
    if (!this._ctx) return;
    if (this._ctx.state === 'suspended' && !this._suspendedByVisibility) {
      this.unlock();
    }
  }

  _handleVisibilityChange() {
    if (!this._ctx || this._ctx.state === 'closed') return;
    if (document.hidden) {
      if (this._ctx.state === 'running') {
        this._suspendedByVisibility = true;
        this._ctx.suspend().catch(() => {});
      }
    } else if (this._suspendedByVisibility) {
      this._suspendedByVisibility = false;
      if (!this._globalMuted) {
        this._ctx.resume().catch(() => {});
      }
    }
  }

  _handleExternalMuteEvent(e) {
    if (e?.detail && typeof e.detail.muted === 'boolean') {
      this.setGlobalMute(e.detail.muted, { broadcast: false });
    }
  }
}

export const audioContextManager = new AudioContextManager();
export default audioContextManager;
