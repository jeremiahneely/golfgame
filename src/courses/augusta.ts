import {
  BufferGeometry, CanvasTexture, CircleGeometry, ConeGeometry, DoubleSide, ExtrudeGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, Shape, ShapeGeometry, SRGBColorSpace,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Course } from '../course/course';
import { BLACK, BRICK, Kit, LAWN, ROOF, SHUTTER, WHITE } from './kit';

/** Turns a map bearing, in degrees counter-clockwise from east, into the angle a front along it needs. */
const along = (degrees: number) => (degrees * Math.PI) / 180;

/**
 * Augusta National's landmarks, on their mapped footprints: the 1854 clubhouse, the cabins, the stone bridges, the hand-operated
 * scoreboards, the oak's umbrellas and the circle at the end of Magnolia Lane. Heights come from the lidar survey and the clubhouse's
 * proportions from its National Register nomination. Butler Cabin and the main scoreboard follow photographs; windows, colours and
 * trim elsewhere are drawn from descriptions.
 */
export function build(course: Course): Group {
  const kit = new Kit(), group = new Group();
  /** Stands a building on the highest ground under it. `x` east and `n` north of the course's origin. */
  const stand = (x: number, n: number, w: number, d: number, degrees: number): number => {
    const c = Math.cos(along(degrees)), s = Math.sin(along(degrees)); let top = -Infinity, low = Infinity;
    for (const u of [-0.5, 0, 0.5]) for (const v of [-0.5, 0, 0.5]) { const h = course.height(x + u * w * c + v * d * s, -(n + u * w * s - v * d * c)); top = Math.max(top, h); low = Math.min(low, h); }
    const floor = low + Math.min(1.5, top - low);
    kit.at(x, floor + 0.12, -n, along(degrees)); return floor;
  };
  const footing = (w: number, d: number) => kit.box(-w / 2, w / 2, -4, 0.12, -d / 2, d / 2, 0xb9b4a8);

  clubhouse(kit, stand, footing);
  butler(kit, course);
  for (const c of CABINS) { stand(c.x, c.n, c.w, c.d, c.turn); footing(c.w, c.d); cottage(kit, c); }
  bridges(kit, course);
  terrace(kit, course); tower(kit, course);
  group.add(kit.build(), ...scoreboards(course), ...circle(course));
  return group;
}

type Stand = (x: number, n: number, w: number, d: number, degrees: number) => number;

/** The old indigo plantation house, with twenty square pillars round two floors of gallery, and its two low wings. */
function clubhouse(kit: Kit, stand: Stand, footing: (w: number, d: number) => void): void {
  stand(286, 207.3, 22, 22, -32); footing(22.4, 22.4);
  const W = 15.4, D = 16.4, G = 21.4, UP = 3.75, TOP = 6.75;
  kit.box(-W / 2, W / 2, 0, TOP, -D / 2, D / 2);
  kit.box(-G / 2, G / 2, UP - 0.35, UP, -G / 2, G / 2).box(-G / 2 - 0.25, G / 2 + 0.25, TOP - 0.1, TOP + 0.35, -G / 2 - 0.25, G / 2 + 0.25);
  kit.around(G, G, (w, z) => {
    for (let i = 0; i < 5; i++) {
      const x = -w / 2 + 0.3 + (i * (w - 0.6)) / 5;
      kit.box(x - 0.21, x + 0.21, 0, TOP - 0.1, z - 0.51, z - 0.09).box(x - 0.29, x + 0.29, 0, 0.2, z - 0.59, z - 0.01).box(x - 0.29, x + 0.29, TOP - 0.35, TOP - 0.1, z - 0.59, z - 0.01);
    }
    // A white balustrade round the upper gallery.
    kit.box(-w / 2, w / 2, UP + 0.92, UP + 1.0, z - 0.36, z - 0.24).box(-w / 2, w / 2, UP + 0.12, UP + 0.18, z - 0.34, z - 0.26);
    for (let x = -w / 2 + 0.3; x < w / 2; x += 0.21) kit.box(x - 0.02, x + 0.02, UP + 0.15, UP + 0.95, z - 0.32, z - 0.28);
  });
  kit.around(W, D, (w, z, side) => {
    for (let i = -2; i <= 2; i++) {
      const x = (i * w) / 5.4, door = i === 0 && side % 2 === 0;
      kit.window(x, door ? 0.05 : 0.55, z, door ? 1.7 : 1.05, door ? 2.7 : 2.1, true, door ? [4, 4] : [2, 4]).window(x, UP + (i % 2 ? 0.6 : 0.08), z, 1.0, i % 2 ? 1.6 : 2.15, true, [2, 4]);
    }
  });
  kit.hip(G + 0.9, G + 0.9, TOP + 0.35, TOP + 2.9, 3.6, 3.6);
  // The Crow's Nest: an eleven-foot cupola with a pair of windows on each side.
  kit.box(-1.68, 1.68, TOP + 2.4, TOP + 4.55, -1.68, 1.68).hip(4.1, 4.1, TOP + 4.5, TOP + 5.5).pole(0, 0, TOP + 5.4, TOP + 6.6, 0.03, 0x777777);
  kit.around(3.36, 3.36, (_w, z) => { for (const x of [-0.62, 0.62]) kit.window(x, TOP + 3.15, z, 0.85, 1.1, false, [3, 4]); for (const x of [-1.38, 1.38]) kit.box(x - 0.16, x + 0.16, TOP + 3.1, TOP + 4.3, z, z + 0.05, SHUTTER); });
  for (const x of [-3.4, 3.4]) kit.box(x - 0.45, x + 0.45, TOP + 1, TOP + 4.2, -0.6, 0.6, BRICK).box(x - 0.55, x + 0.55, TOP + 4.05, TOP + 4.25, -0.7, 0.7, BRICK);

  const wing = (x: number, n: number, w: number, d: number, degrees: number, dormers: number, porch: boolean) => {
    stand(x, n, w, d, degrees); footing(w + (porch ? 0 : 0), d);
    const eave = 3.3, ridge = 6.4, inner = porch ? d - 2.6 : d, back = -d / 2;
    kit.within(0, 0, back + inner / 2, 0, () => {
      kit.box(-w / 2, w / 2, 0, eave, -inner / 2, inner / 2).gable(w, inner, eave, ridge);
      for (let i = 0; i < Math.round(w / 3.4); i++) {
        const p = -w / 2 + 1.7 + i * ((w - 3.4) / Math.max(1, Math.round(w / 3.4) - 1));
        kit.window(p, 0.6, inner / 2, 1.05, 1.9); kit.within(0, 0, 0, Math.PI, () => kit.window(p, 0.8, inner / 2, 1.0, 1.6));
      }
      for (let i = 0; i < dormers; i++) for (const turn of [0, Math.PI]) kit.within(0, 0, 0, turn, () => dormer(kit, -w / 2 + ((i + 0.5) * w) / dormers, inner, eave, ridge));
      for (const e of [-1, 1]) kit.within(0, 0, 0, (e * Math.PI) / 2, () => kit.window(0, 4.0, w / 2, 1, 1.2));
    });
    if (!porch) return;
    kit.faces([[[-w / 2 - 0.3, 2.75, d / 2 + 0.3], [w / 2 + 0.3, 2.75, d / 2 + 0.3], [w / 2 + 0.3, 3.5, d / 2 - 2.7], [-w / 2 - 0.3, 3.5, d / 2 - 2.7]]], ROOF);
    kit.box(-w / 2, w / 2, 2.55, 2.75, d / 2 - 0.35, d / 2 - 0.1);
    for (let i = 0; i <= Math.round(w / 3.2); i++) { const p = -w / 2 + 0.2 + (i * (w - 0.4)) / Math.round(w / 3.2); kit.box(p - 0.11, p + 0.11, 0, 2.6, d / 2 - 0.34, d / 2 - 0.12); }
  };
  wing(252, 227, 40, 15, -32, 6, true); wing(316, 193.5, 44, 13, -32, 6, true); wing(345, 206, 30, 24, 58, 4, false); wing(328, 206, 18, 12, -32, 2, false);
}

function dormer(kit: Kit, x: number, depth: number, eave: number, ridge: number, roof = ROOF): void {
  const z = depth / 2 - 1.3, base = eave + ((ridge - eave) * 1.3) / (depth / 2);
  kit.within(x, 0, z, 0, () => {
    kit.box(-0.75, 0.75, base - 0.3, base + 1.25, -1.6, 0).window(0, base + 0.12, 0, 0.8, 1.0, false);
    kit.within(0, 0, -0.9, Math.PI / 2, () => kit.gable(2.2, 1.5, base + 1.25, base + 1.95, 0.18, roof));
  });
}

/** A clipped length of hedge: a box with its faces broken into small leafy facets, light and dark. */
function hedge(kit: Kit, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): void {
  const wave = (x: number, y: number, z: number) => Math.sin(x * 31.7 + y * 17.3 + z * 23.9) * Math.sin(x * 11.3 - y * 37.1 + z * 13.7);
  const tones: number[][][][] = [[], [], []], step = 0.1, push = 0.05;
  const sheet = (w: number, h: number, at: (u: number, v: number) => number[]) => {
    const nu = Math.ceil(w / step), nv = Math.ceil(h / step);
    const point = (i: number, j: number) => { const [x, y, z] = at((i / nu) * w, (j / nv) * h), k = wave(x, y, z) * push; return [x + k, y + wave(y, z, x) * push, z + wave(z, x, y) * push]; };
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = point(i, j), b = point(i + 1, j), c = point(i + 1, j + 1), d = point(i, j + 1), t = Math.abs(Math.round(wave(a[2], a[0], a[1]) * 40)) % 3;
      tones[t].push([a, b, c]); tones[(t + j) % 3].push([a, c, d]);
    }
  };
  sheet(x1 - x0, y1 - y0, (u, v) => [x0 + u, y0 + v, z1]); sheet(x1 - x0, z1 - z0, (u, v) => [x0 + u, y1, z1 - v]);
  sheet(z1 - z0, y1 - y0, (u, v) => [x1, y0 + v, z1 - u]); sheet(z1 - z0, y1 - y0, (u, v) => [x0, y0 + v, z0 + u]);
  [0x182709, 0x22350f, 0x2f4416].forEach((c, i) => kit.faces(tones[i], c));
}

/**
 * Butler Cabin, where the winner gets the jacket: white painted brick with black shutters under dark shingles, a wing stepping forward
 * at each end, and between them the lantern-lit door, one dormer, a broad chimney and a bay window.
 */
function butler(kit: Kit, course: Course): void {
  const X = 384.5, N = 170, turn = along(-69), W = 22, D = 13, EAVE = 3.1, RIDGE = 7.4, SLATE = 0x25272b, STEP = 0x9a6b55;
  const ground = (x: number, z: number) => course.height(X + x * Math.cos(turn) + z * Math.sin(turn), -N - x * Math.sin(turn) + z * Math.cos(turn));
  // The front lawn is level with the door; the land falls away behind.
  let lawn = -Infinity; for (let x = -W / 2; x <= W / 2; x += 2) lawn = Math.max(lawn, ground(x, D / 2 + 0.5));
  const floor = lawn + 0.5, front = D / 2 - 1.2, door = -2.2;
  kit.shutter = BLACK; kit.at(X, floor, -N, turn);
  kit.box(-W / 2, W / 2, -5, 0, -D / 2, front).box(-W / 2, W / 2, 0, EAVE, -D / 2, front);
  kit.within(0, 0, (front - D / 2) / 2, 0, () => {
    const d = front + D / 2; kit.gable(W, d, EAVE, RIDGE, 0.45, SLATE);
    dormer(kit, door, d, EAVE, RIDGE, SLATE);
    kit.within(0, 0, 0, Math.PI, () => { for (const x of [-6, 0, 6]) dormer(kit, x, d, EAVE, RIDGE, SLATE); for (let x = -9; x <= 9; x += 3) kit.window(x, 0.8, d / 2, 1.0, 1.6, true, [2, 4]); });
    for (const e of [-1, 1]) kit.within(0, 0, 0, (e * Math.PI) / 2, () => { for (const x of [-3, 0.6]) kit.window(x, 0.8, W / 2, 1, 1.6, true, [2, 4]); kit.window(0, EAVE + 1, W / 2, 0.9, 1.3); });
    kit.box(0.7, 2.7, EAVE, RIDGE + 1.0, 0.5, 1.7).box(0.6, 2.8, RIDGE + 1.0, RIDGE + 1.22, 0.4, 1.8, BLACK).box(0.8, 2.6, RIDGE + 1.22, RIDGE + 1.42, 0.6, 1.6, BLACK);
  });
  // End wings, a step forward of the middle, under the same slope carried down.
  for (const [x0, x1] of [[-W / 2, -5.2], [5.2, W / 2]]) {
    const pitch = (RIDGE - EAVE) / ((front + D / 2) / 2), low = EAVE - pitch * 0.45, z = D / 2;
    kit.box(x0, x1, -5, low, front - 0.1, z).faces([
      [[x0 - 0.35, low - 0.15, z + 0.3], [x1 + 0.35, low - 0.15, z + 0.3], [x1 + 0.35, EAVE + 0.75, front - 1.1], [x0 - 0.35, EAVE + 0.75, front - 1.1]],
    ], SLATE).box(x0 - 0.35, x1 + 0.35, low - 0.3, low - 0.14, z + 0.18, z + 0.32);
    kit.window((x0 + x1) / 2, 0.7, z, 1.25, 1.55, true, [3, 4]);
  }
  // The doorway: panelled leaves set back between white pilasters under a cornice.
  kit.box(door - 0.8, door + 0.8, 0, 2.35, front, front + 0.02, 0xcfcdc4).window(door + 0.32, 0.75, front + 0.02, 0.62, 1.45, false, [2, 3]).window(door - 0.5, 0.75, front + 0.02, 0.36, 1.45, false, [1, 4]);
  for (const e of [-1, 1]) {
    kit.box(door + e * 0.98 - 0.19, door + e * 0.98 + 0.19, -0.1, 2.4, front, front + 0.26);
    const l = door + e * 1.6; kit.box(l - 0.1, l + 0.1, 1.72, 2.12, front + 0.1, front + 0.3, BLACK).box(l - 0.03, l + 0.03, 1.55, 2.28, front, front + 0.2, BLACK);
    for (const z of [1.3, 2.25]) kit.pole(door + e * 1.15, front + z, -0.9, z > 2 ? 0.45 : 0.9, 0.02, BLACK, 6);
    kit.faces([[[door + e * 1.15 - 0.02, 0.9, front + 1.3], [door + e * 1.15 + 0.02, 0.9, front + 1.3], [door + e * 1.15 + 0.02, 0.45, front + 2.25], [door + e * 1.15 - 0.02, 0.45, front + 2.25]].reverse()], BLACK);
  }
  kit.box(door - 1.25, door + 1.25, 2.38, 2.66, front, front + 0.32).box(door - 1.38, door + 1.38, 2.66, 2.76, front, front + 0.42);
  for (let i = 0; i < 3; i++) kit.box(door - 1.3, door + 1.3, -1.5, -0.02 - i * 0.16, front + (i ? 1.0 + i * 0.35 : 0), front + 1.35 + i * 0.35, STEP);
  // Bay window with its own small roof.
  kit.within(2.6, 0, front, 0, () => {
    kit.box(-0.95, 0.95, 0.45, 2.55, -0.1, 0.5).window(0, 0.72, 0.5, 1.4, 1.6, false, [5, 5]).hip(2.3, 1.4, 2.55, 2.95, 1.5, 0.2, SLATE);
    for (const e of [-1, 1]) kit.within(0, 0, 0, (e * Math.PI) / 2, () => kit.window(e * -0.25, 0.72, 0.95, 0.36, 1.6, false, [1, 5]));
  });
  // Clipped hedges, low by the steps and tall along the wings.
  for (const [x0, x1, top] of [[-10.8, -4.4, 0.95], [5.0, 13, 1.25], [-0.4, 4.4, 0.6]]) for (let x = x0; x < x1 - 0.1; x += 0.8) {
    const z = D / 2 + 1.1 - (top < 0.8 ? 0.8 : 0), g = Math.min(ground(x + 0.4, z) - floor, 0), up = top + g + 0.35 + Math.sin(x * 5.1) * 0.04;
    hedge(kit, x, Math.min(x + 0.82, x1), g - 0.6, up, z - 0.5, z + 0.5);
  }
  kit.shutter = SHUTTER;
}

interface Cabin { x: number; n: number; w: number; d: number; turn: number; eave: number; ridge: number; portico?: 'columns' | 'porch'; dormers?: number }
/** Mapped cabins. `turn` is the bearing of the long side, chosen so that the front looks the way its path does. */
const CABINS: Cabin[] = [
  // Eisenhower Cabin: a pediment on four square columns, looking out over the 10th tee.
  { x: 350, n: 118.4, w: 26, d: 10, turn: -99.3, eave: 4.1, ridge: 8.3, portico: 'columns', dormers: 4 },
  { x: 217.5, n: 243, w: 26, d: 17, turn: -31.2, eave: 3.2, ridge: 6.6, portico: 'porch', dormers: 4 },
  { x: 197, n: 259.8, w: 27.5, d: 13.5, turn: -121.2, eave: 3.3, ridge: 6.8, dormers: 3 },
  { x: 363.5, n: 65.5, w: 16, d: 11.9, turn: -104.4, eave: 3.2, ridge: 7.3, portico: 'porch', dormers: 2 },
  { x: 298.3, n: 65.7, w: 17.5, d: 8, turn: 77.1, eave: 3, ridge: 5.6, portico: 'porch', dormers: 2 },
  { x: 292.6, n: 32.8, w: 18, d: 13, turn: 98.3, eave: 3, ridge: 6, portico: 'porch', dormers: 2 },
  { x: 295.1, n: 3.3, w: 19, d: 15, turn: 108.3, eave: 3.2, ridge: 6.6, portico: 'columns', dormers: 2 },
  { x: 364.5, n: 28.5, w: 15, d: 13, turn: -104.5, eave: 3.4, ridge: 7.6, portico: 'porch', dormers: 2 },
  { x: 363.8, n: 0.8, w: 21, d: 14, turn: -129.7, eave: 3.8, ridge: 8.6, portico: 'columns', dormers: 2 },
  { x: 328.3, n: -12.7, w: 35.5, d: 13.5, turn: 185.7, eave: 4.6, ridge: 9.4, portico: 'porch', dormers: 5 },
  { x: 309.5, n: -185.9, w: 24, d: 18, turn: -75.1, eave: 3.6, ridge: 8, portico: 'columns', dormers: 2 },
  { x: 307, n: -150.8, w: 24, d: 19, turn: -106.2, eave: 3.6, ridge: 8, portico: 'porch', dormers: 3 },
  { x: 323.7, n: -122.8, w: 22.5, d: 18, turn: -48, eave: 3.6, ridge: 7.6, portico: 'porch', dormers: 2 },
];

function cottage(kit: Kit, { w, d, eave, ridge, portico, dormers = 0 }: Cabin): void {
  const body = portico === 'porch' ? d - 2.2 : d, back = -d / 2;
  kit.within(0, 0, back + body / 2, 0, () => {
    kit.box(-w / 2, w / 2, 0, eave, -body / 2, body / 2).gable(w, body, eave, ridge);
    const n = Math.max(2, Math.round(w / 3.3) | 1);
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + ((i + 0.5) * w) / n, mid = i === (n - 1) / 2;
      if (mid) kit.box(x - 0.55, x + 0.55, 0, 2.25, body / 2, body / 2 + 0.05, SHUTTER).window(x, 2.35, body / 2, 1.1, 0.35, false, [4, 1]); else kit.window(x, 0.8, body / 2, 1.0, 1.65);
      kit.within(0, 0, 0, Math.PI, () => kit.window(x, 0.8, body / 2, 1.0, 1.65));
    }
    for (const e of [-1, 1]) kit.within(0, 0, 0, (e * Math.PI) / 2, () => { for (const x of [-body / 4, body / 4]) kit.window(x, 0.8, w / 2, 1, 1.65); kit.window(0, eave + 0.5, w / 2, 0.9, 1.3); });
    for (let i = 0; i < dormers; i++) for (const turn of [0, Math.PI]) if (portico !== 'columns' || turn || Math.abs((i + 0.5) / dormers - 0.5) > 0.2) kit.within(0, 0, 0, turn, () => dormer(kit, -w / 2 + ((i + 0.5) * w) / dormers, body, eave, ridge));
    for (const x of [-w / 2 + 0.7, w / 2 - 0.7]) kit.box(x - 0.45, x + 0.45, eave, ridge + 1.1, -0.35, 0.35).box(x - 0.52, x + 0.52, ridge + 0.95, ridge + 1.15, -0.42, 0.42, 0x6b6a66);
  });
  if (portico === 'porch') {
    kit.faces([[[-w / 2 - 0.3, 2.6, d / 2 + 0.35], [w / 2 + 0.3, 2.6, d / 2 + 0.35], [w / 2 + 0.3, 3.15, d / 2 - 2.3], [-w / 2 - 0.3, 3.15, d / 2 - 2.3]]], ROOF);
    const n = Math.round(w / 3); kit.box(-w / 2, w / 2, 2.4, 2.6, d / 2 - 0.3, d / 2 - 0.08);
    for (let i = 0; i <= n; i++) { const x = -w / 2 + 0.15 + (i * (w - 0.3)) / n; kit.box(x - 0.1, x + 0.1, 0, 2.45, d / 2 - 0.29, d / 2 - 0.09); }
  } else if (portico === 'columns') {
    const p = Math.min(8, w * 0.42), z = d / 2 + 2.4;
    kit.box(-p / 2, p / 2, -4, 0.12, d / 2, z, 0xb9b4a8).box(-p / 2 - 0.1, p / 2 + 0.1, eave - 0.45, eave, d / 2 - 0.1, z);
    for (let i = 0; i < 4; i++) { const x = -p / 2 + 0.25 + (i * (p - 0.5)) / 3; kit.box(x - 0.2, x + 0.2, 0, eave - 0.45, z - 0.45, z - 0.05); }
    kit.within(0, 0, z - 3.2, -Math.PI / 2, () => kit.gable(6.4, p, eave, eave + p * 0.27, 0.3));
  }
}

/** Mapped bridges. Hogan and Nelson cross Rae's Creek, Sarazen the pond on 15, and two small ones the tributary at the 13th green. */
export const BRIDGES = [
  { name: 'Hogan', x: 2.5, n: -692.5, length: 24.7, width: 3.4, dir: -82.7, rise: 0.85, arches: 3, kerb: 0.16, path: 0x4f7a35 },
  { name: 'Nelson', x: -98.5, n: -707.1, length: 20, width: 2.8, dir: -66.2, rise: 0.75, arches: 2, kerb: 0.5, path: 0x4f7a35 },
  { name: 'Sarazen', x: -259, n: -269.4, length: 15.3, width: 2.4, dir: 144.4, rise: 0.28, arches: 3, kerb: 0.1, path: 0x9a948a },
  { name: 'Thirteenth, near', x: -238.5, n: -461.3, length: 7, width: 2.6, dir: 35.8, rise: 0.35, arches: 1, kerb: 0.18, path: 0x4f7a35 },
  { name: 'Thirteenth, far', x: -274.8, n: -404.4, length: 7.4, width: 2.6, dir: 57.9, rise: 0.35, arches: 1, kerb: 0.18, path: 0x4f7a35 },
];
function bridges(kit: Kit, course: Course): void {
  for (const b of BRIDGES) {
    // The course data holds the walkable decks, so the stonework is fitted to them.
    const deck = course.data.decks.find((d) => { const m = d.line[(d.line.length - 1) / 2]; return Math.hypot(m[0] - b.x, m[1] + b.n) < 1; }); if (!deck) continue;
    const from = deck.top[0], to = deck.top[deck.top.length - 1], ends = (from + to) / 2, water = course.waterLevel(b.x, -b.n);
    kit.at(b.x, ends, -b.n, along(b.dir)).bridge(b.length, b.width, b.rise, water > -900 ? Math.max(0.3, ends - water - 0.1) : 1, b.arches, b.kerb, b.path, to - from);
  }
}

/** The green camera platform on a single post behind the 12th green. */
function tower(kit: Kit, course: Course): void {
  const x = -57, n = -747, H = 2.9;
  kit.at(x, course.height(x, -n), -n, along(170)).pole(0, 0, -1, H, 0.16, GREEN, 12).box(-1.5, 1.5, H, H + 0.32, -1.1, 1.1, GREEN);
  for (const u of [-1.45, 0, 1.45]) for (const v of [-1.05, 1.05]) kit.box(u - 0.03, u + 0.03, H + 0.3, H + 1.3, v - 0.03, v + 0.03, GREEN);
  for (const y of [H + 0.8, H + 1.27]) { for (const v of [-1.05, 1.05]) kit.box(-1.48, 1.48, y - 0.025, y + 0.025, v - 0.025, v + 0.025, GREEN); for (const u of [-1.45, 1.45]) kit.box(u - 0.025, u + 0.025, y - 0.025, y + 0.025, -1.08, 1.08, GREEN); }
  kit.pole(0.2, 0.2, H + 0.3, H + 1.35, 0.05, BLACK, 8).box(-0.05, 0.45, H + 1.35, H + 1.75, -0.2, 0.75, BLACK);
}

/** Green and white umbrellas on the lawn under the big oak. */
function terrace(kit: Kit, course: Course): void {
  for (let i = 0; i < 11; i++) {
    const t = i / 10, x = 262 + 24 * t + (i % 2) * 3.4, n = 190 - 14 * t - (i % 2) * 4.2;
    kit.at(x, course.height(x, -n), -n, i);
    kit.pole(0, 0, 0, 2.55, 0.03, 0xdddddd, 6).pole(0, 0, 0.7, 0.75, 0.6, WHITE, 16);
    for (let k = 0; k < 8; k++) { const g = new ConeGeometry(1.55, 0.6, 1, 1, true, (k * Math.PI) / 4, Math.PI / 4); g.translate(0, 2.45, 0); kit.add(g, k % 2 ? WHITE : 0x1d5a38); }
    for (let k = 0; k < 4; k++) kit.within(0, 0, 0, (k * Math.PI) / 2, () => { kit.box(-0.23, 0.23, 0.42, 0.47, 0.85, 1.3); kit.box(-0.23, 0.23, 0.47, 0.95, 1.27, 1.31); for (const u of [-0.2, 0.2]) for (const v of [0.88, 1.27]) kit.box(u - 0.015, u + 0.015, 0, 0.45, v - 0.015, v + 0.015); });
  }
}

/** Where the scoreboards stand on the map, and the bearing each one faces. */
const MAIN = { x: 145, n: 264, facing: 130 };
const BOARDS: [x: number, n: number, facing: number][] = [
  [-123, 285, 40], [-318, 23, 50], [205, 34, 20], [-270, -186, 20], [-270, -186, 200], [-399, -255, 250], [-4, -191, 310], [241, -286, 240], [85, -651, 350],
];
/** Invented names: no real player is shown. */
const FIELD = ['HOLLOWAY', 'BRANNICK', 'OKEDARA', 'LINDQVIST', 'TARRANT', 'MOSELEY', 'VANCE', 'ESTRADA', 'KIRWAN', 'ABERNETHY'];

const PAR = [4, 5, 4, 3, 4, 3, 4, 5, 4, 4, 4, 3, 5, 4, 5, 3, 4, 4], GREEN = 0x1d5a38;

function boardFace(): CanvasTexture {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 560;
  const g = c.getContext('2d')!, rows = 8, top = 104, left = 250, w = (c.width - left - 14) / 18, h = (c.height - top - 60) / rows;
  g.fillStyle = '#f3f2ea'; g.fillRect(0, 0, c.width, c.height); g.strokeStyle = '#1d4a30'; g.lineWidth = 12; g.strokeRect(6, 6, c.width - 12, c.height - 12);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#1d4a30'; g.font = '700 54px Georgia, serif'; g.fillText('L E A D E R S', c.width / 2, 44);
  g.font = '600 22px Arial'; g.textAlign = 'left'; g.fillText('HOLE', 24, 88); g.fillText('PAR', 24, top + 18);
  g.textAlign = 'center';
  PAR.forEach((p, i) => { g.fillText(String(i + 1), left + (i + 0.5) * w, 88); g.fillText(String(p), left + (i + 0.5) * w, top + 18); });
  g.lineWidth = 2; g.strokeStyle = '#1b1b1b';
  for (let r = 0; r <= rows; r++) { g.beginPath(); g.moveTo(14, top + 40 + r * h); g.lineTo(c.width - 14, top + 40 + r * h); g.stroke(); }
  for (let i = 0; i <= 18; i++) { g.beginPath(); g.moveTo(left + i * w, 74); g.lineTo(left + i * w, top + 40 + rows * h); g.stroke(); }
  for (let r = 0; r < rows; r++) {
    const y = top + 40 + (r + 0.5) * h; let score = 9 - r;
    g.textAlign = 'left'; g.font = `700 ${h * 0.6}px Arial`; g.fillStyle = '#151515'; g.fillText(FIELD[r], 24, y); g.textAlign = 'center';
    for (let i = 0; i < 18 - (r % 4) * 2; i++) {
      const roll = (r * 7 + i * 11 + ((r * i) % 5) * 3) % 13; score += roll < 3 ? 1 : roll > 10 ? -1 : 0;
      g.fillStyle = score > 0 ? '#c22026' : '#17643a'; g.fillText(String(Math.abs(score)), left + (i + 0.5) * w, y);
    }
  }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t;
}

/** Size of the main board in metres: its width, and its height at the ends and in the middle of the arch. */
const WIDE = 20, END = 4.3, PEAK = 5.4;
const arch = (x: number) => END + (PEAK - END) * (1 - (x / (WIDE / 2)) ** 2);

/** The big board by the first fairway: five white panels either side of a green one, under an arched heading. */
function mainFace(): CanvasTexture {
  const k = 128, c = document.createElement('canvas'); c.width = WIDE * k; c.height = Math.ceil(PEAK * k);
  const g = c.getContext('2d')!, y = (m: number) => c.height - m * k, ink = '#1d5a38', red = '#b3262b', blue = '#2b6fa8';
  g.fillStyle = ink; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#f3f2ec'; g.beginPath(); g.moveTo(0, y(3.72));
  for (let i = 0; i <= 40; i++) g.lineTo((i / 40) * c.width, y(arch((i / 40 - 0.5) * WIDE) - 0.05));
  g.lineTo(c.width, y(3.72)); g.quadraticCurveTo(c.width / 2, y(4.3), 0, y(3.72)); g.fill();
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = ink; g.save(); g.translate(c.width / 2, y(4.66)); g.scale(1.45, 1); g.font = `900 ${0.98 * k}px Arial, sans-serif`; g.fillText('LEADERS', 0, 0); g.restore();
  const START = ['HAL', 'BREN', 'TOR', 'LIND', 'MAR', 'WES', 'KIR', 'ROS', 'DAL', 'VAN'], STEM = ['DOWEN', 'NICKAR', 'QUISTEN', 'LOWAY', 'BERTRO', 'STRADE', 'WICKEN', 'MOSER', 'TAVIN', 'RIDGEN'];
  const FROM = ['Spain', 'Ireland', 'Japan', 'Texas', 'Georgia', 'Chile', 'Sweden', 'Canada', 'Florida', 'France', 'Scotland'];
  const pw = 1.74 * k, top = y(3.62), head = 0.24 * k, row = 0.222 * k, name = 0.42;
  for (let p = 0; p < 10; p++) {
    const x = (0.24 + p * 1.79 + (p > 4 ? 1.66 : 0)) * k, cell = pw / 22;
    g.fillStyle = '#f3f2ec'; g.fillRect(x, top, pw, head + 10 * row); g.lineWidth = 1; g.strokeStyle = '#9aa39b';
    g.font = `700 ${0.075 * k}px Arial`;
    for (let i = 0; i < 18; i++) { const u = x + (i + 2 + (i > 8 ? 1 : 0) + 0.5) * cell; g.fillStyle = red; g.fillText(String(i + 1), u, top + head * 0.28); g.fillStyle = '#222'; g.fillText(String(PAR[i]), u, top + head * 0.75); }
    g.fillStyle = blue; g.fillText('36', x + 11.5 * cell, top + head * 0.75); g.fillText('36', x + 21.3 * cell, top + head * 0.75);
    for (let r = 0; r < 10; r++) {
      const t = top + head + r * row, line = t + row * name; g.beginPath(); g.moveTo(x, t); g.lineTo(x + pw, t); g.moveTo(x, line); g.lineTo(x + pw, line);
      for (let i = 2; i < 22; i++) { g.moveTo(x + i * cell, line); g.lineTo(x + i * cell, t + row); } g.stroke();
      g.font = `700 ${0.082 * k}px Arial`; g.textAlign = 'left'; g.fillStyle = '#161616'; g.fillText(START[(r * 3 + p) % 10] + STEM[(r + p * 7) % 10], x + 4, t + row * 0.22);
      g.textAlign = 'right'; g.fillStyle = red; g.fillText(FROM[(r * 5 + p * 3) % 11], x + pw - 4, t + row * 0.22); g.textAlign = 'center';
      let score = 0;
      for (let i = 0; i < 9 + ((r * 5 + p * 3) % 10); i++) {
        const roll = (r * 7 + i * 11 + p * 5 + ((r * i) % 5) * 3) % 13; score += roll < 3 ? 1 : roll > 10 ? -1 : 0;
        g.fillStyle = score > 0 ? red : ink; g.fillText(String(Math.abs(score)), x + (i + 2 + (i > 8 ? 1 : 0) + 0.5) * cell, line + row * 0.31);
      }
    }
  }
  const mid = c.width / 2; g.fillStyle = '#f3f2ec'; g.fillRect(mid - 0.62 * k, y(3.6), 1.24 * k, 0.15 * k); g.fillRect(mid - 0.4 * k, y(3.38), 0.8 * k, 0.12 * k);
  g.font = `700 ${0.11 * k}px Arial`; g.fillStyle = red; g.fillText("TODAY'S ROUND", mid, y(3.52)); g.font = `700 ${0.08 * k}px Arial`; g.fillStyle = '#222'; g.fillText('18 HOLE SUMMARY', mid, y(3.32));
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t;
}

/** National flags in one picture, 5 across and 3 down. Each is stripes, across or down, with a cross, disc or canton over them. */
function flagSheet(): CanvasTexture {
  type Flag = { bars: string[]; down?: boolean; cross?: string; inner?: string; disc?: string; canton?: string };
  const list: Flag[] = [
    { bars: ['#74acdf', '#fff', '#74acdf'], disc: '#f6b40e' }, { bars: ['#c8102e', '#fff', '#c8102e'] }, { bars: ['#fff', '#d52b1e'], canton: '#0039a6' }, { bars: ['#fcd116', '#fcd116', '#003893', '#ce1126'] },
    { bars: ['#c8102e'], cross: '#fff' }, { bars: ['#fff'], cross: '#002f6c' }, { bars: ['#0055a4', '#fff', '#ef4135'], down: true }, { bars: ['#111', '#d00', '#ffce00'] },
    { bars: ['#169b62', '#fff', '#ff883e'], down: true }, { bars: ['#fff'], disc: '#bc002d' }, { bars: ['#ae1c28', '#fff', '#21468b'] }, { bars: ['#aa151b', '#f1bf00', '#f1bf00', '#aa151b'] },
    { bars: ['#006aa7'], cross: '#fecc02' }, { bars: ['#ba0c2f'], cross: '#fff', inner: '#00205b' }, { bars: ['#009246', '#fff', '#ce2b37'], down: true },
  ];
  const w = 102, h = 64, c = document.createElement('canvas'); c.width = w * 5; c.height = h * 3; const g = c.getContext('2d')!;
  list.forEach((f, i) => {
    const x = (i % 5) * w, y = Math.floor(i / 5) * h, n = f.bars.length;
    f.bars.forEach((b, j) => { g.fillStyle = b; if (f.down) g.fillRect(x + (j * w) / n, y, w / n + 1, h); else g.fillRect(x, y + (j * h) / n, w, h / n + 1); });
    for (const [colour, t] of [[f.cross, 14], [f.inner, 7]] as const) if (colour) { g.fillStyle = colour; g.fillRect(x + 34 - t / 2, y, t, h); g.fillRect(x, y + h / 2 - t / 2, w, t); }
    if (f.disc) { g.fillStyle = f.disc; g.beginPath(); g.arc(x + w / 2, y + h / 2, n > 1 ? 7 : 19, 0, 7); g.fill(); }
    if (f.canton) { g.fillStyle = f.canton; g.fillRect(x, y, 34, h / 2); g.fillStyle = '#fff'; g.beginPath(); g.arc(x + 17, y + 16, 7, 0, 7); g.fill(); }
  });
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return t;
}

function scoreboards(course: Course): Mesh[] {
  const kit = new Kit(), small = new MeshStandardMaterial({ map: boardFace(), roughness: 0.75 }), out: Mesh[] = [];
  // A bearing is clockwise from north; a front turned by `a` looks toward east sin a, north -cos a.
  const turned = (facing: number) => Math.PI - along(facing);
  for (const [x, n, facing] of BOARDS) {
    const a = turned(facing), w = 7.2, h = 3.9, y = course.height(x, -n) + 2;
    kit.at(x, y, -n, a).box(-w / 2 - 0.15, w / 2 + 0.15, -0.15, h + 0.15, -0.3, 0, GREEN);
    for (const s of [-0.42, 0, 0.42]) kit.box(s * w - 0.12, s * w + 0.12, -4, 0, -0.27, -0.03, GREEN);
    const face = new Mesh(new PlaneGeometry(w, h), small);
    face.position.set(x + Math.sin(a) * 0.03, y + h / 2, -n + Math.cos(a) * 0.03); face.rotation.y = a; out.push(face);
  }
  const { x, n } = MAIN, a = turned(MAIN.facing); let y = -Infinity;
  for (let u = -WIDE / 2; u <= WIDE / 2; u += 1) y = Math.max(y, course.height(x + u * Math.cos(a), -n - u * Math.sin(a)));
  const outline = new Shape(); outline.moveTo(-WIDE / 2, 0); outline.lineTo(WIDE / 2, 0);
  for (let i = 0; i <= 40; i++) { const u = WIDE / 2 - (i / 40) * WIDE; outline.lineTo(u, arch(u)); }
  const back = new ExtrudeGeometry(outline, { depth: 0.4, bevelEnabled: false }); back.translate(0, 0, -0.42);
  kit.at(x, y, -n, a).add(back, GREEN).box(-WIDE / 2, WIDE / 2, -5, 0.02, -0.42, 0, GREEN);
  // The ledge the scorers work from.
  kit.box(-WIDE / 2, WIDE / 2, 0.72, 0.8, 0, 0.7, GREEN); for (let u = -9.8; u < 10; u += 2.8) kit.box(u - 0.05, u + 0.05, -3, 0.75, 0.55, 0.65, GREEN);
  const front = new ShapeGeometry(outline), p = front.getAttribute('position'), uv = front.getAttribute('uv'), cloths: BufferGeometry[] = [];
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / WIDE + 0.5, p.getY(i) / PEAK);
  const face = new Mesh(front, new MeshStandardMaterial({ map: mainFace(), roughness: 0.75 })); out.push(face);
  for (let i = 0; i < 18; i++) {
    const u = -9.5 + (i * 19) / 17, top = arch(u), k = i % 15, g = new PlaneGeometry(1.0, 0.62, 8, 2), q = g.getAttribute('position'), t = g.getAttribute('uv');
    kit.pole(u, -0.2, top, top + 1.75, 0.022, 0x4a3b2c, 6).pole(u, -0.2, top + 1.75, top + 1.83, 0.045, 0xc9a13b, 8);
    for (let j = 0; j < q.count; j++) {
      const v = q.getX(j) + 0.5; t.setXY(j, ((k % 5) + 0.01 + t.getX(j) * 0.98) / 5, 1 - (Math.floor(k / 5) + 0.99 - t.getY(j) * 0.98) / 3);
      // Hanging in a light breeze, so each droops away from its pole.
      q.setXYZ(j, u + v * 0.82, top + 1.4 + q.getY(j) - v * v * (0.32 + 0.12 * Math.sin(i * 2.3)), -0.2 + Math.sin(v * 6 + i) * 0.12 * v);
    }
    g.computeVertexNormals(); cloths.push(g);
  }
  const flags = new Mesh(mergeGeometries(cloths), new MeshStandardMaterial({ map: flagSheet(), side: DoubleSide, roughness: 0.85 })); flags.castShadow = true; out.push(flags);
  for (const m of [face, flags]) { m.position.set(x, y, -n); m.rotation.y = a; }
  face.translateZ(0.01); for (const m of out) m.receiveShadow = true;
  return [...(kit.build().children as Mesh[]), ...out];
}

/** The lawn, yellow flower bed and flagpole at the end of Magnolia Lane. */
function circle(course: Course): Mesh[] {
  const x = 309.5, n = 247, c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d')!; g.fillStyle = '#3c5a22'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) { const a = i * 2.39996, r = Math.sqrt(i / 2600) * 126; g.fillStyle = ['#f4c81e', '#f9dc4a', '#e2a90f', '#5f7d2a'][(Math.imul(i, 2654435761) >>> 28) % 4]; g.beginPath(); g.arc(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 2.6, 0, 7); g.fill(); }
  const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace;
  const disc = new CircleGeometry(3.1, 40); disc.rotateX(-Math.PI / 2);
  const p = disc.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setY(i, 0.16 + course.height(x + p.getX(i), -n + p.getZ(i)) - course.height(x, -n));
  disc.computeVertexNormals();
  const bed = new Mesh(disc, new MeshStandardMaterial({ map, roughness: 0.95 })); bed.position.set(x, course.height(x, -n), -n); bed.receiveShadow = true;
  const kit = new Kit(), px = 312.5, pn = 255, y = course.height(px, -pn);
  kit.at(px, y, -pn, 0).pole(0, 0, 0, 13, 0.09, 0xf0f0f0, 10, 0.045).pole(0, 0, 0, 0.3, 0.5, 0xc9c5ba, 16);
  for (let i = 0; i < 44; i++) { const a = (i / 44) * Math.PI * 2, r = 3.3; kit.at(x + Math.cos(a) * r, course.height(x + Math.cos(a) * r, -n + Math.sin(a) * r), -n + Math.sin(a) * r, -a).box(-0.2, 0.2, -0.1, 0.28, -0.26, 0.26, LAWN); }
  const f = document.createElement('canvas'); f.width = 380; f.height = 200; const s = f.getContext('2d')!;
  for (let i = 0; i < 13; i++) { s.fillStyle = i % 2 ? '#ffffff' : '#b22234'; s.fillRect(0, (i * 200) / 13, 380, 200 / 13 + 1); }
  s.fillStyle = '#3c3b6e'; s.fillRect(0, 0, 152, 108); s.fillStyle = '#fff';
  for (let r = 0; r < 9; r++) for (let k = 0; k < (r % 2 ? 5 : 6); k++) { s.beginPath(); s.arc(13 + k * 25 + (r % 2 ? 12.5 : 0), 12 + r * 10.5, 3.2, 0, 7); s.fill(); }
  const cloth = new CanvasTexture(f); cloth.colorSpace = SRGBColorSpace;
  const sheet = new PlaneGeometry(2.8, 1.5, 24, 6), q = sheet.getAttribute('position');
  for (let i = 0; i < q.count; i++) { const u = q.getX(i) + 1.4; q.setZ(i, Math.sin(u * 3.2) * 0.13 * u * 0.6); q.setY(i, q.getY(i) - u * 0.12); }
  sheet.computeVertexNormals();
  const flag = new Mesh(sheet, new MeshStandardMaterial({ map: cloth, side: DoubleSide, roughness: 0.8 })); flag.position.set(px + 1.48, y + 12, -pn); flag.castShadow = true;
  return [bed, flag, ...(kit.build().children as Mesh[])];
}
