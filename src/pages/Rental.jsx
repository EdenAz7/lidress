import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { TopBar, Loader, ErrorBox, Chip, Confirm } from '../components/ui.jsx';
import ReportSheet from '../components/ReportSheet.jsx';
import { supabase, errorText } from '../lib/supabase.js';
import { RENTAL_FIELDS } from '../lib/api.js';
import { Handover, RentalPhotos, ReviewBox } from '../components/RentalExtras.jsx';
import { useNotifications } from '../lib/notifications.jsx';
import { useAuth } from '../lib/auth.jsx';
import { STATUS, agorot, fmtRange, fmtTime, imgUrl } from '../lib/format.js';

const PAID = ['paid', 'handed_over', 'returned', 'completed', 'disputed'];

const ACTIONS = {
  approve: { label: 'אישור הבקשה', title: 'לאשר את הבקשה?', text: 'אחרי האישור לשוכרת יש 12 שעות לשלם. בינתיים התאריכים שמורים לה.', confirm: 'אישור' },
  decline: { label: 'דחייה', title: 'לדחות את הבקשה?', text: 'השוכרת תקבל עדכון שהבקשה נדחתה, ולא תחויב.', confirm: 'דחייה', outline: true },
  pay: { label: 'תשלום (בדיקה)', title: 'תשלום בדיקה', text: 'ספק סליקה עוד לא מחובר, ולכן לא מתבצע חיוב אמיתי. הלחיצה מסמנת את ההזמנה כשולמה כדי לבדוק את התהליך.', confirm: 'סימון כשולם' },
  cancel: { label: 'ביטול ההזמנה', title: 'לבטל את ההזמנה?', text: 'הצד השני יקבל עדכון. החזרים לפי מדיניות הביטול [נוסח מדיניות הביטול ממתין לאישור משפטי].', confirm: 'ביטול ההזמנה', outline: true },
  received: { label: 'קיבלתי את השמלה', title: 'לאשר שקיבלת את השמלה?', text: 'אפשר במקום לתת למשכירה את קוד המסירה. אחרי האישור אי אפשר לבטל את ההזמנה.', confirm: 'קיבלתי', outline: true },
  returned: { label: 'החזרתי את השמלה', title: 'לסמן שהחזרת את השמלה?', text: 'למשכירה יהיו 48 שעות לבדוק את השמלה ולאשר שהיא תקינה, או לדווח על בעיה. כדאי לצלם את השמלה לפני ההחזרה.', confirm: 'החזרתי' },
  return_ok: { label: 'השמלה חזרה תקינה', title: 'לאשר שהשמלה חזרה תקינה?', text: 'ההזמנה תסומן כהושלמה והפיקדון ישתחרר. אחרי האישור אי אפשר לפתוח בירור.', confirm: 'אישור החזרה' },
  dispute: { label: 'דיווח על בעיה', title: 'לפתוח בירור?', text: 'צוות LiDress יבדוק את ההזמנה. כדאי לצרף תמונות והסבר בצ׳אט.', confirm: 'פתיחת בירור', outline: true },
};

function explain(r, isOwner) {
  const other = isOwner ? r.renter?.first_name : r.owner?.first_name;
  switch (r.status) {
    case 'pending': return isOwner ? `${other} מבקשת לשכור את השמלה. יש לך עד ${fmtTime(r.respond_by)} לענות.` : `הבקשה נשלחה. זו עוד לא הזמנה סופית, ולא חויבת. ${other} תענה עד ${fmtTime(r.respond_by)}.`;
    case 'approved': return isOwner ? `אישרת. ל${other} יש עד ${fmtTime(r.pay_by)} לשלם.` : `${other} אישרה! אפשר לשלם עד ${fmtTime(r.pay_by)}, ואז ההזמנה סופית.`;
    case 'paid': return isOwner
      ? 'ההזמנה סופית. תאמו מסירה בצ׳אט. במסירה מבקשים מהשוכרת את קוד המסירה שלה, ומצלמים את השמלה.'
      : 'ההזמנה סופית. תאמו מסירה בצ׳אט. כשמקבלים את השמלה נותנים למשכירה את קוד המסירה.';
    case 'handed_over': return isOwner
      ? 'השמלה אצל השוכרת. כשהיא חוזרת, בודקים אותה ומאשרים שהיא תקינה.'
      : 'השמלה אצלך. תהני באירוע! כשמחזירים, מצלמים את השמלה ומסמנים כאן שהחזרת.';
    case 'returned': {
      const until = r.returned_at ? fmtTime(new Date(new Date(r.returned_at).getTime() + 48 * 3600000)) : '';
      return isOwner
        ? `${other} סימנה שהחזירה את השמלה. יש לך עד ${until} לבדוק ולאשר שהיא תקינה, או לדווח על בעיה. אחרי זה ההשכרה נסגרת כתקינה.`
        : `סימנת שהחזרת את השמלה. ל${other} יש עד ${until} לבדוק אותה. אם לא תדווח על בעיה, ההשכרה תיסגר כתקינה.`;
    }
    case 'completed': return 'ההשכרה הסתיימה. תודה!';
    case 'declined': return r.cancelled_by === 'system' ? 'התאריכים נתפסו בהזמנה אחרת. אפשר לבחור תאריכים אחרים או שמלה אחרת.' : 'הבקשה נדחתה. אפשר לחפש שמלה אחרת.';
    case 'expired': return 'הבקשה פקעה כי לא נענתה או לא שולמה בזמן.';
    case 'cancelled': return r.cancelled_by === 'admin' ? 'ההזמנה בוטלה על ידי צוות LiDress. ההסבר מופיע בצ׳אט.' : r.cancelled_by === 'owner' ? 'המשכירה ביטלה את ההזמנה.' : 'השוכרת ביטלה את ההזמנה.';
    case 'disputed': return 'נפתח בירור. צוות LiDress יחזור לשני הצדדים.';
    default: return '';
  }
}

export default function Rental() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const [r, setR] = useState(null);
  const [msgs, setMsgs] = useState([]);
  const [contact, setContact] = useState(null);
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState(null);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const [report, setReport] = useState(false);
  const endRef = useRef(null);
  const { markRental } = useNotifications();
  useEffect(() => { markRental?.(id); }, [id, markRental]);

  const load = useCallback(async () => {
    await supabase.rpc('expire_stale');
    const { data, error } = await supabase.from('rentals').select(RENTAL_FIELDS).eq('id', id).maybeSingle();
    if (error) return setErr(errorText(error));
    setR(data);
    if (data && PAID.includes(data.status)) {
      const { data: c } = await supabase.rpc('rental_contact', { p_id: id });
      setContact(c?.[0] || null);
    }
  }, [id]);

  const loadMsgs = useCallback(async () => {
    const { data } = await supabase.from('messages').select('id, sender_id, body, kind, created_at').eq('rental_id', id).order('created_at');
    setMsgs(data || []);
  }, [id]);

  useEffect(() => {
    load(); loadMsgs();
    const ch = supabase.channel('rental-' + id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `rental_id=eq.${id}` }, (p) => setMsgs((m) => (m.some((x) => x.id === p.new.id) ? m : [...m, p.new])))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rentals', filter: `id=eq.${id}` }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [id, load, loadMsgs]);

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [msgs.length]);

  if (err && !r) return <><TopBar title="הזמנה" to="/orders" /><main className="page pad"><ErrorBox>{err}</ErrorBox></main></>;
  if (!r) return <Loader />;

  const isOwner = r.owner_id === user.id;
  const st = STATUS[r.status];
  const other = isOwner ? r.renter : r.owner;
  const img = r.snapshot?.image;

  const actions = [];
  if (isOwner && r.status === 'pending') actions.push('approve', 'decline');
  if (!isOwner && r.status === 'approved') actions.push('pay');
  if (!isOwner && r.status === 'handed_over') actions.push('returned');
  if (isOwner && ['handed_over', 'returned'].includes(r.status)) actions.push('return_ok');
  if ((!isOwner && ['pending', 'approved', 'paid'].includes(r.status)) || (isOwner && ['approved', 'paid'].includes(r.status))) actions.push('cancel');
  if (['paid', 'handed_over', 'returned'].includes(r.status)) actions.push('dispute');

  async function run() {
    setBusy(true); setErr('');
    const { error } = await supabase.rpc('rental_action', { p_id: r.id, p_action: ask });
    setBusy(false); setAsk(null);
    if (error) return setErr(errorText(error));
    load();
  }

  async function send(e) {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    setText('');
    const { data, error } = await supabase.from('messages').insert({ rental_id: r.id, sender_id: user.id, body }).select('id, sender_id, body, kind, created_at').single();
    if (error) { setErr(errorText(error)); setText(body); return; }
    setMsgs((m) => (m.some((x) => x.id === data.id) ? m : [...m, data]));
  }

  return (
    <>
      <TopBar title={`הזמנה ${r.code}`} to={isOwner ? '/orders?tab=lend' : '/orders'} />
      <main className="page pad stack14">
        {params.get('sent') && r.status === 'pending' && <p className="okbox" role="status">הבקשה נשלחה ל{r.owner?.first_name}. נעדכן כאן כשתענה.</p>}
        <section className="row gap12">
          {img && <img src={imgUrl(img)} alt="" className="thumb" />}
          <div className="stack4 minw0">
            <Chip tone={st?.tone}>{st?.label}</Chip>
            <strong>{r.snapshot?.title}</strong>
            <span className="muted small">{fmtRange(r.start_date, r.end_date)} · {r.days} ימים</span>
            <span className="muted small">{isOwner ? 'שוכרת' : 'משכירה'}: {other?.first_name}{other?.city ? `, ${other.city}` : ''}</span>
          </div>
        </section>

        <p className="statebox">{explain(r, isOwner)}</p>

        {contact && (
          <section className="infobox row gap12">
            <Icon name="phone" style={{ color: '#782345' }} />
            <div className="stack2">
              <strong>{contact.first_name}</strong>
              {contact.phone ? <a href={`tel:${contact.phone}`} dir="ltr" className="link-strong">{contact.phone}</a> : <span className="muted small">לא נמסר טלפון</span>}
            </div>
          </section>
        )}

        <section className="sumbox">
          <div className="sumrow"><span>דמי השכרה</span><span>{agorot(r.rent_amount)}</span></div>
          {isOwner && <div className="sumrow muted"><span>עמלת LiDress (18%)</span><span>‎−{agorot(r.commission)}</span></div>}
          {isOwner && <div className="sumrow total"><span>נטו משוער לך</span><span>{agorot(r.owner_net)}</span></div>}
          {!isOwner && <div className="sumrow total"><span>{PAID.includes(r.status) ? 'שולם' : 'לתשלום אחרי אישור'}</span><span>{agorot(r.rent_amount)}</span></div>}
          <div className="sumrow muted"><span>פיקדון (תפיסת מסגרת)</span><span>{agorot(r.deposit)}</span></div>
          <div className="sumrow muted small"><span>{r.snapshot?.cleaning === 'included' ? 'ניקוי כלול' : 'השוכרת מחזירה אחרי ניקוי'}</span><span>איסוף ב{r.snapshot?.city}</span></div>
        </section>

        {r.message && <blockquote className="quote">״{r.message}״</blockquote>}

        {r.status === 'paid' && <Handover r={r} isOwner={isOwner} onDone={load} onReceived={() => setAsk('received')} />}
        {PAID.includes(r.status) && <RentalPhotos r={r} isOwner={isOwner} />}
        {r.status === 'completed' && <ReviewBox r={r} isOwner={isOwner} other={other} />}

        {actions.length > 0 && (
          <div className="stack10">
            {actions.map((a) => (
              <button key={a} type="button" className={`btn btn-block ${ACTIONS[a].outline ? 'btn-outline' : 'btn-primary'}`} onClick={() => setAsk(a)}>{ACTIONS[a].label}</button>
            ))}
          </div>
        )}
        <ErrorBox>{err}</ErrorBox>

        <section className="chat" aria-label="צ׳אט">
          <h2 className="h2">צ׳אט עם {other?.first_name}</h2>
          {!PAID.includes(r.status) && <p className="muted small">מספרי טלפון וקישורים מוסתרים עד התשלום.</p>}
          <div className="msgs">
            {msgs.length === 0 && <p className="muted small center">עוד אין הודעות.</p>}
            {msgs.map((m) => (
              <div key={m.id} className={`bubble ${m.kind === 'staff' ? 'staff' : m.sender_id === user.id ? 'me' : 'them'}`}>
                {m.kind === 'staff' && <b>צוות LiDress</b>}
                <span>{m.body}</span>
                <time>{fmtTime(m.created_at)}</time>
              </div>
            ))}
            <div ref={endRef} />
          </div>
          <form className="chat-form" onSubmit={send}>
            <label className="sr-only" htmlFor="chat-input">הודעה</label>
            <input id="chat-input" value={text} onChange={(e) => setText(e.target.value)} placeholder="כתבי הודעה…" maxLength={2000} />
            <button className="round-btn primary" aria-label="שליחה" disabled={!text.trim()}><Icon name="send" size={20} /></button>
          </form>
        </section>
        <div className="row between wrap gap10">
          <Link to={`/d/${r.listing_id}`} className="link-strong small">לעמוד השמלה</Link>
          <button type="button" className="btn-link muted small" onClick={() => setReport(true)}>דיווח לצוות על ההזמנה</button>
        </div>
      </main>
      <Confirm open={!!ask} title={ask && ACTIONS[ask].title} text={ask && ACTIONS[ask].text} confirmLabel={ask && ACTIONS[ask].confirm}
        busy={busy} onConfirm={run} onCancel={() => setAsk(null)} />
      <ReportSheet open={report} onClose={() => setReport(false)} targetType="rental" targetId={r.id} title="דיווח על ההזמנה" />
    </>
  );
}
