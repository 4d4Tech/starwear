/**
 * shapeModifierEngine.js
 *
 * Universal Shape Geometry Modifiers for Star weAR Studio:
 * 1. Round Beveled Edges for ANY shape geometry:
 *    - Analytical RoundedBoxGeometry for Box / Cube
 *    - Analytical G1-tangent Circular Fillet LatheGeometry for Cylinder, Cone, Ring
 *    - Analytical Rounded-Corner Beveled ExtrudeGeometry for Plane
 *    - Universal Exact Topological Round-Bevel Engine (Rational Quadratic Bezier
 *      circular-arc edge fillets + Spherical corner patches + Dual-Tone material groups)
 *      for Polyhedra (Icosahedron, Dodecahedron, Tetrahedron), Pyramids, Prisms,
 *      Custom Topologies, and Vector/Lathe/Sweep/Carve meshes.
 *
 * 2. Universal Volumetric Inflate Controls for ANY shape geometry:
 *    - Analytical Watertight 2D-to-3D Double-Sided Pillow Generators for Plane & Ring
 *    - Universal 3D Conforming Subdivision + Crease-Distance Geodesic Field +
 *      Curvature Profile Displacement + Volume-Preserving Taubin Smoothing for
 *      Box, Sphere, Cylinder, Cone, Torus, TorusKnot, Capsule, Polyhedra, SVG,
 *      Vector Extrude/Revolve/Sweep/Carve, and Custom Topology meshes.
 */

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  INFLATION_PROFILES,
  INFLATION_PROFILE_MAP,
  hasNaNPositions
} from './inflationEngine.js';

export const DEFAULT_ROUND_BEVEL_PARAMS = {
  roundBevelEnabled: false,
  roundBevelRadius: 0.08,
  roundBevelSegments: 4,
  roundBevelThickness: 0.06,
  roundBevelAngleThreshold: 20
};

export const DEFAULT_SHAPE_INFLATE_PARAMS = {
  shapeInflateEnabled: false,
  inflateAmount: 0.18,
  inflateProfile: 'elliptic',
  inflateSmoothPasses: 2,
  inflateResolution: 16,
  inflateEdgePuff: 0.25,
  inflateSymmetric: true,
  inflateRimDepth: 0.0
};

// ============================================================================
// INTERNAL VECTOR & MATH HELPERS
// ============================================================================

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function getProfileEval(profileKey) {
  const key = String(profileKey || 'elliptic').toLowerCase();
  const found =
    INFLATION_PROFILE_MAP[key] ||
    (Array.isArray(INFLATION_PROFILES) ? INFLATION_PROFILES.find((p) => p.id === key) : null) ||
    INFLATION_PROFILES[0];
  return found && typeof found.eval === 'function'
    ? found.eval
    : (u) => Math.sqrt(Math.max(0, 1 - (1 - u) * (1 - u)));
}

function rationalQuadBezier(p0, pCtrl, p1, w, t) {
  const omt = 1 - t;
  const b0 = omt * omt;
  const b1 = 2 * omt * t * w;
  const b2 = t * t;
  const denom = b0 + b1 + b2 || 1;
  return new THREE.Vector3(
    (b0 * p0.x + b1 * pCtrl.x + b2 * p1.x) / denom,
    (b0 * p0.y + b1 * pCtrl.y + b2 * p1.y) / denom,
    (b0 * p0.z + b1 * pCtrl.z + b2 * p1.z) / denom
  );
}

function computeTriNormal(v0, v1, v2) {
  const ax = v1.x - v0.x, ay = v1.y - v0.y, az = v1.z - v0.z;
  const bx = v2.x - v0.x, by = v2.y - v0.y, bz = v2.z - v0.z;
  const nx = ay * bz - az * by;
  const ny = az * bx - ax * bz;
  const nz = ax * by - ay * bx;
  const len = Math.hypot(nx, ny, nz);
  if (len < 1e-10) return new THREE.Vector3(0, 1, 0);
  return new THREE.Vector3(nx / len, ny / len, nz / len);
}

function computeSphericalUV(x, y, z, bb) {
  const cx = bb ? (bb.min.x + bb.max.x) * 0.5 : 0;
  const cy = bb ? (bb.min.y + bb.max.y) * 0.5 : 0;
  const cz = bb ? (bb.min.z + bb.max.z) * 0.5 : 0;
  const dx = x - cx;
  const dy = y - cy;
  const dz = z - cz;
  const r = Math.hypot(dx, dy, dz) || 1;
  const u = 0.5 + Math.atan2(dz, dx) / (2 * Math.PI);
  const v = 0.5 + Math.asin(clamp(dy / r, -1, 1)) / Math.PI;
  return [u, v];
}

// ============================================================================
// PART 1: ANALYTICAL ROUND BEVEL PRIMITIVE GENERATORS
// ============================================================================

/**
 * Analytical Rounded Cube / Box via Three.js RoundedBoxGeometry.
 */
export function createRoundedBoxGeometry(p = {}, bevelRadius = 0.08, bevelSegments = 4) {
  const width = Math.max(0.02, Number(p.width ?? 1) || 1);
  const height = Math.max(0.02, Number(p.height ?? 1) || 1);
  const depth = Math.max(0.02, Number(p.depth ?? 1) || 1);
  const maxRadius = Math.min(width, height, depth) * 0.49;
  const radius = clamp(Number(bevelRadius) || 0.08, 0.002, maxRadius);
  const segments = clamp(Math.round(Number(bevelSegments) || 4), 1, 10);

  const geom = new RoundedBoxGeometry(width, height, depth, segments, radius);
  geom.userData = { ...(geom.userData || {}), _preserveNormals: true };
  return geom;
}

/**
 * Analytical G1-Tangent Circular Fillet Cylinder / Frustum / Cone via LatheGeometry.
 * Supports independent radiusTop, radiusBottom (including radiusTop = 0 for a smooth rounded-tip Cone!).
 */
export function createRoundedCylinderGeometry(p = {}, bevelRadius = 0.08, bevelSegments = 4) {
  const rTop = Math.max(0, Number(p.radiusTop !== undefined ? p.radiusTop : 0.5));
  const rBot = Math.max(0.01, Number(p.radiusBottom !== undefined ? p.radiusBottom : 0.5));
  const height = Math.max(0.02, Number(p.height ?? 1.2) || 1.2);
  const radialSegments = Math.max(12, Math.round(Number(p.radialSegments ?? 32) || 32));
  const segs = clamp(Math.round(Number(bevelSegments) || 4), 1, 12);
  const reqR = Math.max(0.002, Number(bevelRadius) || 0.08);

  const hh = height * 0.5;
  const dr = rTop - rBot;
  const slantLen = Math.hypot(dr, height);
  // Outward unit normal to side wall in (r, y) plane
  const nSideR = height / slantLen;
  const nSideY = -dr / slantLen;
  const thetaSide = Math.atan2(nSideY, nSideR);

  // Bottom rim fillet (between bottom cap normal (0, -1) at -PI/2 and side wall at thetaSide)
  const alphaBot = (thetaSide + Math.PI * 0.5) * 0.5;
  const tanAlphaBot = Math.max(0.05, Math.tan(alphaBot));
  const maxRBot = Math.min(
    hh * 0.9,
    (rBot * 0.92) / tanAlphaBot,
    (slantLen * 0.45) / tanAlphaBot
  );
  const rFilletBot = clamp(reqR, 0.001, Math.max(0.001, maxRBot));
  const tBot = rFilletBot * tanAlphaBot;
  const cxBot = rBot - tBot;
  const cyBot = -hh + rFilletBot;

  const pts = [];
  // 1. Bottom center
  pts.push(new THREE.Vector2(0, -hh));

  // 2. Bottom fillet arc: angle from -PI/2 to thetaSide
  for (let i = 0; i <= segs; i++) {
    const phi = -Math.PI * 0.5 + (thetaSide + Math.PI * 0.5) * (i / segs);
    const pr = Math.max(0, cxBot + rFilletBot * Math.cos(phi));
    const py = cyBot + rFilletBot * Math.sin(phi);
    pts.push(new THREE.Vector2(pr, py));
  }

  // 3. Top fillet arc (either flat-cap cylinder rim OR spherical-cap cone apex)
  if (rTop > 1e-3) {
    const alphaTop = (Math.PI * 0.5 - thetaSide) * 0.5;
    const tanAlphaTop = Math.max(0.05, Math.tan(alphaTop));
    const maxRTop = Math.min(
      hh * 0.9,
      (rTop * 0.92) / tanAlphaTop,
      ((slantLen - tBot) * 0.9) / tanAlphaTop
    );
    const rFilletTop = clamp(reqR, 0.001, Math.max(0.001, maxRTop));
    const tTop = rFilletTop * tanAlphaTop;
    const cxTop = rTop - tTop;
    const cyTop = hh - rFilletTop;

    for (let i = 0; i <= segs; i++) {
      const phi = thetaSide + (Math.PI * 0.5 - thetaSide) * (i / segs);
      const pr = Math.max(0, cxTop + rFilletTop * Math.cos(phi));
      const py = cyTop + rFilletTop * Math.sin(phi);
      pts.push(new THREE.Vector2(pr, py));
    }
    pts.push(new THREE.Vector2(0, hh));
  } else {
    // Pointed cone: G1-tangent spherical apex cap
    const sinTheta = Math.max(0.05, Math.sin(thetaSide));
    const cosTheta = Math.max(0.05, Math.cos(thetaSide));
    // Distance along slant from apex (0, hh) to tangent point is R_apex * cos(theta) / sin(theta)
    const remainingSlant = Math.max(0.01, slantLen - tBot);
    const maxRApex = Math.min(
      rBot * 0.65,
      (remainingSlant * 0.85 * sinTheta) / cosTheta
    );
    const rApex = clamp(reqR, 0.001, Math.max(0.001, maxRApex));
    const cyApex = hh - rApex / sinTheta;

    for (let i = 0; i <= segs; i++) {
      const phi = thetaSide + (Math.PI * 0.5 - thetaSide) * (i / segs);
      const pr = i === segs ? 0 : Math.max(0, rApex * Math.cos(phi));
      const py = cyApex + rApex * Math.sin(phi);
      pts.push(new THREE.Vector2(pr, py));
    }
  }

  // Deduplicate near-identical consecutive points so LatheGeometry normals stay clean
  const cleanPts = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const prev = cleanPts[cleanPts.length - 1];
    if (prev.distanceTo(pts[i]) > 1e-5) {
      cleanPts.push(pts[i]);
    }
  }

  const geom = new THREE.LatheGeometry(cleanPts, radialSegments);
  geom.userData = { ...(geom.userData || {}), _preserveNormals: true };
  return geom;
}

/**
 * Analytical Rounded Cone / Pyramid.
 * Uses LatheGeometry for smooth circular cones (>= 12 radial segments) and
 * Polyhedral Round Bevel for faceted pyramids (< 12 radial segments).
 */
export function createRoundedConeGeometry(p = {}, bevelRadius = 0.08, bevelSegments = 4) {
  const radius = Math.max(0.02, Number(p.radius ?? 0.6) || 0.6);
  const height = Math.max(0.02, Number(p.height ?? 1.3) || 1.3);
  const radialSegments = Math.max(3, Math.round(Number(p.radialSegments ?? 32) || 32));

  if (radialSegments < 12) {
    const baseCone = new THREE.ConeGeometry(radius, height, radialSegments);
    const beveled = applyPolyhedralRoundBevel(baseCone, {
      bevelRadius,
      bevelSegments,
      angleThresholdDeg: 18
    });
    baseCone.dispose();
    return beveled;
  }

  return createRoundedCylinderGeometry(
    { radiusTop: 0, radiusBottom: radius, height, radialSegments },
    bevelRadius,
    bevelSegments
  );
}

/**
 * Analytical Rounded-Corner 3D Beveled Plane / Card / Plaque.
 */
export function createRoundedPlaneGeometry(
  p = {},
  bevelRadius = 0.08,
  bevelSegments = 4,
  bevelThickness = 0.06
) {
  const width = Math.max(0.05, Number(p.width ?? 2.5) || 2.5);
  const height = Math.max(0.05, Number(p.height ?? 2.5) || 2.5);
  const segs = clamp(Math.round(Number(bevelSegments) || 4), 1, 10);

  const bSize = clamp(Number(bevelRadius) * 0.45 || 0.04, 0.003, Math.min(width, height) * 0.24);
  const bThick = clamp(Number(bevelThickness ?? bevelRadius) || 0.04, 0.003, Math.min(width, height) * 0.28);
  const innerW = Math.max(0.02, width - bSize * 2);
  const innerH = Math.max(0.02, height - bSize * 2);
  const cornerR = clamp(Number(bevelRadius) || 0.08, 0.002, Math.min(innerW, innerH) * 0.48);

  const hw = innerW * 0.5;
  const hh = innerH * 0.5;

  const shape = new THREE.Shape();
  shape.moveTo(-hw + cornerR, -hh);
  shape.lineTo(hw - cornerR, -hh);
  shape.absarc(hw - cornerR, -hh + cornerR, cornerR, -Math.PI * 0.5, 0, false);
  shape.lineTo(hw, hh - cornerR);
  shape.absarc(hw - cornerR, hh - cornerR, cornerR, 0, Math.PI * 0.5, false);
  shape.lineTo(-hw + cornerR, hh);
  shape.absarc(-hw + cornerR, hh - cornerR, cornerR, Math.PI * 0.5, Math.PI, false);
  shape.lineTo(-hw, -hh + cornerR);
  shape.absarc(-hw + cornerR, -hh + cornerR, cornerR, Math.PI, Math.PI * 1.5, false);

  const coreDepth = Math.max(0.004, bThick * 0.25);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: coreDepth,
    bevelEnabled: true,
    bevelThickness: bThick,
    bevelSize: bSize,
    bevelSegments: segs,
    curveSegments: Math.max(12, segs * 4),
    steps: 1
  });
  geom.center();
  geom.computeVertexNormals();
  return geom;
}

/**
 * Analytical Rounded-Bevel Ring / Flat Disc Washer (in XY plane matching THREE.RingGeometry).
 */
export function createRoundedRingGeometry(
  p = {},
  bevelRadius = 0.08,
  bevelSegments = 4,
  bevelThickness = 0.06
) {
  const rawInner = Math.max(0.01, Number(p.innerRadius ?? 0.35) || 0.35);
  const rawOuter = Math.max(rawInner + 0.04, Number(p.outerRadius ?? 0.85) || 0.85);
  const thetaSegments = Math.max(12, Math.round(Number(p.thetaSegments ?? 32) || 32));
  const segs = clamp(Math.round(Number(bevelSegments) || 4), 1, 10);

  const ringW = rawOuter - rawInner;
  const halfH = Math.max(0.008, Number(bevelThickness ?? bevelRadius) || 0.05);
  const R = clamp(Number(bevelRadius) || 0.05, 0.002, Math.min(ringW * 0.48, halfH * 0.98));

  const rIn = rawInner;
  const rOut = rawOuter;

  // Build closed CCW cross-section loop in (r, y) plane so outward normals point cleanly out
  const pts = [];
  // 1. Bottom-inner corner: center (rIn + R, -halfH + R), angle PI -> 1.5*PI
  for (let i = 0; i <= segs; i++) {
    const phi = Math.PI + (Math.PI * 0.5) * (i / segs);
    pts.push(new THREE.Vector2(rIn + R + R * Math.cos(phi), -halfH + R + R * Math.sin(phi)));
  }
  // 2. Bottom-outer corner: center (rOut - R, -halfH + R), angle -0.5*PI -> 0
  for (let i = 0; i <= segs; i++) {
    const phi = -Math.PI * 0.5 + (Math.PI * 0.5) * (i / segs);
    pts.push(new THREE.Vector2(rOut - R + R * Math.cos(phi), -halfH + R + R * Math.sin(phi)));
  }
  // 3. Top-outer corner: center (rOut - R, halfH - R), angle 0 -> 0.5*PI
  for (let i = 0; i <= segs; i++) {
    const phi = (Math.PI * 0.5) * (i / segs);
    pts.push(new THREE.Vector2(rOut - R + R * Math.cos(phi), halfH - R + R * Math.sin(phi)));
  }
  // 4. Top-inner corner: center (rIn + R, halfH - R), angle 0.5*PI -> PI
  for (let i = 0; i <= segs; i++) {
    const phi = Math.PI * 0.5 + (Math.PI * 0.5) * (i / segs);
    pts.push(new THREE.Vector2(rIn + R + R * Math.cos(phi), halfH - R + R * Math.sin(phi)));
  }
  // Close loop back to first point
  pts.push(pts[0].clone());

  const cleanPts = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    if (cleanPts[cleanPts.length - 1].distanceTo(pts[i]) > 1e-5) {
      cleanPts.push(pts[i]);
    }
  }
  if (cleanPts[cleanPts.length - 1].distanceTo(cleanPts[0]) > 1e-5) {
    cleanPts.push(cleanPts[0].clone());
  }

  const geom = new THREE.LatheGeometry(cleanPts, thetaSegments);
  // Rotate from XZ (around Y) to XY (around Z) to match THREE.RingGeometry orientation
  geom.rotateX(Math.PI * 0.5);
  geom.userData = { ...(geom.userData || {}), _preserveNormals: true };
  return geom;
}

// ============================================================================
// PART 2: UNIVERSAL POLYHEDRAL EXACT ROUND-BEVEL ENGINE
// ============================================================================

/**
 * Welds a BufferGeometry and merges connected coplanar triangles into clean
 * maximal planar N-gon faces (triangles, quads, pentagons, hexagons, etc.).
 */
function extractPolygonalMesh(geometry) {
  const posAttr = geometry.attributes.position;
  if (!posAttr || posAttr.count < 3) return null;

  // 1. Spatial vertex weld
  const verts = [];
  const rawToVert = new Int32Array(posAttr.count);
  const grid = new Map();
  const tol = 1e-4;
  const invTol = 1 / tol;

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const gx = Math.round(x * invTol);
    const gy = Math.round(y * invTol);
    const gz = Math.round(z * invTol);

    let match = -1;
    // Check 3x3x3 neighbor cells to avoid boundary quantization misses
    outer: for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const list = grid.get(`${gx + dx}_${gy + dy}_${gz + dz}`);
          if (!list) continue;
          for (let k = 0; k < list.length; k++) {
            const idx = list[k];
            const v = verts[idx];
            if (Math.abs(v.x - x) <= tol && Math.abs(v.y - y) <= tol && Math.abs(v.z - z) <= tol) {
              match = idx;
              break outer;
            }
          }
        }
      }
    }

    if (match !== -1) {
      rawToVert[i] = match;
    } else {
      const idx = verts.length;
      verts.push(new THREE.Vector3(x, y, z));
      rawToVert[i] = idx;
      const key = `${gx}_${gy}_${gz}`;
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(idx);
    }
  }

  // 2. Extract non-degenerate triangles
  const tris = [];
  const indexAttr = geometry.index;
  if (indexAttr) {
    for (let i = 0; i < indexAttr.count; i += 3) {
      const a = rawToVert[indexAttr.getX(i)];
      const b = rawToVert[indexAttr.getX(i + 1)];
      const c = rawToVert[indexAttr.getX(i + 2)];
      if (a !== b && b !== c && c !== a) tris.push([a, b, c]);
    }
  } else {
    for (let i = 0; i < posAttr.count; i += 3) {
      const a = rawToVert[i];
      const b = rawToVert[i + 1];
      const c = rawToVert[i + 2];
      if (a !== b && b !== c && c !== a) tris.push([a, b, c]);
    }
  }

  if (tris.length === 0) return null;

  const triNormals = tris.map(([a, b, c]) => computeTriNormal(verts[a], verts[b], verts[c]));

  // 3. Build undirected edge -> triangle adjacency
  const edgeToTris = new Map();
  const uKey = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);
  tris.forEach(([a, b, c], tIdx) => {
    const pairs = [[a, b], [b, c], [c, a]];
    for (const [u, v] of pairs) {
      const k = uKey(u, v);
      if (!edgeToTris.has(k)) edgeToTris.set(k, []);
      edgeToTris.get(k).push(tIdx);
    }
  });

  // 4. Connected coplanar component flood-fill
  const visited = new Uint8Array(tris.length);
  const faces = [];

  for (let start = 0; start < tris.length; start++) {
    if (visited[start]) continue;
    const comp = [start];
    visited[start] = 1;
    const refNormal = triNormals[start];
    const queue = [start];

    while (queue.length > 0) {
      const cur = queue.shift();
      const [a, b, c] = tris[cur];
      const pairs = [[a, b], [b, c], [c, a]];
      for (const [u, v] of pairs) {
        const neighbors = edgeToTris.get(uKey(u, v)) || [];
        for (const nb of neighbors) {
          if (visited[nb]) continue;
          if (triNormals[nb].dot(refNormal) > 0.9985) {
            visited[nb] = 1;
            comp.push(nb);
            queue.push(nb);
          }
        }
      }
    }

    if (comp.length === 1) {
      faces.push({ indices: [...tris[start]], normal: refNormal.clone() });
      continue;
    }

    // Cancel internal directed edges to find outer boundary loop
    const dirEdgeCount = new Map();
    const dirEdgeList = [];
    for (const tIdx of comp) {
      const [a, b, c] = tris[tIdx];
      const edges = [[a, b], [b, c], [c, a]];
      for (const [u, v] of edges) {
        const k = `${u}_${v}`;
        dirEdgeCount.set(k, (dirEdgeCount.get(k) || 0) + 1);
        dirEdgeList.push([u, v]);
      }
    }

    const boundaryNext = new Map();
    let manifoldBoundary = true;
    for (const [u, v] of dirEdgeList) {
      const rev = dirEdgeCount.get(`${v}_${u}`) || 0;
      const fwd = dirEdgeCount.get(`${u}_${v}`) || 0;
      if (fwd > rev) {
        if (boundaryNext.has(u)) {
          manifoldBoundary = false;
          break;
        }
        boundaryNext.set(u, v);
      }
    }

    let mergedLoop = null;
    if (manifoldBoundary && boundaryNext.size >= 3) {
      const firstU = boundaryNext.keys().next().value;
      const loop = [];
      let curr = firstU;
      let safety = 0;
      while (curr !== undefined && safety <= boundaryNext.size + 1) {
        loop.push(curr);
        curr = boundaryNext.get(curr);
        safety++;
        if (curr === firstU) break;
      }
      if (curr === firstU && loop.length === boundaryNext.size && loop.length >= 3) {
        mergedLoop = loop;
      }
    }

    if (mergedLoop) {
      faces.push({ indices: mergedLoop, normal: refNormal.clone() });
    } else {
      // Fallback: preserve individual triangles for faces with holes or complex boundaries
      for (const tIdx of comp) {
        faces.push({ indices: [...tris[tIdx]], normal: triNormals[tIdx].clone() });
      }
    }
  }

  // 5. Remove purely collinear intermediate boundary vertices (e.g., on subdivided boxes)
  // that only belong to 2 faces and sit straight on an edge
  const vertFaceCount = new Int32Array(verts.length);
  faces.forEach((f) => {
    f.indices.forEach((vIdx) => { vertFaceCount[vIdx]++; });
  });

  faces.forEach((f) => {
    if (f.indices.length <= 3) return;
    const cleaned = [];
    const n = f.indices.length;
    for (let i = 0; i < n; i++) {
      const prev = f.indices[(i - 1 + n) % n];
      const curr = f.indices[i];
      const next = f.indices[(i + 1) % n];
      if (vertFaceCount[curr] <= 2) {
        const d1 = new THREE.Vector3().subVectors(verts[curr], verts[prev]).normalize();
        const d2 = new THREE.Vector3().subVectors(verts[next], verts[curr]).normalize();
        if (d1.dot(d2) > 0.9995) {
          continue; // Collinear subdivision vertex on straight edge
        }
      }
      cleaned.push(curr);
    }
    if (cleaned.length >= 3) {
      f.indices = cleaned;
    }
  });

  return { verts, faces };
}

/**
 * Fast selective crease-rounding fallback for very high-polygon meshes (> 1200 faces)
 * such as Marching Cubes vectorCarve or high-detail sculpted meshes.
 */
function applyCreaseSmoothBevelFallback(geometry, bevelRadius, bevelSegments, angleThresholdDeg = 20) {
  const geom = geometry.clone();
  const posAttr = geom.attributes.position;
  if (!posAttr || posAttr.count < 3) return geom;

  // Build spatial vertex mapping
  const spatialVerts = [];
  const rawToSpatial = new Int32Array(posAttr.count);
  const spatialToRaw = [];
  const grid = new Map();
  const tol = 1e-4;
  const invTol = 1 / tol;

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i), y = posAttr.getY(i), z = posAttr.getZ(i);
    const key = `${Math.round(x * invTol)}_${Math.round(y * invTol)}_${Math.round(z * invTol)}`;
    let sIdx = -1;
    const list = grid.get(key);
    if (list) {
      for (const cand of list) {
        const sv = spatialVerts[cand];
        if (Math.abs(sv.x - x) <= tol && Math.abs(sv.y - y) <= tol && Math.abs(sv.z - z) <= tol) {
          sIdx = cand;
          break;
        }
      }
    }
    if (sIdx === -1) {
      sIdx = spatialVerts.length;
      spatialVerts.push(new THREE.Vector3(x, y, z));
      spatialToRaw.push([i]);
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(sIdx);
    } else {
      spatialToRaw[sIdx].push(i);
    }
    rawToSpatial[i] = sIdx;
  }

  const tris = [];
  const idxAttr = geom.index;
  if (idxAttr) {
    for (let i = 0; i < idxAttr.count; i += 3) {
      tris.push([rawToSpatial[idxAttr.getX(i)], rawToSpatial[idxAttr.getX(i + 1)], rawToSpatial[idxAttr.getX(i + 2)]]);
    }
  } else {
    for (let i = 0; i < posAttr.count; i += 3) {
      tris.push([rawToSpatial[i], rawToSpatial[i + 1], rawToSpatial[i + 2]]);
    }
  }

  const S = spatialVerts.length;
  const neighbors = Array.from({ length: S }, () => new Set());
  const edgeTris = new Map();
  const uKey = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);
  const triNorms = tris.map(([a, b, c]) => computeTriNormal(spatialVerts[a], spatialVerts[b], spatialVerts[c]));

  tris.forEach(([a, b, c], tIdx) => {
    neighbors[a].add(b); neighbors[a].add(c);
    neighbors[b].add(a); neighbors[b].add(c);
    neighbors[c].add(a); neighbors[c].add(b);
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const k = uKey(u, v);
      if (!edgeTris.has(k)) edgeTris.set(k, []);
      edgeTris.get(k).push(tIdx);
    }
  });

  const cosThresh = Math.cos((angleThresholdDeg * Math.PI) / 180);
  const weight = new Float32Array(S);
  edgeTris.forEach((tList, k) => {
    if (tList.length === 2) {
      if (triNorms[tList[0]].dot(triNorms[tList[1]]) < cosThresh) {
        const [a, b] = k.split('_').map(Number);
        weight[a] = 1.0;
        weight[b] = 1.0;
      }
    }
  });

  // Spread influence by 1-ring around sharp creases
  const nextWeight = new Float32Array(weight);
  for (let s = 0; s < S; s++) {
    if (weight[s] > 0.5) {
      neighbors[s].forEach((nb) => {
        if (nextWeight[nb] < 0.45) nextWeight[nb] = 0.45;
      });
    }
  }

  const passes = clamp(Math.round(bevelSegments) + 1, 2, 8);
  const strength = clamp(bevelRadius * 4.5, 0.15, 0.7);
  for (let pass = 0; pass < passes; pass++) {
    const nextPos = spatialVerts.map((v) => v.clone());
    for (let s = 0; s < S; s++) {
      const w = nextWeight[s] * strength;
      if (w <= 0.001 || neighbors[s].size === 0) continue;
      let ax = 0, ay = 0, az = 0;
      neighbors[s].forEach((nb) => {
        ax += spatialVerts[nb].x;
        ay += spatialVerts[nb].y;
        az += spatialVerts[nb].z;
      });
      const inv = 1 / neighbors[s].size;
      nextPos[s].x = spatialVerts[s].x * (1 - w) + ax * inv * w;
      nextPos[s].y = spatialVerts[s].y * (1 - w) + ay * inv * w;
      nextPos[s].z = spatialVerts[s].z * (1 - w) + az * inv * w;
    }
    for (let s = 0; s < S; s++) spatialVerts[s].copy(nextPos[s]);
  }

  for (let s = 0; s < S; s++) {
    const sv = spatialVerts[s];
    for (const rIdx of spatialToRaw[s]) {
      posAttr.setXYZ(rIdx, sv.x, sv.y, sv.z);
    }
  }
  posAttr.needsUpdate = true;
  geom.computeVertexNormals();
  return geom;
}

/**
 * Universal Exact Topological Round-Bevel Engine for ANY closed/polygonal 3D mesh.
 * Produces:
 * - Material Group 0: Original flat inset faces with crisp flat normals
 * - Material Group 1: Multi-segment exact circular-arc edge fillets (Rational Quadratic Bezier)
 *   + spherical corner dome patches with analytical smooth G1-continuous normals!
 */
export function applyPolyhedralRoundBevel(geometry, options = {}) {
  if (!geometry || !geometry.attributes || !geometry.attributes.position) return geometry;

  const bevelRadius = Math.max(0.002, Number(options.bevelRadius ?? options.roundBevelRadius ?? 0.08));
  const bevelSegments = clamp(Math.round(Number(options.bevelSegments ?? options.roundBevelSegments ?? 4)), 1, 8);
  const angleThresholdDeg = clamp(Number(options.angleThresholdDeg ?? options.roundBevelAngleThreshold ?? 20), 5, 85);

  const poly = extractPolygonalMesh(geometry);
  if (!poly || poly.faces.length === 0) return geometry;

  const { verts, faces } = poly;

  // High-poly guard: use fast selective crease-smoothing bevel for dense organic/lathe/carve meshes
  if (faces.length > 450) {
    return applyCreaseSmoothBevelFallback(geometry, bevelRadius, bevelSegments, angleThresholdDeg);
  }

  const uKey = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);
  const cosThresh = Math.cos((angleThresholdDeg * Math.PI) / 180);

  // 1. Map undirected edges to incident faces & directed edge lookup
  // edgeInfo: key -> { u, v, entries: [{ fIdx, from, to }] }
  const edgeMap = new Map();
  const dirEdgeToFace = new Map(); // "u_v" -> fIdx

  faces.forEach((face, fIdx) => {
    const idxs = face.indices;
    const k = idxs.length;
    for (let i = 0; i < k; i++) {
      const a = idxs[i];
      const b = idxs[(i + 1) % k];
      dirEdgeToFace.set(`${a}_${b}`, fIdx);
      const ek = uKey(a, b);
      if (!edgeMap.has(ek)) {
        edgeMap.set(ek, { a: Math.min(a, b), b: Math.max(a, b), entries: [] });
      }
      edgeMap.get(ek).entries.push({ fIdx, from: a, to: b });
    }
  });

  // 2. Identify sharp edges
  const sharpEdgeSet = new Set();
  const sharpEdges = [];
  edgeMap.forEach((info, ek) => {
    if (info.entries.length === 2) {
      const f1 = faces[info.entries[0].fIdx];
      const f2 = faces[info.entries[1].fIdx];
      const dot = f1.normal.dot(f2.normal);
      if (dot < cosThresh) {
        sharpEdgeSet.add(ek);
        sharpEdges.push(info);
      }
    }
  });

  // If mesh has no sharp edges (e.g. high-res smooth sphere/torus/capsule), return unchanged
  if (sharpEdges.length === 0) {
    return geometry;
  }

  // Guard against exploding triangle count on dense meshes with hundreds of sharp ridges
  if (sharpEdges.length > 500) {
    return applyCreaseSmoothBevelFallback(geometry, bevelRadius, bevelSegments, angleThresholdDeg);
  }

  // 3. Compute safe maximum bevel radius per vertex so faces never invert or self-intersect
  const minEdgeLenAtVert = new Float32Array(verts.length).fill(Infinity);
  edgeMap.forEach((info) => {
    const len = verts[info.a].distanceTo(verts[info.b]);
    if (len < minEdgeLenAtVert[info.a]) minEdgeLenAtVert[info.a] = len;
    if (len < minEdgeLenAtVert[info.b]) minEdgeLenAtVert[info.b] = len;
  });

  // Compute bounding box for fallback spherical UV generation
  geometry.computeBoundingBox();
  const bb = geometry.boundingBox;

  // 4. Compute inset vertex P_{fIdx, vIdx} for every corner of every face
  // Map key: `${fIdx}_${vIdx}` -> THREE.Vector3
  const insetPointMap = new Map();
  const faceCentroids = faces.map((face) => {
    const c = new THREE.Vector3();
    face.indices.forEach((vi) => c.add(verts[vi]));
    c.divideScalar(face.indices.length || 1);
    return c;
  });

  faces.forEach((face, fIdx) => {
    const idxs = face.indices;
    const k = idxs.length;
    const N = face.normal;
    const C = faceCentroids[fIdx];

    // Estimate face inradius (min distance from centroid to edges) so inset never passes face center
    let minDistToCentroid = Infinity;
    for (let i = 0; i < k; i++) {
      const pA = verts[idxs[i]];
      const pB = verts[idxs[(i + 1) % k]];
      const mid = new THREE.Vector3().addVectors(pA, pB).multiplyScalar(0.5);
      const d = mid.distanceTo(C);
      if (d < minDistToCentroid) minDistToCentroid = d;
    }

    for (let i = 0; i < k; i++) {
      const vPrevIdx = idxs[(i - 1 + k) % k];
      const vIdx = idxs[i];
      const vNextIdx = idxs[(i + 1) % k];

      const v = verts[vIdx];
      const vPrev = verts[vPrevIdx];
      const vNext = verts[vNextIdx];

      const isPrevSharp = sharpEdgeSet.has(uKey(vPrevIdx, vIdx));
      const isNextSharp = sharpEdgeSet.has(uKey(vIdx, vNextIdx));

      if (!isPrevSharp && !isNextSharp) {
        insetPointMap.set(`${fIdx}_${vIdx}`, v.clone());
        continue;
      }

      const lenPrev = vPrev.distanceTo(v);
      const lenNext = vNext.distanceTo(v);
      const maxLocalB = Math.min(
        minEdgeLenAtVert[vIdx] * 0.36,
        Math.min(lenPrev, lenNext) * 0.38,
        minDistToCentroid * 0.82
      );
      const b = clamp(bevelRadius, 0.001, Math.max(0.001, maxLocalB));

      const uPrev = new THREE.Vector3().subVectors(vPrev, v).normalize();
      const uNext = new THREE.Vector3().subVectors(vNext, v).normalize();

      // Inward perpendiculars in the face plane (CCW around N):
      const inPrev = new THREE.Vector3().crossVectors(uPrev, N);
      if (inPrev.lengthSq() > 1e-10) inPrev.normalize();
      const inNext = new THREE.Vector3().crossVectors(N, uNext);
      if (inNext.lengthSq() > 1e-10) inNext.normalize();

      let insetPt;
      if (isPrevSharp && isNextSharp) {
        const miter = new THREE.Vector3().addVectors(inPrev, inNext);
        const denom = miter.dot(inPrev);
        if (denom > 0.25) {
          const offset = miter.multiplyScalar(b / denom);
          const maxOffset = Math.min(lenPrev, lenNext) * 0.44;
          if (offset.length() > maxOffset) offset.setLength(maxOffset);
          insetPt = v.clone().add(offset);
        } else {
          // Acute corner fallback: pull toward centroid
          const toC = new THREE.Vector3().subVectors(C, v);
          const distC = toC.length();
          insetPt = v.clone().add(toC.normalize().multiplyScalar(Math.min(b, distC * 0.45)));
        }
      } else if (isPrevSharp) {
        const cosA = Math.max(0.35, uNext.dot(inPrev));
        const shift = Math.min(b / cosA, lenNext * 0.42);
        insetPt = v.clone().addScaledVector(uNext, shift);
      } else {
        const cosA = Math.max(0.35, uPrev.dot(inNext));
        const shift = Math.min(b / cosA, lenPrev * 0.42);
        insetPt = v.clone().addScaledVector(uPrev, shift);
      }

      insetPointMap.set(`${fIdx}_${vIdx}`, insetPt);
    }
  });

  // Output vertex buffers partitioned by material group (0 = flat faces, 1 = rounded bevels & corners)
  const capPos = [];
  const capNorm = [];
  const capUv = [];

  const bevPos = [];
  const bevNorm = [];
  const bevUv = [];

  const pushTri = (posArr, normArr, uvArr, p0, p1, p2, n0, n1, n2) => {
    // Reject degenerate zero-area triangles
    const e1x = p1.x - p0.x, e1y = p1.y - p0.y, e1z = p1.z - p0.z;
    const e2x = p2.x - p0.x, e2y = p2.y - p0.y, e2z = p2.z - p0.z;
    const cx = e1y * e2z - e1z * e2y;
    const cy = e1z * e2x - e1x * e2z;
    const cz = e1x * e2y - e1y * e2x;
    if (cx * cx + cy * cy + cz * cz < 1e-14) return;

    posArr.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
    normArr.push(n0.x, n0.y, n0.z, n1.x, n1.y, n1.z, n2.x, n2.y, n2.z);
    const uv0 = computeSphericalUV(p0.x, p0.y, p0.z, bb);
    const uv1 = computeSphericalUV(p1.x, p1.y, p1.z, bb);
    const uv2 = computeSphericalUV(p2.x, p2.y, p2.z, bb);
    uvArr.push(uv0[0], uv0[1], uv1[0], uv1[1], uv2[0], uv2[1]);
  };

  // 5. Emit Group 0: Flat Inset Faces
  faces.forEach((face, fIdx) => {
    const idxs = face.indices;
    const pts = idxs.map((vi) => insetPointMap.get(`${fIdx}_${vi}`));
    const N = face.normal;
    if (pts.length === 3) {
      pushTri(capPos, capNorm, capUv, pts[0], pts[1], pts[2], N, N, N);
    } else if (pts.length === 4) {
      pushTri(capPos, capNorm, capUv, pts[0], pts[1], pts[2], N, N, N);
      pushTri(capPos, capNorm, capUv, pts[0], pts[2], pts[3], N, N, N);
    } else {
      // Centroid fan keeps symmetric polygons (pentagons, hexagons) cleanly triangulated
      const center = new THREE.Vector3();
      pts.forEach((pt) => center.add(pt));
      center.divideScalar(pts.length);
      for (let i = 0; i < pts.length; i++) {
        pushTri(capPos, capNorm, capUv, center, pts[i], pts[(i + 1) % pts.length], N, N, N);
      }
    }
  });

  // 6. Emit Group 1A: Exact Circular-Arc Edge Fillet Strips
  // Cache edge arcs keyed by `${f1}_${f2}_${vIdx}` so corner patches share exact boundary vertices!
  const arcCache = new Map();
  const S = bevelSegments;

  sharpEdges.forEach((info) => {
    const e0 = info.entries[0];
    const e1 = info.entries[1];
    const f1Idx = e0.fIdx;
    const f2Idx = e1.fIdx;
    const u = e0.from;
    const v = e0.to;

    const N1 = faces[f1Idx].normal;
    const N2 = faces[f2Idx].normal;
    const cosTheta = clamp(N1.dot(N2), -0.95, 0.999);
    const w = Math.sqrt(Math.max(0.05, (1 + cosTheta) * 0.5));

    const p1u = insetPointMap.get(`${f1Idx}_${u}`);
    const p2u = insetPointMap.get(`${f2Idx}_${u}`);
    const p1v = insetPointMap.get(`${f1Idx}_${v}`);
    const p2v = insetPointMap.get(`${f2Idx}_${v}`);
    const Vu = verts[u];
    const Vv = verts[v];

    const arcU = [];
    const arcV = [];
    const arcN = [];

    for (let s = 0; s <= S; s++) {
      const t = s / S;
      arcU.push(rationalQuadBezier(p1u, Vu, p2u, w, t));
      arcV.push(rationalQuadBezier(p1v, Vv, p2v, w, t));
      // Smooth analytical fillet normal transitioning tangentially from N1 to N2
      const nInterp = new THREE.Vector3().copy(N1).multiplyScalar(1 - t).addScaledVector(N2, t);
      if (nInterp.lengthSq() > 1e-10) nInterp.normalize();
      else nInterp.copy(N1);
      arcN.push(nInterp);
    }

    // Store directed arc lookups for corner patches (both f1->f2 and reversed f2->f1)
    arcCache.set(`${f1Idx}_${f2Idx}_${u}`, { pts: arcU, norms: arcN });
    arcCache.set(`${f2Idx}_${f1Idx}_${u}`, { pts: [...arcU].reverse(), norms: [...arcN].reverse() });
    arcCache.set(`${f1Idx}_${f2Idx}_${v}`, { pts: arcV, norms: arcN });
    arcCache.set(`${f2Idx}_${f1Idx}_${v}`, { pts: [...arcV].reverse(), norms: [...arcN].reverse() });

    // Emit S smooth quads: (arcU[s], arcU[s+1], arcV[s+1], arcV[s])
    for (let s = 0; s < S; s++) {
      pushTri(
        bevPos, bevNorm, bevUv,
        arcU[s], arcU[s + 1], arcV[s + 1],
        arcN[s], arcN[s + 1], arcN[s + 1]
      );
      pushTri(
        bevPos, bevNorm, bevUv,
        arcU[s], arcV[s + 1], arcV[s],
        arcN[s], arcN[s + 1], arcN[s]
      );
    }
  });

  // 7. Emit Group 1B: Rounded Spherical Corner Patches
  // Build vertex -> incident faces list
  const vertToFaces = Array.from({ length: verts.length }, () => []);
  faces.forEach((face, fIdx) => {
    face.indices.forEach((vi) => vertToFaces[vi].push(fIdx));
  });

  for (let vIdx = 0; vIdx < verts.length; vIdx++) {
    const incFaces = vertToFaces[vIdx];
    if (incFaces.length < 3) continue;

    // Order incident faces CCW around vertex vIdx by walking prevV -> vIdx across shared edges
    const orderedFaces = [];
    const seen = new Set();
    let currF = incFaces[0];

    for (let step = 0; step < incFaces.length; step++) {
      if (currF === undefined || seen.has(currF)) break;
      seen.add(currF);
      orderedFaces.push(currF);

      const idxs = faces[currF].indices;
      const posInFace = idxs.indexOf(vIdx);
      if (posInFace === -1) break;
      const prevV = idxs[(posInFace - 1 + idxs.length) % idxs.length];
      // Opposite directed edge (vIdx -> prevV) belongs to the next CCW face around vIdx!
      currF = dirEdgeToFace.get(`${vIdx}_${prevV}`);
    }

    if (orderedFaces.length < 3) continue;

    // Assemble the closed boundary ring of points + normals from cached edge arcs
    const ringPts = [];
    const ringNorms = [];
    const m = orderedFaces.length;

    for (let j = 0; j < m; j++) {
      const fA = orderedFaces[j];
      const fB = orderedFaces[(j + 1) % m];
      const cached = arcCache.get(`${fA}_${fB}_${vIdx}`);
      if (cached) {
        // Push points 0 .. S-1 (the S-th point is the start of the next arc)
        for (let s = 0; s < S; s++) {
          ringPts.push(cached.pts[s]);
          ringNorms.push(cached.norms[s]);
        }
      } else {
        // Non-sharp edge between fA and fB: push the single shared inset vertex
        const pt = insetPointMap.get(`${fA}_${vIdx}`);
        if (pt) {
          ringPts.push(pt);
          ringNorms.push(faces[fA].normal.clone());
        }
      }
    }

    // Remove consecutive coincident points
    const cleanRingPts = [];
    const cleanRingNorms = [];
    for (let i = 0; i < ringPts.length; i++) {
      const prev = cleanRingPts[cleanRingPts.length - 1];
      if (!prev || prev.distanceTo(ringPts[i]) > 1e-6) {
        cleanRingPts.push(ringPts[i]);
        cleanRingNorms.push(ringNorms[i]);
      }
    }
    if (cleanRingPts.length >= 2 && cleanRingPts[cleanRingPts.length - 1].distanceTo(cleanRingPts[0]) <= 1e-6) {
      cleanRingPts.pop();
      cleanRingNorms.pop();
    }

    const M = cleanRingPts.length;
    if (M < 3) continue;

    // Compute average vertex outward normal Nv
    const Nv = new THREE.Vector3();
    orderedFaces.forEach((fi) => Nv.add(faces[fi].normal));
    if (Nv.lengthSq() > 1e-10) Nv.normalize();
    else Nv.set(0, 1, 0);

    // Verify ring winding matches Nv (flip if inverted)
    const ringCenter = new THREE.Vector3();
    cleanRingPts.forEach((pt) => ringCenter.add(pt));
    ringCenter.divideScalar(M);

    let signedArea = 0;
    for (let i = 0; i < M; i++) {
      const e1 = new THREE.Vector3().subVectors(cleanRingPts[i], ringCenter);
      const e2 = new THREE.Vector3().subVectors(cleanRingPts[(i + 1) % M], ringCenter);
      signedArea += e1.cross(e2).dot(Nv);
    }
    if (signedArea < 0) {
      cleanRingPts.reverse();
      cleanRingNorms.reverse();
    }

    if (S === 1) {
      // Flat chamfer corner polygon
      for (let i = 1; i < M - 1; i++) {
        pushTri(
          bevPos, bevNorm, bevUv,
          cleanRingPts[0], cleanRingPts[i], cleanRingPts[i + 1],
          Nv, Nv, Nv
        );
      }
    } else {
      // Multi-segment spherical corner dome patch!
      const V = verts[vIdx];
      let avgDot = 0;
      orderedFaces.forEach((fi) => { avgDot += faces[fi].normal.dot(Nv); });
      avgDot = clamp(avgDot / orderedFaces.length, 0.2, 0.995);

      // Exact spherical cap apex along ringCenter -> V: t_apex = c / (1 + c)
      const tApex = avgDot / (1 + avgDot);
      const pApex = new THREE.Vector3().lerpVectors(ringCenter, V, tApex);

      // Exact corner sphere center Oc along -Nv from V
      const distVC = V.distanceTo(ringCenter);
      const sphereRadFactor = distVC / Math.max(0.08, 1 - avgDot * avgDot);
      const Oc = V.clone().addScaledVector(Nv, -sphereRadFactor);
      const rApex = pApex.distanceTo(Oc);
      const dirApex = new THREE.Vector3().subVectors(pApex, Oc).normalize();

      // Build concentric rings r = 0..S-1
      const rings = [cleanRingPts];
      const ringNormalLayers = [cleanRingNorms];

      for (let r = 1; r < S; r++) {
        const u = r / S;
        const layerPts = [];
        const layerNorms = [];
        for (let i = 0; i < M; i++) {
          const bp = cleanRingPts[i];
          const dirB = new THREE.Vector3().subVectors(bp, Oc);
          const radB = dirB.length() || rApex;
          dirB.normalize();

          // Smooth spherical arc interpolation from boundary ring toward apex
          const dirInterp = new THREE.Vector3()
            .copy(dirB).multiplyScalar(1 - u)
            .addScaledVector(dirApex, u)
            .normalize();
          const radInterp = radB * (1 - u) + rApex * u;
          const pt = Oc.clone().addScaledVector(dirInterp, radInterp);

          const nInterp = new THREE.Vector3()
            .copy(cleanRingNorms[i]).multiplyScalar(1 - u)
            .addScaledVector(Nv, u)
            .normalize();

          layerPts.push(pt);
          layerNorms.push(nInterp);
        }
        rings.push(layerPts);
        ringNormalLayers.push(layerNorms);
      }

      // Emit quad strips between concentric rings
      for (let r = 0; r < S - 1; r++) {
        const rCurr = rings[r];
        const rNext = rings[r + 1];
        const nCurr = ringNormalLayers[r];
        const nNext = ringNormalLayers[r + 1];
        for (let i = 0; i < M; i++) {
          const j = (i + 1) % M;
          pushTri(bevPos, bevNorm, bevUv, rCurr[i], rCurr[j], rNext[j], nCurr[i], nCurr[j], nNext[j]);
          pushTri(bevPos, bevNorm, bevUv, rCurr[i], rNext[j], rNext[i], nCurr[i], nNext[j], nNext[i]);
        }
      }

      // Emit final triangle cap to spherical apex
      const lastRing = rings[S - 1];
      const lastNorms = ringNormalLayers[S - 1];
      for (let i = 0; i < M; i++) {
        const j = (i + 1) % M;
        pushTri(bevPos, bevNorm, bevUv, lastRing[i], lastRing[j], pApex, lastNorms[i], lastNorms[j], Nv);
      }
    }
  }

  // 8. Assemble combined BufferGeometry with Group 0 (Faces) and Group 1 (Bevels)
  const capVertCount = capPos.length / 3;
  const bevVertCount = bevPos.length / 3;
  const totalVerts = capVertCount + bevVertCount;
  if (totalVerts < 3) return geometry;

  const allPos = new Float32Array(totalVerts * 3);
  const allNorm = new Float32Array(totalVerts * 3);
  const allUv = new Float32Array(totalVerts * 2);

  allPos.set(capPos, 0);
  allPos.set(bevPos, capPos.length);
  allNorm.set(capNorm, 0);
  allNorm.set(bevNorm, capNorm.length);
  allUv.set(capUv, 0);
  allUv.set(bevUv, capUv.length);

  const outGeom = new THREE.BufferGeometry();
  outGeom.setAttribute('position', new THREE.BufferAttribute(allPos, 3));
  outGeom.setAttribute('normal', new THREE.BufferAttribute(allNorm, 3));
  outGeom.setAttribute('uv', new THREE.BufferAttribute(allUv, 2));

  if (capVertCount > 0) outGeom.addGroup(0, capVertCount, 0);
  if (bevVertCount > 0) outGeom.addGroup(capVertCount, bevVertCount, 1);

  outGeom.userData = { ...(outGeom.userData || {}), _preserveNormals: true };
  return outGeom;
}

// ============================================================================
// PART 3: ANALYTICAL 2D-TO-3D INFLATED PILLOW GENERATORS (PLANE & RING)
// ============================================================================

/**
 * Watertight 3D Volumetric Inflated Pillow from a 2D Plane (width x height).
 * Supports curvature profiles, asymmetric/symmetric back, rim wall, and corner rounding.
 */
export function createInflatedPlaneGeometry(p = {}, options = {}) {
  const width = Math.max(0.05, Number(p.width ?? 2.5) || 2.5);
  const height = Math.max(0.05, Number(p.height ?? 2.5) || 2.5);
  const res = clamp(Math.round(Number(options.inflateResolution ?? options.resolution ?? 20)), 8, 40);
  const amount = Number(options.inflateAmount ?? options.depth ?? 0.25);
  const profileEval = getProfileEval(options.inflateProfile || options.curvatureProfile || 'elliptic');
  const smoothPasses = clamp(Math.round(Number(options.inflateSmoothPasses ?? options.smoothPasses ?? 2)), 0, 6);
  const symmetric = options.inflateSymmetric !== undefined
    ? Boolean(options.inflateSymmetric)
    : (options.symmetric !== false);
  const rimDepth = Math.max(0, Number(options.inflateRimDepth ?? options.rimDepth ?? 0));
  const roundBevelOn = Boolean(p.roundBevelEnabled);
  const cornerR = roundBevelOn
    ? clamp(Number(p.roundBevelRadius ?? 0.08), 0, Math.min(width, height) * 0.45)
    : 0;

  const aspect = width / height;
  const nx = aspect >= 1 ? res : Math.max(8, Math.round(res * aspect));
  const ny = aspect >= 1 ? Math.max(8, Math.round(res / aspect)) : res;

  const hw = width * 0.5;
  const hh = height * 0.5;
  const maxD = Math.min(hw, hh) || 0.5;
  const cols = nx + 1;
  const rows = ny + 1;
  const V = cols * rows;

  const xs = new Float32Array(V);
  const ys = new Float32Array(V);
  const us = new Float32Array(V);
  const vs = new Float32Array(V);
  const zFront = new Float32Array(V);
  const zBack = new Float32Array(V);
  const isBorder = new Uint8Array(V);

  const halfRim = Math.max(rimDepth * 0.5, 0.002);

  for (let iy = 0; iy <= ny; iy++) {
    const ty = iy / ny;
    const rawY = -hh + ty * height;
    for (let ix = 0; ix <= nx; ix++) {
      const tx = ix / nx;
      const rawX = -hw + tx * width;
      const idx = iy * cols + ix;

      let x = rawX;
      let y = rawY;
      // Smooth rounded-rectangle corner morph when roundBevel is also enabled
      if (cornerR > 0.001) {
        const innerX = Math.max(0, hw - cornerR);
        const innerY = Math.max(0, hh - cornerR);
        const cx = Math.abs(x) - innerX;
        const cy = Math.abs(y) - innerY;
        if (cx > 0 && cy > 0) {
          const dist = Math.hypot(cx, cy);
          const maxBoxDist = Math.max(cx, cy);
          if (dist > 1e-6 && maxBoxDist > 1e-6) {
            const scaleCorner = maxBoxDist / dist;
            x = Math.sign(x) * (innerX + cx * scaleCorner);
            y = Math.sign(y) * (innerY + cy * scaleCorner);
          }
        }
      }

      xs[idx] = x;
      ys[idx] = y;
      us[idx] = tx;
      vs[idx] = ty;

      const border = ix === 0 || ix === nx || iy === 0 || iy === ny;
      isBorder[idx] = border ? 1 : 0;

      if (border) {
        zFront[idx] = halfRim;
        zBack[idx] = -halfRim;
      } else {
        // Signed distance to rounded rectangle boundary
        let d;
        if (cornerR > 0.001) {
          const qx = Math.abs(x) - (hw - cornerR);
          const qy = Math.abs(y) - (hh - cornerR);
          const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
          const inside = Math.min(Math.max(qx, qy), 0);
          d = Math.max(0, cornerR - (outside + inside));
        } else {
          d = Math.min(hw - Math.abs(x), hh - Math.abs(y));
        }
        const u = clamp(d / maxD, 0, 1);
        const elev = amount * profileEval(u);
        zFront[idx] = halfRim + elev;
        zBack[idx] = symmetric ? -(halfRim + elev) : -halfRim;
      }
    }
  }

  // Laplacian smoothing on interior heights to eliminate sharp diagonal ridges
  if (smoothPasses > 0) {
    const tmpF = new Float32Array(V);
    const tmpB = new Float32Array(V);
    for (let pass = 0; pass < smoothPasses; pass++) {
      tmpF.set(zFront);
      tmpB.set(zBack);
      for (let iy = 1; iy < ny; iy++) {
        for (let ix = 1; ix < nx; ix++) {
          const idx = iy * cols + ix;
          const avgF = (zFront[idx - 1] + zFront[idx + 1] + zFront[idx - cols] + zFront[idx + cols]) * 0.25;
          const avgB = (zBack[idx - 1] + zBack[idx + 1] + zBack[idx - cols] + zBack[idx + cols]) * 0.25;
          tmpF[idx] = zFront[idx] * 0.35 + avgF * 0.65;
          tmpB[idx] = zBack[idx] * 0.35 + avgB * 0.65;
        }
      }
      zFront.set(tmpF);
      zBack.set(tmpB);
    }
  }

  // Build watertight indexed mesh: Front [0..V-1], Back [V..2V-1]
  const positions = new Float32Array(V * 2 * 3);
  const uvs = new Float32Array(V * 2 * 2);

  for (let i = 0; i < V; i++) {
    positions[i * 3] = xs[i];
    positions[i * 3 + 1] = ys[i];
    positions[i * 3 + 2] = zFront[i];
    uvs[i * 2] = us[i];
    uvs[i * 2 + 1] = vs[i];

    const bi = V + i;
    positions[bi * 3] = xs[i];
    positions[bi * 3 + 1] = ys[i];
    positions[bi * 3 + 2] = zBack[i];
    uvs[bi * 2] = 1 - us[i];
    uvs[bi * 2 + 1] = vs[i];
  }

  const indices = [];
  // Front & Back surface quads
  for (let iy = 0; iy < ny; iy++) {
    for (let ix = 0; ix < nx; ix++) {
      const a = iy * cols + ix;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      // Front (+Z)
      indices.push(a, b, d, a, d, c);
      // Back (-Z)
      indices.push(V + a, V + d, V + b, V + a, V + c, V + d);
    }
  }

  // Stitch all 4 perimeter edges with outward-facing quad walls
  // Bottom edge (iy = 0, ix = 0..nx-1)
  for (let ix = 0; ix < nx; ix++) {
    const a = ix, b = ix + 1;
    indices.push(a, V + a, V + b, a, V + b, b);
  }
  // Top edge (iy = ny, ix = 0..nx-1)
  for (let ix = 0; ix < nx; ix++) {
    const a = ny * cols + ix, b = a + 1;
    indices.push(a, b, V + b, a, V + b, V + a);
  }
  // Left edge (ix = 0, iy = 0..ny-1)
  for (let iy = 0; iy < ny; iy++) {
    const a = iy * cols, b = (iy + 1) * cols;
    indices.push(a, b, V + b, a, V + b, V + a);
  }
  // Right edge (ix = nx, iy = 0..ny-1)
  for (let iy = 0; iy < ny; iy++) {
    const a = iy * cols + nx, b = (iy + 1) * cols + nx;
    indices.push(a, V + a, V + b, a, V + b, b);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Watertight 3D Volumetric Inflated Pillow Ring (annular cushion).
 */
export function createInflatedRingGeometry(p = {}, options = {}) {
  const innerR = Math.max(0.02, Number(p.innerRadius ?? 0.35) || 0.35);
  const outerR = Math.max(innerR + 0.05, Number(p.outerRadius ?? 0.85) || 0.85);
  const thetaSegs = Math.max(24, Math.round(Number(p.thetaSegments ?? 32) || 32));
  const res = clamp(Math.round(Number(options.inflateResolution ?? options.resolution ?? 16)), 6, 28);
  const radSegs = Math.max(6, Math.round(res * 0.75));
  const amount = Number(options.inflateAmount ?? options.depth ?? 0.22);
  const profileEval = getProfileEval(options.inflateProfile || options.curvatureProfile || 'elliptic');
  const symmetric = options.inflateSymmetric !== undefined
    ? Boolean(options.inflateSymmetric)
    : (options.symmetric !== false);
  const rimDepth = Math.max(0, Number(options.inflateRimDepth ?? options.rimDepth ?? 0));
  const halfRim = Math.max(rimDepth * 0.5, 0.002);

  const ringW = outerR - innerR;
  const maxD = ringW * 0.5;
  const rCols = radSegs + 1;
  const tRows = thetaSegs + 1;
  const V = rCols * tRows;

  const positions = new Float32Array(V * 2 * 3);
  const uvs = new Float32Array(V * 2 * 2);

  for (let it = 0; it <= thetaSegs; it++) {
    const tv = it / thetaSegs;
    const angle = tv * Math.PI * 2;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    for (let ir = 0; ir <= radSegs; ir++) {
      const tu = ir / radSegs;
      const r = innerR + tu * ringW;
      const x = r * cosA;
      const y = r * sinA;
      const isEdge = ir === 0 || ir === radSegs;
      const d = isEdge ? 0 : Math.min(r - innerR, outerR - r);
      const u = clamp(d / maxD, 0, 1);
      const elev = isEdge ? 0 : amount * profileEval(u);

      const idx = it * rCols + ir;
      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = halfRim + elev;
      uvs[idx * 2] = tu;
      uvs[idx * 2 + 1] = tv;

      const bi = V + idx;
      positions[bi * 3] = x;
      positions[bi * 3 + 1] = y;
      positions[bi * 3 + 2] = symmetric ? -(halfRim + elev) : -halfRim;
      uvs[bi * 2] = 1 - tu;
      uvs[bi * 2 + 1] = tv;
    }
  }

  const indices = [];
  for (let it = 0; it < thetaSegs; it++) {
    for (let ir = 0; ir < radSegs; ir++) {
      const a = it * rCols + ir;
      const b = a + 1;
      const c = a + rCols;
      const d = c + 1;
      // Front (+Z)
      indices.push(a, b, d, a, d, c);
      // Back (-Z)
      indices.push(V + a, V + d, V + b, V + a, V + c, V + d);
    }
  }

  // Stitch inner rim (ir = 0) and outer rim (ir = radSegs)
  for (let it = 0; it < thetaSegs; it++) {
    // Inner rim
    const ia = it * rCols;
    const ib = (it + 1) * rCols;
    indices.push(ia, ib, V + ib, ia, V + ib, V + ia);
    // Outer rim
    const oa = it * rCols + radSegs;
    const ob = (it + 1) * rCols + radSegs;
    indices.push(oa, V + oa, V + ob, oa, V + ob, ob);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

// ============================================================================
// PART 4: UNIVERSAL 3D MESH INFLATION ENGINE (ANY 3D BUFFERGEOMETRY)
// ============================================================================

/**
 * Conforming Adaptive Midpoint Subdivision (1-to-4 + green closure 1-to-2/3)
 * Preserves UVs and material groups while preventing T-junctions.
 */
function subdivideGeometryConforming(geometry, targetEdgeLen, maxTris = 16000) {
  const posAttr = geometry.attributes.position;
  if (!posAttr || posAttr.count < 3) return geometry;
  const uvAttr = geometry.attributes.uv || null;

  // Build mutable vertex arrays + triangle list (carrying optional materialIndex)
  const vertsX = [];
  const vertsY = [];
  const vertsZ = [];
  const uvsU = [];
  const uvsV = [];

  for (let i = 0; i < posAttr.count; i++) {
    vertsX.push(posAttr.getX(i));
    vertsY.push(posAttr.getY(i));
    vertsZ.push(posAttr.getZ(i));
    if (uvAttr) {
      uvsU.push(uvAttr.getX(i));
      uvsV.push(uvAttr.getY(i));
    } else {
      uvsU.push(0);
      uvsV.push(0);
    }
  }

  // Extract triangles with material group tags
  const indexAttr = geometry.index;
  const rawCount = indexAttr ? indexAttr.count : posAttr.count;
  const groups = Array.isArray(geometry.groups) && geometry.groups.length > 0
    ? geometry.groups
    : [{ start: 0, count: rawCount, materialIndex: 0 }];

  let tris = [];
  for (const g of groups) {
    const start = g.start;
    const end = Math.min(rawCount, g.start + g.count);
    const matIdx = g.materialIndex || 0;
    for (let i = start; i + 2 < end; i += 3) {
      const a = indexAttr ? indexAttr.getX(i) : i;
      const b = indexAttr ? indexAttr.getX(i + 1) : i + 1;
      const c = indexAttr ? indexAttr.getX(i + 2) : i + 2;
      if (a !== b && b !== c && c !== a) {
        tris.push([a, b, c, matIdx]);
      }
    }
  }

  const maxPasses = 4;
  for (let pass = 0; pass < maxPasses; pass++) {
    if (tris.length >= maxTris) break;

    // 1. Identify edges exceeding targetEdgeLen (using spatial endpoint keys so UV seams split compatibly!)
    const splitSpatialEdges = new Set();
    const sKey = (idx) =>
      `${Math.round(vertsX[idx] * 2000)}_${Math.round(vertsY[idx] * 2000)}_${Math.round(vertsZ[idx] * 2000)}`;
    const edgeSpatialKey = (i1, i2) => {
      const k1 = sKey(i1);
      const k2 = sKey(i2);
      return k1 < k2 ? `${k1}|${k2}` : `${k2}|${k1}`;
    };

    const targetSq = targetEdgeLen * targetEdgeLen;
    let longEdgeCount = 0;
    for (let t = 0; t < tris.length; t++) {
      const [a, b, c] = tris[t];
      const dAB = (vertsX[a] - vertsX[b]) ** 2 + (vertsY[a] - vertsY[b]) ** 2 + (vertsZ[a] - vertsZ[b]) ** 2;
      const dBC = (vertsX[b] - vertsX[c]) ** 2 + (vertsY[b] - vertsY[c]) ** 2 + (vertsZ[b] - vertsZ[c]) ** 2;
      const dCA = (vertsX[c] - vertsX[a]) ** 2 + (vertsY[c] - vertsY[a]) ** 2 + (vertsZ[c] - vertsZ[a]) ** 2;
      if (dAB > targetSq) { splitSpatialEdges.add(edgeSpatialKey(a, b)); longEdgeCount++; }
      if (dBC > targetSq) { splitSpatialEdges.add(edgeSpatialKey(b, c)); longEdgeCount++; }
      if (dCA > targetSq) { splitSpatialEdges.add(edgeSpatialKey(c, a)); longEdgeCount++; }
    }

    if (longEdgeCount === 0) break;

    // 2. Split triangles with green closure so zero T-junctions are ever introduced
    const midCache = new Map();
    const getMid = (i1, i2) => {
      const k = i1 < i2 ? `${i1}_${i2}` : `${i2}_${i1}`;
      if (midCache.has(k)) return midCache.get(k);
      const newIdx = vertsX.length;
      vertsX.push((vertsX[i1] + vertsX[i2]) * 0.5);
      vertsY.push((vertsY[i1] + vertsY[i2]) * 0.5);
      vertsZ.push((vertsZ[i1] + vertsZ[i2]) * 0.5);
      uvsU.push((uvsU[i1] + uvsU[i2]) * 0.5);
      uvsV.push((uvsV[i1] + uvsV[i2]) * 0.5);
      midCache.set(k, newIdx);
      return newIdx;
    };

    const nextTris = [];
    for (let t = 0; t < tris.length; t++) {
      const [a, b, c, matIdx] = tris[t];
      const sAB = splitSpatialEdges.has(edgeSpatialKey(a, b));
      const sBC = splitSpatialEdges.has(edgeSpatialKey(b, c));
      const sCA = splitSpatialEdges.has(edgeSpatialKey(c, a));
      const cnt = (sAB ? 1 : 0) + (sBC ? 1 : 0) + (sCA ? 1 : 0);

      if (cnt === 0) {
        nextTris.push(tris[t]);
      } else if (cnt === 3) {
        const mAB = getMid(a, b);
        const mBC = getMid(b, c);
        const mCA = getMid(c, a);
        nextTris.push([a, mAB, mCA, matIdx]);
        nextTris.push([mAB, b, mBC, matIdx]);
        nextTris.push([mCA, mBC, c, matIdx]);
        nextTris.push([mAB, mBC, mCA, matIdx]);
      } else if (cnt === 1) {
        if (sAB) {
          const m = getMid(a, b);
          nextTris.push([a, m, c, matIdx], [m, b, c, matIdx]);
        } else if (sBC) {
          const m = getMid(b, c);
          nextTris.push([b, m, a, matIdx], [m, c, a, matIdx]);
        } else {
          const m = getMid(c, a);
          nextTris.push([c, m, b, matIdx], [m, a, b, matIdx]);
        }
      } else {
        // cnt === 2
        if (!sAB) {
          const mBC = getMid(b, c);
          const mCA = getMid(c, a);
          nextTris.push([c, mCA, mBC, matIdx], [a, b, mBC, matIdx], [a, mBC, mCA, matIdx]);
        } else if (!sBC) {
          const mAB = getMid(a, b);
          const mCA = getMid(c, a);
          nextTris.push([a, mAB, mCA, matIdx], [b, c, mCA, matIdx], [b, mCA, mAB, matIdx]);
        } else {
          const mAB = getMid(a, b);
          const mBC = getMid(b, c);
          nextTris.push([b, mBC, mAB, matIdx], [c, a, mAB, matIdx], [c, mAB, mBC, matIdx]);
        }
      }
    }

    tris = nextTris;
    if (tris.length >= maxTris) break;
  }

  // Sort triangles by materialIndex so groups stay contiguous
  const hasMultiGroup = groups.length > 1;
  if (hasMultiGroup) {
    tris.sort((t1, t2) => t1[3] - t2[3]);
  }

  const outPos = new Float32Array(vertsX.length * 3);
  const outUv = new Float32Array(vertsX.length * 2);
  for (let i = 0; i < vertsX.length; i++) {
    outPos[i * 3] = vertsX[i];
    outPos[i * 3 + 1] = vertsY[i];
    outPos[i * 3 + 2] = vertsZ[i];
    outUv[i * 2] = uvsU[i];
    outUv[i * 2 + 1] = uvsV[i];
  }

  const idxArray = vertsX.length > 65535
    ? new Uint32Array(tris.length * 3)
    : new Uint16Array(tris.length * 3);
  for (let t = 0; t < tris.length; t++) {
    idxArray[t * 3] = tris[t][0];
    idxArray[t * 3 + 1] = tris[t][1];
    idxArray[t * 3 + 2] = tris[t][2];
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
  if (uvAttr) out.setAttribute('uv', new THREE.BufferAttribute(outUv, 2));
  out.setIndex(new THREE.BufferAttribute(idxArray, 1));

  if (hasMultiGroup && tris.length > 0) {
    let runMat = tris[0][3];
    let runStart = 0;
    for (let t = 1; t <= tris.length; t++) {
      if (t === tris.length || tris[t][3] !== runMat) {
        out.addGroup(runStart * 3, (t - runStart) * 3, runMat);
        if (t < tris.length) {
          runMat = tris[t][3];
          runStart = t;
        }
      }
    }
  }

  return out;
}

/**
 * Universal 3D Mesh Inflate / Deflate Modifier for ANY Three.js BufferGeometry.
 * 1. Adaptively subdivides large flat faces with conforming green-closure (zero T-junctions)
 * 2. Welds spatial vertices while preserving UV seams & material groups
 * 3. Detects crease/curved boundary seams and computes geodesic distance field on flat faces
 * 4. Evaluates INFLATION_PROFILES curvature curve along smooth welded normals
 * 5. Runs volume-preserving Taubin smoothing so inflated shapes look plush and organic
 * 6. Writes silky-smooth welded normals back across all UV seams
 */
export function applyUniversalMeshInflate(geometry, options = {}) {
  if (!geometry || !geometry.attributes || !geometry.attributes.position) return geometry;

  const amount = Number(options.inflateAmount ?? options.depth ?? 0.18);
  if (!isFinite(amount) || Math.abs(amount) < 1e-4) return geometry;

  const resolution = clamp(Math.round(Number(options.inflateResolution ?? options.resolution ?? 16)), 8, 32);
  const smoothPasses = clamp(Math.round(Number(options.inflateSmoothPasses ?? options.smoothPasses ?? 2)), 0, 6);
  const edgePuff = clamp(Number(options.inflateEdgePuff ?? 0.25), 0, 1);
  const profileEval = getProfileEval(options.inflateProfile || options.curvatureProfile || 'elliptic');

  geometry.computeBoundingBox();
  const bb = geometry.boundingBox;
  const maxDim = bb
    ? Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z) || 1.0
    : 1.0;

  // 1. Subdivide large flat faces so inflation curves smoothly
  // Skip redundant subdivision on already high-resolution meshes (>= 1200 tris) unless long edges exist
  const targetEdgeLen = maxDim / resolution;
  const rawTriCount = geometry.index
    ? geometry.index.count / 3
    : geometry.attributes.position.count / 3;
  const subGeom = rawTriCount >= 1600
    ? geometry.clone()
    : subdivideGeometryConforming(geometry, targetEdgeLen, 10000);
  const posAttr = subGeom.attributes.position;
  const idxAttr = subGeom.index;
  if (!posAttr || posAttr.count < 3) return geometry;

  // 2. Spatial vertex graph (preserves UV seams while guaranteeing zero cracks!)
  const spatialPos = [];
  const rawToSpatial = new Int32Array(posAttr.count);
  const spatialToRaw = [];
  const grid = new Map();
  const tol = 1e-4;
  const invTol = 1 / tol;

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i), y = posAttr.getY(i), z = posAttr.getZ(i);
    const gx = Math.round(x * invTol);
    const gy = Math.round(y * invTol);
    const gz = Math.round(z * invTol);

    let sIdx = -1;
    outer: for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const list = grid.get(`${gx + dx}_${gy + dy}_${gz + dz}`);
          if (!list) continue;
          for (let k = 0; k < list.length; k++) {
            const cand = list[k];
            const sv = spatialPos[cand];
            if (Math.abs(sv.x - x) <= tol && Math.abs(sv.y - y) <= tol && Math.abs(sv.z - z) <= tol) {
              sIdx = cand;
              break outer;
            }
          }
        }
      }
    }

    if (sIdx === -1) {
      sIdx = spatialPos.length;
      spatialPos.push(new THREE.Vector3(x, y, z));
      spatialToRaw.push([i]);
      const key = `${gx}_${gy}_${gz}`;
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(sIdx);
    } else {
      spatialToRaw[sIdx].push(i);
    }
    rawToSpatial[i] = sIdx;
  }

  const S = spatialPos.length;
  const tris = [];
  if (idxAttr) {
    for (let i = 0; i < idxAttr.count; i += 3) {
      const a = rawToSpatial[idxAttr.getX(i)];
      const b = rawToSpatial[idxAttr.getX(i + 1)];
      const c = rawToSpatial[idxAttr.getX(i + 2)];
      if (a !== b && b !== c && c !== a) tris.push([a, b, c]);
    }
  } else {
    for (let i = 0; i < posAttr.count; i += 3) {
      const a = rawToSpatial[i];
      const b = rawToSpatial[i + 1];
      const c = rawToSpatial[i + 2];
      if (a !== b && b !== c && c !== a) tris.push([a, b, c]);
    }
  }

  // 3. Build adjacency, area-weighted welded normals, and crease/boundary edge detection
  const neighbors = Array.from({ length: S }, () => new Set());
  const smoothNorms = Array.from({ length: S }, () => new THREE.Vector3());
  const edgeToTris = new Map();
  const uKey = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);
  const triUnitNorms = new Array(tris.length);

  for (let t = 0; t < tris.length; t++) {
    const [a, b, c] = tris[t];
    const va = spatialPos[a], vb = spatialPos[b], vc = spatialPos[c];
    const e1x = vb.x - va.x, e1y = vb.y - va.y, e1z = vb.z - va.z;
    const e2x = vc.x - va.x, e2y = vc.y - va.y, e2z = vc.z - va.z;
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;

    // Area-weighted normal accumulation
    smoothNorms[a].x += nx; smoothNorms[a].y += ny; smoothNorms[a].z += nz;
    smoothNorms[b].x += nx; smoothNorms[b].y += ny; smoothNorms[b].z += nz;
    smoothNorms[c].x += nx; smoothNorms[c].y += ny; smoothNorms[c].z += nz;

    const len = Math.hypot(nx, ny, nz) || 1;
    triUnitNorms[t] = new THREE.Vector3(nx / len, ny / len, nz / len);

    neighbors[a].add(b); neighbors[a].add(c);
    neighbors[b].add(a); neighbors[b].add(c);
    neighbors[c].add(a); neighbors[c].add(b);

    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const k = uKey(u, v);
      if (!edgeToTris.has(k)) edgeToTris.set(k, []);
      edgeToTris.get(k).push(t);
    }
  }

  for (let s = 0; s < S; s++) {
    if (smoothNorms[s].lengthSq() > 1e-12) {
      smoothNorms[s].normalize();
    } else {
      smoothNorms[s].set(0, 1, 0);
    }
  }

  // Crease / boundary detection: dihedral angle > ~4 deg (dot < 0.9975) or open boundary edge
  // Note: Intrinsically curved smooth shapes (Sphere, Torus, TorusKnot, Capsule) have almost
  // zero flat interior vertices (< 12% non-crease), so they inflate uniformly along normals!
  const isCrease = new Uint8Array(S);
  let creaseCount = 0;
  edgeToTris.forEach((tList, k) => {
    let mark = false;
    if (tList.length === 1) {
      mark = true; // Open boundary edge
    } else if (tList.length >= 2) {
      const n0 = triUnitNorms[tList[0]];
      for (let j = 1; j < tList.length; j++) {
        if (n0.dot(triUnitNorms[tList[j]]) < 0.9975) {
          mark = true;
          break;
        }
      }
    }
    if (mark) {
      const sep = k.indexOf('_');
      const a = Number(k.slice(0, sep));
      const b = Number(k.slice(sep + 1));
      if (!isCrease[a]) { isCrease[a] = 1; creaseCount++; }
      if (!isCrease[b]) { isCrease[b] = 1; creaseCount++; }
    }
  });

  // 4. Compute normalized geodesic distance field u[s] in [0, 1] from crease/edge zones
  const uField = new Float32Array(S);
  const flatRatio = (S - creaseCount) / Math.max(1, S);

  if (creaseCount === 0 || flatRatio < 0.12) {
    // Intrinsically curved smooth mesh (Sphere, Torus, TorusKnot, Capsule): uniform pressurized inflate
    uField.fill(1.0);
  } else {
    // Fast multi-source geodesic distance propagation (Bellman-Ford / SPFA queue on sparse mesh)
    const dist = new Float32Array(S).fill(Infinity);
    const inQueue = new Uint8Array(S);
    const queue = [];
    let qHead = 0;

    for (let s = 0; s < S; s++) {
      if (isCrease[s]) {
        dist[s] = 0;
        queue.push(s);
        inQueue[s] = 1;
      }
    }

    while (qHead < queue.length) {
      const cur = queue[qHead++];
      inQueue[cur] = 0;
      const dCur = dist[cur];
      const pCur = spatialPos[cur];

      neighbors[cur].forEach((nb) => {
        const pNb = spatialPos[nb];
        const step = Math.hypot(pNb.x - pCur.x, pNb.y - pCur.y, pNb.z - pCur.z);
        const cand = dCur + step;
        if (cand + 1e-6 < dist[nb]) {
          dist[nb] = cand;
          if (!inQueue[nb]) {
            queue.push(nb);
            inQueue[nb] = 1;
          }
        }
      });
    }

    let maxD = 0;
    for (let s = 0; s < S; s++) {
      if (isFinite(dist[s]) && dist[s] > maxD) maxD = dist[s];
    }
    if (maxD <= 1e-5) {
      uField.fill(1.0);
    } else {
      for (let s = 0; s < S; s++) {
        uField[s] = isFinite(dist[s]) ? clamp(dist[s] / maxD, 0, 1) : 1.0;
      }
    }
  }

  // 5. Displace spatial vertices along smooth welded normals using curvature profile
  for (let s = 0; s < S; s++) {
    const profileVal = profileEval(uField[s]);
    const weight = edgePuff + (1 - edgePuff) * profileVal;
    const disp = amount * weight;
    spatialPos[s].addScaledVector(smoothNorms[s], disp);
  }

  // 6. Volume-preserving Taubin smoothing to relax sharp seams into plush balloon curves
  if (smoothPasses > 0) {
    const neighborArrays = neighbors.map((set) => Array.from(set));
    const tmpPos = Array.from({ length: S }, () => new THREE.Vector3());

    const runStep = (factor) => {
      for (let s = 0; s < S; s++) {
        const nbs = neighborArrays[s];
        if (nbs.length === 0) {
          tmpPos[s].copy(spatialPos[s]);
          continue;
        }
        let ax = 0, ay = 0, az = 0;
        for (let k = 0; k < nbs.length; k++) {
          const p = spatialPos[nbs[k]];
          ax += p.x; ay += p.y; az += p.z;
        }
        const inv = 1 / nbs.length;
        const cur = spatialPos[s];
        tmpPos[s].set(
          cur.x + (ax * inv - cur.x) * factor,
          cur.y + (ay * inv - cur.y) * factor,
          cur.z + (az * inv - cur.z) * factor
        );
      }
      for (let s = 0; s < S; s++) spatialPos[s].copy(tmpPos[s]);
    };

    for (let pass = 0; pass < smoothPasses; pass++) {
      runStep(0.45);
      runStep(-0.32); // Gentle negative pass preserves inflated volume!
    }
  }

  // 7. Recompute silky-smooth welded vertex normals on the deformed spatial mesh
  for (let s = 0; s < S; s++) smoothNorms[s].set(0, 0, 0);
  for (let t = 0; t < tris.length; t++) {
    const [a, b, c] = tris[t];
    const va = spatialPos[a], vb = spatialPos[b], vc = spatialPos[c];
    const e1x = vb.x - va.x, e1y = vb.y - va.y, e1z = vb.z - va.z;
    const e2x = vc.x - va.x, e2y = vc.y - va.y, e2z = vc.z - va.z;
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    smoothNorms[a].x += nx; smoothNorms[a].y += ny; smoothNorms[a].z += nz;
    smoothNorms[b].x += nx; smoothNorms[b].y += ny; smoothNorms[b].z += nz;
    smoothNorms[c].x += nx; smoothNorms[c].y += ny; smoothNorms[c].z += nz;
  }
  for (let s = 0; s < S; s++) {
    if (smoothNorms[s].lengthSq() > 1e-12) smoothNorms[s].normalize();
    else smoothNorms[s].set(0, 1, 0);
  }

  // 8. Write positions and welded smooth normals back to every raw vertex (preserving UV seams!)
  const outNormals = new Float32Array(posAttr.count * 3);
  for (let s = 0; s < S; s++) {
    const sv = spatialPos[s];
    const sn = smoothNorms[s];
    const raws = spatialToRaw[s];
    for (let k = 0; k < raws.length; k++) {
      const rIdx = raws[k];
      posAttr.setXYZ(rIdx, sv.x, sv.y, sv.z);
      outNormals[rIdx * 3] = sn.x;
      outNormals[rIdx * 3 + 1] = sn.y;
      outNormals[rIdx * 3 + 2] = sn.z;
    }
  }
  posAttr.needsUpdate = true;
  subGeom.setAttribute('normal', new THREE.BufferAttribute(outNormals, 3));
  subGeom.userData = { ...(subGeom.userData || {}), _preserveNormals: true };

  if (hasNaNPositions(subGeom)) {
    subGeom.dispose();
    return geometry;
  }
  return subGeom;
}

// ============================================================================
// PART 5: HIGH-LEVEL DISPATCHERS FOR createPrimitiveThreeGeometry
// ============================================================================

/**
 * Applies Round Beveled Edges to ANY shape geometry if roundBevelEnabled is true.
 * Note: For `svg` and `vectorExtrude`, native ExtrudeGeometry already handles bevels
 * via bevelEnabled/bevelSize/bevelThickness/bevelSegments, so those are synced directly.
 */
export function applyRoundBevelToGeometry(baseGeom, type, params = {}) {
  const p = params || {};
  if (!p.roundBevelEnabled) return baseGeom;

  // Custom topology uses polyhedral bevel directly
  const isCustomTopo = Boolean(p.customTopology || p.customMesh || type === 'customMesh');
  const radius = Math.max(0.002, Number(p.roundBevelRadius ?? 0.08));
  const segments = clamp(Math.round(Number(p.roundBevelSegments ?? 4)), 1, 8);
  const thickness = Math.max(0.004, Number(p.roundBevelThickness ?? radius));
  const angleThresholdDeg = clamp(Number(p.roundBevelAngleThreshold ?? 20), 5, 85);

  // Native extruded vector shapes already apply round bevels inside ExtrudeGeometry
  if (!isCustomTopo && (type === 'svg' || type === 'svgExtrude' || type === 'svgPath' || type === 'vectorExtrude' || type === 'extrude')) {
    return baseGeom;
  }

  try {
    let result = null;
    if (!isCustomTopo) {
      switch (type) {
        case 'box':
          result = createRoundedBoxGeometry(p, radius, segments);
          break;
        case 'cylinder': {
          const radSegs = Math.round(Number(p.radialSegments ?? 32) || 32);
          if (radSegs < 12) {
            result = applyPolyhedralRoundBevel(baseGeom, { bevelRadius: radius, bevelSegments: segments, angleThresholdDeg });
          } else {
            result = createRoundedCylinderGeometry(p, radius, segments);
          }
          break;
        }
        case 'cone':
          result = createRoundedConeGeometry(p, radius, segments);
          break;
        case 'plane':
          result = createRoundedPlaneGeometry(p, radius, segments, thickness);
          break;
        case 'ring':
          result = createRoundedRingGeometry(p, radius, segments, thickness);
          break;
        default:
          result = applyPolyhedralRoundBevel(baseGeom, {
            bevelRadius: radius,
            bevelSegments: segments,
            angleThresholdDeg
          });
          break;
      }
    } else {
      result = applyPolyhedralRoundBevel(baseGeom, {
        bevelRadius: radius,
        bevelSegments: segments,
        angleThresholdDeg
      });
    }

    if (result && !hasNaNPositions(result)) {
      if (result !== baseGeom && baseGeom && typeof baseGeom.dispose === 'function') {
        baseGeom.dispose();
      }
      return result;
    }
    if (result && result !== baseGeom) result.dispose();
  } catch (err) {
    console.warn(`[shapeModifierEngine] Round bevel fallback for '${type}':`, err);
  }
  return baseGeom;
}

/**
 * Applies Universal Volumetric Inflate to ANY shape geometry if shapeInflateEnabled
 * (or inflateEnabled on non-vectorInflate shapes) is active.
 */
export function applyInflateToGeometry(baseGeom, type, params = {}) {
  const p = params || {};
  const isCustomTopo = Boolean(p.customTopology || p.customMesh || type === 'customMesh');

  // Note: `vectorInflate` and `vectorExtrude` with `inflateEnabled` already built their
  // native 2D-to-3D Poisson inflated geometry unless `shapeInflateEnabled` is explicitly turned on.
  const isNativePoissonInflate =
    !isCustomTopo && (type === 'vectorInflate' || (type === 'vectorExtrude' && Boolean(p.inflateEnabled) && !p.shapeInflateEnabled));

  const enabled = isNativePoissonInflate
    ? Boolean(p.shapeInflateEnabled)
    : Boolean(p.shapeInflateEnabled || p.inflateEnabled);

  if (!enabled) return baseGeom;

  const amount = Number(p.inflateAmount ?? p.depthFront ?? p.inflationAmount ?? 0.18);
  if (!isFinite(amount) || Math.abs(amount) < 1e-4) return baseGeom;

  try {
    let result = null;
    if (!isCustomTopo && type === 'plane') {
      result = createInflatedPlaneGeometry(p, {
        inflateAmount: amount,
        inflateProfile: p.inflateProfile || p.curvatureProfile || 'elliptic',
        inflateSmoothPasses: p.inflateSmoothPasses ?? p.smoothPasses ?? 2,
        inflateResolution: p.inflateResolution ?? p.resolution ?? 20,
        inflateSymmetric: p.inflateSymmetric ?? p.symmetric ?? true,
        inflateRimDepth: p.inflateRimDepth ?? p.rimDepth ?? 0
      });
    } else if (!isCustomTopo && type === 'ring') {
      result = createInflatedRingGeometry(p, {
        inflateAmount: amount,
        inflateProfile: p.inflateProfile || p.curvatureProfile || 'elliptic',
        inflateResolution: p.inflateResolution ?? p.resolution ?? 16,
        inflateSymmetric: p.inflateSymmetric ?? p.symmetric ?? true,
        inflateRimDepth: p.inflateRimDepth ?? p.rimDepth ?? 0
      });
    } else {
      result = applyUniversalMeshInflate(baseGeom, {
        inflateAmount: amount,
        inflateProfile: p.inflateProfile || p.curvatureProfile || 'elliptic',
        inflateSmoothPasses: p.inflateSmoothPasses ?? p.smoothPasses ?? 2,
        inflateResolution: p.inflateResolution ?? p.resolution ?? 16,
        inflateEdgePuff: p.inflateEdgePuff ?? 0.25
      });
    }

    if (result && !hasNaNPositions(result)) {
      if (result !== baseGeom && baseGeom && typeof baseGeom.dispose === 'function') {
        baseGeom.dispose();
      }
      return result;
    }
    if (result && result !== baseGeom) result.dispose();
  } catch (err) {
    console.warn(`[shapeModifierEngine] Universal inflate fallback for '${type}':`, err);
  }
  return baseGeom;
}
