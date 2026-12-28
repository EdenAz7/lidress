import { addDays, businessDays, fmtDay, PAY_NOT_YET, REFUND_DAYS, todayIL } from '../lib/format.js';
import { t } from '../lib/i18n.js';

// How many business days are left before the day of the pickup, today included. The pickup itself doesn't count.
const daysLeft = (start) => businessDays(todayIL(), addDays(start, -1));
function lastRefundDay(start) {
  let d = addDays(start, -1);
  while (businessDays(d, addDays(start, -1)) < REFUND_DAYS) d = addDays(d, -1);
  return d;
}

// What the renter has to know before she commits: is there a try-on, and what happens if she cancels.
// Shown when she sends a request and again when she pays. The wording is the lawyer's (28.12.2026).
export default function BeforePay({ tryOn, start }) {
  const late = daysLeft(start) < REFUND_DAYS;
  return (
    <>
      {late && <p className="warnbox" role="note"><strong>{t("שימי לב: מכיוון שההזמנה מתבצעת פחות מ-2 ימי עסקים לפני מועד האיסוף, לא ניתן יהיה לקבל החזר כספי במקרה של ביטול לאחר תשלום המקדמה.")}</strong></p>}
      <section className="infobox stack8 small" aria-label={t("לפני שמזמינים")}>
        <strong className="fs16">{tryOn ? t("אפשר למדוד לפני ההשכרה") : t("בלי מדידה")}</strong>
        <span>{tryOn
          ? t("אחרי תשלום המקדמה קובעות מועד ומקום למדידה בעמוד ההזמנה.")
          : t("השמלה ללא אפשרות מדידה מוקדמת, וההזמנה היא על אחריותך.")}</span>
        <span>{t("שמלה שתואמת לתיאור אבל לא מתאימה לך במסירה: אין החזר.")}</span>
        {!late && <span>{t("אפשר לבטל ולקבל החזר עד {0}, כלומר עד 2 ימי עסקים לפני האיסוף. מההחזר יורדים 5% מדמי ההשכרה או 100 ₪, הנמוך מביניהם.", [fmtDay(lastRefundDay(start))])}</span>}
        <span className="muted">{PAY_NOT_YET}</span>
      </section>
    </>
  );
}

// In the sheet that cancels a paid booking: what comes back, by who cancels and when.
export function RefundNote({ r, isOwner }) {
  if (r.status !== 'paid') return null;
  const text = isOwner ? t("כשהמשכירה מבטלת, השוכרת מקבלת החזר מלא.")
    : daysLeft(r.start_date) < REFUND_DAYS ? t("נשארו פחות מ-2 ימי עסקים לאיסוף, ולכן המקדמה לא מוחזרת.")
      : t("נשארו לפחות 2 ימי עסקים לאיסוף, ולכן מקבלים החזר. יורדים ממנו 5% מדמי ההשכרה או 100 ₪, הנמוך מביניהם.");
  return <p className="infobox small stack4"><span>{text}</span><span className="muted">{PAY_NOT_YET}</span></p>;
}
