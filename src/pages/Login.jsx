import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { TopBar, ErrorBox } from '../components/ui.jsx';
import { supabase, errorText } from '../lib/supabase.js';
import { CITIES, validPhone } from '../lib/format.js';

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
    setBusy(true);
    const res = mode === 'login'
      ? await supabase.auth.signInWithPassword({ email: f.email.trim(), password: f.password })
      : await supabase.auth.signUp({
          email: f.email.trim(), password: f.password,
          options: {
            emailRedirectTo: window.location.origin + window.location.pathname,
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
      <TopBar title={mode === 'login' ? 'כניסה' : 'הרשמה'} to="/" />
      <main className="page pad stack18">
        <img src={import.meta.env.BASE_URL + 'brand/logo_full.png'} alt="LiDress Showroom" className="login-logo" />
        <div role="tablist" className="seg">
          <button type="button" role="tab" aria-selected={mode === 'login'} onClick={() => setMode('login')}>כניסה</button>
          <button type="button" role="tab" aria-selected={mode === 'signup'} onClick={() => setMode('signup')}>הרשמה</button>
        </div>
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
          <label className="field">סיסמה
            <input value={f.password} onChange={set('password')} type="password" dir="ltr" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={6} required />
            {mode === 'signup' && <span className="hint">6 תווים לפחות</span>}
          </label>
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
          <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'רגע…' : mode === 'login' ? 'כניסה' : 'יצירת חשבון'}</button>
        </form>
        <p className="muted small center">הטלפון שלך לא מוצג בפרופיל הציבורי. הוא נחשף רק לצד השני בהזמנה, אחרי תשלום.</p>
      </main>
    </>
  );
}
