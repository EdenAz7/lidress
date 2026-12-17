import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { BottomNav, Loader, ErrorBox, Empty } from '../components/ui.jsx';
import { useFilters, fetchFiltered, ActiveFilters, FilterButton, FilterSheet } from '../components/Filters.jsx';
import { errorText } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { useFavActions } from '../lib/favorites.jsx';
import { ils, imgUrl, sizeLabel } from '../lib/format.js';

const KEY = 'lidress.skipped';
const readSkipped = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };

export default function Swipe() {
  const { user } = useAuth();
  const { ids: favIds, toggle } = useFavActions();
  const nav = useNavigate();
  const [deck, setDeck] = useState(null);
  const [i, setI] = useState(0);
  const [msg, setMsg] = useState('החליקי שמאלה, לכיוון הלב, כדי לשמור, וימינה כדי לדלג. אפשר גם בכפתורים.');
  const [err, setErr] = useState('');
  const [dx, setDx] = useState(0);
  const [open, setOpen] = useState(false);
  const drag = useRef(null);
  const { f, update, reset, active, key } = useFilters();

  useEffect(() => {
    const skipped = new Set(readSkipped());
    setDeck(null); setI(0); setErr('');
    fetchFiltered(f, { excludeOwner: user?.id, limit: 80 })
      .then((d) => setDeck(d.filter((l) => !skipped.has(l.id) && !favIds.has(l.id))))
      .catch((e) => setErr(errorText(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, key]);

  const card = deck?.[i];

  async function save() {
    if (!card) return;
    if (!user) { nav('/login?next=/swipe'); return; }
    if (!favIds.has(card.id)) await toggle(card.id);
    setMsg('נשמר במועדפים'); setI(i + 1); setDx(0);
  }
  function skip() {
    if (!card) return;
    localStorage.setItem(KEY, JSON.stringify([...readSkipped(), card.id].slice(-500)));
    setMsg('דילגת. מה ששמרת נשאר במועדפים.'); setI(i + 1); setDx(0);
  }
  function restart() { localStorage.removeItem(KEY); window.location.reload(); }

  const onDown = (e) => { drag.current = { x: e.clientX, moved: false }; e.currentTarget.setPointerCapture?.(e.pointerId); };
  const onMove = (e) => { if (!drag.current) return; const d = e.clientX - drag.current.x; if (Math.abs(d) > 6) drag.current.moved = true; setDx(d); };
  const onUp = () => {
    if (!drag.current) return;
    const moved = drag.current.moved;
    drag.current = null;
    if (dx < -110) save(); else if (dx > 110) skip(); else { setDx(0); if (!moved && card) nav(`/d/${card.id}`); }
  };

  const img = card?.listing_images?.slice().sort((a, b) => a.position - b.position)[0]?.url;

  return (
    <>
      <header className="topbar plain">
        <h1 className="topbar-title">גילוי שמלות</h1>
        <div className="topbar-end"><FilterButton active={active} onClick={() => setOpen(true)} /></div>
      </header>
      <main className="page pad swipe-page">
        {active > 0 && <div className="swipe-filters"><ActiveFilters f={f} update={update} /></div>}
        <ErrorBox>{err}</ErrorBox>
        {!deck && !err && <Loader />}
        {deck && card && (
          <>
            <div className="deck">
              <div className="deck-back2" aria-hidden="true" />
              <div className="deck-back1" aria-hidden="true" />
              <div className="deck-card" style={{ transform: `translateX(${dx}px) rotate(${dx / 22}deg)` }}
                onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => { drag.current = null; setDx(0); }}
                role="group" aria-label={`${card.title}, ${ils(card.price_event)} לאירוע, ${sizeLabel(card)}`}>
                {img ? <img src={imgUrl(img)} alt="" draggable="false" /> : <div className="noimg"><Icon name="dress" size={48} /></div>}
                {dx < -40 && <span className="stamp stamp-save">שמירה</span>}
                {dx > 40 && <span className="stamp stamp-skip">דילוג</span>}
                <div className="deck-info">
                  <strong>{card.title}</strong>
                  <span><b>{ils(card.price_event)}</b> לאירוע · {sizeLabel(card)} · {card.city}</span>
                  {card.cleaning === 'included' && <span className="clean-badge">המחיר כולל ניקוי</span>}
                </div>
              </div>
            </div>
            <div className="swipe-actions">
              <button type="button" className="sw-btn sw-skip" aria-label="דילוג" onClick={skip}><Icon name="close" size={28} /></button>
              <button type="button" className="sw-btn sw-save" aria-label="שמירה במועדפים" onClick={save}><Icon name="heart" size={32} fill="currentColor" width={1.5} /></button>
            </div>
            <p className="muted small center" role="status">{msg}</p>
          </>
        )}
        {deck && !card && (
          <Empty icon="cards" title={active ? 'אין עוד שמלות בסינון הזה' : 'עברת על כל השמלות'} text="אפשר לראות את מה ששמרת, להרחיב את הסינון או לחפש בקטלוג."
            action={<div className="stack10 center-col">
              <Link to="/favorites" className="btn btn-primary">למועדפים</Link>
              {active > 0 && <button type="button" className="btn btn-outline" onClick={reset}>ביטול הסינון</button>}
              <button type="button" className="btn-link" onClick={restart}>להתחיל מחדש</button>
            </div>} />
        )}
      </main>
      <BottomNav />
      <FilterSheet open={open} onClose={() => setOpen(false)} f={f} onApply={update} showCategory />
    </>
  );
}
