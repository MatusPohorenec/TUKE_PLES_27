/**
 * Guest lights of an event for a globe page: one summary request, then the shared live feed every 2 s.
 * The feed is the same for every viewer (the API computes it once per 2 s), each page keeps its own cursor and takes only
 * pins newer than it. Hidden tabs do not poll (usePoll). Every few minutes the summary is loaded again,
 * so lights an admin hid or a guest took back disappear from the wall too. The feed also carries the newest guests'
 * photos (`photos`, for PhotoMoments on the wall).
 * feedWithoutScene: without a scene the feed still polls (event, totals, photos) and nothing is drawn; once a scene
 * is given its summary loads at once (the wall's waiting picture, and the event that decides it before any scene).
 */
import { useEffect, useRef, useState } from 'react';
import { LIMITS } from '@ples/shared/constants';
import type { EventInfo, LivePin, LiveTotals, PhotoFeed } from '@ples/shared';
import type { WallScene } from '../globe/core.ts';
import { api } from './api.ts';
import { usePoll } from './usePoll.ts';
import { eventFromSummary, switchedOff } from './feed.ts';

/** Same place = same star; summary and live feed both carry the place coordinates. */
export const pinKey = (p: { countryCode: string; lat: number; lon: number }) => `${p.countryCode}:${p.lat.toFixed(2)},${p.lon.toFixed(2)}`;

/** At most this many lights fly in one by one; the rest of a burst (e.g. after the tab was hidden) appears at once. */
const ANIMATED_PER_POLL = 8;
const RESYNC_MS = 5 * 60_000;

export function useGuests(scene: WallScene | null, slug: string, { intervalMs = 2000, feedWithoutScene = false } = {}) {
  const [event, setEvent] = useState<EventInfo | null>(null);
  const [totals, setTotals] = useState<LiveTotals>({ pins: 0, places: 0, countries: 0 });
  const [recent, setRecent] = useState<LivePin[]>([]);
  const [available, setAvailable] = useState(true);
  const [photos, setPhotos] = useState<PhotoFeed | null>(null);
  const cursor = useRef<number | null>(null);
  const synced = useRef(0); // when the summary was loaded
  const seen = useRef(0); // newest pin this page has shown, so a resync does not fly the same light in twice
  const shown = useRef(0); // lights on the wall: the summary's count plus every new light from the feed since
  // once the live feed has answered, the counters and the event follow it alone: a resync's summary may be a moment
  // older than the feed, and the counters must not step back while lights pour in
  const fed = useRef(false);
  // the scene of the latest render: an answer that arrives after the scene changed (or was taken away) draws nothing
  const current = useRef(scene);
  current.current = scene;

  useEffect(() => { cursor.current = null; seen.current = 0; fed.current = false; }, [scene, slug]);

  usePoll(async () => {
    if (!scene && !feedWithoutScene) return;
    try {
      if (!scene) {
        // only the feed: the cursor stays unset, so a scene given later starts from the summary
        const live = await api.live(slug);
        setEvent(live.event);
        setTotals(live.totals);
        const next = live.photos ?? null;
        setPhotos(prev => (prev && next && prev.total === next.total && prev.latest.map(p => p.id).join() === next.latest.map(p => p.id).join() ? prev : next));
        setAvailable(true);
        return;
      }
      if (Date.now() - synced.current > RESYNC_MS) cursor.current = null;
      if (cursor.current === null) {
        const s = await api.summary(slug);
        if (current.current !== scene) return;
        scene.setGuests(s.places.map(p => ({ key: pinKey(p), name: p.name, countryCode: p.countryCode, lat: p.lat, lon: p.lon, count: p.count })));
        cursor.current = s.cursor;
        seen.current = Math.max(seen.current, s.cursor);
        shown.current = s.totals.pins;
        synced.current = Date.now();
        if (!fed.current) {
          // the event comes from the feed once known: this summary may predate an admin's change (eventFromSummary)
          setEvent(e => eventFromSummary(e, s.event));
          setTotals(s.totals);
        }
      } else {
        const live = await api.live(slug);
        if (current.current !== scene) return;
        fed.current = true;
        const since = cursor.current;
        const fresh = live.pins.filter(p => p.id > since);
        if (fresh.length && live.pins.length >= LIMITS.liveWindow && live.pins[0]!.id > since + 1) {
          // more new lights than the shared window holds: start over from the summary
          cursor.current = null;
        } else if (fresh.length) {
          const unseen = fresh.filter(p => p.id > seen.current);
          const quiet = [...fresh.filter(p => p.id <= seen.current), ...unseen.slice(0, -ANIMATED_PER_POLL)];
          const animated = unseen.slice(-ANIMATED_PER_POLL);
          if (quiet.length) scene.addGuests(quiet.map(p => ({ ...p, key: pinKey(p) })));
          if (animated.length) scene.addGuestArrivals(animated.map(p => ({ ...p, key: pinKey(p) })));
          if (unseen.length) setRecent(r => [...unseen.slice().reverse(), ...r].slice(0, 4));
          cursor.current = fresh.at(-1)!.id;
          seen.current = Math.max(seen.current, cursor.current);
          shown.current += fresh.length;
        }
        // the feed only brings new lights: fewer (or more) in total means a guest took lights back or an admin hid
        // (or showed) some, so the wall reloads the summary now instead of at the next resync, and the names of
        // lights that left the feed leave the list
        if (cursor.current !== null && live.totals.pins !== shown.current) {
          cursor.current = null;
          // a window that is not full holds every light; a full one says nothing about lights older than it
          const inFeed = new Set(live.pins.map(p => p.id));
          const oldest = live.pins.length >= LIMITS.liveWindow ? live.pins[0]!.id : -Infinity;
          setRecent(r => r.filter(p => inFeed.has(p.id) || p.id < oldest));
        }
        setEvent(live.event);
        setTotals(live.totals);
        // a new object only when something changed (an API older than the photos sends none)
        const next = live.photos ?? null;
        setPhotos(prev => (prev && next && prev.total === next.total && prev.latest.map(p => p.id).join() === next.latest.map(p => p.id).join() ? prev : next));
      }
      setAvailable(true);
    } catch (err) {
      // 503 = no database yet: the cooperation globe keeps running without guest lights
      setAvailable(false);
      // 404 = the event is switched off: a state, not an outage, so the poll keeps its pace (switchedOff)
      if (switchedOff(err)) return;
      throw err;
    }
  }, intervalMs, feedWithoutScene || Boolean(scene), feedWithoutScene ? scene : undefined);

  return { event, totals, recent, available, photos };
}
