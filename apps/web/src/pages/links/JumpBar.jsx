// JumpBar.jsx — every service at a glance: its name and what is happening there
// now. The sheet sits under the page title and runs into the nav as the page
// scrolls, folding down to a strip of logos (useIsland.js). An entry brings
// its card into view and opens it; pressed again while that card is in place,
// it shuts the card without moving. The number keys press them too (Keys.jsx).
import React, { useEffect, useRef, useState } from 'react';
import { writeCollapsed } from '../../lib/cardState.js';
import Icon from '../../components/Icon.jsx';
import { BRAND_ICON } from './brandIcons.js';
import { CardNote, LiveMark } from './CardNote.jsx';
import { collapsedKey, inPlace, jumpToCard, setAllCollapsed, useCollapsedIds } from './cardJump.js';
import { useCardSummary } from './cardSummary.js';
import { useIsland } from './useIsland.js';

// How long a chosen card stays marked while the page travels to it. Cards side
// by side tie for the top of the page, so the choice has to win over position.
const HOLD_MS = 900;
// Where the eye reads from: just under the docked strip.
const READING_LINE = 130;

function Entry({ card, open, onPress }) {
  const live = useCardSummary(card.id);
  return (
    <button
      type="button"
      className="links-jump-item"
      data-svc={card.id}
      aria-label={card.label}
      title={live ? `${card.label}: ${live.text}` : card.label}
      aria-expanded={open}
      aria-controls={`card-${card.id}`}
      onClick={onPress}
    >
      <span className="links-jump-logo" data-fold-icon>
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
}

export default function JumpBar({ cards }) {
  const barRef = useRef(null);
  const islandRef = useRef(null);
  const platformsRef = useRef(null);
  const pillRef = useRef(null);
  const placedRef = useRef(false);
  const holdRef = useRef(0);
  const [activeId, setActiveId] = useState(null);
  useIsland(barRef, islandRef);
  const collapsed = useCollapsedIds(cards);
  const allCollapsed = collapsed.length === cards.length;

  // Docked, the highlight glides from logo to logo as the page scrolls. The
  // open sheet has none, so the first one after docking appears in place.
  useEffect(() => {
    const pill = pillRef.current;
    const bar = barRef.current;
    const place = () => {
      if (!bar.hasAttribute('data-docked')) {
        placedRef.current = false;
        return;
      }
      const target = platformsRef.current?.querySelector(`[data-svc="${activeId}"]`);
      if (!pill || !target) return;
      const { offsetLeft, offsetWidth } = target;
      pill.style.transitionProperty = placedRef.current ? '' : 'none';
      pill.style.transform = `translateX(${offsetLeft}px)`;
      pill.style.width = `${offsetWidth}px`;
      placedRef.current = true;
    };
    place();
    bar.addEventListener('island:layout', place);
    return () => bar.removeEventListener('island:layout', place);
  }, [activeId, cards.length]);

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

  const press = (id) => {
    holdRef.current = performance.now() + HOLD_MS;
    setActiveId(id);
    const el = document.getElementById(`card-${id}`);
    if (el && !collapsed.includes(id) && inPlace(el)) writeCollapsed(collapsedKey(id), true);
    else jumpToCard(id);
  };

  return (
    <nav className="links-jump" ref={barRef} aria-label="link cards">
      <div className="links-jump-island" ref={islandRef}>
        <div className="links-jump-list" ref={platformsRef}>
          <span className="links-jump-pill" ref={pillRef} aria-hidden="true" />
          {cards.map((card) => (
            <Entry
              key={card.id}
              card={card}
              open={!collapsed.includes(card.id)}
              onPress={() => press(card.id)}
            />
          ))}
          <button
            type="button"
            className="links-jump-item links-jump-all"
            title={allCollapsed ? 'Expand all' : 'Collapse all'}
            aria-label={allCollapsed ? 'Expand all cards' : 'Collapse all cards'}
            onClick={() => setAllCollapsed(cards, !allCollapsed)}
          >
            <span className="links-jump-logo" data-fold-icon>
              <Icon name={allCollapsed ? 'expand' : 'collapse'} />
            </span>
            <span className="links-jump-copy">
              <span className="links-jump-label">{allCollapsed ? 'expand' : 'collapse'}</span>
              <span className="links-note links-jump-note">every card</span>
            </span>
          </button>
        </div>
      </div>
    </nav>
  );
}
