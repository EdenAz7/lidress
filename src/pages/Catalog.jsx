import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { BottomNav, ListingCard, Loader, ErrorBox, Empty, Sheet } from '../components/ui.jsx';
import { fetchListings } from '../lib/api.js';
import { supabase, errorText } from '../lib/supabase.js';
import { CATEGORIES, SIZES, CITIES, todayIL, addDays } from '../lib/format.js';

const EMPTY = { sizes: [], city: '', min: '', max: '', start: '', end: '' };

export default function Catalog() {
  const [params, setParams] = useSearchParams();
  const cat = params.get('cat') || '';
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [f, setF] = useState(EMPTY);
  const [draft, setDraft] = useState(EMPTY);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState(null);
  const [err, setErr] = useState('');

  const active = (f.sizes.length ? 1 : 0) + (f.city ? 1 : 0) + (f.min || f.max ? 1 : 0) + (f.start ? 1 : 0);

  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    let alive = true;
    setItems(null); setErr('');
    (async () => {
      let ids;
      if (f.start && f.end) {
        const { data, error } = await supabase.rpc('available_listing_ids', { p_start: f.start, p_end: f.end });
        if (error) throw error;
        ids = data.map((r) => (typeof r === 'string' ? r : r.available_listing_ids));
      }
      return fetchListings({ category: cat, sizes: f.sizes, city: f.city, min: f.min, max: f.max, q: query, ids });
    })().then((d) => alive && setItems(d)).catch((e) => alive && setErr(errorText(e)));
    return () => { alive = false; };
  }, [cat, f, query]);

  const pickCat = (c) => setParams(c ? { cat: c } : {});
  const toggleSize = (s) => setDraft({ ...draft, sizes: draft.sizes.includes(s) ? draft.sizes.filter((x) => x !== s) : [...draft.sizes, s] });
  const minStart = addDays(todayIL(), 2);
  const dateErr = draft.start && draft.end && draft.end < draft.start ? 'תאריך ההחזרה לפני תאריך האירוע.' : '';
  const priceErr = draft.min && draft.max && Number(draft.max) < Number(draft.min) ? 'המחיר המקסימלי נמוך מהמינימלי.' : '';

  return (
    <>
      <header className="catbar">
        <div className="row gap8">
          <label className="searchbox">
            <Icon name="search" size={20} />
            <input type="search" aria-label="חיפוש" placeholder="חיפוש שמלה, צבע או מותג" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <button type="button" className="round-btn" aria-label={`סינון${active ? `, ${active} פעילים` : ''}`} onClick={() => { setDraft(f); setOpen(true); }}>
            <Icon name="filter" />
            {active > 0 && <span className="dot-count">{active}</span>}
          </button>
        </div>
        <div className="chips-row" role="tablist" aria-label="סוג אירוע">
          {['', ...CATEGORIES].map((c) => (
            <button key={c || 'all'} type="button" role="tab" aria-selected={cat === c} className={`pill ${cat === c ? 'on' : ''}`} onClick={() => pickCat(c)}>
              {c || 'הכל'}
            </button>
          ))}
        </div>
      </header>
      <main className="page pad stack12">
        <ErrorBox>{err}</ErrorBox>
        {!items && !err && <Loader />}
        {items && <p className="muted small">{items.length} שמלות</p>}
        {items && items.length === 0 && (
          <Empty icon="search" title="לא מצאנו שמלות" text="אפשר לנסות סינון רחב יותר."
            action={<button className="btn btn-primary" onClick={() => { setF(EMPTY); setQ(''); pickCat(''); }}>איפוס הסינון</button>} />
        )}
        <div className="grid2 gap-cards">
          {items?.map((l) => <ListingCard key={l.id} l={l} />)}
        </div>
      </main>
      <BottomNav />

      <Sheet open={open} title="סינון" onClose={() => setOpen(false)}
        footer={<>
          <button type="button" className="btn btn-outline" onClick={() => setDraft(EMPTY)}>איפוס</button>
          <button type="button" className="btn btn-primary grow" disabled={!!dateErr || !!priceErr || (draft.start && !draft.end)}
            onClick={() => { setF(draft); setOpen(false); }}>הצגת תוצאות</button>
        </>}>
        <fieldset className="fs">
          <legend>מידה</legend>
          <div className="wrap8">
            {SIZES.map((s) => (
              <button key={s} type="button" aria-pressed={draft.sizes.includes(s)} className={`pill sq ${draft.sizes.includes(s) ? 'on' : ''}`} onClick={() => toggleSize(s)}>{s}</button>
            ))}
          </div>
        </fieldset>
        <fieldset className="fs">
          <legend>תאריכי האירוע</legend>
          <div className="grid2 gap10">
            <label className="field">מתאריך<input type="date" min={minStart} value={draft.start} onChange={(e) => setDraft({ ...draft, start: e.target.value })} /></label>
            <label className="field">עד תאריך<input type="date" min={draft.start || minStart} value={draft.end} onChange={(e) => setDraft({ ...draft, end: e.target.value })} /></label>
          </div>
          <ErrorBox>{dateErr}</ErrorBox>
        </fieldset>
        <fieldset className="fs">
          <legend>מחיר לאירוע (₪)</legend>
          <div className="grid2 gap10">
            <label className="field">מ-<input inputMode="numeric" value={draft.min} onChange={(e) => setDraft({ ...draft, min: e.target.value.replace(/\D/g, '') })} /></label>
            <label className="field">עד<input inputMode="numeric" value={draft.max} onChange={(e) => setDraft({ ...draft, max: e.target.value.replace(/\D/g, '') })} /></label>
          </div>
          <ErrorBox>{priceErr}</ErrorBox>
        </fieldset>
        <label className="field">עיר
          <select value={draft.city} onChange={(e) => setDraft({ ...draft, city: e.target.value })}>
            <option value="">כל הערים</option>
            {CITIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
      </Sheet>
    </>
  );
}
