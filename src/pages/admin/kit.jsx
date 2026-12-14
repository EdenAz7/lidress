import { useEffect, useRef, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import { ErrorBox, Loader } from '../../components/ui.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { PAGE } from '../../lib/admin.js';

export function useRole() {
  return useAuth().profile?.staff_role || null;
}

export function Head({ title, text, children }) {
  return (
    <header className="adm-head">
      <div><h1>{title}</h1>{text && <p>{text}</p>}</div>
      {children && <div className="adm-toolbar">{children}</div>}
    </header>
  );
}

// Search box that waits a moment before searching.
export function SearchBox({ value, onChange, placeholder }) {
  const [v, setV] = useState(value || '');
  useEffect(() => { const t = setTimeout(() => { if (v !== value) onChange(v); }, 350); return () => clearTimeout(t); }, [v]); // eslint-disable-line
  return (
    <label className="row gap4">
      <span className="sr-only">{placeholder}</span>
      <input className="adm-input search" type="search" value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} />
    </label>
  );
}

export function Seg({ value, onChange, options, label }) {
  return (
    <div className="adm-seg" role="group" aria-label={label}>
      {options.map(([k, t]) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)}>{t}</button>
      ))}
    </div>
  );
}

export function Pager({ page, total, onPage }) {
  if (!total) return null;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const from = page * PAGE + 1, to = Math.min(total, (page + 1) * PAGE);
  return (
    <div className="pager">
      <span>{from}–{to} מתוך {total}</span>
      <div className="row gap8">
        <button type="button" className="btn btn-sm btn-ghost" disabled={page === 0} onClick={() => onPage(page - 1)}>הקודם</button>
        <button type="button" className="btn btn-sm btn-ghost" disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>הבא</button>
      </div>
    </div>
  );
}

// Loading, error with retry, empty: the states every admin list shows.
export function ListState({ loading, error, empty, onRetry, emptyText = 'אין תוצאות' }) {
  if (error) {
    return (
      <div className="adm-card stack10">
        <ErrorBox>{error}</ErrorBox>
        {onRetry && <button type="button" className="btn btn-sm btn-outline" onClick={onRetry}>ניסיון חוזר</button>}
      </div>
    );
  }
  if (loading) return <Loader />;
  if (empty) return <div className="adm-card muted center">{emptyText}</div>;
  return null;
}

export function rowProps(onOpen) {
  return {
    className: 'click',
    tabIndex: 0,
    onClick: onOpen,
    onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(); } },
  };
}

export function Drawer({ title, onClose, children, footer }) {
  const ref = useRef(null);
  useEffect(() => {
    const prev = document.activeElement;
    ref.current?.focus();
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('keydown', esc); prev?.focus?.(); };
  }, [onClose]);
  return (
    <div className="drawer-wrap" onClick={onClose}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()} ref={ref} tabIndex={-1}>
        <div className="drawer-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" aria-label="סגירה" onClick={onClose}><Icon name="close" /></button>
        </div>
        <div className="drawer-body">{children}</div>
        {footer && <div className="drawer-foot">{footer}</div>}
      </aside>
    </div>
  );
}

// Sensitive actions need a written reason. It is saved in the audit log.
export function ReasonDialog({ open, title, text, label = 'סיבה (נשמרת ביומן הפעולות)', confirmLabel = 'אישור', danger, optional, onSubmit, onClose }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { if (open) { setReason(''); setErr(''); } }, [open]);
  if (!open) return null;
  const okLen = optional || reason.trim().length >= 3;
  async function go(e) {
    e.preventDefault();
    if (!okLen) return setErr('צריך לכתוב סיבה של לפחות 3 תווים.');
    setBusy(true); setErr('');
    const msg = await onSubmit(reason.trim());
    setBusy(false);
    if (msg) setErr(msg); else onClose();
  }
  return (
    <div className="overlay" style={{ zIndex: 70 }} onClick={onClose}>
      <form className="dialog" role="alertdialog" aria-label={title} onClick={(e) => e.stopPropagation()} onSubmit={go}>
        <h2>{title}</h2>
        {text && <p>{text}</p>}
        <label className="field">{label}
          <textarea className="adm-textarea" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} autoFocus />
        </label>
        <ErrorBox>{err}</ErrorBox>
        <div className="row gap10">
          <button type="button" className="btn btn-outline grow" onClick={onClose}>ביטול</button>
          <button className={`btn grow ${danger ? 'btn-danger' : 'btn-primary'}`} disabled={busy}>{busy ? 'רגע…' : confirmLabel}</button>
        </div>
      </form>
    </div>
  );
}
