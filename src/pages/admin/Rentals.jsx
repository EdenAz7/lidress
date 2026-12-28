import { Fragment, useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Chip } from '../../components/ui.jsx';
import { supabase, errorText } from '../../lib/supabase.js';
import { STATUS, DISPUTE_KINDS, lateDays, lateFee, lateLabel, lateOwed, notHandedOver, todayIL, agorot, ils, fmtDay, fmtRange, ilParts, imgUrl } from '../../lib/format.js';
import { fetchRentalPhotos, signChatPhotos } from '../../lib/api.js';
import { PAGE, ACTOR_KIND, can, fmtDate, fmtDateTime } from '../../lib/admin.js';
import { Head, SearchBox, Pager, ListState, Drawer, ReasonDialog, rowProps, useRole } from './kit.jsx';

const FIELDS = '*, listing:listings(id, title), renter:profiles!rentals_renter_id_fkey(first_name), owner:profiles!rentals_owner_id_fkey(first_name)';
const STUCK = 'לא סומנה כנמסרה';   // paid, and the rental has started
const DELAY_STATUS = { pending: 'מחכה לתשובה', approved: 'אושרה', declined: 'לא אושרה', replaced: 'הוחלפה בבקשה אחרת', unanswered: 'לא נענתה, ולכן לא אושרה' };
const MEETING = { fitting: 'מועד מדידה', handover: 'מועד מסירה', return: 'מועד החזרה' };
const PAID_ALL = ['paid', 'handed_over', 'returned', 'completed', 'disputed'];

const ACTIONS = {
  dispute: { label: 'פתיחת בירור', when: ['paid', 'handed_over', 'returned'], title: 'לפתוח בירור על ההזמנה?' },
  resolve_complete: { label: 'סגירת הבירור: ההזמנה הושלמה', when: ['disputed'], title: 'לסגור את הבירור כהושלמה?', primary: true },
  resolve_cancel: { label: 'סגירת הבירור: ביטול ההזמנה', when: ['disputed'], title: 'לסגור את הבירור בביטול?', danger: true },
  cancel: { label: 'ביטול ההזמנה', when: ['pending', 'approved', 'paid', 'handed_over', 'returned'], title: 'לבטל את ההזמנה?', danger: true },
  note: { label: 'הודעה לשני הצדדים', when: null, title: 'הודעה לשני הצדדים' },
};

function RentalDrawer({ id, onClose, onChanged }) {
  const role = useRole();
  const act = can(role, 'manager', 'service');
  const [r, setR] = useState(null);
  const [parties, setParties] = useState([]);
  const [events, setEvents] = useState([]);
  const [msgs, setMsgs] = useState(null);
  const [photos, setPhotos] = useState(null);
  const [chatUrls, setChatUrls] = useState({});
  const [dispute, setDispute] = useState(null);
  const [meetings, setMeetings] = useState([]);
  const [delays, setDelays] = useState([]);
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('rentals').select(FIELDS).eq('id', id).maybeSingle();
    if (error || !data) return setErr(error ? errorText(error) : 'ההזמנה לא נמצאה');
    setR(data);
    const ev = await supabase.from('rental_events').select('id, at, actor_kind, from_status, to_status, note').eq('rental_id', id).order('at');
    setEvents(ev.data || []);
    if (act) {
      const p = await supabase.rpc('admin_rental_parties', { p_id: id });
      setParties(p.data || []);
      const m = await supabase.from('messages').select('id, sender_id, body, kind, image_path, created_at').eq('rental_id', id).order('created_at');
      setMsgs(m.data || []);
      setChatUrls(await signChatPhotos((m.data || []).filter((x) => x.image_path).map((x) => x.image_path)));
      const d = await supabase.from('rental_disputes').select('opened_by, kind, details, created_at').eq('rental_id', id).maybeSingle();
      setDispute(d.data);
      const mt = await supabase.from('rental_meetings').select('stage, at, day_only, place, proposed_by, confirmed_at').eq('rental_id', id);
      setMeetings(mt.data || []);
      const dl = await supabase.from('rental_delays').select('id, old_end, new_end, note, status, created_at').eq('rental_id', id).order('id');
      setDelays(dl.data || []);
      fetchRentalPhotos(id).then(setPhotos).catch(() => setPhotos([]));
    }
  }, [id, act]);
  useEffect(() => { load(); }, [load]);

  async function run(reason) {
    const { error } = await supabase.rpc('admin_rental_action', { p_id: id, p_action: ask, p_reason: reason });
    if (error) return errorText(error);
    await load(); onChanged?.();
    return '';
  }

  const nameOf = (uid) => (uid === r?.renter_id ? r?.renter?.first_name : uid === r?.owner_id ? r?.owner?.first_name : 'צוות');
  const available = r ? Object.entries(ACTIONS).filter(([, a]) => !a.when || a.when.includes(r.status)) : [];

  return (
    <Drawer title={r ? `הזמנה ${r.code}` : 'הזמנה'} onClose={onClose}
      footer={act && r && available.map(([k, a]) => (
        <button key={k} type="button" className={`btn btn-sm ${a.danger ? 'btn-danger' : a.primary ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setAsk(k)}>{a.label}</button>
      ))}>
      {err && <p className="errbox">{err}</p>}
      {r && (
        <>
          <div className="row gap12">
            {r.snapshot?.image && <img src={imgUrl(r.snapshot.image)} alt="" className="thumb" />}
            <div className="stack4">
              <Chip tone={STATUS[r.status]?.tone}>{STATUS[r.status]?.label}</Chip>
              {lateDays(r) > 0 && <Chip tone="err">{lateLabel(lateDays(r))}</Chip>}
              {notHandedOver(r) && <Chip tone="err">{STUCK}</Chip>}
              <strong>{r.snapshot?.title}</strong>
              <span className="muted small">{fmtRange(r.start_date, r.end_date)} · {r.days} ימים</span>
              {r.listing && <Link to={`/admin/listings?id=${r.listing.id}`} className="small">לשמלה בניהול</Link>}
            </div>
          </div>
          {notHandedOver(r) && <p className="errbox">ההשכרה התחילה, ואף אחת לא סימנה שהשמלה נמסרה. הצדדים כבר לא יכולים לבטל באתר. כדאי לכתוב לשתיהן, ולפי התשובה לפתוח בירור או לבטל.</p>}
          <dl className="dl">
            <dt>דמי השכרה</dt><dd className="num">{agorot(r.rent_amount)}</dd>
            <dt>עמלת LiDress</dt><dd className="num">{agorot(r.commission)}</dd>
            <dt>נטו למשכירה</dt><dd className="num">{agorot(r.owner_net)}</dd>
            <dt>פיקדון</dt><dd className="num">{agorot(r.deposit)}</dd>
            <dt>יום איחור</dt><dd className="num">{lateFee(r.snapshot) === null ? 'לא נקבע' : ils(r.snapshot.late_fee)}</dd>
            <dt>מדידה מראש</dt><dd>{typeof r.snapshot?.try_on === 'boolean' ? (r.snapshot.try_on ? 'אפשרית' : 'לא, על אחריות השוכרת') : 'לא נרשם'}</dd>
            {r.snapshot?.dress_value > 0 && <><dt>שווי השמלה</dt><dd className="num">{ils(r.snapshot.dress_value)}, לפי המשכירה</dd></>}
            {r.returned_at && lateOwed(r).amount > 0 && <><dt>חזרה באיחור</dt><dd>{lateOwed(r).days} ימי עסקים · {agorot(lateOwed(r).amount)} · {r.late_waived ? 'המשכירה ויתרה' : r.late_waived === false ? 'השוכרת מחויבת' : r.status === 'returned' ? 'השוכרת מחויבת, אלא אם המשכירה תוותר תוך 48 שעות' : 'לא נקבע'}</dd></>}
            <dt>נוצרה</dt><dd>{fmtDateTime(r.created_at)}</dd>
            <dt>שולמה</dt><dd>{fmtDateTime(r.paid_at)}</dd>
            {r.cancelled_by && <><dt>בוטלה ע״י</dt><dd>{{ renter: 'השוכרת', owner: 'המשכירה', system: 'המערכת', admin: 'הצוות' }[r.cancelled_by] || r.cancelled_by}</dd></>}
            {r.cancel_reason && <><dt>סיבת הביטול</dt><dd>{r.cancel_reason}</dd></>}
            {meetings.map((x) => (
              <Fragment key={x.stage}><dt>{MEETING[x.stage]}</dt>
                <dd>{x.day_only ? fmtDay(ilParts(x.at).day) : fmtDateTime(x.at)}, {x.place || `אצל ${r.owner?.first_name}, ${r.snapshot?.city}`} ({x.confirmed_at ? 'נקבע' : `הצעה של ${nameOf(x.proposed_by)}, מחכה לאישור`})</dd></Fragment>
            ))}
            {delays.map((x) => (
              <Fragment key={x.id}><dt>בקשת איחור</dt><dd>מ-{fmtDay(x.old_end)} ל-{fmtDay(x.new_end)}: {DELAY_STATUS[x.status]} · {fmtDateTime(x.created_at)}{x.note ? ` · ״${x.note}״` : ''}</dd></Fragment>
            ))}
          </dl>
          {dispute && (
            <section className="adm-card stack4">
              <strong>דיווח על בעיה: {DISPUTE_KINDS[dispute.kind]}</strong>
              <span className="muted small">{nameOf(dispute.opened_by)} · {fmtDateTime(dispute.created_at)}</span>
              <p className="pre">{dispute.details}</p>
            </section>
          )}
          <h3 className="sec-title">הצדדים</h3>
          {parties.length > 0 ? (
            <dl className="dl">
              {parties.map((p) => (
                <Fragment key={p.side}><dt>{p.side === 'renter' ? 'שוכרת' : 'משכירה'}</dt>
                  <dd>{p.first_name}{p.suspended ? ' (מושעית)' : ''} · <span dir="ltr">{p.email}</span>{p.phone ? <> · <span dir="ltr">{p.phone}</span></> : ''}</dd></Fragment>
              ))}
            </dl>
          ) : <p className="small">שוכרת: {r.renter?.first_name} · משכירה: {r.owner?.first_name}</p>}
          {r.message && <blockquote className="quote small">״{r.message}״</blockquote>}
          <h3 className="sec-title">היסטוריה</h3>
          <ol className="timeline">
            {events.map((e) => (
              <li key={e.id}>
                <span className="when">{fmtDateTime(e.at)} · {ACTOR_KIND[e.actor_kind]}</span>
                {e.from_status ? `${STATUS[e.from_status]?.label} ← ` : 'נוצרה: '}{STATUS[e.to_status]?.label}
                {e.note && <span className="sub muted"> · {e.note}</span>}
              </li>
            ))}
          </ol>
          {photos && (
            <>
              <h3 className="sec-title">תיעוד מצב השמלה ({photos.length})</h3>
              {photos.length === 0 && <span className="muted small">לא הועלו תמונות.</span>}
              <div className="evidence">
                {photos.map((p) => (
                  <a key={p.id} href={p.url} target="_blank" rel="noreferrer" className="evidence-item">
                    <img src={p.url} alt="" />
                    <span>{p.stage === 'handover' ? 'מסירה' : 'החזרה'} · {nameOf(p.author_id)} · {fmtDateTime(p.created_at)}</span>
                  </a>
                ))}
              </div>
            </>
          )}
          {msgs && (
            <>
              <h3 className="sec-title">צ׳אט ({msgs.length})</h3>
              <div className="transcript" aria-label="תכתובת ההזמנה">
                {msgs.length === 0 && <span className="muted small">אין הודעות.</span>}
                {msgs.map((m) => (
                  <div key={m.id} className={`m${m.kind === 'staff' ? ' staff' : ''}`}>
                    <b>{m.kind === 'staff' ? 'צוות LiDress' : nameOf(m.sender_id)} · {fmtDateTime(m.created_at)}</b>{m.body}
                    {m.image_path && (chatUrls[m.image_path]
                      ? <a href={chatUrls[m.image_path]} target="_blank" rel="noreferrer"><img src={chatUrls[m.image_path]} alt="תמונה מהצ׳אט" className="chat-evidence" /></a>
                      : <span className="muted small">תמונה (לא נטענה)</span>)}
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}
      <ReasonDialog open={!!ask} onClose={() => setAsk(null)} onSubmit={run} danger={ask && ACTIONS[ask].danger}
        title={ask && ACTIONS[ask].title} confirmLabel={ask === 'note' ? 'שליחה' : 'אישור'}
        label={ask === 'note' ? 'ההודעה' : 'סיבה'}
        text="הטקסט נשלח לשני הצדדים בצ׳אט של ההזמנה ונשמר ביומן הפעולות. בגרסת הבדיקה אין חיוב או החזר כספי בפועל." />
    </Drawer>
  );
}

export default function Rentals({ disputes }) {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState(disputes ? 'disputed' : (params.get('status') || 'all'));
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState(null);
  const [total, setTotal] = useState(0);
  const [err, setErr] = useState('');
  const openId = params.get('id');

  useEffect(() => { if (disputes) setStatus('disputed'); }, [disputes]);

  const load = useCallback(async () => {
    setErr('');
    let query = supabase.from('rentals').select(FIELDS, { count: 'exact' }).order('created_at', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
    if (q) query = query.ilike('code', `%${q.trim()}%`);
    if (status === 'paid_all') query = query.in('status', PAID_ALL);
    else if (status === 'stuck') query = query.eq('status', 'paid').lte('start_date', todayIL());
    else if (status !== 'all') query = query.eq('status', status);
    if (from) query = query.gte('start_date', from);
    if (to) query = query.lte('start_date', to);
    const { data, error, count } = await query;
    if (error) { setErr(errorText(error)); setRows([]); return; }
    setRows(data); setTotal(count || 0);
  }, [q, status, from, to, page]);
  useEffect(() => { load(); }, [load]);

  const open = (rid) => { const p = new URLSearchParams(params); p.set('id', rid); setParams(p); };
  const close = () => { const p = new URLSearchParams(params); p.delete('id'); setParams(p); };

  return (
    <>
      <Head title={disputes ? 'בירורים' : 'הזמנות'}
        text={disputes ? 'הזמנות שנפתח עליהן בירור. בודקים את ההיסטוריה והצ׳אט, ומחליטים עם סיבה כתובה שנשלחת לשני הצדדים.' : 'חיפוש לפי קוד הזמנה (LD-…), סטטוס ותאריך ההשכרה.'}>
        {!disputes && (
          <>
            <SearchBox value={q} onChange={(v) => { setQ(v); setPage(0); }} placeholder="קוד הזמנה" />
            <label className="adm-label">סטטוס
              <select className="adm-select" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }}>
                <option value="all">הכל</option>
                <option value="paid_all">כל ששולמו</option>
                <option value="stuck">התחילו ולא סומנו כנמסרו</option>
                {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </label>
            <label className="adm-label">השכרה מ־<input className="adm-input" type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(0); }} /></label>
            <label className="adm-label">עד<input className="adm-input" type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(0); }} /></label>
          </>
        )}
      </Head>
      <ListState loading={!rows} error={err} empty={rows?.length === 0} onRetry={load} emptyText={disputes ? 'אין בירורים פתוחים' : 'לא נמצאו הזמנות'} />
      {rows?.length > 0 && (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>קוד</th><th>שמלה</th><th>שוכרת</th><th>משכירה</th><th>תאריכים</th><th>סכום</th><th>נוצרה</th><th>סטטוס</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} {...rowProps(() => open(r.id))}>
                  <td className="nowrap"><strong>{r.code}</strong></td>
                  <td>{r.snapshot?.title || r.listing?.title}</td>
                  <td>{r.renter?.first_name}</td>
                  <td>{r.owner?.first_name}</td>
                  <td className="nowrap">{fmtRange(r.start_date, r.end_date)}</td>
                  <td className="num">{agorot(r.rent_amount)}</td>
                  <td className="nowrap">{fmtDate(r.created_at)}</td>
                  <td><Chip tone={STATUS[r.status]?.tone}>{STATUS[r.status]?.label}</Chip>{lateDays(r) > 0 && <span className="sub err">{lateLabel(lateDays(r))}</span>}{notHandedOver(r) && <span className="sub err">{STUCK}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={page} total={total} onPage={setPage} />
      {openId && <RentalDrawer id={openId} onClose={close} onChanged={load} />}
    </>
  );
}
