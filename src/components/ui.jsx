import { NavLink, Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import { useNotifications } from '../lib/notifications.jsx';
import Icon from './Icon.jsx';
import { useFavorite } from '../lib/favorites.jsx';
import { ils, imgUrl, sizeLabel } from '../lib/format.js';

export function BottomNav() {
  const { unread } = useNotifications();
  const items = [
    ['/', 'בית', 'home'],
    ['/catalog', 'חיפוש', 'search'],
    ['/swipe', 'Swipe', 'cards'],
    ['/favorites', 'מועדפים', 'heart'],
    ['/me', 'אישי', 'user'],
  ];
  return (
    <nav className="bottomnav" aria-label="ניווט ראשי">
      {items.map(([to, label, icon]) => (
        <NavLink key={to} to={to} end={to === '/'} className="bn-item">
          <span className="bn-pill"><Icon name={icon} />{to === '/me' && unread > 0 && <span className="dot-count bn-count" aria-label={`${unread} התראות חדשות`}>{unread > 9 ? '9+' : unread}</span>}</span>
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

// Site header for computers (wide screens). On phones the bottom bar is used instead.
export function TopNav() {
  const { user } = useAuth();
  const { unread } = useNotifications();
  const items = [['/', 'בית'], ['/catalog', 'קטלוג'], ['/swipe', 'Swipe'], ['/favorites', 'מועדפים'], ['/orders', 'ההזמנות שלי']];
  return (
    <header className="topnav">
      <div className="topnav-in">
        <Link to="/" className="topnav-logo"><img src={import.meta.env.BASE_URL + 'brand/logo_word.png'} alt="LiDress Showroom" /></Link>
        <nav aria-label="ניווט ראשי" className="topnav-links">
          {items.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'}>{label}</NavLink>)}
        </nav>
        <div className="topnav-end">
          <Link to="/app" className="btn-link small">הורדת האפליקציה</Link>
          <Link to="/publish" className="btn btn-primary btn-sm"><Icon name="plus" size={16} width={2.2} /> לפרסם שמלה</Link>
          {user ? (
            <>
              <Link to="/notifications" className="icon-btn bell" aria-label={unread ? `התראות, ${unread} חדשות` : 'התראות'}>
                <Icon name="bell" />{unread > 0 && <span className="dot-count">{unread > 9 ? '9+' : unread}</span>}
              </Link>
              <Link to="/me" className="icon-btn" aria-label="אישי"><Icon name="user" /></Link>
            </>
          ) : <Link to="/login" className="btn btn-outline btn-sm">כניסה</Link>}
        </div>
      </div>
    </header>
  );
}

export function TopBar({ title, back = true, end, to }) {
  const nav = useNavigate();
  return (
    <header className="topbar">
      {back && (
        <button type="button" className="icon-btn" aria-label="חזרה" onClick={() => (to ? nav(to) : window.history.length > 1 ? nav(-1) : nav('/'))}>
          <Icon name="back" size={24} />
        </button>
      )}
      <h1 className="topbar-title">{title}</h1>
      <div className="topbar-end">{end}</div>
    </header>
  );
}

export function Heart({ listingId, floating = true }) {
  const [on, flip] = useFavorite(listingId);
  return (
    <button type="button" className={floating ? 'heart-btn' : 'icon-btn'} onClick={flip}
      aria-label={on ? 'הסרה מהמועדפים' : 'שמירה במועדפים'} aria-pressed={on}>
      <Icon name="heart" size={20} fill={on ? '#782345' : 'none'} stroke={on ? '#782345' : '#242127'} />
    </button>
  );
}

export function ListingCard({ l, note }) {
  const img = l.listing_images?.slice().sort((a, b) => a.position - b.position)[0]?.url;
  return (
    <div className="lcard">
      <Link to={`/d/${l.id}`} className="lcard-link">
        <div className="lcard-img">
          {img ? <img src={imgUrl(img)} alt={l.title} loading="lazy" /> : <div className="noimg"><Icon name="dress" size={36} /></div>}
          {l.is_sample && <span className="badge-sample">דוגמה</span>}
        </div>
        <span className="lcard-title">{l.title}</span>
        <span className="lcard-price">{ils(l.price_event)} <small>לאירוע</small></span>
        <span className="lcard-meta">{note || `${sizeLabel(l)} · ${l.city}`}</span>
        {!note && l.cleaning === 'included' && <span className="clean-badge"><Icon name="drop" size={13} /> המחיר כולל ניקוי</span>}
      </Link>
      <Heart listingId={l.id} />
    </div>
  );
}

export function Chip({ tone = 'muted', children }) {
  return <span className={`chip chip-${tone}`}>{children}</span>;
}

export function Empty({ icon = 'dress', title, text, action }) {
  return (
    <div className="empty">
      <span className="empty-icon"><Icon name={icon} size={36} /></span>
      <h2>{title}</h2>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export function Loader({ text = 'טוען…' }) {
  return <div className="loader" role="status"><span className="spinner" aria-hidden="true" />{text}</div>;
}

export function ErrorBox({ children }) {
  if (!children) return null;
  return <p className="errbox" role="alert">{children}</p>;
}

export function Confirm({ open, title, text, confirmLabel = 'אישור', onConfirm, onCancel, busy }) {
  if (!open) return null;
  return (
    <div className="overlay" onClick={onCancel}>
      <section className="dialog" role="alertdialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <h2>{title}</h2>
        {text && <p>{text}</p>}
        <div className="row gap10">
          <button type="button" className="btn btn-outline grow" onClick={onCancel}>ביטול</button>
          <button type="button" className="btn btn-primary grow" onClick={onConfirm} disabled={busy}>{busy ? 'רגע…' : confirmLabel}</button>
        </div>
      </section>
    </div>
  );
}

export function Sheet({ open, title, onClose, children, footer }) {
  if (!open) return null;
  return (
    <div className="overlay sheet-wrap" onClick={onClose}>
      <section className="sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" aria-label="סגירה" onClick={onClose}><Icon name="close" /></button>
        </div>
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-foot">{footer}</div>}
      </section>
    </div>
  );
}
