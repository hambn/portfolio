// Small shared pieces for the blog views: date formatting, tag chips, URL state.
import React from 'react';
import { navigate } from '../../lib/router.js';

const format = (d, options) => {
  if (!d) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d);
  const date = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(d);
  if (isNaN(date)) return d;
  return date.toLocaleDateString('en', options);
};

export const fmtDate = (d) => format(d, { year: 'numeric', month: 'long', day: 'numeric' });
/** For the list, where the dates share a column. */
export const fmtShort = (d) => format(d, { year: 'numeric', month: 'short', day: 'numeric' });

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
