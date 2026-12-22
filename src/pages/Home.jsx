import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { AppPromo } from './GetApp.jsx';
import { Link, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { BottomNav, ListingCard, Loader, ErrorBox } from '../components/ui.jsx';
import { fetchListings, fetchPopular } from '../lib/api.js';
import { errorText } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { CATEGORIES, CITIES, addDays, todayIL } from '../lib/format.js';
import { Bell, ChatsLink } from './Notifications.jsx';
import LangSwitch from '../components/LangSwitch.jsx';
import SiteFooter from '../components/SiteFooter.jsx';
import { t } from '../lib/i18n.js';

export default function Home() {
  const { user, profile } = useAuth();
  const [items, setItems] = useState(null);
  const [err, setErr] = useState('');

  const [popular, setPopular] = useState([]);
  const nav = useNavigate();
  const [when, setWhen] = useState({ start: '', end: '', city: '' });
  const minStart = addDays(todayIL(), 2);
  function find(e) {
    e.preventDefault();
    const p = new URLSearchParams();
    if (when.start) { p.set('start', when.start); p.set('end', when.end >= when.start ? when.end : when.start); }
    if (when.city) p.set('city', when.city);
    nav('/catalog?' + p);
  }
  const [banner, setBanner] = useState(null);
  useEffect(() => {
    fetchListings({ limit: 8 }).then(setItems).catch((e) => setErr(errorText(e)));
    fetchPopular(4).then(setPopular).catch(() => {});   // an extra row: the page works without it
    supabase.rpc('site_banner').then(({ data }) => setBanner(data || {}));
  }, []);

  return (
    <>
      <header className="homebar">
        <img src={import.meta.env.BASE_URL + 'brand/logo_word.png'} alt="LiDress Showroom" className="homebar-logo" />
        <div className="row">
          <LangSwitch />
          {user ? (
            <>
              <Bell />
              <ChatsLink />
            </>
          ) : (
            <Link to="/login" className="btn btn-sm btn-outline">{t("כניסה")}</Link>
          )}
        </div>
      </header>
      <main className="page wide pad stack22">
        {profile?.first_name && <p className="hello">{t("שלום")} {profile.first_name}</p>}
        <Link to="/catalog" className="searchlink">
          <Icon name="search" size={20} /> {t("חיפוש שמלה, צבע או מותג")}
        </Link>

        {banner?.url ? (
          <section className="hero">
            <img src={banner.url} alt="" />
            {(banner.title || banner.button) && (
              <div className="hero-text">
                {banner.title && <h2>{banner.title}</h2>}
                <div className="row gap8 wrap">
                  {banner.button && <Link to={banner.link || '/catalog'} className="btn btn-primary btn-sm">{banner.button}</Link>}
                  <Link to="/how" className="btn btn-light btn-sm">{t("איך זה עובד?")}</Link>
                </div>
              </div>
            )}
            {!(banner.title || banner.button) && <Link to="/how" className="btn btn-light btn-sm hero-how">{t("איך זה עובד?")}</Link>}
          </section>
        ) : (
          <section className="banner">
            <div className="banner-text">
              <h2>{t("השמלה לאירוע הבא שלך כבר בארון של מישהי")}</h2>
              <div className="row gap8 wrap">
                <Link to="/catalog" className="btn btn-primary btn-sm">{t("לקטלוג")}</Link>
                <Link to="/how" className="btn btn-light btn-sm">{t("איך זה עובד?")}</Link>
              </div>
            </div>
            <img src={import.meta.env.BASE_URL + 'brand/banner.jpg'} alt="" />
          </section>
        )}

        <form className="findbox" onSubmit={find}>
          <strong className="fs16">{t("מתי האירוע?")}</strong>
          <div className="findbox-row">
            <label className="field">{t("מתאריך")}<input type="date" min={minStart} value={when.start} onChange={(e) => setWhen({ ...when, start: e.target.value })} /></label>
            <label className="field">{t("עד תאריך")}<input type="date" min={when.start || minStart} value={when.end} disabled={!when.start} onChange={(e) => setWhen({ ...when, end: e.target.value })} /></label>
            <label className="field findbox-city">{t("עיר")}
              <select value={when.city} onChange={(e) => setWhen({ ...when, city: e.target.value })}><option value="">{t("כל הארץ")}</option>{CITIES.map((c) => <option key={c}>{c}</option>)}</select>
            </label>
            <button className="btn btn-primary findbox-go">{t("מה פנוי?")}</button>
          </div>
        </form>

        <section aria-label={t("קטגוריות")} className="cats">
          {CATEGORIES.slice(0, 5).map((c) => (
            <Link key={c} to={`/catalog?cat=${encodeURIComponent(c)}`} className="cat">
              <span className="cat-circle"><Icon name="dress" size={28} width={1.6} /></span>
              {t(c)}
            </Link>
          ))}
        </section>

        <AppPromo />

        <section className="grid2 gap10 quicks">
          <Link to="/publish" className="quick">
            <span className="quick-ic quick-ic-strong"><Icon name="plus" size={18} width={2} /></span>
            {t("לפרסם שמלה")}
          </Link>
          <Link to="/orders" className="quick">
            <span className="quick-ic"><Icon name="calendar" size={18} /></span>
            {t("ההזמנות שלי")}
          </Link>
        </section>

        {popular.length > 0 && (
          <section className="stack12">
            <h2 className="h2">{t("הכי אהובות")}</h2>
            <div className="grid2 gap-cards">{popular.map((l) => <ListingCard key={l.id} l={l} />)}</div>
          </section>
        )}

        <section className="stack12">
          <div className="row between">
            <h2 className="h2">{t("שמלות חדשות")}</h2>
            <Link to="/catalog" className="link-strong">{t("הצג הכל")}</Link>
          </div>
          <ErrorBox>{err}</ErrorBox>
          {!items && !err && <Loader />}
          {items && items.length === 0 && <p className="muted">{t("עוד אין שמלות. אפשר להיות הראשונה לפרסם.")}</p>}
          <div className="grid2 gap-cards">
            {items?.map((l) => <ListingCard key={l.id} l={l} />)}
          </div>
        </section>
        <SiteFooter />
      </main>
      <BottomNav />
    </>
  );
}
