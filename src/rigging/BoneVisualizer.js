/**
 * High-Performance Instanced X-Ray Bone Visualizer.
 *
 * Renders the entire armature in a constant 2 draw calls via THREE.InstancedMesh:
 *   1) Octahedral bone bodies (oriented from bone head -> tail)
 *   2) Spherical joint caps (bone heads + terminal bone tails)
 *
 * Uses depthTest: false and high renderOrder so bones remain clearly readable inside solid meshes,
 * with color coding by side (Center = cyan, Left = blue, Right = orange, Active = gold).
 * Zero per-frame allocations inside update().
 */

import * as THREE from 'three';

const MAX_BONE_INSTANCES = 256;
const MAX_JOINT_INSTANCES = 512;

const COLOR_CENTER = 0x22d3ee; // Cyan
const COLOR_LEFT = 0x3b82f6;   // Blue
const COLOR_RIGHT = 0xfb923c;  // Orange / Coral
const COLOR_ACTIVE = 0xfacc15; // Bright Gold
const COLOR_HOVER = 0xfef08a;  // Soft Yellow
const COLOR_JOINT_BASE = 0xe2e8f0;

function createOctahedralBoneGeometry(T) {
  // Unit bone along +Y from y=0 (head) to y=1 (tail), widest at y=0.22
  const w = 0.115;
  const mid = 0.22;
  const verts = new Float32Array([
    // 4 lower faces (head to mid ring)
    0, 0, 0,   w, mid,  w,  -w, mid,  w,
    0, 0, 0,   w, mid, -w,   w, mid,  w,
    0, 0, 0,  -w, mid, -w,   w, mid, -w,
    0, 0, 0,  -w, mid,  w,  -w, mid, -w,
    // 4 upper faces (mid ring to tail tip)
    0, 1, 0,  -w, mid,  w,   w, mid,  w,
    0, 1, 0,   w, mid,  w,   w, mid, -w,
    0, 1, 0,   w, mid, -w,  -w, mid, -w,
    0, 1, 0,  -w, mid, -w,  -w, mid,  w
  ]);
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  return geo;
}

export class BoneVisualizer {
  constructor(THREE_LIB = THREE) {
    this.T = THREE_LIB || THREE;
    const T = this.T;

    this.group = new T.Group();
    this.group.name = 'starwear-bone-visualizer-overlay';
    this.group.userData = { isBoneVisualizer: true };

    const bodyGeo = createOctahedralBoneGeometry(T);
    const bodyMat = new T.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
      depthTest: false,
      depthWrite: false,
      wireframe: false
    });
    this.bodyMesh = new T.InstancedMesh(bodyGeo, bodyMat, MAX_BONE_INSTANCES);
    this.bodyMesh.name = 'starwear-bone-bodies';
    this.bodyMesh.count = 0;
    this.bodyMesh.renderOrder = 950;
    this.bodyMesh.frustumCulled = false;
    this.bodyMesh.userData = { isBoneVisualizerPart: 'body' };

    const jointGeo = new T.SphereGeometry(1, 12, 10);
    const jointMat = new T.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      depthTest: false,
      depthWrite: false
    });
    this.jointMesh = new T.InstancedMesh(jointGeo, jointMat, MAX_JOINT_INSTANCES);
    this.jointMesh.name = 'starwear-bone-joints';
    this.jointMesh.count = 0;
    this.jointMesh.renderOrder = 951;
    this.jointMesh.frustumCulled = false;
    this.jointMesh.userData = { isBoneVisualizerPart: 'joint' };

    this.group.add(this.bodyMesh);
    this.group.add(this.jointMesh);

    // Instance index -> lookup tables for instant raycast resolution
    this._bodyLookup = []; // [{ armatureId, boneId }]
    this._jointLookup = []; // [{ armatureId, boneId, part: 'head' | 'tail' }]

    // Scratch objects for zero-allocation update() loop
    this._headW = new T.Vector3();
    this._tailW = new T.Vector3();
    this._dir = new T.Vector3();
    this._up = new T.Vector3(0, 1, 0);
    this._quat = new T.Quaternion();
    this._scale = new T.Vector3();
    this._mat = new T.Matrix4();
    this._color = new T.Color();
    this._zeroScale = new T.Vector3(0, 0, 0);
    this._invGroupMat = new T.Matrix4();
  }

  setVisible(visible) {
    this.group.visible = Boolean(visible);
  }

  /**
   * Rebuilds instanced transforms and colors from all active armatures.
   * Zero object allocations inside loops.
   */
  update(armatures, options = {}) {
    const {
      selectedBoneId = null,
      selectedPart = 'head',
      hoveredBoneId = null,
      mode = 'object',
      activeArmatureId = null
    } = options;

    if (!armatures || armatures.length === 0 || mode === 'object') {
      this.bodyMesh.count = 0;
      this.jointMesh.count = 0;
      this._bodyLookup.length = 0;
      this._jointLookup.length = 0;
      this.group.visible = false;
      return;
    }

    this.group.visible = true;
    this.group.updateMatrixWorld(true);
    this._invGroupMat.copy(this.group.matrixWorld).invert();

    let bodyIdx = 0;
    let jointIdx = 0;
    this._bodyLookup.length = 0;
    this._jointLookup.length = 0;

    const isEditMode = mode === 'edit';

    for (let a = 0; a < armatures.length; a++) {
      const arm = armatures[a];
      if (!arm || !arm.visible) continue;
      if (activeArmatureId && arm.id !== activeArmatureId) continue;

      arm.rootGroup.updateMatrixWorld(true);
      const boneIds = arm.boneOrder || [];

      for (let i = 0; i < boneIds.length; i++) {
        const boneId = boneIds[i];
        const meta = arm.boneMeta.get(boneId);
        const boneObj = arm.boneMap.get(boneId);
        if (!meta || !boneObj || meta.visible === false) continue;
        if (bodyIdx >= MAX_BONE_INSTANCES || jointIdx + 2 > MAX_JOINT_INSTANCES) break;

        // World head position
        boneObj.getWorldPosition(this._headW);
        // World tail position = bone's local tail offset transformed by bone's matrixWorld
        this._tailW.set(meta.tailLocal[0], meta.tailLocal[1], meta.tailLocal[2]).applyMatrix4(boneObj.matrixWorld);

        // Convert to visualizer local space (handles if overlay is parented anywhere)
        this._headW.applyMatrix4(this._invGroupMat);
        this._tailW.applyMatrix4(this._invGroupMat);

        this._dir.subVectors(this._tailW, this._headW);
        const len = Math.max(0.012, this._dir.length());
        this._dir.multiplyScalar(1 / len);

        // Build quaternion rotating +Y to bone direction
        if (this._dir.y < -0.9999) {
          this._quat.set(1, 0, 0, 0);
        } else {
          this._quat.setFromUnitVectors(this._up, this._dir);
        }

        // Body instance
        const thickness = Math.max(0.06, Math.min(len, 0.35));
        this._scale.set(thickness, len, thickness);
        this._mat.compose(this._headW, this._quat, this._scale);
        this.bodyMesh.setMatrixAt(bodyIdx, this._mat);

        const isSelected = boneId === selectedBoneId;
        const isHovered = boneId === hoveredBoneId;
        let hex = COLOR_CENTER;
        if (meta.symmetrySide === 'L') hex = COLOR_LEFT;
        else if (meta.symmetrySide === 'R') hex = COLOR_RIGHT;
        if (isHovered && !isSelected) hex = COLOR_HOVER;
        if (isSelected) hex = COLOR_ACTIVE;

        this._color.setHex(hex);
        this.bodyMesh.setColorAt(bodyIdx, this._color);
        this._bodyLookup[bodyIdx] = { armatureId: arm.id, boneId };
        bodyIdx++;

        // Head joint sphere
        const jointR = Math.max(0.012, Math.min(0.032, len * 0.14));
        const headSelected = isSelected && (!isEditMode || selectedPart === 'head');
        this._scale.setScalar(headSelected ? jointR * 1.35 : jointR);
        this._quat.identity();
        this._mat.compose(this._headW, this._quat, this._scale);
        this.jointMesh.setMatrixAt(jointIdx, this._mat);
        this._color.setHex(headSelected ? COLOR_ACTIVE : (isHovered ? COLOR_HOVER : COLOR_JOINT_BASE));
        this.jointMesh.setColorAt(jointIdx, this._color);
        this._jointLookup[jointIdx] = { armatureId: arm.id, boneId, part: 'head' };
        jointIdx++;

        // Tail joint sphere (clickable in Edit Mode to adjust bone length/direction, or on leaf bones)
        const hasChildren = boneObj.children.some((c) => c.isBone);
        if (isEditMode || !hasChildren) {
          const tailSelected = isSelected && isEditMode && selectedPart === 'tail';
          this._scale.setScalar(tailSelected ? jointR * 1.35 : jointR * 0.85);
          this._mat.compose(this._tailW, this._quat, this._scale);
          this.jointMesh.setMatrixAt(jointIdx, this._mat);
          this._color.setHex(tailSelected ? COLOR_ACTIVE : (isSelected ? 0xfde68a : hex));
          this.jointMesh.setColorAt(jointIdx, this._color);
          this._jointLookup[jointIdx] = { armatureId: arm.id, boneId, part: 'tail' };
          jointIdx++;
        }
      }
    }

    this.bodyMesh.count = bodyIdx;
    this.jointMesh.count = jointIdx;
    this.bodyMesh.instanceMatrix.needsUpdate = true;
    if (this.bodyMesh.instanceColor) this.bodyMesh.instanceColor.needsUpdate = true;
    this.jointMesh.instanceMatrix.needsUpdate = true;
    if (this.jointMesh.instanceColor) this.jointMesh.instanceColor.needsUpdate = true;
  }

  /**
   * Raycasts joints first, then bone bodies (priority over character mesh).
   * Returns { armatureId, boneId, part: 'head' | 'tail' | 'body', distance, point } or null.
   */
  raycast(raycaster) {
    if (!this.group.visible || !raycaster) return null;

    if (this.jointMesh.count > 0) {
      const jointHits = raycaster.intersectObject(this.jointMesh, false);
      if (jointHits.length > 0) {
        const hit = jointHits[0];
        const info = this._jointLookup[hit.instanceId];
        if (info) {
          return {
            armatureId: info.armatureId,
            boneId: info.boneId,
            part: info.part,
            distance: hit.distance,
            point: hit.point.clone()
          };
        }
      }
    }

    if (this.bodyMesh.count > 0) {
      const bodyHits = raycaster.intersectObject(this.bodyMesh, false);
      if (bodyHits.length > 0) {
        const hit = bodyHits[0];
        const info = this._bodyLookup[hit.instanceId];
        if (info) {
          return {
            armatureId: info.armatureId,
            boneId: info.boneId,
            part: 'body',
            distance: hit.distance,
            point: hit.point.clone()
          };
        }
      }
    }

    return null;
  }

  dispose() {
    if (this.group.parent) this.group.parent.remove(this.group);
    if (this.bodyMesh.geometry) this.bodyMesh.geometry.dispose();
    if (this.bodyMesh.material) this.bodyMesh.material.dispose();
    if (this.jointMesh.geometry) this.jointMesh.geometry.dispose();
    if (this.jointMesh.material) this.jointMesh.material.dispose();
  }
}
