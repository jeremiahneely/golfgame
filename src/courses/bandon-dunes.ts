import { Group, IcosahedronGeometry, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3, type BufferAttribute, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Course } from '../course/course';
import { rng } from '../physics/types';
import { Kit, WHITE } from './kit';

/** Cedar shingle gone silver, its shadow lines, the standing-seam roof, green-grey joinery, and driftwood. */
const SHINGLE = 0xa79d89, COURSED = 0x8f8674, ROOFING = 0x4a4b4d, SEAM = 0x404143, TRIM = 0x5b675d, WOOD = 0xa39d92, STONE = 0x9a9388;

/** Metres east and north of UTM 10N (386000, 4782000), as in tools/courses/bandon-dunes.py. */
const at = (e: number, n: number): [number, number] => [e - 600, 800 - n];

/**
 * The lodge behind the 18th green, the bench at the 17th tee, and the sea stacks off the town of Bandon. The lodge stands on its
 * mapped footprint at its surveyed height; gables, dormers and windows follow a photograph taken from the 18th fairway.
 */
export function build(course: Course): Group {
  const kit = new Kit(), group = new Group(); lodge(kit, course); bench(kit, course);
  group.add(kit.build(), stacks(course)); return group;
}

function lodge(kit: Kit, course: Course): void {
  // The long side runs 24 degrees off north, and its front looks west over the green to the sea.
  const cx = 434.7, cz = 178.6, turn = -65.8 * (Math.PI / 180), W = 66, D = 22.4, EAVES = 3, RIDGE = 11;
  const c = Math.cos(turn), s = Math.sin(turn); let low = Infinity, high = -Infinity;
  for (const u of [-33, -16, 0, 16, 33]) for (const v of [-10, 0, 10, 13]) { const h = course.height(cx + u * c + v * s, cz - u * s + v * c); low = Math.min(low, h); high = Math.max(high, h); }
  const floor = Math.min(high, low + 1.6);
  kit.at(cx, floor, cz, turn).box(-W / 2 - 0.1, W / 2 + 0.1, low - floor - 0.8, 0.12, -D / 2 - 0.1, D / 2 + 0.1, STONE);
  /** Where the main roof is at a height, out from the ridge. */
  const slope = (y: number) => (D / 2) * (1 - (y - EAVES) / (RIDGE - EAVES));
  const shingled = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
    kit.box(x0, x1, y0, y1, z0, z1, SHINGLE);
    for (let y = y0 + 0.4; y < y1 - 0.1; y += 0.5) kit.box(x0 - 0.02, x1 + 0.02, y, y + 0.05, z0 - 0.02, z1 + 0.02, COURSED);
  };
  shingled(-W / 2, W / 2, 0.12, EAVES + 0.1, -D / 2 + 1.6, D / 2 - 1.6);
  kit.gable(W, D, EAVES, RIDGE, 0.7, ROOFING, SHINGLE);
  // Standing seams down both slopes.
  for (const side of [0, Math.PI]) kit.within(0, 0, 0, side, () => { for (let x = -W / 2; x <= W / 2; x += 1.65) kit.faces([[[x - 0.05, EAVES, D / 2 + 0.06], [x + 0.05, EAVES, D / 2 + 0.06], [x + 0.05, RIDGE + 0.07, 0], [x - 0.05, RIDGE + 0.07, 0]]], SEAM); });

  /** A room standing out of the roof under a single slope, with a row of windows. */
  const dormer = (x: number, w: number, y0: number, y1: number, panes: number) => {
    const z = slope(y0) - 0.35, back = slope(y1 + 1.05), h = w / 2;
    shingled(x - h, x + h, y0 - 0.5, y1, back - 0.5, z);
    kit.faces([[[x - h - 0.35, y1 - 0.02, z + 0.5], [x + h + 0.35, y1 - 0.02, z + 0.5], [x + h + 0.35, y1 + 1.1, back], [x - h - 0.35, y1 + 1.1, back]]], ROOFING);
    kit.box(x - h - 0.35, x + h + 0.35, y1 - 0.22, y1 - 0.02, z + 0.35, z + 0.5, TRIM);
    for (const e of [-1, 1]) kit.faces([(e > 0 ? (l: number[][]) => l : (l: number[][]) => l.reverse())([[x + e * h, y1 - 0.02, z], [x + e * h, y1 - 0.02, back], [x + e * h, y1 + 1.06, back]])], SHINGLE);
    for (let i = 0; i < panes; i++) kit.window(x + (w * (i + 0.5)) / panes - h, y1 - 1.55, z + 0.02, 1.25, 1.15, false, [2, 1]);
  };
  for (const side of [0, Math.PI]) kit.within(0, 0, 0, side, () => {
    for (const [x, w] of side ? [[-24, 6.5], [-14, 7], [2, 7], [13, 7], [24, 6.5]] : [[-27.5, 6.6], [-19, 7], [9.2, 6.2], [18.3, 8]]) dormer(x, w, 4.1, 6.1, 2);
    if (!side) dormer(29.3, 5.2, 7.6, 9, 2);
    // Doors and tall windows on the ground floor, set back behind posts that carry the eaves.
    for (let x = -W / 2 + 2.4; x < W / 2 - 1; x += 3.3) { if (side || x < -13 || x > 0.5) kit.window(x, 0.55, D / 2 - 1.6, 2.1, 1.95, false, [3, 2]); }
    for (let x = -W / 2 + 0.6; x <= W / 2; x += 4.06) if (side || x < -12.5 || x > 0) kit.box(x - 0.13, x + 0.13, 0.1, EAVES, D / 2 - 0.25, D / 2 + 0.01, x < -24 ? WHITE : SHINGLE);
    kit.box(-W / 2, W / 2, 0, 0.14, D / 2 - 1.6, D / 2 + 1.4, STONE);
  });
  // The great gable: a glazed bar below, a balcony across it, and the gable itself in shingle.
  kit.within(-6.2, 0, 0, 0, () => {
    const front = D / 2 + 2.4;
    shingled(-5.9, 5.9, 0.1, 6.2, 0, front - 0.4);
    kit.within(0, 0, front / 2, Math.PI / 2, () => kit.gable(front, 11.8, 6.2, 12, 0.5, ROOFING, SHINGLE));
    for (let x = -4.95; x < 5.5; x += 1.98) kit.window(x, 0.35, front - 0.4, 1.8, 2.5, false, [2, 2]);
    for (const x of [-3.6, 0, 3.6]) kit.window(x, 4, front - 0.4, x ? 1.7 : 2.6, 1.9, false, [x ? 2 : 3, 2]);
    for (const x of [-1.45, 1.45]) kit.window(x, 7.3, front - 0.05, 1.5, 1.4, false, [2, 1]);
    for (let i = 0; i < 7; i++) kit.box(-4.7 + i * 0.62, 4.7 - i * 0.62, 6.5 + i * 0.7, 6.55 + i * 0.7, front - 0.06, front + 0.01, COURSED);
    kit.box(-6.3, 6.3, 3.25, 3.5, front - 0.5, front + 1.5, TRIM); rail(kit, -6.2, 6.2, 3.5, front + 1.4);
    for (const x of [-6, -2, 2, 6]) kit.box(x - 0.11, x + 0.11, 0, 3.3, front + 1.2, front + 1.42, TRIM);
    kit.box(5.4, 6.3, 0, 9.2, front - 2.2, front - 1.2, STONE).box(5.3, 6.4, 9.2, 9.45, front - 2.3, front - 1.1, WHITE);
  });
  // The dining room at the south end, glass on two floors.
  kit.within(29, 0, 0, 0, () => {
    const front = D / 2 + 1.2;
    shingled(-4.2, 4.2, 0.1, 6.1, 2, front);
    for (const x of [-3.05, -1.02, 1.02, 3.05]) { kit.window(x, 0.3, front, 1.9, 2.4, false, [2, 2]); kit.window(x, 3.9, front, 1.9, 1.7, false, [2, 1]); }
    kit.box(-4.5, 4.5, 6.05, 6.25, 2, front + 0.35, ROOFING).box(-4.4, 4.4, 3.1, 3.3, front - 0.1, front + 1.4, TRIM); rail(kit, -4.3, 4.3, 3.3, front + 1.3);
    for (const x of [-4.2, 0, 4.2]) kit.box(x - 0.1, x + 0.1, 0, 3.2, front + 1.15, front + 1.35, TRIM);
  });
  for (const [x, z, y] of [[-6.6, -1.4, 13.2], [-3.4, -0.6, 13.2], [5.6, 0, 12.5], [7, 0, 12.5]]) kit.box(x - 0.45, x + 0.45, 8, y, z - 0.45, z + 0.45, STONE).box(x - 0.56, x + 0.56, y, y + 0.25, z - 0.56, z + 0.56, WHITE);
}
function rail(kit: Kit, x0: number, x1: number, y: number, z: number): void {
  kit.box(x0, x1, y + 0.92, y + 1, z - 0.04, z + 0.04, TRIM).box(x0, x1, y + 0.1, y + 0.15, z - 0.02, z + 0.02, TRIM);
  for (let x = x0; x <= x1 + 0.01; x += (x1 - x0) / Math.round((x1 - x0) / 0.42)) kit.box(x - 0.015, x + 0.015, y + 0.1, y + 0.95, z - 0.015, z + 0.015, TRIM);
}

/** Two slabs of driftwood and a plank between them, looking down the beach from beside the 17th tee. */
function bench(kit: Kit, course: Course): void {
  const [x, z] = at(202, 368); kit.at(x, course.height(x, z), z, -1.2);
  for (const e of [-0.82, 0.82]) kit.box(e - 0.07, e + 0.07, -0.2, 0.62, -0.3, 0.3, WOOD);
  kit.box(-0.95, 0.95, 0.4, 0.48, -0.24, 0.28, WOOD).box(-0.95, 0.95, 0.52, 0.92, -0.32, -0.25, WOOD);
}

/** Sea stacks 8 km down the coast, seen past the 16th green: the low islands of the Oregon Islands refuge and the rocks off the town. */
function stacks(course: Course): Mesh {
  const random = rng(77), parts: BufferGeometry[] = [], tide = course.data.sea!, up = new Vector3(0, 1, 0);
  // East and south of the frame's zero in metres, then half-width, half-depth and height.
  const rocks: [number, number, number, number, number][] = [[-3620, 7500, 150, 70, 26], [-3430, 7560, 120, 60, 34], [-3260, 7480, 95, 55, 22], [-3080, 7540, 130, 60, 30], [-2900, 7500, 60, 40, 18], [-2520, 7700, 34, 26, 11], [-2240, 7620, 28, 24, 9],
    [-1690, 7900, 36, 30, 30], [-1560, 8060, 26, 24, 38], [-1470, 8200, 40, 30, 24], [-1390, 8420, 22, 20, 33], [-1600, 8500, 48, 34, 20]];
  for (const [x, z, w, d, h] of rocks) {
    const g = new IcosahedronGeometry(1, 2), p = g.getAttribute('position') as BufferAttribute, seen = new Map<string, number>();
    for (let i = 0; i < p.count; i++) { const k = `${p.getX(i).toFixed(2)},${p.getY(i).toFixed(2)},${p.getZ(i).toFixed(2)}`; let s = seen.get(k); if (s === undefined) seen.set(k, s = 0.72 + 0.5 * random()); p.setXYZ(i, p.getX(i) * s, Math.max(-0.2, p.getY(i)) ** (p.getY(i) > 0 ? 0.6 : 1) * (0.62 + 0.45 * s) - 0.05, p.getZ(i) * s); }
    g.applyMatrix4(new Matrix4().compose(new Vector3(x, tide - (x * x + z * z) / (2 * 6371000 * 1.16), z), new Quaternion().setFromAxisAngle(up, random() * 0.5), new Vector3(w, h, d))); g.computeVertexNormals(); parts.push(g);
  }
  const mesh = new Mesh(mergeGeometries(parts), new MeshStandardMaterial({ color: 0x4a4a42, roughness: 1, flatShading: true })); mesh.layers.set(1); mesh.frustumCulled = false; return mesh;
}
