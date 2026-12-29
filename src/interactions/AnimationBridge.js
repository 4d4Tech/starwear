/**
 * AnimationBridge — Thin Adapter between InteractionRuntime and ar-test's AnimationManager + Rigging Engine
 *
 * Connects Interactive Triggers directly to animations created in the Animation Timeline:
 * - Independent per-clip timeline playback (`scope: 'clip'`): triggers a specific timeline clip
 *   on a single object, Scene Group (`group:<id>`), or rigged armature (`rig:<id>`) without
 *   forcing unrelated timeline tracks to start, evaluating via AnimationManager's native engine.
 * - Master Timeline control (`scope: 'timeline'`): play/pause/toggle/stop/restart/seek the full
 *   synchronized Animation Timeline or play a specific `[startTime, endTime]` segment.
 * - Reliable `onAnimationFinish` events for timeline keyframe clips, master timeline segments,
 *   and standalone embedded Three.js `AnimationMixer` clips.
 * - 100% Sandboxed Play Mode restore: snapshots and restores AnimationManager clock & clip flags on exit.
 */

import * as THREE_DEFAULT from 'three';
import { SCENE_TARGET_ID, isGroupTargetKey } from './schema.js';
import {
  applyInteractionGovernanceToAnimationManager,
  clearInteractionGovernanceFromAnimationManager
} from './runtimePolicy.js';

export class AnimationBridge {
  constructor({
    THREE_LIB = null,
    getAnimationManager = null,
    getArmatureManager = null,
    getRigBridge = null,
    resolveObject = null,
    resolveGroupMembers = null,
    onAnimationFinished = null
  } = {}) {
    this.THREE = THREE_LIB || THREE_DEFAULT;
    this.getAnimationManager = getAnimationManager;
    this.getArmatureManager = getArmatureManager;
    this.getRigBridge = getRigBridge;
    this.resolveObject = resolveObject;
    this.resolveGroupMembers = resolveGroupMembers;
    this.onAnimationFinished = onAnimationFinished;

    /** @type {Array<{ mixer: object, handler: Function }>} */
    this._mixerListeners = [];
    /** @type {Map<string, { mixer: object, actions: Map<string, object>, activeAction: object|null }>} */
    this._fallbackMixers = new Map();

    /**
     * Active independent timeline clip playback controllers driven inside Play Mode `update(dt)`:
     * key = manager targetKey -> {
     *   entry, mgr, clipRec, notifyKey, clipName,
     *   time, duration, startTime, endTime, loop, speed, reverse,
     *   dir, playing, finishedFired, crossfadeUntilMs
     * }
     */
    this._activeTimelineClips = new Map();

    /** Master timeline playback controller (for `scope: 'timeline'` actions) */
    this._masterTimelineCtrl = null;

    /** Pre-Play-Mode AnimationManager snapshot for 100% reversible sandbox restore */
    this._prePlayManagerSnapshot = null;
  }

  /**
   * Lists available animation clips across the entire Animation Timeline (for UI pickers).
   */
  listAllTimelineClips() {
    const mgr = typeof this.getAnimationManager === 'function' ? this.getAnimationManager() : null;
    if (!mgr || !mgr.targets) return [];

    const results = [];
    mgr.targets.forEach((entry, targetKey) => {
      const clips = Array.isArray(entry.clips) ? entry.clips : [];
      clips.forEach((c) => {
        const tracks = c.clip?.tracks || [];
        let keyCount = 0;
        tracks.forEach((tr) => {
          keyCount += tr.times?.length || 0;
        });
        results.push({
          targetKey,
          targetLabel: entry.name || targetKey,
          targetType: entry.type || 'object',
          clipId: c.id,
          clipName: c.name || c.id,
          duration: Number(c.duration || c.clip?.duration || mgr.duration || 5),
          trackCount: tracks.length,
          keyCount,
          isEmbedded: Boolean(c.isEmbedded)
        });
      });
    });
    return results;
  }

  /**
   * Lists available animation clip names for a given target key (including Scene Group clips & member clips).
   */
  listClipsForTarget(targetKey) {
    const names = [];
    const seen = new Set();
    const addName = (n) => {
      const s = String(n || '').trim();
      if (!s || seen.has(s)) return;
      seen.add(s);
      names.push(s);
    };

    const entry = this._findManagerEntry(targetKey);
    if (entry?.clips?.length) {
      entry.clips.forEach((c) => addName(c.name || c.id));
    }

    if (isGroupTargetKey(targetKey) && typeof this.resolveGroupMembers === 'function') {
      const members = this.resolveGroupMembers(targetKey) || [];
      members.forEach((m) => {
        const mEntry = this._findManagerEntry(m.key);
        if (mEntry?.clips?.length) {
          mEntry.clips.forEach((c) => addName(c.name || c.id));
        }
        if (Array.isArray(m.object?.animations)) {
          m.object.animations.forEach((c) => addName(c?.name));
        }
      });
      return names;
    }

    const obj = typeof this.resolveObject === 'function' ? this.resolveObject(targetKey) : null;
    if (obj) {
      if (Array.isArray(obj.animations)) {
        obj.animations.forEach((c) => addName(c?.name));
      }
      if (Array.isArray(obj.userData?.animations)) {
        obj.userData.animations.forEach((c) => addName(c?.name));
      }
    }

    return names;
  }

  /**
   * Snapshots AnimationManager state on entering Play Mode / Viewer Mode and applies
   * trigger governance (`__interactionControlled`) so trigger-gated clips wait for their
   * triggers while ungated timeline animations behave identically to ar-test.
   */
  beginPlayMode(graph = null, { viewerMode = false, autoPlayUngated = false, userPaused = false } = {}) {
    this._activeTimelineClips.clear();
    this._masterTimelineCtrl = null;
    this._prePlayManagerSnapshot = null;

    const mgr = typeof this.getAnimationManager === 'function' ? this.getAnimationManager() : null;
    if (!mgr) return;

    const targetStates = new Map();
    if (mgr.targets && typeof mgr.targets.forEach === 'function') {
      mgr.targets.forEach((entry, key) => {
        targetStates.set(key, {
          activeClipId: entry.activeClipId,
          clips: (entry.clips || []).map((c) => ({
            id: c.id,
            enabled: Boolean(c.enabled),
            weight: Number(c.weight ?? 1),
            loopMode: c.loopMode,
            clampWhenFinished: Boolean(c.clampWhenFinished),
            timeScale: Number(c.timeScale ?? 1)
          }))
        });
      });
    }

    this._prePlayManagerSnapshot = {
      isPlaying: Boolean(mgr.isPlaying),
      currentTime: Number(mgr.currentTime || 0),
      loopMode: mgr.loopMode || 'repeat',
      playbackSpeed: Number(mgr.playbackSpeed ?? 1),
      targetStates
    };

    if (viewerMode) {
      applyInteractionGovernanceToAnimationManager(mgr, graph, {
        resolveGroupMembers: this.resolveGroupMembers,
        autoPlayAllowed: autoPlayUngated,
        userPaused
      });
    } else {
      // In ar-test Play Mode, mark trigger-gated targets so they wait for triggers
      applyInteractionGovernanceToAnimationManager(mgr, graph, {
        resolveGroupMembers: this.resolveGroupMembers,
        autoPlayAllowed: false,
        userPaused: true
      });
      if (mgr.isPlaying && typeof mgr.pause === 'function') {
        mgr.pause();
      }
    }
  }

  /**
   * Resolves the AnimationManager target entry for an interaction target key.
   */
  _findManagerEntry(targetKey) {
    const mgr = typeof this.getAnimationManager === 'function' ? this.getAnimationManager() : null;
    if (!mgr || !mgr.targets) return null;

    if (mgr.targets.has(targetKey)) {
      return mgr.targets.get(targetKey);
    }

    if (isGroupTargetKey(targetKey)) {
      return null;
    }

    const obj = typeof this.resolveObject === 'function' ? this.resolveObject(targetKey) : null;
    let found = null;
    mgr.targets.forEach((entry, key) => {
      if (found) return;
      if (key === targetKey) {
        found = entry;
      } else if (obj && entry.object && (entry.object === obj || entry.object.uuid === obj.uuid)) {
        found = entry;
      } else if (entry.object?.uuid === targetKey) {
        found = entry;
      }
    });

    if (found) return found;

    const armMgr = typeof this.getArmatureManager === 'function' ? this.getArmatureManager() : null;
    if (armMgr && obj && typeof armMgr.getAllArmatures === 'function') {
      const arms = armMgr.getAllArmatures();
      for (let i = 0; i < arms.length; i++) {
        const arm = arms[i];
        const rigKey = `rig:${arm.id}`;
        if (
          (arm.targetKey === targetKey || arm.boundObjectUuid === obj.uuid || arm.rootGroup === obj) &&
          mgr.targets.has(rigKey)
        ) {
          return mgr.targets.get(rigKey);
        }
      }
    }

    return null;
  }

  /**
   * Finds a clip record by `clipId` (preferred) or `clipName` (exact or case-insensitive) or active clip.
   */
  _findClipRecord(entry, clipId, clipName) {
    const clips = Array.isArray(entry?.clips) ? entry.clips : [];
    if (clips.length === 0) return null;

    if (clipId) {
      const byId = clips.find((c) => c.id === clipId);
      if (byId) return byId;
    }
    if (clipName) {
      const needle = String(clipName).trim().toLowerCase();
      const byName = clips.find(
        (c) =>
          c.name === clipName ||
          c.id === clipName ||
          String(c.name || '').trim().toLowerCase() === needle
      );
      if (byName) return byName;
    }
    return clips.find((c) => c.id === entry.activeClipId) || clips[0];
  }

  /**
   * Computes the playable duration of a timeline clip record.
   * For custom keyframe clips, prefers the last keyframe timestamp (if > 0) so a 0.6s clip
   * authored on a 5.0s timeline plays & finishes cleanly at 0.6s instead of idling for 4.4s.
   */
  _getClipDuration(clipRec, mgr) {
    const maxKeyTime = (() => {
      const tracks = clipRec?.clip?.tracks || [];
      let maxT = 0;
      for (let i = 0; i < tracks.length; i++) {
        const times = tracks[i]?.times;
        if (times && times.length > 0) {
          const last = Number(times[times.length - 1]) || 0;
          if (last > maxT) maxT = last;
        }
      }
      return maxT;
    })();

    if (!clipRec?.isEmbedded && maxKeyTime > 0.01) {
      return maxKeyTime;
    }

    const d2 = Number(clipRec?._runtimeClip?.duration || clipRec?.clip?.duration || 0);
    const d1 = Number(clipRec?.duration || 0);
    const candidate = Math.max(d2, maxKeyTime, d1);
    return candidate > 0.01 ? candidate : Math.max(0.2, Number(mgr?.duration || 5));
  }

  /**
   * Executes a `PlayAnimation` action — either for the Master Timeline (`scope: 'timeline'`)
   * or an individual Timeline Clip (`scope: 'clip'`) on an object, Scene Group, or Rig.
   */
  playAnimation({
    scope = 'clip',
    targetUUID = '',
    clipId = '',
    clipName = '',
    mode = 'play',
    loop = 'repeat',
    speed = 1,
    reverse = false,
    startTime = 0,
    endTime = null,
    crossfadeDuration = 0.3,
    forceRestart = false,
    onComplete = null,
    _notifyTargetUUID = null
  } = {}) {
    // =========================================================================
    // MODE A: MASTER TIMELINE CONTROL (`scope === 'timeline'`)
    // =========================================================================
    if (scope === 'timeline') {
      return this._playMasterTimeline({ mode, loop, speed, reverse, startTime, endTime, forceRestart, onComplete });
    }

    if (!targetUUID) return { ok: false, reason: 'Missing targetUUID' };

    const notifyKey = _notifyTargetUUID || targetUUID;
    const mgr = typeof this.getAnimationManager === 'function' ? this.getAnimationManager() : null;
    const entry = this._findManagerEntry(targetUUID);

    // =========================================================================
    // MODE B: ANIMATION TIMELINE CLIP ON MANAGED TARGET (OBJECT / GROUP / RIG)
    // =========================================================================
    if (entry && mgr) {
      const targetKeyInMgr = entry.targetKey || entry.key || targetUUID;
      const targetRec = this._findClipRecord(entry, clipId, clipName);

      if (!targetRec && mode !== 'stop' && mode !== 'pause') {
        // If this is a Scene Group with no group-level clip, fall through to member cascade below
        if (!isGroupTargetKey(targetUUID)) {
          return { ok: false, reason: `Clip "${clipName || clipId || 'default'}" not found on target` };
        }
      } else if (targetRec || mode === 'stop' || mode === 'pause') {
        const existingCtrl = this._activeTimelineClips.get(targetKeyInMgr);

        if (mode === 'stop') {
          this._activeTimelineClips.delete(targetKeyInMgr);
          if (targetRec) {
            this._evaluateSingleManagedClip(mgr, entry, targetRec, Math.max(0, Number(startTime) || 0));
          } else if (typeof mgr.restoreRestPose === 'function') {
            mgr.restoreRestPose(targetKeyInMgr);
          }
          if (typeof onComplete === 'function') onComplete();
          return { ok: true, clipName: targetRec?.name || clipName || 'all' };
        }

        if (mode === 'pause') {
          if (existingCtrl) {
            existingCtrl.playing = false;
          }
          if (typeof onComplete === 'function') onComplete();
          return { ok: true, clipName: targetRec?.name || existingCtrl?.clipName || 'all' };
        }

        if (mode === 'toggle' && existingCtrl && existingCtrl.clipRec === targetRec) {
          existingCtrl.playing = !existingCtrl.playing;
          if (existingCtrl.playing && existingCtrl.finishedFired) {
            existingCtrl.time = existingCtrl.reverse ? existingCtrl.endTime : existingCtrl.startTime;
            existingCtrl.finishedFired = false;
          }
          if (!existingCtrl.playing) {
            if (typeof onComplete === 'function') onComplete();
          } else if (typeof onComplete === 'function') {
            existingCtrl.onComplete = onComplete;
            existingCtrl.completeFired = false;
            existingCtrl.pingPongBounced = false;
          }
          return {
            ok: true,
            asyncPending: existingCtrl.playing && typeof onComplete === 'function',
            clipName: `${targetRec.name || targetRec.id} (${existingCtrl.playing ? 'resumed' : 'paused'})`
          };
        }

        // Compute playback bounds
        const clipDur = this._getClipDuration(targetRec, mgr);
        const safeStart = Math.max(0, Math.min(clipDur, Number(startTime) || 0));
        const safeEnd =
          endTime !== null && endTime !== undefined && Number.isFinite(Number(endTime))
            ? Math.max(safeStart + 0.01, Math.min(clipDur, Number(endTime)))
            : clipDur;
        const safeSpeed = Math.max(0.05, Number(speed) || 1);
        const isRev = Boolean(reverse);
        const isRestart = mode === 'restart' || Boolean(forceRestart);

        // Isolate this triggered clip as the active enabled clip on this target
        // and mark this target as interaction-controlled so AnimationManager's master clock never fights it
        entry.__interactionControlled = true;
        const prevClipId = entry.activeClipId;
        let crossfadeUntilMs = 0;
        if (
          mode === 'crossfade' &&
          prevClipId &&
          prevClipId !== targetRec.id &&
          typeof mgr.crossfadeTo === 'function'
        ) {
          const fadeSec = Math.max(0.05, Number(crossfadeDuration) || 0.3);
          mgr.crossfadeTo(targetKeyInMgr, prevClipId, targetRec.id, fadeSec, true);
          crossfadeUntilMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) + fadeSec * 1000;
        } else {
          // Isolate this triggered clip as the active enabled clip on this target
          // and configure its loop/clamp flags so `once` playback holds cleanly on the final keyframe
          entry.activeClipId = targetRec.id;
          const safeLoopMode = ['repeat', 'once', 'pingpong'].includes(loop) ? loop : 'repeat';
          targetRec.loopMode = safeLoopMode;
          targetRec.clampWhenFinished = safeLoopMode === 'once';
          (entry.clips || []).forEach((c) => {
            c.enabled = c.id === targetRec.id;
            c.weight = c.id === targetRec.id ? 1.0 : 0.0;
          });
          if (typeof mgr._syncTargetActions === 'function') {
            mgr._syncTargetActions(entry);
          }
        }

        // Determine initial playback time
        let initialTime = isRev ? safeEnd : safeStart;
        if (!isRestart && existingCtrl && existingCtrl.clipRec === targetRec && !existingCtrl.finishedFired) {
          initialTime = existingCtrl.time;
        }

        const ctrl = {
          mgr,
          entry,
          targetKeyInMgr,
          clipRec: targetRec,
          notifyKey,
          clipName: targetRec.name || targetRec.id,
          time: initialTime,
          duration: clipDur,
          startTime: safeStart,
          endTime: safeEnd,
          loop: ['repeat', 'once', 'pingpong'].includes(loop) ? loop : 'repeat',
          speed: safeSpeed,
          reverse: isRev,
          dir: isRev ? -1 : 1,
          playing: true,
          finishedFired: false,
          crossfadeUntilMs,
          onComplete: typeof onComplete === 'function' ? onComplete : null,
          completeFired: false,
          pingPongBounced: false
        };

        this._activeTimelineClips.set(targetKeyInMgr, ctrl);

        // Immediately evaluate frame 0 so the visual change is instant
        if (!crossfadeUntilMs) {
          this._evaluateSingleManagedClip(mgr, entry, targetRec, initialTime);
        }

        return { ok: true, asyncPending: typeof onComplete === 'function', clipName: ctrl.clipName };
      }
    }

    // =========================================================================
    // MODE C: SCENE GROUP MEMBER CASCADE FALLBACK
    // =========================================================================
    if (isGroupTargetKey(targetUUID) && typeof this.resolveGroupMembers === 'function') {
      const members = this.resolveGroupMembers(targetUUID) || [];
      let succeededCount = 0;
      let asyncMembers = 0;
      let completedAsyncMembers = 0;
      let loopDone = false;
      let outerDoneFired = false;
      const fireOuterDone = () => {
        if (outerDoneFired) return;
        outerDoneFired = true;
        if (typeof onComplete === 'function') onComplete();
      };
      let lastClipName = clipName || 'member clips';
      for (let i = 0; i < members.length; i++) {
        const m = members[i];
        let memberHandled = false;
        const memberOnComplete =
          typeof onComplete === 'function'
            ? () => {
                if (memberHandled) return;
                memberHandled = true;
                completedAsyncMembers++;
                if (loopDone && completedAsyncMembers >= asyncMembers) {
                  fireOuterDone();
                }
              }
            : null;
        const res = this.playAnimation({
          scope: 'clip',
          targetUUID: m.key,
          clipId,
          clipName,
          mode,
          loop,
          speed,
          reverse,
          startTime,
          endTime,
          crossfadeDuration,
          forceRestart,
          onComplete: memberOnComplete,
          _notifyTargetUUID: i === 0 ? targetUUID : m.key
        });
        if (res.ok) {
          succeededCount++;
          if (res.asyncPending) {
            asyncMembers++;
          } else if (memberOnComplete && !memberHandled) {
            memberHandled = true;
          }
          if (res.clipName) lastClipName = res.clipName;
        }
      }
      loopDone = true;
      if (succeededCount > 0) {
        if (typeof onComplete === 'function' && (asyncMembers === 0 || completedAsyncMembers >= asyncMembers)) {
          fireOuterDone();
        }
        return {
          ok: true,
          asyncPending: typeof onComplete === 'function' && asyncMembers > 0 && !outerDoneFired,
          clipName: `${lastClipName} (${succeededCount} member${succeededCount === 1 ? '' : 's'})`
        };
      }
      return { ok: false, reason: `No animation clips found on group "${targetUUID}" or its members` };
    }

    // =========================================================================
    // MODE D: FALLBACK STANDALONE THREE.JS EMBEDDED CLIPS MIXER
    // =========================================================================
    const obj = typeof this.resolveObject === 'function' ? this.resolveObject(targetUUID) : null;
    const rawClips = obj?.animations || obj?.userData?.animations || [];
    if (!obj || rawClips.length === 0) {
      return { ok: false, reason: 'No animation clips available on target' };
    }

    let fb = this._fallbackMixers.get(targetUUID);
    if (!fb) {
      fb = {
        mixer: new this.THREE.AnimationMixer(obj),
        actions: new Map(),
        activeAction: null
      };
      this._fallbackMixers.set(targetUUID, fb);
    }

    if (mode === 'stop') {
      fb.mixer.stopAllAction();
      fb.activeAction = null;
      if (typeof onComplete === 'function') onComplete();
      return { ok: true, clipName: clipName || 'all' };
    }

    if (mode === 'pause') {
      if (fb.activeAction) fb.activeAction.paused = true;
      if (typeof onComplete === 'function') onComplete();
      return { ok: true, clipName: clipName || 'all' };
    }

    if (mode === 'toggle' && fb.activeAction) {
      fb.activeAction.paused = !fb.activeAction.paused;
      if (fb.activeAction.paused) {
        if (typeof onComplete === 'function') onComplete();
      } else if (typeof onComplete === 'function') {
        this._bindCompletionListener(fb.mixer, fb.activeAction, onComplete);
      }
      return {
        ok: true,
        asyncPending: !fb.activeAction.paused && typeof onComplete === 'function',
        clipName: clipName || fb.activeAction.getClip?.()?.name || 'clip'
      };
    }

    const clip = clipName
      ? rawClips.find((c) => c?.name === clipName) || rawClips[0]
      : rawClips[0];
    if (!clip) return { ok: false, reason: `Clip "${clipName}" not found` };

    let action = fb.actions.get(clip.name);
    if (!action) {
      action = fb.mixer.clipAction(clip);
      fb.actions.set(clip.name, action);
    }

    const isOnce = loop === 'once';
    const isPingPong = loop === 'pingpong';
    action.setLoop(
      isOnce ? this.THREE.LoopOnce : isPingPong ? this.THREE.LoopPingPong : this.THREE.LoopRepeat,
      isOnce ? 1 : Infinity
    );
    action.clampWhenFinished = isOnce;
    action.timeScale = Math.max(0.05, Number(speed) || 1) * (reverse ? -1 : 1);
    action.paused = false;

    this._bindFinishedListener(fb.mixer, notifyKey, action, clip.name);
    if (typeof onComplete === 'function') {
      this._bindCompletionListener(fb.mixer, action, onComplete);
    }

    if (mode === 'crossfade' && fb.activeAction && fb.activeAction !== action) {
      action.reset().play();
      fb.activeAction.crossFadeTo(action, Math.max(0.05, Number(crossfadeDuration) || 0.3), true);
    } else {
      if (fb.activeAction && fb.activeAction !== action) fb.activeAction.stop();
      action.reset();
      if (startTime > 0) action.time = Math.min(clip.duration, startTime);
      action.play();
    }
    fb.activeAction = action;
    return { ok: true, asyncPending: typeof onComplete === 'function', clipName: clip.name };
  }

  /**
   * Controls the entire synchronized Master Animation Timeline during Play Mode.
   */
  _playMasterTimeline({
    mode = 'play',
    loop = 'repeat',
    speed = 1,
    reverse = false,
    startTime = 0,
    endTime = null,
    forceRestart = false,
    onComplete = null
  }) {
    const mgr = typeof this.getAnimationManager === 'function' ? this.getAnimationManager() : null;
    if (!mgr) return { ok: false, reason: 'Animation Timeline manager is not active' };

    const totalDur = Math.max(0.2, Number(mgr.duration || 5));
    const safeStart = Math.max(0, Math.min(totalDur, Number(startTime) || 0));
    const safeEnd =
      endTime !== null && endTime !== undefined && Number.isFinite(Number(endTime))
        ? Math.max(safeStart + 0.01, Math.min(totalDur, Number(endTime)))
        : totalDur;
    const safeSpeed = Math.max(0.05, Number(speed) || 1);
    const isRev = Boolean(reverse);

    // Ensure original enabled clips on all timeline targets are active when running the master timeline
    if (this._prePlayManagerSnapshot?.targetStates && mgr.targets) {
      this._prePlayManagerSnapshot.targetStates.forEach((saved, key) => {
        const entry = mgr.targets.get(key);
        if (!entry) return;
        entry.activeClipId = saved.activeClipId;
        saved.clips.forEach((sc) => {
          const rec = (entry.clips || []).find((c) => c.id === sc.id);
          if (rec) {
            rec.enabled = sc.enabled;
            rec.weight = sc.weight;
          }
        });
      });
    }

    if (mode === 'stop') {
      this._masterTimelineCtrl = null;
      if (typeof mgr.pause === 'function') mgr.pause();
      if (typeof mgr.seek === 'function') mgr.seek(safeStart);
      if (typeof onComplete === 'function') onComplete();
      return { ok: true, clipName: 'Master Timeline (stopped)' };
    }

    if (mode === 'pause') {
      if (this._masterTimelineCtrl) this._masterTimelineCtrl.playing = false;
      if (typeof mgr.pause === 'function') mgr.pause();
      if (typeof onComplete === 'function') onComplete();
      return { ok: true, clipName: 'Master Timeline (paused)' };
    }

    if (mode === 'seek') {
      if (this._masterTimelineCtrl) {
        this._masterTimelineCtrl.time = safeStart;
        this._masterTimelineCtrl.playing = false;
      }
      if (typeof mgr.seek === 'function') mgr.seek(safeStart);
      if (typeof onComplete === 'function') onComplete();
      return { ok: true, clipName: `Master Timeline @ ${safeStart.toFixed(2)}s` };
    }

    if (mode === 'toggle' && this._masterTimelineCtrl) {
      this._masterTimelineCtrl.playing = !this._masterTimelineCtrl.playing;
      if (this._masterTimelineCtrl.playing && this._masterTimelineCtrl.finishedFired) {
        this._masterTimelineCtrl.time = this._masterTimelineCtrl.reverse
          ? this._masterTimelineCtrl.endTime
          : this._masterTimelineCtrl.startTime;
        this._masterTimelineCtrl.finishedFired = false;
      }
      if (!this._masterTimelineCtrl.playing) {
        if (typeof onComplete === 'function') onComplete();
      } else if (typeof onComplete === 'function') {
        this._masterTimelineCtrl.onComplete = onComplete;
        this._masterTimelineCtrl.completeFired = false;
        this._masterTimelineCtrl.pingPongBounced = false;
      }
      return {
        ok: true,
        asyncPending: this._masterTimelineCtrl.playing && typeof onComplete === 'function',
        clipName: `Master Timeline (${this._masterTimelineCtrl.playing ? 'playing' : 'paused'})`
      };
    }

    // Keep AnimationManager's own global loop paused so AnimationBridge drives exact segment bounds & finish events
    if (mgr.isPlaying && typeof mgr.pause === 'function') {
      mgr.pause();
    }
    // Temporarily release per-target `__interactionControlled` flags while the Master Timeline plays all tracks in sync
    clearInteractionGovernanceFromAnimationManager(mgr);

    const prevTime = this._masterTimelineCtrl && !this._masterTimelineCtrl.finishedFired
      ? this._masterTimelineCtrl.time
      : null;
    const initTime =
      mode === 'restart' || Boolean(forceRestart) || prevTime === null
        ? (isRev ? safeEnd : safeStart)
        : prevTime;

    this._masterTimelineCtrl = {
      mgr,
      time: initTime,
      startTime: safeStart,
      endTime: safeEnd,
      loop: ['repeat', 'once', 'pingpong'].includes(loop) ? loop : 'repeat',
      speed: safeSpeed,
      reverse: isRev,
      dir: isRev ? -1 : 1,
      playing: true,
      finishedFired: false,
      onComplete: typeof onComplete === 'function' ? onComplete : null,
      completeFired: false,
      pingPongBounced: false
    };

    if (typeof mgr.seek === 'function') {
      mgr.seek(initTime);
    }

    return {
      ok: true,
      asyncPending: typeof onComplete === 'function',
      clipName:
        safeStart > 0 || safeEnd < totalDur
          ? `Master Timeline (${safeStart.toFixed(1)}s–${safeEnd.toFixed(1)}s)`
          : 'Master Timeline'
    };
  }

  _evaluateSingleManagedClip(mgr, entry, clipRec, timeSec) {
    if (!mgr || !entry) return;
    if (clipRec) {
      clipRec.enabled = true;
      if ((clipRec.weight ?? 0) <= 0) clipRec.weight = 1.0;
    }
    if (typeof mgr._evaluateTargetAtTime === 'function') {
      mgr._evaluateTargetAtTime(entry, timeSec);
      if (typeof mgr._emitPostEvaluate === 'function') {
        mgr._emitPostEvaluate();
      }
    } else if (entry.mixer && clipRec?.action) {
      clipRec.action.enabled = true;
      clipRec.action.play();
      entry.mixer.setTime(timeSec);
      entry.object?.updateMatrixWorld?.(true);
    }
  }

  _bindFinishedListener(mixer, targetUUID, expectedAction, clipName) {
    if (!mixer || typeof mixer.addEventListener !== 'function') return;
    const handler = (event) => {
      if (expectedAction && event?.action && event.action !== expectedAction) return;
      const finishedClipName = event?.action?.getClip?.()?.name || clipName || '';
      if (typeof this.onAnimationFinished === 'function') {
        this.onAnimationFinished(targetUUID, finishedClipName);
      }
    };
    mixer.addEventListener('finished', handler);
    this._mixerListeners.push({ mixer, event: 'finished', handler });
  }

  _bindCompletionListener(mixer, expectedAction, onComplete) {
    if (!mixer || typeof mixer.addEventListener !== 'function' || typeof onComplete !== 'function') return;
    let fired = false;
    const handler = (event) => {
      if (fired) return;
      if (expectedAction && event?.action && event.action !== expectedAction) return;
      fired = true;
      if (typeof mixer.removeEventListener === 'function') {
        mixer.removeEventListener('finished', handler);
        mixer.removeEventListener('loop', handler);
      }
      onComplete();
    };
    mixer.addEventListener('finished', handler);
    mixer.addEventListener('loop', handler);
    this._mixerListeners.push({ mixer, event: 'finished', handler });
    this._mixerListeners.push({ mixer, event: 'loop', handler });
  }

  /**
   * Advances independent triggered timeline clips, master timeline segments, and fallback mixers.
   */
  update(deltaSeconds) {
    const dt = Math.max(0, Math.min(0.1, Number(deltaSeconds) || 0));
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();

    // 1. Advance Master Timeline controller (if triggered via `scope: 'timeline'`)
    if (this._masterTimelineCtrl && this._masterTimelineCtrl.playing) {
      const c = this._masterTimelineCtrl;
      const span = Math.max(0.01, c.endTime - c.startTime);
      let nextTime = c.time + dt * c.speed * c.dir;

      let cycleDone = false;
      if (c.loop === 'repeat') {
        if (nextTime >= c.endTime) {
          nextTime = c.startTime + ((nextTime - c.startTime) % span);
          cycleDone = true;
        } else if (nextTime < c.startTime) {
          nextTime = c.endTime - ((c.startTime - nextTime) % span);
          cycleDone = true;
        }
      } else if (c.loop === 'pingpong') {
        if (nextTime >= c.endTime) {
          nextTime = c.endTime;
          c.dir = -1;
          if (c.pingPongBounced) cycleDone = true;
          else c.pingPongBounced = true;
        } else if (nextTime <= c.startTime) {
          nextTime = c.startTime;
          c.dir = 1;
          if (c.pingPongBounced) cycleDone = true;
          else c.pingPongBounced = true;
        }
      } else if (c.loop === 'once') {
        if (c.dir > 0 && nextTime >= c.endTime - 1e-5) {
          nextTime = c.endTime;
          c.playing = false;
          c.finishedFired = true;
          cycleDone = true;
        } else if (c.dir < 0 && nextTime <= c.startTime + 1e-5) {
          nextTime = c.startTime;
          c.playing = false;
          c.finishedFired = true;
          cycleDone = true;
        }
      }

      c.time = nextTime;
      if (typeof c.mgr.seek === 'function') {
        c.mgr.seek(nextTime);
      }
      if (cycleDone && !c.completeFired && typeof c.onComplete === 'function') {
        c.completeFired = true;
        c.onComplete();
      }
      if (c.finishedFired && typeof this.onAnimationFinished === 'function') {
        this.onAnimationFinished(SCENE_TARGET_ID, 'Timeline');
      }
    }

    // 2. Advance independent per-clip timeline controllers
    if (this._activeTimelineClips.size > 0) {
      const finishedCallbacks = [];
      const completionCallbacks = [];
      this._activeTimelineClips.forEach((ctrl) => {
        if (!ctrl.playing) return;

        // During an active crossfade window, advance mixer natively so Three.js blends weights smoothly
        if (ctrl.crossfadeUntilMs && nowMs < ctrl.crossfadeUntilMs) {
          ctrl.entry.mixer?.update(dt * ctrl.speed);
          ctrl.entry.object?.updateMatrixWorld?.(true);
          if (ctrl.entry.object?.userData?.__skeletonRef?.update) {
            ctrl.entry.object.userData.__skeletonRef.update();
          }
          if (ctrl.entry.isGroupTarget && typeof ctrl.mgr._propagateGroupToMembers === 'function') {
            ctrl.mgr._propagateGroupToMembers(ctrl.entry, [ctrl.clipRec]);
          }
          return;
        } else if (ctrl.crossfadeUntilMs) {
          ctrl.crossfadeUntilMs = 0;
          // Lock only the destination clip active after crossfade completes
          (ctrl.entry.clips || []).forEach((c) => {
            c.enabled = c.id === ctrl.clipRec.id;
            c.weight = c.id === ctrl.clipRec.id ? 1.0 : 0.0;
          });
        }

        const span = Math.max(0.01, ctrl.endTime - ctrl.startTime);
        let nextTime = ctrl.time + dt * ctrl.speed * ctrl.dir;
        let cycleDone = false;

        if (ctrl.loop === 'repeat') {
          if (nextTime >= ctrl.endTime) {
            nextTime = ctrl.startTime + ((nextTime - ctrl.startTime) % span);
            cycleDone = true;
          } else if (nextTime < ctrl.startTime) {
            nextTime = ctrl.endTime - ((ctrl.startTime - nextTime) % span);
            cycleDone = true;
          }
        } else if (ctrl.loop === 'pingpong') {
          if (nextTime >= ctrl.endTime) {
            nextTime = ctrl.endTime;
            ctrl.dir = -1;
            if (ctrl.pingPongBounced) cycleDone = true;
            else ctrl.pingPongBounced = true;
          } else if (nextTime <= ctrl.startTime) {
            nextTime = ctrl.startTime;
            ctrl.dir = 1;
            if (ctrl.pingPongBounced) cycleDone = true;
            else ctrl.pingPongBounced = true;
          }
        } else if (ctrl.loop === 'once') {
          if (ctrl.dir > 0 && nextTime >= ctrl.endTime - 1e-5) {
            nextTime = ctrl.endTime;
            ctrl.playing = false;
            ctrl.finishedFired = true;
            cycleDone = true;
            finishedCallbacks.push({ targetUUID: ctrl.notifyKey, clipName: ctrl.clipName });
          } else if (ctrl.dir < 0 && nextTime <= ctrl.startTime + 1e-5) {
            nextTime = ctrl.startTime;
            ctrl.playing = false;
            ctrl.finishedFired = true;
            cycleDone = true;
            finishedCallbacks.push({ targetUUID: ctrl.notifyKey, clipName: ctrl.clipName });
          }
        }

        ctrl.time = nextTime;
        this._evaluateSingleManagedClip(ctrl.mgr, ctrl.entry, ctrl.clipRec, nextTime);
        if (cycleDone && !ctrl.completeFired && typeof ctrl.onComplete === 'function') {
          ctrl.completeFired = true;
          completionCallbacks.push(ctrl.onComplete);
        }
      });

      for (let i = 0; i < completionCallbacks.length; i++) {
        completionCallbacks[i]();
      }
      for (let i = 0; i < finishedCallbacks.length; i++) {
        if (typeof this.onAnimationFinished === 'function') {
          this.onAnimationFinished(finishedCallbacks[i].targetUUID, finishedCallbacks[i].clipName);
        }
      }
    }

    // 3. Advance fallback mixers (objects with embedded GLB clips not registered in AnimationManager)
    if (this._fallbackMixers.size > 0) {
      this._fallbackMixers.forEach((fb) => {
        fb.mixer.update(dt);
      });
    }
  }

  /**
   * Stops all Play Mode clip playback, removes listeners, and cleanly restores AnimationManager
   * to its exact pre-Play-Mode timeline position, play state, and clip configuration.
   */
  resetPlayModeAnimations() {
    for (let i = 0; i < this._mixerListeners.length; i++) {
      const { mixer, event, handler } = this._mixerListeners[i];
      if (mixer && typeof mixer.removeEventListener === 'function') {
        mixer.removeEventListener(event || 'finished', handler);
      }
    }
    this._mixerListeners.length = 0;

    this._fallbackMixers.forEach((fb) => {
      fb.mixer.stopAllAction();
    });
    this._fallbackMixers.clear();

    this._activeTimelineClips.clear();
    this._masterTimelineCtrl = null;

    const mgr = typeof this.getAnimationManager === 'function' ? this.getAnimationManager() : null;
    const snap = this._prePlayManagerSnapshot;
    this._prePlayManagerSnapshot = null;

    if (mgr && snap) {
      clearInteractionGovernanceFromAnimationManager(mgr);
      if (snap.targetStates && mgr.targets) {
        snap.targetStates.forEach((saved, key) => {
          const entry = mgr.targets.get(key);
          if (!entry) return;
          entry.activeClipId = saved.activeClipId;
          saved.clips.forEach((sc) => {
            const rec = (entry.clips || []).find((c) => c.id === sc.id);
            if (rec) {
              rec.enabled = sc.enabled;
              rec.weight = sc.weight;
              rec.loopMode = sc.loopMode;
              rec.clampWhenFinished = sc.clampWhenFinished;
              rec.timeScale = sc.timeScale;
            }
          });
          if (typeof mgr._syncTargetActions === 'function') {
            mgr._syncTargetActions(entry);
          }
        });
      }

      mgr.loopMode = snap.loopMode;
      mgr.playbackSpeed = snap.playbackSpeed;
      if (typeof mgr.seek === 'function') {
        mgr.seek(snap.currentTime);
      }
      if (snap.isPlaying && typeof mgr.play === 'function') {
        mgr.play();
      } else if (typeof mgr.pause === 'function') {
        mgr.pause();
      }
    }
  }
}
