import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { TopBar, Loader, Empty, ErrorBox, Chip } from '../components/ui.jsx';
import { supabase, errorText } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { STATUS, imgUrl, timeAgo } from '../lib/format.js';
import { t, lang } from '../lib/i18n.js';

// All the user's conversations: one per rental and one per question about a dress, newest first, with unread counts.
export default function Chats() {
  const { user } = useAuth();
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    const [chats, questions] = await Promise.all([supabase.rpc('my_chats'), supabase.rpc('my_questions')]);
    const error = chats.error || questions.error;
    setErr(error ? errorText(error) : '');
    setRows([...(chats.data || []), ...(questions.data || [])].sort((a, b) => new Date(b.last_at) - new Date(a.last_at)));
  }, []);

  useEffect(() => {
    load();
    if (!user) return undefined;
    const ch = supabase.channel('chats-' + user.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user, load]);

  return (
    <>
      <TopBar title={t('הצ׳אטים שלי')} to="/me" />
      <main className="page pad stack8">
        <ErrorBox>{err}</ErrorBox>
        {!rows && !err && <Loader />}
        {rows?.length === 0 && (
          <Empty icon="chat" title={t('עוד אין שיחות')} text={t('שאלה על שמלה או בקשת השכרה פותחות צ׳אט עם הצד השני. השיחות יופיעו כאן.')}
            action={<Link to="/catalog" className="btn btn-primary">{t('לקטלוג')}</Link>} />
        )}
        <ul className="chatlist">
          {rows?.map((c) => {
            const st = STATUS[c.status];
            const preview = c.last_kind === 'meeting' ? `📅 ${lang === 'he' ? c.last_body : t('מסירה והחזרה')}` : c.last_image ? `📷 ${t('תמונה')}` : c.last_body
              ? c.last_body
              : t('עוד אין הודעות. אפשר לכתוב ל{name}.', { name: c.other_name || '' });
            return (
              <li key={c.rental_id || c.question_id}>
                <Link to={c.question_id ? `/q/${c.question_id}` : `/r/${c.rental_id}#chat`} className={`chatrow ${c.unread ? 'unread' : ''}`}>
                  {c.image ? <img src={imgUrl(c.image)} alt="" className="chat-thumb" /> : <span className="chat-thumb noimg"><Icon name="dress" size={22} /></span>}
                  <span className="stack2 grow minw0">
                    <span className="row between gap8">
                      <strong className="ellipsis">{c.other_name}</strong>
                      <time className="muted small nowrap">{timeAgo(c.last_at)}</time>
                    </span>
                    <span className="muted small ellipsis">{c.title} · {c.role === 'owner' ? t('השמלה שלך') : c.question_id ? t('שאלה') : t('שכירה')}</span>
                    <span className="row between gap8">
                      <span className={`chat-preview ellipsis ${c.unread ? 'strong' : ''}`}>
                        {c.last_mine && <span className="muted">{t('את:')} </span>}{c.last_kind === 'staff' && <b>{t('צוות LiDress:')} </b>}{preview}
                      </span>
                      {c.unread > 0 ? <span className="dot-count static" aria-label={t('{n} הודעות חדשות', { n: c.unread })}>{c.unread}</span>
                        : c.question_id ? <Chip>{t('שאלה')}</Chip> : st && <Chip tone={st.tone}>{t(st.label)}</Chip>}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </main>
    </>
  );
}
