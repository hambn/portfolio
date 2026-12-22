// LinksFeed — the links page's share of the one site-wide API request.
//
// lib/siteFeed.js holds what the API's /site route answered. Mounting the page
// asks for whichever of its cards are not already fresh there (none, when the
// visitor came from another page a moment ago), and each card reads its slice
// as a seed, so it renders without a request of its own while that slice is
// inside the max-age its own route would have sent. Cards stay in charge of
// their live data: Spotify, Steam and Discord check again on their own while
// they are on screen, and a card expanded after its seed went stale re-fetches
// its own endpoint.
import { useMemo } from 'react';
import { ensureLinkCards, useSiteCard } from '../../lib/siteFeed.js';

export function LinksFeed({ config, children }) {
  // During render, not in an effect: the cards' own effects run before this
  // component's would, and they must find their entry already on its way.
  useMemo(() => ensureLinkCards(config), [config]);
  return children;
}

/** Seed for one card; see cardSeed in lib/siteFeed.js. */
export const useCardFeed = useSiteCard;
