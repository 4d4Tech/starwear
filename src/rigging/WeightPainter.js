/**
 * WeightPainter — Spatially Indexed Interactive Vertex Weight Painting & Heatmap Overlay.
 *
 * Features:
 *   - Spatial hash grid indexing over posed vertex positions (via skinnedMesh.getVertexPosition)
 *     so brush strokes only touch vertices inside the brush radius (fast even on high-poly meshes).
 *   - Real-time Heatmap Shader / Vertex-Color Visualization:
 *       Blue (0.0) -> Cyan (0.25) -> Green (0.5) -> Yellow (0.75) -> Red (1.0)
 *   - Brush modes: 'add' | 'subtract' | 'smooth'
 *   - Whole-mesh Normalize Weights utility
 *   - Optional X-Axis Symmetry Mirroring (paints mirrored vertex for matching .L/.R bone)
 */

import * as THREE from 'three';
import { getMirrorBoneName } from './rigTemplates.js';
import { snapshotPaintedWeights } from './SkinningEngine.js';

/**
 * Maps a weight in [0, 1] to an RGB heatmap color (Blue -> Cyan -> Green -> Yellow -> Red).
 */
export function weightToHeatmapRGB(w, out = [0, 0, 1]) {
  const t = Math.max(0, Math.min(1, Number(w) || 0));
  if (t < 0.25) {
    const u = t / 0.25;
    out[0] = 0; out[1] = u; out[2] = 1;
  } else if (t < 0.5) {
    const u = (t - 0.25) / 0.25;
    out[0] = 0; out[1] = 1; out[2] = 1 - u;
  } else if (t < 0.75) {
    const u = (t - 0.5) / 0.25;
    out[0] = u; out[1] = 1; out[2] = 0;
  } else {
    const u = (t - 0.75) / 0.25;
    out[0] = 1; out[1] = 1 - u; out[2] = 0;
  }
  return out;
}

export class WeightPainter {
  constructor(THREE_LIB = THREE) {
    this.T = THREE_LIB || THREE;
    this.brushRadius = 0.14;
    this.brushStrength = 0.35;
    this.brushMode = 'add'; // 'add' | 'subtract' | 'smooth'
    this.mirrorStrokes = true;

    this._activeArmature = null;
    this._activeBoneIndex = 0;
    this._materialBackups = new Map(); // skinnedMesh.uuid -> { material, hadColorAttr, prevColorAttr }
    this._spatialIndex = new Map();    // skinnedMesh.uuid -> { cellSize, cells: Map<key, number[]>, worldPositions: Float32Array }

    // 3D Brush Ring Cursor
    const T = this.T;
    this.brushCursor = new T.Mesh(
      new T.RingGeometry(0.92, 1.0, 32),
      new T.MeshBasicMaterial({
        color: 0xfacc15,
        side: T.DoubleSide,
        transparent: true,
        opacity: 0.85,
        depthTest: false
      })
    );
    this.brushCursor.name = 'starwear-weight-brush-cursor';
    this.brushCursor.visible = false;
    this.brushCursor.renderOrder = 960;

    // Scratch vectors
    this._tmpV = new T.Vector3();
    this._tmpW = new T.Vector3();
    this._tmpMirrorW = new T.Vector3();
    this._tmpInvArm = new T.Matrix4();
    this._rgb = [0, 0, 1];
  }

  setBrushSettings(settings = {}) {
    if (settings.radius !== undefined) this.brushRadius = Math.max(0.02, Number(settings.radius) || 0.14);
    if (settings.strength !== undefined) this.brushStrength = Math.max(0.01, Math.min(1.0, Number(settings.strength) || 0.35));
    if (settings.mode) this.brushMode = settings.mode;
    if (settings.mirrorStrokes !== undefined) this.mirrorStrokes = Boolean(settings.mirrorStrokes);
  }

  /**
   * Activates Weight Paint Mode on an armature's bound SkinnedMeshes:
   * swaps in heatmap vertex-color material and builds the spatial hash grid.
   */
  enter(armature, activeBoneIndex = 0) {
    this.exit();
    if (!armature || !armature.isBound || !armature.boundMeshes?.length) return false;
    const T = this.T;
    this._activeArmature = armature;
    this._activeBoneIndex = Math.max(0, activeBoneIndex);

    armature.boundMeshes.forEach((rec) => {
      const mesh = rec.skinnedMesh;
      if (!mesh || !mesh.geometry) return;
      const geo = mesh.geometry;
      const count = geo.attributes.position.count;

      this._materialBackups.set(mesh.uuid, {
        mesh,
        material: mesh.material,
        prevColorAttr: geo.attributes.color || null
      });

      const colors = new Float32Array(count * 3);
      geo.setAttribute('color', new T.BufferAttribute(colors, 3));

      const heatMat = new T.MeshBasicMaterial({
        vertexColors: true,
        side: T.DoubleSide
      });
      mesh.material = heatMat;

      this._buildSpatialIndex(mesh);
    });

    this.refreshHeatmap(this._activeBoneIndex);
    return true;
  }

  /**
   * Restores original PBR materials and clears temporary heatmap buffers.
   */
  exit() {
    this._materialBackups.forEach((bk) => {
      try {
        const { mesh, material, prevColorAttr } = bk;
        if (mesh.material && mesh.material !== material) {
          mesh.material.dispose();
        }
        mesh.material = material;
        if (prevColorAttr) {
          mesh.geometry.setAttribute('color', prevColorAttr);
        } else {
          mesh.geometry.deleteAttribute('color');
        }
      } catch { /* ignore */ }
    });
    this._materialBackups.clear();
    this._spatialIndex.clear();
    this.brushCursor.visible = false;
    this._activeArmature = null;
  }

  /**
   * Builds a lightweight spatial hash grid of posed world-space vertex positions.
   */
  _buildSpatialIndex(skinnedMesh) {
    const geo = skinnedMesh.geometry;
    const posAttr = geo.attributes.position;
    const count = posAttr.count;
    const cellSize = Math.max(0.05, this.brushRadius * 0.75);
    const cells = new Map();
    const worldPositions = new Float32Array(count * 3);

    skinnedMesh.updateMatrixWorld(true);
    const hasGetVertexPos = typeof skinnedMesh.getVertexPosition === 'function';

    for (let i = 0; i < count; i++) {
      if (hasGetVertexPos) {
        skinnedMesh.getVertexPosition(i, this._tmpV);
        this._tmpW.copy(this._tmpV).applyMatrix4(skinnedMesh.matrixWorld);
      } else {
        this._tmpW.set(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i)).applyMatrix4(skinnedMesh.matrixWorld);
      }
      worldPositions[i * 3] = this._tmpW.x;
      worldPositions[i * 3 + 1] = this._tmpW.y;
      worldPositions[i * 3 + 2] = this._tmpW.z;

      const cx = Math.floor(this._tmpW.x / cellSize);
      const cy = Math.floor(this._tmpW.y / cellSize);
      const cz = Math.floor(this._tmpW.z / cellSize);
      const key = `${cx},${cy},${cz}`;
      let bucket = cells.get(key);
      if (!bucket) {
        bucket = [];
        cells.set(key, bucket);
      }
      bucket.push(i);
    }

    this._spatialIndex.set(skinnedMesh.uuid, { cellSize, cells, worldPositions });
  }

  _queryVerticesInRadius(skinnedMesh, worldPoint, radius) {
    const idxData = this._spatialIndex.get(skinnedMesh.uuid);
    if (!idxData) return [];
    const { cellSize, cells, worldPositions } = idxData;
    const rSq = radius * radius;
    const minX = Math.floor((worldPoint.x - radius) / cellSize);
    const maxX = Math.floor((worldPoint.x + radius) / cellSize);
    const minY = Math.floor((worldPoint.y - radius) / cellSize);
    const maxY = Math.floor((worldPoint.y + radius) / cellSize);
    const minZ = Math.floor((worldPoint.z - radius) / cellSize);
    const maxZ = Math.floor((worldPoint.z + radius) / cellSize);

    const hits = [];
    for (let cx = minX; cx <= maxX; cx++) {
      for (let cy = minY; cy <= maxY; cy++) {
        for (let cz = minZ; cz <= maxZ; cz++) {
          const bucket = cells.get(`${cx},${cy},${cz}`);
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i++) {
            const v = bucket[i];
            const dx = worldPositions[v * 3] - worldPoint.x;
            const dy = worldPositions[v * 3 + 1] - worldPoint.y;
            const dz = worldPositions[v * 3 + 2] - worldPoint.z;
            const dSq = dx * dx + dy * dy + dz * dz;
            if (dSq <= rSq) {
              hits.push({ index: v, dist: Math.sqrt(dSq) });
            }
          }
        }
      }
    }
    return hits;
  }

  /**
   * Re-paints vertex heatmap colors for `boneIndex`.
   */
  refreshHeatmap(boneIndex = this._activeBoneIndex) {
    this._activeBoneIndex = Math.max(0, boneIndex);
    if (!this._activeArmature) return;

    this._activeArmature.boundMeshes.forEach((rec) => {
      const geo = rec.skinnedMesh?.geometry;
      const si = geo?.attributes?.skinIndex;
      const sw = geo?.attributes?.skinWeight;
      const col = geo?.attributes?.color;
      if (!si || !sw || !col) return;

      const count = geo.attributes.position.count;
      for (let v = 0; v < count; v++) {
        const w = this._getVertexWeightForBone(si, sw, v, this._activeBoneIndex);
        weightToHeatmapRGB(w, this._rgb);
        col.setXYZ(v, this._rgb[0], this._rgb[1], this._rgb[2]);
      }
      col.needsUpdate = true;
    });
  }

  _getVertexWeightForBone(skinIndexAttr, skinWeightAttr, vertIndex, boneIndex) {
    const base = vertIndex * 4;
    let total = 0;
    for (let k = 0; k < 4; k++) {
      if (skinIndexAttr.array[base + k] === boneIndex) {
        total += skinWeightAttr.array[base + k];
      }
    }
    return total;
  }

  _setVertexWeightForBone(skinIndexAttr, skinWeightAttr, vertIndex, boneIndex, nextWeight) {
    const base = vertIndex * 4;
    const clamped = Math.max(0, Math.min(1, nextWeight));

    // Look for existing slot or smallest weight slot
    let slot = -1;
    let minSlot = 0;
    let minVal = Infinity;
    for (let k = 0; k < 4; k++) {
      if (skinIndexAttr.array[base + k] === boneIndex) {
        slot = k;
        break;
      }
      if (skinWeightAttr.array[base + k] < minVal) {
        minVal = skinWeightAttr.array[base + k];
        minSlot = k;
      }
    }
    if (slot === -1) {
      if (clamped <= 1e-5) return;
      slot = minSlot;
      skinIndexAttr.array[base + slot] = boneIndex;
    }

    skinWeightAttr.array[base + slot] = clamped;

    // Normalize remaining weights so total === 1.0
    let otherSum = 0;
    for (let k = 0; k < 4; k++) {
      if (k !== slot) otherSum += skinWeightAttr.array[base + k];
    }

    const remaining = Math.max(0, 1.0 - clamped);
    if (otherSum > 1e-6) {
      const scale = remaining / otherSum;
      for (let k = 0; k < 4; k++) {
        if (k !== slot) skinWeightAttr.array[base + k] *= scale;
      }
    } else if (clamped < 1.0 && clamped > 1e-6) {
      // Only bone influencing this vertex — keep full 1.0 to avoid collapse to origin
      skinWeightAttr.array[base + slot] = 1.0;
    }
  }

  /**
   * Applies a single brush dab at `worldHitPoint` on `skinnedMesh` for `boneIndex`.
   */
  paintStroke(skinnedMesh, worldHitPoint, boneIndex = this._activeBoneIndex) {
    if (!this._activeArmature || !skinnedMesh || !worldHitPoint) return false;
    const painted = this._paintSingle(skinnedMesh, worldHitPoint, boneIndex);

    // Optional X-Axis Symmetry Mirroring
    if (this.mirrorStrokes && this._activeArmature) {
      const arm = this._activeArmature;
      const boneId = arm.boneOrder[boneIndex];
      const meta = arm.boneMeta.get(boneId);
      const mirrorName = meta ? getMirrorBoneName(meta.name) : null;
      const mirrorBoneIndex = mirrorName
        ? arm.boneOrder.findIndex((id) => arm.boneMeta.get(id)?.name === mirrorName)
        : boneIndex;

      if (mirrorBoneIndex >= 0) {
        arm.rootGroup.updateMatrixWorld(true);
        this._tmpInvArm.copy(arm.rootGroup.matrixWorld).invert();
        this._tmpMirrorW.copy(worldHitPoint).applyMatrix4(this._tmpInvArm);
        this._tmpMirrorW.x = -this._tmpMirrorW.x;
        this._tmpMirrorW.applyMatrix4(arm.rootGroup.matrixWorld);
        if (this._tmpMirrorW.distanceTo(worldHitPoint) > 0.01) {
          this._paintSingle(skinnedMesh, this._tmpMirrorW, mirrorBoneIndex);
        }
      }
    }

    if (painted) {
      snapshotPaintedWeights(this._activeArmature);
    }
    return painted;
  }

  _paintSingle(skinnedMesh, worldPoint, boneIndex) {
    const geo = skinnedMesh.geometry;
    const si = geo?.attributes?.skinIndex;
    const sw = geo?.attributes?.skinWeight;
    const col = geo?.attributes?.color;
    if (!si || !sw) return false;

    const hits = this._queryVerticesInRadius(skinnedMesh, worldPoint, this.brushRadius);
    if (hits.length === 0) return false;

    let avgW = 0;
    if (this.brushMode === 'smooth') {
      for (let i = 0; i < hits.length; i++) {
        avgW += this._getVertexWeightForBone(si, sw, hits[i].index, boneIndex);
      }
      avgW /= hits.length;
    }

    for (let i = 0; i < hits.length; i++) {
      const { index: v, dist } = hits[i];
      // Smooth cubic falloff from brush center to edge
      const norm = 1.0 - dist / this.brushRadius;
      const falloff = norm * norm * (3 - 2 * norm);
      const delta = falloff * this.brushStrength;
      const curW = this._getVertexWeightForBone(si, sw, v, boneIndex);

      let nextW = curW;
      if (this.brushMode === 'add') nextW = Math.min(1.0, curW + delta);
      else if (this.brushMode === 'subtract') nextW = Math.max(0.0, curW - delta);
      else if (this.brushMode === 'smooth') nextW = curW + (avgW - curW) * delta;

      this._setVertexWeightForBone(si, sw, v, boneIndex, nextW);

      if (col && boneIndex === this._activeBoneIndex) {
        const finalW = this._getVertexWeightForBone(si, sw, v, boneIndex);
        weightToHeatmapRGB(finalW, this._rgb);
        col.setXYZ(v, this._rgb[0], this._rgb[1], this._rgb[2]);
      }
    }

    si.needsUpdate = true;
    sw.needsUpdate = true;
    if (col) col.needsUpdate = true;
    return true;
  }

  /**
   * Normalizes all vertex weights across every bound SkinnedMesh on the active armature.
   */
  normalizeAllWeights(armature = this._activeArmature) {
    if (!armature || !armature.boundMeshes) return;
    armature.boundMeshes.forEach((rec) => {
      const sw = rec.skinnedMesh?.geometry?.attributes?.skinWeight;
      if (!sw) return;
      const arr = sw.array;
      for (let i = 0; i < arr.length; i += 4) {
        const sum = arr[i] + arr[i + 1] + arr[i + 2] + arr[i + 3];
        if (sum > 1e-8) {
          const inv = 1.0 / sum;
          arr[i] *= inv;
          arr[i + 1] *= inv;
          arr[i + 2] *= inv;
          arr[i + 3] *= inv;
        } else {
          arr[i] = 1.0;
          arr[i + 1] = 0;
          arr[i + 2] = 0;
          arr[i + 3] = 0;
        }
      }
      sw.needsUpdate = true;
    });
    snapshotPaintedWeights(armature);
    this.refreshHeatmap(this._activeBoneIndex);
  }

  /**
   * Updates the 3D brush ring cursor position and orientation on pointer move.
   */
  updateBrushCursor(hitPoint, hitNormal) {
    if (!hitPoint) {
      this.brushCursor.visible = false;
      return;
    }
    this.brushCursor.visible = true;
    this.brushCursor.position.copy(hitPoint);
    this.brushCursor.scale.setScalar(this.brushRadius);
    if (hitNormal) {
      this._tmpV.copy(hitPoint).add(hitNormal);
      this.brushCursor.lookAt(this._tmpV);
    }
  }

  dispose() {
    this.exit();
    if (this.brushCursor.parent) this.brushCursor.parent.remove(this.brushCursor);
    if (this.brushCursor.geometry) this.brushCursor.geometry.dispose();
    if (this.brushCursor.material) this.brushCursor.material.dispose();
  }
}
