/* eslint-disable react/prop-types */
import { useState, useMemo, useRef, useEffect } from 'react';
import {
  ACTION_DELAY_MODES,
  ACTION_TYPES,
  CONDITION_OPERATORS,
  DEFAULT_STATE_ID,
  EASING_OPTIONS,
  SCENE_TARGET_ID,
  TRIGGER_TYPES,
  VARIABLE_TYPES,
  createAction,
  createCondition,
  createSceneVariable,
  createTriggerRule,
  getGroupIdFromKey,
  isGroupTargetKey
} from '../interactions';
import {
  SOUNDSCAPE_PRESETS,
  DRUM_PRESETS,
  SYNTH_PRESETS,
  SFX_PRESETS
} from '../audio/soundLibrary';

const AUDIO_ACTION_TYPE_SET = new Set([
  'PlayAudioCue',
  'StopAudioCue',
  'CrossfadeAudioTrack',
  'SetAudioEnergy',
  'MuteAudioBus'
]);

export default function InteractionBuilderPanel({
  graph,
  isPlayMode,
  onTogglePlayMode,
  selectedTargetKey,
  selectedTargetLabel,
  sceneObjects = [],
  sceneGroups = [],
  sceneMaterials = [],
  timelineClips = [],
  timelineDuration = 5,
  activePreviewStateId,
  recordingStateId,
  eyedropperContext,
  debugLog = [],
  runtimeVariables = {},
  onClearDebugLog,
  onReplayDebugLogEntry,
  onSelectTargetKey,
  onOpenGroupsTab,
  onOpenTimeline,
  onAddMemberToGroup,
  onRemoveMemberFromGroup,
  onCreateGroupFromSelection,
  onCreateState,
  onRecordStateFromViewport,
  onFinishRecordingState,
  onPreviewState,
  onRenameState,
  onDeleteState,
  onAddRule,
  onUpdateRule,
  onDeleteRule,
  onAddVariable,
  onUpdateVariable,
  onDeleteVariable,
  onCaptureCameraBookmark,
  onDeleteCameraBookmark,
  onStartEyedropper,
  onToggleEyedropperGroupMode,
  onCancelEyedropper,
  getClipsForTarget,
  audioConfig = null,
  onAuditionAudioCue = null,
  onOpenAudioDock = null
}) {
  const [statesOpen, setStatesOpen] = useState(true);
  const [timelineBridgeOpen, setTimelineBridgeOpen] = useState(false);
  const [triggersOpen, setTriggersOpen] = useState(true);
  const [variablesOpen, setVariablesOpen] = useState(true);
  const [bookmarksOpen, setBookmarksOpen] = useState(false);
  const [ruleFilter, setRuleFilter] = useState('all'); // 'selected' | 'group_members' | 'all'
  const [editingStateNameId, setEditingStateNameId] = useState(null);
  const [editingStateNameDraft, setEditingStateNameDraft] = useState('');
  const [newVarName, setNewVarName] = useState('');
  const [newVarType, setNewVarType] = useState('boolean');
  const [newVarDefault, setNewVarDefault] = useState('false');
  const [newBookmarkName, setNewBookmarkName] = useState('');
  const [addMemberSelectKey, setAddMemberSelectKey] = useState('');
  const [replayingLogId, setReplayingLogId] = useState(null);
  const replayFlashTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (replayFlashTimerRef.current) {
        clearTimeout(replayFlashTimerRef.current);
      }
    };
  }, []);

  const handleDebugLogItemClick = (entry) => {
    if (!entry || (!entry.playable && !entry.replay)) return;
    const res = onReplayDebugLogEntry?.(entry);
    if (res?.ok !== false) {
      setReplayingLogId(entry.id);
      if (replayFlashTimerRef.current) {
        clearTimeout(replayFlashTimerRef.current);
      }
      replayFlashTimerRef.current = setTimeout(() => {
        setReplayingLogId((prev) => (prev === entry.id ? null : prev));
        replayFlashTimerRef.current = null;
      }, 550);
    }
  };

  const { groupItems, individualItems, objectMap } = useMemo(() => {
    const groups = [];
    const singles = [];
    const map = new Map();
    sceneObjects.forEach((o) => {
      map.set(o.key, o);
      if (o.isGroup || isGroupTargetKey(o.key)) groups.push(o);
      else singles.push(o);
    });
    return { groupItems: groups, individualItems: singles, objectMap: map };
  }, [sceneObjects]);

  const selectedIsGroup = isGroupTargetKey(selectedTargetKey);
  const selectedGroupId = selectedIsGroup ? getGroupIdFromKey(selectedTargetKey) : null;
  const selectedGroupObj = useMemo(
    () => (selectedGroupId ? sceneGroups.find((g) => g.id === selectedGroupId) || null : null),
    [sceneGroups, selectedGroupId]
  );

  const selectedGroupMemberKeys = useMemo(() => {
    if (!selectedGroupObj?.itemIds) return new Set();
    return new Set(selectedGroupObj.itemIds.map((it) => `${it.type}:${it.id}`));
  }, [selectedGroupObj]);

  const availableMembersToAdd = useMemo(() => {
    if (!selectedGroupObj) return [];
    return individualItems.filter(
      (item) =>
        item.type &&
        item.id &&
        item.type !== 'model' &&
        !selectedGroupMemberKeys.has(`${item.type}:${item.id}`)
    );
  }, [selectedGroupObj, individualItems, selectedGroupMemberKeys]);

  const selectedObjectStates = useMemo(() => {
    if (!selectedTargetKey) return [];
    return (graph?.states || []).filter((s) => s.targetObjectUUID === selectedTargetKey);
  }, [graph?.states, selectedTargetKey]);

  const filteredRules = useMemo(() => {
    const allRules = graph?.rules || [];
    if (ruleFilter === 'selected' && selectedTargetKey) {
      return allRules.filter(
        (r) =>
          r.targetObjectUUID === selectedTargetKey ||
          r.actions?.some((a) => a.targetUUID === selectedTargetKey)
      );
    }
    if (ruleFilter === 'group_members' && selectedIsGroup && selectedTargetKey) {
      return allRules.filter(
        (r) =>
          r.targetObjectUUID === selectedTargetKey ||
          selectedGroupMemberKeys.has(r.targetObjectUUID) ||
          r.actions?.some(
            (a) => a.targetUUID === selectedTargetKey || selectedGroupMemberKeys.has(a.targetUUID)
          )
      );
    }
    return allRules;
  }, [graph?.rules, ruleFilter, selectedTargetKey, selectedIsGroup, selectedGroupMemberKeys]);

  const isTargetMissing = (targetKey) => {
    if (!targetKey || targetKey === SCENE_TARGET_ID) return false;
    return !objectMap.has(targetKey);
  };

  const isTargetEmptyGroup = (targetKey) => {
    if (!isGroupTargetKey(targetKey)) return false;
    const item = objectMap.get(targetKey);
    return item ? (item.memberCount || 0) === 0 : false;
  };

  const getStatesForTarget = (targetKey) => {
    if (!targetKey || targetKey === SCENE_TARGET_ID) return [];
    return (graph?.states || []).filter((s) => s.targetObjectUUID === targetKey);
  };

  const getObjectName = (targetKey) => {
    if (targetKey === SCENE_TARGET_ID) return 'Scene (Global)';
    return objectMap.get(targetKey)?.label || targetKey || 'Unassigned';
  };

  const describeActionForDelay = (act, idx) => {
    const def = ACTION_TYPES.find((t) => t.id === act.type);
    const baseLabel = def?.label || act.type;
    if (act.type === 'PlayAnimation') {
      if (act.scope === 'timeline') return `#${idx + 1}. Master Timeline`;
      const clipLabel = act.clipName || 'Active Clip';
      return `#${idx + 1}. Animation: ${clipLabel}`;
    }
    if (act.type === 'TransitionState') {
      const stateName =
        act.stateId === DEFAULT_STATE_ID
          ? 'Default'
          : (graph?.states || []).find((s) => s.id === act.stateId)?.name || 'State';
      return `#${idx + 1}. ${getObjectName(act.targetUUID)} → ${stateName}`;
    }
    if (act.type === 'ToggleState') {
      return `#${idx + 1}. Toggle ${getObjectName(act.targetUUID)}`;
    }
    if (act.type === 'PlayAudioCue') {
      return `#${idx + 1}. Audio: ${act.cueId || 'Cue'}`;
    }
    if (act.type === 'Delay') {
      return `#${idx + 1}. Delay (${act.seconds ?? 0.5}s)`;
    }
    if (act.type === 'FocusCamera') {
      const bm = act.cameraBookmarkId
        ? (graph?.cameraBookmarks || []).find((b) => b.id === act.cameraBookmarkId)?.name
        : '';
      return `#${idx + 1}. Focus Camera${bm ? ` (${bm})` : ''}`;
    }
    if (act.type === 'SetVariable') {
      return `#${idx + 1}. Set ${act.variableName || 'Variable'}`;
    }
    if (act.targetUUID) {
      return `#${idx + 1}. ${baseLabel} (${getObjectName(act.targetUUID)})`;
    }
    return `#${idx + 1}. ${baseLabel}`;
  };

  const formatDelayBadge = (act, earlierActions) => {
    const mode = act.delayMode || 'immediate';
    const ms = Math.max(0, Number(act.delayMs) || 0);
    if (mode === 'delay') {
      return ms >= 1000 ? `+${(ms / 1000).toFixed(ms % 1000 === 0 ? 0 : 2)}s` : `+${ms}ms`;
    }
    if (mode === 'afterAction') {
      const refIdx = earlierActions.findIndex((a) => a.id === act.waitForActionId);
      const refText = refIdx >= 0 ? `After #${refIdx + 1}` : 'After prev';
      return ms > 0 ? `${refText} +${ms}ms` : refText;
    }
    if (mode === 'afterAnimation') {
      const clipText = act.waitForAnimationClip ? `"${act.waitForAnimationClip}"` : 'anim';
      return ms > 0 ? `After ${clipText} +${ms}ms` : `After ${clipText}`;
    }
    return null;
  };

  const renderTargetOptions = () => (
    <>
      {groupItems.length > 0 && (
        <optgroup label={`Scene Groups (${groupItems.length})`}>
          {groupItems.map((obj) => (
            <option key={obj.key} value={obj.key}>
              {obj.label} ({obj.memberCount ?? 0})
            </option>
          ))}
        </optgroup>
      )}
      {individualItems.length > 0 && (
        <optgroup label={`Scene Objects (${individualItems.length})`}>
          {individualItems.map((obj) => (
            <option key={obj.key} value={obj.key}>
              {obj.label}
            </option>
          ))}
        </optgroup>
      )}
    </>
  );

  const handleQuickAddRule = (triggerType = 'onClick') => {
    const trigDef = TRIGGER_TYPES.find((t) => t.id === triggerType);
    const targetUUID = trigDef?.scope === 'scene'
      ? SCENE_TARGET_ID
      : (selectedTargetKey || sceneObjects[0]?.key || SCENE_TARGET_ID);
    const defaultActionTarget = targetUUID !== SCENE_TARGET_ID
      ? targetUUID
      : (selectedTargetKey || sceneObjects[0]?.key || '');

    const targetStates = getStatesForTarget(defaultActionTarget);
    const defaultAction = targetStates.length > 0
      ? createAction('ToggleState', {
          targetUUID: defaultActionTarget,
          stateAId: DEFAULT_STATE_ID,
          stateBId: targetStates[0].id
        })
      : createAction('TransitionState', {
          targetUUID: defaultActionTarget,
          stateId: DEFAULT_STATE_ID
        });

    const rule = createTriggerRule({
      targetObjectUUID: targetUUID,
      trigger: { type: triggerType },
      actions: [defaultAction]
    });
    onAddRule?.(rule);
  };

  const handleAddVariableSubmit = (e) => {
    e.preventDefault();
    const trimmed = newVarName.trim();
    if (!trimmed) return;
    let parsedVal = newVarDefault;
    if (newVarType === 'boolean') parsedVal = newVarDefault === 'true';
    else if (newVarType === 'number') parsedVal = Number(newVarDefault) || 0;
    onAddVariable?.(
      createSceneVariable({
        name: trimmed,
        type: newVarType,
        defaultValue: parsedVal
      })
    );
    setNewVarName('');
    setNewVarDefault(newVarType === 'boolean' ? 'false' : newVarType === 'number' ? '0' : '');
  };

  const getStateBadges = (st) => {
    const badges = [];
    let memberCount = 0;
    let previewColor = st.properties?.material?.color || null;

    if (st.properties?.memberStates && typeof st.properties.memberStates === 'object') {
      const entries = Object.values(st.properties.memberStates);
      memberCount = entries.length;
      if (entries.some((m) => m.position)) badges.push('Pos');
      if (entries.some((m) => m.quaternion)) badges.push('Rot');
      if (entries.some((m) => m.scale)) badges.push('Scale');
      if (entries.some((m) => m.material)) badges.push('Mat');
      if (entries.some((m) => typeof m.visible === 'boolean')) badges.push('Vis');
      if (!previewColor) {
        previewColor = entries.find((m) => m.material?.color)?.material?.color || null;
      }
    } else {
      if (st.properties?.position) badges.push('Pos');
      if (st.properties?.quaternion) badges.push('Rot');
      if (st.properties?.scale) badges.push('Scale');
      if (st.properties?.material) badges.push('Mat');
      if (typeof st.properties?.visible === 'boolean') badges.push(st.properties.visible ? 'Show' : 'Hide');
    }

    return { badges, memberCount, previewColor };
  };

  // =========================================================================
  // PLAY MODE VIEW — READ-ONLY LIVE DEBUG LOG & RUNTIME VARIABLES
  // =========================================================================
  if (isPlayMode) {
    return (
      <div className="space-y-4">
        <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/50 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-bold text-emerald-300 truncate">
                  Play Mode Active (Sandboxed)
                </div>
                <div className="text-[10px] text-emerald-200/70">
                  Click objects or groups, hover, press keys, or move camera to test.
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onTogglePlayMode}
              className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer shadow"
            >
              <span className="material-symbols-outlined text-sm">stop</span>
              <span>Stop</span>
            </button>
          </div>
          <div className="text-[10px] text-neutral-400 bg-black/40 rounded-lg px-2.5 py-1.5 border border-emerald-500/20">
            All changes made during Play Mode (including all group members) revert automatically when you stop.
          </div>
        </div>

        {(graph?.variables?.length || 0) > 0 && (
          <div className="p-3 rounded-xl bg-neutral-900/80 border border-neutral-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                <span className="material-symbols-outlined text-sm">data_object</span>
                Live Variables
              </span>
              <span className="text-[10px] font-mono text-neutral-500">
                {graph.variables.length}
              </span>
            </div>
            <div className="space-y-1">
              {graph.variables.map((v) => {
                const liveVal = runtimeVariables[v.name] !== undefined ? runtimeVariables[v.name] : v.defaultValue;
                return (
                  <div
                    key={v.id}
                    className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-black/50 border border-neutral-800 text-xs font-mono"
                  >
                    <span className="text-neutral-300 truncate">{v.name}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        typeof liveVal === 'boolean'
                          ? liveVal
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-neutral-800 text-neutral-400'
                          : 'bg-cyan-500/20 text-cyan-300'
                      }`}
                    >
                      {String(liveVal)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="rounded-xl bg-neutral-950 border border-neutral-800 overflow-hidden">
          <div className="px-3 py-2 bg-neutral-900/90 border-b border-neutral-800 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-300 flex items-center gap-1.5">
                <span className="material-symbols-outlined text-sm text-emerald-400" aria-hidden="true">terminal</span>
                Live Debug Log
              </span>
              {debugLog.some((entry) => entry.playable || entry.replay) && (
                <div className="text-[9px] text-neutral-400 mt-0.5">
                  Click any action or event item to play it in the scene
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={onClearDebugLog}
              className="text-[10px] text-neutral-400 hover:text-white px-2 py-0.5 rounded bg-neutral-800 hover:bg-neutral-700 cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
            >
              Clear
            </button>
          </div>
          <div className="max-h-[420px] overflow-y-auto p-2 font-mono text-[10px]">
            {debugLog.length === 0 ? (
              <div className="text-neutral-500 text-center py-6">
                Waiting for triggers to fire...
              </div>
            ) : (
              <ul role="list" className="space-y-1">
                {[...debugLog].reverse().map((entry) => {
                  const isPlayable = Boolean(
                    (entry.playable || entry.replay) && typeof onReplayDebugLogEntry === 'function'
                  );
                  const isReplaying = replayingLogId === entry.id;
                  const toneClasses =
                    entry.level === 'warn'
                      ? 'bg-amber-950/35 border-amber-500/35 text-amber-200'
                      : entry.level === 'event'
                        ? 'bg-indigo-950/35 border-indigo-500/35 text-indigo-200'
                        : entry.level === 'action'
                          ? 'bg-emerald-950/30 border-emerald-500/25 text-emerald-200'
                          : entry.level === 'muted'
                            ? 'bg-neutral-900/60 border-neutral-800 text-neutral-500'
                            : 'bg-neutral-900/80 border-neutral-800 text-neutral-300';

                  if (isPlayable) {
                    const interactiveToneClasses =
                      entry.level === 'event'
                        ? 'hover:bg-indigo-900/50 hover:border-indigo-400/70 focus-visible:outline-indigo-400'
                        : 'hover:bg-emerald-900/45 hover:border-emerald-400/70 focus-visible:outline-emerald-400';
                    const activePulseClasses = isReplaying
                      ? entry.level === 'event'
                        ? 'ring-1 ring-indigo-400 border-indigo-400 bg-indigo-900/55'
                        : 'ring-1 ring-emerald-400 border-emerald-400 bg-emerald-900/55'
                      : '';

                    return (
                      <li key={entry.id}>
                        <button
                          type="button"
                          onClick={() => handleDebugLogItemClick(entry)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.stopPropagation();
                            }
                          }}
                          title="Click to play in scene"
                          className={`group w-full text-left px-2 py-1.5 min-h-[28px] rounded border transition-[background-color,border-color,transform] duration-150 cursor-pointer active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-1 ${toneClasses} ${interactiveToneClasses} ${activePulseClasses}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 min-w-0">
                              <span
                                className={`material-symbols-outlined text-[13px] shrink-0 transition-opacity ${
                                  isReplaying
                                    ? 'opacity-100 text-white'
                                    : 'opacity-70 group-hover:opacity-100 group-focus-visible:opacity-100'
                                }`}
                                aria-hidden="true"
                              >
                                {isReplaying ? 'replay' : 'play_arrow'}
                              </span>
                              <span className="font-bold truncate">{entry.summary}</span>
                              <span className="sr-only"> — Play in scene</span>
                            </span>
                            <span className="text-[9px] text-neutral-400 shrink-0">[{entry.timeLabel}]</span>
                          </div>
                          {entry.detail && (
                            <div className="text-[9px] opacity-80 truncate mt-0.5 pl-[18px]">{entry.detail}</div>
                          )}
                        </button>
                      </li>
                    );
                  }

                  return (
                    <li key={entry.id}>
                      <div className={`px-2 py-1.5 rounded border ${toneClasses}`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold truncate">{entry.summary}</span>
                          <span className="text-[9px] text-neutral-500 shrink-0">[{entry.timeLabel}]</span>
                        </div>
                        {entry.detail && (
                          <div className="text-[9px] opacity-80 truncate mt-0.5">{entry.detail}</div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // EDIT MODE VIEW — ACTIVE TARGET/GROUP CONTEXT, STATES, TRIGGERS, VARIABLES
  // =========================================================================
  const recordingState = (graph?.states || []).find((s) => s.id === recordingStateId);

  return (
    <div className="space-y-4">
      {/* Header + Quick Play Banner */}
      <div className="p-3 rounded-xl bg-gradient-to-br from-neutral-900 via-neutral-900 to-emerald-950/30 border border-neutral-800 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-bold text-white flex items-center gap-1.5">
              <span className="material-symbols-outlined text-base text-emerald-400">bolt</span>
              <span>Interactive State &amp; Triggers</span>
            </div>
            <div className="text-[10px] text-neutral-400 mt-0.5">
              {(graph?.states?.length || 0)} state(s) • {(graph?.rules?.length || 0)} rule(s) • {groupItems.length} group(s)
            </div>
          </div>
          <button
            type="button"
            onClick={onTogglePlayMode}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer shadow-sm shadow-emerald-950/60 shrink-0"
            title="Test interactions live in Sandboxed Play Mode (Ctrl/Cmd+P)"
          >
            <span className="material-symbols-outlined text-sm">play_arrow</span>
            <span>Play</span>
          </button>
        </div>

        {/* Active Target / Group Quick Selector */}
        <div className="flex items-center gap-1.5">
          <select
            value={selectedTargetKey || ''}
            onChange={(e) => onSelectTargetKey?.(e.target.value)}
            className="flex-1 min-w-0 bg-neutral-950 border border-neutral-700 rounded-lg px-2 py-1 text-[11px] font-semibold text-white focus:outline-none focus:border-emerald-400"
            title="Switch active object or Scene Group to author States & Triggers"
          >
            <option value="">Select Object or Group...</option>
            {renderTargetOptions()}
          </select>
          {typeof onCreateGroupFromSelection === 'function' && (
            <button
              type="button"
              onClick={onCreateGroupFromSelection}
              className="px-2 py-1 rounded-lg bg-purple-600/25 hover:bg-purple-600/40 border border-purple-500/45 text-purple-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
              title="Create a new Scene Group to animate & trigger multiple objects together"
            >
              <span className="material-symbols-outlined text-xs">workspaces</span>
              <span>+ Group</span>
            </button>
          )}
        </div>

        {/* Viewport Eyedropper Active Banner with Object / Parent Group toggle */}
        {eyedropperContext && (
          <div className="p-2 rounded-lg bg-cyan-950/60 border border-cyan-400/60 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] text-cyan-200 font-semibold">
                <span className="material-symbols-outlined text-sm text-cyan-300 animate-pulse">colorize</span>
                <span>Click in viewport to pick {eyedropperContext.pickParentGroup ? 'Parent Group' : 'Object'}</span>
              </div>
              <button
                type="button"
                onClick={onCancelEyedropper}
                className="px-2 py-0.5 rounded bg-neutral-800 hover:bg-neutral-700 text-[10px] text-neutral-200 cursor-pointer"
              >
                Cancel
              </button>
            </div>
            {groupItems.length > 0 && (
              <div className="flex items-center gap-1 bg-black/40 p-0.5 rounded-md border border-cyan-500/30">
                <button
                  type="button"
                  onClick={() => onToggleEyedropperGroupMode?.(false)}
                  className={`flex-1 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                    !eyedropperContext.pickParentGroup ? 'bg-cyan-600 text-white' : 'text-cyan-200/70'
                  }`}
                >
                  Pick Exact Object
                </button>
                <button
                  type="button"
                  onClick={() => onToggleEyedropperGroupMode?.(true)}
                  className={`flex-1 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                    eyedropperContext.pickParentGroup ? 'bg-purple-600 text-white' : 'text-cyan-200/70'
                  }`}
                >
                  Pick Parent Group
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* =================================================================== */}
      {/* ACTIVE GROUP CONTEXT & MEMBER MANAGER CARD                          */}
      {/* =================================================================== */}
      {selectedIsGroup && selectedGroupObj && (
        <div className="p-3 rounded-xl bg-purple-950/30 border border-purple-500/45 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="material-symbols-outlined text-base text-purple-300 shrink-0">workspaces</span>
              <div className="min-w-0">
                <div className="text-xs font-bold text-purple-100 truncate">
                  {selectedGroupObj.name}
                </div>
                <div className="text-[10px] text-purple-300/80">
                  {(selectedGroupObj.itemIds || []).length} member{(selectedGroupObj.itemIds || []).length === 1 ? '' : 's'} • Clicking/hovering any member fires Group triggers
                </div>
              </div>
            </div>
            {typeof onOpenGroupsTab === 'function' && (
              <button
                type="button"
                onClick={onOpenGroupsTab}
                className="px-2 py-1 rounded-md bg-purple-900/60 hover:bg-purple-800/80 border border-purple-500/40 text-[10px] font-semibold text-purple-200 cursor-pointer shrink-0"
              >
                Manage
              </button>
            )}
          </div>

          {(selectedGroupObj.itemIds || []).length === 0 ? (
            <div className="text-[10px] text-amber-200 bg-amber-950/40 border border-amber-500/40 rounded-lg px-2.5 py-2 flex items-center gap-1.5">
              <span className="material-symbols-outlined text-sm text-amber-400">info</span>
              <span>Empty group — add objects below to record Group States and trigger interactions.</span>
            </div>
          ) : (
            <div className="flex flex-wrap gap-1">
              {selectedGroupObj.itemIds.map((it) => {
                const mKey = `${it.type}:${it.id}`;
                const mLabel = objectMap.get(mKey)?.label || `${it.type}:${it.id}`;
                return (
                  <span
                    key={mKey}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-neutral-900/90 border border-purple-500/35 text-[10px] text-neutral-200"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectTargetKey?.(mKey)}
                      className="hover:text-purple-300 cursor-pointer max-w-[130px] truncate"
                      title={`Select individual member: ${mLabel}`}
                    >
                      {mLabel}
                    </button>
                    {typeof onRemoveMemberFromGroup === 'function' && (
                      <button
                        type="button"
                        onClick={() => onRemoveMemberFromGroup(selectedGroupObj.id, it.type, it.id)}
                        className="text-neutral-500 hover:text-rose-400 cursor-pointer leading-none"
                        title="Remove from group"
                      >
                        ×
                      </button>
                    )}
                  </span>
                );
              })}
            </div>
          )}

          {typeof onAddMemberToGroup === 'function' && availableMembersToAdd.length > 0 && (
            <div className="flex items-center gap-1.5">
              <select
                value={addMemberSelectKey}
                onChange={(e) => setAddMemberSelectKey(e.target.value)}
                className="flex-1 min-w-0 bg-neutral-950 border border-purple-500/35 rounded-lg px-2 py-1 text-[10px] text-neutral-200"
              >
                <option value="">+ Add scene object to this group...</option>
                {availableMembersToAdd.map((obj) => (
                  <option key={obj.key} value={obj.key}>
                    {obj.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!addMemberSelectKey}
                onClick={() => {
                  const item = objectMap.get(addMemberSelectKey);
                  if (item?.type && item?.id) {
                    onAddMemberToGroup(selectedGroupObj.id, item.type, item.id);
                    setAddMemberSelectKey('');
                  }
                }}
                className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-white text-[10px] font-bold cursor-pointer shrink-0"
              >
                Add
              </button>
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* SECTION 1: OBJECT & GROUP STATES (STATE SNAPSHOTS)                  */}
      {/* =================================================================== */}
      <div className="rounded-xl bg-neutral-900/75 border border-neutral-800 overflow-hidden">
        <button
          type="button"
          onClick={() => setStatesOpen((prev) => !prev)}
          className="w-full px-3 py-2.5 flex items-center justify-between bg-neutral-900/90 hover:bg-neutral-800/70 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="material-symbols-outlined text-base text-amber-400">layers</span>
            <span className="text-xs font-bold text-white">
              {selectedIsGroup ? 'Group States' : 'States'}
            </span>
            {selectedTargetLabel && (
              <span
                className={`text-[10px] font-mono px-1.5 py-0.5 rounded bg-neutral-800 truncate max-w-[145px] ${
                  selectedIsGroup ? 'text-purple-300' : 'text-amber-300'
                }`}
              >
                {selectedTargetLabel}
              </span>
            )}
          </div>
          <span className="material-symbols-outlined text-sm text-neutral-400">
            {statesOpen ? 'expand_less' : 'expand_more'}
          </span>
        </button>

        {statesOpen && (
          <div className="p-3 border-t border-neutral-800/80 space-y-2.5">
            {!selectedTargetKey ? (
              <div className="text-[11px] text-neutral-400 bg-black/30 rounded-lg p-3 text-center border border-dashed border-neutral-800">
                Select any 3D object or Scene Group to create and record its States.
              </div>
            ) : (
              <>
                {recordingState && recordingState.targetObjectUUID === selectedTargetKey && (
                  <div className="p-2.5 rounded-lg bg-amber-950/50 border border-amber-500/60 space-y-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-300">
                      <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping shrink-0" />
                      <span>Recording {selectedIsGroup ? 'Group State' : 'State'} &ldquo;{recordingState.name}&rdquo;</span>
                    </div>
                    <p className="text-[10px] text-amber-100/80 leading-relaxed">
                      {selectedIsGroup
                        ? 'Transform the whole group OR adjust individual members (e.g. exploded view, recolor, hide), then click Save Snapshot.'
                        : 'Move, rotate, scale, hide, or recolor the object in the viewport, then click Save Snapshot.'}
                    </p>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onRecordStateFromViewport?.(recordingState.id)}
                        className="flex-1 py-1.5 px-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-sm">check_circle</span>
                        <span>Save Snapshot</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onFinishRecordingState?.()}
                        className="py-1.5 px-2.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-[11px] font-semibold cursor-pointer"
                      >
                        Done
                      </button>
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <div
                    onClick={() => onPreviewState?.(selectedTargetKey, DEFAULT_STATE_ID)}
                    className={`px-2.5 py-2 rounded-lg border flex items-center justify-between gap-2 cursor-pointer transition-all ${
                      (!activePreviewStateId || activePreviewStateId === DEFAULT_STATE_ID)
                        ? 'bg-indigo-950/40 border-indigo-500/60 text-white'
                        : 'bg-neutral-950/60 border-neutral-800 text-neutral-300 hover:border-neutral-700'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2 h-2 rounded-full bg-indigo-400 shrink-0" />
                      <span className="text-xs font-semibold truncate">Default</span>
                      <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-400">
                        Base
                      </span>
                    </div>
                    <span className="text-[10px] text-neutral-500">
                      {selectedIsGroup ? 'All Members Base' : 'Editor State'}
                    </span>
                  </div>

                  {selectedObjectStates.map((st) => {
                    const isPreviewing = activePreviewStateId === st.id;
                    const isRecording = recordingStateId === st.id;
                    const { badges, memberCount, previewColor } = getStateBadges(st);

                    return (
                      <div
                        key={st.id}
                        className={`px-2.5 py-2 rounded-lg border transition-all ${
                          isRecording
                            ? 'bg-amber-950/40 border-amber-500/70'
                            : isPreviewing
                              ? 'bg-emerald-950/35 border-emerald-500/60'
                              : 'bg-neutral-950/60 border-neutral-800 hover:border-neutral-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          {editingStateNameId === st.id ? (
                            <input
                              type="text"
                              autoFocus
                              value={editingStateNameDraft}
                              onChange={(e) => setEditingStateNameDraft(e.target.value)}
                              onBlur={() => {
                                if (editingStateNameDraft.trim()) {
                                  onRenameState?.(st.id, editingStateNameDraft.trim());
                                }
                                setEditingStateNameId(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  if (editingStateNameDraft.trim()) {
                                    onRenameState?.(st.id, editingStateNameDraft.trim());
                                  }
                                  setEditingStateNameId(null);
                                } else if (e.key === 'Escape') {
                                  setEditingStateNameId(null);
                                }
                              }}
                              className="flex-1 min-w-0 px-2 py-0.5 rounded bg-black border border-indigo-400 text-xs text-white focus:outline-none"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => onPreviewState?.(selectedTargetKey, st.id)}
                              className="flex-1 min-w-0 text-left flex items-center gap-2 cursor-pointer"
                              title="Click to preview this state in the viewport"
                            >
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${
                                  isRecording
                                    ? 'bg-rose-400 animate-pulse'
                                    : isPreviewing
                                      ? 'bg-emerald-400'
                                      : selectedIsGroup
                                        ? 'bg-purple-400'
                                        : 'bg-amber-400/70'
                                }`}
                              />
                              <span className="text-xs font-semibold text-white truncate">{st.name}</span>
                            </button>
                          )}

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => onRecordStateFromViewport?.(st.id, true)}
                              className="p-1 rounded hover:bg-neutral-800 text-amber-400 hover:text-amber-300 cursor-pointer"
                              title="Record / Update this state from current viewport"
                            >
                              <span className="material-symbols-outlined text-sm">radio_button_checked</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingStateNameId(st.id);
                                setEditingStateNameDraft(st.name);
                              }}
                              className="p-1 rounded hover:bg-neutral-800 text-neutral-400 hover:text-white cursor-pointer"
                              title="Rename state"
                            >
                              <span className="material-symbols-outlined text-sm">edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteState?.(st.id)}
                              className="p-1 rounded hover:bg-rose-950/60 text-neutral-400 hover:text-rose-400 cursor-pointer"
                              title="Delete state"
                            >
                              <span className="material-symbols-outlined text-sm">delete</span>
                            </button>
                          </div>
                        </div>

                        {(memberCount > 0 || badges.length > 0) && (
                          <div className="flex flex-wrap items-center gap-1 mt-1.5 pl-4">
                            {memberCount > 0 && (
                              <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-purple-900/60 text-purple-200 border border-purple-500/30">
                                {memberCount} member{memberCount === 1 ? '' : 's'}
                              </span>
                            )}
                            {badges.map((b) => (
                              <span
                                key={b}
                                className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-neutral-800/90 text-neutral-300"
                              >
                                {b}
                              </span>
                            ))}
                            {previewColor && (
                              <span
                                className="w-3 h-3 rounded-full border border-white/25 inline-block"
                                style={{ backgroundColor: previewColor }}
                                title={`Color: ${previewColor}`}
                              />
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  disabled={selectedIsGroup && (selectedGroupObj?.itemIds?.length || 0) === 0}
                  onClick={() => onCreateState?.(selectedTargetKey)}
                  className="w-full py-2 px-3 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-40 disabled:cursor-not-allowed border border-amber-500/40 text-amber-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <span className="material-symbols-outlined text-sm">add_circle</span>
                  <span>{selectedIsGroup ? '+ Add Group State' : '+ Add State'}</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* =================================================================== */}
      {/* SECTION 1B: ANIMATION TIMELINE CLIPS (1-CLICK TRIGGER CONNECTOR)    */}
      {/* =================================================================== */}
      <div className="rounded-xl bg-neutral-900/75 border border-neutral-800 overflow-hidden">
        <button
          type="button"
          onClick={() => setTimelineBridgeOpen((prev) => !prev)}
          className="w-full px-3 py-2.5 flex items-center justify-between bg-neutral-900/90 hover:bg-neutral-800/70 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="material-symbols-outlined text-base text-fuchsia-400">movie_edit</span>
            <span className="text-xs font-bold text-white">Timeline Animations</span>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-neutral-800 text-fuchsia-300">
              {timelineClips.length}
            </span>
          </div>
          <span className="material-symbols-outlined text-sm text-neutral-400">
            {timelineBridgeOpen ? 'expand_less' : 'expand_more'}
          </span>
        </button>

        {timelineBridgeOpen && (
          <div className="p-3 border-t border-neutral-800/80 space-y-2">
            {timelineClips.length === 0 ? (
              <div className="text-[11px] text-neutral-400 bg-black/30 rounded-lg p-3 text-center border border-dashed border-neutral-800 space-y-2">
                <p>No clips created in the Animation Timeline yet.</p>
                {typeof onOpenTimeline === 'function' && (
                  <button
                    type="button"
                    onClick={() => onOpenTimeline(selectedTargetKey || null)}
                    className="px-2.5 py-1 rounded-lg bg-fuchsia-600/25 hover:bg-fuchsia-600/40 border border-fuchsia-500/45 text-fuchsia-200 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-xs">timeline</span>
                    <span>Open Animation Timeline</span>
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="text-[10px] text-neutral-400">
                  Connect any Animation Timeline clip to fire when clicking{' '}
                  <strong className="text-neutral-200">{getObjectName(selectedTargetKey) || 'the object'}</strong>:
                </div>
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                  {timelineClips.map((tc) => (
                    <div
                      key={`${tc.targetKey}::${tc.clipId}`}
                      className="px-2.5 py-1.5 rounded-lg bg-neutral-950/85 border border-neutral-800 hover:border-fuchsia-500/40 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-semibold text-fuchsia-100 truncate">
                          {tc.clipName}
                        </div>
                        <div className="text-[9px] text-neutral-400 truncate">
                          {tc.targetLabel} • {tc.duration.toFixed(1)}s{tc.keyCount > 0 ? ` • ${tc.keyCount} keys` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const triggerTarget = selectedTargetKey || tc.targetKey || SCENE_TARGET_ID;
                          const rule = createTriggerRule({
                            targetObjectUUID: triggerTarget,
                            trigger: { type: 'onClick' },
                            actions: [
                              createAction('PlayAnimation', {
                                scope: 'clip',
                                targetUUID: tc.targetKey,
                                clipId: tc.clipId,
                                clipName: tc.clipName,
                                mode: 'restart',
                                loop: 'once'
                              })
                            ]
                          });
                          onAddRule?.(rule);
                          setTriggersOpen(true);
                        }}
                        className="px-2 py-1 rounded-md bg-fuchsia-600/25 hover:bg-fuchsia-600/45 border border-fuchsia-500/45 text-fuchsia-200 text-[10px] font-bold shrink-0 cursor-pointer flex items-center gap-0.5"
                        title={`Add rule: On Click (${getObjectName(selectedTargetKey || tc.targetKey)}) → Play "${tc.clipName}"`}
                      >
                        <span className="material-symbols-outlined text-xs">bolt</span>
                        <span>+ Trigger</span>
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      const triggerTarget = selectedTargetKey || SCENE_TARGET_ID;
                      const rule = createTriggerRule({
                        targetObjectUUID: triggerTarget,
                        trigger: { type: triggerTarget === SCENE_TARGET_ID ? 'onKeyDown' : 'onClick' },
                        actions: [
                          createAction('PlayAnimation', {
                            scope: 'timeline',
                            mode: 'toggle',
                            loop: 'repeat',
                            startTime: 0,
                            endTime: timelineDuration
                          })
                        ]
                      });
                      onAddRule?.(rule);
                      setTriggersOpen(true);
                    }}
                    className="flex-1 py-1.5 px-2 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/35 border border-indigo-500/40 text-indigo-200 text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                    title="Create a trigger that plays/pauses the full synchronized Animation Timeline"
                  >
                    <span className="material-symbols-outlined text-xs">play_circle</span>
                    <span>+ Trigger Master Timeline</span>
                  </button>
                  {typeof onOpenTimeline === 'function' && (
                    <button
                      type="button"
                      onClick={() => onOpenTimeline(selectedTargetKey || null)}
                      className="py-1.5 px-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-[10px] font-semibold cursor-pointer shrink-0"
                    >
                      Timeline
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* =================================================================== */}
      {/* SECTION 2: INTERACTIONS / TRIGGERS (WHEN -> IF -> DO CARDS)         */}
      {/* =================================================================== */}
      <div className="rounded-xl bg-neutral-900/75 border border-neutral-800 overflow-hidden">
        <div className="px-3 py-2.5 flex items-center justify-between bg-neutral-900/90">
          <button
            type="button"
            onClick={() => setTriggersOpen((prev) => !prev)}
            className="flex items-center gap-2 cursor-pointer"
          >
            <span className="material-symbols-outlined text-base text-indigo-400">account_tree</span>
            <span className="text-xs font-bold text-white">Interactions</span>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-neutral-800 text-indigo-300">
              {filteredRules.length}
            </span>
          </button>
          <div className="flex items-center gap-1">
            {selectedTargetKey && (
              <div className="flex bg-black/50 rounded-md p-0.5 border border-neutral-800 text-[10px]">
                <button
                  type="button"
                  onClick={() => setRuleFilter('selected')}
                  className={`px-1.5 py-0.5 rounded cursor-pointer ${
                    ruleFilter === 'selected' ? 'bg-indigo-600 text-white font-semibold' : 'text-neutral-400'
                  }`}
                >
                  {selectedIsGroup ? 'Group' : 'Selected'}
                </button>
                {selectedIsGroup && (
                  <button
                    type="button"
                    onClick={() => setRuleFilter('group_members')}
                    className={`px-1.5 py-0.5 rounded cursor-pointer ${
                      ruleFilter === 'group_members' ? 'bg-purple-600 text-white font-semibold' : 'text-neutral-400'
                    }`}
                    title="Show rules targeting this Group OR any of its member objects"
                  >
                    +Members
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setRuleFilter('all')}
                  className={`px-1.5 py-0.5 rounded cursor-pointer ${
                    ruleFilter === 'all' ? 'bg-indigo-600 text-white font-semibold' : 'text-neutral-400'
                  }`}
                >
                  All
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => setTriggersOpen((prev) => !prev)}
              className="text-neutral-400 hover:text-white cursor-pointer"
            >
              <span className="material-symbols-outlined text-sm">
                {triggersOpen ? 'expand_less' : 'expand_more'}
              </span>
            </button>
          </div>
        </div>

        {triggersOpen && (
          <div className="p-3 border-t border-neutral-800/80 space-y-3">
            {filteredRules.length === 0 ? (
              <div className="text-[11px] text-neutral-400 bg-black/30 rounded-lg p-3 text-center border border-dashed border-neutral-800 space-y-2">
                <p>No trigger rules yet. Add a rule for any object or Scene Group.</p>
              </div>
            ) : (
              filteredRules.map((rule) => {
                const missingTriggerTarget = isTargetMissing(rule.targetObjectUUID);
                const emptyTriggerGroup = isTargetEmptyGroup(rule.targetObjectUUID);
                const triggerIsGroup = isGroupTargetKey(rule.targetObjectUUID);
                const triggerDef = TRIGGER_TYPES.find((t) => t.id === rule.trigger?.type) || TRIGGER_TYPES[0];
                const isSceneTrigger = triggerDef.scope === 'scene';
                const triggerClips =
                  rule.trigger?.type === 'onAnimationFinish' && typeof getClipsForTarget === 'function'
                    ? getClipsForTarget(rule.targetObjectUUID)
                    : [];

                return (
                  <div
                    key={rule.id}
                    className={`rounded-xl border transition-all overflow-hidden ${
                      !rule.enabled
                        ? 'bg-neutral-950/50 border-neutral-800/70 opacity-60'
                        : missingTriggerTarget
                          ? 'bg-rose-950/20 border-rose-500/50'
                          : triggerIsGroup
                            ? 'bg-neutral-950/85 border-purple-500/45 shadow-md'
                            : 'bg-neutral-950/85 border-neutral-700/80 shadow-md'
                    }`}
                  >
                    {/* WHEN HEADER */}
                    <div
                      className={`px-2.5 py-2 border-b border-neutral-800/90 space-y-2 ${
                        triggerIsGroup ? 'bg-purple-950/30' : 'bg-indigo-950/35'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                          <span
                            className={`text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded shrink-0 ${
                              triggerIsGroup
                                ? 'bg-purple-500/30 text-purple-200'
                                : 'bg-indigo-500/25 text-indigo-300'
                            }`}
                          >
                            WHEN
                          </span>
                          <select
                            value={rule.trigger?.type || 'onClick'}
                            onChange={(e) => {
                              const nextType = e.target.value;
                              const nextDef = TRIGGER_TYPES.find((t) => t.id === nextType);
                              const nextTarget =
                                nextDef?.scope === 'scene'
                                  ? SCENE_TARGET_ID
                                  : rule.targetObjectUUID === SCENE_TARGET_ID
                                    ? (selectedTargetKey || sceneObjects[0]?.key || SCENE_TARGET_ID)
                                    : rule.targetObjectUUID;
                              onUpdateRule?.(rule.id, {
                                targetObjectUUID: nextTarget,
                                trigger: {
                                  type: nextType,
                                  params:
                                    nextType === 'onKeyDown'
                                      ? { key: 'Space' }
                                      : nextType === 'onProximityEnter' || nextType === 'onProximityExit'
                                        ? { radius: 3.5 }
                                        : nextType === 'onAnimationFinish'
                                          ? { clipName: '' }
                                          : {}
                                }
                              });
                            }}
                            className="flex-1 min-w-0 bg-neutral-900 text-white text-[11px] font-semibold px-2 py-1 rounded border border-neutral-700 focus:outline-none focus:border-indigo-400"
                          >
                            {TRIGGER_TYPES.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onUpdateRule?.(rule.id, { enabled: !rule.enabled })}
                            className={`p-1 rounded hover:bg-neutral-800 cursor-pointer ${
                              rule.enabled ? 'text-emerald-400' : 'text-neutral-500'
                            }`}
                            title={rule.enabled ? 'Disable (mute) rule' : 'Enable rule'}
                          >
                            <span className="material-symbols-outlined text-sm">
                              {rule.enabled ? 'visibility' : 'visibility_off'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteRule?.(rule.id)}
                            className="p-1 rounded hover:bg-rose-950/60 text-neutral-400 hover:text-rose-400 cursor-pointer"
                            title="Delete trigger rule"
                          >
                            <span className="material-symbols-outlined text-sm">delete</span>
                          </button>
                        </div>
                      </div>

                      {!isSceneTrigger && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] text-neutral-400 shrink-0">
                            {triggerIsGroup ? 'Group:' : 'Target:'}
                          </span>
                          <select
                            value={rule.targetObjectUUID}
                            onChange={(e) => onUpdateRule?.(rule.id, { targetObjectUUID: e.target.value })}
                            className={`flex-1 min-w-0 bg-neutral-900 text-[11px] px-2 py-1 rounded border focus:outline-none ${
                              missingTriggerTarget
                                ? 'border-rose-500 text-rose-300'
                                : triggerIsGroup
                                  ? 'border-purple-500/60 text-purple-200'
                                  : 'border-neutral-700 text-neutral-200 focus:border-indigo-400'
                            }`}
                          >
                            {missingTriggerTarget && (
                              <option value={rule.targetObjectUUID}>
                                ⚠ Missing Target ({rule.targetObjectUUID})
                              </option>
                            )}
                            {renderTargetOptions()}
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              onStartEyedropper?.({
                                mode: 'ruleTarget',
                                ruleId: rule.id,
                                pickParentGroup: triggerIsGroup
                              })
                            }
                            className="p-1 rounded bg-neutral-800 hover:bg-cyan-700 text-cyan-300 hover:text-white cursor-pointer shrink-0"
                            title="Pick trigger object or group in 3D viewport"
                          >
                            <span className="material-symbols-outlined text-sm">colorize</span>
                          </button>
                        </div>
                      )}

                      {missingTriggerTarget && (
                        <div className="text-[10px] text-rose-300 bg-rose-950/50 border border-rose-500/40 rounded px-2 py-1 flex items-center gap-1">
                          <span className="material-symbols-outlined text-xs">warning</span>
                          <span>Missing Target — deleted from scene; skipped safely at runtime.</span>
                        </div>
                      )}

                      {!missingTriggerTarget && emptyTriggerGroup && (
                        <div className="text-[10px] text-amber-200 bg-amber-950/45 border border-amber-500/40 rounded px-2 py-1 flex items-center gap-1">
                          <span className="material-symbols-outlined text-xs">info</span>
                          <span>This Group has 0 members — add objects to enable triggers.</span>
                        </div>
                      )}

                      {rule.trigger?.type === 'onKeyDown' && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] text-neutral-400">Key:</span>
                          <input
                            type="text"
                            value={rule.trigger.params?.key ?? 'Space'}
                            onChange={(e) =>
                              onUpdateRule?.(rule.id, {
                                trigger: {
                                  ...rule.trigger,
                                  params: { ...(rule.trigger.params || {}), key: e.target.value }
                                }
                              })
                            }
                            placeholder="Space, E, Enter..."
                            className="flex-1 bg-neutral-900 border border-neutral-700 rounded px-2 py-0.5 text-[11px] font-mono text-white"
                          />
                        </div>
                      )}

                      {(rule.trigger?.type === 'onProximityEnter' || rule.trigger?.type === 'onProximityExit') && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] text-neutral-400">Radius (m):</span>
                          <input
                            type="number"
                            min="0.1"
                            step="0.25"
                            value={rule.trigger.params?.radius ?? 3.5}
                            onChange={(e) =>
                              onUpdateRule?.(rule.id, {
                                trigger: {
                                  ...rule.trigger,
                                  params: {
                                    ...(rule.trigger.params || {}),
                                    radius: Math.max(0.1, Number(e.target.value) || 0.1)
                                  }
                                }
                              })
                            }
                            className="w-20 bg-neutral-900 border border-neutral-700 rounded px-2 py-0.5 text-[11px] font-mono text-white"
                          />
                        </div>
                      )}

                      {rule.trigger?.type === 'onAnimationFinish' && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] text-neutral-400">Clip:</span>
                          {triggerClips.length > 0 ? (
                            <select
                              value={rule.trigger.params?.clipName ?? ''}
                              onChange={(e) =>
                                onUpdateRule?.(rule.id, {
                                  trigger: {
                                    ...rule.trigger,
                                    params: { ...(rule.trigger.params || {}), clipName: e.target.value }
                                  }
                                })
                              }
                              className="flex-1 bg-neutral-900 border border-neutral-700 rounded px-2 py-0.5 text-[11px] text-white"
                            >
                              <option value="">Any Clip</option>
                              {triggerClips.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type="text"
                              value={rule.trigger.params?.clipName ?? ''}
                              onChange={(e) =>
                                onUpdateRule?.(rule.id, {
                                  trigger: {
                                    ...rule.trigger,
                                    params: { ...(rule.trigger.params || {}), clipName: e.target.value }
                                  }
                                })
                              }
                              placeholder="Any clip (or exact clip name)"
                              className="flex-1 bg-neutral-900 border border-neutral-700 rounded px-2 py-0.5 text-[11px] text-white"
                            />
                          )}
                        </div>
                      )}
                    </div>

                    {/* OPTIONAL IF CONDITIONS */}
                    <div className="px-2.5 py-2 border-b border-neutral-800/70 bg-black/25 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[9px] font-black uppercase tracking-wider text-cyan-400">
                          IF {(rule.conditions?.length || 0) > 0 ? `(${rule.conditions.length} AND)` : '(Optional)'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const firstVar = graph?.variables?.[0];
                            const nextCond = createCondition({
                              variableName: firstVar?.name || '',
                              operator: '==',
                              value: firstVar ? firstVar.defaultValue : true
                            });
                            onUpdateRule?.(rule.id, {
                              conditions: [...(rule.conditions || []), nextCond]
                            });
                          }}
                          className="text-[10px] text-cyan-300 hover:text-cyan-200 font-semibold cursor-pointer"
                        >
                          + Add Condition
                        </button>
                      </div>

                      {(rule.conditions || []).map((cond, cIdx) => {
                        const varDef = (graph?.variables || []).find((v) => v.name === cond.variableName);
                        const updateCond = (patch) => {
                          const next = rule.conditions.map((c, idx) => (idx === cIdx ? { ...c, ...patch } : c));
                          onUpdateRule?.(rule.id, { conditions: next });
                        };
                        return (
                          <div key={cond.id || cIdx} className="flex items-center gap-1">
                            <select
                              value={cond.variableName}
                              onChange={(e) => updateCond({ variableName: e.target.value })}
                              className="flex-1 min-w-0 bg-neutral-900 border border-neutral-700 rounded px-1.5 py-0.5 text-[10px] text-white"
                            >
                              <option value="">Select Variable...</option>
                              {(graph?.variables || []).map((v) => (
                                <option key={v.id} value={v.name}>
                                  {v.name}
                                </option>
                              ))}
                            </select>
                            <select
                              value={cond.operator}
                              onChange={(e) => updateCond({ operator: e.target.value })}
                              className="w-12 bg-neutral-900 border border-neutral-700 rounded px-1 py-0.5 text-[10px] font-mono text-cyan-300"
                            >
                              {CONDITION_OPERATORS.map((op) => (
                                <option key={op.id} value={op.id}>
                                  {op.id}
                                </option>
                              ))}
                            </select>
                            {varDef?.type === 'boolean' ? (
                              <select
                                value={String(cond.value)}
                                onChange={(e) => updateCond({ value: e.target.value === 'true' })}
                                className="w-16 bg-neutral-900 border border-neutral-700 rounded px-1 py-0.5 text-[10px] text-white"
                              >
                                <option value="true">true</option>
                                <option value="false">false</option>
                              </select>
                            ) : (
                              <input
                                type={varDef?.type === 'number' ? 'number' : 'text'}
                                value={cond.value ?? ''}
                                onChange={(e) =>
                                  updateCond({
                                    value: varDef?.type === 'number' ? Number(e.target.value) : e.target.value
                                  })
                                }
                                className="w-16 bg-neutral-900 border border-neutral-700 rounded px-1.5 py-0.5 text-[10px] text-white"
                              />
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateRule?.(rule.id, {
                                  conditions: rule.conditions.filter((_, idx) => idx !== cIdx)
                                })
                              }
                              className="p-0.5 text-neutral-500 hover:text-rose-400 cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-xs">close</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    {/* DO ACTION LIST */}
                    <div className="p-2.5 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
                          DO ({rule.actions?.length || 0})
                        </span>
                      </div>

                      {(rule.actions || []).map((action, aIdx) => {
                        const isMasterTimelineAction = action.type === 'PlayAnimation' && action.scope === 'timeline';
                        const isAudioAction = AUDIO_ACTION_TYPE_SET.has(action.type);
                        const actionTargetMissing =
                          action.type !== 'Delay' &&
                          action.type !== 'SetVariable' &&
                          action.type !== 'FocusCamera' &&
                          !isAudioAction &&
                          !isMasterTimelineAction &&
                          isTargetMissing(action.targetUUID);
                        const actionIsGroup = isGroupTargetKey(action.targetUUID);
                        const actionTargetStates = getStatesForTarget(action.targetUUID);
                        const actionClips =
                          action.type === 'PlayAnimation' && typeof getClipsForTarget === 'function'
                            ? getClipsForTarget(action.targetUUID)
                            : [];

                        const updateAction = (patch) => {
                          const next = rule.actions.map((a, idx) => (idx === aIdx ? { ...a, ...patch } : a));
                          onUpdateRule?.(rule.id, { actions: next });
                        };

                        const replaceActionType = (newType) => {
                          const preservedTiming =
                            newType === 'Delay'
                              ? {}
                              : {
                                  delayMode: action.delayMode || 'immediate',
                                  delayMs: action.delayMs ?? 0,
                                  waitForActionId: action.waitForActionId || '',
                                  waitForAnimationTarget: action.waitForAnimationTarget || '',
                                  waitForAnimationClip: action.waitForAnimationClip || ''
                                };
                          const nextAction = createAction(newType, {
                            id: action.id,
                            targetUUID:
                              action.targetUUID ||
                              (rule.targetObjectUUID !== SCENE_TARGET_ID
                                ? rule.targetObjectUUID
                                : selectedTargetKey || sceneObjects[0]?.key || ''),
                            ...preservedTiming
                          });
                          const next = rule.actions.map((a, idx) => (idx === aIdx ? nextAction : a));
                          onUpdateRule?.(rule.id, { actions: next });
                        };

                        const earlierActions = (rule.actions || []).slice(0, aIdx);
                        const delayBadge = action.type !== 'Delay' ? formatDelayBadge(action, earlierActions) : null;
                        const timingControlPrefix = `action-timing-${rule.id}-${action.id || aIdx}`;

                        return (
                          <div
                            key={action.id || aIdx}
                            className={`p-2 rounded-lg border space-y-1.5 ${
                              actionTargetMissing
                                ? 'bg-rose-950/25 border-rose-500/50'
                                : actionIsGroup
                                  ? 'bg-neutral-900/90 border-purple-500/35'
                                  : 'bg-neutral-900/90 border-neutral-800'
                            }`}
                          >
                            <div className="flex items-center gap-1">
                              <span className="text-[10px] font-mono text-neutral-500 w-4 shrink-0">
                                {aIdx + 1}.
                              </span>
                              <select
                                value={action.type}
                                onChange={(e) => replaceActionType(e.target.value)}
                                className="flex-1 min-w-0 bg-neutral-950 border border-neutral-700 rounded px-1.5 py-1 text-[11px] font-semibold text-emerald-200 focus:outline-none focus:border-emerald-400"
                              >
                                {ACTION_TYPES.map((at) => (
                                  <option key={at.id} value={at.id}>
                                    {at.label}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={aIdx === 0}
                                onClick={() => {
                                  const next = [...rule.actions];
                                  [next[aIdx - 1], next[aIdx]] = [next[aIdx], next[aIdx - 1]];
                                  onUpdateRule?.(rule.id, { actions: next });
                                }}
                                className="p-0.5 text-neutral-500 hover:text-white disabled:opacity-25 cursor-pointer"
                                title="Move action up"
                              >
                                <span className="material-symbols-outlined text-xs">arrow_upward</span>
                              </button>
                              <button
                                type="button"
                                disabled={aIdx === rule.actions.length - 1}
                                onClick={() => {
                                  const next = [...rule.actions];
                                  [next[aIdx + 1], next[aIdx]] = [next[aIdx], next[aIdx + 1]];
                                  onUpdateRule?.(rule.id, { actions: next });
                                }}
                                className="p-0.5 text-neutral-500 hover:text-white disabled:opacity-25 cursor-pointer"
                                title="Move action down"
                              >
                                <span className="material-symbols-outlined text-xs">arrow_downward</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateRule?.(rule.id, {
                                    actions: rule.actions.filter((_, idx) => idx !== aIdx)
                                  })
                                }
                                className="p-0.5 text-neutral-500 hover:text-rose-400 cursor-pointer"
                                title="Remove action"
                              >
                                <span className="material-symbols-outlined text-xs">close</span>
                              </button>
                            </div>

                            {/* Target Object / Group Picker */}
                            {['TransitionState', 'ToggleState', 'PlayAnimation', 'SwapMaterial', 'SetVisibility'].includes(action.type) &&
                              !isMasterTimelineAction && (
                              <div className="flex items-center gap-1 pl-4">
                                <span className="text-[10px] text-neutral-500 shrink-0">
                                  {actionIsGroup ? 'Group:' : 'On:'}
                                </span>
                                <select
                                  value={action.targetUUID || ''}
                                  onChange={(e) => updateAction({ targetUUID: e.target.value })}
                                  className={`flex-1 min-w-0 bg-neutral-950 border rounded px-1.5 py-0.5 text-[10px] ${
                                    actionTargetMissing
                                      ? 'border-rose-500 text-rose-300'
                                      : actionIsGroup
                                        ? 'border-purple-500/60 text-purple-200'
                                        : 'border-neutral-700 text-neutral-200'
                                  }`}
                                >
                                  <option value="">Select Object or Group...</option>
                                  {actionTargetMissing && (
                                    <option value={action.targetUUID}>
                                      ⚠ Missing Target ({action.targetUUID})
                                    </option>
                                  )}
                                  {renderTargetOptions()}
                                </select>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onStartEyedropper?.({
                                      mode: 'actionTarget',
                                      ruleId: rule.id,
                                      actionIndex: aIdx,
                                      pickParentGroup: actionIsGroup
                                    })
                                  }
                                  className="p-1 rounded bg-neutral-800 hover:bg-cyan-700 text-cyan-300 hover:text-white cursor-pointer shrink-0"
                                  title="Pick action target object or group in 3D viewport"
                                >
                                  <span className="material-symbols-outlined text-xs">colorize</span>
                                </button>
                              </div>
                            )}

                            {/* TransitionState */}
                            {action.type === 'TransitionState' && (
                              <div className="pl-4 space-y-1">
                                <select
                                  value={action.stateId || DEFAULT_STATE_ID}
                                  onChange={(e) => updateAction({ stateId: e.target.value })}
                                  className="w-full bg-neutral-950 border border-neutral-700 rounded px-1.5 py-0.5 text-[10px] text-amber-200"
                                >
                                  <option value={DEFAULT_STATE_ID}>Default (Base State)</option>
                                  {actionTargetStates.map((st) => (
                                    <option key={st.id} value={st.id}>
                                      {st.name}
                                    </option>
                                  ))}
                                </select>
                                <div className="grid grid-cols-3 gap-1">
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="number"
                                      min="0"
                                      step="0.1"
                                      value={action.duration ?? 0.5}
                                      onChange={(e) =>
                                        updateAction({ duration: Math.max(0, Number(e.target.value) || 0) })
                                      }
                                      className="w-full bg-neutral-950 border border-neutral-700 rounded px-1.5 py-0.5 text-[10px] font-mono text-white"
                                      title="Transition duration in seconds"
                                    />
                                    <span className="text-[9px] text-neutral-500">s</span>
                                  </div>
                                  <select
                                    value={action.easing || 'easeInOutCubic'}
                                    onChange={(e) => updateAction({ easing: e.target.value })}
                                    className="col-span-2 bg-neutral-950 border border-neutral-700 rounded px-1.5 py-0.5 text-[10px] text-neutral-200"
                                  >
                                    {EASING_OPTIONS.map((ea) => (
                                      <option key={ea.id} value={ea.id}>
                                        {ea.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                {actionIsGroup && (
                                  <div className="flex items-center gap-1.5 pt-0.5" title="Cascade delay between each group member">
                                    <span className="text-[9px] text-purple-300 font-semibold">Member Stagger:</span>
                                    <input
                                      type="number"
                                      min="0"
                                      step="0.02"
                                      value={action.stagger ?? 0}
                                      onChange={(e) =>
                                        updateAction({ stagger: Math.max(0, Number(e.target.value) || 0) })
                                      }
                                      className="w-16 bg-neutral-950 border border-purple-500/40 rounded px-1.5 py-0.5 text-[10px] font-mono text-purple-100"
                                    />
                                    <span className="text-[9px] text-neutral-500">s / member</span>
                                  </div>
                                )}
                              </div>
                            )}

                            {/* ToggleState */}
                            {action.type === 'ToggleState' && (
                              <div className="pl-4 space-y-1">
                                <div className="grid grid-cols-2 gap-1">
                                  <select
                                    value={action.stateAId || DEFAULT_STATE_ID}
                                    onChange={(e) => updateAction({ stateAId: e.target.value })}
                                    className="bg-neutral-950 border border-neutral-700 rounded px-1.5 py-0.5 text-[10px] text-amber-200"
                                  >
                                    <option value={DEFAULT_STATE_ID}>Default</option>
                                    {actionTargetStates.map((st) => (
                                      <option key={st.id} value={st.id}>
                                        {st.name}
                                      </option>
                                    ))}
                                  </select>
                                  <select
                                    value={action.stateBId || DEFAULT_STATE_ID}
                                    onChange={(e) => updateAction({ stateBId: e.target.value })}
                                    className="bg-neutral-950 border border-neutral-700 rounded px-1.5 py-0.5 text-[10px] text-amber-200"
                                  >
                                    <option value={DEFAULT_STATE_ID}>Default</option>
                                    {actionTargetStates.map((st) => (
                                      <option key={st.id} value={st.id}>
                                        {st.name}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div className="grid grid-cols-3 gap-1">
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="number"
                                      min="0"
                                      step="0.1"
                                      value={action.duration ?? 0.5}
                                      onChange={(e) =>
                                        updateAction({ duration: Math.max(0, Number(e.target.value) || 0) })
                                      }
                                      className="w-full bg-neutral-950 border border-neutral-700 rounded px-1.5 py-0.5 text-[10px] font-mono text-white"
                                    />
                                    <span className="text-[9px] text-neutral-500">s</span>
                                  </div>
                                  <select
                                    value={action.easing || 'easeInOutCubic'}
                                    onChange={(e) => updateAction({ easing: e.target.value })}
                                    className="col-span-2 bg-neutral-950 border border-neutral-700 rounded px-1.5 py-0.5 text-[10px] text-neutral-200"
                                  >
                                    {EASING_OPTIONS.map((ea) => (
                                      <option key={ea.id} value={ea.id}>
                                        {ea.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                {actionIsGroup && (
                                  <div className="flex items-center gap-1.5 pt-0.5" title="Cascade delay between each group member">
                                    <span className="text-[9px] text-purple-300 font-semibold">Member Stagger:</span>
                                    <input
                                      type="number"
                                      min="0"
                                      step="0.02"
                                      value={action.stagger ?? 0}
                                      onChange={(e) =>
                                        updateAction({ stagger: Math.max(0, Number(e.target.value) || 0) })
                                      }
                                      className="w-16 bg-neutral-950 border border-purple-500/40 rounded px-1.5 py-0.5 text-[10px] font-mono text-purple-100"
                                    />
                                    <span className="text-[9px] text-neutral-500">s / member</span>
                                  </div>
                                )}
                              </div>
                            )}

                            {/* PlayAnimation (Timeline Clip OR Master Timeline) */}
                            {action.type === 'PlayAnimation' && (
                              <div className="pl-4 space-y-1.5">
                                {/* Scope Switch: Specific Timeline Clip vs Full Master Timeline */}
                                <div className="flex items-center gap-1 bg-black/45 p-0.5 rounded-md border border-neutral-800">
                                  <button
                                    type="button"
                                    onClick={() => updateAction({ scope: 'clip' })}
                                    className={`flex-1 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                                      !isMasterTimelineAction
                                        ? 'bg-fuchsia-600/80 text-white'
                                        : 'text-neutral-400 hover:text-neutral-200'
                                    }`}
                                  >
                                    Timeline Clip
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => updateAction({ scope: 'timeline' })}
                                    className={`flex-1 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                                      isMasterTimelineAction
                                        ? 'bg-indigo-600/90 text-white'
                                        : 'text-neutral-400 hover:text-neutral-200'
                                    }`}
                                  >
                                    Master Timeline
                                  </button>
                                </div>

                                {!isMasterTimelineAction ? (
                                  <>
                                    {/* Visual Timeline Clip Picker (auto-binds Target + Clip ID + Clip Name) */}
                                    {timelineClips.length > 0 ? (
                                      <select
                                        value={
                                          action.clipId && action.targetUUID
                                            ? `${action.targetUUID}::${action.clipId}`
                                            : ''
                                        }
                                        onChange={(e) => {
                                          const raw = e.target.value;
                                          if (!raw) {
                                            updateAction({ clipId: '', clipName: '' });
                                            return;
                                          }
                                          const sep = raw.indexOf('::');
                                          const tKey = raw.slice(0, sep);
                                          const cId = raw.slice(sep + 2);
                                          const found = timelineClips.find(
                                            (c) => c.targetKey === tKey && c.clipId === cId
                                          );
                                          if (found) {
                                            updateAction({
                                              targetUUID: found.targetKey,
                                              clipId: found.clipId,
                                              clipName: found.clipName
                                            });
                                          }
                                        }}
                                        className="w-full bg-neutral-950 border border-fuchsia-500/45 rounded px-1.5 py-1 text-[10px] text-fuchsia-200"
                                        title="Pick any animation clip created in the Animation Timeline"
                                      >
                                        <option value="">
                                          {action.clipName
                                            ? `Clip: ${action.clipName} (Custom / Active)`
                                            : 'Pick a Timeline Clip (or Active Clip)...'}
                                        </option>
                                        {timelineClips.filter((c) => c.targetKey === action.targetUUID).length > 0 && (
                                          <optgroup label="Clips on Selected Target">
                                            {timelineClips
                                              .filter((c) => c.targetKey === action.targetUUID)
                                              .map((c) => (
                                                <option
                                                  key={`cur::${c.targetKey}::${c.clipId}`}
                                                  value={`${c.targetKey}::${c.clipId}`}
                                                >
                                                  ★ {c.clipName} ({c.duration.toFixed(1)}s
                                                  {c.keyCount > 0 ? ` • ${c.keyCount} keys` : ''})
                                                </option>
                                              ))}
                                          </optgroup>
                                        )}
                                        <optgroup label="All Timeline Clips in Scene">
                                          {timelineClips.map((c) => (
                                            <option
                                              key={`all::${c.targetKey}::${c.clipId}`}
                                              value={`${c.targetKey}::${c.clipId}`}
                                            >
                                              {c.targetLabel} → {c.clipName} ({c.duration.toFixed(1)}s)
                                            </option>
                                          ))}
                                        </optgroup>
                                      </select>
                                    ) : actionClips.length > 0 ? (
                                      <select
                                        value={action.clipName || ''}
                                        onChange={(e) => updateAction({ clipName: e.target.value, clipId: '' })}
                                        className="w-full bg-neutral-950 border border-neutral-700 rounded px-1.5 py-0.5 text-[10px] text-purple-200"
                                      >
                                        <option value="">Active / First Clip</option>
                                        {actionClips.map((c) => (
                                          <option key={c} value={c}>
                                            {c}
                                          </option>
                                        ))}
                                      </select>
                                    ) : (
                                      <div className="flex items-center gap-1">
                                        <input
                                          type="text"
                                          value={action.clipName || ''}
                                          onChange={(e) => updateAction({ clipName: e.target.value, clipId: '' })}
                                          placeholder="Clip name (or create in Timeline)"
                                          className="flex-1 min-w-0 bg-neutral-950 border border-neutral-700 rounded px-1.5 py-0.5 text-[10px] text-white"
                                        />
                                        {typeof onOpenTimeline === 'function' && (
                                          <button
                                            type="button"
                                            onClick={() => onOpenTimeline(action.targetUUID || selectedTargetKey || null)}
                                            className="px-1.5 py-0.5 rounded bg-fuchsia-700/40 hover:bg-fuchsia-600/60 text-fuchsia-200 text-[9px] font-bold shrink-0 cursor-pointer"
                                            title="Open Animation Timeline to create keyframes for this object"
                                          >
                                            Timeline
                                          </button>
                                        )}
                                      </div>
                                    )}

                                    <div className="grid grid-cols-3 gap-1">
                                      <select
                                        value={action.mode || 'play'}
                                        onChange={(e) => updateAction({ mode: e.target.value })}
                                        className="bg-neutral-950 border border-neutral-700 rounded px-1 py-0.5 text-[10px] text-white"
                                      >
                                        <option value="play">Play</option>
                                        <option value="restart">Restart</option>
                                        <option value="toggle">Play / Pause</option>
                                        <option value="crossfade">Crossfade</option>
                                        <option value="pause">Pause</option>
                                        <option value="stop">Stop &amp; Reset</option>
                                      </select>
                                      <select
                                        value={action.loop || 'repeat'}
                                        onChange={(e) => updateAction({ loop: e.target.value })}
                                        className="bg-neutral-950 border border-neutral-700 rounded px-1 py-0.5 text-[10px] text-white"
                                      >
                                        <option value="once">Play Once</option>
                                        <option value="repeat">Loop</option>
                                        <option value="pingpong">Ping-Pong</option>
                                      </select>
                                      <div className="flex items-center gap-0.5" title="Playback speed multiplier">
                                        <input
                                          type="number"
                                          min="0.1"
                                          max="5"
                                          step="0.25"
                                          value={action.speed ?? 1}
                                          onChange={(e) =>
                                            updateAction({ speed: Math.max(0.05, Number(e.target.value) || 1) })
                                          }
                                          className="w-full bg-neutral-950 border border-neutral-700 rounded px-1 py-0.5 text-[10px] font-mono text-white"
                                        />
                                        <span className="text-[9px] text-neutral-500">x</span>
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <label className="flex items-center gap-1 text-[9px] text-neutral-400">
                                        <span>Start</span>
                                        <input
                                          type="number"
                                          min="0"
                                          step="0.1"
                                          value={action.startTime ?? 0}
                                          onChange={(e) =>
                                            updateAction({ startTime: Math.max(0, Number(e.target.value) || 0) })
                                          }
                                          className="w-12 bg-neutral-950 border border-neutral-700 rounded px-1 py-0.5 text-[10px] font-mono text-white"
                                        />
                                        <span>s</span>
                                      </label>
                                      {action.mode === 'crossfade' && (
                                        <label className="flex items-center gap-1 text-[9px] text-neutral-400">
                                          <span>Fade</span>
                                          <input
                                            type="number"
                                            min="0.05"
                                            step="0.05"
                                            value={action.crossfadeDuration ?? 0.3}
                                            onChange={(e) =>
                                              updateAction({
                                                crossfadeDuration: Math.max(0.05, Number(e.target.value) || 0.3)
                                              })
                                            }
                                            className="w-12 bg-neutral-950 border border-neutral-700 rounded px-1 py-0.5 text-[10px] font-mono text-white"
                                          />
                                          <span>s</span>
                                        </label>
                                      )}
                                      <label className="flex items-center gap-1 text-[9px] text-neutral-300 cursor-pointer ml-auto">
                                        <input
                                          type="checkbox"
                                          checked={Boolean(action.reverse)}
                                          onChange={(e) => updateAction({ reverse: e.target.checked })}
                                          className="accent-fuchsia-500"
                                        />
                                        <span>Reverse</span>
                                      </label>
                                    </div>
                                  </>
                                ) : (
                                  /* Master Timeline Playback Controls */
                                  <div className="space-y-1.5">
                                    <div className="grid grid-cols-3 gap-1">
                                      <select
                                        value={action.mode || 'play'}
                                        onChange={(e) => updateAction({ mode: e.target.value })}
                                        className="bg-neutral-950 border border-indigo-500/45 rounded px-1 py-0.5 text-[10px] text-indigo-100"
                                      >
                                        <option value="play">Play</option>
                                        <option value="restart">Restart</option>
                                        <option value="toggle">Play / Pause</option>
                                        <option value="pause">Pause</option>
                                        <option value="stop">Stop &amp; Reset</option>
                                        <option value="seek">Jump to Time</option>
                                      </select>
                                      <select
                                        value={action.loop || 'repeat'}
                                        onChange={(e) => updateAction({ loop: e.target.value })}
                                        className="bg-neutral-950 border border-neutral-700 rounded px-1 py-0.5 text-[10px] text-white"
                                      >
                                        <option value="once">Play Once</option>
                                        <option value="repeat">Loop</option>
                                        <option value="pingpong">Ping-Pong</option>
                                      </select>
                                      <div className="flex items-center gap-0.5" title="Playback speed">
                                        <input
                                          type="number"
                                          min="0.1"
                                          max="5"
                                          step="0.25"
                                          value={action.speed ?? 1}
                                          onChange={(e) =>
                                            updateAction({ speed: Math.max(0.05, Number(e.target.value) || 1) })
                                          }
                                          className="w-full bg-neutral-950 border border-neutral-700 rounded px-1 py-0.5 text-[10px] font-mono text-white"
                                        />
                                        <span className="text-[9px] text-neutral-500">x</span>
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <label className="flex items-center gap-1 text-[9px] text-neutral-400">
                                        <span>From</span>
                                        <input
                                          type="number"
                                          min="0"
                                          max={timelineDuration}
                                          step="0.1"
                                          value={action.startTime ?? 0}
                                          onChange={(e) =>
                                            updateAction({ startTime: Math.max(0, Number(e.target.value) || 0) })
                                          }
                                          className="w-12 bg-neutral-950 border border-neutral-700 rounded px-1 py-0.5 text-[10px] font-mono text-white"
                                        />
                                        <span>s</span>
                                      </label>
                                      {action.mode !== 'seek' && (
                                        <label className="flex items-center gap-1 text-[9px] text-neutral-400">
                                          <span>To</span>
                                          <input
                                            type="number"
                                            min="0"
                                            max={timelineDuration}
                                            step="0.1"
                                            placeholder={timelineDuration.toFixed(1)}
                                            value={action.endTime ?? ''}
                                            onChange={(e) =>
                                              updateAction({
                                                endTime:
                                                  e.target.value === ''
                                                    ? null
                                                    : Math.max(0, Number(e.target.value) || 0)
                                              })
                                            }
                                            className="w-12 bg-neutral-950 border border-neutral-700 rounded px-1 py-0.5 text-[10px] font-mono text-white"
                                          />
                                          <span>s</span>
                                        </label>
                                      )}
                                      <label className="flex items-center gap-1 text-[9px] text-neutral-300 cursor-pointer ml-auto">
                                        <input
                                          type="checkbox"
                                          checked={Boolean(action.reverse)}
                                          onChange={(e) => updateAction({ reverse: e.target.checked })}
                                          className="accent-indigo-500"
                                        />
                                        <span>Reverse</span>
                                      </label>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}

                            {/* SwapMaterial */}
                            {action.type === 'SwapMaterial' && (
                              <div className="pl-4 space-y-1">
                                {sceneMaterials.length > 0 && (
                                  <select
                                    value={action.materialUUID || ''}
                                    onChange={(e) => updateAction({ materialUUID: e.target.value })}
                                    className="w-full bg-neutral-950 border border-neutral-700 rounded px-1.5 py-0.5 text-[10px] text-white"
                                  >
                                    <option value="">Custom Color / PBR Override</option>
                                    {sceneMaterials.map((m) => (
                                      <option key={m.uuid} value={m.uuid}>
                                        Material: {m.name}
                                      </option>
                                    ))}
                                  </select>
                                )}
                                {!action.materialUUID && (
                                  <div className="flex items-center gap-2">
                                    <label className="flex items-center gap-1 text-[10px] text-neutral-400">
                                      <span>Color</span>
                                      <input
                                        type="color"
                                        value={action.color || '#38bdf8'}
                                        onChange={(e) => updateAction({ color: e.target.value })}
                                        className="w-6 h-5 rounded cursor-pointer bg-transparent border-0"
                                      />
                                    </label>
                                    <label className="flex items-center gap-1 text-[10px] text-neutral-400">
                                      <span>Emissive</span>
                                      <input
                                        type="color"
                                        value={action.emissive || '#000000'}
                                        onChange={(e) => updateAction({ emissive: e.target.value })}
                                        className="w-6 h-5 rounded cursor-pointer bg-transparent border-0"
                                      />
                                    </label>
                                  </div>
                                )}
                              </div>
                            )}

                            {/* SetVisibility */}
                            {action.type === 'SetVisibility' && (
                              <div className="pl-4">
                                <select
                                  value={action.mode || 'toggle'}
                                  onChange={(e) => updateAction({ mode: e.target.value })}
                                  className="w-full bg-neutral-950 border border-neutral-700 rounded px-1.5 py-0.5 text-[10px] text-white"
                                >
                                  <option value="show">{actionIsGroup ? 'Show Entire Group' : 'Show Object'}</option>
                                  <option value="hide">{actionIsGroup ? 'Hide Entire Group' : 'Hide Object'}</option>
                                  <option value="toggle">{actionIsGroup ? 'Toggle Group Visibility' : 'Toggle Visibility'}</option>
                                </select>
                              </div>
                            )}

                            {/* FocusCamera */}
                            {action.type === 'FocusCamera' && (
                              <div className="pl-4 space-y-1">
                                <select
                                  value={action.cameraBookmarkId || ''}
                                  onChange={(e) => updateAction({ cameraBookmarkId: e.target.value })}
                                  className="w-full bg-neutral-950 border border-neutral-700 rounded px-1.5 py-0.5 text-[10px] text-sky-200"
                                >
                                  <option value="">Frame Target Object / Group (Auto)...</option>
                                  {(graph?.cameraBookmarks || []).map((bm) => (
                                    <option key={bm.id} value={bm.id}>
                                      Bookmark: {bm.name}
                                    </option>
                                  ))}
                                </select>
                                {!action.cameraBookmarkId && (
                                  <div className="flex items-center gap-1">
                                    <select
                                      value={action.targetUUID || ''}
                                      onChange={(e) => updateAction({ targetUUID: e.target.value })}
                                      className="flex-1 bg-neutral-950 border border-neutral-700 rounded px-1.5 py-0.5 text-[10px] text-neutral-200"
                                    >
                                      <option value="">Select Object or Group to Frame...</option>
                                      {renderTargetOptions()}
                                    </select>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onStartEyedropper?.({
                                          mode: 'actionTarget',
                                          ruleId: rule.id,
                                          actionIndex: aIdx,
                                          pickParentGroup: isGroupTargetKey(action.targetUUID)
                                        })
                                      }
                                      className="p-1 rounded bg-neutral-800 hover:bg-cyan-700 text-cyan-300 cursor-pointer"
                                    >
                                      <span className="material-symbols-outlined text-xs">colorize</span>
                                    </button>
                                  </div>
                                )}
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[10px] text-neutral-500">Duration:</span>
                                  <input
                                    type="number"
                                    min="0"
                                    step="0.1"
                                    value={action.duration ?? 0.8}
                                    onChange={(e) =>
                                      updateAction({ duration: Math.max(0, Number(e.target.value) || 0) })
                                    }
                                    className="w-16 bg-neutral-950 border border-neutral-700 rounded px-1.5 py-0.5 text-[10px] font-mono text-white"
                                  />
                                  <span className="text-[9px] text-neutral-500">s</span>
                                </div>
                              </div>
                            )}

                            {/* SetVariable */}
                            {action.type === 'SetVariable' && (
                              <div className="pl-4 grid grid-cols-3 gap-1">
                                <select
                                  value={action.variableName || ''}
                                  onChange={(e) => updateAction({ variableName: e.target.value })}
                                  className="bg-neutral-950 border border-neutral-700 rounded px-1 py-0.5 text-[10px] text-cyan-200"
                                >
                                  <option value="">Variable...</option>
                                  {(graph?.variables || []).map((v) => (
                                    <option key={v.id} value={v.name}>
                                      {v.name}
                                    </option>
                                  ))}
                                </select>
                                <select
                                  value={action.operation || 'toggle'}
                                  onChange={(e) => updateAction({ operation: e.target.value })}
                                  className="bg-neutral-950 border border-neutral-700 rounded px-1 py-0.5 text-[10px] text-white"
                                >
                                  <option value="set">Set</option>
                                  <option value="toggle">Toggle</option>
                                  <option value="increment">Increment (+)</option>
                                </select>
                                {action.operation !== 'toggle' && (
                                  <input
                                    type="text"
                                    value={action.value ?? ''}
                                    onChange={(e) => updateAction({ value: e.target.value })}
                                    placeholder={action.operation === 'increment' ? '1' : 'value'}
                                    className="bg-neutral-950 border border-neutral-700 rounded px-1.5 py-0.5 text-[10px] text-white"
                                  />
                                )}
                              </div>
                            )}

                            {/* Delay */}
                            {action.type === 'Delay' && (
                              <div className="pl-4 flex items-center gap-1.5">
                                <span className="text-[10px] text-neutral-400">Wait for</span>
                                <input
                                  type="number"
                                  min="0"
                                  step="0.1"
                                  value={action.seconds ?? 0.5}
                                  onChange={(e) =>
                                    updateAction({ seconds: Math.max(0, Number(e.target.value) || 0) })
                                  }
                                  className="w-20 bg-neutral-950 border border-neutral-700 rounded px-1.5 py-0.5 text-[10px] font-mono text-white"
                                />
                                <span className="text-[10px] text-neutral-400">seconds before next action</span>
                              </div>
                            )}

                            {/* PlayAudioCue — Project Tracks + Built-In Spatial SFX / Soundscapes / Drums / Synths */}
                            {action.type === 'PlayAudioCue' && (() => {
                              const projectTracks = Array.isArray(audioConfig?.tracks) ? audioConfig.tracks : [];
                              return (
                                <div className="pl-4 space-y-1.5">
                                  <div className="flex items-center gap-1">
                                    <select
                                      value={action.cueId || ''}
                                      onChange={(e) => updateAction({ cueId: e.target.value })}
                                      className="flex-1 min-w-0 bg-neutral-950 border border-cyan-500/40 rounded px-1.5 py-1 text-[10px] text-cyan-200"
                                    >
                                      <option value="">Select sound or project track...</option>
                                      {projectTracks.length > 0 && (
                                        <optgroup label={`Project Audio Tracks (${projectTracks.length})`}>
                                          {projectTracks.map((trk) => (
                                            <option key={trk.id} value={trk.binding?.interactionCueId || trk.id}>
                                              Track: {trk.name} ({trk.category})
                                            </option>
                                          ))}
                                        </optgroup>
                                      )}
                                      <optgroup label={`Spatial AR SFX (${SFX_PRESETS.length})`}>
                                        {SFX_PRESETS.map((p) => (
                                          <option key={p.id} value={p.id}>
                                            SFX: {p.name}
                                          </option>
                                        ))}
                                      </optgroup>
                                      <optgroup label={`Soundscapes (${SOUNDSCAPE_PRESETS.length})`}>
                                        {SOUNDSCAPE_PRESETS.map((p) => (
                                          <option key={p.id} value={p.id}>
                                            Soundscape: {p.name}
                                          </option>
                                        ))}
                                      </optgroup>
                                      <optgroup label={`Drums & Percussion (${DRUM_PRESETS.length})`}>
                                        {DRUM_PRESETS.map((p) => (
                                          <option key={p.id} value={p.id}>
                                            Drum: {p.name}
                                          </option>
                                        ))}
                                      </optgroup>
                                      <optgroup label={`Melodic Synths (${SYNTH_PRESETS.length})`}>
                                        {SYNTH_PRESETS.map((p) => (
                                          <option key={p.id} value={p.id}>
                                            Synth: {p.name}
                                          </option>
                                        ))}
                                      </optgroup>
                                    </select>
                                    {typeof onAuditionAudioCue === 'function' && (
                                      <button
                                        type="button"
                                        onClick={() => onAuditionAudioCue(action.cueId)}
                                        disabled={!action.cueId}
                                        className="px-2 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/50 text-cyan-200 text-[10px] font-bold disabled:opacity-40 cursor-pointer flex items-center gap-0.5 shrink-0"
                                        title="Audition selected sound immediately"
                                      >
                                        <span className="material-symbols-outlined text-xs">volume_up</span>
                                        <span>Test</span>
                                      </button>
                                    )}
                                  </div>

                                  <div className="flex items-center justify-between gap-1.5">
                                    <select
                                      value={action.targetUUID || ''}
                                      onChange={(e) => updateAction({ targetUUID: e.target.value })}
                                      className="flex-1 bg-neutral-950 border border-neutral-700 rounded px-1.5 py-0.5 text-[10px] text-neutral-300"
                                      title="Optional 3D object to anchor positional audio"
                                    >
                                      <option value="">Spatial Source: Scene (Global)</option>
                                      {sceneObjects.map((o) => (
                                        <option key={o.key} value={o.key}>
                                          Anchor 3D: {o.label}
                                        </option>
                                      ))}
                                    </select>
                                    {typeof onOpenAudioDock === 'function' && (
                                      <button
                                        type="button"
                                        onClick={onOpenAudioDock}
                                        className="text-[9px] font-mono text-cyan-400 hover:underline cursor-pointer shrink-0"
                                      >
                                        Audio Studio →
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })()}

                            {/* StopAudioCue */}
                            {action.type === 'StopAudioCue' && (() => {
                              const projectTracks = Array.isArray(audioConfig?.tracks) ? audioConfig.tracks : [];
                              return (
                                <div className="pl-4 flex items-center gap-1.5">
                                  <span className="text-[10px] text-neutral-400 shrink-0">Stop</span>
                                  <select
                                    value={action.cueId || ''}
                                    onChange={(e) => updateAction({ cueId: e.target.value })}
                                    className="flex-1 bg-neutral-950 border border-neutral-700 rounded px-1.5 py-1 text-[10px] text-cyan-200"
                                  >
                                    <option value="">All Audio Playback</option>
                                    {projectTracks.map((trk) => (
                                      <option key={trk.id} value={trk.binding?.interactionCueId || trk.id}>
                                        Track: {trk.name}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              );
                            })()}

                            {/* CrossfadeAudioTrack */}
                            {action.type === 'CrossfadeAudioTrack' && (() => {
                              const projectTracks = Array.isArray(audioConfig?.tracks) ? audioConfig.tracks : [];
                              const volPct = Math.round((action.targetVolume ?? 0.8) * 100);
                              return (
                                <div className="pl-4 space-y-1">
                                  <div className="flex items-center gap-1.5">
                                    <select
                                      value={action.trackId || ''}
                                      onChange={(e) => updateAction({ trackId: e.target.value })}
                                      className="flex-1 bg-neutral-950 border border-cyan-500/40 rounded px-1.5 py-1 text-[10px] text-cyan-200"
                                    >
                                      <option value="">
                                        {projectTracks.length > 0
                                          ? 'Select project audio track...'
                                          : 'No tracks yet — add one in Audio Studio'}
                                      </option>
                                      {projectTracks.map((trk) => (
                                        <option key={trk.id} value={trk.id}>
                                          {trk.name} ({trk.category})
                                        </option>
                                      ))}
                                    </select>
                                    {projectTracks.length === 0 && typeof onOpenAudioDock === 'function' && (
                                      <button
                                        type="button"
                                        onClick={onOpenAudioDock}
                                        className="px-2 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-[9px] font-bold cursor-pointer shrink-0"
                                      >
                                        + Audio
                                      </button>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <span className="text-[10px] text-neutral-400">Target Vol</span>
                                    <input
                                      type="range"
                                      min="0"
                                      max="125"
                                      value={volPct}
                                      onChange={(e) =>
                                        updateAction({ targetVolume: Number(e.target.value) / 100 })
                                      }
                                      className="flex-1 accent-cyan-400"
                                    />
                                    <span className="text-[10px] font-mono text-cyan-300 w-9 text-right">
                                      {volPct}%
                                    </span>
                                  </div>
                                </div>
                              );
                            })()}

                            {/* SetAudioEnergy */}
                            {action.type === 'SetAudioEnergy' && (() => {
                              const pct = Math.round((action.level ?? 1.0) * 100);
                              return (
                                <div className="pl-4 flex items-center gap-2">
                                  <span className="text-[10px] text-neutral-400 shrink-0">Energy</span>
                                  <input
                                    type="range"
                                    min="0"
                                    max="150"
                                    value={pct}
                                    onChange={(e) => updateAction({ level: Number(e.target.value) / 100 })}
                                    className="flex-1 accent-cyan-400"
                                  />
                                  <span className="text-[10px] font-mono text-cyan-300 w-10 text-right">
                                    {pct}%
                                  </span>
                                </div>
                              );
                            })()}

                            {/* MuteAudioBus */}
                            {action.type === 'MuteAudioBus' && (
                              <div className="pl-4 flex items-center gap-1.5">
                                <span className="text-[10px] text-neutral-400">Master Audio Bus:</span>
                                <select
                                  value={action.muted ? 'mute' : 'unmute'}
                                  onChange={(e) => updateAction({ muted: e.target.value === 'mute' })}
                                  className="bg-neutral-950 border border-neutral-700 rounded px-2 py-0.5 text-[10px] text-cyan-200"
                                >
                                  <option value="mute">Mute All Audio</option>
                                  <option value="unmute">Unmute All Audio</option>
                                </select>
                              </div>
                            )}

                            {/* Per-Action Timing / Start Delay Controls */}
                            {action.type !== 'Delay' && (() => {
                              const currentDelayMode = action.delayMode || 'immediate';
                              const currentDelayMs = Math.max(0, Number(action.delayMs) || 0);
                              const waitActionMissing =
                                currentDelayMode === 'afterAction' &&
                                Boolean(action.waitForActionId) &&
                                !earlierActions.some((ea) => ea.id === action.waitForActionId);
                              const matchedAnimValue =
                                currentDelayMode === 'afterAnimation' && action.waitForAnimationClip
                                  ? timelineClips.find(
                                      (tc) =>
                                        tc.clipName === action.waitForAnimationClip &&
                                        (!action.waitForAnimationTarget ||
                                          tc.targetKey === action.waitForAnimationTarget)
                                    )
                                  : null;

                              return (
                                <div className="pl-4 pt-1.5 mt-1 border-t border-neutral-800/80 space-y-1.5">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <label
                                      htmlFor={`${timingControlPrefix}-mode`}
                                      className="text-[9px] font-semibold text-neutral-400 flex items-center gap-1 shrink-0"
                                    >
                                      <span
                                        className="material-symbols-outlined text-[12px] text-amber-400/90"
                                        aria-hidden="true"
                                      >
                                        schedule
                                      </span>
                                      <span>Start:</span>
                                    </label>
                                    <select
                                      id={`${timingControlPrefix}-mode`}
                                      value={currentDelayMode}
                                      onChange={(e) => {
                                        const nextMode = e.target.value;
                                        if (nextMode === 'immediate') {
                                          updateAction({ delayMode: 'immediate', delayMs: 0 });
                                        } else if (nextMode === 'delay') {
                                          updateAction({
                                            delayMode: 'delay',
                                            delayMs: currentDelayMs > 0 ? currentDelayMs : 500
                                          });
                                        } else if (nextMode === 'afterAction') {
                                          const defaultWaitId =
                                            earlierActions.some((ea) => ea.id === action.waitForActionId)
                                              ? action.waitForActionId
                                              : earlierActions[earlierActions.length - 1]?.id || '';
                                          updateAction({
                                            delayMode: 'afterAction',
                                            waitForActionId: defaultWaitId
                                          });
                                        } else if (nextMode === 'afterAnimation') {
                                          const firstClip = timelineClips[0] || null;
                                          updateAction({
                                            delayMode: 'afterAnimation',
                                            waitForAnimationTarget:
                                              action.waitForAnimationTarget || firstClip?.targetKey || '',
                                            waitForAnimationClip:
                                              action.waitForAnimationClip || firstClip?.clipName || ''
                                          });
                                        }
                                      }}
                                      className="flex-1 min-w-[115px] bg-neutral-950 border border-neutral-700 rounded px-1.5 py-0.5 text-[10px] text-neutral-200 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-amber-400"
                                    >
                                      {ACTION_DELAY_MODES.map((m) => (
                                        <option
                                          key={m.id}
                                          value={m.id}
                                          disabled={m.id === 'afterAction' && earlierActions.length === 0}
                                        >
                                          {m.id === 'afterAction' && earlierActions.length === 0
                                            ? `${m.label} (needs earlier action)`
                                            : m.label}
                                        </option>
                                      ))}
                                    </select>

                                    {currentDelayMode === 'delay' && (
                                      <div className="flex items-center gap-1 shrink-0">
                                        <label htmlFor={`${timingControlPrefix}-ms`} className="sr-only">
                                          Delay in milliseconds
                                        </label>
                                        <input
                                          id={`${timingControlPrefix}-ms`}
                                          type="number"
                                          inputMode="numeric"
                                          min="0"
                                          step="50"
                                          value={currentDelayMs}
                                          onChange={(e) =>
                                            updateAction({
                                              delayMs: Math.max(0, Math.round(Number(e.target.value) || 0))
                                            })
                                          }
                                          className="w-16 bg-neutral-950 border border-amber-500/45 rounded px-1.5 py-0.5 text-[10px] font-mono text-amber-200 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-amber-400"
                                        />
                                        <span className="text-[9px] font-mono text-neutral-400">ms</span>
                                      </div>
                                    )}

                                    {delayBadge && (
                                      <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-200 shrink-0">
                                        {delayBadge}
                                      </span>
                                    )}
                                  </div>

                                  {currentDelayMode === 'afterAction' && (
                                    <div className="space-y-1">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <label
                                          htmlFor={`${timingControlPrefix}-wait-action`}
                                          className="text-[9px] text-neutral-400 shrink-0"
                                        >
                                          Wait for:
                                        </label>
                                        <select
                                          id={`${timingControlPrefix}-wait-action`}
                                          value={action.waitForActionId || ''}
                                          onChange={(e) => updateAction({ waitForActionId: e.target.value })}
                                          className={`flex-1 min-w-[120px] bg-neutral-950 border rounded px-1.5 py-0.5 text-[10px] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-amber-400 ${
                                            waitActionMissing
                                              ? 'border-amber-500/70 text-amber-200'
                                              : 'border-neutral-700 text-amber-100'
                                          }`}
                                        >
                                          {earlierActions.length === 0 ? (
                                            <option value="">No earlier actions in this rule</option>
                                          ) : (
                                            <>
                                              <option value="">Previous action (#{earlierActions.length})</option>
                                              {waitActionMissing && (
                                                <option value={action.waitForActionId}>
                                                  ⚠ Action moved/removed (runs immediately)
                                                </option>
                                              )}
                                              {earlierActions.map((ea, eaIdx) => (
                                                <option key={ea.id || eaIdx} value={ea.id}>
                                                  {describeActionForDelay(ea, eaIdx)}
                                                </option>
                                              ))}
                                            </>
                                          )}
                                        </select>
                                        <div className="flex items-center gap-1 shrink-0" title="Optional extra delay in ms after the action finishes">
                                          <label
                                            htmlFor={`${timingControlPrefix}-after-ms`}
                                            className="text-[9px] text-neutral-500"
                                          >
                                            +
                                          </label>
                                          <input
                                            id={`${timingControlPrefix}-after-ms`}
                                            type="number"
                                            inputMode="numeric"
                                            min="0"
                                            step="50"
                                            value={currentDelayMs}
                                            onChange={(e) =>
                                              updateAction({
                                                delayMs: Math.max(0, Math.round(Number(e.target.value) || 0))
                                              })
                                            }
                                            className="w-14 bg-neutral-950 border border-neutral-700 rounded px-1 py-0.5 text-[10px] font-mono text-amber-200 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-amber-400"
                                          />
                                          <span className="text-[9px] font-mono text-neutral-400">ms</span>
                                        </div>
                                      </div>
                                      {waitActionMissing && (
                                        <div className="text-[9px] text-amber-300/90">
                                          Referenced action is no longer above this step; choose another earlier action.
                                        </div>
                                      )}
                                    </div>
                                  )}

                                  {currentDelayMode === 'afterAnimation' && (
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <label
                                        htmlFor={`${timingControlPrefix}-wait-anim`}
                                        className="text-[9px] text-neutral-400 shrink-0"
                                      >
                                        Clip:
                                      </label>
                                      {timelineClips.length > 0 ? (
                                        <select
                                          id={`${timingControlPrefix}-wait-anim`}
                                          value={
                                            matchedAnimValue
                                              ? `${matchedAnimValue.targetKey}::${matchedAnimValue.clipName}`
                                              : ''
                                          }
                                          onChange={(e) => {
                                            const raw = e.target.value;
                                            if (!raw) {
                                              updateAction({
                                                waitForAnimationTarget: '',
                                                waitForAnimationClip: ''
                                              });
                                              return;
                                            }
                                            const sep = raw.indexOf('::');
                                            updateAction({
                                              waitForAnimationTarget: raw.slice(0, sep),
                                              waitForAnimationClip: raw.slice(sep + 2)
                                            });
                                          }}
                                          className="flex-1 min-w-[120px] bg-neutral-950 border border-fuchsia-500/45 rounded px-1.5 py-0.5 text-[10px] text-fuchsia-200 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-fuchsia-400"
                                        >
                                          <option value="">Any Animation Finishes</option>
                                          {timelineClips.map((tc) => (
                                            <option
                                              key={`wait::${tc.targetKey}::${tc.clipId}`}
                                              value={`${tc.targetKey}::${tc.clipName}`}
                                            >
                                              {tc.targetLabel} → {tc.clipName} ({tc.duration.toFixed(1)}s)
                                            </option>
                                          ))}
                                        </select>
                                      ) : (
                                        <input
                                          id={`${timingControlPrefix}-wait-anim`}
                                          type="text"
                                          value={action.waitForAnimationClip || ''}
                                          onChange={(e) =>
                                            updateAction({
                                              waitForAnimationTarget: '',
                                              waitForAnimationClip: e.target.value
                                            })
                                          }
                                          placeholder="Any clip (or exact clip name)"
                                          className="flex-1 min-w-[120px] bg-neutral-950 border border-neutral-700 rounded px-1.5 py-0.5 text-[10px] text-fuchsia-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-fuchsia-400"
                                        />
                                      )}
                                      <div className="flex items-center gap-1 shrink-0" title="Optional extra delay in ms after the animation finishes">
                                        <label
                                          htmlFor={`${timingControlPrefix}-anim-ms`}
                                          className="text-[9px] text-neutral-500"
                                        >
                                          +
                                        </label>
                                        <input
                                          id={`${timingControlPrefix}-anim-ms`}
                                          type="number"
                                          inputMode="numeric"
                                          min="0"
                                          step="50"
                                          value={currentDelayMs}
                                          onChange={(e) =>
                                            updateAction({
                                              delayMs: Math.max(0, Math.round(Number(e.target.value) || 0))
                                            })
                                          }
                                          className="w-14 bg-neutral-950 border border-neutral-700 rounded px-1 py-0.5 text-[10px] font-mono text-amber-200 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-amber-400"
                                        />
                                        <span className="text-[9px] font-mono text-neutral-400">ms</span>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })()}
                          </div>
                        );
                      })}

                      <button
                        type="button"
                        onClick={() => {
                          const defaultTarget =
                            rule.targetObjectUUID !== SCENE_TARGET_ID
                              ? rule.targetObjectUUID
                              : selectedTargetKey || sceneObjects[0]?.key || '';
                          onUpdateRule?.(rule.id, {
                            actions: [
                              ...(rule.actions || []),
                              createAction('TransitionState', { targetUUID: defaultTarget })
                            ]
                          });
                        }}
                        className="w-full py-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-dashed border-neutral-700 text-[10px] font-semibold text-emerald-300 flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-xs">add</span>
                        <span>+ Add Action</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}

            <button
              type="button"
              onClick={() => handleQuickAddRule('onClick')}
              className="w-full py-2 px-3 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/45 text-indigo-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <span className="material-symbols-outlined text-sm">add_circle</span>
              <span>{selectedIsGroup ? '+ Add Group Trigger' : '+ Add Trigger'}</span>
            </button>
          </div>
        )}
      </div>

      {/* =================================================================== */}
      {/* SECTION 3: SCENE VARIABLES DRAWER                                   */}
      {/* =================================================================== */}
      <div className="rounded-xl bg-neutral-900/75 border border-neutral-800 overflow-hidden">
        <button
          type="button"
          onClick={() => setVariablesOpen((prev) => !prev)}
          className="w-full px-3 py-2.5 flex items-center justify-between bg-neutral-900/90 hover:bg-neutral-800/70 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-base text-cyan-400">data_object</span>
            <span className="text-xs font-bold text-white">Scene Variables</span>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-neutral-800 text-cyan-300">
              {graph?.variables?.length || 0}
            </span>
          </div>
          <span className="material-symbols-outlined text-sm text-neutral-400">
            {variablesOpen ? 'expand_less' : 'expand_more'}
          </span>
        </button>

        {variablesOpen && (
          <div className="p-3 border-t border-neutral-800/80 space-y-2.5">
            {(graph?.variables || []).length > 0 && (
              <div className="space-y-1.5">
                {graph.variables.map((v) => (
                  <div
                    key={v.id}
                    className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-neutral-950/80 border border-neutral-800"
                  >
                    <span className="text-[11px] font-mono font-semibold text-cyan-200 flex-1 min-w-0 truncate">
                      {v.name}
                    </span>
                    <span className="text-[9px] uppercase font-mono px-1 py-0.5 rounded bg-neutral-800 text-neutral-400">
                      {v.type}
                    </span>
                    {v.type === 'boolean' ? (
                      <button
                        type="button"
                        onClick={() => onUpdateVariable?.(v.id, { defaultValue: !v.defaultValue })}
                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold cursor-pointer ${
                          v.defaultValue
                            ? 'bg-emerald-600/30 text-emerald-300 border border-emerald-500/40'
                            : 'bg-neutral-800 text-neutral-400 border border-neutral-700'
                        }`}
                      >
                        {String(v.defaultValue)}
                      </button>
                    ) : (
                      <input
                        type={v.type === 'number' ? 'number' : 'text'}
                        value={v.defaultValue ?? ''}
                        onChange={(e) =>
                          onUpdateVariable?.(v.id, {
                            defaultValue: v.type === 'number' ? Number(e.target.value) : e.target.value
                          })
                        }
                        className="w-16 bg-black border border-neutral-700 rounded px-1.5 py-0.5 text-[10px] font-mono text-white"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteVariable?.(v.id)}
                      className="p-0.5 text-neutral-500 hover:text-rose-400 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-xs">delete</span>
                    </button>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleAddVariableSubmit} className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newVarName}
                  onChange={(e) => setNewVarName(e.target.value)}
                  placeholder="Variable name (e.g. isOpen)"
                  className="flex-1 min-w-0 bg-neutral-950 border border-neutral-700 rounded-lg px-2 py-1 text-[11px] font-mono text-white focus:outline-none focus:border-cyan-400"
                />
                <select
                  value={newVarType}
                  onChange={(e) => {
                    const nextType = e.target.value;
                    setNewVarType(nextType);
                    setNewVarDefault(nextType === 'boolean' ? 'false' : nextType === 'number' ? '0' : '');
                  }}
                  className="bg-neutral-950 border border-neutral-700 rounded-lg px-1.5 py-1 text-[10px] text-neutral-200"
                >
                  {VARIABLE_TYPES.map((vt) => (
                    <option key={vt.id} value={vt.id}>
                      {vt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-1.5">
                {newVarType === 'boolean' ? (
                  <select
                    value={newVarDefault}
                    onChange={(e) => setNewVarDefault(e.target.value)}
                    className="flex-1 bg-neutral-950 border border-neutral-700 rounded-lg px-2 py-1 text-[11px] font-mono text-white"
                  >
                    <option value="false">Default: false</option>
                    <option value="true">Default: true</option>
                  </select>
                ) : (
                  <input
                    type={newVarType === 'number' ? 'number' : 'text'}
                    value={newVarDefault}
                    onChange={(e) => setNewVarDefault(e.target.value)}
                    placeholder="Initial value"
                    className="flex-1 bg-neutral-950 border border-neutral-700 rounded-lg px-2 py-1 text-[11px] font-mono text-white"
                  />
                )}
                <button
                  type="submit"
                  disabled={!newVarName.trim()}
                  className="px-3 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-white text-[11px] font-bold cursor-pointer"
                >
                  + Add
                </button>
              </div>
            </form>
          </div>
        )}
      </div>

      {/* =================================================================== */}
      {/* SECTION 4: CAMERA BOOKMARKS (FOR FOCUS CAMERA ACTIONS)              */}
      {/* =================================================================== */}
      <div className="rounded-xl bg-neutral-900/75 border border-neutral-800 overflow-hidden">
        <button
          type="button"
          onClick={() => setBookmarksOpen((prev) => !prev)}
          className="w-full px-3 py-2.5 flex items-center justify-between bg-neutral-900/90 hover:bg-neutral-800/70 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-base text-sky-400">videocam</span>
            <span className="text-xs font-bold text-white">Camera Bookmarks</span>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-neutral-800 text-sky-300">
              {graph?.cameraBookmarks?.length || 0}
            </span>
          </div>
          <span className="material-symbols-outlined text-sm text-neutral-400">
            {bookmarksOpen ? 'expand_less' : 'expand_more'}
          </span>
        </button>

        {bookmarksOpen && (
          <div className="p-3 border-t border-neutral-800/80 space-y-2">
            {(graph?.cameraBookmarks || []).map((bm) => (
              <div
                key={bm.id}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-neutral-950/80 border border-neutral-800"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-white truncate">{bm.name}</div>
                  <div className="text-[9px] font-mono text-neutral-500">
                    Pos ({bm.position.map((n) => n.toFixed(1)).join(', ')})
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteCameraBookmark?.(bm.id)}
                  className="p-1 text-neutral-500 hover:text-rose-400 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-xs">delete</span>
                </button>
              </div>
            ))}

            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={newBookmarkName}
                onChange={(e) => setNewBookmarkName(e.target.value)}
                placeholder="View name (e.g. Close-Up)"
                className="flex-1 min-w-0 bg-neutral-950 border border-neutral-700 rounded-lg px-2 py-1 text-[11px] text-white"
              />
              <button
                type="button"
                onClick={() => {
                  onCaptureCameraBookmark?.(newBookmarkName.trim() || `View ${(graph?.cameraBookmarks?.length || 0) + 1}`);
                  setNewBookmarkName('');
                }}
                className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
              >
                <span className="material-symbols-outlined text-xs">add_a_photo</span>
                <span>Save View</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Quick Info Footer */}
      <div className="text-[10px] text-neutral-500 flex items-center justify-between px-1">
        <span className="truncate">Active: <strong className="text-neutral-300">{getObjectName(selectedTargetKey)}</strong></span>
        <span className="shrink-0 ml-2">Play: <kbd className="px-1 py-0.5 rounded bg-neutral-800 text-neutral-300 font-mono">⌘/Ctrl+P</kbd></span>
      </div>
    </div>
  );
}
