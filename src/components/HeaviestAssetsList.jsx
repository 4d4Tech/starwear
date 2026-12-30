/* eslint-disable react/prop-types */
import { useState } from 'react';
import { formatCompactCount, formatMB } from '../optimizer/budgetPresets';

const MESH_RATIO_PRESETS = [
  { label: '75%', value: 0.75 },
  { label: '50%', value: 0.5 },
  { label: '25%', value: 0.25 },
  { label: '10%', value: 0.1 }
];

const TEXTURE_SIZE_PRESETS = [2048, 1024, 512, 256];

function MeshAssetActions({
  item,
  optInfo,
  isBusy,
  disabled,
  compact,
  onSelectAsset,
  onOptimizeAsset
}) {
  const [ratio, setRatio] = useState(0.5);
  const [preserveUvSeams, setPreserveUvSeams] = useState(true);
  const [texMaxSize, setTexMaxSize] = useState(512);
  const [feedback, setFeedback] = useState('');

  const runAction = async (action, options = {}) => {
    if (!onOptimizeAsset || isBusy || disabled) return;
    setFeedback('');
    try {
      const res = await onOptimizeAsset({ kind: 'mesh', item, action, options });
      if (res?.message) setFeedback(res.message);
    } catch (err) {
      setFeedback(err?.message || 'Action failed');
    }
  };

  const canBuildLod = !item.isInstanced && !item.isLodChild && item.baseTriangles >= 40;
  const canDecimate = !item.isInstanced && item.baseTriangles >= 12;

  return (
    <div className={`px-2.5 pb-2.5 pt-2 border-t border-neutral-800/80 space-y-2 bg-neutral-950/75 ${compact ? 'text-[10px]' : 'text-[11px]'}`}>
      {/* Live Asset Stats Strip */}
      <div className="flex flex-wrap items-center gap-1.5 text-[9px] font-mono text-neutral-400">
        <span className="px-1.5 py-0.5 rounded bg-neutral-900 border border-neutral-800 text-amber-300">
          {formatCompactCount(item.triangles)} tris
        </span>
        <span className="px-1.5 py-0.5 rounded bg-neutral-900 border border-neutral-800 text-neutral-300">
          {formatCompactCount(item.vertices)} verts
        </span>
        {item.materialCount > 0 && (
          <span className="px-1.5 py-0.5 rounded bg-neutral-900 border border-neutral-800 text-neutral-300">
            {item.materialCount} mat{item.materialCount === 1 ? '' : 's'}
          </span>
        )}
        {item.textureCount > 0 && (
          <span className="px-1.5 py-0.5 rounded bg-neutral-900 border border-neutral-800 text-sky-300">
            {item.textureCount} tex
          </span>
        )}
        {item.isSkinned && (
          <span className="px-1.5 py-0.5 rounded bg-purple-950/60 border border-purple-500/35 text-purple-200">
            Skinned (weights safe)
          </span>
        )}
        {item.isInstanced && (
          <span className="px-1.5 py-0.5 rounded bg-sky-950/60 border border-sky-500/35 text-sky-200">
            ×{item.instanceCount} instanced
          </span>
        )}
      </div>

      {/* Decimate Mesh Controls */}
      {canDecimate ? (
        <div className="p-2 rounded-lg bg-neutral-900/80 border border-neutral-800/90 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold text-sky-300 flex items-center gap-1">
              <span className="material-symbols-outlined text-xs">polyline</span>
              Decimate Mesh
            </span>
            <span className="font-mono text-[10px] font-bold text-white">
              {Math.round(ratio * 100)}%
            </span>
          </div>

          <div className="grid grid-cols-4 gap-1">
            {MESH_RATIO_PRESETS.map((p) => (
              <button
                key={p.value}
                type="button"
                disabled={isBusy || disabled}
                onClick={() => setRatio(p.value)}
                className={`py-0.5 rounded text-[9px] font-mono font-bold border transition-colors cursor-pointer disabled:opacity-40 ${
                  Math.abs(ratio - p.value) < 0.01
                    ? 'bg-sky-600/35 border-sky-400 text-sky-100'
                    : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <input
            type="range"
            min={0.1}
            max={0.95}
            step={0.05}
            value={ratio}
            disabled={isBusy || disabled}
            onChange={(e) => setRatio(parseFloat(e.target.value))}
            aria-label={`Target triangle ratio for ${item.name}`}
            className="w-full accent-sky-500 cursor-pointer"
          />

          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-1.5 text-[10px] text-neutral-400 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={preserveUvSeams}
                disabled={isBusy || disabled}
                onChange={(e) => setPreserveUvSeams(e.target.checked)}
                className="w-3 h-3 rounded accent-sky-500 cursor-pointer"
              />
              <span>Keep UV seams</span>
            </label>
            <button
              type="button"
              disabled={isBusy || disabled}
              onClick={() => runAction('decimate', { targetRatio: ratio, preserveUvSeams })}
              className="px-2.5 py-1 rounded-md bg-sky-600 hover:bg-sky-500 text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-40"
            >
              <span className={`material-symbols-outlined text-xs ${isBusy ? 'animate-spin' : ''}`}>
                {isBusy ? 'sync' : 'compress'}
              </span>
              <span>Decimate</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="text-[10px] text-neutral-500 italic px-1">
          {item.isInstanced
            ? 'Instanced scatter mesh — adjust count in Scatter controls or hide.'
            : 'Already low-poly (< 12 tris).'}
        </div>
      )}

      {/* Mesh Texture Downscale Quick Control (if mesh uses textures) */}
      {item.textureCount > 0 && (
        <div className="flex items-center justify-between gap-1.5 p-1.5 rounded-lg bg-neutral-900/70 border border-neutral-800/80">
          <div className="flex items-center gap-1 text-[10px] text-emerald-300 font-semibold min-w-0">
            <span className="material-symbols-outlined text-xs shrink-0">image</span>
            <span className="truncate">Shrink Textures</span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <select
              value={texMaxSize}
              disabled={isBusy || disabled}
              onChange={(e) => setTexMaxSize(Number(e.target.value))}
              aria-label={`Max texture size for ${item.name}`}
              className="bg-neutral-950 border border-neutral-700 rounded px-1.5 py-0.5 text-[10px] font-mono text-neutral-200 cursor-pointer"
            >
              <option value={1024}>1024px</option>
              <option value={512}>512px</option>
              <option value={256}>256px</option>
            </select>
            <button
              type="button"
              disabled={isBusy || disabled}
              onClick={() => runAction('textures', { maxTextureSize: texMaxSize, format: 'webp', quality: 0.85 })}
              className="px-2 py-0.5 rounded bg-emerald-600/80 hover:bg-emerald-500 text-white text-[10px] font-bold cursor-pointer transition-colors disabled:opacity-40"
            >
              Apply
            </button>
          </div>
        </div>
      )}

      {/* Action Buttons Row */}
      <div className="flex flex-wrap items-center gap-1">
        {canBuildLod && (
          <button
            type="button"
            disabled={isBusy || disabled}
            onClick={() => runAction('lod', { preserveUvSeams })}
            className="px-2 py-1 rounded-md bg-purple-600/25 hover:bg-purple-600/45 border border-purple-500/40 text-purple-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-40"
            title="Generate 3-tier distance LODs (100% / 50% / 20%) for this mesh"
          >
            <span className="material-symbols-outlined text-xs">auto_awesome_mosaic</span>
            <span>3-Tier LOD</span>
          </button>
        )}

        <button
          type="button"
          disabled={isBusy || disabled}
          onClick={() => runAction('wireframe')}
          className={`px-2 py-1 rounded-md border text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-40 ${
            item.wireframe
              ? 'bg-purple-500/30 border-purple-400 text-purple-100'
              : 'bg-neutral-900 hover:bg-neutral-800 border-neutral-700 text-neutral-300'
          }`}
          title="Toggle wireframe topology overlay on this mesh"
        >
          <span className="material-symbols-outlined text-xs">grid_4x4</span>
          <span>Wireframe</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectAsset?.(item)}
          className="px-2 py-1 rounded-md bg-neutral-900 hover:bg-indigo-950/70 border border-neutral-700 hover:border-indigo-500/50 text-neutral-200 text-[10px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
          title="Select & focus this mesh in the 3D viewport"
        >
          <span className="material-symbols-outlined text-xs text-indigo-400">center_focus_strong</span>
          <span>Focus</span>
        </button>

        <button
          type="button"
          disabled={isBusy || disabled}
          onClick={() => runAction('visibility')}
          className="px-2 py-1 rounded-md bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-300 text-[10px] font-semibold flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-40"
          title="Hide this mesh from the scene (Ctrl+Z to undo)"
        >
          <span className="material-symbols-outlined text-xs text-neutral-400">visibility_off</span>
          <span>Hide</span>
        </button>

        {optInfo && (
          <button
            type="button"
            disabled={isBusy || disabled}
            onClick={() => runAction('revert')}
            className="px-2 py-1 rounded-md bg-rose-950/50 hover:bg-rose-900/60 border border-rose-500/45 text-rose-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-40 ml-auto"
            title="Restore this mesh to its original unoptimized state"
          >
            <span className="material-symbols-outlined text-xs">undo</span>
            <span>Revert</span>
          </button>
        )}
      </div>

      {feedback && (
        <div className="px-2 py-1 rounded bg-indigo-950/60 border border-indigo-500/35 text-[10px] font-mono text-indigo-200">
          {feedback}
        </div>
      )}
    </div>
  );
}

function TextureAssetActions({
  tex,
  optInfo,
  isBusy,
  disabled,
  compact,
  onSelectAsset,
  onOptimizeAsset
}) {
  const maxDim = Math.max(tex.width || 0, tex.height || 0);
  const defaultTarget = maxDim > 1024 ? 1024 : maxDim > 512 ? 512 : 256;
  const [targetSize, setTargetSize] = useState(defaultTarget);
  const [format, setFormat] = useState('webp');
  const [quality, setQuality] = useState(0.85);
  const [feedback, setFeedback] = useState('');

  const runAction = async (action, options = {}) => {
    if (!onOptimizeAsset || isBusy || disabled) return;
    setFeedback('');
    try {
      const res = await onOptimizeAsset({ kind: 'texture', item: tex, action, options });
      if (res?.message) setFeedback(res.message);
    } catch (err) {
      setFeedback(err?.message || 'Action failed');
    }
  };

  const sizeOptions = TEXTURE_SIZE_PRESETS.filter((s) => s < maxDim || s <= 512);
  const shownSizes = sizeOptions.length > 0 ? sizeOptions : [512, 256];

  return (
    <div className={`px-2.5 pb-2.5 pt-2 border-t border-neutral-800/80 space-y-2 bg-neutral-950/75 ${compact ? 'text-[10px]' : 'text-[11px]'}`}>
      {/* Texture Metadata Strip */}
      <div className="flex flex-wrap items-center gap-1.5 text-[9px] font-mono text-neutral-400">
        <span className="px-1.5 py-0.5 rounded bg-neutral-900 border border-neutral-800 text-sky-300">
          {tex.width}×{tex.height}px
        </span>
        <span className="px-1.5 py-0.5 rounded bg-neutral-900 border border-neutral-800 text-emerald-300">
          {formatMB(tex.vramBytes)} VRAM
        </span>
        <span className="px-1.5 py-0.5 rounded bg-neutral-900 border border-neutral-800 text-neutral-300">
          slot: {tex.slot}
        </span>
        {tex.materialCount > 1 && (
          <span className="px-1.5 py-0.5 rounded bg-neutral-900 border border-neutral-800 text-amber-300">
            {tex.materialCount} mats
          </span>
        )}
      </div>

      {/* Resize & Compress Controls */}
      {!tex.isCompressed ? (
        <div className="p-2 rounded-lg bg-neutral-900/80 border border-neutral-800/90 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold text-emerald-300 flex items-center gap-1">
              <span className="material-symbols-outlined text-xs">photo_size_select_large</span>
              Resize &amp; Compress
            </span>
            <span className="font-mono text-[10px] font-bold text-white">{targetSize}px</span>
          </div>

          <div className="grid grid-cols-4 gap-1">
            {shownSizes.slice(0, 4).map((sz) => (
              <button
                key={sz}
                type="button"
                disabled={isBusy || disabled}
                onClick={() => setTargetSize(sz)}
                className={`py-0.5 rounded text-[9px] font-mono font-bold border transition-colors cursor-pointer disabled:opacity-40 ${
                  targetSize === sz
                    ? 'bg-emerald-600/35 border-emerald-400 text-emerald-100'
                    : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white'
                }`}
              >
                {sz}px
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <select
              value={format}
              disabled={isBusy || disabled}
              onChange={(e) => setFormat(e.target.value)}
              aria-label={`Format for ${tex.name}`}
              className="bg-neutral-950 border border-neutral-700 rounded px-1.5 py-1 text-[10px] text-neutral-200 cursor-pointer"
            >
              <option value="webp">WebP (Auto Alpha)</option>
              <option value="jpeg">JPEG (Opaque)</option>
              <option value="keep">Keep Format</option>
            </select>
            <div className="flex items-center gap-1">
              <input
                type="range"
                min={0.5}
                max={1.0}
                step={0.05}
                value={quality}
                disabled={isBusy || disabled || format === 'keep'}
                onChange={(e) => setQuality(parseFloat(e.target.value))}
                aria-label={`Compression quality for ${tex.name}`}
                className="w-full accent-emerald-500 cursor-pointer disabled:opacity-40"
              />
              <span className="text-[9px] font-mono text-emerald-300 w-7 text-right shrink-0">
                {Math.round(quality * 100)}%
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={isBusy || disabled}
            onClick={() => runAction('optimize', { maxTextureSize: targetSize, format, quality, slot: tex.slot })}
            className="w-full py-1 px-2 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors disabled:opacity-40"
          >
            <span className={`material-symbols-outlined text-xs ${isBusy ? 'animate-spin' : ''}`}>
              {isBusy ? 'sync' : 'compress'}
            </span>
            <span>Apply {targetSize}px {format === 'keep' ? 'Resize' : format.toUpperCase()}</span>
          </button>
        </div>
      ) : (
        <div className="text-[10px] text-neutral-500 italic px-1">
          GPU compressed texture (KTX2/Basis).
        </div>
      )}

      {/* Action Buttons Row */}
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={() => onSelectAsset?.(tex)}
          className="px-2 py-1 rounded-md bg-neutral-900 hover:bg-indigo-950/70 border border-neutral-700 hover:border-indigo-500/50 text-neutral-200 text-[10px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
          title="Select & focus the mesh using this texture"
        >
          <span className="material-symbols-outlined text-xs text-indigo-400">center_focus_strong</span>
          <span>Focus Mesh</span>
        </button>

        <button
          type="button"
          disabled={isBusy || disabled}
          onClick={() => runAction('remove')}
          className="px-2 py-1 rounded-md bg-amber-950/40 hover:bg-amber-900/55 border border-amber-500/40 text-amber-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-40"
          title={`Remove this texture from ${tex.slot} slot (Ctrl+Z to undo)`}
        >
          <span className="material-symbols-outlined text-xs">hide_image</span>
          <span>Strip Map</span>
        </button>

        {optInfo && (
          <button
            type="button"
            disabled={isBusy || disabled}
            onClick={() => runAction('revert')}
            className="px-2 py-1 rounded-md bg-rose-950/50 hover:bg-rose-900/60 border border-rose-500/45 text-rose-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-40 ml-auto"
            title="Restore original full-resolution texture"
          >
            <span className="material-symbols-outlined text-xs">undo</span>
            <span>Revert</span>
          </button>
        )}
      </div>

      {feedback && (
        <div className="px-2 py-1 rounded bg-emerald-950/60 border border-emerald-500/35 text-[10px] font-mono text-emerald-200">
          {feedback}
        </div>
      )}
    </div>
  );
}

export default function HeaviestAssetsList({
  metrics,
  maxItems = 8,
  compact = false,
  disabled = false,
  busyAssetKey = null,
  optimizedAssetMap = {},
  onSelectAsset,
  onOptimizeAsset
}) {
  const [tab, setTab] = useState('meshes'); // 'meshes' | 'textures'

  const meshes = (metrics?.heaviestMeshes || []).slice(0, maxItems);
  const textures = (metrics?.heaviestTextures || []).slice(0, maxItems);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1 min-w-0">
          <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-300 truncate">
            Top Heaviest Assets
          </span>
          <span className="text-[9px] text-neutral-500 hidden sm:inline">• Click to optimize</span>
        </div>
        <div className="flex items-center gap-0.5 bg-neutral-950 p-0.5 rounded-lg border border-neutral-800 shrink-0">
          <button
            type="button"
            onClick={() => setTab('meshes')}
            className={`px-2 py-0.5 rounded text-[9px] font-bold cursor-pointer transition-colors ${
              tab === 'meshes'
                ? 'bg-indigo-600 text-white'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            Meshes ({meshes.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('textures')}
            className={`px-2 py-0.5 rounded text-[9px] font-bold cursor-pointer transition-colors ${
              tab === 'textures'
                ? 'bg-indigo-600 text-white'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            Textures ({textures.length})
          </button>
        </div>
      </div>

      {tab === 'meshes' ? (
        meshes.length === 0 ? (
          <div className="text-[10px] text-neutral-500 text-center py-2.5 rounded-lg bg-neutral-900/50 border border-neutral-800/60">
            No meshes in scene
          </div>
        ) : (
          <div className={`space-y-1.5 ${compact ? 'max-h-72' : 'max-h-96'} overflow-y-auto pr-0.5`}>
            {meshes.map((item, idx) => {
              const assetKey = item.object?.parent?.isLOD && item.object.parent.userData?.__sourceMeshUuid
                ? item.object.parent.userData.__sourceMeshUuid
                : item.uuid;
              const optInfo = optimizedAssetMap[assetKey] || optimizedAssetMap[item.uuid] || null;
              const isBusy = busyAssetKey === assetKey || busyAssetKey === item.uuid;

              return (
                <details
                  key={assetKey}
                  className="group rounded-lg bg-neutral-900/80 border border-neutral-800 open:border-indigo-500/55 overflow-hidden transition-colors"
                  onToggle={(e) => {
                    if (e.currentTarget.open) {
                      onSelectAsset?.(item);
                    }
                  }}
                >
                  <summary className="list-none [&::-webkit-details-marker]:hidden px-2 py-1.5 flex items-center justify-between gap-1.5 cursor-pointer hover:bg-indigo-950/40 select-none">
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="material-symbols-outlined text-xs text-neutral-400 transition-transform duration-150 -rotate-90 group-open:rotate-0 motion-reduce:transition-none shrink-0">
                        expand_more
                      </span>
                      <span className="text-[9px] font-mono text-neutral-500 w-3.5 shrink-0">#{idx + 1}</span>
                      <span className="text-[11px] font-semibold text-neutral-200 group-hover:text-white truncate">
                        {item.name}
                      </span>
                      {item.isSkinned && (
                        <span className="text-[8px] px-1 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30 font-mono shrink-0">
                          RIG
                        </span>
                      )}
                      {optInfo?.badge && (
                        <span className="text-[8px] px-1 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/35 font-mono shrink-0">
                          {optInfo.badge}
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] font-mono text-amber-300 shrink-0">
                      {formatCompactCount(item.triangles)} tris
                    </span>
                  </summary>

                  <MeshAssetActions
                    item={item}
                    optInfo={optInfo}
                    isBusy={isBusy}
                    disabled={disabled}
                    compact={compact}
                    onSelectAsset={onSelectAsset}
                    onOptimizeAsset={onOptimizeAsset}
                  />
                </details>
              );
            })}
          </div>
        )
      ) : textures.length === 0 ? (
        <div className="text-[10px] text-neutral-500 text-center py-2.5 rounded-lg bg-neutral-900/50 border border-neutral-800/60">
          No active textures in scene
        </div>
      ) : (
        <div className={`space-y-1.5 ${compact ? 'max-h-72' : 'max-h-96'} overflow-y-auto pr-0.5`}>
          {textures.map((tex, idx) => {
            const assetKey = tex.sourceKey || tex.uuid;
            const optInfo = optimizedAssetMap[assetKey] || optimizedAssetMap[tex.uuid] || null;
            const isBusy = busyAssetKey === assetKey || busyAssetKey === tex.uuid;

            return (
              <details
                key={assetKey}
                className="group rounded-lg bg-neutral-900/80 border border-neutral-800 open:border-emerald-500/55 overflow-hidden transition-colors"
                onToggle={(e) => {
                  if (e.currentTarget.open) {
                    onSelectAsset?.(tex);
                  }
                }}
              >
                <summary className="list-none [&::-webkit-details-marker]:hidden px-2 py-1.5 flex items-center justify-between gap-1.5 cursor-pointer hover:bg-emerald-950/35 select-none">
                  <div className="flex items-center gap-1 min-w-0">
                    <span className="material-symbols-outlined text-xs text-neutral-400 transition-transform duration-150 -rotate-90 group-open:rotate-0 motion-reduce:transition-none shrink-0">
                      expand_more
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1 min-w-0">
                        <span className="text-[9px] font-mono text-neutral-500 shrink-0">#{idx + 1}</span>
                        <span className="text-[11px] font-semibold text-neutral-200 group-hover:text-white truncate">
                          {tex.name}
                        </span>
                        {optInfo?.badge && (
                          <span className="text-[8px] px-1 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/35 font-mono shrink-0">
                            {optInfo.badge}
                          </span>
                        )}
                      </div>
                      <div className="text-[9px] font-mono text-neutral-500 truncate">
                        {tex.width}×{tex.height}px • {tex.slot}
                      </div>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono text-sky-300 shrink-0">
                    {formatMB(tex.vramBytes)}
                  </span>
                </summary>

                <TextureAssetActions
                  tex={tex}
                  optInfo={optInfo}
                  isBusy={isBusy}
                  disabled={disabled}
                  compact={compact}
                  onSelectAsset={onSelectAsset}
                  onOptimizeAsset={onOptimizeAsset}
                />
              </details>
            );
          })}
        </div>
      )}
    </div>
  );
}
