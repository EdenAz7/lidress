import { useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { dir, t } from '../lib/i18n.js';

// The photos of a dress, side by side. On a phone she swipes. With a mouse there is nothing to swipe with, so on a
// computer there are arrows, the arrow keys work too, and the label says which photo is shown.
// photos: [{ key, src, alt }]. children: what stands over the photos (back, share, heart).
export default function Gallery({ photos, className = '', children }) {
  const track = useRef(null);
  const target = useRef(null);      // where an arrow is taking us: a second click counts from there, not from the middle of the way
  const [shown, setShown] = useState(0);
  const n = photos.length;
  const at = Math.min(shown, Math.max(n - 1, 0));

  function go(i) {
    if (i < 0 || i >= n) return;
    const el = track.current;
    target.current = i;
    setShown(i);
    // Measured on the screen, so it is right in both directions of reading. How it moves is in the CSS (scroll-behavior).
    el.scrollBy({ left: el.children[i].getBoundingClientRect().left - el.getBoundingClientRect().left });
  }
  function onScroll() {
    const el = track.current;
    const pos = Math.abs(el.scrollLeft) / (el.clientWidth || 1);
    if (target.current !== null && Math.abs(pos - target.current) > 0.02) return;   // still on the way
    target.current = null;
    setShown(Math.round(pos));
  }
  const byHand = () => { target.current = null; };
  function onKeyDown(e) {
    if (n < 2 || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault();
    go(at + ((e.key === 'ArrowLeft') === (dir === 'rtl') ? 1 : -1));
  }

  return (
    <div className={`gallery ${className}`} onKeyDown={onKeyDown}>
      <div className="gallery-track" ref={track} tabIndex={n > 1 ? 0 : undefined} role="group" aria-label={t("תמונות")}
        onScroll={onScroll} onWheel={byHand} onTouchStart={byHand}>
        {n ? photos.map((p) => <img key={p.key} src={p.src} alt={p.alt} />)
          : <div className="noimg tall"><Icon name="dress" size={56} /></div>}
      </div>
      {children}
      {n > 1 && (
        <>
          {/* aria-disabled and not disabled: at the last photo the focus stays, so the keyboard still works */}
          <button type="button" className="gallery-arrow prev" aria-label={t("לתמונה הקודמת")} aria-disabled={at === 0} onClick={() => go(at - 1)}><Icon name="back" size={24} /></button>
          <button type="button" className="gallery-arrow next" aria-label={t("לתמונה הבאה")} aria-disabled={at === n - 1} onClick={() => go(at + 1)}><Icon name="forward" size={24} /></button>
          <span className="gallery-count by-swipe">{n} {t("תמונות · החליקי לצפייה")}</span>
          <span className="gallery-count by-arrows" role="status">{t("תמונה {0} מתוך {1}", [at + 1, n])}</span>
        </>
      )}
    </div>
  );
}
