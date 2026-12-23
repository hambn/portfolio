// Static prerenderer — runs after `vite build`.
//
// The app is a client-rendered SPA, so crawlers and social scrapers (which
// don't run JS) would otherwise see an empty shell with one shared <title>.
// This emits a real HTML file per route with a unique title/description/
// canonical/OG tags, JSON-LD, route chunk hints, and the actual React markup.
// The client hydrates this markup without replacing it with a second layout.
// It also writes sitemap.xml, robots.txt, the RSS feed, and the plain-text
// copies for agents (llms.txt, llms-full.txt, one .md per post).

//
// This file builds the pages; the rest of the output is in prerender/:
//   site.mjs         origin, content and escaping helpers, shared by all
//   app.mjs          the React app, loaded for static rendering
//   shell.mjs        index.html with critical CSS and preloads, route assets
//   embeds.mjs       social cards and oEmbed files
//   link-pages.mjs   /links/<service>/ redirects and pages
//   feeds.mjs        feed.xml, feed.json, sitemap.xml
//   agent-files.mjs  llms.txt, ard.json, robots.txt, posts as Markdown
//   headers.mjs      Content-Security-Policy and Early Hints in _headers

import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { routes } from '../src/routes.js';
import {
  INDEX_ROBOTS,
  isoDate,
  notFoundTitle,
  oembedPath,
  ogImagePath,
  pageGraph,
  projectListLd,
  routeMetadata,
} from '../src/lib/metadata.js';
import { writeAgentFiles } from './prerender/agent-files.mjs';
import { featured, render } from './prerender/app.mjs';
import { ogCardMeta, ogVersionedUrl, renderAndSaveOg, writeOembed } from './prerender/embeds.mjs';
import { writeFeeds } from './prerender/feeds.mjs';
import { withCsp, writeHeaders } from './prerender/headers.mjs';
import { writeLinkPages } from './prerender/link-pages.mjs';
import { assetLinks, template } from './prerender/shell.mjs';
import {
  abs,
  between,
  blogTags,
  dist,
  esc,
  linkServices,
  links,
  literal,
  meta,
  ogHost,
  personLd,
  postIndex,
  postMarkdownUrl,
  posts,
  profile,
  projects,
  renderedPosts,
  resume,
  siteRoot,
  write,
} from './prerender/site.mjs';

/** Apply per-route <head> meta + inject body content into the shell. */
function page({
  title,
  desc,
  path,
  type = 'website',
  notFound = false,
  ogImage = `${siteRoot}/og/home.png`,
  ogAlt = title,
  oembedUrl = '',
  jsonLd,
  extraHead = '',
  preload = '',
}) {
  // Trailing slash matches how GitHub Pages serves directory index.html files.
  const url = abs(path);
  // The small public link directory avoids a config request before /site.
  const data = { profile, links };
  // A 404 has no structured data of its own. Preserve the author for the
  // first real page reached via client navigation from that document.
  if (notFound) data.person = personLd;
  // The not-found page shares home's path but renders none of its content.
  const home = !path && !notFound;
  if (home || path === 'resume') data.resume = resume;
  // Home lists the newest posts and cross-links skills that match blog tags.
  if (home) {
    data.recentPosts = postIndex
      .slice(0, 3)
      .map(({ slug, title, date, minutes }) => ({ slug, title, date, minutes }));
    data.blogTags = blogTags;
  }
  if (home || path === 'projects') data.projects = projects;
  if (path === 'blog' || path?.startsWith('blog/')) data.blogIndex = postIndex;
  if (path?.startsWith('blog/')) {
    const post = posts.find((p) => `blog/${p.slug}` === path);
    if (post) data.postHtml = { [post.slug]: renderedPosts.get(post.slug) };
  }
  let content = notFound ? '' : render(path || 'home', data);
  // Every image rendered with fetchPriority="high" (the home avatar, the LCP)
  // is preloaded from the top of <head>, so it starts in packet #1. Preact's
  // renderer, unlike React's, does not emit these links itself.
  const hoistedImages = [];
  for (const [img] of content.matchAll(/<img\s[^>]*\bfetchPriority="high"[^>]*>/gi)) {
    const attr = (name) => new RegExp(`\\s${name}="([^"]*)"`, 'i').exec(img)?.[1];
    const srcset = attr('srcset');
    const sizes = attr('sizes');
    const source = srcset
      ? `imagesrcset="${srcset}"${sizes ? ` imagesizes="${sizes}"` : ''}`
      : `href="${attr('src')}"`;
    hoistedImages.push(`<link rel="preload" as="image" ${source} fetchpriority="high"/>`);
  }
  const serialized = JSON.stringify(data).replace(/</g, '\\u003c');

  // Split route modulepreloads and font preloads (early in <head>) from route
  // inline styles.
  const routeModulePreloads = [];
  const routeFontPreloads = [];
  const routeRest = preload
    .split('\n')
    .filter((line) => {
      if (line.includes('rel="modulepreload"')) {
        routeModulePreloads.push(line.trim());
        return false;
      }
      if (line.includes('rel="preload"')) {
        routeFontPreloads.push(line.trim());
        return false;
      }
      return Boolean(line);
    })
    .join('\n');
  const earlyHints = [...hoistedImages, ...routeModulePreloads];

  // No image preload here on purpose: the home avatar's comes from its
  // fetchPriority="high" (hoistedImages, above). A second link for the same
  // URL would only duplicate markup.
  const head = [
    // A not-found page names no canonical URL: it is no page's duplicate.
    notFound ? '' : `  <link rel="canonical" href="${esc(url)}" />`,
    notFound ? '' : `  <meta property="og:url" content="${esc(url)}" />`,
    `  <meta property="og:site_name" content="${esc(ogHost)}" />`,
    `  <meta property="og:locale" content="en_US" />`,
    `  <meta property="og:image:width" content="1200" />`,
    `  <meta property="og:image:height" content="630" />`,
    `  <meta property="og:image:type" content="image/png" />`,
    `  <meta property="og:image:alt" content="${esc(ogAlt)}" />`,
    `  <meta name="twitter:image" content="${esc(ogImage)}" />`,
    `  <meta name="twitter:image:alt" content="${esc(ogAlt)}" />`,
    `  <meta name="twitter:title" content="${esc(title)}" />`,
    `  <meta name="twitter:description" content="${esc(desc)}" />`,
    `  <link rel="alternate" type="application/rss+xml" title="${esc(profile.name)} — blog" href="${siteRoot}/feed.xml" />`,
    `  <link rel="alternate" type="application/feed+json" title="${esc(profile.name)} — blog" href="${siteRoot}/feed.json" />`,
    oembedUrl
      ? `  <link rel="alternate" type="application/json+oembed" title="${esc(title)}" href="${esc(oembedUrl)}" />`
      : '',
    `  <link rel="ard" href="${esc(`${siteRoot}/ard.json`)}" />`,
    `  <link rel="ai-catalog" href="${esc(`${siteRoot}/ai-catalog.json`)}" />`,
    `  <meta name="robots" content="${notFound ? 'noindex' : INDEX_ROBOTS}" />`,
    routeRest,
    extraHead,
  ]
    .filter(Boolean)
    .join('\n');
  let html = template
    .replace(/<title>[\s\S]*?<\/title>/, literal(`<title>${esc(title)}</title>`))
    .replace(/(<meta\s+name="description"\s+content=")[^"]*(")/, between(esc(desc)))
    .replace(/(<meta\s+property="og:title"\s+content=")[^"]*(")/, between(esc(title)))
    .replace(/(<meta\s+property="og:description"\s+content=")[^"]*(")/, between(esc(desc)))
    .replace(/(<meta\s+property="og:type"\s+content=")[^"]*(")/, between(type))
    .replace(/(<meta\s+property="og:image"\s+content=")[^"]*(")/, between(esc(ogImage)))
    .replace('</head>', literal(`${head}\n</head>`))
    .replace(
      '<div id="root"></div>',
      literal(
        `<div id="root">${content}</div><script id="portfolio-data" type="application/json">${serialized}</script>`,
      ),
    );
  if (earlyHints.length) {
    html = html.replace(
      /(<meta name="viewport"[^>]*>)/,
      (viewport) => `${viewport}\n    ${earlyHints.join('\n    ')}`,
    );
  }
  // A route's fonts follow the shared scripts' preloads, so the code the page
  // needs to start is requested first.
  if (routeFontPreloads.length) {
    const head = html.slice(0, html.indexOf('</head>'));
    const last = [...head.matchAll(/<link rel="modulepreload"[^>]*>/g)].pop();
    const at = last ? last.index + last[0].length : head.length;
    html = `${html.slice(0, at)}\n    ${routeFontPreloads.join('\n    ')}${html.slice(at)}`;
  }
  // The template's structured data is a placeholder: every page replaces it,
  // and a not-found page, which describes nothing, drops it.
  html = html.replace(
    /<script type="application\/ld\+json">[\s\S]*?<\/script>/,
    literal(jsonLd ? `<script type="application/ld+json">\n${jsonLd}\n</script>` : ''),
  );
  return withCsp(html);
}

// Render every OG PNG first so each `og:image` URL carries a content hash
// (`?v=<8hex>`), automatically busting Telegram/Discord/Slack/X caches on
// deploys whenever the artwork changes.
const allRoutes = [
  ...routes.map((entry) => entry.page),
  ...posts.map((post) => `blog/${post.slug}`),
];
const routeEntries = allRoutes.map((route) => {
  const metadata = routeMetadata(route, profile, posts);
  return { route, metadata, ogRel: ogImagePath(metadata), oembedRel: oembedPath(metadata) };
});

await Promise.all([
  ...routeEntries.map(({ metadata, ogRel }) => renderAndSaveOg(ogRel, ogCardMeta(metadata))),
  ...linkServices
    .filter((service) => !service.redirect)
    .map((service) =>
      renderAndSaveOg(`og/links-${service.slug}.png`, {
        path: `links/${service.slug}`,
        title: `${service.label} — ${service.handle}`,
        description: service.tagline,
        byline: service.handle,
      }),
    ),
]);

for (const { metadata, ogRel, oembedRel } of routeEntries) {
  const ogUrl = ogVersionedUrl.get(ogRel);
  const oembedUrl = `${siteRoot}/${oembedRel}`;
  writeOembed(oembedRel, { title: metadata.title, ogUrl });
  write(
    metadata.path,
    page({
      ...metadata,
      ogImage: ogUrl,
      ogAlt: metadata.title,
      oembedUrl,
      preload: assetLinks(metadata.page),
      extraHead: metadata.post
        ? [
            isoDate(metadata.post.date)
              ? `  <meta property="article:published_time" content="${isoDate(metadata.post.date)}" />`
              : '',
            isoDate(metadata.post.updated)
              ? `  <meta property="article:modified_time" content="${isoDate(metadata.post.updated)}" />`
              : '',
            `  <meta property="article:author" content="${esc(profile.name)}" />`,
            ...metadata.post.tags.map(
              (tag) => `  <meta property="article:tag" content="${esc(tag)}" />`,
            ),
            `  <link rel="alternate" type="text/markdown" href="${esc(postMarkdownUrl(metadata.post))}" />`,
          ]
            .filter(Boolean)
            .join('\n')
        : // No image preload on /links: the Discord avatar's URL depends on
          // whether the Lanyard socket or the API answers first, so a guessed
          // preload often went unused while competing with first paint.
          '',
      jsonLd: JSON.stringify(
        pageGraph(
          metadata,
          personLd,
          siteRoot,
          posts,
          metadata.page === 'projects' ? projectListLd(featured) : undefined,
        ),
      ).replace(/</g, '\\u003c'),
    }),
  );
}

writeLinkPages();

// SPA fallback for unknown deep links — boots the app, kept out of the index.
writeFileSync(
  join(dist, '404.html'),
  page({ ...meta.home, title: notFoundTitle(profile), path: '', notFound: true }),
);

const sitemapUrls = writeFeeds();
writeAgentFiles();
writeHeaders(template);

// The manifest is a build artifact, not site content — drop it once read.
rmSync(join(dist, '.vite'), { recursive: true, force: true });

console.log(
  `[prerender] wrote ${routes.length + posts.length} pages + ${linkServices.length} link embeds + ${ogVersionedUrl.size} og cards + 404 + feeds + sitemap (${sitemapUrls} urls)`,
);
