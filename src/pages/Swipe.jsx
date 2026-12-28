import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { BottomNav, Loader, ErrorBox, Empty } from '../components/ui.jsx';
import { useFilters, fetchFiltered, ActiveFilters, FilterButton, FilterSheet } from '../components/Filters.jsx';
import { errorText } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { useFavActions } from '../lib/favorites.jsx';
import { ils, imgUrl, sizeLabel } from '../lib/format.js';
import { t } from '../lib/i18n.js';

const KEY = 'lidress.skipped';
const BATCH = 80;
const HOW = t("החליקי שמאלה, לכיוון הלב, כדי לשמור, וימינה כדי לדלג. אפשר גם בכפתורים.");
const readSkipped = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };

const photoOf = (l) => { const im = l?.listing_images?.slice().sort((a, b) => a.position - b.position)[0]; return im ? imgUrl(im.url) : null; };

// The photo of a dress. Until it is here, a turning circle in its place.
function Photo({ src }) {
  const [ready, setReady] = useState(false);
  const here = () => setReady(true);
  return (
    <div className="deck-photo">
      <img src={src} alt="" draggable="false" ref={(el) => { if (el?.complete) here(); }} onLoad={here} onError={here} />
      {!ready && <Loader text={t("נטען…")} />}
    </div>
  );
}

export default function Swipe() {
  const { user, ready } = useAuth();
  const { ids: favIds, toggle, loaded } = useFavActions();
  const nav = useNavigate();
  const [deck, setDeck] = useState(null);
  const [i, setI] = useState(0);
  const [msg, setMsg] = useState(HOW);
  const [err, setErr] = useState('');
  const [dx, setDx] = useState(0);
  const [round, setRound] = useState(0);        // the batch is over: look for more
  const [open, setOpen] = useState(false);
  const [wait, setWait] = useState(false);      // "start over" was pressed: the circle shows at once
  const drag = useRef(null);
  const passed = useRef([]);                    // skipped in this visit, also when the device keeps nothing
  const all = useRef([]);                       // everything the last search brought, also what she already passed
  const favs = useRef(favIds);                  // as they are now, also for an answer that arrives later
  favs.current = favIds;
  const { f, update, reset, active, key } = useFilters();

  useEffect(() => {
    setDeck(null); setI(0); setErr('');
    if (!ready || (user && !loaded)) return undefined;   // first know what she already saved
    let alive = true;
    const skipped = new Set([...readSkipped(), ...passed.current]);
    (async () => {
      // page after page, until there is something she hasn't seen
      const seen = [];
      for (let page = 0; ; page++) {
        const d = await fetchFiltered(f, { excludeOwner: user?.id, limit: BATCH, page });
        seen.push(...d);
        const left = d.filter((l) => !skipped.has(l.id) && !favs.current.has(l.id));
        if (left.length || d.length < BATCH) return [left, seen];
      }
    })().then(([left, seen]) => { if (alive) { all.current = seen; setDeck(left); } }).catch((e) => alive && setErr(errorText(e)));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, user?.id, loaded, key, round]);

  const card = deck?.[i];
  const over = deck?.length > 0 && i >= deck.length;
  useEffect(() => { if (over) setRound((n) => n + 1); }, [over]);

  // The next photos are brought ahead of time: those of the dresses to come, or at the end those of "start over".
  useEffect(() => {
    if (!deck) return;
    (card ? deck.slice(i + 1, i + 4) : again().slice(0, 3)).map(photoOf).filter(Boolean).forEach((src) => { new Image().src = src; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deck, i]);

  // The next dress comes at once, and the server is told meanwhile. If it didn't work the dress comes back at the end.
  async function save() {
    if (!card) return;
    if (!user) { nav('/login?next=/swipe'); return; }
    setMsg(t("נשמר במועדפים")); setErr(''); setI(i + 1); setDx(0);
    if (favIds.has(card.id) || await toggle(card.id)) return;
    setMsg(''); setErr(t("השמלה לא נשמרה. בדקי את האינטרנט, והיא תופיע שוב בהמשך."));
    setDeck((d) => d && [...d, card]);
  }
  function skip() {
    if (!card) return;
    passed.current.push(card.id);
    try { localStorage.setItem(KEY, JSON.stringify([...readSkipped(), card.id].slice(-500))); } catch { /* private mode */ }
    setMsg(t("דילגת. מה ששמרת נשאר במועדפים.")); setErr(''); setI(i + 1); setDx(0);
  }
  // The dresses are already here. The circle stays for a moment, so that she sees that the press was taken.
  // What she saved stays in the favorites.
  const again = () => all.current.filter((l) => !favIds.has(l.id));
  function restart() {
    try { localStorage.removeItem(KEY); } catch { /* private mode */ }
    passed.current = [];
    setMsg(HOW); setErr(''); setDeck(again()); setI(0); setDx(0);
    setWait(true); setTimeout(() => setWait(false), 400);
  }

  const onDown = (e) => { drag.current = { x: e.clientX, moved: false }; e.currentTarget.setPointerCapture?.(e.pointerId); };
  const onMove = (e) => { if (!drag.current) return; const d = e.clientX - drag.current.x; if (Math.abs(d) > 6) drag.current.moved = true; setDx(d); };
  const onUp = () => {
    if (!drag.current) return;
    const moved = drag.current.moved;
    drag.current = null;
    if (dx < -110) save(); else if (dx > 110) skip(); else { setDx(0); if (!moved && card) nav(`/d/${card.id}`); }
  };

  const img = photoOf(card);

  return (
    <>
      <header className="topbar plain">
        <h1 className="topbar-title">{t("גילוי שמלות")}</h1>
        <div className="topbar-end"><FilterButton active={active} onClick={() => setOpen(true)} /></div>
      </header>
      <main className="page pad swipe-page">
        {active > 0 && <div className="swipe-filters"><ActiveFilters f={f} update={update} /></div>}
        <ErrorBox>{err}</ErrorBox>
        {(!deck || over || wait) && !err && (
          <div className="deck">
            <div className="deck-back2" aria-hidden="true" />
            <div className="deck-back1" aria-hidden="true" />
            <div className="deck-wait"><Loader text={t("נטען…")} /></div>
          </div>
        )}
        {deck && card && !wait && (
          <>
            <div className="deck">
              <div className="deck-back2" aria-hidden="true" />
              <div className="deck-back1" aria-hidden="true" />
              <div className="deck-card" style={{ transform: `translateX(${dx}px) rotate(${dx / 22}deg)` }}
                onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => { drag.current = null; setDx(0); }}
                role="group" aria-label={t("{0}, {1} לאירוע, {2}", [card.title, ils(card.price_event), sizeLabel(card)])}>
                {img ? <Photo key={card.id} src={img} /> : <div className="noimg"><Icon name="dress" size={48} /></div>}
                {dx < -40 && <span className="stamp stamp-save">{t("שמירה")}</span>}
                {dx > 40 && <span className="stamp stamp-skip">{t("דילוג")}</span>}
                <div className="deck-info">
                  <strong>{card.title}</strong>
                  <span><b>{ils(card.price_event)}</b> {t("לאירוע ·")} {sizeLabel(card)} · {card.city}</span>
                  {card.cleaning === 'included' && <span className="clean-badge">{t("המחיר כולל ניקוי")}</span>}
                </div>
              </div>
            </div>
            <div className="swipe-actions">
              <button type="button" className="sw-btn sw-skip" aria-label={t("דילוג")} onClick={skip}><Icon name="close" size={28} /></button>
              <button type="button" className="sw-btn sw-save" aria-label={t("שמירה במועדפים")} onClick={save}><Icon name="heart" size={32} fill="currentColor" width={1.5} /></button>
            </div>
            <p className="muted small center" role="status">{msg}</p>
          </>
        )}
        {deck && !card && !over && (
          <Empty icon="cards" title={active ? t("אין עוד שמלות בסינון הזה") : t("עברת על כל השמלות")} text={t("אפשר לראות את מה ששמרת, להרחיב את הסינון או לחפש בקטלוג.")}
            action={<div className="stack10 center-col">
              <Link to="/favorites" className="btn btn-primary">{t("למועדפים")}</Link>
              {active > 0 && <button type="button" className="btn btn-outline" onClick={reset}>{t("ביטול הסינון")}</button>}
              {again().length > 0 && <button type="button" className="btn-link" onClick={restart}>{t("להתחיל מחדש")}</button>}
            </div>} />
        )}
      </main>
      <BottomNav />
      <FilterSheet open={open} onClose={() => setOpen(false)} f={f} onApply={update} showCategory />
    </>
  );
}
