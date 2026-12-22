import { useEffect } from 'react';
import { clamp01, foldAt, islandPath } from './islandShape.js';

// How quickly the fold catches up with the scroll position, per second. A slow
// scroll moves it step for step; a flick, which crosses the whole range within
// a frame or two, still plays out over about a quarter of a second.
const FOLLOW = 24;
// A page left to rest part-way finishes the fold after this long.
const REST_MS = 140;
// ...to a strip from here on. Before it the sheet still clears the first card.
const REST_AT = 0.25;
// A strip at rest opens again only once the page is this far back up. The gap
// between the two keeps a nudge at the boundary from flipping it to and fro.
const REOPEN_AT = 0.15;

// The jump bar and the nav are drawn as one shape (islandShape.js). Out of
// reach of the nav the bar is an island of its own; scrolled up close, a
// bridge forms between them, and once they touch, the island's top corners
// turn into fillets that run into the nav's edge.
//
// From there the sheet of names and live lines folds down to a strip of logos.
// The fold belongs to the scroll position, not to a timer: it takes as much
// scrolling as the sheet loses in height, so the sheet's bottom edge stays with
// the cards that come up under it, and scrolling back runs the same way in
// reverse. In between, the bar keeps the open layout and is only moved about
// (clipped, logos by transform, words by opacity), so nothing is laid out while
// it folds; the strip's own layout takes over when it is all the way down.
export function useIsland(barRef, islandRef) {
  useEffect(() => {
    const bar = barRef.current;
    const island = islandRef.current;
    const list = island?.firstElementChild;
    const below = bar?.nextElementSibling;
    const nav = document.querySelector('.site-nav');
    const surface = nav?.querySelector('.nav-surface');
    const edge = nav?.querySelector('.nav-edge');
    if (!list || !below || !surface || !edge) return undefined;
    const shapes = edge.querySelectorAll('.nav-edge-shape');
    const icons = [...list.querySelectorAll('[data-fold-icon]')];
    const words = [...list.querySelectorAll('.links-jump-copy')];
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let then = 0;
    let moved = 0;
    let seen = window.scrollY;
    // Where a page at rest left the fold, 0 or 1, until a scroll takes it on.
    let held = null;
    // The fold, 0 open to 1 a strip, and how fast it is changing per second.
    let fold = 0;
    let speed = 0;
    let placed = false;
    let settled = false;

    // Everything a scroll frame needs that only a resize can change.
    let stick = 0;
    let navWidth = 0;
    let navHeight = 0;
    let barLeft = 0;
    // From the bar's own place in the page to the cards under it.
    let lead = 0;
    let open = null;
    let strip = null;
    let travel = [];

    const layout = (docked) => {
      // The exact height: a rounded one moves the cards by part of a pixel, the
      // browser scrolls to make up for it, and the bar takes that for a scroll.
      if (docked) bar.style.height = `${bar.getBoundingClientRect().height}px`;
      else bar.style.removeProperty('height');
      bar.toggleAttribute('data-docked', docked);
    };
    const release = () => {
      bar.removeAttribute('data-folding');
      island.style.removeProperty('clip-path');
      icons.forEach((icon) => icon.style.removeProperty('transform'));
      words.forEach((copy) => copy.style.removeProperty('opacity'));
    };

    // Reads both layouts, so the frames between them are arithmetic.
    const measure = () => {
      release();
      layout(false);
      stick = parseFloat(getComputedStyle(bar).top) || 0;
      navWidth = nav.clientWidth;
      navHeight = nav.offsetHeight;
      const read = () => {
        const { left, top } = bar.getBoundingClientRect();
        const box = island.getBoundingClientRect();
        return {
          left: box.left - left,
          width: box.width,
          height: box.height,
          icons: icons.map((icon) => {
            const rect = icon.getBoundingClientRect();
            return { x: rect.left - left, y: rect.top - top };
          }),
        };
      };
      bar.style.position = 'static';
      const own = bar.getBoundingClientRect();
      barLeft = own.left;
      lead = below.getBoundingClientRect().top - own.top;
      bar.style.removeProperty('position');
      open = read();
      layout(true);
      strip = read();
      layout(false);
      travel = open.icons.map((from, i) => ({
        x: strip.icons[i].x - from.x,
        y: strip.icons[i].y - from.y,
      }));
    };

    const pose = () => {
      const now = foldAt(fold, open, strip);
      const docked = fold === 1;
      if (docked !== bar.hasAttribute('data-docked')) {
        if (docked) release();
        layout(docked);
        bar.dispatchEvent(new CustomEvent('island:layout'));
      }
      if (docked) return now;
      if (fold === 0) {
        if (bar.hasAttribute('data-folding')) release();
        return now;
      }
      bar.setAttribute('data-folding', '');
      const right = open.width - now.left - now.width;
      island.style.clipPath = `inset(0 ${right}px ${open.height - now.height}px ${now.left}px)`;
      icons.forEach((icon, i) => {
        const { x, y } = travel[i];
        icon.style.transform = `translate(${x * now.across}px, ${y * now.down}px)`;
      });
      words.forEach((copy) => {
        copy.style.opacity = now.words;
      });
      return now;
    };

    // The outline last drawn. Most frames of a scroll leave it as it was (the
    // bar is docked, or still far below the nav), and writing the same clip
    // again would have the frosted surface cut and blurred again for nothing.
    let drawn = '';
    const draw = (top, { left, width, height, merge }) => {
      const box = {
        left: barLeft + left,
        right: barLeft + left + width,
        top,
        bottom: top + height,
      };
      const d = islandPath({ width: navWidth, nav: navHeight, box, merge });
      const tall = `${Math.ceil(Math.max(navHeight, box.bottom)) + 2}px`;
      if (d + tall === drawn) return;
      drawn = d + tall;
      surface.style.height = tall;
      surface.style.clipPath = `path('${d}')`;
      edge.style.height = tall;
      shapes.forEach((shape) => shape.setAttribute('d', d));
    };

    // Moves the fold towards `goal` as a critically damped spring: no overshoot,
    // and no jump in speed when the goal moves.
    const follow = (goal, dt) => {
      const away = fold - goal;
      const pull = speed + FOLLOW * away;
      const decay = Math.exp(-FOLLOW * dt);
      fold = clamp01(goal + (away + pull * dt) * decay);
      speed = (speed - FOLLOW * pull * dt) * decay;
      if (Math.abs(goal - fold) < 0.002 && Math.abs(speed) < 0.05) {
        fold = goal;
        speed = 0;
      }
    };

    const tick = (now) => {
      frame = 0;
      const dt = then ? Math.min(0.05, (now - then) / 1000) : 1 / 60;
      then = now;
      // How far the page has scrolled since the sheet reached the nav.
      const past = stick - (below.getBoundingClientRect().top - lead);
      let goal = clamp01(past / Math.max(1, open.height - strip.height));
      if (motion.matches) goal = past > 0.5 ? 1 : 0;
      else if (goal === 0 || goal === 1) held = null;
      else {
        if (held === 1 ? goal < REOPEN_AT : goal > REST_AT) held = null;
        if (now - moved > REST_MS) held ??= goal > REST_AT ? 1 : 0;
        goal = held ?? goal;
      }
      // Docked and settled: the rest of the page scrolls by for free.
      if (settled && fold === 1 && goal === 1) {
        then = 0;
        return;
      }
      if (!placed || motion.matches) {
        // Opened part-way down the page: already folded, nothing to play.
        fold = goal;
        speed = 0;
        placed = true;
      } else follow(goal, dt);
      settled = fold === goal && (goal === 0 || goal === 1);
      const shape = pose();
      draw(bar.getBoundingClientRect().top, shape);
      if (settled) then = 0;
      else schedule();
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(tick);
    };
    const onScroll = () => {
      // Less than a pixel is the browser holding the page in place.
      if (Math.abs(window.scrollY - seen) >= 1) {
        seen = window.scrollY;
        moved = performance.now();
      }
      schedule();
    };
    const onResize = () => {
      // A phone's address bar sliding away is a resize too, in the middle of a
      // scroll; only a new width changes the layouts.
      if (nav.clientWidth === navWidth) {
        schedule();
        return;
      }
      measure();
      held = null;
      placed = false;
      settled = false;
      drawn = '';
      schedule();
    };

    measure();
    nav.setAttribute('data-island', '');
    bar.setAttribute('data-surface', '');
    schedule();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    // Redraw when what sits above the bar, or the sheet itself, changes height.
    let ro = null;
    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(schedule);
      if (bar.previousElementSibling) ro.observe(bar.previousElementSibling);
      ro.observe(bar);
    }
    return () => {
      cancelAnimationFrame(frame);
      ro?.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      release();
      layout(false);
      nav.removeAttribute('data-island');
      surface.style.removeProperty('height');
      surface.style.removeProperty('clip-path');
      edge.style.removeProperty('height');
      shapes.forEach((shape) => shape.removeAttribute('d'));
    };
  }, [barRef, islandRef]);
}
