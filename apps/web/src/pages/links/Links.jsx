// Links.jsx — social cards page.
// Each card and its styles live in their own folder; config comes from
// content/links/links.json (no hardcoded IDs/handles here).
import '../../components/card/cards.css';
import './link-cards.css';
import './link-fonts.css';
import React, { useEffect, useMemo } from 'react';
import { apiUrl } from '../../lib/api.js';
import { EXTERNAL } from '../../lib/external.js';
import { writeCollapsed } from '../../lib/cardState.js';
import { buildLinkServices, findLinkService } from '../../lib/linksDirectory.js';
import { buildVCard, downloadVCard } from '../../lib/vcard.js';
import { useContent } from '../../hooks/useContent.js';
import NotFound from '../../components/NotFound.jsx';
import ErrorState from '../../components/ErrorState.jsx';
import ErrorBoundary from '../../components/ErrorBoundary.jsx';
import Icon from '../../components/Icon.jsx';
import { CardHandle } from './CardFrame.jsx';
import JumpBar from './JumpBar.jsx';
import { collapsedKey, pulseCard } from './cardJump.js';
import { LinksFeed } from './LinksFeed.jsx';
import { EmailCard } from './email/EmailCard.jsx';
import { DiscordCard } from './discord/DiscordCard.jsx';
import { TelegramCard } from './telegram/TelegramCard.jsx';
import { XCard } from './x/XCard.jsx';
import { GitHubCard } from './github/GitHubCard.jsx';
import { GitLabCard } from './gitlab/GitLabCard.jsx';
import { LinkedInCard } from './linkedin/LinkedInCard.jsx';
import { SpotifyCard, SpotifySimpleCard } from './spotify/SpotifyCard.jsx';
import { SteamCard } from './steam/SteamCard.jsx';

// How long a deep-linked card is held in place while the page fills in.
const DEEP_LINK_HOLD_MS = 6000;

// The page's cards, in order. The ones with a `column` stand in two columns where
// there is room, split so that both come out about as tall with every card at its
// own height: a short one (X) goes above a tall one (LinkedIn), not beside it.
function cardList(config, profile) {
  const handles = new Map(
    buildLinkServices(config, profile).map((service) => [service.cardId, service.handle]),
  );
  const cards = [
    config.email && {
      id: 'email',
      slug: 'email',
      label: 'Email',
      node: <EmailCard address={config.email.address} />,
    },
    config.discord && {
      id: 'dc',
      slug: 'discord',
      label: 'Discord',
      column: 0,
      node: <DiscordCard {...config.discord} />,
    },
    config.telegram && {
      id: 'tg',
      slug: 'telegram',
      label: 'Telegram',
      column: 0,
      node: (
        <TelegramCard
          username={config.telegram.username}
          handle={config.telegram.handle}
          url={config.telegram.url}
          apiEndpoint={config.telegram.apiEndpoint || apiUrl('/telegram')}
        />
      ),
    },
    config.x && {
      id: 'x',
      slug: 'x',
      label: 'X',
      column: 1,
      node: <XCard handle={config.x.handle} url={config.x.url} />,
    },
    config.linkedin && {
      id: 'li',
      slug: 'linkedin',
      label: 'LinkedIn',
      column: 1,
      node: <LinkedInCard handle={config.linkedin.handle} url={config.linkedin.url} />,
    },
    config.github && {
      id: 'gh',
      slug: 'github',
      label: 'GitHub',
      node: (
        <GitHubCard
          username={config.github.username}
          url={config.github.url}
          api={Boolean(config.github.apiEndpoint)}
        />
      ),
    },
    config.gitlab && {
      id: 'gl',
      slug: 'gitlab',
      label: 'GitLab',
      node: (
        <GitLabCard
          username={config.gitlab.username}
          url={config.gitlab.url}
          api={Boolean(config.gitlab.apiEndpoint)}
        />
      ),
    },
    config.spotify?.userId && {
      id: 'sp',
      slug: 'spotify',
      label: 'Spotify',
      node: config.spotify.apiEndpoint ? (
        <SpotifyCard userId={config.spotify.userId} apiEndpoint={config.spotify.apiEndpoint} />
      ) : (
        <SpotifySimpleCard userId={config.spotify.userId} />
      ),
    },
    config.steam && {
      id: 'st',
      slug: 'steam',
      label: 'Steam',
      node: (
        <SteamCard
          handle={config.steam.handle}
          url={config.steam.url}
          apiEndpoint={config.steam.apiEndpoint}
        />
      ),
    },
  ].filter(Boolean);
  return cards.map((card) => ({ ...card, handle: handles.get(card.id) || '' }));
}

// The cards as they are laid out: one to a row, except for a run of cards with a
// `column`, which becomes a list of columns.
function cardRows(cards) {
  const rows = [];
  for (const card of cards) {
    if (card.column == null) {
      rows.push(card);
      continue;
    }
    if (!Array.isArray(rows.at(-1))) rows.push([]);
    const columns = rows.at(-1);
    (columns[card.column] ??= []).push(card);
  }
  return rows.map((row) => (Array.isArray(row) ? row.filter(Boolean) : row));
}

// Cards render provider data this site does not control; a field in an unexpected
// shape hides that one card instead of the whole page.
function CardItem({ card }) {
  return (
    <div id={`card-${card.id}`} className="links-item" data-svc={card.id}>
      <CardHandle.Provider value={card.handle}>
        <ErrorBoundary>{card.node}</ErrorBoundary>
      </CardHandle.Provider>
    </div>
  );
}

// The whole page as one contact for an address book.
function SaveContact({ config, profile }) {
  const save = () => {
    const card = buildVCard({
      profile: profile || {},
      links: config,
      services: buildLinkServices(config, profile || {}),
      site: window.location.origin,
    });
    downloadVCard(card, `${profile?.handle || 'contact'}.vcf`);
  };
  return (
    <button type="button" className="links-action" onClick={save}>
      <Icon name="contact" />
      save contact
    </button>
  );
}

export default function Links({ route }) {
  const { data: config, error, retry } = useContent('links');
  const { data: profile } = useContent('profile');
  const cards = useMemo(() => (config ? cardList(config, profile) : []), [config, profile]);
  const rows = useMemo(() => cardRows(cards), [cards]);
  const serviceSlug = (route || '').split('/')[1] || '';
  const focusedService = useMemo(
    () => (config && serviceSlug ? findLinkService(config, serviceSlug, profile) : null),
    [config, serviceSlug, profile],
  );

  // Deep-link support: `/links/<service>/`, `/links/?card=discord`, or `/links/#card-dc`.
  useEffect(() => {
    if (!cards.length) return undefined;
    const param = new URLSearchParams(window.location.search).get('card')?.toLowerCase() || '';
    const hash = window.location.hash.replace(/^#card-/, '').toLowerCase();
    const target =
      cards.find((c) => c.slug === serviceSlug) ||
      cards.find((c) => c.slug === param || c.id === param) ||
      cards.find((c) => c.id === hash || c.slug === hash);
    if (!target) return undefined;
    writeCollapsed(collapsedKey(target.id), false);
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 'auto'
      : 'smooth';
    // The cards above the target fill in as their data arrives, pushing it
    // thousands of pixels back down the page. Until the visitor takes over
    // (or a few seconds pass), bring it back each time the list grows.
    const list = document.querySelector('.links-list');
    let el = null;
    let first = true;
    const observer =
      list && typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (first) first = false;
            else el?.scrollIntoView({ behavior, block: 'start' });
          })
        : null;
    const release = () => observer?.disconnect();
    const inputs = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
    inputs.forEach((type) => window.addEventListener(type, release, { passive: true }));
    const timer = window.setTimeout(release, DEEP_LINK_HOLD_MS);
    const frame = window.requestAnimationFrame(() => {
      el = document.getElementById(`card-${target.id}`);
      if (!el) return;
      el.scrollIntoView({ behavior, block: 'start' });
      pulseCard(el);
      observer?.observe(list);
    });
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      inputs.forEach((type) => window.removeEventListener(type, release));
      release();
    };
  }, [cards, serviceSlug]);

  if (error)
    return (
      <main className="links-page">
        <h1 className="page-title">links</h1>
        <ErrorState message="failed to load links." onRetry={retry} />
      </main>
    );

  if (!config)
    return (
      <main className="links-page">
        <h1 className="page-title">links</h1>
        <p className="page-sub">loading...</p>
      </main>
    );

  if (serviceSlug && !focusedService)
    return <NotFound route={route} names={cards.map((card) => card.slug)} />;

  return (
    <main className="links-page">
      <div className="links-head">
        <div className="links-head-top">
          <div>
            <h1 className="page-title">links</h1>
            <p className="page-sub">find me around the web</p>
          </div>
          <SaveContact config={config} profile={profile} />
        </div>

        {focusedService && (
          <div className="links-redirect-banner" style={{ '--svc-accent': focusedService.accent }}>
            <div className="links-redirect-copy">
              <span className="links-redirect-badge">/links/{focusedService.slug}</span>
              <span>
                {focusedService.label} · {focusedService.handle}
              </span>
            </div>
            <a
              className="links-redirect-btn"
              href={focusedService.url}
              {...(focusedService.url.startsWith('mailto:') ? {} : EXTERNAL)}
            >
              open {focusedService.label.toLowerCase()}
              <Icon name="arrow-up-right" />
            </a>
          </div>
        )}
      </div>

      {/* One request seeds the bar and every card; see LinksFeed.jsx. */}
      <LinksFeed config={config}>
        <JumpBar cards={cards} />
        <div className="links-list">
          {rows.map((row) =>
            Array.isArray(row) ? (
              <div key={row[0][0].id} className="links-columns">
                {row.map((column) => (
                  <div key={column[0].id} className="links-column">
                    {column.map((card) => (
                      <CardItem key={card.id} card={card} />
                    ))}
                  </div>
                ))}
              </div>
            ) : (
              <CardItem key={row.id} card={row} />
            ),
          )}
        </div>
      </LinksFeed>
    </main>
  );
}
