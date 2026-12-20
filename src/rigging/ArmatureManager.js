/**
 * ArmatureManager — Core Armature & Rigging Orchestrator.
 *
 * Self-contained, THREE_LIB-parameterized rigging manager for ar-test, ARExperience,
 * and ProductViewer. Manages:
 *   - Native THREE.Bone hierarchies & rest-pose storage
 *   - Humanoid, Quadruped, Avian, and Custom rig generation & bounding-box auto-fit
 *   - Edit Armature Mode (move head/tail, extrude, subdivide, reparent, rename, delete, X-symmetry)
 *   - Pose Mode (Quaternion FK, Reset Bone/All, Copy/Paste Pose, Mirror Pose L<->R)
 *   - X-Ray mesh translucency during Edit Mode (non-destructively restored on exit)
 *   - Center-of-volume raycasting for custom bone placement
 *   - Full JSON serialization for Undo/Redo and Firebase batch save/load
 */

import * as THREE from 'three';
import {
  buildRigBlueprint,
  getMirrorBoneName,
  getSymmetrySide,
  isRootMotionBone
} from './rigTemplates.js';

let _armatureSeq = 1;
let _boneSeq = 1;

function nextArmatureId() {
  return `arm_${Date.now().toString(36)}_${_armatureSeq++}`;
}

function nextBoneId() {
  return `bone_${Date.now().toString(36)}_${_boneSeq++}`;
}

/**
 * Sanitizes a display bone name (e.g. "UpperArm.L") into a valid Three.js PropertyBinding
 * node name ("UpperArm_L") so AnimationMixer and GLTFExporter bind tracks without dot collisions.
 */
export function sanitizeBoneNodeName(displayName = '') {
  return String(displayName || 'Bone')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_');
}

export class ArmatureManager {
  constructor(options = {}) {
    this.T = options.THREE_LIB || THREE;
    this.sceneRoot = options.sceneRoot || null;

    /** @type {Map<string, object>} */
    this.armatures = new Map();
    this.activeArmatureId = null;
    this.selectedBoneId = null;
    this.selectedPart = 'head'; // 'head' | 'tail' | 'body'
    this.hoveredBoneId = null;

    /** 'object' | 'edit' | 'pose' | 'weight' */
    this.mode = 'object';
    this.symmetryEnabled = true;

    this._poseClipboard = null;
    this._savedPoseBeforeEdit = new Map(); // armatureId -> pose snapshot
    this._xrayOriginals = new Map(); // material.uuid -> { mat, opacity, transparent, depthWrite }
    this._listeners = new Set();
    this._revision = 0;
  }

  setSceneRoot(sceneRoot, THREE_LIB = null) {
    if (THREE_LIB) this.T = THREE_LIB;
    this.sceneRoot = sceneRoot;
    if (sceneRoot) {
      this.armatures.forEach((arm) => {
        if (arm.rootGroup && arm.rootGroup.parent !== sceneRoot) {
          sceneRoot.add(arm.rootGroup);
        }
      });
    }
  }

  subscribe(fn) {
    if (typeof fn !== 'function') return () => {};
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _notify() {
    this._revision++;
    const snap = this.getSnapshot();
    this._listeners.forEach((fn) => {
      try {
        fn(snap);
      } catch (err) {
        console.warn('[ArmatureManager] listener error:', err);
      }
    });
  }

  getActiveArmature() {
    if (this.activeArmatureId && this.armatures.has(this.activeArmatureId)) {
      return this.armatures.get(this.activeArmatureId);
    }
    const first = this.armatures.values().next().value || null;
    if (first) this.activeArmatureId = first.id;
    return first;
  }

  getArmatureByTarget(targetType, targetId) {
    for (const arm of this.armatures.values()) {
      if (arm.targetType === targetType && arm.targetId === targetId) {
        return arm;
      }
    }
    return null;
  }

  getAllArmatures() {
    return Array.from(this.armatures.values());
  }

  // =========================================================================
  // PRESET GENERATION & AUTO-FIT TO TARGET MESH BOUNDING BOX
  // =========================================================================

  /**
   * Spawns a new Armature from a preset ('humanoid' | 'quadruped' | 'avian' | 'custom')
   * automatically scaled and aligned to `targetObject3D`'s world bounding box.
   */
  createFromPreset(presetId, targetObject3D = null, options = {}) {
    const T = this.T;
    const armId = options.id || nextArmatureId();
    const blueprint = buildRigBlueprint(presetId, options.presetOptions || {});

    // Compute world bounding box of target mesh(es)
    const box = new T.Box3();
    if (targetObject3D) {
      targetObject3D.updateMatrixWorld(true);
      box.setFromObject(targetObject3D);
    }
    if (box.isEmpty()) {
      box.set(new T.Vector3(-0.4, 0, -0.25), new T.Vector3(0.4, 1.4, 0.25));
    }

    const size = new T.Vector3();
    const center = new T.Vector3();
    box.getSize(size);
    box.getCenter(center);

    // Prevent degenerate flat dimensions
    const sx = Math.max(size.x, 0.12);
    const sy = Math.max(size.y, 0.12);
    const sz = Math.max(size.z, 0.12);

    // Place armature root at the bottom-center of the mesh's world bounding box
    const rootGroup = new T.Group();
    rootGroup.name = options.name || `${presetId.charAt(0).toUpperCase() + presetId.slice(1)} Rig`;
    rootGroup.position.set(center.x, box.min.y, center.z);
    rootGroup.userData = {
      isArmatureRoot: true,
      armatureId: armId,
      presetId
    };

    if (this.sceneRoot) {
      this.sceneRoot.add(rootGroup);
    }
    rootGroup.updateMatrixWorld(true);

    const arm = {
      id: armId,
      name: rootGroup.name,
      presetId,
      targetType: options.targetType || null,
      targetId: options.targetId || null,
      targetName: options.targetName || '',
      rootGroup,
      boneMap: new Map(),   // boneId -> THREE.Bone
      boneMeta: new Map(),  // boneId -> metadata
      boneOrder: [],        // ordered boneIds (parents before children)
      skeleton: null,
      boundMeshes: [],      // [{ skinnedMesh, originalMesh, parent, index, materialBackup }]
      attachedProps: [],    // [{ propType, propId, propName, boneId, localMatrix }]
      ikChains: [],         // [{ id, label, upperBoneId, lowerBoneId, effectorBoneId, enabled, poleHint }]
      isBound: false,
      visible: true,
      facingFlipped: false,
      rootFlipped180: false,
      autoWeightSettings: {
        falloffPower: 3.0,
        smoothingPasses: 2,
        bleedPrevention: true
      },
      customWeights: null   // Optional per-mesh override weights from Weight Painting
    };

    // Map normalized [nx, ny, nz] -> armature-local [lx, ly, lz]
    const normToLocal = ([nx, ny, nz]) => [
      nx * sx,
      ny * sy,
      nz * sz
    ];

    const nameToBoneId = new Map();
    const localHeads = new Map();
    const ikChainBuilder = new Map();

    blueprint.forEach((bp) => {
      const boneId = nextBoneId();
      nameToBoneId.set(bp.name, boneId);

      const bone = new T.Bone();
      bone.name = sanitizeBoneNodeName(bp.name);
      bone.userData = { isRigBone: true, boneId, armatureId: armId, displayName: bp.name };

      const headArm = normToLocal(bp.head);
      const tailArm = normToLocal(bp.tail);
      localHeads.set(boneId, headArm);

      const parentId = bp.parent ? (nameToBoneId.get(bp.parent) || null) : null;
      if (parentId && arm.boneMap.has(parentId)) {
        const pHead = localHeads.get(parentId) || [0, 0, 0];
        bone.position.set(
          headArm[0] - pHead[0],
          headArm[1] - pHead[1],
          headArm[2] - pHead[2]
        );
        arm.boneMap.get(parentId).add(bone);
      } else {
        bone.position.set(headArm[0], headArm[1], headArm[2]);
        rootGroup.add(bone);
      }

      const tailLocal = [
        tailArm[0] - headArm[0],
        tailArm[1] - headArm[1],
        tailArm[2] - headArm[2]
      ];
      // Ensure non-zero tail length
      if (Math.hypot(tailLocal[0], tailLocal[1], tailLocal[2]) < 1e-4) {
        tailLocal[1] = Math.max(0.05, sy * 0.08);
      }

      const envelopeRadius = Math.max(0.02, (bp.envelopeRadius || 0.1) * Math.max(sx, sy, sz));
      const meta = {
        id: boneId,
        name: bp.name,
        parentId,
        tailLocal,
        symmetrySide: bp.symmetrySide || getSymmetrySide(bp.name),
        envelopeRadius,
        visible: true,
        locked: false,
        restPosition: [bone.position.x, bone.position.y, bone.position.z],
        restQuaternion: [0, 0, 0, 1],
        restScale: [1, 1, 1]
      };

      bone.userData.restPosition = [...meta.restPosition];
      bone.userData.restQuaternion = [...meta.restQuaternion];
      bone.userData.restScale = [...meta.restScale];

      arm.boneMap.set(boneId, bone);
      arm.boneMeta.set(boneId, meta);
      arm.boneOrder.push(boneId);

      if (bp.ikChain?.id) {
        if (!ikChainBuilder.has(bp.ikChain.id)) {
          ikChainBuilder.set(bp.ikChain.id, {
            id: bp.ikChain.id,
            label: bp.ikChain.id.replace('.', ' '),
            upperBoneId: null,
            lowerBoneId: null,
            effectorBoneId: null,
            enabled: false,
            poleHint: bp.ikChain.poleHint || [0, 0, 1]
          });
        }
        const chain = ikChainBuilder.get(bp.ikChain.id);
        if (bp.ikChain.role === 'upper') chain.upperBoneId = boneId;
        if (bp.ikChain.role === 'lower') chain.lowerBoneId = boneId;
        if (bp.ikChain.role === 'effector') chain.effectorBoneId = boneId;
        if (bp.ikChain.poleHint) chain.poleHint = bp.ikChain.poleHint;
      }
    });

    ikChainBuilder.forEach((chain) => {
      if (chain.upperBoneId && chain.lowerBoneId && chain.effectorBoneId) {
        arm.ikChains.push(chain);
      }
    });

    rootGroup.updateMatrixWorld(true);
    this.armatures.set(armId, arm);
    this.activeArmatureId = armId;
    this.selectedBoneId = arm.boneOrder[1] || arm.boneOrder[0] || null;
    this.selectedPart = 'head';

    if (options.enterEditMode !== false) {
      this.setMode('edit', targetObject3D);
    } else {
      this._notify();
    }

    return arm;
  }

  /**
   * Re-scales and aligns an armature's rest pose to fit `targetObject3D`'s current world bounding box.
   */
  autoFitToTarget(armatureId, targetObject3D) {
    const arm = this.armatures.get(armatureId);
    if (!arm || !targetObject3D) return false;
    const T = this.T;

    targetObject3D.updateMatrixWorld(true);
    const targetBox = new T.Box3().setFromObject(targetObject3D);
    if (targetBox.isEmpty()) return false;

    // Compute current armature bone bounding box in world space
    arm.rootGroup.updateMatrixWorld(true);
    const rigBox = new T.Box3();
    const tmp = new T.Vector3();
    arm.boneOrder.forEach((id) => {
      const b = arm.boneMap.get(id);
      const m = arm.boneMeta.get(id);
      if (!b || !m) return;
      b.getWorldPosition(tmp);
      rigBox.expandByPoint(tmp);
      tmp.set(m.tailLocal[0], m.tailLocal[1], m.tailLocal[2]).applyMatrix4(b.matrixWorld);
      rigBox.expandByPoint(tmp);
    });
    if (rigBox.isEmpty()) return false;

    const targetSize = new T.Vector3();
    const targetCenter = new T.Vector3();
    targetBox.getSize(targetSize);
    targetBox.getCenter(targetCenter);

    const rigSize = new T.Vector3();
    rigBox.getSize(rigSize);

    const scaleX = rigSize.x > 1e-4 ? targetSize.x / rigSize.x : 1;
    const scaleY = rigSize.y > 1e-4 ? targetSize.y / rigSize.y : 1;
    const scaleZ = rigSize.z > 1e-4 ? targetSize.z / rigSize.z : 1;
    const uniformScale = Math.max(0.05, Math.min(scaleY, Math.max(scaleX, scaleZ) * 1.15));

    // Move armature root to target bottom-center and scale bone rest offsets uniformly (no root shearing!)
    arm.rootGroup.position.set(targetCenter.x, targetBox.min.y, targetCenter.z);
    arm.boneOrder.forEach((id) => {
      const b = arm.boneMap.get(id);
      const m = arm.boneMeta.get(id);
      if (!b || !m) return;
      b.position.multiplyScalar(uniformScale);
      m.restPosition = [b.position.x, b.position.y, b.position.z];
      m.tailLocal = [
        m.tailLocal[0] * uniformScale,
        m.tailLocal[1] * uniformScale,
        m.tailLocal[2] * uniformScale
      ];
      m.envelopeRadius = Math.max(0.015, m.envelopeRadius * uniformScale);
      b.userData.restPosition = [...m.restPosition];
    });
    arm.rootGroup.updateMatrixWorld(true);
    this._notify();
    return true;
  }

  deleteArmature(armatureId) {
    const arm = this.armatures.get(armatureId);
    if (!arm) return;
    this._restoreXrayMaterials();
    if (arm.rootGroup?.parent) {
      arm.rootGroup.parent.remove(arm.rootGroup);
    }
    this.armatures.delete(armatureId);
    if (this.activeArmatureId === armatureId) {
      const next = this.armatures.values().next().value || null;
      this.activeArmatureId = next ? next.id : null;
      this.selectedBoneId = next ? (next.boneOrder[0] || null) : null;
      if (!next) this.mode = 'object';
    }
    this._notify();
  }

  // =========================================================================
  // MODE SWITCHING & NON-DESTRUCTIVE X-RAY / REST-POSE GUARDRAILS
  // =========================================================================

  setMode(nextMode, targetObject3D = null) {
    const valid = ['object', 'edit', 'pose', 'weight'];
    if (!valid.includes(nextMode)) return;
    const prevMode = this.mode;
    const arm = this.getActiveArmature();

    // Restore X-Ray transparency whenever leaving Edit Mode
    if (prevMode === 'edit' && nextMode !== 'edit') {
      this._restoreXrayMaterials();
      // If we saved a live pose before entering Edit Mode and didn't re-bind, restore it when returning to Pose Mode
      if (arm && nextMode === 'pose' && this._savedPoseBeforeEdit.has(arm.id)) {
        this._applyPoseMap(arm, this._savedPoseBeforeEdit.get(arm.id));
        this._savedPoseBeforeEdit.delete(arm.id);
      }
    }

    // Entering Edit Mode on an already-rigged/posed model snaps to Rest Pose cleanly
    if (nextMode === 'edit' && prevMode !== 'edit' && arm) {
      this._savedPoseBeforeEdit.set(arm.id, this._capturePoseMap(arm));
      this.resetAllPose(arm.id, { silent: true });
      if (targetObject3D) {
        this._applyXrayToTarget(targetObject3D);
      }
    }

    if (nextMode === 'object') {
      this._restoreXrayMaterials();
    }

    this.mode = nextMode;
    this._notify();
  }

  _applyXrayToTarget(targetObject3D) {
    this._restoreXrayMaterials();
    if (!targetObject3D) return;
    targetObject3D.traverse((node) => {
      if (!node.isMesh || !node.material) return;
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      mats.forEach((mat) => {
        if (!mat || this._xrayOriginals.has(mat.uuid)) return;
        this._xrayOriginals.set(mat.uuid, {
          mat,
          opacity: mat.opacity,
          transparent: mat.transparent,
          depthWrite: mat.depthWrite
        });
        mat.transparent = true;
        mat.opacity = Math.min(mat.opacity ?? 1, 0.45);
        mat.depthWrite = false;
        mat.needsUpdate = true;
      });
    });
  }

  _restoreXrayMaterials() {
    this._xrayOriginals.forEach((saved) => {
      try {
        saved.mat.opacity = saved.opacity;
        saved.mat.transparent = saved.transparent;
        saved.mat.depthWrite = saved.depthWrite;
        saved.mat.needsUpdate = true;
      } catch { /* ignore disposed mats */ }
    });
    this._xrayOriginals.clear();
  }

  selectBone(boneId, part = 'head', armatureId = null) {
    if (armatureId && this.armatures.has(armatureId)) {
      this.activeArmatureId = armatureId;
    }
    this.selectedBoneId = boneId || null;
    this.selectedPart = part || 'head';
    this._notify();
  }

  setSymmetryEnabled(enabled) {
    this.symmetryEnabled = Boolean(enabled);
    this._notify();
  }

  // =========================================================================
  // EDIT ARMATURE OPERATIONS (MOVE, EXTRUDE, SUBDIVIDE, REPARENT, DELETE)
  // =========================================================================

  _findMirrorBoneId(arm, boneId) {
    const meta = arm.boneMeta.get(boneId);
    if (!meta) return null;
    const mirrorName = getMirrorBoneName(meta.name);
    if (!mirrorName) return null;
    for (const [id, m] of arm.boneMeta.entries()) {
      if (m.name === mirrorName) return id;
    }
    return null;
  }

  /**
   * Moves a bone's head or tail joint to `worldPos` in Edit Armature Mode.
   * Preserves connected child bone world positions and optionally mirrors across armature local X.
   */
  moveBoneJoint(boneId, part = 'head', worldPos, options = {}) {
    const arm = this.getActiveArmature();
    if (!arm || !worldPos) return false;
    const bone = arm.boneMap.get(boneId);
    const meta = arm.boneMeta.get(boneId);
    if (!bone || !meta || meta.locked) return false;

    const T = this.T;
    arm.rootGroup.updateMatrixWorld(true);
    const invRoot = new T.Matrix4().copy(arm.rootGroup.matrixWorld).invert();
    const localInArm = new T.Vector3(worldPos.x, worldPos.y, worldPos.z).applyMatrix4(invRoot);

    this._applyJointLocalInArm(arm, boneId, part, localInArm);

    // X-Axis Symmetry Mirroring
    const shouldMirror = options.mirror !== undefined ? options.mirror : this.symmetryEnabled;
    if (shouldMirror && meta.symmetrySide !== 'C') {
      const mirrorId = this._findMirrorBoneId(arm, boneId);
      if (mirrorId && mirrorId !== boneId) {
        const mirroredPos = new T.Vector3(-localInArm.x, localInArm.y, localInArm.z);
        this._applyJointLocalInArm(arm, mirrorId, part, mirroredPos);
      }
    }

    arm.rootGroup.updateMatrixWorld(true);
    if (!options.silent) this._notify();
    return true;
  }

  _applyJointLocalInArm(arm, boneId, part, targetArmLocal) {
    const T = this.T;
    const bone = arm.boneMap.get(boneId);
    const meta = arm.boneMeta.get(boneId);
    if (!bone || !meta) return;

    arm.rootGroup.updateMatrixWorld(true);
    const invRoot = new T.Matrix4().copy(arm.rootGroup.matrixWorld).invert();

    // Compute current bone head & tail in armature-local space
    const curHead = new T.Vector3();
    bone.getWorldPosition(curHead).applyMatrix4(invRoot);

    if (part === 'tail') {
      // Update this bone's tailLocal = targetArmLocal - curHead (in bone parent/local space)
      const dx = targetArmLocal.x - curHead.x;
      const dy = targetArmLocal.y - curHead.y;
      const dz = targetArmLocal.z - curHead.z;
      if (Math.hypot(dx, dy, dz) > 0.005) {
        meta.tailLocal = [dx, dy, dz];
      }
      return;
    }

    // Moving bone HEAD: keep tail anchored in armature space and keep disconnected children anchored
    const oldTailArm = new T.Vector3(
      curHead.x + meta.tailLocal[0],
      curHead.y + meta.tailLocal[1],
      curHead.z + meta.tailLocal[2]
    );

    const delta = new T.Vector3().subVectors(targetArmLocal, curHead);
    bone.position.add(delta);
    meta.restPosition = [bone.position.x, bone.position.y, bone.position.z];
    bone.userData.restPosition = [...meta.restPosition];

    // Keep child bone heads stationary in armature space so moving a joint doesn't drag the whole limb away
    bone.children.forEach((child) => {
      if (!child.isBone) return;
      const cMeta = arm.boneMeta.get(child.userData?.boneId);
      child.position.sub(delta);
      if (cMeta) {
        cMeta.restPosition = [child.position.x, child.position.y, child.position.z];
        child.userData.restPosition = [...cMeta.restPosition];
      }
    });

    // Update this bone's tailLocal so its tail stays anchored (unless very short)
    const nextTailLocal = [
      oldTailArm.x - targetArmLocal.x,
      oldTailArm.y - targetArmLocal.y,
      oldTailArm.z - targetArmLocal.z
    ];
    if (Math.hypot(nextTailLocal[0], nextTailLocal[1], nextTailLocal[2]) > 0.01) {
      meta.tailLocal = nextTailLocal;
    }

    // If this bone's parent tail was connected to our old head, pull parent's tail along to stay visually connected!
    if (meta.parentId && arm.boneMeta.has(meta.parentId)) {
      const pBone = arm.boneMap.get(meta.parentId);
      const pMeta = arm.boneMeta.get(meta.parentId);
      if (pBone && pMeta) {
        const pHead = new T.Vector3();
        pBone.getWorldPosition(pHead).applyMatrix4(invRoot);
        const pTailArm = new T.Vector3(
          pHead.x + pMeta.tailLocal[0],
          pHead.y + pMeta.tailLocal[1],
          pHead.z + pMeta.tailLocal[2]
        );
        if (pTailArm.distanceTo(curHead) < 0.03) {
          pMeta.tailLocal = [
            targetArmLocal.x - pHead.x,
            targetArmLocal.y - pHead.y,
            targetArmLocal.z - pHead.z
          ];
        }
      }
    }
  }

  /**
   * Extrudes a new child bone starting from `parentBoneId`'s tail tip.
   */
  extrudeBone(parentBoneId = null, customTailWorldPos = null, options = {}) {
    const arm = this.getActiveArmature();
    if (!arm) return null;
    const T = this.T;

    const pId = parentBoneId || this.selectedBoneId || arm.boneOrder[0];
    const pBone = pId ? arm.boneMap.get(pId) : null;
    const pMeta = pId ? arm.boneMeta.get(pId) : null;

    arm.rootGroup.updateMatrixWorld(true);
    const invRoot = new T.Matrix4().copy(arm.rootGroup.matrixWorld).invert();

    const createOne = (parentId, headRelParent, tailLocal, baseName, side) => {
      const id = nextBoneId();
      let name = baseName;
      let suffix = 1;
      const existingNames = new Set(Array.from(arm.boneMeta.values()).map((m) => m.name));
      while (existingNames.has(name)) {
        name = `${baseName}_${suffix++}`;
      }
      const bone = new T.Bone();
      bone.name = sanitizeBoneNodeName(name);
      bone.position.set(headRelParent[0], headRelParent[1], headRelParent[2]);
      bone.userData = {
        isRigBone: true,
        boneId: id,
        armatureId: arm.id,
        displayName: name,
        restPosition: [...headRelParent],
        restQuaternion: [0, 0, 0, 1],
        restScale: [1, 1, 1]
      };

      const parentObj = parentId ? arm.boneMap.get(parentId) : arm.rootGroup;
      (parentObj || arm.rootGroup).add(bone);

      const meta = {
        id,
        name,
        parentId: parentId || null,
        tailLocal: [...tailLocal],
        symmetrySide: side,
        envelopeRadius: pMeta ? pMeta.envelopeRadius * 0.9 : 0.12,
        visible: true,
        locked: false,
        restPosition: [...headRelParent],
        restQuaternion: [0, 0, 0, 1],
        restScale: [1, 1, 1]
      };

      arm.boneMap.set(id, bone);
      arm.boneMeta.set(id, meta);
      arm.boneOrder.push(id);
      return id;
    };

    let headRelParent = [0, 0.2, 0];
    let tailLocal = [0, 0.25, 0];
    if (pBone && pMeta) {
      headRelParent = [...pMeta.tailLocal];
      if (customTailWorldPos) {
        const pHeadArm = new T.Vector3();
        pBone.getWorldPosition(pHeadArm).applyMatrix4(invRoot);
        const tailArm = new T.Vector3(customTailWorldPos.x, customTailWorldPos.y, customTailWorldPos.z).applyMatrix4(invRoot);
        const newHeadArm = pHeadArm.clone().add(new T.Vector3(...pMeta.tailLocal));
        tailLocal = [
          tailArm.x - newHeadArm.x,
          tailArm.y - newHeadArm.y,
          tailArm.z - newHeadArm.z
        ];
        if (Math.hypot(tailLocal[0], tailLocal[1], tailLocal[2]) < 0.01) {
          tailLocal = [...pMeta.tailLocal];
        }
      } else {
        tailLocal = [pMeta.tailLocal[0] * 0.9, pMeta.tailLocal[1] * 0.9, pMeta.tailLocal[2] * 0.9];
      }
    }

    const side = pMeta ? pMeta.symmetrySide : 'C';
    const baseName = pMeta
      ? (side !== 'C' ? `${pMeta.name.replace(/\.[LR]$/, '')}_Ext.${side}` : `${pMeta.name}_Ext`)
      : `Bone${arm.boneOrder.length + 1}`;

    const newId = createOne(pId, headRelParent, tailLocal, baseName, side);

    // Optional symmetry extrusion
    const shouldMirror = options.mirror !== undefined ? options.mirror : this.symmetryEnabled;
    if (shouldMirror && pId && side !== 'C') {
      const mirrorParentId = this._findMirrorBoneId(arm, pId);
      if (mirrorParentId && mirrorParentId !== pId) {
        const mirrorSide = side === 'L' ? 'R' : 'L';
        const mirrorName = getMirrorBoneName(arm.boneMeta.get(newId).name) || `${baseName}.${mirrorSide}`;
        const mpMeta = arm.boneMeta.get(mirrorParentId);
        createOne(
          mirrorParentId,
          mpMeta ? [...mpMeta.tailLocal] : [-headRelParent[0], headRelParent[1], headRelParent[2]],
          [-tailLocal[0], tailLocal[1], tailLocal[2]],
          mirrorName,
          mirrorSide
        );
      }
    }

    arm.rootGroup.updateMatrixWorld(true);
    this.selectedBoneId = newId;
    this.selectedPart = 'tail';
    this._notify();
    return newId;
  }

  /**
   * Subdivides a bone into two sequential bones at its midpoint.
   */
  subdivideBone(boneId = null) {
    const arm = this.getActiveArmature();
    if (!arm) return null;
    const id = boneId || this.selectedBoneId;
    const bone = arm.boneMap.get(id);
    const meta = arm.boneMeta.get(id);
    if (!bone || !meta || meta.locked) return null;

    const T = this.T;
    const halfTail = [meta.tailLocal[0] * 0.5, meta.tailLocal[1] * 0.5, meta.tailLocal[2] * 0.5];
    meta.tailLocal = [...halfTail];

    const midId = nextBoneId();
    const midName = meta.symmetrySide !== 'C'
      ? `${meta.name.replace(/\.[LR]$/, '')}_Mid.${meta.symmetrySide}`
      : `${meta.name}_Mid`;

    const midBone = new T.Bone();
    midBone.name = sanitizeBoneNodeName(midName);
    midBone.position.set(halfTail[0], halfTail[1], halfTail[2]);
    midBone.userData = {
      isRigBone: true,
      boneId: midId,
      armatureId: arm.id,
      displayName: midName,
      restPosition: [...halfTail],
      restQuaternion: [0, 0, 0, 1],
      restScale: [1, 1, 1]
    };

    // Move existing bone children onto midBone with adjusted local offset
    const existingChildren = bone.children.filter((c) => c.isBone);
    existingChildren.forEach((child) => {
      const cMeta = arm.boneMeta.get(child.userData?.boneId);
      bone.remove(child);
      midBone.add(child);
      child.position.set(
        child.position.x - halfTail[0],
        child.position.y - halfTail[1],
        child.position.z - halfTail[2]
      );
      if (cMeta) {
        cMeta.parentId = midId;
        cMeta.restPosition = [child.position.x, child.position.y, child.position.z];
        child.userData.restPosition = [...cMeta.restPosition];
      }
    });

    bone.add(midBone);

    const midMeta = {
      id: midId,
      name: midName,
      parentId: id,
      tailLocal: [...halfTail],
      symmetrySide: meta.symmetrySide,
      envelopeRadius: meta.envelopeRadius,
      visible: true,
      locked: false,
      restPosition: [...halfTail],
      restQuaternion: [0, 0, 0, 1],
      restScale: [1, 1, 1]
    };

    arm.boneMap.set(midId, midBone);
    arm.boneMeta.set(midId, midMeta);
    const idx = arm.boneOrder.indexOf(id);
    arm.boneOrder.splice(idx + 1, 0, midId);

    arm.rootGroup.updateMatrixWorld(true);
    this.selectedBoneId = midId;
    this._notify();
    return midId;
  }

  /**
   * Reparents `boneId` under `newParentId` (or rootGroup if null) while preserving world positions.
   */
  reparentBone(boneId, newParentId = null) {
    const arm = this.getActiveArmature();
    if (!arm || !boneId || boneId === newParentId) return false;
    const bone = arm.boneMap.get(boneId);
    const meta = arm.boneMeta.get(boneId);
    if (!bone || !meta || meta.locked) return false;

    // Prevent cycles (newParentId cannot be a descendant of boneId)
    let cursor = newParentId;
    while (cursor) {
      if (cursor === boneId) return false;
      cursor = arm.boneMeta.get(cursor)?.parentId || null;
    }

    const T = this.T;
    arm.rootGroup.updateMatrixWorld(true);
    const invRoot = new T.Matrix4().copy(arm.rootGroup.matrixWorld).invert();
    const boneHeadArm = new T.Vector3();
    bone.getWorldPosition(boneHeadArm).applyMatrix4(invRoot);

    const nextParentObj = newParentId ? arm.boneMap.get(newParentId) : arm.rootGroup;
    if (!nextParentObj) return false;

    const parentHeadArm = new T.Vector3();
    if (newParentId) {
      nextParentObj.getWorldPosition(parentHeadArm).applyMatrix4(invRoot);
    }

    if (bone.parent) bone.parent.remove(bone);
    nextParentObj.add(bone);

    bone.position.set(
      boneHeadArm.x - parentHeadArm.x,
      boneHeadArm.y - parentHeadArm.y,
      boneHeadArm.z - parentHeadArm.z
    );
    meta.parentId = newParentId || null;
    meta.restPosition = [bone.position.x, bone.position.y, bone.position.z];
    bone.userData.restPosition = [...meta.restPosition];

    this._rebuildTopologicalBoneOrder(arm);
    arm.rootGroup.updateMatrixWorld(true);
    this._notify();
    return true;
  }

  deleteBone(boneId = null) {
    const arm = this.getActiveArmature();
    if (!arm) return false;
    const id = boneId || this.selectedBoneId;
    if (!id || arm.boneOrder.length <= 1) return false; // Keep at least 1 root bone
    const bone = arm.boneMap.get(id);
    const meta = arm.boneMeta.get(id);
    if (!bone || !meta || meta.locked) return false;

    const parentObj = meta.parentId ? arm.boneMap.get(meta.parentId) : arm.rootGroup;
    // Re-attach children to deleted bone's parent
    const children = bone.children.filter((c) => c.isBone);
    children.forEach((child) => {
      const cMeta = arm.boneMeta.get(child.userData?.boneId);
      bone.remove(child);
      (parentObj || arm.rootGroup).add(child);
      child.position.add(bone.position);
      if (cMeta) {
        cMeta.parentId = meta.parentId || null;
        cMeta.restPosition = [child.position.x, child.position.y, child.position.z];
        child.userData.restPosition = [...cMeta.restPosition];
      }
    });

    if (bone.parent) bone.parent.remove(bone);
    arm.boneMap.delete(id);
    arm.boneMeta.delete(id);
    arm.boneOrder = arm.boneOrder.filter((b) => b !== id);
    arm.ikChains = arm.ikChains.filter(
      (c) => c.upperBoneId !== id && c.lowerBoneId !== id && c.effectorBoneId !== id
    );

    if (this.selectedBoneId === id) {
      this.selectedBoneId = meta.parentId || arm.boneOrder[0] || null;
    }
    arm.rootGroup.updateMatrixWorld(true);
    this._notify();
    return true;
  }

  renameBone(boneId, nextName) {
    const arm = this.getActiveArmature();
    if (!arm) return false;
    const clean = String(nextName || '').trim();
    if (!clean) return false;
    const bone = arm.boneMap.get(boneId);
    const meta = arm.boneMeta.get(boneId);
    if (!bone || !meta) return false;
    bone.name = sanitizeBoneNodeName(clean);
    bone.userData.displayName = clean;
    meta.name = clean;
    meta.symmetrySide = getSymmetrySide(clean);
    this._notify();
    return true;
  }

  toggleBoneVisibility(boneId) {
    const arm = this.getActiveArmature();
    const meta = arm?.boneMeta.get(boneId);
    if (!meta) return;
    meta.visible = meta.visible === false ? true : false;
    this._notify();
  }

  toggleBoneLock(boneId) {
    const arm = this.getActiveArmature();
    const meta = arm?.boneMeta.get(boneId);
    if (!meta) return;
    meta.locked = !meta.locked;
    this._notify();
  }

  updateAutoWeightSettings(armatureId, partial) {
    const arm = this.armatures.get(armatureId) || this.getActiveArmature();
    if (!arm || !partial) return;
    arm.autoWeightSettings = { ...arm.autoWeightSettings, ...partial };
    this._notify();
  }

  /**
   * Center-of-Volume Raycasting for Custom Bone placement:
   * Intersects `targetObject3D` double-sided and returns the midpoint between entry and exit hits.
   */
  raycastCenterOfVolume(raycaster, targetObject3D) {
    if (!raycaster || !targetObject3D) return null;
    const T = this.T;
    const savedSides = [];
    targetObject3D.traverse((node) => {
      if (node.isMesh && node.material) {
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        mats.forEach((m) => {
          savedSides.push([m, m.side]);
          m.side = T.DoubleSide;
        });
      }
    });

    const hits = raycaster.intersectObject(targetObject3D, true);

    savedSides.forEach(([m, side]) => {
      m.side = side;
    });

    if (hits.length >= 2) {
      return new T.Vector3().addVectors(hits[0].point, hits[1].point).multiplyScalar(0.5);
    }
    if (hits.length === 1) {
      return hits[0].point.clone();
    }
    return null;
  }

  _rebuildTopologicalBoneOrder(arm) {
    const order = [];
    const visit = (obj) => {
      if (obj.isBone && obj.userData?.boneId && arm.boneMeta.has(obj.userData.boneId)) {
        order.push(obj.userData.boneId);
      }
      if (obj.children) {
        obj.children.forEach(visit);
      }
    };
    visit(arm.rootGroup);
    arm.boneOrder = order;
  }

  // =========================================================================
  // POSE MODE OPERATIONS (RESET, COPY/PASTE, MIRROR L <-> R)
  // =========================================================================

  resetBonePose(boneId = null, options = {}) {
    const arm = this.getActiveArmature();
    if (!arm) return;
    const id = boneId || this.selectedBoneId;
    const bone = arm.boneMap.get(id);
    const meta = arm.boneMeta.get(id);
    if (!bone || !meta) return;

    bone.position.set(meta.restPosition[0], meta.restPosition[1], meta.restPosition[2]);
    bone.quaternion.set(meta.restQuaternion[0], meta.restQuaternion[1], meta.restQuaternion[2], meta.restQuaternion[3]);
    bone.scale.set(meta.restScale[0], meta.restScale[1], meta.restScale[2]);
    bone.updateMatrixWorld(true);
    if (arm.skeleton) arm.skeleton.update();
    if (!options.silent) this._notify();
  }

  resetAllPose(armatureId = null, options = {}) {
    const arm = armatureId ? this.armatures.get(armatureId) : this.getActiveArmature();
    if (!arm) return;
    arm.boneOrder.forEach((id) => {
      const bone = arm.boneMap.get(id);
      const meta = arm.boneMeta.get(id);
      if (!bone || !meta) return;
      bone.position.set(meta.restPosition[0], meta.restPosition[1], meta.restPosition[2]);
      bone.quaternion.set(meta.restQuaternion[0], meta.restQuaternion[1], meta.restQuaternion[2], meta.restQuaternion[3]);
      bone.scale.set(meta.restScale[0], meta.restScale[1], meta.restScale[2]);
    });
    arm.rootGroup.updateMatrixWorld(true);
    if (arm.skeleton) arm.skeleton.update();
    if (!options.silent) this._notify();
  }

  _capturePoseMap(arm) {
    const pose = {};
    arm.boneOrder.forEach((id) => {
      const b = arm.boneMap.get(id);
      const m = arm.boneMeta.get(id);
      if (!b || !m) return;
      pose[m.name] = {
        position: [b.position.x, b.position.y, b.position.z],
        quaternion: [b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w],
        scale: [b.scale.x, b.scale.y, b.scale.z]
      };
    });
    return pose;
  }

  _applyPoseMap(arm, poseMap) {
    if (!arm || !poseMap) return;
    arm.boneOrder.forEach((id) => {
      const b = arm.boneMap.get(id);
      const m = arm.boneMeta.get(id);
      const p = m ? poseMap[m.name] : null;
      if (!b || !p) return;
      if (Array.isArray(p.position)) b.position.set(p.position[0], p.position[1], p.position[2]);
      if (Array.isArray(p.quaternion)) b.quaternion.set(p.quaternion[0], p.quaternion[1], p.quaternion[2], p.quaternion[3]);
      if (Array.isArray(p.scale)) b.scale.set(p.scale[0], p.scale[1], p.scale[2]);
    });
    arm.rootGroup.updateMatrixWorld(true);
    if (arm.skeleton) arm.skeleton.update();
  }

  copyPose(armatureId = null) {
    const arm = armatureId ? this.armatures.get(armatureId) : this.getActiveArmature();
    if (!arm) return false;
    this._poseClipboard = this._capturePoseMap(arm);
    this._notify();
    return true;
  }

  pastePose(armatureId = null) {
    const arm = armatureId ? this.armatures.get(armatureId) : this.getActiveArmature();
    if (!arm || !this._poseClipboard) return false;
    this._applyPoseMap(arm, this._poseClipboard);
    this._notify();
    return true;
  }

  /**
   * Mirrors the current pose across the X-axis (swaps & mirrors .L <-> .R bone quaternions).
   */
  mirrorPose(armatureId = null) {
    const arm = armatureId ? this.armatures.get(armatureId) : this.getActiveArmature();
    if (!arm) return false;

    const current = this._capturePoseMap(arm);
    const mirrorQuatX = ([x, y, z, w]) => [x, -y, -z, w];

    arm.boneOrder.forEach((id) => {
      const b = arm.boneMap.get(id);
      const m = arm.boneMeta.get(id);
      if (!b || !m) return;
      const mirrorName = getMirrorBoneName(m.name);
      if (mirrorName && current[mirrorName]) {
        const mq = mirrorQuatX(current[mirrorName].quaternion);
        b.quaternion.set(mq[0], mq[1], mq[2], mq[3]);
      } else if (m.symmetrySide === 'C' && current[m.name]) {
        const mq = mirrorQuatX(current[m.name].quaternion);
        b.quaternion.set(mq[0], mq[1], mq[2], mq[3]);
        if (isRootMotionBone(m.name)) {
          b.position.x = -current[m.name].position[0];
        }
      }
    });

    arm.rootGroup.updateMatrixWorld(true);
    if (arm.skeleton) arm.skeleton.update();
    this._notify();
    return true;
  }

  toggleIKChain(chainId, enabled = null) {
    const arm = this.getActiveArmature();
    if (!arm) return;
    const chain = arm.ikChains.find((c) => c.id === chainId);
    if (!chain) return;
    chain.enabled = enabled !== null ? Boolean(enabled) : !chain.enabled;
    this._notify();
  }

  /**
   * Flips an UNBOUND armature 180 degrees around the Y axis so its front (face, jaw, knees, feet)
   * matches a character mesh that was authored facing -Z instead of +Z.
   * For already-bound armatures, toggles `facingFlipped` so animation presets & clips invert front/back
   * without spinning the bound mesh.
   */
  flipArmatureFacing(armatureId = null) {
    const arm = armatureId ? this.armatures.get(armatureId) : this.getActiveArmature();
    if (!arm || !arm.rootGroup) return null;

    if (!arm.isBound) {
      const T = this.T;
      const q180 = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI);
      arm.rootGroup.quaternion.premultiply(q180).normalize();
      arm.rootGroup.updateMatrixWorld(true);
      arm.rootFlipped180 = !arm.rootFlipped180;
      this._notify();
      return { mode: 'rotatedRoot', rootFlipped180: arm.rootFlipped180, facingFlipped: Boolean(arm.facingFlipped) };
    }

    arm.facingFlipped = !arm.facingFlipped;
    arm.rootGroup.userData = arm.rootGroup.userData || {};
    arm.rootGroup.userData.facingFlipped = arm.facingFlipped;
    this._notify();
    return { mode: 'animFacingToggle', rootFlipped180: Boolean(arm.rootFlipped180), facingFlipped: arm.facingFlipped };
  }

  // =========================================================================
  // SERIALIZATION & UI SNAPSHOT
  // =========================================================================

  exportStateJSON() {
    const armaturesList = [];
    this.armatures.forEach((arm) => {
      const bones = arm.boneOrder.map((id) => {
        const b = arm.boneMap.get(id);
        const m = arm.boneMeta.get(id);
        return {
          id: m.id,
          name: m.name,
          parentId: m.parentId,
          tailLocal: [...m.tailLocal],
          symmetrySide: m.symmetrySide,
          envelopeRadius: m.envelopeRadius,
          visible: m.visible !== false,
          locked: Boolean(m.locked),
          restPosition: [...m.restPosition],
          restQuaternion: [...m.restQuaternion],
          restScale: [...m.restScale],
          posePosition: b ? [b.position.x, b.position.y, b.position.z] : [...m.restPosition],
          poseQuaternion: b ? [b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w] : [...m.restQuaternion],
          poseScale: b ? [b.scale.x, b.scale.y, b.scale.z] : [...m.restScale]
        };
      });

      armaturesList.push({
        id: arm.id,
        name: arm.name,
        presetId: arm.presetId,
        targetType: arm.targetType,
        targetId: arm.targetId,
        targetName: arm.targetName,
        rootPosition: [arm.rootGroup.position.x, arm.rootGroup.position.y, arm.rootGroup.position.z],
        rootQuaternion: [arm.rootGroup.quaternion.x, arm.rootGroup.quaternion.y, arm.rootGroup.quaternion.z, arm.rootGroup.quaternion.w],
        rootScale: [arm.rootGroup.scale.x, arm.rootGroup.scale.y, arm.rootGroup.scale.z],
        isBound: Boolean(arm.isBound),
        visible: arm.visible !== false,
        facingFlipped: Boolean(arm.facingFlipped),
        rootFlipped180: Boolean(arm.rootFlipped180),
        autoWeightSettings: { ...arm.autoWeightSettings },
        ikChains: arm.ikChains.map((c) => ({ ...c })),
        attachedProps: arm.attachedProps.map((p) => ({ ...p })),
        customWeights: arm.customWeights ? JSON.parse(JSON.stringify(arm.customWeights)) : null,
        bones
      });
    });

    return {
      version: 1,
      activeArmatureId: this.activeArmatureId,
      selectedBoneId: this.selectedBoneId,
      mode: this.mode,
      symmetryEnabled: this.symmetryEnabled,
      armatures: armaturesList
    };
  }

  /**
   * Rebuilds all armatures from serialized JSON (does not automatically re-bind SkinnedMeshes;
   * callers pass the returned bound armatures to SkinningEngine.rebindFromSavedState).
   */
  importStateJSON(data) {
    if (!data || !Array.isArray(data.armatures)) return [];
    const T = this.T;

    // Remove existing armature rootGroups from scene
    this._restoreXrayMaterials();
    this.armatures.forEach((arm) => {
      if (arm.rootGroup?.parent) arm.rootGroup.parent.remove(arm.rootGroup);
    });
    this.armatures.clear();

    const imported = [];
    data.armatures.forEach((saved) => {
      if (!saved || !saved.id) return;
      const rootGroup = new T.Group();
      rootGroup.name = saved.name || 'Armature';
      if (Array.isArray(saved.rootPosition)) {
        rootGroup.position.set(saved.rootPosition[0], saved.rootPosition[1], saved.rootPosition[2]);
      }
      if (Array.isArray(saved.rootQuaternion)) {
        rootGroup.quaternion.set(saved.rootQuaternion[0], saved.rootQuaternion[1], saved.rootQuaternion[2], saved.rootQuaternion[3]);
      }
      if (Array.isArray(saved.rootScale)) {
        rootGroup.scale.set(saved.rootScale[0], saved.rootScale[1], saved.rootScale[2]);
      }
      rootGroup.userData = {
        isArmatureRoot: true,
        armatureId: saved.id,
        presetId: saved.presetId || 'custom',
        facingFlipped: Boolean(saved.facingFlipped)
      };
      if (this.sceneRoot) this.sceneRoot.add(rootGroup);

      const arm = {
        id: saved.id,
        name: rootGroup.name,
        presetId: saved.presetId || 'custom',
        targetType: saved.targetType || null,
        targetId: saved.targetId || null,
        targetName: saved.targetName || '',
        rootGroup,
        boneMap: new Map(),
        boneMeta: new Map(),
        boneOrder: [],
        skeleton: null,
        boundMeshes: [],
        attachedProps: Array.isArray(saved.attachedProps) ? saved.attachedProps.map((p) => ({ ...p })) : [],
        ikChains: Array.isArray(saved.ikChains) ? saved.ikChains.map((c) => ({ ...c })) : [],
        isBound: Boolean(saved.isBound),
        visible: saved.visible !== false,
        facingFlipped: Boolean(saved.facingFlipped),
        rootFlipped180: Boolean(saved.rootFlipped180),
        autoWeightSettings: {
          falloffPower: 3.0,
          smoothingPasses: 2,
          bleedPrevention: true,
          ...(saved.autoWeightSettings || {})
        },
        customWeights: saved.customWeights ? JSON.parse(JSON.stringify(saved.customWeights)) : null
      };

      // Pass 1: create all bones
      (saved.bones || []).forEach((sb) => {
        const bone = new T.Bone();
        bone.name = sanitizeBoneNodeName(sb.name);
        const pos = sb.posePosition || sb.restPosition || [0, 0, 0];
        const quat = sb.poseQuaternion || sb.restQuaternion || [0, 0, 0, 1];
        const scl = sb.poseScale || sb.restScale || [1, 1, 1];
        bone.position.set(pos[0], pos[1], pos[2]);
        bone.quaternion.set(quat[0], quat[1], quat[2], quat[3]);
        bone.scale.set(scl[0], scl[1], scl[2]);
        bone.userData = {
          isRigBone: true,
          boneId: sb.id,
          armatureId: saved.id,
          displayName: sb.name,
          restPosition: [...(sb.restPosition || pos)],
          restQuaternion: [...(sb.restQuaternion || [0, 0, 0, 1])],
          restScale: [...(sb.restScale || [1, 1, 1])]
        };
        arm.boneMap.set(sb.id, bone);
        arm.boneMeta.set(sb.id, {
          id: sb.id,
          name: sb.name,
          parentId: sb.parentId || null,
          tailLocal: [...(sb.tailLocal || [0, 0.15, 0])],
          symmetrySide: sb.symmetrySide || getSymmetrySide(sb.name),
          envelopeRadius: Number(sb.envelopeRadius ?? 0.1),
          visible: sb.visible !== false,
          locked: Boolean(sb.locked),
          restPosition: [...(sb.restPosition || pos)],
          restQuaternion: [...(sb.restQuaternion || [0, 0, 0, 1])],
          restScale: [...(sb.restScale || [1, 1, 1])]
        });
        arm.boneOrder.push(sb.id);
      });

      // Pass 2: link hierarchy
      arm.boneOrder.forEach((id) => {
        const bone = arm.boneMap.get(id);
        const meta = arm.boneMeta.get(id);
        if (meta.parentId && arm.boneMap.has(meta.parentId)) {
          arm.boneMap.get(meta.parentId).add(bone);
        } else {
          rootGroup.add(bone);
        }
      });

      rootGroup.updateMatrixWorld(true);
      this.armatures.set(arm.id, arm);
      imported.push(arm);
    });

    this.activeArmatureId = data.activeArmatureId && this.armatures.has(data.activeArmatureId)
      ? data.activeArmatureId
      : (imported[0]?.id || null);
    this.selectedBoneId = data.selectedBoneId || null;
    this.symmetryEnabled = data.symmetryEnabled !== false;
    this.mode = data.mode || 'object';
    this._notify();
    return imported;
  }

  getSnapshot() {
    const armaturesList = [];
    this.armatures.forEach((arm) => {
      const bones = arm.boneOrder.map((id) => {
        const m = arm.boneMeta.get(id);
        const b = arm.boneMap.get(id);
        return {
          id: m.id,
          name: m.name,
          parentId: m.parentId,
          symmetrySide: m.symmetrySide,
          envelopeRadius: m.envelopeRadius,
          visible: m.visible !== false,
          locked: Boolean(m.locked),
          isRootMotion: isRootMotionBone(m.name),
          tailLocal: [...m.tailLocal],
          position: b ? [b.position.x, b.position.y, b.position.z] : [...m.restPosition],
          quaternion: b ? [b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w] : [...m.restQuaternion]
        };
      });

      armaturesList.push({
        id: arm.id,
        name: arm.name,
        presetId: arm.presetId,
        targetType: arm.targetType,
        targetId: arm.targetId,
        targetName: arm.targetName,
        isBound: Boolean(arm.isBound),
        boundMeshCount: arm.boundMeshes.length,
        visible: arm.visible !== false,
        facingFlipped: Boolean(arm.facingFlipped),
        rootFlipped180: Boolean(arm.rootFlipped180),
        autoWeightSettings: { ...arm.autoWeightSettings },
        ikChains: arm.ikChains.map((c) => ({ ...c })),
        attachedProps: arm.attachedProps.map((p) => ({ ...p })),
        bones
      });
    });

    return {
      revision: this._revision,
      mode: this.mode,
      symmetryEnabled: this.symmetryEnabled,
      activeArmatureId: this.activeArmatureId,
      selectedBoneId: this.selectedBoneId,
      selectedPart: this.selectedPart,
      hasPoseClipboard: Boolean(this._poseClipboard),
      armatures: armaturesList
    };
  }

  dispose() {
    this._restoreXrayMaterials();
    this.armatures.forEach((arm) => {
      if (arm.rootGroup?.parent) arm.rootGroup.parent.remove(arm.rootGroup);
    });
    this.armatures.clear();
    this._listeners.clear();
  }
}
