import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Chip } from '../../components/ui.jsx';
import { supabase, errorText } from '../../lib/supabase.js';
import { coverOf, LISTING_STATUS, ils, imgUrl, sizeLabel } from '../../lib/format.js';
import { PAGE, REPORT_REASONS, REPORT_STATUS, fmtDate, fmtDateTime } from '../../lib/admin.js';
import { Head, SearchBox, Seg, Pager, ListState, Drawer, ReasonDialog, rowProps, useRole } from './kit.jsx';

const FIELDS = 'id, title, description, category, size, sizes, color, length, condition, status, hidden_at, hidden_reason, is_sample, price_event, price_extra_day, deposit, cleaning, city, area_note, late_fee, min_days, max_days, created_at, owner_id, listing_images(url, thumb_url, position), owner:profiles!listings_owner_id_fkey(first_name, city)';

function ListingStatus({ l }) {
  if (l.hidden_at) return <Chip tone="err">מוסתרת ע״י הצוות</Chip>;
  if (l.is_sample) return <Chip tone="warn">דוגמה</Chip>;
  return <Chip tone={LISTING_STATUS[l.status]?.tone}>{LISTING_STATUS[l.status]?.label}</Chip>;
}

export function ListingDrawer({ id, onClose, onChanged }) {
  const [l, setL] = useState(null);
  const [reports, setReports] = useState([]);
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const [deleted, setDeleted] = useState(null);
  const role = useRole();

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('listings').select(FIELDS).eq('id', id).maybeSingle();
    if (error || !data) return setErr(error ? errorText(error) : 'השמלה לא נמצאה');
    setL(data);
    const { data: r } = await supabase.from('reports').select('id, reason, details, status, created_at').eq('target_type', 'listing').eq('target_id', id).order('created_at', { ascending: false });
    setReports(r || []);
  }, [id]);
  useEffect(() => { load(); }, [load]);

  async function toggle(reason) {
    const { error } = await supabase.rpc('admin_set_listing_hidden', { p_listing: id, p_hide: !l.hidden_at, p_reason: reason });
    if (error) return errorText(error);
    await load(); onChanged?.();
    return '';
  }

  // Permanent: the dress and its photos are gone. Past rentals keep their own copy of the terms.
  async function remove(reason) {
    const { data, error } = await supabase.rpc('admin_delete_listing', { p_listing: id, p_reason: reason });
    if (error) return errorText(error);
    const photos = (data?.photos || []).filter((p) => p && !/^https?:/.test(p));
    if (photos.length) await supabase.storage.from('listing-images').remove(photos);
    setDeleted({ title: l.title, cancelled: data?.cancelled || 0 });
    onChanged?.();
    return '';
  }

  if (deleted) {
    return (
      <Drawer title="השמלה נמחקה" onClose={onClose}>
        <p className="okbox" role="status">״{deleted.title}״ נמחקה לצמיתות. בעלת השמלה קיבלה הודעה ומייל עם הסיבה.
          {deleted.cancelled > 0 && ` ${deleted.cancelled} בקשות פתוחות בוטלו, והשוכרות קיבלו הודעה.`}</p>
      </Drawer>
    );
  }

  const imgs = (l?.listing_images || []).slice().sort((a, b) => a.position - b.position);
  return (
    <Drawer title={l?.title || 'שמלה'} onClose={onClose}
      footer={l && (
        <>
          <button type="button" className={`btn btn-sm ${l.hidden_at ? 'btn-primary' : 'btn-danger'}`} onClick={() => setAsk(true)}>{l.hidden_at ? 'החזרה לקטלוג' : 'הסתרת השמלה'}</button>
          <Link to={`/d/${l.id}`} className="btn btn-sm btn-ghost" target="_blank" rel="noreferrer">לעמוד השמלה באתר</Link>
          {role === 'manager' && <button type="button" className="btn btn-sm btn-danger" onClick={() => setAskDelete(true)}>מחיקה לצמיתות</button>}
        </>
      )}>
      {err && <p className="errbox">{err}</p>}
      {l && (
        <>
          <ListingStatus l={l} />
          {l.hidden_at && <p className="errbox">הוסתרה ב-{fmtDateTime(l.hidden_at)}: {l.hidden_reason}</p>}
          {imgs.length > 0 && <div className="imgs">{imgs.map((im) => <img key={im.url} src={imgUrl(im.url)} alt="" />)}</div>}
          <dl className="dl">
            <dt>משכירה</dt><dd>{l.owner?.first_name} · {l.owner?.city}</dd>
            <dt>מחיר</dt><dd>{ils(l.price_event)} לאירוע · יום נוסף {ils(l.price_extra_day)} · פיקדון {ils(l.deposit)} · יום איחור {l.late_fee === null ? 'לא נקבע' : ils(l.late_fee)}</dd>
            <dt>פרטים</dt><dd>{[l.category, sizeLabel(l), l.color, l.length, l.condition].filter(Boolean).join(' · ')}</dd>
            <dt>איסוף</dt><dd>{l.city}{l.area_note ? ` (${l.area_note})` : ''} · {l.cleaning === 'included' ? 'ניקוי כלול' : 'השוכרת מנקה'}{l.min_days ? ` · לפחות ${l.min_days} ימי עסקים` : ''}{l.max_days ? ` · עד ${l.max_days} ימי עסקים` : ''}</dd>
            <dt>פורסמה</dt><dd>{fmtDateTime(l.created_at)}</dd>
          </dl>
          {l.description && <p className="body small">{l.description}</p>}
          <h3 className="sec-title">דיווחים ({reports.length})</h3>
          {reports.length === 0 && <p className="muted small">אין דיווחים.</p>}
          {reports.map((r) => (
            <div key={r.id} className="stack2 small">
              <div className="row gap8"><Chip tone={REPORT_STATUS[r.status].tone}>{REPORT_STATUS[r.status].label}</Chip><strong>{REPORT_REASONS[r.reason]}</strong><span className="muted">{fmtDate(r.created_at)}</span></div>
              {r.details && <span className="muted">{r.details}</span>}
              <Link to={`/admin/reports?id=${r.id}`}>לטיפול בדיווח</Link>
            </div>
          ))}
        </>
      )}
      <ReasonDialog open={ask} onClose={() => setAsk(false)} onSubmit={toggle} danger={!l?.hidden_at}
        title={l?.hidden_at ? 'להחזיר את השמלה לקטלוג?' : 'להסתיר את השמלה?'}
        text={l?.hidden_at ? 'השמלה תחזור להופיע בקטלוג אם היא פעילה.' : 'השמלה תיעלם מהקטלוג ולא ניתן יהיה להזמין אותה. הזמנות קיימות לא מתבטלות. המשכירה תראה את הסיבה בארון שלה.'}
        confirmLabel={l?.hidden_at ? 'החזרה' : 'הסתרה'} />
      <ReasonDialog open={askDelete} onClose={() => setAskDelete(false)} onSubmit={remove} danger
        title="למחוק את השמלה לצמיתות?"
        text="השמלה והתמונות שלה יימחקו ואי אפשר לשחזר אותן. אם יש לה הזמנה מאושרת או ששולמה, המחיקה לא תתבצע עד שההזמנה נסגרת. בקשות פתוחות יבוטלו. הסיבה תישלח לבעלת השמלה בהודעה ובמייל."
        label="סיבה (נשלחת לבעלת השמלה ונשמרת ביומן)" confirmLabel="מחיקה לצמיתות" />
    </Drawer>
  );
}

export default function Listings() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState(null);
  const [total, setTotal] = useState(0);
  const [err, setErr] = useState('');
  const openId = params.get('id');

  const load = useCallback(async () => {
    setErr('');
    let query = supabase.from('listings').select(FIELDS, { count: 'exact' }).order('created_at', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
    if (q) query = query.ilike('title', `%${q}%`);
    if (filter === 'active') query = query.eq('status', 'active').is('hidden_at', null).eq('is_sample', false);
    if (filter === 'hidden') query = query.not('hidden_at', 'is', null);
    if (['paused', 'draft', 'removed'].includes(filter)) query = query.eq('status', filter);
    if (filter === 'sample') query = query.eq('is_sample', true);
    const { data, error, count } = await query;
    if (error) { setErr(errorText(error)); setRows([]); return; }
    setRows(data); setTotal(count || 0);
  }, [q, filter, page]);
  useEffect(() => { load(); }, [load]);

  return (
    <>
      <Head title="שמלות" text="הסתרה מוציאה שמלה מהקטלוג בלי למחוק אותה. כל פעולה נרשמת ביומן.">
        <SearchBox value={q} onChange={(v) => { setQ(v); setPage(0); }} placeholder="חיפוש לפי שם השמלה" />
        <Seg label="סינון" value={filter} onChange={(v) => { setFilter(v); setPage(0); }}
          options={[['all', 'הכל'], ['active', 'פעילות'], ['hidden', 'מוסתרות'], ['paused', 'מושהות'], ['draft', 'טיוטות'], ['sample', 'דוגמה']]} />
      </Head>
      <ListState loading={!rows} error={err} empty={rows?.length === 0} onRetry={load} emptyText="לא נמצאו שמלות" />
      {rows?.length > 0 && (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th></th><th>שמלה</th><th>משכירה</th><th>מחיר</th><th>עיר</th><th>פורסמה</th><th>סטטוס</th></tr></thead>
            <tbody>
              {rows.map((l) => {
                const img = coverOf(l);
                return (
                  <tr key={l.id} {...rowProps(() => setParams({ id: l.id }))}>
                    <td>{img ? <img className="tthumb" src={imgUrl(img)} alt="" /> : <span className="tthumb" style={{ display: 'block' }} />}</td>
                    <td><strong>{l.title}</strong><span className="sub">{l.category} · {sizeLabel(l)}</span></td>
                    <td>{l.owner?.first_name}</td>
                    <td className="num">{ils(l.price_event)}</td>
                    <td>{l.city}</td>
                    <td className="nowrap">{fmtDate(l.created_at)}</td>
                    <td><ListingStatus l={l} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={page} total={total} onPage={setPage} />
      {openId && <ListingDrawer id={openId} onClose={() => setParams({})} onChanged={load} />}
    </>
  );
}
