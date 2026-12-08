// npm test: the timeline of the wall's opening (planYears), with and without archive holds, and when its light first
// leaves Europe (firstFarLanding: the globe keeps still until then).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstFarLanding, planYears, type TimelinePlace } from './timeline.ts';

/** The schedule loop of core.ts before the archive (2026-12-08), verbatim: the oracle for "no holds". */
function oldLoop(start: number, first: number, last: number, perYear: Map<number, TimelinePlace[]>, milestones: Set<number>) {
  const YEAR_EMPTY = 0.09, YEAR_BASE = 0.16, YEAR_PER_PLACE = 0.018, YEAR_MAX = 1.6, MILESTONE_HOLD = 2.4, LAUNCH_WINDOW = 3;
  const beamSeconds = (km: number) => 0.6 + km / 8000;
  const years: { year: number; start: number; end: number }[] = [];
  const land = new Map<string, number>();
  let at = start;
  for (let year = first; year <= last; year++) {
    const list = perYear.get(year) ?? [];
    let length = list.length ? Math.min(YEAR_MAX, YEAR_BASE + YEAR_PER_PLACE * list.length) : YEAR_EMPTY;
    if (milestones.has(year)) length = Math.max(length, MILESTONE_HOLD);
    if (list.length && years.length) {
      const earliest = years[Math.max(0, years.length - LAUNCH_WINDOW)]!.start;
      let s = at;
      list.forEach((p, i) => { s = Math.max(s, earliest + beamSeconds(p.distanceKm) - (length * (i + 0.5)) / list.length); });
      years.at(-1)!.end = s;
      at = s;
    }
    list.forEach((p, i) => land.set(p.id, at + (length * (i + 0.5)) / list.length));
    years.push({ year, start: at, end: at + length });
    at += length;
  }
  return { years, land };
}

const fixture = () => new Map<number, TimelinePlace[]>([
  [1953, [{ id: 'a', distanceKm: 200 }]],
  [1955, [{ id: 'b', distanceKm: 9000 }, { id: 'c', distanceKm: 12000 }]],
  [1960, [{ id: 'd', distanceKm: 800 }]],
]);
const base = { start: 10, first: 1952, last: 1962, milestones: new Set([1952, 1957]) };

test('no holds = today\'s schedule', () => {
  const perYear = fixture();
  const old = oldLoop(base.start, base.first, base.last, perYear, base.milestones);
  const now = planYears({ ...base, perYear, holds: new Map() });
  assert.deepEqual(now.years.map(({ year, start, end }) => ({ year, start, end })), old.years);
  assert.deepEqual([...now.land], [...old.land]);
  assert.ok(now.years.every(y => y.holdAt === null));
});

test('a hold stretches its year', () => {
  const perYear = new Map([[1955, [{ id: 'x', distanceKm: 100 }, { id: 'y', distanceKm: 150 }]]]);
  const { years, land } = planYears({ ...base, milestones: new Set(), perYear, holds: new Map([[1955, 6]]) });
  const y = years.find(s => s.year === 1955)!;
  const places = 0.16 + 0.018 * 2;
  assert.ok(Math.abs(y.end - y.start - (places + 6)) < 1e-9);
  assert.ok(Math.abs(y.holdAt! - y.start - places) < 1e-9);
  assert.ok(land.get('x')! < y.holdAt! && land.get('y')! < y.holdAt!);
  assert.equal(years.find(s => s.year === 1956)!.start, y.end);
});

test('milestone with a hold', () => {
  const { years } = planYears({ ...base, perYear: new Map(), milestones: new Set([1957]), holds: new Map([[1957, 12]]) });
  const y = years.find(s => s.year === 1957)!;
  assert.ok(Math.abs(y.end - y.start - (0.09 + 12)) < 1e-9);
});

test('empty year with a hold', () => {
  const { years } = planYears({ ...base, perYear: new Map(), milestones: new Set(), holds: new Map([[1953, 6]]) });
  const y = years.find(s => s.year === 1953)!;
  assert.ok(Math.abs(y.end - y.start - 6.09) < 1e-9);
  assert.ok(Math.abs(y.holdAt! - y.start - 0.09) < 1e-9);
});

test('total grows by the sum of holds', () => {
  const holds = new Map([[1953, 6], [1957, 12], [1960, 6]]);
  const without = planYears({ ...base, perYear: fixture(), holds: new Map() }).years.at(-1)!.end;
  const withHolds = planYears({ ...base, perYear: fixture(), holds }).years.at(-1)!.end;
  // 1957 is a milestone: its hold replaces the 2.4 s milestone minimum (an empty year: 0.09 s + 12 s)
  assert.ok(Math.abs(withHolds - without - (6 + 12 + 6 - (2.4 - 0.09))) < 1e-6, `${withHolds - without}`);
});

test('minimum stretches the places part, also with a hold', () => {
  const { years } = planYears({ ...base, milestones: new Set(), perYear: new Map(), holds: new Map([[1966, 6]]), minimum: new Map([[1966, 5]]), last: 1967 });
  const y = years.find(s => s.year === 1966)!;
  assert.ok(Math.abs(y.holdAt! - y.start - 5) < 1e-9);
  assert.ok(Math.abs(y.end - y.start - 11) < 1e-9);
});

test('minimum never shortens a longer year', () => {
  const { years } = planYears({ ...base, perYear: new Map(), milestones: new Set([1957]), holds: new Map(), minimum: new Map([[1957, 1]]) });
  const y = years.find(s => s.year === 1957)!;
  assert.ok(Math.abs(y.end - y.start - 2.4) < 1e-9);
});

const places: TimelinePlace[] = [
  { id: 'miskolc', distanceKm: 80 },
  { id: 'praha', distanceKm: 530 },
  { id: 'lisboa', distanceKm: 2900 },
  { id: 'tokyo', distanceKm: 8900 },
  { id: 'boston', distanceKm: 7100 },
];

test('firstFarLanding: all near → Infinity', () => {
  const land = new Map([['miskolc', 14], ['praha', 40], ['lisboa', 90]]);
  assert.equal(firstFarLanding(places.slice(0, 3), land, 3000), Infinity);
  assert.equal(firstFarLanding([], new Map(), 3000), Infinity);
});

test('firstFarLanding: the earliest landing of a far place, whatever lands near before or after it', () => {
  // an earlier near place (Miskolc 14) and a later near place (Lisboa 130) do not count; Boston lands before Tokyo
  const land = new Map([['miskolc', 14], ['praha', 40], ['tokyo', 125], ['boston', 110], ['lisboa', 130]]);
  assert.equal(firstFarLanding(places, land, 3000), 110);
  // the limit itself is near: a place exactly NEAR_KM away does not start the turning
  assert.equal(firstFarLanding([{ id: 'x', distanceKm: 3000 }], new Map([['x', 5]]), 3000), Infinity);
});

test('firstFarLanding: a far place without a landing time is ignored', () => {
  const land = new Map([['miskolc', 14], ['tokyo', 125]]); // Boston has no landing
  assert.equal(firstFarLanding(places, land, 3000), 125);
  assert.equal(firstFarLanding(places, new Map([['miskolc', 14]]), 3000), Infinity);
});
