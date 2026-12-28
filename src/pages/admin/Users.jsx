import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Chip } from '../../components/ui.jsx';
import { supabase, errorText } from '../../lib/supabase.js';
import { STATUS, LISTING_STATUS, agorot, fmtRange } from '../../lib/format.js';
import { ROLES, PAGE, downloadCsv, fmtDate, fmtDateTime } from '../../lib/admin.js';
import { Head, SearchBox, Seg, Pager, ListState, Drawer, ReasonDialog, rowProps, useRole } from './kit.jsx';

function UserStatus({ u }) {
  if (u.suspended_at) return <Chip tone="err">מושעית</Chip>;
  if (u.staff_role) return <Chip tone="brand">צוות · {ROLES[u.staff_role]}</Chip>;
  return <Chip tone="ok">פעילה</Chip>;
}

function UserDrawer({ u, onClose, onChanged }) {
  const [listings, setListings] = useState(null);
  const [rentals, setRentals] = useState(null);
  const [ask, setAsk] = useState(false);

  useEffect(() => {
    supabase.from('listings').select('id, title, status, hidden_at, price_event, created_at').eq('owner_id', u.id).order('created_at', { ascending: false }).limit(50)
      .then(({ data }) => setListings(data || []));
    supabase.from('rentals').select('id, code, status, start_date, end_date, rent_amount, renter_id, snapshot').or(`renter_id.eq.${u.id},owner_id.eq.${u.id}`).order('created_at', { ascending: false }).limit(50)
      .then(({ data }) => setRentals(data || []));
  }, [u.id]);

  async function toggle(reason) {
    const { error } = await supabase.rpc('admin_set_suspension', { p_user: u.id, p_suspend: !u.suspended_at, p_reason: reason });
    if (error) return errorText(error);
    onChanged();
    return '';
  }

  return (
    <Drawer title={u.first_name || 'משתמשת'} onClose={onClose}
      footer={!u.staff_role && (
        <button type="button" className={`btn btn-sm ${u.suspended_at ? 'btn-primary' : 'btn-danger'}`} onClick={() => setAsk(true)}>
          {u.suspended_at ? 'ביטול ההשעיה' : 'השעיית המשתמשת'}
        </button>
      )}>
      <UserStatus u={u} />
      {u.suspended_at && <p className="errbox">הושעתה ב-{fmtDateTime(u.suspended_at)}: {u.suspended_reason}</p>}
      <dl className="dl">
        <dt>מייל</dt><dd dir="ltr" style={{ textAlign: 'right' }}>{u.email}</dd>
        <dt>נייד</dt><dd dir="ltr" style={{ textAlign: 'right' }}>{u.phone || '—'}</dd>
        <dt>עיר</dt><dd>{u.city || '—'}</dd>
        <dt>הצטרפה</dt><dd>{fmtDateTime(u.created_at)}</dd>
        <dt>כניסה אחרונה</dt><dd>{fmtDateTime(u.last_sign_in_at)}</dd>
        <dt>דיווחים עליה</dt><dd>{u.reports_against}</dd>
        <dt>מזהה</dt><dd className="small muted" dir="ltr" style={{ textAlign: 'right' }}>{u.id}</dd>
      </dl>
      <h3 className="sec-title">שמלות ({listings?.length ?? '…'})</h3>
      {listings?.length === 0 && <p className="muted small">אין.</p>}
      {listings?.map((l) => (
        <div key={l.id} className="row between gap10 small">
          <Link to={`/admin/listings?id=${l.id}`}>{l.title}</Link>
          <span>{l.hidden_at ? <Chip tone="err">מוסתרת</Chip> : <Chip tone={LISTING_STATUS[l.status]?.tone}>{LISTING_STATUS[l.status]?.label}</Chip>}</span>
        </div>
      ))}
      <h3 className="sec-title">הזמנות ({rentals?.length ?? '…'})</h3>
      {rentals?.length === 0 && <p className="muted small">אין.</p>}
      {rentals?.map((r) => (
        <div key={r.id} className="row between gap10 small">
          <Link to={`/admin/rentals?id=${r.id}`}>{r.code} · {r.renter_id === u.id ? 'שוכרת' : 'משכירה'}</Link>
          <span className="muted">{fmtRange(r.start_date, r.end_date)}</span>
          <span className="num">{agorot(r.rent_amount)}</span>
          <Chip tone={STATUS[r.status]?.tone}>{STATUS[r.status]?.label}</Chip>
        </div>
      ))}
      <ReasonDialog open={ask} onClose={() => setAsk(false)} onSubmit={toggle} danger={!u.suspended_at}
        title={u.suspended_at ? 'לבטל את ההשעיה?' : `להשעות את ${u.first_name}?`}
        text={u.suspended_at ? 'היא תוכל שוב לפרסם, להזמין ולכתוב בצ׳אט.' : 'משתמשת מושעית לא יכולה לפרסם, להזמין, לאשר, לשלם או לכתוב בצ׳אט, והשמלות שלה מוסתרות מהקטלוג. היא תראה את הסיבה בפרופיל.'}
        confirmLabel={u.suspended_at ? 'ביטול השעיה' : 'השעיה'} />
    </Drawer>
  );
}

export default function Users() {
  const role = useRole();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState(params.get('filter') || 'all');
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState(null);

  const load = useCallback(async () => {
    setErr('');
    const { data, error } = await supabase.rpc('admin_users', { p_search: q || null, p_filter: filter, p_limit: PAGE, p_offset: page * PAGE });
    if (error) { setErr(errorText(error)); setRows([]); return; }
    setRows(data);
    setOpen((o) => (o ? data.find((u) => u.id === o.id) || o : o));
  }, [q, filter, page]);
  useEffect(() => { load(); }, [load]);

  // everyone who agreed to updates and offers, with the date and the personal unsubscribe link that must be in the message
  async function exportMarketing() {
    const { data, error } = await supabase.rpc('admin_marketing_list');
    if (error) return setErr(errorText(error));
    downloadCsv('lidress-marketing.csv', data, [
      { label: 'שם', key: 'first_name' }, { label: 'מייל', key: 'email' }, { label: 'שפה', key: 'lang' },
      { label: 'הסכימה בתאריך', get: (r) => fmtDateTime(r.agreed_at) }, { label: 'מותר גם בוואטסאפ ובהתראות', get: (r) => (r.wide ? 'כן' : 'לא, רק במייל ובמסרון') }, { label: 'קישור הסרה אישי', key: 'unsubscribe' },
    ]);
  }

  const total = rows?.[0]?.total || 0;
  return (
    <>
      <Head title="משתמשות" text="חיפוש לפי שם, מייל או נייד. השעיה מחייבת סיבה ונרשמת ביומן.">
        <SearchBox value={q} onChange={(v) => { setQ(v); setPage(0); }} placeholder="חיפוש שם, מייל או נייד" />
        <Seg label="סינון" value={filter} onChange={(v) => { setFilter(v); setPage(0); setParams({}); }} options={[['all', 'הכל'], ['suspended', 'מושעות'], ['staff', 'צוות']]} />
        {role === 'manager' && <button type="button" className="btn btn-sm btn-ghost" onClick={exportMarketing}>רשימת דיוור (CSV)</button>}
      </Head>
      <ListState loading={!rows} error={err} empty={rows?.length === 0} onRetry={load} emptyText="לא נמצאו משתמשות" />
      {rows?.length > 0 && (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>שם</th><th>עיר</th><th>נייד</th><th>הצטרפה</th><th>שמלות</th><th>שכרה</th><th>השכירה</th><th>דיווחים</th><th>סטטוס</th></tr></thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id} {...rowProps(() => setOpen(u))}>
                  <td><strong>{u.first_name || '—'}</strong><span className="sub" dir="ltr" style={{ textAlign: 'right' }}>{u.email}</span></td>
                  <td>{u.city}</td>
                  <td className="num" dir="ltr" style={{ textAlign: 'right' }}>{u.phone || '—'}</td>
                  <td className="nowrap">{fmtDate(u.created_at)}</td>
                  <td className="num">{u.listings}</td>
                  <td className="num">{u.rentals_as_renter}</td>
                  <td className="num">{u.rentals_as_owner}</td>
                  <td className="num">{u.reports_against || ''}</td>
                  <td><UserStatus u={u} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={page} total={total} onPage={setPage} />
      {open && <UserDrawer u={open} onClose={() => setOpen(null)} onChanged={load} />}
    </>
  );
}
