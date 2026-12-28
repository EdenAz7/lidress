import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import ChatNotice from './ChatNotice.jsx';
import Icon from './Icon.jsx';
import { ErrorBox, Sheet } from './ui.jsx';
import { supabase, errorText } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { t } from '../lib/i18n.js';

// "A question to the owner" on the page of a dress: the first question opens a conversation, and later ones go on in it.
export default function AskOwner({ l }) {
  const { user } = useAuth();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const [mine, setMine] = useState(null);   // the conversation she already has about this dress
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const name = l.owner?.first_name || t("משכירה");

  useEffect(() => {
    if (!user) return;
    supabase.from('questions').select('id').eq('listing_id', l.id).eq('asker_id', user.id).maybeSingle().then(({ data }) => setMine(data?.id || null));
  }, [user, l.id]);
  // she came back from signing in to ask
  useEffect(() => {
    if (user && params.get('ask')) { setOpen(true); setParams({}, { replace: true }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  async function send() {
    if (!text.trim()) return setErr(t("צריך לכתוב מה השאלה."));
    setBusy(true); setErr('');
    const { data, error } = await supabase.rpc('ask_question', { p_listing: l.id, p_body: text.trim() });
    setBusy(false);
    if (error) return setErr(errorText(error));
    nav(`/q/${data}`);
  }

  return (
    <>
      <button type="button" className="btn btn-outline btn-block" onClick={() => (!user ? nav(`/login?next=${encodeURIComponent(`/d/${l.id}?ask=1`)}`) : mine ? nav(`/q/${mine}`) : setOpen(true))}>
        <Icon name="chat" size={20} /> {mine ? t("לשיחה עם {0}", [name]) : t("שאלה ל{0} על השמלה", [name])}
      </button>
      <Sheet open={open} title={t("שאלה על השמלה")} onClose={() => { setOpen(false); setErr(''); }}
        footer={<button type="button" className="btn btn-primary grow" disabled={busy} onClick={send}>{busy ? t("שולחת…") : t("שליחת השאלה")}</button>}>
        <label className="field">{t("מה תרצי לשאול?")}
          <textarea rows={4} value={text} maxLength={1500} onChange={(e) => setText(e.target.value)} placeholder={t("למשל: הבד נמתח? השמלה מתאימה גם למידה 40?")} />
          <span className="hint">{t("השאלה בחינם ולא מחייבת. מספרי טלפון וקישורים מוסתרים.")}</span>
        </label>
        <ChatNotice />
        <ErrorBox>{err}</ErrorBox>
      </Sheet>
    </>
  );
}
