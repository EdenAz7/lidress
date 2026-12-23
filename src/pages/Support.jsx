import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { TopBar, ErrorBox } from '../components/ui.jsx';
import { supabase, errorText } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { SocialRow } from '../components/SocialLinks.jsx';
import { SUPPORT_EMAIL } from '../config.js';
import { t, lang } from '../lib/i18n.js';
import { openImage, uploadSupportImage } from '../lib/api.js';
import { previousPage } from '../lib/previousPage.js';

const CATS = [
  ['technical', 'תקלה טכנית באתר'],
  ['account', 'חשבון וכניסה'],
  ['rental', 'הזמנה או השכרה'],
  ['payment', 'תשלום'],
  ['other', 'אחר'],
];

// "Contact support": the request goes to support@li-dress.com and gets a tracking number.
export default function Support() {
  const { user, profile } = useAuth();
  const [params] = useSearchParams();
  const [f, setF] = useState({ name: '', email: '', category: params.get('cat') || 'technical', subject: '', body: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [rentals, setRentals] = useState([]);
  const [rental, setRental] = useState(params.get('rental') || '');
  const [photo, setPhoto] = useState(null);        // {file, preview}
  const [missed, setMissed] = useState(false);     // the request was sent but the photo wasn't added

  useEffect(() => {
    if (!user) return;
    supabase.from('rentals').select('id, code, snapshot').order('created_at', { ascending: false }).limit(20).then(({ data }) => setRentals(data || []));
  }, [user]);

  async function pickPhoto(file) {
    if (!file) return;
    setErr('');
    try { (await openImage(file)).close?.(); setPhoto({ file, preview: URL.createObjectURL(file) }); } catch (e) { setErr(e.message); }
  }

  useEffect(() => {
    setF((x) => ({ ...x, name: x.name || profile?.first_name || '', email: x.email || user?.email || '' }));
  }, [user, profile]);

  async function submit(e) {
    e.preventDefault();
    setErr('');
    if (!f.name.trim()) return setErr(t('חסר שם.'));
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim())) return setErr(t('כתובת המייל לא תקינה.'));
    if (f.subject.trim().length < 2) return setErr(t('חסר נושא לפנייה.'));
    if (f.body.trim().length < 5) return setErr(t('צריך לכתוב מה קרה.'));
    setBusy(true);
    let path = null;
    if (photo) {
      try { path = await uploadSupportImage(user.id, photo.file); } catch (e2) { setBusy(false); return setErr(errorText(e2)); }
    }
    const about = rentals.find((r) => r.id === rental);
    // a line for the team, who also read the request by email, where the photo isn't shown
    const extra = [about && `הזמנה ${about.code}`, path && 'צורפה תמונה, רואים אותה בממשק הניהול'].filter(Boolean).join(' · ');
    const { data, error } = await supabase.rpc('submit_support_ticket', {
      p_name: f.name.trim(), p_email: f.email.trim(), p_category: f.category, p_subject: f.subject.trim(), p_body: f.body.trim().slice(0, 3850) + (extra ? `\n\n[${extra}]` : ''),
      p_page: params.get('from') || previousPage(), p_user_agent: navigator.userAgent.slice(0, 300), p_lang: lang,
    });
    if (error) { setBusy(false); return setErr(t(errorText(error))); }
    if (path || about) {
      const res = await supabase.rpc('attach_to_ticket', { p_code: data, p_image: path, p_rental: about?.id || null });
      setMissed(!!res.error && !!path);
    }
    setBusy(false);
    setCode(data);
  }

  if (code) {
    return (
      <>
        <TopBar title={t('פנייה לתמיכה')} />
        <main className="page pad stack14">
          <div className="empty">
            <span className="empty-icon"><Icon name="check" size={36} /></span>
            <h2>{t('הפנייה נשלחה')}</h2>
            <p>{t('מספר המעקב שלך: {code}. שלחנו אישור ל-{email}, ונחזור אלייך במייל בהקדם.', { code, email: f.email.trim() })}</p>
            {missed && <p className="err-text">{t('התמונה לא צורפה. אפשר לשלוח אותה בתשובה למייל האישור.')}</p>}
            <Link to="/" className="btn btn-primary">{t('לעמוד הבית')}</Link>
          </div>
        </main>
      </>
    );
  }

  return (
    <>
      <TopBar title={t('פנייה לתמיכה')} />
      <main className="page pad stack14">
        <p className="body">{t('נתקלת בתקלה או שיש לך שאלה? כתבי לנו כאן, והפנייה תגיע לצוות עם מספר מעקב. אפשר גם לכתוב ישירות ל-')}<a href={`mailto:${SUPPORT_EMAIL}`} dir="ltr" className="link-strong">{SUPPORT_EMAIL}</a>.</p>
        <Link to="/faq" className="link-strong">{t('אולי התשובה כבר בשאלות הנפוצות')}</Link>
        <form className="stack14" onSubmit={submit} noValidate>
          <div className="grid2 gap10">
            <label className="field">{t('שם')}<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={80} autoComplete="name" /></label>
            <label className="field">{t('מייל לתשובה')}<input type="email" dir="ltr" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} maxLength={200} autoComplete="email" /></label>
          </div>
          <label className="field">{t('במה מדובר?')}
            <select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
              {CATS.map(([k, label]) => <option key={k} value={k}>{t(label)}</option>)}
            </select>
          </label>
          <label className="field">{t('נושא')}<input value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} maxLength={150} placeholder={t('למשל: לא מצליחה להעלות תמונות')} /></label>
          <label className="field">{t('מה קרה?')}
            <textarea rows={6} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} maxLength={4000}
              placeholder={t('כמה שיותר פרטים: באיזה עמוד, מה ניסית לעשות, ומה הופיע על המסך.')} />
          </label>
          {rentals.length > 0 && (
            <label className="field">{t('על איזו הזמנה מדובר? (לא חובה)')}
              <select value={rental} onChange={(e) => setRental(e.target.value)}>
                <option value="">{t('לא קשור להזמנה')}</option>
                {rentals.map((r) => <option key={r.id} value={r.id}>{r.code} · {r.snapshot?.title}</option>)}
              </select>
            </label>
          )}
          {user && (photo
            ? (
              <div className="row gap12">
                <img src={photo.preview} alt={t('התמונה שצורפה')} className="thumb" />
                <button type="button" className="btn-link" onClick={() => setPhoto(null)}>{t('הסרת התמונה')}</button>
              </div>
            ) : (
              <label className="btn btn-outline btn-sm attach"><Icon name="camera" size={18} /> {t('צירוף תמונה או צילום מסך')}
                <input type="file" accept="image/*" className="sr-only" onChange={(e) => { pickPhoto(e.target.files[0]); e.target.value = ''; }} />
              </label>
            ))}
          <ErrorBox>{err}</ErrorBox>
          <button className="btn btn-primary btn-block" disabled={busy}>{busy ? t('שולחת…') : t('שליחת הפנייה')}</button>
        </form>
        <SocialRow />
      </main>
    </>
  );
}
