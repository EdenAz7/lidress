import { useEffect, useRef, useState } from 'react';
import { measuring, readChoice, saveChoice } from '../lib/analytics.js';
import Icon from './Icon.jsx';
import { t } from '../lib/i18n.js';

const OPEN = 'lidress-cookies';

// Asked once on this device, before anything is measured. Both answers are one tap, and the site works the same.
// It shows only in the browser (after the first draw), so it is never part of the page files Google reads.
export default function CookieNotice() {
  const [show, setShow] = useState(false);
  const box = useRef(null);
  const back = useRef(null);   // the footer button that opened it again
  useEffect(() => {
    if (!measuring) return undefined;
    if (!readChoice()) setShow(true);
    const open = () => { back.current = document.activeElement; setShow(true); setTimeout(() => box.current?.focus()); };
    window.addEventListener(OPEN, open);
    return () => window.removeEventListener(OPEN, open);
  }, []);
  if (!show) return null;
  const answer = (yes) => { saveChoice(yes); setShow(false); back.current?.focus?.(); back.current = null; };
  return (
    <section className="cookies" aria-label={t('עוגיות')} ref={box} tabIndex={-1}>
      <p>{t('נשמח למדוד כמה נכנסות לאתר ובאילו שמלות צופות, בעזרת Google Analytics. השירות שומר עוגיות בדפדפן שלך, ורק אם תאשרי.')}</p>
      <div className="row gap10">
        <button type="button" className="btn btn-outline btn-sm grow" onClick={() => answer(false)}>{t('לא, תודה')}</button>
        <button type="button" className="btn btn-primary btn-sm grow" onClick={() => answer(true)}>{t('מאשרת')}</button>
      </div>
    </section>
  );
}

// In the footer, and at the bottom of the "under construction" pages: change the answer at any time.
export function CookieLink() {
  if (!measuring) return null;
  return <button type="button" className="sitefoot-btn" onClick={() => window.dispatchEvent(new Event(OPEN))}><Icon name="cookie" size={18} />{t('העדפות עוגיות')}</button>;
}
