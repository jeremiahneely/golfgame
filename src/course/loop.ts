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
/** What it costs to leave a path and join one again, in metres of path, so that short cuts over the grass are not worth it. */
const STEP_OFF = 60;
/** Metres between the places where a route can turn off a path, and how near a path has to end to another to join it. */
const SPACING = 24, JOIN = 5;
/** What it costs to turn right round, and to turn sharply, in metres of path. */
const ROUND = 600, /** The longest break in a path that is simply driven over, and the deepest water, both in metres. */ BROKEN = 45, FORD = 0.4, SHARP = 40;
/** What a metre costs when it was driven before: the other way, and the same way. */
const BACK = 5, AGAIN = 2;
/** A path that belongs to another hole costs this much more on the way from a tee to its green. */
const STRANGE = 1.8;
/** This far from the line of the hole, or from the line between a green and the next tee, everything starts to cost more. */
const ASIDE = 70;
/** What it is worth to go round behind a green and not past the front of it, in metres of path. */
const BEHIND = 110;
/** What it costs to call a hole driven without moving from its tees to its green. */
const STILL = 300;
/** Tees further ahead of the back ones than this are not waited for at the start. */
const TEES = 110;
/** How many stops are worked out again at a time, and how many times over. */
const AHEAD = 5, PASSES = 4;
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

/** Somewhere the route can turn: on a path, or beside a tee or green that has no path. */
interface Node extends Spot { on: boolean; out: Way[] }
/** One way from a node to the next. `twin` is the same stretch the other way, and `hx, hz` and `tx, tz` how it sets off and how it arrives. */
interface Way { from: Node; to: Node; n: number; twin: number; gap: boolean; length: number; cost: number; line: Spot[]; hx: number; hz: number; tx: number; tz: number; /** What it costs more on the way to each stop, for being another hole's path or far from where this one goes. */ dear: Float32Array }
const gapOf = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.z - b.z);
const toLine = (p: Spot, l: readonly Spot[]): number => { let d = Infinity; for (let i = 1; i < l.length; i++) { const a = l[i - 1], ex = l[i].x - a.x, ez = l[i].z - a.z, t = Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.z - a.z) * ez) / (ex * ex + ez * ez || 1))); d = Math.min(d, Math.hypot(a.x + ex * t - p.x, a.z + ez * t - p.z)); } return d; };

/**
 * Works the route out a little at a time, so that the picture does not stop for it. The answer is null when there is no way round.
 * The cart paths become a network of ways between places where they meet, with ways over the grass where one place is the next one's neighbour. Through that goes the
 * cheapest route past every tee and green in order, where turning round, driving a stretch twice and following another hole's path all cost extra.
 */
export function* findLoop(c: Course): Generator<void, Loop | null> {
  const h = c.heights, { minX, minZ } = h, nx = Math.ceil(((h.nx - 1) * h.cell) / CELL) + 1, nz = Math.ceil(((h.nz - 1) * h.cell) / CELL) + 1, n = nx * nz, f = c.fields, wall = { x: 0, z: 0, depth: 0 };
  const cellAt = (x: number, z: number) => Math.round((z - minZ) / CELL) * nx + Math.round((x - minX) / CELL), slope = { x: 0, y: 0, z: 0 };
  const spot = (i: number): Spot => ({ x: minX + (i % nx) * CELL, z: minZ + Math.floor(i / nx) * CELL });

  // Every stretch of path that a cart gets along, as points a metre or so apart. One that only repeats another is left out.
  const runs: Spot[][] = [], marks = new Map<number, { run: number; i: number; x: number; z: number; ux: number; uz: number }[]>(), key = (x: number, z: number) => Math.floor(x / 6) * 100003 + Math.floor(z / 6);
  const about = (x: number, z: number, r: number) => { const out: { run: number; i: number; d: number; ux: number; uz: number }[] = []; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const m of marks.get(key(x + a * 6, z + b * 6)) ?? []) { const d = Math.hypot(m.x - x, m.z - z); if (d < r) out.push({ run: m.run, i: m.i, d, ux: m.ux, uz: m.uz }); } return out; };
  const clear = (x: number, z: number): boolean => {
    if (c.fenced(x, z)) return false; const built = c.structures.near(x, z), deck = built && c.structures.floor(x, z, 1e4)?.kind === 'path';
    // Paths stop at the mown ground, and where there is water with no bridge over it.
    if (!deck && (f.path.bilinear(x, z) < 0 || f.water.bilinear(x, z) > -0.2)) return false;
    return !(built && !deck && c.structures.push(x, z, c.height(x, z) + 0.9, ROOM, wall)) && !c.treesNear(x, z).some((t) => Math.hypot(t.x - x, t.z - z) < t.trunkRadius + ROOM);
  };
  /** Where a cart drives on over mown ground or through a shallow creek though the path itself is broken. */
  const firm = (x: number, z: number): boolean => !c.fenced(x, z) && f.green.bilinear(x, z) < -1 && f.sand.bilinear(x, z) < -0.5 && (f.water.bilinear(x, z) < -0.2 || c.waterLevel(x, z) - c.height(x, z) < FORD) && !c.treesNear(x, z).some((t) => Math.hypot(t.x - x, t.z - z) < t.trunkRadius + ROOM) && !(c.structures.near(x, z) && c.structures.push(x, z, c.height(x, z) + 0.9, ROOM, wall));
  const broken: [number, number, Spot[]][] = [];
  const ways = [...c.data.paths.filter((p) => p.kind !== 'road').map((p) => openCurve(p.line, 4)), ...c.data.decks.filter((d) => d.kind !== 'grass' && d.kind !== 'road' && d.width >= BRIDGE).map((d) => Float64Array.from(d.line.flat()))];
  for (const line of ways) {
    let run: Spot[] = [], rough = null as Spot[] | null; const mine: Spot[][] = [], cut = () => { if (run.length > 2) { mine.push(run); rough = []; } run = []; };
    for (let i = 2; i < line.length; i += 2) {
      const ax = line[i - 2], az = line[i - 1], ex = line[i] - ax, ez = line[i + 1] - az, l = Math.hypot(ex, ez), steps = Math.max(1, Math.ceil(l)); if (l < 1e-6) continue;
      for (let k = i === 2 ? 0 : 1; k <= steps; k++) { const x = ax + (ex * k) / steps, z = az + (ez * k) / steps; if (clear(x, z) && !about(x, z, 2.2).some((m) => Math.abs(m.ux * ex + m.uz * ez) > 0.94 * l)) { if (!run.length && rough?.length && mine.length) broken.push([runs.length + mine.length - 1, runs.length + mine.length, rough]); rough = null; run.push({ x, z }); } else { if (run.length) cut(); if (rough) { if (rough.length < BROKEN && firm(x, z)) rough.push({ x, z }); else rough = null; } } }
    }
    cut();
    for (const r of mine) { r.forEach((p, i) => { const a = r[Math.max(0, i - 1)], b = r[Math.min(r.length - 1, i + 1)], l = gapOf(a, b) || 1, k = key(p.x, p.z), m = { run: runs.length, i, x: p.x, z: p.z, ux: (b.x - a.x) / l, uz: (b.z - a.z) / l }; const at = marks.get(k); if (at) at.push(m); else marks.set(k, [m]); }); runs.push(r); }
    yield;
  }
  // Where they meet: at an end that comes up to another, and where two cross.
  const cuts = runs.map((r) => new Set([0, r.length - 1])), joins: [number, number, number, number][] = [];
  const meet = (r: number, i: number, q: number, j: number) => { cuts[r].add(i); cuts[q].add(j); joins.push([r, i, q, j]); };
  runs.forEach((r, k) => {
    for (const i of [0, r.length - 1]) { let best: { run: number; i: number; d: number } | null = null; for (const m of about(r[i].x, r[i].z, JOIN)) if ((m.run !== k || Math.abs(m.i - i) > 15) && (!best || m.d < best.d)) best = m; if (best) meet(k, i, best.run, best.i); }
    const last = new Map<number, number>(); r.forEach((p, i) => { for (const m of about(p.x, p.z, 1)) if (m.run > k && i - (last.get(m.run) ?? -99) > 8) { last.set(m.run, i); meet(k, i, m.run, m.i); } });
  });
  const nodes: Node[] = [], all: Way[] = [], place: Map<number, Node>[] = runs.map(() => new Map());
  const join = (from: Node, to: Node, line: Spot[], gap: boolean, cost: number): void => {
    let length = 0; for (let i = 1; i < line.length; i++) length += gapOf(line[i], line[i - 1]); const off = (l: Spot[]) => { let i = 1; while (i < l.length - 1 && gapOf(l[i], l[0]) < 7) i++; const d = gapOf(l[i], l[0]) || 1; return [(l[i].x - l[0].x) / d, (l[i].z - l[0].z) / d]; };
    const other = [...line].reverse(), [ax, az] = off(line), [bx, bz] = off(other), k = all.length, dear = new Float32Array(c.holes.length * 2).fill(1);
    const a: Way = { from, to, n: k, twin: k + 1, gap, length, cost: cost || length, line, hx: ax, hz: az, tx: -bx, tz: -bz, dear }; all.push(a, { ...a, from: to, to: from, n: k + 1, twin: k, line: other, hx: bx, hz: bz, tx: -ax, tz: -az }); from.out.push(a); to.out.push(all[k + 1]);
  };
  runs.forEach((r, k) => {
    const at = [...cuts[k]].sort((a, b) => a - b); for (let i = at.length - 1; i > 0; i--) { const far = at[i] - at[i - 1], m = Math.round(far / SPACING); for (let q = m - 1; q > 0; q--) at.splice(i, 0, at[i - 1] + Math.round((far * q) / m)); }
    at.forEach((i, q) => { const p: Node = { x: r[i].x, z: r[i].z, on: true, out: [] }; nodes.push(p); place[k].set(i, p); if (q) join(place[k].get(at[q - 1])!, p, r.slice(at[q - 1], i + 1), false, 0); });
  });
  for (const [a, b, line] of broken) if (runs[a] && runs[b]) { const p = place[a].get(runs[a].length - 1)!, q = place[b].get(0)!; if (gapOf(p, q) < BROKEN * 1.2) join(p, q, [p, ...line, q], true, gapOf(p, q) * TURF); }
  // Two places where paths meet are one. The ways of the second are handed to the first.
  for (const [r, i, q, j] of joins) { const a = place[r].get(i)!, b = place[q].get(j)!; if (a === b) continue; for (const w of b.out) { w.from = a; all[w.twin].to = a; a.out.push(w); } b.out = []; for (const m of place) for (const [k, v] of m) if (v === b) m.set(k, a); }
  yield;

  // What a tee or green asks for, and a place beside it on the grass where there is no path.
  const cost = new Float32Array(n), ground = (i: number): number => cost[i] ||= land(spot(i));
  const land = ({ x, z }: Spot): number => {
    if (c.fenced(x, z) || f.water.bilinear(x, z) > -2 || f.green.bilinear(x, z) > -3 || f.sand.bilinear(x, z) > -1.6 || f.tee.bilinear(x, z) > -1) return Infinity;
    if (c.treesNear(x, z).some((t) => Math.hypot(t.x - x, t.z - z) < t.trunkRadius + 2.2) || [[EDGE, 0], [-EDGE, 0], [0, EDGE], [0, -EDGE]].some(([a, b]) => c.fenced(x + a, z + b))) return Infinity;
    if (c.structures.near(x, z) && (c.structures.push(x, z, c.height(x, z) + 0.9, 1.6, wall) || c.structures.ceiling(x, z, c.height(x, z)) < Infinity)) return Infinity;
    c.gradient(x, z, slope); const steep = Math.hypot(slope.x, slope.z); if (steep > 0.45) return Infinity;
    const s = c.surface(x, z), base = s === 'path' ? ROAD : s === 'prairie' || s === 'waste' || s === 'rock' ? WILD : TURF; return s === 'rock' ? Infinity : base + 12 * Math.max(0, steep - 0.15);
  };
  const lines = c.holes.map((hole, i): Spot[] => [hole.tees[0], ...c.data.holes[i].line.map(([x, z]) => ({ x, z })), hole.centre]), stops: Map<Node, number>[] = [], real = nodes.filter((p) => p.out.length);
  /** An open spot near this one, or null. */
  const open = (p: Spot, r: number): Spot | null => { let best: Spot | null = null, d = r; const i0 = Math.round((p.x - minX) / CELL), j0 = Math.round((p.z - minZ) / CELL), k = Math.ceil(r / CELL); for (let j = Math.max(1, j0 - k); j <= Math.min(nz - 2, j0 + k); j++) for (let i = Math.max(1, i0 - k); i <= Math.min(nx - 2, i0 + k); i++) { const q = { x: minX + i * CELL, z: minZ + j * CELL }, e = gapOf(p, q); if (e < d && ground(j * nx + i) < Infinity) { d = e; best = q; } } return best; };
  const stop = (price: (p: Spot) => number, spots: Spot[], beside: Spot[], dear: number, far: number): boolean => {
    const out = new Map<Node, number>(); for (const reach of [REACH, far]) { for (const p of real) { const d = Math.min(...spots.map((s) => gapOf(p, s))); if (d < reach) out.set(p, price(p) * dear); } if (out.size) break; }
    for (const s of beside) { const q = open(s, 24); if (q) { const p: Node = { ...q, on: false, out: [] }; nodes.push(p); out.set(p, (price(p) + STEP_OFF) * dear); } }
    stops.push(out); return out.size > 0;
  };
  for (let i = 0; i < c.holes.length; i++) {
    const hole = c.holes[i], l = lines[i], r = Math.max(...hole.outline.map(([x, z]) => Math.hypot(x - hole.centre.x, z - hole.centre.z))), a = l[l.length - 2], d = gapOf(a, hole.centre) || 1, ux = (hole.centre.x - a.x) / d, uz = (hole.centre.z - a.z) / d, back = hole.tees[0];
    // From the back tees if it makes no odds, so that the whole of the hole is driven.
    const tee = (p: Spot) => 2 * Math.min(...hole.tees.map((t) => gapOf(p, t) + 0.5 * gapOf(t, back)));
    // The start stands a little ahead of the tees, so that nobody has to turn round to it from a cart parked beside one.
    const ahead = { x: l[1].x - back.x, z: l[1].z - back.z }, far = Math.hypot(ahead.x, ahead.z) || 1, front = Math.max(...hole.tees.map((t) => ((t.x - back.x) * ahead.x + (t.z - back.z) * ahead.z) / far).filter((v) => v < TEES)) + 14, from = { x: back.x + (ahead.x * front) / far, z: back.z + (ahead.z * front) / far };
    const start = (p: Spot) => gapOf(p, from) + 2 * Math.max(0, front - 7 - ((p.x - back.x) * ahead.x + (p.z - back.z) * ahead.z) / far) + (lines.some((o, k) => k && toLine(p, o) + 12 < toLine(p, l)) ? REACH : 0);
    const green = (p: Spot) => { const x = p.x - hole.centre.x, z = p.z - hole.centre.z, e = Math.hypot(x, z) || 1; return Math.max(0, e - r) * (i + 1 < c.holes.length ? 1 : 5) + (BEHIND * (1 - (x * ux + z * uz) / e)) / 2; };
    const beyond = [[0, 1], [1, 0], [-1, 0]].map(([s, t]) => ({ x: hole.centre.x + (ux * t - uz * s) * (r + 8), z: hole.centre.z + (uz * t + ux * s) * (r + 8) }));
    if (!stop(i ? tee : start, hole.tees, i ? hole.tees.slice(0, 2) : [from], i ? 1 : 25, i ? 0 : REACH * 2) || !stop(green, [hole.centre], beyond, 1, 0)) return null; yield;
  }

  // Ways over the grass: everywhere belongs to the place it is quickest to get to from, and where two of those meet is the best way between them.
  const cheap = new Float64Array(n).fill(Infinity), via = new Int32Array(n).fill(-1), own = new Int32Array(n).fill(-1), q = new Heap(), top: [number, number] = [0, 0], seeds = nodes.filter((p) => !p.on || (p.out.length && !c.structures.near(p.x, p.z)));
  seeds.forEach((p, k) => { const i = cellAt(p.x, p.z); if (own[i] < 0) { own[i] = k; cheap[i] = 0; q.push(0, i); } });
  for (let turns = 1; q.size; turns++) {
    if (!(turns % 3000)) yield; q.pop(top); const [d, i] = top; if (d > cheap[i]) continue; const ix = i % nx, iz = (i - ix) / nx; if (ix < 1 || iz < 1 || ix > nx - 2 || iz > nz - 2) continue; const here = d ? cost[i] : TURF;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const j = i + b * nx + a; if (j === i) continue; const there = ground(j); if (there === Infinity) continue; const v = d + (a && b ? 1.4142 : 1) * CELL * (here + there) * 0.5; if (v < cheap[j]) { cheap[j] = v; via[j] = i; own[j] = own[i]; q.push(v, j); } }
  }
  const links = new Map<number, { v: number; i: number; j: number }>(), m = seeds.length;
  for (let i = nx + 1; i < n - nx - 1; i++) if (own[i] >= 0) for (const j of [i + 1, i + nx, i + nx + 1, i + nx - 1]) { const a = own[i], b = own[j]; if (b < 0 || a === b) continue; const v = cheap[i] + cheap[j] + CELL * TURF, k = Math.min(a, b) * m + Math.max(a, b), was = links.get(k); if (!was || v < was.v) links.set(k, a < b ? { v, i, j } : { v, i: j, j: i }); }
  yield;
  /** Whether there is a way between two places that costs no more than this. */
  const reach = (a: Node, b: Node, most: number): boolean => { const d = new Map<Node, number>([[a, 0]]), open: Node[] = [a]; while (open.length) { let k = 0; for (let i = 1; i < open.length; i++) if (d.get(open[i])! < d.get(open[k])!) k = i; const p = open.splice(k, 1)[0]; if (p === b) return true; for (const w of p.out) { const v = d.get(p)! + w.cost; if (v <= most && v < (d.get(w.to) ?? Infinity)) { d.set(w.to, v); if (!open.includes(w.to)) open.push(w.to); } } } return false; };
  const trail = (i: number): Spot[] => { const out: Spot[] = []; for (let k = i; via[k] >= 0; k = via[k]) out.push(spot(k)); return out; };
  let turns = 0; for (const [k, { v, i, j }] of [...links].sort((a, b) => a[1].v - b[1].v)) { const a = seeds[Math.floor(k / m)], b = seeds[k % m], all = v + (a.on ? STEP_OFF / 2 : 0) + (b.on ? STEP_OFF / 2 : 0); if (!(++turns % 60)) yield; if (!reach(a, b, all * 1.25)) join(a, b, [a, ...trail(i).reverse(), ...trail(j), b], true, all); }
  for (const w of all) if (!(w.n & 1)) {
    const p = w.line[w.line.length >> 1], d = lines.map((l) => toLine(p, l)), far = (v: number) => 1 + Math.min(2, Math.max(0, v - ASIDE) / ASIDE);
    d.forEach((v, i) => { w.dear[i * 2 + 1] = Math.max(far(v), d.some((o, k) => k !== i && o + 12 < v) ? STRANGE : 1); if (i) w.dear[i * 2] = far(toLine(p, [lines[i - 1][lines[i - 1].length - 1], lines[i][0]])); });
  }

  // The cheapest route past all of them. A state is the way it came by and how many stops are behind it, and a route is a list of those.
  const W = all.length, S = stops.length, used = new Uint8Array(W), turnOf = (a: Way, b: Way): number => { const t = a.tx * b.hx + a.tz * b.hz; return t < -0.6 ? ROUND : t < 0 ? SHARP : 0; };
  /** From one state to another, or from the first tee to the last green. Ways in `used` cost more. */
  const solve = function* (first: number, last: number): Generator<void, number[] | null> {
    const k0 = first < 0 ? 1 : Math.floor(first / W), k1 = last < 0 ? S : Math.floor(last / W), base = k0 * W, price = new Float64Array((k1 - k0 + 1) * W).fill(Infinity), from = new Int32Array(price.length).fill(-1), q = new Heap(); let turns = 0;
    const costOf = (w: Way, k: number): number => w.cost * w.dear[k] + (used[w.n] ? AGAIN * w.length : 0) + (used[w.twin] ? BACK * w.length : 0), put = (s: number, d: number, was: number) => { if (d < price[s]) { price[s] = d; from[s] = was; q.push(d, s); } };
    if (first < 0) for (const [p, v] of stops[0]) for (const w of p.out) put(w.n, v + costOf(w, 1), -1); else put(first - base, 0, -1);
    while (q.size) {
      if (!(++turns % 2500)) yield; q.pop(top); const [d, s] = top; if (d > price[s]) continue; const k = k0 + Math.floor(s / W), w = all[s % W];
      if (last < 0 ? k === S : s + base === last) { const out: number[] = []; for (let u = s; u >= 0; u = from[u]) out.push(u + base); return out.reverse(); }
      if (k === k1) continue; const got = stops[k].get(w.to); if (got !== undefined) put(s + W, d + got + (k & 1 && from[s] === s - W ? STILL : 0), s); for (const o of w.to.out) put((k - k0) * W + o.n, d + costOf(o, k) + turnOf(w, o), s);
    }
    return null;
  };
  /** What a whole route costs, with what it drives twice. */
  const total = (route: readonly number[]): number => {
    const seen = new Set<number>(); let sum = stops[0].get(all[route[0] % W].from) ?? 0, was = -1, still = false;
    for (const s of route) { const k = Math.floor(s / W), w = all[s % W]; if (w.n === was) { sum += stops[k - 1].get(w.to)! + (still && !(k & 1) ? STILL : 0); still = true; } else { still = false; sum += w.cost * w.dear[k] + (was < 0 ? 0 : turnOf(all[was], w)) + (seen.has(w.n) ? AGAIN * w.length : 0) + (seen.has(w.twin) ? BACK * w.length : 0); seen.add(w.n); } was = w.n; }
    return sum;
  };
  let route = yield* solve(-1, -1); if (!route) return null; let least = total(route);
  // Then a few stops at a time are worked out again, knowing what the rest of the route drives, until nothing gets better.
  for (let pass = 0, better = true; better && pass < PASSES; pass++) { better = false;
    for (let k = 1; k < S; k++) {
      const end = k + AHEAD, a: number = k === 1 ? 0 : route.findIndex((s) => s >= k * W), b: number = end >= S ? route.length - 1 : route.findIndex((s) => s >= end * W), mid = route.slice(a, b + 1), rest = [...route.slice(0, a), ...route.slice(b + 1)]; used.fill(0); for (const s of rest) used[s % W] = 1;
      const driven = new Set(route.map((s) => s % W)); if (!mid.some((s) => used[s % W] || driven.has(all[s % W].twin))) continue;
      const now = yield* solve(k === 1 ? -1 : route[a], end >= S ? -1 : route[b]); if (!now) continue; const whole: number[] = [...route.slice(0, a), ...now, ...route.slice(b + 1)], cost = total(whole); if (cost < least - 1) { least = cost; route = whole; better = true; } yield;
    }
  }
  const raw: { x: number; z: number; on: boolean; hole: number }[] = []; let was = -1;
  for (const s of route) { const w = all[s % W], k = Math.floor(s / W); if (w.n === was) continue; was = w.n; w.line.forEach((p, i) => { const end = i === w.line.length - 1, last = raw[raw.length - 1]; if (!last || end || gapOf(p, last) >= 2.6) raw.push({ x: p.x, z: p.z, on: !w.gap || ((!i || end) && (i ? w.to : w.from).on), hole: k >> 1 }); }); }
  return measure(c, raw);
}

function measure(c: Course, raw: { x: number; z: number; on: boolean; hole: number }[]): Loop | null {
  if (raw.length < 4) return null;
  const wall = { x: 0, z: 0, depth: 0 }; let y = c.height(raw[0].x, raw[0].z), was = raw[0];
  let line = raw.map((p) => { y = c.stand(p.x, p.z, y + Math.hypot(p.x - was.x, p.z - was.z) * 0.1); was = p; return { ...p, y }; });
  /** Whether a cart fits here: clear of trunks, walls and water, and inside the edge of the course. */
  const fits = (x: number, z: number, y: number): boolean => ![[EDGE, 0], [-EDGE, 0], [0, EDGE], [0, -EDGE]].some(([a, b]) => c.fenced(x + a, z + b)) && !c.treesNear(x, z).some((t) => Math.hypot(t.x - x, t.z - z) < t.trunkRadius + ROOM)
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
