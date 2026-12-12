import type { Services } from '../contracts.js';
import { withCache } from '../lib/cache.js';
import { MINUTE } from '../lib/ttl.js';
import { json, fetchWithTimeout, readJSON, CORS } from '../lib/http.js';
import { spotifyData, spotifyPlaylistData, tokenData } from '../lib/schemas.js';

type SpotifyToken = { access_token: string } | { error: string; status: number };

// Spotify rotates the refresh token on use. Requests that arrive together share
// one refresh (per Node process, per Worker isolate) instead of each spending
// the same refresh token and racing to store its replacement.
const refreshes = new Map<string, Promise<SpotifyToken>>();

async function getSpotifyToken(services: Services): Promise<SpotifyToken> {
  const cached = await services.state.get('access_token');
  if (cached) return { access_token: cached };

  const refreshToken =
    (await services.state.get('refresh_token')) ?? services.config.SPOTIFY_REFRESH_TOKEN;
  if (!refreshToken || !services.config.SPOTIFY_CLIENT_ID)
    return { error: 'spotify_not_configured', status: 503 };

  let pending = refreshes.get(refreshToken);
  if (!pending) {
    pending = refreshAccessToken(services, refreshToken).finally(() =>
      refreshes.delete(refreshToken),
    );
    refreshes.set(refreshToken, pending);
  }
  return pending;
}

async function refreshAccessToken(services: Services, refreshToken: string): Promise<SpotifyToken> {
  const res = await fetchWithTimeout(services, 'https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: services.config.SPOTIFY_CLIENT_ID,
    }),
  });
  const data = await readJSON(res, tokenData);
  if (data.error || !data.access_token) {
    // Spotify's error body stays in the log; the public response names no detail.
    console.warn('Spotify token refresh refused', JSON.stringify(data.error ?? 'no token'));
    return { error: 'spotify_unauthorized', status: 401 };
  }
  // Once Spotify has rotated the token, the old one may stop working. A failed
  // write cannot be retried later, so it is logged loudly and this request is
  // still answered with the access token it already has.
  if (data.refresh_token) {
    try {
      await services.state.put('refresh_token', data.refresh_token);
    } catch (error) {
      console.error(
        'Spotify rotated refresh token could not be stored; re-authentication may be needed',
        error instanceof Error ? error.message : 'unknown',
      );
    }
  }
  try {
    await services.state.put('access_token', data.access_token, { expirationTtl: 3300 });
  } catch (error) {
    console.warn('Spotify access token not cached', error instanceof Error ? error.message : '');
  }
  return { access_token: data.access_token };
}

async function spotifyGet(services: Services, path: string, accessToken: string | undefined) {
  try {
    const res = await fetchWithTimeout(
      services,
      `https://api.spotify.com/v1${path}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
      10000,
    );
    if (res.status === 204) return { data: null, status: res.status };
    // A refusal's body is JSON too ({ error: { status, message } }); it is not
    // the profile or the track list the caller asked for.
    if (!res.ok) {
      await res.body?.cancel();
      return { data: null, status: res.status, error: 'spotify_refused' };
    }

    try {
      const data = await readJSON(
        res,
        path.startsWith('/playlists/') ? spotifyPlaylistData : spotifyData,
      );
      return { data, status: res.status };
    } catch (error) {
      // Spotify occasionally answers a single endpoint with an empty or
      // non-JSON body (for example while rate limiting). Keep the other
      // library requests usable instead of failing the whole aggregate call.
      return {
        data: null,
        status: res.status,
        error: error instanceof Error ? error.message : 'invalid_response',
      };
    }
  } catch (error) {
    return {
      data: null,
      status: 0,
      error: error instanceof Error ? error.message : 'request_failed',
    };
  }
}

// Spotify attaches ~185-country availability lists to every track and album.
// The background batch also omits unused metadata, pagination and descriptions.
const libraryFields = new Set([
  'libraryOnly',
  'profile',
  'display_name',
  'followers',
  'total',
  'topTracks',
  'topArtists',
  'recent',
  'playlists',
  'items',
  'track',
  'tracks',
  'artists',
  'album',
  'played_at',
  'duration_ms',
  'external_urls',
  'spotify',
  'id',
  'name',
  'uri',
  'images',
  'url',
  'width',
  'height',
]);
function compact(value: unknown, libraryOnly: boolean): unknown {
  if (Array.isArray(value)) return value.map((item) => compact(item, libraryOnly));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === 'available_markets' || (libraryOnly && !libraryFields.has(k))) continue;
      out[k] = compact(v, libraryOnly);
    }
    return out;
  }
  return value;
}

export async function handle(request: Request, services: Services) {
  // Playback is intentionally uncached and independent of slower library requests.
  if (new URL(request.url).searchParams.get('playback') === '1') {
    const token = await getSpotifyToken(services);
    if ('error' in token) return json({ error: token.error }, token.status);
    const response = await fetchWithTimeout(
      services,
      'https://api.spotify.com/v1/me/player/currently-playing',
      {
        headers: { Authorization: `Bearer ${token.access_token}` },
      },
    );
    const headers: Record<string, string> = {
      ...CORS,
      'Content-Type': 'application/json',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
      'Access-Control-Expose-Headers': 'Retry-After',
    };
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 401) await services.state.delete('access_token');
      const retryAfter = response.headers.get('Retry-After');
      if (retryAfter) headers['Retry-After'] = retryAfter;
      return new Response(JSON.stringify({ error: 'Spotify playback unavailable' }), {
        status: response.status,
        headers,
      });
    }
    const status =
      response.status === 204
        ? { is_playing: false, item: null }
        : await readJSON(response, spotifyData);
    return new Response(JSON.stringify({ status, playbackOnly: true }), { headers });
  }

  return aggregate(services, false);
}

// A visit can warm the library without asking Spotify what is playing or
// putting live playback into the shared edge cache. The full endpoint and
// playback-only polls remain no-store.
export function library(request: Request, services: Services) {
  return withCache(services, request, () => aggregate(services, true), '/spotify/library');
}

async function aggregate(services: Services, libraryOnly: boolean) {
  const token = await getSpotifyToken(services);
  if ('error' in token) return json({ error: token.error }, token.status);

  const endpointResults = await Promise.all(
    [
      ['status', '/me/player/currently-playing'] as const,
      ['profile', '/me'] as const,
      ['topTracks', '/me/top/tracks?time_range=medium_term&limit=10'] as const,
      ['topArtists', '/me/top/artists?time_range=medium_term&limit=10'] as const,
      ['recent', '/me/player/recently-played?limit=10'] as const,
      ['playlists', '/me/playlists?limit=50'] as const,
    ]
      .filter(([name]) => !libraryOnly || name !== 'status')
      .map(async ([name, path]) => ({
        name,
        result: await spotifyGet(services, path, token.access_token),
      })),
  );

  const unauthorized = endpointResults.find(({ result }) => result.status === 401);
  if (unauthorized) {
    await services.state.delete('access_token');
    return json({ error: 'spotify_unauthorized' }, 401);
  }

  for (const { name, result } of endpointResults) {
    if (result.error || ![200, 204].includes(result.status)) {
      console.warn('Spotify endpoint unavailable', name, result.status || 'network');
    }
  }

  const values = Object.fromEntries(
    endpointResults.map(({ name, result }) => [name, result.data]),
  ) as Record<string, Awaited<ReturnType<typeof spotifyGet>>['data']>;
  const { status, profile, topTracks, topArtists, recent, playlists } = values;

  if (libraryOnly && !profile && !topTracks && !topArtists && !recent && !playlists)
    return json({ error: 'spotify_unavailable' }, 503);

  // Fetch context playlist details if currently playing from one
  const contextId =
    status?.context?.type === 'playlist' && typeof status.context.uri === 'string'
      ? status.context.uri.split(':').pop()
      : null;

  const contextRaw = contextId
    ? (
        await spotifyGet(
          services,
          `/playlists/${encodeURIComponent(contextId)}?fields=id,name,images,external_urls,tracks(total),items(total)`,
          token.access_token,
        )
      ).data
    : null;

  const contextPlaylist = contextRaw
    ? {
        id: contextRaw.id,
        name: contextRaw.name,
        images: contextRaw.images,
        url: contextRaw.external_urls?.spotify,
        totalTracks: contextRaw.tracks?.total ?? 0,
      }
    : null;

  return json(
    compact(
      {
        ...(libraryOnly
          ? { libraryOnly: true }
          : { status: { ...(status ?? { playing: false }), contextPlaylist } }),
        // /me also answers with the account's country, plan and content settings.
        // The card shows none of them, so only what it does show is passed on.
        profile: profile && {
          id: profile.id,
          display_name: profile.display_name,
          images: profile.images,
          followers: profile.followers,
          external_urls: profile.external_urls,
        },
        topTracks: libraryOnly ? { items: topTracks?.items?.slice(0, 6) } : topTracks,
        topArtists,
        recent: libraryOnly ? { items: recent?.items?.slice(0, 6) } : recent,
        playlists: playlists?.items?.filter((p) => p.owner?.id === profile?.id && p.public) ?? [],
      },
      libraryOnly,
    ),
    200,
    libraryOnly ? MINUTE : 0,
  );
}
