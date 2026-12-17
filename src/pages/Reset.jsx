import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { TopBar, ErrorBox } from '../components/ui.jsx';
import { supabase, errorText } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';

// Choosing a new password, after the link from the "forgot password" email.
export default function Reset() {
  const { user, ready } = useAuth();
  const nav = useNavigate();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setErr('');
    if (pw.length < 6) return setErr('הסיסמה צריכה להיות באורך 6 תווים לפחות.');
    if (pw !== pw2) return setErr('הסיסמאות לא זהות.');
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) return setErr(errorText(error));
    setDone(true);
    setTimeout(() => nav('/', { replace: true }), 1500);
  }

  return (
    <>
      <TopBar title="סיסמה חדשה" to="/" />
      <main className="page pad stack16">
        {ready && !user && (
          <p className="errbox">הקישור פג או כבר נוצל. אפשר לבקש קישור חדש ב<Link to="/login">מסך הכניסה</Link>, בלחיצה על ״שכחתי סיסמה״.</p>
        )}
        {user && !done && (
          <form onSubmit={submit} className="stack14">
            <label className="field">סיסמה חדשה<input type="password" dir="ltr" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /><span className="hint">6 תווים לפחות</span></label>
            <label className="field">שוב, לאימות<input type="password" dir="ltr" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></label>
            <ErrorBox>{err}</ErrorBox>
            <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'שומרת…' : 'שמירת הסיסמה'}</button>
          </form>
        )}
        {done && <p className="okbox" role="status">הסיסמה עודכנה.</p>}
      </main>
    </>
  );
}
