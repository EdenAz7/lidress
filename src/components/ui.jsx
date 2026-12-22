import { useRef } from 'react';
import { NavLink, Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import { useNotifications } from '../lib/notifications.jsx';
import LangSwitch from './LangSwitch.jsx';
import Icon from './Icon.jsx';
import { useFavorite } from '../lib/favorites.jsx';
import { useDialog } from '../lib/dialog.js';
import { ils, imgUrl, sizeLabel } from '../lib/format.js';
import { t } from '../lib/i18n.js';

export function BottomNav() {
  const { unread } = useNotifications();
  const items = [
    ['/', t("בית"), 'home'],
    ['/catalog', t("חיפוש"), 'search'],
    ['/swipe', 'Swipe', 'cards'],
    ['/favorites', t("מועדפים"), 'heart'],
    ['/me', t("אישי"), 'user'],
  ];
  return (
    <nav className="bottomnav" aria-label={t("ניווט ראשי")}>
      {items.map(([to, label, icon]) => (
        <NavLink key={to} to={to} end={to === '/'} className="bn-item">
          <span className="bn-pill"><Icon name={icon} />{to === '/me' && unread > 0 && <span className="dot-count bn-count" aria-label={t("{0} התראות חדשות", [unread])}>{unread > 9 ? '9+' : unread}</span>}</span>
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

// Site header for computers (wide screens). On phones the bottom bar is used instead.
export function TopNav() {
  const { user } = useAuth();
  const { unread, unreadChats } = useNotifications();
  const items = [['/', t("בית")], ['/catalog', t("קטלוג")], ['/swipe', 'Swipe'], ['/favorites', t("מועדפים")], ['/orders', t("ההזמנות שלי")]];
  return (
    <header className="topnav">
      <div className="topnav-in">
        <Link to="/" className="topnav-logo"><img src={import.meta.env.BASE_URL + 'brand/logo_word.png'} alt="LiDress Showroom" /></Link>
        <nav aria-label={t("ניווט ראשי")} className="topnav-links">
          {items.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'}>{label}</NavLink>)}
        </nav>
        <div className="topnav-end">
          <LangSwitch />
          <Link to="/app" className="btn-link small">{t("הורדת האפליקציה")}</Link>
          <Link to="/publish" className="btn btn-primary btn-sm"><Icon name="plus" size={16} width={2.2} /> {t("לפרסם שמלה")}</Link>
          {user ? (
            <>
              <Link to="/notifications" className="icon-btn bell" aria-label={unread ? t("התראות, {0} חדשות", [unread]) : t("התראות")}>
                <Icon name="bell" />{unread > 0 && <span className="dot-count">{unread > 9 ? '9+' : unread}</span>}
              </Link>
              <Link to="/chats" className="icon-btn bell" aria-label={unreadChats ? t("הצ׳אטים שלי, {0} חדשים", [unreadChats]) : t("הצ׳אטים שלי")}>
                <Icon name="chat" />{unreadChats > 0 && <span className="dot-count">{unreadChats > 9 ? '9+' : unreadChats}</span>}
              </Link>
              <Link to="/me" className="icon-btn" aria-label={t("אישי")}><Icon name="user" /></Link>
            </>
          ) : <Link to="/login" className="btn btn-outline btn-sm">{t("כניסה")}</Link>}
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
        <button type="button" className="icon-btn" aria-label={t("חזרה")} onClick={() => (to ? nav(to) : window.history.length > 1 ? nav(-1) : nav('/'))}>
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
      aria-label={on ? t("הסרה מהמועדפים") : t("שמירה במועדפים")} aria-pressed={on}>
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
          {l.is_sample && <span className="badge-sample">{t("דוגמה")}</span>}
        </div>
        <span className="lcard-title">{l.title}</span>
        <span className="lcard-price">{ils(l.price_event)} <small>{t("לאירוע")}</small></span>
        <span className="lcard-meta">{note || `${sizeLabel(l)} · ${l.city}`}</span>
        {!note && l.cleaning === 'included' && <span className="clean-badge"><Icon name="drop" size={13} /> {t("המחיר כולל ניקוי")}</span>}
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

export function Loader({ text = t("טוען…") }) {
  return <div className="loader" role="status"><span className="spinner" aria-hidden="true" />{text}</div>;
}

export function ErrorBox({ children }) {
  if (!children) return null;
  return <p className="errbox" role="alert">{children}</p>;
}

export function Confirm({ open, ...props }) {
  return open ? <ConfirmBox {...props} /> : null;
}
function ConfirmBox({ title, text, confirmLabel = t("אישור"), onConfirm, onCancel, busy }) {
  const box = useRef(null);
  useDialog(box, onCancel);
  return (
    <div className="overlay" onClick={onCancel}>
      <section className="dialog" role="alertdialog" aria-modal="true" aria-label={title} ref={box} tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <h2>{title}</h2>
        {text && <p>{text}</p>}
        <div className="row gap10">
          <button type="button" className="btn btn-outline grow" onClick={onCancel}>{t("ביטול")}</button>
          <button type="button" className="btn btn-primary grow" onClick={onConfirm} disabled={busy}>{busy ? t("רגע…") : confirmLabel}</button>
        </div>
      </section>
    </div>
  );
}

export function Sheet({ open, ...props }) {
  return open ? <SheetBox {...props} /> : null;
}
function SheetBox({ title, onClose, children, footer }) {
  const box = useRef(null);
  useDialog(box, onClose);
  return (
    <div className="overlay sheet-wrap" onClick={onClose}>
      <section className="sheet" role="dialog" aria-modal="true" aria-label={title} ref={box} tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" aria-label={t("סגירה")} onClick={onClose}><Icon name="close" /></button>
        </div>
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-foot">{footer}</div>}
      </section>
    </div>
  );
}

// One photo, large, over the page. A tap anywhere closes it.
export function PhotoView({ src, ...props }) {
  return src ? <PhotoBox src={src} {...props} /> : null;
}
function PhotoBox({ src, alt, caption, onClose }) {
  const box = useRef(null);
  useDialog(box, onClose);
  return (
    <div className="overlay photo-view" onClick={onClose} role="dialog" aria-modal="true" aria-label={t("תמונה")} ref={box} tabIndex={-1}>
      <figure>
        <img src={src} alt={alt} />
        {caption && <figcaption>{caption}</figcaption>}
      </figure>
      <button type="button" className="icon-btn photo-close" aria-label={t("סגירה")} onClick={onClose}><Icon name="close" /></button>
    </div>
  );
}
