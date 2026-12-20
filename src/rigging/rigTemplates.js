/**
 * Declarative Rigging Templates for Humanoid, Quadruped, Avian, and Custom Armatures.
 *
 * All bone head/tail coordinates are normalized relative to the target mesh's bounding box:
 *   nx in [-0.5, 0.5]  (left = +X, right = -X in standard front-facing Three.js space)
 *   ny in [0.0, 1.0]   (0 = bounding box bottom, 1 = bounding box top)
 *   nz in [-0.5, 0.5]  (front = +Z, back = -Z)
 *
 * Standardized naming conventions (compatible with Mixamo / VRM retargeting tables):
 *   Center: Root, Hips/Pelvis, Spine, Spine1, Chest, Neck, Head, Jaw
 *   Left / Right: *.L / *.R
 */

export const RIG_PRESET_META = [
  {
    id: 'humanoid',
    name: 'Humanoid',
    subtitle: 'Biped character (arms, legs, spine, head)',
    icon: 'accessibility_new',
    accent: 'cyan'
  },
  {
    id: 'quadruped',
    name: 'Quadruped',
    subtitle: '4-legged animal (dog, cat, horse, wolf)',
    icon: 'pets',
    accent: 'amber'
  },
  {
    id: 'avian',
    name: 'Avian / Winged',
    subtitle: 'Bird or dragon (wings, talons, tail fan)',
    icon: 'flutter_dash',
    accent: 'emerald'
  },
  {
    id: 'custom',
    name: 'Custom Bone',
    subtitle: 'Freeform chain (snakes, tentacles, props)',
    icon: 'hub',
    accent: 'purple'
  }
];

/**
 * Determines symmetry side from a bone name ('L' | 'R' | 'C').
 */
export function getSymmetrySide(name = '') {
  if (/\.L$/i.test(name) || /_L$/i.test(name) || /^Left/i.test(name)) return 'L';
  if (/\.R$/i.test(name) || /_R$/i.test(name) || /^Right/i.test(name)) return 'R';
  return 'C';
}

/**
 * Returns the mirrored bone name if left/right, or null for center bones.
 */
export function getMirrorBoneName(name = '') {
  if (/\.L$/.test(name)) return name.replace(/\.L$/, '.R');
  if (/\.R$/.test(name)) return name.replace(/\.R$/, '.L');
  if (/\.l$/.test(name)) return name.replace(/\.l$/, '.r');
  if (/\.r$/.test(name)) return name.replace(/\.r$/, '.l');
  if (/_L$/.test(name)) return name.replace(/_L$/, '_R');
  if (/_R$/.test(name)) return name.replace(/_R$/, '_L');
  if (/^Left/.test(name)) return name.replace(/^Left/, 'Right');
  if (/^Right/.test(name)) return name.replace(/^Right/, 'Left');
  return null;
}

/**
 * Returns true if the bone is a root-motion bone (supports translation as well as rotation in Pose Mode).
 */
export function isRootMotionBone(name = '') {
  return /^(Root|Hips|Pelvis)$/i.test(String(name || '').trim());
}

/**
 * Builds the declarative bone blueprint array for a given preset.
 *
 * Each blueprint item:
 *   { name, parent, head: [nx, ny, nz], tail: [nx, ny, nz], symmetrySide, envelopeRadius, ikChain? }
 */
export function buildRigBlueprint(presetId = 'humanoid', options = {}) {
  const {
    includeJaw = true,
    includeFingers = true,
    detailedFingers = false,
    tailSegments = 4,
    includeEars = true
  } = options;

  if (presetId === 'humanoid') {
    const bones = [
      { name: 'Root', parent: null, head: [0, 0.0, 0], tail: [0, 0.12, 0], symmetrySide: 'C', envelopeRadius: 0.05 },
      { name: 'Hips', parent: 'Root', head: [0, 0.50, 0], tail: [0, 0.58, 0], symmetrySide: 'C', envelopeRadius: 0.16 },
      { name: 'Spine', parent: 'Hips', head: [0, 0.58, 0], tail: [0, 0.67, 0], symmetrySide: 'C', envelopeRadius: 0.15 },
      { name: 'Spine1', parent: 'Spine', head: [0, 0.67, 0], tail: [0, 0.75, 0], symmetrySide: 'C', envelopeRadius: 0.15 },
      { name: 'Chest', parent: 'Spine1', head: [0, 0.75, 0], tail: [0, 0.83, 0], symmetrySide: 'C', envelopeRadius: 0.16 },
      { name: 'Neck', parent: 'Chest', head: [0, 0.83, 0], tail: [0, 0.88, 0], symmetrySide: 'C', envelopeRadius: 0.08 },
      { name: 'Head', parent: 'Neck', head: [0, 0.88, 0], tail: [0, 0.99, 0], symmetrySide: 'C', envelopeRadius: 0.12 }
    ];

    if (includeJaw) {
      bones.push({
        name: 'Jaw',
        parent: 'Head',
        head: [0, 0.90, 0.03],
        tail: [0, 0.885, 0.11],
        symmetrySide: 'C',
        envelopeRadius: 0.05
      });
    }

    // Left (+X) & Right (-X) Arms and Legs
    for (const [side, sx] of [['L', 1], ['R', -1]]) {
      bones.push(
        {
          name: `Shoulder.${side}`,
          parent: 'Chest',
          head: [sx * 0.04, 0.81, 0],
          tail: [sx * 0.14, 0.81, 0],
          symmetrySide: side,
          envelopeRadius: 0.09
        },
        {
          name: `UpperArm.${side}`,
          parent: `Shoulder.${side}`,
          head: [sx * 0.14, 0.81, 0],
          tail: [sx * 0.28, 0.79, -0.01],
          symmetrySide: side,
          envelopeRadius: 0.085,
          ikChain: { id: `Arm.${side}`, role: 'upper', poleHint: [0, 0, -1] }
        },
        {
          name: `Forearm.${side}`,
          parent: `UpperArm.${side}`,
          head: [sx * 0.28, 0.79, -0.01],
          tail: [sx * 0.41, 0.77, 0.01],
          symmetrySide: side,
          envelopeRadius: 0.075,
          ikChain: { id: `Arm.${side}`, role: 'lower', poleHint: [0, 0, -1] }
        },
        {
          name: `Hand.${side}`,
          parent: `Forearm.${side}`,
          head: [sx * 0.41, 0.77, 0.01],
          tail: [sx * 0.46, 0.765, 0.01],
          symmetrySide: side,
          envelopeRadius: 0.06,
          ikChain: { id: `Arm.${side}`, role: 'effector' }
        }
      );

      if (includeFingers) {
        if (detailedFingers) {
          const fingerOffsets = [
            ['Thumb', 0.025, -0.01, 0.035],
            ['Index', 0.045, 0.002, 0.02],
            ['Middle', 0.05, 0.003, 0.005],
            ['Ring', 0.045, 0.001, -0.01],
            ['Pinky', 0.038, -0.002, -0.022]
          ];
          fingerOffsets.forEach(([fname, dx, dy, dz]) => {
            bones.push({
              name: `${fname}.${side}`,
              parent: `Hand.${side}`,
              head: [sx * 0.455, 0.765 + dy, 0.01 + dz * 0.5],
              tail: [sx * (0.455 + dx), 0.762 + dy, 0.01 + dz],
              symmetrySide: side,
              envelopeRadius: 0.025
            });
          });
        } else {
          bones.push({
            name: `Fingers.${side}`,
            parent: `Hand.${side}`,
            head: [sx * 0.46, 0.765, 0.01],
            tail: [sx * 0.50, 0.76, 0.01],
            symmetrySide: side,
            envelopeRadius: 0.045
          });
        }
      }

      // Legs
      bones.push(
        {
          name: `Thigh.${side}`,
          parent: 'Hips',
          head: [sx * 0.095, 0.49, 0],
          tail: [sx * 0.095, 0.27, 0.015],
          symmetrySide: side,
          envelopeRadius: 0.11,
          ikChain: { id: `Leg.${side}`, role: 'upper', poleHint: [0, 0, 1] }
        },
        {
          name: `Shin.${side}`,
          parent: `Thigh.${side}`,
          head: [sx * 0.095, 0.27, 0.015],
          tail: [sx * 0.095, 0.06, -0.01],
          symmetrySide: side,
          envelopeRadius: 0.085,
          ikChain: { id: `Leg.${side}`, role: 'lower', poleHint: [0, 0, 1] }
        },
        {
          name: `Foot.${side}`,
          parent: `Shin.${side}`,
          head: [sx * 0.095, 0.06, -0.01],
          tail: [sx * 0.095, 0.015, 0.07],
          symmetrySide: side,
          envelopeRadius: 0.065,
          ikChain: { id: `Leg.${side}`, role: 'effector' }
        },
        {
          name: `Toe.${side}`,
          parent: `Foot.${side}`,
          head: [sx * 0.095, 0.015, 0.07],
          tail: [sx * 0.095, 0.01, 0.12],
          symmetrySide: side,
          envelopeRadius: 0.045
        }
      );
    }

    return bones;
  }

  if (presetId === 'quadruped') {
    const bones = [
      { name: 'Root', parent: null, head: [0, 0.0, 0], tail: [0, 0.12, 0], symmetrySide: 'C', envelopeRadius: 0.05 },
      { name: 'Pelvis', parent: 'Root', head: [0, 0.60, -0.24], tail: [0, 0.62, -0.14], symmetrySide: 'C', envelopeRadius: 0.16 },
      { name: 'Spine', parent: 'Pelvis', head: [0, 0.62, -0.14], tail: [0, 0.63, 0.0], symmetrySide: 'C', envelopeRadius: 0.16 },
      { name: 'Spine1', parent: 'Spine', head: [0, 0.63, 0.0], tail: [0, 0.64, 0.13], symmetrySide: 'C', envelopeRadius: 0.16 },
      { name: 'Chest', parent: 'Spine1', head: [0, 0.64, 0.13], tail: [0, 0.66, 0.24], symmetrySide: 'C', envelopeRadius: 0.17 },
      { name: 'Neck', parent: 'Chest', head: [0, 0.66, 0.24], tail: [0, 0.76, 0.31], symmetrySide: 'C', envelopeRadius: 0.11 },
      { name: 'Neck1', parent: 'Neck', head: [0, 0.76, 0.31], tail: [0, 0.84, 0.36], symmetrySide: 'C', envelopeRadius: 0.10 },
      { name: 'Head', parent: 'Neck1', head: [0, 0.84, 0.36], tail: [0, 0.86, 0.49], symmetrySide: 'C', envelopeRadius: 0.12 },
      { name: 'Jaw', parent: 'Head', head: [0, 0.81, 0.39], tail: [0, 0.78, 0.49], symmetrySide: 'C', envelopeRadius: 0.06 }
    ];

    // Configurable Tail segments
    const numTail = Math.max(1, Math.min(8, Number(tailSegments) || 4));
    let prevTail = 'Pelvis';
    let tailZ = -0.26;
    let tailY = 0.60;
    const stepZ = 0.22 / numTail;
    for (let i = 1; i <= numTail; i++) {
      const nextZ = tailZ - stepZ;
      const nextY = tailY - 0.03 * (i / numTail);
      bones.push({
        name: `Tail${i}`,
        parent: prevTail,
        head: [0, tailY, tailZ],
        tail: [0, nextY, nextZ],
        symmetrySide: 'C',
        envelopeRadius: Math.max(0.035, 0.075 - i * 0.008)
      });
      prevTail = `Tail${i}`;
      tailZ = nextZ;
      tailY = nextY;
    }

    // Front & Hind Legs + Optional Ears
    for (const [side, sx] of [['L', 1], ['R', -1]]) {
      // Front Legs
      bones.push(
        {
          name: `Scapula.${side}`,
          parent: 'Chest',
          head: [sx * 0.08, 0.67, 0.19],
          tail: [sx * 0.13, 0.56, 0.22],
          symmetrySide: side,
          envelopeRadius: 0.10
        },
        {
          name: `FrontUpperLeg.${side}`,
          parent: `Scapula.${side}`,
          head: [sx * 0.13, 0.56, 0.22],
          tail: [sx * 0.13, 0.34, 0.18],
          symmetrySide: side,
          envelopeRadius: 0.09,
          ikChain: { id: `FrontLeg.${side}`, role: 'upper', poleHint: [0, 0, -1] }
        },
        {
          name: `FrontLowerLeg.${side}`,
          parent: `FrontUpperLeg.${side}`,
          head: [sx * 0.13, 0.34, 0.18],
          tail: [sx * 0.13, 0.12, 0.21],
          symmetrySide: side,
          envelopeRadius: 0.075,
          ikChain: { id: `FrontLeg.${side}`, role: 'lower', poleHint: [0, 0, -1] }
        },
        {
          name: `FrontAnkle.${side}`,
          parent: `FrontLowerLeg.${side}`,
          head: [sx * 0.13, 0.12, 0.21],
          tail: [sx * 0.13, 0.03, 0.23],
          symmetrySide: side,
          envelopeRadius: 0.055,
          ikChain: { id: `FrontLeg.${side}`, role: 'effector' }
        },
        {
          name: `FrontPaw.${side}`,
          parent: `FrontAnkle.${side}`,
          head: [sx * 0.13, 0.03, 0.23],
          tail: [sx * 0.13, 0.015, 0.29],
          symmetrySide: side,
          envelopeRadius: 0.05
        }
      );

      // Hind Legs
      bones.push(
        {
          name: `HindThigh.${side}`,
          parent: 'Pelvis',
          head: [sx * 0.12, 0.57, -0.22],
          tail: [sx * 0.13, 0.36, -0.17],
          symmetrySide: side,
          envelopeRadius: 0.10,
          ikChain: { id: `HindLeg.${side}`, role: 'upper', poleHint: [0, 0, 1] }
        },
        {
          name: `HindShin.${side}`,
          parent: `HindThigh.${side}`,
          head: [sx * 0.13, 0.36, -0.17],
          tail: [sx * 0.13, 0.17, -0.27],
          symmetrySide: side,
          envelopeRadius: 0.08,
          ikChain: { id: `HindLeg.${side}`, role: 'lower', poleHint: [0, 0, 1] }
        },
        {
          name: `HindHock.${side}`,
          parent: `HindShin.${side}`,
          head: [sx * 0.13, 0.17, -0.27],
          tail: [sx * 0.13, 0.03, -0.23],
          symmetrySide: side,
          envelopeRadius: 0.06,
          ikChain: { id: `HindLeg.${side}`, role: 'effector' }
        },
        {
          name: `HindPaw.${side}`,
          parent: `HindHock.${side}`,
          head: [sx * 0.13, 0.03, -0.23],
          tail: [sx * 0.13, 0.015, -0.17],
          symmetrySide: side,
          envelopeRadius: 0.05
        }
      );

      if (includeEars) {
        bones.push({
          name: `Ear.${side}`,
          parent: 'Head',
          head: [sx * 0.06, 0.89, 0.37],
          tail: [sx * 0.10, 0.98, 0.35],
          symmetrySide: side,
          envelopeRadius: 0.045
        });
      }
    }

    return bones;
  }

  if (presetId === 'avian') {
    const bones = [
      { name: 'Root', parent: null, head: [0, 0.0, 0], tail: [0, 0.12, 0], symmetrySide: 'C', envelopeRadius: 0.05 },
      { name: 'Pelvis', parent: 'Root', head: [0, 0.48, -0.06], tail: [0, 0.56, 0.0], symmetrySide: 'C', envelopeRadius: 0.14 },
      { name: 'Spine', parent: 'Pelvis', head: [0, 0.56, 0.0], tail: [0, 0.65, 0.06], symmetrySide: 'C', envelopeRadius: 0.14 },
      { name: 'Chest', parent: 'Spine', head: [0, 0.65, 0.06], tail: [0, 0.74, 0.12], symmetrySide: 'C', envelopeRadius: 0.15 },
      { name: 'Neck', parent: 'Chest', head: [0, 0.74, 0.12], tail: [0, 0.85, 0.16], symmetrySide: 'C', envelopeRadius: 0.08 },
      { name: 'Head', parent: 'Neck', head: [0, 0.85, 0.16], tail: [0, 0.94, 0.22], symmetrySide: 'C', envelopeRadius: 0.10 },
      { name: 'Beak', parent: 'Head', head: [0, 0.91, 0.23], tail: [0, 0.89, 0.35], symmetrySide: 'C', envelopeRadius: 0.05 },
      { name: 'TailBase', parent: 'Pelvis', head: [0, 0.47, -0.09], tail: [0, 0.42, -0.24], symmetrySide: 'C', envelopeRadius: 0.09 },
      { name: 'TailFan', parent: 'TailBase', head: [0, 0.42, -0.24], tail: [0, 0.37, -0.45], symmetrySide: 'C', envelopeRadius: 0.12 }
    ];

    for (const [side, sx] of [['L', 1], ['R', -1]]) {
      // Wings
      bones.push(
        {
          name: `WingShoulder.${side}`,
          parent: 'Chest',
          head: [sx * 0.05, 0.71, 0.08],
          tail: [sx * 0.14, 0.72, 0.06],
          symmetrySide: side,
          envelopeRadius: 0.09
        },
        {
          name: `WingUpper.${side}`,
          parent: `WingShoulder.${side}`,
          head: [sx * 0.14, 0.72, 0.06],
          tail: [sx * 0.26, 0.73, 0.01],
          symmetrySide: side,
          envelopeRadius: 0.09,
          ikChain: { id: `Wing.${side}`, role: 'upper', poleHint: [0, 0, -1] }
        },
        {
          name: `WingForearm.${side}`,
          parent: `WingUpper.${side}`,
          head: [sx * 0.26, 0.73, 0.01],
          tail: [sx * 0.37, 0.74, 0.05],
          symmetrySide: side,
          envelopeRadius: 0.085,
          ikChain: { id: `Wing.${side}`, role: 'lower', poleHint: [0, 0, -1] }
        },
        {
          name: `WingHand.${side}`,
          parent: `WingForearm.${side}`,
          head: [sx * 0.37, 0.74, 0.05],
          tail: [sx * 0.45, 0.74, 0.03],
          symmetrySide: side,
          envelopeRadius: 0.075,
          ikChain: { id: `Wing.${side}`, role: 'effector' }
        },
        {
          name: `WingTip.${side}`,
          parent: `WingHand.${side}`,
          head: [sx * 0.45, 0.74, 0.03],
          tail: [sx * 0.50, 0.74, -0.01],
          symmetrySide: side,
          envelopeRadius: 0.06
        }
      );

      // Legs
      bones.push(
        {
          name: `Thigh.${side}`,
          parent: 'Pelvis',
          head: [sx * 0.08, 0.46, -0.03],
          tail: [sx * 0.08, 0.28, 0.02],
          symmetrySide: side,
          envelopeRadius: 0.08,
          ikChain: { id: `Leg.${side}`, role: 'upper', poleHint: [0, 0, -1] }
        },
        {
          name: `Shin.${side}`,
          parent: `Thigh.${side}`,
          head: [sx * 0.08, 0.28, 0.02],
          tail: [sx * 0.08, 0.08, -0.04],
          symmetrySide: side,
          envelopeRadius: 0.065,
          ikChain: { id: `Leg.${side}`, role: 'lower', poleHint: [0, 0, -1] }
        },
        {
          name: `Foot.${side}`,
          parent: `Shin.${side}`,
          head: [sx * 0.08, 0.08, -0.04],
          tail: [sx * 0.08, 0.02, 0.02],
          symmetrySide: side,
          envelopeRadius: 0.055,
          ikChain: { id: `Leg.${side}`, role: 'effector' }
        },
        {
          name: `Talons.${side}`,
          parent: `Foot.${side}`,
          head: [sx * 0.08, 0.02, 0.02],
          tail: [sx * 0.08, 0.01, 0.10],
          symmetrySide: side,
          envelopeRadius: 0.045
        }
      );
    }

    return bones;
  }

  // Custom / Freeform Bone starter chain
  return [
    { name: 'Root', parent: null, head: [0, 0.15, 0], tail: [0, 0.50, 0], symmetrySide: 'C', envelopeRadius: 0.16 },
    { name: 'Bone1', parent: 'Root', head: [0, 0.50, 0], tail: [0, 0.85, 0], symmetrySide: 'C', envelopeRadius: 0.14 }
  ];
}
