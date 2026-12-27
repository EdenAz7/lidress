import { useEffect, useState } from 'react';
import { matchPath, useLocation } from 'react-router-dom';
import { pageAt, fullTitle, SITE, APP_PATHS } from '../lib/seo.js';
import { pageView } from '../lib/analytics.js';
import { t } from '../lib/i18n.js';

// Pages that Google may show have their name in lib/seo.js. These are the rest.
const TITLES = [
  ['/login', t('כניסה והרשמה')], ['/swipe', t('גילוי שמלות')],
  ['/d/:id/book', t('בקשת השכרה')], ['/d/:id', t('שמלה')], ['/favorites', t('מועדפים')], ['/orders', t('ההזמנות שלי')], ['/r/:id', t('הזמנה')],
  ['/closet', t('הארון שלי')], ['/calendar', t('היומן שלי')], ['/publish', t('פרסום שמלה')], ['/publish/:id', t('עריכת שמלה')], ['/me', t('אישי')],
  ['/u/:id', t('פרופיל')], ['/notifications', t('התראות')], ['/chats', t('הצ׳אטים שלי')], ['/q/:id', t('שאלה על שמלה')],
  ['/settings', t('הגדרות')],
  ['/unsubscribe/:token', t('הסרה מרשימת התפוצה')], ['/admin/*', 'ניהול'],
];
const show = (title) => { document.title = fullTitle(title); };

// The file of the first page already carries its own description and address (tools/seo/pages.mjs).
// Moving to another page inside the site brings them along, so a shared link shows the right page.
let moved = false;
const first = typeof window === 'undefined' ? '' : window.location.pathname;
function describe(pathname, title, desc) {
  if (!moved && pathname === first) return;
  moved = true;
  const set = (sel, attr, v) => document.querySelector(sel)?.setAttribute(attr, v);
  set('link[rel="canonical"]', 'href', SITE + pathname);
  set('meta[property="og:url"]', 'content', SITE + pathname);
  set('meta[property="og:title"]', 'content', fullTitle(title));
  if (desc) for (const m of ['meta[name="description"]', 'meta[property="og:description"]']) set(m, 'content', desc);
}

// The name of the page in the browser tab, and read out by screen readers when the page changes.
export function RouteTitle() {
  const { pathname } = useLocation();
  const page = pageAt(pathname.replace(/(.)\/+$/, '$1'));
  const title = page?.title || TITLES.find(([path]) => matchPath(path, pathname))?.[1] || '';
  useEffect(() => { show(title); describe(pathname, title, page?.desc); }, [title, pathname, page]);
  useEffect(() => {
    if (document.documentElement.classList.contains('touring')) return;   // the guided tour turned the page, not her
    if (matchPath('/d/:id', pathname)) return;   // a dress is counted with its name, once it is here (Listing.jsx)
    const known = title || APP_PATHS.includes(pathname);
    pageView(known ? pathname : '/404', title || (known ? pathname : '404'));
  }, [title, pathname]);
  return <p className="sr-only" aria-live="polite">{title}</p>;
}

// A page that knows a better name once its data is here (the name of the dress).
export function useTitle(title) {
  useEffect(() => { if (title) show(title); }, [title]);
}

// First stop for the keyboard: jump over the menu, straight to the page.
export function SkipLink() {
  function go() {
    const main = document.querySelector('.shell main');
    if (!main) return;
    main.setAttribute('tabindex', '-1');
    main.focus();
  }
  return <button type="button" className="skiplink" onClick={go}>{t('דילוג לתוכן')}</button>;
}

export function OfflineBar() {
  const [off, setOff] = useState(() => navigator.onLine === false);
  useEffect(() => {
    const on = () => setOff(false), gone = () => setOff(true);
    window.addEventListener('online', on);
    window.addEventListener('offline', gone);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', gone); };
  }, []);
  return <div role="status">{off && <p className="offline">{t('אין חיבור לאינטרנט. מה שמופיע כאן אולי לא מעודכן.')}</p>}</div>;
}
