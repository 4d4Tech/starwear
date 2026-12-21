/* eslint-disable react/prop-types */
import { useState, useEffect, useRef, useMemo } from 'react';
import * as THREE from 'three';
import {
  MATERIAL_PRESETS,
  COLOR_SWATCHES,
  INFLATION_PROFILES,
  createPrimitiveThreeGeometry
} from '../utils/geometryHelper';
import {
  COMPLEX_SVG_PRESETS,
  SVG_GROUPING_MODES,
  SVG_RELIEF_STYLES,
  decomposeSvgTo3DLayers
} from '../utils/svg3DComposer';

const SAMPLE_SVG_PRESETS = [
  ...COMPLEX_SVG_PRESETS,
  {
    id: 'star',
    name: '5-Point Star',
    icon: 'star',
    code: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">\n  <polygon points="50,5 64,36 98,36 70,57 81,91 50,70 19,91 30,57 2,36 36,36" fill="#fbbf24"/>\n</svg>`
  },
  {
    id: 'heart',
    name: 'Heart',
    icon: 'favorite',
    code: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">\n  <path d="M50 88 C20 60 5 40 5 25 A20 20 0 0 1 45 15 L50 20 L55 15 A20 20 0 0 1 95 25 C95 40 80 60 50 88 Z" fill="#f43f5e"/>\n</svg>`
  },
  {
    id: 'bolt',
    name: 'Lightning Bolt',
    icon: 'bolt',
    code: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">\n  <polygon points="55,5 15,55 45,55 35,95 85,45 55,45" fill="#f59e0b"/>\n</svg>`
  },
  {
    id: 'shield',
    name: 'Shield Badge',
    icon: 'security',
    code: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">\n  <path d="M50 5 L85 20 C85 60 50 95 50 95 C50 95 15 60 15 20 Z" fill="#38bdf8"/>\n</svg>`
  },
  {
    id: 'crown',
    name: 'Royal Crown',
    icon: 'crown',
    code: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">\n  <polygon points="10,80 90,80 85,30 65,55 50,20 35,55 15,30" fill="#eab308"/>\n</svg>`
  },
  {
    id: 'moon',
    name: 'Crescent Moon',
    icon: 'bedtime',
    code: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">\n  <path d="M40 10 A40 40 0 1 0 90 60 A32 32 0 1 1 40 10 Z" fill="#6366f1"/>\n</svg>`
  },
  {
    id: 'gear',
    name: 'Mechanical Gear',
    icon: 'settings',
    code: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">\n  <path d="M45 5 L55 5 L57 20 L66 23 L76 13 L83 20 L73 30 L76 39 L91 41 L91 51 L76 53 L73 62 L83 72 L76 79 L66 69 L57 72 L55 87 L45 87 L43 72 L34 69 L24 79 L17 72 L27 62 L24 53 L9 51 L9 41 L24 39 L27 30 L17 20 L24 13 L34 23 L43 20 Z M50 35 A15 15 0 1 0 50 65 A15 15 0 1 0 50 35 Z" fill="#64748b"/>\n</svg>`
  }
];

export default function PasteSvgModal({
  isOpen = false,
  onClose,
  onAddShape,
  appInstance,
  initialSvgCode = '',
  initialColor = '#38bdf8',
  isEditingExisting = false
}) {
  const [svgCode, setSvgCode] = useState(initialSvgCode || SAMPLE_SVG_PRESETS[0].code);
  const [shapeName, setShapeName] = useState(initialSvgCode ? 'SVG Composition' : SAMPLE_SVG_PRESETS[0].name);

  // Multi-Layer 3D Composition Settings
  const [conversionMode, setConversionMode] = useState(isEditingExisting ? 'single' : 'grouped'); // 'grouped' | 'single'
  const [groupingMode, setGroupingMode] = useState('smart'); // 'smart' | 'color' | 'element'
  const [reliefStyle, setReliefStyle] = useState('layered'); // 'layered' | 'plaque' | 'floating' | 'doubleSided' | 'flat'
  const [layerStepZ, setLayerStepZ] = useState(0.028);
  const [includeStrokes, setIncludeStrokes] = useState(true);
  const [skipBackground, setSkipBackground] = useState(false);
  const [useOriginalColors, setUseOriginalColors] = useState(true);
  const [autoGroupInScene, setAutoGroupInScene] = useState(true);

  // Per-layer user overrides (visibility & custom color keyed by layer index)
  const [layerOverrides, setLayerOverrides] = useState({});

  // Extrusion, Bevel & Inflate Parameters
  const [extrudeDepth, setExtrudeDepth] = useState(0.14);
  const [targetSize, setTargetSize] = useState(1.0);
  const [bevelEnabled, setBevelEnabled] = useState(true);
  const [bevelThickness, setBevelThickness] = useState(0.015);
  const [bevelSize, setBevelSize] = useState(0.012);
  const [bevelSegments, setBevelSegments] = useState(3);
  const [shapeInflateEnabled, setShapeInflateEnabled] = useState(false);
  const [inflateAmount, setInflateAmount] = useState(0.12);
  const [inflateProfile, setInflateProfile] = useState('elliptic');
  const [inflateSmoothPasses, setInflateSmoothPasses] = useState(2);
  const curveSegments = 20;
  const [invertY, setInvertY] = useState(true);

  // Material & Appearance
  const [materialPreset, setMaterialPreset] = useState('standard');
  const [selectedColor, setSelectedColor] = useState(initialColor || '#38bdf8');
  const [roughness, setRoughness] = useState(0.35);
  const [metalness, setMetalness] = useState(0.15);
  const [isWireframe, setIsWireframe] = useState(false);
  const [isFlatShading, setIsFlatShading] = useState(false);

  const [copyFeedback, setCopyFeedback] = useState(false);
  const [autoSpinPreview, setAutoSpinPreview] = useState(true);
  const svgFileInputRef = useRef(null);

  // 3D Canvas Reference
  const previewCanvasRef = useRef(null);
  const orbitStateRef = useRef({
    isOrbiting: false,
    lastX: 0,
    lastY: 0,
    yaw: 0.45,
    pitch: 0.28,
    dist: 2.15,
    autoRotate: true
  });

  // Sync autoRotate toggle into ref
  useEffect(() => {
    orbitStateRef.current.autoRotate = autoSpinPreview;
  }, [autoSpinPreview]);

  // Sync initial code if prop changes
  useEffect(() => {
    if (initialSvgCode && initialSvgCode.trim()) {
      setSvgCode(initialSvgCode);
    }
  }, [initialSvgCode]);

  // Reset per-layer overrides whenever raw SVG or grouping changes
  useEffect(() => {
    setLayerOverrides({});
  }, [svgCode, groupingMode, includeStrokes, skipBackground]);

  // Smart Multi-Layer Decomposition
  const decomposition = useMemo(() => {
    return decomposeSvgTo3DLayers(svgCode, {
      targetSize,
      baseDepth: extrudeDepth,
      layerStepZ,
      reliefStyle,
      groupingMode,
      includeStrokes,
      skipBackground,
      invertY,
      bevelEnabled,
      bevelThickness,
      bevelSize,
      bevelSegments,
      curveSegments,
      fallbackColor: selectedColor
    });
  }, [
    svgCode,
    targetSize,
    extrudeDepth,
    layerStepZ,
    reliefStyle,
    groupingMode,
    includeStrokes,
    skipBackground,
    invertY,
    bevelEnabled,
    bevelThickness,
    bevelSize,
    bevelSegments,
    curveSegments,
    selectedColor
  ]);

  // Effective layers after applying user per-layer overrides (visibility / color / depth)
  const resolvedLayers = useMemo(() => {
    return (decomposition.layers || []).map((layer) => {
      const ovr = layerOverrides[layer.index] || {};
      const effectiveEnabled = ovr.enabled !== undefined ? ovr.enabled : true;
      const effectiveColor = ovr.color || (useOriginalColors ? layer.color : selectedColor);
      const effectiveDepth = ovr.depth !== undefined ? Number(ovr.depth) : layer.depth;
      return {
        ...layer,
        effectiveEnabled,
        effectiveColor,
        effectiveDepth
      };
    });
  }, [decomposition.layers, layerOverrides, useOriginalColors, selectedColor]);

  const activeEnabledLayers = useMemo(
    () => resolvedLayers.filter((l) => l.effectiveEnabled),
    [resolvedLayers]
  );

  const isEffectiveGroupedMode =
    !isEditingExisting && conversionMode === 'grouped' && activeEnabledLayers.length > 1;

  // Handle Material Preset Switch
  const handleSelectMaterialPreset = (presetId) => {
    setMaterialPreset(presetId);
    const p = MATERIAL_PRESETS.find((m) => m.id === presetId);
    if (p) {
      setRoughness(p.roughness);
      setMetalness(p.metalness);
    }
  };

  // Handle Paste from Clipboard
  const handlePasteFromClipboard = async () => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
        const text = await navigator.clipboard.readText();
        if (text && text.trim()) {
          setSvgCode(text.trim());
          setCopyFeedback(true);
          setTimeout(() => setCopyFeedback(false), 2000);
        } else {
          alert('Clipboard is empty or contains non-text content.');
        }
      } else {
        alert('Clipboard access not supported in this browser. Please paste using Ctrl+V or Cmd+V directly in the code box.');
      }
    } catch (err) {
      console.warn('Clipboard read error:', err);
      alert('Could not access clipboard. Please paste directly using Ctrl+V / Cmd+V in the textarea.');
    }
  };

  // Handle .svg File Upload
  const handleSvgFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result.trim() : '';
      if (content) {
        setSvgCode(content);
        const cleanFileName = file.name.replace(/\.svg$/i, '').replace(/[_-]+/g, ' ').trim();
        if (cleanFileName) setShapeName(cleanFileName);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // Live Multi-Layer 3D WebGL Viewport Renderer Effect
  useEffect(() => {
    if (!isOpen) return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;

    let renderer = null;
    let animId = null;
    let previewRoot = null;

    try {
      const width = canvas.clientWidth || 360;
      const height = canvas.clientHeight || 260;

      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance'
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height, false);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      if (THREE.SRGBColorSpace) {
        renderer.outputColorSpace = THREE.SRGBColorSpace;
      }

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(40, width / height, 0.05, 50);

      // Balanced Studio Lighting
      const ambientLight = new THREE.AmbientLight(0xffffff, 0.95);
      scene.add(ambientLight);

      const mainDirLight = new THREE.DirectionalLight(0xffffff, 2.2);
      mainDirLight.position.set(3, 5, 5);
      mainDirLight.castShadow = true;
      scene.add(mainDirLight);

      const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.1);
      rimLight.position.set(-4, -2, -4);
      scene.add(rimLight);

      const fillLight = new THREE.DirectionalLight(0xa855f7, 0.85);
      fillLight.position.set(-2, 3, 4);
      scene.add(fillLight);

      // Subtle Grid Backdrop
      const grid = new THREE.GridHelper(3, 12, 0x334155, 0x1e293b);
      grid.position.y = -0.68;
      scene.add(grid);

      previewRoot = new THREE.Group();

      if (decomposition.isValid && activeEnabledLayers.length > 0) {
        if (conversionMode === 'grouped' && !isEditingExisting) {
          // Render EVERY enabled layer in its true SVG color, exact XY offset, and stepped 3D Z-relief!
          activeEnabledLayers.forEach((layer) => {
            const geom = createPrimitiveThreeGeometry('svg', {
              svg: layer.canonicalSvg,
              depth: layer.effectiveDepth,
              scaleFactor: layer.scaleFactor,
              autoScale: false,
              targetSize: null,
              bevelEnabled: layer.bevelEnabled,
              bevelThickness: layer.bevelThickness,
              bevelSize: layer.bevelSize,
              bevelSegments: layer.bevelSegments,
              curveSegments,
              invertY,
              shapeInflateEnabled,
              inflateAmount,
              inflateProfile,
              inflateSmoothPasses,
              inflateResolution: 14
            }, THREE);

            if (geom) {
              const mat = new THREE.MeshPhysicalMaterial({
                color: new THREE.Color(layer.effectiveColor),
                roughness,
                metalness,
                opacity: layer.opacity,
                transparent: layer.opacity < 0.99,
                wireframe: isWireframe,
                flatShading: isFlatShading,
                side: THREE.DoubleSide
              });
              const mesh = new THREE.Mesh(geom, mat);
              mesh.position.set(layer.relPosX, layer.relPosY, layer.relPosZ);
              mesh.castShadow = true;
              mesh.receiveShadow = true;
              previewRoot.add(mesh);
            }
          });
        } else {
          // Single Merged Shape preview
          const geom = createPrimitiveThreeGeometry('svg', {
            svg: svgCode,
            depth: extrudeDepth,
            targetSize,
            bevelEnabled,
            bevelThickness,
            bevelSize,
            bevelSegments,
            curveSegments,
            invertY,
            autoScale: true,
            shapeInflateEnabled,
            inflateAmount,
            inflateProfile,
            inflateSmoothPasses,
            inflateResolution: 16
          }, THREE);

          if (geom) {
            const singleColor =
              useOriginalColors && activeEnabledLayers[0]?.effectiveColor
                ? activeEnabledLayers[0].effectiveColor
                : selectedColor;
            const mat = new THREE.MeshPhysicalMaterial({
              color: new THREE.Color(singleColor),
              roughness,
              metalness,
              wireframe: isWireframe,
              flatShading: isFlatShading,
              side: THREE.DoubleSide
            });
            const mesh = new THREE.Mesh(geom, mat);
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            previewRoot.add(mesh);
          }
        }
      }

      scene.add(previewRoot);

      const st = orbitStateRef.current;
      const updateCamera = () => {
        if (st.autoRotate && !st.isOrbiting) {
          st.yaw += 0.0055;
        }
        const x = st.dist * Math.sin(st.yaw) * Math.cos(st.pitch);
        const y = st.dist * Math.sin(st.pitch);
        const z = st.dist * Math.cos(st.yaw) * Math.cos(st.pitch);
        camera.position.set(x, y, z);
        camera.lookAt(0, 0, 0);
      };

      const renderLoop = () => {
        updateCamera();
        renderer.render(scene, camera);
        animId = requestAnimationFrame(renderLoop);
      };
      renderLoop();

      // Orbit interaction listeners
      const onPointerDown = (e) => {
        st.isOrbiting = true;
        st.autoRotate = false;
        setAutoSpinPreview(false);
        st.lastX = e.clientX;
        st.lastY = e.clientY;
      };

      const onPointerMove = (e) => {
        if (!st.isOrbiting) return;
        const dx = e.clientX - st.lastX;
        const dy = e.clientY - st.lastY;
        st.lastX = e.clientX;
        st.lastY = e.clientY;
        st.yaw -= dx * 0.01;
        st.pitch = Math.max(-Math.PI * 0.44, Math.min(Math.PI * 0.44, st.pitch + dy * 0.01));
      };

      const onPointerUp = () => {
        st.isOrbiting = false;
      };

      const onWheel = (e) => {
        e.preventDefault();
        st.dist = Math.max(0.6, Math.min(6.0, st.dist + (e.deltaY > 0 ? 0.15 : -0.15)));
      };

      canvas.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      canvas.addEventListener('wheel', onWheel, { passive: false });

      return () => {
        if (animId) cancelAnimationFrame(animId);
        canvas.removeEventListener('pointerdown', onPointerDown);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        canvas.removeEventListener('wheel', onWheel);

        if (previewRoot) {
          previewRoot.traverse((child) => {
            if (child.geometry) child.geometry.dispose();
            if (child.material) {
              if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
              else child.material.dispose();
            }
          });
        }
        renderer.dispose();
      };
    } catch (err) {
      console.warn('[PasteSvgModal] 3D preview render error:', err);
    }
  }, [
    isOpen,
    decomposition.isValid,
    activeEnabledLayers,
    conversionMode,
    isEditingExisting,
    svgCode,
    extrudeDepth,
    targetSize,
    bevelEnabled,
    bevelThickness,
    bevelSize,
    bevelSegments,
    shapeInflateEnabled,
    inflateAmount,
    inflateProfile,
    inflateSmoothPasses,
    curveSegments,
    invertY,
    useOriginalColors,
    selectedColor,
    roughness,
    metalness,
    isWireframe,
    isFlatShading
  ]);

  if (!isOpen) return null;

  // Handle Commit to Scene (Supports both Grouped Multi-Layer 3D SVG & Single Merged Shape!)
  const handleAddShapeToScene = () => {
    if (!decomposition.isValid || activeEnabledLayers.length === 0) return;

    const baseName = shapeName.trim() || 'SVG Composition';

    const buildSingleFallbackPayload = () => {
      const singleLayer = activeEnabledLayers.length === 1 ? activeEnabledLayers[0] : null;
      const singleColor =
        useOriginalColors && singleLayer?.effectiveColor
          ? singleLayer.effectiveColor
          : selectedColor;
      const singleSvg = singleLayer ? singleLayer.canonicalSvg : svgCode.trim();
      return {
        type: 'svg',
        mode: 'single',
        name: baseName,
        params: {
          svg: singleSvg,
          svgCode: singleSvg,
          svgPath: singleSvg,
          depth: Number(singleLayer ? singleLayer.effectiveDepth : extrudeDepth),
          ...(singleLayer
            ? { scaleFactor: singleLayer.scaleFactor, autoScale: false, targetSize: null }
            : { targetSize: Number(targetSize), autoScale: true }),
          bevelEnabled: Boolean(singleLayer ? singleLayer.bevelEnabled : bevelEnabled),
          bevelThickness: Number(singleLayer ? singleLayer.bevelThickness : bevelThickness),
          bevelSize: Number(singleLayer ? singleLayer.bevelSize : bevelSize),
          bevelSegments: Number(bevelSegments),
          roundBevelEnabled: Boolean(bevelEnabled),
          roundBevelRadius: Number(bevelSize),
          roundBevelSegments: Number(bevelSegments),
          shapeInflateEnabled: Boolean(shapeInflateEnabled),
          inflateAmount: Number(inflateAmount),
          inflateProfile,
          inflateSmoothPasses: Number(inflateSmoothPasses),
          inflateResolution: 16,
          curveSegments: Number(curveSegments),
          invertY: Boolean(invertY)
        },
        svg: singleSvg,
        svgCode: singleSvg,
        svgPath: singleSvg,
        color: singleColor,
        opacity: singleLayer ? singleLayer.opacity : 1.0,
        preset: materialPreset,
        roughness: Number(roughness),
        metalness: Number(metalness),
        wireframe: Boolean(isWireframe),
        flatShading: Boolean(isFlatShading)
      };
    };

    let payload;
    if (isEffectiveGroupedMode) {
      const fallbackSingle = buildSingleFallbackPayload();
      payload = {
        ...fallbackSingle,
        mode: 'grouped',
        autoGroup: Boolean(autoGroupInScene),
        groupName: baseName,
        reliefStyle,
        groupingMode,
        layers: activeEnabledLayers.map((l) => ({
          type: 'svg',
          name: `${baseName} — ${l.name}`,
          shortName: l.name,
          params: {
            svg: l.canonicalSvg,
            svgCode: l.canonicalSvg,
            svgPath: l.canonicalSvg,
            depth: Number(l.effectiveDepth),
            scaleFactor: l.scaleFactor,
            autoScale: false,
            targetSize: null,
            bevelEnabled: Boolean(l.bevelEnabled),
            bevelThickness: Number(l.bevelThickness),
            bevelSize: Number(l.bevelSize),
            bevelSegments: Number(l.bevelSegments),
            roundBevelEnabled: Boolean(l.bevelEnabled),
            roundBevelRadius: Number(l.bevelSize),
            roundBevelSegments: Number(l.bevelSegments),
            shapeInflateEnabled: Boolean(shapeInflateEnabled),
            inflateAmount: Number(inflateAmount),
            inflateProfile,
            inflateSmoothPasses: Number(inflateSmoothPasses),
            inflateResolution: 16,
            curveSegments: Number(curveSegments),
            invertY: Boolean(invertY)
          },
          svg: l.canonicalSvg,
          svgCode: l.canonicalSvg,
          svgPath: l.canonicalSvg,
          color: l.effectiveColor,
          opacity: l.opacity,
          preset: materialPreset,
          roughness: Number(roughness),
          metalness: Number(metalness),
          wireframe: Boolean(isWireframe),
          flatShading: Boolean(isFlatShading),
          relPosX: l.relPosX,
          relPosY: l.relPosY,
          relPosZ: l.relPosZ
        }))
      };
    } else {
      payload = buildSingleFallbackPayload();
    }

    if (typeof onAddShape === 'function') {
      onAddShape(payload);
      onClose();
    } else if (appInstance && typeof appInstance.addPrimitiveGeometry === 'function') {
      appInstance.addPrimitiveGeometry('svg', payload);
      onClose();
    } else {
      console.error('Neither onAddShape nor appInstance.addPrimitiveGeometry is available');
    }
  };

  return (
    <div className="fixed inset-0 z-[160] flex items-center justify-center p-2 sm:p-4 bg-black/85 backdrop-blur-md animate-fade-in text-slate-100 font-sans">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-6xl max-h-[94vh] flex flex-col shadow-2xl overflow-hidden">

        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between bg-gradient-to-r from-purple-950/50 via-indigo-950/40 to-slate-900">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-purple-500 via-indigo-600 to-sky-500 flex items-center justify-center shadow-lg shadow-purple-500/20 text-white font-bold">
              <span className="material-symbols-outlined text-2xl">code_blocks</span>
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-bold text-base tracking-wide text-white">
                  Paste SVG to 3D Composition
                </h3>
                <span className="text-[10px] bg-purple-500/20 text-purple-300 border border-purple-500/30 font-mono px-2 py-0.5 rounded-full font-bold">
                  MULTI-LAYER 3D SYNTHESIZER
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Converts complex multi-color, gradient &amp; stroked SVGs into separate grouped 3D relief layers with full color, depth &amp; bevels.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-xl">close</span>
          </button>
        </div>

        {/* Quick Sample Presets & Upload/Paste Bar */}
        <div className="px-5 py-2.5 bg-slate-950 border-b border-slate-800 flex items-center gap-2 overflow-x-auto no-scrollbar">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 shrink-0 flex items-center gap-1">
            <span className="material-symbols-outlined text-xs text-purple-400">auto_awesome</span>
            <span>Presets:</span>
          </span>
          {SAMPLE_SVG_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                setSvgCode(preset.code);
                setShapeName(preset.name);
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
                preset.isComplex
                  ? 'bg-indigo-950/60 hover:bg-indigo-900/70 border-indigo-500/40 text-indigo-200 hover:text-white'
                  : 'bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-300 hover:text-white'
              }`}
              title={preset.isComplex ? `Multi-layer 3D SVG sample: ${preset.name}` : `Single-shape SVG sample: ${preset.name}`}
            >
              <span className={`material-symbols-outlined text-sm ${preset.isComplex ? 'text-amber-400' : 'text-purple-400'}`}>
                {preset.icon}
              </span>
              <span>{preset.name}</span>
            </button>
          ))}
          <div className="ml-auto shrink-0 flex items-center gap-1.5">
            <input
              ref={svgFileInputRef}
              type="file"
              accept=".svg,image/svg+xml"
              onChange={handleSvgFileUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => svgFileInputRef.current?.click()}
              className="px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer border bg-slate-900 hover:bg-slate-800 text-sky-300 border-sky-500/35 hover:text-white"
              title="Upload an .svg file from your computer"
            >
              <span className="material-symbols-outlined text-sm">upload_file</span>
              <span>Upload .SVG</span>
            </button>
            <button
              type="button"
              onClick={handlePasteFromClipboard}
              className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer border ${
                copyFeedback
                  ? 'bg-emerald-600 text-white border-emerald-500'
                  : 'bg-purple-600/30 hover:bg-purple-600/50 text-purple-200 border-purple-500/40 hover:text-white'
              }`}
            >
              <span className="material-symbols-outlined text-sm">
                {copyFeedback ? 'check' : 'content_paste'}
              </span>
              <span>{copyFeedback ? 'Pasted!' : 'Paste'}</span>
            </button>
          </div>
        </div>

        {/* Main Grid: Code Input, 2D Preview & Layer Inspector (Left 6 Cols) | Live 3D Preview & Tuning (Right 6 Cols) */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 studio-scroll">

          {/* Left Column */}
          <div className="lg:col-span-6 flex flex-col space-y-3.5">

            {/* Code Input Box */}
            <div className="flex flex-col space-y-1.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-sm text-purple-400">code</span>
                  <span>SVG Vector Code</span>
                </label>
                <div className="flex items-center gap-1.5">
                  {decomposition.isValid ? (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                      <span className="material-symbols-outlined text-xs">check_circle</span>
                      <span>
                        {activeEnabledLayers.length} {activeEnabledLayers.length === 1 ? 'Layer' : 'Layers'} • {decomposition.totalShapes} {decomposition.totalShapes === 1 ? 'Shape' : 'Shapes'}
                      </span>
                    </span>
                  ) : (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center gap-1">
                      <span className="material-symbols-outlined text-xs">warning</span>
                      <span>Invalid SVG</span>
                    </span>
                  )}
                </div>
              </div>

              <textarea
                value={svgCode}
                onChange={(e) => setSvgCode(e.target.value)}
                placeholder="Paste any SVG markup (<svg>...</svg>), Illustrator/Figma export, <path d='...' />, or raw path data..."
                className="w-full h-36 sm:h-40 p-3 bg-slate-950/90 border border-slate-700/80 rounded-xl font-mono text-[11px] text-slate-200 placeholder-slate-500 focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 resize-none transition-all leading-relaxed"
                spellCheck={false}
              />

              {decomposition.error && (
                <div className="p-2 bg-rose-950/30 border border-rose-500/30 rounded-lg text-rose-300 text-xs flex items-center gap-2">
                  <span className="material-symbols-outlined text-sm shrink-0">error</span>
                  <span className="truncate">{decomposition.error}</span>
                </div>
              )}
            </div>

            {/* 2D SVG Reference Preview */}
            <div className="p-3 bg-slate-950/60 border border-slate-800 rounded-xl flex flex-col space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-semibold text-slate-300 flex items-center gap-1">
                  <span className="material-symbols-outlined text-sm text-sky-400">image</span>
                  <span>2D Original SVG</span>
                </span>
                <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={invertY}
                    onChange={(e) => setInvertY(e.target.checked)}
                    className="rounded border-slate-700 text-purple-600 focus:ring-0 cursor-pointer"
                  />
                  <span>Invert Y (Standard SVG)</span>
                </label>
              </div>

              <div className="w-full h-28 rounded-lg bg-slate-900/90 border border-slate-800/80 flex items-center justify-center p-2.5 overflow-hidden relative">
                <div
                  className="absolute inset-0 opacity-15 pointer-events-none"
                  style={{
                    backgroundImage: 'radial-gradient(circle, #38bdf8 1px, transparent 1px)',
                    backgroundSize: '16px 16px'
                  }}
                />
                {decomposition.isValid ? (
                  <div
                    className="w-full h-full flex items-center justify-center relative z-10 [&_svg]:max-w-full [&_svg]:max-h-full [&_svg]:w-auto [&_svg]:h-auto"
                    style={{ transform: invertY ? 'none' : 'scaleY(-1)' }}
                    dangerouslySetInnerHTML={{ __html: svgCode }}
                  />
                ) : (
                  <div className="text-center text-slate-500 text-xs">
                    <span className="material-symbols-outlined text-2xl mb-1 block opacity-40">broken_image</span>
                    <span>No preview available</span>
                  </div>
                )}
              </div>
            </div>

            {/* Interactive 3D Composition Layers Breakdown */}
            {decomposition.isValid && resolvedLayers.length > 0 && (
              <div className="p-3 bg-slate-950/75 border border-indigo-500/30 rounded-xl space-y-2 flex-1 flex flex-col min-h-0">
                <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-200 flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-sm text-indigo-400">layers</span>
                    <span>3D Composition Layers ({activeEnabledLayers.length}/{resolvedLayers.length})</span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    {Object.keys(layerOverrides).length > 0 && (
                      <button
                        type="button"
                        onClick={() => setLayerOverrides({})}
                        className="text-[10px] text-amber-300 hover:text-white font-mono cursor-pointer"
                        title="Reset all layer visibility & color overrides"
                      >
                        Reset
                      </button>
                    )}
                    <span className="text-[9px] text-slate-400 font-mono">Back → Front</span>
                  </div>
                </div>

                <div className="space-y-1 max-h-44 overflow-y-auto pr-1 studio-scroll">
                  {resolvedLayers.map((layer) => (
                    <div
                      key={layer.id}
                      className={`px-2 py-1.5 rounded-lg border flex items-center justify-between gap-2 text-xs transition-all ${
                        layer.effectiveEnabled
                          ? 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
                          : 'bg-slate-950/50 border-slate-900 opacity-50'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={layer.effectiveEnabled}
                          onChange={(e) =>
                            setLayerOverrides((prev) => ({
                              ...prev,
                              [layer.index]: { ...(prev[layer.index] || {}), enabled: e.target.checked }
                            }))
                          }
                          className="rounded border-slate-700 text-indigo-500 focus:ring-0 cursor-pointer shrink-0"
                          title={layer.effectiveEnabled ? 'Hide this 3D layer' : 'Include this 3D layer'}
                        />
                        <input
                          type="color"
                          value={layer.effectiveColor}
                          onChange={(e) =>
                            setLayerOverrides((prev) => ({
                              ...prev,
                              [layer.index]: { ...(prev[layer.index] || {}), color: e.target.value }
                            }))
                          }
                          className="w-5 h-5 rounded border border-slate-600 bg-transparent cursor-pointer p-0 shrink-0"
                          title={`Change color of ${layer.name}`}
                        />
                        <span className="text-[9px] font-mono text-slate-500 shrink-0">L{layer.index + 1}</span>
                        <span className="text-[11px] font-medium text-slate-200 truncate">{layer.name}</span>
                        {layer.kind === 'stroke' && (
                          <span className="text-[9px] px-1 py-0.2 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 font-mono shrink-0">
                            STROKE
                          </span>
                        )}
                        {layer.isBackground && (
                          <span className="text-[9px] px-1 py-0.2 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 font-mono shrink-0">
                            BG
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 font-mono text-[10px] text-slate-400">
                        <span title="Layer Z-position">Z:{layer.relPosZ >= 0 ? '+' : ''}{layer.relPosZ.toFixed(2)}</span>
                        <span className="text-slate-600">|</span>
                        <span title="Layer thickness">{layer.effectiveDepth.toFixed(2)}m</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 3D Object / Group Name Input */}
            <div>
              <label className="text-xs font-semibold text-slate-300 block mb-1">
                {isEffectiveGroupedMode ? '3D Group / Composition Name' : '3D Object Name'}
              </label>
              <input
                type="text"
                value={shapeName}
                onChange={(e) => setShapeName(e.target.value)}
                placeholder="SVG Composition Name"
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-500"
              />
            </div>

          </div>

          {/* Right Column: Live 3D Preview + Composition & Extrusion Controls */}
          <div className="lg:col-span-6 flex flex-col space-y-3.5">

            {/* 3D WebGL Viewport Container */}
            <div className="flex flex-col space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-sm text-sky-400">view_in_ar</span>
                  <span>Live 3D Composition Preview</span>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAutoSpinPreview((v) => !v)}
                    className={`px-2 py-0.5 rounded text-[10px] font-mono border cursor-pointer transition-colors ${
                      autoSpinPreview
                        ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                        : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-white'
                    }`}
                  >
                    {autoSpinPreview ? 'Turntable ON' : 'Turntable OFF'}
                  </button>
                  <span className="text-[10px] text-slate-400 font-mono hidden sm:inline">
                    Drag to orbit • Wheel to zoom
                  </span>
                </div>
              </div>

              <div className="w-full h-52 sm:h-60 rounded-xl bg-gradient-to-b from-slate-950 to-slate-900 border border-slate-700/80 relative overflow-hidden shadow-inner">
                <canvas
                  ref={previewCanvasRef}
                  className="w-full h-full cursor-grab active:cursor-grabbing block"
                />

                {/* Viewport Overlay Badges */}
                <div className="absolute top-2 left-2 pointer-events-none flex items-center gap-1.5">
                  <span className="text-[10px] bg-slate-950/85 backdrop-blur-md border border-slate-700/60 text-sky-300 px-2 py-0.5 rounded-full font-mono font-bold">
                    {isEffectiveGroupedMode ? `Multi-Layer (${activeEnabledLayers.length} Parts)` : 'Single 3D Mesh'}
                  </span>
                  {isEffectiveGroupedMode && (
                    <span className="text-[10px] bg-amber-950/85 backdrop-blur-md border border-amber-500/40 text-amber-300 px-2 py-0.5 rounded-full font-mono font-bold">
                      {SVG_RELIEF_STYLES.find((r) => r.id === reliefStyle)?.label || 'Layered'}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Smart 3D Composition & Relief Mode Card */}
            {!isEditingExisting && (
              <div className="p-3.5 bg-indigo-950/20 border border-indigo-500/35 rounded-xl space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-indigo-500/20 pb-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-indigo-200 flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-sm text-indigo-400">auto_awesome_mosaic</span>
                    <span>3D Interpretation &amp; Layering</span>
                  </span>

                  {/* Grouped Layers vs Single Mesh Switch */}
                  <div className="flex items-center rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() => setConversionMode('grouped')}
                      className={`px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
                        conversionMode === 'grouped'
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Grouped Parts
                    </button>
                    <button
                      type="button"
                      onClick={() => setConversionMode('single')}
                      className={`px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
                        conversionMode === 'single'
                          ? 'bg-purple-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Single Mesh
                    </button>
                  </div>
                </div>

                {conversionMode === 'grouped' && (
                  <>
                    {/* Layer Grouping Strategy */}
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Element Decomposition
                      </span>
                      <div className="grid grid-cols-3 gap-1.5">
                        {SVG_GROUPING_MODES.map((gm) => (
                          <button
                            key={gm.id}
                            type="button"
                            onClick={() => setGroupingMode(gm.id)}
                            title={gm.description}
                            className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border flex items-center justify-center gap-1 cursor-pointer transition-all ${
                              groupingMode === gm.id
                                ? 'bg-indigo-600/30 border-indigo-400 text-white'
                                : 'bg-slate-950/70 border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
                            }`}
                          >
                            <span className="material-symbols-outlined text-xs text-indigo-300">{gm.icon}</span>
                            <span className="truncate">{gm.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* 3D Relief Style */}
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        3D Depth &amp; Relief Style
                      </span>
                      <div className="grid grid-cols-5 gap-1">
                        {SVG_RELIEF_STYLES.map((rs) => (
                          <button
                            key={rs.id}
                            type="button"
                            onClick={() => setReliefStyle(rs.id)}
                            title={rs.description}
                            className={`py-1.5 px-1 rounded-lg text-[10px] font-semibold border flex flex-col items-center gap-0.5 cursor-pointer transition-all ${
                              reliefStyle === rs.id
                                ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                                : 'bg-slate-950/70 border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
                            }`}
                          >
                            <span className="material-symbols-outlined text-xs">{rs.icon}</span>
                            <span className="truncate max-w-full">{rs.label.split(' ')[0]}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Layer Z Step Slider */}
                    {reliefStyle !== 'flat' && (
                      <div className="text-xs">
                        <div className="flex justify-between text-slate-300 mb-1">
                          <span>Layer Relief Step (Z Spacing):</span>
                          <span className="font-mono text-amber-300 font-bold">{(layerStepZ * 100).toFixed(1)}cm</span>
                        </div>
                        <input
                          type="range"
                          min="0.005"
                          max="0.14"
                          step="0.003"
                          value={layerStepZ}
                          onChange={(e) => setLayerStepZ(parseFloat(e.target.value))}
                          className="w-full accent-amber-500 cursor-pointer"
                        />
                      </div>
                    )}

                    {/* Smart SVG Interpretation Toggles */}
                    <div className="grid grid-cols-2 gap-2 pt-1 border-t border-indigo-500/20 text-[11px] text-slate-300">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={useOriginalColors}
                          onChange={(e) => setUseOriginalColors(e.target.checked)}
                          className="rounded border-slate-700 text-indigo-500 focus:ring-0 cursor-pointer"
                        />
                        <span>Preserve SVG Colors</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={includeStrokes}
                          onChange={(e) => setIncludeStrokes(e.target.checked)}
                          className="rounded border-slate-700 text-sky-500 focus:ring-0 cursor-pointer"
                        />
                        <span>Extrude Strokes / Outlines</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={autoGroupInScene}
                          onChange={(e) => setAutoGroupInScene(e.target.checked)}
                          className="rounded border-slate-700 text-amber-500 focus:ring-0 cursor-pointer"
                        />
                        <span>Wrap in Scene Group</span>
                      </label>
                      <label className={`flex items-center gap-1.5 cursor-pointer ${decomposition.hasBackgroundRect ? 'text-amber-300 font-semibold' : ''}`}>
                        <input
                          type="checkbox"
                          checked={skipBackground}
                          onChange={(e) => setSkipBackground(e.target.checked)}
                          className="rounded border-slate-700 text-amber-500 focus:ring-0 cursor-pointer"
                        />
                        <span>Skip Canvas Background</span>
                      </label>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Geometry Extrusion, Bevel & Inflate Controls */}
            <div className="p-3.5 bg-slate-950/70 border border-slate-800 rounded-xl space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5 border-b border-slate-800 pb-2">
                <span className="material-symbols-outlined text-sm text-purple-400">tune</span>
                <span>Extrusion, Bevel &amp; Volume</span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="flex justify-between text-slate-300 mb-1">
                    <span>Base Depth:</span>
                    <span className="font-mono text-purple-300 font-bold">{extrudeDepth.toFixed(2)}m</span>
                  </div>
                  <input
                    type="range"
                    min="0.02"
                    max="1.0"
                    step="0.02"
                    value={extrudeDepth}
                    onChange={(e) => setExtrudeDepth(parseFloat(e.target.value))}
                    className="w-full accent-purple-500 cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-slate-300 mb-1">
                    <span>Overall Size:</span>
                    <span className="font-mono text-purple-300 font-bold">{targetSize.toFixed(1)}m</span>
                  </div>
                  <input
                    type="range"
                    min="0.2"
                    max="4.0"
                    step="0.1"
                    value={targetSize}
                    onChange={(e) => setTargetSize(parseFloat(e.target.value))}
                    className="w-full accent-purple-500 cursor-pointer"
                  />
                </div>
              </div>

              {/* Bevel Settings */}
              <div className="pt-1 border-t border-slate-800/80">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="flex items-center gap-1.5 text-xs text-slate-200 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bevelEnabled}
                      onChange={(e) => setBevelEnabled(e.target.checked)}
                      className="rounded border-slate-700 text-purple-600 focus:ring-0 cursor-pointer"
                    />
                    <span>Round Beveled Edges</span>
                  </label>
                  {bevelEnabled && (
                    <span className="text-[10px] text-slate-400 font-mono">
                      {(bevelSize * 100).toFixed(1)}cm • {bevelSegments} segs
                    </span>
                  )}
                </div>

                {bevelEnabled && (
                  <div className="grid grid-cols-3 gap-2 text-[11px]">
                    <div>
                      <div className="flex justify-between text-slate-400 mb-0.5">
                        <span>Thickness</span>
                        <span className="font-mono text-slate-300">{bevelThickness.toFixed(3)}</span>
                      </div>
                      <input
                        type="range"
                        min="0.003"
                        max="0.08"
                        step="0.003"
                        value={bevelThickness}
                        onChange={(e) => setBevelThickness(parseFloat(e.target.value))}
                        className="w-full accent-purple-500 cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-slate-400 mb-0.5">
                        <span>Radius</span>
                        <span className="font-mono text-slate-300">{bevelSize.toFixed(3)}</span>
                      </div>
                      <input
                        type="range"
                        min="0.002"
                        max="0.08"
                        step="0.002"
                        value={bevelSize}
                        onChange={(e) => setBevelSize(parseFloat(e.target.value))}
                        className="w-full accent-purple-500 cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-slate-400 mb-0.5">
                        <span>Smooth</span>
                        <span className="font-mono text-slate-300">{bevelSegments}</span>
                      </div>
                      <input
                        type="range"
                        min="1"
                        max="8"
                        step="1"
                        value={bevelSegments}
                        onChange={(e) => setBevelSegments(parseInt(e.target.value, 10))}
                        className="w-full accent-purple-500 cursor-pointer"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Inflate Controls */}
              <div className="pt-2 border-t border-slate-800/80 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-1.5 text-xs text-slate-200 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={shapeInflateEnabled}
                      onChange={(e) => setShapeInflateEnabled(e.target.checked)}
                      className="rounded border-slate-700 text-teal-500 focus:ring-0 cursor-pointer"
                    />
                    <span>Inflate 3D Volume (Pillow / Puff)</span>
                  </label>
                  {shapeInflateEnabled && (
                    <span className="text-[10px] text-teal-400 font-mono">
                      {inflateAmount >= 0 ? '+' : ''}{inflateAmount.toFixed(2)}m
                    </span>
                  )}
                </div>

                {shapeInflateEnabled && (
                  <div className="space-y-2 text-xs">
                    <div className="grid grid-cols-5 gap-1">
                      {(Array.isArray(INFLATION_PROFILES) ? INFLATION_PROFILES : []).map((prof) => (
                        <button
                          key={prof.id}
                          type="button"
                          onClick={() => setInflateProfile(prof.id)}
                          className={`p-1 rounded border text-[9px] font-semibold truncate cursor-pointer ${
                            inflateProfile === prof.id
                              ? 'bg-teal-500/20 border-teal-400 text-teal-300'
                              : 'bg-slate-900 border-slate-800 text-slate-400'
                          }`}
                          title={prof.description}
                        >
                          {prof.name.split(' ')[0]}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <div className="flex justify-between text-slate-400 mb-1">
                          <span>Inflate Amount:</span>
                          <span className="font-mono text-teal-300">{inflateAmount.toFixed(2)}m</span>
                        </div>
                        <input
                          type="range"
                          min="-0.15"
                          max="0.45"
                          step="0.02"
                          value={inflateAmount}
                          onChange={(e) => setInflateAmount(parseFloat(e.target.value))}
                          className="w-full accent-teal-500 cursor-pointer"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-slate-400 mb-1">
                          <span>Smooth Passes:</span>
                          <span className="font-mono text-teal-300">{inflateSmoothPasses}</span>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max="6"
                          step="1"
                          value={inflateSmoothPasses}
                          onChange={(e) => setInflateSmoothPasses(parseInt(e.target.value, 10))}
                          className="w-full accent-teal-500 cursor-pointer"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Material & Surface Presets */}
            <div className="p-3.5 bg-slate-950/70 border border-slate-800 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-sm text-sky-400">palette</span>
                  <span>Material Finish &amp; Color</span>
                </span>
                <span className="text-[10px] text-slate-400 font-mono">
                  {useOriginalColors ? 'Using SVG Palette' : 'Unified Tint'}
                </span>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                {MATERIAL_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectMaterialPreset(preset.id)}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer text-center truncate ${
                      materialPreset === preset.id
                        ? 'bg-purple-600/30 border-purple-500 text-white shadow-xs'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white hover:bg-slate-800'
                    }`}
                  >
                    {preset.name.split(' ')[0]}
                  </button>
                ))}
              </div>

              {!useOriginalColors && (
                <div className="flex items-center gap-2 flex-wrap pt-1">
                  <input
                    type="color"
                    value={selectedColor}
                    onChange={(e) => setSelectedColor(e.target.value)}
                    className="w-7 h-7 rounded-lg border border-slate-700 bg-transparent cursor-pointer p-0.5"
                    title="Custom unified color"
                  />
                  {COLOR_SWATCHES.map((swatch) => (
                    <button
                      key={swatch.hex}
                      type="button"
                      onClick={() => setSelectedColor(swatch.hex)}
                      style={{ backgroundColor: swatch.hex }}
                      className={`w-6 h-6 rounded-full border transition-transform cursor-pointer ${
                        selectedColor.toLowerCase() === swatch.hex.toLowerCase()
                          ? 'ring-2 ring-purple-400 scale-110 border-white'
                          : 'border-slate-700 hover:scale-105'
                      }`}
                      title={swatch.name}
                    />
                  ))}
                </div>
              )}

              <div className="flex items-center gap-4 text-xs text-slate-300 pt-0.5">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isWireframe}
                    onChange={(e) => setIsWireframe(e.target.checked)}
                    className="rounded border-slate-700 text-purple-600 focus:ring-0 cursor-pointer"
                  />
                  <span>Wireframe</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isFlatShading}
                    onChange={(e) => setIsFlatShading(e.target.checked)}
                    className="rounded border-slate-700 text-purple-600 focus:ring-0 cursor-pointer"
                  />
                  <span>Flat Shading</span>
                </label>
              </div>
            </div>

          </div>

        </div>

        {/* Footer Actions */}
        <div className="p-4 sm:p-5 border-t border-slate-800 flex items-center justify-between bg-slate-950 gap-3">
          <div className="text-xs text-slate-400 hidden sm:block">
            {decomposition.isValid && activeEnabledLayers.length > 0 ? (
              <span className="text-emerald-400 flex items-center gap-1.5 font-semibold">
                <span className="material-symbols-outlined text-sm">check_circle</span>
                <span>
                  {isEffectiveGroupedMode
                    ? `Ready: ${activeEnabledLayers.length} separate colored 3D layers${autoGroupInScene ? ' wrapped in a Scene Group' : ''}`
                    : 'Ready to extrude into 3D scene'}
                </span>
              </span>
            ) : (
              <span className="text-amber-400 flex items-center gap-1">
                <span className="material-symbols-outlined text-sm">info</span>
                <span>Paste valid SVG code with at least 1 enabled layer</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 sm:flex-none py-2.5 px-4 rounded-xl border border-slate-800 hover:bg-slate-800 text-slate-300 text-xs font-bold transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!decomposition.isValid || activeEnabledLayers.length === 0}
              onClick={handleAddShapeToScene}
              className={`flex-1 sm:flex-none py-2.5 px-6 rounded-xl text-white text-xs font-bold shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-98 ${
                decomposition.isValid && activeEnabledLayers.length > 0
                  ? 'bg-gradient-to-r from-purple-600 via-indigo-600 to-sky-600 hover:opacity-95 shadow-purple-500/25'
                  : 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700'
              }`}
            >
              <span className="material-symbols-outlined text-base">
                {isEffectiveGroupedMode ? 'workspaces' : 'add_circle'}
              </span>
              <span>
                {isEffectiveGroupedMode
                  ? `Add 3D SVG Group (${activeEnabledLayers.length} Parts)`
                  : 'Add 3D SVG Shape to Scene'}
              </span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}
