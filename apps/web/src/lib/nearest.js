// nearest.js: the name someone probably meant, for the not-found page.

/** How many single-letter edits (swapped neighbours count as one) turn `a` into `b`. */
export function editDistance(a, b) {
  const rows = [Array.from({ length: b.length + 1 }, (_, i) => i)];
  for (let i = 1; i <= a.length; i++) {
    rows[i] = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      rows[i][j] = Math.min(
        rows[i - 1][j] + 1,
        rows[i][j - 1] + 1,
        rows[i - 1][j - 1] + (same ? 0 : 1),
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
    }
  }
  return rows[a.length][b.length];
}

/** The closest of `names` to `typed`, or null when none is close enough to suggest. */
export function nearest(typed, names) {
  const wanted = String(typed || '').toLowerCase();
  if (!wanted) return null;
  let best = null;
  let least = Infinity;
  for (const name of names) {
    // the start of a name, or a part of it, says more than its spelling
    const part = wanted.length >= 3 && (name.includes(wanted) || wanted.includes(name));
    const cost = part ? 0.5 : editDistance(wanted, name);
    if (cost < least) [best, least] = [name, cost];
  }
  return least <= Math.max(1, Math.floor(wanted.length / 3)) ? best : null;
}
