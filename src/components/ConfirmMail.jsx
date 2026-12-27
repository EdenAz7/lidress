import { useState } from 'react';
import { ErrorBox } from './ui.jsx';
import { supabase, errorText } from '../lib/supabase.js';
import { t } from '../lib/i18n.js';

const KEY = 'lidress_confirm_next';

// The email's link opens in a new tab, or in another browser: where she was going is kept on the device for a day.
export function rememberNext(next) {
  try { localStorage.setItem(KEY, JSON.stringify({ next, at: Date.now() })); } catch { /* private mode */ }
}
export function takeNext() {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) || 'null');
    localStorage.removeItem(KEY);
    if (kept && Date.now() - kept.at < 24 * 3600 * 1000) return kept.next;
  } catch { /* private mode */ }
  return '/';
}

// Shown instead of the form until she opens the link in the confirmation email. `sent` is false when she tries to
// sign in to an account that was never confirmed: no email has just gone out, so she asks for one.
export default function ConfirmMail({ email, sent, returnUrl, onDone, onBack }) {
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  async function resend() {
    setErr(''); setInfo(''); setBusy(true);
    const { error } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: returnUrl } });
    setBusy(false);
    if (error) return setErr(errorText(error));
    setInfo(t("שלחנו לך מייל נוסף. הקישור מהמייל הקודם כבר לא עובד."));
  }

  async function done() {
    setErr(''); setInfo(''); setBusy(true);
    const error = await onDone();
    setBusy(false);
    if (error) setErr(/not confirmed/i.test(error.message) ? t("המייל עוד לא אושר. צריך ללחוץ על הקישור שבמייל.") : errorText(error));
  }

  return (
    <div className="stack14 confirm-mail">
      <h2 className="h2">{sent ? t("עוד צעד אחד: לאשר את המייל") : t("המייל שלך עוד לא אושר")}</h2>
      <p className="body" style={{ margin: 0 }}>
        {sent ? t("שלחנו מייל אל") : t("כדי להיכנס צריך לאשר את הכתובת")} <strong dir="ltr">{email}</strong>.{' '}
        {sent ? t("לוחצים על הקישור שבו, והחשבון שלך מוכן.") : t("אפשר לשלוח לך עכשיו מייל עם קישור לאישור.")}
      </p>
      {sent && <p className="muted small" style={{ margin: 0 }}>{t("לא רואה אותו? כדאי לבדוק גם בספאם. ככה נדע שהודעות על ההזמנות שלך יגיעו אלייך.")}</p>}
      <ErrorBox>{err}</ErrorBox>
      {info && <p className="okbox" role="status">{info}</p>}
      {sent || info
        ? <><button type="button" className="btn btn-primary btn-block" disabled={busy} onClick={done}>{busy ? t("רגע…") : t("אישרתי, אפשר להיכנס")}</button>
          <button type="button" className="btn btn-outline btn-block" disabled={busy} onClick={resend}>{t("שליחת המייל שוב")}</button></>
        : <button type="button" className="btn btn-primary btn-block" disabled={busy} onClick={resend}>{busy ? t("רגע…") : t("שליחת מייל לאישור")}</button>}
      <button type="button" className="btn-link small" onClick={onBack}>{t("הכתובת לא נכונה? חזרה לטופס")}</button>
    </div>
  );
}
