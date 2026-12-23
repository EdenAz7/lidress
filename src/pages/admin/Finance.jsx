import { useCallback, useEffect, useState } from 'react';
import { supabase, errorText } from '../../lib/supabase.js';
import { agorot, STATUS } from '../../lib/format.js';
import { rangePreset, downloadCsv, fmtDateTime } from '../../lib/admin.js';
import { Head, Seg, ListState } from './kit.jsx';

const ils = (a) => ((Number(a) || 0) / 100).toFixed(2);

export default function Finance() {
  const [preset, setPreset] = useState('month');
  const [range, setRange] = useState(rangePreset('month'));
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!range.from || !range.to) return;   // a date is being changed
    setErr(''); setRows(null);
    const { data, error } = await supabase.rpc('admin_finance', { p_from: range.from, p_to: range.to });
    if (error) { setErr(errorText(error)); setRows([]); return; }
    setRows(data);
  }, [range]);
  useEffect(() => { load(); }, [load]);

  const pick = (k) => { setPreset(k); if (k !== 'custom') setRange(rangePreset(k)); };
  const sum = (k) => (rows || []).reduce((s, r) => s + Number(r[k] || 0), 0);

  async function exportCsv() {
    setBusy(true); setErr('');
    const { data, error } = await supabase.rpc('admin_export_rentals', { p_from: range.from, p_to: range.to });
    setBusy(false);
    if (error) return setErr(errorText(error));
    downloadCsv(`lidress-rentals-${range.from}-${range.to}.csv`, data, [
      { label: 'קוד', key: 'code' },
      { label: 'סטטוס', get: (r) => STATUS[r.status]?.label || r.status },
      { label: 'נוצרה', get: (r) => fmtDateTime(r.created_at) },
      { label: 'שולמה', get: (r) => (r.paid_at ? fmtDateTime(r.paid_at) : '') },
      { label: 'מתאריך', key: 'start_date' },
      { label: 'עד תאריך', key: 'end_date' },
      { label: 'ימים', key: 'days' },
      { label: 'שמלה', key: 'dress' },
      { label: 'שוכרת', key: 'renter' },
      { label: 'מייל שוכרת', key: 'renter_email' },
      { label: 'משכירה', key: 'owner' },
      { label: 'מייל משכירה', key: 'owner_email' },
      { label: 'דמי השכרה ₪', get: (r) => ils(r.rent_amount) },
      { label: 'עמלה ₪', get: (r) => ils(r.commission) },
      { label: 'נטו למשכירה ₪', get: (r) => ils(r.owner_net) },
      { label: 'פיקדון ₪', get: (r) => ils(r.deposit) },
      { label: 'בוטלה ע״י', key: 'cancelled_by' },
    ]);
  }

  return (
    <>
      <Head title="כספים ודוחות" text="עסקאות ששולמו בטווח, לפי משכירה. הייצוא כולל את כל ההזמנות שנוצרו בטווח ונרשם ביומן.">
        <Seg label="טווח" value={preset} onChange={pick} options={[['month', 'החודש'], ['30', '30 ימים'], ['90', '90 ימים'], ['custom', 'טווח אחר']]} />
        {preset === 'custom' && (
          <>
            <label className="adm-label">מ־<input className="adm-input" type="date" value={range.from} max={range.to} onChange={(e) => setRange({ ...range, from: e.target.value })} /></label>
            <label className="adm-label">עד<input className="adm-input" type="date" value={range.to} min={range.from} onChange={(e) => setRange({ ...range, to: e.target.value })} /></label>
          </>
        )}
        <button type="button" className="btn btn-sm btn-primary" onClick={exportCsv} disabled={busy}>{busy ? 'מכין…' : 'ייצוא הזמנות ל-CSV'}</button>
      </Head>
      <p className="adm-note">גרסת בדיקה: אין עדיין ספק סליקה, ולכן אין העברות כספים אמיתיות. אחרי החיבור יופיעו כאן גם מזהי עסקה, החזרים והעברות למשכירות.</p>
      <ListState loading={!rows} error={err} empty={rows?.length === 0} onRetry={load} emptyText="אין עסקאות ששולמו בטווח" />
      {rows?.length > 0 && (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>משכירה</th><th>עסקאות</th><th>דמי השכרה</th><th>עמלת LiDress</th><th>נטו למשכירה</th><th>פיקדונות</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.owner_id}>
                  <td><strong>{r.first_name}</strong><span className="sub" dir="ltr" style={{ textAlign: 'right' }}>{r.email}</span></td>
                  <td className="num">{r.deals}</td>
                  <td className="num">{agorot(r.gross)}</td>
                  <td className="num">{agorot(r.commission)}</td>
                  <td className="num">{agorot(r.net)}</td>
                  <td className="num">{agorot(r.deposits)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr><td>סה״כ</td><td className="num">{sum('deals')}</td><td className="num">{agorot(sum('gross'))}</td><td className="num">{agorot(sum('commission'))}</td><td className="num">{agorot(sum('net'))}</td><td className="num">{agorot(sum('deposits'))}</td></tr>
            </tfoot>
          </table>
        </div>
      )}
    </>
  );
}
