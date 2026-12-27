import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { TopBar, Loader } from '../components/ui.jsx';
import { takeNext } from '../components/ConfirmMail.jsx';
import { supabase } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { safeNext } from '../lib/format.js';
import { t } from '../lib/i18n.js';

// The link in the "confirm your email" message: /confirm?token_hash=…&type=email. It works once, on any device,
// and signs her in there.
export default function Confirm() {
  const { user, ready } = useAuth();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const token = params.get('token_hash');
  const [state, setState] = useState(token ? 'checking' : 'bad');
  const used = useRef(false);

  useEffect(() => {
    if (!token || used.current) return;
    used.current = true;
    supabase.auth.verifyOtp({ token_hash: token, type: 'email' }).then(({ error }) => {
      setParams({}, { replace: true });
      setState(error ? 'bad' : 'good');
      if (!error) { const next = safeNext(takeNext()); setTimeout(() => nav(next, { replace: true }), 1800); }
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  return (
    <>
      <TopBar title={t("אישור המייל")} to="/" />
      <main className="page pad stack16">
        {(state === 'checking' || !ready) && <Loader />}
        {ready && state === 'good' && <p className="okbox" role="status">{t("המייל אושר, והחשבון שלך מוכן. נרשמת באפליקציה? אפשר לחזור אליה ולהיכנס.")}</p>}
        {ready && state === 'bad' && (user
          ? <><p className="okbox" role="status">{t("את כבר מחוברת, אין צורך לאשר שוב.")}</p><Link to="/" className="btn btn-primary btn-block">{t("לעמוד הבית")}</Link></>
          : <div className="stack14">
              <p className="errbox" role="alert">{t("הקישור לא עובד: הוא פג, או שכבר לחצת עליו.")}</p>
              <p className="body">{t("כבר אישרת? פשוט להתחבר. אם לא, אחרי ניסיון כניסה אפשר לבקש מייל חדש.")}</p>
              <Link to="/login" className="btn btn-primary btn-block">{t("לכניסה")}</Link>
            </div>)}
      </main>
    </>
  );
}
