// `react-dom/client`, as the app imports it (scripts/preact-alias.mjs).
import { hydrateRoot as preactHydrateRoot } from 'preact/compat/client';
import { hydration } from './react.js';

export { createRoot } from 'preact/compat/client';

/**
 * Runs `task` in a task of its own once the next frame is on screen; at once
 * (next task) in a hidden tab, which draws no frames.
 */
function afterPaint(task) {
  if (document.visibilityState === 'hidden') setTimeout(task, 0);
  else requestAnimationFrame(() => setTimeout(task, 0));
}

/**
 * Hydrates after the next paint, marking the pass so stores render their server
 * value. React schedules hydration rather than running it inside the caller;
 * Preact hydrates synchronously, so called straight after the page chunk loads
 * it would add its work to that chunk's evaluation as one long task, and on a
 * heavy page land before the first paint and hold it back. The page is already
 * prerendered, so it is painted first and made interactive a frame later, the
 * order React's slower start produced anyway.
 */
export function hydrateRoot(container, children) {
  let root;
  const pending = [];
  afterPaint(() => {
    hydration.active = true;
    try {
      root = preactHydrateRoot(container, children);
    } finally {
      hydration.active = false;
    }
    for (const call of pending) call(root);
  });
  const later = (method) => (arg) =>
    root ? root[method](arg) : pending.push((r) => r[method](arg));
  return { render: later('render'), unmount: later('unmount') };
}
