// Signing in with Google, straight from li-dress.com. Google writes above the list of accounts the address that the
// answer goes back to. Through Supabase that was the project's own long address (….supabase.co), so the site asks
// Google by itself: the page goes to Google and comes back here with an ID token, and Supabase signs her in with it
// (auth.jsx). The whole page moves, with no pop-up window, so it also works in the app on an iPhone's home screen.
// The address must be in Google Cloud (LiDress → Clients → Authorized redirect URIs), exactly as in googleReturn().
import { GOOGLE_CLIENT_ID } from '../config.js';

const KEY = 'lidress_google';
const VALID = 60 * 60 * 1000;   // Google's answer itself is good for an hour
const random = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (text) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))), (b) => b.toString(16).padStart(2, '0')).join('');
const googleReturn = () => window.location.origin + import.meta.env.BASE_URL;

export async function goToGoogle() {
  const asked = { state: random(), nonce: random(), at: Date.now() };
  localStorage.setItem(KEY, JSON.stringify(asked));
  // Google gets the nonce hashed and Supabase gets it as it is: only this browser can use the answer
  window.location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID, redirect_uri: googleReturn(), response_type: 'id_token', scope: 'openid email profile',
    state: asked.state, nonce: await sha256(asked.nonce),
  }));
}

// What Google brought back in the address, taken once: null (this isn't an answer from Google), { token, nonce }, or
// {} when it can't be used: she said no, it is old, or it was asked in another browser. The address is cleaned at once.
export function takeGoogleAnswer() {
  if (typeof window === 'undefined') return null;
  const got = new URLSearchParams(window.location.hash.slice(1));
  const token = got.get('id_token'), state = got.get('state');
  if (!token && !(state && got.get('error'))) return null;
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
  let asked = null;
  try { asked = JSON.parse(localStorage.getItem(KEY)); localStorage.removeItem(KEY); } catch { /* storage blocked */ }
  if (!token || !asked || asked.state !== state || Date.now() - asked.at > VALID) return {};
  return { token, nonce: asked.nonce };
}
