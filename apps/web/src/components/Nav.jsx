// Nav.jsx — top navigation + theme toggle.
import React, { useEffect } from 'react';
import { useContent } from '../hooks/useContent.js';
import { followRoute, routeHref } from '../lib/router.js';
import { syncThemeColor, toggleTheme } from '../lib/theme.js';
import Icon from './Icon.jsx';

const NAV_ITEMS = ['projects', 'blog', 'links'];

export default function Nav({ page }) {
  const { data: profile } = useContent('profile');
  useEffect(syncThemeColor, []);

  // Everything visual lives in core.css; the active route is expressed as
  // aria-current so CSS and assistive tech read it from the same attribute.
  return (
    <nav className="site-nav">
      {/* The nav's glass and bottom edge, for a page that docks a bar into the
          nav (the links jump bar). Hidden until that page draws its shape;
          the nav paints its own background and border until then. */}
      <div className="nav-surface" aria-hidden="true" />
      <svg className="nav-edge" aria-hidden="true" focusable="false">
        {/* The edge is the shape's outline: a 2px stroke of every part, less
            the filled shape, leaves 1px just outside the union. */}
        <mask
          id="nav-edge-mask"
          maskUnits="userSpaceOnUse"
          x="-5%"
          y="-5%"
          width="110%"
          height="110%"
        >
          <path className="nav-edge-shape" fill="none" stroke="#fff" strokeWidth="2" />
          <path className="nav-edge-shape" fill="#000" />
        </mask>
        <rect className="nav-edge-line" width="100%" height="100%" mask="url(#nav-edge-mask)" />
      </svg>
      <div className="nav-group">
        <a
          className="nav-brand"
          aria-current={page === 'home' ? 'page' : undefined}
          href={routeHref('home')}
          onClick={followRoute('home')}
        >
          <span className="nav-brand-sigil nav-brand-path">~/</span>
          <span className="nav-brand-sigil">..</span>
          <span className="nav-brand-sigil nav-brand-path">/</span>
          <span>{profile?.handle || ''}</span>
        </a>

        {NAV_ITEMS.map((key) => (
          <a
            key={key}
            className="nav-item"
            aria-current={page === key ? 'page' : undefined}
            href={routeHref(key)}
            onClick={followRoute(key)}
          >
            <span className="nav-item-sigil">~/</span>
            {key}
          </a>
        ))}
      </div>

      <div className="nav-actions">
        <button
          type="button"
          className="nav-palette"
          onClick={() => window.dispatchEvent(new CustomEvent('portfolio:palette'))}
          aria-label="search and commands"
          title="search, commands & colors (Ctrl+K or :)"
        >
          <Icon name="search" />
        </button>

        <button
          type="button"
          className="nav-theme"
          onClick={toggleTheme}
          aria-label="toggle theme"
          title="toggle theme (t)"
        >
          <Icon name="sun" className="theme-dark-icon" />
          <Icon name="moon" className="theme-light-icon" />
        </button>
      </div>
    </nav>
  );
}
