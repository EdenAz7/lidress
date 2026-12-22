import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Chip } from '../../components/ui.jsx';
import { supabase, errorText } from '../../lib/supabase.js';
import { PAGE, REPORT_REASONS, REPORT_STATUS, TARGET_LABEL, fmtDate, fmtDateTime } from '../../lib/admin.js';
import { Head, Seg, Pager, ListState, Drawer, ReasonDialog, rowProps } from './kit.jsx';

const FIELDS = 'id, target_type, target_id, reason, details, status, resolution, created_at, updated_at, reporter_id, assigned_to, reporter:profiles!reports_reporter_id_fkey(first_name), assignee:profiles!reports_assigned_to_fkey(first_name)';

// Names of what was reported (dress title, user name, rental code).
async function targetNames(rows) {
  const ids = (t) => [...new Set(rows.filter((r) => r.target_type === t).map((r) => r.target_id))];
  const out = {};
  const [l, u, r, v] = await Promise.all([
    ids('listing').length ? supabase.from('listings').select('id, title').in('id', ids('listing')) : { data: [] },
    ids('user').length ? supabase.from('profiles').select('id, first_name').in('id', ids('user')) : { data: [] },
    ids('rental').length ? supabase.from('rentals').select('id, code').in('id', ids('rental')) : { data: [] },
    ids('review').length ? supabase.from('reviews').select('id, stars, body').in('id', ids('review')) : { data: [] },
  ]);
  (l.data || []).forEach((x) => { out[x.id] = x.title; });
  (u.data || []).forEach((x) => { out[x.id] = x.first_name; });
  (r.data || []).forEach((x) => { out[x.id] = x.code; });
  (v.data || []).forEach((x) => { out[x.id] = `${'★'.repeat(x.stars)} ${(x.body || 'בלי טקסט').slice(0, 40)}`; });
  return out;
}

function targetLink(r) {
  if (r.target_type === 'listing') return `/admin/listings?id=${r.target_id}`;
  if (r.target_type === 'rental') return `/admin/rentals?id=${r.target_id}`;
  return null;
}

function ReportDrawer({ id, names, onClose, onChanged }) {
  const [r, setR] = useState(null);
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState(null);
  const [review, setReview] = useState(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('reports').select(FIELDS).eq('id', id).maybeSingle();
    if (error || !data) return setErr(error ? errorText(error) : 'הדיווח לא נמצא');
    setR(data);
    if (data.target_type === 'review') {
      const { data: v } = await supabase.from('reviews').select('id, rental_id, stars, body, hidden_at, created_at, author:profiles!reviews_author_id_fkey(first_name), target:profiles!reviews_target_id_fkey(first_name)').eq('id', data.target_id).maybeSingle();
      setReview(v);
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  async function setStatus(status, resolution) {
    const { error } = await supabase.rpc('admin_update_report', { p_id: id, p_status: status, p_resolution: resolution || null });
    if (error) return errorText(error);
    await load(); onChanged?.();
    return '';
  }
  async function hideListing(reason) {
    const { error } = await supabase.rpc('admin_set_listing_hidden', { p_listing: r.target_id, p_hide: true, p_reason: reason });
    return error ? errorText(error) : '';
  }
  async function hideReview(reason) {
    const { error } = await supabase.rpc('admin_set_review_hidden', { p_review: r.target_id, p_hide: !review.hidden_at, p_reason: reason });
    if (error) return errorText(error);
    await load();
    return '';
  }
  async function suspendUser(reason) {
    const { error } = await supabase.rpc('admin_set_suspension', { p_user: r.target_id, p_suspend: true, p_reason: reason });
    return error ? errorText(error) : '';
  }

  const link = r && targetLink(r);
  return (
    <Drawer title="דיווח" onClose={onClose}
      footer={r && (
        <>
          {r.status === 'open' && <button type="button" className="btn btn-sm btn-primary" onClick={() => setStatus('in_progress')}>לקיחה לטיפול</button>}
          {r.status !== 'closed' && <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAsk('close')}>סגירת הדיווח</button>}
          {r.status === 'closed' && <button type="button" className="btn btn-sm btn-ghost" onClick={() => setStatus('open')}>פתיחה מחדש</button>}
          {r.target_type === 'listing' && <button type="button" className="btn btn-sm btn-danger" onClick={() => setAsk('hide')}>הסתרת השמלה</button>}
          {review && <button type="button" className={`btn btn-sm ${review.hidden_at ? 'btn-ghost' : 'btn-danger'}`} onClick={() => setAsk('review')}>{review.hidden_at ? 'החזרת הדירוג לאתר' : 'הסתרת הדירוג'}</button>}
          {r.target_type === 'user' && <button type="button" className="btn btn-sm btn-danger" onClick={() => setAsk('suspend')}>השעיית המשתמשת</button>}
        </>
      )}>
      {err && <p className="errbox">{err}</p>}
      {r && (
        <>
          <Chip tone={REPORT_STATUS[r.status].tone}>{REPORT_STATUS[r.status].label}</Chip>
          <dl className="dl">
            <dt>סיבה</dt><dd><strong>{REPORT_REASONS[r.reason]}</strong></dd>
            <dt>על</dt><dd>{TARGET_LABEL[r.target_type]}: {link ? <Link to={link}>{names[r.target_id] || 'פתיחה'}</Link> : names[r.target_id] || r.target_id}</dd>
            <dt>דיווחה</dt><dd>{r.reporter?.first_name}</dd>
            <dt>התקבל</dt><dd>{fmtDateTime(r.created_at)}</dd>
            {r.assignee && <><dt>מטפלת</dt><dd>{r.assignee.first_name}</dd></>}
            {r.resolution && <><dt>סיכום טיפול</dt><dd>{r.resolution}</dd></>}
          </dl>
          {review && (
            <section className="adm-card stack4">
              <strong>{'★'.repeat(review.stars)} {review.hidden_at && <Chip tone="err">מוסתר</Chip>}</strong>
              <p className="pre">{review.body || 'בלי טקסט'}</p>
              <span className="muted small">{review.author?.first_name} על {review.target?.first_name} · {fmtDate(review.created_at)} · <Link to={`/admin/rentals?id=${review.rental_id}`}>להזמנה</Link></span>
            </section>
          )}
          {r.details && <blockquote className="quote small">״{r.details}״</blockquote>}
        </>
      )}
      <ReasonDialog open={ask === 'close'} onClose={() => setAsk(null)} onSubmit={(t) => setStatus('closed', t)}
        title="לסגור את הדיווח?" label="איך הטיפול הסתיים" confirmLabel="סגירה" />
      <ReasonDialog open={ask === 'hide'} onClose={() => setAsk(null)} onSubmit={hideListing} danger
        title="להסתיר את השמלה?" text="השמלה תיעלם מהקטלוג. המשכירה תראה את הסיבה." confirmLabel="הסתרה" />
      <ReasonDialog open={ask === 'review'} onClose={() => setAsk(null)} onSubmit={hideReview} danger={!review?.hidden_at}
        title={review?.hidden_at ? 'להחזיר את הדירוג לאתר?' : 'להסתיר את הדירוג?'} text={review?.hidden_at ? 'הדירוג יופיע שוב וייספר בממוצע.' : 'הדירוג לא יופיע באתר ולא ייספר בממוצע.'} confirmLabel="אישור" />
      <ReasonDialog open={ask === 'suspend'} onClose={() => setAsk(null)} onSubmit={suspendUser} danger
        title="להשעות את המשתמשת?" text="היא לא תוכל לפרסם, להזמין או לכתוב בצ׳אט. היא תראה את הסיבה בפרופיל." confirmLabel="השעיה" />
    </Drawer>
  );
}

export default function Reports() {
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState('active');
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState(null);
  const [names, setNames] = useState({});
  const [total, setTotal] = useState(0);
  const [err, setErr] = useState('');
  const openId = params.get('id');

  const load = useCallback(async () => {
    setErr('');
    let query = supabase.from('reports').select(FIELDS, { count: 'exact' }).order('created_at', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
    if (filter === 'active') query = query.neq('status', 'closed');
    if (filter === 'closed') query = query.eq('status', 'closed');
    const { data, error, count } = await query;
    if (error) { setErr(errorText(error)); setRows([]); return; }
    setRows(data); setTotal(count || 0);
    setNames(await targetNames(data));
  }, [filter, page]);
  useEffect(() => { load(); }, [load]);

  return (
    <>
      <Head title="דיווחים" text="דיווחים של משתמשות על שמלות, משתמשות והזמנות.">
        <Seg label="סינון" value={filter} onChange={(v) => { setFilter(v); setPage(0); }} options={[['active', 'פתוחים ובטיפול'], ['closed', 'סגורים'], ['all', 'הכל']]} />
      </Head>
      <ListState loading={!rows} error={err} empty={rows?.length === 0} onRetry={load} emptyText="אין דיווחים" />
      {rows?.length > 0 && (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>התקבל</th><th>על</th><th>סיבה</th><th>פירוט</th><th>דיווחה</th><th>סטטוס</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} {...rowProps(() => setParams({ id: r.id }))}>
                  <td className="nowrap">{fmtDate(r.created_at)}</td>
                  <td><span className="sub">{TARGET_LABEL[r.target_type]}</span>{names[r.target_id] || '—'}</td>
                  <td>{REPORT_REASONS[r.reason]}</td>
                  <td className="muted">{(r.details || '').slice(0, 80)}</td>
                  <td>{r.reporter?.first_name}</td>
                  <td><Chip tone={REPORT_STATUS[r.status].tone}>{REPORT_STATUS[r.status].label}</Chip></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={page} total={total} onPage={setPage} />
      {openId && <ReportDrawer id={openId} names={names} onClose={() => setParams({})} onChanged={load} />}
    </>
  );
}
