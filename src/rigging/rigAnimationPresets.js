/**
 * Rig Animation Preset Library — 56 Procedural Skeletal Animation Presets
 * for Humanoid, Quadruped, Avian/Winged, and Custom/Freeform Bone Rigs.
 *
 * Every preset produces smooth, loop-safe local bone Euler deltas (converted to
 * QuaternionKeyframeTracks relative to each bone's rest pose) and height-scaled
 * root-motion position offsets (Hips / Pelvis / Root), so animations look physically
 * grounded regardless of model scale.
 */

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

export const RIG_PRESET_CATEGORIES = [
  'All',
  'Idle',
  'Locomotion',
  'Action',
  'Emote & Dance',
  'Aerial',
  'Creature',
  'Chain'
];

// Helper: sine / cosine shortcuts for phase p in [0, 1]
const sinP = (p) => Math.sin(p * TAU);
const cosP = (p) => Math.cos(p * TAU);
const sin2P = (p) => Math.sin(p * TAU * 2);
const cos2P = (p) => Math.cos(p * TAU * 2);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smoothPulse = (p, center, width) => {
  const d = Math.abs(p - center) / Math.max(1e-4, width);
  if (d >= 1) return 0;
  return 0.5 * (1 + Math.cos(d * Math.PI));
};

/**
 * Normalizes a bone name for tolerant matching across both `UpperArm.L` and `UpperArm_L`.
 */
function canonicalBoneName(name = '') {
  return String(name || '').replace(/_(L|R)$/i, '.$1');
}

// ============================================================================
// 1. HUMANOID PRESETS (22)
// ============================================================================

const HUMANOID_PRESETS = [
  {
    id: 'humanoid_idle',
    name: 'Idle Breathing',
    rigTypes: ['humanoid'],
    category: 'Idle',
    icon: 'self_improvement',
    duration: 3.2,
    loopMode: 'repeat',
    samples: 17,
    description: 'Relaxed chest breathing, gentle arm sway, and subtle head movement',
    evaluate: (p) => {
      const b = sinP(p);
      const sway = sinP(p * 0.5);
      return {
        rootPos: { bone: 'Hips', offset: [0, b * 0.008, 0] },
        rot: {
          Hips: [0, sway * 3, sway * 1.5],
          Spine: [b * 2.5, 0, 0],
          Chest: [b * 3.5, -sway * 2, 0],
          Neck: [-b * 1.5, sway * 4, 0],
          Head: [-b * 1.5, sway * 5, sinP(p) * 2],
          'Shoulder.L': [0, 0, -b * 2.5],
          'Shoulder.R': [0, 0, b * 2.5],
          'UpperArm.L': [-4, 0, -65 - b * 2],
          'UpperArm.R': [-4, 0, 65 + b * 2],
          'Forearm.L': [0, -(14 + b * 2), 0],
          'Forearm.R': [0, 14 + b * 2, 0]
        }
      };
    }
  },
  {
    id: 'humanoid_hero_idle',
    name: 'Heroic Stance',
    rigTypes: ['humanoid'],
    category: 'Idle',
    icon: 'shield',
    duration: 2.8,
    loopMode: 'repeat',
    samples: 17,
    description: 'Confident superhero stance with strong chest breathing and ready fists',
    evaluate: (p) => {
      const b = sinP(p);
      return {
        rootPos: { bone: 'Hips', offset: [0, -0.02 + b * 0.006, 0] },
        rot: {
          Spine: [-4 + b * 2, 0, 0],
          Chest: [-5 + b * 3, 0, 0],
          Head: [4 - b * 2, sinP(p) * 4, 0],
          'UpperArm.L': [-12, 0, -52 - b * 3],
          'UpperArm.R': [-12, 0, 52 + b * 3],
          'Forearm.L': [0, -28, 0],
          'Forearm.R': [0, 28, 0],
          'Thigh.L': [-6, 0, 8],
          'Thigh.R': [-6, 0, -8],
          'Shin.L': [10, 0, 0],
          'Shin.R': [10, 0, 0]
        }
      };
    }
  },
  {
    id: 'humanoid_alert_look',
    name: 'Look Around / Scan',
    rigTypes: ['humanoid'],
    category: 'Idle',
    icon: 'visibility',
    duration: 4.0,
    loopMode: 'repeat',
    samples: 21,
    description: 'Curious left-to-right scanning head turn with natural torso follow',
    evaluate: (p) => {
      const look = sinP(p);
      const b = sin2P(p);
      return {
        rootPos: { bone: 'Hips', offset: [0, b * 0.006, 0] },
        rot: {
          Spine: [b * 2, look * 8, 0],
          Chest: [b * 2, look * 12, 0],
          Neck: [0, look * 18, 0],
          Head: [sin2P(p) * 6, look * 28, look * 4],
          'UpperArm.L': [-4, 0, -64],
          'UpperArm.R': [-4, 0, 64],
          'Forearm.L': [0, -15, 0],
          'Forearm.R': [0, 15, 0]
        }
      };
    }
  },
  {
    id: 'humanoid_tired_pant',
    name: 'Exhausted / Panting',
    rigTypes: ['humanoid'],
    category: 'Idle',
    icon: 'air',
    duration: 1.6,
    loopMode: 'repeat',
    samples: 15,
    description: 'Hunched posture with heavy rapid breathing and drooping arms',
    evaluate: (p) => {
      const b = sinP(p);
      return {
        rootPos: { bone: 'Hips', offset: [0, -0.05 + b * 0.014, 0] },
        rot: {
          Spine: [16 + b * 5, 0, 0],
          Chest: [12 + b * 7, 0, 0],
          Neck: [-8 - b * 4, 0, 0],
          Head: [10 + b * 4, 0, 0],
          'Shoulder.L': [6, 0, -6 - b * 5],
          'Shoulder.R': [6, 0, 6 + b * 5],
          'UpperArm.L': [-14, 0, -72],
          'UpperArm.R': [-14, 0, 72],
          'Forearm.L': [0, -22, 0],
          'Forearm.R': [0, 22, 0],
          'Thigh.L': [-14, 0, 4],
          'Thigh.R': [-14, 0, -4],
          'Shin.L': [24, 0, 0],
          'Shin.R': [24, 0, 0]
        }
      };
    }
  },
  {
    id: 'humanoid_walk',
    name: 'Walk Cycle',
    rigTypes: ['humanoid'],
    category: 'Locomotion',
    icon: 'directions_walk',
    duration: 1.1,
    loopMode: 'repeat',
    samples: 17,
    description: 'Smooth natural walk cycle with contralateral arm/leg swing and hip bob',
    evaluate: (p) => {
      const s = sinP(p);
      const c = cosP(p);
      const bob = Math.abs(s) * 0.035 - 0.018;
      // Knee bends during forward swing (c > 0 for L, c < 0 for R), straightens on stance
      const kneeL = Math.max(0, c) * 44 + 6;
      const kneeR = Math.max(0, -c) * 44 + 6;
      return {
        rootPos: { bone: 'Hips', offset: [c * 0.015, bob, 0] },
        rot: {
          Hips: [3, -s * 8, c * 4],
          Spine: [3, s * 6, -c * 3],
          Chest: [2, s * 10, -c * 2],
          Head: [-3, -s * 6, 0],
          'Thigh.L': [-s * 28, 0, 0],
          'Shin.L': [kneeL, 0, 0],
          'Foot.L': [s * 14 - kneeL * 0.3, 0, 0],
          'Thigh.R': [s * 28, 0, 0],
          'Shin.R': [kneeR, 0, 0],
          'Foot.R': [-s * 14 - kneeR * 0.3, 0, 0],
          'UpperArm.L': [s * 24, 0, -66],
          'Forearm.L': [0, -(18 + Math.max(0, -s) * 20), 0],
          'UpperArm.R': [-s * 24, 0, 66],
          'Forearm.R': [0, 18 + Math.max(0, s) * 20, 0]
        }
      };
    }
  },
  {
    id: 'humanoid_run',
    name: 'Run / Sprint Cycle',
    rigTypes: ['humanoid'],
    category: 'Locomotion',
    icon: 'directions_run',
    duration: 0.68,
    loopMode: 'repeat',
    samples: 17,
    description: 'Energetic forward-leaning sprint with high knee drive and pumping arms',
    evaluate: (p) => {
      const s = sinP(p);
      const c = cosP(p);
      const bob = -Math.abs(c) * 0.06 + 0.03;
      // High knee tuck during forward swing (c > 0 for L, c < 0 for R), drive back on stance
      const kneeL = Math.max(0, c) * 82 + 12;
      const kneeR = Math.max(0, -c) * 82 + 12;
      return {
        rootPos: { bone: 'Hips', offset: [0, bob, 0] },
        rot: {
          Hips: [14, -s * 14, c * 5],
          Spine: [10, s * 10, -c * 4],
          Chest: [8, s * 16, 0],
          Neck: [-10, 0, 0],
          Head: [-10, -s * 10, 0],
          'Thigh.L': [-s * 50 - 8, 0, 0],
          'Shin.L': [kneeL, 0, 0],
          'Foot.L': [s * 18, 0, 0],
          'Thigh.R': [s * 50 - 8, 0, 0],
          'Shin.R': [kneeR, 0, 0],
          'Foot.R': [-s * 18, 0, 0],
          'UpperArm.L': [s * 52 - 8, 0, -58],
          'Forearm.L': [0, -(74 - s * 18), 0],
          'UpperArm.R': [-s * 52 - 8, 0, 58],
          'Forearm.R': [0, 74 + s * 18, 0]
        }
      };
    }
  },
  {
    id: 'humanoid_sneak',
    name: 'Stealth Sneak',
    rigTypes: ['humanoid'],
    category: 'Locomotion',
    icon: 'visibility_off',
    duration: 1.6,
    loopMode: 'repeat',
    samples: 17,
    description: 'Crouched tip-toe creeping gait with hunched spine and poised arms',
    evaluate: (p) => {
      const s = sinP(p);
      const c = cosP(p);
      return {
        rootPos: { bone: 'Hips', offset: [c * 0.025, -0.14 + Math.abs(s) * 0.025, 0] },
        rot: {
          Hips: [16, -s * 10, c * 4],
          Spine: [18, s * 8, 0],
          Chest: [12, s * 10, 0],
          Neck: [-16, 0, 0],
          Head: [-12, -s * 12, 0],
          'Thigh.L': [-35 - s * 24, 0, 4],
          'Shin.L': [60 + Math.max(0, c) * 30, 0, 0],
          'Foot.L': [-15, 0, 0],
          'Thigh.R': [-35 + s * 24, 0, -4],
          'Shin.R': [60 + Math.max(0, -c) * 30, 0, 0],
          'Foot.R': [-15, 0, 0],
          'UpperArm.L': [-18 + s * 16, 0, -50],
          'Forearm.L': [0, -55, 0],
          'UpperArm.R': [-18 - s * 16, 0, 50],
          'Forearm.R': [0, 55, 0]
        }
      };
    }
  },
  {
    id: 'humanoid_strut',
    name: 'Swagger Strut',
    rigTypes: ['humanoid'],
    category: 'Locomotion',
    icon: 'star',
    duration: 1.15,
    loopMode: 'repeat',
    samples: 17,
    description: 'Confident runway/swagger walk with pronounced hip sway and bouncy shoulders',
    evaluate: (p) => {
      const s = sinP(p);
      const c = cosP(p);
      return {
        rootPos: { bone: 'Hips', offset: [c * 0.04, Math.abs(s) * 0.045 - 0.02, 0] },
        rot: {
          Hips: [-4, -s * 16, c * 11],
          Spine: [-4, s * 10, -c * 8],
          Chest: [-5, s * 14, -c * 6],
          Head: [6, -s * 8, c * 5],
          'Thigh.L': [-s * 30, 0, -4],
          'Shin.L': [Math.max(0, c) * 48 + 4, 0, 0],
          'Thigh.R': [s * 30, 0, 4],
          'Shin.R': [Math.max(0, -c) * 48 + 4, 0, 0],
          'UpperArm.L': [s * 32, 0, -55],
          'Forearm.L': [0, -(22 + Math.max(0, -s) * 20), 0],
          'UpperArm.R': [-s * 32, 0, 55],
          'Forearm.R': [0, 22 + Math.max(0, s) * 20, 0]
        }
      };
    }
  },
  {
    id: 'humanoid_march',
    name: 'Soldier March',
    rigTypes: ['humanoid'],
    category: 'Locomotion',
    icon: 'military_tech',
    duration: 1.0,
    loopMode: 'repeat',
    samples: 17,
    description: 'Crisp high-knee military march with synchronized stiff arm swings',
    evaluate: (p) => {
      const s = sinP(p);
      const liftL = Math.max(0, s);
      const liftR = Math.max(0, -s);
      return {
        rootPos: { bone: 'Hips', offset: [0, Math.abs(s) * 0.025, 0] },
        rot: {
          Spine: [-3, s * 5, 0],
          Chest: [-3, s * 8, 0],
          'Thigh.L': [-liftL * 68 + liftR * 12, 0, 0],
          'Shin.L': [liftL * 72, 0, 0],
          'Thigh.R': [-liftR * 68 + liftL * 12, 0, 0],
          'Shin.R': [liftR * 72, 0, 0],
          'UpperArm.L': [s * 42, 0, -64],
          'Forearm.L': [0, -(20 + liftR * 25), 0],
          'UpperArm.R': [-s * 42, 0, 64],
          'Forearm.R': [0, 20 + liftL * 25, 0]
        }
      };
    }
  },
  {
    id: 'humanoid_sidestep',
    name: 'Combat Sidestep',
    rigTypes: ['humanoid'],
    category: 'Locomotion',
    icon: 'swap_horiz',
    duration: 0.9,
    loopMode: 'repeat',
    samples: 17,
    description: 'Athletic boxing/combat stance lateral bounce with fists raised',
    evaluate: (p) => {
      const s = sinP(p);
      const bounce = Math.abs(sin2P(p)) * 0.04;
      return {
        rootPos: { bone: 'Hips', offset: [s * 0.08, -0.07 + bounce, 0] },
        rot: {
          Hips: [10, 22, 0],
          Spine: [6, -8, 0],
          Chest: [6, -12, 0],
          Head: [-8, -10, 0],
          'UpperArm.L': [-42, -18, -32],
          'Forearm.L': [0, -85, 0],
          'UpperArm.R': [-38, 22, 32],
          'Forearm.R': [0, 92, 0],
          'Thigh.L': [-22, 0, 12 + s * 10],
          'Shin.L': [38, 0, 0],
          'Thigh.R': [-22, 0, -12 + s * 10],
          'Shin.R': [38, 0, 0]
        }
      };
    }
  },
  {
    id: 'humanoid_jump',
    name: 'Jump & Land',
    rigTypes: ['humanoid'],
    category: 'Action',
    icon: 'arrow_upward',
    duration: 1.5,
    loopMode: 'repeat',
    samples: 21,
    description: 'Full anticipation crouch, airborne leap with raised arms, and cushioned landing',
    evaluate: (p) => {
      const crouch1 = smoothPulse(p, 0.16, 0.16);
      const air = smoothPulse(p, 0.50, 0.28);
      const crouch2 = smoothPulse(p, 0.84, 0.16);
      const crouch = Math.max(crouch1, crouch2);
      const yOff = air * 0.36 - crouch * 0.14;
      return {
        rootPos: { bone: 'Hips', offset: [0, yOff, 0] },
        rot: {
          Spine: [crouch * 22 - air * 10, 0, 0],
          Chest: [crouch * 12 - air * 8, 0, 0],
          Head: [-crouch * 12, 0, 0],
          'UpperArm.L': [crouch * 35 - air * 125, 0, -60 + air * 35],
          'UpperArm.R': [crouch * 35 - air * 125, 0, 60 - air * 35],
          'Forearm.L': [0, -(20 + air * 25), 0],
          'Forearm.R': [0, 20 + air * 25, 0],
          'Thigh.L': [-crouch * 55 - air * 35, 0, 4],
          'Shin.L': [crouch * 90 + air * 65, 0, 0],
          'Foot.L': [-crouch * 25 + air * 30, 0, 0],
          'Thigh.R': [-crouch * 55 - air * 35, 0, -4],
          'Shin.R': [crouch * 90 + air * 65, 0, 0],
          'Foot.R': [-crouch * 25 + air * 30, 0, 0]
        }
      };
    }
  },
  {
    id: 'humanoid_backflip',
    name: 'Acrobatic Backflip',
    rigTypes: ['humanoid'],
    category: 'Action',
    icon: 'autorenew',
    duration: 1.6,
    loopMode: 'repeat',
    samples: 25,
    description: 'Crouch launch into full 360-degree tucked backflip and landing',
    evaluate: (p) => {
      const crouch = Math.max(smoothPulse(p, 0.12, 0.12), smoothPulse(p, 0.88, 0.12));
      const airT = clamp01((p - 0.18) / 0.64);
      const airArc = p > 0.18 && p < 0.82 ? Math.sin(airT * Math.PI) : 0;
      const flipDeg = p > 0.18 && p < 0.82 ? -airT * 360 : 0;
      const tuck = smoothPulse(p, 0.5, 0.25);
      return {
        rootPos: { bone: 'Hips', offset: [0, airArc * 0.45 - crouch * 0.14, 0] },
        rot: {
          Hips: [flipDeg, 0, 0],
          Spine: [tuck * 35 + crouch * 18, 0, 0],
          'UpperArm.L': [-airArc * 110 + crouch * 40, 0, -55],
          'UpperArm.R': [-airArc * 110 + crouch * 40, 0, 55],
          'Forearm.L': [0, -(tuck * 70 + 15), 0],
          'Forearm.R': [0, tuck * 70 + 15, 0],
          'Thigh.L': [-tuck * 95 - crouch * 50, 0, 0],
          'Shin.L': [tuck * 110 + crouch * 80, 0, 0],
          'Thigh.R': [-tuck * 95 - crouch * 50, 0, 0],
          'Shin.R': [tuck * 110 + crouch * 80, 0, 0]
        }
      };
    }
  },
  {
    id: 'humanoid_punch_combo',
    name: 'Boxing 1-2 Punch',
    rigTypes: ['humanoid'],
    category: 'Action',
    icon: 'sports_mma',
    duration: 1.4,
    loopMode: 'repeat',
    samples: 21,
    description: 'Guard stance into snappy left jab and power right cross with torso torque',
    evaluate: (p) => {
      const jab = smoothPulse(p, 0.28, 0.18);
      const cross = smoothPulse(p, 0.68, 0.20);
      return {
        rootPos: { bone: 'Hips', offset: [0, -0.05, (jab + cross) * 0.04] },
        rot: {
          Hips: [6, 18 - jab * 24 + cross * 34, 0],
          Spine: [8, -jab * 18 + cross * 26, 0],
          Chest: [6, -jab * 22 + cross * 30, 0],
          Head: [-6, jab * 20 - cross * 26, 0],
          'UpperArm.L': [-40 - jab * 48, -20 + jab * 20, -28 + jab * 22],
          'Forearm.L': [0, -(92 - jab * 82), 0],
          'UpperArm.R': [-40 - cross * 52, 20 - cross * 22, 28 - cross * 22],
          'Forearm.R': [0, 92 - cross * 84, 0],
          'Thigh.L': [-18, 0, 8],
          'Shin.L': [30, 0, 0],
          'Thigh.R': [-18, 0, -8],
          'Shin.R': [30, 0, 0]
        }
      };
    }
  },
  {
    id: 'humanoid_kick',
    name: 'High Martial Kick',
    rigTypes: ['humanoid'],
    category: 'Action',
    icon: 'sports_kabaddi',
    duration: 1.5,
    loopMode: 'repeat',
    samples: 21,
    description: 'Chambered knee raise into high forward snap kick with torso counterbalance',
    evaluate: (p) => {
      const chamber = smoothPulse(p, 0.30, 0.22);
      const snap = smoothPulse(p, 0.50, 0.18);
      const lift = Math.max(chamber, snap);
      return {
        rootPos: { bone: 'Hips', offset: [lift * 0.04, -0.02 + snap * 0.03, 0] },
        rot: {
          Hips: [-snap * 18, -lift * 25, lift * 14],
          Spine: [-snap * 16, lift * 15, -lift * 10],
          Chest: [-snap * 10, lift * 12, 0],
          'Thigh.R': [-lift * 98 - snap * 18, 0, -snap * 10],
          'Shin.R': [chamber * 105 - snap * 95 + 10, 0, 0],
          'Foot.R': [snap * 35, 0, 0],
          'Thigh.L': [-8, 0, 6],
          'Shin.L': [14, 0, 0],
          'UpperArm.L': [-35, 0, -35 - snap * 25],
          'Forearm.L': [0, -75, 0],
          'UpperArm.R': [-35 + snap * 40, 0, 35],
          'Forearm.R': [0, 75, 0]
        }
      };
    }
  },
  {
    id: 'humanoid_sword_slash',
    name: 'Overhead Sword Slash',
    rigTypes: ['humanoid'],
    category: 'Action',
    icon: 'swords',
    duration: 1.6,
    loopMode: 'repeat',
    samples: 21,
    description: 'High overhead wind-up into diagonal power cleave and follow-through',
    evaluate: (p) => {
      const wind = smoothPulse(p, 0.28, 0.24);
      const strike = smoothPulse(p, 0.60, 0.24);
      return {
        rootPos: { bone: 'Hips', offset: [0, -0.05 - strike * 0.05, strike * 0.07] },
        rot: {
          Hips: [strike * 14, -wind * 25 + strike * 35, 0],
          Spine: [-wind * 16 + strike * 28, -wind * 18 + strike * 24, 0],
          Chest: [-wind * 12 + strike * 20, -wind * 16 + strike * 22, 0],
          'UpperArm.R': [-wind * 145 + strike * 15, wind * 15 - strike * 35, 35 - wind * 25],
          'Forearm.R': [0, wind * 55 + 15, 0],
          'UpperArm.L': [-wind * 125 + strike * 5, -wind * 20 + strike * 25, -35 + wind * 20],
          'Forearm.L': [0, -(wind * 45 + 20), 0],
          'Thigh.L': [-18 - strike * 20, 0, 8],
          'Shin.L': [30 + strike * 25, 0, 0],
          'Thigh.R': [-14 + strike * 12, 0, -8],
          'Shin.R': [24, 0, 0]
        }
      };
    }
  },
  {
    id: 'humanoid_squat',
    name: 'Deep Squat / Crouch',
    rigTypes: ['humanoid'],
    category: 'Action',
    icon: 'fitness_center',
    duration: 2.0,
    loopMode: 'repeat',
    samples: 17,
    description: 'Controlled deep squat with knees tracking forward and arms counterbalancing',
    evaluate: (p) => {
      const d = 0.5 - 0.5 * cosP(p);
      return {
        rootPos: { bone: 'Hips', offset: [0, -d * 0.22, -d * 0.04] },
        rot: {
          Spine: [d * 24, 0, 0],
          Chest: [d * 10, 0, 0],
          Head: [-d * 20, 0, 0],
          'Thigh.L': [-d * 86, 0, d * 10],
          'Shin.L': [d * 116, 0, 0],
          'Foot.L': [-d * 30, 0, 0],
          'Thigh.R': [-d * 86, 0, -d * 10],
          'Shin.R': [d * 116, 0, 0],
          'Foot.R': [-d * 30, 0, 0],
          'UpperArm.L': [-d * 78, 0, -64 + d * 45],
          'UpperArm.R': [-d * 78, 0, 64 - d * 45],
          'Forearm.L': [0, -12, 0],
          'Forearm.R': [0, 12, 0]
        }
      };
    }
  },
  {
    id: 'humanoid_wave',
    name: 'Friendly Wave',
    rigTypes: ['humanoid'],
    category: 'Emote & Dance',
    icon: 'waving_hand',
    duration: 2.2,
    loopMode: 'repeat',
    samples: 21,
    description: 'Warm greeting wave with raised arm, rhythmic wrist flick, and head tilt',
    evaluate: (p) => {
      const raise = smoothPulse(p, 0.5, 0.48);
      const wag = Math.sin(p * TAU * 4) * raise;
      return {
        rootPos: { bone: 'Hips', offset: [0, sin2P(p) * 0.008, 0] },
        rot: {
          Spine: [0, -raise * 8, raise * 5],
          Chest: [0, -raise * 10, raise * 4],
          Head: [0, raise * 8, -raise * 10 + wag * 3],
          'Shoulder.R': [0, 0, -raise * 14],
          'UpperArm.R': [-raise * 18, 0, 65 - raise * 135],
          'Forearm.R': [0, raise * 25, -raise * 32 + wag * 26],
          'Hand.R': [0, 0, wag * 18],
          'UpperArm.L': [-4, 0, -66],
          'Forearm.L': [0, -16, 0]
        }
      };
    }
  },
  {
    id: 'humanoid_cheer',
    name: 'Victory Cheer',
    rigTypes: ['humanoid'],
    category: 'Emote & Dance',
    icon: 'celebration',
    duration: 1.6,
    loopMode: 'repeat',
    samples: 19,
    description: 'Celebratory fists pumping overhead with joyful hops',
    evaluate: (p) => {
      const pump = 0.5 + 0.5 * sin2P(p);
      const hop = Math.max(0, sin2P(p)) * 0.08;
      return {
        rootPos: { bone: 'Hips', offset: [0, hop, 0] },
        rot: {
          Spine: [-8 - pump * 6, 0, sinP(p) * 6],
          Chest: [-8, 0, sinP(p) * 5],
          Head: [-14 - pump * 8, 0, 0],
          'UpperArm.L': [-18, 0, 68 + pump * 18],
          'Forearm.L': [0, -(15 + (1 - pump) * 45), 0],
          'UpperArm.R': [-18, 0, -68 - pump * 18],
          'Forearm.R': [0, 15 + (1 - pump) * 45, 0],
          'Thigh.L': [-hop * 180, 0, 6],
          'Shin.L': [hop * 280, 0, 0],
          'Thigh.R': [-hop * 180, 0, -6],
          'Shin.R': [hop * 280, 0, 0]
        }
      };
    }
  },
  {
    id: 'humanoid_dance_groove',
    name: 'Groove Dance',
    rigTypes: ['humanoid'],
    category: 'Emote & Dance',
    icon: 'music_note',
    duration: 2.0,
    loopMode: 'repeat',
    samples: 25,
    description: 'Funky rhythmic groove with shoulder pops, hip bounce, and head bob',
    evaluate: (p) => {
      const s = sinP(p);
      const s2 = sin2P(p);
      const c2 = cos2P(p);
      return {
        rootPos: { bone: 'Hips', offset: [s * 0.06, -0.04 + Math.abs(s2) * 0.05, 0] },
        rot: {
          Hips: [4, s * 18, s * 12],
          Spine: [s2 * 8, -s * 14, -s * 10],
          Chest: [s2 * 10, -s * 18, s2 * 8],
          Head: [c2 * 12, s * 14, -s * 8],
          'Shoulder.L': [0, 0, s2 * 12],
          'Shoulder.R': [0, 0, s2 * 12],
          'UpperArm.L': [-35 - s * 35, 0, -35 + s2 * 25],
          'Forearm.L': [0, -(65 + c2 * 35), 0],
          'UpperArm.R': [-35 + s * 35, 0, 35 + s2 * 25],
          'Forearm.R': [0, 65 - c2 * 35, 0],
          'Thigh.L': [-14 - Math.max(0, s2) * 18, 0, 8],
          'Shin.L': [24 + Math.max(0, s2) * 28, 0, 0],
          'Thigh.R': [-14 - Math.max(0, -s2) * 18, 0, -8],
          'Shin.R': [24 + Math.max(0, -s2) * 28, 0, 0]
        }
      };
    }
  },
  {
    id: 'humanoid_dance_spin',
    name: 'Spin Twirl Dance',
    rigTypes: ['humanoid'],
    category: 'Emote & Dance',
    icon: '360',
    duration: 2.0,
    loopMode: 'repeat',
    samples: 21,
    description: 'Graceful 360-degree ballet/pop spin with flared arms and buoyant lift',
    evaluate: (p) => {
      const lift = Math.sin(p * Math.PI);
      return {
        rootPos: { bone: 'Hips', offset: [0, lift * 0.06, 0] },
        rot: {
          Hips: [0, p * 360, 0],
          Spine: [-6, 0, sinP(p) * 6],
          Chest: [-6, 0, -sinP(p) * 6],
          'UpperArm.L': [-12, 0, -10 + lift * 25],
          'Forearm.L': [0, -20, 12],
          'UpperArm.R': [-12, 0, 10 - lift * 25],
          'Forearm.R': [0, 20, -12],
          'Thigh.R': [-lift * 35, 0, -lift * 18],
          'Shin.R': [lift * 55, 0, 0]
        }
      };
    }
  },
  {
    id: 'humanoid_bow',
    name: 'Formal Bow',
    rigTypes: ['humanoid'],
    category: 'Emote & Dance',
    icon: 'handshake',
    duration: 2.6,
    loopMode: 'repeat',
    samples: 19,
    description: 'Polite theatrical bow with sweeping arm flourish',
    evaluate: (p) => {
      const bow = smoothPulse(p, 0.5, 0.45);
      return {
        rootPos: { bone: 'Hips', offset: [0, -bow * 0.03, 0] },
        rot: {
          Hips: [bow * 14, 0, 0],
          Spine: [bow * 28, 0, 0],
          Chest: [bow * 24, 0, 0],
          Neck: [bow * 14, 0, 0],
          Head: [bow * 14, 0, 0],
          'UpperArm.R': [-bow * 45, bow * 30, 62 - bow * 35],
          'Forearm.R': [0, bow * 55 + 15, 0],
          'UpperArm.L': [bow * 15, 0, -62 - bow * 10],
          'Forearm.L': [0, -18, 0]
        }
      };
    }
  },
  {
    id: 'humanoid_nod_talk',
    name: 'Talk & Gesture',
    rigTypes: ['humanoid'],
    category: 'Emote & Dance',
    icon: 'record_voice_over',
    duration: 2.8,
    loopMode: 'repeat',
    samples: 21,
    description: 'Expressive speaking animation with animated jaw, nodding head, and hand gestures',
    evaluate: (p) => {
      const g1 = sinP(p);
      const g2 = sin2P(p);
      const jaw = Math.max(0, Math.sin(p * TAU * 6)) * 18;
      return {
        rot: {
          Spine: [g2 * 3, g1 * 6, 0],
          Chest: [g2 * 4, g1 * 8, 0],
          Head: [g2 * 10, g1 * 12, g1 * 5],
          Jaw: [jaw, 0, 0],
          'UpperArm.L': [-32 - g1 * 16, -12, -48 + g2 * 10],
          'Forearm.L': [0, -(55 + g2 * 22), 0],
          'Hand.L': [g2 * 14, 0, g1 * 12],
          'UpperArm.R': [-32 + g1 * 18, 12, 48 - g2 * 10],
          'Forearm.R': [0, 55 - g2 * 22, 0],
          'Hand.R': [-g2 * 14, 0, -g1 * 12]
        }
      };
    }
  }
];

// ============================================================================
// 2. QUADRUPED (ANIMAL: DOG / CAT / HORSE / WOLF) PRESETS (14)
// ============================================================================

const QUADRUPED_PRESETS = [
  {
    id: 'quadruped_idle',
    name: 'Idle & Tail Wag',
    rigTypes: ['quadruped'],
    category: 'Idle',
    icon: 'pets',
    duration: 2.0,
    loopMode: 'repeat',
    samples: 19,
    description: 'Relaxed standing breath with happy wagging tail and perky ear twitches',
    evaluate: (p) => {
      const b = sinP(p);
      const wag = Math.sin(p * TAU * 3);
      const ear = smoothPulse(p, 0.72, 0.14);
      return {
        rootPos: { bone: 'Pelvis', offset: [0, b * 0.008, 0] },
        rot: {
          Spine: [b * 2.5, 0, 0],
          Chest: [b * 3.5, 0, 0],
          Neck: [-b * 2, sinP(p) * 5, 0],
          Head: [b * 2, sinP(p) * 7, sinP(p) * 3],
          'Ear.L': [ear * 18, 0, ear * 12],
          'Ear.R': [ear * 12, 0, -ear * 8],
          Tail1: [12, wag * 26, 0],
          Tail2: [8, wag * 30, 0],
          Tail3: [4, wag * 28, 0],
          Tail4: [0, wag * 24, 0]
        }
      };
    }
  },
  {
    id: 'quadruped_sniff',
    name: 'Sniff Ground',
    rigTypes: ['quadruped'],
    category: 'Creature',
    icon: 'search',
    duration: 2.8,
    loopMode: 'repeat',
    samples: 21,
    description: 'Head dips toward the floor sweeping side-to-side while sniffing eagerly',
    evaluate: (p) => {
      const dip = smoothPulse(p, 0.5, 0.48);
      const sweep = Math.sin(p * TAU * 3) * dip;
      const wag = Math.sin(p * TAU * 4);
      return {
        rootPos: { bone: 'Pelvis', offset: [0, -dip * 0.03, 0] },
        rot: {
          Spine: [dip * 10, 0, 0],
          Chest: [dip * 14, sweep * 6, 0],
          Neck: [dip * 38, sweep * 14, 0],
          Neck1: [dip * 28, sweep * 12, 0],
          Head: [dip * 18 + Math.sin(p * TAU * 8) * dip * 5, sweep * 16, 0],
          Tail1: [16, wag * 20, 0],
          Tail2: [10, wag * 24, 0],
          Tail3: [6, wag * 20, 0]
        }
      };
    }
  },
  {
    id: 'quadruped_alert_bark',
    name: 'Bark / Howl',
    rigTypes: ['quadruped'],
    category: 'Creature',
    icon: 'campaign',
    duration: 1.6,
    loopMode: 'repeat',
    samples: 21,
    description: 'Head rears up with rhythmic barking jaw snaps and alert perked ears',
    evaluate: (p) => {
      const bark1 = smoothPulse(p, 0.30, 0.16);
      const bark2 = smoothPulse(p, 0.65, 0.18);
      const bark = Math.max(bark1, bark2);
      return {
        rootPos: { bone: 'Pelvis', offset: [0, bark * 0.02, -bark * 0.02] },
        rot: {
          Chest: [-bark * 12, 0, 0],
          Neck: [-18 - bark * 22, 0, 0],
          Neck1: [-12 - bark * 16, 0, 0],
          Head: [-14 - bark * 24, 0, 0],
          Jaw: [bark * 38, 0, 0],
          'Ear.L': [-15 - bark * 12, 0, 0],
          'Ear.R': [-15 - bark * 12, 0, 0],
          Tail1: [24 + bark * 14, sin2P(p) * 14, 0],
          Tail2: [14, sin2P(p) * 16, 0]
        }
      };
    }
  },
  {
    id: 'quadruped_stretch',
    name: 'Play Bow / Stretch',
    rigTypes: ['quadruped'],
    category: 'Creature',
    icon: 'accessibility',
    duration: 2.6,
    loopMode: 'repeat',
    samples: 19,
    description: 'Classic dog/cat play bow: front chest drops low while hips & wagging tail stay high',
    evaluate: (p) => {
      const bow = smoothPulse(p, 0.5, 0.45);
      const wag = Math.sin(p * TAU * 5) * bow;
      return {
        rootPos: { bone: 'Pelvis', offset: [0, -bow * 0.04, -bow * 0.05] },
        rot: {
          Pelvis: [bow * 18, 0, 0],
          Spine: [-bow * 14, 0, 0],
          Chest: [-bow * 12, 0, 0],
          Neck: [-bow * 24, 0, 0],
          Head: [-bow * 18, 0, 0],
          'FrontUpperLeg.L': [-bow * 58, 0, 0],
          'FrontLowerLeg.L': [bow * 52, 0, 0],
          'FrontUpperLeg.R': [-bow * 58, 0, 0],
          'FrontLowerLeg.R': [bow * 52, 0, 0],
          Tail1: [bow * 36, wag * 32, 0],
          Tail2: [bow * 20, wag * 34, 0],
          Tail3: [bow * 10, wag * 30, 0]
        }
      };
    }
  },
  {
    id: 'quadruped_walk',
    name: '4-Beat Walk Cycle',
    rigTypes: ['quadruped'],
    category: 'Locomotion',
    icon: 'directions_walk',
    duration: 1.3,
    loopMode: 'repeat',
    samples: 21,
    description: 'Natural 4-beat quadruped walk (HL -> FL -> HR -> FR) with gentle spine sway',
    evaluate: (p) => {
      const fl = sinP(p);
      const flSwing = cosP(p);
      const fr = sinP((p + 0.5) % 1);
      const frSwing = cosP((p + 0.5) % 1);
      const hl = sinP((p + 0.75) % 1);
      const hlSwing = cosP((p + 0.75) % 1);
      const hr = sinP((p + 0.25) % 1);
      const hrSwing = cosP((p + 0.25) % 1);
      return {
        rootPos: { bone: 'Pelvis', offset: [0, Math.abs(sin2P(p)) * 0.025 - 0.012, 0] },
        rot: {
          Pelvis: [sin2P(p) * 3, sinP(p) * 5, 0],
          Spine: [0, -sinP(p) * 6, 0],
          Chest: [0, -sinP(p) * 6, 0],
          Neck: [sin2P(p) * 5, 0, 0],
          Head: [-sin2P(p) * 4, 0, 0],
          'FrontUpperLeg.L': [-fl * 26, 0, 0],
          'FrontLowerLeg.L': [Math.max(0, flSwing) * 42, 0, 0],
          'FrontUpperLeg.R': [-fr * 26, 0, 0],
          'FrontLowerLeg.R': [Math.max(0, frSwing) * 42, 0, 0],
          'HindThigh.L': [-hl * 26, 0, 0],
          'HindShin.L': [Math.max(0, hlSwing) * 38, 0, 0],
          'HindThigh.R': [-hr * 26, 0, 0],
          'HindShin.R': [Math.max(0, hrSwing) * 38, 0, 0],
          Tail1: [8, sinP(p) * 16, 0],
          Tail2: [4, sinP((p + 0.15) % 1) * 18, 0],
          Tail3: [0, sinP((p + 0.3) % 1) * 18, 0]
        }
      };
    }
  },
  {
    id: 'quadruped_trot',
    name: 'Trot Cycle',
    rigTypes: ['quadruped'],
    category: 'Locomotion',
    icon: 'directions_run',
    duration: 0.85,
    loopMode: 'repeat',
    samples: 19,
    description: 'Brisk diagonal-pair trot (FL+HR then FR+HL) with bouncy spine',
    evaluate: (p) => {
      const s = sinP(p);
      const c = cosP(p);
      const bounce = Math.abs(s) * 0.05 - 0.025;
      return {
        rootPos: { bone: 'Pelvis', offset: [0, bounce, 0] },
        rot: {
          Pelvis: [c * 6, -s * 7, 0],
          Spine: [-c * 5, s * 8, 0],
          Chest: [-c * 4, s * 7, 0],
          Neck: [c * 8, 0, 0],
          Head: [-c * 7, 0, 0],
          'FrontUpperLeg.L': [-s * 38, 0, 0],
          'FrontLowerLeg.L': [Math.max(0, c) * 58, 0, 0],
          'HindThigh.R': [-s * 38, 0, 0],
          'HindShin.R': [Math.max(0, c) * 52, 0, 0],
          'FrontUpperLeg.R': [s * 38, 0, 0],
          'FrontLowerLeg.R': [Math.max(0, -c) * 58, 0, 0],
          'HindThigh.L': [s * 38, 0, 0],
          'HindShin.L': [Math.max(0, -c) * 52, 0, 0],
          Tail1: [14, s * 18, 0],
          Tail2: [8, sinP((p + 0.15) % 1) * 22, 0],
          Tail3: [4, sinP((p + 0.3) % 1) * 24, 0]
        }
      };
    }
  },
  {
    id: 'quadruped_gallop',
    name: 'Full Gallop / Run',
    rigTypes: ['quadruped'],
    category: 'Locomotion',
    icon: 'bolt',
    duration: 0.58,
    loopMode: 'repeat',
    samples: 21,
    description: 'Explosive bounding gallop with flexing spine, leaping strides, and streaming tail',
    evaluate: (p) => {
      const f1 = sinP(p);
      const f1Sw = cosP(p);
      const f2 = sinP((p + 0.12) % 1);
      const f2Sw = cosP((p + 0.12) % 1);
      const h1 = sinP((p + 0.52) % 1);
      const h1Sw = cosP((p + 0.52) % 1);
      const h2 = sinP((p + 0.64) % 1);
      const h2Sw = cosP((p + 0.64) % 1);
      const spineFlex = cosP(p);
      return {
        rootPos: { bone: 'Pelvis', offset: [0, spineFlex * 0.08, 0] },
        rot: {
          Pelvis: [spineFlex * 18, 0, 0],
          Spine: [-spineFlex * 22, 0, 0],
          Spine1: [-spineFlex * 16, 0, 0],
          Chest: [-spineFlex * 14, 0, 0],
          Neck: [spineFlex * 20, 0, 0],
          Head: [-spineFlex * 14, 0, 0],
          'FrontUpperLeg.L': [-f1 * 56, 0, 0],
          'FrontLowerLeg.L': [Math.max(0, f1Sw) * 78, 0, 0],
          'FrontUpperLeg.R': [-f2 * 56, 0, 0],
          'FrontLowerLeg.R': [Math.max(0, f2Sw) * 78, 0, 0],
          'HindThigh.L': [-h1 * 58, 0, 0],
          'HindShin.L': [Math.max(0, h1Sw) * 72, 0, 0],
          'HindThigh.R': [-h2 * 58, 0, 0],
          'HindShin.R': [Math.max(0, h2Sw) * 72, 0, 0],
          Tail1: [-12 + spineFlex * 18, 0, 0],
          Tail2: [-8 + sinP((p + 0.2) % 1) * 18, 0, 0],
          Tail3: [-4 + sinP((p + 0.4) % 1) * 20, 0, 0]
        }
      };
    }
  },
  {
    id: 'quadruped_prowl',
    name: 'Predator Prowl / Stalk',
    rigTypes: ['quadruped'],
    category: 'Locomotion',
    icon: 'visibility_off',
    duration: 1.9,
    loopMode: 'repeat',
    samples: 21,
    description: 'Low crouched big-cat stalking gait with fluid shoulder glide and low tail',
    evaluate: (p) => {
      const fl = sinP(p);
      const flSw = cosP(p);
      const fr = sinP((p + 0.5) % 1);
      const frSw = cosP((p + 0.5) % 1);
      const hl = sinP((p + 0.72) % 1);
      const hlSw = cosP((p + 0.72) % 1);
      const hr = sinP((p + 0.22) % 1);
      const hrSw = cosP((p + 0.22) % 1);
      return {
        rootPos: { bone: 'Pelvis', offset: [0, -0.14 + Math.abs(sin2P(p)) * 0.015, 0] },
        rot: {
          Pelvis: [6, sinP(p) * 8, 0],
          Spine: [4, -sinP(p) * 10, 0],
          Chest: [6, -sinP(p) * 10, 0],
          Neck: [18, 0, 0],
          Head: [-16, 0, 0],
          'FrontUpperLeg.L': [-22 - fl * 28, 0, 0],
          'FrontLowerLeg.L': [42 + Math.max(0, flSw) * 32, 0, 0],
          'FrontUpperLeg.R': [-22 - fr * 28, 0, 0],
          'FrontLowerLeg.R': [42 + Math.max(0, frSw) * 32, 0, 0],
          'HindThigh.L': [-24 - hl * 26, 0, 0],
          'HindShin.L': [48 + Math.max(0, hlSw) * 28, 0, 0],
          'HindThigh.R': [-24 - hr * 26, 0, 0],
          'HindShin.R': [48 + Math.max(0, hrSw) * 28, 0, 0],
          Tail1: [-18, sinP(p) * 16, 0],
          Tail2: [-8, sinP((p + 0.2) % 1) * 20, 0],
          Tail3: [6, sinP((p + 0.4) % 1) * 24, 0]
        }
      };
    }
  },
  {
    id: 'quadruped_sit',
    name: 'Sit Down',
    rigTypes: ['quadruped'],
    category: 'Action',
    icon: 'chair',
    duration: 2.8,
    loopMode: 'repeat',
    samples: 19,
    description: 'Smoothly sits back on haunches with upright chest and happy tail wag',
    evaluate: (p) => {
      const sit = smoothPulse(p, 0.5, 0.46);
      const wag = Math.sin(p * TAU * 4) * sit;
      return {
        rootPos: { bone: 'Pelvis', offset: [0, -sit * 0.20, -sit * 0.08] },
        rot: {
          Pelvis: [-sit * 36, 0, 0],
          Spine: [-sit * 12, 0, 0],
          Chest: [sit * 14, 0, 0],
          Neck: [sit * 16, 0, 0],
          Head: [sit * 14, 0, 0],
          'HindThigh.L': [-sit * 68, 0, 0],
          'HindShin.L': [sit * 92, 0, 0],
          'HindThigh.R': [-sit * 68, 0, 0],
          'HindShin.R': [sit * 92, 0, 0],
          'FrontUpperLeg.L': [sit * 30, 0, 0],
          'FrontUpperLeg.R': [sit * 30, 0, 0],
          Tail1: [sit * 25, wag * 22, 0],
          Tail2: [sit * 10, wag * 26, 0]
        }
      };
    }
  },
  {
    id: 'quadruped_pounce',
    name: 'Leap / Pounce',
    rigTypes: ['quadruped'],
    category: 'Action',
    icon: 'trending_up',
    duration: 1.5,
    loopMode: 'repeat',
    samples: 21,
    description: 'Coiled crouch launch into airborne pounce and cushioned front-paw landing',
    evaluate: (p) => {
      const coil = smoothPulse(p, 0.18, 0.18);
      const leap = smoothPulse(p, 0.52, 0.26);
      const land = smoothPulse(p, 0.84, 0.16);
      const crouch = Math.max(coil, land);
      return {
        rootPos: { bone: 'Pelvis', offset: [0, leap * 0.34 - crouch * 0.14, leap * 0.12] },
        rot: {
          Pelvis: [-leap * 18 + coil * 14, 0, 0],
          Spine: [leap * 18 - coil * 10, 0, 0],
          Chest: [leap * 14, 0, 0],
          'FrontUpperLeg.L': [-leap * 62 - crouch * 25, 0, 0],
          'FrontLowerLeg.L': [crouch * 55, 0, 0],
          'FrontUpperLeg.R': [-leap * 62 - crouch * 25, 0, 0],
          'FrontLowerLeg.R': [crouch * 55, 0, 0],
          'HindThigh.L': [leap * 62 - crouch * 45, 0, 0],
          'HindShin.L': [crouch * 75, 0, 0],
          'HindThigh.R': [leap * 62 - crouch * 45, 0, 0],
          'HindShin.R': [crouch * 75, 0, 0],
          Tail1: [-leap * 15, 0, 0],
          Tail2: [-leap * 15, 0, 0]
        }
      };
    }
  },
  {
    id: 'quadruped_shake_off',
    name: 'Wet Dog Shake',
    rigTypes: ['quadruped'],
    category: 'Creature',
    icon: 'vibration',
    duration: 1.4,
    loopMode: 'repeat',
    samples: 25,
    description: 'Rapid cascading body-roll shake rippling from head down the spine to the tail',
    evaluate: (p) => {
      const env = smoothPulse(p, 0.5, 0.45);
      const wave = (lag) => Math.sin((p - lag) * TAU * 6) * env;
      return {
        rot: {
          Head: [10 * env, 0, wave(0.0) * 42],
          Neck1: [8 * env, 0, wave(0.03) * 34],
          Neck: [8 * env, 0, wave(0.06) * 28],
          Chest: [0, 0, wave(0.09) * 24],
          Spine1: [0, 0, wave(0.12) * 22],
          Spine: [0, 0, wave(0.15) * 20],
          Pelvis: [0, 0, wave(0.18) * 16],
          'Ear.L': [0, 0, wave(0.02) * 48],
          'Ear.R': [0, 0, wave(0.02) * 48],
          Tail1: [0, wave(0.22) * 36, 0],
          Tail2: [0, wave(0.25) * 42, 0],
          Tail3: [0, wave(0.28) * 45, 0]
        }
      };
    }
  },
  {
    id: 'quadruped_rear_up',
    name: 'Rear Up (Horse / Bear)',
    rigTypes: ['quadruped'],
    category: 'Action',
    icon: 'north',
    duration: 2.2,
    loopMode: 'repeat',
    samples: 21,
    description: 'Dramatic rear-up onto hind legs while front legs paw the air',
    evaluate: (p) => {
      const rear = smoothPulse(p, 0.5, 0.44);
      const paw = Math.sin(p * TAU * 4) * rear;
      return {
        rootPos: { bone: 'Pelvis', offset: [0, rear * 0.14, -rear * 0.08] },
        rot: {
          Pelvis: [-rear * 58, 0, 0],
          Spine: [-rear * 10, 0, 0],
          Neck: [rear * 28, 0, 0],
          Head: [rear * 22, 0, 0],
          Jaw: [rear * 22, 0, 0],
          'FrontUpperLeg.L': [-rear * 38 + paw * 24, 0, 0],
          'FrontLowerLeg.L': [rear * 75 - paw * 28, 0, 0],
          'FrontUpperLeg.R': [-rear * 38 - paw * 24, 0, 0],
          'FrontLowerLeg.R': [rear * 75 + paw * 28, 0, 0],
          'HindThigh.L': [rear * 46, 0, 0],
          'HindShin.L': [rear * 22, 0, 0],
          'HindThigh.R': [rear * 46, 0, 0],
          'HindShin.R': [rear * 22, 0, 0]
        }
      };
    }
  },
  {
    id: 'quadruped_paw_shake',
    name: 'Give Paw / Wave',
    rigTypes: ['quadruped'],
    category: 'Creature',
    icon: 'front_hand',
    duration: 2.0,
    loopMode: 'repeat',
    samples: 19,
    description: 'Friendly trick lifting the front right paw and waving it up and down',
    evaluate: (p) => {
      const lift = smoothPulse(p, 0.5, 0.45);
      const wave = Math.sin(p * TAU * 3) * lift;
      return {
        rootPos: { bone: 'Pelvis', offset: [lift * 0.02, -lift * 0.03, 0] },
        rot: {
          Chest: [-lift * 10, lift * 8, -lift * 6],
          Head: [-lift * 8, -lift * 10, lift * 8],
          'FrontUpperLeg.R': [-lift * 72 + wave * 16, 0, 0],
          'FrontLowerLeg.R': [lift * 25 - wave * 12, 0, 0],
          'FrontPaw.R': [wave * 20, 0, 0],
          Tail1: [16, Math.sin(p * TAU * 4) * 26, 0],
          Tail2: [10, Math.sin(p * TAU * 4) * 28, 0]
        }
      };
    }
  },
  {
    id: 'quadruped_lie_down',
    name: 'Lie Down & Rest',
    rigTypes: ['quadruped'],
    category: 'Idle',
    icon: 'bedtime',
    duration: 3.4,
    loopMode: 'repeat',
    samples: 19,
    description: 'Settles down close to the ground with tucked legs and calm breathing',
    evaluate: (p) => {
      const down = smoothPulse(p, 0.5, 0.46);
      const breath = Math.sin(p * TAU * 2) * down;
      return {
        rootPos: { bone: 'Pelvis', offset: [0, -down * 0.34, 0] },
        rot: {
          Spine: [breath * 3, 0, 0],
          Chest: [breath * 4, 0, 0],
          Neck: [down * 22, 0, 0],
          Head: [-down * 14, 0, down * 8],
          'FrontUpperLeg.L': [-down * 72, 0, 0],
          'FrontLowerLeg.L': [down * 72, 0, 0],
          'FrontUpperLeg.R': [-down * 72, 0, 0],
          'FrontLowerLeg.R': [down * 72, 0, 0],
          'HindThigh.L': [-down * 76, 0, 0],
          'HindShin.L': [down * 108, 0, 0],
          'HindThigh.R': [-down * 76, 0, 0],
          'HindShin.R': [down * 108, 0, 0]
        }
      };
    }
  }
];

// ============================================================================
// 3. AVIAN / WINGED (BIRD / DRAGON) PRESETS (12)
// ============================================================================

const AVIAN_PRESETS = [
  {
    id: 'avian_fly_flap',
    name: 'Steady Flight Flap',
    rigTypes: ['avian'],
    category: 'Aerial',
    icon: 'flight',
    duration: 0.95,
    loopMode: 'repeat',
    samples: 21,
    description: 'Articulated wing downstroke & feathered upstroke with buoyant lift bob',
    evaluate: (p) => {
      const s = sinP(p);
      const c = cosP(p);
      const lift = -c * 0.08;
      return {
        rootPos: { bone: 'Pelvis', offset: [0, lift, 0] },
        rot: {
          Pelvis: [18 + c * 6, 0, 0],
          Spine: [6 - c * 4, 0, 0],
          Neck: [-16, 0, 0],
          Head: [-8 + c * 5, 0, 0],
          'WingShoulder.L': [0, 0, s * 14],
          'WingUpper.L': [c * 14, 0, s * 42],
          'WingForearm.L': [0, 0, sinP((p - 0.12 + 1) % 1) * 34],
          'WingHand.L': [0, 0, sinP((p - 0.24 + 1) % 1) * 26],
          'WingTip.L': [0, 0, sinP((p - 0.34 + 1) % 1) * 20],
          'WingShoulder.R': [0, 0, -s * 14],
          'WingUpper.R': [c * 14, 0, -s * 42],
          'WingForearm.R': [0, 0, -sinP((p - 0.12 + 1) % 1) * 34],
          'WingHand.R': [0, 0, -sinP((p - 0.24 + 1) % 1) * 26],
          'WingTip.R': [0, 0, -sinP((p - 0.34 + 1) % 1) * 20],
          TailBase: [-12 - c * 8, 0, 0],
          TailFan: [-8 - c * 10, 0, 0],
          'Thigh.L': [48, 0, 0],
          'Shin.L': [-45, 0, 0],
          'Thigh.R': [48, 0, 0],
          'Shin.R': [-45, 0, 0]
        }
      };
    }
  },
  {
    id: 'avian_hover',
    name: 'Hovering Wingbeat',
    rigTypes: ['avian'],
    category: 'Aerial',
    icon: 'flutter_dash',
    duration: 0.65,
    loopMode: 'repeat',
    samples: 19,
    description: 'Rapid upright hovering flaps ideal for dragons, hummingbirds, or fairies',
    evaluate: (p) => {
      const s = sinP(p);
      const c = cosP(p);
      return {
        rootPos: { bone: 'Pelvis', offset: [0, -c * 0.055, 0] },
        rot: {
          Pelvis: [-14 + c * 5, 0, 0],
          Spine: [-6, 0, 0],
          Neck: [12, 0, 0],
          Head: [8, 0, 0],
          'WingUpper.L': [c * 24, s * 22, s * 48],
          'WingForearm.L': [0, 0, sinP((p - 0.12 + 1) % 1) * 36],
          'WingHand.L': [0, 0, sinP((p - 0.22 + 1) % 1) * 26],
          'WingUpper.R': [c * 24, -s * 22, -s * 48],
          'WingForearm.R': [0, 0, -sinP((p - 0.12 + 1) % 1) * 36],
          'WingHand.R': [0, 0, -sinP((p - 0.22 + 1) % 1) * 26],
          TailBase: [-24 - c * 10, 0, 0],
          TailFan: [-16, 0, 0],
          'Thigh.L': [-22, 0, 0],
          'Shin.L': [42, 0, 0],
          'Thigh.R': [-22, 0, 0],
          'Shin.R': [42, 0, 0]
        }
      };
    }
  },
  {
    id: 'avian_glide_soar',
    name: 'Thermal Soar & Bank',
    rigTypes: ['avian'],
    category: 'Aerial',
    icon: 'air',
    duration: 3.6,
    loopMode: 'repeat',
    samples: 21,
    description: 'Wide outstretched wings banking smoothly left and right on air currents',
    evaluate: (p) => {
      const bank = sinP(p);
      const drift = cosP(p);
      return {
        rootPos: { bone: 'Pelvis', offset: [bank * 0.08, drift * 0.05, 0] },
        rot: {
          Pelvis: [22, bank * 10, -bank * 22],
          Neck: [-16, -bank * 8, bank * 10],
          Head: [-8, -bank * 10, bank * 12],
          'WingUpper.L': [0, 0, 8 + drift * 5],
          'WingForearm.L': [0, 0, 4 + drift * 4],
          'WingTip.L': [0, 0, 12 + drift * 6],
          'WingUpper.R': [0, 0, -8 - drift * 5],
          'WingForearm.R': [0, 0, -4 - drift * 4],
          'WingTip.R': [0, 0, -12 - drift * 6],
          TailBase: [-10, -bank * 12, bank * 14],
          TailFan: [-6, -bank * 8, 0],
          'Thigh.L': [55, 0, 0],
          'Thigh.R': [55, 0, 0]
        }
      };
    }
  },
  {
    id: 'avian_dive_swoop',
    name: 'Predator Dive Swoop',
    rigTypes: ['avian'],
    category: 'Aerial',
    icon: 'south_east',
    duration: 2.0,
    loopMode: 'repeat',
    samples: 21,
    description: 'Wings tuck tight for a sleek high-speed dive then flare wide to pull up',
    evaluate: (p) => {
      const dive = smoothPulse(p, 0.35, 0.28);
      const flare = smoothPulse(p, 0.72, 0.22);
      return {
        rootPos: { bone: 'Pelvis', offset: [0, -dive * 0.24 + flare * 0.14, dive * 0.12] },
        rot: {
          Pelvis: [18 + dive * 42 - flare * 40, 0, 0],
          Neck: [-12 - dive * 18 + flare * 16, 0, 0],
          'WingUpper.L': [0, -dive * 58 + flare * 16, -dive * 24 + flare * 38],
          'WingForearm.L': [0, -dive * 42, -dive * 18 + flare * 20],
          'WingUpper.R': [0, dive * 58 - flare * 16, dive * 24 - flare * 38],
          'WingForearm.R': [0, dive * 42, dive * 18 - flare * 20],
          TailBase: [-dive * 16 + flare * 28, 0, 0],
          TailFan: [-dive * 10 + flare * 24, 0, 0]
        }
      };
    }
  },
  {
    id: 'avian_takeoff',
    name: 'Takeoff Launch',
    rigTypes: ['avian'],
    category: 'Aerial',
    icon: 'flight_takeoff',
    duration: 1.8,
    loopMode: 'repeat',
    samples: 21,
    description: 'Crouches, springs off legs, and delivers powerful launch wingbeats',
    evaluate: (p) => {
      const crouch = smoothPulse(p, 0.16, 0.16);
      const climb = smoothPulse(p, 0.58, 0.36);
      const flap = Math.sin(p * TAU * 3) * climb;
      return {
        rootPos: { bone: 'Pelvis', offset: [0, climb * 0.34 - crouch * 0.10, 0] },
        rot: {
          Pelvis: [crouch * 20 - climb * 12, 0, 0],
          'WingUpper.L': [0, 0, -45 * (1 - climb) + flap * 52],
          'WingForearm.L': [0, 0, flap * 36],
          'WingUpper.R': [0, 0, 45 * (1 - climb) - flap * 52],
          'WingForearm.R': [0, 0, -flap * 36],
          'Thigh.L': [-crouch * 45 + climb * 35, 0, 0],
          'Shin.L': [crouch * 70 - climb * 25, 0, 0],
          'Thigh.R': [-crouch * 45 + climb * 35, 0, 0],
          'Shin.R': [crouch * 70 - climb * 25, 0, 0]
        }
      };
    }
  },
  {
    id: 'avian_land_perch',
    name: 'Landing & Perch Flare',
    rigTypes: ['avian'],
    category: 'Aerial',
    icon: 'flight_land',
    duration: 1.8,
    loopMode: 'repeat',
    samples: 21,
    description: 'Air-brake wing flare pitching upright with talons reaching forward to perch',
    evaluate: (p) => {
      const flare = smoothPulse(p, 0.48, 0.32);
      const brake = Math.sin(p * TAU * 4) * flare;
      return {
        rootPos: { bone: 'Pelvis', offset: [0, (1 - flare) * 0.18, 0] },
        rot: {
          Pelvis: [-flare * 28, 0, 0],
          'WingUpper.L': [flare * 26, flare * 18, brake * 42],
          'WingForearm.L': [0, 0, brake * 30],
          'WingUpper.R': [flare * 26, -flare * 18, -brake * 42],
          'WingForearm.R': [0, 0, -brake * 30],
          'Thigh.L': [-flare * 48, 0, 0],
          'Shin.L': [flare * 18, 0, 0],
          'Talons.L': [-flare * 28, 0, 0],
          'Thigh.R': [-flare * 48, 0, 0],
          'Shin.R': [flare * 18, 0, 0],
          'Talons.R': [-flare * 28, 0, 0],
          TailBase: [-flare * 30, 0, 0],
          TailFan: [-flare * 22, 0, 0]
        }
      };
    }
  },
  {
    id: 'avian_perch_idle',
    name: 'Perched Idle',
    rigTypes: ['avian'],
    category: 'Idle',
    icon: 'eco',
    duration: 3.0,
    loopMode: 'repeat',
    samples: 21,
    description: 'Folded wings with gentle breathing and crisp bird-like head glances',
    evaluate: (p) => {
      const b = sinP(p);
      const glance = smoothPulse(p, 0.3, 0.15) - smoothPulse(p, 0.72, 0.15);
      return {
        rootPos: { bone: 'Pelvis', offset: [0, b * 0.008, 0] },
        rot: {
          Chest: [b * 4, 0, 0],
          Neck: [-b * 2, glance * 24, 0],
          Head: [b * 3, glance * 38, glance * 14],
          'WingUpper.L': [0, -48, -58],
          'WingForearm.L': [0, 62, 0],
          'WingHand.L': [0, -35, 0],
          'WingUpper.R': [0, 48, 58],
          'WingForearm.R': [0, -62, 0],
          'WingHand.R': [0, 35, 0],
          TailBase: [-b * 5, 0, 0]
        }
      };
    }
  },
  {
    id: 'avian_hop',
    name: 'Bird Ground Hop',
    rigTypes: ['avian'],
    category: 'Locomotion',
    icon: 'moving',
    duration: 0.9,
    loopMode: 'repeat',
    samples: 17,
    description: 'Bouncy two-footed hops with quick balance wing flicks and tail bob',
    evaluate: (p) => {
      const hop = Math.max(0, sinP(p));
      const crouch = Math.max(0, -sinP(p));
      return {
        rootPos: { bone: 'Pelvis', offset: [0, hop * 0.14 - crouch * 0.05, 0] },
        rot: {
          Pelvis: [crouch * 12 - hop * 8, 0, 0],
          'WingUpper.L': [0, -35 + hop * 22, -48 + hop * 32],
          'WingUpper.R': [0, 35 - hop * 22, 48 - hop * 32],
          'Thigh.L': [-crouch * 35 + hop * 18, 0, 0],
          'Shin.L': [crouch * 55 - hop * 25, 0, 0],
          'Thigh.R': [-crouch * 35 + hop * 18, 0, 0],
          'Shin.R': [crouch * 55 - hop * 25, 0, 0],
          TailBase: [hop * 18 - crouch * 12, 0, 0]
        }
      };
    }
  },
  {
    id: 'avian_walk_strut',
    name: 'Bird Strut & Head Bob',
    rigTypes: ['avian'],
    category: 'Locomotion',
    icon: 'directions_walk',
    duration: 1.0,
    loopMode: 'repeat',
    samples: 17,
    description: 'Alternating bird walk with signature rhythmic forward-back head bobbing',
    evaluate: (p) => {
      const s = sinP(p);
      const c = cosP(p);
      const bob = sin2P(p);
      return {
        rootPos: { bone: 'Pelvis', offset: [0, Math.abs(s) * 0.025, 0] },
        rot: {
          Pelvis: [0, s * 8, -s * 5],
          Neck: [bob * 16, 0, 0],
          Head: [-bob * 14, 0, 0],
          'Thigh.L': [-s * 34, 0, 0],
          'Shin.L': [Math.max(0, c) * 42, 0, 0],
          'Thigh.R': [s * 34, 0, 0],
          'Shin.R': [Math.max(0, -c) * 42, 0, 0],
          'WingUpper.L': [0, -45, -54],
          'WingForearm.L': [0, 56, 0],
          'WingUpper.R': [0, 45, 54],
          'WingForearm.R': [0, -56, 0],
          TailBase: [bob * 8, -s * 8, 0]
        }
      };
    }
  },
  {
    id: 'avian_peck',
    name: 'Peck / Feed',
    rigTypes: ['avian'],
    category: 'Creature',
    icon: 'south',
    duration: 1.5,
    loopMode: 'repeat',
    samples: 21,
    description: 'Rapid double-peck downward with snapping beak and counterbalance tail lift',
    evaluate: (p) => {
      const pk = Math.max(smoothPulse(p, 0.30, 0.14), smoothPulse(p, 0.62, 0.14));
      return {
        rot: {
          Pelvis: [pk * 26, 0, 0],
          Spine: [pk * 16, 0, 0],
          Neck: [pk * 42, 0, 0],
          Head: [pk * 24, 0, 0],
          Beak: [pk * 22, 0, 0],
          TailBase: [-pk * 22, 0, 0],
          'WingUpper.L': [0, -45, -55],
          'WingUpper.R': [0, 45, 55]
        }
      };
    }
  },
  {
    id: 'avian_roar_screech',
    name: 'Dragon Roar / Screech',
    rigTypes: ['avian'],
    category: 'Action',
    icon: 'local_fire_department',
    duration: 2.2,
    loopMode: 'repeat',
    samples: 21,
    description: 'Intimidating wide wing spread, arched neck, and roaring open beak',
    evaluate: (p) => {
      const r = smoothPulse(p, 0.5, 0.42);
      const vib = Math.sin(p * TAU * 9) * r * 4;
      return {
        rootPos: { bone: 'Pelvis', offset: [0, r * 0.04, 0] },
        rot: {
          Pelvis: [-r * 16, 0, 0],
          Spine: [-r * 14, 0, 0],
          Chest: [-r * 14, 0, 0],
          Neck: [-r * 26 + vib, 0, 0],
          Head: [-r * 22 - vib, 0, 0],
          Beak: [r * 36, 0, 0],
          'WingUpper.L': [0, -r * 12, r * 36],
          'WingForearm.L': [0, 0, r * 18],
          'WingUpper.R': [0, r * 12, -r * 36],
          'WingForearm.R': [0, 0, -r * 18],
          TailBase: [-r * 14, sin2P(p) * 18, 0],
          TailFan: [-r * 12, sin2P(p) * 20, 0]
        }
      };
    }
  },
  {
    id: 'avian_preen_ruffle',
    name: 'Wing Ruffle & Preen',
    rigTypes: ['avian'],
    category: 'Creature',
    icon: 'waves',
    duration: 2.4,
    loopMode: 'repeat',
    samples: 21,
    description: 'Quick energetic feather-shake bursts followed by a curious preening head tuck',
    evaluate: (p) => {
      const shake = smoothPulse(p, 0.28, 0.22);
      const preen = smoothPulse(p, 0.72, 0.24);
      const vib = Math.sin(p * TAU * 8) * shake;
      return {
        rot: {
          Chest: [0, preen * 14, vib * 10],
          Neck: [preen * 28, preen * 36, 0],
          Head: [preen * 22, preen * 32, vib * 18],
          'WingUpper.L': [0, -35 + shake * 22, -48 + vib * 26],
          'WingForearm.L': [0, 40, vib * 22],
          'WingUpper.R': [0, 35 - shake * 22, 48 - vib * 26],
          'WingForearm.R': [0, -40, -vib * 22],
          TailBase: [0, vib * 24, 0]
        }
      };
    }
  }
];

// ============================================================================
// 4. CUSTOM / UNIVERSAL CHAIN PRESETS (8 — Works on ANY bone hierarchy!)
// ============================================================================

const CUSTOM_CHAIN_PRESETS = [
  {
    id: 'custom_slither',
    name: 'Serpent Slither',
    rigTypes: ['custom', 'quadruped', 'avian', 'humanoid'],
    category: 'Chain',
    icon: 'gesture',
    duration: 1.6,
    loopMode: 'repeat',
    samples: 21,
    description: 'Traveling lateral S-wave rippling smoothly along every bone in the chain',
    evaluateChain: (p, depth, maxDepth) => {
      const amp = 14 + (depth / Math.max(1, maxDepth)) * 20;
      const phase = p - depth * 0.18;
      return { rot: [0, Math.sin(phase * TAU) * amp, 0] };
    }
  },
  {
    id: 'custom_swim',
    name: 'Fish / Eel Swim',
    rigTypes: ['custom', 'quadruped', 'avian'],
    category: 'Chain',
    icon: 'water',
    duration: 1.2,
    loopMode: 'repeat',
    samples: 21,
    description: 'Hydrodynamic swimming wave—subtle at the head, accelerating toward the tail',
    evaluateChain: (p, depth, maxDepth) => {
      const t = depth / Math.max(1, maxDepth);
      const amp = 6 + t * t * 34;
      const phase = p - depth * 0.16;
      return { rot: [0, Math.sin(phase * TAU) * amp, Math.cos(phase * TAU) * t * 6] };
    }
  },
  {
    id: 'custom_tentacle_sway',
    name: 'Tentacle / Seaweed Sway',
    rigTypes: ['custom', 'quadruped', 'avian', 'humanoid'],
    category: 'Chain',
    icon: 'waves',
    duration: 2.8,
    loopMode: 'repeat',
    samples: 21,
    description: 'Hypnotic dual-axis organic underwater curl and drift',
    evaluateChain: (p, depth, maxDepth) => {
      const t = (depth + 1) / Math.max(1, maxDepth + 1);
      const phase = p - depth * 0.14;
      return {
        rot: [
          Math.sin(phase * TAU) * (12 + t * 18),
          Math.cos(phase * TAU) * (8 + t * 10),
          Math.cos(phase * TAU) * (10 + t * 16)
        ]
      };
    }
  },
  {
    id: 'custom_whip_lash',
    name: 'Whip Crack / Lash',
    rigTypes: ['custom', 'quadruped', 'avian'],
    category: 'Chain',
    icon: 'bolt',
    duration: 1.3,
    loopMode: 'repeat',
    samples: 21,
    description: 'Coiling wind-up followed by a rapid traveling snap wave to the tip',
    evaluateChain: (p, depth, maxDepth) => {
      const t = depth / Math.max(1, maxDepth);
      const wind = smoothPulse(p, 0.25, 0.22);
      const snap = smoothPulse(p, 0.55 + t * 0.16, 0.16);
      return {
        rot: [
          (-wind * 26 + snap * 44) * (0.6 + 0.6 * t),
          0,
          (wind * 12 - snap * 18) * t
        ]
      };
    }
  },
  {
    id: 'custom_curl_uncurl',
    name: 'Spiral Curl & Uncurl',
    rigTypes: ['custom', 'quadruped', 'avian', 'humanoid'],
    category: 'Chain',
    icon: 'cyclone',
    duration: 2.6,
    loopMode: 'repeat',
    samples: 19,
    description: 'Smoothly coils inward into a tight spiral and unfurls back to rest',
    evaluateChain: (p, depth, maxDepth) => {
      const curl = 0.5 - 0.5 * cosP(p);
      const weight = 0.7 + 0.5 * (depth / Math.max(1, maxDepth));
      return { rot: [curl * 32 * weight, 0, 0] };
    }
  },
  {
    id: 'custom_breathe_pulse',
    name: 'Organic Spine Breathe',
    rigTypes: ['custom', 'humanoid', 'quadruped', 'avian'],
    category: 'Idle',
    icon: 'favorite',
    duration: 2.6,
    loopMode: 'repeat',
    samples: 17,
    description: 'Soft rhythmic breathing wave with gentle squash-and-stretch',
    evaluateChain: (p, depth) => {
      const b = sinP((p - depth * 0.06 + 1) % 1);
      return { rot: [b * 8, 0, b * 4] };
    }
  },
  {
    id: 'custom_wiggle_dance',
    name: 'Playful Wiggle',
    rigTypes: ['custom', 'humanoid', 'quadruped', 'avian'],
    category: 'Emote & Dance',
    icon: 'celebration',
    duration: 1.4,
    loopMode: 'repeat',
    samples: 19,
    description: 'Upbeat lively side-to-side shimmy propagating through every joint',
    evaluateChain: (p, depth) => {
      const ph = p - depth * 0.12;
      return { rot: [sin2P(ph) * 8, sinP(ph) * 16, cosP(ph) * 18] };
    }
  },
  {
    id: 'custom_mechanical_hinge',
    name: 'Robotic Articulation',
    rigTypes: ['custom', 'humanoid', 'quadruped', 'avian'],
    category: 'Action',
    icon: 'precision_manufacturing',
    duration: 2.4,
    loopMode: 'repeat',
    samples: 17,
    description: 'Sequential precision hinge bends cycling cleanly from base to tip',
    evaluateChain: (p, depth, maxDepth) => {
      const slot = (depth + 0.5) / Math.max(1, maxDepth + 1);
      const bend = smoothPulse(p, slot * 0.75 + 0.12, 0.22);
      return { rot: [bend * 38, 0, 0] };
    }
  }
];

export const RIG_ANIMATION_PRESETS = [
  ...HUMANOID_PRESETS,
  ...QUADRUPED_PRESETS,
  ...AVIAN_PRESETS,
  ...CUSTOM_CHAIN_PRESETS
];

/**
 * Returns presets filtered by rig preset type ('humanoid' | 'quadruped' | 'avian' | 'custom').
 */
export function getRigPresetsForType(rigType = null) {
  if (!rigType || rigType === 'all') return RIG_ANIMATION_PRESETS;
  return RIG_ANIMATION_PRESETS.filter(
    (p) => Array.isArray(p.rigTypes) && p.rigTypes.includes(rigType)
  );
}

/**
 * Finds a single rig animation preset by ID.
 */
export function getRigPresetById(presetId) {
  return RIG_ANIMATION_PRESETS.find((p) => p.id === presetId) || null;
}

/**
 * Computes hierarchy depth for every bone under `rootObj` (for Chain / Universal presets).
 */
function computeBoneDepths(rootObj) {
  const depths = new Map();
  let maxDepth = 0;
  const visit = (node, d) => {
    if (node.isBone) {
      depths.set(node, d);
      if (d > maxDepth) maxDepth = d;
    }
    if (node.children) {
      node.children.forEach((child) => visit(child, node.isBone ? d + 1 : d));
    }
  };
  visit(rootObj, 0);
  return { depths, maxDepth };
}

/**
 * Estimates the vertical height of an armature in its root local space for scale-accurate root motion.
 */
function estimateArmatureHeight(rootObj, T) {
  rootObj.updateMatrixWorld(true);
  const invRoot = new T.Matrix4().copy(rootObj.matrixWorld).invert();
  const box = new T.Box3();
  const pt = new T.Vector3();
  rootObj.traverse((node) => {
    if (node.isBone) {
      node.getWorldPosition(pt).applyMatrix4(invRoot);
      box.expandByPoint(pt);
    }
  });
  if (box.isEmpty()) return 1.4;
  const size = new T.Vector3();
  box.getSize(size);
  return Math.max(0.25, Math.max(size.y, size.x * 0.6, size.z * 0.6));
}

/**
 * Evaluates a rig animation preset against a live armature `rootGroup` and returns
 * ready-to-insert keyframe tracks:
 *   {
 *     duration,
 *     loopMode,
 *     preset,
 *     tracks: [{ propertyPath, times, values }] // values is array of per-time value arrays
 *   }
 */
export function sampleRigPresetTracks(rootGroup, presetId, THREE_LIB, options = {}) {
  const preset = getRigPresetById(presetId);
  if (!preset || !rootGroup) return null;
  const T = THREE_LIB;

  const intensity = Math.max(0.1, Math.min(2.5, Number(options.intensity ?? 1.0)));
  const speedScale = Math.max(0.25, Math.min(3.0, Number(options.speed ?? 1.0)));
  const duration = Math.max(0.25, Number((preset.duration / speedScale).toFixed(3)));
  const sampleCount = Math.max(7, preset.samples || 17);
  const startTime = Math.max(0, Number(options.startTime ?? 0));
  const flipFacing = Boolean(options.flipFacing);
  const reverse = Boolean(options.reverse);

  const mirrorCanonName = (name) => {
    if (/\.L$/i.test(name)) return name.replace(/\.L$/i, '.R');
    if (/\.R$/i.test(name)) return name.replace(/\.R$/i, '.L');
    return name;
  };

  // Collect all bones in the armature
  const bones = [];
  const boneByCanonName = new Map();
  rootGroup.traverse((node) => {
    if (node.isBone) {
      bones.push(node);
      const display = node.userData?.displayName || node.name;
      boneByCanonName.set(canonicalBoneName(display), node);
      boneByCanonName.set(canonicalBoneName(node.name), node);
    }
  });
  if (bones.length === 0) return null;

  const rigHeight = estimateArmatureHeight(rootGroup, T);
  const { depths, maxDepth } = computeBoneDepths(rootGroup);

  const restQMap = new Map();
  const restPMap = new Map();
  bones.forEach((b) => {
    const rq = b.userData?.restQuaternion;
    restQMap.set(
      b,
      Array.isArray(rq)
        ? new T.Quaternion(rq[0], rq[1], rq[2], rq[3])
        : new T.Quaternion(0, 0, 0, 1)
    );
    const rp = b.userData?.restPosition;
    restPMap.set(
      b,
      Array.isArray(rp)
        ? new T.Vector3(rp[0], rp[1], rp[2])
        : b.position.clone()
    );
  });

  // Track accumulator: propertyPath -> { times: [], values: [] }
  const trackMap = new Map();
  const pushKey = (propertyPath, time, valArr) => {
    let rec = trackMap.get(propertyPath);
    if (!rec) {
      rec = { propertyPath, times: [], values: [] };
      trackMap.set(propertyPath, rec);
    }
    rec.times.push(Number((startTime + time).toFixed(3)));
    rec.values.push(valArr);
  };

  const euler = new T.Euler(0, 0, 0, 'YXZ');
  const deltaQ = new T.Quaternion();
  const finalQ = new T.Quaternion();

  for (let i = 0; i < sampleCount; i++) {
    const p = i / (sampleCount - 1);
    const evalP = reverse ? (1 - p) : p;
    const localTime = p * duration;

    if (typeof preset.evaluate === 'function') {
      const frame = preset.evaluate(evalP) || {};

      // Root-motion position offset (scaled by armature height)
      if (frame.rootPos && Array.isArray(frame.rootPos.offset)) {
        const rootBone =
          boneByCanonName.get(canonicalBoneName(frame.rootPos.bone)) ||
          boneByCanonName.get('Hips') ||
          boneByCanonName.get('Pelvis') ||
          bones[0];
        if (rootBone) {
          const rp = restPMap.get(rootBone);
          const [ox, oy, oz] = frame.rootPos.offset;
          const fx = flipFacing ? -ox : ox;
          const fz = flipFacing ? -oz : oz;
          pushKey(`${rootBone.name}.position`, localTime, [
            rp.x + fx * rigHeight * intensity,
            rp.y + oy * rigHeight * intensity,
            rp.z + fz * rigHeight * intensity
          ]);
        }
      }

      // Named bone Euler rotations -> restQ * deltaQ (with optional 180-deg Y facing flip)
      if (frame.rot && typeof frame.rot === 'object') {
        Object.entries(frame.rot).forEach(([bName, degArr]) => {
          const canon = canonicalBoneName(bName);
          const lookupName = flipFacing ? mirrorCanonName(canon) : canon;
          const bone = boneByCanonName.get(lookupName);
          if (!bone || !Array.isArray(degArr)) return;
          const [rx, ry, rz] = degArr;
          euler.set(
            (Number(rx) || 0) * DEG * intensity,
            (Number(ry) || 0) * DEG * intensity,
            (Number(rz) || 0) * DEG * intensity,
            'YXZ'
          );
          deltaQ.setFromEuler(euler);
          if (flipFacing) {
            // Exact 180-deg Y-axis conjugation: Qy * deltaQ * Qy^-1 = (-x, +y, -z, w)
            deltaQ.x = -deltaQ.x;
            deltaQ.z = -deltaQ.z;
          }
          finalQ.copy(restQMap.get(bone)).multiply(deltaQ).normalize();
          pushKey(`${bone.name}.quaternion`, localTime, [finalQ.x, finalQ.y, finalQ.z, finalQ.w]);
        });
      }
    } else if (typeof preset.evaluateChain === 'function') {
      // Universal depth-based procedural chain motion (works on ANY skeleton!)
      bones.forEach((bone) => {
        const d = depths.get(bone) || 0;
        const sample = preset.evaluateChain(evalP, d, maxDepth);
        if (!sample || !Array.isArray(sample.rot)) return;
        const [rx, ry, rz] = sample.rot;
        euler.set(
          (Number(rx) || 0) * DEG * intensity,
          (Number(ry) || 0) * DEG * intensity,
          (Number(rz) || 0) * DEG * intensity,
          'YXZ'
        );
        deltaQ.setFromEuler(euler);
        if (flipFacing) {
          deltaQ.x = -deltaQ.x;
          deltaQ.z = -deltaQ.z;
        }
        finalQ.copy(restQMap.get(bone)).multiply(deltaQ).normalize();
        pushKey(`${bone.name}.quaternion`, localTime, [finalQ.x, finalQ.y, finalQ.z, finalQ.w]);
      });
    }
  }

  return {
    preset,
    duration,
    loopMode: preset.loopMode || 'repeat',
    tracks: Array.from(trackMap.values())
  };
}
