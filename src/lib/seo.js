// The name and description of every page, for Google, AI answers and shared links. Used by the site itself
// (PageFrame.jsx) and by tools/seo/pages.mjs, which writes them into the files, so no browser things here.
import { t } from './i18n.js';
import { LANDING } from './landing.js';

export const SITE = 'https://li-dress.com';
export const BRAND = 'LiDress';

// noindex: opened by its address but kept out of Google (texts that aren't final yet).
// soon: in Google also while the site is closed, with its texts under the "under construction" card (ClosedInfo.jsx).
export const PAGES = [
  { path: '/', soon: true, title: t('השכרת שמלות ערב ושמלות לאירועים'), desc: t('השכרת שמלות לאירועים בישראל, מהארון הפרטי: שמלות ערב, כלה, בת מצווה ושושבינה. מוצאות שמלה לפי מידה, עיר ותאריך, או משכירות את השמלות שבארון.') },
  { path: '/catalog', title: t('קטלוג שמלות להשכרה'), desc: t('כל השמלות להשכרה ב-LiDress: ערב, כלה, בת מצווה ושושבינה. מסננות לפי מידה, צבע, אורך, מחיר, עיר ותאריכים פנויים.') },
  { path: '/how', soon: true, title: t('איך עובדת השכרת שמלה, שלב אחר שלב'), desc: t('איך שוכרות שמלה ואיך משכירות שמלה ב-LiDress: בקשה, אישור, תשלום, מסירה עם קוד אישי, החזרה ודירוג.') },
  { path: '/faq', soon: true, title: t('שאלות נפוצות על השכרת שמלות'), desc: t('תשובות קצרות על השכרת שמלה: כמה זמן היא אצלך, מתי משלמים, מי דואגת לניקוי, כמה עולה לפרסם ומה עושים אם יש בעיה.') },
  ...LANDING.map((p) => ({ path: p.path, title: t(p.title), desc: t(p.desc), name: t(p.name), landing: true, soon: true })),
  { path: '/support', title: t('פנייה לתמיכה'), desc: t('שאלה, בעיה בהזמנה או רעיון? שולחות פנייה לצוות LiDress ומקבלות מספר מעקב ותשובה במייל.') },
  { path: '/contact', title: t('יצירת קשר'), desc: t('שאלה לפני שנרשמות, שיתוף פעולה, עיתונות או הצעה לעסק? כותבות לצוות LiDress ומקבלות תשובה במייל.') },
  { path: '/app', title: t('הורדת האפליקציה'), desc: t('מוסיפות את LiDress למסך הבית בטלפון, ומקבלות עדכון כשמאשרות לך שמלה או כשיש הודעה חדשה.') },
  { path: '/accessibility', title: t('הצהרת נגישות'), noindex: true },
  { path: '/cancel', title: t('ביטול עסקה'), noindex: true },
  { path: '/terms', title: t('תנאי שימוש ופרטיות'), noindex: true },
];
// Pages of the site itself, with nothing for Google. They get a file only so the address opens as usual.
export const APP_PATHS = ['/login', '/swipe', '/welcome', '/reset', '/confirm', '/favorites', '/orders', '/closet', '/calendar', '/publish', '/me', '/notifications', '/chats', '/settings', '/admin'];

export const pageAt = (path) => PAGES.find((p) => p.path === path);
export const fullTitle = (title) => (title ? `${title} · ${BRAND}` : 'LiDress Showroom');

// A dress: "שמלת סאטן בורדו להשכרה ברמת גן"
export function dressTitle(l) {
  return !l.city || /להשכרה|השכרת/.test(l.title) ? l.title : t('{0} להשכרה ב{1}', [l.title, l.city]);
}
