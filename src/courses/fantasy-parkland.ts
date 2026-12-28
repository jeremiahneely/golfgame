import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, Group, IcosahedronGeometry, ImageLoader, Mesh, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, type Texture,
} from 'three';
import { noise, swell } from '../course/coast';
import type { Course } from '../course/course';
import { smoothstep } from '../course/shapes';
import { rng } from '../physics/types';
import { createBulkheads } from '../render/bulkhead';
import { BRIDGES } from './augusta';
import { GLASS, Kit } from './kit';
import { along, area, bar, light, oblong, prism, ring, table, type Spot } from './plan';

/**
 * The landmarks of an island that does not exist, each from the hole it belongs to at home: Winged Foot's clubhouse behind the last green,
 * on its mapped outline and with roofs as high as the lidar found them; Augusta's Hogan and Nelson bridges; Kawana's lighthouse;
 * Sunningdale's halfway hut; and the rock in the pond at Banff. The sea cliffs are invented. Stone, windows and trim follow photographs.
 */
export function build(course: Course): Group {
  const kit = new Kit(), group = new Group(), face = rockFace();
  clubhouse(kit, course); barn(kit, course); range(kit, course); hut(kit, course); bridges(kit, course); lighthouse(kit, course); plaque(kit, course);
  group.add(kit.build(), createBulkheads(course), ...cliffs(course, face), boulders(course), mountain(course, face));
  return group;
}

const STONE = 0xe2e6ee, PALE = 0xd8cfbb, SLATE = 0x6d7274, OAK = 0x4a3a2c, PLASTER = 0xd9cfb8, LEAD = 0x5d6163, NAVY = 0x1c2230, CLOTH = 0xf0efe9;
/** Rubble walls: the kit's stone, laid level along each face. */
const masonry = (kit: Kit, faces: number[][][], colour = STONE): Kit => kit.clad(faces, colour, 'stone' as 'brick');

/** Walls round an outline, whose corners go round as seen on a map with z down. */
function walls(kit: Kit, outline: readonly Spot[], y0: number, y1: number, colour = STONE): void {
  const turned = outline.reduce((s, a, i) => { const b = outline[(i + 1) % outline.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) > 0, o = turned ? outline : outline.slice().reverse();
  masonry(kit, o.map((a, i) => { const b = o[(i + 1) % o.length]; return [[a[0], y0, a[1]], [a[0], y1, a[1]], [b[0], y1, b[1]], [b[0], y0, b[1]]]; }), colour);
}

/** A bank of leaded casements between stone mullions, on a wall that faces +z. */
function casements(kit: Kit, x: number, y: number, z: number, lights: number, h: number, wide = 0.62): void {
  const w = lights * wide, l = x - w / 2;
  kit.box(l - 0.16, l + w + 0.16, y - 0.2, y + h + 0.2, z - 0.05, z + 0.07, PALE).box(l - 0.24, l + w + 0.24, y - 0.26, y - 0.12, z - 0.05, z + 0.15, PALE);
  for (let i = 0; i < lights; i++) light(kit, l + i * wide + 0.07, l + (i + 1) * wide - 0.07, y, y + h, z + 0.075, 3, Math.max(3, Math.round(h / 0.32)), 0x2c2f30);
}

interface Wing { x: number; z: number; turn?: number; l: number; d: number; eave: number; ridge: number; sides?: [boolean, boolean]; ends?: [boolean, boolean]; dormers?: number; timber?: boolean; floors?: number; foot?: number }
/** One range of the house: stone walls, a steep slate roof along x, and end gables that stand up through it under a stone coping. */
function wing(kit: Kit, { x, z, turn = 0, l, d, eave, ridge, sides = [true, true], ends = [true, true], dormers = 0, timber = false, floors = 2, foot = 3 }: Wing): void {
  kit.within(x, 0, z, turn, () => {
    const L = l / 2, D = d / 2, over = 0.38, drop = (over * (ridge - eave)) / D, e = eave - drop, rise = ridge - eave;
    walls(kit, oblong(-L, L, -D, D), -foot, eave);
    kit.clad([[[-L, e, D + over], [L, e, D + over], [L, ridge, 0], [-L, ridge, 0]], [[L, e, -D - over], [-L, e, -D - over], [-L, ridge, 0], [L, ridge, 0]]], SLATE, 'shingle');
    kit.box(-L, L, e - 0.16, e + 0.02, D + over - 0.12, D + over + 0.04, LEAD).box(-L, L, e - 0.16, e + 0.02, -D - over - 0.04, -D - over + 0.12, LEAD).box(-L, L, ridge - 0.04, ridge + 0.09, -0.13, 0.13, LEAD);
    [-1, 1].forEach((s, i) => {
      if (!ends[i]) return;
      kit.within(0, 0, 0, (s * Math.PI) / 2, () => {
        const up = 0.42, a = D + 0.05, inner = L - 0.4, outer = L + 0.06;
        const gable = [[-a, eave - 0.2], [a, eave - 0.2], [a, eave + up], [0, ridge + up], [-a, eave + up]];
        masonry(kit, [gable.map(([u, v]) => [u, v, outer]), gable.map(([u, v]) => [u, v, inner]).reverse()]);
        for (const [p, q] of [[gable[2], gable[3]], [gable[3], gable[4]]]) kit.faces([[[p[0], p[1], outer + 0.08], [p[0], p[1], inner - 0.06], [q[0], q[1], inner - 0.06], [q[0], q[1], outer + 0.08]], [[p[0], p[1] - 0.18, outer + 0.08], [p[0], p[1], outer + 0.08], [q[0], q[1], outer + 0.08], [q[0], q[1] - 0.18, outer + 0.08]]], PALE);
        kit.box(-0.2, 0.2, ridge + up - 0.1, ridge + up + 0.45, inner, outer + 0.1, PALE);
        if (timber) {
          // Plaster and oak above the eaves.
          const t = 0.85, w = D * t, top = eave + 0.25 + rise * t * 0.98; kit.faces([[[-w, eave + 0.25, outer + 0.03], [w, eave + 0.25, outer + 0.03], [0, top, outer + 0.03]]], PLASTER);
          for (let k = -4; k <= 4; k++) { const u = (k * w) / 5, v = eave + 0.25 + (top - eave - 0.25) * (1 - Math.abs(k) / 5); if (v - eave > 0.5) kit.box(u - 0.09, u + 0.09, eave + 0.25, v - 0.05, outer + 0.02, outer + 0.09, OAK); }
          for (const v of [0, 0.4]) kit.box(-w * (1 - v), w * (1 - v), eave + 0.2 + rise * t * v, eave + 0.42 + rise * t * v, outer + 0.02, outer + 0.11, OAK);
          for (const k of [-1, 1]) bar(kit, [k * w, eave + 0.25], [0, top], 0.2, outer + 0.07, OAK);
        } else casements(kit, 0, eave + rise * 0.22, outer, 2, 1.25);
        const n = d > 9 ? [-d * 0.24, d * 0.24] : [0]; for (const u of n) { casements(kit, u, 0.9, outer, d > 9 ? 4 : 3, 1.75); if (floors > 1) casements(kit, u, 3.75, outer, 3, 1.35); }
      });
    });
    [0, 1].forEach((i) => {
      if (!sides[i]) return;
      kit.within(0, 0, 0, i * Math.PI, () => {
        const n = Math.max(1, Math.round(l / 4.6)), gap = l / n; for (let k = 0; k < n; k++) { const u = -L + gap * (k + 0.5); casements(kit, u, 0.9, D, 4, 1.75); if (floors > 1 && eave > 5.6) casements(kit, u, 3.75, D, 3, 1.35); }
        for (let k = 0; k < dormers; k++) {
          const u = -L + (l * (k + 0.5)) / dormers, w = 2.1, base = eave + rise * 0.16, z0 = D * (1 - 0.16) + 0.1, peak = base + 2.55;
          const back = (y: number) => D * (1 - (y - eave) / rise), y1 = base + 1.45;
          masonry(kit, [[[u - w / 2, base - 0.5, z0], [u + w / 2, base - 0.5, z0], [u + w / 2, y1, z0], [u, peak, z0], [u - w / 2, y1, z0]]]);
          kit.faces([[[u + w / 2, base - 0.5, z0], [u + w / 2, base - 0.5, back(base) - 0.6], [u + w / 2, y1, back(y1) - 0.1], [u + w / 2, y1, z0]], [[u - w / 2, base - 0.5, back(base) - 0.6], [u - w / 2, base - 0.5, z0], [u - w / 2, y1, z0], [u - w / 2, y1, back(y1) - 0.1]]], LEAD);
          kit.clad([[[u + w / 2 + 0.2, y1 - 0.2, z0 + 0.2], [u + w / 2 + 0.2, y1 - 0.2, back(y1)], [u, peak + 0.1, back(peak) - 0.1], [u, peak + 0.1, z0 + 0.2]], [[u - w / 2 - 0.2, y1 - 0.2, back(y1)], [u - w / 2 - 0.2, y1 - 0.2, z0 + 0.2], [u, peak + 0.1, z0 + 0.2], [u, peak + 0.1, back(peak) - 0.1]]], SLATE, 'shingle');
          casements(kit, u, base + 0.1, z0, 2, 1.1, 0.6);
        }
      });
    });
  });
}

/** A tall stack of flues on a stone shaft. */
function chimney(kit: Kit, x: number, z: number, y0: number, y1: number, w = 1.7, d = 1.1): void {
  walls(kit, oblong(x - w / 2, x + w / 2, z - d / 2, z + d / 2), y0, y1 - 1.1);
  kit.box(x - w / 2 - 0.12, x + w / 2 + 0.12, y1 - 1.1, y1 - 0.92, z - d / 2 - 0.12, z + d / 2 + 0.12, PALE);
  const n = Math.max(2, Math.round(w / 0.8)); for (let i = 0; i < n; i++) { const u = x - w / 2 + ((i + 0.5) * w) / n; kit.pole(u, z, y1 - 0.95, y1 - 0.1, 0.3, 0x8a5a44, 8, 0.27).pole(u, z, y1 - 0.16, y1, 0.36, 0x8a5a44, 8); }
}

/** A flat-roofed range with a balustrade: glazed bays between stone piers. */
function pavilion(kit: Kit, outline: Spot[], h: number, bays: boolean): void {
  walls(kit, outline, -3, h - 0.35); prism(kit, outline, h - 0.35, h - 0.1, PALE); prism(kit, outline.map(([x, z]): Spot => [x, z]), h - 0.1, h, LEAD);
  const round = area(outline) > 0 ? outline.slice().reverse() : outline;
  round.forEach((a, i) => {
    const b = round[(i + 1) % round.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 3) return;
    along(kit, a, b, () => { kit.box(-l / 2 - 0.1, l / 2 + 0.1, h - 0.55, h - 0.38, -0.2, 0.16, PALE); const n = Math.max(1, Math.floor(l / 3.1)); for (let k = 0; k < n; k++) casements(kit, -l / 2 + (l * (k + 0.5)) / n, bays ? 0.45 : 0.9, 0, bays ? 4 : 3, bays ? h - 1.6 : h - 2.2); });
  });
}

/** Where the clubhouse stands: x and z of a spot in its middle, and how its long walls lie. Its plan is given in metres from there. */
const HOUSE = { x: -53, z: -176, turn: (-15.5 * Math.PI) / 180 };
function clubhouse(kit: Kit, course: Course): void {
  const floor = course.data.buildings[0].base + 0.35; kit.at(HOUSE.x, floor, HOUSE.z, HOUSE.turn);
  // Ridges and eaves are the lidar's: the long spine north to south, the cross wing over the grill room, and the tall range at the north end.
  wing(kit, { x: 0.5, z: 0.5, turn: Math.PI / 2, l: 33, d: 11.5, eave: 6.3, ridge: 12.3, sides: [true, true], ends: [true, true], dormers: 3 });
  wing(kit, { x: -1.2, z: 0, l: 32.6, d: 9.8, eave: 5.9, ridge: 11.7, dormers: 2, timber: true });
  wing(kit, { x: -3.6, z: -30, turn: Math.PI / 2, l: 30, d: 10.4, eave: 6, ridge: 11.8, ends: [false, false], dormers: 4 });
  wing(kit, { x: 0, z: -48.6, l: 29.4, d: 12.9, eave: 6.8, ridge: 13.6, dormers: 3 });
  wing(kit, { x: 0.6, z: 20, turn: Math.PI / 2, l: 14, d: 7, eave: 3.2, ridge: 6.2, floors: 1, ends: [false, false] });
  wing(kit, { x: -0.6, z: -57.6, turn: Math.PI / 2, l: 6, d: 5.6, eave: 3.4, ridge: 6.4, floors: 1, sides: [false, false], ends: [true, false], timber: true });
  pavilion(kit, oblong(-27, -14.4, -55.2, -42.2), 5, true); pavilion(kit, oblong(-18.1, -8, -42.2, -32), 4.6, true);
  pavilion(kit, oblong(-17.1, -6.5, -7.2, -14.3).map(([x, z]): Spot => [x, z]).reverse(), 3.6, false);
  pavilion(kit, oblong(-8.1, 5.75, 27.7, 46.3), 3.9, false); pavilion(kit, ring(16.2, -47.6, 3.4, 8), 4.4, true);
  for (const [x, z, y, w] of [[-3.6, -17, 16, 2.4], [-3.6, -33, 16.2, 2.4], [0.5, 15.2, 15.8, 1.9], [12.2, -48.6, 16.6, 2.2], [-14.2, -2.4, 14.6, 1.7], [11.2, 2.2, 14.8, 1.7], [-7, -48.6, 16.2, 2]] as const) chimney(kit, x, z, 5, y, w);
  awning(kit);
  // Doors: the arched porch on the drive, and one onto the terrace.
  for (const [x, z, turn] of [[17, 1.2, Math.PI / 2], [-17.6, 1.2, -Math.PI / 2]] as const) kit.within(x, 0, z, turn, () => { kit.box(-1.25, 1.25, -0.4, 2.95, -0.3, 0.32, PALE).box(-0.85, 0.85, 0, 2.5, 0.25, 0.36, OAK).box(-0.03, 0.03, 0, 2.5, 0.3, 0.4, 0x2a2018); for (let i = 0; i < 3; i++) kit.box(-1.7, 1.7, -2, -0.1 - i * 0.15, 0.3, 1.0 + i * 0.4, PALE); });
}

/** The black and white canopy over the terrace, which is what players see behind the flag as they come up the 18th. */
function awning(kit: Kit): void {
  const x0 = -27.4, x1 = -9.2, z0 = -31.6, z1 = -10.8, high = 5.2, low = 3.1, n = 20, step = (z1 - z0) / n;
  prism(kit, oblong(x0 - 2.6, x1, z0 - 0.6, z1 + 2.4), -3, 0.02, 0xb8ab97);
  for (let i = 0; i < n; i++) {
    const a = z0 + i * step, b = a + step, c = i % 2 ? CLOTH : NAVY, sag = (z: number) => 0.12 * Math.sin(((z - z0) / (z1 - z0)) * Math.PI * 5) ** 2;
    kit.faces([[[x0, low - sag(b), b], [x1, high, b], [x1, high, a], [x0, low - sag(a), a]], [[x0, low - sag(a) - 0.04, a], [x1, high - 0.04, a], [x1, high - 0.04, b], [x0, low - sag(b) - 0.04, b]], [[x0, low - 0.55, a], [x0, low - 0.55, b], [x0, low - sag(b), b], [x0, low - sag(a), a]]], c);
  }
  for (let i = 0; i <= 5; i++) { const z = z0 + ((z1 - z0) * i) / 5; kit.pole(x0 + 0.1, z, 0, low, 0.06, 0x2a2d30, 8); }
  for (let i = 0; i < 3; i++) for (let j = 0; j < 5; j++) table(kit, x0 + 3.2 + i * 5, z0 + 2.4 + j * 4.1, 0xf0efe9);
  // A low wall along the lawn, with a bed of flowers against it.
  for (const [a, b] of [[z0 - 0.6, -23], [-19.5, z1 + 2.4]]) { walls(kit, oblong(x0 - 2.8, x0 - 2.4, a, b), -3, 0.55); kit.box(x0 - 2.9, x0 - 2.3, 0.55, 0.65, a, b, PALE); for (let z = a + 0.3; z < b - 0.3; z += 0.42) { const g = new IcosahedronGeometry(0.26 + 0.06 * Math.sin(z * 9), 0); g.translate(x0 - 3.2, 0.05, z); kit.add(g, [0x3d5c2a, 0xc2506a, 0xe9c14e, 0x3d5c2a][Math.abs(Math.round(z * 7.3)) % 4]); } }
}

/** The longest side of a hidden building of the course file, so that a roof can be laid along it. */
function plot(course: Course, i: number): { x: number; z: number; turn: number; l: number; d: number; floor: number } {
  const o = course.data.buildings[i].outline as Spot[], [a, b, c] = o, p = Math.hypot(b[0] - a[0], b[1] - a[1]), q = Math.hypot(c[0] - b[0], c[1] - b[1]), [u, v] = p > q ? [a, b] : [b, c];
  let floor = -Infinity; for (const [x, z] of o) floor = Math.max(floor, course.height(x, z));
  return { x: o.reduce((s, k) => s + k[0], 0) / o.length, z: o.reduce((s, k) => s + k[1], 0) / o.length, turn: Math.atan2(-(v[1] - u[1]), v[0] - u[0]), l: Math.max(p, q), d: Math.min(p, q), floor };
}

/** The cart barn south of the house. */
function barn(kit: Kit, course: Course): void {
  const { x, z, turn, l, d, floor } = plot(course, 5); kit.at(x, floor + 0.05, z, turn); wing(kit, { x: 0, z: 0, l, d, eave: 2.7, ridge: 5.1, floors: 1, sides: [false, true], timber: true });
  for (let i = 0; i < 4; i++) { const u = -l / 2 + (l * (i + 0.5)) / 4; kit.box(u - 1.7, u + 1.7, 0, 2.35, d / 2 - 0.05, d / 2 + 0.08, OAK); for (const v of [-0.85, 0, 0.85]) kit.box(u + v - 0.02, u + v + 0.02, 0.05, 2.3, d / 2 + 0.07, d / 2 + 0.11, 0x2f241a); }
}

/** The long shelter behind the practice tee, a slate roof on oak posts. Its bend follows Augusta's. */
function range(kit: Kit, course: Course): void {
  const o = course.data.buildings.filter((b) => b.kind === 'shed'); if (!o.length) return;
  for (const b of o) {
    const i = course.data.buildings.indexOf(b), { x, z, turn, l, d, floor } = plot(course, i), D = d / 2; kit.at(x, floor + 0.05, z, turn);
    kit.clad([[[-l / 2, 2.7, D + 0.5], [l / 2, 2.7, D + 0.5], [l / 2, 4.3, 0], [-l / 2, 4.3, 0]], [[l / 2, 2.7, -D - 0.5], [-l / 2, 2.7, -D - 0.5], [-l / 2, 4.3, 0], [l / 2, 4.3, 0]]], SLATE, 'shingle');
    kit.faces([[[l / 2, 2.62, D + 0.5], [-l / 2, 2.62, D + 0.5], [-l / 2, 4.2, 0], [l / 2, 4.2, 0]], [[-l / 2, 2.62, -D - 0.5], [l / 2, 2.62, -D - 0.5], [l / 2, 4.2, 0], [-l / 2, 4.2, 0]]], 0x8a7355);
    walls(kit, oblong(-l / 2, l / 2, -D, -D + 0.35), -2, 2.7); prism(kit, oblong(-l / 2, l / 2, -D, D), -2, 0.02, 0xb8ab97);
    for (let k = 0; k <= Math.round(l / 3.4); k++) { const u = -l / 2 + 0.15 + (k * (l - 0.3)) / Math.round(l / 3.4); kit.box(u - 0.1, u + 0.1, 0, 2.7, D - 0.25, D - 0.05, OAK); }
  }
}

/** Sunningdale's halfway hut: dark boards and a low hipped roof among the pines behind the green. */
function hut(kit: Kit, course: Course): void {
  const { x, z, turn, l, d, floor } = plot(course, 7), D = d / 2, L = l / 2; kit.at(x, floor + 0.05, z, turn);
  kit.box(-L, L, -2, 0.02, -D - 0.3, D + 0.3, 0x9a8f7e).box(-L, L, 0, 2.5, -D, D, 0x5d3a26); for (let y = 0.25; y < 2.5; y += 0.25) kit.box(-L - 0.02, L + 0.02, y, y + 0.03, -D - 0.02, D + 0.02, 0x3f2718);
  kit.hip(l + 1.6, d + 1.6, 2.45, 4.1, l * 0.45, 0.1, 0x5a4a40);
  for (const s of [0, Math.PI]) kit.within(0, 0, 0, s, () => { for (const u of [-L * 0.55, L * 0.55]) { kit.box(u - 0.85, u + 0.85, 0.95, 2.1, D, D + 0.05, 0xefe9d8).box(u - 0.77, u + 0.77, 1.02, 2.03, D + 0.02, D + 0.07, GLASS, 'glass'); } });
}

/** Hogan's and Nelson's bridges, in the stone that src/courses/augusta.ts gives them, fitted to the decks a golfer walks on. */
function bridges(kit: Kit, course: Course): void {
  course.data.decks.forEach((deck, i) => {
    const b = BRIDGES[i], l = deck.line, mid = l[(l.length - 1) / 2], from = deck.top[0], to = deck.top[deck.top.length - 1], ends = (from + to) / 2, water = course.waterLevel(mid[0], mid[1]);
    kit.at(mid[0], ends, mid[1], Math.atan2(-(l[l.length - 1][1] - l[0][1]), l[l.length - 1][0] - l[0][0])).bridge(b.length, b.width, b.rise, water > -900 ? Math.max(0.3, ends - water - 0.1) : 1, b.arches, b.kerb, b.path, to - from);
  });
}

/** Kawana's white lighthouse, 13 m tall, above the sea beyond the 10th green. */
function lighthouse(kit: Kit, course: Course): void {
  const b = course.data.buildings[8], x = b.outline.reduce((s, p) => s + p[0], 0) / b.outline.length, z = b.outline.reduce((s, p) => s + p[1], 0) / b.outline.length, white = 0xf3f0e5;
  let y = -Infinity; for (const p of b.outline) y = Math.max(y, course.height(p[0], p[1])); kit.at(x, y - 0.1, z, 0);
  const drum = (low: number, high: number, y0: number, y1: number, colour = white, glass = false) => { const g = new CylinderGeometry(high, low, y1 - y0, 24); g.translate(0, (y0 + y1) / 2, 0); kit.add(g, colour, glass ? 'glass' : 'matte'); };
  drum(1.9, 1.8, -2, 0.4); drum(1.5, 1.4, 0.4, 1); drum(1.15, 0.8, 1, 10); drum(0.8, 1.55, 10, 10.7); drum(1.65, 1.65, 10.7, 10.95); drum(1.02, 1.02, 10.95, 12.4, 0x6c838d, true); drum(1.16, 0.95, 12.4, 12.65); drum(1, 0.16, 12.65, 13.1); drum(0.05, 0.05, 13.1, 13.7, 0x242c30);
  for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6, c = Math.cos(a), s = Math.sin(a); kit.pole(c * 1.03, s * 1.03, 10.95, 12.4, 0.045, 0x242c30, 5).pole(c * 1.55, s * 1.55, 10.95, 11.7, 0.03, white, 5); }
  for (const h of [11.33, 11.68]) { const g = new CylinderGeometry(1.57, 1.57, 0.05, 24, 1, true); g.translate(0, h, 0); kit.add(g, white); }
  kit.box(-0.42, 0.42, 1, 2.9, 0.95, 1.2, 0x42565c); for (const h of [4.6, 7.4]) kit.box(-0.2, 0.2, h, h + 0.7, 0.8, 1.02 - h * 0.008, GLASS, 'glass');
}

/** The plate in the fairway of Merion's last hole, where a one-iron was struck in 1950. */
function plaque(kit: Kit, course: Course): void {
  const h = course.holes[5], bends = course.data.holes[5].line, bend = bends[bends.length - 1], a = { x: bend[0], z: bend[1] }, l = Math.hypot(h.centre.x - a.x, h.centre.z - a.z), k = 195 / l, x = h.centre.x + (a.x - h.centre.x) * k, z = h.centre.z + (a.z - h.centre.z) * k;
  kit.at(x, course.height(x, z), z, 0).box(-0.3, 0.3, -0.05, 0.012, -0.22, 0.22, 0x8b8f91).box(-0.26, 0.26, 0, 0.018, -0.18, 0.18, 0x7a6238);
}

/** The big stone that stands in the water at Banff, and smaller ones along the edge. By eye from photographs. */
function boulders(course: Course): Mesh {
  const h = course.holes[2], random = rng(404), pos: number[] = [], rgb: number[] = [], pond = course.data.water.map((w) => w.outline).find((o) => o.some(([x, z]) => Math.hypot(x - h.centre.x, z - h.centre.z) < 40))!, c = new Color();
  const stone = (x: number, z: number, y: number, r: number, detail: number) => {
    const g = new IcosahedronGeometry(1, detail).toNonIndexed(), p = g.getAttribute('position'), sx = r * (0.9 + random() * 0.5), sy = r * (0.6 + random() * 0.3), sz = r * (0.8 + random() * 0.4), seed = random() * 90;
    for (let i = 0; i < p.count; i++) { const [a, b, d] = [p.getX(i), p.getY(i), p.getZ(i)], k = 0.78 + 0.42 * noise(a * 1.7 + seed, b * 1.7, d * 1.7) + 0.12 * noise(a * 5 + seed, b * 5, d * 5); pos.push(x + a * sx * k, y + b * sy * k, z + d * sz * k); c.setHSL(0.09, 0.05, 0.42 + 0.1 * noise(a * 3 + seed, b * 6, d * 3), SRGBColorSpace); if (b * sy < 0.12) c.multiplyScalar(0.6); rgb.push(c.r, c.g, c.b); }
    g.dispose();
  };
  if (pond) {
    const level = course.data.water.find((w) => w.outline === pond)!.level, near = pond.reduce((m, p) => (Math.hypot(p[0] - h.centre.x, p[1] - h.centre.z) < Math.hypot(m[0] - h.centre.x, m[1] - h.centre.z) ? p : m)), mx = pond.reduce((s, p) => s + p[0], 0) / pond.length, mz = pond.reduce((s, p) => s + p[1], 0) / pond.length, far = Math.hypot(mx - near[0], mz - near[1]);
    const at = (m: number): [number, number] => [near[0] + ((mx - near[0]) * m) / far, near[1] + ((mz - near[1]) * m) / far], [bx, bz] = at(13); stone(bx, bz, level + 0.25, 2.1, 3);
    for (let i = 0; i < pond.length; i += 1) { if (random() < 0.45) continue; const p = pond[i]; stone(p[0] + random() - 0.5, p[1] + random() - 0.5, level + 0.02, 0.22 + 0.5 * random() ** 3, 1); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(rgb), 3)); g.computeVertexNormals();
  const m = new Mesh(g, new MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true })); m.castShadow = m.receiveShadow = true; return m;
}

interface Face { map: Texture; normalMap: Texture }
/**
 * The engine's rock picture holds slopes in red and green and shade in blue. This draws the shade and the slopes apart,
 * so that an ordinary material can wear them, on either renderer.
 */
function rockFace(): Face {
  const size = 512, made = [0, 1].map(() => { const c = document.createElement('canvas'); c.width = c.height = size; const t = new CanvasTexture(c); t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 4; return { c, t }; }), [a, b] = made;
  const flat = b.c.getContext('2d')!, tone = a.c.getContext('2d')!; flat.fillStyle = '#8080ff'; flat.fillRect(0, 0, size, size); tone.fillStyle = '#999'; tone.fillRect(0, 0, size, size); a.t.colorSpace = SRGBColorSpace;
  new ImageLoader().load(`${import.meta.env.BASE_URL}assets/rock-broad.webp`, (image) => {
    tone.drawImage(image, 0, 0, size, size); const shade = tone.getImageData(0, 0, size, size), slope = new ImageData(size, size), s = shade.data, n = slope.data;
    for (let i = 0; i < s.length; i += 4) { n[i] = s[i]; n[i + 1] = s[i + 1]; n[i + 2] = 215; n[i + 3] = 255; const v = Math.min(255, 40 + s[i + 2] * 1.05); s[i] = s[i + 1] = s[i + 2] = v; s[i + 3] = 255; }
    tone.putImageData(shade, 0, 0); flat.putImageData(slope, 0, 0); a.t.needsUpdate = b.t.needsUpdate = true;
  });
  return { map: a.t, normalMap: b.t };
}
/**
 * Rock over the steep ground beside the sea, pushed out into ribs and back into gullies, in tiles so that what is out of view costs nothing.
 * The ball meets the ground beneath. It sits a little outside that ground everywhere, so that nothing of the rock can hide a ball at the top.
 */
function cliffs(course: Course, face: Face): Mesh[] {
  const sea = course.data.sea!, h = course.heights, STEP = 2.4, TILE = 160, g = { x: 0, y: 0, z: 0 }, steep = (x: number, z: number) => { course.groundGradient(x, z, g); return Math.hypot(g.x, g.z); };
  const nx = Math.floor(((h.nx - 1) * h.cell - 8) / STEP), nz = Math.floor(((h.nz - 1) * h.cell - 8) / STEP), x0 = h.minX + 4, z0 = h.minZ + 4, rock = new Uint8Array(nx * nz);
  // Rock wherever it is steep and the sea is near.
  const near = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (course.ground(x0 + i * STEP, z0 + j * STEP) < sea + 0.3) for (let b = Math.max(0, j - 20); b <= Math.min(nz - 1, j + 20); b += 4) for (let a = Math.max(0, i - 20); a <= Math.min(nx - 1, i + 20); a += 4) near[b * nx + a] = 1;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { if (!near[(j & ~3) * nx + (i & ~3)] && !near[Math.min(nz - 1, (j & ~3) + 4) * nx + (i & ~3)]) continue; const x = x0 + i * STEP, z = z0 + j * STEP, y = course.ground(x, z); if (y > sea - 2 && y < sea + 90 && steep(x, z) > 0.62) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const k = (j + b) * nx + i + a; if (k >= 0 && k < rock.length) rock[k] = 1; } }
  const tiles = new Map<number, { pos: number[]; rgb: number[]; uv: number[]; index: number[]; seen: Map<number, number> }>(), c = new Color(), dark = new Color('#4d4a45'), pale = new Color('#a59a86'), rust = new Color('#8a7358'), weed = new Color('#2f332b'), grass = new Color('#5d6b36');
  const vertex = (t: { pos: number[]; rgb: number[]; uv: number[]; seen: Map<number, number> }, i: number, j: number, side: number): number => {
    const k = (j * (nx + 1) + i) * 2 + side, had = t.seen.get(k); if (had !== undefined) return had;
    const x = x0 + i * STEP, z = z0 + j * STEP, y = course.ground(x, z), s = steep(x, z), l = Math.hypot(1, s), up = smoothstep(0.55, 1.2, s), rib = 1.7 * swell(x / 9, y / 36, z / 9) + 0.9 * swell(x / 3.6 + 40, y / 12, z / 3.6), push = up * (0.35 + Math.max(-0.2, rib) + 0.5 * noise(x / 1.7, y / 2.2, z / 1.7)) - 0.55 * smoothstep(0.75, 0.5, s) + 0.1;
    t.pos.push(x - (g.x / l) * push, y + push / l, z - (g.z / l) * push); t.uv.push(((side ? z : x) + 9 * noise(x / 31, y / 26, z / 31) + 4 * noise(x / 11, y / 9, z / 11)) / 21, (y + 13 * noise(x / 44 + 5, y / 60, z / 44) + 3 * noise(x / 13, 4, z / 13)) / 21);
    const above = y - sea, bed = 0.5 + 0.5 * Math.sin(above * 0.55 + 2.2 * noise(x / 30, 1, z / 30) * 4); c.copy(dark).lerp(pale, 0.25 + 0.55 * bed * noise(x / 6, y / 3, z / 6) + 0.25 * up).lerp(rust, 0.35 * smoothstep(0.45, 0.75, noise(x / 14, y / 9, z / 14)));
    c.lerp(weed, 0.8 * smoothstep(2.6, 0.4, above)).lerp(grass, 0.85 * smoothstep(1.0, 0.62, s) * smoothstep(5, 12, above)).multiplyScalar(0.72 + 0.4 * smoothstep(-1.2, 1.2, rib)); t.rgb.push(c.r, c.g, c.b);
    const n = t.pos.length / 3 - 1; t.seen.set(k, n); return n;
  };
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    if (!rock[j * nx + i]) continue; const key = Math.floor((i * STEP) / TILE) * 4096 + Math.floor((j * STEP) / TILE); let t = tiles.get(key); if (!t) tiles.set(key, t = { pos: [], rgb: [], uv: [], index: [], seen: new Map() });
    steep(x0 + (i + 0.5) * STEP, z0 + (j + 0.5) * STEP); const side = Math.abs(g.x) > Math.abs(g.z) ? 1 : 0, a = vertex(t, i, j, side), b = vertex(t, i + 1, j, side), d = vertex(t, i, j + 1, side), e = vertex(t, i + 1, j + 1, side); if ((i + j) & 1) t.index.push(a, d, b, b, d, e); else t.index.push(a, e, b, a, d, e);
  }
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.96, ...face }); material.color.setScalar(1.7);
  return [...tiles.values()].map((t) => {
    const m = new BufferGeometry(); m.setAttribute('position', new BufferAttribute(new Float32Array(t.pos), 3)); m.setAttribute('color', new BufferAttribute(new Float32Array(t.rgb), 3)); m.setAttribute('uv', new BufferAttribute(new Float32Array(t.uv), 2)); m.setIndex(t.index); m.computeVertexNormals();
    const mesh = new Mesh(m, material); mesh.receiveShadow = true; mesh.castShadow = true; mesh.matrixAutoUpdate = false; return mesh;
  });
}

/** The crest of the mountain behind the 3rd: x, z and height above the sea. Its shape is made up, with Banff's Mount Rundle in mind. */
const CREST = [[-120, 1330, 40], [120, 1240, 150], [330, 1190, 330], [500, 1290, 520], [650, 1480, 830], [790, 1660, 690], [980, 1880, 760], [1270, 2060, 940], [1600, 2180, 800], [2050, 2330, 640], [2700, 2480, 260]];
/** Tilted beds of grey limestone over spruce woods: steep toward the course, and a long slope behind. */
function mountain(course: Course, face: Face): Mesh {
  const STEP = 17, X0 = -480, Z0 = 700, nx = 210, nz = 130, base = course.data.sea!, pos = new Float32Array(nx * nz * 3), rgb = new Float32Array(nx * nz * 3), uv = new Float32Array(nx * nz * 2), up = new Float32Array(nx * nz), index: number[] = [];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = X0 + i * STEP, z = Z0 + j * STEP; let best = -60;
    for (let k = 0; k < CREST.length - 1; k++) {
      const [ax, az, ah] = CREST[k], [bx, bz, bh] = CREST[k + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), px = x - ax - dx * t, pz = z - az - dz * t, d = Math.hypot(px, pz), front = px * dz - pz * dx > 0;
      const top = ah + (bh - ah) * t + 70 * (noise(x / 95, 2, z / 95) - 0.5) + 34 * (noise(x / 38, 3, z / 38) - 0.5), wide = (front ? 0.62 : 0.95) * (top + 120), fall = d / wide;
      best = Math.max(best, top - (top + 60) * (front ? fall ** 0.82 : fall ** 0.95));
    }
    const rock = smoothstep(180, 420, best), gully = 1 - Math.abs(noise(x / 120 + 7, 1, z / 120) - 0.5) * 2, fine = 1 - Math.abs(noise(x / 46, 5, z / 46) - 0.5) * 2, bed = best / 46 + (x - z) / 210; let y = best - (best > 40 ? 62 * gully ** 3 * smoothstep(60, 300, best) + 24 * fine ** 2 * rock : 0);
    y += rock * 9 * Math.sin(bed * 6.283); up[j * nx + i] = y; pos.set([x, base + y, z], (j * nx + i) * 3); uv.set([(x - z * 0.8 + 150 * noise(x / 210, 6, z / 210)) / 470, (y * 0.9 + 0.45 * (x + z) + 170 * noise(x / 260, 7, z / 260)) / 470], (j * nx + i) * 2);
  }
  const c = new Color(), stone = new Color('#8b8b88'), shade = new Color('#5f6163'), scree = new Color('#a09a8d'), wood = new Color('#1f3322'), wood2 = new Color('#30472b'), snow = new Color('#eef1f4');
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const n = j * nx + i, x = X0 + i * STEP, z = Z0 + j * STEP, y = up[n], gx = (up[j * nx + Math.min(nx - 1, i + 1)] - up[j * nx + Math.max(0, i - 1)]) / (2 * STEP), gz = (up[Math.min(nz - 1, j + 1) * nx + i] - up[Math.max(0, j - 1) * nx + i]) / (2 * STEP), s = Math.hypot(gx, gz), m = noise(x / 60, 8, z / 60), bed = Math.sin((y / 46 + (x - z) / 210) * 6.283);
    c.copy(shade).lerp(stone, 0.35 + 0.35 * bed + 0.4 * m).lerp(scree, smoothstep(0.95, 0.6, s) * 0.7); c.lerp(snow, smoothstep(560, 800, y + 160 * (m - 0.5)) * smoothstep(1.35, 0.75, s + 0.25 * bed) * 0.85);
    const trees = smoothstep(430, 250, y + 190 * (m - 0.5)) * smoothstep(1.7, 1.15, s); c.lerp(wood.clone().lerp(wood2, noise(x / 30, 9, z / 30)), trees); rgb.set([c.r, c.g, c.b], n * 3);
    if (i < nx - 1 && j < nz - 1 && Math.max(y, up[n + 1], up[n + nx], up[n + nx + 1]) > -20) { if ((i + j) & 1) index.push(n, n + nx, n + 1, n + 1, n + nx, n + nx + 1); else index.push(n, n + nx + 1, n + 1, n, n + nx, n + nx + 1); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('color', new BufferAttribute(rgb, 3)); g.setAttribute('uv', new BufferAttribute(uv, 2)); g.setIndex(index); g.computeVertexNormals();
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 1, ...face }); material.color.setScalar(1.8); material.normalScale.setScalar(1.6); const m = new Mesh(g, material); m.matrixAutoUpdate = false; m.name = 'mountain'; return m;
}
