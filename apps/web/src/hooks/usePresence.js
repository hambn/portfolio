import { useEffect, useState } from 'react';

/**
 * Keep a popover mounted while it animates out. Returns 'open', 'closing' or
 * null (render nothing); put it on the element as `data-state`, which is what
 * the exit animation in core.css (.pop) reads. `ms` is that animation's length.
 */
export function usePresence(open, ms = 120) {
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  useEffect(() => {
    if (open || !mounted) return undefined;
    const timer = setTimeout(() => setMounted(false), ms);
    return () => clearTimeout(timer);
  }, [open, mounted, ms]);
  if (open) return 'open';
  return mounted ? 'closing' : null;
}
