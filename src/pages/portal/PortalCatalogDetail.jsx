import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import ProductViewer from '../../components/ProductViewer';
import PortalCheckoutModal from '../../components/portal/PortalCheckoutModal';
import {
  formatCents,
  getCatalogItemById,
  getCategoryLabel,
  listClientEntitlements
} from '../../services/clientPortalService';

export default function PortalCatalogDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { currentUser } = useAuth();

  const [item, setItem] = useState(null);
  const [ownedEntitlement, setOwnedEntitlement] = useState(null);
  const [licenseTier, setLicenseTier] = useState('standard');
  const [loading, setLoading] = useState(true);
  const [checkoutOpen, setCheckoutOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        const [catalogItem, entitlements] = await Promise.all([
          getCatalogItemById(id),
          currentUser?.uid ? listClientEntitlements(currentUser.uid) : Promise.resolve([])
        ]);
        if (!cancelled) {
          setItem(catalogItem);
          const match = entitlements.find((e) => e.catalogItemId === id && e.status !== 'revoked');
          setOwnedEntitlement(match || null);
        }
      } catch (err) {
        console.error('[PortalCatalogDetail] load error:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [id, currentUser?.uid]);

  if (loading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-400">
        <div className="w-8 h-8 border-2 border-white/15 border-t-cyan-400 rounded-full animate-spin" />
        <span className="text-xs font-mono uppercase tracking-widest">Loading AR Experience...</span>
      </div>
    );
  }

  if (!item) {
    return (
      <div className="rounded-2xl bg-[#0b101c] border border-white/10 p-12 text-center space-y-4">
        <span className="material-symbols-outlined text-4xl text-slate-600">search_off</span>
        <h1 className="text-lg font-bold text-white">Catalog Item Not Found</h1>
        <Link
          to="/portal/collections"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 font-bold text-xs"
        >
          ← Back to AR Collections
        </Link>
      </div>
    );
  }

  const standardCents = item.pricing?.standardLicenseCents || 4900;
  const commercialCents = item.pricing?.commercialLicenseCents || 14900;
  const currency = item.pricing?.currency || 'USD';
  const activePriceCents = licenseTier === 'commercial' ? commercialCents : standardCents;

  const handleOpenPurchase = () => {
    if (!currentUser) {
      navigate('/portal/login', { state: { from: { pathname: `/portal/collections/${item.id}` } } });
      return;
    }
    setCheckoutOpen(true);
  };

  return (
    <div className="space-y-6">
      <Link
        to="/portal/collections"
        className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-400 hover:text-white uppercase tracking-wider"
      >
        <span className="material-symbols-outlined text-sm">arrow_back</span>
        <span>Back to AR Collections</span>
      </Link>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Live Interactive 3D Preview via existing ProductViewer */}
        <div className="lg:col-span-7 space-y-3">
          <div className="rounded-2xl overflow-hidden border border-white/10 bg-[#0d1117] h-[420px] sm:h-[500px] relative shadow-2xl">
            <ProductViewer
              modelUrl={item.previewModelUrl || item.arConfigSnapshot?.gltf_url || item.arConfigSnapshot?.modelUrl || ''}
              config={item.arConfigSnapshot || {}}
              assetName={item.title}
              assetId={item.sourceBatchId || item.id}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-400 px-1">
            <span>Drag to orbit • Scroll to zoom • Click interactive 3D elements to test triggers</span>
            {item.markerImageUrl && (
              <span className="text-emerald-400 font-mono flex items-center gap-1">
                <span className="material-symbols-outlined text-xs">verified</span>
                Includes Printable Marker
              </span>
            )}
          </div>
        </div>

        {/* Right: License Selector & Purchase Box */}
        <div className="lg:col-span-5 rounded-2xl bg-[#0b101c] border border-white/10 p-6 space-y-5 shadow-xl">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/30 text-cyan-300 text-[10px] font-mono font-bold uppercase">
                {getCategoryLabel(item.category)}
              </span>
              {item.featured && (
                <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase">
                  Featured
                </span>
              )}
            </div>
            <h1 className="text-2xl font-black tracking-tight text-white">{item.title}</h1>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              {item.description || 'Interactive spatial WebAR experience engineered by StarWeAR Studio.'}
            </p>
          </div>

          {Array.isArray(item.tags) && item.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {item.tags.map((tag) => (
                <span
                  key={tag}
                  className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-slate-300"
                >
                  #{tag}
                </span>
              ))}
            </div>
          )}

          {ownedEntitlement ? (
            <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-500/40 space-y-3">
              <div className="flex items-center gap-2 text-emerald-300 font-bold text-sm">
                <span className="material-symbols-outlined text-lg">check_circle</span>
                <span>Owned — Active {(ownedEntitlement.licenseTier || 'standard').toUpperCase()} License</span>
              </div>
              <p className="text-xs text-emerald-100/75">
                This AR experience is ready in your personal AR Library with downloadable QR codes, marker graphics, and share links.
              </p>
              <Link
                to="/portal/library"
                className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
              >
                <span className="material-symbols-outlined text-base">collections_bookmark</span>
                <span>Owned — View in AR Library</span>
              </Link>
            </div>
          ) : (
            <>
              {/* License Tier Selector */}
              <div className="space-y-2.5">
                <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                  Select License Tier
                </div>

                <button
                  type="button"
                  onClick={() => setLicenseTier('standard')}
                  className={`w-full p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                    licenseTier === 'standard'
                      ? 'bg-cyan-500/10 border-cyan-400 ring-1 ring-cyan-400/40'
                      : 'bg-black/40 border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-white">Standard License</span>
                    <span className="text-base font-mono font-black text-white">
                      {formatCents(standardCents, currency)}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Ideal for single studio campaigns, portfolio showcases, limited edition drops, and personal brand releases.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setLicenseTier('commercial')}
                  className={`w-full p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                    licenseTier === 'commercial'
                      ? 'bg-indigo-500/15 border-indigo-400 ring-1 ring-indigo-400/40'
                      : 'bg-black/40 border-white/10 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-white">Commercial Brand License</span>
                      <span className="px-1.5 py-0.5 rounded bg-indigo-500/30 text-indigo-200 text-[9px] font-mono uppercase font-bold">
                        Agency / Pro
                      </span>
                    </div>
                    <span className="text-base font-mono font-black text-cyan-300">
                      {formatCents(commercialCents, currency)}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Full commercial distribution rights across mass-produced apparel, retail packaging, print runs, and client agency deliverables.
                  </p>
                </button>
              </div>

              {item.licenseTermsSummary && (
                <div className="p-3 rounded-xl bg-black/40 border border-white/5 text-[11px] text-slate-400 leading-relaxed">
                  <strong className="text-slate-300">License Summary:</strong> {item.licenseTermsSummary}
                </div>
              )}

              <button
                type="button"
                onClick={handleOpenPurchase}
                className="w-full py-3.5 rounded-xl bg-gradient-to-r from-cyan-400 to-indigo-500 hover:from-cyan-300 hover:to-indigo-400 text-slate-950 font-black text-xs uppercase tracking-[0.16em] flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-cyan-500/20"
              >
                <span className="material-symbols-outlined text-base">shopping_cart_checkout</span>
                <span>
                  {currentUser
                    ? `Purchase (${formatCents(activePriceCents, currency)}) & Add to Library`
                    : 'Sign In to Purchase License'}
                </span>
              </button>
            </>
          )}

          {/* Included Deliverables */}
          <div className="pt-3 border-t border-white/10 space-y-1.5 text-xs text-slate-300">
            <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500 mb-1">
              Instant Library Deliverables
            </div>
            {[
              'Hosted Live WebAR Experience URL (no app download required)',
              'Print-ready PNG & Vector SVG QR Code generator',
              'Downloadable Target / Marker artwork asset',
              'Custom campaign / project labeling for agency organization'
            ].map((feat) => (
              <div key={feat} className="flex items-center gap-2 text-[11px] text-slate-300">
                <span className="material-symbols-outlined text-sm text-cyan-400">check</span>
                <span>{feat}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Checkout Modal */}
      {checkoutOpen && (
        <PortalCheckoutModal
          item={item}
          licenseTier={licenseTier}
          onClose={() => setCheckoutOpen(false)}
          onFulfilled={(entitlement) => {
            setOwnedEntitlement(entitlement);
            setCheckoutOpen(false);
          }}
        />
      )}
    </div>
  );
}
