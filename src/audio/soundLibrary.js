/**
 * Star weAR Built-In Procedural Sound, Beat & Cadence Library
 *
 * Zero-dependency Web Audio synthesis catalog:
 * - 10 Soundscapes & Atmospheric Beds
 * - 14 Drum & Percussion One-Shot Synthesis Patches
 * - 12 Full Beat/Cadence Multi-Track Templates
 * - 8 Melodic Synths + 6 One-Click Chord Progressions
 * - 16 Spatial AR SFX & Interaction Cues
 */

const NOTE_SEMITONES = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11
};

export function noteNameToFrequency(note = 'C3') {
  if (typeof note === 'number' && Number.isFinite(note)) return note;
  const match = String(note || 'C3')
    .trim()
    .match(/^([A-Ga-g])([#b]?)(-?\d)$/);
  if (!match) return 130.81;
  const letter = match[1].toUpperCase();
  const accidental = match[2] || '';
  const octave = parseInt(match[3], 10);
  const semitone = NOTE_SEMITONES[`${letter}${accidental}`];
  if (semitone === undefined) return 130.81;
  const midi = (octave + 1) * 12 + semitone;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function transposeFrequency(freq, semitones = 0) {
  return freq * Math.pow(2, (Number(semitones) || 0) / 12);
}

// ============================================================================
// 5.1 SOUNDSCAPES & ATMOSPHERIC BEDS (10 Presets)
// ============================================================================
export const SOUNDSCAPE_PRESETS = [
  {
    id: 'scape_obsidian_void',
    name: 'Obsidian Void',
    category: 'soundscape',
    tags: ['dark', 'luxury', 'pad', 'fifth', 'runway'],
    bpmHint: 118,
    description: 'Deep detuned saw/triangle fifths with slow LFO lowpass sweep.',
    defaultNote: 'C2',
    synthParams: {
      engine: 'soundscape',
      oscType: 'sawtooth',
      subOscType: 'triangle',
      detuneCents: 14,
      fifthMix: 0.45,
      attack: 0.85,
      decay: 1.2,
      sustain: 0.72,
      release: 1.6,
      duration: 2.8,
      cutoffHz: 950,
      resonance: 2.2,
      lfoRateHz: 0.28,
      lfoDepthHz: 420,
      noiseMix: 0.04,
      reverbSend: 0.55
    }
  },
  {
    id: 'scape_cyber_rain',
    name: 'Cyberpunk Rain',
    category: 'soundscape',
    tags: ['rain', 'cyber', 'ambient', 'noise', 'night'],
    bpmHint: 110,
    description: 'Bandpass-filtered pink noise rain layered with a distant warm sub drone.',
    defaultNote: 'D2',
    synthParams: {
      engine: 'soundscape',
      oscType: 'sine',
      subOscType: 'triangle',
      detuneCents: 6,
      fifthMix: 0.2,
      attack: 0.9,
      decay: 1.0,
      sustain: 0.8,
      release: 1.8,
      duration: 3.0,
      cutoffHz: 1800,
      resonance: 1.4,
      lfoRateHz: 0.18,
      lfoDepthHz: 600,
      noiseMix: 0.42,
      noiseType: 'pink',
      noiseBandHz: 2400,
      reverbSend: 0.62
    }
  },
  {
    id: 'scape_astral_cathedral',
    name: 'Astral Cathedral',
    category: 'soundscape',
    tags: ['ethereal', 'choir', 'shimmer', 'space'],
    bpmHint: 96,
    description: 'Shimmering harmonic sine/triangle choir pad with heavy reverb send.',
    defaultNote: 'G3',
    synthParams: {
      engine: 'soundscape',
      oscType: 'triangle',
      subOscType: 'sine',
      detuneCents: 18,
      fifthMix: 0.55,
      octaveMix: 0.35,
      attack: 1.1,
      decay: 1.2,
      sustain: 0.75,
      release: 2.0,
      duration: 3.2,
      cutoffHz: 3200,
      resonance: 1.1,
      lfoRateHz: 0.35,
      lfoDepthHz: 500,
      noiseMix: 0.03,
      reverbSend: 0.78
    }
  },
  {
    id: 'scape_tokyo_neon',
    name: 'Tokyo Neon Hum',
    category: 'soundscape',
    tags: ['neon', 'analog', 'urban', 'electric'],
    bpmHint: 120,
    description: 'Warm analog 60Hz hum, subtle electric crackle, and airy high-mid pad.',
    defaultNote: 'A2',
    synthParams: {
      engine: 'soundscape',
      oscType: 'sawtooth',
      subOscType: 'sine',
      detuneCents: 10,
      fifthMix: 0.3,
      attack: 0.6,
      decay: 0.9,
      sustain: 0.7,
      release: 1.4,
      duration: 2.6,
      cutoffHz: 1650,
      resonance: 2.6,
      lfoRateHz: 0.5,
      lfoDepthHz: 320,
      noiseMix: 0.14,
      noiseBandHz: 4200,
      reverbSend: 0.48
    }
  },
  {
    id: 'scape_solar_wind',
    name: 'Solar Wind',
    category: 'soundscape',
    tags: ['cosmic', 'wind', 'swell', 'celestial'],
    bpmHint: 104,
    description: 'Sweeping resonant bandpass noise paired with a celestial major-9th swell.',
    defaultNote: 'F3',
    synthParams: {
      engine: 'soundscape',
      oscType: 'triangle',
      subOscType: 'sine',
      detuneCents: 12,
      fifthMix: 0.4,
      octaveMix: 0.25,
      attack: 1.0,
      decay: 1.1,
      sustain: 0.72,
      release: 1.9,
      duration: 3.1,
      cutoffHz: 2600,
      resonance: 3.4,
      lfoRateHz: 0.22,
      lfoDepthHz: 950,
      noiseMix: 0.28,
      noiseBandHz: 1800,
      reverbSend: 0.68
    }
  },
  {
    id: 'scape_deep_sub',
    name: 'Deep Ocean Sub',
    category: 'soundscape',
    tags: ['sub', 'deep', 'underwater', 'pressure'],
    bpmHint: 90,
    description: 'Sub-harmonic sine pressure wave with slow underwater filter modulation.',
    defaultNote: 'C2',
    synthParams: {
      engine: 'soundscape',
      oscType: 'sine',
      subOscType: 'sine',
      detuneCents: 4,
      fifthMix: 0.18,
      attack: 0.75,
      decay: 1.0,
      sustain: 0.85,
      release: 1.6,
      duration: 3.0,
      cutoffHz: 480,
      resonance: 2.8,
      lfoRateHz: 0.15,
      lfoDepthHz: 220,
      noiseMix: 0.06,
      noiseBandHz: 350,
      reverbSend: 0.52
    }
  },
  {
    id: 'scape_vinyl_loft',
    name: 'Vinyl Loft Warmth',
    category: 'soundscape',
    tags: ['lofi', 'rhodes', 'warm', 'chill'],
    bpmHint: 84,
    description: 'Lo-fi electric piano chord bed with gentle vinyl dust warmth.',
    defaultNote: 'E3',
    synthParams: {
      engine: 'soundscape',
      oscType: 'sine',
      subOscType: 'triangle',
      detuneCents: 9,
      fifthMix: 0.35,
      fmRatio: 2.0,
      fmIndex: 35,
      attack: 0.18,
      decay: 0.9,
      sustain: 0.58,
      release: 1.2,
      duration: 2.4,
      cutoffHz: 2100,
      resonance: 0.9,
      lfoRateHz: 1.4,
      lfoDepthHz: 140,
      noiseMix: 0.1,
      noiseBandHz: 3600,
      reverbSend: 0.42
    }
  },
  {
    id: 'scape_quantum_shimmer',
    name: 'Quantum Shimmer',
    category: 'soundscape',
    tags: ['crystalline', 'fm', 'bell', 'luxury'],
    bpmHint: 122,
    description: 'Crystalline FM bell harmonics gently drifting across the stereo field.',
    defaultNote: 'A3',
    synthParams: {
      engine: 'soundscape',
      oscType: 'sine',
      subOscType: 'triangle',
      detuneCents: 15,
      fifthMix: 0.45,
      octaveMix: 0.4,
      fmRatio: 3.5,
      fmIndex: 95,
      attack: 0.45,
      decay: 1.1,
      sustain: 0.55,
      release: 1.8,
      duration: 2.8,
      cutoffHz: 5800,
      resonance: 1.6,
      lfoRateHz: 0.65,
      lfoDepthHz: 700,
      noiseMix: 0.02,
      reverbSend: 0.72
    }
  },
  {
    id: 'scape_desert_mirage',
    name: 'Desert Mirage',
    category: 'soundscape',
    tags: ['phrygian', 'warm', 'drone', 'tremolo'],
    bpmHint: 108,
    description: 'Phrygian-flavored warm drone with subtle tremolo shimmer.',
    defaultNote: 'E2',
    synthParams: {
      engine: 'soundscape',
      oscType: 'sawtooth',
      subOscType: 'triangle',
      detuneCents: 16,
      fifthMix: 0.5,
      attack: 0.7,
      decay: 1.0,
      sustain: 0.72,
      release: 1.5,
      duration: 2.8,
      cutoffHz: 1450,
      resonance: 2.4,
      lfoRateHz: 2.6,
      lfoDepthHz: 260,
      noiseMix: 0.08,
      noiseBandHz: 1600,
      reverbSend: 0.58
    }
  },
  {
    id: 'scape_runway_tension',
    name: 'Runway Tension',
    category: 'soundscape',
    tags: ['fashion', 'runway', 'dark', 'pulse'],
    bpmHint: 118,
    description: 'Dark fashion-show sub pulse layered with an airy high-pass riser pad.',
    defaultNote: 'D2',
    synthParams: {
      engine: 'soundscape',
      oscType: 'sawtooth',
      subOscType: 'sine',
      detuneCents: 11,
      fifthMix: 0.35,
      attack: 0.5,
      decay: 0.85,
      sustain: 0.75,
      release: 1.3,
      duration: 2.6,
      cutoffHz: 1200,
      resonance: 3.1,
      lfoRateHz: 0.45,
      lfoDepthHz: 520,
      noiseMix: 0.16,
      noiseBandHz: 5200,
      reverbSend: 0.5
    }
  }
];

// ============================================================================
// 5.2 DRUM & PERCUSSION ONE-SHOT SYNTHESIS PATCHES (14 Patches)
// ============================================================================
export const DRUM_PRESETS = [
  // Kicks (4)
  {
    id: 'drum_808_sub',
    name: '808 Sub Boom',
    category: 'drums',
    tags: ['kick', '808', 'trap', 'sub'],
    bpmHint: 140,
    description: 'Long 808 pitch-drop boom with warm harmonic saturation.',
    defaultNote: 'C2',
    synthParams: {
      engine: 'drum_kick',
      startFreq: 165,
      endFreq: 40,
      pitchDecay: 0.075,
      duration: 0.62,
      drive: 1.35,
      clickMix: 0.12
    }
  },
  {
    id: 'drum_punch_kick',
    name: 'Club Punch Kick',
    category: 'drums',
    tags: ['kick', 'club', 'house', 'punch'],
    bpmHint: 126,
    description: 'Tight, focused club kick with crisp beater transient.',
    defaultNote: 'C2',
    synthParams: {
      engine: 'drum_kick',
      startFreq: 195,
      endFreq: 52,
      pitchDecay: 0.045,
      duration: 0.28,
      drive: 1.2,
      clickMix: 0.25
    }
  },
  {
    id: 'drum_lofi_kick',
    name: 'Lo-Fi Muted Kick',
    category: 'drums',
    tags: ['kick', 'lofi', 'boombap', 'warm'],
    bpmHint: 88,
    description: 'Warm muted kick with rounded low-mid knock.',
    defaultNote: 'C2',
    synthParams: {
      engine: 'drum_kick',
      startFreq: 135,
      endFreq: 48,
      pitchDecay: 0.055,
      duration: 0.24,
      drive: 1.0,
      clickMix: 0.06,
      cutoffHz: 950
    }
  },
  {
    id: 'drum_industrial_stomp',
    name: 'Industrial Stomp',
    category: 'drums',
    tags: ['kick', 'industrial', 'runway', 'heavy'],
    bpmHint: 118,
    description: 'Distorted metallic kick engineered for dramatic runway cadence.',
    defaultNote: 'C2',
    synthParams: {
      engine: 'drum_kick',
      startFreq: 240,
      endFreq: 44,
      pitchDecay: 0.065,
      duration: 0.36,
      drive: 2.8,
      clickMix: 0.42
    }
  },
  // Snares & Claps (4)
  {
    id: 'drum_trap_snare',
    name: 'Trap Snap Snare',
    category: 'drums',
    tags: ['snare', 'trap', 'crisp'],
    bpmHint: 140,
    description: 'Crisp high-energy noise burst with a tight 220Hz tonal snap.',
    defaultNote: 'D3',
    synthParams: {
      engine: 'drum_snare',
      toneFreq: 220,
      toneDecay: 0.09,
      noiseCutoff: 2400,
      noiseDecay: 0.19,
      noiseMix: 0.82
    }
  },
  {
    id: 'drum_rimshot',
    name: 'Wood Rimshot',
    category: 'drums',
    tags: ['rim', 'perc', 'afrotech', 'garage'],
    bpmHint: 120,
    description: 'Tight woody rim click with quick resonant snap.',
    defaultNote: 'G3',
    synthParams: {
      engine: 'drum_snare',
      toneFreq: 480,
      toneDecay: 0.045,
      noiseCutoff: 3200,
      noiseDecay: 0.055,
      noiseMix: 0.42
    }
  },
  {
    id: 'drum_layered_clap',
    name: 'Layered Club Clap',
    category: 'drums',
    tags: ['clap', 'house', 'runway', 'trap'],
    bpmHint: 126,
    description: 'Multi-burst stereo handclap with wide studio air.',
    defaultNote: 'E3',
    synthParams: {
      engine: 'drum_clap',
      burstCount: 3,
      burstSpacing: 0.014,
      bandHz: 1550,
      decay: 0.22
    }
  },
  {
    id: 'drum_lofi_snare',
    name: 'Lo-Fi Dusty Snare',
    category: 'drums',
    tags: ['snare', 'lofi', 'boombap'],
    bpmHint: 86,
    description: 'Dusty lowpass-filtered snare with soft vintage pocket.',
    defaultNote: 'C3',
    synthParams: {
      engine: 'drum_snare',
      toneFreq: 175,
      toneDecay: 0.11,
      noiseCutoff: 1450,
      noiseDecay: 0.17,
      noiseMix: 0.68,
      lowpassHz: 4200
    }
  },
  // Hats & Shakers (4)
  {
    id: 'drum_closed_hat',
    name: 'Closed Metallic Hat',
    category: 'drums',
    tags: ['hat', 'hihat', 'trap', 'house'],
    bpmHint: 132,
    description: 'Tight metallic highpass hi-hat for crisp 16th-note rolls.',
    defaultNote: 'F#5',
    synthParams: {
      engine: 'drum_hat',
      highpassHz: 7200,
      decay: 0.055,
      metallicMix: 0.45
    }
  },
  {
    id: 'drum_open_hat',
    name: 'Open Shimmer Hat',
    category: 'drums',
    tags: ['hat', 'open', 'house', 'garage'],
    bpmHint: 126,
    description: 'Decaying metallic shimmer hi-hat for offbeat lift.',
    defaultNote: 'A#5',
    synthParams: {
      engine: 'drum_hat',
      highpassHz: 6200,
      decay: 0.34,
      metallicMix: 0.55
    }
  },
  {
    id: 'drum_shaker',
    name: 'Rhythmic Shaker',
    category: 'drums',
    tags: ['shaker', 'afrotech', 'groove'],
    bpmHint: 120,
    description: 'Bandpass rhythmic shaker with organic soft attack.',
    defaultNote: 'G5',
    synthParams: {
      engine: 'drum_hat',
      highpassHz: 4800,
      decay: 0.085,
      attack: 0.012,
      metallicMix: 0.05
    }
  },
  {
    id: 'drum_perc_tick',
    name: 'Minimal Clave Tick',
    category: 'drums',
    tags: ['perc', 'clave', 'minimal', 'spatial'],
    bpmHint: 128,
    description: 'Minimalist wood/clave spatial tick ideal for sleek AR cadences.',
    defaultNote: 'A4',
    synthParams: {
      engine: 'drum_tonal',
      oscType: 'sine',
      baseFreq: 1380,
      pitchDrop: 0.88,
      decay: 0.048
    }
  },
  // Tonal Percs (2)
  {
    id: 'drum_808_glide_bass',
    name: '808 Glide Bass',
    category: 'drums',
    tags: ['808', 'bass', 'drill', 'trap'],
    bpmHint: 142,
    description: 'Playable melodic 808 bass with smooth pitch bend and warm drive.',
    defaultNote: 'C2',
    synthParams: {
      engine: 'drum_808_bass',
      duration: 0.52,
      glideSec: 0.045,
      drive: 1.65,
      cutoffHz: 650
    }
  },
  {
    id: 'drum_metal_hit',
    name: 'Industrial Metal Hit',
    category: 'drums',
    tags: ['metal', 'cinematic', 'accent', 'impact'],
    bpmHint: 124,
    description: 'Cinematic anvil/industrial metallic strike with shimmering decay.',
    defaultNote: 'E3',
    synthParams: {
      engine: 'drum_metal',
      baseFreq: 310,
      decay: 0.48
    }
  }
];

// ============================================================================
// 5.4 MELODIC SYNTHS (8 Patches) + CHORD PROGRESSIONS (6 Templates)
// ============================================================================
export const SYNTH_PRESETS = [
  {
    id: 'synth_sub_saw',
    name: 'Sub Saw Bass',
    category: 'synth',
    tags: ['bass', 'saw', 'analog', 'dark'],
    bpmHint: 124,
    description: 'Fat detuned analog saw bass with punchy lowpass filter envelope.',
    defaultNote: 'C2',
    synthParams: {
      engine: 'synth',
      oscType: 'sawtooth',
      subMix: 0.45,
      detuneCents: 10,
      attack: 0.008,
      decay: 0.22,
      sustain: 0.55,
      release: 0.14,
      duration: 0.32,
      cutoffHz: 1100,
      filterEnvHz: 1600,
      resonance: 2.4
    }
  },
  {
    id: 'synth_acid_303',
    name: 'Acid 303 Squelch',
    category: 'synth',
    tags: ['acid', '303', 'techno', 'resonant'],
    bpmHint: 128,
    description: 'Resonant squelchy acid synth line with snappy filter bite.',
    defaultNote: 'C2',
    synthParams: {
      engine: 'synth',
      oscType: 'sawtooth',
      subMix: 0.1,
      detuneCents: 0,
      attack: 0.005,
      decay: 0.16,
      sustain: 0.25,
      release: 0.09,
      duration: 0.24,
      cutoffHz: 520,
      filterEnvHz: 2600,
      resonance: 9.5
    }
  },
  {
    id: 'synth_glass_pluck',
    name: 'Glass Pluck',
    category: 'synth',
    tags: ['pluck', 'glass', 'luxury', 'arp'],
    bpmHint: 120,
    description: 'Crystalline percussive glass pluck with shimmering harmonics.',
    defaultNote: 'C4',
    synthParams: {
      engine: 'synth',
      oscType: 'triangle',
      fmRatio: 3.0,
      fmIndex: 110,
      detuneCents: 6,
      attack: 0.004,
      decay: 0.24,
      sustain: 0.12,
      release: 0.28,
      duration: 0.34,
      cutoffHz: 4800,
      filterEnvHz: 2200,
      resonance: 1.4
    }
  },
  {
    id: 'synth_neon_arp',
    name: 'Neon Arp',
    category: 'synth',
    tags: ['arp', 'synthwave', 'neon', 'bright'],
    bpmHint: 112,
    description: 'Crisp retro-futuristic pulse/saw arpeggiator lead.',
    defaultNote: 'C4',
    synthParams: {
      engine: 'synth',
      oscType: 'square',
      detuneCents: 8,
      attack: 0.006,
      decay: 0.16,
      sustain: 0.32,
      release: 0.18,
      duration: 0.24,
      cutoffHz: 2600,
      filterEnvHz: 1800,
      resonance: 3.0
    }
  },
  {
    id: 'synth_warm_rhodes',
    name: 'Warm Rhodes Keys',
    category: 'synth',
    tags: ['keys', 'chords', 'rhodes', 'lofi'],
    bpmHint: 92,
    description: 'Soulful electric piano tines with gentle bell overtone.',
    defaultNote: 'C3',
    synthParams: {
      engine: 'synth',
      oscType: 'sine',
      fmRatio: 2.0,
      fmIndex: 55,
      detuneCents: 4,
      attack: 0.012,
      decay: 0.45,
      sustain: 0.42,
      release: 0.45,
      duration: 0.85,
      cutoffHz: 3200,
      filterEnvHz: 900,
      resonance: 0.8
    }
  },
  {
    id: 'synth_cyber_lead',
    name: 'Cyber Mono Lead',
    category: 'synth',
    tags: ['lead', 'cyber', 'bright', 'melody'],
    bpmHint: 132,
    description: 'Cutting dual-oscillator lead that slices cleanly through dense mixes.',
    defaultNote: 'G4',
    synthParams: {
      engine: 'synth',
      oscType: 'sawtooth',
      detuneCents: 16,
      attack: 0.01,
      decay: 0.18,
      sustain: 0.65,
      release: 0.2,
      duration: 0.36,
      cutoffHz: 3800,
      filterEnvHz: 1400,
      resonance: 2.5
    }
  },
  {
    id: 'synth_brass_swell',
    name: 'Cinematic Brass Swell',
    category: 'synth',
    tags: ['brass', 'cinematic', 'luxury', 'drop'],
    bpmHint: 118,
    description: 'Bold dark luxury brass swell for high-impact AR reveals.',
    defaultNote: 'C3',
    synthParams: {
      engine: 'synth',
      oscType: 'sawtooth',
      subMix: 0.3,
      detuneCents: 18,
      attack: 0.18,
      decay: 0.35,
      sustain: 0.72,
      release: 0.42,
      duration: 0.95,
      cutoffHz: 1400,
      filterEnvHz: 2400,
      resonance: 2.2
    }
  },
  {
    id: 'synth_velvet_pad',
    name: 'Velvet Chord Pad',
    category: 'synth',
    tags: ['pad', 'chords', 'warm', 'luxury'],
    bpmHint: 110,
    description: 'Silky wide stereo chord pad built for harmonic warmth.',
    defaultNote: 'C3',
    synthParams: {
      engine: 'synth',
      oscType: 'triangle',
      subMix: 0.2,
      detuneCents: 15,
      attack: 0.25,
      decay: 0.5,
      sustain: 0.75,
      release: 0.65,
      duration: 1.2,
      cutoffHz: 2200,
      filterEnvHz: 700,
      resonance: 1.1
    }
  }
];

export const CHORD_PROGRESSIONS = [
  {
    id: 'prog_dark_luxury',
    name: 'Dark Luxury',
    chordsLabel: 'Cm9 – Abmaj7 – Fm9 – G7',
    key: 'C',
    scale: 'minor',
    bpmHint: 118,
    presetId: 'synth_velvet_pad',
    description: 'Moody high-fashion minor-9th progression with opulent harmonic pull.',
    steps: [
      { index: 0, velocity: 0.85, note: 'C3', chordNotes: ['C3', 'Eb3', 'G3', 'Bb3', 'D4'] },
      { index: 4, velocity: 0.8, note: 'Ab2', chordNotes: ['Ab2', 'C3', 'Eb3', 'G3'] },
      { index: 8, velocity: 0.82, note: 'F2', chordNotes: ['F2', 'Ab2', 'C3', 'Eb3', 'G3'] },
      { index: 12, velocity: 0.84, note: 'G2', chordNotes: ['G2', 'B2', 'D3', 'F3'] }
    ]
  },
  {
    id: 'prog_neon_cyber',
    name: 'Neon Cyber',
    chordsLabel: 'Am – F – C – G',
    key: 'A',
    scale: 'minor',
    bpmHint: 124,
    presetId: 'synth_neon_arp',
    description: 'Driving anthem progression engineered for synthwave & neon AR scenes.',
    steps: [
      { index: 0, velocity: 0.86, note: 'A3', chordNotes: ['A3', 'C4', 'E4'] },
      { index: 4, velocity: 0.82, note: 'F3', chordNotes: ['F3', 'A3', 'C4'] },
      { index: 8, velocity: 0.85, note: 'C4', chordNotes: ['C4', 'E4', 'G4'] },
      { index: 12, velocity: 0.84, note: 'G3', chordNotes: ['G3', 'B3', 'D4'] }
    ]
  },
  {
    id: 'prog_ethereal_lift',
    name: 'Ethereal Lift',
    chordsLabel: 'Fmaj7 – G6 – Am9 – Em7',
    key: 'A',
    scale: 'minor',
    bpmHint: 108,
    presetId: 'synth_glass_pluck',
    description: 'Uplifting floating harmonic arc ideal for celestial reveals.',
    steps: [
      { index: 0, velocity: 0.84, note: 'F3', chordNotes: ['F3', 'A3', 'C4', 'E4'] },
      { index: 4, velocity: 0.8, note: 'G3', chordNotes: ['G3', 'B3', 'D4', 'E4'] },
      { index: 8, velocity: 0.86, note: 'A3', chordNotes: ['A3', 'C4', 'E4', 'G4', 'B4'] },
      { index: 12, velocity: 0.78, note: 'E3', chordNotes: ['E3', 'G3', 'B3', 'D4'] }
    ]
  },
  {
    id: 'prog_runway_minimal',
    name: 'Runway Minimal',
    chordsLabel: 'Dm7 – Bbmaj7',
    key: 'D',
    scale: 'minor',
    bpmHint: 118,
    presetId: 'synth_brass_swell',
    description: 'Hypnotic two-chord catwalk tension that lets visuals lead.',
    steps: [
      { index: 0, velocity: 0.88, note: 'D3', chordNotes: ['D3', 'F3', 'A3', 'C4'] },
      { index: 8, velocity: 0.84, note: 'Bb2', chordNotes: ['Bb2', 'D3', 'F3', 'A3'] }
    ]
  },
  {
    id: 'prog_phrygian_edge',
    name: 'Phrygian Edge',
    chordsLabel: 'Em – F – G – F',
    key: 'E',
    scale: 'phrygian',
    bpmHint: 132,
    presetId: 'synth_sub_saw',
    description: 'Sharp cinematic Phrygian tension with bold streetwear attitude.',
    steps: [
      { index: 0, velocity: 0.9, note: 'E2', chordNotes: ['E2', 'G2', 'B2'] },
      { index: 4, velocity: 0.85, note: 'F2', chordNotes: ['F2', 'A2', 'C3'] },
      { index: 8, velocity: 0.84, note: 'G2', chordNotes: ['G2', 'B2', 'D3'] },
      { index: 12, velocity: 0.86, note: 'F2', chordNotes: ['F2', 'A2', 'C3'] }
    ]
  },
  {
    id: 'prog_dream_pop',
    name: 'Dream Pop',
    chordsLabel: 'Cmaj7 – Am7 – Dm9 – G13',
    key: 'C',
    scale: 'major',
    bpmHint: 96,
    presetId: 'synth_warm_rhodes',
    description: 'Lush warm jazz-pop chords for inviting lifestyle & boutique drops.',
    steps: [
      { index: 0, velocity: 0.82, note: 'C3', chordNotes: ['C3', 'E3', 'G3', 'B3'] },
      { index: 4, velocity: 0.78, note: 'A2', chordNotes: ['A2', 'C3', 'E3', 'G3'] },
      { index: 8, velocity: 0.82, note: 'D3', chordNotes: ['D3', 'F3', 'A3', 'C4', 'E4'] },
      { index: 12, velocity: 0.8, note: 'G2', chordNotes: ['G2', 'B2', 'F3', 'E4'] }
    ]
  }
];

// ============================================================================
// 5.5 SPATIAL AR SFX & INTERACTION CUES (16 Presets)
// ============================================================================
export const SFX_PRESETS = [
  {
    id: 'sfx_hologram_materialize',
    name: 'Hologram Materialize',
    category: 'sfx',
    tags: ['targetFound', 'reveal', 'shimmer', 'hologram'],
    bpmHint: 120,
    description: 'Rising crystalline shimmer + filtered air sweep ideal for Target Found.',
    synthParams: { engine: 'sfx', sfxType: 'hologram_materialize', duration: 1.15 }
  },
  {
    id: 'sfx_portal_whoosh',
    name: 'Portal Whoosh',
    category: 'sfx',
    tags: ['portal', 'whoosh', 'spatial', 'wind'],
    bpmHint: 120,
    description: 'Stereo-panned resonant wind whoosh designed for AR Portals.',
    synthParams: { engine: 'sfx', sfxType: 'portal_whoosh', duration: 0.95 }
  },
  {
    id: 'sfx_diamond_sparkle',
    name: 'Diamond Sparkle',
    category: 'sfx',
    tags: ['diamond', 'gold', 'scatter', 'glitter'],
    bpmHint: 120,
    description: 'High-frequency bell-like glitter cascade pairing with diamond/gold scatter.',
    synthParams: { engine: 'sfx', sfxType: 'diamond_sparkle', duration: 0.85 }
  },
  {
    id: 'sfx_cyber_lock',
    name: 'Cyber HUD Lock',
    category: 'sfx',
    tags: ['hud', 'ui', 'lock', 'chirp'],
    bpmHint: 120,
    description: 'Crisp dual-tone HUD confirmation chirp on target lock or tap.',
    synthParams: { engine: 'sfx', sfxType: 'cyber_lock', duration: 0.3 }
  },
  {
    id: 'sfx_bass_drop',
    name: 'Sub Bass Drop',
    category: 'sfx',
    tags: ['impact', 'drop', 'sub', 'reveal'],
    bpmHint: 120,
    description: 'Deep pitch-swept sub impact for dramatic spatial reveals.',
    synthParams: { engine: 'sfx', sfxType: 'bass_drop', duration: 1.25 }
  },
  {
    id: 'sfx_glass_shimmer',
    name: 'Glass Shimmer',
    category: 'sfx',
    tags: ['glass', 'chime', 'luxury'],
    bpmHint: 120,
    description: 'Delicate high-harmonic crystalline chime with airy tail.',
    synthParams: { engine: 'sfx', sfxType: 'glass_shimmer', duration: 0.9 }
  },
  {
    id: 'sfx_neon_flicker',
    name: 'Neon Flicker',
    category: 'sfx',
    tags: ['neon', 'electric', 'spark', 'cyber'],
    bpmHint: 120,
    description: 'Short electric buzz/hum spark like a neon sign igniting.',
    synthParams: { engine: 'sfx', sfxType: 'neon_flicker', duration: 0.42 }
  },
  {
    id: 'sfx_laser_sweep',
    name: 'Laser Sweep',
    category: 'sfx',
    tags: ['laser', 'scifi', 'fm', 'sweep'],
    bpmHint: 120,
    description: 'Fast downward FM sci-fi sweep for high-tech triggers.',
    synthParams: { engine: 'sfx', sfxType: 'laser_sweep', duration: 0.45 }
  },
  {
    id: 'sfx_velvet_swish',
    name: 'Velvet Swish',
    category: 'sfx',
    tags: ['cloth', 'swish', 'motion', 'garment'],
    bpmHint: 120,
    description: 'Soft filtered noise cloth and motion swish.',
    synthParams: { engine: 'sfx', sfxType: 'velvet_swish', duration: 0.55 }
  },
  {
    id: 'sfx_vault_chime',
    name: 'Vault Chime',
    category: 'sfx',
    tags: ['unlock', 'reward', 'luxury', 'chord'],
    bpmHint: 120,
    description: 'Warm luxury chord chime ideal for unlocks and interaction rewards.',
    synthParams: { engine: 'sfx', sfxType: 'vault_chime', duration: 1.1 }
  },
  {
    id: 'sfx_glitch_stutter',
    name: 'Glitch Stutter',
    category: 'sfx',
    tags: ['glitch', 'stutter', 'digital'],
    bpmHint: 120,
    description: 'Rapid rhythmic micro-stutter for digital distortion moments.',
    synthParams: { engine: 'sfx', sfxType: 'glitch_stutter', duration: 0.48 }
  },
  {
    id: 'sfx_energy_charge',
    name: 'Energy Charge',
    category: 'sfx',
    tags: ['charge', 'buildup', 'riser'],
    bpmHint: 120,
    description: 'Upward pitch and filter resonance build-up.',
    synthParams: { engine: 'sfx', sfxType: 'energy_charge', duration: 0.9 }
  },
  {
    id: 'sfx_magnetic_snap',
    name: 'Magnetic Snap',
    category: 'sfx',
    tags: ['tap', 'click', 'button', 'snap'],
    bpmHint: 120,
    description: 'Tight percussive click + short sub thump ideal for object taps.',
    synthParams: { engine: 'sfx', sfxType: 'magnetic_snap', duration: 0.16 }
  },
  {
    id: 'sfx_reverse_riser',
    name: 'Reverse Riser',
    category: 'sfx',
    tags: ['riser', 'swell', 'transition'],
    bpmHint: 120,
    description: 'Smooth reverse swell leading cleanly into a drop or transition.',
    synthParams: { engine: 'sfx', sfxType: 'reverse_riser', duration: 1.4 }
  },
  {
    id: 'sfx_heartbeat_pulse',
    name: 'Heartbeat Pulse',
    category: 'sfx',
    tags: ['heartbeat', 'organic', 'pulse'],
    bpmHint: 120,
    description: 'Double low-frequency organic heartbeat pulse.',
    synthParams: { engine: 'sfx', sfxType: 'heartbeat_pulse', duration: 0.65 }
  },
  {
    id: 'sfx_cosmic_ping',
    name: 'Cosmic Ping',
    category: 'sfx',
    tags: ['sonar', 'ping', 'space', 'echo'],
    bpmHint: 120,
    description: 'Echoing spatial sonar ping with shimmering harmonic tail.',
    synthParams: { engine: 'sfx', sfxType: 'cosmic_ping', duration: 1.1 }
  }
];

// ============================================================================
// 5.3 FULL BEATS, GROOVES & CADENCE TEMPLATES (12 Instant Loadable Patterns)
// ============================================================================
function stepsFromIndices(indices, velocity = 0.85, note = 'C2') {
  return indices.map((item) => {
    if (typeof item === 'number') {
      return { index: item, velocity, note, probability: 1.0 };
    }
    return {
      index: item.index,
      velocity: item.velocity ?? velocity,
      note: item.note || note,
      probability: item.probability ?? 1.0
    };
  });
}

export const CADENCE_TEMPLATES = [
  {
    id: 'cadence_trap_808',
    name: 'Trap 808 Bounce',
    bpm: 140,
    swing: 0.0,
    totalSteps: 16,
    key: 'C',
    scale: 'minor',
    tags: ['trap', '808', 'hiphop', 'streetwear'],
    description: 'Syncopated 808 kick, snappy 3-beat snare, and rolling 16th hi-hats.',
    tracks: [
      {
        name: '808 Sub Kick',
        category: 'drums',
        presetId: 'drum_808_sub',
        volume: 0.9,
        steps: stepsFromIndices([0, 6, 10, { index: 14, velocity: 0.72 }], 0.92, 'C2')
      },
      {
        name: 'Trap Snap Snare',
        category: 'drums',
        presetId: 'drum_trap_snare',
        volume: 0.84,
        steps: stepsFromIndices([8], 0.95, 'D3')
      },
      {
        name: 'Rolling Hi-Hats',
        category: 'drums',
        presetId: 'drum_closed_hat',
        volume: 0.62,
        steps: stepsFromIndices(
          [0, 2, 4, 6, 7, 8, 10, 12, 13, 14, 15],
          0.74,
          'F#5'
        )
      },
      {
        name: '808 Glide Accent',
        category: 'drums',
        presetId: 'drum_808_glide_bass',
        volume: 0.78,
        steps: stepsFromIndices([
          { index: 0, note: 'C2', velocity: 0.88 },
          { index: 10, note: 'G1', velocity: 0.82 },
          { index: 14, note: 'Eb2', velocity: 0.8 }
        ])
      }
    ]
  },
  {
    id: 'cadence_afrotech',
    name: 'Afro-Tech Pulse',
    bpm: 120,
    swing: 0.14,
    totalSteps: 16,
    key: 'A',
    scale: 'minor',
    tags: ['afrotech', 'house', 'percussive', 'groove'],
    description: 'Hypnotic four-on-the-floor kick, syncopated rimshot, and shaker groove.',
    tracks: [
      {
        name: 'Club Kick',
        category: 'drums',
        presetId: 'drum_punch_kick',
        volume: 0.88,
        steps: stepsFromIndices([0, 4, 8, 12], 0.92)
      },
      {
        name: 'Syncopated Rimshot',
        category: 'drums',
        presetId: 'drum_rimshot',
        volume: 0.76,
        steps: stepsFromIndices([3, 6, 11, 14], 0.82)
      },
      {
        name: 'Afro Shaker',
        category: 'drums',
        presetId: 'drum_shaker',
        volume: 0.64,
        steps: stepsFromIndices([0, 2, 4, 6, 8, 10, 12, 14, 15], 0.68)
      },
      {
        name: 'Minimal Clave',
        category: 'drums',
        presetId: 'drum_perc_tick',
        volume: 0.56,
        steps: stepsFromIndices([2, 9, 13], 0.72)
      }
    ]
  },
  {
    id: 'cadence_uk_garage',
    name: 'UK Garage 2-Step',
    bpm: 132,
    swing: 0.28,
    totalSteps: 16,
    key: 'G',
    scale: 'minor',
    tags: ['ukg', '2-step', 'shuffle', 'club'],
    description: 'Classic shuffled 2-step kick/snare skip with crisp open-hat accents.',
    tracks: [
      {
        name: '2-Step Kick',
        category: 'drums',
        presetId: 'drum_punch_kick',
        volume: 0.88,
        steps: stepsFromIndices([0, 10], 0.92)
      },
      {
        name: 'Garage Snare',
        category: 'drums',
        presetId: 'drum_trap_snare',
        volume: 0.82,
        steps: stepsFromIndices([4, 12, { index: 15, velocity: 0.58 }], 0.88)
      },
      {
        name: 'Shuffled Closed Hat',
        category: 'drums',
        presetId: 'drum_closed_hat',
        volume: 0.65,
        steps: stepsFromIndices([2, 6, 7, 10, 14], 0.76)
      },
      {
        name: 'Open Hat Lift',
        category: 'drums',
        presetId: 'drum_open_hat',
        volume: 0.58,
        steps: stepsFromIndices([2, 10], 0.72)
      }
    ]
  },
  {
    id: 'cadence_drill_slide',
    name: 'Drill Cadence',
    bpm: 142,
    swing: 0.08,
    totalSteps: 16,
    key: 'F#',
    scale: 'minor',
    tags: ['drill', '808', 'dark', 'streetwear'],
    description: 'Counter-snare bounce, heavy sub accents, and sparse hi-hat triplets.',
    tracks: [
      {
        name: 'Drill 808 Sub',
        category: 'drums',
        presetId: 'drum_808_glide_bass',
        volume: 0.9,
        steps: stepsFromIndices([
          { index: 0, note: 'F#1', velocity: 0.94 },
          { index: 6, note: 'F#1', velocity: 0.86 },
          { index: 11, note: 'A1', velocity: 0.9 },
          { index: 14, note: 'E1', velocity: 0.88 }
        ])
      },
      {
        name: 'Counter Snare',
        category: 'drums',
        presetId: 'drum_trap_snare',
        volume: 0.86,
        steps: stepsFromIndices([4, 14], 0.92)
      },
      {
        name: 'Drill Hi-Hat Pattern',
        category: 'drums',
        presetId: 'drum_closed_hat',
        volume: 0.66,
        steps: stepsFromIndices([0, 3, 6, 8, 11, 14], 0.78)
      }
    ]
  },
  {
    id: 'cadence_runway_strut',
    name: 'Runway Catwalk Strut',
    bpm: 118,
    swing: 0.05,
    totalSteps: 16,
    key: 'D',
    scale: 'minor',
    tags: ['runway', 'fashion', 'luxury', 'stomp'],
    description: 'Fashion-house stomping kick, crisp clap, and steady hypnotic pulse.',
    tracks: [
      {
        name: 'Industrial Stomp',
        category: 'drums',
        presetId: 'drum_industrial_stomp',
        volume: 0.88,
        steps: stepsFromIndices([0, 4, 8, 12], 0.94)
      },
      {
        name: 'Runway Clap',
        category: 'drums',
        presetId: 'drum_layered_clap',
        volume: 0.78,
        steps: stepsFromIndices([4, 12], 0.86)
      },
      {
        name: 'Metal Accent',
        category: 'drums',
        presetId: 'drum_metal_hit',
        volume: 0.45,
        steps: stepsFromIndices([0, 14], 0.65)
      },
      {
        name: 'Sub Saw Pulse',
        category: 'synth',
        presetId: 'synth_sub_saw',
        volume: 0.72,
        steps: stepsFromIndices([
          { index: 0, note: 'D2', velocity: 0.88 },
          { index: 2, note: 'D2', velocity: 0.72 },
          { index: 6, note: 'F2', velocity: 0.8 },
          { index: 8, note: 'D2', velocity: 0.88 },
          { index: 12, note: 'C2', velocity: 0.82 }
        ])
      }
    ]
  },
  {
    id: 'cadence_house_drive',
    name: 'Deep House Drive',
    bpm: 126,
    swing: 0.1,
    totalSteps: 16,
    key: 'C',
    scale: 'minor',
    tags: ['house', 'club', '4x4', 'drive'],
    description: 'Punchy 4/4 kick, offbeat open hats, and warm clap on 2 & 4.',
    tracks: [
      {
        name: 'House Kick',
        category: 'drums',
        presetId: 'drum_punch_kick',
        volume: 0.9,
        steps: stepsFromIndices([0, 4, 8, 12], 0.92)
      },
      {
        name: 'House Clap',
        category: 'drums',
        presetId: 'drum_layered_clap',
        volume: 0.8,
        steps: stepsFromIndices([4, 12], 0.88)
      },
      {
        name: 'Offbeat Open Hat',
        category: 'drums',
        presetId: 'drum_open_hat',
        volume: 0.62,
        steps: stepsFromIndices([2, 6, 10, 14], 0.76)
      },
      {
        name: 'Driving Closed Hat',
        category: 'drums',
        presetId: 'drum_closed_hat',
        volume: 0.5,
        steps: stepsFromIndices([0, 3, 4, 7, 8, 11, 12, 15], 0.62)
      }
    ]
  },
  {
    id: 'cadence_synthwave',
    name: 'Synthwave Nightdrive',
    bpm: 112,
    swing: 0.0,
    totalSteps: 16,
    key: 'A',
    scale: 'minor',
    tags: ['synthwave', 'retro', 'neon', 'driving'],
    description: 'Gated-style snare, driving 8th-note synth bass, and steady kick.',
    tracks: [
      {
        name: 'Retro Kick',
        category: 'drums',
        presetId: 'drum_punch_kick',
        volume: 0.88,
        steps: stepsFromIndices([0, 4, 8, 12], 0.9)
      },
      {
        name: 'Gated Snare',
        category: 'drums',
        presetId: 'drum_trap_snare',
        volume: 0.84,
        reverbSend: 0.45,
        steps: stepsFromIndices([4, 12], 0.92)
      },
      {
        name: '8th-Note Synth Bass',
        category: 'synth',
        presetId: 'synth_sub_saw',
        volume: 0.78,
        steps: stepsFromIndices([
          { index: 0, note: 'A1', velocity: 0.86 },
          { index: 2, note: 'A1', velocity: 0.78 },
          { index: 4, note: 'A1', velocity: 0.86 },
          { index: 6, note: 'A1', velocity: 0.78 },
          { index: 8, note: 'F1', velocity: 0.86 },
          { index: 10, note: 'F1', velocity: 0.78 },
          { index: 12, note: 'G1', velocity: 0.86 },
          { index: 14, note: 'G1', velocity: 0.78 }
        ])
      }
    ]
  },
  {
    id: 'cadence_lofi_chill',
    name: 'Lo-Fi Chill Swing',
    bpm: 84,
    swing: 0.32,
    totalSteps: 16,
    key: 'C',
    scale: 'major',
    tags: ['lofi', 'chill', 'swing', 'warm'],
    description: 'Dusty laid-back kick/snare pocket with soft swung hi-hats.',
    tracks: [
      {
        name: 'Lo-Fi Kick',
        category: 'drums',
        presetId: 'drum_lofi_kick',
        volume: 0.86,
        steps: stepsFromIndices([0, 7, 10], 0.86)
      },
      {
        name: 'Dusty Snare',
        category: 'drums',
        presetId: 'drum_lofi_snare',
        volume: 0.8,
        steps: stepsFromIndices([4, 12], 0.84)
      },
      {
        name: 'Soft Shaker Hat',
        category: 'drums',
        presetId: 'drum_shaker',
        volume: 0.56,
        steps: stepsFromIndices([0, 2, 4, 6, 8, 10, 12, 14], 0.64)
      }
    ]
  },
  {
    id: 'cadence_boombap',
    name: 'Classic Boom-Bap',
    bpm: 92,
    swing: 0.22,
    totalSteps: 16,
    key: 'C',
    scale: 'minor',
    tags: ['boombap', 'hiphop', 'classic', 'swing'],
    description: 'Heavy swung kick/snare cadence with crisp woody rim accents.',
    tracks: [
      {
        name: 'Boom-Bap Kick',
        category: 'drums',
        presetId: 'drum_lofi_kick',
        volume: 0.9,
        steps: stepsFromIndices([0, 7, 10, { index: 14, velocity: 0.65 }], 0.92)
      },
      {
        name: 'Boom-Bap Snare',
        category: 'drums',
        presetId: 'drum_lofi_snare',
        volume: 0.86,
        steps: stepsFromIndices([4, 12], 0.94)
      },
      {
        name: 'Rimshot Ghost',
        category: 'drums',
        presetId: 'drum_rimshot',
        volume: 0.54,
        steps: stepsFromIndices([9, 15], 0.62)
      },
      {
        name: 'Boom-Bap Hat',
        category: 'drums',
        presetId: 'drum_closed_hat',
        volume: 0.58,
        steps: stepsFromIndices([0, 2, 4, 6, 8, 10, 12, 14], 0.72)
      }
    ]
  },
  {
    id: 'cadence_jersey_club',
    name: 'Jersey Club Bounce',
    bpm: 138,
    swing: 0.06,
    totalSteps: 16,
    key: 'C',
    scale: 'minor',
    tags: ['jersey', 'club', 'bounce', 'energetic'],
    description: 'Signature 5-kick Jersey Club bounce pattern built for viral energy.',
    tracks: [
      {
        name: 'Jersey 5-Kick',
        category: 'drums',
        presetId: 'drum_punch_kick',
        volume: 0.92,
        steps: stepsFromIndices([0, 4, 8, 11, 14], 0.95)
      },
      {
        name: 'Club Clap',
        category: 'drums',
        presetId: 'drum_layered_clap',
        volume: 0.82,
        steps: stepsFromIndices([4, 12], 0.88)
      },
      {
        name: 'Bounce Hats',
        category: 'drums',
        presetId: 'drum_closed_hat',
        volume: 0.62,
        steps: stepsFromIndices([2, 6, 10, 13, 15], 0.78)
      }
    ]
  },
  {
    id: 'cadence_halftime',
    name: 'Halftime Bass Drop',
    bpm: 160,
    swing: 0.0,
    totalSteps: 16,
    key: 'E',
    scale: 'minor',
    tags: ['halftime', 'bass', 'cinematic', 'heavy'],
    description: 'Cinematic heavy bass-music cadence with sparse, massive impacts.',
    tracks: [
      {
        name: 'Halftime Sub Kick',
        category: 'drums',
        presetId: 'drum_808_sub',
        volume: 0.94,
        steps: stepsFromIndices([0, 10], 0.96, 'E1')
      },
      {
        name: 'Heavy Snare',
        category: 'drums',
        presetId: 'drum_trap_snare',
        volume: 0.88,
        reverbSend: 0.35,
        steps: stepsFromIndices([8], 0.95)
      },
      {
        name: 'Industrial Impact',
        category: 'drums',
        presetId: 'drum_metal_hit',
        volume: 0.62,
        steps: stepsFromIndices([0, 8], 0.8)
      },
      {
        name: 'Sparse Hats',
        category: 'drums',
        presetId: 'drum_closed_hat',
        volume: 0.58,
        steps: stepsFromIndices([2, 6, 12, 14, 15], 0.7)
      }
    ]
  },
  {
    id: 'cadence_minimal_tech',
    name: 'Minimal Spatial Tech',
    bpm: 128,
    swing: 0.12,
    totalSteps: 16,
    key: 'C',
    scale: 'minor',
    tags: ['minimal', 'spatial', 'clean', 'tech'],
    description: 'Clean percussive ticks and sub pulses ideal for subtle luxury AR pieces.',
    tracks: [
      {
        name: 'Minimal Kick',
        category: 'drums',
        presetId: 'drum_punch_kick',
        volume: 0.8,
        steps: stepsFromIndices([0, 4, 8, 12], 0.82)
      },
      {
        name: 'Spatial Clave Tick',
        category: 'drums',
        presetId: 'drum_perc_tick',
        volume: 0.68,
        steps: stepsFromIndices([2, 5, 10, 14], 0.75)
      },
      {
        name: 'Airy Shaker',
        category: 'drums',
        presetId: 'drum_shaker',
        volume: 0.52,
        steps: stepsFromIndices([2, 6, 10, 14], 0.62)
      }
    ]
  }
];

export const ALL_PRESETS = [
  ...SOUNDSCAPE_PRESETS,
  ...DRUM_PRESETS,
  ...SYNTH_PRESETS,
  ...SFX_PRESETS
];

const PRESET_MAP = new Map(ALL_PRESETS.map((p) => [p.id, p]));
const CADENCE_MAP = new Map(CADENCE_TEMPLATES.map((c) => [c.id, c]));
const PROGRESSION_MAP = new Map(CHORD_PROGRESSIONS.map((p) => [p.id, p]));

export function getPresetById(id) {
  return PRESET_MAP.get(id) || null;
}

export function getCadenceById(id) {
  return CADENCE_MAP.get(id) || null;
}

export function getProgressionById(id) {
  return PROGRESSION_MAP.get(id) || null;
}

export function searchSoundLibrary({ category = 'all', query = '' } = {}) {
  const q = String(query || '').trim().toLowerCase();
  const matchQuery = (item) => {
    if (!q) return true;
    const tagStr = Array.isArray(item.tags) ? item.tags.join(' ') : '';
    const hay = `${item.name} ${item.description || ''} ${item.category || ''} ${tagStr}`.toLowerCase();
    return hay.includes(q);
  };

  if (category === 'cadences') {
    return CADENCE_TEMPLATES.filter(matchQuery);
  }
  if (category === 'progressions') {
    return CHORD_PROGRESSIONS.filter(matchQuery);
  }
  const base =
    category === 'all' ? ALL_PRESETS : ALL_PRESETS.filter((p) => p.category === category);
  return base.filter(matchQuery);
}
