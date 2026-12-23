import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { TopBar, ErrorBox, Loader } from '../components/ui.jsx';
import { supabase, errorText } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { t } from '../lib/i18n.js';

// Choosing a new password, after the link from the "forgot password" email. A link of the form
// /reset?token_hash=… works on any device; the older form works only in the browser that asked for it.
export default function Reset() {
  const { user, ready } = useAuth();
  const nav = useNavigate();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [params, setParams] = useSearchParams();
  const token = params.get('token_hash');
  const [checking, setChecking] = useState(!!token);
  const used = useRef(false);

  useEffect(() => {
    if (!token || used.current) return;
    used.current = true;   // the link works once
    supabase.auth.verifyOtp({ token_hash: token, type: 'recovery' }).then(() => { setParams({}, { replace: true }); setChecking(false); });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  async function submit(e) {
    e.preventDefault();
    setErr('');
    if (pw.length < 6) return setErr(t("הסיסמה צריכה להיות באורך 6 תווים לפחות."));
    if (pw !== pw2) return setErr(t("הסיסמאות לא זהות."));
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) return setErr(errorText(error));
    setDone(true);
    setTimeout(() => nav('/', { replace: true }), 1500);
  }

  return (
    <>
      <TopBar title={t("סיסמה חדשה")} to="/" />
      <main className="page pad stack16">
        {(checking || !ready) && <Loader />}
        {ready && !checking && !user && (
          <div className="stack14">
            <p className="errbox" role="alert">{t("הקישור לא עובד: הוא פג, כבר נוצל, או שנפתח במכשיר או בדפדפן אחר מזה שביקש אותו.")}</p>
            <p className="body">{t("אפשר לבקש קישור חדש, ולפתוח אותו באותו מכשיר ובאותו דפדפן.")}</p>
            <Link to="/login?mode=forgot" className="btn btn-primary btn-block">{t("שליחת קישור חדש")}</Link>
          </div>
        )}
        {user && !checking && !done && (
          <form onSubmit={submit} className="stack14">
            <label className="field">{t("סיסמה חדשה")}<input type="password" dir="ltr" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /><span className="hint">{t("6 תווים לפחות")}</span></label>
            <label className="field">{t("שוב, לאימות")}<input type="password" dir="ltr" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></label>
            <ErrorBox>{err}</ErrorBox>
            <button className="btn btn-primary btn-block" disabled={busy}>{busy ? t("שומרת…") : t("שמירת הסיסמה")}</button>
          </form>
        )}
        {done && <p className="okbox" role="status">{t("הסיסמה עודכנה.")}</p>}
      </main>
    </>
  );
}
