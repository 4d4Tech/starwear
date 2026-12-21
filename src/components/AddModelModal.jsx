/* eslint-disable react/prop-types */
import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  getMeshTemplates,
  fetchTemplatesFromBucket,
  getTemplateCategories,
  getTemplateSubcategories
} from '../utils/meshTemplates';
import Model3DThumbnail from './Model3DThumbnail';

const formatTemplateSize = (bytes) => {
  if (!bytes && bytes !== 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

// Curated 3D Models with public CORS-friendly GLB endpoints
export const SAMPLE_3D_MODELS = [
  {
    id: 'damaged_helmet',
    name: 'Sci-Fi Battle Helmet',
    category: 'Sci-Fi / Props',
    icon: 'military_tech',
    description: 'PBR showcase damaged battle helmet with detailed metal & roughness maps',
    url: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Models/master/2.0/DamagedHelmet/glTF-Binary/DamagedHelmet.glb',
    defaultScale: 0.8
  },
  {
    id: 'boombox',
    name: 'Vintage BoomBox',
    category: 'Electronics',
    icon: 'speaker',
    description: 'Retro 80s boombox stereo player with detailed speaker cones and knobs',
    url: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Models/master/2.0/BoomBox/glTF-Binary/BoomBox.glb',
    defaultScale: 15.0
  },
  {
    id: 'lantern',
    name: 'Antique Brass Lantern',
    category: 'Props',
    icon: 'emoji_objects',
    description: 'Detailed brass & glass lantern with metallic antique sheen',
    url: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Models/master/2.0/Lantern/glTF-Binary/Lantern.glb',
    defaultScale: 0.12
  },
  {
    id: 'water_bottle',
    name: 'Hydration Flask',
    category: 'Apparel & Gear',
    icon: 'water_drop',
    description: 'Sport hydration flask with metallic body and silicone grip',
    url: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Models/master/2.0/WaterBottle/glTF-Binary/WaterBottle.glb',
    defaultScale: 3.5
  },
  {
    id: 'avocado',
    name: 'Fresh Avocado',
    category: 'Organic / Props',
    icon: 'eco',
    description: 'Organic high-detail avocado fruit for lifestyle scene staging',
    url: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Models/master/2.0/Avocado/glTF-Binary/Avocado.glb',
    defaultScale: 15.0
  },
  {
    id: 'rubber_duck',
    name: 'Yellow Mascot Duck',
    category: 'Characters',
    icon: 'cruelty_free',
    description: 'Iconic yellow mascot rubber duck with glossy finish',
    url: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Models/master/2.0/Duck/glTF-Binary/Duck.glb',
    defaultScale: 0.8
  }
];

export default function AddModelModal({
  isOpen = false,
  onClose,
  onAddModel,
  onSetRootModel,
  onOpenSam2Modal
}) {
  const [activeSource, setActiveSource] = useState('upload'); // 'upload' | 'templates' | 'url' | 'samples'
  const [selectedFile, setSelectedFile] = useState(null);
  const [modelUrlInput, setModelUrlInput] = useState('');
  const [selectedSample, setSelectedSample] = useState(SAMPLE_3D_MODELS[0]);

  // Admin Model Templates State
  const [adminTemplates, setAdminTemplates] = useState(() => getMeshTemplates());
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [templateSearch, setTemplateSearch] = useState('');
  const [templateCategory, setTemplateCategory] = useState('All');
  const [templateSubcategory, setTemplateSubcategory] = useState('All');
  const [templateSourceFilter, setTemplateSourceFilter] = useState('all'); // 'all' | 'uploaded' | 'builtin'
  const [hasCustomName, setHasCustomName] = useState(false);
  
  // Customization Settings
  const [modelName, setModelName] = useState('');
  const [modelScale, setModelScale] = useState(1.0);
  const [placementPreset, setPlacementPreset] = useState('center'); // 'center' | 'left' | 'right' | 'elevated' | 'front' | 'behind'
  const [isPrimaryModel, setIsPrimaryModel] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);
  const [rotationSpeed, setRotationSpeed] = useState(0);
  
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [urlError, setUrlError] = useState('');
  const fileInputRef = useRef(null);

  const syncAdminTemplates = useCallback(async () => {
    setLoadingTemplates(true);
    try {
      const fresh = await fetchTemplatesFromBucket();
      if (Array.isArray(fresh)) {
        setAdminTemplates(fresh);
      }
    } catch (err) {
      console.warn('[AddModelModal] Failed to sync admin model templates:', err);
    } finally {
      setLoadingTemplates(false);
    }
  }, []);

  // Load live admin model templates whenever modal opens & subscribe to admin updates
  useEffect(() => {
    if (!isOpen) return;
    syncAdminTemplates();

    const handleUpdated = (e) => {
      if (Array.isArray(e.detail)) {
        setAdminTemplates(e.detail);
      }
    };
    window.addEventListener('3dtemplates-updated', handleUpdated);
    return () => window.removeEventListener('3dtemplates-updated', handleUpdated);
  }, [isOpen, syncAdminTemplates]);

  const templateCategories = useMemo(
    () => ['All', ...getTemplateCategories(adminTemplates)],
    [adminTemplates]
  );

  const templateSubcategories = useMemo(
    () => ['All', ...getTemplateSubcategories(adminTemplates, templateCategory)],
    [adminTemplates, templateCategory]
  );

  useEffect(() => {
    if (templateSubcategory !== 'All' && !templateSubcategories.includes(templateSubcategory)) {
      setTemplateSubcategory('All');
    }
  }, [templateCategory, templateSubcategories, templateSubcategory]);

  const filteredAdminTemplates = useMemo(() => {
    return adminTemplates.filter((item) => {
      if (templateCategory !== 'All' && item.category !== templateCategory) return false;
      if (templateSubcategory !== 'All' && item.subcategory !== templateSubcategory) return false;
      if (templateSourceFilter === 'uploaded' && item.source !== 'uploaded') return false;
      if (templateSourceFilter === 'builtin' && item.source === 'uploaded') return false;
      if (templateSearch.trim()) {
        const q = templateSearch.toLowerCase().trim();
        const matchName = item.cleanName?.toLowerCase().includes(q);
        const matchFile = item.filename?.toLowerCase().includes(q);
        const matchCat = item.category?.toLowerCase().includes(q);
        const matchSub = item.subcategory?.toLowerCase().includes(q);
        const matchDesc = item.description?.toLowerCase().includes(q);
        const matchTags = Array.isArray(item.tags) && item.tags.some((t) => t.toLowerCase().includes(q));
        if (!matchName && !matchFile && !matchCat && !matchSub && !matchDesc && !matchTags) {
          return false;
        }
      }
      return true;
    });
  }, [adminTemplates, templateCategory, templateSubcategory, templateSourceFilter, templateSearch]);

  if (!isOpen) return null;

  const handleSelectAdminTemplate = (tpl) => {
    setSelectedTemplate(tpl);
    if (tpl?.templateKind === 'shape' || tpl?.templateKind === 'group') {
      setIsPrimaryModel(false);
    }
    if (!hasCustomName || !modelName.trim()) {
      setModelName(tpl.cleanName || tpl.filename?.replace(/\.[^/.]+$/, '') || 'Model Template');
      setHasCustomName(false);
    }
  };

  const handleFileSelect = (file) => {
    if (!file) return;
    const name = file.name.toLowerCase();
    if (!name.endsWith('.glb') && !name.endsWith('.gltf')) {
      alert('Please upload a valid 3D model file (.glb or .gltf)');
      return;
    }
    setSelectedFile(file);
    const cleanName = file.name.replace(/\.(glb|gltf)$/i, '');
    if (!modelName) {
      setModelName(cleanName);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDraggingFile(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileSelect(e.dataTransfer.files[0]);
    }
  };

  const calculatePlacementCoordinates = () => {
    switch (placementPreset) {
      case 'left':
        return { posX: -0.85, posY: 0.0, posZ: 0.0 };
      case 'right':
        return { posX: 0.85, posY: 0.0, posZ: 0.0 };
      case 'elevated':
        return { posX: 0.0, posY: 0.65, posZ: 0.0 };
      case 'front':
        return { posX: 0.0, posY: 0.0, posZ: 0.65 };
      case 'behind':
        return { posX: 0.0, posY: 0.0, posZ: -0.75 };
      case 'center':
      default:
        return { posX: 0.0, posY: 0.0, posZ: 0.0 };
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setUrlError('');

    let finalUrl = '';
    let finalFileName = '';
    let finalFileSize = null;
    let finalFile = null;
    let templateMeta = {};

    if (activeSource === 'upload') {
      if (!selectedFile) {
        alert('Please select or drop a 3D model file (.glb or .gltf)');
        return;
      }
      finalUrl = URL.createObjectURL(selectedFile);
      finalFileName = selectedFile.name;
      finalFileSize = selectedFile.size;
      finalFile = selectedFile;
    } else if (activeSource === 'templates') {
      if (!selectedTemplate || !selectedTemplate.url) {
        alert('Please select a 3D model template from the Admin Model Templates library');
        return;
      }
      finalUrl = selectedTemplate.url;
      finalFileName = selectedTemplate.filename || `${selectedTemplate.cleanName || 'template'}.glb`;
      finalFileSize = selectedTemplate.size || null;
      templateMeta = {
        templateId: selectedTemplate.id,
        templateCategory: selectedTemplate.category,
        templateSubcategory: selectedTemplate.subcategory,
        thumbnailUrl: selectedTemplate.thumbnailUrl || null,
        templateKind: selectedTemplate.templateKind || null,
        shapeType: selectedTemplate.shapeType || null,
        hasSvg: Boolean(selectedTemplate.hasSvg),
        shapeCount: selectedTemplate.shapeCount ?? null,
        sceneBlueprint: selectedTemplate.sceneBlueprint || null,
        blueprintUrl: selectedTemplate.blueprintUrl || null
      };
    } else if (activeSource === 'url') {
      const trimmed = modelUrlInput.trim();
      if (!trimmed) {
        setUrlError('Please enter a valid 3D model URL');
        return;
      }
      finalUrl = trimmed;
      finalFileName = trimmed.split('/').pop().split('?')[0] || 'remote_model.glb';
    } else if (activeSource === 'samples') {
      if (!selectedSample) {
        alert('Please select a sample 3D model from the library');
        return;
      }
      finalUrl = selectedSample.url;
      finalFileName = `${selectedSample.id}.glb`;
    }

    const { posX, posY, posZ } = calculatePlacementCoordinates();
    const finalName = modelName.trim() || finalFileName.replace(/\.(glb|gltf)$/i, '') || 'External 3D Model';

    // If user chose to replace the primary scene root model
    if (isPrimaryModel && typeof onSetRootModel === 'function') {
      onSetRootModel({
        url: finalUrl,
        file: finalFile,
        name: finalName,
        scale: Number(modelScale) || 1.0,
        posX,
        posY,
        posZ,
        ...templateMeta
      });
      onClose();
      return;
    }

    // Otherwise add as an independent custom model element in the scene
    const payload = {
      id: `model_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      name: finalName,
      url: finalUrl,
      file: finalFile,
      fileName: finalFileName,
      fileSize: finalFileSize,
      ...templateMeta,
      scale: Number(modelScale) || 1.0,
      scaleX: Number(modelScale) || 1.0,
      scaleY: Number(modelScale) || 1.0,
      scaleZ: Number(modelScale) || 1.0,
      posX,
      posY,
      posZ,
      rotX: 0,
      rotY: 0,
      rotZ: 0,
      visible: true,
      autoRotate,
      rotationSpeed: autoRotate ? (Number(rotationSpeed) || 25) : 0
    };

    if (typeof onAddModel === 'function') {
      onAddModel(payload);
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[140] flex items-center justify-center p-3 sm:p-5 bg-black/85 backdrop-blur-md animate-fade-in">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-4xl max-h-[94vh] flex flex-col shadow-2xl overflow-hidden text-slate-100 font-sans">
        
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between bg-gradient-to-r from-purple-950/40 via-indigo-950/30 to-slate-900">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-purple-500 via-indigo-600 to-sky-500 flex items-center justify-center shadow-lg shadow-purple-500/20 text-white font-bold">
              <span className="material-symbols-outlined text-2xl">view_in_ar</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base tracking-wide text-white">
                  Add External 3D Model
                </h3>
                <span className="text-[10px] bg-purple-500/20 text-purple-300 border border-purple-500/30 font-mono px-2 py-0.5 rounded-full font-bold">
                  GLB / GLTF
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Load external 3D models into your AR scene from local files, remote URLs, or pre-configured assets.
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

        {/* Source Navigation Tabs */}
        <div className="px-5 py-2.5 bg-slate-950 border-b border-slate-800 flex items-center gap-2 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveSource('upload')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer shrink-0 ${
              activeSource === 'upload'
                ? 'bg-purple-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <span className="material-symbols-outlined text-sm">upload_file</span>
            <span>Upload File (.GLB)</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSource('templates')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer shrink-0 ${
              activeSource === 'templates'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <span className="material-symbols-outlined text-sm">deployed_code</span>
            <span>Model Templates ({adminTemplates.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSource('url')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer shrink-0 ${
              activeSource === 'url'
                ? 'bg-purple-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <span className="material-symbols-outlined text-sm">link</span>
            <span>External Web URL</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSource('samples')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer shrink-0 ${
              activeSource === 'samples'
                ? 'bg-purple-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <span className="material-symbols-outlined text-sm">category</span>
            <span>Sample 3D Library ({SAMPLE_3D_MODELS.length})</span>
          </button>

          {onOpenSam2Modal && (
            <button
              type="button"
              onClick={onOpenSam2Modal}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer bg-gradient-to-r from-rose-600 to-purple-600 hover:from-rose-500 hover:to-purple-500 text-white shadow-sm border border-rose-400/40"
              title="Convert 2D image to 3D model using Meta SAM 2.1"
            >
              <span className="material-symbols-outlined text-sm">auto_awesome</span>
              <span>2D to 3D (Meta SAM 2.1)</span>
            </button>
          )}
        </div>

        {/* Modal Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          
          {/* SOURCE 1: UPLOAD LOCAL FILE */}
          {activeSource === 'upload' && (
            <div className="space-y-3">
              <label className="text-xs font-bold text-slate-300 uppercase tracking-wider block">
                Select or Drop 3D Model File
              </label>
              
              <div
                onDragOver={(e) => { e.preventDefault(); setIsDraggingFile(true); }}
                onDragLeave={() => setIsDraggingFile(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`p-6 sm:p-8 rounded-xl border-2 border-dashed flex flex-col items-center justify-center text-center cursor-pointer transition-all ${
                  isDraggingFile
                    ? 'border-purple-400 bg-purple-950/40 scale-[1.01]'
                    : selectedFile
                    ? 'border-emerald-500/60 bg-emerald-950/20'
                    : 'border-slate-700 bg-slate-950/60 hover:border-purple-500/60 hover:bg-slate-900/50'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".glb,.gltf"
                  onChange={(e) => e.target.files && handleFileSelect(e.target.files[0])}
                  className="hidden"
                />

                <div className={`w-12 h-12 rounded-xl flex items-center justify-center mb-3 ${
                  selectedFile ? 'bg-emerald-500/20 text-emerald-400' : 'bg-purple-500/10 text-purple-400'
                }`}>
                  <span className="material-symbols-outlined text-2xl">
                    {selectedFile ? 'check_circle' : 'file_upload'}
                  </span>
                </div>

                {selectedFile ? (
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-emerald-300 truncate max-w-sm">
                      {selectedFile.name}
                    </p>
                    <p className="text-[11px] text-slate-400 font-mono">
                      {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB • Ready to add
                    </p>
                    <p className="text-[10px] text-purple-400 underline pt-1">
                      Click to choose a different file
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-slate-200">
                      Drag & Drop your <span className="text-purple-400">.GLB</span> or <span className="text-purple-400">.GLTF</span> file here
                    </p>
                    <p className="text-[11px] text-slate-400">
                      or click to browse local files on your computer
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SOURCE 1B: ADMIN MODEL TEMPLATES */}
          {activeSource === 'templates' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label className="text-xs font-bold text-slate-300 uppercase tracking-wider block">
                    Admin Model Templates Library
                  </label>
                  <p className="text-[11px] text-slate-400">
                    Choose from custom admin-uploaded templates and built-in 3D models.
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  {[
                    { id: 'all', label: 'All' },
                    { id: 'uploaded', label: 'Admin Uploaded' },
                    { id: 'builtin', label: 'Built-in' }
                  ].map((sf) => (
                    <button
                      key={sf.id}
                      type="button"
                      onClick={() => setTemplateSourceFilter(sf.id)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-semibold border transition-colors cursor-pointer ${
                        templateSourceFilter === sf.id
                          ? 'bg-indigo-600/30 border-indigo-400 text-indigo-200'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      {sf.label}
                    </button>
                  ))}

                  <button
                    type="button"
                    onClick={syncAdminTemplates}
                    disabled={loadingTemplates}
                    className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-800 hover:border-indigo-500/60 text-slate-300 hover:text-white text-[10px] font-mono flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    title="Refresh templates from Admin Model Templates library"
                  >
                    <span className={`material-symbols-outlined text-xs ${loadingTemplates ? 'animate-spin text-indigo-400' : ''}`}>
                      refresh
                    </span>
                    <span>{loadingTemplates ? 'Syncing' : 'Sync'}</span>
                  </button>
                </div>
              </div>

              {/* Search & Category Filters */}
              <div className="space-y-2">
                <div className="relative">
                  <span className="material-symbols-outlined absolute left-2.5 top-2 text-base text-slate-500">
                    search
                  </span>
                  <input
                    type="text"
                    value={templateSearch}
                    onChange={(e) => setTemplateSearch(e.target.value)}
                    placeholder="Search templates by name, category, tag, or filename..."
                    className="w-full pl-8 pr-8 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                  />
                  {templateSearch && (
                    <button
                      type="button"
                      onClick={() => setTemplateSearch('')}
                      className="absolute right-2.5 top-2 text-slate-400 hover:text-white text-xs cursor-pointer"
                    >
                      ✕
                    </button>
                  )}
                </div>

                {/* Category Filter Pills */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                  {templateCategories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setTemplateCategory(cat);
                        setTemplateSubcategory('All');
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider whitespace-nowrap transition-all cursor-pointer ${
                        templateCategory === cat
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'bg-slate-950 border border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                {/* Subcategory Filter Pills */}
                {templateSubcategories.length > 2 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                    {templateSubcategories.map((sub) => (
                      <button
                        key={sub}
                        type="button"
                        onClick={() => setTemplateSubcategory(sub)}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap transition-all cursor-pointer ${
                          templateSubcategory === sub
                            ? 'bg-indigo-950 text-indigo-300 border border-indigo-500/50'
                            : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
                        }`}
                      >
                        {sub}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Templates Grid */}
              {loadingTemplates && adminTemplates.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
                  <span className="material-symbols-outlined text-2xl animate-spin text-indigo-400">
                    progress_activity
                  </span>
                  <span>Loading model templates...</span>
                </div>
              ) : filteredAdminTemplates.length === 0 ? (
                <div className="py-8 text-center rounded-xl border border-slate-800 bg-slate-950/60 space-y-1.5">
                  <span className="material-symbols-outlined text-2xl text-slate-500">inventory_2</span>
                  <p className="text-xs font-semibold text-slate-300">No matching model templates found</p>
                  <p className="text-[11px] text-slate-500">
                    Try clearing your filters or upload new templates in Admin &gt; Model Templates.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-64 overflow-y-auto pr-1 studio-scroll">
                  {filteredAdminTemplates.map((item) => {
                    const isSelected = selectedTemplate?.id === item.id;
                    const sizeLabel = formatTemplateSize(item.size);
                    return (
                      <div
                        key={item.id}
                        onClick={() => handleSelectAdminTemplate(item)}
                        className={`rounded-xl border text-left cursor-pointer transition-all flex flex-col overflow-hidden group relative ${
                          isSelected
                            ? 'border-indigo-400 bg-indigo-950/45 ring-1 ring-indigo-400 shadow-md shadow-indigo-500/15'
                            : 'border-slate-800 bg-slate-950/80 hover:border-slate-600 hover:bg-slate-900/70'
                        }`}
                      >
                        {/* Preview Thumbnail */}
                        <div className="relative h-24 bg-slate-900/90 border-b border-slate-800/80 overflow-hidden flex items-center justify-center">
                          <Model3DThumbnail
                            modelUrl={item.url}
                            fallbackImageUrl={item.thumbnailUrl}
                            category={item.category}
                            subcategory={item.subcategory}
                            cleanName={item.cleanName}
                            className="w-full h-full"
                            badge={false}
                            interactiveOnHover={false}
                          />

                          {/* Format & Source Badges */}
                          <div className="absolute top-1.5 left-1.5 flex items-center gap-1 flex-wrap max-w-[calc(100%-2rem)]">
                            {item.templateKind === 'shape' ? (
                              <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-teal-600/90 text-white border border-teal-300/30">
                                {item.hasSvg || item.shapeType === 'svg' ? 'SVG SHAPE' : '3D SHAPE'}
                              </span>
                            ) : item.templateKind === 'group' ? (
                              <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-amber-600/90 text-white border border-amber-300/30">
                                {item.hasSvg ? 'SVG GROUP' : 'SHAPE GROUP'}
                              </span>
                            ) : (
                              <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-black/70 text-slate-200 border border-white/10">
                                {item.ext || 'GLB'}
                              </span>
                            )}
                            {item.source === 'uploaded' && !item.templateKind && (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-indigo-600/85 text-white">
                                Admin
                              </span>
                            )}
                          </div>

                          {isSelected && (
                            <div className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-indigo-500 text-white flex items-center justify-center shadow-md">
                              <span className="material-symbols-outlined text-xs">check</span>
                            </div>
                          )}
                        </div>

                        {/* Metadata */}
                        <div className="p-2.5 space-y-0.5">
                          <div className="font-bold text-xs text-white truncate" title={item.cleanName}>
                            {item.cleanName}
                          </div>
                          <div className="flex items-center justify-between gap-1 text-[10px] text-slate-400">
                            <span className="truncate">
                              {item.category}{item.subcategory && item.subcategory !== 'General' ? ` • ${item.subcategory}` : ''}
                            </span>
                            {sizeLabel && (
                              <span className="font-mono text-[9px] text-slate-500 shrink-0">{sizeLabel}</span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {selectedTemplate && (
                <div className="p-2.5 rounded-xl bg-indigo-950/35 border border-indigo-500/40 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="material-symbols-outlined text-base text-indigo-400 shrink-0">check_circle</span>
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">
                        Selected: {selectedTemplate.cleanName}
                      </div>
                      {selectedTemplate.templateKind === 'shape' && (
                        <div className="text-[10px] text-teal-300 flex items-center gap-1 mt-0.5">
                          <span className="material-symbols-outlined text-xs">
                            {selectedTemplate.hasSvg || selectedTemplate.shapeType === 'svg' ? 'code_blocks' : 'category'}
                          </span>
                          <span>
                            {selectedTemplate.hasSvg || selectedTemplate.shapeType === 'svg'
                              ? 'Will import as an editable SVG Shape in the Shapes panel'
                              : 'Will import as an editable 3D Shape in the Shapes panel'}
                          </span>
                        </div>
                      )}
                      {selectedTemplate.templateKind === 'group' && (
                        <div className="text-[10px] text-amber-300 flex items-center gap-1 mt-0.5">
                          <span className="material-symbols-outlined text-xs">folder_copy</span>
                          <span>
                            Will import as an editable Group of {selectedTemplate.shapeCount || 'multiple'} {selectedTemplate.hasSvg ? 'SVG/3D shapes' : '3D shapes'}
                          </span>
                        </div>
                      )}
                      <div className="text-[10px] text-slate-400 truncate font-mono">
                        {selectedTemplate.category} / {selectedTemplate.subcategory} • {selectedTemplate.ext || 'GLB'}
                        {selectedTemplate.size ? ` • ${formatTemplateSize(selectedTemplate.size)}` : ''}
                      </div>
                    </div>
                  </div>
                  {selectedTemplate.ext && !['GLB', 'GLTF'].includes(selectedTemplate.ext.toUpperCase()) && (
                    <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 shrink-0">
                      .{selectedTemplate.ext} format
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* SOURCE 2: REMOTE URL */}
          {activeSource === 'url' && (
            <div className="space-y-3">
              <label className="text-xs font-bold text-slate-300 uppercase tracking-wider block">
                Direct 3D Model URL (.glb / .gltf)
              </label>
              
              <div className="space-y-2">
                <div className="relative">
                  <input
                    type="url"
                    value={modelUrlInput}
                    onChange={(e) => {
                      setModelUrlInput(e.target.value);
                      setUrlError('');
                    }}
                    placeholder="https://example.com/assets/model.glb"
                    className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-purple-500 font-mono pr-24"
                  />
                  {modelUrlInput && (
                    <button
                      type="button"
                      onClick={() => setModelUrlInput('')}
                      className="absolute right-2 top-2 px-2 py-1 text-[10px] text-slate-400 hover:text-white"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {urlError && (
                  <p className="text-xs text-rose-400 flex items-center gap-1 font-mono">
                    <span className="material-symbols-outlined text-sm">error</span>
                    {urlError}
                  </p>
                )}

                <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800 text-[11px] text-slate-400 space-y-1.5">
                  <span className="font-bold text-slate-300 flex items-center gap-1">
                    <span className="material-symbols-outlined text-sm text-sky-400">info</span>
                    CORS Requirement:
                  </span>
                  <p>
                    External model URLs must allow cross-origin requests (CORS headers <code className="text-purple-300 font-mono">Access-Control-Allow-Origin: *</code>) to load inside the WebGL canvas.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* SOURCE 3: SAMPLE 3D ASSETS LIBRARY */}
          {activeSource === 'samples' && (
            <div className="space-y-3">
              <label className="text-xs font-bold text-slate-300 uppercase tracking-wider block">
                Choose Sample 3D Model Preset
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {SAMPLE_3D_MODELS.map((item) => {
                  const isSelected = selectedSample?.id === item.id;
                  return (
                    <div
                      key={item.id}
                      onClick={() => {
                        setSelectedSample(item);
                        if (!modelName) setModelName(item.name);
                        setModelScale(item.defaultScale || 1.0);
                      }}
                      className={`p-3 rounded-xl border text-left cursor-pointer transition-all flex flex-col justify-between h-28 group relative ${
                        isSelected
                          ? 'border-purple-500 bg-purple-950/40 ring-1 ring-purple-500 shadow-md shadow-purple-500/10'
                          : 'border-slate-800 bg-slate-950/80 hover:border-slate-700 hover:bg-slate-900/60'
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <span className={`material-symbols-outlined text-2xl transition-transform duration-200 group-hover:scale-110 ${
                          isSelected ? 'text-purple-400' : 'text-slate-400 group-hover:text-slate-200'
                        }`}>
                          {item.icon}
                        </span>
                        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-purple-300 border border-purple-500/20">
                          {item.category}
                        </span>
                      </div>

                      <div>
                        <div className="font-bold text-xs text-white truncate">{item.name}</div>
                        <div className="text-[10px] text-slate-400 line-clamp-1">{item.description}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Configuration Settings */}
          <div className="pt-4 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-4">
            
            {/* Model Name */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-300 flex items-center justify-between">
                <span>Model Display Name</span>
                <span className="text-[10px] text-slate-500 font-normal">Optional</span>
              </label>
              <input
                type="text"
                value={modelName}
                onChange={(e) => {
                  setModelName(e.target.value);
                  setHasCustomName(Boolean(e.target.value.trim()));
                }}
                placeholder="e.g. Cyber Sneaker"
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-purple-500"
              />
            </div>

            {/* Model Scale */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-300">Initial Scale Multiplier</span>
                <span className="text-purple-400 font-mono font-bold">{modelScale}x</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min="0.05"
                  max="10.0"
                  step="0.05"
                  value={modelScale}
                  onChange={(e) => setModelScale(parseFloat(e.target.value))}
                  className="flex-1 accent-purple-500 cursor-pointer"
                />
                <input
                  type="number"
                  step="0.1"
                  min="0.01"
                  max="50"
                  value={modelScale}
                  onChange={(e) => setModelScale(parseFloat(e.target.value) || 1.0)}
                  className="w-16 px-2 py-1 bg-slate-950 border border-slate-700 rounded text-xs text-center font-mono text-purple-300"
                />
              </div>
            </div>

            {/* Placement Preset */}
            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-bold text-slate-300 flex items-center justify-between">
                <span>Spawn Placement Location</span>
                <span className="text-[10px] text-slate-500">Can be repositioned with Gizmo</span>
              </label>
              
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                {[
                  { id: 'center', label: 'Center (0,0,0)' },
                  { id: 'left', label: 'Left Side' },
                  { id: 'right', label: 'Right Side' },
                  { id: 'elevated', label: 'Elevated (Top)' },
                  { id: 'front', label: 'Front Closer' },
                  { id: 'behind', label: 'Back Backdrop' }
                ].map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPlacementPreset(p.id)}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer truncate ${
                      placementPreset === p.id
                        ? 'bg-purple-600 text-white border-purple-400 shadow-sm'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white hover:bg-slate-900'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Additional Options */}
            <div className="sm:col-span-2 flex flex-wrap items-center gap-4 pt-1">
              <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300 select-none">
                <input
                  type="checkbox"
                  checked={autoRotate}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setAutoRotate(checked);
                    if (checked && !rotationSpeed) setRotationSpeed(25);
                  }}
                  className="rounded bg-slate-950 border-slate-700 text-purple-500 focus:ring-purple-400"
                />
                <span>Auto-rotate in 3D scene</span>
              </label>

              {autoRotate && (
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-slate-400 text-[11px]">Speed:</span>
                  <input
                    type="number"
                    value={rotationSpeed}
                    onChange={(e) => setRotationSpeed(Number(e.target.value) || 25)}
                    className="w-16 px-1.5 py-0.5 bg-slate-950 border border-slate-700 rounded text-center text-xs font-mono text-purple-300"
                  />
                  <span className="text-slate-500 text-[10px]">deg/s</span>
                </div>
              )}

              {typeof onSetRootModel === 'function' && (
                <label className="flex items-center gap-2 cursor-pointer text-xs text-amber-300 select-none ml-auto">
                  <input
                    type="checkbox"
                    checked={isPrimaryModel}
                    onChange={(e) => setIsPrimaryModel(e.target.checked)}
                    className="rounded bg-slate-950 border-amber-700 text-amber-500 focus:ring-amber-400"
                  />
                  <span>Replace Primary Model (Scene Root)</span>
                </label>
              )}
            </div>

          </div>

          {/* Footer Actions */}
          <div className="pt-4 border-t border-slate-800 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onClose}
              className="py-2 px-4 rounded-xl border border-slate-800 hover:bg-slate-800 text-slate-300 text-xs font-bold transition-colors cursor-pointer"
            >
              Cancel
            </button>
            
            <button
              type="submit"
              className="py-2.5 px-6 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-sky-600 hover:opacity-95 text-white text-xs font-bold shadow-lg shadow-purple-500/25 transition-all flex items-center gap-2 cursor-pointer active:scale-98"
            >
              <span className="material-symbols-outlined text-base">add_circle</span>
              <span>
                {isPrimaryModel
                  ? 'Set as Primary 3D Model'
                  : activeSource === 'templates' && selectedTemplate?.templateKind === 'shape'
                    ? (selectedTemplate.hasSvg || selectedTemplate.shapeType === 'svg'
                      ? 'Add SVG Shape to Scene'
                      : 'Add 3D Shape to Scene')
                    : activeSource === 'templates' && selectedTemplate?.templateKind === 'group'
                      ? (selectedTemplate.hasSvg
                        ? 'Add SVG Shape Group to Scene'
                        : 'Add Shape Group to Scene')
                      : 'Add External Model to Scene'}
              </span>
            </button>
          </div>

        </form>

      </div>
    </div>
  );
}
