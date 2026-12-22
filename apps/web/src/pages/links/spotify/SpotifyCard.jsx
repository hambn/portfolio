import React, { useId, useRef, useState } from 'react';
// DM Sans, declared latin-only — the same file DiscordCard pulls in.
import '../link-fonts.css';
import './SpotifyCard.css';
import { pickImage } from '../../../lib/api.js';
import { useCollapsed } from '../../../hooks/useCollapsed.js';
import { useOnScreen } from '../../../hooks/useOnScreen.js';
import { useOnScreenClock } from '../../../hooks/useOnScreenClock.js';
import { useArtTint } from '../../../hooks/useArtTint.js';
import { useSpotifyPlayback } from './useSpotifyPlayback.js';
import { useCardFeed } from '../LinksFeed.jsx';
import { CardBody, CardHeader } from '../CardFrame.jsx';
import { collapsedKey } from '../cardJump.js';
import LazyImage from '../../../components/LazyImage.jsx';
import { BRAND_ICON } from '../brandIcons.js';
import { EXTERNAL } from '../../../lib/external.js';

const SP_PATH = BRAND_ICON.sp;

const TABS = [
  { id: 'recent', label: 'Recently played' },
  { id: 'tracks', label: 'Top tracks' },
  { id: 'artists', label: 'Top artists' },
  { id: 'playlists', label: 'Playlists' },
];
function SpIcon({ size = 24 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d={SP_PATH} />
    </svg>
  );
}
function ExternalIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M15 3h6v6M10 14 21 3M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5" />
    </svg>
  );
}
function ExternalLink({ href, children, ...props }) {
  return (
    <a href={href || 'https://open.spotify.com'} {...EXTERNAL} {...props}>
      {children}
    </a>
  );
}
function formatTime(ms = 0) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
function timeAgo(iso) {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (!Number.isFinite(minutes)) return '';
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  return `${Math.floor(minutes / 1440)}d ago`;
}
// `size` is the widest this artwork is ever drawn (see the .sp-art rules and
// their responsive overrides); pickImage turns it into the closest rendition
// Spotify offers rather than always taking the 640px one.
function Artwork({ images, className = '', name = '', size = 44 }) {
  const url = pickImage(images, size);
  const [failed, setFailed] = useState(null);
  return url && url !== failed ? (
    <LazyImage
      className={`sp-art ${className}`}
      src={url}
      alt={name}
      width={size}
      height={size}
      onError={() => setFailed(url)}
    />
  ) : (
    <span className={`sp-art sp-art-placeholder ${className}`} aria-hidden="true">
      ♫
    </span>
  );
}
// Memoized: Artists and Collection only change with the data. TrackList is left
// alone so its "3m ago" labels keep up with each poll.
const Artists = React.memo(function Artists({ artists }) {
  return (
    <span className="sp-artists">
      {artists?.map((artist, i) => (
        <React.Fragment key={artist.id || i}>
          {i > 0 && ', '}
          <ExternalLink href={artist.external_urls?.spotify}>{artist.name}</ExternalLink>
        </React.Fragment>
      ))}
    </span>
  );
});
function Equalizer() {
  return (
    <span className="sp-equalizer" aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}
const PlayIcon = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M7.05 3.6a.7.7 0 0 1 1.05-.6l14.24 8.39a.7.7 0 0 1 0 1.21L8.1 21a.7.7 0 0 1-1.05-.6z" />
  </svg>
);
const albumUrl = (album) =>
  album?.external_urls?.spotify ||
  (album?.id ? `https://open.spotify.com/album/${album.id}` : undefined);

// `playingId` is the track on now: its row turns green, as in Spotify.
function TrackList({ items, playingId, recent = false }) {
  if (!items?.length)
    return (
      <p className="sp-empty">No {recent ? 'recent listening activity' : 'top tracks'} yet.</p>
    );
  return (
    <div className="sp-track-list">
      {items.slice(0, 5).map((entry, i) => {
        const track = recent ? entry.track : entry;
        if (!track) return null;
        const playing = Boolean(playingId) && track.id === playingId;
        return (
          <div className={`sp-track-row${playing ? ' is-playing' : ''}`} key={`${track.id}-${i}`}>
            <span className="sp-track-rank">
              {playing ? <Equalizer /> : <span className="sp-track-number">{i + 1}</span>}
              {!playing && <PlayIcon size={14} />}
            </span>
            <ExternalLink
              href={track.external_urls?.spotify}
              aria-label={`Open ${track.name} on Spotify`}
            >
              <Artwork images={track.album?.images} />
            </ExternalLink>
            <div className="sp-track-copy">
              <ExternalLink className="sp-track-title" href={track.external_urls?.spotify}>
                {track.name}
              </ExternalLink>
              <Artists artists={track.artists} />
            </div>
            {track.album?.name && (
              <ExternalLink className="sp-track-album" href={albumUrl(track.album)}>
                {track.album.name}
              </ExternalLink>
            )}
            {recent && <span className="sp-track-ago">{timeAgo(entry.played_at)}</span>}
            <span className="sp-track-duration">{formatTime(track.duration_ms)}</span>
          </div>
        );
      })}
    </div>
  );
}
const Collection = React.memo(function Collection({ items, artists = false }) {
  if (!items?.length)
    return <p className="sp-empty">No {artists ? 'top artists' : 'public playlists'} yet.</p>;
  return (
    <div className="sp-collection">
      {items.map((item) => (
        <ExternalLink
          className={`sp-tile ${artists ? 'sp-tile-artist' : ''}`}
          key={item.id}
          href={item.external_urls?.spotify}
        >
          {/* tiles are fluid (.sp-tile .sp-art is width:100%), so ask for the
              largest rendition rather than a fixed slot width */}
          <Artwork images={item.images} size={320} />
          <span className="sp-tile-title">{item.name}</span>
          <span className="sp-tile-subtitle">
            {artists
              ? 'Artist'
              : item.tracks?.total != null
                ? `${item.tracks.total} tracks`
                : 'Playlist'}
          </span>
        </ExternalLink>
      ))}
    </div>
  );
});
// Ticks on its own, so the track's running time never renders the card around it.
function Timeline({ readProgress, duration }) {
  const ref = useRef(null);
  const elapsed = Math.min(useOnScreenClock(ref, readProgress), duration);
  return (
    <div className="sp-timeline" ref={ref}>
      <span>{formatTime(elapsed)}</span>
      <div
        className="sp-progress"
        role="progressbar"
        aria-label="Track progress"
        aria-valuemin={0}
        aria-valuemax={duration}
        aria-valuenow={Math.round(elapsed)}
        aria-valuetext={`${formatTime(elapsed)} of ${formatTime(duration)}`}
      >
        <span style={{ transform: `scaleX(${elapsed / duration})` }} />
      </div>
      <span>{formatTime(duration)}</span>
    </div>
  );
}
function NowPlaying({ item, readProgress, playing, context, playlist }) {
  const duration = item.duration_ms || 0;
  const tint = useArtTint(pickImage(item.album?.images, 32));
  const playlistUrl =
    playlist?.url || (context?.type === 'playlist' && context.external_urls?.spotify);
  return (
    <section
      className="sp-player"
      style={tint ? { '--sp-tint': tint } : undefined}
      aria-label={playing ? 'Now playing' : 'Last played'}
    >
      <div className="sp-player-heading">
        {playing ? <Equalizer /> : <SpIcon size={16} />}
        <span>{playing ? 'Now playing' : 'Last played'}</span>
      </div>
      <div className="sp-player-track">
        <ExternalLink
          href={item.album?.external_urls?.spotify}
          aria-label={`Open ${item.album?.name || item.name} on Spotify`}
        >
          <Artwork images={item.album?.images} className="sp-player-art" size={144} />
        </ExternalLink>
        <div className="sp-player-copy">
          <ExternalLink className="sp-player-title" href={item.external_urls?.spotify}>
            {item.name}
          </ExternalLink>
          <Artists artists={item.artists} />
          {item.album?.name && (
            <ExternalLink className="sp-player-album" href={albumUrl(item.album)}>
              {item.album.name}
            </ExternalLink>
          )}
        </div>
        <ExternalLink
          className="sp-listen"
          href={item.external_urls?.spotify}
          title="Listen on Spotify"
          aria-label={`Listen to ${item.name} on Spotify`}
        >
          <PlayIcon size={22} />
        </ExternalLink>
      </div>
      {playing && duration > 0 && <Timeline readProgress={readProgress} duration={duration} />}
      {playlistUrl && (
        <ExternalLink className="sp-context" href={playlistUrl}>
          <Artwork images={playlist?.images} size={64} />
          <span className="sp-context-copy">
            <span className="sp-context-label">
              <SpIcon size={12} />
              Playing from playlist
            </span>
            <span className="sp-context-name">{playlist?.name || 'View playlist'}</span>
            {playlist?.totalTracks != null && (
              <span className="sp-context-meta">
                {playlist.totalTracks.toLocaleString()} tracks
              </span>
            )}
          </span>
          <span className="sp-context-arrow">
            <ExternalIcon />
          </span>
        </ExternalLink>
      )}
    </section>
  );
}
export function SpotifySimpleCard({ userId }) {
  return (
    <ExternalLink className="sp-simple-card" href={`https://open.spotify.com/user/${userId}`}>
      <SpIcon size={32} />
      <span>
        <strong>Spotify</strong>
        <span className="sp-simple-handle">@{userId}</span>
      </span>
      <span className="sp-simple-open">Open profile ↗</span>
    </ExternalLink>
  );
}
export const SpotifyCard = React.memo(function SpotifyCard({ userId, apiEndpoint }) {
  const [collapsed] = useCollapsed(collapsedKey('sp'));
  // A collapsed card polls nothing; the last response stays put for re-expand.
  const cardRef = useRef(null);
  const { data, readProgress, loading, error } = useSpotifyPlayback(
    collapsed ? null : apiEndpoint,
    useCardFeed('spotify'),
    useOnScreen(cardRef, '200px'),
  );
  const [tab, setTab] = useState('recent');
  const id = useId();
  const profile = data?.profile;
  const profileTint = useArtTint(pickImage(profile?.images, 32));
  const status = data?.status;
  const playing = Boolean(status?.is_playing && status?.item);
  const playingId = playing ? status.item.id : null;
  const item = status?.item || data?.recent?.items?.[0]?.track;
  const href =
    profile?.external_urls?.spotify ||
    (userId ? `https://open.spotify.com/user/${userId}` : 'https://open.spotify.com');
  function onTabKey(event, index) {
    let next;
    if (event.key === 'ArrowRight') next = (index + 1) % TABS.length;
    if (event.key === 'ArrowLeft') next = (index + TABS.length - 1) % TABS.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = TABS.length - 1;
    if (next === undefined) return;
    event.preventDefault();
    setTab(TABS[next].id);
    event.currentTarget.parentElement.children[next].focus();
  }
  return (
    <article className="sp-card link-card" ref={cardRef} aria-label="Spotify listening activity">
      <CardHeader id="sp" label="Spotify" href={href} />
      <CardBody id="sp" collapsed={collapsed}>
        {profile && (
          <section
            className="sp-profile"
            style={profileTint ? { '--sp-tint': profileTint } : undefined}
          >
            <ExternalLink href={href} aria-label="Open Spotify profile">
              <Artwork className="sp-avatar" images={profile.images} size={128} />
            </ExternalLink>
            <div className="sp-profile-copy">
              <span className="sp-eyebrow">Profile</span>
              <ExternalLink
                className="sp-profile-name"
                href={href}
                aria-label={`${profile.display_name || userId} on Spotify`}
              >
                {profile.display_name || userId}
              </ExternalLink>
              <div className="sp-profile-meta">
                {data?.playlists?.length > 0 && (
                  <span>{data.playlists.length} public playlists</span>
                )}
                {profile.followers?.total != null && (
                  <span>{profile.followers.total.toLocaleString('en-US')} followers</span>
                )}
              </div>
            </div>
            <ExternalLink
              className="sp-profile-open"
              href={href}
              aria-label="View profile on Spotify"
            >
              View profile <ExternalIcon />
            </ExternalLink>
          </section>
        )}
        {!data && (
          <div className={`sp-empty${!error ? ' is-pending' : ''}`} role="status">
            {error
              ? 'Listening activity is unavailable right now.'
              : loading
                ? 'Loading listening activity…'
                : 'No listening activity yet.'}
          </div>
        )}
        {data && (
          <>
            {item ? (
              <NowPlaying
                key={item.id || item.uri}
                item={item}
                readProgress={readProgress}
                playing={playing}
                context={playing ? status?.context : null}
                playlist={playing ? status?.contextPlaylist : null}
              />
            ) : (
              <p className="sp-empty">Not playing anything right now.</p>
            )}
            <div className="sp-library">
              <div className="sp-tabs" role="tablist" aria-label="Listening history">
                {TABS.map((entry, index) => (
                  <button
                    key={entry.id}
                    id={`${id}-${entry.id}`}
                    role="tab"
                    aria-selected={tab === entry.id}
                    aria-controls={`${id}-panel`}
                    tabIndex={tab === entry.id ? 0 : -1}
                    onClick={() => setTab(entry.id)}
                    onKeyDown={(event) => onTabKey(event, index)}
                  >
                    {entry.label}
                  </button>
                ))}
              </div>
              <section
                className="sp-tab-panel"
                role="tabpanel"
                id={`${id}-panel`}
                aria-labelledby={`${id}-${tab}`}
                tabIndex={0}
              >
                {tab === 'recent' && (
                  <TrackList items={data.recent?.items} playingId={playingId} recent />
                )}
                {tab === 'tracks' && (
                  <TrackList items={data.topTracks?.items} playingId={playingId} />
                )}
                {tab === 'artists' && <Collection items={data.topArtists?.items} artists />}
                {tab === 'playlists' && <Collection items={data.playlists} />}
              </section>
            </div>
          </>
        )}
      </CardBody>
    </article>
  );
});
