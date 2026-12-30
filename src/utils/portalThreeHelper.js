import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// =========================================================================
// PROCEDURAL TEXTURE GENERATORS
// =========================================================================

export function generateProceduralAuroraTexture(THREE_LIB = THREE) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const bg = ctx.createLinearGradient(0, 0, 0, canvas.height);
  bg.addColorStop(0, '#020617');
  bg.addColorStop(0.45, '#041226');
  bg.addColorStop(0.75, '#072227');
  bg.addColorStop(1, '#020712');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Flowing polar aurora curtains
  const bands = [
    { y: 175, amp: 48, freq: 2.2, c0: 'rgba(16, 185, 129, 0.55)', c1: 'rgba(6, 182, 212, 0.18)' },
    { y: 230, amp: 38, freq: 3.1, c0: 'rgba(56, 189, 248, 0.45)', c1: 'rgba(168, 85, 247, 0.16)' },
    { y: 140, amp: 32, freq: 1.7, c0: 'rgba(168, 85, 247, 0.35)', c1: 'rgba(16, 185, 129, 0.08)' }
  ];
  bands.forEach((b, bi) => {
    for (let x = 0; x < canvas.width; x += 6) {
      const t = (x / canvas.width) * Math.PI * 2 * b.freq + bi * 1.4;
      const cy = b.y + Math.sin(t) * b.amp + Math.cos(t * 1.8) * (b.amp * 0.35);
      const h = 110 + Math.sin(t * 2.5) * 35;
      const grad = ctx.createLinearGradient(x, cy - h * 0.6, x, cy + h * 0.5);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.45, b.c0);
      grad.addColorStop(0.75, b.c1);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, cy - h * 0.6, 8, h * 1.1);
    }
  });

  // Crisp alpine starfield
  for (let i = 0; i < 380; i++) {
    const x = Math.random() * canvas.width;
    const y = Math.random() * canvas.height * 0.78;
    const r = Math.random() * 1.4 + 0.3;
    const a = Math.random() * 0.8 + 0.2;
    ctx.fillStyle = `rgba(224, 242, 254, ${a})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE_LIB.CanvasTexture(canvas);
  tex.wrapS = THREE_LIB.RepeatWrapping;
  tex.wrapT = THREE_LIB.ClampToEdgeWrapping;
  if (THREE_LIB.SRGBColorSpace !== undefined) tex.colorSpace = THREE_LIB.SRGBColorSpace;
  return tex;
}

export function generateProceduralSynthwaveTexture(THREE_LIB = THREE) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const sky = ctx.createLinearGradient(0, 0, 0, canvas.height);
  sky.addColorStop(0, '#090218');
  sky.addColorStop(0.38, '#26084a');
  sky.addColorStop(0.56, '#9d174d');
  sky.addColorStop(0.64, '#f97316');
  sky.addColorStop(0.67, '#0f0524');
  sky.addColorStop(1, '#04010d');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Retro segmented horizon sun
  const sunX = canvas.width * 0.5;
  const sunY = canvas.height * 0.52;
  const sunR = 76;
  const sunGrad = ctx.createLinearGradient(sunX, sunY - sunR, sunX, sunY + sunR);
  sunGrad.addColorStop(0, '#fef08a');
  sunGrad.addColorStop(0.5, '#fb7185');
  sunGrad.addColorStop(1, '#c026d3');
  ctx.save();
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = sunGrad;
  ctx.fillRect(sunX - sunR, sunY - sunR, sunR * 2, sunR * 2);
  ctx.fillStyle = '#26084a';
  for (let band = 0; band < 6; band++) {
    const by = sunY + 6 + band * 12;
    ctx.fillRect(sunX - sunR, by, sunR * 2, 2.5 + band * 1.1);
  }
  ctx.restore();

  // Perspective neon horizon lines on lower hemisphere
  ctx.strokeStyle = 'rgba(236, 72, 153, 0.55)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 10; i++) {
    const y = canvas.height * 0.67 + Math.pow(i / 10, 1.8) * (canvas.height * 0.33);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
  }

  for (let i = 0; i < 240; i++) {
    const x = Math.random() * canvas.width;
    const y = Math.random() * canvas.height * 0.48;
    ctx.fillStyle = `rgba(255, 240, 255, ${Math.random() * 0.75 + 0.2})`;
    ctx.fillRect(x, y, 1.5, 1.5);
  }

  const tex = new THREE_LIB.CanvasTexture(canvas);
  tex.wrapS = THREE_LIB.RepeatWrapping;
  tex.wrapT = THREE_LIB.ClampToEdgeWrapping;
  if (THREE_LIB.SRGBColorSpace !== undefined) tex.colorSpace = THREE_LIB.SRGBColorSpace;
  return tex;
}

export function generateProceduralNebulaTexture(THREE_LIB = THREE) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const bgGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  bgGrad.addColorStop(0, '#030514');
  bgGrad.addColorStop(0.5, '#070b1e');
  bgGrad.addColorStop(1, '#02030a');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const drawCloud = (cx, cy, r, c1, c2) => {
    const g = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
    g.addColorStop(0, c1);
    g.addColorStop(0.5, c2);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  };

  drawCloud(280, 200, 240, 'rgba(168, 85, 247, 0.45)', 'rgba(59, 130, 246, 0.15)');
  drawCloud(720, 310, 260, 'rgba(6, 182, 212, 0.4)', 'rgba(99, 102, 241, 0.15)');
  drawCloud(460, 280, 190, 'rgba(236, 72, 153, 0.35)', 'rgba(147, 51, 234, 0.1)');
  drawCloud(860, 180, 210, 'rgba(56, 189, 248, 0.35)', 'rgba(30, 58, 138, 0.1)');

  for (let i = 0; i < 450; i++) {
    const x = Math.random() * canvas.width;
    const y = Math.random() * canvas.height;
    const radius = Math.random() * 1.5 + 0.3;
    const alpha = Math.random() * 0.85 + 0.15;
    ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE_LIB.CanvasTexture(canvas);
  tex.wrapS = THREE_LIB.RepeatWrapping;
  tex.wrapT = THREE_LIB.ClampToEdgeWrapping;
  return tex;
}

export function generateProceduralGridTexture(gridColor = '#38bdf8', bgColor = '#020617', THREE_LIB = THREE) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = gridColor;
  ctx.lineWidth = 4;
  ctx.strokeRect(0, 0, 256, 256);

  ctx.strokeStyle = gridColor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(128, 0); ctx.lineTo(128, 256);
  ctx.moveTo(0, 128); ctx.lineTo(256, 128);
  ctx.stroke();

  const tex = new THREE_LIB.CanvasTexture(canvas);
  tex.wrapS = THREE_LIB.RepeatWrapping;
  tex.wrapT = THREE_LIB.RepeatWrapping;
  tex.repeat.set(6, 6);
  return tex;
}

export function generateHolographicTextTexture(text = 'STAR weAR', color = '#38bdf8', THREE_LIB = THREE) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, 512, 128);

  ctx.fillStyle = 'rgba(8, 14, 29, 0.8)';
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(16, 16, 480, 96, 24);
  } else {
    ctx.rect(16, 16, 480, 96);
  }
  ctx.fill();
  ctx.stroke();

  ctx.shadowColor = color;
  ctx.shadowBlur = 18;
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px "Inter", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 64);

  const tex = new THREE_LIB.CanvasTexture(canvas);
  return tex;
}

export function generateParticleSprite(shape = 'sparkle', THREE_LIB = THREE) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, 64, 64);

  if (shape === 'circle') {
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.3, 'rgba(255, 255, 255, 0.85)');
    grad.addColorStop(0.7, 'rgba(255, 255, 255, 0.25)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(32, 32, 30, 0, Math.PI * 2);
    ctx.fill();
  } else if (shape === 'diamond') {
    ctx.save();
    ctx.translate(32, 32);
    ctx.rotate(Math.PI / 4);
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 26);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.4, 'rgba(255, 255, 255, 0.8)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(-18, -18, 36, 36);
    ctx.restore();
  } else if (shape === 'heart') {
    ctx.save();
    ctx.translate(32, 34);
    ctx.beginPath();
    const d = 1.3;
    ctx.moveTo(0, 5 * d);
    ctx.bezierCurveTo(0, 0, -16 * d, -8 * d, -16 * d, -18 * d);
    ctx.bezierCurveTo(-16 * d, -26 * d, -6 * d, -28 * d, 0, -20 * d);
    ctx.bezierCurveTo(6 * d, -28 * d, 16 * d, -26 * d, 16 * d, -18 * d);
    ctx.bezierCurveTo(16 * d, -8 * d, 0, 0, 0, 5 * d);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.shadowColor = 'rgba(255, 255, 255, 0.8)';
    ctx.shadowBlur = 8;
    ctx.fill();
    ctx.restore();
  } else {
    // 'sparkle' | 'star'
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.25, 'rgba(255, 255, 255, 0.6)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(32, 2);
    ctx.quadraticCurveTo(32, 32, 62, 32);
    ctx.quadraticCurveTo(32, 32, 32, 62);
    ctx.quadraticCurveTo(32, 32, 2, 32);
    ctx.quadraticCurveTo(32, 32, 32, 2);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.arc(32, 32, 8, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.fill();
  }

  const texture = new THREE_LIB.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

// =========================================================================
// SHARED PORTAL GEOMETRY, SHADER, ARTIFACT & PARTICLE BUILDERS
// Used by both `createPortalObject3D` (ProductViewer) and `ar-portal` (ARTest / ARExperience)
// =========================================================================

function createShapeContour(shapeType, width, height, radius, expand = 0, THREE_LIB = THREE) {
  const s = new THREE_LIB.Shape();

  if (shapeType === 'arch') {
    const r = width / 2 + expand;
    const straightH = Math.max(0.1, height - width / 2);
    const yBottom = -height / 2 - expand;
    const yArchCenter = -height / 2 + straightH;
    s.moveTo(-r, yBottom);
    s.lineTo(r, yBottom);
    s.lineTo(r, yArchCenter);
    s.absarc(0, yArchCenter, r, 0, Math.PI, false);
    s.lineTo(-r, yBottom);
    return s;
  }

  if (shapeType === 'rounded-rect') {
    const hw = width / 2 + expand;
    const hh = height / 2 + expand;
    const cr = Math.min(hw, hh) * 0.34;
    s.moveTo(-hw + cr, -hh);
    s.lineTo(hw - cr, -hh);
    s.absarc(hw - cr, -hh + cr, cr, -Math.PI / 2, 0, false);
    s.lineTo(hw, hh - cr);
    s.absarc(hw - cr, hh - cr, cr, 0, Math.PI / 2, false);
    s.lineTo(-hw + cr, hh);
    s.absarc(-hw + cr, hh - cr, cr, Math.PI / 2, Math.PI, false);
    s.lineTo(-hw, -hh + cr);
    s.absarc(-hw + cr, -hh + cr, cr, Math.PI, Math.PI * 1.5, false);
    s.closePath();
    return s;
  }

  if (shapeType === 'rectangle') {
    const hw = width / 2 + expand;
    const hh = height / 2 + expand;
    s.moveTo(-hw, -hh);
    s.lineTo(hw, -hh);
    s.lineTo(hw, hh);
    s.lineTo(-hw, hh);
    s.closePath();
    return s;
  }

  if (shapeType === 'diamond') {
    const hw = Math.max(0.2, width * 0.58) + expand;
    const hh = Math.max(0.25, height * 0.58) + expand;
    s.moveTo(0, -hh);
    s.lineTo(hw, 0);
    s.lineTo(0, hh);
    s.lineTo(-hw, 0);
    s.closePath();
    return s;
  }

  if (shapeType === 'hexagon' || shapeType === 'octagon') {
    const sides = shapeType === 'octagon' ? 8 : 6;
    const r = radius + expand;
    const offset = shapeType === 'octagon' ? Math.PI / 8 : 0;
    for (let i = 0; i < sides; i++) {
      const angle = (i * Math.PI * 2) / sides + offset;
      const x = r * Math.cos(angle);
      const y = r * Math.sin(angle);
      if (i === 0) s.moveTo(x, y);
      else s.lineTo(x, y);
    }
    s.closePath();
    return s;
  }

  // 'circle'
  const r = radius + expand;
  s.absarc(0, 0, r, 0, Math.PI * 2, false);
  return s;
}

export function buildPortalApertureAndFrame(data, THREE_LIB = THREE) {
  const shapeType = data.shape || 'arch';
  const width = Math.max(0.2, Number(data.width ?? 1.1));
  const height = Math.max(0.2, Number(data.height ?? 1.8));
  const radius = Math.max(0.15, Number(data.radius ?? 0.7));
  const frameW = Math.max(0.02, Number(data.frameWidth ?? 0.08));
  const frameD = Math.max(0.02, Number(data.frameDepth ?? 0.08));
  const frameStyle = data.frameStyle || 'solid';

  const bevelSize = Math.min(0.016, frameW * 0.25);
  const bevelThickness = Math.min(0.016, frameD * 0.25);

  let apertureGeom = null;
  let frameGeom = null;
  let innerTrimGeom = null;

  if (shapeType === 'circle') {
    apertureGeom = new THREE_LIB.CircleGeometry(radius, 56);
    frameGeom = new THREE_LIB.TorusGeometry(radius + frameW * 0.45, Math.max(frameW * 0.5, frameD * 0.45), 18, 56);
    if (frameStyle === 'double-rim') {
      innerTrimGeom = new THREE_LIB.TorusGeometry(radius + frameW * 0.05, Math.max(0.01, frameW * 0.16), 12, 56);
    }
  } else {
    const innerShape = createShapeContour(shapeType, width, height, radius, 0, THREE_LIB);
    apertureGeom = shapeType === 'rectangle'
      ? new THREE_LIB.PlaneGeometry(width, height)
      : new THREE_LIB.ShapeGeometry(innerShape, 36);

    // Ensure normalized 0..1 UVs on apertureGeom so the GLSL energy vortex shader maps cleanly to every shape!
    apertureGeom.computeBoundingBox();
    const bb = apertureGeom.boundingBox;
    const pos = apertureGeom.attributes?.position;
    if (bb && pos) {
      const spanX = Math.max(1e-4, bb.max.x - bb.min.x);
      const spanY = Math.max(1e-4, bb.max.y - bb.min.y);
      const uvs = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        uvs[i * 2] = (pos.getX(i) - bb.min.x) / spanX;
        uvs[i * 2 + 1] = (pos.getY(i) - bb.min.y) / spanY;
      }
      apertureGeom.setAttribute('uv', new THREE_LIB.BufferAttribute(uvs, 2));
    }

    const outerShape = createShapeContour(shapeType, width, height, radius, frameW, THREE_LIB);
    const holePath = new THREE_LIB.Path(innerShape.getPoints(36));
    outerShape.holes.push(holePath);

    frameGeom = new THREE_LIB.ExtrudeGeometry(outerShape, {
      depth: frameD,
      bevelEnabled: true,
      bevelThickness,
      bevelSize,
      bevelSegments: 3,
      curveSegments: 36
    });
    frameGeom.translate(0, 0, -frameD / 2);

    if (frameStyle === 'double-rim') {
      const trimOuter = createShapeContour(shapeType, width, height, radius, frameW * 0.24, THREE_LIB);
      const trimHole = new THREE_LIB.Path(innerShape.getPoints(36));
      trimOuter.holes.push(trimHole);
      innerTrimGeom = new THREE_LIB.ExtrudeGeometry(trimOuter, {
        depth: frameD * 1.18,
        bevelEnabled: false,
        curveSegments: 36
      });
      innerTrimGeom.translate(0, 0, -(frameD * 1.18) / 2);
    }
  }

  const frameMat = new THREE_LIB.MeshStandardMaterial({
    color: new THREE_LIB.Color(data.frameColor || '#38bdf8'),
    metalness: data.frameMetalness !== undefined ? Number(data.frameMetalness) : 0.85,
    roughness: data.frameRoughness !== undefined ? Number(data.frameRoughness) : 0.22,
    emissive: new THREE_LIB.Color(data.frameEmissive || '#0284c7'),
    emissiveIntensity: Number(data.frameEmissiveIntensity ?? 1.5),
    side: THREE_LIB.DoubleSide
  });

  const frameMesh = frameGeom ? new THREE_LIB.Mesh(frameGeom, frameMat) : null;
  if (frameMesh) frameMesh.renderOrder = 15;

  let glowMesh = null;
  let glowMat = null;
  if (frameGeom && data.frameGlow !== false) {
    glowMat = new THREE_LIB.MeshBasicMaterial({
      color: new THREE_LIB.Color(data.frameEmissive || '#0284c7'),
      transparent: true,
      opacity: 0.24,
      blending: THREE_LIB.AdditiveBlending,
      wireframe: true,
      depthWrite: false,
      side: THREE_LIB.DoubleSide
    });
    glowMesh = new THREE_LIB.Mesh(frameGeom.clone(), glowMat);
    glowMesh.scale.multiplyScalar(1.022);
    glowMesh.renderOrder = 16;
  }

  const accentMeshes = [];
  if (innerTrimGeom) {
    const trimMat = new THREE_LIB.MeshStandardMaterial({
      color: new THREE_LIB.Color(data.frameEmissive || '#38bdf8'),
      emissive: new THREE_LIB.Color(data.frameEmissive || '#38bdf8'),
      emissiveIntensity: Math.max(1.2, Number(data.frameEmissiveIntensity ?? 1.5) * 1.35),
      metalness: 0.6,
      roughness: 0.15,
      side: THREE_LIB.DoubleSide
    });
    const trimMesh = new THREE_LIB.Mesh(innerTrimGeom, trimMat);
    trimMesh.renderOrder = 16;
    accentMeshes.push(trimMesh);
  }

  if (frameStyle === 'segmented') {
    const perimeterShape = createShapeContour(shapeType, width, height, radius, frameW * 0.55, THREE_LIB);
    const nodeCount = shapeType === 'diamond' ? 8 : shapeType === 'hexagon' ? 12 : shapeType === 'octagon' ? 16 : 12;
    const spacedPts = perimeterShape.getSpacedPoints(nodeCount);
    const nodeGeom = new THREE_LIB.BoxGeometry(frameW * 0.72, frameW * 0.34, frameD * 1.28);
    const nodeMat = new THREE_LIB.MeshStandardMaterial({
      color: new THREE_LIB.Color('#ffffff'),
      emissive: new THREE_LIB.Color(data.frameEmissive || data.frameColor || '#38bdf8'),
      emissiveIntensity: Math.max(1.6, Number(data.frameEmissiveIntensity ?? 1.5) * 1.4),
      metalness: 0.4,
      roughness: 0.15
    });
    for (let i = 0; i < nodeCount; i++) {
      const p = spacedPts[i];
      const pNext = spacedPts[(i + 1) % nodeCount];
      if (!p || !pNext) continue;
      const node = new THREE_LIB.Mesh(nodeGeom, nodeMat);
      node.position.set(p.x, p.y, 0);
      node.rotation.z = Math.atan2(pNext.y - p.y, pNext.x - p.x);
      node.renderOrder = 16;
      accentMeshes.push(node);
    }
  }

  return { apertureGeom, frameMesh, glowMesh, accentMeshes, frameMat, glowMat };
}

export function createPortalVortexMaterial(color = '#38bdf8', intensity = 0.45, speed = 1.0, THREE_LIB = THREE) {
  const uniforms = {
    uTime: { value: 0 },
    uColor: { value: new THREE_LIB.Color(color || '#38bdf8') },
    uIntensity: { value: Math.max(0, Number(intensity ?? 0.45)) },
    uSpeed: { value: Math.max(0, Number(speed ?? 1.0)) },
    uInsideFade: { value: 1.0 }
  };

  const mat = new THREE_LIB.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE_LIB.AdditiveBlending,
    side: THREE_LIB.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uSpeed;
      uniform float uInsideFade;
      varying vec2 vUv;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float a = atan(p.y, p.x);
        float t = uTime * uSpeed;

        // Swirling plasma arms + concentric threshold ripples
        float swirl = sin(a * 5.0 + r * 9.0 - t * 2.8) * 0.5 + 0.5;
        float ripple = sin(r * 16.0 - t * 4.2 + swirl * 1.4) * 0.5 + 0.5;
        float caustic = pow(swirl * 0.65 + ripple * 0.35, 2.2);

        // Keep center clearer so the interior 3D world shines through, brighter near rim
        float rimGlow = smoothstep(0.18, 0.98, r);
        float edgeRing = smoothstep(0.72, 0.96, r) * (1.0 - smoothstep(0.97, 1.08, r));
        float alpha = (caustic * (0.18 + rimGlow * 0.55) + edgeRing * 0.65) * uIntensity * uInsideFade;

        vec3 col = mix(uColor, vec3(1.0), edgeRing * 0.55 + caustic * 0.2);
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
      }
    `
  });

  return mat;
}

export function buildPortalArtifact(data, THREE_LIB = THREE) {
  const artifactGroup = new THREE_LIB.Group();
  artifactGroup.position.set(
    Number(data.modelPosX ?? 0),
    Number(data.modelPosY ?? 0),
    Number(data.modelPosZ ?? -1.3)
  );
  artifactGroup.scale.setScalar(Math.max(0.02, Number(data.modelScale ?? 0.4)));
  artifactGroup.rotation.set(
    ((Number(data.modelRotX ?? 0)) * Math.PI) / 180,
    ((Number(data.modelRotY ?? 0)) * Math.PI) / 180,
    ((Number(data.modelRotZ ?? 0)) * Math.PI) / 180
  );

  const rings = [];
  let planet = null;
  let moonOrbit = null;

  const primaryColor = data.frameColor || '#38bdf8';
  const emissiveColor = data.frameEmissive || '#0284c7';
  const type = data.artifactType || 'crystal';

  if (type === 'crystal') {
    const crystalGeom = new THREE_LIB.IcosahedronGeometry(0.42, 0);
    const crystalMat = new THREE_LIB.MeshStandardMaterial({
      color: new THREE_LIB.Color(primaryColor),
      metalness: 0.9,
      roughness: 0.12,
      emissive: new THREE_LIB.Color(emissiveColor),
      emissiveIntensity: 0.65,
      flatShading: true
    });
    artifactGroup.add(new THREE_LIB.Mesh(crystalGeom, crystalMat));
  } else if (type === 'cyber-core') {
    const coreColor = data.gridColor || primaryColor;
    const coreMesh = new THREE_LIB.Mesh(
      new THREE_LIB.SphereGeometry(0.2, 24, 24),
      new THREE_LIB.MeshStandardMaterial({
        color: new THREE_LIB.Color(coreColor),
        emissive: new THREE_LIB.Color(coreColor),
        emissiveIntensity: 2.0,
        roughness: 0.2
      })
    );
    artifactGroup.add(coreMesh);

    const ringMat = new THREE_LIB.MeshStandardMaterial({
      color: new THREE_LIB.Color(primaryColor),
      emissive: new THREE_LIB.Color(emissiveColor),
      emissiveIntensity: 0.85,
      metalness: 0.9,
      roughness: 0.2,
      wireframe: true
    });
    const r1 = new THREE_LIB.Mesh(new THREE_LIB.TorusGeometry(0.36, 0.018, 12, 36), ringMat);
    const r2 = new THREE_LIB.Mesh(new THREE_LIB.TorusGeometry(0.46, 0.018, 12, 36), ringMat);
    artifactGroup.add(r1, r2);
    rings.push(r1, r2);
  } else if (type === 'star-emblem') {
    const starShape = new THREE_LIB.Shape();
    const pts = 5;
    for (let i = 0; i < pts * 2; i++) {
      const r = i % 2 === 0 ? 0.42 : 0.2;
      const a = (i * Math.PI) / pts - Math.PI / 2;
      const x = r * Math.cos(a);
      const y = r * Math.sin(a);
      if (i === 0) starShape.moveTo(x, y);
      else starShape.lineTo(x, y);
    }
    starShape.closePath();
    const starGeom = new THREE_LIB.ExtrudeGeometry(starShape, {
      depth: 0.08,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.02
    });
    starGeom.center();
    const starMat = new THREE_LIB.MeshStandardMaterial({
      color: new THREE_LIB.Color(primaryColor),
      metalness: 0.92,
      roughness: 0.18,
      emissive: new THREE_LIB.Color(emissiveColor),
      emissiveIntensity: 0.75
    });
    artifactGroup.add(new THREE_LIB.Mesh(starGeom, starMat));
  } else if (type === 'floating-rings') {
    const pearl = new THREE_LIB.Mesh(
      new THREE_LIB.OctahedronGeometry(0.16, 1),
      new THREE_LIB.MeshStandardMaterial({
        color: new THREE_LIB.Color('#ffffff'),
        emissive: new THREE_LIB.Color(primaryColor),
        emissiveIntensity: 2.2,
        metalness: 0.2,
        roughness: 0.1
      })
    );
    artifactGroup.add(pearl);

    const ringSpecs = [
      { r: 0.30, tube: 0.016, rx: 0.3, ry: 0.1 },
      { r: 0.42, tube: 0.014, rx: 1.1, ry: 0.5 },
      { r: 0.54, tube: 0.012, rx: 0.6, ry: 1.4 }
    ];
    const ringMat = new THREE_LIB.MeshStandardMaterial({
      color: new THREE_LIB.Color(primaryColor),
      emissive: new THREE_LIB.Color(emissiveColor),
      emissiveIntensity: 0.95,
      metalness: 0.92,
      roughness: 0.15
    });
    ringSpecs.forEach((spec) => {
      const m = new THREE_LIB.Mesh(new THREE_LIB.TorusGeometry(spec.r, spec.tube, 14, 48), ringMat);
      m.rotation.set(spec.rx, spec.ry, 0);
      artifactGroup.add(m);
      rings.push(m);
    });
  } else if (type === 'holo-planet') {
    planet = new THREE_LIB.Mesh(
      new THREE_LIB.SphereGeometry(0.28, 24, 24),
      new THREE_LIB.MeshStandardMaterial({
        color: new THREE_LIB.Color(primaryColor),
        emissive: new THREE_LIB.Color(emissiveColor),
        emissiveIntensity: 1.15,
        metalness: 0.45,
        roughness: 0.25,
        wireframe: true
      })
    );
    artifactGroup.add(planet);

    const innerSphere = new THREE_LIB.Mesh(
      new THREE_LIB.SphereGeometry(0.24, 24, 24),
      new THREE_LIB.MeshStandardMaterial({
        color: new THREE_LIB.Color(emissiveColor),
        emissive: new THREE_LIB.Color(primaryColor),
        emissiveIntensity: 0.55,
        transparent: true,
        opacity: 0.72,
        roughness: 0.2
      })
    );
    artifactGroup.add(innerSphere);

    const saturnRing = new THREE_LIB.Mesh(
      new THREE_LIB.RingGeometry(0.36, 0.52, 48),
      new THREE_LIB.MeshBasicMaterial({
        color: new THREE_LIB.Color(primaryColor),
        transparent: true,
        opacity: 0.65,
        side: THREE_LIB.DoubleSide,
        blending: THREE_LIB.AdditiveBlending,
        depthWrite: false
      })
    );
    saturnRing.rotation.x = Math.PI * 0.38;
    saturnRing.rotation.y = 0.25;
    artifactGroup.add(saturnRing);

    moonOrbit = new THREE_LIB.Group();
    const moon = new THREE_LIB.Mesh(
      new THREE_LIB.SphereGeometry(0.055, 16, 16),
      new THREE_LIB.MeshStandardMaterial({
        color: new THREE_LIB.Color('#ffffff'),
        emissive: new THREE_LIB.Color(primaryColor),
        emissiveIntensity: 1.6
      })
    );
    moon.position.set(0.56, 0.08, 0);
    moonOrbit.add(moon);
    artifactGroup.add(moonOrbit);
  } else {
    // 'pedestal' — Hexagonal podium dais + hovering octahedron relic
    const dais = new THREE_LIB.Mesh(
      new THREE_LIB.CylinderGeometry(0.5, 0.6, 0.35, 6),
      new THREE_LIB.MeshStandardMaterial({
        color: new THREE_LIB.Color('#1e293b'),
        metalness: 0.75,
        roughness: 0.28,
        emissive: new THREE_LIB.Color(primaryColor),
        emissiveIntensity: 0.3
      })
    );
    dais.position.y = -0.3;
    artifactGroup.add(dais);

    const relic = new THREE_LIB.Mesh(
      new THREE_LIB.OctahedronGeometry(0.24, 0),
      new THREE_LIB.MeshStandardMaterial({
        color: new THREE_LIB.Color(primaryColor),
        metalness: 0.9,
        roughness: 0.1,
        emissive: new THREE_LIB.Color(emissiveColor),
        emissiveIntensity: 0.85
      })
    );
    relic.position.y = 0.2;
    artifactGroup.add(relic);
  }

  return { artifactGroup, rings, planet, moonOrbit };
}

export function stepPortalParticles(
  particlesObj,
  particleVelocities,
  particleMode = 'stars',
  particleSpeed = 1.0,
  depth = 3.5,
  chamberWidth = 3.0,
  chamberHeight = 3.0,
  timeSec = 0
) {
  if (!particlesObj || !particlesObj.geometry) return;
  const posAttr = particlesObj.geometry.attributes.position;
  if (!posAttr) return;
  const posArr = posAttr.array;
  const speed = Math.max(0, Number(particleSpeed ?? 1.0));
  const halfW = chamberWidth * 0.48;
  const halfH = chamberHeight * 0.48;

  for (let i = 0; i < particleVelocities.length; i++) {
    const v = particleVelocities[i];
    const ix = i * 3;
    if (particleMode === 'embers') {
      posArr[ix] += Math.sin(timeSec * 2.2 + (v.phase || i)) * 0.0025 * speed;
      posArr[ix + 1] += Math.abs(v.vy || 0.006) * 2.0 * speed;
      posArr[ix + 2] += v.vz * 0.45 * speed;
      if (posArr[ix + 1] > halfH) posArr[ix + 1] = -halfH;
    } else if (particleMode === 'cyber') {
      posArr[ix + 1] -= Math.abs(v.vy || 0.009) * 2.4 * speed;
      if (posArr[ix + 1] < -halfH) posArr[ix + 1] = halfH;
    } else if (particleMode === 'vortex') {
      const x = posArr[ix];
      const y = posArr[ix + 1];
      const ang = 0.024 * speed;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      posArr[ix] = x * ca - y * sa;
      posArr[ix + 1] = x * sa + y * ca;
      posArr[ix + 2] += Math.abs(v.vz || 0.005) * 1.15 * speed;
    } else {
      // 'stars'
      posArr[ix] += v.vx * speed;
      posArr[ix + 1] += v.vy * speed;
      posArr[ix + 2] += v.vz * speed;
    }

    if (posArr[ix] > halfW) posArr[ix] = -halfW;
    else if (posArr[ix] < -halfW) posArr[ix] = halfW;

    if (posArr[ix + 2] > -0.05) {
      posArr[ix + 2] = -depth + 0.1;
    } else if (posArr[ix + 2] < -depth) {
      posArr[ix + 2] = -0.1;
    }
  }
  posAttr.needsUpdate = true;
}

// =========================================================================
// 3D PORTAL OBJECT BUILDER
// =========================================================================

export function createPortalObject3D(portalConfig, THREE_LIB = THREE, currentModelGroup = null) {
  if (!portalConfig) return null;

  const data = {
    shape: portalConfig.shape || 'arch',
    width: Number(portalConfig.width ?? 1.1),
    height: Number(portalConfig.height ?? 1.8),
    radius: Number(portalConfig.radius ?? 0.7),
    depth: Number(portalConfig.depth ?? 3.5),
    frameStyle: portalConfig.frameStyle || 'solid',
    frameColor: portalConfig.frameColor || '#38bdf8',
    frameWidth: Number(portalConfig.frameWidth ?? 0.08),
    frameDepth: Number(portalConfig.frameDepth ?? 0.08),
    frameMetalness: portalConfig.frameMetalness !== undefined ? Number(portalConfig.frameMetalness) : 0.85,
    frameRoughness: portalConfig.frameRoughness !== undefined ? Number(portalConfig.frameRoughness) : 0.22,
    frameEmissive: portalConfig.frameEmissive || '#0284c7',
    frameEmissiveIntensity: Number(portalConfig.frameEmissiveIntensity ?? 1.5),
    framePulseSpeed: Number(portalConfig.framePulseSpeed ?? 0),
    frameGlow: portalConfig.frameGlow !== false,
    glassTint: portalConfig.glassTint || '#38bdf8',
    glassOpacity: Number(portalConfig.glassOpacity ?? 0.05),
    vortexEnabled: Boolean(portalConfig.vortexEnabled),
    vortexColor: portalConfig.vortexColor || portalConfig.frameEmissive || '#38bdf8',
    vortexSpeed: Number(portalConfig.vortexSpeed ?? 1.0),
    vortexIntensity: Number(portalConfig.vortexIntensity ?? 0.45),
    interiorType: portalConfig.interiorType || 'nebula',
    skyboxUrl: portalConfig.skyboxUrl || '',
    skyboxScale: Number(portalConfig.skyboxScale ?? 1.0),
    skyboxPosX: Number(portalConfig.skyboxPosX ?? 0.0),
    skyboxPosY: Number(portalConfig.skyboxPosY ?? 0.0),
    skyboxPosZ: Number(portalConfig.skyboxPosZ ?? 0.0),
    skyboxRotX: Number(portalConfig.skyboxRotX ?? 0),
    skyboxRotY: Number(portalConfig.skyboxRotY ?? 0),
    skyboxRotZ: Number(portalConfig.skyboxRotZ ?? 0),
    skyboxBlur: Number(portalConfig.skyboxBlur ?? 0),
    interiorColor: portalConfig.interiorColor || '#050714',
    wallColor: portalConfig.wallColor || '#0f172a',
    floorColor: portalConfig.floorColor || '#020617',
    gridColor: portalConfig.gridColor || '#38bdf8',
    interiorLightColor: portalConfig.interiorLightColor || '#e0f2fe',
    interiorLightIntensity: Number(portalConfig.interiorLightIntensity ?? 2.0),
    interiorModelType: portalConfig.interiorModelType || 'artifact',
    artifactType: portalConfig.artifactType || 'crystal',
    customModelUrl: portalConfig.customModelUrl || '',
    modelScale: Number(portalConfig.modelScale ?? 0.4),
    modelPosX: Number(portalConfig.modelPosX ?? 0.0),
    modelPosY: Number(portalConfig.modelPosY ?? 0.0),
    modelPosZ: Number(portalConfig.modelPosZ ?? -1.3),
    modelRotSpeed: Number(portalConfig.modelRotSpeed ?? 0),
    modelRotX: Number(portalConfig.modelRotX ?? 0),
    modelRotY: Number(portalConfig.modelRotY ?? 0),
    modelRotZ: Number(portalConfig.modelRotZ ?? 0),
    particles: portalConfig.particles || 'stars',
    particleCount: Number(portalConfig.particleCount ?? 180),
    particleColor: portalConfig.particleColor || '#38bdf8',
    particleSpeed: Number(portalConfig.particleSpeed ?? 1.0),
    floatingText: portalConfig.floatingText !== undefined ? portalConfig.floatingText : 'STAR weAR',
    textColor: portalConfig.textColor || '#38bdf8',
    textScale: Number(portalConfig.textScale ?? 1.0),
    textPosY: Number(portalConfig.textPosY ?? 0.65),
    textPosZ: Number(portalConfig.textPosZ ?? -1.2),
    posX: Number(portalConfig.posX ?? 0.0),
    posY: Number(portalConfig.posY ?? 0.0),
    posZ: Number(portalConfig.posZ ?? 0.0),
    rotX: Number(portalConfig.rotX ?? 0),
    rotY: Number(portalConfig.rotY ?? 0),
    rotZ: Number(portalConfig.rotZ ?? 0)
  };

  const rootGroup = new THREE_LIB.Group();
  rootGroup.name = 'portal_3d_root';
  const portalFrameGroup = new THREE_LIB.Group();
  const interiorGroup = new THREE_LIB.Group();

  rootGroup.add(portalFrameGroup);
  rootGroup.add(interiorGroup);

  rootGroup.position.set(data.posX, data.posY, data.posZ);
  rootGroup.rotation.set(
    (data.rotX * Math.PI) / 180,
    (data.rotY * Math.PI) / 180,
    (data.rotZ * Math.PI) / 180
  );

  const width = Math.max(0.2, data.width);
  const height = Math.max(0.2, data.height);

  // 1. APERTURE & FRAME GEOMETRY (SHARED 7-SHAPE + 3-STYLE BUILDER)
  const { apertureGeom, frameMesh, glowMesh, accentMeshes, frameMat, glowMat } =
    buildPortalApertureAndFrame(data, THREE_LIB);

  // 2. APERTURE MASK MESH (STENCIL WRITE AT RENDERORDER 1) + GLASS TINT + ENERGY VORTEX
  let vortexMat = null;
  if (apertureGeom) {
    const maskMat = new THREE_LIB.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: false,
      stencilWrite: true,
      stencilRef: 1,
      stencilFunc: THREE_LIB.AlwaysStencilFunc,
      stencilZPass: THREE_LIB.ReplaceStencilOp,
      side: THREE_LIB.DoubleSide
    });
    const maskMesh = new THREE_LIB.Mesh(apertureGeom, maskMat);
    maskMesh.renderOrder = 1;
    portalFrameGroup.add(maskMesh);

    if (data.glassOpacity > 0.001) {
      const glassMat = new THREE_LIB.MeshBasicMaterial({
        color: new THREE_LIB.Color(data.glassTint),
        transparent: true,
        opacity: data.glassOpacity,
        side: THREE_LIB.DoubleSide,
        blending: THREE_LIB.AdditiveBlending,
        depthWrite: false
      });
      const glassMesh = new THREE_LIB.Mesh(apertureGeom.clone(), glassMat);
      glassMesh.renderOrder = 12;
      portalFrameGroup.add(glassMesh);
    }

    if (data.vortexEnabled && data.vortexIntensity > 0.001) {
      vortexMat = createPortalVortexMaterial(data.vortexColor, data.vortexIntensity, data.vortexSpeed, THREE_LIB);
      const vortexMesh = new THREE_LIB.Mesh(apertureGeom.clone(), vortexMat);
      vortexMesh.position.z = 0.003;
      vortexMesh.renderOrder = 13;
      portalFrameGroup.add(vortexMesh);
    }
  }

  // 3. FRAME MESH, GLOW HALO & ACCENTS (RENDERORDER 15-16)
  if (frameMesh) portalFrameGroup.add(frameMesh);
  if (glowMesh) portalFrameGroup.add(glowMesh);
  for (let i = 0; i < accentMeshes.length; i++) {
    portalFrameGroup.add(accentMeshes[i]);
  }

  // Helper to apply stencil pass mode to interior meshes
  const applyStencil = (mesh, stencilFunc = THREE_LIB.EqualStencilFunc) => {
    if (!mesh) return;
    mesh.renderOrder = 3;
    mesh.traverse((node) => {
      if ((node.isMesh || node.isPoints || node.isLine) && node.material) {
        node.renderOrder = 3;
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        mats.forEach((m) => {
          m.stencilWrite = true;
          m.stencilRef = 1;
          m.stencilFunc = stencilFunc;
          m.stencilZPass = THREE_LIB.KeepStencilOp;
          m.stencilFail = THREE_LIB.KeepStencilOp;
          m.stencilZFail = THREE_LIB.KeepStencilOp;
        });
      }
    });
  };

  // 4. INTERIOR CHAMBER (8 ENVIRONMENTS)
  const depth = Math.max(1.0, data.depth);
  const chamberWidth = Math.max(width * 2.2, 3.0);
  const chamberHeight = Math.max(height * 2.2, 3.0);

  if (data.interiorType === 'grid-room' || data.interiorType === 'matrix') {
    const boxGeom = new THREE_LIB.BoxGeometry(chamberWidth, chamberHeight, depth);
    const gColor = data.interiorType === 'matrix' ? '#10b981' : data.gridColor;
    const wColor = data.interiorType === 'matrix' ? '#021810' : data.wallColor;
    const gridTexture = generateProceduralGridTexture(gColor, data.floorColor, THREE_LIB);

    const wallMat = new THREE_LIB.MeshStandardMaterial({
      color: new THREE_LIB.Color(wColor),
      roughness: 0.8,
      metalness: 0.2,
      side: THREE_LIB.DoubleSide
    });
    const floorMat = new THREE_LIB.MeshStandardMaterial({
      color: new THREE_LIB.Color(data.floorColor),
      map: gridTexture,
      roughness: 0.3,
      metalness: 0.6,
      emissive: new THREE_LIB.Color(gColor),
      emissiveIntensity: 0.35,
      side: THREE_LIB.DoubleSide
    });

    const boxMaterials = [wallMat, wallMat, wallMat, floorMat, wallMat, wallMat];
    const roomMesh = new THREE_LIB.Mesh(boxGeom, boxMaterials);
    roomMesh.position.set(0, 0, -depth / 2);
    applyStencil(roomMesh);
    interiorGroup.add(roomMesh);
  } else if (data.interiorType === 'aurora' || data.interiorType === 'synthwave') {
    const sphereGeom = new THREE_LIB.SphereGeometry(14, 32, 32);
    const envTex = data.interiorType === 'aurora'
      ? generateProceduralAuroraTexture(THREE_LIB)
      : generateProceduralSynthwaveTexture(THREE_LIB);
    const sphereMat = new THREE_LIB.MeshBasicMaterial({
      map: envTex,
      side: THREE_LIB.DoubleSide
    });
    const sphereMesh = new THREE_LIB.Mesh(sphereGeom, sphereMat);
    sphereMesh.position.set(0, 0, -depth / 2);
    applyStencil(sphereMesh);
    interiorGroup.add(sphereMesh);

    if (data.interiorType === 'synthwave') {
      const floorTex = generateProceduralGridTexture(data.gridColor || '#ec4899', '#090218', THREE_LIB);
      const floorMesh = new THREE_LIB.Mesh(
        new THREE_LIB.PlaneGeometry(chamberWidth * 1.4, depth * 1.6),
        new THREE_LIB.MeshStandardMaterial({
          color: new THREE_LIB.Color('#14042b'),
          map: floorTex,
          emissive: new THREE_LIB.Color(data.gridColor || '#ec4899'),
          emissiveIntensity: 0.45,
          roughness: 0.25,
          metalness: 0.65,
          side: THREE_LIB.DoubleSide
        })
      );
      floorMesh.rotation.x = -Math.PI / 2;
      floorMesh.position.set(0, -height * 0.52, -depth * 0.6);
      applyStencil(floorMesh);
      interiorGroup.add(floorMesh);
    }
  } else if (data.interiorType === 'skybox') {
    const sphereGeom = new THREE_LIB.SphereGeometry(15, 32, 32);
    let skyTex = null;
    if (data.skyboxUrl) {
      const loader = new THREE_LIB.TextureLoader();
      skyTex = loader.load(data.skyboxUrl);
      if (THREE_LIB.SRGBColorSpace) skyTex.colorSpace = THREE_LIB.SRGBColorSpace;
      skyTex.minFilter = THREE_LIB.LinearMipmapLinearFilter;
      skyTex.generateMipmaps = true;
    } else {
      skyTex = generateProceduralNebulaTexture(THREE_LIB);
    }
    const sphereMat = new THREE_LIB.MeshBasicMaterial({
      map: skyTex,
      side: THREE_LIB.DoubleSide
    });
    const sphereMesh = new THREE_LIB.Mesh(sphereGeom, sphereMat);
    const s = Math.max(0.05, data.skyboxScale || 1.0);
    sphereMesh.scale.set(s, s, s);
    sphereMesh.position.set(data.skyboxPosX || 0, data.skyboxPosY || 0, -depth / 2 + (data.skyboxPosZ || 0));
    sphereMesh.rotation.set(
      (data.skyboxRotX * Math.PI) / 180,
      (data.skyboxRotY * Math.PI) / 180,
      (data.skyboxRotZ * Math.PI) / 180
    );
    applyStencil(sphereMesh);
    interiorGroup.add(sphereMesh);
  } else if (data.interiorType === 'void') {
    const sphereGeom = new THREE_LIB.SphereGeometry(12, 32, 32);
    const sphereMat = new THREE_LIB.MeshStandardMaterial({
      color: new THREE_LIB.Color(data.interiorColor),
      roughness: 0.9,
      metalness: 0.1,
      side: THREE_LIB.DoubleSide
    });
    const voidMesh = new THREE_LIB.Mesh(sphereGeom, sphereMat);
    voidMesh.position.set(0, 0, -depth / 2);
    applyStencil(voidMesh);
    interiorGroup.add(voidMesh);
  } else {
    // 'nebula' | 'starfield'
    const sphereGeom = new THREE_LIB.SphereGeometry(14, 32, 32);
    let envTexture = null;
    if (data.skyboxUrl) {
      const loader = new THREE_LIB.TextureLoader();
      envTexture = loader.load(data.skyboxUrl);
      if (THREE_LIB.SRGBColorSpace) envTexture.colorSpace = THREE_LIB.SRGBColorSpace;
    } else {
      envTexture = generateProceduralNebulaTexture(THREE_LIB);
    }

    const sphereMat = new THREE_LIB.MeshBasicMaterial({
      map: envTexture,
      color: new THREE_LIB.Color(data.interiorColor),
      side: THREE_LIB.DoubleSide
    });
    const sphereMesh = new THREE_LIB.Mesh(sphereGeom, sphereMat);
    sphereMesh.position.set(0, 0, -depth / 2);
    applyStencil(sphereMesh);
    interiorGroup.add(sphereMesh);
  }

  // Interior PointLight
  const pointLight = new THREE_LIB.PointLight(
    new THREE_LIB.Color(data.interiorLightColor),
    data.interiorLightIntensity,
    depth * 2
  );
  pointLight.position.set(0, 0.4, -depth * 0.4);
  interiorGroup.add(pointLight);

  // 5. INTERIOR ARTIFACT / MODEL
  let activeArtifact = null;
  let artifactRings = [];
  let artifactPlanet = null;
  let artifactMoonOrbit = null;
  let disposed = false;

  if (data.interiorModelType === 'current-product' && currentModelGroup) {
    const clone = currentModelGroup.clone(true);
    clone.position.set(data.modelPosX, data.modelPosY, data.modelPosZ);
    clone.scale.setScalar(data.modelScale);
    clone.rotation.set(
      (data.modelRotX * Math.PI) / 180,
      (data.modelRotY * Math.PI) / 180,
      (data.modelRotZ * Math.PI) / 180
    );
    applyStencil(clone);
    interiorGroup.add(clone);
    activeArtifact = clone;
  } else if (data.interiorModelType === 'custom-glb' && data.customModelUrl) {
    const LoaderClass = THREE_LIB.GLTFLoader || GLTFLoader;
    const loader = new LoaderClass();
    loader.load(
      data.customModelUrl,
      (gltf) => {
        if (disposed || !gltf?.scene) return;
        const model = gltf.scene;
        model.position.set(data.modelPosX, data.modelPosY, data.modelPosZ);
        model.scale.setScalar(data.modelScale);
        model.rotation.set(
          (data.modelRotX * Math.PI) / 180,
          (data.modelRotY * Math.PI) / 180,
          (data.modelRotZ * Math.PI) / 180
        );
        applyStencil(model);
        interiorGroup.add(model);
        activeArtifact = model;
      },
      undefined,
      (err) => {
        console.warn('[portalThreeHelper] Could not load custom portal GLB:', err);
      }
    );
  } else if (data.interiorModelType === 'artifact') {
    const built = buildPortalArtifact(data, THREE_LIB);
    applyStencil(built.artifactGroup);
    interiorGroup.add(built.artifactGroup);
    activeArtifact = built.artifactGroup;
    artifactRings = built.rings;
    artifactPlanet = built.planet;
    artifactMoonOrbit = built.moonOrbit;
  }

  // 6. INTERIOR PARTICLES
  let particlesObj = null;
  const particleVelocities = [];

  if (data.particles !== 'none' && data.particleCount > 0) {
    const pCount = Math.max(20, Math.min(400, data.particleCount));
    const pGeom = new THREE_LIB.BufferGeometry();
    const posArr = new Float32Array(pCount * 3);

    for (let i = 0; i < pCount; i++) {
      posArr[i * 3 + 0] = (Math.random() - 0.5) * chamberWidth * 0.9;
      posArr[i * 3 + 1] = (Math.random() - 0.5) * chamberHeight * 0.9;
      posArr[i * 3 + 2] = -Math.random() * depth;

      particleVelocities.push({
        vx: (Math.random() - 0.5) * 0.004,
        vy: (Math.random() - 0.5) * 0.004,
        vz: Math.random() * 0.006 + 0.002,
        phase: Math.random() * Math.PI * 2
      });
    }

    pGeom.setAttribute('position', new THREE_LIB.BufferAttribute(posArr, 3));
    const spriteTex = generateParticleSprite(data.particles === 'embers' ? 'circle' : 'sparkle', THREE_LIB);
    const pMat = new THREE_LIB.PointsMaterial({
      size: data.particles === 'cyber' ? 0.06 : 0.05,
      map: spriteTex,
      transparent: true,
      opacity: 0.85,
      color: new THREE_LIB.Color(data.particleColor),
      blending: THREE_LIB.AdditiveBlending,
      depthWrite: false
    });

    particlesObj = new THREE_LIB.Points(pGeom, pMat);
    particlesObj.frustumCulled = false;
    applyStencil(particlesObj);
    interiorGroup.add(particlesObj);
  }

  // 7. HOLOGRAPHIC FLOATING BANNER
  if (data.floatingText && String(data.floatingText).trim().length > 0) {
    const textTex = generateHolographicTextTexture(String(data.floatingText).trim(), data.textColor, THREE_LIB);
    if (textTex) {
      const planeGeom = new THREE_LIB.PlaneGeometry(1.2 * data.textScale, 0.3 * data.textScale);
      const planeMat = new THREE_LIB.MeshBasicMaterial({
        map: textTex,
        transparent: true,
        opacity: 0.9,
        side: THREE_LIB.DoubleSide,
        depthWrite: false
      });
      const bannerMesh = new THREE_LIB.Mesh(planeGeom, planeMat);
      bannerMesh.position.set(0, data.textPosY, data.textPosZ);
      applyStencil(bannerMesh);
      interiorGroup.add(bannerMesh);
    }
  }

  // Walk-through tracking vectors
  const tempCamWorld = new THREE_LIB.Vector3();
  const tempCamLocal = new THREE_LIB.Vector3();
  let isCameraInside = false;

  const setStencilMode = (isInside) => {
    const func = isInside ? THREE_LIB.AlwaysStencilFunc : THREE_LIB.EqualStencilFunc;
    interiorGroup.traverse((node) => {
      if ((node.isMesh || node.isPoints || node.isLine) && node.material) {
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        mats.forEach((m) => {
          m.stencilFunc = func;
          m.needsUpdate = true;
        });
      }
    });
  };

  return {
    group: rootGroup,
    portalFrameGroup,
    interiorGroup,
    update: (time, deltaMs, camera) => {
      const dt = (deltaMs || 16) / 1000;
      const timeSec = (time || 0) / 1000;

      // 0. Frame Emissive Pulse & Energy Vortex Shader
      if (frameMat && data.framePulseSpeed > 0) {
        const wave = 0.5 + 0.5 * Math.sin(timeSec * Math.PI * 2 * data.framePulseSpeed);
        frameMat.emissiveIntensity = data.frameEmissiveIntensity * (0.65 + wave * 0.7);
        if (glowMat) glowMat.opacity = 0.14 + wave * 0.22;
      }
      if (vortexMat?.uniforms?.uTime) {
        vortexMat.uniforms.uTime.value = timeSec;
        vortexMat.uniforms.uInsideFade.value = isCameraInside ? 0.0 : 1.0;
      }

      // 1. Artifact rotation & bobbing
      if (activeArtifact && data.modelRotSpeed > 0) {
        const radPerSec = (Math.PI * 2) / (data.modelRotSpeed / 1000);
        activeArtifact.rotation.y += radPerSec * dt;
        activeArtifact.position.y = data.modelPosY + Math.sin(time / 800) * 0.04;
      }

      // 2. Gyro / Astrolabe rings & Holo Planet animation
      if (artifactRings.length >= 2) {
        artifactRings[0].rotation.x += dt * 1.8;
        artifactRings[1].rotation.y += dt * 2.2;
        if (artifactRings[2]) artifactRings[2].rotation.z -= dt * 1.4;
      }
      if (artifactPlanet) artifactPlanet.rotation.y += dt * 0.55;
      if (artifactMoonOrbit) artifactMoonOrbit.rotation.y += dt * 1.25;

      // 3. Interior particle physics (stars / embers / cyber / vortex)
      stepPortalParticles(
        particlesObj,
        particleVelocities,
        data.particles,
        data.particleSpeed,
        depth,
        chamberWidth,
        chamberHeight,
        timeSec
      );

      // 4. Camera walk-through stencil transition
      if (camera) {
        try {
          rootGroup.updateMatrixWorld(true);
          camera.getWorldPosition(tempCamWorld);
          rootGroup.worldToLocal(tempCamLocal.copy(tempCamWorld));

          if (!Number.isNaN(tempCamLocal.z)) {
            const inside = tempCamLocal.z < -0.05 &&
              tempCamLocal.z > -depth - 1.5 &&
              Math.abs(tempCamLocal.x) < (width * 1.5 + 1.2) &&
              Math.abs(tempCamLocal.y) < (height * 1.5 + 1.2);

            if (inside !== isCameraInside) {
              isCameraInside = inside;
              setStencilMode(inside);
            }
          }
        } catch {
          /* ignore camera matrix sync error */
        }
      }
    },
    dispose: () => {
      disposed = true;
      rootGroup.traverse((node) => {
        if (node.geometry) node.geometry.dispose();
        if (node.material) {
          const mats = Array.isArray(node.material) ? node.material : [node.material];
          mats.forEach((m) => {
            if (m.map) m.map.dispose();
            m.dispose();
          });
        }
      });
    }
  };
}

// =========================================================================
// 3D STANDALONE PARTICLE SYSTEM BUILDER
// =========================================================================

export function createParticleSystemObject3D(particleConfig, THREE_LIB = THREE) {
  if (!particleConfig) return null;

  const data = {
    count: Math.max(10, Math.min(2000, Number(particleConfig.count ?? 300))),
    size: Math.max(0.005, Number(particleConfig.size ?? 0.04)),
    color: particleConfig.color || particleConfig.colorA || '#38bdf8',
    colorSecondary: particleConfig.colorSecondary || particleConfig.colorB || '#c084fc',
    opacity: Number(particleConfig.opacity ?? 0.85),
    shape: particleConfig.shape || 'sparkle',
    blending: particleConfig.blending || 'additive',
    direction: particleConfig.direction || particleConfig.motionType || 'float',
    speed: Number(particleConfig.speed ?? 1.0),
    rotationSpeed: Number(particleConfig.rotationSpeed ?? 0.2),
    spreadX: Number(particleConfig.spreadX ?? 3.0),
    spreadY: Number(particleConfig.spreadY ?? 3.0),
    spreadZ: Number(particleConfig.spreadZ ?? 3.0),
    posX: Number(particleConfig.posX ?? 0),
    posY: Number(particleConfig.posY ?? 0),
    posZ: Number(particleConfig.posZ ?? 0),
    rotX: Number(particleConfig.rotX ?? 0),
    rotY: Number(particleConfig.rotY ?? 0),
    rotZ: Number(particleConfig.rotZ ?? 0),
    twinkle: particleConfig.twinkle !== false
  };

  const group = new THREE_LIB.Group();
  group.name = 'particle_system_3d_root';
  group.position.set(data.posX, data.posY, data.posZ);
  group.rotation.set(
    (data.rotX * Math.PI) / 180,
    (data.rotY * Math.PI) / 180,
    (data.rotZ * Math.PI) / 180
  );

  const count = data.count;
  const geom = new THREE_LIB.BufferGeometry();
  const posArr = new Float32Array(count * 3);
  const colArr = new Float32Array(count * 3);
  const velocities = [];

  const colA = new THREE_LIB.Color(data.color);
  const colB = new THREE_LIB.Color(data.colorSecondary);

  const halfX = data.spreadX / 2;
  const halfY = data.spreadY / 2;
  const halfZ = data.spreadZ / 2;

  for (let i = 0; i < count; i++) {
    posArr[i * 3 + 0] = (Math.random() - 0.5) * data.spreadX;
    posArr[i * 3 + 1] = (Math.random() - 0.5) * data.spreadY;
    posArr[i * 3 + 2] = (Math.random() - 0.5) * data.spreadZ;

    const t = Math.random();
    const c = colA.clone().lerp(colB, t);
    colArr[i * 3 + 0] = c.r;
    colArr[i * 3 + 1] = c.g;
    colArr[i * 3 + 2] = c.b;

    let vx = (Math.random() - 0.5) * 0.008 * data.speed;
    let vy = (Math.random() - 0.5) * 0.008 * data.speed;
    let vz = (Math.random() - 0.5) * 0.008 * data.speed;

    if (data.direction === 'up') vy = (Math.random() * 0.015 + 0.005) * data.speed;
    else if (data.direction === 'down') vy = -(Math.random() * 0.015 + 0.005) * data.speed;
    else if (data.direction === 'vortex') {
      vx = (Math.random() - 0.5) * 0.01 * data.speed;
      vy = (Math.random() * 0.006 + 0.002) * data.speed;
    }

    velocities.push({ vx, vy, vz, phase: Math.random() * Math.PI * 2 });
  }

  geom.setAttribute('position', new THREE_LIB.BufferAttribute(posArr, 3));
  geom.setAttribute('color', new THREE_LIB.BufferAttribute(colArr, 3));

  const spriteTex = generateParticleSprite(data.shape, THREE_LIB);
  const mat = new THREE_LIB.PointsMaterial({
    size: data.size,
    map: spriteTex,
    vertexColors: true,
    transparent: true,
    opacity: data.opacity,
    blending: data.blending === 'normal' ? THREE_LIB.NormalBlending : THREE_LIB.AdditiveBlending,
    depthWrite: false
  });

  const pointsMesh = new THREE_LIB.Points(geom, mat);
  group.add(pointsMesh);

  return {
    group,
    pointsMesh,
    update: () => {
      const posAttr = geom.attributes.position;
      const pos = posAttr.array;

      for (let i = 0; i < count; i++) {
        const v = velocities[i];
        if (data.direction === 'vortex') {
          const x = pos[i * 3 + 0];
          const z = pos[i * 3 + 2];
          const angle = 0.02 * data.rotationSpeed;
          pos[i * 3 + 0] = x * Math.cos(angle) - z * Math.sin(angle);
          pos[i * 3 + 2] = x * Math.sin(angle) + z * Math.cos(angle);
          pos[i * 3 + 1] += v.vy;
        } else {
          pos[i * 3 + 0] += v.vx;
          pos[i * 3 + 1] += v.vy;
          pos[i * 3 + 2] += v.vz;
        }

        // Boundary wrap
        if (pos[i * 3 + 0] > halfX) pos[i * 3 + 0] = -halfX;
        else if (pos[i * 3 + 0] < -halfX) pos[i * 3 + 0] = halfX;

        if (pos[i * 3 + 1] > halfY) pos[i * 3 + 1] = -halfY;
        else if (pos[i * 3 + 1] < -halfY) pos[i * 3 + 1] = halfY;

        if (pos[i * 3 + 2] > halfZ) pos[i * 3 + 2] = -halfZ;
        else if (pos[i * 3 + 2] < -halfZ) pos[i * 3 + 2] = halfZ;
      }
      posAttr.needsUpdate = true;

      if (data.rotationSpeed > 0) {
        group.rotation.y += 0.005 * data.rotationSpeed;
      }
    },
    dispose: () => {
      geom.dispose();
      mat.dispose();
      if (spriteTex) spriteTex.dispose();
    }
  };
}
