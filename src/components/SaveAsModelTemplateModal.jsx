/* eslint-disable react/prop-types */
import { useState, useEffect, useRef, useMemo } from 'react';
import {
  DEFAULT_TEMPLATE_CATEGORIES,
  fetchTemplatesFromBucket,
  uploadModelTemplate
} from '../utils/meshTemplates';
import Model3DThumbnail from './Model3DThumbnail';

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function SaveAsModelTemplateModal({
  isOpen,
  onClose,
  targetInfo,
  buildGLBFile,
  hasActiveAnimations = false,
  onSaved
}) {
  const [templateName, setTemplateName] = useState('');
  const [templateCategory, setTemplateCategory] = useState('Props & Objects');
  const [customCategory, setCustomCategory] = useState('');
  const [templateSubcategory, setTemplateSubcategory] = useState('Furniture & Decor');
  const [customSubcategory, setCustomSubcategory] = useState('');
  const [description, setDescription] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [isHumanoid, setIsHumanoid] = useState(false);
  const [includeAnimations, setIncludeAnimations] = useState(true);

  const [existingTemplates, setExistingTemplates] = useState([]);
  const [glbFile, setGlbFile] = useState(null);
  const [glbMeta, setGlbMeta] = useState(null);
  const [isBuildingGlb, setIsBuildingGlb] = useState(false);
  const [buildError, setBuildError] = useState('');

  const [customThumbFile, setCustomThumbFile] = useState(null);
  const [customThumbPreview, setCustomThumbPreview] = useState(null);
  const thumbInputRef = useRef(null);

  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState({ step: '', progress: 0, message: '' });
  const [uploadError, setUploadError] = useState('');
  const [savedTemplate, setSavedTemplate] = useState(null);

  // Initialize form fields when modal opens for a target
  useEffect(() => {
    if (!isOpen || !targetInfo) return;

    const cleanDefaultName = (targetInfo.displayName || 'Custom 3D Model').trim();
    setTemplateName(cleanDefaultName);
    setTemplateCategory('Props & Objects');
    setCustomCategory('');
    setTemplateSubcategory('General');
    setCustomSubcategory('');
    setDescription(
      targetInfo.targetType === 'group'
        ? `Grouped 3D model composition (${targetInfo.itemCount || 0} items) exported from AR Studio.`
        : `Custom 3D ${targetInfo.targetTypeLabel || 'object'} exported from AR Studio.`
    );
    const defaultTags = [
      targetInfo.targetType === 'group' ? 'group' : (targetInfo.targetType || 'custom'),
      targetInfo.shapeType && targetInfo.shapeType !== 'group' ? targetInfo.shapeType : null,
      'ar-studio'
    ].filter(Boolean);
    setTagsText([...new Set(defaultTags)].join(', '));
    setIsHumanoid(false);
    setIncludeAnimations(Boolean(hasActiveAnimations));
    setCustomThumbFile(null);
    setCustomThumbPreview(null);
    setUploadError('');
    setSavedTemplate(null);
    setUploadProgress({ step: '', progress: 0, message: '' });

    // Fetch existing admin templates so any custom categories/subcategories appear in dropdowns
    let cancelled = false;
    fetchTemplatesFromBucket()
      .then((list) => {
        if (!cancelled && Array.isArray(list)) {
          setExistingTemplates(list);
        }
      })
      .catch(() => {
        // Non-blocking: fall back to DEFAULT_TEMPLATE_CATEGORIES
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, targetInfo, hasActiveAnimations]);

  // Build binary .GLB preview whenever modal opens or includeAnimations toggles
  useEffect(() => {
    if (!isOpen || !targetInfo || typeof buildGLBFile !== 'function') return;

    let cancelled = false;
    setIsBuildingGlb(true);
    setBuildError('');
    setGlbFile(null);
    setGlbMeta(null);

    buildGLBFile(targetInfo.targetParam, { includeAnimations })
      .then((result) => {
        if (cancelled) return;
        if (!result || !result.file) {
          setBuildError('Could not generate a 3D .GLB from this selection.');
        } else {
          setGlbFile(result.file);
          setGlbMeta(result);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setBuildError(err?.message || 'Failed to prepare 3D model for template export.');
      })
      .finally(() => {
        if (!cancelled) setIsBuildingGlb(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, targetInfo, buildGLBFile, includeAnimations]);

  // Clean up object URL for custom thumbnail preview
  useEffect(() => {
    return () => {
      if (customThumbPreview) {
        URL.revokeObjectURL(customThumbPreview);
      }
    };
  }, [customThumbPreview]);

  // Merge built-in categories with any custom categories already in Firestore
  const allCategories = useMemo(() => {
    const names = new Set(DEFAULT_TEMPLATE_CATEGORIES.map((c) => c.name));
    existingTemplates.forEach((tpl) => {
      if (tpl?.category) names.add(tpl.category);
    });
    return Array.from(names);
  }, [existingTemplates]);

  // Subcategories for the currently chosen category
  const availableSubcategories = useMemo(() => {
    const subs = new Set();
    const defCat = DEFAULT_TEMPLATE_CATEGORIES.find((c) => c.name === templateCategory);
    if (defCat) {
      defCat.subcategories.forEach((s) => subs.add(s));
    }
    existingTemplates.forEach((tpl) => {
      if (tpl?.category === templateCategory && tpl?.subcategory) {
        subs.add(tpl.subcategory);
      }
    });
    subs.add('General');
    return Array.from(subs);
  }, [templateCategory, existingTemplates]);

  // Keep subcategory aligned when switching category
  useEffect(() => {
    if (templateCategory === '__NEW__') {
      setTemplateSubcategory('__NEW__');
      return;
    }
    if (templateSubcategory !== '__NEW__' && !availableSubcategories.includes(templateSubcategory)) {
      setTemplateSubcategory(availableSubcategories[0] || 'General');
    }
  }, [templateCategory, availableSubcategories, templateSubcategory]);

  if (!isOpen || !targetInfo) return null;

  const handleThumbnailPick = (file) => {
    if (!file) return;
    if (customThumbPreview) {
      URL.revokeObjectURL(customThumbPreview);
    }
    setCustomThumbFile(file);
    setCustomThumbPreview(URL.createObjectURL(file));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!glbFile || isUploading) return;

    const finalName = templateName.trim() || targetInfo.displayName || 'Custom Model Template';
    const finalCategory = templateCategory === '__NEW__'
      ? (customCategory.trim() || 'General')
      : templateCategory;
    const finalSubcategory = templateSubcategory === '__NEW__'
      ? (customSubcategory.trim() || 'General')
      : (templateSubcategory || 'General');

    setIsUploading(true);
    setUploadError('');
    setUploadProgress({ step: 'START', progress: 10, message: 'Preparing .GLB file for upload...' });

    try {
      const safeBase = finalName.toLowerCase().replace(/[^a-z0-9_-]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '') || 'model_template';
      const namedFile = new File([glbFile], `${safeBase}.glb`, { type: 'model/gltf-binary' });

      const savedDoc = await uploadModelTemplate({
        file: namedFile,
        thumbnailFile: customThumbFile || null,
        name: finalName,
        category: finalCategory,
        subcategory: finalSubcategory,
        description,
        tags: tagsText,
        isHumanoid,
        sceneBlueprint: targetInfo.sceneBlueprint || null,
        onProgress: (prog) => {
          setUploadProgress(prog);
        }
      });

      setSavedTemplate(savedDoc);
      if (typeof onSaved === 'function') {
        onSaved(savedDoc);
      }
    } catch (err) {
      console.error('[SaveAsModelTemplateModal] Upload failed:', err);
      setUploadError(err?.message || 'Failed to save model template to Admin library.');
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[10050] bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 text-neutral-100"
      onClick={() => {
        if (!isUploading) onClose();
      }}
    >
      <div
        className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-2xl bg-neutral-950 border border-neutral-800 shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-neutral-800 flex items-center justify-between bg-gradient-to-r from-indigo-950/60 via-purple-950/40 to-neutral-950">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-500 via-purple-500 to-fuchsia-500 flex items-center justify-center shadow-lg shadow-purple-500/20 shrink-0">
              <span className="material-symbols-outlined text-white text-xl">library_add</span>
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-white truncate">
                Save as Admin Model Template
              </h2>
              <p className="text-[11px] text-neutral-400 truncate">
                Exports <span className="text-purple-300 font-semibold">{targetInfo.displayName}</span> as a reusable .GLB in Admin &gt; Model Templates
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isUploading}
            className="w-8 h-8 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-neutral-700/70 flex items-center justify-center text-neutral-400 hover:text-white transition-colors cursor-pointer disabled:opacity-40"
            title="Close"
          >
            <span className="material-symbols-outlined text-base">close</span>
          </button>
        </div>

        {/* Success View */}
        {savedTemplate ? (
          <div className="p-6 space-y-5">
            <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-500/40 flex items-start gap-3">
              <span className="material-symbols-outlined text-emerald-400 text-2xl shrink-0">check_circle</span>
              <div className="space-y-1 min-w-0">
                <h3 className="text-sm font-bold text-emerald-200">
                  Saved to Admin Model Templates!
                </h3>
                <p className="text-xs text-emerald-100/80">
                  <strong className="text-white">{savedTemplate.cleanName}</strong> is now available in{' '}
                  <span className="font-mono text-emerald-300">{savedTemplate.category} / {savedTemplate.subcategory}</span>{' '}
                  and immediately selectable in <strong>Add External 3D Model &gt; Model Templates</strong>.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-4 p-3.5 rounded-xl bg-neutral-900/80 border border-neutral-800">
              <div className="w-20 h-20 rounded-xl overflow-hidden bg-black/50 border border-neutral-700 shrink-0 flex items-center justify-center">
                {savedTemplate.thumbnailUrl ? (
                  <img
                    src={savedTemplate.thumbnailUrl}
                    alt={savedTemplate.cleanName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="material-symbols-outlined text-3xl text-purple-400">deployed_code</span>
                )}
              </div>
              <div className="min-w-0 space-y-1">
                <div className="text-sm font-bold text-white truncate">{savedTemplate.cleanName}</div>
                <div className="text-[11px] font-mono text-neutral-400">
                  {savedTemplate.filename} • {formatBytes(savedTemplate.size)}
                </div>
                <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                  <span className="text-[10px] px-2 py-0.5 rounded bg-purple-500/20 text-purple-200 border border-purple-500/30 font-semibold">
                    {savedTemplate.category}
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-neutral-800 text-neutral-300 border border-neutral-700">
                    {savedTemplate.subcategory}
                  </span>
                  {savedTemplate.isHumanoid && (
                    <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                      Humanoid
                    </span>
                  )}
                  {savedTemplate.templateKind === 'shape' && (
                    <span className="text-[10px] px-2 py-0.5 rounded bg-teal-500/20 text-teal-200 border border-teal-500/40 font-semibold">
                      {savedTemplate.hasSvg ? 'Editable SVG Shape' : 'Editable 3D Shape'}
                    </span>
                  )}
                  {savedTemplate.templateKind === 'group' && (
                    <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-500/40 font-semibold">
                      {savedTemplate.hasSvg
                        ? `Editable SVG Group (${savedTemplate.shapeCount || 0} layers)`
                        : `Editable Shape Group (${savedTemplate.shapeCount || 0} shapes)`}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <a
                href="/admin/model-templates"
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-xs font-semibold text-purple-300 flex items-center gap-1.5 transition-colors"
              >
                <span className="material-symbols-outlined text-sm">open_in_new</span>
                View in Admin Model Templates
              </a>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-xs font-bold text-white shadow-lg shadow-purple-600/20 cursor-pointer transition-all"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            {/* 3D GLB Preview Card */}
            <div className="p-3.5 rounded-xl bg-neutral-900/80 border border-neutral-800 flex items-center gap-4">
              <div className="w-20 h-20 rounded-xl overflow-hidden bg-black/60 border border-purple-500/35 shrink-0 flex items-center justify-center relative">
                {isBuildingGlb ? (
                  <div className="flex flex-col items-center gap-1 text-purple-300">
                    <span className="w-5 h-5 border-2 border-purple-400 border-t-transparent rounded-full animate-spin" />
                    <span className="text-[9px] font-mono">GLB...</span>
                  </div>
                ) : customThumbPreview ? (
                  <img
                    src={customThumbPreview}
                    alt="Custom preview"
                    className="w-full h-full object-cover"
                  />
                ) : glbFile ? (
                  <Model3DThumbnail
                    modelUrl={glbFile}
                    cleanName={templateName || targetInfo.displayName}
                    category={templateCategory}
                    className="w-full h-full"
                    badge={false}
                    interactiveOnHover={false}
                  />
                ) : (
                  <span className="material-symbols-outlined text-2xl text-rose-400">error</span>
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold text-white truncate">
                    {targetInfo.displayName}
                  </span>
                  <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30">
                    {targetInfo.targetTypeLabel || targetInfo.targetType || '3D Asset'}
                  </span>
                </div>

                {isBuildingGlb ? (
                  <p className="text-[11px] text-neutral-400">Compiling 3D mesh into binary .GLB...</p>
                ) : buildError ? (
                  <p className="text-[11px] text-rose-400">{buildError}</p>
                ) : glbFile ? (
                  <p className="text-[11px] font-mono text-emerald-400">
                    Ready • .GLB ({formatBytes(glbFile.size)})
                    {glbMeta?.meshCount > 1 ? ` • ${glbMeta.meshCount} meshes` : ''}
                    {glbMeta?.animationCount > 0 ? ` • ${glbMeta.animationCount} anim clip${glbMeta.animationCount > 1 ? 's' : ''}` : ''}
                  </p>
                ) : null}

                {glbFile && targetInfo.sceneBlueprint && (
                  <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-teal-950/60 border border-teal-500/40 text-[10px] text-teal-200 font-medium">
                    <span className="material-symbols-outlined text-xs text-teal-400">
                      {targetInfo.sceneBlueprint.hasSvg ? 'code_blocks' : targetInfo.sceneBlueprint.kind === 'group' ? 'folder_copy' : 'category'}
                    </span>
                    <span>
                      {targetInfo.sceneBlueprint.kind === 'shape'
                        ? (targetInfo.sceneBlueprint.hasSvg
                          ? 'Imports back into scenes as an editable SVG Shape'
                          : 'Imports back into scenes as an editable 3D Shape')
                        : (targetInfo.sceneBlueprint.hasSvg
                          ? `Imports back as a Group of ${targetInfo.sceneBlueprint.shapeCount} editable SVG/3D shapes`
                          : `Imports back as a Group of ${targetInfo.sceneBlueprint.shapeCount} editable 3D shapes`)}
                    </span>
                  </div>
                )}

                <div className="flex items-center gap-2 pt-0.5">
                  <input
                    ref={thumbInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => handleThumbnailPick(e.target.files?.[0])}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => thumbInputRef.current?.click()}
                    disabled={isUploading}
                    className="text-[10px] text-neutral-300 hover:text-white bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 rounded-md px-2 py-0.5 flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <span className="material-symbols-outlined text-xs">add_photo_alternate</span>
                    {customThumbFile ? 'Change Thumbnail' : 'Custom Thumbnail (Optional)'}
                  </button>
                  {customThumbFile && (
                    <button
                      type="button"
                      onClick={() => {
                        if (customThumbPreview) URL.revokeObjectURL(customThumbPreview);
                        setCustomThumbFile(null);
                        setCustomThumbPreview(null);
                      }}
                      className="text-[10px] text-rose-400 hover:text-rose-300 cursor-pointer"
                    >
                      Use Auto-3D
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Template Name */}
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 block">
                Template Display Name <span className="text-rose-400">*</span>
              </label>
              <input
                type="text"
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                required
                disabled={isUploading}
                placeholder="e.g. Cyber Emblem 3D Badge"
                className="w-full px-3 py-2 rounded-xl bg-neutral-900 border border-neutral-700/80 text-xs text-white focus:outline-none focus:border-purple-500"
              />
            </div>

            {/* Category & Subcategory */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 block">
                  Category <span className="text-rose-400">*</span>
                </label>
                <select
                  value={templateCategory}
                  onChange={(e) => setTemplateCategory(e.target.value)}
                  disabled={isUploading}
                  className="w-full px-3 py-2 rounded-xl bg-neutral-900 border border-neutral-700/80 text-xs text-white focus:outline-none focus:border-purple-500 cursor-pointer"
                >
                  {allCategories.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                  <option value="__NEW__">+ Add New Category...</option>
                </select>
                {templateCategory === '__NEW__' && (
                  <input
                    type="text"
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value)}
                    required
                    disabled={isUploading}
                    placeholder="New category name..."
                    className="w-full mt-1.5 px-3 py-1.5 rounded-lg bg-neutral-900 border border-purple-500 text-xs text-white focus:outline-none"
                  />
                )}
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 block">
                  Subcategory
                </label>
                <select
                  value={templateSubcategory}
                  onChange={(e) => setTemplateSubcategory(e.target.value)}
                  disabled={isUploading}
                  className="w-full px-3 py-2 rounded-xl bg-neutral-900 border border-neutral-700/80 text-xs text-white focus:outline-none focus:border-purple-500 cursor-pointer"
                >
                  {availableSubcategories.map((sub) => (
                    <option key={sub} value={sub}>{sub}</option>
                  ))}
                  <option value="__NEW__">+ Add New Subcategory...</option>
                </select>
                {templateSubcategory === '__NEW__' && (
                  <input
                    type="text"
                    value={customSubcategory}
                    onChange={(e) => setCustomSubcategory(e.target.value)}
                    required
                    disabled={isUploading}
                    placeholder="New subcategory name..."
                    className="w-full mt-1.5 px-3 py-1.5 rounded-lg bg-neutral-900 border border-purple-500 text-xs text-white focus:outline-none"
                  />
                )}
              </div>
            </div>

            {/* Description & Tags */}
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 block">
                Description
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={isUploading}
                placeholder="Optional notes about this 3D template..."
                className="w-full px-3 py-2 rounded-xl bg-neutral-900 border border-neutral-700/80 text-xs text-white focus:outline-none focus:border-purple-500 resize-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 block">
                Tags (comma-separated)
              </label>
              <input
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                disabled={isUploading}
                placeholder="e.g. emblem, logo, svg, badge"
                className="w-full px-3 py-2 rounded-xl bg-neutral-900 border border-neutral-700/80 text-xs text-white focus:outline-none focus:border-purple-500"
              />
            </div>

            {/* Options Row */}
            <div className="flex flex-wrap items-center gap-4 pt-0.5">
              <label className="flex items-center gap-2 text-xs text-neutral-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isHumanoid}
                  onChange={(e) => setIsHumanoid(e.target.checked)}
                  disabled={isUploading}
                  className="w-4 h-4 rounded accent-purple-500 cursor-pointer"
                />
                <span className="flex items-center gap-1">
                  <span className="material-symbols-outlined text-sm text-purple-400">accessibility_new</span>
                  Humanoid Rig-Ready
                </span>
              </label>

              {hasActiveAnimations && (
                <label className="flex items-center gap-2 text-xs text-neutral-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeAnimations}
                    onChange={(e) => setIncludeAnimations(e.target.checked)}
                    disabled={isUploading}
                    className="w-4 h-4 rounded accent-emerald-500 cursor-pointer"
                  />
                  <span className="flex items-center gap-1">
                    <span className="material-symbols-outlined text-sm text-emerald-400">movie_edit</span>
                    Include Animations
                  </span>
                </label>
              )}
            </div>

            {/* Upload Progress Bar */}
            {isUploading && (
              <div className="p-3 rounded-xl bg-indigo-950/40 border border-indigo-500/40 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-indigo-200 font-semibold">{uploadProgress.message || 'Uploading template...'}</span>
                  <span className="font-mono text-indigo-300">{uploadProgress.progress || 0}%</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-neutral-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-indigo-500 via-purple-500 to-fuchsia-500 transition-all duration-300"
                    style={{ width: `${Math.max(8, uploadProgress.progress || 0)}%` }}
                  />
                </div>
              </div>
            )}

            {/* Error Alert */}
            {uploadError && (
              <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
                <span className="material-symbols-outlined text-base text-rose-400 shrink-0">error</span>
                <span>{uploadError}</span>
              </div>
            )}

            {/* Footer Actions */}
            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-neutral-800">
              <button
                type="button"
                onClick={onClose}
                disabled={isUploading}
                className="px-4 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-xs font-semibold text-neutral-300 cursor-pointer transition-colors disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isUploading || isBuildingGlb || !glbFile || !templateName.trim()}
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 via-purple-600 to-fuchsia-600 hover:from-indigo-500 hover:via-purple-500 hover:to-fuchsia-500 text-xs font-bold text-white shadow-lg shadow-purple-600/25 flex items-center gap-1.5 cursor-pointer transition-all disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <span className="material-symbols-outlined text-sm">cloud_upload</span>
                {isUploading ? 'Saving Template...' : 'Save to Model Templates'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
