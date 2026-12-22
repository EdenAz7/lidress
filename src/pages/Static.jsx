import { Link } from 'react-router-dom';
import { TopBar } from '../components/ui.jsx';
import { t } from '../lib/i18n.js';

export function Accessibility() {
  return (
    <>
      <TopBar title={t("הצהרת נגישות")} />
      <main className="page pad stack14 body">
        <p>{t("אנחנו ב-LiDress רוצים שכל אחת תוכל להשתמש באתר ובאפליקציה. האתר נבנה לפי התקן הישראלי ת״י 5568, המבוסס על הנחיות WCAG ברמה AA.")}</p>
        <h2 className="h2">{t("מה עשינו")}</h2>
        <ul className="bullets">
          <li>{t("תפריט נגישות בכל עמוד (כפתור הנגישות בצד המסך): הגדלת טקסט, ניגודיות גבוהה, הדגשת קישורים, גופן קריא, עצירת אנימציות וגווני אפור.")}</li>
          <li>{t("תמיכה מלאה בעברית ובכיוון מימין לשמאל, וגם באנגלית ובצרפתית.")}</li>
          <li>{t("ניגודיות צבעים מספקת לטקסט ולכפתורים.")}</li>
          <li>{t("כל כפתור ושדה מסומנים בשם לקורא מסך, ואפשר לנווט במקלדת.")}</li>
          <li>{t("אפשר להגדיל את הטקסט בדפדפן בלי לאבד תוכן.")}</li>
          <li>{t("אפשר לבצע כל פעולה ב-Swipe גם בכפתורים.")}</li>
        </ul>
        <h2 className="h2">{t("נתקלת בבעיה?")}</h2>
        <p>{t("אפשר לפנות לרכזת הנגישות: [שם רכזת הנגישות], [טלפון], או דרך")} <Link to="/support?cat=other" className="link-strong">{t("טופס הפנייה לתמיכה")}</Link> {t("ובמייל")} <a href="mailto:support@li-dress.com" dir="ltr" className="link-strong">support@li-dress.com</a>{t(". נשתדל לחזור תוך 5 ימי עבודה.")}</p>
        <p className="muted small">{t("עדכון אחרון: [תאריך]")}</p>
      </main>
    </>
  );
}

// The text itself, also shown in a sheet over the sign-up form (TermsLink.jsx).
export function TermsText() {
  return (
    <>
      <p className="okbox">{t("זו גרסת בדיקה. נוסח התנאים הסופי ייכתב עם עורך דין לפני ההשקה.")}</p>
      <h2 className="h2">{t("תנאי שימוש")}</h2>
      <p>{t("[נוסח תנאי השימוש: תפקיד LiDress כמתווכת, אחריות המשכירה והשוכרת, עמלה, מדיניות ביטול ואיחורים, נזק ואובדן.]")}</p>
      <h2 className="h2">{t("מדיניות פרטיות")}</h2>
      <p>{t("אנחנו שומרים שם פרטי, עיר, מייל ונייד כדי לאפשר השכרה בין משתמשות. הטלפון נחשף רק לצד השני בהזמנה ששולמה. [נוסח מלא לפי חוק הגנת הפרטיות ותיקון 13.]")}</p>
      <h2 className="h2">{t("כללי קהילה")}</h2>
      <ul className="bullets">
        <li>{t("מפרסמות רק שמלות שבבעלותכן, עם תמונות אמיתיות.")}</li>
        <li>{t("מתכתבות בכבוד ומתאמות בתוך האפליקציה.")}</li>
        <li>{t("מחזירות את השמלה בזמן ובמצב שבו התקבלה.")}</li>
      </ul>
    </>
  );
}

export function Terms() {
  return (
    <>
      <TopBar title={t("תנאי שימוש ופרטיות")} />
      <main className="page pad stack14 body"><TermsText /></main>
    </>
  );
}
