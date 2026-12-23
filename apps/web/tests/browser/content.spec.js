import { test, expect } from '@playwright/test';

const pixel = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
  'base64',
);
// The cards and the projects page ask a provider themselves when the API has
// nothing for them. No test may reach the real ones: each is refused here, and
// the tests about that fallback route the hosts they need over this.
test.beforeEach(async ({ page }) => {
  await page.route(
    (url) => url.protocol === 'https:',
    (route) => route.abort(),
  );
  await page.routeWebSocket('wss://api.lanyard.rest/**', (socket) => socket.close());
});

test('rendered provider content and presence use only the configured host', async ({ page }) => {
  const external = [];
  const requested = [];
  const siteRequests = [];
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== 'http://127.0.0.1:4173') external.push(request.url());
  });
  await page.routeWebSocket('**/api/discord/socket', (socket) => {
    socket.send(JSON.stringify({ op: 1, d: { heartbeat_interval: 30000 } }));
    socket.onMessage(() =>
      socket.send(
        JSON.stringify({
          op: 0,
          d: {
            discord_user: { id: '123', username: 'tester', avatar: 'avatar' },
            discord_status: 'online',
            activities: [
              { type: 0, name: 'Game', application_id: '123', assets: { large_image: '456' } },
            ],
          },
        }),
      ),
    );
  });
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    requested.push(url.pathname);
    if (
      url.pathname.includes('/media/') ||
      url.pathname.endsWith('/avatar') ||
      url.pathname.endsWith('/banner')
    ) {
      return route.fulfill({ contentType: 'image/png', body: pixel });
    }
    const artwork = { url: '/api/media/spotify/test' };
    const responses = {
      '/api/spotify': {
        status: { is_playing: false, item: null },
        profile: { display_name: 'Tester', images: [artwork] },
        topTracks: { items: [] },
        topArtists: { items: [] },
        recent: { items: [] },
        playlists: [],
      },
      '/api/discord': {
        username: 'tester',
        id: '123',
        avatar: '/api/discord/avatar',
        status: 'online',
        activities: [],
      },
      '/api/linkedin': {
        username: 'hambn',
        name: 'LinkedIn Tester',
        headline: 'Engineer',
        location: 'Tehran, Iran',
        followers: '655',
        connections: '500+',
        avatar: '/api/linkedin/avatar',
        banner: '/api/linkedin/banner',
        about: 'I like numbers.',
        organizations: ['Example Company', 'Technical University'],
        languages: [{ name: 'Persian', proficiency: 'Native or bilingual proficiency' }],
      },
      '/api/telegram': {
        username: 'ham_bn',
        name: 'Telegram Tester',
        photo: '/api/telegram/avatar',
        description: 'Hello',
      },
      '/api/steam': {
        displayName: 'Steam Tester',
        avatar: { large: '/api/media/steam/test' },
        level: 1,
        totalGames: 0,
        status: 'Offline',
        recentActivity: [],
      },
      '/api/github': { login: 'hambn', avatar_url: '/api/media/github/test', name: 'Tester' },
      '/api/gitlab': [{ username: 'hambn', avatar_url: '/api/media/gitlab/test', name: 'Tester' }],
      '/api/github/contributions': { contributions: [{ date: '2026-09-17', count: 1, level: 1 }] },
      '/api/gitlab/contributions': {
        total: { lastYear: 7 },
        contributions: [{ date: '2026-09-17', count: 7, level: 1 }],
      },
      '/api/projects': {
        updatedAt: '2026-01-01T00:00:00.000Z',
        featured: [
          {
            id: 'github:tester/featured',
            host: 'github',
            name: 'stale-featured',
            description: 'from the api',
            repo: 'https://github.com/tester/featured',
            homepage: null,
            language: null,
            stars: 0,
            forks: 0,
            topics: [],
            pushedAt: null,
            archived: false,
            fork: false,
          },
        ],
        sections: [
          {
            host: 'github',
            username: 'tester',
            url: 'https://github.com/tester',
            repos: [
              {
                id: 'github:tester/listed',
                host: 'github',
                name: 'listed-repo',
                description: 'a listed repository',
                repo: 'https://github.com/tester/listed',
                homepage: 'https://listed.example/',
                language: 'Go',
                stars: 4,
                forks: 0,
                topics: [],
                pushedAt: '2026-01-01T00:00:00.000Z',
                archived: false,
                fork: false,
              },
            ],
          },
          // A host with nothing to list is never drawn.
          { host: 'gitlab', username: 'tester', url: 'https://gitlab.com/tester', repos: [] },
        ],
      },
    };
    // The site-wide request: every asked-for card, as its own route answers it.
    if (url.pathname === '/api/site') {
      const paths = {
        githubContributions: '/api/github/contributions',
        gitlabContributions: '/api/gitlab/contributions',
      };
      const keys = (url.searchParams.get('include') || '').split(',').filter(Boolean);
      siteRequests.push(keys);
      return route.fulfill({
        json: {
          generatedAt: Date.now(),
          cards: Object.fromEntries(
            keys.map((key) => {
              const data = responses[paths[key] || `/api/${key}`];
              return [key, data ? { maxAge: 300, data } : { maxAge: 0, error: 'unavailable' }];
            }),
          ),
        },
      });
    }
    return route.fulfill({ json: responses[url.pathname] || {} });
  });
  await page.goto('/links/');
  await expect(page.getByText('Telegram Tester', { exact: true })).toBeVisible();
  // The links page asks once, for its cards and the projects listing together.
  expect(siteRequests).toHaveLength(1);
  expect(siteRequests[0]).toEqual(
    expect.arrayContaining(['github', 'gitlabContributions', 'telegram', 'projects']),
  );
  // GitLab's graph is the account's real activity, from the API.
  await expect(page.locator('[data-card="gl"] .cg-weeks')).toHaveAttribute(
    'aria-label',
    '7 contributions in the last year',
  );
  // Artwork loads as its card comes near the screen. Cards above settle to their
  // real height while the page scrolls and can push this one away again, so each
  // try scrolls back to it.
  const loadsInView = (card, prefix) =>
    expect
      .poll(async () => {
        await page
          .locator(card)
          .evaluate((element) => element.scrollIntoView({ behavior: 'instant' }));
        return requested.some((path) => path.startsWith(prefix));
      })
      .toBe(true);
  await loadsInView('#card-li', '/api/linkedin/avatar');
  await loadsInView('#card-sp', '/api/media/spotify/');
  await expect
    .poll(() => requested.some((path) => path.startsWith('/api/media/discord/')))
    .toBe(true);
  const linkedin = page.getByRole('region', { name: 'LinkedIn profile' });
  await expect(linkedin.getByText('LinkedIn Tester', { exact: true })).toBeVisible();
  await expect(linkedin.getByText('655 followers')).toBeVisible();
  await expect(linkedin.getByText('I like numbers.')).toBeVisible();
  await expect(linkedin.getByText('Native or bilingual proficiency')).toBeVisible();
  await linkedin.screenshot({ path: '/tmp/portfolio-linkedin-card.png' });
  await page.goto('/');
  await expect
    .poll(() => requested.some((path) => path.startsWith('/api/media/github/')))
    .toBe(true);
  await page.goto('/projects/');
  // Everything the page needs arrives in the site-wide request.
  await expect(page.getByRole('link', { name: 'listed-repo' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'github', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'gitlab', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /listed\.example/ })).toBeVisible();
  // Content decides the featured cards; the API answer cannot add one.
  await expect(page.getByText('stale-featured')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'featured', exact: true })).toBeVisible();
  expect(requested.filter((path) => path === '/api/projects')).toHaveLength(0);
  // Once for the visit: the two later page loads (home, projects) fall inside
  // the answer's max-age and render from what the first one stored.
  expect(siteRequests.filter((keys) => keys.includes('projects'))).toHaveLength(1);
  expect(requested.filter((path) => path.startsWith('/api/git'))).toEqual(
    requested.filter((path) => path.startsWith('/api/git') && !path.includes('repos')),
  );
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});

test('LinkedIn unavailable state does not show old hardcoded profile details', async ({ page }) => {
  await page.route('**/api/**', (route) =>
    route.fulfill({ status: 503, json: { error: 'linkedin_cache_pending' } }),
  );
  await page.goto('/links/');
  const linkedin = page.getByRole('region', { name: 'LinkedIn profile' });
  await expect(linkedin.getByRole('status')).toHaveText(
    'Profile unavailable. You can still open LinkedIn.',
  );
  await expect(linkedin.getByRole('link', { name: 'View profile', exact: true })).toHaveAttribute(
    'href',
    'https://www.linkedin.com/in/hambn/',
  );
  await expect(linkedin.getByText('654 followers')).toHaveCount(0);
});

test('the contact form waits out a new token and retries a refused one', async ({ page }) => {
  const minted = [];
  const posts = [];
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === '/api/contact' && request.method() === 'GET') {
      minted.push(Date.now());
      return route.fulfill({ json: { to: 'me@example.com', token: `token-${minted.length}` } });
    }
    if (url.pathname === '/api/contact' && request.method() === 'POST') {
      const { token } = request.postDataJSON();
      posts.push({ token, at: Date.now() });
      // The first token is refused, as it would be if it had expired.
      return posts.length === 1
        ? route.fulfill({ status: 403, json: { error: 'invalid_token' } })
        : route.fulfill({ json: { ok: true } });
    }
    return route.fulfill({ status: 503, json: { error: 'unavailable' } });
  });
  await page.goto('/links/');
  await page.getByPlaceholder('your@email.com').fill('visitor@example.com');
  await page.getByLabel('Message', { exact: true }).fill('A message that is long enough.');
  await page.locator('.em-card button[type="submit"]').click();
  await expect(page.locator('.em-card').getByRole('status')).toContainText('Sent', {
    timeout: 15000,
  });

  expect(posts.map((post) => post.token)).toEqual(['token-1', 'token-2']);
  // The retried token was only used once it was old enough for the API.
  expect(posts[1].at - minted[1]).toBeGreaterThanOrEqual(3000);
});

test('the contact form says so when the address is not one', async ({ page }) => {
  const posts = [];
  await page.route('**/api/**', (route) => {
    if (route.request().method() === 'POST') posts.push(route.request().url());
    return route.fulfill({ status: 503, json: { error: 'unavailable' } });
  });
  await page.goto('/links/');
  const card = page.locator('.em-card');
  const from = page.getByPlaceholder('your@email.com');
  await from.fill('hello');
  await page.getByLabel('Message', { exact: true }).fill('A message that is long enough.');
  await expect(card.getByRole('alert')).toContainText('not a full email address');
  await card.locator('button[type="submit"]').click();
  await expect(from).toBeFocused();
  await expect(from).toHaveAttribute('aria-invalid', 'true');
  expect(posts).toEqual([]);

  // Every wrong field is named at once, each error next to its own field.
  await page.getByLabel('Message', { exact: true }).fill('hi');
  await card.locator('button[type="submit"]').click();
  await expect(card.getByRole('alert')).toHaveCount(2);
  await expect(page.getByLabel('Message', { exact: true })).toHaveAttribute('aria-invalid', 'true');
  expect(posts).toEqual([]);

  await from.fill('hello@example.com');
  await page.getByLabel('Message', { exact: true }).fill('A message that is long enough.');
  await expect(card.getByRole('alert')).toHaveCount(0);
});

test('a card with malformed provider data is hidden without blanking the page', async ({
  page,
}) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.routeWebSocket('**/discord/socket', () => {});
  await page.route('**/api/**', (route) => {
    if (new URL(route.request().url()).pathname === '/api/site')
      return route.fulfill({
        json: { cards: { steam: { maxAge: 300, data: { recentActivity: 'not a list' } } } },
      });
    return route.fulfill({ status: 503, json: { error: 'unavailable' } });
  });
  await page.goto('/links/');
  await expect(page.getByRole('heading', { name: 'links', level: 1 })).toBeVisible();
  await expect(page.locator('.em-card')).toBeVisible();
  await expect(page.getByRole('navigation').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('returning to the tab refetches only cards whose poll is due', async ({ page }) => {
  // Every card key each /site batch asked for, in order.
  const requested = [];
  const cards = {
    telegram: { username: 'ham_bn', name: 'Telegram Tester', description: 'Hello' },
    linkedin: { username: 'hambn', name: 'LinkedIn Tester' },
  };
  await page.routeWebSocket('**/api/discord/socket', () => {});
  await page.route('**/api/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname !== '/api/site')
      return route.fulfill({ status: 404, json: { error: 'not found' } });
    const keys = (url.searchParams.get('include') || '').split(',');
    requested.push(...keys);
    return route.fulfill({
      json: {
        cards: Object.fromEntries(
          keys.filter((key) => cards[key]).map((key) => [key, { maxAge: 3600, data: cards[key] }]),
        ),
      },
    });
  });
  await page.goto('/links/');
  await expect(page.getByText('Telegram Tester', { exact: true })).toBeVisible();
  await page.waitForLoadState('networkidle');
  const count = (key) => requested.filter((item) => item === key).length;
  const before = { telegram: count('telegram'), linkedin: count('linkedin') };
  expect(before).toEqual({ telegram: 1, linkedin: 1 });

  for (const hidden of [true, false])
    await page.evaluate((value) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
  await page.waitForTimeout(1000);

  // Both poll hourly and answered moments ago.
  expect({ telegram: count('telegram'), linkedin: count('linkedin') }).toEqual(before);
});

test('cards collapsed on a previous visit do not open and shut on load', async ({ page }) => {
  await page.routeWebSocket('**/api/discord/socket', () => {});
  await page.route('**/api/**', (route) =>
    route.fulfill({ status: 503, json: { error: 'unavailable' } }),
  );
  await page.addInitScript(() => {
    for (const card of ['email', 'dc', 'tg', 'x', 'gh', 'gl', 'li', 'sp', 'st'])
      localStorage.setItem(`${card}_card_collapsed`, '1');
    window.shift = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.shift += entry.value;
    }).observe({ type: 'layout-shift', buffered: true });
  });
  await page.goto('/links/');
  await page.waitForLoadState('networkidle');
  expect(await page.locator('.sc-body.open').count()).toBe(0);
  expect(await page.evaluate(() => window.shift)).toBeLessThan(0.01);

  // Expanding one afterwards still opens it.
  await page.locator('.sc-body[data-card="gh"]').locator('xpath=..').getByTitle('Expand').click();
  await expect(page.locator('.sc-body[data-card="gh"]')).toBeVisible();
});

test('a host the API cannot reach keeps the section this browser saw last', async ({ page }) => {
  const repo = (host, name) => ({
    id: `${host}:tester/${name}`,
    host,
    name,
    description: null,
    repo: `https://${host}.com/tester/${name}`,
    homepage: null,
    language: null,
    stars: 0,
    forks: 0,
    topics: [],
    pushedAt: null,
    archived: false,
    fork: false,
  });
  const section = (host, name) => ({
    host,
    username: 'tester',
    url: `https://${host}.com/tester`,
    repos: [repo(host, name)],
  });
  const answers = [
    // A complete answer, then one built while GitHub refused the API.
    {
      updatedAt: '2026-01-01T00:00:00.000Z',
      featured: [],
      sections: [section('github', 'gh-repo'), section('gitlab', 'gl-repo')],
      unavailable: [],
    },
    {
      updatedAt: '2026-01-02T00:00:00.000Z',
      featured: [],
      sections: [section('gitlab', 'gl-repo')],
      unavailable: [{ host: 'github', username: 'tester', url: 'https://github.com/tester' }],
    },
  ];
  let served = 0;
  await page.route('**/api/site**', (route) => {
    const keys = new URL(route.request().url()).searchParams.get('include') || '';
    return route.fulfill({
      json: {
        cards: keys.split(',').includes('projects')
          ? { projects: { maxAge: 300, data: answers[served++] } }
          : {},
      },
    });
  });

  await page.goto('/projects/');
  await expect(page.getByRole('link', { name: 'gh-repo' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('link', { name: 'gl-repo' })).toBeVisible();
  // Still listed, first, from the earlier answer; nothing claims it is missing.
  await expect(page.getByRole('link', { name: 'gh-repo' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2 }).nth(1)).toHaveText('github');
  await expect(page.getByText('is not answering')).toHaveCount(0);

  // A browser that never saw GitHub's list is told why it is not there.
  // Cleared from a same-origin page the app is not running on: the list can be
  // on screen a frame before its effect saves it, and a save still pending on
  // the projects page would otherwise land after the clear.
  await page.goto('/robots.txt');
  await page.evaluate(() => localStorage.clear());
  served = 1;
  await page.goto('/projects/');
  await expect(page.getByRole('link', { name: 'gl-repo' })).toBeVisible();
  await expect(page.getByText('github is not answering right now')).toBeVisible();
  await expect(page.getByRole('link', { name: 'gh-repo' })).toHaveCount(0);
});

test('with the API down, cards and projects ask the providers themselves', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.routeWebSocket('**/api/discord/socket', (socket) => socket.close());
  await page.routeWebSocket('wss://api.lanyard.rest/socket', () => {});
  await page.route('**/api/**', (route) => route.abort());
  const json = (body) => (route) => route.fulfill({ json: body });
  await page.route(
    'https://api.github.com/users/hambn',
    json({
      login: 'hambn',
      name: 'Direct Tester',
      avatar_url: 'https://avatars.githubusercontent.com/u/1',
      followers: 3,
      following: 4,
      public_repos: 1,
    }),
  );
  await page.route(
    'https://api.github.com/users/hambn/repos**',
    json([
      {
        name: 'direct-repo',
        full_name: 'hambn/direct-repo',
        html_url: 'https://github.com/hambn/direct-repo',
        owner: { login: 'hambn' },
        language: 'Go',
        stargazers_count: 2,
      },
    ]),
  );
  await page.route(
    'https://github-contributions-api.jogruber.de/**',
    json({ total: { lastYear: 5 }, contributions: [{ date: '2026-09-17', count: 5, level: 2 }] }),
  );
  await page.route(
    'https://gitlab.com/api/v4/users?username=hambn',
    json([{ username: 'hambn', name: 'GitLab Direct', avatar_url: null }]),
  );
  await page.route('https://gitlab.com/api/v4/users/hambn/projects**', json([]));
  await page.route(
    'https://api.lanyard.rest/v1/users/**',
    json({
      success: true,
      data: {
        discord_user: { id: '1', username: 'direct_discord', global_name: 'Discord Direct' },
        discord_status: 'idle',
        activities: [],
      },
    }),
  );
  await page.route('https://avatars.githubusercontent.com/**', (route) => route.abort());

  await page.goto('/links/');
  const github = page.locator('[data-card="gh"]');
  await expect(github.getByText('Direct Tester')).toBeVisible();
  // The pinned service is refused, so the most starred repositories stand in.
  await expect(github.getByRole('link', { name: 'direct-repo' })).toBeVisible();
  await expect(github.getByText('5 contributions in the last year')).toBeVisible();
  await expect(page.locator('[data-card="gl"]').getByText('GitLab Direct')).toBeVisible();
  // GitLab's calendar cannot be read cross-origin: no graph rather than a made-up one.
  await expect(page.locator('[data-card="gl"] .cg')).toHaveCount(0);
  await expect(page.locator('[data-card="dc"]').getByText('Discord Direct')).toBeVisible();
  // Cards with no public source of their own say so and keep their links.
  await expect(
    page.getByRole('region', { name: 'LinkedIn profile' }).getByRole('status'),
  ).toHaveText('Profile unavailable. You can still open LinkedIn.');

  await page.goto('/projects/');
  await expect(page.getByRole('link', { name: 'direct-repo' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'github', exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

// The first request is allowed to stay in flight through a mobile navigation.
// All other keys are marked permanent failures to exercise the no-fan-out path.
const testFeed = (keys, cards) => ({
  cards: Object.fromEntries(
    keys.map((key) => [key, cards[key] ?? { error: 'not_configured', retryable: false }]),
  ),
});
const feedKeys = (route) => new URL(route.request().url()).searchParams.get('include').split(',');

test.describe('mobile site feed', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test.beforeEach(async ({ page }) => {
    await page.routeWebSocket('**/api/discord/socket', () => {});
    await page.route('**/api/**', (route) =>
      route.fulfill({ status: 503, json: { error: 'offline' } }),
    );
  });

  test('home warms one feed without interaction; Links joins it and reload uses fresh cards', async ({
    page,
  }) => {
    const batches = [];
    const requests = [];
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    page.on('request', (request) => requests.push(new URL(request.url())));
    await page.route('**/api/site**', async (route) => {
      const keys = feedKeys(route);
      batches.push(keys);
      await gate;
      const cards = Object.fromEntries(keys.map((key) => [key, { maxAge: 60, data: {} }]));
      cards.telegram.data = { username: 'ham_bn', name: 'Warm Telegram' };
      cards.linkedin.data = { username: 'hambn', name: 'Warm LinkedIn' };
      cards.spotify.data = {
        libraryOnly: true,
        profile: { display_name: 'Warm Spotify' },
        playlists: [],
      };
      cards.github.data = { login: 'hambn' };
      cards.gitlab.data = [{ username: 'hambn' }];
      cards.discord.data = { username: 'tester', status: 'online' };
      for (const key of ['githubContributions', 'gitlabContributions'])
        cards[key].data = { contributions: [] };
      await route.fulfill({ json: { cards } });
    });
    await page.goto('/');
    await expect.poll(() => batches.length).toBe(1);
    await expect(page.locator('.home-name')).toBeVisible();
    expect(batches[0]).toEqual(
      expect.arrayContaining([
        'discord',
        'telegram',
        'github',
        'gitlab',
        'spotify',
        'projects',
        'linkedin',
        'steam',
        'x',
      ]),
    );
    expect(requests.find((url) => url.pathname === '/api/site').searchParams.get('spotify')).toBe(
      'library',
    );
    expect(
      requests.some((url) =>
        /links\.json|\/Links-|\/api\/(spotify|contact|telegram)/.test(url.pathname),
      ),
    ).toBe(false);
    await page.locator('nav a[href="/links/"]').tap();
    await expect(page.locator('.links-head')).toBeVisible();
    expect(batches).toHaveLength(1);
    release();
    await expect(page.getByText('Warm Telegram', { exact: true })).toBeVisible();
    await expect(page.getByText('Warm LinkedIn', { exact: true })).toBeVisible();
    await expect(page.getByText('Warm Spotify', { exact: true })).toBeVisible();
    // Playback is only asked for while the card is on screen.
    await page.locator('#card-sp').scrollIntoViewIfNeeded();
    await expect
      .poll(() =>
        requests.some(
          (url) => url.pathname === '/api/spotify' && url.searchParams.get('playback') === '1',
        ),
      )
      .toBe(true);
    await page.reload();
    await expect(page.getByText('Warm Telegram', { exact: true })).toBeVisible();
    expect(batches).toHaveLength(1);
    expect(
      requests.filter((url) =>
        /^\/api\/(telegram|linkedin|steam|x|github|gitlab|discord)$/.test(url.pathname),
      ),
    ).toEqual([]);
    expect(requests.filter((url) => url.pathname === '/api/spotify' && !url.search)).toEqual([]);
  });

  test('a dropped connection retries; healthy cards render before only the failed slice retries', async ({
    page,
  }) => {
    const batches = [];
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    await page.route('**/api/site**', async (route) => {
      const keys = feedKeys(route);
      batches.push(keys);
      if (batches.length === 1) return route.abort('connectionclosed');
      if (batches.length === 2)
        return route.fulfill({
          json: testFeed(keys, {
            telegram: { maxAge: 3600, data: { username: 'ham_bn', name: 'Available immediately' } },
            linkedin: { maxAge: 0, error: 'provider_timeout' },
          }),
        });
      await gate;
      return route.fulfill({
        json: testFeed(keys, {
          linkedin: { maxAge: 3600, data: { username: 'hambn', name: 'Recovered LinkedIn' } },
        }),
      });
    });
    await page.goto('/');
    await expect.poll(() => batches.length).toBe(1);
    await page.locator('nav a[href="/links/"]').tap();
    await expect(page.getByText('Available immediately', { exact: true })).toBeVisible();
    await expect.poll(() => batches.length).toBe(3);
    expect(batches[1]).toEqual(batches[0]);
    expect(batches[2]).toEqual(['linkedin']);
    release();
    await expect(page.getByText('Recovered LinkedIn', { exact: true })).toBeVisible();
    expect(batches).toHaveLength(3);
  });

  test('an expired profile stays visible while refreshing, but expired presence does not', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const saved = { status: 'ready', receivedAt: Date.now() - 7200000, maxAgeMs: 3600000 };
      localStorage.setItem(
        'site_feed_v1',
        JSON.stringify({
          telegram: { ...saved, data: { username: 'ham_bn', name: 'Saved Telegram' } },
          discord: { ...saved, data: { username: 'expired', status: 'online' } },
        }),
      );
    });
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    await page.route('**/api/site**', async (route) => {
      await gate;
      await route.fulfill({
        json: testFeed(feedKeys(route), {
          telegram: { maxAge: 3600, data: { username: 'ham_bn', name: 'Updated Telegram' } },
        }),
      });
    });
    await page.goto('/links/');
    await expect(page.getByText('Saved Telegram', { exact: true })).toBeVisible();
    await expect(page.locator('.links-live-pill')).toHaveCount(0);
    release();
    await expect(page.getByText('Updated Telegram', { exact: true })).toBeVisible();
  });

  test('a server cooldown is not bypassed by tapping Links', async ({ page }) => {
    let batches = 0;
    await page.route('**/api/site**', (route) => {
      batches++;
      return route.fulfill({
        status: 429,
        headers: { 'Retry-After': '120' },
        json: { error: 'busy' },
      });
    });
    await page.goto('/');
    await expect.poll(() => batches).toBe(1);
    await page.locator('nav a[href="/links/"]').tap();
    await expect(
      page.getByRole('region', { name: 'LinkedIn profile' }).getByRole('status'),
    ).toContainText('unavailable');
    expect(batches).toBe(1);
  });

  test('reconnecting recovers an offline batch without waiting for the cooldown', async ({
    page,
  }) => {
    let batches = 0;
    await page.route('**/api/site**', async (route) => {
      batches++;
      if (batches === 1) {
        await page.evaluate(() =>
          Object.defineProperty(navigator, 'onLine', { value: false, configurable: true }),
        );
        return route.abort('internetdisconnected');
      }
      return route.fulfill({
        json: testFeed(feedKeys(route), {
          telegram: { maxAge: 3600, data: { username: 'ham_bn', name: 'Back online' } },
        }),
      });
    });
    await page.goto('/links/');
    await expect(
      page.getByRole('region', { name: 'LinkedIn profile' }).getByRole('status'),
    ).toContainText('unavailable');
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
      window.dispatchEvent(new Event('online'));
    });
    await expect(page.getByText('Back online', { exact: true })).toBeVisible();
    expect(batches).toBe(2);
  });
});
