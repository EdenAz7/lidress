import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ErrorBox } from '../components/ui.jsx';
import TermsLink from '../components/TermsLink.jsx';
import { supabase, errorText } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { CITIES, cleanPhone, safeNext, validPhone } from '../lib/format.js';
import { t } from '../lib/i18n.js';

// After the first sign-in with Google: the details the email sign-up asks for.
export default function Welcome() {
  const { user, profile, ready, reloadProfile } = useAuth();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const nav = useNavigate();
  const [f, setF] = useState({ first_name: '', city: '', phone: '', terms: false, marketing: false });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (profile) setF((x) => ({ ...x, first_name: x.first_name || profile.first_name || '', city: x.city || profile.city || '', phone: x.phone || profile.phone || '' }));
  }, [profile]);
  useEffect(() => { if (ready && !user) nav('/login', { replace: true }); }, [ready, user, nav]);
  useEffect(() => { if (profile?.terms_accepted_at) nav(next, { replace: true }); }, [profile, next, nav]);

  async function submit(e) {
    e.preventDefault();
    setErr('');
    if (!f.first_name.trim()) return setErr(t("חסר שם פרטי."));
    if (!f.city.trim()) return setErr(t("חסרה עיר."));
    if (!validPhone(f.phone)) return setErr(t("מספר הנייד צריך להיות ישראלי, למשל 050-1234567."));
    if (!f.terms) return setErr(t("צריך לאשר את תנאי השימוש ומדיניות הפרטיות."));
    setBusy(true);
    const { error } = await supabase.rpc('complete_profile', { p_first_name: f.first_name, p_city: f.city, p_phone: cleanPhone(f.phone), p_marketing: f.marketing });
    setBusy(false);
    if (error) return setErr(errorText(error));
    await reloadProfile();
  }

  return (
    <main className="page pad stack18">
      <img src={import.meta.env.BASE_URL + 'brand/logo_full.png'} alt="LiDress Showroom" className="login-logo" />
      <div className="stack4 center">
        <h1 className="h1">{t("ברוכה הבאה")}{f.first_name ? `, ${f.first_name}` : ''}!</h1>
        <p className="muted" style={{ margin: 0 }}>{t("עוד כמה פרטים וסיימנו.")}</p>
      </div>
      <form onSubmit={submit} className="stack14" noValidate>
        <label className="field">{t("שם פרטי")}<input value={f.first_name} onChange={(e) => setF({ ...f, first_name: e.target.value })} maxLength={40} autoComplete="given-name" /></label>
        <div className="grid2 gap10">
          <label className="field">{t("עיר")}<input value={f.city} list="cities3" onChange={(e) => setF({ ...f, city: e.target.value })} maxLength={40} autoComplete="address-level2" /></label>
          <label className="field">{t("נייד")}<input value={f.phone} type="tel" inputMode="tel" dir="ltr" placeholder="050-1234567" onChange={(e) => setF({ ...f, phone: e.target.value })} autoComplete="tel" /></label>
        </div>
        <datalist id="cities3">{CITIES.map((c) => <option key={c} value={c} />)}</datalist>
        <label className="check">
          <input type="checkbox" checked={f.terms} onChange={(e) => setF({ ...f, terms: e.target.checked })} />
          <span>{t("קראתי ואני מאשרת את")} <TermsLink>{t("תנאי השימוש, מדיניות הפרטיות וכללי הקהילה")}</TermsLink> {t("(חובה)")}</span>
        </label>
        <label className="check">
          <input type="checkbox" checked={f.marketing} onChange={(e) => setF({ ...f, marketing: e.target.checked })} />
          <span>{t("אשמח לקבל עדכונים ומבצעים במייל ובמסרון (לא חובה, אפשר לבטל בכל רגע)")}</span>
        </label>
        <ErrorBox>{err}</ErrorBox>
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? t("שומרת…") : t("סיום")}</button>
      </form>
      <p className="muted small center">{t("הטלפון שלך לא מוצג בפרופיל הציבורי. הוא נחשף רק לצד השני בהזמנה, אחרי תשלום.")}</p>
    </main>
  );
}
