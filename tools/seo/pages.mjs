// Writes the page files: one HTML file for every address (GitHub Pages serves how.html at /how), each with its own
// name, description and content, one for every dress, and sitemap.xml, robots.txt and llms.txt.
//
// usage: node tools/seo/pages.mjs <site folder> [--data <file.json>] [--changed <file>]
//
// The folder is a built site with seo.json in it (render.mjs). It runs in two places: tools/deploy.sh runs it on the
// new build, and .github/workflows/pages.yml runs it every half hour on what is live, so new dresses get a page,
// removed ones lose it, and opening or closing the site takes effect. It asks the live server two things: is the site
// open (site_gate), and which dresses are public. When the server can't be reached (deploying from a computer that
// blocks it), it keeps what the live site knew last (seo-state.json). Not known = closed.
//
// While the site is closed ("בשיפוצים"), only the general pages (soon: true in lib/seo.js) are for Google, with what a
// visitor sees on them then: the "under construction" card and their texts. Every other page says noindex and has no
// content, and there is no page for a dress.
// The output depends only on the data, so no change on the site means no change in the files.
import fs from 'fs';
import path from 'path';
import { SITE, PAGES, APP_PATHS, fullTitle, dressTitle } from '../../src/lib/seo.js';
import { LANDING, matches } from '../../src/lib/landing.js';
import { SUPABASE_URL, SUPABASE_KEY, SUPPORT_EMAIL, CONTACT_EMAIL, INSTAGRAM_URL, TIKTOK_URL, FACEBOOK_URL } from '../../src/config.js';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i < 0 ? null : args.splice(i, 2)[1]; };
const dataFile = opt('--data'), changedFile = opt('--changed');
const dir = args[0];
if (!dir || !fs.existsSync(path.join(dir, 'seo.json'))) { console.error('usage: node tools/seo/pages.mjs <site folder with seo.json>'); process.exit(1); }
const { shell, bodies, closedBodies = {}, questions } = JSON.parse(fs.readFileSync(path.join(dir, 'seo.json'), 'utf8'));

/* ---------- what is public right now ---------- */
const FIELDS = 'id, owner_id, title, description, category, size, sizes, color, length, sleeve, modest, brand, condition, price_event, price_extra_day, deposit, cleaning, city, model_height, bust, waist, hips, min_days, max_days, status, is_sample, created_at, updated_at, listing_images(id, url, thumb_url, position, alt), owner:profiles!listings_owner_id_fkey(first_name)';
async function ask(url, init = {}) {
  const res = await fetch(SUPABASE_URL + url, { ...init, headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`${url.split('?')[0]}: ${res.status} ${(await res.text()).slice(0, 200)}`);
  return res.json();
}
async function live() {
  const gate = await ask('/rest/v1/rpc/site_gate', { method: 'POST', body: '{}' });
  if (typeof gate?.maintenance !== 'boolean') throw new Error('site_gate: no answer');
  if (gate.maintenance) return { open: false, listings: [] };
  const listings = [];
  for (let from = 0; ; from += 500) {
    const page = await ask(`/rest/v1/listings?select=${encodeURIComponent(FIELDS.replace(/\s/g, ''))}&status=eq.active&is_sample=eq.false&hidden_at=is.null&order=created_at.desc,id&limit=500&offset=${from}`);
    listings.push(...page);
    if (page.length < 500) break;
  }
  return { open: true, listings };
}
const stateFile = path.join(dir, 'seo-state.json');
async function currentState() {
  if (dataFile) return JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  try { return await live(); } catch (e) { console.log('the server was not reached:', e.message); }
  try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { return { open: false, listings: [] }; }
}
const { open, listings } = await currentState();
const pics = (l) => (l.listing_images || []).slice().sort((a, b) => a.position - b.position);
const abs = (url) => (/^https?:/.test(url) ? url : `${SITE}/${url}`);

/* ---------- pieces of HTML ---------- */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inScript = (o) => JSON.stringify(o).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, ' ');
const ils = (n) => `${Number(n || 0).toLocaleString('he-IL')} ₪`;
const sizes = (l) => (l.sizes?.length ? l.sizes : l.size ? [l.size] : []);
const sizeText = (l) => { const s = sizes(l); return !s.length ? '' : s.length === 1 ? `מידה ${s[0]}` : `מידות ${s.join(', ')}`; };
const short = (s, n) => { const x = String(s || '').replace(/\s+/g, ' ').trim(); return x.length <= n ? x : x.slice(0, n - 1).replace(/\s\S*$/, '') + '…'; };

const card = (l) => {
  const im = pics(l)[0];
  return `<div class="lcard"><a class="lcard-link" href="/d/${esc(l.id)}"><div class="lcard-img">${im ? `<img src="${esc(abs(im.thumb_url || im.url))}" alt="${esc(l.title)}" loading="lazy"/>` : ''}</div>`
    + `<span class="lcard-title">${esc(l.title)}</span><span class="lcard-price">${esc(ils(l.price_event))} <small>לאירוע</small></span><span class="lcard-meta">${esc([sizeText(l), l.city].filter(Boolean).join(' · '))}</span></a></div>`;
};

// The page is drawn without the dresses, with a spinner in their place.
const SPINNER = /<div class="loader" role="status">.*?<\/div>/;
function withDresses(body, list) {
  if (!SPINNER.test(body)) return body;
  if (!list.length) return body.replace(SPINNER, '');
  // the home page keeps its (still empty) grid right after the spinner
  const cards = list.map(card).join('');
  const out = body.replace(SPINNER, '');
  return out.includes('<div class="grid2 gap-cards"></div>')
    ? out.replace('<div class="grid2 gap-cards"></div>', () => `<div class="grid2 gap-cards">${cards}</div>`)
    : body.replace(SPINNER, () => `<div class="grid2 gap-cards">${cards}</div>`);
}

function dressText(l) {
  const body = [['חזה', l.bust], ['מותן', l.waist], ['ירכיים', l.hips]].filter(([, v]) => v).map(([k, v]) => `${k} ${v} ס״מ`).join(', ');
  return [
    ['מחיר', `${ils(l.price_event)} ל-${Math.min(l.cleaning === 'renter' ? 7 : 5, l.max_days || 99)} ימי עסקים${l.price_extra_day ? `, וכל יום עסקים נוסף ${ils(l.price_extra_day)}` : ''}`],
    ['פיקדון', l.deposit ? `${ils(l.deposit)}, תפיסת מסגרת ולא חיוב` : ''],
    ['מידה', sizes(l).join(', ')], ['היקפים', body], ['צבע', l.color], ['אורך', l.length], ['שרוול', l.sleeve], ['סגנון', l.modest ? 'צנוע' : ''],
    ['מותג', l.brand], ['מצב', l.condition], ['ניקוי', l.cleaning === 'included' ? 'כלול במחיר' : 'השוכרת מחזירה אחרי ניקוי יבש'], ['איסוף', l.city],
  ].filter(([, v]) => v);
}
function dressBody(l) {
  const kind = LANDING.find((p) => p.filter?.category === l.category);
  const im = pics(l);
  return `<div class="shell"><header class="topnav"><div class="topnav-in"><a href="/" class="topnav-logo"><img src="/brand/logo_word.png" alt="LiDress Showroom"/></a></div></header>`
    + `<main class="page wide has-footer listing-page"><div class="listing-cols"><div class="gallery"><div class="gallery-track">${im.map((x, i) => `<img src="${esc(abs(x.url))}" alt="${esc(x.alt ? `${l.title}: ${x.alt}` : `${l.title}, תמונה ${i + 1} מתוך ${im.length}`)}"${i ? ' loading="lazy"' : ''}/>`).join('')}</div></div>`
    + `<div class="pad stack18"><h1 class="h1">${esc(l.title)}</h1><ul class="bullets">${dressText(l).map(([k, v]) => `<li><strong>${k}:</strong> ${esc(v)}</li>`).join('')}</ul>`
    + `${l.description ? `<p class="body">${esc(l.description)}</p>` : ''}<p><a class="btn btn-primary" href="/d/${esc(l.id)}/book">בקשת השכרה</a></p>`
    + `<p>${kind ? `<a href="${kind.path}">עוד ${esc(kind.name)}</a> · ` : ''}<a href="/catalog">לקטלוג</a> · <a href="/how">איך זה עובד</a></p></div></div></main></div>`;
}

/* ---------- facts in the format search engines read (schema.org) ---------- */
const social = [INSTAGRAM_URL, TIKTOK_URL, FACEBOOK_URL].filter(Boolean);
const ORG = {
  '@type': 'Organization', '@id': `${SITE}/#org`, name: 'LiDress Showroom', alternateName: 'LiDress', url: `${SITE}/`, logo: `${SITE}/brand/app-512.png`,
  description: PAGES[0].desc, email: CONTACT_EMAIL, areaServed: { '@type': 'Country', name: 'ישראל' }, sameAs: social,
  contactPoint: [['customer support', SUPPORT_EMAIL], ['general inquiries', CONTACT_EMAIL]].map(([contactType, email]) => (
    { '@type': 'ContactPoint', contactType, email, availableLanguage: ['he', 'en', 'fr'] })),
};
const crumbs = (...steps) => ({
  '@type': 'BreadcrumbList',
  itemListElement: [['LiDress', '/'], ...steps].map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + p })),
});
const listOf = (list) => ({ '@type': 'ItemList', itemListElement: list.map((l, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE}/d/${l.id}`, name: l.title })) });
function dressFacts(l) {
  const kind = LANDING.find((p) => p.filter?.category === l.category);
  return [
    {
      '@type': 'Product', '@id': `${SITE}/d/${l.id}#dress`, name: l.title, description: short(l.description, 500) || dressDesc(l), image: pics(l).map((x) => abs(x.url)),
      category: l.category ? `שמלת ${l.category}` : 'שמלה', color: l.color || undefined, size: sizes(l).join(', ') || undefined, brand: l.brand ? { '@type': 'Brand', name: l.brand } : undefined,
      offers: {
        '@type': 'Offer', url: `${SITE}/d/${l.id}`, price: l.price_event, priceCurrency: 'ILS', availability: 'https://schema.org/InStock',
        itemCondition: l.condition === 'חדשה עם תווית' ? 'https://schema.org/NewCondition' : 'https://schema.org/UsedCondition',
        businessFunction: 'http://purl.org/goodrelations/v1#LeaseOut', availableAtOrFrom: l.city ? { '@type': 'Place', address: { '@type': 'PostalAddress', addressLocality: l.city, addressCountry: 'IL' } } : undefined,
        priceSpecification: { '@type': 'UnitPriceSpecification', price: l.price_event, priceCurrency: 'ILS', unitText: 'השכרה לאירוע' },
      },
    },
    crumbs(['קטלוג שמלות', '/catalog'], ...(kind ? [[kind.name, kind.path]] : []), [l.title, `/d/${l.id}`]),
  ];
}
function pageFacts(p, list) {
  const g = [];
  if (p.path === '/') g.push(ORG, { '@type': 'WebSite', '@id': `${SITE}/#site`, url: `${SITE}/`, name: 'LiDress Showroom', alternateName: ['LiDress', 'לידרס'], inLanguage: 'he', publisher: { '@id': `${SITE}/#org` } });
  else g.push(crumbs([p.name || p.title, p.path]));
  if (questions[p.path]) g.push({ '@type': 'FAQPage', mainEntity: questions[p.path].map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
  if (list?.length) g.push(listOf(list));
  return g;
}
const dressDesc = (l) => short([`${dressTitle(l)}, ${ils(l.price_event)} לאירוע`, sizeText(l), l.color, l.description].filter(Boolean).join('. '), 158);

/* ---------- the files ---------- */
const files = new Map();
const HEAD = /<!--page-->[\s\S]*?<!--\/page-->/;
if (!HEAD.test(shell) || !shell.includes('<div id="root"></div>')) throw new Error('index.html changed: the page part was not found');
const SOON = 'נפתח בקרוב.';
const inGoogle = (p) => !p.noindex && (open || !!closedBodies[p.path]);
function page({ url, title, desc = PAGES[0].desc, image, noindex, facts, body, data }) {
  const head = [
    `<title>${esc(title)}</title>`,
    noindex && '<meta name="robots" content="noindex" />',
    `<meta name="description" content="${esc(desc)}" />`,
    `<link rel="canonical" href="${esc(SITE + url)}" />`,
    `<meta property="og:type" content="${image ? 'product' : 'website'}" />`,
    '<meta property="og:site_name" content="LiDress Showroom" />',
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(desc)}" />`,
    `<meta property="og:url" content="${esc(SITE + url)}" />`,
    `<meta property="og:image" content="${esc(image || `${SITE}/brand/share.jpg`)}" />`,
    ...(image ? [] : ['<meta property="og:image:width" content="1200" />', '<meta property="og:image:height" content="630" />', '<meta property="og:image:alt" content="הלוגו של LiDress Showroom" />']),
    '<meta property="og:locale" content="he_IL" />',
    '<meta name="twitter:card" content="summary_large_image" />',
    facts?.length && `<script type="application/ld+json">${inScript({ '@context': 'https://schema.org', '@graph': facts })}</script>`,
    data && `<script type="application/json" id="page-data">${inScript({ path: url, ...data })}</script>`,
  ].filter(Boolean).join('\n    ');
  let html = shell.replace(HEAD, () => head);
  html = html.replace('<html ', `<html data-site="${open ? 'open' : 'closed'}" `);
  if (body) html = html.replace('<div id="root"></div>', () => `<div id="root">${body}</div>`);
  return html;
}
const fileOf = (url) => (url === '/' ? 'index.html' : `${url.slice(1)}.html`);

const forPage = (p) => {
  if (p.path === '/') return listings.slice(0, 8);
  if (p.path === '/catalog') return listings.slice(0, 24);
  const f = LANDING.find((x) => x.path === p.path)?.filter;
  return f ? listings.filter((l) => matches(l, f)).slice(0, 8) : null;
};
for (const p of PAGES) {
  const list = open ? forPage(p) : null, show = inGoogle(p);
  files.set(fileOf(p.path), page({
    url: p.path, title: fullTitle(p.title), desc: p.desc && (open ? p.desc : `${SOON} ${p.desc}`), noindex: !show, facts: show ? pageFacts(p, list) : null,
    body: !open ? closedBodies[p.path] : list ? withDresses(bodies[p.path], list) : bodies[p.path], data: list?.length ? { listings: list } : null,
  }));
}
for (const url of APP_PATHS) files.set(fileOf(url), page({ url, title: fullTitle(), noindex: true }));
files.set('404.html', page({ url: '/', title: fullTitle(), noindex: true }));   // every other address: the site opens and finds the page itself
if (open) {
  for (const l of listings) {
    const url = `/d/${l.id}`;
    files.set(fileOf(url), page({ url, title: fullTitle(dressTitle(l)), desc: dressDesc(l), image: pics(l)[0] && abs(pics(l)[0].url), facts: dressFacts(l), body: dressBody(l), data: { listing: l } }));
  }
  // The closet of each owner, only so that a link she shares opens with its name and a picture. Not for Google: the dresses have pages of their own.
  const closets = new Map();
  for (const l of listings) closets.set(l.owner_id, [...(closets.get(l.owner_id) || []), l]);
  for (const hers of closets.values()) {
    const url = `/u/${hers[0].owner_id}`, name = hers[0].owner?.first_name, im = pics(hers[0])[0];
    files.set(fileOf(url), page({ url, title: fullTitle(name ? `הארון של ${name}` : 'שמלות להשכרה'), desc: `שמלות להשכרה: ${short(hers.map((l) => l.title).join(', '), 130)}`, image: im && abs(im.url), noindex: true }));
  }
}

const shown = PAGES.filter(inGoogle);
if (shown.length) {
  files.set('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${[
    ...shown.map((p) => `<url><loc>${SITE}${p.path}</loc></url>`),
    ...listings.map((l) => `<url><loc>${SITE}/d/${esc(l.id)}</loc><lastmod>${esc(String(l.updated_at || l.created_at).slice(0, 10))}</lastmod>${pics(l).slice(0, 5).map((x) => `<image:image><image:loc>${esc(abs(x.url))}</image:loc></image:image>`).join('')}</url>`),
  ].join('\n')}\n</urlset>\n`);
  files.set('llms.txt', [
    '# LiDress Showroom', '', `> ${PAGES[0].desc}`, '', ...(open ? [] : ['האתר עוד לא פתוח לקהל: כרגע מופיע בו מסך "בשיפוצים", ואי אפשר עדיין להזמין או לפרסם שמלה. נפתח בקרוב.', '']),
    '## עמודים', ...shown.map((p) => `- [${p.name || p.title}](${SITE}${p.path}): ${p.desc}`), '',
    '## שאלות ותשובות', ...questions['/faq'].map(([q, a]) => `- **${q}** ${a}`), '',
    `תמיכה: ${SUPPORT_EMAIL}`, `יצירת קשר: ${CONTACT_EMAIL}`, '',
  ].join('\n'));
}
files.set('robots.txt', ['User-agent: *', 'Disallow: /preview/', ...(shown.length ? ['', `Sitemap: ${SITE}/sitemap.xml`] : []), ''].join('\n'));
files.set('seo-state.json', JSON.stringify({ open, listings }));

// Write only what changed, and take away what is no longer there.
const changed = [];
const urlOf = (f) => (f === 'index.html' ? '/' : `/${f.replace(/\.html$/, '')}`);
for (const [f, text] of files) {
  const to = path.join(dir, f);
  if (fs.existsSync(to) && fs.readFileSync(to, 'utf8') === text) continue;
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, text);
  changed.push(f);
}
const inside = (sub) => (fs.existsSync(path.join(dir, sub)) ? fs.readdirSync(path.join(dir, sub)).map((x) => `${sub}/${x}`) : []);
for (const f of [...inside('d'), ...inside('u'), 'sitemap.xml', 'llms.txt']) {
  if (files.has(f) || !fs.existsSync(path.join(dir, f))) continue;
  fs.rmSync(path.join(dir, f));
  changed.push(f);
}
const publicUrls = new Set([...shown.map((p) => p.path), ...listings.map((l) => `/d/${l.id}`)]);
if (changedFile) fs.writeFileSync(changedFile, changed.filter((f) => f.startsWith('d/') || publicUrls.has(urlOf(f))).map((f) => SITE + urlOf(f)).join('\n'));
console.log(`${open ? 'open' : 'closed'}: ${files.size} files, ${listings.length} dresses, ${changed.length} changed`);
