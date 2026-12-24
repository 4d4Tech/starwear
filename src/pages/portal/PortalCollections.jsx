import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  CATALOG_CATEGORIES,
  formatCents,
  getCategoryLabel,
  listClientEntitlements,
  listPublishedCatalogItems
} from '../../services/clientPortalService';

export default function PortalCollections() {
  const { currentUser } = useAuth();
  const [items, setItems] = useState([]);
  const [ownedCatalogIds, setOwnedCatalogIds] = useState(new Set());
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        const [catalog, entitlements] = await Promise.all([
          listPublishedCatalogItems(),
          currentUser?.uid ? listClientEntitlements(currentUser.uid) : Promise.resolve([])
        ]);
        if (!cancelled) {
          setItems(catalog);
          setOwnedCatalogIds(
            new Set(
              entitlements
                .filter((e) => e.status !== 'revoked')
                .map((e) => e.catalogItemId)
                .filter(Boolean)
            )
          );
        }
      } catch (err) {
        console.warn('[PortalCollections] load error:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [currentUser?.uid]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      const inTitle = String(item.title || '').toLowerCase().includes(q);
      const inDesc = String(item.description || '').toLowerCase().includes(q);
      const inTags = Array.isArray(item.tags) && item.tags.some((t) => String(t).toLowerCase().includes(q));
      return inTitle || inDesc || inTags;
    });
  }, [items, category, search]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <span className="text-[10px] font-mono uppercase tracking-[0.25em] text-cyan-400 font-bold">
            Curated B2B Spatial Catalog
          </span>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
            StarWeAR AR Collections
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 max-w-2xl">
            Inspect live 3D interactive previews, select Standard or Commercial Brand rights, and deploy straight to apparel, packaging, posters, and campaigns.
          </p>
        </div>

        <div className="relative w-full md:w-80">
          <span className="material-symbols-outlined text-slate-500 text-lg absolute left-3 top-1/2 -translate-y-1/2">
            search
          </span>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search AR collections, tags..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#0b101c] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
          />
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {CATALOG_CATEGORIES.map((cat) => {
          const active = category === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`shrink-0 px-3.5 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5 border transition-all cursor-pointer ${
                active
                  ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200 shadow-sm'
                  : 'bg-[#0b101c] border-white/10 text-slate-400 hover:text-white hover:border-white/25'
              }`}
            >
              <span className="material-symbols-outlined text-sm">{cat.icon}</span>
              <span>{cat.label}</span>
            </button>
          );
        })}
      </div>

      {/* Grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="rounded-2xl bg-[#0b101c] border border-white/10 overflow-hidden animate-pulse h-80"
            />
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-2xl bg-[#0b101c] border border-dashed border-white/15 p-12 text-center space-y-2">
          <span className="material-symbols-outlined text-4xl text-slate-600">view_in_ar</span>
          <h3 className="text-sm font-bold text-slate-200">No AR Experiences Found</h3>
          <p className="text-xs text-slate-500">
            {items.length === 0
              ? 'New curated StarWeAR collections are being published soon.'
              : 'Try adjusting your search query or category filter.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredItems.map((item) => {
            const isOwned = ownedCatalogIds.has(item.id);
            const startingPrice = formatCents(
              item.pricing?.standardLicenseCents || 4900,
              item.pricing?.currency || 'USD'
            );

            return (
              <Link
                key={item.id}
                to={`/portal/collections/${item.id}`}
                className="group rounded-2xl bg-[#0b101c] border border-white/10 hover:border-cyan-400/50 overflow-hidden flex flex-col transition-all duration-300 hover:-translate-y-0.5 shadow-lg hover:shadow-cyan-500/10"
              >
                <div className="aspect-[16/10] bg-gradient-to-br from-slate-900 to-black relative overflow-hidden">
                  {item.thumbnailUrl ? (
                    <img
                      src={item.thumbnailUrl}
                      alt={item.title}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-slate-600 gap-1">
                      <span className="material-symbols-outlined text-4xl text-cyan-400/70">view_in_ar</span>
                      <span className="text-[10px] font-mono uppercase tracking-widest">Interactive 3D AR</span>
                    </div>
                  )}

                  <div className="absolute top-3 left-3 flex items-center gap-1.5">
                    <span className="px-2.5 py-0.5 rounded-full bg-black/75 backdrop-blur-md border border-white/15 text-[10px] font-mono font-bold uppercase text-cyan-300">
                      {getCategoryLabel(item.category)}
                    </span>
                    {item.featured && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase">
                        Featured
                      </span>
                    )}
                  </div>

                  {isOwned && (
                    <span className="absolute top-3 right-3 px-2.5 py-0.5 rounded-full bg-emerald-500 text-slate-950 text-[10px] font-black uppercase flex items-center gap-1 shadow">
                      <span className="material-symbols-outlined text-xs">check_circle</span>
                      <span>Owned</span>
                    </span>
                  )}
                </div>

                <div className="p-4 flex-1 flex flex-col gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-white group-hover:text-cyan-300 transition-colors truncate">
                      {item.title}
                    </h3>
                    <p className="text-xs text-slate-400 line-clamp-2 mt-1 leading-relaxed">
                      {item.description || 'Interactive spatial WebAR asset ready for marker & QR deployment.'}
                    </p>
                  </div>

                  {Array.isArray(item.tags) && item.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {item.tags.slice(0, 4).map((tag) => (
                        <span
                          key={tag}
                          className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-white/5 text-slate-400 border border-white/5"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="mt-auto pt-3 border-t border-white/10 flex items-center justify-between">
                    <div>
                      <div className="text-[9px] font-mono uppercase text-slate-500">Licenses from</div>
                      <div className="text-sm font-mono font-black text-white">{startingPrice}</div>
                    </div>
                    <span className="px-3 py-1.5 rounded-lg bg-white/5 group-hover:bg-cyan-500 group-hover:text-slate-950 text-xs font-bold text-cyan-300 transition-colors flex items-center gap-1">
                      <span>{isOwned ? 'View Details' : 'Preview & License'}</span>
                      <span className="material-symbols-outlined text-xs">arrow_forward</span>
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
