/**
 * StateTransitionManager — Smooth, Zero-Allocation Eased Interpolation Engine
 *
 * Drives smooth transitions for single objects AND Scene Groups (with optional per-member stagger):
 * - position & scale: Vector3.lerpVectors()
 * - rotation: Quaternion.slerpQuaternions()
 * - material colors/emissive: Color.lerpColors()
 * - roughness/metalness/opacity: scalar lerp (auto-enabling material.transparent = true for opacity < 1)
 * - camera focus transitions
 *
 * Supports smooth mid-transition interruption without jumps.
 */

import * as THREE_DEFAULT from 'three';
import { collectTargetMaterials, mergeMemberWithGroupOverrides } from './schema.js';

export const EASINGS = {
  linear: (t) => t,
  easeInOutQuad: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  easeInOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  easeOutBack: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }
};

export function evaluateEasing(easingName, t) {
  const clamped = Math.max(0, Math.min(1, t));
  const fn = EASINGS[easingName] || EASINGS.easeInOutCubic;
  return fn(clamped);
}

export class StateTransitionManager {
  constructor(THREE_LIB = null) {
    this.THREE = THREE_LIB || THREE_DEFAULT;
    /** @type {Map<string, object>} */
    this.activeTweens = new Map();

    // Pre-allocated scratch math objects (zero per-frame allocations)
    this._vStart = new this.THREE.Vector3();
    this._vEnd = new this.THREE.Vector3();
    this._qStart = new this.THREE.Quaternion();
    this._qEnd = new this.THREE.Quaternion();
    this._cStart = new this.THREE.Color();
    this._cEnd = new this.THREE.Color();
    this._completedKeys = [];
  }

  get activeCount() {
    return this.activeTweens.size;
  }

  /**
   * Starts smooth transitions for every overridden channel in `properties`.
   * Supports optional `delay` (used for Scene Group stagger cascades) with zero timers.
   * Interrupts any running tween on the same object+channel from its live current value.
   */
  transitionObjectToState(targetKey, object3D, properties, {
    duration = 0.5,
    easing = 'easeInOutCubic',
    delay = 0,
    onComplete = null
  } = {}) {
    if (!object3D || !properties) {
      if (typeof onComplete === 'function') onComplete();
      return;
    }

    const dur = Math.max(0, Number(duration) || 0);
    const delaySec = Math.max(0, Number(delay) || 0);
    const ease = EASINGS[easing] ? easing : 'easeInOutCubic';

    // Immediate snap when duration === 0 and no stagger delay
    if (dur <= 0.0001 && delaySec <= 0.0001) {
      this._cancelObjectTweens(targetKey);
      if (typeof properties.visible === 'boolean') {
        object3D.visible = properties.visible;
      }
      if (Array.isArray(properties.position) && object3D.position) {
        object3D.position.set(properties.position[0], properties.position[1], properties.position[2]);
      }
      if (Array.isArray(properties.quaternion) && object3D.quaternion) {
        object3D.quaternion.set(
          properties.quaternion[0],
          properties.quaternion[1],
          properties.quaternion[2],
          properties.quaternion[3]
        );
        if (typeof object3D.quaternion.normalize === 'function') object3D.quaternion.normalize();
      }
      if (Array.isArray(properties.scale) && object3D.scale) {
        object3D.scale.set(properties.scale[0], properties.scale[1], properties.scale[2]);
      }
      if (properties.material) {
        const mats = collectTargetMaterials(object3D);
        for (let i = 0; i < mats.length; i++) {
          const mat = mats[i].material;
          if (properties.material.color && mat.color) mat.color.set(properties.material.color);
          if (properties.material.emissive && mat.emissive) mat.emissive.set(properties.material.emissive);
          if (typeof properties.material.roughness === 'number' && 'roughness' in mat) {
            mat.roughness = properties.material.roughness;
          }
          if (typeof properties.material.metalness === 'number' && 'metalness' in mat) {
            mat.metalness = properties.material.metalness;
          }
          if (typeof properties.material.opacity === 'number' && 'opacity' in mat) {
            mat.opacity = properties.material.opacity;
            if (properties.material.opacity < 1.0 && !mat.transparent) {
              mat.transparent = true;
              mat.needsUpdate = true;
            }
          }
        }
      }
      if (typeof object3D.updateMatrixWorld === 'function') object3D.updateMatrixWorld(true);
      if (typeof onComplete === 'function') onComplete();
      return;
    }

    let scheduledCount = 0;
    const handleSingleDone = () => {
      scheduledCount--;
      if (scheduledCount <= 0 && typeof onComplete === 'function') {
        onComplete();
      }
    };

    const registerTween = (channel, tweenData) => {
      scheduledCount++;
      this.activeTweens.set(`${targetKey}::${channel}`, {
        targetKey,
        object: object3D,
        elapsed: 0,
        delay: delaySec,
        started: delaySec <= 0.0001,
        duration: dur,
        easing: ease,
        onComplete: handleSingleDone,
        ...tweenData
      });
    };

    if (typeof properties.visible === 'boolean') {
      if (delaySec <= 0.0001) {
        object3D.visible = properties.visible;
      } else {
        registerTween('visible', {
          kind: 'visible',
          toVisible: properties.visible,
          duration: 0
        });
      }
    }

    if (Array.isArray(properties.position) && properties.position.length === 3 && object3D.position) {
      registerTween('position', {
        kind: 'vec3',
        vec: object3D.position,
        from: [object3D.position.x, object3D.position.y, object3D.position.z],
        to: [properties.position[0], properties.position[1], properties.position[2]]
      });
    }

    if (Array.isArray(properties.scale) && properties.scale.length === 3 && object3D.scale) {
      registerTween('scale', {
        kind: 'vec3',
        vec: object3D.scale,
        from: [object3D.scale.x, object3D.scale.y, object3D.scale.z],
        to: [properties.scale[0], properties.scale[1], properties.scale[2]]
      });
    }

    if (Array.isArray(properties.quaternion) && properties.quaternion.length === 4 && object3D.quaternion) {
      registerTween('quaternion', {
        kind: 'quat',
        quat: object3D.quaternion,
        from: [
          object3D.quaternion.x,
          object3D.quaternion.y,
          object3D.quaternion.z,
          object3D.quaternion.w
        ],
        to: [
          properties.quaternion[0],
          properties.quaternion[1],
          properties.quaternion[2],
          properties.quaternion[3]
        ]
      });
    }

    if (properties.material && typeof properties.material === 'object') {
      const mats = collectTargetMaterials(object3D);
      const mp = properties.material;

      for (let i = 0; i < mats.length; i++) {
        const mat = mats[i].material;
        const mKey = mat.uuid || `mat_${i}`;

        if (mp.color && mat.color && typeof mat.color.getHex === 'function') {
          const targetCol = new this.THREE.Color(mp.color);
          registerTween(`mat:${mKey}:color`, {
            kind: 'color',
            material: mat,
            prop: 'color',
            fromHex: mat.color.getHex(),
            toHex: targetCol.getHex()
          });
        }

        if (mp.emissive && mat.emissive && typeof mat.emissive.getHex === 'function') {
          const targetCol = new this.THREE.Color(mp.emissive);
          registerTween(`mat:${mKey}:emissive`, {
            kind: 'color',
            material: mat,
            prop: 'emissive',
            fromHex: mat.emissive.getHex(),
            toHex: targetCol.getHex()
          });
        }

        if (typeof mp.roughness === 'number' && 'roughness' in mat) {
          registerTween(`mat:${mKey}:roughness`, {
            kind: 'scalar',
            material: mat,
            prop: 'roughness',
            from: mat.roughness,
            to: mp.roughness
          });
        }

        if (typeof mp.metalness === 'number' && 'metalness' in mat) {
          registerTween(`mat:${mKey}:metalness`, {
            kind: 'scalar',
            material: mat,
            prop: 'metalness',
            from: mat.metalness,
            to: mp.metalness
          });
        }

        if (typeof mp.opacity === 'number' && 'opacity' in mat) {
          if (delaySec <= 0.0001 && (mp.opacity < 1.0 || mat.opacity < 1.0) && !mat.transparent) {
            mat.transparent = true;
            mat.needsUpdate = true;
          }
          registerTween(`mat:${mKey}:opacity`, {
            kind: 'scalar',
            material: mat,
            prop: 'opacity',
            from: mat.opacity,
            to: mp.opacity
          });
        }
      }
    }

    if (scheduledCount === 0 && typeof onComplete === 'function') {
      onComplete();
    }
  }

  /**
   * Smoothly transitions every member of a Scene Group to the target Group State,
   * supporting both per-member snapshots (`properties.memberStates`) and shared group overrides,
   * with optional cascading `stagger` delay between members.
   *
   * @param {string} _groupKey
   * @param {Array<{ key: string, object: object }>} memberEntries
   * @param {object} groupProperties
   * @param {{ duration?: number, easing?: string, stagger?: number, onComplete?: Function }} options
   */
  transitionGroupToState(_groupKey, memberEntries = [], groupProperties = {}, {
    duration = 0.5,
    easing = 'easeInOutCubic',
    stagger = 0,
    onComplete = null
  } = {}) {
    if (!Array.isArray(memberEntries) || memberEntries.length === 0 || !groupProperties) {
      if (typeof onComplete === 'function') onComplete();
      return;
    }

    const memberStates = groupProperties.memberStates || {};
    const staggerSec = Math.max(0, Number(stagger) || 0);
    let pendingMembers = 0;

    const handleMemberDone = () => {
      pendingMembers--;
      if (pendingMembers <= 0 && typeof onComplete === 'function') {
        onComplete();
      }
    };

    const tasks = [];
    for (let i = 0; i < memberEntries.length; i++) {
      const entry = memberEntries[i];
      if (!entry?.key || !entry.object) continue;
      const mergedProps = mergeMemberWithGroupOverrides(memberStates[entry.key] || null, groupProperties);
      if (!mergedProps) continue;
      tasks.push({
        key: entry.key,
        object: entry.object,
        props: mergedProps,
        delay: staggerSec * tasks.length
      });
    }

    if (tasks.length === 0) {
      if (typeof onComplete === 'function') onComplete();
      return;
    }

    pendingMembers = tasks.length;
    for (let i = 0; i < tasks.length; i++) {
      const t = tasks[i];
      this.transitionObjectToState(t.key, t.object, t.props, {
        duration,
        easing,
        delay: t.delay,
        onComplete: handleMemberDone
      });
    }
  }

  /**
   * Smoothly animates the active camera position & OrbitControls target.
   */
  transitionCamera(camera, controls, {
    targetPosition,
    targetLookAt,
    duration = 0.8,
    easing = 'easeInOutCubic',
    onComplete = null
  } = {}) {
    if (!camera || !camera.position) {
      if (typeof onComplete === 'function') onComplete();
      return;
    }

    const dur = Math.max(0, Number(duration) || 0);
    const toPos = Array.isArray(targetPosition) && targetPosition.length === 3
      ? targetPosition
      : [camera.position.x, camera.position.y, camera.position.z];
    const fromTarget = controls?.target
      ? [controls.target.x, controls.target.y, controls.target.z]
      : [0, 0, 0];
    const toTarget = Array.isArray(targetLookAt) && targetLookAt.length === 3
      ? targetLookAt
      : fromTarget;

    if (dur <= 0.0001) {
      this.activeTweens.delete('__camera__::focus');
      camera.position.set(toPos[0], toPos[1], toPos[2]);
      if (controls?.target) {
        controls.target.set(toTarget[0], toTarget[1], toTarget[2]);
        camera.lookAt(controls.target);
        controls.update?.();
      } else {
        this._vEnd.set(toTarget[0], toTarget[1], toTarget[2]);
        camera.lookAt(this._vEnd);
      }
      if (typeof onComplete === 'function') onComplete();
      return;
    }

    this.activeTweens.set('__camera__::focus', {
      kind: 'camera',
      targetKey: '__camera__',
      camera,
      controls,
      fromPos: [camera.position.x, camera.position.y, camera.position.z],
      toPos,
      fromTarget,
      toTarget,
      elapsed: 0,
      delay: 0,
      started: true,
      duration: dur,
      easing: EASINGS[easing] ? easing : 'easeInOutCubic',
      onComplete
    });
  }

  /**
   * Captures the live starting value when a staggered (delayed) tween actually begins,
   * so mid-transition interruptions stay smooth even with group stagger delays.
   */
  _captureLiveStart(tween) {
    if (tween.kind === 'vec3' && tween.vec) {
      tween.from[0] = tween.vec.x;
      tween.from[1] = tween.vec.y;
      tween.from[2] = tween.vec.z;
    } else if (tween.kind === 'quat' && tween.quat) {
      tween.from[0] = tween.quat.x;
      tween.from[1] = tween.quat.y;
      tween.from[2] = tween.quat.z;
      tween.from[3] = tween.quat.w;
    } else if (tween.kind === 'color' && tween.material?.[tween.prop]?.getHex) {
      tween.fromHex = tween.material[tween.prop].getHex();
    } else if (tween.kind === 'scalar' && tween.material) {
      tween.from = tween.material[tween.prop];
      if (tween.prop === 'opacity' && (tween.to < 1.0 || tween.from < 1.0) && !tween.material.transparent) {
        tween.material.transparent = true;
        tween.material.needsUpdate = true;
      }
    }
  }

  /**
   * Advances all active tweens by `deltaSeconds`. Zero heap allocations per tick.
   */
  update(deltaSeconds) {
    if (this.activeTweens.size === 0) return;

    const dt = Math.max(0, Math.min(0.1, Number(deltaSeconds) || 0));
    this._completedKeys.length = 0;

    this.activeTweens.forEach((tween, key) => {
      if (tween.delay > 0) {
        tween.delay -= dt;
        if (tween.delay > 0) return;
        const overflow = -tween.delay;
        tween.delay = 0;
        if (!tween.started) {
          tween.started = true;
          this._captureLiveStart(tween);
        }
        tween.elapsed += overflow;
      } else {
        tween.elapsed += dt;
      }

      if (tween.kind === 'visible') {
        if (tween.object) tween.object.visible = tween.toVisible;
        this._completedKeys.push(key);
        return;
      }

      const rawT = tween.duration > 0 ? Math.min(1, tween.elapsed / tween.duration) : 1;
      const easedT = evaluateEasing(tween.easing, rawT);

      if (tween.kind === 'vec3') {
        this._vStart.set(tween.from[0], tween.from[1], tween.from[2]);
        this._vEnd.set(tween.to[0], tween.to[1], tween.to[2]);
        tween.vec.lerpVectors(this._vStart, this._vEnd, easedT);
        if (tween.object && typeof tween.object.updateMatrixWorld === 'function') {
          tween.object.updateMatrixWorld(true);
        }
      } else if (tween.kind === 'quat') {
        this._qStart.set(tween.from[0], tween.from[1], tween.from[2], tween.from[3]).normalize();
        this._qEnd.set(tween.to[0], tween.to[1], tween.to[2], tween.to[3]).normalize();
        tween.quat.slerpQuaternions(this._qStart, this._qEnd, easedT);
        if (tween.object && typeof tween.object.updateMatrixWorld === 'function') {
          tween.object.updateMatrixWorld(true);
        }
      } else if (tween.kind === 'color') {
        this._cStart.setHex(tween.fromHex);
        this._cEnd.setHex(tween.toHex);
        const targetColor = tween.material?.[tween.prop];
        if (targetColor && typeof targetColor.lerpColors === 'function') {
          targetColor.lerpColors(this._cStart, this._cEnd, easedT);
        }
      } else if (tween.kind === 'scalar') {
        const val = tween.from + (tween.to - tween.from) * easedT;
        if (tween.material) {
          tween.material[tween.prop] = val;
          if (tween.prop === 'opacity' && val < 1.0 && !tween.material.transparent) {
            tween.material.transparent = true;
            tween.material.needsUpdate = true;
          }
        }
      } else if (tween.kind === 'camera') {
        this._vStart.set(tween.fromPos[0], tween.fromPos[1], tween.fromPos[2]);
        this._vEnd.set(tween.toPos[0], tween.toPos[1], tween.toPos[2]);
        tween.camera.position.lerpVectors(this._vStart, this._vEnd, easedT);

        this._vStart.set(tween.fromTarget[0], tween.fromTarget[1], tween.fromTarget[2]);
        this._vEnd.set(tween.toTarget[0], tween.toTarget[1], tween.toTarget[2]);
        if (tween.controls?.target) {
          tween.controls.target.lerpVectors(this._vStart, this._vEnd, easedT);
          tween.camera.lookAt(tween.controls.target);
          tween.controls.update?.();
        } else {
          this._vStart.lerp(this._vEnd, easedT);
          tween.camera.lookAt(this._vStart);
        }
      }

      if (rawT >= 1) {
        this._completedKeys.push(key);
      }
    });

    for (let i = 0; i < this._completedKeys.length; i++) {
      const k = this._completedKeys[i];
      const finished = this.activeTweens.get(k);
      this.activeTweens.delete(k);
      if (finished && typeof finished.onComplete === 'function') {
        try {
          finished.onComplete();
        } catch (err) {
          console.warn('[StateTransitionManager] onComplete error:', err);
        }
      }
    }
  }

  _cancelObjectTweens(targetKey) {
    const prefix = `${targetKey}::`;
    this.activeTweens.forEach((_, k) => {
      if (k.startsWith(prefix)) {
        this.activeTweens.delete(k);
      }
    });
  }

  cancelAll() {
    this.activeTweens.clear();
    this._completedKeys.length = 0;
  }
}
