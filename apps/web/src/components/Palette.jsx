// Palette.jsx — the command palette (ctrl/cmd+k or `:`): type to find a page,
// a post or an action, Enter to run it. Loaded by Keys.jsx the first time it
// is opened, with its styles, so no other visit pays for it.
import './palette.css';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useContent } from '../hooks/useContent.js';
import { PortfolioData } from '../lib/data.js';
import { buildLinkServices } from '../lib/linksDirectory.js';
import { currentRoute, feedHref, navigate } from '../lib/router.js';
import { REPO } from './Footer.jsx';
import { PALETTES, currentPalette, setPalette, toggleTheme, tryPalette } from '../lib/theme.js';
import Icon from './Icon.jsx';
import { warmLightPages } from '../pages/index.js';
import { jumpToCard } from '../pages/links/cardJump.js';

// kind -> the heading its rows sit under, their icon, and what Enter does.
const KINDS = {
  page: ['pages', 'arrow-right', 'open'],
  post: ['posts', 'file', 'read'],
  card: ['links', 'link', 'show card'],
  repo: ['repositories', 'git-commit', 'open repo'],
  action: ['actions', 'terminal', 'run'],
  color: ['colors', 'moon', 'keep'],
  link: ['elsewhere', 'arrow-up-right', 'open'],
};
// The links cards with an icon of their own.
const CARD_ICONS = {
  email: 'mail',
  telegram: 'telegram',
  x: 'x-brand',
  github: 'github',
  gitlab: 'gitlab',
  linkedin: 'linkedin',
};
const COPIED_MS = 700; // how long a copied row says so before the palette closes

/** The label with the first run of each typed word marked. */
function marked(label, words) {
  const lower = label.toLowerCase();
  const word = words.find((entry) => lower.includes(entry));
  if (!word) return label;
  const from = lower.indexOf(word);
  return (
    <React.Fragment>
      {label.slice(0, from)}
      <mark>{label.slice(from, from + word.length)}</mark>
      {label.slice(from + word.length)}
    </React.Fragment>
  );
}

/** `state` is 'open' or 'closing' (hooks/usePresence.js). */
export default function Palette({ go, state, onClose }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const { data: posts } = useContent('blogIndex');
  const { data: linksData } = useContent('links');
  const { data: projectsData } = useContent('projects');
  // The posts' text, asked for once something is typed.
  const [bodies, setBodies] = useState(() => PortfolioData.peek('blogSearch'));
  const [copied, setCopied] = useState(false);
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const pointer = useRef({ x: -1, y: -1 });
  // The scheme in use when this opened: the one to go back to.
  const [worn] = useState(currentPalette);
  const kept = useRef(worn);

  // Most commands open a page: fetch the small route chunks while one is picked.
  useEffect(() => {
    warmLightPages();
  }, []);

  // Closing hands focus back to whatever had it, unless a command moved it.
  useEffect(() => {
    const before = document.activeElement;
    return () => {
      if (document.activeElement === document.body && before instanceof HTMLElement)
        before.focus({ preventScroll: true });
    };
  }, []);

  // Asked for again while it was on its way out: it is still mounted, so
  // autoFocus will not run a second time.
  useEffect(() => {
    if (state === 'open') inputRef.current?.focus();
  }, [state]);

  const searching = query.trim() !== '';
  useEffect(() => {
    if (!searching || bodies) return undefined;
    let alive = true;
    PortfolioData.getBlogSearch()
      .then((loaded) => alive && setBodies(loaded))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [searching, bodies]);

  // A copied row stays long enough to say it worked.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => closeRef.current(), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  const items = useMemo(() => {
    const links = linksData || PortfolioData.peek('links');
    const projects = projectsData || PortfolioData.peek('projects');
    const email = links?.email?.address;
    const raw = [
      ...Object.entries(go).map(([key, page]) => ({
        id: `page-${page}`,
        kind: 'page',
        label: page,
        hint: `g ${key}`,
        run: () => navigate(page),
      })),
      ...(posts || []).map((post) => ({
        id: `post-${post.slug}`,
        kind: 'post',
        label: post.title,
        more: `${post.tags.join(' ')} ${post.description}`,
        body: bodies?.[post.slug],
        run: () => navigate(`blog/${post.slug}`),
      })),
      ...(links ? buildLinkServices(links) : []).map(({ slug, cardId, label, handle }) => ({
        id: `card-${slug}`,
        kind: 'card',
        // a long list of its own, so it waits for a search
        searchOnly: true,
        label: label.toLowerCase(),
        note: handle,
        icon: CARD_ICONS[slug],
        more: 'contact card',
        run: () =>
          currentRoute() === 'links' ? jumpToCard(cardId) : navigate(`links?card=${slug}`),
      })),
      ...(projects?.featured || [])
        .filter((entry) => entry?.repo || entry?.url)
        .map((entry, idx) => {
          const name = entry.name || entry.repo?.split('/').pop() || `project-${idx}`;
          const target = entry.repo || entry.url;
          return {
            id: `proj-${name}`,
            kind: 'repo',
            label: name,
            more: entry.description || '',
            run: () => window.open(target, '_blank', 'noopener'),
          };
        }),
      {
        id: 'terminal',
        kind: 'action',
        label: 'open interactive shell',
        more: 'terminal cli bash sh',
        hint: '`',
        run: () => window.dispatchEvent(new CustomEvent('portfolio:terminal')),
      },
      {
        id: 'theme',
        kind: 'action',
        label: 'switch light / dark',
        more: 'toggle theme',
        hint: 't',
        run: toggleTheme,
      },
      {
        id: 'colors',
        kind: 'action',
        label: 'change colors',
        more: 'scheme theme',
        hint: 'c',
        // stays open, down to just the schemes
        search: 'color palette ',
      },
      ...(email
        ? [
            {
              id: 'copy-email',
              kind: 'action',
              label: `copy ${email}`,
              more: 'email contact address',
              copy: email,
            },
          ]
        : []),
      ...PALETTES.map((name) => ({
        id: `color-${name}`,
        kind: 'color',
        label: name.replace('-', ' '),
        more: 'color scheme theme palette',
        swatch: name,
        run: () => {
          kept.current = name;
          setPalette(name);
        },
      })),
      {
        id: 'feed',
        kind: 'link',
        label: 'rss feed',
        run: () => window.open(feedHref(), '_blank', 'noopener'),
      },
      {
        id: 'source',
        kind: 'link',
        label: 'source on github',
        run: () => window.open(REPO, '_blank', 'noopener'),
      },
    ];
    return raw.map((item) => ({
      ...item,
      text: `${item.kind} ${item.label} ${item.note || ''} ${item.more || ''}`.toLowerCase(),
    }));
  }, [go, posts, linksData, projectsData, bodies]);

  const words = useMemo(() => query.toLowerCase().split(/\s+/).filter(Boolean), [query]);
  const shown = useMemo(() => {
    const has = (text) => words.every((word) => text.includes(word));
    const named = items.filter((item) => (words.length || !item.searchOnly) && has(item.text));
    // Posts that only mention the words follow the ones that are about them.
    const mentions = items
      .filter((item) => item.body && !named.includes(item) && has(`${item.text} ${item.body}`))
      .map((item) => ({ ...item, note: 'in the text' }));
    if (!words.length || !mentions.length) return named;
    const after = named.findLastIndex((item) => item.kind === 'page' || item.kind === 'post') + 1;
    return [...named.slice(0, after), ...mentions, ...named.slice(after)];
  }, [items, words]);
  const at = Math.min(active, shown.length - 1);

  // One highlight slides between the rows; it is placed under the active one.
  useLayoutEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector('.is-active');
    if (!row) return;
    list.style.setProperty('--cursor-y', `${row.offsetTop}px`);
    list.style.setProperty('--cursor-h', `${row.offsetHeight}px`);
    // The first row brings its group's heading along.
    if (at === 0) list.scrollTop = 0;
    else row.scrollIntoView({ block: 'nearest' });
  }, [at, shown]);

  // The scheme under the highlight is tried on at once, and taken off again
  // when the highlight or the palette leaves it without a pick.
  const trying = state === 'open' ? shown[at]?.swatch : undefined;
  useEffect(() => {
    if (!trying) return undefined;
    tryPalette(trying);
    return () => tryPalette(kept.current);
  }, [trying]);

  const search = (text) => {
    setQuery(text);
    setActive(0);
  };
  const run = (item) => {
    if (item?.search) {
      search(item.search);
      inputRef.current?.focus();
      return;
    }
    if (item?.copy) {
      navigator.clipboard?.writeText(item.copy).then(
        () => setCopied(true),
        () => {},
      );
      return;
    }
    onClose();
    item?.run();
  };

  const onKeyDown = (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const by = event.key === 'ArrowDown' ? 1 : -1;
      const count = shown.length;
      if (count) setActive((was) => (Math.min(was, count - 1) + by + count) % count);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      run(shown[at]);
    } else if (event.key === 'Escape') {
      // Keys.jsx would close it as well; this keeps the key from going further.
      event.preventDefault();
      onClose();
    } else if (event.key === 'Tab') {
      // The field is the dialog's only stop; the rows are reached with the
      // arrows, so Tab stays here instead of leaving for the page behind.
      event.preventDefault();
    }
  };

  return (
    <div
      className="palette-backdrop"
      data-state={state}
      inert={state === 'closing'}
      onPointerDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <div className="palette" role="dialog" aria-modal="true" aria-label="command palette">
        <label className="palette-field">
          <Icon name="search" className="palette-sigil" />
          <input
            ref={inputRef}
            autoFocus
            className="palette-input"
            value={query}
            onChange={(event) => search(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder="search pages, posts, colors..."
            aria-label="command"
            role="combobox"
            aria-expanded={shown.length > 0}
            aria-controls="palette-list"
            aria-activedescendant={shown[at] ? `palette-${shown[at].id}` : undefined}
            autoComplete="off"
            spellCheck="false"
          />
          <kbd>esc</kbd>
          <button
            type="button"
            className="palette-close"
            onClick={onClose}
            aria-label="close search"
          >
            <Icon name="x" />
          </button>
        </label>
        {shown.length ? (
          <ul className="palette-list" id="palette-list" role="listbox" ref={listRef}>
            <li className="palette-cursor" role="presentation" aria-hidden="true" />
            {shown.map((item, i) => (
              <React.Fragment key={item.id}>
                {item.kind !== shown[i - 1]?.kind && (
                  <li className="palette-group" role="presentation">
                    {KINDS[item.kind][0]}
                  </li>
                )}
                <li
                  id={`palette-${item.id}`}
                  role="option"
                  aria-selected={i === at}
                  className={`palette-item${i === at ? ' is-active' : ''}`}
                  onPointerMove={(event) => {
                    if (event.clientX === pointer.current.x && event.clientY === pointer.current.y)
                      return;
                    pointer.current = { x: event.clientX, y: event.clientY };
                    setActive(i);
                  }}
                  onClick={() => run(item)}
                >
                  {item.swatch ? (
                    <span className="palette-swatch" data-palette={item.swatch} />
                  ) : (
                    <Icon name={item.icon || (item.copy ? 'copy' : KINDS[item.kind][1])} />
                  )}
                  <span className="palette-label">{marked(item.label, words)}</span>
                  {item.note && <span className="palette-note">{item.note}</span>}
                  {item.copy && copied && (
                    <span className="palette-note is-done" role="status">
                      copied
                    </span>
                  )}
                  {item.swatch === worn && <Icon name="check" className="palette-check" />}
                  {item.hint && (
                    <span className="palette-hint">
                      {item.hint.split(' ').map((k) => (
                        <kbd key={k}>{k}</kbd>
                      ))}
                    </span>
                  )}
                </li>
              </React.Fragment>
            ))}
          </ul>
        ) : (
          <p className="palette-empty">nothing matches “{query}”.</p>
        )}
        <div className="palette-foot" aria-hidden="true">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> move
          </span>
          <span>
            <kbd>enter</kbd> {shown[at]?.copy ? 'copy' : KINDS[shown[at]?.kind || 'action'][2]}
          </span>
          <span className="palette-count">
            {shown.length} result{shown.length === 1 ? '' : 's'}
          </span>
        </div>
      </div>
    </div>
  );
}
