import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// main.jsx loads the site in a second step (after the language), so tell the browser about those files up front.
const preloadApp = {
  name: 'preload-app',
  transformIndexHtml: {
    order: 'post',
    handler(html, { bundle }) {
      const app = bundle && Object.values(bundle).find((c) => c.type === 'chunk' && c.name === 'App');
      if (!app) return html;
      const files = [app.fileName, ...app.imports];
      return files.filter((f) => !html.includes(f)).map((f) => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: './' + f }, injectTo: 'head' }));
    },
  },
};

export default defineConfig({
  plugins: [react(), preloadApp],
  base: './',
  build: {
    rollupOptions: {
      output: {
        // the libraries rarely change: in a file of their own they stay cached between versions
        manualChunks: (id) => (/node_modules\/(react|react-dom|scheduler|react-router|react-router-dom|@remix-run|@supabase)\//.test(id) ? 'vendor' : undefined),
      },
    },
  },
});
