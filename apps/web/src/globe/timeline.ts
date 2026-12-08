/**
 * The schedule of the wall's opening: every year from the founding of TUKE to today gets its moment, longer when more
 * places light up in it, and a year with archive photos holds for them after its places have landed. Pure (no three.js),
 * so it is tested on its own (timeline.test.ts, npm test).
 */

/** Seconds a beam needs from Košice to a place. */
export const beamSeconds = (km: number) => 0.6 + km / 8000;

const YEAR_EMPTY = 0.09; // s for a year without new places
const YEAR_BASE = 0.16; // s for a year with new places …
const YEAR_PER_PLACE = 0.018; // … plus this per place
const YEAR_MAX = 1.6; // s at most for one year
const MILESTONE_HOLD = 2.4; // s at least for a year with a milestone, so it can be read (they follow each other 1966–1991)
const LAUNCH_WINDOW = 3; // a beam leaves at most this many years before the year it lands in (the years before stretch)

export interface TimelinePlace { id: string; distanceKm: number }
/** One year of the opening. holdAt: when its archive photos start (after its places have landed); null without photos. */
export interface YearSlot { year: number; start: number; end: number; holdAt: number | null }

/**
 * The years first … last from `start` (seconds on the scene's clock) and when each place lands. perYear: the places
 * of each year, nearest first. holds: seconds of archive photos per year (a milestone's minimum gives way to them).
 * minimum: seconds the places' part of a year lasts at least (a narrated sentence), also when the year has a hold.
 */
export function planYears({ start, first, last, perYear, milestones, holds, minimum }: {
  start: number; first: number; last: number; perYear: ReadonlyMap<number, readonly TimelinePlace[]>;
  milestones: ReadonlySet<number>; holds: ReadonlyMap<number, number>; minimum?: ReadonlyMap<number, number>;
}): { years: YearSlot[]; land: Map<string, number> } {
  const years: YearSlot[] = [];
  const land = new Map<string, number>();
  let at = start;
  for (let year = first; year <= last; year++) {
    const list = perYear.get(year) ?? [];
    const hold = holds.get(year) ?? 0;
    // the places' part of the year; the photos come after it (and are longer than any milestone needs)
    let length = list.length ? Math.min(YEAR_MAX, YEAR_BASE + YEAR_PER_PLACE * list.length) : YEAR_EMPTY;
    if (milestones.has(year) && !hold) length = Math.max(length, MILESTONE_HOLD);
    const floor = minimum?.get(year);
    if (floor !== undefined) length = Math.max(length, floor);
    if (list.length && years.length) {
      // a far beam would leave decades early in the quiet years: hold the previous year until it may leave
      const earliest = years[Math.max(0, years.length - LAUNCH_WINDOW)]!.start;
      let s = at;
      list.forEach((p, i) => { s = Math.max(s, earliest + beamSeconds(p.distanceKm) - (length * (i + 0.5)) / list.length); });
      years.at(-1)!.end = s;
      at = s;
    }
    list.forEach((p, i) => land.set(p.id, at + (length * (i + 0.5)) / list.length)); // the beam lands within its year
    years.push({ year, start: at, end: at + length + hold, holdAt: hold ? at + length : null });
    at += length + hold;
  }
  return { years, land };
}

/**
 * When the first place farther than `nearKm` from Košice lands (seconds on the scene's clock), Infinity if none does.
 * The globe keeps still on Europe until shortly before then: for decades the light reaches only Central Europe (before
 * 1990 Miskolc, Praha, Budapest, Jena), and an opening lasts minutes since the archive photos. A place without a landing
 * time is left out.
 */
export function firstFarLanding(places: readonly TimelinePlace[], land: ReadonlyMap<string, number>, nearKm: number): number {
  let first = Infinity;
  for (const p of places) {
    if (p.distanceKm <= nearKm) continue;
    const at = land.get(p.id);
    if (at !== undefined && at < first) first = at;
  }
  return first;
}
