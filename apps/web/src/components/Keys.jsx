// Keys.jsx — keyboard navigation, and the footer button and panel that list it.
import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { useDismiss } from '../hooks/useDismiss.js';
import { usePresence } from '../hooks/usePresence.js';
import { navigate } from '../lib/router.js';
import { cyclePalette, toggleTheme } from '../lib/theme.js';
import { warmLightPages } from '../pages/index.js';

const Palette = lazy(() => import('./Palette.jsx'));
const Terminal = lazy(() => import('./Terminal.jsx'));

// `g` then a letter opens a page, the way vim and most consoles do it.
const GO = { h: 'home', p: 'projects', b: 'blog', l: 'links', r: 'resume' };
const GO_WINDOW = 1200; // ms the `g` prefix stays armed

const GROUPS = [
  ['go to', Object.entries(GO).map(([key, page]) => ({ keys: ['g', key], label: page }))],
  [
    'open',
    [
      { keys: ['ctrl', 'k'], label: 'command palette' },
      { keys: ['`'], label: 'shell' },
      { keys: ['/'], label: 'search' },
      { keys: ['?'], label: 'this list' },
    ],
  ],
  [
    'on a page',
    [
      { keys: ['j', 'k'], label: 'next, previous row' },
      { keys: ['1', '9'], label: 'links card by number', range: true },
      { keys: ['[', ']'], label: 'older, newer post' },
    ],
  ],
  [
    'look',
    [
      { keys: ['t'], label: 'light or dark' },
      { keys: ['c'], label: 'next color scheme' },
    ],
  ],
];

// What `j` and `k` step through: the rows of a list, on whichever page has one.
const ROWS_OF_A_PAGE = '.post-row-link, .project-name a, .home-list a';

/** Move focus `by` rows down the page's list; Enter then opens the row. */
function stepRow(by) {
  const rows = [...document.querySelectorAll(ROWS_OF_A_PAGE)];
  if (!rows.length) return;
  const at = rows.indexOf(document.activeElement);
  const next =
    at < 0 ? (by > 0 ? 0 : rows.length - 1) : Math.min(rows.length - 1, Math.max(0, at + by));
  rows[next].focus({ preventScroll: true });
  rows[next].scrollIntoView({ block: 'center' });
}

const typing = (el) =>
  el instanceof HTMLElement &&
  (el.isContentEditable ||
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) ||
    Boolean(el.closest('.term-window')));

/** Focus the active page's search field, or open the blog search. */
function focusSearch() {
  const local = document.querySelector('.search-field-input');
  if (local) {
    local.focus();
    return;
  }
  let tries = 0;
  const find = () => {
    const field = document.querySelector('.blog-page .search-field-input');
    if (field) field.focus();
    else if (tries++ < 40) window.requestAnimationFrame(find);
  };
  navigate('blog');
  find();
}

export default function Keys() {
  const [open, setOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  // 'closed' | 'open' | 'minimized' — pressing ` while minimized restores the session.
  const [termState, setTermState] = useState('closed');
  const wrapRef = useRef(null);

  useEffect(() => {
    // When `g` was pressed. Never, to begin with: a timestamp counts from the
    // page load, so 0 would arm the chord for the first moments of a visit.
    let armed = -Infinity;
    const onKey = (event) => {
      if (event.defaultPrevented || event.altKey) return undefined;
      // The palette opens from anywhere, a field being typed in included.
      if (event.metaKey || event.ctrlKey) {
        if (event.key.toLowerCase() !== 'k' || event.shiftKey) return undefined;
        event.preventDefault();
        setOpen(false);
        setTermState((cur) => (cur === 'open' ? 'minimized' : cur));
        return setPalette((was) => !was);
      }
      if (event.key === 'Escape') return setPalette(false);
      if (typing(event.target)) return undefined;

      const key = event.key.toLowerCase();
      const page = GO[key];
      if (page && event.timeStamp - armed < GO_WINDOW) {
        armed = -Infinity;
        setOpen(false);
        return navigate(page);
      }
      armed = key === 'g' ? event.timeStamp : -Infinity;
      // `g` announces a page change: fetch the small route chunks while the
      // second key is on its way, so the swap does not wait on a download.
      if (key === 'g') warmLightPages();

      if (event.key === '?') setOpen((was) => !was);
      else if (event.key === '`') {
        event.preventDefault();
        setOpen(false);
        setPalette(false);
        setTermState((cur) => (cur === 'open' ? 'minimized' : 'open'));
      } else if (event.key === ':') {
        // otherwise the colon is typed into the palette it opens
        event.preventDefault();
        setOpen(false);
        setPalette(true);
      } else if (key === 't') toggleTheme();
      else if (key === 'c') cyclePalette();
      else if (key === 'j') stepRow(1);
      else if (key === 'k') stepRow(-1);
      // a link that names this key as its hotkey (the post steps in BlogPost)
      else if (key === '[' || key === ']')
        document.querySelector(`a[data-hotkey="${key}"]`)?.click();
      else if (key === '/') {
        // otherwise the slash is typed into the field it focuses
        event.preventDefault();
        setOpen(false);
        focusSearch();
      }
      // a links card, by its place in the page's jump bar
      else if (key >= '1' && key <= '9')
        document.querySelectorAll('.links-jump-item[data-svc]')[key - 1]?.click();
      return undefined;
    };
    const onPalette = () => {
      setOpen(false);
      setPalette((was) => !was);
    };
    const onTerminal = () => {
      setOpen(false);
      setPalette(false);
      setTermState((cur) => (cur === 'open' ? 'minimized' : 'open'));
    };
    document.addEventListener('keydown', onKey);
    window.addEventListener('portfolio:palette', onPalette);
    window.addEventListener('portfolio:terminal', onTerminal);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('portfolio:palette', onPalette);
      window.removeEventListener('portfolio:terminal', onTerminal);
    };
  }, []);

  const close = useCallback(() => setOpen(false), []);
  useDismiss(wrapRef, open, close);
  const panelState = usePresence(open);
  const paletteState = usePresence(palette, 140);

  return (
    <React.Fragment>
      <div className="keys" ref={wrapRef}>
        <button
          type="button"
          className="keys-hint"
          aria-expanded={open}
          aria-controls="keys-panel"
          onClick={() => setOpen((was) => !was)}
        >
          <kbd>?</kbd> keys
        </button>
        {panelState && (
          <div
            className="pop keys-panel"
            id="keys-panel"
            data-state={panelState}
            role="group"
            aria-label="keyboard shortcuts"
          >
            {GROUPS.map(([title, rows]) => (
              <section key={title}>
                <h2>{title}</h2>
                <dl>
                  {rows.map(({ keys, label, range }) => (
                    <div key={label}>
                      <dt>
                        {keys.map((k, i) => (
                          <React.Fragment key={k}>
                            {range && i > 0 && '–'}
                            <kbd>{k}</kbd>
                          </React.Fragment>
                        ))}
                      </dt>
                      <dd>{label}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        )}
      </div>
      {paletteState && (
        <Suspense fallback={null}>
          <Palette go={GO} state={paletteState} onClose={() => setPalette(false)} />
        </Suspense>
      )}
      {termState !== 'closed' && (
        <Suspense fallback={null}>
          <Terminal
            minimized={termState === 'minimized'}
            onMinimize={() => setTermState('minimized')}
            onRestore={() => setTermState('open')}
            onClose={() => setTermState('closed')}
          />
        </Suspense>
      )}
    </React.Fragment>
  );
}
