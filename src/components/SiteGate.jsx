import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { t } from '../lib/i18n.js';

// "Under construction" page. While maintenance mode is on (set by a manager in the admin),
// the site opens only with the access code. The code is checked by the server.
const KEY = 'lidress_access_code';
const readCode = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
const saveCode = (v) => { try { localStorage.setItem(KEY, v); } catch { /* private mode */ } };
// Whoever was let in last time sees the site at once, and the check runs in the background.
const PASS = 'lidress_gate_ok';
const readPass = () => { try { return localStorage.getItem(PASS) === '1'; } catch { return false; } };
// The page files say so themselves while the site is open to all (tools/seo/pages.mjs), so a visitor, and Google,
// get the page at once even when the check is slow or fails.
const builtOpen = () => typeof document === 'undefined' || document.documentElement.dataset.site === 'open';
const savePass = (ok) => { try { if (ok) localStorage.setItem(PASS, '1'); else localStorage.removeItem(PASS); } catch { /* private mode */ } };

function setNoIndex() {
  if (document.querySelector('meta[name="robots"]')) return;
  const m = document.createElement('meta');
  m.name = 'robots'; m.content = 'noindex';
  document.head.appendChild(m);
}

export default function SiteGate({ children }) {
  const [state, setState] = useState(() => (builtOpen() || readPass() ? 'open' : 'checking')); // checking | open | closed | offline
  const [showForm, setShowForm] = useState(false);
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function check() {
    const { data, error } = await supabase.rpc('site_gate', { p_code: readCode() || null });
    // no answer from the server is not "closed": keep whoever is in, and offer the others another try
    if (error) { setState((s) => (s === 'open' ? s : 'offline')); return; }
    savePass(!!data?.ok);
    setState(data?.ok ? 'open' : 'closed');
  }
  useEffect(() => { check(); }, []);
  useEffect(() => { if (state === 'closed') setNoIndex(); }, [state]);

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
    setState('open');
  }

  if (state === 'open') return children;
  if (state === 'checking') return <div className="gate" aria-busy="true" />;

  if (state === 'offline') {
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

  return (
    <main className="gate">
      <div className="gate-card">
        <img src={import.meta.env.BASE_URL + 'brand/logo_full.png'} alt="LiDress Showroom" className="gate-logo" />
        <h1 className="gate-title">{t("האתר בשיפוצים")}</h1>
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
    </main>
  );
}
