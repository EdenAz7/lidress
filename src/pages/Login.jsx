import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { TopBar, ErrorBox } from '../components/ui.jsx';
import { supabase, errorText } from '../lib/supabase.js';
import { CITIES, validPhone } from '../lib/format.js';
import { GOOGLE_LOGIN } from '../config.js';

// Where Supabase sends people back after Google or an email link (the site address, without the #/route).
const RETURN_URL = window.location.origin + window.location.pathname;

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
  const next = params.get('next') || '/';
  const nav = useNavigate();
  const [mode, setMode] = useState('login');
  const [f, setF] = useState({ email: '', password: '', first_name: '', city: '', phone: '', terms: false, marketing: false });
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  async function submit(e) {
    e.preventDefault();
    setErr(''); setInfo('');
    if (mode === 'signup') {
      if (!f.first_name.trim()) return setErr('חסר שם פרטי.');
      if (!f.city.trim()) return setErr('חסרה עיר.');
      if (!validPhone(f.phone)) return setErr('מספר הנייד צריך להיות ישראלי, למשל 050-1234567.');
      if (!f.terms) return setErr('צריך לאשר את תנאי השימוש ומדיניות הפרטיות.');
    }
    if (mode === 'forgot') {
      if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) return setErr('צריך מייל תקין.');
      setBusy(true);
      const { error } = await supabase.auth.resetPasswordForEmail(f.email.trim(), { redirectTo: RETURN_URL });
      setBusy(false);
      if (error) return setErr(errorText(error));
      return setInfo('אם יש חשבון עם המייל הזה, נשלח אלייך קישור לבחירת סיסמה חדשה. כדאי לבדוק גם בספאם.');
    }
    setBusy(true);
    const res = mode === 'login'
      ? await supabase.auth.signInWithPassword({ email: f.email.trim(), password: f.password })
      : await supabase.auth.signUp({
          email: f.email.trim(), password: f.password,
          options: {
            emailRedirectTo: RETURN_URL,
            data: { first_name: f.first_name.trim(), city: f.city.trim(), phone: f.phone.replace(/[\s-]/g, ''), terms_accepted: true, marketing_opt_in: f.marketing },
          },
        });
    setBusy(false);
    if (res.error) return setErr(errorText(res.error));
    if (!res.data.session) return setInfo('נשלח אלייך מייל לאישור החשבון. אחרי האישור אפשר להתחבר.');
    nav(next, { replace: true });
  }

  return (
    <>
      <TopBar title={mode === 'login' ? 'כניסה' : mode === 'forgot' ? 'שחזור סיסמה' : 'הרשמה'} to="/" />
      <main className="page pad stack18">
        <img src={import.meta.env.BASE_URL + 'brand/logo_full.png'} alt="LiDress Showroom" className="login-logo" />
        {GOOGLE_LOGIN && mode !== 'forgot' && (
          <>
            <button type="button" className="btn btn-google btn-block" disabled={busy} onClick={async () => {
              setErr('');
              try { sessionStorage.setItem('lidress_next', next); } catch { /* private mode */ }
              const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: RETURN_URL } });
              if (error) setErr(errorText(error));
            }}><GoogleLogo /> המשך עם Google</button>
            <div className="or-line"><span>או עם מייל</span></div>
          </>
        )}
        {mode !== 'forgot' && <div role="tablist" className="seg">
          <button type="button" role="tab" aria-selected={mode === 'login'} onClick={() => setMode('login')}>כניסה</button>
          <button type="button" role="tab" aria-selected={mode === 'signup'} onClick={() => setMode('signup')}>הרשמה</button>
        </div>}
        {mode === 'forgot' && <p className="muted" style={{ margin: 0 }}>נשלח אלייך קישור במייל, ודרכו בוחרים סיסמה חדשה.</p>}
        <form onSubmit={submit} className="stack14" noValidate>
          {mode === 'signup' && (
            <>
              <label className="field">שם פרטי
                <input value={f.first_name} onChange={set('first_name')} autoComplete="given-name" required />
              </label>
              <div className="grid2 gap10">
                <label className="field">עיר
                  <input value={f.city} onChange={set('city')} list="cities" autoComplete="address-level2" required />
                </label>
                <label className="field">נייד
                  <input value={f.phone} onChange={set('phone')} type="tel" inputMode="tel" dir="ltr" placeholder="050-1234567" autoComplete="tel" required />
                </label>
              </div>
              <datalist id="cities">{CITIES.map((c) => <option key={c} value={c} />)}</datalist>
            </>
          )}
          <label className="field">מייל
            <input value={f.email} onChange={set('email')} type="email" dir="ltr" autoComplete="email" required />
          </label>
          {mode !== 'forgot' && <label className="field">סיסמה
            <input value={f.password} onChange={set('password')} type="password" dir="ltr" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={6} required />
            {mode === 'signup' && <span className="hint">6 תווים לפחות</span>}
          </label>}
          {mode === 'signup' && (
            <>
              <label className="check">
                <input type="checkbox" checked={f.terms} onChange={set('terms')} />
                <span>קראתי ואני מאשרת את <Link to="/terms">תנאי השימוש, מדיניות הפרטיות וכללי הקהילה</Link> (חובה)</span>
              </label>
              <label className="check">
                <input type="checkbox" checked={f.marketing} onChange={set('marketing')} />
                <span>אשמח לקבל עדכונים ומבצעים במייל ובמסרון (לא חובה, אפשר לבטל בכל רגע)</span>
              </label>
            </>
          )}
          <ErrorBox>{err}</ErrorBox>
          {info && <p className="okbox" role="status">{info}</p>}
          <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'רגע…' : mode === 'login' ? 'כניסה' : mode === 'forgot' ? 'שליחת קישור' : 'יצירת חשבון'}</button>
          {mode === 'login' && <button type="button" className="btn-link small" onClick={() => { setMode('forgot'); setErr(''); setInfo(''); }}>שכחתי סיסמה</button>}
          {mode === 'forgot' && <button type="button" className="btn-link small" onClick={() => { setMode('login'); setErr(''); setInfo(''); }}>חזרה לכניסה</button>}
        </form>
        <p className="muted small center">הטלפון שלך לא מוצג בפרופיל הציבורי. הוא נחשף רק לצד השני בהזמנה, אחרי תשלום.</p>
      </main>
    </>
  );
}
