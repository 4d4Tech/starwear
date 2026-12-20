/**
 * RigAnimationBridge — Thin adapter connecting ArmatureManager to ar-test's AnimationManager.
 *
 * Uses native Three.js bone property tracks (`${bone.name}.quaternion`, `${bone.name}.position`,
 * `${bone.name}.scale`) rooted on `armature.rootGroup` so rigged clips play seamlessly in
 * ARTest, ARExperience, ProductViewer, and export directly via GLTFExporter.
 */

import { isRootMotionBone } from './rigTemplates.js';

export class RigAnimationBridge {
  constructor(armatureManager, animationManager = null) {
    this.armatureManager = armatureManager;
    this.animationManager = animationManager;
  }

  setAnimationManager(animationManager) {
    this.animationManager = animationManager;
  }

  getTargetKey(armatureId) {
    return `armature:${armatureId}`;
  }

  /**
   * Registers (or refreshes) an armature's rootGroup inside AnimationManager
   * and links its live THREE.Skeleton so skeleton.update() executes right after mixer evaluation.
   */
  syncArmatureTarget(armatureId) {
    const mgr = this.animationManager;
    const arm = this.armatureManager?.armatures.get(armatureId);
    if (!mgr || !arm || !arm.rootGroup) return null;

    const targetKey = this.getTargetKey(armatureId);
    arm.rootGroup.userData = arm.rootGroup.userData || {};
    arm.rootGroup.userData.__skeletonRef = arm.skeleton || null;

    const existing = mgr.targets.get(targetKey);
    if (existing && existing.object === arm.rootGroup) {
      existing.name = arm.name;
      return targetKey;
    }

    mgr.registerObject(targetKey, arm.rootGroup, {
      name: arm.name || 'Armature Rig',
      type: 'armature'
    });
    return targetKey;
  }

  /**
   * Syncs all current armatures into AnimationManager.
   */
  syncAllArmatures() {
    if (!this.armatureManager || !this.animationManager) return;
    this.armatureManager.armatures.forEach((arm) => {
      this.syncArmatureTarget(arm.id);
    });
  }

  /**
   * Unregisters an armature from AnimationManager when deleted.
   */
  unregisterArmature(armatureId) {
    if (!this.animationManager || !armatureId) return;
    this.animationManager.unregisterObject(this.getTargetKey(armatureId));
  }

  /**
   * Records a keyframe at the current timeline playhead for a single bone.
   * Always records Quaternion rotation (SLERP); also records Position for Root/Hips/Pelvis
   * (or when `includePosition` is true), and optionally Scale.
   */
  keyframeBone(armatureId, boneId, options = {}) {
    const mgr = this.animationManager;
    const arm = this.armatureManager?.armatures.get(armatureId);
    const bone = arm?.boneMap.get(boneId);
    const meta = arm?.boneMeta.get(boneId);
    if (!mgr || !arm || !bone || !meta) return false;

    const targetKey = this.syncArmatureTarget(armatureId);
    if (!targetKey) return false;

    const time = options.time !== undefined ? options.time : mgr.currentTime;
    const silent = Boolean(options.silent);
    const skipEvaluate = Boolean(options.skipEvaluate);

    mgr.addToTimeline(targetKey);

    // Primary track: Quaternion rotation (SLERP, gimbal-lock free)
    mgr.insertOrUpdateKeyframe(targetKey, `${bone.name}.quaternion`, {
      time,
      value: [bone.quaternion.x, bone.quaternion.y, bone.quaternion.z, bone.quaternion.w],
      skipEvaluate: true,
      silent: true
    });

    // Root motion position track (Root / Hips / Pelvis) or explicit position key
    if (options.includePosition || isRootMotionBone(meta.name)) {
      mgr.insertOrUpdateKeyframe(targetKey, `${bone.name}.position`, {
        time,
        value: [bone.position.x, bone.position.y, bone.position.z],
        skipEvaluate: true,
        silent: true
      });
    }

    // Optional squash-and-stretch scale track
    if (
      options.includeScale ||
      Math.abs(bone.scale.x - 1) > 1e-3 ||
      Math.abs(bone.scale.y - 1) > 1e-3 ||
      Math.abs(bone.scale.z - 1) > 1e-3
    ) {
      mgr.insertOrUpdateKeyframe(targetKey, `${bone.name}.scale`, {
        time,
        value: [bone.scale.x, bone.scale.y, bone.scale.z],
        skipEvaluate: true,
        silent: true
      });
    }

    if (!skipEvaluate) {
      mgr._evaluateAllAtTime(mgr.currentTime);
    }
    if (!silent) {
      mgr._notify(true);
    }
    return true;
  }

  /**
   * Records a full-body Pose keyframe for every bone in the active armature at the current playhead.
   */
  keyframeWholeRig(armatureId, options = {}) {
    const mgr = this.animationManager;
    const arm = this.armatureManager?.armatures.get(armatureId);
    if (!mgr || !arm) return false;

    const targetKey = this.syncArmatureTarget(armatureId);
    if (!targetKey) return false;

    const time = options.time !== undefined ? options.time : mgr.currentTime;
    arm.boneOrder.forEach((boneId) => {
      this.keyframeBone(armatureId, boneId, {
        time,
        includeScale: Boolean(options.includeScale),
        skipEvaluate: true,
        silent: true
      });
    });

    mgr._evaluateAllAtTime(mgr.currentTime);
    mgr._notify(true);
    return true;
  }

  /**
   * Hook called when a bone or IK handle gizmo drag finishes in Pose Mode.
   * Automatically records keyframes if AnimationManager Auto-Key is ON.
   */
  onPoseGizmoDragEnd(armatureId, affectedBoneIds = []) {
    const mgr = this.animationManager;
    if (!mgr || !mgr.autoKeyEnabled || !armatureId) return false;
    const ids = Array.isArray(affectedBoneIds) ? affectedBoneIds.filter(Boolean) : [];
    if (ids.length === 0) return false;

    ids.forEach((bId) => {
      this.keyframeBone(armatureId, bId, { skipEvaluate: true, silent: true });
    });
    mgr._evaluateAllAtTime(mgr.currentTime);
    mgr._notify(true);
    return true;
  }

  /**
   * Applies a skeletal Rig Animation Preset (Humanoid, Quadruped, Avian, or Custom Chain)
   * directly into AnimationManager starting at the current timeline playhead.
   */
  applyPreset(armatureId, presetId, options = {}) {
    const mgr = this.animationManager;
    if (!mgr || !armatureId || !presetId) return null;
    const targetKey = this.syncArmatureTarget(armatureId);
    if (!targetKey) return null;
    return mgr.applyRigPreset(targetKey, presetId, options);
  }
}
