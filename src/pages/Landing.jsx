import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { BottomNav, ListingCard, Loader, TopBar } from '../components/ui.jsx';
import TermsNote from '../components/TermsNote.jsx';
import SiteFooter from '../components/SiteFooter.jsx';
import { fetchListings } from '../lib/api.js';
import { LANDING, landingAt } from '../lib/landing.js';
import { pageData } from '../lib/pageData.js';
import { t } from '../lib/i18n.js';

// The catalog with the same choice, so she can go on filtering from here.
function catalogLink(f = {}) {
  const q = new URLSearchParams();
  if (f.category) q.set('cat', f.category);
  if (f.modest) q.set('modest', '1');
  if (f.sizes) q.set('sizes', f.sizes.join(','));
  return '/catalog?' + q;
}

// Links to the other pages of this kind. Also on the home page.
export function LandingLinks({ except }) {
  return (
    <nav className="wrap8" aria-label={t('שמלות לפי אירוע')}>
      {LANDING.filter((p) => p.path !== except).map((p) => <Link key={p.path} to={p.path} className="landlink">{t(p.name)}</Link>)}
    </nav>
  );
}

function Dresses({ path, filter }) {
  const [items, setItems] = useState(() => pageData(path)?.listings || null);
  useEffect(() => {
    let alive = true;
    fetchListings({ ...filter, limit: 8 }).then((d) => alive && setItems(d)).catch(() => alive && setItems((x) => x || []));
    return () => { alive = false; };
  }, [filter]);
  if (!items) return <Loader />;
  if (!items.length) return <p className="muted">{t('עוד אין שמלות. אפשר להיות הראשונה לפרסם.')}</p>;
  return <div className="grid2 gap-cards">{items.map((l) => <ListingCard key={l.id} l={l} />)}</div>;
}

// A page for one kind of dress (or for owners): a short answer, the dresses, advice and questions.
export default function Landing() {
  const { pathname } = useLocation();
  const p = landingAt(pathname.replace(/\/+$/, ''));
  return (
    <>
      <TopBar title={t(p.name)} />
      <main className="page wide pad stack22">
        <p className="body landing-text">{t(p.lead)}</p>
        {p.lend
          ? <Link to="/publish" className="btn btn-primary landing-cta">{t('לפרסם שמלה')}</Link>
          : <Link to={catalogLink(p.filter)} className="btn btn-primary landing-cta">{t('לכל השמלות בקטלוג')}</Link>}
        {!p.lend && (
          <section className="stack12">
            <h2 className="h2">{t('שמלות להשכרה')}</h2>
            <Dresses key={p.path} path={p.path} filter={p.filter} />
          </section>
        )}
        <section className="stack14 landing-text">
          {p.tips.map(([h, text]) => (
            <div key={h} className="stack4">
              <h2 className="h3">{t(h)}</h2>
              <p className="body">{t(text)}</p>
            </div>
          ))}
        </section>
        <section className="stack8 landing-text">
          <h2 className="h2">{t('שאלות נפוצות')}</h2>
          {p.qa.map(([q, a]) => (
            <details key={q} className="faq" open>
              <summary><span className="grow">{t(q)}</span><Icon name="down" size={20} /></summary>
              <p>{t(a)}</p>
            </details>
          ))}
          <TermsNote />
          <p className="muted small"><Link to="/how" className="link-strong">{t('איך זה עובד')}</Link> · <Link to="/faq" className="link-strong">{t('כל השאלות הנפוצות')}</Link></p>
        </section>
        <section className="stack10">
          <h2 className="h2">{t('עוד באתר')}</h2>
          <LandingLinks except={p.path} />
        </section>
        <SiteFooter />
      </main>
      <BottomNav />
    </>
  );
}
