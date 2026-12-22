import { supabase } from './supabase.js';

// Errors on the site go to a log the team sees in the admin (client_errors). No user details are sent:
// only the message, where in the code it happened, the page and the kind of device.
const QUIET = /Failed to fetch|Load failed|NetworkError|network connection|ResizeObserver loop|^Script error|AbortError|dynamically imported module|Importing a module script failed|error loading dynamically/i;
const seen = new Set();
const version = () => document.querySelector('script[src*="assets/index-"]')?.src.match(/index-([^/]+)\.js/)?.[1] || '';
const short = (s) => String(s || '').split(window.location.origin + '/').join('');

export function reportError(kind, error) {
  try {
    const message = short(error?.message || error);
    if (!message || message === '[object Object]' || QUIET.test(message) || /extension:\/\//.test(error?.stack || '')) return;
    if (seen.has(message) || seen.size >= 10) return;   // once per visit, and never a flood
    seen.add(message);
    supabase?.rpc('log_client_error', {
      p_kind: kind, p_message: message, p_stack: short(error?.stack).slice(0, 2000) || null, p_page: window.location.pathname.replace(/(unsubscribe\/).+/, '$1…'),
      p_version: version(), p_user_agent: navigator.userAgent.slice(0, 300),
    }).then(() => {}, () => {});
  } catch { /* the log must never break the site */ }
}

export function watchErrors() {
  window.addEventListener('error', (e) => { if (e.error || e.message) reportError('script', e.error || e.message); });
  window.addEventListener('unhandledrejection', (e) => reportError('promise', e.reason));
}
