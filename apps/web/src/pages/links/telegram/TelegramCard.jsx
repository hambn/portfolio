import { apiUrl } from '../../../lib/api.js';
import '../link-fonts.css';
import './TelegramCard.css';
import React, { useRef, useState } from 'react';
import { useCollapsed } from '../../../hooks/useCollapsed.js';
import { usePolledJSON } from '../../../hooks/usePolledJSON.js';
import { useCardFeed } from '../LinksFeed.jsx';
import { CardBody, CardHeader } from '../CardFrame.jsx';
import { collapsedKey } from '../cardJump.js';
import LazyImage from '../../../components/LazyImage.jsx';
import { telegramUsername } from '@portfolio/shared/telegram';
import { BRAND_ICON } from '../brandIcons.js';
import { EXTERNAL } from '../../../lib/external.js';
import { useCopy } from '../../../hooks/useCopy.js';

const TG_ICON = BRAND_ICON.tg;

export const TelegramCard = React.memo(function TelegramCard({
  username,
  handle,
  url,
  apiEndpoint,
}) {
  const configuredUsername = telegramUsername(url || username || handle);
  return (
    <TelegramProfile
      key={configuredUsername}
      username={configuredUsername}
      apiEndpoint={apiEndpoint}
    />
  );
});

// The message bar under a chat. What is written goes along to Telegram, which
// opens the chat with it already typed; nothing is sent from here.
function Composer({ href, name }) {
  const [text, setText] = useState('');
  const field = useRef(null);
  const message = text.trim();
  const submit = (event) => {
    event.preventDefault();
    if (!message) {
      field.current?.focus();
      return;
    }
    window.open(`${href}?text=${encodeURIComponent(message)}`, '_blank', 'noopener');
  };
  return (
    <form className="tg-composer" onSubmit={submit}>
      <input
        ref={field}
        type="text"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="Message"
        aria-label={`Message to ${name} on Telegram`}
        maxLength={1000}
        autoComplete="off"
        enterKeyHint="send"
      />
      <button
        type="submit"
        className={message ? 'is-ready' : undefined}
        title="Write it in Telegram"
        aria-label="Write it in Telegram"
      >
        <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true">
          <path d="m3 20.5 18.5-8.5L3 3.5v6.6L15 12 3 13.9z" />
        </svg>
      </button>
    </form>
  );
}

function Username({ username }) {
  const [copied, copy] = useCopy(`@${username}`);
  return (
    <button type="button" className="tg-username" onClick={copy} title="Copy username">
      <span aria-live="polite">{copied ? 'Username copied' : `@${username}`}</span>
    </button>
  );
}

function TelegramProfile({ username, apiEndpoint }) {
  const [profile, setProfile] = useState(null);
  const [failedPhoto, setFailedPhoto] = useState(null);
  const [collapsed] = useCollapsed(collapsedKey('tg'));
  const href = username ? `https://t.me/${username}` : 'https://telegram.org';
  const endpoint = new URL(
    apiEndpoint || apiUrl('/telegram'),
    globalThis.location?.origin || 'https://hgh.dev',
  );
  endpoint.searchParams.set('username', username || '');
  const { loading, error } = usePolledJSON(
    username && !collapsed ? endpoint.href : null,
    3600000,
    (data) => {
      if (data?.username === username) setProfile(data);
    },
    useCardFeed('telegram'),
  );
  const name = profile?.name || (username ? `@${username}` : 'Telegram');
  const photo = profile?.photo ? new URL(profile.photo, endpoint).href : null;

  return (
    <section className="tg-card link-card" aria-label="Telegram profile">
      <CardHeader id="tg" label="Telegram" href={href} />
      <CardBody id="tg" collapsed={collapsed}>
        <div className="tg-wallpaper">
          <div className="tg-profile" aria-busy={loading && !profile}>
            {photo && photo !== failedPhoto ? (
              <LazyImage
                className="tg-avatar"
                src={photo}
                alt=""
                width="92"
                height="92"
                onError={() => setFailedPhoto(photo)}
              />
            ) : (
              <div className="tg-avatar tg-avatar-fallback" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="44" height="44" fill="currentColor">
                  <path d={TG_ICON} />
                </svg>
              </div>
            )}
            <h2 className="tg-name" dir="auto">
              {name}
            </h2>
            {username && <Username username={username} />}
            {profile?.description && (
              <p className="tg-description" dir="auto">
                {profile.description}
              </p>
            )}
            <a className="tg-message" href={href} {...EXTERNAL}>
              Send message
            </a>
            {!profile && (loading || error) && (
              <p className="tg-status" role="status">
                {loading ? 'Loading profile…' : 'Profile unavailable. You can still open Telegram.'}
              </p>
            )}
          </div>
        </div>
        {username && <Composer href={href} name={name} />}
      </CardBody>
    </section>
  );
}
