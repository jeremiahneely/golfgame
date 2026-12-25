import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CylinderGeometry, Group, IcosahedronGeometry, Mesh, MeshStandardMaterial, type Object3D, PlaneGeometry, SphereGeometry, SRGBColorSpace } from 'three';
import type { Course } from '../course/course';
import { rng } from '../physics/types';
import { GLASS, Kit } from './kit';
import { along, ball, inset, oblong, PAVING, prism, ring, type Spot, table, TRIM, windows } from './plan';

const RED = 0x7f4d3e, SHAKE = 0x8d7656, MEMBRANE = 0x3f4247, IRON = 0x17181a, CANVAS = 0x1f4f3c, HEDGE = 0x24441d, STONE = 0xb9b2a4, ASPHALT = 0x8f8f8c;

/** Metres east and south of UTM 18N (628600, 4513200), as in tools/courses/bethpage-black.py, in the course's frame, which faces north-east. */
const C = Math.SQRT1_2, place = (x: number, y: number): [number, number] => [(x - 2500 + y - 1250) * C, (y - 1250 - x + 2500) * C];

/**
 * The long brick clubhouse of 1935 above the 1st tee and the 18th green, and the most photographed sign in golf, on the railing behind the first tee.
 * The plan and every roof are measured from the lidar survey and the photograph. The brick, the windows and the shutters are estimates.
 */
export function build(course: Course): Object3D {
  const kit = new Kit(), group = new Group();
  clubhouse(kit, course); court(kit, course); range(kit, course); railing(kit, course, group);
  group.add(kit.build()); return group;
}

/** Four degrees off the frame. Here x runs up the length of the house and z out toward the car court, away from the course. */
const TURN = 0.0593, [HX, HZ] = place(1815, 1892);
const local = (x: number, z: number): [number, number] => [HX + x * Math.cos(TURN) + z * Math.sin(TURN), HZ - x * Math.sin(TURN) + z * Math.cos(TURN)];

/** A brick wing under a shake roof. Its ridge runs from `l0` to `l1` along x, or along z when `turned`, at `c` across between the walls `c0` and `c1`, which may be of different heights. */
function wing(kit: Kit, l0: number, l1: number, c0: number, c1: number, c: number, e0: number, e1: number, top: number, turned = false): void {
  const put = (l: number, y: number, a: number) => (turned ? [a, y, l] : [l, y, a]), way = (f: number[][][]) => (turned ? f.map((q) => q.slice().reverse()) : f), lap = 0.45, t = 0.2;
  const o0 = e0 - (lap * (top - e0)) / (c - c0), o1 = e1 - (lap * (top - e1)) / (c1 - c), a = l0 - lap, b = l1 + lap, u = c0 - lap, v = c1 + lap;
  kit.clad(way([[put(a, o1, v), put(b, o1, v), put(b, top, c), put(a, top, c)], [put(b, o0, u), put(a, o0, u), put(a, top, c), put(b, top, c)]]), SHAKE, 'shingle');
  kit.faces(way([
    [put(a, o1 - t, v), put(b, o1 - t, v), put(b, o1, v), put(a, o1, v)], [put(b, o0 - t, u), put(a, o0 - t, u), put(a, o0, u), put(b, o0, u)],
    [put(a, top - t, c), put(b, top - t, c), put(b, o1 - t, v), put(a, o1 - t, v)], [put(b, top - t, c), put(a, top - t, c), put(a, o0 - t, u), put(b, o0 - t, u)],
    [put(b, o1 - t, v), put(b, top - t, c), put(b, top, c), put(b, o1, v)], [put(b, top - t, c), put(b, o0 - t, u), put(b, o0, u), put(b, top, c)],
    [put(a, top - t, c), put(a, o1 - t, v), put(a, o1, v), put(a, top, c)], [put(a, o0 - t, u), put(a, top - t, c), put(a, top, c), put(a, o0, u)],
  ]), TRIM);
  const base = -1.6;
  kit.clad(way([
    [put(l0, base, c1), put(l1, base, c1), put(l1, e1, c1), put(l0, e1, c1)], [put(l1, base, c0), put(l0, base, c0), put(l0, e0, c0), put(l1, e0, c0)],
    [put(l1, base, c1), put(l1, base, c0), put(l1, e0, c0), put(l1, top - 0.1, c), put(l1, e1, c1)], [put(l0, base, c0), put(l0, base, c1), put(l0, e1, c1), put(l0, top - 0.1, c), put(l0, e0, c0)],
  ]), RED, 'brick');
}
/** Low rooms with black flat roofs behind a white parapet. */
function annexe(kit: Kit, o: Spot[], y: number): void { prism(kit, o, -1.6, y - 0.55, RED, false, true); prism(kit, inset(o, -0.12), y - 0.55, y, TRIM); prism(kit, inset(o, 0.35), y - 0.02, y + 0.02, MEMBRANE); }
/** A little gabled window standing out of a roof that rises toward `back`, which is -1 for a slope seen from +z. */
function dormer(kit: Kit, x: number, y: number, z: number, side: 1 | -1): void {
  kit.within(x, y, z, side > 0 ? 0 : Math.PI, () => {
    kit.box(-0.85, 0.85, -0.4, 1.35, -2.4, 0, TRIM).window(0, 0.12, 0, 0.95, 1.1, false, [2, 2]); kit.faces([[[-0.85, 1.35, 0], [0.85, 1.35, 0], [0, 2.05, 0]]], TRIM);
    kit.clad([[[1.05, 1.2, 0.2], [1.05, 1.2, -3], [0, 2.1, -3], [0, 2.1, 0.2]], [[-1.05, 1.2, -3], [-1.05, 1.2, 0.2], [0, 2.1, 0.2], [0, 2.1, -3]]], SHAKE, 'shingle');
  });
}
function chimney(kit: Kit, x: number, z: number, w: number, d: number, top: number): void {
  const o = oblong(x - w / 2, x + w / 2, z - d / 2, z + d / 2); prism(kit, o, 0, top - 0.5, RED, false, true); prism(kit, inset(o, -0.14), top - 0.5, top - 0.25, STONE); prism(kit, inset(o, -0.04), top - 0.25, top, RED, true, true);
  for (let k = -1; k <= 1; k++) kit.pole(x, z + k * d * 0.28, top, top + 0.4, 0.17, 0x9a5b41, 8);
}
/** A round window high in a gable that faces +z. */
function oculus(kit: Kit, y: number): void { for (const [r, z, colour] of [[0.62, 0.03, TRIM], [0.46, 0.06, GLASS]] as const) kit.add(new CylinderGeometry(r, r, 0.06, 20).rotateX(Math.PI / 2).translate(0, y, z), colour, colour === GLASS ? 'glass' : 'matte'); kit.box(-0.46, 0.46, y - 0.025, y + 0.025, 0.05, 0.11, TRIM).box(-0.025, 0.025, y - 0.46, y + 0.46, 0.05, 0.11, TRIM); }

/** The brick terrace over the 1st tee, from the round wall at the west end to the tables by the ballroom. */
const TERRACE: Spot[] = [[-47.5, -5], [-47.3, -12], [-44, -17.5], [-38, -21.5], [-26, -25.5], [-20, -30], [1, -31], [3, -42], [32, -42], [41, -33], [52, -28], [57, -21], [57, -11], [45, -11]];

function clubhouse(kit: Kit, course: Course): void {
  const floor = Math.max(course.height(...local(-15, -23)), course.height(...local(40, -24)), course.height(...local(17, 5))) + 0.08; kit.at(HX, floor, HZ, TURN); kit.shutter = 0x1d3a2b;
  prism(kit, TERRACE, -2.5, -0.02, PAVING);

  // The great hall in the middle, with dormers on both slopes and a tall chimney at each end.
  wing(kit, 1, 33.5, -15, 4.2, -7.2, 5.3, 4.6, 10.8);
  for (const x of [5.7, 12.4, 19.2, 25.8]) { dormer(kit, x, 6, 2.1, 1); dormer(kit, x, 6.4, -13, -1); }
  chimney(kit, 5, -6.6, 1.5, 3.2, 14); chimney(kit, 29.4, -6.6, 1.5, 3.2, 14);
  windows(kit, [1.5, 4.2], [14, 4.2], 0.7, 2.6, 1.35, 1.75, true); windows(kit, [21, 4.2], [33, 4.2], 0.7, 2.6, 1.35, 1.75, true);

  // Gabled wings across it at either end, each with a round window under its ridge.
  for (const [x0, x1] of [[-10.7, 1.4], [33, 45]] as const) {
    const x = (x0 + x1) / 2; wing(kit, -18.6, 12.4, x0, x1, x, 6.2, 6.2, 10, true);
    for (const [z, turn] of [[12.4, 0], [-18.6, Math.PI]] as const) kit.within(x, 0, z, turn, () => { oculus(kit, 7.7); for (const s of [-3.6, 0, 3.6]) kit.window(s, 4.1, 0, 1.15, 1.7, true, [2, 4]); if (turn) { kit.box(-1.5, 1.5, -0.2, 3.05, 0, 0.06, TRIM).box(-1.2, 1.2, 0, 2.6, 0.04, 0.1, GLASS, 'glass').box(-0.05, 0.05, 0, 2.6, 0.06, 0.14, TRIM); for (const s of [-1.45, 1.45]) kit.pole(s, 0.35, 0, 3.05, 0.14, TRIM, 12, 0.12); kit.box(-1.9, 1.9, 3.05, 3.35, 0, 0.75, TRIM); kit.faces([[[-1.9, 3.35, 0.75], [1.9, 3.35, 0.75], [0, 4.0, 0.75]]], TRIM); for (const s of [-3.9, 3.9]) kit.window(s, 0.5, 0, 1.3, 2.5, true, [2, 4]); } else for (const s of [-3.6, 0, 3.6]) kit.window(s, 0.7, 0, 1.3, 2.4, true, [2, 4]); });
  }
  windows(kit, [1.4, 12.2], [1.4, 4.6], 0.7, 2.4, 1.2, 1.9, true); windows(kit, [1.4, 12.2], [1.4, 4.6], 4.1, 1.6, 1.1, 2, true); windows(kit, [33, 4.6], [33, 12.2], 0.7, 2.4, 1.2, 1.9, true); windows(kit, [33, 4.6], [33, 12.2], 4.1, 1.6, 1.1, 2, true);
  windows(kit, [-10.7, 3.8], [-10.7, 12.2], 0.7, 2.4, 1.2, 1.9, true); windows(kit, [-10.7, 3.8], [-10.7, 12.2], 4.1, 1.6, 1.1, 2, true); windows(kit, [45, 12.2], [45, 3], 0.7, 2.4, 1.2, 1.9, true);

  // The bar and the pro shop to the west, under a long low slope toward the terrace.
  wing(kit, -36, -10.4, -18.5, -1, -7.5, 3.6, 4.7, 8.5); chimney(kit, -35.7, -8, 1.1, 2, 10.4);
  windows(kit, [-10.8, -18.5], [-35.8, -18.5], 0.25, 2.6, 1.7, 1, false);
  for (let i = 0; i < 3; i++) kit.within(-30 + i * 3.8, 6.35, -12.1, 0, () => kit.box(-0.6, 0.6, -0.3, 0.32, -0.6, 0.6, 0xe9ebec));
  for (let i = 0; i < 5; i++) kit.within(-23.6 + i * 2.6, 6.4, -3.9, 0, () => kit.box(-0.6, 0.6, -0.3, 0.35, -0.6, 0.6, 0xe9ebec));
  wing(kit, -43.2, -36, -13.8, -4, -9, 3.6, 3.6, 5.9); windows(kit, [-36.3, -13.8], [-43, -13.8], 0.4, 2.3, 1.3, 1.1); windows(kit, [-43.2, -13.6], [-43.2, -5], 0.4, 2.3, 1.3, 1.3);
  wing(kit, -2, 31, -35.3, -25, -30.3, 3.9, 3.9, 6.4, true); wing(kit, -44.6, -31, 12.8, 22.4, 17.6, 3.8, 3.8, 6.5);
  annexe(kit, oblong(-48, -35.2, -4.4, 12.8), 4.15); annexe(kit, oblong(-44.7, -35, 22.3, 30.8), 4.1); annexe(kit, [[-25.2, -1.2], [-10.6, -1.2], [-10.6, 3.6], [-20.6, 3.6], [-20.6, 30.8], [-25.2, 30.8]], 4.1);
  windows(kit, [-20.6, 30.4], [-20.6, 4], 0.7, 2.1, 1.3, 1.5); windows(kit, [-20.4, 3.6], [-11, 3.6], 0.7, 2.1, 1.3, 1.1); windows(kit, [-48, -4], [-48, 12.5], 0.7, 2.1, 1.3, 1.9); windows(kit, [-44.6, 13], [-44.6, 22.2], 0.7, 2.1, 1.3, 1.5, true);
  kit.within(-30.3, 0, 31, 0, () => { for (const s of [-3, 0, 3]) kit.window(s, 0.7, 0, 1.2, 2.1, true); });

  // The low east wing over the kitchens.
  wing(kit, 44.8, 65, -12, 2.7, -2.7, 3.1, 5.2, 7.6); windows(kit, [64.8, -12], [45.2, -12], 0.5, 2, 1.3, 1.7, true); windows(kit, [65, 2.4], [65, -11.6], 0.7, 2.1, 1.2, 2, true); windows(kit, [45.2, 2.7], [64.8, 2.7], 0.8, 2, 1.2, 2.4, true); chimney(kit, 61, 1, 1.1, 1.1, 9.2);

  ballroom(kit);

  // The front door: a little gable over it, and a long green canopy out to the cars.
  wing(kit, 3.6, 7.2, 14.6, 20.2, 17.4, 3.6, 3.6, 5.6, true);
  kit.within(17.4, 0, 7.2, 0, () => { kit.box(-1.6, 1.6, -0.6, 3, 0, 0.08, TRIM).box(-1.05, 1.05, -0.4, 2.5, 0.05, 0.12, 0x23382c).box(-0.03, 0.03, -0.4, 2.5, 0.1, 0.15, TRIM).box(-0.85, -0.25, 0.9, 2.2, 0.1, 0.15, GLASS, 'glass').box(0.25, 0.85, 0.9, 2.2, 0.1, 0.15, GLASS, 'glass').box(-3, 3, -2.5, -0.35, 0, 1.6, PAVING); });
  const a = 15.4, b = 19.4, m = 17.4, z0 = 7.2, z1 = 14.6, e = 2.7, r = 4.4;
  kit.faces([[[b, e, z1], [b, e, z0], [m, r, z0], [m, r, z1]], [[a, e, z0], [a, e, z1], [m, r, z1], [m, r, z0]], [[a, e, z1], [b, e, z1], [m, r, z1]], [[b, e, z0], [b, e, z1], [m, r - 0.03, z1], [m, r - 0.03, z0]], [[a, e, z1], [a, e, z0], [m, r - 0.03, z0], [m, r - 0.03, z1]], [[a, e - 0.35, z1], [b, e - 0.35, z1], [b, e, z1], [a, e, z1]], [[b, e - 0.35, z1], [b, e - 0.35, z0], [b, e, z0], [b, e, z1]], [[a, e - 0.35, z0], [a, e - 0.35, z1], [a, e, z1], [a, e, z0]]], CANVAS);
  for (const x of [a + 0.08, b - 0.08]) for (let z = z0 + 0.5; z < z1 + 0.2; z += 2.25) kit.pole(x, z, -1.2, e, 0.045, 0xd8d6cf, 8);

  // Clipped hedges and pink begonias under the front windows, and yews along the garden side.
  hedge(kit, 2.4, 13.6, 5.3, 0.9); hedge(kit, 21.4, 32.2, 5.3, 0.9); begonias(kit, 3, 14, 6.4); begonias(kit, 21, 32, 6.4); hedge(kit, 45.8, 56, -13.4, 0.8); hedge(kit, 0.2, 3.4, -30, 1.1);

  // Tables under green umbrellas: two ranks outside the bar, and the wedding terrace east of the ballroom.
  for (let i = 0; i < 6; i++) { table(kit, -23.8 + i * 2.9, -21.8, CANVAS); if (i > 0) table(kit, -21.8 + i * 3.4, -27.4, CANVAS); }
  for (const [x, z] of [[33.8, -32], [34.4, -27.6], [38.8, -22.8], [40.2, -30.6], [36.6, -24.6], [43.2, -24.4], [48.2, -23], [47.6, -18.4], [52.6, -17.8], [43.4, -18.6]]) table(kit, x, z, CANVAS);
  // The low round wall at the west end.
  const edge = TERRACE.slice(1, 5); for (let i = 0; i < 3; i++) along(kit, edge[i + 1], edge[i], (l) => kit.box(-l / 2 - 0.15, l / 2 + 0.15, -1, 0.55, -0.2, 0.2, RED).box(-l / 2 - 0.2, l / 2 + 0.2, 0.55, 0.65, -0.26, 0.26, STONE));
}

/** The white ballroom on the garden side: tall windows all round behind a colonnade, and a balustrade over it. */
function ballroom(kit: Kit): void {
  const hall = oblong(6.4, 28.2, -38, -14.5), porch = oblong(4.2, 30.4, -40.6, -16.4), corners = (o: Spot[]) => [[o[1], o[0]], [o[0], o[3]], [o[2], o[1]]] as const;
  prism(kit, hall, -1.6, 6.1, TRIM, false); prism(kit, inset(hall, -0.18), 6.1, 6.5, TRIM); prism(kit, inset(hall, 0.4), 6.48, 6.52, MEMBRANE);
  prism(kit, inset(porch, -0.2), 3.95, 4.35, TRIM); prism(kit, porch, 3.94, 3.95, TRIM); prism(kit, porch, -0.6, 0.02, STONE);
  for (const [a, b] of corners(hall)) windows(kit, a, b, 0.25, 3.1, 1.7, 0.75);
  for (const [a, b] of corners(inset(porch, 0.3))) along(kit, a, b, (l) => {
    const n = Math.round(l / 3.2); for (let i = 0; i <= n; i++) { const x = -l / 2 + (l * i) / n; kit.pole(x, 0, 0, 3.95, 0.2, TRIM, 14, 0.16).box(x - 0.28, x + 0.28, 0, 0.2, -0.28, 0.28, TRIM).box(x - 0.26, x + 0.26, 3.75, 3.95, -0.26, 0.26, TRIM).box(x - 0.16, x + 0.16, 4.35, 5.45, -0.16, 0.16, TRIM); }
    kit.box(-l / 2, l / 2, 5.2, 5.32, -0.1, 0.1, TRIM).box(-l / 2, l / 2, 4.42, 4.52, -0.08, 0.08, TRIM); for (let x = -l / 2 + 0.3; x < l / 2 - 0.1; x += 0.26) kit.box(x - 0.045, x + 0.045, 4.5, 5.2, -0.045, 0.045, TRIM);
  });
}
function hedge(kit: Kit, x0: number, x1: number, z: number, h: number): void {
  const random = rng(Math.round(x0 * 10 + 900)); kit.box(x0, x1, -1, h - 0.08, z - 0.4, z + 0.4, 0x1b3417);
  for (let x = x0; x < x1; x += 0.11) { const top = random() < 0.4, g = new IcosahedronGeometry(0.12 + random() * 0.08, 0); g.rotateX(random() * 6); g.translate(x, top ? h - 0.05 : random() * h, z + (top ? (random() - 0.5) * 0.8 : random() < 0.5 ? 0.42 : -0.42)); kit.add(g, random() < 0.5 ? HEDGE : 0x2f5525); }
}
function begonias(kit: Kit, x0: number, x1: number, z: number): void {
  const random = rng(1936 + Math.round(x0)); kit.box(x0, x1, -1, -0.45, z - 0.5, z + 0.5, 0x3a2a1c);
  for (let x = x0; x < x1; x += 0.1) { const g = new IcosahedronGeometry(0.12 + random() * 0.07, 0), r = random(); g.translate(x, -0.42 + random() * 0.14, z + (random() - 0.5) * 0.9); kit.add(g, r < 0.3 ? 0x2f5a2a : r < 0.75 ? 0xe07a92 : 0xf1c3cb); }
}

/** The round car court: a kerbed bed of grass and begonias in the middle, with the flag. */
function court(kit: Kit, course: Course): void {
  const [x, z] = local(17.3, 30.2), y = course.height(x, z); kit.at(x, y, z, TURN);
  prism(kit, ring(0, 0, 6.3, 32, 0), -0.6, 0.14, STONE); prism(kit, ring(0, 0, 6.05, 32, 0), 0, 0.17, 0x47702f); prism(kit, ring(0, 0, 2.9, 24, 0), 0, 0.22, 0x3a2a1c);
  const random = rng(35); for (let i = 0; i < 520; i++) { const a = random() * 6.283, r = Math.sqrt(random()) * 2.75; if (r < 0.5) continue; const g = new IcosahedronGeometry(0.11 + random() * 0.08, 0), c = random(); g.translate(Math.cos(a) * r, 0.26 + random() * 0.1, Math.sin(a) * r); kit.add(g, c < 0.3 ? 0x2f5a2a : c < 0.8 ? 0xe07a92 : 0xf5d5da); }
  kit.pole(0, 0, 0, 11.9, 0.09, 0xe6e6e2, 12, 0.045); ball(kit, [0, 12, 0], [0.11, 0.11, 0.11], 0xcaa54a);
  for (let i = 0; i < 13; i++) kit.box(0.06, 2.7, 10 + i * 0.12, 10.12 + i * 0.12, -0.012, 0.012, i % 2 ? 0xece9e2 : 0xa8252f); kit.box(0.06, 1.15, 10.72, 11.56, -0.02, 0.02, 0x1f2d5c);
}

/** The green canopy over the mats at the range, and the ball hut's white tent beyond it. */
function range(kit: Kit, course: Course): void {
  const [x, z] = place(1801, 2016.5), y = course.height(x, z) + 0.05; kit.at(x, y, z, Math.PI / 2 - 0.05);
  // It looks south-east down the range: here x runs along the mats and +z out over the grass.
  kit.box(-11.5, 11.5, -0.6, 0.02, -2, 2, ASPHALT);
  kit.faces([[[-11.6, 2.55, 2], [11.6, 2.55, 2], [11.6, 3.3, -2], [-11.6, 3.3, -2]], [[11.6, 2.52, 2], [-11.6, 2.52, 2], [-11.6, 3.27, -2], [11.6, 3.27, -2]], [[-11.6, 2.25, 2.01], [11.6, 2.25, 2.01], [11.6, 2.55, 2.01], [-11.6, 2.55, 2.01]]], CANVAS);
  for (let i = 0; i <= 8; i++) { const u = -11.4 + i * 2.85; kit.pole(u, 1.9, 0, 2.5, 0.05, 0xd8d6cf, 8).pole(u, -1.9, 0, 3.25, 0.05, 0xd8d6cf, 8); if (i < 8) kit.box(u + 0.65, u + 2.2, 0.02, 0.06, -0.3, 1.5, 0x2f6b3c); }
}

/** Brick laid over the lie of the land, in strips `wide` across along a line of photograph points. */
function walk(kit: Kit, course: Course, line: Spot[], wide: number): void {
  const pos: number[] = [], uv: number[] = [], up = (x: number, z: number) => course.height(x, z) + 0.035; let run = 0; kit.at(0, 0, 0, 0);
  for (let i = 0; i + 1 < line.length; i++) {
    const a = place(...line[i]), b = place(...line[i + 1]), l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, n = Math.ceil(l), m = Math.max(2, Math.ceil(wide / 1.2));
    const at = (s: number, t: number) => [a[0] + ux * l * s - uz * wide * (t - 0.5), a[1] + uz * l * s + ux * wide * (t - 0.5)];
    for (let j = 0; j < n; j++) for (let k = 0; k < m; k++) for (const [s, t] of [[0, 0], [1, 1], [1, 0], [0, 0], [0, 1], [1, 1]]) { const [x, z] = at((j + s) / n, (k + t) / m); pos.push(x, up(x, z), z); uv.push((run + ((j + s) / n) * l) / 2, ((k + t) / m) * wide / 2); }
    run += l;
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.computeVertexNormals(); kit.add(g, 0x9a6550, 'brick');
}

/** The black railing along the back of the 1st tee, with the warning everybody comes to be photographed beside. */
function railing(kit: Kit, course: Course, group: Group): void {
  walk(kit, course, [[1865, 1832], [1889, 1854]], 8.4);
  const posts: Spot[] = [[1857, 1822.5], [1866, 1829.8], [1875, 1837.4], [1888.5, 1849]].map(([x, y]) => place(x, y));
  for (let i = 0; i < 3; i++) {
    const [a, b] = [posts[i], posts[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(l / 1.8), turn = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
    for (let k = 0; k < n; k++) {
      const s = l / n, p = [a[0] + ((b[0] - a[0]) * (k + 0.5)) / n, a[1] + ((b[1] - a[1]) * (k + 0.5)) / n], y = course.height(p[0], p[1]); kit.at(p[0], y, p[1], turn);
      kit.box(-s / 2 - 0.03, -s / 2 + 0.03, -0.4, 1.12, -0.03, 0.03, IRON).box(-s / 2, s / 2, 1.0, 1.045, -0.02, 0.02, IRON).box(-s / 2, s / 2, 0.12, 0.155, -0.02, 0.02, IRON); ball(kit, [-s / 2, 1.15, 0], [0.045, 0.045, 0.045], IRON);
      for (let q = 1; q < 14; q++) kit.box(-s / 2 + (q * s) / 14 - 0.008, -s / 2 + (q * s) / 14 + 0.008, 0.14, 1.02, -0.008, 0.008, IRON);
    }
  }
  const [x, z] = place(1870.2, 1833.35), a = posts[1], b = posts[2], turn = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
  kit.at(x, course.height(x, z) + 0.08, z, turn).box(-0.605, 0.605, 0.04, 0.82, 0.025, 0.05, 0xdadad6);
  const face = new Mesh(new PlaneGeometry(1.2, 0.774), new MeshStandardMaterial({ map: warning(), roughness: 0.55 })); face.applyMatrix4(kit.spot); face.translateY(0.43); face.translateZ(0.058); group.add(face);
  // Benches on the brick, where the first groups wait for their time.
  for (const [u, v] of [[1877, 1841.5], [1881.5, 1845.3]]) { const [bx, bz] = place(u, v); kit.at(bx, course.height(bx, bz), bz, turn); for (const h of [-0.18, 0, 0.18]) kit.add(new BoxGeometry(1.7, 0.035, 0.13).translate(0, 0.45, h), 0x6f4b2c); for (const h of [0.62, 0.79]) kit.box(-0.85, 0.85, h - 0.06, h + 0.06, 0.26, 0.295, 0x6f4b2c); for (const s of [-0.7, 0.7]) kit.box(s - 0.03, s + 0.03, 0, 0.44, -0.22, 0.24, IRON).box(s - 0.03, s + 0.03, 0.4, 0.86, 0.23, 0.265, IRON); }
  // The starter's lectern and a shrub or two at the end of the rail.
  const [lx, lz] = place(1884.6, 1840); kit.at(lx, course.height(lx, lz), lz, turn + Math.PI).box(-0.4, 0.4, -0.2, 1.05, -0.25, 0.25, 0x1f3d2c).box(-0.46, 0.46, 1.05, 1.1, -0.32, 0.32, 0x6f4b2c);
  const bush = new SphereGeometry(0.7, 12, 8); bush.scale(1.2, 0.9, 1); const [sx, sz] = place(1855.8, 1821.4); kit.at(sx, course.height(sx, sz) + 0.4, sz, 0).add(bush, HEDGE);
}
function warning(): CanvasTexture {
  const c = document.createElement('canvas'); c.width = 1240; c.height = 800; const g = c.getContext('2d')!;
  g.fillStyle = '#f2f2ef'; g.fillRect(0, 0, 1240, 800); g.strokeStyle = '#1b1b1d'; g.lineWidth = 9; g.strokeRect(26, 26, 1188, 748); g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#d0353b'; g.font = '700 150px Arial, Helvetica, sans-serif'; g.fillText('-WARNING-', 620, 145);
  g.fillStyle = '#1b1b1d'; g.font = '400 92px Arial, Helvetica, sans-serif';
  ['The Black Course Is An', 'Extremely Difficult Course', 'Which We Recommend Only', 'For Highly Skilled Golfers'].forEach((t, i) => g.fillText(t, 620, 300 + i * 124, 1120));
  for (const [x, y] of [[90, 52], [1150, 52], [90, 748], [1150, 748]]) { g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t;
}
