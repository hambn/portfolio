import { test, expect } from '@playwright/test';

const paths = [
  '/',
  '/projects/',
  '/blog/',
  '/links/',
  '/resume/',
  '/blog/welcome/',
  '/blog/docker-multistage/',
  '/blog/gitops-with-argocd/',
  '/blog/nixos-homelab/',
  // Static hosts serve the directory index under its own name as well.
  '/blog/index.html',
  '/blog/welcome/index.html',
];

// React tags the nodes it has taken over, which the prerendered HTML cannot
// carry; image and provider requests need not be idle for that.
const hydrated = (page) =>
  page.waitForFunction(() =>
    Object.keys(document.querySelector('.site-footer-build') || {}).some((key) =>
      key.startsWith('__reactFiber'),
    ),
  );

test.beforeEach(async ({ page }) => {
  await page.routeWebSocket('**/api/discord/socket', () => {});
  await page.routeWebSocket('wss://api.lanyard.rest/**', (socket) => socket.close());
  // The preview is local HTTP. Never wait on public providers, including the
  // avatar and favicon fallbacks that run when the API is unavailable.
  await page.route(
    (url) => url.protocol === 'https:',
    (route) => route.abort(),
  );
  await page.route('**/api/**', (route) =>
    route.fulfill({ status: 503, json: { error: 'unavailable' } }),
  );
});

for (const width of [390, 1280]) {
  test(`all static routes hydrate without replacing content at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error' && /hydration|hydrated|Minified React/.test(message.text()))
        errors.push(message.text());
    });
    for (const path of paths) {
      let release;
      const gate = new Promise((resolve) => {
        release = resolve;
      });
      await page.route('**/assets/*.js', async (route) => {
        await gate;
        await route.continue();
      });
      await page.goto(path, { waitUntil: 'commit' });
      await expect(page.locator('main').first()).toBeVisible();
      await page.evaluate(() => {
        window.originalMain = document.querySelector('main');
      });
      release();
      await hydrated(page);
      await expect(page.getByRole('button', { name: 'toggle theme' })).toBeVisible();
      await page.getByRole('button', { name: 'toggle theme' }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
      await page.getByRole('button', { name: 'toggle theme' }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      expect(
        await page.evaluate(() => window.originalMain === document.querySelector('main')),
      ).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      await page.unroute('**/assets/*.js');
    }
    expect(errors).toEqual([]);
  });
}

test('navigation updates canonical, social metadata and structured data together', async ({
  page,
}) => {
  await page.goto('/blog/welcome/');
  const markdown = page.locator('link[type="text/markdown"]');
  const embed = page.locator('link[type="application/json+oembed"]');
  await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'article');
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    'content',
    /welcome\.png\?v=[a-f0-9]{8}$/,
  );
  await expect(markdown).toHaveAttribute('href', 'https://hgh.dev/blog/welcome.md');
  await page.getByRole('link', { name: 'all posts' }).click();
  await expect(page).toHaveURL(/\/blog\/$/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    'https://hgh.dev/blog/',
  );
  await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'website');
  await expect(page.locator('meta[property^="article:"]')).toHaveCount(0);
  await expect(markdown).toHaveCount(0);
  await expect(embed).toHaveAttribute('href', 'https://hgh.dev/oembed/blog.json');
  await page.locator('a.post-row-link[href$="/welcome/"]').click();
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
    'content',
    'https://hgh.dev/blog/welcome/',
  );
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    'content',
    /How this blog works/,
  );
  await expect(markdown).toHaveAttribute('href', 'https://hgh.dev/blog/welcome.md');
  await expect(embed).toHaveAttribute('href', 'https://hgh.dev/oembed/blog-welcome.json');
  const graph = await page.locator('script[type="application/ld+json"]').textContent();
  expect(JSON.parse(graph)['@graph'].find((node) => node['@type'] === 'BlogPosting').url).toBe(
    'https://hgh.dev/blog/welcome/',
  );
  await page.goBack();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    'https://hgh.dev/blog/',
  );
});

test('posts arrive rendered: no parser or highlighter is downloaded', async ({ page }) => {
  const scripts = [];
  page.on('request', (request) => {
    if (request.resourceType() === 'script') scripts.push(request.url());
  });
  // Pointer intent can start the request before the click.
  const post = page.waitForResponse(/\/contents\/blogs\/posts\/docker-multistage\.json$/);
  await page.goto('/blog/welcome/');
  await expect(page.locator('code.hljs')).toBeVisible();
  await expect(page.locator('.code-copy')).toBeAttached();
  await expect(page.locator('.table-wrap table')).toBeVisible();
  await page.getByRole('link', { name: 'all posts' }).click();
  await page.locator('a.post-row-link[href$="/docker-multistage/"]').click();
  expect((await post).ok()).toBe(true);
  await expect(page.locator('.markdown-body code.hljs').first()).toBeVisible();
  await expect(page.locator('.markdown-body .heading-anchor').first()).toBeAttached();
  expect(scripts.filter((url) => /\/(markdown|highlight)-/.test(url))).toEqual([]);
});

test('home skips blog styles and mobile timeline is readable without JavaScript', async ({
  browser,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 390, height: 900 },
  });
  const page = await context.newPage();
  await page.route('**/api/**', (route) => route.abort());
  await page.goto('/');
  await expect(page.locator('.git-when').first()).toBeVisible();
  await expect(page.locator('.git-meta').first()).toBeHidden();
  expect(
    await page
      .locator('link[rel="stylesheet"]')
      .evaluateAll((links) => links.some((link) => /\/Blog-/.test(link.href))),
  ).toBe(false);
  await context.close();
});

test('diagram posts render Mermaid on demand', async ({ page }) => {
  await page.goto('/blog/gitops-with-argocd/');
  await expect(page.locator('.mermaid svg')).toBeVisible();
});

test('a not-found view is noindex and navigating on restores indexing', async ({ page }) => {
  const notFound = await (await page.request.get('/404.html')).text();
  await page.route('**/nope/', (route) =>
    route.fulfill({ contentType: 'text/html', body: notFound }),
  );
  const robots = () => page.locator('meta[name="robots"]').getAttribute('content');

  await page.goto('/nope/');
  await expect(page).toHaveTitle(/^not found — /);
  expect(await robots()).toBe('noindex');
  expect(await page.locator('link[rel="canonical"]').count()).toBe(0);

  await page.locator('nav a[href="/projects/"]').click();
  await expect(page).toHaveTitle(/^projects — /);
  expect(await robots()).toContain('index, follow');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    'https://hgh.dev/projects/',
  );
  const graph = page.locator('script[type="application/ld+json"]');
  await expect(graph).toHaveCount(1);
  expect(JSON.parse(await graph.textContent())['@graph'][1].mainEntity['@type']).toBe('ItemList');

  await page.evaluate(() => {
    history.pushState({}, '', '/blog/no-such-post/');
    dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(page).toHaveTitle(/^not found — /);
  expect(await robots()).toBe('noindex');
  await expect(graph).toHaveCount(0);
  await expect(page.locator('link[type="application/json+oembed"]')).toHaveCount(0);
});

test('opening a post from the prerendered list keeps the page mounted', async ({ page }) => {
  await page.goto('/blog/');
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => {
    window.sawFallback = false;
    new MutationObserver(() => {
      if (document.querySelector('.page-loading')) window.sawFallback = true;
    }).observe(document.body, { childList: true, subtree: true });
  });
  await page.locator('a.post-row-link').first().click();
  await expect(page.locator('main h1')).toBeVisible();
  expect(await page.evaluate(() => window.sawFallback)).toBe(false);
});

test('inlined stylesheets are not downloaded again after hydration', async ({ page }) => {
  const stylesheets = [];
  page.on('request', (request) => {
    if (request.url().endsWith('.css')) stylesheets.push(new URL(request.url()).pathname);
  });
  // Each page carries the entry stylesheet and its own route's styles inline.
  for (const [path, inlined] of [
    ['/', 'Home'],
    ['/blog/', 'Blog'],
    ['/links/', 'Links'],
    ['/blog/gitops-with-argocd/', 'Blog'],
  ]) {
    stylesheets.length = 0;
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const again = new RegExp(`/(?:index|${inlined})-[^/]+\\.css$`);
    expect(stylesheets.filter((sheet) => again.test(sheet))).toEqual([]);
  }
  await expect(page.locator('.mermaid svg').first()).toBeVisible();

  // A route that was not inlined still gets its stylesheet on navigation.
  await page.goto('/');
  await page.locator('nav a[href="/blog/"]').click();
  await expect(page.locator('main h1')).toBeVisible();
  expect(stylesheets.some((path) => /\/Blog-[^/]+\.css$/.test(path))).toBe(true);
});

test.describe('touch navigation', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('mobile search palette opens and footer sh button stays hidden on phones', async ({
    page,
  }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('.site-footer-shell')).toBeHidden();
    await page.getByRole('button', { name: 'search and commands' }).click();
    const dialog = page.getByRole('dialog', { name: 'command palette' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('combobox', { name: 'command' }).fill('projects');
    await expect(dialog.getByRole('option', { name: /projects/ })).toBeVisible();
    await dialog.getByRole('button', { name: 'close search' }).click();
    await expect(dialog).toBeHidden();
  });
});

test('a narrow phone keeps every navigation control on screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  for (const control of await page.locator('.site-nav a, .site-nav button, .home-actions a').all())
    await expect(control).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'toggle theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('reading home does not download other pages; link intent preloads just the target', async ({
  page,
}) => {
  const requests = [];
  page.on('request', (request) => requests.push(new URL(request.url()).pathname));
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await page.mouse.move(12, 240);
  await page.mouse.wheel(0, 120);
  await page.waitForLoadState('networkidle');
  await page.locator('nav a[href="/blog/"]').hover();
  await expect.poll(() => requests.includes('/contents/blogs/blog-data.json')).toBe(true);
  await expect.poll(() => requests.some((path) => /\/Blog-.*\.js$/.test(path))).toBe(true);
  expect(
    requests.filter((path) =>
      /\/(Links|Projects|Resume)-|\/posts\/|pattern\.svg|links\.json|projects\.json/.test(path),
    ),
  ).toEqual([]);
});

test('deployed script policy permits hydration, client navigation and Mermaid', async ({
  page,
}) => {
  const headers = await (await page.request.get('/_headers')).text();
  const policy = /Content-Security-Policy: (.+)/.exec(headers)[1];
  expect(policy).not.toMatch(/script-src [^;]*'unsafe-inline'/);
  await page.addInitScript(() => {
    window.violations = [];
    document.addEventListener('securitypolicyviolation', (event) =>
      window.violations.push([
        event.violatedDirective,
        event.sample,
        event.sourceFile,
        event.lineNumber,
        event.columnNumber,
      ]),
    );
  });
  await page.route('**/blog/', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      headers: { ...response.headers(), 'content-security-policy': policy },
    });
  });
  await page.goto('/blog/');
  await page.locator('a.post-row-link[href$="/gitops-with-argocd/"]').click();
  await expect(page.locator('.mermaid svg')).toBeVisible();
  await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'article');
  const diagram = page.locator('.mermaid svg');
  const firstId = await diagram.getAttribute('id');
  await page.getByRole('button', { name: 'toggle theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(diagram).not.toHaveAttribute('id', firstId);
  await expect(diagram).toBeVisible();
  expect(await page.evaluate(() => window.violations)).toEqual([]);
});

test('data saver suppresses speculation but not navigation', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', { value: { saveData: true } });
  });
  const requests = [];
  page.on('request', (request) => requests.push(new URL(request.url()).pathname));
  await page.goto('/');
  await hydrated(page);
  const link = page.locator('nav a[href="/blog/"]');
  await link.focus();
  await link.hover();
  await page.waitForLoadState('networkidle');
  expect(requests.some((path) => /\/Blog-|\/contents\/|\/api\/site/.test(path))).toBe(false);
  await link.press('Enter');
  await expect(page.locator('a.post-row-link').first()).toBeVisible();
});
