import React, { useEffect } from 'react';
import { avatarImage } from '../../lib/api.js';
import { canPrefetch, followRoute, routeHref } from '../../lib/router.js';
import { ensureCards, useSiteCard } from '../../lib/siteFeed.js';
import Icon from '../../components/Icon.jsx';

const AVATAR_SIZE = 72;
const ACTIVE_PRESENCE = new Set(['online', 'idle', 'dnd']);
const STATUS_LABEL = { online: 'online', idle: 'idle', dnd: 'do not disturb' };

const ROUTES = [
  { route: 'projects', label: 'projects', className: 'btn btn-default btn-md' },
  { route: 'blog', label: 'blog', className: 'btn btn-outline btn-md' },
  { route: 'links', label: 'social & contact', arrow: true, className: 'btn btn-ghost btn-md' },
];

function introAvatar(profile) {
  const source =
    profile?.avatarSource ||
    (profile?.handle && `https://avatars.githubusercontent.com/${profile.handle}`);
  return avatarImage(source, AVATAR_SIZE);
}

// Avatar, name, handle, the bio paragraphs and the three route buttons.
export default function Intro({ profile }) {
  // falls back to the one-line bio used for meta/cards
  const paragraphs = profile?.intro?.length ? profile.intro : [profile?.bio].filter(Boolean);
  // Fetch only the presence dot after engagement, not the entire Links feed.
  useEffect(() => {
    if (!canPrefetch() || profile?.discordEnabled === false) return;
    const controller = new AbortController();
    const showPresence = (event) => {
      if (event.target instanceof Element && event.target.closest('a[href]')) return;
      controller.abort();
      ensureCards(['discord']);
    };
    for (const type of ['scroll', 'keydown', 'pointerdown'])
      window.addEventListener(type, showPresence, { signal: controller.signal, passive: true });
    return () => controller.abort();
  }, [profile?.discordEnabled]);
  const discord = useSiteCard('discord');
  const data = discord.status === 'ready' ? discord.data : null;
  const status = data?.status || data?.discord_status;
  const activity = Array.isArray(data?.activities)
    ? data.activities.find((a) => a?.type === 0 || a?.type === 2)?.name
    : null;
  const livePresence = ACTIVE_PRESENCE.has(status) ? status : null;
  const presenceTitle = livePresence
    ? `${STATUS_LABEL[livePresence]}${activity ? ` — ${activity}` : ' on discord'}`
    : '';

  return (
    <React.Fragment>
      <div className="home-hero">
        <div className="home-avatar-wrap">
          {/* fetchPriority high: this is the home page's LCP candidate, and React
              hoists a matching <link rel="preload"> into the prerendered <head>. */}
          <img
            {...introAvatar(profile)}
            alt={profile?.name || ''}
            width={AVATAR_SIZE}
            height={AVATAR_SIZE}
            decoding="async"
            fetchPriority="high"
            className="home-avatar"
          />
          {livePresence && (
            <a
              href={routeHref('links?card=discord')}
              onClick={followRoute('links?card=discord')}
              className={`home-presence is-${livePresence}`}
              title={presenceTitle}
              aria-label={presenceTitle}
            />
          )}
        </div>
        <div>
          <h1 className="home-name">{profile?.name || ''}</h1>
          <p className="home-handle">
            @{profile?.handle || ''}
            {profile?.title && <span className="home-role">{profile.title}</span>}
          </p>
        </div>
      </div>

      <div className="home-intro">
        {paragraphs.map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </div>

      <div className="home-actions">
        {ROUTES.map(({ route, label, arrow, className }) => (
          <a key={route} href={routeHref(route)} onClick={followRoute(route)} className={className}>
            {label}
            {arrow && <Icon name="arrow-right" className="icon-nudge" />}
          </a>
        ))}
      </div>
    </React.Fragment>
  );
}
