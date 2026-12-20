import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { t } from '../lib/i18n.js';

// "Under construction" page. While maintenance mode is on (set by a manager in the admin),
// the site opens only with the access code. The code is checked by the server.
const KEY = 'lidress_access_code';
const readCode = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
const saveCode = (v) => { try { localStorage.setItem(KEY, v); } catch { /* private mode */ } };

function setNoIndex(on) {
  let m = document.querySelector('meta[name="robots"]');
  if (on && !m) { m = document.createElement('meta'); m.name = 'robots'; m.content = 'noindex'; document.head.appendChild(m); }
  if (!on && m) m.remove();
}

export default function SiteGate({ children }) {
  const [state, setState] = useState('checking'); // checking | open | closed
  const [showForm, setShowForm] = useState(false);
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase.rpc('site_gate', { p_code: readCode() || null }).then(({ data, error }) => {
      setState(!error && data?.ok ? 'open' : 'closed');
    });
  }, []);
  useEffect(() => { setNoIndex(state === 'closed'); }, [state]);

  async function submit(e) {
    e.preventDefault();
    const c = code.trim();
    if (!c) return setErr(t("צריך להקליד קוד."));
    setBusy(true); setErr('');
    const { data, error } = await supabase.rpc('site_gate', { p_code: c });
    setBusy(false);
    if (error) return setErr(t("אין חיבור לשרת כרגע. אפשר לנסות שוב בעוד רגע."));
    if (!data?.ok) return setErr(t("הקוד לא נכון. אפשר לנסות שוב."));
    saveCode(c);
    setState('open');
  }

  if (state === 'open') return children;
  if (state === 'checking') return <div className="gate" aria-busy="true" />;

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
