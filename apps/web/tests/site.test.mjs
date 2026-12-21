import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { parse } from 'parse5';
import { routes } from '../src/routes.js';
import { buildBlogIndex } from '../scripts/blog-index.mjs';
import { buildLinkServices } from '../src/lib/linksDirectory.js';
import { oembedPath, ogImagePath, routeMetadata } from '../src/lib/metadata.js';

const site = (process.env.SITE_URL || 'https://hgh.dev').replace(/\/+$/, '');
const base = (process.env.BASE_PATH || '/').replace(/\/+$/, '');
const root = `${site}${base}`;
const content = new URL('../../../content/', import.meta.url);
const dist = new URL('../dist/', import.meta.url);
const profile = JSON.parse(readFileSync(new URL('home/profile.json', content), 'utf8'));
const posts = JSON.parse(buildBlogIndex(fileURLToPath(new URL('blogs', content))).json);
const read = (file) => readFileSync(new URL(file, dist), 'utf8');
function elements(node) {
  return [node, ...(node.childNodes || []).flatMap(elements)];
}
const attr = (node, name) => node.attrs?.find((item) => item.name === name)?.value;

for (const route of [
  ...routes.map((entry) => entry.page),
  ...posts.map((post) => `blog/${post.slug}`),
]) {
  test(`static metadata and content for ${route}`, () => {
    const metadata = routeMetadata(route, profile, posts);
    const html = read(`${metadata.path ? `${metadata.path}/` : ''}index.html`);
    const nodes = elements(parse(html));
    const canonicals = nodes.filter(
      (node) => node.tagName === 'link' && attr(node, 'rel') === 'canonical',
    );
    const url = `${root}/${metadata.path ? `${metadata.path}/` : ''}`;
    assert.equal(canonicals.length, 1);
    assert.equal(attr(canonicals[0], 'href'), url);
    assert.equal(
      attr(
        nodes.find((node) => attr(node, 'property') === 'og:url'),
        'content',
      ),
      url,
    );
    assert.equal(
      attr(
        nodes.find((node) => attr(node, 'name') === 'description'),
        'content',
      ),
      metadata.desc,
    );
    assert.equal(
      attr(
        nodes.find((node) => attr(node, 'property') === 'og:description'),
        'content',
      ),
      metadata.desc,
    );
    const ogRel = ogImagePath(metadata);
    const ogBase = `${root}/${ogRel}`;
    const ogActual = attr(
      nodes.find((node) => attr(node, 'property') === 'og:image'),
      'content',
    );
    assert.match(
      ogActual || '',
      new RegExp(`^${ogBase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\?v=[0-9a-f]{8}$`),
    );
    for (const [attribute, name, expected] of [
      ['property', 'og:image', ogActual],
      ['property', 'og:image:width', '1200'],
      ['property', 'og:image:height', '630'],
      ['property', 'og:image:type', 'image/png'],
      ['property', 'og:image:alt', metadata.title],
      ['name', 'twitter:card', 'summary_large_image'],
      ['name', 'twitter:image', ogActual],
      ['name', 'twitter:image:alt', metadata.title],
    ]) {
      assert.equal(
        attr(
          nodes.find((node) => attr(node, attribute) === name),
          'content',
        ),
        expected,
      );
    }
    const png = readFileSync(new URL(ogRel, dist));
    assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const oembedRel = oembedPath(metadata);
    const oembedLink = nodes.find(
      (node) => node.tagName === 'link' && attr(node, 'type') === 'application/json+oembed',
    );
    assert.equal(attr(oembedLink, 'href'), `${root}/${oembedRel}`);
    const oembed = JSON.parse(read(oembedRel));
    assert.equal(oembed.version, '1.0');
    assert.equal(oembed.thumbnail_url, ogActual);
    assert.ok(nodes.some((node) => node.tagName === 'main'));
    // One top-level heading per page: a post body repeating its title as `# Title`
    // would otherwise add a second one.
    assert.equal(nodes.filter((node) => node.tagName === 'h1').length, 1);
    assert.ok(nodes.some((node) => node.tagName === 'h1'));
    const script = nodes.find((node) => attr(node, 'type') === 'application/ld+json');
    const graph = JSON.parse(script.childNodes[0].value)['@graph'];
    assert.equal(graph[1].url, url);
    assert.ok(Array.isArray(graph[0].knowsAbout) && graph[0].knowsAbout.length > 0);
    if (metadata.post) {
      assert.equal(graph[1].isAccessibleForFree, true);
      assert.match(graph[1].timeRequired, /^PT\d+M$/);
      assert.equal(
        attr(
          nodes.find((node) => attr(node, 'property') === 'article:author'),
          'content',
        ),
        profile.name,
      );
    }
    assert.equal(
      attr(
        nodes.find((node) => attr(node, 'name') === 'referrer'),
        'content',
      ),
      'strict-origin-when-cross-origin',
    );
    for (const breadcrumb of graph.find((node) => node['@type'] === 'BreadcrumbList')
      ?.itemListElement || []) {
      assert.ok(breadcrumb.item.startsWith(`${root}/`));
    }
    assert.ok(read('sitemap.xml').includes(`<loc>${url}</loc>`));
    assert.ok(!html.includes('name="robots" content="noindex"'));
  });
}

test('feeds and crawler hints respect the deployment base', () => {
  assert.ok(read('robots.txt').includes(`Sitemap: ${root}/sitemap.xml`));
  const feed = read('feed.xml');
  assert.ok(feed.includes(`href="${root}/feed.xml"`));
  assert.match(feed, /<lastBuildDate>[^<]+<\/lastBuildDate>/);
  assert.equal(feed.match(/<content:encoded>/g).length, posts.length);
  const jsonFeed = JSON.parse(read('feed.json'));
  assert.equal(jsonFeed.version, 'https://jsonfeed.org/version/1.1');
  assert.equal(jsonFeed.feed_url, `${root}/feed.json`);
  assert.equal(jsonFeed.items.length, posts.length);
  for (const item of jsonFeed.items) {
    assert.ok(item.url.startsWith(`${root}/blog/`));
    assert.ok(item.image.startsWith(`${root}/og/blog-`));
    assert.ok(item.content_html.length > 0);
    assert.ok(!item.content_html.includes('code-copy'));
    assert.ok(!/(?:href|src)="(?!https?:|mailto:|data:)/.test(item.content_html));
  }
  assert.ok(read('index.html').includes(`type="application/feed+json"`));
  const notFound = read('404.html');
  assert.ok(notFound.includes('name="robots" content="noindex"'));
  const headers = read('_headers');
  assert.ok(headers.includes('X-Frame-Options: DENY'));
  assert.ok(headers.includes("require-trusted-types-for 'script'"));
  assert.ok(headers.includes('Cache-Control: public, max-age=31536000, immutable'));
  assert.ok(headers.includes('! Content-Security-Policy'));
  assert.match(headers, /Link: <[^>]+jetbrains-mono[^>]+>; rel=preload; as=font; crossorigin/);
  const ard = JSON.parse(read('ard.json'));
  assert.ok(Array.isArray(ard.entries) && ard.entries.length >= 3);
  // Agents find the manifest through rel="ard", rel="ai-catalog" (Lighthouse
  // 13.5), and the well-known paths. An `Agentmap:` line in robots.txt is an
  // unknown directive to search engines (Lighthouse's robots-txt audit fails
  // on it), so it must stay out.
  assert.ok(!/^Agentmap:/im.test(read('robots.txt')));
  assert.ok(read('index.html').includes(`rel="ard" href="${root}/ard.json"`));
  assert.ok(read('index.html').includes(`rel="ai-catalog" href="${root}/ai-catalog.json"`));
  // Standard well-known and legacy ai-catalog locations carry the same manifest.
  assert.equal(read('.well-known/ard.json'), read('ard.json'));
  assert.equal(read('ai-catalog.json'), read('ard.json'));
  assert.equal(read('.well-known/ai-catalog.json'), read('ard.json'));
  // A not-found page claims no URL and describes no entity.
  assert.match(notFound, /<title>not found — /);
  assert.ok(!notFound.includes('rel="canonical"'));
  assert.ok(!notFound.includes('property="og:url"'));
  assert.ok(!notFound.includes('application/ld+json'));
  for (const post of posts)
    assert.ok(read('feed.xml').includes(`<link>${root}/blog/${post.slug}/</link>`));
});

test('agents get a plain-text index, the full text and each post as Markdown', () => {
  const robots = read('robots.txt');
  assert.match(robots, /^User-agent: \*\nAllow: \/\n/);
  assert.ok(!/^Disallow:/m.test(robots));
  for (const agent of ['GPTBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended'])
    assert.ok(robots.includes(`User-agent: ${agent}\n`));

  const index = read('llms.txt');
  assert.ok(index.startsWith(`# ${profile.name}\n\n> `));
  for (const route of routes)
    assert.ok(index.includes(`(${root}/${route.path ? `${route.path}/` : ''})`));
  const full = read('llms-full.txt');
  for (const post of posts) {
    const markdown = `${root}/blog/${post.slug}.md`;
    assert.ok(index.includes(`(${markdown})`));
    assert.ok(read(`blog/${post.slug}.md`).startsWith(`# ${post.title}\n`));
    assert.ok(
      read(`blog/${post.slug}/index.html`).includes(`type="text/markdown" href="${markdown}"`),
    );
    assert.ok(full.includes(`# ${post.title}\n`));
  }
});

test('posts are rendered at build, on their page and as one file each', () => {
  for (const post of posts) {
    const { html } = JSON.parse(read(`contents/blogs/posts/${post.slug}.json`));
    assert.ok(html.length > 0);
    // Highlighting and the code-block chrome are in the HTML, not added later.
    if (/^```(?!mermaid)/m.test(post.body)) {
      assert.match(html, /<div class="code-block"><pre><code class="[^"]*\bhljs\b/);
      assert.ok(html.includes('<button class="code-copy" type="button">copy</button>'));
    }
    const page = elements(parse(read(`blog/${post.slug}/index.html`)));
    const data = page.find((node) => attr(node, 'id') === 'portfolio-data');
    assert.equal(JSON.parse(data.childNodes[0].value).postHtml[post.slug], html);
  }
});

test("pages carry the blog index without the posts' Markdown", () => {
  const index = JSON.parse(read('contents/blogs/blog-data.json'));
  const search = JSON.parse(read('contents/blogs/search.json'));
  assert.deepEqual(
    index.map((post) => post.slug),
    posts.map((post) => post.slug),
  );
  for (const post of index) {
    assert.ok(!('body' in post));
    assert.ok(post.minutes >= 1);
    // The text the list no longer carries is what the search file holds.
    assert.equal(typeof search[post.slug], 'string');
  }
  for (const path of ['blog', ...posts.map((post) => `blog/${post.slug}`)]) {
    const page = elements(parse(read(`${path}/index.html`)));
    const data = page.find((node) => attr(node, 'id') === 'portfolio-data');
    for (const post of JSON.parse(data.childNodes[0].value).blogIndex)
      assert.ok(!('body' in post), path);
  }
});

test('the projects page is complete without a request', () => {
  const projects = JSON.parse(readFileSync(new URL('projects/projects.json', content), 'utf8'));
  const html = read('projects/index.html');
  const nodes = elements(parse(html));
  const graph = JSON.parse(
    nodes.find((node) => attr(node, 'type') === 'application/ld+json').childNodes[0].value,
  )['@graph'];
  const listed = graph[1].mainEntity.itemListElement.map((entry) => entry.item);
  const repos = projects.featured.map((entry) => entry.repo).filter(Boolean);
  assert.deepEqual(listed.map((item) => item.codeRepository).filter(Boolean), repos);
  // The cards are in the markup, linking to the repositories content names.
  const hrefs = nodes.filter((node) => node.tagName === 'a').map((node) => attr(node, 'href'));
  for (const repo of repos) assert.ok(hrefs.includes(repo));
  // And the content is inlined, so hydration needs no content request either.
  const data = JSON.parse(
    nodes.find((node) => attr(node, 'id') === 'portfolio-data').childNodes[0].value,
  );
  assert.ok(data.projects.featured.length === projects.featured.length);
  assert.ok(!('_comment' in data.projects));
});

test('shareable /links/<service>/ routes issue HTTP 302 redirects for native embeds', () => {
  const links = JSON.parse(readFileSync(new URL('links/links.json', content), 'utf8'));
  const services = buildLinkServices(links, profile);
  assert.ok(services.length > 0);
  const redirects = read('_redirects');
  for (const service of services) {
    const html = read(`links/${service.slug}/index.html`);
    assert.ok(html.includes(service.url));
    if (service.redirect) {
      assert.ok(
        redirects.includes(`${base}/links/${service.slug} ${service.url} 302`),
        `missing redirect rule for ${service.slug}`,
      );
      assert.ok(
        redirects.includes(`${base}/links/${service.slug}/ ${service.url} 302`),
        `missing trailing-slash redirect rule for ${service.slug}`,
      );
    } else {
      const nodes = elements(parse(html));
      const ogBase = `${root}/og/links-${service.slug}.png`;
      assert.match(
        attr(
          nodes.find((node) => attr(node, 'property') === 'og:image'),
          'content',
        ) || '',
        new RegExp(`^${ogBase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\?v=[0-9a-f]{8}$`),
      );
      assert.equal(nodes.filter((node) => node.tagName === 'h1').length, 1);
      const png = readFileSync(new URL(`og/links-${service.slug}.png`, dist));
      assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    }
  }
});

test('blog discovery omits drafts and rejects duplicate route slugs', () => {
  const directory = mkdtempSync(join(tmpdir(), 'portfolio-blog-'));
  try {
    mkdirSync(join(directory, 'nested'));
    writeFileSync(join(directory, 'draft.md'), '# Draft');
    writeFileSync(join(directory, 'post.md'), '---\ntitle: Published\n---\nBody');
    assert.equal(buildBlogIndex(directory).count, 1);
    writeFileSync(join(directory, 'nested/post.md'), '---\ntitle: Duplicate\n---\nBody');
    assert.throws(() => buildBlogIndex(directory), /Duplicate blog slug: post/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('frontmatter is read faithfully or refused', () => {
  const directory = mkdtempSync(join(tmpdir(), 'portfolio-frontmatter-'));
  const index = (name, frontmatter) => {
    rmSync(directory, { recursive: true, force: true });
    mkdirSync(directory);
    writeFileSync(join(directory, name), `---\n${frontmatter}\n---\nBody text.`);
    return JSON.parse(buildBlogIndex(directory).json);
  };
  try {
    const [quoted] = index(
      'quoted.md',
      'title: "Say \\"hard\\" things: twice"\ndescription: \'It\'\'s fine\'\ntags: ["a", \'b\']\ndate: 2026-02-28',
    );
    assert.equal(quoted.title, 'Say "hard" things: twice');
    assert.equal(quoted.description, "It's fine");
    assert.deepEqual(quoted.tags, ['a', 'b']);
    assert.equal(quoted.date, '2026-02-28');

    assert.ok(!('updated' in quoted));
    const [revised] = index('revised.md', 'title: T\ndate: 2026-02-28\nupdated: 2026-03-04');
    assert.equal(revised.updated, '2026-03-04');

    assert.deepEqual(index('draft.md', 'title: Not yet\ndraft: true'), []);

    for (const [name, frontmatter, error] of [
      ['bad-date.md', 'title: T\ndate: June 1, 2026', /not a real YYYY-MM-DD date/],
      ['bad-date.md', 'title: T\ndate: 2026-13-45', /not a real YYYY-MM-DD date/],
      ['bad-update.md', 'title: T\nupdated: 2026-02-30', /not a real YYYY-MM-DD date/],
      ['Spaced Name.md', 'title: T', /lowercase letters, digits and hyphens/],
      ['block-tags.md', 'title: T\ntags:\n  - k8s', /unsupported frontmatter line/],
      ['folded.md', 'title: T\ndescription: >\n  text', /unsupported frontmatter line/],
    ])
      assert.throws(() => index(name, frontmatter), error, name);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
