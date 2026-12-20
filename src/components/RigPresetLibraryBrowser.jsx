/* eslint-disable react/prop-types */
import { useState, useMemo, useEffect } from 'react';
import {
  RIG_ANIMATION_PRESETS,
  RIG_PRESET_CATEGORIES,
  getRigPresetsForType
} from '../rigging/rigAnimationPresets';

const RIG_TYPE_LABELS = {
  humanoid: 'Humanoid',
  quadruped: 'Quadruped',
  avian: 'Avian / Winged',
  custom: 'Custom Chain'
};

/**
 * RigPresetLibraryBrowser — Searchable, categorized 56-preset skeletal animation library
 * for Humanoid, Quadruped, Avian, and Custom Bone rigs.
 */
export default function RigPresetLibraryBrowser({
  rigType = 'humanoid',
  currentTime = 0,
  facingFlipped = false,
  hasActiveClip = false,
  onApplyPreset,
  onFlipActiveClip,
  onReverseActiveClip,
  compact = false
}) {
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');
  const [showAllRigTypes, setShowAllRigTypes] = useState(false);
  const [applyMode, setApplyMode] = useState('newClip'); // 'newClip' | 'merge'
  const [showTuning, setShowTuning] = useState(false);
  const [intensity, setIntensity] = useState(1.0);
  const [speed, setSpeed] = useState(1.0);
  const [flipFacing, setFlipFacing] = useState(Boolean(facingFlipped));
  const [reversePlayback, setReversePlayback] = useState(false);

  useEffect(() => {
    setFlipFacing(Boolean(facingFlipped));
  }, [facingFlipped]);

  const effectiveFlip = flipFacing;

  const basePresets = useMemo(
    () => (showAllRigTypes ? RIG_ANIMATION_PRESETS : getRigPresetsForType(rigType || 'custom')),
    [showAllRigTypes, rigType]
  );

  const availableCategories = useMemo(() => {
    const present = new Set(basePresets.map((p) => p.category));
    return RIG_PRESET_CATEGORIES.filter((cat) => cat === 'All' || present.has(cat));
  }, [basePresets]);

  const filteredPresets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return basePresets.filter((p) => {
      if (activeCategory !== 'All' && p.category !== activeCategory) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q) ||
        p.rigTypes.some((rt) => rt.toLowerCase().includes(q))
      );
    });
  }, [basePresets, activeCategory, search]);

  return (
    <div className="p-3 bg-gradient-to-b from-cyan-950/30 via-neutral-900/95 to-indigo-950/25 border border-cyan-500/35 rounded-xl space-y-2.5 shadow-sm">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="material-symbols-outlined text-sm text-cyan-400">local_library</span>
          <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-200 truncate">
            {showAllRigTypes ? 'All Rig Presets' : `${RIG_TYPE_LABELS[rigType] || 'Rig'} Presets`} ({filteredPresets.length})
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <div className="flex items-center rounded-md bg-neutral-950 border border-neutral-800 p-0.5 text-[9px] font-bold">
            <button
              type="button"
              onClick={() => setApplyMode('newClip')}
              className={`px-1.5 py-0.5 rounded cursor-pointer transition-colors ${
                applyMode === 'newClip'
                  ? 'bg-cyan-600 text-white'
                  : 'text-neutral-400 hover:text-white'
              }`}
              title="Create a clean new clip for this preset (great for crossfading between Walk, Idle, Jump)"
            >
              New Clip
            </button>
            <button
              type="button"
              onClick={() => setApplyMode('merge')}
              className={`px-1.5 py-0.5 rounded cursor-pointer transition-colors ${
                applyMode === 'merge'
                  ? 'bg-teal-600 text-white'
                  : 'text-neutral-400 hover:text-white'
              }`}
              title="Add/layer preset keyframes onto the current active clip at the playhead"
            >
              Layer @ {Number(currentTime).toFixed(1)}s
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowTuning((v) => !v)}
            className={`w-6 h-6 rounded-md border flex items-center justify-center cursor-pointer transition-colors ${
              showTuning
                ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white'
            }`}
            title="Adjust preset intensity & speed"
          >
            <span className="material-symbols-outlined text-xs">tune</span>
          </button>
        </div>
      </div>

      {/* Direction & Orientation Switcher (1-Click Flip Front/Back & Reverse) */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => {
            const next = !effectiveFlip;
            setFlipFacing(next);
            if (hasActiveClip && onFlipActiveClip) {
              onFlipActiveClip(next);
            }
          }}
          className={`py-1.5 px-2 rounded-lg border text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
            effectiveFlip
              ? 'bg-cyan-500/25 border-cyan-400 text-cyan-100'
              : 'bg-neutral-950 hover:bg-neutral-800 border-neutral-800 text-neutral-300 hover:text-white'
          }`}
          title="Flip animation orientation 180° (Front +Z ↔ Back -Z). Use if your character model faces backwards—flips the active clip immediately and applies to future presets."
        >
          <span className="material-symbols-outlined text-xs">360</span>
          <span>{effectiveFlip ? 'Facing: Flipped' : 'Flip Front ↔ Back'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            const next = !reversePlayback;
            setReversePlayback(next);
            if (hasActiveClip && onReverseActiveClip) {
              onReverseActiveClip(next);
            }
          }}
          className={`py-1.5 px-2 rounded-lg border text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
            reversePlayback
              ? 'bg-amber-500/25 border-amber-400 text-amber-100'
              : 'bg-neutral-950 hover:bg-neutral-800 border-neutral-800 text-neutral-300 hover:text-white'
          }`}
          title="Reverse animation direction (Forward ▶ ↔ Reverse ◀). Reverses the active clip immediately and applies to future presets."
        >
          <span className="material-symbols-outlined text-xs">
            {reversePlayback ? 'fast_rewind' : 'swap_horiz'}
          </span>
          <span>{reversePlayback ? 'Direction: Reverse' : 'Reverse Anim'}</span>
        </button>
      </div>

      {/* Collapsible Intensity & Speed Sliders */}
      {showTuning && (
        <div className="grid grid-cols-2 gap-2 p-2 rounded-lg bg-neutral-950/90 border border-neutral-800">
          <div className="space-y-0.5">
            <div className="flex justify-between text-[10px]">
              <span className="text-neutral-400">Intensity</span>
              <span className="font-mono text-cyan-300">{Math.round(intensity * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.25}
              max={2.0}
              step={0.05}
              value={intensity}
              onChange={(e) => setIntensity(parseFloat(e.target.value))}
              className="w-full accent-cyan-500 cursor-pointer"
            />
          </div>
          <div className="space-y-0.5">
            <div className="flex justify-between text-[10px]">
              <span className="text-neutral-400">Speed</span>
              <span className="font-mono text-emerald-300">{speed.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min={0.4}
              max={2.5}
              step={0.1}
              value={speed}
              onChange={(e) => setSpeed(parseFloat(e.target.value))}
              className="w-full accent-emerald-500 cursor-pointer"
            />
          </div>
        </div>
      )}

      {/* Search + All-Types Toggle */}
      <div className="flex items-center gap-1.5">
        <div className="relative flex-1 min-w-0">
          <span className="material-symbols-outlined text-xs text-neutral-500 absolute left-2 top-1/2 -translate-y-1/2">
            search
          </span>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search walk, run, jump, dance, fly, bark..."
            className="w-full pl-7 pr-6 py-1 rounded-lg bg-neutral-950 border border-neutral-800 text-[11px] text-neutral-100 placeholder:text-neutral-500 focus:outline-none focus:border-cyan-400"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-white text-xs cursor-pointer"
            >
              ×
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            setShowAllRigTypes((v) => !v);
            setActiveCategory('All');
          }}
          className={`px-2 py-1 rounded-lg border text-[10px] font-semibold shrink-0 cursor-pointer transition-colors ${
            showAllRigTypes
              ? 'bg-indigo-600/30 border-indigo-400 text-indigo-200'
              : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white'
          }`}
          title="Toggle between presets for this rig type vs all 56 presets across all rig types"
        >
          {showAllRigTypes ? 'All (56)' : 'All Types'}
        </button>
      </div>

      {/* Category Filter Pills */}
      <div className="flex items-center gap-1 overflow-x-auto pb-0.5 scrollbar-none">
        {availableCategories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setActiveCategory(cat)}
            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 cursor-pointer transition-colors border ${
              activeCategory === cat
                ? 'bg-cyan-500/25 border-cyan-400 text-cyan-100'
                : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Preset Cards Grid */}
      {filteredPresets.length === 0 ? (
        <div className="text-center py-4 text-[11px] text-neutral-500">
          No matching rig presets. Try clearing your search or enabling &ldquo;All Types&rdquo;.
        </div>
      ) : (
        <div className={`grid grid-cols-2 gap-1.5 overflow-y-auto pr-1 ${compact ? 'max-h-56' : 'max-h-72'}`}>
          {filteredPresets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() =>
                onApplyPreset?.(preset.id, {
                  mode: applyMode,
                  intensity,
                  speed,
                  flipFacing: effectiveFlip,
                  reverse: reversePlayback,
                  startTime: applyMode === 'newClip' ? 0 : currentTime
                })
              }
              className="p-2 rounded-lg bg-neutral-950/90 hover:bg-cyan-950/55 border border-neutral-800 hover:border-cyan-400/55 text-left transition-all cursor-pointer group flex flex-col gap-0.5"
              title={`${preset.name} (${preset.duration}s) — ${preset.description}`}
            >
              <div className="flex items-center justify-between gap-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="material-symbols-outlined text-sm text-cyan-400 group-hover:scale-110 transition-transform shrink-0">
                    {preset.icon}
                  </span>
                  <span className="font-semibold text-[11px] text-neutral-100 truncate">
                    {preset.name}
                  </span>
                </div>
                <span className="text-[9px] font-mono text-neutral-500 shrink-0">
                  {(preset.duration / speed).toFixed(1)}s
                </span>
              </div>
              <div className="flex items-center justify-between gap-1">
                <span className="text-[9px] text-neutral-400 truncate">{preset.description}</span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
