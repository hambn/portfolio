import { useSyncExternalStore } from 'react';
import { apiUrl } from './api.js';
import { storage } from './storage.js';
import { PortfolioData } from './data.js';

// Long enough for a cold API, short enough that a card with a source of its own
// (GitHub, GitLab, Discord, the projects listing) is not kept waiting on a dead one.
const TIMEOUT_MS = 8000;
const MAX_ATTEMPTS = 3;
const TOTAL_BUDGET_MS = 15_000;
const RETRY_HOLD_MS = 60_000;
const STALE_MS = 24 * 60 * 60 * 1000;
// A saved profile can fill a card while the network catches up. Never invent
// a live presence, playback state, or current project list from stale data.
const PROFILES = new Set([
  'telegram',
  'x',
  'linkedin',
  'github',
  'gitlab',
  'githubContributions',
  'gitlabContributions',
]);

// Links config key -> the batch entries that card reads. A card absent from
// links.json is never requested.
const CARD_KEYS = {
  discord: ['discord'],
  telegram: ['telegram'],
  x: ['x'],
  github: ['github', 'githubContributions'],
  gitlab: ['gitlab', 'gitlabContributions'],
  linkedin: ['linkedin'],
  steam: ['steam'],
};
// Cards that can ask their provider themselves. Without an `apiEndpoint` in
// links.json they do exactly that and the API is never asked for them.
const DIRECT_CAPABLE = new Set(['github', 'gitlab']);

/** The batch entries the configured link cards read. */
export function ensureLinkCards(config) {
  const keys = Object.entries(CARD_KEYS).flatMap(([key, cards]) => {
    if (!config?.[key]) return [];
    if (DIRECT_CAPABLE.has(key) && !config[key].apiEndpoint) return [];
    return cards;
  });
  if (config?.spotify?.userId && config.spotify.apiEndpoint) keys.push('spotify');
  // The Spotify library is cacheable; playback stays live and on demand.
  ensureCards([...keys, 'projects']);
}

function canWarmFeed() {
  const connection = navigator.connection;
  return !connection?.saveData && !/^(slow-2g|2g)$/.test(connection?.effectiveType);
}

// If Projects is the entry page, include it in the same batch rather than
// sending a projects-only request just before the background warm-up.
export function ensureProjects() {
  if (typeof window === 'undefined') return;
  const links = PortfolioData.peek('links');
  if (links && canWarmFeed()) ensureLinkCards(links);
  else ensureCards(['projects']);
}

// Recover an interrupted visit in one batch rather than letting each card
// reconnect separately. A server refusal or Retry-After is not an outage.
export function recoverSiteFeed() {
  const reconnect = () => {
    const interrupted = [...entries.keys()].filter((key) => entries.get(key).offline);
    if (interrupted.length) ensureCards(interrupted, { force: true });
  };
  window.addEventListener('online', reconnect);
  return () => window.removeEventListener('online', reconnect);
}

// Once a visit, for a page that shows some of the feed or leads to those that
// do. The initial HTML carries links.json, so the only background request is the
// shared JSON. Never fetch route JS, fonts, artwork, sockets or tokens here.
let warmed = false;
export function warmSiteFeed() {
  return !warmed && canWarmFeed() ? afterLoad() : undefined;
}

function afterLoad() {
  // A stalled avatar must not prevent a usable, already hydrated page from
  // warming its data indefinitely.
  let loaded = document.readyState === 'complete';
  const onLoad = () => {
    loaded = true;
    start();
  };
  const timer = setTimeout(onLoad, 2500);
  const start = () => {
    if (!loaded || document.hidden || !navigator.onLine) return;
    cleanup();
    warmed = true;
    PortfolioData.getLinks()
      .then(ensureLinkCards)
      .catch(() => {});
  };
  const cleanup = () => {
    clearTimeout(timer);
    window.removeEventListener('load', onLoad);
    window.removeEventListener('online', start);
    document.removeEventListener('visibilitychange', start);
  };
  window.addEventListener('load', onLoad);
  window.addEventListener('online', start);
  document.addEventListener('visibilitychange', start);
  start();
  return cleanup;
}

const PENDING = Object.freeze({ status: 'pending', generation: 0 });
// key -> the seed a consumer reads: { status, generation, data?, receivedAt?, maxAgeMs? }
const entries = new Map();
const inFlight = new Set();
const listeners = new Set();

const settle = (key, entry) => {
  const generation = (entries.get(key)?.generation ?? 0) + 1;
  entries.set(key, { ...entry, generation });
};
const notify = () => listeners.forEach((listener) => listener());

// Bump the suffix when the shape of a stored entry changes.
const STORE_KEY = 'site_feed_v1';
const storable = (key, entry, now) =>
  entry?.status === 'ready' &&
  entry.data != null &&
  typeof entry.receivedAt === 'number' &&
  typeof entry.maxAgeMs === 'number' &&
  // A clock set back since the entry was stored would keep it alive too long.
  entry.receivedAt <= now &&
  entry.maxAgeMs > 0 &&
  now - entry.receivedAt < (PROFILES.has(key) ? STALE_MS : entry.maxAgeMs);

let restored = false;
/** Once per visit, before the first read: take up what the last visit left. */
function restore() {
  if (restored || typeof window === 'undefined') return;
  restored = true;
  try {
    const now = Date.now();
    for (const [key, entry] of Object.entries(JSON.parse(storage.get(STORE_KEY) || '{}'))) {
      if (entries.has(key) || !storable(key, entry, now)) continue;
      const { data, receivedAt, maxAgeMs } = entry;
      settle(key, { status: 'ready', data, receivedAt, maxAgeMs });
    }
  } catch {
    // Unreadable: the page asks the API as if nothing had been stored.
  }
}

function persist() {
  const now = Date.now();
  const kept = {};
  for (const [key, entry] of entries) {
    if (!storable(key, entry, now)) continue;
    const { data, receivedAt, maxAgeMs } = entry;
    kept[key] = { status: 'ready', data, receivedAt, maxAgeMs };
  }
  storage.set(STORE_KEY, JSON.stringify(kept));
}

function fresh(entry, now) {
  return entry?.status === 'ready' && now - entry.receivedAt < entry.maxAgeMs;
}

function retryAfter(value) {
  if (!value) return 0;
  const ms = Number.isFinite(Number(value)) ? Number(value) * 1000 : Date.parse(value) - Date.now();
  return Math.max(0, ms || 0);
}

async function fetchBatch(keys, timeoutMs) {
  if (timeoutMs <= 0 || !navigator.onLine) return { offline: !navigator.onLine };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const include = encodeURIComponent(keys.join(','));
    const response = await fetch(apiUrl(`/site?include=${include}&spotify=library`), {
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!response.ok) {
      const retryable = [408, 429, 500, 502, 503, 504].includes(response.status);
      return { retryable, delay: retryAfter(response.headers.get('Retry-After')) };
    }
    const { cards } = await response.json();
    return { cards, retryable: true };
  } catch {
    // A dropped connection can also leave a truncated JSON body.
    return { retryable: true, offline: !navigator.onLine };
  } finally {
    clearTimeout(timer);
  }
}

// Keep the unresolved keys reserved across backoff. Opening Links in the
// meantime joins this request; successful siblings are published immediately.
async function request(keys) {
  const deadline = Date.now() + TOTAL_BUDGET_MS;
  let pending = keys;
  for (let attempt = 0; pending.length; attempt++) {
    const {
      cards,
      retryable,
      offline,
      delay = 0,
    } = await fetchBatch(pending, Math.min(TIMEOUT_MS, deadline - Date.now()));
    const receivedAt = Date.now();
    const again = [];
    const backoff = Math.max(delay, 1000 * 2 ** attempt) + Math.random() * 200;
    const canRetry =
      retryable &&
      attempt + 1 < MAX_ATTEMPTS &&
      receivedAt + backoff + 1000 < deadline &&
      navigator.onLine;
    for (const key of pending) {
      const card = cards?.[key];
      if (card && !card.error && card.data != null) {
        settle(key, {
          status: 'ready',
          data: card.data,
          receivedAt,
          maxAgeMs: (card.maxAge || 0) * 1000,
        });
      } else if (canRetry && card?.retryable !== false) {
        again.push(key);
        continue;
      } else {
        const retryAt = receivedAt + Math.max(RETRY_HOLD_MS, delay);
        const previous = entries.get(key);
        if (PROFILES.has(key) && storable(key, previous, receivedAt)) {
          settle(key, { ...previous, stale: true, retryAt, offline });
        } else {
          settle(key, { status: 'missing', receivedAt, retryAt, offline });
        }
      }
      inFlight.delete(key);
    }
    if (again.length !== pending.length) {
      persist();
      notify();
    }
    pending = again;
    if (pending.length) {
      await new Promise((resolve) => setTimeout(resolve, backoff));
    }
  }
}

export function ensureCards(keys, { force = false } = {}) {
  if (typeof window === 'undefined') return;
  restore();
  const now = Date.now();
  const wanted = keys.filter((key) => {
    const entry = entries.get(key);
    return !inFlight.has(key) && (force || (!fresh(entry, now) && !(entry?.retryAt > now)));
  });
  if (!wanted.length) return;
  for (const key of wanted) {
    inFlight.add(key);
    const entry = entries.get(key);
    if (PROFILES.has(key) && storable(key, entry, now)) settle(key, { ...entry, stale: true });
  }
  // A page may call this during render, so notify other consumers afterwards.
  queueMicrotask(notify);
  void request(wanted);
}

/**
 * One entry as a seed, in the shape usePolledJSON expects: `pending` while a
 * request that covers it is in flight, `ready` with its data and age, or
 * `missing` when the batch had nothing usable for it.
 */
export function cardSeed(key) {
  restore();
  if (inFlight.has(key)) {
    const entry = entries.get(key);
    if (entry?.stale) return entry;
    const generation = entry?.generation ?? 0;
    return generation ? pendingSeed(key, generation) : PENDING;
  }
  return entries.get(key) ?? MISSING;
}

const MISSING = Object.freeze({ status: 'missing', generation: 0 });
// useSyncExternalStore needs the same object back until something changes.
const pendings = new Map();
function pendingSeed(key, generation) {
  const known = pendings.get(key);
  if (known?.generation === generation) return known;
  const seed = { status: 'pending', generation };
  pendings.set(key, seed);
  return seed;
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Subscribe a component to one entry. Prerendered HTML never has one. */
export function useSiteCard(key) {
  return useSyncExternalStore(
    subscribe,
    () => cardSeed(key),
    () => PENDING,
  );
}
