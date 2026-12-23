import { useCallback, useEffect, useRef, useState } from 'react';
import { Chip, ErrorBox } from '../../components/ui.jsx';
import { supabase, errorText } from '../../lib/supabase.js';
import { fmtDateTime } from '../../lib/admin.js';
import { Head, Seg } from './kit.jsx';

// Placeholders the email function fills in, with sample values for the preview.
const VARS = [
  ['שם', 'נועה', 'שם הנמענת'],
  ['שמלה', 'שמלת ערב סאטן ורודה', 'שם השמלה'],
  ['תאריכים', '24–28.12.2026', 'תאריכי ההשכרה'],
  ['שם הצד השני', 'דנה', 'השוכרת או המשכירה'],
  ['קוד הזמנה', 'LD-10023', 'מספר ההזמנה'],
  ['סיבה', 'התמונות לא שלך', 'הסיבה שהצוות כתב (במחיקת שמלה)'],
];
const LANGS = [['he', 'עברית'], ['en', 'English'], ['fr', 'Français']];
// The fields of each language in the template row.
const keys = (lang) => (lang === 'he' ? { subject: 'subject', body: 'body', button: 'button' }
  : { subject: `subject_${lang}`, body: `body_${lang}`, button: `button_${lang}` });
const sample = (t) => t.replace(/\{([^{}]+)\}/g, (m, k) => VARS.find(([v]) => v === k.trim())?.[1] ?? m);

function Template({ t, saved, onSaved }) {   // saved = what the last save said; the card is built again after it
  const [lang, setLang] = useState(saved?.lang || 'he');
  const [f, setF] = useState(t);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState(saved?.text || '');
  const [busy, setBusy] = useState(false);
  const bodyRef = useRef(null);
  const k = keys(lang);
  const val = (name) => f[k[name]] || '';
  const set = (name, v) => setF({ ...f, [k[name]]: v });
  const dirty = ['subject', 'body', 'button'].some((n) => (f[k[n]] || '') !== (t[k[n]] || '')) || (lang === 'he' && f.enabled !== t.enabled);

  function insertVar(v) {
    const el = bodyRef.current;
    const body = val('body');
    const pos = el ? el.selectionStart : body.length;
    set('body', body.slice(0, pos) + `{${v}}` + body.slice(el ? el.selectionEnd : pos));
    setTimeout(() => { el?.focus(); el?.setSelectionRange(pos + v.length + 2, pos + v.length + 2); }, 0);
  }

  async function save() {
    setBusy(true); setErr(''); setOk('');
    const { error } = lang === 'he'
      ? await supabase.rpc('admin_set_email_template', { p_kind: f.kind, p_subject: f.subject, p_body: f.body, p_button: f.button, p_enabled: f.enabled })
      : await supabase.rpc('admin_set_email_template_lang', { p_kind: f.kind, p_lang: lang, p_subject: val('subject'), p_body: val('body'), p_button: val('button') });
    setBusy(false);
    if (error) return setErr(errorText(error));
    const text = lang === 'he' ? 'נשמר. המיילים הבאים יישלחו בנוסח הזה.' : 'נשמר. משתמשות שבחרו בשפה הזו יקבלו את הנוסח הזה.';
    setOk(text);
    onSaved({ kind: t.kind, lang, text });
  }

  const ltr = lang !== 'he';
  return (
    <section className="adm-card stack12">
      <div className="row between wrap gap8">
        <h2 style={{ margin: 0 }}>{t.label}</h2>
        <label className="adm-label"><input type="checkbox" checked={f.enabled} disabled={lang !== 'he'} onChange={(e) => setF({ ...f, enabled: e.target.checked })} /> לשלוח את המייל הזה</label>
      </div>
      <Seg label="שפת המייל" value={lang} onChange={(v) => { setLang(v); setOk(''); setErr(''); }} options={LANGS} />
      {ltr && <p className="muted small">נשלח למשתמשות שבחרו באתר ב{lang === 'en' ? 'אנגלית' : 'צרפתית'}. אם משאירים ריק, הן יקבלו את הנוסח העברי. השדות בסוגריים נשארים בעברית.</p>}
      <div className="email-grid">
        <div className="stack10">
          <label className="adm-label stack4" style={{ alignItems: 'stretch' }}>שורת נושא
            <input className="adm-input" dir={ltr ? 'ltr' : 'rtl'} value={val('subject')} maxLength={150} onChange={(e) => set('subject', e.target.value)} />
          </label>
          <label className="adm-label stack4" style={{ alignItems: 'stretch' }}>תוכן המייל
            <textarea ref={bodyRef} dir={ltr ? 'ltr' : 'rtl'} className="adm-input adm-textarea" rows={6} maxLength={2000} value={val('body')} onChange={(e) => set('body', e.target.value)} />
          </label>
          <div className="wrap8" aria-label="הוספת שדה">
            <span className="muted small">הוספת שדה:</span>
            {VARS.map(([v, , hint]) => (
              <button key={v} type="button" className="var-chip" title={hint} onClick={() => insertVar(v)}>{`{${v}}`}</button>
            ))}
          </div>
          <label className="adm-label stack4" style={{ alignItems: 'stretch' }}>טקסט הכפתור במייל
            <input className="adm-input" dir={ltr ? 'ltr' : 'rtl'} value={val('button')} maxLength={40} onChange={(e) => set('button', e.target.value)} />
          </label>
        </div>
        <div className="email-preview" aria-label="תצוגה מקדימה">
          <span className="muted small">תצוגה מקדימה, עם ערכים לדוגמה</span>
          <div className="email-mock" dir={ltr ? 'ltr' : 'rtl'}>
            <div className="email-mock-head"><img src={import.meta.env.BASE_URL + 'brand/logo_word.png'} alt="LiDress" /></div>
            <div className="email-mock-body">
              <strong>{sample(val('subject') || (ltr ? t.subject : ''))}</strong>
              {sample(val('body') || (ltr ? t.body : '')).split(/\n+/).map((p, i) => <p key={i}>{p}</p>)}
              <span className="btn btn-primary btn-sm">{val('button') || (ltr ? t.button : '')}</span>
            </div>
            <div className="email-mock-foot" dir="rtl">נשלח מ-no-reply@li-dress.com · תשובה למייל מגיעה ל-support@li-dress.com</div>
          </div>
        </div>
      </div>
      {err && <ErrorBox>{err}</ErrorBox>}
      {ok && <p className="okbox" role="status">{ok}</p>}
      <div className="row gap10">
        <button type="button" className="btn btn-primary btn-sm" disabled={!dirty || busy} onClick={save}>{busy ? 'שומרת…' : 'שמירה'}</button>
        {dirty && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setF(t)}>ביטול השינויים</button>}
        <span className="muted small">עודכן {fmtDateTime(t.updated_at)}</span>
      </div>
    </section>
  );
}

export default function Emails() {
  const [list, setList] = useState(null);
  const [log, setLog] = useState([]);
  const [saved, setSaved] = useState(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_email_templates');
    if (error) return setErr(errorText(error));
    setList(data);
    const l = await supabase.rpc('admin_email_log', { p_limit: 20 });
    setLog(l.data || []);
  }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <>
      <Head title="מיילים ללקוחות" text="המיילים שנשלחים אוטומטית מ-no-reply@li-dress.com. תשובה של לקוחה מגיעה ל-support@li-dress.com. בשדות בסוגריים המסולסלים המערכת שמה את הפרטים של כל הזמנה." />
      <ErrorBox>{err}</ErrorBox>
      {!list && !err && <p className="muted">טוען…</p>}
      <div className="stack16">
        {list?.map((t) => <Template key={t.kind + t.updated_at} t={t} saved={saved?.kind === t.kind ? saved : null} onSaved={(x) => { setSaved(x); load(); }} />)}
        {list && (
          <section className="adm-card stack8">
            <h2>מיילים אחרונים</h2>
            {log.length === 0 && <p className="muted small">עוד לא נשלחו מיילים.</p>}
            {log.length > 0 && (
              <table className="tbl">
                <thead><tr><th>מתי</th><th>סוג</th><th>אל</th><th>מצב</th></tr></thead>
                <tbody>
                  {log.map((m) => (
                    <tr key={m.id}>
                      <td>{fmtDateTime(m.created_at)}</td>
                      <td>{list.find((t) => t.kind === m.kind)?.label.split(' (')[0] || m.kind}</td>
                      <td>{m.first_name}</td>
                      <td>{m.email_error ? <Chip tone="err">לא נשלח: {m.email_error}</Chip> : m.emailed_at ? <Chip tone="ok">נשלח</Chip> : <Chip tone="muted">לא נשלח</Chip>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        )}
      </div>
    </>
  );
}
