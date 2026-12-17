import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from './supabase.js';
import { useAuth } from './auth.jsx';

// Notifications inside the site: a list, an unread count for the bell, and live updates.
const NotifCtx = createContext({ items: [], unread: 0, ready: false });

export function NotificationsProvider({ children }) {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [ready, setReady] = useState(false);

  const load = useCallback(async () => {
    if (!user) { setItems([]); setReady(true); return; }
    const { data } = await supabase.from('notifications').select('id, kind, title, body, link, rental_id, created_at, read_at')
      .eq('user_id', user.id).order('created_at', { ascending: false }).limit(60);
    setItems(data || []);
    setReady(true);
  }, [user]);

  useEffect(() => {
    load();
    if (!user) return undefined;
    const ch = supabase.channel('notifications-' + user.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user, load]);

  const markRead = useCallback(async (ids) => {
    const list = (ids || items.filter((n) => !n.read_at).map((n) => n.id));
    if (!list.length) return;
    const now = new Date().toISOString();
    setItems((xs) => xs.map((n) => (list.includes(n.id) ? { ...n, read_at: n.read_at || now } : n)));
    await supabase.from('notifications').update({ read_at: now }).in('id', list).is('read_at', null);
  }, [items]);

  // Opening a rental marks its notices as read.
  const markRental = useCallback((rentalId) => {
    const ids = items.filter((n) => n.rental_id === rentalId && !n.read_at).map((n) => n.id);
    if (ids.length) markRead(ids);
  }, [items, markRead]);

  const unread = items.filter((n) => !n.read_at).length;
  return <NotifCtx.Provider value={{ items, unread, ready, markRead, markRental, reload: load }}>{children}</NotifCtx.Provider>;
}

export function useNotifications() {
  return useContext(NotifCtx);
}

export const NOTIF_ICON = {
  request: 'calendar', approved: 'check', declined: 'close', expired: 'clock', paid: 'card', cancelled: 'close',
  handed_over: 'dress', returned: 'hanger', completed: 'check', disputed: 'shield', chat: 'chat', staff: 'info', review: 'star',
};
