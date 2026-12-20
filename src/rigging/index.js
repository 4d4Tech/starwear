export {
  RIG_PRESET_META,
  buildRigBlueprint,
  getSymmetrySide,
  getMirrorBoneName,
  isRootMotionBone
} from './rigTemplates.js';
export { ArmatureManager, sanitizeBoneNodeName } from './ArmatureManager.js';
export { BoneVisualizer } from './BoneVisualizer.js';
export {
  collectBindableMeshes,
  computeAutoSkinWeights,
  bindTargetToArmature,
  unbindArmature,
  attachPropToBone,
  detachPropFromBone,
  cloneRiggedObject,
  snapshotPaintedWeights
} from './SkinningEngine.js';
export { WeightPainter, weightToHeatmapRGB } from './WeightPainter.js';
export { IKSolver } from './IKSolver.js';
export { RigAnimationBridge } from './RigAnimationBridge.js';
export {
  RIG_ANIMATION_PRESETS,
  RIG_PRESET_CATEGORIES,
  getRigPresetsForType,
  getRigPresetById,
  sampleRigPresetTracks
} from './rigAnimationPresets.js';
