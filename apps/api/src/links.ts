import type { Services } from './contracts.js';
import type { Handler } from './routes.js';
import { withCache } from './lib/cache.js';
import { json } from './lib/http.js';
import { DISCORD_TTL, MINUTE, PROFILE_TTL, PROJECTS_RESPONSE_TTL, STEAM_TTL } from './lib/ttl.js';
import { handle as spotify, library as spotifyLibrary } from './providers/spotify.js';
import { handle as steam } from './providers/steam.js';
import { handle as discord } from './providers/discord.js';
import { handle as linkedin } from './providers/linkedin.js';
import { handle as x } from './providers/x.js';
import { handle as telegram } from './providers/telegram.js';
import { handle as gitlab } from './providers/gitlab.js';
import { handle as github } from './providers/github.js';
import { handle as projects } from './providers/projects.js';

// One request that answers everything the site shows from the API: every card
// on the links page and the projects page's listing. Each page selects the
// entries it needs (`/site`; `/links` is the same handler,
// kept for pages cached before the rename). Each entry delegates
// to the provider handler that already serves its single-card route, so
// per-card caches, TTLs, cooldowns and snapshot rules are exactly the ones
// those routes use — a batch call warms the same cache entries and never
// duplicates provider logic. Deliberately does not include '/links' itself.
//
// `seedTtl` is how long a client may hold this card, and it is the authority
// rather than the sub-response's Cache-Control: a zone-level Browser Cache TTL
// rewrites the header on cached responses (Discord came back as 14400 instead
// of 60), and a card must never be advertised as fresher than its own refresh
// cadence. The header still applies when it is shorter — a cached entry part
// way through its life reports the remainder. Snapshot routes answer no-store
// but rotate hourly, so their seed is an hour. Spotify's playback is live: 0.
const cards: Record<string, { path: string; handler: Handler; seedTtl: number }> = {
  discord: { path: '/discord', handler: discord, seedTtl: DISCORD_TTL },
  telegram: { path: '/telegram', handler: telegram, seedTtl: PROFILE_TTL },
  x: { path: '/x', handler: x, seedTtl: PROFILE_TTL },
  github: { path: '/github', handler: github, seedTtl: PROFILE_TTL },
  githubContributions: { path: '/github/contributions', handler: github, seedTtl: PROFILE_TTL },
  gitlab: { path: '/gitlab', handler: gitlab, seedTtl: PROFILE_TTL },
  gitlabContributions: { path: '/gitlab/contributions', handler: gitlab, seedTtl: PROFILE_TTL },
  linkedin: { path: '/linkedin', handler: linkedin, seedTtl: PROFILE_TTL },
  spotify: { path: '/spotify', handler: spotify, seedTtl: 0 },
  steam: { path: '/steam', handler: steam, seedTtl: STEAM_TTL },
  projects: { path: '/projects', handler: projects, seedTtl: PROJECTS_RESPONSE_TTL },
};

interface Card {
  maxAge: number;
  data?: unknown;
  error?: string;
  retryable?: boolean;
}

function errorCode(body: unknown, status: number): string {
  const code = (body as { error?: unknown })?.error;
  return typeof code === 'string' ? code : `http_${status}`;
}

async function loadCard(
  key: string,
  request: Request,
  services: Services,
  libraryOnly: boolean,
): Promise<Card> {
  const { path, handler, seedTtl } =
    key === 'spotify' && libraryOnly
      ? { path: '/spotify', handler: spotifyLibrary, seedTtl: MINUTE }
      : cards[key];
  try {
    // The sub-path carries no username: every provider defaults to the account
    // it is configured for, so a batch cannot be steered at another account.
    const url = new URL(path, request.url);
    const response = await handler(new Request(url, { headers: request.headers }), services);
    const body = await response.text();
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(body);
    } catch {
      /* A non-JSON card body is reported as an error below. */
    }
    if (response.status !== 200 || parsed == null) {
      const error = response.ok ? 'invalid_response' : errorCode(parsed, response.status);
      const retryable =
        (response.status >= 500 || response.status === 408 || response.ok) &&
        !error.endsWith('_not_configured');
      return { maxAge: 0, error, retryable };
    }
    const maxAge = Number(
      /max-age=(\d+)/.exec(response.headers.get('Cache-Control') || '')?.[1] || 0,
    );
    return { maxAge: maxAge ? Math.min(maxAge, seedTtl) : seedTtl, data: parsed };
  } catch (error) {
    // One unhealthy provider degrades its own card, never the whole page.
    console.warn('Batch card failed', key, error instanceof Error ? error.message : 'unknown');
    return { maxAge: 0, error: 'upstream_unavailable' };
  }
}

function selection(url: URL): string[] {
  const list = (name: string) =>
    (url.searchParams.get(name) || '')
      .split(',')
      .map((value) => value.trim())
      .filter((value) => Object.hasOwn(cards, value));
  // Each key once: a repeated key would run its handler, and that handler's
  // upstream requests, once per repeat.
  const include = [...new Set(list('include'))];
  const exclude = new Set(list('exclude'));
  const keys = include.length ? include : Object.keys(cards);
  return keys.filter((key) => !exclude.has(key));
}

// A slow provider must not hold every healthy card until the client times out.
// Let unfinished handlers fill their own caches for the targeted retry.
async function collect(keys: string[], request: Request, services: Services, libraryOnly: boolean) {
  const results = new Map<string, Card>();
  const all = Promise.all(
    keys.map(async (key) => {
      const card = await loadCard(key, request, services, libraryOnly);
      results.set(key, card);
    }),
  );
  if (libraryOnly && keys.length > 1) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, 4000);
    });
    try {
      await Promise.race([all, deadline]);
      if (results.size < keys.length) services.background(all);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  } else await all;
  return keys.map((key): [string, Card] => [
    key,
    results.get(key) ?? { maxAge: 0, error: 'provider_timeout' },
  ]);
}

export async function handle(request: Request, services: Services): Promise<Response> {
  const url = new URL(request.url);
  const keys = selection(url);
  const libraryOnly = url.searchParams.get('spotify') === 'library';
  const canCache = keys.length > 0 && (libraryOnly || !keys.includes('spotify'));
  const build = async () => {
    const results = await collect(keys, request, services, libraryOnly);
    const ttl = canCache ? Math.min(MINUTE, ...results.map(([, card]) => card.maxAge)) : 0;
    return json({ generatedAt: services.now(), cards: Object.fromEntries(results) }, 200, ttl);
  };
  // withCache deliberately drops query parameters. Key by the normalized
  // selection, not the raw URL: a Discord-only response is not a full feed.
  const cachePath = `/site/batch/${[...keys].sort().join(',')}`;
  return canCache ? withCache(services, request, build, cachePath) : build();
}
