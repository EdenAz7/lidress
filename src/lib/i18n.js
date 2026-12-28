// The site's language: Hebrew (the source texts), English or French.
// Texts are written in Hebrew in the code and wrapped in t(). The dictionaries map each Hebrew text to
// its translation; a text with no translation stays in Hebrew. Changing the language reloads the page,
// so every text (also those prepared when a file loads) comes out in the new language.
// Only the dictionary in use is downloaded: main.jsx waits for loadLang() before it loads the site.

const KEY = 'lidress_lang';
export const LANGS = [
  { code: 'he', label: 'עברית', short: 'עב' },
  { code: 'en', label: 'English', short: 'EN' },
  { code: 'fr', label: 'Français', short: 'FR' },
];

function initial() {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'he' || v === 'en' || v === 'fr') return v;
  } catch { /* storage blocked */ }
  return 'he';
}

export const lang = initial();
export const dir = lang === 'he' ? 'rtl' : 'ltr';
export const locale = lang === 'he' ? 'he-IL' : lang === 'fr' ? 'fr-FR' : 'en-GB';
let dict = null;
export async function loadLang() {
  if (lang === 'he') return;
  try {
    dict = (lang === 'en' ? await import('../i18n/en.json') : await import('../i18n/fr.json')).default;
  } catch (e) { console.error(e); }   // the site still works, in Hebrew
}

if (typeof document !== 'undefined') {
  document.documentElement.lang = lang;
  document.documentElement.dir = dir;
}

// A Hebrew letter joined to a word (ל, מ, ב, ש…) takes a hyphen before a name in Latin letters: ל-David, but לדנה.
// before = what is already written, word = what comes right after it.
export const joined = (before, word) => (/[א-ת]$/.test(before || '') && /^[A-Za-zÀ-ɏ]/.test(word || '') ? `-${word}` : word);

// t('שלום {name}', { name }) or, for texts with parts in order, t('{0} אישרה', [name]).
export function t(s, vars) {
  if (s == null) return s;
  let out = dict?.[s] || s;
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k, at, all) => (vars[k] == null ? m : joined(all.slice(0, at), vars[k])));
  return out;
}

export function setLang(code) {
  if (code === lang) return;
  try { localStorage.setItem(KEY, code); } catch { /* storage blocked */ }
  // Go to the top first and don't let the browser bring back the old scroll position after the reload:
  // on iPhone (installed app) the elements fixed to the screen, like the bottom bar, were left drawn below it.
  try { window.history.scrollRestoration = 'manual'; } catch { /* not supported */ }
  window.scrollTo(0, 0);
  window.location.reload();
}
