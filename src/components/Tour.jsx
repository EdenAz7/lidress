import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import { useDialog } from '../lib/dialog.js';
import { supabase } from '../lib/supabase.js';
import { t } from '../lib/i18n.js';

// The guided tour (Eden, 2026-12-22; it replaced the three opening slides): the page goes dark, one button at a time
// is lit, and a bubble says what it is for. It moves by itself between home, the catalog, Swipe and the personal page.
// It starts by itself once: a visitor without an account once on each device, and a woman with an account once in all, on
// any device (Eden, 2026-12-23). The account remembers it in its user_metadata (tour_seen). Again only from the personal
// page (startTour).
const KEY = 'lidress_tour';
const START = 'lidress-tour';
const seen = () => { try { return !!localStorage.getItem(KEY); } catch { return null; } };   // null: storage blocked
const markSeen = () => { try { localStorage.setItem(KEY, '1'); } catch { /* storage blocked */ } };
export const startTour = () => window.dispatchEvent(new Event(START));

// Each stop: page, what to light (the phone's button, the computer's button; the one on the screen is used), title, text.
// all: light the buttons inside it and not the whole row. signed: only with (true) or without (false) an account.
// A stop with nothing to light, like the heart in an empty catalog, is passed over.
const STOPS = [
  { path: '/', sel: '.bottomnav, .topnav-links', all: true, title: t('ברוכה הבאה! זה התפריט'), text: t('LiDress היא המקום לשכור שמלה לאירוע, או להשכיר שמלה מהארון שלך. בואי נעבור יחד על הכפתורים.') },
  { path: '/', sel: '.searchlink', title: t('חיפוש'), text: t('לחצי כאן כדי לחפש לפי שמלה, צבע או מותג.') },
  { path: '/', sel: '.cats', all: true, title: t('סוג אירוע'), text: t('ערב, כלה, בת מצווה או שושבינה. בלחיצה אחת תראי רק שמלות מהסוג הזה.') },
  { path: '/', sel: '.quicks a[href="/publish"]', title: t('לפרסם שמלה'), text: t('יש לך שמלה שמחכה בארון? כאן את מעלה אותה להשכרה, ומחליטה למי ומתי.') },
  { path: '/', sel: '.quicks a[href="/orders"]', title: t('ההזמנות שלי'), text: t('כאן את עוקבת אחרי כל השכרה: בקשה, אישור, תשלום, מסירה והחזרה.') },
  { path: '/catalog', sel: '.bottomnav a[href="/catalog"], .topnav-links a[href="/catalog"]', title: t('כל השמלות'), text: t('הכפתור הזה פותח את הקטלוג, עם כל השמלות שאפשר לשכור.') },
  { path: '/catalog', sel: '.catbar .round-btn', title: t('סינון'), text: t('בחרי מידה, עיר, מחיר ותאריכים, ותראי רק שמלות שמתאימות לך.') },
  { path: '/catalog', sel: '.lcard', title: t('עמוד השמלה'), text: t('לחיצה על שמלה מראה תמונות, מידות, מחיר וימים פנויים. משם את שולחת בקשה למשכירה.') },
  { path: '/catalog', sel: '.lcard .heart-btn', title: t('הלב'), text: t('אהבת? הלב שומר את השמלה במועדפים שלך.') },
  { path: '/swipe', sel: '.bottomnav a[href="/swipe"], .topnav-links a[href="/swipe"]', title: 'Swipe', text: t('דרך כיפית לגלות שמלות: הן מופיעות אחת אחרי השנייה.') },
  { path: '/swipe', sel: '.swipe-actions', all: true, title: t('שומרת או מדלגת'), text: t('הלב שומר את השמלה, והאיקס עובר לשמלה הבאה. אפשר גם להחליק את התמונה לצדדים.') },
  { path: '/swipe', sel: '.bottomnav a[href="/favorites"], .topnav-links a[href="/favorites"]', title: t('מועדפים'), text: t('כל השמלות ששמרת מחכות לך כאן.') },
  { path: '/me', sel: '.bottomnav a[href="/me"], .topnav-end a[href="/me"]', title: t('האזור האישי'), text: t('הצ׳אטים, ההתראות, ההזמנות, הארון שלך וההגדרות. הכול במקום אחד.') },
  { path: '/me', sel: '.empty a[href^="/login"]', signed: false, title: t('כניסה או הרשמה'), text: t('כדי לשמור שמלות, להזמין ולפרסם צריך חשבון. ההרשמה קצרה.') },
  { path: '/me', sel: '.menu a[href="/chats"]', signed: true, title: t('הצ׳אטים שלי'), text: t('לכל הזמנה יש צ׳אט עם הצד השני. כל השיחות שלך נמצאות כאן.') },
  { path: '/me', sel: '.menu a[href="/closet"]', signed: true, title: t('הארון שלי'), text: t('השמלות שפרסמת נמצאות כאן. אפשר לערוך, להשהות או למחוק.') },
  { path: '/me', sel: '.menu a[href="/how"]', title: t('איך זה עובד'), text: t('כל שלבי ההשכרה מוסברים כאן, מהבקשה ועד ההחזרה.') },
  { path: '/me', sel: '.tour-again', title: t('סיימנו!'), text: t('רוצה לראות שוב? הכפתור הזה מפעיל את הסיור מההתחלה.') },
];

const PAD = 6, GAP = 16, EDGE = 12;   // around the lit button, between it and the bubble, and from the sides of the screen
const BARS = '.bottomnav, .topnav, .homebar, .catbar, .topbar';   // always on the screen: no need to scroll to them

const onScreen = (sel) => [...document.querySelectorAll(sel)].find((x) => x.getClientRects().length);

// Where the lit frame and the bubble go. The larger-text setting enlarges the whole page, and browsers don't agree
// if positions are reported before or after it, so everything is measured against the dark layer itself.
function measure(stop, el, dim, box) {
  const d = dim.getBoundingClientRect();
  const k = d.width / dim.offsetWidth || 1;
  const W = dim.offsetWidth, H = dim.offsetHeight, w = box.offsetWidth, h = box.offsetHeight;
  const rs = (stop.all ? [...el.children] : [el]).map((x) => x.getBoundingClientRect()).filter((r) => r.width);
  if (!rs.length) return null;
  const l = Math.max(Math.min(...rs.map((r) => r.left)) / k - PAD, 4), r = Math.min(Math.max(...rs.map((x) => x.right)) / k + PAD, W - 4);
  const y = Math.min(...rs.map((x) => x.top)) / k - PAD, b = Math.min(Math.max(...rs.map((x) => x.bottom)) / k + PAD, Math.max(H - 4, y));
  const above = y - GAP - EDGE >= h, below = H - b - GAP - EDGE >= h;
  const side = below && ((y + b) / 2 < H / 2 || !above) ? 'below' : above ? 'above' : '';
  const left = Math.max(EDGE, Math.min((l + r) / 2 - w / 2, W - w - EDGE));
  // no room on either side (a tall card on a small phone): the bubble covers the emptier end of the screen
  const top = side === 'below' ? b + GAP : side === 'above' ? y - GAP - h : y > H - b ? EDGE : Math.max(EDGE, H - h - EDGE);
  const bar = el.closest(BARS);
  const visible = bar || (side && y >= 70 && b <= H - (onScreen('.bottomnav') ? 80 : 8));
  return { visible: !!visible, off: ((y + b) / 2 - H / 2) * k, hole: [l, y, r - l, b - y].map(Math.round), box: [left, top].map(Math.round), side, tip: Math.round(Math.max(24, Math.min((l + r) / 2 - left, w - 24))) };
}

function Stops({ signed, onShown, onEnd }) {
  const nav = useNavigate();
  const { pathname } = useLocation();
  const [stops] = useState(() => STOPS.filter((s) => s.signed === undefined || s.signed === signed));
  const [i, setI] = useState(0);        // the stop she asked for
  const [at, setAt] = useState(null);   // the stop on the screen, once its button is there
  const step = useRef(1);               // which way to go on when a stop is passed over
  const here = useRef(pathname);        // the page the tour itself opened
  const root = useRef(null), dim = useRef(null), box = useRef(null);

  const end = useCallback((to = '/') => {
    here.current = to;
    nav(to, { replace: true });
    onEnd();
  }, [nav, onEnd]);
  useDialog(root, () => end());

  useEffect(() => {
    document.documentElement.classList.add('touring');
    return () => document.documentElement.classList.remove('touring');
  }, []);

  const there = !!at;
  useEffect(() => { if (there) onShown(); }, [there, onShown]);

  // she left by herself, with the phone's back button
  useEffect(() => { if (pathname !== here.current) onEnd(); }, [pathname, onEnd]);

  useEffect(() => {
    const stop = stops[i];
    if (here.current !== stop.path) { here.current = stop.path; nav(stop.path, { replace: true }); }
    const since = performance.now();
    let frame, scrolls = 0, last = '';
    const look = () => {
      frame = requestAnimationFrame(look);
      const el = onScreen(stop.sel);
      const m = el && dim.current && box.current && measure(stop, el, dim.current, box.current);
      if (m) {
        if (!m.visible && scrolls < 8) { scrolls += 1; window.scrollBy({ top: m.off, behavior: 'instant' }); return; }
        const now = JSON.stringify(m);
        if (now !== last) { last = now; setAt({ i, ...m }); }
        return;
      }
      const waited = performance.now() - since;
      if (waited < 500 || (waited < 6000 && onScreen('.shell .loader'))) return;
      const next = i + step.current;
      if (next < 0 || next >= stops.length) end(); else setI(next);
    };
    look();
    return () => cancelAnimationFrame(frame);
  }, [i, stops, nav, end]);

  // the page behind stays still under a finger or a mouse wheel
  useEffect(() => {
    const el = root.current;
    const still = (e) => e.preventDefault();
    el.addEventListener('wheel', still, { passive: false });
    el.addEventListener('touchmove', still, { passive: false });
    return () => { el.removeEventListener('wheel', still); el.removeEventListener('touchmove', still); };
  }, []);

  const shown = at?.i ?? 0;
  const { title, text } = stops[shown];
  const last = shown === stops.length - 1;
  const go = (by) => {
    if (!at || at.i !== i) return;   // still on the way to the next stop
    if (by > 0 && last) { end(); return; }
    step.current = by;
    setI(i + by);
  };

  return (
    <section ref={root} role="dialog" aria-modal="true" aria-label={t('סיור באפליקציה')} tabIndex={-1} className="tour">
      <div ref={dim} className={`tour-dim ${at ? '' : 'all'}`}>
        {at && <div className="tour-hole" aria-hidden="true" onClick={() => go(1)} style={{ left: at.hole[0], top: at.hole[1], width: at.hole[2], height: at.hole[3] }} />}
      </div>
      <div ref={box} className="tour-box" style={at ? { left: at.box[0], top: at.box[1] } : { visibility: 'hidden' }}>
        {at?.side && <span className={`tour-tip ${at.side}`} style={{ left: at.tip }} aria-hidden="true" />}
        <div className="tour-bar" role="img" aria-label={t('תחנה {0} מתוך {1}', [shown + 1, stops.length])}><span style={{ width: `${((shown + 1) / stops.length) * 100}%` }} /></div>
        <div aria-live="polite">
          <h2 className="h2">{title}</h2>
          <p>{text}</p>
        </div>
        <div className="row between gap8 wrap">
          {last && !signed
            ? <button type="button" className="btn-link" onClick={() => end('/login?mode=signup')}>{t('להרשמה')}</button>
            : last ? <span /> : <button type="button" className="btn-link muted" onClick={() => end()}>{t('דילוג')}</button>}
          <div className="row gap8">
            {shown > 0 && <button type="button" className="btn btn-outline btn-sm" onClick={() => go(-1)}>{t('חזרה')}</button>}
            <button type="button" className="btn btn-primary btn-sm" onClick={() => go(1)}>{last ? t('סיום') : t('הבא')}</button>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function Tour() {
  const { user, profile, ready } = useAuth();
  const { pathname } = useLocation();
  const [on, setOn] = useState(false);
  const known = ready && (!user || !!profile?.terms_accepted_at);   // after Google's sign-in, first the missing details
  const id = user?.id;
  const saved = !!user?.user_metadata?.tour_seen;
  const sent = useRef('');   // the account it was already saved on, so it is sent once

  const remember = useCallback(() => {
    markSeen();
    if (!id || saved || sent.current === id) return;
    sent.current = id;
    supabase.auth.updateUser({ data: { tour_seen: true } }).catch(() => {});   // no connection: the next visit tries again
  }, [id, saved]);

  useEffect(() => {
    const device = seen();
    if (!known || device === null) return undefined;
    if (saved || (id && device)) { remember(); return undefined; }   // each one learns from the other
    if (device || pathname !== '/') return undefined;
    if (!id) { setOn(true); return undefined; }
    // What this device knows about her account may be an hour old: ask, so a tour she just saw on her phone isn't shown on the computer.
    let alive = true;
    supabase.auth.getUser().then(({ data }) => {
      if (!alive || !data?.user) return;
      if (data.user.user_metadata?.tour_seen) markSeen(); else setOn(true);
    }).catch(() => {});
    return () => { alive = false; };
  }, [known, id, saved, pathname, remember]);

  useEffect(() => {
    const open = () => setOn(true);
    window.addEventListener(START, open);
    return () => window.removeEventListener(START, open);
  }, []);
  const end = useCallback(() => setOn(false), []);
  return on ? <Stops signed={!!user} onShown={remember} onEnd={end} /> : null;
}
