import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_KEY } from '../config.js';
import { t } from './i18n.js';
import { reportError } from './errors.js';
import { takeGoogleAnswer } from './google.js';

const google = takeGoogleAnswer();   // first of all: Supabase's own code below reads the address too

export const configured = Boolean(SUPABASE_URL && SUPABASE_KEY);

export const supabase = configured
  ? createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null;

// The link in the "forgot password" email signs her in while the page loads, maybe before anyone listens
// (the "under construction" page is still on). Remember it, and what else the address brought.
const arrived = typeof window === 'undefined' ? new URLSearchParams() : new URLSearchParams(window.location.search + '&' + window.location.hash.replace(/^#\/?/, ''));
export const arrival = {
  google,   // back from Google (google.js): auth.jsx signs her in with it
  recovery: false,
  code: arrived.get('code'),
  error: arrived.get('error_code') || arrived.get('error'),
};
supabase?.auth.onAuthStateChange((event) => { if (event === 'PASSWORD_RECOVERY') arrival.recovery = true; });

// Turns a Supabase / Postgres error into a sentence the user can read.
export function errorText(error) {
  if (!error) return '';
  const m = error.message || String(error);
  if (/Invalid login credentials/i.test(m)) return t("המייל או הסיסמה לא נכונים.");
  if (/User already registered/i.test(m)) return t("כבר יש חשבון עם המייל הזה. אפשר להתחבר.");
  if (/Password should be at least/i.test(m)) return t("הסיסמה צריכה להיות באורך 6 תווים לפחות.");
  if (/Email not confirmed/i.test(m)) return t("צריך לאשר את המייל לפני הכניסה.");
  if (/Anonymous sign-ins are disabled|missing email|Unable to validate email|invalid format|email address .* is invalid/i.test(m)) return t("צריך מייל תקין.");
  if (/requires a valid password/i.test(m)) return t("הסיסמה צריכה להיות באורך 6 תווים לפחות.");
  if (/New password should be different/i.test(m)) return t("הסיסמה החדשה צריכה להיות שונה מהקודמת.");
  if (/only request this after (\d+) sec/i.test(m)) return t("כבר נשלח מייל. אפשר לבקש שוב בעוד {0} שניות.", [m.match(/after (\d+) sec/i)[1]]);
  if (/session missing|JWT expired|invalid JWT/i.test(m)) return t("ההתחברות פגה. צריך להתחבר שוב.");
  if (/invalid input syntax for type uuid/i.test(m)) return t("הקישור לא תקין.");
  if (/rate limit/i.test(m)) return t("יותר מדי ניסיונות. נסי שוב בעוד כמה דקות.");
  if (/Failed to fetch|NetworkError/i.test(m)) return t("אין חיבור לשרת. בדקי את האינטרנט ונסי שוב.");
  if (/violates foreign key constraint.*rentals/i.test(m)) return t("אי אפשר למחוק שמלה שיש לה הזמנות. אפשר להשהות אותה.");
  if (/row-level security/i.test(m)) return t("אין הרשאה לפעולה הזו.");
  const days = m.match(/^אפשר להשכיר עד (\d+) ימי עסקים$/);
  if (days) return t("אפשר להשכיר עד {0} ימי עסקים.", [days[1]]);
  // everything the site itself says is in Hebrew; the rest is technical, so it goes to the error log and not to her
  if (!/[\u0590-\u05ff]/.test(m)) { reportError('promise', error); return t("משהו השתבש. אפשר לנסות שוב בעוד רגע."); }
  return t(m);
}
