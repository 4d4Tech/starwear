import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  formatCents,
  formatTimestampDate,
  getBusinessTypeLabel,
  listClientEntitlements,
  listClientOrders
} from '../../services/clientPortalService';

export default function PortalDashboard() {
  const { currentUser, clientProfile, isAdmin, isSuperAdmin } = useAuth();
  const [entitlements, setEntitlements] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!currentUser?.uid) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const [entList, ordList] = await Promise.all([
          listClientEntitlements(currentUser.uid),
          listClientOrders(currentUser.uid)
        ]);
        if (!cancelled) {
          setEntitlements(entList);
          setOrders(ordList);
        }
      } catch (err) {
        console.warn('[PortalDashboard] load notice:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [currentUser?.uid]);

  const activeLicensesCount = entitlements.filter((e) => e.status !== 'revoked').length;
  const studioEnabled = Boolean(clientProfile?.features?.studioAccess === true || isAdmin || isSuperAdmin);
  const companyName = clientProfile?.companyName || currentUser?.displayName || 'Partner Studio';
  const businessLabel = clientProfile?.businessType
    ? getBusinessTypeLabel(clientProfile.businessType)
    : isAdmin || isSuperAdmin
      ? 'StarWeAR Admin Preview'
      : 'Verified Partner';

  return (
    <div className="space-y-8">
      {/* Welcome Banner */}
      <div className="rounded-3xl bg-gradient-to-br from-[#0e172a] via-[#0b101d] to-[#0a1a24] border border-white/10 p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-2xl">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-400/30 text-cyan-300 text-[10px] font-mono uppercase tracking-[0.2em] font-bold">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
            <span>{businessLabel}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
            Welcome back, {companyName}
          </h1>
          <p className="text-sm text-slate-400 max-w-xl">
            License curated StarWeAR spatial experiences, download print-ready markers &amp; QR codes, and deploy live WebAR directly into your campaigns.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <Link
            to="/portal/collections"
            className="px-5 py-3 rounded-xl bg-gradient-to-r from-cyan-400 to-indigo-500 hover:from-cyan-300 hover:to-indigo-400 text-slate-950 font-black text-xs uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-cyan-500/20"
          >
            <span className="material-symbols-outlined text-base">view_in_ar</span>
            <span>Browse AR Collections</span>
          </Link>
          <Link
            to="/portal/library"
            className="px-5 py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-white font-bold text-xs uppercase tracking-wider flex items-center gap-2"
          >
            <span className="material-symbols-outlined text-base text-cyan-400">collections_bookmark</span>
            <span>My AR Library</span>
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-[#0b101c] border border-white/10 p-5 space-y-2">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-mono uppercase tracking-wider">Owned AR Experiences</span>
            <span className="material-symbols-outlined text-cyan-400">view_in_ar</span>
          </div>
          <div className="text-3xl font-black text-white font-mono">
            {loading ? '—' : entitlements.length}
          </div>
          <p className="text-[11px] text-slate-500">Ready for instant QR &amp; marker deployment</p>
        </div>

        <div className="rounded-2xl bg-[#0b101c] border border-white/10 p-5 space-y-2">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-mono uppercase tracking-wider">Active Licenses</span>
            <span className="material-symbols-outlined text-emerald-400">verified</span>
          </div>
          <div className="text-3xl font-black text-emerald-300 font-mono">
            {loading ? '—' : activeLicensesCount}
          </div>
          <p className="text-[11px] text-slate-500">Standard &amp; Commercial rights active</p>
        </div>

        <div className="rounded-2xl bg-[#0b101c] border border-white/10 p-5 space-y-2">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-mono uppercase tracking-wider">Recent Orders</span>
            <span className="material-symbols-outlined text-indigo-400">receipt_long</span>
          </div>
          <div className="text-3xl font-black text-white font-mono">
            {loading ? '—' : orders.length}
          </div>
          <Link to="/portal/account" className="text-[11px] text-cyan-400 hover:text-cyan-300 inline-block">
            View receipts &amp; billing →
          </Link>
        </div>
      </div>

      {/* StarWeAR Studio 44 (Creator Access) — Forward-Compatible Coming Soon Card */}
      <div className="rounded-2xl bg-gradient-to-r from-indigo-950/60 via-[#0d1222] to-fuchsia-950/40 border border-indigo-500/35 p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-400/40 text-indigo-200 text-[10px] font-mono uppercase tracking-widest font-bold">
              {studioEnabled ? 'Beta Access Enabled' : 'Private Admin Beta • Coming Soon'}
            </span>
          </div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <span className="material-symbols-outlined text-indigo-400">auto_awesome</span>
            <span>StarWeAR Studio 44 (Creator Access)</span>
          </h2>
          <p className="text-xs text-slate-300/90 max-w-2xl leading-relaxed">
            Self-serve 3D scene authoring, rigging, animation timelines, and interactive trigger building are currently in private StarWeAR studio beta and will unlock for select creative partners in an upcoming release.
          </p>
        </div>

        {studioEnabled && (isAdmin || isSuperAdmin) ? (
          <Link
            to="/ar-test"
            target="_blank"
            rel="noopener noreferrer"
            className="px-4 py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white font-bold text-xs uppercase tracking-wider shrink-0 flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-sm">open_in_new</span>
            <span>Launch Studio</span>
          </Link>
        ) : (
          <div className="px-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-slate-300 text-xs font-mono shrink-0 flex items-center gap-2">
            <span className="material-symbols-outlined text-sm text-indigo-300">lock_clock</span>
            <span>Partner Beta Queue</span>
          </div>
        )}
      </div>

      {/* Recent AR Library & Recent Orders Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-[#0b101c] border border-white/10 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wider text-white">
              Recent AR Library Items
            </h2>
            <Link to="/portal/library" className="text-xs text-cyan-400 hover:text-cyan-300 font-semibold">
              Open Library →
            </Link>
          </div>
          {loading ? (
            <div className="py-8 text-center text-xs text-slate-500">Loading library...</div>
          ) : entitlements.length === 0 ? (
            <div className="py-8 text-center space-y-3 border border-dashed border-white/10 rounded-xl">
              <p className="text-xs text-slate-400">You haven&apos;t licensed any AR experiences yet.</p>
              <Link
                to="/portal/collections"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-cyan-500/15 border border-cyan-400/35 text-cyan-300 text-xs font-bold hover:bg-cyan-500/25"
              >
                <span className="material-symbols-outlined text-sm">explore</span>
                <span>Explore AR Collections</span>
              </Link>
            </div>
          ) : (
            <div className="space-y-2.5">
              {entitlements.slice(0, 4).map((ent) => (
                <Link
                  key={ent.id}
                  to="/portal/library"
                  className="flex items-center gap-3 p-2.5 rounded-xl bg-black/40 hover:bg-white/5 border border-white/5 transition-colors"
                >
                  <div className="w-12 h-12 rounded-lg bg-slate-900 overflow-hidden shrink-0 flex items-center justify-center">
                    {ent.thumbnailUrl ? (
                      <img src={ent.thumbnailUrl} alt={ent.title} className="w-full h-full object-cover" />
                    ) : (
                      <span className="material-symbols-outlined text-cyan-400">view_in_ar</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-white truncate">{ent.title}</div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {ent.brandLabel ? `Campaign: ${ent.brandLabel}` : `Licensed ${formatTimestampDate(ent.purchasedAt)}`}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-bold uppercase ${
                      ent.licenseTier === 'commercial'
                        ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-400/30'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {ent.licenseTier || 'standard'}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-[#0b101c] border border-white/10 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wider text-white">Recent Orders</h2>
            <Link to="/portal/account" className="text-xs text-cyan-400 hover:text-cyan-300 font-semibold">
              All Orders →
            </Link>
          </div>
          {loading ? (
            <div className="py-8 text-center text-xs text-slate-500">Loading orders...</div>
          ) : orders.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-white/10 rounded-xl">
              No AR license orders yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {orders.slice(0, 4).map((ord) => (
                <div
                  key={ord.id}
                  className="p-3 rounded-xl bg-black/40 border border-white/5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">
                      {ord.items?.[0]?.title || 'AR Experience License'}
                    </div>
                    <div className="text-[10px] font-mono text-slate-400">
                      {formatTimestampDate(ord.createdAt)} • {(ord.paymentProvider || 'stripe').toUpperCase()}
                      {ord.paymentEnvironment === 'sandbox' ? ' (SANDBOX)' : ''}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-mono font-bold text-emerald-300">
                      {formatCents(ord.totalCents, ord.currency)}
                    </div>
                    <span className="text-[9px] font-mono uppercase text-emerald-400">{ord.status || 'paid'}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
