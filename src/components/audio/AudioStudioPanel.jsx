import { useState, useEffect, useRef } from 'react';
import PropTypes from 'prop-types';
import { AudioEngineController } from '../../audio/AudioEngineController';
import TransportBar from './TransportBar';
import SequencerGrid from './SequencerGrid';
import SoundLibraryBrowser from './SoundLibraryBrowser';
import TrackInspector from './TrackInspector';
import ARLifecyclePreviewDock from './ARLifecyclePreviewDock';
import './AudioStudioPanel.css';

export default function AudioStudioPanel({
  audioConfig,
  onAudioConfigChange,
  batchId = '',
  sceneTargets = [],
  controllerRef = null,
  onLiveFftBands = null,
  onOpenAudioDock = null
}) {
  const internalControllerRef = useRef(null);
  const ownsControllerRef = useRef(false);
  const lastExternalHashRef = useRef('');
  const onConfigChangeRef = useRef(onAudioConfigChange);
  onConfigChangeRef.current = onAudioConfigChange;

  if (!internalControllerRef.current) {
    if (controllerRef?.current) {
      internalControllerRef.current = controllerRef.current;
      ownsControllerRef.current = false;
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
      ownsControllerRef.current = true;
    }
  }

  const controller = internalControllerRef.current;

  const [snapshot, setSnapshot] = useState(() => controller.getSnapshot());
  const [subView, setSubView] = useState('sequencer'); // 'sequencer' | 'library' | 'inspector' | 'lifecycle'
  const [selectedTrackId, setSelectedTrackId] = useState(null);
  const [statusBanner, setStatusBanner] = useState({ type: '', message: '' });

  // Expose headless AudioEngineController ref to parent (for future arSceneApi.js binding)
  useEffect(() => {
    if (controllerRef && typeof controllerRef === 'object' && !controllerRef.current) {
      controllerRef.current = controller;
    }
    return () => {
      if (ownsControllerRef.current && controllerRef && controllerRef.current === controller) {
        controllerRef.current = null;
      }
    };
  }, [controller, controllerRef]);

  // Subscribe to headless controller snapshots
  useEffect(() => {
    const unsub = controller.subscribe((nextSnap) => {
      setSnapshot(nextSnap);
      if (typeof onLiveFftBands === 'function') {
        onLiveFftBands(nextSnap.bands);
      }
    });
    return () => {
      unsub();
    };
  }, [controller, onLiveFftBands]);

  // Dispose only if this sidebar panel created its own controller (when Dock owns it, keep playing!)
  useEffect(() => {
    return () => {
      if (ownsControllerRef.current) {
        controller.dispose();
      }
    };
  }, [controller]);

  // Hydrate controller whenever batch loads external audioConfig from Firestore or Undo/Redo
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

  const tracks = snapshot.config.tracks || [];
  const selectedTrack = tracks.find((t) => t.id === selectedTrackId) || tracks[0] || null;

  const showBanner = (message, type = 'info') => {
    setStatusBanner({ type, message });
    setTimeout(() => setStatusBanner({ type: '', message: '' }), 4500);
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
      setSubView('sequencer');
      showBanner(`Loaded "${res.data.projectTitle}" (${res.data.bpm} BPM).`);
    }
  };

  const handleLoadProgression = (progId) => {
    const res = controller.loadChordProgression(progId);
    if (res.ok) {
      setSelectedTrackId(res.data.id);
      setSubView('sequencer');
      showBanner(`Added "${res.data.name}" progression track.`);
    }
  };

  return (
    <div className="s44a-root" aria-label="Studio 44 Audio Design Engine">
      {/* Header */}
      <div className="s44a-header">
        <div className="s44a-brand">
          <div className="s44a-brand-icon">
            <span className="material-symbols-outlined text-base">graphic_eq</span>
          </div>
          <div>
            <h3 className="s44a-title">Studio 44 Audio</h3>
            <p className="s44a-subtitle">
              {snapshot.config.projectTitle} • {tracks.length} Track{tracks.length === 1 ? '' : 's'}
            </p>
          </div>
        </div>

        <div className="s44a-row" style={{ gap: '0.35rem' }}>
          {typeof onOpenAudioDock === 'function' && (
            <button
              type="button"
              onClick={onOpenAudioDock}
              className="s44a-btn s44a-btn--accent"
              style={{ minHeight: '26px', padding: '0.2rem 0.5rem' }}
              title="Open wide independent Studio 44 Audio bottom pane"
            >
              <span className="material-symbols-outlined text-xs">dock_to_bottom</span>
              <span>Dock</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => controller.setTransport({ enabled: !snapshot.config.enabled })}
            className={`s44a-enable-toggle ${
              snapshot.config.enabled ? 's44a-enable-toggle--on' : ''
            }`}
          >
            <span>{snapshot.config.enabled ? 'Active' : 'Bypassed'}</span>
          </button>
        </div>
      </div>

      {statusBanner.message && (
        <div
          className={`s44a-status-note ${
            statusBanner.type === 'error' ? 's44a-status-note--error' : ''
          }`}
          role="status"
        >
          {statusBanner.message}
        </div>
      )}

      {/* Transport Bar */}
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

      {/* Sub-Navigation */}
      <div className="s44a-subtabs" role="tablist" aria-label="Audio Studio views">
        <button
          type="button"
          role="tab"
          aria-selected={subView === 'sequencer'}
          onClick={() => setSubView('sequencer')}
          className={`s44a-subtab ${subView === 'sequencer' ? 's44a-subtab--active' : ''}`}
        >
          <span className="material-symbols-outlined text-xs">grid_view</span>
          <span>Seq</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subView === 'library'}
          onClick={() => setSubView('library')}
          className={`s44a-subtab ${subView === 'library' ? 's44a-subtab--active' : ''}`}
        >
          <span className="material-symbols-outlined text-xs">library_music</span>
          <span>Library</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subView === 'inspector'}
          onClick={() => setSubView('inspector')}
          className={`s44a-subtab ${subView === 'inspector' ? 's44a-subtab--active' : ''}`}
        >
          <span className="material-symbols-outlined text-xs">tune</span>
          <span>Track</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subView === 'lifecycle'}
          onClick={() => setSubView('lifecycle')}
          className={`s44a-subtab ${subView === 'lifecycle' ? 's44a-subtab--active' : ''}`}
        >
          <span className="material-symbols-outlined text-xs">spatial_audio</span>
          <span>AR &amp; FX</span>
        </button>
      </div>

      {/* Active Sub-View */}
      {subView === 'sequencer' && (
        <SequencerGrid
          tracks={tracks}
          totalSteps={snapshot.config.totalSteps}
          currentStep={snapshot.currentStep}
          selectedTrackId={selectedTrack?.id || null}
          onSelectTrack={(id) => {
            setSelectedTrackId(id);
            setSubView('inspector');
          }}
          onToggleStep={(trackId, stepIdx, opts) => controller.toggleStep(trackId, stepIdx, opts)}
          onUpdateTrack={(trackId, patch) => controller.updateTrack(trackId, patch)}
          onTriggerTrack={(trackId) => controller.triggerCue(trackId)}
          onOpenLibrary={() => setSubView('library')}
        />
      )}

      {subView === 'library' && (
        <SoundLibraryBrowser
          batchId={batchId}
          onAuditionPreset={(presetId) => controller.triggerCue(presetId)}
          onAddTrack={handleAddTrack}
          onLoadCadence={handleLoadCadence}
          onLoadProgression={handleLoadProgression}
        />
      )}

      {subView === 'inspector' && (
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

      {subView === 'lifecycle' && (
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
  );
}

AudioStudioPanel.propTypes = {
  audioConfig: PropTypes.object,
  onAudioConfigChange: PropTypes.func,
  batchId: PropTypes.string,
  sceneTargets: PropTypes.array,
  controllerRef: PropTypes.object,
  onLiveFftBands: PropTypes.func,
  onOpenAudioDock: PropTypes.func
};
