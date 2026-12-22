import { useEffect, useRef, useState } from 'react';

/**
 * Fetch url as JSON immediately, then re-fetch every intervalMs (0 = once).
 * onData(data, isInitial) on each success; poll errors are silent, the
 * initial error lands in `error`. No-op when url is falsy — callers pass null
 * for a collapsed card so a card nobody is looking at costs no requests.
 *
 * Requests are also suspended while the tab is hidden: a backgrounded tab does
 * nothing until it comes back, then fetches at once only if a poll came due
 * while it was away (an hourly card seen a minute ago just re-arms its timer).
 * `paused` does the same for a card that is off screen: it still takes its
 * seed, but makes no request of its own until it is back in view.
 *
 * `seed` (from useCardFeed) lets the one batch /site response stand in for the
 * initial request. While it is 'pending' the hook waits rather than racing the
 * batch; a 'ready' seed still inside its max-age is delivered without any
 * request at all. Saved profiles remain visible during a refresh. Failed
 * batches have their own retries before the direct provider fallback runs.
 */
export function usePolledJSON(url, intervalMs, onData, seed, paused = false) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const cb = useRef(onData);
  cb.current = onData;
  // Read at effect time, not render time: only `generation` re-runs the effect.
  const seedRef = useRef(seed);
  seedRef.current = seed;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const resumeRef = useRef(null);
  const generation = seed?.generation ?? 0;
  const seedStatus = seed?.status ?? 'missing';
  useEffect(() => {
    if (!url) {
      setLoading(false);
      setError(null);
      return undefined;
    }
    // The batch is still in flight; it may answer this card without a request.
    if (seedRef.current?.status === 'pending') {
      setLoading(true);
      return undefined;
    }
    let alive = true;
    let firstRequest = true;
    let attempted = false;
    let controller = null;
    let timer = null;
    let pending = false;
    let lastTry = 0;

    const load = () => {
      if (pending) return;
      clearTimeout(timer);
      // Hidden tabs wait for visibilitychange instead of leaving a timer armed.
      if (document.hidden || pausedRef.current) return;
      pending = true;
      lastTry = Date.now();
      const requestController = new AbortController();
      controller = requestController;
      const isInitial = firstRequest;
      // Only the first attempt shows as loading. A retry after a failure keeps
      // the error on screen until it succeeds, rather than flickering between
      // the two on every interval.
      if (!attempted) {
        attempted = true;
        setLoading(true);
        setError(null);
      }

      // Live presence endpoints often advertise a short public max-age. The
      // no-store request makes a regular reload and each poll ask the network
      // for the latest response instead of replaying the browser cache.
      const timeout = setTimeout(() => requestController.abort(), 15000);
      fetch(url, { cache: 'no-store', signal: requestController.signal })
        .then((response) => {
          if (!response.ok) throw new Error(`request failed (${response.status})`);
          return response.json();
        })
        .then((data) => {
          if (!alive || requestController.signal.aborted) return;
          cb.current(data, isInitial);
          firstRequest = false;
          if (isInitial) setLoading(false);
          setError(null);
        })
        .catch((err) => {
          if (!alive) return;
          if (isInitial) {
            setError(err.name === 'AbortError' ? 'Request timed out' : String(err));
            setLoading(false);
          }
        })
        .finally(() => {
          clearTimeout(timeout);
          pending = false;
          if (alive && intervalMs > 0 && !document.hidden) timer = setTimeout(load, intervalMs);
        });
    };

    const fresh = seedRef.current;
    const usable =
      fresh?.status === 'ready' &&
      (fresh.stale || Date.now() - fresh.receivedAt < (fresh.maxAgeMs || 0));
    if (usable) {
      cb.current(fresh.data, true);
      firstRequest = false;
      lastTry = fresh.receivedAt;
      setLoading(false);
      setError(null);
      // Live cards still poll, just starting one interval out instead of now.
      if (intervalMs > 0) timer = setTimeout(load, intervalMs);
    } else if (fresh?.status === 'missing' && fresh.generation > 0) {
      // The batch already retried this card. Do not fan out into one more
      // request per endpoint; let direct providers or the normal poll recover.
      lastTry = Date.now();
      setLoading(false);
      setError('Card unavailable');
      if (intervalMs > 0) timer = setTimeout(load, intervalMs);
    } else {
      load();
    }
    const resume = (event) => {
      // siteFeed owns reconnection for a batch interrupted by going offline.
      if (fresh?.offline) return;
      if (document.hidden || pausedRef.current) {
        clearTimeout(timer);
        return;
      }
      // A card that never loaded tries again when the visitor comes back, but
      // not each time it is scrolled past.
      if (firstRequest && (event || !lastTry)) {
        load();
        return;
      }
      // A one-shot fetch that already succeeded has nothing to catch up on.
      if (intervalMs <= 0 || pending) return;
      const due = lastTry + intervalMs - Date.now();
      clearTimeout(timer);
      if (due <= 0) load();
      else timer = setTimeout(load, due);
    };
    resumeRef.current = resume;
    window.addEventListener('online', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      alive = false;
      resumeRef.current = null;
      clearTimeout(timer);
      window.removeEventListener('online', resume);
      document.removeEventListener('visibilitychange', resume);
      controller?.abort();
    };
  }, [url, intervalMs, generation, seedStatus]);
  const wasPaused = useRef(paused);
  useEffect(() => {
    if (wasPaused.current && !paused) resumeRef.current?.();
    wasPaused.current = paused;
  }, [paused]);
  return { loading, error };
}
