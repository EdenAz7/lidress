import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { supabase } from './supabase.js';
import { useAuth } from './auth.jsx';

const FavCtx = createContext(null);

export function FavoritesProvider({ children }) {
  const { user } = useAuth();
  const [ids, setIds] = useState(new Set());
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!user) { setIds(new Set()); setLoaded(false); return; }
    supabase.from('favorites').select('listing_id').then(({ data }) => { setIds(new Set((data || []).map((r) => r.listing_id))); setLoaded(true); });
  }, [user]);

  // Says whether the server kept the change. If not, only this dress goes back to how it was.
  const toggle = useCallback(async (listingId) => {
    if (!user) return false;
    const on = ids.has(listingId);
    const mark = (yes) => setIds((now) => { const next = new Set(now); yes ? next.add(listingId) : next.delete(listingId); return next; });
    mark(!on);
    const { error } = on
      ? await supabase.from('favorites').delete().eq('user_id', user.id).eq('listing_id', listingId)
      : await supabase.from('favorites').insert({ user_id: user.id, listing_id: listingId });
    if (error) mark(on);
    return !error;
  }, [ids, user]);

  return <FavCtx.Provider value={{ ids, toggle, loaded }}>{children}</FavCtx.Provider>;
}

// Heart button logic: guests are sent to sign in first.
export function useFavorite(listingId) {
  const { ids, toggle } = useContext(FavCtx);
  const { user } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const on = ids.has(listingId);
  const flip = (e) => {
    e?.preventDefault();
    e?.stopPropagation();
    if (!user) { nav('/login?next=' + encodeURIComponent(loc.pathname + loc.search)); return; }
    toggle(listingId);
  };
  return [on, flip];
}

export function useFavoriteIds() {
  return useContext(FavCtx).ids;
}

export function useFavActions() {
  return useContext(FavCtx);
}
