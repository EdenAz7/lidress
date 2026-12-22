import './styles.css';
import { loadLang } from './lib/i18n.js';

// The words come first and the site after them: many texts are prepared while its files load.
loadLang().then(() => import('./App.jsx')).then((app) => app.start()).catch((e) => {
  console.error(e);
  document.documentElement.classList.remove('wait');
  // plain text on purpose: this is what is left when the site's own files didn't arrive
  document.getElementById('root').innerHTML = '<div class="boot-fail"><p>האתר לא נטען. כדאי לבדוק את החיבור לאינטרנט ולנסות שוב.</p><p lang="en" dir="ltr">The site did not load. Check your connection and try again.</p><button class="btn btn-primary" onclick="location.reload()">טעינה מחדש · Reload</button></div>';
});
