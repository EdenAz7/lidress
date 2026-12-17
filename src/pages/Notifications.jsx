import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { TopBar, Loader, Empty } from '../components/ui.jsx';
import { useNotifications, NOTIF_ICON } from '../lib/notifications.jsx';
import { timeAgo } from '../lib/format.js';

export default function Notifications() {
  const { items, unread, ready, markRead } = useNotifications();

  return (
    <>
      <TopBar title="התראות" end={unread > 0 && <button type="button" className="btn-link small" onClick={() => markRead()}>סימון הכל כנקרא</button>} />
      <main className="page pad stack8">
        {!ready && <Loader />}
        {ready && items.length === 0 && (
          <Empty icon="bell" title="אין התראות" text="כאן יופיעו בקשות, אישורים, הודעות בצ׳אט ותזכורות על ההזמנות שלך." />
        )}
        <ul className="notifs">
          {items.map((n) => (
            <li key={n.id}>
              <Link to={n.link || '/orders'} className={`notif ${n.read_at ? '' : 'unread'}`} onClick={() => !n.read_at && markRead([n.id])}>
                <span className="notif-ic"><Icon name={NOTIF_ICON[n.kind] || 'bell'} size={20} /></span>
                <span className="stack2 grow minw0">
                  <strong>{n.title}</strong>
                  {n.body && <span className="notif-body">{n.body}</span>}
                  <time className="muted small">{timeAgo(n.created_at)}</time>
                </span>
                {!n.read_at && <span className="notif-dot" aria-label="לא נקראה" />}
              </Link>
            </li>
          ))}
        </ul>
        <p className="muted small center">כרגע ההתראות מופיעות באתר. התראות במייל, ב-SMS ובטלפון יתווספו בהמשך.</p>
      </main>
    </>
  );
}

// Bell with the unread count, for the top bars.
export function Bell() {
  const { unread } = useNotifications();
  return (
    <Link to="/notifications" className="icon-btn bell" aria-label={unread ? `התראות, ${unread} חדשות` : 'התראות'}>
      <Icon name="bell" size={24} />
      {unread > 0 && <span className="dot-count">{unread > 9 ? '9+' : unread}</span>}
    </Link>
  );
}
