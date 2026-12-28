import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Icon from './Icon.jsx';
import { ErrorBox, Sheet } from './ui.jsx';
import { fetchListings } from '../lib/api.js';
import { supabase } from '../lib/supabase.js';
import { SIZES, CITIES, COLORS, LENGTHS, SLEEVES, CONDITIONS, MODEL_HEIGHT, CLEANING_FREE_DAYS, todayIL, addDays, fmtDay } from '../lib/format.js';
import { typeName, useCategories } from '../lib/categories.js';
import { t } from '../lib/i18n.js';

// The same filters in the catalog and in Swipe: everything the owner fills in when she publishes.
// They live in the page address, so "back" keeps them and a filtered link can be shared.
// A list takes any number of values: a dress with one of them is shown. In the address they are joined with commas.
const LIST_KEYS = ['cat', 'sizes', 'colors', 'city', 'length', 'sleeve', 'condition', 'cleaning'];
const KEYS = ['q', 'cat', 'sizes', 'colors', 'city', 'min', 'max', 'start', 'end', 'length', 'sleeve', 'condition', 'modest', 'cleaning', 'height', 'sort'];
export const EMPTY_FILTERS = { cat: [], sizes: [], colors: [], city: [], min: '', max: '', start: '', end: '', length: [], sleeve: [], condition: [], modest: '', cleaning: [], height: '' };
const CLEANING = { included: t("ניקוי כלול במחיר"), renter: t("אני מנקה (+{0} ימים חינם)", [CLEANING_FREE_DAYS]) };

function readParams(params) {
  const f = {};
  for (const k of KEYS) {
    let v = params.get(k) || '';
    // the address can be typed or cut by hand: what isn't a number or a date is left out
    if (['min', 'max', 'height'].includes(k)) v = v.replace(/\D/g, '').slice(0, 5);
    if (['start', 'end'].includes(k) && !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v)) v = '';
    f[k] = LIST_KEYS.includes(k) ? [...new Set(v.split(',').filter(Boolean))] : v;
  }
  if (!f.start || !f.end || f.end < f.start) f.start = f.end = '';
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
  // the event type isn't counted: the catalog shows it in a row of its own
  const active = LIST_KEYS.filter((k) => k !== 'cat' && f[k].length).length
    + (f.min || f.max ? 1 : 0) + (f.start ? 1 : 0) + (f.modest ? 1 : 0) + (f.height ? 1 : 0);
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

// Adds the value to the list, or takes it out.
const toggled = (list, v) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

// Small removable chips that show which filters are on: one for each chosen value.
export function ActiveFilters({ f, update }) {
  const chips = [];
  const add = (show, label, patch) => show && chips.push([label, patch]);
  const each = (k, label) => f[k].forEach((v) => chips.push([label(v), { [k]: toggled(f[k], v) }]));
  each('sizes', (v) => (/^[\dA-Z]+$/.test(v) ? t("מידה {0}", [v]) : t(v)));
  each('colors', (v) => t(v));
  each('city', (v) => v);
  add(f.min || f.max, `${f.min || 0}–${f.max || '∞'} ₪`, { min: '', max: '' });
  add(f.start, t("פנויה בתאריכים"), { start: '', end: '' });
  each('length', (v) => t(v));
  each('sleeve', (v) => t("שרוול {0}", [t(v)]));
  each('condition', (v) => t(v));
  add(f.modest, t("צנוע"), { modest: '' });
  each('cleaning', (v) => (v === 'included' ? t("ניקוי כלול") : t("ניקוי עליי")));
  add(f.height, t("צולמה על גובה {0}±5", [f.height]), { height: '' });
  if (!chips.length) return null;
  return (
    <div className="wrap8">
      {chips.map(([label, patch]) => (
        <button key={label} type="button" className="fchip" aria-label={t("הסרת הסינון {0}", [label])} onClick={() => update(patch)}>{label} <Icon name="close" size={14} /></button>
      ))}
    </div>
  );
}

export function FilterButton({ active, onClick }) {
  return (
    <button type="button" className="round-btn" aria-label={t("סינון{0}", [active ? `, ${active} פעילים` : ''])} onClick={onClick}>
      <Icon name="filter" />
      {active > 0 && <span className="dot-count">{active}</span>}
    </button>
  );
}

// A row of choices, any number of them. withAll adds "all", which is on while nothing is chosen and clears the row.
export function Choices({ options, value, onChange, withAll, label = t, className = 'wrap8', square, ...rest }) {
  const pill = (key, on, text, onClick) => (
    <button key={key} type="button" aria-pressed={on} className={`pill ${square ? 'sq ' : ''}${on ? 'on' : ''}`} onClick={onClick}>{text}</button>
  );
  return (
    <div className={className} {...rest}>
      {withAll && pill('all', !value.length, t("הכל"), () => onChange([]))}
      {options.map((v) => pill(v, value.includes(v), label(v), () => onChange(toggled(value, v))))}
    </div>
  );
}

// "קרית" finds "קריית", "תקוה" finds "תקווה", and a hyphen is like a space.
const plain = (s) => s.replace(/יי/g, 'י').replace(/וו/g, 'ו').replace(/[-־"'׳״\s]+/g, ' ').trim();

// The list of cities is long, so it opens on a tap and has a search of its own. The chosen ones come first,
// in the order they had when it was opened, so that a row never moves under the finger.
function CityPicker({ value, onChange }) {
  const [order, setOrder] = useState(null);      // null = closed
  const [q, setQ] = useState('');
  const id = useId();
  const box = useRef(null);
  useEffect(() => { if (order) box.current?.scrollIntoView({ block: 'nearest' }); }, [order]);
  const shown = order?.filter((c) => plain(c).includes(plain(q))) || [];
  return (
    <fieldset className="fs" ref={box}>
      <legend>{t("עיר לאיסוף")}</legend>
      <button type="button" className="pick" aria-expanded={!!order} aria-controls={id}
        onClick={() => { setQ(''); setOrder(order ? null : [...value, ...CITIES.filter((c) => !value.includes(c))]); }}>
        <span className="grow">{value.length ? value.join(', ') : t("כל הערים")}</span><Icon name="down" size={20} />
      </button>
      {order && (
        <div className="pick-box" id={id}>
          <label className="searchbox">
            <Icon name="search" size={18} />
            <input type="search" aria-label={t("חיפוש עיר")} placeholder={t("חיפוש עיר")} value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <div className="pick-list">
            {shown.map((c) => (
              <label key={c} className="check"><input type="checkbox" checked={value.includes(c)} onChange={() => onChange(toggled(value, c))} /><span>{c}</span></label>
            ))}
            {!shown.length && <p className="muted small" role="status">{t("לא מצאנו עיר בשם הזה.")}</p>}
          </div>
          {value.length > 0 && <button type="button" className="btn-link" onClick={() => onChange([])}>{t("חזרה לכל הערים")}</button>}
        </div>
      )}
    </fieldset>
  );
}

// The filter sheet. showCategory adds the event-type choice (Swipe has no category chips row).
export function FilterSheet({ open, onClose, f, onApply, showCategory = false }) {
  const [d, setD] = useState({ ...EMPTY_FILTERS, ...f });
  const types = useCategories().filter((c) => c.active).map((c) => c.key);
  useEffect(() => { if (open) setD({ ...EMPTY_FILTERS, ...f }); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = (k) => ({ value: d[k], onChange: (v) => setD({ ...d, [k]: v }) });
  const minStart = todayIL();
  const dateErr = d.start && d.end && d.end < d.start ? t("תאריך ההחזרה לפני תאריך האירוע.")
    : d.start && d.start < minStart ? t("אפשר להזמין החל מ-{0}.", [fmtDay(minStart)]) : '';
  const priceErr = d.min && d.max && Number(d.max) < Number(d.min) ? t("המחיר המקסימלי נמוך מהמינימלי.") : '';
  const h = Number(d.height);
  const heightErr = d.height && (h < MODEL_HEIGHT.min || h > MODEL_HEIGHT.max) ? t("גובה בס״מ, בין {0} ל-{1}.", [MODEL_HEIGHT.min, MODEL_HEIGHT.max]) : '';

  return (
    <Sheet open={open} title={t("סינון")} onClose={onClose}
      footer={<>
        <button type="button" className="btn btn-outline" onClick={() => setD({ ...EMPTY_FILTERS, cat: showCategory ? [] : d.cat })}>{t("איפוס")}</button>
        <button type="button" className="btn btn-primary grow" disabled={!!dateErr || !!priceErr || !!heightErr || !d.start !== !d.end}
          onClick={() => { onApply(d); onClose(); }}>{t("הצגת תוצאות")}</button>
      </>}>
      <p className="hint" style={{ margin: 0 }}>{t("אפשר לבחור כמה אפשרויות יחד.")}</p>
      {showCategory && (
        <fieldset className="fs">
          <legend>{t("סוג אירוע")}</legend>
          <Choices options={types} label={typeName} {...list('cat')} withAll />
        </fieldset>
      )}
      <fieldset className="fs">
        <legend>{t("מידה")}</legend>
        <Choices options={SIZES} {...list('sizes')} square />
      </fieldset>
      <fieldset className="fs">
        <legend>{t("תאריכי האירוע")}</legend>
        <div className="grid2 gap10">
          <label className="field">{t("מתאריך")}<input type="date" min={minStart} value={d.start} onChange={(e) => setD({ ...d, start: e.target.value, end: d.end || e.target.value })} /></label>
          <label className="field">{t("עד תאריך")}<input type="date" min={d.start || minStart} value={d.end} onChange={(e) => setD({ ...d, end: e.target.value, start: d.start || e.target.value })} /></label>
        </div>
        <ErrorBox>{dateErr}</ErrorBox>
      </fieldset>
      <fieldset className="fs">
        <legend>{t("מחיר לאירוע (₪)")}</legend>
        <div className="grid2 gap10">
          <label className="field">{t("מ-")}<input inputMode="numeric" value={d.min} onChange={(e) => setD({ ...d, min: e.target.value.replace(/\D/g, '') })} /></label>
          <label className="field">{t("עד")}<input inputMode="numeric" value={d.max} onChange={(e) => setD({ ...d, max: e.target.value.replace(/\D/g, '') })} /></label>
        </div>
        <ErrorBox>{priceErr}</ErrorBox>
      </fieldset>
      <fieldset className="fs">
        <legend>{t("ניקוי")}</legend>
        <Choices options={Object.keys(CLEANING)} {...list('cleaning')} label={(v) => CLEANING[v]} withAll />
      </fieldset>
      <fieldset className="fs">
        <legend>{t("אורך")}</legend>
        <Choices options={LENGTHS} {...list('length')} withAll />
      </fieldset>
      <label className="check"><input type="checkbox" checked={!!d.modest} onChange={(e) => setD({ ...d, modest: e.target.checked ? '1' : '' })} /><span>{t("רק שמלות בסגנון צנוע")}</span></label>
      <fieldset className="fs">
        <legend>{t("צבע")}</legend>
        <Choices options={COLORS} {...list('colors')} />
      </fieldset>
      <fieldset className="fs">
        <legend>{t("הגובה שלי")}</legend>
        <label className="field">
          <span className="hint">{t("נראה שמלות שצולמו על אישה בגובה דומה (5 ס״מ לכל כיוון), כדי לדמיין איך השמלה תיפול עלייך.")}</span>
          <span className="money"><input inputMode="numeric" placeholder={t("למשל 165")} value={d.height} onChange={(e) => setD({ ...d, height: e.target.value.replace(/\D/g, '').slice(0, 3) })} /><span>{t("ס״מ")}</span></span>
        </label>
        <ErrorBox>{heightErr}</ErrorBox>
      </fieldset>
      <fieldset className="fs">
        <legend>{t("שרוול")}</legend>
        <Choices options={SLEEVES} {...list('sleeve')} withAll />
      </fieldset>
      <fieldset className="fs">
        <legend>{t("מצב השמלה")}</legend>
        <Choices options={CONDITIONS} {...list('condition')} withAll />
      </fieldset>
      <CityPicker {...list('city')} />
    </Sheet>
  );
}
