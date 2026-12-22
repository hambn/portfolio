import assert from 'node:assert/strict';
import test from 'node:test';
import { handleRequest } from '../src/app.js';
import { configuration } from '../src/config.js';
import { testServices } from './helpers.js';
import { allowedMedia, mediaPath, rewriteMedia } from '@portfolio/shared/media';
import { presenceMessage } from '../src/lib/presence.js';

const request = (path: string, method = 'GET') =>
  new Request(`https://api.test${path}`, { method });
test('routing, CORS, HEAD, OPTIONS and methods have consistent responses', async () => {
  const services = testServices();
  for (const [path, method, status] of [
    ['/health', 'GET', 200],
    ['/', 'GET', 200],
    ['/api/', 'GET', 200],
    ['/api/health', 'HEAD', 200],
    ['/missing', 'GET', 404],
    ['/steam/unknown', 'GET', 404],
    ['/steam', 'OPTIONS', 200],
    ['/steam', 'POST', 405],
    ['/missing', 'HEAD', 404],
  ] as const) {
    const response = await handleRequest(request(path, method), services);
    assert.equal(response.status, status);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
    if (method === 'HEAD') assert.equal(await response.text(), '');
    if (method === 'POST') assert.equal(response.headers.get('Allow'), 'GET, HEAD, OPTIONS');
  }
  // The root lists what the API answers, under the prefix it was asked with.
  const index = (await (await handleRequest(request('/api/'), services)).json()) as {
    routes: string[];
    index: { path: string; about?: string; query?: Record<string, string> }[];
  };
  assert.ok(index.routes.includes('/api/projects') && index.routes.includes('/api/links'));
  // Every exact route is described, with the options it takes.
  for (const path of index.routes.filter((route) => route !== '/api/health'))
    assert.ok(index.index.find((entry) => entry.path === path)?.about, `${path} is described`);
  assert.ok(index.index.find((entry) => entry.path === '/api/github/repos')?.query?.sort);
});

test('live oEmbed endpoints report Spotify now-playing and Discord presence', async () => {
  const services = testServices({
    config: configuration({
      SPOTIFY_CLIENT_ID: 'cid',
      SPOTIFY_REFRESH_TOKEN: 'rt',
      DISCORD_ID: '12345',
    }),
    fetch: async (input) => {
      const target = String(input);
      if (target.includes('accounts.spotify.com/api/token')) {
        return new Response(JSON.stringify({ access_token: 'tok' }), {
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (target.includes('currently-playing')) {
        return new Response(
          JSON.stringify({
            is_playing: true,
            item: {
              name: 'Nightcall',
              artists: [{ name: 'Kavinsky' }],
              external_urls: { spotify: 'https://open.spotify.com/track/1' },
              album: { images: [{ url: 'https://i.scdn.co/image/art1' }] },
            },
          }),
          { headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (target.includes('lanyard.rest')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              discord_status: 'online',
              discord_user: { id: '12345', username: 'hambn', avatar: null },
              activities: [{ type: 0, name: 'Neovim' }],
            },
          }),
          { headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('not found', { status: 404 });
    },
  });

  const sp = (await (await handleRequest(request('/oembed/spotify'), services)).json()) as {
    version: string;
    author_name: string;
    thumbnail_url: string;
  };
  assert.equal(sp.version, '1.0');
  assert.equal(sp.author_name, '♫ Listening now: Nightcall — Kavinsky');
  assert.ok(sp.thumbnail_url.includes('/media/spotify/'));

  const dc = (await (await handleRequest(request('/oembed/discord'), services)).json()) as {
    version: string;
    author_name: string;
  };
  assert.equal(dc.version, '1.0');
  assert.equal(dc.author_name, '● Online — Playing Neovim');
});

test('media cache hits, expiration, version invalidation, HEAD and local URL rewriting', async () => {
  let now = 1000;
  let calls = 0;
  const services = testServices({
    now: () => now,
    fetch: async () => {
      calls++;
      return new Response(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': 'image/png' } });
    },
  });
  const path = mediaPath('https://i.scdn.co/image/album')!;
  assert.equal((await handleRequest(request(path, 'HEAD'), services)).body, null);
  const response = await handleRequest(request(path), services);
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), new Uint8Array([1, 2, 3]));
  assert.equal(calls, 1);
  now += 30 * 86400000 + 1;
  await handleRequest(request(path), services);
  assert.equal(calls, 2);
  services.config.CACHE_VERSION = 'next';
  await handleRequest(request(path), services);
  assert.equal(calls, 3);
  assert.deepEqual(
    rewriteMedia(
      {
        images: [{ url: 'https://i.scdn.co/image/album' }],
        url: 'https://open.spotify.com/track/one',
      },
      '/api',
    ),
    { images: [{ url: `/api${path}` }], url: 'https://open.spotify.com/track/one' },
  );
});

test('hosts that also serve user uploads are limited to the paths cards use', () => {
  for (const [provider, source, allowed] of [
    ['discord', 'https://cdn.discordapp.com/avatars/1/abc.png', true],
    ['discord', 'https://cdn.discordapp.com/app-assets/1/2.png', true],
    ['discord', 'https://cdn.discordapp.com/attachments/1/2/upload.png', false],
    ['discord', 'https://media.discordapp.net/external/abc/image.png', true],
    ['x', 'https://pbs.twimg.com/profile_images/1/a.jpg', true],
    ['x', 'https://pbs.twimg.com/profile_banners/1/2', true],
    ['x', 'https://pbs.twimg.com/media/upload.jpg', false],
    ['gitlab', 'https://gitlab.com/uploads/-/system/user/avatar/1/a.png', true],
    ['gitlab', 'https://gitlab.com/some/project/raw/image.png', false],
  ] as const)
    assert.equal(allowedMedia(provider, source), allowed, source);
});

test('media rejects arbitrary destinations, redirects, SVG and oversized bodies', async () => {
  let calls = 0;
  const services = testServices({
    fetch: async () => {
      calls++;
      return new Response(null, { status: 302, headers: { Location: 'http://127.0.0.1/private' } });
    },
  });
  for (const source of [
    'http://i.scdn.co/image/a',
    'https://i.scdn.co.evil.test/a',
    'https://user:password@i.scdn.co/a',
    'https://127.0.0.1/a',
  ]) {
    assert.equal(mediaPath(source), null);
    const path = `/media/spotify/${btoa(source).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')}`;
    assert.equal((await handleRequest(request(path), services)).status, 400);
  }
  assert.equal(calls, 0);
  const path = mediaPath('https://i.scdn.co/image/album')!;
  assert.equal((await handleRequest(request(path), services)).status, 502);
  assert.equal(calls, 1);
  for (const response of [
    new Response('<svg/>', { headers: { 'Content-Type': 'image/svg+xml' } }),
    new Response('large', {
      headers: { 'Content-Type': 'image/png', 'Content-Length': String(5 * 1024 * 1024) },
    }),
    new Response(new Uint8Array(4 * 1024 * 1024 + 1), { headers: { 'Content-Type': 'image/png' } }),
  ]) {
    services.fetch = async () => response;
    assert.equal((await handleRequest(request(path), services)).status, 502);
  }
});

test('Steam and Discord payloads retain their fields and serve local artwork', async () => {
  const services = testServices({
    fetch: async (input) => {
      const url = String(input);
      if (url.includes('lanyard'))
        return Response.json({
          success: true,
          data: {
            discord_user: {
              id: '123',
              username: 'test',
              avatar: null,
              avatar_decoration_data: { asset: 'a_1f' },
            },
            discord_status: 'online',
            activities: [],
          },
        });
      if (url.includes('GetPlayerSummaries'))
        return Response.json({
          response: {
            players: [
              {
                personaname: 'test',
                avatarfull: 'https://avatars.steamstatic.com/a.jpg',
                personastate: 1,
              },
            ],
          },
        });
      if (url.includes('GetSteamLevel')) return Response.json({ response: { player_level: 42 } });
      return Response.json({
        response: { games: [{ appid: 1, name: 'Game', playtime_forever: 120 }] },
      });
    },
  });
  const steam = await (await handleRequest(request('/steam'), services)).json();
  assert.equal(steam.level, 42);
  assert.equal(steam.favoriteGame.playtime_hours, 2);
  assert.match(steam.favoriteGame.images.header, /^https:\/\/api.test\/media\/steam\//);
  const discord = await (await handleRequest(request('/api/discord'), services)).json();
  assert.equal(discord.status, 'online');
  assert.match(discord.avatar, /^\/api\/media\/discord\//);
  assert.match(discord.decoration, /^\/api\/media\/discord\//);
});

test('Steam falls back to store appdetails header when CDN artwork returns 404', async () => {
  const hashedHeader =
    'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/4262460/abc/header.jpg';
  const services = testServices({
    fetch: async (input) => {
      const url = String(input);
      if (url.includes('GetPlayerSummaries'))
        return Response.json({
          response: { players: [{ personaname: 'test', personastate: 0 }] },
        });
      if (url.includes('GetSteamLevel')) return Response.json({ response: { player_level: 5 } });
      if (url.includes('GetRecentlyPlayedGames'))
        return Response.json({
          response: {
            games: [{ appid: 4262460, name: 'ROB RUN', playtime_2weeks: 60, playtime_forever: 60 }],
          },
        });
      if (url.includes('GetOwnedGames')) return Response.json({ response: { games: [] } });
      if (url.includes('cdn.cloudflare.steamstatic.com'))
        return new Response('not found', { status: 404 });
      if (url.includes('appdetails'))
        return Response.json({
          '4262460': { success: true, data: { header_image: hashedHeader } },
        });
      return new Response('nope', { status: 404 });
    },
  });
  const steam = await (await handleRequest(request('/steam'), services)).json();
  assert.equal(steam.recentActivity.length, 1);
  assert.equal(steam.recentActivity[0].images.hero, null);
  assert.match(steam.recentActivity[0].images.header, /^https:\/\/api\.test\/media\/steam\//);
});

test('Steam keeps the profile when optional endpoints fail, and fails without a summary', async () => {
  const summary = Response.json({
    response: { players: [{ personaname: 'test', personastate: 1 }] },
  });
  const services = testServices({
    fetch: async (input) => {
      const url = String(input);
      if (url.includes('GetPlayerSummaries')) return summary.clone();
      if (url.includes('GetSteamLevel')) return new Response('nope', { status: 500 });
      if (url.includes('GetRecentlyPlayedGames')) throw new Error('connection reset');
      return Response.json({
        response: { games: [{ appid: 1, name: 'Game', playtime_forever: 120 }] },
      });
    },
  });
  const response = await handleRequest(request('/steam'), services);
  assert.equal(response.status, 200);
  const steam = await response.json();
  assert.equal(steam.displayName, 'test');
  assert.equal(steam.level, 0);
  assert.deepEqual(steam.recentActivity, []);
  assert.equal(steam.favoriteGame.playtime_hours, 2);

  // A missing player summary leaves nothing worth rendering, so it still fails.
  const broken = testServices({
    fetch: async (input) =>
      String(input).includes('GetPlayerSummaries')
        ? new Response('nope', { status: 503 })
        : Response.json({ response: { games: [] } }),
  });
  assert.equal((await handleRequest(request('/steam'), broken)).status, 502);
});

test('presence relay pins subscriptions to the configured user', () => {
  assert.deepEqual(
    JSON.parse(presenceMessage('{"op":2,"d":{"subscribe_to_id":"other"}}', '123')!),
    { op: 2, d: { subscribe_to_id: '123' } },
  );
  assert.equal(presenceMessage('{"op":3}', '123'), '{"op":3}');
  assert.equal(presenceMessage('bad', '123'), null);
});

test('cache failures do not turn a valid upstream image into an outage', async () => {
  const services = testServices({
    fetch: async () => new Response('image', { headers: { 'Content-Type': 'image/png' } }),
    cache: {
      match: async () => {
        throw new Error('cache offline');
      },
      put: async () => {
        throw new Error('cache full');
      },
    },
  });
  const response = await handleRequest(
    request(mediaPath('https://i.scdn.co/image/test')!),
    services,
  );
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'image');
});
