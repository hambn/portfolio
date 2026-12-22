// useFlip.js — lets a list settle into a new order instead of jumping to it.
import { useCallback, useLayoutEffect, useRef } from 'react';

const TIMING = { duration: 260, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' };

/**
 * `[ref, capture]`: put `ref` on the container and call `capture()` right
 * before the state change that filters or sorts it. Items (elements matching
 * `selector`) that stay slide from where they were, new ones fade in. The new
 * order is in the page at once; only its paint is animated.
 */
export function useFlip(selector) {
  const root = useRef(null);
  const before = useRef(null);

  const capture = useCallback(() => {
    if (!root.current || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    before.current = new Map(
      [...root.current.querySelectorAll(selector)].map((item) => [
        item,
        item.getBoundingClientRect().top,
      ]),
    );
  }, [selector]);

  useLayoutEffect(() => {
    const last = before.current;
    before.current = null;
    if (!last || !root.current) return;
    for (const item of root.current.querySelectorAll(selector)) {
      const top = last.get(item);
      if (top === undefined) {
        item.animate({ opacity: [0, 1] }, TIMING);
        continue;
      }
      const moved = top - item.getBoundingClientRect().top;
      if (moved) item.animate({ transform: [`translateY(${moved}px)`, 'none'] }, TIMING);
    }
  });

  return [root, capture];
}
