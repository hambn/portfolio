const STEPS = [
  [60, 'm'],
  [24, 'h'],
  [30, 'd'],
  [12, 'mo'],
  [Infinity, 'y'],
];

/** `3h ago`, `12d ago`: how long since an ISO date, or null without one. */
export function ago(iso, now = Date.now()) {
  const time = Date.parse(iso || '');
  if (Number.isNaN(time)) return null;
  let value = Math.floor(Math.max(0, now - time) / 60_000);
  if (value < 1) return 'just now';
  for (const [size, unit] of STEPS) {
    if (value < size) return `${value}${unit} ago`;
    value = Math.floor(value / size);
  }
  return null;
}
