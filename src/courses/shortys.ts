import { Kit } from './kit';
import type { Course } from '../course/course';

/** Shorty's two small steel and cedar buildings sit beside a common patio.
 * Footprints are mapped; the low roof, black ribbed metal and plain timber
 * panels follow the resort's clubhouse photo (logos omitted).
 */
const STEEL = 0x252e34, RIB = 0x1b242a, ROOF = 0x373d42, CEDAR = 0xbd986e, BOARD = 0xac8258, FRAME = 0x30393b, TABLE = 0x8d745a;
export function build(course: Course) {
  const kit = new Kit();
  for (const b of [
    { x: 124.97, z: 1488.01, turn: -0.255, w: 13.3, d: 4.05, glass: true },
    { x: 126.34, z: 1499.04, turn: -1.86, w: 11.9, d: 5.2, glass: false },
  ]) {
    const c = Math.cos(b.turn), s = Math.sin(b.turn);
    const floor = Math.max(...[-1, 1].flatMap((i) => [-1, 1].map((j) =>
      course.height(b.x + i * b.w / 2 * c + j * b.d / 2 * s, b.z - i * b.w / 2 * s + j * b.d / 2 * c))));
    kit.at(b.x, floor, b.z, b.turn);
    const w = b.w / 2, d = b.d / 2;
    kit.box(-w, w, -1.0, 0.12, -d, d, 0x887f70)
      .box(-w, w, 0.1, 3.0, -d, d, STEEL)
      .box(-w - 0.21, w + 0.21, 3.0, 3.22, -d - 0.21, d + 0.21, ROOF);
    kit.around(b.w, b.d, (width, z, side) => {
      const end = width / 2;
      for (let x = -end + 0.08; x < end; x += 0.15) kit.box(x - 0.016, x + 0.016, 0.17, 2.82, z, z + 0.038, RIB);
      if (side === 0 || side === 2) {
        // One region of cedar cladding gives the characteristic warm wall panel.
        const start = end - Math.min(3.6, width * 0.6);
        kit.box(start, end - 0.08, 0.11, 2.82, z + 0.039, z + 0.06, CEDAR);
        for (let y = 0.29; y < 2.82; y += 0.19) kit.box(start, end - 0.08, y, y + 0.014, z + 0.061, z + 0.07, BOARD);
        if (b.glass) for (let x = -end + 1.15; x < start - 0.65; x += 1.8) kit.window(x, 0.65, z + 0.068, 1.52, 1.79, false, [1, 1]);
        if (side === 0) {
          kit.box(-0.51, 0.51, 0.08, 2.25, z + 0.07, z + 0.12, FRAME);
          kit.box(-0.37, 0.37, 0.75, 2.06, z + 0.12, z + 0.15, 0x637783);
        }
      }
    });
  }
  // The actual open patio between the two buildings; low wood picnic tables.
  for (const [x, z, turn] of [[115.8, 1492.1, -0.2], [120.3, 1492.7, -0.2], [133.8, 1492.3, -0.2]]) {
    kit.at(x, course.height(x, z), z, turn);
    for (const t of [-0.87, 0.87]) {
      kit.box(t - 0.08, t + 0.08, -0.1, 0.71, -0.56, -0.43, TABLE)
        .box(t - 0.08, t + 0.08, -0.1, 0.71, 0.43, 0.56, TABLE)
        .box(t - 0.08, t + 0.08, 0.41, 0.48, -0.99, 0.99, TABLE);
    }
    for (let k = 0; k < 5; k++) kit.box(-1.08, 1.08, 0.72, 0.79, -0.45 + 0.18 * k, -0.285 + 0.18 * k, CEDAR);
    for (const q of [-0.78, 0.78]) kit.box(-1.08, 1.08, 0.47, 0.53, q - 0.16, q + 0.16, CEDAR);
  }
  return kit.build();
}
