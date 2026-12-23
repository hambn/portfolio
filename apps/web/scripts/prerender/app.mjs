// The app's own code, loaded once for static rendering without starting an
// HTTP server.
import { createServer } from 'vite';
import { preactAlias } from '../preact-alias.mjs';
import { BASE, projects, root } from './site.mjs';

const server = await createServer({
  root,
  configFile: false,
  base: BASE || '/',
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: 'custom',
  resolve: { alias: preactAlias },
  // Only SSR runs here, so nothing needs pre-bundling. Left on, the optimizer
  // rewrites the cache a running `npm run dev` serves from, which then answers
  // 504 and shows a blank page until it is restarted.
  optimizeDeps: { noDiscovery: true, include: [] },
  esbuild: { jsx: 'transform', jsxFactory: 'React.createElement', jsxFragment: 'React.Fragment' },
});
let entry;
let api;
try {
  entry = await server.ssrLoadModule('/src/entry-server.jsx');
  api = await server.ssrLoadModule('/src/lib/api.js');
} finally {
  await server.close();
}

export const { render } = entry;
export const { avatarImage, API_BASE } = api;
// The featured cards as content alone describes them: what a crawler reads.
export const featured = entry.featuredProjects(projects);
