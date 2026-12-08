/**
 * Archive photos of TUKE in the wall's opening: when the timeline holds at a year that has photos (WallScene.onHold),
 * they come one after another as postcards, the year in big type, and the years run on after the last one. The hold
 * lasts exactly as long as the photos (ARCHIVE.photoSeconds each), so nothing waits for anything here: the images are
 * decoded before the opening (useArchive). A postcard rises where it is free (placeCard: never over the title, the
 * counters with the year, the QR code or the buttons; as few lit places covered as possible) and fades out where it
 * is: an archive photo belongs to a year, not to a place, so it does not fly out of a star and the globe never stops
 * or turns for it. Since feedback 2 fix (2026-12-08) it never covers Košice's star either (its ring is an obstacle,
 * WallScene.originPoints: on the flat map also along the ceremony's zoom to where it lands): on the zoomed map of the
 * early decades that star is the only light. One size for all photos of an opening (the smallest that fitted), so
 * they do not jump. Guests' photos and place cards wait while one is up (`stage.archive`); when the lights go out, the
 * scene changes or the page leaves, a shown photo goes at once.
 *
 * slotOf: the seconds of a photo's share of the hold, as the opening planned it (holdsOf with the same function;
 * default ARCHIVE.photoSeconds); the postcard is fully in for the slot minus its fly-in, fly-out and the gap. onEnter:
 * the postcard starts to fly in (the ceremonial opening speaks its sentence from then on, see photoSlotSeconds).
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { ARCHIVE } from '@ples/shared/constants';
import type { WallScene } from '../globe/core.ts';
import type { ReadyArchivePhoto } from '../lib/useArchive.ts';
import type { Box, Stage } from './PlaceSpotlight.tsx';
import { pictureSize, placeCard, ringBox, SCALES, tiltOf } from './postcard.ts';
import './photo-moments.css';

const CARD_WAIT_MS = 1500; // a place card on screen gets this long to leave

/** photos: the list the running opening planned its holds for (set by Wall right before setCooperation) */
export function ArchiveMoments({ scene, photos, stage, obstacles, slotOf, onEnter }: {
  scene: WallScene | null; photos: { readonly current: readonly ReadyArchivePhoto[] }; stage: Stage; obstacles: () => Box[];
  slotOf?: (p: ReadyArchivePhoto) => number; onEnter?: (p: ReadyArchivePhoto) => void;
}) {
  const [shown, setShown] = useState<{ photo: ReadyArchivePhoto; size: { pw: number; ph: number } } | null>(null);
  const card = useRef<HTMLElement>(null);
  /** resolves when the postcard of this id is in the page (to be measured) */
  const rendered = useRef<{ id: string; resolve: () => void } | null>(null);
  useLayoutEffect(() => {
    const wait = rendered.current;
    if (shown && wait && wait.id === shown.photo.id) { rendered.current = null; wait.resolve(); }
  }, [shown]);
  const obstaclesRef = useRef(obstacles);
  obstaclesRef.current = obstacles;
  const slotRef = useRef(slotOf);
  slotRef.current = slotOf;
  const enterRef = useRef(onEnter);
  enterRef.current = onEnter;

  useEffect(() => {
    if (!scene) return;
    let run = 0; // the running sequence; a new hold or the cleanup ends the old one
    let lastYear = Infinity; // a hold at an earlier year = a new opening: the size starts over
    let scale = 1;
    const timers = new Set<number>();
    const sleep = (ms: number) => new Promise<void>(resolve => {
      const id = window.setTimeout(() => { timers.delete(id); resolve(); }, ms);
      timers.add(id);
    });

    const clear = () => {
      run++;
      for (const id of timers) clearTimeout(id);
      timers.clear();
      card.current?.getAnimations().forEach(a => a.cancel());
      card.current?.classList.remove('on');
      rendered.current = null;
      stage.archive = false;
      setShown(null);
    };

    const play = async (year: number) => {
      clear();
      const me = run;
      const live = () => run === me;
      if (year <= lastYear) scale = 1;
      lastYear = year;
      const list = photos.current.filter(p => p.year === year).slice(0, ARCHIVE.perYear);
      if (!list.length) return;
      stage.archive = true;
      const slot = slotRef.current ?? (() => ARCHIVE.photoSeconds);
      let slotEnd = performance.now();
      for (const [i, photo] of list.entries()) {
        const slotMs = slot(photo) * 1000;
        const slotStart = slotEnd;
        slotEnd = slotStart + slotMs; // the hold's share of this photo
        // fully in: ARCHIVE.showMs for a normal slot, never less for any slot of photoSlotSeconds (≥ ARCHIVE.photoSeconds)
        const showMs = Math.max(0, slotMs - ARCHIVE.enterMs - ARCHIVE.leaveMs - ARCHIVE.gapMs);
        // a place card gives way first (it sees stage.archive)
        for (let waited = 0; stage.card && waited < CARD_WAIT_MS; waited += 100) { await sleep(100); if (!live()) return; }
        const flat = scene.flat();
        await new Promise<void>(resolve => {
          rendered.current = { id: photo.id, resolve };
          setShown({ photo, size: pictureSize(photo, flat) });
        });
        if (!live()) return;
        const el = card.current;
        const lit = [...scene.visibleCoop(), ...scene.guestPlaces()].map(q => scene.screenPoint(q.lat, q.lon)).filter(q => q.facing > 0);
        // Košice's star stays visible: on the zoomed map of the early decades it is the only light, and the ceremony's
        // zoom may still be carrying it to where it lands (its ring an obstacle, so it does not pull the card near)
        const keep = [...obstaclesRef.current(), ...scene.originPoints().map(ringBox)];
        const spot = el && placeCard(el.offsetWidth, el.offsetHeight, [], keep, lit, flat ? null : scene.disc(),
          SCALES.filter(s => s <= scale + 1e-9));
        if (el && spot) {
          scale = spot.scale;
          const w = el.offsetWidth, h = el.offsetHeight;
          // transform-origin is the middle: translate puts the unscaled box, scale shrinks it around its middle
          const at = `translate(${Math.round(spot.x - (w * (1 - spot.scale)) / 2)}px, ${Math.round(spot.y - (h * (1 - spot.scale)) / 2)}px)`;
          const to = `${at} scale(${spot.scale}) rotate(${tiltOf(photo.id)}deg)`;
          const from = `${at} scale(${spot.scale * 0.92}) rotate(${tiltOf(photo.id) * 1.8}deg)`;
          el.style.transform = to;
          el.classList.add('on');
          el.animate([{ transform: from, opacity: 0 }, { transform: to, opacity: 1 }],
            { duration: ARCHIVE.enterMs, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
          enterRef.current?.(photo); // its sentence starts with the fly-in
          // rendering and measuring took a moment: shown that much shorter, so it has gone before the year moves on
          const late = Math.min(showMs / 2, Math.max(0, performance.now() - slotStart));
          await sleep(ARCHIVE.enterMs + showMs - late);
          if (!live()) return;
          el.animate([{ transform: to, opacity: 1 }, { transform: `${at} scale(${spot.scale * 0.96}) rotate(${tiltOf(photo.id)}deg)`, opacity: 0 }],
            { duration: ARCHIVE.leaveMs, easing: 'cubic-bezier(0.5, 0, 0.75, 0)', fill: 'forwards' });
          await sleep(ARCHIVE.leaveMs);
          if (!live()) return;
          el.classList.remove('on');
        } // no room on this screen: the hold just passes
        setShown(null);
        // the gap, and whatever is left of this photo's share (so the last one ends with the hold)
        const left = slotEnd - performance.now();
        if (i < list.length - 1 && left > 0) await sleep(left);
        if (!live()) return;
      }
      stage.archive = false;
    };

    // the lights go out (the cycle) or the scene changes: a shown photo leaves at once
    const watch = window.setInterval(() => { if (stage.archive && scene.busy() && !scene.revealing()) clear(); }, 250);
    scene.onHold = year => { void play(year); };
    return () => {
      clearInterval(watch);
      if (scene.onHold) scene.onHold = undefined;
      clear();
    };
  }, [scene, stage, photos]);

  if (!shown) return null;
  const style = { '--pw': `${shown.size.pw}px`, '--ph': `${shown.size.ph}px` } as CSSProperties;
  const { photo } = shown;
  return (
    <figure ref={card} key={photo.id} className="photo-card archive" style={style} role="status" aria-live="polite">
      <div className="photo-frame"><img src={photo.src} alt="" /></div>
      <figcaption>
        <span className="photo-kicker">✦ Z archívu TUKE</span>
        <span className="archive-head"><span className="archive-year">{photo.year}</span><b>{photo.caption}</b></span>
        {photo.credit && <span className="photo-meta archive-credit">{photo.credit}</span>}
      </figcaption>
    </figure>
  );
}
