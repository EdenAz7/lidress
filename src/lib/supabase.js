import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_KEY } from '../config.js';

export const configured = Boolean(SUPABASE_URL && SUPABASE_KEY);

export const supabase = configured
  ? createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null;

// Turns a Supabase / Postgres error into a sentence the user can read.
export function errorText(error) {
  if (!error) return '';
  const m = error.message || String(error);
  if (/Invalid login credentials/i.test(m)) return 'המייל או הסיסמה לא נכונים.';
  if (/User already registered/i.test(m)) return 'כבר יש חשבון עם המייל הזה. אפשר להתחבר.';
  if (/Password should be at least/i.test(m)) return 'הסיסמה צריכה להיות באורך 6 תווים לפחות.';
  if (/Email not confirmed/i.test(m)) return 'צריך לאשר את המייל לפני הכניסה.';
  if (/rate limit/i.test(m)) return 'יותר מדי ניסיונות. נסי שוב בעוד כמה דקות.';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'אין חיבור לשרת. בדקי את האינטרנט ונסי שוב.';
  if (/violates foreign key constraint.*rentals/i.test(m)) return 'אי אפשר למחוק שמלה שיש לה הזמנות. אפשר להשהות אותה.';
  if (/row-level security/i.test(m)) return 'אין הרשאה לפעולה הזו.';
  return m;
}
