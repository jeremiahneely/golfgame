import type { HomeBlock, HomeData } from './data';
import type { Point } from './shapes';
import type { Push, Solid } from './structures';

/** How far a roof reaches past the walls under it. */
export const EAVES = 0.45;
/** Which sides of a block slope down to an eave: the bits of `HomeBlock[1]`, in the order of its sides. */
export const LEFT = 1, RIGHT = 2, FRONT = 4, BACK = 8;

/** One block of a house in its own square frame: `u` across and `v` along. */
export class Block {
  readonly cos: number; readonly sin: number; readonly sides: number;
  readonly u0: number; readonly u1: number; readonly v0: number; readonly v1: number; readonly eave: number; readonly pitch: number;
  constructor([turn, sides, u0, u1, v0, v1, eave, pitch]: HomeBlock) {
    this.cos = Math.cos(turn); this.sin = Math.sin(turn); this.sides = sides; this.u0 = u0; this.u1 = u1; this.v0 = v0; this.v1 = v1; this.eave = eave; this.pitch = sides ? pitch : 0;
  }
  u(x: number, z: number): number { return x * this.cos + z * this.sin; }
  v(x: number, z: number): number { return -x * this.sin + z * this.cos; }
  out(u: number, v: number): Point { return [u * this.cos - v * this.sin, u * this.sin + v * this.cos]; }
  /** Height of the roof over the ground the house stands on. */
  roof(u: number, v: number): number {
    const s = this.sides; if (!s) return this.eave;
    let d = Infinity; if (s & LEFT) d = Math.min(d, u - this.u0); if (s & RIGHT) d = Math.min(d, this.u1 - u); if (s & FRONT) d = Math.min(d, v - this.v0); if (s & BACK) d = Math.min(d, this.v1 - v);
    return this.eave + this.pitch * d;
  }
  /** Distance inside the walls, or negative outside. */
  inside(u: number, v: number): number { return Math.min(u - this.u0, this.u1 - u, v - this.v0, this.v1 - v) - EAVES; }
  /** Corners of the walls, in order round the block. */
  walls(): [number, number][] { const e = EAVES; return [[this.u0 + e, this.v0 + e], [this.u1 - e, this.v0 + e], [this.u1 - e, this.v1 - e], [this.u0 + e, this.v1 - e]]; }
  get solid(): boolean { return this.u1 - this.u0 > 2 * EAVES + 0.4 && this.v1 - this.v0 > 2 * EAVES + 0.4; }
}

/** A house as the survey found it: solid walls, and a roof that is the highest of its blocks. */
export class Home implements Solid {
  readonly kind = 'roof';
  readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number;
  readonly blocks: Block[];
  /** Roofs over a patio, on posts. Nothing stands under them, but a ball can come down on top. */
  readonly cover: Block[];
  constructor(readonly data: HomeData) {
    this.blocks = data.blocks.map((b) => new Block(b)); this.cover = (data.cover ?? []).map((b) => new Block(b));
    const all = [...this.blocks, ...this.cover].flatMap((b) => [b.out(b.u0, b.v0), b.out(b.u1, b.v0), b.out(b.u1, b.v1), b.out(b.u0, b.v1)]), xs = all.map((p) => p[0]), zs = all.map((p) => p[1]);
    this.minX = Math.min(...xs); this.maxX = Math.max(...xs); this.minZ = Math.min(...zs); this.maxZ = Math.max(...zs);
  }
  top(x: number, z: number): number | null {
    let top = -Infinity; for (const b of this.blocks) { const u = b.u(x, z), v = b.v(x, z); if (b.inside(u, v) >= 0) top = Math.max(top, b.roof(u, v)); }
    for (const b of this.cover) { const u = b.u(x, z), v = b.v(x, z); if (b.inside(u, v) >= -EAVES) top = Math.max(top, b.roof(u, v)); }
    return top === -Infinity ? null : this.data.base + top;
  }
  under(): number { return Infinity; }
  push(x: number, z: number, y: number, r: number, out: Push): boolean {
    if (y < this.data.base - 3) return false;
    // Out through the nearest wall that leads outside, not into the next room.
    let best = Infinity, hit = false;
    for (const b of this.blocks) {
      const u = b.u(x, z), v = b.v(x, z), d = b.inside(u, v); if (d < -r || y > this.data.base + b.roof(Math.max(b.u0, Math.min(b.u1, u)), Math.max(b.v0, Math.min(b.v1, v))) - 0.05) continue;
      hit = true;
      const e = EAVES, ways: [number, number, number][] = [[u - b.u0 - e, -1, 0], [b.u1 - e - u, 1, 0], [v - b.v0 - e, 0, -1], [b.v1 - e - v, 0, 1]];
      for (const [deep, du, dv] of ways) {
        const go = deep + r + 0.01; if (go >= best) continue;
        const [nx, nz] = b.out(du, dv), px = x + nx * go, pz = z + nz * go;
        if (this.blocks.some((o) => o !== b && o.inside(o.u(px, pz), o.v(px, pz)) > 0 && y < this.data.base + o.roof(o.u(px, pz), o.v(px, pz)))) continue;
        best = go; out.x = nx; out.z = nz; out.depth = deep + r;
      }
    }
    return hit && best < Infinity;
  }
}

/** A straight run of garden fence. */
export class Fence implements Solid {
  readonly kind = 'roof';
  readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number;
  constructor(readonly ax: number, readonly az: number, readonly bx: number, readonly bz: number, readonly tall: number, private readonly ground: (x: number, z: number) => number) {
    this.minX = Math.min(ax, bx); this.maxX = Math.max(ax, bx); this.minZ = Math.min(az, bz); this.maxZ = Math.max(az, bz);
  }
  top(): null { return null; }
  under(): number { return Infinity; }
  push(x: number, z: number, y: number, r: number, out: Push): boolean {
    const ex = this.bx - this.ax, ez = this.bz - this.az, k = Math.max(0, Math.min(1, ((x - this.ax) * ex + (z - this.az) * ez) / (ex * ex + ez * ez))), dx = x - this.ax - ex * k, dz = z - this.az - ez * k, d = Math.hypot(dx, dz), room = r + 0.04;
    if (d >= room || y > this.ground(x, z) + this.tall) return false;
    const l = Math.hypot(ex, ez), s = d || 1; out.x = d ? dx / s : -ez / l; out.z = d ? dz / s : ex / l; out.depth = room - d; out.bounce = 0.35; return true;
  }
}

/** A stretch of a block's wall that no other block hides, from `a` to `b` in the block's own frame with the outside on its right. */
export interface Stretch { block: Block; side: number; a: [number, number]; b: [number, number]; n: [number, number]; long: number }
/** The walls of a house that can be seen, so that doors and windows go where a wall really is. */
export function stretches(home: Home): Stretch[] {
  const out: Stretch[] = [], blocks = home.blocks.filter((b) => b.solid);
  blocks.forEach((b, i) => {
    const c = b.walls(), order = [FRONT, RIGHT, BACK, LEFT], normals: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    c.forEach((p, k) => {
      const q = c[(k + 1) % 4], long = Math.hypot(q[0] - p[0], q[1] - p[1]), n = normals[k], steps = Math.max(1, Math.ceil(long / 0.2));
      let from = -1;
      for (let s = 0; s <= steps; s++) {
        let open = s < steps;
        if (open) {
          const t = (s + 0.5) / steps, [x, z] = b.out(p[0] + (q[0] - p[0]) * t + n[0] * 0.05, p[1] + (q[1] - p[1]) * t + n[1] * 0.05), up = b.eave + b.pitch * EAVES;
          // A wall that another one covers is left out, and of two in the same plane only the first is kept.
          open = !blocks.some((o, j) => j !== i && o.inside(o.u(x, z), o.v(x, z)) > (j < i ? -0.12 : 0.02) && o.eave + o.pitch * EAVES > up - 0.35);
        }
        if (open && from < 0) from = s;
        if (!open && from >= 0) {
          const f = from / steps, t = s / steps; from = -1; if ((t - f) * long < 0.25) continue;
          out.push({ block: b, side: order[k], a: [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f], b: [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], n, long: (t - f) * long });
        }
      }
    });
  });
  return out;
}
