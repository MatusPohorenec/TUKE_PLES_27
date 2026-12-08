/**
 * The archive photos of the wall's opening: the list from the API and every image decoded in advance, so a photo is
 * on screen the moment its year holds for it. A photo whose image does not load (in 8 s) is left out, so the timeline
 * never holds for a picture that cannot appear. The first opening after the page loads waits for this at most
 * ARCHIVE.firstWaitMs (`settled`); later openings take what is loaded by then (`reload()` before each; `latest()` is the list as last published).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ARCHIVE } from '@ples/shared/constants';
import type { ArchivePhoto } from '@ples/shared';
import { api, archiveUrl } from './api.ts';
import { yearHolds } from './show.ts';

export type ReadyArchivePhoto = ArchivePhoto & { src: string };

const DECODE_TIMEOUT_MS = 8000;

/** Seconds the timeline holds per year: one slot per photo shown in that year (default ARCHIVE.photoSeconds). */
export function holdsOf(photos: readonly ReadyArchivePhoto[], slot: (p: ReadyArchivePhoto) => number = () => ARCHIVE.photoSeconds): Map<number, number> {
  return yearHolds(photos, slot);
}

/** Resolves true once the image is decoded (and stays in the browser's memory cache), false on error or timeout. */
function decode(img: HTMLImageElement): Promise<boolean> {
  return new Promise(resolve => {
    const timer = window.setTimeout(() => resolve(false), DECODE_TIMEOUT_MS);
    img.decode().then(() => true, () => false).then(ok => { clearTimeout(timer); resolve(ok); });
  });
}

export function useArchive(slug: string, enabled: boolean): { photos: ReadyArchivePhoto[]; settled: boolean; reload(): Promise<void>; latest(): ReadyArchivePhoto[] } {
  const [photos, setPhotos] = useState<ReadyArchivePhoto[]>([]);
  const [settled, setSettled] = useState(!enabled);
  /** decoded images by id + version: kept, so a reload decodes only new or replaced photos */
  const images = useRef(new Map<string, Promise<boolean>>());
  const alive = useRef(true);
  /** the list as last published, read at once (the state reaches the page only with its next render) */
  const published = useRef<ReadyArchivePhoto[]>([]);
  const latest = useCallback(() => published.current, []);

  const reload = useCallback(async () => {
    if (!enabled) return;
    let list: ArchivePhoto[];
    try {
      const res = await api.archive(slug);
      list = res.on ? res.photos : [];
    } catch {
      return; // the API is down: keep what is loaded
    }
    // published as each image is ready (in the list's order), so an opening that starts while one image is still
    // loading takes the others instead of none
    const ready: (ReadyArchivePhoto | null)[] = list.map(() => null);
    const publish = () => {
      const perYear = new Map<number, number>();
      const shown = ready.filter((p): p is ReadyArchivePhoto => {
        if (!p) return false;
        const n = perYear.get(p.year) ?? 0;
        perYear.set(p.year, n + 1);
        return n < ARCHIVE.perYear;
      });
      if (alive.current) { published.current = shown; setPhotos(shown); }
    };
    if (!list.length) publish();
    await Promise.all(list.map(async (p, i) => {
      const src = archiveUrl(slug, p.id, p.v);
      const key = `${p.id}/${p.v}`;
      let done = images.current.get(key);
      if (!done) {
        const img = new Image();
        img.src = src;
        done = decode(img);
        images.current.set(key, done);
        // a failed image is tried again at the next reload
        done.then(ok => { if (!ok) images.current.delete(key); });
      }
      if (await done) ready[i] = { ...p, src };
      publish();
    }));
  }, [slug, enabled]);

  useEffect(() => {
    alive.current = true;
    if (!enabled) { setSettled(true); return; }
    // the first opening waits for the photos, but not for long (the API may be down)
    const timer = window.setTimeout(() => setSettled(true), ARCHIVE.firstWaitMs);
    reload().finally(() => { if (alive.current) setSettled(true); });
    return () => { alive.current = false; clearTimeout(timer); };
  }, [enabled, reload]);

  return { photos, settled, reload, latest };
}
