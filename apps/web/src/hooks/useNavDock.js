import { useEffect } from 'react';
import '../components/nav-dock.css';

/** Calls back with whether `element`'s top edge is at `line` or above it. */
function watchTop(element, line, onChange) {
  const observer = new IntersectionObserver(
    (entries) => onChange(entries.at(-1).boundingClientRect.top < line + 1),
    // 1 is the edge crossing the line; 0 is a jump that brings the bar in from
    // off screen already past it.
    { rootMargin: `${-(line + 1)}px 0px 0px 0px`, threshold: [0, 1] },
  );
  observer.observe(element);
  return () => observer.disconnect();
}

/**
 * Marks a sticky bar with where it is against the nav, for CSS to draw:
 * `data-joined` while its top edge is at or under the nav's bottom one, and
 * `data-docked` once it has gone as far up as its own `top` lets it. Two
 * observers and no scroll listener, so scrolling itself runs no code.
 */
export function useNavDock(ref) {
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === 'undefined') return undefined;
    let stops = [];
    let measured = '';
    const watch = () => {
      // Both lines are in the stylesheet, and only a breakpoint moves them.
      const nav = parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue('--nav-h'),
      );
      const rest = parseFloat(getComputedStyle(element).top);
      if (measured === `${nav} ${rest}`) return;
      measured = `${nav} ${rest}`;
      stops.forEach((stop) => stop());
      stops = [
        watchTop(element, nav, (on) => element.toggleAttribute('data-joined', on)),
        watchTop(element, rest, (on) => element.toggleAttribute('data-docked', on)),
      ];
    };
    watch();
    window.addEventListener('resize', watch);
    return () => {
      window.removeEventListener('resize', watch);
      stops.forEach((stop) => stop());
      element.removeAttribute('data-joined');
      element.removeAttribute('data-docked');
    };
  }, [ref]);
}
