// /links/<service>/: a redirect to the profile, or a small page of its own for
// a service with nowhere to redirect to (email).
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { avatarImage } from './app.mjs';
import { ogVersionedUrl, writeOembed } from './embeds.mjs';
import { withCsp } from './headers.mjs';
import {
  BASE,
  abs,
  dist,
  esc,
  linkServices,
  links,
  ogHost,
  profile,
  siteRoot,
  write,
} from './site.mjs';

function minimalRedirectFallback(service) {
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="robots" content="noindex" />
    <meta http-equiv="refresh" content="0;url=${esc(service.url)}" />
    <title>${esc(service.label)}</title>
  </head>
  <body>
    <p>Redirecting to <a href="${esc(service.url)}" rel="noopener noreferrer">${esc(service.url)}</a>…</p>
  </body>
</html>
`;
  return withCsp(html);
}

function linkContactPage(service, ogUrl, oembedUrl) {
  const shareUrl = abs(`links/${service.slug}`);
  const title = `${service.label} — ${profile.name}`;
  const cardTitle = `${service.label} — ${service.handle}`;
  const linksIndexUrl = `${BASE}/links/`;
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${esc(title)}</title>
    <link rel="icon" type="image/png" href="${esc(avatarImage(profile.avatar, 72).src)}" />
    <link rel="canonical" href="${esc(shareUrl)}" />
    <meta name="description" content="${esc(service.tagline)}" />
    <meta name="author" content="${esc(profile.name)}" />
    <meta name="robots" content="noindex, follow" />
    <meta name="referrer" content="strict-origin-when-cross-origin" />
    <meta name="theme-color" content="#3b82f6" />
    <meta property="og:site_name" content="${esc(ogHost)}" />
    <meta property="og:type" content="website" />
    <meta property="og:locale" content="en_US" />
    <meta property="og:url" content="${esc(shareUrl)}" />
    <meta property="og:title" content="${esc(cardTitle)}" />
    <meta property="og:description" content="${esc(service.tagline)}" />
    <meta property="og:image" content="${esc(ogUrl)}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:type" content="image/png" />
    <meta property="og:image:alt" content="${esc(cardTitle)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:creator" content="@${esc(links.x?.handle || profile.handle)}" />
    <meta name="twitter:title" content="${esc(cardTitle)}" />
    <meta name="twitter:description" content="${esc(service.tagline)}" />
    <meta name="twitter:image" content="${esc(ogUrl)}" />
    <meta name="twitter:image:alt" content="${esc(cardTitle)}" />
    <link rel="alternate" type="application/json+oembed" title="${esc(cardTitle)}" href="${esc(oembedUrl)}" />
    <style>
      *{box-sizing:border-box;margin:0;padding:0}
      body{min-height:100vh;display:grid;place-items:center;padding:24px;background:#09090b;color:#fafafa;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace}
      main{width:min(520px,100%);border:1px solid #27272a;border-top:3px solid #3b82f6;border-radius:14px;background:#111114;padding:28px}
      .path{color:#93939d;font-size:13px;margin-bottom:14px}
      .path b{color:#3b82f6}
      h1{font-size:20px;font-weight:700;margin-bottom:8px}
      p{color:#b4b4bd;font-size:14px;line-height:1.6;margin-bottom:20px}
      .actions{display:flex;flex-wrap:wrap;gap:10px}
      a{display:inline-flex;align-items:center;gap:6px;padding:8px 14px;border-radius:8px;font-size:13px;text-decoration:none}
      .primary{background:#2563eb;color:#fff;font-weight:600}
      .secondary{border:1px solid #27272a;color:#b4b4bd}
    </style>
  </head>
  <body>
    <main>
      <div class="path"><b>${esc(ogHost)}</b>/links/${esc(service.slug)}</div>
      <h1>${esc(cardTitle)}</h1>
      <p>${esc(service.tagline)}</p>
      <div class="actions">
        <a class="primary" href="${esc(service.url)}" rel="noopener noreferrer">Email ${esc(service.handle)}</a>
        <a class="secondary" href="${esc(linksIndexUrl)}">All links</a>
      </div>
    </main>
  </body>
</html>
`;
  return withCsp(html);
}

// External `/links/<service>/` paths issue real HTTP 302 redirects via
// Cloudflare's `_redirects` file (0 Worker invocations), so chat unfurlers
// follow through and render each destination website's own native embed.
export function writeLinkPages() {
  const redirectRules = [
    '# Common route aliases',
    `${BASE}/blogs ${BASE}/blog/ 301`,
    `${BASE}/blogs/ ${BASE}/blog/ 301`,
    `${BASE}/.well-known/ard.json ${BASE}/ard.json 301`,
    `${BASE}/.well-known/ai-catalog.json ${BASE}/ai-catalog.json 301`,
    '',
    '# External link short-URLs — HTTP 302 so unfurlers fetch the destination site embed.',
  ];
  for (const service of linkServices) {
    if (service.redirect) {
      const basePath = `${BASE}/links/${service.slug}`;
      redirectRules.push(`${basePath} ${service.url} 302`);
      redirectRules.push(`${basePath}/ ${service.url} 302`);
      // Minimal HTML fallback for static hosts that do not process `_redirects`.
      write(`links/${service.slug}`, minimalRedirectFallback(service));
    } else {
      const ogRel = `og/links-${service.slug}.png`;
      const oembedRel = `oembed/links-${service.slug}.json`;
      const ogUrl = ogVersionedUrl.get(ogRel);
      const oembedUrl = `${siteRoot}/${oembedRel}`;
      writeOembed(oembedRel, { title: `${service.label} — ${service.handle}`, ogUrl });
      write(`links/${service.slug}`, linkContactPage(service, ogUrl, oembedUrl));
    }
  }
  writeFileSync(join(dist, '_redirects'), `${redirectRules.join('\n')}\n`);
}
