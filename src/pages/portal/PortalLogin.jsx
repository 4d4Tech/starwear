import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

export default function PortalLogin() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const fromPath = location.state?.from?.pathname
    ? `${location.state.from.pathname}${location.state.from.search || ''}`
    : '/portal';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const result = await login(email.trim(), password);
      if (result.isClient || result.isAdmin || result.isSuperAdmin) {
        navigate(fromPath, { replace: true });
      } else {
        navigate('/portal/register?completeProfile=1', { replace: true });
      }
    } catch (err) {
      const code = err?.code || '';
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
        setError('Invalid email or password. Please check your credentials and try again.');
      } else {
        setError(err?.message || 'Unable to sign in. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#06080e] text-white flex items-center justify-center p-6 relative overflow-hidden">
      <div className="pointer-events-none absolute -top-40 -left-40 w-96 h-96 rounded-full bg-cyan-500/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 -right-40 w-96 h-96 rounded-full bg-indigo-500/15 blur-3xl" />

      <div className="relative z-10 w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <Link to="/" className="inline-flex items-center gap-2 text-slate-400 hover:text-white text-xs font-mono uppercase tracking-widest mb-2">
            <span className="material-symbols-outlined text-sm">arrow_back</span>
            <span>Back to StarWeAR</span>
          </Link>
          <div className="w-12 h-12 mx-auto rounded-2xl bg-gradient-to-br from-cyan-400 to-indigo-600 flex items-center justify-center text-slate-950 shadow-xl shadow-cyan-500/20">
            <span className="material-symbols-outlined text-2xl">view_in_ar</span>
          </div>
          <h1 className="text-2xl font-black tracking-tight">Partner Portal Sign In</h1>
          <p className="text-xs text-slate-400">
            Access StarWeAR AR Collections, license management, and your personal AR Library.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-2xl bg-[#0b101c]/90 backdrop-blur-xl border border-white/10 p-6 sm:p-7 space-y-4 shadow-2xl"
        >
          {error && (
            <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2">
              <span className="material-symbols-outlined text-sm text-rose-400 mt-0.5">error</span>
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
              Work Email
            </label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="studio@yourbrand.com"
              className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-white/10 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-cyan-400"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
              Password
            </label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-white/10 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-cyan-400"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-cyan-400 to-indigo-500 hover:from-cyan-300 hover:to-indigo-400 disabled:opacity-50 text-slate-950 font-black text-xs uppercase tracking-[0.18em] transition-all cursor-pointer shadow-lg shadow-cyan-500/20"
          >
            {submitting ? 'Signing In...' : 'Sign In to Partner Portal'}
          </button>

          <div className="pt-3 border-t border-white/10 text-center space-y-2 text-xs text-slate-400">
            <p>
              New agency, studio, or brand?{' '}
              <Link to="/portal/register" className="text-cyan-400 hover:text-cyan-300 font-semibold">
                Create Partner Account
              </Link>
            </p>
            <p>
              <Link to="/portal/collections" className="text-slate-400 hover:text-white underline">
                Browse AR Collections first →
              </Link>
            </p>
          </div>
        </form>
      </div>
    </div>
  );
}
