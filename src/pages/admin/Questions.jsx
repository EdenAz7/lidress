import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { supabase, errorText } from '../../lib/supabase.js';
import { PAGE, fmtDateTime } from '../../lib/admin.js';
import { imgUrl } from '../../lib/format.js';
import { Head, SearchBox, Pager, ListState, Drawer, rowProps } from './kit.jsx';

const FIELDS = 'id, title, image, created_at, owner_id, asker_id, listing:listings(id), owner:profiles!questions_owner_id_fkey(first_name), asker:profiles!questions_asker_id_fkey(first_name)';

function QuestionDrawer({ id, onClose }) {
  const [q, setQ] = useState(null);
  const [msgs, setMsgs] = useState([]);
  const [err, setErr] = useState('');

  useEffect(() => {
    let live = true;
    Promise.all([
      supabase.from('questions').select(FIELDS).eq('id', id).maybeSingle(),
      supabase.from('question_messages').select('id, sender_id, body, created_at').eq('question_id', id).order('created_at'),
    ]).then(([a, b]) => {
      if (!live) return;
      if (a.error || b.error || !a.data) return setErr(a.error || b.error ? errorText(a.error || b.error) : 'השיחה לא נמצאה');
      setQ(a.data); setMsgs(b.data);
    });
    return () => { live = false; };
  }, [id]);

  return (
    <Drawer title={q ? `שאלה על ${q.title}` : 'שאלה'} onClose={onClose}>
      {err && <p className="errbox">{err}</p>}
      {q && (
        <>
          <div className="row gap12">
            {q.image && <img src={imgUrl(q.image)} alt="" className="thumb" />}
            <div className="stack4">
              <strong>{q.title}</strong>
              <span className="muted small">שואלת: {q.asker?.first_name} · משכירה: {q.owner?.first_name}</span>
              {q.listing ? <Link to={`/admin/listings?id=${q.listing.id}`} className="small">לשמלה בניהול</Link> : <span className="muted small">השמלה נמחקה</span>}
            </div>
          </div>
          <h3 className="sec-title">השיחה ({msgs.length})</h3>
          <div className="transcript" aria-label="השיחה על השמלה">
            {msgs.map((m) => (
              <div key={m.id} className="m">
                <b>{m.sender_id === q.owner_id ? `${q.owner?.first_name} (משכירה)` : `${q.asker?.first_name} (שואלת)`} · {fmtDateTime(m.created_at)}</b>{m.body}
              </div>
            ))}
          </div>
        </>
      )}
    </Drawer>
  );
}

// Conversations about a dress before any booking. Read only: nothing here is sent to the two sides.
export default function Questions() {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState(null);
  const [total, setTotal] = useState(0);
  const [err, setErr] = useState('');
  const openId = params.get('id');

  const load = useCallback(async () => {
    setErr('');
    let query = supabase.from('questions').select(FIELDS, { count: 'exact' }).order('created_at', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
    if (search.trim()) query = query.ilike('title', `%${search.trim()}%`);
    const { data, error, count } = await query;
    if (error) { setErr(errorText(error)); setRows([]); return; }
    setRows(data); setTotal(count || 0);
  }, [search, page]);
  useEffect(() => { load(); }, [load]);

  return (
    <>
      <Head title="שאלות על שמלות" text="שיחות שנפתחו מעמוד השמלה, לפני הזמנה. הצ׳אט של הזמנה נמצא במסך ההזמנות. כאן רק קוראים.">
        <SearchBox value={search} onChange={(v) => { setSearch(v); setPage(0); }} placeholder="שם השמלה" />
      </Head>
      <ListState loading={!rows} error={err} empty={rows?.length === 0} onRetry={load} emptyText="לא נמצאו שאלות" />
      {rows?.length > 0 && (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>שמלה</th><th>שואלת</th><th>משכירה</th><th>נפתחה</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} {...rowProps(() => setParams({ id: r.id }))}>
                  <td><strong>{r.title}</strong></td>
                  <td>{r.asker?.first_name}</td>
                  <td>{r.owner?.first_name}</td>
                  <td className="nowrap">{fmtDateTime(r.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={page} total={total} onPage={setPage} />
      {openId && <QuestionDrawer id={openId} onClose={() => setParams({})} />}
    </>
  );
}
