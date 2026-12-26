import { rng } from '../physics/types';
import type { Grid } from './grid';
import type { RoadData } from './data';
import type { Push, Solid } from './structures';

type Spot = readonly [number, number];
export interface At { x: number; z: number; ux: number; uz: number }
/** A line measured along its length: a point some way along it, and the way it runs there. */
export interface Way { at(s: number): At; length: number; run: readonly number[]; fine: readonly Spot[] }
/** Whether a spot lies within `half` metres of a line. */
export function strip(line: readonly Spot[], half: number): (x: number, z: number) => boolean {
  const w = measured(line), { fine } = w; return (x, z) => { for (let i = 1; i < fine.length; i++) { const [ax, az] = fine[i - 1], ex = fine[i][0] - ax, ez = fine[i][1] - az, k = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1))); if (Math.hypot(x - ax - ex * k, z - az - ez * k) < half) return true; } return false; };
}
export function measured(fine: readonly Spot[]): Way {
  const run = [0]; for (let i = 1; i < fine.length; i++) run.push(run[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1])); const length = run[run.length - 1];
  return { length, run, fine, at(s) { let i = 1, j = run.length - 1; while (i < j) { const m = (i + j) >> 1; if (run[m] < s) i = m + 1; else j = m; } const a = fine[i - 1], b = fine[i], l = run[i] - run[i - 1], k = Math.max(0, Math.min(1, (s - run[i - 1]) / l)); return { x: a[0] + (b[0] - a[0]) * k, z: a[1] + (b[1] - a[1]) * k, ux: (b[0] - a[0]) / l, uz: (b[1] - a[1]) / l }; } };
}
/** A smooth curve through a few points, measured every couple of metres. */
export function way(points: readonly Spot[]): Way {
  const fine: Spot[] = []; for (let i = 0; i + 1 < points.length; i++) { const p = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]], n = Math.ceil(Math.hypot(p[2][0] - p[1][0], p[2][1] - p[1][1]) / 2); for (let k = 0; k < n; k++) { const t = k / n, f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t); fine.push([f(p[0][0], p[1][0], p[2][0], p[3][0]), f(p[0][1], p[1][1], p[2][1], p[3][1])]); } } fine.push(points[points.length - 1]);
  return measured(fine);
}
type Height = (x: number, z: number) => number;
/** The level of a bed laid along `w`: the highest ground across it, smoothed along it, so that nothing pokes through. */
export function bed(w: Way, half: number, over: number, ground: Height): (s: number) => number {
  const n = Math.ceil(w.length / 4), h = Array.from({ length: n + 1 }, (_, i) => { const q = w.at((w.length * i) / n); return Math.max(...[-1, -0.5, 0, 0.5, 1].map((r) => ground(q.x - q.uz * r * half, q.z + q.ux * r * half))); });
  return between(h.map((_, i) => { let s = 0, c = 0; for (let k = -3; k <= 3; k++) { s += h[Math.min(n, Math.max(0, i + k))]; c++; } return Math.max(s / c, h[i]) + over; }), w.length);
}
const between = (h: readonly number[], length: number) => (s: number): number => { const n = h.length - 1, t = Math.min(n - 1e-6, Math.max(0, (s / length) * n)), i = Math.floor(t); return h[i] + (h[i + 1] - h[i]) * (t - i); };

/** Fills dips too sharp for a road, such as a stream that it crosses on nothing, and evens out the rest over a car's length. */
function even(h: number[], step: number): number[] {
  const n = h.length - 1; for (let i = 1; i <= n; i++) h[i] = Math.max(h[i], h[i - 1] - 0.2 * step); for (let i = n - 1; i >= 0; i--) h[i] = Math.max(h[i], h[i + 1] - 0.2 * step); return h.map((_, i) => (h[Math.max(0, i - 1)] + h[i] * 2 + h[Math.min(n, i + 1)]) / 4);
}
/**
 * Levels the ground under each road before anything is built on it, the way the road's makers did: no streams cut through it, no banks across it.
 * The survey sees none of the pipes that carry water under a road, only the ditch on either hand. `keep` marks ground that stays as it is, and `bridge` where a deck carries the road.
 */
export function grade(roads: readonly Road[], h: Grid, keep: (x: number, z: number) => boolean, bridge: (x: number, z: number) => boolean): void {
  const sum = new Map<number, [number, number, number]>();
  for (const { way: w, data, half } of roads) {
    if (data.raised) continue; const n = Math.max(2, Math.ceil(w.length / 3)), raw = Array.from({ length: n + 1 }, (_, i) => { const q = w.at((w.length * i) / n); return h.spline(q.x, q.z, 0); }), top = between(even(raw, w.length / n), w.length), step = h.cell * 0.7, over: number[] = []; for (let s = 0; s <= w.length; s += 1) { const q = w.at(s); if (bridge(q.x, q.z)) over.push(s); }
    for (let s = 0; s <= w.length; s += step) {
      const q = w.at(Math.max(0.01, s)), y = top(s), ends = Math.max(0, Math.min(1, s / 12, (w.length - s) / 12, ...over.map((o) => (Math.abs(o - s) - 2) / 12))), fade = Math.min(12, 3 + 4 * Math.abs(y - h.spline(q.x, q.z, 0)));
      for (let r = -half - fade; r <= half + fade; r += step) {
        const x = q.x - q.uz * r, z = q.z + q.ux * r, ix = Math.round((x - h.minX) / h.cell), iz = Math.round((z - h.minZ) / h.cell); if (ix < 6 || iz < 6 || ix > h.nx - 7 || iz > h.nz - 7) continue;
        const i = iz * h.nx + ix, off = Math.max(0, Math.abs(r) - half - 0.4) / fade, k = ends * (1 - ease(off)); if (k <= 0.001) continue;
        const lean = Math.max(-0.07, Math.min(0.07, (h.data[i] * h.scale - y) / (Math.sign(r) * Math.max(1.5, Math.abs(r))))), to = y + lean * r, c = sum.get(i); if (c) { c[0] += k * to; c[1] += k; c[2] = Math.max(c[2], k); } else sum.set(i, [k * to, k, k]);
      }
    }
  }
  for (const [i, [a, b, k]] of sum) { const x = h.minX + (i % h.nx) * h.cell, z = h.minZ + Math.floor(i / h.nx) * h.cell; if (!keep(x, z)) h.data[i] += (k * (a / b - h.data[i] * h.scale)) / h.scale; }
  // A motorway's own bed lies over the ground, so nothing of the old survey may stand up through it.
  for (const r of roads) if (r.data.raised) { const w = r.way, step = h.cell * 0.7; for (let s = 0; s <= w.length; s += step) { const q = w.at(Math.max(0.01, s)), y = r.level(s) - 0.05; for (let o = -r.half; o <= r.half; o += step) { const ix = Math.round((q.x - q.uz * o - h.minX) / h.cell), iz = Math.round((q.z + q.ux * o - h.minZ) / h.cell), i = iz * h.nx + ix; if (ix >= 0 && iz >= 0 && ix < h.nx && iz < h.nz && h.data[i] * h.scale > y) h.data[i] = y / h.scale; } } }
}
/** Height of the concrete walls on a road that has them, and half their thickness where a body meets one. */
export const WALL = 1.07; const THICK = 0.22;

/** What the roads need to know of the course round them. */
export interface Land { height: Height; stand(x: number, z: number, y: number): number; outOfBounds(x: number, z: number): boolean }
/** A public road: something to stand on, sometimes with walls to run into, and never without traffic for long. */
export class Road {
  readonly way: Way; readonly half: number; level: (s: number) => number;
  /** True when part of it runs through the course itself. */
  through = false;
  constructor(readonly data: RoadData, land: Land) {
    this.half = data.half; this.way = data.raised ? way(data.line) : measured(data.line);
    this.level = data.raised ? bed(this.way, data.half - 1.7, 0.07, (x, z) => land.height(x, z)) : () => 0;
  }
  /** Lays a road that has no bed of its own on whatever is there once everything is built: the ground, or a bridge that carries it. */
  settle(land: Land): void {
    const { way: w, data } = this, n = Math.max(2, Math.ceil(w.length / 3)), h: number[] = []; let y = 0, within = 0;
    for (let i = 0; i <= n; i++) { const q = w.at((w.length * i) / n); y = i ? land.stand(q.x, q.z, y + 0.4) : land.height(q.x, q.z); h.push(y); if (!data.raised && !land.outOfBounds(q.x, q.z)) within += w.length / n; }
    this.through = within > 25; if (data.raised) return;
    this.level = between(even(h, w.length / n), w.length);
  }
  /** The level along a lane, `at` metres to the right of the middle: roads on a hillside lean with it. */
  beside(land: Land, at: number): (s: number) => number {
    if (this.data.raised) return this.level; const w = this.way, n = Math.max(2, Math.ceil(w.length / 3));
    return between(even(Array.from({ length: n + 1 }, (_, i) => { const s = (w.length * i) / n, q = w.at(s), y = this.level(s); return Math.max(y - 1.6, Math.min(y + 1.6, land.stand(q.x - q.uz * at, q.z + q.ux * at, y + 0.4))); }), w.length / n), w.length);
  }
  /** How far along the road a spot is, and how far to the right of its middle. `from` and `to` limit the search to part of it. */
  locate(x: number, z: number, from = 0, to = this.way.fine.length - 1): { s: number; r: number; far: number } {
    const { fine, run } = this.way; let best = Infinity, s = 0, r = 0;
    for (let i = from; i < to; i++) { const [ax, az] = fine[i], ex = fine[i + 1][0] - ax, ez = fine[i + 1][1] - az, l = run[i + 1] - run[i], k = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (l * l))), dx = x - ax - ex * k, dz = z - az - ez * k, d = dx * dx + dz * dz; if (d < best) { best = d; s = run[i] + l * k; r = (dz * ex - dx * ez) / l; } }
    return { s, r, far: Math.sqrt(best) };
  }
  /** The road in short pieces, so that looking one up stays cheap. */
  solids(ground: Height): Solid[] { const out: Solid[] = [], n = this.way.fine.length - 1; for (let i = 0; i < n; i += 10) out.push(new Stretch(this, ground, i, Math.min(n, i + 10))); return out; }
}
/** One piece of a road that stands on a bed of its own. */
class Stretch implements Solid {
  readonly kind = 'path'; readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number;
  constructor(private readonly road: Road, private readonly ground: Height, private readonly from: number, private readonly to: number) {
    const p = road.way.fine.slice(from, to + 1), xs = p.map((q) => q[0]), zs = p.map((q) => q[1]), h = road.half; this.minX = Math.min(...xs) - h; this.maxX = Math.max(...xs) + h; this.minZ = Math.min(...zs) - h; this.maxZ = Math.max(...zs) + h;
  }
  /** Not past either end, where the next piece has the right level. */
  private find(x: number, z: number): { s: number; r: number } | null { const q = this.road.locate(x, z, this.from, this.to); return q.far < this.road.half + 1 && q.far - Math.abs(q.r) < 0.05 + 0.02 * Math.abs(q.r) ? q : null; }
  top(x: number, z: number): number | null { const q = this.find(x, z); if (!q || Math.abs(q.r) > this.road.half) return null; const y = this.road.level(q.s); return y < this.ground(x, z) ? null : y; }
  /** Nothing goes under a road that lies on the ground. */
  under(): number { return Infinity; }
  push(x: number, z: number, y: number, r: number, out: Push): boolean {
    const q = this.find(x, z); if (!q) return false; const h = y - this.road.level(q.s); if (h > WALL || h < -1) return false;
    for (const w of this.road.data.walls ?? []) { const off = q.r - w, deep = THICK + r - Math.abs(off); if (deep <= 0) continue; const { ux, uz } = this.road.way.at(Math.max(0.01, q.s)), side = Math.sign(off) || 1; out.x = -uz * side; out.z = ux * side; out.depth = deep; return true; } return false;
  }
}

/** All the public roads of a course, and the land beside them that is off the course and yet open. */
export class Roads {
  readonly traffic: Traffic;
  constructor(readonly list: readonly Road[], private readonly verge: Grid, land: Land, build: (s: Solid) => void) {
    for (const r of list) if (r.data.raised) for (const s of r.solids((x, z) => land.height(x, z))) build(s); for (const r of this.list) r.settle(land); this.traffic = new Traffic(this.list, land);
  }
  /** Whether a spot is on a road or on the strip between one and the course. */
  open(x: number, z: number): boolean { return this.verge.bilinear(x, z) > 0; }
  /** The road that something at height `y` stands on, or null when it is beside one or on a bridge above. */
  at(x: number, y: number, z: number, room = 0): { road: Road; s: number; r: number } | null {
    for (const road of this.list) { const { s, r, far } = road.locate(x, z); if (far < road.half + room && Math.abs(y - road.level(s)) < 1.6) return { road, s, r }; } return null;
  }
}

export type Kind = 'car' | 'van' | 'truck';
/** Half its width, and its nose, tail and roof in its own frame. */
export const SHAPE: Record<Kind, { half: number; nose: number; tail: number; tall: number }> = { car: { half: 0.91, nose: 2.25, tail: -2.25, tall: 1.46 }, van: { half: 1.02, nose: 2.95, tail: -2.95, tall: 2.6 }, truck: { half: 1.28, nose: 8.2, tail: -9.5, tall: 4.05 } };
/** Somebody on their way through. `ux`, `uz` point the way they go, and `yaw` turns +z there. */
export interface Vehicle {
  readonly kind: Kind; readonly road: Road; readonly lane: Lane; readonly hue: number;
  /** Seconds between two visits, and when in that time this one starts. */
  readonly period: number; readonly start: number;
  x: number; y: number; z: number; ux: number; uz: number; yaw: number; pitch: number; roll: number; speed: number; s: number; r: number;
  /** False between visits. */
  out: boolean;
  /** Its driver has seen somebody standing over a ball, and is going round them. */
  wary: boolean;
}
/** One lane, with the time at which its traffic passes each point: slower round bends, and the same for everybody, so that nobody runs into the car in front. */
interface Lane { road: Road; at: number; dir: 1 | -1; time: number[]; speeds: number[]; travel: number; level: (s: number) => number }
const STEP = 3;
/** The least time in which everything comes round again; busier roads repeat it, longer ones take some doublings of it. */
const CYCLE = 90;
/** How far off a driver starts to go round a golfer, and by how far they mean to miss. */
const SEES = 75, MISS = 1.3;
const ease = (t: number): number => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
const wrap = (t: number, p: number): number => ((t % p) + p) % p;

function lane(road: Road, land: Land, at: number, dir: 1 | -1): Lane {
  const w = road.way, n = Math.max(2, Math.ceil(w.length / STEP)), step = w.length / n, top = road.data.speed, v: number[] = [];
  for (let i = 0; i <= n; i++) { const a = w.at(Math.max(0, i * step - 5)), b = w.at(Math.min(w.length, i * step + 5)), turn = Math.abs(Math.atan2(a.ux * b.uz - a.uz * b.ux, a.ux * b.ux + a.uz * b.uz)); v.push(Math.max(3, Math.min(top, Math.sqrt(((top > 24 ? 4.5 : 2.6) * 10) / Math.max(1e-6, turn))))); }
  // Nobody brakes or pulls away harder than this.
  for (let i = 1; i <= n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * 1.8 * step)); for (let i = n - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * 1.8 * step));
  if (dir < 0) v.reverse(); const time = [0]; for (let i = 1; i <= n; i++) time.push(time[i - 1] + (2 * step) / (v[i] + v[i - 1]));
  return { road, at, dir, time, speeds: v, travel: time[n], level: road.beside(land, at) };
}
/** Metres gone after `t` seconds, and the speed then. */
function gone(l: Lane, t: number): { d: number; v: number } {
  let i = 1, j = l.time.length - 1; while (i < j) { const m = (i + j) >> 1; if (l.time[m] < t) i = m + 1; else j = m; } const k = (t - l.time[i - 1]) / (l.time[i] - l.time[i - 1]), n = l.time.length - 1;
  return { d: ((i - 1 + k) * l.road.way.length) / n, v: l.speeds[i - 1] + (l.speeds[i] - l.speeds[i - 1]) * k };
}
/** Where two lanes come too close for a vehicle in each: the times into each lane between which only one may be there. */
interface Clash { a: Lane; b: Lane; ta: [number, number]; tb: [number, number];
  /** Metres a second at the slowest there, and whether both go the same way, so that one may follow the other. */
  va: number; vb: number; same: boolean }
function clashes(lanes: readonly Lane[]): Clash[] {
  interface Mark { x: number; y: number; z: number; ux: number; uz: number; t: number; v: number; k: number }
  const CELL = 4, cells = new Map<number, Mark[]>(), key = (x: number, z: number) => Math.floor(x / CELL) * 65536 + Math.floor(z / CELL), out: Clash[] = [];
  const marks = lanes.map((l, k) => l.time.map((t, i): Mark => { const n = l.time.length - 1, s = (l.road.way.length * (l.dir > 0 ? i : n - i)) / n, q = l.road.way.at(s), m = { x: q.x - q.uz * l.at, y: l.level(s), z: q.z + q.ux * l.at, ux: q.ux * l.dir, uz: q.uz * l.dir, t, v: l.speeds[i], k }, c = key(m.x, m.z), list = cells.get(c); if (list) list.push(m); else cells.set(c, [m]); return m; }));
  lanes.forEach((a, k) => {
    const open = new Map<number, Clash>(); for (const m of marks[k]) {
      const met = new Map<number, Mark[]>(); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const o of cells.get(key(m.x + i * CELL, m.z + j * CELL)) ?? []) if (o.k > k && Math.hypot(o.x - m.x, o.z - m.z) < 3.3 && Math.abs(o.y - m.y) < 3.5) { const l = met.get(o.k); if (l) l.push(o); else met.set(o.k, [o]); }
      for (const [o, l] of met) {
        const t0 = Math.min(...l.map((q) => q.t)), t1 = Math.max(...l.map((q) => q.t)), v = Math.min(...l.map((q) => q.v)), same = l.every((q) => q.ux * m.ux + q.uz * m.uz > 0.8), c = open.get(o);
        if (c && m.t - c.ta[1] < 3) { c.ta[1] = m.t; c.same &&= same && t0 >= c.tb[0]; c.tb = [Math.min(c.tb[0], t0), Math.max(c.tb[1], t1)]; c.va = Math.min(c.va, m.v); c.vb = Math.min(c.vb, v); } else { const fresh: Clash = { a, b: lanes[o], ta: [m.t, m.t], tb: [t0, t1], va: m.v, vb: v, same }; open.set(o, fresh); out.push(fresh); }
      }
    }
  });
  return out;
}

/** Everybody driving through the course. Where they are follows from the time of day alone, so friends in one round see the same traffic. */
export class Traffic {
  readonly vehicles: Vehicle[] = [];
  /** A golfer standing over a ball on a road. Whoever has seen them goes on giving way after this is gone. */
  care: { x: number; y: number; z: number } | null = null; private last: { road: Road; s: number; r: number } | null = null;
  /** Roads through the course are closed during a tournament. */
  closed = false;
  constructor(roads: readonly Road[], land: Land) {
    const random = rng(76), lanes = roads.map((road) => { const d = road.data; return d.lanes.map((at) => lane(road, land, d.left ? -at : at, d.single || at > 0 ? 1 : -1)); }), meets = clashes(lanes.flat());
    const placed: { l: Lane; start: number; period: number; long: number }[] = [];
    /** Whether two spells, each coming round every `p` seconds, ever overlap. */
    const overlap = (a0: number, a1: number, b0: number, b1: number, p: number) => a1 - a0 + (b1 - b0) >= p || wrap(b0 - a0, p) < a1 - a0 || wrap(a0 - b0, p) < b1 - b0;
    const free = (l: Lane, start: number, period: number, long: number) => placed.every((o) => {
      const p = Math.min(period, o.period); if (o.l === l) { const d = wrap(start - o.start, p), need = 1.6 + (long + o.long) / 2 / Math.min(...l.speeds); return d > need && p - d > need; }
      return meets.every((m) => {
        const first = m.a === l && m.b === o.l; if (!first && !(m.b === l && m.a === o.l)) return true; const [mine, theirs, v, u] = first ? [m.ta, m.tb, m.va, m.vb] : [m.tb, m.ta, m.vb, m.va], pad = 0.9 + (long / 2 + 1) / v, room = 0.9 + (o.long / 2 + 1) / u;
        // Going the same way, it is enough to be well ahead or well behind from the first metre to the last.
        if (m.same) { const need = pad + room, d0 = wrap(start + mine[0] - o.start - theirs[0], p), d1 = d0 + mine[1] - mine[0] - theirs[1] + theirs[0]; return Math.min(d0, d1) > need && p - Math.max(d0, d1) > need; }
        return !overlap(start + mine[0] - pad, start + mine[1] + pad, o.start + theirs[0] - room, o.start + theirs[1] + room, p);
      });
    });
    // Tractor-trailers keep off roads with a bend that would swing their tails into the next lane.
    roads.forEach((road, k) => lanes[k].forEach((l, q) => {
      let period = CYCLE; while (period < l.travel + 2) period *= 2; const n = Math.max(1, Math.round(period / road.data.gap));
      for (let i = 0; i < n; i++) {
        const kind: Kind = road.data.big && Math.min(...l.speeds) > 10 && Math.abs(l.at) >= Math.max(...road.data.lanes.map(Math.abs)) - 0.1 && i % 3 === 1 ? 'truck' : (i + q) % 5 === 3 ? 'van' : 'car', long = SHAPE[kind].nose - SHAPE[kind].tail;
        for (let go = 0; go < 40; go++) { const start = wrap(((i + (random() - 0.5) * (0.5 + go * 0.1)) / n) * period, period); if (!free(l, start, period, long)) continue; placed.push({ l, start, period, long }); this.vehicles.push({ kind, road, lane: l, hue: random(), period, start, x: 0, y: 0, z: 0, ux: 0, uz: 1, yaw: 0, pitch: 0, roll: 0, speed: 0, s: 0, r: 0, out: false, wary: false }); break; }
      }
    }));
    this.update();
  }
  /** Moves everybody to where they are at `now`, in seconds. */
  update(now = (Date.now() / 1000) % (CYCLE * 1024)): void {
    if (this.care) { let near: { road: Road; s: number; r: number; far: number } | null = null; for (const road of new Set(this.vehicles.map((v) => v.road))) { const q = road.locate(this.care.x, this.care.z); if (q.far < road.half + 1.5 && Math.abs(road.level(q.s) - this.care.y) < 1.6 && (!near || q.far < near.far)) near = { road, ...q }; } this.last = near; } else if (!this.vehicles.some((v) => v.wary)) this.last = null; const g = this.last;
    for (const v of this.vehicles) {
      const l = v.lane, d = l.dir, w = v.road.way, L = w.length, t = wrap(now - v.start, v.period); v.out = t < l.travel && !(this.closed && v.road.through); if (!v.out) { v.wary = false; v.y = -1e4; continue; }
      const { d: run, v: speed } = gone(l, t); v.speed = speed; v.s = d > 0 ? run : L - run; let at = l.at;
      if (g?.road === v.road) {
        // Metres still to go. Every `r` here is to the right of the middle as the driver sees it.
        const left = (g.s - v.s) * d, r = g.r * d, own = l.at * d, { half } = SHAPE[v.kind], room = v.road.half - half, wall = (v.road.data.walls?.length ?? 0) > 0, close = (!wall || r > -1) && Math.abs(own - r) < half + MISS;
        if (!close || left < -40) v.wary = false; else if (this.care && left > 28 && left < SEES) v.wary = true;
        if (v.wary) { let side = own >= r ? 1 : -1; const low = wall ? half + 0.4 : -room - 1; if (r + side * (half + MISS) > room + 1 || r + side * (half + MISS) < low) side = -side; at += ((r + side * (half + MISS)) * d - l.at) * ease(left > 0 ? (SEES - left) / 45 : (40 + left) / 28); }
      } else v.wary = false;
      const q = w.at(v.s), a = w.at(Math.max(0, v.s - 2.5)), b = w.at(Math.min(L, v.s + 2.5)), h = Math.hypot(b.x - a.x, b.z - a.z) || 1, run2 = Math.min(L, v.s + 2.5) - Math.max(0, v.s - 2.5);
      v.ux = (d * (b.x - a.x)) / h; v.uz = (d * (b.z - a.z)) / h; v.r = at; v.x = q.x - v.uz * d * at; v.z = q.z + v.ux * d * at; const mid = v.road.level(v.s), lean = Math.abs(l.at) > 1 ? (l.level(v.s) - mid) / l.at : 0; v.y = mid + lean * at; v.roll = Math.atan(lean) * d; v.yaw = Math.atan2(v.ux, v.uz); v.pitch = Math.atan2(d * (l.level(Math.min(L, v.s + 2.5)) - l.level(Math.max(0, v.s - 2.5))), run2);
    }
  }
  /** A spot in a vehicle's own frame: metres ahead of its middle and to its left. */
  private frame(v: Vehicle, x: number, z: number): { on: number; off: number } { const dx = x - v.x, dz = z - v.z; return { on: dx * v.ux + dz * v.uz, off: dx * v.uz - dz * v.ux }; }
  /** Whoever covers somebody standing at `p`, give or take `pad`, and whether it is only a mirror that catches them. */
  hits(p: { x: number; y: number; z: number }, pad: number): { v: Vehicle; clip: boolean } | null {
    for (const v of this.vehicles) { if (!v.out || Math.abs(p.y - v.y) > 1.6) continue; const { on, off } = this.frame(v, p.x, p.z), s = SHAPE[v.kind]; if (on < s.nose + pad && on > s.tail - pad && Math.abs(off) < s.half + pad) return { v, clip: Math.abs(off) > s.half + pad * 0.35 }; } return null;
  }
  /** The nearest vehicle to a spot, and whoever is about to arrive at it, within `seconds`. */
  near(x: number, z: number, seconds: number): { closest: Vehicle | null; far: number; coming: Vehicle | null } {
    let closest: Vehicle | null = null, far = Infinity, coming: Vehicle | null = null, soon = seconds; for (const v of this.vehicles) { if (!v.out) continue; const { on, off } = this.frame(v, x, z), d = Math.hypot(on, off), t = on / v.speed; if (d < far) { far = d; closest = v; } if (t > 0 && t < soon && Math.abs(off) < SHAPE[v.kind].half + 1) { soon = t; coming = v; } } return { closest, far, coming };
  }
  /**
   * How long somebody has stood at the side of a road, from what it was. Below nothing, they have lost patience and are on their way across whatever comes.
   * `held` is whether a vehicle would have them wait.
   */
  static patience(was: number, held: boolean, dt: number): number { return was < 0 ? Math.min(0, was + dt) : held ? (was + dt > 25 ? -12 : was + dt) : Math.max(0, was - dt * 2); }
  /** Whether somebody about to step from one spot onto a road had better let a vehicle go by first. */
  wait(from: { x: number; z: number }, x: number, z: number): boolean {
    for (const road of new Set(this.vehicles.map((v) => v.road))) { const b = road.locate(x, z); if (b.far > road.half + 0.6) continue; const a = road.locate(from.x, from.z); if (a.far < road.half - 0.2) return false; return this.vehicles.some((v) => { if (!v.out || v.road !== road) return false; const left = (b.s - v.s) * v.lane.dir; return left > -8 && left < v.speed * 7; }); }
    return false;
  }
  /** Whoever a ball at `p` is inside of: the way out, how deep it is, and the speed of what it hit. */
  strike(p: { x: number; y: number; z: number }): { v: Vehicle; n: { x: number; y: number; z: number }; deep: number } | null {
    for (const v of this.vehicles) {
      if (!v.out || Math.abs(p.x - v.x) > 11 || Math.abs(p.z - v.z) > 11) continue; const { on, off } = this.frame(v, p.x, p.z), s = SHAPE[v.kind], up = p.y - v.y; if (up < 0.15 || up > s.tall || on > s.nose || on < s.tail || Math.abs(off) > s.half) continue;
      const side = s.half - Math.abs(off), nose = s.nose - on, tail = on - s.tail, top = s.tall - up, deep = Math.min(side, nose, tail, top), k = Math.sign(off) || 1;
      return { v, deep, n: deep === top ? { x: 0, y: 1, z: 0 } : deep === side ? { x: v.uz * k, y: 0, z: -v.ux * k } : { x: v.ux * (deep === nose ? 1 : -1), y: 0, z: v.uz * (deep === nose ? 1 : -1) } };
    } return null;
  }
  /** Moves part of somebody who has been hit, of radius `r`, out to the side of a vehicle. */
  shove(v: Vehicle, q: { x: number; y: number; z: number }, r: number): void { const { on, off } = this.frame(v, q.x, q.z), s = SHAPE[v.kind], deep = s.half + r - Math.abs(off); if (!v.out || deep <= 0 || on > s.nose + r || on < s.tail - r || q.y > v.y + s.tall + r) return; const side = Math.sign(off) * Math.min(deep, 0.12); q.x += v.uz * side; q.z -= v.ux * side; }
}
