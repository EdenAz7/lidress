import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Chip, Confirm, ErrorBox } from '../../components/ui.jsx';
import { supabase, errorText } from '../../lib/supabase.js';
import { useAuth } from '../../lib/auth.jsx';
import { ROLES, ACTION_LABEL, PAGE, TARGET_LABEL, REPORT_STATUS, fmtDateTime } from '../../lib/admin.js';
import { STATUS, LISTING_STATUS } from '../../lib/format.js';
import { Head, Pager, ListState, ReasonDialog } from './kit.jsx';
import { useGate } from './TwoStep.jsx';

const ROLE_TEXT = {
  manager: 'הכל, כולל צוות ויומן פעולות',
  service: 'משתמשות, שמלות, הזמנות, בירורים ודיווחים',
  finance: 'לוח בקרה, הזמנות (צפייה) וכספים',
  content: 'שמלות, באנר, סוגי אירוע ומיילים',
};

const KEY = { maintenance: 'שיפוצים', code_changed: 'קוד הוחלף', status: 'סטטוס', hidden: 'מוסתרת', hidden_at: 'הוסתרה', suspended: 'מושעית', suspended_at: 'הושעתה', reason: 'סיבה', role: 'תפקיד', title: 'שם', from: 'מ', to: 'עד',
  description: 'תיאור', category: 'סוג אירוע', sizes: 'מידות', color: 'צבע', length: 'אורך', sleeve: 'שרוול', modest: 'צנועה', brand: 'מותג', condition: 'מצב',
  model_height: 'גובה', bust: 'חזה', waist: 'מותן', hips: 'ירכיים', city: 'עיר', area_note: 'אזור', name: 'שם', en: 'אנגלית', fr: 'צרפתית', active: 'מוצג',
  order: 'סדר', required: 'חובה', fails: 'קודים שגויים', locked_until: 'נעולה עד', left: 'קודי גיבוי שנשארו' };
function val(k, x) {
  if (x === true) return 'כן';
  if (x === false) return 'לא';
  if (x == null) return '—';
  if (k === 'role') return ROLES[x] || x;
  if (k === 'status') return STATUS[x]?.label || LISTING_STATUS[x]?.label || REPORT_STATUS[x]?.label || x;
  if (/_(at|until)$/.test(k)) return fmtDateTime(x);
  const s = Array.isArray(x) ? x.join(', ') : typeof x === 'object' ? JSON.stringify(x) : String(x);
  return s.length > 80 ? `${s.slice(0, 80)}…` : s || '—';
}
// The name of the dress already stands in "על", so it is repeated only when it is what changed.
function showVal(v, a) {
  if (!v) return '';
  return Object.entries(v).filter(([k]) => k !== 'title' || (a.after && 'title' in a.after)).map(([k, x]) => `${KEY[k] || k}: ${val(k, x)}`).join(', ');
}
function target(a) {
  const label = TARGET_LABEL[a.target_type] || ({ report: 'דיווח', site: 'האתר' })[a.target_type] || a.target_type || '';
  const name = a.before?.title || (a.target_type === 'category' ? a.before?.name || a.target_id : a.target_type === 'rental' ? a.target_id : '');
  return `${label}${name ? ` ${name}` : ''}`;
}

function SiteSettings({ onSaved }) {
  const [s, setS] = useState(null);
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_site_settings');
    if (error) return setErr(errorText(error));
    setS(data); setCode(data.code);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function save(maintenance) {
    setBusy(true); setErr(''); setOk('');
    const { error } = await supabase.rpc('admin_set_site_settings', { p_maintenance: maintenance, p_code: code.trim() });
    setBusy(false); setAsk(null);
    if (error) return setErr(errorText(error));
    setOk(maintenance ? 'נשמר. האתר בשיפוצים ונפתח רק עם הקוד.' : 'האתר פתוח עכשיו לכולם.');
    load(); onSaved?.();
  }

  if (!s) return <section className="adm-card"><h2>מצב האתר</h2>{err ? <ErrorBox>{err}</ErrorBox> : <p className="muted">טוען…</p>}</section>;
  return (
    <section className="adm-card stack12">
      <h2>מצב האתר</h2>
      <p className="small">{s.maintenance
        ? <><strong style={{ color: 'var(--red)' }}>האתר בשיפוצים.</strong> מבקרים רואים דף "האתר בשיפוצים", ונכנסים רק עם קוד הגישה.</>
        : <><strong style={{ color: 'var(--green, #2E7D4F)' }}>האתר פתוח לכולם.</strong></>}</p>
      <div className="adm-toolbar">
        <label className="adm-label">קוד גישה<input className="adm-input" dir="ltr" value={code} maxLength={12} onChange={(e) => setCode(e.target.value.replace(/\s/g, ''))} style={{ width: 140 }} /></label>
        <button type="button" className="btn btn-sm btn-ghost" disabled={busy || code === s.code} onClick={() => save(s.maintenance)}>שמירת הקוד</button>
        {s.maintenance
          ? <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => setAsk('open')}>פתיחת האתר לכולם</button>
          : <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={() => setAsk('close')}>החזרה למצב שיפוצים</button>}
      </div>
      <p className="muted small">שינוי הקוד מוציא את מי שנכנס עם הקוד הקודם. הקוד נשמר בשרת ולא מופיע בקוד האתר.</p>
      <ErrorBox>{err}</ErrorBox>
      {ok && <p className="okbox" role="status">{ok}</p>}
      <Confirm open={!!ask} busy={busy}
        title={ask === 'open' ? 'לפתוח את האתר לכולם?' : 'להחזיר את האתר למצב שיפוצים?'}
        text={ask === 'open' ? 'כל מי שייכנס לכתובת יראה את האתר ויוכל להירשם.' : 'מבקרים יראו את דף השיפוצים, ורק מי שיש לו את הקוד ייכנס.'}
        confirmLabel={ask === 'open' ? 'פתיחה' : 'החזרה לשיפוצים'}
        onCancel={() => setAsk(null)} onConfirm={() => save(ask !== 'open')} />
    </section>
  );
}

// Two-step sign-in for the whole team. A manager can require it only after she uses it herself.
function TwoStepRule({ staff, on, onSaved }) {
  const { gate, reload } = useGate();
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const missing = (staff || []).filter((s) => !on[s.id]).map((s) => s.first_name);
  async function save() {
    setBusy(true); setErr('');
    const { error } = await supabase.rpc('admin_set_two_step_required', { p_on: !gate.required });
    setBusy(false); setAsk(false);
    if (error) return setErr(errorText(error));
    await reload(); onSaved();
  }
  return (
    <section className="adm-card stack12">
      <h2>כניסה בשני שלבים</h2>
      <p className="small">{gate.required ? <><strong style={{ color: 'var(--green)' }}>חובה לכל הצוות.</strong> מי שעוד לא הפעילה תתבקש להפעיל בכניסה הבאה לממשק הניהול.</>
        : <><strong>כל אחת מחליטה לעצמה.</strong> אפשר לקבוע שזו חובה לכל הצוות.</>}</p>
      {!gate.enabled && !gate.required ? <p className="muted small">קודם מפעילים אותה <Link to="/admin/security">בחשבון שלך</Link>, ורק אז אפשר לקבוע אותה כחובה.</p>
        : <div><button type="button" className={`btn btn-sm ${gate.required ? 'btn-ghost' : 'btn-primary'}`} disabled={busy} onClick={() => setAsk(true)}>{gate.required ? 'ביטול החובה' : 'חובה לכל הצוות'}</button></div>}
      <ErrorBox>{err}</ErrorBox>
      <Confirm open={ask} busy={busy} title={gate.required ? 'לבטל את החובה?' : 'לקבוע חובה לכל הצוות?'}
        text={gate.required ? 'כל אחת בצוות תוכל לכבות את הכניסה בשני שלבים בחשבון שלה.' : missing.length ? `${missing.join(', ')} עוד לא הפעילו, ולא יוכלו להשתמש בממשק הניהול עד שיפעילו. ההפעלה לוקחת כ-3 דקות.` : 'כל הצוות כבר הפעיל אותה.'}
        confirmLabel={gate.required ? 'ביטול החובה' : 'חובה לכולן'} onCancel={() => setAsk(false)} onConfirm={save} />
    </section>
  );
}

export default function Staff() {
  const { user, reloadProfile } = useAuth();
  const [staff, setStaff] = useState(null);
  const [err, setErr] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('service');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  const [remove, setRemove] = useState(null);
  const [two, setTwo] = useState({});   // two-step sign-in, by team member
  const [reset, setReset] = useState(null);
  const [log, setLog] = useState(null);
  const [logErr, setLogErr] = useState('');
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);

  const loadStaff = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_users', { p_search: null, p_filter: 'staff', p_limit: 100, p_offset: 0 });
    if (error) { setErr(errorText(error)); setStaff([]); return; }
    setStaff(data);
    const { data: t } = await supabase.rpc('admin_two_step_list');
    setTwo(Object.fromEntries((t || []).map((x) => [x.user_id, x])));
  }, []);
  const loadLog = useCallback(async () => {
    setLogErr('');
    const { data, error, count } = await supabase.from('admin_audit')
      .select('id, at, actor_role, action, target_type, target_id, reason, before, after, actor:profiles!admin_audit_actor_id_fkey(first_name)', { count: 'exact' })
      .order('at', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) { setLogErr(errorText(error)); setLog([]); return; }
    setLog(data); setTotal(count || 0);
  }, [page]);
  useEffect(() => { loadStaff(); }, [loadStaff]);
  useEffect(() => { loadLog(); }, [loadLog]);

  async function setStaffRole(mail, r) {
    setBusy(true); setErr(''); setOk('');
    const { error } = await supabase.rpc('admin_set_staff_role', { p_email: mail, p_role: r });
    setBusy(false);
    if (error) { setErr(errorText(error)); return false; }
    setOk(r ? `${mail} קיבלה תפקיד ${ROLES[r]}.` : `התפקיד של ${mail} הוסר.`);
    loadStaff(); loadLog(); reloadProfile();
    return true;
  }
  async function add(e) {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setErr('צריך מייל תקין.');
    if (await setStaffRole(email.trim(), role)) setEmail('');
  }

  async function resetTwoStep(reason) {
    const { error } = await supabase.rpc('admin_two_step_reset', { p_user: reset.id, p_reason: reason });
    if (error) return errorText(error);
    setErr(''); setOk(`הכניסה בשני שלבים של ${reset.first_name} אופסה.`);
    loadStaff(); loadLog();
    return '';
  }

  return (
    <>
      <Head title="צוות, מצב האתר ויומן פעולות" text="רק מנהלת יכולה לתת תפקידים ולפתוח את האתר. כל פעולה רגישה נרשמת ביומן ואי אפשר לערוך או למחוק אותו." />
      <SiteSettings onSaved={() => loadLog()} />
      <TwoStepRule staff={staff} on={two} onSaved={() => loadLog()} />
      <section className="adm-card stack12">
        <h2>הוספת אשת צוות</h2>
        <p className="muted small">היא צריכה להירשם לאתר קודם עם המייל הזה.</p>
        <form className="adm-toolbar" onSubmit={add}>
          <label className="adm-label">מייל<input className="adm-input" type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label className="adm-label">תפקיד
            <select className="adm-select" value={role} onChange={(e) => setRole(e.target.value)}>
              {Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <button className="btn btn-sm btn-primary" disabled={busy}>הוספה</button>
        </form>
        <p className="muted small">{ROLES[role]}: {ROLE_TEXT[role]}</p>
        <ErrorBox>{err}</ErrorBox>
        {ok && <p className="okbox" role="status">{ok}</p>}
      </section>

      <ListState loading={!staff} empty={staff?.length === 0} />
      {staff?.length > 0 && (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>שם</th><th>מייל</th><th>תפקיד</th><th>שני שלבים</th><th>כניסה אחרונה</th><th></th></tr></thead>
            <tbody>
              {staff.map((s) => (
                <tr key={s.id}>
                  <td><strong>{s.first_name}</strong>{s.id === user.id && <span className="sub">את/ה</span>}</td>
                  <td dir="ltr" style={{ textAlign: 'right' }}>{s.email}</td>
                  <td>
                    <label className="sr-only" htmlFor={`role-${s.id}`}>תפקיד של {s.first_name}</label>
                    <select id={`role-${s.id}`} className="adm-select" value={s.staff_role} disabled={busy} onChange={(e) => setStaffRole(s.email, e.target.value)}>
                      {Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </td>
                  <td><div className="row gap8 wrap">
                    {two[s.id]?.locked_until ? <Chip tone="err">נעולה עד {fmtDateTime(two[s.id].locked_until)}</Chip> : two[s.id] ? <Chip tone="ok">מופעלת</Chip> : <Chip>לא מופעלת</Chip>}
                    {two[s.id] && s.id !== user.id && <button type="button" className="btn-link muted small" onClick={() => setReset(s)}>איפוס</button>}
                  </div></td>
                  <td className="nowrap">{fmtDateTime(s.last_sign_in_at)}</td>
                  <td><button type="button" className="btn-link muted" onClick={() => setRemove(s)}>הסרה מהצוות</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <section className="stack10">
        <h2 className="h2">יומן פעולות</h2>
        <ListState loading={!log} error={logErr} empty={log?.length === 0} onRetry={loadLog} emptyText="עוד אין פעולות ביומן" />
        {log?.length > 0 && (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>מתי</th><th>מי</th><th>פעולה</th><th>על</th><th>סיבה</th><th>לפני ← אחרי</th></tr></thead>
              <tbody>
                {log.map((a) => (
                  <tr key={a.id}>
                    <td className="nowrap">{fmtDateTime(a.at)}</td>
                    <td>{a.actor?.first_name}<span className="sub">{ROLES[a.actor_role] || ''}</span></td>
                    <td>{ACTION_LABEL[a.action] || a.action}</td>
                    <td className="small">{target(a)}</td>
                    <td>{a.reason}</td>
                    <td className="small muted">{showVal(a.before, a)}{a.before && a.after ? ' ← ' : ''}{showVal(a.after, a)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager page={page} total={total} onPage={setPage} />
      </section>

      <ReasonDialog open={!!reset} onClose={() => setReset(null)} onSubmit={resetTwoStep} title={`לאפס את הכניסה בשני שלבים של ${reset?.first_name}?`}
        text="זה מתאים כשהטלפון אבד ואין קודי גיבוי. קודם כדאי לוודא בשיחה שזו באמת היא. אחרי האיפוס היא נכנסת רק עם הסיסמה, ומפעילה מחדש." confirmLabel="איפוס" danger />
      <Confirm open={!!remove} title={`להסיר את ${remove?.first_name} מהצוות?`} text="היא תישאר משתמשת רגילה באתר, בלי גישה לממשק הניהול." confirmLabel="הסרה"
        busy={busy} onCancel={() => setRemove(null)} onConfirm={async () => { await setStaffRole(remove.email, null); setRemove(null); }} />
    </>
  );
}
