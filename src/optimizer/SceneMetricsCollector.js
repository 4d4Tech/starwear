// src/optimizer/SceneMetricsCollector.js
// Lightweight, zero-allocation-friendly real-time Three.js scene profiler & offender tracker.

export const MATERIAL_TEXTURE_SLOTS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
  'bumpMap',
  'displacementMap',
  'alphaMap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'specularColorMap',
  'specularIntensityMap',
  'transmissionMap',
  'thicknessMap',
  'lightMap'
];

const INTERNAL_NAME_REGEX = /helper|picker|gizmo|__starwear|transformcontrols|bone_visualizer|skeleton_helper|marker_reference|light_bulb|grid_helper|origin_handle|group_bbox/i;

/**
 * Returns true if a Three.js Object3D is an editor helper, gizmo, light indicator, or internal utility node
 * that should NOT be counted in asset budgets or mutated by optimization passes.
 */
export function isHelperOrInternalNode(obj) {
  if (!obj) return true;
  if (
    obj.isTransformControls ||
    obj.isTransformControlsPlane ||
    obj.isTransformControlsGizmo ||
    obj.isBoxHelper ||
    obj.isBox3Helper ||
    obj.isGridHelper ||
    obj.isAxesHelper ||
    obj.isCameraHelper ||
    obj.isDirectionalLightHelper ||
    obj.isPointLightHelper ||
    obj.isSpotLightHelper ||
    obj.isSkeletonHelper ||
    obj.isLight ||
    obj.isCamera
  ) {
    return true;
  }
  const ud = obj.userData;
  if (ud) {
    if (
      ud.isHelper ||
      ud.isGizmo ||
      ud.isLightBulb ||
      ud.isLightHelper ||
      ud.isBoneVisualizer ||
      ud.isOriginHandle ||
      ud.isMarkerReference ||
      ud.isSelectionBox ||
      ud.excludeFromOptimizer
    ) {
      return true;
    }
  }
  if (obj.name && INTERNAL_NAME_REGEX.test(obj.name)) {
    return true;
  }
  return false;
}

/**
 * Checks whether an object or any of its ancestors is hidden or an editor helper.
 */
export function isObjectInHelperBranch(obj, stopAt = null) {
  let curr = obj;
  while (curr && curr !== stopAt) {
    if (isHelperOrInternalNode(curr)) return true;
    curr = curr.parent;
  }
  return false;
}

/**
 * Computes triangle and vertex counts for a single BufferGeometry.
 */
export function getGeometryTriVertCounts(geometry) {
  if (!geometry || !geometry.attributes?.position) {
    return { triangles: 0, vertices: 0, indexed: false };
  }
  const posCount = geometry.attributes.position.count || 0;
  const indexed = Boolean(geometry.index && geometry.index.count > 0);
  const triangles = indexed
    ? Math.floor(geometry.index.count / 3)
    : Math.floor(posCount / 3);
  return { triangles, vertices: posCount, indexed };
}

/**
 * Resolves pixel dimensions of a THREE.Texture safely across Image, Canvas, ImageBitmap, DataTexture, and CompressedTexture.
 */
export function getTextureDimensions(texture) {
  if (!texture) return { width: 0, height: 0 };
  const img = texture.image || texture.source?.data;
  if (!img) return { width: 0, height: 0 };
  const width = Number(img.naturalWidth || img.videoWidth || img.width || 0);
  const height = Number(img.naturalHeight || img.videoHeight || img.height || 0);
  return { width, height };
}

/**
 * Estimates GPU VRAM (bytes) for a single THREE.Texture.
 * Formula per spec: width * height * 4 * 1.33 (RGBA + mipmap overhead), adjusted for compressed KTX2 textures.
 */
export function estimateTextureVramBytes(texture) {
  const { width, height } = getTextureDimensions(texture);
  if (width <= 0 || height <= 0) return 0;
  if (texture.isCompressedTexture) {
    // Basis/KTX2 compressed GPU formats average ~1 byte/pixel including mipmaps
    return Math.round(width * height * 1.33);
  }
  return Math.round(width * height * 4 * 1.33);
}

/**
 * Resolves a friendly label & selection descriptor for any mesh so clicking an offender in the HUD
 * can immediately select and focus it in ar-test.
 */
export function identifyMeshDescriptor(mesh) {
  let curr = mesh;
  while (curr && !curr.isScene) {
    const ud = curr.userData || {};
    if (ud.geometryId) {
      return {
        label: ud.name || mesh.name || 'Shape',
        targetType: 'geometry',
        targetId: ud.geometryId
      };
    }
    if (ud.modelId && ud.isCustomModel) {
      const subName = mesh.name && mesh !== curr ? ` / ${mesh.name}` : '';
      return {
        label: `${ud.name || '3D Model'}${subName}`,
        targetType: 'customModel',
        targetId: ud.modelId
      };
    }
    if (ud.textId) {
      return {
        label: ud.text || ud.name || '3D Text',
        targetType: 'text3d',
        targetId: ud.textId
      };
    }
    if (ud.scatterLayerId) {
      return {
        label: ud.name || mesh.name || 'Scatter Layer',
        targetType: 'scatterLayer',
        targetId: ud.scatterLayerId
      };
    }
    if (curr.el && curr.el.id === 'ar-model') {
      return {
        label: mesh.name || 'Primary Model Mesh',
        targetType: 'mesh',
        targetId: mesh.uuid
      };
    }
    curr = curr.parent;
  }
  return {
    label: mesh.name || 'Scene Mesh',
    targetType: 'mesh',
    targetId: mesh.uuid
  };
}

/**
 * Creates a reusable metrics container to avoid GC spikes during throttled polling.
 */
export function createEmptyMetrics() {
  return {
    triangles: 0,
    vertices: 0,
    meshCount: 0,
    indexedMeshCount: 0,
    nonIndexedMeshCount: 0,
    instancedMeshCount: 0,
    skinnedMeshCount: 0,
    boneCount: 0,
    materialCount: 0,
    textureCount: 0,
    textureVramBytes: 0,
    drawCalls: 0,
    rendererGeometries: 0,
    rendererTextures: 0,
    estimatedGlbBytes: 0,
    heaviestMeshes: [],
    heaviestTextures: [],
    timestamp: 0
  };
}

/**
 * Reusable collector class that profiles a Three.js scene (or subset of objects) with zero per-frame allocations.
 */
export class SceneMetricsCollector {
  constructor() {
    this._metrics = createEmptyMetrics();
    this._seenMaterials = new Set();
    this._seenTextures = new Map();
    this._seenBones = new Set();
    this._seenMeshes = new Set();
    this._meshEntries = [];
    this._textureEntries = [];
  }

  /**
   * Profiles the given Three.js scene or array of scope roots.
   * Returns a shallow snapshot object safe for React state updates.
   */
  collect(sceneObj, renderer = null, options = {}) {
    const { scopeObjects = null, includeHidden = false } = options;

    this._seenMaterials.clear();
    this._seenTextures.clear();
    this._seenBones.clear();
    this._seenMeshes.clear();
    this._meshEntries.length = 0;
    this._textureEntries.length = 0;

    let triangles = 0;
    let vertices = 0;
    let meshCount = 0;
    let indexedMeshCount = 0;
    let nonIndexedMeshCount = 0;
    let instancedMeshCount = 0;
    let skinnedMeshCount = 0;
    let geomBytesEst = 0;
    let activeDrawCallsFallback = 0;

    const roots = Array.isArray(scopeObjects) && scopeObjects.length > 0
      ? scopeObjects.filter(Boolean)
      : (sceneObj ? [sceneObj] : []);

    const visitObject = (node) => {
      if (!node || isHelperOrInternalNode(node)) return;
      if (!includeHidden && node.visible === false) return;

      // Respect THREE.LOD active level so metrics reflect the live displayed detail level
      if (node.isLOD && Array.isArray(node.levels) && node.levels.length > 0) {
        let activeLevelObj = node.levels[0]?.object;
        for (let i = 0; i < node.levels.length; i++) {
          if (node.levels[i]?.object?.visible) {
            activeLevelObj = node.levels[i].object;
            break;
          }
        }
        if (activeLevelObj) visitObject(activeLevelObj);
        return;
      }

      if (node.isMesh && node.geometry && !this._seenMeshes.has(node.uuid)) {
        this._seenMeshes.add(node.uuid);
        const { triangles: baseTris, vertices: baseVerts, indexed } = getGeometryTriVertCounts(node.geometry);
        const instanceMult = node.isInstancedMesh ? Math.max(1, Number(node.count) || 1) : 1;
        const effectiveTris = baseTris * instanceMult;
        const effectiveVerts = baseVerts * instanceMult;

        triangles += effectiveTris;
        vertices += effectiveVerts;
        meshCount += 1;
        activeDrawCallsFallback += 1;
        if (indexed) indexedMeshCount += 1;
        else nonIndexedMeshCount += 1;
        if (node.isInstancedMesh) instancedMeshCount += 1;

        // Estimate uncompressed geometry payload (pos 12B + normal 12B + uv 8B + index ~6B/tri)
        let stride = 12;
        if (node.geometry.attributes?.normal) stride += 12;
        if (node.geometry.attributes?.uv) stride += 8;
        if (node.geometry.attributes?.skinIndex) stride += 16;
        if (node.geometry.attributes?.skinWeight) stride += 16;
        geomBytesEst += baseVerts * stride + baseTris * (indexed ? 6 : 0);

        if (node.isSkinnedMesh) {
          skinnedMeshCount += 1;
          const bones = node.skeleton?.bones;
          if (Array.isArray(bones)) {
            for (let b = 0; b < bones.length; b++) {
              if (bones[b]?.uuid) this._seenBones.add(bones[b].uuid);
            }
          }
        }

        const desc = identifyMeshDescriptor(node);

        // Collect unique materials & textures
        const mats = Array.isArray(node.material) ? node.material : (node.material ? [node.material] : []);
        let meshTexCount = 0;
        let meshWireframe = false;
        const meshSeenTex = new Set();
        for (let m = 0; m < mats.length; m++) {
          const mat = mats[m];
          if (!mat) continue;
          if (mat.wireframe) meshWireframe = true;
          this._seenMaterials.add(mat.uuid);

          for (let s = 0; s < MATERIAL_TEXTURE_SLOTS.length; s++) {
            const slot = MATERIAL_TEXTURE_SLOTS[s];
            const tex = mat[slot];
            if (!tex || !tex.isTexture || tex.isVideoTexture) continue;
            if (!meshSeenTex.has(tex.uuid)) {
              meshSeenTex.add(tex.uuid);
              meshTexCount += 1;
            }
            if (!this._seenTextures.has(tex.uuid)) {
              const { width, height } = getTextureDimensions(tex);
              const vramBytes = estimateTextureVramBytes(tex);
              const texInfo = {
                uuid: tex.uuid,
                sourceKey: tex.userData?.__sourceTextureKey || tex.uuid,
                name: tex.name || `${desc.label} (${slot})`,
                slot,
                slotsUsed: [slot],
                materialCount: 1,
                width,
                height,
                vramBytes,
                isCompressed: Boolean(tex.isCompressedTexture),
                meshName: desc.label,
                meshUuid: node.uuid,
                targetType: desc.targetType,
                targetId: desc.targetId,
                texture: tex
              };
              this._seenTextures.set(tex.uuid, texInfo);
              this._textureEntries.push(texInfo);
            } else {
              const existing = this._seenTextures.get(tex.uuid);
              existing.materialCount += 1;
              if (!existing.slotsUsed.includes(slot)) existing.slotsUsed.push(slot);
            }
          }
        }

        this._meshEntries.push({
          uuid: node.uuid,
          name: desc.label,
          rawName: node.name || '',
          triangles: effectiveTris,
          baseTriangles: baseTris,
          vertices: effectiveVerts,
          materialCount: mats.length,
          textureCount: meshTexCount,
          wireframe: meshWireframe,
          isSkinned: Boolean(node.isSkinnedMesh),
          isInstanced: Boolean(node.isInstancedMesh),
          isLodChild: Boolean(node.parent?.isLOD || node.userData?.__lodTierIndex !== undefined),
          instanceCount: instanceMult,
          targetType: desc.targetType,
          targetId: desc.targetId,
          object: node
        });
      }

      if (Array.isArray(node.children) && node.children.length > 0) {
        for (let i = 0; i < node.children.length; i++) {
          visitObject(node.children[i]);
        }
      }
    };

    for (let i = 0; i < roots.length; i++) {
      visitObject(roots[i]);
    }

    let textureVramBytes = 0;
    let compressedTexDiskEst = 0;
    for (let i = 0; i < this._textureEntries.length; i++) {
      const t = this._textureEntries[i];
      textureVramBytes += t.vramBytes;
      // Compressed PNG/JPEG/WebP in GLB averages ~12-18% of uncompressed RGBA VRAM
      compressedTexDiskEst += Math.round(t.vramBytes * 0.14);
    }

    this._meshEntries.sort((a, b) => b.triangles - a.triangles);
    this._textureEntries.sort((a, b) => b.vramBytes - a.vramBytes);

    const isFullScene = !scopeObjects || scopeObjects.length === 0;
    const renderCalls = isFullScene && renderer?.info?.render
      ? Number(renderer.info.render.calls) || activeDrawCallsFallback
      : activeDrawCallsFallback;

    const m = this._metrics;
    m.triangles = triangles;
    m.vertices = vertices;
    m.meshCount = meshCount;
    m.indexedMeshCount = indexedMeshCount;
    m.nonIndexedMeshCount = nonIndexedMeshCount;
    m.instancedMeshCount = instancedMeshCount;
    m.skinnedMeshCount = skinnedMeshCount;
    m.boneCount = this._seenBones.size;
    m.materialCount = this._seenMaterials.size;
    m.textureCount = this._textureEntries.length;
    m.textureVramBytes = textureVramBytes;
    m.drawCalls = renderCalls;
    m.rendererGeometries = Number(renderer?.info?.memory?.geometries) || meshCount;
    m.rendererTextures = Number(renderer?.info?.memory?.textures) || this._textureEntries.length;
    m.estimatedGlbBytes = geomBytesEst + compressedTexDiskEst;
    m.heaviestMeshes = this._meshEntries.slice(0, 8);
    m.heaviestTextures = this._textureEntries.slice(0, 8);
    m.timestamp = performance.now();

    // Return a shallow copy so React detects updates while reusing internal scratch maps/arrays
    return { ...m };
  }
}

/**
 * Convenience helper to collect all optimizable meshes from a scene or scope list.
 */
export function collectTargetMeshes(sceneObj, scopeObjects = null) {
  const roots = Array.isArray(scopeObjects) && scopeObjects.length > 0
    ? scopeObjects.filter(Boolean)
    : (sceneObj ? [sceneObj] : []);
  const meshes = [];
  const seen = new Set();

  const walk = (node) => {
    if (!node || isHelperOrInternalNode(node) || node.visible === false) return;
    if (node.isLOD && Array.isArray(node.levels) && node.levels.length > 0) {
      // For LOD objects, collect the LOD0 (highest detail) source meshes
      if (node.levels[0]?.object) walk(node.levels[0].object);
      return;
    }
    if (node.isMesh && node.geometry && !node.isInstancedMesh && !seen.has(node.uuid)) {
      seen.add(node.uuid);
      meshes.push(node);
    }
    if (Array.isArray(node.children)) {
      for (let i = 0; i < node.children.length; i++) {
        walk(node.children[i]);
      }
    }
  };

  for (let i = 0; i < roots.length; i++) {
    walk(roots[i]);
  }
  return meshes;
}
