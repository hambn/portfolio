import type { Services } from '../contracts.js';
import { json, fetchWithTimeout, readJSON } from '../lib/http.js';
import { withCache } from '../lib/cache.js';
import { DISCORD_TTL, MEDIA_TTL, PROFILE_TTL } from '../lib/ttl.js';
import { lanyardData } from '../lib/schemas.js';
import { fetchMedia } from '../media/handler.js';
import { decorationUrl } from '@portfolio/shared/discord';

async function lanyard(services: Services) {
  const response = await fetchWithTimeout(
    services,
    `https://api.lanyard.rest/v1/users/${services.config.DISCORD_ID}`,
  );
  return readJSON(response, lanyardData);
}

const avatarUrl = ({ id, avatar }: { id: string; avatar: string | null }) =>
  avatar
    ? `https://cdn.discordapp.com/avatars/${id}/${avatar}.${avatar.startsWith('a_') ? 'gif' : 'webp'}?size=128`
    : `https://cdn.discordapp.com/embed/avatars/${(BigInt(id) >> 22n) % 6n}.png`;

export async function handle(request: Request, services: Services) {
  const { pathname } = new URL(request.url);
  if (!/^\d+$/.test(services.config.DISCORD_ID))
    return json({ error: 'discord_not_configured' }, 503);
  if (pathname === '/discord/avatar') {
    // proxied through our own domain + edge cache, so the browser never hits discordapp.com
    return withCache(services, request, async () => {
      const { success, data } = await lanyard(services);
      if (!success || !data) return json({ error: 'discord_unavailable' }, 502);

      const image = await fetchMedia(services, 'discord', avatarUrl(data.discord_user));
      if (image.ok) {
        image.headers.set(
          'Cache-Control',
          `public, max-age=${MEDIA_TTL}, stale-while-revalidate=86400`,
        );
        image.headers.set(
          'CDN-Cache-Control',
          `public, max-age=${PROFILE_TTL}, stale-while-revalidate=86400`,
        );
      }
      return image;
    });
  }

  return withCache(services, request, async () => {
    const { success, data } = await lanyard(services);

    // An error status, so it is neither cached nor batched into /site as a
    // healthy card.
    if (!success || !data) return json({ error: 'lanyard_failed' }, 502);

    const user = data.discord_user;

    // Addressed by its own hash rather than as /discord/avatar, so a new picture
    // shows at once instead of when a browser's copy of the old one runs out.
    return json(
      {
        username: user.username,
        displayName: user.global_name ?? user.username,
        id: user.id,
        avatar: avatarUrl(user),
        decoration: decorationUrl(user.avatar_decoration_data?.asset),
        status: data.discord_status,
        activities: data.activities,
      },
      200,
      DISCORD_TTL,
    );
  });
}
