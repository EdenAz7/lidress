import { useEffect, useState } from 'react';
import { ErrorBox } from '../../components/ui.jsx';
import { supabase, errorText } from '../../lib/supabase.js';
import { Head } from './kit.jsx';
import { BANNER_SIZE } from '../../lib/format.js';

const LANGS = [['en', 'אנגלית'], ['fr', 'צרפתית']];
// Home banner: picture, headline and button. One fixed size for every banner.
export default function Content() {
  const [b, setB] = useState(null);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [warn, setWarn] = useState('');
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase.rpc('site_banner').then(({ data, error }) => {
      if (error) return setErr(errorText(error));
      setB({ url: data?.url || '', title: data?.title || '', button: data?.button || '', link: data?.link || '/catalog', en: data?.en || {}, fr: data?.fr || {} });
      setPreview(data?.url || '');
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
  }

  async function save(e) {
    e.preventDefault();
    setBusy(true); setErr(''); setOk('');
    try {
      let url = b.url;
      if (file) {
        const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
        const path = `banner/${Date.now()}.${ext}`;
        const up = await supabase.storage.from('site-assets').upload(path, file, { contentType: file.type, upsert: false });
        if (up.error) throw up.error;
        url = supabase.storage.from('site-assets').getPublicUrl(path).data.publicUrl;
      }
      const { error } = await supabase.rpc('admin_set_banner', { p_url: url || null, p_title: b.title, p_button: b.button, p_link: b.link || null });
      if (error) throw error;
      const tr = await supabase.rpc('admin_set_banner_texts', { p_en: b.en, p_fr: b.fr });
      if (tr.error) throw tr.error;
      setB({ ...b, url }); setFile(null);
      setOk('הבאנר עודכן. הוא מופיע עכשיו בעמוד הבית.');
    } catch (e2) { setErr(errorText(e2)); }
    setBusy(false);
  }

  async function reset() {
    setBusy(true); setErr(''); setOk('');
    const { error } = await supabase.rpc('admin_set_banner', { p_url: null, p_title: null, p_button: null, p_link: null });
    if (!error) await supabase.rpc('admin_set_banner_texts', { p_en: {}, p_fr: {} });
    setBusy(false);
    if (error) return setErr(errorText(error));
    setB({ url: '', title: '', button: '', link: '/catalog', en: {}, fr: {} }); setPreview(''); setFile(null);
    setOk('חזרנו לבאנר המקורי.');
  }

  return (
    <>
      <Head title="באנר בעמוד הבית" text="התמונה הגדולה בראש עמוד הבית, עם כותרת וכפתור." />
      {!b && !err && <p className="muted">טוען…</p>}
      <ErrorBox>{err && !b ? err : ''}</ErrorBox>
      {b && (
        <form className="adm-card stack12" onSubmit={save} style={{ maxWidth: 760 }}>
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
                <option value="/catalog?cat=כלה">שמלות כלה</option>
                <option value="/catalog?cat=ערב">שמלות ערב</option>
                <option value="/catalog?cat=בת מצווה">בת מצווה</option>
                <option value="/catalog?cat=שושבינה">שושבינות</option>
                <option value="/swipe">Swipe</option>
                <option value="/publish">פרסום שמלה</option>
                <option value="/app">הורדת האפליקציה</option>
              </select>
            </label>
          </div>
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
