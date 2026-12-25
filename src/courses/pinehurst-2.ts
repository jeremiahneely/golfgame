import { BoxGeometry, CylinderGeometry, ExtrudeGeometry, Group, IcosahedronGeometry, type Object3D, Path, Quaternion, Shape, SphereGeometry, Vector3 } from 'three';
import type { Course } from '../course/course';
import { rng } from '../physics/types';
import { BRICK, GLASS, Kit } from './kit';

const CREAM = 0xe6dfcb, TRIM = 0xf3efe4, TILE = 0x743a27, MEMBRANE = 0xcfcdc6, SLATE = 0x6d6c66, HEDGE = 0x22401c, BRONZE = 0x6b4a30, VERDIGRIS = 0x4d7364, LIMESTONE = 0xcdbd98, PAVING = 0x86523f;
type Spot = readonly [number, number];

/** Metres east and north of UTM 17N (639000, 3894000), as in tools/courses/pinehurst-2.py. */
const X = (e: number): number => e - 950, Z = (n: number): number => 1350 - n;

/**
 * The resort clubhouse that the 18th comes home to, its red roofs and white arcades on their true plan, with the statues of the Walk of Fame,
 * the Putter Boy and the clock tower of the learning centre at the far end of the range. The plan and the roofs are traced from the
 * photograph of 2022, and the fronts follow photographs of the place. Heights are estimates from those photographs.
 */
export function build(course: Course): Object3D {
  const kit = new Kit(), group = new Group();
  clubhouse(kit, course); walkOfFame(kit, course); putterBoy(kit, course); learning(kit, course); shed(kit, course);
  group.add(kit.build()); return group;
}

/** A closed outline as walls or a slab from `y0` to `y1`. Corners go round as seen on a map with x to the right and z down. */
function prism(kit: Kit, outline: readonly Spot[], y0: number, y1: number, colour: number, lid = true): void {
  const n = outline.length, faces: number[][][] = outline.map((a, i) => { const b = outline[(i + 1) % n]; return [[a[0], y0, a[1]], [a[0], y1, a[1]], [b[0], y1, b[1]], [b[0], y0, b[1]]]; });
  if (lid) faces.push(outline.map(([x, z]) => [x, y1, z]).reverse());
  const out = area(outline) > 0 ? faces : faces.map((f) => f.slice().reverse()); if (colour === PAVING) kit.clad(out, colour, 'brick'); else kit.faces(out, colour);
}
function area(o: readonly Spot[]): number { return o.reduce((s, a, i) => { const b = o[(i + 1) % o.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0); }
/** An outline drawn in, or let out, by `d` metres on every side. */
function inset(o: readonly Spot[], d: number): Spot[] {
  const way = area(o) > 0 ? 1 : -1;
  return o.map((p, i) => {
    const a = o[(i + o.length - 1) % o.length], b = o[(i + 1) % o.length], u = [p[0] - a[0], p[1] - a[1]], v = [b[0] - p[0], b[1] - p[1]], lu = Math.hypot(...u), lv = Math.hypot(...v);
    const n = [-u[1] / lu * way, u[0] / lu * way], m = [-v[1] / lv * way, v[0] / lv * way], k = d / Math.max(0.3, 1 + n[0] * m[0] + n[1] * m[1]);
    return [p[0] + (n[0] + m[0]) * k, p[1] + (n[1] + m[1]) * k];
  });
}
/** A roof that slopes in from the eaves of an outline to a flat top `deep` metres inside it. */
function roof(kit: Kit, outline: readonly Spot[], deep: number, y0: number, y1: number, colour = TILE, top: number | null = MEMBRANE, lap = 0.55): void {
  const out = inset(outline, -lap), low = y0 - 0.14, up = inset(outline, deep), n = out.length;
  prism(kit, out, low - 0.2, low, TRIM, false); kit.faces([(area(out) > 0 ? out : out.slice().reverse()).map(([x, z]) => [x, low - 0.2, z])], TRIM);
  const faces = out.map((a, i) => { const j = (i + 1) % n, b = out[j]; return [[a[0], low, a[1]], [up[i][0], y1, up[i][1]], [up[j][0], y1, up[j][1]], [b[0], low, b[1]]]; });
  kit.clad(area(out) > 0 ? faces : faces.map((f) => f.slice().reverse()), colour, 'shingle');
  if (top !== null) kit.faces([(area(up) > 0 ? up.slice().reverse() : up).map(([x, z]) => [x, y1, z])], top);
}
const oblong = (x0: number, x1: number, z0: number, z1: number): Spot[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const ring = (x: number, z: number, r: number, sides = 8, turn = Math.PI / 8): Spot[] => Array.from({ length: sides }, (_, i) => [x + Math.cos(turn + (i / sides) * 6.2832) * r, z + Math.sin(turn + (i / sides) * 6.2832) * r]);

/** Works along a wall from `a` to `b`: x runs its length and +z faces out, toward the right of someone walking it. */
function along(kit: Kit, a: Spot, b: Spot, build: (length: number) => void): void {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
  kit.within((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, Math.atan2(-dz, dx), () => build(l));
}

/** White columns carrying round arches, the mark of the house, from `a` to `b`. */
function arcade(kit: Kit, a: Spot, b: Spot, top: number, spring = 2.75): void {
  along(kit, a, b, (l) => {
    const n = Math.max(1, Math.round(l / 2.9)), bay = l / n, r = Math.min(bay / 2 - 0.2, top - spring - 0.35), wall = new Shape();
    wall.moveTo(-l / 2, spring); wall.lineTo(-l / 2, top); wall.lineTo(l / 2, top); wall.lineTo(l / 2, spring); wall.closePath();
    for (let i = 0; i < n; i++) {
      const x = -l / 2 + (i + 0.5) * bay, hole = new Path(); hole.moveTo(x - r, spring + 0.001);
      for (let k = 0; k <= 12; k++) { const t = Math.PI * (1 - k / 12); hole.lineTo(x + Math.cos(t) * r, spring + 0.001 + Math.sin(t) * r); }
      hole.closePath(); wall.holes.push(hole);
    }
    const g = new ExtrudeGeometry(wall, { depth: 0.4, bevelEnabled: false, curveSegments: 6 }); g.translate(0, 0, -0.4); kit.add(g, TRIM);
    for (let i = 0; i <= n; i++) { const x = -l / 2 + i * bay; kit.pole(x, -0.2, 0.1, spring - 0.12, 0.2, TRIM, 12, 0.165).box(x - 0.29, x + 0.29, spring - 0.14, spring + 0.02, -0.49, 0.09, TRIM).box(x - 0.27, x + 0.27, 0, 0.16, -0.47, 0.07, TRIM); }
  });
}
/** Tall windows and glazed doors along a wall. */
function windows(kit: Kit, a: Spot, b: Spot, y: number, h: number, w: number, gap: number): void {
  along(kit, a, b, (l) => { const n = Math.floor((l - 0.8 + gap) / (w + gap)), span = n * (w + gap) - gap; for (let i = 0; i < n; i++) kit.window(-span / 2 + w / 2 + i * (w + gap), y, 0, w, h, false, [2, 3]); });
}

/** The edge of the brick the clubhouse stands on. */
const TERRACE: Spot[] = [[-60, -36], [-50, -44], [-26, -46], [-26, -31], [7, -31], [7, -13], [31, -14], [38, -27], [48, -27], [55, -14], [68, -14], [75, 7], [75, 17], [69, 24], [59, 24], [58, 32], [50, 40.5], [38, 40.5], [30, 32], [30, 29], [7, 29], [5, 34], [-14, 36.5], [-34, 36.5], [-40, 40], [-50, 40], [-60, 34]];
/** How high its floor is. */
function terrace(course: Course): number { return 0.25 + Math.max(...([[-20, 34], [20, 30], [-46, 5], [-30, -20], [44, 38]] as const).map(([x, z]) => course.height(...ground(x, z)))); }
function clubhouse(kit: Kit, course: Course): void {
  // The house stands turned some nineteen degrees off north. Here x runs up its length and z out toward the 18th green.
  const turn = Math.atan2(0.948, -0.319), floor = terrace(course);
  kit.at(X(492), floor, Z(1136), turn);
  const halls = (o: readonly Spot[], y: number, colour = CREAM) => prism(kit, o, -0.1, y, colour, false);
  // Brick terraces under it all, with steps down to the grass on every side.
  for (let i = 0; i < 5; i++) prism(kit, inset(TERRACE, -0.36 * i), i ? -0.16 * i - 0.17 : -0.17, -0.16 * i, PAVING);
  prism(kit, inset(TERRACE, -1.44), -3.5, -0.8, PAVING, false);

  // Low halls with flat roofs, behind the arcades.
  const core: Spot[] = [[-44, 4], [-24, 4], [-24, -12], [29, -12], [29, 22], [-22, 22], [-22, 28], [-44, 28]]; halls(core, 4.7); prism(kit, core, 4.55, 4.85, MEMBRANE);
  windows(kit, [-38, 28], [-22, 28], 0.35, 2.6, 1.3, 1.5); windows(kit, [-20, 22], [29, 22], 0.35, 2.6, 1.4, 1.5); windows(kit, [-44, 6], [-44, 28], 0.35, 2.6, 1.3, 1.3);

  // The two-storey house on the south, red hips over cream walls.
  const south = oblong(-43.5, -18, -30, 6); halls(south, 7.3); roof(kit, south, 12.2, 7.3, 12, TILE, TILE);
  windows(kit, [-43.5, -30], [-43.5, 6], 4.9, 1.5, 1.05, 0.75); windows(kit, [-43.5, 6], [-18, 6], 5.1, 1.5, 1.05, 1.5); windows(kit, [-18, -30], [-43.5, -30], 4.9, 1.5, 1.05, 1.2); windows(kit, [-43.5, -30], [-43.5, 6], 0.35, 2.6, 1.4, 1.5);
  const west = oblong(-24, 7, -31, -12); halls(west, 7); roof(kit, west, 9, 7, 11.2, TILE, TILE); windows(kit, [7, -31], [-24, -31], 4.8, 1.5, 1.05, 1.3); windows(kit, [7, -31], [-24, -31], 0.5, 2.3, 1.3, 1.7);
  const wing = oblong(-41, -26.5, -45, -29); halls(wing, 5.4); roof(kit, wing, 6.6, 5.4, 8.8, TILE, TILE); windows(kit, [-26.5, -45], [-41, -45], 0.4, 2.6, 1.3, 1.2);
  // Its chimney.
  kit.box(-46.5, -45.4, 0, 9.6, -30.2, -29, CREAM).box(-46.7, -45.2, 9.6, 9.95, -30.4, -28.8, TRIM);
  // Arcades along the south front, with a round end at the corner.
  const porch: Spot[] = [[-49.4, 19], [-49.4, -27.5], [-53.8, -31.5], [-53.8, -38.5], [-48.6, -43.4], [-41, -43.4], [-41, -30], [-43.5, -30], [-43.5, 19]];
  roof(kit, porch, 0.6, 4.45, 4.95, TILE, 0xa9604c, 0.4);
  for (const [a, b] of [[[-49.4, 19], [-49.4, -27.5]], [[-49.4, -27.5], [-53.8, -31.5]], [[-53.8, -31.5], [-53.8, -38.5]], [[-53.8, -38.5], [-48.6, -43.4]], [[-48.6, -43.4], [-41, -43.4]]] as const) arcade(kit, b, a, 4.3);

  // The round pavilion on the corner by the 18th, with a lantern on its roof.
  const drum = ring(-46, 29.6, 7.4), eaves = ring(-46, 29.6, 9.6); halls(drum, 3.7, CREAM); roof(kit, eaves, 5.4, 3.7, 6, TILE, null);
  const lantern = ring(-46, 29.6, 3.9); prism(kit, lantern, 5.5, 7.2, TRIM, false); lantern.forEach((a, i) => along(kit, lantern[(i + 1) % 8], a, (l) => kit.box(-l / 2 + 0.25, l / 2 - 0.25, 5.95, 6.95, 0, 0.05, GLASS, 'glass').box(-0.04, 0.04, 5.95, 6.95, 0, 0.08, TRIM)));
  roof(kit, lantern, 3.4, 7.2, 8.9, TILE, TILE, 0.7);
  eaves.forEach(([x, z]) => kit.pole(-46 + (x + 46) * 0.95, 29.6 + (z - 29.6) * 0.95, 0, 3.55, 0.17, TRIM, 10)); drum.forEach((a, i) => windows(kit, drum[(i + 1) % 8], a, 0.5, 2.4, 1.3, 1));

  // The long veranda over the last green: rocking chairs in the shade and flowers along the front.
  const gallery = (x0: number, x1: number, z0: number, z1: number) => {
    const o: Spot[] = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]; roof(kit, o, 0.02, 3.65, 3.72, TILE, null, 0.5);
    kit.clad([[[x0 - 0.5, 3.6, z1 + 0.5], [x1 + 0.5, 3.6, z1 + 0.5], [x1 + 0.5, 5.6, z0], [x0 - 0.5, 5.6, z0]]], TILE, 'shingle');
    for (const x of [x0 - 0.5, x1 + 0.5]) kit.faces([x < 0.5 * (x0 + x1) ? [[x, 3.6, z0], [x, 3.6, z1 + 0.5], [x, 5.6, z0]] : [[x, 3.6, z1 + 0.5], [x, 3.6, z0], [x, 5.6, z0]]], CREAM);
    kit.faces([[[x1 + 0.5, 3.6, z0], [x0 - 0.5, 3.6, z0], [x0 - 0.5, 5.6, z0], [x1 + 0.5, 5.6, z0]]], CREAM);
    const n = Math.round((x1 - x0) / 3.3); for (let i = 0; i <= n; i++) kit.pole(x0 + 0.3 + ((x1 - x0 - 0.6) * i) / n, z1 - 0.3, 0, 3.5, 0.19, TRIM, 12, 0.16);
    for (let x = x0 + 1.4; x < x1 - 1; x += 1.65) rocker(kit, x, z1 - 1.9);
  };
  gallery(-37, -15, 28, 35.4); gallery(-15, 7, 22, 28); gallery(7, 31, 21.6, 28.6);
  flowers(kit, -35, -16, 36.1); flowers(kit, 9, 29, 29.2);

  // The north house round its court, and the bowed ends either side.
  const north = oblong(26.5, 58, -6, 20); halls(north, 7.2); roof(kit, north, 5, 7.2, 10.4); windows(kit, [26.5, 20], [58, 20], 5, 1.5, 1.05, 1.6); windows(kit, [58, 20], [58, -6], 4.9, 1.5, 1.05, 1.6); windows(kit, [58, -6], [26.5, -6], 5, 1.5, 1.05, 1.6);
  const bow: Spot[] = [[31, 20], [57, 20], [57, 31], [50, 38.8], [38.6, 38.8], [31, 31]]; roof(kit, bow, 3.6, 4.4, 5.9); halls(inset(bow, 4), 4.4);
  for (let i = 1; i < 5; i++) arcade(kit, bow[i + 1], bow[i], 4.25); inset(bow, 4).forEach((a, i, o) => { if (i && i < 5) windows(kit, o[(i + 1) % 6], a, 0.35, 2.7, 1.5, 0.9); });
  const court: Spot[] = [[31.6, -6], [31.6, -19.7], [37.7, -26.4], [47.1, -26.8], [53.7, -20.7], [53.7, -6]]; halls(court, 5); roof(kit, court, 4, 5, 6.6); for (let i = 0; i < 5; i++) windows(kit, court[i + 1], court[i], 0.6, 2.7, 1.3, 1.1);
  const link = oblong(7, 31.6, -14, -8); halls(link, 3.9); roof(kit, link, 2.4, 3.9, 5.2);
  const shop: Spot[] = [[55, -14], [67.7, -14], [67.7, 1.9], [73.6, 7.6], [73.9, 16.5], [68.8, 22.7], [55, 23]]; halls(shop, 4); roof(kit, shop, 3, 4, 5.5); shop.forEach((a, i) => { if (i < 6) windows(kit, shop[i + 1], a, 0.5, 2.4, 1.5, 1.2); });

  // A green canopy joins the arcade to the pavilion.
  kit.faces([[[-49.9, 3.5, 23.6], [-49.9, 3.5, 18.6], [-43.5, 4.7, 18.6], [-43.5, 4.7, 23.6]], [[-43.5, 4.68, 23.6], [-43.5, 4.68, 18.6], [-49.9, 3.48, 18.6], [-49.9, 3.48, 23.6]]], 0x1f4a3c);

  // Tables under umbrellas on the brick outside the south front.
  for (let i = 0; i < 9; i++) table(kit, -52.8 - (i % 2) * 2.1, 15 - i * 4.6, i % 3 ? 0xb4472f : 0xc98a4e);
}
/** Eastings and northings of a spot on the clubhouse's plan, in the frame. */
function ground(x: number, z: number): [number, number] { return [X(492 - 0.319 * x + 0.948 * z), Z(1136 + 0.948 * x + 0.319 * z)]; }

function rocker(kit: Kit, x: number, z: number): void {
  kit.box(x - 0.29, x + 0.29, 0.4, 0.45, z - 0.25, z + 0.27, TRIM);
  for (let i = -2; i <= 2; i++) kit.box(x + i * 0.12 - 0.035, x + i * 0.12 + 0.035, 0.45, 1.15, z - 0.29, z - 0.25, TRIM);
  for (const s of [-1, 1]) kit.box(x + s * 0.31 - 0.03, x + s * 0.31 + 0.03, 0.02, 0.07, z - 0.5, z + 0.45, TRIM).box(x + s * 0.31 - 0.04, x + s * 0.31 + 0.04, 0.66, 0.7, z - 0.27, z + 0.3, TRIM).box(x + s * 0.31 - 0.025, x + s * 0.31 + 0.025, 0.06, 0.68, z + 0.2, z + 0.25, TRIM).box(x + s * 0.31 - 0.025, x + s * 0.31 + 0.025, 0.06, 0.68, z - 0.29, z - 0.24, TRIM);
}
/** A low brick wall with impatiens spilling over it. */
function flowers(kit: Kit, x0: number, x1: number, z: number): void {
  const random = rng(1935); kit.box(x0, x1, -0.6, 0.35, z - 0.35, z + 0.35, BRICK);
  for (let x = x0 + 0.2; x < x1; x += 0.12) {
    const g = new IcosahedronGeometry(0.16 + random() * 0.08, 0), r = random(); g.scale(1, 0.8, 1); g.translate(x, 0.42 + random() * 0.1, z + (random() - 0.5) * 0.5); kit.add(g, r < 0.38 ? 0x2f5a2a : r < 0.72 ? 0xc42a86 : 0xefe9ee);
  }
}
function table(kit: Kit, x: number, z: number, cloth: number): void {
  kit.pole(x, z, 0, 2.5, 0.03, 0x5a4630, 6); const top = new CylinderGeometry(0.05, 1.45, 0.5, 8); top.translate(x, 2.4, z); kit.add(top, cloth);
  const board = new CylinderGeometry(0.55, 0.55, 0.05, 12); board.translate(x, 0.73, z); kit.add(board, 0x8a6238);
  for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.4, u = x + Math.cos(a) * 0.95, v = z + Math.sin(a) * 0.95; kit.box(u - 0.22, u + 0.22, 0.4, 0.46, v - 0.22, v + 0.22, 0x8a6238).box(u - 0.2, u + 0.2, 0, 0.4, v - 0.2, v + 0.2, 0x5e452b); }
}

/** A limb or a club from one point to another, rounded at both ends. */
function limb(kit: Kit, a: readonly number[], b: readonly number[], r0: number, r1: number, colour: number): void {
  const from = new Vector3(...(a as [number, number, number])), to = new Vector3(...(b as [number, number, number])), way = to.clone().sub(from), g = new CylinderGeometry(r1, r0, way.length(), 10);
  g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), way.normalize())); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); kit.add(g, colour);
  for (const [p, r] of [[a, r0], [b, r1]] as const) { const s = new SphereGeometry(r, 10, 8); s.translate(p[0], p[1], p[2]); kit.add(s, colour); }
}
function ball(kit: Kit, at: readonly number[], size: readonly [number, number, number], colour: number): void { const s = new SphereGeometry(1, 14, 10); s.scale(...size); s.translate(at[0], at[1], at[2]); kit.add(s, colour); }

/** The hedge and bronzes beside the last green: Payne Stewart on one leg with his fist in the air, as his putt fell in 1999, and the men who made the place. */
function walkOfFame(kit: Kit, course: Course): void {
  const at = (x: number, z: number, build: () => void) => { const [gx, gz] = ground(x, z); kit.at(gx, terrace(course), gz, Math.atan2(0.948, -0.319)); build(); };
  // A clipped hedge, leafy all over, with the statues in front of it.
  const random = rng(1999);
  at(-4.6, 30.6, () => {
    kit.box(-9.4, 9.4, 0, 1.45, -0.6, 0.6, 0x1b3417);
    for (let i = 0; i < 620; i++) {
      const top = random() < 0.4, r = 0.13 + random() * 0.09, g = new IcosahedronGeometry(r, 0), x = (random() - 0.5) * 18.9, side = random() < 0.75 ? 0.6 : -0.6;
      g.rotateX(random() * 6); g.translate(x, top ? 1.46 : random() * 1.45, top ? (random() - 0.5) * 1.25 : side); kit.add(g, [HEDGE, 0x2b4f22, 0x1d3a19][i % 3]);
    }
  });
  at(-9, 33.4, () => {
    const B = BRONZE; kit.box(-0.7, 0.7, -0.4, 0.06, -0.6, 0.6, PAVING);
    limb(kit, [0, 0.1, 0], [0.02, 0.55, 0.02], 0.065, 0.075, B); limb(kit, [0.02, 0.5, 0.02], [0.03, 1.0, 0.0], 0.12, 0.13, B); ball(kit, [0.02, 0.12, 0.1], [0.07, 0.06, 0.17], B);  // the leg he stands on, in plus-fours
    limb(kit, [-0.12, 1.0, 0], [-0.42, 0.72, -0.22], 0.13, 0.12, B); limb(kit, [-0.42, 0.72, -0.22], [-0.62, 1.05, -0.52], 0.08, 0.055, B); ball(kit, [-0.66, 1.12, -0.58], [0.08, 0.12, 0.08], B);
    limb(kit, [-0.04, 1.02, 0], [0.05, 1.42, 0.16], 0.17, 0.2, B); limb(kit, [-0.17, 1.47, 0.12], [0.24, 1.5, 0.2], 0.1, 0.1, B);
    limb(kit, [-0.17, 1.47, 0.14], [-0.38, 1.62, 0.5], 0.075, 0.06, B); limb(kit, [-0.38, 1.62, 0.5], [-0.46, 1.86, 0.82], 0.055, 0.045, B); ball(kit, [-0.47, 1.9, 0.88], [0.06, 0.06, 0.06], B);
    limb(kit, [0.26, 1.5, 0.2], [0.52, 1.28, 0.06], 0.075, 0.055, B); limb(kit, [0.52, 1.28, 0.06], [0.72, 1.06, 0.12], 0.05, 0.04, B); limb(kit, [0.72, 1.1, 0.12], [0.8, 0.22, 0.3], 0.013, 0.01, B); kit.box(0.74, 0.86, 0.18, 0.24, 0.24, 0.36, B);
    limb(kit, [0.05, 1.56, 0.18], [0.05, 1.66, 0.2], 0.06, 0.06, B); ball(kit, [0.05, 1.76, 0.22], [0.095, 0.125, 0.11], B); ball(kit, [0.05, 1.85, 0.22], [0.13, 0.045, 0.14], B); ball(kit, [0.05, 1.83, 0.34], [0.09, 0.02, 0.08], B);
  });
  for (const [x, z, cap] of [[-1.5, 33, false], [3.2, 32.2, true], [5, 32.6, false]] as const) at(x, z, () => {
    const B = 0x5d4430; kit.box(-0.5, 0.5, -0.4, 0.06, -0.4, 0.4, PAVING);
    for (const s of [-1, 1]) { limb(kit, [s * 0.1, 0.1, 0], [s * 0.09, 0.92, 0], 0.075, 0.1, B); ball(kit, [s * 0.1, 0.1, 0.07], [0.06, 0.05, 0.15], B); limb(kit, [s * 0.21, 1.42, 0], [s * 0.27, 1.14, 0.06], 0.07, 0.055, B); limb(kit, [s * 0.27, 1.14, 0.06], [s * 0.05, 1.08, 0.24], 0.05, 0.04, B); }
    limb(kit, [0, 0.95, 0], [0, 1.4, 0], 0.16, 0.19, B); limb(kit, [0, 1.5, 0], [0, 1.6, 0], 0.06, 0.06, B); ball(kit, [0, 1.7, 0.01], [0.09, 0.12, 0.105], B); if (cap) ball(kit, [0, 1.79, 0.03], [0.13, 0.04, 0.15], B); limb(kit, [0, 1.06, 0.26], [0.02, 0.1, 0.3], 0.013, 0.012, B);
  });
}

/** The Putter Boy, in his floppy hat on a stone pedestal, across the putting course from the clubhouse. The flag flies nearer the house. */
function putterBoy(kit: Kit, course: Course): void {
  const x = X(543), z = Z(975), G = VERDIGRIS; kit.at(x, course.height(x, z), z, Math.PI - 0.15);
  prism(kit, ring(0, 0, 2.7, 6, 0), -0.8, 0.09, PAVING);
  kit.box(-0.55, 0.55, 0.05, 0.25, -0.55, 0.55, BRICK).box(-0.45, 0.45, 0.25, 0.4, -0.45, 0.45, LIMESTONE).box(-0.36, 0.36, 0.4, 1.25, -0.36, 0.36, LIMESTONE).box(-0.45, 0.45, 1.25, 1.4, -0.45, 0.45, LIMESTONE).box(-0.2, 0.2, 0.6, 1.05, 0.36, 0.38, 0x3a2b20).box(-0.33, 0.33, 1.4, 1.46, -0.3, 0.3, G);
  kit.within(0, 1.46, 0, 0, () => {
    // Bent well over his putt, baggy trousers and all, the brim of his hat hiding his eyes.
    for (const s of [-1, 1]) { limb(kit, [s * 0.075, 0.03, -0.1], [s * 0.06, 0.4, -0.1], 0.055, 0.075, G); ball(kit, [s * 0.075, 0.03, -0.05], [0.045, 0.035, 0.09], G); limb(kit, [s * 0.11, 0.7, 0.08], [s * 0.1, 0.52, 0.15], 0.045, 0.036, G); limb(kit, [s * 0.1, 0.52, 0.15], [s * 0.015, 0.45, 0.24], 0.034, 0.028, G); }
    limb(kit, [0, 0.42, -0.1], [0, 0.72, 0.06], 0.105, 0.115, G); ball(kit, [0, 0.84, 0.18], [0.075, 0.09, 0.08], G);
    kit.within(0, 0.88, 0.17, 0, () => { const brim = new CylinderGeometry(0.1, 0.19, 0.07, 16), crown = new SphereGeometry(0.098, 14, 8); for (const g of [brim, crown.translate(0, 0.03, 0)]) kit.add(g.rotateX(0.5), G); });
    limb(kit, [0.0, 0.52, 0.2], [0.14, 0.03, 0.42], 0.01, 0.01, G); kit.box(0.1, 0.2, 0.0, 0.04, 0.4, 0.44, G); ball(kit, [0.2, 0.02, 0.5], [0.021, 0.021, 0.021], TRIM);
  });
  const fx = X(486), fz = Z(1068); kit.at(fx, course.height(fx, fz), fz, 0.6); kit.pole(0, 0, -0.5, 12, 0.1, 0xc9c9c4, 10, 0.05); ball(kit, [0, 12.08, 0], [0.12, 0.12, 0.12], 0xcaa54a);
  for (let i = 0; i < 13; i++) kit.box(0.08, 2.9, 10.1 + i * 0.13, 10.23 + i * 0.13, -0.012, 0.012, i % 2 ? 0xece9e2 : 0xa8252f); kit.box(0.08, 1.24, 10.88, 11.8, -0.02, 0.02, 0x1f2d5c);
}

/** The learning centre at the east end of the range: white boards, a grey hipped roof and the clock tower over it. */
function learning(kit: Kit, course: Course): void {
  const x = X(986), z = Z(1083), floor = Math.max(course.height(x - 9, z), course.height(x + 8, z)) + 0.15; kit.at(x, floor, z, -Math.PI / 2);
  // It faces west down the range, so its long side runs along x here.
  const o = oblong(-17, 17, -8, 8); prism(kit, o, -2.5, 4.4, TRIM, false); roof(kit, o, 7.6, 4.4, 8.2, SLATE, SLATE, 0.8);
  windows(kit, [-17, 8], [-6, 8], 0.8, 2.7, 1.5, 1.4); windows(kit, [6, 8], [17, 8], 0.8, 2.7, 1.5, 1.4); windows(kit, [17, 8], [17, -8], 0.8, 2.4, 1.3, 1.6); windows(kit, [-17, -8], [-17, 8], 0.8, 2.4, 1.3, 1.6);
  kit.box(-5.5, 5.5, 0, 3.9, 8, 8.06, 0xd9d2c0).box(-1.4, 1.4, 0.1, 2.8, 8.05, 8.12, GLASS, 'glass').box(-4.6, -2.2, 0.8, 2.8, 8.05, 8.12, GLASS, 'glass').box(2.2, 4.6, 0.8, 2.8, 8.05, 8.12, GLASS, 'glass').box(-6, 6, 3.6, 4.5, 8, 10.6, TRIM).box(-6, 6, -1.5, 0.1, 8, 10.8, PAVING);
  for (let i = 0; i < 6; i++) kit.pole(-5.5 + i * 2.2, 10.2, 0.1, 3.6, 0.17, TRIM, 12, 0.14);
  kit.box(-2.6, 2.6, 6.5, 10.6, -2.6, 2.6, TRIM).box(-2.9, 2.9, 10.6, 10.85, -2.9, 2.9, TRIM);
  for (let i = 0; i < 4; i++) kit.within(0, 0, 0, (i * Math.PI) / 2, () => {
    const face = new CylinderGeometry(0.85, 0.85, 0.08, 24); face.rotateX(Math.PI / 2); face.translate(0, 9.4, 2.62); kit.add(face, 0xf6f4ec); const rim = new CylinderGeometry(0.95, 0.95, 0.05, 24); rim.rotateX(Math.PI / 2); rim.translate(0, 9.4, 2.61); kit.add(rim, 0x4a4a48);
    kit.box(-0.03, 0.03, 9.4, 10.05, 2.66, 2.68, 0x222222).box(0, 0.45, 9.37, 9.43, 2.66, 2.68, 0x222222).box(-2.9, 2.9, 11.65, 11.75, 2.75, 2.85, TRIM); for (let k = 0; k < 12; k++) kit.box(-2.8 + k * 0.5, -2.74 + k * 0.5, 10.85, 11.65, 2.77, 2.83, TRIM);
  });
  prism(kit, ring(0, 0, 1.25), 10.85, 11.7, TRIM); for (const [a, b] of ring(0, 0, 1.0)) kit.pole(a, b, 11.7, 13.7, 0.09, TRIM, 8); prism(kit, ring(0, 0, 1.3), 13.7, 13.95, TRIM);
  const dome = new SphereGeometry(1.15, 16, 8, 0, 6.2832, 0, Math.PI / 2); dome.translate(0, 13.95, 0); kit.add(dome, 0x4a3328); kit.pole(0, 0, 15, 16, 0.05, 0x4a3328, 6);
  // Clipped hollies along the front.
  for (const u of [-14, -7.4, 7.4, 14]) ball(kit, [u, 1.3, 12.6], [1.35, 1.75, 1.35], HEDGE);
}

/** The starter's little brick hut behind the 1st tee. */
function shed(kit: Kit, course: Course): void {
  const x = X(489), z = Z(1221.5); kit.at(x, course.height(x, z), z, 0.95); kit.box(-1.6, 1.6, -0.6, 2.4, -1.6, 1.6, BRICK).box(-0.5, 0.5, 0, 2.05, 1.6, 1.64, 0x3c2c22); kit.within(0, 0, 0, 0, () => { kit.hip(4, 4, 2.4, 3.7, 0, 0, TILE); kit.add(new BoxGeometry(4, 0.1, 4).translate(0, 2.38, 0), TRIM); });
}
