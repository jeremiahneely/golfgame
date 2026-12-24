import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, DoubleSide, Group, IcosahedronGeometry, Mesh, MeshStandardMaterial, TorusGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bar, painted, shadow } from './collector';

/** Half its width, and its ends in its own frame (+z ahead, +x to its left). */
export const WIDE = 0.92, NOSE = 2.41, TAIL = -2.41;
/** Between the axles, and the radius of a tyre. */
export const BASE = 2.745, TYRE = 0.362;
const FRONT = 1.455, REAR = FRONT - BASE, TRACK = 0.785, ARCH = 0.425;
/** The blue of the thin blue line. */
const BLUE = 0x0a36a8, BLACK = 0x17191b, RUBBER = 0x111213, SILVER = 0xbfc4c9, GRILLE = 0x0b0c0d, LAMP = 0xe9eef2, RED = 0x9d0f12;

type P3 = [number, number, number];
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
/** Reads a height off a line through points given as [z, y], front to back. */
const along = (l: readonly (readonly [number, number])[], z: number): number => {
  for (let i = 1; i < l.length; i++) if (z >= l[i][0]) { const [a, b] = [l[i], l[i - 1]], t = clamp((z - a[0]) / (b[0] - a[0]), 0, 1), s = t * t * (3 - 2 * t) * 0.5 + t * 0.5; return a[1] + (b[1] - a[1]) * s; }
  return l[l.length - 1][1];
};
/** Bonnet, then the sill of the windows, then the tailgate. */
const BELT = [[2.41, 0.86], [2.2, 0.93], [1.7, 1.0], [1.02, 1.055], [0.4, 1.03], [-1.2, 1.07], [-2.41, 1.1]] as const;
const belt = (z: number): number => along(BELT, z);
/** How far the side leans in at a height: under at the sill, out at the hips and in again to the glass. */
const tuck = (y: number): number => (y < 0.62 ? 0.055 * ((0.62 - y) / 0.36) ** 2 : 0.075 * ((y - 0.62) / 0.45) ** 2);
/** The outline seen from above at angle `a` from the nose, and at a height. */
function plan(a: number, y: number): P3 {
  const c = Math.cos(a), s = Math.sin(a), n = 4.6, k = (Math.abs(c) ** n + Math.abs(s) ** n) ** (-1 / n), t = tuck(y), z = c * k, lean = z > 0 ? 1.5 * t : t * 0.8, taper = z > 0 ? 0.075 * z ** 4 : 0.05 * z ** 4;
  return [s * k * (WIDE - t - taper), y, z * (NOSE - lean)];
}
/** The lowest painted or clad edge at this distance along: the sill, or over a wheel. */
const under = (z: number): number => { let y = 0.25 + (Math.abs(z) > 2 ? 0.05 : 0); for (const w of [FRONT, REAR]) { const d = ARCH * ARCH - (z - w) ** 2; if (d > 0) y = Math.max(y, TYRE + Math.sqrt(d) - 0.01); } return y; };
/** Where the black cladding stops and paint begins. */
const clad = (z: number): number => { let y = 0.45; for (const w of [FRONT, REAR]) { const d = (ARCH + 0.06) ** 2 - (z - w) ** 2; if (d > 0) y = Math.max(y, TYRE + Math.sqrt(d) - 0.01); } return y; };

/** A sheet of points, `f(i, j)`, made into triangles that face the side `out` says. */
function sheet(nu: number, nv: number, f: (u: number, v: number) => P3, flip = false): BufferGeometry {
  const p: number[] = [], ix: number[] = []; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) p.push(...f(i / nu, j / nv));
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; if (flip) ix.push(a, a + 1, b, b, a + 1, b + 1); else ix.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: number, turn = 0): BufferGeometry => { const g = new BoxGeometry(w, h, d); if (turn) g.rotateY(turn); g.translate(x, y, z); return painted(g, c); };

/** Angle round the outline for a point `x` across the nose (or tail), or at `z` along the side. */
const ahead = (x: number, y: number, tail: boolean): number => { let a = 0, b = 1.2; const side = Math.sign(x) || 1, want = Math.abs(x); for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (plan(m, y)[0] < want) a = m; else b = m; } return side * (tail ? Math.PI - a : a); };
const abeam = (z: number, y: number, side: number): number => { let a = 0, b = Math.PI; for (let i = 0; i < 26; i++) { const m = (a + b) / 2; if (plan(m, y)[2] > z) a = m; else b = m; } return side * a; };
/** Something laid on the nose or tail: a quad whose corners are given across and up, standing `off` the paint. */
function face(q: readonly (readonly [number, number])[], colour: number, off: number, tail = false, n = 6): BufferGeometry {
  const [a, b, c, d] = q; return painted(sheet(n, 3, (u, v) => {
    const x = (a[0] + (b[0] - a[0]) * u) * (1 - v) + (d[0] + (c[0] - d[0]) * u) * v, y = (a[1] + (b[1] - a[1]) * u) * (1 - v) + (d[1] + (c[1] - d[1]) * u) * v, w = ahead(x, y, tail), p = plan(w, y);
    return [p[0] + Math.sin(w) * off * 0.5, y, p[2] + (tail ? -off : off)];
  }, tail), colour);
}
/** The same for a side: corners along and up. */
function flank(side: number, z0: number, z1: number, y0: number, y1: number, colour: number, off: number, n = 4): BufferGeometry {
  return painted(sheet(n, 3, (u, v) => { const y = y0 + (y1 - y0) * v, z = z0 + (z1 - z0) * u, p = plan(abeam(z, y, side), y); return [p[0] + side * off, y, z]; }, side < 0), colour);
}

/** The cabin: how far it reaches ahead, back and to the side at a height from sill (0) to roof (1). */
const cabin = (t: number): { a: number; b: number; w: number; y: number } => ({ a: 1.12 - 0.92 * t - 0.06 * t * t, b: -2.3 + 0.52 * t ** 1.5, w: 0.835 - 0.205 * t - 0.035 * t * t, y: 1.03 + 0.545 * t });
/** A point on its side at `z`, or on its front or back at `x`. */
function wall(t: number, z: number, side: number, off = 0): P3 { const c = cabin(t), m = (c.a + c.b) / 2, k = Math.abs((z - m) / ((c.a - c.b) / 2)); return [side * (c.w * (1 - 0.1 * Math.min(1, k) ** 4) + off), Math.max(c.y, belt(z) * (1 - t) + c.y * t), z]; }
function screen(t: number, x: number, back: boolean, off = 0): P3 { const c = cabin(t), k = Math.abs(x) / c.w, bow = 0.13 * k * k; return [x, c.y + (back ? 0.05 * (1 - t) : 0.02 * (1 - t)) + off * 0.5, back ? c.b + bow * 0.7 - off : c.a - bow + off]; }

interface Shapes { driver: BufferGeometry; gloss: BufferGeometry; matt: BufferGeometry; glass: BufferGeometry; wheel: BufferGeometry }
let shapes: Shapes | null = null;
/** A 2018 Outback: a tall estate car with rails on the roof and black cladding round its feet. */
function build(): Shapes {
  const gloss: BufferGeometry[] = [], matt: BufferGeometry[] = [], glass: BufferGeometry[] = [], driver: BufferGeometry[] = [], N = 176;
  // Sides, nose and tail in one skin, and the cladding under them. Points crowd toward the sides, where the arches are.
  const angle = (u: number): number => u * Math.PI * 2, skin = (lo: (z: number) => number, hi: (z: number) => number) => (u: number, v: number): P3 => { const a = angle(u), z = plan(a, 0.6)[2], y = lo(z) + (hi(z) - lo(z)) * v; return plan(a, y); };
  gloss.push(painted(sheet(N, 8, skin(clad, belt)), BLUE)); matt.push(painted(sheet(N, 3, skin(under, clad)), BLACK));
  // Bonnet and the shelf the cabin stands on, a little domed, with two creases.
  gloss.push(painted(sheet(N, 7, (u, v) => { const a = angle(u), [x, , z] = plan(a, belt(plan(a, 1)[2])), k = 1 - v, y = belt(z), dome = z > 0.9 ? 0.035 * (1 - k * k) : 0.01 * (1 - k); return [x * k, y + dome + (z > 1 && Math.abs(k - 0.57) < 0.08 ? 0.008 : 0), z]; }), BLUE));
  // Inside of the arches, and the floor.
  for (const z of [FRONT, REAR]) for (const s of [-1, 1]) { const g = new CylinderGeometry(ARCH + 0.02, ARCH + 0.02, 0.36, 18, 1, false); g.rotateZ(Math.PI / 2); g.translate(s * 0.66, TYRE, z); const p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) p.setY(i, Math.max(0.3, p.getY(i))); matt.push(painted(g, 0x050506)); }
  matt.push(box(1.5, 0.1, 4.2, 0, 0.3, 0, 0x08090a), box(1.36, 0.5, 1.6, 0, 0.62, 0, 0x0b0c0e));

  // Roof, pillars and glass.
  gloss.push(painted(sheet(18, 12, (u, v) => { const c = cabin(1), z = c.a + 0.02 + (c.b - 0.02 - c.a - 0.02) * u, k = v * 2 - 1, m = (c.a + c.b) / 2, e = Math.abs((z - m) / ((c.a - c.b) / 2)), w = c.w * (1 - 0.1 * Math.min(1, e) ** 4) + 0.012, bow = 0.13 * k * k; return [k * w, c.y + 0.055 * (1 - k * k) * (1 - 0.5 * e ** 4) - 0.004, u < 0.01 ? z - bow : u > 0.99 ? z + bow * 0.7 : z]; }), BLUE));
  const pane = (side: number, z0: (t: number) => number, z1: (t: number) => number, t0: number, t1: number, off: number, n = 8) => sheet(n, 6, (u, v) => { const t = t0 + (t1 - t0) * v; return wall(t, z0(t) + (z1(t) - z0(t)) * u, side, off); }, side > 0);
  for (const s of [-1, 1]) {
    const front = (t: number) => cabin(t).a - 0.108, back = (t: number) => cabin(t).b + 0.075;
    glass.push(painted(pane(s, front, back, 0, 1, 0, 14), 0x0c1114));
    // The pillar beside the windscreen, the black one between the doors, and the last two in paint.
    gloss.push(painted(pane(s, front, (t) => front(t) - 0.075, 0, 1, 0.008), BLUE), painted(pane(s, front, back, 0.93, 1, 0.01, 14), BLUE), painted(pane(s, (t) => -1.83 + 0.12 * t, back, 0, 1, 0.008), BLUE));
    matt.push(painted(pane(s, () => 0.02, () => -0.1, 0, 0.94, 0.007, 2), BLACK), painted(pane(s, () => -0.98, () => -1.06, 0, 0.94, 0.007, 2), BLACK), painted(pane(s, (t) => 0.72 - 0.1 * t, (t) => 0.69 - 0.1 * t, 0, 0.6, 0.007, 2), BLACK));
    gloss.push(painted(pane(s, (t) => front(t) - 0.12, () => -1.85, 0, 0.035, 0.012, 14), SILVER));
    // Rails.
    const rail = (z: number): P3 => [s * 0.585, 1.665, z]; matt.push(bar(...rail(0.0), ...rail(-1.6), 0.02, BLACK, 6)); for (const z of [0, -0.8, -1.6]) matt.push(bar(s * 0.585, 1.57, z + (z === 0 ? 0.09 : z === -1.6 ? -0.07 : 0), ...rail(z), 0.021, SILVER, 6));
  }
  // Rounded corners, where the sides meet the screens.
  for (const back of [false, true]) for (const s of [-1, 1]) for (let i = 0; i < 4; i++) gloss.push(bar(...screen(i / 4, s * cabin(i / 4).w * 0.905, back, -0.008), ...screen((i + 1) / 4, s * cabin((i + 1) / 4).w * 0.905, back, -0.008), 0.024, BLUE, 7));
  for (const back of [false, true]) {
    const g = (off: number, x0: number, x1: number, t0: number, t1: number) => sheet(10, 6, (u, v) => { const t = t0 + (t1 - t0) * v, c = cabin(t); return screen(t, (x0 + (x1 - x0) * u) * c.w * 0.905, back, off); }, back);
    glass.push(painted(g(0, -1, 1, 0, 1), 0x0c1114)); for (const s of [-1, 1]) gloss.push(painted(g(0.006, s > 0 ? 0.92 : -1, s > 0 ? 1 : -0.92, 0, 1), BLUE)); gloss.push(painted(g(0.006, -1, 1, 0.94, 1), BLUE));
    if (back) gloss.push(painted(g(0.006, -1, 1, 0, 0.16), BLUE));
  }
  // The lip over the back window.
  gloss.push(painted(sheet(10, 2, (u, v) => { const k = u * 2 - 1; return [k * 0.56, 1.6 + 0.02 * (1 - k * k) - 0.025 * v, -1.74 - 0.2 * v + 0.05 * k * k]; }), BLUE), painted(sheet(10, 1, (u, v) => { const k = u * 2 - 1; return [k * 0.56, 1.595 - 0.05 * v + 0.02 * (1 - k * k) * (1 - v), -1.935 + 0.1 * v + 0.05 * k * k]; }, true), BLACK));
  // Wipers.
  matt.push(bar(0.5, 1.075, 1.07, -0.12, 1.13, 1.02, 0.009, BLACK), bar(-0.1, 1.07, 1.1, -0.62, 1.12, 0.98, 0.009, BLACK));

  // The face: a six-sided grille with a bar through it, narrow lamps with a bracket of light, fog lamps in black corners.
  matt.push(face([[-0.36, 0.555], [0.36, 0.555], [0.46, 0.7], [-0.46, 0.7]], GRILLE, 0.008, false, 12), face([[-0.46, 0.7], [0.46, 0.7], [0.4, 0.84], [-0.4, 0.84]], GRILLE, 0.008, false, 12));
  gloss.push(face([[-0.46, 0.688], [0.46, 0.688], [0.46, 0.722], [-0.46, 0.722]], SILVER, 0.026, false, 12), face([[-0.41, 0.832], [0.41, 0.832], [0.4, 0.85], [-0.4, 0.85]], SILVER, 0.016, false, 12), face([[-0.37, 0.548], [0.37, 0.548], [0.375, 0.562], [-0.375, 0.562]], SILVER, 0.016, false, 12));
  for (let i = 0; i < 6; i++) { const y = [0.59, 0.622, 0.655, 0.752, 0.78, 0.808][i], w = y < 0.7 ? 0.37 + (y - 0.555) * 0.6 : 0.45 - (y - 0.7) * 0.42; matt.push(face([[-w, y], [w, y], [w, y + 0.009], [-w, y + 0.009]], 0x3a3d40, 0.016, false, 10)); }
  const badge = new IcosahedronGeometry(1, 2); badge.scale(0.075, 0.038, 0.014); badge.translate(0, 0.705, 2.4); gloss.push(painted(badge, 0x0b2f86));
  for (const [x, y, r] of [[0.032, 0.715, 0.01], [-0.012, 0.717, 0.006], [-0.035, 0.708, 0.006], [-0.028, 0.695, 0.006], [0.0, 0.692, 0.006], [0.02, 0.698, 0.006]]) { const g = new IcosahedronGeometry(r, 0); g.scale(1, 1, 0.4); g.translate(x, y, 2.414); gloss.push(painted(g, 0xe8ebee)); }
  matt.push(face([[-0.62, 0.3], [0.62, 0.3], [0.56, 0.47], [-0.56, 0.47]], 0x0d0e0f, 0.007, false, 14)); gloss.push(face([[-0.5, 0.3], [0.5, 0.3], [0.44, 0.345], [-0.44, 0.345]], SILVER, 0.02, false, 12));
  for (const s of [-1, 1]) {
    const m = (q: [number, number][]): [number, number][] => { const l = q.map(([x, y]): [number, number] => [s * x, y]); return s > 0 ? l : [l[1], l[0], l[3], l[2]]; };
    matt.push(face(m([[0.47, 0.69], [0.8, 0.715], [0.815, 0.845], [0.44, 0.815]]), 0x15181b, 0.007, false, 10), face(m([[0.58, 0.42], [0.78, 0.42], [0.8, 0.6], [0.66, 0.56]]), BLACK, 0.007));
    gloss.push(face(m([[0.49, 0.7], [0.76, 0.722], [0.76, 0.742], [0.485, 0.72]]), LAMP, 0.015), face(m([[0.475, 0.7], [0.505, 0.7], [0.49, 0.81], [0.46, 0.808]]), LAMP, 0.015, false, 2), face(m([[0.47, 0.79], [0.66, 0.806], [0.66, 0.824], [0.455, 0.806]]), LAMP, 0.015), face(m([[0.57, 0.745], [0.665, 0.752], [0.665, 0.79], [0.57, 0.782]]), 0xf4f7fa, 0.02));
    gloss.push(face(m([[0.72, 0.755], [0.79, 0.76], [0.8, 0.785], [0.73, 0.78]]), 0xd98a28, 0.011)); const fog = new CylinderGeometry(0.036, 0.036, 0.02, 14); fog.rotateX(Math.PI / 2); fog.translate(s * 0.7, 0.49, plan(ahead(0.7, 0.49, false), 0.49)[2] + 0.012); gloss.push(painted(fog, LAMP));
    // Lamps at the back that wrap round the corner, with a bracket of brighter red.
    gloss.push(face(m([[0.5, 0.845], [0.83, 0.82], [0.8, 1.03], [0.53, 1.03]]), RED, 0.008, true, 10), flank(s, -2.12, -2.32, 0.83, 1.02, RED, 0.007), face(m([[0.53, 0.865], [0.74, 0.85], [0.74, 0.875], [0.53, 0.89]]), 0xe8362f, 0.014, true), face(m([[0.53, 0.99], [0.74, 0.99], [0.74, 1.012], [0.54, 1.012]]), 0xe8362f, 0.014, true), face(m([[0.6, 0.91], [0.74, 0.905], [0.74, 0.965], [0.6, 0.965]]), 0xd9d6d2, 0.014, true));
    matt.push(face(m([[0.62, 0.47], [0.76, 0.47], [0.76, 0.5], [0.62, 0.5]]), 0x7a1012, 0.012, true));
    // Gaps round the doors, handles, mirrors and the strip along the sill.
    const gap = (z: number, y0 = 0.47) => matt.push(flank(s, z + 0.005, z - 0.005, y0, belt(z) - 0.01, 0x04060c, 0.002, 1)); gap(0.92, 0.6); gap(-0.05); gap(-1.02, 0.86); matt.push(flank(s, 0.9, -0.94, 0.462, 0.47, 0x04060c, 0.002, 12));
    gloss.push(flank(s, 0.88, -0.8, 0.335, 0.362, SILVER, 0.01, 12)); for (const z of [0.2, -0.76]) gloss.push(flank(s, z + 0.1, z - 0.1, 0.885, 0.912, BLUE, 0.032, 2), flank(s, z + 0.1, z - 0.1, 0.878, 0.885, 0x05070d, 0.02, 2));
    const mirror = new IcosahedronGeometry(1, 2); mirror.scale(0.12, 0.078, 0.06); mirror.translate(s * 0.98, 1.09, 0.66); gloss.push(painted(mirror, BLUE)); matt.push(bar(s * 0.8, 1.03, 0.66, s * 0.94, 1.06, 0.66, 0.022, BLACK)); const back = new CylinderGeometry(0.075, 0.075, 0.012, 14); back.rotateX(Math.PI / 2); back.scale(1.3, 0.8, 1); back.translate(s * 0.98, 1.09, 0.606); gloss.push(painted(back, 0x8b949b));
  }
  // The back door: its seams, a strip over the plate, the plate with nothing on it, and black under the bumper.
  matt.push(face([[-0.31, 0.68], [0.31, 0.68], [0.31, 0.85], [-0.31, 0.85]], 0x0a2566, 0.004, true), face([[-0.7, 0.3], [0.7, 0.3], [0.74, 0.46], [-0.74, 0.46]], BLACK, 0.008, true, 12), face([[-0.66, 0.612], [0.66, 0.612], [0.66, 0.622], [-0.66, 0.622]], 0x04060c, 0.003, true, 12));
  gloss.push(face([[-0.36, 0.855], [0.36, 0.855], [0.36, 0.885], [-0.36, 0.885]], SILVER, 0.016, true, 8), face([[-0.155, 0.695], [0.155, 0.695], [0.155, 0.84], [-0.155, 0.84]], 0xe6e6e0, 0.012, true));
  const tail = badge.clone(); tail.translate(0, 0.255, -4.79); gloss.push(painted(tail, 0x0b2f86)); for (const s of [-1, 1]) gloss.push(bar(s * 0.55, 0.3, -2.25, s * 0.55, 0.3, -2.43, 0.035, SILVER, 10));

  // Somebody at the wheel, on the left: a cap, dark glasses and a grip that has gone white.
  const seat = (x: number, z: number) => matt.push(box(0.48, 0.62, 0.13, x, 1.0, z, 0x26282b), box(0.26, 0.17, 0.1, x, 1.38, z - 0.03, 0x26282b)); seat(0.37, -0.2); seat(-0.37, -0.2); matt.push(box(1.2, 0.55, 0.13, 0, 0.98, -1.1, 0x26282b), box(1.45, 0.16, 0.32, 0, 1.0, 0.72, 0x1a1c1e));
  const round = (r: number, x: number, y: number, z: number, c: number, sx = 1, sy = 1, sz = 1) => { const g = new IcosahedronGeometry(r, 2); g.scale(sx, sy, sz); g.translate(x, y, z); driver.push(painted(g, c)); };
  round(0.21, 0.37, 1.02, -0.05, 0x8f9499, 1.1, 1.25, 0.7); round(0.105, 0.37, 1.36, 0.06, 0xc99473, 0.88, 1.12, 1); round(0.112, 0.37, 1.405, 0.05, 0x20242a, 0.92, 0.72, 1.02); driver.push(box(0.15, 0.014, 0.1, 0.37, 1.4, 0.19, 0x20242a), box(0.16, 0.035, 0.02, 0.37, 1.372, 0.155, 0x08090a));
  for (const s of [-1, 1]) { driver.push(bar(0.37 + s * 0.2, 1.14, -0.02, 0.37 + s * 0.19, 1.02, 0.22, 0.045, 0x8f9499, 6), bar(0.37 + s * 0.19, 1.02, 0.22, 0.37 + s * 0.14, 1.12, 0.44, 0.036, 0xc99473, 6)); round(0.045, 0.37 + s * 0.14, 1.13, 0.46, 0xd9ab8d); }
  const rim = new TorusGeometry(0.17, 0.016, 6, 22); rim.rotateX(-0.42); rim.translate(0.37, 1.08, 0.48); matt.push(painted(rim, 0x101113));

  // One wheel: five double spokes over black.
  const tyre = new CylinderGeometry(TYRE, TYRE, 0.19, 34); tyre.rotateZ(Math.PI / 2); const shoulder = new TorusGeometry(TYRE - 0.05, 0.052, 8, 34); shoulder.rotateY(Math.PI / 2);
  const w: BufferGeometry[] = [painted(tyre, RUBBER)]; for (const s of [-1, 1]) {
    w.push(painted(shoulder.clone().translate(s * 0.062, 0, 0), RUBBER)); const well = new CylinderGeometry(0.222, 0.222, 0.012, 26); well.rotateZ(Math.PI / 2); well.translate(s * 0.106, 0, 0); w.push(painted(well, 0x0c0d0e)); const lip = new TorusGeometry(0.222, 0.012, 6, 30); lip.rotateY(Math.PI / 2); lip.translate(s * 0.113, 0, 0); w.push(painted(lip, SILVER)); const hub = new CylinderGeometry(0.045, 0.052, 0.03, 14); hub.rotateZ(Math.PI / 2); hub.translate(s * 0.117, 0, 0); w.push(painted(hub, SILVER));
    for (let i = 0; i < 5; i++) for (const k of [-1, 1]) { const g = new BoxGeometry(0.018, 0.2, 0.03); g.translate(s * 0.118, 0.125, 0); g.rotateX((i / 5) * Math.PI * 2 + k * 0.17); w.push(painted(g, SILVER)); }
  }
  return shapes = { driver: mergeGeometries(driver)!, gloss: mergeGeometries(gloss)!, matt: mergeGeometries(matt)!, glass: mergeGeometries(glass)!, wheel: mergeGeometries(w)! };
}

/** The homeowner's car, in seven draw calls, or eight with somebody in it. */
export class Outback {
  readonly group = new Group(); readonly shade: Mesh; private readonly wheels: { turn: Group; spin: Mesh; front: boolean }[] = []; private readonly body = new Group(); private readonly driver: Mesh;
  constructor() {
    const s = shapes ?? build(), gloss = new MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.15, side: DoubleSide }), matt = new MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: DoubleSide }), glass = new MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.74, side: DoubleSide });
    this.driver = new Mesh(s.driver, matt); const pane = new Mesh(s.glass, glass); pane.renderOrder = 2; this.body.add(new Mesh(s.gloss, gloss), new Mesh(s.matt, matt), this.driver, pane); this.group.add(this.body);
    for (const front of [true, false]) for (const k of [-1, 1]) { const turn = new Group(), spin = new Mesh(s.wheel, matt); turn.position.set(k * TRACK, TYRE, front ? FRONT : REAR); turn.add(spin); this.group.add(turn); this.wheels.push({ turn, spin, front }); }
    this.shade = shadow(); this.shade.scale.set(3.2, 1, 6.4);
  }
  set manned(on: boolean) { this.driver.visible = on; }
  /** `roll` turns the wheels and `steer` points the front ones, in radians. `dive` and `lean` tip the body on its springs. */
  pose(roll: number, steer: number, dive = 0, lean = 0): void { for (const w of this.wheels) { w.spin.rotation.x = roll; if (w.front) w.turn.rotation.y = steer; } this.body.rotation.set(dive, 0, lean); }
}
