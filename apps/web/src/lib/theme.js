// The page's colours: <html data-theme> is light or dark, <html data-palette>
// the colour scheme (styles/tokens/palettes.css; no attribute is the default).
// index.html sets both before first paint, so a switch is an attribute change
// and needs no re-render. Anything drawn from them subscribes with useTheme().
import { useSyncExternalStore } from 'react';
import { storage } from './storage.js';
import { viewTransition } from './transition.js';

export const PALETTES = [
  'zinc',
  'gruvbox',
  'everforest',
  'nord',
  'tokyo',
  'catppuccin',
  'rose-pine',
];

const listeners = new Set();
const root = () => document.documentElement;

export const currentTheme = () =>
  root().getAttribute('data-theme') === 'light' ? 'light' : 'dark';
export const currentPalette = () => root().getAttribute('data-palette') || PALETTES[0];

/** The browser's own chrome (the phone status bar) takes the page colour. */
export function syncThemeColor() {
  const meta = document.querySelector('meta[name="theme-color"]');
  const color = getComputedStyle(root()).getPropertyValue('--background').trim();
  if (meta && color) meta.content = color;
}

function announce() {
  syncThemeColor();
  listeners.forEach((listener) => listener());
}

let switching;
/** Apply `change`, opening the new colours as a circle from `origin`. */
function repaint(change, origin) {
  const html = root();
  const box = origin?.getBoundingClientRect();
  if (box) {
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const reach = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );
    html.style.setProperty('--reveal-x', `${x}px`);
    html.style.setProperty('--reveal-y', `${y}px`);
    html.style.setProperty('--reveal-r', `${Math.ceil(reach)}px`);
  }
  const apply = () => {
    change();
    announce();
  };
  if (viewTransition('theme', apply)) return;
  // Without view transitions, core.css cross-fades colours while this class
  // is on; ordinary hover transitions keep their own timing after.
  html.classList.add('theme-switching');
  clearTimeout(switching);
  switching = setTimeout(() => html.classList.remove('theme-switching'), 260);
}

export function toggleTheme() {
  const next = currentTheme() === 'light' ? 'dark' : 'light';
  storage.set('hambn-theme', next);
  repaint(() => root().setAttribute('data-theme', next), document.querySelector('.nav-theme'));
}

const wear = (name) => {
  if (name === PALETTES[0]) root().removeAttribute('data-palette');
  else root().setAttribute('data-palette', name);
};

export function setPalette(name, origin = document.querySelector('.nav-palette')) {
  if (!PALETTES.includes(name)) return;
  storage.set('hambn-palette', name);
  // Already on when it was being tried: nothing to reveal, only to keep.
  if (name === currentPalette()) announce();
  else repaint(() => wear(name), origin);
}

/** Try a scheme on without keeping it: the command palette, while its rows are
 *  stepped through. Passing the one that was on puts it back. */
export function tryPalette(name) {
  if (name !== currentPalette()) wear(name);
}

/** The next colour scheme in the list, round to the first again. */
export function cyclePalette() {
  const at = PALETTES.indexOf(currentPalette());
  setPalette(PALETTES[(at + 1) % PALETTES.length]);
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** `[theme, palette]`; the prerendered page is always the default pair. */
export const useTheme = () => [
  useSyncExternalStore(subscribe, currentTheme, () => 'dark'),
  useSyncExternalStore(subscribe, currentPalette, () => PALETTES[0]),
];
