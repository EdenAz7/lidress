import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { TopBar, ErrorBox } from '../components/ui.jsx';
import { supabase, errorText } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { INSTAGRAM_URL, SUPPORT_EMAIL } from '../config.js';
import { t, lang } from '../lib/i18n.js';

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
    const { data, error } = await supabase.rpc('submit_support_ticket', {
      p_name: f.name.trim(), p_email: f.email.trim(), p_category: f.category, p_subject: f.subject.trim(), p_body: f.body.trim(),
      p_page: params.get('from') || document.referrer.split('#')[1] || null, p_user_agent: navigator.userAgent.slice(0, 300), p_lang: lang,
    });
    setBusy(false);
    if (error) return setErr(t(errorText(error)));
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
        <form className="stack14" onSubmit={submit} noValidate>
          <div className="grid2 gap10">
            <label className="field">{t('שם')}<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={80} autoComplete="name" /></label>
            <label className="field">{t('מייל לתשובה')}<input type="email" dir="ltr" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} maxLength={200} autoComplete="email" /></label>
          </div>
          <fieldset className="field">
            <legend>{t('במה מדובר?')}</legend>
            <div className="chips-row">
              {CATS.map(([k, label]) => (
                <button key={k} type="button" className={`fchip ${f.category === k ? 'on' : ''}`} aria-pressed={f.category === k} onClick={() => setF({ ...f, category: k })}>{t(label)}</button>
              ))}
            </div>
          </fieldset>
          <label className="field">{t('נושא')}<input value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} maxLength={150} placeholder={t('למשל: לא מצליחה להעלות תמונות')} /></label>
          <label className="field">{t('מה קרה?')}
            <textarea rows={6} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} maxLength={4000}
              placeholder={t('כמה שיותר פרטים: באיזה עמוד, מה ניסית לעשות, ומה הופיע על המסך.')} />
          </label>
          <ErrorBox>{err}</ErrorBox>
          <button className="btn btn-primary btn-block" disabled={busy}>{busy ? t('שולחת…') : t('שליחת הפנייה')}</button>
        </form>
        {INSTAGRAM_URL && (
          <a href={INSTAGRAM_URL} target="_blank" rel="noreferrer" className="promo">
            <span className="quick-ic"><Icon name="camera" size={20} /></span>
            <span className="stack2"><strong>{t('אינסטגרם')}</strong><span className="muted small" dir="ltr">@lidress.showroom</span></span>
          </a>
        )}
      </main>
    </>
  );
}
