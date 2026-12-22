import React from 'react';

/** `text` with every occurrence of `words`, in either case, inside a <mark>. */
export default function Marked({ text, words }) {
  const wanted = words.trim();
  if (!wanted || !text) return text || null;
  const escaped = wanted.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return String(text)
    .split(new RegExp(`(${escaped})`, 'gi'))
    .map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part));
}
