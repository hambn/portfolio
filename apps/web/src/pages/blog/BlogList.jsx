// BlogList.jsx — post list: search, a filter menu (order, year, tags), pagination.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { currentRoute, feedHref, followRoute, routeHref } from '../../lib/router.js';
import Icon from '../../components/Icon.jsx';
import Marked from '../../components/Marked.jsx';
import SearchField from '../../components/SearchField.jsx';
import { useDismiss } from '../../hooks/useDismiss.js';
import { useFlip } from '../../hooks/useFlip.js';
import { usePresence } from '../../hooks/usePresence.js';
import { PortfolioData } from '../../lib/data.js';
import { ClickableTag, fmtDate, fmtShort, goToTag, readUrlTags, readUrlYear } from './blog-ui.jsx';

const POSTS_PER_PAGE = 15;
const ORDERS = ['newest', 'oldest', 'shortest'];

const yearOf = (post) => post.date?.slice(0, 4) || '';

/** The posts arrive newest first. */
function inOrder(posts, order) {
  if (order === 'oldest') return [...posts].reverse();
  if (order === 'shortest') return [...posts].sort((a, b) => a.minutes - b.minutes);
  return posts;
}

const FilterIcon = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <path
      d="M1 2.5h10M2.5 6h7M4.5 9.5h3"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
  </svg>
);

/** The words around a match that only the post's text has, so the row says why it is listed. */
function excerpt(post, query, body) {
  const q = query.trim().toLowerCase();
  if (!q || !body) return null;
  const shown = [post.title, post.description, ...post.tags].join(' ').toLowerCase();
  const at = shown.includes(q) ? -1 : body.indexOf(q);
  if (at < 0) return null;
  const from = Math.max(0, at - 36);
  const to = at + q.length + 48;
  return `${from ? '…' : ''}${body.slice(from, to).trim()}${to < body.length ? '…' : ''}`;
}

function PostRow({ post, query, body }) {
  const found = excerpt(post, query, body);
  return (
    <article className="post-row">
      <a
        href={routeHref(`blog/${post.slug}`)}
        onClick={followRoute(`blog/${post.slug}`)}
        className="post-row-link"
      >
        <span className="post-row-date">
          <time dateTime={post.date || undefined}>{fmtShort(post.date)}</time>
          <span className="post-row-read">{post.minutes} min read</span>
        </span>
        <span className="post-row-body">
          <span className="post-row-title">
            <Marked text={post.title} words={query} />
          </span>
          {post.description && (
            <span className="post-row-desc">
              <Marked text={post.description} words={query} />
            </span>
          )}
          {found && (
            <span className="post-row-found">
              <Marked text={found} words={query} />
            </span>
          )}
        </span>
      </a>
      {post.tags.length > 0 && (
        <div className="post-tags">
          {post.tags.map((t) => (
            <ClickableTag key={t} onClick={(e) => goToTag(t, e)}>
              {t}
            </ClickableTag>
          ))}
        </div>
      )}
    </article>
  );
}

/** One line of the filter menu: a label and its chips. */
function FilterGroup({ label, options, isOn, onPick }) {
  return (
    <div className="blog-filter-group" role="group" aria-label={label}>
      <span className="blog-filter-label" aria-hidden="true">
        {label}
      </span>
      <div className="blog-filter-options">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            className={`blog-chip${isOn(option) ? ' is-on' : ''}`}
            aria-pressed={isOn(option)}
            onClick={() => onPick(option)}
          >
            {option}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function PostList({ posts }) {
  const [query, setQuery] = useState('');
  const [activeTags, setActive] = useState([]);
  const [year, setYear] = useState('');
  const [order, setOrder] = useState(ORDERS[0]);
  const [filterOpen, setFilterOpen] = useState(false);
  const [page, setPage] = useState(1);
  const filterRef = useRef(null);
  // slug -> the post's lowercased text. Not part of the page: it is fetched
  // the first time the search field is focused or typed in.
  const [bodies, setBodies] = useState(() => PortfolioData.peek('blogSearch'));
  const loadBodies = () => {
    if (bodies) return;
    PortfolioData.getBlogSearch()
      .then(setBodies)
      .catch(() => {});
  };

  const readUrl = () => {
    setActive(readUrlTags());
    setYear(readUrlYear());
  };
  useEffect(readUrl, []);

  // Reset to page 1 whenever filters change
  useEffect(() => {
    setPage(1);
  }, [query, activeTags, year, order]);

  const closeFilter = useCallback(() => setFilterOpen(false), []);
  useDismiss(filterRef, filterOpen, closeFilter);
  const menu = usePresence(filterOpen);
  const [listRef, capture] = useFlip('.post-row');

  // Reflect the active tags and year in the URL, and react to tag links elsewhere.
  useEffect(() => {
    const parts = [
      activeTags.length && 'tag=' + activeTags.map(encodeURIComponent).join(','),
      year && 'year=' + year,
    ].filter(Boolean);
    const url = window.location.pathname + (parts.length ? '?' + parts.join('&') : '');
    window.history.replaceState(window.history.state, '', url);
  }, [activeTags, year]);

  useEffect(() => {
    // The list stays mounted for a moment while the page being opened loads;
    // by then the URL is that page's, and rewriting it here would drop its
    // query and fragment.
    const onPop = () => {
      if (currentRoute() === 'blog') readUrl();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const allTags = useMemo(() => {
    const counts = {};
    posts.forEach((p) =>
      p.tags.forEach((t) => {
        counts[t] = (counts[t] || 0) + 1;
      }),
    );
    return Object.keys(counts).sort((a, b) => counts[b] - counts[a] || a.localeCompare(b));
  }, [posts]);

  const years = useMemo(
    () => [...new Set(posts.map(yearOf).filter(Boolean))].sort().reverse(),
    [posts],
  );

  // Every change to the list goes through here, so the rows that stay glide.
  const refine = (change) => {
    capture();
    change();
  };
  const toggleTag = (t) =>
    refine(() =>
      setActive((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t])),
    );
  const pickYear = (y) => refine(() => setYear((was) => (was === y ? '' : y)));
  const reset = () =>
    refine(() => {
      setActive([]);
      setYear('');
      setOrder(ORDERS[0]);
    });
  const narrowed = activeTags.length + (year ? 1 : 0);

  // Titles, descriptions, tags and dates are searchable at once; the posts' text
  // joins them when it arrives. Built once per post list, not per keystroke.
  const searchIndex = useMemo(
    () =>
      new Map(
        posts.map((p) => [
          p,
          [p.title, p.description, p.tags.join(' '), p.date, fmtDate(p.date)]
            .join(' ')
            .toLowerCase() +
            ' ' +
            (bodies?.[p.slug] || ''),
        ]),
      ),
    [posts, bodies],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matching = posts.filter((p) => {
      if (year && yearOf(p) !== year) return false;
      if (!activeTags.every((t) => p.tags.includes(t))) return false;
      return !q || searchIndex.get(p).includes(q);
    });
    return inOrder(matching, order);
  }, [posts, query, activeTags, year, order, searchIndex]);

  const totalPages = Math.ceil(filtered.length / POSTS_PER_PAGE);
  const pagePosts = filtered.slice((page - 1) * POSTS_PER_PAGE, page * POSTS_PER_PAGE);
  const goToPage = (n) => {
    setPage(n);
    window.scrollTo(0, 0);
  };

  return (
    <main className="blog-page">
      <header className="page-head">
        <div>
          <h1 className="page-title">blog</h1>
          <p className="page-sub">notes on infra, tooling, and things i figure out</p>
        </div>
        <div className="blog-facts">
          <span role="status">
            {filtered.length < posts.length && `${filtered.length} of `}
            {posts.length} {posts.length === 1 ? 'post' : 'posts'}
          </span>
          <a className="blog-feed" href={feedHref()} title="follow the blog in a feed reader">
            rss
            <Icon name="arrow-up-right" className="icon-nudge is-out" />
          </a>
        </div>
      </header>

      <div className="blog-toolbar">
        <SearchField
          value={query}
          onChange={(text) => {
            capture();
            setQuery(text);
            loadBodies();
          }}
          onFocus={loadBodies}
          label="search posts"
          placeholder="search posts..."
        />

        {posts.length > 1 && (
          <div ref={filterRef} className="blog-filter">
            <button
              type="button"
              className={`blog-filter-toggle${narrowed ? ' is-on' : ''}`}
              aria-expanded={filterOpen}
              onClick={() => setFilterOpen((o) => !o)}
            >
              <FilterIcon />
              filter{narrowed > 0 ? ` · ${narrowed}` : ''}
            </button>

            {menu && (
              <div className="pop blog-filter-menu" data-state={menu}>
                <FilterGroup
                  label="order"
                  options={ORDERS}
                  isOn={(option) => option === order}
                  onPick={(option) => refine(() => setOrder(option))}
                />
                {years.length > 1 && (
                  <FilterGroup
                    label="year"
                    options={years}
                    isOn={(option) => option === year}
                    onPick={pickYear}
                  />
                )}
                {allTags.length > 0 && (
                  <FilterGroup
                    label="tags"
                    options={allTags}
                    isOn={(option) => activeTags.includes(option)}
                    onPick={toggleTag}
                  />
                )}
                {(narrowed > 0 || order !== ORDERS[0]) && (
                  <button type="button" className="blog-filter-clear" onClick={reset}>
                    reset
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {narrowed > 0 && (
        <div className="blog-active-tags">
          {year && (
            <button type="button" className="blog-chip is-on" onClick={() => pickYear(year)}>
              {year}
              <Icon name="x" />
            </button>
          )}
          {activeTags.map((t) => (
            <button key={t} type="button" className="blog-chip is-on" onClick={() => toggleTag(t)}>
              {t}
              <Icon name="x" />
            </button>
          ))}
        </div>
      )}

      {pagePosts.length === 0 ? (
        <p className="blog-empty">
          no posts match.{' '}
          <button
            type="button"
            className="blog-filter-clear"
            onClick={() => {
              setQuery('');
              reset();
            }}
          >
            show all
          </button>
        </p>
      ) : (
        <div ref={listRef}>
          {pagePosts.map((post) => (
            <PostRow key={post.slug} post={post} query={query} body={bodies?.[post.slug]} />
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <nav className="blog-pager" aria-label="pagination">
          <button
            type="button"
            className="blog-chip blog-pager-step"
            onClick={() => goToPage(Math.max(1, page - 1))}
            disabled={page === 1}
          >
            <Icon name="arrow-left" />
            prev
          </button>

          {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              type="button"
              className={`blog-chip${n === page ? ' is-on' : ''}`}
              aria-current={n === page ? 'page' : undefined}
              onClick={() => goToPage(n)}
            >
              {n}
            </button>
          ))}

          <button
            type="button"
            className="blog-chip blog-pager-step"
            onClick={() => goToPage(Math.min(totalPages, page + 1))}
            disabled={page === totalPages}
          >
            next
            <Icon name="arrow-right" />
          </button>
        </nav>
      )}
    </main>
  );
}
