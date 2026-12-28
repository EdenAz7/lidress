import { useEffect, useState } from 'react';
import { Chip, ErrorBox } from '../../components/ui.jsx';
import { supabase, errorText } from '../../lib/supabase.js';
import { Head } from './kit.jsx';
import { BANNER_SIZE, todayIL } from '../../lib/format.js';
import { useCategories } from '../../lib/categories.js';
import { fmtDate } from '../../lib/admin.js';

const LANGS = [['en', 'אנגלית'], ['fr', 'צרפתית']];
const EMPTY = { url: '', title: '', button: '', link: '/catalog', en: {}, fr: {}, from: '', to: '' };

// What the home page shows today, by the saved banner and its days.
function state(b) {
  const today = todayIL();
  if (!b.url) return { tone: 'muted', label: 'מוצג הבאנר המקורי' };
  if (b.from && b.from > today) return { tone: 'warn', label: `יתחיל ב-${fmtDate(b.from)}` };
  if (b.to && b.to < today) return { tone: 'muted', label: `הסתיים ב-${fmtDate(b.to)}. מוצג הבאנר המקורי` };
  return { tone: 'ok', label: b.to ? `מוצג עכשיו, עד ${fmtDate(b.to)} כולל` : 'מוצג עכשיו' };
}

// Home banner: picture, headline and button. One fixed size for every banner.
export default function Content() {
  const [b, setB] = useState(null);
  const [saved, setSaved] = useState(null);
  const types = useCategories();
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [warn, setWarn] = useState('');
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase.rpc('admin_banner').then(({ data, error }) => {
      if (error) return setErr(errorText(error));
      const now = Object.fromEntries(Object.entries(EMPTY).map(([k, v]) => [k, data?.[k] || v]));
      setB(now); setSaved(now); setPreview(now.url);
    });
  }, []);

  function pick(f) {
    setErr(''); setWarn(''); setOk('');
    if (!f) return;
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) return setErr('צריך קובץ JPG, PNG או WEBP.');
    if (f.size > 2 * 1024 * 1024) return setErr('הקובץ גדול מ-2MB. כדאי לשמור אותו כ-JPG באיכות 80%.');
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => {
      const ratio = img.width / img.height;
      if (img.width < BANNER_SIZE.w * 0.75 || Math.abs(ratio - BANNER_SIZE.w / BANNER_SIZE.h) > 0.25) {
        setWarn(`התמונה בגודל ${img.width}×${img.height}. המידה המומלצת היא ${BANNER_SIZE.w}×${BANNER_SIZE.h}, ולכן חלקים ממנה ייחתכו או שהיא תיראה מטושטשת.`);
      }
    };
    img.src = url;
    setFile(f); setPreview(url);
    // our own copy: a phone may not let the site read the chosen file again by the time it is saved
    f.arrayBuffer().then((data) => setFile(new File([data], f.name, { type: f.type })), () => { setFile(null); setPreview(b.url); setErr('המכשיר לא נתן לקרוא את התמונה. אפשר לבחור אותה שוב.'); });
  }

  async function save(e) {
    e.preventDefault();
    setErr(''); setOk('');
    if (b.from && b.to && b.to < b.from) return setErr('תאריך הסיום לפני תאריך ההתחלה.');
    setBusy(true);
    try {
      let url = b.url;
      if (file) {
        const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
        const path = `banner/${Date.now()}.${ext}`;
        const up = await supabase.storage.from('site-assets').upload(path, file, { contentType: file.type, upsert: false });
        if (up.error) throw up.error;
        url = supabase.storage.from('site-assets').getPublicUrl(path).data.publicUrl;
      }
      // the days first, so a banner for next week isn't shown for a moment today
      const days = await supabase.rpc('admin_set_banner_dates', { p_from: b.from || null, p_to: b.to || null });
      if (days.error) throw days.error;
      const { error } = await supabase.rpc('admin_set_banner', { p_url: url || null, p_title: b.title, p_button: b.button, p_link: b.link || null });
      if (error) throw error;
      const tr = await supabase.rpc('admin_set_banner_texts', { p_en: b.en, p_fr: b.fr });
      if (tr.error) throw tr.error;
      const now = { ...b, url };
      setB(now); setSaved(now); setFile(null);
      const today = todayIL();
      setOk(!url ? 'נשמר. בלי תמונה מוצג הבאנר המקורי.' : b.from > today ? `נשמר. הבאנר יופיע בעמוד הבית מ-${fmtDate(b.from)}.`
        : b.to && b.to < today ? 'נשמר, אבל תאריך הסיום כבר עבר ולכן מוצג הבאנר המקורי.' : 'הבאנר עודכן. הוא מופיע עכשיו בעמוד הבית.');
    } catch (e2) { setErr(errorText(e2)); }
    setBusy(false);
  }

  async function reset() {
    setBusy(true); setErr(''); setOk('');
    const { error } = await supabase.rpc('admin_set_banner', { p_url: null, p_title: null, p_button: null, p_link: null });
    if (!error) {
      await supabase.rpc('admin_set_banner_texts', { p_en: {}, p_fr: {} });
      await supabase.rpc('admin_set_banner_dates', { p_from: null, p_to: null });
    }
    setBusy(false);
    if (error) return setErr(errorText(error));
    setB(EMPTY); setSaved(EMPTY); setPreview(''); setFile(null);
    setOk('חזרנו לבאנר המקורי.');
  }

  return (
    <>
      <Head title="באנר בעמוד הבית" text="התמונה הגדולה בראש עמוד הבית, עם כותרת וכפתור." />
      {!b && !err && <p className="muted">טוען…</p>}
      <ErrorBox>{err && !b ? err : ''}</ErrorBox>
      {b && (
        <form className="adm-card stack12" onSubmit={save} style={{ maxWidth: 760 }}>
          <div className="row gap8 wrap"><strong>המצב היום:</strong><Chip tone={state(saved).tone}>{state(saved).label}</Chip></div>
          <div className="banner-spec">
            <strong>מידה: {BANNER_SIZE.w}×{BANNER_SIZE.h} פיקסלים (יחס 8:3)</strong>
            <span>JPG עד 2MB. כדאי שהפנים והדברים החשובים יהיו בשליש האמצעי: בטלפון הצדדים נחתכים. הכותרת מופיעה על התמונה בצד ימין, לכן כדאי שהצד הזה יהיה פשוט ובהיר.</span>
          </div>
          <div className="banner-preview" aria-label="תצוגה מקדימה">
            {preview ? <img src={preview} alt="" /> : <span className="muted small">אין תמונה. מוצג הבאנר המקורי.</span>}
            {preview && (b.title || b.button) && (
              <div className="banner-preview-text">
                {b.title && <strong>{b.title}</strong>}
                {b.button && <span className="btn btn-primary btn-sm">{b.button}</span>}
              </div>
            )}
            {preview && <span className="banner-preview-safe" aria-hidden="true" />}
          </div>
          <label className="adm-label">תמונה
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => pick(e.target.files?.[0])} />
          </label>
          {warn && <p className="warnbox">{warn}</p>}
          <label className="adm-label stack4" style={{ alignItems: 'stretch' }}>כותרת (עד 90 תווים)
            <input className="adm-input" value={b.title} maxLength={90} onChange={(e) => setB({ ...b, title: e.target.value })} placeholder="השמלה לאירוע הבא שלך כבר בארון של מישהי" />
          </label>
          <div className="row gap12 wrap">
            <label className="adm-label">טקסט הכפתור
              <input className="adm-input" value={b.button} maxLength={30} onChange={(e) => setB({ ...b, button: e.target.value })} placeholder="לקטלוג" />
            </label>
            <label className="adm-label">לאן הכפתור מוביל
              <select className="adm-select" value={b.link} onChange={(e) => setB({ ...b, link: e.target.value })}>
                <option value="/catalog">קטלוג</option>
                {types.filter((c) => c.active || b.link === `/catalog?cat=${c.key}`).map((c) => <option key={c.key} value={`/catalog?cat=${c.key}`}>קטלוג: {c.name}</option>)}
                <option value="/swipe">Swipe</option>
                <option value="/publish">פרסום שמלה</option>
                <option value="/app">הורדת האפליקציה</option>
              </select>
            </label>
          </div>
          <fieldset className="field plain-fs">
            <legend>מתי הבאנר מוצג (לא חובה)</legend>
            <div className="row gap12 wrap">
              <label className="adm-label">מתאריך<input className="adm-input" type="date" value={b.from} max={b.to || undefined} onChange={(e) => setB({ ...b, from: e.target.value })} /></label>
              <label className="adm-label">עד תאריך, כולל<input className="adm-input" type="date" value={b.to} min={b.from || undefined} onChange={(e) => setB({ ...b, to: e.target.value })} /></label>
              {(b.from || b.to) && <button type="button" className="btn-link small" onClick={() => setB({ ...b, from: '', to: '' })}>בלי תאריכים</button>}
            </div>
            <span className="hint">לפי שעון ישראל. לפני ההתחלה ואחרי הסיום חוזר לבד הבאנר המקורי. בלי תאריכים הבאנר מוצג תמיד.</span>
          </fieldset>
          {LANGS.map(([k, name]) => (
            <div key={k} className="row gap12 wrap">
              <label className="adm-label grow">כותרת ב{name} (לא חובה)
                <input className="adm-input" dir="ltr" value={b[k].title || ''} maxLength={90} onChange={(e) => setB({ ...b, [k]: { ...b[k], title: e.target.value } })} />
              </label>
              <label className="adm-label">כפתור ב{name}
                <input className="adm-input" dir="ltr" value={b[k].button || ''} maxLength={30} onChange={(e) => setB({ ...b, [k]: { ...b[k], button: e.target.value } })} />
              </label>
            </div>
          ))}
          <p className="muted small">בלי תרגום, מי שגולשת באנגלית או בצרפתית תראה את הטקסט בעברית.</p>
          {err && <ErrorBox>{err}</ErrorBox>}
          {ok && <p className="okbox" role="status">{ok}</p>}
          <div className="row gap10">
            <button className="btn btn-primary btn-sm" disabled={busy}>{busy ? 'שומרת…' : 'שמירה ופרסום'}</button>
            {b.url && <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={reset}>חזרה לבאנר המקורי</button>}
          </div>
        </form>
      )}
    </>
  );
}
