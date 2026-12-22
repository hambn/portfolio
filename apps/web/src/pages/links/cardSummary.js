// cardSummary.js — one short, live line per card, read from the site feed.
//
// The directory shows it under each service's name and a collapsed card shows
// it in its header. Everything here is third-party data: a missing or
// malformed field falls through to null, and the caller shows the handle.
import { useSiteCard } from '../../lib/siteFeed.js';

// The feed entries each card's line is built from.
const SOURCES = {
  dc: ['discord'],
  x: ['x'],
  gh: ['github', 'githubContributions'],
  gl: ['gitlab', 'gitlabContributions'],
  li: ['linkedin'],
  sp: ['spotify'],
  st: ['steam'],
};

const PRESENCE = {
  online: 'online',
  idle: 'idle',
  dnd: 'do not disturb',
  offline: 'offline',
};

const list = (value) => (Array.isArray(value) ? value : []);
const text = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null);

// "1 follower", "42 followers"; null for nothing to count.
function count(value, noun) {
  if (value == null || value === '' || value === 0 || value === '0') return null;
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const shown = typeof value === 'number' ? value.toLocaleString('en-US') : value;
  return `${shown} ${noun}${String(value) === '1' ? '' : 's'}`;
}

function contributions(data) {
  const year = data?.total?.lastYear;
  if (typeof year === 'number') return count(year, 'contribution');
  const sum = list(data?.contributions).reduce((n, day) => n + (Number(day?.count) || 0), 0);
  return count(sum, 'contribution');
}

function discord(data) {
  const status = data?.status || data?.discord_status;
  if (!PRESENCE[status]) return null;
  const doing = list(data.activities).find((activity) => activity?.type !== 4);
  const name = text(doing?.name);
  return { text: name ? `on ${name}` : PRESENCE[status], dot: status };
}

function spotify(data) {
  const current = data?.status?.is_playing ? text(data.status.item?.name) : null;
  if (current) return { text: current, playing: true };
  const last = text(list(data?.recent?.items)[0]?.track?.name);
  return last && { text: `last played ${last}` };
}

function steam(data) {
  const game = data?.currentGame;
  const name = text(typeof game === 'string' ? game : game?.name);
  if (name) return { text: `playing ${name}`, dot: 'online' };
  const games = count(data?.totalGames, 'game');
  return games && { text: games };
}

const plain = (value) => value && { text: value };

const SUMMARY = {
  dc: discord,
  x: (data) => plain(count(data?.followers, 'follower')),
  gh: (data, activity) => plain(contributions(activity) || count(data?.public_repos, 'repo')),
  gl: (data, activity) => plain(contributions(activity)),
  li: (data) => plain(count(data?.followers, 'follower')),
  sp: spotify,
  st: steam,
};

/** `{ text, dot?, playing? }` for a card, or null while there is nothing to say. */
export function summarize(id, ...data) {
  try {
    return SUMMARY[id]?.(...data) || null;
  } catch {
    return null;
  }
}

/** The live line of one card, kept up to date with the site feed. */
export function useCardSummary(id) {
  const [first, second] = SOURCES[id] || [];
  const main = useSiteCard(first);
  const extra = useSiteCard(second);
  return summarize(id, main.data, extra.data);
}
