/**
 * The postcard's layout on the wall, shared by the guests' photos (PhotoMoments) and the archive photos of the
 * opening (ArchiveMoments): how big the picture is, where it goes, and its tilt.
 */
import type { Box } from './PlaceSpotlight.tsx';

const EDGE = 16; // free space kept at the window edges
const PAD = 14; // free space kept around the title, counters and buttons
const RING = 30; // the light itself stays visible
const STEP = 16; // px between the positions tried
const CELL = 24; // px of the grid that counts lit places
export const SCALES = [1, 0.9, 0.8, 0.7, 0.6];
// what a position costs: a postcard 10 % smaller ≈ 7 lit places covered ≈ 1 000 px further from its light
const COST = { smaller: 1000, lit: 15, globe: 220, inGlobe: 2.5, far: 0.1 } as const;

const hash = (id: string) => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
/** A slight tilt of its own for every postcard, between -2.2° and 2.2°, never straight. */
export const tiltOf = (id: string) => (((hash(id) % 9) - 4) * 0.55) || 0.8;

/**
 * The picture's size on the wall (px): large enough to be seen across the hall, within its share of the screen.
 * Phone shapes from 9:16 to 2:1 keep their whole picture; a panorama or a tall screenshot is cropped to them.
 */
export function pictureSize(photo: { width: number; height: number }, flat: boolean): { pw: number; ph: number } {
  const aspect = Math.min(2, Math.max(0.56, photo.width / photo.height));
  const phone = innerWidth <= 760;
  const maxH = innerHeight * (phone ? 0.34 : flat ? 0.42 : 0.46);
  const maxW = innerWidth * (phone ? 0.72 : 0.3);
  let ph = maxH, pw = ph * aspect;
  if (pw > maxW) { pw = maxW; ph = pw / aspect; }
  return { pw: Math.round(pw), ph: Math.round(ph) };
}

/**
 * The box around a light on screen (RING px each way) that a postcard leaves free so the light stays visible: a
 * guest's light along its way (placeCard's `light`), and Košice's star under an archive photo (ArchiveMoments passes
 * it with the obstacles, which also keeps it from pulling the postcard towards Košice).
 */
export const ringBox = (p: { x: number; y: number }): Box => ({ left: p.x - RING, top: p.y - RING, right: p.x + RING, bottom: p.y + RING });
export const overlaps = (a: Box, b: Box, pad = 0) => a.left < b.right + pad && a.right > b.left - pad && a.top < b.bottom + pad && a.bottom > b.top - pad;
export const distance = (x: number, y: number, b: Box) => Math.hypot(Math.max(b.left - x, 0, x - b.right), Math.max(b.top - y, 0, y - b.bottom));
export const inside = (x: number, y: number, b: Box) => x > b.left && x < b.right && y > b.top && y < b.bottom;
/** The postcard shrunk to a spark at its light (x, y on screen): where it flies out of and back into. */
export const spark = (x: number, y: number, w: number, h: number, tilt: number) =>
  `translate(${Math.round(x - w / 2)}px, ${Math.round(y - h / 2)}px) scale(0.05) rotate(${tilt * 5}deg)`;

/**
 * Where a w × h postcard goes (its top left corner on screen, and its scale): the cheapest position of every one tried,
 * counting how much smaller than full size it is, the lit places it would cover (for a few seconds a big photo is
 * worth a few covered stars, never a covered Europe), on the globe how far it reaches into the globe, and how far it
 * is from its light. `light`: where the light is while the postcard is up (on the globe it moves on as the globe
 * turns; empty when the light is out of view); the postcard never covers any of those points. Null when it fits
 * nowhere, not even at 60 %. scales: the sizes tried (all by default).
 */
export function placeCard(w: number, h: number, light: { x: number; y: number }[], obstacles: Box[],
  lit: { x: number; y: number }[], disc: { x: number; y: number; r: number } | null, scales: readonly number[] = SCALES): { x: number; y: number; scale: number } | null {
  const W = innerWidth, H = innerHeight;
  // lit places per grid cell, summed (a summed-area table): any rectangle's count in four lookups
  const cols = Math.ceil(W / CELL), rows = Math.ceil(H / CELL), stride = cols + 1;
  const sat = new Int32Array(stride * (rows + 1));
  for (const p of lit) {
    if (p.x < 0 || p.y < 0 || p.x >= W || p.y >= H) continue;
    sat[(Math.floor(p.y / CELL) + 1) * stride + Math.floor(p.x / CELL) + 1]! += 1;
  }
  for (let r = 1; r <= rows; r++) {
    for (let c = 1; c <= cols; c++) sat[r * stride + c]! += sat[(r - 1) * stride + c]! + sat[r * stride + c - 1]! - sat[(r - 1) * stride + c - 1]!;
  }
  const covered = (b: Box) => {
    const c0 = Math.max(0, Math.floor(b.left / CELL)), c1 = Math.min(cols, Math.ceil(b.right / CELL));
    const r0 = Math.max(0, Math.floor(b.top / CELL)), r1 = Math.min(rows, Math.ceil(b.bottom / CELL));
    return sat[r1 * stride + c1]! - sat[r0 * stride + c1]! - sat[r1 * stride + c0]! + sat[r0 * stride + c0]!;
  };
  const rings: Box[] = light.map(ringBox);
  const near = light[Math.floor(light.length / 2)]; // the postcard stays near the middle of the light's way
  let best: { x: number; y: number; scale: number } | null = null;
  let bestCost = Infinity;
  for (const scale of scales) {
    const cw = w * scale, ch = h * scale;
    for (let y = EDGE; y <= H - EDGE - ch; y += STEP) {
      for (let x = EDGE; x <= W - EDGE - cw; x += STEP) {
        const box = { left: x, top: y, right: x + cw, bottom: y + ch };
        if (obstacles.some(o => overlaps(box, o, PAD)) || rings.some(r => overlaps(box, r))) continue;
        let cost = (1 - scale) * COST.smaller + covered(box) * COST.lit;
        if (disc) {
          const d = distance(disc.x, disc.y, box);
          if (d < disc.r) cost += COST.globe + (disc.r - d) * COST.inGlobe;
        }
        if (near) cost += distance(near.x, near.y, box) * COST.far;
        if (cost < bestCost) { bestCost = cost; best = { x, y, scale }; }
      }
    }
  }
  return best;
}
