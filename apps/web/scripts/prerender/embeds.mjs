// What a link to this site unfurls into: the 1200×630 card and the oEmbed file.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderOgImage } from '../og-image.mjs';
import { isoDate } from '../../src/lib/metadata.js';
import { featured } from './app.mjs';
import { abs, dist, firstItem, linkServices, ogHost, posts, profile, siteRoot } from './site.mjs';

mkdirSync(join(dist, 'og'), { recursive: true });
mkdirSync(join(dist, 'oembed'), { recursive: true });

/** Rendered cards by path, as URLs that carry a content hash. */
export const ogVersionedUrl = new Map();
export const renderAndSaveOg = async (relPath, opts) => {
  const png = await renderOgImage({
    ...opts,
    host: ogHost,
    handle: profile.handle,
    author: profile.name,
  });
  writeFileSync(join(dist, relPath), png);
  const hash = createHash('sha256').update(png).digest('hex').slice(0, 8);
  const url = `${siteRoot}/${relPath}?v=${hash}`;
  ogVersionedUrl.set(relPath, url);
  return url;
};

export function writeOembed(relPath, { title, ogUrl, provider = ogHost }) {
  const payload = {
    version: '1.0',
    type: 'link',
    author_name: profile.name,
    author_url: abs(),
    provider_name: provider,
    provider_url: abs(),
    title,
    thumbnail_url: ogUrl,
    thumbnail_width: 1200,
    thumbnail_height: 630,
  };
  writeFileSync(join(dist, relPath), `${JSON.stringify(payload, null, 2)}\n`);
}

export function ogCardMeta(metadata) {
  if (metadata.post) {
    return {
      path: 'blog',
      title: metadata.post.title,
      description: metadata.post.description,
      kicker: isoDate(metadata.post.date),
      byline: metadata.post.minutes ? `${metadata.post.minutes} min read` : '',
    };
  }
  switch (metadata.page) {
    case 'home':
      return {
        path: '',
        title: profile.name,
        description: profile.bio,
        byline: profile.title || 'devops engineer',
      };
    case 'projects':
      return {
        path: 'projects',
        title: 'Projects',
        description: metadata.desc,
        byline: `${featured.length} featured`,
      };
    case 'blog':
      return {
        path: 'blog',
        title: 'Blog',
        description: metadata.desc,
        byline: `${posts.length} posts`,
      };
    case 'links':
      return {
        path: 'links',
        title: 'Links & Contact',
        description: metadata.desc,
        byline: `${linkServices.length} profiles`,
      };
    case 'resume':
      return {
        path: 'resume',
        title: 'Resume',
        description: metadata.desc,
        byline: firstItem('work')?.role || profile.title || '',
      };
    default:
      return { path: metadata.path, title: metadata.title, description: metadata.desc };
  }
}
