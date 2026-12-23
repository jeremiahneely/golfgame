import { Group } from 'three';
import type { Course } from '../course/course';
import { Kit, WHITE } from './kit';

/** Weathered cedar shingle, its darker shadow courses, and the roof. */
const SHINGLE = 0x8b857a, COURSED = 0x76716a, ROOFING = 0x55524d, STONE = 0x8f8a80, FLAG_RED = 0xa8252f, FLAG_BLUE = 0x1f2d5c;

/**
 * The clubhouse Stanford White's firm built in 1892, grey shingles and white trim on the brow of the hill, on its mapped
 * footprint of about 67 by 17 metres. The footprint and ground are surveyed. Its gables, verandas and windows are drawn from
 * descriptions, not measured.
 */
export function build(course: Course): Group {
  const kit = new Kit(), group = new Group();
  // Middle of the mapped footprint, and the way its long side runs, counter-clockwise from +x.
  const cx = 71.6, cz = 243.4, turn = (6.5 * Math.PI) / 180, W = 62, D = 14;
  let low = Infinity, high = -Infinity;
  for (const u of [-0.5, -0.25, 0, 0.25, 0.5]) for (const v of [-0.5, 0, 0.5]) {
    const h = course.height(cx + u * W * Math.cos(turn) + v * D * Math.sin(turn), cz - u * W * Math.sin(turn) + v * D * Math.cos(turn)); low = Math.min(low, h); high = Math.max(high, h);
  }
  const floor = Math.min(high, low + 1.2);
  kit.at(cx, floor, cz, turn);
  kit.box(-W / 2 - 0.1, W / 2 + 0.1, low - floor - 0.6, 0.15, -D / 2 - 0.1, D / 2 + 0.1, STONE);

  /** A block of shingled wall with rows of windows on both long sides, under its own gable roof. */
  const block = (x0: number, x1: number, z: number, deep: number, eaves: number, ridge: number) => {
    const w = x1 - x0, mid = (x0 + x1) / 2;
    kit.within(mid, 0, z, 0, () => {
      kit.box(-w / 2, w / 2, 0.15, eaves, -deep / 2, deep / 2, SHINGLE);
      for (let y = 0.6; y < eaves - 0.2; y += 0.55) kit.box(-w / 2 - 0.02, w / 2 + 0.02, y, y + 0.06, -deep / 2 - 0.02, deep / 2 + 0.02, COURSED);
      kit.box(-w / 2 - 0.12, w / 2 + 0.12, eaves - 0.22, eaves, -deep / 2 - 0.12, deep / 2 + 0.12);
      kit.gable(w, deep, eaves, ridge, 0.55, ROOFING, SHINGLE);
      for (const side of [0, Math.PI]) kit.within(0, 0, 0, side, () => {
        const n = Math.max(1, Math.floor(w / 3.1));
        for (let i = 0; i < n; i++) {
          const x = -w / 2 + ((i + 0.5) * w) / n;
          kit.window(x, 0.9, deep / 2, 1.15, 1.75, false, [2, 3]);
          if (eaves > 4.5) kit.window(x, 4, deep / 2, 1.0, 1.45, false, [2, 3]);
        }
      });
    });
  };
  /** A cross gable standing out of a long roof, with a window in its face. */
  const dormer = (x: number, w: number, eaves: number, ridge: number, deep: number) => {
    for (const side of [0, Math.PI]) kit.within(x, 0, 0, side, () => {
      kit.within(0, 0, deep / 2 - 1.2, Math.PI / 2, () => {
        kit.box(-2.2, 2.2, eaves - 0.6, eaves + 0.5, -w / 2, w / 2, SHINGLE);
        kit.gable(4.4, w, eaves + 0.5, ridge, 0.4, ROOFING, SHINGLE);
      });
      kit.window(0, eaves - 0.35, deep / 2 + 1.02, Math.min(1.5, w * 0.45), 1.3, false, [3, 2]);
    });
  };
  block(-13, 13, 0, D, 6.6, 10.6);
  block(-31, -13, 0.4, D - 2.6, 4.4, 7.4);
  block(13, 31, 0.4, D - 2.6, 4.4, 7.4);
  dormer(-7.5, 5, 6.6, 9.8, D); dormer(7.5, 5, 6.6, 9.8, D); dormer(-22, 4.4, 4.4, 7, D - 2.6); dormer(22, 4.4, 4.4, 7, D - 2.6);
  // Chimneys.
  for (const x of [-10.5, 0.8, 11, -27, 27]) kit.box(x - 0.45, x + 0.45, 5, Math.abs(x) > 15 ? 8.6 : 11.8, -0.5, 0.4, 0x7a5044).box(x - 0.55, x + 0.55, Math.abs(x) > 15 ? 8.6 : 11.8, Math.abs(x) > 15 ? 8.85 : 12.05, -0.6, 0.5, STONE);
  // The long veranda facing the course, round both ends: white columns under a low roof, with a rail.
  const porch = (x0: number, x1: number, z0: number, z1: number) => {
    kit.box(x0, x1, -0.15, 0.2, z0, z1, 0xb5ad9c);
    kit.box(x0 - 0.2, x1 + 0.2, 3.15, 3.4, z0 - 0.2, z1 + 0.2).box(x0 - 0.35, x1 + 0.35, 3.4, 3.62, z0 - 0.35, z1 + 0.35, ROOFING);
  };
  const columns = (ax: number, az: number, bx: number, bz: number) => {
    const n = Math.round(Math.hypot(bx - ax, bz - az) / 3.1);
    for (let i = 0; i <= n; i++) kit.pole(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, 0.2, 3.15, 0.14, WHITE, 10, 0.11);
    for (const y of [0.55, 1.05]) kit.box(Math.min(ax, bx) - 0.03, Math.max(ax, bx) + 0.03, y, y + 0.07, Math.min(az, bz) - 0.03, Math.max(az, bz) + 0.03);
  };
  porch(-33.5, 33.5, -D / 2 - 3.4, -D / 2 + 0.3); columns(-33.2, -D / 2 - 3.1, 33.2, -D / 2 - 3.1);
  for (const s of [-1, 1]) { porch(s > 0 ? 31 : -33.5, s > 0 ? 33.5 : -31, -D / 2, D / 2 - 1); columns(s * 33.2, -D / 2 - 3.1, s * 33.2, D / 2 - 1.3); }
  // The flag on its pole, out in front.
  kit.pole(0, -D / 2 - 9, -0.6, 13, 0.11, WHITE, 8, 0.06);
  for (let i = 0; i < 7; i++) kit.box(0.1, 2.7, 11.3 + i * 0.22, 11.52 + i * 0.22, -D / 2 - 9.02, -D / 2 - 8.98, i % 2 ? WHITE : FLAG_RED);
  kit.box(0.1, 1.2, 12.06, 12.84, -D / 2 - 9.05, -D / 2 - 8.95, FLAG_BLUE);
  group.add(kit.build());
  return group;
}
