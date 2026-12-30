/**
 * Star weAR Built-In Procedural Sound, Beat & Cadence Library
 *
 * Zero-dependency Web Audio synthesis catalog (160 built-in items):
 * - 24 Soundscapes & Atmospheric Beds
 * - 34 Drum & Percussion One-Shot Synthesis Patches
 * - 26 Full Beat/Cadence Multi-Track Templates
 * - 24 Melodic Synths + 18 One-Click Chord Progressions
 * - 34 Spatial AR SFX & Interaction Cues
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
  },
  {
    id: 'scape_velvet_noir',
    name: 'Velvet Noir Strings',
    category: 'soundscape',
    tags: ['dark', 'luxury', 'strings', 'paris', 'runway'],
    bpmHint: 114,
    description: 'Dark Parisian runway string wash layered over a warm sub fifth.',
    defaultNote: 'C3',
    synthParams: {
      engine: 'soundscape',
      oscType: 'sawtooth',
      subOscType: 'triangle',
      detuneCents: 20,
      fifthMix: 0.5,
      attack: 1.0,
      decay: 1.1,
      sustain: 0.78,
      release: 1.8,
      duration: 3.0,
      cutoffHz: 1350,
      resonance: 1.6,
      lfoRateHz: 0.24,
      lfoDepthHz: 380,
      noiseMix: 0.03,
      reverbSend: 0.66
    }
  },
  {
    id: 'scape_aurora_borealis',
    name: 'Aurora Borealis',
    category: 'soundscape',
    tags: ['aurora', 'polar', 'glass', 'ethereal', 'portal'],
    bpmHint: 100,
    description: 'Shimmering polar fifth-and-octave glassy drift with slow radiant sweep.',
    defaultNote: 'E3',
    synthParams: {
      engine: 'soundscape',
      oscType: 'triangle',
      subOscType: 'sine',
      detuneCents: 16,
      fifthMix: 0.48,
      octaveMix: 0.45,
      attack: 1.2,
      decay: 1.0,
      sustain: 0.75,
      release: 2.2,
      duration: 3.4,
      cutoffHz: 3600,
      resonance: 2.0,
      lfoRateHz: 0.2,
      lfoDepthHz: 900,
      noiseMix: 0.05,
      noiseBandHz: 4800,
      reverbSend: 0.8
    }
  },
  {
    id: 'scape_arctic_wind',
    name: 'Arctic Wind',
    category: 'soundscape',
    tags: ['wind', 'ice', 'winter', 'ambient', 'cold'],
    bpmHint: 92,
    description: 'Crisp icy bandpass gale swirling around a frozen sine harmonic bed.',
    defaultNote: 'B2',
    synthParams: {
      engine: 'soundscape',
      oscType: 'sine',
      subOscType: 'triangle',
      detuneCents: 8,
      octaveMix: 0.3,
      attack: 1.1,
      decay: 1.0,
      sustain: 0.78,
      release: 2.0,
      duration: 3.2,
      cutoffHz: 2200,
      resonance: 3.6,
      lfoRateHz: 0.16,
      lfoDepthHz: 850,
      noiseMix: 0.48,
      noiseType: 'pink',
      noiseBandHz: 1950,
      reverbSend: 0.72
    }
  },
  {
    id: 'scape_midnight_monolith',
    name: 'Midnight Monolith',
    category: 'soundscape',
    tags: ['brutalist', 'sub', 'dark', 'cinematic', 'drone'],
    bpmHint: 108,
    description: 'Brutalist sub-octave sawtooth monolith with deep resonant pressure.',
    defaultNote: 'A1',
    synthParams: {
      engine: 'soundscape',
      oscType: 'sawtooth',
      subOscType: 'sine',
      detuneCents: 18,
      fifthMix: 0.42,
      attack: 0.7,
      decay: 1.2,
      sustain: 0.84,
      release: 1.7,
      duration: 3.0,
      cutoffHz: 620,
      resonance: 3.8,
      lfoRateHz: 0.14,
      lfoDepthHz: 260,
      noiseMix: 0.08,
      noiseBandHz: 520,
      reverbSend: 0.56
    }
  },
  {
    id: 'scape_neon_bazaar',
    name: 'Neon Bazaar',
    category: 'soundscape',
    tags: ['neon', 'exotic', 'cyber', 'urban', 'warm'],
    bpmHint: 116,
    description: 'Warm detuned night-market synth wash with rhythmic mid-band air.',
    defaultNote: 'F#2',
    synthParams: {
      engine: 'soundscape',
      oscType: 'sawtooth',
      subOscType: 'triangle',
      detuneCents: 14,
      fifthMix: 0.4,
      attack: 0.55,
      decay: 0.9,
      sustain: 0.72,
      release: 1.4,
      duration: 2.6,
      cutoffHz: 1900,
      resonance: 2.5,
      lfoRateHz: 1.8,
      lfoDepthHz: 420,
      noiseMix: 0.12,
      noiseBandHz: 3100,
      reverbSend: 0.54
    }
  },
  {
    id: 'scape_celestial_choir',
    name: 'Celestial Choir',
    category: 'soundscape',
    tags: ['angelic', 'choir', 'heavenly', 'luxury', 'space'],
    bpmHint: 90,
    description: 'Lush high-register choir pad floating with wide cathedral ambience.',
    defaultNote: 'C4',
    synthParams: {
      engine: 'soundscape',
      oscType: 'triangle',
      subOscType: 'sine',
      detuneCents: 22,
      fifthMix: 0.52,
      octaveMix: 0.42,
      attack: 1.25,
      decay: 1.1,
      sustain: 0.8,
      release: 2.2,
      duration: 3.4,
      cutoffHz: 4100,
      resonance: 1.2,
      lfoRateHz: 0.3,
      lfoDepthHz: 620,
      noiseMix: 0.04,
      noiseBandHz: 5400,
      reverbSend: 0.85
    }
  },
  {
    id: 'scape_underground_vault',
    name: 'Underground Vault',
    category: 'soundscape',
    tags: ['industrial', 'warehouse', 'techno', 'dark', 'hum'],
    bpmHint: 132,
    description: 'Concrete warehouse sub-hum with dark filtered ventilation air.',
    defaultNote: 'G1',
    synthParams: {
      engine: 'soundscape',
      oscType: 'sawtooth',
      subOscType: 'sine',
      detuneCents: 9,
      fifthMix: 0.25,
      attack: 0.65,
      decay: 1.0,
      sustain: 0.82,
      release: 1.5,
      duration: 2.8,
      cutoffHz: 740,
      resonance: 4.2,
      lfoRateHz: 0.32,
      lfoDepthHz: 310,
      noiseMix: 0.24,
      noiseType: 'pink',
      noiseBandHz: 920,
      reverbSend: 0.62
    }
  },
  {
    id: 'scape_golden_hour',
    name: 'Golden Hour Glow',
    category: 'soundscape',
    tags: ['sunset', 'warm', 'lifestyle', 'boutique', 'dreamy'],
    bpmHint: 96,
    description: 'Sun-drenched nostalgic warm pad with soft golden harmonic shimmer.',
    defaultNote: 'F3',
    synthParams: {
      engine: 'soundscape',
      oscType: 'triangle',
      subOscType: 'sine',
      detuneCents: 11,
      fifthMix: 0.44,
      octaveMix: 0.22,
      attack: 0.8,
      decay: 1.0,
      sustain: 0.72,
      release: 1.6,
      duration: 2.9,
      cutoffHz: 2350,
      resonance: 1.1,
      lfoRateHz: 0.26,
      lfoDepthHz: 360,
      noiseMix: 0.05,
      noiseBandHz: 2900,
      reverbSend: 0.58
    }
  },
  {
    id: 'scape_bioluminescent',
    name: 'Bioluminescent Tide',
    category: 'soundscape',
    tags: ['ocean', 'liquid', 'glow', 'organic', 'calm'],
    bpmHint: 98,
    description: 'Liquid deep-sea harmonic shimmer drifting over a gentle sine tide.',
    defaultNote: 'Eb3',
    synthParams: {
      engine: 'soundscape',
      oscType: 'sine',
      subOscType: 'triangle',
      detuneCents: 14,
      fifthMix: 0.38,
      octaveMix: 0.35,
      attack: 0.95,
      decay: 1.1,
      sustain: 0.74,
      release: 1.9,
      duration: 3.1,
      cutoffHz: 1850,
      resonance: 2.9,
      lfoRateHz: 0.42,
      lfoDepthHz: 680,
      noiseMix: 0.15,
      noiseType: 'pink',
      noiseBandHz: 1200,
      reverbSend: 0.74
    }
  },
  {
    id: 'scape_digital_horizon',
    name: 'Digital Horizon',
    category: 'soundscape',
    tags: ['synthwave', 'retro', '80s', 'wide', 'neon'],
    bpmHint: 112,
    description: 'Wide 80s retro-future analog saw pad with sweeping resonant horizon.',
    defaultNote: 'A2',
    synthParams: {
      engine: 'soundscape',
      oscType: 'sawtooth',
      subOscType: 'sawtooth',
      detuneCents: 19,
      fifthMix: 0.46,
      octaveMix: 0.2,
      attack: 0.65,
      decay: 0.9,
      sustain: 0.76,
      release: 1.5,
      duration: 2.8,
      cutoffHz: 2100,
      resonance: 2.8,
      lfoRateHz: 0.38,
      lfoDepthHz: 780,
      noiseMix: 0.06,
      noiseBandHz: 3800,
      reverbSend: 0.6
    }
  },
  {
    id: 'scape_forest_mist',
    name: 'Forest Mist',
    category: 'soundscape',
    tags: ['nature', 'forest', 'breeze', 'organic', 'foliage'],
    bpmHint: 88,
    description: 'Soft organic woodland breeze layered with an earthy fifth drone.',
    defaultNote: 'G2',
    synthParams: {
      engine: 'soundscape',
      oscType: 'triangle',
      subOscType: 'sine',
      detuneCents: 7,
      fifthMix: 0.35,
      attack: 1.0,
      decay: 1.0,
      sustain: 0.74,
      release: 1.8,
      duration: 3.0,
      cutoffHz: 1600,
      resonance: 1.3,
      lfoRateHz: 0.19,
      lfoDepthHz: 440,
      noiseMix: 0.34,
      noiseType: 'pink',
      noiseBandHz: 1550,
      reverbSend: 0.64
    }
  },
  {
    id: 'scape_eclipse_drone',
    name: 'Solar Eclipse Drone',
    category: 'soundscape',
    tags: ['cinematic', 'tension', 'eclipse', 'trailer', 'epic'],
    bpmHint: 110,
    description: 'Ominous cinematic dark fifth-and-sub tension bed for grand AR reveals.',
    defaultNote: 'D2',
    synthParams: {
      engine: 'soundscape',
      oscType: 'sawtooth',
      subOscType: 'sine',
      detuneCents: 15,
      fifthMix: 0.55,
      attack: 0.9,
      decay: 1.2,
      sustain: 0.84,
      release: 1.9,
      duration: 3.2,
      cutoffHz: 880,
      resonance: 3.2,
      lfoRateHz: 0.21,
      lfoDepthHz: 390,
      noiseMix: 0.11,
      noiseBandHz: 1100,
      reverbSend: 0.7
    }
  },
  {
    id: 'scape_crystal_cavern',
    name: 'Crystal Cavern',
    category: 'soundscape',
    tags: ['crystal', 'cave', 'sparkle', 'diamond', 'ambient'],
    bpmHint: 105,
    description: 'Sparkling high-harmonic crystalline resonance in a cavernous hall.',
    defaultNote: 'D4',
    synthParams: {
      engine: 'soundscape',
      oscType: 'sine',
      subOscType: 'triangle',
      detuneCents: 13,
      fifthMix: 0.4,
      octaveMix: 0.5,
      attack: 0.6,
      decay: 1.1,
      sustain: 0.62,
      release: 2.1,
      duration: 3.0,
      cutoffHz: 5200,
      resonance: 2.2,
      lfoRateHz: 0.55,
      lfoDepthHz: 820,
      noiseMix: 0.04,
      noiseBandHz: 6200,
      reverbSend: 0.82
    }
  },
  {
    id: 'scape_vapor_dream',
    name: 'Vaporwave Dream',
    category: 'soundscape',
    tags: ['vaporwave', 'nostalgic', 'lofi', 'chill', 'pastel'],
    bpmHint: 86,
    description: 'Slow-drifting pastel lo-fi detuned mist with hazy analog warmth.',
    defaultNote: 'Ab3',
    synthParams: {
      engine: 'soundscape',
      oscType: 'triangle',
      subOscType: 'sawtooth',
      detuneCents: 24,
      fifthMix: 0.36,
      attack: 0.85,
      decay: 1.0,
      sustain: 0.7,
      release: 1.7,
      duration: 2.9,
      cutoffHz: 1480,
      resonance: 1.5,
      lfoRateHz: 0.85,
      lfoDepthHz: 240,
      noiseMix: 0.14,
      noiseType: 'pink',
      noiseBandHz: 2800,
      reverbSend: 0.65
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
  },
  // Expanded Kicks (+4)
  {
    id: 'drum_sub_techno_kick',
    name: 'Berlin Techno Kick',
    category: 'drums',
    tags: ['kick', 'techno', 'warehouse', 'rumble'],
    bpmHint: 134,
    description: 'Deep Berlin warehouse kick with saturated sub rumble tail.',
    defaultNote: 'C2',
    synthParams: {
      engine: 'drum_kick',
      startFreq: 185,
      endFreq: 42,
      pitchDecay: 0.06,
      duration: 0.44,
      drive: 1.85,
      clickMix: 0.28,
      cutoffHz: 1400
    }
  },
  {
    id: 'drum_boom_kick',
    name: 'Vintage MPC Kick',
    category: 'drums',
    tags: ['kick', 'hiphop', 'mpc', 'punchy'],
    bpmHint: 92,
    description: 'Dusty vintage hip-hop kick with warm mid-bass thump.',
    defaultNote: 'C2',
    synthParams: {
      engine: 'drum_kick',
      startFreq: 155,
      endFreq: 54,
      pitchDecay: 0.048,
      duration: 0.26,
      drive: 1.45,
      clickMix: 0.18,
      cutoffHz: 1250
    }
  },
  {
    id: 'drum_acoustic_kick',
    name: 'Studio Acoustic Kick',
    category: 'drums',
    tags: ['kick', 'acoustic', 'natural', 'studio'],
    bpmHint: 116,
    description: 'Natural damped studio bass drum with clean beater click.',
    defaultNote: 'C2',
    synthParams: {
      engine: 'drum_kick',
      startFreq: 145,
      endFreq: 56,
      pitchDecay: 0.038,
      duration: 0.22,
      drive: 1.0,
      clickMix: 0.3,
      cutoffHz: 2200
    }
  },
  {
    id: 'drum_gabber_punch',
    name: 'Overdriven Club Kick',
    category: 'drums',
    tags: ['kick', 'hard', 'rage', 'distorted'],
    bpmHint: 148,
    description: 'Aggressive clipped high-energy club kick for rage & hyper drops.',
    defaultNote: 'C2',
    synthParams: {
      engine: 'drum_kick',
      startFreq: 260,
      endFreq: 48,
      pitchDecay: 0.072,
      duration: 0.34,
      drive: 3.4,
      clickMix: 0.36
    }
  },
  // Expanded Snares & Claps (+4)
  {
    id: 'drum_electro_snare',
    name: '80s Electro Snare',
    category: 'drums',
    tags: ['snare', 'electro', 'synthwave', 'retro'],
    bpmHint: 120,
    description: 'Crisp retro electro snare with bright white-noise snap.',
    defaultNote: 'D3',
    synthParams: {
      engine: 'drum_snare',
      toneFreq: 260,
      toneDecay: 0.075,
      noiseCutoff: 2800,
      noiseDecay: 0.24,
      noiseMix: 0.88
    }
  },
  {
    id: 'drum_tight_clap',
    name: 'Dry Street Clap',
    category: 'drums',
    tags: ['clap', 'dry', 'trap', 'tight'],
    bpmHint: 138,
    description: 'Short, punchy dry clap for modern trap & streetwear beats.',
    defaultNote: 'E3',
    synthParams: {
      engine: 'drum_clap',
      burstCount: 2,
      burstSpacing: 0.01,
      bandHz: 1850,
      decay: 0.13
    }
  },
  {
    id: 'drum_arena_clap',
    name: 'Arena Stadium Clap',
    category: 'drums',
    tags: ['clap', 'arena', 'wide', 'runway', 'epic'],
    bpmHint: 124,
    description: 'Lush 5-burst stadium handclap with wide catwalk sustain.',
    defaultNote: 'E3',
    synthParams: {
      engine: 'drum_clap',
      burstCount: 5,
      burstSpacing: 0.016,
      bandHz: 1400,
      decay: 0.32
    }
  },
  {
    id: 'drum_drill_snare',
    name: 'UK Drill Counter-Snare',
    category: 'drums',
    tags: ['snare', 'drill', 'sharp', 'uk'],
    bpmHint: 142,
    description: 'High-pitched razor-sharp snare tuned for UK drill counter patterns.',
    defaultNote: 'F#3',
    synthParams: {
      engine: 'drum_snare',
      toneFreq: 340,
      toneDecay: 0.06,
      noiseCutoff: 3400,
      noiseDecay: 0.12,
      noiseMix: 0.75
    }
  },
  // Expanded Hats, Rides & Shakers (+4)
  {
    id: 'drum_crispy_hat',
    name: 'Crispy Trap Tick Hat',
    category: 'drums',
    tags: ['hat', 'trap', 'crispy', 'fast'],
    bpmHint: 144,
    description: 'Ultra-short high-frequency tick hi-hat built for rapid triplet rolls.',
    defaultNote: 'G5',
    synthParams: {
      engine: 'drum_hat',
      highpassHz: 8800,
      decay: 0.032,
      metallicMix: 0.38
    }
  },
  {
    id: 'drum_ride_cymbal',
    name: 'Metallic Ride Cymbal',
    category: 'drums',
    tags: ['ride', 'cymbal', 'dnb', 'jazz', 'house'],
    bpmHint: 170,
    description: 'Shimmering metallic ride cymbal ideal for DnB & jazz grooves.',
    defaultNote: 'B5',
    synthParams: {
      engine: 'drum_hat',
      highpassHz: 5200,
      decay: 0.55,
      metallicMix: 0.82
    }
  },
  {
    id: 'drum_tambourine',
    name: 'Bright Tambourine',
    category: 'drums',
    tags: ['tambourine', 'latin', 'house', 'perc'],
    bpmHint: 124,
    description: 'Sparkling high-mid tambourine jingle for upbeat grooves.',
    defaultNote: 'A5',
    synthParams: {
      engine: 'drum_hat',
      highpassHz: 6800,
      decay: 0.14,
      attack: 0.008,
      metallicMix: 0.65
    }
  },
  {
    id: 'drum_vinyl_hat',
    name: 'Muted Vinyl Hat',
    category: 'drums',
    tags: ['hat', 'lofi', 'vinyl', 'chill'],
    bpmHint: 86,
    description: 'Soft dusted lo-fi hat with gentle vintage roll-off.',
    defaultNote: 'E5',
    synthParams: {
      engine: 'drum_hat',
      highpassHz: 4200,
      decay: 0.048,
      attack: 0.006,
      metallicMix: 0.18
    }
  },
  // Toms, Congas, Cowbells, Percussion & 808s (+8)
  {
    id: 'drum_low_tom',
    name: 'Deep Floor Tom',
    category: 'drums',
    tags: ['tom', 'floor', 'perc', 'tribal'],
    bpmHint: 120,
    description: 'Warm deep resonant floor tom with smooth pitch drop.',
    defaultNote: 'G2',
    synthParams: {
      engine: 'drum_tonal',
      oscType: 'sine',
      baseFreq: 130,
      pitchDrop: 0.62,
      decay: 0.28
    }
  },
  {
    id: 'drum_high_tom',
    name: 'Punchy Rack Tom',
    category: 'drums',
    tags: ['tom', 'rack', 'perc', 'fill'],
    bpmHint: 124,
    description: 'Crisp tuned mid-high tom for syncopated rhythmic fills.',
    defaultNote: 'D3',
    synthParams: {
      engine: 'drum_tonal',
      oscType: 'triangle',
      baseFreq: 240,
      pitchDrop: 0.68,
      decay: 0.2
    }
  },
  {
    id: 'drum_afro_conga',
    name: 'Afro Tuned Conga',
    category: 'drums',
    tags: ['conga', 'afro', 'latin', 'amapiano', 'perc'],
    bpmHint: 118,
    description: 'Warm woody Afro-house conga slap with organic body.',
    defaultNote: 'A3',
    synthParams: {
      engine: 'drum_tonal',
      oscType: 'sine',
      baseFreq: 315,
      pitchDrop: 0.78,
      decay: 0.16
    }
  },
  {
    id: 'drum_bongo_high',
    name: 'Snappy High Bongo',
    category: 'drums',
    tags: ['bongo', 'latin', 'perc', 'groove'],
    bpmHint: 124,
    description: 'Tight high-pitched bongo accent for Latin house & breaks.',
    defaultNote: 'E4',
    synthParams: {
      engine: 'drum_tonal',
      oscType: 'triangle',
      baseFreq: 520,
      pitchDrop: 0.82,
      decay: 0.1
    }
  },
  {
    id: 'drum_808_cowbell',
    name: 'Phonk 808 Cowbell',
    category: 'drums',
    tags: ['cowbell', 'phonk', '808', 'memphis', 'electro'],
    bpmHint: 135,
    description: 'Iconic metallic 808 cowbell for Memphis Phonk & Electro leads.',
    defaultNote: 'G#4',
    synthParams: {
      engine: 'drum_metal',
      baseFreq: 540,
      decay: 0.24
    }
  },
  {
    id: 'drum_808_distorted',
    name: 'Distorted Rage 808',
    category: 'drums',
    tags: ['808', 'bass', 'phonk', 'rage', 'heavy'],
    bpmHint: 145,
    description: 'Saturated aggressive 808 sub bass built for phonk & rage beats.',
    defaultNote: 'C2',
    synthParams: {
      engine: 'drum_808_bass',
      duration: 0.58,
      glideSec: 0.032,
      drive: 3.1,
      cutoffHz: 1150
    }
  },
  {
    id: 'drum_woodblock',
    name: 'Studio Woodblock',
    category: 'drums',
    tags: ['woodblock', 'perc', 'amapiano', 'minimal'],
    bpmHint: 114,
    description: 'Crisp hollow studio woodblock for Amapiano & spatial pulses.',
    defaultNote: 'C5',
    synthParams: {
      engine: 'drum_tonal',
      oscType: 'sine',
      baseFreq: 860,
      pitchDrop: 0.94,
      decay: 0.065
    }
  },
  {
    id: 'drum_crash_cymbal',
    name: 'Wide Transition Crash',
    category: 'drums',
    tags: ['crash', 'cymbal', 'transition', 'drop'],
    bpmHint: 128,
    description: 'Explosive shimmering crash cymbal for bar-one drop impacts.',
    defaultNote: 'C6',
    synthParams: {
      engine: 'drum_hat',
      highpassHz: 3600,
      decay: 1.15,
      attack: 0.006,
      metallicMix: 0.78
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
  },
  {
    id: 'synth_reese_bass',
    name: 'Dark Reese Bass',
    category: 'synth',
    tags: ['bass', 'reese', 'dnb', 'halftime', 'dark'],
    bpmHint: 170,
    description: 'Wide heavily detuned Reese bass with brooding sub movement.',
    defaultNote: 'C2',
    synthParams: {
      engine: 'synth',
      oscType: 'sawtooth',
      subMix: 0.55,
      detuneCents: 24,
      attack: 0.03,
      decay: 0.35,
      sustain: 0.8,
      release: 0.25,
      duration: 0.75,
      cutoffHz: 780,
      filterEnvHz: 620,
      resonance: 2.8
    }
  },
  {
    id: 'synth_fm_slap_bass',
    name: 'FM Slap Bass',
    category: 'synth',
    tags: ['bass', 'fm', 'funk', 'house', '80s'],
    bpmHint: 120,
    description: 'Punchy percussive FM metallic slap bass for funk & house.',
    defaultNote: 'E2',
    synthParams: {
      engine: 'synth',
      oscType: 'triangle',
      fmRatio: 2.0,
      fmIndex: 185,
      subMix: 0.35,
      detuneCents: 4,
      attack: 0.004,
      decay: 0.18,
      sustain: 0.25,
      release: 0.1,
      duration: 0.28,
      cutoffHz: 2400,
      filterEnvHz: 1800,
      resonance: 2.0
    }
  },
  {
    id: 'synth_wobble_sub',
    name: 'Dub Sub Growl',
    category: 'synth',
    tags: ['bass', 'dub', 'sub', 'club'],
    bpmHint: 140,
    description: 'Gritty resonant low-mid bass synth with deep club weight.',
    defaultNote: 'F1',
    synthParams: {
      engine: 'synth',
      oscType: 'square',
      subMix: 0.65,
      detuneCents: 12,
      attack: 0.015,
      decay: 0.28,
      sustain: 0.62,
      release: 0.18,
      duration: 0.45,
      cutoffHz: 480,
      filterEnvHz: 1450,
      resonance: 5.5
    }
  },
  {
    id: 'synth_crystal_bell',
    name: 'Crystal Celesta Bell',
    category: 'synth',
    tags: ['bell', 'crystal', 'trap', 'luxury', 'melody'],
    bpmHint: 136,
    description: 'Pure glassy FM celesta bell ideal for luxury & dark trap hooks.',
    defaultNote: 'C5',
    synthParams: {
      engine: 'synth',
      oscType: 'sine',
      fmRatio: 3.5,
      fmIndex: 140,
      detuneCents: 5,
      attack: 0.003,
      decay: 0.42,
      sustain: 0.08,
      release: 0.55,
      duration: 0.5,
      cutoffHz: 6800,
      filterEnvHz: 1800,
      resonance: 1.0
    }
  },
  {
    id: 'synth_kalimba_pluck',
    name: 'Organic Kalimba Pluck',
    category: 'synth',
    tags: ['kalimba', 'afro', 'amapiano', 'organic', 'pluck'],
    bpmHint: 114,
    description: 'Warm wooden Afro-house thumb piano pluck with gentle ring.',
    defaultNote: 'G4',
    synthParams: {
      engine: 'synth',
      oscType: 'sine',
      fmRatio: 4.0,
      fmIndex: 65,
      detuneCents: 3,
      attack: 0.004,
      decay: 0.22,
      sustain: 0.06,
      release: 0.28,
      duration: 0.26,
      cutoffHz: 3400,
      filterEnvHz: 1100,
      resonance: 1.2
    }
  },
  {
    id: 'synth_koto_string',
    name: 'Tokyo Koto String',
    category: 'synth',
    tags: ['koto', 'tokyo', 'cyber', 'pluck', 'string'],
    bpmHint: 126,
    description: 'Sharp plucked Eastern koto string built for cyberpunk melodies.',
    defaultNote: 'D4',
    synthParams: {
      engine: 'synth',
      oscType: 'sawtooth',
      fmRatio: 2.5,
      fmIndex: 95,
      detuneCents: 7,
      attack: 0.003,
      decay: 0.26,
      sustain: 0.08,
      release: 0.24,
      duration: 0.28,
      cutoffHz: 3600,
      filterEnvHz: 2600,
      resonance: 3.4
    }
  },
  {
    id: 'synth_supersaw_chord',
    name: 'Anthem Supersaw Stack',
    category: 'synth',
    tags: ['supersaw', 'edm', 'chords', 'wide', 'bright'],
    bpmHint: 128,
    description: 'Massive wide detuned supersaw stack for euphoric drops & chords.',
    defaultNote: 'C4',
    synthParams: {
      engine: 'synth',
      oscType: 'sawtooth',
      subMix: 0.25,
      detuneCents: 26,
      attack: 0.02,
      decay: 0.35,
      sustain: 0.72,
      release: 0.35,
      duration: 0.75,
      cutoffHz: 4600,
      filterEnvHz: 2200,
      resonance: 1.8
    }
  },
  {
    id: 'synth_analog_strings',
    name: 'Vintage Analog Strings',
    category: 'synth',
    tags: ['strings', 'vintage', 'cinematic', 'pad'],
    bpmHint: 108,
    description: 'Lush slow-attack Solina-inspired analog string ensemble.',
    defaultNote: 'C4',
    synthParams: {
      engine: 'synth',
      oscType: 'sawtooth',
      detuneCents: 18,
      attack: 0.32,
      decay: 0.45,
      sustain: 0.78,
      release: 0.75,
      duration: 1.15,
      cutoffHz: 2600,
      filterEnvHz: 950,
      resonance: 1.4
    }
  },
  {
    id: 'synth_organ_stab',
    name: '90s Garage Organ Stab',
    category: 'synth',
    tags: ['organ', 'ukg', 'house', '90s', 'stab'],
    bpmHint: 130,
    description: 'Classic percussive M1-style UK garage and deep house organ stab.',
    defaultNote: 'G3',
    synthParams: {
      engine: 'synth',
      oscType: 'triangle',
      fmRatio: 2.0,
      fmIndex: 130,
      subMix: 0.35,
      detuneCents: 6,
      attack: 0.004,
      decay: 0.14,
      sustain: 0.18,
      release: 0.12,
      duration: 0.22,
      cutoffHz: 2800,
      filterEnvHz: 1500,
      resonance: 2.1
    }
  },
  {
    id: 'synth_fm_mallet',
    name: 'Hollow FM Mallet',
    category: 'synth',
    tags: ['mallet', 'marimba', 'afrotech', 'percussive'],
    bpmHint: 120,
    description: 'Percussive hollow marimba mallet for rhythmic melodic ostinatos.',
    defaultNote: 'A3',
    synthParams: {
      engine: 'synth',
      oscType: 'sine',
      fmRatio: 3.0,
      fmIndex: 82,
      detuneCents: 2,
      attack: 0.003,
      decay: 0.19,
      sustain: 0.05,
      release: 0.22,
      duration: 0.24,
      cutoffHz: 3200,
      filterEnvHz: 900,
      resonance: 1.0
    }
  },
  {
    id: 'synth_dream_bell_pad',
    name: 'Dream Bell Pad',
    category: 'synth',
    tags: ['pad', 'bell', 'ethereal', 'dreamy', 'chords'],
    bpmHint: 100,
    description: 'Soft celestial bell-infused pad with silky slow decay.',
    defaultNote: 'E3',
    synthParams: {
      engine: 'synth',
      oscType: 'sine',
      fmRatio: 2.0,
      fmIndex: 68,
      detuneCents: 14,
      attack: 0.22,
      decay: 0.55,
      sustain: 0.65,
      release: 0.8,
      duration: 1.25,
      cutoffHz: 3400,
      filterEnvHz: 1100,
      resonance: 1.2
    }
  },
  {
    id: 'synth_chiptune_square',
    name: 'Arcade 8-Bit Square',
    category: 'synth',
    tags: ['chiptune', '8bit', 'arcade', 'retro', 'lead'],
    bpmHint: 132,
    description: 'Crisp nostalgic 8-bit video game square lead for retro AR drops.',
    defaultNote: 'C5',
    synthParams: {
      engine: 'synth',
      oscType: 'square',
      detuneCents: 0,
      attack: 0.003,
      decay: 0.12,
      sustain: 0.45,
      release: 0.08,
      duration: 0.2,
      cutoffHz: 6500,
      filterEnvHz: 0,
      resonance: 1.0
    }
  },
  {
    id: 'synth_lofi_wurlitzer',
    name: 'Dusty Lo-Fi Wurlitzer',
    category: 'synth',
    tags: ['keys', 'lofi', 'wurlitzer', 'warm', 'jazz'],
    bpmHint: 86,
    description: 'Warm vintage electric keys with mellow bark and soft attack.',
    defaultNote: 'D3',
    synthParams: {
      engine: 'synth',
      oscType: 'triangle',
      fmRatio: 1.5,
      fmIndex: 42,
      detuneCents: 8,
      attack: 0.015,
      decay: 0.38,
      sustain: 0.38,
      release: 0.4,
      duration: 0.78,
      cutoffHz: 2100,
      filterEnvHz: 650,
      resonance: 1.1
    }
  },
  {
    id: 'synth_dark_choir',
    name: 'Gothic Dark Choir',
    category: 'synth',
    tags: ['choir', 'gothic', 'dark', 'cinematic', 'drill'],
    bpmHint: 140,
    description: 'Brooding dark formant choir synth for drill & dramatic reveals.',
    defaultNote: 'D3',
    synthParams: {
      engine: 'synth',
      oscType: 'sawtooth',
      subMix: 0.25,
      detuneCents: 20,
      attack: 0.28,
      decay: 0.45,
      sustain: 0.74,
      release: 0.65,
      duration: 1.1,
      cutoffHz: 1150,
      filterEnvHz: 800,
      resonance: 3.6
    }
  },
  {
    id: 'synth_euro_pluck',
    name: 'Melodic House Pluck',
    category: 'synth',
    tags: ['pluck', 'house', 'trance', 'melodic', 'arp'],
    bpmHint: 126,
    description: 'Snappy resonant melodic house & trance chord pluck.',
    defaultNote: 'A3',
    synthParams: {
      engine: 'synth',
      oscType: 'sawtooth',
      detuneCents: 12,
      attack: 0.004,
      decay: 0.14,
      sustain: 0.08,
      release: 0.16,
      duration: 0.2,
      cutoffHz: 950,
      filterEnvHz: 3200,
      resonance: 2.6
    }
  },
  {
    id: 'synth_hyper_lead',
    name: 'Hyper Rage Lead',
    category: 'synth',
    tags: ['lead', 'hyperpop', 'rage', 'bright', 'energetic'],
    bpmHint: 148,
    description: 'Piercing detuned hyperpop/rage lead with sharp filter bite.',
    defaultNote: 'F4',
    synthParams: {
      engine: 'synth',
      oscType: 'square',
      subMix: 0.2,
      detuneCents: 22,
      attack: 0.005,
      decay: 0.15,
      sustain: 0.68,
      release: 0.16,
      duration: 0.34,
      cutoffHz: 4200,
      filterEnvHz: 2400,
      resonance: 3.2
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
  },
  {
    id: 'prog_midnight_neo_soul',
    name: 'Midnight Neo-Soul',
    chordsLabel: 'Fm9 – Bb13 – Ebmaj9 – C7',
    key: 'Eb',
    scale: 'major',
    bpmHint: 90,
    presetId: 'synth_lofi_wurlitzer',
    description: 'Silky late-night neo-soul voicings with lush 9th and 13th extensions.',
    steps: [
      { index: 0, velocity: 0.84, note: 'F3', chordNotes: ['F3', 'Ab3', 'C4', 'Eb4', 'G4'] },
      { index: 4, velocity: 0.8, note: 'Bb2', chordNotes: ['Bb2', 'D3', 'Ab3', 'C4', 'G4'] },
      { index: 8, velocity: 0.85, note: 'Eb3', chordNotes: ['Eb3', 'G3', 'Bb3', 'D4', 'F4'] },
      { index: 12, velocity: 0.82, note: 'C3', chordNotes: ['C3', 'E3', 'G3', 'Bb3'] }
    ]
  },
  {
    id: 'prog_tokyo_citypop',
    name: 'Tokyo City Pop',
    chordsLabel: 'Fmaj7 – Em7 – Dm7 – Cmaj7',
    key: 'C',
    scale: 'major',
    bpmHint: 112,
    presetId: 'synth_warm_rhodes',
    description: 'Nostalgic Tokyo midnight boulevard chord descent with glossy shimmer.',
    steps: [
      { index: 0, velocity: 0.86, note: 'F3', chordNotes: ['F3', 'A3', 'C4', 'E4'] },
      { index: 4, velocity: 0.82, note: 'E3', chordNotes: ['E3', 'G3', 'B3', 'D4'] },
      { index: 8, velocity: 0.82, note: 'D3', chordNotes: ['D3', 'F3', 'A3', 'C4'] },
      { index: 12, velocity: 0.85, note: 'C3', chordNotes: ['C3', 'E3', 'G3', 'B3'] }
    ]
  },
  {
    id: 'prog_trap_dark_bell',
    name: 'Trap Dark Bell',
    chordsLabel: 'Cm – Ab – G – Cm',
    key: 'C',
    scale: 'minor',
    bpmHint: 140,
    presetId: 'synth_crystal_bell',
    description: 'Haunting minor bell progression engineered for heavy 808 bounces.',
    steps: [
      { index: 0, velocity: 0.88, note: 'C4', chordNotes: ['C4', 'Eb4', 'G4'] },
      { index: 6, velocity: 0.84, note: 'Ab3', chordNotes: ['Ab3', 'C4', 'Eb4'] },
      { index: 10, velocity: 0.86, note: 'G3', chordNotes: ['G3', 'B3', 'D4'] },
      { index: 14, velocity: 0.82, note: 'C4', chordNotes: ['C4', 'Eb4', 'G4'] }
    ]
  },
  {
    id: 'prog_afro_sunset',
    name: 'Afro Sunset Groove',
    chordsLabel: 'Am7 – Dm7 – G9 – Cmaj7',
    key: 'A',
    scale: 'minor',
    bpmHint: 118,
    presetId: 'synth_kalimba_pluck',
    description: 'Sun-warmed syncopated Afro-house chords for energetic coastal scenes.',
    steps: [
      { index: 0, velocity: 0.85, note: 'A3', chordNotes: ['A3', 'C4', 'E4', 'G4'] },
      { index: 4, velocity: 0.82, note: 'D3', chordNotes: ['D3', 'F3', 'A3', 'C4'] },
      { index: 8, velocity: 0.84, note: 'G3', chordNotes: ['G3', 'B3', 'D4', 'F4', 'A4'] },
      { index: 12, velocity: 0.82, note: 'C3', chordNotes: ['C3', 'E3', 'G3', 'B3'] }
    ]
  },
  {
    id: 'prog_berlin_techno_stab',
    name: 'Berlin Techno Stabs',
    chordsLabel: 'Cm7 – Ebmaj7 – Fm7 – Gm7',
    key: 'C',
    scale: 'minor',
    bpmHint: 134,
    presetId: 'synth_euro_pluck',
    description: 'Hypnotic off-beat minor-7th warehouse stabs with cutting energy.',
    steps: [
      { index: 2, velocity: 0.88, note: 'C3', chordNotes: ['C3', 'Eb3', 'G3', 'Bb3'] },
      { index: 6, velocity: 0.82, note: 'Eb3', chordNotes: ['Eb3', 'G3', 'Bb3', 'D4'] },
      { index: 10, velocity: 0.86, note: 'F3', chordNotes: ['F3', 'Ab3', 'C4', 'Eb4'] },
      { index: 14, velocity: 0.84, note: 'G3', chordNotes: ['G3', 'Bb3', 'D4', 'F4'] }
    ]
  },
  {
    id: 'prog_ukg_organ',
    name: 'UK Garage Organ',
    chordsLabel: 'Gm7 – Cm9 – Ebmaj7 – D7',
    key: 'G',
    scale: 'minor',
    bpmHint: 132,
    presetId: 'synth_organ_stab',
    description: 'Skippy 2-step UK garage organ chord chops with classic London bounce.',
    steps: [
      { index: 0, velocity: 0.88, note: 'G3', chordNotes: ['G3', 'Bb3', 'D4', 'F4'] },
      { index: 3, velocity: 0.78, note: 'C3', chordNotes: ['C3', 'Eb3', 'G3', 'Bb3', 'D4'] },
      { index: 8, velocity: 0.86, note: 'Eb3', chordNotes: ['Eb3', 'G3', 'Bb3', 'D4'] },
      { index: 13, velocity: 0.82, note: 'D3', chordNotes: ['D3', 'F#3', 'A3', 'C4'] }
    ]
  },
  {
    id: 'prog_celestial_maj9',
    name: 'Celestial Maj9',
    chordsLabel: 'Dbmaj9 – Abmaj7 – Bbm9 – Gb6',
    key: 'Db',
    scale: 'major',
    bpmHint: 98,
    presetId: 'synth_dream_bell_pad',
    description: 'Transcendent floating major-9th harmony crafted for portal sanctuaries.',
    steps: [
      { index: 0, velocity: 0.84, note: 'Db3', chordNotes: ['Db3', 'F3', 'Ab3', 'C4', 'Eb4'] },
      { index: 4, velocity: 0.8, note: 'Ab2', chordNotes: ['Ab2', 'C3', 'Eb3', 'G3'] },
      { index: 8, velocity: 0.82, note: 'Bb2', chordNotes: ['Bb2', 'Db3', 'F3', 'Ab3', 'C4'] },
      { index: 12, velocity: 0.8, note: 'Gb2', chordNotes: ['Gb2', 'Bb2', 'Db3', 'Eb3'] }
    ]
  },
  {
    id: 'prog_cyber_dorian',
    name: 'Cyber Dorian',
    chordsLabel: 'Dm9 – G13 – Bbmaj7 – A7',
    key: 'D',
    scale: 'dorian',
    bpmHint: 124,
    presetId: 'synth_neon_arp',
    description: 'Sleek futuristic Dorian chord cycle balancing cool mystery and lift.',
    steps: [
      { index: 0, velocity: 0.86, note: 'D3', chordNotes: ['D3', 'F3', 'A3', 'C4', 'E4'] },
      { index: 4, velocity: 0.84, note: 'G3', chordNotes: ['G3', 'B3', 'D4', 'F4', 'E5'] },
      { index: 8, velocity: 0.84, note: 'Bb2', chordNotes: ['Bb2', 'D3', 'F3', 'A3'] },
      { index: 12, velocity: 0.86, note: 'A2', chordNotes: ['A2', 'C#3', 'E3', 'G3'] }
    ]
  },
  {
    id: 'prog_lofi_rainy_jazz',
    name: 'Rainy Loft Jazz',
    chordsLabel: 'Em9 – A13 – Dmaj9 – Bm7',
    key: 'D',
    scale: 'major',
    bpmHint: 84,
    presetId: 'synth_lofi_wurlitzer',
    description: 'Warm nostalgic ii–V–I–vi jazz chords made for chill rainy vibes.',
    steps: [
      { index: 0, velocity: 0.8, note: 'E3', chordNotes: ['E3', 'G3', 'B3', 'D4', 'F#4'] },
      { index: 4, velocity: 0.78, note: 'A2', chordNotes: ['A2', 'C#3', 'G3', 'B3', 'F#4'] },
      { index: 8, velocity: 0.82, note: 'D3', chordNotes: ['D3', 'F#3', 'A3', 'C#4', 'E4'] },
      { index: 12, velocity: 0.78, note: 'B2', chordNotes: ['B2', 'D3', 'F#3', 'A3'] }
    ]
  },
  {
    id: 'prog_cinematic_epic',
    name: 'Cinematic Epic Anthem',
    chordsLabel: 'Cm – Ab – Eb – Bb',
    key: 'C',
    scale: 'minor',
    bpmHint: 116,
    presetId: 'synth_brass_swell',
    description: 'Bold widescreen hero progression for dramatic 3D product showcases.',
    steps: [
      { index: 0, velocity: 0.9, note: 'C3', chordNotes: ['C3', 'Eb3', 'G3', 'C4'] },
      { index: 4, velocity: 0.86, note: 'Ab2', chordNotes: ['Ab2', 'C3', 'Eb3', 'Ab3'] },
      { index: 8, velocity: 0.88, note: 'Eb3', chordNotes: ['Eb3', 'G3', 'Bb3', 'Eb4'] },
      { index: 12, velocity: 0.86, note: 'Bb2', chordNotes: ['Bb2', 'D3', 'F3', 'Bb3'] }
    ]
  },
  {
    id: 'prog_house_euphoria',
    name: 'House Euphoria',
    chordsLabel: 'Am7 – Fmaj7 – Dm9 – Em7',
    key: 'A',
    scale: 'minor',
    bpmHint: 126,
    presetId: 'synth_supersaw_chord',
    description: 'Hands-up festival & runway club supersaw progression.',
    steps: [
      { index: 0, velocity: 0.86, note: 'A3', chordNotes: ['A3', 'C4', 'E4', 'G4'] },
      { index: 4, velocity: 0.84, note: 'F3', chordNotes: ['F3', 'A3', 'C4', 'E4'] },
      { index: 8, velocity: 0.84, note: 'D3', chordNotes: ['D3', 'F3', 'A3', 'C4', 'E4'] },
      { index: 12, velocity: 0.82, note: 'E3', chordNotes: ['E3', 'G3', 'B3', 'D4'] }
    ]
  },
  {
    id: 'prog_gothic_cathedral',
    name: 'Gothic Cathedral',
    chordsLabel: 'Dm – Bb – Gm – A',
    key: 'D',
    scale: 'minor',
    bpmHint: 130,
    presetId: 'synth_dark_choir',
    description: 'Dark monumental choir cadence with dramatic harmonic minor pull.',
    steps: [
      { index: 0, velocity: 0.88, note: 'D3', chordNotes: ['D3', 'F3', 'A3'] },
      { index: 4, velocity: 0.84, note: 'Bb2', chordNotes: ['Bb2', 'D3', 'F3'] },
      { index: 8, velocity: 0.84, note: 'G2', chordNotes: ['G2', 'Bb2', 'D3'] },
      { index: 12, velocity: 0.88, note: 'A2', chordNotes: ['A2', 'C#3', 'E3'] }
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
  },
  {
    id: 'sfx_warp_portal_exit',
    name: 'Warp Portal Exit',
    category: 'sfx',
    tags: ['portal', 'exit', 'whoosh', 'warp'],
    bpmHint: 120,
    description: 'Dimensional deceleration sweep and sub settle for exiting AR portals.',
    synthParams: { engine: 'sfx', sfxType: 'warp_portal_exit', duration: 1.0 }
  },
  {
    id: 'sfx_crystal_chime_arp',
    name: 'Crystal Chime Arpeggio',
    category: 'sfx',
    tags: ['crystal', 'chime', 'luxury', 'unlock', 'harp'],
    bpmHint: 120,
    description: 'Ascending pentatonic crystal harp chime ideal for luxury reveals.',
    synthParams: { engine: 'sfx', sfxType: 'crystal_chime_arp', duration: 1.1 }
  },
  {
    id: 'sfx_cyber_scan_beam',
    name: 'Cyber Scan Beam',
    category: 'sfx',
    tags: ['scan', 'telemetry', 'hud', 'cyber', 'scifi'],
    bpmHint: 120,
    description: 'Rhythmic sweeping telemetry scanner pulse for tracking acquisition.',
    synthParams: { engine: 'sfx', sfxType: 'cyber_scan_beam', duration: 0.7 }
  },
  {
    id: 'sfx_power_down',
    name: 'Voltage Power Down',
    category: 'sfx',
    tags: ['targetLost', 'power', 'shutdown', 'scifi'],
    bpmHint: 120,
    description: 'Smooth downward turbine voltage spin-down ideal for Target Lost.',
    synthParams: { engine: 'sfx', sfxType: 'power_down', duration: 0.95 }
  },
  {
    id: 'sfx_plasma_ignition',
    name: 'Plasma Ignition',
    category: 'sfx',
    tags: ['plasma', 'fire', 'energy', 'portal', 'ignite'],
    bpmHint: 120,
    description: 'Crackling resonant plasma flare and energy snap for portal activation.',
    synthParams: { engine: 'sfx', sfxType: 'plasma_ignition', duration: 0.75 }
  },
  {
    id: 'sfx_metallic_clang',
    name: 'Forged Steel Clang',
    category: 'sfx',
    tags: ['metal', 'sword', 'armor', 'impact', 'clang'],
    bpmHint: 120,
    description: 'Heavy forged steel impact with rich inharmonic metallic ring.',
    synthParams: { engine: 'sfx', sfxType: 'metallic_clang', duration: 1.0 }
  },
  {
    id: 'sfx_digital_confirm',
    name: 'Digital Triad Confirm',
    category: 'sfx',
    tags: ['ui', 'confirm', 'tap', 'success'],
    bpmHint: 120,
    description: 'Clean ascending 3-note futuristic UI confirmation triad.',
    synthParams: { engine: 'sfx', sfxType: 'digital_confirm', duration: 0.35 }
  },
  {
    id: 'sfx_error_buzz',
    name: 'System Error Buzz',
    category: 'sfx',
    tags: ['error', 'locked', 'warning', 'ui'],
    bpmHint: 120,
    description: 'Short dual-pulse low warning buzz for locked or invalid states.',
    synthParams: { engine: 'sfx', sfxType: 'error_buzz', duration: 0.3 }
  },
  {
    id: 'sfx_camera_shutter',
    name: 'Camera Snapshot Shutter',
    category: 'sfx',
    tags: ['camera', 'photo', 'capture', 'shutter'],
    bpmHint: 120,
    description: 'Crisp mechanical twin-click camera shutter for AR captures.',
    synthParams: { engine: 'sfx', sfxType: 'camera_shutter', duration: 0.14 }
  },
  {
    id: 'sfx_water_droplet',
    name: 'Liquid Water Droplet',
    category: 'sfx',
    tags: ['water', 'liquid', 'droplet', 'organic', 'nature'],
    bpmHint: 120,
    description: 'Resonant upward pitch-bubble liquid droplet plop.',
    synthParams: { engine: 'sfx', sfxType: 'water_droplet', duration: 0.22 }
  },
  {
    id: 'sfx_wind_gust',
    name: 'Atmospheric Wind Gust',
    category: 'sfx',
    tags: ['wind', 'nature', 'foliage', 'whoosh', 'breeze'],
    bpmHint: 120,
    description: 'Wide organic atmospheric breeze gust for outdoor foliage scenes.',
    synthParams: { engine: 'sfx', sfxType: 'wind_gust', duration: 1.4 }
  },
  {
    id: 'sfx_fire_crackle',
    name: 'Ember Fire Crackle',
    category: 'sfx',
    tags: ['fire', 'embers', 'spark', 'particles'],
    bpmHint: 120,
    description: 'Warm ember pop and spark burst pairing with fire particle bursts.',
    synthParams: { engine: 'sfx', sfxType: 'fire_crackle', duration: 0.42 }
  },
  {
    id: 'sfx_coin_collect',
    name: 'Luxury Reward Ping',
    category: 'sfx',
    tags: ['reward', 'coin', 'collect', 'badge', 'unlock'],
    bpmHint: 120,
    description: 'Bright dual-tone luxury reward chime for collectible interactions.',
    synthParams: { engine: 'sfx', sfxType: 'coin_collect', duration: 0.55 }
  },
  {
    id: 'sfx_teleport_blink',
    name: 'Teleport Phase Blink',
    category: 'sfx',
    tags: ['teleport', 'swap', 'blink', 'scifi'],
    bpmHint: 120,
    description: 'Instantaneous FM phase-shift blink ideal for variant swaps.',
    synthParams: { engine: 'sfx', sfxType: 'teleport_blink', duration: 0.32 }
  },
  {
    id: 'sfx_shield_activate',
    name: 'Energy Shield Activate',
    category: 'sfx',
    tags: ['shield', 'aura', 'cyber', 'protect'],
    bpmHint: 120,
    description: 'Harmonically rich resonant energy dome activation hum.',
    synthParams: { engine: 'sfx', sfxType: 'shield_activate', duration: 0.95 }
  },
  {
    id: 'sfx_sub_thud',
    name: 'Cinematic Sub Thud',
    category: 'sfx',
    tags: ['thud', 'landing', 'impact', 'sub'],
    bpmHint: 120,
    description: 'Ultra-tight cinematic low-end landing thud for heavy drops.',
    synthParams: { engine: 'sfx', sfxType: 'sub_thud', duration: 0.28 }
  },
  {
    id: 'sfx_starlight_twinkle',
    name: 'Starlight Twinkle Cluster',
    category: 'sfx',
    tags: ['starlight', 'celestial', 'glitter', 'particles'],
    bpmHint: 120,
    description: 'Delicate high-altitude celestial sparkle cascade.',
    synthParams: { engine: 'sfx', sfxType: 'starlight_twinkle', duration: 1.05 }
  },
  {
    id: 'sfx_vinyl_scratch',
    name: 'Turntable Vinyl Scratch',
    category: 'sfx',
    tags: ['vinyl', 'dj', 'scratch', 'hiphop', 'streetwear'],
    bpmHint: 120,
    description: 'Quick DJ turntable pitch-zip accent for streetwear drops.',
    synthParams: { engine: 'sfx', sfxType: 'vinyl_scratch', duration: 0.34 }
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
  },
  {
    id: 'cadence_phonk_cowbell',
    name: 'Memphis Phonk Drift',
    bpm: 135,
    swing: 0.04,
    totalSteps: 16,
    key: 'C',
    scale: 'minor',
    tags: ['phonk', 'cowbell', 'drift', '808', 'streetwear'],
    description: 'Distorted 808 drive, iconic Memphis cowbell rhythm, and crisp trap hats.',
    tracks: [
      {
        name: 'Distorted 808',
        category: 'drums',
        presetId: 'drum_808_distorted',
        volume: 0.9,
        steps: stepsFromIndices([
          { index: 0, note: 'C2', velocity: 0.95 },
          { index: 6, note: 'C2', velocity: 0.86 },
          { index: 10, note: 'Ab1', velocity: 0.92 },
          { index: 14, note: 'G1', velocity: 0.88 }
        ])
      },
      {
        name: 'Phonk Snare',
        category: 'drums',
        presetId: 'drum_trap_snare',
        volume: 0.85,
        steps: stepsFromIndices([4, 12], 0.92)
      },
      {
        name: '808 Cowbell Riff',
        category: 'drums',
        presetId: 'drum_808_cowbell',
        volume: 0.72,
        steps: stepsFromIndices([0, 2, 5, 8, 10, 13, 15], 0.82)
      },
      {
        name: 'Crispy Phonk Hats',
        category: 'drums',
        presetId: 'drum_crispy_hat',
        volume: 0.58,
        steps: stepsFromIndices([0, 2, 4, 6, 8, 10, 12, 14, 15], 0.72)
      }
    ]
  },
  {
    id: 'cadence_amapiano_log',
    name: 'Amapiano Log Groove',
    bpm: 114,
    swing: 0.16,
    totalSteps: 16,
    key: 'A',
    scale: 'minor',
    tags: ['amapiano', 'afro', 'logdrum', 'shaker', 'groove'],
    description: 'Swung South African Amapiano shaker pocket, log-drum bounce, and congas.',
    tracks: [
      {
        name: 'Soft Amapiano Kick',
        category: 'drums',
        presetId: 'drum_lofi_kick',
        volume: 0.82,
        steps: stepsFromIndices([0, 4, 8, 12], 0.86)
      },
      {
        name: 'Log Drum Bounce',
        category: 'drums',
        presetId: 'drum_low_tom',
        volume: 0.88,
        steps: stepsFromIndices([0, 3, 6, 10, 13, 15], 0.88)
      },
      {
        name: 'Amapiano Shaker',
        category: 'drums',
        presetId: 'drum_shaker',
        volume: 0.68,
        steps: stepsFromIndices([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], 0.64)
      },
      {
        name: 'Afro Conga & Block',
        category: 'drums',
        presetId: 'drum_afro_conga',
        volume: 0.65,
        steps: stepsFromIndices([2, 7, 11, 14], 0.78)
      }
    ]
  },
  {
    id: 'cadence_liquid_dnb',
    name: 'Liquid Drum & Bass',
    bpm: 172,
    swing: 0.0,
    totalSteps: 16,
    key: 'F',
    scale: 'minor',
    tags: ['dnb', 'liquid', 'fast', 'breakbeat', 'reese'],
    description: 'Rolling 172 BPM two-step breakbeat with shimmering rides and deep Reese sub.',
    tracks: [
      {
        name: 'DnB Punch Kick',
        category: 'drums',
        presetId: 'drum_punch_kick',
        volume: 0.9,
        steps: stepsFromIndices([0, 10], 0.94)
      },
      {
        name: 'Snappy DnB Snare',
        category: 'drums',
        presetId: 'drum_electro_snare',
        volume: 0.86,
        steps: stepsFromIndices([4, 12], 0.94)
      },
      {
        name: 'Liquid Ride',
        category: 'drums',
        presetId: 'drum_ride_cymbal',
        volume: 0.56,
        steps: stepsFromIndices([0, 2, 4, 6, 8, 10, 12, 14], 0.68)
      },
      {
        name: 'Reese Sub Line',
        category: 'synth',
        presetId: 'synth_reese_bass',
        volume: 0.76,
        steps: stepsFromIndices([
          { index: 0, note: 'F1', velocity: 0.9 },
          { index: 8, note: 'Db1', velocity: 0.84 },
          { index: 12, note: 'Eb1', velocity: 0.86 }
        ])
      }
    ]
  },
  {
    id: 'cadence_berlin_techno',
    name: 'Berlin Warehouse Techno',
    bpm: 134,
    swing: 0.04,
    totalSteps: 16,
    key: 'C',
    scale: 'minor',
    tags: ['techno', 'berlin', 'acid', 'warehouse', '4x4'],
    description: 'Relentless warehouse 4/4 kick, offbeat hats, and squelchy 303 acid line.',
    tracks: [
      {
        name: 'Berlin Kick',
        category: 'drums',
        presetId: 'drum_sub_techno_kick',
        volume: 0.92,
        steps: stepsFromIndices([0, 4, 8, 12], 0.95)
      },
      {
        name: 'Offbeat Open Hat',
        category: 'drums',
        presetId: 'drum_open_hat',
        volume: 0.64,
        steps: stepsFromIndices([2, 6, 10, 14], 0.8)
      },
      {
        name: 'Acid 303 Sequence',
        category: 'synth',
        presetId: 'synth_acid_303',
        volume: 0.72,
        steps: stepsFromIndices([
          { index: 0, note: 'C2', velocity: 0.88 },
          { index: 3, note: 'Eb2', velocity: 0.76 },
          { index: 6, note: 'C2', velocity: 0.82 },
          { index: 10, note: 'G2', velocity: 0.9 },
          { index: 14, note: 'Bb1', velocity: 0.8 }
        ])
      },
      {
        name: 'Industrial Metal Tick',
        category: 'drums',
        presetId: 'drum_perc_tick',
        volume: 0.56,
        steps: stepsFromIndices([1, 7, 9, 15], 0.7)
      }
    ]
  },
  {
    id: 'cadence_reggaeton_dembow',
    name: 'Reggaeton Dembow',
    bpm: 96,
    swing: 0.06,
    totalSteps: 16,
    key: 'G',
    scale: 'minor',
    tags: ['reggaeton', 'dembow', 'latin', 'bounce'],
    description: 'Iconic syncopated Dembow kick-and-snare bounce with warm sub pulse.',
    tracks: [
      {
        name: 'Dembow Kick',
        category: 'drums',
        presetId: 'drum_punch_kick',
        volume: 0.92,
        steps: stepsFromIndices([0, 4, 8, 12], 0.95)
      },
      {
        name: 'Dembow Snare',
        category: 'drums',
        presetId: 'drum_trap_snare',
        volume: 0.86,
        steps: stepsFromIndices([3, 6, 11, 14], 0.9)
      },
      {
        name: 'Wood Rim Accent',
        category: 'drums',
        presetId: 'drum_rimshot',
        volume: 0.68,
        steps: stepsFromIndices([3, 11], 0.82)
      },
      {
        name: 'Sub Pulse',
        category: 'drums',
        presetId: 'drum_808_glide_bass',
        volume: 0.78,
        steps: stepsFromIndices([
          { index: 0, note: 'G1', velocity: 0.9 },
          { index: 6, note: 'G1', velocity: 0.8 },
          { index: 8, note: 'Eb1', velocity: 0.88 },
          { index: 14, note: 'F1', velocity: 0.84 }
        ])
      }
    ]
  },
  {
    id: 'cadence_cyber_electro',
    name: 'Cyber Electro-Funk',
    bpm: 128,
    swing: 0.0,
    totalSteps: 16,
    key: 'E',
    scale: 'minor',
    tags: ['electro', 'cyber', 'funk', 'retro', 'robotic'],
    description: 'Syncopated 808 electro-funk break with cowbell hits and FM slap bass.',
    tracks: [
      {
        name: 'Electro Kick',
        category: 'drums',
        presetId: 'drum_808_sub',
        volume: 0.9,
        steps: stepsFromIndices([0, 6, 10], 0.92, 'E2')
      },
      {
        name: '80s Electro Snare',
        category: 'drums',
        presetId: 'drum_electro_snare',
        volume: 0.85,
        steps: stepsFromIndices([4, 12], 0.94)
      },
      {
        name: 'Electro Cowbell',
        category: 'drums',
        presetId: 'drum_808_cowbell',
        volume: 0.6,
        steps: stepsFromIndices([2, 7, 14], 0.78)
      },
      {
        name: 'FM Slap Bassline',
        category: 'synth',
        presetId: 'synth_fm_slap_bass',
        volume: 0.76,
        steps: stepsFromIndices([
          { index: 0, note: 'E2', velocity: 0.9 },
          { index: 3, note: 'G2', velocity: 0.82 },
          { index: 6, note: 'E2', velocity: 0.84 },
          { index: 10, note: 'B1', velocity: 0.88 },
          { index: 14, note: 'D2', velocity: 0.82 }
        ])
      }
    ]
  },
  {
    id: 'cadence_future_garage',
    name: 'Future Garage Mist',
    bpm: 130,
    swing: 0.26,
    totalSteps: 16,
    key: 'C',
    scale: 'minor',
    tags: ['future garage', 'burial', 'moody', 'swung', 'ambient'],
    description: 'Moody late-night swung garage with rimshots, vinyl hats, and deep sub.',
    tracks: [
      {
        name: 'Deep Garage Kick',
        category: 'drums',
        presetId: 'drum_lofi_kick',
        volume: 0.88,
        steps: stepsFromIndices([0, 10], 0.9)
      },
      {
        name: 'Rimshot Pocket',
        category: 'drums',
        presetId: 'drum_rimshot',
        volume: 0.8,
        reverbSend: 0.35,
        steps: stepsFromIndices([4, 12, { index: 14, velocity: 0.55 }], 0.85)
      },
      {
        name: 'Vinyl Shuffle Hat',
        category: 'drums',
        presetId: 'drum_vinyl_hat',
        volume: 0.62,
        steps: stepsFromIndices([2, 5, 7, 10, 13, 15], 0.74)
      },
      {
        name: 'Sub Glide',
        category: 'drums',
        presetId: 'drum_808_glide_bass',
        volume: 0.78,
        steps: stepsFromIndices([
          { index: 0, note: 'C1', velocity: 0.86 },
          { index: 8, note: 'Ab1', velocity: 0.8 }
        ])
      }
    ]
  },
  {
    id: 'cadence_hyperpop_rage',
    name: 'Hyperpop Rage Drop',
    bpm: 148,
    swing: 0.0,
    totalSteps: 16,
    key: 'F',
    scale: 'minor',
    tags: ['hyperpop', 'rage', 'trap', 'energetic', 'festival'],
    description: 'High-octane rage trap with distorted 808s, arena claps, and hyper lead stabs.',
    tracks: [
      {
        name: 'Overdriven Kick',
        category: 'drums',
        presetId: 'drum_gabber_punch',
        volume: 0.88,
        steps: stepsFromIndices([0, 6, 10], 0.95)
      },
      {
        name: 'Arena Clap',
        category: 'drums',
        presetId: 'drum_arena_clap',
        volume: 0.84,
        steps: stepsFromIndices([4, 12], 0.92)
      },
      {
        name: 'Crispy Rage Hats',
        category: 'drums',
        presetId: 'drum_crispy_hat',
        volume: 0.64,
        steps: stepsFromIndices([0, 2, 3, 4, 6, 8, 10, 11, 12, 14, 15], 0.8)
      },
      {
        name: 'Hyper Synth Hook',
        category: 'synth',
        presetId: 'synth_hyper_lead',
        volume: 0.66,
        steps: stepsFromIndices([
          { index: 0, note: 'F4', velocity: 0.86 },
          { index: 3, note: 'Ab4', velocity: 0.82 },
          { index: 6, note: 'C5', velocity: 0.88 },
          { index: 10, note: 'Bb4', velocity: 0.84 },
          { index: 14, note: 'Ab4', velocity: 0.8 }
        ])
      }
    ]
  },
  {
    id: 'cadence_latin_house',
    name: 'Latin House Fiesta',
    bpm: 124,
    swing: 0.12,
    totalSteps: 16,
    key: 'D',
    scale: 'minor',
    tags: ['latin', 'house', 'conga', 'bongo', 'summer'],
    description: 'Sunlit Latin club groove packed with congas, bongos, and tambourine.',
    tracks: [
      {
        name: 'Latin House Kick',
        category: 'drums',
        presetId: 'drum_punch_kick',
        volume: 0.9,
        steps: stepsFromIndices([0, 4, 8, 12], 0.92)
      },
      {
        name: 'Tuned Conga',
        category: 'drums',
        presetId: 'drum_afro_conga',
        volume: 0.78,
        steps: stepsFromIndices([2, 6, 11, 14], 0.84)
      },
      {
        name: 'High Bongo Fill',
        category: 'drums',
        presetId: 'drum_bongo_high',
        volume: 0.66,
        steps: stepsFromIndices([3, 9, 13, 15], 0.78)
      },
      {
        name: 'Bright Tambourine',
        category: 'drums',
        presetId: 'drum_tambourine',
        volume: 0.62,
        steps: stepsFromIndices([2, 6, 10, 14], 0.74)
      }
    ]
  },
  {
    id: 'cadence_industrial_ebm',
    name: 'Cyber Runway EBM',
    bpm: 122,
    swing: 0.0,
    totalSteps: 16,
    key: 'E',
    scale: 'phrygian',
    tags: ['ebm', 'industrial', 'cyber', 'runway', 'dark'],
    description: 'Dark cyberpunk runway EBM stomp with metallic clangs and rolling 16th bass.',
    tracks: [
      {
        name: 'Industrial Stomp',
        category: 'drums',
        presetId: 'drum_industrial_stomp',
        volume: 0.92,
        steps: stepsFromIndices([0, 4, 8, 12], 0.95)
      },
      {
        name: 'Anvil Strike',
        category: 'drums',
        presetId: 'drum_metal_hit',
        volume: 0.64,
        steps: stepsFromIndices([4, 12], 0.85)
      },
      {
        name: 'EBM Saw Bass',
        category: 'synth',
        presetId: 'synth_sub_saw',
        volume: 0.8,
        steps: stepsFromIndices([
          { index: 0, note: 'E1', velocity: 0.9 },
          { index: 2, note: 'E2', velocity: 0.8 },
          { index: 4, note: 'E1', velocity: 0.9 },
          { index: 6, note: 'F2', velocity: 0.84 },
          { index: 8, note: 'E1', velocity: 0.9 },
          { index: 10, note: 'E2', velocity: 0.8 },
          { index: 12, note: 'G1', velocity: 0.88 },
          { index: 14, note: 'F1', velocity: 0.86 }
        ])
      }
    ]
  },
  {
    id: 'cadence_rnb_velvet',
    name: 'Velvet R&B Slow Jam',
    bpm: 90,
    swing: 0.2,
    totalSteps: 16,
    key: 'Eb',
    scale: 'major',
    tags: ['rnb', 'smooth', 'velvet', 'luxury', 'slow'],
    description: 'Smooth modern R&B pocket with muted knock, tight clap, and warm sub.',
    tracks: [
      {
        name: 'Velvet Kick',
        category: 'drums',
        presetId: 'drum_boom_kick',
        volume: 0.86,
        steps: stepsFromIndices([0, 7, 10], 0.88)
      },
      {
        name: 'Soft Street Clap',
        category: 'drums',
        presetId: 'drum_tight_clap',
        volume: 0.78,
        reverbSend: 0.3,
        steps: stepsFromIndices([4, 12], 0.86)
      },
      {
        name: 'Vinyl Hats',
        category: 'drums',
        presetId: 'drum_vinyl_hat',
        volume: 0.56,
        steps: stepsFromIndices([0, 2, 4, 6, 8, 10, 12, 14, 15], 0.68)
      },
      {
        name: 'Warm 808 Sub',
        category: 'drums',
        presetId: 'drum_808_glide_bass',
        volume: 0.74,
        steps: stepsFromIndices([
          { index: 0, note: 'F1', velocity: 0.84 },
          { index: 8, note: 'Eb1', velocity: 0.82 }
        ])
      }
    ]
  },
  {
    id: 'cadence_breakbeat_funk',
    name: 'Classic Breakbeat Funk',
    bpm: 116,
    swing: 0.15,
    totalSteps: 16,
    key: 'E',
    scale: 'minor',
    tags: ['breakbeat', 'funk', 'retro', 'groove', 'street'],
    description: 'Punchy acoustic breakbeat with ghost snares, high toms, and funky slap bass.',
    tracks: [
      {
        name: 'Acoustic Kick',
        category: 'drums',
        presetId: 'drum_acoustic_kick',
        volume: 0.9,
        steps: stepsFromIndices([0, 6, 10], 0.92)
      },
      {
        name: 'Breakbeat Snare',
        category: 'drums',
        presetId: 'drum_lofi_snare',
        volume: 0.86,
        steps: stepsFromIndices([4, { index: 7, velocity: 0.5 }, 12, { index: 15, velocity: 0.55 }], 0.92)
      },
      {
        name: 'Funk Closed Hat',
        category: 'drums',
        presetId: 'drum_closed_hat',
        volume: 0.6,
        steps: stepsFromIndices([0, 2, 4, 6, 8, 10, 12, 14], 0.74)
      },
      {
        name: 'High Tom Accent',
        category: 'drums',
        presetId: 'drum_high_tom',
        volume: 0.62,
        steps: stepsFromIndices([13, 14], 0.78)
      }
    ]
  },
  {
    id: 'cadence_dub_steppers',
    name: 'Deep Dub Steppers',
    bpm: 140,
    swing: 0.1,
    totalSteps: 16,
    key: 'F',
    scale: 'minor',
    tags: ['dub', 'steppers', 'reggae', 'bass', 'echo'],
    description: 'Heavy echoing dub steppers with deep wobble sub and skanking rimshot.',
    tracks: [
      {
        name: 'Steppers Kick',
        category: 'drums',
        presetId: 'drum_808_sub',
        volume: 0.92,
        steps: stepsFromIndices([0, 4, 8, 12], 0.92, 'F1')
      },
      {
        name: 'Dub Echo Rim',
        category: 'drums',
        presetId: 'drum_rimshot',
        volume: 0.82,
        delaySend: 0.55,
        steps: stepsFromIndices([8], 0.92)
      },
      {
        name: 'Dub Shaker',
        category: 'drums',
        presetId: 'drum_shaker',
        volume: 0.6,
        steps: stepsFromIndices([2, 6, 10, 14], 0.76)
      },
      {
        name: 'Wobble Sub',
        category: 'synth',
        presetId: 'synth_wobble_sub',
        volume: 0.78,
        steps: stepsFromIndices([
          { index: 0, note: 'F1', velocity: 0.9 },
          { index: 6, note: 'Ab1', velocity: 0.84 },
          { index: 12, note: 'Eb1', velocity: 0.86 }
        ])
      }
    ]
  },
  {
    id: 'cadence_ambient_pulse',
    name: 'Ambient Luxury Pulse',
    bpm: 100,
    swing: 0.08,
    totalSteps: 16,
    key: 'C',
    scale: 'minor',
    tags: ['ambient', 'luxury', 'minimal', 'glass', 'boutique'],
    description: 'Ultra-refined spatial heartbeat with woodblock ticks and sparkling glass plucks.',
    tracks: [
      {
        name: 'Soft Heartbeat Kick',
        category: 'drums',
        presetId: 'drum_lofi_kick',
        volume: 0.72,
        steps: stepsFromIndices([0, 8], 0.78)
      },
      {
        name: 'Studio Woodblock',
        category: 'drums',
        presetId: 'drum_woodblock',
        volume: 0.58,
        delaySend: 0.35,
        steps: stepsFromIndices([3, 11, 14], 0.7)
      },
      {
        name: 'Glass Pluck Motif',
        category: 'synth',
        presetId: 'synth_glass_pluck',
        volume: 0.66,
        reverbSend: 0.45,
        delaySend: 0.3,
        steps: stepsFromIndices([
          { index: 0, note: 'C4', velocity: 0.8 },
          { index: 4, note: 'G4', velocity: 0.74 },
          { index: 6, note: 'Eb4', velocity: 0.76 },
          { index: 10, note: 'Bb4', velocity: 0.82 },
          { index: 14, note: 'G4', velocity: 0.72 }
        ])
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
