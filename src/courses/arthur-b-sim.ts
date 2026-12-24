import { Group } from 'three';
import type { Course } from '../course/course';
import { Kit } from './kit';

const LIMESTONE = 0xb9aa8a, WORN = 0xa2957a, FOOTING = 0x9b978d, TIMBER = 0x5d4a38, SHINGLES = 0x6a5c4e;

/**
 * The three stone tee shelters the National Youth Administration built in the 1930s, as their National Register nomination describes them:
 * a pair of tapering limestone posts on buttressed piers at each end, a side-gabled roof the end posts rise through, and a broad bench between.
 */
export function build(course: Course): Group {
  const group = new Group(), kit = new Kit();
  for (const b of course.data.buildings) if (b.hidden && b.kind === 'shed') {
    const [p, q, , s] = b.outline; kit.at((q[0] + s[0]) / 2, b.base, (q[1] + s[1]) / 2, Math.atan2(p[1] - q[1], q[0] - p[0])); shelter(kit);
  }
  group.add(kit.build()); return group;
}

function shelter(kit: Kit): void {
  kit.box(-2.45, 2.45, -0.8, 0.06, -1.15, 1.15, FOOTING);
  for (const x of [-1.85, 1.85]) {
    for (const z of [-0.62, 0.62]) {
      // Uneven courses, so that the piers read as laid stone.
      for (let i = 0; i < 4; i++) { const w = 0.34 - i * 0.018 + (i % 2 ? 0.012 : 0); kit.box(x - w, x + w, 0.06 + i * 0.2, 0.25 + i * 0.2, z - w * 0.86, z + w * 0.86, i % 2 ? WORN : LIMESTONE); }
      for (let i = 0; i < 6; i++) { const w = 0.24 - i * 0.014 + (i % 2 ? 0.01 : 0); kit.box(x - w, x + w, 0.86 + i * 0.21, 1.06 + i * 0.21, z - w, z + w, (i + (z > 0 ? 1 : 0)) % 2 ? WORN : LIMESTONE); }
    }
    kit.box(x - 0.2, x + 0.2, 0.06, 0.7, -0.4, 0.4, WORN);
    // The post that pierces the ridge.
    kit.box(x - 0.2, x + 0.2, 2, 2.62, -0.28, 0.28, LIMESTONE).box(x - 0.23, x + 0.23, 2.62, 3.2, -0.26, 0.26, WORN).box(x - 0.27, x + 0.27, 3.2, 3.28, -0.3, 0.3, LIMESTONE);
  }
  for (const z of [-0.95, 0, 0.95]) kit.box(-2.55, 2.55, 1.98 + (z ? 0 : 0.66), 2.14 + (z ? 0 : 0.66), z - 0.08, z + 0.08, TIMBER);
  kit.gable(4.5, 3.2, 1.98, 2.86, 0.38, SHINGLES, TIMBER);
  for (let x = -2.4; x < 2.5; x += 0.4) for (const z of [-1, 1]) kit.box(x - 0.035, x + 0.035, 1.68, 1.78, z * 1.8 - 0.16, z * 1.8 + 0.16, TIMBER);
  kit.box(-1.55, 1.55, 0.4, 0.47, -0.76, 0.76, 0x7d6a54);
  for (const x of [-1, 0, 1]) kit.box(x - 0.09, x + 0.09, 0.06, 0.4, -0.6, 0.6, TIMBER);
}
