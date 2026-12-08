// npm test: the flat map's camera as pure functions (zoom.ts): how a box fills the screen area, and the ceremonial
// opening's zoom from the whole world to the start around Košice (eased, the scale geometric, about a fixed point).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { between, boxOf, ease, fit, geometric, toScreen, type Box, type Shot } from './zoom.ts';

const close = (got: number, want: number, eps = 1e-9) => assert.ok(Math.abs(got - want) <= eps * Math.max(1, Math.abs(want)), `${got} ≠ ${want}`);
const sameShot = (got: Shot, want: Shot, eps = 1e-9) => { close(got.scale, want.scale, eps); close(got.x, want.x, eps); close(got.y, want.y, eps); };

// an area of 1000 × 500 px; the whole world (2000 × 1040 units, bound by the height there) and a start box around a
// place up and to the right of the world's middle (240 × 100 units, bound by the width): the binding axis changes
const W = 1000, H = 500;
const WORLD: Box = { x0: -1000, x1: 1000, y0: -520, y1: 520 };
const START: Box = { x0: 180, x1: 420, y0: 200, y1: 300 };
/** the zoom as MapScene runs it: progress p over its time */
const flight = (p: number, from = WORLD, to = START) => between(fit(from, W, H), fit(to, W, H), ease(p));
const steps = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n);

test('fit: as large as fits, the box\'s middle in the area\'s middle', () => {
  sameShot(fit(WORLD, W, H), { scale: 500 / 1040, x: 0, y: 0 }); // the height binds
  sameShot(fit(START, W, H), { scale: 1000 / 240, x: 300, y: 250 }); // the width binds
});

test('boxOf: the box of the area\'s shape that a shot shows; fitted again it gives the shot back', () => {
  const shot = { scale: 2, x: 30, y: -10 };
  assert.deepEqual(boxOf(shot, W, H), { x0: -220, x1: 280, y0: -135, y1: 115 });
  sameShot(fit(boxOf(shot, W, H), W, H), shot);
});

test('ease: 0 → 0, 1 → 1, clamped outside, half way at the middle, standing still at both ends', () => {
  assert.equal(ease(0), 0);
  assert.equal(ease(1), 1);
  assert.equal(ease(-0.5), 0);
  assert.equal(ease(1.5), 1);
  close(ease(0.5), 0.5);
  const h = 1e-4;
  assert.ok((ease(h) - ease(0)) / h < 1e-3, 'slope at the start');
  assert.ok((ease(1) - ease(1 - h)) / h < 1e-3, 'slope at the end');
  const values = steps(100).map(ease);
  for (let i = 1; i < values.length; i++) assert.ok(values[i]! > values[i - 1]!, `rises at ${i}`);
});

test('geometric: a^(1−e) · b^e, exact at both ends', () => {
  assert.equal(geometric(2, 8, 0), 2);
  assert.equal(geometric(2, 8, 1), 8);
  close(geometric(2, 8, 0.5), 4);
  close(geometric(2, 8, 1 / 3), 2 ** (5 / 3)); // 2^(2/3) · 8^(1/3)
});

test('the zoom: progress ≤ 0 shows the box it leaves (the world), ≥ 1 the box it lands on, exactly', () => {
  for (const p of [-1, 0]) assert.deepEqual(flight(p), fit(WORLD, W, H));
  for (const p of [1, 2]) assert.deepEqual(flight(p), fit(START, W, H));
});

test('the zoom: the scale is geometric in the eased progress (no kink where the binding axis changes)', () => {
  const s0 = fit(WORLD, W, H).scale, s1 = fit(START, W, H).scale;
  close(flight(0.5).scale, Math.sqrt(s0 * s1)); // the eased middle: the geometric mean
  for (const p of steps(40)) {
    const e = ease(p);
    close(Math.log(flight(p).scale), (1 - e) * Math.log(s0) + e * Math.log(s1));
  }
});

test('the zoom: the view only narrows and its middle moves steadily, straight to the target', () => {
  const c0 = fit(WORLD, W, H), c1 = fit(START, W, H);
  let last = flight(0);
  for (const p of steps(200).slice(1)) {
    const shot = flight(p);
    assert.ok(W / shot.scale < W / last.scale, `narrows at ${p}`);
    const d = Math.hypot(c1.x - shot.x, c1.y - shot.y), dLast = Math.hypot(c1.x - last.x, c1.y - last.y);
    assert.ok(d < dLast, `nearer at ${p}`);
    // on the straight line from the start's middle to the target's
    assert.ok(Math.abs((shot.x - c0.x) * (c1.y - c0.y) - (shot.y - c0.y) * (c1.x - c0.x)) < 1e-6, `straight at ${p}`);
    last = shot;
  }
});

test('the zoom: one point of the map stays put on screen (a plain zoom, no swing)', () => {
  const a = fit(WORLD, W, H), b = fit(START, W, H);
  // the point whose offset from the middle, in pixels, is the same in both shots
  const px = (a.x * a.scale - b.x * b.scale) / (a.scale - b.scale), py = (a.y * a.scale - b.y * b.scale) / (a.scale - b.scale);
  for (const p of steps(20)) {
    const shot = flight(p);
    close((px - shot.x) * shot.scale, (px - a.x) * a.scale, 1e-9);
    close((py - shot.y) * shot.scale, (py - a.y) * a.scale, 1e-9);
  }
});

test('the zoom: no jump at either end', () => {
  const h = 1e-4;
  for (const [p, q] of [[0, h], [1 - h, 1]] as const) {
    const a = flight(p), b = flight(q);
    // a step of h in progress moves the view by far less than h of the way (the easing stands still there; without
    // it the scale would change by ~2e-4 and the middle move by ~0.1 units here)
    assert.ok(Math.abs(Math.log(b.scale / a.scale)) < 1e-5, `scale at ${p}`);
    assert.ok(Math.hypot(b.x - a.x, b.y - a.y) < 1e-3, `middle at ${p}`);
  }
});

test('between: equal scales pan straight, in step with the eased progress', () => {
  sameShot(between({ scale: 2, x: 0, y: 0 }, { scale: 2, x: 10, y: -4 }, 0.25), { scale: 2, x: 2.5, y: -1 });
});

test('between: zooming out runs the same path backwards', () => {
  for (const e of steps(10)) sameShot(between(fit(START, W, H), fit(WORLD, W, H), 1 - e), between(fit(WORLD, W, H), fit(START, W, H), e), 1e-9);
});

// the screen area inside the map's element (below the title, beside the gutters): W × H px from (40, 60)
const AREA = { x: 40, y: 60, w: W, h: H };

test('toScreen: the shot\'s middle in the area\'s middle, scale px per unit, east to the right, north up', () => {
  const shot = { scale: 2, x: 30, y: -10 };
  assert.deepEqual(toScreen(shot, AREA, 30, -10), { x: 540, y: 310 });
  assert.deepEqual(toScreen(shot, AREA, 31, -10), { x: 542, y: 310 });
  assert.deepEqual(toScreen(shot, AREA, 30, -9), { x: 540, y: 308 });
});

test('toScreen: a fitted box fills the area along its binding axis', () => {
  const world = fit(WORLD, W, H); // the height binds
  close(toScreen(world, AREA, 0, WORLD.y1).y, AREA.y);
  close(toScreen(world, AREA, 0, WORLD.y0).y, AREA.y + H);
  const start = fit(START, W, H); // the width binds
  close(toScreen(start, AREA, START.x0, 0).x, AREA.x);
  close(toScreen(start, AREA, START.x1, 0).x, AREA.x + W);
});

test('toScreen: where the zoom lands the start box\'s middle (Košice) is in the area\'s middle, and it goes there straight', () => {
  const k = { x: (START.x0 + START.x1) / 2, y: (START.y0 + START.y1) / 2 };
  const at = (p: number) => toScreen(flight(p), AREA, k.x, k.y);
  assert.deepEqual(at(1), { x: AREA.x + W / 2, y: AREA.y + H / 2 });
  const a = at(0), b = at(1);
  const span = Math.hypot(b.x - a.x, b.y - a.y);
  let last = 0;
  for (const p of steps(40)) {
    const q = at(p);
    // on the straight line from where it was to where the zoom lands, further along at every step
    assert.ok(Math.abs((q.x - a.x) * (b.y - a.y) - (q.y - a.y) * (b.x - a.x)) < 1e-6 * span * span, `straight at ${p}`);
    const along = Math.hypot(q.x - a.x, q.y - a.y);
    assert.ok(along >= last - 1e-9 && along <= span + 1e-9, `on its way at ${p}`);
    last = along;
  }
});
