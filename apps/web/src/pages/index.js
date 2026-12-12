// Page registry — every route is a lazy chunk so the first load ships the app
// shell plus only the page being viewed. main.jsx loads the entry route before
// hydration; other routes load when opened.
import { lazy } from 'react';
import { PortfolioData } from '../lib/data.js';
import { ensureCards, ensureLinkCards } from '../lib/siteFeed.js';
import { canPrefetch } from '../lib/router.js';

const ASSET_RELOAD_PARAM = '__asset_reload';

function isChunkLoadError(error) {
  const message = String(error?.message || error || '');
  return /dynamically imported module|module script failed|failed to fetch/i.test(message);
}

function clearAssetReloadMarker() {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (!url.searchParams.has(ASSET_RELOAD_PARAM)) return;
  url.searchParams.delete(ASSET_RELOAD_PARAM);
  window.history.replaceState(window.history.state, '', url.href);
}

/**
 * A deploy can leave a browser holding the previous HTML or entry chunk while
 * its hashed page chunk has already been replaced. Fetch the document once
 * with a throwaway query so a normal reload can recover without asking people
 * to use a hard reload.
 */
function loadWithRecovery(load) {
  return load()
    .then((module) => {
      clearAssetReloadMarker();
      return module;
    })
    .catch((error) => {
      if (typeof window === 'undefined' || !isChunkLoadError(error)) throw error;
      const url = new URL(window.location.href);
      if (url.searchParams.has(ASSET_RELOAD_PARAM)) throw error;
      url.searchParams.set(ASSET_RELOAD_PARAM, String(Date.now()));
      window.location.replace(url.href);
      return new Promise(() => {});
    });
}

const loaders = {
  home: () => import('./home/Home.jsx'),
  projects: () => import('./projects/Projects.jsx'),
  blog: () => import('./blog/Blog.jsx'),
  links: () => import('./links/Links.jsx'),
  resume: () => import('./resume/Resume.jsx'),
};

const pages = Object.fromEntries(
  Object.entries(loaders).map(([key, load]) => [key, lazy(() => loadWithRecovery(load))]),
);

// Components whose chunk has arrived, and the one each page was first rendered
// with.
const loaded = {};
const chosen = {};

/**
 * Start a route chunk download now. `recover` is for a page that is about to
 * be shown (the entry route, a navigation): a chunk the deploy replaced then
 * reloads the document. Speculative downloads fail quietly, so being offline
 * never reloads the page being read.
 */
export function preloadPage(page, { recover = false } = {}) {
  if (!Object.hasOwn(loaders, page)) return undefined;
  const load = recover ? loadWithRecovery(loaders[page]) : loaders[page]();
  return load.then((module) => {
    loaded[page] = module.default;
    return module;
  });
}

/**
 * Warm the lightweight route chunks (excluding the heavy Links bundle + brand
 * fonts), safe for both desktop and mobile fast connections.
 */
export function warmLightPages() {
  if (!canPrefetch()) return;
  return Promise.all(
    ['home', 'projects', 'blog', 'resume'].map((page) => preloadPage(page).catch(() => null)),
  );
}

// Only posts and link services have detail routes. Unknown paths must not
// render an unrelated page (or resolve a property inherited from Object).
export function pageOf(route) {
  const [page, detail, extra] = route.split('/');
  if (!Object.hasOwn(pages, page) || extra !== undefined) return null;
  return !detail || page === 'blog' || page === 'links' ? page : null;
}

// Start code and static data together, both on link intent and on navigation
// without a preceding hover (keyboard, back/forward). Never wait for live data.
export function prepareRoute(route, { recover = false } = {}) {
  const page = pageOf(route);
  if (!page) return Promise.resolve();
  const tasks = [preloadPage(page, { recover })];
  if (page === 'home' || page === 'resume') tasks.push(PortfolioData.getResume());
  if (page === 'blog' || (page === 'home' && !PortfolioData.peek('recentPosts')))
    tasks.push(PortfolioData.getBlogIndex());
  const slug = route.split('/')[1];
  if (page === 'blog' && slug) tasks.push(PortfolioData.getPostHtml(slug));
  if (page === 'projects') {
    tasks.push(PortfolioData.getProjects());
    ensureCards(['projects']);
  }
  if (page === 'links' || page === 'resume') {
    tasks.push(
      PortfolioData.getLinks().then((config) => {
        if (page === 'links') ensureLinkCards(config);
      }),
    );
  }
  return Promise.all(tasks);
}

/**
 * The component to render a page with: the loaded one where its chunk is
 * already here, so it renders at once instead of suspending for a tick, and
 * the lazy wrapper otherwise. The first answer is kept, since changing
 * component would remount the page.
 */
export function pageComponent(page) {
  if (!pages[page]) return null;
  return (chosen[page] ??= loaded[page] || pages[page]);
}
