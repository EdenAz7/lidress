// Money is stored in agorot on rentals and in whole shekels on listings.
export function ils(shekels) {
  const n = Number(shekels) || 0;
  return n.toLocaleString('he-IL', { maximumFractionDigits: 2 }) + ' ₪';
}
export function agorot(a) {
  const n = (Number(a) || 0) / 100;
  return n.toLocaleString('he-IL', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }) + ' ₪';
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
export function fmtDay(s, opts = { day: 'numeric', month: 'long' }) {
  return parseDay(s).toLocaleDateString('he-IL', opts);
}
export function fmtRange(a, b) {
  const da = parseDay(a), db = parseDay(b);
  if (da.getMonth() === db.getMonth() && da.getFullYear() === db.getFullYear()) {
    return `\u2066${da.getDate()}–${db.getDate()}\u2069 ב${db.toLocaleDateString('he-IL', { month: 'long' })} ${db.getFullYear()}`;
  }
  return `${fmtDay(a)} – ${fmtDay(b, { day: 'numeric', month: 'long', year: 'numeric' })}`;
}
export function fmtTime(ts) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
    .formatToParts(new Date(ts)).map((x) => [x.type, x.value]));
  return `${p.day}.${p.month} בשעה ${p.hour}:${p.minute}`;
}

// Same price rule as the database. Days are counted in business days (Friday and Saturday are free).
// The event price covers 5 business days, or 7 when the renter returns the dress after dry cleaning.
// After that, a fixed price per extra business day. Up to 5 extra business days, and 14 days in all.
export const BASE_DAYS = 5;
export const CLEANING_FREE_DAYS = 2;
export const MAX_CALENDAR_DAYS = 14;
export const includedDays = (l) => (l?.cleaning === 'renter' ? BASE_DAYS + CLEANING_FREE_DAYS : BASE_DAYS);
export const maxDays = (l) => includedDays(l) + 5;
export function businessDays(start, end) {
  let n = 0;
  const d = parseDay(start), e = parseDay(end);
  while (d <= e) { const w = d.getDay(); if (w !== 5 && w !== 6) n += 1; d.setDate(d.getDate() + 1); }
  return n;
}
export function priceFor(listing, start, end) {
  const bd = businessDays(start, end);
  return listing.price_event + Math.max(0, bd - includedDays(listing)) * (listing.price_extra_day || 0);
}
export const COMMISSION = 0.18;

export function imgUrl(url) {
  if (!url) return '';
  if (/^https?:\/\//.test(url)) return url;
  return import.meta.env.BASE_URL + url;
}

export const CATEGORIES = ['ערב', 'כלה', 'בת מצווה', 'שושבינה'];
export const SIZES = ['32', '34', '36', '38', '40', '42', '44', '46', '48', '50', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'מידה אחת'];
// A dress can fit several sizes (up to MAX_SIZES).
export const MAX_SIZES = 5;
export const sizesOf = (l) => (l?.sizes?.length ? l.sizes : l?.size ? [l.size] : []);
export function sizeLabel(l) {
  const s = sizesOf(l);
  if (!s.length) return 'מידה ?';
  return s.length === 1 ? `מידה ${s[0]}` : `מידות ${s.join(', ')}`;
}
export const LENGTHS = ['מיני', 'מידי', 'מקסי'];
export const COLORS = ['שחור', 'לבן', 'שמנת', 'בז׳', 'זהב', 'כסף', 'אדום', 'בורדו', 'ורוד', 'פודרה', 'סגול', 'כחול', 'נייבי',
  'תכלת', 'ירוק', 'זית', 'צהוב', 'כתום', 'חום', 'אפור', 'צבעוני'];
export const SORTS = { new: 'הכי חדשות', price_asc: 'מחיר: מהנמוך', price_desc: 'מחיר: מהגבוה' };
export const MODEL_HEIGHT = { min: 130, max: 200 };
export const BANNER_SIZE = { w: 1600, h: 600 };
export const fmtHeight = (cm) => (cm ? `${(cm / 100).toFixed(2)} מ׳` : '');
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
  pending: { label: 'ממתינה לאישור', tone: 'warn' },
  approved: { label: 'אושרה · ממתינה לתשלום', tone: 'brand' },
  declined: { label: 'נדחתה', tone: 'muted' },
  expired: { label: 'פקעה', tone: 'muted' },
  cancelled: { label: 'בוטלה', tone: 'muted' },
  paid: { label: 'שולמה · בתיאום מסירה', tone: 'ok' },
  handed_over: { label: 'נמסרה', tone: 'ok' },
  returned: { label: 'הוחזרה · בבדיקת המשכירה', tone: 'brand' },
  completed: { label: 'הושלמה', tone: 'ok' },
  disputed: { label: 'בבירור', tone: 'err' },
};
export const LISTING_STATUS = {
  draft: { label: 'טיוטה', tone: 'muted' },
  active: { label: 'פעילה', tone: 'ok' },
  paused: { label: 'מושהית', tone: 'warn' },
  removed: { label: 'הוסרה', tone: 'muted' },
};

export function validPhone(p) {
  return /^0?5\d{8}$/.test((p || '').replace(/[\s-]/g, ''));
}

// Stars as text, for places where an icon row is too much.
export function stars(n) {
  const r = Math.round(Number(n) || 0);
  return '★'.repeat(r) + '☆'.repeat(5 - r);
}
export function timeAgo(ts) {
  const m = Math.round((Date.now() - new Date(ts)) / 60000);
  if (m < 1) return 'עכשיו';
  if (m < 60) return `לפני ${m} דק׳`;
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? 'לפני שעה' : `לפני ${h} שעות`;
  const d = Math.round(h / 24);
  if (d < 7) return d === 1 ? 'אתמול' : `לפני ${d} ימים`;
  return new Date(ts).toLocaleDateString('he-IL', { day: 'numeric', month: 'long' });
}
