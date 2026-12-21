// The site as plain text for agents and LLMs, and the robots.txt that says they
// are welcome.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { routes } from '../../src/routes.js';
import { isoDate } from '../../src/lib/metadata.js';
import { featured } from './app.mjs';
import {
  abs,
  dist,
  meta,
  ogHost,
  postMarkdownUrl,
  posts,
  profile,
  resume,
  sameAs,
  siteRoot,
} from './site.mjs';

/* ── plain-text copies for agents ──
 * llms.txt is the index an LLM or agent reads first (llmstxt.org): what the
 * site is and where each thing lives. llms-full.txt is the whole site as one
 * Markdown document, and each post is published as its own .md file. All of it
 * comes from content/, like the pages. */
const postMarkdown = (post) =>
  [
    `# ${post.title}`,
    '',
    [isoDate(post.date), (post.tags || []).join(', ')].filter(Boolean).join(' · '),
    post.description ? `\n> ${post.description}\n` : '',
    post.body.trim(),
    '',
  ].join('\n');

const oneLine = (value) =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
const bullet = (label, url, note) =>
  `- [${oneLine(label)}](${url})${note ? `: ${oneLine(note)}` : ''}`;

function writeLlms() {
  for (const post of posts)
    writeFileSync(join(dist, 'blog', `${post.slug}.md`), postMarkdown(post));
  const projectLines = featured.map((project) =>
    bullet(project.name, project.repo || project.homepage || abs('projects'), project.description),
  );
  const llms = [
    `# ${profile.name}`,
    '',
    `> ${oneLine(profile.bio)}`,
    '',
    oneLine(
      `Personal site of ${profile.name}${profile.handle ? ` (${profile.handle})` : ''}${profile.title ? `, ${profile.title}` : ''}. Everything here may be read, quoted and linked.`,
    ),
    '',
    '## Pages',
    '',
    ...routes.map((route) =>
      bullet(meta[route.page].title, abs(route.path), meta[route.page].desc),
    ),
    ...(posts.length
      ? [
          '',
          '## Blog posts',
          '',
          ...posts.map((post) => bullet(post.title, postMarkdownUrl(post), post.description)),
        ]
      : []),
    ...(projectLines.length ? ['', '## Projects', '', ...projectLines] : []),
    ...(sameAs.length
      ? ['', '## Elsewhere', '', ...sameAs.map((url) => bullet(new URL(url).hostname, url))]
      : []),
    '',
    '## Optional',
    '',
    bullet('Full text', `${siteRoot}/llms-full.txt`, 'this index plus the resume and every post'),
    bullet('RSS feed', `${siteRoot}/feed.xml`),
    bullet('JSON feed', `${siteRoot}/feed.json`),
    bullet('Sitemap', `${siteRoot}/sitemap.xml`),
    '',
  ].join('\n');
  writeFileSync(join(dist, 'llms.txt'), llms);

  const resumeLines = (resume.items || []).flatMap((item) => [
    `### ${oneLine([item.role || item.degree || item.title, item.company || item.school].filter(Boolean).join(', '))}`,
    '',
    oneLine(
      [[item.start, item.end].filter(Boolean).join(' – '), item.employment, item.location]
        .filter(Boolean)
        .join(' · '),
    ),
    '',
    ...(Array.isArray(item.description) ? item.description : [item.description])
      .filter(Boolean)
      .map((line) => `- ${oneLine(line)}`),
    '',
  ]);
  writeFileSync(
    join(dist, 'llms-full.txt'),
    [
      llms,
      ...(resumeLines.length ? ['## Resume', '', ...resumeLines] : []),
      ...(resume.skills?.length ? [`Skills: ${resume.skills.join(', ')}`, ''] : []),
      ...posts.flatMap((post) => [
        '---',
        '',
        postMarkdown(post),
        `Source: ${abs(`blog/${post.slug}`)}`,
        '',
      ]),
    ].join('\n'),
  );
}

// Agentic Resource Discovery (ARD) manifest — lets AI agents and registries
// discover and validate this domain's machine-readable content resources.
function writeArd() {
  const ardUpdatedAt = new Date().toISOString();
  const ardManifest = {
    specVersion: '1.0',
    host: {
      displayName: profile.name,
      identifier: ogHost,
    },
    entries: [
      {
        identifier: `urn:air:${ogHost}:content:llms-index`,
        displayName: `${profile.name} — Site Index (llms.txt)`,
        type: 'text/markdown; profile="urn:air:agent-skills"',
        url: `${siteRoot}/llms.txt`,
        description: `Concise Markdown index of ${profile.name}'s portfolio, featured projects, blog posts, and verified social profiles.`,
        representativeQueries: [
          `Who is ${profile.name} and what do they work on?`,
          `List ${profile.name}'s DevOps projects and technical blog posts`,
          `Find ${profile.name}'s GitHub, LinkedIn, Telegram, and contact links`,
        ],
        tags: ['portfolio', 'devops', 'index', 'llms'],
        updatedAt: ardUpdatedAt,
      },
      {
        identifier: `urn:air:${ogHost}:content:llms-full`,
        displayName: `${profile.name} — Complete Site & Articles (llms-full.txt)`,
        type: 'text/markdown; profile="urn:air:agent-skills"',
        url: `${siteRoot}/llms-full.txt`,
        description: `Full plain-text compilation of ${profile.name}'s resume, work experience, skills, and complete technical blog articles in Markdown.`,
        representativeQueries: [
          `Read ${profile.name}'s full resume and work history`,
          `Read ${profile.name}'s technical articles on Kubernetes, NixOS, Argo CD, and Docker`,
          `Summarize ${profile.name}'s DevOps skills and experience`,
        ],
        tags: ['resume', 'articles', 'markdown', 'devops'],
        updatedAt: ardUpdatedAt,
      },
      {
        identifier: `urn:air:${ogHost}:feed:blog-json`,
        displayName: `${profile.name} — Blog JSON Feed`,
        type: 'application/feed+json',
        url: `${siteRoot}/feed.json`,
        description: `Structured JSON Feed 1.1 containing all published blog posts with dates, tags, summaries, and full HTML content.`,
        representativeQueries: [
          `Get the latest blog posts published on ${ogHost}`,
          `Fetch structured feed items from ${profile.name}'s blog`,
          `Check recent DevOps tutorials written by ${profile.name}`,
        ],
        tags: ['blog', 'feed', 'json-feed'],
        updatedAt: ardUpdatedAt,
      },
    ],
  };
  // Served at /ard.json and /ai-catalog.json (advertised with <link rel="ard">
  // and <link rel="ai-catalog"> for Lighthouse 13.6+ and 13.5 compatibility) as
  // well as /.well-known/ard.json and /.well-known/ai-catalog.json. Wrangler
  // uploads .well-known/; the deploy workflow's artifact upload must keep hidden
  // files (include-hidden-files) or those copies are silently dropped.
  const ardJson = `${JSON.stringify(ardManifest, null, 2)}\n`;
  writeFileSync(join(dist, 'ard.json'), ardJson);
  writeFileSync(join(dist, 'ai-catalog.json'), ardJson);
  mkdirSync(join(dist, '.well-known'), { recursive: true });
  writeFileSync(join(dist, '.well-known', 'ard.json'), ardJson);
  writeFileSync(join(dist, '.well-known', 'ai-catalog.json'), ardJson);
}

// robots.txt — everything is open to every crawler. The AI crawlers and
// assistants are named as well: several of them only treat a site as opted in
// when their own token appears, and it documents the intent for the rest.
// The Sitemap line stays on the same origin as everything else. No
// `Agentmap:` line: crawlers reject unknown directives, and agents already find
// the ARD manifest through rel="ard" and /.well-known/ard.json.
const AI_AGENTS = [
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-User',
  'Claude-SearchBot',
  'PerplexityBot',
  'Perplexity-User',
  'Google-Extended',
  'Applebot-Extended',
  'meta-externalagent',
  'Amazonbot',
  'DuckAssistBot',
  'MistralAI-User',
  'CCBot',
];
function writeRobots() {
  writeFileSync(
    join(dist, 'robots.txt'),
    [
      'User-agent: *',
      'Allow: /',
      '',
      '# AI crawlers and assistants are welcome. A plain-text index of the site',
      `# for them is at ${siteRoot}/llms.txt`,
      ...AI_AGENTS.map((agent) => `User-agent: ${agent}`),
      'Allow: /',
      '',
      `Sitemap: ${siteRoot}/sitemap.xml`,
      '',
    ].join('\n'),
  );
}

export function writeAgentFiles() {
  writeLlms();
  writeArd();
  writeRobots();
}
