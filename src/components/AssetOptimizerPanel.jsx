/* eslint-disable react/prop-types */
import { useState, useEffect, useRef } from 'react';
import {
  PRESET_LIST,
  getBudgetPreset,
  formatCompactCount,
  formatMB,
  formatBytes,
  formatSavedPct
} from '../optimizer';
import HeaviestAssetsList from './HeaviestAssetsList';

export default function AssetOptimizerPanel({
  budgetPresetId,
  onChangeBudgetPreset,
  showPerformanceHud,
  onTogglePerformanceHud,
  liveMetrics,
  selectedScopeLabel,
  hasSelection,
  optimizerSession,
  onRunOptimizePreview,
  onCancelOptimize,
  onTogglePreviewActive,
  onToggleWireframe,
  onScrubLodDistance,
  onRevert,
  onApplyToScene,
  onExportOptimizedGlb,
  onSelectOffender,
  onOptimizeAsset,
  busyAssetKey,
  optimizedAssetMap,
  isRunning,
  progress,
  previewSummary,
  isPreviewActive,
  isExportingGlb,
  lastExportReport
}) {
  const activePreset = getBudgetPreset(budgetPresetId);

  const [scope, setScope] = useState('scene'); // 'selected' | 'scene'
  const [decimateEnabled, setDecimateEnabled] = useState(activePreset.defaults.decimateEnabled);
  const [targetRatio, setTargetRatio] = useState(activePreset.defaults.targetRatio);
  const [preserveUvSeams, setPreserveUvSeams] = useState(activePreset.defaults.preserveUvSeams);

  const [texturesEnabled, setTexturesEnabled] = useState(activePreset.defaults.texturesEnabled);
  const [maxTextureSize, setMaxTextureSize] = useState(activePreset.defaults.maxTextureSize);
  const [textureFormat, setTextureFormat] = useState(activePreset.defaults.textureFormat);
  const [textureQuality, setTextureQuality] = useState(activePreset.defaults.textureQuality);

  const [dedupeMaterials, setDedupeMaterials] = useState(activePreset.defaults.dedupeMaterials);
  const [mergeStaticMeshes, setMergeStaticMeshes] = useState(activePreset.defaults.mergeStaticMeshes);

  const [generateLOD, setGenerateLOD] = useState(activePreset.defaults.generateLOD);
  const [lod1Dist, setLod1Dist] = useState(15);
  const [lod2Dist, setLod2Dist] = useState(40);
  const [lodPreviewDist, setLodPreviewDist] = useState(0);
  const [lodPreviewEnabled, setLodPreviewEnabled] = useState(false);

  const [exportCompression, setExportCompression] = useState(activePreset.defaults.exportCompression);
  const [quantize, setQuantize] = useState(activePreset.defaults.quantize);
  const [wireframeInspect, setWireframeInspect] = useState(false);

  const debounceTimerRef = useRef(null);
  const hasBuiltOnceRef = useRef(false);

  const buildCurrentConfig = (overrides = {}) => ({
    scope: hasSelection ? (overrides.scope ?? scope) : 'scene',
    decimateEnabled: overrides.decimateEnabled ?? decimateEnabled,
    targetRatio: overrides.targetRatio ?? targetRatio,
    preserveUvSeams: overrides.preserveUvSeams ?? preserveUvSeams,
    texturesEnabled: overrides.texturesEnabled ?? texturesEnabled,
    maxTextureSize: overrides.maxTextureSize ?? maxTextureSize,
    textureFormat: overrides.textureFormat ?? textureFormat,
    textureQuality: overrides.textureQuality ?? textureQuality,
    dedupeMaterials: overrides.dedupeMaterials ?? dedupeMaterials,
    mergeStaticMeshes: (overrides.generateLOD ?? generateLOD) ? false : (overrides.mergeStaticMeshes ?? mergeStaticMeshes),
    generateLOD: overrides.generateLOD ?? generateLOD,
    lodTiers: [
      { label: 'LOD0', ratio: 1.0, distance: 0 },
      { label: 'LOD1', ratio: 0.5, distance: Number(overrides.lod1Dist ?? lod1Dist) || 15 },
      { label: 'LOD2', ratio: 0.2, distance: Number(overrides.lod2Dist ?? lod2Dist) || 40 }
    ],
    exportCompression: overrides.exportCompression ?? exportCompression,
    quantize: overrides.quantize ?? quantize
  });

  // Apply preset defaults when user clicks a preset button
  const handleSelectPreset = (presetId) => {
    onChangeBudgetPreset?.(presetId);
    const p = getBudgetPreset(presetId);
    if (!p?.defaults) return;
    setDecimateEnabled(p.defaults.decimateEnabled);
    setTargetRatio(p.defaults.targetRatio);
    setPreserveUvSeams(p.defaults.preserveUvSeams);
    setTexturesEnabled(p.defaults.texturesEnabled);
    setMaxTextureSize(p.defaults.maxTextureSize);
    setTextureFormat(p.defaults.textureFormat);
    setTextureQuality(p.defaults.textureQuality);
    setDedupeMaterials(p.defaults.dedupeMaterials);
    setMergeStaticMeshes(p.defaults.mergeStaticMeshes);
    setGenerateLOD(p.defaults.generateLOD);
    setExportCompression(p.defaults.exportCompression);
    setQuantize(p.defaults.quantize);
  };

  // Debounced live re-preview (250ms) when user adjusts decimation slider while a preview is already active
  const scheduleDebouncedRebuild = (nextOverrides) => {
    if (!hasBuiltOnceRef.current || !isPreviewActive) return;
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      onRunOptimizePreview?.(buildCurrentConfig(nextOverrides));
    }, 250);
  };

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, []);

  const handleRunBuild = () => {
    hasBuiltOnceRef.current = true;
    setLodPreviewEnabled(false);
    setLodPreviewDist(0);
    onRunOptimizePreview?.(buildCurrentConfig());
  };

  const handleRevertClick = () => {
    hasBuiltOnceRef.current = false;
    setWireframeInspect(false);
    setLodPreviewEnabled(false);
    setLodPreviewDist(0);
    onRevert?.();
  };

  const handleApplyClick = () => {
    hasBuiltOnceRef.current = false;
    setWireframeInspect(false);
    setLodPreviewEnabled(false);
    setLodPreviewDist(0);
    onApplyToScene?.();
  };

  const handleWireframeToggle = () => {
    const next = !wireframeInspect;
    setWireframeInspect(next);
    onToggleWireframe?.(next);
  };

  const beforeM = previewSummary?.beforeMetrics || liveMetrics;
  const afterM = previewSummary?.afterMetrics || null;
  const stats = previewSummary?.stats || null;

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="p-3.5 rounded-xl bg-gradient-to-br from-indigo-950/60 via-slate-900 to-neutral-950 border border-indigo-500/35 space-y-2.5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-500/20 border border-indigo-400/40 flex items-center justify-center text-indigo-300 shrink-0">
              <span className="material-symbols-outlined text-lg">speed</span>
            </div>
            <div className="min-w-0">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider truncate">
                Real-Time Asset Optimizer
              </h3>
              <p className="text-[10px] text-neutral-400 truncate">
                Non-destructive decimation, textures, LODs &amp; compressed GLB
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onTogglePerformanceHud}
            className={`px-2 py-1 rounded-lg text-[10px] font-bold border flex items-center gap-1 cursor-pointer transition-colors shrink-0 ${
              showPerformanceHud
                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                : 'bg-neutral-900 border-neutral-700 text-neutral-400 hover:text-white'
            }`}
            title="Toggle Viewport Performance HUD (Shift+P)"
          >
            <span className="material-symbols-outlined text-xs">monitoring</span>
            <span>HUD</span>
          </button>
        </div>

        {/* Target Platform Budget Presets */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10px]">
            <span className="font-bold uppercase tracking-wider text-neutral-400">Target Platform Budget</span>
            <span className="text-indigo-300 font-mono">{activePreset.label}</span>
          </div>
          <div className="grid grid-cols-4 gap-1">
            {PRESET_LIST.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handleSelectPreset(p.id)}
                className={`py-1.5 px-1 rounded-lg text-[10px] font-bold border transition-all cursor-pointer truncate ${
                  budgetPresetId === p.id
                    ? 'bg-indigo-600 text-white border-indigo-400 shadow-sm'
                    : 'bg-neutral-900/80 border-neutral-800 text-neutral-400 hover:text-white hover:border-neutral-700'
                }`}
                title={`${p.label}: ${p.description}`}
              >
                {p.shortLabel}
              </button>
            ))}
          </div>
          <p className="text-[10px] text-neutral-500">
            {activePreset.description}
          </p>
        </div>

        {/* Scope Selector: Selected Object(s) vs Entire Scene */}
        <div className="flex items-center justify-between gap-2 pt-1 border-t border-neutral-800/80">
          <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">Scope</span>
          <div className="flex items-center gap-1 bg-neutral-950 p-0.5 rounded-lg border border-neutral-800">
            <button
              type="button"
              onClick={() => setScope('scene')}
              className={`px-2.5 py-1 rounded-md text-[10px] font-semibold cursor-pointer transition-colors ${
                scope === 'scene' || !hasSelection
                  ? 'bg-indigo-600 text-white'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              Entire Scene
            </button>
            <button
              type="button"
              disabled={!hasSelection}
              onClick={() => setScope('selected')}
              className={`px-2.5 py-1 rounded-md text-[10px] font-semibold cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed max-w-[140px] truncate ${
                scope === 'selected' && hasSelection
                  ? 'bg-indigo-600 text-white'
                  : 'text-neutral-400 hover:text-white'
              }`}
              title={hasSelection ? `Optimize only: ${selectedScopeLabel}` : 'Select an object or group in the scene first'}
            >
              {hasSelection ? `Selected: ${selectedScopeLabel}` : 'Selected Object'}
            </button>
          </div>
        </div>
      </div>

      {/* Granular Per-Asset Top Heaviest Assets Inspector & Quick Actions */}
      {liveMetrics && (
        <div className="p-3 rounded-xl bg-neutral-900/75 border border-neutral-800">
          <HeaviestAssetsList
            metrics={liveMetrics}
            maxItems={8}
            compact={false}
            disabled={isRunning}
            busyAssetKey={busyAssetKey}
            optimizedAssetMap={optimizedAssetMap}
            onSelectAsset={onSelectOffender}
            onOptimizeAsset={onOptimizeAsset}
          />
        </div>
      )}

      {/* 1. Mesh Decimation Controls */}
      <div className="p-3 rounded-xl bg-neutral-900/75 border border-neutral-800 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <span className="material-symbols-outlined text-sm text-sky-400">polyline</span>
            <span className="text-xs font-bold uppercase tracking-wider text-neutral-200">
              Mesh Decimation
            </span>
          </div>
          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={decimateEnabled}
              onChange={(e) => {
                const v = e.target.checked;
                setDecimateEnabled(v);
                scheduleDebouncedRebuild({ decimateEnabled: v });
              }}
              className="sr-only peer"
            />
            <div className="w-8 h-4 bg-neutral-800 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-sky-500" />
          </label>
        </div>

        {decimateEnabled && (
          <div className="space-y-2.5 pt-1">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-neutral-400">Target Triangle Ratio</span>
                <span className="font-mono font-bold text-sky-300">{Math.round(targetRatio * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.1}
                max={1.0}
                step={0.05}
                value={targetRatio}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  setTargetRatio(val);
                  scheduleDebouncedRebuild({ targetRatio: val });
                }}
                className="w-full accent-sky-500 cursor-pointer"
              />
              <div className="flex items-center justify-between text-[9px] font-mono text-neutral-500">
                <span>10% (Ultra Light)</span>
                <span>50% (Balanced)</span>
                <span>100%</span>
              </div>
            </div>

            <label className="flex items-center justify-between text-[11px] text-neutral-300 cursor-pointer select-none">
              <span>Preserve UV Seams &amp; Borders</span>
              <input
                type="checkbox"
                checked={preserveUvSeams}
                onChange={(e) => {
                  setPreserveUvSeams(e.target.checked);
                  scheduleDebouncedRebuild({ preserveUvSeams: e.target.checked });
                }}
                className="w-3.5 h-3.5 rounded accent-sky-500 cursor-pointer"
              />
            </label>

            {liveMetrics?.skinnedMeshCount > 0 && (
              <div className="px-2 py-1 rounded-lg bg-purple-950/40 border border-purple-500/30 text-[10px] text-purple-200 flex items-center gap-1.5">
                <span className="material-symbols-outlined text-xs text-purple-400">accessibility_new</span>
                <span>
                  Rigged Skinning Safe: {liveMetrics.skinnedMeshCount} SkinnedMesh ({liveMetrics.boneCount} bones) will preserve weights.
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 2. Texture Optimization Controls */}
      <div className="p-3 rounded-xl bg-neutral-900/75 border border-neutral-800 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <span className="material-symbols-outlined text-sm text-emerald-400">image</span>
            <span className="text-xs font-bold uppercase tracking-wider text-neutral-200">
              Texture Optimizer
            </span>
          </div>
          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={texturesEnabled}
              onChange={(e) => setTexturesEnabled(e.target.checked)}
              className="sr-only peer"
            />
            <div className="w-8 h-4 bg-neutral-800 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-emerald-500" />
          </label>
        </div>

        {texturesEnabled && (
          <div className="space-y-2.5 pt-1">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase text-neutral-400 block">Max Resolution</label>
                <select
                  value={maxTextureSize}
                  onChange={(e) => setMaxTextureSize(Number(e.target.value))}
                  className="w-full bg-neutral-950 border border-neutral-700 rounded-lg px-2 py-1.5 text-xs text-neutral-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
                >
                  <option value={512}>512 px (Ultra Light)</option>
                  <option value={1024}>1024 px (Mobile AR)</option>
                  <option value={2048}>2048 px (Web / Game)</option>
                  <option value={4096}>4096 px (High-Res)</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase text-neutral-400 block">Format</label>
                <select
                  value={textureFormat}
                  onChange={(e) => setTextureFormat(e.target.value)}
                  className="w-full bg-neutral-950 border border-neutral-700 rounded-lg px-2 py-1.5 text-xs text-neutral-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
                >
                  <option value="webp">Auto WebP</option>
                  <option value="jpeg">JPEG (Opaque)</option>
                  <option value="keep">Keep Original</option>
                </select>
              </div>
            </div>

            {textureFormat !== 'keep' && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-neutral-400">Compression Quality</span>
                  <span className="font-mono font-bold text-emerald-300">{Math.round(textureQuality * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={1.0}
                  step={0.05}
                  value={textureQuality}
                  onChange={(e) => setTextureQuality(parseFloat(e.target.value))}
                  className="w-full accent-emerald-500 cursor-pointer"
                />
              </div>
            )}
            <p className="text-[10px] text-neutral-500">
              Auto-snaps to Power-of-Two, scans alpha channels to drop unused transparency, and deduplicates identical textures.
            </p>
          </div>
        )}
      </div>

      {/* 3. Draw Calls & Material Optimizer */}
      <div className="p-3 rounded-xl bg-neutral-900/75 border border-neutral-800 space-y-2">
        <div className="flex items-center gap-1.5">
          <span className="material-symbols-outlined text-sm text-amber-400">layers</span>
          <span className="text-xs font-bold uppercase tracking-wider text-neutral-200">
            Draw Calls &amp; Materials
          </span>
        </div>

        <label className="flex items-center justify-between text-[11px] text-neutral-300 cursor-pointer select-none">
          <span>Deduplicate Identical Materials</span>
          <input
            type="checkbox"
            checked={dedupeMaterials}
            onChange={(e) => setDedupeMaterials(e.target.checked)}
            className="w-3.5 h-3.5 rounded accent-amber-500 cursor-pointer"
          />
        </label>

        <label className="flex items-center justify-between text-[11px] text-neutral-300 cursor-pointer select-none">
          <span className={generateLOD ? 'text-neutral-500' : ''}>
            Merge Static Meshes (Same Material)
          </span>
          <input
            type="checkbox"
            disabled={generateLOD}
            checked={mergeStaticMeshes && !generateLOD}
            onChange={(e) => setMergeStaticMeshes(e.target.checked)}
            className="w-3.5 h-3.5 rounded accent-amber-500 cursor-pointer disabled:opacity-40"
          />
        </label>
        <p className="text-[10px] text-neutral-500">
          Automatically skips SkinnedMeshes, animated targets, and locked/interactive objects.
        </p>
      </div>

      {/* 4. Automatic 3-Tier LOD Generator */}
      <div className="p-3 rounded-xl bg-neutral-900/75 border border-neutral-800 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <span className="material-symbols-outlined text-sm text-purple-400">auto_awesome_mosaic</span>
            <span className="text-xs font-bold uppercase tracking-wider text-neutral-200">
              3-Tier LOD Generator
            </span>
          </div>
          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={generateLOD}
              onChange={(e) => setGenerateLOD(e.target.checked)}
              className="sr-only peer"
            />
            <div className="w-8 h-4 bg-neutral-800 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-purple-500" />
          </label>
        </div>

        {generateLOD && (
          <div className="space-y-2 pt-1">
            <div className="grid grid-cols-3 gap-1.5 text-[10px] font-mono">
              <div className="p-1.5 rounded-lg bg-neutral-950 border border-neutral-800 text-center">
                <div className="text-purple-300 font-bold">LOD0 • 100%</div>
                <div className="text-neutral-500">0 m</div>
              </div>
              <div className="p-1.5 rounded-lg bg-neutral-950 border border-neutral-800 text-center">
                <div className="text-purple-300 font-bold">LOD1 • 50%</div>
                <input
                  type="number"
                  min={2}
                  max={100}
                  value={lod1Dist}
                  onChange={(e) => setLod1Dist(Number(e.target.value) || 15)}
                  className="w-12 mt-0.5 bg-neutral-900 border border-neutral-700 rounded text-center text-[10px] text-white"
                />
                <span className="text-neutral-500 ml-0.5">m</span>
              </div>
              <div className="p-1.5 rounded-lg bg-neutral-950 border border-neutral-800 text-center">
                <div className="text-purple-300 font-bold">LOD2 • 20%</div>
                <input
                  type="number"
                  min={5}
                  max={200}
                  value={lod2Dist}
                  onChange={(e) => setLod2Dist(Number(e.target.value) || 40)}
                  className="w-12 mt-0.5 bg-neutral-900 border border-neutral-700 rounded text-center text-[10px] text-white"
                />
                <span className="text-neutral-500 ml-0.5">m</span>
              </div>
            </div>

            {previewSummary?.lodCount > 0 && isPreviewActive && (
              <div className="p-2 rounded-lg bg-purple-950/30 border border-purple-500/35 space-y-1.5">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-bold text-purple-200">LOD Distance Preview</span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-purple-300">
                      {lodPreviewEnabled ? `${lodPreviewDist}m` : 'Auto Camera'}
                    </span>
                    {lodPreviewEnabled && (
                      <button
                        type="button"
                        onClick={() => {
                          setLodPreviewEnabled(false);
                          setLodPreviewDist(0);
                          onScrubLodDistance?.(null);
                        }}
                        className="text-[9px] text-neutral-400 hover:text-white underline cursor-pointer"
                      >
                        Auto
                      </button>
                    )}
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={Math.max(60, lod2Dist + 15)}
                  step={1}
                  value={lodPreviewDist}
                  onChange={(e) => {
                    const d = Number(e.target.value);
                    setLodPreviewEnabled(true);
                    setLodPreviewDist(d);
                    onScrubLodDistance?.(d);
                  }}
                  className="w-full accent-purple-500 cursor-pointer"
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* 5. Export Compression Pipeline */}
      <div className="p-3 rounded-xl bg-neutral-900/75 border border-neutral-800 space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <span className="material-symbols-outlined text-sm text-teal-400">archive</span>
            <span className="text-xs font-bold uppercase tracking-wider text-neutral-200">
              GLB Export Compression
            </span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1">
          {[
            { id: 'none', label: 'None' },
            { id: 'meshopt', label: 'Meshopt' },
            { id: 'draco', label: 'Draco / High' }
          ].map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => setExportCompression(mode.id)}
              className={`py-1.5 px-2 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer ${
                exportCompression === mode.id
                  ? 'bg-teal-600/35 border-teal-400 text-teal-200'
                  : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>

        <label className="flex items-center justify-between text-[11px] text-neutral-300 cursor-pointer select-none pt-0.5">
          <span>14-Bit Vertex Quantization</span>
          <input
            type="checkbox"
            checked={quantize}
            onChange={(e) => setQuantize(e.target.checked)}
            className="w-3.5 h-3.5 rounded accent-teal-500 cursor-pointer"
          />
        </label>
      </div>

      {/* Non-blocking Worker Progress + Cancel Bar */}
      {isRunning && (
        <div className="p-3 rounded-xl bg-indigo-950/50 border border-indigo-500/45 space-y-2">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="text-indigo-200 font-semibold truncate">{progress?.message || 'Optimizing scene...'}</span>
            <button
              type="button"
              onClick={onCancelOptimize}
              className="px-2 py-0.5 rounded bg-rose-950/70 hover:bg-rose-900 border border-rose-500/50 text-rose-200 text-[10px] font-bold cursor-pointer shrink-0"
            >
              Cancel
            </button>
          </div>
          <div className="w-full h-1.5 rounded-full bg-neutral-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-sky-400 via-indigo-500 to-purple-500 transition-all duration-200"
              style={{ width: `${Math.max(6, progress?.progress || 10)}%` }}
            />
          </div>
        </div>
      )}

      {/* Before / After Comparison Card */}
      {beforeM && (
        <div className="p-3 rounded-xl bg-neutral-950/80 border border-neutral-800 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-300">
              Before / After Impact
            </span>
            {afterM && (
              <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/35">
                {isPreviewActive ? 'Preview Active' : 'Showing Original'}
              </span>
            )}
          </div>

          <div className="grid grid-cols-4 gap-1 text-[10px] font-mono border-b border-neutral-800 pb-1 text-neutral-500">
            <span>Metric</span>
            <span className="text-right">Original</span>
            <span className="text-right">Optimized</span>
            <span className="text-right">Delta</span>
          </div>

          <div className="space-y-1 text-[10px] font-mono">
            {[
              {
                label: 'Triangles',
                before: formatCompactCount(beforeM.triangles),
                after: afterM ? formatCompactCount(afterM.triangles) : '—',
                delta: afterM ? formatSavedPct(beforeM.triangles, afterM.triangles) : '—',
                improved: afterM && afterM.triangles < beforeM.triangles
              },
              {
                label: 'Draw Calls',
                before: String(beforeM.drawCalls),
                after: afterM ? String(afterM.drawCalls) : '—',
                delta: afterM ? formatSavedPct(beforeM.drawCalls, afterM.drawCalls) : '—',
                improved: afterM && afterM.drawCalls < beforeM.drawCalls
              },
              {
                label: 'VRAM',
                before: formatMB(beforeM.textureVramBytes),
                after: afterM ? formatMB(afterM.textureVramBytes) : '—',
                delta: afterM ? formatSavedPct(beforeM.textureVramBytes, afterM.textureVramBytes) : '—',
                improved: afterM && afterM.textureVramBytes < beforeM.textureVramBytes
              },
              {
                label: 'Est. GLB',
                before: formatBytes(beforeM.estimatedGlbBytes),
                after: afterM ? formatBytes(afterM.estimatedGlbBytes) : '—',
                delta: afterM ? formatSavedPct(beforeM.estimatedGlbBytes, afterM.estimatedGlbBytes) : '—',
                improved: afterM && afterM.estimatedGlbBytes < beforeM.estimatedGlbBytes
              }
            ].map((row) => (
              <div key={row.label} className="grid grid-cols-4 gap-1 items-center">
                <span className="text-neutral-400">{row.label}</span>
                <span className="text-right text-neutral-300">{row.before}</span>
                <span className="text-right text-white font-bold">{row.after}</span>
                <span className={`text-right font-bold ${row.improved ? 'text-emerald-400' : 'text-neutral-500'}`}>
                  {row.delta}
                </span>
              </div>
            ))}
          </div>

          {stats && (
            <div className="flex flex-wrap gap-1 pt-1.5 border-t border-neutral-800/80 text-[9px] font-mono">
              {stats.meshesSimplified > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30">
                  {stats.meshesSimplified} decimated
                </span>
              )}
              {stats.texturesResized > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  {stats.texturesResized} tex resized
                </span>
              )}
              {stats.materialsDeduplicated > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                  -{stats.materialsDeduplicated} dup mats
                </span>
              )}
              {stats.drawCallsMerged > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-200 border border-amber-500/30">
                  -{stats.drawCallsMerged} merged draws
                </span>
              )}
              {stats.lodsGenerated > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-300 border border-purple-500/30">
                  {stats.lodsGenerated} 3-tier LODs
                </span>
              )}
            </div>
          )}

          {lastExportReport && (
            <div className="p-2 rounded-lg bg-teal-950/40 border border-teal-500/35 text-[10px] text-teal-200 space-y-0.5">
              <div className="font-bold flex items-center justify-between">
                <span>Last Compressed Export</span>
                <span className="font-mono text-emerald-300">
                  {formatBytes(lastExportReport.originalBytes)} → {formatBytes(lastExportReport.compressedBytes)} ({lastExportReport.savedPct >= 0 ? `-${lastExportReport.savedPct}%` : `+${Math.abs(lastExportReport.savedPct)}%`})
                </span>
              </div>
              <div className="text-[9px] text-teal-300/80">{lastExportReport.note}</div>
            </div>
          )}
        </div>
      )}

      {/* Action Footer */}
      <div className="space-y-2 pt-1">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={isRunning}
            onClick={handleRunBuild}
            className="flex-1 py-2 px-3 rounded-xl bg-gradient-to-r from-indigo-600 to-sky-600 hover:from-indigo-500 hover:to-sky-500 text-white text-xs font-bold shadow-md flex items-center justify-center gap-1.5 cursor-pointer transition-all disabled:opacity-40"
          >
            <span className="material-symbols-outlined text-sm">auto_fix_high</span>
            <span>{optimizerSession?.hasPreview ? 'Rebuild Preview' : 'Preview Optimized'}</span>
          </button>

          {optimizerSession?.hasPreview && (
            <>
              <button
                type="button"
                onClick={() => onTogglePreviewActive?.(!isPreviewActive)}
                className={`px-2.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                  isPreviewActive
                    ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                    : 'bg-neutral-900 border-neutral-700 text-neutral-300 hover:text-white'
                }`}
                title={isPreviewActive ? 'Showing Optimized — click to compare Original' : 'Showing Original — click to view Optimized'}
              >
                <span className="material-symbols-outlined text-sm">
                  {isPreviewActive ? 'visibility' : 'visibility_off'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleWireframeToggle}
                className={`px-2.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                  wireframeInspect
                    ? 'bg-purple-500/25 border-purple-400/60 text-purple-200'
                    : 'bg-neutral-900 border-neutral-700 text-neutral-300 hover:text-white'
                }`}
                title="Toggle Wireframe Topology Inspection Overlay"
              >
                <span className="material-symbols-outlined text-sm">grid_4x4</span>
              </button>
            </>
          )}
        </div>

        {optimizerSession?.hasPreview && (
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={handleRevertClick}
              disabled={isRunning}
              className="py-2 px-3 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-200 text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors"
            >
              <span className="material-symbols-outlined text-sm text-rose-400">undo</span>
              <span>Revert</span>
            </button>
            <button
              type="button"
              onClick={handleApplyClick}
              disabled={isRunning}
              className="py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md flex items-center justify-center gap-1 cursor-pointer transition-colors"
            >
              <span className="material-symbols-outlined text-sm">check_circle</span>
              <span>Apply to Scene</span>
            </button>
          </div>
        )}

        <button
          type="button"
          disabled={isRunning || isExportingGlb}
          onClick={() => onExportOptimizedGlb?.(buildCurrentConfig())}
          className="w-full py-2 px-3 rounded-xl bg-teal-950/60 hover:bg-teal-900/70 border border-teal-500/45 text-teal-200 hover:text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-40"
        >
          <span className={`material-symbols-outlined text-sm ${isExportingGlb ? 'animate-spin' : ''}`}>
            {isExportingGlb ? 'sync' : 'download'}
          </span>
          <span>
            {isExportingGlb
              ? 'Compressing & Exporting .GLB...'
              : `Export Optimized .GLB (${exportCompression === 'none' ? 'Standard' : exportCompression.toUpperCase()})`}
          </span>
        </button>
      </div>
    </div>
  );
}
