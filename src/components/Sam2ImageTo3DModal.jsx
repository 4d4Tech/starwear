/* eslint-disable react/prop-types */
import React, { useState, useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { convert2DImageTo3DWithSam2, createCustomModelPayload } from '../services/imageTo3DService';
import { segmentWithMetaSam2, SAM2_MODELS, resolveSam2Model, DEFAULT_SAM2_MODEL } from '../services/sam2Service';

const DEMO_2D_SAMPLES = [
  {
    id: 'sneaker',
    name: 'Cyber Sneaker',
    url: 'https://images.unsplash.com/photo-1552346154-21d32810aba3?auto=format&fit=crop&w=600&q=80',
    desc: 'High-top sneaker with complex contours'
  },
  {
    id: 'watch',
    name: 'Luxury Chrono Watch',
    url: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=600&q=80',
    desc: 'Round dial with metallic bezel and strap'
  },
  {
    id: 'backpack',
    name: 'Tactical Backpack',
    url: 'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=600&q=80',
    desc: 'Heavy fabric with zippers and straps'
  },
  {
    id: 'controller',
    name: 'Retro Game Controller',
    url: 'https://images.unsplash.com/photo-1592840496694-26d035b52b48?auto=format&fit=crop&w=600&q=80',
    desc: 'Ergonomic curves and buttons'
  }
];

export default function Sam2ImageTo3DModal({
  isOpen = false,
  onClose,
  onAddToScene
}) {
  const [selectedImageFile, setSelectedImageFile] = useState(null);
  const [selectedImageUrl, setSelectedImageUrl] = useState('');
  const [modelName, setModelName] = useState('New_3D_Asset');
  const [selectedModel, setSelectedModel] = useState(DEFAULT_SAM2_MODEL);
  
  // SAM 2.1 Segmentation State
  const [promptPoints, setPromptPoints] = useState([]); // [{ x, y, label: 1|0 }]
  const [activePointType, setActivePointType] = useState(1); // 1 = foreground (+), 0 = background (-)
  const [tolerance, setTolerance] = useState(38);
  const [segResult, setSegResult] = useState(null);
  const [isSegmenting, setIsSegmenting] = useState(false);
  const [maskViewMode, setMaskViewMode] = useState('overlay'); // 'overlay' | 'cutout' | 'mask'

  // 3D Generation State
  const [depthInflation, setDepthInflation] = useState(1.1);
  const [featureRelief, setFeatureRelief] = useState(0.6);
  const [polyQuality, setPolyQuality] = useState('standard');
  const [symmetry, setSymmetry] = useState(true);
  const [isGenerating3D, setIsGenerating3D] = useState(false);
  const [progressMsg, setProgressMsg] = useState('');
  const [generatedResult, setGeneratedResult] = useState(null);
  const [activeTab, setActiveTab] = useState('segment'); // 'segment' | 'preview3d'
  const [errorMessage, setErrorMessage] = useState('');

  // 3D Preview Canvas Refs
  const previewCanvasRef = useRef(null);
  const previewSceneRef = useRef(null);
  const previewRendererRef = useRef(null);
  const previewControlsRef = useRef(null);
  const previewAnimFrameRef = useRef(null);
  const currentMeshRef = useRef(null);

  // Initialize with first demo sample if empty
  useEffect(() => {
    if (isOpen && !selectedImageUrl && !selectedImageFile) {
      const demo = DEMO_2D_SAMPLES[0];
      setSelectedImageUrl(demo.url);
      setModelName(demo.name.replace(/\s+/g, '_'));
    }
  }, [isOpen, selectedImageUrl, selectedImageFile]);

  // Run SAM 2.1 Segmentation whenever source image or prompt points change
  useEffect(() => {
    if (!isOpen || (!selectedImageUrl && !selectedImageFile)) return;

    let isMounted = true;
    const runSegmentation = async () => {
      setIsSegmenting(true);
      setErrorMessage('');
      try {
        const source = selectedImageFile || selectedImageUrl;
        const res = await segmentWithMetaSam2(source, {
          points: promptPoints,
          tolerance,
          model: selectedModel
        });
        if (isMounted) {
          setSegResult(res);
        }
      } catch (err) {
        if (isMounted) {
          console.error('[SAM2] Segmentation error:', err);
          setErrorMessage('SAM 2.1 Segmentation: ' + (err.message || err));
        }
      } finally {
        if (isMounted) setIsSegmenting(false);
      }
    };

    const timer = setTimeout(runSegmentation, 100);
    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [isOpen, selectedImageUrl, selectedImageFile, promptPoints, tolerance, selectedModel]);

  // Three.js Interactive 3D Preview Viewport
  useEffect(() => {
    if (activeTab !== 'preview3d' || !previewCanvasRef.current || !generatedResult?.mesh) return;

    const canvas = previewCanvasRef.current;
    const width = canvas.clientWidth || 400;
    const height = canvas.clientHeight || 360;

    const scene = new THREE.Scene();
    previewSceneRef.current = scene;
    scene.background = new THREE.Color(0x0b0f19);

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(0, 1.2, 3.8);

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    previewRendererRef.current = renderer;

    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 2.0;
    previewControlsRef.current = controls;

    // Lighting
    const amb = new THREE.AmbientLight(0xffffff, 1.8);
    scene.add(amb);

    const dir1 = new THREE.DirectionalLight(0xffffff, 2.2);
    dir1.position.set(4, 8, 5);
    dir1.castShadow = true;
    scene.add(dir1);

    const dirBack = new THREE.DirectionalLight(0x38bdf8, 1.4);
    dirBack.position.set(-4, -2, -5);
    scene.add(dirBack);

    // Floor Grid
    const grid = new THREE.GridHelper(6, 12, 0x0284c7, 0x1e293b);
    grid.position.y = -0.01;
    scene.add(grid);

    // Add generated mesh
    const previewMesh = generatedResult.mesh.clone(true);
    currentMeshRef.current = previewMesh;
    scene.add(previewMesh);

    // Center camera on mesh
    const bbox = new THREE.Box3().setFromObject(previewMesh);
    const size = new THREE.Vector3();
    bbox.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z);
    camera.position.set(0, size.y * 0.5, maxDim * 2.2);
    controls.target.set(0, size.y * 0.5, 0);
    controls.update();

    let animId;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();
    previewAnimFrameRef.current = animId;

    return () => {
      cancelAnimationFrame(animId);
      controls.dispose();
      renderer.dispose();
      scene.clear();
    };
  }, [activeTab, generatedResult]);

  if (!isOpen) return null;

  const currentModelDef = resolveSam2Model(selectedModel);

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedImageFile(file);
    setSelectedImageUrl(URL.createObjectURL(file));
    setPromptPoints([]);
    setGeneratedResult(null);
    const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9._-]/g, '_');
    setModelName(cleanName);
  };

  const handleSelectSample = (sample) => {
    setSelectedImageFile(null);
    setSelectedImageUrl(sample.url);
    setPromptPoints([]);
    setGeneratedResult(null);
    setModelName(sample.name.replace(/\s+/g, '_'));
  };

  // Click on image to add SAM 2.1 prompt points
  const handleImageClick = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));

    setPromptPoints((prev) => [...prev, { x, y, label: activePointType }]);
  };

  const handleClearPoints = () => {
    setPromptPoints([]);
  };

  // Generate 3D Volumetric Model from SAM 2.1 Cutout
  const handleGenerate3D = async () => {
    setIsGenerating3D(true);
    setErrorMessage('');
    const modelDef = resolveSam2Model(selectedModel);
    setProgressMsg(`Conditioning SAM 2.1 (${modelDef.shortName}) foreground & Poisson solver...`);

    try {
      const source = selectedImageFile || selectedImageUrl;
      const result = await convert2DImageTo3DWithSam2(source, {
        points: promptPoints,
        tolerance,
        model: selectedModel,
        depthInflation,
        featureRelief,
        polyQuality,
        symmetry,
        modelName,
        onProgress: ({ message }) => setProgressMsg(message)
      });

      setGeneratedResult(result);
      setActiveTab('preview3d');
    } catch (err) {
      console.error('[SAM2] 3D Generation failed:', err);
      setErrorMessage(err.message || 'Failed to generate 3D model.');
    } finally {
      setIsGenerating3D(false);
      setProgressMsg('');
    }
  };

  // Insert into active 3D Scene
  const handleCommitToScene = () => {
    if (!generatedResult) return;

    const payload = createCustomModelPayload({
      glbFile: generatedResult.glbFile,
      glbUrl: generatedResult.glbUrl,
      name: modelName,
      scale: 0.6,
      position: { x: 0, y: 0.1, z: 0 },
      conversionModel: selectedModel
    });

    if (typeof onAddToScene === 'function') {
      onAddToScene(payload);
    }
    onClose();
  };

  const handleDownloadGlb = () => {
    if (!generatedResult?.glbUrl) return;
    const a = document.createElement('a');
    a.href = generatedResult.glbUrl;
    a.download = `${modelName || 'Converted_3D_Model'}.glb`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="fixed inset-0 z-[150] flex items-center justify-center p-3 sm:p-5 bg-black/85 backdrop-blur-md animate-fade-in text-slate-100 font-sans">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-5xl max-h-[94vh] flex flex-col shadow-2xl overflow-hidden">
        
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-gradient-to-r from-rose-950/40 via-purple-950/30 to-slate-900">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-rose-500 via-purple-600 to-indigo-500 flex items-center justify-center shadow-lg shadow-rose-500/20 text-white font-bold">
              <span className="material-symbols-outlined text-2xl">auto_awesome</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base tracking-wide text-white">
                  Convert 2D Image to 3D Scene Asset
                </h3>
                <span className="text-[10px] bg-rose-500/20 text-rose-300 border border-rose-500/30 font-mono px-2 py-0.5 rounded-full font-bold flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-pulse" />
                  {currentModelDef.name} ({currentModelDef.shortName})
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Segment any subject from a photo and reconstruct a watertight 360° PBR 3D model
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <span className="material-symbols-outlined text-lg">close</span>
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center justify-between px-6 py-2 border-b border-slate-800 bg-slate-950/60 text-xs">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('segment')}
              className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 transition-colors ${
                activeTab === 'segment' ? 'bg-rose-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span className="material-symbols-outlined text-sm">filter_center_focus</span>
              <span>1. Image & SAM 2.1 Mask</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (generatedResult) setActiveTab('preview3d');
              }}
              disabled={!generatedResult}
              className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-30 disabled:pointer-events-none ${
                activeTab === 'preview3d' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span className="material-symbols-outlined text-sm">view_in_ar</span>
              <span>2. Interactive 3D Model Preview</span>
            </button>
          </div>

          {generatedResult && (
            <span className="text-[10px] font-mono text-emerald-400 flex items-center gap-1">
              <span className="material-symbols-outlined text-xs">check_circle</span>
              3D Mesh Ready ({generatedResult.stats.triangles} Tris)
            </span>
          )}
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          
          {/* TAB 1: Image Selection & SAM 2.1 Segmentation */}
          {activeTab === 'segment' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              
              {/* Left Column: Image Viewport & Prompt Points */}
              <div className="lg:col-span-7 flex flex-col space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-sm text-rose-400">crop_free</span>
                    Segmentation Viewport
                  </span>

                  {/* Mask Display Mode */}
                  <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setMaskViewMode('overlay')}
                      className={`px-2 py-0.5 rounded ${maskViewMode === 'overlay' ? 'bg-rose-600 text-white font-bold' : 'text-slate-400 hover:text-white'}`}
                    >
                      SAM Overlay
                    </button>
                    <button
                      type="button"
                      onClick={() => setMaskViewMode('cutout')}
                      className={`px-2 py-0.5 rounded ${maskViewMode === 'cutout' ? 'bg-rose-600 text-white font-bold' : 'text-slate-400 hover:text-white'}`}
                    >
                      Cutout
                    </button>
                    <button
                      type="button"
                      onClick={() => setMaskViewMode('mask')}
                      className={`px-2 py-0.5 rounded ${maskViewMode === 'mask' ? 'bg-rose-600 text-white font-bold' : 'text-slate-400 hover:text-white'}`}
                    >
                      Binary Mask
                    </button>
                  </div>
                </div>

                {/* Interactive Canvas / Image */}
                <div className="relative rounded-xl overflow-hidden border border-slate-800 bg-slate-950/80 min-h-[320px] max-h-[380px] flex items-center justify-center p-2 group select-none">
                  {selectedImageUrl ? (
                    <div
                      className="relative max-h-[360px] cursor-crosshair inline-block overflow-hidden rounded-lg shadow-xl"
                      onClick={handleImageClick}
                    >
                      {/* Base Image */}
                      {maskViewMode === 'overlay' && (
                        <img
                          src={selectedImageUrl}
                          alt="Source"
                          className="max-h-[360px] object-contain block"
                        />
                      )}

                      {/* Translucent SAM 2.1 Mask Overlay */}
                      {maskViewMode === 'overlay' && segResult?.maskCanvas && (
                        <div
                          className="absolute inset-0 pointer-events-none opacity-50 mix-blend-screen bg-rose-500"
                          style={{
                            maskImage: `url(${segResult.maskCanvas.toDataURL()})`,
                            WebkitMaskImage: `url(${segResult.maskCanvas.toDataURL()})`,
                            maskSize: '100% 100%',
                            WebkitMaskSize: '100% 100%'
                          }}
                        />
                      )}

                      {/* Cutout View */}
                      {maskViewMode === 'cutout' && segResult?.cutoutCanvas && (
                        <img
                          src={segResult.cutoutCanvas.toDataURL()}
                          alt="SAM Cutout"
                          className="max-h-[360px] object-contain block bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:12px_12px]"
                        />
                      )}

                      {/* Binary Mask View */}
                      {maskViewMode === 'mask' && segResult?.maskCanvas && (
                        <img
                          src={segResult.maskCanvas.toDataURL()}
                          alt="Binary Mask"
                          className="max-h-[360px] object-contain block invert"
                        />
                      )}

                      {/* Prompt Points Markers */}
                      {promptPoints.map((pt, i) => (
                        <div
                          key={i}
                          className={`absolute w-3.5 h-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 shadow-lg flex items-center justify-center text-[8px] font-bold text-white pointer-events-none animate-pulse ${
                            pt.label === 1 ? 'bg-emerald-500 border-white' : 'bg-rose-500 border-white'
                          }`}
                          style={{ left: `${pt.x * 100}%`, top: `${pt.y * 100}%` }}
                        >
                          {pt.label === 1 ? '+' : '–'}
                        </div>
                      ))}

                      {isSegmenting && (
                        <div className="absolute inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center text-rose-300 text-xs gap-2">
                          <span className="material-symbols-outlined text-sm animate-spin">progress_activity</span>
                          <span>SAM 2.1 Segmenting Subject...</span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="text-slate-500 text-sm">Upload or select an image below to begin</div>
                  )}
                </div>

                {/* Point Prompt Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-950/60 border border-slate-800 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="text-slate-400 font-medium">Click to Add:</span>
                    <button
                      type="button"
                      onClick={() => setActivePointType(1)}
                      className={`px-2.5 py-1 rounded-md font-bold flex items-center gap-1 transition-colors ${
                        activePointType === 1 ? 'bg-emerald-600 text-white shadow-sm' : 'bg-slate-800 text-slate-300 hover:text-white'
                      }`}
                    >
                      <span className="w-2 h-2 rounded-full bg-white" />
                      <span>Foreground (+)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActivePointType(0)}
                      className={`px-2.5 py-1 rounded-md font-bold flex items-center gap-1 transition-colors ${
                        activePointType === 0 ? 'bg-rose-600 text-white shadow-sm' : 'bg-slate-800 text-slate-300 hover:text-white'
                      }`}
                    >
                      <span className="w-2 h-2 rounded-full bg-white" />
                      <span>Background (–)</span>
                    </button>
                  </div>

                  {promptPoints.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearPoints}
                      className="text-slate-400 hover:text-rose-300 underline text-[11px]"
                    >
                      Clear Points ({promptPoints.length})
                    </button>
                  )}
                </div>

                {/* Curated Demo Samples */}
                <div className="space-y-1.5 pt-1">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Quick Test Samples:</span>
                  <div className="grid grid-cols-4 gap-2">
                    {DEMO_2D_SAMPLES.map((sample) => (
                      <button
                        key={sample.id}
                        type="button"
                        onClick={() => handleSelectSample(sample)}
                        className={`p-1.5 rounded-lg border text-left flex items-center gap-2 transition-all cursor-pointer ${
                          selectedImageUrl === sample.url ? 'bg-rose-950/40 border-rose-500 text-rose-200' : 'bg-slate-800/40 border-slate-700/60 hover:bg-slate-800'
                        }`}
                      >
                        <img src={sample.url} alt={sample.name} className="w-7 h-7 rounded object-cover" />
                        <span className="text-[11px] font-medium truncate">{sample.name}</span>
                      </button>
                    ))}
                  </div>
                </div>

              </div>

              {/* Right Column: 3D Reconstruction Parameters */}
              <div className="lg:col-span-5 flex flex-col justify-between space-y-4 p-4 rounded-xl bg-slate-950/70 border border-slate-800">
                <div className="space-y-4">
                  
                  {/* SAM 2.1 Model Backbone Selector */}
                  <div className="space-y-1.5 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-bold text-slate-200 flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-sm text-rose-400">psychology</span>
                        <span>SAM 2.1 Vision Backbone</span>
                      </label>
                      <span className="text-[10px] text-rose-300 font-mono font-medium">
                        {currentModelDef.shortName}
                      </span>
                    </div>
                    
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      {SAM2_MODELS.filter((m) => m.id !== 'sam2.1_hiera_large').map((m) => {
                        const isSelected = selectedModel === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setSelectedModel(m.id)}
                            className={`p-2 rounded-lg border text-left flex flex-col justify-between transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-rose-950/70 border-rose-500 text-white shadow-md shadow-rose-950/50 ring-1 ring-rose-500/60'
                                : 'bg-slate-950/80 border-slate-800 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                            }`}
                          >
                            <div className="flex items-center justify-between w-full mb-1">
                              <span className="text-[11px] font-bold tracking-tight text-white">{m.name.replace('Meta SAM 2.1 ', '')}</span>
                              {m.recommended && (
                                <span className="text-[9px] bg-rose-500/30 text-rose-300 px-1 py-0.2 rounded font-mono font-bold">
                                  BEST
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] text-slate-400 font-sans leading-tight">
                              {m.badge}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[10px] text-slate-500 pt-0.5">
                      {currentModelDef.desc}
                    </p>
                  </div>

                  {/* File Upload Trigger */}
                  <div>
                    <label className="flex items-center justify-center gap-2 w-full py-2.5 px-3 bg-gradient-to-r from-rose-600 to-purple-600 hover:opacity-90 text-white rounded-xl text-xs font-bold cursor-pointer shadow-md transition-all">
                      <span className="material-symbols-outlined text-base">upload_file</span>
                      <span>Upload Custom 2D Image</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/jpg"
                        onChange={handleFileUpload}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {/* Asset Name */}
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-300">3D Asset Name</label>
                    <input
                      type="text"
                      value={modelName}
                      onChange={(e) => setModelName(e.target.value)}
                      placeholder="My_Converted_Asset"
                      className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs font-mono text-white focus:outline-rose-500"
                    />
                  </div>

                  {/* Depth Inflation */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-300">3D Volumetric Depth</span>
                      <span className="font-mono text-rose-400">{depthInflation.toFixed(2)}x</span>
                    </div>
                    <input
                      type="range"
                      min="0.3"
                      max="2.5"
                      step="0.05"
                      value={depthInflation}
                      onChange={(e) => setDepthInflation(parseFloat(e.target.value))}
                      className="w-full accent-rose-500 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                    />
                    <p className="text-[10px] text-slate-500">Controls Poisson organic membrane thickness along Z-axis.</p>
                  </div>

                  {/* Feature Crease Relief */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-300">Internal Feature Relief</span>
                      <span className="font-mono text-rose-400">{(featureRelief * 100).toFixed(0)}%</span>
                    </div>
                    <input
                      type="range"
                      min="0.0"
                      max="1.0"
                      step="0.05"
                      value={featureRelief}
                      onChange={(e) => setFeatureRelief(parseFloat(e.target.value))}
                      className="w-full accent-rose-500 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                    />
                    <p className="text-[10px] text-slate-500">Extracts seams, folds, and surface contours into geometry depth.</p>
                  </div>

                  {/* Mesh Topology Quality */}
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-300">Mesh Density</label>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      {['low', 'standard', 'high'].map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => setPolyQuality(q)}
                          className={`py-1.5 px-2 rounded-lg border capitalize font-semibold transition-all ${
                            polyQuality === q ? 'bg-rose-950/80 border-rose-500 text-rose-200' : 'bg-slate-900 border-slate-700 text-slate-400 hover:bg-slate-800'
                          }`}
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Watertight Double-Sided Hull */}
                  <div className="pt-2 border-t border-slate-800">
                    <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={symmetry}
                        onChange={(e) => setSymmetry(e.target.checked)}
                        className="rounded bg-slate-800 border-slate-700 text-rose-500 focus:ring-rose-500/20"
                      />
                      <div>
                        <div className="font-semibold text-white">Closed 360° Watertight Hull</div>
                        <div className="text-[10px] text-slate-500">Constructs an anatomical back shell for full 3D rotation</div>
                      </div>
                    </label>
                  </div>

                </div>

                {/* Generate 3D Trigger */}
                <div className="pt-3 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={handleGenerate3D}
                    disabled={isGenerating3D || isSegmenting || !segResult}
                    className="w-full py-3 px-4 bg-gradient-to-r from-rose-600 via-purple-600 to-indigo-600 hover:opacity-95 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2 shadow-lg shadow-rose-600/25 transition-all cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
                  >
                    {isGenerating3D ? (
                      <>
                        <span className="material-symbols-outlined text-sm animate-spin">progress_activity</span>
                        <span>{progressMsg || 'Constructing 3D Model...'}</span>
                      </>
                    ) : (
                      <>
                        <span className="material-symbols-outlined text-base">deployed_code</span>
                        <span>Convert to 3D Model</span>
                      </>
                    )}
                  </button>
                </div>

              </div>

            </div>
          )}

          {/* TAB 2: Interactive 3D Model Preview */}
          {activeTab === 'preview3d' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-sm text-white flex items-center gap-2">
                    <span>3D Inspection Viewport</span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono">
                      {generatedResult?.stats.triangles} Polygons • PBR Materials
                    </span>
                  </h4>
                  <p className="text-xs text-slate-400">Click & drag to orbit, scroll to zoom, right-click to pan</p>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveTab('segment')}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors"
                >
                  <span className="material-symbols-outlined text-sm">tune</span>
                  <span>Adjust Segmentation & Depth</span>
                </button>
              </div>

              {/* WebGL Canvas */}
              <div className="w-full h-[400px] rounded-2xl overflow-hidden border border-slate-800 bg-[#0b0f19] relative shadow-inner">
                <canvas ref={previewCanvasRef} className="w-full h-full block" />
              </div>
            </div>
          )}

          {errorMessage && (
            <div className="p-3 rounded-lg bg-rose-950/60 border border-rose-500/40 text-rose-300 text-xs flex items-center gap-2">
              <span className="material-symbols-outlined text-sm">error</span>
              <span>{errorMessage}</span>
            </div>
          )}

        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-slate-800 bg-slate-950 flex items-center justify-between">
          <div className="flex items-center gap-2">
            {generatedResult && (
              <button
                type="button"
                onClick={handleDownloadGlb}
                className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm">download</span>
                <span>Download .GLB</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-700 text-slate-300 hover:bg-slate-800 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
            >
              Cancel
            </button>

            <button
              type="button"
              onClick={handleCommitToScene}
              disabled={!generatedResult}
              className="px-6 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold rounded-xl shadow-lg shadow-emerald-600/25 flex items-center gap-2 transition-all cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
            >
              <span className="material-symbols-outlined text-base">add_circle</span>
              <span>Add 3D Model to Scene</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}
