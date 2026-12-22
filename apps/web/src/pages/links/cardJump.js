// cardJump.js — moving to a card, and which cards are shut. Shared by the
// directory at the top of the page, the strip docked in the nav and the
// deep links.
import { useCallback, useSyncExternalStore } from 'react';
import { readCollapsed, subscribeCollapsed, writeCollapsed } from '../../lib/cardState.js';

export const collapsedKey = (id) => `${id}_card_collapsed`;

// A touch longer than the body's open transition in cards.css.
const OPEN_MS = 280;

/** The ids of the shut cards, current wherever the click came from. */
export function useCollapsedIds(cards) {
  const subscribe = useCallback(
    (notify) => {
      const stops = cards.map((card) => subscribeCollapsed(collapsedKey(card.id), notify));
      return () => stops.forEach((stop) => stop());
    },
    [cards],
  );
  // One string, so the snapshot only changes when the list does.
  return useSyncExternalStore(
    subscribe,
    () =>
      cards
        .filter((card) => readCollapsed(collapsedKey(card.id)))
        .map((card) => card.id)
        .join(' '),
    () => '',
  )
    .split(' ')
    .filter(Boolean);
}

export function setAllCollapsed(cards, collapsed) {
  for (const card of cards) writeCollapsed(collapsedKey(card.id), collapsed);
}

/** Briefly highlight the card that was just jumped to. */
export function pulseCard(el) {
  if (!el) return;
  el.classList.remove('is-target');
  void el.offsetWidth;
  el.classList.add('is-target');
  window.setTimeout(() => el.classList.remove('is-target'), 900);
}

/** Whether a card already sits where a jump would put it. */
export function inPlace(el) {
  const top = el.getBoundingClientRect().top;
  const margin = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
  const page = document.documentElement;
  const atEnd = window.innerHeight + window.scrollY >= page.scrollHeight - 2;
  return top >= margin - 12 && (top < window.innerHeight * 0.6 || atEnd);
}

/** Bring a card into view, opening it first if it is shut. */
export function jumpToCard(id) {
  const el = document.getElementById(`card-${id}`);
  if (!el) return;
  const key = collapsedKey(id);
  const opening = readCollapsed(key);
  if (opening) writeCollapsed(key, false);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const go = () => {
    el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    pulseCard(el);
  };
  go();
  if (opening) setTimeout(go, OPEN_MS);
}
