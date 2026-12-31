import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import TermsNote from '../components/TermsNote.jsx';
import { TopBar } from '../components/ui.jsx';
import { t } from '../lib/i18n.js';

export const RENT = [
  ['search', 'מוצאות שמלה', 'מחפשות בקטלוג או ב-Swipe לפי סוג אירוע, מידה, צבע ועיר. שמלה שאהבתן נשמרת במועדפים.'],
  ['calendar', 'בוחרות תאריכים ושולחות בקשה', 'המחיר לאירוע הוא ל-5 ימי עסקים, או ל-7 כשהשוכרת דואגת לניקוי יבש. שישי ושבת לא נספרים, ועל ימים נוספים משלמים בנפרד. בשלב הזה עוד לא משלמים.'],
  ['check', 'המשכירה מאשרת', 'יש לה 48 שעות לענות. אחרי האישור משלמים באתר, ואז ההזמנה סופית והתאריכים שמורים לך.'],
  ['chat', 'מתאמות איסוף בצ׳אט', 'מספר הטלפון נחשף לשתיכן אחרי התשלום. באיסוף נותנות למשכירה את קוד המסירה מעמוד ההזמנה, ומצלמות את השמלה.'],
  ['dress', 'נהנות באירוע', 'כשמחזירות את השמלה מסמנות זאת באתר. למשכירה יש 48 שעות לבדוק אותה, ואז ההשכרה נסגרת.'],
  ['star', 'מדרגות', 'דירוג קצר עוזר לשוכרות ולמשכירות הבאות לבחור בביטחון.'],
];
export const LEND = [
  ['camera', 'מפרסמות שמלה', 'ארבעה שלבים קצרים: תמונות, פרטים ומידות, מחיר לאירוע (ל-5 או 7 ימי עסקים), מחיר ליום נוסף ופיקדון, וימים שבהם השמלה פנויה.'],
  ['bell', 'מקבלות בקשה', 'התראה מגיעה באתר, במייל ובטלפון. יש לך 48 שעות לאשר או לדחות, ואפשר לשאול שאלות בצ׳אט.'],
  ['card', 'השוכרת משלמת', 'אחרי התשלום ההזמנה סופית, ואותם תאריכים כבר לא פתוחים לאחרות.'],
  ['key', 'מוסרות את השמלה', 'מתאמות איסוף בצ׳אט. באיסוף מקלידות את קוד המסירה שהשוכרת נותנת, ומצלמות את מצב השמלה.'],
  ['hanger', 'מקבלות אותה בחזרה', 'בודקות שהשמלה תקינה ומאשרות באתר, או מדווחות על בעיה תוך 48 שעות.'],
  ['heart', 'מרוויחות מהארון', 'מכל השכרה מקבלות את הסכום פחות 18% עמלת LiDress.'],
];

// "How it works", step by step, for renters and for owners.
export default function HowItWorks() {
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState(params.get('tab') === 'lend' ? 'lend' : 'rent');
  const steps = tab === 'lend' ? LEND : RENT;
  const pick = (k) => { setTab(k); setParams(k === 'lend' ? { tab: 'lend' } : {}, { replace: true }); };

  return (
    <>
      <TopBar title={t('איך זה עובד')} />
      <main className="page pad stack18">
        <p className="body">{t('LiDress מחברת בין מי שיש לה שמלות לאירועים בארון לבין מי שמחפשת שמלה לאירוע הבא. ככה זה עובד:')}</p>
        <div className="tabs" role="tablist" aria-label={t('למי ההסבר')}>
          <button type="button" role="tab" aria-selected={tab === 'rent'} className={tab === 'rent' ? 'on' : ''} onClick={() => pick('rent')}>{t('שוכרות שמלה')}</button>
          <button type="button" role="tab" aria-selected={tab === 'lend'} className={tab === 'lend' ? 'on' : ''} onClick={() => pick('lend')}>{t('משכירות שמלה')}</button>
        </div>
        <div role="tabpanel">
          <ol className="howsteps" role="list">
            {steps.map(([icon, title, text], i) => (
              <li key={title} className="howstep">
                <span className="howstep-num" aria-hidden="true">{i + 1}</span>
                <span className="howstep-ic" aria-hidden="true"><Icon name={icon} size={22} /></span>
                <div className="stack4">
                  <h2 className="h3">{t(title)}</h2>
                  <p className="muted">{t(text)}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <TermsNote />
        {tab === 'rent'
          ? <Link to="/catalog" className="btn btn-primary btn-block">{t('למצוא שמלה')}</Link>
          : <Link to="/publish" className="btn btn-primary btn-block">{t('לפרסם שמלה')}</Link>}
        <p className="muted small center">{t('יש שאלה?')} <Link to="/faq" className="link-strong">{t('שאלות נפוצות')}</Link> · <Link to="/support" className="link-strong">{t('פנייה לתמיכה')}</Link></p>
      </main>
    </>
  );
}
