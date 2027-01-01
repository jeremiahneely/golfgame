import type { Course } from './course';
import { openCurve } from './shapes';
import { walkingOnly } from './walking';

// The way round a course by golf cart: along its cart paths past every tee and green in turn, and over the grass only where the paths stop.
// It is worked out from the course itself, so a new course needs nothing extra.

/** What a gate marks: the start, the finish, the way on along the path, where the path stops, and where it starts again. */
export type GateKind = 'start' | 'path' | 'leave' | 'join' | 'grass' | 'finish';
/** Something to drive through. `ux, uz` is the way the route goes there, and `s` how far along the route it stands. */
export interface Gate { x: number; y: number; z: number; ux: number; uz: number; half: number; kind: GateKind; s: number;
  /** The hole being driven, counted from 0. */
  hole: number;
  /** True when the way here from the gate before is over the grass, where there is no path to be on. */
  gap: boolean }
export interface LoopPoint { x: number; y: number; z: number; s: number; gap: boolean; hole: number }
export interface Loop { points: LoopPoint[]; gates: Gate[]; length: number; /** Metres of it that are on no path. */ grass: number;
  /** How far along it the ground drops away so sharply that a fast cart would take off. */ drops: number[] }

type Spot = { x: number; z: number };
const CELL = 3;
/** What a metre costs when it is not on a cart path, so that the route sticks to them: a road, mown ground, and the wild. */
const ROAD = 1.6, TURF = 3, WILD = 7;
/** A cart path this near a tee or green is the way to it. */
const REACH = 70;
/** What it costs to leave a path or join one, in metres of path, so that short cuts over the grass are not worth it. */
const STEP_OFF = 15;
/** How far to keep off the edge of the course. */
const EDGE = 1;
/** Half a cart, with a hand's breadth to spare. */
const ROOM = 0.75;
/** A bridge at least this wide takes a cart. */
const BRIDGE = 1.9;
/** Off the path for less than this is a path with a break in it, and on it for less than this is only crossing one. */
const BREAK = 9, TOUCH = 14;
/** The furthest from one gate to the next, and the nearest. */
const APART = 75, CLOSE = 14;
/** A cart at this speed that leaves the ground by this much comes down badly. */
const FAST = 15, AIR = 1;
/** Half the width of a gate on a path and on the grass: room for a cart, and a little more where there are no edges to follow. */
const NARROW = 2.3, WIDE = 3.6;
/** Metres of cart path a hole below which a course does not really have any. */
const ENOUGH = 200;

/** Whether the course has carts, and paths to drive them on. */
export function hasLoop(c: Course): boolean {
  if (walkingOnly(c.data.id)) return false; let m = 0;
  for (const p of c.data.paths) if (p.kind !== 'road') for (let i = 1; i < p.line.length; i++) m += Math.hypot(p.line[i][0] - p.line[i - 1][0], p.line[i][1] - p.line[i - 1][1]);
  return m > ENOUGH * c.data.holes.length;
}

/** A queue that gives back whatever costs least. */
class Heap {
  private readonly k: number[] = []; private readonly v: number[] = [];
  get size(): number { return this.k.length; }
  push(k: number, v: number): void { const a = this.k, b = this.v; let i = a.length; a.push(k); b.push(v); while (i) { const p = (i - 1) >> 1; if (a[p] <= k) break; a[i] = a[p]; b[i] = b[p]; i = p; } a[i] = k; b[i] = v; }
  /** The cost and the cell of the cheapest. */
  pop(out: [number, number]): void {
    const a = this.k, b = this.v; out[0] = a[0]; out[1] = b[0]; const k = a.pop()!, v = b.pop()!, n = a.length; if (!n) return; let i = 0;
    for (;;) { let c = i * 2 + 1; if (c >= n) break; if (c + 1 < n && a[c + 1] < a[c]) c++; if (a[c] >= k) break; a[i] = a[c]; b[i] = b[c]; i = c; } a[i] = k; b[i] = v;
  }
}

/** Works the whole route out in one go, which takes up to half a second or so. */
export function loopOf(c: Course): Loop | null { const w = findLoop(c); for (;;) { const r = w.next(); if (r.done) return r.value; } }
/** Works the route out a little at a time, so that the picture does not stop for it. The answer is null when there is no way round. */
export function* findLoop(c: Course): Generator<void, Loop | null> {
  const h = c.heights, { minX, minZ } = h, nx = Math.ceil(((h.nx - 1) * h.cell) / CELL) + 1, nz = Math.ceil(((h.nz - 1) * h.cell) / CELL) + 1, n = nx * nz, f = c.fields, wall = { x: 0, z: 0, depth: 0 };
  const cellAt = (x: number, z: number) => Math.round((z - minZ) / CELL) * nx + Math.round((x - minX) / CELL), slope = { x: 0, y: 0, z: 0 };
  /** What a metre costs in each cell: 0 not looked at yet, infinite where no cart goes, and 1 on a path. `px, pz` is the middle of the path in it. */
  const cost = new Float32Array(n), px = new Float32Array(n), pz = new Float32Array(n);
  const ways = [...c.data.paths.filter((p) => p.kind !== 'road').map((p) => openCurve(p.line, 4)), ...c.data.decks.filter((d) => d.kind !== 'grass' && d.kind !== 'road' && d.width >= BRIDGE).map((d) => Float64Array.from(d.line.flat()))];
  for (const line of ways) {
    for (let i = 2; i < line.length; i += 2) {
      const ax = line[i - 2], az = line[i - 1], ex = line[i] - ax, ez = line[i + 1] - az, steps = Math.max(1, Math.ceil(Math.hypot(ex, ez) / 0.75));
      for (let k = 0; k < steps; k++) {
        const x = ax + (ex * k) / steps, z = az + (ez * k) / steps, built = c.structures.near(x, z); if (c.fenced(x, z)) continue;
        // Paths stop at the mown ground, and where there is water with no bridge over it.
        const deck = built && c.structures.floor(x, z, 1e4)?.kind === 'path'; if (!deck && (f.path.bilinear(x, z) < 0 || f.water.bilinear(x, z) > -0.2)) continue;
        if ((built && !deck && c.structures.push(x, z, c.height(x, z) + 0.9, ROOM, wall)) || c.treesNear(x, z).some((t) => Math.hypot(t.x - x, t.z - z) < t.trunkRadius + ROOM)) continue;
        const i = cellAt(x, z), cx = minX + (i % nx) * CELL, cz = minZ + Math.floor(i / nx) * CELL;
        if (cost[i] !== 1 || Math.hypot(x - cx, z - cz) < Math.hypot(px[i] - cx, pz[i] - cz)) { cost[i] = 1; px[i] = x; pz[i] = z; }
      }
    }
    yield;
  }
  const open = (i: number): number => {
    const was = cost[i]; if (was) return was; const ix = i % nx, x = minX + ix * CELL, z = minZ + ((i - ix) / nx) * CELL;
    px[i] = x; pz[i] = z; return cost[i] = ground(x, z);
  };
  const ground = (x: number, z: number): number => {
    if (c.fenced(x, z) || f.water.bilinear(x, z) > -2 || f.green.bilinear(x, z) > -3 || f.sand.bilinear(x, z) > -1.6 || f.tee.bilinear(x, z) > -1) return Infinity;
    if (c.treesNear(x, z).some((t) => Math.hypot(t.x - x, t.z - z) < t.trunkRadius + 2.2) || [[EDGE, 0], [-EDGE, 0], [0, EDGE], [0, -EDGE]].some(([a, b]) => c.fenced(x + a, z + b))) return Infinity;
    if (c.structures.near(x, z) && (c.structures.push(x, z, c.height(x, z) + 0.9, 1.6, wall) || c.structures.ceiling(x, z, c.height(x, z)) < Infinity)) return Infinity;
    c.gradient(x, z, slope); const steep = Math.hypot(slope.x, slope.z); if (steep > 0.45) return Infinity;
    const s = c.surface(x, z), base = s === 'path' ? ROAD : s === 'prairie' || s === 'waste' || s === 'rock' ? WILD : TURF; return s === 'rock' ? Infinity : base + 12 * Math.max(0, steep - 0.15);
  };
  const bridges = c.structures.decks.filter((d) => !d.data.passage && d.data.kind !== 'road' && d.data.kind !== 'grass');
  /** Whether the way from one cell to the next goes over the side of a bridge. */
  const overSide = (i: number, j: number): boolean => c.structures.near(px[i], pz[i]) && bridges.some((d) => {
    if (px[i] < d.minX - CELL || px[i] > d.maxX + CELL || pz[i] < d.minZ - CELL || pz[i] > d.maxZ + CELL) return false;
    const a = d.at(px[i], pz[i]), b = d.at(px[j], pz[j]), on = (q: typeof a) => q.end < 0.01 && Math.abs(q.off) < d.data.width / 2; return on(a) !== on(b) && (on(a) ? b : a).end < 0.5;
  });

  /** The cells that count as being at a tee or a green, and what each costs for not being closer. */
  const near = (spots: readonly Spot[], edge: number, dear = 1): Map<number, number> => {
    const out = new Map<number, number>();
    for (const within of [REACH, 0]) {
      for (const p of spots) { const on = within > 0, r = within || edge + 30, k = Math.ceil(r / CELL), i0 = Math.round((p.x - minX) / CELL), j0 = Math.round((p.z - minZ) / CELL);
        for (let j = Math.max(1, j0 - k); j <= Math.min(nz - 2, j0 + k); j++) for (let i = Math.max(1, i0 - k); i <= Math.min(nx - 2, i0 + k); i++) {
          const q = j * nx + i, d = Math.hypot(minX + i * CELL - p.x, minZ + j * CELL - p.z); if (d > r || (on ? cost[q] !== 1 : open(q) === Infinity)) continue;
          const v = d * dear; if (v < (out.get(q) ?? Infinity)) out.set(q, v);
        } }
      if (out.size) break;
    }
    return out;
  };
  const stops: Map<number, number>[] = [];
  for (const hole of c.holes) { const last = hole === c.holes[c.holes.length - 1], o = hole.outline, r = Math.max(...o.map(([x, z]) => Math.hypot(x - hole.centre.x, z - hole.centre.z))); stops.push(near(hole.tees, 4, stops.length ? 1 : 3), near([hole.centre], Math.min(30, r + 3), last ? 3 : 1)); yield; }
  if (stops.some((s) => !s.size)) return null;

  // The cheapest way through one place at each tee and green, in order: each leg starts from everything that the last one cost.
  let from = new Map<number, number>(stops[0]); const back: Int8Array[] = [], best = new Float64Array(n), done = new Uint8Array(n), top: [number, number] = [0, 0];
  for (let k = 1; k < stops.length; k++) {
    best.fill(Infinity); done.fill(0);
    // Which neighbour each cell is reached from, counted from 0 to 8, or -1 where a leg starts.
    const to = stops[k], via = new Int8Array(n).fill(-1), q = new Heap(), got = new Map<number, number>(); let limit = Infinity, turns = 0;
    for (const [i, v] of from) { best[i] = v; q.push(v, i); }
    while (q.size) {
      if (!(++turns % 1500)) yield; q.pop(top); const [d, i] = top; if (done[i]) continue; done[i] = 1; if (d > limit) break;
      const end = to.get(i); if (end !== undefined) { got.set(i, d + end); limit = Math.min(limit, d + end + REACH * 3); }
      const ix = i % nx, iz = (i - ix) / nx, here = open(i); if (ix < 1 || iz < 1 || ix > nx - 2 || iz > nz - 2) continue;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const j = i + b * nx + a; if (j === i || done[j]) continue; const there = open(j); if (there === Infinity || overSide(i, j)) continue;
        const v = d + (a && b ? 1.4142 : 1) * CELL * (here + there) * 0.5 + ((here === 1) === (there === 1) ? 0 : STEP_OFF); if (v < best[j]) { best[j] = v; via[j] = (1 - b) * 3 + 1 - a; q.push(v, j); }
      }
    }
    if (!got.size) return null; back.push(via); from = got; yield;
  }
  let at = -1, least = Infinity; for (const [i, v] of from) if (v < least) { least = v; at = i; }
  // Back from the last green. The cost of a stop never changes which cell a leg came from.
  const raw: { x: number; z: number; on: boolean; hole: number }[] = [];
  for (let k = back.length - 1; k >= 0; k--) { const hole = (k >> 1) + (k & 1); for (;;) { const was = back[k][at]; raw.push({ x: px[at], z: pz[at], on: cost[at] === 1, hole }); if (was < 0) break; at += (Math.floor(was / 3) - 1) * nx + (was % 3) - 1; } if (k) raw.pop(); }
  raw.reverse(); return measure(c, raw);
}

function measure(c: Course, raw: { x: number; z: number; on: boolean; hole: number }[]): Loop | null {
  if (raw.length < 4) return null;
  const wall = { x: 0, z: 0, depth: 0 }; let y = c.height(raw[0].x, raw[0].z), was = raw[0];
  let line = raw.map((p) => { y = c.stand(p.x, p.z, y + Math.hypot(p.x - was.x, p.z - was.z) * 0.1); was = p; return { ...p, y }; });
  /** Whether a cart fits here: clear of trunks, walls and water, and inside the edge of the course. */
  const fits = (x: number, z: number, y: number): boolean => !c.fenced(x, z) && !c.treesNear(x, z).some((t) => Math.hypot(t.x - x, t.z - z) < t.trunkRadius + ROOM)
    && (!c.structures.near(x, z) || !c.structures.push(x, z, y + 0.9, ROOM, wall)) && (c.fields.water.bilinear(x, z) < -0.2 || (c.structures.near(x, z) && c.structures.floor(x, z, y)?.kind === 'path'));
  // Cells make a staircase. Evened out, they make a line, which must not be pulled into anything on the inside of a corner.
  for (let pass = 0; pass < 4; pass++) line = line.map((p, i) => {
    const a = line[i - 1], b = line[i + 1]; if (!a || !b || (p.on && pass > 1)) return p; const k = p.on ? 0.5 : 0.34, x = p.x * k + (a.x + b.x) * (1 - k) * 0.5, z = p.z * k + (a.z + b.z) * (1 - k) * 0.5; return fits(x, z, p.y) ? { ...p, x, z } : p;
  });
  const points: LoopPoint[] = []; let s = 0; y = line[0].y;
  for (const p of line) { const q = points[points.length - 1], d = q ? Math.hypot(p.x - q.x, p.z - q.z) : 0; if (q && d < 0.5) continue; s += d; y = c.stand(p.x, p.z, y + d * 0.1); points.push({ x: p.x, y, z: p.z, s, gap: !p.on, hole: p.hole }); }
  // On a very short course one spot can serve two holes, but it always ends on the last.
  points[points.length - 1].hole = c.holes.length - 1;
  const runs = (gap: boolean, short: number): void => { for (let i = 0; i < points.length;) { let j = i; while (j < points.length && points[j].gap === points[i].gap) j++; if (points[i].gap === gap && i && j < points.length && points[j].s - points[i - 1].s < short) for (let k = i; k < j; k++) points[k].gap = !gap; i = j; } };
  runs(true, BREAK); runs(false, TOUCH); const length = s; let grass = 0; for (let i = 1; i < points.length; i++) if (points[i].gap) grass += points[i].s - points[i - 1].s;

  const at = (s: number): LoopPoint & { ux: number; uz: number } => {
    let i = 1, j = points.length - 1; while (i < j) { const m = (i + j) >> 1; if (points[m].s < s) i = m + 1; else j = m; }
    const a = points[i - 1], b = points[i], t = Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s))), back = points[Math.max(0, i - 2)], on = points[Math.min(points.length - 1, i + 1)], l = Math.hypot(on.x - back.x, on.z - back.z) || 1;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, s, gap: b.gap, hole: b.hole, ux: (on.x - back.x) / l, uz: (on.z - back.z) / l };
  };
  // Both ends of every gap have a gate, whatever else is near. Where one begins at the start or ends at the finish, that gate will do.
  const marks: { s: number; kind: GateKind }[] = [{ s: 0, kind: 'start' }];
  for (let i = 1; i < points.length; i++) if (points[i].gap !== points[i - 1].gap && points[i - 1].s > 2 && length - points[i - 1].s > 2) marks.push({ s: points[i - 1].s, kind: points[i].gap ? 'leave' : 'join' });
  marks.push({ s: length, kind: 'finish' });
  const gates: Gate[] = []; const put = (s: number, kind: GateKind) => { const p = at(s), before = gates[gates.length - 1]; gates.push({ x: p.x, y: p.y, z: p.z, ux: p.ux, uz: p.uz, half: kind === 'path' ? NARROW : WIDE, kind, s, hole: p.hole, gap: !!before && at((before.s + s) / 2).gap }); };
  marks.forEach((m, i) => {
    const last = marks[i - 1]; if (last) { const d = m.s - last.s, n = Math.ceil(d / APART);
      for (let k = 1; k < n; k++) { let s = last.s + (d * k) / n, p = at(s); // Not inside a tunnel or on a bridge, where the posts would stand in the wall.
        for (let o = 0; o < 24 && c.structures.near(p.x, p.z); o += 3) { const q = at(s + o); if (!c.structures.near(q.x, q.z)) { s += o; p = q; break; } }
        if (s - gates[gates.length - 1].s > CLOSE && m.s - s > CLOSE) put(s, p.gap ? 'grass' : 'path'); } }
    put(m.s, m.kind);
  });
  const drops: number[] = [], level: number[] = []; y = points[0].y; for (let d = 0; d <= length; d++) { const p = at(d); y = c.stand(p.x, p.z, y + 0.1); level.push(y); }
  for (let i = 2; i < level.length; i++) {
    if (i - (drops[drops.length - 1] ?? -99) < 25) continue; const climb = (level[i] - level[i - 2]) / 2;
    for (let d = 2; d < 14 && i + d < level.length; d++) if (level[i] + climb * d - 6.5 * (d / FAST) ** 2 - level[i + d] > AIR) { drops.push(i); break; }
  }
  return { points, gates, length, grass, drops };
}
