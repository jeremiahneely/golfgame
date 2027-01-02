import {
  BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, ConeGeometry, CylinderGeometry, Group, IcosahedronGeometry, InstancedMesh, LOD, LatheGeometry, Matrix4, Mesh, MeshStandardMaterial, type Object3D, PlaneGeometry, Quaternion,
  SRGBColorSpace, TorusGeometry, Vector2, Vector3,
} from 'three';
import type { Course } from '../course/course';
import { rng } from '../physics/types';
import { GLASS, Kit } from './kit';
import { ball, light, oblong, prism, type Spot } from './plan';

const TIN = 0x7c3f35, TIN_DARK = 0x63322a, BOARD = 0x6a5341, BEAM = 0x4a3a2e, TIE = 0x7d6a54, IRON = 0x1c1d1f, LINEN = 0xf0ede4, STONE = 0x8d8577, MAROON = 0x6a2320;

/** Metres east and north of UTM 17N (661000, 3917000), as in tools/courses/tobacco-road.py, in the frame. */
const X = (e: number): number => e - 1200, Z = (n: number): number => 1600 - n;
/** The turn of a front that faces a compass bearing in degrees. */
const facing = (bearing: number): number => { const b = (bearing * Math.PI) / 180; return Math.atan2(Math.sin(b), -Math.cos(b)); };

/**
 * What a golfer remembers of Tobacco Road besides its ground: the clubhouse of weathered boards under red tin, the log house behind the 14th, the
 * cart barn, the bells of the blind holes, timber stairs out of the sand at the 9th, 11th, 12th, 14th and 15th, the leaning posts of the 6th, the paling
 * over the pit of the 11th, the silos behind the 13th, and weeping lovegrass on the lips of the pits. Places come from the survey and the aerial photograph
 * and forms from photographs taken there. Heights, and exact places of stairs, bells and grass, are estimates.
 */
export function build(course: Course): Object3D {
  const kit = new Kit(), group = new Group();
  clubhouse(kit, course); cabin(kit, course); barn(kit, course); shelter(kit, course); silos(kit, course);
  for (const s of STAIRS) stairs(kit, course, ...s);
  // Two old posts lean at the end of the sand wall behind the 6th green.
  for (const [e, n, tilt, h] of [[1151.2, 2377.5, 0.16, 1.9], [1153.2, 2376.6, -0.1, 1.5]]) { const x = X(e), z = Z(n); kit.at(x, course.height(x, z), z, 0.7); const g = new CylinderGeometry(0.16, 0.19, h + 0.6, 7); g.translate(0, h / 2 - 0.3, 0); g.rotateZ(tilt); kit.add(g, BEAM); }
  paling(kit, course, [[1486.5, 1368.2], [1490.5, 1367.6], [1495, 1368.2]]);
  // The landing both flights of the 9th start from.
  { const x = X(1133.8), z = Z(1546.4); kit.at(x, course.height(x, z), z, Math.PI / 2); kit.box(-2.2, 2.2, -0.3, 0.12, -0.14, 0.14, TIE).box(-2.2, 2.2, -0.3, 0.1, -1.3, -0.14, 0xa08a6c); }
  const sign = new MeshStandardMaterial({ map: signboard(), roughness: 0.85 });
  for (const [e, n, bearing] of BELLS) group.add(bell(kit, course, e, n, bearing, sign));
  group.add(kit.build(), lovegrass(course)); return group;
}

/** Courses of old boards, each weathered its own way, over a wall `w` wide that faces +z. `top` narrows it under a gable. */
function boards(kit: Kit, w: number, y0: number, y1: number, z: number, seed: number, half?: (y: number) => number, gone: readonly (readonly [number, number, number, number])[] = []): void {
  const random = rng(seed), h = 0.24;
  for (let y = y0; y < y1 - 0.02; y += h) {
    const up = Math.min(y + h, y1), reach = half ? Math.max(0, half((y + up) / 2)) : w / 2; if (reach < 0.1) continue;
    let x = -reach; while (x < reach - 0.02) {
      const end = Math.min(reach, x + 2.2 + random() * 3.2), tone = random(), c = tone > 0.9 ? 0xa8763f : tone > 0.72 ? 0x86684c : tone > 0.3 ? BOARD : 0x54443a;
      if (!gone.some(([a, b, c0, c1]) => x > a && end < b && y > c0 && up < c1)) kit.box(x, end, y + 0.012, up, z - 0.02, z + 0.018 + 0.012 * random(), c); x = end + 0.008;
    }
  }
}
/** A plane of standing-seam tin from the eave, `a` to `b`, up to the line `c` to `d` above it. */
function tin(kit: Kit, a: number[], b: number[], c: number[], d: number[], colour = TIN): void {
  kit.faces([[a, b, c, d], [d.map((v, i) => v - (i === 1 ? 0.09 : 0)), c.map((v, i) => v - (i === 1 ? 0.09 : 0)), b.map((v, i) => v - (i === 1 ? 0.09 : 0)), a.map((v, i) => v - (i === 1 ? 0.09 : 0))]], colour);
  const A = new Vector3(...(a as [number, number, number])), B = new Vector3(...(b as [number, number, number])), C = new Vector3(...(c as [number, number, number])), D = new Vector3(...(d as [number, number, number]));
  const wide = A.distanceTo(B), n = Math.max(1, Math.round(wide / 0.62)), side = B.clone().sub(A).normalize().multiplyScalar(0.022), up = B.clone().sub(A).cross(D.clone().sub(A)).normalize().multiplyScalar(0.05), faces: number[][][] = [];
  for (let i = 0; i <= n; i++) {
    const p = A.clone().lerp(B, i / n), q = D.clone().lerp(C, i / n), l = p.clone().sub(side).toArray(), r = p.clone().add(side).toArray(), t = p.clone().add(up).toArray(), l1 = q.clone().sub(side).toArray(), r1 = q.clone().add(side).toArray(), t1 = q.clone().add(up).toArray();
    faces.push([l, t, t1, l1], [t, r, r1, t1]);
  }
  kit.faces(faces, TIN_DARK);
}

/**
 * The clubhouse above the 18th green: a barn of a house under a steep red roof, with a porch on every side and three dormers over the front door.
 * Here x runs along its ridge and +z looks out of the front, west by north. tools/courses/tobacco-road.py makes its walls solid, not its porch.
 */
function clubhouse(kit: Kit, course: Course): void {
  const x = X(1201.3), z = Z(1260.9), W = 9.8, D = 7.6, out = 2.9, floor = 0.16, eave = 4.1, ridge = 11.4, low = 2.95;
  kit.at(x, course.height(x, z), z, facing(300.3));
  prism(kit, oblong(-W - out, W + out, -D - out, D + out), -1.2, floor, 0x8a7862);
  for (let i = -W - out + 0.2; i < W + out; i += 0.4) kit.box(i, i + 0.012, floor, floor + 0.004, D, D + out, 0x4a3d30);
  // Walls of boards over a dark core, with a hall's worth of French windows.
  kit.box(-W + 0.03, W - 0.03, 0, eave + 0.2, -D + 0.03, D - 0.03, 0x4a3b31);
  const slope = (ridge - eave) / (D + 0.35), gable = (y: number): number => Math.min(D, (ridge - y) / slope - 0.1);
  for (let i = 0; i < 4; i++) kit.within(0, 0, 0, (i * Math.PI) / 2, () => {
    const ends = i % 2 === 1, w = ends ? D * 2 : W * 2, at = ends ? W : D; boards(kit, w, floor, ends ? eave : eave, at, 11 + i);
    const doors: readonly (readonly [number, number])[] = ends ? [[-5.2, 1.7], [-1.6, 1.7], [2, 1.7], [5.4, 1.7]] : [[-7.9, 1.7], [-4.6, 1.9], [-1.6, 1.9], [1.5, 1.9], [4.6, 1.9], [7.9, 1.7]];
    doors.forEach(([u, wide], k) => { const door = k % 2 === 1, y0 = door ? floor + 0.03 : floor + 0.62; light(kit, u - wide / 2, u + wide / 2, y0, 2.4, at + 0.05, 2, door ? 4 : 3, LINEN); light(kit, u - wide / 2, u + wide / 2, 2.52, 2.86, at + 0.05, 4, 1, LINEN); });
    if (!ends) return;
    kit.faces([[[-D, eave, at - 0.06], [D, eave, at - 0.06], [0, ridge - 0.25, at - 0.06]]], 0x4a3b31); boards(kit, D * 2, eave, ridge - 0.3, at, 40 + i, gable);
    // A tall window with a round head under the gable.
    light(kit, -0.55, 0.55, 5.3, 7.1, at + 0.05, 2, 4, LINEN); const head = new CylinderGeometry(0.6, 0.6, 0.06, 20, 1, false, Math.PI / 2, Math.PI), pane = new CylinderGeometry(0.5, 0.5, 0.06, 20, 1, false, Math.PI / 2, Math.PI);
    for (const [g, c, d] of [[head, LINEN, 0.05], [pane, GLASS, 0.07]] as const) { g.rotateX(Math.PI / 2); g.translate(0, 7.12, at + d); kit.add(g, c, c === GLASS ? 'glass' : 'matte'); }
  });
  // The main roof, and the lower one that runs round the porch.
  const lap = W + 0.55, edge = D + 0.35;
  tin(kit, [-lap, eave, edge], [lap, eave, edge], [lap, ridge, 0], [-lap, ridge, 0]); tin(kit, [lap, eave, -edge], [-lap, eave, -edge], [-lap, ridge, 0], [lap, ridge, 0]);
  kit.box(-lap, lap, ridge - 0.06, ridge + 0.07, -0.16, 0.16, TIN_DARK);
  for (const s of [-1, 1]) for (const t of [-1, 1]) { const g: number[][] = [[s * lap, eave - 0.05, t * edge], [s * lap, eave - 0.32, t * edge], [s * lap, ridge - 0.32, 0], [s * lap, ridge, 0]]; kit.faces([s * t > 0 ? g.slice().reverse() : g, s * t > 0 ? g : g.slice().reverse()], BEAM); }
  const px = W + out + 0.5, pz = D + out + 0.5, top = eave - 0.12;
  tin(kit, [-px, low, pz], [px, low, pz], [W, top, D], [-W, top, D]); tin(kit, [px, low, -pz], [-px, low, -pz], [-W, top, -D], [W, top, -D]);
  tin(kit, [px, low, pz], [px, low, -pz], [W, top, -D], [W, top, D]); tin(kit, [-px, low, -pz], [-px, low, pz], [-W, top, D], [-W, top, -D]);
  // Posts, a beam over them, and a rail of pickets with gaps where the steps come up.
  const hx = W + out - 0.25, hz = D + out - 0.25;
  for (let i = 0; i < 4; i++) kit.within(0, 0, 0, (i * Math.PI) / 2, () => {
    const ends = i % 2 === 1, h = ends ? hz : hx, at = ends ? hx : hz, n = ends ? 6 : 7, bay = (2 * h) / n; kit.box(-h, h, low - 0.3, low - 0.06, at - 0.1, at + 0.1, BEAM);
    for (let k = 0; k <= n; k++) { const u = -h + k * bay; if (k < n) kit.box(u - 0.11, u + 0.11, floor, low - 0.1, at - 0.11, at + 0.11, BEAM); }
    for (let k = 0; k < n; k++) {
      if (k === 3 && i !== 3) continue; const a = -h + k * bay + 0.14, b = a + bay - 0.28; kit.box(a, b, floor + 0.84, floor + 0.92, at - 0.05, at + 0.05, BEAM).box(a, b, floor + 0.1, floor + 0.17, at - 0.03, at + 0.03, BEAM);
      for (let u = a + 0.07; u < b; u += 0.14) kit.box(u - 0.02, u + 0.02, floor + 0.14, floor + 0.86, at - 0.02, at + 0.02, 0x5d4b3c);
    }
    // Ferns hang between the posts, and rocking chairs look out over the last green.
    if (i === 0 || i === 2) for (let k = 0; k < n; k++) fern(kit, -h + (k + 0.5) * bay, low - 0.75, at - 0.1, k + i * 9);
    if (i < 3) for (let k = 0; k < n; k++) if (k !== 3) rocker(kit, -h + (k + 0.5) * bay + 0.5, floor, at - 1.1);
  });
  // Three dormers over the front door.
  for (const u of [-5.2, 0, 5.2]) kit.within(u, 0, 0, 0, () => {
    const front = 5.9, foot = eave + (D + 0.35 - front) * slope - 0.2, head = foot + 2.45, back = D + 0.35 - (head + 0.35 - eave) / slope;
    kit.box(-1.15, 1.15, foot, head, back - 0.2, front - 0.02, BOARD); boards(kit, 2.3, foot, head, front, 70 + u); light(kit, -0.52, 0.52, foot + 0.5, foot + 2.1, front + 0.05, 2, 4, LINEN);
    tin(kit, [-1.5, head - 0.02, front + 0.4], [1.5, head - 0.02, front + 0.4], [1.5, head + 0.5, back - 0.5], [-1.5, head + 0.5, back - 0.5]); kit.box(-1.5, 1.5, head - 0.18, head - 0.06, front + 0.34, front + 0.4, BEAM);
  });
  // A pair of flue pipes, as red as the roof.
  for (const s of [-0.42, 0.42]) { kit.pole(-6.6 + s, 1.6, 9, 12.7, 0.17, TIN_DARK, 12).pole(-6.6 + s, 1.6, 12.7, 12.8, 0.28, TIN_DARK, 12).pole(-6.6 + s, 1.6, 11.6, 11.7, 0.2, 0x6f2f28, 12); }
  // Low shrubs along the front.
  const random = rng(18); for (let i = 0; i < 26; i++) { const u = -hx + (i / 25) * 2 * hx; if (Math.abs(u) < 2) continue; const r = 0.45 + random() * 0.35; for (let k = 0; k < 14; k++) { const g = new IcosahedronGeometry(r * (0.28 + random() * 0.22), 1); g.rotateX(random() * 6); g.translate(u + (random() - 0.5) * r * 1.6, r * (0.3 + random() * 0.6), hz + 1.1 + (random() - 0.5) * r * 1.4); kit.add(g, random() < 0.25 ? 0x56602f : random() < 0.5 ? 0x2b4020 : 0x36502a); } }
}
function fern(kit: Kit, x: number, y: number, z: number, seed: number): void {
  const random = rng(seed + 3); kit.pole(x, z, y, y + 0.5, 0.008, IRON, 4); ball(kit, [x, y, z], [0.14, 0.11, 0.14], 0x3a2c20);
  for (let i = 0; i < 16; i++) { const g = new ConeGeometry(0.06, 0.46, 3), a = i * 2.4; g.translate(0, 0.23, 0); g.rotateX(1.2 + random() * 0.9); g.rotateY(a); g.translate(x, y + 0.08, z); kit.add(g, random() < 0.5 ? 0x4f7a34 : 0x3c6229); }
}
function rocker(kit: Kit, x: number, y: number, z: number): void {
  const C = 0x54402f; kit.box(x - 0.28, x + 0.28, y + 0.4, y + 0.45, z - 0.25, z + 0.26, C);
  for (let i = -2; i <= 2; i++) kit.box(x + i * 0.12 - 0.035, x + i * 0.12 + 0.035, y + 0.45, y + 1.15, z - 0.29, z - 0.25, C);
  for (const s of [-1, 1]) kit.box(x + s * 0.31 - 0.03, x + s * 0.31 + 0.03, y + 0.02, y + 0.07, z - 0.5, z + 0.45, C).box(x + s * 0.31 - 0.04, x + s * 0.31 + 0.04, y + 0.66, y + 0.7, z - 0.27, z + 0.3, C).box(x + s * 0.31 - 0.025, x + s * 0.31 + 0.025, y + 0.06, y + 0.68, z + 0.2, z + 0.25, C);
}

/** The log house between the 14th green and the lake: squared logs with pale chinking on a stone foot, a tin roof, and a screened porch. */
function cabin(kit: Kit, course: Course): void {
  const x = X(965), z = Z(1238.4), W = 6, D = 4, wall = 3.1, ridge = 6.5; let y = Infinity; for (const [u, v] of [[-5, -5], [5, -5], [5, 5], [-5, 5], [0, 0]]) y = Math.min(y, course.height(x + u, z + v));
  const foot = course.height(x, z) - y + 0.45; kit.at(x, y, z, facing(202)); kit.box(-W - 0.08, W + 0.08, -0.8, foot, -D - 0.08, D + 0.08, STONE, 'stone');
  kit.box(-W + 0.04, W - 0.04, foot, foot + wall, -D + 0.04, D - 0.04, 0xb9ae9a);
  const random = rng(14), log = 0.27, logs = (w: number, at: number, from: number, to: number, half?: (v: number) => number) => { for (let v = from; v < to - 0.1; v += log + 0.035) { const r = half ? half(v + log) : w / 2 + 0.1; if (r > 0.3) kit.box(-r, r, v, v + log, at - 0.08, at + 0.06, random() < 0.3 ? 0x6b5a4b : random() < 0.5 ? 0x5a4a3e : 0x4d4037); } };
  for (let i = 0; i < 4; i++) kit.within(0, 0, 0, (i * Math.PI) / 2, () => {
    const ends = i % 2 === 1, at = ends ? W : D; logs(ends ? 2 * D : 2 * W, at, foot, foot + wall);
    for (const u of ends ? [-1.9, 1.9] : [-3.6, 3.4]) { kit.box(u - 0.56, u + 0.56, foot + 0.95, foot + 2.35, at, at + 0.09, LINEN).box(u - 0.46, u + 0.46, foot + 1.05, foot + 2.25, at, at + 0.11, GLASS, 'glass').box(u - 0.46, u + 0.46, foot + 1.63, foot + 1.69, at, at + 0.13, LINEN); }
    if (i === 0) kit.box(-0.5, 0.5, foot, foot + 2.1, at, at + 0.1, 0x3f2f25);
    if (ends) { kit.faces([[[-D, foot + wall, at - 0.05], [D, foot + wall, at - 0.05], [0, ridge + foot - 0.5, at - 0.05]]], 0xb9ae9a); logs(2 * D, at, foot + wall, foot + ridge, (v) => ((foot + ridge - 0.45 - v) / (ridge - wall)) * D); }
  });
  const e = foot + wall - 0.1, r = foot + ridge - 0.3, L = W + 0.5, E = D + 0.5;
  tin(kit, [-L, e, E], [L, e, E], [L, r, 0], [-L, r, 0]); tin(kit, [L, e, -E], [-L, e, -E], [-L, r, 0], [L, r, 0]); kit.box(-L, L, r - 0.05, r + 0.06, -0.14, 0.14, TIN_DARK);
  // The porch on its east end, and a woodshed roof on the other.
  for (const [s, deep] of [[1, 3.4], [-1, 2.6]] as const) {
    const a = s * W, b = s * (W + deep); kit.box(Math.min(a, b), Math.max(a, b), -0.5, foot - 0.05, -3.2, 3.2, 0x6f6252); const p = [[b, foot + 2.15, 3.5], [b, foot + 2.15, -3.5], [a, foot + 2.95, -3.5], [a, foot + 2.95, 3.5]]; if (s > 0) tin(kit, p[0], p[1], p[2], p[3]); else tin(kit, p[1], p[0], p[3], p[2]);
    for (const v of [-3.1, 0, 3.1]) kit.box(b - s * 0.1 - 0.08, b - s * 0.1 + 0.08, foot - 0.05, foot + 2.2, v - 0.08, v + 0.08, BEAM); kit.box(b - s * 0.1 - 0.04, b - s * 0.1 + 0.04, foot + 0.8, foot + 0.88, -3.1, 3.1, BEAM);
    for (let v = -2.9; v < 3; v += 0.2) kit.box(b - s * 0.1 - 0.02, b - s * 0.1 + 0.02, foot, foot + 0.82, v - 0.02, v + 0.02, BEAM);
  }
  kit.box(-4.4, -3.5, foot, r + 0.9, -1.1, -0.2, STONE, 'stone').box(-4.5, -3.4, r + 0.9, r + 1.02, -1.2, -0.1, 0x6f685c);
  for (const u of [-5, -2.2, 1.6, 5]) for (let k = 0; k < 16; k++) { const g = new IcosahedronGeometry(0.28 + random() * 0.16, 1); g.rotateY(random() * 6); g.translate(u + (random() - 0.5) * 1.3, 0.3 + random() * 0.6, D + 1 + (random() - 0.5) * 0.9); kit.add(g, random() < 0.5 ? 0x243b1d : 0x304a26); }
}

/** The long cart barn beside the practice ground, half of it open to the front. */
function barn(kit: Kit, course: Course): void {
  const x = X(1279.2), z = Z(1318.9), W = 18.8, D = 6.7; kit.at(x, course.height(x, z), z, facing(24.5)); kit.box(-W - 0.2, W + 0.2, -1, 0.06, -D - 0.2, D + 0.2, 0x9a958a);
  for (const i of [1, 2, 3]) kit.within(0, 0, 0, (i * Math.PI) / 2, () => { const ends = i !== 2, w = ends ? D * 2 : W * 2; kit.box(-w / 2 + 0.03, w / 2 - 0.03, 0, 3.2, (ends ? W : D) - 0.14, (ends ? W : D) - 0.03, 0x4a3b31); boards(kit, w, 0.06, 3.2, ends ? W : D, 90 + i); if (ends) { kit.faces([[[-D, 3.2, W - 0.05], [D, 3.2, W - 0.05], [0, 5.5, W - 0.05]]], 0x4a3b31); boards(kit, w, 3.2, 5.5, W, 95 + i, (y) => ((5.6 - y) / 2.4) * D); } });
  kit.box(-W, -4, 0, 3.2, D - 2.6, D - 2.5, 0x3a2f27); for (let i = 0; i <= 9; i++) { const u = -W + (i * 2 * W) / 9; kit.box(u - 0.1, u + 0.1, 0, 3.15, D - 0.2, D, BEAM); } kit.box(-W, W, 2.9, 3.2, D - 0.16, D - 0.02, BEAM);
  tin(kit, [-W - 0.5, 3.05, D + 0.7], [W + 0.5, 3.05, D + 0.7], [W + 0.5, 5.7, 0], [-W - 0.5, 5.7, 0]); tin(kit, [W + 0.5, 3.05, -D - 0.7], [-W - 0.5, 3.05, -D - 0.7], [-W - 0.5, 5.7, 0], [W + 0.5, 5.7, 0]); kit.box(-W - 0.5, W + 0.5, 5.64, 5.77, -0.15, 0.15, TIN_DARK);
}

/** The little red-roofed shelter at the corner of the lake. */
function shelter(kit: Kit, course: Course): void {
  const x = X(986.2), z = Z(1217.6); kit.at(x, course.height(x, z), z, facing(202)); kit.box(-2.3, 2.3, -0.6, 0.08, -2.9, 2.9, 0x7a6d5b); for (const u of [-2.1, 2.1]) for (const v of [-2.7, 0, 2.7]) kit.box(u - 0.08, u + 0.08, 0, 2.3, v - 0.08, v + 0.08, BEAM);
  kit.box(-2.2, 2.2, 0.08, 2.3, -2.75, -2.65, BOARD).box(-1.6, 1.6, 0.42, 0.5, -2.3, -1.8, TIE);
  kit.within(0, 0, 0, Math.PI / 2, () => { tin(kit, [-3.4, 2.2, 2.7], [3.4, 2.2, 2.7], [3.4, 3.3, 0], [-3.4, 3.3, 0]); tin(kit, [3.4, 2.2, -2.7], [-3.4, 2.2, -2.7], [-3.4, 3.3, 0], [3.4, 3.3, 0]); });
}

/** The silos of the asphalt plant across the road, which stand over the dune behind the 13th green. */
function silos(kit: Kit, course: Course): void {
  const pale = 0xdedbd0, rust = 0x6b5348;
  for (const [e, n, r, h] of [[638, 1222, 3.4, 27], [650, 1214, 3.9, 20]]) {
    const x = X(e), z = Z(n); kit.at(x, course.height(x, z), z, 0); kit.pole(0, 0, 3.5, h, r, pale, 20); const cone = new CylinderGeometry(r, 0.7, 2.6, 20); cone.translate(0, 2.3, 0); kit.add(cone, 0xbdb9ad); for (const a of [0.8, 2.4, 3.9, 5.5]) kit.pole(Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9, -1, 4, 0.16, rust, 6); kit.pole(0, 0, h, h + 0.5, r, 0xc9c5b8, 20, r * 0.3);
    for (const y of [7, 11, 15, 19, 23]) if (y < h) kit.pole(0, 0, y, y + 0.14, r + 0.05, 0xc2beb2, 20);
  }
  const x = X(638), z = Z(1222); kit.at(x, course.height(x, z), z, 0);
  // Its drag conveyor climbs to a cabin of pipes and rails on top.
  kit.box(-2.2, 2.2, 27.4, 27.6, -2.2, 2.2, rust).box(-1.5, 0.6, 27.6, 29.9, -1.2, 1.2, 0x5b4a42).box(0.9, 1.7, 27.6, 30.6, -0.5, 0.5, 0x4b4440); for (const u of [-2.1, 2.1]) for (const v of [-2.1, 2.1]) kit.box(u - 0.04, u + 0.04, 27.6, 28.7, v - 0.04, v + 0.04, rust); for (const v of [-2.1, 2.1]) kit.box(-2.1, 2.1, 28.6, 28.68, v - 0.03, v + 0.03, rust);
  const leg = new CylinderGeometry(0.75, 0.75, 35, 4); leg.rotateZ(0.52); leg.translate(10.4, 14, 0); kit.add(leg, 0x7a5a4c);
  // And a pole with wires beside it.
  kit.pole(18, 6, -1, 17, 0.17, 0x5a4a3c, 7, 0.11).box(16.9, 19.1, 15.4, 15.55, 5.93, 6.07, 0x5a4a3c).box(17.2, 18.8, 14.3, 14.42, 5.93, 6.07, 0x5a4a3c);
}

/** Foot and head of each flight, in eastings and northings, with its width in metres. Railway sleepers, set into the bank. */
const STAIRS: readonly (readonly [Spot, Spot, number])[] = [
  [[1135, 1547.5], [1141.8, 1549.3], 1.7], [[1135, 1545.3], [1141.8, 1544.1], 1.7],  // the twin stairs out of the sand below the 9th green
  [[1486.8, 1396.6], [1475.6, 1399.2], 1.7],  // out of the pit of the 11th, up its right-hand bank
  [[1272.8, 1024.5], [1286.3, 1019.6], 2],    // up the saddle of the 12th
  [[886, 1248.5], [893.6, 1243.6], 1.9],      // the 14th, from the path
  [[1026.3, 1642.6], [1020.4, 1645.6], 2],    // the 15th, out of the right-hand sand
];
/** A weathered beam across the way. It takes light from above as the bank round it does, or its face would be black against pale sand. */
function sleeper(kit: Kit, w: number, y0: number, y1: number, z0: number, z1: number, colour: number): void {
  const g = new BoxGeometry(2 * w, y1 - y0, z1 - z0), n = g.getAttribute('normal'), v = new Vector3(); g.translate(0, (y0 + y1) / 2, (z0 + z1) / 2);
  for (let i = 0; i < n.count; i++) { v.fromBufferAttribute(n, i).multiplyScalar(0.55); v.y += 1; v.normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  kit.add(g, colour);
}
function stairs(kit: Kit, course: Course, foot: Spot, head: Spot, width: number): void {
  const a = [X(foot[0]), Z(foot[1])], b = [X(head[0]), Z(head[1])], l = Math.hypot(b[0] - a[0], b[1] - a[1]), y0 = course.height(a[0], a[1]), y1 = course.height(b[0], b[1]), n = Math.max(6, Math.round(l / 0.62), Math.ceil((y1 - y0) / 0.21)), random = rng(Math.round(foot[0]));
  const turn = Math.atan2(-(b[0] - a[0]), -(b[1] - a[1]));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, w = (width / 2) * (0.96 + random() * 0.08), cos = Math.cos(turn) * w, sin = Math.sin(turn) * w;
    // Level across, and clear of the bank at its higher end.
    const y = Math.max(course.height(x, z), course.height(x + cos, z - sin), course.height(x - cos, z + sin)); kit.at(x, y, z, turn + (random() - 0.5) * 0.05);
    sleeper(kit, w, -0.55, 0.11, -0.12, 0.12, random() < 0.4 ? 0x8a7660 : random() < 0.5 ? 0x74614e : 0x67574a); sleeper(kit, w - 0.05, -0.1, 0.045, -l / n - 0.05, -0.1, 0xa08a6c);
  }
}

/** A short fence of split palings on the brow over the pit beside the 11th green. */
function paling(kit: Kit, course: Course, line: readonly Spot[]): void {
  const random = rng(11);
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(l / 0.13), turn = Math.atan2(Z(b[1]) - Z(a[1]), b[0] - a[0]);
    for (let k = 0; k <= n; k++) { const t = k / n, x = X(a[0] + (b[0] - a[0]) * t), z = Z(a[1] + (b[1] - a[1]) * t); kit.at(x, course.height(x, z), z, -turn); const h = 0.92 + random() * 0.14; kit.box(-0.045, 0.045, -0.3, h, -0.012, 0.012, random() < 0.5 ? 0xa89782 : 0x948472); if (k % 14 === 0) kit.box(-0.07, 0.07, -0.4, 1.05, -0.12, 0.0, BEAM); if (k < n) kit.box(0, l / n + 0.01, 0.7, 0.78, -0.05, -0.012, TIE); }
  }
}

/** Where a bell hangs beside the path, and the bearing its sign faces: past the blind landings of the 1st, 4th, 13th and 16th. */
const BELLS: readonly (readonly [number, number, number])[] = [[1246.8, 1559, 230], [1581, 1875.5, 300], [953, 1462, 20], [1268.2, 1148, 200], [846, 1246, 60]];
function bell(kit: Kit, course: Course, e: number, n: number, bearing: number, sign: MeshStandardMaterial): Object3D {
  const x = X(e), z = Z(n), y = course.height(x, z), turn = facing(bearing); kit.at(x, y, z, turn);
  kit.box(-0.13, 0.13, -0.5, 1.72, -0.13, 0.13, 0x54463a).box(-0.1, 0.1, 1.72, 1.95, -0.1, 0.1, IRON);
  const yoke = new TorusGeometry(0.36, 0.035, 6, 18, Math.PI); yoke.rotateZ(Math.PI); yoke.translate(0, 2.3, 0); kit.add(yoke, IRON); for (const s of [-1, 1]) kit.box(s * 0.36 - 0.035, s * 0.36 + 0.035, 2.28, 2.62, -0.04, 0.04, IRON); kit.box(-0.38, 0.38, 2.58, 2.66, -0.04, 0.04, IRON);
  const cup = new LatheGeometry([[0.0, 0.42], [0.09, 0.41], [0.13, 0.36], [0.15, 0.24], [0.17, 0.14], [0.22, 0.05], [0.27, 0], [0.25, 0], [0.2, 0.05], [0.0, 0.3]].map(([u, v]) => new Vector2(u, v)), 20); cup.translate(0, 2.17, 0); kit.add(cup, 0x26272a); ball(kit, [0, 2.15, 0], [0.05, 0.06, 0.05], IRON);
  // The rope, looped from the clapper over the yoke and down.
  const rope: [number, number][] = [[0, 2.12], [0.2, 2.13], [0.4, 2.26], [0.37, 1.9], [0.3, 1.55], [0.27, 1.3]]; for (let i = 1; i < rope.length; i++) { const [u, v] = rope[i - 1], [s, t] = rope[i], l = Math.hypot(s - u, t - v), g = new CylinderGeometry(0.012, 0.012, l + 0.01, 5); g.rotateZ(-Math.atan2(s - u, t - v)); g.translate((u + s) / 2, (v + t) / 2, 0.14); kit.add(g, 0xdad4c6); }
  kit.box(-0.33, 0.33, 0.98, 1.6, 0.13, 0.165, MAROON); const face = new Mesh(new PlaneGeometry(0.64, 0.6), sign); face.position.set(x + Math.sin(turn) * 0.168, y + 1.29, z + Math.cos(turn) * 0.168); face.rotation.y = turn; return face;
}
function signboard(): CanvasTexture {
  const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = 256; c.height = 240; g.fillStyle = '#6a2320'; g.fillRect(0, 0, 256, 240); g.strokeStyle = '#4a1816'; g.lineWidth = 2; for (const y of [48, 96, 144, 192]) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); }
  g.fillStyle = '#f3eee2'; g.font = '700 32px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; ['PLEASE', 'RING BELL', 'WHEN', 'EXITING', 'FAIRWAY'].forEach((w, i) => g.fillText(w, 128, 26 + i * 47)); const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return t;
}

/** Where weeping lovegrass hangs over the sand, in eastings and northings: the middle of each stand, how far it spreads, and how many clumps. */
const STANDS: readonly (readonly [number, number, number, number])[] = [
  [1138, 1548, 5, 16], [1139, 1560, 6, 9], [1137, 1536, 5, 9],                                         // either side of the 9th's stairs
  [1480, 1374, 6, 12], [1482, 1401.5, 3.5, 7], [1481, 1394, 3, 5], [1499, 1368, 7, 10], [1516, 1362, 6, 8], [1523, 1384, 8, 8],                    // round the pit of the 11th
  [760, 1160, 8, 12], [770, 1148, 8, 12], [783, 1160, 9, 12], [806, 1166, 8, 9], [736, 1160, 6, 6],    // the dunes that hide the 13th green
  [898, 1256, 8, 12], [918, 1255, 7, 12], [937, 1253, 6, 9], [951, 1248, 5, 5],                        // behind the 14th
  [985, 1660, 8, 9], [1000, 1672, 7, 8], [975, 1618, 12, 12],                                          // the 15th
  [1035, 1420, 9, 9], [970, 1388, 8, 9], [1028, 1375, 8, 8],                                           // the sand of the 17th
  [1190, 1215, 10, 14], [1176, 1208, 8, 8], [1265, 1190, 9, 9], [1030, 1265, 12, 10],                  // the last hole
  [1085, 1899, 7, 7], [1055, 1905, 10, 10], [1345, 1975, 9, 9], [1600, 1770, 8, 6], [1170, 1385, 9, 9],
];
function lovegrass(course: Course): Group {
  const random = rng(1998), spots: [number, number, number, number][] = [];
  for (const [e, n, r, count] of STANDS) for (let k = 0, tries = 0; k < count && tries < 300; tries++) {
    const a = random() * 6.2832, d = Math.sqrt(random()) * r, x = X(e) + Math.cos(a) * d, z = Z(n) + Math.sin(a) * d, on = course.surface(x, z);
    if (on !== 'rough' && on !== 'prairie' && on !== 'waste' && on !== 'native' && on !== 'straw') continue;
    // It likes the brink, where sand lies close by.
    if (![0, 1, 2, 3, 4, 5, 6, 7].some((i) => course.surface(x + Math.cos(i * 0.785) * 2, z + Math.sin(i * 0.785) * 2) === 'sand') && random() < 0.8) continue;
    if (spots.some((s) => Math.hypot(s[0] - x, s[1] - z) < 0.75)) continue; spots.push([x, z, 0.95 + random() * 0.6, random() * 6.28]); k++;
  }
  // One draw for each part of the course, so that what is out of sight costs nothing.
  const parts = new Map<string, typeof spots>(), group = new Group(), near = tuft(190), far = tuft(40), material = new MeshStandardMaterial({ vertexColors: true, roughness: 1 }), m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0);
  for (const s of spots) { const key = `${Math.round(s[0] / 130)} ${Math.round(s[1] / 130)}`; parts.set(key, [...(parts.get(key) ?? []), s]); }
  for (const part of parts.values()) {
    const lod = new LOD(), cx = part.reduce((n, p) => n + p[0], 0) / part.length, cz = part.reduce((n, p) => n + p[1], 0) / part.length; lod.position.set(cx, course.height(cx, cz), cz);
    for (const [shape, from] of [[near, 0], [far, 95]] as const) {
      const mesh = new InstancedMesh(shape, material, part.length);
      part.forEach(([x, z, s, a], i) => mesh.setMatrixAt(i, m.compose(new Vector3(x - cx, course.height(x, z) - 0.06 - lod.position.y, z - cz), q.setFromAxisAngle(up, a), new Vector3(s, s * (0.85 + (i % 5) * 0.06), s))));
      mesh.receiveShadow = true; mesh.computeBoundingSphere(); lod.addLevel(mesh, from, 0.05);
    }
    lod.addLevel(new Group(), 420, 0.05); group.add(lod);
  }
  return group;
}
/** A fountain of fine blades a metre high that fall over and trail. */
function tuft(N: number): BufferGeometry {
  const random = rng(77), pos: number[] = [], rgb: number[] = [], wide = Math.sqrt(120 / N);
  for (let i = 0; i < N; i++) {
    const a = i * 2.39996 + random() * 0.4, t = Math.sqrt((i + 0.5) / N), out = 0.25 + 0.62 * t + random() * 0.15, high = 0.98 - 0.42 * t * t + random() * 0.12, ca = Math.cos(a), sa = Math.sin(a), w = (0.021 + random() * 0.011) * wide, tone = random();
    // Up, over and down.
    const pts = [[0.05 * t, 0], [out * 0.34, high * 0.72], [out * 0.72, high * 0.86], [out, high * 0.42]];
    for (let k = 0; k < 3; k++) {
      const [r0, y0] = pts[k], [r1, y1] = pts[k + 1], w0 = w * (1 - k * 0.22), w1 = k === 2 ? 0 : w * (1 - (k + 1) * 0.22), p = (r: number, y: number, s: number) => [ca * r - sa * s, y, sa * r + ca * s];
      const quad = w1 ? [p(r0, y0, -w0), p(r0, y0, w0), p(r1, y1, w1), p(r0, y0, -w0), p(r1, y1, w1), p(r1, y1, -w1)] : [p(r0, y0, -w0), p(r0, y0, w0), p(r1, y1, 0)];
      const shade = (v: number): number[] => { const d = 0.35 + 0.65 * Math.min(1, v * 1.5), dry = tone > 0.55 ? 1 : 0.35; return [(0.075 + 0.085 * dry) * d, (0.1 + 0.035 * dry) * d, (0.03 + 0.02 * dry) * d]; };
      for (const v of [...quad, ...[...quad].reverse()]) { pos.push(...v); rgb.push(...shade(v[1])); } // both faces, lit alike
    }
  }
  const g = new BufferGeometry(), n = new Float32Array(pos.length); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(rgb), 3));
  // Lit as one rounded clump, not blade by blade.
  for (let i = 0; i < pos.length; i += 3) { const v = new Vector3(pos[i], pos[i + 1] * 0.6 + 0.35, pos[i + 2]).normalize(); n.set([v.x, v.y, v.z], i); } g.setAttribute('normal', new BufferAttribute(n, 3)); return g;
}
