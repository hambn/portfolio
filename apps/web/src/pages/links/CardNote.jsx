// CardNote.jsx — one short live line about a card: under its name in the jump
// bar, and in its header while it is shut.
import React from 'react';
import { useCardSummary } from './cardSummary.js';

/** The green / amber / red dot, or the playing bars, of a live line. */
export function LiveMark({ live }) {
  if (live?.playing)
    return (
      <span className="links-note-bars" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    );
  if (live?.dot) return <span className={`links-note-dot is-${live.dot}`} aria-hidden="true" />;
  return null;
}

/** A card's live line, or its handle until (and unless) there is one. */
export function CardNote({ id, handle, className }) {
  const live = useCardSummary(id);
  return (
    <span
      key={live ? 'live' : 'handle'}
      className={`links-note ${className}${live ? ' is-live' : ''}`}
      title={live?.text}
    >
      <LiveMark live={live} />
      <span className="links-note-text">{live?.text || handle}</span>
    </span>
  );
}
