/**
 * IKSolver — Zero-Allocation 2-Bone Analytical Inverse Kinematics Solver + Handle Overlay.
 *
 * Solves limb chains (Upper -> Lower -> Effector, e.g., UpperArm/Forearm/Hand or Thigh/Shin/Foot)
 * using exact Law of Cosines + pole-vector bend orientation.
 * When dragging an IK handle in Pose Mode, upper & lower bone quaternions update in real time
 * and can be baked directly into animation keyframes.
 */

import * as THREE from 'three';

export class IKSolver {
  constructor(THREE_LIB = THREE) {
    this.T = THREE_LIB || THREE;
    const T = this.T;

    this.handlesGroup = new T.Group();
    this.handlesGroup.name = 'starwear-ik-handles-overlay';
    this.handlesGroup.userData = { isIKHandlesGroup: true };

    /** @type {Map<string, THREE.Mesh>} chainKey -> handle mesh */
    this.handles = new Map();

    // Pre-allocated scratch math objects (zero GC pressure in render/drag loop)
    this._a = new T.Vector3();
    this._b = new T.Vector3();
    this._c = new T.Vector3();
    this._t = new T.Vector3();
    this._ab = new T.Vector3();
    this._bc = new T.Vector3();
    this._at = new T.Vector3();
    this._pole = new T.Vector3();
    this._planeN = new T.Vector3();
    this._bendDir = new T.Vector3();
    this._desiredMid = new T.Vector3();
    this._curDir = new T.Vector3();
    this._targetDir = new T.Vector3();
    this._deltaQ = new T.Quaternion();
    this._parentWorldQ = new T.Quaternion();
    this._worldQ = new T.Quaternion();
    this._invParentQ = new T.Quaternion();
  }

  /**
   * Synchronizes visible 3D IK handle meshes with enabled IK chains in Pose Mode.
   */
  syncHandles(armature, visible = false) {
    const T = this.T;
    this.handlesGroup.visible = Boolean(visible && armature);
    if (!visible || !armature) return;

    const activeKeys = new Set();
    armature.rootGroup.updateMatrixWorld(true);

    (armature.ikChains || []).forEach((chain) => {
      if (!chain.enabled) return;
      const key = `${armature.id}:${chain.id}`;
      activeKeys.add(key);

      let handle = this.handles.get(key);
      if (!handle) {
        const geo = new T.OctahedronGeometry(0.042, 0);
        const mat = new T.MeshBasicMaterial({
          color: 0xe879f9,
          transparent: true,
          opacity: 0.9,
          depthTest: false
        });
        handle = new T.Mesh(geo, mat);
        handle.name = `IK_${chain.id}`;
        handle.renderOrder = 955;
        handle.userData = {
          isIKHandle: true,
          armatureId: armature.id,
          chainId: chain.id
        };
        this.handlesGroup.add(handle);
        this.handles.set(key, handle);
      }

      // Snap handle to current effector bone position when not actively being dragged
      const effBone = armature.boneMap.get(chain.effectorBoneId);
      if (effBone && window.__activeGizmoTarget !== handle) {
        effBone.getWorldPosition(this._c);
        handle.position.copy(this._c);
        handle.updateMatrixWorld(true);
      }
    });

    // Remove handles for disabled chains
    for (const [key, mesh] of Array.from(this.handles.entries())) {
      if (!activeKeys.has(key)) {
        this.handlesGroup.remove(mesh);
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) mesh.material.dispose();
        this.handles.delete(key);
      }
    }
  }

  /**
   * Solves 2-bone analytical IK for `chain` to reach `targetWorldPos`.
   * Mutates upperBone.quaternion and lowerBone.quaternion in place.
   */
  solveTwoBone(armature, chain, targetWorldPos) {
    if (!armature || !chain || !targetWorldPos) return false;
    const upperBone = armature.boneMap.get(chain.upperBoneId);
    const lowerBone = armature.boneMap.get(chain.lowerBoneId);
    const effBone = armature.boneMap.get(chain.effectorBoneId);
    if (!upperBone || !lowerBone || !effBone) return false;

    armature.rootGroup.updateMatrixWorld(true);
    upperBone.getWorldPosition(this._a);
    lowerBone.getWorldPosition(this._b);
    effBone.getWorldPosition(this._c);
    this._t.copy(targetWorldPos);

    this._ab.subVectors(this._b, this._a);
    this._bc.subVectors(this._c, this._b);
    const len1 = this._ab.length();
    const len2 = this._bc.length();
    if (len1 < 1e-5 || len2 < 1e-5) return false;

    this._at.subVectors(this._t, this._a);
    let dist = this._at.length();
    if (dist < 1e-5) return false;

    // Clamp target distance to reachable [|len1 - len2| + eps, len1 + len2 - eps]
    const minDist = Math.abs(len1 - len2) + 0.002;
    const maxDist = len1 + len2 - 0.002;
    dist = Math.max(minDist, Math.min(maxDist, dist));
    this._at.normalize();

    // Compute bend plane normal from poleHint (in armature space)
    const hint = chain.poleHint || [0, 0, 1];
    this._pole.set(hint[0], hint[1], hint[2]).applyQuaternion(
      armature.rootGroup.getWorldQuaternion(this._worldQ)
    ).normalize();

    // Project pole perpendicular to AT
    this._bendDir.copy(this._pole).addScaledVector(this._at, -this._pole.dot(this._at));
    if (this._bendDir.lengthSq() < 1e-6) {
      this._bendDir.set(0, 1, 0).cross(this._at);
      if (this._bendDir.lengthSq() < 1e-6) this._bendDir.set(1, 0, 0);
    }
    this._bendDir.normalize();

    // Law of cosines for angle at upper joint A
    const cosAlpha = Math.max(-1, Math.min(1, (len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist)));
    const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

    // Desired world position of mid joint B
    this._desiredMid
      .copy(this._a)
      .addScaledVector(this._at, len1 * cosAlpha)
      .addScaledVector(this._bendDir, len1 * sinAlpha);

    // 1. Rotate upperBone so A->B aligns with A->desiredMid
    this._curDir.subVectors(this._b, this._a).normalize();
    this._targetDir.subVectors(this._desiredMid, this._a).normalize();
    this._rotateBoneWorldDir(upperBone, this._curDir, this._targetDir);

    // Recompute updated world positions of B and C after upper bone rotation
    upperBone.updateMatrixWorld(true);
    lowerBone.getWorldPosition(this._b);
    effBone.getWorldPosition(this._c);

    // 2. Rotate lowerBone so B->C aligns with B->T
    this._curDir.subVectors(this._c, this._b).normalize();
    this._targetDir.subVectors(this._t, this._b);
    if (this._targetDir.lengthSq() > 1e-8) {
      this._targetDir.normalize();
      this._rotateBoneWorldDir(lowerBone, this._curDir, this._targetDir);
    }

    upperBone.updateMatrixWorld(true);
    if (armature.skeleton) armature.skeleton.update();
    return true;
  }

  _rotateBoneWorldDir(bone, curWorldDir, targetWorldDir) {
    const dot = curWorldDir.dot(targetWorldDir);
    if (dot > 0.999999) return;

    if (dot < -0.999999) {
      // 180-degree flip along perpendicular axis
      this._planeN.set(1, 0, 0).cross(curWorldDir);
      if (this._planeN.lengthSq() < 1e-6) this._planeN.set(0, 1, 0).cross(curWorldDir);
      this._planeN.normalize();
      this._deltaQ.setFromAxisAngle(this._planeN, Math.PI);
    } else {
      this._deltaQ.setFromUnitVectors(curWorldDir, targetWorldDir);
    }

    // Apply world delta rotation to bone's local quaternion:
    // newWorldQ = deltaQ * curWorldQ; newLocalQ = inv(parentWorldQ) * newWorldQ
    bone.getWorldQuaternion(this._worldQ);
    this._worldQ.premultiply(this._deltaQ);
    if (bone.parent) {
      bone.parent.getWorldQuaternion(this._parentWorldQ);
      this._invParentQ.copy(this._parentWorldQ).invert();
      bone.quaternion.copy(this._invParentQ).multiply(this._worldQ).normalize();
    } else {
      bone.quaternion.copy(this._worldQ).normalize();
    }
  }

  raycastHandles(raycaster) {
    if (!this.handlesGroup.visible || this.handles.size === 0 || !raycaster) return null;
    const meshes = Array.from(this.handles.values());
    const hits = raycaster.intersectObjects(meshes, false);
    if (hits.length === 0) return null;
    const h = hits[0].object;
    return {
      handle: h,
      armatureId: h.userData.armatureId,
      chainId: h.userData.chainId,
      distance: hits[0].distance
    };
  }

  dispose() {
    for (const mesh of this.handles.values()) {
      this.handlesGroup.remove(mesh);
      if (mesh.geometry) mesh.geometry.dispose();
      if (mesh.material) mesh.material.dispose();
    }
    this.handles.clear();
    if (this.handlesGroup.parent) this.handlesGroup.parent.remove(this.handlesGroup);
  }
}
