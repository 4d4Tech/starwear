/* eslint-disable react/prop-types */
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import * as THREE from 'three';
import {
  extractMeshTopology,
  buildBufferGeometryFromTopology,
  pokeFace,
  expandVertexToCircle,
  moveVertices,
  extrudeFace,
  insetFace,
  deleteFace,
  deleteVertex
} from '../utils/geometryTopologyEngine.js';
import { createPrimitiveThreeGeometry } from '../utils/geometryHelper.js';

// ============================================================================
// GEOMETRY & PICKING HELPERS
// ============================================================================

function computeFaceNormalVec(face, vertices) {
  const idxs = face?.indices;
  if (!idxs || idxs.length < 3) return new THREE.Vector3(0, 1, 0);
  // Newell's method handles quads & N-gons robustly
  const n = new THREE.Vector3(0, 0, 0);
  for (let i = 0; i < idxs.length; i++) {
    const curr = vertices[idxs[i]];
    const next = vertices[idxs[(i + 1) % idxs.length]];
    if (!curr || !next) continue;
    n.x += (curr.y - next.y) * (curr.z + next.z);
    n.y += (curr.z - next.z) * (curr.x + next.x);
    n.z += (curr.x - next.x) * (curr.y + next.y);
  }
  if (n.lengthSq() > 1e-10) {
    return n.normalize();
  }
  const v0 = vertices[idxs[0]], v1 = vertices[idxs[1]], v2 = vertices[idxs[2]];
  if (v0 && v1 && v2) {
    const e1 = new THREE.Vector3(v1.x - v0.x, v1.y - v0.y, v1.z - v0.z);
    const e2 = new THREE.Vector3(v2.x - v0.x, v2.y - v0.y, v2.z - v0.z);
    const c = new THREE.Vector3().crossVectors(e1, e2);
    if (c.lengthSq() > 1e-10) return c.normalize();
  }
  return new THREE.Vector3(0, 1, 0);
}

function buildFaceTrianglesAndOutline(faceIndicesList, topology, normalOffset = 0.003) {
  const triPositions = [];
  const outlinePositions = [];
  if (!topology?.faces || !topology?.vertices) {
    return { triPositions, outlinePositions };
  }

  for (const fIdx of faceIndicesList) {
    const face = topology.faces[fIdx];
    const idxs = face?.indices;
    if (!idxs || idxs.length < 3) continue;

    const fn = computeFaceNormalVec(face, topology.vertices);
    const ox = fn.x * normalOffset;
    const oy = fn.y * normalOffset;
    const oz = fn.z * normalOffset;
    const lox = fn.x * normalOffset * 1.4;
    const loy = fn.y * normalOffset * 1.4;
    const loz = fn.z * normalOffset * 1.4;

    const addTri = (i0, i1, i2) => {
      const v0 = topology.vertices[i0];
      const v1 = topology.vertices[i1];
      const v2 = topology.vertices[i2];
      if (v0 && v1 && v2) {
        triPositions.push(
          v0.x + ox, v0.y + oy, v0.z + oz,
          v1.x + ox, v1.y + oy, v1.z + oz,
          v2.x + ox, v2.y + oy, v2.z + oz
        );
      }
    };

    if (idxs.length === 3) {
      addTri(idxs[0], idxs[1], idxs[2]);
    } else if (idxs.length === 4) {
      addTri(idxs[0], idxs[1], idxs[2]);
      addTri(idxs[0], idxs[2], idxs[3]);
    } else {
      for (let i = 1; i < idxs.length - 1; i++) {
        addTri(idxs[0], idxs[i], idxs[i + 1]);
      }
    }

    for (let i = 0; i < idxs.length; i++) {
      const va = topology.vertices[idxs[i]];
      const vb = topology.vertices[idxs[(i + 1) % idxs.length]];
      if (va && vb) {
        outlinePositions.push(
          va.x + lox, va.y + loy, va.z + loz,
          vb.x + lox, vb.y + loy, vb.z + loz
        );
      }
    }
  }

  return { triPositions, outlinePositions };
}

function pointToSegment2D(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return { dist: Math.hypot(px - ax, py - ay), t: 0 };
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return {
    dist: Math.hypot(px - (ax + t * dx), py - (ay + t * dy)),
    t
  };
}

/**
 * Occlusion-aware, resolution-independent screen-space element picker.
 * - Face mode: directly hits the closest front surface triangle and maps to its polygon face.
 * - Vertex mode: picks closest un-occluded vertex within generous pixel radius (works at any zoom).
 * - Edge mode: picks closest un-occluded edge segment within generous pixel radius.
 * - Auto (Smart) mode: snaps to vertex (<=13px), else edge (<=9px), else face under cursor!
 */
function performSmartElementPick({
  mouseNdc,
  canvasWidth,
  canvasHeight,
  camera,
  selectMode,
  mainMesh,
  topology,
  meshRadius = 1.0,
  xraySelect = false
}) {
  if (!camera || !mainMesh || !topology) return { type: null, index: -1 };

  camera.updateMatrixWorld();
  mainMesh.updateMatrixWorld();

  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(mouseNdc, camera);

  // 1. Primary front-surface hit on mainMesh
  const surfaceHits = raycaster.intersectObject(mainMesh, false);
  const closestHit = surfaceHits.length > 0 ? surfaceHits[0] : null;
  const hitFaceIdx =
    closestHit && mainMesh.userData?.triangleToFaceIndex
      ? mainMesh.userData.triangleToFaceIndex[closestHit.faceIndex]
      : -1;

  // In pure Face mode, immediately return the exact front-most face under cursor!
  if (selectMode === 'face') {
    if (hitFaceIdx !== undefined && hitFaceIdx >= 0 && hitFaceIdx < (topology.faces?.length || 0)) {
      return { type: 'face', index: hitFaceIdx };
    }
    return { type: null, index: -1 };
  }

  const curPx = (mouseNdc.x * 0.5 + 0.5) * canvasWidth;
  const curPy = (-mouseNdc.y * 0.5 + 0.5) * canvasHeight;

  // Build quick lookup of vertices & edges belonging to the hit front face (priority!)
  const hitFaceVertSet = new Set();
  const hitFaceEdgeSet = new Set();
  if (hitFaceIdx !== undefined && hitFaceIdx >= 0 && topology.faces?.[hitFaceIdx]) {
    const fIdxs = topology.faces[hitFaceIdx].indices || [];
    for (let i = 0; i < fIdxs.length; i++) {
      const a = fIdxs[i];
      const b = fIdxs[(i + 1) % fIdxs.length];
      hitFaceVertSet.add(a);
      hitFaceEdgeSet.add(a < b ? `${a}_${b}` : `${b}_${a}`);
    }
  }

  const occlRay = new THREE.Raycaster();
  const occlEps = Math.max(0.02, meshRadius * 0.035);
  const isPointUnoccluded = (pt3D, priorityOnHitFace = false) => {
    if (xraySelect || priorityOnHitFace) return true;
    const dir = new THREE.Vector3().subVectors(pt3D, camera.position);
    const dist = dir.length();
    if (dist < 1e-5) return true;
    dir.divideScalar(dist);
    occlRay.set(camera.position, dir);
    const hits = occlRay.intersectObject(mainMesh, false);
    if (hits.length === 0) return true;
    return hits[0].distance >= dist - occlEps;
  };

  const projVec = new THREE.Vector3();
  const projectPt = (v) => {
    projVec.set(v.x, v.y, v.z);
    const camDist = camera.position.distanceTo(projVec);
    projVec.project(camera);
    return {
      px: (projVec.x * 0.5 + 0.5) * canvasWidth,
      py: (-projVec.y * 0.5 + 0.5) * canvasHeight,
      inFront: projVec.z >= -1 && projVec.z <= 1,
      camDist
    };
  };

  // 2. Vertex screen-space search (for 'vertex' and 'auto' modes)
  if (selectMode === 'vertex' || selectMode === 'auto') {
    const maxPx = selectMode === 'auto' ? 13 : 22;
    const candidates = [];

    for (let vIdx = 0; vIdx < (topology.vertices?.length || 0); vIdx++) {
      const v = topology.vertices[vIdx];
      if (!v || v.dissolved) continue;
      const p = projectPt(v);
      if (!p.inFront) continue;
      const dPx = Math.hypot(p.px - curPx, p.py - curPy);
      const onHitFace = hitFaceVertSet.has(vIdx);
      const limit = onHitFace ? maxPx + 4 : maxPx;
      if (dPx <= limit) {
        candidates.push({ vIdx, dPx, camDist: p.camDist, onHitFace, pt: new THREE.Vector3(v.x, v.y, v.z) });
      }
    }

    // Sort by pixel distance (with slight priority for front/hit-face vertices)
    candidates.sort((a, b) => {
      const scoreA = a.dPx - (a.onHitFace ? 4 : 0) + a.camDist * 0.15;
      const scoreB = b.dPx - (b.onHitFace ? 4 : 0) + b.camDist * 0.15;
      return scoreA - scoreB;
    });

    for (const cand of candidates) {
      if (isPointUnoccluded(cand.pt, cand.onHitFace)) {
        return { type: 'vertex', index: cand.vIdx };
      }
    }
  }

  // 3. Edge screen-space search (for 'edge' and 'auto' modes)
  if (selectMode === 'edge' || selectMode === 'auto') {
    const maxPx = selectMode === 'auto' ? 9 : 18;
    const candidates = [];

    for (let eIdx = 0; eIdx < (topology.edges?.length || 0); eIdx++) {
      const edge = topology.edges[eIdx];
      if (!edge) continue;
      const vA = topology.vertices[edge.a];
      const vB = topology.vertices[edge.b];
      if (!vA || !vB || vA.dissolved || vB.dissolved) continue;

      const pA = projectPt(vA);
      const pB = projectPt(vB);
      if (!pA.inFront && !pB.inFront) continue;

      const { dist: dPx, t } = pointToSegment2D(curPx, curPy, pA.px, pA.py, pB.px, pB.py);
      const ek = edge.a < edge.b ? `${edge.a}_${edge.b}` : `${edge.b}_${edge.a}`;
      const onHitFace = hitFaceEdgeSet.has(ek);
      const limit = onHitFace ? maxPx + 4 : maxPx;
      if (dPx <= limit) {
        const samplePt = new THREE.Vector3(
          vA.x + (vB.x - vA.x) * t,
          vA.y + (vB.y - vA.y) * t,
          vA.z + (vB.z - vA.z) * t
        );
        const camDist = camera.position.distanceTo(samplePt);
        candidates.push({ eIdx, dPx, camDist, onHitFace, pt: samplePt });
      }
    }

    candidates.sort((a, b) => {
      const scoreA = a.dPx - (a.onHitFace ? 4 : 0) + a.camDist * 0.15;
      const scoreB = b.dPx - (b.onHitFace ? 4 : 0) + b.camDist * 0.15;
      return scoreA - scoreB;
    });

    for (const cand of candidates) {
      if (isPointUnoccluded(cand.pt, cand.onHitFace)) {
        return { type: 'edge', index: cand.eIdx };
      }
    }
  }

  // 4. In Auto mode, fall back to the face directly under cursor
  if (selectMode === 'auto') {
    if (hitFaceIdx !== undefined && hitFaceIdx >= 0 && hitFaceIdx < (topology.faces?.length || 0)) {
      return { type: 'face', index: hitFaceIdx };
    }
  }

  return { type: null, index: -1 };
}

/**
 * Updates vivid, non-z-fighting 3D hover overlays (face fill + bright perimeter outline,
 * glowing edge bar, or glowing vertex halo) in-place with zero React re-renders.
 */
function updateHoverOverlays(hovered, topology, overlays, meshRadius = 1.0, camDist = 2.8) {
  const { hoverFaceFill, hoverFaceOutline, hoverEdgeMesh, hoverVertexMesh } = overlays || {};
  const hideAll = () => {
    if (hoverFaceFill) hoverFaceFill.visible = false;
    if (hoverFaceOutline) hoverFaceOutline.visible = false;
    if (hoverEdgeMesh) hoverEdgeMesh.visible = false;
    if (hoverVertexMesh) hoverVertexMesh.visible = false;
  };

  if (!hovered || hovered.index === -1 || !topology) {
    hideAll();
    return;
  }

  hideAll();

  if (hovered.type === 'face' && hoverFaceFill && hoverFaceOutline) {
    const offset = Math.max(0.0025, meshRadius * 0.004);
    const { triPositions, outlinePositions } = buildFaceTrianglesAndOutline(
      [hovered.index],
      topology,
      offset
    );

    if (triPositions.length > 0) {
      if (hoverFaceFill.geometry) hoverFaceFill.geometry.dispose();
      const fillGeom = new THREE.BufferGeometry();
      fillGeom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(triPositions), 3));
      fillGeom.computeVertexNormals();
      fillGeom.computeBoundingSphere();
      hoverFaceFill.geometry = fillGeom;
      hoverFaceFill.visible = true;
    }

    if (outlinePositions.length > 0) {
      if (hoverFaceOutline.geometry) hoverFaceOutline.geometry.dispose();
      const lineGeom = new THREE.BufferGeometry();
      lineGeom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(outlinePositions), 3));
      lineGeom.computeBoundingSphere();
      hoverFaceOutline.geometry = lineGeom;
      hoverFaceOutline.visible = true;
    }
  } else if (hovered.type === 'edge' && hoverEdgeMesh && topology.edges?.[hovered.index]) {
    const edge = topology.edges[hovered.index];
    const pA = topology.vertices[edge.a];
    const pB = topology.vertices[edge.b];
    if (pA && pB && !pA.dissolved && !pB.dissolved) {
      const vA = new THREE.Vector3(pA.x, pA.y, pA.z);
      const vB = new THREE.Vector3(pB.x, pB.y, pB.z);
      const mid = new THREE.Vector3().addVectors(vA, vB).multiplyScalar(0.5);
      const len = vA.distanceTo(vB);
      const dir = new THREE.Vector3().subVectors(vB, vA).normalize();
      const radiusScale = Math.max(0.5, camDist * 0.42);

      hoverEdgeMesh.position.copy(mid);
      hoverEdgeMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      hoverEdgeMesh.scale.set(radiusScale, Math.max(0.01, len), radiusScale);
      hoverEdgeMesh.visible = true;
    }
  } else if (hovered.type === 'vertex' && hoverVertexMesh && topology.vertices?.[hovered.index]) {
    const v = topology.vertices[hovered.index];
    if (v && !v.dissolved) {
      hoverVertexMesh.position.set(v.x, v.y, v.z);
      const s = Math.max(0.4, camDist * 0.45);
      hoverVertexMesh.scale.setScalar(s);
      hoverVertexMesh.visible = true;
    }
  }
}

// ============================================================================
// MAIN COMPONENT
// ============================================================================

export default function EditGeometryModal({
  isOpen = false,
  onClose,
  targetGeometry = null,
  onSaveTopology,
  appInstance = null
}) {
  // Selection Mode: 'auto' (Smart Pick) | 'vertex' | 'edge' | 'face'
  const [selectMode, setSelectMode] = useState('auto');
  const [interactionTool, setInteractionTool] = useState('select'); // 'select' (orbit + click) | 'drag' (direct 3D drag move)
  const [selectedVertices, setSelectedVertices] = useState([]);
  const [selectedEdges, setSelectedEdges] = useState([]);
  const [selectedFaces, setSelectedFaces] = useState([]);

  // Topology state
  const [topology, setTopology] = useState(null);
  const [history, setHistory] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(-1);

  // View settings
  const [viewAngle, setViewAngle] = useState('perspective');
  const [showWireframe, setShowWireframe] = useState(true);
  const [showVertices, setShowVertices] = useState(true);
  const [showFaces, setShowFaces] = useState(false);
  const [showNormals, setShowNormals] = useState(false);
  const [xraySelect, setXraySelect] = useState(false);
  const [showElementList, setShowElementList] = useState(true);

  // Move / Transform Tools
  const [moveStep, setMoveStep] = useState(0.05);

  // View 4 Feature: "Expand Vertex into Circle / Face" parameters
  const [circleRadius, setCircleRadius] = useState(0.25);
  const [circleSegments, setCircleSegments] = useState(16);
  const [circleHeightOffset, setCircleHeightOffset] = useState(0.0);

  // Face Extrude / Inset parameters
  const [extrudeDistance, setExtrudeDistance] = useState(0.2);
  const [insetAmount, setInsetAmount] = useState(0.15);

  // Status Feedback banner
  const [statusMessage, setStatusMessage] = useState('');

  // 3D Canvas & Scene Refs
  const viewportContainerRef = useRef(null);
  const canvasRef = useRef(null);
  const hoverBadgeRef = useRef(null);
  const sceneRef = useRef(null);
  const rendererRef = useRef(null);
  const cameraRef = useRef(null);
  const animFrameRef = useRef(null);
  const dynamicGroupRef = useRef(null);
  const meshRef = useRef(null);
  const vertexHandleMeshesRef = useRef([]);
  const meshRadiusRef = useRef(1.0);

  const hoverOverlaysRef = useRef({
    hoverFaceFill: null,
    hoverFaceOutline: null,
    hoverEdgeMesh: null,
    hoverVertexMesh: null
  });
  const hoveredElementRef = useRef({ type: null, index: -1 });
  const mouseRef = useRef(new THREE.Vector2());

  // Orbit, Pan & Direct 3D Drag state
  const orbitRef = useRef({
    isOrbiting: false,
    isPanning: false,
    isDraggingElements: false,
    pointerDownOnCanvas: false,
    downX: 0,
    downY: 0,
    lastX: 0,
    lastY: 0,
    yaw: 0.65,
    pitch: 0.45,
    distance: 2.8,
    target: new THREE.Vector3(0, 0, 0),
    dragPlane: new THREE.Plane(),
    dragStartWorld: new THREE.Vector3(),
    dragOrigTopo: null,
    dragVertIndices: [],
    dragHasMoved: false
  });

  // Refs synced with latest state for pointer handlers without re-binding listeners constantly
  const latestRef = useRef({
    topology,
    selectMode,
    interactionTool,
    selectedVertices,
    selectedEdges,
    selectedFaces,
    xraySelect
  });
  latestRef.current = {
    topology,
    selectMode,
    interactionTool,
    selectedVertices,
    selectedEdges,
    selectedFaces,
    xraySelect
  };

  // Update DOM hover readout pill without triggering React re-renders
  const updateHoverBadge = useCallback((match, topo) => {
    const el = hoverBadgeRef.current;
    if (!el) return;
    if (!match || match.index === -1 || !topo) {
      el.style.opacity = '0';
      return;
    }
    el.style.opacity = '1';
    if (match.type === 'face') {
      const f = topo.faces?.[match.index];
      const nVerts = f?.indices?.length || 3;
      const shapeWord = nVerts === 3 ? 'Tri' : nVerts === 4 ? 'Quad' : `${nVerts}-gon`;
      el.textContent = `Face #${match.index} (${shapeWord}) • Click to select`;
      el.style.borderColor = 'rgba(56, 189, 248, 0.7)';
      el.style.color = '#7dd3fc';
    } else if (match.type === 'edge') {
      const e = topo.edges?.[match.index];
      el.textContent = `Edge #${match.index} (V${e?.a}–V${e?.b}) • Click to select`;
      el.style.borderColor = 'rgba(245, 158, 11, 0.7)';
      el.style.color = '#fcd34d';
    } else if (match.type === 'vertex') {
      const v = topo.vertices?.[match.index];
      const coords = v ? `(${v.x.toFixed(2)}, ${v.y.toFixed(2)}, ${v.z.toFixed(2)})` : '';
      el.textContent = `Vertex #${match.index} ${coords} • Click to select`;
      el.style.borderColor = 'rgba(20, 184, 166, 0.7)';
      el.style.color = '#5eead4';
    }
  }, []);

  // Push history snapshot
  const pushHistory = useCallback((newTopo, description = '') => {
    if (!newTopo) return;
    const cloned = JSON.parse(JSON.stringify(newTopo));
    setHistory((prev) => {
      const nextHist = prev.slice(0, historyIndex + 1);
      return [...nextHist, cloned];
    });
    setHistoryIndex((prev) => prev + 1);
    setTopology(cloned);
    if (description) {
      setStatusMessage(description);
      setTimeout(() => setStatusMessage(''), 3500);
    }
  }, [historyIndex]);

  const handleUndo = useCallback(() => {
    if (historyIndex > 0) {
      const newIdx = historyIndex - 1;
      setHistoryIndex(newIdx);
      const snapshot = JSON.parse(JSON.stringify(history[newIdx]));
      setTopology(snapshot);
      setSelectedVertices([]);
      setSelectedEdges([]);
      setSelectedFaces([]);
      setStatusMessage('Undo last action');
      setTimeout(() => setStatusMessage(''), 2500);
    }
  }, [history, historyIndex]);

  const handleRedo = useCallback(() => {
    if (historyIndex < history.length - 1) {
      const newIdx = historyIndex + 1;
      setHistoryIndex(newIdx);
      const snapshot = JSON.parse(JSON.stringify(history[newIdx]));
      setTopology(snapshot);
      setSelectedVertices([]);
      setSelectedEdges([]);
      setSelectedFaces([]);
      setStatusMessage('Redo action');
      setTimeout(() => setStatusMessage(''), 2500);
    }
  }, [history, historyIndex]);

  // Helper: Auto-frame camera distance & target to fit topology comfortably
  const frameTopologyInCamera = useCallback((topo) => {
    if (!topo?.vertices?.length) return;
    const box = new THREE.Box3();
    let count = 0;
    for (const v of topo.vertices) {
      if (!v || v.dissolved) continue;
      box.expandByPoint(new THREE.Vector3(v.x, v.y, v.z));
      count++;
    }
    if (count === 0) return;
    const sphere = new THREE.Sphere();
    box.getBoundingSphere(sphere);
    const radius = Math.max(0.25, sphere.radius || 0.8);
    meshRadiusRef.current = radius;
    const ob = orbitRef.current;
    ob.target.copy(sphere.center);
    ob.distance = Math.max(1.1, Math.min(12, radius * 3.1));
  }, []);

  // Initialize Topology from targetGeometry whenever modal opens
  useEffect(() => {
    if (!isOpen || !targetGeometry) return;

    let initialTopo = null;
    const existingTopo = targetGeometry.params?.customTopology || targetGeometry.customTopology;

    if (existingTopo && Array.isArray(existingTopo.vertices) && existingTopo.vertices.length > 0) {
      initialTopo = JSON.parse(JSON.stringify(existingTopo));
    } else {
      const geomType = targetGeometry.type || 'box';
      const geomParams = targetGeometry.params || {};
      const baseThreeGeom = createPrimitiveThreeGeometry(geomType, geomParams, THREE);
      if (baseThreeGeom) {
        initialTopo = extractMeshTopology(baseThreeGeom);
        baseThreeGeom.dispose();
      }
    }

    if (initialTopo) {
      setTopology(initialTopo);
      setHistory([JSON.parse(JSON.stringify(initialTopo))]);
      setHistoryIndex(0);
      setSelectedVertices([]);
      setSelectedEdges([]);
      setSelectedFaces([]);
      setInteractionTool('select');
      frameTopologyInCamera(initialTopo);
    }
  }, [isOpen, targetGeometry, frameTopologyInCamera]);

  // Update Camera based on viewAngle preset
  const applyViewPreset = (angle) => {
    setViewAngle(angle);
    const ob = orbitRef.current;
    if (angle === 'top') {
      ob.yaw = 0;
      ob.pitch = Math.PI * 0.495;
    } else if (angle === 'side') {
      ob.yaw = Math.PI * 0.5;
      ob.pitch = 0;
    } else if (angle === 'front') {
      ob.yaw = 0;
      ob.pitch = 0;
    } else {
      ob.yaw = 0.65;
      ob.pitch = 0.45;
    }
    if (topology) frameTopologyInCamera(topology);
  };

  // ============================================================================
  // EFFECT 1: Persistent WebGL Renderer, Scene, Camera, ResizeObserver & Loop
  // Cleanly created on modal open and fully disposed on close (fixes stale canvas!)
  // ============================================================================
  useEffect(() => {
    if (!isOpen || !canvasRef.current) return;

    const canvas = canvasRef.current;
    const container = viewportContainerRef.current || canvas.parentElement;

    const getDimensions = () => {
      const w = Math.max(100, container?.clientWidth || canvas.clientWidth || 640);
      const h = Math.max(100, container?.clientHeight || canvas.clientHeight || 480);
      return { w, h };
    };

    const { w: initW, h: initH } = getDimensions();

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(initW, initH, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    // Studio Lighting
    const ambLight = new THREE.AmbientLight(0xffffff, 0.85);
    scene.add(ambLight);

    const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x1e293b, 0.6);
    scene.add(hemiLight);

    const dirLight1 = new THREE.DirectionalLight(0xffffff, 1.6);
    dirLight1.position.set(4, 6, 5);
    dirLight1.castShadow = true;
    scene.add(dirLight1);

    const dirLight2 = new THREE.DirectionalLight(0x38bdf8, 0.75);
    dirLight2.position.set(-4, -2, -4);
    scene.add(dirLight2);

    // Subtle floor grid
    const grid = new THREE.GridHelper(6, 24, 0x334155, 0x1e293b);
    grid.position.y = -1.0;
    scene.add(grid);

    // Group for mesh, wireframe & selection overlays (rebuilt when topology/selection changes)
    const dynamicGroup = new THREE.Group();
    dynamicGroup.name = 'edit_dynamic_group';
    scene.add(dynamicGroup);
    dynamicGroupRef.current = dynamicGroup;

    // Persistent Vivid Hover Overlays (updated in-place on pointermove — zero flicker!)
    const hoverFaceFillMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthTest: true,
      depthWrite: false
    });
    const hoverFaceFill = new THREE.Mesh(new THREE.BufferGeometry(), hoverFaceFillMat);
    hoverFaceFill.visible = false;
    hoverFaceFill.renderOrder = 15;
    scene.add(hoverFaceFill);

    const hoverFaceOutlineMat = new THREE.LineBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.95,
      depthTest: true
    });
    const hoverFaceOutline = new THREE.LineSegments(new THREE.BufferGeometry(), hoverFaceOutlineMat);
    hoverFaceOutline.visible = false;
    hoverFaceOutline.renderOrder = 20;
    scene.add(hoverFaceOutline);

    const hoverEdgeMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      depthTest: false,
      depthWrite: false
    });
    const hoverEdgeMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 1, 10), hoverEdgeMat);
    hoverEdgeMesh.visible = false;
    hoverEdgeMesh.renderOrder = 25;
    scene.add(hoverEdgeMesh);

    const hoverVertexMat = new THREE.MeshBasicMaterial({
      color: 0x2dd4bf,
      depthTest: false,
      depthWrite: false
    });
    const hoverVertexMesh = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 12), hoverVertexMat);
    hoverVertexMesh.visible = false;
    hoverVertexMesh.renderOrder = 30;
    scene.add(hoverVertexMesh);

    hoverOverlaysRef.current = {
      hoverFaceFill,
      hoverFaceOutline,
      hoverEdgeMesh,
      hoverVertexMesh
    };

    const camera = new THREE.PerspectiveCamera(40, initW / initH, 0.05, 80);
    cameraRef.current = camera;

    // Keep renderer & camera aspect strictly synced to displayed canvas dimensions
    const syncSize = () => {
      const { w, h } = getDimensions();
      if (w > 0 && h > 0) {
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      }
    };

    let resizeObserver = null;
    if (typeof ResizeObserver !== 'undefined' && container) {
      resizeObserver = new ResizeObserver(syncSize);
      resizeObserver.observe(container);
    }
    window.addEventListener('resize', syncSize);
    // Catch post-layout flex stabilization on first frame
    const rafSizeId = requestAnimationFrame(syncSize);

    // Smooth Render Loop with camera-distance-scaled vertex dots
    const ob = orbitRef.current;
    const render = () => {
      const cx = ob.target.x + ob.distance * Math.sin(ob.yaw) * Math.cos(ob.pitch);
      const cy = ob.target.y + ob.distance * Math.sin(ob.pitch);
      const cz = ob.target.z + ob.distance * Math.cos(ob.yaw) * Math.cos(ob.pitch);

      camera.position.set(cx, cy, cz);
      camera.lookAt(ob.target);

      // Scale vertex dots gently with camera distance so they are ALWAYS crisp & legible
      const handleScale = Math.max(0.35, ob.distance * 0.36);
      const vMeshes = vertexHandleMeshesRef.current;
      for (let i = 0; i < vMeshes.length; i++) {
        const m = vMeshes[i];
        const base = m.userData?.isSelected ? 1.45 : 1.0;
        m.scale.setScalar(handleScale * base);
      }

      renderer.render(scene, camera);
      animFrameRef.current = requestAnimationFrame(render);
    };
    render();

    return () => {
      cancelAnimationFrame(rafSizeId);
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (resizeObserver) resizeObserver.disconnect();
      window.removeEventListener('resize', syncSize);

      // Dispose dynamic & hover resources cleanly
      scene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });

      renderer.dispose();
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      dynamicGroupRef.current = null;
      meshRef.current = null;
      vertexHandleMeshesRef.current = [];
      hoverOverlaysRef.current = {
        hoverFaceFill: null,
        hoverFaceOutline: null,
        hoverEdgeMesh: null,
        hoverVertexMesh: null
      };
    };
  }, [isOpen]);

  // Sync xraySelect depthTest on hover overlays
  useEffect(() => {
    const ov = hoverOverlaysRef.current;
    if (ov.hoverFaceFill?.material) ov.hoverFaceFill.material.depthTest = !xraySelect;
    if (ov.hoverFaceOutline?.material) ov.hoverFaceOutline.material.depthTest = !xraySelect;
  }, [xraySelect]);

  // ============================================================================
  // EFFECT 2: Rebuild Mesh, Wireframe, Handles & Selection Overlays in-place
  // ============================================================================
  useEffect(() => {
    const dynamicGroup = dynamicGroupRef.current;
    if (!isOpen || !topology || !dynamicGroup) return;

    // Dispose previous children in dynamicGroup
    while (dynamicGroup.children.length > 0) {
      const child = dynamicGroup.children[0];
      dynamicGroup.remove(child);
      child.traverse((node) => {
        if (node.geometry) node.geometry.dispose();
        if (node.material) {
          if (Array.isArray(node.material)) node.material.forEach((m) => m.dispose());
          else node.material.dispose();
        }
      });
    }
    meshRef.current = null;
    vertexHandleMeshesRef.current = [];

    // 1. Main Shaded Surface Mesh with deterministic triangle -> face lookup table
    const builtGeom = buildBufferGeometryFromTopology(topology, THREE);
    const surfaceMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(targetGeometry?.color || '#0284c7'),
      roughness: 0.38,
      metalness: 0.12,
      side: THREE.DoubleSide,
      flatShading: true,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1
    });
    const mainMesh = new THREE.Mesh(builtGeom, surfaceMat);
    mainMesh.castShadow = true;
    mainMesh.receiveShadow = true;

    const triangleToFaceIndex = [];
    if (topology.faces) {
      topology.faces.forEach((f, fIdx) => {
        const idxs = f.indices;
        if (!idxs || idxs.length < 3) return;
        if (idxs.length === 3) {
          triangleToFaceIndex.push(fIdx);
        } else if (idxs.length === 4) {
          triangleToFaceIndex.push(fIdx, fIdx);
        } else {
          for (let i = 1; i < idxs.length - 1; i++) {
            triangleToFaceIndex.push(fIdx);
          }
        }
      });
    }
    mainMesh.userData = { isMainSurface: true, triangleToFaceIndex };
    dynamicGroup.add(mainMesh);
    meshRef.current = mainMesh;

    // Update bounding radius for proportional overlay offsets
    builtGeom.computeBoundingSphere();
    if (builtGeom.boundingSphere?.radius > 0.05) {
      meshRadiusRef.current = builtGeom.boundingSphere.radius;
    }

    // 2. Crisp Polygon Edge Wireframe (draws actual polygon edges, NOT messy internal quad diagonals!)
    if (showWireframe && topology.edges?.length > 0) {
      const edgeLineCoords = [];
      for (const edge of topology.edges) {
        const pA = topology.vertices[edge.a];
        const pB = topology.vertices[edge.b];
        if (!pA || !pB || pA.dissolved || pB.dissolved) continue;
        edgeLineCoords.push(pA.x, pA.y, pA.z, pB.x, pB.y, pB.z);
      }
      if (edgeLineCoords.length > 0) {
        const wireGeom = new THREE.BufferGeometry();
        wireGeom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(edgeLineCoords), 3));
        const wireMat = new THREE.LineBasicMaterial({
          color: selectMode === 'edge' ? 0x7dd3fc : 0x38bdf8,
          transparent: true,
          opacity: selectMode === 'edge' ? 0.9 : 0.65
        });
        const wireLines = new THREE.LineSegments(wireGeom, wireMat);
        wireLines.renderOrder = 5;
        dynamicGroup.add(wireLines);
      }
    }

    // 3. Visible Vertex Handle Dots (scaled dynamically by camera distance in render loop)
    if (showVertices || selectMode === 'vertex' || selectMode === 'auto') {
      const vertGeom = new THREE.SphereGeometry(0.017, 10, 10);
      const vMeshList = [];
      const activeVertSet = new Set(selectedVertices);

      // Highlight vertices belonging to selected edges/faces subtly too
      const showUnselected = selectMode === 'vertex' || selectMode === 'auto' || showVertices;
      topology.vertices.forEach((v, vIdx) => {
        if (!v || v.dissolved) return;
        const isSelected = activeVertSet.has(vIdx);
        if (!isSelected && !showUnselected) return;

        const vertMat = new THREE.MeshBasicMaterial({
          color: isSelected ? 0xf43f5e : (selectMode === 'vertex' ? 0x38bdf8 : 0x94a3b8),
          depthTest: !isSelected && !xraySelect,
          depthWrite: false
        });
        const vSphere = new THREE.Mesh(vertGeom, vertMat);
        vSphere.position.set(v.x, v.y, v.z);
        vSphere.renderOrder = isSelected ? 22 : 8;
        vSphere.userData = { isSelected };
        dynamicGroup.add(vSphere);
        vMeshList.push(vSphere);
      });
      vertexHandleMeshesRef.current = vMeshList;
    }

    // 4. Selected Edge Glowing 3D Tubes
    if (selectedEdges.length > 0 && topology.edges) {
      const selEdgeMat = new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        depthTest: false,
        depthWrite: false
      });
      const tubeRadius = Math.max(0.008, meshRadiusRef.current * 0.012);
      selectedEdges.forEach((eIdx) => {
        const edge = topology.edges[eIdx];
        if (!edge) return;
        const pA = topology.vertices[edge.a];
        const pB = topology.vertices[edge.b];
        if (!pA || !pB || pA.dissolved || pB.dissolved) return;
        const vA = new THREE.Vector3(pA.x, pA.y, pA.z);
        const vB = new THREE.Vector3(pB.x, pB.y, pB.z);
        const mid = new THREE.Vector3().addVectors(vA, vB).multiplyScalar(0.5);
        const len = vA.distanceTo(vB);
        const dir = new THREE.Vector3().subVectors(vB, vA).normalize();
        const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);

        const selCyl = new THREE.Mesh(new THREE.CylinderGeometry(tubeRadius, tubeRadius, Math.max(0.02, len), 10), selEdgeMat);
        selCyl.position.copy(mid);
        selCyl.quaternion.copy(quat);
        selCyl.renderOrder = 20;
        dynamicGroup.add(selCyl);
      });
    }

    // 5. Face Center Dots & Optional Normal Arrows
    if (showFaces || showNormals || selectMode === 'face') {
      const dotGeom = new THREE.SphereGeometry(Math.max(0.008, meshRadiusRef.current * 0.012), 8, 8);
      const selFaceSet = new Set(selectedFaces);
      topology.faces.forEach((f, fIdx) => {
        const idxs = f.indices;
        if (!idxs || idxs.length < 3) return;
        let cx = 0, cy = 0, cz = 0;
        idxs.forEach((idx) => {
          const v = topology.vertices[idx];
          if (v) { cx += v.x; cy += v.y; cz += v.z; }
        });
        cx /= idxs.length; cy /= idxs.length; cz /= idxs.length;
        const fn = computeFaceNormalVec(f, topology.vertices);
        const isSel = selFaceSet.has(fIdx);
        const offset = Math.max(0.004, meshRadiusRef.current * 0.008);

        if (showFaces || selectMode === 'face') {
          const dotMat = new THREE.MeshBasicMaterial({
            color: isSel ? 0xf0abfc : 0x22d3ee,
            depthTest: !xraySelect
          });
          const dot = new THREE.Mesh(dotGeom, dotMat);
          dot.position.set(cx + fn.x * offset, cy + fn.y * offset, cz + fn.z * offset);
          dot.scale.setScalar(isSel ? 1.5 : 1.0);
          dot.renderOrder = 10;
          dynamicGroup.add(dot);
        }

        if (showNormals) {
          const arrowLen = Math.max(0.08, meshRadiusRef.current * 0.18);
          const arrow = new THREE.ArrowHelper(
            fn,
            new THREE.Vector3(cx, cy, cz),
            arrowLen,
            isSel ? 0xe879f9 : 0x22d3ee,
            arrowLen * 0.28,
            arrowLen * 0.16
          );
          dynamicGroup.add(arrow);
        }
      });
    }

    // 6. Vivid Selected Face Fill + Bright Perimeter Outline
    if (selectedFaces.length > 0) {
      const offset = Math.max(0.003, meshRadiusRef.current * 0.005);
      const { triPositions, outlinePositions } = buildFaceTrianglesAndOutline(
        selectedFaces,
        topology,
        offset
      );

      if (triPositions.length > 0) {
        const selFillGeom = new THREE.BufferGeometry();
        selFillGeom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(triPositions), 3));
        selFillGeom.computeVertexNormals();
        const selFillMat = new THREE.MeshBasicMaterial({
          color: 0xa855f7,
          transparent: true,
          opacity: 0.48,
          side: THREE.DoubleSide,
          depthTest: !xraySelect,
          depthWrite: false
        });
        const selFillMesh = new THREE.Mesh(selFillGeom, selFillMat);
        selFillMesh.renderOrder = 12;
        dynamicGroup.add(selFillMesh);
      }

      if (outlinePositions.length > 0) {
        const selOutGeom = new THREE.BufferGeometry();
        selOutGeom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(outlinePositions), 3));
        const selOutMat = new THREE.LineBasicMaterial({
          color: 0xf0abfc,
          depthTest: !xraySelect
        });
        const selOutLines = new THREE.LineSegments(selOutGeom, selOutMat);
        selOutLines.renderOrder = 18;
        dynamicGroup.add(selOutLines);
      }
    }
  }, [
    isOpen,
    topology,
    selectMode,
    selectedVertices,
    selectedEdges,
    selectedFaces,
    showWireframe,
    showVertices,
    showFaces,
    showNormals,
    xraySelect,
    targetGeometry
  ]);

  // ============================================================================
  // EFFECT 3: Pointer Interactions (Orbit, Pan, Zoom, Direct 3D Drag, Smart Pick)
  // ============================================================================
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !isOpen) return;

    const ob = orbitRef.current;
    const dragRaycaster = new THREE.Raycaster();

    const getAllSelectedVertexIndices = () => {
      const { topology: topo, selectedVertices: sv, selectedEdges: se, selectedFaces: sf } = latestRef.current;
      const set = new Set(sv);
      if (topo?.edges) {
        se.forEach((eIdx) => {
          const edge = topo.edges[eIdx];
          if (edge) { set.add(edge.a); set.add(edge.b); }
        });
      }
      if (topo?.faces) {
        sf.forEach((fIdx) => {
          const face = topo.faces[fIdx];
          if (face?.indices) face.indices.forEach((vi) => set.add(vi));
        });
      }
      return Array.from(set);
    };

    const onPointerDown = (e) => {
      ob.pointerDownOnCanvas = true;
      ob.downX = e.clientX;
      ob.downY = e.clientY;
      ob.lastX = e.clientX;
      ob.lastY = e.clientY;
      ob.dragHasMoved = false;

      // Right/Middle button or Alt+Left = Pan
      if (e.button === 2 || e.button === 1 || (e.altKey && e.button === 0)) {
        ob.isPanning = true;
        return;
      }

      if (e.button === 0) {
        const { interactionTool: tool, topology: topo } = latestRef.current;
        const selVerts = getAllSelectedVertexIndices();

        // Direct 3D Drag Move mode if elements are selected
        if (tool === 'drag' && selVerts.length > 0 && topo && cameraRef.current) {
          const centroid = new THREE.Vector3();
          selVerts.forEach((vi) => {
            const v = topo.vertices[vi];
            if (v) centroid.add(new THREE.Vector3(v.x, v.y, v.z));
          });
          centroid.divideScalar(selVerts.length);

          const camDir = new THREE.Vector3();
          cameraRef.current.getWorldDirection(camDir);
          ob.dragPlane.setFromNormalAndCoplanarPoint(camDir.negate(), centroid);

          const rect = canvas.getBoundingClientRect();
          mouseRef.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          mouseRef.current.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
          dragRaycaster.setFromCamera(mouseRef.current, cameraRef.current);

          if (dragRaycaster.ray.intersectPlane(ob.dragPlane, ob.dragStartWorld)) {
            ob.isDraggingElements = true;
            ob.dragOrigTopo = JSON.parse(JSON.stringify(topo));
            ob.dragVertIndices = selVerts;
            canvas.style.cursor = 'grabbing';
            return;
          }
        }

        ob.isOrbiting = true;
      }
    };

    const onPointerMove = (e) => {
      const dx = e.clientX - ob.lastX;
      const dy = e.clientY - ob.lastY;
      ob.lastX = e.clientX;
      ob.lastY = e.clientY;

      if (ob.isPanning) {
        const panSpeed = 0.0025 * ob.distance;
        ob.target.x -= dx * panSpeed * Math.cos(ob.yaw);
        ob.target.z += dx * panSpeed * Math.sin(ob.yaw);
        ob.target.y += dy * panSpeed;
        return;
      }

      if (ob.isDraggingElements && ob.dragOrigTopo && cameraRef.current) {
        const rect = canvas.getBoundingClientRect();
        mouseRef.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        mouseRef.current.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        dragRaycaster.setFromCamera(mouseRef.current, cameraRef.current);
        const currWorld = new THREE.Vector3();
        if (dragRaycaster.ray.intersectPlane(ob.dragPlane, currWorld)) {
          const delta = new THREE.Vector3().subVectors(currWorld, ob.dragStartWorld);
          if (delta.lengthSq() > 1e-6) {
            ob.dragHasMoved = true;
            const liveTopo = JSON.parse(JSON.stringify(ob.dragOrigTopo));
            moveVertices(liveTopo, ob.dragVertIndices, { x: delta.x, y: delta.y, z: delta.z });
            setTopology(liveTopo);
          }
        }
        return;
      }

      if (ob.isOrbiting) {
        ob.yaw -= dx * 0.008;
        ob.pitch = Math.max(-Math.PI * 0.49, Math.min(Math.PI * 0.49, ob.pitch + dy * 0.008));
        return;
      }

      // Hover picking ONLY when pointer is inside the canvas bounding box
      const rect = canvas.getBoundingClientRect();
      if (
        rect.width <= 0 ||
        rect.height <= 0 ||
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      ) {
        if (hoveredElementRef.current.index !== -1) {
          hoveredElementRef.current = { type: null, index: -1 };
          updateHoverOverlays(null, latestRef.current.topology, hoverOverlaysRef.current, meshRadiusRef.current, ob.distance);
          updateHoverBadge(null, null);
        }
        return;
      }

      mouseRef.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouseRef.current.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      const { topology: topo, selectMode: mode, xraySelect: xray, interactionTool: tool } = latestRef.current;
      if (cameraRef.current && meshRef.current && topo) {
        const match = performSmartElementPick({
          mouseNdc: mouseRef.current,
          canvasWidth: rect.width,
          canvasHeight: rect.height,
          camera: cameraRef.current,
          selectMode: mode,
          mainMesh: meshRef.current,
          topology: topo,
          meshRadius: meshRadiusRef.current,
          xraySelect: xray
        });

        hoveredElementRef.current = match;
        canvas.style.cursor = match.index !== -1 ? (tool === 'drag' ? 'grab' : 'pointer') : 'default';
        updateHoverOverlays(match, topo, hoverOverlaysRef.current, meshRadiusRef.current, ob.distance);
        updateHoverBadge(match, topo);
      }
    };

    const onPointerUp = (e) => {
      // CRITICAL GUARD: Ignore pointerup events that did NOT originate on the 3D canvas!
      // Prevents clicking sidebar buttons/sliders from clearing the active selection.
      if (!ob.pointerDownOnCanvas) {
        ob.isOrbiting = false;
        ob.isPanning = false;
        return;
      }
      ob.pointerDownOnCanvas = false;

      if (ob.isDraggingElements) {
        ob.isDraggingElements = false;
        canvas.style.cursor = 'default';
        if (ob.dragHasMoved && latestRef.current.topology) {
          pushHistory(latestRef.current.topology, `Dragged ${ob.dragVertIndices.length} vertices`);
        }
        ob.dragOrigTopo = null;
        ob.dragVertIndices = [];
        return;
      }

      const distMoved = Math.hypot(
        e.clientX - (ob.downX ?? e.clientX),
        e.clientY - (ob.downY ?? e.clientY)
      );
      ob.isOrbiting = false;
      ob.isPanning = false;

      // Click-to-Select (forgiving 7px movement tolerance)
      if (distMoved < 7 && e.button === 0 && cameraRef.current && meshRef.current) {
        const rect = canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;

        mouseRef.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        mouseRef.current.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

        const { topology: topo, selectMode: mode, xraySelect: xray } = latestRef.current;
        const hitResult = performSmartElementPick({
          mouseNdc: mouseRef.current,
          canvasWidth: rect.width,
          canvasHeight: rect.height,
          camera: cameraRef.current,
          selectMode: mode,
          mainMesh: meshRef.current,
          topology: topo,
          meshRadius: meshRadiusRef.current,
          xraySelect: xray
        });

        const isMulti = e.shiftKey || e.ctrlKey || e.metaKey;

        if (hitResult.type && hitResult.index !== -1) {
          const clickedIdx = hitResult.index;

          if (hitResult.type === 'vertex') {
            if (!isMulti) { setSelectedEdges([]); setSelectedFaces([]); }
            setSelectedVertices((prev) => {
              if (isMulti) {
                return prev.includes(clickedIdx) ? prev.filter((i) => i !== clickedIdx) : [...prev, clickedIdx];
              }
              return prev.includes(clickedIdx) && prev.length === 1 ? [] : [clickedIdx];
            });
          } else if (hitResult.type === 'edge') {
            if (!isMulti) { setSelectedVertices([]); setSelectedFaces([]); }
            setSelectedEdges((prev) => {
              if (isMulti) {
                return prev.includes(clickedIdx) ? prev.filter((i) => i !== clickedIdx) : [...prev, clickedIdx];
              }
              return prev.includes(clickedIdx) && prev.length === 1 ? [] : [clickedIdx];
            });
          } else if (hitResult.type === 'face') {
            if (!isMulti) { setSelectedVertices([]); setSelectedEdges([]); }
            setSelectedFaces((prev) => {
              if (isMulti) {
                return prev.includes(clickedIdx) ? prev.filter((i) => i !== clickedIdx) : [...prev, clickedIdx];
              }
              return prev.includes(clickedIdx) && prev.length === 1 ? [] : [clickedIdx];
            });
          }
        } else if (!isMulti) {
          setSelectedVertices([]);
          setSelectedEdges([]);
          setSelectedFaces([]);
        }
      }
    };

    const onPointerLeave = () => {
      hoveredElementRef.current = { type: null, index: -1 };
      updateHoverOverlays(null, latestRef.current.topology, hoverOverlaysRef.current, meshRadiusRef.current, ob.distance);
      updateHoverBadge(null, null);
      if (!ob.isDraggingElements) canvas.style.cursor = 'default';
    };

    const onWheel = (e) => {
      e.preventDefault();
      const step = Math.max(0.08, ob.distance * 0.1);
      ob.distance = Math.max(0.3, Math.min(18.0, ob.distance + (e.deltaY > 0 ? step : -step)));
    };

    const onContextMenu = (e) => e.preventDefault();

    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointerleave', onPointerLeave);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('contextmenu', onContextMenu);

    return () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onContextMenu);
    };
  }, [isOpen, pushHistory, updateHoverBadge]);

  // Keyboard Shortcuts (0/A=Smart, 1=Vertex, 2=Edge, 3=Face, G=Drag Move, Esc=Clear, Ctrl+Z/Y)
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (e.key === '0' || e.key.toLowerCase() === 'q') setSelectMode('auto');
      if (e.key === '1') setSelectMode('vertex');
      if (e.key === '2') setSelectMode('edge');
      if (e.key === '3') setSelectMode('face');
      if (e.key.toLowerCase() === 'g') {
        setInteractionTool((prev) => (prev === 'drag' ? 'select' : 'drag'));
      }
      if (e.key === 'Escape') {
        setInteractionTool('select');
        setSelectedVertices([]);
        setSelectedEdges([]);
        setSelectedFaces([]);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleUndo, handleRedo]);

  // Quick Cardinal Face Lookup (Top, Bottom, Front, Back, Right, Left) for 1-click selection!
  const cardinalFaces = useMemo(() => {
    if (!topology?.faces?.length || !topology?.vertices?.length) return [];
    const axes = [
      { id: 'top', label: 'Top', dir: new THREE.Vector3(0, 1, 0) },
      { id: 'bottom', label: 'Bottom', dir: new THREE.Vector3(0, -1, 0) },
      { id: 'front', label: 'Front', dir: new THREE.Vector3(0, 0, 1) },
      { id: 'back', label: 'Back', dir: new THREE.Vector3(0, 0, -1) },
      { id: 'right', label: 'Right', dir: new THREE.Vector3(1, 0, 0) },
      { id: 'left', label: 'Left', dir: new THREE.Vector3(-1, 0, 0) }
    ];
    const found = [];
    axes.forEach((ax) => {
      let bestIdx = -1;
      let bestDot = 0.65;
      topology.faces.forEach((f, fIdx) => {
        const fn = computeFaceNormalVec(f, topology.vertices);
        const d = fn.dot(ax.dir);
        if (d > bestDot) {
          bestDot = d;
          bestIdx = fIdx;
        }
      });
      if (bestIdx !== -1 && !found.some((item) => item.index === bestIdx)) {
        found.push({ ...ax, index: bestIdx });
      }
    });
    return found;
  }, [topology]);

  // Hover highlight triggered from sidebar element chips!
  const handleHoverChip = (type, index) => {
    const match = index >= 0 ? { type, index } : { type: null, index: -1 };
    hoveredElementRef.current = match;
    updateHoverOverlays(match, topology, hoverOverlaysRef.current, meshRadiusRef.current, orbitRef.current.distance);
    updateHoverBadge(match, topology);
  };

  // ============================================================================
  // SELECTION HELPERS
  // ============================================================================

  const activeSelectionType =
    selectedFaces.length > 0
      ? 'face'
      : selectedEdges.length > 0
        ? 'edge'
        : selectedVertices.length > 0
          ? 'vertex'
          : (selectMode === 'auto' ? 'face' : selectMode);

  const handleSelectChip = (type, index, isMulti = false) => {
    if (type === 'face') {
      if (!isMulti) { setSelectedVertices([]); setSelectedEdges([]); }
      setSelectedFaces((prev) =>
        isMulti
          ? (prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index])
          : [index]
      );
    } else if (type === 'edge') {
      if (!isMulti) { setSelectedVertices([]); setSelectedFaces([]); }
      setSelectedEdges((prev) =>
        isMulti
          ? (prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index])
          : [index]
      );
    } else if (type === 'vertex') {
      if (!isMulti) { setSelectedEdges([]); setSelectedFaces([]); }
      setSelectedVertices((prev) =>
        isMulti
          ? (prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index])
          : [index]
      );
    }
  };

  const handleCycleSelection = (dir) => {
    if (!topology) return;
    const listMode = selectMode === 'auto' ? activeSelectionType : selectMode;
    if (listMode === 'face' && topology.faces.length > 0) {
      const curr = selectedFaces.length > 0 ? selectedFaces[0] : (dir > 0 ? -1 : 0);
      const next = (curr + dir + topology.faces.length) % topology.faces.length;
      setSelectedVertices([]); setSelectedEdges([]); setSelectedFaces([next]);
    } else if (listMode === 'edge' && topology.edges.length > 0) {
      const curr = selectedEdges.length > 0 ? selectedEdges[0] : (dir > 0 ? -1 : 0);
      const next = (curr + dir + topology.edges.length) % topology.edges.length;
      setSelectedVertices([]); setSelectedFaces([]); setSelectedEdges([next]);
    } else if (listMode === 'vertex' && topology.vertices.length > 0) {
      const valid = topology.vertices.map((v, i) => (!v.dissolved ? i : -1)).filter((i) => i >= 0);
      if (valid.length === 0) return;
      const curPos = selectedVertices.length > 0 ? valid.indexOf(selectedVertices[0]) : (dir > 0 ? -1 : 0);
      const next = valid[(curPos + dir + valid.length) % valid.length];
      setSelectedEdges([]); setSelectedFaces([]); setSelectedVertices([next]);
    }
  };

  const handleSelectAll = () => {
    if (!topology) return;
    const listMode = selectMode === 'auto' ? activeSelectionType : selectMode;
    if (listMode === 'face') {
      setSelectedVertices([]); setSelectedEdges([]);
      setSelectedFaces(topology.faces.map((_, i) => i));
    } else if (listMode === 'edge') {
      setSelectedVertices([]); setSelectedFaces([]);
      setSelectedEdges(topology.edges.map((_, i) => i));
    } else {
      setSelectedEdges([]); setSelectedFaces([]);
      setSelectedVertices(topology.vertices.map((v, i) => (!v.dissolved ? i : -1)).filter((i) => i >= 0));
    }
  };

  const handleClearSelection = () => {
    setSelectedVertices([]);
    setSelectedEdges([]);
    setSelectedFaces([]);
  };

  // ============================================================================
  // TOPOLOGY ACTIONS (View 2, View 3, View 4)
  // ============================================================================

  const handleAddVertexToFace = () => {
    if (!topology || topology.faces.length === 0) return;

    let targetFaceIndex = selectedFaces.length > 0 ? selectedFaces[0] : -1;
    if (targetFaceIndex === -1) {
      targetFaceIndex = topology.faces.findIndex((f) => computeFaceNormalVec(f, topology.vertices).y > 0.85);
      if (targetFaceIndex === -1) targetFaceIndex = 0;
    }

    const nextTopo = JSON.parse(JSON.stringify(topology));
    const newVertexIdx = pokeFace(nextTopo, targetFaceIndex);

    if (newVertexIdx !== null) {
      pushHistory(nextTopo, `Added center vertex to Face #${targetFaceIndex}`);
      setSelectedVertices([newVertexIdx]);
      setSelectedFaces([]);
      setSelectedEdges([]);
    }
  };

  const handleExpandVertexToCircle = () => {
    if (!topology || selectedVertices.length === 0) {
      setStatusMessage('Select a vertex first to expand it into a circle face.');
      setTimeout(() => setStatusMessage(''), 3000);
      return;
    }

    const targetVertexIdx = selectedVertices[0];
    const nextTopo = JSON.parse(JSON.stringify(topology));

    const result = expandVertexToCircle(nextTopo, targetVertexIdx, {
      radius: Number(circleRadius),
      segments: Number(circleSegments),
      heightOffset: Number(circleHeightOffset)
    });

    if (result) {
      pushHistory(
        nextTopo,
        `Expanded Vertex #${targetVertexIdx} into ${circleSegments}-segment circle (r=${circleRadius}m)`
      );
      setSelectedVertices(result.circleVertexIndices);
      setSelectedFaces([result.circleFaceIndex]);
      setSelectedEdges([]);
    } else {
      setStatusMessage('Selected vertex must connect to at least 3 faces to expand.');
      setTimeout(() => setStatusMessage(''), 3000);
    }
  };

  const handleMoveSelected = (dx = 0, dy = 0, dz = 0) => {
    if (!topology) return;
    const targetVerts = new Set(selectedVertices);

    selectedEdges.forEach((eIdx) => {
      const edge = topology.edges[eIdx];
      if (edge) { targetVerts.add(edge.a); targetVerts.add(edge.b); }
    });

    selectedFaces.forEach((fIdx) => {
      const face = topology.faces[fIdx];
      if (face?.indices) face.indices.forEach((i) => targetVerts.add(i));
    });

    if (targetVerts.size === 0) return;

    const nextTopo = JSON.parse(JSON.stringify(topology));
    moveVertices(nextTopo, Array.from(targetVerts), { x: dx, y: dy, z: dz });
    pushHistory(nextTopo, `Moved ${targetVerts.size} vertices`);
  };

  const handleSetActiveVertexCoord = (axis, newVal) => {
    if (!topology || selectedVertices.length === 0 || isNaN(newVal)) return;
    const vIdx = selectedVertices[0];
    const curr = topology.vertices[vIdx];
    if (!curr) return;
    const dx = axis === 'x' ? newVal - curr.x : 0;
    const dy = axis === 'y' ? newVal - curr.y : 0;
    const dz = axis === 'z' ? newVal - curr.z : 0;
    handleMoveSelected(dx, dy, dz);
  };

  const handleMoveAlongNormal = (amount) => {
    if (!topology) return;
    let normal = new THREE.Vector3(0, 1, 0);

    if (selectedFaces.length > 0) {
      const avg = new THREE.Vector3();
      selectedFaces.forEach((fi) => {
        const f = topology.faces[fi];
        if (f) avg.add(computeFaceNormalVec(f, topology.vertices));
      });
      if (avg.lengthSq() > 1e-6) normal.copy(avg.normalize());
    } else if (selectedEdges.length > 0) {
      const avg = new THREE.Vector3();
      selectedEdges.forEach((ei) => {
        const edge = topology.edges[ei];
        if (!edge) return;
        topology.faces.forEach((f) => {
          if (f.indices?.includes(edge.a) && f.indices?.includes(edge.b)) {
            avg.add(computeFaceNormalVec(f, topology.vertices));
          }
        });
      });
      if (avg.lengthSq() > 1e-6) normal.copy(avg.normalize());
    } else if (selectedVertices.length > 0) {
      const vIdx = selectedVertices[0];
      const incidentFaces = topology.faces.filter((f) => f.indices && f.indices.includes(vIdx));
      if (incidentFaces.length > 0) {
        const avg = new THREE.Vector3();
        incidentFaces.forEach((f) => avg.add(computeFaceNormalVec(f, topology.vertices)));
        if (avg.lengthSq() > 1e-6) normal.copy(avg.normalize());
      }
    }

    handleMoveSelected(normal.x * amount, normal.y * amount, normal.z * amount);
  };

  const handleExtrudeFace = () => {
    if (!topology || selectedFaces.length === 0) return;
    const fIdx = selectedFaces[0];
    const nextTopo = JSON.parse(JSON.stringify(topology));
    const newVerts = extrudeFace(nextTopo, fIdx, Number(extrudeDistance), 0);
    if (newVerts) {
      pushHistory(nextTopo, `Extruded Face #${fIdx} by ${extrudeDistance.toFixed(2)}m`);
      setSelectedFaces([fIdx]);
      setSelectedVertices([]);
      setSelectedEdges([]);
    }
  };

  const handleInsetFace = () => {
    if (!topology || selectedFaces.length === 0) return;
    const fIdx = selectedFaces[0];
    const nextTopo = JSON.parse(JSON.stringify(topology));
    const newVerts = insetFace(nextTopo, fIdx, Number(insetAmount));
    if (newVerts) {
      pushHistory(nextTopo, `Inset Face #${fIdx} by ${(insetAmount * 100).toFixed(0)}%`);
      setSelectedFaces([fIdx]);
      setSelectedVertices([]);
      setSelectedEdges([]);
    }
  };

  const handleDeleteSelected = () => {
    if (!topology) return;
    const nextTopo = JSON.parse(JSON.stringify(topology));

    if (selectedVertices.length > 0) {
      selectedVertices.forEach((vIdx) => deleteVertex(nextTopo, vIdx));
      pushHistory(nextTopo, `Deleted ${selectedVertices.length} vertices`);
      setSelectedVertices([]);
    } else if (selectedFaces.length > 0) {
      [...selectedFaces].sort((a, b) => b - a).forEach((fIdx) => deleteFace(nextTopo, fIdx));
      pushHistory(nextTopo, `Deleted ${selectedFaces.length} faces`);
      setSelectedFaces([]);
    }
  };

  const handleResetToPrimitive = () => {
    if (!targetGeometry) return;
    if (window.confirm('Reset this geometry back to its original primitive shape?')) {
      const geomType = targetGeometry.type || 'box';
      const geomParams = targetGeometry.params || {};
      const baseThreeGeom = createPrimitiveThreeGeometry(geomType, geomParams, THREE);
      if (baseThreeGeom) {
        const freshTopo = extractMeshTopology(baseThreeGeom);
        baseThreeGeom.dispose();
        pushHistory(freshTopo, 'Reset geometry to original primitive');
        setSelectedVertices([]);
        setSelectedEdges([]);
        setSelectedFaces([]);
        frameTopologyInCamera(freshTopo);
      }
    }
  };

  const handleApplyToScene = () => {
    if (!topology) return;
    if (typeof onSaveTopology === 'function') {
      onSaveTopology(targetGeometry.id, topology);
    } else if (appInstance && typeof appInstance.updatePrimitiveGeometryTopology === 'function') {
      appInstance.updatePrimitiveGeometryTopology(targetGeometry.id, topology);
    }
    onClose();
  };

  if (!isOpen) return null;

  const activeVertex = selectedVertices.length > 0 && topology?.vertices ? topology.vertices[selectedVertices[0]] : null;
  const activeFace = selectedFaces.length > 0 && topology?.faces ? topology.faces[selectedFaces[0]] : null;
  const activeFaceNormal = activeFace && topology?.vertices ? computeFaceNormalVec(activeFace, topology.vertices) : null;
  const hasAnySelection = selectedVertices.length > 0 || selectedEdges.length > 0 || selectedFaces.length > 0;
  const listMode = selectMode === 'auto' ? activeSelectionType : selectMode;

  return (
    <div className="fixed inset-0 z-[250] flex items-center justify-center bg-black/85 backdrop-blur-md p-2 sm:p-4 animate-in fade-in duration-200">
      <div className="relative w-full max-w-6xl h-[92vh] bg-neutral-950 border border-teal-500/40 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-neutral-100">

        {/* Top Header Bar */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-neutral-800 bg-neutral-900/80">
          <div className="flex items-center gap-3">
            <span className="material-symbols-outlined text-teal-400 text-2xl">
              shape_line
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-white tracking-wide">
                  Edit Geometry: Vertices, Edges & Faces
                </h2>
                <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-teal-500/20 text-teal-300 border border-teal-500/30">
                  {targetGeometry?.name || 'Mesh'}
                </span>
              </div>
              <p className="text-[11px] text-neutral-400">
                Hover & click directly on any face, edge, or vertex • Toggle Drag Move (G) to sculpt directly in 3D
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 bg-neutral-900 border border-neutral-800 rounded-lg text-[11px] font-mono text-neutral-300">
              <span className="text-teal-400 font-bold">{topology?.vertices?.filter((v) => !v.dissolved).length || 0}</span> Verts •{' '}
              <span className="text-amber-400 font-bold">{topology?.edges?.length || 0}</span> Edges •{' '}
              <span className="text-purple-400 font-bold">{topology?.faces?.length || 0}</span> Faces
            </div>

            <button
              type="button"
              disabled={historyIndex <= 0}
              onClick={handleUndo}
              className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 disabled:opacity-30 disabled:cursor-not-allowed text-neutral-200 transition-colors cursor-pointer"
              title="Undo (Ctrl+Z)"
            >
              <span className="material-symbols-outlined text-lg">undo</span>
            </button>
            <button
              type="button"
              disabled={historyIndex >= history.length - 1}
              onClick={handleRedo}
              className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 disabled:opacity-30 disabled:cursor-not-allowed text-neutral-200 transition-colors cursor-pointer"
              title="Redo (Ctrl+Y)"
            >
              <span className="material-symbols-outlined text-lg">redo</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-400 hover:text-white transition-colors cursor-pointer ml-2"
              title="Close without saving"
            >
              <span className="material-symbols-outlined text-lg">close</span>
            </button>
          </div>
        </div>

        {/* Status Toast Banner */}
        {statusMessage && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-1.5 rounded-full bg-teal-500/95 text-black text-xs font-bold shadow-lg flex items-center gap-1.5">
            <span className="material-symbols-outlined text-sm">check_circle</span>
            <span>{statusMessage}</span>
          </div>
        )}

        {/* Main Workspace Body */}
        <div className="flex-1 flex flex-col md:flex-row overflow-hidden relative">

          {/* Left / Center: Interactive 3D Viewport */}
          <div
            ref={viewportContainerRef}
            className="flex-1 relative bg-gradient-to-b from-neutral-950 via-neutral-900 to-neutral-950 flex flex-col overflow-hidden"
          >
            {/* Viewport Top-Left Mode & Tool Controls */}
            <div className="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-2 pointer-events-auto">

              {/* Selection Mode Switcher (Smart Auto, Vertices, Edges, Faces) */}
              <div className="flex items-center bg-neutral-900/95 border border-neutral-700/80 rounded-xl p-1 shadow-lg backdrop-blur-md">
                <button
                  type="button"
                  onClick={() => setSelectMode('auto')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer ${
                    selectMode === 'auto'
                      ? 'bg-sky-500 text-black shadow-md'
                      : 'text-neutral-300 hover:text-white hover:bg-neutral-800'
                  }`}
                  title="Smart Pick (Key 0): Automatically highlights & selects whichever vertex, edge, or face you hover over"
                >
                  <span className="material-symbols-outlined text-sm">auto_awesome</span>
                  <span>Smart</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectMode('vertex')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer ${
                    selectMode === 'vertex'
                      ? 'bg-teal-500 text-black shadow-md'
                      : 'text-neutral-300 hover:text-white hover:bg-neutral-800'
                  }`}
                  title="Vertex Mode (Key 1): Only highlight & select vertices"
                >
                  <span className="material-symbols-outlined text-sm">radio_button_checked</span>
                  <span>Vertices (1)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectMode('edge')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer ${
                    selectMode === 'edge'
                      ? 'bg-amber-500 text-black shadow-md'
                      : 'text-neutral-300 hover:text-white hover:bg-neutral-800'
                  }`}
                  title="Edge Mode (Key 2): Only highlight & select edges"
                >
                  <span className="material-symbols-outlined text-sm">linear_scale</span>
                  <span>Edges (2)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectMode('face')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer ${
                    selectMode === 'face'
                      ? 'bg-purple-500 text-white shadow-md'
                      : 'text-neutral-300 hover:text-white hover:bg-neutral-800'
                  }`}
                  title="Face Mode (Key 3): Only highlight & select faces"
                >
                  <span className="material-symbols-outlined text-sm">crop_square</span>
                  <span>Faces (3)</span>
                </button>
              </div>

              {/* Orbit vs Direct 3D Drag Move Switcher */}
              <div className="flex items-center bg-neutral-900/95 border border-neutral-700/80 rounded-xl p-1 shadow-lg backdrop-blur-md">
                <button
                  type="button"
                  onClick={() => setInteractionTool('select')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer ${
                    interactionTool === 'select'
                      ? 'bg-neutral-700 text-white'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                  title="Orbit & Select: Left-drag rotates camera, click selects"
                >
                  <span className="material-symbols-outlined text-sm">360</span>
                  <span>Orbit</span>
                </button>
                <button
                  type="button"
                  onClick={() => setInteractionTool('drag')}
                  disabled={!hasAnySelection}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                    interactionTool === 'drag'
                      ? 'bg-emerald-500 text-black shadow-md'
                      : 'text-neutral-300 hover:text-white hover:bg-neutral-800'
                  }`}
                  title="Drag Move (Key G): Left-drag moves selected vertices/edges/faces directly in 3D"
                >
                  <span className="material-symbols-outlined text-sm">open_with</span>
                  <span>Drag Move (G)</span>
                </button>
              </div>

              {/* Camera View Angles */}
              <div className="flex items-center bg-neutral-900/95 border border-neutral-700/80 rounded-xl p-1 shadow-lg backdrop-blur-md text-xs">
                {[
                  { id: 'perspective', label: '3D' },
                  { id: 'top', label: 'Top' },
                  { id: 'front', label: 'Front' },
                  { id: 'side', label: 'Side' }
                ].map((vw) => (
                  <button
                    key={vw.id}
                    type="button"
                    onClick={() => applyViewPreset(vw.id)}
                    className={`px-2 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                      viewAngle === vw.id ? 'bg-neutral-700 text-teal-300 font-bold' : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    {vw.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Viewport Top-Right Display Toggles */}
            <div className="absolute top-3 right-3 z-20 flex items-center gap-1 bg-neutral-900/95 border border-neutral-700/80 rounded-xl p-1 shadow-lg backdrop-blur-md pointer-events-auto text-xs">
              <button
                type="button"
                onClick={() => setXraySelect(!xraySelect)}
                className={`px-2 py-1.5 rounded-lg flex items-center gap-1 font-medium transition-colors cursor-pointer ${
                  xraySelect ? 'bg-amber-500/25 text-amber-300' : 'text-neutral-400 hover:text-white'
                }`}
                title="X-Ray Select: Allow selecting vertices/edges/faces on the far side through the mesh"
              >
                <span className="material-symbols-outlined text-base">layers</span>
                <span className="hidden lg:inline">X-Ray</span>
              </button>
              <button
                type="button"
                onClick={() => setShowWireframe(!showWireframe)}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  showWireframe ? 'bg-teal-500/20 text-teal-300' : 'text-neutral-400 hover:text-white'
                }`}
                title="Toggle Edge Wireframe"
              >
                <span className="material-symbols-outlined text-base">grid_4x4</span>
              </button>
              <button
                type="button"
                onClick={() => setShowVertices(!showVertices)}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  showVertices ? 'bg-teal-500/20 text-teal-300' : 'text-neutral-400 hover:text-white'
                }`}
                title="Toggle Vertex Handles"
              >
                <span className="material-symbols-outlined text-base">grain</span>
              </button>
              <button
                type="button"
                onClick={() => setShowFaces(!showFaces)}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  showFaces ? 'bg-purple-500/20 text-purple-300' : 'text-neutral-400 hover:text-white'
                }`}
                title="Toggle Face Center Dots"
              >
                <span className="material-symbols-outlined text-base">center_focus_weak</span>
              </button>
              <button
                type="button"
                onClick={() => setShowNormals(!showNormals)}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  showNormals ? 'bg-teal-500/20 text-teal-300' : 'text-neutral-400 hover:text-white'
                }`}
                title="Toggle Face Normal Arrows"
              >
                <span className="material-symbols-outlined text-base">arrow_upward_alt</span>
              </button>
            </div>

            {/* Three.js Interactive 3D Canvas */}
            <canvas
              ref={canvasRef}
              className="w-full h-full block touch-none cursor-default"
            />

            {/* Floating Quick-Action HUD Bar when anything is selected */}
            {hasAnySelection && (
              <div className="absolute bottom-12 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center gap-1.5 px-3 py-1.5 rounded-xl bg-neutral-900/95 border border-purple-500/40 shadow-2xl backdrop-blur-md text-xs">
                <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-neutral-800 text-teal-300">
                  {selectedFaces.length > 0
                    ? `${selectedFaces.length} Face${selectedFaces.length > 1 ? 's' : ''}`
                    : selectedEdges.length > 0
                      ? `${selectedEdges.length} Edge${selectedEdges.length > 1 ? 's' : ''}`
                      : `${selectedVertices.length} Vert${selectedVertices.length > 1 ? 's' : ''}`}
                </span>

                <button
                  type="button"
                  onClick={() => handleMoveAlongNormal(moveStep * 2)}
                  className="px-2 py-1 rounded-lg bg-teal-600/30 hover:bg-teal-600/50 border border-teal-500/40 text-teal-200 font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-sm">arrow_upward</span>
                  <span>Pull +N</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleMoveAlongNormal(-moveStep * 2)}
                  className="px-2 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-sm">arrow_downward</span>
                  <span>Push -N</span>
                </button>

                {selectedFaces.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={handleAddVertexToFace}
                      className="px-2 py-1 rounded-lg bg-indigo-600/40 hover:bg-indigo-600/60 border border-indigo-400/40 text-indigo-200 font-semibold cursor-pointer"
                    >
                      + Poke Center
                    </button>
                    <button
                      type="button"
                      onClick={handleExtrudeFace}
                      className="px-2 py-1 rounded-lg bg-purple-600/40 hover:bg-purple-600/60 border border-purple-400/40 text-purple-200 font-semibold cursor-pointer"
                    >
                      Extrude
                    </button>
                    <button
                      type="button"
                      onClick={handleInsetFace}
                      className="px-2 py-1 rounded-lg bg-sky-600/30 hover:bg-sky-600/50 border border-sky-400/40 text-sky-200 font-semibold cursor-pointer"
                    >
                      Inset
                    </button>
                  </>
                )}

                {selectedVertices.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExpandVertexToCircle}
                    className="px-2 py-1 rounded-lg bg-purple-600/40 hover:bg-purple-600/60 border border-purple-400/40 text-purple-200 font-semibold cursor-pointer"
                  >
                    Expand Circle
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleClearSelection}
                  className="px-2 py-1 rounded-lg bg-neutral-800 hover:bg-red-900/50 text-neutral-400 hover:text-red-200 cursor-pointer"
                  title="Clear selection (Esc)"
                >
                  Clear
                </button>
              </div>
            )}

            {/* Live Hover Readout Pill (updated directly via ref for 60fps zero-lag feedback) */}
            <div
              ref={hoverBadgeRef}
              style={{ opacity: 0, transition: 'opacity 100ms ease' }}
              className="absolute bottom-3 right-3 z-20 pointer-events-none px-3 py-1 rounded-lg bg-neutral-950/90 border border-sky-500/60 text-[11px] font-mono font-semibold text-sky-300 shadow-lg backdrop-blur-sm"
            />

            {/* Bottom Viewport Hint */}
            <div className="absolute bottom-3 left-3 z-10 pointer-events-none text-[11px] text-neutral-400 flex items-center gap-2 bg-neutral-900/85 px-3 py-1.5 rounded-lg border border-neutral-800 backdrop-blur-sm">
              <span className="material-symbols-outlined text-sm text-teal-400">mouse</span>
              <span>
                {interactionTool === 'drag'
                  ? 'DRAG MOVE ACTIVE: Left-drag moves selection • Right-drag: Pan • Press G or click Orbit to rotate'
                  : 'Click: Select • Shift+Click: Multi-select • Left-drag: Orbit • Right-drag: Pan • Scroll: Zoom'}
              </span>
            </div>
          </div>

          {/* Right Panel: Selection Browser & Topological Tools */}
          <div className="w-full md:w-96 border-t md:border-t-0 md:border-l border-neutral-800 bg-neutral-900/75 p-4 flex flex-col gap-3.5 overflow-y-auto max-h-[45vh] md:max-h-full">

            {/* 1. ACTIVE SELECTION & QUICK ELEMENT PICKER CARD */}
            <div className="p-3 bg-neutral-900 border border-neutral-800 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-neutral-200 uppercase tracking-wider flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-sm text-teal-400">touch_app</span>
                  <span>Selection & Quick Picker</span>
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleCycleSelection(-1)}
                    className="w-6 h-6 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-300 flex items-center justify-center cursor-pointer"
                    title="Select Previous Element"
                  >
                    <span className="material-symbols-outlined text-sm">chevron_left</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCycleSelection(1)}
                    className="w-6 h-6 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-300 flex items-center justify-center cursor-pointer"
                    title="Select Next Element"
                  >
                    <span className="material-symbols-outlined text-sm">chevron_right</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSelectAll}
                    className="px-1.5 h-6 rounded bg-neutral-800 hover:bg-neutral-700 text-[10px] font-semibold text-neutral-300 cursor-pointer"
                    title="Select all of current element type"
                  >
                    All
                  </button>
                  {hasAnySelection && (
                    <button
                      type="button"
                      onClick={handleClearSelection}
                      className="px-1.5 h-6 rounded bg-neutral-800 hover:bg-red-900/50 text-[10px] font-semibold text-red-300 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {/* Active Selection Readout */}
              <div className="text-xs text-neutral-300">
                {selectedFaces.length > 0 ? (
                  <div className="space-y-1">
                    <div className="font-semibold text-purple-300">
                      Face #{selectedFaces[0]} selected {selectedFaces.length > 1 ? `(+${selectedFaces.length - 1} more)` : ''} ({activeFace?.indices?.length || 3} verts)
                    </div>
                    {activeFaceNormal && (
                      <div className="text-[11px] font-mono text-neutral-400 bg-neutral-950 p-1.5 rounded border border-neutral-800">
                        Normal: ({activeFaceNormal.x.toFixed(2)}, {activeFaceNormal.y.toFixed(2)}, {activeFaceNormal.z.toFixed(2)})
                      </div>
                    )}
                  </div>
                ) : selectedEdges.length > 0 ? (
                  <div className="font-semibold text-amber-300">
                    Edge #{selectedEdges[0]} selected {selectedEdges.length > 1 ? `(+${selectedEdges.length - 1} more)` : ''}
                  </div>
                ) : selectedVertices.length > 0 ? (
                  <div className="space-y-1.5">
                    <div className="font-semibold text-teal-300">
                      Vertex #{selectedVertices[0]} selected {selectedVertices.length > 1 ? `(+${selectedVertices.length - 1} more)` : ''}
                    </div>
                    {activeVertex && (
                      <div className="grid grid-cols-3 gap-1.5 font-mono text-[11px]">
                        {['x', 'y', 'z'].map((axis) => (
                          <label key={axis} className="bg-neutral-950 px-1.5 py-1 rounded border border-neutral-800 flex items-center gap-1">
                            <span className="uppercase text-neutral-500 text-[10px]">{axis}</span>
                            <input
                              type="number"
                              step={moveStep}
                              value={Number(activeVertex[axis].toFixed(3))}
                              onChange={(e) => handleSetActiveVertexCoord(axis, parseFloat(e.target.value))}
                              className="w-full bg-transparent text-neutral-200 focus:outline-none text-right"
                            />
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <span className="text-neutral-500 italic">
                    Hover over any face, edge, or vertex in the viewport (or pick below) to highlight & select.
                  </span>
                )}
              </div>

              {/* 1-Click Cardinal Face Shortcuts (Top / Bottom / Front / Back / Left / Right) */}
              {cardinalFaces.length > 0 && (selectMode === 'face' || selectMode === 'auto') && (
                <div className="pt-1.5 border-t border-neutral-800 space-y-1">
                  <span className="text-[10px] text-neutral-400 font-semibold uppercase tracking-wider block">
                    Quick Pick Face Side
                  </span>
                  <div className="grid grid-cols-3 gap-1">
                    {cardinalFaces.map((cf) => {
                      const isSel = selectedFaces.includes(cf.index);
                      return (
                        <button
                          key={cf.id}
                          type="button"
                          onMouseEnter={() => handleHoverChip('face', cf.index)}
                          onMouseLeave={() => handleHoverChip('face', -1)}
                          onClick={(e) => handleSelectChip('face', cf.index, e.shiftKey)}
                          className={`py-1 px-2 rounded text-[11px] font-semibold border transition-all cursor-pointer ${
                            isSel
                              ? 'bg-purple-600/35 border-purple-400 text-purple-200'
                              : 'bg-neutral-950 border-neutral-800 text-neutral-300 hover:border-sky-400 hover:text-sky-200'
                          }`}
                        >
                          {cf.label} <span className="text-[9px] opacity-60 font-mono">F{cf.index}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Collapsible Clickable Element Chip Browser (hover chip = highlights in 3D!) */}
              <div className="pt-1.5 border-t border-neutral-800">
                <button
                  type="button"
                  onClick={() => setShowElementList(!showElementList)}
                  className="w-full flex items-center justify-between text-[10px] text-neutral-400 hover:text-neutral-200 font-semibold uppercase tracking-wider cursor-pointer"
                >
                  <span>
                    Browse {listMode === 'face' ? `Faces (${topology?.faces?.length || 0})` : listMode === 'edge' ? `Edges (${topology?.edges?.length || 0})` : `Vertices (${topology?.vertices?.filter((v) => !v.dissolved).length || 0})`}
                  </span>
                  <span className="material-symbols-outlined text-sm">
                    {showElementList ? 'expand_less' : 'expand_more'}
                  </span>
                </button>

                {showElementList && topology && (
                  <div className="mt-1.5 max-h-24 overflow-y-auto flex flex-wrap gap-1 pr-1">
                    {listMode === 'face' && topology.faces.slice(0, 64).map((_, fIdx) => {
                      const isSel = selectedFaces.includes(fIdx);
                      return (
                        <button
                          key={fIdx}
                          type="button"
                          onMouseEnter={() => handleHoverChip('face', fIdx)}
                          onMouseLeave={() => handleHoverChip('face', -1)}
                          onClick={(e) => handleSelectChip('face', fIdx, e.shiftKey)}
                          className={`px-1.5 py-0.5 rounded font-mono text-[10px] border cursor-pointer transition-colors ${
                            isSel
                              ? 'bg-purple-600 text-white border-purple-400 font-bold'
                              : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:border-sky-400 hover:text-sky-300'
                          }`}
                        >
                          F{fIdx}
                        </button>
                      );
                    })}
                    {listMode === 'edge' && topology.edges.slice(0, 64).map((_, eIdx) => {
                      const isSel = selectedEdges.includes(eIdx);
                      return (
                        <button
                          key={eIdx}
                          type="button"
                          onMouseEnter={() => handleHoverChip('edge', eIdx)}
                          onMouseLeave={() => handleHoverChip('edge', -1)}
                          onClick={(e) => handleSelectChip('edge', eIdx, e.shiftKey)}
                          className={`px-1.5 py-0.5 rounded font-mono text-[10px] border cursor-pointer transition-colors ${
                            isSel
                              ? 'bg-amber-500 text-black border-amber-300 font-bold'
                              : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:border-amber-400 hover:text-amber-300'
                          }`}
                        >
                          E{eIdx}
                        </button>
                      );
                    })}
                    {listMode === 'vertex' && topology.vertices.slice(0, 64).map((v, vIdx) => {
                      if (v.dissolved) return null;
                      const isSel = selectedVertices.includes(vIdx);
                      return (
                        <button
                          key={vIdx}
                          type="button"
                          onMouseEnter={() => handleHoverChip('vertex', vIdx)}
                          onMouseLeave={() => handleHoverChip('vertex', -1)}
                          onClick={(e) => handleSelectChip('vertex', vIdx, e.shiftKey)}
                          className={`px-1.5 py-0.5 rounded font-mono text-[10px] border cursor-pointer transition-colors ${
                            isSel
                              ? 'bg-teal-500 text-black border-teal-300 font-bold'
                              : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:border-teal-400 hover:text-teal-300'
                          }`}
                        >
                          V{vIdx}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* 2. FEATURE 1 (VIEW 2): ADD VERTEX TO FACE (POKE FACE) */}
            <div className="p-3 bg-gradient-to-br from-indigo-950/40 via-neutral-900 to-neutral-900 border border-indigo-500/40 rounded-xl space-y-2 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-base text-indigo-400">add_location_alt</span>
                  <span className="text-xs font-bold text-white">Add Vertex to Face</span>
                </div>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 font-mono">
                  POKE FACE
                </span>
              </div>

              <p className="text-[11px] text-neutral-400 leading-relaxed">
                Adds a center vertex to the selected face and automatically selects it so you can raise or drag a peak.
              </p>

              <button
                type="button"
                onClick={handleAddVertexToFace}
                className="w-full py-2 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md"
              >
                <span className="material-symbols-outlined text-sm">add_circle</span>
                <span>
                  {selectedFaces.length > 0
                    ? `Poke Face #${selectedFaces[0]} Center`
                    : 'Add Vertex to Top Face Center'}
                </span>
              </button>
            </div>

            {/* 3. FEATURE 2 (VIEW 4): EXPAND VERTEX INTO CIRCLE / FACE */}
            <div className="p-3 bg-gradient-to-br from-purple-950/40 via-neutral-900 to-neutral-900 border border-purple-500/40 rounded-xl space-y-2.5 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-base text-purple-400">change_circle</span>
                  <span className="text-xs font-bold text-white">Expand Vertex into Circle</span>
                </div>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 font-mono">
                  BEVEL VERT
                </span>
              </div>

              <div className="space-y-1.5">
                <div>
                  <div className="flex justify-between text-xs text-neutral-300 mb-0.5">
                    <span>Radius (R):</span>
                    <span className="font-mono text-purple-300">{circleRadius.toFixed(2)}m</span>
                  </div>
                  <input
                    type="range"
                    min="0.05"
                    max="0.9"
                    step="0.02"
                    value={circleRadius}
                    onChange={(e) => setCircleRadius(parseFloat(e.target.value))}
                    className="w-full accent-purple-500 cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs text-neutral-300 mb-0.5">
                    <span>Circle Segments:</span>
                    <span className="font-mono text-purple-300">{circleSegments}</span>
                  </div>
                  <input
                    type="range"
                    min="4"
                    max="32"
                    step="4"
                    value={circleSegments}
                    onChange={(e) => setCircleSegments(parseInt(e.target.value, 10))}
                    className="w-full accent-purple-500 cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs text-neutral-300 mb-0.5">
                    <span>Cap Height Offset:</span>
                    <span className="font-mono text-purple-300">{circleHeightOffset.toFixed(2)}m</span>
                  </div>
                  <input
                    type="range"
                    min="-0.5"
                    max="0.5"
                    step="0.05"
                    value={circleHeightOffset}
                    onChange={(e) => setCircleHeightOffset(parseFloat(e.target.value))}
                    className="w-full accent-purple-500 cursor-pointer"
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={selectedVertices.length === 0}
                onClick={handleExpandVertexToCircle}
                className="w-full py-2 px-3 rounded-lg bg-gradient-to-r from-purple-600 to-indigo-600 hover:opacity-95 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md"
              >
                <span className="material-symbols-outlined text-sm">radio_button_unchecked</span>
                <span>Expand Selected Vertex into Circle</span>
              </button>
            </div>

            {/* 4. MOVE / RAISE SELECTION */}
            <div className="p-3 bg-neutral-900 border border-neutral-800 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-sm text-teal-400">open_with</span>
                  <span>Move & Raise Selection</span>
                </span>
                <select
                  value={moveStep}
                  onChange={(e) => setMoveStep(parseFloat(e.target.value))}
                  className="bg-neutral-950 border border-neutral-700 rounded px-1.5 py-0.5 text-[10px] font-mono text-teal-300"
                >
                  <option value={0.01}>Step 0.01m</option>
                  <option value={0.05}>Step 0.05m</option>
                  <option value={0.1}>Step 0.10m</option>
                  <option value={0.25}>Step 0.25m</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!hasAnySelection}
                  onClick={() => handleMoveAlongNormal(moveStep * 2)}
                  className="py-2 px-2.5 bg-teal-950/60 hover:bg-teal-900 disabled:opacity-35 border border-teal-500/40 text-teal-300 rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-sm">arrow_upward</span>
                  <span>Raise (+Normal)</span>
                </button>
                <button
                  type="button"
                  disabled={!hasAnySelection}
                  onClick={() => handleMoveAlongNormal(-moveStep * 2)}
                  className="py-2 px-2.5 bg-neutral-800 hover:bg-neutral-700 disabled:opacity-35 text-neutral-300 rounded-lg text-xs font-medium flex items-center justify-center gap-1 transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-sm">arrow_downward</span>
                  <span>Lower (-Normal)</span>
                </button>
              </div>

              <div className="space-y-1.5 pt-1">
                {[
                  { label: 'Translate X:', dx: moveStep, dy: 0, dz: 0 },
                  { label: 'Translate Y:', dx: 0, dy: moveStep, dz: 0 },
                  { label: 'Translate Z:', dx: 0, dy: 0, dz: moveStep }
                ].map((ax) => (
                  <div key={ax.label} className="flex items-center justify-between text-[11px] text-neutral-400">
                    <span>{ax.label}</span>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        disabled={!hasAnySelection}
                        onClick={() => handleMoveSelected(-ax.dx, -ax.dy, -ax.dz)}
                        className="px-2 py-0.5 rounded bg-neutral-800 hover:bg-neutral-700 disabled:opacity-35 text-white cursor-pointer font-mono"
                      >
                        -{moveStep}
                      </button>
                      <button
                        type="button"
                        disabled={!hasAnySelection}
                        onClick={() => handleMoveSelected(ax.dx, ax.dy, ax.dz)}
                        className="px-2 py-0.5 rounded bg-neutral-800 hover:bg-neutral-700 disabled:opacity-35 text-white cursor-pointer font-mono"
                      >
                        +{moveStep}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 5. FACE MODELING TOOLS (Extrude, Inset, Delete) */}
            <div className="p-3 bg-neutral-900 border border-neutral-800 rounded-xl space-y-2.5">
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <span className="material-symbols-outlined text-sm text-purple-400">construction</span>
                <span>Face Modeling Actions</span>
              </span>

              <div className="space-y-1.5 text-[11px]">
                <div>
                  <div className="flex justify-between text-neutral-400 mb-0.5">
                    <span>Extrude Distance:</span>
                    <span className="font-mono text-purple-300">{extrudeDistance.toFixed(2)}m</span>
                  </div>
                  <input
                    type="range"
                    min="-0.5"
                    max="1.0"
                    step="0.05"
                    value={extrudeDistance}
                    onChange={(e) => setExtrudeDistance(parseFloat(e.target.value))}
                    className="w-full accent-purple-500 cursor-pointer"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-neutral-400 mb-0.5">
                    <span>Inset Ratio:</span>
                    <span className="font-mono text-sky-300">{(insetAmount * 100).toFixed(0)}%</span>
                  </div>
                  <input
                    type="range"
                    min="0.05"
                    max="0.7"
                    step="0.05"
                    value={insetAmount}
                    onChange={(e) => setInsetAmount(parseFloat(e.target.value))}
                    className="w-full accent-sky-500 cursor-pointer"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <button
                  type="button"
                  disabled={selectedFaces.length === 0}
                  onClick={handleExtrudeFace}
                  className="py-1.5 px-2 bg-neutral-800 hover:bg-neutral-700 disabled:opacity-30 disabled:cursor-not-allowed text-neutral-200 rounded-lg flex items-center justify-center gap-1 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-sm">unfold_more</span>
                  <span>Extrude Face</span>
                </button>
                <button
                  type="button"
                  disabled={selectedFaces.length === 0}
                  onClick={handleInsetFace}
                  className="py-1.5 px-2 bg-neutral-800 hover:bg-neutral-700 disabled:opacity-30 disabled:cursor-not-allowed text-neutral-200 rounded-lg flex items-center justify-center gap-1 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-sm">fit_screen</span>
                  <span>Inset Face</span>
                </button>
              </div>

              <div className="pt-2 border-t border-neutral-800 flex items-center justify-between">
                <button
                  type="button"
                  disabled={!hasAnySelection}
                  onClick={handleDeleteSelected}
                  className="px-2.5 py-1.5 rounded-lg bg-red-950/40 hover:bg-red-900/60 disabled:opacity-35 border border-red-500/40 text-red-300 text-xs flex items-center gap-1 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-sm">delete</span>
                  <span>Delete Element</span>
                </button>

                <button
                  type="button"
                  onClick={handleResetToPrimitive}
                  className="px-2.5 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-400 hover:text-white text-xs flex items-center gap-1 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-sm">restart_alt</span>
                  <span>Reset Primitive</span>
                </button>
              </div>
            </div>

          </div>
        </div>

        {/* Bottom Footer Actions */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-neutral-800 bg-neutral-900/90">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-neutral-700 hover:bg-neutral-800 text-neutral-300 text-xs font-semibold transition-colors cursor-pointer"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={handleApplyToScene}
            className="px-6 py-2 rounded-xl bg-gradient-to-r from-teal-500 via-teal-600 to-emerald-600 hover:opacity-95 text-black font-bold text-xs shadow-lg shadow-teal-500/25 flex items-center gap-2 transition-all cursor-pointer"
          >
            <span className="material-symbols-outlined text-base">check_circle</span>
            <span>Apply & Save Geometry to Scene</span>
          </button>
        </div>

      </div>
    </div>
  );
}
