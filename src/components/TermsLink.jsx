import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Sheet } from './ui.jsx';
import { TermsText } from '../pages/Static.jsx';
import { t } from '../lib/i18n.js';

// A link to the terms inside a form: opens them in a sheet over the page, so nothing she filled in is lost.
// The open sheet is a step in the browser history, so the phone's back button closes it and not the form.
export default function TermsLink({ children }) {
  const nav = useNavigate();
  const loc = useLocation();
  const open = !!loc.state?.terms;
  const link = useRef(null);
  const wasOpen = useRef(false);
  const close = () => nav(-1);

  useEffect(() => {
    if (!open) {
      if (wasOpen.current) link.current?.focus({ preventScroll: true });
      wasOpen.current = false;
      return undefined;
    }
    wasOpen.current = true;
    const onKey = (e) => { if (e.key === 'Escape') nav(-1); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, nav]);

  function show(e) {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;   // a new tab or window, as in any link
    e.preventDefault();
    nav(loc.pathname + loc.search, { state: { ...loc.state, terms: true } });
  }

  return (
    <>
      <Link to="/terms" ref={link} onClick={show}>{children}</Link>
      {/* outside the form's label, where a tap would also tick the box */}
      {open && createPortal(
        <Sheet open title={t("תנאי שימוש ופרטיות")} onClose={close}
          footer={<button type="button" className="btn btn-primary grow" autoFocus onClick={close}>{t("סגירה")}</button>}>
          <div className="stack14 body"><TermsText /></div>
        </Sheet>, document.body)}
    </>
  );
}
