import TermsLink from './TermsLink.jsx';
import { MARKETING_TEXT } from '../lib/marketing.js';
import { t } from '../lib/i18n.js';

// The three boxes of a new account, the same with an email (Login.jsx) and after Google (Welcome.jsx).
// missing() says which required one isn't ticked yet.
export const missing = (f) => (!f.adult ? t("השימוש באתר הוא מגיל 18. צריך לאשר את הגיל ואת הפרטים.")
  : !f.terms ? t("צריך לאשר את תנאי השימוש ומדיניות הפרטיות.") : '');

export default function SignupConsents({ f, setF }) {
  const box = (k) => ({ type: 'checkbox', checked: f[k], onChange: (e) => setF({ ...f, [k]: e.target.checked }) });
  return (
    <>
      <label className="check"><input {...box('adult')} /><span>{t("אני בת 18 ומעלה, והפרטים שמסרתי נכונים.")} {t("(חובה)")}</span></label>
      <label className="check">
        <input {...box('terms')} />
        <span>{t("קראתי ואני מאשרת את")} <TermsLink>{t("תנאי השימוש, מדיניות הפרטיות וכללי הקהילה")}</TermsLink> {t("(חובה)")}</span>
      </label>
      <label className="check"><input {...box('marketing')} /><span>{MARKETING_TEXT}</span></label>
    </>
  );
}

// Right above the button that creates the account.
export function PrivacyNote() {
  return <p className="muted small" style={{ margin: 0 }}>{t("בהרשמה נשמרים השם, העיר, המייל והנייד שלך.")} <TermsLink part="privacy">{t("מה עושים עם הפרטים שלי?")}</TermsLink></p>;
}
