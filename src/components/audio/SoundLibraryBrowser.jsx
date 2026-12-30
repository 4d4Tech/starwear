import { useState, useMemo } from 'react';
import PropTypes from 'prop-types';
import {
  searchSoundLibrary,
  SOUNDSCAPE_PRESETS,
  DRUM_PRESETS,
  SYNTH_PRESETS,
  SFX_PRESETS,
  CADENCE_TEMPLATES,
  CHORD_PROGRESSIONS
} from '../../audio/soundLibrary';
import { uploadCustomAudioSample } from '../../audio/StemBouncer';

const LIB_CATEGORIES = [
  { id: 'cadences', label: 'Beats & Cadences', count: CADENCE_TEMPLATES.length },
  { id: 'soundscape', label: 'Soundscapes', count: SOUNDSCAPE_PRESETS.length },
  { id: 'drums', label: 'Drums', count: DRUM_PRESETS.length },
  { id: 'synth', label: 'Synths', count: SYNTH_PRESETS.length },
  { id: 'progressions', label: 'Chords', count: CHORD_PROGRESSIONS.length },
  { id: 'sfx', label: 'Spatial SFX', count: SFX_PRESETS.length },
  { id: 'upload', label: 'Upload Sample', count: null }
];

export default function SoundLibraryBrowser({
  batchId,
  onAuditionPreset,
  onAddTrack,
  onLoadCadence,
  onLoadProgression
}) {
  const [category, setCategory] = useState('cadences');
  const [query, setQuery] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState('');
  const [uploadError, setUploadError] = useState('');

  const items = useMemo(
    () => (category === 'upload' ? [] : searchSoundLibrary({ category, query })),
    [category, query]
  );

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadMsg('');
    setUploadError('');
    try {
      const res = await uploadCustomAudioSample(batchId, file);
      onAddTrack({
        name: res.name,
        category: 'custom',
        customSampleUrl: res.url,
        steps: [{ index: 0, velocity: 0.9, note: 'C3', probability: 1.0 }]
      });
      setUploadMsg(`Uploaded "${res.name}" and added to your sequencer.`);
    } catch (err) {
      setUploadError(err?.message || 'Sample upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  return (
    <div className="s44a-card" aria-label="Sound and Cadence Library">
      <div className="s44a-pill-bar" role="tablist" aria-label="Library categories">
        {LIB_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            role="tab"
            aria-selected={category === cat.id}
            onClick={() => setCategory(cat.id)}
            className={`s44a-pill ${category === cat.id ? 's44a-pill--active' : ''}`}
          >
            {cat.label}
            {cat.count !== null ? ` (${cat.count})` : ''}
          </button>
        ))}
      </div>

      {category !== 'upload' && (
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search presets, moods, or genres..."
          aria-label="Search sound library"
          className="s44a-input"
        />
      )}

      {category === 'upload' ? (
        <div className="s44a-field" style={{ gap: '0.6rem', padding: '0.4rem 0' }}>
          <p style={{ margin: 0, fontSize: '0.72rem', color: '#94a3b8', lineHeight: 1.5 }}>
            Upload custom <strong>.mp3</strong>, <strong>.wav</strong>, or <strong>.ogg</strong>{' '}
            audio samples (max 15 MB). Samples are stored in Firebase Storage and cached in memory
            for instant playback.
          </p>
          <label className="s44a-btn s44a-btn--play" style={{ width: 'fit-content' }}>
            <span className="material-symbols-outlined text-sm">upload_file</span>
            <span>{uploading ? 'Uploading...' : 'Choose Audio File'}</span>
            <input
              type="file"
              accept=".mp3,.wav,.ogg,audio/*"
              onChange={handleFileUpload}
              disabled={uploading}
              style={{ display: 'none' }}
            />
          </label>
          {uploadMsg && <div className="s44a-status-note">{uploadMsg}</div>}
          {uploadError && (
            <div className="s44a-status-note s44a-status-note--error">{uploadError}</div>
          )}
        </div>
      ) : (
        <div className="s44a-library-list">
          {items.length === 0 ? (
            <div style={{ padding: '1rem', textAlign: 'center', color: '#64748b', fontSize: '0.72rem' }}>
              No presets match &ldquo;{query}&rdquo;.
            </div>
          ) : (
            items.map((item) => (
              <div key={item.id} className="s44a-lib-item">
                <div style={{ minWidth: 0, flex: 1 }}>
                  <p className="s44a-lib-name">
                    {item.name}
                    {item.bpm ? (
                      <span style={{ color: '#67e8f9', marginLeft: '0.4rem', fontSize: '0.64rem' }}>
                        {item.bpm} BPM
                      </span>
                    ) : null}
                  </p>
                  <p className="s44a-lib-desc">
                    {item.chordsLabel ? `${item.chordsLabel} — ` : ''}
                    {item.description}
                  </p>
                </div>

                <div className="s44a-row" style={{ flexShrink: 0, gap: '0.3rem' }}>
                  {category === 'cadences' ? (
                    <button
                      type="button"
                      onClick={() => onLoadCadence(item.id)}
                      className="s44a-btn s44a-btn--play"
                      style={{ minHeight: '28px', padding: '0.25rem 0.55rem' }}
                    >
                      Load Cadence
                    </button>
                  ) : category === 'progressions' ? (
                    <button
                      type="button"
                      onClick={() => onLoadProgression(item.id)}
                      className="s44a-btn s44a-btn--accent"
                      style={{ minHeight: '28px', padding: '0.25rem 0.55rem' }}
                    >
                      Add Chords
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onAuditionPreset(item.id)}
                        className="s44a-btn s44a-btn--icon"
                        title={`Audition ${item.name}`}
                        aria-label={`Audition ${item.name}`}
                      >
                        <span className="material-symbols-outlined text-sm">volume_up</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onAddTrack({
                            presetId: item.id,
                            name: item.name,
                            category: item.category
                          })
                        }
                        className="s44a-btn s44a-btn--accent"
                        style={{ minHeight: '28px', padding: '0.25rem 0.55rem' }}
                      >
                        + Add
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

SoundLibraryBrowser.propTypes = {
  batchId: PropTypes.string,
  onAuditionPreset: PropTypes.func.isRequired,
  onAddTrack: PropTypes.func.isRequired,
  onLoadCadence: PropTypes.func.isRequired,
  onLoadProgression: PropTypes.func.isRequired
};
