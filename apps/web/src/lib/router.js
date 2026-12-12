// History router shared by the app shell and page components.
// BASE_PATH mirrors Vite's base so navigation works at any deploy route.

const BASE_PATH = import.meta.env.BASE_URL.replace(/\/+$/, '');

// Skip speculative work on metered and slow connections. Actual navigation
// still starts its required code and content in parallel.
export function canPrefetch() {
  const connection = navigator.connection;
  return !connection?.saveData && !/^(slow-2g|2g|3g)$/.test(connection?.effectiveType);
}

/**
 * URL for a route ("home", "blog/my-post", "blog?tag=infra"). The canonical
 * form ends in a slash, matching the prerendered <link rel="canonical"> and
 * how static hosts serve directory index.html files.
 */
export function routeHref(page) {
  const [path, query] = page.split('?');
  const clean = path === 'home' ? '' : path.replace(/^\/+|\/+$/g, '');
  return (clean ? `${BASE_PATH}/${clean}/` : `${BASE_PATH}/`) + (query ? `?${query}` : '');
}

/** URL of the blog's RSS feed, written beside the pages by scripts/prerender.mjs. */
export const feedHref = () => `${BASE_PATH}/feed.xml`;

/** Push a route and notify the router. */
export function navigate(page) {
  // Remember where the outgoing page was scrolled so Back can restore it.
  window.history.replaceState({ ...(window.history.state || {}), scrollY: window.scrollY }, '');
  // The new entry carries no offset, so the router opens it at the top; it
  // scrolls there as it swaps the page in, not before (App.jsx).
  window.history.pushState({ page }, '', routeHref(page));
  window.dispatchEvent(new PopStateEvent('popstate'));
}

/**
 * onClick for an in-app <a href={routeHref(page)}>. A plain left click routes
 * in place; modified and middle clicks keep the browser default, so
 * ctrl/cmd-click still opens the page in a new tab.
 */
export function followRoute(page) {
  return (event) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    navigate(page);
  };
}

/**
 * Route for a pathname on this origin, e.g. "home" or "blog/my-post"; null for
 * a path outside the site's base (another app on the same host).
 */
export function routeOf(pathname) {
  if (BASE_PATH && pathname !== BASE_PATH && !pathname.startsWith(`${BASE_PATH}/`)) return null;
  // Static hosts also serve /blog/index.html and /blog/welcome/index.html, and
  // encode non-ASCII slugs; both must resolve to the page that was prerendered.
  const rel = pathname
    .slice(BASE_PATH.length)
    .replace(/(^|\/)index\.html$/, '')
    .replace(/^\/+|\/+$/g, '');
  try {
    return decodeURIComponent(rel) || 'home';
  } catch {
    return rel || 'home';
  }
}

/** Current route relative to the base path, e.g. "home" or "blog/my-post". */
export function currentRoute() {
  return routeOf(window.location.pathname) ?? 'home';
}
