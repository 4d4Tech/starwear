import { useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { usePaymentEnvironment } from '../../context/PaymentEnvironmentContext';
import { getBusinessTypeLabel } from '../../services/clientPortalService';

const NAV_ITEMS = [
  { to: '/portal', label: 'Dashboard', icon: 'space_dashboard', exact: true },
  { to: '/portal/collections', label: 'AR Collections', icon: 'view_in_ar', exact: false },
  { to: '/portal/library', label: 'My AR Library', icon: 'collections_bookmark', exact: false },
  { to: '/portal/account', label: 'Account & Orders', icon: 'manage_accounts', exact: false }
];

export default function PortalLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { currentUser, clientProfile, isAdmin, isSuperAdmin, logout } = useAuth();
  const { isSandboxMode } = usePaymentEnvironment();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const isActive = (item) => {
    if (item.exact) return location.pathname === item.to;
    return location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);
  };

  const handleLogout = async () => {
    await logout();
    navigate('/portal/login');
  };

  const companyDisplay =
    clientProfile?.companyName ||
    clientProfile?.displayName ||
    currentUser?.displayName ||
    (isAdmin || isSuperAdmin ? 'StarWeAR Admin Preview' : 'Partner Studio');

  const businessBadge = clientProfile?.businessType
    ? getBusinessTypeLabel(clientProfile.businessType)
    : isAdmin || isSuperAdmin
      ? 'Admin Preview'
      : 'Partner Account';

  return (
    <div className="min-h-screen bg-[#06080e] text-slate-100 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-72 shrink-0 border-r border-white/10 bg-[#090d16] sticky top-0 h-screen">
        <div className="p-6 border-b border-white/10">
          <Link to="/portal" className="flex items-center gap-2.5 group">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-400 to-indigo-600 flex items-center justify-center text-slate-950 font-black shadow-lg shadow-cyan-500/20">
              <span className="material-symbols-outlined text-xl">view_in_ar</span>
            </div>
            <div>
              <div className="text-sm font-black tracking-[0.22em] text-white uppercase">
                STAR <span className="text-cyan-400 font-light">weAR</span>
              </div>
              <div className="text-[10px] font-mono uppercase tracking-[0.22em] text-slate-400">
                Partner Portal
              </div>
            </div>
          </Link>

          {isSandboxMode && (
            <div className="mt-4 px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-400/35 text-amber-300 text-[10px] font-mono font-bold uppercase tracking-wider flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
              <span>Sandbox Checkout Active</span>
            </div>
          )}
        </div>

        <nav className="flex-1 p-4 space-y-1.5 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const active = isActive(item);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold tracking-wide transition-all ${
                  active
                    ? 'bg-gradient-to-r from-cyan-500/20 to-indigo-500/15 text-white border border-cyan-400/40 shadow-sm'
                    : 'text-slate-400 hover:text-white hover:bg-white/5 border border-transparent'
                }`}
              >
                <span
                  className={`material-symbols-outlined text-[19px] ${
                    active ? 'text-cyan-400' : 'text-slate-500'
                  }`}
                >
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </Link>
            );
          })}

          <div className="pt-4 mt-4 border-t border-white/10 space-y-1">
            {(isAdmin || isSuperAdmin) && (
              <Link
                to="/admin/ar-catalog"
                className="flex items-center gap-3 px-3.5 py-2 rounded-xl text-xs font-semibold text-indigo-300 hover:text-white hover:bg-indigo-500/15 transition-colors"
              >
                <span className="material-symbols-outlined text-[18px]">shield_person</span>
                <span>Admin Catalog Publisher</span>
              </Link>
            )}
            <Link
              to="/"
              className="flex items-center gap-3 px-3.5 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]">storefront</span>
              <span>StarWeAR Storefront</span>
            </Link>
          </div>
        </nav>

        <div className="p-4 border-t border-white/10 bg-black/25 space-y-3">
          {currentUser ? (
            <>
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-cyan-500/15 border border-cyan-400/30 text-cyan-300 flex items-center justify-center text-xs font-bold shrink-0">
                  {companyDisplay.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-white truncate">{companyDisplay}</div>
                  <div className="text-[10px] font-mono text-cyan-300/80 truncate">{businessBadge}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full py-2 rounded-xl bg-white/5 hover:bg-rose-500/20 hover:text-rose-200 border border-white/10 text-xs font-semibold text-slate-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm">logout</span>
                <span>Sign Out</span>
              </button>
            </>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <Link
                to="/portal/login"
                className="py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-center text-xs font-semibold text-white"
              >
                Sign In
              </Link>
              <Link
                to="/portal/register"
                className="py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-center text-xs font-bold text-slate-950"
              >
                Join
              </Link>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="lg:hidden sticky top-0 z-40 h-16 px-4 bg-[#090d16]/95 backdrop-blur-md border-b border-white/10 flex items-center justify-between">
        <Link to="/portal" className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-400 to-indigo-600 flex items-center justify-center text-slate-950">
            <span className="material-symbols-outlined text-lg">view_in_ar</span>
          </div>
          <span className="text-xs font-black tracking-[0.2em] text-white uppercase">
            STAR <span className="text-cyan-400 font-light">weAR</span> PORTAL
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileNavOpen((p) => !p)}
          className="p-2 rounded-lg bg-white/5 border border-white/10 text-slate-200 cursor-pointer"
          aria-label="Toggle portal menu"
        >
          <span className="material-symbols-outlined text-xl">{mobileNavOpen ? 'close' : 'menu'}</span>
        </button>
      </header>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="lg:hidden fixed inset-0 top-16 z-40 bg-black/80 backdrop-blur-md p-4">
          <div className="rounded-2xl bg-[#0d1220] border border-white/10 p-4 space-y-2 shadow-2xl">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileNavOpen(false)}
                className={`flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-semibold ${
                  isActive(item)
                    ? 'bg-cyan-500/20 text-white border border-cyan-400/40'
                    : 'text-slate-300 hover:bg-white/5'
                }`}
              >
                <span className="material-symbols-outlined text-cyan-400">{item.icon}</span>
                <span>{item.label}</span>
              </Link>
            ))}
            <div className="pt-3 mt-2 border-t border-white/10 flex items-center justify-between gap-2">
              <Link
                to="/"
                onClick={() => setMobileNavOpen(false)}
                className="text-xs text-slate-400 hover:text-white px-2 py-1"
              >
                ← Storefront
              </Link>
              {currentUser ? (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="px-3 py-1.5 rounded-lg bg-rose-500/20 text-rose-200 text-xs font-semibold cursor-pointer"
                >
                  Sign Out
                </button>
              ) : (
                <Link
                  to="/portal/login"
                  onClick={() => setMobileNavOpen(false)}
                  className="px-3 py-1.5 rounded-lg bg-cyan-500 text-slate-950 text-xs font-bold"
                >
                  Sign In
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-5 sm:p-8 lg:p-10 max-w-7xl w-full mx-auto">
        <Outlet />
      </main>
    </div>
  );
}
