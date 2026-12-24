import { BoxGeometry, BufferAttribute, BufferGeometry, Group, LineBasicMaterial, LineSegments, Matrix4, Quaternion, Vector3 } from 'three';
import type { Course } from '../course/course';
import { Kit } from './kit';

const STEEL = 0x8b9194, WOOD = 0x6f5d4a;
/** Heights of the three wires on either side of a tower. */
const WIRES = [20.6, 24.2, 27.7];

/** The power line that crosses the 1st, 10th and 18th, with a tower beside the 10th's forward tees, all from the lidar survey. */
export function build(course: Course): Group {
  const kit = new Kit(), up = new Vector3(0, 0, 1);
  const bar = (a: Vector3, b: Vector3, w: number) => {
    const d = b.clone().sub(a), g = new BoxGeometry(w, w, d.length()); g.applyMatrix4(new Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new Quaternion().setFromUnitVectors(up, d.normalize()), new Vector3(1, 1, 1))); kit.add(g, STEEL);
  };
  const tower = (x: number, z: number) => {
    kit.at(x, course.height(x, z), z, 0);
    const wide = (y: number) => (y < 19 ? 2.9 - (2.15 * y) / 19 : 0.75 - (0.6 * (y - 19)) / 11), leg = (i: number, y: number) => new Vector3(i === 0 || i === 3 ? -wide(y) : wide(y), y, i < 2 ? -wide(y) : wide(y));
    const levels = [-0.4, 4.5, 8.8, 12.6, 16, 19, 21.4, 24.2, 27.7, 30];
    for (let l = 1; l < levels.length; l++) for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, a = levels[l - 1], b = levels[l]; bar(leg(i, a), leg(i, b), 0.16); bar(leg(i, a), leg(j, b), 0.07); bar(leg(j, a), leg(i, b), 0.07); bar(leg(i, b), leg(j, b), 0.08);
    }
    for (const y of WIRES) for (const s of [-1, 1]) { const tip = new Vector3(0, y + 1, s * 4); bar(new Vector3(-0.4, y + 1, 0), tip, 0.1); bar(new Vector3(0.4, y + 1, 0), tip, 0.1); bar(new Vector3(0, y + 2.1, 0), tip, 0.08); bar(tip, new Vector3(0, y, s * 4), 0.13); }
  };
  tower(-41.5, -31); tower(325.5, -18.8);
  // To the west the two sides part, onto poles.
  const pole = (x: number, z: number) => { kit.at(x, course.height(x, z), z, 0).pole(0, 0, -0.5, 29, 0.32, WOOD, 8, 0.17); for (const y of WIRES) kit.box(-0.09, 0.09, y - 0.1, y + 0.1, -1.5, 0.1, WOOD); };
  pole(-198.5, -32); pole(-335, -67);
  const run: number[] = [], wire = (a: [number, number], b: [number, number], sag: number) => {
    const steps = 28, ya = course.height(...a), yb = course.height(...b);
    for (const y of WIRES) for (let i = 0; i < steps; i++) for (const k of [i / steps, (i + 1) / steps]) run.push(a[0] + (b[0] - a[0]) * k, y + ya + (yb - ya) * k - sag * 4 * k * (1 - k), a[1] + (b[1] - a[1]) * k);
  };
  wire([-41.5, -35], [325.5, -22.8], 9); wire([-41.5, -27], [325.5, -14.8], 9); wire([325.5, -22.8], [439, -19], 2.4); wire([325.5, -14.8], [439, -11], 2.4);
  wire([-41.5, -35], [-335, -68], 7); wire([-41.5, -27], [-198.5, -33], 2.6);
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(run), 3));
  const group = kit.build(); group.add(new LineSegments(g, new LineBasicMaterial({ color: 0x3f4448, transparent: true, opacity: 0.7 })));
  return group;
}
