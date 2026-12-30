import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, Group, type Object3D } from 'three';
import type { Course } from '../course/course';
import { rng } from '../physics/types';
import { GLASS, Kit } from './kit';
import { bush } from './oakmont-clubhouse';

/** Stone, the slate of the roofs in its mixed greys and tans, the pale limestone round the windows, and the awning's blue. */
const STONE = 0xf4f6ff, DRESSED = 0xc9bda4, SLATE = [0x6d6a66, 0x7a736a, 0x6a6560, 0x837a6d, 0x746d63], LEAD = 0x565a5c, NAVY = 0x23345e, CREAM = 0xeeeae0, DARK = 0x2b2a27, PAVE = 0x9c8c77;
/** The house stands 38.5 degrees off the frame: x runs to the north-east end with the front door, z out to the drive. The terrace looks the other way, over the 9th and 18th greens. */
const HX = 40, HZ = 476, TURN = 0.672;
const local = (x: number, z: number): [number, number] => [HX + x * Math.cos(TURN) + z * Math.sin(TURN), HZ - x * Math.sin(TURN) + z * Math.cos(TURN)];

type P = number[];
/** Stone faces with the stone picture laid level along each, two metres to a repeat. */
function stone(kit: Kit, faces: P[][], colour = STONE): void {
  const pos: number[] = [], uv: number[] = [];
  for (const f of faces) {
    const [a, b, c] = f, nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), l = Math.hypot(nx, nz) || 1;
    for (let i = 1; i < f.length - 1; i++) for (const p of [f[0], f[i], f[i + 1]]) { pos.push(p[0], p[1], p[2]); uv.push((p[0] * nz - p[2] * nx) / l / 2.4, p[1] / 2.4); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.computeVertexNormals(); kit.add(g, colour, 'stone');
}
/** A block of stone wall, x0 to x1 by z0 to z1, from the ground up to y. */
function block(kit: Kit, x0: number, x1: number, z0: number, z1: number, y: number, foot = -3, colour = STONE): void {
  stone(kit, [[[x0, foot, z1], [x1, foot, z1], [x1, y, z1], [x0, y, z1]], [[x1, foot, z0], [x0, foot, z0], [x0, y, z0], [x1, y, z0]], [[x1, foot, z1], [x1, foot, z0], [x1, y, z0], [x1, y, z1]], [[x0, foot, z0], [x0, foot, z1], [x0, y, z1], [x0, y, z0]]], colour);
}
/** A steep slate roof whose ridge runs along x (or, turned, along z), from a0 to a1, over walls at c0 and c1, with a stone gable at each end. Slates step through five tones, smaller toward the ridge. */
function wing(kit: Kit, turned: boolean, a0: number, a1: number, c0: number, c1: number, eave: number, top: number, ends: [boolean, boolean] = [true, true]): void {
  const c = (c0 + c1) / 2, lap = 0.45, pitch = (top - eave) / ((c1 - c0) / 2), put = (a: number, y: number, z: number): P => (turned ? [z, y, a] : [a, y, z]), way = (f: P[][]) => (turned ? f.map((q) => q.slice().reverse()) : f);
  if (turned) block(kit, c0, c1, a0, a1, eave); else block(kit, a0, a1, c0, c1, eave);
  const bands = SLATE.length;
  for (const side of [-1, 1]) {
    const foot = side < 0 ? c0 - lap : c1 + lap, y0 = eave - lap * pitch;
    for (let i = 0; i < bands; i++) {
      const u = 1 - (1 - i / bands) ** 1.15, v = 1 - (1 - (i + 1) / bands) ** 1.15, at = (k: number): [number, number] => [y0 + (top - y0) * k, foot + (c - foot) * k], [ya, za] = at(u), [yb, zb] = at(v);
      const q = [put(a0 - 0.25, ya, za), put(a1 + 0.25, ya, za), put(a1 + 0.25, yb, zb), put(a0 - 0.25, yb, zb)];
      kit.clad(way([side > 0 ? q : q.slice().reverse()]), SLATE[(i * 2 + (side > 0 ? 0 : 1)) % bands], 'shingle');
    }
    // Barge stones up each gable.
    for (const [a, on] of [[a0, ends[0]], [a1, ends[1]]] as const) if (on) kit.faces(way([[put(a - 0.3, y0, foot), put(a + 0.3, y0, foot), put(a + 0.3, y0 + 0.28, foot), put(a - 0.3, y0 + 0.28, foot)]]), DRESSED);
  }
  const gable = (a: number, out: number): void => {
    const q = [put(a, eave, c0), put(a, eave, c1), put(a, top - 0.05, c)]; stone(kit, way([out < 0 ? q : q.slice().reverse()]));
    for (const [from, to] of [[c0 - lap, c], [c1 + lap, c]]) { const y = eave - lap * pitch, q2 = [put(a + out * 0.3, y, from), put(a + out * 0.3, y + 0.28, from), put(a + out * 0.3, top + 0.28, to), put(a + out * 0.3, top, to)]; kit.faces(way([q2, q2.slice().reverse()]), DRESSED); }
  };
  if (ends[0]) gable(a0, -1); if (ends[1]) gable(a1, 1);
  kit.faces(way([[put(a0 - 0.25, top, c - 0.12), put(a1 + 0.25, top, c - 0.12), put(a1 + 0.25, top + 0.12, c), put(a0 - 0.25, top + 0.12, c)], [put(a0 - 0.25, top + 0.12, c), put(a1 + 0.25, top + 0.12, c), put(a1 + 0.25, top, c + 0.12), put(a0 - 0.25, top, c + 0.12)]]), LEAD);
}
/** A leaded casement in a dressed stone frame on a wall that faces +z at z, with its sill at y. */
function casement(kit: Kit, x: number, y: number, z: number, w: number, h: number, mullions = 2): void {
  kit.box(x - w / 2 - 0.16, x + w / 2 + 0.16, y - 0.16, y + h + 0.2, z - 0.02, z + 0.05, DRESSED).box(x - w / 2, x + w / 2, y, y + h, z, z + 0.07, GLASS, 'glass');
  for (let i = 1; i <= mullions; i++) { const u = x - w / 2 + (w * i) / (mullions + 1); kit.box(u - 0.035, u + 0.035, y, y + h, z + 0.05, z + 0.095, DRESSED); }
  kit.box(x - w / 2, x + w / 2, y + h * 0.66 - 0.025, y + h * 0.66 + 0.025, z + 0.05, z + 0.09, DARK).box(x - w / 2 - 0.22, x + w / 2 + 0.22, y - 0.2, y - 0.1, z, z + 0.14, DRESSED);
}
/** Casements spaced along the wall at z from x0 to x1, facing the way `turn` says. */
function row(kit: Kit, turn: number, x0: number, x1: number, z: number, y: number, w: number, h: number, gap = 2.6): void {
  const n = Math.max(1, Math.floor((x1 - x0) / gap));
  for (let i = 0; i < n; i++) { const x = x0 + ((x1 - x0) * (i + 0.5)) / n; const ahead = Math.abs(Math.sin(turn)) < 0.5; kit.within(ahead ? x : z, 0, ahead ? z : x, turn, () => casement(kit, 0, y, 0, w, h)); }
}
/** A stone dormer with its own little gable, standing on the eave of a wall that faces +z at the origin. */
function dormer(kit: Kit, w: number, eave: number): void {
  const h = w / 2, y = eave + 1.5, top = y + h * 1.35, back = -2.6;
  block(kit, -h, h, -0.5, 0.05, y, eave - 0.4); stone(kit, [[[-h, y, 0.05], [h, y, 0.05], [0, top, 0.05]]]);
  kit.clad([[[h + 0.2, y - 0.2, 0.3], [h + 0.2, y - 0.2, back], [0, top + 0.1, back], [0, top + 0.1, 0.3]], [[-h - 0.2, y - 0.2, back], [-h - 0.2, y - 0.2, 0.3], [0, top + 0.1, 0.3], [0, top + 0.1, back]]], SLATE[1], 'shingle');
  casement(kit, 0, eave + 0.15, 0.06, w * 0.62, 1.15, 1);
}
/** A dormer over a wall: turned to face out along -z or +x. */
const onWall = (kit: Kit, x: number, z: number, turn: number, w: number, eave: number): void => { kit.within(x, 0, z, turn, () => dormer(kit, w, eave)); };
/** A tall stone stack with its cap and clay pots. */
function chimney(kit: Kit, x: number, z: number, w: number, d: number, top: number, foot = 4): void {
  block(kit, x - w / 2, x + w / 2, z - d / 2, z + d / 2, top, foot); kit.box(x - w / 2 - 0.18, x + w / 2 + 0.18, top, top + 0.25, z - d / 2 - 0.18, z + d / 2 + 0.18, DRESSED);
  const pots = Math.max(1, Math.round(w / 0.55)); for (let i = 0; i < pots; i++) kit.pole(x - w / 2 + (w * (i + 0.5)) / pots, z, top + 0.25, top + 0.85, 0.16, 0x9a5b45, 8, 0.12);
}
/** A parapet with its crenels round a flat roof. */
function crenels(kit: Kit, x0: number, x1: number, z0: number, z1: number, y: number): void {
  kit.box(x0, x1, y - 0.06, y + 0.02, z0, z1, LEAD);
  for (const [a, b, c, d] of [[x0, x1, z0, z0 + 0.35], [x0, x1, z1 - 0.35, z1], [x0, x0 + 0.35, z0, z1], [x1 - 0.35, x1, z0, z1]]) {
    block(kit, a, b, c, d, y + 0.45, y - 0.1); const long = b - a > d - c, n = Math.floor((long ? b - a : d - c) / 1.3);
    for (let i = 0; i < n; i++) { const u = (long ? a : c) + 0.2 + i * 1.3; if (long) block(kit, u, u + 0.7, c, d, y + 0.9, y + 0.45); else block(kit, a, b, u, u + 0.7, y + 0.9, y + 0.45); }
  }
  kit.box(x0 - 0.08, x1 + 0.08, y - 0.18, y - 0.02, z0 - 0.08, z0 + 0.05, DRESSED).box(x0 - 0.08, x1 + 0.08, y - 0.18, y - 0.02, z1 - 0.05, z1 + 0.08, DRESSED);
}
/** A pointed stone doorway, `w` wide, in a wall that faces +z. */
function door(kit: Kit, w: number, h: number): void {
  const half = w / 2, arc = (r: number, top: number): P[] => [[-r, -0.3, 0], [r, -0.3, 0], [r, top * 0.72, 0], [r * 0.6, top * 0.92, 0], [0, top, 0], [-r * 0.6, top * 0.92, 0], [-r, top * 0.72, 0]];
  kit.faces([arc(half + 0.45, h + 0.5).map(([x, y]) => [x, y, 0.04])], DRESSED).faces([arc(half, h).map(([x, y]) => [x, y, 0.08])], DARK).box(-0.03, 0.03, 0, h, 0.08, 0.11, 0x6a4a2e);
}

export function build(course: Course): Object3D {
  const kit = new Kit(), group = new Group();
  let floor = -Infinity; for (const [x, z] of [[-30, 10], [0, 6], [24, 14], [24, -8], [34, 11]]) floor = Math.max(floor, course.height(...local(x, z)));
  floor += 0.1; kit.at(HX, floor, HZ, TURN);
  house(kit); planting(kit, (x, z) => course.height(...local(x, z)) - floor); proShop(kit); terrace(kit, (x, z) => course.height(...local(x, z)) - floor);
  group.add(kit.build()); return group;
}

function house(kit: Kit): void {
  const east = Math.PI / 2;
  // The long body: the locker end, the middle under its higher roof with a great stack at either end, and the link to the front.
  wing(kit, false, -39, -9, 3.5, 17.5, 4.6, 11.2, [true, false]); wing(kit, false, -11, 8, -1, 13, 5, 12.5); wing(kit, false, 8, 20, 4, 16.2, 4.6, 11.6, [false, false]);
  // The two cross wings, the front one with a low three-sided bay at its end, and the kitchen's small gable behind the terrace.
  wing(kit, true, -7, 28.5, -31.5, -20, 4.2, 11.2); wing(kit, true, -3.5, 25, 18.5, 31, 5.4, 13.5); wing(kit, true, -3, 6, 11, 15.6, 4.6, 7.4);
  stone(kit, [[[30, -3, 25], [27.6, -3, 29.6], [27.6, 4.7, 29.6], [30, 4.7, 25]], [[27.6, -3, 29.6], [21.9, -3, 29.6], [21.9, 4.7, 29.6], [27.6, 4.7, 29.6]], [[21.9, -3, 29.6], [19.5, -3, 25], [19.5, 4.7, 25], [21.9, 4.7, 29.6]]].map((f) => f.slice().reverse())); kit.faces([[[30, 4.4, 25], [19.5, 4.4, 25], [21.9, 4.4, 29.6], [27.6, 4.4, 29.6]]], LEAD);
  kit.within(24.75, 0, 29.62, 0, () => casement(kit, 0, 0.9, 0, 3.8, 2.3, 3)); for (const [x, z, t] of [[28.8, 27.3, 1.09], [20.7, 27.3, -1.09]]) kit.within(x, 0, z, t, () => casement(kit, 0, 0.9, 0.02, 2.6, 2.3, 2));
  // The entrance: a cross gable toward the oval of the drive, with the crenellated porch in front of it.
  wing(kit, false, 25, 32, 6, 16, 5.6, 11.9, [false, true]); block(kit, 32, 37.5, 7, 15, 4.6); crenels(kit, 32, 37.5, 7, 15, 4.6);
  kit.within(37.52, 0, 11, east, () => door(kit, 3.8, 3.7)); for (const z of [7, 15]) kit.within(34.7, 0, z, z > 11 ? 0 : Math.PI, () => door(kit, 2.8, 3.2));
  kit.within(32.02, 0, 11, east, () => { casement(kit, 0, 5.8, 0, 3.4, 1.4, 3); casement(kit, 0, 9, 0, 0.45, 1.2, 0); for (const x of [-4.4, 4.4]) casement(kit, x, 1, 0, 0.7, 2, 0); });
  // Tall casements below and stone dormers that break the eaves above them, as in the photographs of the front.
  row(kit, east, -3, 5.8, 31.02, 0.9, 2.1, 2.4, 4.2); row(kit, east, 16.4, 24.8, 31.02, 0.9, 2.1, 2.4, 4.2); for (const z of [-0.8, 3.6, 18.5, 22.7]) onWall(kit, 31, z, east, 3.1, 5.2);
  for (const [a, b, z, eave, gap] of [[-10, 7, 13.02, 5, 5.6], [-38, -32.5, 17.52, 4.6, 5], [-19, -12, 17.52, 4.6, 3.4], [9, 17.5, 16.22, 4.6, 4.2]]) { row(kit, 0, a, b, z, 0.9, 1.9, 2.2, 2.9); const n = Math.max(1, Math.round((b - a) / gap)); for (let i = 0; i < n; i++) onWall(kit, a + ((b - a) * (i + 0.5)) / n, z - 0.02, 0, 2.8, eave - 0.2); }
  // The cross wing of the grill: a great window in each gable.
  for (const [z, turn] of [[28.52, 0], [-7.02, Math.PI]] as const) kit.within(-25.75, 0, z, turn, () => { casement(kit, 0, 0.9, 0, 4.4, 2.5, 4); casement(kit, 0, 4.7, 0, 3, 1.8, 3); casement(kit, 0, 8.4, 0, 0.45, 1.1, 0); });
  kit.within(24.75, 0, 25.02, 0, () => { casement(kit, 0, 5.6, 0, 3.2, 1.9, 3); casement(kit, 0, 9.8, 0, 0.5, 1.2, 0); });
  row(kit, -east, -6, 2.5, -31.52, 0.9, 1.4, 1.7); row(kit, -east, 18.5, 27.5, -31.52, 0.9, 1.4, 1.7); row(kit, east, 18.5, 27.5, -19.98, 0.9, 1.4, 1.7); row(kit, -east, 17, 24.5, 18.48, 0.9, 1.6, 2.2); for (const z of [19.5, 23]) onWall(kit, 18.5, z, -east, 2.6, 5.2);
  // Toward the course: dormers over the awning.
  for (const x of [-7.6, -2.2, 3.2]) onWall(kit, x, -1, Math.PI, 3, 4.8); row(kit, Math.PI, -10, 8, -1.02, 0.6, 2.2, 2.3, 3); row(kit, Math.PI, -38.5, -32, 3.48, 0.9, 1.5, 1.8); onWall(kit, -35.4, 3.5, Math.PI, 2.6, 4.4); block(kit, -20, -13.5, -7, 3.6, 3.2); crenels(kit, -20, -13.5, -7, 3.6, 3.2); row(kit, Math.PI, -19.6, -13.9, -7.02, 0.8, 1.5, 1.6);
  // The great stacks.
  chimney(kit, -38.4, 10.5, 1.4, 2, 12.8); chimney(kit, -11, 6, 1.6, 3.2, 15.4); chimney(kit, 7.8, 6, 1.6, 3, 15.4); chimney(kit, -25.6, -6.4, 2.2, 1.3, 12.6); chimney(kit, 24.7, 24.3, 2.6, 1.4, 15);
  // The dining room's flat-roofed extension at the north corner, with tall windows under stone arches.
  block(kit, 17, 30.6, -17, -3.5, 5); crenels(kit, 17, 30.6, -17, -3.5, 5);
  for (const z of [-15.2, -11.9, -8.6, -5.3]) kit.within(30.62, 0, z, east, () => great(kit)); for (const x of [18.9, 22.2, 25.5, 28.8]) kit.within(x, 0, -17.02, Math.PI, () => great(kit));
  // The passage to the pro shop.
  wing(kit, false, -51, -39, 6.5, 14.5, 2.9, 5.4, [false, false]); row(kit, Math.PI, -50, -40, 6.48, 0.8, 1.2, 1.4);
}
/** One tall window of the dining room under a segmental stone arch. */
function great(kit: Kit): void {
  const arch = (r: number, y: number, z: number): P[] => [[-r, 0.45, z], [r, 0.45, z], [r, y - 0.35, z], [r * 0.5, y - 0.08, z], [0, y, z], [-r * 0.5, y - 0.08, z], [-r, y - 0.35, z]];
  kit.faces([arch(1.32, 4.15, 0.03)], DRESSED); const g = new BufferGeometry(), pos: number[] = [], f = arch(1.1, 3.9, 0.06); for (let i = 1; i < f.length - 1; i++) pos.push(...f[0], ...f[i], ...f[i + 1]); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.computeVertexNormals(); kit.add(g, GLASS, 'glass');
  kit.box(-1.1, 1.1, 2.9, 2.98, 0.06, 0.12, CREAM); for (const x of [-0.55, 0, 0.55]) kit.box(x - 0.02, x + 0.02, 2.98, 3.7, 0.06, 0.11, CREAM); kit.box(-0.03, 0.03, 0.45, 2.9, 0.06, 0.12, CREAM);
}

/** The pro shop at the south-west end: stucco and dark timbers under a flat roof with a slate skirt. */
function proShop(kit: Kit): void {
  kit.within(0, 0, 6.2, 0, () => shop(kit));
}
function shop(kit: Kit): void {
  block(kit, -71, -51, -6, 10, 0.9); kit.box(-70.9, -51.1, 0.9, 3.6, -5.9, 9.9, 0xd9d0bb);
  for (let x = -70.9; x <= -51; x += 2.48) for (const z of [-5.92, 9.92]) kit.box(x - 0.09, x + 0.09, 0.9, 3.6, z - 0.04, z + 0.04, 0x4a3524);
  for (const [z, turn] of [[-5.95, Math.PI], [9.95, 0]] as const) for (let x = -68; x < -52; x += 4.96) kit.within(x, 0, z, turn, () => casement(kit, 0, 1.2, 0, 1.8, 1.4, 3));
  const e = 3.6, t = 4.6, o: P[] = [[-71.6, -6.6], [-50.4, -6.6], [-50.4, 10.6], [-71.6, 10.6]], i: P[] = [[-69.5, -4.5], [-52.5, -4.5], [-52.5, 8.5], [-69.5, 8.5]];
  kit.clad(o.map((a, k) => { const b = o[(k + 1) % 4], c = i[(k + 1) % 4], d = i[k]; return [[b[0], e, b[1]], [a[0], e, a[1]], [d[0], t, d[1]], [c[0], t, c[1]]]; }), SLATE[2], 'shingle'); kit.box(-69.5, -52.5, t - 0.05, t + 0.02, -4.5, 8.5, LEAD);
}

/** The terrace toward the 9th and 18th greens: stone paving on a low wall, tables with white cloths, all under the blue and white striped awning. */
function terrace(kit: Kit, ground: (x: number, z: number) => number): void {
  const x0 = -9.6, x1 = 16.9, edge = -17.4, random = rng(1923);
  block(kit, x0 - 1, x1, edge, -1, -0.06); kit.box(x0 - 1.1, x1 + 0.1, -0.08, 0, edge - 0.1, 0, PAVE);
  const stripes = 24, w = (x1 - x0) / stripes, y0 = 4.6, y1 = 3, z1 = edge + 0.5;
  for (let k = 0; k < stripes; k++) {
    const a = x0 + k * w, b = a + w, colour = k % 2 ? CREAM : NAVY, top = [[a, y1, z1], [a, y0, -1.05], [b, y0, -1.05], [b, y1, z1]];
    kit.faces([top, top.slice().reverse().map(([x, y, z]) => [x, y - 0.04, z])], colour);
    const flap = [[a, y1 - 0.42, z1], [a, y1, z1], [b, y1, z1], [b, y1 - 0.42, z1]]; kit.faces([flap, flap.slice().reverse()], colour);
  }
  for (let x = x0 + 0.1; x <= x1; x += (x1 - x0 - 0.2) / 7) kit.pole(x, z1 + 0.15, 0, y1, 0.05, CREAM, 8);
  for (let x = x0 + 2; x < x1 - 1; x += 3.6) for (const z of [-13.8, -9, -4.2]) {
    const u = x + (random() - 0.5) * 0.7, v = z + (random() - 0.5) * 0.7; kit.add(new CylinderGeometry(0.6, 0.66, 0.74, 12).translate(u, 0.37, v), 0xf4f3ee);
    for (let c = 0; c < 4; c++) kit.within(u, 0, v, (c * Math.PI) / 2 + random(), () => kit.box(-0.22, 0.22, 0.42, 0.47, 0.72, 1.12, DARK).box(-0.22, 0.22, 0.47, 0.9, 1.08, 1.12, DARK).add(new BoxGeometry(0.04, 0.42, 0.04).translate(0, 0.21, 0.92), DARK));
  }
  // A clipped hedge along the foot of the wall, and steps down at either end.
  for (let x = x0; x < x1 - 2; x += 1.6) { const g = Math.min(ground(x, edge - 0.7), ground(x + 1.6, edge - 0.7)); kit.box(x, x + 1.58, g - 0.3, g + 0.85, edge - 1.25, edge - 0.25, random() < 0.5 ? 0x2e4a24 : 0x34542a); }
  for (const [a, b] of [[x0 - 1, x0 + 1], [x1 - 2, x1]]) { const low = ground((a + b) / 2, edge - 2); for (let i = 0; i < 4; i++) kit.box(a, b, low - 0.5, (low * (i + 1)) / 4.5, edge - 0.4 * (i + 1), edge - 0.4 * i, 0xb0a084); }
}

/** What grows along the foot of the walls, a dark cypress either side of the porch, and the flag on the lawn. */
function planting(kit: Kit, ground: (x: number, z: number) => number): void {
  const random = rng(1929), yew = [0x2c4a25, 0x486b36, 0x213a1c], bright = [0x3f6430, 0x64874a, 0x2f4f27];
  const line = (a: P, b: P): void => { const n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.5); for (let i = 0; i <= n; i++) { const x = a[0] + ((b[0] - a[0]) * i) / n, z = a[1] + ((b[1] - a[1]) * i) / n, k = 0.6 + random() * 0.35; bush(kit, x, ground(x, z), z, k, k * 1.35, random() < 0.6 ? yew : bright, random); } };
  line([32.2, 17.5], [32.2, 24.5]); line([32, -16.5], [32, 4.5]); line([-9, 14.3], [6.5, 14.3]); line([9.5, 17.4], [17, 17.4]); line([-38.5, 18.7], [-33, 18.7]); line([22, 30.8], [27.5, 30.8]);
  for (const z of [5.8, 16.2]) for (const x of [33.2, 36.4]) bush(kit, x, ground(x, z), z, 0.55, 4.6 + random(), [0x1c3320, 0x2c4a2c, 0x152818], random);
  const [x, z] = [52, 24], g = ground(x, z), top = g + 13; kit.pole(x, z, g, top, 0.11, 0xf0f0ec, 12, 0.05);
  const at = (u: number, v: number): P => [x + u * 3, top - 0.4 - v * 1.7 - u * u * 0.3, z + Math.sin(u * 5.2 + v * 0.7) * 0.2 * u];
  const cloth = (u0: number, u1: number, v0: number, v1: number, colour: number, lift = 0): void => { const n = Math.max(1, Math.round((u1 - u0) * 12)); for (let i = 0; i < n; i++) { const a = u0 + ((u1 - u0) * i) / n, b = u0 + ((u1 - u0) * (i + 1)) / n, q = [at(a, v1), at(b, v1), at(b, v0), at(a, v0)]; kit.faces([q.map(([r, s, t]) => [r, s, t + 0.005 + lift]), q.map(([r, s, t]) => [r, s, t - 0.005 - lift]).reverse()], colour); } };
  for (let i = 0; i < 13; i++) cloth(i < 7 ? 0.4 : 0.01, 1, i / 13, (i + 1) / 13, i % 2 ? 0xf0eee8 : 0xa3222f); cloth(0.01, 0.4, 0, 7 / 13, 0x24325f, 0.004);
}
