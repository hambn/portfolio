import type { Services } from '../contracts.js';
import { json, fetchWithTimeout, readJSON } from '../lib/http.js';
import { withCache } from '../lib/cache.js';
import { STEAM_TTL } from '../lib/ttl.js';
import { steamData } from '../lib/schemas.js';

const STEAM_STATUS = [
  'Offline',
  'Online',
  'Busy',
  'Away',
  'Snooze',
  'Looking to Trade',
  'Looking to Play',
];

const STEAM_HEADER_BASE = 'https://cdn.cloudflare.steamstatic.com/steam/apps';

async function probeImage(services: Services, url: string): Promise<boolean> {
  try {
    const res = await fetchWithTimeout(services, url, { method: 'HEAD' });
    await res.body?.cancel();
    if (!res.ok) return false;
    const type = res.headers.get('Content-Type') || '';
    return !/text\/html/i.test(type);
  } catch {
    return false;
  }
}

async function fetchStoreHeader(
  services: Services,
  appid: string | number,
): Promise<string | null> {
  try {
    const url = `https://store.steampowered.com/api/appdetails?appids=${encodeURIComponent(String(appid))}&filters=basic`;
    const res = await fetchWithTimeout(services, url);
    if (!res.ok) {
      await res.body?.cancel();
      return null;
    }
    const body = (await res.json()) as Record<
      string,
      { success?: boolean; data?: { header_image?: unknown } }
    >;
    const header = body?.[String(appid)]?.data?.header_image;
    return typeof header === 'string' && header.startsWith('https://') ? header : null;
  } catch {
    return null;
  }
}

async function resolveGameImages(services: Services, appid: string | number) {
  const base = `${STEAM_HEADER_BASE}/${appid}`;
  const defaultHeader = `${base}/header.jpg`;
  const defaultHero = `${base}/library_hero.jpg`;
  const [hasHeader, hasHero] = await Promise.all([
    probeImage(services, defaultHeader),
    probeImage(services, defaultHero),
  ]);
  const header = hasHeader ? defaultHeader : await fetchStoreHeader(services, appid);
  return {
    header,
    hero: hasHero ? defaultHero : null,
  };
}

async function steamGet(
  services: Services,
  path: string,
  params: Record<string, string | number | boolean>,
  apiKey: string,
) {
  const url = new URL(`https://api.steampowered.com/${path}`);
  url.searchParams.set('key', apiKey);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  // One flaky endpoint must not discard the endpoints that did answer, so
  // failures resolve to null and the caller degrades that section instead.
  try {
    const res = await fetchWithTimeout(services, url);
    if (!res.ok) {
      await res.body?.cancel();
      return null;
    }
    return await readJSON(res, steamData);
  } catch (error) {
    console.warn(
      'Steam endpoint unavailable',
      path,
      error instanceof Error ? error.message : 'unknown',
    );
    return null;
  }
}

export async function handle(request: Request, services: Services) {
  if (!services.config.STEAM_API_KEY || !/^\d+$/.test(services.config.STEAM_ID))
    return json({ error: 'steam_not_configured' }, 503);

  // GET /steam — profile + level + current game + favorite game + recent activity
  return withCache(services, request, async () => {
    const key = services.config.STEAM_API_KEY;
    const steamId = services.config.STEAM_ID;

    const [summaryData, levelData, recentData, ownedData] = await Promise.all([
      steamGet(services, 'ISteamUser/GetPlayerSummaries/v2', { steamids: steamId }, key),
      steamGet(services, 'IPlayerService/GetSteamLevel/v1', { steamid: steamId }, key),
      steamGet(
        services,
        'IPlayerService/GetRecentlyPlayedGames/v1',
        { steamid: steamId, count: 10 },
        key,
      ),
      steamGet(
        services,
        'IPlayerService/GetOwnedGames/v1',
        {
          steamid: steamId,
          include_appinfo: true,
          include_played_free_games: true,
        },
        key,
      ),
    ]);

    const player = summaryData?.response?.players?.[0];
    if (!player) throw new Error('steam_profile_missing');
    const level = levelData?.response?.player_level ?? 0;
    const allGames = ownedData?.response?.games ?? [];
    const recentGames = recentData?.response?.games ?? [];

    const favoriteRaw = [...allGames].sort((a, b) => b.playtime_forever - a.playtime_forever)[0];
    const appIds = [
      ...new Set(
        [player.gameid, favoriteRaw?.appid, ...recentGames.map((g) => g.appid)].filter(
          (id): id is string | number => id != null,
        ),
      ),
    ];
    const imageMap = new Map(
      await Promise.all(
        appIds.map(async (id) => [String(id), await resolveGameImages(services, id)] as const),
      ),
    );
    const imagesFor = (id: string | number) =>
      imageMap.get(String(id)) ?? { header: null, hero: null };

    const currentGame = player.gameid
      ? { appid: player.gameid, name: player.gameextrainfo, images: imagesFor(player.gameid) }
      : null;

    return json(
      {
        displayName: player.personaname,
        profileUrl: player.profileurl,
        avatar: {
          small: player.avatar,
          medium: player.avatarmedium,
          large: player.avatarfull,
        },
        status: STEAM_STATUS[player.personastate] ?? 'Offline',
        level,
        memberSince: player.timecreated
          ? new Date(player.timecreated * 1000).toISOString().slice(0, 10)
          : null,
        totalGames: allGames.length,
        currentGame,
        favoriteGame: favoriteRaw
          ? {
              appid: favoriteRaw.appid,
              name: favoriteRaw.name,
              playtime_hours: +(favoriteRaw.playtime_forever / 60).toFixed(1),
              images: imagesFor(favoriteRaw.appid),
            }
          : null,
        recentActivity: recentGames.map((g) => ({
          appid: g.appid,
          name: g.name,
          playtime_2weeks_hours: +(g.playtime_2weeks / 60).toFixed(1),
          playtime_total_hours: +(g.playtime_forever / 60).toFixed(1),
          images: imagesFor(g.appid),
        })),
      },
      200,
      STEAM_TTL,
    );
  });
}
