// BlogPost.jsx — single post view: the build's rendered HTML, TOC + scrollspy,
// code/permalink copy, and on-demand Mermaid diagrams.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PortfolioData } from '../../lib/data.js';
import { REPO } from '../../components/Footer.jsx';
import Icon from '../../components/Icon.jsx';
import { useCopy } from '../../hooks/useCopy.js';
import { followRoute, routeHref } from '../../lib/router.js';
import { ClickableTag, fmtDate, goToTag } from './blog-ui.jsx';
import { EXTERNAL } from '../../lib/external.js';

// The post's HTML arrives finished from the build (scripts/render-post.mjs):
// highlighted, with its code-block chrome, heading anchors and table wrappers.
// Only diagrams are left for the browser, and only a post that has one pays
// for the library that draws them. The source stays on the page as written
// until its drawing is ready, so the block changes size once, and a diagram
// that fails to draw stays readable.
//
// Mermaid bakes the theme's colours into what it draws, so a theme flip draws
// them again, from the source each drawing keeps. Only the latest pass over an
// article may change it, and a drawing's id is never used twice.
// The only unsanitized HTML this page accepts is the repository's own
// build output. Never authorize arbitrary script or script URL strings.
const postPolicy = globalThis.trustedTypes?.createPolicy('portfolio-post', {
  createHTML: (source) => source,
});
let drawings = 0;
const latestPass = new WeakMap();

async function drawDiagrams(root) {
  const blocks = [
    ...[...root.querySelectorAll('pre > code.language-mermaid')].map((code) => ({
      host: code.parentElement,
      source: code.textContent,
    })),
    ...[...root.querySelectorAll('.mermaid[data-source]')].map((host) => ({
      host,
      source: host.dataset.source,
    })),
  ];
  if (!blocks.length) return;
  const pass = {};
  latestPass.set(root, pass);
  blocks.forEach(({ host }) => host.classList.add('is-drawing'));
  let mermaid;
  try {
    const [library, { default: purify }] = await Promise.all([
      import('mermaid'),
      import('dompurify'),
    ]);
    if (latestPass.get(root) !== pass || !root.isConnected) return;
    // Mermaid uses string HTML sinks internally. Only install a sanitizing
    // fallback on diagram visits; other pages reject those sinks by default.
    if (globalThis.trustedTypes && !globalThis.trustedTypes.defaultPolicy) {
      globalThis.trustedTypes.createPolicy('default', {
        createHTML: (source) => purify.sanitize(source, { RETURN_TRUSTED_TYPE: false }),
      });
    }
    mermaid = library.default;
  } catch (error) {
    console.warn('mermaid', error);
    blocks.forEach(({ host }) => host.classList.remove('is-drawing'));
    return;
  }
  // Drawn in the site's own colours rather than one of Mermaid's stock
  // themes: boxes are the page's raised surface, lines and labels its text
  // colours, and a label's backing is the panel the diagram sits on.
  const tokens = getComputedStyle(document.documentElement);
  const token = (name) => tokens.getPropertyValue(name).trim();
  const light = document.documentElement.getAttribute('data-theme') === 'light';
  const panel = token('--background-subtle');
  mermaid.initialize({
    startOnLoad: false,
    // Flat boxes with a plain border; the default look adds a grey drop
    // shadow, which reads as a glow on a dark page.
    look: 'classic',
    // Drawn a little tighter than the defaults, so a left-to-right flow of
    // four or five steps still fits the reading column at a readable size,
    // with enough rank breathing room for edge labels.
    flowchart: { nodeSpacing: 40, rankSpacing: 44, padding: 12 },
    theme: 'base',
    themeVariables: {
      darkMode: !light,
      background: panel,
      primaryColor: light ? token('--background') : token('--background-muted'),
      primaryTextColor: token('--foreground'),
      primaryBorderColor: token('--border-strong'),
      secondaryColor: panel,
      tertiaryColor: panel,
      lineColor: token('--foreground-subtle'),
      textColor: token('--foreground-muted'),
      edgeLabelBackground: panel,
      clusterBkg: panel,
      clusterBorder: token('--border'),
      noteBkgColor: token('--background-muted'),
      noteTextColor: token('--foreground'),
      noteBorderColor: token('--border-strong'),
    },
    securityLevel: 'strict',
    fontFamily: 'var(--font-mono)',
  });
  for (const { host, source } of blocks) {
    const id = `diagram-${drawings++}`;
    try {
      const { svg } = await mermaid.render(id, source);
      if (latestPass.get(root) !== pass || !host.isConnected) return;
      const diagram = document.createElement('div');
      diagram.className = 'mermaid';
      diagram.dataset.source = source;
      // Mermaid's strict renderer has already sanitized the final SVG, including
      // the foreignObject labels that a generic HTML policy would strip.
      diagram.innerHTML = postPolicy?.createHTML(svg) ?? svg;
      // Mermaid scales a drawing down to the column, however narrow. Its
      // natural width goes to the stylesheet, which stops the shrinking while
      // the labels are still readable and scrolls the panel instead.
      const natural = parseFloat(diagram.firstElementChild?.style.maxWidth);
      if (natural) diagram.style.setProperty('--diagram-width', `${Math.round(natural)}px`);
      host.replaceWith(diagram);
    } catch (error) {
      console.warn('mermaid', error);
      // A failed render leaves its scratch element behind.
      document.getElementById(`d${id}`)?.remove();
      host.classList.remove('is-drawing');
    }
  }
}

// One click handler on the article serves both code copy buttons and `#`
// heading permalink anchors.
const copyTimers = new WeakMap();
async function handleArticleClick(event) {
  const anchor = event.target instanceof Element ? event.target.closest('.heading-anchor') : null;
  if (anchor && navigator.clipboard) {
    const href = anchor.getAttribute('href') || '';
    if (href.startsWith('#')) {
      const full = `${window.location.origin}${window.location.pathname}${href}`;
      navigator.clipboard
        .writeText(full)
        .then(() => {
          clearTimeout(copyTimers.get(anchor));
          anchor.textContent = '✓';
          anchor.classList.add('is-copied');
          copyTimers.set(
            anchor,
            setTimeout(() => {
              anchor.textContent = '#';
              anchor.classList.remove('is-copied');
            }, 1400),
          );
        })
        .catch(() => {});
    }
    return;
  }
  const button = event.target instanceof Element ? event.target.closest('.code-copy') : null;
  const code = button?.parentElement.querySelector('pre > code');
  if (!code || !navigator.clipboard) return;
  try {
    await navigator.clipboard.writeText(code.textContent);
    clearTimeout(copyTimers.get(button));
    button.textContent = 'copied';
    button.classList.add('copied');
    copyTimers.set(
      button,
      setTimeout(() => {
        button.textContent = 'copy';
        button.classList.remove('copied');
      }, 1400),
    );
  } catch {
    // Leave the button unchanged when clipboard access is denied.
  }
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decodeEntities = (text) =>
  text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (whole, name) => {
    if (name[0] !== '#') return ENTITIES[name.toLowerCase()] ?? whole;
    const hex = name[1] === 'x' || name[1] === 'X';
    const code = hex ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return Number.isInteger(code) && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });

/**
 * The h2/h3 headings of a post's rendered HTML, for the table of contents.
 * Read from the string rather than the DOM so the prerender draws the list
 * too: added after hydration, it pushed the whole article down (CLS 0.04).
 */
function collectHeadings(html) {
  const headings = [];
  const pattern = /<h([23])\b[^>]*?\sid="([^"]+)"[^>]*>([\s\S]*?)<\/h\1>/gi;
  for (const [, level, id, inner] of (html || '').matchAll(pattern)) {
    const text = inner
      .replace(/<a\b[^>]*class="heading-anchor"[^>]*>[\s\S]*?<\/a>/gi, '')
      .replace(/<[^>]+>/g, '');
    headings.push({
      id: decodeEntities(id),
      text: decodeEntities(text).trim(),
      level: Number(level),
    });
  }
  return headings;
}

// A neighbouring post, at the foot of the one being read. `hotkey` is the key
// components/Keys.jsx presses this link for.
function PostStep({ post, hotkey, newer = false }) {
  const route = `blog/${post.slug}`;
  return (
    <a
      href={routeHref(route)}
      onClick={followRoute(route)}
      className={`post-step${newer ? ' is-newer' : ''}`}
      data-hotkey={hotkey}
    >
      <span className="post-step-label">
        {newer ? 'newer ' : <Icon name="arrow-left" />}
        {newer ? <Icon name="arrow-right" /> : ' older'}
      </span>
      <span className="post-step-title">{post.title}</span>
    </a>
  );
}

export default function PostView({ post, older, newer }) {
  const ref = useRef(null);
  const [html, setHtml] = useState(() => PortfolioData.peekPost(post.slug));
  const [activeId, setActiveId] = useState('');
  const [linkCopied, copyPostLink] = useCopy(
    typeof window !== 'undefined' ? window.location.href : '',
  );
  // Opened from another page: the browser looked for the URL's fragment before
  // this post's headings existed, so go to it once they do.
  const arrivedLate = useRef(html == null);

  // A post's own page already contains its HTML; any other is one small file.
  useEffect(() => {
    if (html != null) return;
    let alive = true;
    PortfolioData.getPostHtml(post.slug)
      .then((rendered) => {
        if (alive) setHtml(rendered);
      })
      .catch(() => {
        // The slug is plain lowercase (scripts/blog-index.mjs), so it needs no
        // escaping; the Markdown copy sits beside the post's page.
        if (alive)
          setHtml(
            `<p>this post failed to load. <a href="${routeHref('blog')}${post.slug}.md">read it as markdown</a></p>`,
          );
      });
    return () => {
      alive = false;
    };
  }, [html, post.slug]);

  const headings = useMemo(() => collectHeadings(html), [html]);
  const article = useMemo(() => postPolicy?.createHTML(html || '') ?? (html || ''), [html]);
  useEffect(() => {
    const root = ref.current;
    if (html == null || !root) return undefined;
    if (arrivedLate.current) {
      let wanted = window.location.hash.slice(1);
      try {
        wanted = decodeURIComponent(wanted);
      } catch {
        // a malformed fragment matches no heading
      }
      if (wanted) root.querySelector(`[id="${CSS.escape(wanted)}"]`)?.scrollIntoView();
    }

    setActiveId(headings[0]?.id || '');

    let spy;
    if (headings.length >= 2 && typeof IntersectionObserver === 'function') {
      const elements = headings.map((h) => document.getElementById(h.id)).filter(Boolean);
      const visible = new Set();
      spy = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) visible.add(entry.target.id);
            else visible.delete(entry.target.id);
          }
          const top = headings.find((h) => visible.has(h.id));
          if (top) setActiveId(top.id);
        },
        { rootMargin: '-72px 0px -65% 0px', threshold: 0 },
      );
      elements.forEach((el) => spy.observe(el));
    }

    const hasDiagrams = Boolean(
      root.querySelector('pre > code.language-mermaid, .mermaid[data-source]'),
    );
    let themed;
    if (hasDiagrams) {
      drawDiagrams(root);
      themed = new MutationObserver(() => drawDiagrams(root));
      themed.observe(document.documentElement, {
        attributeFilter: ['data-theme', 'data-palette'],
      });
    }
    return () => {
      spy?.disconnect();
      themed?.disconnect();
    };
  }, [html, headings]);

  // The rail's marker follows the heading being read.
  const railRef = useRef(null);
  useEffect(() => {
    const link = railRef.current?.querySelector('.is-active');
    if (!link) return;
    const list = link.closest('ol');
    list.style.setProperty('--at', `${link.offsetTop}px`);
    list.style.setProperty('--tall', `${link.offsetHeight}px`);
  }, [activeId, headings]);

  const showToc = headings.length >= 2;
  const tocList = showToc && (
    <ol className="post-toc-list">
      {headings.map((item) => (
        <li key={item.id} className={item.level === 3 ? 'is-sub' : undefined}>
          <a
            href={`#${item.id}`}
            className={activeId === item.id ? 'is-active' : undefined}
            onClick={() => setActiveId(item.id)}
          >
            {item.text}
          </a>
        </li>
      ))}
    </ol>
  );

  return (
    <main className="blog-page">
      <div className="blog-progress" aria-hidden="true" />
      <a className="blog-back" href={routeHref('blog')} onClick={followRoute('blog')}>
        <Icon name="arrow-left" className="icon-nudge is-back" />
        all posts
      </a>

      <header className="post-header">
        <h1 className="post-title">{post.title}</h1>
        {post.description && <p className="post-lede">{post.description}</p>}
        <div className="post-facts">
          <time dateTime={post.date || undefined}>{fmtDate(post.date)}</time>
          {post.updated && (
            <span>
              updated <time dateTime={post.updated}>{fmtDate(post.updated)}</time>
            </span>
          )}
          <span>{post.minutes} min read</span>
          {post.tags.length > 0 && (
            <div className="post-tags">
              {post.tags.map((t) => (
                <ClickableTag key={t} onClick={() => goToTag(t)}>
                  {t}
                </ClickableTag>
              ))}
            </div>
          )}
        </div>
      </header>

      {showToc && (
        <React.Fragment>
          <details className="post-toc-inline">
            <summary>
              on this page
              <Icon name="arrow-right" />
            </summary>
            {tocList}
          </details>
          <aside ref={railRef} className="post-toc-rail" aria-label="table of contents">
            <p className="post-toc-heading">on this page</p>
            {tocList}
          </aside>
        </React.Fragment>
      )}

      <div
        ref={ref}
        className="markdown-body"
        onClick={handleArticleClick}
        dangerouslySetInnerHTML={{ __html: article }}
      />

      <div className="post-meta-foot">
        {post.path && (
          <a
            className="post-source"
            href={`${REPO}/blob/main/content/blogs/${post.path}`}
            {...EXTERNAL}
          >
            <Icon name="git-commit" />
            content/blogs/{post.path}
            <Icon name="arrow-up-right" className="icon-nudge is-out" />
          </a>
        )}
        <a className="post-share" href={`${routeHref('blog')}${post.slug}.md`}>
          <Icon name="file" />
          markdown
        </a>
        <button type="button" className="post-share" onClick={copyPostLink}>
          <Icon name={linkCopied ? 'check' : 'link'} />
          {linkCopied ? 'link copied' : 'copy link'}
        </button>
      </div>

      {(older || newer) && (
        <nav className="post-steps" aria-label="more posts">
          {older ? <PostStep post={older} hotkey="[" /> : <span />}
          {newer && <PostStep post={newer} hotkey="]" newer />}
        </nav>
      )}
    </main>
  );
}
