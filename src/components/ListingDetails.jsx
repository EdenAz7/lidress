import { Link } from 'react-router-dom';
import Icon from './Icon.jsx';
import TermsNote from './TermsNote.jsx';
import PriceDays, { daysCovered, daysExample } from './PriceDays.jsx';
import { eventDays, ils, sizeLabel, includedDays, maxDays, minDays, fmtHeight, dressLateFee, CLEANING_FREE_DAYS, BASE_DAYS, LATE_NOT_YET, LATE_MAX_PERCENT, PAY_NOT_YET } from '../lib/format.js';
import { typeName, useCategories } from '../lib/categories.js';
import { t } from '../lib/i18n.js';

// A line that opens on a tap (Eden, 2026-12-29). What she has to know stands in the title, so it is read without opening.
function Fold({ icon, title, sub, open, children }) {
  return (
    <details className="fold" open={open}>
      <summary>
        <Icon name={icon} />
        <span className="grow minw0">{title}{sub && <span className="fold-sub muted small">{sub}</span>}</span>
        <span className="fold-sign"><Icon name="plus" size={20} /><Icon name="minus" size={20} /></span>
      </summary>
      <div className="fold-body muted">{children}</div>
    </details>
  );
}

// The dress's details. The same on its page and in the preview before publishing.
// preview: without links, because they would lead her out of the form.
export default function ListingDetails({ l, preview, children }) {
  const body = [['bust', t("חזה")], ['waist', t("מותן")], ['hips', t("ירכיים")]].filter(([k]) => l[k]);
  const late = dressLateFee(l);
  useCategories();   // draws the type again when the names arrive
  return (
    <>
      <div className="stack6">
        {children}
        <h1 className="h1">{l.title}</h1>
        <p className="price-lg">{ils(l.price_event)} <small>{daysCovered(l)}</small></p>
        <PriceDays l={l} />
        {minDays(l) > 1 && <p className="muted small">{t("ההשכרה היא ל-{0} ימי עסקים לפחות.", [minDays(l)])}</p>}
      </div>
      <div className="wrap8">
        <span className="tag">{sizeLabel(l)}</span>
        {l.category && <span className="tag">{typeName(l.category)}</span>}
        {l.color && <span className="tag">{t(l.color)}</span>}
        {l.length && <span className="tag">{t(l.length)}</span>}
        {l.sleeve && <span className="tag">{t("שרוול:")} {t(l.sleeve)}</span>}
        {l.modest && <span className="tag">{t("סגנון צנוע")}</span>}
        {l.model_height && <span className="tag tag-strong"><Icon name="ruler" size={16} /> {t("בתמונות: אישה בגובה")} {fmtHeight(l.model_height)}</span>}
        {l.brand && <span className="tag">{l.brand}</span>}
        <span className="tag">{t("מצב:")} {t(l.condition)}</span>
      </div>
      {body.length > 0 && <p className="body"><strong>{t("היקפי השמלה בס״מ:")}</strong> {body.map(([k, label]) => `${label} ${l[k]}`).join(' · ')}</p>}

      <div className="folds">
        {l.description && <Fold icon="dress" title={t("תיאור השמלה")} open><p>{l.description}</p></Fold>}
        <Fold icon="calendar" title={t("{0} ימי עסקים כלולים במחיר", [eventDays(l)])} sub={daysExample(l)}>
          <ul className="bullets">
            {l.cleaning === 'renter' && eventDays(l) > BASE_DAYS && <li>{t("{0} ימי עסקים, ועוד {1} כי השוכרת דואגת לניקוי יבש.", [BASE_DAYS, eventDays(l) - BASE_DAYS])}</li>}
            {l.price_extra_day > 0 && maxDays(l) > includedDays(l) && <li>{t("על כל יום עסקים נוסף שמסמנים ביומן משלמים {0}. את הסכום המלא רואים לפני ששולחים בקשה.", [ils(l.price_extra_day)])}</li>}
            <li>{t("ההשכרה הארוכה ביותר לשמלה הזאת היא {0} ימי עסקים.", [maxDays(l)])}</li>
            <li>{t("יום נוסף שמזמינים מראש הוא לא איחור. איחור הוא רק כשהשמלה חוזרת אחרי התאריך שנקבע, בלי אישור של המשכירה.")}</li>
          </ul>
        </Fold>
        <Fold icon="card" title={`${t("פיקדון")} ${ils(l.deposit)}`}>
          <p>{t("תפיסת מסגרת באשראי יום-יומיים לפני המסירה. זה לא חיוב, והמסגרת משתחררת אחרי אישור ההחזרה.")}</p>
        </Fold>
        <Fold icon="clock" title={late ? t("איחור בהחזרה: {0} לכל יום עסקים", [ils(late)]) : t("איחור בהחזרה: בלי תשלום")}>
          <p>{!late ? '' : (late < l.price_extra_day ? t("לכל היותר {0}% מהמחיר לאירוע, ועד גובה הפיקדון, כשהמשכירה לא אישרה את האיחור.", [LATE_MAX_PERCENT])
            : t("כמו המחיר ליום עסקים נוסף, עד גובה הפיקדון, כשהמשכירה לא אישרה את האיחור.")) + ' '}{t("צריכה עוד זמן? מבקשים מהמשכירה איחור בעמוד ההזמנה.")}{late ? ' ' + LATE_NOT_YET : ''}</p>
        </Fold>
        <Fold icon="drop" title={l.cleaning === 'included' ? t("ניקוי כלול במחיר") : t("מחזירים אחרי ניקוי יבש · {0} ימי עסקים נוספים חינם", [CLEANING_FREE_DAYS])}>
          <p>{l.cleaning === 'included' ? t("מחזירים בלי ניקוי. המשכירה דואגת לניקוי.") : t("השוכרת דואגת לניקוי יבש לפני ההחזרה, ולכן המחיר כולל {0} ימי עסקים במקום {1}.", [includedDays(l), BASE_DAYS])}</p>
        </Fold>
        <Fold icon="hanger" title={l.try_on ? t("אפשר למדוד לפני ההשכרה") : t("בלי מדידה")}>
          <p>{l.try_on ? t("קובעות מדידה עם המשכירה בעמוד ההזמנה, אחרי תשלום המקדמה.") : t("השמלה ללא אפשרות מדידה מוקדמת, וההזמנה היא על אחריותך.")}</p>
        </Fold>
        <Fold icon="pin" title={t("מסירה והחזרה")} sub={`${t("איסוף עצמי,")} ${l.city}${l.area_note ? ` (${l.area_note})` : ''}`}>
          <ul className="bullets">
            <li>{t("הכתובת המדויקת והטלפון נמסרים רק אחרי תשלום.")}</li>
            <li>{t("אחרי התשלום מסכמות בצ׳אט או בטלפון מתי נפגשות.")}</li>
            <li>{t("במסירה בודקות את השמלה, מצלמות אותה, ורק אז נותנות למשכירה את קוד המסירה.")}</li>
            <li>{t("בסוף מחזירות את השמלה למשכירה ומסמנות את זה בעמוד ההזמנה. יש לה 48 שעות לבדוק אותה.")}</li>
          </ul>
        </Fold>
        <Fold icon="shield" title={t("איך את מוגנת")}>
          {/* only what the site does today: a new promise here is a legal text, and needs Eden and the lawyer */}
          <ul className="bullets">
            <li>{t("משלמים רק אחרי שהמשכירה אישרה. שליחת בקשה לא עולה כסף.")}</li>
            <li>{t("הטלפון שלך נחשף רק למשכירה, ורק אחרי התשלום.")}</li>
            <li>{t("התמונות מהמסירה ומההחזרה נשמרות בעמוד ההזמנה.")}</li>
            <li>{t("השמלה לא כמו בתיאור, או שיש בה פגם? מדווחות בעמוד ההזמנה, וצוות LiDress בודק ומחליט.")}</li>
            <li>{t("המשכירה ביטלה? מקבלים החזר מלא.")} {!preview && <Link to="/cancel">{t("כל כללי הביטול")}</Link>}</li>
          </ul>
          <p>{PAY_NOT_YET}</p>
        </Fold>
      </div>
      <TermsNote plain={preview} />
    </>
  );
}
