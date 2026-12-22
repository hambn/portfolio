import { mediaUrl } from '../../../lib/api.js';
import { EXTERNAL } from '../../../lib/external.js';
// DM Sans stands in for Steam's own Motiva Sans.
import '../link-fonts.css';
import './SteamCard.css';
import React, { useRef, useState } from 'react';
import { useCollapsed } from '../../../hooks/useCollapsed.js';
import { useOnScreen } from '../../../hooks/useOnScreen.js';
import { usePolledJSON } from '../../../hooks/usePolledJSON.js';
import { useCardFeed } from '../LinksFeed.jsx';
import { CardBody, CardHeader } from '../CardFrame.jsx';
import { collapsedKey } from '../cardJump.js';
import LazyImage from '../../../components/LazyImage.jsx';
import { BRAND_ICON } from '../brandIcons.js';

// The real pixel size of every header.jpg. CSS still decides how big it is
// drawn: the attributes only hand the browser an aspect ratio up front, so
// lazily-loaded art doesn't reflow the card when it arrives.
const HEADER_W = 460;
const HEADER_H = 215;

const storeUrl = (appid) => `https://store.steampowered.com/app/${appid}`;

// Colours come from SteamCard.css: blue by default, the surrounding text
// colour inside the header and the profile button.
function StIcon({ size = 16 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className="st-icon">
      <path d={BRAND_ICON.st} />
    </svg>
  );
}

function formatHours(hours) {
  if (hours == null) return null;
  const n = parseFloat(hours);
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k hrs`;
  if (n < 1) return `${Math.round(n * 60)} min`;
  return `${n % 1 === 0 ? n : n.toFixed(1)} hrs`;
}

// "12.5 hrs past 2 weeks" across every recent game, or null when Steam sent no
// two-week figures at all.
function recentTotal(games) {
  if (!games.some((game) => game.playtime_2weeks_hours != null)) return null;
  const hours = games.reduce((sum, game) => sum + (Number(game.playtime_2weeks_hours) || 0), 0);
  return `${formatHours(hours)} past 2 weeks`;
}

function StGameRow({ game }) {
  const total = game.playtime_total_hours ?? game.playtime_hours;
  const [failed, setFailed] = useState(false);
  return (
    <a href={storeUrl(game.appid)} {...EXTERNAL} className="st-game-row">
      {game.images?.header && !failed ? (
        <LazyImage
          src={mediaUrl(game.images.header)}
          alt={game.name}
          width={HEADER_W}
          height={HEADER_H}
          className="st-game-art"
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="st-game-art-empty">
          <StIcon />
        </div>
      )}
      <div className="st-game-info">
        <div className="st-game-name">{game.name}</div>
        <div className="st-game-times">
          {game.playtime_2weeks_hours != null && (
            <span className="st-game-recent">
              {formatHours(game.playtime_2weeks_hours)} past 2 weeks
            </span>
          )}
          {total != null && <span className="st-game-total">{formatHours(total)} on record</span>}
        </div>
      </div>
    </a>
  );
}

function StSection({ title, detail, children }) {
  return (
    <div className="st-showcase">
      <div className="st-section-label">
        <span>{title}</span>
        {detail && <span className="st-section-detail">{detail}</span>}
      </div>
      {children}
    </div>
  );
}

// Steam's own "Favorite Game" box: the game's capsule, its name, and the hours
// as one big figure.
function StFavorite({ game }) {
  const hours = game.playtime_hours ?? game.playtime_total_hours;
  const [failed, setFailed] = useState(false);
  return (
    <a href={storeUrl(game.appid)} {...EXTERNAL} className="st-favorite">
      {game.images?.header && !failed && (
        <LazyImage
          className="st-favorite-art"
          src={mediaUrl(game.images.header)}
          alt=""
          width={HEADER_W}
          height={HEADER_H}
          onError={() => setFailed(true)}
        />
      )}
      <span className="st-favorite-body">
        <span className="st-favorite-name">{game.name}</span>
        {hours != null && (
          <span className="st-favorite-hours">
            <span className="st-hours-value">
              {Number(hours).toLocaleString('en-US', { maximumFractionDigits: 1 })}
            </span>{' '}
            hours played
          </span>
        )}
      </span>
    </a>
  );
}

// The ring around a level takes the colour Steam gives that ten.
const LEVEL_RING = [
  '#9b9b9b',
  '#c02942',
  '#d95b43',
  '#fecc23',
  '#467a3c',
  '#4e8ddb',
  '#7652c9',
  '#c252c9',
  '#8f4a6d',
  '#997c52',
];
const levelRing = (level) => LEVEL_RING[Math.floor((level % 100) / 10)] || LEVEL_RING[0];

// The picture behind the profile, as Steam puts one behind its own: the game
// being played, or the favourite.
function StBackdrop({ src }) {
  const [failed, setFailed] = useState(null);
  if (!src || src === failed) return null;
  return (
    <LazyImage
      className="st-backdrop"
      src={src}
      alt=""
      aria-hidden="true"
      onError={() => setFailed(src)}
    />
  );
}

function presence(data) {
  if (data.currentGame) return { status: 'ingame', label: 'Currently In-Game' };
  const state = data.status || 'Offline';
  return {
    status: state.toLowerCase() === 'offline' ? 'offline' : 'online',
    label: `Currently ${state}`,
  };
}

// Avatar, name and level.
function StProfile({ data, profileUrl }) {
  return (
    <div className="st-profile">
      {data.avatar?.large ? (
        <a
          href={profileUrl}
          {...EXTERNAL}
          className="st-avatar-link"
          aria-label={`${data.displayName}’s avatar on Steam`}
        >
          <LazyImage
            src={mediaUrl(data.avatar.large)}
            alt=""
            width={112}
            height={112}
            className="st-avatar"
          />
        </a>
      ) : (
        <div className="st-avatar st-avatar-empty">
          <StIcon size={28} />
        </div>
      )}

      <div className="st-profile-main">
        {/* Named for the service as well as the person, so it reads apart
            from the other cards' profile links that carry the same handle. */}
        <a
          href={profileUrl}
          {...EXTERNAL}
          className="st-name"
          aria-label={`${data.displayName} on Steam`}
        >
          {data.displayName}
        </a>
        {data.memberSince && (
          <span className="st-member-since">
            Member since {new Date(data.memberSince).getFullYear()}
          </span>
        )}
      </div>

      <div className="st-profile-side">
        {data.level != null && (
          <span className="st-level">
            Level{' '}
            <span className="st-level-badge" style={{ borderColor: levelRing(data.level) }}>
              {data.level}
            </span>
          </span>
        )}
        {/* The label has to contain the visible "View profile" text —
            a voice-control user says what they can see. */}
        <a
          href={profileUrl}
          {...EXTERNAL}
          aria-label="View profile on Steam"
          className="st-open-btn"
        >
          View profile
        </a>
      </div>
    </div>
  );
}

// The column Steam keeps on the right: what they are doing, then the counts.
// Steam sends either the full game or, when it knows nothing more, its name.
function StAside({ data, profileUrl }) {
  const { status, label } = presence(data);
  const game = typeof data.currentGame === 'string' ? { name: data.currentGame } : data.currentGame;
  return (
    <div className="st-aside" data-status={status}>
      <div className="st-now">
        <div className="st-now-label">{label}</div>
        {game &&
          (game.appid ? (
            <a href={storeUrl(game.appid)} {...EXTERNAL} className="st-now-game">
              {game.images?.header && (
                <LazyImage
                  src={mediaUrl(game.images.header)}
                  alt=""
                  width={HEADER_W}
                  height={HEADER_H}
                  className="st-now-art"
                />
              )}
              <span>{game.name}</span>
            </a>
          ) : (
            <span className="st-now-game">{game.name}</span>
          ))}
      </div>
      {data.totalGames != null && (
        <a href={`${profileUrl.replace(/\/$/, '')}/games/`} {...EXTERNAL} className="st-count">
          Games <span>{data.totalGames}</span>
        </a>
      )}
    </div>
  );
}

// The card when no API endpoint is configured: one link to the profile.
function StSimpleCard({ href, handle }) {
  return (
    <a href={href} {...EXTERNAL} className="st-simple">
      <StIcon size={20} />
      <div>
        <div className="st-simple-name">steam</div>
        <div className="st-simple-handle">@{handle}</div>
      </div>
      <span className="st-simple-open">open →</span>
    </a>
  );
}

// What is being played changes over minutes, not seconds.
const POLL_MS = 120000;

export const SteamCard = React.memo(function SteamCard({ handle, url, apiEndpoint }) {
  const [data, setData] = useState(null);
  const [collapsed] = useCollapsed(collapsedKey('st'));
  const profileUrl =
    data?.profileUrl ||
    url ||
    (handle ? `https://steamcommunity.com/id/${handle}/` : 'https://steamcommunity.com');
  const cardRef = useRef(null);
  const onScreen = useOnScreen(cardRef, '200px');
  const { error } = usePolledJSON(
    collapsed ? null : apiEndpoint,
    POLL_MS,
    setData,
    useCardFeed('steam'),
    !onScreen,
  );

  if (!apiEndpoint) return <StSimpleCard href={profileUrl} handle={handle} />;

  return (
    <div className="st-card link-card" ref={cardRef}>
      <CardHeader id="st" label="Steam" href={profileUrl} />

      <CardBody id="st" collapsed={collapsed}>
        {!data && (
          <p className={`st-status${!error ? ' is-pending' : ''}`} role="status">
            {error ? 'Profile unavailable. You can still open Steam.' : 'Loading profile…'}
          </p>
        )}
        {data && (
          <div className="st-page">
            <StBackdrop
              src={mediaUrl(data.currentGame?.images?.hero || data.favoriteGame?.images?.hero)}
            />
            <StProfile data={data} profileUrl={profileUrl} />
            <div className="st-columns">
              <StAside data={data} profileUrl={profileUrl} />
              <div className="st-sections">
                {data.favoriteGame && (
                  <StSection title="Favorite Game">
                    <StFavorite game={data.favoriteGame} />
                  </StSection>
                )}
                {data.recentActivity?.length > 0 && (
                  <StSection title="Recent Activity" detail={recentTotal(data.recentActivity)}>
                    <div className="st-recent">
                      {data.recentActivity.map((game, i) => (
                        <StGameRow key={game.appid || i} game={game} />
                      ))}
                    </div>
                  </StSection>
                )}
              </div>
            </div>
          </div>
        )}
      </CardBody>
    </div>
  );
});
