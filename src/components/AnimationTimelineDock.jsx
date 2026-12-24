/* eslint-disable react/prop-types */
import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  ANIMATION_LOOP_MODES,
  INTERPOLATION_MODES,
  QUICK_MOTION_PRESETS,
  TARGET_TYPE_META,
  getAnimatablePropertiesForTarget,
  formatTimecode
} from '../utils/AnimationManager';

const TIMELINE_PAD_LEFT = 14;

const CATEGORY_ORDER = [
  'Armatures & Rigs',
  'Scene Groups',
  'Shapes & Geometries',
  '3D Typography',
  '3D Models & Parts',
  'Lights',
  'Effects & Layers',
  'Scene Objects'
];

export default function AnimationTimelineDock({
  manager,
  snapshot,
  selectedTargetKey = null,
  onSelectTargetKey,
  onBeforeMutate,
  isOpen = false,
  onToggleOpen,
  interactionRules = [],
  interactionSceneObjects = [],
  onConnectClipTrigger,
  onOpenInteractPanel,
  audioConfig = null,
  audioControllerRef = null,
  isAudioDockOpen = false,
  onToggleAudioDock = null
}) {
  const [dockHeight, setDockHeight] = useState(235);
  const [syncAudioWithTimeline, setSyncAudioWithTimeline] = useState(true);
  const [showBeatGrid, setShowBeatGrid] = useState(true);
  const [zoomPxPerSec, setZoomPxPerSec] = useState(140);
  const [expandedTargets, setExpandedTargets] = useState({});
  const [selectedKey, setSelectedKey] = useState(null); // { targetKey, clipId, trackName, keyIndex, time }
  const [addTrackMenuTarget, setAddTrackMenuTarget] = useState(null);
  const [presetMenuTarget, setPresetMenuTarget] = useState(null);
  const [isObjectPickerOpen, setIsObjectPickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [showSubMeshesInPicker, setShowSubMeshesInPicker] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [triggerPopoverOpen, setTriggerPopoverOpen] = useState(false);
  const [quickTriggerType, setQuickTriggerType] = useState('onClick');
  const [quickTriggerSource, setQuickTriggerSource] = useState('__self__');
  const [quickTriggerPlayback, setQuickTriggerPlayback] = useState('once'); // 'once' | 'repeat' | 'toggle'
  const [quickTriggerKey, setQuickTriggerKey] = useState('Space');

  const rulerRef = useRef(null);
  const scrollAreaRef = useRef(null);
  const outlinerScrollRef = useRef(null);
  const playheadCapRef = useRef(null);
  const playheadNeedleRef = useRef(null);
  const playheadTimeLabelRef = useRef(null);
  const targetRowRefs = useRef({});
  const isScrubbingRef = useRef(false);
  const dragKeyRef = useRef(null);
  const resizeStartRef = useRef(null);

  const getActiveManager = useCallback(() => {
    if (manager) return manager;
    if (typeof document !== 'undefined') {
      const animEl = document.getElementById('ar-animation-system-anchor');
      const domMgr = animEl?.components?.['ar-animation-system']?.manager;
      if (domMgr) return domMgr;
    }
    if (typeof window !== 'undefined') {
      return window.__starwearAnimationManagers?.artest || window.__starwearAnimationManager || null;
    }
    return null;
  }, [manager]);

  const syncSceneTargetsNow = useCallback(() => {
    if (typeof document !== 'undefined') {
      const animEl = document.getElementById('ar-animation-system-anchor');
      animEl?.components?.['ar-animation-system']?.syncSceneTargets?.();
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('starwear-scene-objects-updated'));
    }
  }, []);

  const duration = Math.max(0.5, Number(snapshot?.duration ?? 5.0));
  const currentTime = Number(snapshot?.currentTime ?? 0);
  const fps = Number(snapshot?.fps ?? 30);
  const isPlaying = Boolean(snapshot?.isPlaying);
  const loopMode = snapshot?.loopMode || 'repeat';
  const playbackSpeed = Number(snapshot?.playbackSpeed ?? 1.0);
  const autoKeyEnabled = Boolean(snapshot?.autoKeyEnabled);
  const targets = useMemo(() => snapshot?.targets || [], [snapshot]);

  const audioTracks = useMemo(
    () => (Array.isArray(audioConfig?.tracks) ? audioConfig.tracks : []),
    [audioConfig?.tracks]
  );
  const hasAudioScore = Boolean(audioConfig?.enabled && (audioTracks.length > 0 || audioConfig?.bouncedStems?.masterMixUrl));
  const audioBpm = Math.max(50, Math.min(200, Number(audioConfig?.bpm) || 124));

  const beatGridLines = useMemo(() => {
    if (!showBeatGrid || !hasAudioScore) return [];
    const beatSec = 60 / audioBpm;
    const lines = [];
    for (let idx = 0; idx * beatSec <= duration + 0.001; idx++) {
      const t = idx * beatSec;
      lines.push({
        time: t,
        x: TIMELINE_PAD_LEFT + t * zoomPxPerSec,
        isBar: idx % 4 === 0,
        barNum: Math.floor(idx / 4) + 1
      });
    }
    return lines;
  }, [showBeatGrid, hasAudioScore, audioBpm, duration, zoomPxPerSec]);

  const audioLaneHits = useMemo(() => {
    if (!hasAudioScore || audioTracks.length === 0) return [];
    const sixteenthSec = 60 / audioBpm / 4;
    const totalSteps = Math.max(16, Number(audioConfig?.totalSteps) || 16);
    const loopDur = totalSteps * sixteenthSec;
    const hits = [];
    const seen = new Set();

    audioTracks.forEach((trk) => {
      if (!trk || trk.muted || trk.binding?.mode === 'one_shot_trigger') return;
      const trkLen = Math.max(4, Number(trk.stepLength) || totalSteps);
      (trk.steps || []).forEach((st) => {
        for (let rep = 0; rep * loopDur <= duration; rep++) {
          const t = rep * loopDur + st.index * sixteenthSec;
          if (t > duration + 0.001) break;
          if (st.index >= trkLen) continue;
          const bucket = `${Math.round(t * 100)}_${trk.category}`;
          if (seen.has(bucket)) continue;
          seen.add(bucket);
          hits.push({
            id: `${trk.id}_${rep}_${st.index}`,
            time: t,
            x: TIMELINE_PAD_LEFT + t * zoomPxPerSec,
            category: trk.category,
            trackName: trk.name,
            trackId: trk.id,
            velocity: st.velocity ?? 0.85
          });
        }
      });
    });

    return hits.slice(0, 180);
  }, [hasAudioScore, audioTracks, audioBpm, audioConfig?.totalSteps, duration, zoomPxPerSec]);

  const handleTimelinePlayToggle = useCallback(() => {
    const mgr = getActiveManager();
    if (!mgr) return;
    const willPlay = !isPlaying;
    mgr.togglePlay();
    if (syncAudioWithTimeline && hasAudioScore && audioControllerRef?.current) {
      if (willPlay) {
        audioControllerRef.current.play();
      } else {
        audioControllerRef.current.pause();
      }
    }
  }, [getActiveManager, isPlaying, syncAudioWithTimeline, hasAudioScore, audioControllerRef]);

  const handleTimelineStop = useCallback(() => {
    getActiveManager()?.stop();
    if (syncAudioWithTimeline && audioControllerRef?.current) {
      audioControllerRef.current.stop();
    }
  }, [getActiveManager, syncAudioWithTimeline, audioControllerRef]);

  const selectedSceneTarget = useMemo(
    () => (selectedTargetKey ? targets.find((t) => t.targetKey === selectedTargetKey) || null : null),
    [targets, selectedTargetKey]
  );

  // Selected object's active clip & keyframe summary for instant inspection whenever clicked in scene
  const selectedTargetInfo = useMemo(() => {
    if (!selectedSceneTarget) return null;
    const activeClip =
      selectedSceneTarget.clips.find((c) => c.id === selectedSceneTarget.activeClipId) ||
      selectedSceneTarget.clips[0] ||
      null;
    const tracks = activeClip?.tracks || [];
    const keyTimes = [];
    const seen = new Set();
    let totalKeys = 0;
    tracks.forEach((tr) => {
      totalKeys += tr.times.length;
      tr.times.forEach((t) => {
        const rounded = t.toFixed(2);
        if (!seen.has(rounded)) {
          seen.add(rounded);
          keyTimes.push(t);
        }
      });
    });
    keyTimes.sort((a, b) => a - b);
    const meta = TARGET_TYPE_META[selectedSceneTarget.type] || TARGET_TYPE_META.object;
    return {
      target: selectedSceneTarget,
      meta,
      activeClip,
      tracks,
      totalKeys,
      keyTimes
    };
  }, [selectedSceneTarget]);

  // Always show:
  // 1) All objects explicitly pinned to the timeline or having clips
  // 2) The currently clicked/selected object in the 3D scene (so its animation key info always appears immediately!)
  const visibleTargets = useMemo(() => {
    const list = [];
    const seen = new Set();

    // Put currently selected scene object first if it isn't pinned yet so clicking any object immediately shows it
    if (selectedSceneTarget && !selectedSceneTarget.inTimeline) {
      list.push(selectedSceneTarget);
      seen.add(selectedSceneTarget.targetKey);
    }

    targets.forEach((t) => {
      if (!seen.has(t.targetKey) && t.inTimeline) {
        list.push(t);
        seen.add(t.targetKey);
      }
    });

    return list;
  }, [targets, selectedSceneTarget]);

  // Group all existing scene targets for the "+ Add Scene Object" picker
  const groupedSceneTargets = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    const groups = new Map();
    let subMeshCount = 0;

    targets.forEach((t) => {
      if (t.type === 'mesh') {
        subMeshCount++;
        if (!showSubMeshesInPicker && !q && t.targetKey !== selectedTargetKey && !t.inTimeline) {
          return;
        }
      }
      const meta = TARGET_TYPE_META[t.type] || TARGET_TYPE_META.object;
      if (q) {
        const hay = `${t.name} ${meta.label} ${meta.category}`.toLowerCase();
        if (!hay.includes(q)) return;
      }
      const cat = t.type === 'mesh' ? 'Model Sub-Parts' : meta.category;
      if (!groups.has(cat)) groups.set(cat, []);
      groups.get(cat).push({ ...t, meta });
    });

    const ordered = [];
    [...CATEGORY_ORDER, 'Model Sub-Parts'].forEach((cat) => {
      const items = groups.get(cat);
      if (items && items.length > 0) {
        ordered.push({ category: cat, items });
      }
    });
    return { ordered, subMeshCount };
  }, [targets, pickerSearch, showSubMeshesInPicker, selectedTargetKey]);

  const addableTopLevelKeys = useMemo(
    () => targets.filter((t) => t.type !== 'mesh' && !t.inTimeline).map((t) => t.targetKey),
    [targets]
  );

  const handleAddTargetToTimeline = useCallback((targetKey, openDock = false) => {
    if (!targetKey) return;
    syncSceneTargetsNow();
    const mgr = getActiveManager();
    if (!mgr) return;
    if (typeof onBeforeMutate === 'function') onBeforeMutate();
    mgr.addToTimeline(targetKey);
    setExpandedTargets((prev) => ({ ...prev, [targetKey]: true }));
    onSelectTargetKey?.(targetKey);
    if (openDock && !isOpen) {
      onToggleOpen?.(true);
    }
  }, [syncSceneTargetsNow, getActiveManager, onBeforeMutate, onSelectTargetKey, isOpen, onToggleOpen]);

  // Auto-expand & scroll selected scene target into view when clicked in the 3D scene
  useEffect(() => {
    if (!selectedTargetKey) return;
    setExpandedTargets((prev) => ({ ...prev, [selectedTargetKey]: true }));
    if (isOpen) {
      const rowEl = targetRowRefs.current[selectedTargetKey];
      if (rowEl && typeof rowEl.scrollIntoView === 'function') {
        try {
          rowEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        } catch {
          // ignore
        }
      }
    }
  }, [selectedTargetKey, isOpen]);

  // Close floating picker on Escape
  useEffect(() => {
    if (!isObjectPickerOpen) return;
    const onEsc = (e) => {
      if (e.key === 'Escape') setIsObjectPickerOpen(false);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [isObjectPickerOpen]);

  // Delete selected keyframe on Delete / Backspace key
  useEffect(() => {
    if (!isOpen || !selectedKey) return;
    const onKeyDown = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        const mgr = getActiveManager();
        if (!mgr) return;
        e.preventDefault();
        if (typeof onBeforeMutate === 'function') onBeforeMutate();
        mgr.deleteKeyframe(
          selectedKey.targetKey,
          selectedKey.clipId,
          selectedKey.trackName,
          selectedKey.keyIndex
        );
        setSelectedKey(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, selectedKey, getActiveManager, onBeforeMutate]);

  // Exact pixel-to-time mapping using the scroll container's stable viewport edge (never double-counting scrollLeft)
  const calcTimeFromClientX = useCallback((clientX) => {
    const container = scrollAreaRef.current;
    let xInTrack = 0;
    if (container) {
      const rect = container.getBoundingClientRect();
      xInTrack = clientX - rect.left + container.scrollLeft - TIMELINE_PAD_LEFT;
    } else if (rulerRef.current) {
      const rect = rulerRef.current.getBoundingClientRect();
      xInTrack = clientX - rect.left - TIMELINE_PAD_LEFT;
    } else {
      return 0;
    }
    const rawT = Math.max(0, Math.min(duration, xInTrack / zoomPxPerSec));
    const frame = Math.round(rawT * fps);
    return Math.max(0, Math.min(duration, frame / fps));
  }, [duration, fps, zoomPxPerSec]);

  const applyPlayheadDOM = useCallback((timeSec) => {
    const safeT = Math.max(0, Math.min(duration, Number(timeSec) || 0));
    const x = TIMELINE_PAD_LEFT + safeT * zoomPxPerSec;
    if (playheadCapRef.current) {
      playheadCapRef.current.style.left = `${x}px`;
    }
    if (playheadNeedleRef.current) {
      playheadNeedleRef.current.style.left = `${x}px`;
    }
    if (playheadTimeLabelRef.current) {
      playheadTimeLabelRef.current.textContent = `${safeT.toFixed(2)}s`;
    }
  }, [duration, zoomPxPerSec]);

  // Global pointer/mouse move & up for scrubbing, keyframe dragging, and dock resizing
  useEffect(() => {
    const onMove = (e) => {
      const clientX = e.clientX;
      const clientY = e.clientY;

      if (resizeStartRef.current) {
        const dy = resizeStartRef.current.startY - clientY;
        setDockHeight(Math.max(170, Math.min(460, resizeStartRef.current.startH + dy)));
        return;
      }
      if (isScrubbingRef.current) {
        const mgr = getActiveManager();
        if (mgr) {
          const nextT = calcTimeFromClientX(clientX);
          applyPlayheadDOM(nextT);
          mgr.seek(nextT);
        }
        return;
      }
      if (dragKeyRef.current) {
        const mgr = getActiveManager();
        if (!mgr) return;
        const dk = dragKeyRef.current;
        const newT = calcTimeFromClientX(clientX);
        if (Math.abs(newT - dk.lastTime) >= 1 / Math.max(fps, 30)) {
          if (!dk.mutated && typeof onBeforeMutate === 'function') {
            onBeforeMutate();
            dk.mutated = true;
          }
          const res = mgr.moveKeyframe(dk.targetKey, dk.clipId, dk.trackName, dk.keyIndex, newT);
          const nextIdx = typeof res?.newKeyIndex === 'number' ? res.newKeyIndex : dk.keyIndex;
          dk.keyIndex = nextIdx;
          dk.lastTime = newT;
          setSelectedKey({
            targetKey: dk.targetKey,
            clipId: dk.clipId,
            trackName: dk.trackName,
            keyIndex: nextIdx,
            time: newT
          });
        }
      }
    };

    const onUp = () => {
      if (isScrubbingRef.current) {
        isScrubbingRef.current = false;
        setIsScrubbing(false);
      }
      dragKeyRef.current = null;
      resizeStartRef.current = null;
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [getActiveManager, calcTimeFromClientX, applyPlayheadDOM, fps, onBeforeMutate]);

  const timelineWidthPx = Math.max(620, Math.ceil(TIMELINE_PAD_LEFT * 2 + (duration + 0.5) * zoomPxPerSec));
  const playheadX = TIMELINE_PAD_LEFT + currentTime * zoomPxPerSec;

  // Smooth 60fps red playhead DOM sync during playback + auto-scroll to keep the red scrubber in view
  useEffect(() => {
    if (!isOpen) return undefined;
    let rafId = null;

    const syncPlayheadDOM = () => {
      const mgr = getActiveManager();
      const liveTime = mgr ? Number(mgr.currentTime || 0) : currentTime;
      const x = TIMELINE_PAD_LEFT + liveTime * zoomPxPerSec;
      if (playheadCapRef.current) {
        playheadCapRef.current.style.left = `${x}px`;
      }
      if (playheadNeedleRef.current) {
        playheadNeedleRef.current.style.left = `${x}px`;
      }
      if (playheadTimeLabelRef.current) {
        playheadTimeLabelRef.current.textContent = `${liveTime.toFixed(2)}s`;
      }

      // Gently auto-scroll horizontal timeline viewport if playhead exits visible area during playback
      if (mgr?.isPlaying && scrollAreaRef.current && !isScrubbingRef.current) {
        const sc = scrollAreaRef.current;
        const viewLeft = sc.scrollLeft;
        const viewRight = viewLeft + sc.clientWidth;
        if (x > viewRight - 36) {
          sc.scrollLeft = Math.max(0, x - sc.clientWidth * 0.25);
        } else if (x < viewLeft + 16) {
          sc.scrollLeft = Math.max(0, x - 36);
        }
      }

      if (mgr?.isPlaying) {
        rafId = requestAnimationFrame(syncPlayheadDOM);
      }
    };

    syncPlayheadDOM();
    if (isPlaying) {
      rafId = requestAnimationFrame(syncPlayheadDOM);
    }
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isOpen, isPlaying, currentTime, zoomPxPerSec, getActiveManager]);

  // Build tick marks for the time ruler
  const rulerTicks = useMemo(() => {
    const majorStep = zoomPxPerSec >= 180 ? 0.5 : zoomPxPerSec >= 80 ? 1.0 : 2.0;
    const minorDivs = 4;
    const ticks = [];
    const totalSteps = Math.ceil((duration + 0.01) / (majorStep / minorDivs));
    for (let i = 0; i <= totalSteps; i++) {
      const t = i * (majorStep / minorDivs);
      if (t > duration + 0.01) break;
      ticks.push({
        time: t,
        x: TIMELINE_PAD_LEFT + t * zoomPxPerSec,
        isMajor: i % minorDivs === 0
      });
    }
    return ticks;
  }, [duration, zoomPxPerSec]);

  const handleRulerPointerDown = useCallback((e) => {
    if (e.button !== undefined && e.button !== 0) return;
    const mgr = getActiveManager();
    if (!mgr) return;
    e.preventDefault();
    e.stopPropagation();
    if (mgr.isPlaying) {
      mgr.pause();
    }
    isScrubbingRef.current = true;
    setIsScrubbing(true);
    const nextT = calcTimeFromClientX(e.clientX);
    applyPlayheadDOM(nextT);
    mgr.seek(nextT);
  }, [getActiveManager, calcTimeFromClientX, applyPlayheadDOM]);

  const cycleLoopMode = () => {
    const mgr = getActiveManager();
    if (!mgr) return;
    if (typeof onBeforeMutate === 'function') onBeforeMutate();
    const idx = ANIMATION_LOOP_MODES.findIndex((m) => m.id === loopMode);
    const next = ANIMATION_LOOP_MODES[(idx + 1) % ANIMATION_LOOP_MODES.length];
    mgr.setLoopMode(next.id);
  };

  const handleQuickKeySelected = () => {
    syncSceneTargetsNow();
    const mgr = getActiveManager();
    if (!mgr) return;
    const key = selectedTargetKey || visibleTargets[0]?.targetKey;
    if (!key) return;
    if (typeof onBeforeMutate === 'function') onBeforeMutate();
    mgr.addToTimeline(key);
    mgr.insertTransformKeyframes(key);
    setExpandedTargets((prev) => ({ ...prev, [key]: true }));
  };

  // =========================================================================
  // COLLAPSED COMPACT BAR (Minimized at bottom of viewport)
  // =========================================================================
  if (!isOpen) {
    if (isAudioDockOpen) return null;
    return (
      <div className="pointer-events-auto absolute bottom-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-3 py-1.5 rounded-xl bg-neutral-950/92 border border-indigo-500/40 shadow-2xl backdrop-blur-md text-xs text-neutral-200 max-w-[95vw]">
        <button
          type="button"
          onClick={() => onToggleOpen(true)}
          className="flex items-center gap-1.5 font-bold text-indigo-300 hover:text-white transition-colors cursor-pointer"
          title="Open Animation Timeline / Dope Sheet"
        >
          <span className="material-symbols-outlined text-base">movie_edit</span>
          <span>Timeline</span>
          {snapshot?.totalClips > 0 && (
            <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-indigo-500/25 text-indigo-200 border border-indigo-400/40">
              {snapshot.totalClips}
            </span>
          )}
        </button>

        {typeof onToggleAudioDock === 'function' && (
          <>
            <div className="w-px h-4 bg-neutral-800" />
            <button
              type="button"
              onClick={() => onToggleAudioDock(true)}
              className="flex items-center gap-1.5 font-bold text-cyan-300 hover:text-white transition-colors cursor-pointer"
              title="Open Studio 44 Audio Pane"
            >
              <span className="material-symbols-outlined text-base">graphic_eq</span>
              <span>Audio</span>
              {audioTracks.length > 0 && (
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-cyan-500/25 text-cyan-200 border border-cyan-400/40">
                  {audioTracks.length}
                </span>
              )}
            </button>
          </>
        )}

        <div className="w-px h-4 bg-neutral-800" />

        <button
          type="button"
          onClick={handleTimelinePlayToggle}
          className={`w-7 h-7 rounded-lg flex items-center justify-center transition-all cursor-pointer ${
            isPlaying
              ? 'bg-amber-500 text-black shadow-sm'
              : 'bg-indigo-600 hover:bg-indigo-500 text-white'
          }`}
          title={isPlaying ? 'Pause Animation' : 'Play Animation'}
        >
          <span className="material-symbols-outlined text-base">
            {isPlaying ? 'pause' : 'play_arrow'}
          </span>
        </button>

        <button
          type="button"
          onClick={handleTimelineStop}
          className="w-7 h-7 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 flex items-center justify-center cursor-pointer"
          title="Stop & Reset to 0.00s"
        >
          <span className="material-symbols-outlined text-base">skip_previous</span>
        </button>

        <span className="font-mono text-[11px] text-sky-300 px-1.5 tabular-nums">
          {formatTimecode(currentTime, fps)}
        </span>

        {selectedTargetInfo && (
          <button
            type="button"
            onClick={() => onToggleOpen(true)}
            className="hidden md:flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-neutral-900 border border-neutral-800 hover:border-indigo-500/50 text-[11px] max-w-[220px] cursor-pointer"
            title="Click to inspect this object's animation keyframes in the timeline"
          >
            <span
              className="material-symbols-outlined text-xs shrink-0"
              style={{ color: selectedTargetInfo.meta.color }}
            >
              {selectedTargetInfo.meta.icon}
            </span>
            <span className="truncate font-semibold text-neutral-100">{selectedTargetInfo.target.name}</span>
            <span className={`text-[10px] font-mono px-1 rounded shrink-0 ${
              selectedTargetInfo.totalKeys > 0
                ? 'bg-amber-500/20 text-amber-300'
                : 'bg-neutral-800 text-neutral-400'
            }`}>
              {selectedTargetInfo.totalKeys > 0 ? `${selectedTargetInfo.totalKeys} keys` : '0 keys'}
            </span>
          </button>
        )}

        {selectedSceneTarget && !selectedSceneTarget.inTimeline && (
          <button
            type="button"
            onClick={() => handleAddTargetToTimeline(selectedSceneTarget.targetKey, true)}
            className="px-2 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/50 text-emerald-200 font-semibold text-[11px] flex items-center gap-1 cursor-pointer max-w-[165px]"
            title={`Pin "${selectedSceneTarget.name}" from the scene onto the animation timeline`}
          >
            <span className="material-symbols-outlined text-sm shrink-0">add_circle</span>
            <span className="truncate">Add {selectedSceneTarget.name}</span>
          </button>
        )}

        {selectedTargetKey && (
          <button
            type="button"
            onClick={handleQuickKeySelected}
            className="px-2 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 text-amber-200 font-semibold text-[11px] flex items-center gap-1 cursor-pointer"
            title="Insert Position, Rotation & Scale keyframe at current playhead"
          >
            <span className="text-amber-300">◆</span>
            <span className="hidden sm:inline">Key</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onToggleOpen(true)}
          className="p-1 rounded-lg hover:bg-neutral-800 text-neutral-400 hover:text-white cursor-pointer"
          title="Expand Timeline Dock"
        >
          <span className="material-symbols-outlined text-base">expand_less</span>
        </button>
      </div>
    );
  }

  // =========================================================================
  // EXPANDED RESIZABLE TIMELINE / DOPE SHEET DOCK
  // =========================================================================
  const activeLoopObj = ANIMATION_LOOP_MODES.find((m) => m.id === loopMode) || ANIMATION_LOOP_MODES[0];

  return (
    <div
      style={{ height: `${dockHeight}px` }}
      className="pointer-events-auto absolute bottom-0 left-0 right-0 z-30 bg-neutral-950/96 border-t border-indigo-500/40 backdrop-blur-md flex flex-col shadow-2xl select-none text-neutral-200"
    >
      {/* Floating Scene Objects Picker Popover (renders ABOVE the dock so it is never clipped) */}
      {isObjectPickerOpen && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setIsObjectPickerOpen(false)}
          />
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-[calc(100%+8px)] left-3 z-50 w-80 sm:w-96 max-h-[58vh] rounded-xl bg-neutral-950/98 border border-indigo-500/50 shadow-2xl flex flex-col overflow-hidden backdrop-blur-md"
          >
            <div className="p-2.5 border-b border-neutral-800 space-y-2 bg-neutral-900/95 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-300 flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-sm">playlist_add</span>
                  <span>Add Scene Objects ({targets.length})</span>
                </span>
                <div className="flex items-center gap-1.5">
                  {addableTopLevelKeys.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        syncSceneTargetsNow();
                        const mgr = getActiveManager();
                        if (typeof onBeforeMutate === 'function') onBeforeMutate();
                        mgr?.addTargetsToTimeline(addableTopLevelKeys);
                        setIsObjectPickerOpen(false);
                      }}
                      className="px-2 py-0.5 rounded bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/40 text-emerald-200 text-[10px] font-bold cursor-pointer"
                      title="Add all top-level shapes, texts, models, lights, and layers to the timeline"
                    >
                      + Add All ({addableTopLevelKeys.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsObjectPickerOpen(false)}
                    className="px-2 py-0.5 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white text-[10px] font-semibold cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>

              <div className="relative">
                <span className="material-symbols-outlined text-sm text-neutral-500 absolute left-2.5 top-1/2 -translate-y-1/2">search</span>
                <input
                  type="text"
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="Search groups, shapes, 3D text, lights, models..."
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-neutral-950 border border-neutral-700 text-xs text-neutral-100 placeholder:text-neutral-500 focus:outline-none focus:border-indigo-400"
                />
              </div>

              {selectedSceneTarget && !selectedSceneTarget.inTimeline && (
                <button
                  type="button"
                  onClick={() => handleAddTargetToTimeline(selectedSceneTarget.targetKey)}
                  className="w-full py-1.5 px-2.5 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-400/50 text-emerald-200 text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-sm">my_location</span>
                  <span className="truncate">Pin Currently Selected: {selectedSceneTarget.name}</span>
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-2.5">
              {groupedSceneTargets.ordered.length === 0 ? (
                <div className="p-4 text-center text-xs text-neutral-500">
                  {targets.length === 0
                    ? 'No objects in scene yet. Create a shape, 3D text, light, or model first.'
                    : 'No matching scene elements found.'}
                </div>
              ) : (
                groupedSceneTargets.ordered.map(({ category, items }) => (
                  <div key={category} className="space-y-1">
                    <div className="px-1.5 text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                      {category} ({items.length})
                    </div>
                    {items.map((item) => {
                      const onTimeline = Boolean(item.inTimeline);
                      const isSel = item.targetKey === selectedTargetKey;
                      return (
                        <button
                          key={item.targetKey}
                          type="button"
                          onClick={() => {
                            if (onTimeline) {
                              onSelectTargetKey?.(item.targetKey);
                              setExpandedTargets((prev) => ({ ...prev, [item.targetKey]: true }));
                              setIsObjectPickerOpen(false);
                            } else {
                              handleAddTargetToTimeline(item.targetKey);
                            }
                          }}
                          className={`w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 transition-colors cursor-pointer border ${
                            isSel
                              ? 'bg-indigo-950/70 border-indigo-500/60 text-white'
                              : 'bg-neutral-900/60 hover:bg-neutral-800/90 border-neutral-800/80 text-neutral-200'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="material-symbols-outlined text-base shrink-0"
                              style={{ color: item.meta.color }}
                            >
                              {item.meta.icon}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold truncate flex items-center gap-1.5">
                                <span className="truncate">{item.name}</span>
                                {isSel && (
                                  <span className="text-[9px] px-1.5 py-0.2 rounded bg-sky-500/25 text-sky-300 border border-sky-400/40 shrink-0">
                                    Selected
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-neutral-500 truncate">
                                {item.meta.label}
                                {item.type === 'group' ? ` • ${item.memberCount || 0} ${item.memberCount === 1 ? 'item' : 'items'}` : ''}
                                {item.clips.length > 0 ? ` • ${item.clips.length} clip(s)` : ''}
                              </div>
                            </div>
                          </div>

                          {onTimeline ? (
                            <span className="text-[10px] px-2 py-0.5 rounded bg-indigo-500/25 text-indigo-200 border border-indigo-400/40 font-bold shrink-0">
                              ✓ On Timeline
                            </span>
                          ) : (
                            <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 font-bold shrink-0">
                              + Add
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))
              )}

              {groupedSceneTargets.subMeshCount > 0 && !pickerSearch.trim() && (
                <button
                  type="button"
                  onClick={() => setShowSubMeshesInPicker((v) => !v)}
                  className="w-full py-1.5 px-2.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-[11px] text-neutral-400 hover:text-neutral-200 flex items-center justify-center gap-1 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-sm">
                    {showSubMeshesInPicker ? 'expand_less' : 'polyline'}
                  </span>
                  <span>
                    {showSubMeshesInPicker
                      ? 'Hide Individual Model Sub-Parts'
                      : `Show ${groupedSceneTargets.subMeshCount} Model Sub-Parts`}
                  </span>
                </button>
              )}
            </div>
          </div>
        </>
      )}

      {/* Top Drag Resize Handle */}
      <div
        onPointerDown={(e) => {
          resizeStartRef.current = { startY: e.clientY, startH: dockHeight };
        }}
        className="h-1.5 w-full cursor-ns-resize bg-neutral-900 hover:bg-indigo-500/60 transition-colors flex items-center justify-center shrink-0"
        title="Drag to resize timeline height"
      >
        <div className="w-12 h-0.5 rounded-full bg-neutral-700" />
      </div>

      {/* Transport & Timeline Controls Header */}
      <div className="px-3 py-1.5 bg-neutral-900/95 border-b border-neutral-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
        {/* Left: Transport Buttons */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleTimelineStop}
            className="w-7 h-7 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 flex items-center justify-center cursor-pointer"
            title="Stop & Reset to 0"
          >
            <span className="material-symbols-outlined text-base">skip_previous</span>
          </button>
          <button
            type="button"
            onClick={() => getActiveManager()?.jumpToKeyframe(-1, selectedTargetKey)}
            className="w-7 h-7 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 flex items-center justify-center cursor-pointer"
            title="Previous Keyframe"
          >
            <span className="material-symbols-outlined text-base">fast_rewind</span>
          </button>
          <button
            type="button"
            onClick={() => getActiveManager()?.stepFrame(-1)}
            className="w-7 h-7 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 flex items-center justify-center cursor-pointer"
            title="Step Back 1 Frame"
          >
            <span className="material-symbols-outlined text-base">chevron_left</span>
          </button>

          <button
            type="button"
            onClick={handleTimelinePlayToggle}
            className={`px-3 h-7 rounded-lg font-bold text-xs flex items-center gap-1 transition-all cursor-pointer ${
              isPlaying
                ? 'bg-amber-500 hover:bg-amber-400 text-black shadow-md'
                : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-500/20'
            }`}
            title={isPlaying ? 'Pause' : 'Play'}
          >
            <span className="material-symbols-outlined text-base">
              {isPlaying ? 'pause' : 'play_arrow'}
            </span>
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>

          <button
            type="button"
            onClick={() => getActiveManager()?.stepFrame(1)}
            className="w-7 h-7 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 flex items-center justify-center cursor-pointer"
            title="Step Forward 1 Frame"
          >
            <span className="material-symbols-outlined text-base">chevron_right</span>
          </button>
          <button
            type="button"
            onClick={() => getActiveManager()?.jumpToKeyframe(1, selectedTargetKey)}
            className="w-7 h-7 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 flex items-center justify-center cursor-pointer"
            title="Next Keyframe"
          >
            <span className="material-symbols-outlined text-base">fast_forward</span>
          </button>

          <div className="w-px h-4 bg-neutral-700 mx-1" />

          {/* Timecode Readout */}
          <div className="px-2 py-1 rounded bg-neutral-950 border border-neutral-800 font-mono text-[11px] flex items-center gap-1.5 tabular-nums">
            <span className="text-sky-300 font-bold">{formatTimecode(currentTime, fps)}</span>
            <span className="text-neutral-500">{currentTime.toFixed(2)}s</span>
          </div>

          {/* 1-Click Add Currently Selected Scene Object to Timeline */}
          {selectedSceneTarget && !selectedSceneTarget.inTimeline && (
            <button
              type="button"
              onClick={() => handleAddTargetToTimeline(selectedSceneTarget.targetKey)}
              className="ml-1 px-2.5 h-7 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-400/50 text-emerald-200 font-semibold text-[11px] flex items-center gap-1 cursor-pointer transition-all max-w-[200px]"
              title={`Add currently selected "${selectedSceneTarget.name}" to the timeline`}
            >
              <span className="material-symbols-outlined text-sm shrink-0">add_circle</span>
              <span className="truncate">Add “{selectedSceneTarget.name}”</span>
            </button>
          )}
        </div>

        {/* Center/Right: Duration, FPS, Loop, Speed, Auto-Key, Zoom, Collapse */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <label className="flex items-center gap-1 text-[10px] text-neutral-400 bg-neutral-950 border border-neutral-800 rounded-lg px-2 py-0.5">
            <span>Dur</span>
            <input
              type="number"
              min={0.5}
              max={120}
              step={0.5}
              value={duration}
              onChange={(e) => {
                if (typeof onBeforeMutate === 'function') onBeforeMutate();
                getActiveManager()?.setDuration(parseFloat(e.target.value) || 5);
              }}
              className="w-11 bg-transparent text-neutral-100 font-mono text-[11px] text-right focus:outline-none"
            />
            <span>s</span>
          </label>

          <select
            value={fps}
            onChange={(e) => {
              if (typeof onBeforeMutate === 'function') onBeforeMutate();
              getActiveManager()?.setFps(Number(e.target.value));
            }}
            className="bg-neutral-950 border border-neutral-800 rounded-lg px-1.5 py-1 text-[10px] font-mono text-neutral-300 cursor-pointer"
            title="Timeline Frame Rate"
          >
            <option value={24}>24 fps</option>
            <option value={30}>30 fps</option>
            <option value={60}>60 fps</option>
          </select>

          <button
            type="button"
            onClick={cycleLoopMode}
            className="px-2 py-1 rounded-lg bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 text-[10px] font-semibold text-indigo-300 flex items-center gap-1 cursor-pointer"
            title={`Loop Mode: ${activeLoopObj.label} (Click to switch)`}
          >
            <span className="material-symbols-outlined text-xs">{activeLoopObj.icon}</span>
            <span>{activeLoopObj.label.split(' ')[0]}</span>
          </button>

          <select
            value={playbackSpeed}
            onChange={(e) => {
              if (typeof onBeforeMutate === 'function') onBeforeMutate();
              getActiveManager()?.setPlaybackSpeed(parseFloat(e.target.value));
            }}
            className="bg-neutral-950 border border-neutral-800 rounded-lg px-1.5 py-1 text-[10px] font-mono text-emerald-300 cursor-pointer"
            title="Global Playback Speed"
          >
            <option value={0.25}>0.25x</option>
            <option value={0.5}>0.5x</option>
            <option value={1}>1.0x</option>
            <option value={1.5}>1.5x</option>
            <option value={2}>2.0x</option>
            <option value={-1}>-1.0x (Rev)</option>
          </select>

          {/* Auto-Key Toggle */}
          <button
            type="button"
            onClick={() => {
              if (typeof onBeforeMutate === 'function') onBeforeMutate();
              getActiveManager()?.setAutoKey(!autoKeyEnabled);
            }}
            className={`px-2 py-1 rounded-lg border text-[10px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
              autoKeyEnabled
                ? 'bg-rose-600/30 border-rose-400 text-rose-200 shadow-sm shadow-rose-500/20'
                : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-neutral-200'
            }`}
            title="Auto-Key Mode: Automatically record keyframes whenever you move, rotate, or scale objects with the gizmo"
          >
            <span className={`w-2 h-2 rounded-full ${autoKeyEnabled ? 'bg-rose-500 animate-pulse' : 'bg-neutral-600'}`} />
            <span>Auto-Key</span>
          </button>

          {/* Studio 44 Audio BPM Beat-Grid & Sync Controls */}
          <button
            type="button"
            onClick={() => {
              setSyncAudioWithTimeline((prev) => !prev);
              setShowBeatGrid((prev) => !prev);
            }}
            className={`px-2 py-1 rounded-lg border text-[10px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
              syncAudioWithTimeline && hasAudioScore
                ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-neutral-200'
            }`}
            title="Toggle Studio 44 Audio playback sync & BPM beat grid overlay on timeline"
          >
            <span className="material-symbols-outlined text-xs">graphic_eq</span>
            <span>{audioBpm} BPM</span>
          </button>

          {typeof onToggleAudioDock === 'function' && (
            <button
              type="button"
              onClick={() => {
                onToggleOpen?.(false);
                onToggleAudioDock(true);
              }}
              className="px-2 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
              title="Open independent Studio 44 Audio pane"
            >
              <span className="material-symbols-outlined text-xs">library_music</span>
              <span>Audio Pane</span>
            </button>
          )}

          {selectedKey && (
            <button
              type="button"
              onClick={() => {
                if (typeof onBeforeMutate === 'function') onBeforeMutate();
                getActiveManager()?.deleteKeyframe(
                  selectedKey.targetKey,
                  selectedKey.clipId,
                  selectedKey.trackName,
                  selectedKey.keyIndex
                );
                setSelectedKey(null);
              }}
              className="px-2 py-1 rounded-lg bg-red-950/60 hover:bg-red-900 border border-red-500/40 text-red-300 text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
              title="Delete selected keyframe (Delete)"
            >
              <span className="material-symbols-outlined text-xs">delete</span>
              <span>Key</span>
            </button>
          )}

          {/* Zoom Controls */}
          <div className="flex items-center bg-neutral-950 border border-neutral-800 rounded-lg overflow-hidden">
            <button
              type="button"
              onClick={() => setZoomPxPerSec((z) => Math.max(40, z - 30))}
              className="px-1.5 py-0.5 hover:bg-neutral-800 text-neutral-400 hover:text-white text-xs cursor-pointer"
              title="Zoom Out Timeline"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => setZoomPxPerSec(140)}
              className="px-1.5 py-0.5 hover:bg-neutral-800 text-[10px] font-mono text-neutral-400 hover:text-white cursor-pointer"
              title="Reset Zoom"
            >
              Fit
            </button>
            <button
              type="button"
              onClick={() => setZoomPxPerSec((z) => Math.min(360, z + 30))}
              className="px-1.5 py-0.5 hover:bg-neutral-800 text-neutral-400 hover:text-white text-xs cursor-pointer"
              title="Zoom In Timeline"
            >
              +
            </button>
          </div>

          <button
            type="button"
            onClick={() => onToggleOpen(false)}
            className="w-7 h-7 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-400 hover:text-white flex items-center justify-center cursor-pointer"
            title="Minimize Timeline Dock"
          >
            <span className="material-symbols-outlined text-base">expand_more</span>
          </button>
        </div>
      </div>

      {/* Live Selected Scene Object Keyframe Info Bar */}
      {selectedTargetInfo && (
        <div className="px-3 py-1 bg-indigo-950/35 border-b border-indigo-500/25 flex items-center justify-between gap-2 text-[11px] shrink-0 overflow-x-auto">
          <div className="flex items-center gap-2 min-w-0 shrink-0">
            <span
              className="material-symbols-outlined text-sm shrink-0"
              style={{ color: selectedTargetInfo.meta.color }}
            >
              {selectedTargetInfo.meta.icon}
            </span>
            <span className="font-bold text-white truncate max-w-[140px]">
              {selectedTargetInfo.target.name}
            </span>
            <span className="text-[9px] uppercase tracking-wider px-1.5 py-0.2 rounded bg-sky-500/20 text-sky-300 border border-sky-400/35 shrink-0">
              {selectedTargetInfo.meta.label}
            </span>

            {selectedTargetInfo.target.clips.length > 1 ? (
              <select
                value={selectedTargetInfo.activeClip?.id || ''}
                onChange={(e) => {
                  if (typeof onBeforeMutate === 'function') onBeforeMutate();
                  getActiveManager()?.setActiveClip(selectedTargetInfo.target.targetKey, e.target.value);
                }}
                className="bg-neutral-950 border border-neutral-700 rounded px-1.5 py-0.5 text-[10px] text-indigo-200 cursor-pointer"
                title="Active Animation Clip on Selected Object"
              >
                {selectedTargetInfo.target.clips.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            ) : selectedTargetInfo.activeClip ? (
              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-indigo-500/20 text-indigo-200 border border-indigo-400/30">
                {selectedTargetInfo.activeClip.name}
              </span>
            ) : null}

            <span className={`text-[10px] font-mono ${selectedTargetInfo.totalKeys > 0 ? 'text-amber-300' : 'text-neutral-400'}`}>
              {selectedTargetInfo.tracks.length} {selectedTargetInfo.tracks.length === 1 ? 'track' : 'tracks'} • {selectedTargetInfo.totalKeys} {selectedTargetInfo.totalKeys === 1 ? 'key' : 'keys'}
            </span>

            {typeof onConnectClipTrigger === 'function' && selectedTargetInfo.activeClip && (() => {
              const linkedRules = interactionRules.filter((r) =>
                (r.actions || []).some(
                  (a) =>
                    a.type === 'PlayAnimation' &&
                    a.scope !== 'timeline' &&
                    a.targetUUID === selectedTargetInfo.target.targetKey &&
                    ((a.clipId && a.clipId === selectedTargetInfo.activeClip.id) ||
                      (!a.clipId && (!a.clipName || a.clipName === selectedTargetInfo.activeClip.name)))
                )
              );
              return (
                <button
                  type="button"
                  onClick={() => {
                    setQuickTriggerSource('__self__');
                    setTriggerPopoverOpen((prev) => !prev);
                  }}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold flex items-center gap-1 border cursor-pointer transition-colors shrink-0 ${
                    linkedRules.length > 0
                      ? 'bg-emerald-600/25 hover:bg-emerald-600/40 border-emerald-400/60 text-emerald-200'
                      : 'bg-fuchsia-600/20 hover:bg-fuchsia-600/35 border-fuchsia-500/45 text-fuchsia-200'
                  }`}
                  title="Connect this Timeline clip to an interactive trigger (Click, Hover, Key, Proximity...)"
                >
                  <span className="material-symbols-outlined text-xs">bolt</span>
                  <span>{linkedRules.length > 0 ? `${linkedRules.length} Trigger${linkedRules.length === 1 ? '' : 's'}` : 'Connect Trigger'}</span>
                </button>
              );
            })()}
          </div>

          {/* Clickable Keyframe Timestamps + Active Keyframe Interpolation */}
          <div className="flex items-center gap-1 shrink-0">
            {selectedTargetInfo.keyTimes.length > 0 ? (
              <>
                <span className="text-[10px] text-neutral-500 mr-0.5 hidden sm:inline">Keys:</span>
                {selectedTargetInfo.keyTimes.slice(0, 8).map((kt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => getActiveManager()?.seek(kt)}
                    className={`px-1.5 py-0.5 rounded font-mono text-[10px] border cursor-pointer transition-colors ${
                      Math.abs(kt - currentTime) < 0.03
                        ? 'bg-amber-500 text-black border-amber-300 font-bold'
                        : 'bg-neutral-900 hover:bg-neutral-800 text-amber-200 border-neutral-700'
                    }`}
                    title={`Jump playhead to keyframe at ${kt.toFixed(2)}s`}
                  >
                    ◆ {kt.toFixed(2)}s
                  </button>
                ))}
                {selectedTargetInfo.keyTimes.length > 8 && (
                  <span className="text-[10px] text-neutral-500 font-mono">
                    +{selectedTargetInfo.keyTimes.length - 8}
                  </span>
                )}
              </>
            ) : (
              <span className="text-[10px] text-neutral-400 italic">
                No keyframes yet — click ◆ Key to capture pose at {currentTime.toFixed(2)}s
              </span>
            )}

            {selectedKey && selectedKey.targetKey === selectedTargetInfo.target.targetKey && (
              <select
                value={
                  selectedTargetInfo.tracks.find((tr) => tr.name === selectedKey.trackName)?.interpolation || 'smooth'
                }
                onChange={(e) => {
                  if (typeof onBeforeMutate === 'function') onBeforeMutate();
                  getActiveManager()?.setTrackInterpolation(
                    selectedKey.targetKey,
                    selectedKey.clipId,
                    selectedKey.trackName,
                    e.target.value
                  );
                }}
                className="ml-1 bg-neutral-950 border border-rose-500/50 rounded px-1.5 py-0.5 text-[10px] text-rose-200 cursor-pointer"
                title="Selected track interpolation curve"
              >
                {INTERPOLATION_MODES.map((m) => (
                  <option key={m.id} value={m.id}>{m.label}</option>
                ))}
              </select>
            )}
          </div>
        </div>
      )}

      {/* Quick-Connect Timeline Clip to Interactive Trigger Popover */}
      {triggerPopoverOpen && selectedTargetInfo?.activeClip && typeof onConnectClipTrigger === 'function' && (() => {
        const clip = selectedTargetInfo.activeClip;
        const tKey = selectedTargetInfo.target.targetKey;
        const linkedRules = interactionRules.filter((r) =>
          (r.actions || []).some(
            (a) =>
              a.type === 'PlayAnimation' &&
              a.scope !== 'timeline' &&
              a.targetUUID === tKey &&
              ((a.clipId && a.clipId === clip.id) || (!a.clipId && (!a.clipName || a.clipName === clip.name)))
          )
        );
        const isSceneScope = quickTriggerType === 'onSceneStart' || quickTriggerType === 'onKeyDown';
        return (
          <div className="absolute right-4 bottom-full mb-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl bg-neutral-950/98 backdrop-blur-md border border-fuchsia-500/50 shadow-2xl shadow-black/90 p-3 z-[70] space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="material-symbols-outlined text-base text-fuchsia-400 shrink-0">bolt</span>
                <div className="min-w-0">
                  <div className="font-bold text-white truncate">Trigger Timeline Clip</div>
                  <div className="text-[10px] text-fuchsia-200/80 truncate">
                    {selectedTargetInfo.target.name} → &ldquo;{clip.name}&rdquo;
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTriggerPopoverOpen(false)}
                className="p-0.5 text-neutral-400 hover:text-white cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm">close</span>
              </button>
            </div>

            {linkedRules.length > 0 && (
              <div className="p-2 rounded-lg bg-emerald-950/35 border border-emerald-500/35 space-y-1">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-bold text-emerald-300">
                    Connected Triggers ({linkedRules.length})
                  </span>
                  {typeof onOpenInteractPanel === 'function' && (
                    <button
                      type="button"
                      onClick={() => {
                        setTriggerPopoverOpen(false);
                        onOpenInteractPanel();
                      }}
                      className="text-emerald-200 hover:text-white underline cursor-pointer"
                    >
                      Edit in Interact
                    </button>
                  )}
                </div>
                {linkedRules.map((r) => (
                  <div key={r.id} className="text-[10px] font-mono text-neutral-300 truncate">
                    • {r.trigger?.type} ({r.targetObjectUUID === 'SCENE' ? 'Scene' : (interactionSceneObjects.find((o) => o.key === r.targetObjectUUID)?.label || r.targetObjectUUID)})
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-2">
              <div className="space-y-1">
                <label className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">When</label>
                <select
                  value={quickTriggerType}
                  onChange={(e) => setQuickTriggerType(e.target.value)}
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-2 py-1 text-[11px] text-white"
                >
                  <option value="onClick">On Click</option>
                  <option value="onDoubleClick">On Double Click</option>
                  <option value="onHoverEnter">On Hover Enter</option>
                  <option value="onKeyDown">On Key Press</option>
                  <option value="onSceneStart">On Scene Start</option>
                  <option value="onProximityEnter">On Proximity Enter</option>
                </select>
              </div>

              {quickTriggerType === 'onKeyDown' && (
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-neutral-400">Key:</span>
                  <input
                    type="text"
                    value={quickTriggerKey}
                    onChange={(e) => setQuickTriggerKey(e.target.value)}
                    placeholder="Space, E, Enter..."
                    className="flex-1 bg-neutral-900 border border-neutral-700 rounded-lg px-2 py-1 text-[11px] font-mono text-white"
                  />
                </div>
              )}

              {!isSceneScope && (
                <div className="space-y-1">
                  <label className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">
                    Triggered By Element / Group
                  </label>
                  <select
                    value={quickTriggerSource}
                    onChange={(e) => setQuickTriggerSource(e.target.value)}
                    className="w-full bg-neutral-900 border border-neutral-700 rounded-lg px-2 py-1 text-[11px] text-white"
                  >
                    <option value="__self__">This Object ({selectedTargetInfo.target.name})</option>
                    {interactionSceneObjects
                      .filter((o) => o.key !== tKey)
                      .map((o) => (
                        <option key={o.key} value={o.key}>
                          {o.label}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">
                  Playback Mode
                </label>
                <div className="grid grid-cols-3 gap-1">
                  {[
                    { id: 'once', label: 'Play Once' },
                    { id: 'repeat', label: 'Loop' },
                    { id: 'toggle', label: 'Play/Pause' }
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setQuickTriggerPlayback(opt.id)}
                      className={`py-1 rounded-md text-[10px] font-semibold border cursor-pointer ${
                        quickTriggerPlayback === opt.id
                          ? 'bg-fuchsia-600 border-fuchsia-400 text-white'
                          : 'bg-neutral-900 border-neutral-700 text-neutral-300 hover:bg-neutral-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  onConnectClipTrigger({
                    triggerType: quickTriggerType,
                    triggerTargetKey: isSceneScope
                      ? 'SCENE'
                      : quickTriggerSource === '__self__'
                        ? tKey
                        : quickTriggerSource,
                    clipTargetKey: tKey,
                    clipId: clip.id,
                    clipName: clip.name,
                    mode: quickTriggerPlayback === 'toggle' ? 'toggle' : 'restart',
                    loop: quickTriggerPlayback === 'repeat' ? 'repeat' : 'once',
                    keyName: quickTriggerKey
                  });
                  setTriggerPopoverOpen(false);
                }}
                className="w-full py-1.5 rounded-lg bg-gradient-to-r from-fuchsia-600 to-emerald-600 hover:from-fuchsia-500 hover:to-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1 cursor-pointer shadow"
              >
                <span className="material-symbols-outlined text-sm">bolt</span>
                <span>Connect Trigger to Clip</span>
              </button>
            </div>
          </div>
        );
      })()}

      {/* Main Split Area: Left Track Outliner + Right Keyframe Canvas */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        {/* LEFT COLUMN: Track Outliner */}
        <div className="w-64 sm:w-72 shrink-0 border-r border-neutral-800 bg-neutral-950 flex flex-col overflow-hidden relative">
          <div className="h-7 px-2 border-b border-neutral-800 flex items-center justify-between gap-1 text-[10px] font-bold uppercase tracking-wider text-neutral-400 bg-neutral-900/60 shrink-0">
            <span className="truncate">Tracks ({visibleTargets.length})</span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const next = !isObjectPickerOpen;
                  if (next) syncSceneTargetsNow();
                  setIsObjectPickerOpen(next);
                  setAddTrackMenuTarget(null);
                  setPresetMenuTarget(null);
                }}
                className={`px-1.5 py-0.5 rounded border text-[9px] font-bold flex items-center gap-0.5 cursor-pointer transition-colors ${
                  isObjectPickerOpen
                    ? 'bg-indigo-600 border-indigo-400 text-white'
                    : 'bg-indigo-500/20 hover:bg-indigo-500/35 text-indigo-200 border-indigo-400/40'
                }`}
                title="Add existing shapes, 3D text, lights, models, or elements from your scene to the timeline"
              >
                <span className="material-symbols-outlined text-[11px]">add</span>
                <span>Add Object</span>
              </button>
              {selectedTargetKey && (
                <button
                  type="button"
                  onClick={handleQuickKeySelected}
                  className="px-1.5 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/35 text-amber-300 border border-amber-500/40 text-[9px] font-bold cursor-pointer"
                  title="Insert Position + Rotation + Scale keyframes on selected object"
                >
                  ◆ Key
                </button>
              )}
            </div>
          </div>

          <div
            ref={outlinerScrollRef}
            onScroll={(e) => {
              if (scrollAreaRef.current && Math.abs(scrollAreaRef.current.scrollTop - e.currentTarget.scrollTop) > 2) {
                scrollAreaRef.current.scrollTop = e.currentTarget.scrollTop;
              }
            }}
            className="flex-1 overflow-y-auto divide-y divide-neutral-900"
          >
            {/* Studio 44 Audio Score Lane (Outliner Header) */}
            {hasAudioScore && (
              <div className="h-8 px-2 flex items-center justify-between gap-1 bg-cyan-950/35 border-l-2 border-l-cyan-400 text-xs">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="material-symbols-outlined text-xs text-cyan-400 shrink-0">
                    graphic_eq
                  </span>
                  <span className="truncate font-semibold text-cyan-200">
                    {audioConfig?.projectTitle || 'Audio Score'}
                  </span>
                  <span className="text-[9px] font-mono px-1 rounded bg-cyan-500/20 text-cyan-200 shrink-0">
                    {audioBpm} BPM
                  </span>
                </div>
                {typeof onToggleAudioDock === 'function' && (
                  <button
                    type="button"
                    onClick={() => {
                      onToggleOpen?.(false);
                      onToggleAudioDock(true);
                    }}
                    className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/20 hover:bg-cyan-500/35 text-cyan-200 cursor-pointer shrink-0"
                    title="Edit audio score in independent Studio 44 Audio pane"
                  >
                    Edit
                  </button>
                )}
              </div>
            )}

            {visibleTargets.length === 0 ? (
              <div className="p-3 text-[11px] text-neutral-400 text-center space-y-2">
                <p className="leading-snug text-neutral-400">
                  {targets.length > 0
                    ? 'Click any shape, text, light, or model in the 3D scene — or browse objects below.'
                    : 'Add a shape, 3D text, light, or 3D model to your scene to begin animating.'}
                </p>
                {targets.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      syncSceneTargetsNow();
                      setIsObjectPickerOpen(true);
                    }}
                    className="w-full py-1.5 px-2.5 rounded-lg bg-indigo-600/25 hover:bg-indigo-600/40 border border-indigo-400/50 text-indigo-200 font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-sm">playlist_add</span>
                    <span>Add Scene Object ({targets.length})</span>
                  </button>
                )}
              </div>
            ) : (
              visibleTargets.map((target) => {
                const isSelected = target.targetKey === selectedTargetKey;
                const isExpanded = expandedTargets[target.targetKey] !== false;
                const activeClip = target.clips.find((c) => c.id === target.activeClipId) || target.clips[0];
                const tracks = activeClip?.tracks || [];
                const targetMeta = TARGET_TYPE_META[target.type] || TARGET_TYPE_META.object;
                const animProps = getAnimatablePropertiesForTarget(target);
                const isPinned = Boolean(target.inTimeline);

                return (
                  <div
                    key={target.targetKey}
                    ref={(el) => {
                      if (el) targetRowRefs.current[target.targetKey] = el;
                    }}
                    className="text-xs"
                  >
                    {/* Object Header Row */}
                    <div
                      onClick={() => onSelectTargetKey?.(target.targetKey)}
                      className={`h-8 px-2 flex items-center justify-between gap-1 cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-indigo-950/75 text-white border-l-2 border-l-sky-400'
                          : 'bg-neutral-900/50 text-neutral-300 hover:bg-neutral-900'
                      }`}
                    >
                      <div className="flex items-center gap-1 min-w-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setExpandedTargets((prev) => ({ ...prev, [target.targetKey]: !isExpanded }));
                          }}
                          className="text-neutral-400 hover:text-white cursor-pointer shrink-0"
                        >
                          <span className="material-symbols-outlined text-sm">
                            {isExpanded ? 'expand_more' : 'chevron_right'}
                          </span>
                        </button>
                        <span
                          className="material-symbols-outlined text-xs shrink-0"
                          style={{ color: targetMeta.color }}
                          title={targetMeta.label}
                        >
                          {targetMeta.icon}
                        </span>
                        <span className="truncate font-semibold text-[11px]">{target.name}</span>
                        {target.type === 'group' && (
                          <span className="text-[9px] font-mono px-1 rounded bg-amber-500/20 text-amber-300 border border-amber-500/35 shrink-0">
                            {target.memberCount || 0}
                          </span>
                        )}
                        {!isPinned && (
                          <span className="text-[8px] uppercase px-1 rounded bg-sky-500/20 text-sky-300 border border-sky-400/40 shrink-0">
                            Selected
                          </span>
                        )}
                        {activeClip && (
                          <span className="text-[9px] font-mono px-1 rounded bg-neutral-800 text-indigo-300 shrink-0 truncate max-w-[52px]">
                            {activeClip.name}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0 relative">
                        {!isPinned && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleAddTargetToTimeline(target.targetKey);
                            }}
                            className="w-5 h-5 rounded hover:bg-emerald-500/25 text-emerald-400 flex items-center justify-center cursor-pointer"
                            title="Pin object permanently to the timeline"
                          >
                            <span className="material-symbols-outlined text-xs">push_pin</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPresetMenuTarget((prev) => (prev === target.targetKey ? null : target.targetKey));
                            setAddTrackMenuTarget(null);
                          }}
                          className="w-5 h-5 rounded hover:bg-teal-500/25 text-teal-400 flex items-center justify-center cursor-pointer"
                          title="Apply 1-Click Motion Preset"
                        >
                          <span className="material-symbols-outlined text-xs">auto_awesome</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (typeof onBeforeMutate === 'function') onBeforeMutate();
                            const mgr = getActiveManager();
                            mgr?.addToTimeline(target.targetKey);
                            mgr?.insertTransformKeyframes(target.targetKey);
                            setExpandedTargets((prev) => ({ ...prev, [target.targetKey]: true }));
                          }}
                          className="w-5 h-5 rounded hover:bg-amber-500/25 text-amber-400 flex items-center justify-center text-xs cursor-pointer"
                          title="Insert Transform Keyframes at Playhead"
                        >
                          ◆
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setAddTrackMenuTarget((prev) => (prev === target.targetKey ? null : target.targetKey));
                            setPresetMenuTarget(null);
                          }}
                          className="w-5 h-5 rounded hover:bg-neutral-700 text-neutral-400 hover:text-white flex items-center justify-center cursor-pointer"
                          title="Add Property Track Keyframe"
                        >
                          <span className="material-symbols-outlined text-xs">add</span>
                        </button>
                        {isPinned && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (typeof onBeforeMutate === 'function') onBeforeMutate();
                              getActiveManager()?.removeFromTimeline(target.targetKey, { clearClips: true });
                            }}
                            className="w-5 h-5 rounded hover:bg-red-500/25 text-neutral-500 hover:text-red-300 flex items-center justify-center cursor-pointer"
                            title="Remove from timeline & clear animation (keeps object in 3D scene)"
                          >
                            <span className="material-symbols-outlined text-xs">close</span>
                          </button>
                        )}

                        {presetMenuTarget === target.targetKey && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="absolute right-0 top-6 z-50 w-44 rounded-lg bg-neutral-900 border border-teal-500/40 shadow-2xl p-1 space-y-0.5"
                          >
                            <div className="px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-teal-300">
                              Add Preset @ {currentTime.toFixed(2)}s
                            </div>
                            {QUICK_MOTION_PRESETS.map((preset) => (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() => {
                                  if (typeof onBeforeMutate === 'function') onBeforeMutate();
                                  const mgr = getActiveManager();
                                  mgr?.addToTimeline(target.targetKey);
                                  mgr?.applyQuickPreset(target.targetKey, preset.id, { mode: 'merge' });
                                  setPresetMenuTarget(null);
                                  setExpandedTargets((prev) => ({ ...prev, [target.targetKey]: true }));
                                }}
                                className="w-full px-2 py-1 rounded text-left text-[11px] hover:bg-teal-600/30 text-neutral-200 flex items-center gap-1.5 cursor-pointer"
                              >
                                <span className="material-symbols-outlined text-xs text-teal-400">{preset.icon}</span>
                                <span className="truncate">{preset.name}</span>
                              </button>
                            ))}
                          </div>
                        )}

                        {addTrackMenuTarget === target.targetKey && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="absolute right-0 top-6 z-50 w-40 rounded-lg bg-neutral-900 border border-neutral-700 shadow-2xl p-1 space-y-0.5"
                          >
                            {animProps.map((prop) => (
                              <button
                                key={prop.path}
                                type="button"
                                onClick={() => {
                                  if (typeof onBeforeMutate === 'function') onBeforeMutate();
                                  const mgr = getActiveManager();
                                  mgr?.addToTimeline(target.targetKey);
                                  mgr?.insertOrUpdateKeyframe(target.targetKey, prop.path);
                                  setAddTrackMenuTarget(null);
                                  setExpandedTargets((prev) => ({ ...prev, [target.targetKey]: true }));
                                }}
                                className="w-full px-2 py-1 rounded text-left text-[11px] hover:bg-indigo-600/40 text-neutral-200 flex items-center gap-1.5 cursor-pointer"
                              >
                                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: prop.color }} />
                                <span>{prop.label}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Property Track Rows */}
                    {isExpanded && tracks.map((tr) => (
                      <div
                        key={tr.name}
                        className="h-7 pl-6 pr-2 flex items-center justify-between gap-1 bg-neutral-950 hover:bg-neutral-900/70 border-t border-neutral-900/80"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: tr.color }} />
                          <span className={`text-[11px] truncate ${tr.muted ? 'line-through text-neutral-600' : 'text-neutral-300'}`}>
                            {tr.label}
                          </span>
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              if (typeof onBeforeMutate === 'function') onBeforeMutate();
                              getActiveManager()?.toggleTrackMute(target.targetKey, activeClip.id, tr.name);
                            }}
                            className={`w-4 h-4 rounded text-[9px] font-bold cursor-pointer ${
                              tr.muted ? 'bg-red-600 text-white' : 'bg-neutral-800 text-neutral-400 hover:text-white'
                            }`}
                            title="Mute Track"
                          >
                            M
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (typeof onBeforeMutate === 'function') onBeforeMutate();
                              getActiveManager()?.toggleTrackSolo(target.targetKey, activeClip.id, tr.name);
                            }}
                            className={`w-4 h-4 rounded text-[9px] font-bold cursor-pointer ${
                              tr.solo ? 'bg-amber-500 text-black' : 'bg-neutral-800 text-neutral-400 hover:text-white'
                            }`}
                            title="Solo Track"
                          >
                            S
                          </button>
                          {!activeClip.isEmbedded && (
                            <button
                              type="button"
                              onClick={() => {
                                if (typeof onBeforeMutate === 'function') onBeforeMutate();
                                getActiveManager()?.insertOrUpdateKeyframe(target.targetKey, tr.propertyPath, {
                                  clipId: activeClip.id
                                });
                              }}
                              className="w-4 h-4 rounded hover:bg-amber-500/25 text-amber-400 text-[10px] flex items-center justify-center cursor-pointer"
                              title={`Insert/Update ${tr.label} keyframe at ${currentTime.toFixed(2)}s`}
                            >
                              ◆
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                    {isExpanded && tracks.length === 0 && (
                      <div className="h-7 pl-6 pr-2 flex items-center justify-between gap-1 bg-neutral-950/80 border-t border-neutral-900/80 text-[10px] text-neutral-500 italic">
                        <span className="truncate">No keys yet — click ◆ or ✨</span>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Scrollable Time Ruler & Keyframe Dope Sheet */}
        <div
          ref={scrollAreaRef}
          onScroll={(e) => {
            if (outlinerScrollRef.current && Math.abs(outlinerScrollRef.current.scrollTop - e.currentTarget.scrollTop) > 2) {
              outlinerScrollRef.current.scrollTop = e.currentTarget.scrollTop;
            }
          }}
          className="flex-1 overflow-auto relative bg-neutral-950"
        >
          <div style={{ width: `${timelineWidthPx}px`, minHeight: '100%' }} className="relative flex flex-col">
            {/* Time Ruler (Click or Drag anywhere on ruler to scrub playhead) */}
            <div
              ref={rulerRef}
              onPointerDown={handleRulerPointerDown}
              className="h-7 border-b border-neutral-800 bg-neutral-900/95 sticky top-0 z-30 cursor-ew-resize touch-none select-none"
            >
              {rulerTicks.map((tk, i) => (
                <div
                  key={i}
                  style={{ left: `${tk.x}px` }}
                  className="absolute bottom-0 flex flex-col items-start pointer-events-none"
                >
                  {tk.isMajor && (
                    <span className="text-[9px] font-mono text-neutral-400 pl-1 mb-0.5">
                      {tk.time.toFixed(tk.time % 1 === 0 ? 0 : 1)}s
                    </span>
                  )}
                  <div className={`w-px ${tk.isMajor ? 'h-2.5 bg-neutral-500' : 'h-1.5 bg-neutral-700'}`} />
                </div>
              ))}

              {/* Draggable Red Playhead Scrubber Handle with Live Time Marker */}
              <div
                ref={playheadCapRef}
                onPointerDown={handleRulerPointerDown}
                style={{ left: `${playheadX}px` }}
                className="absolute top-0 bottom-0 -translate-x-1/2 flex flex-col items-center justify-end cursor-ew-resize touch-none z-40 px-2"
                title={`Playhead: ${currentTime.toFixed(2)}s (Drag to scrub)`}
              >
                <div
                  className={`px-1.5 py-0.5 rounded-t-sm rounded-b-md shadow-md flex items-center gap-0.5 transition-colors ${
                    isScrubbing
                      ? 'bg-rose-400 text-black ring-2 ring-white/80'
                      : 'bg-rose-500 hover:bg-rose-400 text-white'
                  }`}
                >
                  <span
                    ref={playheadTimeLabelRef}
                    className="font-mono text-[9px] font-bold leading-none tabular-nums"
                  >
                    {currentTime.toFixed(2)}s
                  </span>
                </div>
                <div className="w-0 h-0 border-l-[5px] border-l-transparent border-r-[5px] border-r-transparent border-t-[5px] border-t-rose-500 -mt-px" />
              </div>
            </div>

            {/* Keyframe Rows matching Left Outliner (Click/drag empty track space to scrub too) */}
            <div
              onPointerDown={handleRulerPointerDown}
              className="flex-1 relative touch-none select-none cursor-ew-resize"
            >
              {/* Subtle vertical grid lines aligned with major ruler ticks */}
              {rulerTicks.filter((tk) => tk.isMajor).map((tk, idx) => (
                <div
                  key={`grid_${idx}`}
                  style={{ left: `${tk.x}px` }}
                  className="absolute top-0 bottom-0 w-px bg-neutral-900/70 pointer-events-none"
                />
              ))}

              {/* BPM Beat & Bar Grid Lines synced with Studio 44 Audio */}
              {beatGridLines.map((bl, idx) => (
                <div
                  key={`beat_${idx}`}
                  style={{ left: `${bl.x}px` }}
                  className={`absolute top-0 bottom-0 w-px pointer-events-none ${
                    bl.isBar ? 'bg-cyan-400/25' : 'bg-cyan-500/10'
                  }`}
                />
              ))}

              {/* Vertical Playhead Needle + 12px wide draggable grab strip */}
              <div
                ref={playheadNeedleRef}
                onPointerDown={handleRulerPointerDown}
                style={{ left: `${playheadX}px` }}
                className="absolute top-0 bottom-0 -translate-x-1/2 w-3 flex justify-center z-10 cursor-ew-resize touch-none"
              >
                <div className="w-0.5 h-full bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.9)] pointer-events-none" />
              </div>

              {/* Studio 44 Audio Score Lane (Dope Sheet Beat/Cue Visualization) */}
              {hasAudioScore && (
                <div className="h-8 border-b border-cyan-500/20 bg-cyan-950/20 relative">
                  <div
                    style={{
                      left: `${TIMELINE_PAD_LEFT}px`,
                      width: `${Math.max(24, duration * zoomPxPerSec)}px`
                    }}
                    className="absolute top-1 bottom-1 rounded bg-cyan-500/10 border border-cyan-500/25 pointer-events-none"
                  />
                  {audioLaneHits.map((hit) => (
                    <button
                      key={hit.id}
                      type="button"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        getActiveManager()?.seek(hit.time);
                        audioControllerRef?.current?.triggerCue?.(hit.trackId);
                      }}
                      style={{
                        left: `${hit.x}px`,
                        height: `${Math.max(8, Math.round(hit.velocity * 18))}px`
                      }}
                      className={`absolute bottom-1.5 -translate-x-1/2 w-1.5 rounded-sm z-20 cursor-pointer transition-transform hover:scale-125 ${
                        hit.category === 'drums'
                          ? 'bg-amber-400/85 hover:bg-white'
                          : hit.category === 'soundscape'
                          ? 'bg-cyan-400/85 hover:bg-white'
                          : 'bg-purple-400/85 hover:bg-white'
                      }`}
                      title={`${hit.trackName} @ ${hit.time.toFixed(2)}s (Click to jump & audition)`}
                    />
                  ))}
                </div>
              )}

              {visibleTargets.map((target) => {
                const isExpanded = expandedTargets[target.targetKey] !== false;
                const activeClip = target.clips.find((c) => c.id === target.activeClipId) || target.clips[0];
                const tracks = activeClip?.tracks || [];

                // Collect unique keyframe timestamps for the summary object row
                const summaryTimes = [];
                const seenT = new Set();
                tracks.forEach((tr) => {
                  tr.times.forEach((t) => {
                    const rounded = t.toFixed(3);
                    if (!seenT.has(rounded)) {
                      seenT.add(rounded);
                      summaryTimes.push(t);
                    }
                  });
                });

                return (
                  <div key={target.targetKey}>
                    {/* Object Summary Row */}
                    <div className="h-8 border-b border-neutral-900 bg-neutral-900/25 relative">
                      {activeClip && (
                        <div
                          style={{
                            left: `${TIMELINE_PAD_LEFT}px`,
                            width: `${Math.max(12, activeClip.duration * zoomPxPerSec)}px`
                          }}
                          className="absolute top-1 bottom-1 rounded bg-indigo-500/12 border border-indigo-500/25 pointer-events-none"
                        />
                      )}
                      {summaryTimes.map((t, i) => (
                        <button
                          key={i}
                          type="button"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            getActiveManager()?.seek(t);
                          }}
                          style={{ left: `${TIMELINE_PAD_LEFT + t * zoomPxPerSec}px` }}
                          className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rotate-45 bg-indigo-400 hover:bg-white border border-white/80 shadow-sm z-20 cursor-pointer transition-transform hover:scale-125"
                          title={`Jump to ${t.toFixed(2)}s`}
                        />
                      ))}
                    </div>

                    {/* Individual Property Track Keyframe Diamonds */}
                    {isExpanded && tracks.length === 0 && (
                      <div className="h-7 border-b border-neutral-900/80 relative flex items-center px-4 text-[10px] text-neutral-600 italic pointer-events-none">
                        <span>No keyframes on this object yet</span>
                      </div>
                    )}
                    {isExpanded && tracks.map((tr) => (
                      <div
                        key={tr.name}
                        className="h-7 border-b border-neutral-900/80 relative hover:bg-neutral-900/35"
                      >
                        {tr.times.map((t, kIdx) => {
                          const isKeySel =
                            selectedKey &&
                            selectedKey.targetKey === target.targetKey &&
                            selectedKey.clipId === activeClip.id &&
                            selectedKey.trackName === tr.name &&
                            selectedKey.keyIndex === kIdx;

                          return (
                            <button
                              key={kIdx}
                              type="button"
                              onPointerDown={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setSelectedKey({
                                  targetKey: target.targetKey,
                                  clipId: activeClip.id,
                                  trackName: tr.name,
                                  keyIndex: kIdx,
                                  time: t
                                });
                                const mgr = getActiveManager();
                                if (mgr?.isPlaying) mgr.pause();
                                mgr?.seek(t);
                                if (!activeClip.isEmbedded) {
                                  dragKeyRef.current = {
                                    targetKey: target.targetKey,
                                    clipId: activeClip.id,
                                    trackName: tr.name,
                                    keyIndex: kIdx,
                                    lastTime: t,
                                    mutated: false
                                  };
                                }
                              }}
                              style={{
                                left: `${TIMELINE_PAD_LEFT + t * zoomPxPerSec}px`,
                                backgroundColor: isKeySel ? '#f43f5e' : tr.color
                              }}
                              className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3 h-3 rotate-45 border transition-transform cursor-grab active:cursor-grabbing ${
                                isKeySel
                                  ? 'border-white scale-125 shadow-[0_0_8px_rgba(244,63,94,0.9)] z-30'
                                  : 'border-white/80 ring-1 ring-neutral-950/90 hover:scale-125 z-20'
                              }`}
                              title={`${tr.label} @ ${t.toFixed(2)}s${activeClip.isEmbedded ? ' (Embedded — duplicate clip to edit)' : ' • Drag to retime • Delete to remove'}`}
                            />
                          );
                        })}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
