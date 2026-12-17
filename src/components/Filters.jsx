import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Icon from './Icon.jsx';
import { ErrorBox, Sheet } from './ui.jsx';
import { fetchListings } from '../lib/api.js';
import { supabase } from '../lib/supabase.js';
import { CATEGORIES, SIZES, CITIES, COLORS, LENGTHS, SLEEVES, CONDITIONS, MODEL_HEIGHT, CLEANING_FREE_DAYS, todayIL, addDays } from '../lib/format.js';

// The same filters in the catalog and in Swipe: everything the owner fills in when she publishes.
// They live in the page address, so "back" keeps them and a filtered link can be shared.
const LIST_KEYS = ['sizes', 'colors'];
const KEYS = ['q', 'cat', 'sizes', 'colors', 'city', 'min', 'max', 'start', 'end', 'length', 'sleeve', 'condition', 'modest', 'cleaning', 'height', 'sort'];
export const EMPTY_FILTERS = { sizes: [], colors: [], city: '', min: '', max: '', start: '', end: '', length: '', sleeve: '', condition: '', modest: '', cleaning: '', height: '' };

function readParams(params) {
  const f = {};
  for (const k of KEYS) {
    const v = params.get(k) || '';
    f[k] = LIST_KEYS.includes(k) ? (v ? v.split(',') : []) : v;
  }
  return f;
}
function toParams(f) {
  const out = {};
  for (const k of KEYS) {
    const v = f[k];
    if (Array.isArray(v) ? v.length : v) out[k] = Array.isArray(v) ? v.join(',') : v;
  }
  return out;
}

export function useFilters() {
  const [params, setParams] = useSearchParams();
  const f = useMemo(() => readParams(params), [params]);
  const update = (patch) => setParams(toParams({ ...f, ...patch }), { replace: true });
  const reset = () => setParams({}, { replace: true });
  const active = (f.sizes.length ? 1 : 0) + (f.colors.length ? 1 : 0) + (f.city ? 1 : 0) + (f.min || f.max ? 1 : 0) + (f.start ? 1 : 0)
    + (f.length ? 1 : 0) + (f.sleeve ? 1 : 0) + (f.condition ? 1 : 0) + (f.modest ? 1 : 0) + (f.cleaning ? 1 : 0) + (f.height ? 1 : 0);
  return { f, update, reset, active, key: params.toString() };
}

// Loads one page of dresses that match the filters.
export async function fetchFiltered(f, { page = 0, limit, excludeOwner } = {}) {
  let ids;
  if (f.start && f.end) {
    const { data, error } = await supabase.rpc('available_listing_ids', { p_start: f.start, p_end: f.end });
    if (error) throw error;
    ids = data.map((r) => (typeof r === 'string' ? r : r.available_listing_ids));
  }
  return fetchListings({
    category: f.cat, sizes: f.sizes, colors: f.colors, city: f.city, min: f.min, max: f.max, q: f.q, ids,
    length: f.length, sleeve: f.sleeve, condition: f.condition, modest: !!f.modest, cleaning: f.cleaning, height: f.height,
    sort: f.sort || 'new', page, limit, excludeOwner,
  });
}

// Small removable chips that show which filters are on.
export function ActiveFilters({ f, update }) {
  const chips = [];
  const add = (show, label, patch) => show && chips.push([label, patch]);
  add(f.sizes.length, `מידה ${f.sizes.join(', ')}`, { sizes: [] });
  add(f.colors.length, f.colors.join(', '), { colors: [] });
  add(f.city, f.city, { city: '' });
  add(f.min || f.max, `${f.min || 0}–${f.max || '∞'} ₪`, { min: '', max: '' });
  add(f.start, 'פנויה בתאריכים', { start: '', end: '' });
  add(f.length, f.length, { length: '' });
  add(f.sleeve, `שרוול ${f.sleeve}`, { sleeve: '' });
  add(f.condition, f.condition, { condition: '' });
  add(f.modest, 'צנוע', { modest: '' });
  add(f.cleaning, f.cleaning === 'included' ? 'ניקוי כלול' : 'ניקוי עליי', { cleaning: '' });
  add(f.height, `צולמה על גובה ${f.height}±5`, { height: '' });
  if (!chips.length) return null;
  return (
    <div className="wrap8">
      {chips.map(([label, patch]) => (
        <button key={label} type="button" className="fchip" aria-label={`הסרת הסינון ${label}`} onClick={() => update(patch)}>{label} <Icon name="close" size={14} /></button>
      ))}
    </div>
  );
}

export function FilterButton({ active, onClick }) {
  return (
    <button type="button" className="round-btn" aria-label={`סינון${active ? `, ${active} פעילים` : ''}`} onClick={onClick}>
      <Icon name="filter" />
      {active > 0 && <span className="dot-count">{active}</span>}
    </button>
  );
}

// The filter sheet. showCategory adds the event-type choice (Swipe has no category chips row).
export function FilterSheet({ open, onClose, f, onApply, showCategory = false }) {
  const [d, setD] = useState({ ...EMPTY_FILTERS, ...f });
  useEffect(() => { if (open) setD({ ...EMPTY_FILTERS, ...f }); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (k, v) => setD({ ...d, [k]: d[k].includes(v) ? d[k].filter((x) => x !== v) : [...d[k], v] });
  const minStart = addDays(todayIL(), 2);
  const dateErr = d.start && d.end && d.end < d.start ? 'תאריך ההחזרה לפני תאריך האירוע.' : '';
  const priceErr = d.min && d.max && Number(d.max) < Number(d.min) ? 'המחיר המקסימלי נמוך מהמינימלי.' : '';
  const h = Number(d.height);
  const heightErr = d.height && (h < MODEL_HEIGHT.min || h > MODEL_HEIGHT.max) ? `גובה בס״מ, בין ${MODEL_HEIGHT.min} ל-${MODEL_HEIGHT.max}.` : '';

  return (
    <Sheet open={open} title="סינון" onClose={onClose}
      footer={<>
        <button type="button" className="btn btn-outline" onClick={() => setD({ ...EMPTY_FILTERS, cat: showCategory ? '' : d.cat })}>איפוס</button>
        <button type="button" className="btn btn-primary grow" disabled={!!dateErr || !!priceErr || !!heightErr || (d.start && !d.end)}
          onClick={() => { onApply(d); onClose(); }}>הצגת תוצאות</button>
      </>}>
      {showCategory && (
        <fieldset className="fs">
          <legend>סוג אירוע</legend>
          <div className="wrap8">
            {['', ...CATEGORIES].map((c) => (
              <button key={c || 'all'} type="button" aria-pressed={(d.cat || '') === c} className={`pill ${(d.cat || '') === c ? 'on' : ''}`} onClick={() => setD({ ...d, cat: c })}>{c || 'הכל'}</button>
            ))}
          </div>
        </fieldset>
      )}
      <fieldset className="fs">
        <legend>מידה</legend>
        <div className="wrap8">
          {SIZES.map((s) => (
            <button key={s} type="button" aria-pressed={d.sizes.includes(s)} className={`pill sq ${d.sizes.includes(s) ? 'on' : ''}`} onClick={() => toggle('sizes', s)}>{s}</button>
          ))}
        </div>
      </fieldset>
      <fieldset className="fs">
        <legend>תאריכי האירוע</legend>
        <div className="grid2 gap10">
          <label className="field">מתאריך<input type="date" min={minStart} value={d.start} onChange={(e) => setD({ ...d, start: e.target.value })} /></label>
          <label className="field">עד תאריך<input type="date" min={d.start || minStart} value={d.end} onChange={(e) => setD({ ...d, end: e.target.value })} /></label>
        </div>
        <ErrorBox>{dateErr}</ErrorBox>
      </fieldset>
      <fieldset className="fs">
        <legend>מחיר לאירוע (₪)</legend>
        <div className="grid2 gap10">
          <label className="field">מ-<input inputMode="numeric" value={d.min} onChange={(e) => setD({ ...d, min: e.target.value.replace(/\D/g, '') })} /></label>
          <label className="field">עד<input inputMode="numeric" value={d.max} onChange={(e) => setD({ ...d, max: e.target.value.replace(/\D/g, '') })} /></label>
        </div>
        <ErrorBox>{priceErr}</ErrorBox>
      </fieldset>
      <fieldset className="fs">
        <legend>ניקוי</legend>
        <div className="wrap8">
          {[['', 'הכל'], ['included', 'ניקוי כלול במחיר'], ['renter', `אני מנקה (+${CLEANING_FREE_DAYS} ימים חינם)`]].map(([v, t]) => (
            <button key={v || 'all'} type="button" aria-pressed={d.cleaning === v} className={`pill ${d.cleaning === v ? 'on' : ''}`} onClick={() => setD({ ...d, cleaning: v })}>{t}</button>
          ))}
        </div>
      </fieldset>
      <fieldset className="fs">
        <legend>אורך</legend>
        <div className="wrap8">
          {['', ...LENGTHS].map((v) => (
            <button key={v || 'all'} type="button" aria-pressed={d.length === v} className={`pill ${d.length === v ? 'on' : ''}`} onClick={() => setD({ ...d, length: v })}>{v || 'הכל'}</button>
          ))}
        </div>
      </fieldset>
      <label className="check"><input type="checkbox" checked={!!d.modest} onChange={(e) => setD({ ...d, modest: e.target.checked ? '1' : '' })} /><span>רק שמלות בסגנון צנוע</span></label>
      <fieldset className="fs">
        <legend>צבע</legend>
        <div className="wrap8">
          {COLORS.map((c) => (
            <button key={c} type="button" aria-pressed={d.colors.includes(c)} className={`pill ${d.colors.includes(c) ? 'on' : ''}`} onClick={() => toggle('colors', c)}>{c}</button>
          ))}
        </div>
      </fieldset>
      <fieldset className="fs">
        <legend>הגובה שלי</legend>
        <label className="field">
          <span className="hint">נראה שמלות שצולמו על אישה בגובה דומה (5 ס״מ לכל כיוון), כדי לדמיין איך השמלה תיפול עלייך.</span>
          <span className="money"><input inputMode="numeric" placeholder="למשל 165" value={d.height} onChange={(e) => setD({ ...d, height: e.target.value.replace(/\D/g, '').slice(0, 3) })} /><span>ס״מ</span></span>
        </label>
        <ErrorBox>{heightErr}</ErrorBox>
      </fieldset>
      <div className="grid2 gap10">
        <label className="field">שרוול
          <select value={d.sleeve} onChange={(e) => setD({ ...d, sleeve: e.target.value })}>
            <option value="">הכל</option>{SLEEVES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label className="field">מצב השמלה
          <select value={d.condition} onChange={(e) => setD({ ...d, condition: e.target.value })}>
            <option value="">הכל</option>{CONDITIONS.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
      </div>
      <label className="field">עיר לאיסוף
        <select value={d.city} onChange={(e) => setD({ ...d, city: e.target.value })}>
          <option value="">כל הערים</option>
          {CITIES.map((c) => <option key={c}>{c}</option>)}
        </select>
      </label>
    </Sheet>
  );
}
