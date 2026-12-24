/* eslint-disable react/prop-types */
import { useState, useMemo } from 'react';
import {
  PRESET_LIST,
  evaluateBudgetHealth,
  formatCompactCount,
  formatMB
} from '../optimizer/budgetPresets';

const STATUS_DOT_STYLES = {
  green: 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]',
  yellow: 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.75)] animate-pulse',
  red: 'bg-rose-500 shadow-[0_0_10px_rgba(244,63,94,0.9)] animate-pulse'
};

const STATUS_TEXT_STYLES = {
  green: 'text-emerald-300',
  yellow: 'text-amber-300',
  red: 'text-rose-300'
};

export default function PerformanceHudOverlay({
  metrics,
  budgetPresetId,
  onChangeBudgetPreset,
  isPreviewOptimized = false,
  onSelectOffender,
  onOpenOptimizer,
  onClose
}) {
  const [expanded, setExpanded] = useState(false);
  const [offenderTab, setOffenderTab] = useState('meshes'); // 'meshes' | 'textures'

  const health = useMemo(
    () => evaluateBudgetHealth(metrics, budgetPresetId),
    [metrics, budgetPresetId]
  );

  if (!metrics) return null;

  const { preset } = health;
  const trisCap = Number.isFinite(preset.maxTriangles) ? ` / ${formatCompactCount(preset.maxTriangles)}` : '';
  const drawsCap = Number.isFinite(preset.maxDrawCalls) ? `/${preset.maxDrawCalls}` : '';
  const vramCap = Number.isFinite(preset.maxVramMB) ? `/${preset.maxVramMB}M` : '';

  return (
    <div className="absolute top-3 right-3 z-40 flex flex-col items-end gap-1.5 pointer-events-none select-none max-w-[calc(100vw-24px)]">
      {/* Compact Performance Pill */}
      <div className="pointer-events-auto flex items-center gap-1.5 bg-black/85 backdrop-blur-md border border-neutral-700/80 rounded-full px-2.5 py-1 shadow-2xl text-[10px] font-mono">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="flex items-center gap-1.5 cursor-pointer hover:opacity-90 transition-opacity"
          title={`Budget Status (${preset.label}): Click to ${expanded ? 'collapse' : 'inspect Top Heaviest Assets'}`}
        >
          <span className={`w-2 h-2 rounded-full shrink-0 ${STATUS_DOT_STYLES[health.overall]}`} />
          <span className={`font-bold ${STATUS_TEXT_STYLES[health.triangles.status]}`}>
            Tris: {formatCompactCount(metrics.triangles)}{trisCap}
          </span>
          <span className="text-neutral-600">|</span>
          <span className={`font-bold ${STATUS_TEXT_STYLES[health.drawCalls.status]}`}>
            Draws: {metrics.drawCalls}{drawsCap}
          </span>
          <span className="text-neutral-600 hidden md:inline">|</span>
          <span className={`font-bold hidden md:inline ${STATUS_TEXT_STYLES[health.vram.status]}`}>
            VRAM: {formatMB(metrics.textureVramBytes)}{vramCap}
          </span>
          {metrics.boneCount > 0 && (
            <>
              <span className="text-neutral-600 hidden lg:inline">|</span>
              <span className="text-purple-300 font-bold hidden lg:inline">
                Bones: {metrics.boneCount}
              </span>
            </>
          )}
          {isPreviewOptimized && (
            <span className="ml-1 px-1.5 py-0.2 rounded-full bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 text-[9px] font-bold uppercase">
              Preview
            </span>
          )}
          <span className="material-symbols-outlined text-xs text-neutral-400">
            {expanded ? 'expand_less' : 'expand_more'}
          </span>
        </button>

        <div className="w-px h-3 bg-neutral-700 mx-0.5" />

        <button
          type="button"
          onClick={onOpenOptimizer}
          className="px-1.5 py-0.5 rounded-full bg-indigo-600/35 hover:bg-indigo-600/60 border border-indigo-400/40 text-indigo-200 hover:text-white text-[9px] font-bold flex items-center gap-0.5 cursor-pointer transition-colors"
          title="Open Asset Optimizer & Budget Panel"
        >
          <span className="material-symbols-outlined text-[11px]">speed</span>
          <span>Optimize</span>
        </button>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="w-4 h-4 rounded-full hover:bg-neutral-800 text-neutral-500 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
            title="Hide Performance HUD (Shift+P)"
          >
            <span className="material-symbols-outlined text-[11px]">close</span>
          </button>
        )}
      </div>

      {/* Expandable Budget Breakdown & Top 5 Heaviest Assets Drawer */}
      {expanded && (
        <div className="pointer-events-auto w-80 max-w-[92vw] rounded-xl bg-neutral-950/95 backdrop-blur-xl border border-neutral-700/80 shadow-2xl p-3 space-y-2.5 text-xs text-neutral-200">
          {/* Header + Preset Selector */}
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-neutral-800">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className={`w-2 h-2 rounded-full shrink-0 ${STATUS_DOT_STYLES[health.overall]}`} />
              <span className="text-[11px] font-bold text-white uppercase tracking-wider truncate">
                Performance Budget
              </span>
            </div>
            <select
              value={budgetPresetId}
              onChange={(e) => onChangeBudgetPreset?.(e.target.value)}
              className="bg-neutral-900 border border-neutral-700 rounded-lg px-2 py-0.5 text-[10px] font-semibold text-neutral-200 focus:outline-none focus:border-indigo-500 cursor-pointer"
            >
              {PRESET_LIST.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.shortLabel}
                </option>
              ))}
            </select>
          </div>

          {/* Budget Progress Bars */}
          <div className="space-y-1.5 text-[10px] font-mono">
            {[
              {
                label: 'Triangles',
                val: formatCompactCount(metrics.triangles),
                cap: Number.isFinite(preset.maxTriangles) ? formatCompactCount(preset.maxTriangles) : 'Unlimited',
                h: health.triangles
              },
              {
                label: 'Draw Calls',
                val: String(metrics.drawCalls),
                cap: Number.isFinite(preset.maxDrawCalls) ? String(preset.maxDrawCalls) : 'Unlimited',
                h: health.drawCalls
              },
              {
                label: 'Texture VRAM',
                val: formatMB(metrics.textureVramBytes),
                cap: Number.isFinite(preset.maxVramMB) ? `${preset.maxVramMB} MB` : 'Unlimited',
                h: health.vram
              }
            ].map((row) => (
              <div key={row.label} className="space-y-0.5">
                <div className="flex items-center justify-between">
                  <span className="text-neutral-400">{row.label}</span>
                  <span className={STATUS_TEXT_STYLES[row.h.status]}>
                    {row.val} / {row.cap}
                  </span>
                </div>
                <div className="w-full h-1 rounded-full bg-neutral-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      row.h.status === 'red'
                        ? 'bg-rose-500'
                        : row.h.status === 'yellow'
                          ? 'bg-amber-400'
                          : 'bg-emerald-400'
                    }`}
                    style={{ width: `${Math.min(100, Math.max(4, Math.round(row.h.ratio * 100)))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Extra Stats Strip */}
          <div className="grid grid-cols-3 gap-1.5 text-center bg-neutral-900/70 rounded-lg p-1.5 border border-neutral-800/80 text-[10px] font-mono">
            <div>
              <div className="text-neutral-500 text-[9px]">Vertices</div>
              <div className="text-neutral-200 font-bold">{formatCompactCount(metrics.vertices)}</div>
            </div>
            <div>
              <div className="text-neutral-500 text-[9px]">Meshes / Mats</div>
              <div className="text-neutral-200 font-bold">{metrics.meshCount} / {metrics.materialCount}</div>
            </div>
            <div>
              <div className="text-neutral-500 text-[9px]">Rigged / Bones</div>
              <div className="text-purple-300 font-bold">{metrics.skinnedMeshCount} / {metrics.boneCount}</div>
            </div>
          </div>

          {/* Top 5 Heaviest Assets Tabs */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                Top Heaviest Assets
              </span>
              <div className="flex items-center gap-1 bg-neutral-900 p-0.5 rounded-lg border border-neutral-800">
                <button
                  type="button"
                  onClick={() => setOffenderTab('meshes')}
                  className={`px-2 py-0.5 rounded text-[9px] font-bold cursor-pointer transition-colors ${
                    offenderTab === 'meshes'
                      ? 'bg-indigo-600 text-white'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  Meshes ({metrics.heaviestMeshes.length})
                </button>
                <button
                  type="button"
                  onClick={() => setOffenderTab('textures')}
                  className={`px-2 py-0.5 rounded text-[9px] font-bold cursor-pointer transition-colors ${
                    offenderTab === 'textures'
                      ? 'bg-indigo-600 text-white'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  Textures ({metrics.heaviestTextures.length})
                </button>
              </div>
            </div>

            {offenderTab === 'meshes' ? (
              metrics.heaviestMeshes.length === 0 ? (
                <div className="text-[10px] text-neutral-500 text-center py-2">
                  No meshes in scene
                </div>
              ) : (
                <div className="space-y-1 max-h-36 overflow-y-auto pr-0.5">
                  {metrics.heaviestMeshes.map((item, idx) => (
                    <button
                      key={`${item.uuid}-${idx}`}
                      type="button"
                      onClick={() => onSelectOffender?.(item)}
                      className="w-full px-2 py-1.5 rounded-lg bg-neutral-900/80 hover:bg-indigo-950/60 border border-neutral-800 hover:border-indigo-500/50 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer group"
                      title="Click to select & focus this mesh in the viewport"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[9px] font-mono text-neutral-500 w-3 shrink-0">#{idx + 1}</span>
                        <span className="text-[11px] font-semibold text-neutral-200 group-hover:text-white truncate">
                          {item.name}
                        </span>
                        {item.isSkinned && (
                          <span className="text-[8px] px-1 py-0.2 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30 font-mono shrink-0">
                            RIG
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] font-mono text-amber-300 shrink-0">
                        {formatCompactCount(item.triangles)} tris
                      </span>
                    </button>
                  ))}
                </div>
              )
            ) : metrics.heaviestTextures.length === 0 ? (
              <div className="text-[10px] text-neutral-500 text-center py-2">
                No active textures in scene
              </div>
            ) : (
              <div className="space-y-1 max-h-36 overflow-y-auto pr-0.5">
                {metrics.heaviestTextures.map((tex, idx) => (
                  <button
                    key={`${tex.uuid}-${idx}`}
                    type="button"
                    onClick={() => onSelectOffender?.(tex)}
                    className="w-full px-2 py-1.5 rounded-lg bg-neutral-900/80 hover:bg-indigo-950/60 border border-neutral-800 hover:border-indigo-500/50 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer group"
                    title="Click to select & focus the mesh using this texture"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-neutral-200 group-hover:text-white truncate">
                        {tex.name}
                      </div>
                      <div className="text-[9px] font-mono text-neutral-500">
                        {tex.width}×{tex.height}px • {tex.slot}
                      </div>
                    </div>
                    <span className="text-[10px] font-mono text-sky-300 shrink-0">
                      {formatMB(tex.vramBytes)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
