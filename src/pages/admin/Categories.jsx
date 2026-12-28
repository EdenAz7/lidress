import { useCallback, useEffect, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import { Chip, Confirm, ErrorBox } from '../../components/ui.jsx';
import { supabase, errorText } from '../../lib/supabase.js';
import { reloadCategories } from '../../lib/categories.js';
import { Head, ListState } from './kit.jsx';

const HOME = 5;   // how many the home page shows
const BLANK = { name: '', name_en: '', name_fr: '' };

function Names({ v, onChange }) {
  const f = (k) => ({ className: 'adm-input', maxLength: 30, value: v[k] || '', onChange: (e) => onChange({ ...v, [k]: e.target.value }) });
  return (
    <div className="type-names">
      <label className="field">שם<input {...f('name')} required minLength={2} /></label>
      <label className="field">באנגלית<input {...f('name_en')} dir="ltr" /></label>
      <label className="field">בצרפתית<input {...f('name_fr')} dir="ltr" /></label>
    </div>
  );
}

// One type. The names wait for "שמירה"; everything else happens at once.
function Type({ c, first, last, busy, home, onMove, onSave, onDelete }) {
  const [v, setV] = useState(c);
  useEffect(() => { setV(c); }, [c.name, c.name_en, c.name_fr]); // eslint-disable-line
  const changed = ['name', 'name_en', 'name_fr'].some((k) => (v[k] || '').trim() !== (c[k] || ''));
  return (
    <li className={`adm-card type-row${c.active ? '' : ' off'}`}>
      <div className="type-move">
        <button type="button" disabled={busy || first} aria-label={`הזזת ${c.name} למעלה`} onClick={() => onMove(-1)}><span style={{ transform: 'rotate(180deg)', display: 'inline-flex' }}><Icon name="down" size={18} /></span></button>
        <button type="button" disabled={busy || last} aria-label={`הזזת ${c.name} למטה`} onClick={() => onMove(1)}><Icon name="down" size={18} /></button>
      </div>
      <form className="stack10 minw0" onSubmit={(e) => { e.preventDefault(); onSave(c, v); }}>
        <div className="row gap8 wrap">
          <strong>{c.name}</strong>
          {c.active ? <Chip tone="ok">מוצג</Chip> : <Chip>מוסתר</Chip>}
          {home && <Chip tone="brand">בעמוד הבית</Chip>}
          <span className="muted small">{c.dresses === 1 ? 'שמלה אחת' : `${c.dresses} שמלות`}</span>
        </div>
        <Names v={v} onChange={setV} />
        {(!v.name_en || !v.name_fr) && <span className="muted small">בלי תרגום מופיע השם בעברית.</span>}
        <div className="row gap10 wrap">
          <button className="btn btn-primary btn-sm" disabled={busy || !changed}>שמירת השמות</button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => onSave(c, { ...c, active: !c.active })}>{c.active ? 'הסתרה' : 'הצגה באתר'}</button>
          {!c.base && c.dresses === 0 && <button type="button" className="btn-link muted small" disabled={busy} onClick={onDelete}>מחיקה</button>}
        </div>
      </form>
    </li>
  );
}

export default function Categories() {
  const [rows, setRows] = useState(null);
  const [add, setAdd] = useState(null);
  const [del, setDel] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_categories');
    if (error) setErr(errorText(error)); else setRows(data);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function run(fn, args, said) {
    setBusy(true); setErr(''); setOk('');
    const { error } = await supabase.rpc(fn, args);
    if (error) setErr(errorText(error)); else { setOk(said); reloadCategories(); }
    await load();
    setBusy(false);
    return !error;
  }
  const save = (c, v) => run('admin_save_category', { p_key: c?.key ?? null, p_name: v.name, p_name_en: v.name_en || null, p_name_fr: v.name_fr || null, p_active: v.active ?? true },
    !c ? `״${v.name.trim()}״ נוסף לאתר.` : c.active === v.active ? 'השמות נשמרו.' : v.active ? `״${c.name}״ מוצג עכשיו באתר.` : `״${c.name}״ מוסתר. השמלות מהסוג הזה נשארות בקטלוג.`);
  function move(i, by) {
    const keys = rows.map((c) => c.key);
    [keys[i], keys[i + by]] = [keys[i + by], keys[i]];
    run('admin_order_categories', { p_keys: keys }, 'הסדר נשמר.');
  }

  const home = new Set((rows || []).filter((c) => c.active).slice(0, HOME).map((c) => c.key));
  return (
    <>
      <Head title="סוגי אירוע" text={`הרשימה שמופיעה בחיפוש, בטופס הפרסום ובעמוד הבית. עמוד הבית מציג את ${HOME} הראשונים.`}>
        {!add && <button type="button" className="btn btn-primary btn-sm" onClick={() => { setAdd(BLANK); setOk(''); setErr(''); }}>הוספת סוג אירוע</button>}
      </Head>
      {rows && <ErrorBox>{err}</ErrorBox>}
      {ok && <p className="okbox" role="status">{ok}</p>}
      {add && (
        <form className="adm-card stack12" onSubmit={async (e) => { e.preventDefault(); if (await save(null, add)) setAdd(null); }}>
          <h2>סוג אירוע חדש</h2>
          <Names v={add} onChange={setAdd} />
          <div className="row gap10">
            <button className="btn btn-primary btn-sm" disabled={busy || add.name.trim().length < 2}>הוספה</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAdd(null)}>ביטול</button>
          </div>
        </form>
      )}
      <ListState loading={!rows && !err} error={!rows && err} onRetry={() => { setErr(''); load(); }} />
      {rows && (
        <ul className="type-list">
          {rows.map((c, i) => (
            <Type key={c.key} c={c} first={i === 0} last={i === rows.length - 1} busy={busy} home={home.has(c.key)}
              onMove={(by) => move(i, by)} onSave={save} onDelete={() => setDel(c)} />
          ))}
        </ul>
      )}
      <p className="muted small">הסתרה מורידה את הסוג מהחיפוש ומטופס הפרסום, והשמלות עצמן נשארות. ארבעת הסוגים הראשונים קשורים לעמודים של האתר בגוגל, לכן אפשר לשנות להם שם או להסתיר, אבל לא למחוק.</p>
      <Confirm open={!!del} busy={busy} title={`למחוק את ״${del?.name}״?`} text="אין שמלות מהסוג הזה. אפשר יהיה להוסיף אותו שוב." confirmLabel="מחיקה"
        onCancel={() => setDel(null)} onConfirm={async () => { await run('admin_delete_category', { p_key: del.key }, 'סוג האירוע נמחק.'); setDel(null); }} />
    </>
  );
}
