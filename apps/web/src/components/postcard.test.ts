// npm test: where a postcard goes on the wall (postcard.ts): the scan keeps clear of the obstacles, and Košice's star
// stays visible under an archive photo of the opening (its ring an obstacle: where it is now and along the ceremony's
// zoom to where the zoom lands)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distance, inside, overlaps, placeCard, ringBox } from './postcard.ts';

// placeCard scans the window: a wall of 1280 × 720
Object.assign(globalThis, { innerWidth: 1280, innerHeight: 720 });

const boxOf = (spot: { x: number; y: number; scale: number }, w: number, h: number) =>
  ({ left: spot.x, top: spot.y, right: spot.x + w * spot.scale, bottom: spot.y + h * spot.scale });

test('ringBox: the light and RING (30) px around it, as a guest\'s light keeps free', () => {
  assert.deepEqual(ringBox({ x: 100, y: 80 }), { left: 70, top: 50, right: 130, bottom: 110 });
});

test('placeCard on a free wall: full size, at the first place of the scan (top left)', () => {
  assert.deepEqual(placeCard(200, 100, [], [], [], null), { x: 16, y: 16, scale: 1 });
});

test('placeCard: a star\'s ring among the obstacles stays free, and the card goes right beside it at full size', () => {
  const kosice = { x: 100, y: 80 }; // inside the first place of the scan
  const spot = placeCard(200, 100, [], [ringBox(kosice)], [], null);
  assert.ok(spot);
  assert.equal(spot.scale, 1);
  const box = boxOf(spot, 200, 100);
  assert.ok(!overlaps(box, ringBox(kosice)), 'the ring stays free');
  assert.ok(distance(kosice.x, kosice.y, box) < 80, 'right beside it');
});

test('placeCard: the ceremony\'s zoomed map at 1280 × 720 (as measured): no archive photo over Košice', () => {
  const title = { left: 330, top: 29, right: 950, bottom: 110 }; // the title's text
  const counters = { left: 32, top: 330, right: 250, bottom: 684 }; // the year and the counters, bottom left
  const w = 414, h = 385; // a postcard of a landscape photo
  const landed = { x: 640, y: 417 }; // Košice where the ceremony's zoom lands
  // without its ring the scan's first free place is right of the counters, under the title: over Košice
  const before = placeCard(w, h, [], [title, counters], [], null);
  assert.ok(before);
  assert.ok(inside(landed.x, landed.y, boxOf(before, w, h)), 'the finding: Košice under the postcard');
  // a silent ceremony places it while the zoom still flies: Košice's way from where it is now to where it lands
  const now = { x: 701, y: 277 };
  const way = Array.from({ length: 13 }, (_, i) => ({ x: now.x + ((landed.x - now.x) * i) / 12, y: now.y + ((landed.y - now.y) * i) / 12 }));
  const spot = placeCard(w, h, [], [title, counters, ...way.map(ringBox)], [], null);
  assert.ok(spot);
  assert.equal(spot.scale, 1, 'still full size: beside Košice there is room');
  const box = boxOf(spot, w, h);
  for (const p of way) assert.ok(!overlaps(box, ringBox(p)), `Košice stays visible at ${p.x.toFixed(0)}, ${p.y.toFixed(0)}`);
  assert.ok(!overlaps(box, title, 14) && !overlaps(box, counters, 14), 'the obstacles as before');
});
