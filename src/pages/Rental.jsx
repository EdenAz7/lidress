import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { SocialIcon } from '../components/SocialLinks.jsx';
import { TopBar, Loader, ErrorBox, Empty, Chip, Confirm, PhotoView } from '../components/ui.jsx';
import ReportSheet from '../components/ReportSheet.jsx';
import { supabase, errorText } from '../lib/supabase.js';
import { RENTAL_FIELDS, sendChatPhoto, signChatPhotos } from '../lib/api.js';
import { Handover, RentalPhotos, ReviewBox } from '../components/RentalExtras.jsx';
import { MeetingBar, MeetingCard, MeetingSheet, MeetingSummary, useMeetings } from '../components/Meetings.jsx';
import Delay from '../components/Delay.jsx';
import BeforePay from '../components/BeforePay.jsx';
import TermsNote from '../components/TermsNote.jsx';
import ChatNotice from '../components/ChatNotice.jsx';
import RenterRating from '../components/RenterRating.jsx';
import { CancelSheet, DisputeBox, DisputeSheet, LateReturnSheet } from '../components/RentalProblems.jsx';
import { useNotifications } from '../lib/notifications.jsx';
import { useAuth } from '../lib/auth.jsx';
import { STATUS, lateDays, lateFee, lateOwed, notHandedOver, canConfirmReturn, lateLabel, agorot, ils, fmtRange, fmtTime, imgUrl, whatsappUrl, LATE_NOT_YET } from '../lib/format.js';
import { joined, t } from '../lib/i18n.js';

const PAID = ['paid', 'handed_over', 'returned', 'completed', 'disputed'];
const OPEN = ['pending', 'approved', 'paid', 'handed_over', 'returned', 'disputed'];
const MSG_FIELDS = 'id, sender_id, body, kind, image_path, meeting, created_at';

const ACTIONS = {
  approve: { label: t("אישור הבקשה"), title: t("לאשר את הבקשה?"), text: t("אחרי האישור לשוכרת יש 12 שעות לשלם. בינתיים התאריכים שמורים לה."), confirm: t("אישור") },
  decline: { label: t("דחייה"), title: t("לדחות את הבקשה?"), text: t("השוכרת תקבל עדכון שהבקשה נדחתה, ולא תחויב. אפשר לדחות בגלל התאריכים, המידה או דירוג נמוך. אסור לדחות בגלל גזע, דת, לאום, מין, נטייה מינית, השקפה, מעמד אישי, מוגבלות או כל סיבה אחרת שהחוק אוסר."), confirm: t("דחייה"), outline: true },
  pay: { label: t("תשלום (בדיקה)"), title: t("תשלום בדיקה"), text: t("ספק סליקה עוד לא מחובר, ולכן לא מתבצע חיוב אמיתי. הלחיצה מסמנת את ההזמנה כשולמה כדי לבדוק את התהליך."), confirm: t("סימון כשולם") },
  cancel: { label: t("ביטול ההזמנה"), outline: true },
  received: { label: t("קיבלתי את השמלה"), title: t("לאשר שקיבלת את השמלה?"), text: t("אפשר במקום לתת למשכירה את קוד המסירה. אחרי האישור אי אפשר לבטל את ההזמנה."), confirm: t("קיבלתי"), outline: true },
  returned: { label: t("החזרתי את השמלה"), title: t("לסמן שהחזרת את השמלה?"), text: t("למשכירה יהיו 48 שעות לבדוק את השמלה ולאשר שהיא תקינה, או לדווח על בעיה. כדאי לצלם את השמלה לפני ההחזרה."), confirm: t("החזרתי") },
  return_ok: { label: t("השמלה חזרה תקינה"), title: t("לאשר שהשמלה חזרה תקינה?"), text: t("ההזמנה תסומן כהושלמה והפיקדון ישתחרר. אחרי האישור אי אפשר לפתוח בירור."), confirm: t("אישור החזרה") },
  dispute: { label: t("דיווח על בעיה"), outline: true },
};

function explain(r, isOwner) {
  const other = isOwner ? r.renter?.first_name : r.owner?.first_name;
  if (notHandedOver(r)) {
    return isOwner
      ? t("ההשכרה התחילה, ועוד לא סומן שהשמלה נמסרה. אם מסרת אותה, הקלידי כאן את קוד המסירה. אם משהו השתבש, דווחי על בעיה והצוות יטפל. לבטל כבר אי אפשר.")
      : t("ההשכרה התחילה, ועוד לא סומן שקיבלת את השמלה. אם קיבלת אותה, תני למשכירה את קוד המסירה או אשרי כאן שקיבלת. אם משהו השתבש, דווחי על בעיה והצוות יטפל. לבטל כבר אי אפשר.");
  }
  switch (r.status) {
    case 'pending': return isOwner ? t("{0} מבקשת לשכור את השמלה. יש לך עד {1} לענות.", [other, fmtTime(r.respond_by)]) : t("הבקשה נשלחה. זו עוד לא הזמנה סופית, ולא חויבת. {0} תענה עד {1}.", [other, fmtTime(r.respond_by)]);
    case 'approved': return isOwner ? t("אישרת. ל{0} יש עד {1} לשלם.", [other, fmtTime(r.pay_by)]) : t("{0} אישרה! אפשר לשלם עד {1}, ואז ההזמנה סופית.", [other, fmtTime(r.pay_by)]);
    case 'paid': return isOwner
      ? t("ההזמנה סופית. מסכמות ביניכן מתי נפגשות, בצ׳אט או בטלפון. במסירה מבקשים מהשוכרת את קוד המסירה שלה, ומצלמים את השמלה.")
      : t("ההזמנה סופית. מסכמות ביניכן מתי נפגשות, בצ׳אט או בטלפון. כשמקבלים את השמלה נותנים למשכירה את קוד המסירה.");
    case 'handed_over': return isOwner
      ? canConfirmReturn(r) ? t("השמלה אצל השוכרת. כשהיא חוזרת, בודקים אותה ומאשרים שהיא תקינה.")
        : t("השמלה אצל השוכרת. כשהיא תסמן שהחזירה, או כשיגיע יום ההחזרה, יופיע כאן כפתור לאישור שהשמלה חזרה תקינה. אחרי האישור ההשכרה נסגרת ואפשר לדרג.")
      : t("השמלה אצלך. תהני באירוע! כשמחזירים, מצלמים את השמלה ומסמנים כאן שהחזרת.");
    case 'returned': {
      const until = r.returned_at ? fmtTime(new Date(new Date(r.returned_at).getTime() + 48 * 3600000)) : '';
      return isOwner
        ? t("{0} סימנה שהחזירה את השמלה. יש לך עד {1} לבדוק ולאשר שהיא תקינה, או לדווח על בעיה. אחרי זה ההשכרה נסגרת כתקינה.", [other, until])
        : t("סימנת שהחזרת את השמלה. ל{0} יש עד {1} לבדוק אותה. אם לא תדווח על בעיה, ההשכרה תיסגר כתקינה.", [other, until]);
    }
    case 'completed': return t("ההשכרה הסתיימה. תודה!");
    case 'declined': return r.cancelled_by === 'system' ? t("התאריכים נתפסו בהזמנה אחרת. אפשר לבחור תאריכים אחרים או שמלה אחרת.") : t("הבקשה נדחתה. אפשר לחפש שמלה אחרת.");
    case 'expired': return t("הבקשה פקעה כי לא נענתה או לא שולמה בזמן.");
    case 'cancelled': return r.cancelled_by === 'admin' ? t("ההזמנה בוטלה על ידי צוות LiDress. ההסבר מופיע בצ׳אט.") : r.cancelled_by === (isOwner ? 'owner' : 'renter') ? t("ביטלת את ההזמנה.")
      : r.cancelled_by === 'owner' ? t("המשכירה ביטלה את ההזמנה.") : t("השוכרת ביטלה את ההזמנה.");
    case 'disputed': return t("נפתח בירור. צוות LiDress יחזור לשני הצדדים.");
    default: return '';
  }
}

export default function Rental() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const [r, setR] = useState(undefined);   // null = there is no such booking, or it isn't hers
  const [msgs, setMsgs] = useState([]);
  const [contact, setContact] = useState(null);
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState(null);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const [report, setReport] = useState(false);
  const [photoUrls, setPhotoUrls] = useState({});
  const [sendingPhoto, setSendingPhoto] = useState(false);
  const [big, setBig] = useState(null);
  const listRef = useRef(null);
  const fileRef = useRef(null);
  const chatRef = useRef(null);
  const location = useLocation();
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
    const { data } = await supabase.from('messages').select(MSG_FIELDS).eq('rental_id', id).order('created_at');
    setMsgs(data || []);
  }, [id]);

  // private chat photos: short-lived links, made for the photos not linked yet
  useEffect(() => {
    const missing = msgs.filter((m) => m.image_path && !photoUrls[m.image_path]).map((m) => m.image_path);
    if (missing.length) signChatPhotos(missing).then((u) => setPhotoUrls((x) => ({ ...x, ...u })));
  }, [msgs, photoUrls]);

  // reading the chat marks it as read (for the list of chats)
  useEffect(() => {
    if (msgs.length && document.visibilityState === 'visible') supabase.rpc('mark_chat_read', { p_rental: id }).then(() => {}, () => {});
  }, [id, msgs.length]);

  useEffect(() => {
    if (location.hash === '#chat' && msgs.length >= 0) setTimeout(() => chatRef.current?.scrollIntoView({ block: 'start' }), 300);
  }, [location.hash, r?.id]);

  useEffect(() => {
    load(); loadMsgs();
    const ch = supabase.channel('rental-' + id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `rental_id=eq.${id}` }, (p) => setMsgs((m) => (m.some((x) => x.id === p.new.id) ? m : [...m, p.new])))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rentals', filter: `id=eq.${id}` }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [id, load, loadMsgs]);

  // show the newest message inside the chat box, without moving the page itself
  const ready = !!r;
  // The chat stays on its last message, also when a photo in it finishes loading, unless she scrolled up to read
  const atEnd = useRef(true);
  const lastTop = useRef(0);
  // only a move upwards is hers: a photo that opens also makes the list longer, with nobody touching it
  const onListScroll = (e) => {
    const b = e.currentTarget;
    if (b.scrollHeight - b.scrollTop - b.clientHeight < 40) atEnd.current = true;
    else if (b.scrollTop < lastTop.current) atEnd.current = false;
    lastTop.current = b.scrollTop;
  };
  const toEnd = () => { if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight; };
  useEffect(() => { atEnd.current = true; toEnd(); }, [msgs.length, ready]);
  const meet = useMeetings(r, r?.owner_id === user?.id, loadMsgs);
  useEffect(() => { if (atEnd.current) toEnd(); }, [meet.rows]);

  if (err && !r) return <><TopBar title={t("הזמנה")} to="/orders" /><main className="page pad"><ErrorBox>{err}</ErrorBox></main></>;
  if (r === null) {
    return (
      <>
        <TopBar title={t("הזמנה")} to="/orders" />
        <main className="page pad"><Empty icon="calendar" title={t("ההזמנה לא נמצאה")} text={t("ייתכן שהקישור שגוי, או שההזמנה שייכת לחשבון אחר.")}
          action={<Link to="/orders" className="btn btn-primary">{t("להזמנות שלי")}</Link>} /></main>
      </>
    );
  }
  if (!r) return <Loader />;

  const isOwner = r.owner_id === user.id;
  const st = STATUS[r.status];
  const other = isOwner ? r.renter : r.owner;
  const img = r.snapshot?.image;
  const late = lateDays(r);
  const fee = lateFee(r.snapshot);
  const owed = r.handed_over_at ? lateOwed(r) : { days: 0, amount: 0 };   // back after its date, or still out
  const whatsapp = whatsappUrl(contact?.phone);
  const free = !OPEN.includes(r.status) && !r.paid_at;   // closed before any payment: nothing is owed

  const actions = [];
  if (isOwner && r.status === 'pending') actions.push('approve', 'decline');
  if (!isOwner && r.status === 'approved') actions.push('pay');
  if (!isOwner && r.status === 'handed_over') actions.push('returned');
  if (isOwner && canConfirmReturn(r)) actions.push('return_ok');
  if (['approved', 'paid'].includes(r.status) ? !notHandedOver(r) : !isOwner && r.status === 'pending') actions.push('cancel');
  if (['paid', 'handed_over', 'returned'].includes(r.status)) actions.push('dispute');

  async function run() {
    setBusy(true); setErr('');
    const { error } = ask === 'return_ok' ? await supabase.rpc('confirm_return', { p_id: r.id }) : await supabase.rpc('rental_action', { p_id: r.id, p_action: ask });
    setBusy(false); setAsk(null);
    if (error) return setErr(errorText(error));
    load();
  }

  async function send(e) {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    setText('');
    const { data, error } = await supabase.from('messages').insert({ rental_id: r.id, sender_id: user.id, body }).select(MSG_FIELDS).single();
    if (error) { setErr(errorText(error)); setText(body); return; }
    setMsgs((m) => (m.some((x) => x.id === data.id) ? m : [...m, data]));
  }

  async function sendPhoto(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\//.test(file.type)) return setErr(t("אפשר לשלוח רק תמונות."));
    if (file.size > 15 * 1024 * 1024) return setErr(t("התמונה גדולה מדי. אפשר עד 15MB."));
    setSendingPhoto(true); setErr('');
    try {
      const data = await sendChatPhoto(user.id, r.id, file);
      setMsgs((m) => (m.some((x) => x.id === data.id) ? m : [...m, data]));
    } catch (ex) { setErr(errorText(ex)); }
    setSendingPhoto(false);
  }

  return (
    <>
      <TopBar title={t("הזמנה {0}", [r.code])} to={isOwner ? '/orders?tab=lend' : '/orders'} />
      <main className="page pad stack14">
        {params.get('sent') && r.status === 'pending' && <p className="okbox" role="status">{t("הבקשה נשלחה ל")}{joined(t("הבקשה נשלחה ל"), r.owner?.first_name)}{t(". נעדכן כאן כשתענה.")}</p>}
        <section className="row gap12">
          {img && <img src={imgUrl(img)} alt="" className="thumb" />}
          <div className="stack4 minw0">
            <span className="row gap4 wrap"><Chip tone={st?.tone}>{st?.label}</Chip>{late > 0 && <Chip tone="err">{lateLabel(late)}</Chip>}</span>
            <strong>{r.snapshot?.title}</strong>
            <span className="muted small">{fmtRange(r.start_date, r.end_date)} · {r.days} {t("ימים")}</span>
            <span className="muted small">{isOwner ? t("שוכרת") : t("משכירה")}: {other?.first_name}{other?.city ? `, ${other.city}` : ''}</span>
          </div>
        </section>

        <p className="statebox">{explain(r, isOwner)}{r.status === 'cancelled' && r.cancel_reason ? ' ' + t("הסיבה: {0}", [t(r.cancel_reason)]) : ''}</p>
        {r.status === 'returned' && owed.amount > 0 && <p className="errbox late-owed">{isOwner ? t("השמלה חזרה באיחור, והתשלום על זה הוא {0}. לוותר אפשר כשמאשרים את ההחזרה, בתוך 48 השעות. בלי ויתור שלך, השוכרת מחויבת.", [agorot(owed.amount)]) : t("השמלה חזרה באיחור, והתשלום על זה הוא {0}. {1} יכולה לוותר עליו כשהיא מאשרת את ההחזרה.", [agorot(owed.amount), other?.first_name])} {LATE_NOT_YET}</p>}
        {late > 0 && <p className="errbox">{isOwner ? t("תאריך ההחזרה עבר. אפשר לקבוע מועד חדש, לכתוב בצ׳אט או לדווח על בעיה.") : t("תאריך ההחזרה עבר. קבעי עכשיו החזרה, ואם כבר החזרת, סמני זאת כאן.")}</p>}
        {r.paid_at && <DisputeBox r={r} isOwner={isOwner} />}
        {r.paid_at && isOwner && <Delay r={r} isOwner other={other} onChanged={load} />}

        {contact && (
          <section className="infobox row gap12">
            <Icon name="phone" style={{ color: '#782345' }} />
            <div className="stack2">
              <strong>{contact.first_name}</strong>
              {contact.phone ? (
                <span className="row gap8">
                  <a href={`tel:${contact.phone}`} dir="ltr" className="link-strong">{contact.phone}</a>
                  {whatsapp && <a href={whatsapp} target="_blank" rel="noreferrer" className="wa-link" aria-label={t("הודעה בוואטסאפ ל{0}", [contact.first_name])} title={t("וואטסאפ")}><SocialIcon name="whatsapp" size={30} /></a>}
                </span>
              ) : <span className="muted small">{t("לא נמסר טלפון")}</span>}
            </div>
          </section>
        )}

        <section className="sumbox">
          <div className="sumrow"><span>{t("דמי השכרה")}</span><span>{agorot(r.rent_amount)}</span></div>
          {isOwner && !free && <div className="sumrow muted"><span>{t("עמלת LiDress (18%)")}</span><span>‎−{agorot(r.commission)}</span></div>}
          {isOwner && <div className="sumrow total"><span>{t("נטו משוער לך")}</span><span>{agorot(free ? 0 : r.owner_net)}</span></div>}
          {!isOwner && <div className="sumrow total"><span>{r.paid_at ? t("שולם") : free ? t("לתשלום") : t("לתשלום אחרי אישור")}</span><span>{agorot(free ? 0 : r.rent_amount)}</span></div>}
          {!free && <div className="sumrow muted"><span>{t("פיקדון (תפיסת מסגרת)")}</span><span>{agorot(r.deposit)}</span></div>}
          {!free && r.snapshot?.dress_value > 0 && <div className="sumrow muted"><span>{t("שווי השמלה, לפי המשכירה")}</span><span>{ils(r.snapshot.dress_value)}</span></div>}
          {!free && fee !== null && <div className="sumrow muted"><span>{t("איחור בלי אישור, לכל יום עסקים")}</span><span>{fee === 0 ? t("בלי תשלום") : ils(fee)}</span></div>}
          {!free && fee > 0 && <p className="muted small" style={{ margin: 0 }}>{t("עד גובה הפיקדון.")} {LATE_NOT_YET}</p>}
          {typeof r.late_waived === 'boolean' && owed.amount > 0 && <div className="sumrow"><span>{owed.days === 1 ? t("חזרה באיחור של יום עסקים אחד") : t("חזרה באיחור של {0} ימי עסקים", [owed.days])}</span><span>{r.late_waived ? t("המשכירה ויתרה") : agorot(owed.amount)}</span></div>}
          <div className="sumrow muted small"><span>{r.snapshot?.cleaning === 'included' ? t("ניקוי כלול") : t("השוכרת מחזירה אחרי ניקוי")}</span><span>{t("איסוף ב")}{r.snapshot?.city}</span></div>
        </section>

        {r.message && <blockquote className="quote">{t("״{0}״", [r.message])}</blockquote>}
        {isOwner && ['pending', 'approved'].includes(r.status) && <RenterRating id={r.renter_id} name={other?.first_name} />}

        {r.paid_at && !isOwner && <Delay r={r} other={other} onChanged={load} />}
        {meet.stages.length > 0 && <MeetingSummary meet={meet} user={user} other={other} onChat={() => { toEnd(); chatRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }} />}
        {r.status === 'paid' && <Handover r={r} isOwner={isOwner} onDone={load} onReceived={() => setAsk('received')} />}
        {PAID.includes(r.status) && <RentalPhotos r={r} isOwner={isOwner} />}
        {r.status === 'completed' && <ReviewBox r={r} isOwner={isOwner} other={other} />}

        {!isOwner && r.status === 'approved' && <><BeforePay tryOn={r.snapshot?.try_on ?? r.listing?.try_on} start={r.start_date} /><TermsNote /></>}
        {actions.length > 0 && (
          <div className="stack10">
            {actions.map((a) => (
              <button key={a} type="button" className={`btn btn-block ${ACTIONS[a].outline ? 'btn-outline' : 'btn-primary'}`} onClick={() => setAsk(a)}>{ACTIONS[a].label}</button>
            ))}
            {r.status === 'paid' && actions.includes('cancel') && <p className="muted small center" style={{ margin: 0 }}>{t("אפשר לבטל באתר עד יום לפני תחילת ההשכרה.")}</p>}
          </div>
        )}
        <ErrorBox>{err}</ErrorBox>

        <section className="chat" aria-label={t("צ׳אט")} id="chat" ref={chatRef}>
          <h2 className="h2">{t("צ׳אט עם")} {other?.first_name}</h2>
          {!PAID.includes(r.status) && <p className="muted small">{t("מספרי טלפון וקישורים מוסתרים עד התשלום. גם בתמונות לא שולחים פרטי קשר.")}</p>}
          <div className="msgs" ref={listRef} onScroll={onListScroll} tabIndex={0} role="log" aria-label={t("ההודעות")}>
            {msgs.length === 0 && <p className="muted small center">{t("עוד אין הודעות.")}</p>}
            {msgs.map((m) => (m.kind === 'meeting' ? <MeetingCard key={m.id} m={m} msgs={msgs} meet={meet} user={user} other={other}><time>{fmtTime(m.created_at)}</time></MeetingCard> : (
              <div key={m.id} className={`bubble ${m.kind === 'staff' ? 'staff' : m.sender_id === user.id ? 'me' : 'them'}`}>
                {m.kind === 'staff' && <b>{t("צוות LiDress")}</b>}
                {m.image_path && (
                  <button type="button" className="bubble-photo" onClick={() => photoUrls[m.image_path] && setBig(photoUrls[m.image_path])} aria-label={t("הגדלת התמונה")}>
                    {photoUrls[m.image_path] ? <img src={photoUrls[m.image_path]} alt={t("תמונה בצ׳אט")} loading="lazy" onLoad={() => atEnd.current && toEnd()} /> : <span className="muted small">{t("טוען תמונה…")}</span>}
                  </button>
                )}
                {m.body && <span>{m.body}</span>}
                <time>{fmtTime(m.created_at)}</time>
              </div>
            )))}
          </div>
          <MeetingBar meet={meet} />
          <ChatNotice />
          <form className="chat-form" onSubmit={send}>
            {OPEN.includes(r.status) && (
              <>
                <input ref={fileRef} type="file" accept="image/*" hidden onChange={sendPhoto} />
                <button type="button" className="round-btn" aria-label={t("שליחת תמונה")} disabled={sendingPhoto} onClick={() => fileRef.current?.click()}>
                  {sendingPhoto ? <span className="spinner sm" aria-hidden="true" /> : <Icon name="camera" size={20} />}
                </button>
              </>
            )}
            <label className="sr-only" htmlFor="chat-input">{t("הודעה")}</label>
            <input id="chat-input" value={text} onChange={(e) => setText(e.target.value)} placeholder={t("כתבי הודעה…")} maxLength={2000} />
            <button className="round-btn primary" aria-label={t("שליחה")} disabled={!text.trim()}><Icon name="send" size={20} /></button>
          </form>
        </section>
        <div className="row between wrap gap10">
          {r.listing_id ? <Link to={`/d/${r.listing_id}`} className="link-strong small">{t("לעמוד השמלה")}</Link> : <span className="muted small">{t("השמלה הוסרה מהאתר")}</span>}
          <button type="button" className="btn-link muted small" onClick={() => setReport(true)}>{t("דיווח לצוות על ההזמנה")}</button>
        </div>
      </main>
      <Confirm open={!!ask && !!ACTIONS[ask].title && !(ask === 'return_ok' && owed.amount > 0)} title={ask && ACTIONS[ask].title} text={ask && ACTIONS[ask].text} confirmLabel={ask && ACTIONS[ask].confirm}
        busy={busy} onConfirm={run} onCancel={() => setAsk(null)} />
      <CancelSheet open={ask === 'cancel'} r={r} isOwner={isOwner} onClose={() => setAsk(null)} onDone={() => { setAsk(null); load(); }} />
      <LateReturnSheet open={ask === 'return_ok' && owed.amount > 0} r={r} owed={owed} title={ACTIONS.return_ok.title} text={ACTIONS.return_ok.text} confirm={ACTIONS.return_ok.confirm}
        onClose={() => setAsk(null)} onDone={() => { setAsk(null); load(); }} />
      <DisputeSheet open={ask === 'dispute'} r={r} isOwner={isOwner} onClose={() => setAsk(null)} onDone={() => { setAsk(null); load(); }} />
      <MeetingSheet meet={meet} other={other} />
      <PhotoView src={big} alt={t("תמונה בצ׳אט")} onClose={() => setBig(null)} />
      <ReportSheet open={report} onClose={() => setReport(false)} targetType="rental" targetId={r.id} title={t("דיווח על ההזמנה")} />
    </>
  );
}
