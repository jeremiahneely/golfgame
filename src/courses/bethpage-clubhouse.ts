import { BoxGeometry, CanvasTexture, ConeGeometry, CylinderGeometry, type Group, IcosahedronGeometry, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import type { Course } from '../course/course';
import { rng } from '../physics/types';
import { GLASS, Kit } from './kit';
import { along, inset, oblong, PAVING, prism, type Spot } from './plan';

export const IRON = 0x17181a, CANVAS = 0x0d4c38, STONE = 0xb9b2a4;
const RED = 0x7b4e40, LINTEL = 0x64402f, SHAKE = 0x8a857c, TILE = 0xa58a66, MEMBRANE = 0x3f4247, WHITE = 0xf1f1ec, LEAD = 0x9b9f9f, PANE = 0x8d9d9c, HEDGE = 0x24441d, OAK = 0x9a9184;

/** Metres east and south of UTM 18N (628600, 4513200), as in tools/courses/bethpage-black.py, in the course's frame, which faces north-east. */
const C = Math.SQRT1_2;
export const place = (x: number, y: number): [number, number] => [(x - 2500 + y - 1250) * C, (y - 1250 - x + 2500) * C];
/** Four degrees off the frame. Here x runs up the length of the house and z out toward the car court, away from the course. */
export const TURN = 0.0593;
const [HX, HZ] = place(1815, 1892);
export const local = (x: number, z: number): [number, number] => [HX + x * Math.cos(TURN) + z * Math.sin(TURN), HZ - x * Math.sin(TURN) + z * Math.cos(TURN)];

/**
 * Bethpage's clubhouse. The plan and the height of every roof come from the lidar survey and the aerial photograph; the walls, windows and trim follow photographs
 * of the car court, the terrace and the ballroom (tools/courses/bethpage-black.md says which, and which sides no photograph shows).
 */
export function clubhouse(kit: Kit, course: Course, group: Group): void {
  const floor = Math.max(course.height(...local(-15, -23)), course.height(...local(40, -24)), course.height(...local(17, 5))) + 0.08; kit.at(HX, floor, HZ, TURN); kit.shutter = 0x16191b;
  prism(kit, TERRACE, -2.5, -0.02, PAVING);
  hall(kit); for (const [x0, x1] of [[-10.7, 1.4], [33, 45]] as const) gabled(kit, x0, x1);
  grill(kit); shop(kit); kitchens(kit); ballroom(kit); door(kit, group);
  garden(kit, (x, z) => course.height(...local(x, z)) - floor);
}
/** The brick terrace over the 1st tee, from the round wall at the west end to the tables by the ballroom. */
const TERRACE: Spot[] = [[-47.5, -5], [-47.3, -12], [-44, -17.5], [-38, -21.5], [-26, -25.5], [-20, -30], [1.4, -31], [2, -37.6], [33.4, -38.6], [41, -33], [52, -28], [57, -21], [57, -11], [45, -11]];

/** The long hall in the middle, under dormers on both slopes, with a tall chimney at each end. Its front looks on the car court. */
function hall(kit: Kit): void {
  wing(kit, 1, 33.5, -15, 4.2, -7.2, 5.3, 4.6, 10.8);
  for (const x of [5.7, 12.4, 19.2, 25.8]) { dormer(kit, x, 6, 2.1, 1); dormer(kit, x, 6.4, -13, -1); }
  chimney(kit, 5, -6.6, 1.6, 3.2, 14); chimney(kit, 29.4, -6.6, 1.6, 3.2, 14);
  sashes(kit, [1.5, 4.2], [14, 4.2], 0.85, 1.75, 1.15, 1.95); sashes(kit, [21, 4.2], [33, 4.2], 0.85, 1.75, 1.15, 1.95); cornice(kit, [1.5, 4.2], [33, 4.2], 4.22, 0.95);
}
/** A gabled wing across the hall: brick to the eaves, weathered shakes above, and a white window of three lights under a fan. */
function gabled(kit: Kit, x0: number, x1: number): void {
  const x = (x0 + x1) / 2, half = (x1 - x0) / 2; wing(kit, -18.6, 12.4, x0, x1, x, 6.2, 6.2, 10, true);
  for (const [z, turn] of [[12.4, 0], [-18.6, Math.PI]] as const) kit.within(x, 0, z, turn, () => {
    gable(kit, half, 5.05, 6.2, 10);
    kit.within(0, 5.02, 0.05, 0, () => {
      kit.box(-1.5, 1.5, -0.02, 0.16, 0, 0.16, WHITE).box(-1.36, 1.36, 0.16, 1.95, 0, 0.07, WHITE).box(-1.5, 1.5, 1.95, 2.12, 0, 0.17, WHITE).box(-1.4, 1.4, 1.87, 1.95, 0, 0.11, WHITE);
      sash(kit, 0, 0.28, 0.06, 0.92, 1.5); for (const s of [-0.98, 0.98]) sash(kit, s, 0.28, 0.06, 0.5, 1.5, false, [2, 4]); for (const s of [-1.33, -0.6, 0.6, 1.33]) kit.box(s - 0.07, s + 0.07, 0.16, 1.9, 0.05, 0.12, WHITE);
      kit.add(new CylinderGeometry(0.72, 0.72, 0.1, 24, 1, false, Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).rotateZ(Math.PI).translate(0, 2.12, 0.06), WHITE); kit.box(-0.09, 0.09, 2.7, 3, 0, 0.16, WHITE);
      for (let i = 0; i < 7; i++) { const a = ((i + 0.5) / 7) * Math.PI; bar(kit, [Math.cos(a) * 0.16, 2.14 + Math.sin(a) * 0.16], [Math.cos(a) * 0.62, 2.14 + Math.sin(a) * 0.62], 0.035, 0.125, LEAD); }
    });
    kit.faces([[[-0.55, 8.85, 0.07], [0.55, 8.85, 0.07], [0, 9.32, 0.07]]], WHITE); kit.faces([[[-0.36, 8.92, 0.085], [0.36, 8.92, 0.085], [0, 9.22, 0.085]]], 0x9a9c98);
    if (turn) { for (const s of [4.1, 1.25, -1.6]) sash(kit, -s, 1, 0, 1.12, 1.75, true); glazedDoor(kit, 4.65); }
    else for (const s of [-3.9, 0, 3.9]) sash(kit, s, 0.95, 0, 1.15, 1.75, true);
  });
  for (const [a, b] of [[[x1, 12.2], [x1, x1 > 40 ? 3 : 4.6]], [[x0, x0 > 0 ? 4.6 : 3.8], [x0, 12.2]]] as const) { sashes(kit, a, b, 0.95, 1.75, 1.1, 1.9); sashes(kit, a, b, 3.75, 1.35, 1, 2); cornice(kit, a, b, 5.95, 0.5); }
}
/** The bar's long low slope over the terrace: shakes under a green awning by the gable, then a white room all of glass. */
function grill(kit: Kit): void {
  wing(kit, -36, -18.2, -18.5, -1, -7.5, 3.6, 4.7, 8.5, false, true); wing(kit, -18.2, -10.4, -17.4, -1, -7.5, 4.09, 4.7, 8.5, false, true);
  chimney(kit, -14.6, -8.7, 1.3, 1.3, 10.3, true); chimney(kit, -35.4, -8, 1.1, 2, 10.4, true);
  for (const x of [-17, -13.6]) dormer(kit, x, 5.5, -14.4, -1, true);
  for (let i = 0; i < 3; i++) kit.within(-30 + i * 3.8, 6.35, -12.1, 0, () => kit.box(-0.6, 0.6, -0.3, 0.32, -0.6, 0.6, 0xe9ebec));
  for (let i = 0; i < 5; i++) kit.within(-23.6 + i * 2.6, 6.4, -3.9, 0, () => kit.box(-0.6, 0.6, -0.3, 0.35, -0.6, 0.6, 0xe9ebec));
  // The bar's windows under the awning.
  along(kit, [-10.8, -17.4], [-18.1, -17.4], (l) => {
    const n = 5, w = (l - 0.7) / n; kit.box(-l / 2 + 0.25, l / 2 - 0.25, 0.75, 0.87, 0, 0.12, WHITE).box(-l / 2, l / 2, 3.35, 3.75, 0, 0.1, WHITE);
    for (let i = 0; i < n; i++) sash(kit, -l / 2 + 0.35 + w * (i + 0.5), 0.92, 0, w - 0.16, 1.7, false, [1, 2]);
    const a = -l / 2 + 0.1, b = l / 2 - 0.1, y0 = 3.2, y1 = 2.62, z0 = 0.12, z1 = 2.9;
    kit.faces([[[a, y1, z1], [b, y1, z1], [b, y0, z0], [a, y0, z0]], [[b, y1 - 0.03, z1], [a, y1 - 0.03, z1], [a, y0 - 0.03, z0], [b, y0 - 0.03, z0]]], CANVAS); kit.box(a, b, y0 - 0.06, y0 + 0.12, 0, 0.2, WHITE); valance(kit, a, b, y1, z1, 0.24);
  });
  // The glass room: panes to the floor with lights over them, and two oak doors.
  along(kit, [-18.3, -18.5], [-35.9, -18.5], (l) => {
    const n = 12, w = l / n; kit.box(-l / 2, l / 2, -0.6, 3.2, 0, 0.3, WHITE).box(-l / 2 - 0.06, l / 2 + 0.06, 3.02, 3.14, 0.28, 0.42, WHITE).box(-l / 2, l / 2, 0.02, 0.14, 0.28, 0.35, LEAD);
    for (let i = 0; i < n; i++) {
      const x = -l / 2 + w * (i + 0.5), oak = i === 2 || i === 9, e = w / 2 - 0.13; kit.box(x - w / 2 - 0.07, x - w / 2 + 0.07, 0, 3.05, 0.28, 0.36, WHITE); light(kit, x - e, x + e, 2.32, 2.86, 0.31, 1, 1);
      if (oak) { kit.box(x - e, x + e, 0.02, 2.2, 0.28, 0.33, 0x7a4a26); light(kit, x - e + 0.14, x + e - 0.14, 0.5, 2.02, 0.335, 1, 1, 0x7a4a26); } else light(kit, x - e, x + e, 0.42, 2.18, 0.31, 1, 1);
    }
  });
  kit.box(-36.1, -18.1, 3.13, 3.3, -19.05, -18.86, LEAD);
  wing(kit, -43.2, -36, -13.8, -4, -9, 3.6, 3.6, 5.9, false, true); along(kit, [-36.3, -13.8], [-43, -13.8], (l) => { for (let i = 0; i < 3; i++) sash(kit, -l / 2 + (l * (i + 0.5)) / 3, 0.75, 0, 1.6, 2, false, [3, 3]); }); sashes(kit, [-43.2, -13.6], [-43.2, -5], 0.85, 1.7, 1.1, 1.9);
}
/** The pro shop round the west court: low gables among flat roofs behind white parapets. */
function shop(kit: Kit): void {
  wing(kit, -2, 31, -35.3, -25, -30.3, 3.9, 3.9, 6.4, true); wing(kit, -44.6, -31, 12.8, 22.4, 17.6, 3.8, 3.8, 6.5);
  annexe(kit, oblong(-48, -35.2, -4.4, 12.8), 4.15); annexe(kit, oblong(-44.7, -35, 22.3, 30.8), 4.1); annexe(kit, [[-25.2, -1.2], [-10.6, -1.2], [-10.6, 3.6], [-20.6, 3.6], [-20.6, 30.8], [-25.2, 30.8]], 4.1);
  sashes(kit, [-20.6, 30.4], [-20.6, 4], 0.85, 1.75, 1.1, 2.1); sashes(kit, [-20.4, 3.6], [-11, 3.6], 0.85, 1.75, 1.1, 1.9); sashes(kit, [-48, -4], [-48, 12.5], 0.85, 1.75, 1.1, 2.1); sashes(kit, [-44.6, 13], [-44.6, 22.2], 0.85, 1.75, 1.1, 1.9);
  kit.within(-30.3, 0, 31, 0, () => { gable(kit, 5.15, 3.4, 3.9, 6.4); for (const s of [-3, 3]) sash(kit, s, 0.85, 0, 1.1, 1.75, true); glazedDoor(kit, 0); });
}
/** The low east wing over the kitchens. */
function kitchens(kit: Kit): void {
  wing(kit, 44.8, 65, -12, 2.7, -2.7, 3.1, 5.2, 7.6); for (const x of [47.2, 54.4, 61.6]) { dormer(kit, x, 4.55, -8.4, -1, true); dormer(kit, x, 5.65, 1.2, 1); }
  sashes(kit, [64.8, -12], [45.2, -12], 0.75, 1.65, 1.1, 1.95); sashes(kit, [65, 2.4], [65, -11.6], 0.85, 1.75, 1.1, 1.9); sashes(kit, [45.2, 2.7], [64.8, 2.7], 0.9, 1.75, 1.1, 2.4); chimney(kit, 61, -4, 1.2, 1.2, 9.4, true);
}

/** A wing under a shingle roof, of brick or in `shakes`. Its ridge runs from `l0` to `l1` along x, or along z when `turned`, at `c` across between the walls `c0` and `c1`, which may be of different heights. */
function wing(kit: Kit, l0: number, l1: number, c0: number, c1: number, c: number, e0: number, e1: number, top: number, turned = false, shakes = false): void {
  const put = (l: number, y: number, a: number) => (turned ? [a, y, l] : [l, y, a]), way = (f: number[][][]) => (turned ? f.map((q) => q.slice().reverse()) : f), lap = 0.45, t = 0.24;
  const o0 = e0 - (lap * (top - e0)) / (c - c0), o1 = e1 - (lap * (top - e1)) / (c1 - c), a = l0 - lap, b = l1 + lap, u = c0 - lap, v = c1 + lap;
  kit.clad(way([[put(a, o1, v), put(b, o1, v), put(b, top, c), put(a, top, c)], [put(b, o0, u), put(a, o0, u), put(a, top, c), put(b, top, c)]]), TILE, 'shingle');
  kit.faces(way([
    [put(a, o1 - t, v), put(b, o1 - t, v), put(b, o1, v), put(a, o1, v)], [put(b, o0 - t, u), put(a, o0 - t, u), put(a, o0, u), put(b, o0, u)],
    [put(a, top - t, c), put(b, top - t, c), put(b, o1 - t, v), put(a, o1 - t, v)], [put(b, top - t, c), put(a, top - t, c), put(a, o0 - t, u), put(b, o0 - t, u)],
    [put(b, o1 - t, v), put(b, top - t, c), put(b, top, c), put(b, o1, v)], [put(b, top - t, c), put(b, o0 - t, u), put(b, o0, u), put(b, top, c)],
    [put(a, top - t, c), put(a, o1 - t, v), put(a, o1, v), put(a, top, c)], [put(a, o0 - t, u), put(a, top - t, c), put(a, top, c), put(a, o0, u)],
  ]), WHITE);
  const base = -1.6;
  kit.clad(way([
    [put(l0, base, c1), put(l1, base, c1), put(l1, e1, c1), put(l0, e1, c1)], [put(l1, base, c0), put(l0, base, c0), put(l0, e0, c0), put(l1, e0, c0)],
    [put(l1, base, c1), put(l1, base, c0), put(l1, e0, c0), put(l1, top - 0.1, c), put(l1, e1, c1)], [put(l0, base, c0), put(l0, base, c1), put(l0, e1, c1), put(l0, top - 0.1, c), put(l0, e0, c0)],
  ]), shakes ? SHAKE : RED, shakes ? 'shingle' : 'brick');
}
/** The end of a wing that faces +z: shakes over the brick from `y` up, boards along the rake, and the eaves returned as a white block at each corner. */
function gable(kit: Kit, half: number, y: number, eave: number, top: number): void {
  const rise = (top - eave) / half, at = (x: number) => eave + (half - Math.abs(x)) * rise - 0.12;
  kit.clad([[[-half, y, 0.04], [half, y, 0.04], [half, at(half), 0.04], [0, at(0), 0.04], [-half, at(half), 0.04]]], SHAKE, 'shingle'); kit.box(-half, half, y - 0.05, y + 0.03, 0, 0.07, SHAKE);
  for (const s of [-1, 1]) {
    const q = [[s * (half + 0.2), at(half) - 0.55], [0, at(0) - 0.32], [0, at(0) + 0.02], [s * (half + 0.2), at(half) - 0.1]].map(([a, b]) => [a, b, 0.12]); kit.faces([s < 0 ? q : q.reverse()], WHITE);
    const a = s * (half + 0.02), b = s * (half - 0.95), l = Math.min(a, b), r = Math.max(a, b); kit.box(l, r, y - 0.02, y + 0.62, -0.02, 0.3, WHITE).box(l - 0.08, r + 0.08, y + 0.62, y + 0.72, -0.02, 0.4, WHITE).box(l - 0.16, r + 0.16, y + 0.72, y + 0.86, -0.02, 0.5, WHITE);
    kit.faces([[[l - 0.16, y + 0.86, 0.5], [r + 0.16, y + 0.86, 0.5], [r + 0.16, y + 1.02, 0], [l - 0.16, y + 1.02, 0]]], LEAD);
  }
}
/** The deep white cornice under a gutter. */
function cornice(kit: Kit, a: Spot, b: Spot, top: number, deep: number): void { along(kit, a, b, (l) => kit.box(-l / 2, l / 2, top - deep, top, 0, 0.09, WHITE).box(-l / 2, l / 2, top - 0.3, top - 0.12, 0.08, 0.24, WHITE).box(-l / 2, l / 2, top - 0.12, top, 0.08, 0.36, WHITE).box(-l / 2, l / 2, top - deep, top - deep + 0.07, 0.08, 0.13, WHITE)); }
/** Low rooms with black flat roofs behind a white parapet. */
function annexe(kit: Kit, o: Spot[], y: number): void { prism(kit, o, -1.6, y - 0.55, RED, false, true); prism(kit, inset(o, -0.12), y - 0.55, y, WHITE); prism(kit, inset(o, 0.35), y - 0.02, y + 0.02, MEMBRANE); }
/** A little white gabled window, or a louvre, standing out of a roof. `side` is 1 on a slope seen from +z. */
function dormer(kit: Kit, x: number, y: number, z: number, side: 1 | -1, louvred = false): void {
  kit.within(x, y, z, side > 0 ? 0 : Math.PI, () => {
    kit.box(-0.85, 0.85, -0.5, 1.45, -2.4, 0, WHITE).faces([[[-0.85, 1.45, 0], [0.85, 1.45, 0], [0, 2.2, 0]]], WHITE);
    if (louvred) { kit.box(-0.66, 0.66, 0, 1.4, 0, 0.03, LEAD); for (let i = 0; i < 12; i++) kit.box(-0.66, 0.66, 0.02 + i * 0.116, 0.1 + i * 0.116, 0.02, 0.06, WHITE); kit.box(-0.8, 0.8, -0.1, 0, 0, 0.09, WHITE); } else sash(kit, 0, 0.1, 0, 0.92, 1.2);
    for (const s of [-1, 1]) { const q = [[s * 1.02, 1.12], [0, 2.02], [0, 2.18], [s * 1.02, 1.28]].map(([a, b]) => [a, b, 0.14]); kit.faces([s < 0 ? q : q.reverse()], WHITE); }
    kit.clad([[[1.05, 1.25, 0.15], [1.05, 1.25, -3], [0, 2.2, -3], [0, 2.2, 0.15]], [[-1.05, 1.25, -3], [-1.05, 1.25, 0.15], [0, 2.2, 0.15], [0, 2.2, -3]]], TILE, 'shingle');
  });
}
/** A brick stack. The tall ones step out twice near the top and end in an open arcade under a slab. */
function chimney(kit: Kit, x: number, z: number, w: number, d: number, top: number, plain = false): void {
  const o = oblong(x - w / 2, x + w / 2, z - d / 2, z + d / 2); if (plain) { prism(kit, o, 0, top - 0.12, RED, true, true); prism(kit, inset(o, -0.06), top - 0.4, top - 0.28, LINTEL, true, true); prism(kit, inset(o, 0.08), top - 0.12, top, LEAD); return; }
  prism(kit, o, 0, top - 1.1, RED, true, true); for (const [y0, y1, out] of [[2.45, 2.3, 0.06], [1.45, 1.3, 0.06], [1.3, 1.1, 0.12]]) prism(kit, inset(o, -out), top - y0, top - y1, LINTEL, true, true);
  prism(kit, inset(o, 0.22), top - 1.1, top - 0.22, 0x17110f, false); const a = w / 2, b = d / 2, pier = (u: number, v: number) => prism(kit, oblong(x + u - 0.17, x + u + 0.17, z + v - 0.17, z + v + 0.17), top - 1.1, top - 0.22, RED, false, true);
  for (const u of [-a + 0.17, a - 0.17]) for (let i = 0; i < 4; i++) pier(u, -b + 0.17 + ((d - 0.34) * i) / 3); for (const v of [-b + 0.17, b - 0.17]) pier(0, v);
  prism(kit, inset(o, -0.07), top - 0.22, top - 0.06, LINTEL, true, true); prism(kit, inset(o, -0.12), top - 0.06, top, STONE);
}

/** Panes between `x0` and `x1`, divided by `across` and `up`. */
function light(kit: Kit, x0: number, x1: number, y0: number, y1: number, z: number, across: number, up: number, wood = WHITE): void {
  kit.box(x0 - 0.045, x1 + 0.045, y0 - 0.045, y1 + 0.045, z - 0.03, z + 0.012, wood).box(x0, x1, y0, y1, z, z + 0.02, GLASS, 'glass');
  for (let i = 1; i < across; i++) { const x = x0 + ((x1 - x0) * i) / across; kit.box(x - 0.014, x + 0.014, y0, y1, z, z + 0.035, wood); }
  for (let i = 1; i < up; i++) { const y = y0 + ((y1 - y0) * i) / up; kit.box(x0, x1, y - 0.014, y + 0.014, z, z + 0.035, wood); }
}
/** A white sash window, with black shutters if asked, each with a little white bird cut in it, and a flat arch of brick over it. */
function sash(kit: Kit, x: number, y: number, z: number, w: number, h: number, shutters = false, bars: [number, number] = [3, 4]): void {
  const l = x - w / 2, r = x + w / 2; kit.box(l - 0.1, r + 0.1, y - 0.06, y + h + 0.1, z - 0.02, z + 0.04, WHITE).box(l - 0.15, r + 0.15, y - 0.12, y - 0.04, z - 0.02, z + 0.12, WHITE); light(kit, l, r, y, y + h, z + 0.045, ...bars); if (bars[1] === 4) kit.box(l, r, y + h / 2 - 0.028, y + h / 2 + 0.028, z, z + 0.09, WHITE);
  if (!shutters) return;
  const s = w * 0.42; kit.clad([[[l - 0.1, y + h + 0.1, z + 0.015], [r + 0.1, y + h + 0.1, z + 0.015], [r + 0.26, y + h + 0.42, z + 0.015], [l - 0.26, y + h + 0.42, z + 0.015]]], LINTEL, 'brick');
  for (const a of [l - 0.13 - s, r + 0.13]) {
    kit.box(a, a + s, y - 0.06, y + h + 0.06, z, z + 0.06, kit.shutter).box(a + 0.07, a + s - 0.07, y + 0.05, y + h * 0.5, z + 0.05, z + 0.075, 0x22262a).box(a + 0.07, a + s - 0.07, y + h * 0.57, y + h - 0.05, z + 0.05, z + 0.075, 0x22262a);
    const m = a + s / 2, b = y + h * 0.78; bar(kit, [m - 0.075, b + 0.05], [m + 0.06, b - 0.05], 0.028, z + 0.08, WHITE); bar(kit, [m - 0.05, b - 0.035], [m + 0.065, b + 0.05], 0.028, z + 0.08, WHITE);
  }
}
function sashes(kit: Kit, a: Spot, b: Spot, y: number, h: number, w: number, gap: number): void { along(kit, a, b, (l) => { const n = Math.floor((l - 1.1 + gap) / (w + gap)), span = n * (w + gap) - gap; for (let i = 0; i < n; i++) sash(kit, -span / 2 + w / 2 + i * (w + gap), y, 0, w, h, true); }); }
function glazedDoor(kit: Kit, x: number): void { kit.box(x - 0.68, x + 0.68, -0.4, 2.42, -0.02, 0.07, WHITE).box(x - 0.76, x + 0.76, 2.42, 2.52, -0.02, 0.14, WHITE).box(x - 0.5, x + 0.5, 0, 2.2, 0.06, 0.1, 0xe4e4de); light(kit, x - 0.36, x + 0.36, 0.95, 2.05, 0.11, 3, 3); kit.box(x - 0.9, x + 0.9, -1.2, -0.02, 0, 1, PAVING); }
/** A square bar in a wall's own plane, from `a` to `b`. */
function bar(kit: Kit, a: Spot, b: Spot, t: number, z: number, colour: number): void { const dx = b[0] - a[0], dy = b[1] - a[1], g = new BoxGeometry(Math.hypot(dx, dy), t, t); g.rotateZ(Math.atan2(dy, dx)); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z); kit.add(g, colour); }
/** The cut edge of an awning, hanging in shallow scallops. */
function valance(kit: Kit, a: number, b: number, y: number, z: number, deep: number): void {
  const n = Math.round((b - a) / 0.3), f: number[][][] = []; for (let i = 0; i < n; i++) { const l = a + ((b - a) * i) / n, r = a + ((b - a) * (i + 1)) / n, d = (r - l) * 0.25, q = [[l, y, z], [l, y - deep * 0.86, z], [l + d, y - deep, z], [r - d, y - deep, z], [r, y - deep * 0.86, z], [r, y, z]]; f.push(q, q.slice().reverse()); } kit.faces(f, CANVAS);
}

/** Panels of white fretwork between posts: a cross in a box either side of a diamond, tied to the rails. */
function fretwork(kit: Kit, a: Spot, b: Spot, y: number, bays: number): void {
  along(kit, a, b, (l) => {
    const w = l / bays, h = 1.02, t = 0.032;
    for (let i = 0; i <= bays; i++) { const x = -l / 2 + w * i; kit.box(x - 0.075, x + 0.075, y - 0.05, y + h + 0.1, -0.075, 0.075, WHITE).box(x - 0.11, x + 0.11, y + h + 0.1, y + h + 0.15, -0.11, 0.11, WHITE); }
    kit.box(-l / 2, l / 2, y + h - 0.03, y + h + 0.03, -0.035, 0.035, WHITE).box(-l / 2, l / 2, y + 0.04, y + 0.09, -0.03, 0.03, WHITE);
    for (let i = 0; i < bays; i++) for (const k of w > 2 ? [0, 1] : [0]) {
      const c = w > 2 ? w / 2 : w, x = -l / 2 + w * i + c * k, p = (s: number, v: number): Spot => [x + c * s, y + 0.065 + (h - 0.065) * v], line = (s: number, v: number, q: number, r: number) => bar(kit, p(s, v), p(q, r), t, 0, WHITE);
      line(0.03, 0, 1, 1); line(0.03, 1, 1, 0); line(0.26, 0.24, 0.26, 0.76); line(0.75, 0.25, 0.75, 0.75); line(0.26, 0.76, 0.75, 0.75); line(0.26, 0.24, 0.75, 0.25); line(0.5, 0.76, 0.5, 1); line(0.5, 0, 0.5, 0.24); if (!k) line(0, 0.5, 0.26, 0.5); if (k || w <= 2) line(0.75, 0.5, 1, 0.5);
    }
  });
}

/** The ballroom: a white conservatory with its corners cut off, on a brick base, under a slope of skylights and a flat roof railed with fretwork. */
function ballroom(kit: Kit): void {
  const shape = (d: number, cut: number, back: number): Spot[] => [[4.2 + d + cut, -40.6 + d], [30.4 - d - cut, -40.6 + d], [30.4 - d, -40.6 + d + cut], [30.4 - d, back], [4.2 + d, back], [4.2 + d, -40.6 + d + cut]];
  const wall = shape(0, 1.75, -16.4), rim = shape(-0.22, 1.85, -16.4), deck = shape(2.3, 0.95, -19), base = 0.3, eave = 3.95, top = 6.15;
  prism(kit, wall, -2, base - 0.1, RED, false, true); prism(kit, inset(wall, -0.05), base - 0.1, base, LINTEL, true, true); prism(kit, inset(wall, 0.12), base, eave, WHITE, false);
  prism(kit, rim, eave - 0.05, eave + 0.05, LEAD); prism(kit, inset(wall, -0.1), eave - 0.16, eave - 0.05, WHITE, false); prism(kit, deck, top - 0.12, top, MEMBRANE); prism(kit, inset(deck, -0.14), top - 0.16, top - 0.02, WHITE);
  prism(kit, oblong(5, 29.6, -16.5, -15), -1, eave, WHITE); for (const [x, z] of [[16.6, -28.2], [16.6, -26.2]]) kit.box(x - 0.55, x + 0.55, top, top + 0.7, z - 0.7, z + 0.7, 0xe3e5e4);
  for (let i = 0; i < 6; i++) {
    const a = wall[(i + 1) % 6], b = wall[i], corner = i === 1 || i === 5, back = i === 3;
    if (!back) along(kit, a, b, (l) => {
      const n = corner ? 1 : Math.round(l / 2.85), w = l / n;
      kit.box(-l / 2, l / 2, 3.42, 3.5, -0.12, 0.03, WHITE).box(-l / 2, l / 2, 2.78, 2.88, -0.12, 0.02, WHITE).box(-l / 2, l / 2, base, base + 0.12, -0.12, 0.03, WHITE);
      for (let k = 0; k < n; k++) {
        const x = -l / 2 + w * (k + 0.5), pair = corner ? 0.86 : 0.95, door = !corner && k === (i === 4 ? n - 2 : i === 2 ? 1 : -1);
        for (const s of [-1, 1]) { const c = x + s * (pair / 2 + 0.07); light(kit, c - pair / 2, c + pair / 2, 2.92, 3.36, -0.08, 3, 1); light(kit, c - pair / 2, c + pair / 2, door ? 0.62 : 0.48, 2.72, -0.08, 3, 4); }
        if (door) hood(kit, x);
        // Boards and battens between one pair and the next, crossed at the height of the lights above.
        for (const e of k ? [x - w / 2] : []) for (const s of [-0.27, -0.13, 0.13, 0.27]) kit.box(e + s - 0.022, e + s + 0.022, base + 0.12, 3.42, -0.12, 0.012, WHITE);
        for (const e of k ? [x - w / 2] : []) kit.box(e - 0.2, e + 0.2, base - 0.95, base - 0.1, 0, 0.06, RED, 'brick');
      }
      for (const s of [-1, 1]) for (const e of [0.06, 0.2]) kit.box(s * (l / 2 - e) - 0.025, s * (l / 2 - e) + 0.025, base, 3.5, -0.12, 0.02, WHITE);
    });
    // The slope: white metal from the gutter up to the deck, with a skylight over every pair of windows.
    const p = [rim[(i + 1) % 6], rim[i], deck[i], deck[(i + 1) % 6]], q = [[...p[0], eave], [...p[1], eave], [...p[2], top - 0.05], [...p[3], top - 0.05]].map(([x, z, y]) => [x, y, z]); kit.faces([q], WHITE); if (back) continue;
    const sub = (u: number[], v: number[]) => [u[0] - v[0], u[1] - v[1], u[2] - v[2]], ex = sub(q[1], q[0]), ey = sub(q[3], q[0]), m = [ex[1] * ey[2] - ex[2] * ey[1], ex[2] * ey[0] - ex[0] * ey[2], ex[0] * ey[1] - ex[1] * ey[0]], len = Math.hypot(...m), d = m.map((c) => c / len);
    const mix = (u: number[], v: number[], s: number) => u.map((c, k) => c + (v[k] - c) * s), up = (u: number[], h: number) => u.map((c, k) => c + d[k] * h);
    // Along the eave, the points below the ends of the deck, so that the bars run square up the slope.
    const far = Math.hypot(...ex), un = ex.map((c) => c / far), foot = (u: number[]) => { const w = sub(u, q[0]), t = w[0] * un[0] + w[1] * un[1] + w[2] * un[2]; return q[0].map((c, k) => c + un[k] * t); };
    const [lo, hi, dl, dh] = corner ? [mix(q[0], q[1], 0.09), mix(q[0], q[1], 0.91), mix(q[3], q[2], 0.05), mix(q[3], q[2], 0.95)] : [foot(q[3]), foot(q[2]), q[3], q[2]], n = corner ? 1 : Math.round(far / 3), panes = corner ? 2 : 4;
    const at = (s: number, v: number, h: number) => up(mix(mix(lo, hi, s), mix(dl, dh, s), v), h), slab = (s0: number, s1: number, v0: number, v1: number, h: number, colour: number, glass = false) => {
      const [a0, b0, c0, d0] = [at(s0, v0, h), at(s1, v0, h), at(s1, v1, h), at(s0, v1, h)], [a1, b1, c1, d1] = [at(s0, v0, 0), at(s1, v0, 0), at(s1, v1, 0), at(s0, v1, 0)]; if (glass) kit.clad([[a0, b0, c0, d0]], colour, 'brick'); else kit.faces([[a0, b0, c0, d0], [a1, b1, b0, a0], [d1, a1, a0, d0], [b1, c1, c0, b0]], colour);
    };
    for (let k = 0; k < n; k++) {
      const s0 = corner ? 0.03 : (k + 0.07) / n, s1 = corner ? 0.97 : (k + 0.93) / n, bar = 0.022 / n; slab(s0, s1, 0.24, 0.94, 0.07, LEAD);
      for (let j = 0; j < panes; j++) { const l = s0 + ((s1 - s0) * j) / panes, r = s0 + ((s1 - s0) * (j + 1)) / panes; panel(kit, [at(l + bar, 0.29, 0.085), at(r - bar, 0.29, 0.085), at(r - bar, 0.92, 0.085), at(l + bar, 0.92, 0.085)]); if (j) slab(l - bar, l + bar, 0.26, 0.93, 0.11, WHITE); }
      slab(s0, s0 + bar, 0.26, 0.93, 0.11, WHITE); slab(s1 - bar, s1, 0.26, 0.93, 0.11, WHITE); slab(s0, s1, 0.24, 0.285, 0.13, LEAD);
    }
  }
  for (const i of [0, 1, 2, 4, 5]) { const a = deck[(i + 1) % 6], b = deck[i]; fretwork(kit, a, b, top, i === 1 || i === 5 ? 1 : Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) / 2.65)); }
  // A low shaken link to the wing on either side, with a balcony on it.
  for (const [x0, x1] of [[1.4, 4.2], [30.4, 33]]) { kit.clad([[[x1, -1, -17.8], [x0, -1, -17.8], [x0, 3.75, -17.8], [x1, 3.75, -17.8]]], SHAKE, 'shingle'); prism(kit, oblong(x0, x1, -18, -15), 3.72, 3.95, WHITE); fretwork(kit, [x1 - 0.1, -17.85], [x0 + 0.1, -17.85], 3.95, 1); along(kit, [x1, -17.8], [x0, -17.8], () => glazedDoor(kit, 0)); }
}
/** Whitened glass lying on a slope. */
function panel(kit: Kit, corners: number[][]): void {
  const g = new PlaneGeometry(1, 1).toNonIndexed(), p = g.getAttribute('position'), [a, b, c, d] = corners; [d, a, c, a, b, c].forEach((v, i) => p.setXYZ(i, v[0], v[1], v[2])); g.computeVertexNormals(); kit.add(g, PANE, 'glass');
}
/** Glazed doors in a wall of the ballroom, under a small white hood with a lamp either side. */
function hood(kit: Kit, x: number): void {
  kit.box(x - 1.02, x + 1.02, 0.02, 0.5, -0.1, 0.02, WHITE).box(x - 0.05, x + 0.05, 0.02, 2.78, -0.1, 0.03, WHITE); for (const s of [-0.1, 0.1]) kit.box(x + s - 0.012, x + s + 0.012, 1, 1.18, 0.02, 0.09, 0xb08d45);
  kit.box(x - 1.4, x + 1.4, 2.86, 2.98, 0, 1.15, WHITE); kit.faces([[[x - 1.4, 2.98, 1.15], [x + 1.4, 2.98, 1.15], [x, 3.6, 1.15]], [[x + 1.4, 2.98, 1.15], [x + 1.4, 2.98, 0], [x, 3.6, 0], [x, 3.6, 1.15]], [[x - 1.4, 2.98, 0], [x - 1.4, 2.98, 1.15], [x, 3.6, 1.15], [x, 3.6, 0]]], WHITE);
  for (const s of [-1.3, 1.3]) { kit.pole(x + s, 1.05, -0.02, 2.86, 0.07, WHITE, 10).box(x + s - 0.09, x + s + 0.09, 2.05, 2.35, 0.02, 0.2, IRON).box(x + s - 0.06, x + s + 0.06, 2.09, 2.3, 0.05, 0.22, 0xf6dfae); }
}

/** The front door: a brick lobby, and the tall green canopy out to the cars with its curtains tied back and the club's name on its gable. */
function door(kit: Kit, group: Group): void {
  wing(kit, 3.6, 7.2, 14.6, 20.2, 17.4, 3.6, 3.6, 5.6, true);
  kit.within(17.4, 0, 7.2, 0, () => {
    kit.box(-1.75, 1.75, -0.6, 3.05, 0, 0.08, WHITE).box(-1.9, 1.9, 3.05, 3.25, 0, 0.18, WHITE); for (const s of [-0.52, 0.52]) { kit.box(s - 0.5, s + 0.5, -0.02, 2.3, 0.06, 0.12, 0x23382c); light(kit, s - 0.33, s + 0.33, 0.85, 2.12, 0.13, 2, 4, 0x23382c); } for (const s of [-1.36, 1.36]) light(kit, s - 0.2, s + 0.2, 0.5, 2.3, 0.1, 1, 4); light(kit, -1.55, 1.55, 2.48, 2.88, 0.1, 6, 1);
    kit.box(-3, 3, -2.5, -0.04, 0, 1.6, PAVING).box(-3, 3, -2.5, -0.2, 1.6, 2, PAVING).box(-3, 3, -2.5, -0.36, 2, 2.4, PAVING);
  });
  const a = 15.2, b = 19.6, m = 17.4, z0 = 7.3, z1 = 14.7, e = 3.25, r = 4.75, low = 2.72, foot = -0.55;
  kit.faces([[[b, e, z1], [b, e, z0], [m, r, z0], [m, r, z1]], [[a, e, z0], [a, e, z1], [m, r, z1], [m, r, z0]], [[a, e, z1], [b, e, z1], [m, r, z1]], [[b, e, z0], [b, e, z1], [m, r - 0.03, z1], [m, r - 0.03, z0]], [[a, e, z1], [a, e, z0], [m, r - 0.03, z0], [m, r - 0.03, z1]], [[b, e, z1 - 0.02], [a, e, z1 - 0.02], [m, r, z1 - 0.02]]], CANVAS);
  valance(kit, a, b, e, z1, e - low); for (const [p, q] of [[[a, z0], [a, z1]], [[b, z1], [b, z0]]] as const) along(kit, p, q, (l) => valance(kit, -l / 2, l / 2, e, 0, e - low));
  for (const x of [a + 0.08, b - 0.08]) for (let z = z0 + 0.5; z < z1 + 0.1; z += 2.25) kit.pole(x, z, -1.2, e, 0.04, 0xd8d6cf, 8);
  // The curtains hang in folds: full at the head, gathered in at the waist.
  for (const [x, z, turn, w] of [[a + 0.42, z1 - 0.06, 0, 0.8], [b - 0.42, z1 - 0.06, 0, 0.8], [a + 0.04, z1 - 0.95, Math.PI / 2, 1.7], [b - 0.04, z1 - 0.95, Math.PI / 2, 1.7]]) kit.within(x, 0, z, turn, () => { const n = Math.round(w / 0.1); for (let i = 0; i < n; i++) kit.pole(-w / 2 + (w * (i + 0.5)) / n, i % 2 ? 0.035 : -0.035, foot, low + 0.1, 0.062, i % 2 ? CANVAS : 0x0a3f2d, 6); });
  const sign = new Mesh(new PlaneGeometry(2.3, 0.575), new MeshStandardMaterial({ map: name(), roughness: 0.85 })); sign.applyMatrix4(kit.spot); sign.translateX(m); sign.translateY(3.6); sign.translateZ(z1 + 0.012); group.add(sign);
}
function name(): CanvasTexture {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const g = c.getContext('2d')!; g.fillStyle = `#${CANVAS.toString(16).padStart(6, '0')}`; g.fillRect(0, 0, 1024, 256); g.fillStyle = '#eef0ea'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '600 104px Georgia, "Times New Roman", serif'; g.fillText('HERITAGE CLUB', 512, 88, 900); g.font = 'italic 400 68px "Snell Roundhand", "Brush Script MT", Georgia, serif'; g.fillText('at Bethpage', 512, 190, 360); g.fillRect(150, 188, 160, 4); g.fillRect(714, 188, 160, 4);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t;
}

/** Everything growing or standing round the house. `ground` is the height of the lie of the land above the floor. */
function garden(kit: Kit, ground: (x: number, z: number) => number): void {
  // The car court: clipped yews and small cones under the windows, and pink begonias along the kerb.
  for (const [x0, x1] of [[2.4, 13.8], [21.2, 32.2]]) { hedge(kit, x0, x1, 5.3, 0.75); begonias(kit, x0 + 0.5, x1 + (x1 < 20 ? 0.4 : 0), 6.5); for (let x = x0 + 1; x < x1; x += 3.05) yew(kit, x, -0.3, 5.5, 0.5, 2); }
  hedge(kit, 45.8, 56, -13.4, 0.8); hedge(kit, 0.2, 3.4, -30, 1.1); for (const x of [0.6, -0.9, -2.3]) yew(kit, -x - 4.2, 0, -19.4, 0.3, 1.1);
  // Black iron tables under green umbrellas: two ranks outside the bar, and the wedding terrace east of the ballroom.
  for (let i = 0; i < 6; i++) { table(kit, -31.4 + i * 2.75, -21.6 + (i < 2 ? 0.7 : 0), true); if (i > 0) table(kit, -22.6 + i * 3.4, -26.6, i % 2 === 0); }
  for (const [x, z] of [[33.8, -32], [34.4, -27.6], [38.8, -22.8], [40.2, -30.6], [36.6, -24.6], [43.2, -24.4], [48.2, -23], [47.6, -18.4], [52.6, -17.8], [43.4, -18.6]]) table(kit, x, z, true);
  // Iron fence along the edge of the terrace, pots of petunias, and a lamp by each way in.
  for (const line of [[[-36, -21.7], [-26.2, -25]], [[-25, -25.9], [-20, -29.7], [-12.4, -30.4]], [[-6, -30.8], [0.8, -31]], [[1.5, -31.2], [2.1, -37.4], [4.1, -37.4]], [[30.5, -38.3], [33.4, -38.4], [40.8, -33], [51.6, -28.2]]] as Spot[][]) for (let i = 0; i + 1 < line.length; i++) fence(kit, line[i], line[i + 1]);
  for (const [x, z] of [[2.3, -21], [2.6, -25.5], [-1.4, -20.1], [-10.9, -20.1], [-18.6, -20.6], [-12.4, -29.8], [-6, -30.2], [32.3, -22], [32.3, -36.4], [46, -20.4]]) pot(kit, x, z);
  for (const [x, z] of [[-12.6, -31.4], [1.5, -34.5], [34.6, -39], [-37.6, -20], [53.4, -26]]) lamp(kit, x, Math.min(0, ground(x, z)), z);
  // Split rails between the garden and the lawn round the putting green, with tall grasses behind them.
  const rail: Spot[] = [[3.4, -43.2], [-5.6, -48.6]], west: Spot[] = [[-15.4, -47.5], [-21, -43], [-26.5, -34.5], [-36, -30], [-43, -27.6]]; rails(kit, rail, ground); rails(kit, west, ground);
  const random = rng(1935); for (const [x, z, s] of [[1.6, -41.2, 1], [-1, -43, 1.1], [-3.2, -44.2, 1.15], [-2.6, -40.6, 1.05], [-2.4, -37.8, 0.95], [-2.7, -35, 1.05], [-15, -42.6, 1], [-16.4, -39.6, 1.2], [-17.2, -36.6, 1.1], [-15.8, -34.2, 1.15], [-18.6, -33.2, 1], [-20.6, -39.4, 0.9], [-24, -29.6, 1], [-28.4, -27.6, 1.1], [-32, -25.8, 1], [36.4, -39.8, 1], [39, -37.4, 1.1]]) grass(kit, x, ground(x, z) - 0.02, z, s, random);
  // The low round wall at the west end.
  const edge = TERRACE.slice(1, 5); for (let i = 0; i < 3; i++) along(kit, edge[i + 1], edge[i], (l) => kit.box(-l / 2 - 0.15, l / 2 + 0.15, -1, 0.55, -0.2, 0.2, RED, 'brick').box(-l / 2 - 0.2, l / 2 + 0.2, 0.55, 0.65, -0.26, 0.26, STONE));
}
function hedge(kit: Kit, x0: number, x1: number, z: number, h: number): void {
  const random = rng(Math.round(x0 * 10 + 900)); kit.box(x0, x1, -1, h - 0.08, z - 0.4, z + 0.4, 0x1b3417);
  for (const x of [x0, x1]) for (let i = 0; i < 26; i++) { const g = new IcosahedronGeometry(0.12 + random() * 0.08, 0); g.translate(x, random() * h, z + (random() - 0.5) * 0.85); kit.add(g, random() < 0.5 ? HEDGE : 0x2f5525); }
  for (let x = x0; x < x1; x += 0.11) { const top = random() < 0.4, g = new IcosahedronGeometry(0.12 + random() * 0.08, 0); g.rotateX(random() * 6); g.translate(x, top ? h - 0.05 : random() * h, z + (top ? (random() - 0.5) * 0.8 : random() < 0.5 ? 0.42 : -0.42)); kit.add(g, random() < 0.5 ? HEDGE : 0x2f5525); }
}
/** A clipped cone of yew. */
function yew(kit: Kit, x: number, y: number, z: number, r: number, h: number): void {
  const random = rng(Math.round(x * 31 + z * 7 + 4000)), g = new ConeGeometry(r * 0.9, h, 9); g.translate(x, y + h / 2, z); kit.add(g, 0x1b3417);
  for (let i = 0; i < 46; i++) { const s = random(), a = random() * 6.283, d = r * 0.92 * (1 - s), b = new IcosahedronGeometry(0.07 + random() * 0.07, 0); b.translate(x + Math.cos(a) * d, y + s * h * 0.97 + 0.03, z + Math.sin(a) * d); kit.add(b, random() < 0.5 ? HEDGE : 0x2f5525); }
}
function begonias(kit: Kit, x0: number, x1: number, z: number): void {
  const random = rng(1936 + Math.round(x0)); kit.box(x0, x1, -1, -0.32, z - 0.5, z + 0.5, 0x3a2a1c);
  for (let x = x0; x < x1; x += 0.1) { const g = new IcosahedronGeometry(0.12 + random() * 0.07, 0), r = random(); g.translate(x, -0.29 + random() * 0.14, z + (random() - 0.5) * 0.9); kit.add(g, r < 0.3 ? 0x2f5a2a : r < 0.68 ? 0xe07a92 : r < 0.86 ? 0xf1c3cb : 0xe8b53c); }
}
/** A black pot spilling over with petunias. */
function pot(kit: Kit, x: number, z: number): void {
  const random = rng(Math.round(x * 13 - z * 29 + 5000)); kit.pole(x, z, -0.05, 0.62, 0.22, 0x2a2522, 12, 0.34); const pink = random() < 0.65;
  for (let i = 0; i < 90; i++) { const a = random() * 6.283, d = Math.sqrt(random()) * 0.52, g = new IcosahedronGeometry(0.035 + random() * 0.04, 0), r = random(); g.rotateX(random() * 6).translate(x + Math.cos(a) * d, 0.96 - d * d * 1.5 + random() * 0.12, z + Math.sin(a) * d); kit.add(g, r < 0.35 ? 0x3c6a2c : pink ? (r < 0.75 ? 0xc93f86 : 0xe58fb8) : 0xf0eef0); }
}
function lamp(kit: Kit, x: number, y: number, z: number): void {
  kit.pole(x, z, y - 0.2, y + 0.5, 0.13, IRON, 10, 0.08).pole(x, z, y + 0.5, y + 3.1, 0.055, IRON, 10, 0.045).pole(x, z, y + 3.1, y + 3.2, 0.12, IRON, 8).pole(x, z, y + 3.2, y + 3.62, 0.12, 0xe9e3d0, 6, 0.19).pole(x, z, y + 3.62, y + 3.84, 0.24, IRON, 6, 0.05).pole(x, z, y + 3.84, y + 3.98, 0.02, IRON, 6);
}
function fence(kit: Kit, a: Spot, b: Spot): void {
  along(kit, a, b, (l) => {
    const n = Math.max(1, Math.round(l / 2)), s = l / n; kit.box(-l / 2, l / 2, 0.98, 1.02, -0.02, 0.02, IRON).box(-l / 2, l / 2, 0.1, 0.135, -0.015, 0.015, IRON); for (let i = 0; i <= n; i++) kit.box(-l / 2 + s * i - 0.03, -l / 2 + s * i + 0.03, -0.3, 1.08, -0.03, 0.03, IRON);
    for (let x = -l / 2 + 0.13; x < l / 2; x += 0.13) kit.box(x - 0.007, x + 0.007, 0.12, 1, -0.007, 0.007, IRON);
  });
}
/** A fence of grey split rails, two between each pair of posts, that follows the ground. */
function rails(kit: Kit, line: Spot[], ground: (x: number, z: number) => number): void {
  const random = rng(61 + line.length);
  for (let i = 0; i + 1 < line.length; i++) along(kit, line[i], line[i + 1], (l) => {
    const n = Math.max(1, Math.round(l / 2.9)), s = l / n, at = (k: number) => ground(line[i][0] + ((line[i + 1][0] - line[i][0]) * k) / n, line[i][1] + ((line[i + 1][1] - line[i][1]) * k) / n);
    for (let k = 0; k <= n; k++) { const x = -l / 2 + s * k, y = at(k); kit.add(new BoxGeometry(0.15, 1.4, 0.13).rotateY(random() * 0.3).translate(x, y + 0.35, 0), OAK); if (k < n) for (const h of [0.42, 0.85]) { const g = new CylinderGeometry(0.055, 0.065, s + 0.1, 5), dy = at(k + 1) - y; g.rotateX(random() * 3).rotateZ(Math.PI / 2 + Math.atan2(dy, s)).translate(x + s / 2, y + dy / 2 + h + (random() - 0.5) * 0.05, 0); kit.add(g, random() < 0.5 ? OAK : 0xa8a094); } }
  });
}
/** Maiden grass: a fountain of thin blades that bend over at the tip. */
function grass(kit: Kit, x: number, y: number, z: number, size: number, random: () => number): void {
  const shades = [0x9db356, 0xb3c069, 0x8aa348]; shades.forEach((colour) => {
    const f: number[][][] = []; for (let i = 0; i < 52; i++) {
      const a = random() * 6.283, h = (0.8 + random() * 0.75) * size, out = (0.12 + random() * 0.6) * size, w = 0.007 + random() * 0.007, r = random() * 0.22, c = Math.cos(a), s = Math.sin(a), at = (d: number, v: number, k: number) => [x + c * d - s * k, y + v, z + s * d + c * k];
      const q = [at(r, 0, -w), at(r + out * 0.4, h * 0.8, -w), at(r + out * 0.4, h * 0.8, w), at(r, 0, w)], t = [at(r + out * 0.4, h * 0.8, -w), at(r + out, h * (0.62 + random() * 0.34), 0), at(r + out * 0.4, h * 0.8, w)]; f.push(q, q.slice().reverse(), t, t.slice().reverse());
    } kit.faces(f, colour);
  });
}
/** A round glass table and four chairs of black iron, under a green umbrella with a hanging edge. */
function table(kit: Kit, x: number, z: number, umbrella: boolean): void {
  if (umbrella) {
    kit.pole(x, z, 0, 2.75, 0.025, 0x8a6a3e, 6).add(new IcosahedronGeometry(0.05, 0).translate(x, 2.74, z), 0xb08d45); const top: number[][][] = [], under: number[][][] = [], at = (i: number, y: number) => [x + Math.cos((i * Math.PI) / 4) * 1.45, y, z + Math.sin((i * Math.PI) / 4) * 1.45];
    for (let i = 0; i < 8; i++) { const cap = [at(i + 1, 2.16), at(i, 2.16), [x, 2.68, z]], hem = [at(i + 1, 2), at(i, 2), at(i, 2.16), at(i + 1, 2.16)]; top.push(cap, hem); under.push(cap.map(([a, b, c]) => [a, b - 0.015, c]).reverse(), hem.slice().reverse()); }
    kit.faces(top, CANVAS).faces(under, 0x0a3b2a);
  }
  kit.pole(x, z, 0.7, 0.72, 0.56, IRON, 14).add(new CylinderGeometry(0.52, 0.52, 0.02, 14).translate(x, 0.73, z), 0x3a4a4c, 'glass'); for (let i = 0; i < 3; i++) { const a = i * 2.094; kit.box(x + Math.cos(a) * 0.36 - 0.018, x + Math.cos(a) * 0.36 + 0.018, 0, 0.7, z + Math.sin(a) * 0.36 - 0.018, z + Math.sin(a) * 0.36 + 0.018, IRON); }
  for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.4; kit.within(x + Math.cos(a) * 0.98, 0, z + Math.sin(a) * 0.98, Math.PI / 2 - a, () => {
    kit.box(-0.23, 0.23, 0.42, 0.45, -0.23, 0.23, IRON).box(-0.23, 0.23, 0.84, 0.875, 0.2, 0.235, IRON); for (const s of [-0.21, 0.21]) kit.box(s - 0.014, s + 0.014, 0, 0.875, 0.2, 0.23, IRON).box(s - 0.014, s + 0.014, 0, 0.66, -0.22, -0.19, IRON).box(s - 0.016, s + 0.016, 0.64, 0.665, -0.22, 0.23, IRON); for (const s of [-0.1, 0, 0.1]) kit.box(s - 0.01, s + 0.01, 0.45, 0.85, 0.205, 0.22, IRON);
  }); }
}
