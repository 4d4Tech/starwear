/**
 * PlayModeSandbox — 100% Reversible Snapshot & Restore for ar-test Play / Preview Mode.
 *
 * Entering Play Mode snapshots initial transforms, visibility, every descendant mesh's
 * material reference & scalar/color properties, Scene Group members, and active camera pose.
 * Exiting Play Mode restores every value verbatim so the authored scene is never mutated.
 */

import { isGroupTargetKey } from './schema.js';

export class PlayModeSandbox {
  constructor() {
    this.isActive = false;
    this.objectSnapshots = new Map(); // targetKey -> ObjectSnapshot
    this.groupMemberKeys = new Map(); // groupKey -> string[]
    this.cameraSnapshot = null;
  }

  /**
   * Captures a single object's full transform, visibility, and material state.
   */
  _captureObject(object3D) {
    const meshMaterials = [];
    const captureMesh = (node) => {
      if (!node || !node.isMesh) return;
      if (node.userData?.isHelper || node.userData?.isBoneVisualizer) return;

      const matRef = node.material;
      const matList = Array.isArray(matRef) ? matRef : matRef ? [matRef] : [];
      const matProps = matList.map((mat) => ({
        material: mat,
        colorHex: mat?.color && typeof mat.color.getHex === 'function' ? mat.color.getHex() : null,
        emissiveHex: mat?.emissive && typeof mat.emissive.getHex === 'function' ? mat.emissive.getHex() : null,
        roughness: typeof mat?.roughness === 'number' ? mat.roughness : null,
        metalness: typeof mat?.metalness === 'number' ? mat.metalness : null,
        opacity: typeof mat?.opacity === 'number' ? mat.opacity : null,
        transparent: typeof mat?.transparent === 'boolean' ? mat.transparent : null
      }));

      meshMaterials.push({
        mesh: node,
        originalMaterialRef: Array.isArray(matRef) ? [...matRef] : matRef,
        isArray: Array.isArray(matRef),
        matProps
      });
    };

    if (object3D.isMesh) {
      captureMesh(object3D);
    }
    if (typeof object3D.traverse === 'function') {
      object3D.traverse((child) => {
        if (child !== object3D) captureMesh(child);
      });
    }

    return {
      object: object3D,
      position: [
        object3D.position?.x ?? 0,
        object3D.position?.y ?? 0,
        object3D.position?.z ?? 0
      ],
      quaternion: [
        object3D.quaternion?.x ?? 0,
        object3D.quaternion?.y ?? 0,
        object3D.quaternion?.z ?? 0,
        object3D.quaternion?.w ?? 1
      ],
      scale: [
        object3D.scale?.x ?? 1,
        object3D.scale?.y ?? 1,
        object3D.scale?.z ?? 1
      ],
      visible: object3D.visible !== false,
      meshMaterials
    };
  }

  /**
   * Snapshots an object lazily if not already captured during this Play Mode session.
   */
  ensureSnapshot(targetKey, object3D) {
    if (!targetKey || !object3D) return null;
    if (this.objectSnapshots.has(targetKey)) {
      return this.objectSnapshots.get(targetKey);
    }
    const snap = this._captureObject(object3D);
    this.objectSnapshots.set(targetKey, snap);
    return snap;
  }

  /**
   * Snapshots every member of a Scene Group lazily before any group mutation occurs.
   * @param {string} groupKey
   * @param {Array<{ key: string, object: object }>} memberEntries
   */
  ensureGroupSnapshot(groupKey, memberEntries = []) {
    if (!groupKey || !Array.isArray(memberEntries)) return;
    const keys = [];
    for (let i = 0; i < memberEntries.length; i++) {
      const entry = memberEntries[i];
      if (!entry?.key || !entry.object) continue;
      keys.push(entry.key);
      this.ensureSnapshot(entry.key, entry.object);
    }
    if (!this.groupMemberKeys.has(groupKey)) {
      this.groupMemberKeys.set(groupKey, keys);
    }
  }

  /**
   * Returns the captured initial properties in ObjectState `properties` format
   * so transitioning back to `__default__` knows the exact starting values.
   */
  getDefaultProperties(targetKey) {
    const snap = this.objectSnapshots.get(targetKey);
    if (!snap) return null;
    const props = {
      position: [...snap.position],
      quaternion: [...snap.quaternion],
      scale: [...snap.scale],
      visible: snap.visible
    };

    const firstMatSnap = snap.meshMaterials[0]?.matProps?.[0];
    if (firstMatSnap) {
      const matProps = {};
      if (firstMatSnap.colorHex !== null) {
        matProps.color = `#${firstMatSnap.colorHex.toString(16).padStart(6, '0')}`;
      }
      if (firstMatSnap.emissiveHex !== null) {
        matProps.emissive = `#${firstMatSnap.emissiveHex.toString(16).padStart(6, '0')}`;
      }
      if (firstMatSnap.roughness !== null) matProps.roughness = firstMatSnap.roughness;
      if (firstMatSnap.metalness !== null) matProps.metalness = firstMatSnap.metalness;
      if (firstMatSnap.opacity !== null) matProps.opacity = firstMatSnap.opacity;
      if (Object.keys(matProps).length > 0) {
        props.material = matProps;
      }
    }
    return props;
  }

  /**
   * Returns the initial default Group State (`{ memberStates }`) for every member of a Scene Group.
   */
  getDefaultGroupProperties(groupKey, memberEntries = []) {
    const memberStates = {};
    const memberKeys =
      memberEntries.length > 0
        ? memberEntries.map((m) => m.key)
        : (this.groupMemberKeys.get(groupKey) || []);

    for (let i = 0; i < memberKeys.length; i++) {
      const mk = memberKeys[i];
      const def = this.getDefaultProperties(mk);
      if (def) {
        memberStates[mk] = def;
      }
    }
    return Object.keys(memberStates).length > 0 ? { memberStates } : null;
  }

  /**
   * Enters Play Mode: snapshots referenced objects (expanding Scene Groups to all members)
   * + camera and disables editor visuals.
   */
  enter({
    targetKeys = [],
    resolveObject,
    resolveGroupMembers = null,
    camera = null,
    controls = null,
    onDisableEditorVisuals = null
  } = {}) {
    if (this.isActive) return;
    this.objectSnapshots.clear();
    this.groupMemberKeys.clear();
    this.cameraSnapshot = null;

    const uniqueKeys = new Set(targetKeys.filter(Boolean));
    uniqueKeys.forEach((key) => {
      if (isGroupTargetKey(key)) {
        if (typeof resolveGroupMembers === 'function') {
          const members = resolveGroupMembers(key) || [];
          this.ensureGroupSnapshot(key, members);
        }
      } else if (typeof resolveObject === 'function') {
        const obj = resolveObject(key);
        if (obj) {
          this.ensureSnapshot(key, obj);
        }
      }
    });

    if (camera && camera.position) {
      this.cameraSnapshot = {
        position: [camera.position.x, camera.position.y, camera.position.z],
        quaternion: camera.quaternion
          ? [camera.quaternion.x, camera.quaternion.y, camera.quaternion.z, camera.quaternion.w]
          : null,
        controlsTarget: controls?.target
          ? [controls.target.x, controls.target.y, controls.target.z]
          : null,
        autoRotate: controls ? Boolean(controls.autoRotate) : null
      };
    }

    this.isActive = true;
    if (typeof onDisableEditorVisuals === 'function') {
      try {
        onDisableEditorVisuals();
      } catch (err) {
        console.warn('[PlayModeSandbox] onDisableEditorVisuals error:', err);
      }
    }
  }

  /**
   * Exits Play Mode: restores every snapshotted object, group member, material, and camera pose,
   * and re-enables editor visuals.
   */
  exit({
    camera = null,
    controls = null,
    onRestoreEditorVisuals = null
  } = {}) {
    if (!this.isActive) return;

    this.objectSnapshots.forEach((snap) => {
      const obj = snap.object;
      if (!obj) return;

      if (obj.position) {
        obj.position.set(snap.position[0], snap.position[1], snap.position[2]);
      }
      if (obj.quaternion) {
        obj.quaternion.set(
          snap.quaternion[0],
          snap.quaternion[1],
          snap.quaternion[2],
          snap.quaternion[3]
        );
      }
      if (obj.scale) {
        obj.scale.set(snap.scale[0], snap.scale[1], snap.scale[2]);
      }
      obj.visible = snap.visible;

      for (let i = 0; i < snap.meshMaterials.length; i++) {
        const entry = snap.meshMaterials[i];
        if (!entry.mesh) continue;
        entry.mesh.material = entry.isArray ? [...entry.originalMaterialRef] : entry.originalMaterialRef;

        for (let j = 0; j < entry.matProps.length; j++) {
          const mp = entry.matProps[j];
          const mat = mp.material;
          if (!mat) continue;
          if (mp.colorHex !== null && mat.color && typeof mat.color.setHex === 'function') {
            mat.color.setHex(mp.colorHex);
          }
          if (mp.emissiveHex !== null && mat.emissive && typeof mat.emissive.setHex === 'function') {
            mat.emissive.setHex(mp.emissiveHex);
          }
          if (mp.roughness !== null && 'roughness' in mat) mat.roughness = mp.roughness;
          if (mp.metalness !== null && 'metalness' in mat) mat.metalness = mp.metalness;
          if (mp.opacity !== null && 'opacity' in mat) mat.opacity = mp.opacity;
          if (mp.transparent !== null && 'transparent' in mat) {
            if (mat.transparent !== mp.transparent) {
              mat.transparent = mp.transparent;
              mat.needsUpdate = true;
            }
          }
        }
      }

      if (typeof obj.updateMatrixWorld === 'function') {
        obj.updateMatrixWorld(true);
      }
    });

    if (this.cameraSnapshot && camera && camera.position) {
      const cs = this.cameraSnapshot;
      camera.position.set(cs.position[0], cs.position[1], cs.position[2]);
      if (cs.quaternion && camera.quaternion) {
        camera.quaternion.set(cs.quaternion[0], cs.quaternion[1], cs.quaternion[2], cs.quaternion[3]);
      }
      if (controls) {
        if (cs.controlsTarget && controls.target) {
          controls.target.set(cs.controlsTarget[0], cs.controlsTarget[1], cs.controlsTarget[2]);
        }
        if (cs.autoRotate !== null) {
          controls.autoRotate = cs.autoRotate;
        }
        if (typeof controls.update === 'function') {
          controls.update();
        }
      }
      if (typeof camera.updateMatrixWorld === 'function') {
        camera.updateMatrixWorld(true);
      }
    }

    this.objectSnapshots.clear();
    this.groupMemberKeys.clear();
    this.cameraSnapshot = null;
    this.isActive = false;

    if (typeof onRestoreEditorVisuals === 'function') {
      try {
        onRestoreEditorVisuals();
      } catch (err) {
        console.warn('[PlayModeSandbox] onRestoreEditorVisuals error:', err);
      }
    }
  }
}
