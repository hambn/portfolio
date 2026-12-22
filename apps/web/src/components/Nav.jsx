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
