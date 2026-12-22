import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { TopBar, Loader, Empty } from '../components/ui.jsx';
import PushToggle from '../components/PushToggle.jsx';
import { useNotifications, NOTIF_ICON, notifText } from '../lib/notifications.jsx';
import { timeAgo } from '../lib/format.js';
import { t } from '../lib/i18n.js';

export default function Notifications() {
  const { items, unread, ready, markRead } = useNotifications();

  return (
    <>
      <TopBar title={t('התראות')} end={unread > 0 && <button type="button" className="btn-link small" onClick={() => markRead()}>{t('סימון הכל כנקרא')}</button>} />
      <main className="page pad stack8">
        <PushToggle />
        {!ready && <Loader />}
        {ready && items.length === 0 && (
          <Empty icon="bell" title={t('אין התראות')} text={t('כאן יופיעו בקשות, אישורים, הודעות בצ׳אט ותזכורות על ההזמנות שלך.')} />
        )}
        <ul className="notifs">
          {items.map((n) => {
            const [title, body] = notifText(n);
            return (
              <li key={n.id}>
                <Link to={n.link || '/orders'} className={`notif ${n.read_at ? '' : 'unread'}`} onClick={() => !n.read_at && markRead([n.id])}>
                  <span className="notif-ic"><Icon name={NOTIF_ICON[n.kind] || 'bell'} size={20} /></span>
                  <span className="stack2 grow minw0">
                    <strong>{title}</strong>
                    {body && <span className="notif-body">{body}</span>}
                    <time className="muted small">{timeAgo(n.created_at)}</time>
                  </span>
                  {!n.read_at && <span className="notif-dot" aria-label={t('לא נקראה')} />}
                </Link>
              </li>
            );
          })}
        </ul>
        <p className="muted small center">{t('אפשר לבחור אילו עדכונים מגיעים במייל ולטלפון.')} <Link to="/settings" className="link-strong">{t('הגדרות')}</Link></p>
      </main>
    </>
  );
}

// Bell with the unread count, for the top bars.
export function Bell() {
  const { unread } = useNotifications();
  return (
    <Link to="/notifications" className="icon-btn bell" aria-label={unread ? t('התראות, {n} חדשות', { n: unread }) : t('התראות')}>
      <Icon name="bell" size={24} />
      {unread > 0 && <span className="dot-count">{unread > 9 ? '9+' : unread}</span>}
    </Link>
  );
}

// Chat bubble with the unread count, for the top bars.
export function ChatsLink({ size = 24 }) {
  const { unreadChats } = useNotifications();
  return (
    <Link to="/chats" className="icon-btn bell" aria-label={unreadChats ? t('הצ׳אטים שלי, {n} חדשים', { n: unreadChats }) : t('הצ׳אטים שלי')}>
      <Icon name="chat" size={size} />
      {unreadChats > 0 && <span className="dot-count">{unreadChats > 9 ? '9+' : unreadChats}</span>}
    </Link>
  );
}
