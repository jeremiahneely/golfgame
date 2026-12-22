import type { SurfaceId, V3 } from '../physics/types';
import { rng } from '../physics/types';
import type { Course } from './course';
import type { MiniData, MiniHoleData } from './data';
import { Grid } from './grid';
import { Hole } from './hole';
import { signedDistance, smoothstep, type Point } from './shapes';
import type { Push, Solid } from './structures';

type Spot = { x: number; z: number };
/** How much speed a ball keeps when it meets a kerb or a boulder squarely. Rolling takes a good part of the rest. */
export const KERB_BOUNCE = 0.78;
/** The kerb stands at least this far above the carpet, in metres, even where the carpet climbs over a mound. */
export const KERB = 0.045;
/** Strokes after which the ball is picked up. */
export const MOST_STROKES = 6;

/** Something standing on a carpet that a ball bounces off. `top` is its height in the frame. */
export interface Block { poly: Float64Array; top: number; minX: number; maxX: number; minZ: number; maxZ: number }
const block = (points: readonly Point[], top: number): Block => {
  const xs = points.map((p) => p[0]), zs = points.map((p) => p[1]);
  return { poly: Float64Array.from(points.flat()), top, minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
};
/** A corner given along and across something that is turned `turn` degrees counter-clockwise, seen from above. */
export function turned(at: Point, turn: number, along: number, across: number): Point {
  const a = (turn * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [at[0] + along * c - across * s, at[1] - along * s - across * c];
}
/** The uneven outline of a boulder. The same one is drawn and bounced off. */
export function rockOutline(rock: MiniHoleData['rocks'][number]): Point[] {
  const random = rng(Math.round(Math.abs(rock.at[0] * 131 + rock.at[1] * 977)) + 5), n = 11;
  return Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, r = 0.5 * (0.88 + 0.16 * random()); return turned(rock.at, rock.turn, Math.cos(a) * rock.size[0] * r, Math.sin(a) * rock.size[1] * r); });
}

/** One carpet: its outline, how it climbs and falls between tee and cup, and what stands on it. */
export class Lane {
  readonly poly: Float64Array;
  readonly blocks: Block[] = [];
  readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number;
  /** Unit vector from the tee to the cup, and how far that is. */
  readonly fx: number; readonly fz: number; readonly length: number;

  constructor(readonly data: MiniHoleData) {
    const o = block(data.outline, 0); this.poly = o.poly; this.minX = o.minX; this.maxX = o.maxX; this.minZ = o.minZ; this.maxZ = o.maxZ;
    const dx = data.cup[0] - data.tee[0], dz = data.cup[1] - data.tee[1]; this.length = Math.hypot(dx, dz); this.fx = dx / this.length; this.fz = dz / this.length;
    for (const r of data.rocks) this.blocks.push(block(rockOutline(r), this.height(r.at[0], r.at[1]) + r.height));
    if (data.post) { const p = data.post; this.blocks.push(block(Array.from({ length: 8 }, (_, i) => [p[0] + Math.cos((i * Math.PI) / 4) * 0.06, p[1] + Math.sin((i * Math.PI) / 4) * 0.06] as Point), this.height(...p) + 1.5)); }
    const h = data.house;
    if (h) for (const s of [-1, 1]) {
      const [l, w] = [h.size[0] / 2, h.size[1] / 2], corner = (a: number, b: number) => turned(h.at, h.turn, a, b * s);
      this.blocks.push(block([corner(-l, h.gap / 2), corner(l, h.gap / 2), corner(l, w), corner(-l, w)], this.height(...h.at) + h.eaves));
    }
  }
  /** Distance inside the carpet's edge. */
  inside(x: number, z: number): number { return x < this.minX - 1 || x > this.maxX + 1 || z < this.minZ - 1 || z > this.maxZ + 1 ? -1 : signedDistance(this.poly, x, z); }
  /** How far along the way to the cup a spot is. */
  along(x: number, z: number): number { return (x - this.data.tee[0]) * this.fx + (z - this.data.tee[1]) * this.fz; }
  /** Extra height of the mound or ramp at a distance from the tee. */
  rise(s: number): number {
    const r = this.data.rise; if (!r.length || s <= r[0][0]) return r[0]?.[1] ?? 0;
    for (let i = 1; i < r.length; i++) if (s < r[i][0]) return r[i - 1][1] + (r[i][1] - r[i - 1][1]) * smoothstep(r[i - 1][0], r[i][0], s);
    return r[r.length - 1][1];
  }
  height(x: number, z: number): number { const s = this.along(x, z), [a, b] = this.data.level; return a + (b - a) * Math.max(-0.25, Math.min(1.35, s / this.length)) + this.rise(s); }
  /** True where the ball can roll in a straight line without meeting a kerb, a boulder or a wall. */
  open(a: Spot, b: Spot): boolean {
    const l = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(l / 0.05);
    for (let i = 1; i < n; i++) { const x = a.x + ((b.x - a.x) * i) / n, z = a.z + ((b.z - a.z) * i) / n; if (this.inside(x, z) < 0.02 || this.blocks.some((k) => signedDistance(k.poly, x, z) > -0.03)) return false; }
    return true;
  }
}

/** The mini golf beside a course: carpets set in concrete, each a short hole of its own. */
export class MiniGolf implements Solid {
  readonly kind = 'path';
  readonly lanes: Lane[];
  readonly holes: Hole[];
  readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number;
  /** Distance inside the edge of the concrete, and the height of its top. */
  readonly slab: Grid; private readonly cap: Grid;

  constructor(course: Course, readonly data: MiniData, survey: (x: number, z: number) => number) {
    const all = data.concrete.flat(), xs = all.map((p) => p[0]), zs = all.map((p) => p[1]), room = 3;
    this.minX = Math.min(...xs) - room; this.maxX = Math.max(...xs) + room; this.minZ = Math.min(...zs) - room; this.maxZ = Math.max(...zs) + room;
    this.lanes = data.holes.map((h) => new Lane(h));
    const grid = (cell: number, at: (x: number, z: number) => number): Grid => {
      const g = new Grid(this.minX, this.minZ, cell, Math.ceil((this.maxX - this.minX) / cell) + 1, Math.ceil((this.maxZ - this.minZ) / cell) + 1);
      for (let iz = 0, i = 0; iz < g.nz; iz++) for (let ix = 0; ix < g.nx; ix++, i++) g.data[i] = at(g.minX + ix * cell, g.minZ + iz * cell);
      return g;
    };
    const rings = data.concrete.map((r) => Float64Array.from(r.flat()));
    this.slab = grid(0.25, (x, z) => { let near = Infinity, odd = false; for (const r of rings) { const d = signedDistance(r, x, z); near = Math.min(near, Math.abs(d)); if (d > 0) odd = !odd; } return odd ? near : -near; });
    // The concrete stands a little over each carpet and follows the survey between them.
    this.cap = grid(0.5, (x, z) => {
      let sum = 0, weight = 0; const add = (h: number, d2: number) => { const w = 1 / (d2 + 0.3) ** 2; sum += h * w; weight += w; };
      for (const l of this.lanes) {
        const [a, b] = l.data.level, reach = l.length + 0.8, s = Math.max(-0.5, Math.min(reach, l.along(x, z))), dx = x - l.data.tee[0] - l.fx * s, dz = z - l.data.tee[1] - l.fz * s;
        add(a + ((b - a) * s) / l.length + KERB, dx * dx + dz * dz);
      }
      add(survey(x, z) + 0.02, 9); return sum / weight;
    });
    this.holes = data.holes.map((h, i) => new Hole(course, { number: i + 1, par: h.par, index: 0, green: 0, tees: [h.tee], line: h.line, name: h.name }, h.outline, [{ id: 'middle', name: 'Middle', note: '', x: h.cup[0], z: h.cup[1], bare: true }]));
  }

  near(x: number, z: number): boolean { return x > this.minX && x < this.maxX && z > this.minZ && z < this.maxZ; }
  lane(x: number, z: number): Lane | null { for (const l of this.lanes) if (x > l.minX && x < l.maxX && z > l.minZ && z < l.maxZ && signedDistance(l.poly, x, z) > 0) return l; return null; }
  /** Height of the concrete, carpets left out. */
  pad(x: number, z: number): number { return this.cap.spline(x, z, 0); }
  /** Height of the carpet or concrete at a spot, or null on the grass round it. */
  height(x: number, z: number): number | null { const l = this.lane(x, z); return l ? l.height(x, z) : this.slab.bilinear(x, z) > 0 ? this.pad(x, z) : null; }
  gradient(x: number, z: number, out: V3): boolean {
    const l = this.lane(x, z), e = 0.02; if (!l && this.slab.bilinear(x, z) <= 0) return false;
    if (l) { out.x = (l.height(x + e, z) - l.height(x - e, z)) / (2 * e); out.z = (l.height(x, z + e) - l.height(x, z - e)) / (2 * e); }
    else { out.x = this.cap.spline(x, z, 1); out.z = this.cap.spline(x, z, 2); }
    return true;
  }
  surface(x: number, z: number): SurfaceId | null { return this.lane(x, z) ? 'carpet' : this.slab.bilinear(x, z) > 0 ? 'path' : null; }

  /** Three spots across a tee to play from. */
  spots(i: number): Spot[] { const l = this.lanes[i], [x, z] = l.data.tee; return [0, -0.26, 0.26].map((s) => ({ x: x - l.fz * s, z: z + l.fx * s })); }
  /** What to aim at from a spot: the cup, or the next corner of the hole while the cup is out of sight. */
  target(i: number, from: Spot): Spot {
    const l = this.lanes[i], cup = { x: l.data.cup[0], z: l.data.cup[1] }; if (!l.data.line.length || l.open(from, cup)) return cup;
    return [...l.data.line].reverse().map(([x, z]) => ({ x, z })).find((p) => Math.hypot(p.x - from.x, p.z - from.z) > 0.25 && l.open(from, p)) ?? cup;
  }
  /** Where a ball that stopped inside the tunnel of a hole comes out, or null when it is not in one. */
  clear(i: number, p: Spot): Spot | null {
    const h = this.lanes[i].data.house; if (!h) return null;
    const a = (h.turn * Math.PI) / 180, dx = p.x - h.at[0], dz = p.z - h.at[1], s = dx * Math.cos(a) - dz * Math.sin(a), t = -dx * Math.sin(a) - dz * Math.cos(a), half = h.size[0] / 2;
    if (Math.abs(s) > half + 0.12 || Math.abs(t) > h.size[1] / 2) return null;
    const [x, z] = turned(h.at, h.turn, (half + 0.3) * (Math.sign(s) || 1), 0); return { x, z };
  }

  // What the ball and the golfer bump into.
  top(): null { return null; }
  under(): number { return Infinity; }
  push(x: number, z: number, y: number, r: number, out: Push): boolean {
    if (!this.near(x, z)) return false;
    const person = r > 0.1;
    for (const l of this.lanes) {
      if (x < l.minX - r || x > l.maxX + r || z < l.minZ - r || z > l.maxZ + r) continue;
      for (const b of l.blocks) {
        if (x < b.minX - r || x > b.maxX + r || z < b.minZ - r || z > b.maxZ + r || y - r > b.top + (person ? 0.9 : 0)) continue;
        if (contact(b.poly, x, z, r, 1, out)) return true;
      }
      if (person) continue;
      const d = signedDistance(l.poly, x, z);
      // A ball that has hopped the kerb is over it, not against it.
      if (d < r && d > -r && y - r < Math.max(l.height(x, z) + KERB, this.pad(x, z)) - 0.012 && contact(l.poly, x, z, r, -1, out)) return true;
    }
    return false;
  }
}

/** Fills `out` with the way off an outline that a circle touches, from outside it (`side` 1) or from inside (-1). */
function contact(poly: Float64Array, x: number, z: number, r: number, side: 1 | -1, out: Push): boolean {
  const d = signedDistance(poly, x, z) * side; if (d < -r) return false;
  const e = 0.004, gx = signedDistance(poly, x + e, z) - signedDistance(poly, x - e, z), gz = signedDistance(poly, x, z + e) - signedDistance(poly, x, z - e), l = Math.hypot(gx, gz); if (l < 1e-9) return false;
  out.x = (-side * gx) / l; out.z = (-side * gz) / l; out.depth = d + r; out.bounce = KERB_BOUNCE; return true;
}
