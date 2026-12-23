import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { cpSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { buildBlogIndex } from './scripts/blog-index.mjs';
import { postMarkdown } from './scripts/post-markdown.mjs';
import { renderPost } from './scripts/render-post.mjs';
import './scripts/build-info.mjs';
import { preactAlias } from './scripts/preact-alias.mjs';

// Editable content lives at the repo root (content/) because the API reads it
// too. The site serves it at <base>/contents/ exactly as if it sat in public/.
const contentDir = fileURLToPath(new URL('../../content', import.meta.url));
const blogsDir = join(contentDir, 'blogs');
const CONTENTS = 'contents/';
const INDEX_PATH = 'blogs/blog-data.json';
// The posts' text, for the blog's search: fetched when the field is first used.
const SEARCH_PATH = 'blogs/search.json';
// One rendered post per file: what the blog fetches when a post is opened from
// another page (a post's own page already carries its HTML).
const POST_PATH = /^blogs\/posts\/([a-z0-9][a-z0-9-]*)\.json$/;
const MARKDOWN_PATH = /^blog\/([a-z0-9][a-z0-9-]*)\.md$/;
const postFile = (post) => JSON.stringify({ html: renderPost(post.body) });
const TYPES = {
  '.json': 'application/json',
  '.md': 'text/markdown; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
};

// Serves content/ at <base>/contents/ in dev and copies it into dist/contents/
// at build. The blog index, its search text and each post's rendered HTML are built from the .md
// files — never written to disk. In dev a middleware serves them fresh per
// request; at build they're emitted as assets.
function contentPlugin() {
  let outDir;
  return {
    name: 'content',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      const prefix = server.config.base + CONTENTS;
      server.middlewares.use((req, res, next) => {
        let pathname;
        try {
          pathname = decodeURIComponent((req.url || '').split('?')[0]);
        } catch {
          return next();
        }
        // The Markdown copy of a post, which the build writes as a file.
        const copy = pathname.startsWith(server.config.base)
          ? MARKDOWN_PATH.exec(pathname.slice(server.config.base.length))?.[1]
          : null;
        if (copy) {
          const post = JSON.parse(buildBlogIndex(blogsDir).json).find((p) => p.slug === copy);
          if (!post) return next();
          res.setHeader('Content-Type', TYPES['.md']);
          res.end(postMarkdown(post));
          return;
        }
        if (!pathname.startsWith(prefix)) return next();
        const path = pathname.slice(prefix.length);
        if (path === INDEX_PATH) {
          res.setHeader('Content-Type', 'application/json');
          res.end(buildBlogIndex(blogsDir).index);
          return;
        }
        if (path === SEARCH_PATH) {
          res.setHeader('Content-Type', 'application/json');
          res.end(buildBlogIndex(blogsDir).search);
          return;
        }
        const slug = POST_PATH.exec(path)?.[1];
        if (slug) {
          const post = JSON.parse(buildBlogIndex(blogsDir).json).find((p) => p.slug === slug);
          if (!post) return next();
          res.setHeader('Content-Type', 'application/json');
          res.end(postFile(post));
          return;
        }
        const file = resolve(contentDir, path);
        if (!file.startsWith(contentDir + sep)) return next();
        try {
          if (!statSync(file).isFile()) return next();
        } catch {
          return next();
        }
        res.setHeader('Content-Type', TYPES[extname(file)] || 'application/octet-stream');
        res.end(readFileSync(file));
      });
    },
    generateBundle() {
      const { json, index, search, count } = buildBlogIndex(blogsDir);
      this.emitFile({ type: 'asset', fileName: CONTENTS + INDEX_PATH, source: index });
      this.emitFile({ type: 'asset', fileName: CONTENTS + SEARCH_PATH, source: search });
      for (const post of JSON.parse(json))
        this.emitFile({
          type: 'asset',
          fileName: `${CONTENTS}blogs/posts/${post.slug}.json`,
          source: postFile(post),
        });
      console.log(`[blog] indexed ${count} post(s)`);
    },
    closeBundle() {
      // Only the generated index and rendered posts are used at runtime, so the
      // raw .md posts (and anything else under blogs/) stay out of dist — the
      // live site ships just blog-data.json and posts/<slug>.json there.
      cpSync(contentDir, join(outDir, CONTENTS), {
        recursive: true,
        filter: (src) =>
          src !== blogsDir &&
          !src.startsWith(blogsDir + sep) &&
          src !== join(contentDir, 'README.md'),
      });
    },
  };
}

// base = deploy route. Default '/' (custom domain hgh.dev). Override per env,
// e.g. BASE_PATH=/portfolio/ for a subpath deployment.
// The API is same-origin '/api' everywhere: the unified Cloudflare Worker and the
// Docker nginx serve it there, and dev proxies it. `npm run dev` proxies to the
// live API unless API_PROXY_TARGET names another (`npm run api:serve` listens on
// LOCAL_API); `vite preview` only ever asks the local one, so tests stay offline.
const LOCAL_API = 'http://localhost:8787';
const apiProxy = (target) => ({ '/api/': { target, changeOrigin: true, ws: true } });

export default defineConfig(() => {
  process.env.VITE_API_BASE_URL ||= '/api';
  return {
    base: process.env.BASE_PATH || '/',
    plugins: [contentPlugin()],
    resolve: { alias: preactAlias },
    server: { proxy: apiProxy(process.env.API_PROXY_TARGET || 'https://hgh.dev') },
    preview: { proxy: apiProxy(LOCAL_API) },
    build: {
      // Emit .vite/manifest.json so the prerenderer can add modulepreload links
      // for each route's lazy chunk (scripts/prerender.mjs reads then removes it).
      manifest: true,
      // Modern browsers support <link rel="modulepreload"> natively; skipping the
      // polyfill trims the entry chunk on every route.
      modulePreload: { polyfill: false },
      rollupOptions: {
        output: {
          // The UI library (Preact, with the React API it is imported by, see
          // src/compat) gets its own long-lived chunk: its hash stays stable
          // across app deploys, so browser/CDN caches keep it instead of
          // refetching.
          manualChunks(id) {
            if (id.includes('/node_modules/preact/') || id.includes('/src/compat/')) {
              return 'preact';
            }
          },
        },
      },
    },
    esbuild: {
      // Classic JSX (React.createElement) — every JSX file imports React itself.
      jsx: 'transform',
      jsxFactory: 'React.createElement',
      jsxFragment: 'React.Fragment',
    },
  };
});
