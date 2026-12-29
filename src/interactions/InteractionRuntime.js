/**
 * InteractionRuntime — Sandboxed Play Mode Event Dispatcher, Raycaster, Condition Evaluator & Action Runner
 *
 * Supports both individual 3D objects AND logical Scene Groups (`group:<id>`):
 * - Raycasts ONLY against interactive targets (including all members of interactive Scene Groups)
 * - Group hover deduplication: moving pointer between members of the SAME group does not jitter-fire exit/enter
 * - Click vs. OrbitControls drag disambiguation (> 5px threshold)
 * - Zero-allocation update(delta) loop (pre-allocated Raycaster, Vector2, Vector3, Box3)
 * - Group proximity detection via combined member world centroid & `distanceToSquared`
 * - Group State transitions (with optional per-member stagger), SwapMaterial, SetVisibility, PlayAnimation, FocusCamera
 * - `maxChainDepth = 16` infinite-loop protection & graceful missing-target skipping
 */

import * as THREE_DEFAULT from 'three';
import {
  DEFAULT_STATE_ID,
  POINTER_TRIGGER_TYPE_SET,
  PROXIMITY_TRIGGER_TYPE_SET,
  SCENE_TARGET_ID,
  collectTargetMaterials,
  isGroupTargetKey,
  sanitizeInteractionGraph
} from './schema.js';
import { PlayModeSandbox } from './PlayModeSandbox.js';
import { StateTransitionManager } from './StateTransitionManager.js';
import { AnimationBridge } from './AnimationBridge.js';

export const MAX_CHAIN_DEPTH = 16;
const CLICK_DRAG_THRESHOLD_PX = 5;
const TOUCH_TAP_THRESHOLD_PX = 12;
const HOVER_THROTTLE_MS = 16; // ~60Hz
const MAX_DEBUG_LOG_ENTRIES = 200;

export class InteractionRuntime {
  constructor({
    THREE_LIB = null,
    resolveObject = null,
    resolveGroupMembers = null,
    getObjectLabel = null,
    getMaterialByUUID = null,
    getCamera = null,
    getControls = null,
    getCanvas = null,
    getAnimationManager = null,
    getArmatureManager = null,
    getRigBridge = null,
    getAudioEngine = null,
    onDisableEditorVisuals = null,
    onRestoreEditorVisuals = null,
    onDebugLog = null,
    onVariablesChange = null
  } = {}) {
    this.THREE = THREE_LIB || THREE_DEFAULT;
    this.resolveObject = resolveObject || (() => null);
    this.resolveGroupMembers = resolveGroupMembers || (() => []);
    this.getObjectLabel = getObjectLabel || ((k) => k);
    this.getMaterialByUUID = getMaterialByUUID || (() => null);
    this.getCamera = getCamera || (() => null);
    this.getControls = getControls || (() => null);
    this.getCanvas = getCanvas || (() => null);
    this.getAudioEngine = getAudioEngine || (() => null);
    this.onDisableEditorVisuals = onDisableEditorVisuals;
    this.onRestoreEditorVisuals = onRestoreEditorVisuals;
    this.onDebugLog = onDebugLog;
    this.onVariablesChange = onVariablesChange;

    this.sandbox = new PlayModeSandbox();
    this.transitionManager = new StateTransitionManager(this.THREE);
    this.animationBridge = new AnimationBridge({
      THREE_LIB: this.THREE,
      getAnimationManager,
      getArmatureManager,
      getRigBridge,
      resolveObject: (key) => this.resolveObject(key),
      resolveGroupMembers: (key) => this.resolveGroupMembers(key),
      onAnimationFinished: (targetKey, clipName) => this._handleAnimationFinished(targetKey, clipName)
    });

    this.isPlaying = false;
    this.graph = sanitizeInteractionGraph(null);

    /** @type {Map<string, any>} */
    this.runtimeVariables = new Map();
    /** @type {Map<string, string>} */
    this.activeObjectStates = new Map();
    /** @type {Map<string, boolean>} */
    this.proximityInside = new Map();
    /** @type {Set<ReturnType<typeof setTimeout>>} */
    this.pendingTimers = new Set();
    /** @type {Array<{ targetKey: string, clipName: string, onReady: Function }>} */
    this._pendingAnimationWaiters = [];
    /** @type {Array<object>} */
    this.debugLog = [];
    this._logCounter = 0;

    // Pre-allocated zero-GC scratch objects
    this._raycaster = new this.THREE.Raycaster();
    this._pointerNdc = new this.THREE.Vector2();
    this._camWorldPos = new this.THREE.Vector3();
    this._objWorldPos = new this.THREE.Vector3();
    this._groupCentroid = new this.THREE.Vector3();
    this._focusBox = new this.THREE.Box3();
    this._focusCenter = new this.THREE.Vector3();
    this._focusSize = new this.THREE.Vector3();

    // Pointer trigger optimization cache (supports objects belonging to interactive groups)
    this._pointerTargets = [];
    this._objectToTargetKeys = new WeakMap(); // Object3D -> Set<string>
    this._clickableKeys = new Set();
    this._lastHoveredKeys = new Set();
    this._lastHoverTimeMs = 0;
    this._pointerDownX = 0;
    this._pointerDownY = 0;
    this._isPointerDown = false;
    this._previousCanvasCursor = '';

    // Infinite-loop guard counter
    this._frameChainCount = 0;

    // Bound DOM handlers
    this._boundOnPointerDown = this._onPointerDown.bind(this);
    this._boundOnPointerUp = this._onPointerUp.bind(this);
    this._boundOnDoubleClick = this._onDoubleClick.bind(this);
    this._boundOnPointerMove = this._onPointerMove.bind(this);
    this._boundOnKeyDown = this._onKeyDown.bind(this);
  }

  /**
   * Starts Sandboxed Play Mode (or Live Viewer Mode in ProductViewer / ARExperience)
   * with the given declarative InteractionGraph.
   */
  start(rawGraph, { viewerMode = false, autoPlayUngated = false, userPaused = false } = {}) {
    if (this.isPlaying) {
      this.stop();
    }

    this.graph = sanitizeInteractionGraph(rawGraph);
    this.runtimeVariables.clear();
    this.activeObjectStates.clear();
    this.proximityInside.clear();
    this.debugLog = [];
    this._pendingAnimationWaiters = [];
    this._lastHoveredKeys.clear();
    this._frameChainCount = 0;

    // Initialize runtime variables to configured defaults
    for (let i = 0; i < this.graph.variables.length; i++) {
      const v = this.graph.variables[i];
      this.runtimeVariables.set(v.name, v.defaultValue);
    }
    this._emitVariablesSnapshot();

    // Collect every object & group referenced by states or rules for lossless snapshotting
    const referencedKeys = new Set();
    for (let i = 0; i < this.graph.states.length; i++) {
      const st = this.graph.states[i];
      if (st.targetObjectUUID && st.targetObjectUUID !== SCENE_TARGET_ID) {
        referencedKeys.add(st.targetObjectUUID);
      }
    }
    for (let i = 0; i < this.graph.rules.length; i++) {
      const rule = this.graph.rules[i];
      if (rule.targetObjectUUID && rule.targetObjectUUID !== SCENE_TARGET_ID) {
        referencedKeys.add(rule.targetObjectUUID);
      }
      for (let j = 0; j < rule.actions.length; j++) {
        const act = rule.actions[j];
        if (act.targetUUID && act.targetUUID !== SCENE_TARGET_ID) {
          referencedKeys.add(act.targetUUID);
        }
      }
    }

    referencedKeys.forEach((k) => {
      this.activeObjectStates.set(k, DEFAULT_STATE_ID);
    });

    this.sandbox.enter({
      targetKeys: Array.from(referencedKeys),
      resolveObject: this.resolveObject,
      resolveGroupMembers: this.resolveGroupMembers,
      camera: this.getCamera(),
      controls: this.getControls(),
      onDisableEditorVisuals: this.onDisableEditorVisuals
    });

    this.animationBridge.beginPlayMode(this.graph, { viewerMode, autoPlayUngated, userPaused });
    this._rebuildPointerTargetCache();
    this._attachDomListeners();
    this.isPlaying = true;

    this._log('info', 'Play Mode started', `${this.graph.rules.filter((r) => r.enabled).length} active rules`);

    // Fire all `onSceneStart` triggers
    this.dispatchTrigger('onSceneStart', SCENE_TARGET_ID);
  }

  /**
   * Stops Play Mode, cancels tweens/timers/listeners, resets triggered animations,
   * and restores every object, group member, & camera from the sandbox snapshot.
   */
  stop() {
    if (!this.isPlaying && !this.sandbox.isActive) return;

    this.isPlaying = false;
    this._detachDomListeners();
    this._clearPendingTimers();
    this._pendingAnimationWaiters = [];
    this.transitionManager.cancelAll();
    this.animationBridge.resetPlayModeAnimations();

    this.sandbox.exit({
      camera: this.getCamera(),
      controls: this.getControls(),
      onRestoreEditorVisuals: this.onRestoreEditorVisuals
    });

    this._pointerTargets = [];
    this._clickableKeys.clear();
    this._lastHoveredKeys.clear();
    this.proximityInside.clear();
    this._frameChainCount = 0;

    this._log('info', 'Play Mode stopped', 'Scene restored to initial editor state');
  }

  /**
   * Per-frame update tick. ONLY runs while Play Mode is active.
   * Zero heap allocations in the hot path.
   */
  update(deltaSeconds) {
    if (!this.isPlaying) return;

    const dt = Math.max(0, Math.min(0.1, Number(deltaSeconds) || 0));
    this._frameChainCount = 0;

    this.transitionManager.update(dt);
    this.animationBridge.update(dt);
    this._updateProximityTriggers();
  }

  /**
   * Dispatches a trigger event to all matching enabled rules.
   */
  dispatchTrigger(triggerType, targetKey = SCENE_TARGET_ID, meta = {}, chainDepth = 0) {
    if (!this.isPlaying) return;

    if (chainDepth >= MAX_CHAIN_DEPTH || this._frameChainCount >= MAX_CHAIN_DEPTH) {
      this._log(
        'warn',
        `Loop guard halted ${triggerType}`,
        `Exceeded maxChainDepth (${MAX_CHAIN_DEPTH}) — check for circular triggers`
      );
      return;
    }

    const rules = this.graph.rules;
    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i];
      if (!rule.enabled) continue;
      if (rule.trigger?.type !== triggerType) continue;

      const isSceneTrigger = triggerType === 'onSceneStart' || triggerType === 'onKeyDown';
      if (!isSceneTrigger && rule.targetObjectUUID !== targetKey) continue;

      if (triggerType === 'onKeyDown') {
        const expected = normalizeKeyName(rule.trigger.params?.key);
        const actual = normalizeKeyName(meta.key || meta.code);
        const actualCode = normalizeKeyName(meta.code);
        if (expected && expected !== actual && expected !== actualCode) continue;
      }

      if (triggerType === 'onAnimationFinish') {
        const expectedClip = String(rule.trigger.params?.clipName || '').trim().toLowerCase();
        const actualClip = String(meta.clipName || '').trim().toLowerCase();
        if (expectedClip && expectedClip !== actualClip) continue;
      }

      if (!this.evaluateConditions(rule.conditions)) {
        this._log(
          'muted',
          `Skipped ${triggerType}(${this._label(targetKey)})`,
          'Condition(s) evaluated to false'
        );
        continue;
      }

      this._frameChainCount++;
      if (this._frameChainCount > MAX_CHAIN_DEPTH) {
        this._log(
          'warn',
          `Loop guard halted ${triggerType}`,
          `Exceeded maxChainDepth (${MAX_CHAIN_DEPTH}) in single frame`
        );
        return;
      }

      this._log(
        'event',
        `${triggerType}(${this._label(targetKey)})`,
        `Executing ${rule.actions.length} action(s)`,
        rule.actions?.length > 0
          ? {
              kind: 'rule',
              rule: cloneReplayData(rule),
              triggerType,
              targetKey
            }
          : null
      );
      this._executeActionChain(rule, 0, chainDepth + 1);
    }
  }

  /**
   * Replays a previously logged event or action entry directly in the active Play Mode scene
   * without appending duplicate entries to the Live Debug Log.
   */
  replayDebugLogEntry(entryOrId) {
    if (!this.isPlaying) {
      return { ok: false, reason: 'Play Mode is not active' };
    }

    const entry =
      typeof entryOrId === 'object' && entryOrId !== null
        ? this.debugLog.find((e) => e.id === entryOrId.id) || entryOrId
        : this.debugLog.find((e) => e.id === entryOrId);

    const replay = entry?.replay;
    if (!replay) {
      return { ok: false, reason: 'Log entry is not playable' };
    }

    this._frameChainCount = 0;

    if (replay.kind === 'rule' && replay.rule) {
      this._executeActionChain(replay.rule, 0, 1, {
        silent: true,
        forceRestartAnimations: true
      });
      return { ok: true, kind: 'rule' };
    }

    if (replay.kind === 'action' && replay.action) {
      return this._executeSingleAction(replay.action, replay.fallbackTargetKey, {
        silent: true,
        forceRestartAnimations: true
      });
    }

    return { ok: false, reason: 'Unsupported replay entry' };
  }

  clearDebugLog() {
    this.debugLog = [];
  }

  /**
   * Evaluates an array of conditions with AND logic against `runtimeVariables`.
   */
  evaluateConditions(conditions) {
    if (!Array.isArray(conditions) || conditions.length === 0) return true;

    for (let i = 0; i < conditions.length; i++) {
      const c = conditions[i];
      if (!c || !c.variableName) continue;
      const current = this.runtimeVariables.get(c.variableName);
      const target = this._coerceValueLike(c.value, current);

      switch (c.operator) {
        case '==':
          if (current !== target) return false;
          break;
        case '!=':
          if (current === target) return false;
          break;
        case '>':
          if (!(Number(current) > Number(target))) return false;
          break;
        case '<':
          if (!(Number(current) < Number(target))) return false;
          break;
        default:
          if (current !== target) return false;
      }
    }
    return true;
  }

  _executeActionChain(
    rule,
    startIndex,
    chainDepth,
    { silent = false, forceRestartAnimations = false, execState = null } = {}
  ) {
    if (!this.isPlaying) return;
    if (chainDepth > MAX_CHAIN_DEPTH) {
      if (!silent) {
        this._log('warn', 'Loop guard halted action chain', `maxChainDepth (${MAX_CHAIN_DEPTH}) reached`);
      }
      return;
    }

    const state = execState || {
      scheduledActionIds: new Set(),
      completedActionIds: new Set(),
      waiters: new Map(),
      lastActionId: ''
    };

    const markActionDone = (actionId) => {
      if (!actionId || state.completedActionIds.has(actionId)) return;
      state.completedActionIds.add(actionId);
      const callbacks = state.waiters.get(actionId);
      if (callbacks && callbacks.length > 0) {
        state.waiters.delete(actionId);
        for (let w = 0; w < callbacks.length; w++) {
          callbacks[w]();
        }
      }
    };

    const whenActionDone = (actionId, cb) => {
      if (!actionId || state.completedActionIds.has(actionId)) {
        cb();
        return;
      }
      let list = state.waiters.get(actionId);
      if (!list) {
        list = [];
        state.waiters.set(actionId, list);
      }
      list.push(cb);
    };

    const actions = rule.actions || [];
    for (let i = startIndex; i < actions.length; i++) {
      if (!this.isPlaying) return;
      const action = actions[i];
      if (!action) continue;
      const actionId = action.id || `__idx_${i}`;

      if (action.type === 'Delay') {
        const delayMs = Math.max(0, (Number(action.seconds) || 0) * 1000);
        state.scheduledActionIds.add(actionId);
        state.lastActionId = actionId;
        if (!silent) {
          this._log('action', `Delay(${(delayMs / 1000).toFixed(2)}s)`, 'Pausing action chain');
        }
        const timerId = setTimeout(() => {
          this.pendingTimers.delete(timerId);
          if (!this.isPlaying) return;
          markActionDone(actionId);
          this._executeActionChain(rule, i + 1, chainDepth, {
            silent,
            forceRestartAnimations,
            execState: state
          });
        }, delayMs);
        this.pendingTimers.add(timerId);
        return;
      }

      const prevActionId = state.lastActionId;
      state.scheduledActionIds.add(actionId);
      state.lastActionId = actionId;

      const delayMode = action.delayMode || 'immediate';
      const delayMs = Math.max(0, Number(action.delayMs) || 0);

      const runNow = () => {
        if (!this.isPlaying) return;
        let doneCalled = false;
        const handleDone = () => {
          if (doneCalled) return;
          doneCalled = true;
          markActionDone(actionId);
        };
        const res = this._executeSingleAction(action, rule.targetObjectUUID, {
          silent,
          forceRestartAnimations,
          onComplete: handleDone
        });
        if (!res?.asyncPending) {
          handleDone();
        }
      };

      const scheduleAfterOptionalMs = () => {
        if (!this.isPlaying) return;
        if (delayMs > 0) {
          const timerId = setTimeout(() => {
            this.pendingTimers.delete(timerId);
            if (!this.isPlaying) return;
            runNow();
          }, delayMs);
          this.pendingTimers.add(timerId);
        } else {
          runNow();
        }
      };

      if (delayMode === 'delay') {
        scheduleAfterOptionalMs();
      } else if (delayMode === 'afterAction') {
        const targetWaitId = action.waitForActionId || prevActionId;
        if (targetWaitId && state.scheduledActionIds.has(targetWaitId) && targetWaitId !== actionId) {
          whenActionDone(targetWaitId, scheduleAfterOptionalMs);
        } else {
          scheduleAfterOptionalMs();
        }
      } else if (delayMode === 'afterAnimation') {
        this._registerAnimationWaiter({
          targetKey: action.waitForAnimationTarget || '',
          clipName: action.waitForAnimationClip || '',
          onReady: scheduleAfterOptionalMs
        });
      } else {
        runNow();
      }
    }
  }

  _registerAnimationWaiter({ targetKey = '', clipName = '', onReady }) {
    if (typeof onReady !== 'function') return;
    this._pendingAnimationWaiters.push({
      targetKey: String(targetKey || ''),
      clipName: String(clipName || '').trim().toLowerCase(),
      onReady
    });
  }

  _executeSingleAction(
    action,
    fallbackTargetKey,
    { silent = false, forceRestartAnimations = false, onComplete = null } = {}
  ) {
    const targetKey = action.targetUUID || fallbackTargetKey;
    const isGroup = isGroupTargetKey(targetKey);
    const makeActionReplay = () => ({
      kind: 'action',
      action: cloneReplayData(action),
      fallbackTargetKey
    });

    switch (action.type) {
      case 'TransitionState': {
        if (isGroup) {
          const members = this.resolveGroupMembers(targetKey) || [];
          if (members.length === 0) {
            if (!silent) this._log('warn', `Missing/Empty Group (${this._label(targetKey)})`, 'Skipped TransitionState');
            return { ok: false, reason: 'Missing or empty group' };
          }
          this.sandbox.ensureGroupSnapshot(targetKey, members);
          const props = this._resolveGroupStateProperties(targetKey, action.stateId, members);
          if (!props) {
            if (!silent) this._log('warn', `Missing Group State (${action.stateId})`, `On ${this._label(targetKey)}`);
            return { ok: false, reason: 'Missing group state' };
          }
          this.activeObjectStates.set(targetKey, action.stateId);
          if (!silent) {
            this._log(
              'action',
              `TransitionState(${this._label(targetKey)}, "${this._getStateName(action.stateId)}")`,
              `${members.length} members • ${action.duration}s${action.stagger > 0 ? ` • stagger ${action.stagger}s` : ''}`,
              makeActionReplay()
            );
          }
          this.transitionManager.transitionGroupToState(targetKey, members, props, {
            duration: action.duration,
            easing: action.easing,
            stagger: action.stagger || 0,
            onComplete
          });
          return { ok: true, asyncPending: typeof onComplete === 'function' };
        }

        const obj = this.resolveObject(targetKey);
        if (!obj) {
          if (!silent) this._log('warn', `Missing Target (${targetKey})`, 'Skipped TransitionState');
          return { ok: false, reason: 'Missing target' };
        }
        this.sandbox.ensureSnapshot(targetKey, obj);
        const props = this._resolveStateProperties(targetKey, action.stateId);
        if (!props) {
          if (!silent) this._log('warn', `Missing State (${action.stateId})`, `On ${this._label(targetKey)}`);
          return { ok: false, reason: 'Missing state' };
        }
        this.activeObjectStates.set(targetKey, action.stateId);
        if (!silent) {
          this._log(
            'action',
            `TransitionState(${this._label(targetKey)}, "${this._getStateName(action.stateId)}")`,
            `${action.duration}s • ${action.easing}`,
            makeActionReplay()
          );
        }
        this.transitionManager.transitionObjectToState(targetKey, obj, props, {
          duration: action.duration,
          easing: action.easing,
          onComplete
        });
        return { ok: true, asyncPending: typeof onComplete === 'function' };
      }

      case 'ToggleState': {
        const currentStateId = this.activeObjectStates.get(targetKey) || DEFAULT_STATE_ID;
        const stateA = action.stateAId || DEFAULT_STATE_ID;
        const stateB = action.stateBId || DEFAULT_STATE_ID;
        const nextStateId = currentStateId === stateB ? stateA : stateB;

        if (isGroup) {
          const members = this.resolveGroupMembers(targetKey) || [];
          if (members.length === 0) {
            if (!silent) this._log('warn', `Missing/Empty Group (${this._label(targetKey)})`, 'Skipped ToggleState');
            return { ok: false, reason: 'Missing or empty group' };
          }
          this.sandbox.ensureGroupSnapshot(targetKey, members);
          const props = this._resolveGroupStateProperties(targetKey, nextStateId, members);
          if (!props) {
            if (!silent) this._log('warn', `Missing Group State (${nextStateId})`, `On ${this._label(targetKey)}`);
            return { ok: false, reason: 'Missing group state' };
          }
          this.activeObjectStates.set(targetKey, nextStateId);
          if (!silent) {
            this._log(
              'action',
              `ToggleState(${this._label(targetKey)} → "${this._getStateName(nextStateId)}")`,
              `${members.length} members • ${action.duration}s${action.stagger > 0 ? ` • stagger ${action.stagger}s` : ''}`,
              makeActionReplay()
            );
          }
          this.transitionManager.transitionGroupToState(targetKey, members, props, {
            duration: action.duration,
            easing: action.easing,
            stagger: action.stagger || 0,
            onComplete
          });
          return { ok: true, asyncPending: typeof onComplete === 'function' };
        }

        const obj = this.resolveObject(targetKey);
        if (!obj) {
          if (!silent) this._log('warn', `Missing Target (${targetKey})`, 'Skipped ToggleState');
          return { ok: false, reason: 'Missing target' };
        }
        this.sandbox.ensureSnapshot(targetKey, obj);
        const props = this._resolveStateProperties(targetKey, nextStateId);
        if (!props) {
          if (!silent) this._log('warn', `Missing State (${nextStateId})`, `On ${this._label(targetKey)}`);
          return { ok: false, reason: 'Missing state' };
        }
        this.activeObjectStates.set(targetKey, nextStateId);
        if (!silent) {
          this._log(
            'action',
            `ToggleState(${this._label(targetKey)} → "${this._getStateName(nextStateId)}")`,
            `${action.duration}s • ${action.easing}`,
            makeActionReplay()
          );
        }
        this.transitionManager.transitionObjectToState(targetKey, obj, props, {
          duration: action.duration,
          easing: action.easing,
          onComplete
        });
        return { ok: true, asyncPending: typeof onComplete === 'function' };
      }

      case 'PlayAnimation': {
        const isMasterTimeline = action.scope === 'timeline';
        if (!isMasterTimeline) {
          if (isGroup) {
            const members = this.resolveGroupMembers(targetKey) || [];
            if (members.length > 0) {
              this.sandbox.ensureGroupSnapshot(targetKey, members);
            }
          } else {
            const obj = this.resolveObject(targetKey);
            if (!obj && targetKey !== SCENE_TARGET_ID) {
              if (!silent) this._log('warn', `Missing Target (${targetKey})`, 'Skipped PlayAnimation');
              return { ok: false, reason: 'Missing target' };
            }
            if (obj) this.sandbox.ensureSnapshot(targetKey, obj);
          }
        }

        const res = this.animationBridge.playAnimation({
          scope: action.scope || 'clip',
          targetUUID: targetKey,
          clipId: action.clipId || '',
          clipName: action.clipName || '',
          mode: action.mode || 'play',
          loop: action.loop || 'repeat',
          speed: action.speed ?? 1,
          reverse: Boolean(action.reverse),
          startTime: action.startTime ?? 0,
          endTime: action.endTime ?? null,
          crossfadeDuration: action.crossfadeDuration ?? 0.3,
          forceRestart: Boolean(forceRestartAnimations),
          onComplete
        });
        if (res.ok) {
          if (!silent) {
            this._log(
              'action',
              isMasterTimeline
                ? `Timeline(${res.clipName})`
                : `PlayAnimation(${this._label(targetKey)}, "${res.clipName}")`,
              `${action.mode || 'play'} • ${action.loop || 'repeat'}${action.speed && action.speed !== 1 ? ` • ${action.speed}x` : ''}`,
              makeActionReplay()
            );
          }
          return { ok: true, asyncPending: Boolean(res.asyncPending) };
        }
        if (!silent) {
          this._log(
            'warn',
            `PlayAnimation failed on ${isMasterTimeline ? 'Master Timeline' : this._label(targetKey)}`,
            res.reason
          );
        }
        return { ok: false, reason: res.reason };
      }

      case 'SwapMaterial': {
        const applyMaterialToObject = (obj) => {
          const replacementMat = action.materialUUID ? this.getMaterialByUUID(action.materialUUID) : null;
          if (replacementMat) {
            const applySwap = (node) => {
              if (node.isMesh && !node.userData?.isHelper && !node.userData?.isBoneVisualizer) {
                node.material = replacementMat;
              }
            };
            if (obj.isMesh) applySwap(obj);
            if (typeof obj.traverse === 'function') obj.traverse(applySwap);
            return replacementMat.name || action.materialUUID;
          }
          const mats = collectTargetMaterials(obj);
          for (let i = 0; i < mats.length; i++) {
            const mat = mats[i].material;
            if (action.color && mat.color) mat.color.set(action.color);
            if (action.emissive && mat.emissive) mat.emissive.set(action.emissive);
            if (action.roughness !== null && action.roughness !== undefined && 'roughness' in mat) {
              mat.roughness = Number(action.roughness);
            }
            if (action.metalness !== null && action.metalness !== undefined && 'metalness' in mat) {
              mat.metalness = Number(action.metalness);
            }
          }
          return action.color || 'Updated material';
        };

        if (isGroup) {
          const members = this.resolveGroupMembers(targetKey) || [];
          if (members.length === 0) {
            if (!silent) this._log('warn', `Missing/Empty Group (${this._label(targetKey)})`, 'Skipped SwapMaterial');
            return { ok: false, reason: 'Missing or empty group' };
          }
          this.sandbox.ensureGroupSnapshot(targetKey, members);
          let detail = '';
          for (let i = 0; i < members.length; i++) {
            detail = applyMaterialToObject(members[i].object);
          }
          if (!silent) {
            this._log(
              'action',
              `SwapMaterial(${this._label(targetKey)})`,
              `${members.length} members • ${detail}`,
              makeActionReplay()
            );
          }
          return { ok: true };
        }

        const obj = this.resolveObject(targetKey);
        if (!obj) {
          if (!silent) this._log('warn', `Missing Target (${targetKey})`, 'Skipped SwapMaterial');
          return { ok: false, reason: 'Missing target' };
        }
        this.sandbox.ensureSnapshot(targetKey, obj);
        const detail = applyMaterialToObject(obj);
        if (!silent) {
          this._log('action', `SwapMaterial(${this._label(targetKey)})`, detail, makeActionReplay());
        }
        return { ok: true };
      }

      case 'SetVisibility': {
        const mode = action.mode || 'toggle';
        if (isGroup) {
          const members = this.resolveGroupMembers(targetKey) || [];
          if (members.length === 0) {
            if (!silent) this._log('warn', `Missing/Empty Group (${this._label(targetKey)})`, 'Skipped SetVisibility');
            return { ok: false, reason: 'Missing or empty group' };
          }
          this.sandbox.ensureGroupSnapshot(targetKey, members);
          const anyVisible = members.some((m) => m.object?.visible !== false);
          const nextVis = mode === 'show' ? true : mode === 'hide' ? false : !anyVisible;
          for (let i = 0; i < members.length; i++) {
            if (members[i].object) members[i].object.visible = nextVis;
          }
          if (!silent) {
            this._log(
              'action',
              `SetVisibility(${this._label(targetKey)})`,
              `${members.length} members → ${nextVis ? 'Visible' : 'Hidden'}`,
              makeActionReplay()
            );
          }
          return { ok: true };
        }

        const obj = this.resolveObject(targetKey);
        if (!obj) {
          if (!silent) this._log('warn', `Missing Target (${targetKey})`, 'Skipped SetVisibility');
          return { ok: false, reason: 'Missing target' };
        }
        this.sandbox.ensureSnapshot(targetKey, obj);
        if (mode === 'show') obj.visible = true;
        else if (mode === 'hide') obj.visible = false;
        else obj.visible = !obj.visible;
        if (!silent) {
          this._log(
            'action',
            `SetVisibility(${this._label(targetKey)})`,
            obj.visible ? 'Visible' : 'Hidden',
            makeActionReplay()
          );
        }
        return { ok: true };
      }

      case 'FocusCamera': {
        const camera = this.getCamera();
        const controls = this.getControls();
        if (!camera) return { ok: false, reason: 'Camera unavailable' };

        let targetPos = action.targetPosition;
        let targetLookAt = action.targetLookAt;

        if (action.cameraBookmarkId) {
          const bm = this.graph.cameraBookmarks.find((b) => b.id === action.cameraBookmarkId);
          if (bm) {
            targetPos = bm.position;
            targetLookAt = bm.lookAt;
          }
        } else if (action.targetUUID && (!targetPos || !targetLookAt)) {
          if (isGroupTargetKey(action.targetUUID)) {
            const members = this.resolveGroupMembers(action.targetUUID) || [];
            this._focusBox.makeEmpty();
            for (let i = 0; i < members.length; i++) {
              const mObj = members[i].object;
              if (mObj) {
                mObj.updateMatrixWorld?.(true);
                this._focusBox.expandByObject(mObj);
              }
            }
            if (!this._focusBox.isEmpty()) {
              this._focusBox.getCenter(this._focusCenter);
              this._focusBox.getSize(this._focusSize);
              const radius = Math.max(0.6, this._focusSize.length() * 0.6);
              targetLookAt = [this._focusCenter.x, this._focusCenter.y, this._focusCenter.z];
              targetPos = [
                this._focusCenter.x,
                this._focusCenter.y + radius * 0.45,
                this._focusCenter.z + radius * 1.9
              ];
            }
          } else {
            const focusObj = this.resolveObject(action.targetUUID);
            if (focusObj && typeof focusObj.getWorldPosition === 'function') {
              focusObj.getWorldPosition(this._objWorldPos);
              targetLookAt = [this._objWorldPos.x, this._objWorldPos.y, this._objWorldPos.z];
              targetPos = [this._objWorldPos.x, this._objWorldPos.y + 0.8, this._objWorldPos.z + 2.4];
            }
          }
        }

        if (targetPos || targetLookAt) {
          if (!silent) {
            this._log('action', 'FocusCamera', `${action.duration ?? 0.8}s`, makeActionReplay());
          }
          this.transitionManager.transitionCamera(camera, controls, {
            targetPosition: targetPos,
            targetLookAt,
            duration: action.duration ?? 0.8,
            easing: action.easing || 'easeInOutCubic',
            onComplete
          });
          return { ok: true, asyncPending: typeof onComplete === 'function' };
        }
        return { ok: false, reason: 'No camera target' };
      }

      case 'SetVariable': {
        if (!action.variableName) return { ok: false, reason: 'Missing variable name' };
        const prev = this.runtimeVariables.get(action.variableName);
        let next = prev;
        if (action.operation === 'toggle') {
          next = !prev;
        } else if (action.operation === 'increment') {
          const delta = Number(action.value);
          next = (Number(prev) || 0) + (Number.isFinite(delta) ? delta : 1);
        } else {
          next = this._coerceValueLike(action.value, prev);
        }
        this.runtimeVariables.set(action.variableName, next);
        this._emitVariablesSnapshot();
        if (!silent) {
          this._log(
            'action',
            `SetVariable(${action.variableName} = ${String(next)})`,
            action.operation,
            makeActionReplay()
          );
        }
        return { ok: true };
      }

      case 'PlayAudioCue': {
        const audioEngine = this.getAudioEngine?.();
        const cueId = action.cueId || '';
        if (audioEngine && cueId) {
          if (typeof audioEngine.playCue === 'function') {
            audioEngine.playCue(cueId, { targetObjectKey: targetKey !== SCENE_TARGET_ID ? targetKey : null });
          } else if (typeof audioEngine.triggerCue === 'function') {
            audioEngine.triggerCue(cueId);
          }
          if (!silent) {
            this._log(
              'action',
              `PlayAudioCue(${cueId})`,
              targetKey !== SCENE_TARGET_ID ? this._label(targetKey) : 'Scene',
              makeActionReplay()
            );
          }
          return { ok: true };
        }
        return { ok: false, reason: 'Audio engine or cue unavailable' };
      }

      case 'StopAudioCue': {
        const audioEngine = this.getAudioEngine?.();
        if (audioEngine) {
          if (typeof audioEngine.stopCue === 'function') {
            audioEngine.stopCue(action.cueId || '');
          } else if (typeof audioEngine.stop === 'function') {
            audioEngine.stop();
          }
          if (!silent) {
            this._log('action', `StopAudioCue(${action.cueId || 'all'})`, '', makeActionReplay());
          }
          return { ok: true };
        }
        return { ok: false, reason: 'Audio engine unavailable' };
      }

      case 'CrossfadeAudioTrack': {
        const audioEngine = this.getAudioEngine?.();
        if (audioEngine && action.trackId) {
          if (typeof audioEngine.crossfadeTrack === 'function') {
            audioEngine.crossfadeTrack(action.trackId, action.targetVolume ?? 0.8);
          } else if (typeof audioEngine.updateTrack === 'function') {
            audioEngine.updateTrack(action.trackId, { volume: action.targetVolume ?? 0.8 });
          }
          if (!silent) {
            this._log(
              'action',
              `CrossfadeAudioTrack(${action.trackId})`,
              `vol=${action.targetVolume ?? 0.8}`,
              makeActionReplay()
            );
          }
          return { ok: true };
        }
        return { ok: false, reason: 'Audio engine or track unavailable' };
      }

      case 'SetAudioEnergy': {
        const audioEngine = this.getAudioEngine?.();
        if (audioEngine && typeof audioEngine.setAudioEnergy === 'function') {
          audioEngine.setAudioEnergy(action.level ?? 1.0);
          if (!silent) {
            this._log('action', `SetAudioEnergy(${action.level ?? 1.0})`, '', makeActionReplay());
          }
          return { ok: true };
        }
        return { ok: false, reason: 'Audio energy control unavailable' };
      }

      case 'MuteAudioBus': {
        const audioEngine = this.getAudioEngine?.();
        if (audioEngine && typeof audioEngine.setMuted === 'function') {
          audioEngine.setMuted(Boolean(action.muted));
          if (!silent) {
            this._log(
              'action',
              `MuteAudioBus(${action.muted ? 'Muted' : 'Unmuted'})`,
              '',
              makeActionReplay()
            );
          }
          return { ok: true };
        }
        return { ok: false, reason: 'Audio mute control unavailable' };
      }

      default:
        return { ok: false, reason: `Unsupported action type: ${action.type}` };
    }
  }

  _resolveStateProperties(targetKey, stateId) {
    if (stateId === DEFAULT_STATE_ID) {
      return this.sandbox.getDefaultProperties(targetKey);
    }
    const state = this.graph.states.find(
      (s) => s.id === stateId && (!s.targetObjectUUID || s.targetObjectUUID === targetKey)
    );
    return state?.properties || null;
  }

  _resolveGroupStateProperties(groupKey, stateId, members = []) {
    if (stateId === DEFAULT_STATE_ID) {
      return this.sandbox.getDefaultGroupProperties(groupKey, members);
    }
    const state = this.graph.states.find(
      (s) => s.id === stateId && (!s.targetObjectUUID || s.targetObjectUUID === groupKey)
    );
    return state?.properties || null;
  }

  _getStateName(stateId) {
    if (stateId === DEFAULT_STATE_ID) return 'Default';
    return this.graph.states.find((s) => s.id === stateId)?.name || stateId;
  }

  _handleAnimationFinished(targetKey, clipName) {
    if (!this.isPlaying) return;
    if (this._pendingAnimationWaiters.length > 0) {
      const normalizedClip = String(clipName || '').trim().toLowerCase();
      const matched = [];
      const remaining = [];
      for (let i = 0; i < this._pendingAnimationWaiters.length; i++) {
        const w = this._pendingAnimationWaiters[i];
        const targetMatches = !w.targetKey || w.targetKey === targetKey;
        const clipMatches = !w.clipName || w.clipName === normalizedClip;
        if (targetMatches && clipMatches) {
          matched.push(w);
        } else {
          remaining.push(w);
        }
      }
      this._pendingAnimationWaiters = remaining;
      for (let i = 0; i < matched.length; i++) {
        matched[i].onReady();
      }
    }
    this.dispatchTrigger('onAnimationFinish', targetKey, { clipName }, 0);
  }

  /**
   * Rebuilds the minimal array of Object3Ds that have pointer triggers (expanding Scene Groups
   * into their member Object3Ds while keeping a Set of associated target keys per Object3D).
   */
  _rebuildPointerTargetCache() {
    this._pointerTargets = [];
    this._objectToTargetKeys = new WeakMap();
    this._clickableKeys.clear();

    const addedObjects = new Set();
    const bindObjectToKey = (obj, key) => {
      if (!obj || !key) return;
      if (!addedObjects.has(obj)) {
        addedObjects.add(obj);
        this._pointerTargets.push(obj);
      }
      let keySet = this._objectToTargetKeys.get(obj);
      if (!keySet) {
        keySet = new Set();
        this._objectToTargetKeys.set(obj, keySet);
      }
      keySet.add(key);
    };

    for (let i = 0; i < this.graph.rules.length; i++) {
      const rule = this.graph.rules[i];
      if (!rule.enabled) continue;
      if (!POINTER_TRIGGER_TYPE_SET.has(rule.trigger?.type)) continue;
      const key = rule.targetObjectUUID;
      if (!key || key === SCENE_TARGET_ID) continue;

      this._clickableKeys.add(key);

      if (isGroupTargetKey(key)) {
        const members = this.resolveGroupMembers(key) || [];
        for (let m = 0; m < members.length; m++) {
          bindObjectToKey(members[m].object, key);
        }
      } else {
        const obj = this.resolveObject(key);
        if (obj) bindObjectToKey(obj, key);
      }
    }
  }

  /**
   * Raycasts against interactive targets and returns ALL interactive keys (object + any owning group)
   * matching the nearest visible hit object.
   */
  _raycastPointer(clientX, clientY) {
    if (this._pointerTargets.length === 0) return null;
    const canvas = this.getCanvas();
    const camera = this.getCamera();
    if (!canvas || !camera) return null;

    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    this._pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this._pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this._raycaster.setFromCamera(this._pointerNdc, camera);
    const hits = this._raycaster.intersectObjects(this._pointerTargets, true);
    if (!hits || hits.length === 0) return null;

    for (let i = 0; i < hits.length; i++) {
      let cur = hits[i].object;
      if (!cur.visible) continue;
      const matchedKeys = [];
      const seen = new Set();
      while (cur) {
        const keySet = this._objectToTargetKeys.get(cur);
        if (keySet && keySet.size > 0) {
          keySet.forEach((k) => {
            if (!seen.has(k)) {
              seen.add(k);
              matchedKeys.push(k);
            }
          });
        }
        cur = cur.parent;
      }
      if (matchedKeys.length > 0) {
        return { targetKeys: matchedKeys, hit: hits[i] };
      }
    }
    return null;
  }

  _onPointerDown(e) {
    if (!this.isPlaying || e.button !== 0) return;
    this._isPointerDown = true;
    this._pointerDownX = e.clientX;
    this._pointerDownY = e.clientY;
  }

  _onPointerUp(e) {
    if (!this.isPlaying || !this._isPointerDown) return;
    this._isPointerDown = false;

    const threshold = e.pointerType === 'touch' ? TOUCH_TAP_THRESHOLD_PX : CLICK_DRAG_THRESHOLD_PX;
    const dist = Math.hypot(e.clientX - this._pointerDownX, e.clientY - this._pointerDownY);
    if (dist > threshold) return;

    const hit = this._raycastPointer(e.clientX, e.clientY);
    if (hit) {
      for (let i = 0; i < hit.targetKeys.length; i++) {
        this.dispatchTrigger('onClick', hit.targetKeys[i]);
      }
    }
  }

  _onDoubleClick(e) {
    if (!this.isPlaying) return;
    const hit = this._raycastPointer(e.clientX, e.clientY);
    if (hit) {
      for (let i = 0; i < hit.targetKeys.length; i++) {
        this.dispatchTrigger('onDoubleClick', hit.targetKeys[i]);
      }
    }
  }

  _onPointerMove(e) {
    if (!this.isPlaying) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - this._lastHoverTimeMs < HOVER_THROTTLE_MS) return;
    this._lastHoverTimeMs = now;

    const hit = this._raycastPointer(e.clientX, e.clientY);
    const nextKeys = new Set(hit ? hit.targetKeys : []);

    const canvas = this.getCanvas();
    if (canvas) {
      let showPointer = false;
      nextKeys.forEach((k) => {
        if (this._clickableKeys.has(k)) showPointer = true;
      });
      canvas.style.cursor = showPointer ? 'pointer' : '';
    }

    // Emit onHoverExit only for keys that are no longer hovered (keeps group hover smooth across siblings!)
    this._lastHoveredKeys.forEach((prevKey) => {
      if (!nextKeys.has(prevKey)) {
        this.dispatchTrigger('onHoverExit', prevKey);
      }
    });

    // Emit onHoverEnter only for newly hovered keys
    nextKeys.forEach((nextKey) => {
      if (!this._lastHoveredKeys.has(nextKey)) {
        this.dispatchTrigger('onHoverEnter', nextKey);
      }
    });

    this._lastHoveredKeys = nextKeys;
  }

  _onKeyDown(e) {
    if (!this.isPlaying) return;
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
    if (e.repeat) return;
    this.dispatchTrigger('onKeyDown', SCENE_TARGET_ID, { key: e.key, code: e.code });
  }

  /**
   * Checks squared camera-to-object (or camera-to-group-centroid) distances without Math.sqrt.
   */
  _updateProximityTriggers() {
    const camera = this.getCamera();
    if (!camera || typeof camera.getWorldPosition !== 'function') return;

    const rules = this.graph.rules;
    let camPosComputed = false;

    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i];
      if (!rule.enabled) continue;
      if (!PROXIMITY_TRIGGER_TYPE_SET.has(rule.trigger?.type)) continue;
      const key = rule.targetObjectUUID;
      if (!key || key === SCENE_TARGET_ID) continue;

      let hasPos = false;
      if (isGroupTargetKey(key)) {
        const members = this.resolveGroupMembers(key) || [];
        let count = 0;
        this._groupCentroid.set(0, 0, 0);
        for (let m = 0; m < members.length; m++) {
          const mObj = members[m].object;
          if (mObj && typeof mObj.getWorldPosition === 'function') {
            mObj.getWorldPosition(this._objWorldPos);
            this._groupCentroid.add(this._objWorldPos);
            count++;
          }
        }
        if (count > 0) {
          this._groupCentroid.divideScalar(count);
          this._objWorldPos.copy(this._groupCentroid);
          hasPos = true;
        }
      } else {
        const obj = this.resolveObject(key);
        if (obj && typeof obj.getWorldPosition === 'function') {
          obj.getWorldPosition(this._objWorldPos);
          hasPos = true;
        }
      }

      if (!hasPos) continue;

      if (!camPosComputed) {
        camera.getWorldPosition(this._camWorldPos);
        camPosComputed = true;
      }

      const radius = Math.max(0.05, Number(rule.trigger.params?.radius) || 3.5);
      const radiusSq = radius * radius;
      const distSq = this._camWorldPos.distanceToSquared(this._objWorldPos);
      const isInside = distSq <= radiusSq;

      const stateKey = `${rule.id}::${key}`;
      const wasInside = Boolean(this.proximityInside.get(stateKey));
      if (isInside !== wasInside) {
        this.proximityInside.set(stateKey, isInside);
        if (isInside && rule.trigger.type === 'onProximityEnter') {
          this.dispatchTrigger('onProximityEnter', key, { distanceSq: distSq });
        } else if (!isInside && rule.trigger.type === 'onProximityExit') {
          this.dispatchTrigger('onProximityExit', key, { distanceSq: distSq });
        }
      }
    }
  }

  _attachDomListeners() {
    const canvas = this.getCanvas();
    if (canvas) {
      this._previousCanvasCursor = canvas.style.cursor || '';
      canvas.addEventListener('pointerdown', this._boundOnPointerDown);
      canvas.addEventListener('pointerup', this._boundOnPointerUp);
      canvas.addEventListener('dblclick', this._boundOnDoubleClick);
      canvas.addEventListener('pointermove', this._boundOnPointerMove);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this._boundOnKeyDown);
    }
  }

  _detachDomListeners() {
    const canvas = this.getCanvas();
    if (canvas) {
      canvas.removeEventListener('pointerdown', this._boundOnPointerDown);
      canvas.removeEventListener('pointerup', this._boundOnPointerUp);
      canvas.removeEventListener('dblclick', this._boundOnDoubleClick);
      canvas.removeEventListener('pointermove', this._boundOnPointerMove);
      canvas.style.cursor = this._previousCanvasCursor;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this._boundOnKeyDown);
    }
  }

  _clearPendingTimers() {
    this.pendingTimers.forEach((id) => clearTimeout(id));
    this.pendingTimers.clear();
  }

  _coerceValueLike(rawValue, referenceValue) {
    if (typeof referenceValue === 'boolean') {
      if (typeof rawValue === 'boolean') return rawValue;
      return String(rawValue).toLowerCase() === 'true';
    }
    if (typeof referenceValue === 'number') {
      const n = Number(rawValue);
      return Number.isFinite(n) ? n : 0;
    }
    return rawValue;
  }

  _label(key) {
    if (key === SCENE_TARGET_ID) return 'Scene';
    return this.getObjectLabel(key) || key;
  }

  _emitVariablesSnapshot() {
    if (typeof this.onVariablesChange !== 'function') return;
    const obj = {};
    this.runtimeVariables.forEach((v, k) => {
      obj[k] = v;
    });
    this.onVariablesChange(obj);
  }

  _log(level, summary, detail = '', replay = null) {
    const now = new Date();
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    const ds = Math.floor(now.getMilliseconds() / 100);
    const entry = {
      id: ++this._logCounter,
      timestamp: now.getTime(),
      timeLabel: `${mm}:${ss}.${ds}`,
      level,
      summary,
      detail,
      playable: Boolean(replay),
      replay: replay || null
    };
    this.debugLog.push(entry);
    if (this.debugLog.length > MAX_DEBUG_LOG_ENTRIES) {
      this.debugLog.shift();
    }
    if (typeof this.onDebugLog === 'function') {
      this.onDebugLog(entry, this.debugLog);
    }
  }
}

function cloneReplayData(data) {
  if (!data || typeof data !== 'object') return null;
  try {
    return JSON.parse(JSON.stringify(data));
  } catch {
    return data;
  }
}

function normalizeKeyName(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return '';
  if (s === ' ' || s === 'spacebar' || s === 'space') return 'space';
  if (s.startsWith('key') && s.length === 4) return s.slice(3);
  if (s.startsWith('digit') && s.length === 6) return s.slice(5);
  return s;
}
