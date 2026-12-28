import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import ChatNotice from '../components/ChatNotice.jsx';
import ReportSheet from '../components/ReportSheet.jsx';
import { TopBar, Loader, ErrorBox, Empty } from '../components/ui.jsx';
import { supabase, errorText } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { useNotifications } from '../lib/notifications.jsx';
import { fmtTime, imgUrl } from '../lib/format.js';
import { t } from '../lib/i18n.js';

// A question about a dress, before any booking request. Contact details are always hidden here.
export default function Question() {
  const { id } = useParams();
  const { user } = useAuth();
  const { reload } = useNotifications();
  const [q, setQ] = useState(undefined);   // null = there is no such conversation, or it isn't hers
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState('');
  const [report, setReport] = useState(false);
  const listRef = useRef(null);

  const loadMsgs = useCallback(async () => {
    const { data, error } = await supabase.from('question_messages').select('id, sender_id, body, created_at').eq('question_id', id).order('created_at');
    if (error) return setErr(errorText(error));
    setMsgs(data || []);
  }, [id]);

  useEffect(() => {
    supabase.from('questions')
      .select('id, listing_id, owner_id, asker_id, title, image, listing:listings(id, status), owner:profiles!questions_owner_id_fkey(first_name, city), asker:profiles!questions_asker_id_fkey(first_name, city)')
      .eq('id', id).maybeSingle().then(({ data, error }) => { if (error) setErr(errorText(error)); else setQ(data); });
    loadMsgs();
    const ch = supabase.channel('question-' + id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'question_messages', filter: `question_id=eq.${id}` }, loadMsgs)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [id, loadMsgs]);

  // reading marks the conversation and its notice as read
  useEffect(() => {
    if (msgs.length && document.visibilityState === 'visible') supabase.rpc('mark_question_read', { p_question: id }).then(() => reload?.(), () => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, msgs.length]);
  useEffect(() => { if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight; }, [msgs.length, !!q]);

  if (err && !q) return <><TopBar title={t("שאלה על שמלה")} to="/chats" /><main className="page pad"><ErrorBox>{err}</ErrorBox></main></>;
  if (q === undefined) return <Loader />;
  if (q === null) {
    return (
      <>
        <TopBar title={t("שאלה על שמלה")} to="/chats" />
        <main className="page pad"><Empty icon="chat" title={t("השיחה לא נמצאה")} text={t("ייתכן שהקישור שגוי, או שהשיחה שייכת לחשבון אחר.")}
          action={<Link to="/chats" className="btn btn-primary">{t("לצ׳אטים שלי")}</Link>} /></main>
      </>
    );
  }

  const isOwner = q.owner_id === user.id;
  const other = isOwner ? q.asker : q.owner;
  const live = q.listing?.status === 'active';

  async function send(e) {
    e.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true); setErr(''); setText('');
    const { error } = await supabase.rpc('answer_question', { p_question: q.id, p_body: body });
    setSending(false);
    if (error) { setErr(errorText(error)); setText(body); return; }
    loadMsgs();
  }

  return (
    <>
      <TopBar title={t("שאלה על שמלה")} to="/chats" />
      <main className="page pad stack14">
        <section className="row gap12">
          {q.image && <img src={imgUrl(q.image)} alt="" className="thumb" />}
          <div className="stack4 minw0">
            <strong>{q.title}</strong>
            <span className="muted small">{isOwner ? t("שואלת") : t("משכירה")}: {other?.first_name}{other?.city ? `, ${other.city}` : ''}</span>
            {live ? <Link to={`/d/${q.listing_id}`} className="link-strong small">{t("לעמוד השמלה")}</Link> : <span className="muted small">{t("השמלה כבר לא מוצגת באתר")}</span>}
          </div>
        </section>

        <section className="chat" aria-label={t("צ׳אט")}>
          <h2 className="h2">{t("צ׳אט עם")} {other?.first_name}</h2>
          <p className="muted small">{t("זו שאלה בלבד, עוד לא הזמנה. מספרי טלפון וקישורים מוסתרים.")}</p>
          <div className="msgs" ref={listRef} tabIndex={0} role="log" aria-label={t("ההודעות")}>
            {msgs.map((m) => (
              <div key={m.id} className={`bubble ${m.sender_id === user.id ? 'me' : 'them'}`}>
                <span>{m.body}</span>
                <time>{fmtTime(m.created_at)}</time>
              </div>
            ))}
          </div>
          <ChatNotice />
          <form className="chat-form" onSubmit={send}>
            <label className="sr-only" htmlFor="q-input">{t("הודעה")}</label>
            <input id="q-input" value={text} onChange={(e) => setText(e.target.value)} placeholder={t("כתבי הודעה…")} maxLength={1500} />
            <button className="round-btn primary" aria-label={t("שליחה")} disabled={!text.trim() || sending}><Icon name="send" size={20} /></button>
          </form>
        </section>
        <ErrorBox>{err}</ErrorBox>

        {!isOwner && live && <Link to={`/d/${q.listing_id}/book`} className="btn btn-primary btn-block">{t("בחירת תאריכים ובקשת השכרה")}</Link>}
        <button type="button" className="btn-link muted small" style={{ alignSelf: 'flex-start' }} onClick={() => setReport(true)}>{t("דיווח על המשתמשת")}</button>
      </main>
      <ReportSheet open={report} onClose={() => setReport(false)} targetType="user" targetId={isOwner ? q.asker_id : q.owner_id} title={t("דיווח על משתמשת")} />
    </>
  );
}
