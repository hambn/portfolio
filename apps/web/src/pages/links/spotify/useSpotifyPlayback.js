import { useCallback, useEffect, useRef, useState } from 'react';
import { onListeningChange } from './listening.js';
import { playbackProgress } from './playbackClock.js';

// Each check is a request to the Worker, and the clock runs by itself between
// them. A track is looked at again when it ends; what happens in between
// usually arrives by listening.js, and these are for when it does not.
const PLAYING_MS = 30000;
const IDLE_MS = 60000;
// A track past its end that is still reported as playing.
const OVERDUE_MS = 5000;
// Spotify's own API learns of a change a little after Discord does.
const HEARD_MS = 1200;
const FOCUS_REFRESH_MS = 10000;
const LIBRARY_MS = 10 * 60000;
// Stop running the clock on from a stale response after a connection failure.
const STALE_MS = 45000;

/**
 * The Spotify data, polled only while the card is `onScreen`.
 * `readProgress()` is the playing track's position now,
 * for whatever shows it to call on its own clock: keeping it in state here would
 * render the whole card several times a second.
 */
export function useSpotifyPlayback(endpoint, seed, onScreen) {
  const [data, setData] = useState(null);
  const sampleRef = useRef(null);
  const [loading, setLoading] = useState(Boolean(endpoint));
  const [error, setError] = useState(null);
  // Seed from the one-shot /site batch: it carries the library without playback,
  // so the first poll can be the small playback-only request.
  const seedRef = useRef(seed);
  seedRef.current = seed;
  const onScreenRef = useRef(onScreen);
  onScreenRef.current = onScreen;
  const resumeRef = useRef(null);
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
    const resting = () => document.hidden || !onScreenRef.current;
    const nextCheck = (now) => {
      if (!sample?.status.is_playing) return IDLE_MS;
      const remaining = (sample.status.item?.duration_ms || 0) - playbackProgress(sample, now);
      return remaining > 0 ? Math.min(PLAYING_MS, remaining + 500) : OVERDUE_MS;
    };
    const playbackUrl = new URL(endpoint, window.location.href);
    playbackUrl.searchParams.set('playback', '1');

    async function poll() {
      clearTimeout(timer);
      if (disposed || busy || resting()) return;
      if (Date.now() < retryAt) {
        timer = setTimeout(poll, retryAt - Date.now());
        return;
      }
      busy = true;
      lastPollAt = performance.now();
      controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);
      const full = !library || refreshLibrary || performance.now() - libraryAt >= LIBRARY_MS;
      let delay = IDLE_MS;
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
        // existing clock; the next playback-only check sets it again.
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
          delay = nextCheck(now);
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
        // Get a fresh clock after slower profile/library work, and the recent
        // tracks as soon as they have changed.
        delay = full || refreshLibrary ? 0 : nextCheck(now);
      } catch (err) {
        if (!disposed) {
          failures += 1;
          delay = Math.min(IDLE_MS, 10000 * 2 ** Math.min(failures, 4));
          retryAt = Math.max(retryAt, Date.now() + delay);
          setLoading(false);
          setError(err);
        }
      } finally {
        clearTimeout(timeout);
        busy = false;
        if (!disposed && !resting())
          timer = setTimeout(poll, Math.max(delay, retryAt - Date.now()));
      }
    }
    function resume(event) {
      if (resting()) {
        clearTimeout(timer);
        return;
      }
      // Focus fires on every click back into the window, and the card can be
      // scrolled past again and again: a check from a moment ago still stands.
      const since = performance.now() - lastPollAt;
      if (event?.type !== 'online' && since < FOCUS_REFRESH_MS) {
        clearTimeout(timer);
        timer = setTimeout(poll, FOCUS_REFRESH_MS - since);
        return;
      }
      void poll();
    }
    resumeRef.current = resume;
    const stopListening = onListeningChange(() => {
      if (resting()) return;
      clearTimeout(timer);
      timer = setTimeout(poll, HEARD_MS);
    });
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
      resumeRef.current = null;
      stopListening();
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('focus', resume);
      window.removeEventListener('online', resume);
    };
  }, [endpoint, generation, seedStatus]);

  useEffect(() => resumeRef.current?.(), [onScreen]);

  const readProgress = useCallback(() => {
    const sample = sampleRef.current;
    if (!sample) return 0;
    return playbackProgress(sample, Math.min(performance.now(), sample.receivedAt + STALE_MS));
  }, []);

  return { data, readProgress, loading, error };
}
