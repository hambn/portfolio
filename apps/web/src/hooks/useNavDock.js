import { useEffect } from 'react';
import '../components/nav-dock.css';

/**
 * Marks a sticky bar `data-docked` while its top edge is at the nav's bottom one
 * or above it, for CSS to draw. An observer and no scroll listener, so scrolling
 * itself runs no code.
 */
export function useNavDock(ref) {
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === 'undefined') return undefined;
    let observer;
    let line;
    const watch = () => {
      // The nav's height is in the stylesheet, and only a breakpoint changes it.
      const navHeight = parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue('--nav-h'),
      );
      if (navHeight === line) return;
      line = navHeight;
      observer?.disconnect();
      observer = new IntersectionObserver(
        (entries) =>
          element.toggleAttribute('data-docked', entries.at(-1).boundingClientRect.top < line + 1),
        // 1 is the edge crossing the line; 0 is a jump that brings the bar in
        // from off screen already past it.
        { rootMargin: `${-(line + 1)}px 0px 0px 0px`, threshold: [0, 1] },
      );
      observer.observe(element);
    };
    watch();
    window.addEventListener('resize', watch);
    return () => {
      window.removeEventListener('resize', watch);
      observer?.disconnect();
      element.removeAttribute('data-docked');
    };
  }, [ref]);
}
