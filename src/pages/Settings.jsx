import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { TopBar, ErrorBox, Confirm } from '../components/ui.jsx';
import PushToggle from '../components/PushToggle.jsx';
import LangSwitch from '../components/LangSwitch.jsx';
import { supabase, errorText } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { MARKETING_OLD, MARKETING_TEXT, MARKETING_VERSION } from '../lib/marketing.js';
import { t, lang } from '../lib/i18n.js';

// [group in the database, title, what is in it, is there an email for it]
const GROUPS = [
  ['requests', t("בקשות ואישורים"), t("בקשה חדשה, שאלה על שמלה, אישור, דחייה ופקיעה"), true],
  ['rentals', t("מהלך ההשכרה"), t("תשלום, תיאום מועד, מסירה והחזרה"), true],
  ['reminders', t("תזכורות"), t("לפני מסירה, החזרה ומועד אחרון לתשובה"), true],
  ['chat', t("הודעות בצ׳אט"), '', false],
  ['reviews', t("דירוגים"), '', false],
];
const OPEN = ['pending', 'approved', 'paid', 'handed_over', 'returned', 'disputed'];

export default function Settings() {
  const { user, profile, reloadProfile } = useAuth();
  const [off, setOff] = useState({ email: [], push: [] });
  const [err, setErr] = useState('');
  const [delErr, setDelErr] = useState('');
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');

  useEffect(() => { if (profile) setOff({ email: profile.email_off || [], push: profile.push_off || [] }); }, [profile]);

  async function flip(channel, group) {
    const prev = off;
    const list = off[channel];
    const next = { ...off, [channel]: list.includes(group) ? list.filter((x) => x !== group) : [...list, group] };
    setOff(next); setErr('');
    const { error } = await supabase.rpc('set_my_notif_prefs', { p_email_off: next.email, p_push_off: next.push });
    if (error) { setOff(prev); return setErr(errorText(error)); }
    reloadProfile();
  }

  // A "yes" is always to the wording she sees now. A woman who agreed to the older, narrower wording keeps it until she widens it.
  const narrow = !!profile?.marketing_opt_in && profile.marketing_version !== MARKETING_VERSION;
  async function marketing(yes) {
    setErr('');
    const { error } = await supabase.from('profile_private').update(yes ? { marketing_opt_in: true, marketing_version: MARKETING_VERSION } : { marketing_opt_in: false }).eq('id', user.id);
    if (error) return setErr(errorText(error));
    reloadProfile();
  }

  // The team handles the request: rentals, payments and what must be kept are checked by a person.
  async function requestDeletion() {
    setBusy(true); setDelErr('');
    const { count, error: e1 } = await supabase.from('rentals').select('id', { count: 'exact', head: true })
      .or(`renter_id.eq.${user.id},owner_id.eq.${user.id}`).in('status', OPEN);
    let error = e1;
    if (!error && count > 0) error = { message: t("יש לך הזמנות פתוחות. אפשר לבקש מחיקה אחרי שהן מסתיימות או מתבטלות.") };
    if (!error) {
      const res = await supabase.rpc('submit_support_ticket', {
        p_name: profile?.first_name || user.email, p_email: user.email, p_category: 'account', p_subject: 'בקשה למחיקת חשבון',
        p_body: 'המשתמשת ביקשה למחוק את החשבון שלה דרך עמוד ההגדרות.', p_page: '/settings', p_user_agent: navigator.userAgent.slice(0, 300), p_lang: lang,
      });
      error = res.error;
      if (!error) setCode(res.data);
    }
    setBusy(false); setAsk(false);
    if (error) setDelErr(errorText(error));
  }

  const box = (channel, group, label) => (
    <input type="checkbox" checked={!off[channel].includes(group)} aria-label={label} onChange={() => flip(channel, group)} />
  );

  return (
    <>
      <TopBar title={t("הגדרות")} to="/me" />
      <main className="page pad stack22">
        <section className="stack10">
          <h2 className="h2">{t("שפה")}</h2>
          <div className="row between"><span className="muted small">{t("שפת האתר, המיילים וההתראות")}</span><LangSwitch /></div>
        </section>

        <section className="stack12">
          <h2 className="h2">{t("התראות")}</h2>
          <PushToggle />
          <table className="prefs">
            <thead><tr><th scope="col">{t("עדכון")}</th><th scope="col">{t("מייל")}</th><th scope="col">{t("טלפון")}</th></tr></thead>
            <tbody>
              {GROUPS.map(([g, title, text, mail]) => (
                <tr key={g}>
                  <th scope="row">{title}{text && <span className="muted small">{text}</span>}</th>
                  <td>{mail ? box('email', g, t("{0} במייל", [title])) : <><span className="muted" aria-hidden="true">—</span><span className="sr-only">{t("אין מייל")}</span></>}</td>
                  <td>{box('push', g, t("{0} לטלפון", [title]))}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small" style={{ margin: 0 }}>{t("ביטולים, איחורים, בירורים והודעות מהצוות נשלחים תמיד. באתר עצמו מופיעות כל ההתראות.")}</p>
          <label className="check"><input type="checkbox" checked={!!profile?.marketing_opt_in} onChange={(e) => marketing(e.target.checked)} /><span>{narrow ? MARKETING_OLD : MARKETING_TEXT}</span></label>
          {narrow && <button type="button" className="btn-link small" style={{ alignSelf: 'flex-start' }} onClick={() => marketing(true)}>{t("אני מסכימה לקבל אותם גם בוואטסאפ ובהתראות לטלפון")}</button>}
          <ErrorBox>{err}</ErrorBox>
        </section>

        <section className="stack10">
          <h2 className="h2">{t("חשבון")}</h2>
          <p className="muted small" style={{ margin: 0 }}>{t("את מחוברת עם")} <span dir="ltr">{user.email}</span>. {t("המייל מזהה את החשבון שלך, ולכן אי אפשר לשנות אותו.")}</p>
          <PasswordChange email={user.email} />
          <Link to="/terms" className="link-strong">{t("תנאי שימוש ופרטיות")}</Link>
          {code
            ? <p className="okbox" role="status">{t("הבקשה התקבלה, ומספר המעקב שלה {0}. הצוות יחזור אלייך במייל.", [code])}</p>
            : <button type="button" className="btn-link danger-text" style={{ alignSelf: 'flex-start' }} onClick={() => setAsk(true)}>{t("בקשה למחיקת החשבון")}</button>}
          <ErrorBox>{delErr}</ErrorBox>
        </section>
      </main>
      <Confirm open={ask} title={t("לבקש למחוק את החשבון?")} text={t("הבקשה נשלחת לצוות LiDress. החשבון לא נמחק מיד: הצוות יבדוק את הבקשה ויחזור אלייך במייל.")}
        confirmLabel={t("שליחת הבקשה")} busy={busy} onConfirm={requestDeletion} onCancel={() => setAsk(false)} />
    </>
  );
}

// Her email is the account's fixed name, and only the password can be changed: through the same emailed link as
// "forgot password", so whoever finds the phone open can't change it.
function PasswordChange({ email }) {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState('');
  async function send() {
    setErr(''); setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + import.meta.env.BASE_URL });
    setBusy(false);
    if (error) return setErr(errorText(error));
    setSent(true);
  }
  return (
    <>
      {sent
        ? <p className="okbox" role="status">{t("שלחנו לך מייל עם קישור לבחירת סיסמה חדשה. כדאי לבדוק גם בספאם.")}</p>
        : <button type="button" className="btn btn-outline btn-sm" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={send}>{busy ? t("רגע…") : t("שינוי סיסמה")}</button>}
      <ErrorBox>{err}</ErrorBox>
    </>
  );
}
