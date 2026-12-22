// Wraps Hebrew texts in t(): JSX text, string literals, template literals, JSX attribute strings.
// Usage: node i18n_codemod.mjs [--write] files...
// Prints every key; with --write rewrites the files in place (source positions, formatting kept).
import fs from 'fs';
import { parse } from '@babel/parser';
import _traverse from '@babel/traverse';
const traverse = _traverse.default || _traverse;

const HE = /[\u0590-\u05FF]/;
const write = process.argv.includes('--write');
const files = process.argv.slice(2).filter((a) => !a.startsWith('--'));
// constants whose Hebrew values are data (saved in the database or compared): never translated here
const DATA_CONSTS = new Set(['CATEGORIES', 'SIZES', 'LENGTHS', 'COLORS', 'SLEEVES', 'CONDITIONS', 'CITIES']);
// functions handled by hand (dates, money)
const SKIP_FUNCS = new Set(['fmtRange', 'fmtDay', 'fmtTime', 'timeAgo', 'ils', 'agorot', 'fmtHeight']);
const allKeys = new Map();

for (const file of files) {
  const src = fs.readFileSync(file, 'utf8');
  const ast = parse(src, { sourceType: 'module', plugins: ['jsx'] });
  const edits = [];
  const keys = [];
  const add = (start, end, text, key) => { edits.push({ start, end, text }); keys.push(key); };

  const skip = (path) => {
    // inside t(...) already
    if (path.findParent((p) => p.isCallExpression() && p.node.callee.type === 'Identifier' && p.node.callee.name === 't')) return true;
    // inside a data constant or a hand-made function
    const decl = path.findParent((p) => p.isVariableDeclarator() && p.parentPath.parentPath?.isProgram?.() || (p.isVariableDeclarator() && p.parentPath.parentPath?.isExportNamedDeclaration?.()));
    if (decl && decl.node.id.type === 'Identifier' && DATA_CONSTS.has(decl.node.id.name)) return true;
    const fn = path.findParent((p) => p.isFunctionDeclaration() || (p.isVariableDeclarator() && (p.node.init?.type === 'ArrowFunctionExpression')));
    const fname = fn?.node.id?.name;
    if (fname && SKIP_FUNCS.has(fname)) return true;
    // comparisons and switch cases are data
    const parent = path.parent;
    if (parent.type === 'BinaryExpression' && ['===', '!==', '==', '!='].includes(parent.operator)) return true;
    if (parent.type === 'SwitchCase' && parent.test === path.node) return true;
    if (parent.type === 'ImportDeclaration') return true;
    if ((parent.type === 'ObjectProperty' || parent.type === 'ObjectMethod') && parent.key === path.node && !parent.computed) return true;
    return false;
  };

  traverse(ast, {
    JSXText(path) {
      const raw = src.slice(path.node.start, path.node.end);
      if (!HE.test(raw)) return;
      if (skip(path)) return;
      const a = raw.search(/\S/);
      const b = raw.length - raw.split('').reverse().join('').search(/\S/);
      const inner = raw.slice(a, b);
      if (inner.includes('&')) { console.error(`ENTITY ${file}: ${inner}`); return; }
      const key = inner.replace(/\s*\n\s*/g, ' ');
      add(path.node.start + a, path.node.start + b, `{t(${JSON.stringify(key)})}`, key);
    },
    StringLiteral(path) {
      if (!HE.test(path.node.value)) return;
      if (skip(path)) return;
      const key = path.node.value;
      const isAttr = path.parent.type === 'JSXAttribute';
      add(path.node.start, path.node.end, isAttr ? `{t(${JSON.stringify(key)})}` : `t(${JSON.stringify(key)})`, key);
    },
    TemplateLiteral(path) {
      const cooked = path.node.quasis.map((q) => q.value.cooked).join('');
      if (!HE.test(cooked)) return;
      if (path.parent.type === 'TaggedTemplateExpression') return;
      if (skip(path)) return;
      let key = '';
      path.node.quasis.forEach((q, i) => {
        key += q.value.cooked.replace(/[{}]/g, (c) => c);
        if (i < path.node.expressions.length) key += `{${i}}`;
      });
      const exprs = path.node.expressions.map((e) => src.slice(e.start, e.end));
      const call = exprs.length ? `t(${JSON.stringify(key)}, [${exprs.join(', ')}])` : `t(${JSON.stringify(key)})`;
      add(path.node.start, path.node.end, call, key);
      path.skip();
    },
  });

  if (!edits.length) continue;
  edits.sort((x, y) => y.start - x.start);
  // nested edits (a literal inside a template already replaced) are dropped
  const kept = [];
  for (const e of edits) {
    if (kept.some((k) => e.start >= k.start && e.end <= k.end)) continue;
    kept.push(e);
  }
  let out = src;
  for (const e of kept) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  if (!/import \{[^}]*\bt\b[^}]*\} from '[^']*i18n\.js'/.test(out)) {
    const rel = file.includes('/pages/admin/') ? '../../lib/i18n.js' : file.includes('/lib/') ? './i18n.js' : file.endsWith('src/main.jsx') ? './lib/i18n.js' : '../lib/i18n.js';
    const lastImport = [...out.matchAll(/^import .*?;$/gms)].pop();
    const at = lastImport ? lastImport.index + lastImport[0].length : 0;
    out = out.slice(0, at) + `\nimport { t } from '${rel}';` + out.slice(at);
  }
  keys.forEach((k) => allKeys.set(k, (allKeys.get(k) || 0) + 1));
  console.error(`${file}: ${kept.length} texts`);
  if (write) fs.writeFileSync(file, out);
}
console.error(`unique keys: ${allKeys.size}`);
