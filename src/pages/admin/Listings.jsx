import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Chip, ErrorBox } from '../../components/ui.jsx';
import { supabase, errorText } from '../../lib/supabase.js';
import { CITIES, COLORS, CONDITIONS, LENGTHS, LISTING_STATUS, MAX_SIZES, MODEL_HEIGHT, SIZES, SLEEVES, coverOf, dressLateFee, ils, imgUrl, sizeLabel, sizesOf } from '../../lib/format.js';
import { useCategories } from '../../lib/categories.js';
import { ACTION_LABEL, PAGE, REPORT_REASONS, REPORT_STATUS, fmtDate, fmtDateTime } from '../../lib/admin.js';
import { Head, SearchBox, Seg, Pager, ListState, Drawer, ReasonDialog, rowProps, useRole } from './kit.jsx';

const FIELDS = 'id, title, description, category, size, sizes, color, length, sleeve, modest, brand, condition, model_height, bust, waist, hips, dress_value, promo_ok, promo_at, promo_off_at, status, hidden_at, hidden_reason, fix_at, fix_reason, fixed_at, is_sample, price_event, price_extra_day, deposit, cleaning, city, area_note, min_days, max_days, created_at, owner_id, listing_images(url, thumb_url, position), owner:profiles!listings_owner_id_fkey(first_name, city)';

function ListingStatus({ l }) {
  if (l.hidden_at) return <Chip tone="err">מוסתרת ע״י הצוות</Chip>;
  if (l.fix_at) return <Chip tone="warn">מחכה לתיקון</Chip>;
  if (l.is_sample) return <Chip tone="warn">דוגמה</Chip>;
  return <Chip tone={LISTING_STATUS[l.status]?.tone}>{LISTING_STATUS[l.status]?.label}</Chip>;
}

// The fields the team may correct, as the form keeps them. The rest (price, deposit, days, photos) only the owner changes.
const TEXTS = ['title', 'description', 'category', 'color', 'length', 'sleeve', 'brand', 'condition', 'city', 'area_note'];
const NUMBERS = ['model_height', 'bust', 'waist', 'hips'];
const formOf = (l) => ({ ...Object.fromEntries([...TEXTS, ...NUMBERS].map((k) => [k, l[k] ?? ''])), modest: !!l.modest, sizes: sizesOf(l) });

function EditForm({ l, onCancel, onSaved }) {
  const was = formOf(l);
  const [f, setF] = useState(was);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const types = useCategories().filter((c) => c.active || c.key === l.category);
  const inp = (k) => ({ value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value }) });
  const num = (k) => ({ inputMode: 'numeric', value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value.replace(/\D/g, '').slice(0, 3) }) });
  const options = (list, now) => [...list, ...(now && !list.includes(now) ? [now] : [])].map((x) => <option key={x} value={x}>{x}</option>);

  async function save(e) {
    e.preventDefault();
    if (f.title.trim().length < 2) return setErr('חסר שם לשמלה.');
    if (!f.sizes.length) return setErr('צריך לבחור לפחות מידה אחת.');
    if (['bust', 'waist', 'hips'].some((k) => f[k] !== '' && (f[k] < 40 || f[k] > 200))) return setErr('היקף בס״מ, בין 40 ל-200.');
    if (f.model_height !== '' && (f.model_height < MODEL_HEIGHT.min || f.model_height > MODEL_HEIGHT.max)) return setErr(`גובה בס״מ, בין ${MODEL_HEIGHT.min} ל-${MODEL_HEIGHT.max}.`);
    const changes = {};
    for (const k of Object.keys(f)) {
      const v = typeof f[k] === 'string' ? f[k].trim() : f[k];
      if (JSON.stringify(v) === JSON.stringify(was[k])) continue;
      changes[k] = NUMBERS.includes(k) ? (v === '' ? null : Number(v)) : v === '' && !['title', 'description', 'color'].includes(k) ? null : v;
    }
    if (!Object.keys(changes).length) return setErr('עוד לא השתנה שום פרט.');
    if (reason.trim().length < 3) return setErr('צריך לכתוב מה תוקן ולמה.');
    setBusy(true); setErr('');
    const { error } = await supabase.rpc('admin_edit_listing', { p_listing: l.id, p_changes: changes, p_reason: reason.trim() });
    setBusy(false);
    if (error) setErr(errorText(error)); else onSaved();
  }

  return (
    <form className="edit-grid" onSubmit={save}>
      <p className="adm-note full">כאן מתקנים את התיאור של השמלה. מחיר, פיקדון, ימי השכרה, ניקוי ותמונות רק המשכירה משנה. אם צריך לתקן אותם, מחזירים לה את השמלה לתיקון.</p>
      <label className="field full">שם השמלה<input {...inp('title')} maxLength={80} /></label>
      <label className="field full">תיאור<textarea rows={4} {...inp('description')} maxLength={1500} /></label>
      <label className="field">סוג אירוע<select {...inp('category')}>{types.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}</select></label>
      <label className="field">צבע<input {...inp('color')} maxLength={30} list="adm-colors" /></label>
      <datalist id="adm-colors">{COLORS.map((c) => <option key={c} value={c} />)}</datalist>
      <label className="field">אורך<select {...inp('length')}><option value="">לא צוין</option>{options(LENGTHS, was.length)}</select></label>
      <label className="field">שרוול<select {...inp('sleeve')}><option value="">לא צוין</option>{options(SLEEVES, was.sleeve)}</select></label>
      <label className="field">מצב<select {...inp('condition')}>{options(CONDITIONS, was.condition)}</select></label>
      <label className="field">מותג<input {...inp('brand')} maxLength={40} /></label>
      <fieldset className="field plain-fs full">
        <legend>מידות (עד {MAX_SIZES})</legend>
        <div className="row wrap gap8">
          {SIZES.map((s) => {
            const on = f.sizes.includes(s);
            return <button key={s} type="button" aria-pressed={on} className={`pill sq ${on ? 'on' : ''}`} disabled={!on && f.sizes.length >= MAX_SIZES}
              onClick={() => setF({ ...f, sizes: on ? f.sizes.filter((x) => x !== s) : SIZES.filter((x) => x === s || f.sizes.includes(x)) })}>{s}</button>;
          })}
        </div>
      </fieldset>
      <label className="field">חזה בס״מ<input {...num('bust')} /></label>
      <label className="field">מותן בס״מ<input {...num('waist')} /></label>
      <label className="field">ירכיים בס״מ<input {...num('hips')} /></label>
      <label className="field">גובה המצולמת בס״מ<input {...num('model_height')} /></label>
      <label className="field">עיר לאיסוף<select {...inp('city')}>{options(CITIES, was.city)}</select></label>
      <label className="field">אזור או שכונה<input {...inp('area_note')} maxLength={40} /></label>
      <label className="check full"><input type="checkbox" checked={f.modest} onChange={(e) => setF({ ...f, modest: e.target.checked })} /><span>מתאימה לסגנון צנוע</span></label>
      <label className="field full">מה תוקן ולמה (נשלח למשכירה בהתראה ונשמר ביומן)<textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} /></label>
      {err && <div className="full"><ErrorBox>{err}</ErrorBox></div>}
      <div className="row gap10 full">
        <button className="btn btn-primary btn-sm" disabled={busy}>{busy ? 'רגע…' : 'שמירת התיקון'}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>ביטול</button>
      </div>
    </form>
  );
}

export function ListingDrawer({ id, onClose, onChanged }) {
  const [l, setL] = useState(null);
  const [reports, setReports] = useState([]);
  const [history, setHistory] = useState([]);
  const [editing, setEditing] = useState(false);
  const [askFix, setAskFix] = useState(false);
  const types = useCategories();
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const [deleted, setDeleted] = useState(null);
  const role = useRole();

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('listings').select(FIELDS).eq('id', id).maybeSingle();
    if (error || !data) return setErr(error ? errorText(error) : 'השמלה לא נמצאה');
    setL(data);
    const { data: r } = await supabase.from('reports').select('id, reason, details, status, created_at').eq('target_type', 'listing').eq('target_id', id).order('created_at', { ascending: false });
    setReports(r || []);
    const { data: h } = await supabase.rpc('admin_listing_history', { p_listing: id });
    setHistory(h || []);
  }, [id]);
  useEffect(() => { load(); }, [load]);

  async function toggle(reason) {
    const { error } = await supabase.rpc('admin_set_listing_hidden', { p_listing: id, p_hide: !l.hidden_at, p_reason: reason });
    if (error) return errorText(error);
    await load(); onChanged?.();
    return '';
  }

  async function toggleFix(reason) {
    const { error } = await supabase.rpc('admin_set_listing_fix', { p_listing: id, p_return: !l.fix_at, p_reason: reason });
    if (error) return errorText(error);
    await load(); onChanged?.();
    return '';
  }

  // Permanent: the dress and its photos are gone. Past rentals keep their own copy of the terms.
  async function remove(reason) {
    const { data, error } = await supabase.rpc('admin_delete_listing', { p_listing: id, p_reason: reason });
    if (error) return errorText(error);
    const photos = (data?.photos || []).filter((p) => p && !/^https?:/.test(p));
    if (photos.length) await supabase.storage.from('listing-images').remove(photos);
    setDeleted({ title: l.title, cancelled: data?.cancelled || 0 });
    onChanged?.();
    return '';
  }

  if (deleted) {
    return (
      <Drawer title="השמלה נמחקה" onClose={onClose}>
        <p className="okbox" role="status">״{deleted.title}״ נמחקה לצמיתות. בעלת השמלה קיבלה הודעה ומייל עם הסיבה.
          {deleted.cancelled > 0 && ` ${deleted.cancelled} בקשות פתוחות בוטלו, והשוכרות קיבלו הודעה.`}</p>
      </Drawer>
    );
  }

  if (l && editing) {
    return (
      <Drawer title={`עריכה: ${l.title}`} onClose={onClose}>
        <EditForm l={l} onCancel={() => setEditing(false)} onSaved={() => { setEditing(false); load(); onChanged?.(); }} />
      </Drawer>
    );
  }

  const typeOf = (key) => types.find((c) => c.key === key)?.name || key;
  const imgs = (l?.listing_images || []).slice().sort((a, b) => a.position - b.position);
  return (
    <Drawer title={l?.title || 'שמלה'} onClose={onClose}
      footer={l && (
        <>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => setEditing(true)}>עריכת הפרטים</button>
          {(l.fix_at || (!l.hidden_at && ['active', 'paused'].includes(l.status))) && <button type="button" className="btn btn-sm btn-outline" onClick={() => setAskFix(true)}>{l.fix_at ? 'ביטול ההחזרה לתיקון' : 'החזרה לתיקון'}</button>}
          <button type="button" className={`btn btn-sm ${l.hidden_at ? 'btn-primary' : 'btn-danger'}`} onClick={() => setAsk(true)}>{l.hidden_at ? 'החזרה לקטלוג' : 'הסתרת השמלה'}</button>
          <Link to={`/d/${l.id}`} className="btn btn-sm btn-ghost" target="_blank" rel="noreferrer">לעמוד השמלה באתר</Link>
          {role === 'manager' && <button type="button" className="btn btn-sm btn-danger" onClick={() => setAskDelete(true)}>מחיקה לצמיתות</button>}
        </>
      )}>
      {err && <p className="errbox">{err}</p>}
      {l && (
        <>
          <ListingStatus l={l} />
          {l.hidden_at && <p className="errbox">הוסתרה ב-{fmtDateTime(l.hidden_at)}: {l.hidden_reason}</p>}
          {l.fix_at && <p className="warnbox">הוחזרה לתיקון ב-{fmtDateTime(l.fix_at)}: {l.fix_reason}<br />היא תחזור לקטלוג כשהמשכירה תפרסם אותה מחדש.</p>}
          {l.fixed_at && !l.fix_at && <p className="okbox">המשכירה תיקנה ופרסמה מחדש ב-{fmtDateTime(l.fixed_at)}.</p>}
          {imgs.length > 0 && <div className="imgs">{imgs.map((im) => <img key={im.url} src={imgUrl(im.url)} alt="" />)}</div>}
          <dl className="dl">
            <dt>משכירה</dt><dd>{l.owner?.first_name} · {l.owner?.city}</dd>
            <dt>מחיר</dt><dd>{ils(l.price_event)} לאירוע · יום נוסף {ils(l.price_extra_day)} · יום איחור {ils(dressLateFee(l))} · פיקדון {ils(l.deposit)}{l.dress_value ? ` · שווי לפי המשכירה ${ils(l.dress_value)}` : ''}</dd>
            <dt>פרסום התמונות ברשתות</dt><dd>{l.promo_ok ? `מותר מ-${fmtDateTime(l.promo_at)}` : l.promo_off_at ? `אסור, ההסכמה בוטלה ב-${fmtDateTime(l.promo_off_at)}` : 'אסור, אין הסכמה'}</dd>
            <dt>פרטים</dt><dd>{[typeOf(l.category), sizeLabel(l), l.color, l.length, l.sleeve && `שרוול ${l.sleeve}`, l.modest && 'צנועה', l.brand, l.condition].filter(Boolean).join(' · ')}</dd>
            {(l.bust || l.waist || l.hips || l.model_height) && <><dt>היקפים</dt><dd>{[l.bust && `חזה ${l.bust}`, l.waist && `מותן ${l.waist}`, l.hips && `ירכיים ${l.hips}`, l.model_height && `גובה המצולמת ${l.model_height}`].filter(Boolean).join(' · ')}</dd></>}
            <dt>איסוף</dt><dd>{l.city}{l.area_note ? ` (${l.area_note})` : ''} · {l.cleaning === 'included' ? 'ניקוי כלול' : 'השוכרת מנקה'}{l.min_days ? ` · לפחות ${l.min_days} ימי עסקים` : ''}{l.max_days ? ` · עד ${l.max_days} ימי עסקים` : ''}</dd>
            <dt>פורסמה</dt><dd>{fmtDateTime(l.created_at)}</dd>
          </dl>
          {l.description && <p className="body small">{l.description}</p>}
          <h3 className="sec-title">דיווחים ({reports.length})</h3>
          {reports.length === 0 && <p className="muted small">אין דיווחים.</p>}
          {reports.map((r) => (
            <div key={r.id} className="stack2 small">
              <div className="row gap8"><Chip tone={REPORT_STATUS[r.status].tone}>{REPORT_STATUS[r.status].label}</Chip><strong>{REPORT_REASONS[r.reason]}</strong><span className="muted">{fmtDate(r.created_at)}</span></div>
              {r.details && <span className="muted">{r.details}</span>}
              <Link to={`/admin/reports?id=${r.id}`}>לטיפול בדיווח</Link>
            </div>
          ))}
          {history.length > 0 && (
            <>
              <h3 className="sec-title">מה הצוות עשה</h3>
              <ul className="timeline">
                {history.map((h) => <li key={h.at + h.action}><span className="when">{fmtDateTime(h.at)} · {h.who}</span>{ACTION_LABEL[h.action] || h.action}{h.reason ? `: ${h.reason}` : ''}</li>)}
              </ul>
            </>
          )}
        </>
      )}
      <ReasonDialog open={askFix} onClose={() => setAskFix(false)} onSubmit={toggleFix}
        title={l?.fix_at ? 'לבטל את ההחזרה לתיקון?' : 'להחזיר את השמלה לתיקון?'}
        text={l?.fix_at ? 'השמלה תחזור למצב שהייתה בו לפני כן.' : 'השמלה תרד מהקטלוג, והמשכירה תקבל התראה ומייל עם מה שכותבים כאן. ברגע שהיא מתקנת ומפרסמת מחדש, השמלה חוזרת לקטלוג. הזמנות קיימות לא מתבטלות.'}
        label={l?.fix_at ? 'סיבה (נשמרת ביומן הפעולות)' : 'מה צריך לתקן? (נשלח למשכירה)'} confirmLabel={l?.fix_at ? 'ביטול ההחזרה' : 'החזרה לתיקון'} />
      <ReasonDialog open={ask} onClose={() => setAsk(false)} onSubmit={toggle} danger={!l?.hidden_at}
        title={l?.hidden_at ? 'להחזיר את השמלה לקטלוג?' : 'להסתיר את השמלה?'}
        text={l?.hidden_at ? 'השמלה תחזור להופיע בקטלוג אם היא פעילה.' : 'השמלה תיעלם מהקטלוג ולא ניתן יהיה להזמין אותה. הזמנות קיימות לא מתבטלות. המשכירה תראה את הסיבה בארון שלה.'}
        confirmLabel={l?.hidden_at ? 'החזרה' : 'הסתרה'} />
      <ReasonDialog open={askDelete} onClose={() => setAskDelete(false)} onSubmit={remove} danger
        title="למחוק את השמלה לצמיתות?"
        text="השמלה והתמונות שלה יימחקו ואי אפשר לשחזר אותן. אם יש לה הזמנה מאושרת או ששולמה, המחיקה לא תתבצע עד שההזמנה נסגרת. בקשות פתוחות יבוטלו. הסיבה תישלח לבעלת השמלה בהודעה ובמייל."
        label="סיבה (נשלחת לבעלת השמלה ונשמרת ביומן)" confirmLabel="מחיקה לצמיתות" />
    </Drawer>
  );
}

export default function Listings() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState(null);
  const [total, setTotal] = useState(0);
  const [err, setErr] = useState('');
  const openId = params.get('id');
  const types = useCategories();

  const load = useCallback(async () => {
    setErr('');
    let query = supabase.from('listings').select(FIELDS, { count: 'exact' }).order('created_at', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
    if (q) query = query.ilike('title', `%${q}%`);
    if (filter === 'active') query = query.eq('status', 'active').is('hidden_at', null).eq('is_sample', false);
    if (filter === 'hidden') query = query.not('hidden_at', 'is', null);
    if (['paused', 'draft', 'removed'].includes(filter)) query = query.eq('status', filter);
    if (filter === 'fix') query = query.not('fix_at', 'is', null);
    if (filter === 'fixed') query = query.not('fixed_at', 'is', null);
    if (filter === 'sample') query = query.eq('is_sample', true);
    const { data, error, count } = await query;
    if (error) { setErr(errorText(error)); setRows([]); return; }
    setRows(data); setTotal(count || 0);
  }, [q, filter, page]);
  useEffect(() => { load(); }, [load]);

  return (
    <>
      <Head title="שמלות" text="החזרה לתיקון מבקשת מהמשכירה לתקן ולפרסם מחדש. הסתרה מוציאה שמלה מהקטלוג בלי למחוק אותה. כל פעולה נרשמת ביומן.">
        <SearchBox value={q} onChange={(v) => { setQ(v); setPage(0); }} placeholder="חיפוש לפי שם השמלה" />
        <Seg label="סינון" value={filter} onChange={(v) => { setFilter(v); setPage(0); }}
          options={[['all', 'הכל'], ['active', 'פעילות'], ['fix', 'מחכות לתיקון'], ['fixed', 'תוקנו'], ['hidden', 'מוסתרות'], ['paused', 'מושהות'], ['draft', 'טיוטות'], ['sample', 'דוגמה']]} />
      </Head>
      <ListState loading={!rows} error={err} empty={rows?.length === 0} onRetry={load} emptyText="לא נמצאו שמלות" />
      {rows?.length > 0 && (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th></th><th>שמלה</th><th>משכירה</th><th>מחיר</th><th>עיר</th><th>פורסמה</th><th>סטטוס</th></tr></thead>
            <tbody>
              {rows.map((l) => {
                const img = coverOf(l);
                return (
                  <tr key={l.id} {...rowProps(() => setParams({ id: l.id }))}>
                    <td>{img ? <img className="tthumb" src={imgUrl(img)} alt="" /> : <span className="tthumb" style={{ display: 'block' }} />}</td>
                    <td><strong>{l.title}</strong><span className="sub">{types.find((c) => c.key === l.category)?.name || l.category} · {sizeLabel(l)}</span></td>
                    <td>{l.owner?.first_name}</td>
                    <td className="num">{ils(l.price_event)}</td>
                    <td>{l.city}</td>
                    <td className="nowrap">{fmtDate(l.created_at)}</td>
                    <td><ListingStatus l={l} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={page} total={total} onPage={setPage} />
      {openId && <ListingDrawer id={openId} onClose={() => setParams({})} onChanged={load} />}
    </>
  );
}
