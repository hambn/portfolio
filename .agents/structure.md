# Repo structure

Static React portfolio, built with Vite, deployed together with its TypeScript
API on a single Cloudflare Worker (Workers Static Assets) at `https://hgh.dev`
(base `/`; env-overridable for subpath hosting). An npm-workspaces monorepo
(Node 24, see `.nvmrc`): one lockfile and one hoisted `node_modules/` at the root.

```
.
├─ package.json            workspaces (apps/*, packages/*), engines, root-only dev
│                          tooling (eslint, prettier, typescript), and the
│                          orchestration scripts: dev / build / preview /
│                          test:* / api:* delegate with `-w @portfolio/<app>`;
│                          lint / format / check run from the root
├─ package-lock.json       the only lockfile
├─ .nvmrc                  Node major (CI and deploy read it)
├─ eslint.config.js        one flat config for every workspace (`eslint .`)
├─ .prettierrc.json        + .prettierignore (`prettier .`; content/, *.md,
│                          *.html, *.yml and generated files are excluded)
├─ .dockerignore           kept at root — the root is every image's build context
├─ .editorconfig           utf-8, 2-space indent, LF, final newline
│
├─ apps/
│  ├─ web/                 @portfolio/web — the site
│  │  ├─ index.html        Vite entry (meta/OG fallback + pre-paint theme script
│  │  │                    + chunk-reload recovery script)
│  │  ├─ vite.config.js    base path, classic-JSX, content plugin,
│  │  │                    build manifest + preact vendor chunk
│  │  ├─ src/              browser app code (bundled by Vite) — tree below
│  │  ├─ public/           served as-is: CNAME (custom domain), assets/
│  │  ├─ scripts/          Node build tooling (NOT bundled)
│  │  │  ├─ preact-alias.mjs   react/react-dom → Preact, for Vite and prerender
│  │  │  ├─ blog-index.mjs     scans content/blogs/**.md → blog index
│  │  │  ├─ render-post.mjs    post Markdown → finished HTML (marked +
│  │  │  │                     highlight.js + code/heading/table chrome)
│  │  │  ├─ og-image.mjs       share-card images (satori)
│  │  │  ├─ build-fonts.py     cuts src/assets/fonts from the JetBrains release
│  │  │  ├─ post-markdown.mjs  a post as the .md file agents read, for the build
│  │  │  │                     and the dev server alike
│  │  │  ├─ prerender.mjs      post-build entry: one HTML file per page, then
│  │  │  │                     the files below
│  │  │  └─ prerender/         site (origin, content, helpers), app (SSR load),
│  │  │                        shell (template, asset links, font preload),
│  │  │                        headers (CSP, _headers), embeds (OG, oEmbed),
│  │  │                        link-pages, feeds (RSS, JSON, sitemap),
│  │  │                        agent-files (llms.txt, ARD, robots.txt)
│  │  ├─ tests/
│  │  │  ├─ site.test.mjs          SEO/prerender assertions on dist/ (test:site)
│  │  │  ├─ spotify-clock.test.mjs Spotify playback clock (test:unit)
│  │  │  ├─ lib.test.mjs           small helpers: nearest, skills, vCard, card
│  │  │  │                         summaries, post search text (test:unit)
│  │  │  ├─ api-urls.test.mjs      src/lib/api.js URL building (test:unit)
│  │  │  └─ browser/               Playwright specs (hydration, metadata, providers)
│  │  ├─ playwright.config.js
│  │  ├─ Dockerfile        site build → nginx (build context: repo root)
│  │  └─ nginx.conf        static files + /api/ HTTP/WebSocket forwarding
│  │
│  └─ api/                 @portfolio/api — portable backend; guide: .agents/api.md
│     ├─ src/              app, routes, identities, links (batch), providers,
│     │                    mail (contact form), media, lib, adapters, entrypoints
│     ├─ tests/            *.test.ts (tsx), worker.test.mjs (miniflare),
│     │                    container.mjs (docker, test:container only), fixtures/
│     ├─ scripts/build.mjs esbuild bundle of the Node entrypoint → dist/server.mjs
│     ├─ tools/spotify-auth.html   one-off PKCE helper
│     ├─ tsconfig*.json    separate Node and Worker type checking
│     ├─ worker-configuration.d.ts   generated Cloudflare bindings/runtime types
│     ├─ wrangler.jsonc    deployment template (hourly Telegram/X/LinkedIn cron); api:config
│     │                    writes the gitignored wrangler.gen.jsonc
│     └─ Dockerfile        Node 24 → dist/server.mjs (build context: repo root)
│
├─ packages/
│  └─ shared/              @portfolio/shared — used by both apps, via its exports
│                          map: `@portfolio/shared/{linkedin,telegram,x}` (username
│                          parsing), `@portfolio/shared/github` (profile shaping the
│                          API and the direct-to-GitHub card share),
                          `@portfolio/shared/gitlab` (GitLab paths and the
                          activity calendar), `@portfolio/shared/projects`
                          (content model and the git hosts' repo mappers) and
│                          `@portfolio/shared/media` (media.ts: the
│                          media source allowlist and asset URL encoding)
│
├─ content/                ← all editable content (served at <base>/contents/)
│  ├─ home/                profile.json, resume.json
│  ├─ links/               links.json (every card is config-driven; the API
│  │                       imports it for identities)
│  └─ blogs/               *.md posts (drop a file to publish; no title = draft)
│
├─ deploy/compose.yaml     self-host the stack: web :8080 + api :8787
│                          (`docker compose -f deploy/compose.yaml up -d --build`)
├─ docs/website-audit.md   record of the cleanup/perf passes
└─ .github/
   ├─ dependabot.yml       weekly npm updates (minor + patch grouped), each
   │                       held back five days after its release
   └─ workflows/
      ├─ ci.yml            pull requests: npm ci, check, Playwright (chromium)
      └─ deploy.yml        push to main: build + deploy Pages, deploy the Worker
```

`apps/web/src/`:

```
src/
├─ main.jsx             browser entry: imports font/styles, preloads the entry
│                       route chunk, then hydrates the prerendered HTML
├─ App.jsx              history router: route state, per-route <head> sync,
│                       scroll/focus handling, Suspense around lazy pages
├─ entry-server.jsx     render(route, data) used by scripts/prerender.mjs
├─ routes.js            route registry: path + <head> meta (also read by
│                       prerender and the static SEO tests)
├─ lib/
│  ├─ api.js            apiUrl / mediaUrl / socketUrl / apiContent helpers
│  ├─ data.js           PortfolioData — fetches <base>/contents/, plus a
│  │                    synchronous peek() seeded from the inlined page data
│  ├─ metadata.js       routeMetadata / pageGraph / updateDocumentMetadata —
│  │                    shared by the prerenderer and client navigation
│  ├─ router.js         navigate() / currentRoute() / routeHref() / followRoute()
│  │                    history helpers
│  ├─ navigationMetadata.js  loaded on navigation to sync the document head
│  ├─ siteFeed.js       /site batches for requested cards and projects. Entries
│  │                    are kept in localStorage for their own max-age and
│  │                    shared between preloads and components
│  ├─ storage.js        safe localStorage get/set (never throws)
│  ├─ theme.js          light/dark and the colour scheme: PALETTES, setPalette(),
│  │                    useTheme() for anything drawn from the colours
│  ├─ ago.js            "3h ago" from an ISO date
│  ├─ cardState.js      shared collapsed-card store (useSyncExternalStore)
│  ├─ skills.js         skillGroups / skillList over resume.json's skills by area
│  ├─ nearest.js        "did you mean" for the not-found page and the terminal
│  ├─ vcard.js          the contact file the links page saves
│  ├─ external.js       EXTERNAL — the target/rel props every off-site link spreads
│  └─ languages.js      GitHub linguist colours (projects + GitHub card)
├─ assets/fonts/        the two JetBrains Mono files + their licence
├─ hooks/               useMediaQuery, useCollapsed, useCopy, usePolledJSON,
│                       useCardSource (API first, provider as fallback),
│                       useContent (one piece of content: data, error, retry),
│                       useOnScreen (is this element in view),
│                       useOnScreenClock (ticks only while its element shows),
│                       useNavDock (has a sticky bar reached the nav, for
│                       components/nav-dock.css),
│                       usePresence (keeps a popover mounted while it closes),
│                       useDismiss (Escape or a press outside), useFlip (a
│                       filtered or sorted list slides into its new order),
│                       useArtTint (a colour from a cover or an avatar)
├─ components/
│  ├─ Shell.jsx         page frame: skip link + Nav + #content
│  ├─ Nav.jsx           top nav, search button + theme toggle (core.css); its
│  │                    surface and hairline fade in with the scroll, the same
│  │                    on every page
│  ├─ nav-dock.css      a sticky bar flowing out of the nav, for the links bar
│  │                    and the projects host headers (hooks/useNavDock.js)
│  ├─ Keys.jsx          keyboard shortcuts (g h/p/b/l/r, j/k, /, [ ], t, c, ?) + their footer panel
│  ├─ Footer.jsx        build commit, the shell and Keys buttons
│  ├─ Palette.jsx       command palette (ctrl/cmd+k or :), lazy-loaded with palette.css;
│  │                    also where a colour scheme is picked (tried on live), and
│  │                    a search over links cards and the text of every post
│  ├─ Terminal.jsx      the footer's shell, lazy-loaded; its files, paths, grep
│  │                    and completion are plain functions in lib/terminalFs.js
│  ├─ Marked.jsx        text with the searched words in <mark>
│  ├─ NotFound.jsx      the view for a URL with no page or post behind it
│  ├─ SearchField.jsx   the blog and projects search box (+ search-field.css)
│  ├─ ErrorState.jsx    shared load-failure message + retry button
│  └─ card/             link-card chrome: cards.css, ContribGraph
├─ pages/               one folder per route (default exports)
│  ├─ index.js          lazy page map (React.lazy), preloadPage(), and
│  │                    prepareRoute(): route code and content in parallel
│  ├─ home/             Home.jsx + Intro, Timeline/GitLog/GitRow (git-graph
│  │                    timeline; git-graph.js lays it out, BranchCard.jsx is
│  │                    the branch hover card), RecentPosts (newest three
│  │                    posts), Projects (the featured ones), Stack,
│  │                    SectionHead, home.css
│  ├─ projects/         Projects.jsx (featured cards from content, then one
│  │                    /projects request for every host) + projects.css;
│  │                    directProjects.js lists the hosts from the browser
│  │                    when the API is unreachable
│  ├─ resume/           Resume.jsx + resume.css (separate screen and one-page
│  │                    print layouts)
│  ├─ blog/
│  │  ├─ Blog.jsx       container: list ↔ post routing
│  │  ├─ BlogList.jsx   search + filter menu (order, year, tags) + pagination
│  │  ├─ BlogPost.jsx   shows the build's rendered post; draws diagrams
│  │  ├─ blog-ui.jsx    fmtDate, ClickableTag, tag-nav helpers
│  │  ├─ blog.css       page frame + list
│  │  ├─ post.css       what surrounds a post: header, tags, prev/next
│  │  ├─ markdown.css   the rendered post body
│  │  └─ syntax.css     its code colours, one set per colour scheme
│  └─ links/
│     ├─ Links.jsx      composes the cards; reads links.json. Cards with a
│     │                 `column` stand in two columns of about equal height
│     ├─ cardSummary.js one live line per service, read from the site feed
│     ├─ CardNote.jsx   draws that line in the jump bar
│     ├─ CardFrame.jsx  the shared card: handle, header with its buttons, and a
│     │                 body that is inert while folded
│     ├─ cardJump.js    scroll to a card and open it; fold or open them all
│     ├─ JumpBar.jsx    every service at a glance; jumps to a card or folds it
│     │                 (joins the nav through useNavDock; the strip of logos
│     │                 it closes to is the same elements, moved by transform;
│     │                 on the way up a liquid neck reaches for the nav, run
│     │                 by a scroll-driven animation in link-cards.css, no JS)
│     ├─ LinksFeed.jsx  asks lib/siteFeed.js for the cards not already fresh;
│     │                 seeds every card (useCardFeed) so it needs no request
│     ├─ link-cards.css  shared card header geometry for every provider card
│     ├─ link-fonts.css  brand faces the cards share (DM Sans, Roboto)
│     └─ <provider>/    Email, Discord, Telegram, X, GitHub, GitLab,
│                       LinkedIn, Spotify, Steam (JSX + CSS per folder;
│                       gitlab/fonts/ holds a latin subset of GitLab Sans;
│                       spotify/ adds useSpotifyPlayback.js, playbackClock.js
│                       and listening.js, which hears of a new track from the
│                       Discord socket;
│                       discord/ useLanyardPresence.js, the live socket,
│                       email/ useDraft.js, the unsent message,
│                       github/ octicons.js, the MIT Octicon paths)
└─ styles/
   ├─ index.css         imports fonts.css + tokens/ + core.css
   ├─ fonts.css         JetBrains Mono @font-face: upright, italic, fallback
   ├─ core.css          shared base styles — critical path on every route
   └─ tokens/           colors.css, palettes.css (the other colour schemes),
                            typography.css, spacing.css
```

Paths in the conventions below are relative to `apps/web/` unless they start
with `apps/`, `packages/` or `content/`.

## Key conventions

- **Classic JSX, explicit React.** `vite.config.js` uses the classic JSX
  transform (`React.createElement`), so every `.jsx` file imports React itself.
  Do NOT switch to the automatic runtime.
- **Preact behind React's API.** The code imports `react` and `react-dom`;
  `scripts/preact-alias.mjs` points both at Preact (via `src/compat/`, which
  restores React's `getServerSnapshot` and hydrates after the first paint) in
  the build, the dev server and the prerender. Check new React APIs against
  `preact/compat`, and keep the browser tests passing: they catch the gaps.
- **Pages are default exports** wired together in `src/pages/index.js` as lazy
  chunks (`React.lazy`); `main.jsx` preloads the entry route before hydration.
  `prepareRoute()` fetches a destination's code, styles and content together
  on hover, focus, touch or navigation. It does not wait for live data. The
  keyboard prefix and command palette call `warmLightPages()` for smaller
  chunks. The only automatic warm-up is a shared JSON feed after load
  (`warmSiteFeed` in `lib/siteFeed.js`), once a visit, skipped on Save-Data and
  2G and on posts and the resume, which show none of it.
  The public Links directory is inlined to avoid a preliminary config request.
  Scrolling a page should not download other pages, posts or provider images.
  `preloadPage(page, { recover: true })` is for a page about to be shown (entry
  route, back/forward): only there may a missing chunk reload the tab. Warming
  and hover preloads leave `recover` off, so a failed guess costs nothing.
- **Route metadata lives in `src/routes.js`** — plain JS, also imported by
  `scripts/prerender.mjs`, so the prerendered head and the SPA never drift.
  `src/lib/metadata.js` builds the actual titles/descriptions/JSON-LD for both.
- **`src/styles/core.css` is render-blocking on every route.** Styles used by a
  single page belong in a CSS file next to that page (Vite splits it into the
  route chunk), not here. Nothing unused should survive in core.css.
- **Styling lives in CSS, not in state.** Hover/active are `:hover` and
  `[aria-current]` selectors so pointer movement never re-renders React.
  Page chrome uses classes, not inline `style={{…}}` objects — those are
  rebuilt every render and serialized into every prerendered page. Inline
  styles are kept for values computed at runtime (graph geometry, colours).
- **The links page stays cheap to scroll.** Cards below the fold are skipped with
  `content-visibility` (on phones every card but the first); each one's
  `contain-intrinsic-size` in `link-cards.css` is its loaded height, desktop and
  phone, so measure and update it when a card's height changes, along with the
  card's `is-pending` height. Anything that counts seconds uses
  `useOnScreenClock` in a component of its own, so a tick never renders a whole
  card. The nav and the bars joined to it are solid: nothing is blurred behind
  them, and they move by transform only.
- **Every `/api/*` request counts against the Worker's daily allowance**, cached
  images included. A card polls only while it is on screen (`useOnScreen`) and
  the tab is visible, no more often than its data changes, and never retries
  because it was scrolled past. Prefer a socket already open to another poll.
- **Navigation never waits on an animation.** `App.jsx` swaps the route in the
  frame after the click and the new page fades in with CSS (`page-in` in
  `core.css`, opacity only, 180ms). Do not wrap a route change in a view
  transition: it holds the swap and blocks input for its whole length. Only
  the theme flip uses one (`lib/transition.js`).
- **Hover is for pointers.** Put `:hover` styles on things that stay on screen
  inside `@media (hover: hover)`, so a tap on a phone does not leave them lit.
- **Colours come from tokens, in every scheme.** `<html data-theme>` is light or
  dark and `<html data-palette>` one of the schemes in `tokens/palettes.css`; the
  pre-paint script in `index.html` sets both. A new scheme states the same
  fourteen colours for each mode, is added to `PALETTES` in `lib/theme.js`, and
  gets syntax colours in `pages/blog/syntax.css`. Text must clear 4.5:1. A colour written directly in a rule will be wrong in the other schemes.
- **One page frame.** Pages are `--page-width` wide with a 24px gutter (16px at
  639px and below) and open with `.page-head` / `.page-title` / `.page-sub`.
- **Live data keeps its place.** Anything filled in after load (the
  featured cards' topics and dates) has its height reserved in the prerendered page, so
  nothing below moves.
- **In-app links are real `<a href>`s.** Use `routeHref(page)` for the href and
  `followRoute(page)` for the click handler (`src/lib/router.js`): a plain click
  routes in place, a modified or middle click opens a new tab as usual.
- **Workspaces.** Dependencies are declared by the package that uses them
  (`apps/web`, `apps/api`, `packages/shared`); only repo-wide dev tooling sits
  in the root `package.json`. Install from the root (`npm ci`) — there is one
  lockfile. Cross-package imports go through `@portfolio/shared/*`, never a
  relative path into another workspace. Run workspace scripts from the root
  (`npm run build`) or with `-w @portfolio/web`; a trailing `--` passes flags
  through (`npm run dev -- --port 5199`).
- **`packages/shared` is an internal, unbuilt package.** Its exports map points
  at source (`media.ts` included); Vite, esbuild, tsx and TypeScript's Bundler
  resolution consume it directly. Add a new entry point to `exports` rather
  than deep-importing a file.
- **Content is data, not code.** Edit `content/`; never hardcode it. The site
  fetches it from `<base>/contents/`: `contentPlugin` in `vite.config.js` serves
  `content/` there in dev and copies it into `dist/contents/` at build.
- **Blog is auto-discovered.** No manifest. The index is generated at build
  (and served virtually in dev); raw `.md` are never copied into `dist/`.
  The index the browser gets (`blogs/blog-data.json`, also inlined into blog
  pages) has no post bodies, only `words` and `minutes`; the text is in
  `blogs/search.json`, fetched when the search field is first used. Do not
  put per-post text back into the index: every blog page carries it.
- **Posts are rendered at build, not in the browser.** `scripts/render-post.mjs`
  turns a post's Markdown into its final HTML: parsed, syntax-highlighted, with
  the code-block label and copy button, heading anchors and table wrappers. A
  post's own page carries that HTML inline; opened from another page it is one
  small fetch of `contents/blogs/posts/<slug>.json` (started when its link is
  hovered). `marked` and `highlight.js` are build tooling and must not be
  imported from `src/`; only Mermaid, for posts with a diagram, loads in the
  browser. `BlogPost.jsx` draws diagrams in the site's own colours (Mermaid's
  `base` theme fed from the colour tokens, flat `classic` look) and redraws
  them from their kept source when the theme is toggled; `markdown.css` stops a
  wide diagram shrinking past legibility and scrolls it instead. A body
  that opens with `# <its own title>` has that line dropped — the page already
  renders the title as its one `<h1>` (asserted by `test:site`).
- **node_modules is hoisted to the repo root**, outside the Vite root, so
  `index.html` never references `/node_modules/` paths. Package assets are
  imported from CSS/JS (Vite resolves them). The upright JetBrains Mono file
  is preloaded by the prerender and declared `font-display: swap`; until it
  arrives text is set in 'JetBrains Mono Fallback' (a metric-matched local
  face, listed before any installed JetBrains Mono in `--font-mono`), so the
  swap moves no line breaks and causes no layout shift.
- **Self-hosted.** JetBrains Mono (upright and italic) is bundled and `mermaid`
  is lazy-loaded — no third-party CDN.
- **Fonts declare their own `@font-face`.** `@fontsource-variable` package
  entrypoints register every subset (cyrillic, greek, vietnamese…), so
  `pages/links/link-fonts.css` points at the `files/` woff2 directly with a
  latin `unicode-range`, and `styles/fonts.css` at our own files. Importing the package root
  instead quietly adds four unused downloads per family.
- **JetBrains Mono is our own cut.** `scripts/build-fonts.py` keeps weights
  400–800, latin, arrows, box drawing and check marks, makes the round 6 and 9
  the default, and drops the coding ligatures; its docstring says how to run it.
  A character outside its `UNICODES` is drawn in a system font: add it there
  and to `unicode-range` in `styles/fonts.css`. Weights under 400 and OpenType
  feature settings do nothing.
- **Word gaps are drawn in for the monospace.** A mono space is as wide as a
  letter, so headings (`--word-heading`, in `core.css`) and running prose
  (`--word-prose`: the home intro and `.markdown-body`) tighten it. Code,
  `kbd` and anything aligned on the character grid keep the full space, and
  `.link-card` resets it for the brand faces.
- **Content-Security-Policy is an HTTP header.** `scripts/prerender/headers.mjs`
  hashes the build-controlled inline scripts in the head, then writes the
  policy to `dist/_headers`. The web Dockerfile extracts the same header for
  nginx. Inline event handlers and `eval` are blocked. Exercise client navigation
  and diagrams with that policy in `tests/browser/site.spec.js`.
- **Tokens are inlined into every page.** `styles/tokens/` holds only custom
  properties some stylesheet reads; add one when a rule needs it.
- **SEO via prerender.** `scripts/prerender.mjs` emits a real HTML file per
  route + per post with unique title/description/canonical/OG/Twitter tags,
  explicit `robots` directives, a per-page JSON-LD `@graph`
  (Person/WebSite/BlogPosting/BreadcrumbList/…), a modulepreload hint for the
  route's lazy chunk, plus sitemap.xml (with lastmod), feed.xml and robots.txt.
  For agents it also writes `llms.txt` (an index), `llms-full.txt` (every post
  in one file) and a raw `blog/<slug>.md` per post, linked from the post's head
  as `rel="alternate" type="text/markdown"`.
  `tests/site.test.mjs` asserts all of it — run `npm run test:site` after
  touching head markup.
- **Prerender inlines the entry stylesheet** as `<style>` so the first paint
  costs no extra round-trip, and records it so `assetLinks()` doesn't link the
  same file again. The route's own CSS is inlined the same way on its
  prerendered pages; on client navigation it loads as a link. Each inlined file
  also gets a script-created disabled `<link>`, so Vite's preload helper sees
  it as present and does not download it again before rendering a route.
- **The site works without the API.** Content renders every page; the API only
  adds live data. Anything a browser can read from the provider is fetched
  there when the API is unreachable: GitHub, GitLab and Discord cards
  (`hooks/useCardSource.js`), the projects listing
  (`pages/projects/directProjects.js`) and every proxied image
  (`installMediaFallback` in `lib/api.js` swaps a failed `/media/…` URL for the
  provider's own). Shaping shared by both sources lives in `packages/shared`
  (`github`, `gitlab`, `projects`), so a card gets one shape either way. A card
  with no source shows its links and says so; nothing is ever invented (the
  contribution graph is left out rather than drawn from placeholder data) and
  nothing about a profile is written by hand: `links.json` only says which
  account a card shows, never its name, text, picture or colours.
- **The projects page makes one request.** Its featured cards are prerendered
  from `content/projects/projects.json`; `/projects` on the API then supplies
  stars, languages and every host's repository list in a single response. The
  last answer is kept in localStorage and shown on the next visit while the
  request runs. Do not add a second request to that page.
- **Canonical URLs end in a slash** (`/blog/`); `navigate()` pushes that form and
  the prerendered links match it.
- **Cloudflare Workers Static Assets.** `apps/api/wrangler.jsonc` serves
  `apps/web/dist` directly from the edge (free/unlimited; `not_found_handling: "404-page"`,
  `public/_headers` for security & cache headers) and routes only `/api/*` and
  `/discord/socket` to the Worker first (`run_worker_first`).
- **Docker builds use the repo root as context.** Each `apps/*/Dockerfile`
  copies the root `package*.json` and every workspace `package.json`, runs
  `npm ci --workspace <its package>` (only its own dependencies), then copies
  the sources it needs. A new workspace needs its `package.json` added to both
  Dockerfiles or `npm ci` rejects the lockfile.

## Common edits

- New blog post → add `content/blogs/<name>.md` with frontmatter.
- Change a social link → edit `content/links/links.json`.
- Choose where a card's data comes from → `apiEndpoint` in `links.json`. Set,
  the card reads this site's API (cached; GitHub with the status, achievements,
  pinned repositories and README only the profile page shows, GitLab with its
  real activity calendar) and falls back to the provider if the API fails.
  Removed from `github` or `gitlab`, the visitor's browser asks the provider
  itself and the API is never asked for that card (`hooks/useCardSource.js`;
  answers are kept in localStorage for an hour).
- Card header buttons (copy / open / collapse) are one component and one set of
  rules for every card: `pages/links/CardFrame.jsx` and
  `.link-card-hdr-btn` in `pages/links/link-cards.css`. A card passes its accent
  and titles only, never its own button classes.
- Need API data on a page → add it to the `cards` table in `apps/api/src/links.ts`
  and read it with `useSiteCard(key)`; do not add a per-page fetch.
- Update bio / resume → `content/home/*.json`.
- Feature a project, reorder them, or add a git account →
  `content/projects/projects.json` (see `content/README.md`); redeploy the API
  too, since it reads the same file.
- Add a route → add the component in `apps/web/src/pages/`, register it in
  `apps/web/src/pages/index.js`, and add its meta to `apps/web/src/routes.js`.
- Restyle → `apps/web/src/styles/tokens/` (design tokens) or
  `apps/web/src/styles/core.css` for shared chrome; page-specific rules go in
  that page's own CSS file.
- Add a dependency → `npm install <pkg> -w @portfolio/web` (or `@portfolio/api`),
  never at the root unless it is repo-wide dev tooling.
- `npm run dev` to preview, `npm run build` to produce `apps/web/dist/`.
- `npm run check` before shipping (lint + api checks + web unit tests + format
  + build + SEO tests); `npm run test:browser` for the Playwright regressions.
  Pull requests run both in `.github/workflows/ci.yml`.
