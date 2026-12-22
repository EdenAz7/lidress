import { supabase } from './supabase.js';
import { SUPABASE_URL } from '../config.js';
import { isStandalone, platform } from './install.js';

// Push notifications to this phone or computer (Web Push). The server's public key comes from the
// Edge Function "send-push"; the subscription is saved for the signed-in user.
export const pushSupported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

// iPhone and iPad allow push only for the site added to the home screen.
export const needsInstallForPush = () => platform() === 'ios' && !isStandalone();

function b64ToBytes(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const s = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}
const sameKey = (a, b) => a && b && a.byteLength === b.byteLength && new Uint8Array(a).every((x, i) => x === b[i]);

async function registration() {
  const reg = (await navigator.serviceWorker.getRegistration()) || (await navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js'));
  await navigator.serviceWorker.ready;
  return reg;
}

// 'on' | 'off' | 'denied' | 'unsupported' | 'install' (iPhone, not on the home screen)
export async function pushState() {
  if (needsInstallForPush()) return 'install';
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = reg && (await reg.pushManager.getSubscription());
  if (!sub || Notification.permission !== 'granted') return 'off';
  const { data } = await supabase.rpc('has_push', { p_endpoint: sub.endpoint });
  return data ? 'on' : 'off';
}

export async function enablePush() {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return perm === 'denied' ? 'denied' : 'off';
  const reg = await registration();
  const res = await fetch(`${SUPABASE_URL}/functions/v1/send-push`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'key' }),
  });
  if (!res.ok) throw new Error('push key');
  const key = b64ToBytes((await res.json()).publicKey);
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub.options?.applicationServerKey, key)) { await sub.unsubscribe(); sub = null; }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const j = sub.toJSON();
  const { error } = await supabase.rpc('save_push_subscription', {
    p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_user_agent: navigator.userAgent.slice(0, 300),
  });
  if (error) throw error;
  return 'on';
}

export async function disablePush() {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = reg && (await reg.pushManager.getSubscription());
  if (sub) {
    await supabase.rpc('remove_push_subscription', { p_endpoint: sub.endpoint });
    await sub.unsubscribe();
  }
  return 'off';
}
