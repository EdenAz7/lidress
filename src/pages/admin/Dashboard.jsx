import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase, errorText } from '../../lib/supabase.js';
import { agorot, todayIL } from '../../lib/format.js';
import { rangePreset, can } from '../../lib/admin.js';
import { Head, Seg, ListState, useRole } from './kit.jsx';
import { useGate } from './TwoStep.jsx';

function Kpi({ label, value, sub, to, alert }) {
  const body = (<><span className="kpi-label">{label}</span><span className="kpi-value">{value}</span>{sub && <span className="kpi-sub">{sub}</span>}</>);
  return to ? <Link to={to} className={`kpi${alert ? ' alert' : ''}`}>{body}</Link> : <div className={`kpi${alert ? ' alert' : ''}`}>{body}</div>;
}

const duration = (min) => (min == null ? '—' : min < 60 ? `${min} דק׳` : `${(min / 60).toFixed(1).replace('.0', '')} שע׳`);

function GmvChart({ daily }) {
  if (!daily?.length) return null;
  const W = 720, H = 180, P = 28;
  const max = Math.max(1, ...daily.map((d) => d.gmv));
  const bw = (W - P * 2) / daily.length;
  const total = daily.reduce((s, d) => s + d.gmv, 0);
  const step = Math.ceil(daily.length / 8);
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`מחזור יומי בטווח. סה״כ ${agorot(total)}`} preserveAspectRatio="none">
      <line className="grid" x1={P} x2={W - P} y1={H - P} y2={H - P} />
      {daily.map((d, i) => {
        const h = (d.gmv / max) * (H - P * 2);
        // right-to-left: first day on the right
        const x = W - P - (i + 1) * bw;
        return (
          <g key={d.day}>
            <rect className="bar" x={x + 2} y={H - P - h} width={Math.max(2, bw - 4)} height={h} rx="3"><title>{`${d.day.slice(8)}/${d.day.slice(5, 7)}: ${agorot(d.gmv)} · ${d.requests} בקשות`}</title></rect>
            {i % step === 0 && <text className="axis" x={x + bw / 2} y={H - 8} textAnchor="middle">{`${Number(d.day.slice(8))}/${Number(d.day.slice(5, 7))}`}</text>}
          </g>
        );
      })}
    </svg>
  );
}

export default function Dashboard() {
  const role = useRole();
  const { gate } = useGate();
  const [preset, setPreset] = useState('30');
  const [range, setRange] = useState(rangePreset('30'));
  const [s, setS] = useState(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    if (!range.from || !range.to) return;   // a date is being changed
    setErr(''); setS(null);
    const { data, error } = await supabase.rpc('admin_stats', { p_from: range.from, p_to: range.to });
    if (error) return setErr(errorText(error));
    const { data: flow } = await supabase.rpc('admin_stats_flow', { p_from: range.from, p_to: range.to });
    // now, whatever the range: paid, already started, and nobody marked the handover
    const { count: stuck } = await supabase.from('rentals').select('id', { count: 'exact', head: true }).eq('status', 'paid').lte('start_date', todayIL());
    setS({ ...data, flow, stuck: stuck || 0 });
  }, [range]);
  useEffect(() => { load(); }, [load]);

  const pick = (k) => { setPreset(k); if (k !== 'custom') setRange(rangePreset(k)); };
  const people = can(role, 'manager', 'service');
  const money = can(role, 'manager', 'finance');
  const orders = can(role, 'manager', 'service', 'finance');

  return (
    <>
      <Head title="לוח בקרה" text="המספרים לפי שעון ישראל. לחיצה על מדד פותחת את הרשימה.">
        <Seg label="טווח" value={preset} onChange={pick} options={[['7', '7 ימים'], ['30', '30 ימים'], ['month', 'החודש'], ['90', '90 ימים'], ['custom', 'טווח אחר']]} />
        {preset === 'custom' && (
          <>
            <label className="adm-label">מ־<input className="adm-input" type="date" value={range.from} max={range.to} onChange={(e) => setRange({ ...range, from: e.target.value })} /></label>
            <label className="adm-label">עד<input className="adm-input" type="date" value={range.to} min={range.from} onChange={(e) => setRange({ ...range, to: e.target.value })} /></label>
          </>
        )}
      </Head>
      {!gate.enabled && <p className="adm-note">הכניסה בשני שלבים עוד לא מופעלת בחשבון שלך. היא שומרת על הפרטים של המשתמשות גם אם מישהו גילה את הסיסמה. <Link to="/admin/security">להפעלה</Link></p>}
      <ListState loading={!s && !err} error={err} onRetry={load} />
      {s && (
        <>
          <section className="kpis" aria-label="מדדים">
            <Kpi label="משתמשות" value={s.users_total} sub={`${s.users_new} חדשות בטווח`} to={people ? '/admin/users' : null} />
            <Kpi label="שמלות פעילות" value={s.listings_active} sub={`${s.listings_new} חדשות · ${s.listings_hidden} מוסתרות`} to={role !== 'finance' ? '/admin/listings' : null} />
            <Kpi label="בקשות השכרה" value={s.requests} sub={`${s.pending_now} ממתינות לתשובה עכשיו`} to={orders ? '/admin/rentals?status=pending' : null} />
            <Kpi label="עסקאות ששולמו" value={s.deals} sub={`${s.cancelled} ביטולים בטווח`} to={orders ? '/admin/rentals?status=paid_all' : null} />
            {s.flow && <Kpi label="זמן תשובה ממוצע" value={duration(s.flow.avg_answer_minutes)} sub={`${s.flow.answered} בקשות שנענו`} />}
            {s.flow && <Kpi label="בקשות שהפכו לעסקה" value={s.flow.closed ? `${Math.round((s.flow.paid / s.flow.closed) * 100)}%` : '—'} sub={`${s.flow.paid} מתוך ${s.flow.closed} שהסתיימו`} />}
            <Kpi label="מחזור (GMV)" value={agorot(s.gmv)} sub="דמי השכרה ששולמו" to={money ? '/admin/finance' : null} />
            <Kpi label="עמלת LiDress" value={agorot(s.commission)} sub="18% מהמחזור" to={money ? '/admin/finance' : null} />
            {orders && <Kpi label="התחילו ולא סומנו כנמסרו" value={s.stuck} sub="הזמנות ששולמו" to="/admin/rentals?status=stuck" alert={s.stuck > 0} />}
            <Kpi label="בירורים פתוחים" value={s.disputes_open} to={people ? '/admin/disputes' : null} alert={s.disputes_open > 0} />
            <Kpi label="דיווחים פתוחים" value={s.reports_open} to={people ? '/admin/reports' : null} alert={s.reports_open > 0} />
            <Kpi label="משתמשות מושעות" value={s.users_suspended} to={people ? '/admin/users?filter=suspended' : null} />
          </section>
          <section className="adm-card">
            <h2>מחזור יומי</h2>
            <GmvChart daily={s.daily} />
          </section>
          <p className="adm-note">גרסת בדיקה: התשלומים מסומנים בכפתור בדיקה ולא עובר כסף. המספרים יהיו אמיתיים אחרי חיבור ספק סליקה.</p>
        </>
      )}
    </>
  );
}
