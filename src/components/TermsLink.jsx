import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Sheet } from './ui.jsx';
import { TermsText } from '../pages/Static.jsx';
import { t } from '../lib/i18n.js';

// A link to the terms inside a form: opens them in a sheet over the page, so nothing she filled in is lost.
// The open sheet is a step in the browser history, so the phone's back button closes it and not the form.
// part="privacy" opens it on the privacy policy. The sheet is drawn by the link that opened it, as a form may have two.
export default function TermsLink({ children, part = 'terms' }) {
  const nav = useNavigate();
  const loc = useLocation();
  const open = loc.state?.terms === part;
  useEffect(() => { if (open && part !== 'terms') document.querySelector(`.sheet #${part}`)?.scrollIntoView({ block: 'start' }); }, [open, part]);
  const close = () => nav(-1);

  function show(e) {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;   // a new tab or window, as in any link
    e.preventDefault();
    nav(loc.pathname + loc.search, { state: { ...loc.state, terms: part } });
  }

  return (
    <>
      <Link to={part === 'terms' ? '/terms' : `/terms#${part}`} onClick={show}>{children}</Link>
      {/* outside the form's label, where a tap would also tick the box */}
      {open && createPortal(
        <Sheet open title={t("תנאי שימוש ופרטיות")} onClose={close}
          footer={<button type="button" className="btn btn-primary grow" autoFocus onClick={close}>{t("סגירה")}</button>}>
          <div className="stack14 body"><TermsText /></div>
        </Sheet>, document.body)}
    </>
  );
}
