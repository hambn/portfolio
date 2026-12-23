// dist/_headers: the Content-Security-Policy and the Early Hints links.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { API_BASE } from './app.mjs';
import { routeHints } from './shell.mjs';
import { BASE, dist } from './site.mjs';

// The HTML routes given Early Hints, and the page each one renders.
const ROUTE_PAGES = {
  '/': 'home',
  '/projects/': 'projects',
  '/blog/': 'blog',
  '/blog/*': 'blog',
  '/links/': 'links',
  '/resume/': 'resume',
};

/* ── Content-Security-Policy ──
 * Cloudflare and nginx serve the same build-generated HTTP policy.
 * Scripts run only from this origin, plus the few inline ones the
 * page carries, each allowed by the hash of its exact text: markup that gets
 * injected some other way (a post, an API answer) cannot run a script, load a
 * plugin or repoint relative URLs. Styles stay open to inline use, which React
 * style props, the inlined critical CSS and Mermaid all need.
 *
 * The API answers from another origin and cards load art from the providers'
 * own hosts, so images, media and fetches are held to https rather than to a
 * list; a plain-http API base (local development) is named explicitly. */
const apiOrigin = /^http:/.test(API_BASE) ? new URL(API_BASE).origin : '';
const apiSocket = apiOrigin.replace(/^http/, 'ws');
const INLINE_SCRIPT = /<script(?![^>]*\s(?:src|type)=)[^>]*>([\s\S]*?)<\/script>/g;
const cspHashes = new Set();

export function withCsp(html) {
  // Only the build-controlled head may authorize scripts. Never sign markup
  // inside the rendered post or page body.
  const head = html.slice(0, html.indexOf('</head>'));
  for (const match of head.matchAll(INLINE_SCRIPT)) {
    cspHashes.add(`'sha256-${createHash('sha256').update(match[1]).digest('base64')}'`);
  }
  // Full CSP is emitted as a real HTTP header in dist/_headers (below) rather
  // than a <meta> tag so frame-ancestors, Trusted Types, and strict-header
  // audits apply cleanly without duplicate meta-CSP warnings.
  return html;
}

/** Write the policy and the Early Hints into the built `_headers`. Runs last:
 * every page has to have passed through withCsp() by then. */
export function writeHeaders(template) {
  const httpCsp = [
    `default-src 'self'`,
    `script-src 'self' ${[...cspHashes].join(' ')}`.trimEnd(),
    `script-src-attr 'none'`,
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' data: blob: https: ${apiOrigin}`.trimEnd(),
    `media-src 'self' https: ${apiOrigin}`.trimEnd(),
    `font-src 'self' data:`,
    `connect-src 'self' https: wss: ${apiOrigin} ${apiSocket}`.trimEnd(),
    `worker-src 'self' blob:`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
    `trusted-types portfolio-jsonld portfolio-post dompurify default`,
    `require-trusted-types-for 'script'`,
  ].join('; ');
  const headersPath = join(dist, '_headers');
  // Emit Link headers on HTML routes so Cloudflare 103 Early Hints starts
  // fetching JetBrains Mono + entry/React scripts while the HTML is in flight,
  // followed by the route's own chunks and fonts: the page cannot hydrate
  // before its chunk arrives, and this way it is not one round-trip behind.
  const earlyHintLines = [];
  const fontPreloadHref = /<link rel="preload" as="font"[^>]*href="([^"]+)"/.exec(template)?.[1];
  if (fontPreloadHref) {
    earlyHintLines.push(`  Link: <${fontPreloadHref}>; rel=preload; as=font; crossorigin`);
  }
  for (const match of template.matchAll(/<link rel="modulepreload"[^>]*href="([^"]+)"/g)) {
    earlyHintLines.push(`  Link: <${match[1]}>; rel=modulepreload; crossorigin`);
  }
  const earlyHintBlocks = earlyHintLines.length
    ? [
        '',
        ...Object.entries(ROUTE_PAGES).map(([routePath, page]) =>
          [
            `${BASE}${routePath}`,
            ...earlyHintLines,
            ...routeHints(page).map((link) => `  Link: ${link}`),
          ].join('\n'),
        ),
        '',
      ].join('\n')
    : '';
  writeFileSync(
    headersPath,
    readFileSync(headersPath, 'utf8').replace(
      /^(\s*)Content-Security-Policy:.*$/m,
      `$1Content-Security-Policy: ${httpCsp}`,
    ) + earlyHintBlocks,
  );
}
