// Footer.jsx — the status line under every page: which commit is deployed,
// the shell, and the keyboard shortcuts.
import React from 'react';
import Icon from './Icon.jsx';
import Keys from './Keys.jsx';
import { EXTERNAL } from '../lib/external.js';

export const REPO = 'https://github.com/hambn/portfolio';
// Set at build time by scripts/build-info.mjs; empty without a git checkout.
const SHA = import.meta.env.VITE_BUILD_SHA || '';
const DATE = import.meta.env.VITE_BUILD_DATE || '';

export default function Footer() {
  return (
    <footer className="site-footer">
      <a
        className="site-footer-build"
        href={SHA ? `${REPO}/commit/${SHA}` : REPO}
        {...EXTERNAL}
        title="the commit this site was built from"
      >
        <Icon name="git-commit" />
        {SHA || 'source'}
        {DATE && <span>{DATE}</span>}
      </a>
      <div className="site-footer-side">
        <button
          type="button"
          className="site-footer-shell"
          onClick={() => window.dispatchEvent(new CustomEvent('portfolio:terminal'))}
          aria-label="interactive shell"
          title="open interactive shell (`)"
        >
          <Icon name="terminal" />
          sh
        </button>
        <Keys />
      </div>
    </footer>
  );
}
