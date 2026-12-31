import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, Euler, Group, InstancedMesh, type Material, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Course } from '../course/course';
import { SHAPE, type Road, type Vehicle } from '../course/roads';

/** Everything on the public roads: cars, pickups, vans and tractor-trailers, one instanced mesh for each part of each body, and the paint on the asphalt. */

type P3 = readonly [number, number, number];
type Parts = { paint: BufferGeometry[]; trim: BufferGeometry[]; lamps: BufferGeometry[] };
const PAINT = 0xffffff, BLACK = 0x141517, GLASS = 0x10161a, RUBBER = 0x101011, ALLOY = 0x9a9ea3, WHITE = 0xfff6df, RED = 0xb01316, AMBER = 0xe08a1e;

function coloured(g: BufferGeometry, hex: number): BufferGeometry {
  const o = g.index ? g.toNonIndexed() : g, n = o.getAttribute('position').count, c = new Color(hex), rgb = new Float32Array(n * 3); for (let i = 0; i < n; i++) rgb.set([c.r, c.g, c.b], i * 3);
  o.deleteAttribute('uv'); o.setAttribute('color', new BufferAttribute(rgb, 3)); if (!o.getAttribute('normal')) o.computeVertexNormals(); return o;
}
/** A sheet of points in rows, shaded smoothly. */
function sheet(rows: readonly (readonly P3[])[], hex: number, flip = false): BufferGeometry {
  const p: number[] = [], ix: number[] = [], m = rows[0].length; for (const r of rows) for (const q of r) p.push(...q);
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < m; j++) { const a = i * m + j, b = a + m; if (flip) ix.push(a, a + 1, b, b, a + 1, b + 1); else ix.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.setIndex(ix); g.computeVertexNormals(); return coloured(g, hex);
}
const box = (w: number, y0: number, y1: number, z0: number, z1: number, hex: number, x = 0): BufferGeometry => { const g = new BoxGeometry(w, y1 - y0, z1 - z0); g.translate(x, (y0 + y1) / 2, (z0 + z1) / 2); return coloured(g, hex); };
const quad = (a: P3, b: P3, c: P3, d: P3, hex: number): BufferGeometry => sheet([[a, b], [d, c]], hex, true);
const both = (f: (s: 1 | -1) => void): void => { f(1); f(-1); };

/** A tyre with its rim, and the dark arch behind it. */
function wheel(out: Parts, x: number, z: number, r: number, wide: number, arch = r + 0.07): void {
  const s = Math.sign(x), disc = (radius: number, thick: number, at: number, hex: number, sides: number) => { const g = new CylinderGeometry(radius, radius, thick, sides); g.rotateZ(Math.PI / 2); g.translate(at, r, z); return coloured(g, hex); };
  if (arch) out.trim.push(disc(arch, 0.05, x + s * (wide / 2 - 0.045), 0x050506, 22)); out.trim.push(disc(r, wide, x, RUBBER, 22), disc(r * 0.64, 0.02, x + s * (wide / 2 + 0.004), ALLOY, 14), disc(r * 0.2, 0.03, x + s * (wide / 2 + 0.006), BLACK, 8));
  for (let i = 0; i < 5; i++) { const g = new BoxGeometry(0.012, r * 0.4, r * 0.16); g.translate(0, r * 0.4, 0); g.rotateX((i / 5) * Math.PI * 2 + 0.6); g.translate(x + s * (wide / 2 + 0.012), r, z); out.trim.push(coloured(g, 0x3a3c40)); }
}

interface Body { half: number; nose: number; tail: number; sill: number; hood: number; belt: number; roof: number; /** Foot and head of the windscreen, then head and foot of the back window. */ glass: readonly [number, number, number, number]; axles: readonly [number, number]; tyre: number; bed?: boolean }
/** A car from its proportions: a rounded lower body, a cabin of glass with painted pillars, lamps, plates and mirrors. */
function carBody(b: Body): Parts {
  const out: Parts = { paint: [], trim: [], lamps: [] }, [f0, f1, r1, r0] = b.glass, long = b.nose - b.tail;
  // Height of the shoulder at a distance along, and how far the sides come in toward the ends.
  const deck = b.bed ? b.belt : b.belt - 0.05, top = (z: number) => (z > f0 ? b.hood + (b.belt - b.hood) * Math.max(0, 1 - ((z - f0) / (b.nose - f0)) ** 1.6) : z < r0 ? deck : b.belt), wide = (z: number) => { const k = Math.abs((z - (b.nose + b.tail) / 2) / (long / 2)); return b.half * (1 - 0.13 * k ** 7); };
  const n = 22, stations = Array.from({ length: n + 1 }, (_, i) => b.nose - (long * i) / n), section = (z: number, s: number): P3[] => { const w = wide(z), t = top(z); return [[s * (w - 0.07), b.sill, z], [s * (w - 0.01), b.sill + 0.12, z], [s * w, (b.sill + t) / 2, z], [s * (w - 0.015), t - 0.16, z], [s * (w - 0.07), t - 0.03, z], [s * (w - 0.17), t, z]]; };
  both((s) => out.paint.push(sheet(stations.map((z) => section(z, s)), PAINT, s < 0)));
  const across = (z0: number, z1: number, dome: number, hex = PAINT) => sheet(Array.from({ length: 7 }, (_, i) => { const z = z0 + ((z1 - z0) * i) / 6; return Array.from({ length: 7 }, (_, j): P3 => { const k = j / 3 - 1; const bow = 1 - k * k, end = i === 0 && z0 === b.nose ? 1 : i === 6 && z1 === b.tail ? -1 : 0; return [-k * (wide(z) - 0.17), top(z) + (end ? 0 : dome * bow), z + end * 0.07 * bow]; }); }), hex);
  out.paint.push(across(b.nose, f0 - 0.02, 0.03)); if (r0 > b.tail) out.paint.push(across(r0 + 0.02, b.tail, 0.015));
  for (const [z, d] of [[b.nose, 1], [b.tail, -1]] as const) { const e = section(z, 1), rows = e.map(([x, y]): P3[] => Array.from({ length: 7 }, (_, j) => { const k = 1 - j / 3; return [k * x, y, z + d * 0.07 * (1 - k * k)]; })); out.paint.push(sheet(rows, PAINT, d < 0)); }
  out.trim.push(box(b.half * 1.6, b.sill - 0.06, b.sill + 0.05, b.tail + 0.15, b.nose - 0.15, 0x08090a)); both((s) => out.trim.push(box(0.03, b.sill, b.sill + 0.09, b.axles[1] + 0.45, b.axles[0] - 0.45, BLACK, s * (b.half - 0.015))));
  // The cabin.
  const wb = b.half - 0.13, wt = b.half - 0.31, y0 = b.belt - 0.01, y1 = b.roof - 0.05, side = (s: number, k: number, z: number, off = 0): P3 => [s * (wb + (wt - wb) * k + off), y0 + (y1 - y0) * k, z], front = (k: number) => f0 + (f1 - f0) * k, back = (k: number) => r0 + (r1 - r0) * k;
  both((s) => {
    const pane = (za: (k: number) => number, zb: (k: number) => number, k0: number, k1: number, off: number, hex: number) => { const q: [P3, P3, P3, P3] = [side(s, k0, za(k0), off), side(s, k0, zb(k0), off), side(s, k1, zb(k1), off), side(s, k1, za(k1), off)]; return s > 0 ? quad(q[0], q[1], q[2], q[3], hex) : quad(q[1], q[0], q[3], q[2], hex); };
    out.trim.push(pane(front, back, 0, 1, 0, GLASS)); out.paint.push(pane(front, (k) => front(k) - 0.09, 0, 1, 0.006, PAINT), pane((k) => back(k) + (b.bed ? 0.12 : 0.24 - 0.1 * k), back, 0, 1, 0.006, PAINT), pane(front, back, 0.92, 1, 0.007, PAINT));
    const post = (f1 + r1) / 2 + 0.06; out.trim.push(pane(() => post + 0.045, () => post - 0.045, 0, 0.94, 0.005, BLACK)); if (!b.bed && b.roof > 1.6) out.trim.push(pane(() => post - 0.95, () => post - 1.03, 0, 0.94, 0.005, BLACK));
    // Gaps round the doors, handles, and a mirror on its stalk.
    for (const z of [f0 - 0.12, post, ...(b.bed ? [] : [post - 0.92])]) out.trim.push(box(0.006, b.sill + 0.16, b.belt - 0.14, z - 0.006, z + 0.006, 0x050506, s * b.half)); for (const z of [post + 0.17, ...(b.bed ? [] : [post - 0.74])]) out.trim.push(box(0.03, b.belt - 0.2, b.belt - 0.17, z - 0.09, z + 0.09, 0x2a2b2d, s * b.half));
    out.paint.push(box(0.2, b.belt + 0.01, b.belt + 0.15, f0 - 0.42, f0 - 0.33, PAINT, s * (b.half + 0.06))); out.trim.push(box(0.17, b.belt + 0.025, b.belt + 0.135, f0 - 0.427, f0 - 0.418, 0x8fa0ab, s * (b.half + 0.06)));
  });
  for (const [z, d] of [[front, 1], [back, -1]] as const) {
    const pane = (w: number, k0: number, k1: number, off: number, hex: number, x = 0) => { const q: P3[] = [[x - w, k0, 0], [x + w, k0, 0], [x + w, k1, 0], [x - w, k1, 0]].map(([k, h]): P3 => [k * (wb + (wt - wb) * h), y0 + (y1 - y0) * h + off * 0.4, z(h) + d * off]); return d > 0 ? quad(q[0], q[1], q[2], q[3], hex) : quad(q[1], q[0], q[3], q[2], hex); };
    out.trim.push(pane(1, 0, 1, 0, GLASS)); out.paint.push(pane(0.045, 0, 1, 0.007, PAINT, 0.955), pane(0.045, 0, 1, 0.007, PAINT, -0.955), pane(1, 0.93, 1, 0.008, PAINT));
  }
  out.paint.push(sheet(Array.from({ length: 7 }, (_, i) => { const z = f1 + ((r1 - f1) * i) / 6, e = Math.abs(i / 3 - 1); return Array.from({ length: 7 }, (_, j): P3 => { const k = j / 3 - 1; return [-k * (wt + 0.01), y1 + 0.055 * (1 - k * k) * (1 - 0.6 * e ** 3), z]; }); }), PAINT));
  // A pickup's bed is a dark tub between its sides.
  if (b.bed) { out.trim.push(box(b.half * 1.56, b.belt - 0.02, b.belt + 0.012, b.tail + 0.13, r0 - 0.12, 0x0c0d0e)); both((s) => out.paint.push(box(0.09, b.belt - 0.05, b.belt + 0.06, b.tail + 0.05, r0 - 0.05, PAINT, s * (b.half - 0.13)))); out.paint.push(box(b.half * 1.6, b.belt - 0.05, b.belt + 0.06, b.tail + 0.02, b.tail + 0.09, PAINT)); }
  // Grille, bumpers, lamps and plates.
  const n0 = b.nose + 0.035, t0 = b.tail - 0.035, h = b.hood; out.trim.push(box(b.half * 0.95, h - 0.3, h - 0.12, n0 - 0.05, n0 + 0.045, 0x0b0c0d), box(b.half * 1.5, b.sill, b.sill + 0.16, n0 - 0.12, n0 + 0.02, BLACK), box(b.half * 1.5, b.sill, b.sill + 0.16, t0 - 0.02, t0 + 0.12, BLACK), box(b.half * 0.95, h - 0.215, h - 0.2, n0 + 0.04, n0 + 0.052, 0xb9bec3), box(0.42, b.sill + 0.2, b.sill + 0.33, t0 - 0.05, t0 + 0.03, 0xe9e7df));
  both((s) => { const x = s * b.half * 0.69; out.trim.push(box(0.36, h - 0.25, h - 0.09, n0 - 0.16, n0 + 0.004, 0x1a1c1f, x)); out.lamps.push(box(0.23, h - 0.21, h - 0.125, n0 - 0.12, n0 + 0.012, WHITE, x), box(0.34, b.belt - 0.29, b.belt - 0.13, t0 + 0.004, t0 + 0.16, RED, x)); out.trim.push(box(0.09, h - 0.21, h - 0.13, n0 - 0.12, n0 + 0.008, AMBER, s * b.half * 0.87)); for (const z of b.axles) wheel(out, s * (b.half - 0.12), z, b.tyre, 0.23); });
  return out;
}
/** A delivery van: a tall slab-sided box with a short raked nose. */
function van(): Parts {
  const out: Parts = { paint: [], trim: [], lamps: [] }, w = 1.02, side: [number, number][] = [[2.95, 0.42], [2.95, 0.92], [2.72, 1.12], [2.02, 2.28], [1.8, 2.52], [-2.95, 2.52], [-2.95, 0.42]], at = (s: number, [z, y]: [number, number]): P3 => [s * (y > 1.2 ? w - 0.09 * ((y - 1.2) / 1.3) : w), y, z];
  both((s) => { const p = side.map((q) => at(s, q)); for (let i = 1; i + 1 < p.length; i++) out.paint.push(s > 0 ? sheet([[p[0], p[i + 1]], [p[0], p[i]]], PAINT, true) : sheet([[p[0], p[i + 1]], [p[0], p[i]]], PAINT)); });
  for (let i = 0; i + 1 < side.length; i++) { const a = side[i], b = side[i + 1]; if (i === 2) { const m = (k: number, x: number): P3 => { const q: [number, number] = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], c = at(1, q); return [x * c[0], c[1], c[2]]; }; out.trim.push(quad(m(0, -1), m(0, 1), m(1, 1), m(1, -1), GLASS)); } else out.paint.push(quad(at(-1, a), at(1, a), at(1, b), at(-1, b), PAINT)); }
  both((s) => {
    const x = s * (w + 0.004), g: P3[] = [[x, 1.2, 2.56], [x, 1.2, 1.3], [s * (w - 0.055), 2.05, 1.3], [s * (w - 0.055), 2.05, 2.08]]; out.trim.push(s > 0 ? quad(g[0], g[1], g[2], g[3], GLASS) : quad(g[1], g[0], g[3], g[2], GLASS)); for (const z of [1.18, -0.35]) out.trim.push(box(0.008, 0.6, 2.2, z - 0.006, z + 0.006, 0x08090a, s * (w - 0.004))); out.trim.push(box(0.02, 1.2, 1.24, -1.9, 1.1, 0x18191b, s * w));
    out.trim.push(box(0.16, 1.25, 1.62, 2.2, 2.3, BLACK, s * (w + 0.12)), box(0.3, 0.72, 0.98, 2.8, 2.965, 0x1a1c1f, s * 0.8)); out.lamps.push(box(0.2, 0.78, 0.94, 2.8, 2.975, WHITE, s * 0.8), box(0.13, 0.95, 1.45, -2.97, -2.8, RED, s * 0.93)); for (const z of [1.95, -1.75]) wheel(out, s * (w - 0.12), z, 0.35, 0.23);
  });
  out.trim.push(box(1.1, 0.62, 0.86, 2.8, 2.97, 0x0b0c0d), box(1.98, 0.4, 0.6, 2.8, 2.99, BLACK), box(1.98, 0.4, 0.58, -3, -2.8, BLACK), box(0.012, 0.6, 2.4, -2.962, -2.945, 0x08090a), box(0.5, 0.68, 0.8, -2.97, -2.94, 0xe9e7df), box(1.8, 0.3, 0.42, -2.8, 2.8, 0x08090a)); both((s) => out.trim.push(box(0.62, 1.55, 2.15, -2.962, -2.945, GLASS, s * 0.44)));
  return out;
}
/** A tractor and its trailer: the box is the paint. */
function truck(): Parts {
  const out: Parts = { paint: [], trim: [], lamps: [] }; out.paint.push(box(2.56, 1.18, 4.05, -9.5, 4.1, PAINT)); for (let z = -9; z < 4; z += 0.82) both((s) => out.trim.push(box(0.012, 1.25, 3.98, z, z + 0.03, 0xb9bbb9, s * 1.283))); out.trim.push(box(2.58, 1.12, 1.22, -9.5, 4.1, 0x8d9094), box(2.2, 0.95, 1.14, -9.2, 4, 0x1b1c1e), box(0.03, 1.25, 3.98, -9.53, -9.49, 0x77797b), box(2.3, 0.5, 0.62, -9.5, -9.38, BLACK));
  // The tractor: sleeper, cab, a long square bonnet, a chrome bumper and two stacks.
  const cab = 0x1e3f6f; out.trim.push(box(2.42, 1.05, 3.75, 4.55, 6.0, cab), box(2.3, 1.05, 2.0, 6.0, 7.05, cab), box(2.02, 2.0, 2.9, 6.0, 6.4, GLASS), box(1.7, 0.98, 1.82, 7.0, 8.12, cab), box(1.1, 0.9, 1.72, 8.1, 8.17, 0xa9aeb3), box(2.44, 0.42, 0.8, 7.95, 8.2, 0xb9bec3), box(1.1, 0.7, 0.95, 3.2, 8, 0x1b1c1e));
  out.trim.push(quad([-1.05, 2.0, 7.02], [1.05, 2.0, 7.02], [1, 2.88, 6.5], [-1, 2.88, 6.5], GLASS), quad([-1.06, 2.86, 6.52], [1.06, 2.86, 6.52], [1.18, 3.75, 5.95], [-1.18, 3.75, 5.95], cab));
  both((s) => {
    const p: P3[] = [[s * 1.12, 2.0, 7.02], [s * 1.12, 2.0, 6.05], [s * 1.08, 2.88, 6.05], [s * 1.06, 2.88, 6.5]]; out.trim.push(s > 0 ? quad(p[0], p[1], p[2], p[3], GLASS) : quad(p[1], p[0], p[3], p[2], GLASS));
    for (const z of [-8.45, -7.2, 3.35, 4.65]) wheel(out, s * 1.0, z, 0.51, 0.52, 0); wheel(out, s * 1.02, 7.35, 0.51, 0.3, 0.56); out.trim.push(box(0.5, 1.05, 1.2, 6.8, 7.95, cab, s * 0.98), box(0.1, 0.45, 1.05, 5.2, 6.5, 0xaeb3b8, s * 1.12), box(0.16, 2.05, 2.75, 7.0, 7.1, BLACK, s * 1.32)); const g = new CylinderGeometry(0.075, 0.075, 2.7, 10); g.translate(s * 1.12, 2.7, 4.48); out.trim.push(coloured(g, 0xc3c8cc));
    out.lamps.push(box(0.26, 1.08, 1.28, 7.9, 7.98, WHITE, s * 1.0), box(0.3, 0.5, 0.6, -9.53, -9.47, RED, s * 0.95), box(0.1, 3.9, 3.98, -9.52, -9.47, RED, s * 1.1)); for (let i = 0; i < 3; i++) out.lamps.push(box(0.09, 3.76, 3.82, 5.85, 5.95, AMBER, s * i * 0.42));
  });
  return out;
}
const SEDAN: Body = { half: 0.91, nose: 2.21, tail: -2.21, sill: 0.27, hood: 0.8, belt: 0.95, roof: 1.46, glass: [0.98, 0.22, -0.98, -1.72], axles: [1.36, -1.36], tyre: 0.33 };
const SUV: Body = { half: 0.91, nose: 2.21, tail: -2.21, sill: 0.33, hood: 0.96, belt: 1.09, roof: 1.72, glass: [1.02, 0.42, -1.82, -2.14], axles: [1.36, -1.34], tyre: 0.37 };
const PICKUP: Body = { half: 0.91, nose: 2.21, tail: -2.21, sill: 0.42, hood: 1.02, belt: 1.14, roof: 1.79, glass: [0.98, 0.4, -0.68, -0.76], axles: [1.42, -1.34], tyre: 0.39, bed: true };
/** Colours of cars on the road, by how common they are, and of trailers. */
const HUES = [0xf0f0ee, 0xf0f0ee, 0x17181a, 0x17181a, 0x55595d, 0x55595d, 0xa9adb1, 0xa9adb1, 0x1d3557, 0x7b1518, 0x2f4030, 0x8b7b64], BOXES = [0xf2f1ec, 0xe6e5df, 0xf2f1ec, 0x2b4a7a, 0xb8322a];
const pick = <T>(l: readonly T[], k: number): T => l[Math.min(l.length - 1, Math.floor(k * l.length))];

/** How far off anybody is still drawn, in metres. */
const SIGHT = 1500;
export class TrafficView {
  readonly group = new Group(); private readonly fleets: { of: Vehicle[]; meshes: InstancedMesh[]; shade: InstancedMesh }[] = [];
  constructor(course: Course) {
    const paint = new MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.25 }), trim = new MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.1 }), lamp = new MeshBasicMaterial({ vertexColors: true }), dark = new MeshBasicMaterial({ map: blot(), transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.group.name = 'traffic'; const all = course.roads!.traffic.vehicles, cars = all.filter((v) => v.kind === 'car'), style = (v: Vehicle) => (v.hue * 7.13) % 1, left = (v: Vehicle) => !!v.road.data.left;
    for (const [of, build] of [[cars.filter((v) => style(v) < (left(v) ? 0.62 : 0.42)), () => carBody(SEDAN)], [cars.filter((v) => style(v) >= (left(v) ? 0.62 : 0.42) && (left(v) || style(v) < 0.78)), () => carBody(SUV)], [cars.filter((v) => !left(v) && style(v) >= 0.78), () => carBody(PICKUP)], [all.filter((v) => v.kind === 'van'), van], [all.filter((v) => v.kind === 'truck'), truck]] as [Vehicle[], () => Parts][]) {
      if (!of.length) continue; const parts = build(), { nose, tail, half } = SHAPE[of[0].kind], make = (g: BufferGeometry, m: Material) => { const mesh = new InstancedMesh(g, m, of.length); mesh.frustumCulled = false; mesh.count = 0; mesh.userData.moves = true; this.group.add(mesh); return mesh; };
      const flat = new PlaneGeometry(half * 2 + 0.9, nose - tail + 0.9); flat.rotateX(-Math.PI / 2); flat.translate(0, 0.045, (nose + tail) / 2);
      const meshes = [make(mergeGeometries(parts.paint), paint), make(mergeGeometries(parts.trim), trim), make(mergeGeometries(parts.lamps), lamp)], shade = make(flat, dark); meshes[0].receiveShadow = true; shade.renderOrder = -1; of.forEach((_, i) => meshes[0].setColorAt(i, WHITEST)); this.fleets.push({ of, meshes, shade });
    }
    const lines = markings(course); if (lines) this.group.add(lines);
  }
  /** Puts everybody where the traffic says they are. */
  show(eye: { x: number; z: number }): void {
    for (const { of, meshes, shade } of this.fleets) {
      let n = 0; for (const v of of) {
        if (!v.out || Math.hypot(v.x - eye.x, v.z - eye.z) > SIGHT) continue; M.compose(AT.set(v.x, v.y, v.z), Q.setFromEuler(E.set(-v.pitch, v.yaw, v.roll, 'YXZ')), ONE); for (const m of meshes) m.setMatrixAt(n, M); shade.setMatrixAt(n, M); meshes[0].setColorAt(n, C.set(pick(v.kind === 'truck' ? BOXES : v.kind === 'van' ? BOXES.slice(0, 4) : HUES, v.hue))); n++;
      }
      for (const m of [...meshes, shade]) { m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; } meshes[0].instanceColor!.needsUpdate = true;
    }
  }
}
const M = new Matrix4(), AT = new Vector3(), Q = new Quaternion(), E = new Euler(), ONE = new Vector3(1, 1, 1), C = new Color(), WHITEST = new Color(0xffffff);
/** The dark patch under a car. */
function blot(): CanvasTexture {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d')!, d = g.createImageData(64, 128);
  for (let y = 0, i = 3; y < 128; y++) for (let x = 0; x < 64; x++, i += 4) { const u = Math.max(0, (Math.abs(x - 31.5) - 17) / 14.5), v = Math.max(0, (Math.abs(y - 63.5) - 48) / 15.5), k = Math.max(0, 1 - Math.hypot(u, v)); d.data[i] = 255 * k * k * (3 - 2 * k); }
  g.putImageData(d, 0, 0); return new CanvasTexture(c);
}
/** Lines painted on the wider roads: yellow down the middle in America, white elsewhere, dashes between lanes going the same way. */
function markings(course: Course): Mesh | null {
  const pos: number[] = [], rgb: number[] = [], yellow = new Color(0xc79a2e), white = new Color(0xd2d0c8);
  const strip = (road: Road, r: number, half: number, colour: Color, dash: number, gap: number) => {
    const w = road.way, step = dash || 4; for (let s = 0; s + step < w.length; s += step + gap) {
      const n = Math.ceil(step / 2), points = Array.from({ length: n + 1 }, (_, i) => w.at(s + (step * i) / n)), at = (i: number, o: number): P3 => { const q = points[i], x = q.x - q.uz * (r + o), z = q.z + q.ux * (r + o); return [x, course.stand(x, z, road.level(s + (step * i) / n) + 0.3) + 0.03, z]; };
      if (points.some((q) => { const x = q.x - q.uz * r, z = q.z + q.ux * r; return course.surface(x, z) !== 'path' && course.structures.floor(x, z, course.height(x, z) + 99)?.kind !== 'path'; })) continue;
      for (let i = 0; i < n; i++) for (const q of [at(i, half), at(i + 1, -half), at(i, -half), at(i, half), at(i + 1, half), at(i + 1, -half)]) { pos.push(...q); rgb.push(colour.r, colour.g, colour.b); }
    }
  };
  for (const road of course.roads!.list) {
    const d = road.data; if (d.raised || d.half < 5) continue; const lanes = [...d.lanes].sort((a, b) => a - b), us = !d.left && course.data.longitude < -30;
    if (!d.single) { if (us) { strip(road, 0.13, 0.06, yellow, 0, 0); strip(road, -0.13, 0.06, yellow, 0, 0); } else strip(road, 0, 0.06, white, 4, 5); }
    for (let i = 1; i < lanes.length; i++) if (d.single || lanes[i] * lanes[i - 1] > 0) strip(road, (lanes[i] + lanes[i - 1]) / 2, 0.06, white, 3, 9);
  }
  if (!pos.length) return null; const g = new BufferGeometry(), up = new Float32Array(pos.length); for (let i = 1; i < up.length; i += 3) up[i] = 1; g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(up, 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(rgb), 3));
  const m = new Mesh(g, new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })); m.receiveShadow = true; return m;
}
