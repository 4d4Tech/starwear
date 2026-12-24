import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import { useAuth } from '../../context/AuthContext';
import ProductViewer from '../../components/ProductViewer';
import {
  formatTimestampDate,
  getEntitlementArUrl,
  listClientEntitlements,
  updateEntitlementBrandLabel
} from '../../services/clientPortalService';

export default function PortalARLibrary() {
  const { currentUser } = useAuth();
  const [entitlements, setEntitlements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [tierFilter, setTierFilter] = useState('all');

  const [previewItem, setPreviewItem] = useState(null);
  const [qrModalItem, setQrModalItem] = useState(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [qrSvgMarkup, setQrSvgMarkup] = useState('');
  const [copiedId, setCopiedId] = useState('');

  const [editingLabelId, setEditingLabelId] = useState(null);
  const [labelDraft, setLabelDraft] = useState('');
  const [savingLabelId, setSavingLabelId] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!currentUser?.uid) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const list = await listClientEntitlements(currentUser.uid);
        if (!cancelled) setEntitlements(list);
      } catch (err) {
        console.error('[PortalARLibrary] load error:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [currentUser?.uid]);

  // Generate high-res PNG + print-ready Vector SVG whenever QR modal opens
  useEffect(() => {
    if (!qrModalItem) {
      setQrDataUrl('');
      setQrSvgMarkup('');
      return;
    }
    let cancelled = false;
    const arUrl = getEntitlementArUrl(qrModalItem);

    const buildQr = async () => {
      try {
        const [pngUrl, svgText] = await Promise.all([
          QRCode.toDataURL(arUrl, {
            width: 1024,
            margin: 2,
            color: { dark: '#090d16', light: '#ffffff' }
          }),
          QRCode.toString(arUrl, {
            type: 'svg',
            margin: 2,
            color: { dark: '#090d16', light: '#ffffff' }
          })
        ]);
        if (!cancelled) {
          setQrDataUrl(pngUrl);
          setQrSvgMarkup(svgText);
        }
      } catch (err) {
        console.error('[PortalARLibrary] QR generation error:', err);
      }
    };
    buildQr();
    return () => {
      cancelled = true;
    };
  }, [qrModalItem]);

  const filteredEntitlements = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entitlements.filter((ent) => {
      if (tierFilter !== 'all' && (ent.licenseTier || 'standard') !== tierFilter) return false;
      if (!q) return true;
      return (
        String(ent.title || '').toLowerCase().includes(q) ||
        String(ent.brandLabel || '').toLowerCase().includes(q) ||
        String(ent.sourceBatchId || '').toLowerCase().includes(q)
      );
    });
  }, [entitlements, search, tierFilter]);

  const handleCopyShareLink = async (ent) => {
    const url = getEntitlementArUrl(ent);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(ent.id);
      setTimeout(() => setCopiedId(''), 2200);
    } catch {
      window.prompt('Copy Live AR Experience URL:', url);
    }
  };

  const handleSaveBrandLabel = async (entId) => {
    setSavingLabelId(entId);
    try {
      const saved = await updateEntitlementBrandLabel(entId, labelDraft);
      setEntitlements((prev) =>
        prev.map((e) => (e.id === entId ? { ...e, brandLabel: saved } : e))
      );
      setEditingLabelId(null);
    } catch (err) {
      console.error('[PortalARLibrary] updateBrandLabel error:', err);
      alert(err?.message || 'Unable to save campaign label.');
    } finally {
      setSavingLabelId(null);
    }
  };

  const handleDownloadQrPng = () => {
    if (!qrDataUrl || !qrModalItem) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `${qrModalItem.launchSlug || qrModalItem.id}-qr.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleDownloadQrSvg = () => {
    if (!qrSvgMarkup || !qrModalItem) return;
    const blob = new Blob([qrSvgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${qrModalItem.launchSlug || qrModalItem.id}-qr.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const handleDownloadMarkerImage = async (ent) => {
    if (!ent?.markerImageUrl) return;
    const fileName = `${ent.launchSlug || ent.id}-marker.png`;
    try {
      const resp = await fetch(ent.markerImageUrl);
      if (!resp.ok) throw new Error('Direct fetch blocked');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch {
      window.open(ent.markerImageUrl, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <span className="text-[10px] font-mono uppercase tracking-[0.25em] text-cyan-400 font-bold">
            Licensed Assets &amp; Distribution
          </span>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">My AR Library</h1>
          <p className="text-xs sm:text-sm text-slate-400 max-w-2xl">
            Launch live WebAR, download high-resolution PNG/SVG QR codes &amp; target artwork, and organize assets by client campaign.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <span className="material-symbols-outlined text-slate-500 text-lg absolute left-3 top-1/2 -translate-y-1/2">
              search
            </span>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title or campaign label..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#0b101c] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
          </div>
          <select
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[#0b101c] border border-white/10 text-xs text-slate-200 focus:outline-none focus:border-cyan-400"
          >
            <option value="all">All Licenses</option>
            <option value="standard">Standard</option>
            <option value="commercial">Commercial</option>
          </select>
        </div>
      </div>

      {/* Entitlement Cards */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="rounded-2xl bg-[#0b101c] border border-white/10 h-64 animate-pulse"
            />
          ))}
        </div>
      ) : filteredEntitlements.length === 0 ? (
        <div className="rounded-2xl bg-[#0b101c] border border-dashed border-white/15 p-12 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-cyan-500/10 border border-cyan-400/30 flex items-center justify-center text-cyan-400">
            <span className="material-symbols-outlined text-3xl">collections_bookmark</span>
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-bold text-white">
              {entitlements.length === 0 ? 'Your AR Library is Empty' : 'No Matching Library Items'}
            </h2>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              {entitlements.length === 0
                ? 'Browse StarWeAR AR Collections to license interactive 3D spatial experiences for your brand or clients.'
                : 'Try clearing your search or license filter.'}
            </p>
          </div>
          {entitlements.length === 0 && (
            <Link
              to="/portal/collections"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 to-indigo-500 text-slate-950 font-black text-xs uppercase tracking-wider"
            >
              <span className="material-symbols-outlined text-base">view_in_ar</span>
              <span>Browse AR Collections</span>
            </Link>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredEntitlements.map((ent) => {
            const arUrl = getEntitlementArUrl(ent);
            const isCommercial = ent.licenseTier === 'commercial';
            const isEditingLabel = editingLabelId === ent.id;

            return (
              <div
                key={ent.id}
                className="rounded-2xl bg-[#0b101c] border border-white/10 overflow-hidden flex flex-col shadow-xl"
              >
                <div className="flex flex-col sm:flex-row gap-4 p-4">
                  {/* Thumbnail */}
                  <div className="sm:w-36 aspect-[16/10] sm:aspect-square rounded-xl bg-slate-950 border border-white/10 overflow-hidden shrink-0 relative">
                    {ent.thumbnailUrl ? (
                      <img src={ent.thumbnailUrl} alt={ent.title} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-cyan-400/70">
                        <span className="material-symbols-outlined text-4xl">view_in_ar</span>
                      </div>
                    )}
                    <span
                      className={`absolute top-2 left-2 px-2 py-0.5 rounded-full text-[9px] font-mono font-black uppercase ${
                        isCommercial
                          ? 'bg-cyan-400 text-slate-950'
                          : 'bg-slate-900/90 text-slate-200 border border-white/15'
                      }`}
                    >
                      {isCommercial ? 'Commercial' : 'Standard'}
                    </span>
                  </div>

                  {/* Metadata + Inline Brand Label */}
                  <div className="flex-1 min-w-0 space-y-2.5">
                    <div>
                      <h3 className="text-base font-bold text-white truncate">{ent.title}</h3>
                      <div className="text-[11px] font-mono text-slate-400 flex items-center gap-2 mt-0.5">
                        <span>Licensed {formatTimestampDate(ent.purchasedAt)}</span>
                        <span>•</span>
                        <span className="text-emerald-400 uppercase">{ent.status || 'active'}</span>
                      </div>
                    </div>

                    {/* Editable Project / Campaign Label */}
                    <div className="p-2.5 rounded-xl bg-black/40 border border-white/10">
                      <div className="text-[9px] font-mono uppercase tracking-wider text-slate-500 mb-1">
                        Project / Campaign Label
                      </div>
                      {isEditingLabel ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            maxLength={120}
                            value={labelDraft}
                            onChange={(e) => setLabelDraft(e.target.value)}
                            placeholder="e.g. Fall 2026 Hoodie Drop"
                            className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-slate-950 border border-cyan-400 text-xs text-white focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={savingLabelId === ent.id}
                            onClick={() => handleSaveBrandLabel(ent.id)}
                            className="px-2.5 py-1 rounded-lg bg-cyan-500 text-slate-950 text-[10px] font-bold cursor-pointer"
                          >
                            {savingLabelId === ent.id ? '...' : 'Save'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingLabelId(null)}
                            className="px-2 py-1 rounded-lg bg-white/5 text-slate-400 text-[10px] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-slate-200 truncate">
                            {ent.brandLabel || (
                              <span className="text-slate-500 italic">Add client or campaign nickname...</span>
                            )}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingLabelId(ent.id);
                              setLabelDraft(ent.brandLabel || '');
                            }}
                            className="text-[10px] text-cyan-400 hover:text-cyan-300 font-semibold flex items-center gap-0.5 shrink-0 cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-xs">edit</span>
                            <span>Edit</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Action Grid */}
                <div className="px-4 pb-4 pt-2 border-t border-white/10 grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewItem(ent)}
                    className="py-2 px-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-sm text-indigo-400">3d_rotation</span>
                    <span>3D Preview</span>
                  </button>

                  <a
                    href={arUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-2 px-2.5 rounded-xl bg-gradient-to-r from-cyan-500/20 to-emerald-500/20 hover:from-cyan-500/35 hover:to-emerald-500/35 border border-cyan-400/40 text-xs font-bold text-cyan-200 flex items-center justify-center gap-1.5"
                  >
                    <span className="material-symbols-outlined text-sm">view_in_ar</span>
                    <span>Launch AR</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => setQrModalItem(ent)}
                    className="py-2 px-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-sm text-cyan-400">qr_code_2</span>
                    <span>QR Code</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCopyShareLink(ent)}
                    className="py-2 px-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-sm text-emerald-400">
                      {copiedId === ent.id ? 'check' : 'link'}
                    </span>
                    <span>{copiedId === ent.id ? 'Copied!' : 'Copy Link'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={!ent.markerImageUrl}
                    onClick={() => handleDownloadMarkerImage(ent)}
                    className="col-span-2 py-2 px-2.5 rounded-xl bg-white/5 hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed border border-white/10 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                    title={
                      ent.markerImageUrl
                        ? 'Download printable target graphic to place on apparel, posters, or packaging'
                        : 'No marker image attached to this asset'
                    }
                  >
                    <span className="material-symbols-outlined text-sm text-amber-400">download</span>
                    <span>{ent.markerImageUrl ? 'Download Marker Graphic' : 'No Marker Graphic'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Interactive 3D Preview Modal */}
      {previewItem && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-4xl rounded-2xl bg-[#0b101c] border border-white/15 overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 bg-black/50 border-b border-white/10 flex items-center justify-between">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-widest text-cyan-400">
                  Interactive 3D Preview
                </div>
                <h3 className="text-sm font-bold text-white">{previewItem.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
              >
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>
            <div className="h-[520px] bg-[#0d1117]">
              <ProductViewer
                modelUrl={
                  previewItem.previewModelUrl ||
                  previewItem.arConfigSnapshot?.gltf_url ||
                  previewItem.arConfigSnapshot?.modelUrl ||
                  ''
                }
                config={previewItem.arConfigSnapshot || {}}
                assetName={previewItem.title}
                assetId={previewItem.sourceBatchId || previewItem.id}
              />
            </div>
          </div>
        </div>
      )}

      {/* QR Code Generator & Download Modal (PNG & Vector SVG) */}
      {qrModalItem && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#0b101c] border border-white/15 overflow-hidden shadow-2xl">
            <div className="px-5 py-4 bg-black/50 border-b border-white/10 flex items-center justify-between">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-widest text-cyan-400">
                  Print-Ready AR QR Code
                </div>
                <h3 className="text-sm font-bold text-white truncate">{qrModalItem.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setQrModalItem(null)}
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
              >
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>

            <div className="p-6 space-y-5 text-center">
              <div className="w-60 h-60 mx-auto rounded-2xl bg-white p-3 shadow-xl flex items-center justify-center">
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt="AR Experience QR Code" className="w-full h-full object-contain" />
                ) : (
                  <div className="w-8 h-8 border-2 border-slate-300 border-t-slate-900 rounded-full animate-spin" />
                )}
              </div>

              <div className="p-2.5 rounded-xl bg-black/50 border border-white/10 text-[10px] font-mono text-slate-300 break-all">
                {getEntitlementArUrl(qrModalItem)}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={!qrDataUrl}
                  onClick={handleDownloadQrPng}
                  className="py-2.5 px-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-sm">download</span>
                  <span>Download PNG</span>
                </button>
                <button
                  type="button"
                  disabled={!qrSvgMarkup}
                  onClick={handleDownloadQrSvg}
                  className="py-2.5 px-3 rounded-xl bg-indigo-500 hover:bg-indigo-400 disabled:opacity-40 text-white font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-sm">polyline</span>
                  <span>Download SVG</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
