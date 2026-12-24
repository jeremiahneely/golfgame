import type { Object3D } from 'three';
import type { Course } from '../course/course';
import { rangeLine } from '../course/practice';
import { Kit } from './kit';

const STEEL = 0x8d9296, LAMP = 0xf2f0e4, HEIGHT = 11;

/** The lights that let the range stay open at night. The city says the tees are lit; where the poles stand is a guess. */
export function build(course: Course): Object3D {
  const kit = new Kit(), l = rangeLine(course)!;
  for (const side of [-33, -11, 11, 33]) {
    const x = l.x - l.fx * 9 - l.fz * side, z = l.z - l.fz * 9 + l.fx * side;
    // The front of each pole faces down the range.
    kit.at(x, course.height(x, z), z, Math.atan2(l.fx, l.fz)).pole(0, 0, -0.3, HEIGHT, 0.13, STEEL, 10, 0.08).box(-1.3, 1.3, HEIGHT - 0.1, HEIGHT, -0.06, 0.06, STEEL);
    for (const at of [-1, 0, 1]) kit.box(at - 0.24, at + 0.24, HEIGHT - 0.42, HEIGHT - 0.06, 0.06, 0.24, STEEL).box(at - 0.2, at + 0.2, HEIGHT - 0.38, HEIGHT - 0.1, 0.24, 0.26, LAMP);
  }
  return kit.build();
}
