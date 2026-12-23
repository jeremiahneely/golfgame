import type { Push, Solid } from './structures';

/**
 * A stadium built round one hole and standing all year, as at TPC Scottsdale's 16th: where its stands are, what a ball and a
 * golfer run into, where the people sit, and what they make of a shot. src/courses/ draws it.
 */
export interface StandData {
  /** `suites` and `tower` are stacked storeys of boxes under a white roof; `open` is plain bleachers. */
  kind: 'suites' | 'tower' | 'open';
  /** The front edge. The stand climbs away from the middle of the hole. */
  line: [number, number][];
  /** Metres front to back. */
  depth: number; levels: number;
}
export interface StadiumData {
  /** Number of the hole inside, and a spot in the middle of it. */
  hole: number; middle: [number, number];
  stands: StandData[];
  /** The way in from the hole before, and the way out. */
  tunnel: [[number, number], [number, number]]; gate: [[number, number], [number, number]];
}

/** Height of the front rail, of one storey, and of the floor of a row over the one in front. */
export const RAIL = 1.3, STOREY = 3.5, RISE = 0.42, TREAD = 0.82;
/** How far each storey stands back from the one below, and the rows of seats in front of a suite. */
export const SETBACK = 2.6, BALCONY = 3;

interface Spot { x: number; z: number }
/** One straight run of a stand. `u` is along its front and `d` back from it; `m0` and `m1` skew its ends to meet the next run. */
export class Run {
  readonly len: number; readonly tx: number; readonly tz: number; readonly nx: number; readonly nz: number;
  constructor(readonly stand: StandData, readonly a: [number, number], readonly b: [number, number], side: number, readonly m0: number, readonly m1: number,
    /** Height of the floor the whole stand is built up from, and of the lowest ground under it. */
    readonly base: number, readonly foot: number, readonly first: boolean, readonly last: boolean) {
    this.len = Math.hypot(b[0] - a[0], b[1] - a[1]); this.tx = (b[0] - a[0]) / this.len; this.tz = (b[1] - a[1]) / this.len; this.nx = -this.tz * side; this.nz = this.tx * side;
  }
  /** The spot `u` along and `d` back. */
  at(u: number, d: number): Spot { return { x: this.a[0] + this.tx * u + this.nx * d, z: this.a[1] + this.tz * u + this.nz * d }; }
  /** Where the run starts and ends at a given depth. */
  from(d: number): number { return this.m0 * d; }
  to(d: number): number { return this.len + this.m1 * d; }
  local(x: number, z: number): { u: number; d: number } { const dx = x - this.a[0], dz = z - this.a[1]; return { u: dx * this.tx + dz * this.tz, d: dx * this.nx + dz * this.nz }; }
  inside(x: number, z: number, margin = 0): boolean {
    const { u, d } = this.local(x, z); if (d < -margin || d > this.stand.depth + margin) return false;
    const k = Math.max(0, Math.min(this.stand.depth, d)); return u >= this.from(k) - (this.first ? margin : 0.02) && u <= this.to(k) + (this.last ? margin : 0.02);
  }
  /** Height of what a ball would land on, `d` back from the front. */
  floor(d: number): number {
    const s = this.stand;
    if (s.kind === 'open') return this.base + 0.6 + Math.max(0, Math.min(Math.floor((d - 0.6) / TREAD), Math.floor((s.depth - 0.6) / TREAD) - 1)) * RISE;
    if (d < 0.7) return this.base + RAIL;
    const level = Math.min(s.levels - 1, Math.floor(d / SETBACK)), row = Math.max(0, Math.min(BALCONY - 1, Math.floor((d - level * SETBACK - 0.7) / TREAD)));
    // Past the last balcony it is all roof.
    return d > (s.levels - 1) * SETBACK + 0.7 + BALCONY * TREAD ? this.roof : this.base + level * STOREY + 0.5 + row * RISE;
  }
  get roof(): number { return this.base + this.stand.levels * STOREY + 0.9; }
  get rows(): number { return Math.floor((this.stand.depth - 0.6) / TREAD); }
}

class RunSolid implements Solid {
  readonly kind = 'path'; readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number;
  constructor(readonly run: Run) {
    const d = run.stand.depth, c = [run.at(run.from(0), 0), run.at(run.to(0), 0), run.at(run.from(d), d), run.at(run.to(d), d)];
    this.minX = Math.min(...c.map((p) => p.x)); this.maxX = Math.max(...c.map((p) => p.x)); this.minZ = Math.min(...c.map((p) => p.z)); this.maxZ = Math.max(...c.map((p) => p.z));
  }
  top(x: number, z: number): number | null { return this.run.inside(x, z) ? this.run.floor(this.run.local(x, z).d) : null; }
  under(): number { return Infinity; }
  push(x: number, z: number, y: number, r: number, out: Push): boolean {
    const run = this.run, { u, d } = run.local(x, z), deep = run.stand.depth, k = Math.max(0, Math.min(deep, d));
    const front = -d, back = d - deep, left = run.first ? run.from(k) - u : -Infinity, right = run.last ? u - run.to(k) : -Infinity, far = Math.max(front, back, left, right);
    if (far > r || (!run.first && u < run.from(k)) || (!run.last && u > run.to(k)) || y > run.floor(k) - 0.04 || y < run.foot - 3) return false;
    if (far === front) { out.x = -run.nx; out.z = -run.nz; } else if (far === back) { out.x = run.nx; out.z = run.nz; } else { const s = far === left ? -1 : 1; out.x = run.tx * s; out.z = run.tz * s; }
    out.depth = r - far; return true;
  }
}

export interface Seat { x: number; y: number; z: number; yaw: number; run: Run; row: number }
/** How the crowd takes something: `cheer` from 0 to 1, or `boo`. */
export interface Mood { kind: 'cheer' | 'boo'; size: number; at: number }
export interface Verdict { holed: boolean; lost: boolean; tee: boolean; onGreen: boolean;
  /** Metres left to the hole, and strokes over or under par when holed. */
  left: number; over: number }

export class Coliseum {
  readonly runs: Run[] = [];
  readonly solids: Solid[];
  /** The last thing the crowd had an opinion about. `at` is in seconds since the page opened. */
  mood: Mood | null = null;

  constructor(readonly data: StadiumData, height: (x: number, z: number) => number) {
    const [mx, mz] = data.middle;
    for (const s of data.stands) {
      const l = s.line, side: number[] = [], samples: number[] = [];
      for (let i = 1; i < l.length; i++) for (let k = 0; k <= 6; k++) samples.push(height(l[i - 1][0] + ((l[i][0] - l[i - 1][0]) * k) / 6, l[i - 1][1] + ((l[i][1] - l[i - 1][1]) * k) / 6));
      const base = Math.max(...samples), foot = Math.min(...samples);
      const normals = l.slice(1).map((b, i) => {
        const a = l[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / len, tz = (b[1] - a[1]) / len;
        side[i] = -tz * (mx - (a[0] + b[0]) / 2) + tx * (mz - (a[1] + b[1]) / 2) > 0 ? -1 : 1;
        return { tx, tz, nx: -tz * side[i], nz: tx * side[i] };
      });
      /** How far a run's end slides along it for each metre back, so it meets its neighbour on the corner's bisector. */
      const skew = (i: number, j: number): number => { const a = normals[i], b = normals[j], x = a.nx + b.nx, z = a.nz + b.nz, along = x * a.tx + z * a.tz, back = x * a.nx + z * a.nz; return along / back; };
      for (let i = 0; i < normals.length; i++) this.runs.push(new Run(s, l[i], l[i + 1], side[i], i ? skew(i, i - 1) : 0, i < normals.length - 1 ? skew(i, i + 1) : 0, base, foot, i === 0, i === normals.length - 1));
    }
    this.solids = this.runs.map((r) => new RunSolid(r));
  }

  get hole(): number { return this.data.hole; }

  /** Whether a spot is in the stands, or within `margin` metres of them. */
  holds(p: Spot, margin = 0.9): boolean { return this.runs.some((r) => r.inside(p.x, p.z, margin)); }

  /** Every seat, front row first within each run. */
  seats(): Seat[] {
    const out: Seat[] = [], SEAT = 0.58;
    for (const run of this.runs) {
      const s = run.stand, yaw = Math.atan2(-run.nx, -run.nz);
      const row = (y: number, d: number, n: number) => { for (let u = run.from(d) + 0.4; u < run.to(d) - 0.3; u += SEAT) { const p = run.at(u, d); out.push({ x: p.x, y, z: p.z, yaw, run, row: n }); } };
      if (s.kind === 'open') for (let r = 0; r < run.rows; r++) row(run.base + 0.6 + r * RISE, 0.6 + r * TREAD + 0.4, r);
      else for (let level = 0; level < s.levels; level++) for (let r = 0; r < BALCONY; r++) row(run.base + level * STOREY + 0.5 + r * RISE, level * SETBACK + 0.7 + r * TREAD + 0.4, r);
    }
    return out;
  }

  /** What the crowd makes of a shot, if anything. A roar for one in the hole, a cheer for one on the green, and boos for a tee shot that misses it. */
  react(v: Verdict, now: number): Mood | null {
    let kind: Mood['kind'] = 'cheer', size = 0;
    if (v.holed) size = v.tee ? 1 : v.over < 0 ? 0.85 : v.over === 0 ? 0.3 : 0;
    else if (v.tee && (v.lost || !v.onGreen)) { kind = 'boo'; size = v.lost ? 1 : 0.7; }
    else if (v.lost) { kind = 'boo'; size = 0.5; }
    else if (v.onGreen) size = v.left < 1.5 ? 0.75 : v.left < 4 ? 0.55 : v.tee ? 0.3 : 0.15;
    return size ? (this.mood = { kind, size, at: now }) : null;
  }
}
