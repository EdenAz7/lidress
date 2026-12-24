// Draws a page as plain HTML, for the page files (tools/seo/render.mjs). Never part of the site itself.
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import { App } from './App.jsx';
import { Closed } from './components/SiteGate.jsx';
import { LANDING } from './lib/landing.js';
import { GROUPS } from './pages/Faq.jsx';

export const render = (path) => renderToString(<StaticRouter location={path}><App /></StaticRouter>);
export const renderClosed = (path) => renderToString(<Closed pathname={path} />);   // the same page while the site is closed
// questions and answers that are on the page, for the search engines' own format
export const questions = {
  '/faq': GROUPS.flatMap(([, items]) => items),
  ...Object.fromEntries(LANDING.map((p) => [p.path, p.qa])),
};
