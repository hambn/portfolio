// The app is written against React's API and runs on Preact (preact/compat),
// which ships a fraction of the bytes. Both the browser build (vite.config.js)
// and the prerenderer (prerender/app.mjs) resolve these, so the HTML a page is
// rendered with and the code that hydrates it are the same library. `react`
// and `react-dom/client` go through src/compat, which adds the hydration
// behaviour of useSyncExternalStore that Preact leaves out.
import { fileURLToPath } from 'node:url';

const compat = (file) => fileURLToPath(new URL(`../src/compat/${file}`, import.meta.url));

export const preactAlias = [
  { find: /^react-dom\/server$/, replacement: 'preact/compat/server' },
  { find: /^react-dom\/client$/, replacement: compat('react-dom-client.js') },
  { find: /^react-dom$/, replacement: 'preact/compat' },
  { find: /^react$/, replacement: compat('react.js') },
];
