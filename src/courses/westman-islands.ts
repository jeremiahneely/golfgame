import { Group } from 'three';
import type { Course } from '../course/course';
import { Kit } from './kit';

const WOOD = 0x352a23, ROOF = 0x2a5f4f, FRAME = 0xa5584a, STONE = 0x8d8c87;

/** The clubhouse, on its mapped footprint: dark stained boards under a green gabled roof, with two rows of windows in the ends, as photographed. */
export function build(course: Course): Group {
  const group = new Group(), b = course.data.buildings.find((p) => p.kind === 'clubhouse' && p.hidden); if (!b) return group;
  const [p, q, , s] = b.outline, w = Math.hypot(q[0] - p[0], q[1] - p[1]), d = Math.hypot(s[0] - p[0], s[1] - p[1]), kit = new Kit(), { eaves, ridge } = b;
  // The ridge runs along the longer walls.
  kit.at((q[0] + s[0]) / 2, b.base, (q[1] + s[1]) / 2, Math.atan2(p[1] - q[1], q[0] - p[0]));
  kit.box(-w / 2 - 0.05, w / 2 + 0.05, -1.5, 0.35, -d / 2 - 0.05, d / 2 + 0.05, STONE).box(-w / 2, w / 2, 0.35, eaves, -d / 2, d / 2, WOOD).gable(w, d, eaves, ridge, 0.7, ROOF, WOOD);
  kit.box(-w / 2 - 0.7, w / 2 + 0.7, ridge - 0.04, ridge + 0.1, -0.16, 0.16, ROOF);
  for (const turn of [Math.PI / 2, -Math.PI / 2]) kit.within(0, 0, 0, turn, () => {
    const z = w / 2;
    for (let x = -d / 2 + 0.3; x < d / 2 - 0.1; x += 0.3) kit.box(x - 0.02, x + 0.02, 0.35, eaves, z, z + 0.03, 0x2a211b);
    for (const x of [-6.6, -4.4, -2.2, 0, 2.2, 4.4, 6.6]) kit.box(x - 0.68, x + 0.68, 1.02, 2.68, z, z + 0.05, FRAME).window(x, 1.1, z + 0.06, 1.2, 1.5, false, [2, 1]);
    for (const x of [-1.9, 0, 1.9]) kit.box(x - 0.58, x + 0.58, eaves + 0.42, eaves + 1.88, z, z + 0.05, FRAME).window(x, eaves + 0.5, z + 0.06, 1, 1.3, false, [2, 1]);
  });
  for (const turn of [0, Math.PI]) kit.within(0, 0, 0, turn, () => {
    for (let i = 0; i < 7; i++) { const x = (i - 3) * 3.2; if (i !== 3) kit.box(x - 0.78, x + 0.78, 1.02, 2.58, d / 2, d / 2 + 0.05, FRAME).window(x, 1.1, d / 2 + 0.06, 1.4, 1.4, false, [2, 1]); }
    kit.box(-1.05, 1.05, 0.3, 2.65, d / 2, d / 2 + 0.05, FRAME).window(0, 0.38, d / 2 + 0.06, 1.8, 2.15, false, [2, 1]);
  });
  group.add(kit.build()); return group;
}
