import { mediaUrl } from '../../../lib/api.js';
import { EXTERNAL } from '../../../lib/external.js';
import '../link-fonts.css';
import './DiscordCard.css';
// Uses the API profile endpoint and its live presence relay, and Lanyard
// itself when the API is not configured or cannot be reached.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useCollapsed } from '../../../hooks/useCollapsed.js';
import { useCardSource } from '../../../hooks/useCardSource.js';
import { useCopy } from '../../../hooks/useCopy.js';
import { useArtTint } from '../../../hooks/useArtTint.js';
import { useOnScreenClock } from '../../../hooks/useOnScreenClock.js';
import Icon from '../../../components/Icon.jsx';
import { useCardFeed } from '../LinksFeed.jsx';
import { reportListening } from '../spotify/listening.js';
import { useLanyardPresence } from './useLanyardPresence.js';
import { CardBody, CardHeader } from '../CardFrame.jsx';
import { collapsedKey } from '../cardJump.js';
import { BRAND_ICON } from '../brandIcons.js';

// The dot's colour for each status is in DiscordCard.css (.dc-status-<status>).
const STATUS_LABEL = {
  online: 'online',
  idle: 'idle',
  dnd: 'do not disturb',
  offline: 'offline',
};

function DcIcon({ size = 16, color = 'var(--dc-blurple)' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill={color}
      width={size}
      height={size}
      aria-hidden="true"
      className="dc-icon"
    >
      <path d={BRAND_ICON.dc} />
    </svg>
  );
}

function ActivityIcon({ size = 13 }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M7.5 7.5h9a3 3 0 0 1 2.9 2.25l1 3.75a3 3 0 0 1-5.8 1.5l-.4-1.5H9.8l-.4 1.5a3 3 0 0 1-5.8-1.5l1-3.75A3 3 0 0 1 7.5 7.5Z" />
      <path d="M8 10.5v3M6.5 12h3M16 11.5h.01M18 13h.01" />
    </svg>
  );
}

const ACTIVITY_LABEL = {
  0: 'Playing',
  1: 'Streaming',
  2: 'Listening to',
  3: 'Watching',
  5: 'Competing in',
};

function activityImageSrc(activity) {
  if (!activity?.assets?.large_image) return null;
  const image = activity.assets.large_image;
  if (image.startsWith('spotify:')) return mediaUrl(`https://i.scdn.co/image/${image.slice(8)}`);
  if (image.startsWith('mp:')) return mediaUrl(`https://media.discordapp.net/${image.slice(3)}`);
  return activity.application_id
    ? mediaUrl(`https://cdn.discordapp.com/app-assets/${activity.application_id}/${image}.png`)
    : null;
}

function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return null;
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function activityTiming(start, end, now) {
  const elapsed = Math.max(0, now - start);
  const total = end > start ? end - start : null;
  return {
    elapsed: formatDuration(total ? Math.min(elapsed, total) : elapsed),
    total: total ? formatDuration(total) : null,
    progress: total ? Math.min(1, elapsed / total) : null,
  };
}

// The running time of one activity, ticking on its own so that the rest of the
// card is not rendered again every second.
function ActivityTime({ timestamps, title }) {
  const ref = useRef(null);
  const now = useOnScreenClock(ref, Date.now);
  const start = Number(timestamps?.start);
  if (!(start > 0)) return null;
  const { elapsed, total, progress } = activityTiming(start, Number(timestamps.end), now || start);
  if (!total)
    return (
      <div className="dc-activity-game-time" ref={ref}>
        <ActivityIcon />
        <span>{elapsed}</span>
      </div>
    );
  return (
    <div className="dc-activity-timing" ref={ref}>
      <span>{elapsed}</span>
      <span
        className="dc-activity-progress"
        role="progressbar"
        aria-label={`${title} progress`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress * 100)}
      >
        <span style={{ transform: `scaleX(${progress})` }} />
      </span>
      <span>{total}</span>
    </div>
  );
}

// Every Discord id starts with the moment its account was made.
const DISCORD_EPOCH = 1420070400000;
const memberSince = (id) =>
  new Date(Number(BigInt(id) >> 22n) + DISCORD_EPOCH).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });

// The name to add as a friend; pressing it copies it, as it does in Discord.
function Username({ name }) {
  const [copied, copy] = useCopy(name);
  return (
    <button
      type="button"
      className="dc-username"
      onClick={copy}
      title="Copy username"
      aria-label={`Copy username ${name}`}
    >
      {name}
      <Icon name={copied ? 'check' : 'copy'} />
      <span className="sr-only" aria-live="polite">
        {copied ? 'Copied' : ''}
      </span>
    </button>
  );
}

function ActivityArtwork({ src, alt, isGame }) {
  const [failedSrc, setFailedSrc] = useState(null);
  return (
    <div className={`dc-activity-art${!src || failedSrc === src ? ' is-broken' : ''}`}>
      {src && (
        <img
          src={src}
          alt={alt || ''}
          loading="lazy"
          decoding="async"
          onError={() => setFailedSrc(src)}
        />
      )}
      <span className="dc-activity-art-fallback">
        {isGame ? <ActivityIcon size={28} /> : <DcIcon size={27} color="currentColor" />}
      </span>
    </div>
  );
}

// Discord on a desktop can be doing several things at once. Rather than let the
// card grow with each one, and the card beside it with it, they stand side by
// side at the height of one: swiped on a phone, picked by the dots elsewhere.
function Activities({ count, children }) {
  const track = useRef(null);
  const [current, setCurrent] = useState(0);
  const slideAt = (index) => track.current?.children[index];
  const onScroll = () => {
    const el = track.current;
    const step = slideAt(1) ? slideAt(1).offsetLeft - slideAt(0).offsetLeft : 0;
    if (step) setCurrent(Math.round(el.scrollLeft / step));
  };
  const show = (index) => {
    const el = track.current;
    const slide = slideAt(index);
    if (!el || !slide) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ left: slide.offsetLeft, behavior: still ? 'auto' : 'smooth' });
  };
  const shown = Math.min(current, count - 1);
  return (
    <section className="dc-activities" aria-label="Current activity">
      <div
        className="dc-activity-track"
        ref={track}
        onScroll={count > 1 ? onScroll : undefined}
        tabIndex={count > 1 ? 0 : undefined}
        aria-roledescription={count > 1 ? 'carousel' : undefined}
      >
        {children}
      </div>
      {count > 1 && (
        <div className="dc-activity-dots">
          {Array.from({ length: count }, (_, index) => (
            <button
              key={index}
              type="button"
              className="dc-activity-dot"
              aria-label={`Activity ${index + 1} of ${count}`}
              aria-current={index === shown || undefined}
              onClick={() => show(index)}
            />
          ))}
        </div>
      )}
    </section>
  );
}

// Lanyard's own REST answer, for when the API is not configured or is down.
// It arrives in the same shape as a socket frame, which the card already reads.
const lanyardDirect = (userId) => async (signal) => {
  const response = await fetch(`https://api.lanyard.rest/v1/users/${encodeURIComponent(userId)}`, {
    signal,
  });
  if (!response.ok) throw new Error(`lanyard ${response.status}`);
  return (await response.json())?.data ?? null;
};
const hasUser = (data) => Boolean(data?.username || data?.discord_user?.username);

export const DiscordCard = React.memo(function DiscordCard({ userId, apiEndpoint }) {
  const [collapsed] = useCollapsed(collapsedKey('dc'));
  const lanyardData = useLanyardPresence(userId, !collapsed, Boolean(apiEndpoint));
  const listening = lanyardData && (lanyardData.spotify?.track_id || '');
  useEffect(() => {
    if (listening != null) reportListening(listening);
  }, [listening]);
  const direct = useMemo(() => (userId ? lanyardDirect(userId) : null), [userId]);
  // While the socket is delivering presence, polling would only repeat it; a
  // dropped socket clears lanyardData and polling picks up again at once.
  const { data: apiData, loading } = useCardSource({
    api: apiEndpoint || null,
    seed: useCardFeed('discord'),
    direct,
    enabled: !collapsed && !lanyardData,
    intervalMs: 60000,
    valid: hasUser,
  });

  // Lanyard is the live source when its WebSocket is connected. Keep the
  // polled API as a fallback for the first paint and reconnect gaps. The two
  // shapes differ, so map them to one display model below.
  const raw = lanyardData || apiData;
  const flat = !!raw?.username && !raw?.discord_user;
  const status = raw ? (flat ? raw.status : raw.discord_status) || 'offline' : 'unknown';
  const user = flat ? raw : raw?.discord_user;
  const displayName =
    (flat ? raw.displayName || raw.username : user?.global_name || user?.username) || null;
  const handle = (flat ? raw.username : user?.username) || null;
  const avatarSource = flat
    ? raw.avatar || null
    : user?.avatar && user?.id
      ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${user.avatar.startsWith('a_') ? 'gif' : 'webp'}?size=128`
      : null;
  const avatarUrl = mediaUrl(avatarSource);
  // What Discord does for a profile with no banner of its own.
  const tint = useArtTint(avatarUrl);
  const activities = raw?.activities || [];
  const customStatus = activities.find((activity) => activity.type === 4);
  const liveActivities = activities.filter((activity) => activity.type !== 4);
  const profileUrl = `https://discord.com/users/${userId}`;

  return (
    <div className="dc-card link-card" style={tint ? { '--dc-theme': tint } : undefined}>
      <CardHeader id="dc" label="Discord" href={profileUrl} />

      <CardBody id="dc" collapsed={collapsed}>
        <div className="dc-banner" />
        <div className="dc-profile">
          <div className="dc-avatar-wrap">
            {avatarUrl ? (
              <img
                className="dc-avatar"
                src={avatarUrl}
                alt={displayName || handle || 'Discord'}
                width={80}
                height={80}
                decoding="async"
                fetchPriority="high"
              />
            ) : (
              <div className="dc-avatar dc-avatar-fallback">
                <DcIcon size={34} color="white" />
              </div>
            )}
            <span
              className={`dc-status dc-status-${status}`}
              role="img"
              aria-label={STATUS_LABEL[status] || 'Presence unavailable'}
            />
          </div>
          {customStatus?.state && (
            <div className="dc-custom-status">
              <span className="dc-custom-text">
                {customStatus.emoji?.name && !customStatus.emoji.id && (
                  <span className="dc-custom-emoji">{customStatus.emoji.name}</span>
                )}
                {customStatus.state}
              </span>
            </div>
          )}
          <div className={`dc-display-name${displayName ? '' : ' dc-empty'}`}>
            {displayName || '—'}
          </div>
          <div className="dc-handle">
            {handle && <Username name={handle} />}
            <span className="dc-presence">
              {STATUS_LABEL[status] || (loading ? 'connecting…' : 'presence unavailable')}
            </span>
          </div>
        </div>

        {liveActivities.length === 0 && raw && (
          <p className="dc-idle">Nothing going on right now.</p>
        )}
        {liveActivities.length > 0 && (
          <Activities count={liveActivities.length}>
            {liveActivities.map((activity, index) => {
              const imageSrc = activityImageSrc(activity);
              const isSpotify = activity.type === 2 && activity.name === 'Spotify';
              const title =
                (activity.type === 0 ? activity.name : activity.details || activity.name) ||
                'Activity';
              const trackId = activity.sync_id || raw?.spotify?.track_id;
              const label = ACTIVITY_LABEL[activity.type] || 'Activity';
              const heading =
                activity.type === 2 && activity.name ? `${label} ${activity.name}` : label;

              return (
                <article
                  className="dc-activity"
                  key={activity.id || `${activity.name}-${index}`}
                  aria-label={
                    liveActivities.length > 1
                      ? `${index + 1} of ${liveActivities.length}`
                      : undefined
                  }
                >
                  <div className="dc-activity-heading">
                    <span className="dc-activity-label">
                      {heading}
                      {isSpotify && (
                        <svg
                          width="12"
                          height="12"
                          viewBox="0 0 24 24"
                          fill="currentColor"
                          aria-label="Spotify"
                          role="img"
                        >
                          <circle cx="12" cy="12" r="12" />
                          <path
                            d="M6 9c4-1 8-.5 12 1M7 12c3-1 7-.5 10 1M8 15c3-.7 5-.3 8 .7"
                            fill="none"
                            stroke="var(--dc-activity-bg)"
                            strokeWidth="1.7"
                            strokeLinecap="round"
                          />
                        </svg>
                      )}
                    </span>
                    {isSpotify && trackId && (
                      <a
                        className="dc-activity-link"
                        href={`https://open.spotify.com/track/${encodeURIComponent(trackId)}`}
                        {...EXTERNAL}
                        aria-label={`Listen to ${title} on Spotify`}
                        title="Listen on Spotify"
                      >
                        <svg
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          aria-hidden="true"
                        >
                          <path d="M14 3h7v7M21 3 10 14M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5" />
                        </svg>
                      </a>
                    )}
                  </div>

                  <div className="dc-activity-content">
                    <ActivityArtwork src={imageSrc} alt="" isGame={activity.type === 0} />
                    <div className="dc-activity-copy">
                      <div className="dc-activity-title" title={title}>
                        {title}
                      </div>
                      {activity.type === 0 && activity.details && (
                        <div className="dc-activity-state" title={activity.details}>
                          {activity.details}
                        </div>
                      )}
                      {activity.state && <div className="dc-activity-state">{activity.state}</div>}
                      {activity.type !== 0 && activity.details && activity.name && !isSpotify && (
                        <div className="dc-activity-source">{activity.name}</div>
                      )}
                      <ActivityTime timestamps={activity.timestamps} title={title} />
                    </div>
                  </div>
                </article>
              );
            })}
          </Activities>
        )}

        <dl className="dc-since">
          <dt>Member since</dt>
          <dd>{memberSince(userId)}</dd>
        </dl>

        <div className="dc-foot">
          <a
            href={profileUrl}
            {...EXTERNAL}
            className="dc-open-btn"
            aria-label="View profile on Discord"
          >
            View profile
          </a>
        </div>
      </CardBody>
    </div>
  );
});
