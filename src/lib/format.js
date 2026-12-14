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

// Same price rule as the database: one price for up to 3 days, then a fixed price per extra day.
export function priceFor(listing, days) {
  return listing.price_event + Math.max(0, days - 3) * (listing.price_extra_day || 0);
}
export const COMMISSION = 0.18;

export function imgUrl(url) {
  if (!url) return '';
  if (/^https?:\/\//.test(url)) return url;
  return import.meta.env.BASE_URL + url;
}

export const CATEGORIES = ['ערב', 'כלה', 'בת מצווה'];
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
  returned: { label: 'הוחזרה', tone: 'ok' },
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
