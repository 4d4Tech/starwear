/* eslint-disable react/prop-types */
import { useState, useMemo } from 'react';
import RigPresetLibraryBrowser from './RigPresetLibraryBrowser';
import {
  ANIMATION_LOOP_MODES,
  INTERPOLATION_MODES,
  RIG_BONE_MASK_PRESETS,
  QUICK_MOTION_PRESETS,
  TARGET_TYPE_META,
  getAnimatablePropertiesForTarget,
  formatTimecode
} from '../utils/AnimationManager';

const INSPECTOR_CATEGORY_ORDER = [
  'Armatures & Rigs',
  'Scene Groups',
  'Shapes & Geometries',
  '3D Typography',
  '3D Models & Parts',
  'Lights',
  'Effects & Layers',
  'Scene Objects',
  'Model Sub-Parts'
];

export default function AnimationInspectorPanel({
  manager,
  snapshot,
  selectedTargetKey = null,
  onSelectTargetKey,
  onBeforeMutate,
  onOpenTimeline,
  onToggleAnimateFromOrigin,
  onOpenOriginControls,
  onRecenterGroupPivot,
  onSetGizmoMode,
  onOpenGroupPanel,
  onKeyframeRigBone,
  onKeyframeWholeRig,
  onOpenRigPoseMode
}) {
  const [renamingClipId, setRenamingClipId] = useState(null);
  const [renameText, setRenameText] = useState('');
  const [crossfadeDuration, setCrossfadeDuration] = useState(0.4);
  const [trackFilter, setTrackFilter] = useState('');
  const [showSceneBrowser, setShowSceneBrowser] = useState(false);
  const [presetApplyMode, setPresetApplyMode] = useState('merge'); // 'merge' (add to active clip) | 'newClip'

  const targets = useMemo(() => snapshot?.targets || [], [snapshot]);
  const activeTarget =
    targets.find((t) => t.targetKey === selectedTargetKey) ||
    targets[0] ||
    null;

  const groupedTargets = useMemo(() => {
    const groups = new Map();
    targets.forEach((t) => {
      const meta = TARGET_TYPE_META[t.type] || TARGET_TYPE_META.object;
      const cat = t.type === 'mesh' ? 'Model Sub-Parts' : meta.category;
      if (!groups.has(cat)) groups.set(cat, []);
      groups.get(cat).push({ ...t, meta });
    });
    const list = [];
    INSPECTOR_CATEGORY_ORDER.forEach((cat) => {
      const items = groups.get(cat);
      if (items && items.length > 0) list.push({ category: cat, items });
    });
    return list;
  }, [targets]);

  const activeAnimProps = useMemo(
    () => (activeTarget ? getAnimatablePropertiesForTarget(activeTarget) : []),
    [activeTarget]
  );

  const activeClip =
    activeTarget?.clips?.find((c) => c.id === activeTarget.activeClipId) ||
    activeTarget?.clips?.[0] ||
    null;

  const isPlaying = Boolean(snapshot?.isPlaying);
  const currentTime = Number(snapshot?.currentTime ?? 0);
  const fps = Number(snapshot?.fps ?? 30);

  const runMutate = (fn) => {
    if (!manager) return;
    if (typeof onBeforeMutate === 'function') onBeforeMutate();
    fn();
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Header & Global Transport Card */}
      <div className="p-3.5 bg-gradient-to-br from-indigo-950/50 via-neutral-900 to-purple-950/35 border border-indigo-500/40 rounded-xl space-y-3 shadow-md">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-indigo-500/20">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-lg text-indigo-400">animation</span>
            <div>
              <div className="font-bold text-white flex items-center gap-1.5">
                <span>Animation Studio</span>
                {snapshot?.totalClips > 0 && (
                  <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-indigo-500/25 text-indigo-200 border border-indigo-400/40">
                    {snapshot.totalClips} {snapshot.totalClips === 1 ? 'Clip' : 'Clips'}
                  </span>
                )}
              </div>
              <span className="text-[10px] text-neutral-400 block">
                Animate groups, shapes, 3D text, lights, effects & models
              </span>
            </div>
          </div>

          {typeof onOpenTimeline === 'function' && (
            <button
              type="button"
              onClick={onOpenTimeline}
              className="px-2.5 py-1 rounded-lg bg-indigo-600/30 hover:bg-indigo-600/50 border border-indigo-400/40 text-indigo-200 font-semibold text-[11px] flex items-center gap-1 cursor-pointer"
            >
              <span className="material-symbols-outlined text-xs">movie_edit</span>
              <span>Timeline</span>
            </button>
          )}
        </div>

        {/* Mini Transport Strip */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => manager?.togglePlay()}
              className={`px-3 py-1.5 rounded-lg font-bold text-xs flex items-center gap-1 cursor-pointer transition-all ${
                isPlaying
                  ? 'bg-amber-500 text-black'
                  : 'bg-indigo-600 hover:bg-indigo-500 text-white'
              }`}
            >
              <span className="material-symbols-outlined text-sm">
                {isPlaying ? 'pause' : 'play_arrow'}
              </span>
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>
            <button
              type="button"
              onClick={() => manager?.stop()}
              className="px-2 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 flex items-center gap-1 cursor-pointer"
              title="Reset to 0.00s"
            >
              <span className="material-symbols-outlined text-sm">restart_alt</span>
              <span>Reset</span>
            </button>
          </div>

          <span className="font-mono text-[11px] text-sky-300 bg-neutral-950 px-2 py-1 rounded border border-neutral-800 tabular-nums">
            {formatTimecode(currentTime, fps)} / {(snapshot?.duration ?? 5).toFixed(1)}s
          </span>
        </div>

        {/* Target Object Picker + Timeline Membership */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 block">
              Scene Object to Animate
            </label>
            {targets.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const next = !showSceneBrowser;
                  if (next && typeof window !== 'undefined') {
                    window.dispatchEvent(new CustomEvent('starwear-scene-objects-updated'));
                  }
                  setShowSceneBrowser(next);
                }}
                className="text-[10px] font-semibold text-indigo-300 hover:text-white flex items-center gap-0.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-xs">playlist_add</span>
                <span>{showSceneBrowser ? 'Hide Scene List' : `Pick from Scene (${targets.length})`}</span>
              </button>
            )}
          </div>

          {targets.length === 0 ? (
            <div className="p-2.5 rounded-lg bg-neutral-950/70 border border-neutral-800 text-neutral-400 text-[11px]">
              Add a shape, 3D text, light, or 3D model to your scene first.
            </div>
          ) : (
            <>
              <div className="flex items-center gap-1.5">
                <select
                  value={activeTarget?.targetKey || ''}
                  onChange={(e) => onSelectTargetKey?.(e.target.value)}
                  className="flex-1 min-w-0 px-2.5 py-2 rounded-lg bg-neutral-950 border border-neutral-700 text-xs text-white focus:outline-none focus:border-indigo-400 cursor-pointer"
                >
                  {groupedTargets.map(({ category, items }) => (
                    <optgroup key={category} label={category}>
                      {items.map((t) => (
                        <option key={t.targetKey} value={t.targetKey}>
                          {t.inTimeline ? '★ ' : ''}{t.name} ({t.type === 'group' ? `Group • ${t.memberCount || 0} items` : t.meta.label}){t.clips.length > 0 ? ` • ${t.clips.length} clip(s)` : ''}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>

                {activeTarget && (
                  <button
                    type="button"
                    onClick={() => {
                      if (activeTarget.inTimeline) {
                        onOpenTimeline?.();
                      } else {
                        runMutate(() => manager.addToTimeline(activeTarget.targetKey));
                        onOpenTimeline?.();
                      }
                    }}
                    className={`px-2.5 py-2 rounded-lg border text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer transition-colors ${
                      activeTarget.inTimeline
                        ? 'bg-indigo-600/30 border-indigo-400/50 text-indigo-200 hover:bg-indigo-600/45'
                        : 'bg-emerald-600/25 hover:bg-emerald-600/40 border-emerald-400/50 text-emerald-200'
                    }`}
                    title={
                      activeTarget.inTimeline
                        ? 'Object is on the timeline — click to open Timeline Dock'
                        : 'Add this existing scene object to the animation timeline'
                    }
                  >
                    <span className="material-symbols-outlined text-sm">
                      {activeTarget.inTimeline ? 'check_circle' : 'add_circle'}
                    </span>
                    <span>{activeTarget.inTimeline ? 'On Timeline' : '+ Timeline'}</span>
                  </button>
                )}
              </div>

              {/* Quick Categorized Scene Object Checklist */}
              {showSceneBrowser && (
                <div className="p-2 rounded-lg bg-neutral-950/90 border border-neutral-800 max-h-48 overflow-y-auto space-y-2">
                  {groupedTargets.map(({ category, items }) => (
                    <div key={category} className="space-y-1">
                      <div className="text-[9px] font-bold uppercase tracking-wider text-neutral-500 px-1">
                        {category}
                      </div>
                      {items.map((item) => {
                        const onTimeline = Boolean(item.inTimeline);
                        const isSel = item.targetKey === activeTarget?.targetKey;
                        return (
                          <div
                            key={item.targetKey}
                            onClick={() => onSelectTargetKey?.(item.targetKey)}
                            className={`px-2 py-1 rounded flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                              isSel ? 'bg-indigo-950/60 border border-indigo-500/40' : 'hover:bg-neutral-900 border border-transparent'
                            }`}
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className="material-symbols-outlined text-sm shrink-0"
                                style={{ color: item.meta.color }}
                              >
                                {item.meta.icon}
                              </span>
                              <span className="text-[11px] text-neutral-200 truncate">{item.name}</span>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (onTimeline) {
                                  if (typeof onBeforeMutate === 'function') onBeforeMutate();
                                  manager?.removeFromTimeline(item.targetKey, { clearClips: true });
                                } else {
                                  manager?.addToTimeline(item.targetKey);
                                  onSelectTargetKey?.(item.targetKey);
                                  onOpenTimeline?.();
                                }
                              }}
                              className={`px-1.5 py-0.5 rounded text-[9px] font-bold border shrink-0 cursor-pointer ${
                                onTimeline
                                  ? 'bg-indigo-500/25 border-indigo-400/40 text-indigo-200 hover:bg-red-950/60 hover:border-red-500/40 hover:text-red-300'
                                  : 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300 hover:bg-emerald-500/35'
                              }`}
                            >
                              {onTimeline ? '✓ Added' : '+ Add'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Selected Target Controls */}
      {activeTarget && (
        <>
          {/* Scene Group Animation & Pivot Controls */}
          {activeTarget.type === 'group' && (
            <div className="p-3 bg-amber-950/25 border border-amber-500/40 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="material-symbols-outlined text-sm text-amber-400">folder_copy</span>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-200 truncate">
                    Group Pivot ({activeTarget.memberCount || 0} {activeTarget.memberCount === 1 ? 'object' : 'objects'})
                  </span>
                </div>
                {onOpenGroupPanel && (
                  <button
                    type="button"
                    onClick={() => onOpenGroupPanel(activeTarget.groupId)}
                    className="px-2 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-[10px] font-semibold flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
                    title="Manage group members and settings"
                  >
                    <span className="material-symbols-outlined text-xs">tune</span>
                    <span>Manage</span>
                  </button>
                )}
              </div>

              {Array.isArray(activeTarget.pivotPosition) && (
                <div className="flex items-center justify-between text-[10px] text-neutral-400 font-mono bg-black/40 px-2 py-1 rounded border border-neutral-800/80">
                  <span>Pivot Origin:</span>
                  <span className="text-amber-300">
                    ({activeTarget.pivotPosition.map((n) => Number(n).toFixed(2)).join(', ')})
                  </span>
                </div>
              )}

              <div className="grid grid-cols-4 gap-1">
                <button
                  type="button"
                  onClick={() => onSetGizmoMode?.('translate', activeTarget.groupId)}
                  className="py-1.5 px-1 rounded-lg bg-neutral-950 hover:bg-indigo-950/60 border border-neutral-800 hover:border-indigo-500/50 text-[10px] font-semibold text-neutral-200 flex flex-col items-center gap-0.5 cursor-pointer transition-colors"
                  title="Move entire group in viewport (W)"
                >
                  <span className="material-symbols-outlined text-xs text-indigo-400">open_with</span>
                  <span>Move</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSetGizmoMode?.('rotate', activeTarget.groupId)}
                  className="py-1.5 px-1 rounded-lg bg-neutral-950 hover:bg-rose-950/60 border border-neutral-800 hover:border-rose-500/50 text-[10px] font-semibold text-neutral-200 flex flex-col items-center gap-0.5 cursor-pointer transition-colors"
                  title="Rotate entire group around pivot (E)"
                >
                  <span className="material-symbols-outlined text-xs text-rose-400">rotate_right</span>
                  <span>Rotate</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSetGizmoMode?.('scale', activeTarget.groupId)}
                  className="py-1.5 px-1 rounded-lg bg-neutral-950 hover:bg-purple-950/60 border border-neutral-800 hover:border-purple-500/50 text-[10px] font-semibold text-neutral-200 flex flex-col items-center gap-0.5 cursor-pointer transition-colors"
                  title="Scale entire group around pivot (R)"
                >
                  <span className="material-symbols-outlined text-xs text-purple-400">aspect_ratio</span>
                  <span>Scale</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenOriginControls?.(activeTarget.targetKey)}
                  className="py-1.5 px-1 rounded-lg bg-neutral-950 hover:bg-amber-950/60 border border-neutral-800 hover:border-amber-500/50 text-[10px] font-semibold text-amber-200 flex flex-col items-center gap-0.5 cursor-pointer transition-colors"
                  title="Move or snap group pivot point without moving members (O)"
                >
                  <span className="material-symbols-outlined text-xs text-amber-400">my_location</span>
                  <span>Pivot</span>
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <p className="text-[9px] text-neutral-400 leading-snug">
                  Transform the group in the viewport or Transform tab, then click <strong className="text-amber-300">Keyframe</strong> (or enable <strong className="text-rose-300">Auto-Key</strong>).
                </p>
                {onRecenterGroupPivot && (
                  <button
                    type="button"
                    onClick={() => onRecenterGroupPivot(activeTarget.groupId)}
                    className="px-2 py-1 rounded bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-[10px] text-amber-300 font-semibold shrink-0 cursor-pointer transition-colors"
                    title="Recenter pivot onto group members' geometric center"
                  >
                    Center Pivot
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Point of Origin Pivot Animation Option */}
          {['geometry', 'text3d', 'customModel', 'mesh'].includes(activeTarget.type) && (
            <div className="p-2.5 bg-neutral-900/90 border border-amber-500/30 rounded-xl space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="material-symbols-outlined text-sm text-amber-400">my_location</span>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-200 truncate">
                    Origin Pivot
                  </span>
                  <span
                    className={`text-[9px] px-1.5 py-0.5 rounded font-mono font-bold ${
                      activeTarget.hasCustomOrigin
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                        : 'bg-neutral-800 text-neutral-400'
                    }`}
                  >
                    {activeTarget.hasCustomOrigin
                      ? `(${activeTarget.originOffset.map((n) => Number(n).toFixed(2)).join(', ')})`
                      : 'Center'}
                  </span>
                </div>
                {onOpenOriginControls && (
                  <button
                    type="button"
                    onClick={() => onOpenOriginControls(activeTarget.targetKey)}
                    className="px-2 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-[10px] font-semibold flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
                    title="Move, snap, or reset this object's Point of Origin"
                  >
                    <span className="material-symbols-outlined text-xs">open_with</span>
                    <span>Edit Origin</span>
                  </button>
                )}
              </div>
              <label className="flex items-center justify-between gap-2 text-[11px] text-neutral-300 cursor-pointer">
                <span className="leading-tight">
                  Animate from Point of Origin
                  <span className="block text-[9px] text-neutral-500">
                    {activeTarget.animateFromOrigin !== false
                      ? 'Rotations, scales & presets pivot around the custom origin'
                      : 'Animations pivot around the object’s geometric center'}
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={activeTarget.animateFromOrigin !== false}
                  onChange={(e) => {
                    const nextVal = e.target.checked;
                    runMutate(() => {
                      if (onToggleAnimateFromOrigin) {
                        onToggleAnimateFromOrigin(activeTarget.targetKey, nextVal);
                      } else {
                        manager?.setAnimateFromOrigin(activeTarget.targetKey, nextVal);
                      }
                    });
                  }}
                  className="rounded accent-amber-500 w-4 h-4 cursor-pointer shrink-0"
                />
              </label>
            </div>
          )}

          {/* Armature Rig Skeletal Preset Library & Bone Keyframing */}
          {activeTarget.type === 'armature' && (
            <>
              <div className="p-3 bg-cyan-950/25 border border-cyan-500/40 rounded-xl space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1">
                    <span className="material-symbols-outlined text-sm">accessibility_new</span>
                    <span>Skeletal Rig ({activeTarget.rigBoneCount || 0} bones)</span>
                  </span>
                  {onOpenRigPoseMode && (
                    <button
                      type="button"
                      onClick={() => onOpenRigPoseMode(activeTarget.targetKey)}
                      className="px-2 py-0.5 rounded bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/45 text-cyan-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-xs">accessibility_new</span>
                      <span>Pose Mode</span>
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onKeyframeRigBone?.(activeTarget.targetKey)}
                    className="py-1.5 px-2 rounded-lg bg-gradient-to-r from-amber-500 to-orange-600 hover:opacity-95 text-white font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer shadow-sm"
                  >
                    <span>◆</span>
                    <span>Key Selected Bone</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onKeyframeWholeRig?.(activeTarget.targetKey)}
                    className="py-1.5 px-2 rounded-lg bg-gradient-to-r from-indigo-600 to-purple-600 hover:opacity-95 text-white font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer shadow-sm"
                  >
                    <span>◆</span>
                    <span>Key Whole Pose</span>
                  </button>
                </div>
              </div>

              <RigPresetLibraryBrowser
                rigType={activeTarget.rigPresetType || 'humanoid'}
                currentTime={currentTime}
                hasActiveClip={Boolean(activeClip && activeClip.tracks?.length > 0)}
                onApplyPreset={(presetId, opts) =>
                  runMutate(() => {
                    manager.applyRigPreset(activeTarget.targetKey, presetId, opts);
                    onOpenTimeline?.();
                  })
                }
                onFlipActiveClip={() =>
                  runMutate(() => manager.flipRigClipFacing(activeTarget.targetKey, activeClip?.id))
                }
                onReverseActiveClip={() =>
                  runMutate(() => manager.reverseClip(activeTarget.targetKey, activeClip?.id))
                }
              />
            </>
          )}

          {/* Quick Keyframe Authoring Bar */}
          <div className="p-3 bg-neutral-900/90 border border-neutral-800 rounded-xl space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1">
                <span>◆</span>
                <span>Insert Keyframe @ {currentTime.toFixed(2)}s</span>
              </span>
              <button
                type="button"
                onClick={() => runMutate(() => manager.setAutoKey(!snapshot?.autoKeyEnabled))}
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border flex items-center gap-1 cursor-pointer ${
                  snapshot?.autoKeyEnabled
                    ? 'bg-rose-600/30 border-rose-400 text-rose-200'
                    : 'bg-neutral-950 border-neutral-700 text-neutral-400 hover:text-white'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${snapshot?.autoKeyEnabled ? 'bg-rose-400 animate-pulse' : 'bg-neutral-500'}`} />
                <span>Auto-Key {snapshot?.autoKeyEnabled ? 'ON' : 'OFF'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => runMutate(() => manager.insertTransformKeyframes(activeTarget.targetKey))}
                className="col-span-2 py-2 px-3 rounded-lg bg-gradient-to-r from-amber-600 to-orange-600 hover:opacity-95 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
              >
                <span>◆</span>
                <span>Keyframe Position, Rotation & Scale</span>
              </button>
              {activeAnimProps.slice(0, 6).map((item) => (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => runMutate(() => manager.insertOrUpdateKeyframe(activeTarget.targetKey, item.path))}
                  className="py-1.5 px-2 rounded-lg bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 hover:border-amber-500/40 text-neutral-200 font-semibold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                >
                  <span style={{ color: item.color }}>◆</span>
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* 1-Click Quick Motion Presets */}
          <div className="p-3 bg-neutral-900/90 border border-neutral-800 rounded-xl space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[10px] font-bold uppercase tracking-wider text-teal-300 flex items-center gap-1">
                <span className="material-symbols-outlined text-sm">auto_awesome</span>
                <span>1-Click Presets @ {currentTime.toFixed(2)}s</span>
              </span>
              <div className="flex items-center rounded-md bg-neutral-950 border border-neutral-800 p-0.5 text-[9px] font-bold">
                <button
                  type="button"
                  onClick={() => setPresetApplyMode('merge')}
                  className={`px-1.5 py-0.5 rounded cursor-pointer transition-colors ${
                    presetApplyMode === 'merge'
                      ? 'bg-teal-600 text-white'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                  title="Add preset keyframes into the current clip at the playhead without clearing existing keyframes or presets"
                >
                  Add / Layer
                </button>
                <button
                  type="button"
                  onClick={() => setPresetApplyMode('newClip')}
                  className={`px-1.5 py-0.5 rounded cursor-pointer transition-colors ${
                    presetApplyMode === 'newClip'
                      ? 'bg-indigo-600 text-white'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                  title="Create a separate clip for this preset"
                >
                  New Clip
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {QUICK_MOTION_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    runMutate(() =>
                      manager.applyQuickPreset(activeTarget.targetKey, preset.id, { mode: presetApplyMode })
                    )
                  }
                  className="p-2 rounded-lg bg-neutral-950 hover:bg-teal-950/50 border border-neutral-800 hover:border-teal-500/50 text-left transition-all cursor-pointer group"
                  title={`${preset.description} (${presetApplyMode === 'merge' ? 'Adds at playhead, keeping existing keys' : 'Creates a separate clip'})`}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-sm text-teal-400 group-hover:scale-110 transition-transform">
                      {preset.icon}
                    </span>
                    <span className="font-semibold text-[11px] text-neutral-100 truncate">
                      {preset.name}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Clip Manager & Playback Settings */}
          <div className="p-3 bg-neutral-900/90 border border-neutral-800 rounded-xl space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-300 flex items-center gap-1">
                <span className="material-symbols-outlined text-sm text-purple-400">video_library</span>
                <span>Animation Clips ({activeTarget.clips.length})</span>
              </span>
              <button
                type="button"
                onClick={() => runMutate(() => manager.createCustomClip(activeTarget.targetKey))}
                className="px-2 py-1 rounded-lg bg-purple-600/30 hover:bg-purple-600/50 border border-purple-500/40 text-purple-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <span className="material-symbols-outlined text-xs">add</span>
                <span>New Clip</span>
              </button>
            </div>

            {activeTarget.clips.length === 0 ? (
              <p className="text-[11px] text-neutral-500 italic">
                No clips on this object yet. Pick a 1-Click Motion Preset or insert a keyframe above!
              </p>
            ) : (
              <>
                {/* Clip Selector + Actions */}
                <div className="flex items-center gap-1.5">
                  <select
                    value={activeClip?.id || ''}
                    onChange={(e) => runMutate(() => manager.setActiveClip(activeTarget.targetKey, e.target.value))}
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-neutral-950 border border-neutral-700 text-xs text-white focus:outline-none focus:border-purple-400 cursor-pointer"
                  >
                    {activeTarget.clips.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.isEmbedded ? '[Embedded GLB]' : `[${c.tracks.length} tracks]`}
                      </option>
                    ))}
                  </select>

                  {activeClip && (
                    <>
                      <button
                        type="button"
                        onClick={() => runMutate(() => manager.reverseClip(activeTarget.targetKey, activeClip.id))}
                        className="p-1.5 rounded-lg bg-neutral-800 hover:bg-amber-600/40 text-amber-300 cursor-pointer"
                        title="Reverse clip playback direction (swap forward ↔ backwards)"
                      >
                        <span className="material-symbols-outlined text-sm">fast_rewind</span>
                      </button>
                      {activeTarget.type === 'armature' && (
                        <button
                          type="button"
                          onClick={() => runMutate(() => manager.flipRigClipFacing(activeTarget.targetKey, activeClip.id))}
                          className="p-1.5 rounded-lg bg-neutral-800 hover:bg-cyan-600/40 text-cyan-300 cursor-pointer"
                          title="Flip rig clip orientation 180° (Front ↔ Back)"
                        >
                          <span className="material-symbols-outlined text-sm">360</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => runMutate(() => manager.duplicateClipAsEditable(activeTarget.targetKey, activeClip.id))}
                        className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 cursor-pointer"
                        title="Duplicate clip as editable custom clip"
                      >
                        <span className="material-symbols-outlined text-sm">content_copy</span>
                      </button>
                      {!activeClip.isEmbedded && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingClipId(activeClip.id);
                              setRenameText(activeClip.name);
                            }}
                            className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 cursor-pointer"
                            title="Rename clip"
                          >
                            <span className="material-symbols-outlined text-sm">edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => runMutate(() => manager.deleteClip(activeTarget.targetKey, activeClip.id))}
                            className="p-1.5 rounded-lg bg-red-950/50 hover:bg-red-900 text-red-300 cursor-pointer"
                            title="Delete clip"
                          >
                            <span className="material-symbols-outlined text-sm">delete</span>
                          </button>
                        </>
                      )}
                    </>
                  )}
                </div>

                {/* Inline Rename Input */}
                {renamingClipId && activeClip && renamingClipId === activeClip.id && (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={renameText}
                      onChange={(e) => setRenameText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          runMutate(() => manager.renameClip(activeTarget.targetKey, activeClip.id, renameText));
                          setRenamingClipId(null);
                        }
                      }}
                      className="flex-1 px-2 py-1 rounded bg-neutral-950 border border-purple-400 text-xs text-white focus:outline-none"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => {
                        runMutate(() => manager.renameClip(activeTarget.targetKey, activeClip.id, renameText));
                        setRenamingClipId(null);
                      }}
                      className="px-2 py-1 rounded bg-purple-600 text-white text-[10px] font-bold cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                )}

                {/* Active Clip Properties */}
                {activeClip && (
                  <div className="space-y-2.5 pt-2 border-t border-neutral-800">
                    {/* Loop Mode Pills */}
                    <div className="space-y-1">
                      <span className="text-[10px] text-neutral-400 font-semibold block">Loop Mode</span>
                      <div className="grid grid-cols-3 gap-1">
                        {ANIMATION_LOOP_MODES.map((lm) => (
                          <button
                            key={lm.id}
                            type="button"
                            onClick={() =>
                              runMutate(() =>
                                manager.updateClipSettings(activeTarget.targetKey, activeClip.id, { loopMode: lm.id })
                              )
                            }
                            className={`py-1 px-1.5 rounded-lg border text-[10px] font-semibold flex items-center justify-center gap-1 cursor-pointer ${
                              activeClip.loopMode === lm.id
                                ? 'bg-purple-600/35 border-purple-400 text-white'
                                : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white'
                            }`}
                          >
                            <span className="material-symbols-outlined text-xs">{lm.icon}</span>
                            <span>{lm.label.split(' ')[0]}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {activeClip.loopMode === 'once' && (
                      <label className="flex items-center justify-between p-2 rounded-lg bg-neutral-950 border border-neutral-800 cursor-pointer">
                        <span className="text-[11px] text-neutral-300">Hold Final Pose (Clamp)</span>
                        <input
                          type="checkbox"
                          checked={activeClip.clampWhenFinished !== false}
                          onChange={(e) =>
                            runMutate(() =>
                              manager.updateClipSettings(activeTarget.targetKey, activeClip.id, {
                                clampWhenFinished: e.target.checked
                              })
                            )
                          }
                          className="rounded text-purple-500 cursor-pointer"
                        />
                      </label>
                    )}

                    {/* Clip Duration & Speed (timeScale) */}
                    <div className="grid grid-cols-2 gap-2">
                      {!activeClip.isEmbedded && (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="text-neutral-400">Clip Duration</span>
                            <button
                              type="button"
                              onClick={() =>
                                runMutate(() =>
                                  manager.updateClipSettings(activeTarget.targetKey, activeClip.id, {
                                    customDurationLocked: !activeClip.customDurationLocked
                                  })
                                )
                              }
                              className={`text-[9px] font-mono px-1 rounded cursor-pointer ${
                                activeClip.customDurationLocked
                                  ? 'bg-purple-500/25 text-purple-200'
                                  : 'bg-neutral-800 text-neutral-400 hover:text-white'
                              }`}
                              title={activeClip.customDurationLocked ? 'Duration locked (click to sync with timeline)' : 'Synced to timeline (click to lock custom length)'}
                            >
                              {activeClip.customDurationLocked ? 'Locked' : 'Sync'}
                            </button>
                          </div>
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min={0.2}
                              max={60}
                              step={0.1}
                              value={Number(activeClip.duration || 1).toFixed(2)}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value);
                                if (Number.isFinite(val) && val >= 0.2) {
                                  runMutate(() =>
                                    manager.updateClipSettings(activeTarget.targetKey, activeClip.id, {
                                      duration: val,
                                      customDurationLocked: true
                                    })
                                  );
                                }
                              }}
                              className="w-full px-2 py-1 rounded bg-neutral-950 border border-neutral-800 text-[11px] font-mono text-purple-200 focus:outline-none focus:border-purple-400"
                            />
                            <span className="text-[10px] text-neutral-500">s</span>
                          </div>
                        </div>
                      )}

                      <div className={`space-y-1 ${activeClip.isEmbedded ? 'col-span-2' : ''}`}>
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="text-neutral-400">Clip Speed</span>
                          <div className="flex items-center gap-1">
                            <span className="font-mono text-purple-300">{Number(activeClip.timeScale).toFixed(2)}x</span>
                            {Math.abs(Number(activeClip.timeScale) - 1.0) > 0.01 && (
                              <button
                                type="button"
                                onClick={() =>
                                  runMutate(() =>
                                    manager.updateClipSettings(activeTarget.targetKey, activeClip.id, { timeScale: 1.0 })
                                  )
                                }
                                className="text-[9px] px-1 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-300 cursor-pointer"
                                title="Reset speed to 1.0x"
                              >
                                1x
                              </button>
                            )}
                          </div>
                        </div>
                        <input
                          type="range"
                          min={0.1}
                          max={3.0}
                          step={0.05}
                          value={Math.max(0.1, Number(activeClip.timeScale) || 1.0)}
                          onPointerDown={() => onBeforeMutate?.()}
                          onChange={(e) =>
                            manager?.updateClipSettings(activeTarget.targetKey, activeClip.id, {
                              timeScale: parseFloat(e.target.value)
                            })
                          }
                          className="w-full accent-purple-500 cursor-pointer"
                        />
                      </div>
                    </div>

                    {/* Weight & Blend Mode */}
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-neutral-400">Weight</span>
                          <span className="font-mono text-sky-300">{Math.round(Number(activeClip.weight) * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={activeClip.weight}
                          onPointerDown={() => onBeforeMutate?.()}
                          onChange={(e) =>
                            manager?.updateClipSettings(activeTarget.targetKey, activeClip.id, {
                              weight: parseFloat(e.target.value),
                              enabled: parseFloat(e.target.value) > 0
                            })
                          }
                          className="w-full accent-sky-500 cursor-pointer"
                        />
                      </div>

                      <div className="space-y-1">
                        <span className="text-[11px] text-neutral-400 block">Blend Mode</span>
                        <select
                          value={activeClip.blendMode || 'normal'}
                          onChange={(e) =>
                            runMutate(() =>
                              manager.updateClipSettings(activeTarget.targetKey, activeClip.id, {
                                blendMode: e.target.value
                              })
                            )
                          }
                          className="w-full px-2 py-1 rounded bg-neutral-950 border border-neutral-800 text-[11px] text-neutral-200 cursor-pointer"
                          title="Normal replaces base pose; Additive layers bone offsets cleanly on top of another playing clip"
                        >
                          <option value="normal">Normal (Override)</option>
                          <option value="additive">Additive (Layer On Top)</option>
                        </select>
                      </div>
                    </div>

                    {/* Rig Body-Part Bone Mask (for layering e.g. Upper Body Wave over Lower Body Walk) */}
                    {activeTarget.type === 'armature' && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="text-cyan-300 font-semibold">Body-Part Bone Mask</span>
                          <span className="text-neutral-500 text-[9px]">Isolate bones for layering</span>
                        </div>
                        <div className="grid grid-cols-3 gap-1">
                          {RIG_BONE_MASK_PRESETS.map((mask) => {
                            const isActiveMask = (activeClip.boneMask || 'all') === mask.id;
                            return (
                              <button
                                key={mask.id}
                                type="button"
                                onClick={() =>
                                  runMutate(() =>
                                    manager.setClipBoneMask(activeTarget.targetKey, activeClip.id, mask.id)
                                  )
                                }
                                className={`py-1 px-1.5 rounded-md border text-[10px] font-semibold truncate cursor-pointer transition-colors ${
                                  isActiveMask
                                    ? 'bg-cyan-500/25 border-cyan-400 text-cyan-100'
                                    : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white'
                                }`}
                                title={mask.description}
                              >
                                {mask.shortLabel}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Track Interpolation Modes (Bulk Set-All + Search + Per-Track Mute/Solo & Mode) */}
                    {activeClip.tracks.length > 0 && (() => {
                      const q = trackFilter.trim().toLowerCase();
                      const visibleTracks = q
                        ? activeClip.tracks.filter(
                            (tr) =>
                              tr.label.toLowerCase().includes(q) ||
                              tr.name.toLowerCase().includes(q)
                          )
                        : activeClip.tracks;
                      return (
                        <div className="space-y-1.5 pt-2 border-t border-neutral-800">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-300">
                              Track Interpolation ({activeClip.tracks.length})
                            </span>
                            <div className="flex items-center gap-1">
                              <span className="text-[9px] text-neutral-500">All:</span>
                              {INTERPOLATION_MODES.map((im) => (
                                <button
                                  key={im.id}
                                  type="button"
                                  onClick={() =>
                                    runMutate(() =>
                                      manager.setAllTracksInterpolation(activeTarget.targetKey, activeClip.id, im.id)
                                    )
                                  }
                                  className="px-1.5 py-0.5 rounded bg-neutral-950 hover:bg-indigo-600/35 border border-neutral-800 hover:border-indigo-400/50 text-[9px] font-semibold text-indigo-200 cursor-pointer transition-colors"
                                  title={`Apply ${im.label} interpolation to all ${activeClip.tracks.length} tracks`}
                                >
                                  {im.id === 'smooth' ? 'Smooth' : im.id === 'step' ? 'Step' : 'Linear'}
                                </button>
                              ))}
                            </div>
                          </div>

                          {activeClip.tracks.length > 6 && (
                            <input
                              type="text"
                              value={trackFilter}
                              onChange={(e) => setTrackFilter(e.target.value)}
                              placeholder="Filter bone / property tracks..."
                              className="w-full px-2 py-1 rounded-md bg-neutral-950 border border-neutral-800 text-[10px] text-neutral-200 placeholder:text-neutral-500 focus:outline-none focus:border-indigo-400"
                            />
                          )}

                          <div className="space-y-1 max-h-44 overflow-y-auto pr-1">
                            {visibleTracks.map((tr) => (
                              <div
                                key={tr.name}
                                className={`flex items-center justify-between gap-1.5 p-1.5 rounded-lg bg-neutral-950 border transition-opacity ${
                                  tr.muted
                                    ? 'border-neutral-800/60 opacity-45'
                                    : tr.solo
                                      ? 'border-amber-400/50'
                                      : 'border-neutral-800'
                                }`}
                              >
                                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: tr.color }} />
                                  <span className="text-[11px] text-neutral-200 truncate" title={tr.name}>
                                    {tr.label}
                                  </span>
                                  <span className="text-[9px] font-mono text-neutral-500 shrink-0">
                                    ({tr.times.length})
                                  </span>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      runMutate(() =>
                                        manager.toggleTrackMute(activeTarget.targetKey, activeClip.id, tr.name)
                                      )
                                    }
                                    className={`w-5 h-5 rounded text-[9px] font-bold cursor-pointer border ${
                                      tr.muted
                                        ? 'bg-rose-600/35 border-rose-400 text-rose-200'
                                        : 'bg-neutral-900 border-neutral-700 text-neutral-400 hover:text-white'
                                    }`}
                                    title={tr.muted ? 'Unmute track' : 'Mute track'}
                                  >
                                    M
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      runMutate(() =>
                                        manager.toggleTrackSolo(activeTarget.targetKey, activeClip.id, tr.name)
                                      )
                                    }
                                    className={`w-5 h-5 rounded text-[9px] font-bold cursor-pointer border ${
                                      tr.solo
                                        ? 'bg-amber-500/35 border-amber-400 text-amber-200'
                                        : 'bg-neutral-900 border-neutral-700 text-neutral-400 hover:text-white'
                                    }`}
                                    title={tr.solo ? 'Unsolo track' : 'Solo track'}
                                  >
                                    S
                                  </button>
                                  <select
                                    value={tr.interpolation}
                                    onChange={(e) =>
                                      runMutate(() =>
                                        manager.setTrackInterpolation(
                                          activeTarget.targetKey,
                                          activeClip.id,
                                          tr.name,
                                          e.target.value
                                        )
                                      )
                                    }
                                    className="px-1.5 py-0.5 rounded bg-neutral-900 border border-neutral-700 text-[10px] text-indigo-300 cursor-pointer"
                                  >
                                    {INTERPOLATION_MODES.map((im) => (
                                      <option key={im.id} value={im.id}>
                                        {im.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}

                {/* Multi-Clip Layering & Crossfade */}
                {activeTarget.clips.length === 1 && activeTarget.type === 'armature' && (
                  <div className="p-2 rounded-lg bg-sky-950/20 border border-sky-500/25 text-[10px] text-sky-200/80 flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-sm text-sky-400 shrink-0">layers</span>
                    <span>
                      Tip: Add a 2nd preset in <strong>New Clip</strong> mode to blend multiple clips (e.g. Lower-Body Walk + Upper-Body Wave) or create saved Crossfade sequences.
                    </span>
                  </div>
                )}

                {activeTarget.clips.length >= 2 && (() => {
                  const hasAnySequenced = activeTarget.clips.some(
                    (c) => (Number(c.startOffset) || 0) > 0 || (c.endTime !== null && c.endTime !== undefined)
                  );
                  return (
                    <div className="space-y-2.5 pt-2.5 border-t border-neutral-800">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-sky-300 flex items-center gap-1">
                          <span className="material-symbols-outlined text-xs">layers</span>
                          <span>Multi-Clip Layering &amp; Crossfade</span>
                        </span>
                        <span className="text-[10px] font-mono text-sky-200">
                          Fade: {crossfadeDuration.toFixed(1)}s
                        </span>
                      </div>

                      <input
                        type="range"
                        min={0.1}
                        max={2.0}
                        step={0.1}
                        value={crossfadeDuration}
                        onChange={(e) => setCrossfadeDuration(parseFloat(e.target.value))}
                        className="w-full accent-sky-500 cursor-pointer"
                      />

                      {/* Persistent Crossfade Sequence Controls (Saved to Product Preview & AR Experience!) */}
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            runMutate(() =>
                              manager.autoSequenceClips(activeTarget.targetKey, crossfadeDuration)
                            )
                          }
                          className="py-1.5 px-2 rounded-lg bg-gradient-to-r from-sky-600/40 to-indigo-600/40 hover:from-sky-500/50 hover:to-indigo-500/50 border border-sky-400/45 text-sky-100 text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                          title="Chain clips back-to-back with smooth saved crossfades (plays identically in Product Preview & AR Experience)"
                        >
                          <span className="material-symbols-outlined text-xs">queue_play_next</span>
                          <span>Sequence &amp; Fade</span>
                        </button>
                        <button
                          type="button"
                          disabled={!hasAnySequenced}
                          onClick={() =>
                            runMutate(() => manager.clearClipSequence(activeTarget.targetKey))
                          }
                          className="py-1.5 px-2 rounded-lg bg-neutral-950 hover:bg-neutral-800 disabled:opacity-35 border border-neutral-700 text-neutral-300 text-[10px] font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                          title="Clear sequence timing so enabled clips layer simultaneously from 0s"
                        >
                          <span className="material-symbols-outlined text-xs">layers_clear</span>
                          <span>Layer Together</span>
                        </button>
                      </div>

                      {/* Per-Clip Layer Mixer Rows */}
                      <div className="space-y-1.5">
                        {activeTarget.clips.map((c) => {
                          const isCurr = c.id === activeClip?.id;
                          const isSequenced = c.endTime !== null && c.endTime !== undefined;
                          return (
                            <div
                              key={c.id}
                              className={`p-2 rounded-lg bg-neutral-950 border space-y-1.5 ${
                                isCurr
                                  ? 'border-sky-400/50'
                                  : c.enabled
                                    ? 'border-emerald-500/35'
                                    : 'border-neutral-800'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1.5">
                                <label className="flex items-center gap-1.5 min-w-0 cursor-pointer flex-1">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(c.enabled)}
                                    onChange={(e) =>
                                      runMutate(() =>
                                        manager.updateClipSettings(activeTarget.targetKey, c.id, {
                                          enabled: e.target.checked,
                                          weight: e.target.checked ? (c.weight || 1.0) : 0
                                        })
                                      )
                                    }
                                    className="rounded text-sky-500 cursor-pointer"
                                  />
                                  <span className="text-[11px] font-semibold text-neutral-100 truncate">
                                    {c.name}
                                  </span>
                                  {isCurr && (
                                    <span className="text-[8px] uppercase font-bold px-1 py-0.2 rounded bg-sky-500/25 text-sky-300 shrink-0">
                                      Active
                                    </span>
                                  )}
                                </label>

                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      runMutate(() =>
                                        manager.updateClipSettings(activeTarget.targetKey, c.id, {
                                          blendMode: c.blendMode === 'additive' ? 'normal' : 'additive'
                                        })
                                      )
                                    }
                                    className={`px-1.5 py-0.5 rounded text-[9px] font-bold border cursor-pointer ${
                                      c.blendMode === 'additive'
                                        ? 'bg-fuchsia-600/30 border-fuchsia-400 text-fuchsia-200'
                                        : 'bg-neutral-900 border-neutral-700 text-neutral-400 hover:text-white'
                                    }`}
                                    title="Toggle Normal vs Additive layering"
                                  >
                                    {c.blendMode === 'additive' ? 'ADD' : 'NORM'}
                                  </button>
                                  {!isCurr && activeClip && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        runMutate(() =>
                                          manager.crossfadeTo(activeTarget.targetKey, activeClip.id, c.id, crossfadeDuration, true)
                                        )
                                      }
                                      className="px-1.5 py-0.5 rounded bg-sky-600/30 hover:bg-sky-600/50 border border-sky-400/40 text-sky-200 text-[9px] font-semibold cursor-pointer"
                                      title={`Live crossfade from "${activeClip.name}" into "${c.name}" over ${crossfadeDuration.toFixed(1)}s`}
                                    >
                                      Fade To
                                    </button>
                                  )}
                                </div>
                              </div>

                              {/* Inline Weight Slider + Rig Body Mask + Sequence Range */}
                              {c.enabled && (
                                <div className="flex items-center gap-2">
                                  <span className="text-[9px] font-mono text-sky-300 w-7 shrink-0">
                                    {Math.round(Number(c.weight) * 100)}%
                                  </span>
                                  <input
                                    type="range"
                                    min={0}
                                    max={1}
                                    step={0.05}
                                    value={c.weight}
                                    onPointerDown={() => onBeforeMutate?.()}
                                    onChange={(e) =>
                                      manager?.updateClipSettings(activeTarget.targetKey, c.id, {
                                        weight: parseFloat(e.target.value)
                                      })
                                    }
                                    className="flex-1 accent-sky-500 cursor-pointer h-1"
                                  />
                                  {activeTarget.type === 'armature' && (
                                    <select
                                      value={c.boneMask || 'all'}
                                      onChange={(e) =>
                                        runMutate(() =>
                                          manager.setClipBoneMask(activeTarget.targetKey, c.id, e.target.value)
                                        )
                                      }
                                      className="px-1 py-0.5 rounded bg-neutral-900 border border-neutral-700 text-[9px] text-cyan-200 cursor-pointer shrink-0"
                                      title="Body-part bone mask for this clip layer"
                                    >
                                      {RIG_BONE_MASK_PRESETS.map((m) => (
                                        <option key={m.id} value={m.id}>
                                          {m.shortLabel}
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                </div>
                              )}

                              {isSequenced && (
                                <div className="text-[9px] font-mono text-indigo-300/90 flex items-center justify-between">
                                  <span>
                                    Window: {Number(c.startOffset || 0).toFixed(1)}s – {Number(c.endTime).toFixed(1)}s
                                  </span>
                                  <span>
                                    In {Number(c.fadeIn || 0).toFixed(1)}s / Out {Number(c.fadeOut || 0).toFixed(1)}s
                                  </span>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
              </>
            )}
          </div>

          {/* Morph Target / Blendshape Sliders (Auto-detected on imported meshes!) */}
          {activeTarget.morphTargets && activeTarget.morphTargets.length > 0 && (
            <div className="p-3 bg-neutral-900/90 border border-rose-500/35 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-rose-300 flex items-center gap-1">
                  <span className="material-symbols-outlined text-sm">face</span>
                  <span>Morph Targets / Blendshapes ({activeTarget.morphTargets.length})</span>
                </span>
              </div>
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {activeTarget.morphTargets.map((mt) => (
                  <div key={`${mt.meshUuid}_${mt.index}`} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-neutral-200 truncate">{mt.name}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-mono text-rose-300">{mt.value.toFixed(2)}</span>
                        <button
                          type="button"
                          onClick={() =>
                            runMutate(() =>
                              manager.insertOrUpdateKeyframe(activeTarget.targetKey, mt.trackPath, {
                                value: [mt.value]
                              })
                            )
                          }
                          className="px-1.5 py-0.2 rounded bg-amber-500/20 hover:bg-amber-500/40 text-amber-300 border border-amber-500/40 text-[10px] cursor-pointer"
                          title={`Keyframe ${mt.name}`}
                        >
                          ◆
                        </button>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={mt.value}
                      onChange={(e) =>
                        manager?.setMorphTargetInfluence(
                          activeTarget.targetKey,
                          mt.meshUuid,
                          mt.index,
                          parseFloat(e.target.value)
                        )
                      }
                      className="w-full accent-rose-500 cursor-pointer"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* AR Experience Camera Feed Settings */}
      <div className="p-3 bg-emerald-950/25 border border-emerald-500/35 rounded-xl space-y-2">
        <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1">
          <span className="material-symbols-outlined text-sm">photo_camera</span>
          <span>AR Camera Experience Controls</span>
        </span>

        <label className="flex items-center justify-between gap-2 cursor-pointer text-[11px] text-neutral-200">
          <span>Auto-play animations when marker is scanned</span>
          <input
            type="checkbox"
            checked={snapshot?.autoPlayOnMarker !== false}
            onChange={(e) => runMutate(() => manager.setArSettings({ autoPlayOnMarker: e.target.checked }))}
            className="rounded text-emerald-500 cursor-pointer"
          />
        </label>

        <label className="flex items-center justify-between gap-2 cursor-pointer text-[11px] text-neutral-200">
          <span>Show Play / Pause / Reset controls on camera feed</span>
          <input
            type="checkbox"
            checked={snapshot?.showArControls !== false}
            onChange={(e) => runMutate(() => manager.setArSettings({ showArControls: e.target.checked }))}
            className="rounded text-emerald-500 cursor-pointer"
          />
        </label>
      </div>
    </div>
  );
}
