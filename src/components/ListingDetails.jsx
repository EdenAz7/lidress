import Icon from './Icon.jsx';
import { eventDays, ils, sizeLabel, includedDays, maxDays, minDays, fmtHeight, dressLateFee, CLEANING_FREE_DAYS, BASE_DAYS, LATE_NOT_YET, LATE_MAX_PERCENT } from '../lib/format.js';
import { typeName, useCategories } from '../lib/categories.js';
import { t } from '../lib/i18n.js';

// The dress's details. The same on its page and in the preview before publishing.
export default function ListingDetails({ l, children }) {
  const body = [['bust', t("חזה")], ['waist', t("מותן")], ['hips', t("ירכיים")]].filter(([k]) => l[k]);
  const late = dressLateFee(l);
  useCategories();   // draws the type again when the names arrive
  return (
    <>
      <div className="stack6">
        {children}
        <h1 className="h1">{l.title}</h1>
        <p className="price-lg">{ils(l.price_event)} <small>{t("לאירוע, עד")} {eventDays(l)} {t("ימי עסקים")}{l.price_extra_day && maxDays(l) > includedDays(l) ? t(" · יום עסקים נוסף {0}", [ils(l.price_extra_day)]) : ''}</small></p>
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
      {l.description && <p className="body">{l.description}</p>}

      <section className="infobox">
        <div className="info-row">
          <Icon name="shield" style={{ color: '#782345', flexShrink: 0 }} />
          <div><strong>{t("פיקדון")} {ils(l.deposit)}</strong><br /><span className="muted">{t("תפיסת מסגרת באשראי יום-יומיים לפני המסירה. זה לא חיוב, והמסגרת משתחררת אחרי אישור ההחזרה.")}</span></div>
        </div>
        <div className="info-row">
          <Icon name="clock" style={{ color: '#782345', flexShrink: 0 }} />
          <div><strong>{late ? t("איחור בהחזרה: {0} לכל יום עסקים", [ils(late)]) : t("איחור בהחזרה: בלי תשלום")}</strong><br />
            <span className="muted">{!late ? '' : (late < l.price_extra_day ? t("לכל היותר {0}% מהמחיר לאירוע, ועד גובה הפיקדון, כשהמשכירה לא אישרה את האיחור.", [LATE_MAX_PERCENT])
              : t("כמו המחיר ליום עסקים נוסף, עד גובה הפיקדון, כשהמשכירה לא אישרה את האיחור.")) + ' '}{t("צריכה עוד זמן? מבקשים מהמשכירה איחור בעמוד ההזמנה.")}{late ? ' ' + LATE_NOT_YET : ''}</span></div>
        </div>
        <div className="info-row">
          <Icon name="drop" style={{ color: '#782345', flexShrink: 0 }} />
          <div><strong>{l.cleaning === 'included' ? t("ניקוי כלול במחיר") : t("מחזירים אחרי ניקוי יבש · {0} ימי עסקים נוספים חינם", [CLEANING_FREE_DAYS])}</strong><br />
            <span className="muted">{l.cleaning === 'included' ? t("מחזירים בלי ניקוי. המשכירה דואגת לניקוי.") : t("השוכרת דואגת לניקוי יבש לפני ההחזרה, ולכן המחיר כולל {0} ימי עסקים במקום {1}.", [includedDays(l), BASE_DAYS])}</span></div>
        </div>
        <div className="info-row">
          <Icon name="hanger" style={{ color: '#782345', flexShrink: 0 }} />
          <div><strong>{l.try_on ? t("אפשר למדוד לפני ההשכרה") : t("בלי מדידה")}</strong><br />
            <span className="muted">{l.try_on ? t("קובעות מדידה עם המשכירה בעמוד ההזמנה, אחרי תשלום המקדמה.") : t("השמלה ללא אפשרות מדידה מוקדמת, וההזמנה היא על אחריותך.")}</span></div>
        </div>
        <div className="info-row">
          <Icon name="pin" style={{ color: '#782345', flexShrink: 0 }} />
          <div><strong>{t("איסוף עצמי,")} {l.city}{l.area_note ? ` (${l.area_note})` : ''}</strong><br /><span className="muted">{t("הכתובת המדויקת והטלפון נמסרים רק אחרי תשלום.")}</span></div>
        </div>
      </section>
    </>
  );
}
