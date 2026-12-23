// Small shared pieces for the blog views: date formatting, tag chips, URL state.
import React from 'react';
import { navigate } from '../../lib/router.js';

// English month names, spelled the way `toLocaleDateString('en', …)` spells
// them. ISO dates are formatted by hand: the first Intl call on a page loads
// the browser's locale data, a one-off that costs more than the rest of the
// blog's hydration on a slow phone, for output these few lines already match.
const MONTHS =
  'January February March April May June July August September October November December'.split(
    ' ',
  );

const format = (d, short) => {
  if (!d) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d);
  if (m) {
    const date = new Date(+m[1], +m[2] - 1, +m[3]);
    if (isNaN(date)) return d;
    const month = MONTHS[date.getMonth()];
    return `${short ? month.slice(0, 3) : month} ${date.getDate()}, ${date.getFullYear()}`;
  }
  const date = new Date(d);
  if (isNaN(date)) return d;
  return date.toLocaleDateString('en', {
    year: 'numeric',
    month: short ? 'short' : 'long',
    day: 'numeric',
  });
};

export const fmtDate = (d) => format(d, false);
/** For the list, where the dates share a column. */
export const fmtShort = (d) => format(d, true);

// A tag chip that navigates to the blog list filtered by that tag.
export const ClickableTag = ({ children, onClick }) => (
  <button type="button" className="blog-tag" onClick={onClick}>
    {children}
  </button>
);

// Jump to the blog list, filtered to a single tag (state lives in the URL).
export const goToTag = (tag, e) => {
  if (e) {
    // The chip can live inside a stretched <a> row — cancel its navigation.
    e.preventDefault();
    e.stopPropagation();
  }
  navigate('blog?tag=' + encodeURIComponent(tag));
};

export const readUrlYear = () =>
  /^\d{4}$/.exec(new URLSearchParams(window.location.search).get('year') || '')?.[0] || '';

export const readUrlTags = () =>
  (new URLSearchParams(window.location.search).get('tag') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
