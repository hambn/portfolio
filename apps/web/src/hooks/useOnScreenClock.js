import { useEffect, useState } from 'react';

/**
 * `read()` again every `intervalMs`, but only while `ref`'s element is on
 * screen and the tab is in front, so a card scrolled past costs nothing. Starts
 * at 0, which is also what the prerendered page was built with. Call it from
 * the smallest component that shows the time: each tick renders that alone.
 */
export function useOnScreenClock(ref, read, intervalMs = 1000) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    let timer;
    let onScreen = false;
    const tick = () => setValue(read());
    const sync = () => {
      clearInterval(timer);
      if (!onScreen || document.hidden) return;
      tick();
      timer = setInterval(tick, intervalMs);
    };
    const observer = new IntersectionObserver(
      (entries) => {
        onScreen = entries.at(-1).isIntersecting;
        sync();
      },
      { rootMargin: '80px' },
    );
    observer.observe(element);
    document.addEventListener('visibilitychange', sync);
    return () => {
      clearInterval(timer);
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
    };
  }, [ref, read, intervalMs]);
  return value;
}
