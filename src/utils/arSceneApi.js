// src/utils/arSceneApi.js
/**
 * AR-Test Scene Constructor API Engine
 * Standardized specification, parser, validator, and applier for procedural
 * and multi-modal 3D AR scene generation via Google Gemini and LLMs.
 */

import * as THREE from 'three';
import { normalizeVectorPointsList } from './inflationEngine.js';
import {
  extractMeshTopology,
  pokeFace,
  expandVertexToCircle,
  moveVertices,
  extrudeFace,
  insetFace,
  deleteFace,
  deleteVertex
} from './geometryTopologyEngine.js';
import { createPrimitiveThreeGeometry } from './geometryHelper.js';
import {
  AUDIO_SCHEMA_ID,
  SUPPORTED_STEP_COUNTS,
  createAudioTrack,
  createDefaultAudioConfig,
  createReactiveBinding,
  normalizeAudioConfig as normalizeStudioAudioConfig
} from '../audio/audioSchema.js';
import { ALL_PRESETS, getPresetById } from '../audio/soundLibrary.js';

// =========================================================================
// 1. API SCHEMA SPECIFICATION CONSTANTS
// =========================================================================

export const AR_SCENE_API_VERSION = '1.4.0';

export const VALID_AUDIO_TRACK_CATEGORIES = [
  'soundscape',
  'drums',
  'bass',
  'synth',
  'chord',
  'sfx'
];

export const VALID_AUDIO_BINDINGS = [
  'mindar:targetFound (loop)',
  'shader:pulse_uniform',
  'particle:burst_trigger',
  'three:PositionalAudio'
];

export const VALID_AUDIO_PRESET_IDS = ALL_PRESETS.map((p) => p.id);

export const VALID_ANIMATION_EASINGS = [
  'linear',
  'easeInQuad',
  'easeOutQuad',
  'easeInOutQuad',
  'easeOutCubic',
  'easeInOutCubic',
  'easeOutBack'
];

export const SAMPLE_AUDIO_API_PAYLOAD = {
  audio: {
    schema: 'starwear-ar-audio/v2',
    mode: 'replace',
    project: 'Midnight Neon Drop Score',
    bpm: 124,
    swing: 0.12,
    totalSteps: 16,
    bars: 1,
    loop: true,
    masterVolume: 0.85,
    lifecycle: {
      onTargetFound: { action: 'fadeInAndPlay', durationMs: 500 },
      onTargetLost: { action: 'fadeOutAndPause', durationMs: 700 }
    },
    tracks: [
      {
        id: 'track_pad_01',
        name: 'Obsidian Void Pad',
        presetId: 'scape_obsidian_void',
        category: 'soundscape',
        binding: 'mindar:targetFound (loop)',
        volume: 0.72,
        pan: 0.0,
        muted: false,
        solo: false,
        steps: [0, 8],
        notes: ['C3', 'G3', 'B3', 'E4'],
        effects: { reverb: 0.45, delay: 0.2, filterCutoff: 2400 }
      },
      {
        id: 'track_kick_01',
        name: '808 Sub Pulse',
        presetId: 'drum_808_sub',
        category: 'drums',
        binding: 'shader:pulse_uniform',
        volume: 0.84,
        pan: 0.0,
        muted: false,
        solo: false,
        steps: [0, 4, 8, 12],
        effects: { reverb: 0.08, delay: 0.0, filterCutoff: 12000 }
      },
      {
        id: 'track_synth_01',
        name: 'Neon Sub Lead',
        presetId: 'synth_sub_saw',
        category: 'synth',
        binding: 'mindar:targetFound (loop)',
        volume: 0.65,
        pan: 0.15,
        muted: false,
        solo: false,
        steps: [0, 3, 6, 10, 14],
        notes: ['C3', 'Eb3', 'G3', 'Bb3', 'G3'],
        effects: { reverb: 0.3, delay: 0.25, filterCutoff: 3600 }
      }
    ],
    sfxCues: [
      {
        id: 'cue_portal_open',
        name: 'Portal Whoosh',
        presetId: 'sfx_portal_whoosh',
        anchorTarget: 'portal',
        volume: 0.85,
        spatial: true
      }
    ]
  }
};

export const SAMPLE_ANIMATIONS_API_PAYLOAD = {
  animations: {
    mode: 'replace',
    durationSeconds: 6.0,
    loop: true,
    autoplay: true,
    bpmSync: true,
    clips: [
      {
        id: 'clip_hero_reveal',
        name: 'Hero Reveal Float',
        target: 'Emblem Core',
        easing: 'easeOutCubic',
        startTime: 0.0,
        duration: 6.0,
        loop: true,
        keyframes: [
          { time: 0.0, position: [0, 0.0, 0], rotation: [0, 0, 0], scale: [0.85, 0.85, 0.85], opacity: 0.0 },
          { time: 1.2, position: [0, 0.25, 0], rotation: [0, 180, 0], scale: [1.05, 1.05, 1.05], opacity: 1.0 },
          { time: 3.0, position: [0, 0.35, 0], rotation: [0, 360, 0], scale: [1.0, 1.0, 1.0], opacity: 1.0 },
          { time: 6.0, position: [0, 0.0, 0], rotation: [0, 720, 0], scale: [0.85, 0.85, 0.85], opacity: 0.0 }
        ]
      }
    ]
  }
};

export function buildGeminiAudioPrompt() {
  const byCategory = ALL_PRESETS.reduce((acc, preset) => {
    if (!acc[preset.category]) acc[preset.category] = [];
    acc[preset.category].push(preset.id);
    return acc;
  }, {});
  const presetSummary = Object.entries(byCategory)
    .map(([cat, ids]) => `  - ${cat}: ${ids.join(', ')}`)
    .join('\n');

  return `You are the Studio 44 Audio Architect for Star weAR (starwear-ar-audio/v2).
Listen to the attached audio clip OR read my sound description below, analyze its tempo (BPM), groove/swing, instrumentation, energy, and mood, and output ONLY a single valid JSON block ready to paste into the Studio 44 Audio Sequencer API.

Rules:
- Output ONLY valid JSON inside a \`\`\`json block (no extra prose).
- Estimate BPM (50–200) and swing (0.0–0.5).
- Build 2 to 6 layered tracks covering soundscape/pad, bass, drums/cadence, melody, and/or spatial SFX.
- Use 16-step (or 32-step) 0-based active step arrays ("steps").
- Include MindAR lifecycle fade durations ("onTargetFound" / "onTargetLost").
- Keep masterVolume <= 0.9 and balance individual track volumes so nothing clips.
- Choose presetId values strictly from the built-in Studio 44 Sound Library:
${presetSummary}

Schema:
{
  "audio": {
    "schema": "starwear-ar-audio/v2",
    "mode": "replace",
    "project": "Descriptive Track Name",
    "bpm": 120,
    "swing": 0.0,
    "totalSteps": 16,
    "bars": 1,
    "loop": true,
    "masterVolume": 0.85,
    "lifecycle": {
      "onTargetFound": { "action": "fadeInAndPlay", "durationMs": 500 },
      "onTargetLost": { "action": "fadeOutAndPause", "durationMs": 700 }
    },
    "tracks": [
      {
        "id": "track_1",
        "name": "Track Name",
        "category": "soundscape | drums | bass | synth | chord | sfx",
        "presetId": "scape_obsidian_void",
        "binding": "mindar:targetFound (loop) | shader:pulse_uniform | particle:burst_trigger | three:PositionalAudio",
        "volume": 0.75,
        "pan": 0.0,
        "muted": false,
        "solo": false,
        "steps": [0, 4, 8, 12],
        "effects": { "reverb": 0.3, "delay": 0.15, "filterCutoff": 3200 }
      }
    ]
  }
}

My sound description / attached clip:
[DESCRIBE YOUR SOUND OR ATTACH AUDIO CLIP HERE]`;
}

export const GEMINI_AUDIO_SEQUENCER_PROMPT = buildGeminiAudioPrompt();

export const GEMINI_ANIMATION_TIMELINE_PROMPT = `You are the Studio 44 Motion Director for Star weAR.
Read my animation description below and translate it into ONLY a single valid JSON block formatted for the Studio 44 Animation Timeline API.

Rules:
- Output ONLY valid JSON inside a \`\`\`json block (no extra prose).
- Units: positions in meters [x, y, z] (+X right, +Y up, -Z forward); rotations in Euler degrees [rx, ry, rz]; scale multipliers [sx, sy, sz]; opacity 0.0–1.0.
- Sort keyframes in ascending order by "time" (seconds).
- Match "target" exactly to the scene object/group name I provide.
- Use smooth easing values: "linear", "easeInQuad", "easeOutQuad", "easeInOutQuad", "easeOutCubic", "easeInOutCubic", or "easeOutBack".

Schema:
{
  "animations": {
    "mode": "replace",
    "durationSeconds": 6.0,
    "loop": true,
    "autoplay": true,
    "bpmSync": false,
    "clips": [
      {
        "id": "clip_1",
        "name": "Clip Name",
        "target": "Exact Object Name",
        "easing": "easeOutCubic",
        "startTime": 0.0,
        "duration": 6.0,
        "loop": true,
        "keyframes": [
          { "time": 0.0, "position": [0, 0, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1], "opacity": 1.0 },
          { "time": 3.0, "position": [0, 0.25, 0], "rotation": [0, 180, 0], "scale": [1.05, 1.05, 1.05], "opacity": 1.0 },
          { "time": 6.0, "position": [0, 0, 0], "rotation": [0, 360, 0], "scale": [1, 1, 1], "opacity": 1.0 }
        ]
      }
    ]
  }
}

Target object name(s) and animation description:
[DESCRIBE YOUR MOTION & TARGET NAME(S) HERE]`;

export const VALID_PRIMITIVE_TYPES = [
  'box',
  'sphere',
  'cylinder',
  'cone',
  'torus',
  'torusKnot',
  'capsule',
  'plane',
  'ring',
  'icosahedron',
  'dodecahedron',
  'tetrahedron',
  'vectorExtrude',
  'vectorInflate',
  'vectorRevolve',
  'vectorSweep',
  'vectorCarve',
  'svg',
  'svgExtrude',
  'customMesh'
];

export const VALID_TOPOLOGY_OPERATIONS = [
  'pokeFace',
  'addVertexToFace',
  'expandVertexToCircle',
  'vertexCircleExpander',
  'moveVertices',
  'elevateVertex',
  'raisePeak',
  'extrudeFace',
  'insetFace',
  'deleteFace',
  'deleteVertex',
  'subdivideEdge'
];

export const VALID_SCENE_ENV_PRESETS = [
  'studio-chrome',
  'city',
  'sunset',
  'forest',
  'night',
  'cyber',
  'neutral',
  'none'
];

export const VALID_PROCEDURAL_PATTERNS = [
  'honeycomb',
  'carbon-fiber',
  'brushed-metal',
  'grid',
  'dots',
  'camo',
  'gingham',
  'checkerboard',
  'twill-crosshatch'
];

export const VALID_SCATTER_DISTRIBUTIONS = [
  'random',
  'grid',
  'hex-grid'
];

export const VALID_SCATTER_PROTOTYPES = [
  'leaf',
  'grass',
  'flower',
  'clover',
  'pine',
  'pebble',
  'crystal',
  'box',
  'sphere',
  'cone',
  'cylinder'
];

export const VALID_LIGHT_TYPES = [
  'point',
  'spot',
  'directional',
  'hemisphere'
];

export const VALID_FONT_FAMILIES = [
  'helvetiker_bold',
  'helvetiker_regular',
  'optimer_bold',
  'optimer_regular',
  'gentilis_bold',
  'gentilis_regular',
  'droid_sans_bold',
  'droid_sans_regular',
  'droid_serif_bold',
  'droid_serif_regular'
];

export const VALID_PARTICLE_PRESETS = [
  'cosmic-stardust',
  'mystic-fireflies',
  'amber-embers',
  'cyber-matrix',
  'cherry-blossom',
  'winter-snowfall',
  'golden-sparkles',
  'toxic-spores',
  'deep-ocean',
  'electric-storm'
];

export const VALID_PORTAL_PRESETS = [
  'cosmic-nebula',
  'cyber-matrix',
  'virtual-window',
  'luxury-gallery',
  'stargate-ring',
  'inferno-rift',
  'aurora-sanctuary',
  'synthwave-arcade'
];

// =========================================================================
// 2. RESILIENT JSON & LLM OUTPUT PARSER
// =========================================================================

/**
 * Extracts and parses JSON from raw input string, tolerating markdown code fences,
 * conversational prefix/suffix text, trailing commas, and single-quote anomalies.
 */
export function parseArSceneInput(rawInput) {
  if (!rawInput) {
    throw new Error('Input is empty. Please provide a JSON payload or Gemini output.');
  }

  let text = String(rawInput).trim();

  // Strip markdown code fences if present (e.g. ```json ... ``` or ``` ...)
  const codeBlockMatch = text.match(/```(?:json|javascript|js)?\s*([\s\S]*?)```/i);
  if (codeBlockMatch && codeBlockMatch[1]) {
    text = codeBlockMatch[1].trim();
  } else {
    // If no code block, try finding the outermost curly braces { ... }
    const firstBrace = text.indexOf('{');
    const lastBrace = text.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      text = text.substring(firstBrace, lastBrace + 1).trim();
    }
  }

  // Sanitize common LLM syntax slip-ups (trailing commas before } or ])
  const sanitized = text
    .replace(/,\s*([}\]])/g, '$1')
    .replace(/\/\*[\s\S]*?\*\/|([^:]|^)\/\/.*$/gm, '$1'); // Strip single and multiline comments

  try {
    return JSON.parse(sanitized);
  } catch (err) {
    // Secondary fallback: Try lenient evaluation of JavaScript object notation
    try {
      const fn = new Function(`return (${sanitized});`);
      const evaluated = fn();
      if (evaluated && typeof evaluated === 'object') {
        return evaluated;
      }
    } catch {
      // Throw original error with helpful hint
      throw new Error(`Invalid JSON format: ${err.message}. Please verify the payload syntax.`);
    }
    throw new Error(`Failed to parse scene JSON: ${err.message}`);
  }
}

// =========================================================================
// 3. TOPOLOGY OPERATIONS & PROCEDURAL MESH EXTENSION ENGINE
// =========================================================================

/**
 * Executes a list of procedural topology operations on a base topology or mesh.
 * Implements full support for the user's diagram:
 * - View 1: Quad/polygon base
 * - View 2: pokeFace (add vertex to face center, creating radiating edges)
 * - View 3: moveVertices / elevateVertex (raise vertex above face along normal / Y axis to create a peak)
 * - View 4 (4.a & 4.b): expandVertexToCircle (expand peak vertex into a circular face with radius and height offset)
 * - Extrude, Inset, Subdivide, Delete Face / Vertex
 */
export function executeTopologyOperations(baseInput, operations = [], THREE_LIB = THREE) {
  let topology = null;
  if (baseInput && Array.isArray(baseInput.vertices)) {
    // Deep clone topology so we don't mutate input
    topology = JSON.parse(JSON.stringify(baseInput));
  } else if (baseInput && baseInput.isBufferGeometry) {
    topology = extractMeshTopology(baseInput);
  } else if (typeof baseInput === 'string' || (baseInput && typeof baseInput === 'object' && baseInput.type)) {
    // Generate primitive Three geometry first
    const type = typeof baseInput === 'string' ? baseInput : (baseInput.type || 'box');
    const params = typeof baseInput === 'object' ? (baseInput.params || baseInput) : {};
    const geom = createPrimitiveThreeGeometry(type, params, THREE_LIB);
    if (geom) {
      topology = extractMeshTopology(geom);
    }
  }

  if (!topology || !Array.isArray(topology.vertices) || topology.vertices.length === 0) {
    // Fallback: create unit box topology
    const boxGeom = new THREE_LIB.BoxGeometry(1, 1, 1);
    topology = extractMeshTopology(boxGeom);
  }

  if (!operations || !Array.isArray(operations) || operations.length === 0) {
    return topology;
  }

  // Helper to find face by semantic name ('top', 'bottom', 'front', 'back', 'left', 'right')
  const resolveFaceIndex = (spec) => {
    if (typeof spec === 'number') {
      return spec >= 0 && spec < topology.faces.length ? spec : 0;
    }
    if (typeof spec !== 'string') return 0;
    const name = spec.toLowerCase().trim();
    if (name === 'last') return Math.max(0, topology.faces.length - 1);
    if (name === 'first') return 0;

    // Search for face with normal closest to direction
    let bestIdx = 0;
    let bestScore = -Infinity;

    for (let f = 0; f < topology.faces.length; f++) {
      const faceVerts = topology.faces[f];
      if (!faceVerts || faceVerts.length < 3) continue;
      const v0 = topology.vertices[faceVerts[0]];
      const v1 = topology.vertices[faceVerts[1]];
      const v2 = topology.vertices[faceVerts[2]];
      if (!v0 || !v1 || !v2) continue;

      const e1 = new THREE_LIB.Vector3(v1.x - v0.x, v1.y - v0.y, v1.z - v0.z);
      const e2 = new THREE_LIB.Vector3(v2.x - v0.x, v2.y - v0.y, v2.z - v0.z);
      const normal = new THREE_LIB.Vector3().crossVectors(e1, e2).normalize();

      let score = 0;
      if (name === 'top' || name === 'up') score = normal.y;
      else if (name === 'bottom' || name === 'down') score = -normal.y;
      else if (name === 'front') score = normal.z;
      else if (name === 'back') score = -normal.z;
      else if (name === 'right') score = normal.x;
      else if (name === 'left') score = -normal.x;

      if (score > bestScore) {
        bestScore = score;
        bestIdx = f;
      }
    }
    return bestIdx;
  };

  // Helper to resolve vertex index by semantic name
  const resolveVertexIndex = (spec) => {
    if (typeof spec === 'number') {
      return spec >= 0 && spec < topology.vertices.length ? spec : topology.vertices.length - 1;
    }
    if (typeof spec === 'string') {
      const s = spec.toLowerCase().trim();
      if (s === 'last' || s === 'center' || s === 'peak') return topology.vertices.length - 1;
      if (s === 'first') return 0;
      if (s === 'highest' || s === 'top') {
        let maxIdx = 0;
        let maxY = -Infinity;
        topology.vertices.forEach((v, idx) => {
          if (v.y > maxY) {
            maxY = v.y;
            maxIdx = idx;
          }
        });
        return maxIdx;
      }
    }
    return topology.vertices.length - 1;
  };

  for (let i = 0; i < operations.length; i++) {
    const op = operations[i];
    if (!op || typeof op !== 'object') continue;
    const action = op.op || op.action || op.type;

    try {
      switch (action) {
        case 'pokeFace':
        case 'addVertexToFace': {
          const faceIdx = resolveFaceIndex(op.face ?? op.faceIndex);
          const customCenter = op.center || null;
          const result = pokeFace(topology, faceIdx, customCenter);
          if (result && result.topology) {
            topology = result.topology;
            // If height is provided, immediately elevate the new center vertex (View 2 -> View 3!)
            if (typeof op.height === 'number' && op.height !== 0 && result.centerVertexIndex !== undefined) {
              const faceNormal = result.faceNormal || { x: 0, y: 1, z: 0 };
              const dx = (faceNormal.x || 0) * op.height;
              const dy = (faceNormal.y !== undefined ? faceNormal.y : 1) * op.height;
              const dz = (faceNormal.z || 0) * op.height;
              topology = moveVertices(topology, [result.centerVertexIndex], [dx, dy, dz]);
            }
          }
          break;
        }

        case 'moveVertices':
        case 'elevateVertex':
        case 'raisePeak': {
          let vertIndices = [];
          if (op.vertexIndices && Array.isArray(op.vertexIndices)) {
            vertIndices = op.vertexIndices.map((v) => resolveVertexIndex(v));
          } else if (op.vertex !== undefined || op.vertexIndex !== undefined) {
            vertIndices = [resolveVertexIndex(op.vertex ?? op.vertexIndex)];
          } else {
            vertIndices = [topology.vertices.length - 1];
          }

          let delta = [0, 0, 0];
          if (Array.isArray(op.delta)) {
            delta = op.delta;
          } else if (typeof op.height === 'number') {
            delta = [0, op.height, 0];
          } else if (typeof op.y === 'number' || typeof op.x === 'number' || typeof op.z === 'number') {
            delta = [op.x || 0, op.y || 0, op.z || 0];
          }
          topology = moveVertices(topology, vertIndices, delta);
          break;
        }

        case 'expandVertexToCircle':
        case 'vertexCircleExpander':
        case 'expandVertex': {
          const vertIdx = resolveVertexIndex(op.vertex ?? op.vertexIndex);
          const radius = typeof op.radius === 'number' ? op.radius : 0.25;
          const segments = typeof op.segments === 'number' ? op.segments : 16;
          const heightOffset = typeof op.heightOffset === 'number' ? op.heightOffset : 0;
          const expandRes = expandVertexToCircle(topology, vertIdx, { radius, segments, heightOffset });
          if (expandRes && expandRes.topology) {
            topology = expandRes.topology;
          }
          break;
        }

        case 'extrudeFace': {
          const faceIdx = resolveFaceIndex(op.face ?? op.faceIndex);
          const distance = typeof op.distance === 'number' ? op.distance : 0.2;
          const extrudeRes = extrudeFace(topology, faceIdx, distance, 0);
          if (extrudeRes && extrudeRes.topology) {
            topology = extrudeRes.topology;
          }
          break;
        }

        case 'insetFace': {
          const faceIdx = resolveFaceIndex(op.face ?? op.faceIndex);
          const insetFactor = typeof op.insetFactor === 'number' ? op.insetFactor : 0.15;
          const insetRes = insetFace(topology, faceIdx, insetFactor);
          if (insetRes && insetRes.topology) {
            topology = insetRes.topology;
          }
          break;
        }

        case 'deleteFace': {
          const faceIdx = resolveFaceIndex(op.face ?? op.faceIndex);
          topology = deleteFace(topology, faceIdx);
          break;
        }

        case 'deleteVertex': {
          const vertIdx = resolveVertexIndex(op.vertex ?? op.vertexIndex);
          topology = deleteVertex(topology, vertIdx);
          break;
        }

        default:
          console.warn(`[executeTopologyOperations] Unknown operation: "${action}"`);
          break;
      }
    } catch (opErr) {
      console.warn(`[executeTopologyOperations] Error running operation "${action}":`, opErr);
    }
  }

  return topology;
}

/**
 * Procedurally generates the 3D geometry shown in the user's diagram:
 * - View 1: Quad face / cube
 * - View 2: "Poke Face" (Center vertex added with radiating diagonals)
 * - View 3: "Raise Peak" (Center vertex elevated into tent peak)
 * - View 4 (4.a & 4.b): "Expand Vertex into Circle Face" (Frustum with circular top cap)
 */
export function createDiagramModel({
  stage = 4, // 1, 2, 3, or 4
  baseWidth = 1.0,
  baseHeight = 1.0,
  baseDepth = 1.0,
  peakHeight = 0.45,
  circleRadius = 0.28,
  circleSegments = 16,
  color = '#38bdf8',
  bevelColor = '#f59e0b',
  roughness = 0.3,
  metalness = 0.2
} = {}) {
  const operations = [];

  if (stage >= 2) {
    operations.push({
      op: 'pokeFace',
      face: 'top',
      height: stage >= 3 ? peakHeight : 0
    });
  }

  if (stage >= 4) {
    operations.push({
      op: 'expandVertexToCircle',
      vertex: 'last',
      radius: circleRadius,
      segments: circleSegments,
      heightOffset: 0.05
    });
  }

  const topology = executeTopologyOperations(
    { type: 'box', params: { width: baseWidth, height: baseHeight, depth: baseDepth } },
    operations
  );

  return {
    id: `diagram_model_view${stage}_${Date.now()}`,
    name: `Diagram Model (View ${stage})`,
    type: 'customMesh',
    customTopology: topology,
    params: {
      customTopology: topology,
      stage,
      baseWidth,
      baseHeight,
      baseDepth,
      peakHeight,
      circleRadius,
      circleSegments
    },
    color,
    bevelColor,
    roughness,
    metalness,
    posX: 0,
    posY: baseHeight / 2,
    posZ: 0
  };
}

/**
 * Procedurally creates a 3D extruded SVG shape definition for the AR Scene API.
 * Cleans SVG tags, extracts dimensions, and formats the shape params for rendering.
 */
export function createSvgShapeDefinition(svgCodeOrPath, options = {}) {
  const code = String(svgCodeOrPath || '').trim();
  const shapeId = options.id || `svg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

  return {
    id: shapeId,
    name: options.name || 'Extruded SVG Crest',
    type: 'svg',
    svgCode: code,
    params: {
      svg: code,
      svgCode: code,
      svgPath: code,
      depth: typeof options.depth === 'number' ? options.depth : 0.15,
      targetSize: typeof options.targetSize === 'number' ? options.targetSize : 1.0,
      autoScale: options.autoScale !== false,
      bevelEnabled: options.bevelEnabled !== false,
      bevelThickness: typeof options.bevelThickness === 'number' ? options.bevelThickness : 0.02,
      bevelSize: typeof options.bevelSize === 'number' ? options.bevelSize : 0.015,
      bevelSegments: typeof options.bevelSegments === 'number' ? options.bevelSegments : 3,
      curveSegments: typeof options.curveSegments === 'number' ? options.curveSegments : 24,
      invertY: options.invertY !== false,
      bevelColor: options.bevelColor || '#fbbf24',
      bevelMetalness: typeof options.bevelMetalness === 'number' ? options.bevelMetalness : 0.9,
      bevelRoughness: typeof options.bevelRoughness === 'number' ? options.bevelRoughness : 0.1
    },
    color: options.color || '#0284c7',
    bevelColor: options.bevelColor || '#fbbf24',
    bevelMetalness: typeof options.bevelMetalness === 'number' ? options.bevelMetalness : 0.9,
    bevelRoughness: typeof options.bevelRoughness === 'number' ? options.bevelRoughness : 0.1,
    roughness: typeof options.roughness === 'number' ? options.roughness : 0.25,
    metalness: typeof options.metalness === 'number' ? options.metalness : 0.2,
    posX: typeof options.posX === 'number' ? options.posX : 0,
    posY: typeof options.posY === 'number' ? options.posY : 0.35,
    posZ: typeof options.posZ === 'number' ? options.posZ : 0,
    rotX: typeof options.rotX === 'number' ? options.rotX : 0,
    rotY: typeof options.rotY === 'number' ? options.rotY : 0,
    rotZ: typeof options.rotZ === 'number' ? options.rotZ : 0,
    scale: typeof options.scale === 'number' ? options.scale : 1.0,
    visible: options.visible !== false
  };
}

// =========================================================================
// 4. VALIDATOR & NORMALIZER
// =========================================================================

/**
 * Validates the parsed payload against the AR-Test engine schema,
 * supplies defaults for missing fields, and returns statistics.
 */
export function validateArSceneInput(data) {
  const errors = [];
  const warnings = [];

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return {
      isValid: false,
      errors: ['Root payload must be a JSON object.'],
      warnings: [],
      normalizedData: null,
      stats: null
    };
  }

  // Look for nested payload inside "ar_scene", "arScene", or "ar_config"
  const root = data.ar_scene || data.arScene || data.ar_config || data.arConfig || data;

  const normalized = {
    metadata: {
      name: root.metadata?.name || root.name || 'AI Generated AR Scene',
      description: root.metadata?.description || root.description || 'Generated via Google Gemini AR-Test API',
      version: root.metadata?.version || AR_SCENE_API_VERSION,
      author: root.metadata?.author || 'Gemini Vision AI',
      createdAt: root.metadata?.createdAt || new Date().toISOString()
    },
    scene: {},
    transform: {},
    materials: {},
    shapes: [],
    scatterLayers: [],
    text3d: [],
    lighting: {},
    particles: null,
    portal: null,
    website: null,
    tracking: {},
    models: []
  };

  // 1. Scene Environment & Fog
  if (root.scene) {
    normalized.scene = {
      ambientColor: root.scene.ambientColor || root.ambientColor || '#ffffff',
      ambientIntensity: typeof root.scene.ambientIntensity === 'number' ? root.scene.ambientIntensity : 1.4,
      fogColor: root.scene.fogColor || root.fogColor || '#000000',
      fogDensity: typeof root.scene.fogDensity === 'number' ? root.scene.fogDensity : 0.0,
      cameraAutoRotate: Boolean(root.scene.cameraAutoRotate ?? root.cameraAutoRotate),
      envPreset: root.scene.envPreset || root.envPreset || 'none',
      envIntensity: typeof root.scene.envIntensity === 'number' ? root.scene.envIntensity : (typeof root.scene.hdrIntensity === 'number' ? root.scene.hdrIntensity : 1.0),
      exposure: typeof root.scene.exposure === 'number' ? root.scene.exposure : 1.1
    };
  }

  // 2. Root 3D Model Transform
  const t = root.transform || root.modelTransform || root;
  normalized.transform = {
    scale: typeof t.scale === 'number' ? t.scale : (typeof root.modelScale === 'number' ? root.modelScale : 0.4),
    posX: typeof t.posX === 'number' ? t.posX : (typeof root.modelPosX === 'number' ? root.modelPosX : 0),
    posY: typeof t.posY === 'number' ? t.posY : (typeof root.modelPosY === 'number' ? root.modelPosY : 0),
    posZ: typeof t.posZ === 'number' ? t.posZ : (typeof root.modelPosZ === 'number' ? root.modelPosZ : 0),
    rotX: typeof t.rotX === 'number' ? t.rotX : (typeof root.modelRotX === 'number' ? root.modelRotX : 90),
    rotY: typeof t.rotY === 'number' ? t.rotY : (typeof root.modelRotY === 'number' ? root.modelRotY : 0),
    rotZ: typeof t.rotZ === 'number' ? t.rotZ : (typeof root.modelRotZ === 'number' ? root.modelRotZ : 0)
  };

  // 3. Shapes & Procedural Geometries
  const incomingShapes = root.shapes || root.geometries || root.additionalGeometries || [];
  if (Array.isArray(incomingShapes)) {
    incomingShapes.forEach((s, idx) => {
      if (!s || typeof s !== 'object') return;
      const type = s.type || 'box';
      if (!VALID_PRIMITIVE_TYPES.includes(type)) {
        warnings.push(`Shape #${idx + 1} (${s.name || 'unnamed'}) specifies unrecognized type '${type}'. Defaulting to 'box'.`);
      }

      const shapeId = s.id || `geom_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`;

      const rawSvg = s.svgCode || s.params?.svgCode || s.svg || s.params?.svg || s.svgPath || s.params?.svgPath;

      // Merge root-level shape attributes into params if placed directly on the shape
      const shapeParams = {
        ...(s.params && typeof s.params === 'object' ? s.params : {}),
        preserveOrigin: Boolean(s.preserveOrigin ?? s.params?.preserveOrigin),
        invertY: s.invertY !== undefined ? s.invertY : s.params?.invertY,
        svg: rawSvg,
        svgCode: rawSvg,
        svgPath: rawSvg,
        targetSize: typeof (s.targetSize ?? s.params?.targetSize) === 'number' ? (s.targetSize ?? s.params?.targetSize) : 1.0,
        autoScale: (s.autoScale ?? s.params?.autoScale) !== false,
        holes: s.holes || s.params?.holes || [],
        ...(s.points ? { points: s.points } : {}),
        ...(s.rawPoints ? { points: s.rawPoints } : {}),
        ...(s.frontPoints ? { frontPoints: s.frontPoints } : {}),
        ...(s.topSidePoints ? { topSidePoints: s.topSidePoints } : {}),
        ...(s.depth !== undefined ? { depth: s.depth } : {}),
        ...(s.radius !== undefined ? { radius: s.radius } : {}),
        ...(s.radiusTop !== undefined ? { radiusTop: s.radiusTop } : {}),
        ...(s.radiusBottom !== undefined ? { radiusBottom: s.radiusBottom } : {}),
        ...(s.width !== undefined ? { width: s.width } : {}),
        ...(s.height !== undefined ? { height: s.height } : {}),
        ...(s.taper !== undefined ? { taper: s.taper } : {}),
        ...(s.twist !== undefined ? { twist: s.twist } : {}),
        ...(s.bevelEnabled !== undefined ? { bevelEnabled: s.bevelEnabled } : {}),
        ...(s.bevelThickness !== undefined ? { bevelThickness: s.bevelThickness } : {}),
        ...(s.bevelSize !== undefined ? { bevelSize: s.bevelSize } : {}),
        ...(s.bevelOffset !== undefined ? { bevelOffset: s.bevelOffset } : {}),
        ...(s.bevelSegments !== undefined ? { bevelSegments: s.bevelSegments } : {}),
        ...(s.roundBevelEnabled !== undefined || s.params?.roundBevelEnabled !== undefined
          ? { roundBevelEnabled: Boolean(s.roundBevelEnabled ?? s.params?.roundBevelEnabled) }
          : {}),
        ...(s.roundBevelRadius !== undefined || s.params?.roundBevelRadius !== undefined
          ? { roundBevelRadius: Number(s.roundBevelRadius ?? s.params?.roundBevelRadius) }
          : {}),
        ...(s.roundBevelSegments !== undefined || s.params?.roundBevelSegments !== undefined
          ? { roundBevelSegments: Number(s.roundBevelSegments ?? s.params?.roundBevelSegments) }
          : {}),
        ...(s.roundBevelThickness !== undefined || s.params?.roundBevelThickness !== undefined
          ? { roundBevelThickness: Number(s.roundBevelThickness ?? s.params?.roundBevelThickness) }
          : {}),
        ...(s.roundBevelAngleThreshold !== undefined || s.params?.roundBevelAngleThreshold !== undefined
          ? { roundBevelAngleThreshold: Number(s.roundBevelAngleThreshold ?? s.params?.roundBevelAngleThreshold) }
          : {}),
        ...(s.shapeInflateEnabled !== undefined || s.params?.shapeInflateEnabled !== undefined
          ? { shapeInflateEnabled: Boolean(s.shapeInflateEnabled ?? s.params?.shapeInflateEnabled) }
          : {}),
        ...(s.inflateEnabled !== undefined || s.params?.inflateEnabled !== undefined
          ? { inflateEnabled: Boolean(s.inflateEnabled ?? s.params?.inflateEnabled) }
          : {}),
        ...(s.inflateAmount !== undefined || s.params?.inflateAmount !== undefined
          ? { inflateAmount: Number(s.inflateAmount ?? s.params?.inflateAmount) }
          : {}),
        ...(s.inflateProfile !== undefined || s.params?.inflateProfile !== undefined
          ? { inflateProfile: s.inflateProfile || s.params?.inflateProfile }
          : {}),
        ...(s.inflateSmoothPasses !== undefined || s.params?.inflateSmoothPasses !== undefined
          ? { inflateSmoothPasses: Number(s.inflateSmoothPasses ?? s.params?.inflateSmoothPasses) }
          : {}),
        ...(s.inflateResolution !== undefined || s.params?.inflateResolution !== undefined
          ? { inflateResolution: Number(s.inflateResolution ?? s.params?.inflateResolution) }
          : {}),
        ...(s.inflateEdgePuff !== undefined || s.params?.inflateEdgePuff !== undefined
          ? { inflateEdgePuff: Number(s.inflateEdgePuff ?? s.params?.inflateEdgePuff) }
          : {}),
        ...(s.inflateSymmetric !== undefined || s.params?.inflateSymmetric !== undefined
          ? { inflateSymmetric: Boolean(s.inflateSymmetric ?? s.params?.inflateSymmetric) }
          : {}),
        ...(s.inflateRimDepth !== undefined || s.params?.inflateRimDepth !== undefined
          ? { inflateRimDepth: Number(s.inflateRimDepth ?? s.params?.inflateRimDepth) }
          : {}),
        ...(s.scaleFactor !== undefined ? { scaleFactor: s.scaleFactor } : {}),
        curveSegments: typeof (s.curveSegments ?? s.params?.curveSegments) === 'number' ? (s.curveSegments ?? s.params?.curveSegments) : 24,

        // Volumetric Inflation
        depthFront: s.depthFront !== undefined ? Number(s.depthFront) : (s.params?.depthFront !== undefined ? Number(s.params.depthFront) : undefined),
        depthBack: s.depthBack !== undefined ? Number(s.depthBack) : (s.params?.depthBack !== undefined ? Number(s.params.depthBack) : undefined),
        curvatureProfile: s.curvatureProfile || s.params?.curvatureProfile || s.profile || s.params?.profile || 'elliptic',
        symmetric: (s.symmetric ?? s.params?.symmetric) !== false,
        smoothPasses: typeof (s.smoothPasses ?? s.params?.smoothPasses) === 'number' ? (s.smoothPasses ?? s.params?.smoothPasses) : 2,
        resolution: typeof (s.resolution ?? s.params?.resolution) === 'number' ? (s.resolution ?? s.params?.resolution) : 24,
        rimDepth: typeof (s.rimDepth ?? s.params?.rimDepth) === 'number' ? (s.rimDepth ?? s.params?.rimDepth) : 0,
        connectEdges: (s.connectEdges ?? s.params?.connectEdges) !== false,

        // Revolve (Lathe)
        revolveAngle: typeof (s.revolveAngle ?? s.params?.revolveAngle) === 'number' ? (s.revolveAngle ?? s.params?.revolveAngle) : 360,
        revolveAxis: s.revolveAxis || s.params?.revolveAxis || 'Y',
        axisOffset: typeof (s.axisOffset ?? s.params?.axisOffset) === 'number' ? (s.axisOffset ?? s.params?.axisOffset) : 0,
        revolveSegments: typeof (s.revolveSegments ?? s.params?.revolveSegments) === 'number' ? (s.revolveSegments ?? s.params?.revolveSegments) : 32,
        capEnds: (s.capEnds ?? s.params?.capEnds) !== false,

        // Sweep (Loft along Rail)
        spineType: s.spineType || s.params?.spineType || 'arc',
        spineLength: typeof (s.spineLength ?? s.params?.spineLength) === 'number' ? (s.spineLength ?? s.params?.spineLength) : 1.2,
        spineCurvature: typeof (s.spineCurvature ?? s.params?.spineCurvature) === 'number' ? (s.spineCurvature ?? s.params?.spineCurvature) : 0.5,
        spineTwist: typeof (s.spineTwist ?? s.params?.spineTwist) === 'number' ? (s.spineTwist ?? s.params?.spineTwist) : 0,
        scaleStart: typeof (s.scaleStart ?? s.params?.scaleStart) === 'number' ? (s.scaleStart ?? s.params?.scaleStart) : 1.0,
        scaleEnd: typeof (s.scaleEnd ?? s.params?.scaleEnd) === 'number' ? (s.scaleEnd ?? s.params?.scaleEnd) : 0.5,
        scaleProfile: s.scaleProfile || s.params?.scaleProfile || 'linear',
        spineSteps: typeof (s.spineSteps ?? s.params?.spineSteps) === 'number' ? (s.spineSteps ?? s.params?.spineSteps) : 36,

        // Carve (Visual Hull)
        carveView: s.carveView || s.params?.carveView || 'top',
        carveResolution: typeof (s.carveResolution ?? s.params?.carveResolution) === 'number' ? (s.carveResolution ?? s.params?.carveResolution) : 32,
        carveSmooth: typeof (s.carveSmooth ?? s.params?.carveSmooth) === 'number' ? (s.carveSmooth ?? s.params?.carveSmooth) : 2,
        frontSvgPath: s.frontSvgPath || s.params?.frontSvgPath || s.frontSvg || s.params?.frontSvg,
        topSvgPath: s.topSvgPath || s.params?.topSvgPath || s.topSvg || s.params?.topSvg || s.topSideSvgPath || s.params?.topSideSvgPath,

        // Extrude & Deformation
        shellEnabled: Boolean(s.shellEnabled ?? s.params?.shellEnabled),
        shellThickness: typeof (s.shellThickness ?? s.params?.shellThickness) === 'number' ? (s.shellThickness ?? s.params?.shellThickness) : 0.04,
        domeWarpEnabled: Boolean(s.domeWarpEnabled ?? s.params?.domeWarpEnabled),
        domeCurvature: typeof (s.domeCurvature ?? s.params?.domeCurvature ?? s.domeWarpDepth ?? s.params?.domeWarpDepth) === 'number' ? (s.domeCurvature ?? s.params?.domeCurvature ?? s.domeWarpDepth ?? s.params?.domeWarpDepth) : 0.2,
        domeFalloff: s.domeFalloff || s.params?.domeFalloff || 'smoothstep',

        // Dual-Material Cap/Bevel Shading (Enamel Badges & Dual-Tone Logos)
        bevelColor: s.bevelColor || s.params?.bevelColor,
        bevelMetalness: typeof (s.bevelMetalness ?? s.params?.bevelMetalness) === 'number' ? (s.bevelMetalness ?? s.params?.bevelMetalness) : undefined,
        bevelRoughness: typeof (s.bevelRoughness ?? s.params?.bevelRoughness) === 'number' ? (s.bevelRoughness ?? s.params?.bevelRoughness) : undefined,

        // Procedural Patterns
        pattern: s.pattern || s.params?.pattern || 'none',
        patternScale: typeof (s.patternScale ?? s.params?.patternScale) === 'number' ? (s.patternScale ?? s.params?.patternScale) : 8.0,
        patternColor: s.patternColor || s.params?.patternColor || '#0f172a',
        patternSecondaryColor: s.patternSecondaryColor || s.params?.patternSecondaryColor || '#b91c1c',
        patternOpacity: typeof (s.patternOpacity ?? s.params?.patternOpacity) === 'number' ? (s.patternOpacity ?? s.params?.patternOpacity) : 0.65
      };

      // Check for custom topology and procedural topology operations (View 1, 2, 3, 4)
      const incomingOps = s.topologyOperations || s.params?.topologyOperations || s.modifiers || s.params?.modifiers;
      let bakedTopology = s.customTopology || s.params?.customTopology || null;

      if (Array.isArray(incomingOps) && incomingOps.length > 0) {
        try {
          bakedTopology = executeTopologyOperations(
            bakedTopology || { type, params: shapeParams },
            incomingOps
          );
        } catch (opErr) {
          warnings.push(`Shape #${idx + 1} (${s.name || 'unnamed'}): Topology operations failed to execute: ${opErr.message}`);
        }
      }

      if (bakedTopology && Array.isArray(bakedTopology.vertices)) {
        shapeParams.customTopology = bakedTopology;
      }

      // Sanitize vector contour points if points are used
      if (['vectorExtrude', 'vectorInflate', 'vectorRevolve', 'vectorSweep', 'extrude'].includes(type) && !shapeParams.svgPath) {
        if (shapeParams.points) {
          shapeParams.points = normalizeVectorPointsList(shapeParams.points);
        }
        if (!shapeParams.points || shapeParams.points.length < (type === 'vectorRevolve' ? 2 : 3)) {
          shapeParams.points = [
            { x: 0, y: 110 },
            { x: 75, y: 40 },
            { x: 70, y: -70 },
            { x: 0, y: -110 },
            { x: -70, y: -70 },
            { x: -75, y: 40 }
          ];
        }
      }

      if (type === 'vectorCarve') {
        if (shapeParams.frontPoints) {
          shapeParams.frontPoints = normalizeVectorPointsList(shapeParams.frontPoints);
        }
        if (shapeParams.topSidePoints) {
          shapeParams.topSidePoints = normalizeVectorPointsList(shapeParams.topSidePoints);
        }
      }

      normalized.shapes.push({
        id: shapeId,
        name: s.name || `${type.charAt(0).toUpperCase() + type.slice(1)} ${idx + 1}`,
        type: VALID_PRIMITIVE_TYPES.includes(type) ? type : (bakedTopology ? 'customMesh' : 'box'),
        preserveOrigin: shapeParams.preserveOrigin,
        params: shapeParams,
        customTopology: bakedTopology || shapeParams.customTopology,
        topologyOperations: Array.isArray(incomingOps) ? incomingOps : undefined,
        svg: shapeParams.svg,
        svgCode: shapeParams.svgCode,
        svgPath: shapeParams.svgPath,
        color: s.color || '#38bdf8',
        roughness: typeof s.roughness === 'number' ? s.roughness : 0.35,
        metalness: typeof s.metalness === 'number' ? s.metalness : 0.15,
        emissive: s.emissive || '#000000',
        emissiveIntensity: typeof s.emissiveIntensity === 'number' ? s.emissiveIntensity : 0,
        bevelColor: shapeParams.bevelColor,
        bevelMetalness: shapeParams.bevelMetalness,
        bevelRoughness: shapeParams.bevelRoughness,
        pattern: shapeParams.pattern,
        patternScale: shapeParams.patternScale,
        patternColor: shapeParams.patternColor,
        patternSecondaryColor: shapeParams.patternSecondaryColor,
        patternOpacity: shapeParams.patternOpacity,
        wireframe: Boolean(s.wireframe),
        flatShading: Boolean(s.flatShading),
        posX: typeof s.posX === 'number' ? s.posX : (typeof s.x === 'number' ? s.x : 0),
        posY: typeof s.posY === 'number' ? s.posY : (typeof s.y === 'number' ? s.y : (shapeParams.preserveOrigin ? 0 : 0.35)),
        posZ: typeof s.posZ === 'number' ? s.posZ : (typeof s.z === 'number' ? s.z : 0),
        rotX: typeof s.rotX === 'number' ? s.rotX : 0,
        rotY: typeof s.rotY === 'number' ? s.rotY : 0,
        rotZ: typeof s.rotZ === 'number' ? s.rotZ : 0,
        scale: typeof s.scale === 'number' ? s.scale : 1,
        scaleX: typeof s.scaleX === 'number' ? s.scaleX : (typeof s.scale === 'number' ? s.scale : 1),
        scaleY: typeof s.scaleY === 'number' ? s.scaleY : (typeof s.scale === 'number' ? s.scale : 1),
        scaleZ: typeof s.scaleZ === 'number' ? s.scaleZ : (typeof s.scale === 'number' ? s.scale : 1),
        visible: s.visible !== false
      });
    });
  }

  // 4. Scatter Layers (Multi-Layer Foliage & Organic Surface Instances)
  const incomingScatter = root.scatterLayers || root.scatter || root.surfaceScatter || [];
  const scatterArray = Array.isArray(incomingScatter)
    ? incomingScatter
    : (typeof incomingScatter === 'object' && incomingScatter.enabled ? [incomingScatter] : []);

  scatterArray.forEach((sl, idx) => {
    if (!sl || typeof sl !== 'object') return;
    const proto = sl.prototype || 'leaf';
    if (!VALID_SCATTER_PROTOTYPES.includes(proto)) {
      warnings.push(`Scatter layer #${idx + 1} specifies unrecognized prototype '${proto}'. Defaulting to 'leaf'.`);
    }

    const layerId = sl.id || `layer_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`;
    normalized.scatterLayers.push({
      id: layerId,
      name: sl.name || `Scatter Layer ${idx + 1} (${proto})`,
      enabled: sl.enabled !== false,
      visible: sl.visible !== false,
      target: sl.target || '#ar-model',
      prototype: VALID_SCATTER_PROTOTYPES.includes(proto) ? proto : 'leaf',
      distribution: VALID_SCATTER_DISTRIBUTIONS.includes(sl.distribution) ? sl.distribution : 'random',
      count: Math.min(Math.max(typeof sl.count === 'number' ? Math.round(sl.count) : 200, 10), 3000),
      minScale: typeof sl.minScale === 'number' ? sl.minScale : 0.8,
      maxScale: typeof sl.maxScale === 'number' ? sl.maxScale : 1.2,
      randomRotation: typeof sl.randomRotation === 'number' ? sl.randomRotation : 45,
      normalAlign: sl.normalAlign !== false,
      normalOffset: typeof sl.normalOffset === 'number' ? sl.normalOffset : 0.005,
      color: sl.color || '#4ade80',
      colorVariation: typeof sl.colorVariation === 'number' ? sl.colorVariation : 0.2,
      roughness: typeof sl.roughness === 'number' ? sl.roughness : 0.7,
      metalness: typeof sl.metalness === 'number' ? sl.metalness : 0.1,
      seed: typeof sl.seed === 'number' ? Math.round(sl.seed) : (idx + 1) * 77,
      preset: sl.preset || 'custom',
      posX: typeof sl.posX === 'number' ? sl.posX : 0,
      posY: typeof sl.posY === 'number' ? sl.posY : 0,
      posZ: typeof sl.posZ === 'number' ? sl.posZ : 0,
      rotX: typeof sl.rotX === 'number' ? sl.rotX : 0,
      rotY: typeof sl.rotY === 'number' ? sl.rotY : 0,
      rotZ: typeof sl.rotZ === 'number' ? sl.rotZ : 0,
      scale: typeof sl.scale === 'number' ? sl.scale : 1,
      scaleX: typeof sl.scaleX === 'number' ? sl.scaleX : (typeof sl.scale === 'number' ? sl.scale : 1),
      scaleY: typeof sl.scaleY === 'number' ? sl.scaleY : (typeof sl.scale === 'number' ? sl.scale : 1),
      scaleZ: typeof sl.scaleZ === 'number' ? sl.scaleZ : (typeof sl.scale === 'number' ? sl.scale : 1)
    });
  });

  // 5. 3D Extruded Typography Text
  const incomingTexts = root.text3d || root.custom3DTexts || root.texts || [];
  if (Array.isArray(incomingTexts)) {
    incomingTexts.forEach((txt, idx) => {
      if (!txt || typeof txt !== 'object') return;
      const textId = txt.id || `text_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`;
      const rawFont = String(txt.fontFamily || '').trim();
      const isGoogleFontSpec =
        rawFont.startsWith('gf:') ||
        rawFont.startsWith('google:') ||
        rawFont.startsWith('gfont:') ||
        Boolean(txt.googleFontFamily) ||
        (rawFont.length > 0 && !rawFont.includes('_'));
      const resolvedFontFamily = VALID_FONT_FAMILIES.includes(rawFont)
        ? rawFont
        : (isGoogleFontSpec ? (rawFont || `gf:${txt.googleFontFamily}:700`) : 'helvetiker_bold');
      normalized.text3d.push({
        id: textId,
        name: txt.name || txt.text || `3D Text ${idx + 1}`,
        text: String(txt.text || 'STAR weAR'),
        fontFamily: resolvedFontFamily,
        ...(txt.fontUrl ? { fontUrl: txt.fontUrl } : {}),
        ...(txt.googleFontFamily ? { googleFontFamily: txt.googleFontFamily } : {}),
        ...(txt.googleFontVariant ? { googleFontVariant: txt.googleFontVariant } : {}),
        size: typeof txt.size === 'number' ? txt.size : 0.35,
        depth: typeof txt.depth === 'number' ? txt.depth : 0.08,
        curveSegments: typeof txt.curveSegments === 'number' ? txt.curveSegments : 12,
        bevelEnabled: txt.bevelEnabled !== false,
        bevelThickness: typeof txt.bevelThickness === 'number' ? txt.bevelThickness : 0.015,
        bevelSize: typeof txt.bevelSize === 'number' ? txt.bevelSize : 0.01,
        // Curved / Arched Typography
        curveRadius: typeof txt.curveRadius === 'number' ? txt.curveRadius : undefined,
        startAngle: typeof txt.startAngle === 'number' ? txt.startAngle : undefined,
        endAngle: typeof txt.endAngle === 'number' ? txt.endAngle : undefined,
        letterSpacing: typeof txt.letterSpacing === 'number' ? txt.letterSpacing : undefined,
        align: txt.align || 'center',
        color: txt.color || '#38bdf8',
        emissive: txt.emissive || '#0284c7',
        emissiveIntensity: typeof txt.emissiveIntensity === 'number' ? txt.emissiveIntensity : 0.4,
        metalness: typeof txt.metalness === 'number' ? txt.metalness : 0.75,
        roughness: typeof txt.roughness === 'number' ? txt.roughness : 0.25,
        wireframe: Boolean(txt.wireframe),
        posX: typeof txt.posX === 'number' ? txt.posX : 0,
        posY: typeof txt.posY === 'number' ? txt.posY : 0.6,
        posZ: typeof txt.posZ === 'number' ? txt.posZ : 0.05,
        rotX: typeof txt.rotX === 'number' ? txt.rotX : 0,
        rotY: typeof txt.rotY === 'number' ? txt.rotY : 0,
        rotZ: typeof txt.rotZ === 'number' ? txt.rotZ : 0,
        scale: typeof txt.scale === 'number' ? txt.scale : 1,
        scaleX: typeof txt.scaleX === 'number' ? txt.scaleX : 1,
        scaleY: typeof txt.scaleY === 'number' ? txt.scaleY : 1,
        scaleZ: typeof txt.scaleZ === 'number' ? txt.scaleZ : 1,
        rotationSpeed: typeof txt.rotationSpeed === 'number' ? txt.rotationSpeed : 0,
        bobbingSpeed: typeof txt.bobbingSpeed === 'number' ? txt.bobbingSpeed : 0,
        bobbingHeight: typeof txt.bobbingHeight === 'number' ? txt.bobbingHeight : 0,
        visible: txt.visible !== false
      });
    });
  }

  // 6. Lighting (Custom Lights & Studio Presets)
  const incomingLighting = root.lighting || root.customLights || {};
  const customLightsList = Array.isArray(incomingLighting)
    ? incomingLighting
    : (Array.isArray(incomingLighting.customLights) ? incomingLighting.customLights : []);

  normalized.lighting = {
    ambientColor: incomingLighting.ambientColor || root.ambientColor || '#ffffff',
    ambientIntensity: typeof incomingLighting.ambientIntensity === 'number' ? incomingLighting.ambientIntensity : 1.4,
    dir1Color: incomingLighting.dir1Color || root.dir1Color || '#ffffff',
    dir1Intensity: typeof incomingLighting.dir1Intensity === 'number' ? incomingLighting.dir1Intensity : 2.2,
    dir1Position: incomingLighting.dir1Position || root.dir1Position || '2 4 3',
    dir2Color: incomingLighting.dir2Color || root.dir2Color || '#ffffff',
    dir2Intensity: typeof incomingLighting.dir2Intensity === 'number' ? incomingLighting.dir2Intensity : 1.2,
    dir2Position: incomingLighting.dir2Position || root.dir2Position || '-2 -1 -2',
    rimColor: incomingLighting.rimColor || root.rimColor || '#818cf8',
    rimIntensity: typeof incomingLighting.rimIntensity === 'number' ? incomingLighting.rimIntensity : 1.0,
    rimPosition: incomingLighting.rimPosition || root.rimPosition || '0 3 -3',
    customLights: []
  };

  customLightsList.forEach((cl, idx) => {
    if (!cl || typeof cl !== 'object') return;
    const lType = cl.type || 'point';
    const lightId = cl.id || `light_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`;
    normalized.lighting.customLights.push({
      id: lightId,
      name: cl.name || `${lType.charAt(0).toUpperCase() + lType.slice(1)} Light ${idx + 1}`,
      type: VALID_LIGHT_TYPES.includes(lType) ? lType : 'point',
      color: cl.color || '#ffffff',
      groundColor: cl.groundColor || '#1e293b',
      intensity: typeof cl.intensity === 'number' ? cl.intensity : 2.5,
      distance: typeof cl.distance === 'number' ? cl.distance : 25,
      decay: typeof cl.decay === 'number' ? cl.decay : 2,
      angle: typeof cl.angle === 'number' ? cl.angle : 45,
      penumbra: typeof cl.penumbra === 'number' ? cl.penumbra : 0.35,
      posX: typeof cl.posX === 'number' ? cl.posX : 1.5,
      posY: typeof cl.posY === 'number' ? cl.posY : 2.2,
      posZ: typeof cl.posZ === 'number' ? cl.posZ : 1.8,
      targetX: typeof cl.targetX === 'number' ? cl.targetX : 0,
      targetY: typeof cl.targetY === 'number' ? cl.targetY : 0,
      targetZ: typeof cl.targetZ === 'number' ? cl.targetZ : 0,
      visible: cl.visible !== false,
      castShadow: Boolean(cl.castShadow),
      showHelper: cl.showHelper !== false
    });
  });

  // 7. Particle System
  const p = root.particles || root.particleConfig || root.particleSystem;
  if (p && typeof p === 'object' && p.enabled !== false) {
    const preset = p.preset || 'cosmic-stardust';
    normalized.particles = {
      enabled: true,
      preset: VALID_PARTICLE_PRESETS.includes(preset) ? preset : 'cosmic-stardust',
      count: Math.min(Math.max(typeof p.count === 'number' ? Math.round(p.count) : 300, 20), 2000),
      size: typeof p.size === 'number' ? p.size : 0.04,
      color: p.color || '#38bdf8',
      colorSecondary: p.colorSecondary || '#c084fc',
      opacity: typeof p.opacity === 'number' ? p.opacity : 0.85,
      blending: p.blending || 'additive',
      speed: typeof p.speed === 'number' ? p.speed : 1.0,
      spreadX: typeof p.spreadX === 'number' ? p.spreadX : 3.0,
      spreadY: typeof p.spreadY === 'number' ? p.spreadY : 3.0,
      spreadZ: typeof p.spreadZ === 'number' ? p.spreadZ : 3.0,
      direction: p.direction || 'float',
      shape: p.shape || 'sparkle',
      posX: typeof p.posX === 'number' ? p.posX : 0,
      posY: typeof p.posY === 'number' ? p.posY : 0,
      posZ: typeof p.posZ === 'number' ? p.posZ : 0,
      rotationSpeed: typeof p.rotationSpeed === 'number' ? p.rotationSpeed : 0.2,
      twinkle: p.twinkle !== false
    };
  }

  // 8. AR Portal Gateway
  const portal = root.portal || root.portalConfig;
  if (portal && typeof portal === 'object' && portal.enabled !== false) {
    normalized.portal = {
      enabled: true,
      preset: portal.preset || 'cosmic-nebula',
      shape: portal.shape || 'arch',
      width: typeof portal.width === 'number' ? portal.width : 1.1,
      height: typeof portal.height === 'number' ? portal.height : 1.8,
      depth: typeof portal.depth === 'number' ? portal.depth : 3.5,
      frameStyle: portal.frameStyle || 'solid',
      frameColor: portal.frameColor || '#38bdf8',
      frameWidth: typeof portal.frameWidth === 'number' ? portal.frameWidth : 0.08,
      frameDepth: typeof portal.frameDepth === 'number' ? portal.frameDepth : 0.08,
      frameMetalness: typeof portal.frameMetalness === 'number' ? portal.frameMetalness : 0.85,
      frameRoughness: typeof portal.frameRoughness === 'number' ? portal.frameRoughness : 0.22,
      frameEmissive: portal.frameEmissive || '#0284c7',
      frameEmissiveIntensity: typeof portal.frameEmissiveIntensity === 'number' ? portal.frameEmissiveIntensity : 1.5,
      framePulseSpeed: typeof portal.framePulseSpeed === 'number' ? portal.framePulseSpeed : 0,
      frameGlow: portal.frameGlow !== false,
      glassTint: portal.glassTint || '#38bdf8',
      glassOpacity: typeof portal.glassOpacity === 'number' ? portal.glassOpacity : 0.05,
      vortexEnabled: Boolean(portal.vortexEnabled),
      vortexColor: portal.vortexColor || portal.frameEmissive || '#38bdf8',
      vortexSpeed: typeof portal.vortexSpeed === 'number' ? portal.vortexSpeed : 1.0,
      vortexIntensity: typeof portal.vortexIntensity === 'number' ? portal.vortexIntensity : 0.45,
      interiorType: portal.interiorType || 'nebula',
      interiorModelType: portal.interiorModelType || 'artifact',
      artifactType: portal.artifactType || 'crystal',
      videoUrl: portal.videoUrl || '',
      particles: portal.particles || 'stars',
      particleCount: typeof portal.particleCount === 'number' ? portal.particleCount : 180,
      particleColor: portal.particleColor || '#38bdf8',
      particleSpeed: typeof portal.particleSpeed === 'number' ? portal.particleSpeed : 1.0,
      floatingText: portal.floatingText !== undefined ? portal.floatingText : 'STAR weAR',
      textColor: portal.textColor || '#38bdf8',
      posX: typeof portal.posX === 'number' ? portal.posX : 0,
      posY: typeof portal.posY === 'number' ? portal.posY : 0,
      posZ: typeof portal.posZ === 'number' ? portal.posZ : 0,
      rotX: typeof portal.rotX === 'number' ? portal.rotX : 0,
      rotY: typeof portal.rotY === 'number' ? portal.rotY : 0,
      rotZ: typeof portal.rotZ === 'number' ? portal.rotZ : 0,
      scale: typeof portal.scale === 'number' ? portal.scale : 1.0,
      hideOutsideModel: Boolean(portal.hideOutsideModel)
    };
  }

  // 9. Live 3D Website Viewport
  const web = root.website || root.websiteLayer;
  if (web && typeof web === 'object' && web.enabled !== false && web.url) {
    normalized.website = {
      enabled: true,
      url: String(web.url),
      width: typeof web.width === 'number' ? web.width : 1.2,
      height: typeof web.height === 'number' ? web.height : 0.675,
      aspectRatio: web.aspectRatio || '16:9',
      resolution: web.resolution || '1280x720',
      interactive: web.interactive !== false,
      opacity: typeof web.opacity === 'number' ? web.opacity : 1.0,
      frameStyle: web.frameStyle || 'cyber_bezel',
      frameColor: web.frameColor || '#6366f1',
      frameGlow: web.frameGlow !== false,
      curved: Boolean(web.curved),
      curveRadius: typeof web.curveRadius === 'number' ? web.curveRadius : 3.0,
      billboard: Boolean(web.billboard),
      posX: typeof web.posX === 'number' ? web.posX : 0,
      posY: typeof web.posY === 'number' ? web.posY : 0.8,
      posZ: typeof web.posZ === 'number' ? web.posZ : 0.05,
      rotX: typeof web.rotX === 'number' ? web.rotX : 0,
      rotY: typeof web.rotY === 'number' ? web.rotY : 0,
      rotZ: typeof web.rotZ === 'number' ? web.rotZ : 0,
      scale: typeof web.scale === 'number' ? web.scale : 1.0,
      showAddressBar: web.showAddressBar !== false
    };
  }

  // 10. External 3D Models
  const incomingModels = root.models || root.customModels || [];
  if (Array.isArray(incomingModels)) {
    incomingModels.forEach((m, idx) => {
      if (!m || typeof m !== 'object' || !m.url) return;
      normalized.models.push({
        id: m.id || `model_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`,
        name: m.name || `Model ${idx + 1}`,
        url: m.url,
        posX: typeof m.posX === 'number' ? m.posX : 0,
        posY: typeof m.posY === 'number' ? m.posY : 0,
        posZ: typeof m.posZ === 'number' ? m.posZ : 0,
        rotX: typeof m.rotX === 'number' ? m.rotX : 0,
        rotY: typeof m.rotY === 'number' ? m.rotY : 0,
        rotZ: typeof m.rotZ === 'number' ? m.rotZ : 0,
        scale: typeof m.scale === 'number' ? m.scale : 1.0,
        scaleX: typeof m.scaleX === 'number' ? m.scaleX : 1.0,
        scaleY: typeof m.scaleY === 'number' ? m.scaleY : 1.0,
        scaleZ: typeof m.scaleZ === 'number' ? m.scaleZ : 1.0,
        visible: m.visible !== false
      });
    });
  }

  // 11. Target Tracking Marker
  const marker = root.tracking || root.markerConfig;
  if (marker && typeof marker === 'object') {
    normalized.tracking = {
      visible: marker.visible !== false,
      opacity: typeof marker.opacity === 'number' ? marker.opacity : 0.85,
      width: typeof marker.width === 'number' ? marker.width : 1.0,
      aspectRatio: typeof marker.aspectRatio === 'number' ? marker.aspectRatio : 1.0
    };
  }

  // 12. Studio 44 Audio Engine (v1.4.0 — starwear-ar-audio/v2)
  normalized.audio = null;
  if (root.audio && typeof root.audio === 'object') {
    const audioRes = normalizeAudioConfig(root.audio);
    if (audioRes.warnings.length > 0) warnings.push(...audioRes.warnings);
    if (audioRes.errors.length > 0) errors.push(...audioRes.errors);
    if (audioRes.isValid && audioRes.config) {
      normalized.audio = {
        mode: audioRes.mode,
        config: audioRes.config,
        stats: audioRes.stats
      };
    }
  }

  // 13. Declarative Animation Timeline (v1.4.0 — AnimationManager clips & keyframes)
  normalized.animations = null;
  if (root.animations && typeof root.animations === 'object') {
    const animRes = normalizeAnimationsConfig(root.animations);
    if (animRes.warnings.length > 0) warnings.push(...animRes.warnings);
    if (animRes.errors.length > 0) errors.push(...animRes.errors);
    if (animRes.isValid && animRes.config) {
      normalized.animations = {
        mode: animRes.mode,
        config: animRes.config,
        stats: animRes.stats
      };
    }
  }

  const stats = {
    shapesCount: normalized.shapes.length,
    scatterLayersCount: normalized.scatterLayers.length,
    totalScatterInstances: normalized.scatterLayers.reduce((acc, l) => acc + (l.count || 0), 0),
    textsCount: normalized.text3d.length,
    customLightsCount: normalized.lighting.customLights.length,
    hasParticles: Boolean(normalized.particles),
    hasPortal: Boolean(normalized.portal),
    hasWebsite: Boolean(normalized.website),
    modelsCount: normalized.models.length,
    hasAudio: Boolean(normalized.audio),
    audioTracksCount: normalized.audio?.stats?.tracksCount || 0,
    audioBpm: normalized.audio?.config?.bpm || null,
    hasAnimations: Boolean(normalized.animations),
    animationClipsCount: normalized.animations?.stats?.clipsCount || 0
  };

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    normalizedData: normalized,
    stats
  };
}

// =========================================================================
// 3B. STUDIO 44 AUDIO ENGINE & ANIMATION TIMELINE API (v1.4.0)
// =========================================================================

function clampNum(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function snapStepCount(rawSteps, bars) {
  const candidate = Number(rawSteps) || (Number(bars) ? Math.round(Number(bars) * 16) : 16);
  if (SUPPORTED_STEP_COUNTS.includes(candidate)) return candidate;
  if (candidate <= 24) return 16;
  if (candidate <= 48) return 32;
  return 64;
}

function mapApiAudioCategoryToEngine(rawCategory, preset) {
  const cat = String(rawCategory || '').toLowerCase().trim();
  if (cat === 'soundscape' || cat === 'drums' || cat === 'synth' || cat === 'sfx' || cat === 'custom') {
    return cat;
  }
  if (cat === 'bass' || cat === 'chord') return 'synth';
  if (preset?.category) return preset.category;
  return 'synth';
}

function getFallbackPresetForCategory(engineCategory, rawCategory = '') {
  const raw = String(rawCategory || '').toLowerCase();
  if (raw === 'bass') return getPresetById('synth_sub_saw') || ALL_PRESETS.find((p) => p.category === 'synth');
  if (raw === 'chord') return getPresetById('synth_warm_rhodes') || ALL_PRESETS.find((p) => p.category === 'synth');
  return ALL_PRESETS.find((p) => p.category === engineCategory) || ALL_PRESETS[0] || null;
}

/**
 * Normalizes and validates an `ar_scene.audio` or standalone `{ "audio": { ... } }`
 * payload into a guaranteed-valid `starwear-ar-audio/v2` configuration.
 */
export function normalizeAudioConfig(rawAudio) {
  const errors = [];
  const warnings = [];

  if (!rawAudio) {
    return { isValid: false, errors: ['Audio payload is empty.'], warnings, mode: 'replace', config: null, stats: null };
  }

  let parsed = rawAudio;
  if (typeof rawAudio === 'string') {
    try {
      parsed = parseArSceneInput(rawAudio);
    } catch (err) {
      return { isValid: false, errors: [err.message], warnings, mode: 'replace', config: null, stats: null };
    }
  }

  if (!parsed || typeof parsed !== 'object') {
    return { isValid: false, errors: ['Audio payload must be a JSON object.'], warnings, mode: 'replace', config: null, stats: null };
  }

  const root = parsed.ar_scene?.audio || parsed.audio || parsed;
  if (!root || typeof root !== 'object') {
    return { isValid: false, errors: ['Missing audio configuration object.'], warnings, mode: 'replace', config: null, stats: null };
  }

  const mode = String(root.mode || 'replace').toLowerCase() === 'merge' ? 'merge' : 'replace';

  // Clamp BPM to engine's valid 50–200 range (spec allows 40–240; warn gently if clamped)
  let bpm = 120;
  if (root.bpm !== undefined) {
    const rawBpm = Number(root.bpm);
    if (!Number.isFinite(rawBpm)) {
      warnings.push('Invalid BPM value; defaulted to 120 BPM.');
    } else {
      if (rawBpm < 50 || rawBpm > 200) {
        warnings.push(`BPM ${rawBpm} clamped to Studio 44 supported range (50–200 BPM).`);
      }
      bpm = Math.round(clampNum(rawBpm, 50, 200, 120));
    }
  }

  const swing = clampNum(root.swing, 0, 0.75, 0.08);
  const totalSteps = snapStepCount(root.totalSteps, root.bars);
  const masterVolume = clampNum(root.masterVolume, 0, 1.0, 0.85);

  const rawTracks = Array.isArray(root.tracks) ? root.tracks : [];
  const rawSfxCues = Array.isArray(root.sfxCues) ? root.sfxCues : [];

  if (rawTracks.length === 0 && rawSfxCues.length === 0) {
    errors.push('Audio payload must include at least one track in "tracks" or cue in "sfxCues".');
  }

  const normalizedTracks = [];
  const reactiveBindings = Array.isArray(root.reactiveBindings)
    ? root.reactiveBindings.map(createReactiveBinding)
    : [];

  rawTracks.forEach((t, idx) => {
    if (!t || typeof t !== 'object') return;

    // Resolve presetId against soundLibrary.js with non-fatal category fallback
    const requestedPresetId = typeof t.presetId === 'string' ? t.presetId.trim() : '';
    let matchedPreset = requestedPresetId ? getPresetById(requestedPresetId) : null;
    const engineCategory = mapApiAudioCategoryToEngine(t.category, matchedPreset);

    if (requestedPresetId && !matchedPreset) {
      const fallback = getFallbackPresetForCategory(engineCategory, t.category);
      warnings.push(
        `Track "${t.name || idx + 1}": unknown presetId "${requestedPresetId}", fell back to "${fallback?.id || 'default'}".`
      );
      matchedPreset = fallback;
    } else if (!requestedPresetId && !t.customSampleUrl) {
      matchedPreset = getFallbackPresetForCategory(engineCategory, t.category);
    }

    // Parse steps (accepts number[] indices, object[] steps, or legacy activeSteps)
    const rawStepInput = Array.isArray(t.steps)
      ? t.steps
      : (Array.isArray(t.activeSteps) ? t.activeSteps : []);
    const trackNotes = Array.isArray(t.notes)
      ? t.notes.filter((n) => typeof n === 'string' && n.trim()).map((n) => n.trim())
      : [];
    const isChordLike =
      engineCategory === 'soundscape' ||
      String(t.category || '').toLowerCase() === 'chord' ||
      String(matchedPreset?.id || '').includes('pad') ||
      String(matchedPreset?.id || '').includes('rhodes');

    const stepLength = Math.floor(clampNum(t.stepLength, 4, 64, totalSteps));
    const parsedSteps = [];
    rawStepInput.forEach((entry, sIdx) => {
      if (typeof entry === 'number' && Number.isFinite(entry)) {
        const index = Math.floor(entry);
        if (index < 0 || index >= stepLength) return;
        const note = trackNotes.length > 0
          ? (isChordLike ? trackNotes[0] : trackNotes[sIdx % trackNotes.length])
          : (typeof t.note === 'string' && t.note.trim() ? t.note.trim() : 'C3');
        parsedSteps.push({
          index,
          velocity: 0.85,
          note,
          probability: 1.0,
          ...(isChordLike && trackNotes.length > 1 ? { chordNotes: trackNotes } : {})
        });
      } else if (entry && typeof entry === 'object') {
        const index = Math.floor(Number(entry.index));
        if (!Number.isFinite(index) || index < 0 || index >= stepLength) return;
        const fallbackNote = trackNotes.length > 0
          ? (isChordLike ? trackNotes[0] : trackNotes[sIdx % trackNotes.length])
          : 'C3';
        parsedSteps.push({
          index,
          velocity: clampNum(entry.velocity, 0.05, 1.0, 0.85),
          note: typeof entry.note === 'string' && entry.note.trim() ? entry.note.trim() : fallbackNote,
          probability: clampNum(entry.probability, 0.05, 1.0, 1.0),
          ...(Array.isArray(entry.chordNotes) && entry.chordNotes.length > 0
            ? { chordNotes: entry.chordNotes }
            : (isChordLike && trackNotes.length > 1 ? { chordNotes: trackNotes } : {}))
        });
      }
    });

    // Map nested `effects` or flat FX properties
    const fx = t.effects && typeof t.effects === 'object' ? t.effects : {};
    const reverbSend = t.reverbSend !== undefined ? t.reverbSend : fx.reverb;
    const delaySend = t.delaySend !== undefined ? t.delaySend : fx.delay;
    const filterCutoffHz = t.filterCutoffHz !== undefined ? t.filterCutoffHz : fx.filterCutoff;
    const filterResonance = t.filterResonance !== undefined ? t.filterResonance : fx.filterResonance;

    // Parse binding (string enum from API spec OR structured object from native v2 schema)
    let bindingObj = {};
    let spatialObj = t.spatial && typeof t.spatial === 'object' ? { ...t.spatial } : {};

    if (typeof t.binding === 'string') {
      const bStr = t.binding.trim();
      if (bStr === 'three:PositionalAudio') {
        spatialObj.enabled = true;
        if (!spatialObj.anchorTargetId) spatialObj.anchorTargetId = t.anchorTarget || 'model';
        bindingObj = { mode: engineCategory === 'sfx' ? 'one_shot_trigger' : 'lifecycle_loop', triggerEvent: 'mindar:targetFound' };
      } else if (bStr === 'shader:pulse_uniform') {
        bindingObj = { mode: 'lifecycle_loop', triggerEvent: 'mindar:targetFound' };
        reactiveBindings.push(createReactiveBinding({
          band: engineCategory === 'drums' ? 'beatHit' : 'bass',
          targetId: t.anchorTarget || 'model',
          property: 'emissiveIntensity',
          min: 0.25,
          max: 2.2
        }));
      } else if (bStr === 'particle:burst_trigger') {
        bindingObj = { mode: 'lifecycle_loop', triggerEvent: 'mindar:targetFound' };
        reactiveBindings.push(createReactiveBinding({
          band: 'beatHit',
          targetId: t.anchorTarget || 'model',
          property: 'scatterShimmer',
          min: 0.2,
          max: 2.5
        }));
      } else {
        bindingObj = {
          mode: engineCategory === 'sfx' ? 'one_shot_trigger' : 'lifecycle_loop',
          triggerEvent: 'mindar:targetFound'
        };
      }
    } else if (t.binding && typeof t.binding === 'object') {
      bindingObj = t.binding;
    }

    normalizedTracks.push(createAudioTrack({
      id: t.id,
      name: t.name || matchedPreset?.name || `Track ${idx + 1}`,
      category: engineCategory,
      presetId: matchedPreset?.id || null,
      customSampleUrl: t.customSampleUrl || null,
      volume: clampNum(t.volume, 0, 1.0, 0.78),
      pan: clampNum(t.pan, -1, 1, 0),
      muted: Boolean(t.muted),
      solo: Boolean(t.solo),
      pitchSemitones: t.pitchSemitones ?? 0,
      filterCutoffHz: filterCutoffHz !== undefined ? filterCutoffHz : (matchedPreset?.defaultFilterHz || 14000),
      filterResonance: filterResonance !== undefined ? filterResonance : 1.0,
      reverbSend: reverbSend !== undefined ? reverbSend : (engineCategory === 'soundscape' ? 0.45 : 0.15),
      delaySend: delaySend !== undefined ? delaySend : (engineCategory === 'synth' ? 0.2 : 0.05),
      stepLength,
      steps: parsedSteps,
      spatial: spatialObj,
      binding: bindingObj
    }));
  });

  // Translate standalone `sfxCues[]` into one-shot spatial SFX tracks
  rawSfxCues.forEach((cue, idx) => {
    if (!cue || typeof cue !== 'object') return;
    const requestedPresetId = typeof cue.presetId === 'string' ? cue.presetId.trim() : '';
    let matchedPreset = requestedPresetId ? getPresetById(requestedPresetId) : null;
    if (requestedPresetId && !matchedPreset) {
      matchedPreset = getFallbackPresetForCategory('sfx');
      warnings.push(
        `SFX Cue "${cue.name || idx + 1}": unknown presetId "${requestedPresetId}", fell back to "${matchedPreset?.id || 'sfx_portal_whoosh'}".`
      );
    } else if (!matchedPreset) {
      matchedPreset = getFallbackPresetForCategory('sfx');
    }

    normalizedTracks.push(createAudioTrack({
      id: cue.id || `cue_sfx_${idx + 1}`,
      name: cue.name || matchedPreset?.name || `SFX Cue ${idx + 1}`,
      category: 'sfx',
      presetId: matchedPreset?.id || null,
      volume: clampNum(cue.volume, 0, 1.0, 0.85),
      pan: clampNum(cue.pan, -1, 1, 0),
      stepLength: totalSteps,
      steps: [],
      spatial: {
        enabled: cue.spatial !== false,
        anchorTargetId: typeof cue.anchorTarget === 'string' && cue.anchorTarget.trim()
          ? cue.anchorTarget.trim()
          : 'portal'
      },
      binding: {
        mode: 'one_shot_trigger',
        triggerEvent: 'interaction:cue',
        interactionCueId: cue.id || `cue_sfx_${idx + 1}`
      }
    }));
  });

  const normalizedConfig = normalizeStudioAudioConfig(createDefaultAudioConfig({
    schema: AUDIO_SCHEMA_ID,
    enabled: root.enabled !== false,
    projectTitle: root.project || root.projectTitle || 'Studio 44 Spatial Score',
    bpm,
    swing,
    loop: root.loop !== false,
    totalSteps,
    key: root.key || 'C',
    scale: root.scale || 'minor',
    masterVolume,
    masterFx: root.masterFx || {},
    lifecycle: root.lifecycle || {},
    reactiveBindings,
    tracks: normalizedTracks
  }));

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    mode,
    config: normalizedConfig,
    stats: {
      tracksCount: normalizedConfig.tracks.length,
      sfxCuesCount: rawSfxCues.length,
      reactiveBindingsCount: normalizedConfig.reactiveBindings.length,
      bpm: normalizedConfig.bpm,
      totalSteps: normalizedConfig.totalSteps,
      projectTitle: normalizedConfig.projectTitle
    }
  };
}

/**
 * Hydrates `AudioEngineController` (and/or React `audioConfig` host state) from an API audio payload.
 * Supports `replace` and `merge` track modes without disturbing scene geometry.
 */
export function importAudioToController(audioPayload, audioController = null, options = {}) {
  const {
    mode: explicitMode = null,
    currentConfig = null,
    onConfigApplied = null
  } = options;

  const normalized = audioPayload?.config && audioPayload?.isValid !== undefined
    ? audioPayload
    : normalizeAudioConfig(audioPayload);

  if (!normalized.isValid || !normalized.config) {
    return {
      ok: false,
      errors: normalized.errors,
      warnings: normalized.warnings,
      config: null,
      stats: null
    };
  }

  const effectiveMode = explicitMode || normalized.mode || 'replace';
  const incoming = normalized.config;
  let finalConfig = incoming;

  if (effectiveMode === 'merge') {
    const existingRaw = audioController?.getConfig?.()?.data || currentConfig || null;
    if (existingRaw && typeof existingRaw === 'object') {
      const base = normalizeStudioAudioConfig(existingRaw);
      const existingIds = new Set((base.tracks || []).map((t) => t.id));
      const mergedTracks = [
        ...(base.tracks || []),
        ...(incoming.tracks || []).map((t, idx) => {
          const id = existingIds.has(t.id) ? `${t.id}_${Date.now().toString(36)}_${idx}` : t.id;
          existingIds.add(id);
          return { ...t, id };
        })
      ];
      const existingReactIds = new Set((base.reactiveBindings || []).map((r) => r.id));
      const mergedReactive = [
        ...(base.reactiveBindings || []),
        ...(incoming.reactiveBindings || []).filter((r) => !existingReactIds.has(r.id))
      ];
      finalConfig = normalizeStudioAudioConfig({
        ...base,
        ...incoming,
        enabled: true,
        tracks: mergedTracks,
        reactiveBindings: mergedReactive
      });
    }
  }

  if (audioController && typeof audioController.loadConfig === 'function') {
    const res = audioController.loadConfig(finalConfig, { notifyHost: false });
    if (!res?.ok) {
      return {
        ok: false,
        errors: [res?.error || 'AudioEngineController rejected payload.'],
        warnings: normalized.warnings,
        config: null,
        stats: null
      };
    }
  }

  if (typeof onConfigApplied === 'function') {
    onConfigApplied(finalConfig);
  }

  return {
    ok: true,
    mode: effectiveMode,
    errors: [],
    warnings: normalized.warnings,
    config: finalConfig,
    stats: {
      tracksLoaded: incoming.tracks.length,
      totalTracks: finalConfig.tracks.length,
      bpm: finalConfig.bpm,
      swing: finalConfig.swing,
      totalSteps: finalConfig.totalSteps,
      projectTitle: finalConfig.projectTitle
    }
  };
}

// =========================================================================
// ANIMATION TIMELINE NORMALIZER & BAKED EASING HYDRATOR (v1.4.0)
// =========================================================================

const EASING_FUNCTIONS = {
  linear: (t) => t,
  easeInQuad: (t) => t * t,
  easeOutQuad: (t) => 1 - (1 - t) * (1 - t),
  easeInOutQuad: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  easeOutCubic: (t) => 1 - Math.pow(1 - t, 3),
  easeInOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  easeOutBack: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }
};

function parseVec3Tuple(val) {
  if (Array.isArray(val) && val.length >= 3) {
    const x = Number(val[0]);
    const y = Number(val[1]);
    const z = Number(val[2]);
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
      return [x, y, z];
    }
  } else if (val && typeof val === 'object') {
    const x = Number(val.x);
    const y = Number(val.y);
    const z = Number(val.z);
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
      return [x, y, z];
    }
  }
  return null;
}

/**
 * Normalizes and validates an `ar_scene.animations` or standalone `{ "animations": { ... } }` payload.
 */
export function normalizeAnimationsConfig(rawAnimations) {
  const errors = [];
  const warnings = [];

  if (!rawAnimations) {
    return { isValid: false, errors: ['Animations payload is empty.'], warnings, mode: 'replace', config: null, stats: null };
  }

  let parsed = rawAnimations;
  if (typeof rawAnimations === 'string') {
    try {
      parsed = parseArSceneInput(rawAnimations);
    } catch (err) {
      return { isValid: false, errors: [err.message], warnings, mode: 'replace', config: null, stats: null };
    }
  }

  if (!parsed || typeof parsed !== 'object') {
    return { isValid: false, errors: ['Animations payload must be a JSON object.'], warnings, mode: 'replace', config: null, stats: null };
  }

  const root = parsed.ar_scene?.animations || parsed.animations || parsed;
  if (!root || typeof root !== 'object') {
    return { isValid: false, errors: ['Missing animations configuration object.'], warnings, mode: 'replace', config: null, stats: null };
  }

  const mode = String(root.mode || 'replace').toLowerCase() === 'merge' ? 'merge' : 'replace';
  const rawClips = Array.isArray(root.clips) ? root.clips : [];

  if (rawClips.length === 0) {
    errors.push('Animations payload must contain at least one clip in "clips".');
  }

  let maxClipEnd = 0;
  let totalKeyframes = 0;
  const normalizedClips = [];

  rawClips.forEach((clip, idx) => {
    if (!clip || typeof clip !== 'object') return;
    const target = typeof clip.target === 'string' && clip.target.trim() ? clip.target.trim() : '';
    if (!target) {
      errors.push(`Clip ${idx + 1} ("${clip.name || 'unnamed'}") is missing a "target" name.`);
      return;
    }

    const rawEasing = typeof clip.easing === 'string' ? clip.easing.trim() : 'easeOutCubic';
    let easing = rawEasing;
    if (!VALID_ANIMATION_EASINGS.includes(easing)) {
      warnings.push(`Clip "${clip.name || target}": unknown easing "${rawEasing}", defaulted to "easeOutCubic".`);
      easing = 'easeOutCubic';
    }

    const startTime = Math.max(0, Number(clip.startTime) || 0);
    const rawKfs = Array.isArray(clip.keyframes) ? clip.keyframes : [];
    if (rawKfs.length === 0) {
      warnings.push(`Clip "${clip.name || target}" has no keyframes and was skipped.`);
      return;
    }

    const keyframes = rawKfs
      .map((kf) => {
        if (!kf || typeof kf !== 'object') return null;
        const time = Math.max(0, Number(kf.time));
        if (!Number.isFinite(time)) return null;
        const position = parseVec3Tuple(kf.position);
        const rotation = parseVec3Tuple(kf.rotation);
        const scale = parseVec3Tuple(kf.scale);
        const opacity = kf.opacity !== undefined && Number.isFinite(Number(kf.opacity))
          ? clampNum(kf.opacity, 0, 1, 1)
          : null;
        if (!position && !rotation && !scale && opacity === null) return null;
        return {
          time: Number(time.toFixed(4)),
          ...(position ? { position } : {}),
          ...(rotation ? { rotation } : {}),
          ...(scale ? { scale } : {}),
          ...(opacity !== null ? { opacity } : {})
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.time - b.time);

    if (keyframes.length === 0) {
      warnings.push(`Clip "${clip.name || target}" had no valid keyframe values and was skipped.`);
      return;
    }

    const lastKfTime = keyframes[keyframes.length - 1].time;
    const duration = Math.max(
      0.1,
      Number.isFinite(Number(clip.duration)) && Number(clip.duration) > 0
        ? Number(clip.duration)
        : Math.max(lastKfTime, 1.0)
    );
    maxClipEnd = Math.max(maxClipEnd, startTime + duration, startTime + lastKfTime);
    totalKeyframes += keyframes.length;

    normalizedClips.push({
      id: typeof clip.id === 'string' && clip.id.trim()
        ? clip.id.trim()
        : `clip_api_${Date.now().toString(36)}_${idx}`,
      name: typeof clip.name === 'string' && clip.name.trim() ? clip.name.trim() : `${target} Motion`,
      target,
      easing,
      startTime,
      duration,
      loop: clip.loop !== undefined ? Boolean(clip.loop) : root.loop !== false,
      keyframes
    });
  });

  if (rawClips.length > 0 && normalizedClips.length === 0 && errors.length === 0) {
    errors.push('No valid animation clips could be parsed.');
  }

  const durationSeconds = clampNum(
    root.durationSeconds,
    0.1,
    300,
    Math.max(maxClipEnd, 4.0)
  );

  const normalizedConfig = {
    mode,
    durationSeconds: Number(Math.max(durationSeconds, maxClipEnd || 0.1).toFixed(3)),
    loop: root.loop !== false,
    autoplay: root.autoplay !== false,
    bpmSync: Boolean(root.bpmSync),
    clips: normalizedClips
  };

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    mode,
    config: normalizedConfig,
    stats: {
      clipsCount: normalizedClips.length,
      keyframesCount: totalKeyframes,
      durationSeconds: normalizedConfig.durationSeconds,
      targets: [...new Set(normalizedClips.map((c) => c.target))]
    }
  };
}

/**
 * Samples a clip's keyframes into Three.js KeyframeTracks with baked easing sub-samples
 * and Euler-unwrapped quaternion steps (so 0° -> 360° -> 720° spins reliably without SLERP collapse).
 */
function buildBakedTracksForApiClip(clip, T) {
  const easeFn = EASING_FUNCTIONS[clip.easing] || EASING_FUNCTIONS.easeOutCubic;
  const isLinear = clip.easing === 'linear';
  const SUB_STEPS = isLinear ? 1 : 8;
  const tracks = [];

  // 1. Vector tracks (position, scale)
  ['position', 'scale'].forEach((prop) => {
    const pts = clip.keyframes.filter((k) => Array.isArray(k[prop]));
    if (pts.length === 0) return;
    const times = [];
    const values = [];

    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      if (i === pts.length - 1) {
        times.push(a.time);
        values.push(a[prop][0], a[prop][1], a[prop][2]);
        break;
      }
      const b = pts[i + 1];
      const dt = b.time - a.time;
      const steps = dt <= 1e-4 ? 1 : SUB_STEPS;
      for (let s = 0; s < steps; s++) {
        const u = s / steps;
        const e = easeFn(u);
        times.push(Number((a.time + dt * u).toFixed(4)));
        values.push(
          a[prop][0] + (b[prop][0] - a[prop][0]) * e,
          a[prop][1] + (b[prop][1] - a[prop][1]) * e,
          a[prop][2] + (b[prop][2] - a[prop][2]) * e
        );
      }
    }

    tracks.push(
      new T.VectorKeyframeTrack(
        `.${prop}`,
        new Float32Array(times),
        new Float32Array(values),
        T.InterpolateLinear
      )
    );
  });

  // 2. Rotation (Euler degrees -> subdivided baked QuaternionKeyframeTrack with hemisphere continuity)
  const rotPts = clip.keyframes.filter((k) => Array.isArray(k.rotation));
  if (rotPts.length > 0) {
    const times = [];
    const values = [];
    const euler = new T.Euler(0, 0, 0, 'YXZ');
    const quat = new T.Quaternion();
    const DEG2RAD = Math.PI / 180;

    const pushQuat = (tSec, rxDeg, ryDeg, rzDeg) => {
      euler.set(rxDeg * DEG2RAD, ryDeg * DEG2RAD, rzDeg * DEG2RAD, 'YXZ');
      quat.setFromEuler(euler).normalize();
      if (values.length >= 4) {
        const off = values.length - 4;
        const dot =
          values[off] * quat.x +
          values[off + 1] * quat.y +
          values[off + 2] * quat.z +
          values[off + 3] * quat.w;
        if (dot < 0) quat.set(-quat.x, -quat.y, -quat.z, -quat.w);
      }
      times.push(Number(tSec.toFixed(4)));
      values.push(quat.x, quat.y, quat.z, quat.w);
    };

    for (let i = 0; i < rotPts.length; i++) {
      const a = rotPts[i];
      if (i === rotPts.length - 1) {
        pushQuat(a.time, a.rotation[0], a.rotation[1], a.rotation[2]);
        break;
      }
      const b = rotPts[i + 1];
      const dt = b.time - a.time;
      const maxDegDelta = Math.max(
        Math.abs(b.rotation[0] - a.rotation[0]),
        Math.abs(b.rotation[1] - a.rotation[1]),
        Math.abs(b.rotation[2] - a.rotation[2])
      );
      const minRotSub = Math.max(1, Math.ceil(maxDegDelta / 45));
      const steps = dt <= 1e-4 ? 1 : Math.max(SUB_STEPS, minRotSub);

      for (let s = 0; s < steps; s++) {
        const u = s / steps;
        const e = easeFn(u);
        pushQuat(
          a.time + dt * u,
          a.rotation[0] + (b.rotation[0] - a.rotation[0]) * e,
          a.rotation[1] + (b.rotation[1] - a.rotation[1]) * e,
          a.rotation[2] + (b.rotation[2] - a.rotation[2]) * e
        );
      }
    }

    tracks.push(
      new T.QuaternionKeyframeTrack(
        '.quaternion',
        new Float32Array(times),
        new Float32Array(values),
        T.InterpolateLinear
      )
    );
  }

  // 3. Opacity -> `.material.opacity`
  const opPts = clip.keyframes.filter((k) => typeof k.opacity === 'number');
  if (opPts.length > 0) {
    const times = [];
    const values = [];
    for (let i = 0; i < opPts.length; i++) {
      const a = opPts[i];
      if (i === opPts.length - 1) {
        times.push(a.time);
        values.push(clampNum(a.opacity, 0, 1, 1));
        break;
      }
      const b = opPts[i + 1];
      const dt = b.time - a.time;
      const steps = dt <= 1e-4 ? 1 : SUB_STEPS;
      for (let s = 0; s < steps; s++) {
        const u = s / steps;
        const e = easeFn(u);
        times.push(Number((a.time + dt * u).toFixed(4)));
        values.push(clampNum(a.opacity + (b.opacity - a.opacity) * e, 0, 1, 1));
      }
    }
    tracks.push(
      new T.NumberKeyframeTrack(
        '.material.opacity',
        new Float32Array(times),
        new Float32Array(values),
        T.InterpolateLinear
      )
    );
  }

  return tracks;
}

function resolveAnimationTargetKey(rawTargetName, animationManager, targetAliases = null) {
  const clean = String(rawTargetName || '').trim();
  const lower = clean.toLowerCase();
  if (!clean) return null;

  // 1. Direct alias map (used during full-scene imports for newly created shapes/texts/lights)
  if (targetAliases) {
    if (targetAliases instanceof Map) {
      if (targetAliases.has(clean)) return targetAliases.get(clean);
      if (targetAliases.has(lower)) return targetAliases.get(lower);
    } else if (typeof targetAliases === 'object') {
      if (targetAliases[clean]) return targetAliases[clean];
      if (targetAliases[lower]) return targetAliases[lower];
    }
  }

  if (!animationManager?.targets) return null;

  // 2. Exact targetKey match
  if (animationManager.targets.has(clean)) return clean;

  // 3. Common scene aliases
  if (['model', 'primary', 'primary model', 'root', 'hero'].includes(lower) && animationManager.targets.has('model')) {
    return 'model';
  }
  if (['portal', 'ar portal'].includes(lower) && animationManager.targets.has('portal')) {
    return 'portal';
  }
  if (['particles', 'particle system'].includes(lower) && animationManager.targets.has('particles')) {
    return 'particles';
  }

  // 4. Case-insensitive display name / Three.js object name / userData.name match
  for (const [key, entry] of animationManager.targets.entries()) {
    const names = [
      entry?.name,
      entry?.object?.name,
      entry?.object?.userData?.name,
      entry?.object?.userData?.text
    ]
      .filter((n) => typeof n === 'string' && n.trim())
      .map((n) => n.trim().toLowerCase());
    if (names.includes(lower)) return key;
  }

  return null;
}

/**
 * Hydrates `AnimationManager` directly from an `ar_scene.animations` or standalone `{ "animations": ... }` payload.
 * Uses baked easing sub-samples + Euler-unwrapped quaternion steps and supports both mounted targets
 * and pending targets created in the same full-scene import.
 */
export function importAnimationsToTimeline(animationsPayload, animationManager, options = {}) {
  const {
    mode: explicitMode = null,
    targetAliases = null,
    bpm = null
  } = options;

  if (!animationManager) {
    return {
      ok: false,
      errors: ['AnimationManager is not initialized yet.'],
      warnings: [],
      stats: null
    };
  }

  const normalized = animationsPayload?.config && animationsPayload?.isValid !== undefined
    ? animationsPayload
    : normalizeAnimationsConfig(animationsPayload);

  if (!normalized.isValid || !normalized.config) {
    return {
      ok: false,
      errors: normalized.errors,
      warnings: normalized.warnings,
      stats: null
    };
  }

  const effectiveMode = explicitMode || normalized.mode || 'replace';
  const cfg = normalized.config;
  const warnings = [...normalized.warnings];
  const T = animationManager.THREE_LIB || THREE;

  let timelineDuration = cfg.durationSeconds;
  if (cfg.bpmSync && Number.isFinite(Number(bpm)) && Number(bpm) > 0) {
    const barSec = (60 / Number(bpm)) * 4;
    const bars = Math.max(1, Math.round(timelineDuration / barSec));
    timelineDuration = Number((bars * barSec).toFixed(3));
  }

  animationManager.duration = effectiveMode === 'merge'
    ? Math.max(Number(animationManager.duration) || 0, timelineDuration)
    : timelineDuration;
  animationManager.loopMode = cfg.loop ? 'repeat' : 'once';
  animationManager.autoPlayOnMarker = Boolean(cfg.autoplay);

  // In replace mode, clear existing custom clips (preserving embedded GLTF clips)
  if (effectiveMode === 'replace') {
    animationManager.pendingConfigs?.clear?.();
    animationManager.targets?.forEach((entry) => {
      try { entry.mixer?.stopAllAction?.(); } catch { /* ignore */ }
      entry.clips.forEach((rec) => {
        if (!rec.isEmbedded) {
          try {
            if (rec.action) {
              rec.action.stop();
              entry.mixer?.uncacheAction?.(rec._runtimeClip || rec.clip, entry.object);
            }
            if (rec._runtimeClip && rec._runtimeClip !== rec.clip) {
              entry.mixer?.uncacheClip?.(rec._runtimeClip);
            }
            if (rec.clip) {
              entry.mixer?.uncacheClip?.(rec.clip);
            }
          } catch { /* ignore */ }
        }
      });
      entry.clips = entry.clips.filter((c) => c.isEmbedded);
      entry.activeClipId = entry.clips[0]?.id || null;
    });
    animationManager.timelineTargetKeys?.clear?.();
  }

  let matchedCount = 0;
  let pendingCount = 0;
  const unmatchedTargets = [];

  cfg.clips.forEach((clipSpec) => {
    const targetKey = resolveAnimationTargetKey(clipSpec.target, animationManager, targetAliases);
    if (!targetKey) {
      unmatchedTargets.push(clipSpec.target);
      warnings.push(`Target "${clipSpec.target}" was not found in the active scene.`);
      return;
    }

    const rawTracks = buildBakedTracksForApiClip(clipSpec, T);
    if (rawTracks.length === 0) {
      warnings.push(`Clip "${clipSpec.name}" produced no animatable tracks.`);
      return;
    }

    const clipDur = Math.max(0.1, Number(clipSpec.duration) || timelineDuration);
    const entry = animationManager.targets?.get?.(targetKey);

    if (entry) {
      // Resolve opacity track names against target mesh/material and enable transparency
      const resolvedTracks = rawTracks.map((tr) => {
        if (tr.name === '.material.opacity') {
          const mesh = entry.object?.isMesh ? entry.object : entry.firstMaterialMesh;
          const mats = mesh?.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : [];
          mats.forEach((m) => { if (m) m.transparent = true; });
          const resolvedName = typeof animationManager._resolveTrackName === 'function'
            ? animationManager._resolveTrackName(entry, 'material.opacity')
            : '.material.opacity';
          if (resolvedName !== tr.name) {
            return new T.NumberKeyframeTrack(resolvedName, tr.times, tr.values, tr.getInterpolation());
          }
        }
        return tr;
      });

      const threeClip = new T.AnimationClip(clipSpec.name, clipDur, resolvedTracks);
      const rec = {
        id: clipSpec.id,
        name: clipSpec.name,
        isEmbedded: false,
        customDurationLocked: true,
        clip: threeClip,
        duration: clipDur,
        loopMode: clipSpec.loop ? 'repeat' : 'once',
        clampWhenFinished: true,
        timeScale: 1.0,
        weight: 1.0,
        blendMode: 'normal',
        enabled: true,
        boneMask: 'all',
        trackEasing: {},
        startOffset: Number(clipSpec.startTime) || 0,
        endTime: null,
        fadeIn: 0,
        fadeOut: 0,
        mutedTracks: {},
        soloTracks: {},
        action: null
      };

      const existingIdx = entry.clips.findIndex((c) => c.id === rec.id);
      if (existingIdx !== -1) entry.clips[existingIdx] = rec;
      else entry.clips.push(rec);

      entry.activeClipId = rec.id;
      animationManager.timelineTargetKeys?.add?.(targetKey);
      animationManager._syncTargetActions?.(entry);
      animationManager._evaluateTargetAtTime?.(entry, animationManager.currentTime || 0);
      matchedCount += 1;
    } else if (animationManager.pendingConfigs) {
      // Queue for newly created targets that will register right after React/A-Frame mounts them
      const threeClip = new T.AnimationClip(clipSpec.name, clipDur, rawTracks);
      const existingPending = animationManager.pendingConfigs.get(targetKey) || {
        activeClipId: null,
        animateFromOrigin: false,
        clips: []
      };
      const savedClip = {
        id: clipSpec.id,
        name: clipSpec.name,
        isEmbedded: false,
        customDurationLocked: true,
        duration: clipDur,
        loopMode: clipSpec.loop ? 'repeat' : 'once',
        clampWhenFinished: true,
        timeScale: 1.0,
        weight: 1.0,
        blendMode: 'normal',
        enabled: true,
        boneMask: 'all',
        trackEasing: {},
        startOffset: Number(clipSpec.startTime) || 0,
        endTime: null,
        fadeIn: 0,
        fadeOut: 0,
        mutedTracks: {},
        soloTracks: {},
        clipJSON: threeClip.toJSON()
      };
      existingPending.clips = [
        ...existingPending.clips.filter((c) => c.id !== savedClip.id),
        savedClip
      ];
      existingPending.activeClipId = savedClip.id;
      animationManager.pendingConfigs.set(targetKey, existingPending);
      animationManager.timelineTargetKeys?.add?.(targetKey);
      pendingCount += 1;
    }
  });

  if (typeof animationManager._notify === 'function') {
    animationManager._notify(true);
  }
  if (cfg.autoplay && matchedCount > 0 && typeof animationManager.play === 'function') {
    animationManager.seek?.(0);
    animationManager.play();
  }

  return {
    ok: true,
    mode: effectiveMode,
    errors: [],
    warnings,
    stats: {
      clipsLoaded: matchedCount + pendingCount,
      matchedTargets: matchedCount,
      pendingTargets: pendingCount,
      unmatchedTargets,
      durationSeconds: timelineDuration
    }
  };
}

// =========================================================================
// 4. SCENE EXPORTER (AR-Test State -> API JSON)
// =========================================================================

/**
 * Serializes the live state of ARTest into the standardized AR-Test API schema,
 * allowing instant export or few-shot training prompts for Google Gemini.
 */
export function exportCurrentSceneToArApi(state) {
  if (!state) return null;

  return {
    ar_scene: {
      metadata: {
        name: state.sceneName || 'Exported AR-Test Scene',
        version: AR_SCENE_API_VERSION,
        exportedAt: new Date().toISOString(),
        engine: 'Star weAR AR-Test Engine'
      },
      scene: {
        ambientColor: state.ambientColor || '#ffffff',
        ambientIntensity: state.ambientIntensity ?? 1.4,
        fogColor: state.fogColor || '#000000',
        fogDensity: state.fogDensity ?? 0.0,
        cameraAutoRotate: Boolean(state.cameraAutoRotate),
        envPreset: state.envPreset || 'none',
        envIntensity: state.envIntensity ?? 1.0,
        exposure: state.exposure ?? 1.1
      },
      transform: {
        scale: state.modelScale ?? 0.4,
        posX: state.modelPosX ?? 0,
        posY: state.modelPosY ?? 0,
        posZ: state.modelPosZ ?? 0,
        rotX: state.modelRotX ?? 90,
        rotY: state.modelRotY ?? 0,
        rotZ: state.modelRotZ ?? 0
      },
      lighting: {
        ambientColor: state.ambientColor || '#ffffff',
        ambientIntensity: state.ambientIntensity ?? 1.4,
        dir1Color: state.dir1Color || '#ffffff',
        dir1Intensity: state.dir1Intensity ?? 2.2,
        dir1Position: state.dir1Position || '2 4 3',
        dir2Color: state.dir2Color || '#ffffff',
        dir2Intensity: state.dir2Intensity ?? 1.2,
        dir2Position: state.dir2Position || '-2 -1 -2',
        rimColor: state.rimColor || '#818cf8',
        rimIntensity: state.rimIntensity ?? 1.0,
        rimPosition: state.rimPosition || '0 3 -3',
        customLights: (state.customLights || []).map((l) => ({
          id: l.id,
          name: l.name,
          type: l.type,
          color: l.color,
          intensity: l.intensity,
          distance: l.distance,
          decay: l.decay,
          angle: l.angle,
          penumbra: l.penumbra,
          posX: l.posX,
          posY: l.posY,
          posZ: l.posZ,
          visible: l.visible !== false,
          castShadow: Boolean(l.castShadow)
        }))
      },
      shapes: (state.additionalGeometries || []).map((g) => ({
        id: g.id,
        name: g.name,
        type: g.type,
        preserveOrigin: Boolean(g.preserveOrigin ?? g.params?.preserveOrigin),
        params: g.params || {},
        customTopology: g.customTopology || g.params?.customTopology,
        topologyOperations: g.topologyOperations || g.params?.topologyOperations,
        svg: g.svg || g.params?.svg || g.params?.svgCode,
        svgCode: g.svgCode || g.params?.svgCode || g.params?.svg,
        svgPath: g.svgPath || g.params?.svgPath,
        color: g.color || '#38bdf8',
        roughness: g.roughness ?? 0.35,
        metalness: g.metalness ?? 0.15,
        emissive: g.emissive || '#000000',
        emissiveIntensity: g.emissiveIntensity ?? 0,
        bevelColor: g.bevelColor || g.params?.bevelColor,
        bevelMetalness: g.bevelMetalness ?? g.params?.bevelMetalness,
        bevelRoughness: g.bevelRoughness ?? g.params?.bevelRoughness,
        pattern: g.pattern || g.params?.pattern || 'none',
        patternScale: g.patternScale ?? g.params?.patternScale ?? 8.0,
        patternColor: g.patternColor || g.params?.patternColor || '#0f172a',
        patternSecondaryColor: g.patternSecondaryColor || g.params?.patternSecondaryColor,
        patternOpacity: g.patternOpacity ?? g.params?.patternOpacity ?? 0.65,
        wireframe: Boolean(g.wireframe),
        flatShading: Boolean(g.flatShading),
        posX: g.posX ?? 0,
        posY: g.posY ?? 0,
        posZ: g.posZ ?? 0,
        rotX: g.rotX ?? 0,
        rotY: g.rotY ?? 0,
        rotZ: g.rotZ ?? 0,
        scale: g.scale ?? 1,
        scaleX: g.scaleX ?? 1,
        scaleY: g.scaleY ?? 1,
        scaleZ: g.scaleZ ?? 1,
        visible: g.visible !== false
      })),
      scatterLayers: (state.scatterLayers || []).map((sl) => ({
        id: sl.id,
        name: sl.name,
        enabled: sl.enabled !== false,
        visible: sl.visible !== false,
        target: sl.target || '#ar-model',
        prototype: sl.prototype || 'leaf',
        distribution: sl.distribution || 'random',
        count: sl.count || 200,
        minScale: sl.minScale ?? 0.8,
        maxScale: sl.maxScale ?? 1.2,
        randomRotation: sl.randomRotation ?? 45,
        normalAlign: sl.normalAlign !== false,
        normalOffset: sl.normalOffset ?? 0.005,
        color: sl.color || '#4ade80',
        colorVariation: sl.colorVariation ?? 0.2,
        roughness: sl.roughness ?? 0.7,
        metalness: sl.metalness ?? 0.1,
        seed: sl.seed || 1,
        preset: sl.preset || 'custom',
        posX: sl.posX ?? 0,
        posY: sl.posY ?? 0,
        posZ: sl.posZ ?? 0,
        rotX: sl.rotX ?? 0,
        rotY: sl.rotY ?? 0,
        rotZ: sl.rotZ ?? 0,
        scale: sl.scale ?? 1
      })),
      text3d: (state.custom3DTexts || []).map((t) => ({
        id: t.id,
        name: t.name,
        text: t.text,
        fontFamily: t.fontFamily,
        ...(t.fontUrl ? { fontUrl: t.fontUrl } : {}),
        ...(t.googleFontFamily ? { googleFontFamily: t.googleFontFamily } : {}),
        ...(t.googleFontVariant ? { googleFontVariant: t.googleFontVariant } : {}),
        size: t.size ?? 0.35,
        depth: t.depth ?? 0.08,
        bevelEnabled: t.bevelEnabled !== false,
        curveRadius: t.curveRadius,
        startAngle: t.startAngle,
        endAngle: t.endAngle,
        letterSpacing: t.letterSpacing,
        color: t.color || '#38bdf8',
        emissive: t.emissive || '#0284c7',
        emissiveIntensity: t.emissiveIntensity ?? 0.4,
        metalness: t.metalness ?? 0.75,
        roughness: t.roughness ?? 0.25,
        posX: t.posX ?? 0,
        posY: t.posY ?? 0.6,
        posZ: t.posZ ?? 0.05,
        rotX: t.rotX ?? 0,
        rotY: t.rotY ?? 0,
        rotZ: t.rotZ ?? 0,
        visible: t.visible !== false
      })),
      particles: state.particleSystemEnabled ? {
        enabled: true,
        preset: state.particlePreset || 'cosmic-stardust',
        count: state.particleCount ?? 300,
        size: state.particleSize ?? 0.04,
        color: state.particleColor || '#38bdf8',
        colorSecondary: state.particleColorSecondary || '#c084fc',
        opacity: state.particleOpacity ?? 0.85,
        speed: state.particleSpeed ?? 1.0,
        direction: state.particleDirection || 'float',
        shape: state.particleShape || 'sparkle'
      } : null,
      portal: state.portalEnabled ? {
        enabled: true,
        preset: state.portalPreset || 'cosmic-nebula',
        shape: state.portalShape || 'arch',
        width: state.portalWidth ?? 1.1,
        height: state.portalHeight ?? 1.8,
        frameColor: state.portalFrameColor || '#38bdf8',
        frameEmissive: state.portalFrameEmissive || '#0284c7',
        floatingText: state.portalFloatingText || 'STAR weAR'
      } : null,
      website: state.websiteEnabled && state.websiteUrl ? {
        enabled: true,
        url: state.websiteUrl,
        width: state.websiteWidth ?? 1.2,
        height: state.websiteHeight ?? 0.675,
        frameStyle: state.websiteFrameStyle || 'cyber_bezel',
        curved: Boolean(state.websiteCurved),
        interactive: state.websiteInteractive !== false
      } : null,
      tracking: {
        visible: state.markerVisible !== false,
        opacity: state.markerOpacity ?? 0.85,
        width: state.markerWidth ?? 1.0,
        aspectRatio: state.markerAspectRatio ?? 1.0
      },
      audio: state.audioConfig && state.audioConfig.enabled && Array.isArray(state.audioConfig.tracks) && state.audioConfig.tracks.length > 0
        ? {
            schema: AUDIO_SCHEMA_ID,
            mode: 'replace',
            project: state.audioConfig.projectTitle || 'Studio 44 Spatial Score',
            bpm: state.audioConfig.bpm ?? 124,
            swing: state.audioConfig.swing ?? 0.08,
            totalSteps: state.audioConfig.totalSteps ?? 16,
            bars: Math.max(1, Math.round((state.audioConfig.totalSteps ?? 16) / 16)),
            loop: state.audioConfig.loop !== false,
            masterVolume: state.audioConfig.masterVolume ?? 0.85,
            lifecycle: state.audioConfig.lifecycle || {
              onTargetFound: { action: 'fadeInAndPlay', durationMs: 600 },
              onTargetLost: { action: 'fadeOutAndPause', durationMs: 800 }
            },
            tracks: state.audioConfig.tracks.map((t) => ({
              id: t.id,
              name: t.name,
              presetId: t.presetId,
              category: t.category,
              binding: t.spatial?.enabled ? 'three:PositionalAudio' : 'mindar:targetFound (loop)',
              volume: t.volume,
              pan: t.pan,
              muted: Boolean(t.muted),
              solo: Boolean(t.solo),
              steps: (t.steps || []).map((s) => ({
                index: s.index,
                velocity: s.velocity,
                note: s.note,
                probability: s.probability,
                ...(Array.isArray(s.chordNotes) && s.chordNotes.length > 0 ? { chordNotes: s.chordNotes } : {})
              })),
              effects: {
                reverb: t.reverbSend ?? 0.15,
                delay: t.delaySend ?? 0.05,
                filterCutoff: t.filterCutoffHz ?? 14000
              }
            }))
          }
        : null,
      animations: state.animationsExport || null
    }
  };
}

// =========================================================================
// 5. READY-TO-USE PRESETS FOR TESTING & DEMONSTRATION
// =========================================================================

export const BUILTIN_API_PRESETS = [
  {
    id: 'ancient_tree_biome',
    name: '🌳 Procedural Ancient Tree & Biome',
    description: '3D tree trunk using tapered cylinders, multi-layer foliage scatter, river pebbles, sunlight, and pollen particles.',
    payload: {
      ar_scene: {
        metadata: {
          name: 'Procedural Ancient Oak Tree',
          description: 'Recreated from a 2D image of an ancient forest tree using shapes, multi-layer scatter, and sunlight.'
        },
        scene: {
          ambientColor: '#fef3c7',
          ambientIntensity: 1.2,
          fogColor: '#064e3b',
          fogDensity: 0.02
        },
        transform: {
          scale: 0.45,
          posX: 0,
          posY: -0.2,
          posZ: 0,
          rotX: 90,
          rotY: 0,
          rotZ: 0
        },
        lighting: {
          ambientColor: '#ecfdf5',
          ambientIntensity: 1.3,
          dir1Color: '#fef08a',
          dir1Intensity: 3.0,
          dir1Position: '3 5 2',
          dir2Color: '#38bdf8',
          dir2Intensity: 1.0,
          dir2Position: '-2 1 -2',
          customLights: [
            {
              name: 'Sunlight Shaft',
              type: 'spot',
              color: '#fef08a',
              intensity: 4.5,
              posX: 2.0,
              posY: 3.5,
              posZ: 1.5,
              targetX: 0,
              targetY: 0.5,
              targetZ: 0,
              angle: 35,
              penumbra: 0.5
            }
          ]
        },
        shapes: [
          {
            name: 'Tree Base Mound',
            type: 'cylinder',
            params: { radiusTop: 1.2, radiusBottom: 1.4, height: 0.12, radialSegments: 32 },
            color: '#15803d',
            roughness: 0.9,
            metalness: 0.05,
            posX: 0,
            posY: -0.06,
            posZ: 0
          },
          {
            name: 'Tree Trunk Lower',
            type: 'cylinder',
            params: { radiusTop: 0.22, radiusBottom: 0.38, height: 0.8, radialSegments: 24 },
            color: '#5c3a21',
            roughness: 0.95,
            metalness: 0.0,
            posX: 0,
            posY: 0.35,
            posZ: 0
          },
          {
            name: 'Tree Trunk Upper & Canopy Core',
            type: 'sphere',
            params: { radius: 0.65, widthSegments: 24, heightSegments: 24 },
            color: '#276738',
            roughness: 0.8,
            metalness: 0.0,
            posX: 0,
            posY: 0.95,
            posZ: 0
          },
          {
            name: 'Branch Left',
            type: 'cone',
            params: { radius: 0.18, height: 0.55, radialSegments: 16 },
            color: '#4a2e1b',
            roughness: 0.9,
            posX: -0.28,
            posY: 0.65,
            posZ: 0.05,
            rotZ: 45
          },
          {
            name: 'Branch Right',
            type: 'cone',
            params: { radius: 0.16, height: 0.5, radialSegments: 16 },
            color: '#4a2e1b',
            roughness: 0.9,
            posX: 0.28,
            posY: 0.7,
            posZ: -0.05,
            rotZ: -40
          }
        ],
        scatterLayers: [
          {
            name: 'Canopy Foliage Leaves',
            prototype: 'leaf',
            target: 'Tree Trunk Upper & Canopy Core',
            count: 450,
            minScale: 0.8,
            maxScale: 1.5,
            color: '#4ade80',
            colorVariation: 0.3,
            roughness: 0.6,
            normalAlign: true,
            normalOffset: 0.008,
            randomRotation: 60,
            seed: 142
          },
          {
            name: 'Ground Wild Sprouts',
            prototype: 'grass',
            target: 'Tree Base Mound',
            count: 320,
            minScale: 0.6,
            maxScale: 1.2,
            color: '#22c55e',
            colorVariation: 0.25,
            roughness: 0.85,
            normalAlign: true,
            normalOffset: 0.004,
            randomRotation: 30,
            seed: 88
          },
          {
            name: 'Forest Pebbles',
            prototype: 'pebble',
            target: 'Tree Base Mound',
            count: 80,
            minScale: 0.5,
            maxScale: 1.1,
            color: '#94a3b8',
            colorVariation: 0.4,
            roughness: 0.9,
            normalAlign: true,
            normalOffset: 0.006,
            seed: 314
          }
        ],
        particles: {
          enabled: true,
          preset: 'mystic-fireflies',
          count: 150,
          size: 0.035,
          color: '#fef08a',
          colorSecondary: '#86efac',
          speed: 0.6,
          direction: 'float'
        }
      }
    }
  },
  {
    id: 'cyberpunk_shrine',
    name: '🏙️ Cyberpunk Hologram & Neon Shrine',
    description: 'Futuristic pedestal, crystal scatter shards, 3D neon typography, cyber grid particles, and dual-tone neon lighting.',
    payload: {
      ar_scene: {
        metadata: {
          name: 'Cyberpunk Holographic Shrine',
          description: 'High-tech display with metallic pedestal, glowing 3D text, crystal shards, and dual neon lighting.'
        },
        scene: {
          ambientColor: '#0f172a',
          ambientIntensity: 0.8
        },
        transform: {
          scale: 0.4,
          posX: 0,
          posY: 0,
          posZ: 0,
          rotX: 90,
          rotY: 0,
          rotZ: 0
        },
        lighting: {
          ambientColor: '#1e1b4b',
          ambientIntensity: 0.9,
          dir1Color: '#06b6d4',
          dir1Intensity: 3.5,
          dir1Position: '2 3 2',
          dir2Color: '#ec4899',
          dir2Intensity: 3.0,
          dir2Position: '-2 2 -1',
          customLights: [
            {
              name: 'Cyan Neon Spot',
              type: 'spot',
              color: '#06b6d4',
              intensity: 5.0,
              posX: 1.5,
              posY: 2.0,
              posZ: 1.0,
              targetX: 0,
              targetY: 0.3,
              targetZ: 0,
              angle: 40
            },
            {
              name: 'Magenta Rim Light',
              type: 'point',
              color: '#f43f5e',
              intensity: 4.0,
              posX: -1.2,
              posY: 1.2,
              posZ: -0.8
            }
          ]
        },
        shapes: [
          {
            name: 'Cyber Base Octagon',
            type: 'cylinder',
            params: { radiusTop: 1.1, radiusBottom: 1.25, height: 0.15, radialSegments: 8 },
            color: '#0f172a',
            roughness: 0.2,
            metalness: 0.95,
            emissive: '#06b6d4',
            emissiveIntensity: 0.25,
            posX: 0,
            posY: -0.08,
            posZ: 0
          },
          {
            name: 'Levitating Core Ring',
            type: 'torus',
            params: { radius: 0.75, tube: 0.08, radialSegments: 16, tubularSegments: 48 },
            color: '#38bdf8',
            roughness: 0.1,
            metalness: 0.9,
            emissive: '#0284c7',
            emissiveIntensity: 1.2,
            posX: 0,
            posY: 0.45,
            posZ: 0,
            rotX: 90
          }
        ],
        scatterLayers: [
          {
            name: 'Cyber Crystal Shards',
            prototype: 'crystal',
            target: 'Cyber Base Octagon',
            count: 90,
            minScale: 0.7,
            maxScale: 1.6,
            color: '#38bdf8',
            colorVariation: 0.3,
            roughness: 0.15,
            metalness: 0.85,
            normalAlign: true,
            normalOffset: 0.01,
            seed: 777
          }
        ],
        text3d: [
          {
            name: 'Title Text',
            text: 'STAR weAR',
            fontFamily: 'helvetiker_bold',
            size: 0.28,
            depth: 0.06,
            color: '#38bdf8',
            emissive: '#0284c7',
            emissiveIntensity: 1.5,
            metalness: 0.8,
            roughness: 0.15,
            posX: 0,
            posY: 0.85,
            posZ: 0
          },
          {
            name: 'Subtitle Subtext',
            text: 'FUTURE REALITY',
            fontFamily: 'optimer_bold',
            size: 0.12,
            depth: 0.03,
            color: '#f43f5e',
            emissive: '#be123c',
            emissiveIntensity: 1.2,
            posX: 0,
            posY: 0.62,
            posZ: 0.02
          }
        ],
        particles: {
          enabled: true,
          preset: 'cyber-matrix',
          count: 280,
          size: 0.04,
          color: '#38bdf8',
          colorSecondary: '#ec4899',
          speed: 1.2,
          direction: 'up'
        }
      }
    }
  },
  {
    id: 'ethereal_portal',
    name: '🌀 Ethereal AR Portal Gateway',
    description: '3D AR doorway into a cosmic nebula with floating runes, crystal scatter, and cosmic stardust.',
    payload: {
      ar_scene: {
        metadata: {
          name: 'Ethereal Cosmic Portal Gateway',
          description: 'A glowing AR portal doorway into another dimension with atmospheric effects.'
        },
        scene: {
          ambientColor: '#09090b',
          ambientIntensity: 0.7
        },
        transform: {
          scale: 0.45,
          posX: 0,
          posY: 0,
          posZ: 0,
          rotX: 90,
          rotY: 0,
          rotZ: 0
        },
        portal: {
          enabled: true,
          preset: 'cosmic-nebula',
          shape: 'arch',
          width: 1.2,
          height: 2.0,
          depth: 4.0,
          frameColor: '#c084fc',
          frameEmissive: '#9333ea',
          frameEmissiveIntensity: 2.0,
          frameGlow: true,
          floatingText: 'ENTER VOID',
          textColor: '#e9d5ff',
          particles: 'stars',
          particleCount: 220,
          particleColor: '#c084fc'
        },
        shapes: [
          {
            name: 'Portal Dais',
            type: 'cylinder',
            params: { radiusTop: 1.3, radiusBottom: 1.45, height: 0.1, radialSegments: 32 },
            color: '#18181b',
            roughness: 0.4,
            metalness: 0.8,
            posX: 0,
            posY: -0.05,
            posZ: 0
          }
        ],
        scatterLayers: [
          {
            name: 'Void Crystals',
            prototype: 'crystal',
            target: 'Portal Dais',
            count: 70,
            minScale: 0.8,
            maxScale: 1.8,
            color: '#c084fc',
            colorVariation: 0.35,
            roughness: 0.2,
            metalness: 0.8,
            normalAlign: true,
            normalOffset: 0.01,
            seed: 99
          }
        ],
        particles: {
          enabled: true,
          preset: 'cosmic-stardust',
          count: 240,
          size: 0.045,
          color: '#c084fc',
          colorSecondary: '#38bdf8',
          speed: 0.8,
          direction: 'float'
        }
      }
    }
  },
  {
    id: 'unified_40_emblem',
    name: '🛡️ Unified 40 Cross-Sword Emblem (v1.1 Advanced)',
    description: 'Single-mesh solid vectorExtrude emblem with SVG bezier curves, interior cutouts (holes), sharp chamfer bevels, honeycomb pattern, and studio-chrome environment reflections.',
    payload: {
      ar_scene: {
        metadata: {
          name: 'Unified 40 Cross-Sword Emblem',
          version: '1.1.0',
          description: 'Single-piece emblem using vectorExtrude, svgPath, interior cutouts (holes), preserveOrigin: true, bevelSegments: 2, and studio-chrome reflection environment.'
        },
        scene: {
          ambientColor: '#ffffff',
          ambientIntensity: 1.4,
          envPreset: 'studio-chrome',
          envIntensity: 1.2,
          exposure: 1.15
        },
        transform: {
          scale: 0.5,
          posX: 0,
          posY: 0,
          posZ: 0,
          rotX: 90,
          rotY: 0,
          rotZ: 0
        },
        lighting: {
          ambientColor: '#ffffff',
          ambientIntensity: 1.2,
          dir1Color: '#ffffff',
          dir1Intensity: 2.8,
          dir1Position: '2 4 3',
          dir2Color: '#93c5fd',
          dir2Intensity: 1.5,
          dir2Position: '-2 1 -2',
          rimColor: '#60a5fa',
          rimIntensity: 1.2,
          rimPosition: '0 3 -3'
        },
        shapes: [
          {
            id: 'emblem_40_unified',
            name: 'Unified 40 Cross-Sword Emblem',
            type: 'vectorExtrude',
            preserveOrigin: true,
            params: {
              preserveOrigin: true,
              svgPath: 'M -0.70 0.95 L -0.02 1.00 L 0.68 0.96 C 0.92 0.55 0.85 -0.35 0.18 -0.82 L -0.04 -0.92 L -0.15 -2.18 L -0.26 -0.05 L -0.81 -0.16 C -0.94 0.25 -0.88 0.68 -0.70 0.95 Z',
              holes: [
                [[-0.28, 0.82], [-0.28, 0.04], [-0.62, -0.02], [-0.52, 0.48]],
                [[0.18, 0.68], [0.55, 0.52], [0.58, -0.15], [0.18, -0.52]]
              ],
              depth: 0.12,
              bevelEnabled: true,
              bevelThickness: 0.02,
              bevelSize: 0.015,
              bevelSegments: 2,
              pattern: 'honeycomb',
              patternScale: 12.0,
              patternColor: '#1e293b',
              patternOpacity: 0.5
            },
            color: '#ffffff',
            metalness: 0.95,
            roughness: 0.08,
            posX: 0,
            posY: 0,
            posZ: 0
          }
        ]
      }
    }
  },
  {
    id: 'revolved_greek_vase',
    name: '🏺 Classical Amphora Vase (vectorRevolve)',
    description: 'Rotational 360-degree lathe solid around Y-axis using smooth Bezier contour points, polished terracotta finish, and studio lighting.',
    payload: {
      ar_scene: {
        metadata: {
          name: 'Classical Greek Amphora Vase',
          version: '1.1.0',
          description: 'Recreated with vectorRevolve around Y-axis using a smooth 2D silhouette contour.'
        },
        scene: {
          ambientColor: '#ffffff',
          ambientIntensity: 1.2,
          envPreset: 'studio-chrome',
          envIntensity: 0.8
        },
        transform: {
          scale: 0.5,
          posX: 0,
          posY: 0,
          posZ: 0,
          rotX: 90,
          rotY: 0,
          rotZ: 0
        },
        lighting: {
          ambientColor: '#ffffff',
          ambientIntensity: 1.2,
          dir1Color: '#fff7ed',
          dir1Intensity: 2.5,
          dir1Position: '2 4 3',
          dir2Color: '#93c5fd',
          dir2Intensity: 1.0,
          dir2Position: '-2 1 -2'
        },
        shapes: [
          {
            id: 'greek_amphora_body',
            name: 'Amphora Vase Body',
            type: 'vectorRevolve',
            params: {
              revolveAxis: 'Y',
              revolveAngle: 360,
              revolveSegments: 48,
              axisOffset: 0.0,
              capEnds: true,
              preserveOrigin: true,
              points: [
                { x: 0.08, y: -0.65 },
                { x: 0.32, y: -0.58, handleIn: { x: -0.08, y: -0.02 }, handleOut: { x: 0, y: 0.15 } },
                { x: 0.12, y: -0.38, handleIn: { x: 0.08, y: -0.08 }, handleOut: { x: 0, y: 0.18 } },
                { x: 0.45, y: -0.05, handleIn: { x: -0.1, y: -0.22 }, handleOut: { x: 0, y: 0.22 } },
                { x: 0.15, y: 0.35, handleIn: { x: 0.12, y: -0.1 }, handleOut: { x: 0, y: 0.12 } },
                { x: 0.22, y: 0.65, handleIn: { x: -0.05, y: -0.1 }, handleOut: null },
                { x: 0.18, y: 0.65 },
                { x: 0.10, y: 0.38, handleIn: { x: 0, y: 0.1 }, handleOut: { x: 0.08, y: -0.08 } },
                { x: 0.38, y: -0.05, handleIn: { x: 0, y: 0.2 }, handleOut: { x: -0.08, y: -0.18 } },
                { x: 0.08, y: -0.35, handleIn: { x: 0, y: 0.1 }, handleOut: { x: 0.05, y: -0.08 } },
                { x: 0.08, y: -0.60 }
              ]
            },
            color: '#c2410c',
            roughness: 0.25,
            metalness: 0.1,
            posX: 0,
            posY: 0,
            posZ: 0
          }
        ]
      }
    }
  },
  {
    id: 'inflated_plush_badge',
    name: '🎈 Volumetric Inflated Heart Badge (vectorInflate)',
    description: 'Dual-sided volumetric organic puff with pillowed curvature profile, Laplacian mesh smoothing, and satin sheen.',
    payload: {
      ar_scene: {
        metadata: {
          name: 'Volumetric Inflated Heart Badge',
          version: '1.1.0',
          description: 'Recreated using vectorInflate with pillowed curvature profile and Laplacian mesh smoothing.'
        },
        scene: {
          ambientColor: '#ffffff',
          ambientIntensity: 1.4,
          envPreset: 'sunset',
          envIntensity: 1.2
        },
        transform: {
          scale: 0.5,
          posX: 0,
          posY: 0,
          posZ: 0,
          rotX: 90,
          rotY: 0,
          rotZ: 0
        },
        lighting: {
          ambientColor: '#ffffff',
          ambientIntensity: 1.3,
          dir1Color: '#fef08a',
          dir1Intensity: 2.8,
          dir1Position: '2 3 2'
        },
        shapes: [
          {
            id: 'heart_inflated_cushion',
            name: 'Inflated Heart Cushion',
            type: 'vectorInflate',
            params: {
              preserveOrigin: true,
              depth: 0.35,
              curvatureProfile: 'pillowed',
              symmetric: true,
              smoothPasses: 3,
              resolution: 32,
              rimDepth: 0.04,
              connectEdges: true,
              points: [
                { x: 0.0, y: 0.35 },
                { x: 0.32, y: 0.65, handleIn: { x: -0.15, y: -0.05 }, handleOut: { x: 0.15, y: 0.05 } },
                { x: 0.65, y: 0.38, handleIn: { x: 0.05, y: 0.15 }, handleOut: { x: -0.05, y: -0.15 } },
                { x: 0.48, y: -0.15, handleIn: { x: 0.12, y: 0.15 }, handleOut: { x: -0.12, y: -0.15 } },
                { x: 0.0, y: -0.65, handleIn: { x: 0.15, y: 0.18 }, handleOut: { x: -0.15, y: 0.18 } },
                { x: -0.48, y: -0.15, handleIn: { x: 0.12, y: -0.15 }, handleOut: { x: -0.12, y: 0.15 } },
                { x: -0.65, y: 0.38, handleIn: { x: 0.05, y: -0.15 }, handleOut: { x: -0.05, y: 0.15 } },
                { x: -0.32, y: 0.65, handleIn: { x: -0.15, y: 0.05 }, handleOut: { x: 0.15, y: -0.05 } }
              ]
            },
            color: '#f43f5e',
            roughness: 0.35,
            metalness: 0.15,
            posX: 0,
            posY: 0,
            posZ: 0
          }
        ]
      }
    }
  },
  {
    id: 'swept_nautilus_horn',
    name: '🎷 Coiled Spiral Horn (vectorSweep)',
    description: 'Bishop parallel transport loft along a 3D helical spiral spine with continuous rotational twist and tapering cross-section.',
    payload: {
      ar_scene: {
        metadata: {
          name: 'Coiled Spiral Horn',
          version: '1.1.0',
          description: 'Recreated using vectorSweep along a 3D helix guide spine with taper and twist.'
        },
        scene: {
          ambientColor: '#ffffff',
          ambientIntensity: 1.3,
          envPreset: 'studio-chrome',
          envIntensity: 1.5
        },
        transform: {
          scale: 0.45,
          posX: 0,
          posY: 0,
          posZ: 0,
          rotX: 90,
          rotY: 0,
          rotZ: 0
        },
        lighting: {
          ambientColor: '#ffffff',
          ambientIntensity: 1.2,
          dir1Color: '#ffffff',
          dir1Intensity: 3.0,
          dir1Position: '2 4 3'
        },
        shapes: [
          {
            id: 'spiral_horn_mesh',
            name: 'Spiral Nautilus Horn',
            type: 'vectorSweep',
            params: {
              preserveOrigin: true,
              spineType: 'helix',
              spineLength: 2.2,
              spineCurvature: 0.8,
              spineTwist: 540,
              spineSteps: 48,
              scaleStart: 1.2,
              scaleEnd: 0.15,
              scaleProfile: 'ease_out',
              capEnds: true,
              points: [
                { x: 0.0, y: 0.22 },
                { x: 0.22, y: 0.0 },
                { x: 0.0, y: -0.22 },
                { x: -0.22, y: 0.0 }
              ]
            },
            color: '#fbbf24',
            roughness: 0.12,
            metalness: 0.92,
            posX: 0,
            posY: 0,
            posZ: 0
          }
        ]
      }
    }
  },
  {
    id: 'v12_designer_badge',
    name: '🎖️ Designer Enamel Seal (v1.2 Feature Showcase)',
    description: 'Showcases Dual-Material Cap/Bevel Shading (chrome-rimmed black enamel), Arched 3D Typography (curveRadius + angular span), and Gingham fabric plaque with patternSecondaryColor.',
    payload: {
      ar_scene: {
        metadata: {
          name: 'Designer Enamel Seal & Arched Typography',
          version: '1.2.0',
          description: 'Demonstrating dual-material bevel shading, arched text typography, and gingham woven pattern.'
        },
        scene: {
          ambientColor: '#ffffff',
          ambientIntensity: 1.4,
          envPreset: 'studio-chrome',
          envIntensity: 1.5,
          exposure: 1.15
        },
        transform: {
          scale: 0.5,
          posX: 0,
          posY: 0,
          posZ: 0,
          rotX: 90,
          rotY: 0,
          rotZ: 0
        },
        lighting: {
          ambientColor: '#ffffff',
          ambientIntensity: 1.2,
          dir1Color: '#ffffff',
          dir1Intensity: 2.8,
          dir1Position: '2 4 3',
          dir2Color: '#93c5fd',
          dir2Intensity: 1.2,
          dir2Position: '-2 1 -2',
          rimColor: '#cbd5e1',
          rimIntensity: 1.5,
          rimPosition: '0 3 -3'
        },
        shapes: [
          {
            id: 'gingham_backing_plaque',
            name: 'Gingham Fabric Plaque',
            type: 'cylinder',
            params: {
              radiusTop: 0.95,
              radiusBottom: 0.95,
              height: 0.04,
              radialSegments: 48,
              pattern: 'gingham',
              patternScale: 18.0,
              patternColor: '#f43f5e',
              patternSecondaryColor: '#9f1239',
              patternOpacity: 0.85
            },
            color: '#ffffff',
            roughness: 0.85,
            metalness: 0.05,
            posX: 0,
            posY: -0.04,
            posZ: 0
          },
          {
            id: 'custom_enamel_bezel',
            name: 'Custom Enamel Bezel',
            type: 'vectorExtrude',
            preserveOrigin: true,
            params: {
              preserveOrigin: true,
              svgPath: 'M 0 0.85 C 0.47 0.85 0.85 0.47 0.85 0 C 0.85 -0.47 0.47 -0.85 0 -0.85 C -0.47 -0.85 -0.85 -0.47 -0.85 0 C -0.85 0.47 -0.47 0.85 0 0.85 Z',
              holes: [
                [[0, 0.42], [0.42, 0], [0, -0.42], [-0.42, 0]]
              ],
              depth: 0.08,
              curveSegments: 48,
              bevelEnabled: true,
              bevelThickness: 0.015,
              bevelSize: 0.012,
              bevelSegments: 3,
              bevelColor: '#e2e8f0',
              bevelMetalness: 0.95,
              bevelRoughness: 0.1
            },
            color: '#09090b',
            metalness: 0.35,
            roughness: 0.12,
            bevelColor: '#e2e8f0',
            bevelMetalness: 0.95,
            bevelRoughness: 0.1,
            posX: 0,
            posY: 0,
            posZ: 0
          }
        ],
        text3d: [
          {
            id: 'arched_header_text',
            name: 'Arched Header',
            text: 'WHERE EVERYDAY IS',
            fontFamily: 'helvetiker_bold',
            size: 0.095,
            depth: 0.03,
            curveRadius: 0.62,
            startAngle: -55,
            endAngle: 55,
            bevelEnabled: true,
            bevelThickness: 0.008,
            bevelSize: 0.006,
            color: '#18181b',
            metalness: 0.9,
            roughness: 0.12,
            posX: 0,
            posY: 0.06,
            posZ: 0
          },
          {
            id: 'center_badge_title',
            name: 'Center Badge Title',
            text: 'STAR weAR',
            fontFamily: 'optimer_bold',
            size: 0.09,
            depth: 0.035,
            bevelEnabled: true,
            bevelThickness: 0.008,
            bevelSize: 0.006,
            color: '#f59e0b',
            metalness: 0.95,
            roughness: 0.15,
            emissive: '#78350f',
            emissiveIntensity: 0.3,
            posX: 0,
            posY: -0.02,
            posZ: 0
          }
        ]
      }
    }
  },
  {
    id: 'diagram_frustum_showcase',
    name: '🏛️ Diagram Showcase: Frustum with Circular Cap (Views 1–4)',
    description: 'Showcases all 4 stages from the user diagram: Cube base -> Poke Face (View 2) -> Raise Peak (View 3) -> Expand Vertex into Circular Face (View 4.a & 4.b) with corner radiating diagonals.',
    payload: {
      ar_scene: {
        metadata: {
          name: 'Diagram Frustum & Circular Cap Showcase',
          version: '1.3.0',
          description: 'Procedurally generated sub-element mesh following Views 1, 2, 3, and 4.'
        },
        scene: {
          ambientColor: '#ffffff',
          ambientIntensity: 1.4,
          envPreset: 'studio-chrome',
          envIntensity: 1.5,
          exposure: 1.15
        },
        transform: {
          scale: 0.5,
          posX: 0,
          posY: 0,
          posZ: 0,
          rotX: 90,
          rotY: 0,
          rotZ: 0
        },
        lighting: {
          ambientColor: '#ffffff',
          ambientIntensity: 1.2,
          dir1Color: '#ffffff',
          dir1Intensity: 3.0,
          dir1Position: '2 4 3',
          dir2Color: '#38bdf8',
          dir2Intensity: 1.5,
          dir2Position: '-2 1 -2',
          rimColor: '#f59e0b',
          rimIntensity: 1.8,
          rimPosition: '0 3 -3'
        },
        shapes: [
          {
            id: 'diagram_frustum_shape',
            name: 'Peaked Frustum with Circular Cap',
            type: 'box',
            params: {
              width: 1.2,
              height: 0.9,
              depth: 1.2,
              pattern: 'brushed-metal',
              patternScale: 6.0,
              patternColor: '#0369a1',
              patternOpacity: 0.4
            },
            topologyOperations: [
              {
                op: 'pokeFace',
                face: 'top',
                height: 0.55
              },
              {
                op: 'expandVertexToCircle',
                vertex: 'last',
                radius: 0.32,
                segments: 16,
                heightOffset: 0.05
              }
            ],
            color: '#0284c7',
            roughness: 0.22,
            metalness: 0.75,
            bevelColor: '#fbbf24',
            bevelMetalness: 0.9,
            bevelRoughness: 0.1,
            posX: 0,
            posY: 0.45,
            posZ: 0
          },
          {
            id: 'pedestal_base',
            name: 'Hexagonal Plinth',
            type: 'cylinder',
            params: {
              radiusTop: 1.1,
              radiusBottom: 1.2,
              height: 0.1,
              radialSegments: 6
            },
            color: '#0f172a',
            roughness: 0.8,
            metalness: 0.3,
            posX: 0,
            posY: -0.05,
            posZ: 0
          }
        ],
        text3d: [
          {
            id: 'diagram_banner',
            name: 'Diagram Stage Banner',
            text: 'CIRCULAR FRUSTUM',
            fontFamily: 'helvetiker_bold',
            size: 0.09,
            depth: 0.03,
            curveRadius: 0.8,
            color: '#fbbf24',
            metalness: 0.9,
            roughness: 0.15,
            emissive: '#d97706',
            emissiveIntensity: 0.4,
            posX: 0,
            posY: 0.05,
            posZ: 0.65
          }
        ],
        particles: {
          enabled: true,
          preset: 'golden-sparkles',
          count: 120,
          size: 0.03,
          color: '#fbbf24',
          speed: 0.8
        }
      }
    }
  },
  {
    id: 'svg_cyber_insignia',
    name: '⚡ Multi-Path Vector SVG Cyber Crest',
    description: 'Direct embedded SVG code converted into 3D geometry with beveling, metallic dual-tone shading, and glowing typography.',
    payload: {
      ar_scene: {
        metadata: {
          name: 'Vector SVG Cyber Crest',
          version: '1.3.0',
          description: 'Demonstrating inline SVG vector XML code ingestion and 3D extrusion.'
        },
        scene: {
          ambientColor: '#0f172a',
          ambientIntensity: 0.9,
          envPreset: 'cyber',
          envIntensity: 1.4
        },
        transform: {
          scale: 0.5,
          posX: 0,
          posY: 0,
          posZ: 0,
          rotX: 90,
          rotY: 0,
          rotZ: 0
        },
        lighting: {
          ambientColor: '#1e1b4b',
          ambientIntensity: 1.0,
          dir1Color: '#38bdf8',
          dir1Intensity: 3.2,
          dir1Position: '2 3 2',
          dir2Color: '#ec4899',
          dir2Intensity: 2.5,
          dir2Position: '-2 1 -2'
        },
        shapes: [
          {
            id: 'svg_shield_emblem',
            name: 'SVG Cyber Shield Emblem',
            type: 'svg',
            svgCode: '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><path d="M50 5 L85 20 C85 60 50 95 50 95 C50 95 15 60 15 20 Z" fill="#38bdf8"/></svg>',
            params: {
              depth: 0.14,
              targetSize: 1.1,
              autoScale: true,
              bevelEnabled: true,
              bevelThickness: 0.02,
              bevelSize: 0.015,
              bevelSegments: 3,
              curveSegments: 32,
              invertY: true,
              bevelColor: '#38bdf8',
              bevelMetalness: 0.95,
              bevelRoughness: 0.1
            },
            color: '#0f172a',
            roughness: 0.25,
            metalness: 0.85,
            bevelColor: '#38bdf8',
            bevelMetalness: 0.95,
            bevelRoughness: 0.1,
            posX: 0,
            posY: 0,
            posZ: 0
          },
          {
            id: 'svg_bolt_core',
            name: 'SVG Lightning Core',
            type: 'svg',
            svgCode: '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><polygon points="55,5 15,55 45,55 35,95 85,45 55,45" fill="#f59e0b"/></svg>',
            params: {
              depth: 0.08,
              targetSize: 0.65,
              autoScale: true,
              bevelEnabled: true,
              bevelThickness: 0.015,
              bevelSize: 0.01,
              bevelSegments: 2,
              invertY: true
            },
            color: '#fbbf24',
            emissive: '#d97706',
            emissiveIntensity: 0.5,
            roughness: 0.15,
            metalness: 0.9,
            posX: 0,
            posY: 0.08,
            posZ: 0
          }
        ],
        text3d: [
          {
            id: 'svg_crest_text',
            name: 'SVG Crest Label',
            text: 'STAR weAR VECTOR',
            fontFamily: 'helvetiker_bold',
            size: 0.075,
            depth: 0.025,
            curveRadius: 0.6,
            startAngle: -45,
            endAngle: 45,
            color: '#38bdf8',
            emissive: '#0284c7',
            emissiveIntensity: 0.4,
            metalness: 0.8,
            roughness: 0.2,
            posX: 0,
            posY: -0.15,
            posZ: 0.08
          }
        ],
        particles: {
          enabled: true,
          preset: 'cyber-matrix',
          count: 140,
          size: 0.035,
          color: '#38bdf8',
          colorSecondary: '#ec4899'
        }
      }
    }
  }
];
