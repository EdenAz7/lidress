// Step 1, after `vite build`: draws the pages Google may show (lib/seo.js) as plain HTML and saves them, with the
// built index.html, in <dist>/seo.json: as they are when the site is open, and what is shown while it is closed. Step 2 (pages.mjs) turns that into the page files.
// usage: node tools/seo/render.mjs [dist folder]
import fs from 'fs';
import os from 'os';
import path from 'path';
import { pathToFileURL, fileURLToPath } from 'url';
import { build } from 'vite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dist = path.resolve(process.argv[2] || path.join(ROOT, 'dist'));
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'lidress-render-'));

await build({
  root: ROOT, logLevel: 'error',
  ssr: { noExternal: true },
  build: { ssr: 'src/entry-render.jsx', outDir: out, emptyOutDir: true, copyPublicDir: false, rollupOptions: { output: { format: 'es', entryFileNames: 'render.mjs', manualChunks: undefined } } },
});
const { render, renderClosed, questions } = await import(pathToFileURL(path.join(out, 'render.mjs')));
const { PAGES } = await import(pathToFileURL(path.join(ROOT, 'src/lib/seo.js')));

const draw = (list, how) => Object.fromEntries(list.map((p) => {
  const html = how(p.path);
  if (!html.includes('<main')) throw new Error(`${p.path} came out empty: ${html.slice(0, 200)}`);
  return [p.path, html];
}));
const bodies = draw(PAGES, render), closedBodies = draw(PAGES.filter((p) => p.soon), renderClosed);
fs.writeFileSync(path.join(dist, 'seo.json'), JSON.stringify({ shell: fs.readFileSync(path.join(dist, 'index.html'), 'utf8'), bodies, closedBodies, questions }));
fs.rmSync(out, { recursive: true, force: true });
console.log('rendered', Object.keys(bodies).length, 'pages');
process.exit(0);   // the site's code keeps a connection to the server open
