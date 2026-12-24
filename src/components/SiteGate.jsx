import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { supabase } from '../lib/supabase.js';
import { t } from '../lib/i18n.js';
import { pageView } from '../lib/analytics.js';
import { APP_PATHS, pageAt } from '../lib/seo.js';
import ClosedInfo, { closedPage } from './ClosedInfo.jsx';
import CookieNotice from './CookieNotice.jsx';

// "Under construction" page. While maintenance mode is on (set by a manager in the admin),
// the site opens only with the access code. The code is checked by the server.
// Pages that Google may already show have their texts under the card (ClosedInfo.jsx).
const KEY = 'lidress_access_code';
const readCode = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
const saveCode = (v) => { try { localStorage.setItem(KEY, v); } catch { /* private mode */ } };
// Whoever was let in last time sees the site at once, and the check runs in the background.
const PASS = 'lidress_gate_ok';
const readPass = () => { try { return localStorage.getItem(PASS) === '1'; } catch { return false; } };
// The page files say so themselves while the site is open to all (tools/seo/pages.mjs), so a visitor, and Google,
// get the page at once even when the check is slow or fails.
const builtOpen = () => typeof document === 'undefined' || document.documentElement.dataset.site === 'open';
// They say "closed" too. A visitor with no code then gets the card at once: it is already drawn in the file.
const builtClosed = () => document.documentElement.dataset.site === 'closed';
const savePass = (ok) => { try { if (ok) localStorage.setItem(PASS, '1'); else localStorage.removeItem(PASS); } catch { /* private mode */ } };

function setNoIndex() {
  if (document.querySelector('meta[name="robots"]')) return;
  const m = document.createElement('meta');
  m.name = 'robots'; m.content = 'noindex';
  document.head.appendChild(m);
}

// Visitors who only met this screen are counted too (after they agree), and their page names say so in Google Analytics.
function countClosed(pathname) {
  const path = pathname.replace(/(.)\/+$/, '$1'), page = pageAt(path);
  const known = page || APP_PATHS.includes(path) || /^\/(d|r|u|publish|admin|unsubscribe)\//.test(path);
  pageView(known ? path : '/404', 'בשיפוצים' + (page ? `: ${page.title}` : ''));
}

export default function SiteGate({ children }) {
  const { pathname } = useLocation();
  const [state, setState] = useState(() => (builtOpen() || readPass() ? 'open' : builtClosed() && !readCode() ? 'closed' : 'checking')); // checking | open | closed | offline

  async function check() {
    const { data, error } = await supabase.rpc('site_gate', { p_code: readCode() || null });
    // no answer from the server is not "closed": keep what is on the screen, and offer the others another try
    if (error) { setState((s) => (s === 'checking' ? 'offline' : s)); return; }
    savePass(!!data?.ok);
    setState(data?.ok ? 'open' : 'closed');
    if (!data?.ok) countClosed(pathname);
  }
  useEffect(() => { check(); }, []);
  useEffect(() => { if (state === 'closed' && !closedPage(pathname)) setNoIndex(); }, [state, pathname]);

  if (state === 'open') return children;
  if (state === 'checking') return <div className="gate" aria-busy="true" />;
  if (state === 'closed') return <><Closed pathname={pathname} onCode={() => setState('open')} /><CookieNotice /></>;
  return (
    <main className="gate">
      <div className="gate-card">
        <img src={import.meta.env.BASE_URL + 'brand/logo_full.png'} alt="LiDress Showroom" className="gate-logo" />
        <h1 className="gate-title">{t("אין חיבור כרגע")}</h1>
        <p className="gate-text">{t("לא הצלחנו להגיע לאתר. כדאי לבדוק את האינטרנט ולנסות שוב.")}</p>
        <button type="button" className="btn btn-primary" onClick={() => { setState('checking'); check(); }}>{t("לנסות שוב")}</button>
      </div>
    </main>
  );
}

// Also drawn into the page files while the site is closed (entry-render.jsx).
export function Closed({ pathname, onCode }) {
  const [showForm, setShowForm] = useState(false);
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const page = closedPage(pathname);
  const Title = page ? 'p' : 'h1';   // one main heading: the name of the page, when it has texts

  async function submit(e) {
    e.preventDefault();
    const c = code.trim();
    if (!c) return setErr(t("צריך להקליד קוד."));
    setBusy(true); setErr('');
    const { data, error } = await supabase.rpc('site_gate', { p_code: c });
    setBusy(false);
    if (error) return setErr(t("אין חיבור לשרת כרגע. אפשר לנסות שוב בעוד רגע."));
    if (!data?.ok) return setErr(t("הקוד לא נכון. אפשר לנסות שוב."));
    saveCode(c); savePass(true);
    onCode();
  }

  return (
    <main className={page ? 'gate gate-long' : 'gate'}>
      <div className="gate-card">
        <img src={import.meta.env.BASE_URL + 'brand/logo_full.png'} alt="LiDress Showroom" className="gate-logo" />
        <Title className="gate-title">{t("האתר בשיפוצים")}</Title>
        <p className="gate-text">{t("אנחנו מסיימים את ההכנות ל-LiDress Showroom, המקום להשכיר ולשכור שמלות לאירוע. נפתח בקרוב.")}</p>
        {!showForm ? (
          <button type="button" className="btn-link gate-link" onClick={() => setShowForm(true)}>{t("יש לי קוד גישה")}</button>
        ) : (
          <form className="gate-form" onSubmit={submit} noValidate>
            <label className="field">{t("קוד גישה")}
              <input value={code} onChange={(e) => setCode(e.target.value.replace(/\s/g, '').slice(0, 12))}
                inputMode="numeric" autoComplete="off" autoFocus dir="ltr" className="gate-input"
                aria-invalid={!!err} aria-describedby={err ? 'gate-err' : undefined} />
            </label>
            {err && <p id="gate-err" className="err-text" role="alert">{err}</p>}
            <button className="btn btn-primary" disabled={busy}>{busy ? t("בודקת…") : t("כניסה")}</button>
          </form>
        )}
      </div>
      {page && <ClosedInfo page={page} />}
    </main>
  );
}
