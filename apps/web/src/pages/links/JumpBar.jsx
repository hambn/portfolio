// JumpBar.jsx — every service at a glance: its name and what is happening there
// now. The sheet sits under the page title and, when the page has scrolled it up
// to the nav, folds into a strip of logos there. All of that is drawn in
// link-cards.css; hooks/useNavDock.js says when. An entry brings its card into
// view and opens it; pressed again while that card is in place, it shuts the
// card without moving. The number keys press them too (Keys.jsx).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavDock } from '../../hooks/useNavDock.js';
import { writeCollapsed } from '../../lib/cardState.js';
import Icon from '../../components/Icon.jsx';
import { BRAND_ICON } from './brandIcons.js';
import { CardNote, LiveMark } from './CardNote.jsx';
import { collapsedKey, inPlace, jumpToCard, setAllCollapsed, useCollapsedIds } from './cardJump.js';
import { useCardSummary } from './cardSummary.js';

// How long a chosen card stays marked while the page travels to it. Cards side
// by side tie for the top of the page, so the choice has to win over position.
const HOLD_MS = 900;
// Where the eye reads from: just under the docked strip.
const READING_LINE = 130;
// The most columns the sheet has room for.
const COLUMNS = 5;

// Where an entry sits in the sheet and in the strip, for the stylesheet to work
// out the way from one to the other. The sheet fills a column at a time, so the
// entries of a column are neighbours in the strip and none has to cross another.
const place = (index, rows) => ({
  '--i': index,
  '--col': Math.floor(index / rows),
  '--row': index % rows,
});

const Entry = React.memo(function Entry({ card, index, rows, open, onPress }) {
  const live = useCardSummary(card.id);
  return (
    <button
      type="button"
      className="links-jump-item"
      data-svc={card.id}
      style={place(index, rows)}
      aria-label={card.label}
      title={live ? `${card.label}: ${live.text}` : card.label}
      aria-expanded={open}
      aria-controls={`card-${card.id}`}
      onClick={() => onPress(card.id)}
    >
      <span className="links-jump-logo">
        <svg className="links-jump-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d={BRAND_ICON[card.id]} />
        </svg>
        <LiveMark live={live} />
      </span>
      <span className="links-jump-copy">
        <span className="links-jump-label">{card.label.toLowerCase()}</span>
        <CardNote id={card.id} handle={card.handle} className="links-jump-note" />
      </span>
    </button>
  );
});

export default function JumpBar({ cards }) {
  const barRef = useRef(null);
  const holdRef = useRef(0);
  const [activeId, setActiveId] = useState(null);
  useNavDock(barRef);
  const collapsed = useCollapsedIds(cards);
  const collapsedRef = useRef(collapsed);
  collapsedRef.current = collapsed;
  const allCollapsed = collapsed.length === cards.length;
  const active = cards.findIndex((card) => card.id === activeId);
  const count = cards.length + 1;
  const rows = Math.ceil(count / COLUMNS);

  // Mark whichever card sits closest to the reading line.
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined' || !cards.length) return undefined;
    const last = cards[cards.length - 1].id;
    const foot = document.querySelector('.site-footer');
    const visible = new Set();
    let atEnd = false;
    const choose = () => {
      if (performance.now() < holdRef.current) return;
      if (atEnd) return setActiveId(last);
      let best = null;
      let distance = Infinity;
      for (const el of visible) {
        const away = Math.abs(el.getBoundingClientRect().top - READING_LINE);
        if (away < distance) {
          distance = away;
          best = el;
        }
      }
      if (best) setActiveId(best.id.replace(/^card-/, ''));
      return undefined;
    };
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target);
          else visible.delete(entry.target);
        }
        choose();
      },
      { rootMargin: '-100px 0px -55% 0px', threshold: [0, 0.25] },
    );
    // The last card can be too short to ever reach the reading line.
    const end = new IntersectionObserver(([entry]) => {
      atEnd = entry.isIntersecting;
      choose();
    });
    if (foot) end.observe(foot);
    for (const card of cards) {
      const el = document.getElementById(`card-${card.id}`);
      if (el) observer.observe(el);
    }
    return () => {
      observer.disconnect();
      end.disconnect();
    };
  }, [cards]);

  const press = useCallback((id) => {
    holdRef.current = performance.now() + HOLD_MS;
    setActiveId(id);
    const el = document.getElementById(`card-${id}`);
    if (el && !collapsedRef.current.includes(id) && inPlace(el))
      writeCollapsed(collapsedKey(id), true);
    else jumpToCard(id);
  }, []);

  return (
    <nav
      className="links-jump"
      ref={barRef}
      aria-label="link cards"
      style={{ '--count': count, '--rows': rows, '--cols': Math.ceil(count / rows) }}
    >
      {/* The sheet's surface, in two halves that close in on the strip. */}
      <span className="links-jump-half is-left dock-left" aria-hidden="true" />
      <span className="links-jump-half is-right dock-right" aria-hidden="true" />
      {/* The drop that reaches up to the nav as the sheet comes close to it. */}
      <span className="links-jump-neck" aria-hidden="true" />
      <span
        className="links-jump-pill"
        aria-hidden="true"
        hidden={active < 0}
        style={{ '--i': active }}
      />
      {cards.map((card, index) => (
        <Entry
          key={card.id}
          card={card}
          index={index}
          rows={rows}
          open={!collapsed.includes(card.id)}
          onPress={press}
        />
      ))}
      <button
        type="button"
        className="links-jump-item links-jump-all"
        style={place(cards.length, rows)}
        title={allCollapsed ? 'Expand all' : 'Collapse all'}
        aria-label={allCollapsed ? 'Expand all cards' : 'Collapse all cards'}
        onClick={() => setAllCollapsed(cards, !allCollapsed)}
      >
        <span className="links-jump-logo">
          <Icon name={allCollapsed ? 'expand' : 'collapse'} />
        </span>
        <span className="links-jump-copy">
          <span className="links-jump-label">{allCollapsed ? 'expand' : 'collapse'}</span>
          <span className="links-note links-jump-note">every card</span>
        </span>
      </button>
    </nav>
  );
}
