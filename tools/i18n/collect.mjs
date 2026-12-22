// Collects every t("...") key in the site's source, plus Hebrew messages the database raises.
import fs from 'fs';
import path from 'path';
import { parse } from '@babel/parser';
import _traverse from '@babel/traverse';
const traverse = _traverse.default || _traverse;
import { fileURLToPath } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src');
const keys = new Map();
function walk(dir) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) { if (f !== 'admin' && f !== 'i18n') walk(p); continue; }
    if (!/\.(jsx?|mjs)$/.test(f) || p.includes('/pages/admin/')) continue;
    const src = fs.readFileSync(p, 'utf8');
    const ast = parse(src, { sourceType: 'module', plugins: ['jsx'] });
    traverse(ast, {
      CallExpression(q) {
        const n = q.node;
        if (n.callee.type === 'Identifier' && n.callee.name === 't' && n.arguments[0]?.type === 'StringLiteral') {
          const k = n.arguments[0].value;
          if (!keys.has(k)) keys.set(k, path.relative(ROOT, p));
        }
      },
    });
  }
}
walk(ROOT);
// data values shown with t(value)
const fmt = fs.readFileSync(ROOT + '/lib/format.js', 'utf8');
for (const name of ['CATEGORIES', 'SIZES', 'LENGTHS', 'COLORS', 'SLEEVES', 'CONDITIONS']) {
  const m = fmt.match(new RegExp(`export const ${name} = \\[([\\s\\S]*?)\\];`));
  for (const v of m[1].matchAll(/'([^']+)'/g)) if (/[\u0590-\u05FF]/.test(v[1]) && !keys.has(v[1])) keys.set(v[1], 'data:' + name);
}
// messages raised by the database (shown through errorText)
const sqlDir = path.resolve(ROOT, '../supabase');
for (const f of fs.readdirSync(sqlDir)) {
  if (!f.endsWith('.sql') || f.startsWith('selftest')) continue;
  const s = fs.readFileSync(path.join(sqlDir, f), 'utf8');
  for (const m of s.matchAll(/raise exception '([^']*[\u0590-\u05FF][^']*)'/g)) {
    if (!m[1].includes('%') && !keys.has(m[1])) keys.set(m[1], 'sql:' + f);
  }
}
// texts passed through a variable (t(label)): every Hebrew literal in these files is a key too
for (const f of ['pages/HowItWorks.jsx', 'pages/Support.jsx', 'pages/Faq.jsx', 'components/A11yMenu.jsx', 'components/RentalProblems.jsx', 'lib/landing.js']) {
  const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
  for (const m of s.matchAll(/'([^'\n]*[\u0590-\u05FF][^'\n]*)'/g)) if (!m[1].includes('t("') && !keys.has(m[1])) keys.set(m[1], f);
}
// reasons for a report: kept with the admin's labels, shown on the site with t()
const adm = fs.readFileSync(ROOT + '/lib/admin.js', 'utf8').match(/REPORT_REASONS = \{([\s\S]*?)\};/)[1];
for (const m of adm.matchAll(/'([^']*[\u0590-\u05FF][^']*)'/g)) if (!keys.has(m[1])) keys.set(m[1], 'lib/admin.js');
const en = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n/en.json'), 'utf8'));
const fr = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n/fr.json'), 'utf8'));
const missing = [...keys.entries()].filter(([k]) => !en[k] || !fr[k]).map(([k, where]) => ({ k, where, en: en[k] || '', fr: fr[k] || '' }));
fs.writeFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'missing.json'), JSON.stringify(missing, null, 1));
console.log('texts:', keys.size, '| missing a translation:', missing.length, missing.length ? '(see tools/i18n/missing.json)' : '');
