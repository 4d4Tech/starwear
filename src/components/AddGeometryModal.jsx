/* eslint-disable react/prop-types */
import { useState } from 'react';
import {
  GEOMETRY_DEFINITIONS,
  MATERIAL_PRESETS,
  COLOR_SWATCHES,
  INFLATION_PROFILES
} from '../utils/geometryHelper';
import VectorPenModal from './VectorPenModal';
import PasteSvgModal from './PasteSvgModal';

export default function AddGeometryModal({
  isOpen = false,
  onClose,
  appInstance,
  onAddGeometry,
  onOpenAddModelModal
}) {
  const [activeCategory, setActiveCategory] = useState('All');
  const [selectedGeometryId, setSelectedGeometryId] = useState('box');
  const [params, setParams] = useState({ ...GEOMETRY_DEFINITIONS[0].defaultParams });
  const [selectedColor, setSelectedColor] = useState('#526373');
  const [materialPreset, setMaterialPreset] = useState('standard');
  const [isWireframe, setIsWireframe] = useState(false);
  const [isFlatShading, setIsFlatShading] = useState(false);
  const [roundBevelEnabled, setRoundBevelEnabled] = useState(false);
  const [roundBevelRadius, setRoundBevelRadius] = useState(0.08);
  const [roundBevelSegments, setRoundBevelSegments] = useState(4);
  const [roundBevelThickness, setRoundBevelThickness] = useState(0.06);
  const [shapeInflateEnabled, setShapeInflateEnabled] = useState(false);
  const [inflateAmount, setInflateAmount] = useState(0.18);
  const [inflateProfile, setInflateProfile] = useState('elliptic');
  const [inflateSmoothPasses, setInflateSmoothPasses] = useState(2);
  const [inflateResolution, setInflateResolution] = useState(16);
  const [inflateEdgePuff, setInflateEdgePuff] = useState(0.25);
  const [inflateSymmetric, setInflateSymmetric] = useState(true);
  const [isVectorPenOpen, setIsVectorPenOpen] = useState(false);
  const [isPasteSvgOpen, setIsPasteSvgOpen] = useState(false);

  if (!isOpen) return null;

  const currentDef = GEOMETRY_DEFINITIONS.find((g) => g.id === selectedGeometryId) || GEOMETRY_DEFINITIONS[0];

  const isVectorTool = (id) =>
    ['vectorExtrude', 'vectorInflate', 'vectorRevolve', 'vectorSweep', 'vectorCarve'].includes(id);

  const getVectorInitialMode = (id) => {
    switch (id) {
      case 'vectorInflate': return 'inflate';
      case 'vectorRevolve': return 'revolve';
      case 'vectorSweep': return 'sweep';
      case 'vectorCarve': return 'carve';
      case 'vectorExtrude':
      default:
        return 'extrude';
    }
  };

  const handleSelectGeometry = (geom) => {
    setSelectedGeometryId(geom.id);
    setParams({ ...geom.defaultParams });
    if (geom.id === 'svg') {
      setIsPasteSvgOpen(true);
    } else if (isVectorTool(geom.id)) {
      setIsVectorPenOpen(true);
    }
  };

  const handleParamChange = (key, val) => {
    setParams((prev) => ({
      ...prev,
      [key]: parseFloat(val)
    }));
  };

  const handleAddGeometry = (overrideDef = null) => {
    const defToUse = overrideDef || currentDef;
    if (isVectorTool(defToUse.id)) {
      setIsVectorPenOpen(true);
      return;
    }
    const baseParams = overrideDef ? overrideDef.defaultParams : params;
    const modifierParams = {};
    if (roundBevelEnabled) {
      modifierParams.roundBevelEnabled = true;
      modifierParams.roundBevelRadius = Number(roundBevelRadius);
      modifierParams.roundBevelSegments = Number(roundBevelSegments);
      modifierParams.roundBevelThickness = Number(roundBevelThickness);
    }
    if (shapeInflateEnabled) {
      modifierParams.shapeInflateEnabled = true;
      modifierParams.inflateEnabled = true;
      modifierParams.inflateAmount = Number(inflateAmount);
      modifierParams.inflateProfile = inflateProfile;
      modifierParams.inflateSmoothPasses = Number(inflateSmoothPasses);
      modifierParams.inflateResolution = Number(inflateResolution);
      modifierParams.inflateEdgePuff = Number(inflateEdgePuff);
      modifierParams.inflateSymmetric = Boolean(inflateSymmetric);
    }
    const paramsToUse = { ...baseParams, ...modifierParams };
    const matPresetObj = MATERIAL_PRESETS.find((m) => m.id === materialPreset) || MATERIAL_PRESETS[0];

    const geomPayload = {
      type: defToUse.id,
      params: paramsToUse,
      color: selectedColor,
      roughness: matPresetObj.roughness,
      metalness: matPresetObj.metalness,
      clearcoat: matPresetObj.clearcoat,
      wireframe: isWireframe,
      flatShading: isFlatShading,
      profile: materialPreset === 'chrome' ? 'metallic' : 'cotton',
      name: `${defToUse.name.split('/')[0].trim()}`
    };

    if (typeof onAddGeometry === 'function') {
      onAddGeometry(geomPayload);
      onClose();
    } else if (appInstance && typeof appInstance.addPrimitiveGeometry === 'function') {
      appInstance.addPrimitiveGeometry(defToUse.id, geomPayload);
      onClose();
    } else {
      console.error('Neither onAddGeometry nor appInstance.addPrimitiveGeometry is available');
    }
  };

  const categories = ['All', 'Basics', 'Curved', 'Polyhedra', 'Surfaces', 'Vector / Pen'];
  const filteredGeometries = activeCategory === 'All'
    ? GEOMETRY_DEFINITIONS
    : GEOMETRY_DEFINITIONS.filter((g) => g.category === activeCategory);

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md animate-fade-in">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden text-slate-100 font-sans">
        
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between bg-gradient-to-r from-sky-950/40 via-indigo-950/30 to-slate-900">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-sky-500 via-indigo-600 to-fuchsia-600 flex items-center justify-center shadow-lg shadow-indigo-500/20 text-white font-bold">
              <span className="material-symbols-outlined text-2xl">deployed_code</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base tracking-wide text-white">
                  Add 3D Geometries & Primitives
                </h3>
                <span className="text-[10px] bg-sky-500/20 text-sky-300 border border-sky-500/30 font-mono px-2 py-0.5 rounded-full font-bold">
                  STUDIO 44
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Spawn geometric meshes, adjust dimensions, and configure physical PBR surface materials.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-xl">close</span>
          </button>
        </div>

        {/* Category Tabs */}
        <div className="px-5 py-2.5 bg-slate-950 border-b border-slate-800 flex items-center gap-2 overflow-x-auto no-scrollbar">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCategory(cat)}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                activeCategory === cat
                  ? 'bg-sky-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              {cat}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setIsPasteSvgOpen(true)}
            className="ml-auto px-2.5 py-1 rounded-lg text-xs font-semibold bg-purple-600/30 hover:bg-purple-600/50 text-purple-300 border border-purple-500/40 flex items-center gap-1.5 transition-all cursor-pointer shrink-0"
            title="Paste SVG vector markup or path to extrude into 3D shape"
          >
            <span className="material-symbols-outlined text-sm">code_blocks</span>
            <span>Paste SVG Code</span>
          </button>
          {typeof onOpenAddModelModal === 'function' && (
            <button
              type="button"
              onClick={onOpenAddModelModal}
              className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-indigo-600/30 hover:bg-indigo-600/50 text-indigo-300 border border-indigo-500/40 flex items-center gap-1.5 transition-all cursor-pointer shrink-0"
              title="Upload or import external 3D model (.GLB / .GLTF)"
            >
              <span className="material-symbols-outlined text-sm">view_in_ar</span>
              <span>Import 3D Model (.GLB)</span>
            </button>
          )}
        </div>

        {/* Main Content Area (Two Columns) */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 studio-scroll">
          
          {/* Left Column: Shape Selection Grid (7 cols) */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-bold uppercase tracking-wider text-slate-300">Choose Shape ({filteredGeometries.length})</span>
              <span>Click to customize or quick add</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {filteredGeometries.map((geom) => {
                const isSelected = geom.id === selectedGeometryId;
                return (
                  <div
                    key={geom.id}
                    onClick={() => handleSelectGeometry(geom)}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between h-28 group relative ${
                      isSelected
                        ? 'border-sky-500 bg-sky-950/40 ring-1 ring-sky-500 shadow-md shadow-sky-500/10'
                        : 'border-slate-800 bg-slate-950/80 hover:border-slate-700 hover:bg-slate-900/60'
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <span className={`material-symbols-outlined text-2xl transition-transform duration-200 group-hover:scale-110 ${
                        isSelected ? 'text-sky-400' : 'text-slate-400 group-hover:text-slate-200'
                      }`}>
                        {geom.icon}
                      </span>
                      <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                        {geom.category}
                      </span>
                    </div>

                    <div>
                      <div className="font-bold text-xs text-white truncate">{geom.name}</div>
                      <div className="text-[10px] text-slate-400 line-clamp-1">{geom.description}</div>
                    </div>

                    {/* Quick Add Button on Hover */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleAddGeometry(geom);
                      }}
                      className="absolute bottom-2 right-2 opacity-0 group-hover:opacity-100 px-2 py-0.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[10px] font-bold shadow-md transition-all cursor-pointer flex items-center gap-1"
                      title="Quick spawn with standard 1m dimensions"
                    >
                      <span>+ Add</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Column: Shape Customization & Material Configuration (5 cols) */}
          <div className="lg:col-span-5 space-y-4">
            
            {/* Selected Shape Banner */}
            <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-3.5 flex items-center gap-3">
              <span className="material-symbols-outlined text-3xl text-sky-400">
                {currentDef.icon}
              </span>
              <div>
                <h4 className="font-bold text-sm text-white">{currentDef.name}</h4>
                <p className="text-[11px] text-slate-400 leading-snug">{currentDef.description}</p>
              </div>
            </div>

            {/* Shape Dimensions Sliders or Vector Pen Studio Launcher */}
            {currentDef.id === 'vectorExtrude' ? (
              <div className="bg-gradient-to-br from-purple-950/40 via-indigo-950/30 to-slate-950 border border-purple-500/40 rounded-xl p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-purple-400">gesture</span>
                  <h5 className="text-xs font-bold uppercase tracking-wider text-purple-300">
                    Photoshop Vector Pen Studio
                  </h5>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Draw custom vector paths with bezier curve handles. Once the path is connected as a complete/closed face, you can configure depth, bevels, and extrude it into 3D!
                </p>
                <button
                  type="button"
                  onClick={() => setIsVectorPenOpen(true)}
                  className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-sky-600 hover:opacity-95 text-white text-xs font-bold shadow-lg shadow-purple-500/25 flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <span className="material-symbols-outlined text-sm">edit</span>
                  <span>Launch Vector Pen Tool Canvas</span>
                </button>
              </div>
            ) : (
              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
                <h5 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Shape Dimensions & Segments
                </h5>

                <div className="space-y-2.5">
                  {currentDef.paramConfigs.map((cfg) => {
                    const val = params[cfg.key] !== undefined ? params[cfg.key] : currentDef.defaultParams[cfg.key];
                    return (
                      <div key={cfg.key} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-slate-300 font-medium">{cfg.label}</span>
                          <span className="font-mono text-sky-400 font-semibold">
                            {cfg.step < 1 ? Number(val).toFixed(2) : val}{cfg.unit || ''}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={cfg.min}
                          max={cfg.max}
                          step={cfg.step}
                          value={val}
                          onChange={(e) => handleParamChange(cfg.key, e.target.value)}
                          className="w-full accent-sky-500 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Round Beveled Edges & Inflate Modifiers (All Primitive Shapes) */}
            {!isVectorTool(currentDef.id) && currentDef.id !== 'svg' && (
              <div className="space-y-3">
                {/* Round Beveled Edges */}
                <div className="bg-slate-950/60 border border-sky-500/30 rounded-xl p-3.5 space-y-2.5">
                  <label className="flex items-center justify-between cursor-pointer">
                    <div className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-base text-sky-400">rounded_corner</span>
                      <div>
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-200 block">
                          Round Beveled Edges
                        </span>
                        <span className="text-[10px] text-slate-400 block">
                          Add smooth circular edge fillets & rounded corners
                        </span>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={roundBevelEnabled}
                      onChange={(e) => setRoundBevelEnabled(e.target.checked)}
                      className="rounded bg-slate-900 border-slate-700 text-sky-500 w-4 h-4 cursor-pointer"
                    />
                  </label>

                  {roundBevelEnabled && (
                    <div className="space-y-2 pt-2 border-t border-slate-800">
                      <div className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-slate-300 font-medium">Bevel Radius</span>
                          <span className="font-mono text-sky-400 font-semibold">{Number(roundBevelRadius).toFixed(3)}m</span>
                        </div>
                        <input
                          type="range"
                          min={0.005}
                          max={0.35}
                          step={0.005}
                          value={roundBevelRadius}
                          onChange={(e) => setRoundBevelRadius(parseFloat(e.target.value))}
                          className="w-full accent-sky-500 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-slate-300 font-medium">Bevel Segments (Roundness)</span>
                          <span className="font-mono text-sky-400 font-semibold">{roundBevelSegments}</span>
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={8}
                          step={1}
                          value={roundBevelSegments}
                          onChange={(e) => setRoundBevelSegments(parseInt(e.target.value, 10))}
                          className="w-full accent-sky-500 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                        />
                      </div>

                      {(currentDef.id === 'plane' || currentDef.id === 'ring') && (
                        <div className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-300 font-medium">Bevel Depth / Thickness</span>
                            <span className="font-mono text-sky-400 font-semibold">{Number(roundBevelThickness).toFixed(3)}m</span>
                          </div>
                          <input
                            type="range"
                            min={0.005}
                            max={0.3}
                            step={0.005}
                            value={roundBevelThickness}
                            onChange={(e) => setRoundBevelThickness(parseFloat(e.target.value))}
                            className="w-full accent-sky-500 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Inflate Controls */}
                <div className="bg-slate-950/60 border border-teal-500/30 rounded-xl p-3.5 space-y-2.5">
                  <label className="flex items-center justify-between cursor-pointer">
                    <div className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-base text-teal-400">bubble_chart</span>
                      <div>
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-200 block">
                          Inflate Controls
                        </span>
                        <span className="text-[10px] text-slate-400 block">
                          Puff, balloon, or pillow this shape into an organic volume
                        </span>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={shapeInflateEnabled}
                      onChange={(e) => setShapeInflateEnabled(e.target.checked)}
                      className="rounded bg-slate-900 border-slate-700 text-teal-500 w-4 h-4 cursor-pointer"
                    />
                  </label>

                  {shapeInflateEnabled && (
                    <div className="space-y-2.5 pt-2 border-t border-slate-800">
                      <div className="grid grid-cols-5 gap-1">
                        {(Array.isArray(INFLATION_PROFILES) ? INFLATION_PROFILES : []).map((prof) => (
                          <button
                            key={prof.id}
                            type="button"
                            onClick={() => setInflateProfile(prof.id)}
                            className={`p-1.5 rounded-lg border flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
                              inflateProfile === prof.id
                                ? 'bg-teal-500/20 border-teal-400 text-teal-300'
                                : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                            }`}
                            title={prof.description}
                          >
                            <span className="material-symbols-outlined text-sm">{prof.icon}</span>
                            <span className="text-[9px] font-medium truncate max-w-full">{prof.name.split(' ')[0]}</span>
                          </button>
                        ))}
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-slate-300 font-medium">Inflate Amount</span>
                          <span className="font-mono text-teal-400 font-semibold">
                            {inflateAmount >= 0 ? '+' : ''}{Number(inflateAmount).toFixed(2)}m
                          </span>
                        </div>
                        <input
                          type="range"
                          min={currentDef.id === 'plane' || currentDef.id === 'ring' ? 0.02 : -0.35}
                          max={1.0}
                          step={0.02}
                          value={inflateAmount}
                          onChange={(e) => setInflateAmount(parseFloat(e.target.value))}
                          className="w-full accent-teal-500 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                        />
                      </div>

                      {!(currentDef.id === 'plane' || currentDef.id === 'ring') ? (
                        <div className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-300 font-medium">Edge / Seam Puff</span>
                            <span className="font-mono text-teal-400 font-semibold">{Number(inflateEdgePuff).toFixed(2)}</span>
                          </div>
                          <input
                            type="range"
                            min={0.0}
                            max={1.0}
                            step={0.05}
                            value={inflateEdgePuff}
                            onChange={(e) => setInflateEdgePuff(parseFloat(e.target.value))}
                            className="w-full accent-teal-500 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                          />
                        </div>
                      ) : (
                        <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer pt-0.5">
                          <span>Dual-Sided Symmetric Pillow</span>
                          <input
                            type="checkbox"
                            checked={inflateSymmetric}
                            onChange={(e) => setInflateSymmetric(e.target.checked)}
                            className="rounded bg-slate-900 border-slate-700 text-teal-500 cursor-pointer"
                          />
                        </label>
                      )}

                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-slate-400">Smooth Passes</span>
                            <span className="font-mono text-teal-400">{inflateSmoothPasses}</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={6}
                            step={1}
                            value={inflateSmoothPasses}
                            onChange={(e) => setInflateSmoothPasses(parseInt(e.target.value, 10))}
                            className="w-full accent-teal-500 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                          />
                        </div>
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-slate-400">Density</span>
                            <span className="font-mono text-teal-400">{inflateResolution}</span>
                          </div>
                          <input
                            type="range"
                            min={8}
                            max={32}
                            step={2}
                            value={inflateResolution}
                            onChange={(e) => setInflateResolution(parseInt(e.target.value, 10))}
                            className="w-full accent-teal-500 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Material & Appearance */}
            <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3.5">
              <h5 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                PBR Surface & Color
              </h5>

              {/* Material Preset Selector */}
              <div>
                <span className="text-[11px] text-slate-400 block mb-1.5 font-medium">Material Finish</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {MATERIAL_PRESETS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMaterialPreset(m.id)}
                      className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        materialPreset === m.id
                          ? 'bg-sky-600 text-white shadow-sm'
                          : 'bg-slate-900 hover:bg-slate-800 text-slate-400 border border-slate-800'
                      }`}
                    >
                      {m.name}
                    </button>
                  ))}
                </div>
              </div>

              {/* Color Swatches */}
              <div>
                <div className="flex justify-between items-center mb-1.5 text-[11px] text-slate-400">
                  <span className="font-medium">Surface Tint</span>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3.5 h-3.5 rounded border border-white/20" style={{ backgroundColor: selectedColor }} />
                    <span className="font-mono text-slate-300 text-[10px]">{selectedColor}</span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {COLOR_SWATCHES.map((swatch) => (
                    <button
                      key={swatch.hex}
                      type="button"
                      onClick={() => setSelectedColor(swatch.hex)}
                      className={`w-6 h-6 rounded-lg transition-transform cursor-pointer border ${
                        selectedColor.toLowerCase() === swatch.hex.toLowerCase()
                          ? 'scale-125 border-white ring-2 ring-sky-400/50 shadow-md'
                          : 'border-white/20 hover:scale-110'
                      }`}
                      style={{ backgroundColor: swatch.hex }}
                      title={swatch.name}
                    />
                  ))}
                  <label className="flex items-center gap-1 cursor-pointer ml-1 text-[11px] text-slate-400 bg-slate-900 border border-slate-800 rounded-lg px-2 py-0.5">
                    <input
                      type="color"
                      value={selectedColor}
                      onChange={(e) => setSelectedColor(e.target.value)}
                      className="w-4 h-4 bg-transparent border-0 cursor-pointer"
                    />
                    <span>Custom</span>
                  </label>
                </div>
              </div>

              {/* Shading Options */}
              <div className="flex items-center gap-4 pt-1 border-t border-slate-800/80 text-xs text-slate-300">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isFlatShading}
                    onChange={(e) => setIsFlatShading(e.target.checked)}
                    className="rounded bg-slate-900 border-slate-700 text-sky-500"
                  />
                  <span>Low-Poly (Flat Shading)</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isWireframe}
                    onChange={(e) => setIsWireframe(e.target.checked)}
                    className="rounded bg-slate-900 border-slate-700 text-sky-500"
                  />
                  <span>Wireframe Mesh</span>
                </label>
              </div>
            </div>

          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-4 sm:p-5 border-t border-slate-800 bg-slate-950 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-xs text-slate-400 font-mono">
            Adding <strong className="text-white">{currentDef.name}</strong> • Positioned at studio baseline ({selectedColor})
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 sm:flex-none py-2 px-4 rounded-xl border border-slate-800 hover:bg-slate-800 text-slate-300 text-xs font-bold transition-colors cursor-pointer"
            >
              Cancel
            </button>
            {selectedGeometryId === 'svg' ? (
              <button
                type="button"
                onClick={() => setIsPasteSvgOpen(true)}
                className="flex-1 sm:flex-none py-2.5 px-6 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-sky-600 hover:opacity-95 text-white text-xs font-bold shadow-lg shadow-purple-500/25 transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-98"
              >
                <span className="material-symbols-outlined text-base">code_blocks</span>
                <span>Open SVG Code Extrusion Studio</span>
              </button>
            ) : selectedGeometryId === 'vectorExtrude' || selectedGeometryId === 'vectorInflate' ? (
              <button
                type="button"
                onClick={() => setIsVectorPenOpen(true)}
                className="flex-1 sm:flex-none py-2.5 px-6 rounded-xl bg-gradient-to-r from-pink-600 via-purple-600 to-indigo-600 hover:opacity-95 text-white text-xs font-bold shadow-lg shadow-purple-500/25 transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-98"
              >
                <span className="material-symbols-outlined text-base">
                  {selectedGeometryId === 'vectorInflate' ? 'bubble_chart' : 'gesture'}
                </span>
                <span>
                  {selectedGeometryId === 'vectorInflate' ? 'Open Inflation & Curvature Studio' : 'Open Vector Pen Studio'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleAddGeometry()}
                className="flex-1 sm:flex-none py-2.5 px-6 rounded-xl bg-gradient-to-r from-sky-600 via-indigo-600 to-fuchsia-600 hover:opacity-95 text-white text-xs font-bold shadow-lg shadow-sky-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-98"
              >
                <span className="material-symbols-outlined text-base">add_circle</span>
                <span>Add 3D {currentDef.name.split('/')[0].trim()} to Scene</span>
              </button>
            )}
          </div>
        </div>

      </div>

      {isVectorPenOpen && (
        <VectorPenModal
          isOpen={isVectorPenOpen}
          onClose={() => setIsVectorPenOpen(false)}
          initialColor={selectedColor}
          initialMode={getVectorInitialMode(selectedGeometryId)}
          onExtrude={(payload) => {
            setIsVectorPenOpen(false);
            if (typeof onAddGeometry === 'function') {
              onAddGeometry(payload);
              onClose();
            } else if (appInstance && typeof appInstance.addPrimitiveGeometry === 'function') {
              appInstance.addPrimitiveGeometry(payload.type, payload);
              onClose();
            }
          }}
        />
      )}

      {isPasteSvgOpen && (
        <PasteSvgModal
          isOpen={isPasteSvgOpen}
          onClose={() => setIsPasteSvgOpen(false)}
          initialColor={selectedColor}
          onAddShape={(payload) => {
            setIsPasteSvgOpen(false);
            if (typeof onAddGeometry === 'function') {
              onAddGeometry(payload);
              onClose();
            } else if (appInstance && typeof appInstance.addPrimitiveGeometry === 'function') {
              appInstance.addPrimitiveGeometry('svg', payload);
              onClose();
            }
          }}
        />
      )}
    </div>
  );
}
