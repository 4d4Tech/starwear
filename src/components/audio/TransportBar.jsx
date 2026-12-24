import PropTypes from 'prop-types';
import {
  MUSICAL_KEYS,
  MUSICAL_SCALES,
  SUPPORTED_STEP_COUNTS
} from '../../audio/audioSchema';

export default function TransportBar({
  config,
  isPlaying,
  isBouncing,
  canUndo,
  canRedo,
  onPlayToggle,
  onStop,
  onTransportChange,
  onMasterFxChange,
  onUndo,
  onRedo,
  onBounce,
  batchId
}) {
  const swingPct = Math.round((config.swing || 0) * 100);
  const volPct = Math.round((config.masterVolume ?? 0.82) * 100);

  return (
    <div className="s44a-card" aria-label="Audio Transport Controls">
      <div className="s44a-row s44a-row--between">
        <div className="s44a-row">
          <button
            type="button"
            onClick={onPlayToggle}
            className={`s44a-btn ${isPlaying ? 's44a-btn--playing' : 's44a-btn--play'}`}
            aria-label={isPlaying ? 'Pause audio sequencer' : 'Play audio sequencer'}
          >
            <span className="material-symbols-outlined text-sm">
              {isPlaying ? 'pause' : 'play_arrow'}
            </span>
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>

          <button
            type="button"
            onClick={onStop}
            className="s44a-btn"
            aria-label="Stop audio sequencer"
          >
            <span className="material-symbols-outlined text-sm">stop</span>
          </button>

          <button
            type="button"
            onClick={() => onTransportChange({ loop: !config.loop })}
            className={`s44a-btn ${config.loop ? 's44a-btn--accent' : ''}`}
            title="Toggle loop playback"
          >
            <span className="material-symbols-outlined text-sm">repeat</span>
          </button>
        </div>

        <div className="s44a-row">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            className="s44a-btn s44a-btn--icon"
            title="Undo audio change"
            aria-label="Undo audio change"
          >
            <span className="material-symbols-outlined text-sm">undo</span>
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            className="s44a-btn s44a-btn--icon"
            title="Redo audio change"
            aria-label="Redo audio change"
          >
            <span className="material-symbols-outlined text-sm">redo</span>
          </button>
          <button
            type="button"
            onClick={onBounce}
            disabled={isBouncing || config.tracks.length === 0}
            className="s44a-btn s44a-btn--accent"
            title={
              batchId
                ? 'Render WAV loop stem and upload to Firebase Storage'
                : 'Render WAV loop stem'
            }
          >
            <span className="material-symbols-outlined text-sm">
              {isBouncing ? 'progress_activity' : 'album'}
            </span>
            <span>{isBouncing ? 'Bouncing...' : 'Bounce WAV'}</span>
          </button>
        </div>
      </div>

      {/* BPM, Swing, Steps */}
      <div className="s44a-grid-3">
        <div className="s44a-field">
          <label className="s44a-label" htmlFor="s44a-bpm">
            <span>BPM</span>
            <strong>{config.bpm}</strong>
          </label>
          <input
            id="s44a-bpm"
            type="range"
            min="50"
            max="200"
            step="1"
            value={config.bpm}
            onChange={(e) => onTransportChange({ bpm: Number(e.target.value) })}
            className="s44a-range"
          />
        </div>

        <div className="s44a-field">
          <label className="s44a-label" htmlFor="s44a-swing">
            <span>Swing</span>
            <strong>{swingPct}%</strong>
          </label>
          <input
            id="s44a-swing"
            type="range"
            min="0"
            max="75"
            step="1"
            value={swingPct}
            onChange={(e) => onTransportChange({ swing: Number(e.target.value) / 100 })}
            className="s44a-range"
          />
        </div>

        <div className="s44a-field">
          <label className="s44a-label" htmlFor="s44a-steps">
            <span>Steps</span>
          </label>
          <select
            id="s44a-steps"
            value={config.totalSteps}
            onChange={(e) => onTransportChange({ totalSteps: Number(e.target.value) })}
            className="s44a-select"
          >
            {SUPPORTED_STEP_COUNTS.map((cnt) => (
              <option key={cnt} value={cnt}>
                {cnt} Steps
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Master Vol, Key, Scale, Reverb/Delay */}
      <div className="s44a-grid-3">
        <div className="s44a-field">
          <label className="s44a-label" htmlFor="s44a-vol">
            <span>Master</span>
            <strong>{volPct}%</strong>
          </label>
          <input
            id="s44a-vol"
            type="range"
            min="0"
            max="120"
            step="1"
            value={volPct}
            onChange={(e) => onTransportChange({ masterVolume: Number(e.target.value) / 100 })}
            className="s44a-range"
          />
        </div>

        <div className="s44a-field">
          <label className="s44a-label" htmlFor="s44a-rev">
            <span>Reverb</span>
            <strong>{Math.round((config.masterFx?.reverbMix ?? 0.25) * 100)}%</strong>
          </label>
          <input
            id="s44a-rev"
            type="range"
            min="0"
            max="100"
            step="1"
            value={Math.round((config.masterFx?.reverbMix ?? 0.25) * 100)}
            onChange={(e) => onMasterFxChange({ reverbMix: Number(e.target.value) / 100 })}
            className="s44a-range"
          />
        </div>

        <div className="s44a-field">
          <label className="s44a-label" htmlFor="s44a-dly">
            <span>Delay</span>
            <strong>{Math.round((config.masterFx?.delayMix ?? 0.15) * 100)}%</strong>
          </label>
          <input
            id="s44a-dly"
            type="range"
            min="0"
            max="100"
            step="1"
            value={Math.round((config.masterFx?.delayMix ?? 0.15) * 100)}
            onChange={(e) => onMasterFxChange({ delayMix: Number(e.target.value) / 100 })}
            className="s44a-range"
          />
        </div>
      </div>

      <div className="s44a-grid-2">
        <div className="s44a-field">
          <label className="s44a-label" htmlFor="s44a-key">
            <span>Key</span>
          </label>
          <select
            id="s44a-key"
            value={config.key}
            onChange={(e) => onTransportChange({ key: e.target.value })}
            className="s44a-select"
          >
            {MUSICAL_KEYS.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </div>

        <div className="s44a-field">
          <label className="s44a-label" htmlFor="s44a-scale">
            <span>Scale</span>
          </label>
          <select
            id="s44a-scale"
            value={config.scale}
            onChange={(e) => onTransportChange({ scale: e.target.value })}
            className="s44a-select"
          >
            {MUSICAL_SCALES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {config.bouncedStems?.masterMixUrl && (
        <div className="s44a-status-note">
          WAV stem ready ({config.bouncedStems.durationSec}s) • Linked for fast mobile AR playback.
        </div>
      )}
    </div>
  );
}

TransportBar.propTypes = {
  config: PropTypes.object.isRequired,
  isPlaying: PropTypes.bool.isRequired,
  isBouncing: PropTypes.bool.isRequired,
  canUndo: PropTypes.bool.isRequired,
  canRedo: PropTypes.bool.isRequired,
  onPlayToggle: PropTypes.func.isRequired,
  onStop: PropTypes.func.isRequired,
  onTransportChange: PropTypes.func.isRequired,
  onMasterFxChange: PropTypes.func.isRequired,
  onUndo: PropTypes.func.isRequired,
  onRedo: PropTypes.func.isRequired,
  onBounce: PropTypes.func.isRequired,
  batchId: PropTypes.string
};
