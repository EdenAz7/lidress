import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { arrival, errorText, supabase } from './supabase.js';

const AuthCtx = createContext(null);

// Back from Google: sign her in with what it brought. Once, also when the page starts twice.
let entering = null;
const enterWithGoogle = () => (entering ||= (async () => {
  const back = arrival.google;
  if (!back?.token) return;
  const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: back.token, nonce: back.nonce });
  if (error) errorText(error);   // the login page says it in her words; the reason goes to the error log
})());

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [ready, setReady] = useState(false);
  const nav = useNavigate();

  const loadProfile = useCallback(async (uid) => {
    if (!uid) { setProfile(null); return; }
    const [{ data: p }, { data: pp }] = await Promise.all([
      supabase.from('profiles').select('id, first_name, city, bio, avatar_url, created_at').eq('id', uid).maybeSingle(),
      supabase.from('profile_private').select('phone, marketing_opt_in, marketing_version, staff_role, suspended_at, suspended_reason, terms_accepted_at, email_off, push_off').eq('id', uid).maybeSingle(),
    ]);
    setProfile(p ? { ...p, ...(pp || {}) } : null);
  }, []);

  useEffect(() => {
    let alive = true;
    enterWithGoogle().catch(() => {}).then(() => supabase.auth.getSession()).then(({ data }) => {
      if (!alive) return;
      setSession(data.session);
      loadProfile(data.session?.user?.id).finally(() => alive && setReady(true));
      const { recovery, code, error, google: back } = arrival;
      arrival.recovery = false; arrival.code = null; arrival.error = null; arrival.google = null;
      if (recovery) nav('/reset', { replace: true });
      // the link didn't sign her in: it was used, it expired, or it opened on another device or browser
      else if (!data.session && (code || error || back)) {
        let google = back ? '/' : null;
        try { google = sessionStorage.getItem('lidress_next') ?? google; sessionStorage.removeItem('lidress_next'); } catch { /* private mode */ }
        nav(google === null ? '/reset' : `/login?failed=google&next=${encodeURIComponent(google)}`, { replace: true });
      }
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      loadProfile(s?.user?.id);
      // the link in the "reset password" email signs the user in; send her to choose a new password
      if (event === 'PASSWORD_RECOVERY') setTimeout(() => nav('/reset', { replace: true }), 0);
      // back from Google: return to the page she was on before
      if (event === 'SIGNED_IN') {
        let next = null;
        try { next = sessionStorage.getItem('lidress_next'); sessionStorage.removeItem('lidress_next'); } catch { /* private mode */ }
        if (next) setTimeout(() => nav(next, { replace: true }), 0);
      }
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadProfile]);

  const value = {
    session,
    user: session?.user || null,
    profile,
    ready,
    reloadProfile: () => loadProfile(session?.user?.id),
    signOut: () => supabase.auth.signOut(),
  };
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  return useContext(AuthCtx);
}

export function RequireAuth({ children }) {
  const { user, ready } = useAuth();
  const loc = useLocation();
  if (!ready) return null;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  return children;
}

// Someone who signed in with Google has no city, mobile or accepted terms yet: ask once.
const FREE_PATHS = ['/welcome', '/terms', '/accessibility', '/reset'];
export function ProfileGate({ children }) {
  const { user, profile } = useAuth();
  const loc = useLocation();
  if (user && profile && !profile.terms_accepted_at && !FREE_PATHS.includes(loc.pathname) && !loc.pathname.startsWith('/admin')) {
    return <Navigate to={`/welcome?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  }
  return children;
}
