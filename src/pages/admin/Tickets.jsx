import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Chip } from '../../components/ui.jsx';
import { supabase, errorText } from '../../lib/supabase.js';
import { REPORT_STATUS, TICKET_CATEGORY, fmtDate, fmtDateTime } from '../../lib/admin.js';
import { Head, SearchBox, Seg, ListState, Drawer, ReasonDialog, rowProps } from './kit.jsx';

const LANG = { he: 'עברית', en: 'אנגלית', fr: 'צרפתית' };

// Support requests sent from the site's form. Each one also arrived by email to support@li-dress.com,
// and an answer to that email goes straight to the sender.
function TicketDrawer({ t, onClose, onChanged }) {
  const [ask, setAsk] = useState(false);
  const [err, setErr] = useState('');

  async function setStatus(status, resolution) {
    setErr('');
    const { error } = await supabase.rpc('admin_update_ticket', { p_id: t.id, p_status: status, p_resolution: resolution || null });
    if (error) { const m = errorText(error); setErr(m); return m; }
    onChanged?.();
    return '';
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
      <dl className="dl">
        <dt>נושא</dt><dd><strong>{t.subject}</strong></dd>
        <dt>סוג</dt><dd>{TICKET_CATEGORY[t.category] || t.category}</dd>
        <dt>שם</dt><dd>{t.name}{t.user_id ? ' (משתמשת רשומה)' : ' (לא מחוברת)'}</dd>
        <dt>מייל</dt><dd dir="ltr" style={{ textAlign: 'right' }}>{t.email}</dd>
        <dt>התקבלה</dt><dd>{fmtDateTime(t.created_at)}</dd>
        <dt>שפה</dt><dd>{LANG[t.lang] || t.lang}</dd>
        {t.page && <><dt>עמוד</dt><dd dir="ltr" style={{ textAlign: 'right' }}>{t.page}</dd></>}
        {t.user_agent && <><dt>מכשיר</dt><dd className="muted small" dir="ltr" style={{ textAlign: 'right' }}>{t.user_agent}</dd></>}
        <dt>מייל לצוות</dt><dd>{t.emailed_at ? `נשלח ${fmtDateTime(t.emailed_at)}` : t.email_error ? <span className="err">לא נשלח: {t.email_error}</span> : 'ממתין'}</dd>
        {t.resolution && <><dt>סיכום טיפול</dt><dd>{t.resolution}</dd></>}
        {t.closed_at && <><dt>נסגרה</dt><dd>{fmtDateTime(t.closed_at)}</dd></>}
      </dl>
      <blockquote className="quote small" style={{ whiteSpace: 'pre-wrap' }}>{t.body}</blockquote>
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
  const openId = params.get('id');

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
      <Head title="פניות שירות" text="פניות מטופס ״פנייה לתמיכה״ באתר. כל פנייה מגיעה גם במייל ל-support@li-dress.com, ותשובה למייל מגיעה ישר לפונה.">
        <SearchBox value={q} onChange={setQ} placeholder="מספר פנייה, מייל, שם או נושא" />
        <Seg label="סינון" value={filter} onChange={setFilter} options={[['active', 'פתוחות ובטיפול'], ['closed', 'סגורות'], ['all', 'הכל']]} />
      </Head>
      <ListState loading={!rows} error={err} empty={rows?.length === 0} onRetry={load} emptyText="אין פניות" />
      {rows?.length > 0 && (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>מספר</th><th>התקבלה</th><th>נושא</th><th>סוג</th><th>שם</th><th>סטטוס</th></tr></thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id} {...rowProps(() => setParams({ id: t.id }))}>
                  <td className="nowrap">{t.code}</td>
                  <td className="nowrap">{fmtDate(t.created_at)}</td>
                  <td>{t.subject}<span className="sub">{t.body.slice(0, 70)}</span></td>
                  <td>{TICKET_CATEGORY[t.category] || t.category}</td>
                  <td>{t.name}</td>
                  <td><Chip tone={REPORT_STATUS[t.status].tone}>{REPORT_STATUS[t.status].label}</Chip></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {open && <TicketDrawer t={open} onClose={() => setParams({})} onChanged={load} />}
    </>
  );
}
