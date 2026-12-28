import { todayIL, addDays } from './format.js';

export const ROLES = {
  manager: 'מנהלת',
  service: 'שירות',
  finance: 'כספים',
  content: 'תוכן',
};

// Which screens each role sees. The database checks the same rules.
export const SECTIONS = [
  { to: '/admin', label: 'לוח בקרה', icon: 'home', roles: ['manager', 'service', 'finance', 'content'], end: true },
  { to: '/admin/users', label: 'משתמשות', icon: 'user', roles: ['manager', 'service'] },
  { to: '/admin/listings', label: 'שמלות', icon: 'dress', roles: ['manager', 'service', 'content'] },
  { to: '/admin/rentals', label: 'הזמנות', icon: 'calendar', roles: ['manager', 'service', 'finance'] },
  { to: '/admin/disputes', label: 'בירורים', icon: 'shield', roles: ['manager', 'service'] },
  { to: '/admin/questions', label: 'שאלות על שמלות', icon: 'help', roles: ['manager', 'service'] },
  { to: '/admin/reports', label: 'דיווחים', icon: 'info', roles: ['manager', 'service'] },
  { to: '/admin/tickets', label: 'פניות שירות', icon: 'chat', roles: ['manager', 'service'] },
  { to: '/admin/errors', label: 'תקלות באתר', icon: 'info', roles: ['manager', 'service'] },
  { to: '/admin/finance', label: 'כספים ודוחות', icon: 'card', roles: ['manager', 'finance'] },
  { to: '/admin/content', label: 'באנר בעמוד הבית', icon: 'camera', roles: ['manager', 'content'] },
  { to: '/admin/categories', label: 'סוגי אירוע', icon: 'hanger', roles: ['manager', 'content'] },
  { to: '/admin/emails', label: 'מיילים ללקוחות', icon: 'send', roles: ['manager', 'content'] },
  { to: '/admin/staff', label: 'צוות ומצב האתר', icon: 'access', roles: ['manager'] },
  { to: '/admin/security', label: 'כניסה בשני שלבים', icon: 'shield', roles: ['manager', 'service', 'finance', 'content'] },
];

export const can = (role, ...roles) => !!role && roles.includes(role);

export const REPORT_REASONS = {
  inappropriate: 'תוכן או תמונה לא הולמים',
  misleading: 'מידע מטעה',
  fraud: 'חשד להונאה',
  behavior: 'התנהגות לא הולמת',
  damage: 'נזק לשמלה',
  other: 'אחר',
};
export const REPORT_STATUS = {
  open: { label: 'פתוח', tone: 'warn' },
  in_progress: { label: 'בטיפול', tone: 'brand' },
  closed: { label: 'סגור', tone: 'muted' },
};
export const ERROR_KIND = {
  page: { label: 'עמוד לא נפתח', tone: 'err' },
  script: { label: 'תקלה בעמוד', tone: 'warn' },
  promise: { label: 'פעולה שנכשלה', tone: 'warn' },
};
export const TARGET_LABEL = { listing: 'שמלה', user: 'משתמשת', rental: 'הזמנה', review: 'דירוג', category: 'סוג אירוע' };
export const TICKET_CATEGORY = { technical: 'תקלה טכנית', account: 'חשבון וכניסה', rental: 'הזמנה', payment: 'תשלום', cancel: 'ביטול הזמנה', photo: 'תמונה בלי רשות', other: 'אחר',
  question: 'שאלה לפני הרשמה', partner: 'שיתוף פעולה', press: 'עיתונות', supplier: 'הצעה מספק', general: 'אחר (יצירת קשר)' };
// The kinds of the contact form: they reach contact@, and the rest reach support@ (as in the Edge Function send-email).
export const CONTACT_KINDS = ['question', 'partner', 'press', 'supplier', 'general'];

export const ACTION_LABEL = {
  'user.suspend': 'השעיית משתמשת',
  'user.restore': 'ביטול השעיה',
  'listing.hide': 'הסתרת שמלה',
  'listing.restore': 'החזרת שמלה',
  'rental.cancel': 'ביטול הזמנה',
  'rental.dispute': 'פתיחת בירור',
  'rental.resolve_complete': 'סגירת בירור: הושלמה',
  'rental.resolve_cancel': 'סגירת בירור: בוטלה',
  'rental.note': 'הודעה לצדדים',
  'report.open': 'פתיחה מחדש של דיווח',
  'report.in_progress': 'לקיחת דיווח לטיפול',
  'report.closed': 'סגירת דיווח',
  'staff.role': 'שינוי תפקיד צוות',
  'export.rentals': 'ייצוא הזמנות',
  'export.marketing': 'ייצוא רשימת הדיוור',
  'site.settings': 'שינוי מצב האתר',
  'site.banner': 'שינוי הבאנר',
  'site.banner_dates': 'תאריכי הבאנר',
  'site.two_step': 'כניסה בשני שלבים לכל הצוות',
  'staff.two_step_on': 'הפעלת כניסה בשני שלבים',
  'staff.two_step_off': 'כיבוי כניסה בשני שלבים',
  'staff.two_step_new_phone': 'החלפת הטלפון לקודים',
  'staff.two_step_codes': 'קודי גיבוי חדשים',
  'staff.two_step_reset': 'איפוס כניסה בשני שלבים',
  'staff.recovery_used': 'כניסה עם קוד גיבוי',
  'staff.locked': 'נעילה אחרי קודים שגויים',
  'listing.delete': 'מחיקת שמלה לצמיתות',
  'listing.fix': 'החזרת שמלה לתיקון',
  'listing.fix_cancel': 'ביטול החזרה לתיקון',
  'listing.edit': 'עריכת פרטי שמלה',
  'category.add': 'הוספת סוג אירוע',
  'category.edit': 'שינוי סוג אירוע',
  'category.order': 'סידור סוגי האירוע',
  'category.delete': 'מחיקת סוג אירוע',
  'ticket.open': 'פתיחה מחדש של פנייה',
  'ticket.in_progress': 'לקיחת פנייה לטיפול',
  'ticket.closed': 'סגירת פנייה',
  'ticket.assign': 'שיוך או עדיפות של פנייה',
  'review.hide': 'הסתרת דירוג',
  'review.show': 'החזרת דירוג',
  'email.template': 'עריכת תבנית מייל',
  'email.template.en': 'עריכת תבנית מייל באנגלית',
  'email.template.fr': 'עריכת תבנית מייל בצרפתית',
};

export const ACTOR_KIND = { renter: 'השוכרת', owner: 'המשכירה', staff: 'צוות', system: 'המערכת' };

export const PAGE = 25;

export function rangePreset(key) {
  const t = todayIL();
  if (key === '7') return { from: addDays(t, -6), to: t };
  if (key === '30') return { from: addDays(t, -29), to: t };
  if (key === 'month') return { from: t.slice(0, 8) + '01', to: t };
  if (key === '90') return { from: addDays(t, -89), to: t };
  return { from: addDays(t, -29), to: t };
}

export function fmtDateTime(ts) {
  if (!ts) return '—';
  return new Date(ts).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', year: '2-digit', hour: '2-digit', minute: '2-digit' });
}
export function fmtDate(ts) {
  if (!ts) return '—';
  return new Date(ts).toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', year: '2-digit' });
}

// CSV with a BOM so Excel opens Hebrew correctly.
export function downloadCsv(filename, rows, columns) {
  const esc = (v) => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@\t]/.test(s)) s = `'${s}`;   // Excel would run it as a formula
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [columns.map((c) => esc(c.label)).join(',')];
  for (const r of rows) lines.push(columns.map((c) => esc(c.get ? c.get(r) : r[c.key])).join(','));
  const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
