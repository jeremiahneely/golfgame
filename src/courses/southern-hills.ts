import { CircleGeometry, ConeGeometry, CylinderGeometry, Group, type Object3D } from 'three';
import type { Course } from '../course/course';
import { GLASS, Kit } from './kit';
import { skyline } from './tulsa';

const PINK = 0xe8c2b8, TRIM = 0xf1e9dd, SLATE = 0x33363d, TIMBER = 0x2a2320, BRICK = 0x8c4a38, HEDGE = 0x24421c, IVY = 0x2e5020, GOLD = 0xd8c27a, STONE = 0xc9bba8;

/** Metres east and north of UTM 15N (230000, 3990000), as in tools/courses/southern-hills.py. */
const X = (e: number): number => e - 4450, Z = (n: number): number => 6050 - n;

/**
 * The clubhouse Maxwell's holes finish beneath, the clock tower over the practice ground and the ivy-grown shelter under the lawn,
 * with downtown Tulsa beyond. Roof lines and heights follow the lidar; colours, gables and windows follow photographs from 2020.
 */
export function build(course: Course): Object3D {
  const kit = new Kit(), group = new Group();
  // The ground floor sits at the height of the lawn on the north, where the golf is.
  const floor = course.height(X(4700), Z(5772));
  clubhouse(kit, floor);
  clock(kit, course);
  shelter(kit, course);
  // Downtown is nine and a half kilometres to the north-west, seen from the 1st tee.
  const c = 0.998091, s = -0.061769;
  group.add(kit.build(), skyline((x, z) => [c * x + s * z - 13280.7, -s * x + c * z - 10354.3], 0.0618, 1.5));
  return group;
}

/** A range of building along x between eastings, `n0` to `n1` northings, with a slate roof over it. */
function range(kit: Kit, floor: number, e0: number, e1: number, n0: number, n1: number, eave: number, ridge: number): void {
  const w = e1 - e0, d = n1 - n0;
  kit.at(X((e0 + e1) / 2), floor, Z((n0 + n1) / 2), 0);
  kit.box(-w / 2, w / 2, -6, eave, -d / 2, d / 2, PINK);
  kit.gable(w, d, eave, ridge, 0.55, SLATE, PINK);
  kit.box(-w / 2 - 0.12, w / 2 + 0.12, eave - 0.18, eave, -d / 2 - 0.12, d / 2 + 0.12, TRIM);
}
/** A gable that faces the course, `w` wide, standing out from a wall at northing `n`. Half-timbered where the old house is. */
function gable(kit: Kit, floor: number, e: number, n: number, w: number, eave: number, rise: number, deep: number, timber: boolean): void {
  // The kit's front faces +z, so turn it about to face north.
  kit.at(X(e), floor, Z(n), Math.PI);
  kit.box(-w / 2, w / 2, -6, eave, -deep, 0, PINK);
  kit.faces([[[-w / 2, eave, 0], [w / 2, eave, 0], [0, eave + rise, 0]]], timber ? TRIM : PINK);
  const lap = 0.35, X0 = w / 2 + lap, low = eave - (lap * rise) / (w / 2);
  kit.faces([
    [[-X0, low, 0.35], [0, eave + rise + 0.12, 0.35], [0, eave + rise + 0.12, -deep - 2], [-X0, low, -deep - 2]],
    [[X0, low, -deep - 2], [0, eave + rise + 0.12, -deep - 2], [0, eave + rise + 0.12, 0.35], [X0, low, 0.35]],
  ], SLATE);
  if (!timber) return;
  kit.box(-0.1, 0.1, eave, eave + rise - 0.25, 0, 0.08, TIMBER).box(-w / 2, w / 2, eave - 0.05, eave + 0.18, 0, 0.1, TIMBER);
  for (const side of [-1, 1]) kit.faces([side > 0
    ? [[0.15, eave + 0.15, 0.07], [w * 0.3, eave + 0.15, 0.07], [0.15, eave + rise * 0.55, 0.07]]
    : [[-w * 0.3, eave + 0.15, 0.07], [-0.15, eave + 0.15, 0.07], [-0.15, eave + rise * 0.55, 0.07]]], TIMBER);
  for (const side of [-1, 1]) kit.box(side * (w / 4) - 0.07, side * (w / 4) + 0.07, eave, eave + rise * 0.42, 0, 0.07, TIMBER);
}
/** A row of tall windows on a north wall at northing `n`, between two eastings. */
function row(kit: Kit, floor: number, e0: number, e1: number, n: number, y: number, h: number, wide: number, gap: number): void {
  kit.at(X((e0 + e1) / 2), floor, Z(n), Math.PI);
  const count = Math.max(1, Math.floor((e1 - e0 + gap) / (wide + gap))), span = count * (wide + gap) - gap;
  for (let i = 0; i < count; i++) kit.window(-span / 2 + wide / 2 + i * (wide + gap), y, 0, wide, h, false, [3, 2]);
}
/** A canted bay under its own little pointed roof. */
function bay(kit: Kit, floor: number, e: number, n: number): void {
  kit.at(X(e), floor, Z(n), Math.PI);
  kit.box(-3, 3, -6, 5.2, -0.4, 1.3, PINK).box(-3.15, 3.15, 5, 5.3, -0.4, 1.45, TRIM);
  kit.window(0, 1.1, 1.3, 5, 3.4, false, [6, 3]);
  kit.hip(6.9, 4.2, 5.3, 8.4, 0.2, 0.2, SLATE);
}
function chimney(kit: Kit, floor: number, e: number, n: number, top: number): void {
  kit.at(X(e), floor, Z(n), 0).box(-0.75, 0.75, 4, top, -0.6, 0.6, TRIM).box(-0.9, 0.9, top - 0.35, top, -0.75, 0.75, STONE);
  for (const x of [-0.35, 0.35]) kit.pole(x, 0, top, top + 0.55, 0.18, BRICK, 8);
}

function clubhouse(kit: Kit, floor: number): void {
  // The long body, the high middle, the wing to the south and the low end by the tennis courts.
  range(kit, floor, 4654, 4704, 5734, 5752, 5.2, 10.2);
  range(kit, floor, 4700, 4752, 5728, 5748, 6.5, 13.4);
  range(kit, floor, 4744, 4776, 5721, 5736, 4.6, 8.6);
  range(kit, floor, 4668, 4712, 5722, 5736, 4.8, 8.4);
  // The south wing, its ridge running north and south.
  kit.at(X(4752), floor, Z(5705), Math.PI / 2).box(-20, 20, -6, 7, -12, 12, PINK).gable(40, 24, 7, 14.4, 0.55, SLATE, PINK);
  // The dining room that reaches out toward the 18th, under a broad low roof with a row of gables over its windows.
  range(kit, floor, 4668, 4700, 5750, 5765, 4.6, 8.8);
  for (const e of [4678, 4684.5, 4691]) gable(kit, floor, e, 5766, 6.2, 4.6, 3.2, 5, false);
  row(kit, floor, 4674, 4695, 5766, 1.1, 2.9, 4.6, 1.7);
  bay(kit, floor, 4670.5, 5765); bay(kit, floor, 4698, 5765);
  // Round-headed windows along the west end.
  kit.at(X(4661), floor, Z(5752), Math.PI);
  for (const x of [-3.6, 0, 3.6]) { kit.window(x, 1.4, 0, 2, 1.7, false, [3, 2]); const g = new CircleGeometry(1.08, 16, 0, Math.PI); g.translate(x, 3.14, 0.06); kit.add(g, GLASS, 'glass'); }
  // The old front: a clock gable and three small half-timbered ones over the terrace.
  gable(kit, floor, 4706, 5752, 9, 6.4, 4.4, 5, true);
  kit.at(X(4706), floor, Z(5752), Math.PI).window(0, 1, 0, 6, 4.6, false, [6, 3]);
  const face = new CircleGeometry(0.55, 20); face.translate(0, 8.5, 0.12); kit.add(face, GOLD);
  for (const e of [4716, 4725, 4734]) gable(kit, floor, e, 5750.5, 5.2, 3.2, 2.6, 3, true);
  kit.at(X(4725), floor, Z(5749), Math.PI);
  for (let x = -12; x <= 12; x += 2) kit.window(x, 0.3, 0, 1.4, 2.4, false, [2, 3]);
  kit.box(-13, 13, 2.95, 3.2, -0.3, 0.6, TIMBER);
  // The terrace, its wall, tables and outdoor hearth.
  kit.at(X(4718), floor, Z(5760), 0).box(-10, 10, -4, 0.12, -8, 6, STONE);
  kit.box(-10.3, 10.3, 0, 0.75, 5.7, 6, TRIM).box(-10.3, -10, 0, 0.75, -6, 6, TRIM).box(10, 10.3, 0, 0.75, -6, 6, TRIM);
  for (const [x, z] of [[-6, 3], [-2, 0], [3, 3], [7, 0], [-6, -3], [2, -3], [-2, 4]]) {
    kit.pole(x, z, 0.1, 0.82, 0.07, TIMBER, 6).pole(x, z, 0.82, 0.88, 0.75, 0x8a5a34, 14);
    for (const side of [-1.1, 1.1]) kit.box(x + side - 0.28, x + side + 0.28, 0.12, 0.6, z - 0.28, z + 0.28, 0x8a5a34);
  }
  kit.box(-9.5, -6.5, 0, 2.2, -7.6, -6.6, TRIM).box(-8.9, -7.1, 0.2, 1.2, -6.62, -6.55, TIMBER).box(-8.4, -7.6, 2.2, 3.6, -7.5, -6.9, TRIM);
  // Clipped beds in front of the dining room.
  kit.at(X(4684), floor, Z(5770), 0);
  for (let x = -17; x <= 17; x += 2.4) kit.box(x - 1.1, x + 1.1, -1.5, 0.45 + 0.18 * Math.sin(x * 1.7), -0.9, 0.9, HEDGE);
  for (const x of [-9, 1, 9]) kit.box(x - 2.2, x + 2.2, -1.5, 0.3, 1, 2.4, x === 1 ? 0x7a2a30 : 0xa89a2c);
  // The turret at the east end.
  kit.at(X(4740), floor, Z(5766), 0).pole(0, 0, -6, 7.4, 4, PINK, 8).pole(0, 0, 7.2, 7.6, 4.35, TRIM, 8);
  const cap = new ConeGeometry(4.7, 4.6, 8); cap.translate(0, 9.9, 0); kit.add(cap, SLATE).pole(0, 0, 12.1, 13.2, 0.06, TIMBER, 6);
  for (let i = 0; i < 8; i += 2) kit.within(0, 0, 0, (i * Math.PI) / 4 + Math.PI / 8, () => kit.window(0, 4.2, 3.7, 1.1, 1.5, false, [2, 3]));
  for (const [e, n, top] of [[4706, 5743, 15], [4722, 5740, 15.6], [4742, 5737, 14.8], [4664, 5743, 11.8], [4752, 5716, 15.8]]) chimney(kit, floor, e, n, top);
  // The south front, on the entrance drive.
  for (const [e, n] of [[4670, 5722], [4686, 5722], [4700, 5722]]) { kit.at(X(e), floor, Z(n), 0); for (let x = -5; x <= 5; x += 3.3) kit.window(x, 1, 0, 1.6, 2.2, false, [2, 3]); }
  kit.at(X(4752), floor, Z(5685), 0);
  for (const x of [-7, -2.4, 2.4, 7]) kit.window(x, 1.2, 0, 2.2, 2.8, false, [3, 3]).window(x, 5, 0, 1.6, 1.5, false, [2, 2]);
  // The flag on the lawn.
  kit.at(X(4738), floor, Z(5778), 0).pole(0, 0, -3, 14, 0.11, 0xe8e8e8, 8).box(0.1, 3.4, 11.8, 13.9, -0.02, 0.02, 0xb22234);
  for (let i = 0; i < 3; i++) kit.box(0.12, 3.42, 12.1 + i * 0.6, 12.35 + i * 0.6, -0.04, 0.04, 0xf2f2f2);
  kit.box(0.1, 1.5, 12.8, 13.9, -0.05, 0.05, 0x3c3b6e);
}

/** The tower by the upper tee of the range, where a ball dispenser once stood. */
function clock(kit: Kit, course: Course): void {
  const x = X(4464), z = Z(5831.5), y = course.height(x, z);
  kit.at(x, y, z, 0.45);
  kit.box(-1.95, 1.95, -1, 7.8, -1.95, 1.95, TRIM).box(-2.2, 2.2, 7.8, 8.15, -2.2, 2.2, BRICK).box(-1.65, 1.65, 8.15, 11.4, -1.65, 1.65, TRIM).box(-1.95, 1.95, 11.4, 11.65, -1.95, 1.95, TIMBER);
  kit.hip(4.4, 4.4, 11.65, 14.6, 0.15, 0.15, SLATE).pole(0, 0, 14.5, 16, 0.07, GOLD, 6);
  kit.around(3.3, 3.3, (_w, front) => {
    const rim = new CylinderGeometry(0.82, 0.82, 0.08, 24); rim.rotateX(Math.PI / 2); rim.translate(0, 10, front + 0.03); kit.add(rim, BRICK);
    const dial = new CircleGeometry(0.66, 24); dial.translate(0, 10, front + 0.09); kit.add(dial, 0xf6f1df);
    kit.box(-0.04, 0.04, 9.98, 10.48, front + 0.1, front + 0.11, TIMBER).box(-0.02, 0.4, 9.96, 10.04, front + 0.1, front + 0.12, TIMBER);
  });
  kit.window(0, 4.6, 1.95, 0.7, 1.3, false, [2, 3]).box(-0.65, 0.65, 0, 2.2, 1.9, 2, BRICK);
}

/** The shelter cut into the bank below the lawn: pink wall, an archway, ivy and a clipped garden on its roof. */
function shelter(kit: Kit, course: Course): void {
  const x = X(4682), z = Z(5782.8), y = course.height(x, z);
  kit.at(x, y, z, Math.PI);
  kit.box(-6.4, 6.4, -1, 3.4, -5.6, 0, PINK).box(-6.6, 6.6, 3.4, 3.65, -5.8, 0.2, TRIM);
  kit.box(-1.8, 1.8, 0, 2.3, -0.1, 0.06, TIMBER);
  const arch = new CircleGeometry(1.8, 20, 0, Math.PI); arch.scale(1, 0.45, 1); arch.translate(0, 2.3, 0.07); kit.add(arch, TIMBER);
  for (const side of [-4.2, 4.2]) kit.window(side, 0.9, 0, 1.1, 1.4, false, [2, 3]);
  for (const [x0, x1, low] of [[-6.5, -5, 0], [-3.2, -2.3, 1.4], [2.3, 3.2, 1.6], [5, 6.5, 0], [-6.5, 6.5, 2.9]]) kit.box(x0, x1, low, 3.7, 0, 0.14, IVY);
  for (const d of [-0.4, -5.2]) kit.box(-6.2, 6.2, 3.65, 4.3, d - 0.4, d + 0.4, HEDGE);
  for (const side of [-5.8, -2, 2, 5.8]) kit.box(side - 0.4, side + 0.4, 3.65, 4.3, -5.2, -0.4, HEDGE);
  for (const side of [-4, 4]) kit.box(side - 0.9, side + 0.9, 0.35, 0.5, 0.5, 1.1, 0x6e4628).box(side - 0.9, side + 0.9, 0.5, 1, 0.42, 0.52, 0x6e4628);
}
