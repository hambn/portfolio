// CardFrame.jsx — the parts every link card shares: its header and the body
// that opens and shuts under it. Styles are in link-cards.css and
// components/card/cards.css; each card's stylesheet only adds its brand's
// colours and typeface through the <prefix>-header/-brand/-wordmark classes.
import React, { createContext, useContext } from 'react';
import { EXTERNAL } from '../../lib/external.js';
import { useCollapsed } from '../../hooks/useCollapsed.js';
import { useCopy } from '../../hooks/useCopy.js';
import { BRAND_ICON } from './brandIcons.js';
import { collapsedKey } from './cardJump.js';
import { CardNote } from './CardNote.jsx';

/** The card's handle, for its shut header; Links.jsx provides it. */
export const CardHandle = createContext('');

const GLYPHS = {
  check: <path d="M20 6 9 17l-5-5" />,
  copy: (
    <>
      <rect x="9" y="9" width="12" height="12" rx="2.5" />
      <path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5" />
    </>
  ),
  open: <path d="M7 17 17 7M8 7h9v9" />,
  chevron: <path d="m6 9 6 6 6-6" />,
};

const Glyph = ({ name }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {GLYPHS[name]}
  </svg>
);

/**
 * Logo and name on the left, copy / open / collapse on the right. A shut card
 * also says in one line what is going on there. `copy` is what the copy button
 * copies when that is not the profile link itself; `logo` stands in for the
 * one-colour mark where a brand's own has several.
 */
export function CardHeader({ id, prefix = id, label, href, copy = href, copyTitle, logo }) {
  const handle = useContext(CardHandle);
  const [collapsed, toggle] = useCollapsed(collapsedKey(id));
  const [copied, copyText] = useCopy(copy);
  const link = href.startsWith('mailto:') ? {} : EXTERNAL;
  const copyLabel = copyTitle || `Copy ${label} profile link`;
  return (
    // The bare part of the header works as a bigger toggle for the mouse; the
    // chevron is the same control for everyone else.
    <div
      className={`${prefix}-header link-card-header`}
      onClick={(event) => {
        if (!event.target.closest('a, button')) toggle();
      }}
    >
      <a className={`${prefix}-brand link-card-brand`} href={href} {...link}>
        {logo || (
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d={BRAND_ICON[id]} />
          </svg>
        )}
        <span className={`${prefix}-wordmark link-card-title`}>{label}</span>
      </a>
      {collapsed && <CardNote id={id} handle={handle} className="link-card-note" />}
      <div className="link-card-actions">
        <button
          type="button"
          onClick={copyText}
          className={`link-card-hdr-btn${copied ? ' is-done' : ''}`}
          title={copyLabel}
          aria-label={copyLabel}
        >
          <Glyph name={copied ? 'check' : 'copy'} />
          <span className="sr-only" aria-live="polite">
            {copied ? 'Copied' : ''}
          </span>
        </button>
        <a
          className="link-card-hdr-btn"
          href={href}
          title={`Open ${label}`}
          aria-label={`Open ${label}`}
          {...link}
        >
          <Glyph name="open" />
        </a>
        <button
          type="button"
          onClick={toggle}
          className="link-card-hdr-btn link-card-hdr-toggle"
          title={collapsed ? 'Expand' : 'Collapse'}
          aria-expanded={!collapsed}
        >
          <Glyph name="chevron" />
        </button>
      </div>
    </div>
  );
}

export function CardBody({ id, collapsed, children }) {
  return (
    <div data-card={id} className={`sc-body ${collapsed ? 'closed' : 'open'}`} inert={collapsed}>
      {children}
    </div>
  );
}
