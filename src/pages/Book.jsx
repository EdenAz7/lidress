import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Calendar, { rangeHasBusy } from '../components/Calendar.jsx';
import { TopBar, Loader, Empty, ErrorBox } from '../components/ui.jsx';
import TermsLink from '../components/TermsLink.jsx';
import BeforePay from '../components/BeforePay.jsx';
import { fetchListing, fetchBusy } from '../lib/api.js';
import { supabase, errorText } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import PriceDays, { daysCovered, daysExample } from '../components/PriceDays.jsx';
import { coverOf, ils, imgUrl, todayIL, addDays, daysBetween, fmtRange, priceFor, includedDays, eventDays, maxDays, minDays, businessDays, CLEANING_FREE_DAYS, BASE_DAYS, MAX_CALENDAR_DAYS, GAP_DAYS, LATE_NOT_YET, dressLateFee } from '../lib/format.js';
import { joined, t } from '../lib/i18n.js';
import { fetchCommitment, acceptCommitment } from '../lib/commitments.js';

export default function Book() {
  const { id } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const [l, setL] = useState(undefined);
  const [busy, setBusy] = useState([]);
  const [range, setRange] = useState({ start: null, end: null });
  const [message, setMessage] = useState('');
  const [agree, setAgree] = useState(false);
  const [err, setErr] = useState('');
  const [sending, setSending] = useState(false);
  const [commit, setCommit] = useState(null);   // the active renter commitment, if there is one

  useEffect(() => {
    Promise.all([fetchListing(id), fetchBusy(id), fetchCommitment('renter')]).then(([a, b, c]) => { setL(a); setBusy(b); setCommit(c); }).catch((e) => setErr(errorText(e)));
  }, [id]);

  if (err && !l) return <><TopBar title={t("בקשת השכרה")} /><main className="page pad"><ErrorBox>{err}</ErrorBox></main></>;
  if (l === undefined) return <Loader />;
  if (!l || (l.owner_id !== user.id && (l.status !== 'active' || l.hidden_at || l.is_sample))) {
    return <><TopBar title={t("בקשת השכרה")} /><main className="page pad"><Empty title={t("אי אפשר להזמין את השמלה הזו")} text={t("ייתכן שהפרסום הוסר או הושהה.")} action={<Link to="/catalog" className="btn btn-primary">{t("לקטלוג")}</Link>} /></main></>;
  }
  if (l.owner_id === user.id) return <><TopBar title={t("בקשת השכרה")} /><main className="page pad"><p>{t("זו השמלה שלך.")}</p></main></>;

  const minDate = todayIL();
  const soon = range.start && range.start <= addDays(minDate, 1);   // she must answer by the end of the pickup day, not within 48 hours
  const { start, end } = range;
  const days = start && end ? daysBetween(start, end) + 1 : 0;
  // The server already put the free days before and after every booking in the list.
  const clash = start && end && rangeHasBusy(busy, start, end);
  const late = dressLateFee(l);
  const inc = includedDays(l);
  const weekend = !!(start && end) && businessDays(start, end) === 0;   // Friday to Saturday only: counted as one day
  const bd = start && end ? Math.max(1, businessDays(start, end)) : 0;
  const tooLong = days > MAX_CALENDAR_DAYS || bd > maxDays(l);
  const tooShort = start && end && !clash && bd < minDays(l);
  const valid = start && end && !clash && !tooLong && !tooShort;
  const price = valid ? priceFor(l, start, end) : 0;
  const img = coverOf(l);

  async function send() {
    setErr(''); setSending(true);
    try {
      if (commit) await acceptCommitment(commit, l.id);
    } catch (e) { setSending(false); return setErr(errorText(e)); }
    const { data, error } = await supabase.rpc('request_rental', { p_listing: l.id, p_start: start, p_end: end, p_message: message });
    setSending(false);
    if (error) return setErr(errorText(error));
    nav(`/r/${data.id}?sent=1`, { replace: true });
  }

  return (
    <>
      <TopBar title={t("בקשת השכרה")} />
      <main className="page pad stack14 has-footer">
        <section className="row gap12">
          {img && <img src={imgUrl(img)} alt="" className="thumb" />}
          <div className="stack2">
            <strong>{l.title}</strong>
            <span className="muted small">{ils(l.price_event)} {daysCovered(l)}</span>
          </div>
        </section>

        <section className="infobox stack4" aria-label={t("מה כלול במחיר")}>
          <strong>{t("המחיר, {0}, הוא ל-{1} ימי עסקים.", [ils(l.price_event), eventDays(l)])}{l.cleaning === 'renter' && eventDays(l) > BASE_DAYS ? ' ' + t("{0} מהם לניקוי יבש, שאת דואגת לו.", [eventDays(l) - BASE_DAYS]) : ''}</strong>
          <PriceDays l={l} />
          {daysExample(l) && <p className="small muted">{daysExample(l)}</p>}
          {(l.min_days > 1 || l.max_days) && <p className="small">{l.min_days > 1 && l.max_days ? t("המשכירה משכירה את השמלה ל-{0} עד {1} ימי עסקים.", [l.min_days, maxDays(l)])
            : l.max_days ? t("המשכירה משכירה את השמלה לעד {0} ימי עסקים.", [maxDays(l)]) : t("המשכירה משכירה את השמלה ל-{0} ימי עסקים לפחות.", [l.min_days])}</p>}
        </section>
        <Calendar busy={busy} start={start} end={end} minDate={minDate} onPick={(s, e) => setRange({ start: s, end: e })} />
        {busy.some((b) => b.kind === 'prep' && b.end_date >= minDate) && <p className="muted small" style={{ margin: 0 }}>{t("בין הזמנה להזמנה נשארים {0} ימי עסקים פנויים, להכנה ולניקוי.", [GAP_DAYS])}</p>}

        <section className="sumbox" aria-live="polite">
          {!start && <p className="muted">{t("בחרי את יום האיסוף.")}</p>}
          {start && !end && <p className="muted">{t("עכשיו בחרי את יום ההחזרה.")}</p>}
          {clash && <p className="err-text">{t("הטווח כולל ימים תפוסים. בחרי טווח אחר.")}</p>}
          {tooShort && <p className="err-text">{t("הטווח קצר מדי. צריך לפחות {0} ימי עסקים, ושישי ושבת לא נספרים.", [minDays(l)])}</p>}
          {tooLong && <p className="err-text">{t("אפשר להשכיר עד")} {maxDays(l)} {t("ימי עסקים, ועד")} {MAX_CALENDAR_DAYS} {t("ימים בסך הכל.")}</p>}
          {valid && (
            <>
              <div className="sumrow"><strong>{fmtRange(start, end)}</strong><span>{bd} {t("ימי עסקים")}</span></div>
              <div className="sumrow"><span>{t("דמי השכרה, {0} ימי עסקים כלולים", [eventDays(l)])}</span><span>{ils(l.price_event)}</span></div>
              <div className="sumrow muted small"><span>{weekend ? t("סוף שבוע בלבד נספר כיום עסקים אחד") : t("שישי ושבת לא נספרים")}{l.cleaning === 'renter' ? t(", וכלולים {0} ימים לניקוי יבש", [CLEANING_FREE_DAYS]) : ''}</span><span>✓</span></div>
              {bd > inc && <div className="sumrow"><span>{bd - inc === 1 ? t("יום עסקים נוסף") : l.price_extra_day ? <>{bd - inc} {t("ימי עסקים נוספים ×")} {ils(l.price_extra_day)}</> : t("{0} ימי עסקים נוספים", [bd - inc])}</span><span>{l.price_extra_day ? ils((bd - inc) * l.price_extra_day) : t("בלי תוספת")}</span></div>}
              <div className="sumrow"><span>{t("דמי שירות")}</span><span>0 ₪</span></div>
              <div className="sumrow total"><span>{t("לתשלום אחרי אישור")}</span><span>{ils(price)}</span></div>
              <div className="sumrow muted"><span>{t("פיקדון (תפיסת מסגרת, לא חיוב)")}</span><span>{ils(l.deposit)}</span></div>
              {l.dress_value > 0 && <div className="sumrow muted"><span>{t("שווי השמלה, לפי המשכירה")}</span><span>{ils(l.dress_value)}</span></div>}
              <div className="sumrow muted"><span>{t("איחור בלי אישור, לכל יום עסקים")}</span><span>{late ? ils(late) : t("בלי תשלום")}</span></div>
              {late > 0 && <p className="muted small" style={{ margin: 0 }}>{t("עד גובה הפיקדון.")} {LATE_NOT_YET}</p>}
            </>
          )}
        </section>

        {valid && (
          <>
            <section className="infobox stack8 small">
              <strong className="fs16">{t("מה קורה עכשיו")}</strong>
              <ol className="steps">
                <li>{t("הבקשה נשלחת ל")}{joined(t("הבקשה נשלחת ל"), l.owner?.first_name) || t("משכירה")}{t(". עדיין אין חיוב.")}</li>
                <li>{soon ? t("יש לה זמן לענות עד סוף יום האיסוף. בלי תשובה בזמן, אין הזמנה.") : t("יש לה עד 48 שעות לענות.")}</li>
                <li>{start === minDate ? t("אחרי אישור משלמים עד סוף היום, ואז ההזמנה סופית. הזמנה לאותו יום אי אפשר לבטל באתר אחרי התשלום.") : t("אחרי אישור יש לך 12 שעות לשלם, ואז ההזמנה סופית.")}</li>
              </ol>
            </section>
            <BeforePay tryOn={l.try_on} start={start} />
            <label className="field">{t("הודעה ל")}{joined(t("הודעה ל"), l.owner?.first_name) || t("משכירה")} {t("(לא חובה)")}
              <textarea rows={3} value={message} maxLength={500} onChange={(e) => setMessage(e.target.value)} placeholder={t("למשל: האירוע בערב, אשמח לאסוף ביום חמישי")} />
              <span className="hint">{t("מספרי טלפון וקישורים מוסתרים עד התשלום.")}</span>
            </label>
            <label className="check">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
              <span>{t("קראתי ואני מסכימה ל")}<TermsLink>{t("תנאי ההשכרה ומדיניות הביטול")}</TermsLink>{commit && <>. {commit.checkbox}</>}</span>
            </label>
          </>
        )}
        <ErrorBox>{err}</ErrorBox>
      </main>
      <footer className="actionbar">
        <div className="stack2">
          <span className="muted small">{t("לתשלום אחרי אישור")}</span>
          <strong className="fs18">{ils(price)}</strong>
        </div>
        <button type="button" className="btn btn-primary grow" disabled={!valid || !agree || sending} onClick={send}>
          {sending ? t("שולחת…") : t("שליחת בקשה")}
        </button>
      </footer>
    </>
  );
}
