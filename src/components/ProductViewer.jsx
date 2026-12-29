/* eslint-disable react/no-unknown-property, react/prop-types */
import { useEffect, useRef, useState, useMemo } from 'react';
import * as THREE from 'three';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { OrbitControls, Html } from '@react-three/drei';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { computeGeometrySurfaceFrame } from '../utils/geometryHelper';
import WebGLErrorBoundary from './WebGLErrorBoundary';
import { createPortalObject3D, createParticleSystemObject3D } from '../utils/portalThreeHelper';
import { createGeometriesGroup, createCustomModelsGroup } from '../utils/geometryHelper';
import { createCustomLightsGroup } from '../utils/lightingHelper';
import { create3DTextsGroup } from '../utils/text3DHelper';
import {
  generateSurfaceScatterMesh,
  captureScatterHostBaseInverse,
  syncScatterFollowerToHost,
  updateSurfaceScatterShimmer
} from '../utils/surfaceScatter';
import { AnimationManager } from '../utils/AnimationManager';
import { ArmatureManager, bindTargetToArmature, unbindArmature, RigAnimationBridge } from '../rigging';
import {
  InteractionRuntime,
  analyzeInteractionTimelinePolicy,
  applyInteractionGovernanceToAnimationManager,
  getGroupIdFromKey,
  resolveTargetObjectInScene
} from '../interactions';
import { AudioRuntimeEngine, audioContextManager } from '../audio';

// Module-level helper: Parse 3-element vector coordinates from array or whitespace-delimited string
export function parseVector3(pos, fallback = [0, 0, 0]) {
  if (Array.isArray(pos) && pos.length === 3) return pos.map(Number);
  if (typeof pos === 'string') {
    const parts = pos.trim().split(/\s+/).map(Number);
    if (parts.length === 3 && !parts.some(isNaN)) return parts;
  }
  return fallback;
}

// Safe runtime detection of WebGL capability
export function isWebGLAvailable() {
  if (typeof window === 'undefined') return true;
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext('webgl', { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext('experimental-webgl');
    return Boolean(gl);
  } catch {
    return false;
  }
}

// YouTube URL parser & ID extractor
export function isYouTubeUrl(url) {
  if (!url || typeof url !== 'string') return false;
  return /^(https?:\/\/)?(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(url.trim());
}

export function isYouTubeShortUrl(url) {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  return /youtube\.com\/shorts\/([a-zA-Z0-9_-]+)/i.test(trimmed) || /youtu\.be\/shorts\/([a-zA-Z0-9_-]+)/i.test(trimmed);
}

export function extractYouTubeId(url) {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  const shortsMatch = trimmed.match(/\/shorts\/([a-zA-Z0-9_-]{11})/i);
  if (shortsMatch && shortsMatch[1]) return shortsMatch[1];
  const match = trimmed.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/))([\w-]{11})/);
  return match ? match[1] : '';
}

// Helper: Apply video texture, OLED screens, and material overrides to loaded 3D scene
export function applyMeshStyling(rootObject, config = {}, videoUrl = '', videoTexture = null) {
  let totalMeshes = 0;
  const targetMeshKey = config.videoTargetMesh || config.video_target_mesh || 'auto';

  let dedicatedNode = null;
  let discoveredYtId = '';
  let discoveredVidUrl = '';

  rootObject.traverse((node) => {
    if (node.isMesh) {
      totalMeshes++;
      const lowerName = (node.name || '').toLowerCase();
      const isStudioYt = node.name === 'YouTube_3D_Screen' || node.userData?.isCSS3D || node.userData?.archetype === 'CSS3D_YOUTUBE';
      const isStudioVid = node.name.startsWith('Video_') || node.userData?.archetype === 'VIDEO_SCREEN' || node.userData?.hasVideo;

      if (isStudioYt || isStudioVid) {
        dedicatedNode = node;
        if (node.userData?.youtubeId) discoveredYtId = node.userData.youtubeId;
        if (node.userData?.videoUrl) discoveredVidUrl = node.userData.videoUrl;
      } else if (!dedicatedNode && (lowerName.includes('screen') || lowerName.includes('display') || lowerName.includes('video'))) {
        dedicatedNode = node;
      }
    }
  });

  const currentVideoUrl = (videoUrl || config.videoUrl || config.video_url || discoveredVidUrl || '').trim();
  const ytId = extractYouTubeId(currentVideoUrl) || discoveredYtId;

  let targetNode = dedicatedNode;
  if (!targetNode && targetMeshKey !== 'auto') {
    rootObject.traverse((n) => {
      if (
        n.isMesh &&
        (n.name === targetMeshKey ||
          n.uuid === targetMeshKey ||
          n.userData?.geometryId === targetMeshKey ||
          n.userData?.modelId === targetMeshKey ||
          n.userData?.textId === targetMeshKey)
      ) {
        targetNode = n;
      }
    });
  }
  if (!targetNode) {
    rootObject.traverse((n) => {
      if (n.isMesh && !targetNode) targetNode = n;
    });
  }

  const nodesToDelete = [];
  rootObject.traverse((node) => {
    if (node.isMesh) {
      const isTargetForVideo = (
        (dedicatedNode && node === dedicatedNode) ||
        (targetMeshKey === 'all' || targetMeshKey === 'all-scene' || targetMeshKey === 'all_scene') ||
        (targetMeshKey !== 'auto' && (
          node.name === targetMeshKey ||
          node.uuid === targetMeshKey ||
          node.userData?.geometryId === targetMeshKey ||
          node.userData?.modelId === targetMeshKey ||
          node.userData?.textId === targetMeshKey
        )) ||
        (targetMeshKey === 'auto' && !dedicatedNode && (
          node.name.toLowerCase().includes('screen') ||
          node.name.toLowerCase().includes('video') ||
          node.name.toLowerCase().includes('display') ||
          totalMeshes === 1
        ))
      );

      // Apply WebGL Video Texture if active
      if (videoTexture && isTargetForVideo && node.material) {
        const applyToMat = (m) => {
          m.map = videoTexture;
          if (m.color) m.color.set(0xffffff);
          m.roughness = 0.3;
          m.metalness = 0.1;
          m.needsUpdate = true;
        };
        if (Array.isArray(node.material)) {
          node.material.forEach(applyToMat);
        } else {
          applyToMat(node.material);
        }
      }

      // If YouTube screen is overlaid on this mesh, set high-tech dark OLED screen styling underneath
      if (ytId && isTargetForVideo && node.material) {
        const applyScreenMat = (m) => {
          if (m.color) m.color.set(0x05070e);
          m.roughness = 0.15;
          m.metalness = 0.9;
          if (m.emissive) {
            m.emissive.set(0x1e1b4b);
            m.emissiveIntensity = 0.25;
          }
          m.needsUpdate = true;
        };
        if (Array.isArray(node.material)) {
          node.material.forEach(applyScreenMat);
        } else {
          applyScreenMat(node.material);
        }
      }

      // Apply Material PBR configs if defined (skip color override on video mesh)
      if (node.material && !isTargetForVideo) {
        const isMulti = Array.isArray(node.material);
        const mats = isMulti ? node.material : [node.material];
        const needsPhysicalGlobal = (
          (config.matTransmission !== undefined && Number(config.matTransmission) > 0) ||
          (config.matClearcoat !== undefined && Number(config.matClearcoat) > 0) ||
          (config.matSheen !== undefined && Number(config.matSheen) > 0)
        );

        mats.forEach((mat, idx) => {
          let curMat = mat;
          if (needsPhysicalGlobal && !curMat.isMeshPhysicalMaterial) {
            const phys = new THREE.MeshPhysicalMaterial().copy(curMat);
            curMat = phys;
            if (isMulti) node.material[idx] = curMat;
            else node.material = curMat;
          }

          if (config.matMetalness !== undefined && config.matMetalness >= 0) {
            curMat.metalness = config.matMetalness;
          }
          if (config.matRoughness !== undefined && config.matRoughness >= 0) {
            curMat.roughness = config.matRoughness;
          }
          if (config.matEmissive && curMat.emissive) {
            curMat.emissive.set(config.matEmissive);
            if (config.matEmissiveIntensity !== undefined && config.matEmissiveIntensity >= 0) {
              curMat.emissiveIntensity = config.matEmissiveIntensity;
            }
          }
          if (config.matOpacity !== undefined) {
            curMat.opacity = config.matOpacity;
          }
          if (config.matTransmission !== undefined && curMat.transmission !== undefined) {
            curMat.transmission = Number(config.matTransmission);
          }
          if (config.matIor !== undefined && curMat.ior !== undefined) {
            curMat.ior = Number(config.matIor);
          }
          if (config.matThickness !== undefined && curMat.thickness !== undefined) {
            curMat.thickness = Number(config.matThickness);
          }
          if (config.matClearcoat !== undefined && curMat.clearcoat !== undefined) {
            curMat.clearcoat = Number(config.matClearcoat);
          }
          if (config.matClearcoatRoughness !== undefined && curMat.clearcoatRoughness !== undefined) {
            curMat.clearcoatRoughness = Number(config.matClearcoatRoughness);
          }
          if (config.matSheen !== undefined && curMat.sheen !== undefined) {
            curMat.sheen = Number(config.matSheen);
          }
          if (config.matSheenRoughness !== undefined && curMat.sheenRoughness !== undefined) {
            curMat.sheenRoughness = Number(config.matSheenRoughness);
          }
          if (config.matSheenColor && curMat.sheenColor) {
            curMat.sheenColor.set(config.matSheenColor);
          }
          if (config.matNormalScale !== undefined && curMat.normalScale) {
            curMat.normalScale.set(Number(config.matNormalScale), Number(config.matNormalScale));
          }
          if (config.matDisplacementScale !== undefined && curMat.displacementScale !== undefined) {
            curMat.displacementScale = Number(config.matDisplacementScale);
          }
          if (config.matDisplacementBias !== undefined && curMat.displacementBias !== undefined) {
            curMat.displacementBias = Number(config.matDisplacementBias);
          }
          if (config.matEnvMapIntensity !== undefined && config.matEnvMapIntensity >= 0 && curMat.envMapIntensity !== undefined) {
            curMat.envMapIntensity = Number(config.matEnvMapIntensity);
          }
          if (Number(curMat.opacity ?? 1.0) < 1.0 || Number(curMat.transmission ?? 0) > 0) {
            curMat.transparent = true;
          }
          curMat.needsUpdate = true;
        });

        const activeMats = Array.isArray(node.material) ? node.material : [node.material];

        // Global normalMap
        if (config.matNormalMapUrl && typeof config.matNormalMapUrl === 'string' && !config.matNormalMapUrl.startsWith('blob:')) {
          const nLoader = new THREE.TextureLoader();
          nLoader.load(config.matNormalMapUrl, (tex) => {
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.RepeatWrapping;
            tex.flipY = false;
            activeMats.forEach((m) => {
              m.normalMap = tex;
              m.needsUpdate = true;
            });
          });
        }

        // Global displacementMap
        if (config.matDisplacementMapUrl && typeof config.matDisplacementMapUrl === 'string' && !config.matDisplacementMapUrl.startsWith('blob:')) {
          const dLoader = new THREE.TextureLoader();
          dLoader.load(config.matDisplacementMapUrl, (tex) => {
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.RepeatWrapping;
            tex.flipY = false;
            activeMats.forEach((m) => {
              m.displacementMap = tex;
              m.needsUpdate = true;
            });
          });
        }

        // Global emissiveMap
        if (config.matEmissiveMapUrl && typeof config.matEmissiveMapUrl === 'string' && !config.matEmissiveMapUrl.startsWith('blob:')) {
          const eLoader = new THREE.TextureLoader();
          eLoader.load(config.matEmissiveMapUrl, (tex) => {
            if (THREE.SRGBColorSpace !== undefined) tex.colorSpace = THREE.SRGBColorSpace;
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.RepeatWrapping;
            tex.flipY = false;
            activeMats.forEach((m) => {
              m.emissiveMap = tex;
              m.needsUpdate = true;
            });
          });
        }
      }

      // Apply custom meshOverrides if saved from ARTest (skip color override on video mesh)
      const overrides = config?.meshOverrides || config?.ar_config?.meshOverrides || config?.config?.meshOverrides || {};
      const ovr = overrides[node.name] || overrides[node.uuid];
      if (ovr) {
        if (ovr.deleted || ovr.visible === false) {
          node.visible = false;
          if (ovr.deleted && node.parent) {
            nodesToDelete.push(node);
          }
          return;
        }
        if (ovr.position) {
          node.position.set(
            Number(ovr.position.x ?? node.position.x),
            Number(ovr.position.y ?? node.position.y),
            Number(ovr.position.z ?? node.position.z)
          );
        }
        if (ovr.rotation) {
          node.rotation.order = 'YXZ';
          node.rotation.set(
            THREE.MathUtils.degToRad(ovr.rotation.x || 0),
            THREE.MathUtils.degToRad(ovr.rotation.y || 0),
            THREE.MathUtils.degToRad(ovr.rotation.z || 0),
            'YXZ'
          );
        }
        if (ovr.scale) {
          const sx = typeof ovr.scale === 'number' ? ovr.scale : (ovr.scale.x ?? 1);
          const sy = typeof ovr.scale === 'number' ? ovr.scale : (ovr.scale.y ?? sx);
          const sz = typeof ovr.scale === 'number' ? ovr.scale : (ovr.scale.z ?? sx);
          node.scale.set(sx, sy, sz);
        }
        if (ovr.visible !== undefined) {
          node.visible = !!ovr.visible;
        }
          if (ovr.material && node.material && !isTargetForVideo) {
            const isMulti = Array.isArray(node.material);
            const mats = isMulti ? node.material : [node.material];
            const needsPhysical = (
              (ovr.material.transmission !== undefined && Number(ovr.material.transmission) > 0) ||
              (ovr.material.clearcoat !== undefined && Number(ovr.material.clearcoat) > 0) ||
              (ovr.material.sheen !== undefined && Number(ovr.material.sheen) > 0)
            );

            mats.forEach((mat, idx) => {
              let curM = mat;
              if (needsPhysical && !curM.isMeshPhysicalMaterial) {
                const phys = new THREE.MeshPhysicalMaterial().copy(curM);
                curM = phys;
                if (isMulti) node.material[idx] = curM;
                else node.material = curM;
              }
              if (ovr.material.color && curM.color) curM.color.set(ovr.material.color);
              if (ovr.material.metalness !== undefined) curM.metalness = ovr.material.metalness;
              if (ovr.material.roughness !== undefined) curM.roughness = ovr.material.roughness;
              if (ovr.material.emissive && curM.emissive) curM.emissive.set(ovr.material.emissive);
              if (ovr.material.emissiveIntensity !== undefined) curM.emissiveIntensity = ovr.material.emissiveIntensity;
              if (ovr.material.opacity !== undefined) curM.opacity = ovr.material.opacity;
              if (ovr.material.wireframe !== undefined) curM.wireframe = !!ovr.material.wireframe;
              if (ovr.material.transmission !== undefined && curM.transmission !== undefined) curM.transmission = Number(ovr.material.transmission);
              if (ovr.material.ior !== undefined && curM.ior !== undefined) curM.ior = Number(ovr.material.ior);
              if (ovr.material.thickness !== undefined && curM.thickness !== undefined) curM.thickness = Number(ovr.material.thickness);
              if (ovr.material.clearcoat !== undefined && curM.clearcoat !== undefined) curM.clearcoat = Number(ovr.material.clearcoat);
              if (ovr.material.clearcoatRoughness !== undefined && curM.clearcoatRoughness !== undefined) curM.clearcoatRoughness = Number(ovr.material.clearcoatRoughness);
              if (ovr.material.sheen !== undefined && curM.sheen !== undefined) curM.sheen = Number(ovr.material.sheen);
              if (ovr.material.sheenRoughness !== undefined && curM.sheenRoughness !== undefined) curM.sheenRoughness = Number(ovr.material.sheenRoughness);
              if (ovr.material.sheenColor && curM.sheenColor) curM.sheenColor.set(ovr.material.sheenColor);
              if (ovr.material.normalScale !== undefined && curM.normalScale) curM.normalScale.set(Number(ovr.material.normalScale), Number(ovr.material.normalScale));
              if (ovr.material.displacementScale !== undefined && curM.displacementScale !== undefined) curM.displacementScale = Number(ovr.material.displacementScale);
              if (ovr.material.displacementBias !== undefined && curM.displacementBias !== undefined) curM.displacementBias = Number(ovr.material.displacementBias);
              if (ovr.material.envMapIntensity !== undefined && curM.envMapIntensity !== undefined) {
                curM.envMapIntensity = Number(ovr.material.envMapIntensity);
              }
              if (Number(curM.opacity ?? 1.0) < 1.0 || Number(curM.transmission ?? 0) > 0) curM.transparent = true;
              curM.needsUpdate = true;
            });

            const updatedMats = Array.isArray(node.material) ? node.material : [node.material];

            const applyTexTransform = (tex) => {
              if (!tex) return;
              tex.wrapS = THREE.RepeatWrapping;
              tex.wrapT = THREE.RepeatWrapping;
              if (tex.center) tex.center.set(0.5, 0.5);
              const repX = ovr.material.textureRepeatX !== undefined && ovr.material.textureRepeatX !== null ? Number(ovr.material.textureRepeatX) : 1.0;
              const repY = ovr.material.textureRepeatY !== undefined && ovr.material.textureRepeatY !== null ? Number(ovr.material.textureRepeatY) : 1.0;
              const flipX = Boolean(ovr.material.textureFlipX);
              const flipY = Boolean(ovr.material.textureFlipY);
              const offX = ovr.material.textureOffsetX !== undefined && ovr.material.textureOffsetX !== null ? Number(ovr.material.textureOffsetX) : 0.0;
              const offY = ovr.material.textureOffsetY !== undefined && ovr.material.textureOffsetY !== null ? Number(ovr.material.textureOffsetY) : 0.0;
              const rotDeg = ovr.material.textureRotation !== undefined && ovr.material.textureRotation !== null ? Number(ovr.material.textureRotation) : 0.0;

              if (tex.repeat) tex.repeat.set(flipX ? -repX : repX, flipY ? -repY : repY);
              if (tex.offset) tex.offset.set(offX, offY);
              tex.rotation = (rotDeg * Math.PI) / 180;
              tex.matrixAutoUpdate = true;
              if (typeof tex.updateMatrix === 'function') tex.updateMatrix();
              tex.needsUpdate = true;
            };

            // Load normalMap if configured in override
            if (ovr.material.normalMapUrl && typeof ovr.material.normalMapUrl === 'string' && !ovr.material.normalMapUrl.startsWith('blob:')) {
              const nLoader = new THREE.TextureLoader();
              nLoader.load(ovr.material.normalMapUrl, (tex) => {
                tex.wrapS = THREE.RepeatWrapping;
                tex.wrapT = THREE.RepeatWrapping;
                tex.flipY = false;
                applyTexTransform(tex);
                updatedMats.forEach((m) => {
                  m.normalMap = tex;
                  m.needsUpdate = true;
                });
              });
            }

            // Load displacementMap if configured in override
            if (ovr.material.displacementMapUrl && typeof ovr.material.displacementMapUrl === 'string' && !ovr.material.displacementMapUrl.startsWith('blob:')) {
              const dLoader = new THREE.TextureLoader();
              dLoader.load(ovr.material.displacementMapUrl, (tex) => {
                tex.wrapS = THREE.RepeatWrapping;
                tex.wrapT = THREE.RepeatWrapping;
                tex.flipY = false;
                applyTexTransform(tex);
                updatedMats.forEach((m) => {
                  m.displacementMap = tex;
                  m.needsUpdate = true;
                });
              });
            }

            // Load emissiveMap if configured in override
            if (ovr.material.emissiveMapUrl && typeof ovr.material.emissiveMapUrl === 'string' && !ovr.material.emissiveMapUrl.startsWith('blob:')) {
              const eLoader = new THREE.TextureLoader();
              eLoader.load(ovr.material.emissiveMapUrl, (tex) => {
                if (THREE.SRGBColorSpace !== undefined) tex.colorSpace = THREE.SRGBColorSpace;
                tex.wrapS = THREE.RepeatWrapping;
                tex.wrapT = THREE.RepeatWrapping;
                tex.flipY = false;
                applyTexTransform(tex);
                updatedMats.forEach((m) => {
                  m.emissiveMap = tex;
                  m.needsUpdate = true;
                });
              });
            }

            if (ovr.material.textureUrl && typeof ovr.material.textureUrl === 'string' && !ovr.material.textureUrl.startsWith('blob:')) {
              const tLoader = new THREE.TextureLoader();
              tLoader.load(ovr.material.textureUrl, (tex) => {
                if (THREE.SRGBColorSpace !== undefined) {
                  tex.colorSpace = THREE.SRGBColorSpace;
                }
                tex.flipY = false;
                applyTexTransform(tex);
                updatedMats.forEach((m) => {
                  m.map = tex;
                  m.needsUpdate = true;
                });
              });
            } else {
              updatedMats.forEach((m) => {
                ['map', 'emissiveMap', 'roughnessMap', 'metalnessMap', 'normalMap', 'displacementMap'].forEach((slot) => {
                  if (m[slot]) applyTexTransform(m[slot]);
                });
                m.needsUpdate = true;
              });
            }
          }
        }
      }
    });

  nodesToDelete.forEach((node) => {
    if (node.parent) {
      node.parent.remove(node);
    }
  });

  return {
    totalMeshes,
    detectedTargetNode: targetNode,
    ytId,
    resolvedUrl: currentVideoUrl
  };
}

// 3D YouTube Interactive Screen rendered in React Fiber space
function YouTube3DScreen({
  targetNode,
  ytId,
  config = {},
  currentVideoUrl = '',
  iframeRef,
  isMuted
}) {
  const groupRef = useRef(null);
  const tempWorldPos = useMemo(() => new THREE.Vector3(), []);
  const tempWorldQuat = useMemo(() => new THREE.Quaternion(), []);
  const tempWorldScale = useMemo(() => new THREE.Vector3(), []);

  const targetAspect =
    config?.aspectRatio ||
    config?.videoAspectRatio ||
    targetNode?.userData?.aspectRatio ||
    (isYouTubeShortUrl(currentVideoUrl) ? '9:16' : '16:9');

  let iframeW = 640;
  let iframeH = 360;
  if (targetAspect === '9:16') {
    iframeW = 360;
    iframeH = 640;
  } else if (targetAspect === '21:9') {
    iframeW = 840;
    iframeH = 360;
  }

  let baseCssScale = 0.005;
  if (targetNode?.geometry) {
    const slotIdx =
      typeof config.videoTargetMaterialIndex === 'number'
        ? config.videoTargetMaterialIndex
        : typeof targetNode.userData?.videoTargetMaterialIndex === 'number'
          ? targetNode.userData.videoTargetMaterialIndex
          : 0;
    const frame = computeGeometrySurfaceFrame(targetNode, slotIdx);
    baseCssScale = Math.max(frame.size.x, 0.05) / iframeW;
  }

  useFrame(() => {
    if (!targetNode || !groupRef.current) return;
    targetNode.getWorldPosition(tempWorldPos);
    targetNode.getWorldQuaternion(tempWorldQuat);
    targetNode.getWorldScale(tempWorldScale);

    if (targetNode.geometry) {
      const slotIdx =
        typeof config.videoTargetMaterialIndex === 'number'
          ? config.videoTargetMaterialIndex
          : typeof targetNode.userData?.videoTargetMaterialIndex === 'number'
            ? targetNode.userData.videoTargetMaterialIndex
            : 0;
      const frame = computeGeometrySurfaceFrame(targetNode, slotIdx);

      const uScale = Number(config.videoScale ?? targetNode.userData?.videoScale ?? 1.0);
      const uOffsetX = Number(config.videoOffsetX ?? targetNode.userData?.videoOffsetX ?? 0.0);
      const uOffsetY = Number(config.videoOffsetY ?? targetNode.userData?.videoOffsetY ?? 0.0);
      const uOffsetZ = Number(config.videoOffsetZ ?? targetNode.userData?.videoOffsetZ ?? 0.0);
      const uRot = Number(config.videoRotation ?? targetNode.userData?.videoRotation ?? 0.0);

      const localPos = frame.localCenter
        .clone()
        .addScaledVector(frame.localNormal, 0.005 + uOffsetZ);
      localPos.addScaledVector(frame.localRight, uOffsetX);
      localPos.addScaledVector(frame.localUp, uOffsetY);
      localPos.applyMatrix4(targetNode.matrixWorld);
      tempWorldPos.copy(localPos);

      let quat = frame.worldQuat.clone();
      if (uRot !== 0) {
        const rotQ = new THREE.Quaternion().setFromAxisAngle(
          frame.worldNormal,
          (uRot * Math.PI) / 180
        );
        quat = rotQ.multiply(quat);
      }

      groupRef.current.position.copy(tempWorldPos);
      groupRef.current.quaternion.copy(quat);

      const effScale = baseCssScale * uScale;
      groupRef.current.scale.set(
        effScale * Math.abs(tempWorldScale.x || 1),
        effScale * Math.abs(tempWorldScale.y || 1),
        effScale * Math.abs(tempWorldScale.z || 1)
      );
    } else {
      groupRef.current.position.copy(tempWorldPos);
      groupRef.current.quaternion.copy(tempWorldQuat);
      groupRef.current.scale.set(
        baseCssScale * Math.abs(tempWorldScale.x || 1),
        baseCssScale * Math.abs(tempWorldScale.y || 1),
        baseCssScale * Math.abs(tempWorldScale.z || 1)
      );
    }
  });

  const originParam =
    typeof window !== 'undefined'
      ? `&origin=${encodeURIComponent(window.location.origin)}`
      : '';

  return (
    <group ref={groupRef}>
      <Html
        transform
        center
        distanceFactor={400}
        pointerEvents="auto"
        zIndexRange={[15, 0]}
        style={{
          width: `${iframeW}px`,
          height: `${iframeH}px`,
          userSelect: 'none'
        }}
      >
        <div
          style={{
            width: `${iframeW}px`,
            height: `${iframeH}px`,
            background: '#030712',
            borderRadius: '12px',
            overflow: 'hidden',
            boxShadow: '0 0 50px rgba(99, 102, 241, 0.4)',
            border: '2px solid rgba(129, 140, 248, 0.6)',
            pointerEvents: 'auto'
          }}
        >
          <iframe
            ref={iframeRef}
            style={{ width: '100%', height: '100%', border: '0' }}
            src={`https://www.youtube-nocookie.com/embed/${ytId}?enablejsapi=1&autoplay=1&mute=${isMuted ? 1 : 0
              }&controls=1&loop=1&playlist=${ytId}${originParam}`}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            title="3D YouTube Player"
          />
        </div>
      </Html>
    </group>
  );
}

// Stylized Torus Knot placeholder when no 3D asset is available
function StylizedPlaceholder({ isWireframe }) {
  return (
    <group>
      <mesh>
        <torusKnotGeometry args={[0.7, 0.22, 120, 16, 2, 3]} />
        <meshStandardMaterial
          color="#6366f1"
          metalness={0.7}
          roughness={0.2}
          wireframe={isWireframe}
        />
      </mesh>
    </group>
  );
}

// Declarative Fiber Scene Content
function SceneContent({
  modelGroup,
  modelBoundingData,
  isWireframe,
  config,
  autoRotate,
  controlsRef,
  cameraRef,
  defaultCamPosRef,
  activeVideoType,
  targetNode,
  youTubeId,
  resolvedVideoUrl,
  iframeRef,
  isMuted,
  onAnimationManagerReady,
  onAnimationSnapshot,
  onAudioRuntimeReady = null,
  stagePreset = 'studio-dark',
  cameraBookmark = null,
  previewRequest = null
}) {
  const { camera, gl, scene } = useThree();
  const camTransitionRef = useRef(null);

  const stagePresetConfig = useMemo(() => {
    switch (stagePreset) {
      case 'runway-rim':
        return {
          bg: '#070a14',
          ambientMult: 0.65,
          dir1Mult: 0.9,
          dir2Mult: 1.15,
          rimMult: 2.35,
          rimColorOverride: '#38bdf8',
          gridColors: [0x0ea5e9, 0x1e1b4b],
          showShadowDisc: false
        };
      case 'daylight':
        return {
          bg: '#e6ebf2',
          ambientMult: 1.35,
          dir1Mult: 1.25,
          dir2Mult: 1.1,
          rimMult: 0.55,
          rimColorOverride: '#ffffff',
          gridColors: [0x94a3b8, 0xcbd5e1],
          showShadowDisc: false
        };
      case 'ar-shadow':
        return {
          bg: '#dde4ec',
          ambientMult: 1.2,
          dir1Mult: 1.05,
          dir2Mult: 0.9,
          rimMult: 0.45,
          rimColorOverride: '#e2e8f0',
          gridColors: null,
          showShadowDisc: true
        };
      case 'studio-dark':
      default:
        return {
          bg: '#0d1117',
          ambientMult: 1,
          dir1Mult: 1,
          dir2Mult: 1,
          rimMult: 1,
          rimColorOverride: null,
          gridColors: [0x312e81, 0x1e293b],
          showShadowDisc: false
        };
    }
  }, [stagePreset]);

  useEffect(() => {
    cameraRef.current = camera;
  }, [camera, cameraRef]);

  // Cancel any active camera bookmark lerp immediately when the user manually orbits/zooms
  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls || typeof controls.addEventListener !== 'function') return undefined;
    const cancelTransition = () => {
      camTransitionRef.current = null;
    };
    controls.addEventListener('start', cancelTransition);
    return () => {
      controls.removeEventListener('start', cancelTransition);
      camTransitionRef.current = null;
    };
  }, [controlsRef]);

  // Smooth camera bookmark transitions (Front / Detail / Back / Reset)
  useEffect(() => {
    if (!cameraBookmark || !cameraBookmark.angle) return undefined;

    const maxDim = modelBoundingData?.maxDim || 1.5;
    const center = modelBoundingData?.center || new THREE.Vector3(0, 0, 0);
    const cX = center.x || 0;
    const cY = center.y || 0;
    const cZ = center.z || 0;
    const fovRad = (camera.fov || 45) * (Math.PI / 180);
    const dist = Math.max(Math.abs(maxDim / 2 / Math.tan(fovRad / 2)) * 1.5, 1.0);

    let targetPos = defaultCamPosRef.current.clone();
    let targetLook = new THREE.Vector3(cX, cY, cZ);

    if (cameraBookmark.angle === 'front') {
      targetPos = new THREE.Vector3(cX, cY + maxDim * 0.12, cZ + dist);
    } else if (cameraBookmark.angle === 'detail') {
      targetPos = new THREE.Vector3(cX + maxDim * 0.18, cY + maxDim * 0.18, cZ + dist * 0.52);
      targetLook = new THREE.Vector3(cX, cY + maxDim * 0.08, cZ);
    } else if (cameraBookmark.angle === 'back') {
      targetPos = new THREE.Vector3(cX, cY + maxDim * 0.12, cZ - dist);
    } else if (cameraBookmark.angle === 'reset') {
      targetPos = defaultCamPosRef.current.clone();
      targetLook = new THREE.Vector3(cX, cY, cZ);
    }

    camTransitionRef.current = {
      targetPos,
      targetLook
    };

    return () => {
      camTransitionRef.current = null;
    };
  }, [cameraBookmark, modelBoundingData, camera, defaultCamPosRef]);

  // Dynamically frame camera to fit the loaded 3D asset dimensions
  useEffect(() => {
    if (!modelBoundingData) return;
    const { maxDim, center } = modelBoundingData;
    const fovRad = camera.fov * (Math.PI / 180);
    let cameraDistance = Math.abs(maxDim / 2 / Math.tan(fovRad / 2)) * 1.5;
    cameraDistance = Math.max(cameraDistance, 1.0);

    const cX = center ? center.x : 0;
    const cY = center ? center.y : 0;
    const cZ = center ? center.z : 0;

    camera.position.set(cX, cY + maxDim * 0.15, cZ + cameraDistance);
    defaultCamPosRef.current.set(cX, cY + maxDim * 0.15, cZ + cameraDistance);
    camera.lookAt(cX, cY, cZ);

    if (controlsRef.current) {
      controlsRef.current.target.set(cX, cY, cZ);
      controlsRef.current.update();
    }
  }, [modelBoundingData, camera, controlsRef, defaultCamPosRef]);

  const gridY = modelBoundingData?.box
    ? modelBoundingData.box.min.y - 0.05
    : (modelBoundingData
      ? (modelBoundingData.center?.y ?? 0) - modelBoundingData.maxDim / 2 - 0.05
      : -0.5);

  const parsePos = parseVector3;

  const normCfg = useMemo(() => {
    const raw = config || {};
    const subAr = raw.ar_config || {};
    const subCfg = raw.config || {};
    const subExp = raw.arExperience?.config || {};
    return {
      ...subAr,
      ...subCfg,
      ...subExp,
      ...raw,
      additionalGeometries: (Array.isArray(raw.additionalGeometries) && raw.additionalGeometries.length > 0)
        ? raw.additionalGeometries
        : (Array.isArray(subAr.additionalGeometries) && subAr.additionalGeometries.length > 0)
          ? subAr.additionalGeometries
          : (Array.isArray(subCfg.additionalGeometries) && subCfg.additionalGeometries.length > 0)
            ? subCfg.additionalGeometries
            : (raw.additionalGeometries || subAr.additionalGeometries || subCfg.additionalGeometries || []),
      customModels: (Array.isArray(raw.customModels) && raw.customModels.length > 0)
        ? raw.customModels
        : (Array.isArray(subAr.customModels) && subAr.customModels.length > 0)
          ? subAr.customModels
          : (Array.isArray(subCfg.customModels) && subCfg.customModels.length > 0)
            ? subCfg.customModels
            : (raw.customModels || subAr.customModels || subCfg.customModels || []),
      custom3DTexts: (Array.isArray(raw.custom3DTexts) && raw.custom3DTexts.length > 0)
        ? raw.custom3DTexts
        : (Array.isArray(subAr.custom3DTexts) && subAr.custom3DTexts.length > 0)
          ? subAr.custom3DTexts
          : (Array.isArray(subCfg.custom3DTexts) && subCfg.custom3DTexts.length > 0)
            ? subCfg.custom3DTexts
            : (raw.custom3DTexts || subAr.custom3DTexts || subCfg.custom3DTexts || []),
      meshOverrides: raw.meshOverrides || subAr.meshOverrides || subCfg.meshOverrides || {},
      sceneGroups:
        (Array.isArray(raw.sceneGroups) && raw.sceneGroups.length > 0)
          ? raw.sceneGroups
          : (Array.isArray(subAr.sceneGroups) && subAr.sceneGroups.length > 0)
            ? subAr.sceneGroups
            : (Array.isArray(subCfg.sceneGroups) && subCfg.sceneGroups.length > 0)
              ? subCfg.sceneGroups
              : (raw.sceneGroups || subAr.sceneGroups || subCfg.sceneGroups || []),
      animationConfig: raw.animationConfig || subAr.animationConfig || subCfg.animationConfig || subExp.animationConfig || null,
      riggingConfig: raw.riggingConfig || subAr.riggingConfig || subCfg.riggingConfig || subExp.riggingConfig || null,
      interactionsGraph: raw.interactionsGraph || subAr.interactionsGraph || subCfg.interactionsGraph || subExp.interactionsGraph || null,
      audioConfig: raw.audioConfig || subAr.audioConfig || subCfg.audioConfig || subExp.audioConfig || null
    };
  }, [config]);

  const effectiveExposure = normCfg.exposure !== undefined ? Number(normCfg.exposure) : 1.15;
  const effectiveEnvPreset = String(normCfg.envPreset || 'studio-chrome').trim().toLowerCase();
  const effectiveEnvIntensity = normCfg.envIntensity !== undefined ? Number(normCfg.envIntensity) : 1.2;
  const effectiveEnvImage = String(normCfg.envImage || normCfg.envImageUrl || normCfg.hdrUrl || '').trim();
  const effectiveEnvRotation = normCfg.envRotation !== undefined ? Number(normCfg.envRotation) : 0;
  const effectiveEnvShowBackground = Boolean(normCfg.envShowBackground);
  const effectiveEnvBackgroundBlur = normCfg.envBackgroundBlur !== undefined ? Number(normCfg.envBackgroundBlur) : 0;
  const effectiveFogColor = normCfg.fogColor || '#000000';
  const effectiveFogDensity = normCfg.fogDensity !== undefined ? Number(normCfg.fogDensity) : 0;

  useEffect(() => {
    if (!gl) return;
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = Number.isFinite(effectiveExposure) ? effectiveExposure : 1.1;
    if (THREE.SRGBColorSpace !== undefined) {
      gl.outputColorSpace = THREE.SRGBColorSpace;
    }
  }, [gl, effectiveExposure]);

  useEffect(() => {
    if (!gl || !scene) return undefined;
    const isEnabled =
      (effectiveEnvImage !== '' || (effectiveEnvPreset !== '' && effectiveEnvPreset !== 'none')) &&
      Number.isFinite(effectiveEnvIntensity) &&
      effectiveEnvIntensity > 0;

    if (!isEnabled) {
      scene.environment = null;
      return undefined;
    }

    let pmremGenerator = null;
    let envTexture = null;
    let roomEnv = null;
    let loadedCustomTex = null;

    const applyRotationAndBackground = (tex) => {
      scene.environment = tex;
      if (scene.environmentIntensity !== undefined) {
        scene.environmentIntensity = effectiveEnvIntensity;
      }
      const rad = (effectiveEnvRotation * Math.PI) / 180;
      if (scene.environmentRotation !== undefined) {
        scene.environmentRotation = new THREE.Euler(0, rad, 0);
      }
      if (effectiveEnvShowBackground && tex) {
        scene.background = tex;
        if (scene.backgroundRotation !== undefined) {
          scene.backgroundRotation = new THREE.Euler(0, rad, 0);
        }
        if (scene.backgroundBlurriness !== undefined) {
          scene.backgroundBlurriness = effectiveEnvBackgroundBlur;
        }
      }
    };

    try {
      pmremGenerator = new THREE.PMREMGenerator(gl);
      pmremGenerator.compileEquirectangularShader();

      if (effectiveEnvImage !== '') {
        const textureLoader = new THREE.TextureLoader();
        textureLoader.crossOrigin = 'anonymous';
        textureLoader.load(
          effectiveEnvImage,
          (tex) => {
            tex.mapping = THREE.EquirectangularReflectionMapping;
            if (THREE.SRGBColorSpace !== undefined) tex.colorSpace = THREE.SRGBColorSpace;
            envTexture = pmremGenerator.fromEquirectangular(tex).texture;
            applyRotationAndBackground(envTexture);
            tex.dispose();
          },
          undefined,
          (err) => {
            console.warn('[ProductViewer] Failed to load custom envImage, falling back to RoomEnvironment:', err);
            roomEnv = new RoomEnvironment();
            envTexture = pmremGenerator.fromScene(roomEnv, 0.04).texture;
            applyRotationAndBackground(envTexture);
          }
        );
      } else {
        roomEnv = new RoomEnvironment();

        if (effectiveEnvPreset === 'sunset') {
          const sunLight = new THREE.DirectionalLight(0xff8844, 2.5);
          sunLight.position.set(2, 1, 1);
          roomEnv.add(sunLight);
        } else if (effectiveEnvPreset === 'cyber' || effectiveEnvPreset === 'night') {
          const neonCyan = new THREE.PointLight(0x06b6d4, 4.0, 10);
          neonCyan.position.set(3, 2, 2);
          roomEnv.add(neonCyan);
          const neonPink = new THREE.PointLight(0xec4899, 4.0, 10);
          neonPink.position.set(-3, -1, -2);
          roomEnv.add(neonPink);
        } else if (effectiveEnvPreset === 'city') {
          const amberFill = new THREE.DirectionalLight(0xf59e0b, 1.8);
          amberFill.position.set(3, 4, 2);
          roomEnv.add(amberFill);
          const blueSky = new THREE.DirectionalLight(0x38bdf8, 1.2);
          blueSky.position.set(-2, 3, -2);
          roomEnv.add(blueSky);
        } else if (effectiveEnvPreset === 'forest') {
          const canopyLight = new THREE.DirectionalLight(0x10b981, 2.0);
          canopyLight.position.set(1, 4, 1);
          roomEnv.add(canopyLight);
          const earthBounce = new THREE.DirectionalLight(0xb45309, 0.9);
          earthBounce.position.set(0, -3, 0);
          roomEnv.add(earthBounce);
        }

        envTexture = pmremGenerator.fromScene(roomEnv, 0.04).texture;
        applyRotationAndBackground(envTexture);
      }
    } catch (err) {
      console.warn('[ProductViewer] Could not initialize RoomEnvironment:', err);
    }

    return () => {
      if (scene && scene.environment === envTexture) {
        scene.environment = null;
      }
      if (scene && scene.background === envTexture) {
        scene.background = new THREE.Color('#0d1117');
      }
      if (envTexture) envTexture.dispose();
      if (loadedCustomTex) loadedCustomTex.dispose();
      if (pmremGenerator) pmremGenerator.dispose();
      if (roomEnv && typeof roomEnv.dispose === 'function') roomEnv.dispose();
    };
  }, [gl, scene, effectiveEnvPreset, effectiveEnvIntensity, effectiveEnvImage, effectiveEnvRotation, effectiveEnvShowBackground, effectiveEnvBackgroundBlur]);

  const dir1Pos = parsePos(normCfg.dir1Position, [2, 4, 3]);
  const dir2Pos = parsePos(normCfg.dir2Position, [-2, -1, -2]);
  const rimPos = parsePos(normCfg.rimPosition, [0, 3, -3]);

  // Portal & Particle System Configuration
  const portalCfg = normCfg?.portalConfig || normCfg?.portal;
  const isPortalEnabled = !!(
    portalCfg &&
    (portalCfg.enabled === true ||
      portalCfg.enabled === 'true' ||
      portalCfg.enabled === 1 ||
      portalCfg.enabled === '1' ||
      (portalCfg.enabled !== false &&
        portalCfg.enabled !== 'false' &&
        portalCfg.enabled !== 0 &&
        (Boolean(portalCfg.shape) || Boolean(portalCfg.interiorType) || Boolean(portalCfg.preset))))
  );
  const portalHideOutsideModel = isPortalEnabled && !!portalCfg?.hideOutsideModel;

  const particleCfg = normCfg?.particleConfig || normCfg?.particle;
  const isParticleEnabled = !!(
    particleCfg &&
    (particleCfg.enabled === true ||
      particleCfg.enabled === 'true' ||
      particleCfg.enabled === 1 ||
      particleCfg.enabled === '1' ||
      (particleCfg.enabled !== false &&
        particleCfg.enabled !== 'false' &&
        particleCfg.enabled !== 0 &&
        (Boolean(particleCfg.preset) || Number(particleCfg.count) > 0)))
  );

  const portalInstance = useMemo(() => {
    if (!isPortalEnabled) return null;
    return createPortalObject3D(portalCfg, THREE, modelGroup);
  }, [isPortalEnabled, JSON.stringify(portalCfg), modelGroup]);

  useEffect(() => {
    return () => {
      if (portalInstance) portalInstance.dispose();
    };
  }, [portalInstance]);

  const particleInstance = useMemo(() => {
    if (!isParticleEnabled) return null;
    return createParticleSystemObject3D(particleCfg, THREE);
  }, [isParticleEnabled, JSON.stringify(particleCfg)]);

  useEffect(() => {
    return () => {
      if (particleInstance) particleInstance.dispose();
    };
  }, [particleInstance]);

  const additionalGeometries = normCfg?.additionalGeometries || [];
  const geometriesGroup = useMemo(() => {
    if (!Array.isArray(additionalGeometries) || additionalGeometries.length === 0) return null;
    return createGeometriesGroup(additionalGeometries, THREE);
  }, [JSON.stringify(additionalGeometries)]);

  useEffect(() => {
    return () => {
      if (geometriesGroup) {
        geometriesGroup.traverse((child) => {
          if (child.geometry) child.geometry.dispose();
          if (child.material) {
            if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
            else child.material.dispose();
          }
        });
      }
    };
  }, [geometriesGroup]);

  // Custom Multi-Source Lighting
  const customLights = normCfg?.customLights || [];
  const customLightsGroup = useMemo(() => {
    if (!Array.isArray(customLights) || customLights.length === 0) return null;
    return createCustomLightsGroup(customLights, THREE, { showVisualBulb: false });
  }, [JSON.stringify(customLights)]);

  useEffect(() => {
    return () => {
      if (customLightsGroup) {
        customLightsGroup.traverse((child) => {
          if (child.dispose) child.dispose();
          if (child.geometry) child.geometry.dispose();
          if (child.material) {
            if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
            else child.material.dispose();
          }
        });
      }
    };
  }, [customLightsGroup]);

  // Extruded 3D Typography Texts
  const custom3DTexts = normCfg?.custom3DTexts || [];
  const [texts3DGroup, setTexts3DGroup] = useState(null);

  useEffect(() => {
    let active = true;
    if (!Array.isArray(custom3DTexts) || custom3DTexts.length === 0) {
      setTexts3DGroup(null);
      return;
    }
    create3DTextsGroup(custom3DTexts, THREE)
      .then((grp) => {
        if (active) setTexts3DGroup(grp);
      })
      .catch((err) => console.warn('[ProductViewer] 3D text build notice:', err));

    return () => {
      active = false;
      if (texts3DGroup) {
        texts3DGroup.traverse((child) => {
          if (child.geometry) child.geometry.dispose();
          if (child.material) {
            if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
            else child.material.dispose();
          }
        });
      }
    };
  }, [JSON.stringify(custom3DTexts)]);

  // Custom External 3D Models (.glb / .gltf)
  const customModels = normCfg?.customModels || [];
  const [customModelsGroup, setCustomModelsGroup] = useState(null);

  useEffect(() => {
    let active = true;
    let builtGroup = null;
    if (!Array.isArray(customModels) || customModels.length === 0) {
      setCustomModelsGroup(null);
      return;
    }
    const disposeGrp = (g) => {
      if (!g) return;
      g.traverse((child) => {
        if (child.geometry) child.geometry.dispose();
        if (child.material) {
          if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
          else child.material.dispose();
        }
      });
    };
    createCustomModelsGroup(customModels, THREE)
      .then((grp) => {
        if (active) {
          builtGroup = grp;
          setCustomModelsGroup(grp);
        } else {
          disposeGrp(grp);
        }
      })
      .catch((err) => console.warn('[ProductViewer] Custom models build notice:', err));

    return () => {
      active = false;
      disposeGrp(builtGroup);
    };
  }, [JSON.stringify(customModels)]);

  // Map WebGL video texture onto procedural Shapes, Planes & 3D Texts when targeted by videoTargetMesh
  useEffect(() => {
    if (activeVideoType !== 'webgl' || !resolvedVideoUrl) return undefined;
    const rawTarget = (normCfg?.videoTargetMesh || 'auto').trim();
    const targetLower = rawTarget.toLowerCase();
    const candidateNodes = [];

    const checkProceduralNode = (node) => {
      if (!node || !node.isMesh || !node.material) return;
      const gId = node.userData?.geometryId || '';
      const tId = node.userData?.textId || '';
      const uName = node.userData?.name || node.name || '';
      const isMatch =
        targetLower === 'all-scene' ||
        targetLower === 'all_scene' ||
        (targetLower !== 'auto' &&
          targetLower !== 'all' &&
          (gId === rawTarget ||
            tId === rawTarget ||
            uName === rawTarget ||
            gId.toLowerCase() === targetLower ||
            tId.toLowerCase() === targetLower ||
            uName.toLowerCase() === targetLower)) ||
        (targetLower === 'auto' && !modelGroup && (node.userData?.type === 'plane' || /screen|display|video|plane|backdrop/i.test(uName)));
      if (isMatch) candidateNodes.push(node);
    };

    if (geometriesGroup) geometriesGroup.traverse(checkProceduralNode);
    if (texts3DGroup) texts3DGroup.traverse(checkProceduralNode);
    if (candidateNodes.length === 0) return undefined;

    const procVideo = document.createElement('video');
    procVideo.crossOrigin = 'anonymous';
    procVideo.muted = Boolean(isMuted);
    procVideo.defaultMuted = true;
    procVideo.playsInline = true;
    procVideo.autoplay = true;
    procVideo.loop = true;
    procVideo.src = resolvedVideoUrl;
    procVideo.play().catch(() => { });

    const procTex = new THREE.VideoTexture(procVideo);
    if (THREE.SRGBColorSpace !== undefined) procTex.colorSpace = THREE.SRGBColorSpace;
    procTex.minFilter = THREE.LinearFilter;
    procTex.magFilter = THREE.LinearFilter;
    procTex.generateMipmaps = false;
    procTex.flipY = true;
    if (normCfg?.videoFlipX) {
      procTex.wrapS = THREE.RepeatWrapping;
      procTex.repeat.set(-1, 1);
      procTex.offset.set(1, 0);
    }

    candidateNodes.forEach((node) => {
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      const slotLimit = mats.length === 2 ? 1 : mats.length;
      for (let i = 0; i < slotLimit; i++) {
        const m = mats[i];
        if (!m) continue;
        m.map = procTex;
        m.emissiveMap = procTex;
        if (m.color) m.color.set(0xffffff);
        if (m.emissive) m.emissive.set(0xffffff);
        m.emissiveIntensity = 0.45;
        m.needsUpdate = true;
      }
    });

    return () => {
      procVideo.pause();
      procVideo.removeAttribute('src');
      try { procVideo.load(); } catch { /* ignore */ }
      procTex.dispose();
    };
  }, [activeVideoType, resolvedVideoUrl, geometriesGroup, texts3DGroup, modelGroup, normCfg?.videoTargetMesh, normCfg?.videoFlipX, isMuted]);

  // Surface Scattering & Foliage Layers (InstancedMesh)
  const scatterLayers = normCfg?.scatterLayers || [];
  const [scatterGroup, setScatterGroup] = useState(null);

  useEffect(() => {
    let active = true;
    if (!Array.isArray(scatterLayers) || scatterLayers.length === 0) {
      setScatterGroup(null);
      return;
    }

    const group = new THREE.Group();
    group.name = 'product_scatter_layers_group';

    // Helper: Find target host surface across geometriesGroup and modelGroup
    const resolveTarget = (targetKey) => {
      if (!targetKey || targetKey === '#ar-model' || targetKey === 'model' || targetKey === 'root') {
        return modelGroup;
      }
      let found = null;
      const targetClean = String(targetKey).replace(/^[#.]/, '').toLowerCase();

      // 1. Search geometriesGroup (e.g. "Plane" shape)
      if (geometriesGroup) {
        geometriesGroup.traverse((child) => {
          if (!found) {
            const cName = (child.name || '').toLowerCase();
            const gId = (child.userData?.geometryId || '').toLowerCase();
            const uName = (child.userData?.name || '').toLowerCase();
            if (cName === targetClean || gId === targetClean || uName === targetClean || child.name === targetKey) {
              found = child;
            }
          }
        });
      }
      // 2. Search customModelsGroup (External 3D Models)
      if (!found && customModelsGroup) {
        customModelsGroup.traverse((child) => {
          if (!found) {
            const cName = (child.name || '').toLowerCase();
            const mId = (child.userData?.modelId || child.userData?.customModelId || '').toLowerCase();
            const uName = (child.userData?.name || '').toLowerCase();
            if (cName === targetClean || (mId && mId === targetClean) || uName === targetClean || child.name === targetKey) {
              found = child;
            }
          }
        });
      }
      // 3. Search texts3DGroup (3D Text Layers)
      if (!found && texts3DGroup) {
        texts3DGroup.traverse((child) => {
          if (!found) {
            const cName = (child.name || '').toLowerCase();
            const tId = (child.userData?.textId || '').toLowerCase();
            const uName = (child.userData?.name || '').toLowerCase();
            if (cName === targetClean || (tId && tId === targetClean) || uName === targetClean || child.name === targetKey) {
              found = child;
            }
          }
        });
      }
      // 4. Search modelGroup
      if (!found && modelGroup) {
        modelGroup.traverse((child) => {
          if (!found) {
            const cName = (child.name || '').toLowerCase();
            const uUuid = (child.userData?.meshUuid || '').toLowerCase();
            const uName = (child.userData?.name || '').toLowerCase();
            if (cName === targetClean || uUuid === targetClean || uName === targetClean || child.name === targetKey) {
              found = child;
            }
          }
        });
      }
      return found || geometriesGroup || customModelsGroup || texts3DGroup || modelGroup;
    };

    scatterLayers.forEach((layer) => {
      if (!layer || layer.enabled === false || layer.visible === false) return;
      const targetObj = resolveTarget(layer.target);
      if (!targetObj) return;

      try {
        targetObj.updateWorldMatrix(true, true);
        const instancedMesh = generateSurfaceScatterMesh({
          target: targetObj,
          prototype: layer.prototype || 'leaf',
          distribution: layer.distribution || 'random',
          count: layer.count || 200,
          minScale: layer.minScale ?? 0.8,
          maxScale: layer.maxScale ?? 1.2,
          randomRotation: layer.randomRotation ?? 45,
          normalAlign: layer.normalAlign !== false,
          normalOffset: layer.normalOffset ?? 0.005,
          color: layer.color || '#4ade80',
          secondaryColor: layer.secondaryColor || '',
          secondaryColorMix: layer.secondaryColorMix ?? 0,
          colorVariation: layer.colorVariation ?? 0.2,
          roughness: layer.roughness ?? 0.7,
          metalness: layer.metalness ?? 0.1,
          emissive: layer.emissive || '#000000',
          emissiveIntensity: layer.emissiveIntensity ?? 0,
          shimmerEnabled: Boolean(layer.shimmerEnabled),
          shimmerIntensity: layer.shimmerIntensity ?? 1.0,
          shimmerSpeed: layer.shimmerSpeed ?? 1.2,
          flatShading: layer.flatShading !== undefined ? layer.flatShading : null,
          seed: layer.seed || 1,
          THREE_LIB: THREE
        });

        if (instancedMesh) {
          const posX = Number(layer.posX || 0);
          const posY = Number(layer.posY || 0);
          const posZ = Number(layer.posZ || 0);
          const rotX = Number(layer.rotX || 0);
          const rotY = Number(layer.rotY || 0);
          const rotZ = Number(layer.rotZ || 0);
          const scaleX = Number(layer.scaleX ?? layer.scale ?? 1);
          const scaleY = Number(layer.scaleY ?? layer.scale ?? 1);
          const scaleZ = Number(layer.scaleZ ?? layer.scale ?? 1);

          // 2-level container so Host Target Surface animations compose cleanly with the scatter layer's own transform/clips
          const layerContainer = new THREE.Group();
          layerContainer.name = `scatter_layer_container_${layer.id || 'default'}`;
          layerContainer.position.set(posX, posY, posZ);
          layerContainer.rotation.set(
            (rotX * Math.PI) / 180,
            (rotY * Math.PI) / 180,
            (rotZ * Math.PI) / 180
          );
          layerContainer.scale.set(scaleX, scaleY, scaleZ);

          const hostFollower = new THREE.Group();
          hostFollower.name = `scatter_host_follower_${layer.id || 'default'}`;
          hostFollower.add(instancedMesh);
          layerContainer.add(hostFollower);
          group.add(layerContainer);

          const invHostBase = captureScatterHostBaseInverse(targetObj, layerContainer, THREE);

          layerContainer.userData = {
            ...(layerContainer.userData || {}),
            scatterLayerId: layer.id || 'default',
            prototype: layer.prototype || 'leaf',
            __scatterHostObj: targetObj,
            __scatterHostFollower: hostFollower,
            __scatterInvHostBase: invHostBase,
            __scatterInstancedMesh: instancedMesh
          };
          instancedMesh.userData = {
            ...(instancedMesh.userData || {}),
            scatterLayerId: layer.id || 'default',
            prototype: layer.prototype || 'leaf'
          };
        }
      } catch (err) {
        console.warn('[ProductViewer] Scatter layer build error:', layer.id, err);
      }
    });

    if (active) {
      setScatterGroup(group);
    }

    return () => {
      active = false;
      group.traverse((child) => {
        if (child.geometry) child.geometry.dispose();
        if (child.material) {
          if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
          else child.material.dispose();
        }
      });
    };
  }, [JSON.stringify(scatterLayers), modelGroup, geometriesGroup, customModelsGroup, texts3DGroup]);

  // Ensure model, geometries, and 3D text materials recompile shader programs to receive custom lights illumination
  useEffect(() => {
    const updateMaterials = (group) => {
      if (!group) return;
      group.traverse((child) => {
        if (child.isMesh && child.material) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          mats.forEach((m) => {
            m.needsUpdate = true;
          });
        }
      });
    };
    updateMaterials(modelGroup);
    updateMaterials(geometriesGroup);
    updateMaterials(customModelsGroup);
    updateMaterials(texts3DGroup);
    updateMaterials(scatterGroup);
  }, [modelGroup, geometriesGroup, customModelsGroup, texts3DGroup, scatterGroup, customLightsGroup]);

  // Unified Three.js AnimationManager for saved batch animations & embedded GLB clips
  const animManagerRef = useRef(null);
  const lastImportedAnimConfigRef = useRef('');

  useEffect(() => {
    const mgr = new AnimationManager({ THREE_LIB: THREE, isPlaying: false });
    animManagerRef.current = mgr;
    onAnimationManagerReady?.(mgr);
    onAnimationSnapshot?.(mgr.getSnapshot());
    const unsub = mgr.subscribe((snap) => {
      onAnimationSnapshot?.(snap);
    });
    return () => {
      unsub();
      mgr.dispose();
      animManagerRef.current = null;
      lastImportedAnimConfigRef.current = '';
      onAnimationManagerReady?.(null);
      onAnimationSnapshot?.(null);
    };
  }, [onAnimationManagerReady, onAnimationSnapshot]);

  const animConfigStr = useMemo(() => {
    try {
      return normCfg?.animationConfig ? JSON.stringify(normCfg.animationConfig) : '';
    } catch {
      return '';
    }
  }, [normCfg?.animationConfig]);

  const rigConfigStr = useMemo(() => {
    try {
      return normCfg?.riggingConfig ? JSON.stringify(normCfg.riggingConfig) : '';
    } catch {
      return '';
    }
  }, [normCfg?.riggingConfig]);

  const interactionsGraphStr = useMemo(() => {
    try {
      return normCfg?.interactionsGraph ? JSON.stringify(normCfg.interactionsGraph) : '';
    } catch {
      return '';
    }
  }, [normCfg?.interactionsGraph]);

  const interactionRuntimeRef = useRef(null);
  const interactionPolicyRef = useRef(null);

  // Register all mounted ProductViewer objects into AnimationManager & hydrate saved batch animationConfig
  useEffect(() => {
    const mgr = animManagerRef.current;
    if (!mgr) return;

    // 1. Import saved animationConfig when it changes (populates pendingConfigs for async objects too)
    if (animConfigStr && animConfigStr !== lastImportedAnimConfigRef.current) {
      lastImportedAnimConfigRef.current = animConfigStr;
      try {
        const parsed = JSON.parse(animConfigStr);
        if (parsed && typeof parsed === 'object') {
          mgr.importStateJSON(parsed);
          if (typeof mgr.ensureForwardPlayback === 'function') {
            mgr.ensureForwardPlayback();
          }
        }
      } catch (err) {
        console.warn('[ProductViewer] Animation config parse notice:', err);
      }
    }

    const validKeys = new Set();

    // 2. Primary 3D Model + individual Sub-Meshes
    if (modelGroup) {
      validKeys.add('model');
      const embedded = Array.isArray(modelGroup.userData?.animations)
        ? modelGroup.userData.animations
        : (Array.isArray(modelGroup.animations) ? modelGroup.animations : []);
      const innerModel = modelGroup.userData?.innerModel || modelGroup;
      const animRoot = embedded.length > 0 ? innerModel : modelGroup;
      mgr.registerObject('model', animRoot, {
        name: 'Primary 3D Model',
        type: 'model',
        embeddedClips: embedded,
        THREE_LIB: THREE
      });

      if (innerModel && typeof innerModel.traverse === 'function') {
        let meshIndex = 0;
        const usedNames = new Map();
        innerModel.traverse((node) => {
          if (!node.isMesh || node.userData?.isHelper || node.userData?.isGizmo) return;
          meshIndex++;
          if (meshIndex > 60) return;
          const baseName = (node.name && node.name.trim()) ? node.name.trim() : `Part_${meshIndex}`;
          const seenCount = usedNames.get(baseName) || 0;
          usedNames.set(baseName, seenCount + 1);
          const stableKey = seenCount === 0 ? baseName : `${baseName}__${seenCount + 1}`;
          const key = `mesh:${stableKey}`;
          validKeys.add(key);
          mgr.registerObject(key, node, {
            name: baseName,
            type: 'mesh',
            meshUuid: node.uuid,
            THREE_LIB: THREE
          });
        });
      }
    }

    // 3. Studio Shapes & Procedural Geometries
    if (geometriesGroup && Array.isArray(geometriesGroup.children)) {
      geometriesGroup.children.forEach((mesh) => {
        const id = mesh.userData?.geometryId;
        if (!id) return;
        const key = `geometry:${id}`;
        validKeys.add(key);
        mgr.registerObject(key, mesh, {
          name: mesh.userData?.name || mesh.userData?.type || mesh.name || 'Shape',
          type: 'geometry',
          THREE_LIB: THREE
        });
      });
    }

    // 4. External Custom 3D Models (with embedded GLB animations)
    if (customModelsGroup && Array.isArray(customModelsGroup.children)) {
      customModelsGroup.children.forEach((wrapper) => {
        const id = wrapper.userData?.modelId;
        if (!id) return;
        const key = `customModel:${id}`;
        validKeys.add(key);
        const embedded = Array.isArray(wrapper.userData?.animations)
          ? wrapper.userData.animations
          : (Array.isArray(wrapper.animations) ? wrapper.animations : []);
        mgr.registerObject(key, wrapper, {
          name: wrapper.userData?.name || wrapper.name || 'External Model',
          type: 'customModel',
          embeddedClips: embedded,
          THREE_LIB: THREE
        });
      });
    }

    // 5. Extruded 3D Typography Texts
    if (texts3DGroup && Array.isArray(texts3DGroup.children)) {
      texts3DGroup.children.forEach((mesh) => {
        const id = mesh.userData?.textId;
        if (!id) return;
        const key = `text3d:${id}`;
        validKeys.add(key);
        mgr.registerObject(key, mesh, {
          name: mesh.userData?.name || mesh.userData?.text || mesh.name || '3D Text',
          type: 'text3d',
          THREE_LIB: THREE
        });
      });
    }

    // 6. Custom Lights
    if (customLightsGroup && Array.isArray(customLightsGroup.children)) {
      customLightsGroup.children.forEach((node) => {
        if (!node.isLight) return;
        const id = node.userData?.lightId;
        if (!id) return;
        const key = `light:${id}`;
        validKeys.add(key);
        mgr.registerObject(key, node, {
          name: node.userData?.name || node.name || 'Custom Light',
          type: 'light',
          THREE_LIB: THREE
        });
      });
    }

    // 7. Surface Scatter Layers
    if (scatterGroup && Array.isArray(scatterGroup.children)) {
      scatterGroup.children.forEach((mesh) => {
        const id = mesh.userData?.scatterLayerId;
        if (!id) return;
        const key = `scatterLayer:${id}`;
        validKeys.add(key);
        mgr.registerObject(key, mesh, {
          name: `Scatter: ${mesh.userData?.prototype || 'Layer'}`,
          type: 'scatterLayer',
          THREE_LIB: THREE
        });
      });
    }

    // 8. AR Portal & Particle System
    if (portalInstance?.group) {
      validKeys.add('portal');
      mgr.registerObject('portal', portalInstance.group, {
        name: 'AR Portal',
        type: 'portal',
        THREE_LIB: THREE
      });
    }
    if (particleInstance?.group) {
      validKeys.add('particles');
      mgr.registerObject('particles', particleInstance.group, {
        name: 'Particle System',
        type: 'particles',
        THREE_LIB: THREE
      });
    }

    // 9. Scene Groups (propagates group transforms, visibility, and material animations to all members)
    const groupsList = Array.isArray(normCfg?.sceneGroups) ? normCfg.sceneGroups : [];
    groupsList.forEach((grp) => {
      if (!grp || !grp.id) return;
      const rawMembers = Array.isArray(grp.itemIds)
        ? grp.itemIds
        : (Array.isArray(grp.members) ? grp.members : []);
      const memberKeys = [];
      rawMembers.forEach((item) => {
        if (!item) return;
        if (item.type === 'model') memberKeys.push('model');
        else if (item.type === 'geometry' && item.id) memberKeys.push(`geometry:${item.id}`);
        else if (item.type === 'customModel' && item.id) memberKeys.push(`customModel:${item.id}`);
        else if (item.type === 'text3d' && item.id) memberKeys.push(`text3d:${item.id}`);
        else if (item.type === 'light' && item.id) memberKeys.push(`light:${item.id}`);
        else if (item.type === 'scatterLayer' && item.id) memberKeys.push(`scatterLayer:${item.id}`);
        else if (item.type === 'mesh' && item.id) {
          mgr.targets.forEach((entry, k) => {
            if (entry.type === 'mesh' && (entry.meshUuid === item.id || entry.name === item.id)) {
              memberKeys.push(k);
            }
          });
        }
      });
      const key = `group:${grp.id}`;
      validKeys.add(key);
      mgr.registerGroup(grp, memberKeys, { THREE_LIB: THREE, scopeObject: scene || null });
    });

    mgr.pruneTargets(validKeys);

    // Helper to resolve Scene Group members & individual objects identically to ar-test
    const resolvePreviewObject = (targetKey) =>
      resolveTargetObjectInScene(targetKey, { animMgr: mgr, sceneRoot: scene });

    const resolvePreviewGroupMembers = (groupKey) => {
      const gid = getGroupIdFromKey(groupKey);
      if (!gid) return [];
      const grp = groupsList.find((g) => g.id === gid);
      if (!grp) return [];
      const rawMembers = Array.isArray(grp.itemIds)
        ? grp.itemIds
        : (Array.isArray(grp.members) ? grp.members : []);
      const out = [];
      for (let i = 0; i < rawMembers.length; i++) {
        const it = rawMembers[i];
        if (!it?.type) continue;
        const mKey = it.type === 'model' ? 'model' : `${it.type}:${it.id}`;
        const mObj = resolvePreviewObject(mKey);
        if (mObj) out.push({ key: mKey, object: mObj });
      }
      return out;
    };

    const previewPolicy = analyzeInteractionTimelinePolicy(normCfg?.interactionsGraph);
    interactionPolicyRef.current = previewPolicy;
    const autoPlayAllowed = normCfg?.animationConfig?.autoPlayOnMarker !== false;

    // Hydrate saved Armature & Rigging configurations (bound SkinnedMeshes + bone AnimationManager targets)
    const rigCfg = normCfg?.riggingConfig;
    let previewArmMgr = null;
    let previewRigBridge = null;
    let cancelledRig = false;
    if (rigCfg && Array.isArray(rigCfg.armatures) && rigCfg.armatures.length > 0 && scene) {
      previewArmMgr = new ArmatureManager({ THREE_LIB: THREE, sceneRoot: scene });
      previewRigBridge = new RigAnimationBridge(previewArmMgr, mgr);
      const imported = previewArmMgr.importStateJSON(rigCfg);

      const resolvePreviewTarget = (type, id) => {
        if (type === 'model') return modelGroup;
        if (type === 'geometry' && geometriesGroup) {
          let found = null;
          geometriesGroup.traverse((n) => {
            if (!found && n.userData?.geometryId === id) found = n;
          });
          return found;
        }
        if (type === 'customModel' && customModelsGroup) {
          return customModelsGroup.children?.find((c) => c.userData?.modelId === id) || null;
        }
        if (type === 'text3d' && texts3DGroup) {
          let found = null;
          texts3DGroup.traverse((n) => {
            if (!found && n.userData?.textId === id) found = n;
          });
          return found;
        }
        return null;
      };

      (async () => {
        for (const arm of imported) {
          if (cancelledRig) return;
          if (arm.isBound && arm.targetType) {
            const tObj = resolvePreviewTarget(arm.targetType, arm.targetId);
            if (!tObj) continue; // Wait for next effect run once async target model/text mounts
            await bindTargetToArmature(previewArmMgr, arm.id, tObj, {
              enterPoseMode: false,
              forceRecompute: false,
              shouldCancel: () => cancelledRig
            });
            if (cancelledRig) return;
          }
          if (!cancelledRig) {
            const tk = previewRigBridge.syncArmatureTarget(arm.id);
            if (tk) validKeys.add(tk);
          }
        }
        if (!cancelledRig) {
          if (typeof mgr.ensureForwardPlayback === 'function') {
            mgr.ensureForwardPlayback();
          }
          if (typeof mgr._evaluateAllAtTime === 'function') {
            mgr._evaluateAllAtTime(mgr.currentTime, { syncActions: true });
          }
          // Apply trigger governance so trigger-controlled rig/timeline clips wait for triggers
          applyInteractionGovernanceToAnimationManager(mgr, normCfg?.interactionsGraph, {
            resolveGroupMembers: resolvePreviewGroupMembers,
            autoPlayAllowed,
            userPaused: Boolean(mgr.__userPausedPreview)
          });
        }
      })();
    }

    // Apply trigger & timeline governance (only ungated timeline clips auto-play; trigger-governed clips wait!)
    if (interactionRuntimeRef.current) {
      interactionRuntimeRef.current.stop();
      interactionRuntimeRef.current = null;
    }

    if (previewPolicy.hasInteractions) {
      const runtime = new InteractionRuntime({
        THREE_LIB: THREE,
        resolveObject: resolvePreviewObject,
        resolveGroupMembers: resolvePreviewGroupMembers,
        getMaterialByUUID: (matUuid) => {
          if (!matUuid || !scene) return null;
          let found = null;
          scene.traverse((node) => {
            if (found || !node.isMesh || !node.material) return;
            const list = Array.isArray(node.material) ? node.material : [node.material];
            for (let i = 0; i < list.length; i++) {
              if (list[i]?.uuid === matUuid) {
                found = list[i];
                break;
              }
            }
          });
          return found;
        },
        getCamera: () => camera,
        getControls: () => controlsRef?.current || null,
        getCanvas: () => gl?.domElement || null,
        getAnimationManager: () => animManagerRef.current,
        getArmatureManager: () => previewArmMgr,
        getRigBridge: () => previewRigBridge,
        getAudioEngine: () => audioRuntimeRef.current
      });
      interactionRuntimeRef.current = runtime;
      runtime.start(normCfg?.interactionsGraph, {
        viewerMode: true,
        autoPlayUngated: autoPlayAllowed,
        userPaused: Boolean(mgr.__userPausedPreview)
      });
    } else {
      applyInteractionGovernanceToAnimationManager(mgr, normCfg?.interactionsGraph, {
        resolveGroupMembers: resolvePreviewGroupMembers,
        autoPlayAllowed,
        userPaused: Boolean(mgr.__userPausedPreview)
      });
    }

    // Sync attached scatter layers to their Host Target Surface on every animation evaluation (play/scrub/reset)
    const syncPreviewScatterHosts = () => {
      if (!scatterGroup || !Array.isArray(scatterGroup.children)) return;
      for (let i = 0; i < scatterGroup.children.length; i++) {
        const container = scatterGroup.children[i];
        const ud = container?.userData;
        if (ud?.__scatterHostFollower && ud.__scatterHostObj && ud.__scatterInvHostBase) {
          syncScatterFollowerToHost(
            ud.__scatterHostFollower,
            container,
            ud.__scatterHostObj,
            ud.__scatterInvHostBase,
            THREE
          );
        }
      }
    };
    const unsubPostEval = mgr.onPostEvaluate(syncPreviewScatterHosts);
    syncPreviewScatterHosts();

    return () => {
      cancelledRig = true;
      if (interactionRuntimeRef.current) {
        interactionRuntimeRef.current.stop();
        interactionRuntimeRef.current = null;
      }
      if (unsubPostEval) unsubPostEval();
      if (previewArmMgr) {
        previewArmMgr.getAllArmatures().forEach((a) => {
          unbindArmature(previewArmMgr, a.id, { silent: true });
          mgr.unregisterObject(`armature:${a.id}`, { silent: true, preserveToPending: true });
        });
        previewArmMgr.dispose();
      }
    };
  }, [
    animConfigStr,
    rigConfigStr,
    interactionsGraphStr,
    normCfg?.sceneGroups,
    scene,
    camera,
    gl,
    controlsRef,
    modelGroup,
    geometriesGroup,
    customModelsGroup,
    texts3DGroup,
    customLightsGroup,
    scatterGroup,
    portalInstance,
    particleInstance
  ]);

  const audioRuntimeRef = useRef(null);
  const audioConfigStr = useMemo(() => {
    try {
      return JSON.stringify(normCfg?.audioConfig || null);
    } catch {
      return '';
    }
  }, [normCfg?.audioConfig]);

  const hasInteractionAudioActions = useMemo(() => {
    const rules = normCfg?.interactionsGraph?.rules;
    if (!Array.isArray(rules)) return false;
    const audioTypes = new Set([
      'PlayAudioCue',
      'StopAudioCue',
      'CrossfadeAudioTrack',
      'SetAudioEnergy',
      'MuteAudioBus'
    ]);
    return rules.some(
      (r) => r && r.enabled !== false && Array.isArray(r.actions) && r.actions.some((a) => a && audioTypes.has(a.type))
    );
  }, [interactionsGraphStr]);

  // Hydrate Studio 44 AudioRuntimeEngine (supports both configured tracks/stems AND interaction PlayAudioCue actions)
  useEffect(() => {
    if (audioRuntimeRef.current) {
      audioRuntimeRef.current.dispose();
      audioRuntimeRef.current = null;
    }

    const cfg = normCfg?.audioConfig || null;
    const hasTracksOrStem = Boolean(
      cfg &&
      ((Array.isArray(cfg.tracks) && cfg.tracks.length > 0) || cfg.bouncedStems?.masterMixUrl)
    );
    const hasConfiguredAudio = Boolean(cfg && cfg.enabled && hasTracksOrStem);

    if (!hasConfiguredAudio && !hasInteractionAudioActions) {
      if (typeof onAudioRuntimeReady === 'function') onAudioRuntimeReady(null);
      return undefined;
    }

    const runtime = new AudioRuntimeEngine(hasConfiguredAudio ? cfg : { ...(cfg || {}), enabled: false }, {
      THREE_LIB: THREE,
      startMuted: false,
      syncGlobalMute: false,
      getCamera: () => camera,
      resolveTarget: (targetKey) =>
        resolveTargetObjectInScene(targetKey, { animMgr: animManagerRef.current, sceneRoot: scene })
    });

    audioRuntimeRef.current = runtime;

    // Attempt immediate playback if AudioContext is already unlocked; otherwise AudioRuntimeEngine defers cleanly until first gesture
    let cancelled = false;
    if (hasConfiguredAudio && runtime.hasPlayableAudio()) {
      if (audioContextManager.isMuted()) {
        audioContextManager.setGlobalMute(false);
      }
      runtime.play({ fadeInMs: 250, triggerTargetFoundOneShots: true }).then((started) => {
        if (!cancelled && typeof onAudioRuntimeReady === 'function') {
          onAudioRuntimeReady(runtime, { started, hasBackgroundAudio: true });
        }
      });
    }

    if (typeof onAudioRuntimeReady === 'function') {
      onAudioRuntimeReady(runtime, {
        started: runtime.isPlaying(),
        hasBackgroundAudio: hasConfiguredAudio && runtime.hasPlayableAudio()
      });
    }

    return () => {
      cancelled = true;
      runtime.dispose();
      if (audioRuntimeRef.current === runtime) {
        audioRuntimeRef.current = null;
      }
      if (typeof onAudioRuntimeReady === 'function') {
        onAudioRuntimeReady(null);
      }
    };
  }, [audioConfigStr, hasInteractionAudioActions, camera, scene]);

  // Read-only Interaction State & Clip Peek handler (never mutates saved batch config)
  useEffect(() => {
    if (!previewRequest || !previewRequest.type) return;
    const mgr = animManagerRef.current;
    const runtime = interactionRuntimeRef.current;

    try {
      if (previewRequest.type === 'reset') {
        if (runtime?.isPlaying && runtime.activeObjectStates) {
          runtime.activeObjectStates.forEach((_, targetKey) => {
            runtime._executeSingleAction(
              { type: 'TransitionState', targetUUID: targetKey, stateId: '__default__', duration: 0.35 },
              targetKey
            );
          });
        }
        if (mgr && typeof mgr.reset === 'function') {
          mgr.reset();
        }
        return;
      }

      if (previewRequest.type === 'state' && runtime?.isPlaying) {
        const targetUUID = previewRequest.targetKey || 'SCENE';
        runtime._executeSingleAction(
          {
            type: 'TransitionState',
            targetUUID,
            stateId: previewRequest.id,
            duration: 0.45
          },
          targetUUID
        );
        return;
      }

      if (previewRequest.type === 'clip') {
        if (runtime?.isPlaying && runtime.animationBridge) {
          runtime.animationBridge.play({
            targetKey: previewRequest.targetKey || 'scene',
            clipName: previewRequest.clipName || '',
            mode: 'play',
            loop: 'once',
            speed: 1
          });
        } else if (mgr) {
          if (previewRequest.targetKey && mgr.targets?.has(previewRequest.targetKey)) {
            const entry = mgr.targets.get(previewRequest.targetKey);
            if (entry && Array.isArray(entry.clips) && previewRequest.clipName) {
              entry.clips.forEach((c) => {
                c.enabled = c.name === previewRequest.clipName;
              });
            }
          }
          mgr.__userPausedPreview = false;
          if (typeof mgr.reset === 'function') mgr.reset();
          if (typeof mgr.play === 'function') mgr.play();
        }
      }
    } catch (peekErr) {
      console.warn('[ProductViewer] Read-only preview notice:', peekErr);
    }
  }, [previewRequest]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1);
    if (camTransitionRef.current && controlsRef.current) {
      const { targetPos, targetLook } = camTransitionRef.current;
      const alpha = Math.min(1, dt * 6.5);
      camera.position.lerp(targetPos, alpha);
      controlsRef.current.target.lerp(targetLook, alpha);
      controlsRef.current.update();
      if (
        camera.position.distanceTo(targetPos) < 0.005 &&
        controlsRef.current.target.distanceTo(targetLook) < 0.005
      ) {
        camera.position.copy(targetPos);
        controlsRef.current.target.copy(targetLook);
        controlsRef.current.update();
        camTransitionRef.current = null;
      }
    }
    const animMgr = animManagerRef.current;
    if (animMgr) {
      animMgr.update(dt);
    }
    if (interactionRuntimeRef.current?.isPlaying) {
      interactionRuntimeRef.current.update(dt);
    }
    if (audioRuntimeRef.current) {
      audioRuntimeRef.current.update(dt);
    }
    const isTargetGoverned = (key) => {
      if (interactionPolicyRef.current?.interactiveTargetKeys?.has(key)) return true;
      const entry = animMgr?.targets?.get(key);
      return Boolean(
        entry &&
        (entry.__interactionControlled || entry.clips.some((c) => c.enabled || c._runtimeClip?.tracks?.length > 0))
      );
    };

    if (portalInstance) {
      portalInstance.update(state.clock.elapsedTime * 1000, delta * 1000, state.camera);
    }
    if (particleInstance) {
      particleInstance.update(state.clock.elapsedTime * 1000, delta * 1000, state.camera);
    }
    if (geometriesGroup) {
      for (let i = 0; i < geometriesGroup.children.length; i++) {
        const mesh = geometriesGroup.children[i];
        const gKey = mesh?.userData?.geometryId ? `geometry:${mesh.userData.geometryId}` : null;
        if (gKey && isTargetGoverned(gKey)) continue;
        if (mesh && mesh.userData && Number(mesh.userData.rotationSpeed)) {
          mesh.rotation.y += Number(mesh.userData.rotationSpeed) * delta;
        }
      }
    }
    if (customModelsGroup) {
      for (let i = 0; i < customModelsGroup.children.length; i++) {
        const wrapper = customModelsGroup.children[i];
        const mKey = wrapper?.userData?.modelId ? `customModel:${wrapper.userData.modelId}` : null;
        if (mKey && isTargetGoverned(mKey)) continue;
        if (wrapper && wrapper.userData) {
          if (wrapper.userData.autoRotate && Number(wrapper.userData.rotationSpeed)) {
            wrapper.rotation.y += ((Number(wrapper.userData.rotationSpeed)) * Math.PI / 180) * delta;
          }
          if (Number(wrapper.userData.bobbingSpeed) > 0 && Number(wrapper.userData.bobbingHeight) > 0) {
            const basePosY = wrapper.userData.initialY ?? 0;
            wrapper.position.y =
              basePosY +
              Math.sin(state.clock.elapsedTime * Number(wrapper.userData.bobbingSpeed) * 3) *
              Number(wrapper.userData.bobbingHeight);
          }
        }
      }
    }
    if (texts3DGroup) {
      for (let i = 0; i < texts3DGroup.children.length; i++) {
        const mesh = texts3DGroup.children[i];
        const tKey = mesh?.userData?.textId ? `text3d:${mesh.userData.textId}` : null;
        if (tKey && isTargetGoverned(tKey)) continue;
        if (mesh && mesh.userData) {
          if (Number(mesh.userData.rotationSpeed)) {
            mesh.rotation.y += Number(mesh.userData.rotationSpeed) * delta;
          }
          if (Number(mesh.userData.bobbingSpeed) > 0 && Number(mesh.userData.bobbingHeight) > 0) {
            const basePosY = mesh.userData.initialY ?? 0.6;
            mesh.position.y =
              basePosY +
              Math.sin(state.clock.elapsedTime * Number(mesh.userData.bobbingSpeed) * 3) *
              Number(mesh.userData.bobbingHeight);
          }
        }
      }
    }
    // Keep all surface scatter layers locked to their Host Target Surface + update shimmer twinkle every frame
    if (scatterGroup && Array.isArray(scatterGroup.children)) {
      const elapsedSec = state.clock.elapsedTime;
      for (let i = 0; i < scatterGroup.children.length; i++) {
        const container = scatterGroup.children[i];
        const ud = container?.userData;
        if (ud?.__scatterHostFollower && ud.__scatterHostObj && ud.__scatterInvHostBase) {
          syncScatterFollowerToHost(
            ud.__scatterHostFollower,
            container,
            ud.__scatterHostObj,
            ud.__scatterInvHostBase,
            THREE
          );
        }
        if (ud?.__scatterInstancedMesh?.userData?.__shimmerData?.enabled) {
          updateSurfaceScatterShimmer(ud.__scatterInstancedMesh, elapsedSec);
        }
      }
    }
  });

  return (
    <>
      <color attach="background" args={[stagePresetConfig.bg]} />
      {effectiveFogDensity > 0 && (
        <fogExp2 attach="fog" args={[effectiveFogColor, effectiveFogDensity]} />
      )}

      {/* Lighting Setup */}
      <ambientLight
        color={normCfg.ambientColor || 0xffffff}
        intensity={
          (normCfg.ambientIntensity !== undefined
            ? Number(normCfg.ambientIntensity)
            : 2.2) * stagePresetConfig.ambientMult
        }
      />
      <directionalLight
        position={dir1Pos}
        color={normCfg.dir1Color || 0xffffff}
        intensity={
          (normCfg.dir1Intensity !== undefined
            ? Number(normCfg.dir1Intensity)
            : 2.5) * stagePresetConfig.dir1Mult
        }
      />
      <directionalLight
        position={dir2Pos}
        color={normCfg.dir2Color || 0xffffff}
        intensity={
          (normCfg.dir2Intensity !== undefined
            ? Number(normCfg.dir2Intensity)
            : 1.2) * stagePresetConfig.dir2Mult
        }
      />
      <directionalLight
        position={rimPos}
        color={stagePresetConfig.rimColorOverride || normCfg.rimColor || 0x818cf8}
        intensity={
          (normCfg.rimIntensity !== undefined
            ? Number(normCfg.rimIntensity)
            : 1.0) * stagePresetConfig.rimMult
        }
      />

      {/* Custom Multi-Source Scene Lights */}
      {customLightsGroup && (
        <primitive object={customLightsGroup} />
      )}

      {/* Floor Grid or Soft Neutral AR Ground Shadow Disc */}
      {stagePresetConfig.gridColors && (
        <gridHelper
          args={[4, 16, stagePresetConfig.gridColors[0], stagePresetConfig.gridColors[1]]}
          position={[0, gridY, 0]}
        />
      )}
      {stagePresetConfig.showShadowDisc && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, gridY + 0.01, 0]}>
          <circleGeometry args={[Math.max(1.1, (modelBoundingData?.maxDim || 1.2) * 0.95), 48]} />
          <meshBasicMaterial color="#0f172a" transparent opacity={0.14} depthWrite={false} />
        </mesh>
      )}

      {/* Declarative OrbitControls */}
      <OrbitControls
        ref={controlsRef}
        makeDefault
        enableDamping
        dampingFactor={0.05}
        autoRotate={autoRotate}
        autoRotateSpeed={1.2}
        maxDistance={20}
        minDistance={0.2}
      />

      {/* 3D Portal Gateway */}
      {portalInstance && (
        <primitive object={portalInstance.group} />
      )}

      {/* Standalone Particle System */}
      {particleInstance && (
        <primitive object={particleInstance.group} />
      )}

      {/* Additional 3D Primitive Geometries */}
      {geometriesGroup && (
        <primitive object={geometriesGroup} />
      )}

      {/* Surface Scattering & Foliage Layers */}
      {scatterGroup && (
        <primitive object={scatterGroup} />
      )}

      {/* Extruded 3D Typography Texts */}
      {texts3DGroup && (
        <primitive object={texts3DGroup} />
      )}

      {/* Custom External 3D Models */}
      {customModelsGroup && (
        <primitive object={customModelsGroup} />
      )}

      {/* 3D Asset or Stylized Placeholder */}
      {!portalHideOutsideModel && (
        modelGroup ? (
          <primitive object={modelGroup} />
        ) : (!geometriesGroup && !customModelsGroup && !texts3DGroup && !particleInstance && !scatterGroup && !portalInstance) ? (
          <StylizedPlaceholder isWireframe={isWireframe} />
        ) : null
      )}

      {/* 3D YouTube Screen Overlay via Drei Html */}
      {activeVideoType === 'youtube' && targetNode && youTubeId && (
        <YouTube3DScreen
          targetNode={targetNode}
          ytId={youTubeId}
          config={config}
          currentVideoUrl={resolvedVideoUrl}
          iframeRef={iframeRef}
          isMuted={isMuted}
        />
      )}
    </>
  );
}

// React Three Fiber Interactive Product Viewer
export default function ProductViewer({
  modelUrl,
  videoUrl,
  config = {},
  assetName = '3D Digital Asset',
  assetId = '',
  stagePreset = 'studio-dark',
  cameraBookmark = null,
  previewRequest = null,
  posterUrl = '',
  onModelReady = null,
  onViewerWarning = null
}) {
  const [loading, setLoading] = useState(true);
  const [showDelayedSpinner, setShowDelayedSpinner] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [loadError, setLoadError] = useState(null);
  const [webglUnavailable, setWebglUnavailable] = useState(() => !isWebGLAvailable());
  const [canvasRetryKey, setCanvasRetryKey] = useState(0);
  const autoRotate = false;
  const isWireframe = false;
  const [meshCount, setMeshCount] = useState(0);
  const [isMuted, setIsMuted] = useState(true);
  const [showPip, setShowPip] = useState(false);
  const [activeVideoType, setActiveVideoType] = useState(null);
  const [resolvedVideoUrl, setResolvedVideoUrl] = useState(
    videoUrl || config.videoUrl || config.video_url || ''
  );
  const [modelGroup, setModelGroup] = useState(null);
  const [modelBoundingData, setModelBoundingData] = useState(null);
  const [targetNode, setTargetNode] = useState(null);
  const [youTubeId, setYouTubeId] = useState('');
  const [animManager, setAnimManager] = useState(null);
  const [animSnapshot, setAnimSnapshot] = useState(null);
  const [spatialAudioRuntime, setSpatialAudioRuntime] = useState(null);
  const [spatialAudioMuted, setSpatialAudioMuted] = useState(false);
  const [spatialAudioNeedsGesture, setSpatialAudioNeedsGesture] = useState(false);
  const userExplicitlyMutedRef = useRef(false);

  useEffect(() => {
    if (!spatialAudioRuntime) {
      setSpatialAudioNeedsGesture(false);
      return undefined;
    }
    const syncAudioState = () => {
      const unlocked = audioContextManager.getState() === 'running';
      if (unlocked && !userExplicitlyMutedRef.current) {
        setSpatialAudioNeedsGesture(false);
        if (spatialAudioRuntime.hasPlayableAudio() && !spatialAudioRuntime.isPlaying() && !spatialAudioRuntime.isMuted()) {
          spatialAudioRuntime.play({ fadeInMs: 250, triggerTargetFoundOneShots: true });
        }
      }
    };
    const unsub = audioContextManager.onUnlock(syncAudioState);
    return () => unsub();
  }, [spatialAudioRuntime]);

  const handleToggleSpatialAudio = async (e) => {
    e?.stopPropagation?.();
    if (!spatialAudioRuntime) return;
    if (spatialAudioNeedsGesture && !spatialAudioMuted) {
      // First click unlocks browser Web Audio and starts playback immediately
      if (audioContextManager.isMuted()) {
        audioContextManager.setGlobalMute(false);
      }
      await audioContextManager.unlock();
      spatialAudioRuntime.setMuted(false);
      userExplicitlyMutedRef.current = false;
      setSpatialAudioMuted(false);
      setSpatialAudioNeedsGesture(false);
      if (spatialAudioRuntime.hasPlayableAudio() && !spatialAudioRuntime.isPlaying()) {
        await spatialAudioRuntime.play({ fadeInMs: 250, triggerTargetFoundOneShots: true });
      }
      return;
    }

    const nextMuted = !spatialAudioMuted;
    userExplicitlyMutedRef.current = nextMuted;
    setSpatialAudioMuted(nextMuted);
    if (!nextMuted) {
      if (audioContextManager.isMuted()) {
        audioContextManager.setGlobalMute(false);
      }
      await audioContextManager.unlock();
      setSpatialAudioNeedsGesture(false);
    }
    spatialAudioRuntime.setMuted(nextMuted);
    if (!nextMuted && spatialAudioRuntime.hasPlayableAudio() && !spatialAudioRuntime.isPlaying()) {
      await spatialAudioRuntime.play({ fadeInMs: 250, triggerTargetFoundOneShots: true });
    }
  };

  const configKey = useMemo(() => {
    try {
      return JSON.stringify(config || {});
    } catch {
      return '';
    }
  }, [config]);

  // Controls & Camera References
  const controlsRef = useRef(null);
  const cameraRef = useRef(null);
  const modelRef = useRef(null);
  const defaultCamPosRef = useRef(new THREE.Vector3(0, 1.2, 2.5));
  const videoElRef = useRef(null);
  const videoTextureRef = useRef(null);
  const iframeRef = useRef(null);
  const loadStartTimeRef = useRef(0);

  // Delay showing the loading indicator (~400ms) so cached/fast models appear smoothly over the poster
  useEffect(() => {
    if (!loading) {
      setShowDelayedSpinner(false);
      return undefined;
    }
    const timerId = setTimeout(() => {
      setShowDelayedSpinner(true);
    }, 400);
    return () => clearTimeout(timerId);
  }, [loading]);

  const handleRetryWebGL = () => {
    if (isWebGLAvailable()) {
      setLoadError(null);
      setWebglUnavailable(false);
      setCanvasRetryKey((k) => k + 1);
    } else {
      window.location.reload();
    }
  };

  // Toggle Audio Mute / Unmute
  const toggleMute = () => {
    setIsMuted((prev) => {
      const next = !prev;
      if (videoElRef.current) {
        videoElRef.current.muted = next;
        if (!next) videoElRef.current.volume = 1.0;
      }
      if (iframeRef.current?.contentWindow) {
        try {
          iframeRef.current.contentWindow.postMessage(
            JSON.stringify({ event: 'command', func: next ? 'mute' : 'unMute', args: [] }),
            '*'
          );
          iframeRef.current.contentWindow.postMessage(
            JSON.stringify({ event: 'command', func: 'setVolume', args: [next ? 0 : 100] }),
            '*'
          );
        } catch (e) {
          console.warn('Audio postMessage notice:', e);
        }
      }
      return next;
    });
  };

  // Unlock video & Web Audio autoplay on first user interaction inside ProductViewer
  const handleUserUnlock = () => {
    if (videoElRef.current && videoElRef.current.paused) {
      videoElRef.current.play().catch(() => { });
    }
    if (spatialAudioRuntime && !userExplicitlyMutedRef.current) {
      if (audioContextManager.isMuted()) {
        audioContextManager.setGlobalMute(false);
      }
      audioContextManager.unlock().then((unlocked) => {
        if (!unlocked || userExplicitlyMutedRef.current) return;
        setSpatialAudioNeedsGesture(false);
        setSpatialAudioMuted(false);
        spatialAudioRuntime.setMuted(false);
        if (spatialAudioRuntime.hasPlayableAudio() && !spatialAudioRuntime.isPlaying()) {
          spatialAudioRuntime.play({ fadeInMs: 250, triggerTargetFoundOneShots: true });
        }
      });
    }
  };

  // Asynchronous Asset and Video Loader
  useEffect(() => {
    let isMounted = true;
    let videoEl = null;
    let videoTexture = null;

    const effectiveVideoUrl = (videoUrl || config.videoUrl || config.video_url || '').trim();
    const isYt = isYouTubeUrl(effectiveVideoUrl);

    if (effectiveVideoUrl) {
      setResolvedVideoUrl(effectiveVideoUrl);
      setActiveVideoType(isYt ? 'youtube' : 'webgl');
      if (isYt) {
        setYouTubeId(extractYouTubeId(effectiveVideoUrl));
      }
    } else {
      setActiveVideoType(null);
      setYouTubeId('');
    }

    // Initialize WebGL Video Texture if HTML5 Video
    if (effectiveVideoUrl && !isYt) {
      try {
        videoEl = document.createElement('video');
        videoEl.crossOrigin = 'anonymous';
        videoEl.muted = true;
        videoEl.defaultMuted = true;
        videoEl.playsInline = true;
        videoEl.autoplay = true;
        videoEl.loop = true;
        videoEl.setAttribute('playsinline', '');
        videoEl.setAttribute('webkit-playsinline', '');
        videoEl.setAttribute('muted', '');
        videoEl.setAttribute('crossorigin', 'anonymous');
        videoEl.src = effectiveVideoUrl;
        videoEl.load();

        const playPromise = videoEl.play();
        if (playPromise !== undefined) {
          playPromise.catch((err) =>
            console.warn('ProductViewer video autoplay prevented:', err)
          );
        }
        videoElRef.current = videoEl;

        videoTexture = new THREE.VideoTexture(videoEl);
        videoTexture.colorSpace = THREE.SRGBColorSpace;
        videoTexture.minFilter = THREE.LinearFilter;
        videoTexture.magFilter = THREE.LinearFilter;
        videoTexture.generateMipmaps = false;
        videoTexture.format = THREE.RGBAFormat;
        videoTextureRef.current = videoTexture;

        const isFlipX = !!(config.videoFlipX || config.video_flip_x);
        const baseRepeatX = Number(config.videoTextureRepeatX ?? 1);
        const uRepeatX = isFlipX ? -Math.abs(baseRepeatX) : Math.abs(baseRepeatX);
        const uRepeatY = Number(config.videoTextureRepeatY ?? 1);
        const baseOffsetX = Number(config.videoTextureOffsetX ?? 0);
        const uTexOffsetX = isFlipX ? (1.0 - baseOffsetX) : baseOffsetX;
        const uTexOffsetY = Number(config.videoTextureOffsetY ?? 0);
        const uRot = Number(config.videoRotation ?? 0);

        videoTexture.wrapS = THREE.RepeatWrapping;
        videoTexture.wrapT = THREE.RepeatWrapping;
        videoTexture.repeat.set(uRepeatX, uRepeatY);
        videoTexture.offset.set(uTexOffsetX, uTexOffsetY);
        if (uRot) {
          videoTexture.center.set(0.5, 0.5);
          videoTexture.rotation = (uRot * Math.PI) / 180;
        }
        videoTexture.matrixAutoUpdate = true;
        if (videoTexture.updateMatrix) videoTexture.updateMatrix();
      } catch (videoErr) {
        console.warn('Could not initialize WebGL video texture:', videoErr);
      }
    }

    if (!modelUrl) {
      setLoading(false);
      setModelGroup(null);
      setMeshCount(1);
      const normCfg = {
        ...(config?.ar_config || {}),
        ...(config?.config || {}),
        ...(config?.arExperience?.config || {}),
        ...(config || {})
      };
      const additionalGeoms = normCfg?.additionalGeometries || [];
      if (Array.isArray(additionalGeoms) && additionalGeoms.length > 0) {
        try {
          const tempGeomGroup = createGeometriesGroup(additionalGeoms, THREE);
          if (tempGeomGroup) {
            const geomBox = new THREE.Box3().setFromObject(tempGeomGroup);
            const gCenter = geomBox.getCenter(new THREE.Vector3());
            const gSize = geomBox.getSize(new THREE.Vector3());
            const gMaxDim = Math.max(gSize.x, gSize.y, gSize.z) || 1;
            setModelBoundingData({ center: gCenter, size: gSize, maxDim: gMaxDim, box: geomBox });
            tempGeomGroup.traverse((c) => {
              if (c.geometry) c.geometry.dispose();
              if (c.material) {
                if (Array.isArray(c.material)) c.material.forEach((m) => m.dispose());
                else c.material.dispose();
              }
            });
          }
        } catch { /* ignore */ }
      }
      return;
    }

    setLoading(true);
    setLoadingProgress(0);
    setLoadError(null);
    loadStartTimeRef.current = typeof performance !== 'undefined' ? performance.now() : Date.now();

    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');

    const loader = new GLTFLoader();
    loader.setDRACOLoader(dracoLoader);

    loader.load(
      modelUrl,
      (gltf) => {
        if (!isMounted) return;
        const model = gltf.scene;

        // Compute Bounding Box and Center
        const box = new THREE.Box3().setFromObject(model);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z) || 1;

        const normCfg = {
          ...(config?.ar_config || {}),
          ...(config?.config || {}),
          ...(config?.arExperience?.config || {}),
          ...(config || {})
        };

        // Center the model at origin (matching model-auto-center in ARTest/ARExperience)
        let shouldPreserveOrigin = Boolean(model.userData?.preserveSceneOrigin || normCfg.preserveSceneOrigin);
        if (!shouldPreserveOrigin) {
          model.traverse((child) => {
            if (child.userData?.preserveSceneOrigin) {
              shouldPreserveOrigin = true;
            }
          });
        }

        if (!shouldPreserveOrigin) {
          if (maxDim > 10 || maxDim < 0.05) {
            const autoScale = 1.0 / maxDim;
            model.scale.set(autoScale, autoScale, autoScale);
            const scaledBox = new THREE.Box3().setFromObject(model);
            const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
            model.position.set(-scaledCenter.x, -scaledCenter.y, -scaledCenter.z);
          } else {
            model.position.set(-center.x, -center.y, -center.z);
          }
        }

        const anchorGroup = new THREE.Group();
        anchorGroup.name = 'product_anchor_group';
        const embeddedAnims = Array.isArray(gltf.animations) ? gltf.animations : [];
        anchorGroup.animations = embeddedAnims;
        anchorGroup.userData = {
          ...(anchorGroup.userData || {}),
          animations: embeddedAnims,
          innerModel: model
        };
        anchorGroup.add(model);

        // Apply scale matching ARTest (<a-gltf-model scale="s s s">)
        const scaleVal = normCfg.modelScale !== undefined && normCfg.modelScale !== null
          ? Number(normCfg.modelScale)
          : (normCfg.scale !== undefined && normCfg.scale !== null ? Number(normCfg.scale) : 1.0);
        anchorGroup.scale.set(scaleVal, scaleVal, scaleVal);

        // Apply rotation matching ARTest (<a-gltf-model rotation="rx ry rz">) using YXZ order
        const rotCoords = parseVector3(normCfg.modelRotation || [normCfg.modelRotX || 0, normCfg.modelRotY || 0, normCfg.modelRotZ || 0], [0, 0, 0]);
        anchorGroup.rotation.order = 'YXZ';
        anchorGroup.rotation.set(
          THREE.MathUtils.degToRad(rotCoords[0] || 0),
          THREE.MathUtils.degToRad(rotCoords[1] || 0),
          THREE.MathUtils.degToRad(rotCoords[2] || 0),
          'YXZ'
        );

        // Apply position matching ARTest (<a-gltf-model position="px py pz">)
        const posCoords = parseVector3(normCfg.modelPosition || [normCfg.modelPosX || 0, normCfg.modelPosY || 0, normCfg.modelPosZ || 0], [0, 0, 0]);
        anchorGroup.position.set(posCoords[0] || 0, posCoords[1] || 0, posCoords[2] || 0);

        // Apply materials, video textures & overrides
        const { totalMeshes, detectedTargetNode, ytId: discoveredYtId, resolvedUrl } =
          applyMeshStyling(model, normCfg, effectiveVideoUrl, videoTexture);

        if (discoveredYtId) {
          setActiveVideoType('youtube');
          setResolvedVideoUrl(
            resolvedUrl || `https://www.youtube.com/watch?v=${discoveredYtId}`
          );
          setYouTubeId(discoveredYtId);
          setTargetNode(detectedTargetNode);
        } else if (effectiveVideoUrl && !isYt) {
          setActiveVideoType('webgl');
          setTargetNode(detectedTargetNode);
        } else {
          setTargetNode(detectedTargetNode);
        }

        // Apply wireframe if active
        if (isWireframe) {
          model.traverse((node) => {
            if (node.isMesh && node.material) {
              if (Array.isArray(node.material)) {
                node.material.forEach((m) => {
                  m.wireframe = true;
                });
              } else {
                node.material.wireframe = true;
              }
            }
          });
        }

        const framedBox = new THREE.Box3().setFromObject(anchorGroup);
        const additionalGeoms = normCfg?.additionalGeometries || [];
        if (Array.isArray(additionalGeoms) && additionalGeoms.length > 0) {
          try {
            const tempGeomGroup = createGeometriesGroup(additionalGeoms, THREE);
            if (tempGeomGroup) {
              framedBox.union(new THREE.Box3().setFromObject(tempGeomGroup));
              tempGeomGroup.traverse((c) => {
                if (c.geometry) c.geometry.dispose();
                if (c.material) {
                  if (Array.isArray(c.material)) c.material.forEach((m) => m.dispose());
                  else c.material.dispose();
                }
              });
            }
          } catch (bErr) {
            console.warn('[ProductViewer] Geometry box union notice:', bErr);
          }
        }
        const framedCenter = framedBox.getCenter(new THREE.Vector3());
        const framedSize = framedBox.getSize(new THREE.Vector3());
        const framedMaxDim = Math.max(framedSize.x, framedSize.y, framedSize.z) || 1;

        modelRef.current = anchorGroup;
        setModelGroup(anchorGroup);
        setModelBoundingData({ center: framedCenter, size: framedSize, maxDim: framedMaxDim, box: framedBox });
        setMeshCount(totalMeshes);
        setLoading(false);
        if (typeof onModelReady === 'function') {
          const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
          const durationMs = Math.max(0, Math.round(now - (loadStartTimeRef.current || now)));
          onModelReady({ durationMs, meshCount: totalMeshes, assetId });
        }
      },
      (xhr) => {
        if (xhr.lengthComputable && isMounted) {
          const percent = Math.round((xhr.loaded / xhr.total) * 100);
          setLoadingProgress(percent);
        }
      },
      (error) => {
        console.error('Error loading 3D model in ProductViewer:', error);
        if (isMounted) {
          const msg = 'Could not load 3D GLB model. Displaying stylized preview.';
          setLoadError(msg);
          setLoading(false);
          setModelGroup(null);
          setMeshCount(1);
          if (typeof onViewerWarning === 'function') {
            onViewerWarning(msg);
          }
        }
      }
    );

    return () => {
      isMounted = false;
      dracoLoader.dispose();
      if (videoElRef.current) {
        videoElRef.current.pause();
        videoElRef.current.src = '';
        videoElRef.current.load();
      }
      if (videoTextureRef.current) {
        videoTextureRef.current.dispose();
      }
      if (modelRef.current) {
        modelRef.current.traverse((obj) => {
          if (obj.geometry && typeof obj.geometry.dispose === 'function') {
            obj.geometry.dispose();
          }
          if (obj.material) {
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            mats.forEach((m) => {
              for (const k in m) {
                if (m[k] && typeof m[k].dispose === 'function') {
                  m[k].dispose();
                }
              }
              if (typeof m.dispose === 'function') m.dispose();
            });
          }
        });
      }
    };
  }, [modelUrl, videoUrl, configKey]);

  const hasActiveVideo = !!activeVideoType;
  const ytVideoId = activeVideoType === 'youtube' ? youTubeId || extractYouTubeId(resolvedVideoUrl) : '';

  return (
    <div
      onPointerDown={handleUserUnlock}
      className="w-full h-full relative overflow-hidden bg-slate-950 flex flex-col items-center justify-center select-none"
    >
      {/* React Three Fiber Canvas */}
      {!webglUnavailable ? (
        <div className="w-full h-full cursor-grab active:cursor-grabbing relative">
          <WebGLErrorBoundary
            key={canvasRetryKey}
            onError={() => {
              setWebglUnavailable(true);
              if (typeof onViewerWarning === 'function') {
                onViewerWarning('WebGL error boundary intercepted a rendering error.');
              }
            }}
          >
            <Canvas
              key={canvasRetryKey}
              gl={{ antialias: true, alpha: true, stencil: true, powerPreference: 'default' }}
              camera={{ fov: 45, near: 0.05, far: 100, position: [0, 1.2, 2.5] }}
              onCreated={({ gl }) => {
                gl.localClippingEnabled = true;
                gl.toneMapping = THREE.ACESFilmicToneMapping;
                gl.toneMappingExposure = 1.1;
                gl.outputColorSpace = THREE.SRGBColorSpace;

                const handleContextLost = (event) => {
                  event.preventDefault();
                  setWebglUnavailable(true);
                  const msg = 'WebGL graphics context was temporarily lost. Click retry to restore the interactive preview.';
                  setLoadError(msg);
                  if (typeof onViewerWarning === 'function') {
                    onViewerWarning(msg);
                  }
                };
                const handleContextRestored = () => {
                  if (import.meta.env?.DEV) {
                    console.info('[ProductViewer] WebGL context successfully restored.');
                  }
                  setWebglUnavailable(false);
                  setLoadError(null);
                };
                gl.domElement.addEventListener('webglcontextlost', handleContextLost, false);
                gl.domElement.addEventListener('webglcontextrestored', handleContextRestored, false);
              }}
              className="w-full h-full"
            >
              <SceneContent
                modelGroup={modelGroup}
                modelBoundingData={modelBoundingData}
                isWireframe={isWireframe}
                config={config}
                autoRotate={autoRotate}
                controlsRef={controlsRef}
                cameraRef={cameraRef}
                defaultCamPosRef={defaultCamPosRef}
                activeVideoType={activeVideoType}
                targetNode={targetNode}
                youTubeId={youTubeId}
                resolvedVideoUrl={resolvedVideoUrl}
                iframeRef={iframeRef}
                isMuted={isMuted}
                onAnimationManagerReady={setAnimManager}
                onAnimationSnapshot={setAnimSnapshot}
                onAudioRuntimeReady={(rt, meta) => {
                  setSpatialAudioRuntime(rt);
                  if (!rt) {
                    setSpatialAudioMuted(false);
                    setSpatialAudioNeedsGesture(false);
                    return;
                  }
                  if (userExplicitlyMutedRef.current) {
                    rt.setMuted(true);
                    setSpatialAudioMuted(true);
                    setSpatialAudioNeedsGesture(false);
                  } else {
                    setSpatialAudioMuted(false);
                    const needsGesture = Boolean(
                      meta?.hasBackgroundAudio && !meta?.started && audioContextManager.getState() !== 'running'
                    );
                    setSpatialAudioNeedsGesture(needsGesture);
                  }
                }}
                stagePreset={stagePreset}
                cameraBookmark={cameraBookmark}
                previewRequest={previewRequest}
              />
            </Canvas>
          </WebGLErrorBoundary>
        </div>
      ) : null}

      {/* Top Floating Badge Bar */}
      <div className="absolute top-5 left-5 right-5 flex items-center justify-between pointer-events-none z-20">
        <div className="flex items-center gap-2 bg-black/70 backdrop-blur-md px-3 py-1.5 rounded-full border border-white/10 shadow-lg">
          <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse"></span>
          <span className="text-[11px] font-mono font-bold tracking-widest text-cyan-300 uppercase">
            3D Interactive Preview
          </span>
        </div>

        <div className="flex items-center gap-2 pointer-events-auto">
          {meshCount > 0 && (
            <span className="bg-black/60 backdrop-blur-md px-2.5 py-1 rounded text-[10px] font-mono text-neutral-400 border border-white/10">
              {meshCount} Mesh{meshCount > 1 ? 'es' : ''}
            </span>
          )}

          {animSnapshot?.hasAnyAnimation && animManager && (
            <div className="flex items-center gap-1 bg-black/70 backdrop-blur-md px-2 py-1 rounded-full border border-indigo-400/40 shadow-md">
              <button
                type="button"
                onClick={() => {
                  if (animManager.isPlaying) {
                    animManager.__userPausedPreview = true;
                    animManager.pause();
                  } else {
                    animManager.__userPausedPreview = false;
                    animManager.play();
                  }
                }}
                className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold flex items-center gap-1 transition-colors cursor-pointer ${
                  animSnapshot.isPlaying
                    ? 'bg-amber-500 text-black'
                    : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                }`}
                title={animSnapshot.isPlaying ? 'Pause Animation' : 'Play Animation'}
              >
                <span className="material-symbols-outlined text-xs">
                  {animSnapshot.isPlaying ? 'pause' : 'play_arrow'}
                </span>
                <span>{animSnapshot.isPlaying ? 'Pause' : 'Play'}</span>
              </button>
              <button
                type="button"
                onClick={() => animManager.reset()}
                className="w-5 h-5 rounded-full bg-white/10 hover:bg-white/20 text-neutral-200 flex items-center justify-center cursor-pointer"
                title="Restart Animation"
              >
                <span className="material-symbols-outlined text-xs">restart_alt</span>
              </button>
            </div>
          )}

          {spatialAudioRuntime && (
            <button
              type="button"
              onClick={handleToggleSpatialAudio}
              className={`backdrop-blur-md px-2.5 py-1 rounded-full text-[10px] font-mono font-bold border flex items-center gap-1 transition-all cursor-pointer shadow-md ${
                spatialAudioMuted
                  ? 'bg-neutral-900/80 text-neutral-300 hover:text-white border-white/15'
                  : spatialAudioNeedsGesture
                    ? 'bg-amber-950/90 text-amber-200 border-amber-400/60 hover:bg-amber-900/90'
                    : 'bg-cyan-950/90 text-cyan-300 border-cyan-400/60'
              }`}
              title={
                spatialAudioMuted
                  ? 'Unmute Spatial Audio'
                  : spatialAudioNeedsGesture
                    ? 'Click to enable Spatial Audio'
                    : 'Mute Spatial Audio'
              }
            >
              <span className="material-symbols-outlined text-xs">
                {spatialAudioMuted ? 'volume_off' : spatialAudioNeedsGesture ? 'volume_up' : 'graphic_eq'}
              </span>
              <span>
                {spatialAudioMuted
                  ? 'Audio Muted'
                  : spatialAudioNeedsGesture
                    ? 'Enable Audio'
                    : 'Spatial Audio'}
              </span>
            </button>
          )}

          {hasActiveVideo && (
            <div className="flex items-center gap-1.5">
              <span
                className={`backdrop-blur-md px-2.5 py-1 rounded text-[10px] font-mono font-bold border flex items-center gap-1 ${activeVideoType === 'youtube'
                    ? 'bg-red-950/80 text-red-300 border-red-500/40'
                    : 'bg-purple-950/80 text-purple-300 border-purple-500/40'
                  }`}
              >
                <span className="material-symbols-outlined text-xs">
                  {activeVideoType === 'youtube' ? 'smart_display' : 'play_circle'}
                </span>
                {activeVideoType === 'youtube' ? 'YouTube 3D Stream' : 'Video Texture'}
              </span>

              {/* Audio Toggle Button */}
              <button
                type="button"
                onClick={toggleMute}
                className={`backdrop-blur-md px-2.5 py-1 rounded text-[10px] font-mono font-bold border flex items-center gap-1 transition-all cursor-pointer shadow-md ${!isMuted
                    ? 'bg-emerald-950/90 text-emerald-300 border-emerald-500/60'
                    : 'bg-neutral-900/80 text-neutral-400 hover:text-white border-white/10'
                  }`}
                title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
              >
                <span className="material-symbols-outlined text-xs">
                  {isMuted ? 'volume_off' : 'volume_up'}
                </span>
                <span>{isMuted ? 'Unmute' : 'Audio On'}</span>
              </button>

              {/* Picture-In-Picture Monitor Button */}
              <button
                type="button"
                onClick={() => setShowPip((prev) => !prev)}
                className={`backdrop-blur-md px-2 py-1 rounded text-[10px] font-mono border flex items-center gap-1 transition-all cursor-pointer ${showPip
                    ? 'bg-cyan-950 text-cyan-300 border-cyan-500/50'
                    : 'bg-black/60 text-neutral-400 hover:text-white border-white/10'
                  }`}
                title="Toggle Picture-In-Picture Monitor"
              >
                <span className="material-symbols-outlined text-xs">picture_in_picture_alt</span>
                <span className="hidden sm:inline">Monitor</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Floating Picture-In-Picture Video Monitor (Top Right) */}
      {showPip && hasActiveVideo && (
        <div className="absolute top-16 right-5 z-30 w-72 rounded-xl overflow-hidden bg-black/90 border border-white/20 shadow-2xl backdrop-blur-md animate-in fade-in zoom-in-95 duration-200">
          <div className="flex items-center justify-between px-3 py-1.5 bg-neutral-900/90 border-b border-white/10">
            <span className="text-[10px] font-mono font-bold text-neutral-300 flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse"></span>
              LIVE VIDEO MONITOR
            </span>
            <button
              type="button"
              onClick={() => setShowPip(false)}
              className="text-neutral-400 hover:text-white text-xs cursor-pointer"
            >
              ✕
            </button>
          </div>
          <div
            className={`${config?.aspectRatio === '9:16' ||
                config?.videoAspectRatio === '9:16' ||
                isYouTubeShortUrl(resolvedVideoUrl)
                ? 'aspect-[9/16] max-h-72'
                : 'aspect-video'
              } w-full bg-black relative flex items-center justify-center`}
          >
            {activeVideoType === 'youtube' && ytVideoId ? (
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${ytVideoId}?autoplay=1&mute=${isMuted ? '1' : '0'
                  }&controls=1`}
                className="w-full h-full border-0"
                title="PIP Monitor"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              />
            ) : resolvedVideoUrl ? (
              <video
                src={resolvedVideoUrl}
                autoPlay
                loop
                muted={isMuted}
                playsInline
                controls
                className="w-full h-full object-cover"
              />
            ) : null}
          </div>
        </div>
      )}

      {/* Immediate Poster Frame while .glb streams in; spinner appears only after ~400ms */}
      {loading && !webglUnavailable && (
        <div className="absolute inset-0 bg-[#0b101c]/85 backdrop-blur-xs flex flex-col items-center justify-center z-30">
          {posterUrl && (
            <img
              src={posterUrl}
              alt={assetName}
              className="absolute inset-0 w-full h-full object-contain p-8 opacity-90 pointer-events-none select-none"
            />
          )}
          {showDelayedSpinner && (
            <div className="relative z-10 flex flex-col items-center gap-3 px-5 py-4 rounded-2xl bg-black/75 border border-white/10 backdrop-blur-md shadow-2xl">
              <div className="w-9 h-9 border-2 border-cyan-500/30 border-t-cyan-400 rounded-full animate-spin"></div>
              <div className="flex flex-col items-center gap-0.5">
                <span className="text-[11px] font-mono font-bold tracking-widest text-cyan-300 uppercase">
                  Preparing 3D Preview
                </span>
                <span className="text-[10px] font-mono text-neutral-300">
                  {loadingProgress > 0 ? `${loadingProgress}%` : 'Streaming Geometry & Finishes...'}
                </span>
              </div>
              {loadingProgress > 0 && (
                <div className="w-40 h-1 bg-neutral-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-cyan-500 to-indigo-500 transition-all duration-300"
                    style={{ width: `${loadingProgress}%` }}
                  ></div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* WebGL Context Unavailable Fallback Screen (Static Poster + Retry 3D Preview) */}
      {webglUnavailable && (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-6 bg-slate-950/95 backdrop-blur-md z-40 text-center">
          {posterUrl ? (
            <img
              src={posterUrl}
              alt={assetName}
              className="w-44 h-44 sm:w-56 sm:h-56 object-contain mb-4 rounded-2xl border border-white/10 bg-black/40 p-3 shadow-2xl"
            />
          ) : (
            <div className="w-14 h-14 rounded-full bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center mb-4 text-cyan-400 shadow-lg">
              <span className="material-symbols-outlined text-3xl">view_in_ar</span>
            </div>
          )}
          <h4 className="text-base font-bold text-white uppercase tracking-wider mb-1.5">
            Interactive 3D Preview Paused
          </h4>
          <p className="text-xs text-neutral-400 max-w-sm mb-5 leading-relaxed font-mono">
            Your browser temporarily paused 3D graphics resources. Click below to restore the interactive preview.
          </p>
          <button
            type="button"
            onClick={handleRetryWebGL}
            className="px-5 py-2.5 bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white font-mono text-xs font-bold rounded-lg uppercase tracking-wider transition-all cursor-pointer shadow-lg hover:shadow-cyan-500/25 active:scale-95 flex items-center gap-2"
          >
            <span className="material-symbols-outlined text-sm">refresh</span>
            Retry 3D Preview
          </button>
        </div>
      )}

      {/* Error Banner */}
      {!webglUnavailable && loadError && (
        <div className="absolute top-16 left-6 right-6 p-2 bg-amber-950/80 border border-amber-500/50 rounded-lg text-amber-200 text-xs font-mono flex items-center gap-2 z-20 shadow-lg">
          <span className="material-symbols-outlined text-sm text-amber-400">warning</span>
          <span>{loadError}</span>
        </div>
      )}

      {/* Subtle Bottom Drag Hint */}
      <div className="absolute bottom-16 left-1/2 -translate-x-1/2 pointer-events-none opacity-40 hover:opacity-100 transition-opacity">
        <span className="text-[10px] font-mono tracking-widest text-neutral-400 uppercase">
          🖱️ Drag to Rotate • Scroll to Zoom
        </span>
      </div>
    </div>
  );
}
