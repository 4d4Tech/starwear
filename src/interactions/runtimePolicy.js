/**
 * Interaction & Timeline Governance Policy
 *
 * Single source of truth shared across ar-test, ProductViewer, ARExperience, and
 * A-Frame's `ar-animation-system` so timeline animations and interactive triggers
 * behave identically everywhere:
 *
 * 1. Any target (object, group, or rig) whose timeline clips are governed by an enabled
 *    `PlayAnimation` trigger is marked `__interactionControlled = true` on `AnimationManager`
 *    so the master timeline never auto-plays or overwrites it — only its triggers play it.
 * 2. If any enabled rule controls the Master Timeline (`scope: 'timeline'`), the master
 *    timeline stays paused until triggered (e.g. On Click, On Key, or On Scene Start).
 * 3. Non-trigger-gated timeline targets continue to play on the master timeline when
 *    `autoPlayAllowed` is true (matching ar-test), while trigger-gated targets wait for
 *    their triggers and run on their own independent clip clocks via AnimationBridge.
 * 4. Legacy fallback auto-rotation (`rotationSpeed` / `autoRotate`) is suppressed on any
 *    object governed by a timeline animation or interaction rule/state.
 */

import { SCENE_TARGET_ID, isGroupTargetKey, sanitizeInteractionGraph } from './schema.js';

/**
 * Analyzes a declarative InteractionGraph and returns its timeline governance policy.
 */
export function analyzeInteractionTimelinePolicy(rawGraph) {
  const graph = sanitizeInteractionGraph(rawGraph);
  const enabledRules = graph.rules.filter((r) => r && r.enabled !== false);

  let hasTimelineControlTrigger = false;
  let hasOnSceneStartTrigger = false;
  const triggerControlledTargets = new Set();
  const interactiveTargetKeys = new Set();

  for (let i = 0; i < graph.states.length; i++) {
    const st = graph.states[i];
    if (st?.targetObjectUUID && st.targetObjectUUID !== SCENE_TARGET_ID) {
      interactiveTargetKeys.add(st.targetObjectUUID);
    }
  }

  for (let i = 0; i < enabledRules.length; i++) {
    const rule = enabledRules[i];
    if (rule.trigger?.type === 'onSceneStart') {
      hasOnSceneStartTrigger = true;
    }
    if (rule.targetObjectUUID && rule.targetObjectUUID !== SCENE_TARGET_ID) {
      interactiveTargetKeys.add(rule.targetObjectUUID);
    }
    const actions = Array.isArray(rule.actions) ? rule.actions : [];
    for (let j = 0; j < actions.length; j++) {
      const act = actions[j];
      if (!act) continue;
      if (act.targetUUID && act.targetUUID !== SCENE_TARGET_ID) {
        interactiveTargetKeys.add(act.targetUUID);
      }
      if (act.type === 'PlayAnimation') {
        if (act.scope === 'timeline') {
          hasTimelineControlTrigger = true;
        } else {
          const tKey = act.targetUUID || rule.targetObjectUUID;
          if (tKey && tKey !== SCENE_TARGET_ID) {
            triggerControlledTargets.add(tKey);
          }
        }
      }
    }
  }

  return {
    graph,
    hasEnabledRules: enabledRules.length > 0,
    hasStates: graph.states.length > 0,
    hasInteractions: enabledRules.length > 0 || graph.states.length > 0,
    hasTimelineControlTrigger,
    hasOnSceneStartTrigger,
    triggerControlledTargets,
    interactiveTargetKeys,
    shouldAutoPlayMasterTimeline: !hasTimelineControlTrigger
  };
}

/**
 * Marks trigger-governed targets on `AnimationManager` (`entry.__interactionControlled = true`)
 * so the master timeline does not auto-play or overwrite them, and returns whether any
 * ungated (ambient) timeline animations remain that should auto-play on the master clock.
 */
export function applyInteractionGovernanceToAnimationManager(animMgr, rawGraph, {
  resolveGroupMembers = null,
  autoPlayAllowed = true,
  userPaused = false
} = {}) {
  const policy = analyzeInteractionTimelinePolicy(rawGraph);
  if (!animMgr || !animMgr.targets) {
    return { policy, hasUngatedAnimations: false, startedMasterTimeline: false };
  }

  // Expand any trigger-controlled Scene Groups so member targets are also protected from competing master autoplay
  const gatedKeys = new Set(policy.triggerControlledTargets);
  policy.triggerControlledTargets.forEach((key) => {
    if (isGroupTargetKey(key) && typeof resolveGroupMembers === 'function') {
      const members = resolveGroupMembers(key) || [];
      members.forEach((m) => {
        if (m?.key) gatedKeys.add(m.key);
      });
    }
  });

  let hasUngatedAnimations = false;

  animMgr.targets.forEach((entry, key) => {
    const isGated = gatedKeys.has(key) || policy.hasTimelineControlTrigger;
    entry.__interactionControlled = isGated;

    if (!isGated) {
      const hasPlayableClip = Array.isArray(entry.clips) &&
        entry.clips.some((c) => c.enabled && c._runtimeClip?.tracks?.length > 0);
      if (hasPlayableClip) {
        hasUngatedAnimations = true;
      }
    }
  });

  // Always reset to frame 0 pose first so trigger-gated objects start at their authored frame 0 / editor state
  if (policy.hasTimelineControlTrigger || gatedKeys.size > 0) {
    if (typeof animMgr.pause === 'function' && animMgr.isPlaying && !hasUngatedAnimations) {
      animMgr.pause();
    }
  }

  let startedMasterTimeline = false;
  if (
    autoPlayAllowed &&
    !userPaused &&
    policy.shouldAutoPlayMasterTimeline &&
    hasUngatedAnimations &&
    animMgr.autoPlayOnMarker !== false
  ) {
    if (!animMgr.isPlaying && typeof animMgr.play === 'function') {
      animMgr.play();
    }
    startedMasterTimeline = true;
  } else if (policy.hasTimelineControlTrigger || !hasUngatedAnimations) {
    if (animMgr.isPlaying && typeof animMgr.pause === 'function') {
      animMgr.pause();
    }
  }

  return { policy, hasUngatedAnimations, startedMasterTimeline };
}

/**
 * Clears `__interactionControlled` flags on all AnimationManager targets (called on stop/cleanup).
 */
export function clearInteractionGovernanceFromAnimationManager(animMgr) {
  if (!animMgr || !animMgr.targets) return;
  animMgr.targets.forEach((entry) => {
    entry.__interactionControlled = false;
  });
}

/**
 * Resolves an interaction target key against a Three.js scene & AnimationManager.
 * Shared helper usable by ProductViewer, ARExperience, and external embeds.
 */
export function resolveTargetObjectInScene(targetKey, { animMgr = null, sceneRoot = null, scopeEl = null } = {}) {
  if (!targetKey || targetKey === SCENE_TARGET_ID || isGroupTargetKey(targetKey)) return null;

  // 1. Direct AnimationManager target registry lookup (fastest & 100% consistent with ar-test)
  if (animMgr?.targets?.has(targetKey)) {
    const entry = animMgr.targets.get(targetKey);
    if (entry?.object) return entry.object;
  }

  // 2. Fallback traversal over scopeEl.object3D or sceneRoot
  const root = scopeEl?.object3D || sceneRoot;
  if (!root) return null;

  if (targetKey === 'model') {
    const modelEl = scopeEl?.querySelector?.('a-gltf-model, #ar-model, #preview-model, #ar-model-forced');
    const mesh = modelEl?.getObject3D?.('mesh');
    if (mesh) return mesh;
    let foundModel = null;
    root.traverse((n) => {
      if (!foundModel && (n.name === 'ar-model-root' || n.userData?.isPrimaryModel)) foundModel = n;
    });
    return foundModel;
  }

  const sepIdx = targetKey.indexOf(':');
  const type = sepIdx > 0 ? targetKey.slice(0, sepIdx) : '';
  const id = sepIdx > 0 ? targetKey.slice(sepIdx + 1) : targetKey;

  let found = null;
  root.traverse((node) => {
    if (found) return;
    if (type === 'geometry' && node.userData?.geometryId === id) found = node;
    else if (type === 'customModel' && node.userData?.modelId === id && (node.userData?.isCustomModel || node.isGroup)) found = node;
    else if (type === 'text3d' && node.userData?.textId === id) found = node;
    else if (type === 'light' && node.userData?.lightId === id) found = node.userData.lightRef || node;
    else if (type === 'scatterLayer' && (node.userData?.scatterLayerId === id || node.name === `ar_scatter_layer_${id}`)) found = node;
    else if (type === 'mesh' && node.isMesh && (node.name === id || node.uuid === id)) found = node;
    else if (!type && node.uuid === id) found = node;
  });
  return found;
}
