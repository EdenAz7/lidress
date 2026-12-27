// Visitor numbers in Google Analytics: which pages and dresses are looked at. Eden's choice, 2026-12-22.
// Nothing is loaded from Google and no cookie is kept until the visitor agrees (CookieNotice.jsx).
// Never sent: who she is, codes and ids of orders and people, what she searched for, and the admin.
import { GA_ID } from '../config.js';

const KEY = 'lidress_cookies';
export const measuring = !!GA_ID;
export const readChoice = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };   // yes | no | ''

let now = null;     // the page on the screen
let sent = '';      // the last one that was counted
let from;           // where she came from: another site first, then the page before
function gtag() { window.dataLayer.push(arguments); }   // Google's script reads "arguments", not an array

// The address as Google gets it, or null for a page that is not counted.
export function cleanPath(path) {
  if (/^\/(admin|unsubscribe|reset|confirm)(\/|$)/.test(path)) return null;
  return path.replace(/^\/(r|q|u|publish)\/.+/, '/$1').replace(/(.)\/+$/, '$1');
}
// Only the marks of an advert or a shared campaign stay in the address, so Google can tell where she came from.
function campaign() {
  const q = [...new URLSearchParams(window.location.search)].filter(([k]) => /^(utm_\w+|gclid)$/.test(k));
  return q.length ? '?' + new URLSearchParams(q) : '';
}

function load() {
  if (window.dataLayer) return;
  window.dataLayer = [];
  // Google's script starts at 'js' and knows only what was said before it. Said later, it also counts the first page
  // by itself: every visit had one page twice (12/2026), and with its full address.
  const quiet = { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false };
  gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
  gtag('set', quiet);
  gtag('set', now);
  gtag('js', new Date());
  gtag('config', GA_ID, quiet);
  const s = document.createElement('script');
  s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
  document.head.appendChild(s);
}

function send() {
  if (!measuring || !now || readChoice() !== 'yes' || sent === now.page_location) return;
  window['ga-disable-' + GA_ID] = false;
  load();
  gtag('set', now);   // also for what Google's script sends by itself
  gtag('event', 'page_view', now);
  sent = now.page_location;
}

export function pageView(pathname, title) {
  const path = measuring && cleanPath(pathname);
  if (!path) return;
  if (from === undefined) from = document.referrer.startsWith(window.location.origin) ? '' : document.referrer;
  const address = window.location.origin + path + (now ? '' : campaign());
  if (address === now?.page_location) return;
  now = { page_location: address, page_title: title, page_referrer: now ? now.page_location : from };
  send();
}

export function saveChoice(yes) {
  try { localStorage.setItem(KEY, yes ? 'yes' : 'no'); } catch { /* storage blocked: she is asked again next time */ }
  if (yes) { send(); return; }
  window['ga-disable-' + GA_ID] = true;
  sent = '';
  const host = window.location.hostname;
  for (const c of document.cookie.split(';').map((x) => x.split('=')[0].trim()).filter((x) => /^_ga/.test(x))) {
    for (const domain of ['', `; domain=${host}`, `; domain=.${host}`]) document.cookie = `${c}=; path=/; max-age=0${domain}`;
  }
}
