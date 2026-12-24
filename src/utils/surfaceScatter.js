// src/utils/surfaceScatter.js
/**
 * Isolated, modular Surface Scattering & Foliage Distribution System.
 * Distributes procedural instances (leaves, grass, petals, pebbles, shapes)
 * across 3D surfaces in Three.js and A-Frame using hardware instancing (THREE.InstancedMesh).
 */

import * as THREE from 'three';
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js';

// High-capacity GPU instancing cap (single draw call via THREE.InstancedMesh supports dense micro-sprinkles smoothly)
export const MAX_SCATTER_INSTANCES = 15000;
export const DEFAULT_SCATTER_COUNT = 200;

// =========================================================================
// PSEUDO-RANDOM NUMBER GENERATOR (SEEDABLE MULBERRY32)
// Ensures reproducible, deterministic scattering based on seed integer
// =========================================================================
export function createSeededRandom(seed = 1) {
  let s = Math.floor(Math.abs(seed)) || 1;
  return function () {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// =========================================================================
// PROCEDURAL PROTOTYPE GEOMETRY FACTORIES
// Generates lightweight, beautiful foliage & nature assets for InstancedMesh
// =========================================================================

/**
 * Creates a curved, tapered foliage leaf geometry with stem at (0, 0, 0)
 */
export function createLeafGeometry(THREE_LIB = THREE) {
  const shape = new THREE_LIB.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(0.035, 0.04, 0.025, 0.09);
  shape.quadraticCurveTo(0.015, 0.13, 0, 0.15);
  shape.quadraticCurveTo(-0.015, 0.13, -0.025, 0.09);
  shape.quadraticCurveTo(-0.035, 0.04, 0, 0);

  const geom = new THREE_LIB.ShapeGeometry(shape, 6);
  // Curve leaf slightly in Z to give natural 3D volume
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const x = pos.getX(i);
    // Displace z based on distance from center midrib and tip
    const zCurve = Math.sin((y / 0.15) * Math.PI) * 0.015 - Math.abs(x) * 0.15;
    pos.setZ(i, zCurve);
  }
  geom.computeVertexNormals();
  return geom;
}

/**
 * Creates a clustered 3-blade grass tuft geometry
 */
export function createGrassGeometry(THREE_LIB = THREE) {
  const geom = new THREE_LIB.BufferGeometry();
  // 3 tapering blades: center, left-angled, right-angled
  const vertices = [
    // Center blade (triangle strip)
    -0.008, 0.0, 0.0,
    0.008, 0.0, 0.0,
    -0.005, 0.07, 0.005,
    0.005, 0.07, 0.005,
    0.0, 0.14, 0.01,

    // Left blade (curving -X, +Z)
    -0.006, 0.0, -0.003,
    0.004, 0.0, -0.003,
    -0.02, 0.05, 0.006,
    -0.012, 0.05, 0.006,
    -0.03, 0.1, 0.012,

    // Right blade (curving +X, -Z)
    -0.004, 0.0, 0.003,
    0.006, 0.0, 0.003,
    0.012, 0.05, -0.006,
    0.02, 0.05, -0.006,
    0.028, 0.11, -0.01
  ];

  const indices = [
    // Center blade faces
    0, 1, 2,  1, 3, 2,  2, 3, 4,
    // Left blade faces
    5, 6, 7,  6, 8, 7,  7, 8, 9,
    // Right blade faces
    10, 11, 12,  11, 13, 12,  12, 13, 14
  ];

  geom.setAttribute('position', new THREE_LIB.Float32BufferAttribute(vertices, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Creates a 5-petal flower blossom geometry
 */
export function createFlowerGeometry(THREE_LIB = THREE) {
  const shape = new THREE_LIB.Shape();
  const numPetals = 5;
  const outerR = 0.045;
  const innerR = 0.015;

  for (let i = 0; i <= numPetals * 2; i++) {
    const angle = (i * Math.PI) / numPetals;
    const r = i % 2 === 0 ? outerR : innerR;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const geom = new THREE_LIB.ShapeGeometry(shape, 4);
  // Orient face upwards (along Y normal)
  geom.rotateX(-Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Creates a 3-leaf clover geometry
 */
export function createCloverGeometry(THREE_LIB = THREE) {
  const shape = new THREE_LIB.Shape();
  const petals = 3;
  const rMax = 0.04;
  for (let i = 0; i <= 60; i++) {
    const theta = (i / 60) * Math.PI * 2;
    const r = rMax * (0.4 + 0.6 * Math.abs(Math.sin(petals * theta * 0.5)));
    const x = Math.cos(theta) * r;
    const z = Math.sin(theta) * r;
    if (i === 0) shape.moveTo(x, z);
    else shape.lineTo(x, z);
  }
  shape.closePath();

  const geom = new THREE_LIB.ShapeGeometry(shape, 6);
  geom.rotateX(-Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Creates a 5-needle pine cluster geometry
 */
export function createPineGeometry(THREE_LIB = THREE) {
  const geom = new THREE_LIB.BufferGeometry();
  const verts = [];
  const indices = [];

  const needleCount = 5;
  for (let i = 0; i < needleCount; i++) {
    const angle = (i / needleCount) * Math.PI * 2;
    const outward = 0.035;
    const height = 0.07;
    const bx = 0;
    const by = 0;
    const bz = 0;
    const tx = Math.cos(angle) * outward;
    const ty = height;
    const tz = Math.sin(angle) * outward;

    const baseIdx = i * 3;
    verts.push(bx - 0.003, by, bz);
    verts.push(bx + 0.003, by, bz);
    verts.push(tx, ty, tz);
    indices.push(baseIdx, baseIdx + 1, baseIdx + 2);
  }

  geom.setAttribute('position', new THREE_LIB.Float32BufferAttribute(verts, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Creates a low-poly pebble / river stone geometry
 */
export function createPebbleGeometry(THREE_LIB = THREE) {
  const geom = new THREE_LIB.DodecahedronGeometry(0.025, 0);
  geom.scale(1.2, 0.6, 1.4);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Creates a faceted crystal shard geometry
 */
export function createCrystalGeometry(THREE_LIB = THREE) {
  const geom = new THREE_LIB.ConeGeometry(0.02, 0.08, 6);
  const nonIdx = geom.index ? geom.toNonIndexed() : geom;
  nonIdx.computeVertexNormals();
  return nonIdx;
}

/**
 * Creates a crisp brilliant-cut faceted diamond bipyramid geometry
 */
export function createDiamondGeometry(THREE_LIB = THREE) {
  const base = new THREE_LIB.OctahedronGeometry(0.026, 0);
  // Proportioned brilliant-cut silhouette (taller pavilion, crisp crown)
  base.scale(1.0, 1.25, 1.0);
  const geom = base.index ? base.toNonIndexed() : base;
  if (geom !== base) base.dispose();
  geom.computeVertexNormals();
  return geom;
}

/**
 * Creates a 3D crossed 4-point starburst sparkle geometry that catches light from all angles
 */
export function createSparkleGeometry(THREE_LIB = THREE) {
  const geom = new THREE_LIB.BufferGeometry();
  const r = 0.032;
  const w = 0.008;
  const verts = [
    // Vertical spike (XY plane)
    0, r, 0,   w, 0, w,   -w, 0, w,
    0, r, 0,  -w, 0, w,   -w, 0, -w,
    0, r, 0,  -w, 0, -w,   w, 0, -w,
    0, r, 0,   w, 0, -w,   w, 0, w,
    0, -r, 0, -w, 0, w,    w, 0, w,
    0, -r, 0, -w, 0, -w,  -w, 0, w,
    0, -r, 0,  w, 0, -w,  -w, 0, -w,
    0, -r, 0,  w, 0, w,    w, 0, -w,
    // Horizontal X spikes
    r, 0, 0,   0, w, w,    0, -w, w,
    r, 0, 0,   0, -w, -w,  0, w, -w,
   -r, 0, 0,   0, -w, w,   0, w, w,
   -r, 0, 0,   0, w, -w,   0, -w, -w,
    // Horizontal Z spikes
    0, 0, r,   w, w, 0,   -w, w, 0,
    0, 0, r,  -w, -w, 0,   w, -w, 0,
    0, 0, -r, -w, w, 0,    w, w, 0,
    0, 0, -r,  w, -w, 0,  -w, -w, 0
  ];
  geom.setAttribute('position', new THREE_LIB.Float32BufferAttribute(verts, 3));
  geom.computeVertexNormals();
  return geom;
}

/**
 * Creates a faceted metallic sprinkle / confetti rod geometry
 */
export function createSprinkleGeometry(THREE_LIB = THREE) {
  const base = new THREE_LIB.CylinderGeometry(0.009, 0.009, 0.042, 6, 1);
  base.rotateZ(Math.PI / 2);
  const geom = base.index ? base.toNonIndexed() : base;
  if (geom !== base) base.dispose();
  geom.computeVertexNormals();
  return geom;
}

/**
 * Creates a flat hexagonal metallic sequin / glitter flake that hugs surface normals
 */
export function createSequinGeometry(THREE_LIB = THREE) {
  const base = new THREE_LIB.CylinderGeometry(0.024, 0.024, 0.004, 6, 1);
  const geom = base.index ? base.toNonIndexed() : base;
  if (geom !== base) base.dispose();
  geom.computeVertexNormals();
  return geom;
}

/**
 * Creates a smooth glossy micro-pearl / metallic bead geometry
 */
export function createPearlGeometry(THREE_LIB = THREE) {
  const geom = new THREE_LIB.SphereGeometry(0.02, 12, 10);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Resolves or constructs a prototype geometry by name or preset string
 */
export function getPrototypeGeometry(protoKey = 'leaf', THREE_LIB = THREE) {
  const key = String(protoKey || 'leaf').toLowerCase().trim();
  switch (key) {
    case 'diamond':
    case 'glitter':
    case 'brilliant':
      return createDiamondGeometry(THREE_LIB);
    case 'sparkle':
    case 'star':
    case 'starburst':
      return createSparkleGeometry(THREE_LIB);
    case 'sprinkle':
    case 'confetti':
      return createSprinkleGeometry(THREE_LIB);
    case 'sequin':
    case 'flake':
      return createSequinGeometry(THREE_LIB);
    case 'pearl':
    case 'bead':
      return createPearlGeometry(THREE_LIB);
    case 'leaf':
    case 'foliage':
      return createLeafGeometry(THREE_LIB);
    case 'grass':
    case 'blade':
    case 'tuft':
      return createGrassGeometry(THREE_LIB);
    case 'flower':
    case 'blossom':
    case 'petal':
      return createFlowerGeometry(THREE_LIB);
    case 'clover':
      return createCloverGeometry(THREE_LIB);
    case 'pine':
    case 'needle':
      return createPineGeometry(THREE_LIB);
    case 'pebble':
    case 'stone':
    case 'rock':
      return createPebbleGeometry(THREE_LIB);
    case 'crystal':
    case 'gem':
      return createCrystalGeometry(THREE_LIB);
    case 'box':
    case 'cube':
      return new THREE_LIB.BoxGeometry(0.04, 0.04, 0.04);
    case 'sphere':
      return new THREE_LIB.SphereGeometry(0.03, 10, 10);
    case 'cone':
      return new THREE_LIB.ConeGeometry(0.03, 0.07, 8);
    case 'cylinder':
      return new THREE_LIB.CylinderGeometry(0.02, 0.02, 0.06, 8);
    default:
      return createLeafGeometry(THREE_LIB);
  }
}

// Available built-in prototype options
export const PROTOTYPE_OPTIONS = [
  { id: 'diamond', label: 'Diamond Gem', category: 'glam', icon: 'diamond' },
  { id: 'sparkle', label: 'Star Sparkle', category: 'glam', icon: 'auto_awesome' },
  { id: 'sequin', label: 'Glitter Sequin', category: 'glam', icon: 'hexagon' },
  { id: 'sprinkle', label: 'Gold Sprinkle', category: 'glam', icon: 'grain' },
  { id: 'pearl', label: 'Micro Pearl', category: 'glam', icon: 'lens' },
  { id: 'crystal', label: 'Crystal Shard', category: 'nature', icon: 'change_history' },
  { id: 'leaf', label: 'Broad Leaf', category: 'foliage', icon: 'park' },
  { id: 'grass', label: 'Grass Blades', category: 'foliage', icon: 'grass' },
  { id: 'flower', label: 'Flower Blossom', category: 'foliage', icon: 'local_florist' },
  { id: 'clover', label: 'Clover Leaf', category: 'foliage', icon: 'spa' },
  { id: 'pine', label: 'Pine Needles', category: 'foliage', icon: 'forest' },
  { id: 'pebble', label: 'River Pebble', category: 'nature', icon: 'blur_on' },
  { id: 'box', label: 'Cube / Box', category: 'shape', icon: 'square' },
  { id: 'sphere', label: 'Sphere', category: 'shape', icon: 'circle' },
  { id: 'cone', label: 'Cone', category: 'shape', icon: 'eject' },
  { id: 'cylinder', label: 'Cylinder', category: 'shape', icon: 'database' }
];

// Presets for one-click styling in AR Test
export const SCATTER_PRESETS = [
  {
    id: 'diamond_gold_sprinkles',
    name: 'Diamond & Gold Sprinkles',
    icon: 'auto_awesome',
    prototype: 'diamond',
    count: 1500,
    minScale: 0.08,
    maxScale: 0.24,
    randomRotation: 180,
    normalAlign: true,
    normalOffset: 0.002,
    color: '#fbbf24',
    secondaryColor: '#f8fafc',
    secondaryColorMix: 0.48,
    colorVariation: 0.12,
    roughness: 0.08,
    metalness: 0.95,
    emissive: '#fef3c7',
    emissiveIntensity: 0.35,
    shimmerEnabled: true,
    shimmerIntensity: 1.25,
    shimmerSpeed: 1.4,
    flatShading: true
  },
  {
    id: 'diamond_dust',
    name: 'Shimmering Diamond Dust',
    icon: 'diamond',
    prototype: 'diamond',
    count: 2500,
    minScale: 0.05,
    maxScale: 0.16,
    randomRotation: 180,
    normalAlign: true,
    normalOffset: 0.001,
    color: '#f8fafc',
    secondaryColor: '#bae6fd',
    secondaryColorMix: 0.3,
    colorVariation: 0.1,
    roughness: 0.05,
    metalness: 0.92,
    emissive: '#e0f2fe',
    emissiveIntensity: 0.45,
    shimmerEnabled: true,
    shimmerIntensity: 1.5,
    shimmerSpeed: 1.8,
    flatShading: true
  },
  {
    id: 'gold_glitter',
    name: '24K Gold Flake Glitter',
    icon: 'hexagon',
    prototype: 'sequin',
    count: 2000,
    minScale: 0.06,
    maxScale: 0.22,
    randomRotation: 90,
    normalAlign: true,
    normalOffset: 0.001,
    color: '#f59e0b',
    secondaryColor: '#fef08a',
    secondaryColorMix: 0.38,
    colorVariation: 0.15,
    roughness: 0.12,
    metalness: 1.0,
    emissive: '#d97706',
    emissiveIntensity: 0.28,
    shimmerEnabled: true,
    shimmerIntensity: 1.15,
    shimmerSpeed: 1.2,
    flatShading: true
  },
  {
    id: 'lush_foliage',
    name: 'Lush Green Foliage',
    icon: 'park',
    prototype: 'leaf',
    count: 250,
    minScale: 0.8,
    maxScale: 1.4,
    randomRotation: 40,
    normalAlign: true,
    normalOffset: 0.005,
    color: '#4ade80',
    secondaryColor: '',
    secondaryColorMix: 0,
    colorVariation: 0.25,
    roughness: 0.6,
    metalness: 0.05,
    emissive: '#000000',
    emissiveIntensity: 0,
    shimmerEnabled: false,
    shimmerIntensity: 0,
    shimmerSpeed: 1.0,
    flatShading: false
  },
  {
    id: 'wild_grass',
    name: 'Wild Grass & Sprouts',
    icon: 'grass',
    prototype: 'grass',
    count: 350,
    minScale: 0.6,
    maxScale: 1.2,
    randomRotation: 25,
    normalAlign: true,
    normalOffset: 0.003,
    color: '#22c55e',
    secondaryColor: '',
    secondaryColorMix: 0,
    colorVariation: 0.3,
    roughness: 0.8,
    metalness: 0.0,
    emissive: '#000000',
    emissiveIntensity: 0,
    shimmerEnabled: false,
    shimmerIntensity: 0,
    shimmerSpeed: 1.0,
    flatShading: false
  },
  {
    id: 'blossom_meadow',
    name: 'Flower Blossom Meadow',
    icon: 'local_florist',
    prototype: 'flower',
    count: 180,
    minScale: 0.7,
    maxScale: 1.3,
    randomRotation: 50,
    normalAlign: true,
    normalOffset: 0.006,
    color: '#f472b6',
    secondaryColor: '',
    secondaryColorMix: 0,
    colorVariation: 0.4,
    roughness: 0.5,
    metalness: 0.1,
    emissive: '#000000',
    emissiveIntensity: 0,
    shimmerEnabled: false,
    shimmerIntensity: 0,
    shimmerSpeed: 1.0,
    flatShading: false
  },
  {
    id: 'lucky_clover',
    name: 'Lucky Clover Patches',
    icon: 'spa',
    prototype: 'clover',
    count: 220,
    minScale: 0.5,
    maxScale: 1.0,
    randomRotation: 35,
    normalAlign: true,
    normalOffset: 0.004,
    color: '#10b981',
    secondaryColor: '',
    secondaryColorMix: 0,
    colorVariation: 0.2,
    roughness: 0.7,
    metalness: 0.05,
    emissive: '#000000',
    emissiveIntensity: 0,
    shimmerEnabled: false,
    shimmerIntensity: 0,
    shimmerSpeed: 1.0,
    flatShading: false
  },
  {
    id: 'alpine_pine',
    name: 'Alpine Pine Needles',
    icon: 'forest',
    prototype: 'pine',
    count: 300,
    minScale: 0.5,
    maxScale: 1.1,
    randomRotation: 30,
    normalAlign: true,
    normalOffset: 0.004,
    color: '#15803d',
    secondaryColor: '',
    secondaryColorMix: 0,
    colorVariation: 0.2,
    roughness: 0.75,
    metalness: 0.0,
    emissive: '#000000',
    emissiveIntensity: 0,
    shimmerEnabled: false,
    shimmerIntensity: 0,
    shimmerSpeed: 1.0,
    flatShading: false
  },
  {
    id: 'riverbed_pebbles',
    name: 'Riverbed Stones & Pebbles',
    icon: 'blur_on',
    prototype: 'pebble',
    count: 150,
    minScale: 0.6,
    maxScale: 1.5,
    randomRotation: 60,
    normalAlign: true,
    normalOffset: 0.008,
    color: '#94a3b8',
    secondaryColor: '',
    secondaryColorMix: 0,
    colorVariation: 0.35,
    roughness: 0.9,
    metalness: 0.15,
    emissive: '#000000',
    emissiveIntensity: 0,
    shimmerEnabled: false,
    shimmerIntensity: 0,
    shimmerSpeed: 1.0,
    flatShading: false
  },
  {
    id: 'cyber_crystals',
    name: 'Cyber Crystal Shards',
    icon: 'change_history',
    prototype: 'crystal',
    count: 180,
    minScale: 0.35,
    maxScale: 1.0,
    randomRotation: 45,
    normalAlign: true,
    normalOffset: 0.006,
    color: '#38bdf8',
    secondaryColor: '#c084fc',
    secondaryColorMix: 0.35,
    colorVariation: 0.2,
    roughness: 0.15,
    metalness: 0.85,
    emissive: '#0284c7',
    emissiveIntensity: 0.3,
    shimmerEnabled: true,
    shimmerIntensity: 0.9,
    shimmerSpeed: 1.2,
    flatShading: true
  }
];

// =========================================================================
// MULTI-MESH SURFACE SAMPLER UTILITY
// Area-weighted distribution across one or many submeshes in a 3D model
// =========================================================================

export class MultiMeshSurfaceSampler {
  /**
   * @param {THREE.Object3D|Array<THREE.Mesh>} target - Single mesh, array of meshes, or group
   * @param {Function} [randomFunc=Math.random] - RNG function
   */
  constructor(target, randomFunc = Math.random) {
    this.randomFunc = randomFunc;
    this.entries = []; // Array of { mesh, sampler, area }
    this.totalArea = 0;

    if (!target) return;

    const meshes = [];
    this.meshes = meshes;
    if (Array.isArray(target)) {
      target.forEach((m) => {
        if (m && m.isMesh && m.geometry && m.visible !== false) meshes.push(m);
      });
    } else if (target.isMesh && target.geometry) {
      if (target.visible !== false) meshes.push(target);
    } else if (target.traverse) {
      target.traverse((child) => {
        if (child.isMesh && child.geometry && child.visible !== false) {
          // Exclude helpers, gizmos, and pickers
          if (!child.name || !/helper|picker|gizmo|__starwear/i.test(child.name)) {
            meshes.push(child);
          }
        }
      });
    }

    // Build samplers and compute surface areas
    meshes.forEach((mesh) => {
      try {
        const geom = mesh.geometry;
        if (!geom.attributes.position || geom.attributes.position.count === 0) return;

        // Ensure normals exist
        if (!geom.attributes.normal) {
          geom.computeVertexNormals();
        }

        const sampler = new MeshSurfaceSampler(mesh);
        sampler.randomFunction = this.randomFunc;
        sampler.build();

        // Total surface area is the last value in the cumulative distribution array
        const area = (sampler.distribution && sampler.distribution.length > 0)
          ? sampler.distribution[sampler.distribution.length - 1]
          : 1.0;

        if (area > 0.000001) {
          mesh.updateWorldMatrix(true, false);
          this.entries.push({ mesh, sampler, area });
          this.totalArea += area;
        }
      } catch (err) {
        console.warn('[MultiMeshSurfaceSampler] Could not build sampler for mesh:', mesh.name || mesh.uuid, err);
      }
    });
  }

  get isReady() {
    return this.entries.length > 0 && this.totalArea > 0;
  }

  /**
   * Samples a random point and normal in world space from the target surface
   * @param {THREE.Vector3} targetPosition
   * @param {THREE.Vector3} targetNormal
   * @return {boolean} true if sampled successfully
   */
  sample(targetPosition, targetNormal) {
    if (!this.isReady) return false;

    // Pick entry weighted by relative surface area
    let entry = this.entries[0];
    if (this.entries.length > 1) {
      const pick = this.randomFunc() * this.totalArea;
      let accum = 0;
      for (let i = 0; i < this.entries.length; i++) {
        accum += this.entries[i].area;
        if (pick <= accum || i === this.entries.length - 1) {
          entry = this.entries[i];
          break;
        }
      }
    }

    // Sample local position and normal from the chosen mesh
    entry.sampler.sample(targetPosition, targetNormal);

    // Transform local coordinates into world space using mesh matrixWorld
    targetPosition.applyMatrix4(entry.mesh.matrixWorld);
    targetNormal.transformDirection(entry.mesh.matrixWorld).normalize();

    return true;
  }
}

// =========================================================================
// HARDWARE INSTANCING GENERATOR (THREE.InstancedMesh)
// =========================================================================

/**
 * Procedurally generates a THREE.InstancedMesh distributed across a target surface
 * @param {Object} options
 * @return {THREE.InstancedMesh|null}
 */
export function generateSurfaceScatterMesh(options = {}) {
  const {
    target, // THREE.Object3D, Mesh, or array
    prototype = 'leaf', // string key, THREE.Geometry, or THREE.Mesh
    distribution = 'random', // 'random' | 'grid' | 'hex-grid'
    count = DEFAULT_SCATTER_COUNT,
    minScale = 0.8,
    maxScale = 1.2,
    randomRotation = 45, // degrees jitter
    normalAlign = true,
    normalOffset = 0.005, // elevation above surface
    color = '#4ade80',
    secondaryColor = '', // optional second color mixed across instances (e.g. Diamond White + 24K Gold)
    secondaryColorMix = 0, // 0..1 ratio of instances using secondaryColor
    colorVariation = 0.2, // 0 to 1 HSL jitter
    roughness = 0.7,
    metalness = 0.1,
    emissive = '#000000',
    emissiveIntensity = 0,
    shimmerEnabled = false,
    shimmerIntensity = 1.0,
    shimmerSpeed = 1.2,
    flatShading = null,
    seed = 1,
    anchorObject = null, // Anchor Object3D whose local coordinate space will contain the InstancedMesh
    THREE_LIB = THREE
  } = options;

  if (!target) return null;

  // Clamped instance count (safety capped for mobile AR thermal / draw-call budgets)
  const safeCount = Math.max(1, Math.min(Math.floor(count) || DEFAULT_SCATTER_COUNT, MAX_SCATTER_INSTANCES));

  // Build RNG
  const rng = createSeededRandom(seed);

  // Build MultiMesh Surface Sampler
  const sampler = new MultiMeshSurfaceSampler(target, rng);
  if (!sampler.isReady) {
    return null;
  }

  // Resolve Prototype Geometry and Material
  let protoGeom = null;
  let protoMat = null;

  if (typeof prototype === 'string') {
    protoGeom = getPrototypeGeometry(prototype, THREE_LIB);
  } else if (prototype?.isBufferGeometry) {
    protoGeom = prototype.clone();
  } else if (prototype?.isMesh && prototype.geometry) {
    protoGeom = prototype.geometry.clone();
    if (prototype.material) {
      protoMat = Array.isArray(prototype.material) ? prototype.material[0].clone() : prototype.material.clone();
    }
  } else {
    protoGeom = createLeafGeometry(THREE_LIB);
  }

  const protoStr = typeof prototype === 'string' ? prototype.toLowerCase().trim() : '';
  const isFacetedGem = ['diamond', 'crystal', 'sparkle', 'sequin', 'sprinkle'].includes(protoStr);
  const useFlatShading = flatShading !== null && flatShading !== undefined ? Boolean(flatShading) : isFacetedGem;
  const effEmissiveIntensity = Math.max(0, Number(emissiveIntensity) || 0);
  const effShimmerEnabled = Boolean(shimmerEnabled) && Number(shimmerIntensity) > 0.001;

  if (!protoMat) {
    // Use pure white base material color so per-instance colors (setColorAt) render accurately without double-darkening.
    // For shimmering/high-gloss gems, use MeshPhysicalMaterial with clearcoat when available for extra sparkle glints!
    const usePhysical = Boolean(THREE_LIB.MeshPhysicalMaterial) && (effShimmerEnabled || isFacetedGem || Number(metalness) >= 0.75);
    const MatCtor = usePhysical ? THREE_LIB.MeshPhysicalMaterial : THREE_LIB.MeshStandardMaterial;
    const matOpts = {
      color: new THREE_LIB.Color('#ffffff'),
      roughness: THREE_LIB.MathUtils.clamp(Number(roughness ?? 0.7), 0, 1),
      metalness: THREE_LIB.MathUtils.clamp(Number(metalness ?? 0.1), 0, 1),
      emissive: new THREE_LIB.Color(emissive || '#000000'),
      emissiveIntensity: effEmissiveIntensity,
      flatShading: useFlatShading,
      side: THREE_LIB.DoubleSide,
      shadowSide: THREE_LIB.DoubleSide
    };
    if (usePhysical) {
      matOpts.clearcoat = isFacetedGem || effShimmerEnabled ? 1.0 : 0.45;
      matOpts.clearcoatRoughness = 0.06;
      matOpts.reflectivity = 1.0;
    }
    protoMat = new MatCtor(matOpts);
  }

  // Construct hardware InstancedMesh
  const instancedMesh = new THREE_LIB.InstancedMesh(protoGeom, protoMat, safeCount);
  instancedMesh.name = `surface_scatter_${prototype}_${safeCount}`;
  instancedMesh.castShadow = true;
  instancedMesh.receiveShadow = true;
  // Prevent Three.js from frustum-culling scattered instances based on the tiny prototype sphere at origin
  instancedMesh.frustumCulled = false;
  // Ensure pivot is strictly null for GLTFExporter parity
  instancedMesh.pivot = null;

  // Temporary transform variables
  const tempPos = new THREE_LIB.Vector3();
  const tempNorm = new THREE_LIB.Vector3();
  const tempQuat = new THREE_LIB.Quaternion();
  const tempScale = new THREE_LIB.Vector3();
  const tempMat4 = new THREE_LIB.Matrix4();
  const defaultUp = new THREE_LIB.Vector3(0, 1, 0);

  // Prepare anchor world inversion matrix if instancedMesh is parented inside an anchor
  // Use anchorObject.parent so that the anchor entity's own position, rotation, and scale
  // act as a live layer transform offset (enabling user manipulation & gizmo moves)
  // without being cancelled out when instances regenerate.
  const invAnchor = new THREE_LIB.Matrix4();
  if (anchorObject && anchorObject.parent) {
    anchorObject.parent.updateWorldMatrix(true, false);
    invAnchor.copy(anchorObject.parent.matrixWorld).invert();
  } else if (anchorObject && anchorObject.matrixWorld) {
    anchorObject.updateWorldMatrix(true, false);
    invAnchor.copy(anchorObject.matrixWorld).invert();
  }

  // Color variation base + optional Dual-Tone secondary color (e.g. Diamond White + 24K Gold sprinkles)
  const baseColor = new THREE_LIB.Color(color || '#4ade80');
  const baseHSL = {};
  baseColor.getHSL(baseHSL);

  const hasSecondaryColor = Boolean(secondaryColor && String(secondaryColor).trim()) && Number(secondaryColorMix) > 0.001;
  const mixRatio = hasSecondaryColor ? THREE_LIB.MathUtils.clamp(Number(secondaryColorMix) || 0, 0, 1) : 0;
  const secColor = hasSecondaryColor ? new THREE_LIB.Color(secondaryColor) : null;
  const secHSL = {};
  if (secColor) secColor.getHSL(secHSL);

  const shimmerBaseRgb = effShimmerEnabled ? new Float32Array(safeCount * 3) : null;
  const shimmerPhases = effShimmerEnabled ? new Float32Array(safeCount) : null;
  const shimmerFreqs = effShimmerEnabled ? new Float32Array(safeCount) : null;
  const safeMinScale = Math.max(0.005, Number(minScale) || 0.01);
  const safeMaxScale = Math.max(safeMinScale, Number(maxScale) || safeMinScale);

  const rotRad = THREE_LIB.MathUtils.degToRad(Number(randomRotation) || 0);

  // Calculate Grid / Hex-Grid surface sample points if requested
  const isGrid = distribution === 'grid' || distribution === 'hex-grid';
  const gridPoints = [];

  if (isGrid && sampler.meshes && sampler.meshes.length > 0) {
    try {
      const box = new THREE_LIB.Box3();
      sampler.meshes.forEach((m) => box.expandByObject(m));
      const bSize = box.getSize(new THREE_LIB.Vector3());
      const bMin = box.min;
      const bMax = box.max;

      let uAxis = 'x', vAxis = 'y', wAxis = 'z';
      if (bSize.x <= bSize.y && bSize.x <= bSize.z) {
        uAxis = 'y'; vAxis = 'z'; wAxis = 'x';
      } else if (bSize.y <= bSize.x && bSize.y <= bSize.z) {
        uAxis = 'x'; vAxis = 'z'; wAxis = 'y';
      }

      const uLen = Math.max(0.005, bSize[uAxis]);
      const vLen = Math.max(0.005, bSize[vAxis]);
      const aspect = uLen / vLen;
      const cols = Math.max(2, Math.ceil(Math.sqrt(safeCount * aspect)));
      const rows = Math.max(2, Math.ceil(safeCount / cols));

      const stepU = uLen / (cols + 1);
      const stepV = vLen / (rows + 1);

      const raycaster = new THREE_LIB.Raycaster();
      const rayOrigin = new THREE_LIB.Vector3();
      const rayDir = new THREE_LIB.Vector3();
      if (wAxis === 'z') rayDir.set(0, 0, -1);
      else if (wAxis === 'y') rayDir.set(0, -1, 0);
      else rayDir.set(-1, 0, 0);

      const isHex = distribution === 'hex-grid';

      for (let r = 0; r < rows && gridPoints.length < safeCount; r++) {
        const rowV = bMin[vAxis] + (r + 1) * stepV;
        const uShift = isHex && (r % 2 === 1) ? stepU * 0.5 : 0;
        for (let c = 0; c < cols && gridPoints.length < safeCount; c++) {
          const colU = bMin[uAxis] + (c + 1) * stepU + uShift;
          if (colU > bMax[uAxis]) continue;

          rayOrigin[uAxis] = colU;
          rayOrigin[vAxis] = rowV;
          rayOrigin[wAxis] = bMax[wAxis] + 0.1;

          raycaster.set(rayOrigin, rayDir);
          const hits = raycaster.intersectObjects(sampler.meshes, false);
          if (hits.length > 0) {
            const hit = hits[0];
            const norm = hit.face
              ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize()
              : new THREE_LIB.Vector3(0, 1, 0);
            gridPoints.push({
              pos: hit.point.clone(),
              norm
            });
          }
        }
      }
    } catch (gridErr) {
      console.warn('[surfaceScatter] Grid distribution calculation warning:', gridErr);
    }
  }

  for (let i = 0; i < safeCount; i++) {
    // 1. Sample position and normal in world space
    if (gridPoints[i]) {
      tempPos.copy(gridPoints[i].pos);
      tempNorm.copy(gridPoints[i].norm);
    } else {
      sampler.sample(tempPos, tempNorm);
    }

    // 2. Transform into anchor's local space if anchor was provided
    if (anchorObject) {
      tempPos.applyMatrix4(invAnchor);
      tempNorm.transformDirection(invAnchor).normalize();
    }

    // 3. Normal Offset (elevate instance slightly along normal to prevent clipping into host surface)
    if (normalOffset) {
      tempPos.addScaledVector(tempNorm, Number(normalOffset));
    }

    // 4. Orientation & Normal Alignment
    if (normalAlign) {
      // Align Y axis to underlying surface normal
      tempQuat.setFromUnitVectors(defaultUp, tempNorm);

      // Random 360-degree spin around surface normal
      const spinAngle = (rng() * 2 - 1) * Math.PI;
      const spinQuat = new THREE_LIB.Quaternion().setFromAxisAngle(tempNorm, spinAngle);
      tempQuat.premultiply(spinQuat);

      // Pitch / Yaw Jitter
      if (rotRad > 0.0001) {
        const jitterAxis = new THREE_LIB.Vector3(rng() * 2 - 1, rng() * 2 - 1, rng() * 2 - 1).normalize();
        const jitterAngle = (rng() * 2 - 1) * rotRad;
        const jitterQuat = new THREE_LIB.Quaternion().setFromAxisAngle(jitterAxis, jitterAngle);
        tempQuat.multiply(jitterQuat);
      }
    } else {
      // Free random 3D rotation
      const euler = new THREE_LIB.Euler(
        (rng() * 2 - 1) * rotRad,
        rng() * Math.PI * 2,
        (rng() * 2 - 1) * rotRad
      );
      tempQuat.setFromEuler(euler);
    }

    // 5. Random Scale variation within [safeMinScale, safeMaxScale] (supports micro-sprinkles down to 0.01x)
    const s = safeMinScale + rng() * Math.max(0, safeMaxScale - safeMinScale);
    tempScale.set(s, s, s);

    // 6. Pack into transform matrix
    tempMat4.compose(tempPos, tempQuat, tempScale);
    instancedMesh.setMatrixAt(i, tempMat4);

    // 7. Per-instance color (supports Dual-Tone accent mixing + natural HSL variation)
    const useSec = hasSecondaryColor && rng() < mixRatio;
    const chosenBase = useSec ? secColor : baseColor;
    const chosenHSL = useSec ? secHSL : baseHSL;

    let instColor = chosenBase;
    if (colorVariation > 0) {
      const h = (chosenHSL.h + (rng() * 2 - 1) * colorVariation * 0.08 + 1) % 1;
      const sat = THREE_LIB.MathUtils.clamp(chosenHSL.s + (rng() * 2 - 1) * colorVariation * 0.15, 0, 1);
      const l = THREE_LIB.MathUtils.clamp(chosenHSL.l + (rng() * 2 - 1) * colorVariation * 0.15, 0.1, 0.96);
      instColor = new THREE_LIB.Color().setHSL(h, sat, l);
    }
    instancedMesh.setColorAt(i, instColor);

    if (effShimmerEnabled) {
      shimmerBaseRgb[i * 3] = instColor.r;
      shimmerBaseRgb[i * 3 + 1] = instColor.g;
      shimmerBaseRgb[i * 3 + 2] = instColor.b;
      shimmerPhases[i] = rng() * Math.PI * 2;
      shimmerFreqs[i] = 0.65 + rng() * 1.15;
    }
  }

  instancedMesh.instanceMatrix.needsUpdate = true;
  if (instancedMesh.instanceColor) {
    instancedMesh.instanceColor.needsUpdate = true;
  }

  if (effShimmerEnabled && instancedMesh.instanceColor) {
    instancedMesh.userData.__shimmerData = {
      enabled: true,
      count: safeCount,
      baseRgb: shimmerBaseRgb,
      phases: shimmerPhases,
      freqs: shimmerFreqs,
      intensity: Math.max(0.05, Number(shimmerIntensity) || 1.0),
      speed: Math.max(0.1, Number(shimmerSpeed) || 1.2),
      baseEmissiveIntensity: effEmissiveIntensity
    };
  }
  if (typeof instancedMesh.computeBoundingBox === 'function') {
    try { instancedMesh.computeBoundingBox(); } catch { /* ignore */ }
  }
  if (typeof instancedMesh.computeBoundingSphere === 'function') {
    try { instancedMesh.computeBoundingSphere(); } catch { /* ignore */ }
  }

  return instancedMesh;
}

/**
 * Updates per-instance diamond / gold sparkle glint directly on the InstancedMesh Float32Array
 * with zero per-frame allocations (smooth 60 FPS even with 10,000+ micro-sprinkles).
 */
export function updateSurfaceScatterShimmer(instancedMesh, timeSec = 0) {
  const sd = instancedMesh?.userData?.__shimmerData;
  if (!sd || !sd.enabled || !instancedMesh.instanceColor) return;

  const arr = instancedMesh.instanceColor.array;
  const baseRgb = sd.baseRgb;
  const phases = sd.phases;
  const freqs = sd.freqs;
  const count = sd.count;
  const intensity = sd.intensity;
  const omega = sd.speed * 4.2;

  for (let i = 0; i < count; i++) {
    const wave = Math.sin(timeSec * omega * freqs[i] + phases[i]);
    // Sharp specular twinkle peak (wave^6) so individual facets flash crisp brilliant highlights
    const posWave = wave > 0 ? wave : 0;
    const sq = posWave * posWave;
    const glint = sq * sq * sq; // posWave^6
    // Subtle dark trough + bright glint flash
    const gain = 0.84 + 0.16 * wave + glint * intensity * 2.4;
    const whiteFlash = glint * intensity * 0.85;
    const idx = i * 3;
    arr[idx] = Math.min(3.5, baseRgb[idx] * gain + whiteFlash);
    arr[idx + 1] = Math.min(3.5, baseRgb[idx + 1] * gain + whiteFlash * 0.98);
    arr[idx + 2] = Math.min(3.5, baseRgb[idx + 2] * gain + whiteFlash * 0.92);
  }
  instancedMesh.instanceColor.needsUpdate = true;
}

/**
 * Computes and stores the inverse base transform of a Host Target Surface
 * in the scatter layer's parent coordinate space (cancels out MindAR tracking / scene parent).
 */
export function captureScatterHostBaseInverse(hostObj, layerContainerObj, THREE_LIB = THREE) {
  if (!hostObj || !layerContainerObj) return null;
  const parentObj = layerContainerObj.parent || null;
  hostObj.updateWorldMatrix(true, false);
  const hostInParent = new THREE_LIB.Matrix4();
  if (parentObj && typeof parentObj.updateWorldMatrix === 'function') {
    parentObj.updateWorldMatrix(true, false);
    const invParent = new THREE_LIB.Matrix4().copy(parentObj.matrixWorld).invert();
    hostInParent.multiplyMatrices(invParent, hostObj.matrixWorld);
  } else {
    hostInParent.copy(hostObj.matrixWorld);
  }
  if (Math.abs(hostInParent.determinant()) < 1e-10) return null;
  return hostInParent.invert();
}

/**
 * Syncs a scatter layer's follower group (`scatterRoot` in A-Frame or `hostFollower` in ProductViewer)
 * so all scattered instances move, rotate, scale, and toggle visibility in exact lockstep with
 * their Host Target Surface while composing cleanly with the scatter layer's own local offset/animation.
 */
export function syncScatterFollowerToHost(followerObj, layerContainerObj, hostObj, invHostBaseInParent, THREE_LIB = THREE) {
  if (!followerObj || !layerContainerObj || !hostObj || !invHostBaseInParent) return false;
  if (!hostObj.parent && !hostObj.isScene) return false;

  const parentObj = layerContainerObj.parent || null;
  hostObj.updateWorldMatrix(true, false);
  layerContainerObj.updateMatrix();

  const hostCurInParent = new THREE_LIB.Matrix4();
  if (parentObj && typeof parentObj.updateWorldMatrix === 'function') {
    parentObj.updateWorldMatrix(true, false);
    const invParent = new THREE_LIB.Matrix4().copy(parentObj.matrixWorld).invert();
    hostCurInParent.multiplyMatrices(invParent, hostObj.matrixWorld);
  } else {
    hostCurInParent.copy(hostObj.matrixWorld);
  }

  // hostDelta = hostCurInParent * invHostBaseInParent
  const hostDelta = new THREE_LIB.Matrix4().multiplyMatrices(hostCurInParent, invHostBaseInParent);

  // Compose cleanly with layerContainerObj's own local transform L:
  // L * followerLocal = hostDelta * L  =>  followerLocal = inv(L) * hostDelta * L
  const layerLocal = layerContainerObj.matrix;
  const followerLocal = new THREE_LIB.Matrix4();
  if (Math.abs(layerLocal.determinant()) > 1e-10) {
    const invLayerLocal = new THREE_LIB.Matrix4().copy(layerLocal).invert();
    followerLocal.multiplyMatrices(invLayerLocal, hostDelta).multiply(layerLocal);
  } else {
    followerLocal.copy(hostDelta);
  }

  followerLocal.decompose(followerObj.position, followerObj.quaternion, followerObj.scale);
  followerObj.updateMatrixWorld(true);

  // Sync visibility from host surface up to shared parent (so Visibility animation tracks hide scatter too)
  let hostVisible = true;
  let curr = hostObj;
  while (curr && curr !== parentObj && !curr.isScene) {
    if (curr.visible === false) {
      hostVisible = false;
      break;
    }
    curr = curr.parent;
  }
  followerObj.visible = hostVisible;
  return true;
}

/**
 * Synchronizes every `[surface-scatter]` entity within `scopeEl` (or the active document)
 * immediately after an animation evaluation/scrub for zero-frame lag.
 */
export function syncAllSceneScatterLayers(scopeEl = null) {
  if (typeof document === 'undefined') return;
  const root = scopeEl && typeof scopeEl.querySelectorAll === 'function' ? scopeEl : document;
  root.querySelectorAll('[surface-scatter]').forEach((el) => {
    const comp = el.components?.['surface-scatter'] || el.components?.['ar-surface-scatter'];
    if (comp && typeof comp.syncToHostTransform === 'function') {
      comp.syncToHostTransform();
    }
  });
}

// =========================================================================
// A-FRAME COMPONENT REGISTRATION: `surface-scatter` & `ar-surface-scatter`
// =========================================================================

export function registerSurfaceScatterComponent() {
  const AFRAME = typeof window !== 'undefined' ? window.AFRAME : null;
  if (!AFRAME || AFRAME.components['surface-scatter']) return;

  const componentDefinition = {
    schema: {
      enabled: { type: 'boolean', default: true },
      target: { type: 'string', default: '#ar-model' }, // Selector for host mesh entity
      prototype: { type: 'string', default: 'leaf' }, // Prototype preset or selector
      distribution: { type: 'string', default: 'random' }, // 'random' | 'grid' | 'hex-grid'
      count: { type: 'number', default: DEFAULT_SCATTER_COUNT },
      minScale: { type: 'number', default: 0.8 },
      maxScale: { type: 'number', default: 1.2 },
      randomRotation: { type: 'number', default: 45 },
      normalAlign: { type: 'boolean', default: true },
      normalOffset: { type: 'number', default: 0.005 },
      color: { type: 'color', default: '#4ade80' },
      secondaryColor: { type: 'string', default: '' },
      secondaryColorMix: { type: 'number', default: 0 },
      colorVariation: { type: 'number', default: 0.2 },
      roughness: { type: 'number', default: 0.7 },
      metalness: { type: 'number', default: 0.1 },
      emissive: { type: 'color', default: '#000000' },
      emissiveIntensity: { type: 'number', default: 0 },
      shimmerEnabled: { type: 'boolean', default: false },
      shimmerIntensity: { type: 'number', default: 1.0 },
      shimmerSpeed: { type: 'number', default: 1.2 },
      flatShading: { type: 'string', default: 'auto' },
      seed: { type: 'number', default: 1 },
      layerId: { type: 'string', default: '' }
    },

    init: function () {
      const THREE_LIB = window.AFRAME?.THREE || THREE;
      this.scatterRoot = new THREE_LIB.Group();
      this.scatterRoot.name = 'ar_surface_scatter_root';
      this.scatterRoot.pivot = null;
      this.el.setObject3D('scatterRoot', this.scatterRoot);

      const layerId = this.data.layerId || (this.el.id ? this.el.id.replace('ar-scatter-layer-', '') : '');
      this.el.object3D.userData.isScatterLayer = true;
      this.el.object3D.userData.scatterLayerId = layerId;
      this.scatterRoot.userData.isScatterLayer = true;
      this.scatterRoot.userData.scatterLayerId = layerId;

      this.instancedMesh = null;
      this.targetEl = null;
      this.hostTargetObj = null;
      this.invHostBaseInParent = null;
      this._updateTimer = null;

      // Re-generate listener bound to target model loading
      this.onTargetModelLoaded = () => {
        this.scheduleGenerate();
      };

      this.onTargetFound = () => {
        this.scheduleGenerate();
      };

      const sceneEl = this.el.sceneEl;
      if (sceneEl) {
        sceneEl.addEventListener('targetFound', this.onTargetFound);
        sceneEl.addEventListener('model-loaded', this.onTargetModelLoaded);
        sceneEl.addEventListener('custom-model-loaded', this.onTargetModelLoaded);
        sceneEl.addEventListener('ar-geometries-updated', this.onTargetModelLoaded);
        sceneEl.addEventListener('ar-custom-models-updated', this.onTargetModelLoaded);
        sceneEl.addEventListener('ar-3d-texts-updated', this.onTargetModelLoaded);
      }
      if (typeof window !== 'undefined') {
        window.addEventListener('starwear-scene-objects-updated', this.onTargetModelLoaded);
      }
      if (this.el.parentEl) {
        this.el.parentEl.addEventListener('targetFound', this.onTargetFound);
      }
    },

    update: function (oldData) {
      if (!this.data.enabled) {
        this.cleanupMesh();
        return;
      }

      // If target selector changed, clear previous scatter & re-bind listeners
      if (!oldData || oldData.target !== this.data.target) {
        this.cleanupMesh();
        this._retryCount = 0;
        this.unbindTarget();
        this.bindTarget();
      }

      this.scheduleGenerate();
    },

    bindTarget: function () {
      if (!this.data.target) return;
      try {
        this.targetEl = document.querySelector(this.data.target);
        if (this.targetEl) {
          this.targetEl.addEventListener('model-loaded', this.onTargetModelLoaded);
        }
      } catch (err) {
        console.warn('[surface-scatter] Could not bind to target:', this.data.target, err);
      }
    },

    unbindTarget: function () {
      if (this.targetEl) {
        this.targetEl.removeEventListener('model-loaded', this.onTargetModelLoaded);
        this.targetEl = null;
      }
    },

    scheduleGenerate: function () {
      if (this._updateTimer) clearTimeout(this._updateTimer);
      // Small debounce (40ms) to consolidate rapid slider/state updates
      this._updateTimer = setTimeout(() => {
        this.generateScatter();
      }, 40);
    },

    resolveTargetObject: function () {
      if (!this.data.target) return null;

      let rawTarget = String(this.data.target).trim();
      if (rawTarget.includes('%')) {
        try { rawTarget = decodeURIComponent(rawTarget); } catch { /* ignore */ }
      }
      if (!rawTarget) return null;

      const parentEl = this.el.parentEl;
      const sceneEl = this.el.sceneEl;
      const isScopedAnchor = Boolean(parentEl && parentEl.tagName !== 'A-SCENE');
      const scopeDom = isScopedAnchor ? parentEl : (sceneEl || document);

      const isInsideScatterTree = (obj) => {
        let curr = obj;
        while (curr && !curr.isScene) {
          if (curr.userData?.isScatterLayer || curr.name === 'ar_surface_scatter_root') {
            return true;
          }
          curr = curr.parent;
        }
        return false;
      };

      // Helper to verify a candidate Object3D actually contains at least one renderable Mesh
      const hasRenderableMesh = (obj) => {
        if (!obj || isInsideScatterTree(obj)) return false;
        let foundMesh = false;
        if (obj.isMesh && obj.geometry && obj.visible !== false) return true;
        if (typeof obj.traverse === 'function') {
          obj.traverse((c) => {
            if (!foundMesh && c.isMesh && c.geometry && c.visible !== false && !isInsideScatterTree(c)) {
              if (!c.name || !/helper|picker|gizmo|__starwear/i.test(c.name)) {
                foundMesh = true;
              }
            }
          });
        }
        return foundMesh;
      };

      // PASS 1: Exact ID match inside dedicated scene anchors (Shapes, External Models, 3D Texts)
      // Guarantees 100% accurate host mapping with zero name collisions!
      const anchorChecks = [
        { sel: '#ar-additional-geometries-anchor, [ar-additional-geometries]', objKey: 'additionalGeometriesRoot', idKeys: ['geometryId', 'id'] },
        { sel: '#ar-custom-models-anchor, [ar-custom-models]', objKey: 'customModelsRoot', idKeys: ['modelId', 'customModelId', 'id'] },
        { sel: '#ar-3d-texts-anchor, [ar-3d-texts]', objKey: 'texts3DRoot', idKeys: ['textId', 'id'] }
      ];
      for (let i = 0; i < anchorChecks.length; i++) {
        const { sel, objKey, idKeys } = anchorChecks[i];
        const anchorEl = (typeof scopeDom.querySelector === 'function' ? scopeDom.querySelector(sel) : null) || document.querySelector(sel);
        const root = anchorEl?.getObject3D?.(objKey);
        if (root && Array.isArray(root.children)) {
          for (let j = 0; j < root.children.length; j++) {
            const child = root.children[j];
            const ud = child.userData || {};
            if (idKeys.some((k) => ud[k] === rawTarget)) {
              if (hasRenderableMesh(child)) return child;
              // Exact host exists in scene but is still loading (e.g. external GLB) — wait for it!
              return null;
            }
          }
        }
      }

      // PASS 2: Explicit CSS ID / selector target (e.g. '#ar-model', '#preview-model')
      if (rawTarget.startsWith('#') || rawTarget.startsWith('.')) {
        let el = null;
        if (isScopedAnchor && typeof parentEl.querySelector === 'function') {
          try { el = parentEl.querySelector(rawTarget); } catch { /* ignore */ }
          if (!el && rawTarget === '#ar-model') {
            el = parentEl.querySelector('#preview-model, a-gltf-model');
          }
        }
        if (!el) {
          try { el = document.querySelector(rawTarget); } catch { /* ignore */ }
        }

        if (el) {
          const directObj = el.getObject3D?.('mesh') || (el.tagName !== 'A-GLTF-MODEL' ? el.object3D : null);
          if (hasRenderableMesh(directObj)) return directObj;
          // Element exists in DOM (e.g. #ar-model loading GLB) — do NOT hijack another object; wait & retry!
          return null;
        }

        // Only if #ar-model is completely absent from DOM (no primary model in scene), check preview/a-gltf-model or scene anchors
        if (rawTarget === '#ar-model') {
          const primaryAlt = (isScopedAnchor ? parentEl.querySelector('#preview-model, a-gltf-model') : null) || document.querySelector('#preview-model, a-gltf-model');
          if (primaryAlt) {
            const m = primaryAlt.getObject3D?.('mesh');
            return hasRenderableMesh(m) ? m : null;
          }
          const fallbackAnchors = [
            { sel: '#ar-additional-geometries-anchor', key: 'additionalGeometriesRoot' },
            { sel: '#ar-custom-models-anchor', key: 'customModelsRoot' },
            { sel: '#ar-3d-texts-anchor', key: 'texts3DRoot' }
          ];
          for (let i = 0; i < fallbackAnchors.length; i++) {
            const altEl = (typeof scopeDom.querySelector === 'function' ? scopeDom.querySelector(fallbackAnchors[i].sel) : null) || document.querySelector(fallbackAnchors[i].sel);
            const candidate = altEl?.getObject3D?.(fallbackAnchors[i].key);
            if (hasRenderableMesh(candidate)) return candidate;
          }
        }
        return null;
      }

      // PASS 3: Scene graph lookup by UUID or Name (for #ar-model submeshes and legacy name-based targets)
      const searchRoots = [];
      if (isScopedAnchor && parentEl?.object3D) searchRoots.push(parentEl.object3D);
      if (sceneEl?.object3D && sceneEl.object3D !== parentEl?.object3D) searchRoots.push(sceneEl.object3D);

      const targetClean = rawTarget.replace(/^[#.]/, '').trim().toLowerCase();
      for (let r = 0; r < searchRoots.length; r++) {
        let exactMatch = null;
        let looseMatch = null;
        searchRoots[r].traverse((child) => {
          if (exactMatch || isInsideScatterTree(child)) return;
          const ud = child.userData || {};
          if (
            child.uuid === rawTarget ||
            ud.geometryId === rawTarget ||
            ud.modelId === rawTarget ||
            ud.customModelId === rawTarget ||
            ud.textId === rawTarget ||
            ud.id === rawTarget ||
            child.name === rawTarget
          ) {
            if (hasRenderableMesh(child)) {
              exactMatch = child;
              return;
            }
          }
          if (!looseMatch) {
            const cName = (child.name || '').trim().toLowerCase();
            const uName = (ud.name || '').trim().toLowerCase();
            if ((cName && cName === targetClean) || (uName && uName === targetClean)) {
              if (hasRenderableMesh(child)) {
                looseMatch = child;
              }
            }
          }
        });
        if (exactMatch) return exactMatch;
        if (looseMatch) return looseMatch;
      }

      return null;
    },

    resolvePrototype: function () {
      const proto = this.data.prototype;
      if (!proto) return 'leaf';

      // Check if it's a CSS selector for an entity
      if (proto.startsWith('#') || proto.startsWith('.')) {
        try {
          const el = document.querySelector(proto);
          const mesh = el?.getObject3D('mesh');
          if (mesh) return mesh;
        } catch { /* ignore invalid selector */ }
      }

      return proto;
    },

    generateScatter: function () {
      if (!this.data.enabled) {
        this.cleanupMesh();
        return;
      }

      const THREE_LIB = window.AFRAME?.THREE || THREE;
      const targetObj = this.resolveTargetObject();

      if (!targetObj) {
        // Target mesh might still be downloading, compiling, or generating in the scene.
        // Retry with gentle backoff up to 10 attempts
        if ((this._retryCount || 0) < 10) {
          this._retryCount = (this._retryCount || 0) + 1;
          setTimeout(() => {
            if (this.el && this.data?.enabled) {
              this.generateScatter();
            }
          }, 120 * this._retryCount);
        }
        return;
      }
      this._retryCount = 0;

      // Cleanup existing mesh before generating new one
      this.cleanupMesh();

      const proto = this.resolvePrototype();

      this.instancedMesh = generateSurfaceScatterMesh({
        target: targetObj,
        prototype: proto,
        distribution: this.data.distribution || 'random',
        count: this.data.count,
        minScale: this.data.minScale,
        maxScale: this.data.maxScale,
        randomRotation: this.data.randomRotation,
        normalAlign: this.data.normalAlign,
        normalOffset: this.data.normalOffset,
        color: this.data.color,
        secondaryColor: this.data.secondaryColor || '',
        secondaryColorMix: this.data.secondaryColorMix ?? 0,
        colorVariation: this.data.colorVariation,
        roughness: this.data.roughness,
        metalness: this.data.metalness,
        emissive: this.data.emissive || '#000000',
        emissiveIntensity: this.data.emissiveIntensity ?? 0,
        shimmerEnabled: Boolean(this.data.shimmerEnabled),
        shimmerIntensity: this.data.shimmerIntensity ?? 1.0,
        shimmerSpeed: this.data.shimmerSpeed ?? 1.2,
        flatShading: this.data.flatShading === 'true' ? true : (this.data.flatShading === 'false' ? false : null),
        seed: this.data.seed,
        anchorObject: this.el.object3D,
        THREE_LIB
      });

      if (!this.instancedMesh) {
        // Host mesh geometry may still be initializing; retry gently up to 12 times
        if ((this._retryCount || 0) < 12) {
          this._retryCount = (this._retryCount || 0) + 1;
          setTimeout(() => {
            if (this.el && this.data?.enabled) {
              this.generateScatter();
            }
          }, 150 * this._retryCount);
        }
        return;
      }

      if (this.instancedMesh && this.scatterRoot) {
        const layerId = this.data.layerId || (this.el.id ? this.el.id.replace('ar-scatter-layer-', '') : '');
        // Reset scatterRoot transform back to identity before attaching freshly sampled mesh
        this.scatterRoot.position.set(0, 0, 0);
        this.scatterRoot.quaternion.identity();
        this.scatterRoot.scale.set(1, 1, 1);
        this.scatterRoot.visible = true;

        // Capture host base transform inverse so scatterRoot tracks host animations & transforms cleanly
        this.hostTargetObj = targetObj;
        this.invHostBaseInParent = captureScatterHostBaseInverse(targetObj, this.el.object3D, THREE_LIB);

        this.el.object3D.userData.isScatterLayer = true;
        this.el.object3D.userData.scatterLayerId = layerId;
        this.el.object3D.userData.__scatterHostObj = targetObj;
        this.el.object3D.userData.__scatterTargetSelector = this.data.target;
        this.scatterRoot.userData.isScatterLayer = true;
        this.scatterRoot.userData.scatterLayerId = layerId;
        this.instancedMesh.userData.isScatterLayer = true;
        this.instancedMesh.userData.scatterLayerId = layerId;

        this.scatterRoot.add(this.instancedMesh);
        this.scatterRoot.updateMatrixWorld(true);
        this.el.emit('surface-scatter-generated', { count: this.data.count, target: this.data.target, layerId });
      }
    },

    syncToHostTransform: function () {
      if (!this.data?.enabled || !this.scatterRoot || !this.instancedMesh) return;
      if (!this.hostTargetObj || (!this.hostTargetObj.parent && !this.hostTargetObj.isScene)) {
        // Host mesh was rebuilt/replaced (e.g., shape edited or model swapped): re-resolve & regenerate
        const nextHost = this.resolveTargetObject();
        if (nextHost && nextHost !== this.hostTargetObj) {
          this.scheduleGenerate();
        }
        return;
      }
      if (!this.invHostBaseInParent) return;
      const THREE_LIB = window.AFRAME?.THREE || THREE;
      syncScatterFollowerToHost(
        this.scatterRoot,
        this.el.object3D,
        this.hostTargetObj,
        this.invHostBaseInParent,
        THREE_LIB
      );
    },

    tick: function (time) {
      // If we haven't been able to generate yet (e.g., host model/shape was added or finished loading later), poll gently
      if (this.data?.enabled && !this.instancedMesh) {
        const now = performance.now();
        if (!this._lastResolveProbe || now - this._lastResolveProbe > 400) {
          this._lastResolveProbe = now;
          const candidate = this.resolveTargetObject();
          if (candidate) {
            this.generateScatter();
            return;
          }
        }
        return;
      }
      this.syncToHostTransform();
      if (this.instancedMesh && this.data?.shimmerEnabled) {
        updateSurfaceScatterShimmer(this.instancedMesh, (time || performance.now()) * 0.001);
      }
    },

    cleanupMesh: function () {
      this.hostTargetObj = null;
      this.invHostBaseInParent = null;
      if (this.el?.object3D?.userData) {
        this.el.object3D.userData.__scatterHostObj = null;
      }
      if (this.scatterRoot) {
        this.scatterRoot.position.set(0, 0, 0);
        this.scatterRoot.quaternion.identity();
        this.scatterRoot.scale.set(1, 1, 1);
        this.scatterRoot.visible = true;
      }
      if (this.instancedMesh) {
        if (this.instancedMesh.parent) {
          this.instancedMesh.parent.remove(this.instancedMesh);
        }
        if (this.instancedMesh.geometry) {
          try { this.instancedMesh.geometry.dispose(); } catch { /* ignore */ }
        }
        if (this.instancedMesh.material) {
          const mats = Array.isArray(this.instancedMesh.material) ? this.instancedMesh.material : [this.instancedMesh.material];
          mats.forEach((m) => {
            try { m.dispose(); } catch { /* ignore */ }
          });
        }
        this.instancedMesh = null;
      }
    },

    remove: function () {
      if (this._updateTimer) clearTimeout(this._updateTimer);
      const sceneEl = this.el?.sceneEl;
      if (sceneEl) {
        sceneEl.removeEventListener('targetFound', this.onTargetFound);
        sceneEl.removeEventListener('model-loaded', this.onTargetModelLoaded);
        sceneEl.removeEventListener('custom-model-loaded', this.onTargetModelLoaded);
        sceneEl.removeEventListener('ar-geometries-updated', this.onTargetModelLoaded);
        sceneEl.removeEventListener('ar-custom-models-updated', this.onTargetModelLoaded);
        sceneEl.removeEventListener('ar-3d-texts-updated', this.onTargetModelLoaded);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('starwear-scene-objects-updated', this.onTargetModelLoaded);
      }
      if (this.el?.parentEl) {
        this.el.parentEl.removeEventListener('targetFound', this.onTargetFound);
      }
      this.unbindTarget();
      this.cleanupMesh();
      if (this.scatterRoot) {
        this.el.removeObject3D('scatterRoot');
        this.scatterRoot = null;
      }
    }
  };

  AFRAME.registerComponent('surface-scatter', componentDefinition);
  AFRAME.registerComponent('ar-surface-scatter', componentDefinition);
}

// Auto-register immediately if AFRAME is already on window
if (typeof window !== 'undefined' && window.AFRAME) {
  registerSurfaceScatterComponent();
}
