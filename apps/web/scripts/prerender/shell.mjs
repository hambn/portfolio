// The document every page is poured into: Vite's index.html with its critical
// CSS inlined and its early preloads in front, plus each route's own assets.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { API_BASE, avatarImage } from './app.mjs';
import { BASE, SITE, between, dist, esc, links, profile } from './site.mjs';

/* ── lazy route chunks ──
 * Pages are dynamic imports, so the browser only discovers a route's chunk
 * after the app boots — one round-trip too late. Vite's build manifest maps
 * each page component to its built file; preload it (and its shared imports)
 * with the HTML instead. */
let manifest = {};
try {
  manifest = JSON.parse(readFileSync(join(dist, '.vite', 'manifest.json'), 'utf8'));
} catch {
  // manifest: false in vite.config.js — pages still work, just without the hint.
}
const pageEntries = Object.fromEntries(
  (manifest['index.html']?.dynamicImports || [])
    .filter((k) => /^src\/pages\/[^/]+\/[A-Z]/.test(k))
    .map((k) => [/^src\/pages\/([^/]+)\//.exec(k)[1], k]),
);

// Stylesheets inlineStylesheet() has folded into the template as <style>.
const inlinedCss = new Set();

/* Vite's preload helper decides whether a chunk's stylesheet is already on the
 * page by looking for a <link rel="stylesheet"> with its URL. An inlined
 * <style> is invisible to it, so it would download the file again, and a lazy
 * route waits for that before rendering. A disabled link satisfies the lookup
 * without a request; it has to be created by script, because one written into
 * the HTML is still fetched by the preload scanner. */
function markInlined(hrefs) {
  if (!hrefs.length) return '';
  return `  <script>for(const h of ${JSON.stringify(hrefs)})document.head.appendChild(Object.assign(document.createElement('link'),{rel:'stylesheet',disabled:true,href:h}))</script>`;
}

/** Contents of a built asset addressed by its public href, or null if missing. */
function readAsset(href) {
  try {
    return readFileSync(join(dist, href.replace(BASE, '').replace(/^\//, '')), 'utf8');
  } catch {
    return null;
  }
}

/* ── route fonts ──
 * A face declared in a route's own stylesheet is only requested once the page
 * has been laid out, after the whole document is parsed. The faces a route
 * sets above the fold on every visit are preloaded with the HTML (and sent as
 * Early Hints, prerender/headers.mjs) so they land with the first paint
 * instead of swapping in after it. Matched against the built file names. */
const ROUTE_FONTS = {
  // The first link cards: Email and Telegram in Roboto, Discord and Spotify in
  // DM Sans. Both are fetched on load at phone and desktop widths alike.
  links: [
    /\/dm-sans-latin-wght-normal-[\w-]+\.woff2$/,
    /\/roboto-latin-wght-normal-[\w-]+\.woff2$/,
  ],
};

export function assetLinks(page) {
  const seen = new Set();
  const fonts = [];
  const out = [];
  const inlined = [];
  const linked = new Set([
    ...inlinedCss,
    ...[...template.matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => m[1]),
  ]);
  function add(rel, file) {
    const href = `${BASE}/${file}`;
    if (linked.has(href)) return;
    linked.add(href);
    out.push(`  <link rel="${rel}" crossorigin href="${href}" />`);
  }
  // A route's own stylesheet blocks the first paint exactly like the entry one
  // does, and it is only a few KB, so fold it in too. Linking is kept as the
  // fallback for a file the manifest names but the build didn't emit.
  function addStyle(file) {
    const href = `${BASE}/${file}`;
    if (linked.has(href)) return;
    linked.add(href);
    const css = readAsset(href);
    if (css !== null) inlined.push(href);
    for (const [, url] of (css || '').matchAll(/url\(\s*['"]?([^'")]+\.woff2)['"]?\s*\)/g)) {
      if (!linked.has(url) && (ROUTE_FONTS[page] || []).some((name) => name.test(url))) {
        linked.add(url);
        fonts.push(
          `  <link rel="preload" as="font" type="font/woff2" crossorigin href="${url}" />`,
        );
      }
    }
    out.push(
      css === null
        ? `  <link rel="stylesheet" crossorigin href="${href}" />`
        : `  <style>${css}</style>`,
    );
  }
  function visit(k) {
    if (!k || seen.has(k)) return;
    seen.add(k);
    const m = manifest[k];
    if (!m) return;
    if (m.file) add('modulepreload', m.file);
    for (const css of m.css || []) addStyle(css);
    for (const dep of m.imports || []) visit(dep);
  }
  visit(pageEntries[page]);
  out.push(...fonts, markInlined(inlined));
  return out.filter(Boolean).join('\n');
}

/** Early Hints for a route: the hrefs of its chunks and fonts (see above). */
export function routeHints(page) {
  return [
    ...assetLinks(page).matchAll(/<link rel="(modulepreload|preload)"[^>]*href="([^"]+)"/g),
  ].map(([, rel, href]) =>
    rel === 'preload'
      ? `<${href}>; rel=preload; as=font; crossorigin`
      : `<${href}>; rel=modulepreload; crossorigin`,
  );
}

/* ── critical CSS ──
 * The app's one stylesheet is small but render-blocking: the browser can't
 * find it until the HTML arrives, and can't paint until it lands. Inlining it
 * collapses that round-trip out of the critical path. Client-side navigation
 * reuses the same document, so no route pays for it twice. */
function inlineStylesheet(html) {
  return html.replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/, (tag, href) => {
    const css = readAsset(href);
    if (css === null) return tag; // Leave the link in place if the file moved.
    // Remember it: assetLinks() walks the manifest and would otherwise link
    // this same file again as a route dependency.
    inlinedCss.add(href);
    return `<style>${css}</style>\n${markInlined([href]).trimStart()}`;
  });
}

/* ── early head preloads ──
 * Pull Vite's modulepreload hints (react, entry, shared runtime) up to the top
 * of <head>, right next to the font preload and BEFORE the 13–70 KB of inlined
 * critical CSS, so the browser discovers them in the first 14 KB TCP packet. */
function hoistPreloads(html) {
  const tags = [];
  const stripped = html.replace(/<link\s+rel="modulepreload"[^>]*>/g, (tag) => {
    tags.push(tag.trim());
    return '';
  });
  const src = /<script type="module"[^>]*src="([^"]+)"/.exec(stripped)?.[1];
  if (src && !tags.some((t) => t.includes(`href="${src}"`))) {
    tags.unshift(`<link rel="modulepreload" crossorigin href="${src}" />`);
  }
  const externalApi = /^https?:\/\//.test(API_BASE) ? new URL(API_BASE).origin : '';
  if (externalApi && externalApi !== SITE) {
    tags.unshift(`<link rel="preconnect" href="${esc(externalApi)}" crossorigin />`);
  }
  if (!tags.length) return stripped;
  return stripped.replace(
    /(<meta name="viewport"[^>]*>)/,
    (viewport) => `${viewport}\n    ${tags.join('\n    ')}`,
  );
}

/* ── body font ──
 * Preloading the upright latin JetBrains Mono woff2 starts the download in the
 * first TCP packet alongside the entry/react scripts. Paired with `font-display:
 * swap` and the metric-matched fallback in styles/fonts.css, fast visits paint
 * directly in JetBrains Mono and slow links never block text paint. */
function preloadFont(html) {
  const href = /url\(([^)]*\/jetbrains-mono-(?!italic)[^)/]*\.woff2)\)/.exec(html)?.[1];
  if (!href) return html;
  return html.replace(
    /(<meta name="viewport"[^>]*>)/,
    (viewport) =>
      `${viewport}\n    <link rel="preload" as="font" type="font/woff2" crossorigin href="${href.replace(/['"]/g, '')}" />`,
  );
}

export const template = preloadFont(
  hoistPreloads(inlineStylesheet(readFileSync(join(dist, 'index.html'), 'utf8'))),
)
  .replace(/(<meta\s+name="author"\s+content=")[^"]*(")/, between(esc(profile.name)))
  .replace(/(<meta\s+property="og:image"\s+content=")[^"]*(")/, between(esc(profile.avatar)))
  // The tab icon is drawn at 32px at most, so ask the proxy for a small
  // rendition rather than the full-size image the og: tags advertise: the one
  // home's avatar already loads at 1x (AVATAR_SIZE in pages/home/Intro.jsx),
  // so there the icon costs no second download.
  .replace(
    /(<link\s+rel="icon"[^>]*\shref=")[^"]*(")/,
    between(esc(avatarImage(profile.avatar, 72).src)),
  )
  .replace(
    /(<meta\s+name="twitter:creator"\s+content=")[^"]*(")/,
    between(`@${esc(links.x?.handle || profile.handle)}`),
  );
