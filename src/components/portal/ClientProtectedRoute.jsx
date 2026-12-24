import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

export default function ClientProtectedRoute() {
  const { currentUser, isClient, isAdmin, isSuperAdmin, clientProfile, loading, logout } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#07090f] flex flex-col items-center justify-center text-white space-y-4">
        <div className="w-10 h-10 border-2 border-white/15 border-t-cyan-400 rounded-full animate-spin" />
        <p className="text-xs uppercase tracking-[0.25em] text-slate-400 font-mono">
          Verifying Partner Session...
        </p>
      </div>
    );
  }

  if (!currentUser) {
    return <Navigate to="/portal/login" state={{ from: location }} replace />;
  }

  if (isClient && clientProfile?.status === 'suspended') {
    return (
      <div className="min-h-screen bg-[#07090f] flex items-center justify-center p-6 text-white">
        <div className="max-w-md w-full rounded-2xl bg-slate-900/90 border border-rose-500/40 p-8 text-center space-y-4 shadow-2xl">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-500/15 border border-rose-500/40 flex items-center justify-center text-rose-400">
            <span className="material-symbols-outlined text-3xl">block</span>
          </div>
          <h1 className="text-xl font-bold tracking-tight">Partner Account Suspended</h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            Your StarWeAR Partner Portal account is currently suspended. Please contact our partner support team for assistance.
          </p>
          <button
            type="button"
            onClick={() => logout()}
            className="w-full py-2.5 rounded-xl bg-white text-slate-950 font-bold text-xs uppercase tracking-wider hover:bg-slate-200 transition-colors cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  // Allow client accounts AND admins previewing the partner portal
  const hasPortalAccess = Boolean(isClient || isAdmin || isSuperAdmin);
  if (!hasPortalAccess) {
    return <Navigate to="/portal/register?completeProfile=1" state={{ from: location }} replace />;
  }

  return <Outlet />;
}
