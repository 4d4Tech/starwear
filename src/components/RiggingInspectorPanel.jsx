/* eslint-disable react/prop-types */
import { useState, useMemo } from 'react';
import { RIG_PRESET_META } from '../rigging/rigTemplates';
import RigPresetLibraryBrowser from './RigPresetLibraryBrowser';

const MODE_TABS = [
  { id: 'object', label: 'Object', icon: 'view_in_ar' },
  { id: 'edit', label: 'Edit Rig', icon: 'account_tree' },
  { id: 'pose', label: 'Pose', icon: 'accessibility_new' },
  { id: 'weight', label: 'Weights', icon: 'brush' }
];

/**
 * RiggingInspectorPanel — Clean, intuitive sidebar inspector for the Armature & Rigging Engine.
 *
 * Covers:
 *  - Quick-Rig Templates (Humanoid, Quadruped with tail/ear options, Avian, Custom Bone)
 *  - Contextual Mode Switcher (Object / Edit Rig / Pose / Weights)
 *  - Edit Rig Tools (Add/Extrude, Subdivide, Delete, X-Symmetry, Auto-Fit, Center-of-Volume placement)
 *  - Auto-Skinning Bind / Unbind + collapsible Auto-Weight Settings (Falloff, Smoothing, Bleed Prevention)
 *  - Rigid Prop Parenting (Parent Prop to Bone)
 *  - Pose Tools (Reset Bone/All, Copy/Paste, Mirror L<->R, Keyframe Bone, Keyframe Whole Pose, Limb IK toggles)
 *  - Weight Paint Tools (Brush Radius, Strength, Add/Subtract/Smooth, Mirror, Normalize)
 *  - Nested Bone Outliner Hierarchy Tree (visibility, lock, inline rename, click-to-select)
 */
export default function RiggingInspectorPanel({
  rigSnapshot,
  selectedTargetInfo = null,
  availableBindTargets = [],
  availablePropTargets = [],
  bindingProgress = null,
  brushSettings = { radius: 0.14, strength: 0.35, mode: 'add', mirrorStrokes: true },
  customBonePlaceMode = false,
  currentTime = 0,
  onCreateFromPreset,
  onDeleteArmature,
  onSelectArmature,
  onChangeMode,
  onToggleSymmetry,
  onAutoFit,
  onExtrudeBone,
  onSubdivideBone,
  onDeleteBone,
  onSelectBone,
  onRenameBone,
  onToggleBoneVisibility,
  onToggleBoneLock,
  onReparentBone,
  onToggleCustomBonePlaceMode,
  onBindMesh,
  onUnbindMesh,
  onUpdateAutoWeightSettings,
  onAttachPropToBone,
  onDetachPropFromBone,
  onResetBonePose,
  onResetAllPose,
  onCopyPose,
  onPastePose,
  onMirrorPose,
  onToggleIKChain,
  onKeyframeSelectedBone,
  onKeyframeWholeRig,
  onApplyRigPreset,
  onFlipRigFacing,
  onFlipActiveRigClip,
  onReverseActiveRigClip,
  hasActiveRigClip = false,
  onOpenTimeline,
  onUpdateBrushSettings,
  onNormalizeWeights
}) {
  const [showAdvancedWeights, setShowAdvancedWeights] = useState(false);
  const [quadrupedTailSegs, setQuadrupedTailSegs] = useState(4);
  const [quadrupedEars, setQuadrupedEars] = useState(true);
  const [humanoidDetailedFingers, setHumanoidDetailedFingers] = useState(false);
  const [renamingBoneId, setRenamingBoneId] = useState(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [selectedBindKey, setSelectedBindKey] = useState('');
  const [selectedPropKey, setSelectedPropKey] = useState('');
  const [collapsedBones, setCollapsedBones] = useState({});

  const armatures = useMemo(() => rigSnapshot?.armatures || [], [rigSnapshot]);
  const activeArmature = useMemo(
    () => armatures.find((a) => a.id === rigSnapshot?.activeArmatureId) || armatures[0] || null,
    [armatures, rigSnapshot?.activeArmatureId]
  );

  const mode = rigSnapshot?.mode || 'object';
  const selectedBoneId = rigSnapshot?.selectedBoneId || null;
  const selectedBone = useMemo(
    () => activeArmature?.bones?.find((b) => b.id === selectedBoneId) || null,
    [activeArmature, selectedBoneId]
  );

  // Build parent -> children map for nested bone hierarchy tree
  const { rootBones, childrenByParent } = useMemo(() => {
    const bones = activeArmature?.bones || [];
    const byParent = new Map();
    const roots = [];
    bones.forEach((b) => {
      if (!b.parentId) {
        roots.push(b);
      } else {
        if (!byParent.has(b.parentId)) byParent.set(b.parentId, []);
        byParent.get(b.parentId).push(b);
      }
    });
    return { rootBones: roots, childrenByParent: byParent };
  }, [activeArmature]);

  const effectiveBindKey = selectedBindKey || (
    selectedTargetInfo && ['model', 'customModel', 'geometry', 'group'].includes(selectedTargetInfo.type)
      ? `${selectedTargetInfo.type}:${selectedTargetInfo.id}`
      : (availableBindTargets[0] ? `${availableBindTargets[0].type}:${availableBindTargets[0].id}` : '')
  );

  const renderBoneNode = (bone, depth = 0) => {
    const children = childrenByParent.get(bone.id) || [];
    const isCollapsed = Boolean(collapsedBones[bone.id]);
    const isSelected = bone.id === selectedBoneId;
    const isRenaming = bone.id === renamingBoneId;
    const sideColor =
      bone.symmetrySide === 'L'
        ? 'text-blue-400'
        : bone.symmetrySide === 'R'
          ? 'text-orange-400'
          : 'text-cyan-400';

    return (
      <div key={bone.id}>
        <div
          onClick={() => !isRenaming && onSelectBone?.(bone.id, 'head')}
          style={{ paddingLeft: `${8 + depth * 12}px` }}
          className={`pr-2 py-1 rounded-md flex items-center justify-between gap-1 cursor-pointer transition-colors text-[11px] ${
            isSelected
              ? 'bg-amber-500/20 border border-amber-400/50 text-amber-100'
              : 'hover:bg-neutral-800/70 text-neutral-300 border border-transparent'
          }`}
        >
          <div className="flex items-center gap-1 min-w-0 flex-1">
            {children.length > 0 ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setCollapsedBones((prev) => ({ ...prev, [bone.id]: !prev[bone.id] }));
                }}
                className="w-4 h-4 flex items-center justify-center text-neutral-500 hover:text-white shrink-0"
              >
                <span className="material-symbols-outlined text-[13px]">
                  {isCollapsed ? 'chevron_right' : 'expand_more'}
                </span>
              </button>
            ) : (
              <span className="w-4 shrink-0" />
            )}
            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              bone.symmetrySide === 'L' ? 'bg-blue-400' : bone.symmetrySide === 'R' ? 'bg-orange-400' : 'bg-cyan-400'
            }`} />

            {isRenaming ? (
              <input
                type="text"
                autoFocus
                value={renameDraft}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => setRenameDraft(e.target.value)}
                onFocus={(e) => e.target.select()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    onRenameBone?.(bone.id, renameDraft);
                    setRenamingBoneId(null);
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setRenamingBoneId(null);
                  }
                }}
                onBlur={() => {
                  if (renameDraft.trim()) onRenameBone?.(bone.id, renameDraft);
                  setRenamingBoneId(null);
                }}
                className="w-full min-w-0 px-1.5 py-0.5 rounded bg-neutral-950 border border-amber-400 text-[11px] text-white focus:outline-none"
              />
            ) : (
              <span
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setRenamingBoneId(bone.id);
                  setRenameDraft(bone.name);
                }}
                className={`truncate font-medium ${bone.visible === false ? 'opacity-40 line-through' : ''} ${isSelected ? 'font-bold text-white' : ''}`}
                title={`${bone.name} (Double-click to rename)`}
              >
                {bone.name}
              </span>
            )}
          </div>

          {!isRenaming && (
            <div className="flex items-center gap-0.5 shrink-0">
              <span className={`text-[9px] font-mono mr-0.5 ${sideColor}`}>
                {bone.symmetrySide}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleBoneVisibility?.(bone.id);
                }}
                className="w-5 h-5 rounded flex items-center justify-center text-neutral-500 hover:text-white cursor-pointer"
                title={bone.visible === false ? 'Show Bone' : 'Hide Bone'}
              >
                <span className="material-symbols-outlined text-[13px]">
                  {bone.visible === false ? 'visibility_off' : 'visibility'}
                </span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleBoneLock?.(bone.id);
                }}
                className={`w-5 h-5 rounded flex items-center justify-center cursor-pointer ${
                  bone.locked ? 'text-amber-400' : 'text-neutral-500 hover:text-white'
                }`}
                title={bone.locked ? 'Unlock Bone' : 'Lock Bone'}
              >
                <span className="material-symbols-outlined text-[13px]">
                  {bone.locked ? 'lock' : 'lock_open'}
                </span>
              </button>
            </div>
          )}
        </div>

        {!isCollapsed && children.map((child) => renderBoneNode(child, depth + 1))}
      </div>
    );
  };

  return (
    <div className="space-y-3.5 text-xs text-neutral-200">
      {/* Header & Quick-Rig Template Generator */}
      <div className="p-3 bg-gradient-to-br from-cyan-950/35 via-neutral-900 to-indigo-950/30 border border-cyan-500/35 rounded-xl space-y-2.5 shadow-sm">
        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-cyan-500/20">
          <div className="flex items-center gap-1.5">
            <span className="material-symbols-outlined text-base text-cyan-400">accessibility_new</span>
            <h2 className="text-xs font-bold uppercase tracking-wider text-cyan-200">
              Armature &amp; Rigging
            </h2>
          </div>
          {activeArmature && (
            <span className={`text-[9px] font-mono uppercase px-1.5 py-0.5 rounded font-bold ${
              activeArmature.isBound
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                : 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
            }`}>
              {activeArmature.isBound ? `Bound (${activeArmature.boundMeshCount})` : 'Unbound'}
            </span>
          )}
        </div>

        {/* Target Mesh Selector for Quick-Rig */}
        <div className="space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
            Target Mesh / Model
          </span>
          <select
            value={effectiveBindKey}
            onChange={(e) => setSelectedBindKey(e.target.value)}
            className="w-full px-2 py-1.5 rounded-lg bg-neutral-950 border border-neutral-800 text-[11px] text-neutral-100 focus:outline-none focus:border-cyan-400 cursor-pointer"
          >
            {availableBindTargets.length === 0 ? (
              <option value="">No mesh in scene (add a model or shape first)</option>
            ) : (
              availableBindTargets.map((t) => (
                <option key={`${t.type}:${t.id}`} value={`${t.type}:${t.id}`}>
                  {t.label}
                </option>
              ))
            )}
          </select>
        </div>

        {/* Quick-Rig Template Cards */}
        <div className="space-y-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
            Quick-Rig Presets (Auto-Fit)
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            {RIG_PRESET_META.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() =>
                  onCreateFromPreset?.(preset.id, effectiveBindKey, {
                    tailSegments: quadrupedTailSegs,
                    includeEars: quadrupedEars,
                    detailedFingers: humanoidDetailedFingers
                  })
                }
                className="p-2 rounded-lg bg-neutral-950/90 hover:bg-cyan-950/50 border border-neutral-800 hover:border-cyan-400/50 text-left transition-all cursor-pointer group"
                title={`Spawn ${preset.name} armature fitted to target mesh`}
              >
                <div className="flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-base text-cyan-400 group-hover:scale-110 transition-transform">
                    {preset.icon}
                  </span>
                  <span className="font-bold text-[11px] text-white truncate">{preset.name}</span>
                </div>
                <p className="text-[9px] text-neutral-400 mt-0.5 line-clamp-1">{preset.subtitle}</p>
              </button>
            ))}
          </div>

          {/* Preset Tuning Mini-Row */}
          <div className="flex items-center justify-between gap-2 pt-1 text-[10px] text-neutral-400">
            <label className="flex items-center gap-1 cursor-pointer" title="Include 5 individual fingers per hand on Humanoid rigs">
              <input
                type="checkbox"
                checked={humanoidDetailedFingers}
                onChange={(e) => setHumanoidDetailedFingers(e.target.checked)}
                className="rounded accent-cyan-500 cursor-pointer"
              />
              <span>5 Fingers</span>
            </label>
            <label className="flex items-center gap-1 cursor-pointer" title="Include Ear.L / Ear.R on Quadruped rigs">
              <input
                type="checkbox"
                checked={quadrupedEars}
                onChange={(e) => setQuadrupedEars(e.target.checked)}
                className="rounded accent-amber-500 cursor-pointer"
              />
              <span>Ears</span>
            </label>
            <label className="flex items-center gap-1" title="Quadruped tail bone segments">
              <span>Tail:</span>
              <input
                type="number"
                min={1}
                max={8}
                value={quadrupedTailSegs}
                onChange={(e) => setQuadrupedTailSegs(Math.max(1, Math.min(8, Number(e.target.value) || 4)))}
                className="w-9 px-1 py-0.5 rounded bg-neutral-950 border border-neutral-800 text-center font-mono text-white"
              />
            </label>
          </div>
        </div>
      </div>

      {/* Active Armature Selector & Mode Switcher */}
      {activeArmature && (
        <>
          <div className="p-3 bg-neutral-900/90 border border-neutral-800 rounded-xl space-y-2.5">
            <div className="flex items-center justify-between gap-1.5">
              <select
                value={activeArmature.id}
                onChange={(e) => onSelectArmature?.(e.target.value)}
                className="flex-1 px-2 py-1.5 rounded-lg bg-neutral-950 border border-neutral-700 text-xs font-semibold text-white focus:outline-none focus:border-cyan-400 cursor-pointer"
              >
                {armatures.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.bones.length} bones)
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onDeleteArmature?.(activeArmature.id)}
                className="p-1.5 rounded-lg bg-red-950/50 hover:bg-red-900/70 border border-red-500/35 text-red-300 cursor-pointer"
                title="Delete Armature (unbinds mesh first)"
              >
                <span className="material-symbols-outlined text-sm">delete</span>
              </button>
            </div>

            {/* Contextual Mode Bar: Object | Edit Rig | Pose | Weights */}
            <div className="grid grid-cols-4 gap-1 bg-neutral-950 p-1 rounded-lg border border-neutral-800">
              {MODE_TABS.map((m) => {
                const disabled = m.id === 'weight' && !activeArmature.isBound;
                const active = mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => onChangeMode?.(m.id)}
                    className={`py-1.5 px-1 rounded-md text-[10px] font-bold flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
                      active
                        ? m.id === 'edit'
                          ? 'bg-amber-500 text-black shadow'
                          : m.id === 'pose'
                            ? 'bg-cyan-500 text-black shadow'
                            : m.id === 'weight'
                              ? 'bg-rose-500 text-white shadow'
                              : 'bg-indigo-600 text-white shadow'
                        : 'text-neutral-400 hover:text-white hover:bg-neutral-800'
                    }`}
                    title={disabled ? 'Bind mesh first to enter Weight Paint Mode' : `Switch to ${m.label} Mode`}
                  >
                    <span className="material-symbols-outlined text-sm">{m.icon}</span>
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            {/* 1-Click Flip Armature 180° (Front ↔ Back) */}
            <button
              type="button"
              onClick={() => onFlipRigFacing?.(activeArmature.id)}
              className={`w-full py-1.5 px-2.5 rounded-lg border text-[10px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                (activeArmature.rootFlipped180 || activeArmature.facingFlipped)
                  ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                  : 'bg-neutral-950 hover:bg-neutral-800 border-neutral-800 text-neutral-300 hover:text-white'
              }`}
              title={
                activeArmature.isBound
                  ? 'Flip rig animation orientation 180° (Front ↔ Back) for characters facing the opposite direction'
                  : 'Rotate the unbound armature 180° around Y so its front (face, knees, feet) aligns with a backwards character before binding'
              }
            >
              <span className="material-symbols-outlined text-sm">360</span>
              <span>
                {activeArmature.isBound
                  ? (activeArmature.facingFlipped ? 'Rig Anim Facing: Flipped (Click to Reset)' : 'Flip Rig Anim 180° (Front ↔ Back)')
                  : (activeArmature.rootFlipped180 ? 'Armature Rotated 180° (Click to Flip Back)' : 'Flip Armature 180° (Front ↔ Back)')}
              </span>
            </button>
          </div>

          {/* BIND / UNBIND & AUTO-WEIGHT SETTINGS */}
          <div className="p-3 bg-neutral-900/90 border border-emerald-500/35 rounded-xl space-y-2.5">
            <div className="flex items-center gap-1.5">
              {!activeArmature.isBound ? (
                <button
                  type="button"
                  disabled={bindingProgress !== null || !effectiveBindKey}
                  onClick={() => onBindMesh?.(activeArmature.id, effectiveBindKey)}
                  className="flex-1 py-2 px-3 rounded-lg bg-gradient-to-r from-emerald-500 to-teal-600 hover:opacity-95 disabled:opacity-40 text-black font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow"
                >
                  <span className="material-symbols-outlined text-sm">link</span>
                  <span>
                    {bindingProgress !== null
                      ? `Skinning ${Math.round(bindingProgress * 100)}%...`
                      : 'Bind Mesh (Auto-Weights)'}
                  </span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={bindingProgress !== null}
                    onClick={() => onBindMesh?.(activeArmature.id, effectiveBindKey, { forceRecompute: true })}
                    className="flex-1 py-1.5 px-2.5 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-400/45 text-emerald-200 font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                    title="Recalculate automatic skin weights and re-bind"
                  >
                    <span className="material-symbols-outlined text-sm">sync</span>
                    <span>{bindingProgress !== null ? `${Math.round(bindingProgress * 100)}%` : 'Re-Bind'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onUnbindMesh?.(activeArmature.id)}
                    className="py-1.5 px-2.5 rounded-lg bg-red-950/50 hover:bg-red-900/70 border border-red-500/40 text-red-200 font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                    title="Non-destructively restore original static mesh"
                  >
                    <span className="material-symbols-outlined text-sm">link_off</span>
                    <span>Unbind</span>
                  </button>
                </>
              )}
            </div>

            {bindingProgress !== null && (
              <div className="w-full h-1.5 rounded-full bg-neutral-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-emerald-400 to-cyan-400 transition-all duration-150"
                  style={{ width: `${Math.max(5, Math.round(bindingProgress * 100))}%` }}
                />
              </div>
            )}

            {/* Collapsible Auto-Weight Settings */}
            <button
              type="button"
              onClick={() => setShowAdvancedWeights((v) => !v)}
              className="w-full flex items-center justify-between text-[10px] font-semibold text-neutral-400 hover:text-neutral-200 cursor-pointer"
            >
              <span>Auto-Weight Settings</span>
              <span className="material-symbols-outlined text-xs">
                {showAdvancedWeights ? 'expand_less' : 'expand_more'}
              </span>
            </button>

            {showAdvancedWeights && (
              <div className="space-y-2 pt-1.5 border-t border-neutral-800">
                <div className="space-y-1">
                  <div className="flex justify-between text-[10px]">
                    <span className="text-neutral-400">Falloff Sharpness (p)</span>
                    <span className="font-mono text-emerald-300">
                      {Number(activeArmature.autoWeightSettings?.falloffPower ?? 3.0).toFixed(1)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1.5}
                    max={6.0}
                    step={0.1}
                    value={activeArmature.autoWeightSettings?.falloffPower ?? 3.0}
                    onChange={(e) =>
                      onUpdateAutoWeightSettings?.(activeArmature.id, { falloffPower: parseFloat(e.target.value) })
                    }
                    className="w-full accent-emerald-500 cursor-pointer"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[10px]">
                    <span className="text-neutral-400">Laplacian Smoothing Passes</span>
                    <span className="font-mono text-emerald-300">
                      {activeArmature.autoWeightSettings?.smoothingPasses ?? 2}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={5}
                    step={1}
                    value={activeArmature.autoWeightSettings?.smoothingPasses ?? 2}
                    onChange={(e) =>
                      onUpdateAutoWeightSettings?.(activeArmature.id, { smoothingPasses: parseInt(e.target.value, 10) })
                    }
                    className="w-full accent-emerald-500 cursor-pointer"
                  />
                </div>
                <label className="flex items-center justify-between text-[11px] text-neutral-300 cursor-pointer">
                  <span>Cross-Limb Bleed Prevention</span>
                  <input
                    type="checkbox"
                    checked={activeArmature.autoWeightSettings?.bleedPrevention !== false}
                    onChange={(e) =>
                      onUpdateAutoWeightSettings?.(activeArmature.id, { bleedPrevention: e.target.checked })
                    }
                    className="rounded accent-emerald-500 cursor-pointer"
                  />
                </label>
              </div>
            )}
          </div>

          {/* EDIT ARMATURE TOOLS */}
          {mode === 'edit' && (
            <div className="p-3 bg-amber-950/20 border border-amber-500/35 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                  Edit Armature Tools
                </span>
                <label className="flex items-center gap-1.5 text-[10px] font-semibold text-amber-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rigSnapshot?.symmetryEnabled !== false}
                    onChange={(e) => onToggleSymmetry?.(e.target.checked)}
                    className="rounded accent-amber-500 cursor-pointer"
                  />
                  <span>X-Symmetry</span>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onExtrudeBone?.(selectedBoneId)}
                  className="py-1.5 px-2 rounded-lg bg-neutral-950 hover:bg-amber-950/50 border border-neutral-800 hover:border-amber-400/50 text-[11px] font-semibold text-neutral-200 flex items-center justify-center gap-1 cursor-pointer"
                  title="Extrude a new child bone from the selected bone's tail"
                >
                  <span className="material-symbols-outlined text-sm text-amber-400">add_circle</span>
                  <span>Extrude Bone</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSubdivideBone?.(selectedBoneId)}
                  disabled={!selectedBoneId}
                  className="py-1.5 px-2 rounded-lg bg-neutral-950 hover:bg-amber-950/50 border border-neutral-800 hover:border-amber-400/50 text-[11px] font-semibold text-neutral-200 flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  <span className="material-symbols-outlined text-sm text-amber-400">splitscreen</span>
                  <span>Subdivide</span>
                </button>
                <button
                  type="button"
                  onClick={() => onAutoFit?.(activeArmature.id, effectiveBindKey)}
                  className="py-1.5 px-2 rounded-lg bg-neutral-950 hover:bg-cyan-950/50 border border-neutral-800 hover:border-cyan-400/50 text-[11px] font-semibold text-neutral-200 flex items-center justify-center gap-1 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-sm text-cyan-400">fit_screen</span>
                  <span>Auto-Fit Mesh</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteBone?.(selectedBoneId)}
                  disabled={!selectedBoneId || activeArmature.bones.length <= 1}
                  className="py-1.5 px-2 rounded-lg bg-red-950/40 hover:bg-red-900/60 border border-red-500/30 text-[11px] font-semibold text-red-200 flex items-center justify-center gap-1 cursor-pointer disabled:opacity-35"
                >
                  <span className="material-symbols-outlined text-sm">delete</span>
                  <span>Delete Bone</span>
                </button>
              </div>

              {/* Center-of-Volume Viewport Click Placement Toggle */}
              <button
                type="button"
                onClick={() => onToggleCustomBonePlaceMode?.()}
                className={`w-full py-1.5 px-2.5 rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  customBonePlaceMode
                    ? 'bg-purple-600 text-white border-purple-300 shadow'
                    : 'bg-neutral-950 hover:bg-purple-950/40 border-purple-500/35 text-purple-200'
                }`}
                title="Click on a mesh in the viewport to extrude a bone centered inside the mesh volume"
              >
                <span className="material-symbols-outlined text-sm">my_location</span>
                <span>{customBonePlaceMode ? 'Click Mesh to Place Bone (Active)' : 'Click-to-Extrude Inside Mesh'}</span>
              </button>

              {/* Selected Bone Joint Switch (Head vs Tail) & Reparent */}
              {selectedBone && (
                <div className="pt-2 border-t border-amber-500/20 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] text-neutral-400">Active Joint Handle</span>
                    <div className="flex items-center gap-1 bg-neutral-950 p-0.5 rounded border border-neutral-800">
                      {['head', 'tail'].map((part) => (
                        <button
                          key={part}
                          type="button"
                          onClick={() => onSelectBone?.(selectedBone.id, part)}
                          className={`px-2 py-0.5 rounded text-[10px] font-bold capitalize cursor-pointer ${
                            rigSnapshot?.selectedPart === part
                              ? 'bg-amber-500 text-black'
                              : 'text-neutral-400 hover:text-white'
                          }`}
                        >
                          {part}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-neutral-400 shrink-0">Parent:</span>
                    <select
                      value={selectedBone.parentId || ''}
                      onChange={(e) => onReparentBone?.(selectedBone.id, e.target.value || null)}
                      className="flex-1 px-2 py-1 rounded bg-neutral-950 border border-neutral-800 text-[11px] text-neutral-200 cursor-pointer"
                    >
                      <option value="">(Armature Root)</option>
                      {activeArmature.bones
                        .filter((b) => b.id !== selectedBone.id)
                        .map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* POSE MODE & ANIMATION BRIDGE TOOLS */}
          {mode === 'pose' && (
            <div className="p-3 bg-cyan-950/20 border border-cyan-500/35 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                  Pose &amp; Keyframe @ {Number(currentTime).toFixed(2)}s
                </span>
                <button
                  type="button"
                  onClick={() => onOpenTimeline?.()}
                  className="text-[10px] text-indigo-300 hover:text-white font-semibold flex items-center gap-0.5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-xs">movie_edit</span>
                  <span>Timeline</span>
                </button>
              </div>

              {/* Keyframe Buttons */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={!selectedBoneId}
                  onClick={() => onKeyframeSelectedBone?.(activeArmature.id, selectedBoneId)}
                  className="py-2 px-2 rounded-lg bg-gradient-to-r from-amber-500 to-orange-600 hover:opacity-95 disabled:opacity-35 text-white font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer shadow"
                >
                  <span>◆</span>
                  <span>Key Bone</span>
                </button>
                <button
                  type="button"
                  onClick={() => onKeyframeWholeRig?.(activeArmature.id)}
                  className="py-2 px-2 rounded-lg bg-gradient-to-r from-indigo-600 to-purple-600 hover:opacity-95 text-white font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer shadow"
                >
                  <span>◆</span>
                  <span>Key Whole Pose</span>
                </button>
              </div>

              {/* Pose Manipulation Row */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={!selectedBoneId}
                  onClick={() => onResetBonePose?.(selectedBoneId)}
                  className="py-1.5 px-2 rounded-lg bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 text-[10px] font-semibold text-neutral-200 cursor-pointer disabled:opacity-35"
                >
                  Reset Bone
                </button>
                <button
                  type="button"
                  onClick={() => onResetAllPose?.(activeArmature.id)}
                  className="py-1.5 px-2 rounded-lg bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 text-[10px] font-semibold text-neutral-200 cursor-pointer"
                >
                  Reset Rest Pose
                </button>
                <button
                  type="button"
                  onClick={() => onCopyPose?.(activeArmature.id)}
                  className="py-1.5 px-2 rounded-lg bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 text-[10px] font-semibold text-neutral-200 cursor-pointer"
                >
                  Copy Pose
                </button>
                <button
                  type="button"
                  disabled={!rigSnapshot?.hasPoseClipboard}
                  onClick={() => onPastePose?.(activeArmature.id)}
                  className="py-1.5 px-2 rounded-lg bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 text-[10px] font-semibold text-neutral-200 cursor-pointer disabled:opacity-35"
                >
                  Paste Pose
                </button>
              </div>
              <button
                type="button"
                onClick={() => onMirrorPose?.(activeArmature.id)}
                className="w-full py-1.5 px-2 rounded-lg bg-neutral-950 hover:bg-cyan-950/50 border border-neutral-800 hover:border-cyan-400/40 text-[11px] font-semibold text-cyan-200 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm">flip</span>
                <span>Mirror Pose (L ↔ R)</span>
              </button>

              {/* Optional 2-Bone Limb IK Handles */}
              {activeArmature.ikChains?.length > 0 && (
                <div className="pt-2 border-t border-cyan-500/20 space-y-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-fuchsia-300">
                    2-Bone Limb IK Handles
                  </span>
                  <div className="grid grid-cols-2 gap-1">
                    {activeArmature.ikChains.map((chain) => (
                      <button
                        key={chain.id}
                        type="button"
                        onClick={() => onToggleIKChain?.(chain.id)}
                        className={`py-1 px-2 rounded-md border text-[10px] font-semibold flex items-center justify-between cursor-pointer transition-colors ${
                          chain.enabled
                            ? 'bg-fuchsia-600/30 border-fuchsia-400 text-fuchsia-100'
                            : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white'
                        }`}
                      >
                        <span className="truncate">{chain.label}</span>
                        <span className="text-[9px] font-mono">{chain.enabled ? 'ON' : 'OFF'}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* RIG ANIMATION PRESET LIBRARY (Visible in Pose Mode & Object Mode for quick animating!) */}
          {(mode === 'pose' || mode === 'object') && (
            <RigPresetLibraryBrowser
              rigType={activeArmature.presetId || 'humanoid'}
              currentTime={currentTime}
              facingFlipped={Boolean(activeArmature.facingFlipped)}
              hasActiveClip={hasActiveRigClip}
              compact
              onApplyPreset={(presetId, opts) =>
                onApplyRigPreset?.(activeArmature.id, presetId, opts)
              }
              onFlipActiveClip={() => onFlipActiveRigClip?.(activeArmature.id)}
              onReverseActiveClip={() => onReverseActiveRigClip?.(activeArmature.id)}
            />
          )}

          {/* WEIGHT PAINT TOOLS */}
          {mode === 'weight' && activeArmature.isBound && (
            <div className="p-3 bg-rose-950/20 border border-rose-500/35 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-rose-300">
                  Weight Paint Brush
                </span>
                <span className="text-[10px] font-mono text-amber-300 truncate max-w-[130px]">
                  {selectedBone?.name || 'Select a bone'}
                </span>
              </div>

              {/* Heatmap Legend */}
              <div className="space-y-0.5">
                <div
                  className="h-2 rounded-full border border-white/15"
                  style={{ background: 'linear-gradient(90deg, #0000ff 0%, #00ffff 25%, #00ff00 50%, #ffff00 75%, #ff0000 100%)' }}
                />
                <div className="flex justify-between text-[9px] font-mono text-neutral-400">
                  <span>0.0 (None)</span>
                  <span>0.5</span>
                  <span>1.0 (Full)</span>
                </div>
              </div>

              {/* Brush Mode Pills */}
              <div className="grid grid-cols-3 gap-1">
                {[
                  { id: 'add', label: 'Add' },
                  { id: 'subtract', label: 'Subtract' },
                  { id: 'smooth', label: 'Smooth' }
                ].map((bm) => (
                  <button
                    key={bm.id}
                    type="button"
                    onClick={() => onUpdateBrushSettings?.({ mode: bm.id })}
                    className={`py-1 rounded-md border text-[10px] font-bold cursor-pointer ${
                      brushSettings.mode === bm.id
                        ? 'bg-rose-500 text-white border-rose-300'
                        : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white'
                    }`}
                  >
                    {bm.label}
                  </button>
                ))}
              </div>

              {/* Brush Radius & Strength */}
              <div className="space-y-2">
                <div className="space-y-0.5">
                  <div className="flex justify-between text-[10px]">
                    <span className="text-neutral-400">Brush Radius</span>
                    <span className="font-mono text-rose-300">{Number(brushSettings.radius).toFixed(2)}m</span>
                  </div>
                  <input
                    type="range"
                    min={0.03}
                    max={0.6}
                    step={0.01}
                    value={brushSettings.radius}
                    onChange={(e) => onUpdateBrushSettings?.({ radius: parseFloat(e.target.value) })}
                    className="w-full accent-rose-500 cursor-pointer"
                  />
                </div>
                <div className="space-y-0.5">
                  <div className="flex justify-between text-[10px]">
                    <span className="text-neutral-400">Brush Strength</span>
                    <span className="font-mono text-rose-300">{Math.round(brushSettings.strength * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.05}
                    max={1.0}
                    step={0.05}
                    value={brushSettings.strength}
                    onChange={(e) => onUpdateBrushSettings?.({ strength: parseFloat(e.target.value) })}
                    className="w-full accent-rose-500 cursor-pointer"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <label className="flex items-center gap-1.5 text-[10px] text-neutral-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={brushSettings.mirrorStrokes !== false}
                    onChange={(e) => onUpdateBrushSettings?.({ mirrorStrokes: e.target.checked })}
                    className="rounded accent-rose-500 cursor-pointer"
                  />
                  <span>Mirror X</span>
                </label>
                <button
                  type="button"
                  onClick={() => onNormalizeWeights?.()}
                  className="px-2.5 py-1 rounded-md bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-[10px] font-semibold text-neutral-200 cursor-pointer"
                >
                  Normalize Weights
                </button>
              </div>
            </div>
          )}

          {/* RIGID PROP ATTACHMENT ("Parent Prop to Bone") */}
          {availablePropTargets.length > 0 && selectedBone && (
            <div className="p-3 bg-neutral-900/90 border border-neutral-800 rounded-xl space-y-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1">
                <span className="material-symbols-outlined text-xs text-teal-400">attach_file</span>
                <span>Parent Rigid Prop to {selectedBone.name}</span>
              </span>
              <div className="flex items-center gap-1.5">
                <select
                  value={selectedPropKey}
                  onChange={(e) => setSelectedPropKey(e.target.value)}
                  className="flex-1 px-2 py-1 rounded-lg bg-neutral-950 border border-neutral-800 text-[11px] text-neutral-200 cursor-pointer"
                >
                  <option value="">Choose accessory / prop...</option>
                  {availablePropTargets.map((p) => (
                    <option key={`${p.type}:${p.id}`} value={`${p.type}:${p.id}`}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!selectedPropKey}
                  onClick={() => {
                    onAttachPropToBone?.(activeArmature.id, selectedBone.id, selectedPropKey);
                    setSelectedPropKey('');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-teal-600/30 hover:bg-teal-600/50 border border-teal-400/45 text-teal-200 text-[10px] font-bold cursor-pointer disabled:opacity-35"
                >
                  Attach
                </button>
              </div>

              {activeArmature.attachedProps?.length > 0 && (
                <div className="space-y-1 pt-1">
                  {activeArmature.attachedProps.map((ap) => (
                    <div
                      key={`${ap.propType}:${ap.propId}`}
                      className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-neutral-950 border border-neutral-800 text-[10px]"
                    >
                      <span className="truncate text-neutral-300">
                        {ap.propName} → <span className="text-teal-300 font-mono">{ap.boneName}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onDetachPropFromBone?.(activeArmature.id, ap.propType, ap.propId)}
                        className="text-red-400 hover:text-red-200 font-bold cursor-pointer"
                        title="Detach prop from bone"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* BONE OUTLINER / HIERARCHY TREE */}
          <div className="p-3 bg-neutral-900/90 border border-neutral-800 rounded-xl space-y-2">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-300 flex items-center gap-1">
                <span className="material-symbols-outlined text-sm text-cyan-400">account_tree</span>
                <span>Bone Hierarchy ({activeArmature.bones.length})</span>
              </span>
              <span className="text-[9px] text-neutral-500">Double-click to rename</span>
            </div>
            <div className="max-h-60 overflow-y-auto pr-1 space-y-0.5">
              {rootBones.map((rb) => renderBoneNode(rb, 0))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
