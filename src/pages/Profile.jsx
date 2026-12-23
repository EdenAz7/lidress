import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { BottomNav, ErrorBox, Empty } from '../components/ui.jsx';
import { supabase, errorText } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { CITIES, cleanPhone, validPhone } from '../lib/format.js';
import { useNotifications } from '../lib/notifications.jsx';
import Avatar, { ownPhoto } from '../components/Avatar.jsx';
import { saveAvatar } from '../lib/api.js';
import PushToggle from '../components/PushToggle.jsx';
import LangSwitch from '../components/LangSwitch.jsx';
import { startTour } from '../components/Tour.jsx';
import { SocialMenuItems } from '../components/SocialLinks.jsx';
import { t } from '../lib/i18n.js';

export default function Profile() {
  const { user, profile, ready, reloadProfile, signOut } = useAuth();
  const { unread, unreadChats } = useNotifications();
  const nav = useNavigate();
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ first_name: '', city: '', phone: '', marketing_opt_in: false });
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const photoRef = useRef(null);

  // not while she is typing: the profile also loads again when a photo is saved or she comes back to the tab
  useEffect(() => {
    if (profile && !edit) setF({ first_name: profile.first_name || '', city: profile.city || '', phone: profile.phone || '', marketing_opt_in: !!profile.marketing_opt_in });
  }, [profile, edit]);

  if (!ready) return null;
  if (!user) {
    return (
      <>
        <header className="topbar plain"><h1 className="topbar-title">{t("אישי")}</h1><div className="topbar-end"><LangSwitch /></div></header>
        <main className="page pad">
          <Empty icon="user" title={t("עוד לא התחברת")} text={t("כדי לשמור שמלות, להזמין ולפרסם צריך חשבון.")}
            action={<Link to="/login?next=/me" className="btn btn-primary">{t("כניסה או הרשמה")}</Link>} />
          <nav className="menu">
            <Link to="/how"><Icon name="help" /><span className="grow">{t("איך זה עובד")}</span></Link>
            <TourAgain />
            <Link to="/faq"><Icon name="info" /><span className="grow">{t("שאלות נפוצות")}</span></Link>
            <Link to="/support"><Icon name="mail" /><span className="grow">{t("פנייה לתמיכה")}</span></Link>
            <Link to="/contact"><Icon name="send" /><span className="grow">{t("יצירת קשר")}</span></Link>
            <Link to="/accessibility"><Icon name="access" /><span className="grow">{t("הצהרת נגישות")}</span></Link>
            <Link to="/terms"><Icon name="info" /><span className="grow">{t("תנאי שימוש ופרטיות")}</span></Link>
          </nav>
        </main>
        <BottomNav />
      </>
    );
  }

  async function save(e) {
    e.preventDefault();
    setErr(''); setOk('');
    if (!f.first_name.trim()) return setErr(t("חסר שם פרטי."));
    if (!f.city.trim()) return setErr(t("חסרה עיר."));
    if (!validPhone(f.phone)) return setErr(t("מספר הנייד צריך להיות ישראלי, למשל 050-1234567."));
    const a = await supabase.from('profiles').update({ first_name: f.first_name.trim(), city: f.city.trim() }).eq('id', user.id);
    const b = await supabase.from('profile_private').update({ phone: cleanPhone(f.phone), marketing_opt_in: f.marketing_opt_in }).eq('id', user.id);
    if (a.error || b.error) return setErr(errorText(a.error || b.error));
    await reloadProfile();
    setOk(t("נשמר.")); setEdit(false);
  }

  async function photo(file) {
    setErr(''); setOk('');
    if (file && !/^image\//.test(file.type)) return setErr(t("אפשר לשלוח רק תמונות."));
    setPhotoBusy(true);
    try { await saveAvatar(user.id, file, profile?.avatar_url); await reloadProfile(); }
    catch (e) { setErr(errorText(e)); }
    setPhotoBusy(false);
  }

  const menu = [
    ['/chats', 'chat', t("הצ׳אטים שלי")],
    ['/notifications', 'bell', t("התראות")],
    ['/app', 'phone', t("הורדת האפליקציה")],
    [`/u/${user.id}`, 'star', t("הפרופיל הציבורי והדירוגים שלי")],
    ['/closet', 'hanger', t("הארון שלי")],
    ['/calendar', 'calendar', t("היומן שלי")],
    ['/orders', 'dress', t("הזמנות ששכרתי")],
    ['/orders?tab=lend', 'card', t("בקשות והשכרות שלי")],
    ['/favorites', 'heart', t("מועדפים")],
    ['/settings', 'filter', t("הגדרות")],
    ['/how', 'help', t("איך זה עובד")],
    ['/faq', 'info', t("שאלות נפוצות")],
    ['/support', 'mail', t("פנייה לתמיכה")],
    ['/accessibility', 'access', t("הצהרת נגישות")],
    ['/terms', 'info', t("תנאי שימוש ופרטיות")],
  ];

  return (
    <>
      <main className="page pad stack18">
        <section className="row gap14">
          <Avatar lg name={profile?.first_name} url={profile?.avatar_url} />
          <div className="stack2 grow">
            <h1 className="h1">{profile?.first_name || t("החשבון שלי")}</h1>
            <span className="muted small">{profile?.city}{user.email ? ` · ${user.email}` : ''}</span>
          </div>
          <button type="button" className="btn-link" onClick={() => { setEdit(!edit); setErr(''); setOk(''); }}>{edit ? t("סגירה") : t("עריכה")}</button>
        </section>
        {profile?.suspended_at && <p className="errbox" role="alert">{t("החשבון שלך מושעה:")} {profile.suspended_reason}{t(". בזמן ההשעיה אי אפשר לפרסם, להזמין או לכתוב בצ׳אט. לפרטים אפשר לפנות לשירות.")}</p>}
        {profile?.staff_role && (
          <Link to="/admin" className="promo">
            <span className="quick-ic quick-ic-strong"><Icon name="shield" size={20} width={2} /></span>
            <span className="stack2"><strong>{t("ממשק הניהול")}</strong><span className="muted small">{t("לוח בקרה, משתמשות, שמלות, הזמנות ודיווחים")}</span></span>
          </Link>
        )}
        {ok && <p className="okbox" role="status">{ok}</p>}
        {edit && (
          <form onSubmit={save} className="stack14 card-pad">
            <div className="row gap14 wrap">
              <input ref={photoRef} type="file" accept="image/*" hidden onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ''; if (x) photo(x); }} />
              <button type="button" className="btn btn-outline btn-sm" disabled={photoBusy} onClick={() => photoRef.current?.click()}><Icon name="camera" size={18} /> {photoBusy ? t("מעלה…") : ownPhoto(profile?.avatar_url) ? t("החלפת התמונה") : t("הוספת תמונת פרופיל")}</button>
              {ownPhoto(profile?.avatar_url) && <button type="button" className="btn-link small" disabled={photoBusy} onClick={() => photo(null)}>{t("הסרת התמונה")}</button>}
            </div>
            <span className="hint">{t("התמונה מופיעה בפרופיל הציבורי ובעמודי השמלות שלך.")}</span>
            <label className="field">{t("שם פרטי")}<input value={f.first_name} maxLength={40} onChange={(e) => setF({ ...f, first_name: e.target.value })} /></label>
            <div className="grid2 gap10">
              <label className="field">{t("עיר")}<input value={f.city} list="cities2" maxLength={40} onChange={(e) => setF({ ...f, city: e.target.value })} /></label>
              <label className="field">{t("נייד")}<input value={f.phone} dir="ltr" type="tel" onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
            </div>
            <datalist id="cities2">{CITIES.map((c) => <option key={c} value={c} />)}</datalist>
            <label className="check"><input type="checkbox" checked={f.marketing_opt_in} onChange={(e) => setF({ ...f, marketing_opt_in: e.target.checked })} /><span>{t("לקבל עדכונים ומבצעים")}</span></label>
            <ErrorBox>{err}</ErrorBox>
            <button className="btn btn-primary">{t("שמירה")}</button>
          </form>
        )}
        <PushToggle compact />
        <div className="row between"><span className="muted small">{t("שפת האתר")}</span><LangSwitch /></div>
        <Link to="/publish" className="promo">
          <span className="quick-ic quick-ic-strong"><Icon name="plus" size={20} width={2} /></span>
          <span className="stack2"><strong>{t("יש לך שמלה בארון?")}</strong><span className="muted small">{t("פרסמי אותה והרוויחי מכל השכרה")}</span></span>
        </Link>
        <nav className="menu" aria-label={t("תפריט אישי")}>
          {menu.map(([to, icon, label]) => (
            <Link key={to} to={to}><Icon name={icon} /><span className="grow">{label}</span>{to === '/notifications' && unread > 0 && <span className="menu-count">{unread}</span>}{to === '/chats' && unreadChats > 0 && <span className="menu-count">{unreadChats}</span>}<Icon name="forward" size={18} /></Link>
          ))}
          <TourAgain />
          <SocialMenuItems />
          <button type="button" className="danger" onClick={async () => { await signOut(); nav('/'); }}><Icon name="logout" /><span className="grow">{t("יציאה")}</span></button>
        </nav>
        <p className="muted small center">{t("LiDress · גרסת בדיקה. תשלומים עדיין לא אמיתיים.")}</p>
      </main>
      <BottomNav />
    </>
  );
}

function TourAgain() {
  return <button type="button" className="tour-again" onClick={startTour}><Icon name="play" /><span className="grow">{t("סיור באפליקציה")}</span></button>;
}
