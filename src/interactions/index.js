/**
 * ar-test Interactive State & Trigger Builder — Public Module Exports
 */

export {
  INTERACTIONS_SCHEMA_VERSION,
  SCENE_TARGET_ID,
  DEFAULT_STATE_ID,
  GROUP_KEY_PREFIX,
  isGroupTargetKey,
  getGroupIdFromKey,
  TRIGGER_TYPES,
  POINTER_TRIGGER_TYPE_SET,
  PROXIMITY_TRIGGER_TYPE_SET,
  ACTION_TYPES,
  ACTION_DELAY_MODES,
  EASING_OPTIONS,
  VARIABLE_TYPES,
  CONDITION_OPERATORS,
  generateInteractionId,
  createEmptyInteractionGraph,
  createObjectState,
  sanitizeStateProperties,
  createAction,
  createCondition,
  createTriggerRule,
  createSceneVariable,
  createCameraBookmark,
  cloneInteractionGraph,
  sanitizeInteractionGraph,
  getPrimaryMaterial,
  collectTargetMaterials,
  captureObjectStateProperties,
  captureGroupStateProperties,
  diffStateProperties,
  diffGroupStateProperties,
  applyObjectStatePropertiesImmediate,
  applyGroupStatePropertiesImmediate,
  mergeMemberWithGroupOverrides
} from './schema.js';

export { PlayModeSandbox } from './PlayModeSandbox.js';
export { StateTransitionManager, EASINGS, evaluateEasing } from './StateTransitionManager.js';
export { AnimationBridge } from './AnimationBridge.js';
export { InteractionRuntime, MAX_CHAIN_DEPTH } from './InteractionRuntime.js';
export {
  analyzeInteractionTimelinePolicy,
  applyInteractionGovernanceToAnimationManager,
  clearInteractionGovernanceFromAnimationManager,
  resolveTargetObjectInScene
} from './runtimePolicy.js';
