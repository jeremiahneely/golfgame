import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, type Object3D, Quaternion, RepeatWrapping, SRGBColorSpace, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Course } from '../course/course';
import { rng } from '../physics/types';
import { Kit } from './kit';
import { chimney, clubhouse, GREEN, local, roof, ROOF, sash, timbered, TURN, WHITE } from './oakmont-clubhouse';
import { along, ball, inset, oblong, prism, type Spot } from './plan';

const CONCRETE = 0xb4aea2, WOOD = 0x6b5138;

/** The clubhouse of 1904 and its neighbours, the shelters round the course, and the Pennsylvania Turnpike, which has cut the course in two since the 1940s. */
export function build(course: Course): Object3D {
  const kit = new Kit(), group = new Group();
  clubhouse(kit, course); shop(kit, course); starter(kit, course); lodge(kit, -301.6, 327.6, TURN, 14.05); lodge(kit, -303.4, 298, Math.PI / 2, 12.45); carts(kit, course); flagpole(kit, course); pool(kit, course); shelters(kit, course); piers(kit, course);
  group.add(kit.build(), ...turnpike(course)); return group;
}

/** The pro shop: white, with a flat-topped roof, a small gable to the course, and a wing toward the clubhouse that opens into a porch on square white columns. */
function shop(kit: Kit, course: Course): void {
  const [x, z] = local(47.2, -35.2), floor = 15.75, ground = (u: number, v: number) => course.height(...local(47.2 + u, v - 35.2)) - floor; kit.at(x, floor, z, TURN); const o = oblong(-9.4, 9.4, -14.8, 8), eave = inset(o, -0.55), deck: Spot[] = [[-5.4, -11.8], [6.4, -11.8], [6.4, 7.5], [-5.4, 7.5]], e = 3.45, t = 6.3;
  prism(kit, o, -2.5, e, WHITE, false); for (let i = 0; i < 4; i++) { const a = eave[(i + 1) % 4], b = eave[i], c = deck[i], d = deck[(i + 1) % 4]; kit.clad([[[a[0], e, a[1]], [b[0], e, b[1]], [c[0], t, c[1]], [d[0], t, d[1]]]], ROOF, 'shingle'); }
  prism(kit, eave, e - 0.24, e - 0.01, WHITE); prism(kit, deck, t - 0.06, t + 0.05, 0xd9d6cf); for (const s of [-6, -1, 4]) kit.box(0.4, 1.6, t, t + 0.6, s - 0.6, s + 0.6, 0xcdd0cf); prism(kit, inset(o, -0.04), 0.05, 0.25, GREEN, false);
  for (let i = 2; i < 4; i++) { const wide = i % 2 ? 22.8 : 18.8, n = i % 2 ? 5 : 5, mid = i % 2 ? -3.4 : 0, out = i % 2 ? 9.4 : 14.8; kit.within(0, 0, 0, (i * Math.PI) / 2, () => { for (let k = 0; k < n; k++) if (i === 3 || k !== 2) sash(kit, mid + wide * ((k + 0.5) / n - 0.5), 0.95, out + 0.03, 1.9, 1.65, 2); }); }
  kit.within(9.4, 0, 4.2, Math.PI / 2, () => { for (const s of [-0.8, 0.8]) sash(kit, s, 1.1, 0, 0.85, 1.3, 1, true); });
  roof(kit, false, { a0: 4, a1: 9.45, c0: -2.7, c: 0.2, c1: 3.1, e0: 3.75, e1: 3.75, top: 6.2, wall: WHITE, base: 3.4 }); kit.within(9.46, 0, 0.2, Math.PI / 2, () => timbered(kit, 3.7, 6.1, 0.845, 0.845, 6));
  // The wing: rooms at the back, and the porch along its front and round its end.
  const w = 11.3; roof(kit, false, { a0: -9.6, a1: 9.7, c0: w - 4.4, c: w, c1: w + 4.4, e0: 3.6, e1: 3.6, top: 6.35, h0: 4.6, wall: WHITE, base: 3.3 }); kit.within(9.72, 0, w, Math.PI / 2, () => { timbered(kit, 3.55, 6.25, 0.625, 0.625, 6.15); kit.box(-4.4, 4.4, 3.05, 3.45, -0.1, 0.06, WHITE); });
  prism(kit, oblong(-9.4, 4.4, 7.9, 12.4), -2.5, 3.6, WHITE, false); for (let i = 0; i < 8; i++) { const a = -9.6 + i * 2.44; prism(kit, oblong(a, a + 2.44, 7.9, 15.9), -3, Math.max(0, ...[12.4, 14, 15.9].flatMap((v) => [a, a + 2.44].map((u) => ground(u, v) + 0.06))), 0xc9c3b6); } kit.box(-9.6, 9.7, 3.05, 3.4, 15.45, 15.7, WHITE).box(-9.6, 9.7, 3.3, 3.36, 7.9, 15.7, 0xe4e2da);
  for (let i = 0; i < 9; i++) if (i < 8) kit.box(-9.55 + i * 2.4, -9.25 + i * 2.4, 0, 3.1, 15.4, 15.7, WHITE); for (const v of [15.45, 12.6, 10, 7.95]) kit.box(9.35, 9.8, 0, 3.1, v - 0.22, v + 0.22, WHITE).box(9.28, 9.87, 0, 0.2, v - 0.29, v + 0.29, WHITE);
  along(kit, [-9.4, 12.4], [4.4, 12.4], () => { for (const s of [-5, -2.4, 2.4, 5]) sash(kit, s, 0.7, 0, 1.9, 1.9, 2); kit.box(-1, 1, 0, 2.5, 0, 0.08, WHITE); for (const s of [-0.48, 0.48]) sash(kit, s, 0.2, 0.06, 0.75, 2.05, 1); }); for (const u of [5.6, 7.6]) kit.box(u - 0.35, u + 0.35, 0.42, 0.5, 10.4, 11.6, 0x3b3d3a).box(u - 0.35, u + 0.35, 0.5, 1, 10.3, 10.4, 0x3b3d3a);
  roof(kit, true, { a0: -24.8, a1: -11, c0: -3.2, c: 0.2, c1: 3.6, e0: 3.3, e1: 3.3, top: 5.5, wall: WHITE }); kit.within(0.2, 0, -24.8, Math.PI, () => { timbered(kit, 3.4, 5.4, 0.65, 0.65, 4.3); kit.box(-1.2, 1.2, -0.4, 2.6, 0, 0.09, WHITE); for (const s of [-0.5, 0.5]) sash(kit, s, 0.25, 0.06, 0.8, 2.05, 1); });
  // Tall grasses along the foot of it, then a screen of dark arborvitae.
  const random = rng(18), blades: number[][][][] = [[], [], []]; for (let i = 0; i < 300; i++) {
    const v = -7 + random() * 22, u = 11 + random() * 1.2, y = ground(u, v) - 0.05, h = 0.75 + random() * 0.45; for (let k = 0; k < 11; k++) { const t = random() * 6.3, c = Math.cos(t), q = Math.sin(t), lean = 0.1 + random() * 0.4, w = 0.014, f = [[u - q * w, y, v + c * w], [u + q * w, y, v - c * w], [u + c * lean * 0.35 + q * w, y + h * 0.7, v + q * lean * 0.35 - c * w], [u + c * lean, y + h, v + q * lean], [u + c * lean * 0.35 - q * w, y + h * 0.7, v + q * lean * 0.35 + c * w]]; blades[k % 3].push(f, f.slice().reverse()); } }
  blades.forEach((f, i) => kit.faces(f, [0xc9ae76, 0xb39458, 0x97894f][i]));
  for (let i = 0; i < 9; i++) { const v = -7.6 - i * 0.95, u = 11.6 + random() * 0.6, y = ground(u, v), h = 2.3 + random() * 1.1; kit.pole(u, v, y - 0.1, y + h * 0.35, 0.42, 0x223a26, 9, 0.5).pole(u, v, y + h * 0.35, y + h, 0.5, 0x28442c, 9, 0.04); }
}
/** The starter's white hut by the first tee. */
function starter(kit: Kit, course: Course): void {
  const b = course.data.buildings.find((h) => h.kind === 'starter'); if (!b) return; const n = b.outline.length, x = b.outline.reduce((s, p) => s + p[0], 0) / n, z = b.outline.reduce((s, p) => s + p[1], 0) / n;
  kit.at(x, 16.16, z, TURN + Math.PI / 2); roof(kit, true, { a0: -2.9, a1: 2.9, c0: -2.6, c: 0, c1: 2.6, e0: 2.75, e1: 2.75, top: 4.8, wall: WHITE, base: -1.5 }); for (const t of [0, Math.PI]) kit.within(0, 0, 0, t, () => { kit.within(0, 0, 2.92, 0, () => { timbered(kit, 2.8, 4.7, 0.79, 0.79, 4.6); for (const s of [-1.35, 1.35]) sash(kit, s, 0.95, 0, 1.1, 1.3, 1, true); kit.box(-0.5, 0.5, 0, 2.1, 0, 0.07, GREEN); }); kit.within(2.6, 0, 0, Math.PI / 2, () => { for (const s of [-1.4, 1.4]) sash(kit, s, 0.95, 0, 1.1, 1.3, 1, true); }); });
}
/** One of the two lodges beside the 18th green: a gabled block at each end and a lower one between. */
function lodge(kit: Kit, x: number, z: number, turn: number, floor: number): void {
  kit.at(x, floor, z, turn); roof(kit, false, { a0: -6, a1: 6, c0: -7, c: -1, c1: 8.6, e0: 4.4, e1: 3.7, top: 7.7 });
  for (const s of [-1, 1]) {
    roof(kit, false, { a0: s * 8.4 - 2.8, a1: s * 8.4 + 2.8, c0: -8.3, c: -0.2, c1: 7.9, e0: 6, e1: 6, top: 10.35 }); kit.within(s * 11.2, 0, -0.2, (s * Math.PI) / 2, () => { timbered(kit, 6.3, 10.25, 0.535, 0.535, 8.5); for (const u of [-5, -1.8, 1.8, 5]) { sash(kit, u, 3.9, 0, 1.3, 1.5, 1); sash(kit, u, 0.8, 0, 1.3, 1.7, 1); } sash(kit, 0, 6.8, 0.05, 1.9, 1.2, 2); });
    for (const [w, turned] of [[7.9, 0], [8.3, Math.PI]]) kit.within(s * 8.4, 0, turned ? -w : w, turned, () => { for (const y of [0.8, 3.9]) sash(kit, 0, y, 0, 2.6, 1.6, 2); });
  }
  for (const u of [-3.4, 0, 3.4]) { sash(kit, u, 0.5, 8.6, 1.9, 2.1, 2); kit.within(u, 5.1, 4.9, 0, () => kit.box(-0.8, 0.8, -1, 1.1, -2.6, 0, WHITE).clad([[[-1, 0.95, 0.25], [1, 0.95, 0.25], [1, 1.75, -2.8], [-1, 1.75, -2.8]]], ROOF, 'shingle')); sash(kit, u, 5.2, 4.9, 1.1, 0.85, 1); }
  kit.within(0, 0, -7, Math.PI, () => { kit.box(-1.6, 1.6, 2.7, 2.9, 0, 1.6, WHITE).box(-0.6, 0.6, 0, 2.3, 0, 0.08, 0x1d4334); for (const s of [-1.4, 1.4]) kit.box(s - 0.1, s + 0.1, -0.6, 2.7, 1.3, 1.5, WHITE); for (const s of [-3.8, 3.8]) sash(kit, s, 0.8, 0, 1.4, 1.7, 1); }); chimney(kit, 5.6, 1.6, 1, 1.1, 11.6);
}

/** Three ranks of white-topped carts between the lodge and the shop, as on the day the photograph was taken. */
function carts(kit: Kit, course: Course): void {
  for (let row = 0; row < 3; row++) for (let i = 0; i < 12 - row; i++) {
    const x = -301.4 + i * 1.42 + row * 1.3, z = 341.2 + row * 2.75 - i * 0.4; kit.at(x, course.height(x, z), z, 0.28);
    kit.box(-0.55, 0.55, 0.28, 0.62, -1.1, 1.1, 0x23543f).box(-0.5, 0.5, 0.62, 0.8, -0.55, 0, 0xd8cfb8).box(-0.5, 0.5, 0.8, 1.2, -0.62, -0.5, 0xd8cfb8).box(-0.58, 0.58, 1.78, 1.86, -0.95, 0.75, 0xefeee8);
    for (const a of [-0.52, 0.52]) { for (const b of [-0.85, 0.65]) kit.box(a - 0.02, a + 0.02, 0.6, 1.8, b - 0.02, b + 0.02, 0x2a2c2d); for (const b of [-0.75, 0.8]) kit.box(a - 0.09, a + 0.09, 0, 0.42, b - 0.21, b + 0.21, 0x1b1c1e); }
  }
}

/** The tall white pole on the lawn by the practice green, flag out to the east. Its shadow in the photograph gives its height. */
function flagpole(kit: Kit, course: Course): void {
  const x = -163.5, z = 410, w = 5.4, tall = 3.3, top = 26, at = (u: number, v: number): number[] => [u * w, top - 0.5 - v * tall - u * u * 0.5, Math.sin(u * 5.2 + v * 0.7) * 0.28 * u]; kit.at(x, course.height(x, z), z, 0);
  prism(kit, oblong(-0.6, 0.6, -0.6, 0.6), -0.3, 0.16, CONCRETE); kit.pole(0, 0, 0, top, 0.15, 0xf0f0ec, 14, 0.06); ball(kit, [0, top + 0.12, 0], [0.16, 0.16, 0.16], 0xcaa54a);
  const cloth = (u0: number, u1: number, v0: number, v1: number, colour: number, lift = 0) => { const n = Math.max(1, Math.round((u1 - u0) * 14)); for (let i = 0; i < n; i++) { const a = u0 + ((u1 - u0) * i) / n, b = u0 + ((u1 - u0) * (i + 1)) / n, q = [at(a, v1), at(b, v1), at(b, v0), at(a, v0)]; kit.faces([q.map(([r, s, t]) => [r, s, t + 0.006 + lift]), q.map(([r, s, t]) => [r, s, t - 0.006 - lift]).reverse()], colour); } };
  for (let i = 0; i < 13; i++) cloth(i < 7 ? 0.4 : 0.01, 1, i / 13, (i + 1) / 13, i % 2 ? 0xf0eee8 : 0xa3222f); cloth(0.01, 0.4, 0, 7 / 13, 0x24325f); for (let r = 0; r < 9; r++) for (let c = 0; c < (r % 2 ? 5 : 6); c++) { const u = 0.04 + (c + (r % 2 ? 0.5 : 0)) * 0.062, v = 0.045 + r * 0.054; cloth(u, u + 0.018, v, v + 0.03, 0xf2f1ec, 0.01); }
}

/** The swimming pool below the first tee, on its pale deck. */
function pool(kit: Kit, course: Course): void {
  const deck: Spot[] = [[-252, 473], [-244.5, 470], [-243, 474], [-219, 468.5], [-213, 478], [-199, 473.5], [-193, 492], [-252, 494.5]], y = Math.max(...deck.map(([x, z]) => course.height(x, z))) - 0.5; kit.at(0, y, 0, 0);
  prism(kit, deck, -5, 0.3, 0xddd2c0); const basin: Spot[] = [[-228.5, 478.6], [-219.7, 476], [-217.2, 484.6], [-205.3, 481.2], [-202.3, 490], [-224.6, 494]]; prism(kit, inset(basin, -0.35), 0.2, 0.36, 0xf1efe8); prism(kit, basin, 0.2, 0.38, 0x2f9fc0);
  for (let i = 0; i < 22; i++) { const x = -241 + (i % 11) * 2.1, z = 474.5 - (i % 11) * 0.45 + (i > 10 ? 2.4 : 0); kit.within(x, 0.3, z, 0.25, () => kit.box(-0.35, 0.35, 0.25, 0.33, -0.95, 0.95, 0xf3f2ee).box(-0.35, 0.35, 0.33, 0.75, -0.98, -0.88, 0xf3f2ee)); }
}

/** Open timber shelters under steep roofs: posts, a waist-high wall on three sides, and a bench round the inside. The survey has the size and height of each. */
function shelters(kit: Kit, course: Course): void {
  for (const b of course.data.buildings) {
    if (b.kind !== 'shelter') continue; const [p, q, r] = b.outline, x = (p[0] + r[0]) / 2, z = (p[1] + r[1]) / 2, w = Math.hypot(q[0] - p[0], q[1] - p[1]) / 2 - 0.5, d = Math.hypot(r[0] - q[0], r[1] - q[1]) / 2 - 0.5, floor = Math.max(...b.outline.map(([u, v]) => course.height(u, v))) + 0.05;
    kit.at(x, floor, z, Math.atan2(-(q[1] - p[1]), q[0] - p[0])); const e = 2.45, top = 4.3, l = 0.6; prism(kit, oblong(-w, w, -d, d), -2.5, 0, CONCRETE);
    kit.clad([[[-w - l, e, d + l], [w + l, e, d + l], [0, top, 0]], [[w + l, e, d + l], [w + l, e, -d - l], [0, top, 0]], [[w + l, e, -d - l], [-w - l, e, -d - l], [0, top, 0]], [[-w - l, e, -d - l], [-w - l, e, d + l], [0, top, 0]]], ROOF, 'shingle'); prism(kit, oblong(-w - l, w + l, -d - l, d + l), e - 0.2, e - 0.01, WHITE); kit.box(-0.18, 0.18, top - 0.15, top + 0.3, -0.18, 0.18, WHITE);
    for (const u of [-w + 0.12, 0, w - 0.12]) for (const v of [-d + 0.12, 0, d - 0.12]) if (u || v) kit.box(u - 0.1, u + 0.1, 0, e, v - 0.1, v + 0.1, WHITE);
    kit.clad([[[-w, 0, -d], [-w, 1.05, -d], [w, 1.05, -d], [w, 0, -d]], [[-w, 0, -d + 0.1], [w, 0, -d + 0.1], [w, 1.05, -d + 0.1], [-w, 1.05, -d + 0.1]]], GREEN, 'shingle'); for (const s of [-1, 1]) kit.box(s * w - 0.06, s * w + 0.06, 0, 1.05, -d, d * 0.6, GREEN).box(s * (w - 0.3) - 0.22, s * (w - 0.3) + 0.22, 0.4, 0.47, -d + 0.2, d * 0.55, WOOD); kit.box(-w + 0.2, w - 0.2, 0.4, 0.47, -d + 0.1, -d + 0.55, WOOD).box(-w, w, 1.05, 1.13, -d - 0.05, -d + 0.15, WHITE);
  }
}

/** Middle of the turnpike, from north to south. Its two carriageways are 29 metres across together. */
const TURNPIKE: Spot[] = [[193, -462], [201, -388], [206.5, -350], [209, -314], [210, -236], [210, -166], [211.5, -28], [212.5, 2], [215, 24], [218, 58], [223, 90], [229.5, 117], [237, 145], [243.5, 173], [260.5, 230], [285, 308], [310.5, 395], [326, 445], [342, 495]];
const TRACK: Spot[] = [[304, -461], [302, -422], [300, -392], [291, -329], [276, -256], [261, -183], [249, -128], [243, -89], [239, -46], [238, -7], [241, 41], [247, 90], [257, 132], [273, 180], [296, 246], [323, 314], [351, 397], [379, 476], [385, 494]];

interface Way { at(s: number): { x: number; z: number; ux: number; uz: number }; length: number }
function way(points: Spot[]): Way {
  // A smooth curve through the points, measured every metre or so.
  const fine: Spot[] = []; for (let i = 0; i + 1 < points.length; i++) { const p = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]], n = Math.ceil(Math.hypot(p[2][0] - p[1][0], p[2][1] - p[1][1]) / 2); for (let k = 0; k < n; k++) { const t = k / n, f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t); fine.push([f(p[0][0], p[1][0], p[2][0], p[3][0]), f(p[0][1], p[1][1], p[2][1], p[3][1])]); } } fine.push(points[points.length - 1]);
  const run = [0]; for (let i = 1; i < fine.length; i++) run.push(run[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1])); const length = run[run.length - 1];
  return { length, at(s) { let i = 1, j = run.length - 1; while (i < j) { const m = (i + j) >> 1; if (run[m] < s) i = m + 1; else j = m; } const a = fine[i - 1], b = fine[i], l = run[i] - run[i - 1], k = (s - run[i - 1]) / l; return { x: a[0] + (b[0] - a[0]) * k, z: a[1] + (b[1] - a[1]) * k, ux: (b[0] - a[0]) / l, uz: (b[1] - a[1]) / l }; } };
}
/** Something of one cross-section laid along a way: corners as metres to the right and metres up, seen looking along it, clockwise. `level` is the height of the bed. */
function laid(w: Way, section: readonly (readonly [number, number])[], level: (s: number) => number, step: number, closed: boolean, scale = 12): BufferGeometry {
  const pos: number[] = [], uv: number[] = [], n = Math.ceil(w.length / step), m = closed ? section.length : section.length - 1, wide = section[section.length - 1][0] - section[0][0], p = (i: number, k: number) => { const s = (w.length * i) / n, q = w.at(s), [r, u] = section[k % section.length]; return [q.x - q.uz * r, level(s) + u, q.z + q.ux * r, closed ? k : (r - section[0][0]) / wide, s / scale]; };
  for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) for (const [a, b] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) { const c = p(i + a, k + b); pos.push(c[0], c[1], c[2]); uv.push(c[3], c[4]); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.computeVertexNormals(); return g;
}
/** The road and the railway in their cutting, with a wall between the carriageways, and traffic. */
function turnpike(course: Course): Object3D[] {
  const road = way(TURNPIKE), rail = way(TRACK), bed = (w: Way, half: number, over: number) => {
    // The highest ground across the bed, smoothed along it, so that nothing pokes through.
    const n = Math.ceil(w.length / 4), h = Array.from({ length: n + 1 }, (_, i) => { const q = w.at((w.length * i) / n); return Math.max(...[-1, -0.5, 0, 0.5, 1].map((r) => course.height(q.x - q.uz * r * half, q.z + q.ux * r * half))); }), soft = h.map((_, i) => { let s = 0, c = 0; for (let k = -3; k <= 3; k++) { const v = h[Math.min(n, Math.max(0, i + k))]; s += v; c++; } return Math.max(s / c, h[i]) + over; });
    return (s: number) => { const t = Math.min(n - 1e-6, Math.max(0, (s / w.length) * n)), i = Math.floor(t); return soft[i] + (soft[i + 1] - soft[i]) * (t - i); };
  };
  const top = bed(road, 12.8, 0.07), ballast = bed(rail, 1.6, 0.25), out: Object3D[] = [];
  const surface = new Mesh(laid(road, [[-14.6, -0.7], [-14.5, 0], [14.5, 0], [14.6, -0.7]], top, 5, false), new MeshStandardMaterial({ map: lanes(), roughness: 0.95 })); surface.receiveShadow = true; out.push(surface);
  const plain = (parts: [BufferGeometry, number][]) => { for (const [g, colour] of parts) { const c = new Color(colour), n = g.getAttribute('position').count, rgb = new Float32Array(n * 3); for (let i = 0; i < n; i++) rgb.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new BufferAttribute(rgb, 3)); } const m = new Mesh(mergeGeometries(parts.map(([g]) => g)), new MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })); m.castShadow = m.receiveShadow = true; out.push(m); };
  const guard = (r: number): [number, number][] => [[r - 0.3, 0], [r - 0.13, 0.35], [r - 0.09, 1.07], [r + 0.09, 1.07], [r + 0.13, 0.35], [r + 0.3, 0]], line = (r: number): [number, number][] => [[r - 0.04, 0.16], [r - 0.04, 0.33], [r + 0.04, 0.33], [r + 0.04, 0.16]];
  // The railway: a bank of ballast, two rails, and a tie every sixty centimetres.
  const ties: BufferGeometry[] = []; for (let s = 1; s < rail.length; s += 0.9) { const q = rail.at(s), g = new BoxGeometry(2.6, 0.2, 0.26).toNonIndexed(); g.applyMatrix4(new Matrix4().makeRotationY(Math.atan2(q.ux, q.uz)).setPosition(q.x, ballast(s) + 0.07, q.z)); ties.push(g); }
  plain([[laid(road, guard(0), top, 6, true), CONCRETE], [laid(road, guard(-14.3), top, 6, true), CONCRETE], [laid(rail, [[-3, -1], [-1.75, 0], [1.75, 0], [3, -1]], ballast, 6, false), 0x77716a], [laid(rail, line(-0.75), ballast, 6, true), 0x6e5a4c], [laid(rail, line(0.75), ballast, 6, true), 0x6e5a4c], [mergeGeometries(ties), 0x4b3d33]]);
  out.push(...traffic(road, top)); return out;
}
/** Twelve metres of road, edge to edge: worn concrete, white lines at the edges and between the lanes, yellow beside the wall in the middle. */
function lanes(): CanvasTexture {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d')!, random = rng(1940), px = (m: number) => ((m + 14.6) / 29.2) * 1024;
  g.fillStyle = '#a19c92'; g.fillRect(0, 0, 1024, 512); for (let i = 0; i < 9000; i++) { const v = 120 + random() * 70; g.fillStyle = `rgba(${v},${v * 0.98},${v * 0.93},.16)`; g.fillRect(random() * 1024, random() * 512, 1 + random() * 3, 2 + random() * 22); }
  for (const s of [-1, 1]) {
    g.fillStyle = 'rgba(70,68,64,.2)'; for (const m of [3.6, 5.4, 7.3, 9.1]) g.fillRect(px(s * m) - 9, 0, 18, 512); g.fillStyle = 'rgba(120,112,100,.4)'; g.fillRect(px(s > 0 ? 10.6 : -14.3), 0, px(3.7) - px(0), 512);
    g.fillStyle = '#ece9df'; g.fillRect(px(s * 10.4) - 2.5, 0, 5, 512); g.fillRect(px(s * 6.4) - 2.5, 0, 5, 130); g.fillStyle = '#d9b140'; g.fillRect(px(s * 2.4) - 2.5, 0, 5, 512);
  }
  g.fillStyle = 'rgba(60,58,54,.35)'; for (const y of [3, 259]) g.fillRect(0, y, 1024, 2);
  const t = new CanvasTexture(c); t.wrapT = RepeatWrapping; t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t;
}
/** Cars and lorries, southbound on the west side and northbound on the east, at about 65 miles an hour. */
function traffic(road: Way, top: (s: number) => number): Object3D[] {
  const random = rng(76), box = (w: number, y0: number, y1: number, z0: number, z1: number, shade: number, taper = 0) => {
    const g = new BoxGeometry(w, y1 - y0, z1 - z0).toNonIndexed(), p = g.getAttribute('position'); if (taper) for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) * 0.86, p.getY(i), p.getZ(i) * taper); g.translate(0, (y0 + y1) / 2, (z0 + z1) / 2); g.computeVertexNormals(); g.setAttribute('color', new BufferAttribute(new Float32Array(p.count * 3).fill(shade), 3)); return g; };
  const wheels = (at: number[], w: number, r: number) => at.map((z) => box(w, 0, r * 2, z - r, z + r, 0.03)), car = mergeGeometries([box(1.82, 0.35, 0.88, -2.25, 2.25, 1), box(1.62, 0.88, 1.42, -1.7, 0.95, 0.06, 0.66), box(1.4, 1.42, 1.46, -1.25, 0.5, 1), ...wheels([-1.4, 1.4], 1.86, 0.33)]), truck = mergeGeometries([box(2.55, 1.15, 4.05, -9.5, 4, 1), box(2.4, 0.9, 3.5, 4.6, 7.2, 0.5), box(2.3, 2.1, 2.95, 7.1, 7.28, 0.05), box(2.2, 0.9, 1.9, 7.2, 8.2, 0.5), ...wheels([-8.4, -7.2, 3.6, 4.8, 7.4], 2.5, 0.5)]);
  const paint = new MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.15 }), hues = [0xd9dadb, 0x2b2d31, 0x8d9297, 0x7a1f22, 0x27415f, 0xf1f1ee, 0x5b5f58, 0x9b8f7c], spin = new Quaternion(), UP = new Vector3(0, 1, 0), ONE = new Vector3(1, 1, 1), spot = new Vector3(), m = new Matrix4();
  return [[car, 18, 29.5] as const, [truck, 5, 27] as const].map(([shape, count, speed]) => {
    const mesh = new InstancedMesh(shape, paint, count), cars = Array.from({ length: count }, (_, i) => ({ from: ((i + random() * 0.7) / count) * road.length, south: i % 2 === 0, lane: shape === truck || random() < 0.65 ? 8.3 : 4.4, speed: speed * (0.96 + random() * 0.08) })), colour = new Color();
    const move = (now: number) => { cars.forEach((c, i) => { const s = (c.from + now * c.speed) % road.length, along = c.south ? s : road.length - s, q = road.at(Math.min(road.length - 0.01, Math.max(0.01, along))), side = c.south ? c.lane : -c.lane, d = c.south ? 1 : -1; mesh.setMatrixAt(i, m.compose(spot.set(q.x - q.uz * side, top(along), q.z + q.ux * side), spin.setFromAxisAngle(UP, Math.atan2(q.ux * d, q.uz * d)), ONE)); }); mesh.instanceMatrix.needsUpdate = true; };
    cars.forEach((_, i) => mesh.setColorAt(i, colour.set(shape === truck ? [0xf0efea, 0xe8e6df, 0x2d4c7c, 0xf0efea, 0x9c2b26][i % 5] : hues[(random() * hues.length) | 0]))); move(0); mesh.computeBoundingSphere(); if (mesh.boundingSphere) mesh.boundingSphere.radius = 600; mesh.onBeforeRender = () => move((performance.now() / 1000) % 1e5); return mesh;
  });
}

/** Concrete under the bridges: a pier beside the road and beams below the deck. */
function piers(kit: Kit, course: Course): void {
  for (const d of course.data.decks) {
    const a = d.line[0], b = d.line[d.line.length - 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, half = d.width / 2, y = (t: number) => d.top[0] + (d.top[d.top.length - 1] - d.top[0]) * t;
    // Steel girders, painted green, from one end to the other.
    kit.at((a[0] + b[0]) / 2, y(0.5) - d.thick, (a[1] + b[1]) / 2, Math.atan2(-uz, ux)); for (let i = 0, n = Math.max(2, Math.round(d.width / 2.6)); i < n; i++) { const z = -half + 0.35 + ((d.width - 0.7) * i) / (n - 1), s = (y(1) - y(0)) / 2, g = [[-l / 2, -s], [l / 2, s]]; for (const o of [-0.12, 0.12]) { const f = [[g[0][0], g[0][1] - 1.05, z + o], [g[1][0], g[1][1] - 1.05, z + o], [g[1][0], g[1][1], z + o], [g[0][0], g[0][1], z + o]]; kit.faces([o > 0 ? f : f.reverse()], 0x4c6a5c); } kit.faces([[[g[0][0], g[0][1] - 1.05, z - 0.2], [g[1][0], g[1][1] - 1.05, z - 0.2], [g[1][0], g[1][1] - 1.05, z + 0.2], [g[0][0], g[0][1] - 1.05, z + 0.2]]], 0x3f584d); }
    for (const k of [0, 17.2]) { let t = 0, near = 1e9; for (let i = 0; i <= 200; i++) { const p = a[0] + ux * l * (i / 200), q = a[1] + uz * l * (i / 200); for (let j = 0; j + 1 < TURNPIKE.length; j++) { const [ax, az] = TURNPIKE[j], [bx, bz] = TURNPIKE[j + 1], m = Math.hypot(bx - ax, bz - az), v = ((p - ax) * (bx - ax) + (q - az) * (bz - az)) / m, r = -((p - ax) * -(bz - az) + (q - az) * (bx - ax)) / m; if (v >= 0 && v <= m && Math.abs(r - k) < near) { near = Math.abs(r - k); t = i / 200; } } }
      const x = a[0] + ux * l * t, z = a[1] + uz * l * t, low = course.height(x, z); kit.at(x, 0, z, Math.atan2(-uz, ux)).box(-0.5, 0.5, y(t) - d.thick - 1.75, y(t) - d.thick - 1.05, -half - 0.2, half + 0.2, CONCRETE); for (let i = 0, n = Math.max(1, Math.round(d.width / 4)); i < n; i++) { const w = n === 1 ? 0 : -half + 0.9 + ((d.width - 1.8) * i) / (n - 1); kit.pole(0, w, low - 1, y(t) - d.thick - 1.7, 0.42, CONCRETE, 14); } }
  }
}
