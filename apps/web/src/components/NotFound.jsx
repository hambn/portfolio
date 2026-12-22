// NotFound.jsx — the view for a URL with no page or post behind it, written as
// the shell session that would have found that out. Styled in styles/core.css.
import React from 'react';
import { nearest } from '../lib/nearest.js';
import { followRoute, routeHref } from '../lib/router.js';

const PAGES = ['projects', 'blog', 'links', 'resume'];

/** `names`: what does exist where the route pointed, for a guess at what was meant. */
export default function NotFound({ route, names = PAGES }) {
  // A missing post is a missing file; anything else is a missing directory.
  const post = route.startsWith('blog/');
  const tool = post ? 'cat' : 'cd';
  const path = `~/${route}${post ? '.md' : ''}`;
  const back = post ? 'blog' : 'home';
  const parts = route.split('/');
  const folder = names === PAGES ? '' : `${parts[0]}/`;
  const guess = nearest(folder ? parts.slice(1).join('/') : parts[0], names);
  const meant = guess && folder + guess;

  return (
    <main className="not-found">
      <h1 className="sr-only">not found</h1>
      <pre className="not-found-session">
        <span className="not-found-sigil">$</span> {tool} {path}
        {'\n'}
        <span className="not-found-error">
          {tool}: {path}: no such file or directory
        </span>
        {'\n'}
        <span className="not-found-sigil">$</span> echo $?{'\n'}
        404{'\n'}
        <span className="not-found-sigil">$</span>
        <span className="caret" />
      </pre>
      {meant && (
        <p className="not-found-guess">
          did you mean{' '}
          <a href={routeHref(meant)} onClick={followRoute(meant)}>
            ~/{meant}
          </a>
          ?
        </p>
      )}
      <a href={routeHref(back)} onClick={followRoute(back)} className="not-found-back">
        <span className="not-found-sigil">$</span> cd ~/{post ? 'blog' : ''}
      </a>
    </main>
  );
}
