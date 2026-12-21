// The blog's feeds (RSS and JSON) and the sitemap.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { routes } from '../../src/routes.js';
import { isoDate, modifiedDate } from '../../src/lib/metadata.js';
import { feedHtml } from '../render-post.mjs';
import { ogVersionedUrl } from './embeds.mjs';
import { abs, dist, esc, meta, posts, profile, renderedPosts, rfc822, siteRoot } from './site.mjs';

// feed.xml — RSS 2.0 so readers and aggregators can follow the blog.
function writeRss() {
  const lastBuildDate = rfc822(posts[0]?.date);
  const feed = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>${esc(meta.blog.title)}</title>
    <link>${abs('blog')}</link>
    <description>${esc(meta.blog.desc)}</description>
    <language>en</language>
${lastBuildDate ? `    <lastBuildDate>${lastBuildDate}</lastBuildDate>\n` : ''}    <atom:link href="${siteRoot}/feed.xml" rel="self" type="application/rss+xml" />
${posts
  .map((p) => {
    const url = abs(`blog/${p.slug}`);
    return [
      '    <item>',
      `      <title>${esc(p.title)}</title>`,
      `      <link>${url}</link>`,
      `      <guid isPermaLink="true">${url}</guid>`,
      rfc822(p.date) ? `      <pubDate>${rfc822(p.date)}</pubDate>` : '',
      p.description ? `      <description>${esc(p.description)}</description>` : '',
      `      <content:encoded>${esc(feedHtml(renderedPosts.get(p.slug), url))}</content:encoded>`,
      ...(p.tags || []).map((t) => `      <category>${esc(t)}</category>`),
      '    </item>',
    ]
      .filter(Boolean)
      .join('\n');
  })
  .join('\n')}
  </channel>
</rss>
`;
  writeFileSync(join(dist, 'feed.xml'), feed);
}

// feed.json — JSON Feed 1.1 for modern feed readers and tools.
function writeJsonFeed() {
  const jsonFeed = {
    version: 'https://jsonfeed.org/version/1.1',
    title: meta.blog.title,
    home_page_url: abs('blog'),
    feed_url: `${siteRoot}/feed.json`,
    description: meta.blog.desc,
    language: 'en',
    icon: profile.avatar,
    authors: [{ name: profile.name, url: abs(), avatar: profile.avatar }],
    items: posts.map((p) => {
      const url = abs(`blog/${p.slug}`);
      const published = isoDate(p.date);
      return {
        id: url,
        url,
        title: p.title,
        ...(p.description ? { summary: p.description } : {}),
        content_html: feedHtml(renderedPosts.get(p.slug), url),
        image: ogVersionedUrl.get(`og/blog-${p.slug}.png`) || `${siteRoot}/og/blog-${p.slug}.png`,
        ...(published ? { date_published: `${published}T00:00:00Z` } : {}),
        ...(isoDate(p.updated) ? { date_modified: `${isoDate(p.updated)}T00:00:00Z` } : {}),
        ...(p.tags?.length ? { tags: p.tags } : {}),
      };
    }),
  };
  writeFileSync(join(dist, 'feed.json'), `${JSON.stringify(jsonFeed, null, 2)}\n`);
}

// sitemap.xml — every indexable URL, matching the trailing-slash form served.
// lastmod is only emitted where there's a real content date (posts + blog index).
function writeSitemap() {
  const newest = posts.map(modifiedDate).sort().at(-1) || '';
  const entries = routes
    .map((r) => ({
      loc: r.path ? `${r.path}/` : '',
      lastmod: r.page === 'blog' ? newest : '',
    }))
    .concat(posts.map((p) => ({ loc: `blog/${p.slug}/`, lastmod: modifiedDate(p) })));
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries
    .map(
      ({ loc, lastmod }) =>
        `  <url><loc>${esc(`${siteRoot}/${loc}`)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`,
    )
    .join('\n')}\n</urlset>\n`;
  writeFileSync(join(dist, 'sitemap.xml'), sitemap);
  return entries.length;
}

/** Write all three; returns how many URLs the sitemap lists. */
export function writeFeeds() {
  writeRss();
  writeJsonFeed();
  return writeSitemap();
}
