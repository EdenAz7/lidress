import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Chip, PhotoView } from '../../components/ui.jsx';
import { supabase, errorText } from '../../lib/supabase.js';
import { REPORT_STATUS, TICKET_CATEGORY, CONTACT_KINDS, fmtDate, fmtDateTime } from '../../lib/admin.js';
import { SUPPORT_EMAIL, CONTACT_EMAIL } from '../../config.js';
import { Head, SearchBox, Seg, ListState, Drawer, ReasonDialog, rowProps } from './kit.jsx';

const LANG = { he: 'עברית', en: 'אנגלית', fr: 'צרפתית' };

// Requests sent from the support form and the contact form. Each one also arrived by email, to support@ or to
// contact@ by its kind, and an answer to that email goes straight to the sender.
function TicketDrawer({ t, staff, onClose, onChanged }) {
  const [ask, setAsk] = useState(false);
  const [err, setErr] = useState('');
  const [img, setImg] = useState('');
  const [big, setBig] = useState(false);
  useEffect(() => {
    setImg('');
    if (t.image_path) supabase.storage.from('support-images').createSignedUrl(t.image_path, 3600).then(({ data }) => setImg(data?.signedUrl || ''));
  }, [t.image_path]);

  async function setStatus(status, resolution) {
    setErr('');
    const { error } = await supabase.rpc('admin_update_ticket', { p_id: t.id, p_status: status, p_resolution: resolution || null });
    if (error) { const m = errorText(error); setErr(m); return m; }
    onChanged?.();
    return '';
  }

  async function assign(patch) {
    setErr('');
    const { error } = await supabase.rpc('admin_assign_ticket', { p_id: t.id, p_priority: t.priority || 'normal', p_assigned_to: t.assigned_to, ...patch });
    if (error) return setErr(errorText(error));
    onChanged?.();
  }

  const mailto = `mailto:${t.email}?subject=${encodeURIComponent(`[${t.code}] ${t.subject}`)}`;
  return (
    <Drawer title={`פנייה ${t.code}`} onClose={onClose}
      footer={(
        <>
          {t.status === 'open' && <button type="button" className="btn btn-sm btn-primary" onClick={() => setStatus('in_progress')}>לקיחה לטיפול</button>}
          {t.status !== 'closed' && <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAsk(true)}>סגירת הפנייה</button>}
          {t.status === 'closed' && <button type="button" className="btn btn-sm btn-ghost" onClick={() => setStatus('open')}>פתיחה מחדש</button>}
          <a className="btn btn-sm btn-ghost" href={mailto}>תשובה במייל</a>
        </>
      )}>
      {err && <p className="errbox">{err}</p>}
      <Chip tone={REPORT_STATUS[t.status].tone}>{REPORT_STATUS[t.status].label}</Chip>
      <div className="row gap12 wrap">
        <label className="adm-label">עדיפות
          <select className="adm-select" value={t.priority || 'normal'} onChange={(e) => assign({ p_priority: e.target.value })}><option value="normal">רגילה</option><option value="high">דחופה</option></select>
        </label>
        <label className="adm-label">מטפלת
          <select className="adm-select" value={t.assigned_to || ''} onChange={(e) => assign({ p_assigned_to: e.target.value || null })}>
            <option value="">לא שויכה</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.first_name}</option>)}
          </select>
        </label>
      </div>
      <dl className="dl">
        <dt>נושא</dt><dd><strong>{t.subject}</strong></dd>
        <dt>סוג</dt><dd>{TICKET_CATEGORY[t.category] || t.category}</dd>
        <dt>הגיעה לתיבה</dt><dd dir="ltr" style={{ textAlign: 'right' }}>{CONTACT_KINDS.includes(t.category) ? CONTACT_EMAIL : SUPPORT_EMAIL}</dd>
        <dt>שם</dt><dd>{t.name}{t.user_id ? ' (משתמשת רשומה)' : ' (לא מחוברת)'}</dd>
        <dt>מייל</dt><dd dir="ltr" style={{ textAlign: 'right' }}>{t.email}</dd>
        <dt>התקבלה</dt><dd>{fmtDateTime(t.created_at)}</dd>
        <dt>שפה</dt><dd>{LANG[t.lang] || t.lang}</dd>
        {t.rental_id && <><dt>הזמנה</dt><dd><Link to={`/admin/rentals?id=${t.rental_id}`}>לפרטי ההזמנה</Link></dd></>}
        {t.page && <><dt>עמוד</dt><dd dir="ltr" style={{ textAlign: 'right' }}>{t.page}</dd></>}
        {t.user_agent && <><dt>מכשיר</dt><dd className="muted small" dir="ltr" style={{ textAlign: 'right' }}>{t.user_agent}</dd></>}
        <dt>מייל לצוות</dt><dd>{t.emailed_at ? `נשלח ${fmtDateTime(t.emailed_at)}` : t.email_error ? <span className="err">לא נשלח: {t.email_error}</span> : 'ממתין'}</dd>
        {t.resolution && <><dt>סיכום טיפול</dt><dd>{t.resolution}</dd></>}
        {t.closed_at && <><dt>נסגרה</dt><dd>{fmtDateTime(t.closed_at)}</dd></>}
      </dl>
      <blockquote className="quote small" style={{ whiteSpace: 'pre-wrap' }}>{t.body}</blockquote>
      {img && <button type="button" className="bubble-photo" onClick={() => setBig(true)} aria-label="הגדלת התמונה"><img src={img} alt="התמונה שצורפה לפנייה" /></button>}
      {big && <PhotoView src={img} alt="התמונה שצורפה לפנייה" onClose={() => setBig(false)} />}
      <ReasonDialog open={ask} onClose={() => setAsk(false)} onSubmit={(r) => setStatus('closed', r)}
        title="לסגור את הפנייה?" text="הסיכום נשמר אצלנו בלבד. את התשובה לפונה שולחים במייל." label="איך הטיפול הסתיים" confirmLabel="סגירה" />
    </Drawer>
  );
}

export default function Tickets() {
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState('active');
  const [q, setQ] = useState('');
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [staff, setStaff] = useState([]);
  const openId = params.get('id');
  useEffect(() => { supabase.rpc('admin_service_staff').then(({ data }) => setStaff(data || [])); }, []);

  const load = useCallback(async () => {
    setErr('');
    const { data, error } = await supabase.rpc('admin_tickets', { p_status: filter === 'closed' ? 'closed' : null, p_q: q || null });
    if (error) { setErr(errorText(error)); setRows([]); return; }
    setRows(filter === 'active' ? data.filter((t) => t.status !== 'closed') : data);
  }, [filter, q]);
  useEffect(() => { const h = setTimeout(load, 250); return () => clearTimeout(h); }, [load]);

  const open = rows?.find((t) => String(t.id) === openId);
  return (
    <>
      <Head title="פניות שירות" text="פניות מהטפסים ״פנייה לתמיכה״ ו״יצירת קשר״. פנייה לתמיכה מגיעה גם במייל ל-support@li-dress.com, ויצירת קשר ל-contact@li-dress.com. תשובה למייל מגיעה ישר לפונה.">
        <SearchBox value={q} onChange={setQ} placeholder="מספר פנייה, מייל, שם או נושא" />
        <Seg label="סינון" value={filter} onChange={setFilter} options={[['active', 'פתוחות ובטיפול'], ['closed', 'סגורות'], ['all', 'הכל']]} />
      </Head>
      <ListState loading={!rows} error={err} empty={rows?.length === 0} onRetry={load} emptyText="אין פניות" />
      {rows?.length > 0 && (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>מספר</th><th>התקבלה</th><th>נושא</th><th>סוג</th><th>שם</th><th>מטפלת</th><th>סטטוס</th></tr></thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id} {...rowProps(() => setParams({ id: t.id }))}>
                  <td className="nowrap">{t.code}{t.priority === 'high' && t.status !== 'closed' && <> <Chip tone="err">דחופה</Chip></>}</td>
                  <td className="nowrap">{fmtDate(t.created_at)}</td>
                  <td>{t.subject}<span className="sub">{t.body.slice(0, 70)}</span></td>
                  <td>{TICKET_CATEGORY[t.category] || t.category}</td>
                  <td>{t.name}</td>
                  <td>{staff.find((s) => s.id === t.assigned_to)?.first_name || '—'}</td>
                  <td><Chip tone={REPORT_STATUS[t.status].tone}>{REPORT_STATUS[t.status].label}</Chip></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {open && <TicketDrawer t={open} staff={staff} onClose={() => setParams({})} onChanged={load} />}
    </>
  );
}
