import { useEffect, useState } from 'react';
import { useOnScreen } from './useOnScreen.js';

/**
 * `read()` again every `intervalMs`, but only while `ref`'s element is on
 * screen and the tab is in front, so a card scrolled past costs nothing. Starts
 * at 0, which is also what the prerendered page was built with. Call it from
 * the smallest component that shows the time: each tick renders that alone.
 */
export function useOnScreenClock(ref, read, intervalMs = 1000) {
  const [value, setValue] = useState(0);
  const onScreen = useOnScreen(ref);
  useEffect(() => {
    if (!onScreen) return undefined;
    let timer;
    const tick = () => setValue(read());
    const sync = () => {
      clearInterval(timer);
      if (document.hidden) return;
      tick();
      timer = setInterval(tick, intervalMs);
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [onScreen, read, intervalMs]);
  return value;
}
