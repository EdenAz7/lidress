
import { t, lang, locale } from './i18n.js';
// Money is stored in agorot on rentals and in whole shekels on listings.
export function ils(shekels) {
  const n = Number(shekels) || 0;
  return n.toLocaleString(locale, { maximumFractionDigits: 2 }) + ' ₪';
}
export function agorot(a) {
  const n = (Number(a) || 0) / 100;
  return n.toLocaleString(locale, { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }) + ' ₪';
}

// Dates are plain YYYY-MM-DD strings, read as Israeli calendar days.
export function todayIL() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());
}
export function parseDay(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function dayStr(date) {
  const y = date.getFullYear(), m = String(date.getMonth() + 1).padStart(2, '0'), d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
export function addDays(s, n) {
  const d = parseDay(s);
  d.setDate(d.getDate() + n);
  return dayStr(d);
}
export function daysBetween(a, b) {
  return Math.round((parseDay(b) - parseDay(a)) / 86400000);
}
// A moment as an Israeli day and time, and back, whatever the phone's own time zone is.
export function ilParts(ts) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(ts)).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
export function ilToIso(day, time) {
  const asUtc = Date.parse(`${day}T${time}:00Z`);
  const p = ilParts(asUtc);
  return new Date(asUtc - (Date.parse(`${p.day}T${p.time}:00Z`) - asUtc)).toISOString();
}
export function fmtDay(s, opts = { day: 'numeric', month: 'long' }) {
  return parseDay(s).toLocaleDateString(locale, opts);
}
export function fmtRange(a, b) {
  const da = parseDay(a), db = parseDay(b);
  if (da.getMonth() === db.getMonth() && da.getFullYear() === db.getFullYear()) {
    const month = db.toLocaleDateString(locale, { month: 'long' });
    if (lang === 'he') return `\u2066${da.getDate()}–${db.getDate()}\u2069 ב${month} ${db.getFullYear()}`;
    return lang === 'fr' ? `${da.getDate()}–${db.getDate()} ${month} ${db.getFullYear()}` : `${da.getDate()}–${db.getDate()} ${month} ${db.getFullYear()}`;
  }
  return `${fmtDay(a)} – ${fmtDay(b, { day: 'numeric', month: 'long', year: 'numeric' })}`;
}
export function fmtTime(ts) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
    .formatToParts(new Date(ts)).map((x) => [x.type, x.value]));
  return lang === 'he' ? `${p.day}.${p.month} בשעה ${p.hour}:${p.minute}` : lang === 'fr' ? `${p.day}/${p.month} à ${p.hour}h${p.minute}` : `${p.day}/${p.month} at ${p.hour}:${p.minute}`;
}

// Same price rule as the database. Days are counted in business days (Friday and Saturday are free).
// The event price covers 5 business days, or 7 when the renter returns the dress after dry cleaning.
// After that, a fixed price per extra business day. Up to 5 extra business days, and 14 days in all.
export const BASE_DAYS = 5;
export const CLEANING_FREE_DAYS = 2;
export const MAX_CALENDAR_DAYS = 14;
export const MOST_BUSINESS_DAYS = 10;   // 14 days in a row always hold 2 Fridays and 2 Saturdays
export const includedDays = (l) => (l?.cleaning === 'renter' ? BASE_DAYS + CLEANING_FREE_DAYS : BASE_DAYS);
export const maxDays = (l) => Math.min(includedDays(l) + 5, MOST_BUSINESS_DAYS, Number(l?.max_days) || 99);
export const minDays = (l) => Number(l?.min_days) || 1;
// what "for an event, up to N business days" says: never more than the longest rental the owner agrees to
export const eventDays = (l) => Math.min(includedDays(l), maxDays(l));
export function businessDays(start, end) {
  let n = 0;
  const d = parseDay(start), e = parseDay(end);
  while (d <= e) { const w = d.getDay(); if (w !== 5 && w !== 6) n += 1; d.setDate(d.getDate() + 1); }
  return n;
}
export const priceForDays = (l, days) => Number(l.price_event) + Math.max(0, days - includedDays(l)) * (Number(l.price_extra_day) || 0);
export const priceFor = (l, start, end) => priceForDays(l, businessDays(start, end));
export const COMMISSION = 0.18;

// Between one booking of a dress and the next these business days always stay free (gap_days() in the database).
export const GAP_DAYS = 2;
// A late business day the owner didn't approve costs the same as an extra one, but at most 30% of the price for an event
// (late_day_price() in the database). 0 = lateness costs nothing.
export const LATE_MAX_PERCENT = 30;
export const dressLateFee = (l) => Math.min(Number(l?.price_extra_day) || 0, Math.floor((Number(l?.price_event) || 0) * LATE_MAX_PERCENT / 100));
// The late price a booking was made with, from its snapshot. null = a booking from before there was one.
export const lateFee = (snapshot) => snapshot?.late_fee ?? null;
// What a late return comes to, as late_owed() in the database: business days after the return date, up to the deposit.
export function lateOwed(r) {
  const back = r.returned_at ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date(r.returned_at)) : todayIL();
  const days = back > r.end_date ? businessDays(addDays(r.end_date, 1), back) : 0;
  return { days, amount: Math.min(days * (lateFee(r.snapshot) || 0) * 100, r.deposit) };   // agorot
}
// No card is charged for lateness yet, and the lawyer hasn't approved the rules. Every place that shows the price says so:
// change it here when payments start.
export const LATE_NOT_YET = t("עדיין לא גובים באתר תשלום על איחור, והכללים הסופיים יופיעו לפני שזה יתחיל.");

// Cancelling a booking (the lawyer, 28.12.2026): this many business days before the pickup, or more, gives money back.
export const REFUND_DAYS = 2;
// The payment on the site is still a test, so no money moves. Shown wherever the site speaks of refunds: remove it when payments start.
export const PAY_NOT_YET = t("התשלום באתר עדיין לבדיקה בלבד, ולכן כרגע לא נגבה ולא מוחזר כסף.");

export function imgUrl(url) {
  if (!url) return '';
  if (/^https?:\/\//.test(url)) return url;
  return import.meta.env.BASE_URL + url;
}

// The cover photo of a dress in a list: the small version when there is one.
export function coverOf(l) {
  const im = l?.listing_images?.slice().sort((a, b) => a.position - b.position)[0];
  return im ? im.thumb_url || im.url : null;
}

export const CATEGORIES = ['ערב', 'כלה', 'בת מצווה', 'שושבינה'];
export const SIZES = ['32', '34', '36', '38', '40', '42', '44', '46', '48', '50', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'מידה אחת'];
// A dress can fit several sizes (up to MAX_SIZES).
export const MAX_SIZES = 5;
export const sizesOf = (l) => (l?.sizes?.length ? l.sizes : l?.size ? [l.size] : []);
export function sizeLabel(l) {
  const s = sizesOf(l);
  if (!s.length) return t("מידה ?");
  return s.length === 1 ? t("מידה {0}", [t(s[0])]) : t("מידות {0}", [s.map((x) => t(x)).join(', ')]);
}
export const LENGTHS = ['מיני', 'מידי', 'מקסי'];
export const COLORS = ['שחור', 'לבן', 'שמנת', 'בז׳', 'זהב', 'כסף', 'אדום', 'בורדו', 'ורוד', 'פודרה', 'סגול', 'כחול', 'נייבי',
  'תכלת', 'ירוק', 'זית', 'צהוב', 'כתום', 'חום', 'אפור', 'צבעוני'];
export const SORTS = { new: t("הכי חדשות"), price_asc: t("מחיר: מהנמוך"), price_desc: t("מחיר: מהגבוה") };
export const MODEL_HEIGHT = { min: 130, max: 200 };
export const BANNER_SIZE = { w: 1600, h: 600 };
export const fmtHeight = (cm) => (cm ? `${(cm / 100).toFixed(2)} ${lang === 'he' ? 'מ׳' : 'm'}` : '');
export const SLEEVES = ['ללא', 'קצר', 'שלושה רבעים', 'ארוך'];
export const CONDITIONS = ['חדשה עם תווית', 'כמו חדשה', 'במצב טוב מאוד', 'במצב טוב'];
export const CITIES = ['אופקים', 'אור יהודה', 'אור עקיבא', 'אילת', 'אלעד', 'אריאל', 'אשדוד', 'אשקלון', 'באר יעקב', 'באר שבע',
  'בית שאן', 'בית שמש', 'ביתר עילית', 'בני ברק', 'בת ים', 'גבעת שמואל', 'גבעתיים', 'דימונה', 'הוד השרון', 'הרצליה',
  'זכרון יעקב', 'חדרה', 'חולון', 'חיפה', 'טבריה', 'טירת כרמל', 'יבנה', 'יהוד-מונוסון', 'יקנעם', 'ירושלים', 'כפר יונה',
  'כפר סבא', 'כרמיאל', 'לוד', 'מבשרת ציון', 'מגדל העמק', 'מודיעין-מכבים-רעות', 'מודיעין עילית', 'מעלה אדומים',
  'מעלות-תרשיחא', 'נהריה', 'נס ציונה', 'נצרת', 'נתיבות', 'נתניה', 'עכו', 'עפולה', 'ערד', 'פתח תקווה', 'צפת', 'קריית אונו',
  'קריית אתא', 'קריית ביאליק', 'קריית גת', 'קריית ים', 'קריית מוצקין', 'קריית מלאכי', 'קריית שמונה', 'ראש העין',
  'ראשון לציון', 'רחובות', 'רמלה', 'רמת גן', 'רמת השרון', 'רעננה', 'שדרות', 'שוהם', 'תל אביב-יפו'];

export const STATUS = {
  pending: { label: t("ממתינה לאישור"), tone: 'warn' },
  approved: { label: t("אושרה · ממתינה לתשלום"), tone: 'brand' },
  declined: { label: t("נדחתה"), tone: 'muted' },
  expired: { label: t("פקעה"), tone: 'muted' },
  cancelled: { label: t("בוטלה"), tone: 'muted' },
  paid: { label: t("שולמה · בתיאום מסירה"), tone: 'ok' },
  handed_over: { label: t("נמסרה"), tone: 'ok' },
  returned: { label: t("הוחזרה · בבדיקת המשכירה"), tone: 'brand' },
  completed: { label: t("הושלמה"), tone: 'ok' },
  disputed: { label: t("בבירור"), tone: 'err' },
};
// What can be reported on a booking (rental_disputes.kind).
export const DISPUTE_KINDS = {
  damage: t("השמלה ניזוקה"),
  dirty: t("השמלה הגיעה מלוכלכת או עם כתמים"),
  not_as_described: t("השמלה לא כמו בתיאור"),
  not_received: t("השמלה לא נמסרה"),
  not_returned: t("השמלה לא הוחזרה"),
  late: t("ההחזרה באיחור"),
  other: t("אחר"),
};
// Days since the return date, while the dress is still with the renter.
export function lateDays(r) {
  return r?.status === 'handed_over' && r.end_date < todayIL() ? daysBetween(r.end_date, todayIL()) : 0;
}
// Paid, the rental has started, and nobody marked that the dress was handed over. From that day only the team can
// cancel it (guard_cancel_day in the database), and the admin lists it.
export const notHandedOver = (r) => r?.status === 'paid' && r.start_date <= todayIL();
// The owner confirms that the dress is back only once it can be: the renter marked that she returned it, or its return day
// has come (she may forget to mark it). Before that the button stood there from the moment of the handover, and one press
// closed the whole rental and opened the ratings.
export const canConfirmReturn = (r) => r?.status === 'returned' || (r?.status === 'handed_over' && r.end_date <= todayIL());
export const lateLabel = (n) => (n === 1 ? t("באיחור של יום") : t("באיחור של {0} ימים", [n]));

export const LISTING_STATUS = {
  draft: { label: t("טיוטה"), tone: 'muted' },
  active: { label: t("פעילה"), tone: 'ok' },
  paused: { label: t("מושהית"), tone: 'warn' },
  removed: { label: t("הוסרה"), tone: 'muted' },
};

// An Israeli mobile as it is saved, 05xxxxxxxx, also when it was typed or filled in with +972.
export function cleanPhone(p) {
  return (p || '').replace(/[^\d+]/g, '').replace(/^(\+|00)?9720?/, '0').replace(/^5/, '05');
}
export function validPhone(p) {
  return /^05\d{8}$/.test(cleanPhone(p));
}
// A WhatsApp chat with this number, or null when it isn't an Israeli mobile. WhatsApp wants 972 instead of the first 0.
export const whatsappUrl = (p) => (validPhone(p) ? `https://wa.me/972${cleanPhone(p).slice(1)}` : null);

// Where to go after signing in: only a page of this site, never an address that somebody put in a link.
export const safeNext = (next) => (/^\/(?![/\\])/.test(next || '') ? next : '/');

// Stars as text, for places where an icon row is too much.
export function stars(n) {
  const r = Math.round(Number(n) || 0);
  return '★'.repeat(r) + '☆'.repeat(5 - r);
}
export function timeAgo(ts) {
  const m = Math.round((Date.now() - new Date(ts)) / 60000);
  if (m < 1) return t('עכשיו');
  if (m < 60) return t('לפני {n} דק׳', { n: m });
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? t('לפני שעה') : t('לפני {n} שעות', { n: h });
  const d = Math.round(h / 24);
  if (d < 7) return d === 1 ? t('אתמול') : t('לפני {n} ימים', { n: d });
  return new Date(ts).toLocaleDateString(locale, { day: 'numeric', month: 'long' });
}
