import PropTypes from 'prop-types';
import { REACTIVE_BANDS, REACTIVE_PROPERTIES } from '../../audio/audioSchema';

export default function ARLifecyclePreviewDock({
  config,
  bands,
  lifecycleSimState,
  sceneTargets = [],
  onSimulateFound,
  onSimulateLost,
  onUpdateLifecycle,
  onTriggerCue,
  onAddReactiveBinding,
  onUpdateReactiveBinding,
  onRemoveReactiveBinding
}) {
  const bindings = Array.isArray(config.reactiveBindings) ? config.reactiveBindings : [];
  const meterItems = [
    { key: 'bass', label: 'Bass', val: bands?.bass || 0 },
    { key: 'mid', label: 'Mid', val: bands?.mid || 0 },
    { key: 'high', label: 'High', val: bands?.high || 0 },
    { key: 'rms', label: 'RMS', val: bands?.rms || 0 },
    { key: 'beatHit', label: 'Beat', val: bands?.beatHit || 0, isHit: true }
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
      {/* MindAR Lifecycle Simulator */}
      <div className="s44a-card" aria-label="AR Lifecycle Preview">
        <div className="s44a-row s44a-row--between">
          <span className="s44a-label" style={{ color: '#67e8f9' }}>
            <span>MindAR Lifecycle Simulator</span>
          </span>
          <span style={{ fontSize: '0.64rem', fontFamily: 'monospace', color: '#94a3b8' }}>
            State: <strong style={{ color: '#ffffff' }}>{lifecycleSimState.toUpperCase()}</strong>
          </span>
        </div>

        <div className="s44a-grid-2">
          <button type="button" onClick={onSimulateFound} className="s44a-btn s44a-btn--play">
            <span className="material-symbols-outlined text-sm">center_focus_strong</span>
            <span>Target Found</span>
          </button>
          <button type="button" onClick={onSimulateLost} className="s44a-btn s44a-btn--danger">
            <span className="material-symbols-outlined text-sm">visibility_off</span>
            <span>Target Lost</span>
          </button>
        </div>

        <div className="s44a-grid-2">
          <div className="s44a-field">
            <label className="s44a-label" htmlFor="s44a-fade-in">
              <span>Fade In (ms)</span>
            </label>
            <input
              id="s44a-fade-in"
              type="number"
              min="0"
              max="5000"
              step="100"
              value={config.lifecycle?.onTargetFound?.durationMs ?? 600}
              onChange={(e) =>
                onUpdateLifecycle({
                  onTargetFound: { durationMs: Number(e.target.value) }
                })
              }
              className="s44a-input"
            />
          </div>
          <div className="s44a-field">
            <label className="s44a-label" htmlFor="s44a-fade-out">
              <span>Fade Out (ms)</span>
            </label>
            <input
              id="s44a-fade-out"
              type="number"
              min="0"
              max="5000"
              step="100"
              value={config.lifecycle?.onTargetLost?.durationMs ?? 800}
              onChange={(e) =>
                onUpdateLifecycle({
                  onTargetLost: { durationMs: Number(e.target.value) }
                })
              }
              className="s44a-input"
            />
          </div>
        </div>

        <label className="s44a-row" style={{ gap: '0.4rem', fontSize: '0.7rem', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={Boolean(config.lifecycle?.autoPlayInPreview)}
            onChange={(e) =>
              onUpdateLifecycle({ autoPlayInPreview: e.target.checked })
            }
          />
          <span>Allow instant playback when unmuted in Product Preview</span>
        </label>

        {/* Quick Spatial Cue Test Strip */}
        <div className="s44a-row" style={{ gap: '0.35rem' }}>
          <button
            type="button"
            onClick={() => onTriggerCue('sfx_hologram_materialize')}
            className="s44a-mini-btn"
          >
            Test Hologram
          </button>
          <button
            type="button"
            onClick={() => onTriggerCue('sfx_diamond_sparkle')}
            className="s44a-mini-btn"
          >
            Test Sparkle
          </button>
          <button
            type="button"
            onClick={() => onTriggerCue('sfx_bass_drop')}
            className="s44a-mini-btn"
          >
            Test Bass Drop
          </button>
        </div>
      </div>

      {/* Live FFT Energy Meter */}
      <div className="s44a-card" aria-label="Live Audio FFT Energy Meter">
        <span className="s44a-label">
          <span>Real-Time FFT Audio-Reactive Meter</span>
        </span>
        <div className="s44a-fft-grid">
          {meterItems.map((m) => (
            <div key={m.key} className="s44a-fft-col">
              <div className="s44a-fft-bar-wrap">
                <div
                  className={`s44a-fft-bar ${m.isHit ? 's44a-fft-bar--hit' : ''}`}
                  style={{ height: `${Math.min(100, Math.round(m.val * 100))}%` }}
                />
              </div>
              <span className="s44a-fft-label">{m.label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Audio-Reactive Scene Bindings */}
      <div className="s44a-card" aria-label="Audio Reactive Scene Bindings">
        <div className="s44a-row s44a-row--between">
          <span className="s44a-label" style={{ color: '#a5b4fc' }}>
            <span>Audio-Reactive Scene Hooks ({bindings.length})</span>
          </span>
          <button
            type="button"
            onClick={() =>
              onAddReactiveBinding({
                band: 'bass',
                targetId: sceneTargets[0]?.key || 'model',
                property: 'emissiveIntensity',
                min: 0.2,
                max: 2.4
              })
            }
            className="s44a-mini-btn"
          >
            + Add Hook
          </button>
        </div>

        {bindings.length === 0 ? (
          <p style={{ margin: 0, fontSize: '0.68rem', color: '#94a3b8' }}>
            Bind live bass, mid, high, or beat transients to drive emissive glow, scatter shimmer,
            or scale pulses in real time.
          </p>
        ) : (
          bindings.map((b) => (
            <div
              key={b.id}
              style={{
                padding: '0.5rem',
                borderRadius: '0.6rem',
                background: 'rgba(5, 8, 17, 0.72)',
                border: '1px solid rgba(148, 163, 184, 0.16)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.4rem'
              }}
            >
              <div className="s44a-grid-2">
                <select
                  value={b.band}
                  onChange={(e) => onUpdateReactiveBinding(b.id, { band: e.target.value })}
                  className="s44a-select"
                  aria-label="Reactive frequency band"
                >
                  {REACTIVE_BANDS.map((band) => (
                    <option key={band.id} value={band.id}>
                      {band.label}
                    </option>
                  ))}
                </select>

                <select
                  value={b.property}
                  onChange={(e) => onUpdateReactiveBinding(b.id, { property: e.target.value })}
                  className="s44a-select"
                  aria-label="Reactive target property"
                >
                  {REACTIVE_PROPERTIES.map((prop) => (
                    <option key={prop.id} value={prop.id}>
                      {prop.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="s44a-row s44a-row--between">
                <select
                  value={b.targetId}
                  onChange={(e) => onUpdateReactiveBinding(b.id, { targetId: e.target.value })}
                  className="s44a-select"
                  style={{ flex: 1 }}
                  aria-label="Reactive target object"
                >
                  <option value="model">Primary 3D Model</option>
                  {sceneTargets.map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => onRemoveReactiveBinding(b.id)}
                  className="s44a-btn s44a-btn--danger s44a-btn--icon"
                  aria-label="Remove reactive hook"
                >
                  <span className="material-symbols-outlined text-xs">delete</span>
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

ARLifecyclePreviewDock.propTypes = {
  config: PropTypes.object.isRequired,
  bands: PropTypes.object.isRequired,
  lifecycleSimState: PropTypes.string.isRequired,
  sceneTargets: PropTypes.array,
  onSimulateFound: PropTypes.func.isRequired,
  onSimulateLost: PropTypes.func.isRequired,
  onUpdateLifecycle: PropTypes.func.isRequired,
  onTriggerCue: PropTypes.func.isRequired,
  onAddReactiveBinding: PropTypes.func.isRequired,
  onUpdateReactiveBinding: PropTypes.func.isRequired,
  onRemoveReactiveBinding: PropTypes.func.isRequired
};
