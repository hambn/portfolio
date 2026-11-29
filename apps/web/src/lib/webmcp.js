// WebMCP (Web Model Context Protocol) tool registration for AI browser agents.
// Exposes structured, read-only navigation and lookup tools when the browser
// supports navigator.modelContext or document.modelContext.
import { PortfolioData } from './data.js';
import { buildLinkServices } from './linksDirectory.js';
import { navigate } from './router.js';

const PAGES = ['home', 'projects', 'blog', 'links', 'resume'];

const textResult = (payload) => ({
  content: [
    {
      type: 'text',
      text: typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2),
    },
  ],
});

let registered = false;

export function registerWebMcpTools() {
  if (registered || typeof window === 'undefined') return;
  const ctx = navigator.modelContext || document.modelContext;
  if (!ctx || typeof ctx.registerTool !== 'function') return;
  registered = true;

  const tools = [
    {
      name: 'navigate_page',
      description:
        'Navigate to a section of Hamed Ghasempour’s portfolio (home, projects, blog, links, or resume).',
      inputSchema: {
        type: 'object',
        properties: {
          page: {
            type: 'string',
            enum: PAGES,
            description: 'Target portfolio page to open.',
          },
          slug: {
            type: 'string',
            description: 'Optional blog post slug when page is "blog".',
          },
        },
        required: ['page'],
        additionalProperties: false,
      },
      execute: async ({ page, slug } = {}) => {
        const target = page === 'home' ? '' : slug && page === 'blog' ? `blog/${slug}` : page;
        navigate(target);
        return textResult({ navigatedTo: `/${target ? `${target}/` : ''}` });
      },
    },
    {
      name: 'search_blog_posts',
      description: 'Search Hamed Ghasempour’s technical blog posts by keyword or tag.',
      inputSchema: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Optional keyword to match against post title, description, or tags.',
          },
          tag: {
            type: 'string',
            description: 'Optional exact tag name to filter posts by.',
          },
        },
        additionalProperties: false,
      },
      execute: async ({ query = '', tag = '' } = {}) => {
        const posts = await PortfolioData.getBlogIndex();
        const q = String(query).trim().toLowerCase();
        const t = String(tag).trim().toLowerCase();
        const matches = posts.filter((post) => {
          if (t && !(post.tags || []).some((x) => x.toLowerCase() === t)) return false;
          if (!q) return true;
          return `${post.title} ${post.description || ''} ${(post.tags || []).join(' ')}`
            .toLowerCase()
            .includes(q);
        });
        return textResult(
          matches.map((p) => ({
            title: p.title,
            slug: p.slug,
            date: p.date,
            minutes: p.minutes,
            tags: p.tags,
            description: p.description,
            url: `${window.location.origin}/blog/${p.slug}/`,
          })),
        );
      },
    },
    {
      name: 'list_projects',
      description: 'List featured projects from Hamed Ghasempour’s portfolio.',
      inputSchema: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Optional keyword to filter projects by name, description, or topic.',
          },
        },
        additionalProperties: false,
      },
      execute: async ({ query = '' } = {}) => {
        const data = await PortfolioData.getProjects();
        const q = String(query).trim().toLowerCase();
        const list = (data?.featured || []).filter((p) => {
          if (!q) return true;
          return `${p.name || ''} ${p.description || ''} ${(p.topics || []).join(' ')}`
            .toLowerCase()
            .includes(q);
        });
        return textResult(list);
      },
    },
    {
      name: 'get_profile_links',
      description:
        'Get Hamed Ghasempour’s verified social profiles, developer accounts, and contact links.',
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
      execute: async () => {
        const [links, profile] = await Promise.all([
          PortfolioData.getLinks(),
          PortfolioData.getProfile(),
        ]);
        const services = buildLinkServices(links, profile);
        return textResult(
          services.map((s) => ({
            service: s.label,
            slug: s.slug,
            handle: s.handle,
            url: s.url,
          })),
        );
      },
    },
  ];

  for (const tool of tools) {
    try {
      ctx.registerTool(tool);
    } catch {
      // Ignore if the browser rejects or already registered the tool.
    }
  }
}
