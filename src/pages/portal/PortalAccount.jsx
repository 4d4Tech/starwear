import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  BUSINESS_TYPES,
  formatCents,
  formatTimestampDate,
  listClientOrders,
  updateClientAccountProfile
} from '../../services/clientPortalService';

export default function PortalAccount() {
  const { currentUser, clientProfile, refreshClientProfile, isAdmin, isSuperAdmin } = useAuth();

  const [displayName, setDisplayName] = useState(clientProfile?.displayName || currentUser?.displayName || '');
  const [companyName, setCompanyName] = useState(clientProfile?.companyName || '');
  const [businessType, setBusinessType] = useState(clientProfile?.businessType || 'graphic_design');
  const [website, setWebsite] = useState(clientProfile?.website || '');

  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [orders, setOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(true);

  useEffect(() => {
    if (clientProfile) {
      setDisplayName(clientProfile.displayName || currentUser?.displayName || '');
      setCompanyName(clientProfile.companyName || '');
      setBusinessType(clientProfile.businessType || 'graphic_design');
      setWebsite(clientProfile.website || '');
    }
  }, [clientProfile, currentUser?.displayName]);

  useEffect(() => {
    let cancelled = false;
    const loadOrders = async () => {
      if (!currentUser?.uid) {
        setLoadingOrders(false);
        return;
      }
      setLoadingOrders(true);
      try {
        const list = await listClientOrders(currentUser.uid);
        if (!cancelled) setOrders(list);
      } catch (err) {
        console.warn('[PortalAccount] loadOrders error:', err);
      } finally {
        if (!cancelled) setLoadingOrders(false);
      }
    };
    loadOrders();
    return () => {
      cancelled = true;
    };
  }, [currentUser?.uid]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!currentUser?.uid) return;
    setErrorMsg('');
    setSaveMsg('');
    setSaving(true);
    try {
      await updateClientAccountProfile(currentUser.uid, {
        displayName,
        companyName,
        businessType,
        website
      });
      await refreshClientProfile(currentUser.uid);
      setSaveMsg('Partner profile updated successfully.');
      setTimeout(() => setSaveMsg(''), 3500);
    } catch (err) {
      setErrorMsg(err?.message || 'Unable to update partner profile.');
    } finally {
      setSaving(false);
    }
  };

  const hasClientDoc = Boolean(clientProfile?.uid);

  return (
    <div className="space-y-8">
      <div>
        <span className="text-[10px] font-mono uppercase tracking-[0.25em] text-cyan-400 font-bold">
          Partner Settings &amp; Billing
        </span>
        <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white mt-1">
          Account &amp; Order History
        </h1>
      </div>

      {/* Company Profile Form */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-2xl bg-[#0b101c] border border-white/10 p-6 space-y-5 shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h2 className="text-sm font-bold uppercase tracking-wider text-white flex items-center gap-2">
            <span className="material-symbols-outlined text-cyan-400 text-lg">business</span>
            <span>Partner Business Profile</span>
          </h2>
          <span className="text-[11px] font-mono text-slate-400">{currentUser?.email}</span>
        </div>

        {!hasClientDoc && (isAdmin || isSuperAdmin) && (
          <div className="p-3 rounded-xl bg-indigo-950/50 border border-indigo-400/35 text-indigo-200 text-xs">
            You are viewing the Partner Portal with an Admin account (no separate <code>client_accounts</code> record exists for this admin UID).
          </div>
        )}

        {saveMsg && (
          <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs flex items-center gap-2">
            <span className="material-symbols-outlined text-sm text-emerald-400">check_circle</span>
            <span>{saveMsg}</span>
          </div>
        )}
        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs flex items-center gap-2">
            <span className="material-symbols-outlined text-sm text-rose-400">error</span>
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
              Contact Name
            </label>
            <input
              type="text"
              required
              disabled={!hasClientDoc}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-white/10 text-sm text-white disabled:opacity-50 focus:outline-none focus:border-cyan-400"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
              Company / Brand Name
            </label>
            <input
              type="text"
              required
              disabled={!hasClientDoc}
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-white/10 text-sm text-white disabled:opacity-50 focus:outline-none focus:border-cyan-400"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
              Business Type
            </label>
            <select
              disabled={!hasClientDoc}
              value={businessType}
              onChange={(e) => setBusinessType(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-black/60 border border-white/10 text-sm text-white disabled:opacity-50 focus:outline-none focus:border-cyan-400"
            >
              {BUSINESS_TYPES.map((bt) => (
                <option key={bt.id} value={bt.id}>
                  {bt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
              Website
            </label>
            <input
              type="text"
              disabled={!hasClientDoc}
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              placeholder="https://yourstudio.com"
              className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-white/10 text-sm text-white disabled:opacity-50 focus:outline-none focus:border-cyan-400"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving || !hasClientDoc}
            className="px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 font-black text-xs uppercase tracking-wider cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>

      {/* Order & Receipt History */}
      <div className="rounded-2xl bg-[#0b101c] border border-white/10 overflow-hidden shadow-xl">
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wider text-white flex items-center gap-2">
            <span className="material-symbols-outlined text-indigo-400 text-lg">receipt_long</span>
            <span>Order &amp; Receipt History ({orders.length})</span>
          </h2>
        </div>

        {loadingOrders ? (
          <div className="p-10 text-center text-xs text-slate-500">Loading order receipts...</div>
        ) : orders.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-400">
            No AR license orders recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/10 bg-black/30 text-[10px] font-mono uppercase tracking-wider text-slate-400">
                  <th className="py-3 px-5">Date</th>
                  <th className="py-3 px-5">AR Experience &amp; License</th>
                  <th className="py-3 px-5">Provider</th>
                  <th className="py-3 px-5">Transaction ID</th>
                  <th className="py-3 px-5 text-right">Amount</th>
                  <th className="py-3 px-5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {orders.map((ord) => (
                  <tr key={ord.id} className="hover:bg-white/[0.02]">
                    <td className="py-3.5 px-5 font-mono text-slate-400 whitespace-nowrap">
                      {formatTimestampDate(ord.createdAt || ord.fulfilledAt)}
                    </td>
                    <td className="py-3.5 px-5">
                      {(ord.items || []).map((it, idx) => (
                        <div key={idx} className="space-y-0.5">
                          <div className="font-bold text-white">{it.title}</div>
                          <div className="text-[10px] font-mono uppercase text-cyan-300">
                            {it.licenseTier || 'standard'} license
                          </div>
                        </div>
                      ))}
                    </td>
                    <td className="py-3.5 px-5 font-mono uppercase text-slate-300 whitespace-nowrap">
                      {ord.paymentProvider || 'stripe'}
                      {ord.paymentEnvironment === 'sandbox' && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px]">
                          Sandbox
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-5 font-mono text-[10px] text-slate-500 max-w-[160px] truncate">
                      {ord.providerTransactionId || ord.id}
                    </td>
                    <td className="py-3.5 px-5 font-mono font-bold text-white text-right whitespace-nowrap">
                      {formatCents(ord.totalCents, ord.currency)}
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase ${
                          ord.status === 'paid'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : ord.status === 'refunded'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {ord.status || 'paid'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
