// Route registry — path + <head> metadata for every top-level page.
//
// Plain JS (no JSX, no browser APIs) so scripts/prerender.mjs can import it in
// Node and use the same titles/descriptions the SPA renders. `ctx` is the
// content layer: { profile, links, resume } — read from contents/*.json.

export const routes = [
  {
    page: 'home',
    path: '',
    title: ({ profile }) => [profile.name, profile.title].filter(Boolean).join(' — '),
    description: (ctx) => ctx.profile.bio,
  },
  {
    page: 'projects',
    path: 'projects',
    title: (ctx) => `projects — ${ctx.profile.name}`,
    description: (ctx) =>
      `featured projects and every public repository by ${ctx.profile.name} on github, codeberg and gitlab.`,
  },
  {
    page: 'blog',
    path: 'blog',
    title: (ctx) => `blog — ${ctx.profile.name}`,
    description: ({ profile }) =>
      `Notes by ${profile.name} on DevOps, self-hosting, infrastructure and the tools behind them.`,
  },
  {
    page: 'links',
    path: 'links',
    title: (ctx) => `links — ${ctx.profile.name}`,
    description: () => 'find me around the web — github, gitlab, linkedin, and more.',
  },
  {
    page: 'resume',
    path: 'resume',
    title: (ctx) => `resume — ${ctx.profile.name}`,
    description: (ctx) =>
      `${ctx.profile.name} — ${ctx.profile.title || ''}. experience, education and skills.`,
  },
];
