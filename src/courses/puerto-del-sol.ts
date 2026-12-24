import { Kit } from './kit';
import { CylinderGeometry } from 'three';
import type { Course } from '../course/course';

/** The city's water tank on the hill the 3rd and 5th wrap round: 39 m across and about 8 m high in the lidar survey,
 * painted the pale green-white it shows from the air. The paint bands, ladder and roof vent are guesses.
 */
const X = 1, Z = -231.5, R = 19.4, TALL = 8;
const WALL = 0xc9d6cc, BAND = 0xb3c1b7, LID = 0xd6e2da, STEEL = 0x6f7875;

export function build(course: Course) {
  const kit = new Kit();
  // The collision block in the course file stands TALL over the highest ground at its wall.
  let low = Infinity, high = -Infinity;
  for (let a = 0; a < 24; a++) {
    const y = course.height(X + R * Math.cos(a / 24 * Math.PI * 2), Z + R * Math.sin(a / 24 * Math.PI * 2));
    low = Math.min(low, y); high = Math.max(high, y);
  }
  const top = high + TALL, foot = low - 0.5;
  kit.at(X, 0, Z, 0);
  const drum = (r0: number, r1: number, y0: number, y1: number, colour: number) => {
    const g = new CylinderGeometry(r1, r0, y1 - y0, 48); g.translate(0, (y0 + y1) / 2, 0); kit.add(g, colour);
  };
  drum(R, R, foot, top, WALL);
  for (const y of [top - 2.7, top - 5.4]) drum(R + 0.03, R + 0.03, y, y + 0.09, BAND);
  drum(R + 0.2, R + 0.2, top - 0.25, top, BAND);
  drum(R + 0.05, 2.0, top, top + 1.1, LID);
  drum(1.1, 0.9, top + 1.0, top + 1.8, BAND);
  // Ladder on the side that faces the 3rd.
  for (const side of [-0.35, 0.35]) kit.box(R, R + 0.12, foot, top + 0.9, side - 0.03, side + 0.03, STEEL);
  for (let y = high + 0.3; y < top; y += 0.35) kit.box(R + 0.02, R + 0.1, y, y + 0.04, -0.35, 0.35, STEEL);
  // The range is lit for evening practice. The survey found these two masts behind its tee; the lamps on them are guesses.
  for (const [x, z, tall] of [[-156.6, 55.1, 13.3], [-159.5, 129.2, 11.8]]) {
    kit.at(x, course.height(x, z), z, Math.PI / 2).pole(0, 0, -0.5, tall, 0.17, STEEL, 10, 0.1).box(-1.5, 1.5, tall - 0.12, tall, -0.06, 0.06, STEEL);
    for (const i of [-1.2, -0.4, 0.4, 1.2]) kit.box(i - 0.28, i + 0.28, tall - 0.5, tall - 0.1, 0.06, 0.3, STEEL).box(i - 0.24, i + 0.24, tall - 0.46, tall - 0.14, 0.3, 0.32, 0xf4f1df);
  }
  return kit.build();
}
