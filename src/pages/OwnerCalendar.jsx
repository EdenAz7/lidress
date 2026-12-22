import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { TopBar, Loader, ErrorBox, Chip } from '../components/ui.jsx';
import { supabase, errorText } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { STATUS, addDays, dayStr, fmtDay, fmtRange, parseDay, todayIL } from '../lib/format.js';
import { t, locale } from '../lib/i18n.js';

const SHOWN = ['pending', 'approved', 'paid', 'handed_over', 'returned', 'disputed', 'completed'];
const DOW = [t("א"), t("ב"), t("ג"), t("ד"), t("ה"), t("ו"), t("ש")];
const PAGE = 1000;

// One calendar for all of an owner's dresses: rentals, requests that wait for her, and blocked dates.
export default function OwnerCalendar() {
  const { user } = useAuth();
  const today = todayIL();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [day, setDay] = useState(null);
  const [items, setItems] = useState(null);
  const [err, setErr] = useState('');

  const first = `${month}-01`;
  const next = dayStr(new Date(parseDay(first).getFullYear(), parseDay(first).getMonth() + 1, 1));
  const last = addDays(next, -1);

  useEffect(() => {
    let alive = true;
    setItems(null); setErr('');
    (async () => {
      const [r, b] = await Promise.all([
        supabase.from('rentals').select('id, status, start_date, end_date, snapshot, renter:profiles!rentals_renter_id_fkey(first_name)')
          .eq('owner_id', user.id).in('status', SHOWN).lte('start_date', last).gte('end_date', first).order('start_date').limit(PAGE),
        supabase.from('blocks').select('id, start_date, end_date, listing:listings!inner(id, title, owner_id)')
          .eq('listing.owner_id', user.id).lte('start_date', last).gte('end_date', first).order('start_date').limit(PAGE),
      ]);
      if (r.error || b.error) throw r.error || b.error;
      return [
        ...r.data.map((x) => ({ key: x.id, to: `/r/${x.id}`, title: x.snapshot?.title, who: x.renter?.first_name, status: x.status, start: x.start_date, end: x.end_date })),
        ...b.data.map((x) => ({ key: 'b' + x.id, to: `/publish/${x.listing.id}`, title: x.listing.title, status: 'blocked', start: x.start_date, end: x.end_date })),
      ].sort((x, y) => (x.start < y.start ? -1 : 1));
    })().then((d) => alive && setItems(d)).catch((e) => alive && setErr(errorText(e)));
    return () => { alive = false; };
  }, [user.id, first, last]);

  const byDay = useMemo(() => {
    const m = {};
    for (const x of items || []) {
      for (let d = x.start < first ? first : x.start; d <= x.end && d <= last; d = addDays(d, 1)) (m[d] ||= []).push(x);
    }
    return m;
  }, [items, first, last]);

  const move = (n) => {
    const d = parseDay(first);
    setMonth(dayStr(new Date(d.getFullYear(), d.getMonth() + n, 1)).slice(0, 7)); setDay(null);
  };
  const lead = parseDay(first).getDay();
  const count = parseDay(last).getDate();
  const list = day ? byDay[day] || [] : items || [];

  return (
    <>
      <TopBar title={t("היומן שלי")} to="/closet" />
      <main className="page pad stack14">
        <section className="cal" aria-label={t("יומן לכל השמלות")}>
          <div className="cal-head">
            <button type="button" className="icon-btn" aria-label={t("החודש הקודם")} onClick={() => move(-1)}><Icon name="back" size={20} /></button>
            <h2 className="fs18" style={{ margin: 0 }}>{parseDay(first).toLocaleDateString(locale, { month: 'long', year: 'numeric' })}</h2>
            <button type="button" className="icon-btn" aria-label={t("החודש הבא")} onClick={() => move(1)}><Icon name="forward" size={20} /></button>
          </div>
          <div className="cal-grid">
            {DOW.map((h, i) => <span key={i} className="cal-dow" aria-hidden="true">{h}</span>)}
            {Array.from({ length: lead }, (_, i) => <span key={'e' + i} />)}
            {Array.from({ length: count }, (_, i) => {
              const d = addDays(first, i);
              const xs = byDay[d] || [];
              return (
                <button key={d} type="button" className={`cal-day own${d === day ? ' is-edge' : ''}${d === today ? ' is-today' : ''}`} aria-pressed={d === day}
                  aria-label={`${fmtDay(d)}, ${xs.length ? t("{0} אירועים", [xs.length]) : t("אין אירועים")}`} onClick={() => setDay(d === day ? null : d)}>
                  {i + 1}
                  <span className="cal-dots" aria-hidden="true">{xs.slice(0, 3).map((x) => <i key={x.key} className={`dot-${x.status === 'blocked' ? 'block' : x.status === 'pending' ? 'wait' : 'rent'}`} />)}</span>
                </button>
              );
            })}
          </div>
          <ul className="cal-legend">
            <li><i className="dot-rent" />{t("השכרה")}</li>
            <li><i className="dot-wait" />{t("בקשה שמחכה לך")}</li>
            <li><i className="dot-block" />{t("תאריכים שחסמת")}</li>
          </ul>
        </section>
        <div className="row between">
          <h2 className="h2">{day ? fmtDay(day, { weekday: 'long', day: 'numeric', month: 'long' }) : t("כל החודש")}</h2>
          {day && <button type="button" className="btn-link small" onClick={() => setDay(null)}>{t("לכל החודש")}</button>}
        </div>
        <ErrorBox>{err}</ErrorBox>
        {!items && !err && <Loader />}
        {items && list.length === 0 && <p className="muted" style={{ margin: 0 }}>{t("אין השכרות או חסימות.")}</p>}
        {list.map((x) => (
          <Link key={x.key} to={x.to} className="calrow">
            <span className="stack2 grow minw0">
              <strong>{x.title}</strong>
              <span className="muted small">{x.start === x.end ? fmtDay(x.start) : fmtRange(x.start, x.end)}{x.who ? ` · ${x.who}` : ''}</span>
            </span>
            {x.status === 'blocked' ? <Chip>{t("חסום")}</Chip> : <Chip tone={STATUS[x.status]?.tone}>{STATUS[x.status]?.label}</Chip>}
          </Link>
        ))}
      </main>
    </>
  );
}
