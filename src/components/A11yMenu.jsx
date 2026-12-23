import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from './Icon.jsx';
import { dir, t } from '../lib/i18n.js';

// Accessibility menu: bigger text, high contrast, highlighted links, a plain font and no motion.
// The choices are kept on this device and applied as classes on <html>.
const KEY = 'lidress_a11y';
const OPTIONS = [
  ['contrast', 'ניגודיות גבוהה'],
  ['links', 'הדגשת קישורים וכפתורים'],
  ['font', 'גופן קריא'],
  ['still', 'עצירת אנימציות'],
  ['gray', 'גווני אפור'],
];
const SIZES = [1, 1.15, 1.3];

// The button can be dragged up, down and to the other side, so it never hides what she needs. Kept on this device.
const POS = 'lidress_a11y_pos';
function readPos() {
  try { const x = JSON.parse(localStorage.getItem(POS)); return x && x.b >= 0 && x.b <= 100 ? x : null; } catch { return null; }
}
const place = (x, y) => ({
  b: Math.round(Math.min(Math.max((window.innerHeight - y - 21) / window.innerHeight, 0.12), 0.84) * 1000) / 10,
  start: (x > window.innerWidth / 2) === (dir === 'rtl'),
});

function readPrefs() {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; }
}
export function applyA11y(p = readPrefs()) {
  const el = document.documentElement;
  OPTIONS.forEach(([k]) => el.classList.toggle(`a11y-${k}`, !!p[k]));
  el.style.setProperty('--a11y-zoom', String(SIZES[p.size || 0] || 1));
  el.classList.toggle('a11y-zoom', !!p.size);
}

export default function A11yMenu() {
  const [open, setOpen] = useState(false);
  const [p, setP] = useState(readPrefs);
  const panelRef = useRef(null);
  const btnRef = useRef(null);
  const [pos, setPos] = useState(readPos);
  const drag = useRef(null);

  useEffect(() => {
    applyA11y(p);
    try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* storage blocked */ }
  }, [p]);

  useEffect(() => {
    if (!open) return undefined;
    panelRef.current?.querySelector('button')?.focus();
    const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); btnRef.current?.focus(); } };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  function down(e) { if (e.button === 0) { drag.current = { x: e.clientX, y: e.clientY, moved: false }; e.currentTarget.setPointerCapture?.(e.pointerId); } }
  function move(e) {
    const d = drag.current;
    if (!d || d.done || (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8)) return;
    d.moved = true;
    d.pos = place(e.clientX, e.clientY);
    setPos(d.pos);
  }
  function up() {
    const d = drag.current;
    if (!d) return;
    if (!d.moved) { drag.current = null; return; }
    d.done = true;   // the click that follows a drag doesn't open the menu
    setTimeout(() => { drag.current = null; }, 0);
    try { localStorage.setItem(POS, JSON.stringify(d.pos)); } catch { /* storage blocked */ }
  }

  const active = OPTIONS.some(([k]) => p[k]) || p.size;
  return (
    <>
      <button ref={btnRef} type="button" className={`a11y-btn ${active ? 'on' : ''} ${pos?.start ? 'at-start' : ''}`} style={pos ? { bottom: `${pos.b}%` } : undefined}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-expanded={open} aria-controls="a11y-panel"
        aria-label={t('תפריט נגישות')} title={t('תפריט נגישות')} onClick={() => { if (!drag.current?.moved) setOpen(!open); }}>
        <Icon name="access" size={24} width={2} />
      </button>
      {open && (
        <section id="a11y-panel" ref={panelRef} className="a11y-panel" role="dialog" aria-label={t('תפריט נגישות')}>
          <div className="row between">
            <h2 className="h3">{t('נגישות')}</h2>
            <button type="button" className="icon-btn" aria-label={t('סגירה')} onClick={() => { setOpen(false); btnRef.current?.focus(); }}><Icon name="close" /></button>
          </div>
          <div className="a11y-size" role="group" aria-label={t('גודל טקסט')}>
            <span className="small">{t('גודל טקסט')}</span>
            <div className="row gap6">
              {SIZES.map((s, i) => (
                <button key={s} type="button" aria-pressed={(p.size || 0) === i} className={`a11y-chip ${(p.size || 0) === i ? 'on' : ''}`}
                  onClick={() => setP({ ...p, size: i })} style={{ fontSize: 13 + i * 3 }}>
                  {i === 0 ? t('רגיל') : i === 1 ? t('גדול') : t('גדול מאוד')}
                </button>
              ))}
            </div>
          </div>
          <div className="stack6">
            {OPTIONS.map(([k, label]) => (
              <button key={k} type="button" role="switch" aria-checked={!!p[k]} className={`a11y-row ${p[k] ? 'on' : ''}`} onClick={() => setP({ ...p, [k]: !p[k] })}>
                <span className="grow">{t(label)}</span>
                <span className="a11y-switch" aria-hidden="true" />
              </button>
            ))}
          </div>
          <p className="muted small">{t('הכפתור מסתיר משהו? אפשר לגרור אותו למקום אחר.')}</p>
          <div className="row between wrap gap8">
            <button type="button" className="btn-link small" onClick={() => { setP({}); setPos(null); try { localStorage.removeItem(POS); } catch { /* storage blocked */ } }}>{t('איפוס הגדרות')}</button>
            <Link to="/accessibility" className="link-strong small" onClick={() => setOpen(false)}>{t('הצהרת נגישות')}</Link>
          </div>
        </section>
      )}
    </>
  );
}
