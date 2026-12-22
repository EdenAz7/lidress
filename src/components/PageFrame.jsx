import { useEffect, useState } from 'react';
import { matchPath, useLocation } from 'react-router-dom';
import { t } from '../lib/i18n.js';

const TITLES = [
  ['/', t('השכרת שמלות לאירועים')], ['/login', t('כניסה והרשמה')], ['/catalog', t('קטלוג שמלות')], ['/swipe', t('גילוי שמלות')],
  ['/d/:id/book', t('בקשת השכרה')], ['/d/:id', t('שמלה')], ['/favorites', t('מועדפים')], ['/orders', t('ההזמנות שלי')], ['/r/:id', t('הזמנה')],
  ['/closet', t('הארון שלי')], ['/calendar', t('היומן שלי')], ['/publish', t('פרסום שמלה')], ['/publish/:id', t('עריכת שמלה')], ['/me', t('אישי')],
  ['/u/:id', t('פרופיל')], ['/notifications', t('התראות')], ['/app', t('הורדת האפליקציה')], ['/chats', t('הצ׳אטים שלי')], ['/support', t('פנייה לתמיכה')],
  ['/settings', t('הגדרות')], ['/faq', t('שאלות נפוצות')], ['/how', t('איך זה עובד')], ['/accessibility', t('הצהרת נגישות')], ['/terms', t('תנאי שימוש ופרטיות')],
  ['/unsubscribe/:token', t('הסרה מרשימת התפוצה')], ['/admin/*', 'ניהול'],
];
const show = (title) => { document.title = title ? `${title} · LiDress` : 'LiDress Showroom'; };

// The name of the page in the browser tab, and read out by screen readers when the page changes.
export function RouteTitle() {
  const { pathname } = useLocation();
  const title = TITLES.find(([path]) => matchPath(path, pathname))?.[1] || '';
  useEffect(() => { show(title); }, [title, pathname]);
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
