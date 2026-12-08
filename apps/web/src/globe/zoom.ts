/**
 * The flat map's camera as pure functions (no three.js; tested in zoom.test.ts): how a part of the world fills the
 * screen area, where a point of it is on screen, and the ceremonial opening's zoom from the whole world to the start
 * around Košice. The zoom looks even
 * whatever the screen's shape: the scale changes geometrically (every moment zooms by the same factor at the same
 * pace) about the one point of the map that stays put on screen, so it never kinks where a box stops fitting by its
 * height and starts fitting by its width.
 */

/** A part of the world in scene units (x to the east, y to the north). */
export interface Box { x0: number; y0: number; x1: number; y1: number }

/** What the camera shows: pixels per scene unit and the scene point in the middle of the screen area. */
export interface Shot { scale: number; x: number; y: number }

/** A box as large as it fits into an area of w × h pixels, its middle in the area's middle. */
export function fit(box: Box, w: number, h: number): Shot {
  return { scale: Math.min(w / (box.x1 - box.x0), h / (box.y1 - box.y0)), x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 };
}

/** The screen area the map is fitted into: its top left corner inside the map's element and its size, in pixels. */
export interface Area { x: number; y: number; w: number; h: number }

/**
 * Where a point of the map (scene units) is on screen while the camera shows a shot in an area: pixels from the top
 * left of the map's element, y down (the shot's middle in the area's middle, scale pixels per unit, north up).
 */
export function toScreen(shot: Shot, area: Area, x: number, y: number): { x: number; y: number } {
  return { x: area.x + area.w / 2 + (x - shot.x) * shot.scale, y: area.y + area.h / 2 - (y - shot.y) * shot.scale };
}

/** The box of the area's shape that a shot shows (fit() of it gives the shot back). */
export function boxOf(shot: Shot, w: number, h: number): Box {
  const rx = w / (2 * shot.scale), ry = h / (2 * shot.scale);
  return { x0: shot.x - rx, x1: shot.x + rx, y0: shot.y - ry, y1: shot.y + ry };
}

/** Eases in and out (smoothstep): 0 → 0, 1 → 1, standing still at both ends; clamped outside 0–1. */
export function ease(p: number): number {
  const k = Math.min(1, Math.max(0, p));
  return k * k * (3 - 2 * k);
}

/** a^(1−e) · b^e: from a to b by the same factor at every step (exactly a at 0 and b at 1). */
export function geometric(a: number, b: number, e: number): number {
  return e <= 0 ? a : e >= 1 ? b : a * Math.pow(b / a, e);
}

/**
 * The shot at (eased) progress e from one shot to another: the scale geometric, the middle moving so that one point of
 * the map keeps its place on screen (a plain zoom into it, no swing); with equal scales a straight pan.
 */
export function between(from: Shot, to: Shot, e: number): Shot {
  if (e <= 0) return { ...from };
  if (e >= 1) return { ...to };
  const ratio = to.scale / from.scale;
  const scale = geometric(from.scale, to.scale, e);
  // the share of the way the middle has gone: the fixed point P keeps (P − middle) · scale, so the middle moves by
  // (1 − from.scale / scale) of what it moves in all, along the straight line between the two middles
  const share = Math.abs(Math.log(ratio)) < 1e-9 ? e : (1 - from.scale / scale) / (1 - 1 / ratio);
  return { scale, x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share };
}
