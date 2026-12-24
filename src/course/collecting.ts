import type { Course } from './course';
import { rangeLine } from './practice';

/** Metres between the squares a route is planned on, the room a collector needs round its middle, and how near the tee it comes. */
const CELL = 2, ROOM = 2.5, NEAR = 46, FAR = 205;
/** Up and down the range in this order, so every turn is wide enough to drive. */
const LANES = [0, 2, 1, 3];
/** Metres of depth under which a range is short. */
const SHORT = 80;

/** A closed route over the range, driven for ever. */
export class Lap {
  readonly length: number;
  private readonly along: number[] = [0];
  constructor(readonly points: readonly (readonly [number, number])[]) {
    const n = points.length; for (let i = 1; i <= n; i++) this.along.push(this.along[i - 1] + Math.hypot(points[i % n][0] - points[i - 1][0], points[i % n][1] - points[i - 1][1]));
    this.length = this.along[n];
  }
  at(s: number): { x: number; z: number } {
    const n = this.points.length, d = ((s % this.length) + this.length) % this.length; let lo = 0, hi = n;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (this.along[mid] <= d) lo = mid; else hi = mid; }
    const a = this.points[lo], b = this.points[(lo + 1) % n], k = (d - this.along[lo]) / Math.max(1e-6, this.along[lo + 1] - this.along[lo]);
    return { x: a[0] + (b[0] - a[0]) * k, z: a[1] + (b[1] - a[1]) * k };
  }
}

/** True where a ball collector can stand: mown or bare ground, clear of trees, flags, boards, bunkers, water, greens and steep banks. */
export function drivable(course: Course, x: number, z: number, room = ROOM, tall = 0.25, steep = 0.3): boolean {
  const c = course, f = c.fields, s = c.surface(x, z); if (!['fairway', 'rough', 'waste', 'native', 'fringe'].includes(s) || c.outOfBounds(x, z)) return false;
  if (f.water.bilinear(x, z) > -room - 0.5 || f.sand.bilinear(x, z) > -room || f.green.bilinear(x, z) > -room + 1 || f.tee.bilinear(x, z) > -room - 1 || c.tall(x, z) > tall || c.structures.near(x, z)) return false;
  c.gradient(x, z, SLOPE); if (Math.hypot(SLOPE.x, SLOPE.z) > steep || c.treesNear(x, z).some((t) => Math.hypot(t.x - x, t.z - z) < t.trunkRadius + room)) return false;
  const l = rangeLine(c)!;
  return !c.data.practice.range!.targets.some((t) => Math.hypot(t.x - x, t.z - z) < room || (t.green === undefined && Math.hypot(t.x - l.fz * 4.5 - x, t.z + l.fx * 4.5 - z) < room + 0.8));
}
const SLOPE = { x: 0, y: 0, z: 0 };

/** How much long grass and slope a route is planned round. The later, warier pairs are tried only where the first leaves a bad spot. */
const PLANS: [number, number][] = [[0.25, 0.3], [0.2, 0.27], [0.15, 0.24]];

/** The routes of the range's ball collectors, one to each side. Courses without a range have none. */
export function laps(course: Course): Lap[] {
  if (!rangeLine(course)) return [];
  const clean = (lap: Lap) => { for (let s = 0; s < lap.length; s += 0.5) { const p = lap.at(s); if (!drivable(course, p.x, p.z, 1.6)) return false; } return true; };
  // A lap is planned square by square, and can still clip a tuft or a bank between two of them.
  const plans: (Lap | null)[][] = [];
  return [0, 1].flatMap((side) => {
    let first: Lap | null = null;
    for (let i = 0; i < PLANS.length; i++) { const lap = (plans[i] ??= plan(course, ...PLANS[i]))[side]; if (lap && clean(lap)) return [lap]; first ??= lap; }
    return first ? [first] : [];
  });
}

function plan(course: Course, tall: number, steep: number): (Lap | null)[] {
  const l = rangeLine(course)!;
  const half = Math.max(14, l.width / 2), far = Math.min(FAR, l.reach - 10), nx = Math.floor((half * 2 + 16) / CELL), nz = Math.floor((far - NEAR) / CELL) + 1;
  const place = (i: number, j: number): [number, number] => { const a = NEAR + j * CELL, b = -half - 8 + i * CELL; return [l.x + l.fx * a - l.fz * b, l.z + l.fz * a + l.fx * b]; };
  const open = new Uint8Array(nx * nz); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) open[j * nx + i] = drivable(course, ...place(i, j), ROOM, tall, steep) ? 1 : 0;
  keepLargest(open, nx, nz);
  const column = (across: number) => Math.round((across + half + 8) / CELL), out: (Lap | null)[] = [];
  for (const side of [-1, 1]) {
    // Each keeps to its own side of the middle, so the two never meet.
    const mine = open.slice(); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if ((i - column(0)) * side < 2) mine[j * nx + i] = 0;
    keepLargest(mine, nx, nz);
    const stops: number[] = [], gap = (half - 3) / 3;
    LANES.forEach((lane, k) => { const i = column(side * (4 + lane * gap)), ends = [0, nz - 1]; if (k % 2) ends.reverse(); for (const j of ends) { const at = nearest(mine, nx, nz, i, j); if (at >= 0 && at !== stops[stops.length - 1]) stops.push(at); } });
    const legs = stops.map((s, k) => path(mine, nx, nz, s, stops[(k + 1) % stops.length]));
    // On a short range one straight line can skip a whole lane, so there each leg is straightened by itself.
    const corners = far - NEAR < SHORT ? legs.flatMap((leg) => straighten(leg, mine, nx).slice(0, -1)) : straighten(legs.flatMap((leg) => leg.slice(0, -1)), mine, nx);
    out.push(corners.length > 2 ? new Lap(rounded(corners.map((k) => place(k % nx, Math.floor(k / nx))))) : null);
  }
  return out;
}

/** Closes every open square that cannot be reached from the biggest stretch of open ground. */
function keepLargest(open: Uint8Array, nx: number, nz: number): void {
  const group = new Int32Array(open.length); let best = 0, most = 0, n = 0;
  for (let s = 0; s < open.length; s++) {
    if (!open[s] || group[s]) continue;
    const todo = [s]; let size = 0; group[s] = ++n;
    while (todo.length) { const k = todo.pop()!, i = k % nx, j = (k - i) / nx; size++; for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) { const m = b * nx + a; if (a >= 0 && b >= 0 && a < nx && b < nz && open[m] && !group[m]) { group[m] = n; todo.push(m); } } }
    if (size > most) { most = size; best = n; }
  }
  for (let s = 0; s < open.length; s++) if (group[s] !== best) open[s] = 0;
}
function nearest(open: Uint8Array, nx: number, nz: number, i: number, j: number): number {
  let best = -1, least = Infinity;
  for (let b = 0; b < nz; b++) for (let a = 0; a < nx; a++) { const d = (a - i) ** 2 * 2 + (b - j) ** 2; if (open[b * nx + a] && d < least) { least = d; best = b * nx + a; } }
  return best;
}
/** The shortest way between two squares. Both are on the same stretch of open ground. */
function path(open: Uint8Array, nx: number, nz: number, from: number, to: number): number[] {
  const cost = new Float32Array(open.length).fill(Infinity), back = new Int32Array(open.length).fill(-1), rings: number[][] = [[from]]; cost[from] = 0;
  for (let r = 0; r < rings.length && cost[to] > r / 2; r++) for (const k of rings[r] ?? []) {
    if (Math.floor(cost[k] * 2) !== r) continue;
    const i = k % nx, j = (k - i) / nx;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const u = i + a, v = j + b, m = v * nx + u; if ((!a && !b) || u < 0 || v < 0 || u >= nx || v >= nz || !open[m] || (a && b && (!open[j * nx + u] || !open[v * nx + i]))) continue;
      const c = cost[k] + (a && b ? Math.SQRT2 : 1); if (c < cost[m] - 1e-4) { cost[m] = c; back[m] = k; const q = Math.floor(c * 2); (rings[q] ??= []).push(m); }
    }
  }
  const out = [to]; while (back[out[0]] >= 0) out.unshift(back[out[0]]); return out;
}
/** Drops every square that a straight line can skip. */
function straighten(cells: number[], open: Uint8Array, nx: number): number[] {
  const clear = (a: number, b: number): boolean => {
    const ax = a % nx, az = Math.floor(a / nx), dx = (b % nx) - ax, dz = Math.floor(b / nx) - az, n = Math.ceil(Math.hypot(dx, dz) * 3);
    for (let k = 0; k <= n; k++) if (!open[Math.round(az + (dz * k) / n) * nx + Math.round(ax + (dx * k) / n)]) return false; return true;
  };
  const out = [cells[0]]; for (let i = 0; i < cells.length - 1;) { let j = i + 1; while (j + 1 < cells.length && j - i < 40 && clear(cells[i], cells[j + 1])) j++; out.push(cells[j]); i = j; }
  if (out.length > 1 && out[0] === out[out.length - 1]) out.pop();
  return out;
}
/** Rounds the corners of a closed route. */
function rounded(corners: [number, number][]): [number, number][] {
  const out: [number, number][] = [], n = corners.length;
  corners.forEach((p, i) => {
    const a = corners[(i + n - 1) % n], b = corners[(i + 1) % n], toward = (q: readonly [number, number]) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, r = Math.min(3.6, d * 0.48) / d; return [p[0] + (q[0] - p[0]) * r, p[1] + (q[1] - p[1]) * r]; };
    const u = toward(a), v = toward(b);
    for (let k = 0; k <= 6; k++) { const t = k / 6, s = 1 - t; out.push([s * s * u[0] + 2 * s * t * p[0] + t * t * v[0], s * s * u[1] + 2 * s * t * p[1] + t * t * v[1]]); }
  });
  return out;
}
