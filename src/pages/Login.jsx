import { useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { TopBar, ErrorBox } from '../components/ui.jsx';
import TermsLink from '../components/TermsLink.jsx';
import ConfirmMail, { rememberNext } from '../components/ConfirmMail.jsx';
import { supabase, errorText } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { CITIES, cleanPhone, safeNext, validPhone } from '../lib/format.js';
import { goToGoogle } from '../lib/google.js';
import { GOOGLE_CLIENT_ID, GOOGLE_LOGIN } from '../config.js';
import { t } from '../lib/i18n.js';

// Where Supabase sends people back after Google or an email link (the site's address: the only one Supabase accepts).
const RETURN_URL = typeof window === 'undefined' ? '' : window.location.origin + import.meta.env.BASE_URL;

function GoogleLogo() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

export default function Login() {
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const { user } = useAuth();
  const nav = useNavigate();
  const [mode, setMode] = useState(['signup', 'forgot'].includes(params.get('mode')) ? params.get('mode') : 'login');
  const [f, setF] = useState({ email: '', password: '', first_name: '', city: '', phone: '', terms: false, marketing: false });
  const [err, setErr] = useState(params.get('failed') === 'google' ? t("הכניסה עם Google לא הושלמה. אפשר לנסות שוב.") : '');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(null);   // the email still has to be confirmed: { email, sent }
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  async function submit(e) {
    e.preventDefault();
    setErr(''); setInfo('');
    if (mode === 'signup') {
      if (!f.first_name.trim()) return setErr(t("חסר שם פרטי."));
      if (!f.city.trim()) return setErr(t("חסרה עיר."));
      if (!validPhone(f.phone)) return setErr(t("מספר הנייד צריך להיות ישראלי, למשל 050-1234567."));
      if (!f.terms) return setErr(t("צריך לאשר את תנאי השימוש ומדיניות הפרטיות."));
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) return setErr(t("צריך מייל תקין."));
    if (mode === 'login' && !f.password) return setErr(t("חסרה סיסמה."));
    if (mode === 'signup' && f.password.length < 6) return setErr(t("הסיסמה צריכה להיות באורך 6 תווים לפחות."));
    if (mode === 'forgot') {
      setBusy(true);
      const { error } = await supabase.auth.resetPasswordForEmail(f.email.trim(), { redirectTo: RETURN_URL });
      setBusy(false);
      if (error) return setErr(errorText(error));
      return setInfo(t("אם יש חשבון עם המייל הזה, נשלח אלייך קישור לבחירת סיסמה חדשה. כדאי לבדוק גם בספאם."));
    }
    setBusy(true);
    const res = mode === 'login'
      ? await supabase.auth.signInWithPassword({ email: f.email.trim(), password: f.password })
      : await supabase.auth.signUp({
          email: f.email.trim(), password: f.password,
          options: {
            emailRedirectTo: RETURN_URL,
            data: { first_name: f.first_name.trim(), city: f.city.trim(), phone: cleanPhone(f.phone), terms_accepted: true, marketing_opt_in: f.marketing },
          },
        });
    setBusy(false);
    if (res.error && /not confirmed/i.test(res.error.message)) { rememberNext(next); return setWaiting({ email: f.email.trim(), sent: false }); }
    if (res.error) return setErr(errorText(res.error));
    if (!res.data.session) {
      // with email confirmation on, Supabase answers "sent" for an address that already has an account, with no identities
      if (res.data.user?.identities?.length === 0) return setErr(t("כבר יש חשבון עם המייל הזה. אפשר להתחבר."));
      rememberNext(next);
      return setWaiting({ email: f.email.trim(), sent: true });
    }
    nav(next, { replace: true });
  }

  const change = (m) => { setMode(m); setErr(''); setInfo(''); };
  if (user) return <Navigate to={next} replace />;
  if (waiting) {
    return (
      <>
        <TopBar title={t("אישור המייל")} to="/" />
        <main className="page pad stack18">
          <img src={import.meta.env.BASE_URL + 'brand/logo_full.png'} alt="LiDress Showroom" className="login-logo" />
          <ConfirmMail {...waiting} returnUrl={RETURN_URL} onBack={() => setWaiting(null)}
            onDone={async () => (await supabase.auth.signInWithPassword({ email: waiting.email, password: f.password })).error} />
        </main>
      </>
    );
  }

  return (
    <>
      <TopBar title={mode === 'login' ? t("כניסה") : mode === 'forgot' ? t("שחזור סיסמה") : t("הרשמה")} to="/" />
      <main className="page pad stack18">
        <img src={import.meta.env.BASE_URL + 'brand/logo_full.png'} alt="LiDress Showroom" className="login-logo" />
        {GOOGLE_LOGIN && mode !== 'forgot' && (
          <>
            <button type="button" className="btn btn-google btn-block" disabled={busy} onClick={async () => {
              setErr('');
              try { sessionStorage.setItem('lidress_next', next); } catch { /* private mode */ }
              if (GOOGLE_CLIENT_ID) return goToGoogle().catch((e) => setErr(errorText(e)));
              const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: RETURN_URL } });
              if (error) setErr(errorText(error));
            }}><GoogleLogo /> {t("המשך עם Google")}</button>
            <div className="or-line"><span>{t("או עם מייל")}</span></div>
          </>
        )}
        {mode !== 'forgot' && <div role="tablist" className="seg">
          <button type="button" role="tab" aria-selected={mode === 'login'} onClick={() => change('login')}>{t("כניסה")}</button>
          <button type="button" role="tab" aria-selected={mode === 'signup'} onClick={() => change('signup')}>{t("הרשמה")}</button>
        </div>}
        {mode === 'forgot' && <p className="muted" style={{ margin: 0 }}>{t("נשלח אלייך קישור במייל, ודרכו בוחרים סיסמה חדשה.")}</p>}
        <form onSubmit={submit} className="stack14" noValidate>
          {mode === 'signup' && (
            <>
              <label className="field">{t("שם פרטי")}
                <input value={f.first_name} onChange={set('first_name')} maxLength={40} autoComplete="given-name" required />
              </label>
              <div className="grid2 gap10">
                <label className="field">{t("עיר")}
                  <input value={f.city} onChange={set('city')} maxLength={40} list="cities" autoComplete="address-level2" required />
                </label>
                <label className="field">{t("נייד")}
                  <input value={f.phone} onChange={set('phone')} type="tel" inputMode="tel" dir="ltr" placeholder="050-1234567" autoComplete="tel" required />
                </label>
              </div>
              <datalist id="cities">{CITIES.map((c) => <option key={c} value={c} />)}</datalist>
            </>
          )}
          <label className="field">{t("מייל")}
            <input value={f.email} onChange={(e) => { setInfo(''); set('email')(e); }} type="email" dir="ltr" autoComplete="email" required />
          </label>
          {mode !== 'forgot' && <label className="field">{t("סיסמה")}
            <input value={f.password} onChange={set('password')} type="password" dir="ltr" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={6} required />
            {mode === 'signup' && <span className="hint">{t("6 תווים לפחות")}</span>}
          </label>}
          {mode === 'signup' && (
            <>
              <label className="check">
                <input type="checkbox" checked={f.terms} onChange={set('terms')} />
                <span>{t("קראתי ואני מאשרת את")} <TermsLink>{t("תנאי השימוש, מדיניות הפרטיות וכללי הקהילה")}</TermsLink> {t("(חובה)")}</span>
              </label>
              <label className="check">
                <input type="checkbox" checked={f.marketing} onChange={set('marketing')} />
                <span>{t("אשמח לקבל עדכונים ומבצעים במייל ובמסרון (לא חובה, אפשר לבטל בכל רגע)")}</span>
              </label>
            </>
          )}
          <ErrorBox>{err}</ErrorBox>
          {info && <p className="okbox" role="status">{info}</p>}
          {/* asking twice would cancel the link that is already on its way */}
          {!(mode === 'forgot' && info) && <button className="btn btn-primary btn-block" disabled={busy}>{busy ? t("רגע…") : mode === 'login' ? t("כניסה") : mode === 'forgot' ? t("שליחת קישור") : t("יצירת חשבון")}</button>}
          {mode === 'login' && <button type="button" className="btn-link small" onClick={() => change('forgot')}>{t("שכחתי סיסמה")}</button>}
          {mode === 'forgot' && <button type="button" className="btn-link small" onClick={() => change('login')}>{t("חזרה לכניסה")}</button>}
        </form>
        <p className="muted small center">{t("הטלפון שלך לא מוצג בפרופיל הציבורי. הוא נחשף רק לצד השני בהזמנה, אחרי תשלום.")}</p>
      </main>
    </>
  );
}
