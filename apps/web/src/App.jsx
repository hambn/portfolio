import React, { Suspense, startTransition, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import Shell from './components/Shell.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import ErrorState from './components/ErrorState.jsx';
import NotFound from './components/NotFound.jsx';
import { pageComponent, pageOf, prepareRoute } from './pages/index.js';
import { canPrefetch, currentRoute, routeOf } from './lib/router.js';
import { recoverSiteFeed, warmSiteFeed } from './lib/siteFeed.js';

// How long a navigation waits for the next page's code before showing the
// loading state in its place.
const ROUTE_WAIT = 3000;

export default function App({ initialRoute, initialPage }) {
  const [route, setRoute] = useState(() => initialRoute || currentRoute());
  const page = pageOf(route);
  // The page loaded before hydration stays in use for every route it renders
  // (blog list and posts alike). Switching to its lazy wrapper would remount
  // it and flash the Suspense fallback on the first in-page navigation.
  const Page = !page
    ? NotFound
    : initialPage && initialRoute && page === pageOf(initialRoute)
      ? initialPage
      : pageComponent(page);
  const firstRender = useRef(true);

  // On history navigation, restore the scroll offset saved with the entry.
  // A fragment link on the same route also fires popstate; the browser has
  // already scrolled to the target, so that is left alone.
  useEffect(() => {
    let shown = currentRoute();
    let turn = 0;
    const onPop = () => {
      const next = currentRoute();
      const moved = next !== shown;
      shown = next;
      const y = window.history.state?.scrollY ?? 0;
      if (!moved) {
        // Same page (a query or fragment changed): nothing to fade in.
        startTransition(() => setRoute(next));
        if (!window.location.hash) window.requestAnimationFrame(() => window.scrollTo(0, y));
        return;
      }
      // The page being left stays on screen, where it was scrolled, until the
      // next one can render whole: its code, and a post's rendered HTML.
      const ready = prepareRoute(next, { recover: true }).catch(() => {});
      const mine = ++turn;
      // Past the wait, switch anyway and let the Suspense fallback say so.
      Promise.race([ready, new Promise((done) => setTimeout(done, ROUTE_WAIT))]).then(() => {
        if (mine !== turn) return;
        // The switch itself is immediate: the new page is on screen, and can
        // be scrolled and clicked, in the frame after the click. It fades in
        // briefly (core.css, page-in) so the change does not read as a cut.
        document.documentElement.setAttribute('data-navigated', '');
        flushSync(() => setRoute(next));
        window.scrollTo(0, y);
        // Back to a page that fills in after its first render (the project
        // lists): it is not yet tall enough to scroll to where it was left.
        let tries = 0;
        const settle = () => {
          if (mine !== turn || window.scrollY >= y - 1 || tries++ >= 6) return;
          window.scrollTo(0, y);
          setTimeout(settle, 16);
        };
        settle();
      });
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Share one non-blocking data batch with subsequent routes, including touch
  // navigation where there may be no time between intent and the tap. Someone
  // reading a post or the resume may never need it, and every request counts
  // against the Worker's daily allowance; a link to a page that does need it
  // asks for it when pointed at.
  const readsFeed = page !== 'blog' && page !== 'resume';
  useEffect(() => (readsFeed ? warmSiteFeed() : undefined), [readsFeed]);
  useEffect(recoverSiteFeed, []);

  // Register WebMCP tools once the app mounts when the browser supports it.
  useEffect(() => {
    const context = navigator.modelContext || document.modelContext;
    if (typeof context?.registerTool === 'function')
      import('./lib/webmcp.js')
        .then(({ registerWebMcpTools }) => registerWebMcpTools())
        .catch(() => {});
  }, []);

  // Preload only the destination the visitor points at, touches or focuses.
  // Reading or scrolling a page should not import other routes or fetch posts.
  useEffect(() => {
    if (!canPrefetch()) return;
    const warm = (event) => {
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!link || link.target === '_blank' || link.origin !== window.location.origin) return;
      const route = routeOf(link.pathname);
      if (
        !route ||
        route === currentRoute() ||
        (event.relatedTarget instanceof Node && link.contains(event.relatedTarget))
      )
        return;
      prepareRoute(route).catch(() => {});
    };
    const options = { passive: true };
    document.addEventListener('pointerover', warm, options);
    document.addEventListener('touchstart', warm, options);
    document.addEventListener('focusin', warm);
    return () => {
      document.removeEventListener('pointerover', warm, options);
      document.removeEventListener('touchstart', warm, options);
      document.removeEventListener('focusin', warm);
    };
  }, []);

  // Keep navigation metadata consistent with the static page at the same URL.
  useEffect(() => {
    // The prerender already has exact metadata, including versioned image URLs.
    const canonical = document.head.querySelector('link[rel="canonical"]');
    if (firstRender.current && canonical && routeOf(new URL(canonical.href).pathname) === route)
      return;
    import('./lib/navigationMetadata.js')
      .then(({ syncNavigationMetadata }) => syncNavigationMetadata(route, page))
      .catch(() => {});
  }, [route, page]);

  // Move focus into the new page's content after client-side navigation so
  // keyboard and screen-reader users land on what changed (not on first render).
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    // Keep keyboard focus inside the interactive terminal when `cd` navigates.
    if (document.activeElement?.closest('.term-window')) return;
    const content = document.getElementById('content');
    if (!content) return;
    content.focus({ preventScroll: true });
  }, [route]);

  return (
    <Shell page={(route || 'home').split('/')[0] || 'home'}>
      <Suspense
        fallback={
          <p className="page-loading" role="status">
            loading...
          </p>
        }
      >
        <ErrorBoundary
          resetKey={route}
          fallback={
            <main className="page-loading">
              <ErrorState
                message="this page failed to load."
                onRetry={() => window.location.reload()}
              />
            </main>
          }
        >
          <Page route={route} />
        </ErrorBoundary>
      </Suspense>
    </Shell>
  );
}
