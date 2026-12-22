import { useCallback, useEffect, useRef, useState } from 'react';
import { playbackProgress } from './playbackClock.js';

const POLL_MS = 10000;
const FOCUS_REFRESH_MS = 2000;
const LIBRARY_MS = 60000;
// Stop running the clock on from a stale response after a connection failure.
const STALE_MS = 15000;

/**
 * The Spotify data, polled. `readProgress()` is the playing track's position now,
 * for whatever shows it to call on its own clock: keeping it in state here would
 * render the whole card several times a second.
 */
export function useSpotifyPlayback(endpoint, seed) {
  const [data, setData] = useState(null);
  const sampleRef = useRef(null);
  const [loading, setLoading] = useState(Boolean(endpoint));
  const [error, setError] = useState(null);
  // Seed from the one-shot /site batch: it carries the library without playback,
  // so the first poll can be the small playback-only request.
  const seedRef = useRef(seed);
  seedRef.current = seed;
  const generation = seed?.generation ?? 0;
  const seedStatus = seed?.status ?? 'missing';

  useEffect(() => {
    if (!endpoint) return;
    if (seedRef.current?.status === 'pending' || seedRef.current?.offline) {
      setLoading(true);
      return undefined;
    }
    let disposed = false;
    let controller;
    let timer;
    let busy = false;
    let lastPollAt = -Infinity;
    let sample;
    sampleRef.current = null;
    let library;
    let libraryAt = -Infinity;
    let failures = 0;
    let retryAt = 0;
    let refreshLibrary = false;
    const playbackUrl = new URL(endpoint, window.location.href);
    playbackUrl.searchParams.set('playback', '1');

    async function poll() {
      clearTimeout(timer);
      if (disposed || busy || document.hidden) return;
      if (Date.now() < retryAt) {
        timer = setTimeout(poll, retryAt - Date.now());
        return;
      }
      busy = true;
      lastPollAt = performance.now();
      controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);
      const full = !library || refreshLibrary || performance.now() - libraryAt >= LIBRARY_MS;
      let delay = POLL_MS;
      try {
        const started = performance.now();
        const response = await fetch(full ? endpoint : playbackUrl.href, {
          signal: controller.signal,
          cache: 'no-store',
        });
        if (!response.ok) {
          if (response.status === 429) {
            const retry = response.headers.get('Retry-After');
            const seconds = Number(retry);
            retryAt =
              Number.isFinite(seconds) && seconds > 0
                ? Date.now() + seconds * 1000
                : Math.max(Date.now() + 30000, Date.parse(retry) || 0);
          }
          throw new Error(`Spotify request failed (${response.status})`);
        }
        const result = await response.json();
        if (result.error || !Object.hasOwn(result, 'status'))
          throw new Error('Invalid Spotify response');
        if (disposed) return;
        const now = performance.now();
        const incoming = result.status || { is_playing: false, item: null };
        if (incoming.error) throw new Error('Spotify playback unavailable');
        const previous = sample?.status;
        const contextChanged = previous?.context?.uri !== incoming.context?.uri;
        const trackChanged = previous?.item?.id !== incoming.item?.id;
        if (!result.playbackOnly) {
          library = result;
          libraryAt = now;
          refreshLibrary = false;
        } else if (
          (sample && (contextChanged || trackChanged)) ||
          (!sample && incoming.context?.type === 'playlist')
        ) {
          refreshLibrary = true;
        }
        // Library requests may have captured playback seconds earlier. Keep the
        // existing clock until the immediate playback-only check completes.
        if (full && sample) {
          if (sample.status.context?.uri === incoming.context?.uri) {
            sample = {
              ...sample,
              status: { ...sample.status, contextPlaylist: incoming.contextPlaylist },
            };
          }
          setData({ ...library, status: sample.status });
          setLoading(false);
          setError(null);
          failures = 0;
          delay = 0;
          return;
        }
        const contextPlaylist =
          incoming.contextPlaylist ||
          (incoming.context?.uri && incoming.context.uri === library?.status?.context?.uri
            ? library.status.contextPlaylist
            : null);
        const status = { ...incoming, contextPlaylist };
        // Only the small playback response has a useful round-trip latency estimate.
        sample = {
          status,
          receivedAt: now,
          latency: result.playbackOnly ? Math.min(1000, (now - started) / 2) : 0,
        };
        setData({ ...library, status });
        sampleRef.current = sample;
        setLoading(false);
        setError(null);
        failures = 0;
        // Recheck shortly after the expected end instead of sitting on a full bar.
        const remaining = (status.item?.duration_ms || 0) - playbackProgress(sample, now);
        if (status.is_playing && remaining > 0)
          delay = Math.max(500, Math.min(POLL_MS, remaining + 150));
        if (full) delay = 0; // Get a fresh clock after slower profile/library work.
      } catch (err) {
        if (!disposed) {
          failures += 1;
          delay = Math.min(30000, POLL_MS * 2 ** Math.min(failures, 4));
          retryAt = Math.max(retryAt, Date.now() + delay);
          setLoading(false);
          setError(err);
        }
      } finally {
        clearTimeout(timeout);
        busy = false;
        if (!disposed && !document.hidden)
          timer = setTimeout(poll, Math.max(delay, retryAt - Date.now()));
      }
    }
    function resume(event) {
      if (document.hidden) {
        clearTimeout(timer);
        return;
      }
      // Focus fires on every click back into the window; a check that started
      // a moment ago is as fresh as a new one would be.
      if (event?.type === 'focus' && performance.now() - lastPollAt < FOCUS_REFRESH_MS) return;
      void poll();
    }
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('focus', resume);
    window.addEventListener('online', resume);
    const primed = seedRef.current;
    const seeded =
      primed?.status === 'ready' &&
      Date.now() - primed.receivedAt < LIBRARY_MS &&
      primed.data &&
      (primed.data.libraryOnly || Object.hasOwn(primed.data, 'status'))
        ? primed.data
        : null;
    if (seeded) {
      library = seeded;
      libraryAt = performance.now() - (Date.now() - primed.receivedAt);
      setData(seeded);
      setLoading(false);
      setError(null);
    } else {
      setData(null);
      setLoading(true);
    }
    void poll();
    return () => {
      disposed = true;
      clearTimeout(timer);
      controller?.abort();
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('focus', resume);
      window.removeEventListener('online', resume);
    };
  }, [endpoint, generation, seedStatus]);

  const readProgress = useCallback(() => {
    const sample = sampleRef.current;
    if (!sample) return 0;
    return playbackProgress(sample, Math.min(performance.now(), sample.receivedAt + STALE_MS));
  }, []);

  return { data, readProgress, loading, error };
}
