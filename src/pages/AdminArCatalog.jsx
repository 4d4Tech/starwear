import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ProductViewer from '../components/ProductViewer';
import {
  CATALOG_CATEGORIES,
  deleteCatalogItem,
  formatCents,
  generateSlug,
  getCategoryLabel,
  listAllCatalogItems,
  listSavedSourceBatches,
  saveCatalogItem,
  toggleCatalogItemPublished
} from '../services/clientPortalService';

const EMPTY_FORM = {
  id: '',
  title: '',
  slug: '',
  description: '',
  category: 'apparel',
  tags: '',
  thumbnailUrl: '',
  previewModelUrl: '',
  sourceBatchId: '',
  arConfigSnapshot: {},
  mindTargetUrl: '',
  markerImageUrl: '',
  standardPriceDollars: '49',
  commercialPriceDollars: '149',
  licenseTermsSummary:
    'Standard License: Single brand campaign or studio showcase. Commercial License: Unlimited commercial apparel, print, packaging & client deliverables.',
  published: true,
  featured: false
};

export default function AdminArCatalog() {
  const { currentUser } = useAuth();
  const [items, setItems] = useState([]);
  const [sourceBatches, setSourceBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [form, setForm] = useState(EMPTY_FORM);
  const [showPreview3D, setShowPreview3D] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const [catalogList, batchesList] = await Promise.all([
        listAllCatalogItems(),
        listSavedSourceBatches()
      ]);
      setItems(catalogList);
      setSourceBatches(batchesList);
    } catch (err) {
      console.error('[AdminArCatalog] load error:', err);
      setErrorMsg(err.message || 'Failed to load catalog data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) =>
        String(it.title || '').toLowerCase().includes(q) ||
        String(it.sourceBatchId || '').toLowerCase().includes(q) ||
        String(it.category || '').toLowerCase().includes(q)
    );
  }, [items, searchQuery]);

  const handleSelectBatch = (batchId) => {
    const match = sourceBatches.find((b) => b.batchId === batchId);
    if (!match) {
      setForm((prev) => ({ ...prev, sourceBatchId: batchId }));
      return;
    }
    setForm((prev) => ({
      ...prev,
      sourceBatchId: match.batchId,
      title: prev.title || match.name,
      slug: prev.slug || generateSlug(match.name),
      description: prev.description || match.description,
      thumbnailUrl: match.thumbnailUrl || prev.thumbnailUrl,
      previewModelUrl: match.previewModelUrl || prev.previewModelUrl,
      markerImageUrl: match.markerImageUrl || prev.markerImageUrl,
      mindTargetUrl: match.mindTargetUrl || prev.mindTargetUrl,
      arConfigSnapshot: match.arConfigSnapshot || {}
    }));
  };

  const handleEditItem = (item) => {
    setErrorMsg('');
    setStatusMsg('');
    setForm({
      id: item.id,
      title: item.title || '',
      slug: item.slug || '',
      description: item.description || '',
      category: item.category || 'apparel',
      tags: Array.isArray(item.tags) ? item.tags.join(', ') : '',
      thumbnailUrl: item.thumbnailUrl || '',
      previewModelUrl: item.previewModelUrl || '',
      sourceBatchId: item.sourceBatchId || '',
      arConfigSnapshot: item.arConfigSnapshot || {},
      mindTargetUrl: item.mindTargetUrl || '',
      markerImageUrl: item.markerImageUrl || '',
      standardPriceDollars: String(((item.pricing?.standardLicenseCents || 4900) / 100).toFixed(2)),
      commercialPriceDollars: String(((item.pricing?.commercialLicenseCents || 14900) / 100).toFixed(2)),
      licenseTermsSummary: item.licenseTermsSummary || EMPTY_FORM.licenseTermsSummary,
      published: item.published !== false,
      featured: Boolean(item.featured)
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    if (!form.title.trim()) {
      setErrorMsg('Please enter a catalog item title.');
      return;
    }
    if (!form.sourceBatchId.trim()) {
      setErrorMsg('Please select or enter a Source AR Batch ID.');
      return;
    }

    setSaving(true);
    try {
      const saved = await saveCatalogItem(
        {
          id: form.id || undefined,
          title: form.title,
          slug: form.slug || generateSlug(form.title),
          description: form.description,
          category: form.category,
          tags: form.tags,
          thumbnailUrl: form.thumbnailUrl,
          previewModelUrl: form.previewModelUrl,
          sourceBatchId: form.sourceBatchId,
          arConfigSnapshot: form.arConfigSnapshot,
          mindTargetUrl: form.mindTargetUrl,
          markerImageUrl: form.markerImageUrl,
          pricing: {
            standardLicenseCents: Math.max(100, Math.round((parseFloat(form.standardPriceDollars) || 49) * 100)),
            commercialLicenseCents: Math.max(100, Math.round((parseFloat(form.commercialPriceDollars) || 149) * 100)),
            currency: 'USD'
          },
          licenseTermsSummary: form.licenseTermsSummary,
          published: form.published,
          featured: form.featured
        },
        currentUser?.uid || 'admin'
      );
      setStatusMsg(
        form.id
          ? `Updated "${saved.title}" in Client Portal Catalog.`
          : `Published "${saved.title}" to Client Portal Catalog.`
      );
      setForm(EMPTY_FORM);
      setShowPreview3D(false);
      await loadData();
    } catch (err) {
      console.error('[AdminArCatalog] save error:', err);
      setErrorMsg(err.message || 'Failed to save catalog item.');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublished = async (item) => {
    try {
      await toggleCatalogItemPublished(item.id, !item.published);
      setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, published: !it.published } : it)));
    } catch (err) {
      setErrorMsg(err.message || 'Unable to update publish status.');
    }
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`Remove "${item.title}" from the Client Portal AR Catalog?`)) return;
    try {
      await deleteCatalogItem(item.id);
      setItems((prev) => prev.filter((it) => it.id !== item.id));
      if (form.id === item.id) setForm(EMPTY_FORM);
    } catch (err) {
      setErrorMsg(err.message || 'Unable to delete catalog item.');
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-outline-variant/40 pb-6">
        <div>
          <span className="text-[11px] font-mono uppercase tracking-[0.25em] text-cyan-500 font-bold">
            Partner Portal Publisher
          </span>
          <h1 className="text-3xl font-bold tracking-tight mt-1">AR Collections Catalog</h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Publish saved AR scenes from StarWeAR Studio into the B2B Partner Portal with Standard &amp; Commercial licensing.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/portal/collections"
            target="_blank"
            rel="noopener noreferrer"
            className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 border border-slate-700"
          >
            <span className="material-symbols-outlined text-sm text-cyan-400">open_in_new</span>
            <span>Preview Portal Catalog</span>
          </Link>
        </div>
      </div>

      {statusMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-950/70 border border-emerald-500/40 text-emerald-200 text-xs font-medium flex items-center gap-2">
          <span className="material-symbols-outlined text-base text-emerald-400">check_circle</span>
          <span>{statusMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-950/70 border border-rose-500/40 text-rose-200 text-xs font-medium flex items-center gap-2">
          <span className="material-symbols-outlined text-base text-rose-400">error</span>
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Publisher Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-surface-container border border-outline-variant/50 p-6 space-y-5 shadow-sm"
      >
        <div className="flex items-center justify-between gap-2 border-b border-outline-variant/30 pb-3">
          <h2 className="text-base font-bold flex items-center gap-2">
            <span className="material-symbols-outlined text-cyan-500">publish</span>
            <span>{form.id ? `Edit Catalog Item: ${form.title}` : 'Publish AR Experience to Partner Portal'}</span>
          </h2>
          {form.id && (
            <button
              type="button"
              onClick={() => setForm(EMPTY_FORM)}
              className="text-xs text-on-surface-variant hover:text-on-background underline cursor-pointer"
            >
              Cancel Edit / New Item
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Existing Batch Selector */}
          <div className="space-y-1.5 md:col-span-2">
            <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
              1. Select Saved AR Batch / Scene (Auto-populates Assets &amp; AR Config)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={sourceBatches.some((b) => b.batchId === form.sourceBatchId) ? form.sourceBatchId : ''}
                onChange={(e) => handleSelectBatch(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-background border border-outline-variant text-sm focus:outline-none focus:border-cyan-500"
              >
                <option value="">Choose from saved Firestore batches ({sourceBatches.length})...</option>
                {sourceBatches.map((b) => (
                  <option key={b.batchId} value={b.batchId}>
                    {b.name} ({b.batchId})
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={form.sourceBatchId}
                onChange={(e) => setForm((prev) => ({ ...prev, sourceBatchId: e.target.value }))}
                placeholder="Or enter Batch ID manually"
                className="w-full px-3 py-2.5 rounded-xl bg-background border border-outline-variant text-sm font-mono focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
              Portal Display Title *
            </label>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  title: e.target.value,
                  slug: prev.id ? prev.slug : generateSlug(e.target.value)
                }))
              }
              placeholder="e.g. Cyber Chrome Wings AR Pack"
              className="w-full px-3 py-2.5 rounded-xl bg-background border border-outline-variant text-sm focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
              Category
            </label>
            <select
              value={form.category}
              onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-xl bg-background border border-outline-variant text-sm focus:outline-none focus:border-cyan-500"
            >
              {CATALOG_CATEGORIES.filter((c) => c.id !== 'all').map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5 md:col-span-2">
            <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
              Description
            </label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Describe the interactive 3D visuals, animations, triggers, and ideal print/apparel placement..."
              className="w-full px-3 py-2.5 rounded-xl bg-background border border-outline-variant text-sm focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
              Standard License Price (USD)
            </label>
            <input
              type="number"
              min="1"
              step="0.01"
              value={form.standardPriceDollars}
              onChange={(e) => setForm((prev) => ({ ...prev, standardPriceDollars: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-xl bg-background border border-outline-variant text-sm font-mono focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
              Commercial Brand License Price (USD)
            </label>
            <input
              type="number"
              min="1"
              step="0.01"
              value={form.commercialPriceDollars}
              onChange={(e) => setForm((prev) => ({ ...prev, commercialPriceDollars: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-xl bg-background border border-outline-variant text-sm font-mono focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
              Thumbnail URL
            </label>
            <input
              type="url"
              value={form.thumbnailUrl}
              onChange={(e) => setForm((prev) => ({ ...prev, thumbnailUrl: e.target.value }))}
              placeholder="https://..."
              className="w-full px-3 py-2.5 rounded-xl bg-background border border-outline-variant text-xs font-mono focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
              Preview GLB Model URL (Optional)
            </label>
            <input
              type="url"
              value={form.previewModelUrl}
              onChange={(e) => setForm((prev) => ({ ...prev, previewModelUrl: e.target.value }))}
              placeholder="https://... .glb"
              className="w-full px-3 py-2.5 rounded-xl bg-background border border-outline-variant text-xs font-mono focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
              Printable Marker Graphic URL
            </label>
            <input
              type="url"
              value={form.markerImageUrl}
              onChange={(e) => setForm((prev) => ({ ...prev, markerImageUrl: e.target.value }))}
              placeholder="https://..."
              className="w-full px-3 py-2.5 rounded-xl bg-background border border-outline-variant text-xs font-mono focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
              Tags (comma-separated)
            </label>
            <input
              type="text"
              value={form.tags}
              onChange={(e) => setForm((prev) => ({ ...prev, tags: e.target.value }))}
              placeholder="chrome, animated, interactive, streetwear"
              className="w-full px-3 py-2.5 rounded-xl bg-background border border-outline-variant text-sm focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="space-y-1.5 md:col-span-2">
            <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
              License Terms Summary
            </label>
            <input
              type="text"
              value={form.licenseTermsSummary}
              onChange={(e) => setForm((prev) => ({ ...prev, licenseTermsSummary: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-xl bg-background border border-outline-variant text-sm focus:outline-none focus:border-cyan-500"
            />
          </div>
        </div>

        {/* Toggles + 3D Preview Trigger */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-outline-variant/30">
          <div className="flex flex-wrap items-center gap-5">
            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={form.published}
                onChange={(e) => setForm((prev) => ({ ...prev, published: e.target.checked }))}
                className="w-4 h-4 accent-emerald-500"
              />
              <span>Published in Partner Portal</span>
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={form.featured}
                onChange={(e) => setForm((prev) => ({ ...prev, featured: e.target.checked }))}
                className="w-4 h-4 accent-amber-500"
              />
              <span>Featured Spotlight</span>
            </label>
            {(form.previewModelUrl || Object.keys(form.arConfigSnapshot || {}).length > 0) && (
              <button
                type="button"
                onClick={() => setShowPreview3D((p) => !p)}
                className="px-3 py-1.5 rounded-lg bg-indigo-600/15 hover:bg-indigo-600/25 border border-indigo-500/40 text-indigo-400 text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm">view_in_ar</span>
                <span>{showPreview3D ? 'Hide 3D Preview' : 'Test 3D Preview'}</span>
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shadow"
          >
            <span className="material-symbols-outlined text-sm">cloud_upload</span>
            <span>{saving ? 'Saving...' : form.id ? 'Update Catalog Item' : 'Publish to Catalog'}</span>
          </button>
        </div>

        {showPreview3D && (
          <div className="h-80 rounded-xl overflow-hidden border border-outline-variant/60 bg-[#0d1117]">
            <ProductViewer
              modelUrl={form.previewModelUrl}
              config={form.arConfigSnapshot}
              assetName={form.title || 'AR Preview'}
              assetId={form.sourceBatchId}
            />
          </div>
        )}
      </form>

      {/* Published Catalog Table */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-lg font-bold">Published &amp; Draft Catalog Items ({items.length})</h2>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by title, batch ID, or category..."
            className="w-full sm:w-72 px-3 py-2 rounded-xl bg-surface-container border border-outline-variant text-xs focus:outline-none focus:border-cyan-500"
          />
        </div>

        {loading ? (
          <div className="py-16 text-center text-sm text-on-surface-variant">Loading catalog items...</div>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-outline-variant p-12 text-center text-sm text-on-surface-variant">
            No AR catalog items published yet. Select a saved batch above to publish your first partner AR collection item.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredItems.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl bg-surface-container border border-outline-variant/50 overflow-hidden flex flex-col shadow-sm"
              >
                <div className="aspect-[16/10] bg-slate-950 relative overflow-hidden">
                  {item.thumbnailUrl ? (
                    <img src={item.thumbnailUrl} alt={item.title} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-600">
                      <span className="material-symbols-outlined text-4xl">view_in_ar</span>
                    </div>
                  )}
                  <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                        item.published
                          ? 'bg-emerald-500/90 text-slate-950'
                          : 'bg-slate-800/90 text-slate-300 border border-slate-600'
                      }`}
                    >
                      {item.published ? 'Published' : 'Draft'}
                    </span>
                    {item.featured && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-400 text-slate-950">
                        Featured
                      </span>
                    )}
                  </div>
                  <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/75 text-white text-[10px] font-mono">
                    {getCategoryLabel(item.category)}
                  </span>
                </div>

                <div className="p-4 flex-1 flex flex-col gap-3">
                  <div>
                    <h3 className="font-bold text-sm truncate">{item.title}</h3>
                    <p className="text-[11px] font-mono text-on-surface-variant truncate mt-0.5">
                      Batch: {item.sourceBatchId || '—'}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="p-2 rounded-lg bg-background border border-outline-variant/40">
                      <div className="text-[10px] uppercase text-on-surface-variant">Standard</div>
                      <div className="font-mono font-bold">
                        {formatCents(item.pricing?.standardLicenseCents, item.pricing?.currency)}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-background border border-outline-variant/40">
                      <div className="text-[10px] uppercase text-on-surface-variant">Commercial</div>
                      <div className="font-mono font-bold text-cyan-500">
                        {formatCents(item.pricing?.commercialLicenseCents, item.pricing?.currency)}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 mt-auto pt-2 border-t border-outline-variant/30">
                    <button
                      type="button"
                      onClick={() => handleEditItem(item)}
                      className="flex-1 py-1.5 rounded-lg bg-background hover:bg-surface-variant border border-outline-variant text-xs font-semibold cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTogglePublished(item)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        item.published
                          ? 'bg-amber-500/15 text-amber-500 hover:bg-amber-500/25'
                          : 'bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25'
                      }`}
                    >
                      {item.published ? 'Unpublish' : 'Publish'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item)}
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/15 cursor-pointer"
                      title="Delete catalog item"
                    >
                      <span className="material-symbols-outlined text-base">delete</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
