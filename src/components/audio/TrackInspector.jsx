import PropTypes from 'prop-types';
import { BINDING_MODES } from '../../audio/audioSchema';

export default function TrackInspector({
  track,
  sceneTargets = [],
  onUpdateTrack,
  onRemoveTrack,
  onTriggerTrack
}) {
  if (!track) {
    return (
      <div className="s44a-card" style={{ textAlign: 'center', color: '#94a3b8', padding: '1.25rem' }}>
        Select any track in the Sequencer to adjust mix levels, filter cutoff, 3D spatial anchor,
        and AR lifecycle bindings.
      </div>
    );
  }

  return (
    <div className="s44a-card" aria-label="Track Inspector">
      <div className="s44a-row s44a-row--between">
        <span className="s44a-label">
          <span>Selected Track ({track.category})</span>
        </span>
        <div className="s44a-row" style={{ gap: '0.3rem' }}>
          <button
            type="button"
            onClick={() => onTriggerTrack(track.id)}
            className="s44a-btn"
            style={{ minHeight: '26px', padding: '0.2rem 0.5rem' }}
          >
            Test
          </button>
          <button
            type="button"
            onClick={() => onRemoveTrack(track.id)}
            className="s44a-btn s44a-btn--danger"
            style={{ minHeight: '26px', padding: '0.2rem 0.5rem' }}
          >
            Delete
          </button>
        </div>
      </div>

      <div className="s44a-field">
        <label className="s44a-label" htmlFor="s44a-trk-name">
          <span>Track Name</span>
        </label>
        <input
          id="s44a-trk-name"
          type="text"
          value={track.name}
          onChange={(e) => onUpdateTrack(track.id, { name: e.target.value })}
          className="s44a-input"
        />
      </div>

      {/* Volume, Pan, Pitch */}
      <div className="s44a-grid-3">
        <div className="s44a-field">
          <label className="s44a-label" htmlFor="s44a-trk-vol">
            <span>Vol</span>
            <strong>{Math.round(track.volume * 100)}%</strong>
          </label>
          <input
            id="s44a-trk-vol"
            type="range"
            min="0"
            max="125"
            value={Math.round(track.volume * 100)}
            onChange={(e) => onUpdateTrack(track.id, { volume: Number(e.target.value) / 100 })}
            className="s44a-range"
          />
        </div>

        <div className="s44a-field">
          <label className="s44a-label" htmlFor="s44a-trk-pan">
            <span>Pan</span>
            <strong>{track.pan === 0 ? 'C' : track.pan < 0 ? `L${Math.round(-track.pan * 100)}` : `R${Math.round(track.pan * 100)}`}</strong>
          </label>
          <input
            id="s44a-trk-pan"
            type="range"
            min="-100"
            max="100"
            value={Math.round(track.pan * 100)}
            onChange={(e) => onUpdateTrack(track.id, { pan: Number(e.target.value) / 100 })}
            className="s44a-range"
          />
        </div>

        <div className="s44a-field">
          <label className="s44a-label" htmlFor="s44a-trk-pitch">
            <span>Pitch</span>
            <strong>{track.pitchSemitones > 0 ? `+${track.pitchSemitones}` : track.pitchSemitones} st</strong>
          </label>
          <input
            id="s44a-trk-pitch"
            type="range"
            min="-12"
            max="12"
            step="1"
            value={track.pitchSemitones}
            onChange={(e) => onUpdateTrack(track.id, { pitchSemitones: Number(e.target.value) })}
            className="s44a-range"
          />
        </div>
      </div>

      {/* Filter & FX Sends */}
      <div className="s44a-grid-2">
        <div className="s44a-field">
          <label className="s44a-label" htmlFor="s44a-trk-cut">
            <span>LP Filter</span>
            <strong>{track.filterCutoffHz} Hz</strong>
          </label>
          <input
            id="s44a-trk-cut"
            type="range"
            min="120"
            max="18000"
            step="40"
            value={track.filterCutoffHz}
            onChange={(e) => onUpdateTrack(track.id, { filterCutoffHz: Number(e.target.value) })}
            className="s44a-range"
          />
        </div>

        <div className="s44a-field">
          <label className="s44a-label" htmlFor="s44a-trk-res">
            <span>Resonance Q</span>
            <strong>{Number(track.filterResonance).toFixed(1)}</strong>
          </label>
          <input
            id="s44a-trk-res"
            type="range"
            min="0.5"
            max="14"
            step="0.5"
            value={track.filterResonance}
            onChange={(e) => onUpdateTrack(track.id, { filterResonance: Number(e.target.value) })}
            className="s44a-range"
          />
        </div>
      </div>

      <div className="s44a-grid-3">
        <div className="s44a-field">
          <label className="s44a-label" htmlFor="s44a-trk-rev">
            <span>Reverb</span>
            <strong>{Math.round(track.reverbSend * 100)}%</strong>
          </label>
          <input
            id="s44a-trk-rev"
            type="range"
            min="0"
            max="100"
            value={Math.round(track.reverbSend * 100)}
            onChange={(e) => onUpdateTrack(track.id, { reverbSend: Number(e.target.value) / 100 })}
            className="s44a-range"
          />
        </div>

        <div className="s44a-field">
          <label className="s44a-label" htmlFor="s44a-trk-dly">
            <span>Delay</span>
            <strong>{Math.round(track.delaySend * 100)}%</strong>
          </label>
          <input
            id="s44a-trk-dly"
            type="range"
            min="0"
            max="100"
            value={Math.round(track.delaySend * 100)}
            onChange={(e) => onUpdateTrack(track.id, { delaySend: Number(e.target.value) / 100 })}
            className="s44a-range"
          />
        </div>

        <div className="s44a-field">
          <label className="s44a-label" htmlFor="s44a-trk-len">
            <span>Step Len</span>
            <strong>{track.stepLength}</strong>
          </label>
          <input
            id="s44a-trk-len"
            type="number"
            min="4"
            max="64"
            value={track.stepLength}
            onChange={(e) => onUpdateTrack(track.id, { stepLength: Number(e.target.value) })}
            className="s44a-input"
          />
        </div>
      </div>

      {/* AR Binding Mode */}
      <div className="s44a-grid-2">
        <div className="s44a-field">
          <label className="s44a-label" htmlFor="s44a-trk-mode">
            <span>AR Playback Mode</span>
          </label>
          <select
            id="s44a-trk-mode"
            value={track.binding?.mode || 'lifecycle_loop'}
            onChange={(e) =>
              onUpdateTrack(track.id, {
                binding: { mode: e.target.value }
              })
            }
            className="s44a-select"
          >
            {BINDING_MODES.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </div>

        <div className="s44a-field">
          <label className="s44a-label" htmlFor="s44a-trk-cue">
            <span>Interaction Cue ID</span>
          </label>
          <input
            id="s44a-trk-cue"
            type="text"
            placeholder="e.g. sfx_diamond_sparkle"
            value={track.binding?.interactionCueId || ''}
            onChange={(e) =>
              onUpdateTrack(track.id, {
                binding: { interactionCueId: e.target.value }
              })
            }
            className="s44a-input"
          />
        </div>
      </div>

      {/* 3D Spatial Audio Anchor */}
      <div
        className="s44a-field"
        style={{
          padding: '0.55rem',
          borderRadius: '0.65rem',
          background: 'rgba(5, 8, 17, 0.72)',
          border: '1px solid rgba(34, 211, 238, 0.2)',
          gap: '0.5rem'
        }}
      >
        <div className="s44a-row s44a-row--between">
          <span className="s44a-label" style={{ color: '#67e8f9' }}>
            <span>3D Spatial Audio Anchor</span>
          </span>
          <label className="s44a-row" style={{ gap: '0.3rem', fontSize: '0.68rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={Boolean(track.spatial?.enabled)}
              onChange={(e) =>
                onUpdateTrack(track.id, { spatial: { enabled: e.target.checked } })
              }
            />
            <span>Positional 3D</span>
          </label>
        </div>

        {track.spatial?.enabled && (
          <>
            <div className="s44a-field">
              <label className="s44a-label" htmlFor="s44a-trk-anchor">
                <span>Anchor Target Object / Group</span>
              </label>
              <select
                id="s44a-trk-anchor"
                value={track.spatial?.anchorTargetId || ''}
                onChange={(e) =>
                  onUpdateTrack(track.id, {
                    spatial: { anchorTargetId: e.target.value || null }
                  })
                }
                className="s44a-select"
              >
                <option value="">Primary 3D Model</option>
                {sceneTargets.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="s44a-grid-3">
              <div className="s44a-field">
                <label className="s44a-label" htmlFor="s44a-ref-dist">
                  <span>Ref Dist</span>
                </label>
                <input
                  id="s44a-ref-dist"
                  type="number"
                  step="0.2"
                  min="0.1"
                  max="20"
                  value={track.spatial?.refDistance ?? 1.0}
                  onChange={(e) =>
                    onUpdateTrack(track.id, {
                      spatial: { refDistance: Number(e.target.value) }
                    })
                  }
                  className="s44a-input"
                />
              </div>
              <div className="s44a-field">
                <label className="s44a-label" htmlFor="s44a-max-dist">
                  <span>Max Dist</span>
                </label>
                <input
                  id="s44a-max-dist"
                  type="number"
                  step="1"
                  min="1"
                  max="100"
                  value={track.spatial?.maxDistance ?? 12.0}
                  onChange={(e) =>
                    onUpdateTrack(track.id, {
                      spatial: { maxDistance: Number(e.target.value) }
                    })
                  }
                  className="s44a-input"
                />
              </div>
              <div className="s44a-field">
                <label className="s44a-label" htmlFor="s44a-rolloff">
                  <span>Rolloff</span>
                </label>
                <input
                  id="s44a-rolloff"
                  type="number"
                  step="0.1"
                  min="0.1"
                  max="5"
                  value={track.spatial?.rolloffFactor ?? 1.2}
                  onChange={(e) =>
                    onUpdateTrack(track.id, {
                      spatial: { rolloffFactor: Number(e.target.value) }
                    })
                  }
                  className="s44a-input"
                />
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

TrackInspector.propTypes = {
  track: PropTypes.object,
  sceneTargets: PropTypes.array,
  onUpdateTrack: PropTypes.func.isRequired,
  onRemoveTrack: PropTypes.func.isRequired,
  onTriggerTrack: PropTypes.func.isRequired
};
