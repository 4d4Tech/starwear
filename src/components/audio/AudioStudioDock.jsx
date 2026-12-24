import { useState, useEffect, useRef } from 'react';
import PropTypes from 'prop-types';
import { AudioEngineController } from '../../audio/AudioEngineController';
import TransportBar from './TransportBar';
import SequencerGrid from './SequencerGrid';
import SoundLibraryBrowser from './SoundLibraryBrowser';
import TrackInspector from './TrackInspector';
import ARLifecyclePreviewDock from './ARLifecyclePreviewDock';
import './AudioStudioPanel.css';

/**
 * Independent, toggleable & resizable bottom Audio Studio DAW pane
 * modeled after AnimationTimelineDock so creators can open/collapse
 * Studio 44 Audio independently of the left sidebar.
 */
export default function AudioStudioDock({
  isOpen = false,
  onToggleOpen,
  audioConfig,
  onAudioConfigChange,
  batchId = '',
  sceneTargets = [],
  controllerRef = null,
  isTimelineOpen = false,
  onToggleTimeline = null
}) {
  const internalControllerRef = useRef(null);
  const lastExternalHashRef = useRef('');
  const onConfigChangeRef = useRef(onAudioConfigChange);
  onConfigChangeRef.current = onAudioConfigChange;

  const resizeStartRef = useRef(null);
  const [dockHeight, setDockHeight] = useState(310);
  const [selectedTrackId, setSelectedTrackId] = useState(null);
  const [rightPaneTab, setRightPaneTab] = useState('library'); // 'library' | 'inspector' | 'lifecycle'
  const [statusBanner, setStatusBanner] = useState({ type: '', message: '' });

  // Always reuse shared controllerRef if already created, or create and register it
  if (!internalControllerRef.current) {
    if (controllerRef?.current) {
      internalControllerRef.current = controllerRef.current;
    } else {
      internalControllerRef.current = new AudioEngineController(audioConfig, {
        onConfigChange: (nextCfg) => {
          try {
            lastExternalHashRef.current = JSON.stringify(nextCfg);
          } catch {
            /* ignore */
          }
          if (typeof onConfigChangeRef.current === 'function') {
            onConfigChangeRef.current(nextCfg);
          }
        }
      });
      if (controllerRef && typeof controllerRef === 'object') {
        controllerRef.current = internalControllerRef.current;
      }
    }
  }

  const controller = internalControllerRef.current;
  const [snapshot, setSnapshot] = useState(() => controller.getSnapshot());

  // Subscribe to headless controller state
  useEffect(() => {
    if (controllerRef && typeof controllerRef === 'object') {
      controllerRef.current = controller;
    }
    const unsub = controller.subscribe((nextSnap) => {
      setSnapshot(nextSnap);
    });
    return () => {
      unsub();
    };
  }, [controller, controllerRef]);

  // Cleanly dispose controller on full unmount of ARTest
  useEffect(() => {
    return () => {
      controller.dispose();
      if (controllerRef && controllerRef.current === controller) {
        controllerRef.current = null;
      }
    };
  }, [controller, controllerRef]);

  // Sync external audioConfig updates (Firestore batch load, Undo/Redo, sidebar edits)
  useEffect(() => {
    if (!audioConfig) return;
    let incomingHash = '';
    try {
      incomingHash = JSON.stringify(audioConfig);
    } catch {
      return;
    }
    if (incomingHash && incomingHash !== lastExternalHashRef.current) {
      lastExternalHashRef.current = incomingHash;
      controller.loadConfig(audioConfig, { notifyHost: false });
    }
  }, [audioConfig, controller]);

  // Drag-to-resize dock height
  useEffect(() => {
    const handlePointerMove = (e) => {
      if (!resizeStartRef.current) return;
      const delta = resizeStartRef.current.startY - e.clientY;
      const nextH = Math.min(540, Math.max(210, resizeStartRef.current.startH + delta));
      setDockHeight(nextH);
    };
    const handlePointerUp = () => {
      resizeStartRef.current = null;
    };
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, []);

  if (!isOpen) return null;

  const tracks = snapshot.config.tracks || [];
  const selectedTrack = tracks.find((t) => t.id === selectedTrackId) || tracks[0] || null;

  const showBanner = (message, type = 'info') => {
    setStatusBanner({ type, message });
    setTimeout(() => setStatusBanner({ type: '', message: '' }), 4200);
  };

  const handleBounce = async () => {
    const res = await controller.bounceAndSave(batchId || `studio44_${Date.now()}`);
    if (res.ok) {
      showBanner(
        `Bounced ${res.data.durationSec}s stereo WAV stem & audio-manifest.json to Firebase Storage.`,
        'info'
      );
    } else {
      showBanner(res.error || 'Could not bounce WAV stem.', 'error');
    }
  };

  const handleAddTrack = (spec) => {
    const res = controller.addTrack(spec);
    if (res.ok) {
      setSelectedTrackId(res.data.id);
      showBanner(`Added "${res.data.name}" to your spatial score.`);
    }
  };

  const handleLoadCadence = (cadenceId) => {
    const res = controller.loadCadencePreset(cadenceId);
    if (res.ok) {
      showBanner(`Loaded "${res.data.projectTitle}" (${res.data.bpm} BPM).`);
    }
  };

  const handleLoadProgression = (progId) => {
    const res = controller.loadChordProgression(progId);
    if (res.ok) {
      setSelectedTrackId(res.data.id);
      showBanner(`Added "${res.data.name}" progression track.`);
    }
  };

  return (
    <div
      style={{ height: `${dockHeight}px` }}
      className="pointer-events-auto absolute bottom-0 left-0 right-0 z-35 bg-[#070b14]/97 border-t border-cyan-500/45 backdrop-blur-md flex flex-col shadow-2xl select-none text-neutral-200"
      aria-label="Studio 44 Audio Independent Pane"
    >
      {/* Top Drag Resize Handle */}
      <div
        onPointerDown={(e) => {
          resizeStartRef.current = { startY: e.clientY, startH: dockHeight };
        }}
        className="h-1.5 w-full cursor-ns-resize bg-neutral-900 hover:bg-cyan-500/60 transition-colors flex items-center justify-center shrink-0"
        title="Drag to resize Studio 44 Audio pane height"
      >
        <div className="w-12 h-0.5 rounded-full bg-cyan-500/50" />
      </div>

      {/* Independent Dock Header Strip */}
      <div className="px-3 py-1.5 bg-[#0b101c] border-b border-cyan-500/20 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="material-symbols-outlined text-base text-cyan-400">graphic_eq</span>
          <span className="font-bold text-xs uppercase tracking-wider text-white">
            Studio 44 Audio
          </span>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-400/30">
            {snapshot.config.bpm} BPM • {tracks.length} Track{tracks.length === 1 ? '' : 's'}
          </span>
          <button
            type="button"
            onClick={() => controller.setTransport({ enabled: !snapshot.config.enabled })}
            className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border cursor-pointer ${
              snapshot.config.enabled
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                : 'bg-neutral-800 text-neutral-400 border-neutral-700'
            }`}
          >
            {snapshot.config.enabled ? 'ACTIVE' : 'BYPASSED'}
          </button>
          {statusBanner.message && (
            <span
              className={`text-[10px] font-mono px-2 py-0.5 rounded border truncate max-w-[320px] ${
                statusBanner.type === 'error'
                  ? 'bg-red-950/70 text-red-200 border-red-500/40'
                  : 'bg-cyan-950/70 text-cyan-200 border-cyan-500/40'
              }`}
            >
              {statusBanner.message}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {typeof onToggleTimeline === 'function' && (
            <button
              type="button"
              onClick={() => {
                onToggleOpen?.(false);
                onToggleTimeline(true);
              }}
              className="px-2.5 py-1 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/35 border border-indigo-400/40 text-indigo-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
              title="Switch to Animation Timeline Dock"
            >
              <span className="material-symbols-outlined text-xs">movie_edit</span>
              <span>{isTimelineOpen ? 'Timeline' : 'Open Timeline'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onToggleOpen?.(false)}
            className="p-1 rounded-lg hover:bg-neutral-800 text-neutral-400 hover:text-white cursor-pointer"
            title="Collapse Studio 44 Audio Pane"
            aria-label="Collapse Studio 44 Audio Pane"
          >
            <span className="material-symbols-outlined text-base">expand_more</span>
          </button>
        </div>
      </div>

      {/* Wide Two-Column Independent DAW Body */}
      <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Left/Center Column (7 cols): Transport + Multi-Track Step Sequencer */}
        <div className="lg:col-span-7 overflow-y-auto p-3 space-y-2.5 border-b lg:border-b-0 lg:border-r border-white/10">
          <TransportBar
            config={snapshot.config}
            isPlaying={snapshot.isPlaying}
            isBouncing={snapshot.isBouncing}
            canUndo={snapshot.canUndo}
            canRedo={snapshot.canRedo}
            onPlayToggle={() => (snapshot.isPlaying ? controller.pause() : controller.play())}
            onStop={() => controller.stop()}
            onTransportChange={(patch) => controller.setTransport(patch)}
            onMasterFxChange={(patch) => controller.updateMasterFx(patch)}
            onUndo={() => controller.undo()}
            onRedo={() => controller.redo()}
            onBounce={handleBounce}
            batchId={batchId}
          />

          <SequencerGrid
            tracks={tracks}
            totalSteps={snapshot.config.totalSteps}
            currentStep={snapshot.currentStep}
            selectedTrackId={selectedTrack?.id || null}
            onSelectTrack={(id) => {
              setSelectedTrackId(id);
              setRightPaneTab('inspector');
            }}
            onToggleStep={(trackId, stepIdx, opts) => controller.toggleStep(trackId, stepIdx, opts)}
            onUpdateTrack={(trackId, patch) => controller.updateTrack(trackId, patch)}
            onTriggerTrack={(trackId) => controller.triggerCue(trackId)}
            onOpenLibrary={() => setRightPaneTab('library')}
          />
        </div>

        {/* Right Column (5 cols): Sound Library / Track Inspector / AR Lifecycle & FFT */}
        <div className="lg:col-span-5 overflow-y-auto p-3 space-y-2.5 bg-[#050811]/70">
          <div className="s44a-subtabs" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
            <button
              type="button"
              onClick={() => setRightPaneTab('library')}
              className={`s44a-subtab ${rightPaneTab === 'library' ? 's44a-subtab--active' : ''}`}
            >
              <span className="material-symbols-outlined text-xs">library_music</span>
              <span>Sound Library</span>
            </button>
            <button
              type="button"
              onClick={() => setRightPaneTab('inspector')}
              className={`s44a-subtab ${rightPaneTab === 'inspector' ? 's44a-subtab--active' : ''}`}
            >
              <span className="material-symbols-outlined text-xs">tune</span>
              <span>Track Mix</span>
            </button>
            <button
              type="button"
              onClick={() => setRightPaneTab('lifecycle')}
              className={`s44a-subtab ${rightPaneTab === 'lifecycle' ? 's44a-subtab--active' : ''}`}
            >
              <span className="material-symbols-outlined text-xs">spatial_audio</span>
              <span>AR &amp; FFT</span>
            </button>
          </div>

          {rightPaneTab === 'library' && (
            <SoundLibraryBrowser
              batchId={batchId}
              onAuditionPreset={(presetId) => controller.triggerCue(presetId)}
              onAddTrack={handleAddTrack}
              onLoadCadence={handleLoadCadence}
              onLoadProgression={handleLoadProgression}
            />
          )}

          {rightPaneTab === 'inspector' && (
            <TrackInspector
              track={selectedTrack}
              sceneTargets={sceneTargets}
              onUpdateTrack={(trackId, patch) => controller.updateTrack(trackId, patch)}
              onRemoveTrack={(trackId) => {
                controller.removeTrack(trackId);
                setSelectedTrackId(null);
              }}
              onTriggerTrack={(trackId) => controller.triggerCue(trackId)}
            />
          )}

          {rightPaneTab === 'lifecycle' && (
            <ARLifecyclePreviewDock
              config={snapshot.config}
              bands={snapshot.bands}
              lifecycleSimState={snapshot.lifecycleSimState}
              sceneTargets={sceneTargets}
              onSimulateFound={() => controller.simulateTargetFound()}
              onSimulateLost={() => controller.simulateTargetLost()}
              onUpdateLifecycle={(patch) => controller.updateLifecycle(patch)}
              onTriggerCue={(cueId) => controller.triggerCue(cueId)}
              onAddReactiveBinding={(spec) => controller.addReactiveBinding(spec)}
              onUpdateReactiveBinding={(id, patch) => controller.updateReactiveBinding(id, patch)}
              onRemoveReactiveBinding={(id) => controller.removeReactiveBinding(id)}
            />
          )}
        </div>
      </div>
    </div>
  );
}

AudioStudioDock.propTypes = {
  isOpen: PropTypes.bool,
  onToggleOpen: PropTypes.func,
  audioConfig: PropTypes.object,
  onAudioConfigChange: PropTypes.func,
  batchId: PropTypes.string,
  sceneTargets: PropTypes.array,
  controllerRef: PropTypes.object,
  isTimelineOpen: PropTypes.bool,
  onToggleTimeline: PropTypes.func
};
