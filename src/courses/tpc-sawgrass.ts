import { Group, type Object3D } from 'three';
import type { Course } from '../course/course';
import { createBulkheads } from '../render/bulkhead';
import { Kit } from './kit';

const STUCCO = 0xd9c7a3, STONE = 0xb3a084, TILE = 0xa85232, TRIM = 0xefe6d0;

/** Where the clubhouse stands, and how far its front, which looks over the 9th and 18th, is turned from due south. */
const HOUSE = { x: -239, z: -186, turn: 0.384 };

/**
 * The clubhouse of 2006, in the manner of an old St. Augustine hotel: two storeys of cream stucco over an arcade, red barrel tile, two towers and
 * a pair of rounded gables. Proportions from photographs and the surveyed roof; the windows are guesses.
 */
function clubhouse(course: Course): Object3D {
  const kit = new Kit(), y = Math.max(course.height(HOUSE.x, HOUSE.z), course.height(HOUSE.x + 16, HOUSE.z + 36));
  kit.at(HOUSE.x, y, HOUSE.z, HOUSE.turn);
  const roof = (x0: number, x1: number, z0: number, z1: number, eave: number, rise: number) =>
    kit.within((x0 + x1) / 2, 0, (z0 + z1) / 2, 0, () => { const w = x1 - x0, d = z1 - z0; kit.hip(w + 1.4, d + 1.4, eave, eave + rise, Math.max(0.3, w - d), 0.3, TILE).box(-w / 2 - 0.7, w / 2 + 0.7, eave - 0.3, eave, -d / 2 - 0.7, d / 2 + 0.7, TRIM); });
  const windows = (x0: number, x1: number, z: number, y0: number, every: number, tall: number) => {
    const n = Math.floor((x1 - x0) / every); for (let i = 0; i < n; i++) kit.window(x0 + ((i + 0.5) * (x1 - x0)) / n, y0, z, 1.5, tall, false);
  };
  const block = (x0: number, x1: number, z0: number, z1: number, high: number, rise: number) => {
    kit.box(x0, x1, -1.5, high, z0, z1, STUCCO); roof(x0, x1, z0, z1, high, rise);
    kit.box(x0 - 0.15, x1 + 0.15, -1.5, 1, z0 - 0.15, z1 + 0.15, STONE, 'stone');
    kit.within((x0 + x1) / 2, 0, (z0 + z1) / 2, 0, () => kit.around(x1 - x0, z1 - z0, (w, z) => { windows(-w / 2 + 1, w / 2 - 1, z, 1.4, 3.6, 2.2); if (high > 7) windows(-w / 2 + 1, w / 2 - 1, z, 5.6, 3.6, 2); }));
  };
  // The long body, the wings at each end, and the two porches at the front door on the far side.
  block(-30, 30, -18, 14, 9, 5.5);
  block(-45, -30, -17, 17, 6.5, 4.2); block(30, 45, -16, 17, 6.5, 4.2);
  block(-22, -12, -34, -18, 5.5, 3); block(14, 26, -34, -18, 5.5, 3);
  // Arcade of five arches along the middle of the front, under a terrace with a stone rail.
  for (let i = 0; i <= 5; i++) { const x = -12.5 + i * 5; kit.box(x - 0.5, x + 0.5, 0, 4.2, 19.2, 20, TRIM); }
  for (let i = 0; i < 5; i++) {
    const x = -10 + i * 5;
    for (let k = 0; k < 8; k++) { const a = Math.PI * (k / 8), b = Math.PI * ((k + 1) / 8), r = 2; kit.faces([[[x - r * Math.cos(a), 2.4 + r * 0.8 * Math.sin(a), 20], [x - r * Math.cos(b), 2.4 + r * 0.8 * Math.sin(b), 20], [x - r * Math.cos(b), 4.3, 20], [x - r * Math.cos(a), 4.3, 20]]], TRIM); }
  }
  kit.box(-13, 13, 4.2, 4.6, 14, 20.2, STONE).box(-13, 13, 5.5, 5.65, 19.9, 20.1, TRIM).box(-13, 13, -1.5, 0.15, 14, 22, STONE, 'stone');
  for (let x = -12.8; x <= 12.8; x += 0.8) kit.pole(x, 20, 4.6, 5.5, 0.09, TRIM, 6);
  // A rounded gable either side of the arcade.
  for (const x of [-19, 19]) {
    kit.box(x - 4.5, x + 4.5, -1.5, 9.4, 14, 17, STUCCO);
    const outline = [[-4.5, 9.4], [4.5, 9.4], [4.5, 10.4], [3, 10.6], [2.4, 12], [1.2, 12.9], [0, 13.2], [-1.2, 12.9], [-2.4, 12], [-3, 10.6], [-4.5, 10.4]];
    kit.faces([outline.map(([a, b]) => [x + a, b, 17.02])], STUCCO);
    kit.window(x, 5.4, 17, 2.4, 2.8, false, [3, 4]).window(x, 1, 17, 2.4, 2.8, false, [3, 3]).window(x, 10.3, 17.03, 1.1, 1.1, false, [2, 2]).box(x - 2, x + 2, 4.9, 5.1, 17, 18, STONE);
    roof(x - 4.5, x + 4.5, 8, 16.2, 9.4, 3);
  }
  // Dormers along the front slope, and chimneys.
  for (const x of [-7, 0, 7]) { kit.box(x - 1.2, x + 1.2, 10, 11.4, 8, 11.5, STUCCO).window(x, 10.2, 11.5, 1.5, 0.9, false, [3, 1]); roof(x - 1.3, x + 1.3, 7, 11.6, 11.4, 0.7); }
  for (const [x, z, top] of [[-38, 0, 13.5], [-12, -5, 17], [12, -5, 17], [38, 2, 13.5], [-27, 4, 16], [33, -8, 13]]) kit.box(x - 0.8, x + 0.8, 8, top, z - 0.8, z + 0.8, STUCCO).hip(2.2, 2.2, top, top + 0.8, 0.3, 0.3, TILE).at(HOUSE.x, y, HOUSE.z, HOUSE.turn);
  // The towers.
  for (const x of [-24, 24]) {
    kit.box(x - 3, x + 3, 0, 16, -1, 5, STUCCO).box(x - 3.3, x + 3.3, 15.7, 16.2, -1.3, 5.3, TRIM);
    for (const a of [-2.6, 2.6]) for (const b of [-0.6, 2, 4.6]) kit.box(x + a - 0.35, x + a + 0.35, 16.2, 18.8, b - 0.35, b + 0.35, STUCCO);
    for (const b of [-0.6, 4.6]) kit.box(x - 0.35, x + 0.35, 16.2, 18.8, b - 0.35, b + 0.35, STUCCO);
    kit.box(x - 3.1, x + 3.1, 18.8, 19.6, -1.1, 5.1, STUCCO).within(x, 0, 2, 0, () => { kit.hip(8, 8, 19.6, 22.2, 0.2, 0.2, TILE).box(-4, 4, 19.4, 19.6, -4, 4, TRIM).pole(0, 0, 22.2, 23.6, 0.08, 0x3b3a36); });
    kit.window(x, 11.5, 5, 1.3, 1.6, false);
  }
  return kit.build();
}

export function build(course: Course): Object3D {
  const group = new Group(); group.add(createBulkheads(course), clubhouse(course)); return group;
}
