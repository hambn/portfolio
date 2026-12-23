// `react`, as the app imports it: Preact's compat layer, plus the one React
// behaviour it leaves out (scripts/preact-alias.mjs points the import here).
import React, { useEffect, useRef, useSyncExternalStore as preactStore } from 'preact/compat';

export * from 'preact/compat';

// Set by hydrateRoot (./react-dom-client.js) while the prerendered page is
// being taken over.
export const hydration = { active: false };

/**
 * React reads getServerSnapshot while prerendering and while hydrating, so the
 * first render matches the HTML, and switches to getSnapshot once mounted,
 * re-rendering only if the two differ. Preact's version ignores it, which
 * would read `window` while prerendering and render client values (theme,
 * breakpoints, saved card state) into markup that hydration does not patch.
 */
export function useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot) {
  const server = getServerSnapshot || getSnapshot;
  // Effects never run while prerendering, so there it stays on the server value.
  const live = useRef(typeof window !== 'undefined' && !(hydration.active && getServerSnapshot));
  // Declared before the store's own effects, so its first check after mount
  // reads the live value and re-renders only if it differs from the server's.
  useEffect(() => {
    live.current = true;
  }, []);
  return preactStore(
    subscribe,
    live.current ? getSnapshot : () => (live.current ? getSnapshot : server)(),
  );
}

export default { ...React, useSyncExternalStore };
