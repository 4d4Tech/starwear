/**
 * ar-test Interactive State & Trigger Builder — Declarative JSON Schema & Helpers
 *
 * Pure serializable data structures for ObjectStates (single objects & Scene Groups),
 * TriggerRules, SceneVariables, CameraBookmarks, and InteractionGraph export/import.
 */

export const INTERACTIONS_SCHEMA_VERSION = 1;
export const SCENE_TARGET_ID = 'SCENE';
export const DEFAULT_STATE_ID = '__default__';
export const GROUP_KEY_PREFIX = 'group:';

export function isGroupTargetKey(targetKey) {
  return typeof targetKey === 'string' && targetKey.startsWith(GROUP_KEY_PREFIX);
}

export function getGroupIdFromKey(targetKey) {
  return isGroupTargetKey(targetKey) ? targetKey.slice(GROUP_KEY_PREFIX.length) : null;
}

export const TRIGGER_TYPES = [
  { id: 'onClick', label: 'On Click', scope: 'object', icon: 'touch_app', pointer: true },
  { id: 'onDoubleClick', label: 'On Double Click', scope: 'object', icon: 'ads_click', pointer: true },
  { id: 'onHoverEnter', label: 'On Hover Enter', scope: 'object', icon: 'mouse', pointer: true },
  { id: 'onHoverExit', label: 'On Hover Exit', scope: 'object', icon: 'highlight_off', pointer: true },
  { id: 'onSceneStart', label: 'On Scene Start', scope: 'scene', icon: 'flag', pointer: false },
  { id: 'onKeyDown', label: 'On Key Press', scope: 'scene', icon: 'keyboard', pointer: false },
  { id: 'onProximityEnter', label: 'On Proximity Enter', scope: 'object', icon: 'radar', pointer: false },
  { id: 'onProximityExit', label: 'On Proximity Exit', scope: 'object', icon: 'track_changes', pointer: false },
  { id: 'onAnimationFinish', label: 'On Animation Finish', scope: 'object', icon: 'movie_filter', pointer: false }
];

export const POINTER_TRIGGER_TYPE_SET = new Set([
  'onClick',
  'onDoubleClick',
  'onHoverEnter',
  'onHoverExit'
]);

export const PROXIMITY_TRIGGER_TYPE_SET = new Set([
  'onProximityEnter',
  'onProximityExit'
]);

export const ACTION_TYPES = [
  { id: 'TransitionState', label: 'Transition to State', icon: 'transition_slide' },
  { id: 'ToggleState', label: 'Toggle Between States', icon: 'swap_horiz' },
  { id: 'PlayAnimation', label: 'Play / Crossfade Animation', icon: 'animation' },
  { id: 'SwapMaterial', label: 'Swap Material / Color', icon: 'palette' },
  { id: 'SetVisibility', label: 'Set Visibility', icon: 'visibility' },
  { id: 'FocusCamera', label: 'Move / Focus Camera', icon: 'videocam' },
  { id: 'SetVariable', label: 'Set Variable', icon: 'data_object' },
  { id: 'Delay', label: 'Delay / Wait', icon: 'hourglass_empty' },
  { id: 'PlayAudioCue', label: 'Play Spatial Audio Cue', icon: 'volume_up' },
  { id: 'StopAudioCue', label: 'Stop Audio Cue', icon: 'volume_off' },
  { id: 'CrossfadeAudioTrack', label: 'Crossfade Audio Track', icon: 'tune' },
  { id: 'SetAudioEnergy', label: 'Set Audio Energy Level', icon: 'graphic_eq' },
  { id: 'MuteAudioBus', label: 'Mute / Unmute Audio Bus', icon: 'music_off' }
];

export const ACTION_DELAY_MODES = [
  { id: 'immediate', label: 'Immediately' },
  { id: 'delay', label: 'After delay (ms)' },
  { id: 'afterAction', label: 'After action finishes' },
  { id: 'afterAnimation', label: 'After animation finishes' }
];

const VALID_ACTION_DELAY_MODES = new Set(ACTION_DELAY_MODES.map((m) => m.id));

function sanitizeActionTiming(overrides = {}) {
  const rawMode = overrides.delayMode;
  const rawDelayMs = Number(overrides.delayMs);
  const delayMs = Number.isFinite(rawDelayMs) ? Math.max(0, Math.round(rawDelayMs)) : 0;
  let delayMode = VALID_ACTION_DELAY_MODES.has(rawMode) ? rawMode : 'immediate';
  if (!rawMode && delayMs > 0) {
    delayMode = 'delay';
  }
  return {
    delayMode,
    delayMs,
    waitForActionId: String(overrides.waitForActionId ?? ''),
    waitForAnimationTarget: String(overrides.waitForAnimationTarget ?? ''),
    waitForAnimationClip: String(overrides.waitForAnimationClip ?? '')
  };
}

export const EASING_OPTIONS = [
  { id: 'linear', label: 'Linear' },
  { id: 'easeInOutQuad', label: 'Ease In/Out Quad' },
  { id: 'easeInOutCubic', label: 'Ease In/Out Cubic' },
  { id: 'easeOutBack', label: 'Ease Out Back (Overshoot)' }
];

export const VARIABLE_TYPES = [
  { id: 'boolean', label: 'Boolean' },
  { id: 'number', label: 'Number' },
  { id: 'string', label: 'String' }
];

export const CONDITION_OPERATORS = [
  { id: '==', label: 'equals (==)' },
  { id: '!=', label: 'not equals (!=)' },
  { id: '>', label: 'greater than (>)' },
  { id: '<', label: 'less than (<)' }
];

export function generateInteractionId(prefix = 'int') {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36).slice(-5);
  return `${prefix}_${ts}_${rand}`;
}

export function createEmptyInteractionGraph() {
  return {
    version: INTERACTIONS_SCHEMA_VERSION,
    states: [],
    rules: [],
    variables: [],
    cameraBookmarks: []
  };
}

export function createObjectState({
  id = generateInteractionId('state'),
  name = 'State 1',
  targetObjectUUID = '',
  properties = {}
} = {}) {
  return {
    id,
    name: String(name || 'Untitled State').trim(),
    targetObjectUUID: String(targetObjectUUID || ''),
    properties: sanitizeStateProperties(properties)
  };
}

export function sanitizeStateProperties(props = {}) {
  if (!props || typeof props !== 'object') return {};
  const clean = {};

  if (Array.isArray(props.position) && props.position.length === 3) {
    clean.position = props.position.map((v) => (Number.isFinite(Number(v)) ? Number(v) : 0));
  }
  if (Array.isArray(props.quaternion) && props.quaternion.length === 4) {
    clean.quaternion = props.quaternion.map((v, i) => (Number.isFinite(Number(v)) ? Number(v) : (i === 3 ? 1 : 0)));
  }
  if (Array.isArray(props.scale) && props.scale.length === 3) {
    clean.scale = props.scale.map((v) => (Number.isFinite(Number(v)) ? Number(v) : 1));
  }
  if (typeof props.visible === 'boolean') {
    clean.visible = props.visible;
  }
  if (props.material && typeof props.material === 'object') {
    const mat = {};
    if (typeof props.material.color === 'string' && props.material.color) mat.color = props.material.color;
    if (typeof props.material.emissive === 'string' && props.material.emissive) mat.emissive = props.material.emissive;
    if (Number.isFinite(Number(props.material.roughness))) mat.roughness = clamp01(Number(props.material.roughness));
    if (Number.isFinite(Number(props.material.metalness))) mat.metalness = clamp01(Number(props.material.metalness));
    if (Number.isFinite(Number(props.material.opacity))) mat.opacity = clamp01(Number(props.material.opacity));
    if (typeof props.material.materialUUID === 'string' && props.material.materialUUID) {
      mat.materialUUID = props.material.materialUUID;
    }
    if (Object.keys(mat).length > 0) {
      clean.material = mat;
    }
  }

  // Group States store per-member partial snapshots keyed by stable memberKey (e.g. `geometry:id`)
  if (props.memberStates && typeof props.memberStates === 'object' && !Array.isArray(props.memberStates)) {
    const cleanMembers = {};
    Object.entries(props.memberStates).forEach(([memberKey, memberProps]) => {
      if (!memberKey || !memberProps || typeof memberProps !== 'object') return;
      const sanitized = sanitizeStateProperties({ ...memberProps, memberStates: undefined });
      if (Object.keys(sanitized).length > 0) {
        cleanMembers[memberKey] = sanitized;
      }
    });
    if (Object.keys(cleanMembers).length > 0) {
      clean.memberStates = cleanMembers;
    }
  }

  return clean;
}

export function createAction(type = 'TransitionState', overrides = {}) {
  const id = overrides.id || generateInteractionId('act');
  const timing = sanitizeActionTiming(overrides);
  switch (type) {
    case 'TransitionState':
      return {
        id,
        type: 'TransitionState',
        targetUUID: overrides.targetUUID ?? '',
        stateId: overrides.stateId ?? DEFAULT_STATE_ID,
        duration: Number.isFinite(Number(overrides.duration)) ? Math.max(0, Number(overrides.duration)) : 0.5,
        easing: overrides.easing || 'easeInOutCubic',
        stagger: Number.isFinite(Number(overrides.stagger)) ? Math.max(0, Number(overrides.stagger)) : 0,
        ...timing
      };
    case 'ToggleState':
      return {
        id,
        type: 'ToggleState',
        targetUUID: overrides.targetUUID ?? '',
        stateAId: overrides.stateAId ?? DEFAULT_STATE_ID,
        stateBId: overrides.stateBId ?? '',
        duration: Number.isFinite(Number(overrides.duration)) ? Math.max(0, Number(overrides.duration)) : 0.5,
        easing: overrides.easing || 'easeInOutCubic',
        stagger: Number.isFinite(Number(overrides.stagger)) ? Math.max(0, Number(overrides.stagger)) : 0,
        ...timing
      };
    case 'PlayAnimation':
      return {
        id,
        type: 'PlayAnimation',
        scope: overrides.scope === 'timeline' ? 'timeline' : 'clip',
        targetUUID: overrides.targetUUID ?? '',
        clipId: overrides.clipId ?? '',
        clipName: overrides.clipName ?? '',
        mode: overrides.mode || 'play',
        loop: overrides.loop || 'repeat',
        speed: Number.isFinite(Number(overrides.speed)) ? Math.max(0.05, Number(overrides.speed)) : 1,
        reverse: Boolean(overrides.reverse),
        startTime: Number.isFinite(Number(overrides.startTime)) ? Math.max(0, Number(overrides.startTime)) : 0,
        endTime:
          overrides.endTime !== undefined && overrides.endTime !== null && overrides.endTime !== ''
            ? Math.max(0, Number(overrides.endTime))
            : null,
        crossfadeDuration: Number.isFinite(Number(overrides.crossfadeDuration))
          ? Math.max(0, Number(overrides.crossfadeDuration))
          : 0.3,
        ...timing
      };
    case 'SwapMaterial':
      return {
        id,
        type: 'SwapMaterial',
        targetUUID: overrides.targetUUID ?? '',
        materialUUID: overrides.materialUUID ?? '',
        color: overrides.color ?? '',
        roughness: overrides.roughness ?? null,
        metalness: overrides.metalness ?? null,
        emissive: overrides.emissive ?? '',
        ...timing
      };
    case 'SetVisibility':
      return {
        id,
        type: 'SetVisibility',
        targetUUID: overrides.targetUUID ?? '',
        mode: overrides.mode || 'toggle',
        ...timing
      };
    case 'FocusCamera':
      return {
        id,
        type: 'FocusCamera',
        cameraBookmarkId: overrides.cameraBookmarkId ?? '',
        targetUUID: overrides.targetUUID ?? '',
        targetPosition: Array.isArray(overrides.targetPosition) ? [...overrides.targetPosition] : null,
        targetLookAt: Array.isArray(overrides.targetLookAt) ? [...overrides.targetLookAt] : null,
        duration: Number.isFinite(Number(overrides.duration)) ? Math.max(0, Number(overrides.duration)) : 0.8,
        easing: overrides.easing || 'easeInOutCubic',
        ...timing
      };
    case 'SetVariable':
      return {
        id,
        type: 'SetVariable',
        variableName: overrides.variableName ?? '',
        operation: overrides.operation || 'toggle',
        value: overrides.value !== undefined ? overrides.value : true,
        ...timing
      };
    case 'Delay':
      return {
        id,
        type: 'Delay',
        seconds: Number.isFinite(Number(overrides.seconds)) ? Math.max(0, Number(overrides.seconds)) : 0.5
      };
    case 'PlayAudioCue':
      return {
        id,
        type: 'PlayAudioCue',
        cueId: overrides.cueId ?? 'sfx_diamond_sparkle',
        targetUUID: overrides.targetUUID ?? '',
        ...timing
      };
    case 'StopAudioCue':
      return {
        id,
        type: 'StopAudioCue',
        cueId: overrides.cueId ?? '',
        ...timing
      };
    case 'CrossfadeAudioTrack':
      return {
        id,
        type: 'CrossfadeAudioTrack',
        trackId: overrides.trackId ?? '',
        targetVolume: Number.isFinite(Number(overrides.targetVolume))
          ? Math.min(1.25, Math.max(0, Number(overrides.targetVolume)))
          : 0.8,
        ...timing
      };
    case 'SetAudioEnergy':
      return {
        id,
        type: 'SetAudioEnergy',
        level: Number.isFinite(Number(overrides.level))
          ? Math.min(1.5, Math.max(0, Number(overrides.level)))
          : 1.0,
        ...timing
      };
    case 'MuteAudioBus':
      return {
        id,
        type: 'MuteAudioBus',
        muted: overrides.muted !== undefined ? Boolean(overrides.muted) : true,
        ...timing
      };
    default:
      return {
        id,
        type: 'TransitionState',
        targetUUID: overrides.targetUUID ?? '',
        stateId: overrides.stateId ?? DEFAULT_STATE_ID,
        duration: 0.5,
        easing: 'easeInOutCubic',
        stagger: 0,
        ...timing
      };
  }
}

export function createCondition({
  id = generateInteractionId('cond'),
  variableName = '',
  operator = '==',
  value = true
} = {}) {
  return {
    id,
    variableName: String(variableName || ''),
    operator: ['==', '!=', '>', '<'].includes(operator) ? operator : '==',
    value
  };
}

export function createTriggerRule({
  id = generateInteractionId('rule'),
  enabled = true,
  targetObjectUUID = SCENE_TARGET_ID,
  trigger = { type: 'onClick', params: {} },
  conditions = [],
  actions = []
} = {}) {
  const triggerType = trigger?.type || 'onClick';
  const defaultParams =
    triggerType === 'onKeyDown'
      ? { key: 'Space' }
      : triggerType === 'onProximityEnter' || triggerType === 'onProximityExit'
        ? { radius: 3.5 }
        : triggerType === 'onAnimationFinish'
          ? { clipName: '' }
          : {};

  return {
    id,
    enabled: enabled !== false,
    targetObjectUUID: String(targetObjectUUID || SCENE_TARGET_ID),
    trigger: {
      type: triggerType,
      params: { ...defaultParams, ...(trigger?.params || {}) }
    },
    conditions: Array.isArray(conditions) ? conditions.map((c) => createCondition(c)) : [],
    actions: Array.isArray(actions) ? actions.map((a) => createAction(a.type, a)) : []
  };
}

export function createSceneVariable({
  id = generateInteractionId('var'),
  name = 'isOpen',
  type = 'boolean',
  defaultValue
} = {}) {
  const safeType = ['boolean', 'number', 'string'].includes(type) ? type : 'boolean';
  let coercedDefault = defaultValue;
  if (safeType === 'boolean') {
    coercedDefault = Boolean(defaultValue ?? false);
  } else if (safeType === 'number') {
    const n = Number(defaultValue ?? 0);
    coercedDefault = Number.isFinite(n) ? n : 0;
  } else {
    coercedDefault = String(defaultValue ?? '');
  }

  return {
    id,
    name: String(name || 'flag').trim() || 'flag',
    type: safeType,
    defaultValue: coercedDefault
  };
}

export function createCameraBookmark({
  id = generateInteractionId('cam'),
  name = 'View 1',
  position = [0, 1.2, 3.0],
  lookAt = [0, 0, 0]
} = {}) {
  return {
    id,
    name: String(name || 'Camera View').trim(),
    position: position.map((v) => Number(v) || 0),
    lookAt: lookAt.map((v) => Number(v) || 0)
  };
}

export function cloneInteractionGraph(graph) {
  return JSON.parse(JSON.stringify(sanitizeInteractionGraph(graph)));
}

export function sanitizeInteractionGraph(raw) {
  if (!raw || typeof raw !== 'object') return createEmptyInteractionGraph();
  return {
    version: INTERACTIONS_SCHEMA_VERSION,
    states: Array.isArray(raw.states) ? raw.states.map((s) => createObjectState(s)) : [],
    rules: Array.isArray(raw.rules) ? raw.rules.map((r) => createTriggerRule(r)) : [],
    variables: Array.isArray(raw.variables) ? raw.variables.map((v) => createSceneVariable(v)) : [],
    cameraBookmarks: Array.isArray(raw.cameraBookmarks)
      ? raw.cameraBookmarks.map((b) => createCameraBookmark(b))
      : []
  };
}

/**
 * Finds the first Mesh material inside an Object3D (mesh itself or descendant).
 */
export function getPrimaryMaterial(object3D) {
  if (!object3D) return null;
  if (object3D.isMesh && object3D.material) {
    return Array.isArray(object3D.material) ? object3D.material[0] : object3D.material;
  }
  let found = null;
  if (typeof object3D.traverse === 'function') {
    object3D.traverse((child) => {
      if (!found && child.isMesh && child.material && !child.userData?.isHelper && !child.userData?.isBoneVisualizer) {
        found = Array.isArray(child.material) ? child.material[0] : child.material;
      }
    });
  }
  return found;
}

/**
 * Collects all distinct materials on an Object3D and its non-helper mesh descendants.
 */
export function collectTargetMaterials(object3D) {
  const list = [];
  const seen = new Set();
  const pushMat = (mat, mesh) => {
    if (!mat || seen.has(mat)) return;
    seen.add(mat);
    list.push({ material: mat, mesh });
  };
  if (!object3D) return list;
  if (object3D.isMesh && object3D.material) {
    const arr = Array.isArray(object3D.material) ? object3D.material : [object3D.material];
    arr.forEach((m) => pushMat(m, object3D));
  } else if (typeof object3D.traverse === 'function') {
    object3D.traverse((child) => {
      if (child.isMesh && child.material && !child.userData?.isHelper && !child.userData?.isBoneVisualizer) {
        const arr = Array.isArray(child.material) ? child.material : [child.material];
        arr.forEach((m) => pushMat(m, child));
      }
    });
  }
  return list;
}

/**
 * Captures a JSON-serializable snapshot of a THREE.Object3D's current state properties.
 */
export function captureObjectStateProperties(object3D) {
  if (!object3D) return {};
  const props = {
    position: [
      round4(object3D.position?.x ?? 0),
      round4(object3D.position?.y ?? 0),
      round4(object3D.position?.z ?? 0)
    ],
    quaternion: [
      round5(object3D.quaternion?.x ?? 0),
      round5(object3D.quaternion?.y ?? 0),
      round5(object3D.quaternion?.z ?? 0),
      round5(object3D.quaternion?.w ?? 1)
    ],
    scale: [
      round4(object3D.scale?.x ?? 1),
      round4(object3D.scale?.y ?? 1),
      round4(object3D.scale?.z ?? 1)
    ],
    visible: object3D.visible !== false
  };

  const mat = getPrimaryMaterial(object3D);
  if (mat) {
    const matProps = {};
    if (mat.color && typeof mat.color.getHexString === 'function') {
      matProps.color = `#${mat.color.getHexString()}`;
    }
    if (mat.emissive && typeof mat.emissive.getHexString === 'function') {
      matProps.emissive = `#${mat.emissive.getHexString()}`;
    }
    if (typeof mat.roughness === 'number') matProps.roughness = round4(mat.roughness);
    if (typeof mat.metalness === 'number') matProps.metalness = round4(mat.metalness);
    if (typeof mat.opacity === 'number') matProps.opacity = round4(mat.opacity);
    if (mat.uuid) matProps.materialUUID = mat.uuid;
    if (Object.keys(matProps).length > 0) {
      props.material = matProps;
    }
  }
  return props;
}

/**
 * Captures a JSON-serializable Group State snapshot across all live member Object3Ds.
 * @param {Array<{ key: string, object: object }>} memberEntries
 */
export function captureGroupStateProperties(memberEntries = []) {
  const memberStates = {};
  for (let i = 0; i < memberEntries.length; i++) {
    const entry = memberEntries[i];
    if (!entry?.key || !entry.object) continue;
    memberStates[entry.key] = captureObjectStateProperties(entry.object);
  }
  return { memberStates };
}

/**
 * Computes a partial diff of `currentProps` against `baseProps`, storing only overridden fields
 * (or all fields if `baseProps` is not supplied).
 */
export function diffStateProperties(baseProps, currentProps) {
  if (!baseProps) return sanitizeStateProperties(currentProps);
  const diff = {};

  if (currentProps.position && (!baseProps.position || !vecAlmostEqual(baseProps.position, currentProps.position))) {
    diff.position = [...currentProps.position];
  }
  if (currentProps.quaternion && (!baseProps.quaternion || !vecAlmostEqual(baseProps.quaternion, currentProps.quaternion, 1e-4))) {
    diff.quaternion = [...currentProps.quaternion];
  }
  if (currentProps.scale && (!baseProps.scale || !vecAlmostEqual(baseProps.scale, currentProps.scale))) {
    diff.scale = [...currentProps.scale];
  }
  if (typeof currentProps.visible === 'boolean' && currentProps.visible !== baseProps.visible) {
    diff.visible = currentProps.visible;
  }
  if (currentProps.material) {
    const baseMat = baseProps.material || {};
    const matDiff = {};
    if (currentProps.material.color && currentProps.material.color !== baseMat.color) {
      matDiff.color = currentProps.material.color;
    }
    if (currentProps.material.emissive && currentProps.material.emissive !== baseMat.emissive) {
      matDiff.emissive = currentProps.material.emissive;
    }
    if (typeof currentProps.material.roughness === 'number' && Math.abs(currentProps.material.roughness - (baseMat.roughness ?? -1)) > 1e-3) {
      matDiff.roughness = currentProps.material.roughness;
    }
    if (typeof currentProps.material.metalness === 'number' && Math.abs(currentProps.material.metalness - (baseMat.metalness ?? -1)) > 1e-3) {
      matDiff.metalness = currentProps.material.metalness;
    }
    if (typeof currentProps.material.opacity === 'number' && Math.abs(currentProps.material.opacity - (baseMat.opacity ?? -1)) > 1e-3) {
      matDiff.opacity = currentProps.material.opacity;
    }
    if (Object.keys(matDiff).length > 0) {
      diff.material = matDiff;
    }
  }
  return diff;
}

/**
 * Computes per-member partial diffs for a Group State relative to its base Group State.
 */
export function diffGroupStateProperties(baseGroupProps, currentGroupProps) {
  const baseMembers = baseGroupProps?.memberStates || {};
  const curMembers = currentGroupProps?.memberStates || {};
  const diffMembers = {};

  Object.entries(curMembers).forEach(([memberKey, curProps]) => {
    const baseProps = baseMembers[memberKey] || null;
    const d = baseProps ? diffStateProperties(baseProps, curProps) : sanitizeStateProperties(curProps);
    if (Object.keys(d).length > 0) {
      diffMembers[memberKey] = d;
    }
  });

  return Object.keys(diffMembers).length > 0 ? { memberStates: diffMembers } : {};
}

/**
 * Applies state properties immediately to a THREE.Object3D (used for instant previews
 * and duration === 0 transitions).
 */
export function applyObjectStatePropertiesImmediate(object3D, props) {
  if (!object3D || !props) return;

  if (Array.isArray(props.position) && props.position.length === 3 && object3D.position) {
    object3D.position.set(props.position[0], props.position[1], props.position[2]);
  }
  if (Array.isArray(props.quaternion) && props.quaternion.length === 4 && object3D.quaternion) {
    object3D.quaternion.set(props.quaternion[0], props.quaternion[1], props.quaternion[2], props.quaternion[3]);
    if (typeof object3D.quaternion.normalize === 'function') object3D.quaternion.normalize();
  }
  if (Array.isArray(props.scale) && props.scale.length === 3 && object3D.scale) {
    object3D.scale.set(props.scale[0], props.scale[1], props.scale[2]);
  }
  if (typeof props.visible === 'boolean') {
    object3D.visible = props.visible;
  }

  if (props.material && typeof props.material === 'object') {
    const mats = collectTargetMaterials(object3D);
    for (let i = 0; i < mats.length; i++) {
      const mat = mats[i].material;
      if (props.material.color && mat.color && typeof mat.color.set === 'function') {
        mat.color.set(props.material.color);
      }
      if (props.material.emissive && mat.emissive && typeof mat.emissive.set === 'function') {
        mat.emissive.set(props.material.emissive);
      }
      if (typeof props.material.roughness === 'number' && 'roughness' in mat) {
        mat.roughness = props.material.roughness;
      }
      if (typeof props.material.metalness === 'number' && 'metalness' in mat) {
        mat.metalness = props.material.metalness;
      }
      if (typeof props.material.opacity === 'number' && 'opacity' in mat) {
        mat.opacity = props.material.opacity;
        if (props.material.opacity < 1.0 && !mat.transparent) {
          mat.transparent = true;
          mat.needsUpdate = true;
        }
      }
    }
  }

  if (typeof object3D.updateMatrixWorld === 'function') {
    object3D.updateMatrixWorld(true);
  }
}

/**
 * Applies a Group State snapshot immediately across all live members.
 * Merges any group-level shared overrides (`visible`, `material`) with per-member `memberStates`.
 */
export function applyGroupStatePropertiesImmediate(memberEntries = [], groupProps) {
  if (!groupProps || !Array.isArray(memberEntries)) return;
  const memberStates = groupProps.memberStates || {};

  for (let i = 0; i < memberEntries.length; i++) {
    const entry = memberEntries[i];
    if (!entry?.key || !entry.object) continue;
    const perMember = memberStates[entry.key] || null;
    const merged = mergeMemberWithGroupOverrides(perMember, groupProps);
    if (merged) {
      applyObjectStatePropertiesImmediate(entry.object, merged);
    }
  }
}

/**
 * Merges a per-member property snapshot with any shared group-level overrides (visible / material).
 */
export function mergeMemberWithGroupOverrides(memberProps, groupProps) {
  const hasGroupVis = typeof groupProps?.visible === 'boolean';
  const hasGroupMat = Boolean(groupProps?.material && Object.keys(groupProps.material).length > 0);
  if (!memberProps && !hasGroupVis && !hasGroupMat) return null;

  const out = memberProps ? { ...memberProps } : {};
  if (hasGroupVis && out.visible === undefined) {
    out.visible = groupProps.visible;
  }
  if (hasGroupMat) {
    out.material = { ...(groupProps.material || {}), ...(out.material || {}) };
  }
  return out;
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function round4(n) {
  return Math.round(n * 10000) / 10000;
}

function round5(n) {
  return Math.round(n * 100000) / 100000;
}

function vecAlmostEqual(a, b, eps = 1e-3) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a[i] - b[i]) > eps) return false;
  }
  return true;
}
