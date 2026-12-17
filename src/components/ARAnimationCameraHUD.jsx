/* eslint-disable react/prop-types */
import { useState, useMemo } from 'react';
import { ANIMATION_LOOP_MODES } from '../utils/AnimationManager';

/**
 * ARAnimationCameraHUD
 *
 * Floating, touch-friendly glassmorphism animation controller displayed over
 * the live camera feed in ARExperience (when a marker is scanned or in 3D preview).
 * Supports Play, Pause, Reset/Stop, Scrubber, Frame Step, Loop Mode, Speed, and Clip Switching/Crossfade.
 */
export default function ARAnimationCameraHUD({
  manager,
  snapshot,
  visible = true,
  hasBuyButton = false,
  isPreviewMode = false,
  onUserPauseChange
}) {
  const [expanded, setExpanded] = useState(false);

  const targetsWithClips = useMemo(() => {
    return (snapshot?.targets || []).filter((t) => Array.isArray(t.clips) && t.clips.length > 0);
  }, [snapshot]);

  const multiClipTargets = useMemo(() => {
    return targetsWithClips.filter((t) => t.clips.length > 1);
  }, [targetsWithClips]);

  if (!visible || !manager || !snapshot?.hasAnyAnimation || snapshot?.showArControls === false) {
    return null;
  }

  const isPlaying = Boolean(snapshot.isPlaying);
  const currentTime = Number(snapshot.currentTime || 0);
  const duration = Math.max(0.1, Number(snapshot.duration || 5.0));
  const loopMode = snapshot.loopMode || 'repeat';
  const playbackSpeed = Number(snapshot.playbackSpeed || 1.0);
  const activeLoop = ANIMATION_LOOP_MODES.find((m) => m.id === loopMode) || ANIMATION_LOOP_MODES[0];

  const handleTogglePlay = () => {
    if (isPlaying) {
      manager.pause();
      onUserPauseChange?.(true);
    } else {
      onUserPauseChange?.(false);
      manager.play();
    }
  };

  const handleReset = () => {
    manager.reset();
  };

  const handleStop = () => {
    manager.stop();
    onUserPauseChange?.(true);
  };

  const cycleLoop = () => {
    const idx = ANIMATION_LOOP_MODES.findIndex((m) => m.id === loopMode);
    const next = ANIMATION_LOOP_MODES[(idx + 1) % ANIMATION_LOOP_MODES.length];
    manager.setLoopMode(next.id);
  };

  // Position cleanly above the Buy Now button and 3D preview pill so controls never overlap
  const bottomOffsetClass = isPreviewMode
    ? 'bottom-36 sm:bottom-36'
    : (hasBuyButton ? 'bottom-20 sm:bottom-24' : 'bottom-6 sm:bottom-8');

  return (
    <div
      className={`fixed ${bottomOffsetClass} left-1/2 -translate-x-1/2 z-40 pointer-events-auto w-[92vw] max-w-md animate-fade-in`}
    >
      <div className="bg-slate-950/88 backdrop-blur-xl border border-indigo-400/35 rounded-2xl shadow-[0_8px_32px_rgba(0,0,0,0.65)] overflow-hidden text-white">

        {/* Expanded Controls Drawer (Speed, Loop, Step, Multi-Clip Switcher) */}
        {expanded && (
          <div className="px-3.5 pt-3 pb-2.5 border-b border-white/10 space-y-2.5 bg-slate-900/50">
            {/* Step, Loop & Speed Controls */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    onUserPauseChange?.(true);
                    manager.stepFrame(-1);
                  }}
                  className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                  title="Step Back 1 Frame"
                >
                  <span className="material-symbols-outlined text-sm">chevron_left</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onUserPauseChange?.(true);
                    manager.stepFrame(1);
                  }}
                  className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                  title="Step Forward 1 Frame"
                >
                  <span className="material-symbols-outlined text-sm">chevron_right</span>
                </button>
                <button
                  type="button"
                  onClick={handleStop}
                  className="px-2 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-bold flex items-center gap-1 active:scale-95 transition-all cursor-pointer"
                  title="Stop & Rewind"
                >
                  <span className="material-symbols-outlined text-sm">stop</span>
                  <span>Stop</span>
                </button>
                <button
                  type="button"
                  onClick={cycleLoop}
                  className="px-2 h-7 rounded-lg bg-indigo-500/25 hover:bg-indigo-500/40 border border-indigo-400/40 text-indigo-200 text-[10px] font-bold flex items-center gap-1 active:scale-95 transition-all cursor-pointer"
                  title={`Loop Mode: ${activeLoop.label}`}
                >
                  <span className="material-symbols-outlined text-sm">{activeLoop.icon}</span>
                  <span>{activeLoop.label.split(' ')[0]}</span>
                </button>
              </div>

              {/* Speed Pills */}
              <div className="flex items-center gap-1 bg-black/40 p-0.5 rounded-lg border border-white/10">
                {[
                  { val: 0.5, label: '0.5x' },
                  { val: 1.0, label: '1x' },
                  { val: 1.5, label: '1.5x' },
                  { val: 2.0, label: '2x' },
                  { val: -1.0, label: 'Rev' }
                ].map((sp) => (
                  <button
                    key={sp.val}
                    type="button"
                    onClick={() => manager.setPlaybackSpeed(sp.val)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold transition-all cursor-pointer ${
                      Math.abs(playbackSpeed - sp.val) < 0.05
                        ? 'bg-indigo-500 text-white shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {sp.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Clip Switcher (when any animated model/object has multiple clips) */}
            {multiClipTargets.length > 0 && (
              <div className="space-y-1.5 pt-1 border-t border-white/10">
                {multiClipTargets.map((target) => (
                  <div key={target.targetKey} className="space-y-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block truncate">
                      {target.name} Clips
                    </span>
                    <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
                      {target.clips.map((clip) => {
                        const isActive = clip.id === target.activeClipId;
                        return (
                          <button
                            key={clip.id}
                            type="button"
                            onClick={() => {
                              onUserPauseChange?.(false);
                              manager.setActiveClip(target.targetKey, clip.id, { crossfadeDuration: 0.35 });
                              if (!isPlaying) manager.play();
                            }}
                            className={`px-2.5 py-1 rounded-full text-[10px] font-semibold whitespace-nowrap border transition-all cursor-pointer ${
                              isActive
                                ? 'bg-indigo-500 text-white border-indigo-300 shadow-sm'
                                : 'bg-white/5 border-white/15 text-slate-300 hover:bg-white/15'
                            }`}
                          >
                            {clip.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Primary Compact Transport Bar (Always 1 tap away over the camera feed) */}
        <div className="px-3 py-2 flex items-center gap-2.5">
          {/* Play / Pause Button */}
          <button
            type="button"
            onClick={handleTogglePlay}
            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 shadow-lg active:scale-95 transition-all cursor-pointer ${
              isPlaying
                ? 'bg-amber-500 hover:bg-amber-400 text-black'
                : 'bg-gradient-to-tr from-indigo-600 to-sky-500 hover:opacity-95 text-white'
            }`}
            title={isPlaying ? 'Pause Animation' : 'Play Animation'}
          >
            <span className="material-symbols-outlined text-xl">
              {isPlaying ? 'pause' : 'play_arrow'}
            </span>
          </button>

          {/* Reset / Replay Button */}
          <button
            type="button"
            onClick={handleReset}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center shrink-0 active:scale-95 transition-all cursor-pointer"
            title="Reset Animation to Start"
          >
            <span className="material-symbols-outlined text-lg">replay</span>
          </button>

          {/* Interactive Timeline Scrubber */}
          <div className="flex-1 min-w-0 flex flex-col gap-0.5">
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-300">
              <span className="flex items-center gap-1 font-semibold text-indigo-300 truncate">
                <span className={`w-1.5 h-1.5 rounded-full ${isPlaying ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
                <span>{isPlaying ? 'Playing' : 'Paused'}</span>
              </span>
              <span className="tabular-nums text-slate-300">
                {currentTime.toFixed(1)}s / {duration.toFixed(1)}s
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={duration}
              step={0.02}
              value={Math.min(duration, currentTime)}
              onChange={(e) => manager.seek(parseFloat(e.target.value))}
              className="w-full h-1.5 accent-indigo-400 cursor-pointer rounded-lg bg-white/15"
              aria-label="Scrub animation timeline"
            />
          </div>

          {/* Expand / Collapse Extra Controls */}
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-all cursor-pointer ${
              expanded
                ? 'bg-indigo-600/40 text-indigo-200 border border-indigo-400/40'
                : 'bg-white/10 hover:bg-white/20 text-slate-300'
            }`}
            title={expanded ? 'Hide Extra Animation Controls' : 'Speed, Loop & Clip Controls'}
          >
            <span className="material-symbols-outlined text-lg">
              {expanded ? 'expand_more' : 'tune'}
            </span>
          </button>
        </div>

      </div>
    </div>
  );
}
