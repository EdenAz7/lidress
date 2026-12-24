import Icon from './Icon.jsx';
import { CookieLink } from './CookieNotice.jsx';
import { PAGES } from '../lib/seo.js';
import { LANDING, landingAt } from '../lib/landing.js';
import { GROUPS } from '../pages/Faq.jsx';
import { RENT, LEND } from '../pages/HowItWorks.jsx';
import { t } from '../lib/i18n.js';

// What a visitor (and Google) reads under "the site is under construction", on the pages that are in Google before
// the opening (soon: true in lib/seo.js; Eden, 2026-12-24). Texts only: no dresses, no sign-in, nothing to press.
// Plain links on purpose: every page opens from its own file, with its own name.
export const closedPage = (pathname) => { const at = pathname.replace(/(.)\/+$/, '$1'); return PAGES.find((p) => p.soon && p.path === at); };

function Questions({ items }) {
  return items.map(([q, a]) => (
    <details key={q} className="faq" open>
      <summary><span className="grow">{t(q)}</span><Icon name="down" size={20} /></summary>
      <p>{t(a)}</p>
    </details>
  ));
}

function Steps({ title, steps }) {
  return (
    <section className="stack10">
      <h2 className="h2">{t(title)}</h2>
      <ol className="howsteps" role="list">
        {steps.map(([icon, name, text], i) => (
          <li key={name} className="howstep">
            <span className="howstep-num" aria-hidden="true">{i + 1}</span>
            <span className="howstep-ic" aria-hidden="true"><Icon name={icon} size={22} /></span>
            <div className="stack4"><h3 className="h3">{t(name)}</h3><p className="muted">{t(text)}</p></div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Topic({ p }) {
  return (
    <>
      <p className="body">{t(p.lead)}</p>
      {p.tips.map(([h, text]) => <section key={h} className="stack4"><h2 className="h3">{t(h)}</h2><p className="body">{t(text)}</p></section>)}
      <section className="stack8"><h2 className="h2">{t('שאלות נפוצות')}</h2><Questions items={p.qa} /></section>
    </>
  );
}

function Home() {
  const [about, renters, owners] = GROUPS.map(([, items]) => items);
  return (
    <>
      <p className="body">{t(about[0][1])}</p>
      <section className="stack8"><h2 className="h2">{t('שאלות נפוצות')}</h2><Questions items={[...about.slice(1), ...renters.slice(0, 3), owners[0]]} /></section>
    </>
  );
}

const Faq = () => GROUPS.map(([title, items]) => <section key={title} className="stack8"><h2 className="h2">{t(title)}</h2><Questions items={items} /></section>);
const How = () => <><Steps title="שוכרות שמלה" steps={RENT} /><Steps title="משכירות שמלה" steps={LEND} /></>;

export default function ClosedInfo({ page }) {
  const topic = landingAt(page.path);
  const links = [['/', 'בית'], ['/how', 'איך זה עובד'], ['/faq', 'שאלות נפוצות'], ...LANDING.map((p) => [p.path, p.name])];
  return (
    <article className="gate-info stack22">
      <h1 className="h1">{page.title}</h1>
      {topic ? <Topic p={topic} /> : page.path === '/how' ? <How /> : page.path === '/faq' ? <Faq /> : <Home />}
      <nav className="wrap8" aria-label={t('עוד באתר')}>
        {links.filter(([path]) => path !== page.path).map(([path, name]) => <a key={path} href={path} className="landlink">{t(name)}</a>)}
      </nav>
      <CookieLink />
    </article>
  );
}
