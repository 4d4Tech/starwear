/**
 * 2D Image to 3D Volumetric Mesh & GLB Generation Pipeline
 *
 * Integrates Meta SAM 2.1 segmented cutouts with Monster Mash Poisson
 * membrane inflation, normal map synthesis, and GLTF/GLB packaging.
 */

import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { generateVolumetric3DMesh } from './threeDAIStudioService';
import { segmentWithMetaSam2, resolveSam2Model, DEFAULT_SAM2_MODEL } from './sam2Service';

/**
 * Converts a 2D image into a full 3D volumetric model powered by Meta SAM 2.1
 * 
 * @param {string|File|Blob} imageSource
 * @param {Object} [options]
 * @param {Array} [options.points] - SAM 2.1 prompt points
 * @param {string} [options.model] - SAM 2.1 checkpoint ('sam2.1_hiera_base_plus' | 'sam2.1_hiera_small')
 * @param {number} [options.depthInflation=1.0] - Z-axis inflation scale
 * @param {number} [options.featureRelief=0.6] - Surface crease & normal relief intensity
 * @param {string} [options.polyQuality='standard'] - 'low' | 'standard' | 'high'
 * @param {boolean} [options.symmetry=true] - Symmetric 360 back hull
 * @param {string} [options.modelName='Converted_3D_Object']
 * @param {Function} [options.onProgress] - Step progress callback
 * @returns {Promise<{mesh: THREE.Mesh, glbFile: File, glbBlob: Blob, glbUrl: string, segResult: Object}>}
 */
export async function convert2DImageTo3DWithSam2(imageSource, options = {}) {
  const {
    points = [],
    tolerance = 38,
    model = DEFAULT_SAM2_MODEL,
    depthInflation = 1.0,
    featureRelief = 0.6,
    polyQuality = 'standard',
    symmetry = true,
    modelName = 'Converted_3D_Object',
    onProgress = () => {}
  } = options;

  const modelDef = resolveSam2Model(model);

  // Step 1: Segment foreground with Meta SAM 2.1
  onProgress({ step: 'segmenting', message: `Segmenting foreground with ${modelDef.name}...` });
  const segResult = await segmentWithMetaSam2(imageSource, {
    points,
    tolerance,
    model: modelDef.id
  });

  // Step 2: Volumetric 3D Poisson Inflation & PBR Map Synthesis
  onProgress({ step: 'inflating', message: 'Generating closed 360° volumetric mesh & PBR normal maps...' });
  const volumetricData = generateVolumetric3DMesh({
    extractedCanvas: segResult.cutoutCanvas,
    maskGrid: segResult.maskGrid,
    segW: segResult.segW,
    segH: segResult.segH,
    origW: segResult.origW,
    origH: segResult.origH,
    depthInflation,
    featureRelief,
    polyQuality,
    symmetry
  });

  const mesh = volumetricData.mesh;
  const cleanName = modelName.replace(/[^a-zA-Z0-9._-]/g, '_');
  mesh.name = cleanName;

  // Step 3: Export 3D Mesh to standard .GLB Binary
  onProgress({ step: 'exporting', message: 'Exporting 3D geometry and PBR materials to binary .GLB...' });
  const glbBlob = await exportMeshToGlbBlob(mesh);
  const glbFile = new File([glbBlob], `${cleanName}.glb`, { type: 'model/gltf-binary' });
  const glbUrl = URL.createObjectURL(glbBlob);

  onProgress({ step: 'ready', message: '3D Model generation complete!' });

  return {
    mesh,
    glbBlob,
    glbFile,
    glbUrl,
    segResult,
    model: modelDef.id,
    modelDef,
    stats: {
      triangles: volumetricData.triangleCount,
      vertices: volumetricData.vertexCount
    }
  };
}

/**
 * Exports any Three.js mesh or scene to a binary GLB Blob
 * @param {THREE.Object3D} object3D
 * @returns {Promise<Blob>}
 */
export function exportMeshToGlbBlob(object3D) {
  return new Promise((resolve, reject) => {
    // Clone object to ensure pivot and parent hierarchies are clean
    const exportScene = new THREE.Scene();
    const clonedObj = object3D.clone(true);
    exportScene.add(clonedObj);

    const exporter = new GLTFExporter();
    exporter.parse(
      exportScene,
      (gltf) => {
        if (gltf instanceof ArrayBuffer) {
          resolve(new Blob([gltf], { type: 'model/gltf-binary' }));
        } else {
          const str = JSON.stringify(gltf);
          resolve(new Blob([str], { type: 'model/gltf+json' }));
        }
      },
      (err) => reject(new Error('GLTF Export failed: ' + (err?.message || err))),
      {
        binary: true,
        embedImages: true,
        onlyVisible: false
      }
    );
  });
}

/**
 * Creates a formatted custom model payload ready for ARTest scene insertion
 */
export function createCustomModelPayload({
  glbFile,
  glbUrl,
  name,
  scale = 0.5,
  position = { x: 0, y: 0, z: 0 },
  conversionModel = DEFAULT_SAM2_MODEL
}) {
  const cleanName = (name || 'Converted_3D_Model').replace(/\.(glb|gltf)$/i, '');
  return {
    id: `custom_model_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
    name: cleanName,
    url: glbUrl,
    file: glbFile,
    fileName: `${cleanName}.glb`,
    fileSize: glbFile?.size || 0,
    scale: Number(scale) || 0.5,
    scaleX: Number(scale) || 0.5,
    scaleY: Number(scale) || 0.5,
    scaleZ: Number(scale) || 0.5,
    posX: position.x || 0,
    posY: position.y || 0,
    posZ: position.z || 0,
    rotX: 0,
    rotY: 0,
    rotZ: 0,
    visible: true,
    autoRotate: false,
    rotationSpeed: 25,
    isConvertedFrom2D: true,
    conversionModel: conversionModel || 'sam2.1_hiera_base_plus'
  };
}
