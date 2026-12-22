import { useEffect, useState } from 'react';

/** Whether `ref`'s element is on screen, or within `margin` of it. */
export function useOnScreen(ref, margin = '80px') {
  const [onScreen, setOnScreen] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const observer = new IntersectionObserver(
      (entries) => setOnScreen(entries.at(-1).isIntersecting),
      { rootMargin: margin },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, margin]);
  return onScreen;
}
