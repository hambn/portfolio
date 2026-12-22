// What every prerender step shares: where the site lives, its content, and the
// small helpers that put text into HTML and XML.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { buildBlogIndex } from '../blog-index.mjs';
import { renderPost } from '../render-post.mjs';
import '../build-info.mjs';
import { routes } from '../../src/routes.js';
import { buildLinkServices } from '../../src/lib/linksDirectory.js';
import { skillList } from '../../src/lib/skills.js';

export const root = fileURLToPath(new URL('../..', import.meta.url));
export const dist = join(root, 'dist');
const contents = fileURLToPath(new URL('../../../../content', import.meta.url));
// Match `vite build`: same-origin `/api` served by the unified Cloudflare Worker / nginx.
process.env.VITE_API_BASE_URL ||= '/api';
// SITE = canonical origin (sitemap/OG/canonical). BASE = route prefix, '' at root.
// Both env-overridable; keep in sync with vite's base (BASE_PATH).
export const SITE = (process.env.SITE_URL || 'https://hgh.dev').replace(/\/+$/, '');
// A path here would be doubled by BASE (…/portfolio/portfolio/) in every
// canonical, sitemap and feed URL; it belongs in BASE_PATH.
if (new URL(SITE).pathname !== '/')
  throw new Error(`SITE_URL must be an origin, e.g. https://hambn.github.io; got ${SITE}`);
export const BASE = (process.env.BASE_PATH || '/').replace(/\/+$/, '');

// `_`-prefixed keys document the schema for whoever edits content/ by hand.
// They're notes to a human, so they're dropped before the payload is inlined
// into every prerendered page.
const readJSON = (p) =>
  JSON.parse(readFileSync(join(contents, p), 'utf8'), (key, value) =>
    key.startsWith('_') ? undefined : value,
  );
export const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
// A replacement given as a string is scanned for `$&`, `$1` and the like, so
// text from content/ ("costs $& more") would be rewritten on its way into the
// page. A function's return value is inserted exactly as it is.
export const literal = (text) => () => text;
// Fills the attribute a pattern captures the two sides of: (open)…(close).
export const between = (value) => (_, open, close) => `${open}${value}${close}`;
const dateParts = (d) => /^(\d{4})-(\d{2})-(\d{2})/.exec(d || '');
export const rfc822 = (d) => {
  const m = dateParts(d);
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toUTCString() : '';
};

export const profile = readJSON('home/profile.json');
export const resume = readJSON('home/resume.json');
export const links = readJSON('links/links.json');
export const projects = readJSON('projects/projects.json');
const blog = buildBlogIndex(join(contents, 'blogs'));
export const posts = JSON.parse(blog.json);
// What a page carries and the browser fetches: the posts without their
// Markdown, which only the build reads.
export const postIndex = JSON.parse(blog.index);
export const renderedPosts = new Map(posts.map((post) => [post.slug, renderPost(post.body)]));
export const blogTags = [...new Set(posts.flatMap((post) => post.tags || []))];

// Identity meta that's the same on every page (author, avatar, social handles,
// JSON-LD) lives in the static index.html and would otherwise stay hardcoded.
// Rewrite it once from content/ so the JSON files stay the single source.
export const sameAs = [
  links.github && (links.github.url || `https://github.com/${links.github.username}`),
  links.gitlab && (links.gitlab.url || `https://gitlab.com/${links.gitlab.username}`),
  links.x && (links.x.url || `https://x.com/${links.x.handle}`),
  links.telegram && (links.telegram.url || `https://t.me/${links.telegram.handle}`),
  links.linkedin && (links.linkedin.url || `https://linkedin.com/in/${links.linkedin.handle}`),
].filter(Boolean);

/* ── structured data ── */

export const siteRoot = `${SITE}${BASE}`;
export const abs = (path = '') => `${siteRoot}/${path ? `${path}/` : ''}`;

// Employer / schools come straight from the resume so the Person entity search
// engines see matches the timeline the page renders.
const orgLd = (name) => (name ? { '@type': 'Organization', name } : undefined);
export const firstItem = (type) => (resume.items || []).find((i) => i.type === type);

export const personLd = {
  '@type': 'Person',
  '@id': `${siteRoot}/#person`,
  name: profile.name,
  alternateName: profile.handle,
  jobTitle: profile.title || undefined,
  description: profile.bio || undefined,
  url: abs(),
  image: profile.avatar,
  worksFor: orgLd(firstItem('work')?.company),
  alumniOf: orgLd(firstItem('education')?.school),
  knowsAbout: skillList(resume.skills).length ? skillList(resume.skills) : undefined,
  sameAs,
};

export const ogHost = new URL(SITE).host;
export const linkServices = buildLinkServices(links, profile);

// Every post is also published as the Markdown it was written in, for readers
// that want the text without the page around it (agents, LLMs, feed tools).
export const postMarkdownUrl = (post) => `${siteRoot}/blog/${post.slug}.md`;

// Titles/descriptions come from the shared route registry (src/routes.js) so
// the prerendered <head> and the SPA never drift apart.
const ctx = { profile, links, resume };
export const meta = Object.fromEntries(
  routes.map((r) => [r.page, { title: r.title(ctx), desc: r.description(ctx) }]),
);

export function write(path, html) {
  const dir = path ? join(dist, path) : dist;
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), html);
}
