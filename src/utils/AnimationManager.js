/**
 * AnimationManager.js
 *
 * Headless, decoupled Three.js Animation Engine for Star weAR Studio (ARTest)
 * and Live WebAR Marker Experiences (ARExperience).
 *
 * Wraps Three.js native AnimationMixer, AnimationClip, AnimationAction, and
 * KeyframeTrack classes while maintaining cross-bundle compatibility between
 * standard `three` and `AFRAME.THREE` (`super-three`).
 */

import * as THREE from 'three';
import { sampleRigPresetTracks, getRigPresetById } from '../rigging/rigAnimationPresets.js';

export const ANIMATION_LOOP_MODES = [
  { id: 'repeat', label: 'Loop Repeat', icon: 'repeat' },
  { id: 'once', label: 'Play Once', icon: 'trending_flat' },
  { id: 'pingpong', label: 'Ping-Pong', icon: 'sync_alt' }
];

export const INTERPOLATION_MODES = [
  { id: 'linear', label: 'Linear (SLERP)' },
  { id: 'smooth', label: 'Smooth (Ease)' },
  { id: 'step', label: 'Step (Discrete)' }
];

export const RIG_BONE_MASK_PRESETS = [
  { id: 'all', label: 'Full Body', shortLabel: 'Full', icon: 'accessibility_new', description: 'Animate every bone in the rig' },
  { id: 'upper', label: 'Upper Body', shortLabel: 'Upper', icon: 'person', description: 'Spine, chest, arms & head (great layered over Walk/Run)' },
  { id: 'lower', label: 'Lower Body', shortLabel: 'Lower', icon: 'directions_walk', description: 'Root, hips/pelvis, legs & feet' },
  { id: 'arms', label: 'Arms Only', shortLabel: 'Arms', icon: 'waving_hand', description: 'Shoulders, arms, forearms & hands' },
  { id: 'head', label: 'Head & Neck', shortLabel: 'Head', icon: 'face', description: 'Neck, head, jaw, ears & beak' },
  { id: 'wings_tail', label: 'Wings / Tail', shortLabel: 'Wings/Tail', icon: 'flutter_dash', description: 'Wings & tail bone chains' }
];

export function doesBoneMatchMask(trackName = '', maskId = 'all') {
  if (!maskId || maskId === 'all') return true;
  const bonePart = String(trackName || '').split('.')[0].replace(/_(L|R)$/i, '');
  if (maskId === 'upper') {
    return /^(Spine|Spine1|Chest|Neck|Neck1|Head|Jaw|Ear|Beak|Shoulder|UpperArm|Forearm|Hand|Fingers|Thumb|Index|Middle|Ring|Pinky|Wing|Scapula)/i.test(bonePart);
  }
  if (maskId === 'lower') {
    return /^(Root|Hips|Pelvis|Thigh|Shin|Foot|Toe|Talons|FrontUpperLeg|FrontLowerLeg|FrontAnkle|FrontPaw|HindThigh|HindShin|HindHock|HindPaw|Tail)/i.test(bonePart);
  }
  if (maskId === 'arms') {
    return /^(Shoulder|UpperArm|Forearm|Hand|Fingers|Thumb|Index|Middle|Ring|Pinky)/i.test(bonePart);
  }
  if (maskId === 'head') {
    return /^(Neck|Neck1|Head|Jaw|Ear|Beak)/i.test(bonePart);
  }
  if (maskId === 'wings_tail') {
    return /^(Wing|Tail)/i.test(bonePart);
  }
  return true;
}

/**
 * Generates Hermite smoothstep-eased SLERP sub-samples on a QuaternionKeyframeTrack
 * so rig bone rotations support genuine Smooth (Ease In/Out) interpolation without
 * modifying the user's underlying keyframes.
 */
function buildSmoothQuaternionTrack(track, T) {
  if (!track || !track.times || track.times.length < 2) return track;
  const n = track.times.length;
  const SUB = 4;
  const outTimes = [];
  const outVals = [];
  const qA = new T.Quaternion();
  const qB = new T.Quaternion();
  const qTmp = new T.Quaternion();

  for (let i = 0; i < n - 1; i++) {
    const t0 = track.times[i];
    const t1 = track.times[i + 1];
    qA.set(track.values[i * 4], track.values[i * 4 + 1], track.values[i * 4 + 2], track.values[i * 4 + 3]);
    qB.set(track.values[(i + 1) * 4], track.values[(i + 1) * 4 + 1], track.values[(i + 1) * 4 + 2], track.values[(i + 1) * 4 + 3]);
    const steps = i === n - 2 ? SUB : SUB - 1;
    for (let s = 0; s <= steps; s++) {
      const f = s / SUB;
      const eased = f * f * (3 - 2 * f); // smoothstep cubic ease-in-out
      qTmp.copy(qA).slerp(qB, eased).normalize();
      outTimes.push(t0 + (t1 - t0) * f);
      outVals.push(qTmp.x, qTmp.y, qTmp.z, qTmp.w);
    }
  }
  return new T.QuaternionKeyframeTrack(track.name, new Float32Array(outTimes), new Float32Array(outVals), T.InterpolateLinear);
}

/**
 * Converts a track into rest-pose-relative additive deltas so Three.js AdditiveAnimationBlendMode
 * layers cleanly on top of base clips (e.g., Wave/Nod/Breathe layered over Walk/Run).
 */
function buildAdditiveRuntimeTrack(track, entry, T) {
  if (!track || !track.times || track.times.length === 0) return track;
  const n = track.times.length;
  const valType = String(track.ValueTypeName || '').toLowerCase();
  const dotIdx = track.name.lastIndexOf('.');
  const nodeName = dotIdx > 0 ? track.name.slice(0, dotIdx) : '';
  const prop = dotIdx >= 0 ? track.name.slice(dotIdx + 1) : track.name;

  if (valType.includes('quaternion')) {
    let restQ = new T.Quaternion(0, 0, 0, 1);
    if (entry.type === 'armature' && nodeName && entry.object?.getObjectByName) {
      const bone = entry.object.getObjectByName(nodeName);
      const rq = bone?.userData?.restQuaternion;
      if (Array.isArray(rq)) restQ.set(rq[0], rq[1], rq[2], rq[3]);
    } else if (entry.restPose?.quaternion) {
      const rq = entry.restPose.quaternion;
      restQ.set(rq[0], rq[1], rq[2], rq[3]);
    } else {
      restQ.set(track.values[0], track.values[1], track.values[2], track.values[3]);
    }
    const invRest = restQ.clone().invert();
    const kq = new T.Quaternion();
    const dq = new T.Quaternion();
    const newVals = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      kq.set(track.values[i * 4], track.values[i * 4 + 1], track.values[i * 4 + 2], track.values[i * 4 + 3]);
      dq.copy(invRest).multiply(kq).normalize();
      // Keep hemisphere continuity across samples
      if (i > 0) {
        const dot =
          newVals[(i - 1) * 4] * dq.x +
          newVals[(i - 1) * 4 + 1] * dq.y +
          newVals[(i - 1) * 4 + 2] * dq.z +
          newVals[(i - 1) * 4 + 3] * dq.w;
        if (dot < 0) dq.set(-dq.x, -dq.y, -dq.z, -dq.w);
      }
      newVals[i * 4] = dq.x;
      newVals[i * 4 + 1] = dq.y;
      newVals[i * 4 + 2] = dq.z;
      newVals[i * 4 + 3] = dq.w;
    }
    return new T.QuaternionKeyframeTrack(track.name, Float32Array.from(track.times), newVals, track.getInterpolation());
  }

  if (valType.includes('vector')) {
    let rx = track.values[0];
    let ry = track.values[1];
    let rz = track.values[2];
    if (entry.type === 'armature' && nodeName && entry.object?.getObjectByName && prop === 'position') {
      const bone = entry.object.getObjectByName(nodeName);
      const rp = bone?.userData?.restPosition;
      if (Array.isArray(rp)) { rx = rp[0]; ry = rp[1]; rz = rp[2]; }
    } else if (prop === 'position' && entry.restPose?.position) {
      [rx, ry, rz] = entry.restPose.position;
    } else if (prop === 'scale' && entry.restPose?.scale) {
      [rx, ry, rz] = entry.restPose.scale;
    }
    const newVals = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      newVals[i * 3] = track.values[i * 3] - rx;
      newVals[i * 3 + 1] = track.values[i * 3 + 1] - ry;
      newVals[i * 3 + 2] = track.values[i * 3 + 2] - rz;
    }
    return new T.VectorKeyframeTrack(track.name, Float32Array.from(track.times), newVals, track.getInterpolation());
  }

  return track;
}

function smoothstep01(x) {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

/**
 * Computes a clip's effective envelope weight at `globalTime` accounting for
 * optional sequence scheduling (`startOffset`, `endTime`, `fadeIn`, `fadeOut`).
 */
function computeClipEnvelopeWeight(rec, globalTime) {
  const baseW = Number(rec.weight ?? 1.0);
  if (baseW <= 0) return 0;
  const start = Math.max(0, Number(rec.startOffset) || 0);
  const hasEnd = rec.endTime !== null && rec.endTime !== undefined && Number.isFinite(Number(rec.endTime));
  const end = hasEnd ? Number(rec.endTime) : Infinity;
  const fadeIn = Math.max(0, Number(rec.fadeIn) || 0);
  const fadeOut = Math.max(0, Number(rec.fadeOut) || 0);

  if (start <= 0 && !hasEnd && fadeIn <= 0 && fadeOut <= 0) {
    return baseW;
  }
  if (globalTime < start - 1e-4 || globalTime > end + 1e-4) {
    return 0;
  }
  let env = 1.0;
  if (fadeIn > 1e-4 && globalTime < start + fadeIn) {
    env *= smoothstep01((globalTime - start) / fadeIn);
  }
  if (fadeOut > 1e-4 && hasEnd && globalTime > end - fadeOut) {
    env *= smoothstep01((end - globalTime) / fadeOut);
  }
  return baseW * Math.max(0, Math.min(1, env));
}

function computeLocalActionTime(rec, globalTime) {
  const start = Math.max(0, Number(rec.startOffset) || 0);
  const rawLocal = Math.max(0, (globalTime - start) * (Number(rec.timeScale ?? 1.0) || 1.0));
  const dur = Math.max(1e-4, Number(rec._runtimeClip?.duration ?? rec.duration) || 1.0);
  if (rec.loopMode === 'once') {
    return Math.min(dur, rawLocal);
  }
  if (rec.loopMode === 'pingpong') {
    const cycle = Math.floor(rawLocal / dur);
    const rem = rawLocal - cycle * dur;
    return cycle % 2 === 1 ? (dur - rem) : rem;
  }
  return rawLocal % dur;
}

export const ANIMATABLE_PROPERTIES = [
  { path: 'position', label: 'Position', type: 'vector', icon: 'open_with', color: '#38bdf8' },
  { path: 'quaternion', label: 'Rotation', type: 'quaternion', icon: 'rotate_right', color: '#c084fc' },
  { path: 'scale', label: 'Scale', type: 'vector', icon: 'zoom_out_map', color: '#34d399' },
  { path: 'visible', label: 'Visibility', type: 'boolean', icon: 'visibility', color: '#fbbf24' },
  { path: 'material.opacity', label: 'Opacity', type: 'number', icon: 'opacity', color: '#60a5fa' },
  { path: 'material.color', label: 'Base Color', type: 'color', icon: 'palette', color: '#f472b6' },
  { path: 'material.emissiveIntensity', label: 'Emissive Glow', type: 'number', icon: 'flare', color: '#fb923c' },
  { path: 'material.roughness', label: 'Roughness', type: 'number', icon: 'texture', color: '#94a3b8' },
  { path: 'intensity', label: 'Light Intensity', type: 'number', icon: 'wb_sunny', color: '#facc15', targetTypes: ['light'] },
  { path: 'color', label: 'Light Color', type: 'color', icon: 'palette', color: '#f472b6', targetTypes: ['light'] }
];

export const TARGET_TYPE_META = {
  armature: { label: 'Armature Rig', category: 'Armatures & Rigs', icon: 'accessibility_new', color: '#22d3ee' },
  group: { label: 'Group', category: 'Scene Groups', icon: 'folder_copy', color: '#fbbf24' },
  geometry: { label: 'Shape', category: 'Shapes & Geometries', icon: 'category', color: '#38bdf8' },
  text3d: { label: '3D Text', category: '3D Typography', icon: 'title', color: '#a78bfa' },
  model: { label: 'Primary Model', category: '3D Models & Parts', icon: 'view_in_ar', color: '#818cf8' },
  customModel: { label: 'External Model', category: '3D Models & Parts', icon: 'deployed_code', color: '#6366f1' },
  mesh: { label: 'Model Part', category: '3D Models & Parts', icon: 'polyline', color: '#94a3b8' },
  light: { label: 'Light', category: 'Lights', icon: 'light_mode', color: '#facc15' },
  scatterLayer: { label: 'Scatter Layer', category: 'Effects & Layers', icon: 'grain', color: '#4ade80' },
  portal: { label: 'AR Portal', category: 'Effects & Layers', icon: 'door_front', color: '#c084fc' },
  particles: { label: 'Particles', category: 'Effects & Layers', icon: 'auto_awesome', color: '#2dd4bf' },
  websiteLayer: { label: 'Web Layer', category: 'Effects & Layers', icon: 'language', color: '#60a5fa' },
  object: { label: 'Object', category: 'Scene Objects', icon: 'widgets', color: '#94a3b8' }
};

export function getAnimatablePropertiesForTarget(targetOrType) {
  const type = typeof targetOrType === 'string' ? targetOrType : (targetOrType?.type || 'object');
  const hasMaterial = typeof targetOrType === 'object' ? targetOrType?.hasMaterial !== false : true;
  if (type === 'light') {
    return ANIMATABLE_PROPERTIES.filter((p) =>
      ['position', 'quaternion', 'intensity', 'color', 'visible'].includes(p.path)
    );
  }
  return ANIMATABLE_PROPERTIES.filter((p) => {
    if (Array.isArray(p.targetTypes) && !p.targetTypes.includes(type)) return false;
    if (p.path.startsWith('material.') && !hasMaterial) return false;
    return true;
  });
}

export const QUICK_MOTION_PRESETS = [
  { id: 'float', name: 'Float / Levitate', icon: 'air', description: 'Smooth vertical hover bobbing loop' },
  { id: 'spin', name: 'Spin 360°', icon: '360', description: 'Continuous 360° Y-axis turntable rotation' },
  { id: 'pulse', name: 'Pulse / Breathe', icon: 'favorite', description: 'Gentle rhythmic scale breathing' },
  { id: 'bounce', name: 'Elastic Bounce', icon: 'sports_basketball', description: 'Lively vertical bounce with squash & stretch' },
  { id: 'swing', name: 'Pendulum Swing', icon: 'motion_photos_on', description: 'Smooth rocking tilt oscillation' },
  { id: 'popIn', name: 'Pop-In Entrance', icon: 'auto_awesome', description: 'Scale-up reveal entrance with gentle overshoot' },
  { id: 'fadeIn', name: 'Fade In', icon: 'gradient', description: 'Smooth opacity reveal from invisible to solid' }
];

const TIME_EPSILON = 0.018;

function getThreeLib(preferred) {
  if (preferred && typeof preferred.AnimationMixer === 'function') return preferred;
  if (typeof window !== 'undefined' && window.AFRAME?.THREE && typeof window.AFRAME.THREE.AnimationMixer === 'function') {
    return window.AFRAME.THREE;
  }
  return THREE;
}

function resolveLoopConstant(mode, T) {
  switch (mode) {
    case 'once':
      return T.LoopOnce;
    case 'pingpong':
      return T.LoopPingPong;
    case 'repeat':
    default:
      return T.LoopRepeat;
  }
}

function resolveInterpolationConstant(mode, T) {
  switch (mode) {
    case 'smooth':
      return T.InterpolateSmooth;
    case 'step':
    case 'discrete':
      return T.InterpolateDiscrete;
    case 'linear':
    default:
      return T.InterpolateLinear;
  }
}

function interpolationConstantToId(val, T) {
  if (val === T.InterpolateSmooth || val === THREE.InterpolateSmooth) return 'smooth';
  if (val === T.InterpolateDiscrete || val === THREE.InterpolateDiscrete) return 'step';
  return 'linear';
}

function normalizePropertyPath(rawPath) {
  const cleaned = String(rawPath || '').replace(/^\./, '');
  const matIdx = cleaned.indexOf('material.');
  if (matIdx > 0) {
    return cleaned.slice(matIdx);
  }
  return cleaned;
}

function getPropertyMeta(propertyPath) {
  const norm = normalizePropertyPath(propertyPath);
  const direct = ANIMATABLE_PROPERTIES.find((p) => p.path === norm);
  if (direct) return direct;
  if (norm.includes('morphTargetInfluences[')) {
    const match = norm.match(/morphTargetInfluences\[(\d+)\]/);
    return {
      path: norm,
      label: match ? `Morph #${match[1]}` : 'Morph Target',
      type: 'number',
      icon: 'face',
      color: '#f43f5e'
    };
  }
  const bonePropMatch = norm.match(/^([^.]+)\.(quaternion|position|scale)$/);
  if (bonePropMatch) {
    const [, nodeName, prop] = bonePropMatch;
    const prettyNode = nodeName.replace(/_(L|R)$/i, '.$1');
    if (prop === 'quaternion') {
      return { path: norm, label: `${prettyNode} Rot`, type: 'quaternion', icon: 'rotate_right', color: '#c084fc' };
    }
    if (prop === 'position') {
      return { path: norm, label: `${prettyNode} Pos`, type: 'vector', icon: 'open_with', color: '#38bdf8' };
    }
    if (prop === 'scale') {
      return { path: norm, label: `${prettyNode} Scale`, type: 'vector', icon: 'zoom_out_map', color: '#34d399' };
    }
  }
  return { path: norm, label: norm, type: 'number', icon: 'tune', color: '#94a3b8' };
}

function createTrackForType(propertyPath, times, values, type, interpMode, T) {
  const interp = resolveInterpolationConstant(interpMode, T);
  let track;
  switch (type) {
    case 'vector':
      track = new T.VectorKeyframeTrack(propertyPath, times, values, interp);
      break;
    case 'quaternion': {
      // Three.js QuaternionKeyframeTrack uses SLERP for InterpolateLinear and does not support InterpolateSmooth
      const qInterp = interp === T.InterpolateSmooth ? T.InterpolateLinear : interp;
      track = new T.QuaternionKeyframeTrack(propertyPath, times, values, qInterp);
      break;
    }
    case 'boolean':
      track = new T.BooleanKeyframeTrack(propertyPath, times, values);
      break;
    case 'color':
      track = new T.ColorKeyframeTrack(propertyPath, times, values, interp);
      break;
    case 'number':
    default:
      track = new T.NumberKeyframeTrack(propertyPath, times, values, interp);
      break;
  }
  return track;
}

function getValueStrideForType(type) {
  if (type === 'quaternion') return 4;
  if (type === 'vector' || type === 'color') return 3;
  return 1;
}

function reconstructClipInThreeLib(clipData, T) {
  if (!clipData) return null;
  // Already a valid clip instance in T
  if (clipData instanceof T.AnimationClip) return clipData;

  const json = typeof clipData.toJSON === 'function' ? clipData.toJSON() : clipData;
  if (!json || !Array.isArray(json.tracks)) return null;

  try {
    if (typeof T.AnimationClip?.parse === 'function') {
      const parsed = T.AnimationClip.parse(json);
      if (parsed) return parsed;
    }
  } catch {
    // Fall through to manual track reconstruction
  }

  const tracks = [];
  for (const tJson of json.tracks) {
    if (!tJson || !tJson.name || !Array.isArray(tJson.times) || !Array.isArray(tJson.values)) continue;
    const tType = String(tJson.type || 'number').toLowerCase();
    let trackType = 'number';
    if (tType.includes('quaternion')) trackType = 'quaternion';
    else if (tType.includes('vector')) trackType = 'vector';
    else if (tType.includes('bool')) trackType = 'boolean';
    else if (tType.includes('color')) trackType = 'color';

    const interpId = interpolationConstantToId(tJson.interpolation, T);
    tracks.push(createTrackForType(tJson.name, tJson.times, tJson.values, trackType, interpId, T));
  }

  return new T.AnimationClip(json.name || 'Clip', typeof json.duration === 'number' ? json.duration : -1, tracks);
}

/**
 * Formats seconds into MM:SS:FF timecode string
 */
export function formatTimecode(seconds, fps = 30) {
  const safe = Math.max(0, Number(seconds) || 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const frames = Math.floor((safe - Math.floor(safe)) * fps);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
}

/**
 * Central Headless Animation Engine
 */
export class AnimationManager {
  constructor(options = {}) {
    this.THREE_LIB = getThreeLib(options.THREE_LIB);

    // Mixer registry keyed by object.uuid
    this.mixers = new Map(); // uuid -> THREE.AnimationMixer
    // Target entries keyed by stable semantic targetKey (e.g. 'model', 'geometry:geom_1', 'customModel:model_1', 'text3d:txt_1')
    this.targets = new Map(); // targetKey -> TargetEntry
    this.uuidToTargetKey = new Map(); // object.uuid -> targetKey

    // Serialized clip configs awaiting target mount (e.g. async GLTF loading in ARExperience or ARTest)
    this.pendingConfigs = new Map(); // targetKey -> serialized target data
    // Explicit user-pinned timeline targets (so existing scene objects stay on the timeline even before keyframes exist)
    this.timelineTargetKeys = new Set();

    // Global Timeline & Playback State
    this.currentTime = 0;
    this.duration = Number(options.duration ?? 5.0);
    this.fps = Number(options.fps ?? 30);
    this.isPlaying = Boolean(options.isPlaying ?? false);
    this.loopMode = options.loopMode || 'repeat'; // 'repeat' | 'once' | 'pingpong'
    this.playbackSpeed = Number(options.playbackSpeed ?? 1.0);
    this.autoKeyEnabled = Boolean(options.autoKeyEnabled ?? false);
    this.autoPlayOnMarker = options.autoPlayOnMarker !== false;
    this.showArControls = options.showArControls !== false;

    this._pingPongDir = 1;
    this._listeners = new Set();
    this._postEvaluateListeners = new Set();
    this._lastNotifyMs = 0;
    this._revision = 0;
  }

  setThreeLib(threeLib) {
    this.THREE_LIB = getThreeLib(threeLib);
  }

  subscribe(fn) {
    if (typeof fn === 'function') {
      this._listeners.add(fn);
      return () => this._listeners.delete(fn);
    }
    return () => {};
  }

  onPostEvaluate(fn) {
    if (typeof fn === 'function') {
      this._postEvaluateListeners.add(fn);
      return () => this._postEvaluateListeners.delete(fn);
    }
    return () => {};
  }

  _emitPostEvaluate() {
    if (!this._postEvaluateListeners || this._postEvaluateListeners.size === 0) return;
    this._postEvaluateListeners.forEach((fn) => {
      try {
        fn(this);
      } catch (err) {
        console.warn('[AnimationManager] postEvaluate listener error:', err);
      }
    });
  }

  _notify(force = true) {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!force && now - this._lastNotifyMs < 32) return; // ~30fps UI sync during playback
    this._lastNotifyMs = now;
    if (force) this._revision++;
    const snapshot = this.getSnapshot();
    this._listeners.forEach((fn) => {
      try {
        fn(snapshot);
      } catch (err) {
        console.warn('[AnimationManager] subscriber error:', err);
      }
    });
  }

  /**
   * Scans an Object3D subtree for morph targets (blendshapes) and skeletal meshes.
   */
  _inspectObjectCapabilities(object3D) {
    const morphTargets = [];
    let hasSkeleton = false;
    let firstMaterialMesh = null;

    if (!object3D || typeof object3D.traverse !== 'function') {
      return { morphTargets, hasSkeleton, firstMaterialMesh };
    }

    object3D.traverse((node) => {
      if (node.isSkinnedMesh) {
        hasSkeleton = true;
      }
      if (node.isMesh && !firstMaterialMesh && node.material) {
        firstMaterialMesh = node;
      }
      if (node.isMesh && node.morphTargetDictionary && node.morphTargetInfluences) {
        if (!node.name) {
          node.name = `morph_mesh_${node.uuid.slice(0, 6)}`;
        }
        Object.entries(node.morphTargetDictionary).forEach(([morphName, index]) => {
          const trackPath =
            node === object3D
              ? `.morphTargetInfluences[${index}]`
              : `${node.name}.morphTargetInfluences[${index}]`;
          morphTargets.push({
            meshUuid: node.uuid,
            meshName: node.name,
            name: morphName,
            index,
            trackPath,
            value: Number(node.morphTargetInfluences[index] ?? 0)
          });
        });
      }
    });

    return { morphTargets, hasSkeleton, firstMaterialMesh };
  }

  /**
   * Registers an animated root THREE.Object3D (imported GLB or studio-created geometry/text/group).
   */
  registerObject(targetKey, object3D, options = {}) {
    if (!targetKey || !object3D) return null;
    const T = getThreeLib(options.THREE_LIB || this.THREE_LIB);
    this.THREE_LIB = T;

    const existing = this.targets.get(targetKey);
    if (existing && existing.object === object3D) {
      // Update display name/metadata and check if new embedded clips appeared
      if (options.name) existing.name = options.name;
      if (options.meshUuid) existing.meshUuid = options.meshUuid;
      if (Array.isArray(options.embeddedClips) && options.embeddedClips.length > 0) {
        this._ingestEmbeddedClips(existing, options.embeddedClips, T);
      }
      return existing;
    }

    // If the same targetKey was bound to a stale/replaced Object3D, preserve its custom clips & rebind!
    let preservedClips = null;
    if (existing) {
      preservedClips = this._serializeTargetClips(existing);
      this.unregisterObject(targetKey, { silent: true, keepTimelineMembership: true });
    }

    const mixer = new T.AnimationMixer(object3D);
    this.mixers.set(object3D.uuid, mixer);
    this.uuidToTargetKey.set(object3D.uuid, targetKey);

    const caps = this._inspectObjectCapabilities(object3D);

    // Snapshot initial mesh material properties once so restoreRestPose can cleanly revert
    // material tracks (opacity, color, emissiveIntensity, roughness) when animations are removed.
    const snapshotRestMaterials = (node) => {
      if (!node || !node.isMesh || !node.material) return;
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      mats.forEach((mat) => {
        if (!mat) return;
        mat.userData = mat.userData || {};
        if (!mat.userData.__starwearAnimRestMat) {
          mat.userData.__starwearAnimRestMat = {
            opacity: mat.opacity !== undefined ? Number(mat.opacity) : 1,
            transparent: Boolean(mat.transparent),
            color: mat.color ? [mat.color.r, mat.color.g, mat.color.b] : null,
            emissiveIntensity: mat.emissiveIntensity !== undefined ? Number(mat.emissiveIntensity) : undefined,
            roughness: mat.roughness !== undefined ? Number(mat.roughness) : undefined
          };
        }
      });
    };
    if (typeof object3D.traverse === 'function') {
      object3D.traverse(snapshotRestMaterials);
    } else {
      snapshotRestMaterials(object3D);
    }

    const entry = {
      targetKey,
      uuid: object3D.uuid,
      meshUuid: options.meshUuid || (options.type === 'mesh' ? object3D.uuid : null),
      name: options.name || object3D.name || targetKey,
      type: options.type || 'object',
      isGroupTarget: Boolean(options.isGroupTarget || options.type === 'group'),
      groupId: options.groupId || null,
      memberKeys: Array.isArray(options.memberKeys) ? [...options.memberKeys] : [],
      object: object3D,
      mixer,
      clips: [], // Array of ClipRecord
      activeClipId: null,
      morphTargets: caps.morphTargets,
      hasSkeleton: caps.hasSkeleton,
      firstMaterialMesh: caps.firstMaterialMesh,
      restPose: {
        position: [object3D.position.x, object3D.position.y, object3D.position.z],
        quaternion: [object3D.quaternion.x, object3D.quaternion.y, object3D.quaternion.z, object3D.quaternion.w],
        scale: [object3D.scale.x, object3D.scale.y, object3D.scale.z],
        visible: object3D.visible !== false,
        ...(object3D.isLight ? { intensity: Number(object3D.intensity ?? 1) } : {})
      }
    };

    this.targets.set(targetKey, entry);

    // 1. Ingest embedded GLTF/FBX animations if present
    const embedded =
      Array.isArray(options.embeddedClips) && options.embeddedClips.length > 0
        ? options.embeddedClips
        : (Array.isArray(object3D.animations) && object3D.animations.length > 0
          ? object3D.animations
          : (Array.isArray(object3D.userData?.animations) ? object3D.userData.animations : []));

    if (embedded.length > 0) {
      this._ingestEmbeddedClips(entry, embedded, T);
    }

    // 2. Rehydrate pending saved config OR preserved custom clips from replaced mesh
    const savedConfig = this.pendingConfigs.get(targetKey) || preservedClips;
    if (savedConfig) {
      this._applySerializedTargetConfig(entry, savedConfig, T);
      this.pendingConfigs.delete(targetKey);
      if (entry.type === 'armature') {
        // Ensure Three.js PropertyBinding captures exact rest pose as originalState (critical for Additive layers!)
        this.restoreRestPose(targetKey);
      }
    }

    this._syncTargetActions(entry);
    if (this.currentTime > 0 || entry.clips.some((c) => c.enabled)) {
      this._evaluateTargetAtTime(entry, this.currentTime);
    }

    this._notify(true);
    return entry;
  }

  /**
   * Registers a Scene Group as a first-class animated target (`group:<groupId>`).
   * Animates a virtual pivot at the group's center and propagates transforms, visibility,
   * and material tracks onto every member object — composing cleanly with member-level clips!
   */
  registerGroup(groupData, memberKeys = [], options = {}) {
    if (!groupData || !groupData.id) return null;
    const T = getThreeLib(options.THREE_LIB || this.THREE_LIB);
    this.THREE_LIB = T;

    const targetKey = `group:${groupData.id}`;
    const px = Number(groupData.posX ?? 0);
    const py = Number(groupData.posY ?? 0);
    const pz = Number(groupData.posZ ?? 0);
    const rx = ((Number(groupData.rotX ?? 0)) * Math.PI) / 180;
    const ry = ((Number(groupData.rotY ?? 0)) * Math.PI) / 180;
    const rz = ((Number(groupData.rotZ ?? 0)) * Math.PI) / 180;
    const baseS = Number(groupData.scale ?? 1);
    const sx = Number(groupData.scaleX ?? baseS);
    const sy = Number(groupData.scaleY ?? baseS);
    const sz = Number(groupData.scaleZ ?? baseS);
    const vis = groupData.visible !== false;

    const existing = this.targets.get(targetKey);
    if (existing && existing.isGroupTarget && existing.object) {
      const nameChanged = Boolean(groupData.name && existing.name !== groupData.name);
      const membersChanged = JSON.stringify(existing.memberKeys || []) !== JSON.stringify(memberKeys);
      if (groupData.name) existing.name = groupData.name;
      existing.memberKeys = [...memberKeys];
      if (options.scopeObject) existing.scopeObject = options.scopeObject;

      // Only overwrite restPose & pivot from static group config when the group has no active clips
      const hasActiveClips = existing.clips.some((c) => c.enabled && c.clip?.tracks?.length > 0);
      if (!hasActiveClips) {
        const pivot = existing.object;
        pivot.position.set(px, py, pz);
        pivot.rotation.order = 'XYZ';
        pivot.rotation.set(rx, ry, rz, 'XYZ');
        pivot.scale.set(sx, sy, sz);
        pivot.visible = vis;
        existing.restPose = {
          position: [pivot.position.x, pivot.position.y, pivot.position.z],
          quaternion: [pivot.quaternion.x, pivot.quaternion.y, pivot.quaternion.z, pivot.quaternion.w],
          scale: [pivot.scale.x, pivot.scale.y, pivot.scale.z],
          visible: vis
        };
      }
      if (nameChanged || membersChanged) {
        this._notify(true);
      }
      return existing;
    }

    const pivot = new T.Object3D();
    pivot.name = `anim_group_pivot_${groupData.id}`;
    pivot.position.set(px, py, pz);
    pivot.rotation.order = 'XYZ';
    pivot.rotation.set(rx, ry, rz, 'XYZ');
    pivot.scale.set(sx, sy, sz);
    pivot.visible = vis;
    // Lightweight material proxy so Opacity / Fade In / Base Color / Emissive Glow / Roughness tracks work on groups!
    pivot.material = {
      opacity: 1.0,
      transparent: false,
      color: new T.Color(1, 1, 1),
      emissiveIntensity: 0.0,
      roughness: 0.5
    };
    pivot.userData = {
      isAnimGroupPivot: true,
      groupId: groupData.id
    };

    const created = this.registerObject(targetKey, pivot, {
      name: groupData.name || 'Scene Group',
      type: 'group',
      isGroupTarget: true,
      groupId: groupData.id,
      memberKeys,
      THREE_LIB: T
    });
    if (created && options.scopeObject) {
      created.scopeObject = options.scopeObject;
    }
    return created;
  }

  /**
   * Syncs a Group's virtual animation pivot from a live TransformControls gizmo pivot or inspector edit.
   */
  syncGroupPivotTransform(targetKey, sourceObj3D, options = {}) {
    const entry = this.targets.get(targetKey);
    if (!entry || !entry.isGroupTarget || !entry.object || !sourceObj3D) return;
    const pivot = entry.object;
    pivot.position.copy(sourceObj3D.position);
    pivot.quaternion.copy(sourceObj3D.quaternion);
    pivot.scale.copy(sourceObj3D.scale);
    pivot.updateMatrixWorld(true);
    if (options.updateRestPose || entry.clips.length === 0) {
      entry.restPose = {
        position: [pivot.position.x, pivot.position.y, pivot.position.z],
        quaternion: [pivot.quaternion.x, pivot.quaternion.y, pivot.quaternion.z, pivot.quaternion.w],
        scale: [pivot.scale.x, pivot.scale.y, pivot.scale.z],
        visible: pivot.visible !== false
      };
      // Also refresh each member's restPose when permanently moving an un-animated group
      (entry.memberKeys || []).forEach((mKey) => this.captureRestPose(mKey));
    } else if (options.propagateNow) {
      // Live preview propagation while editing an animated group at the current playhead
      this._propagateGroupToMembers(entry, entry.clips.filter((c) => c.enabled), { forceTransform: true });
    }
  }

  _ingestEmbeddedClips(entry, rawClips, T) {
    let added = false;
    rawClips.forEach((rawClip, idx) => {
      if (!rawClip) return;
      const clipName = rawClip.name || `Embedded Clip ${idx + 1}`;
      const clipId = `embedded_${idx}_${clipName.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
      if (entry.clips.some((c) => c.id === clipId)) return;

      const threeClip = reconstructClipInThreeLib(rawClip, T);
      if (!threeClip) return;

      const record = {
        id: clipId,
        name: clipName,
        isEmbedded: true,
        clip: threeClip,
        duration: Math.max(0.1, Number(threeClip.duration) || 1.0),
        loopMode: 'repeat',
        clampWhenFinished: true,
        timeScale: 1.0,
        weight: idx === 0 ? 1.0 : 0.0,
        blendMode: 'normal',
        enabled: idx === 0,
        mutedTracks: {},
        soloTracks: {},
        action: null
      };
      entry.clips.push(record);
      if (!entry.activeClipId) entry.activeClipId = clipId;
      if (record.duration > this.duration) {
        this.duration = Math.ceil(record.duration * 10) / 10;
      }
      added = true;
    });
    if (added) {
      this._syncTargetActions(entry);
    }
  }

  /**
   * Unregisters an object on deletion, stopping all actions and uncaching its root from the mixer.
   */
  unregisterObject(targetKeyOrUuid, options = {}) {
    let targetKey = targetKeyOrUuid;
    if (!this.targets.has(targetKey) && this.uuidToTargetKey.has(targetKeyOrUuid)) {
      targetKey = this.uuidToTargetKey.get(targetKeyOrUuid);
    }
    const entry = this.targets.get(targetKey);
    if (!entry) return;

    // Preserve custom/configured clips in pendingConfigs if the object is temporarily unmounting
    // (e.g. switching between MindAR #target-entity and 3D #preview-anchor, or async A-Frame rebuilds)
    if (options.preserveToPending && entry.clips.length > 0 && !this.pendingConfigs.has(targetKey)) {
      this.pendingConfigs.set(targetKey, this._serializeTargetClips(entry));
    }

    try {
      entry.mixer.stopAllAction();
      entry.mixer.uncacheRoot(entry.object);
    } catch (err) {
      console.warn('[AnimationManager] cleanup warning:', err);
    }

    this.mixers.delete(entry.uuid);
    this.uuidToTargetKey.delete(entry.uuid);
    this.targets.delete(targetKey);
    if (!options.keepTimelineMembership) {
      this.timelineTargetKeys.delete(targetKey);
    }

    if (!options.silent) {
      this._notify(true);
    }
  }

  /**
   * Explicitly pins one or more existing scene objects onto the animation timeline
   * so the user can see, expand, and keyframe them without losing them on selection change.
   */
  addToTimeline(targetKey) {
    if (!targetKey) return false;
    this.timelineTargetKeys.add(targetKey);
    this._notify(true);
    return true;
  }

  addTargetsToTimeline(targetKeys = []) {
    if (!Array.isArray(targetKeys) || targetKeys.length === 0) return 0;
    let added = 0;
    targetKeys.forEach((key) => {
      if (key && !this.timelineTargetKeys.has(key)) {
        this.timelineTargetKeys.add(key);
        added++;
      }
    });
    if (added > 0 || targetKeys.length > 0) this._notify(true);
    return added;
  }

  removeFromTimeline(targetKey, options = {}) {
    if (!targetKey) return;
    const shouldClear = options.clearClips !== false;
    const entry = this.targets.get(targetKey);
    this.timelineTargetKeys.delete(targetKey);
    this.pendingConfigs.delete(targetKey);

    if (shouldClear && entry) {
      try {
        entry.mixer.stopAllAction();
      } catch { /* ignore */ }

      // Remove all custom clips completely and uncache from mixer
      const customClips = entry.clips.filter((c) => !c.isEmbedded);
      customClips.forEach((rec) => {
        try {
          if (rec.action) {
            rec.action.stop();
            entry.mixer.uncacheAction(rec._runtimeClip || rec.clip, entry.object);
          }
          if (rec._runtimeClip && rec._runtimeClip !== rec.clip) {
            entry.mixer.uncacheClip(rec._runtimeClip);
          }
          if (rec.clip) {
            entry.mixer.uncacheClip(rec.clip);
          }
        } catch { /* ignore */ }
      });

      // Keep embedded GLB clip definitions intact for future re-adding, but stop & disable them completely
      entry.clips = entry.clips.filter((c) => c.isEmbedded);
      entry.clips.forEach((rec) => {
        rec.enabled = false;
        rec.weight = 0;
        if (rec.action) {
          rec.action.stop();
          rec.action.enabled = false;
          rec.action.setEffectiveWeight(0);
        }
      });

      entry.activeClipId = null;
      if (entry.object?.isLight && entry.object.userData) {
        entry.object.userData.__isIntensityAnimated = false;
      }

      this.restoreRestPose(targetKey);

      // If no active animated clips remain anywhere in the scene, stop global playback;
      // otherwise re-evaluate remaining targets so still-animated members/groups keep their exact pose.
      let anyActiveLeft = false;
      this.targets.forEach((t) => {
        if (t.clips.some((c) => c.enabled && c.clip?.tracks?.length > 0)) {
          anyActiveLeft = true;
        }
      });
      if (!anyActiveLeft) {
        this.isPlaying = false;
      } else {
        this._evaluateAllAtTime(this.currentTime);
      }
    }
    this._notify(true);
  }

  isInTimeline(targetKey) {
    const entry = this.targets.get(targetKey);
    if (!entry) return false;
    return this.timelineTargetKeys.has(targetKey) || entry.clips.some((c) => !c.isEmbedded || c.enabled);
  }

  /**
   * Prunes any registered targets whose keys are no longer in `validKeysSet`.
   */
  pruneTargets(validKeysSet, options = {}) {
    let removed = false;
    for (const key of Array.from(this.targets.keys())) {
      if (!validKeysSet.has(key)) {
        const entry = this.targets.get(key);
        // Never accidentally prune a live mounted Armature rig during periodic scene scans;
        // deleted rigs are explicitly unregistered via RigAnimationBridge.unregisterArmature().
        if (entry?.type === 'armature' && entry.object?.parent && !options.pruneArmatures) {
          continue;
        }
        this.unregisterObject(key, {
          silent: true,
          keepTimelineMembership: true,
          preserveToPending: Boolean(options.preserveToPending)
        });
        removed = true;
      }
    }
    if (removed) this._notify(true);
  }

  /**
   * Updates restPose snapshot when user manually repositions an un-animated object via gizmo/sliders.
   */
  captureRestPose(targetKey) {
    const entry = this.targets.get(targetKey);
    if (!entry || !entry.object) return;
    const o = entry.object;
    entry.restPose = {
      position: [o.position.x, o.position.y, o.position.z],
      quaternion: [o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w],
      scale: [o.scale.x, o.scale.y, o.scale.z],
      visible: o.visible !== false,
      ...(o.isLight ? { intensity: Number(o.intensity ?? 1) } : {})
    };
  }

  /**
   * Adjusts an animated target's restPose and existing custom position tracks when its
   * local Point of Origin is shifted by `deltaPos = [dx, dy, dz]` in parent space.
   * Keeps the object's animated world path stationary while pivoting rotations/scales around the new origin.
   */
  shiftTargetOrigin(targetKey, deltaPos = [0, 0, 0]) {
    const entry = this.targets.get(targetKey);
    if (!entry || !entry.object) return;
    const dx = Number(deltaPos[0]) || 0;
    const dy = Number(deltaPos[1]) || 0;
    const dz = Number(deltaPos[2]) || 0;
    const hasDelta = Math.abs(dx) > 1e-6 || Math.abs(dy) > 1e-6 || Math.abs(dz) > 1e-6;

    if (entry.restPose && hasDelta) {
      entry.restPose.position = [
        entry.restPose.position[0] + dx,
        entry.restPose.position[1] + dy,
        entry.restPose.position[2] + dz
      ];
    } else if (!entry.restPose) {
      this.captureRestPose(targetKey);
    }

    let modifiedClips = false;
    if (hasDelta && Array.isArray(entry.clips)) {
      entry.clips.forEach((rec) => {
        if (rec.isEmbedded || !rec.clip?.tracks) return;
        rec.clip.tracks.forEach((tr) => {
          const clean = normalizePropertyPath(tr.name);
          if (clean === 'position' && tr.values && tr.values.length >= 3) {
            for (let i = 0; i < tr.values.length; i += 3) {
              tr.values[i] += dx;
              tr.values[i + 1] += dy;
              tr.values[i + 2] += dz;
            }
            modifiedClips = true;
          }
        });
      });
    }

    if (modifiedClips) {
      this._syncTargetActions(entry);
    }
    if (entry.clips.some((c) => c.enabled)) {
      this._evaluateTargetAtTime(entry, this.currentTime);
    }
    this._notify(true);
  }

  /**
   * Sets whether animations for a target pivot around its custom Point of Origin (`true`)
   * or around its geometric center (`false`).
   */
  setAnimateFromOrigin(targetKey, enabled) {
    const entry = this.targets.get(targetKey);
    if (!entry || !entry.object) return;
    entry.object.userData = entry.object.userData || {};
    entry.object.userData.animateFromOrigin = Boolean(enabled);
    if (entry.clips.some((c) => c.enabled)) {
      this._evaluateTargetAtTime(entry, this.currentTime);
    }
    this._notify(true);
  }

  /**
   * Restores an object's resting pose (used when all clips are disabled/deleted or reset).
   */
  restoreRestPose(targetKey) {
    const entry = this.targets.get(targetKey);
    if (!entry || !entry.object || !entry.restPose) return;
    const o = entry.object;
    const rp = entry.restPose;
    o.position.set(rp.position[0], rp.position[1], rp.position[2]);
    o.quaternion.set(rp.quaternion[0], rp.quaternion[1], rp.quaternion[2], rp.quaternion[3]);
    o.scale.set(rp.scale[0], rp.scale[1], rp.scale[2]);
    o.visible = rp.visible;
    if (o.isLight && rp.intensity !== undefined) {
      o.intensity = rp.intensity;
    }
    if (entry.isGroupTarget && o.material) {
      o.material.opacity = 1.0;
    }
    // Restore every child THREE.Bone to its rest pose for Armature targets
    if (entry.type === 'armature' && typeof o.traverse === 'function') {
      o.traverse((node) => {
        if (!node.isBone) return;
        const rPos = node.userData?.restPosition;
        const rQuat = node.userData?.restQuaternion;
        const rScale = node.userData?.restScale;
        if (Array.isArray(rPos)) node.position.set(rPos[0], rPos[1], rPos[2]);
        if (Array.isArray(rQuat)) node.quaternion.set(rQuat[0], rQuat[1], rQuat[2], rQuat[3]);
        if (Array.isArray(rScale)) node.scale.set(rScale[0], rScale[1], rScale[2]);
      });
      o.updateMatrixWorld(true);
      if (o.userData?.__skeletonRef && typeof o.userData.__skeletonRef.update === 'function') {
        o.userData.__skeletonRef.update();
      }
    }

    // Restore mesh material properties if they were modified by opacity/color/emissive/roughness tracks
    const restoreNodeMat = (node) => {
      if (!node || !node.isMesh || !node.material) return;
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      mats.forEach((mat) => {
        const saved = mat?.userData?.__starwearAnimRestMat;
        if (!saved) return;
        if (mat.opacity !== undefined && saved.opacity !== undefined) mat.opacity = saved.opacity;
        if (mat.transparent !== undefined && saved.transparent !== undefined) mat.transparent = saved.transparent;
        if (mat.color && Array.isArray(saved.color)) {
          mat.color.setRGB(saved.color[0], saved.color[1], saved.color[2]);
        }
        if (mat.emissiveIntensity !== undefined && saved.emissiveIntensity !== undefined) {
          mat.emissiveIntensity = saved.emissiveIntensity;
        }
        if (mat.roughness !== undefined && saved.roughness !== undefined) {
          mat.roughness = saved.roughness;
        }
      });
    };
    if (typeof o.traverse === 'function') {
      o.traverse(restoreNodeMat);
    } else {
      restoreNodeMat(o);
    }

    o.updateMatrixWorld(true);
    if (entry.isGroupTarget) {
      if (entry.groupId && typeof document !== 'undefined') {
        const sceneEl = document.querySelector('a-scene');
        const gizmoPivot = sceneEl?.object3D?.getObjectByName?.(`starwear-group-pivot-${entry.groupId}`);
        if (gizmoPivot) {
          gizmoPivot.position.set(rp.position[0], rp.position[1], rp.position[2]);
          gizmoPivot.quaternion.set(rp.quaternion[0], rp.quaternion[1], rp.quaternion[2], rp.quaternion[3]);
          gizmoPivot.scale.set(rp.scale[0], rp.scale[1], rp.scale[2]);
          gizmoPivot.updateMatrixWorld(true);
        }
      }
      if (Array.isArray(entry.memberKeys)) {
        entry.memberKeys.forEach((mKey) => this.restoreRestPose(mKey));
      }
    }
    this._emitPostEvaluate();
  }

  // ============================================================================
  // CLIP MANAGEMENT (Custom & Embedded)
  // ============================================================================

  createCustomClip(targetKey, name = null, duration = null) {
    const entry = this.targets.get(targetKey);
    if (!entry) return null;
    const T = this.THREE_LIB;

    const clipNum = entry.clips.filter((c) => !c.isEmbedded).length + 1;
    const clipName = name || `Clip ${clipNum}`;
    const clipDur = Math.max(0.2, Number(duration ?? this.duration ?? 4.0));
    const clipId = `clip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const isCustomDurLocked = duration !== null && duration !== undefined && Math.abs(Number(duration) - this.duration) > 0.001;

    const clip = new T.AnimationClip(clipName, clipDur, []);
    const record = {
      id: clipId,
      name: clipName,
      isEmbedded: false,
      customDurationLocked: isCustomDurLocked,
      clip,
      duration: clipDur,
      loopMode: 'repeat',
      clampWhenFinished: true,
      timeScale: 1.0,
      weight: 1.0,
      blendMode: 'normal',
      enabled: true,
      boneMask: 'all',
      trackEasing: {},
      startOffset: 0,
      endTime: null,
      fadeIn: 0,
      fadeOut: 0,
      mutedTracks: {},
      soloTracks: {},
      action: null
    };

    // Disable previous clips by default unless user explicitly layers multiple
    if (entry.clips.length === 0) {
      record.enabled = true;
    }

    entry.clips.push(record);
    entry.activeClipId = clipId;
    this.timelineTargetKeys.add(targetKey);
    this._syncTargetActions(entry);
    this._notify(true);
    return record;
  }

  duplicateClipAsEditable(targetKey, clipId) {
    const entry = this.targets.get(targetKey);
    if (!entry) return null;
    const src = entry.clips.find((c) => c.id === clipId);
    if (!src) return null;
    const T = this.THREE_LIB;

    const clonedClip = reconstructClipInThreeLib(src.clip, T);
    if (!clonedClip) return null;
    clonedClip.name = `${src.name} (Copy)`;

    const newId = `clip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const record = {
      id: newId,
      name: clonedClip.name,
      isEmbedded: false,
      clip: clonedClip,
      duration: src.duration,
      loopMode: src.loopMode,
      clampWhenFinished: src.clampWhenFinished,
      timeScale: src.timeScale,
      weight: 1.0,
      blendMode: src.blendMode,
      enabled: true,
      boneMask: src.boneMask || 'all',
      trackEasing: { ...(src.trackEasing || {}) },
      startOffset: Number(src.startOffset || 0),
      endTime: src.endTime !== undefined ? src.endTime : null,
      fadeIn: Number(src.fadeIn || 0),
      fadeOut: Number(src.fadeOut || 0),
      mutedTracks: { ...src.mutedTracks },
      soloTracks: { ...src.soloTracks },
      action: null
    };

    // Disable original so user edits the duplicate cleanly
    src.enabled = false;
    src.weight = 0;

    entry.clips.push(record);
    entry.activeClipId = newId;
    this._syncTargetActions(entry);
    this._evaluateTargetAtTime(entry, this.currentTime);
    this._notify(true);
    return record;
  }

  renameClip(targetKey, clipId, newName) {
    const entry = this.targets.get(targetKey);
    if (!entry) return;
    const rec = entry.clips.find((c) => c.id === clipId);
    if (!rec) return;
    const clean = String(newName || '').trim() || rec.name;
    rec.name = clean;
    if (rec.clip) rec.clip.name = clean;
    this._notify(true);
  }

  deleteClip(targetKey, clipId) {
    const entry = this.targets.get(targetKey);
    if (!entry) return;
    const idx = entry.clips.findIndex((c) => c.id === clipId);
    if (idx === -1) return;
    const rec = entry.clips[idx];

    if (rec.action) {
      rec.action.stop();
      entry.mixer.uncacheAction(rec.clip, entry.object);
      entry.mixer.uncacheClip(rec.clip);
    }

    entry.clips.splice(idx, 1);
    if (entry.activeClipId === clipId) {
      entry.activeClipId = entry.clips[0]?.id || null;
      if (entry.clips[0]) {
        entry.clips[0].enabled = true;
        entry.clips[0].weight = 1.0;
      }
    }

    if (entry.clips.length === 0) {
      this.restoreRestPose(targetKey);
    } else {
      this._syncTargetActions(entry);
      this._evaluateTargetAtTime(entry, this.currentTime);
    }
    this._notify(true);
  }

  setActiveClip(targetKey, clipId, options = {}) {
    const entry = this.targets.get(targetKey);
    if (!entry) return;
    const targetRec = entry.clips.find((c) => c.id === clipId);
    if (!targetRec) return;

    const prevId = entry.activeClipId;
    entry.activeClipId = clipId;

    if (options.crossfadeDuration > 0 && prevId && prevId !== clipId) {
      this.crossfadeTo(targetKey, prevId, clipId, options.crossfadeDuration, options.warp !== false);
      return;
    }

    if (!options.keepOthers) {
      entry.clips.forEach((c) => {
        c.enabled = c.id === clipId;
        c.weight = c.id === clipId ? 1.0 : 0.0;
      });
    } else {
      targetRec.enabled = true;
      if (targetRec.weight <= 0) targetRec.weight = 1.0;
    }

    this._syncTargetActions(entry);
    if (!this.isPlaying) {
      this._evaluateTargetAtTime(entry, this.currentTime);
    }
    this._notify(true);
  }

  updateClipSettings(targetKey, clipId, updates = {}) {
    const entry = this.targets.get(targetKey);
    if (!entry) return;
    const rec = entry.clips.find((c) => c.id === clipId);
    if (!rec) return;

    let needsRebind = false;
    if (updates.duration !== undefined) {
      const d = Math.max(0.1, Number(updates.duration) || 1.0);
      rec.duration = d;
      rec.customDurationLocked = updates.customDurationLocked !== undefined ? Boolean(updates.customDurationLocked) : true;
      if (rec.clip) rec.clip.duration = d;
      if (rec._runtimeClip) rec._runtimeClip.duration = d;
      needsRebind = true;
    } else if (updates.customDurationLocked !== undefined) {
      rec.customDurationLocked = Boolean(updates.customDurationLocked);
      if (!rec.customDurationLocked && !rec.isEmbedded) {
        rec.duration = this.duration;
        if (rec.clip) rec.clip.duration = this.duration;
        if (rec._runtimeClip) rec._runtimeClip.duration = this.duration;
      }
    }
    if (updates.loopMode !== undefined) rec.loopMode = updates.loopMode;
    if (updates.clampWhenFinished !== undefined) rec.clampWhenFinished = Boolean(updates.clampWhenFinished);
    if (updates.timeScale !== undefined) rec.timeScale = Number(updates.timeScale);
    if (updates.weight !== undefined) rec.weight = Math.max(0, Math.min(1, Number(updates.weight)));
    if (updates.blendMode !== undefined && updates.blendMode !== rec.blendMode) {
      rec.blendMode = updates.blendMode;
      needsRebind = true;
    }
    if (updates.startOffset !== undefined) rec.startOffset = Math.max(0, Number(updates.startOffset) || 0);
    if (updates.endTime !== undefined) {
      rec.endTime = updates.endTime === null || updates.endTime === '' ? null : Math.max(0, Number(updates.endTime) || 0);
    }
    if (updates.fadeIn !== undefined) rec.fadeIn = Math.max(0, Number(updates.fadeIn) || 0);
    if (updates.fadeOut !== undefined) rec.fadeOut = Math.max(0, Number(updates.fadeOut) || 0);
    if (updates.enabled !== undefined) {
      rec.enabled = Boolean(updates.enabled);
      if (rec.enabled && rec.weight <= 0) rec.weight = 1.0;
    }

    if (needsRebind) {
      if (updates.blendMode === 'additive') {
        this.restoreRestPose(targetKey);
      }
      this._rebindClip(entry, rec);
    } else {
      this._syncTargetActions(entry);
    }
    if (entry.clips.every((c) => !c.enabled || c.weight <= 0)) {
      this.restoreRestPose(targetKey);
    } else {
      this._evaluateTargetAtTime(entry, this.currentTime);
    }
    this._notify(true);
  }

  /**
   * Applies a body-part Bone Mask ('all' | 'upper' | 'lower' | 'arms' | 'head' | 'wings_tail')
   * onto a rig animation clip so multiple clips can layer cleanly on different body parts
   * (e.g. Lower Body Walk + Upper Body Wave) and persist identically in ProductViewer & ARExperience.
   */
  setClipBoneMask(targetKey, clipId, maskId = 'all') {
    const entry = this.targets.get(targetKey);
    if (!entry) return false;
    const rec = entry.clips.find((c) => c.id === clipId);
    if (!rec || !rec.clip) return false;

    const cleanMask = maskId || 'all';
    rec.boneMask = cleanMask;
    rec.soloTracks = {};
    const muted = {};
    if (cleanMask !== 'all') {
      (rec.clip.tracks || []).forEach((tr) => {
        if (!doesBoneMatchMask(tr.name, cleanMask)) {
          muted[tr.name] = true;
        }
      });
    }
    rec.mutedTracks = muted;
    this.restoreRestPose(targetKey);
    this._rebindClip(entry, rec);
    this._evaluateTargetAtTime(entry, this.currentTime);
    this._notify(true);
    return true;
  }

  /**
   * Automatically sequences all clips (or enabled clips if >= 2 enabled) back-to-back across
   * the timeline with smooth overlapping crossfade envelopes (`fadeIn` / `fadeOut`).
   * Persisted in exportStateJSON so ProductViewer & ARExperience replay the exact sequence!
   */
  autoSequenceClips(targetKey, fadeDurationSec = 0.4) {
    const entry = this.targets.get(targetKey);
    if (!entry || entry.clips.length < 2) return false;

    const playable = entry.clips.filter((c) => c.clip?.tracks?.length > 0);
    if (playable.length < 2) return false;

    const enabledList = playable.filter((c) => c.enabled);
    const seqClips = enabledList.length >= 2 ? enabledList : playable;

    let cursor = 0;
    seqClips.forEach((rec, idx) => {
      const clipDur = Math.max(0.4, Number(rec.duration) || 1.2);
      const maxFade = Math.min(Number(fadeDurationSec) || 0.4, clipDur * 0.45);
      const isFirst = idx === 0;
      const isLast = idx === seqClips.length - 1;
      const start = Number(cursor.toFixed(3));
      const end = Number((start + clipDur).toFixed(3));

      rec.enabled = true;
      rec.weight = 1.0;
      rec.blendMode = 'normal';
      rec.startOffset = start;
      rec.endTime = end;
      rec.fadeIn = isFirst ? 0 : Number(maxFade.toFixed(3));
      rec.fadeOut = isLast ? 0 : Number(maxFade.toFixed(3));

      cursor = end - (isLast ? 0 : maxFade);
    });

    // Disable any non-sequenced clips cleanly
    const seqIds = new Set(seqClips.map((c) => c.id));
    entry.clips.forEach((c) => {
      if (!seqIds.has(c.id)) {
        c.enabled = false;
        c.weight = 0;
      }
    });

    const totalDur = Math.max(0.5, Number(cursor.toFixed(2)));
    if (totalDur > this.duration || Math.abs(totalDur - this.duration) > 0.05) {
      this.duration = totalDur;
    }

    entry.activeClipId = seqClips[0].id;
    this._syncTargetActions(entry);
    this.seek(0);
    this.play();
    this._notify(true);
    return true;
  }

  /**
   * Clears timeline sequencing/fades on all clips for a target, returning to simultaneous layering.
   */
  clearClipSequence(targetKey) {
    const entry = this.targets.get(targetKey);
    if (!entry) return false;
    entry.clips.forEach((rec) => {
      rec.startOffset = 0;
      rec.endTime = null;
      rec.fadeIn = 0;
      rec.fadeOut = 0;
    });
    this._syncTargetActions(entry);
    this._evaluateTargetAtTime(entry, this.currentTime);
    this._notify(true);
    return true;
  }

  /**
   * Smoothly crossfades from one clip to another on the same object.
   */
  crossfadeTo(targetKey, fromClipId, toClipId, durationSec = 0.4, warp = true) {
    const entry = this.targets.get(targetKey);
    if (!entry) return;
    const fromRec = entry.clips.find((c) => c.id === fromClipId);
    const toRec = entry.clips.find((c) => c.id === toClipId);
    if (!toRec) return;

    entry.activeClipId = toClipId;
    toRec.enabled = true;
    toRec.weight = 1.0;

    if (!toRec.action) {
      this._buildActionForRecord(entry, toRec);
    }

    if (fromRec && fromRec !== toRec && fromRec.action && toRec.action) {
      const fadeSec = Math.max(0.05, Number(durationSec) || 0.4);
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      entry._crossfadeUntilMs = now + fadeSec * 1000 + 80;
      entry._crossfadeFromId = fromRec.id;

      // Ensure source clip is running and weighted so crossFadeTo smoothly interpolates out of it
      fromRec.enabled = true;
      fromRec.action.enabled = true;
      if (!fromRec.action.isRunning()) fromRec.action.play();
      if (fromRec.action.getEffectiveWeight() <= 0.01) {
        fromRec.action.setEffectiveWeight(fromRec.weight > 0 ? fromRec.weight : 1.0);
      }

      toRec.action.reset();
      toRec.action.enabled = true;
      toRec.action.setEffectiveTimeScale(toRec.timeScale);
      toRec.action.setEffectiveWeight(1.0);
      toRec.action.play();
      fromRec.action.crossFadeTo(toRec.action, fadeSec, Boolean(warp));

      if (!this.isPlaying) {
        this.isPlaying = true;
      }
    } else {
      entry.clips.forEach((c) => {
        c.enabled = c.id === toClipId;
        c.weight = c.id === toClipId ? 1.0 : 0;
      });
      this._syncTargetActions(entry);
    }

    this._notify(true);
  }

  // ============================================================================
  // KEYFRAME & TRACK AUTHORING (Section 4)
  // ============================================================================

  /**
   * Reads the live property value directly from the target Object3D for keyframe capture.
   */
  readPropertyValue(targetKey, rawPropertyPath) {
    const entry = this.targets.get(targetKey);
    if (!entry || !entry.object) return null;
    const obj = entry.object;
    const propertyPath = normalizePropertyPath(rawPropertyPath);

    if (propertyPath === 'position') {
      return [obj.position.x, obj.position.y, obj.position.z];
    }
    if (propertyPath === 'quaternion') {
      return [obj.quaternion.x, obj.quaternion.y, obj.quaternion.z, obj.quaternion.w];
    }
    if (propertyPath === 'scale') {
      return [obj.scale.x, obj.scale.y, obj.scale.z];
    }
    if (propertyPath === 'visible') {
      return [obj.visible !== false];
    }
    if (propertyPath === 'intensity' && obj.isLight) {
      return [Number(obj.intensity ?? 1)];
    }
    if (propertyPath === 'color' && obj.isLight && obj.color) {
      return [obj.color.r, obj.color.g, obj.color.b];
    }

    if (propertyPath.startsWith('material.')) {
      const matProp = propertyPath.slice('material.'.length);
      const mesh = (obj.isMesh || entry.isGroupTarget) ? obj : entry.firstMaterialMesh;
      const mat = Array.isArray(mesh?.material) ? mesh.material[0] : mesh?.material;
      if (!mat) return null;
      if (matProp === 'color') {
        const c = mat.color || { r: 1, g: 1, b: 1 };
        return [c.r, c.g, c.b];
      }
      if (matProp === 'opacity') return [Number(mat.opacity ?? 1)];
      if (matProp === 'emissiveIntensity') return [Number(mat.emissiveIntensity ?? 0)];
      if (matProp === 'roughness') return [Number(mat.roughness ?? 0.5)];
      return [Number(mat[matProp] ?? 0)];
    }

    if (propertyPath.includes('morphTargetInfluences[')) {
      const mt = entry.morphTargets.find((m) => m.trackPath === propertyPath);
      if (mt) {
        let val = mt.value;
        obj.traverse((node) => {
          if (node.uuid === mt.meshUuid && node.morphTargetInfluences) {
            val = Number(node.morphTargetInfluences[mt.index] ?? 0);
          }
        });
        return [val];
      }
    }

    const bonePropMatch = propertyPath.match(/^([^.]+)\.(quaternion|position|scale)$/);
    if (bonePropMatch && typeof obj.getObjectByName === 'function') {
      const [, nodeName, prop] = bonePropMatch;
      const boneNode = obj.getObjectByName(nodeName);
      if (boneNode) {
        if (prop === 'quaternion') return [boneNode.quaternion.x, boneNode.quaternion.y, boneNode.quaternion.z, boneNode.quaternion.w];
        if (prop === 'position') return [boneNode.position.x, boneNode.position.y, boneNode.position.z];
        if (prop === 'scale') return [boneNode.scale.x, boneNode.scale.y, boneNode.scale.z];
      }
    }

    return null;
  }

  /**
   * Resolves the canonical Three.js PropertyBinding track name for a given property on an object.
   * For Group objects animating material properties, targets the first child Mesh name automatically.
   */
  _resolveTrackName(entry, rawPropertyPath) {
    const propertyPath = normalizePropertyPath(rawPropertyPath);
    if (/^[^.]+\.(quaternion|position|scale)$/.test(propertyPath)) {
      return propertyPath;
    }
    if (propertyPath.startsWith('material.') && !entry.object.isMesh && !entry.isGroupTarget && entry.firstMaterialMesh) {
      if (!entry.firstMaterialMesh.name) {
        entry.firstMaterialMesh.name = `mat_mesh_${entry.firstMaterialMesh.uuid.slice(0, 6)}`;
      }
      return `${entry.firstMaterialMesh.name}.${propertyPath}`;
    }
    if (propertyPath.startsWith('.') || propertyPath.includes('.morphTargetInfluences[')) {
      return propertyPath;
    }
    return `.${propertyPath}`;
  }

  /**
   * Sets a morph target influence live on the 3D mesh (for interactive slider previewing).
   */
  setMorphTargetInfluence(targetKey, meshUuid, index, value) {
    const entry = this.targets.get(targetKey);
    if (!entry || !entry.object) return;
    const clamped = Math.max(0, Math.min(1, Number(value) || 0));
    entry.object.traverse((node) => {
      if (node.uuid === meshUuid && node.morphTargetInfluences) {
        node.morphTargetInfluences[index] = clamped;
      }
    });
    const mt = entry.morphTargets.find((m) => m.meshUuid === meshUuid && m.index === index);
    if (mt) mt.value = clamped;
    this._notify(true);
  }

  /**
   * Inserts or overwrites a keyframe at `time` (defaults to `this.currentTime`) on the target's active clip.
   * Automatically creates a default clip if the object has none yet.
   */
  insertOrUpdateKeyframe(targetKey, rawPropertyPath, options = {}) {
    const entry = this.targets.get(targetKey);
    if (!entry) return null;
    const T = this.THREE_LIB;
    const propertyPath = normalizePropertyPath(rawPropertyPath);

    const time = Math.max(0, Number((options.time ?? this.currentTime).toFixed(3)));
    let clipRec = options.clipId
      ? entry.clips.find((c) => c.id === options.clipId)
      : entry.clips.find((c) => c.id === entry.activeClipId);

    // If active clip is an embedded read-only clip, auto-create a custom clip for keyframing
    if (!clipRec || clipRec.isEmbedded) {
      clipRec = this.createCustomClip(targetKey, clipRec ? `${clipRec.name} (Custom)` : 'Custom Clip', this.duration);
    }
    if (!clipRec) return null;
    this.timelineTargetKeys.add(targetKey);

    // Ensure material transparency is enabled if animating opacity
    if (propertyPath === 'material.opacity') {
      const mesh = entry.object.isMesh ? entry.object : entry.firstMaterialMesh;
      const mats = mesh?.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : [];
      mats.forEach((m) => { if (m) m.transparent = true; });
    }

    const meta = getPropertyMeta(propertyPath);
    const stride = getValueStrideForType(meta.type);
    let rawVal = options.value !== undefined ? options.value : this.readPropertyValue(targetKey, propertyPath);
    if (rawVal === null || rawVal === undefined) return null;
    if (!Array.isArray(rawVal)) rawVal = [rawVal];
    if (rawVal.length !== stride) return null;

    const trackName = this._resolveTrackName(entry, propertyPath);
    const clip = clipRec.clip;
    const existingIdx = clip.tracks.findIndex(
      (tr) => tr.name === trackName || tr.name === propertyPath || tr.name === `.${propertyPath}`
    );

    const interpMode = options.interpolation || (existingIdx !== -1
      ? interpolationConstantToId(clip.tracks[existingIdx].getInterpolation(), T)
      : (meta.type === 'boolean' ? 'step' : 'smooth'));

    let times = [];
    let values = [];

    if (existingIdx !== -1) {
      const oldTrack = clip.tracks[existingIdx];
      times = Array.from(oldTrack.times);
      values = Array.from(oldTrack.values);

      // Check if keyframe already exists within TIME_EPSILON -> overwrite
      const matchIdx = times.findIndex((t) => Math.abs(t - time) <= TIME_EPSILON);
      if (matchIdx !== -1) {
        times[matchIdx] = time;
        for (let s = 0; s < stride; s++) {
          values[matchIdx * stride + s] = rawVal[s];
        }
      } else {
        // Insert in sorted chronological order
        let insertAt = times.findIndex((t) => t > time);
        if (insertAt === -1) insertAt = times.length;
        times.splice(insertAt, 0, time);
        values.splice(insertAt * stride, 0, ...rawVal);
      }

      // Ensure quaternion hemisphere continuity so rotations always interpolate cleanly
      if (meta.type === 'quaternion' && times.length >= 2) {
        for (let k = 1; k < times.length; k++) {
          const prevOff = (k - 1) * 4;
          const currOff = k * 4;
          const dot =
            values[prevOff] * values[currOff] +
            values[prevOff + 1] * values[currOff + 1] +
            values[prevOff + 2] * values[currOff + 2] +
            values[prevOff + 3] * values[currOff + 3];
          if (dot < 0) {
            values[currOff] = -values[currOff];
            values[currOff + 1] = -values[currOff + 1];
            values[currOff + 2] = -values[currOff + 2];
            values[currOff + 3] = -values[currOff + 3];
          }
        }
      }

      clip.tracks[existingIdx] = createTrackForType(oldTrack.name, times, values, meta.type, interpMode, T);
    } else {
      times = [time];
      values = [...rawVal];
      clip.tracks.push(createTrackForType(trackName, times, values, meta.type, interpMode, T));
    }

    // Expand clip & global duration if keyframe exceeds current end
    if (time > clipRec.duration) {
      clipRec.duration = Math.ceil(time * 10) / 10;
      clip.duration = clipRec.duration;
    }
    if (time > this.duration) {
      this.duration = Math.ceil(time * 10) / 10;
      this._syncCustomClipsToTimelineDuration();
    }

    this._rebindClip(entry, clipRec);
    if (!this.isPlaying && !options.skipEvaluate) {
      this._evaluateTargetAtTime(entry, this.currentTime);
    }
    if (!options.silent) {
      this._notify(true);
    }
    return { clipId: clipRec.id, trackName, time };
  }

  /**
   * Convenience: Insert Position + Rotation + Scale keyframes simultaneously at current playhead.
   * Captures all 3 values BEFORE mutating tracks so evaluating track 1 never resets track 2/3.
   */
  insertTransformKeyframes(targetKey, time = null) {
    const entry = this.targets.get(targetKey);
    if (!entry) return;
    const t = time !== null ? time : this.currentTime;
    const posVal = this.readPropertyValue(targetKey, 'position');
    const quatVal = this.readPropertyValue(targetKey, 'quaternion');
    const scaleVal = entry.type === 'light' ? null : this.readPropertyValue(targetKey, 'scale');

    if (posVal) {
      this.insertOrUpdateKeyframe(targetKey, 'position', { time: t, value: posVal, skipEvaluate: true, silent: true });
    }
    if (quatVal) {
      this.insertOrUpdateKeyframe(targetKey, 'quaternion', { time: t, value: quatVal, skipEvaluate: true, silent: true });
    }
    if (scaleVal) {
      this.insertOrUpdateKeyframe(targetKey, 'scale', { time: t, value: scaleVal, skipEvaluate: true, silent: true });
    }
    if (!this.isPlaying) {
      this._evaluateTargetAtTime(entry, this.currentTime);
    }
    this._notify(true);
  }

  deleteKeyframe(targetKey, clipId, trackName, keyIndex) {
    const entry = this.targets.get(targetKey);
    if (!entry) return;
    const rec = entry.clips.find((c) => c.id === clipId);
    if (!rec || rec.isEmbedded) return;
    const T = this.THREE_LIB;

    const trIdx = rec.clip.tracks.findIndex((tr) => tr.name === trackName);
    if (trIdx === -1) return;
    const tr = rec.clip.tracks[trIdx];
    const stride = tr.getValueSize();

    const times = Array.from(tr.times);
    const values = Array.from(tr.values);
    if (keyIndex < 0 || keyIndex >= times.length) return;

    times.splice(keyIndex, 1);
    values.splice(keyIndex * stride, stride);

    if (times.length === 0) {
      rec.clip.tracks.splice(trIdx, 1);
    } else {
      const meta = this._inferTrackType(tr);
      const interp = interpolationConstantToId(tr.getInterpolation(), T);
      rec.clip.tracks[trIdx] = createTrackForType(tr.name, times, values, meta, interp, T);
    }

    this._rebindClip(entry, rec);
    if (!this.isPlaying) {
      this._evaluateTargetAtTime(entry, this.currentTime);
    }
    this._notify(true);
  }

  moveKeyframe(targetKey, clipId, trackName, keyIndex, newTime) {
    const entry = this.targets.get(targetKey);
    if (!entry) return;
    const rec = entry.clips.find((c) => c.id === clipId);
    if (!rec || rec.isEmbedded) return;
    const T = this.THREE_LIB;

    const trIdx = rec.clip.tracks.findIndex((tr) => tr.name === trackName);
    if (trIdx === -1) return;
    const tr = rec.clip.tracks[trIdx];
    const stride = tr.getValueSize();
    const clampedTime = Math.max(0, Number(newTime.toFixed(3)));

    const pairs = [];
    for (let i = 0; i < tr.times.length; i++) {
      pairs.push({
        time: i === keyIndex ? clampedTime : tr.times[i],
        vals: Array.from(tr.values.slice(i * stride, (i + 1) * stride)),
        isMoved: i === keyIndex
      });
    }
    pairs.sort((a, b) => a.time - b.time);
    const newKeyIndex = Math.max(0, pairs.findIndex((p) => p.isMoved));

    const times = pairs.map((p) => p.time);
    const values = pairs.flatMap((p) => p.vals);
    const meta = this._inferTrackType(tr);
    const interp = interpolationConstantToId(tr.getInterpolation(), T);
    rec.clip.tracks[trIdx] = createTrackForType(tr.name, times, values, meta, interp, T);

    if (clampedTime > rec.duration) {
      rec.duration = Math.ceil(clampedTime * 10) / 10;
      rec.clip.duration = rec.duration;
    }
    if (clampedTime > this.duration) {
      this.duration = Math.ceil(clampedTime * 10) / 10;
      this._syncCustomClipsToTimelineDuration();
    }

    this._rebindClip(entry, rec);
    if (!this.isPlaying) {
      this._evaluateTargetAtTime(entry, this.currentTime);
    }
    this._notify(true);
    return { newKeyIndex, time: clampedTime };
  }

  setTrackInterpolation(targetKey, clipId, trackName, mode) {
    const entry = this.targets.get(targetKey);
    if (!entry) return;
    const rec = entry.clips.find((c) => c.id === clipId);
    if (!rec) return;
    const T = this.THREE_LIB;

    const tr = rec.clip.tracks.find((t) => t.name === trackName);
    if (!tr) return;
    rec.trackEasing = rec.trackEasing || {};
    rec.trackEasing[trackName] = mode;

    let interpConst = resolveInterpolationConstant(mode, T);
    if (this._inferTrackType(tr) === 'quaternion' && interpConst === T.InterpolateSmooth) {
      // Smooth quaternion easing is applied in _buildActionForRecord via Hermite-eased SLERP
      interpConst = T.InterpolateLinear;
    }
    tr.setInterpolation(interpConst);
    this._rebindClip(entry, rec);
    if (!this.isPlaying) {
      this._evaluateTargetAtTime(entry, this.currentTime);
    }
    this._notify(true);
  }

  /**
   * Bulk-sets interpolation mode ('linear' | 'smooth' | 'step') on EVERY track in a clip.
   * Essential for rig clips with 15-30+ bone tracks.
   */
  setAllTracksInterpolation(targetKey, clipId, mode) {
    const entry = this.targets.get(targetKey);
    if (!entry) return;
    const rec = entry.clips.find((c) => c.id === clipId);
    if (!rec || !rec.clip || !Array.isArray(rec.clip.tracks)) return;
    const T = this.THREE_LIB;

    rec.trackEasing = rec.trackEasing || {};
    rec.clip.tracks.forEach((tr) => {
      rec.trackEasing[tr.name] = mode;
      let interpConst = resolveInterpolationConstant(mode, T);
      if (this._inferTrackType(tr) === 'quaternion' && interpConst === T.InterpolateSmooth) {
        interpConst = T.InterpolateLinear;
      }
      tr.setInterpolation(interpConst);
    });
    this._rebindClip(entry, rec);
    if (!this.isPlaying) {
      this._evaluateTargetAtTime(entry, this.currentTime);
    }
    this._notify(true);
  }

  toggleTrackMute(targetKey, clipId, trackName) {
    const entry = this.targets.get(targetKey);
    if (!entry) return;
    const rec = entry.clips.find((c) => c.id === clipId);
    if (!rec) return;
    rec.mutedTracks[trackName] = !rec.mutedTracks[trackName];
    this._rebindClip(entry, rec);
    if (!this.isPlaying) this._evaluateTargetAtTime(entry, this.currentTime);
    this._notify(true);
  }

  toggleTrackSolo(targetKey, clipId, trackName) {
    const entry = this.targets.get(targetKey);
    if (!entry) return;
    const rec = entry.clips.find((c) => c.id === clipId);
    if (!rec) return;
    rec.soloTracks[trackName] = !rec.soloTracks[trackName];
    this._rebindClip(entry, rec);
    if (!this.isPlaying) this._evaluateTargetAtTime(entry, this.currentTime);
    this._notify(true);
  }

  /**
   * 1-Click Motion Presets: generates editable, smooth keyframes on ANY studio object or imported model,
   * starting at the current timeline marker (`this.currentTime`).
   *
   * By default (`mode: 'merge'`), merges preset keyframes directly into the target's active editable clip
   * at `this.currentTime` WITHOUT clearing any existing custom keyframes or previously applied presets!
   * Pass `{ mode: 'newClip' }` to create a separate clip instead.
   */
  applyQuickPreset(targetKey, presetId, optionsOrDuration = null) {
    const entry = this.targets.get(targetKey);
    if (!entry || !entry.object) return null;

    const preset = QUICK_MOTION_PRESETS.find((p) => p.id === presetId);
    if (!preset) return null;

    const opts =
      typeof optionsOrDuration === 'object' && optionsOrDuration !== null
        ? optionsOrDuration
        : { duration: optionsOrDuration };
    const mode = opts.mode || 'merge'; // 'merge' (default, non-destructive) | 'newClip'
    const customDuration = opts.duration !== undefined && opts.duration !== null ? Number(opts.duration) : null;

    const startTime = Math.max(0, Number((this.currentTime || 0).toFixed(3)));
    const remaining = Math.max(0, this.duration - startTime);
    const defaultDur = remaining >= 1.0 ? Math.min(remaining, 3.0) : Math.min(this.duration, 3.0);
    const dur = Math.max(0.5, Number(customDuration ?? defaultDur ?? 3.0));
    const endTime = Number((startTime + dur).toFixed(3));
    const targetClipDur = Math.max(this.duration, endTime);

    // Evaluate existing animation at startTime BEFORE capturing base pose so layered/sequenced presets
    // smoothly continue from wherever previous keyframes placed the object at `startTime`!
    this._evaluateTargetAtTime(entry, startTime);

    const obj = entry.object;
    const rp = entry.restPose || {
      position: [obj.position.x, obj.position.y, obj.position.z],
      quaternion: [obj.quaternion.x, obj.quaternion.y, obj.quaternion.z, obj.quaternion.w],
      scale: [obj.scale.x, obj.scale.y, obj.scale.z]
    };

    const px = Number.isFinite(obj.position.x) ? obj.position.x : rp.position[0];
    const py = Number.isFinite(obj.position.y) ? obj.position.y : rp.position[1];
    const pz = Number.isFinite(obj.position.z) ? obj.position.z : rp.position[2];
    const baseQ = obj.quaternion ? obj.quaternion.clone() : new THREE.Quaternion(...rp.quaternion);
    // For scale, fall back to restPose if current scale at startTime is collapsed (e.g. before a popIn)
    const liveScaleTiny = Math.abs(obj.scale.x) < 0.05 && Math.abs(obj.scale.y) < 0.05 && Math.abs(obj.scale.z) < 0.05;
    const sx = liveScaleTiny ? rp.scale[0] : obj.scale.x;
    const sy = liveScaleTiny ? rp.scale[1] : obj.scale.y;
    const sz = liveScaleTiny ? rp.scale[2] : obj.scale.z;

    let rec = null;
    let wasEmptyClip = true;

    if (mode === 'merge') {
      // Reuse active editable clip (or any enabled editable clip) so ALL existing keyframes & presets stay intact!
      rec =
        entry.clips.find((c) => c.id === entry.activeClipId && !c.isEmbedded) ||
        entry.clips.find((c) => !c.isEmbedded && c.enabled) ||
        entry.clips.find((c) => !c.isEmbedded) ||
        null;

      if (rec) {
        wasEmptyClip = !rec.clip || rec.clip.tracks.length === 0;
        entry.activeClipId = rec.id;
        rec.enabled = true;
        if (rec.weight <= 0) rec.weight = 1.0;
        if (targetClipDur > rec.duration) {
          rec.duration = targetClipDur;
          if (rec.clip) rec.clip.duration = targetClipDur;
        }
      }
    }

    if (!rec) {
      rec = this.createCustomClip(targetKey, preset.name, targetClipDur);
      if (!rec) return null;
      wasEmptyClip = true;
      rec.customDurationLocked = customDuration !== null;
      if (mode === 'newClip') {
        entry.clips.forEach((c) => {
          c.enabled = c.id === rec.id;
          c.weight = c.id === rec.id ? 1.0 : 0.0;
        });
      }
    }

    this.timelineTargetKeys.add(targetKey);

    const addKey = (prop, offsetSec, val, interp = 'smooth') => {
      this.insertOrUpdateKeyframe(targetKey, prop, {
        clipId: rec.id,
        time: Number((startTime + offsetSec).toFixed(3)),
        value: val,
        interpolation: interp,
        skipEvaluate: true,
        silent: true
      });
    };

    if (presetId === 'float') {
      const lift = 0.25;
      addKey('position', 0, [px, py, pz], 'smooth');
      addKey('position', dur * 0.5, [px, py + lift, pz], 'smooth');
      addKey('position', dur, [px, py, pz], 'smooth');
      if (wasEmptyClip) rec.loopMode = 'repeat';
    } else if (presetId === 'spin') {
      const steps = 4;
      for (let i = 0; i <= steps; i++) {
        const angle = (i / steps) * Math.PI * 2;
        const dq = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle);
        const q = baseQ.clone().multiply(dq);
        addKey('quaternion', (i / steps) * dur, [q.x, q.y, q.z, q.w], 'linear');
      }
      if (wasEmptyClip) rec.loopMode = 'repeat';
    } else if (presetId === 'pulse') {
      addKey('scale', 0, [sx, sy, sz], 'smooth');
      addKey('scale', dur * 0.5, [sx * 1.18, sy * 1.18, sz * 1.18], 'smooth');
      addKey('scale', dur, [sx, sy, sz], 'smooth');
      if (wasEmptyClip) rec.loopMode = 'repeat';
    } else if (presetId === 'bounce') {
      addKey('position', 0, [px, py, pz], 'smooth');
      addKey('scale', 0, [sx * 1.12, sy * 0.88, sz * 1.12], 'smooth');
      addKey('position', dur * 0.22, [px, py + 0.45, pz], 'smooth');
      addKey('scale', dur * 0.22, [sx * 0.92, sy * 1.1, sz * 0.92], 'smooth');
      addKey('position', dur * 0.5, [px, py, pz], 'smooth');
      addKey('scale', dur * 0.5, [sx * 1.12, sy * 0.88, sz * 1.12], 'smooth');
      addKey('position', dur * 0.72, [px, py + 0.22, pz], 'smooth');
      addKey('scale', dur * 0.72, [sx * 0.96, sy * 1.05, sz * 0.96], 'smooth');
      addKey('position', dur, [px, py, pz], 'smooth');
      addKey('scale', dur, [sx, sy, sz], 'smooth');
      if (wasEmptyClip) rec.loopMode = 'repeat';
    } else if (presetId === 'swing') {
      const tilt = 0.35; // ~20 deg
      const qLeft = baseQ.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), tilt));
      const qRight = baseQ.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -tilt));
      addKey('quaternion', 0, [baseQ.x, baseQ.y, baseQ.z, baseQ.w], 'smooth');
      addKey('quaternion', dur * 0.25, [qLeft.x, qLeft.y, qLeft.z, qLeft.w], 'smooth');
      addKey('quaternion', dur * 0.5, [baseQ.x, baseQ.y, baseQ.z, baseQ.w], 'smooth');
      addKey('quaternion', dur * 0.75, [qRight.x, qRight.y, qRight.z, qRight.w], 'smooth');
      addKey('quaternion', dur, [baseQ.x, baseQ.y, baseQ.z, baseQ.w], 'smooth');
      if (wasEmptyClip) rec.loopMode = 'repeat';
    } else if (presetId === 'popIn') {
      addKey('scale', 0, [0.01, 0.01, 0.01], 'smooth');
      addKey('scale', dur * 0.65, [sx * 1.14, sy * 1.14, sz * 1.14], 'smooth');
      addKey('scale', dur, [sx, sy, sz], 'smooth');
      if (wasEmptyClip) {
        rec.loopMode = 'once';
        rec.clampWhenFinished = true;
      }
    } else if (presetId === 'fadeIn') {
      addKey('material.opacity', 0, [0.0], 'smooth');
      addKey('material.opacity', dur, [1.0], 'smooth');
      if (wasEmptyClip) {
        rec.loopMode = 'once';
        rec.clampWhenFinished = true;
      }
    }

    this._syncTargetActions(entry);
    this.seek(startTime);
    this.play();
    return rec;
  }

  /**
   * Applies a skeletal Rig Animation Preset (Humanoid, Quadruped, Avian, or Custom Chain)
   * directly onto an Armature target starting at the current timeline playhead.
   * Supports layering/chaining (`mode: 'merge'`) or creating a separate clip (`mode: 'newClip'`),
   * plus configurable `intensity` and `speed`.
   */
  applyRigPreset(targetKey, presetId, options = {}) {
    const entry = this.targets.get(targetKey);
    if (!entry || !entry.object) return null;
    const presetMeta = getRigPresetById(presetId);
    if (!presetMeta) return null;

    const mode = options.mode === 'newClip' ? 'newClip' : 'merge';
    const defaultStart = mode === 'newClip' ? 0 : this.currentTime;
    const startTime = Math.max(0, Number((options.startTime !== undefined ? options.startTime : defaultStart).toFixed(3)));
    const effectiveFlipFacing = options.flipFacing !== undefined
      ? Boolean(options.flipFacing)
      : Boolean(entry.object?.userData?.facingFlipped);
    const sampled = sampleRigPresetTracks(entry.object, presetId, this.THREE_LIB, {
      startTime,
      intensity: options.intensity ?? 1.0,
      speed: options.speed ?? 1.0,
      flipFacing: effectiveFlipFacing,
      reverse: Boolean(options.reverse)
    });
    if (!sampled || !sampled.tracks || sampled.tracks.length === 0) return null;

    const endTime = Number((startTime + sampled.duration).toFixed(3));
    let clipRec = null;

    if (mode === 'merge') {
      const active = entry.clips.find((c) => c.id === entry.activeClipId && !c.isEmbedded);
      if (active) {
        clipRec = active;
      } else {
        const anyCustom = entry.clips.find((c) => !c.isEmbedded);
        if (anyCustom) {
          clipRec = anyCustom;
          entry.activeClipId = anyCustom.id;
          anyCustom.enabled = true;
          if (!anyCustom.weight) anyCustom.weight = 1.0;
        }
      }
    }

    if (!clipRec) {
      const clipDur = Math.max(this.duration, endTime);
      clipRec = this.createCustomClip(targetKey, presetMeta.name, clipDur);
      if (!clipRec) return null;
      clipRec.loopMode = sampled.loopMode || 'repeat';
      if (mode === 'newClip') {
        clipRec.customDurationLocked = true;
        clipRec.duration = Math.max(0.25, endTime);
        clipRec.clip.duration = clipRec.duration;
        entry.clips.forEach((c) => {
          c.enabled = c.id === clipRec.id;
          c.weight = c.id === clipRec.id ? 1.0 : 0.0;
        });
      }
    }

    this.timelineTargetKeys.add(targetKey);

    // Insert all sampled bone quaternion/position tracks into the clip
    sampled.tracks.forEach((tr) => {
      for (let i = 0; i < tr.times.length; i++) {
        this.insertOrUpdateKeyframe(targetKey, tr.propertyPath, {
          clipId: clipRec.id,
          time: tr.times[i],
          value: tr.values[i],
          interpolation: 'linear',
          skipEvaluate: true,
          silent: true
        });
      }
    });

    if (endTime > this.duration) {
      this.duration = Math.ceil(endTime * 10) / 10;
      this._syncCustomClipsToTimelineDuration();
    } else if (clipRec.duration < endTime) {
      clipRec.duration = Math.ceil(endTime * 10) / 10;
      clipRec.clip.duration = clipRec.duration;
    }

    this._syncTargetActions(entry);
    this.seek(startTime);
    if (options.autoPlay !== false) {
      this.play();
    } else if (!options.silent) {
      this._notify(true);
    }
    return clipRec;
  }

  /**
   * Time-reverses every keyframe track in an editable clip (t -> minT + maxT - t)
   * so any animation (rig preset, motion preset, or custom keyframes) plays backwards/forwards.
   */
  reverseClip(targetKey, clipId = null) {
    const entry = this.targets.get(targetKey);
    if (!entry) return false;
    const rec = entry.clips.find((c) => c.id === (clipId || entry.activeClipId));
    if (!rec || !rec.clip || !Array.isArray(rec.clip.tracks) || rec.clip.tracks.length === 0) {
      return false;
    }

    // If embedded clip, duplicate to editable first so we never mutate read-only GLTF clip
    let targetRec = rec;
    if (rec.isEmbedded) {
      targetRec = this.duplicateClipAsEditable(targetKey, rec.id);
      if (!targetRec) return false;
    }

    // Find global [minT, maxT] span across all tracks in this clip
    let minT = Infinity;
    let maxT = -Infinity;
    targetRec.clip.tracks.forEach((tr) => {
      if (tr.times && tr.times.length > 0) {
        if (tr.times[0] < minT) minT = tr.times[0];
        if (tr.times[tr.times.length - 1] > maxT) maxT = tr.times[tr.times.length - 1];
      }
    });
    if (!Number.isFinite(minT) || !Number.isFinite(maxT) || maxT <= minT) return false;

    const T = this.THREE_LIB;
    targetRec.clip.tracks = targetRec.clip.tracks.map((tr) => {
      const n = tr.times.length;
      const stride = tr.getValueSize();
      const newTimes = new Float32Array(n);
      const newValues = new tr.values.constructor(n * stride);
      for (let i = 0; i < n; i++) {
        const srcIdx = n - 1 - i;
        newTimes[i] = Number((minT + maxT - tr.times[srcIdx]).toFixed(4));
        for (let k = 0; k < stride; k++) {
          newValues[i * stride + k] = tr.values[srcIdx * stride + k];
        }
      }
      const TrackCtor = tr.constructor || T.KeyframeTrack;
      const rebuilt = new TrackCtor(tr.name, newTimes, newValues, tr.getInterpolation());
      return rebuilt;
    });

    this.restoreRestPose(targetKey);
    this._rebindClip(entry, targetRec);
    this._evaluateTargetAtTime(entry, this.currentTime);
    this._notify(true);
    return true;
  }

  /**
   * Flips an Armature rig clip's front/back orientation (+Z <-> -Z) in-place using
   * exact 180-degree Y-axis quaternion conjugation and Left/Right bone track swapping.
   * Useful when a character mesh faces backwards relative to the default rig orientation.
   */
  flipRigClipFacing(targetKey, clipId = null) {
    const entry = this.targets.get(targetKey);
    if (!entry || entry.type !== 'armature' || !entry.object) return false;
    const rec = entry.clips.find((c) => c.id === (clipId || entry.activeClipId));
    if (!rec || !rec.clip || !Array.isArray(rec.clip.tracks) || rec.clip.tracks.length === 0) {
      return false;
    }

    let targetRec = rec;
    if (rec.isEmbedded) {
      targetRec = this.duplicateClipAsEditable(targetKey, rec.id);
      if (!targetRec) return false;
    }

    const T = this.THREE_LIB;
    const boneByName = new Map();
    entry.object.traverse((node) => {
      if (node.isBone && node.name) {
        boneByName.set(node.name, node);
      }
    });

    const getRestQ = (bone) => {
      const rq = bone?.userData?.restQuaternion;
      return Array.isArray(rq)
        ? new T.Quaternion(rq[0], rq[1], rq[2], rq[3])
        : new T.Quaternion(0, 0, 0, 1);
    };
    const getRestP = (bone) => {
      const rp = bone?.userData?.restPosition;
      return Array.isArray(rp)
        ? new T.Vector3(rp[0], rp[1], rp[2])
        : (bone ? bone.position.clone() : new T.Vector3());
    };
    const swapLRName = (name) => {
      if (/_L$/i.test(name)) return name.replace(/_L$/i, '_R');
      if (/_R$/i.test(name)) return name.replace(/_R$/i, '_L');
      if (/\.L$/i.test(name)) return name.replace(/\.L$/i, '.R');
      if (/\.R$/i.test(name)) return name.replace(/\.R$/i, '.L');
      return name;
    };

    const invSrcRestQ = new T.Quaternion();
    const keyQ = new T.Quaternion();
    const deltaQ = new T.Quaternion();
    const outQ = new T.Quaternion();

    targetRec.clip.tracks = targetRec.clip.tracks.map((tr) => {
      const dotIdx = tr.name.lastIndexOf('.');
      if (dotIdx === -1) return tr;
      const srcBoneName = tr.name.slice(0, dotIdx);
      const prop = tr.name.slice(dotIdx + 1);
      const srcBone = boneByName.get(srcBoneName);
      if (!srcBone) return tr;

      const swappedName = swapLRName(srcBoneName);
      const dstBone = boneByName.get(swappedName) || srcBone;
      const dstTrackName = `${dstBone.name}.${prop}`;
      const n = tr.times.length;

      if (prop === 'quaternion') {
        const srcRestQ = getRestQ(srcBone);
        const dstRestQ = getRestQ(dstBone);
        invSrcRestQ.copy(srcRestQ).invert();
        const newValues = new Float32Array(n * 4);
        for (let i = 0; i < n; i++) {
          keyQ.set(
            tr.values[i * 4],
            tr.values[i * 4 + 1],
            tr.values[i * 4 + 2],
            tr.values[i * 4 + 3]
          );
          deltaQ.copy(invSrcRestQ).multiply(keyQ);
          // Exact 180-deg Y conjugation: Qy * deltaQ * Qy^-1 = (-x, +y, -z, w)
          deltaQ.x = -deltaQ.x;
          deltaQ.z = -deltaQ.z;
          outQ.copy(dstRestQ).multiply(deltaQ).normalize();
          newValues[i * 4] = outQ.x;
          newValues[i * 4 + 1] = outQ.y;
          newValues[i * 4 + 2] = outQ.z;
          newValues[i * 4 + 3] = outQ.w;
        }
        return new T.QuaternionKeyframeTrack(dstTrackName, Float32Array.from(tr.times), newValues, tr.getInterpolation());
      }

      if (prop === 'position') {
        const srcRestP = getRestP(srcBone);
        const dstRestP = getRestP(dstBone);
        const newValues = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
          const dx = tr.values[i * 3] - srcRestP.x;
          const dy = tr.values[i * 3 + 1] - srcRestP.y;
          const dz = tr.values[i * 3 + 2] - srcRestP.z;
          newValues[i * 3] = dstRestP.x - dx;
          newValues[i * 3 + 1] = dstRestP.y + dy;
          newValues[i * 3 + 2] = dstRestP.z - dz;
        }
        return new T.VectorKeyframeTrack(dstTrackName, Float32Array.from(tr.times), newValues, tr.getInterpolation());
      }

      const TrackCtor = tr.constructor || T.KeyframeTrack;
      return new TrackCtor(dstTrackName, Float32Array.from(tr.times), tr.values.slice(), tr.getInterpolation());
    });

    this.restoreRestPose(targetKey);
    this._rebindClip(entry, targetRec);
    this._evaluateTargetAtTime(entry, this.currentTime);
    this._notify(true);
    return true;
  }

  _inferTrackType(track) {
    const valType = String(track?.ValueTypeName || '').toLowerCase();
    if (valType.includes('quaternion')) return 'quaternion';
    if (valType.includes('vector')) return 'vector';
    if (valType.includes('bool')) return 'boolean';
    if (valType.includes('color')) return 'color';
    return 'number';
  }

  // ============================================================================
  // MIXER ACTION BINDING & PLAYBACK LOOP (Section 2 & 5)
  // ============================================================================

  _buildActionForRecord(entry, rec) {
    const T = this.THREE_LIB;
    if (rec.action) {
      rec.action.stop();
      entry.mixer.uncacheAction(rec._runtimeClip || rec.clip, entry.object);
      if (rec._runtimeClip && rec._runtimeClip !== rec.clip) {
        entry.mixer.uncacheClip(rec._runtimeClip);
      }
      rec.action = null;
    }

    // Apply Mute/Solo filtering, Quaternion Smooth-Easing, and Additive Rest-Pose Deltas
    // into a lightweight runtime clip view (leaving original authored keyframes untouched!)
    const hasSolo = Object.values(rec.soloTracks || {}).some(Boolean);
    const filteredTracks = (rec.clip?.tracks || []).filter((tr) => {
      if (hasSolo) return Boolean(rec.soloTracks[tr.name]);
      return !rec.mutedTracks?.[tr.name];
    });

    const isAdditive = rec.blendMode === 'additive';
    let modifiedAny = filteredTracks.length !== (rec.clip?.tracks?.length || 0);
    const processedTracks = filteredTracks.map((tr) => {
      let outTrack = tr;
      if (this._inferTrackType(outTrack) === 'quaternion' && rec.trackEasing?.[outTrack.name] === 'smooth') {
        outTrack = buildSmoothQuaternionTrack(outTrack, T);
        modifiedAny = true;
      }
      if (isAdditive) {
        outTrack = buildAdditiveRuntimeTrack(outTrack, entry, T);
        modifiedAny = true;
      }
      return outTrack;
    });

    const runtimeClip = modifiedAny
      ? new T.AnimationClip(`${rec.clip.name}_runtime`, rec.clip.duration, processedTracks)
      : rec.clip;

    rec._runtimeClip = runtimeClip;
    const blendModeConst =
      rec.blendMode === 'additive'
        ? T.AdditiveAnimationBlendMode
        : T.NormalAnimationBlendMode;

    const action = entry.mixer.clipAction(runtimeClip, entry.object, blendModeConst);
    action.setLoop(resolveLoopConstant(rec.loopMode, T), Infinity);
    action.clampWhenFinished = Boolean(rec.clampWhenFinished);
    action.setEffectiveTimeScale(Number(rec.timeScale ?? 1.0));
    action.setEffectiveWeight(rec.enabled ? Number(rec.weight ?? 1.0) : 0);
    action.enabled = Boolean(rec.enabled);
    if (rec.enabled) {
      action.play();
    } else {
      action.stop();
    }
    rec.action = action;
  }

  _rebindClip(entry, rec) {
    try {
      entry.mixer.uncacheClip(rec.clip);
    } catch { /* ignore */ }
    this._buildActionForRecord(entry, rec);
  }

  _syncTargetActions(entry) {
    entry.clips.forEach((rec) => {
      if (!rec.action) {
        this._buildActionForRecord(entry, rec);
      } else {
        const T = this.THREE_LIB;
        rec.action.setLoop(resolveLoopConstant(rec.loopMode, T), Infinity);
        rec.action.clampWhenFinished = Boolean(rec.clampWhenFinished);
        rec.action.setEffectiveTimeScale(Number(rec.timeScale ?? 1.0));
        rec.action.setEffectiveWeight(rec.enabled ? Number(rec.weight ?? 1.0) : 0);
        rec.action.enabled = Boolean(rec.enabled);
        if (rec.enabled) {
          if (!rec.action.isRunning()) rec.action.play();
        } else {
          rec.action.stop();
        }
      }
    });

    // Track whether a light's intensity is actively driven by an animation clip
    if (entry.object?.isLight && entry.object.userData) {
      const hasIntensityTrack = entry.clips.some(
        (rec) => rec.enabled && rec.clip?.tracks?.some((tr) => tr.name === '.intensity' || tr.name === 'intensity')
      );
      entry.object.userData.__isIntensityAnimated = hasIntensityTrack;
    }
  }

  _syncCustomClipsToTimelineDuration() {
    this.targets.forEach((entry) => {
      entry.clips.forEach((rec) => {
        if (!rec.isEmbedded && !rec.customDurationLocked) {
          rec.duration = this.duration;
          if (rec.clip) rec.clip.duration = this.duration;
          if (rec._runtimeClip) rec._runtimeClip.duration = this.duration;
        }
      });
    });
  }

  /**
   * Propagates an animated Group pivot's transform, visibility, and material tracks
   * onto all of its member objects in anchor-local space (composing cleanly with member-level animations).
   */
  _propagateGroupToMembers(entry, activeClips, options = {}) {
    if (!entry?.isGroupTarget || !entry.object || !entry.restPose) return;
    const memberKeys = Array.isArray(entry.memberKeys) ? entry.memberKeys : [];
    if (memberKeys.length === 0) return;

    const pivot = entry.object;
    const rp = entry.restPose;

    const restPos = new THREE.Vector3(rp.position[0], rp.position[1], rp.position[2]);
    const restQuat = new THREE.Quaternion(rp.quaternion[0], rp.quaternion[1], rp.quaternion[2], rp.quaternion[3]);
    const restScale = new THREE.Vector3(
      Math.abs(rp.scale[0]) > 1e-5 ? rp.scale[0] : 1,
      Math.abs(rp.scale[1]) > 1e-5 ? rp.scale[1] : 1,
      Math.abs(rp.scale[2]) > 1e-5 ? rp.scale[2] : 1
    );
    const restPivotMatrix = new THREE.Matrix4().compose(restPos, restQuat, restScale);
    const invRestPivot = restPivotMatrix.clone().invert();

    const curPivotMatrix = new THREE.Matrix4().compose(
      new THREE.Vector3(pivot.position.x, pivot.position.y, pivot.position.z),
      new THREE.Quaternion(pivot.quaternion.x, pivot.quaternion.y, pivot.quaternion.z, pivot.quaternion.w),
      new THREE.Vector3(pivot.scale.x, pivot.scale.y, pivot.scale.z)
    );
    const deltaMatrix = new THREE.Matrix4().multiplyMatrices(curPivotMatrix, invRestPivot);

    // Check which material tracks are actively animated on this group
    const activeTrackNames = new Set();
    (activeClips || []).forEach((rec) => {
      (rec._runtimeClip?.tracks || []).forEach((tr) => activeTrackNames.add(normalizePropertyPath(tr.name)));
    });
    const hasOpacityTrack = activeTrackNames.has('material.opacity');
    const hasColorTrack = activeTrackNames.has('material.color');
    const hasEmissiveTrack = activeTrackNames.has('material.emissiveIntensity');
    const hasRoughnessTrack = activeTrackNames.has('material.roughness');
    const hasVisibilityTrack = activeTrackNames.has('visible');
    const hasTransformTrack =
      Boolean(options.forceTransform) ||
      activeTrackNames.has('position') ||
      activeTrackNames.has('quaternion') ||
      activeTrackNames.has('scale');

    // Compute inverse scope world matrix so nested members (e.g., GLB sub-meshes inside scaled models)
    // AND MindAR-tracked targets in ARExperience transform in exact group scope space!
    const scopeObj = entry.scopeObject || null;
    let invScopeWorld = null;
    if (scopeObj && typeof scopeObj.updateMatrixWorld === 'function') {
      scopeObj.updateMatrixWorld(true);
      invScopeWorld = new THREE.Matrix4().copy(scopeObj.matrixWorld).invert();
    }

    const tmpPos = new THREE.Vector3();
    const tmpQuat = new THREE.Quaternion();
    const tmpScale = new THREE.Vector3();
    const memberBaseMat = new THREE.Matrix4();
    const parentInScopeMat = new THREE.Matrix4();
    const invParentInScopeMat = new THREE.Matrix4();
    const memberInScopeMat = new THREE.Matrix4();
    const targetInScopeMat = new THREE.Matrix4();
    const finalMat = new THREE.Matrix4();

    const memberObjectsInGroup = new Set();
    for (let i = 0; i < memberKeys.length; i++) {
      const me = this.targets.get(memberKeys[i]);
      if (me?.object) memberObjectsInGroup.add(me.object);
    }

    for (let i = 0; i < memberKeys.length; i++) {
      const mEntry = this.targets.get(memberKeys[i]);
      if (!mEntry || !mEntry.object) continue;
      if (typeof window !== 'undefined' && window.__isGizmoDragging && window.__activeGizmoTarget === mEntry.object) {
        continue;
      }

      const mObj = mEntry.object;
      // Avoid double-transforming a scatter layer when its Host Target Surface is already in this same group
      // (the scatter layer's host-follower automatically rides along with the host's animated matrix!)
      let scatterHostAlreadyInGroup = false;
      if (mEntry.type === 'scatterLayer' && mObj.userData?.__scatterHostObj) {
        let hCurr = mObj.userData.__scatterHostObj;
        while (hCurr) {
          if (memberObjectsInGroup.has(hCurr)) {
            scatterHostAlreadyInGroup = true;
            break;
          }
          hCurr = hCurr.parent;
        }
      }

      if (hasTransformTrack && !scatterHostAlreadyInGroup) {
        const memberHasOwnAnim = mEntry.clips.some((c) => c.enabled && c.action && c._runtimeClip?.tracks?.length > 0);
        if (memberHasOwnAnim) {
          // Compose on top of member's own animated pose (already evaluated in Pass 1!)
          memberBaseMat.compose(
            new THREE.Vector3(mObj.position.x, mObj.position.y, mObj.position.z),
            new THREE.Quaternion(mObj.quaternion.x, mObj.quaternion.y, mObj.quaternion.z, mObj.quaternion.w),
            new THREE.Vector3(mObj.scale.x, mObj.scale.y, mObj.scale.z)
          );
        } else if (mEntry.restPose) {
          const mrp = mEntry.restPose;
          memberBaseMat.compose(
            new THREE.Vector3(mrp.position[0], mrp.position[1], mrp.position[2]),
            new THREE.Quaternion(mrp.quaternion[0], mrp.quaternion[1], mrp.quaternion[2], mrp.quaternion[3]),
            new THREE.Vector3(mrp.scale[0], mrp.scale[1], mrp.scale[2])
          );
        } else {
          continue;
        }

        const hasNonRootParent = Boolean(mObj.parent && mObj.parent !== scopeObj && !mObj.parent.isScene);
        if (hasNonRootParent) {
          mObj.parent.updateMatrixWorld(true);
          if (invScopeWorld) {
            parentInScopeMat.multiplyMatrices(invScopeWorld, mObj.parent.matrixWorld);
          } else {
            parentInScopeMat.copy(mObj.parent.matrixWorld);
          }
          invParentInScopeMat.copy(parentInScopeMat).invert();
          memberInScopeMat.multiplyMatrices(parentInScopeMat, memberBaseMat);
          targetInScopeMat.multiplyMatrices(deltaMatrix, memberInScopeMat);
          finalMat.multiplyMatrices(invParentInScopeMat, targetInScopeMat);
        } else {
          finalMat.multiplyMatrices(deltaMatrix, memberBaseMat);
        }

        finalMat.decompose(tmpPos, tmpQuat, tmpScale);
        mObj.position.set(tmpPos.x, tmpPos.y, tmpPos.z);
        mObj.quaternion.set(tmpQuat.x, tmpQuat.y, tmpQuat.z, tmpQuat.w);
        mObj.scale.set(tmpScale.x, tmpScale.y, tmpScale.z);
        mObj.updateMatrixWorld(true);
      }

      if (hasVisibilityTrack) {
        const baseVis = mEntry.restPose ? mEntry.restPose.visible !== false : true;
        mObj.visible = Boolean(pivot.visible) && baseVis;
      }

      if ((hasOpacityTrack || hasColorTrack || hasEmissiveTrack || hasRoughnessTrack) && pivot.material) {
        const applyMatToMesh = (node) => {
          if (!node.isMesh || !node.material) return;
          const mats = Array.isArray(node.material) ? node.material : [node.material];
          mats.forEach((mat) => {
            if (!mat) return;
            if (hasOpacityTrack) {
              mat.transparent = true;
              mat.opacity = Number(pivot.material.opacity ?? 1);
            }
            if (hasColorTrack && mat.color && pivot.material.color) {
              mat.color.setRGB(pivot.material.color.r, pivot.material.color.g, pivot.material.color.b);
            }
            if (hasEmissiveTrack && mat.emissiveIntensity !== undefined) {
              mat.emissiveIntensity = Number(pivot.material.emissiveIntensity ?? 0);
            }
            if (hasRoughnessTrack && mat.roughness !== undefined) {
              mat.roughness = Number(pivot.material.roughness ?? 0.5);
            }
          });
        };
        if (typeof mObj.traverse === 'function') {
          mObj.traverse(applyMatToMesh);
        } else {
          applyMatToMesh(mObj);
        }
      }
    }

    // Keep ARTest's TransformControls group gizmo pivot visually synced while playing/scrubbing
    if (
      hasTransformTrack &&
      entry.groupId &&
      typeof document !== 'undefined' &&
      !(typeof window !== 'undefined' && window.__isGizmoDragging)
    ) {
      const sceneEl = document.querySelector('a-scene');
      const gizmoPivot = sceneEl?.object3D?.getObjectByName?.(`starwear-group-pivot-${entry.groupId}`);
      if (gizmoPivot) {
        gizmoPivot.position.set(pivot.position.x, pivot.position.y, pivot.position.z);
        gizmoPivot.quaternion.set(pivot.quaternion.x, pivot.quaternion.y, pivot.quaternion.z, pivot.quaternion.w);
        gizmoPivot.scale.set(pivot.scale.x, pivot.scale.y, pivot.scale.z);
        gizmoPivot.updateMatrixWorld(true);
      }
    }
  }

  _evaluateTargetAtTime(entry, timeSec) {
    const activeClips = entry.clips.filter((c) => c.enabled && c.action && c._runtimeClip?.tracks?.length > 0);
    if (activeClips.length === 0) return;

    // Never overwrite the object currently being dragged by TransformControls
    if (typeof window !== 'undefined' && window.__isGizmoDragging) {
      if (window.__activeGizmoTarget === entry.object) return;
      if (entry.isGroupTarget && window.__activeGizmoTarget?.userData?.groupId === entry.groupId) return;
    }

    try {
      const rawOrigin = entry.object?.userData?.__appliedOriginOffset || entry.object?.userData?.originOffset;
      const ox = Array.isArray(rawOrigin) ? (Number(rawOrigin[0]) || 0) : 0;
      const oy = Array.isArray(rawOrigin) ? (Number(rawOrigin[1]) || 0) : 0;
      const oz = Array.isArray(rawOrigin) ? (Number(rawOrigin[2]) || 0) : 0;
      const hasCustomOrigin = !entry.isGroupTarget && (Math.abs(ox) > 1e-5 || Math.abs(oy) > 1e-5 || Math.abs(oz) > 1e-5);
      const animateFromOrigin = entry.object?.userData?.animateFromOrigin !== false;

      let hasPosTrack = false;
      for (let i = 0; i < activeClips.length; i++) {
        const tracks = activeClips[i]._runtimeClip?.tracks || [];
        for (let j = 0; j < tracks.length; j++) {
          if (normalizePropertyPath(tracks[j].name) === 'position') {
            hasPosTrack = true;
            break;
          }
        }
        if (hasPosTrack) break;
      }

      // Reset position to restPose before evaluation if no position track exists and center-pivot correction
      // was or will be applied (prevents frame-to-frame drift and allows live toggling).
      if (!hasPosTrack && entry.restPose && (entry._centerPivotApplied || (hasCustomOrigin && !animateFromOrigin))) {
        entry.object.position.set(
          entry.restPose.position[0],
          entry.restPose.position[1],
          entry.restPose.position[2]
        );
      }

      // Check if any active clip uses timeline scheduling or crossfade envelopes
      const hasScheduled = activeClips.some(
        (c) =>
          (Number(c.startOffset) || 0) > 0 ||
          (c.endTime !== null && c.endTime !== undefined) ||
          (Number(c.fadeIn) || 0) > 0 ||
          (Number(c.fadeOut) || 0) > 0
      );

      if (hasScheduled) {
        let totalActiveWeight = 0;
        const safeTime = Math.max(0, Number(timeSec) || 0);
        // Reset rest pose before blended envelope evaluation so un-driven bones never stick
        if (entry.type === 'armature') {
          this.restoreRestPose(entry.targetKey);
        }
        for (let i = 0; i < activeClips.length; i++) {
          const rec = activeClips[i];
          const act = rec.action;
          const envW = computeClipEnvelopeWeight(rec, safeTime);
          act.paused = false;
          act._loopCount = -1;
          act.enabled = envW > 1e-4;
          act.setEffectiveWeight(envW);
          if (envW > 1e-4) {
            act.time = computeLocalActionTime(rec, safeTime);
            totalActiveWeight += envW;
          }
        }
        if (totalActiveWeight > 1e-4) {
          entry.mixer.update(0);
        }
      } else {
        // Ensure finished LoopOnce actions can cleanly re-evaluate at any scrubbed or looped timestamp
        for (let i = 0; i < activeClips.length; i++) {
          const rec = activeClips[i];
          const act = rec.action;
          act.paused = false;
          act.enabled = true;
          act._loopCount = -1;
          act.setEffectiveWeight(Number(rec.weight ?? 1.0));
        }
        entry.mixer.setTime(Math.max(0, Number(timeSec) || 0));
      }

      // When animateFromOrigin is disabled on an object with a custom Point of Origin,
      // compensate position so rotations and scales pivot around its geometric center instead.
      if (hasCustomOrigin && !animateFromOrigin && entry.restPose) {
        const rp = entry.restPose;
        const cLocal = new THREE.Vector3(-ox, -oy, -oz);
        const q0 = new THREE.Quaternion(rp.quaternion[0], rp.quaternion[1], rp.quaternion[2], rp.quaternion[3]);
        const s0 = new THREE.Vector3(rp.scale[0], rp.scale[1], rp.scale[2]);
        const restCenterOffset = cLocal.clone().multiply(s0).applyQuaternion(q0);

        const qCur = new THREE.Quaternion(
          entry.object.quaternion.x,
          entry.object.quaternion.y,
          entry.object.quaternion.z,
          entry.object.quaternion.w
        );
        const sCur = new THREE.Vector3(entry.object.scale.x, entry.object.scale.y, entry.object.scale.z);
        const animCenterOffset = cLocal.clone().multiply(sCur).applyQuaternion(qCur);

        entry.object.position.set(
          entry.object.position.x + restCenterOffset.x - animCenterOffset.x,
          entry.object.position.y + restCenterOffset.y - animCenterOffset.y,
          entry.object.position.z + restCenterOffset.z - animCenterOffset.z
        );
        entry._centerPivotApplied = true;
      } else {
        entry._centerPivotApplied = false;
      }

      entry.object.updateMatrixWorld(true);
      if (entry.object?.userData?.__skeletonRef && typeof entry.object.userData.__skeletonRef.update === 'function') {
        entry.object.userData.__skeletonRef.update();
      }
      if (entry.isGroupTarget) {
        this._propagateGroupToMembers(entry, activeClips);
      }
    } catch (err) {
      console.warn('[AnimationManager] setTime warning:', err);
    }
  }

  /**
   * Evaluates all targets in two passes:
   * Pass 1: Non-group targets (individual models, shapes, texts, lights)
   * Pass 2: Group targets (propagating group transforms/visibility/materials onto members)
   */
  _evaluateAllAtTime(timeSec, { syncActions = false } = {}) {
    const groups = [];
    this.targets.forEach((entry) => {
      if (entry.isGroupTarget) {
        groups.push(entry);
        return;
      }
      if (syncActions) this._syncTargetActions(entry);
      this._evaluateTargetAtTime(entry, timeSec);
    });
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      if (syncActions) this._syncTargetActions(g);
      this._evaluateTargetAtTime(g, timeSec);
    }
    this._emitPostEvaluate();
  }

  play() {
    if (this.currentTime >= this.duration - 0.005 && this.loopMode === 'once') {
      this.currentTime = 0;
    }
    this.isPlaying = true;
    this._evaluateAllAtTime(this.currentTime, { syncActions: true });
    this._notify(true);
  }

  pause() {
    this.isPlaying = false;
    this._notify(true);
  }

  togglePlay() {
    if (this.isPlaying) this.pause();
    else this.play();
  }

  stop() {
    this.isPlaying = false;
    this._pingPongDir = 1;
    this.seek(0);
    this._notify(true);
  }

  reset() {
    const wasPlaying = this.isPlaying;
    this._pingPongDir = 1;
    this.seek(0);
    if (wasPlaying) {
      this.isPlaying = true;
    }
    this._notify(true);
  }

  seek(timeSec) {
    const clamped = Math.max(0, Math.min(this.duration, Number(timeSec) || 0));
    this.currentTime = clamped;
    this._evaluateAllAtTime(clamped, { syncActions: true });
    this._notify(true);
  }

  stepFrame(direction = 1) {
    this.isPlaying = false;
    const frameDur = 1 / Math.max(1, this.fps);
    this.seek(this.currentTime + direction * frameDur);
  }

  jumpToKeyframe(direction = 1, targetKey = null) {
    const timesSet = new Set([0, this.duration]);
    const list = targetKey && this.targets.has(targetKey)
      ? [this.targets.get(targetKey)]
      : Array.from(this.targets.values());

    list.forEach((entry) => {
      const rec = entry.clips.find((c) => c.id === entry.activeClipId);
      if (!rec || !rec.clip) return;
      rec.clip.tracks.forEach((tr) => {
        for (let i = 0; i < tr.times.length; i++) {
          timesSet.add(Number(tr.times[i].toFixed(3)));
        }
      });
    });

    const sorted = Array.from(timesSet).sort((a, b) => a - b);
    if (direction > 0) {
      const next = sorted.find((t) => t > this.currentTime + 0.005);
      this.seek(next !== undefined ? next : sorted[sorted.length - 1]);
    } else {
      const prevs = sorted.filter((t) => t < this.currentTime - 0.005);
      this.seek(prevs.length > 0 ? prevs[prevs.length - 1] : 0);
    }
  }

  setDuration(dur) {
    this.duration = Math.max(0.2, Number(dur) || 5.0);
    if (this.currentTime > this.duration) this.currentTime = this.duration;
    this._syncCustomClipsToTimelineDuration();
    this._evaluateAllAtTime(this.currentTime, { syncActions: true });
    this._notify(true);
  }

  setFps(fps) {
    this.fps = Math.max(1, Math.min(120, Number(fps) || 30));
    this._notify(true);
  }

  setLoopMode(mode) {
    this.loopMode = mode || 'repeat';
    this._notify(true);
  }

  setPlaybackSpeed(speed) {
    const s = Number(speed);
    if (isFinite(s) && s !== 0) {
      this.playbackSpeed = Math.max(-4, Math.min(4, s));
      this._notify(true);
    }
  }

  /**
   * Ensures playback runs strictly forward (positive playbackSpeed & clip timeScale)
   * when initializing viewer experiences (ProductViewer, ARExperience) so saved scenes
   * never accidentally play backwards due to a lingering negative transport speed.
   */
  ensureForwardPlayback() {
    this.playbackSpeed = Math.abs(Number(this.playbackSpeed) || 1.0);
    this._pingPongDir = 1;
    let changed = false;
    this.targets.forEach((entry) => {
      let entryChanged = false;
      entry.clips.forEach((rec) => {
        if (typeof rec.timeScale === 'number' && rec.timeScale < 0) {
          rec.timeScale = Math.abs(rec.timeScale) || 1.0;
          entryChanged = true;
          changed = true;
        }
      });
      if (entryChanged) {
        this._syncTargetActions(entry);
      }
    });
    if (changed) {
      this._evaluateAllAtTime(this.currentTime);
      this._notify(true);
    }
  }

  setAutoKey(enabled) {
    this.autoKeyEnabled = Boolean(enabled);
    this._notify(true);
  }

  setArSettings({ autoPlayOnMarker, showArControls }) {
    if (autoPlayOnMarker !== undefined) this.autoPlayOnMarker = Boolean(autoPlayOnMarker);
    if (showArControls !== undefined) this.showArControls = Boolean(showArControls);
    this._notify(true);
  }

  /**
   * Main per-frame update tick called inside A-Frame / Three.js render loop.
   */
  update(deltaTimeSec) {
    if (!this.isPlaying) return;
    const rawDelta = Math.min(0.1, Math.max(0, Number(deltaTimeSec) || 0));
    if (rawDelta <= 0) return;

    const scaledDelta = rawDelta * this.playbackSpeed * (this.loopMode === 'pingpong' ? this._pingPongDir : 1);
    let nextTime = this.currentTime + scaledDelta;

    if (this.loopMode === 'repeat') {
      if (nextTime >= this.duration || nextTime < 0) {
        nextTime = ((nextTime % this.duration) + this.duration) % this.duration;
      }
    } else if (this.loopMode === 'pingpong') {
      if (nextTime >= this.duration) {
        nextTime = this.duration;
        this._pingPongDir = -1;
      } else if (nextTime <= 0) {
        nextTime = 0;
        this._pingPongDir = 1;
      }
    } else if (this.loopMode === 'once') {
      if (nextTime >= this.duration) {
        nextTime = this.duration;
        this.isPlaying = false;
      } else if (nextTime <= 0) {
        nextTime = 0;
        this.isPlaying = false;
      }
    }

    this.currentTime = nextTime;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();

    // Evaluate EVERY active target in two passes (non-groups first, then groups) from the single
    // master clock `this.currentTime` so multi-object & group animations stay 100% locked in sync!
    const evalEntry = (entry) => {
      if (!entry.object) return;
      // Skip targets exclusively governed by the Interactive Trigger Engine (AnimationBridge)
      if (entry.__interactionControlled) return;
      if (typeof window !== 'undefined' && window.__isGizmoDragging) {
        if (window.__activeGizmoTarget === entry.object) return;
        if (entry.isGroupTarget && window.__activeGizmoTarget?.userData?.groupId === entry.groupId) return;
      }
      const activeClips = entry.clips.filter((c) => c.enabled && c.action && c._runtimeClip?.tracks?.length > 0);
      if (activeClips.length === 0) return;

      try {
        if (entry._crossfadeUntilMs && nowMs < entry._crossfadeUntilMs) {
          entry.mixer.update(rawDelta * Math.abs(this.playbackSpeed));
          entry.object.updateMatrixWorld(true);
          if (entry.object?.userData?.__skeletonRef && typeof entry.object.userData.__skeletonRef.update === 'function') {
            entry.object.userData.__skeletonRef.update();
          }
          if (entry.isGroupTarget) {
            this._propagateGroupToMembers(entry, activeClips);
          }
        } else {
          if (entry._crossfadeUntilMs) {
            entry._crossfadeUntilMs = 0;
            if (entry._crossfadeFromId) {
              const oldFrom = entry.clips.find((c) => c.id === entry._crossfadeFromId);
              if (oldFrom && oldFrom.id !== entry.activeClipId) {
                oldFrom.enabled = false;
                oldFrom.weight = 0;
                if (oldFrom.action) {
                  oldFrom.action.stop();
                  oldFrom.action.enabled = false;
                  oldFrom.action.setEffectiveWeight(0);
                }
              }
              entry._crossfadeFromId = null;
              this._notify(true);
            }
          }
          this._evaluateTargetAtTime(entry, this.currentTime);
        }
      } catch (err) {
        console.warn('[AnimationManager] update error:', err);
      }
    };

    const groupEntries = [];
    this.targets.forEach((entry) => {
      if (entry.isGroupTarget) groupEntries.push(entry);
      else evalEntry(entry);
    });
    for (let i = 0; i < groupEntries.length; i++) {
      evalEntry(groupEntries[i]);
    }

    this._emitPostEvaluate();
    this._notify(false);
  }

  // ============================================================================
  // SERIALIZATION, PERSISTENCE & GLTF EXPORT (Section 7)
  // ============================================================================

  _serializeTargetClips(entry) {
    return {
      targetKey: entry.targetKey,
      name: entry.name,
      type: entry.type,
      activeClipId: entry.activeClipId,
      ...(Array.isArray(entry.morphTargets) && entry.morphTargets.length > 0
        ? {
          morphValues: entry.morphTargets.map((m) => ({
            meshUuid: m.meshUuid,
            index: m.index,
            value: Number(m.value ?? 0)
          }))
        }
        : {}),
      clips: entry.clips.map((rec) => ({
        id: rec.id,
        name: rec.name,
        isEmbedded: Boolean(rec.isEmbedded),
        customDurationLocked: Boolean(rec.customDurationLocked),
        duration: rec.duration,
        loopMode: rec.loopMode,
        clampWhenFinished: Boolean(rec.clampWhenFinished),
        timeScale: rec.timeScale,
        weight: rec.weight,
        blendMode: rec.blendMode,
        enabled: Boolean(rec.enabled),
        boneMask: rec.boneMask || 'all',
        trackEasing: { ...(rec.trackEasing || {}) },
        startOffset: Number(rec.startOffset || 0),
        endTime: rec.endTime !== undefined ? rec.endTime : null,
        fadeIn: Number(rec.fadeIn || 0),
        fadeOut: Number(rec.fadeOut || 0),
        mutedTracks: { ...(rec.mutedTracks || {}) },
        soloTracks: { ...(rec.soloTracks || {}) },
        // Persist full keyframe track JSON for custom clips; embedded clips only store playback settings
        clipJSON: !rec.isEmbedded && rec.clip && typeof rec.clip.toJSON === 'function'
          ? rec.clip.toJSON()
          : null
      }))
    };
  }

  exportStateJSON() {
    const targetsData = {};
    // Include currently mounted targets with at least 1 clip
    this.targets.forEach((entry, key) => {
      if (entry.clips.length > 0) {
        targetsData[key] = this._serializeTargetClips(entry);
      }
    });
    // Include any pending targets not yet mounted so data is never lost on save
    this.pendingConfigs.forEach((cfg, key) => {
      if (!targetsData[key]) {
        targetsData[key] = cfg;
      }
    });

    return {
      version: 1,
      duration: this.duration,
      fps: this.fps,
      loopMode: this.loopMode,
      playbackSpeed: Math.abs(Number(this.playbackSpeed) || 1.0),
      autoKeyEnabled: Boolean(this.autoKeyEnabled),
      autoPlayOnMarker: this.autoPlayOnMarker,
      showArControls: this.showArControls,
      timelineTargetKeys: Array.from(this.timelineTargetKeys),
      targets: targetsData
    };
  }

  _applySerializedTargetConfig(entry, cfg, T) {
    if (!cfg || !Array.isArray(cfg.clips)) return;

    cfg.clips.forEach((savedClip) => {
      if (savedClip.isEmbedded) {
        const match = entry.clips.find((c) => c.id === savedClip.id || c.name === savedClip.name);
        if (match) {
          match.loopMode = savedClip.loopMode || match.loopMode;
          match.clampWhenFinished = savedClip.clampWhenFinished !== false;
          match.timeScale = Number(savedClip.timeScale ?? 1.0);
          match.weight = Number(savedClip.weight ?? 1.0);
          match.blendMode = savedClip.blendMode || 'normal';
          match.enabled = Boolean(savedClip.enabled);
          match.boneMask = savedClip.boneMask || 'all';
          match.trackEasing = { ...(savedClip.trackEasing || {}) };
          match.startOffset = Number(savedClip.startOffset || 0);
          match.endTime = savedClip.endTime !== undefined ? savedClip.endTime : null;
          match.fadeIn = Number(savedClip.fadeIn || 0);
          match.fadeOut = Number(savedClip.fadeOut || 0);
          match.mutedTracks = { ...(savedClip.mutedTracks || {}) };
          match.soloTracks = { ...(savedClip.soloTracks || {}) };
        }
      } else if (savedClip.clipJSON) {
        const parsed = reconstructClipInThreeLib(savedClip.clipJSON, T);
        if (!parsed) return;
        const existsIdx = entry.clips.findIndex((c) => c.id === savedClip.id);
        const rec = {
          id: savedClip.id || `clip_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          name: savedClip.name || parsed.name || 'Clip',
          isEmbedded: false,
          customDurationLocked: Boolean(savedClip.customDurationLocked),
          clip: parsed,
          duration: savedClip.customDurationLocked
            ? (Number(savedClip.duration ?? parsed.duration ?? this.duration) || this.duration)
            : this.duration,
          loopMode: savedClip.loopMode || 'repeat',
          clampWhenFinished: savedClip.clampWhenFinished !== false,
          timeScale: Number(savedClip.timeScale ?? 1.0),
          weight: Number(savedClip.weight ?? 1.0),
          blendMode: savedClip.blendMode || 'normal',
          enabled: savedClip.enabled !== false,
          boneMask: savedClip.boneMask || 'all',
          trackEasing: { ...(savedClip.trackEasing || {}) },
          startOffset: Number(savedClip.startOffset || 0),
          endTime: savedClip.endTime !== undefined ? savedClip.endTime : null,
          fadeIn: Number(savedClip.fadeIn || 0),
          fadeOut: Number(savedClip.fadeOut || 0),
          mutedTracks: { ...(savedClip.mutedTracks || {}) },
          soloTracks: { ...(savedClip.soloTracks || {}) },
          action: null
        };
        if (existsIdx !== -1) entry.clips[existsIdx] = rec;
        else entry.clips.push(rec);
      }
    });

    if (cfg.activeClipId && entry.clips.some((c) => c.id === cfg.activeClipId)) {
      entry.activeClipId = cfg.activeClipId;
    } else if (!entry.activeClipId && entry.clips.length > 0) {
      entry.activeClipId = entry.clips[0].id;
    }
  }

  importStateJSON(data) {
    if (!data || typeof data !== 'object') return;
    if (typeof data.duration === 'number' && data.duration > 0) this.duration = data.duration;
    if (typeof data.fps === 'number' && data.fps > 0) this.fps = data.fps;
    if (data.loopMode) this.loopMode = data.loopMode;
    if (typeof data.playbackSpeed === 'number' && data.playbackSpeed !== 0) this.playbackSpeed = data.playbackSpeed;
    if (data.autoKeyEnabled !== undefined) this.autoKeyEnabled = Boolean(data.autoKeyEnabled);
    if (data.autoPlayOnMarker !== undefined) this.autoPlayOnMarker = Boolean(data.autoPlayOnMarker);
    if (data.showArControls !== undefined) this.showArControls = Boolean(data.showArControls);

    const targetsObj = data.targets || {};
    this.pendingConfigs.clear();
    if (Array.isArray(data.timelineTargetKeys)) {
      this.timelineTargetKeys = new Set(data.timelineTargetKeys);
    } else {
      this.timelineTargetKeys = new Set();
    }

    // Properly stop, uncache, and clear existing custom clips before rehydrating snapshot (essential for Undo/Redo!)
    this.targets.forEach((entry) => {
      try {
        entry.mixer.stopAllAction();
      } catch { /* ignore */ }
      entry.clips.forEach((rec) => {
        if (!rec.isEmbedded) {
          try {
            if (rec.action) {
              rec.action.stop();
              entry.mixer.uncacheAction(rec._runtimeClip || rec.clip, entry.object);
            }
            if (rec._runtimeClip && rec._runtimeClip !== rec.clip) {
              entry.mixer.uncacheClip(rec._runtimeClip);
            }
            if (rec.clip) {
              entry.mixer.uncacheClip(rec.clip);
            }
          } catch { /* ignore */ }
        } else {
          rec.action = null;
        }
      });
      entry.clips = entry.clips.filter((c) => c.isEmbedded);
      entry.activeClipId = entry.clips[0]?.id || null;
      if (entry.object?.isLight && entry.object.userData) {
        entry.object.userData.__isIntensityAnimated = false;
      }
    });

    Object.entries(targetsObj).forEach(([targetKey, cfg]) => {
      const hasPlayableClip = Array.isArray(cfg?.clips) && cfg.clips.some((c) => !c.isEmbedded || c.enabled);
      if (hasPlayableClip) {
        this.timelineTargetKeys.add(targetKey);
      }
      const entry = this.targets.get(targetKey);
      if (entry) {
        this._applySerializedTargetConfig(entry, cfg, this.THREE_LIB);
        if (Array.isArray(cfg?.morphValues)) {
          cfg.morphValues.forEach((mv) => {
            this.setMorphTargetInfluence(targetKey, mv.meshUuid, mv.index, mv.value);
          });
        }
      } else {
        this.pendingConfigs.set(targetKey, JSON.parse(JSON.stringify(cfg)));
      }
    });

    // Re-sync actions for ALL registered targets (including untouched embedded-clip models)
    // and evaluate in two-pass order (non-groups first, then groups) so compositions match exactly.
    let anyActiveLeft = false;
    const nonGroupEntries = [];
    const groupEntries = [];
    this.targets.forEach((entry) => {
      this._syncTargetActions(entry);
      if (entry.clips.some((c) => c.enabled && c.clip?.tracks?.length > 0)) {
        anyActiveLeft = true;
      }
      if (entry.isGroupTarget) groupEntries.push(entry);
      else nonGroupEntries.push(entry);
    });

    const evalOrRestore = (entry) => {
      if (entry.clips.some((c) => c.enabled && c.action && c._runtimeClip?.tracks?.length > 0)) {
        this._evaluateTargetAtTime(entry, this.currentTime);
      } else {
        this.restoreRestPose(entry.targetKey);
      }
    };
    nonGroupEntries.forEach(evalOrRestore);
    groupEntries.forEach(evalOrRestore);

    if (!anyActiveLeft) {
      this.isPlaying = false;
    }

    this._notify(true);
  }

  /**
   * Collects standard `THREE.AnimationClip[]` (compatible with `GLTFExporter` from 'three')
   * for one targetKey or all targets in the scene.
   */
  collectExportClips(targetKeys = null) {
    const clips = [];
    const keys = Array.isArray(targetKeys) ? targetKeys : Array.from(this.targets.keys());

    keys.forEach((key) => {
      const entry = this.targets.get(key);
      if (!entry) return;
      entry.clips.forEach((rec) => {
        if (rec.isEmbedded && !rec.enabled) return;
        if (!rec.clip || !rec.clip.tracks || rec.clip.tracks.length === 0) return;
        try {
          const json = rec.clip.toJSON();
          const nativeClip = THREE.AnimationClip.parse(json);
          if (nativeClip) clips.push(nativeClip);
        } catch (err) {
          console.warn('[AnimationManager] Export clip conversion skipped:', err);
        }
      });
    });

    return clips;
  }

  /**
   * Returns a clean immutable UI snapshot for React components (Timeline Dock, Inspector, AR HUD).
   */
  getSnapshot() {
    const targetsList = [];
    let totalClips = 0;
    let activePlaybackClips = 0;
    let totalKeyframes = 0;

    this.targets.forEach((entry) => {
      const clipsInfo = entry.clips.map((rec) => {
        const isPlayable = !rec.isEmbedded || rec.enabled;
        if (isPlayable) totalClips++;
        if (rec.enabled && (rec.clip?.tracks?.length || 0) > 0) activePlaybackClips++;
        const tracks = (rec.clip?.tracks || []).map((tr) => {
          const times = Array.from(tr.times || []);
          if (isPlayable) totalKeyframes += times.length;
          const cleanPath = normalizePropertyPath(tr.name);
          const meta = getPropertyMeta(cleanPath);
          return {
            name: tr.name,
            propertyPath: cleanPath,
            label: meta.label,
            color: meta.color,
            type: this._inferTrackType(tr),
            interpolation: rec.trackEasing?.[tr.name] || interpolationConstantToId(tr.getInterpolation(), this.THREE_LIB),
            muted: Boolean(rec.mutedTracks?.[tr.name]),
            solo: Boolean(rec.soloTracks?.[tr.name]),
            times
          };
        });

        return {
          id: rec.id,
          name: rec.name,
          isEmbedded: Boolean(rec.isEmbedded),
          customDurationLocked: Boolean(rec.customDurationLocked),
          duration: rec.duration,
          loopMode: rec.loopMode,
          clampWhenFinished: Boolean(rec.clampWhenFinished),
          timeScale: rec.timeScale,
          weight: rec.weight,
          blendMode: rec.blendMode,
          enabled: Boolean(rec.enabled),
          boneMask: rec.boneMask || 'all',
          startOffset: Number(rec.startOffset || 0),
          endTime: rec.endTime !== undefined ? rec.endTime : null,
          fadeIn: Number(rec.fadeIn || 0),
          fadeOut: Number(rec.fadeOut || 0),
          tracks
        };
      });

      const hasPlayableClips = clipsInfo.some((c) => !c.isEmbedded || c.enabled);
      const inTimeline = this.timelineTargetKeys.has(entry.targetKey) || hasPlayableClips;
      const hasMaterial = Boolean(entry.object?.isMesh || entry.firstMaterialMesh || entry.isGroupTarget);
      const rawOrigin = entry.object?.userData?.__appliedOriginOffset || entry.object?.userData?.originOffset;
      const originOffset = Array.isArray(rawOrigin)
        ? [Number(rawOrigin[0]) || 0, Number(rawOrigin[1]) || 0, Number(rawOrigin[2]) || 0]
        : [0, 0, 0];
      const hasCustomOrigin = !entry.isGroupTarget && (
        Math.abs(originOffset[0]) > 1e-5 ||
        Math.abs(originOffset[1]) > 1e-5 ||
        Math.abs(originOffset[2]) > 1e-5
      );
      const animateFromOrigin = entry.object?.userData?.animateFromOrigin !== false;
      const rigPresetType = entry.type === 'armature' ? (entry.object?.userData?.presetId || 'custom') : null;
      let rigBoneCount = 0;
      if (entry.type === 'armature' && typeof entry.object?.traverse === 'function') {
        entry.object.traverse((n) => {
          if (n.isBone) rigBoneCount++;
        });
      }

      const pivotPosition = entry.isGroupTarget && entry.object?.position
        ? [
            Number(entry.object.position.x.toFixed(3)),
            Number(entry.object.position.y.toFixed(3)),
            Number(entry.object.position.z.toFixed(3))
          ]
        : null;

      targetsList.push({
        targetKey: entry.targetKey,
        uuid: entry.uuid,
        meshUuid: entry.meshUuid || null,
        groupId: entry.groupId || null,
        memberCount: entry.isGroupTarget ? (entry.memberKeys?.length || 0) : 0,
        memberKeys: entry.isGroupTarget ? [...(entry.memberKeys || [])] : [],
        pivotPosition,
        rigPresetType,
        rigBoneCount,
        name: entry.name,
        type: entry.type,
        inTimeline,
        hasMaterial,
        originOffset,
        hasCustomOrigin,
        animateFromOrigin,
        activeClipId: entry.activeClipId,
        hasSkeleton: entry.hasSkeleton,
        morphTargets: entry.morphTargets.map((m) => ({ ...m })),
        clips: clipsInfo
      });
    });

    return {
      revision: this._revision,
      currentTime: this.currentTime,
      duration: this.duration,
      fps: this.fps,
      isPlaying: this.isPlaying,
      loopMode: this.loopMode,
      playbackSpeed: this.playbackSpeed,
      autoKeyEnabled: this.autoKeyEnabled,
      autoPlayOnMarker: this.autoPlayOnMarker,
      showArControls: this.showArControls,
      targets: targetsList,
      totalClips,
      totalKeyframes,
      hasAnyAnimation: activePlaybackClips > 0
    };
  }

  dispose() {
    for (const key of Array.from(this.targets.keys())) {
      this.unregisterObject(key, { silent: true });
    }
    this.pendingConfigs.clear();
    this._listeners.clear();
    this._postEvaluateListeners.clear();
  }
}
