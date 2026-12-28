import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { AppPromo } from './GetApp.jsx';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { BottomNav, ListingCard, Loader, ErrorBox } from '../components/ui.jsx';
import { fetchListings, fetchPopular } from '../lib/api.js';
import { errorText } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { typeName, useCategories } from '../lib/categories.js';
import { Bell, ChatsLink } from './Notifications.jsx';
import LangSwitch from '../components/LangSwitch.jsx';
import SiteFooter from '../components/SiteFooter.jsx';
import { LandingLinks } from './Landing.jsx';
import { pageData } from '../lib/pageData.js';
import { lang, t } from '../lib/i18n.js';

export default function Home() {
  const { user, profile } = useAuth();
  const [items, setItems] = useState(() => pageData('/')?.listings || null);
  const [err, setErr] = useState('');

  const [popular, setPopular] = useState([]);
  const [banner, setBanner] = useState(null);
  const types = useCategories().filter((c) => c.active);
  useEffect(() => {
    fetchListings({ limit: 8 }).then(setItems).catch((e) => setErr(errorText(e)));
    fetchPopular(4).then(setPopular).catch(() => {});   // an extra row: the page works without it
    supabase.rpc('site_banner').then(({ data }) => setBanner(data || {}));
  }, []);

  // the banner's words in her language, when the team wrote them
  const words = { title: banner?.[lang]?.title || banner?.title, button: banner?.[lang]?.button || banner?.button };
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
        <h1 className="sr-only">{t("השכרת שמלות ערב ושמלות לאירועים")}</h1>
        {profile?.first_name && <p className="hello">{t("שלום")} {profile.first_name}</p>}
        <Link to="/catalog" className="searchlink">
          <Icon name="search" size={20} /> {t("חיפוש שמלה, צבע או מותג")}
        </Link>

        {banner?.url ? (
          <section className="hero">
            <img src={banner.url} alt="" />
            {(words.title || words.button) && (
              <div className="hero-text">
                {words.title && <h2>{words.title}</h2>}
                <div className="row gap8 wrap">
                  {words.button && <Link to={banner.link || '/catalog'} className="btn btn-primary btn-sm">{words.button}</Link>}
                  <Link to="/how" className="btn btn-light btn-sm">{t("איך זה עובד?")}</Link>
                </div>
              </div>
            )}
            {!(words.title || words.button) && <Link to="/how" className="btn btn-light btn-sm hero-how">{t("איך זה עובד?")}</Link>}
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
            <img src={import.meta.env.BASE_URL + 'brand/home-banner-light.jpg'} alt="" />
          </section>
        )}

        <section aria-label={t("קטגוריות")} className="cats">
          {types.slice(0, 5).map(({ key: c }) => (
            <Link key={c} to={`/catalog?cat=${encodeURIComponent(c)}`} className="cat">
              <span className="cat-circle"><Icon name="dress" size={28} width={1.6} /></span>
              {typeName(c)}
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
        <section className="stack12">
          <h2 className="h2">{t("מה זה LiDress?")}</h2>
          <p className="body landing-text">{t("LiDress Showroom הוא אתר ישראלי להשכרת שמלות לאירועים מהארון הפרטי. משכירות מפרסמות שמלות מהארון שלהן וקובעות מחיר, ושוכרות מוצאות שמלה לפי מידה, עיר ותאריך ומזמינות אותה דרך האתר.")}</p>
          <LandingLinks />
        </section>
        <SiteFooter />
      </main>
      <BottomNav />
    </>
  );
}
