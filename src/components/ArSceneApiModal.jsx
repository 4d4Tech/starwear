/* eslint-disable react/prop-types */
// src/components/ArSceneApiModal.jsx
import { useState, useEffect, useMemo } from 'react';
import {
  parseArSceneInput,
  validateArSceneInput,
  normalizeAudioConfig,
  normalizeAnimationsConfig,
  importAudioToController,
  importAnimationsToTimeline,
  BUILTIN_API_PRESETS,
  AR_SCENE_API_VERSION,
  SAMPLE_AUDIO_API_PAYLOAD,
  SAMPLE_ANIMATIONS_API_PAYLOAD,
  GEMINI_AUDIO_SEQUENCER_PROMPT,
  GEMINI_ANIMATION_TIMELINE_PROMPT
} from '../utils/arSceneApi';

const MODAL_TABS = [
  { id: 'scene', label: 'Full Scene API', icon: 'view_in_ar', accent: 'emerald' },
  { id: 'audio', label: 'Audio Sequencer API', icon: 'graphic_eq', accent: 'violet' },
  { id: 'animations', label: 'Animation Timeline API', icon: 'movie_edit', accent: 'sky' }
];

export default function ArSceneApiModal({
  isOpen,
  onClose,
  onApplyScene,
  onExportCurrentScene,
  onApplyAudio,
  onApplyAnimations,
  audioController = null,
  animationManager = null
}) {
  const [activeTab, setActiveTab] = useState('scene'); // 'scene' | 'audio' | 'animations'

  // Full Scene API state
  const [inputText, setInputText] = useState('');
  const [mode, setMode] = useState('replace'); // 'replace' | 'append'

  // Audio Sequencer API state
  const [audioText, setAudioText] = useState('');
  const [audioMode, setAudioMode] = useState('replace'); // 'replace' | 'merge'
  const [audioBuildReport, setAudioBuildReport] = useState(null);

  // Animation Timeline API state
  const [animText, setAnimText] = useState('');
  const [animMode, setAnimMode] = useState('replace'); // 'replace' | 'merge'
  const [animBuildReport, setAnimBuildReport] = useState(null);

  // Shared banner & copy feedback
  const [statusMessage, setStatusMessage] = useState('');
  const [copiedId, setCopiedId] = useState('');

  // Seed default samples on first open
  useEffect(() => {
    if (!isOpen) return;
    if (!inputText.trim() && BUILTIN_API_PRESETS.length > 0) {
      setInputText(JSON.stringify(BUILTIN_API_PRESETS[0].payload, null, 2));
    }
    if (!audioText.trim()) {
      setAudioText(JSON.stringify(SAMPLE_AUDIO_API_PAYLOAD, null, 2));
    }
    if (!animText.trim()) {
      setAnimText(JSON.stringify(SAMPLE_ANIMATIONS_API_PAYLOAD, null, 2));
    }
  }, [isOpen, inputText, audioText, animText]);

  const showNotice = (msg, durationMs = 3500) => {
    setStatusMessage(msg);
    setTimeout(() => {
      setStatusMessage((prev) => (prev === msg ? '' : prev));
    }, durationMs);
  };

  const copyPromptText = async (text, id, label) => {
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedId(id);
      showNotice(`Copied ${label} to clipboard!`);
      setTimeout(() => setCopiedId((prev) => (prev === id ? '' : prev)), 2500);
    } catch {
      showNotice('Clipboard access denied. Copy the prompt from API Docs instead.', 4000);
    }
  };

  // 1. Live Full Scene parser & validator
  const parseResult = useMemo(() => {
    if (!inputText.trim()) {
      return { hasInput: false, isValid: false, error: null, warnings: [], normalizedData: null, stats: null };
    }
    try {
      const parsed = parseArSceneInput(inputText);
      const validation = validateArSceneInput(parsed);
      return {
        hasInput: true,
        isValid: validation.isValid,
        error: validation.errors.length > 0 ? validation.errors.join(', ') : null,
        warnings: validation.warnings,
        normalizedData: validation.normalizedData,
        stats: validation.stats
      };
    } catch (err) {
      return { hasInput: true, isValid: false, error: err.message, warnings: [], normalizedData: null, stats: null };
    }
  }, [inputText]);

  // 2. Live Audio Sequencer parser & validator
  const audioParseResult = useMemo(() => {
    if (!audioText.trim()) {
      return { hasInput: false, isValid: false, error: null, warnings: [], normalized: null, stats: null };
    }
    const res = normalizeAudioConfig(audioText);
    return {
      hasInput: true,
      isValid: res.isValid,
      error: res.errors.length > 0 ? res.errors.join(', ') : null,
      warnings: res.warnings,
      normalized: res,
      stats: res.stats
    };
  }, [audioText]);

  // 3. Live Animation Timeline parser & validator
  const animParseResult = useMemo(() => {
    if (!animText.trim()) {
      return { hasInput: false, isValid: false, error: null, warnings: [], normalized: null, stats: null };
    }
    const res = normalizeAnimationsConfig(animText);
    return {
      hasInput: true,
      isValid: res.isValid,
      error: res.errors.length > 0 ? res.errors.join(', ') : null,
      warnings: res.warnings,
      normalized: res,
      stats: res.stats
    };
  }, [animText]);

  if (!isOpen) return null;

  const handleSelectPreset = (presetId) => {
    const p = BUILTIN_API_PRESETS.find((item) => item.id === presetId);
    if (p) {
      setInputText(JSON.stringify(p.payload, null, 2));
      showNotice(`Loaded "${p.name}" preset.`);
    }
  };

  const handlePasteClipboard = async (targetSetter) => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        targetSetter(text);
        showNotice('Pasted from clipboard.');
      }
    } catch {
      showNotice('Clipboard access denied. Please paste manually into the editor.', 4000);
    }
  };

  const handleExportCurrent = () => {
    if (typeof onExportCurrentScene === 'function') {
      const exported = onExportCurrentScene();
      if (exported) {
        const jsonStr = JSON.stringify(exported, null, 2);
        setInputText(jsonStr);
        navigator.clipboard?.writeText(jsonStr);
        setCopiedId('export-current');
        showNotice('Exported live scene and copied API JSON to clipboard!', 4000);
        setTimeout(() => setCopiedId((prev) => (prev === 'export-current' ? '' : prev)), 3500);
      }
    }
  };

  const handleConstruct = () => {
    if (!parseResult.isValid || !parseResult.normalizedData) {
      showNotice('Please fix syntax or validation errors before constructing the scene.');
      return;
    }
    onApplyScene(parseResult.normalizedData, mode);
    onClose();
  };

  const handleBuildAudio = () => {
    if (!audioParseResult.isValid || !audioParseResult.normalized) {
      showNotice('Please fix audio JSON syntax or validation errors before building the score.');
      return;
    }
    let result = null;
    if (typeof onApplyAudio === 'function') {
      result = onApplyAudio(audioParseResult.normalized, audioMode);
    } else {
      result = importAudioToController(audioParseResult.normalized, audioController, { mode: audioMode });
    }
    if (result?.ok) {
      setAudioBuildReport(result);
      showNotice(
        `Built "${result.stats?.projectTitle || 'Audio Score'}" — ${result.stats?.tracksLoaded || 0} track(s) at ${result.stats?.bpm || 120} BPM (${result.mode} mode).`,
        5000
      );
    } else {
      showNotice(result?.errors?.join(' ') || 'Could not hydrate Studio 44 Audio Engine.', 4500);
    }
  };

  const handleBuildTimeline = () => {
    if (!animParseResult.isValid || !animParseResult.normalized) {
      showNotice('Please fix animation JSON syntax or validation errors before building the timeline.');
      return;
    }
    let result = null;
    if (typeof onApplyAnimations === 'function') {
      result = onApplyAnimations(animParseResult.normalized, animMode);
    } else {
      result = importAnimationsToTimeline(animParseResult.normalized, animationManager, { mode: animMode });
    }
    if (result?.ok) {
      setAnimBuildReport(result);
      const unmatched = result.stats?.unmatchedTargets?.length || 0;
      showNotice(
        `Built timeline: ${result.stats?.clipsLoaded || 0} clip(s) hydrated (${result.stats?.matchedTargets || 0} matched${unmatched > 0 ? `, ${unmatched} unmatched` : ''}).`,
        5000
      );
    } else {
      showNotice(result?.errors?.join(' ') || 'Could not hydrate Animation Timeline.', 4500);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/80 backdrop-blur-md animate-fadeIn">
      <div className="bg-neutral-900 border border-neutral-700/80 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden text-neutral-100">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-neutral-800 flex items-center justify-between bg-neutral-950/60">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-emerald-600 via-teal-500 to-cyan-500 flex items-center justify-center text-white shadow-lg shadow-emerald-500/20">
              <span className="material-symbols-outlined text-xl">auto_awesome</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold text-white uppercase tracking-wider">
                  AR-Test Scene Constructor API
                </h2>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold">
                  v{AR_SCENE_API_VERSION}
                </span>
              </div>
              <p className="text-xs text-neutral-400">
                Paste Gemini JSON payloads to construct 3D scenes, Studio 44 audio scores, or keyframed animation timelines.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a
              href="/admin/ar-api-docs"
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-neutral-300 hover:text-white text-xs font-semibold flex items-center gap-1 transition-all"
              title="Open full single-page API documentation for Gemini & Google NotebookLM"
            >
              <span className="material-symbols-outlined text-sm text-emerald-400">menu_book</span>
              <span>API Docs</span>
              <span className="material-symbols-outlined text-[11px] text-neutral-500">open_in_new</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close API modal"
              className="w-8 h-8 rounded-lg bg-neutral-800/80 hover:bg-neutral-700 text-neutral-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-lg">close</span>
            </button>
          </div>
        </div>

        {/* Accessible 3-Tab Switcher */}
        <div
          role="tablist"
          aria-label="Scene Constructor API Modes"
          className="px-6 pt-2.5 bg-neutral-950/70 border-b border-neutral-800 flex items-center gap-1.5 overflow-x-auto"
        >
          {MODAL_TABS.map((t) => {
            const isActive = activeTab === t.id;
            const activeClasses =
              t.id === 'audio'
                ? 'bg-violet-600/20 text-violet-200 border-violet-400'
                : t.id === 'animations'
                  ? 'bg-sky-600/20 text-sky-200 border-sky-400'
                  : 'bg-emerald-600/20 text-emerald-200 border-emerald-400';
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`api-tab-${t.id}`}
                aria-selected={isActive}
                aria-controls={`api-tabpanel-${t.id}`}
                onClick={() => setActiveTab(t.id)}
                className={`px-3.5 py-2 rounded-t-lg text-xs font-bold border-b-2 flex items-center gap-1.5 transition-all cursor-pointer shrink-0 ${
                  isActive
                    ? activeClasses
                    : 'border-transparent text-neutral-400 hover:text-neutral-200 hover:bg-neutral-900/60'
                }`}
              >
                <span className="material-symbols-outlined text-sm">{t.icon}</span>
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Status Alert if active */}
        {statusMessage && (
          <div className="px-6 py-2 bg-emerald-950/60 border-b border-emerald-500/40 text-emerald-300 text-xs flex items-center gap-2">
            <span className="material-symbols-outlined text-sm shrink-0">info</span>
            <span>{statusMessage}</span>
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB 1: FULL SCENE API                                            */}
        {/* ================================================================ */}
        {activeTab === 'scene' && (
          <div
            role="tabpanel"
            id="api-tabpanel-scene"
            aria-labelledby="api-tab-scene"
            className="flex-1 flex flex-col min-h-0"
          >
            {/* Toolbar & Preset Selector */}
            <div className="px-6 py-2.5 bg-neutral-950/40 border-b border-neutral-800/80 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-neutral-400 font-medium flex items-center gap-1">
                  <span className="material-symbols-outlined text-sm text-emerald-400">library_books</span>
                  <span>Sample Presets:</span>
                </span>
                <select
                  onChange={(e) => handleSelectPreset(e.target.value)}
                  defaultValue="ancient_tree_biome"
                  className="bg-neutral-800 border border-neutral-700 rounded-lg px-2.5 py-1 text-xs text-neutral-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
                >
                  {BUILTIN_API_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <div className="flex items-center bg-neutral-800 p-0.5 rounded-lg border border-neutral-700">
                  <button
                    type="button"
                    onClick={() => setMode('replace')}
                    className={`px-2.5 py-1 rounded text-xs font-semibold transition-all cursor-pointer ${
                      mode === 'replace'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                    title="Clears current scene elements and builds a fresh scene"
                  >
                    Replace Scene
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('append')}
                    className={`px-2.5 py-1 rounded text-xs font-semibold transition-all cursor-pointer ${
                      mode === 'append'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                    title="Appends elements into current scene without clearing"
                  >
                    Append / Merge
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => handlePasteClipboard(setInputText)}
                  className="px-2.5 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white border border-neutral-700 flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <span className="material-symbols-outlined text-xs">content_paste</span>
                  <span>Paste</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportCurrent}
                  className="px-2.5 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-teal-300 hover:text-teal-200 border border-teal-500/40 flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <span className="material-symbols-outlined text-xs">file_download</span>
                  <span>{copiedId === 'export-current' ? 'Copied Current!' : 'Export Current Scene'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setInputText('')}
                  aria-label="Clear scene input"
                  className="p-1 rounded-lg text-neutral-400 hover:text-rose-400 hover:bg-neutral-800 transition-colors cursor-pointer"
                  title="Clear input"
                >
                  <span className="material-symbols-outlined text-sm">delete_sweep</span>
                </button>
              </div>
            </div>

            <div className="flex-1 p-4 min-h-[240px] flex flex-col">
              <textarea
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder={`Paste Google Gemini JSON response or AR-Test API v1.4.0 spec here...\n\nExample:\n{\n  "ar_scene": {\n    "metadata": { "name": "Tree Scene" },\n    "shapes": [ ... ],\n    "audio": { ... },\n    "animations": { ... }\n  }\n}`}
                spellCheck={false}
                className="w-full flex-1 min-h-[220px] p-4 bg-neutral-950 border border-neutral-800 rounded-xl text-xs font-mono text-emerald-300 focus:outline-none focus:border-emerald-500/80 resize-none leading-relaxed shadow-inner"
              />
            </div>

            <div className="px-6 py-3 bg-neutral-950/80 border-t border-neutral-800 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-neutral-300 flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-sm text-cyan-400">troubleshoot</span>
                    Live Scene Specification Preview
                  </span>
                  {parseResult.hasInput && (
                    <span
                      className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold ${
                        parseResult.isValid
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                      }`}
                    >
                      {parseResult.isValid ? '✓ Valid & Ready' : '⚠ Syntax Error'}
                    </span>
                  )}
                </div>

                {parseResult.normalizedData?.metadata?.name && (
                  <span className="text-xs text-neutral-400 font-semibold truncate max-w-xs">
                    {parseResult.normalizedData.metadata.name}
                  </span>
                )}
              </div>

              {parseResult.error && (
                <div className="p-2.5 rounded-lg bg-rose-950/40 border border-rose-800/50 text-rose-300 text-xs flex items-center gap-2">
                  <span className="material-symbols-outlined text-sm shrink-0">error</span>
                  <span className="font-mono truncate">{parseResult.error}</span>
                </div>
              )}

              {parseResult.warnings.length > 0 && (
                <div className="p-2 rounded-lg bg-amber-950/40 border border-amber-800/50 text-amber-300 text-xs flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-sm shrink-0">warning</span>
                  <span className="truncate">{parseResult.warnings[0]}</span>
                </div>
              )}

              {parseResult.stats && parseResult.isValid && (
                <div className="flex items-center gap-2 flex-wrap text-[11px] font-mono">
                  <span className="px-2 py-0.5 rounded bg-cyan-950/60 border border-cyan-800/60 text-cyan-300">
                    Shapes: {parseResult.stats.shapesCount}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-800/60 text-emerald-300">
                    Scatter: {parseResult.stats.scatterLayersCount} layers ({parseResult.stats.totalScatterInstances} inst)
                  </span>
                  <span className="px-2 py-0.5 rounded bg-pink-950/60 border border-pink-800/60 text-pink-300">
                    3D Text: {parseResult.stats.textsCount}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-amber-950/60 border border-amber-800/60 text-amber-300">
                    Lights: {parseResult.stats.customLightsCount}
                  </span>
                  {parseResult.stats.hasParticles && (
                    <span className="px-2 py-0.5 rounded bg-purple-950/60 border border-purple-800/60 text-purple-300">
                      Particles: Active
                    </span>
                  )}
                  {parseResult.stats.hasPortal && (
                    <span className="px-2 py-0.5 rounded bg-indigo-950/60 border border-indigo-800/60 text-indigo-300">
                      Portal: Active
                    </span>
                  )}
                  {parseResult.stats.hasWebsite && (
                    <span className="px-2 py-0.5 rounded bg-blue-950/60 border border-blue-800/60 text-blue-300">
                      Website: Active
                    </span>
                  )}
                  {parseResult.stats.hasAudio && (
                    <span className="px-2 py-0.5 rounded bg-violet-950/60 border border-violet-700/70 text-violet-200">
                      Audio: {parseResult.stats.audioTracksCount} tracks ({parseResult.stats.audioBpm} BPM)
                    </span>
                  )}
                  {parseResult.stats.hasAnimations && (
                    <span className="px-2 py-0.5 rounded bg-sky-950/60 border border-sky-700/70 text-sky-200">
                      Timeline: {parseResult.stats.animationClipsCount} clips
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="px-6 py-4 bg-neutral-950 border-t border-neutral-800 flex items-center justify-between">
              <div className="text-[11px] text-neutral-500">
                Mode: <span className="font-semibold text-neutral-300 capitalize">{mode}</span> existing elements
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-semibold text-xs transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConstruct}
                  disabled={!parseResult.isValid}
                  className="px-5 py-2 rounded-lg bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 text-white font-bold text-xs flex items-center gap-2 shadow-lg shadow-emerald-500/20 disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer"
                >
                  <span className="material-symbols-outlined text-sm">build</span>
                  <span>Construct 3D Scene</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB 2: STUDIO 44 AUDIO SEQUENCER API                             */}
        {/* ================================================================ */}
        {activeTab === 'audio' && (
          <div
            role="tabpanel"
            id="api-tabpanel-audio"
            aria-labelledby="api-tab-audio"
            className="flex-1 flex flex-col min-h-0"
          >
            <div className="px-6 py-2.5 bg-neutral-950/40 border-b border-neutral-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <div className="flex items-center bg-neutral-800 p-0.5 rounded-lg border border-neutral-700">
                  <button
                    type="button"
                    onClick={() => setAudioMode('replace')}
                    className={`px-2.5 py-1 rounded text-xs font-semibold transition-all cursor-pointer ${
                      audioMode === 'replace'
                        ? 'bg-violet-600 text-white'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    Replace Tracks
                  </button>
                  <button
                    type="button"
                    onClick={() => setAudioMode('merge')}
                    className={`px-2.5 py-1 rounded text-xs font-semibold transition-all cursor-pointer ${
                      audioMode === 'merge'
                        ? 'bg-violet-600 text-white'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    Merge Tracks
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setAudioText(JSON.stringify(SAMPLE_AUDIO_API_PAYLOAD, null, 2));
                    setAudioBuildReport(null);
                    showNotice('Loaded Midnight Neon Drop Score sample.');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white border border-neutral-700 cursor-pointer transition-colors"
                >
                  Load Sample
                </button>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => copyPromptText(GEMINI_AUDIO_SEQUENCER_PROMPT, 'audio-prompt', 'Gemini Audio Prompt')}
                  className="px-3 py-1 rounded-lg bg-violet-600/25 hover:bg-violet-600/45 border border-violet-400/50 text-violet-200 hover:text-white font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <span className="material-symbols-outlined text-xs">
                    {copiedId === 'audio-prompt' ? 'done' : 'content_copy'}
                  </span>
                  <span>{copiedId === 'audio-prompt' ? 'Copied Audio Prompt!' : 'Copy Gemini Audio Prompt'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handlePasteClipboard(setAudioText)}
                  className="px-2.5 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white border border-neutral-700 flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <span className="material-symbols-outlined text-xs">content_paste</span>
                  <span>Paste</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAudioText('');
                    setAudioBuildReport(null);
                  }}
                  aria-label="Clear audio input"
                  className="p-1 rounded-lg text-neutral-400 hover:text-rose-400 hover:bg-neutral-800 transition-colors cursor-pointer"
                  title="Clear input"
                >
                  <span className="material-symbols-outlined text-sm">delete_sweep</span>
                </button>
              </div>
            </div>

            <div className="flex-1 p-4 min-h-[240px] flex flex-col">
              <textarea
                value={audioText}
                onChange={(e) => setAudioText(e.target.value)}
                placeholder={'Paste { "audio": { "schema": "starwear-ar-audio/v2", "bpm": 124, "tracks": [...] } } here...'}
                spellCheck={false}
                className="w-full flex-1 min-h-[220px] p-4 bg-neutral-950 border border-neutral-800 rounded-xl text-xs font-mono text-violet-200 focus:outline-none focus:border-violet-500/80 resize-none leading-relaxed shadow-inner"
              />
            </div>

            <div className="px-6 py-3 bg-neutral-950/80 border-t border-neutral-800 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-neutral-300 flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-sm text-violet-400">graphic_eq</span>
                    Studio 44 Audio Score Preview
                  </span>
                  {audioParseResult.hasInput && (
                    <span
                      className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold ${
                        audioParseResult.isValid
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                      }`}
                    >
                      {audioParseResult.isValid ? '✓ Valid v2 Score' : '⚠ Invalid Payload'}
                    </span>
                  )}
                </div>
                {audioParseResult.stats?.projectTitle && (
                  <span className="text-xs text-violet-300 font-semibold truncate max-w-xs">
                    {audioParseResult.stats.projectTitle}
                  </span>
                )}
              </div>

              {audioParseResult.error && (
                <div className="p-2.5 rounded-lg bg-rose-950/40 border border-rose-800/50 text-rose-300 text-xs flex items-center gap-2">
                  <span className="material-symbols-outlined text-sm shrink-0">error</span>
                  <span className="font-mono truncate">{audioParseResult.error}</span>
                </div>
              )}

              {audioParseResult.warnings.length > 0 && (
                <div className="p-2 rounded-lg bg-amber-950/40 border border-amber-800/50 text-amber-300 text-xs space-y-0.5">
                  {audioParseResult.warnings.slice(0, 3).map((w, i) => (
                    <div key={i} className="flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-sm shrink-0">warning</span>
                      <span className="truncate">{w}</span>
                    </div>
                  ))}
                </div>
              )}

              {audioParseResult.stats && audioParseResult.isValid && (
                <div className="flex items-center gap-2 flex-wrap text-[11px] font-mono">
                  <span className="px-2 py-0.5 rounded bg-violet-950/60 border border-violet-700/60 text-violet-200">
                    BPM: {audioParseResult.stats.bpm}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-indigo-950/60 border border-indigo-700/60 text-indigo-200">
                    Steps: {audioParseResult.stats.totalSteps}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-700/60 text-emerald-200">
                    Tracks: {audioParseResult.stats.tracksCount}
                  </span>
                  {audioParseResult.stats.sfxCuesCount > 0 && (
                    <span className="px-2 py-0.5 rounded bg-amber-950/60 border border-amber-700/60 text-amber-200">
                      Spatial SFX Cues: {audioParseResult.stats.sfxCuesCount}
                    </span>
                  )}
                  {audioParseResult.stats.reactiveBindingsCount > 0 && (
                    <span className="px-2 py-0.5 rounded bg-cyan-950/60 border border-cyan-700/60 text-cyan-200">
                      Reactive Bindings: {audioParseResult.stats.reactiveBindingsCount}
                    </span>
                  )}
                </div>
              )}

              {audioBuildReport?.ok && (
                <div className="p-2 rounded-lg bg-emerald-950/45 border border-emerald-500/40 text-emerald-200 text-xs flex items-center justify-between gap-2">
                  <span>
                    Loaded {audioBuildReport.stats.tracksLoaded} track(s) ({audioBuildReport.stats.totalTracks} total in sequencer) at {audioBuildReport.stats.bpm} BPM.
                  </span>
                  {audioBuildReport.warnings?.length > 0 && (
                    <span className="text-[10px] font-mono text-amber-300 shrink-0">
                      {audioBuildReport.warnings.length} fallback warning(s)
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="px-6 py-4 bg-neutral-950 border-t border-neutral-800 flex items-center justify-between">
              <div className="text-[11px] text-neutral-500">
                Hydrates Studio 44 sequencer directly without altering 3D scene geometry.
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-semibold text-xs transition-colors cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handleBuildAudio}
                  disabled={!audioParseResult.isValid}
                  className="px-5 py-2 rounded-lg bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 text-white font-bold text-xs flex items-center gap-2 shadow-lg shadow-violet-500/20 disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer"
                >
                  <span className="material-symbols-outlined text-sm">queue_music</span>
                  <span>Build Audio Score</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB 3: ANIMATION TIMELINE API                                    */}
        {/* ================================================================ */}
        {activeTab === 'animations' && (
          <div
            role="tabpanel"
            id="api-tabpanel-animations"
            aria-labelledby="api-tab-animations"
            className="flex-1 flex flex-col min-h-0"
          >
            <div className="px-6 py-2.5 bg-neutral-950/40 border-b border-neutral-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <div className="flex items-center bg-neutral-800 p-0.5 rounded-lg border border-neutral-700">
                  <button
                    type="button"
                    onClick={() => setAnimMode('replace')}
                    className={`px-2.5 py-1 rounded text-xs font-semibold transition-all cursor-pointer ${
                      animMode === 'replace'
                        ? 'bg-sky-600 text-white'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    Replace Clips
                  </button>
                  <button
                    type="button"
                    onClick={() => setAnimMode('merge')}
                    className={`px-2.5 py-1 rounded text-xs font-semibold transition-all cursor-pointer ${
                      animMode === 'merge'
                        ? 'bg-sky-600 text-white'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    Merge Clips
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setAnimText(JSON.stringify(SAMPLE_ANIMATIONS_API_PAYLOAD, null, 2));
                    setAnimBuildReport(null);
                    showNotice('Loaded Hero Reveal Float sample.');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white border border-neutral-700 cursor-pointer transition-colors"
                >
                  Load Sample
                </button>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => copyPromptText(GEMINI_ANIMATION_TIMELINE_PROMPT, 'anim-prompt', 'Gemini Animation Prompt')}
                  className="px-3 py-1 rounded-lg bg-sky-600/25 hover:bg-sky-600/45 border border-sky-400/50 text-sky-200 hover:text-white font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <span className="material-symbols-outlined text-xs">
                    {copiedId === 'anim-prompt' ? 'done' : 'content_copy'}
                  </span>
                  <span>{copiedId === 'anim-prompt' ? 'Copied Animation Prompt!' : 'Copy Gemini Animation Prompt'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handlePasteClipboard(setAnimText)}
                  className="px-2.5 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white border border-neutral-700 flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <span className="material-symbols-outlined text-xs">content_paste</span>
                  <span>Paste</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAnimText('');
                    setAnimBuildReport(null);
                  }}
                  aria-label="Clear animation input"
                  className="p-1 rounded-lg text-neutral-400 hover:text-rose-400 hover:bg-neutral-800 transition-colors cursor-pointer"
                  title="Clear input"
                >
                  <span className="material-symbols-outlined text-sm">delete_sweep</span>
                </button>
              </div>
            </div>

            <div className="flex-1 p-4 min-h-[240px] flex flex-col">
              <textarea
                value={animText}
                onChange={(e) => setAnimText(e.target.value)}
                placeholder={'Paste { "animations": { "durationSeconds": 6.0, "clips": [...] } } here...'}
                spellCheck={false}
                className="w-full flex-1 min-h-[220px] p-4 bg-neutral-950 border border-neutral-800 rounded-xl text-xs font-mono text-sky-200 focus:outline-none focus:border-sky-500/80 resize-none leading-relaxed shadow-inner"
              />
            </div>

            <div className="px-6 py-3 bg-neutral-950/80 border-t border-neutral-800 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-neutral-300 flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-sm text-sky-400">movie_edit</span>
                    Animation Timeline Preview
                  </span>
                  {animParseResult.hasInput && (
                    <span
                      className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold ${
                        animParseResult.isValid
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                      }`}
                    >
                      {animParseResult.isValid ? '✓ Valid Timeline' : '⚠ Invalid Payload'}
                    </span>
                  )}
                </div>
                {animParseResult.stats && (
                  <span className="text-xs font-mono text-sky-300">
                    {animParseResult.stats.durationSeconds}s duration
                  </span>
                )}
              </div>

              {animParseResult.error && (
                <div className="p-2.5 rounded-lg bg-rose-950/40 border border-rose-800/50 text-rose-300 text-xs flex items-center gap-2">
                  <span className="material-symbols-outlined text-sm shrink-0">error</span>
                  <span className="font-mono truncate">{animParseResult.error}</span>
                </div>
              )}

              {animParseResult.warnings.length > 0 && (
                <div className="p-2 rounded-lg bg-amber-950/40 border border-amber-800/50 text-amber-300 text-xs space-y-0.5">
                  {animParseResult.warnings.slice(0, 3).map((w, i) => (
                    <div key={i} className="flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-sm shrink-0">warning</span>
                      <span className="truncate">{w}</span>
                    </div>
                  ))}
                </div>
              )}

              {animParseResult.stats && animParseResult.isValid && (
                <div className="flex items-center gap-2 flex-wrap text-[11px] font-mono">
                  <span className="px-2 py-0.5 rounded bg-sky-950/60 border border-sky-700/60 text-sky-200">
                    Clips: {animParseResult.stats.clipsCount}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-indigo-950/60 border border-indigo-700/60 text-indigo-200">
                    Keyframes: {animParseResult.stats.keyframesCount}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-neutral-900 border border-neutral-700 text-neutral-300 truncate max-w-md">
                    Targets: {animParseResult.stats.targets.join(', ')}
                  </span>
                </div>
              )}

              {animBuildReport?.ok && (
                <div className="p-2 rounded-lg bg-sky-950/45 border border-sky-500/40 text-sky-200 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span>
                      Hydrated {animBuildReport.stats.clipsLoaded} clip(s) • Matched {animBuildReport.stats.matchedTargets} active target(s).
                    </span>
                    <span className="text-[10px] font-mono text-sky-300">
                      {animBuildReport.stats.durationSeconds}s
                    </span>
                  </div>
                  {animBuildReport.stats.unmatchedTargets?.length > 0 && (
                    <div className="text-[11px] text-amber-300">
                      Unmatched target(s): {animBuildReport.stats.unmatchedTargets.join(', ')}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="px-6 py-4 bg-neutral-950 border-t border-neutral-800 flex items-center justify-between">
              <div className="text-[11px] text-neutral-500">
                Hydrates Animation Timeline clips with baked easing curves without altering scene geometry.
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-semibold text-xs transition-colors cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handleBuildTimeline}
                  disabled={!animParseResult.isValid}
                  className="px-5 py-2 rounded-lg bg-gradient-to-r from-sky-600 via-cyan-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white font-bold text-xs flex items-center gap-2 shadow-lg shadow-sky-500/20 disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer"
                >
                  <span className="material-symbols-outlined text-sm">play_arrow</span>
                  <span>Build Timeline</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
