import { useMemo, useState } from 'react';
import Icon from './Icon.jsx';
import { dayStr, parseDay } from '../lib/format.js';
import { t, locale } from '../lib/i18n.js';

const HEB = [t("א"), t("ב"), t("ג"), t("ד"), t("ה"), t("ו"), t("ש")];
const FULL = [t("ראשון"), t("שני"), t("שלישי"), t("רביעי"), t("חמישי"), t("שישי"), t("שבת")];

// Month view, Sunday first, right to left. busy: [{start_date, end_date, kind: booked|prep|blocked}]
export default function Calendar({ busy = [], start, end, minDate, onPick }) {
  const first = parseDay(start || minDate);
  const [cursor, setCursor] = useState(new Date(first.getFullYear(), first.getMonth(), 1));

  const busyMap = useMemo(() => {
    const m = {};
    for (const b of busy) {
      let d = parseDay(b.start_date);
      const e = parseDay(b.end_date);
      while (d <= e) {
        const k = dayStr(d);
        if (m[k] !== 'booked') m[k] = b.kind === 'booked' ? 'booked' : 'prep';
        d.setDate(d.getDate() + 1);
      }
    }
    return m;
  }, [busy]);

  const y = cursor.getFullYear(), mo = cursor.getMonth();
  const lead = new Date(y, mo, 1).getDay();
  const count = new Date(y, mo + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(null);
  for (let d = 1; d <= count; d++) cells.push(dayStr(new Date(y, mo, d)));

  const minMonth = parseDay(minDate);
  const canPrev = y > minMonth.getFullYear() || (y === minMonth.getFullYear() && mo > minMonth.getMonth());

  function pick(d) {
    if (!start || end) return onPick(d, null);
    if (d < start) return onPick(d, null);
    onPick(start, d);
  }

  return (
    <section className="cal" aria-label={t("לוח זמינות")}>
      <div className="cal-head">
        <button type="button" className="icon-btn" aria-label={t("החודש הקודם")} disabled={!canPrev} onClick={() => setCursor(new Date(y, mo - 1, 1))}>
          <Icon name="back" size={20} />
        </button>
        <h3>{cursor.toLocaleDateString(locale, { month: 'long', year: 'numeric' })}</h3>
        <button type="button" className="icon-btn" aria-label={t("החודש הבא")} onClick={() => setCursor(new Date(y, mo + 1, 1))}>
          <Icon name="forward" size={20} />
        </button>
      </div>
      <div className="cal-grid">
        {HEB.map((h, i) => <abbr key={h} title={FULL[i]} className="cal-dow">{h}</abbr>)}
        {cells.map((d, i) => {
          if (!d) return <span key={'e' + i} />;
          const b = busyMap[d];
          const tooSoon = d < minDate;
          const isEdge = d === start || d === end;
          const inRange = start && end && d > start && d < end;
          let cls = 'cal-day';
          let state = t("זמין");
          if (tooSoon) { cls += ' is-past'; state = t("לא ניתן להזמין"); }
          else if (b === 'booked') { cls += ' is-booked'; state = t("תפוס"); }
          else if (b) { cls += ' is-prep'; state = t("לא זמין (הכנה או חסימה)"); }
          if (inRange) { cls += ' is-range'; state = t("בתוך הטווח שנבחר"); }
          if (isEdge) { cls += ' is-edge'; state = d === start ? t("תאריך התחלה") : t("תאריך החזרה"); }
          return (
            <button key={d} type="button" className={cls} disabled={tooSoon || !!b} onClick={() => pick(d)}
              aria-label={`${parseDay(d).getDate()} ${cursor.toLocaleDateString(locale, { month: 'long' })}, ${state}`}
              aria-pressed={isEdge || inRange ? true : undefined}>
              {parseDay(d).getDate()}
            </button>
          );
        })}
      </div>
      <ul className="cal-legend">
        <li><span className="lg lg-edge" />{t("התחלה וסיום")}</li>
        <li><span className="lg lg-range" />{t("ימי ההשכרה")}</li>
        <li><span className="lg lg-booked" /><s>{t("תפוס")}</s></li>
        <li><span className="lg lg-prep" />{t("הכנה או חסימה")}</li>
      </ul>
    </section>
  );
}

export function rangeHasBusy(busy, start, end) {
  return busy.some((b) => !(b.end_date < start || b.start_date > end));
}
