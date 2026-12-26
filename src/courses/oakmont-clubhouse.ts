import { CylinderGeometry } from 'three';
import type { Course } from '../course/course';
import { rng } from '../physics/types';
import type { Kit } from './kit';
import { along, ball, bar, inset, light, oblong, PAVING, prism, type Spot } from './plan';

/** The green of the boards and timbers, the white of the trim and the slate grey of the roofs, from the photographs of 2025. */
export const GREEN = 0x40664b, TIMBER = 0x2b5340, WHITE = 0xf2f1ea, ROOF = 0x6a6d72;
const BRICK = 0x8c5343, STUCCO = 0xf4f2e8, CANVAS = 0x0b4334, FLAGS = 0xb5a896, HEDGE = 0x304d27, MEMBRANE = 0xb9b7b0, LEAD = 0x8f9594;

/** The house stands 16.5 degrees off the frame. Here x runs up its long front from south to north and z out over the terrace, toward the 9th green. */
export const TURN = Math.PI / 2 + 0.288;
const HX = -232, HZ = 393, FLOOR = 19.47;
export const local = (x: number, z: number): [number, number] => [HX + x * Math.cos(TURN) + z * Math.sin(TURN), HZ - x * Math.sin(TURN) + z * Math.cos(TURN)];

/**
 * Oakmont's clubhouse, by Edward Stotz, 1904. The plan and the height of every ridge, eave and chimney come from the lidar survey and the aerial photograph; the walls, windows and
 * timbers of the front and the north side follow photographs (tools/courses/oakmont.md says which, and which sides no photograph shows).
 */
export function clubhouse(kit: Kit, course: Course): void {
  kit.at(HX, FLOOR, HZ, TURN);
  middle(kit); southGable(kit); northGable(kit); longWing(kit); veranda(kit); southWing(kit); court(kit);
  terrace(kit, (x, z) => course.height(...local(x, z)) - FLOOR);
}

/** The long roof between the two big gables, with a small timbered gable in the middle and a dormer on either side of it. */
function middle(kit: Kit): void {
  roof(kit, false, { a0: -12, a1: 13.5, c0: -10.5, c: -5.7, c1: -1.35, e0: 6.5, e1: 7.05, top: 10.7 });
  for (const x of [-6.45, -3.2, 4.4, 7.9]) sash(kit, x, 4.9, -1.35, 1.3, 1.5, 1, true);
  roof(kit, true, { a0: -5.5, a1: -0.75, c0: -1.6, c: 0.6, c1: 2.8, e0: 7.1, e1: 7.1, top: 9.75 });
  kit.within(0.6, 0, -0.72, 0, () => { timbered(kit, 6.7, 9.6, 1.2, 1.2, 6.95); sash(kit, 0, 7, 0.08, 0.85, 1.25, 1, true); sash(kit, 0, 4.9, 0, 2.5, 1.5, 2, true); });
  for (const x of [-4.6, 5.8]) dormer(kit, x, 7.65, -2.05, 2.6, 1.35, 2, GREEN);
}
/** The big gable at the south end of the front. Its outer slope runs on down to the veranda, and shed dormers break through it. */
function southGable(kit: Kit): void {
  roof(kit, true, { a0: -11, a1: -0.55, c0: -18.4, c: -11.7, c1: -7.7, e0: 4.65, e1: 7.5, top: 12.4 }); bigGable(kit, -11.7, 1.157, 1.225, [-14.2, -11.8, -9.4]);
  roof(kit, true, { a0: -19.2, a1: -9, c0: -15.4, c: -10, c1: -4.6, e0: 6, e1: 6, top: 9.9 }); kit.within(-10, 0, -19.2, Math.PI, () => { timbered(kit, 6.6, 9.8, 0.72, 0.72, 8.4); for (const s of [-3, 0, 3]) { sash(kit, s, 4.3, 0, 1.35, 1.35, 1); sash(kit, s, 0.9, 0, 1.35, 1.7, 1); } });
  // Two shed dormers, one behind the other, that step up the south slope.
  for (const [z, w, x, y] of [[-4.6, 3.4, -17.9, 5.2], [-8.6, 3.6, -16.4, 6.9]]) kit.within(x, y, z, -Math.PI / 2, () => dormer(kit, 0, 0, 0, w, 1.7, 2));
  chimney(kit, -11.4, -6.6, 1.5, 1.2, 15); chimney(kit, -7.9, -15.2, 1.4, 1.2, 14);
}
function northGable(kit: Kit): void {
  roof(kit, true, { a0: -10.6, a1: -0.55, c0: 9.2, c: 13.35, c1: 20.2, e0: 7.4, e1: 4.6, top: 12.4 }); bigGable(kit, 13.35, 1.205, 1.139, [11.2, 13.45, 15.7]);
  // Six bedroom windows in one white frame look north over the dining terrace, with a dormer above them.
  kit.within(19.3, 4.85, -6.6, Math.PI / 2, () => { dormer(kit, 0, 0, 0, 7.6, 2.1, 0); for (const s of [-1.9, 1.9]) sash(kit, s, 0.25, 0, 3, 1.6, 3); kit.box(-0.3, 0.3, -0.3, 2, 0, 0.03, 0xb9cdb4); });
  kit.within(17, 8.1, -5.7, Math.PI / 2, () => dormer(kit, 0, 0, 0, 2.9, 1.5, 3)); chimney(kit, 12.5, -10.2, 1.7, 1.2, 15.2);
}
/** White panels and green timbers over three windows, as on both ends of the front. `left` and `right` are the pitches of the two slopes. */
function bigGable(kit: Kit, x: number, left: number, right: number, windows: number[]): void {
  kit.within(x, 0, -0.52, 0, () => {
    timbered(kit, 6.75, 12.25, left, right, 9.15); kit.box(-1.65, 1.65, 7.6, 9.02, 0.02, 0.13, WHITE); for (const s of [-1.05, 0, 1.05]) sash(kit, s, 7.75, 0.1, 0.86, 1.1, 1, true); kit.box(-6.75 / left, 6.75 / right, 6.5, 6.66, 0, 0.12, WHITE);
    for (const w of windows) sash(kit, w - x, 4.85, 0, 1.4, 1.5, 1, true);
  });
}
/** The bedrooms: a long wing back from the north gable to the car park, with a cross gable near each end and a row of dormers on both slopes. */
function longWing(kit: Kit): void {
  roof(kit, true, { a0: -66, a1: -8, c0: 4.9, c: 12.2, c1: 18.4, e0: 6.2, e1: 6.2, top: 11.2 });
  kit.within(12, 0, -66, Math.PI, () => { timbered(kit, 6.75, 11.1, 0.8, 0.69, 8.9); for (const s of [-4.4, -1.5, 1.5, 4.4]) { sash(kit, s, 4.2, 0, 1.3, 1.5, 1); sash(kit, s, 0.7, 0, 1.3, 1.7, 1); } kit.box(-1.5, 1.5, 7.4, 8.7, 0, 0.08, WHITE); for (const s of [-0.75, 0.75]) sash(kit, s, 7.5, 0.05, 1.1, 1.1, 1); });
  roof(kit, false, { a0: 3.6, a1: 21.6, c0: -65.7, c: -61.5, c1: -57.3, e0: 6.2, e1: 6.2, top: 9.9 }); roof(kit, false, { a0: 11, a1: 22.2, c0: -45.6, c: -41, c1: -36.4, e0: 6.2, e1: 6.2, top: 11.1 });
  for (const [x, z, half, top, turn] of [[3.6, -61.5, 4.2, 9.8, -1], [21.6, -61.5, 4.2, 9.8, 1], [22.2, -41, 4.6, 11, 1]]) kit.within(x, 0, z, (turn * Math.PI) / 2, () => {
    const pitch = (top - 6.2) / half; timbered(kit, 6.45, top, pitch, pitch, 8.4); sash(kit, 0, 6.95, 0.05, 1.1, 1.2, 1); for (const s of [-2.2, 0, 2.2]) { sash(kit, s, 4.1, 0, 1.3, 1.5, 1); sash(kit, s, 0.7, 0, 1.3, 1.7, 1); }
  });
  // The great chimney stands against the north gable, over a white ground floor.
  kit.box(22.2, 22.26, -3, 2.9, -45.6, -36.4, WHITE).box(21.6, 21.66, -3, 2.9, -65.7, -57.3, WHITE); chimney(kit, 22.9, -41, 1.2, 2.5, 13.7, -3); for (const z of [-42, -41, -40]) kit.box(23.5, 23.62, 10.6, 13, z - 0.22, z + 0.22, BRICK, 'brick');
  chimney(kit, 9.6, -51.6, 0.9, 0.9, 12.2);
  for (const z of [-15.4, -21.8, -28.3, -51.3, -56]) kit.within(16.7, 7.55, z, Math.PI / 2, () => dormer(kit, 0, 0, 0, 1.7, 1.75, 1));
  // The windows below them are taller than the wall, so each one lifts the edge of the roof.
  for (const [z, n] of [[-12.6, 2], [-15.8, 1], [-19.1, 1], [-22.3, 1], [-25.5, 1], [-28.8, 1], [-32, 1], [-35.2, 1], [-49.4, 1], [-53.2, 1]]) kit.within(18.93, 4.75, z, Math.PI / 2, () => dormer(kit, 0, 0, 0, n > 1 ? 1.9 : 1.55, 2.05, n));
  for (const z of [-54.5, -47.5, -33, -25, -13.5]) kit.within(7, 6.9, z, -Math.PI / 2, () => dormer(kit, 0, 0, 0, z > -30 ? 2.9 : 1.9, 1.6, z > -30 ? 2 : 1));
  rows(kit, [4.9, -57], [4.9, -36.6], 1.9, 4.2); rows(kit, [18.4, -46.2], [18.4, -57], 1.9, 0);
  // Along the north side, a low run of rooms under a lean-to roof: the terrace room, and then the dining room with its four great windows.
  const [x, z0, z1] = [22.8, -36.3, -10]; prism(kit, oblong(16, x, z0, z1), -3, 4, WHITE); kit.clad([[[x + 0.5, 3.95, z1], [x + 0.5, 3.95, z0 - 0.3], [18.3, 4.8, z0 - 0.3], [18.3, 4.8, z1]]], ROOF, 'shingle'); kit.box(x, x + 0.48, 3.72, 3.93, z0 - 0.3, z1, WHITE).faces([[[x + 0.5, 3.75, z0 - 0.3], [16, 3.75, z0 - 0.3], [18.3, 4.8, z0 - 0.3], [x + 0.5, 3.95, z0 - 0.3]]], WHITE);
  along(kit, [x, -15.1], [x, -27.8], (l) => { const w = l / 4; for (let i = 0; i <= 4; i++) kit.box(-l / 2 + w * i - 0.2, -l / 2 + w * i + 0.2, -3, 3.72, 0, 0.16, WHITE); for (let i = 0; i < 4; i++) { const u = -l / 2 + w * (i + 0.5), h = w / 2 - 0.28; light(kit, u - h, u + h, 0.55, 2.55, 0.06, 1, 1); for (const s of [-1, 1]) light(kit, u + (s * h) / 2 - h / 2 + 0.08, u + (s * h) / 2 + h / 2 - 0.08, 2.85, 3.35, 0.06, 4, 1); } });
  glazed(kit, [x, -10.6], [x, -14.9], 2, 0.08); rows(kit, [x, -29], [x, -36], 0.9, 0);
}
/** The enclosed veranda along the whole front, all windows between white posts, and round the north corner. */
function veranda(kit: Kit): void {
  const e = 3.05, t = 4.3, a = -21.2, b = 24.4, z = 5.3;
  kit.clad([[[a, e, z], [b, e, z], [20.2, t, -1.4], [a, t, -1.4]], [[b, e, z], [b, e, -10.4], [20.2, t, -10.4], [20.2, t, -1.4]]], ROOF, 'shingle');
  kit.box(a, b, e - 0.32, e - 0.02, z - 0.55, z - 0.03, WHITE).box(b - 0.55, b - 0.03, e - 0.32, e - 0.02, -10.4, z - 0.03, WHITE); prism(kit, oblong(a, b - 0.7, -1, z - 0.8), -3, -0.02, BRICK, false, true);
  glazed(kit, [4.75, z - 0.7], [b - 0.7, z - 0.7], 5); glazed(kit, [a, z - 0.7], [-1.75, z - 0.7], 5); glazed(kit, [b - 0.7, z - 0.7], [b - 0.7, -10.4], 4); prism(kit, oblong(20.4, b - 0.7, -10.6, -10.2), -3, e, WHITE, false);
  // The front door, under a pediment.
  kit.within(1.5, 0, z - 0.7, 0, () => {
    kit.box(-3.4, 3.4, 2.72, 3.12, -0.3, 1.25, WHITE).faces([[[-3.6, 3.12, 1.35], [3.6, 3.12, 1.35], [0, 4.25, 1.35]]], STUCCO); for (const s of [-1, 1]) bar(kit, [s * 3.75, 3.1], [0, 4.33], 0.2, 1.4, WHITE);
    kit.clad([[[3.8, 3.12, 1.45], [3.8, 3.12, -2.4], [0, 4.4, -2.4], [0, 4.4, 1.45]], [[-3.8, 3.12, -2.4], [-3.8, 3.12, 1.45], [0, 4.4, 1.45], [0, 4.4, -2.4]]], ROOF, 'shingle'); kit.add(new CylinderGeometry(0.2, 0.2, 0.05, 16).rotateX(Math.PI / 2).translate(0, 3.55, 1.38), TIMBER);
    for (const s of [-3.1, -2.6, 2.6, 3.1]) kit.box(s - 0.15, s + 0.15, 0, 2.75, 0.9, 1.2, WHITE);
    kit.box(-3.2, 3.2, -0.1, 0.12, -0.2, 0.04, WHITE).box(-3.2, 3.2, 2.35, 2.75, -0.2, 0.04, WHITE); for (const s of [-1.35, 1.35]) { kit.box(s - 0.62, s + 0.62, 0, 2.3, -0.1, 0.03, WHITE); light(kit, s - 0.45, s + 0.45, 0.3, 2.12, 0.05, 2, 4); } light(kit, -0.62, 0.62, 0.5, 2.25, 0.02, 1, 1); for (const s of [-2.6, 2.6]) light(kit, s - 0.5, s + 0.5, 0.3, 2.25, 0.02, 1, 1);
  });
}
/** The low wing at the south end under one broad hipped roof, white below, with two timbered gables and a dormer over the terrace, and the entrance from the cars behind. */
function southWing(kit: Kit): void {
  const e = 3.05; roof(kit, false, { a0: -56.6, a1: -21, c0: -19.6, c: -7, c1: 4.7, e0: 3.3, e1: 3.3, top: 8.5, h0: 10, h1: 5, wall: WHITE, base: 0 }); prism(kit, oblong(-56.6, -21, -19.6, 4.7), -4.5, 0, BRICK, false, true);
  for (const x of [-42, -30]) { roof(kit, true, { a0: -4, a1: 2.6, c0: x - 2.6, c: x, c1: x + 2.6, e0: 4.55, e1: 4.55, top: 7.5, lap: 0.32 }); kit.within(x, 0, 2.63, 0, () => { timbered(kit, 4.5, 7.42, 1.13, 1.13, 5.1); sash(kit, 0, 5.2, 0.05, 0.75, 0.95, 1); }); }
  dormer(kit, -36.1, 4.95, 1.2, 2.8, 1.35, 3); roof(kit, true, { a0: -20.6, a1: -6, c0: -52.4, c: -48, c1: -43.6, e0: 3.7, e1: 3.7, top: 7.2, wall: WHITE }); kit.within(-48, 0, -20.6, Math.PI, () => { timbered(kit, 4, 7.1, 0.8, 0.8, 5.4); for (const s of [-2.6, 0, 2.6]) sash(kit, s, 1, 0, 1.3, 1.6, 1); });
  chimney(kit, -49, -0.6, 1.2, 1.4, 8.6);
  glazed(kit, [-48.2, 4.7], [-21.4, 4.7], 7, 0.12); kit.within(-52.6, 0, 4.72, 0, () => { for (const s of [-1.9, 0.6]) sash(kit, s, 1.05, 0, 1.2, 1.6, 1); kit.box(2.4, 3.5, 0, 2.25, 0, 0.06, WHITE); light(kit, 2.6, 3.3, 0.9, 2.05, 0.07, 2, 3); kit.box(-3.5, 1.9, -2.3, -0.15, -0.1, 0.03, 0x23352b).box(-3.8, 2.1, -0.15, 0.02, -0.1, 0.35, WHITE); });
  rows(kit, [-56.6, -19], [-56.6, 4.2], 1, 0); rows(kit, [-31, -19.6], [-43.4, -19.6], 1, 0); prism(kit, oblong(-50, -21.4, 4.65, 5.25), e - 0.32, e - 0.04, WHITE);
  // The wing at the front door, across from the oval of the drive.
  roof(kit, true, { a0: -38, a1: -9, c0: -30.4, c: -26, c1: -21.6, e0: 3.7, e1: 3.7, top: 7.2, wall: WHITE }); kit.within(-26, 0, -38, Math.PI, () => { timbered(kit, 4, 7.1, 0.8, 0.8, 5.4); sash(kit, 0, 4.4, 0.05, 0.8, 0.9, 1); for (const s of [-2.6, 2.6]) sash(kit, s, 0.9, 0, 1.3, 1.6, 1); });
  roof(kit, false, { a0: -32.6, a1: -20.6, c0: -30.4, c: -26.4, c1: -22.4, e0: 3.9, e1: 3.9, top: 7.6, wall: WHITE }); for (const [x, turn] of [[-32.6, -1], [-20.6, 1]]) kit.within(x, 0, -26.4, (turn * Math.PI) / 2, () => {
    timbered(kit, 4.1, 7.5, 0.92, 0.92, 5.6); if (turn > 0) { for (const s of [-2, 2]) sash(kit, s, 0.9, 0, 1.3, 1.6, 1); return; }
    // Double doors under a flat hood on brackets, with a lantern either side.
    kit.box(-1.5, 1.5, -0.6, 2.75, 0, 0.08, WHITE).box(-2, 2, 2.8, 3, 0, 1.7, WHITE).box(-2.1, 2.1, 3, 3.08, 0, 1.8, LEAD).box(-2.2, 2.2, -1, -0.02, 0, 1.9, PAVING).box(-2.2, 2.2, -1, -0.2, 1.9, 2.3, PAVING);
    for (const s of [-0.55, 0.55]) { kit.box(s - 0.52, s + 0.52, 0, 2.3, 0.06, 0.12, TIMBER); light(kit, s - 0.34, s + 0.34, 1, 2.1, 0.13, 2, 3, TIMBER); } for (const s of [-1.85, 1.85]) kit.box(s - 0.12, s + 0.12, 0, 2.8, 1.35, 1.6, WHITE).box(s - 0.1, s + 0.1, 1.8, 2.2, 0, 0.2, 0xf6dfae);
  });
  rows(kit, [-30.4, -37.6], [-30.4, -31], 0.9, 0); rows(kit, [-21.6, -31], [-21.6, -37.6], 0.9, 0);
}
/** Flat roofs between the wings, with kitchen vents on them. */
function court(kit: Kit): void {
  for (const [o, y] of [[oblong(-7.6, 5.2, -36.2, -10), 3.75], [oblong(-21.4, -14.8, -20.4, 0), 3.5]] as const) { prism(kit, o, -3, y, WHITE, false); prism(kit, inset(o, 0.02), y - 0.05, y, MEMBRANE); prism(kit, inset(o, -0.12), y - 0.35, y - 0.06, WHITE); }
  for (const [x, z, w] of [[-3, -26, 1], [1.5, -30, 0.7], [-1, -20, 0.8], [2.5, -23, 1.1]]) kit.box(x - w, x + w, 3.75, 4.5, z - 0.6, z + 0.6, 0xd6d8d6); rows(kit, [-7.6, -36], [-7.6, -20], 0.9, 0); rows(kit, [5, -36.2], [-7.4, -36.2], 0.9, 0);
}

/** The terrace in front: pale paving on a brick wall behind a clipped hedge, under three long runs of green awning, as in the aerial photograph. */
function terrace(kit: Kit, ground: (x: number, z: number) => number): void {
  const edge = 10.7, random = rng(1904); prism(kit, oblong(-52, 18.6, 4, edge), -3.4, -0.06, BRICK, false, true); prism(kit, oblong(-52.1, 18.7, 4, edge + 0.1), -0.08, 0, FLAGS);
  for (const [a, b] of [[4.5, 17.6], [-14.4, -2], [-50.4, -17.9]]) awning(kit, a, b, 5.35, 10.2);
  for (const [a, b] of [[5, 18.6], [-14.9, -2.1], [-51.8, -18.7]]) hedge(kit, a, b, edge + 0.75, ground, random);
  // The dining terrace round the north corner, with an awning and a hedge of its own.
  prism(kit, oblong(23.6, 28.8, -14.3, -1), -3.4, -0.06, BRICK, false, true); prism(kit, oblong(23.6, 28.9, -14.4, -0.9), -0.08, 0, FLAGS); const side = Math.PI / 2; kit.within(0, 0, 0, side, () => { awning(kit, 1.2, 14, 23.5, 28.3); hedge(kit, 1, 12.4, 29.6, (x, z) => ground(z, -x), random); });
  // Low shrubs and flowers below the dining room, and a yew at the end of it.
  for (let i = 0; i < 26; i++) { const z = -14.8 - i * 0.55, x = 24.6 + random() * 3.2, k = 0.55 + random() * 0.4; bush(kit, x, ground(x, z), z, k * 1.2, k * 1.5, i < 5 ? [0x3a5a2c, 0xc2408c, 0xa52a72] : random() < 0.4 ? [0x4c6b34, 0x67874a, 0x35502a] : [HEDGE, 0x4b7236, 0x25401d], random); }
  for (const [x, z, w, h] of [[25.2, -30.4, 1.7, 4.4], [26, -32.6, 1.5, 3.7], [24.8, -34.4, 1.4, 3.2]]) bush(kit, x, ground(x, z), z, w, h, [0x23391f, 0x35532e, 0x182b18], random);
  for (const [a, b, piers] of [[-1.6, 4.6, 1], [-18.4, -15.2, 0]]) {
    const low = ground((a + b) / 2, edge + 2); for (let i = 0; i < 5; i++) kit.box(a, b, low - 0.5, (low * (i + 1)) / 5.5, edge, edge + 0.35 * (i + 1), 0xb59f86); if (piers) for (const x of [a - 0.4, b + 0.4]) kit.box(x - 0.4, x + 0.4, low - 0.4, 0.2, edge - 0.3, edge + 1.9, BRICK, 'brick').box(x - 0.46, x + 0.46, 0.2, 0.3, edge - 0.37, edge + 1.97, FLAGS);
    const x = (a + b) / 2; kit.pole(x, edge + 0.1, 0, 0.9, 0.025, 0x1b1c1e, 6).pole(x, edge + 1.7, low, low + 0.9, 0.025, 0x1b1c1e, 6).within(x, 0, edge + 0.9, -Math.PI / 2, () => bar(kit, [-0.8, 0.9], [0.8, low + 0.9], 0.05, 0, 0x1b1c1e));
  }
}
/** A run of green canvas from the wall at `z0` down to a white rail at `z1`, over tables. */
function awning(kit: Kit, a: number, b: number, z0: number, z1: number): void {
  const y0 = 3.15, y1 = 2.3, n = Math.round((b - a) / 3.3);
  kit.faces([[[a, y1, z1], [b, y1, z1], [b, y0, z0], [a, y0, z0]], [[b, y1 - 0.03, z1], [a, y1 - 0.03, z1], [a, y0 - 0.03, z0], [b, y0 - 0.03, z0]], [[a, y1 - 0.3, z1], [b, y1 - 0.3, z1], [b, y1, z1], [a, y1, z1]], [[b, y1 - 0.3, z1 - 0.01], [a, y1 - 0.3, z1 - 0.01], [a, y1, z1 - 0.01], [b, y1, z1 - 0.01]], ...[a, b].flatMap((x) => [[[x, y1, z1], [x, y0, z0], [x, y1 - 0.3, z0], [x, y1 - 0.3, z1]], [[x, y1 - 0.3, z1], [x, y1 - 0.3, z0], [x, y0, z0], [x, y1, z1]]])], CANVAS);
  for (let i = 0; i <= n; i++) { const x = a + 0.12 + ((b - a - 0.24) * i) / n; kit.pole(x, z1 - 0.1, 0, y1, 0.045, WHITE, 8); bar3(kit, x, y0 - 0.06, z0, y1 - 0.06, z1); }
  for (let i = 0; i < n; i++) setting(kit, a + ((b - a) * (i + 0.5)) / n, (z0 + z1) / 2 + 0.1);
}
/** A shrub `h` tall and `w` in radius: an uneven mound under a coat of leaves, or of flowers. */
export function bush(kit: Kit, x: number, y: number, z: number, w: number, h: number, [core, light, dark]: readonly number[], random: () => number): void {
  const at = (a: number, b: number, k: number): number[] => { const lump = k * (1 + 0.13 * Math.sin(a * 3 + x * 5) * Math.sin(b * 5 + z * 3)); return [x + Math.cos(a) * Math.cos(b) * w * lump, y + h * 0.42 + Math.sin(b) * h * 0.58 * lump, z + Math.sin(a) * Math.cos(b) * w * lump]; };
  ball(kit, [x, y + h * 0.42, z], [w * 0.88, h * 0.52, w * 0.88], core); const coats: number[][][][] = [[], []];
  for (let i = 0, n = Math.round(170 * w * h) + 60; i < n; i++) { const a = random() * 6.283, b = Math.asin(random() * 1.5 - 0.5), d = 0.06 + random() * 0.07, t = random() * 6.3, k = 0.92 + random() * 0.1; coats[i % 2].push([0, 2.1, 4.2].map((o) => at(a - (Math.cos(o + t) * d) / w / Math.max(0.3, Math.cos(b)), b + (Math.sin(o + t) * d) / h, k + random() * 0.05))); }
  kit.faces(coats[0], light).faces(coats[1], dark);
}
/** A hedge clipped square, from the ground to just above the terrace, with leaves breaking its edges. */
function hedge(kit: Kit, a: number, b: number, z: number, ground: (x: number, z: number) => number, random: () => number): void {
  const n = Math.max(1, Math.round((b - a) / 1.6)), top = 0.62; for (let i = 0; i < n; i++) { const u = a + ((b - a) * i) / n, v = a + ((b - a) * (i + 1)) / n; kit.box(u, v, Math.min(ground(u, z + 0.5), ground(v, z + 0.5)) - 0.4, top, z - 0.55, z + 0.55, HEDGE); }
  const leaves: number[][][] = []; for (let i = 0; i < (b - a) * 110; i++) { const x = a + random() * (b - a), face = random() < 0.65, y = face ? top - random() * (top - ground(x, z) - 0.1) : top + 0.015, d = face ? z + 0.6 : z - 0.5 + random() * 1.05, k = 0.03 + random() * 0.045, t = random() * 3; const c = [0, 2.1, 4.2].map((o) => { const p = Math.cos(o + t) * k, q = Math.sin(o + t) * k; return face ? [x + p, y + q, d + random() * 0.05] : [x + p, y + random() * 0.04, d - q]; }); leaves.push(c); }
  kit.faces(leaves.filter((_, i) => i % 2), 0x3c5f2e).faces(leaves.filter((_, i) => !(i % 2)), 0x263f1f);
}
function bar3(kit: Kit, x: number, y0: number, z0: number, y1: number, z1: number): void { kit.faces([[[x - 0.03, y1, z1], [x - 0.03, y0, z0], [x + 0.03, y0, z0], [x + 0.03, y1, z1]], [[x - 0.03, y0, z0], [x - 0.03, y1, z1], [x - 0.03, y1 + 0.05, z1], [x - 0.03, y0 + 0.05, z0]], [[x + 0.03, y1, z1], [x + 0.03, y0, z0], [x + 0.03, y0 + 0.05, z0], [x + 0.03, y1 + 0.05, z1]]], WHITE); }
/** A white-clothed table and four green chairs. */
function setting(kit: Kit, x: number, z: number): void {
  kit.add(new CylinderGeometry(0.62, 0.66, 0.72, 12).translate(x, 0.37, z), 0xf4f3ee); for (let i = 0; i < 4; i++) kit.within(x, 0, z, (i * Math.PI) / 2 + 0.5, () => kit.box(-0.23, 0.23, 0.42, 0.47, 0.72, 1.15, 0x3b7560).box(-0.23, 0.23, 0.47, 0.92, 1.12, 1.16, 0x3b7560).box(-0.21, -0.17, 0, 0.42, 0.75, 1.14, TIMBER).box(0.17, 0.21, 0, 0.42, 0.75, 1.14, TIMBER));
}

interface Slope { /** Ends of the ridge's run, and how far a hip leans in from each. */ a0: number; a1: number; h0?: number; h1?: number; /** Across: one wall, the ridge, the other wall. */ c0: number; c: number; c1: number; e0: number; e1: number; top: number; lap?: number; wall?: number; base?: number }
/** A wing under a pitched roof, along x or, when `turned`, along z, gabled or hipped at each end, with white barge boards. */
export function roof(kit: Kit, turned: boolean, r: Slope): void {
  const { a0, a1, c0, c, c1, e0, e1, top, h0 = 0, h1 = 0, lap = 0.5, wall = GREEN, base = -3 } = r, t = 0.2, put = (l: number, y: number, a: number) => (turned ? [a, y, l] : [l, y, a]), way = (f: number[][][]) => (turned ? f.map((q) => q.slice().reverse()) : f);
  const p = (top - e0) / (c - c0), q = (top - e1) / (c1 - c), o0 = e0 - lap * p, o1 = e1 - lap * q, a = a0 - lap, b = a1 + lap, ra = h0 ? a0 + h0 : a, rb = h1 ? a1 - h1 : b, u = c0 - lap, v = c1 + lap;
  const skin = [[put(a, o1, v), put(b, o1, v), put(rb, top, c), put(ra, top, c)], [put(b, o0, u), put(a, o0, u), put(ra, top, c), put(rb, top, c)]]; if (h0) skin.push([put(a, o0, u), put(a, o1, v), put(ra, top, c)]); if (h1) skin.push([put(b, o1, v), put(b, o0, u), put(rb, top, c)]);
  kit.clad(way(skin), ROOF, 'shingle'); const w = 0.46, edge: number[][][] = [...skin.map((f) => f.map(([x, y, z]) => [x, y - t, z]).reverse()), [put(a, o1 - t, v), put(b, o1 - t, v), put(b, o1, v), put(a, o1, v)], [put(b, o0 - t, u), put(a, o0 - t, u), put(a, o0, u), put(b, o0, u)]];
  if (h0) edge.push([put(a, o0 - t, u), put(a, o1 - t, v), put(a, o1, v), put(a, o0, u)]); else edge.push([put(a, top - w, c), put(a, o1 - w, v), put(a, o1, v), put(a, top, c)], [put(a, o0 - w, u), put(a, top - w, c), put(a, top, c), put(a, o0, u)]);
  if (h1) edge.push([put(b, o1 - t, v), put(b, o0 - t, u), put(b, o0, u), put(b, o1, v)]); else edge.push([put(b, o1 - w, v), put(b, top - w, c), put(b, top, c), put(b, o1, v)], [put(b, top - w, c), put(b, o0 - w, u), put(b, o0, u), put(b, top, c)]);
  kit.faces(way(edge), WHITE);
  const walls = [[put(a0, base, c1), put(a1, base, c1), put(a1, e1, c1), put(a0, e1, c1)], [put(a1, base, c0), put(a0, base, c0), put(a0, e0, c0), put(a1, e0, c0)]];
  walls.push(h1 ? [put(a1, base, c1), put(a1, base, c0), put(a1, e0, c0), put(a1, e1, c1)] : [put(a1, base, c1), put(a1, base, c0), put(a1, e0, c0), put(a1, top - 0.1, c), put(a1, e1, c1)]); walls.push(h0 ? [put(a0, base, c0), put(a0, base, c1), put(a0, e1, c1), put(a0, e0, c0)] : [put(a0, base, c0), put(a0, base, c1), put(a0, e1, c1), put(a0, top - 0.1, c), put(a0, e0, c0)]);
  if (wall === WHITE) kit.faces(way(walls), wall); else kit.clad(way(walls), wall, 'shingle');
}
/** The half-timbered head of a gable that faces +z, peak over x = 0: posts between the beam at `y` and the collar at `mid`, and a herringbone above. */
export function timbered(kit: Kit, y: number, peak: number, left: number, right: number, mid: number): void {
  const edge = (h: number, s: number) => ((peak - h) / (s < 0 ? left : right)) * s; kit.faces([[[edge(y, -1), y, 0.03], [edge(y, 1), y, 0.03], [0, peak, 0.03]]], STUCCO);
  const line = (a: Spot, b: Spot, w = 0.19) => bar(kit, a, b, w, 0, TIMBER); line([edge(y, -1), y], [edge(y, 1), y], 0.24); line([edge(mid, -1), mid], [edge(mid, 1), mid], 0.2); line([0, mid], [0, peak - 0.25], 0.2);
  for (const s of [-1, 1]) {
    const pitch = s < 0 ? left : right; line([edge(y, s) * 0.97, y], [0, peak - 0.22], 0.2);
    for (let x = 0.4; x < Math.abs(edge(y, s)) - 0.3; x += 0.8) line([s * x, y], [s * x, Math.min(mid, peak - x * pitch)]);
    for (let d = Math.abs(edge(mid, s)) - 0.3; d > 0.2; d -= 0.62) { const k = (peak - mid - pitch * d) / (1 + pitch); line([s * d, mid], [s * (d + k), mid + k]); } for (let h = mid + 0.35; h < peak - 0.55; h += 0.62) { const k = (peak - h) / (1 + pitch); line([0, h], [s * k, h + k]); }
  }
}
/** White sash windows, `n` of them side by side in one frame. `small` puts small panes in the upper half. */
export function sash(kit: Kit, x: number, y: number, z: number, w: number, h: number, n: number, small = false): void {
  const l = x - w / 2, r = x + w / 2, each = w / n; kit.box(l - 0.11, r + 0.11, y - 0.09, y + h + 0.13, z - 0.02, z + 0.05, WHITE).box(l - 0.16, r + 0.16, y - 0.14, y - 0.06, z - 0.02, z + 0.13, WHITE);
  for (let i = 0; i < n; i++) { const a = l + each * i + 0.06, b = l + each * (i + 1) - 0.06; if (small) { light(kit, a, b, y + 0.04, y + h * 0.5 - 0.03, z + 0.055, 1, 1); light(kit, a, b, y + h * 0.5 + 0.03, y + h - 0.02, z + 0.055, each > 1 ? 4 : 3, 3); } else light(kit, a, b, y + 0.04, y + h - 0.02, z + 0.055, 1, 2); }
}
/** Rows of single windows along a wall, at one height or two. */
function rows(kit: Kit, a: Spot, b: Spot, y0: number, y1: number): void { along(kit, a, b, (l) => { const n = Math.max(1, Math.floor(l / 2.9)); for (let i = 0; i < n; i++) for (const y of [y0, y1]) if (y > 0) sash(kit, -l / 2 + (l * (i + 0.5)) / n, y, 0, 1.25, 1.5, 1); }); }
/** A dormer under a lean-to roof that runs back into the slope: white in front unless told otherwise, green at the sides. */
function dormer(kit: Kit, x: number, y: number, z: number, w: number, h: number, n: number, face = WHITE): void {
  kit.within(x, y, z, 0, () => {
    const a = w / 2, top = h, back = -3.4, rise = 1.15; kit.clad([[[a, -1, 0], [a, -1, back], [a, top + rise, back], [a, top, 0]], [[-a, -1, back], [-a, -1, 0], [-a, top, 0], [-a, top + rise, back]]], GREEN, 'shingle').box(-a, a, -0.6, top, -0.06, 0, face); if (n) sash(kit, 0, 0.2, 0, w - (face === WHITE ? 0.5 : 0.9), h - 0.5, n);
    const e = a + 0.28, s = rise / -back, z1 = 0.4, y1 = top + 0.06 - z1 * s, y2 = top + 0.06 + rise; kit.clad([[[-e, y1, z1], [e, y1, z1], [e, y2, back], [-e, y2, back]]], ROOF, 'shingle');
    kit.faces([[[-e, y1 - 0.18, z1], [e, y1 - 0.18, z1], [e, y1, z1], [-e, y1, z1]], [[e, y1 - 0.18, z1], [e, y2 - 0.18, back], [e, y2, back], [e, y1, z1]], [[-e, y2 - 0.18, back], [-e, y1 - 0.18, z1], [-e, y1, z1], [-e, y2, back]], [[e, y1 - 0.18, z1], [-e, y1 - 0.18, z1], [-e, y2 - 0.18, back], [e, y2 - 0.18, back]]], WHITE);
  });
}
export function chimney(kit: Kit, x: number, z: number, w: number, d: number, top: number, foot = 2): void {
  const o = oblong(x - w / 2, x + w / 2, z - d / 2, z + d / 2); prism(kit, o, foot, top - 0.1, BRICK, true, true); for (const [y0, y1, out] of [[0.75, 0.6, 0.05], [0.5, 0.3, 0.08], [0.3, 0.1, 0.13]]) prism(kit, inset(o, -out), top - y0, top - y1, BRICK, true, true); prism(kit, inset(o, -0.06), top - 0.1, top, LEAD); for (const s of [-0.25, 0.25]) kit.pole(x + s * w, z, top, top + 0.4, 0.13, 0x9a5b45, 8);
}
/** The veranda's wall: wide dark windows over white panels, between square white posts. */
function glazed(kit: Kit, a: Spot, b: Spot, bays: number, z = 0): void {
  along(kit, a, b, (l) => {
    const w = l / bays; kit.box(-l / 2, l / 2, -0.4, 0.62, -0.1, z, WHITE).box(-l / 2, l / 2, 2.45, 3, -0.1, z, WHITE).box(-l / 2, l / 2, 0.58, 0.68, z - 0.02, z + 0.1, WHITE);
    for (let i = 0; i <= bays; i++) { const x = -l / 2 + w * i; kit.box(x - 0.27, x + 0.27, -0.4, 3, -0.12, z + 0.1, WHITE).box(x - 0.33, x + 0.33, 2.5, 2.62, -0.12, z + 0.16, WHITE).box(x - 0.33, x + 0.33, -0.1, 0.12, -0.12, z + 0.16, WHITE); }
    for (let i = 0; i < bays; i++) { const x = -l / 2 + w * (i + 0.5), e = w / 2 - 0.3; for (const [p, q] of [[x - e, x - 0.05], [x + 0.05, x + e]]) { light(kit, p + 0.05, q - 0.05, 0.72, 2.42, z - 0.02, 1, 1); kit.box(p + 0.05, q - 0.05, 0.1, 0.5, z, z + 0.02, 0xe2e1da); } kit.box(x - 0.06, x + 0.06, 0.6, 2.5, -0.1, z + 0.05, WHITE); }
  });
}
