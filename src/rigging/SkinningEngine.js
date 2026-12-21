/**
 * SkinningEngine — Mesh-to-SkinnedMesh Conversion, Bleed-Resistant Auto-Skinning,
 * Laplacian Weight Smoothing, Multi-Mesh Detached Binding, Unbind, Prop Parenting,
 * and SkeletonUtils-safe Cloning.
 */

import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

/**
 * Computes shortest distance from point P to segment AB, and returns [dist, t].
 */
function pointToSegmentDistSq(px, py, pz, ax, ay, az, bx, by, bz) {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const apx = px - ax;
  const apy = py - ay;
  const apz = pz - az;
  const abLenSq = abx * abx + aby * aby + abz * abz;
  let t = 0;
  if (abLenSq > 1e-10) {
    t = (apx * abx + apy * aby + apz * abz) / abLenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const cz = az + abz * t;
  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  return dx * dx + dy * dy + dz * dz;
}

/**
 * Builds vertex adjacency list (by position key so split UV seams smooth continuously!).
 */
function buildVertexAdjacency(geometry) {
  const pos = geometry.attributes.position;
  const count = pos.count;
  const index = geometry.index;

  // Group welded vertices by quantized spatial position so UV-split seams share weights smoothly
  const posKeyToVerts = new Map();
  const vertToWelded = new Array(count);
  for (let i = 0; i < count; i++) {
    const key = `${Math.round(pos.getX(i) * 10000)}_${Math.round(pos.getY(i) * 10000)}_${Math.round(pos.getZ(i) * 10000)}`;
    let list = posKeyToVerts.get(key);
    if (!list) {
      list = [];
      posKeyToVerts.set(key, list);
    }
    list.push(i);
    vertToWelded[i] = list;
  }

  const neighbors = Array.from({ length: count }, () => new Set());
  const addEdge = (a, b) => {
    if (a === b) return;
    neighbors[a].add(b);
    neighbors[b].add(a);
  };

  if (index) {
    const arr = index.array;
    for (let i = 0; i + 2 < arr.length; i += 3) {
      const a = arr[i];
      const b = arr[i + 1];
      const c = arr[i + 2];
      addEdge(a, b);
      addEdge(b, c);
      addEdge(c, a);
    }
  } else {
    for (let i = 0; i + 2 < count; i += 3) {
      addEdge(i, i + 1);
      addEdge(i + 1, i + 2);
      addEdge(i + 2, i);
    }
  }

  // Link welded seam vertices so smoothing keeps seams airtight
  posKeyToVerts.forEach((group) => {
    if (group.length > 1) {
      for (let i = 0; i < group.length; i++) {
        for (let j = i + 1; j < group.length; j++) {
          neighbors[group[i]].add(group[j]);
          neighbors[group[j]].add(group[i]);
        }
      }
    }
  });

  return neighbors.map((set) => Array.from(set));
}

/**
 * Collects all bindable Mesh nodes inside a target Object3D (single Mesh or multi-mesh Group).
 */
export function collectBindableMeshes(targetObject3D) {
  const meshes = [];
  if (!targetObject3D) return meshes;
  if (targetObject3D.isMesh && !targetObject3D.userData?.isBoneVisualizer) {
    meshes.push(targetObject3D);
    return meshes;
  }
  targetObject3D.traverse((node) => {
    if (
      node.isMesh &&
      node.geometry &&
      !node.userData?.isBoneVisualizer &&
      !node.userData?.isBoneVisualizerPart &&
      !node.userData?.isOriginHandle &&
      !node.userData?.isIKHandle
    ) {
      meshes.push(node);
    }
  });
  return meshes;
}

/**
 * Computes normalized top-4 skinIndex & skinWeight arrays for a BufferGeometry against bone segments.
 * Supports chunked async execution with progress reporting for high-poly meshes (> 30k vertices).
 */
export async function computeAutoSkinWeights(geometry, meshWorldMatrix, boneSegments, options = {}) {
  const {
    falloffPower = 3.0,
    smoothingPasses = 2,
    bleedPrevention = true,
    armatureInvWorldMatrix = null,
    onProgress = null,
    chunkSize = 4000,
    THREE_LIB = THREE
  } = options;

  const T = THREE_LIB || THREE;
  const posAttr = geometry.attributes.position;
  const vertCount = posAttr.count;
  const boneCount = boneSegments.length;

  const skinIndices = new Uint16Array(vertCount * 4);
  const skinWeights = new Float32Array(vertCount * 4);

  if (vertCount === 0 || boneCount === 0) {
    return { skinIndices, skinWeights };
  }

  const eps = 0.001;
  const p = Math.max(1.0, Math.min(8.0, Number(falloffPower) || 3.0));
  const tmpWorld = new T.Vector3();
  const tmpArm = new T.Vector3();

  // Temporary per-vertex bone score buffer (reused)
  const topIdx = new Int32Array(4);
  const topW = new Float32Array(4);

  for (let start = 0; start < vertCount; start += chunkSize) {
    const end = Math.min(vertCount, start + chunkSize);

    for (let v = start; v < end; v++) {
      tmpWorld.set(posAttr.getX(v), posAttr.getY(v), posAttr.getZ(v)).applyMatrix4(meshWorldMatrix);
      let armX = 0;
      if (bleedPrevention && armatureInvWorldMatrix) {
        tmpArm.copy(tmpWorld).applyMatrix4(armatureInvWorldMatrix);
        armX = tmpArm.x;
      }

      topIdx[0] = 0; topIdx[1] = 0; topIdx[2] = 0; topIdx[3] = 0;
      topW[0] = 0; topW[1] = 0; topW[2] = 0; topW[3] = 0;

      for (let b = 0; b < boneCount; b++) {
        const seg = boneSegments[b];
        // Skip utility Root bone if other bones exist and Root is just ground anchor
        if (seg.isGroundRoot && boneCount > 1) continue;

        let dSq = pointToSegmentDistSq(
          tmpWorld.x, tmpWorld.y, tmpWorld.z,
          seg.hx, seg.hy, seg.hz,
          seg.tx, seg.ty, seg.tz
        );
        let d = Math.sqrt(dSq);

        // Cross-Limb Bleed Prevention:
        // 1) Side isolation: heavily penalize opposite-side limb bones across the armature X-midline
        // 2) Envelope attenuation: softly attenuate bones well outside their envelopeRadius
        if (bleedPrevention) {
          if (seg.symmetrySide === 'L' && armX < -0.015) {
            d = d * 4.5 + 0.25;
          } else if (seg.symmetrySide === 'R' && armX > 0.015) {
            d = d * 4.5 + 0.25;
          }
          if (seg.envelopeRadius > 0 && d > seg.envelopeRadius * 1.4) {
            const excess = (d - seg.envelopeRadius * 1.4) / seg.envelopeRadius;
            d += excess * excess * seg.envelopeRadius * 0.65;
          }
        }

        const w = 1.0 / Math.pow(d + eps, p);

        // Maintain top-4 highest weights
        if (w > topW[3]) {
          let insertAt = 3;
          while (insertAt > 0 && w > topW[insertAt - 1]) {
            topW[insertAt] = topW[insertAt - 1];
            topIdx[insertAt] = topIdx[insertAt - 1];
            insertAt--;
          }
          topW[insertAt] = w;
          topIdx[insertAt] = b;
        }
      }

      // Normalize top-4 weights so sum === 1.0
      const sum = topW[0] + topW[1] + topW[2] + topW[3];
      const base = v * 4;
      if (sum > 1e-12) {
        const inv = 1.0 / sum;
        skinIndices[base] = topIdx[0];
        skinIndices[base + 1] = topIdx[1];
        skinIndices[base + 2] = topIdx[2];
        skinIndices[base + 3] = topIdx[3];
        skinWeights[base] = topW[0] * inv;
        skinWeights[base + 1] = topW[1] * inv;
        skinWeights[base + 2] = topW[2] * inv;
        skinWeights[base + 3] = topW[3] * inv;
      } else {
        skinIndices[base] = 0;
        skinWeights[base] = 1.0;
      }
    }

    if (typeof onProgress === 'function') {
      onProgress(Math.min(0.75, (end / vertCount) * 0.75));
    }
    // Yield to browser event loop for high-poly meshes so UI stays responsive
    if (vertCount > chunkSize && end < vertCount) {
      await new Promise((r) => setTimeout(r, 0));
      if (typeof options.shouldCancel === 'function' && options.shouldCancel()) {
        return null;
      }
    }
  }

  // Laplacian Weight Smoothing Passes (re-normalized to top-4 each pass)
  const passes = Math.max(0, Math.min(5, Number(smoothingPasses) || 0));
  if (passes > 0 && vertCount > 3) {
    const adjacency = buildVertexAdjacency(geometry);
    let curIdx = skinIndices;
    let curW = skinWeights;
    const accum = new Map();

    for (let pass = 0; pass < passes; pass++) {
      const nextIdx = new Uint16Array(vertCount * 4);
      const nextW = new Float32Array(vertCount * 4);

      for (let v = 0; v < vertCount; v++) {
        const nbrs = adjacency[v];
        const base = v * 4;
        if (!nbrs || nbrs.length === 0) {
          for (let k = 0; k < 4; k++) {
            nextIdx[base + k] = curIdx[base + k];
            nextW[base + k] = curW[base + k];
          }
          continue;
        }

        accum.clear();
        // Self weight (0.55) + neighbor average (0.45) preserves joint precision while removing pinches
        for (let k = 0; k < 4; k++) {
          const w = curW[base + k];
          if (w > 1e-6) {
            const bi = curIdx[base + k];
            accum.set(bi, (accum.get(bi) || 0) + w * 0.55);
          }
        }
        const nShare = 0.45 / nbrs.length;
        for (let n = 0; n < nbrs.length; n++) {
          const nb = nbrs[n] * 4;
          for (let k = 0; k < 4; k++) {
            const w = curW[nb + k];
            if (w > 1e-6) {
              const bi = curIdx[nb + k];
              accum.set(bi, (accum.get(bi) || 0) + w * nShare);
            }
          }
        }

        // Select top 4 & re-normalize
        const sorted = Array.from(accum.entries()).sort((a, b) => b[1] - a[1]).slice(0, 4);
        let sum = 0;
        for (let k = 0; k < sorted.length; k++) sum += sorted[k][1];
        const inv = sum > 1e-12 ? 1.0 / sum : 1.0;
        for (let k = 0; k < 4; k++) {
          if (k < sorted.length) {
            nextIdx[base + k] = sorted[k][0];
            nextW[base + k] = sorted[k][1] * inv;
          } else {
            nextIdx[base + k] = 0;
            nextW[base + k] = 0;
          }
        }
      }

      curIdx = nextIdx;
      curW = nextW;
      if (typeof onProgress === 'function') {
        onProgress(0.75 + ((pass + 1) / passes) * 0.25);
      }
      if (vertCount > chunkSize) {
        await new Promise((r) => setTimeout(r, 0));
        if (typeof options.shouldCancel === 'function' && options.shouldCancel()) {
          return null;
        }
      }
    }

    return { skinIndices: curIdx, skinWeights: curW };
  }

  if (typeof onProgress === 'function') onProgress(1.0);
  return { skinIndices, skinWeights };
}

/**
 * Extracts world-space bone segment descriptors from an Armature in Rest Pose.
 */
function buildBoneSegments(arm, T) {
  arm.rootGroup.updateMatrixWorld(true);
  const segments = [];
  const headW = new T.Vector3();
  const tailW = new T.Vector3();

  arm.boneOrder.forEach((boneId, idx) => {
    const bone = arm.boneMap.get(boneId);
    const meta = arm.boneMeta.get(boneId);
    if (!bone || !meta) return;
    bone.getWorldPosition(headW);
    tailW.set(meta.tailLocal[0], meta.tailLocal[1], meta.tailLocal[2]).applyMatrix4(bone.matrixWorld);

    const isGroundRoot =
      idx === 0 &&
      /^root$/i.test(meta.name) &&
      arm.boneOrder.length > 2;

    segments.push({
      boneId,
      boneIndex: idx,
      name: meta.name,
      hx: headW.x, hy: headW.y, hz: headW.z,
      tx: tailW.x, ty: tailW.y, tz: tailW.z,
      symmetrySide: meta.symmetrySide,
      envelopeRadius: meta.envelopeRadius || 0.1,
      isGroundRoot
    });
  });

  return segments;
}

/**
 * Binds a single Mesh or multi-mesh Group to an Armature, converting each static Mesh
 * into a native THREE.SkinnedMesh bound to a shared THREE.Skeleton via DetachedBindMode.
 * Preserves backups of original static meshes for 100% clean Unbind.
 */
export async function bindTargetToArmature(armatureManager, armatureId, targetObject3D, options = {}) {
  const arm = armatureManager.armatures.get(armatureId);
  if (!arm || !targetObject3D) return { ok: false, error: 'Missing armature or target mesh' };
  const T = armatureManager.T || THREE;
  const isCancelled = () => typeof options.shouldCancel === 'function' && Boolean(options.shouldCancel());

  // Clean up any orphaned SkinnedMeshes left behind from an interrupted/stale bind pass on the same target
  const staleToClean = [];
  targetObject3D.traverse((node) => {
    if (node.isSkinnedMesh && node.userData?.isRiggedSkinnedMesh && node.userData?.armatureId === arm.id) {
      staleToClean.push(node);
    }
  });
  staleToClean.forEach((sm) => {
    const p = sm.parent;
    const orig = sm.userData?.__originalMeshRef;
    if (p) {
      const idx = p.children.indexOf(sm);
      p.remove(sm);
      if (orig && !p.children.includes(orig)) {
        p.add(orig);
        if (idx >= 0 && idx < p.children.length - 1) {
          const restored = p.children.pop();
          p.children.splice(idx, 0, restored);
        }
      }
    }
    if (sm.geometry) sm.geometry.dispose();
  });

  // If already bound, unbind cleanly first so we always re-bind from clean static geometry!
  if (arm.isBound) {
    unbindArmature(armatureManager, armatureId, { silent: true });
  }
  if (isCancelled()) return { ok: false, cancelled: true };

  // Snap armature to Rest Pose before computing bind matrices & weights
  armatureManager.resetAllPose(armatureId, { silent: true });
  armatureManager._restoreXrayMaterials();

  targetObject3D.updateMatrixWorld(true);
  arm.rootGroup.updateMatrixWorld(true);

  const sourceMeshes = collectBindableMeshes(targetObject3D);
  if (sourceMeshes.length === 0) {
    return { ok: false, error: 'Selected object contains no bindable mesh geometry' };
  }

  // Build native THREE.Skeleton from ordered bones in Rest Pose
  const bones = arm.boneOrder.map((id) => arm.boneMap.get(id)).filter(Boolean);
  const skeleton = new T.Skeleton(bones);
  skeleton.calculateInverses();
  arm.skeleton = skeleton;

  const boneSegments = buildBoneSegments(arm, T);
  const invArmWorld = new T.Matrix4().copy(arm.rootGroup.matrixWorld).invert();
  const weightSettings = {
    ...arm.autoWeightSettings,
    ...(options.autoWeightSettings || {})
  };

  const boundRecords = [];
  const totalMeshes = sourceMeshes.length;

  for (let mIdx = 0; mIdx < totalMeshes; mIdx++) {
    const origMesh = sourceMeshes[mIdx];
    const parent = origMesh.parent;
    if (!parent) continue;

    origMesh.updateMatrixWorld(true);
    const clonedGeo = origMesh.geometry.clone();

    // Reuse saved custom painted weights if matching vertex count & bone count, else auto-weight
    const savedKey = origMesh.name || `mesh_${mIdx}`;
    const savedCustom = arm.customWeights?.[savedKey];
    let skinIndices;
    let skinWeights;

    if (
      !options.forceRecompute &&
      savedCustom &&
      savedCustom.vertexCount === clonedGeo.attributes.position.count &&
      savedCustom.boneCount === bones.length &&
      Array.isArray(savedCustom.skinIndices) &&
      Array.isArray(savedCustom.skinWeights)
    ) {
      skinIndices = new Uint16Array(savedCustom.skinIndices);
      skinWeights = new Float32Array(savedCustom.skinWeights);
    } else {
      const computed = await computeAutoSkinWeights(clonedGeo, origMesh.matrixWorld, boneSegments, {
        ...weightSettings,
        armatureInvWorldMatrix: invArmWorld,
        THREE_LIB: T,
        shouldCancel: options.shouldCancel,
        onProgress: (p) => {
          if (typeof options.onProgress === 'function') {
            options.onProgress((mIdx + p) / totalMeshes);
          }
        }
      });
      if (!computed || isCancelled()) {
        clonedGeo.dispose();
        // Roll back any meshes already swapped in earlier iterations of this cancelled bind
        boundRecords.forEach(({ skinnedMesh: sm, originalMesh: om, parent: pr }) => {
          if (pr && pr.children.includes(sm)) {
            const idx = pr.children.indexOf(sm);
            pr.remove(sm);
            if (om && !pr.children.includes(om)) {
              pr.add(om);
              if (idx >= 0 && idx < pr.children.length - 1) {
                const r = pr.children.pop();
                pr.children.splice(idx, 0, r);
              }
            }
          }
          if (sm.geometry) sm.geometry.dispose();
        });
        return { ok: false, cancelled: true };
      }
      skinIndices = computed.skinIndices;
      skinWeights = computed.skinWeights;
    }

    // Abort safely if cancelled or if another bind pass already detached/replaced origMesh
    if (isCancelled() || origMesh.parent !== parent) {
      clonedGeo.dispose();
      continue;
    }

    clonedGeo.setAttribute('skinIndex', new T.Uint16BufferAttribute(skinIndices, 4));
    clonedGeo.setAttribute('skinWeight', new T.Float32BufferAttribute(skinWeights, 4));

    // Create native SkinnedMesh copying material, transforms, shadows, and metadata
    const skinnedMesh = new T.SkinnedMesh(clonedGeo, origMesh.material);
    skinnedMesh.name = origMesh.name || `SkinnedMesh_${mIdx}`;
    skinnedMesh.position.copy(origMesh.position);
    skinnedMesh.quaternion.copy(origMesh.quaternion);
    skinnedMesh.scale.copy(origMesh.scale);
    skinnedMesh.castShadow = origMesh.castShadow;
    skinnedMesh.receiveShadow = origMesh.receiveShadow;
    skinnedMesh.visible = origMesh.visible;
    skinnedMesh.frustumCulled = false; // Prevent animated characters from vanishing outside rest bounding sphere
    skinnedMesh.userData = {
      ...(origMesh.userData || {}),
      isRiggedSkinnedMesh: true,
      armatureId: arm.id,
      rigMeshKey: savedKey,
      __originalMeshRef: origMesh
    };

    // Use DetachedBindMode so multi-mesh groups and scene-rooted armatures bind cleanly without parenting conflicts
    if ('DetachedBindMode' in T) {
      skinnedMesh.bindMode = T.DetachedBindMode;
    } else {
      skinnedMesh.bindMode = 'detached';
    }

    // Swap SkinnedMesh into the exact slot of originalMesh in the scene graph
    const childIndex = parent.children.indexOf(origMesh);
    parent.remove(origMesh);
    parent.add(skinnedMesh);
    if (childIndex >= 0 && childIndex < parent.children.length - 1) {
      // Preserve child ordering
      const added = parent.children.pop();
      parent.children.splice(childIndex, 0, added);
    }

    skinnedMesh.updateMatrixWorld(true);
    skinnedMesh.bind(skeleton, skinnedMesh.matrixWorld.clone());

    boundRecords.push({
      meshKey: savedKey,
      skinnedMesh,
      originalMesh: origMesh,
      parent
    });
  }

  arm.boundMeshes = boundRecords;
  arm.isBound = boundRecords.length > 0;
  arm._savedPoseBeforeEdit?.delete?.(arm.id);

  if (options.enterPoseMode !== false && arm.isBound) {
    armatureManager.setMode('pose');
  } else {
    armatureManager._notify();
  }

  return { ok: arm.isBound, boundCount: boundRecords.length, skeleton };
}

/**
 * Non-destructively unbinds an armature, restoring every original static THREE.Mesh
 * back into its exact original parent slot in the scene graph.
 */
export function unbindArmature(armatureManager, armatureId, options = {}) {
  const arm = armatureManager.armatures.get(armatureId);
  if (!arm) return false;

  if (Array.isArray(arm.boundMeshes)) {
    arm.boundMeshes.forEach((rec) => {
      const { skinnedMesh, originalMesh, parent } = rec;
      if (skinnedMesh && originalMesh && parent) {
        const idx = parent.children.indexOf(skinnedMesh);
        if (idx >= 0) {
          parent.remove(skinnedMesh);
          parent.add(originalMesh);
          if (idx < parent.children.length - 1) {
            const restored = parent.children.pop();
            parent.children.splice(idx, 0, restored);
          }
          originalMesh.updateMatrixWorld(true);
        }
        if (skinnedMesh.geometry) skinnedMesh.geometry.dispose();
      }
    });
  }

  arm.boundMeshes = [];
  arm.skeleton = null;
  arm.isBound = false;
  if (!options.silent) {
    if (armatureManager.mode === 'weight' || armatureManager.mode === 'pose') {
      armatureManager.setMode('edit');
    } else {
      armatureManager._notify();
    }
  }
  return true;
}

/**
 * Rigidly parents an accessory/prop Object3D (hat, weapon, eye, shape) onto a specific THREE.Bone
 * while preserving its current world transform.
 */
export function attachPropToBone(armatureManager, armatureId, boneId, propObject3D, propMeta = {}) {
  const arm = armatureManager.armatures.get(armatureId);
  const bone = arm?.boneMap.get(boneId);
  if (!arm || !bone || !propObject3D) return false;
  const T = armatureManager.T || THREE;

  // Store original parent so it can be cleanly detached later
  if (!propObject3D.userData.__preRigParent) {
    propObject3D.userData.__preRigParent = propObject3D.parent || null;
  }

  propObject3D.updateMatrixWorld(true);
  bone.updateMatrixWorld(true);

  const invBone = new T.Matrix4().copy(bone.matrixWorld).invert();
  const localMat = new T.Matrix4().multiplyMatrices(invBone, propObject3D.matrixWorld);

  if (propObject3D.parent) propObject3D.parent.remove(propObject3D);
  bone.add(propObject3D);
  localMat.decompose(propObject3D.position, propObject3D.quaternion, propObject3D.scale);
  propObject3D.updateMatrixWorld(true);

  const entry = {
    propType: propMeta.propType || 'object',
    propId: propMeta.propId || propObject3D.uuid,
    propName: propMeta.propName || propObject3D.name || 'Accessory',
    boneId,
    boneName: bone.name
  };
  arm.attachedProps = arm.attachedProps.filter((p) => !(p.propType === entry.propType && p.propId === entry.propId));
  arm.attachedProps.push(entry);
  armatureManager._notify();
  return true;
}

/**
 * Detaches a rigid prop from a bone back to its original parent preserving its world transform.
 */
export function detachPropFromBone(armatureManager, armatureId, propId, propObject3D = null) {
  const arm = armatureManager.armatures.get(armatureId);
  if (!arm) return false;
  const T = armatureManager.T || THREE;

  if (propObject3D) {
    const origParent = propObject3D.userData?.__preRigParent || armatureManager.sceneRoot;
    if (origParent) {
      propObject3D.updateMatrixWorld(true);
      origParent.updateMatrixWorld(true);
      const invOrig = new T.Matrix4().copy(origParent.matrixWorld).invert();
      const localMat = new T.Matrix4().multiplyMatrices(invOrig, propObject3D.matrixWorld);
      if (propObject3D.parent) propObject3D.parent.remove(propObject3D);
      origParent.add(propObject3D);
      localMat.decompose(propObject3D.position, propObject3D.quaternion, propObject3D.scale);
      propObject3D.updateMatrixWorld(true);
    }
    delete propObject3D.userData.__preRigParent;
  }

  arm.attachedProps = arm.attachedProps.filter((p) => p.propId !== propId);
  armatureManager._notify();
  return true;
}

/**
 * Clones a rigged model safely using SkeletonUtils.clone so the clone receives an
 * independent THREE.Skeleton instance (preventing shared-bone corruption).
 */
export function cloneRiggedObject(object3D) {
  if (!object3D) return null;
  try {
    return SkeletonUtils.clone(object3D);
  } catch (err) {
    console.warn('[SkinningEngine] SkeletonUtils.clone fallback:', err);
    return object3D.clone(true);
  }
}

/**
 * Captures current GPU skin weights from bound SkinnedMeshes onto `arm.customWeights`
 * so manually painted weights persist cleanly across Undo/Redo and project save/load.
 */
export function snapshotPaintedWeights(arm) {
  if (!arm || !Array.isArray(arm.boundMeshes) || arm.boundMeshes.length === 0) return;
  const out = {};
  const boneCount = arm.boneOrder.length;
  arm.boundMeshes.forEach((rec) => {
    const geo = rec.skinnedMesh?.geometry;
    const si = geo?.attributes?.skinIndex;
    const sw = geo?.attributes?.skinWeight;
    if (!si || !sw) return;
    out[rec.meshKey] = {
      vertexCount: geo.attributes.position.count,
      boneCount,
      skinIndices: Array.from(si.array),
      skinWeights: Array.from(sw.array, (v) => Number(v.toFixed(4)))
    };
  });
  arm.customWeights = out;
}
