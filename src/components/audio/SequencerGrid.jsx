import PropTypes from 'prop-types';

export default function SequencerGrid({
  tracks,
  totalSteps,
  currentStep,
  selectedTrackId,
  onSelectTrack,
  onToggleStep,
  onUpdateTrack,
  onTriggerTrack,
  onOpenLibrary
}) {
  if (!Array.isArray(tracks) || tracks.length === 0) {
    return (
      <div className="s44a-card" style={{ alignItems: 'center', textAlign: 'center', padding: '1.5rem 1rem' }}>
        <span className="material-symbols-outlined text-3xl" style={{ color: '#67e8f9' }}>
          graphic_eq
        </span>
        <div style={{ fontWeight: 800, color: '#ffffff', fontSize: '0.82rem', textTransform: 'uppercase' }}>
          No Audio Tracks Yet
        </div>
        <p style={{ margin: 0, fontSize: '0.72rem', color: '#94a3b8', lineHeight: 1.5 }}>
          Load an instant Beat Cadence, atmospheric Soundscape, Synth progression, or spatial AR SFX cue from the Sound Library.
        </p>
        <button type="button" onClick={onOpenLibrary} className="s44a-btn s44a-btn--play">
          <span className="material-symbols-outlined text-sm">library_music</span>
          <span>Browse Sound Library</span>
        </button>
      </div>
    );
  }

  return (
    <div className="s44a-seq-list" aria-label="Multi-track step sequencer">
      <div className="s44a-row s44a-row--between" style={{ padding: '0 0.15rem' }}>
        <span className="s44a-label">
          Tracks ({tracks.length}) • Shift+Click step for Accent
        </span>
        <button type="button" onClick={onOpenLibrary} className="s44a-mini-btn">
          + Add Sound
        </button>
      </div>

      {tracks.map((track) => {
        const isSelected = track.id === selectedTrackId;
        const stepCount = Math.min(totalSteps || 16, track.stepLength || 16);
        const activePlayhead = currentStep >= 0 ? currentStep % (track.stepLength || 16) : -1;
        const stepMap = new Map((track.steps || []).map((s) => [s.index, s]));
        const isOneShot = track.binding?.mode === 'one_shot_trigger';

        return (
          <div
            key={track.id}
            className={`s44a-track-row ${isSelected ? 's44a-track-row--selected' : ''}`}
          >
            <div className="s44a-track-top">
              <button
                type="button"
                onClick={() => onSelectTrack(track.id)}
                className="s44a-track-title-btn"
                title={`Inspect ${track.name}`}
              >
                <span className={`s44a-cat-dot s44a-cat-dot--${track.category || 'drums'}`} />
                <span>{track.name}</span>
              </button>

              <div className="s44a-row" style={{ gap: '0.25rem' }}>
                <button
                  type="button"
                  onClick={() => onTriggerTrack(track.id)}
                  className="s44a-mini-btn"
                  title="Audition track sound"
                  aria-label={`Audition ${track.name}`}
                >
                  ▶
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateTrack(track.id, { muted: !track.muted })}
                  className={`s44a-mini-btn ${track.muted ? 's44a-mini-btn--mute' : ''}`}
                  title="Mute track"
                >
                  M
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateTrack(track.id, { solo: !track.solo })}
                  className={`s44a-mini-btn ${track.solo ? 's44a-mini-btn--solo' : ''}`}
                  title="Solo track"
                >
                  S
                </button>
              </div>
            </div>

            {isOneShot ? (
              <div className="s44a-row s44a-row--between" style={{ fontSize: '0.66rem', color: '#94a3b8' }}>
                <span>
                  One-Shot Cue • Trigger: <strong>{track.binding?.triggerEvent || 'interaction'}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => onTriggerTrack(track.id)}
                  className="s44a-btn"
                  style={{ minHeight: '26px', padding: '0.2rem 0.55rem' }}
                >
                  Fire Cue
                </button>
              </div>
            ) : (
              <div className="s44a-steps-scroll">
                <div
                  className="s44a-steps-grid"
                  style={{
                    gridTemplateColumns: `repeat(${Math.min(16, stepCount)}, minmax(15px, 1fr))`
                  }}
                >
                  {Array.from({ length: stepCount }, (_, idx) => {
                    const stepObj = stepMap.get(idx);
                    const isActive = Boolean(stepObj);
                    const isAccent = isActive && stepObj.velocity >= 0.95;
                    const isBeatStart = idx % 4 === 0;
                    const isPlayhead = activePlayhead === idx;

                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={(e) => {
                          if (e.shiftKey && isActive) {
                            const nextVel = isAccent ? 0.65 : 1.0;
                            onToggleStep(track.id, idx, { velocity: nextVel, forceActive: true });
                          } else {
                            onToggleStep(track.id, idx, { velocity: e.shiftKey ? 1.0 : 0.85 });
                          }
                        }}
                        aria-label={`${track.name} step ${idx + 1} ${isActive ? 'active' : 'off'}`}
                        className={[
                          's44a-step-cell',
                          isBeatStart ? 's44a-step-cell--beat' : '',
                          isActive ? 's44a-step-cell--active' : '',
                          isAccent ? 's44a-step-cell--accent' : '',
                          isPlayhead ? 's44a-step-cell--playhead' : ''
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        title={`Step ${idx + 1}${isActive ? ` • Vel ${Math.round(stepObj.velocity * 100)}%` : ''}`}
                      />
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

SequencerGrid.propTypes = {
  tracks: PropTypes.array.isRequired,
  totalSteps: PropTypes.number.isRequired,
  currentStep: PropTypes.number.isRequired,
  selectedTrackId: PropTypes.string,
  onSelectTrack: PropTypes.func.isRequired,
  onToggleStep: PropTypes.func.isRequired,
  onUpdateTrack: PropTypes.func.isRequired,
  onTriggerTrack: PropTypes.func.isRequired,
  onOpenLibrary: PropTypes.func.isRequired
};
