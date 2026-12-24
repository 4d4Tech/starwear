// src/optimizer/budgetPresets.js
// Target Platform Budget Presets & health classification for ar-test Real-Time Asset Optimizer

export const PLATFORM_BUDGET_PRESETS = {
  mobile_ar: {
    id: 'mobile_ar',
    label: 'Mobile AR / Web',
    shortLabel: 'Mobile AR',
    description: 'iOS Quick Look (USDZ), WebXR, MindAR & mobile browsers',
    maxTriangles: 50000,
    maxDrawCalls: 30,
    maxTextureSize: 1024,
    maxVramMB: 64,
    defaults: {
      decimateEnabled: true,
      targetRatio: 0.45,
      preserveUvSeams: true,
      texturesEnabled: true,
      maxTextureSize: 1024,
      textureFormat: 'webp',
      textureQuality: 0.82,
      dedupeMaterials: true,
      mergeStaticMeshes: true,
      generateLOD: false,
      exportCompression: 'meshopt',
      quantize: true
    }
  },
  web_interactive: {
    id: 'web_interactive',
    label: 'Web Interactive',
    shortLabel: 'Web',
    description: 'Product configurators, interactive 3D showcases & storefronts',
    maxTriangles: 150000,
    maxDrawCalls: 80,
    maxTextureSize: 2048,
    maxVramMB: 150,
    defaults: {
      decimateEnabled: true,
      targetRatio: 0.65,
      preserveUvSeams: true,
      texturesEnabled: true,
      maxTextureSize: 2048,
      textureFormat: 'webp',
      textureQuality: 0.85,
      dedupeMaterials: true,
      mergeStaticMeshes: false,
      generateLOD: false,
      exportCompression: 'meshopt',
      quantize: true
    }
  },
  game_engine: {
    id: 'game_engine',
    label: 'Game Engine (Real-Time)',
    shortLabel: 'Game',
    description: 'Unity, Unreal Engine, Godot real-time pipelines',
    maxTriangles: 300000,
    maxDrawCalls: 150,
    maxTextureSize: 2048,
    maxVramMB: 300,
    defaults: {
      decimateEnabled: true,
      targetRatio: 0.75,
      preserveUvSeams: true,
      texturesEnabled: true,
      maxTextureSize: 2048,
      textureFormat: 'keep',
      textureQuality: 0.9,
      dedupeMaterials: true,
      mergeStaticMeshes: false,
      generateLOD: true,
      exportCompression: 'meshopt',
      quantize: false
    }
  },
  high_res: {
    id: 'high_res',
    label: 'High-Res / Render',
    shortLabel: 'High-Res',
    description: 'Offline renders, turntables & high-fidelity 3D inspection',
    maxTriangles: Infinity,
    maxDrawCalls: Infinity,
    maxTextureSize: 4096,
    maxVramMB: Infinity,
    defaults: {
      decimateEnabled: false,
      targetRatio: 1.0,
      preserveUvSeams: true,
      texturesEnabled: false,
      maxTextureSize: 4096,
      textureFormat: 'keep',
      textureQuality: 0.95,
      dedupeMaterials: true,
      mergeStaticMeshes: false,
      generateLOD: false,
      exportCompression: 'none',
      quantize: false
    }
  }
};

export const PRESET_LIST = [
  PLATFORM_BUDGET_PRESETS.mobile_ar,
  PLATFORM_BUDGET_PRESETS.web_interactive,
  PLATFORM_BUDGET_PRESETS.game_engine,
  PLATFORM_BUDGET_PRESETS.high_res
];

export function getBudgetPreset(presetId = 'mobile_ar') {
  return PLATFORM_BUDGET_PRESETS[presetId] || PLATFORM_BUDGET_PRESETS.mobile_ar;
}

/**
 * Classifies a metric value against a cap into 'green' (<75%), 'yellow' (75-100%), or 'red' (>100%).
 */
export function classifyMetricHealth(value, maxCap) {
  if (!Number.isFinite(maxCap) || maxCap <= 0) {
    return { status: 'green', ratio: 0 };
  }
  const ratio = value / maxCap;
  if (ratio > 1.0) return { status: 'red', ratio };
  if (ratio >= 0.75) return { status: 'yellow', ratio };
  return { status: 'green', ratio };
}

/**
 * Evaluates full scene health against a platform budget preset.
 */
export function evaluateBudgetHealth(metrics, presetId = 'mobile_ar') {
  const preset = getBudgetPreset(presetId);
  const triangles = classifyMetricHealth(metrics?.triangles || 0, preset.maxTriangles);
  const drawCalls = classifyMetricHealth(metrics?.drawCalls || 0, preset.maxDrawCalls);
  const vramMB = (metrics?.textureVramBytes || 0) / (1024 * 1024);
  const vram = classifyMetricHealth(vramMB, preset.maxVramMB);

  const statuses = [triangles.status, drawCalls.status, vram.status];
  let overall = 'green';
  if (statuses.includes('red')) overall = 'red';
  else if (statuses.includes('yellow')) overall = 'yellow';

  return {
    preset,
    overall,
    triangles,
    drawCalls,
    vram,
    worstRatio: Math.max(triangles.ratio, drawCalls.ratio, vram.ratio)
  };
}

export function formatCompactCount(n) {
  const num = Number(n) || 0;
  if (!Number.isFinite(num)) return '∞';
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}k`;
  return String(Math.round(num));
}

export function formatMB(bytes) {
  const b = Number(bytes) || 0;
  if (b <= 0) return '0 MB';
  const mb = b / (1024 * 1024);
  if (mb < 0.1) return `${(b / 1024).toFixed(0)} KB`;
  if (mb < 10) return `${mb.toFixed(1)} MB`;
  return `${Math.round(mb)} MB`;
}

export function formatBytes(bytes) {
  const b = Number(bytes) || 0;
  if (b <= 0) return '0 B';
  if (b < 1024) return `${Math.round(b)} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatSavedPct(before, after) {
  const b = Number(before) || 0;
  const a = Number(after) || 0;
  if (b <= 0) return '0%';
  const pct = ((b - a) / b) * 100;
  if (Math.abs(pct) < 0.1) return '0%';
  return `${pct > 0 ? '-' : '+'}${Math.abs(pct).toFixed(1)}%`;
}
