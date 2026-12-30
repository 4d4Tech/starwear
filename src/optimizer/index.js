// src/optimizer/index.js
export {
  PLATFORM_BUDGET_PRESETS,
  PRESET_LIST,
  getBudgetPreset,
  classifyMetricHealth,
  evaluateBudgetHealth,
  formatCompactCount,
  formatMB,
  formatBytes,
  formatSavedPct
} from './budgetPresets.js';

export {
  SceneMetricsCollector,
  MATERIAL_TEXTURE_SLOTS,
  isHelperOrInternalNode,
  isObjectInHelperBranch,
  getGeometryTriVertCounts,
  getTextureDimensions,
  estimateTextureVramBytes,
  identifyMeshDescriptor,
  createEmptyMetrics,
  collectTargetMeshes
} from './SceneMetricsCollector.js';

export {
  simplifyBufferGeometry,
  assignGeometryPreservingSkin,
  cancelActiveSimplificationJobs
} from './MeshSimplifier.js';

export { optimizeTexturesForMeshes, optimizeSingleTexture } from './TextureOptimizer.js';

export {
  buildMaterialSignature,
  buildOptimizedMaterialsForMeshes,
  isEligibleForStaticMerge,
  buildStaticMergedMeshes
} from './MaterialDrawCallOptimizer.js';

export {
  DEFAULT_LOD_TIERS,
  buildLODForMesh,
  applyLodDistancePreview
} from './LODBuilder.js';

export { compressGlbPayload } from './GlbCompressionExporter.js';
export { AssetOptimizerSession } from './AssetOptimizerSession.js';
