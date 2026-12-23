import type { BuildingData, DeckData } from './data';
import { signedDistance } from './shapes';

/** Anything built that stands on or over the ground: solid sides, and a top that can be stood on. */
export interface Solid { kind: 'roof' | 'path' | 'rough'; minX: number; maxX: number; minZ: number; maxZ: number;
  /** Height of the top at a spot, or null where there is none, and of its underside. */
  top(x: number, z: number): number | null; under(x: number, z: number): number;
  push(x: number, z: number, y: number, r: number, out: Push): boolean }
class Building implements Solid {
  readonly kind = 'roof';
  readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number;
  private readonly poly: Float64Array;
  /** Furthest any point inside is from a wall, where a pitched roof peaks. */
  readonly deep: number;
  constructor(readonly data: BuildingData) {
    this.poly = Float64Array.from(data.outline.flat());
    const xs = data.outline.map((p) => p[0]), zs = data.outline.map((p) => p[1]);
    this.minX = Math.min(...xs); this.maxX = Math.max(...xs); this.minZ = Math.min(...zs); this.maxZ = Math.max(...zs);
    let deep = 0.5; const step = Math.max(0.5, Math.min(this.maxX - this.minX, this.maxZ - this.minZ) / 16);
    for (let x = this.minX; x < this.maxX; x += step) for (let z = this.minZ; z < this.maxZ; z += step) deep = Math.max(deep, this.inside(x, z));
    this.deep = deep;
  }
  inside(x: number, z: number): number { return signedDistance(this.poly, x, z); }
  top(x: number, z: number): number | null {
    const d = this.inside(x, z), b = this.data; if (d < 0) return null;
    return b.base + (b.roof === 'flat' ? b.eaves : b.eaves + (b.ridge - b.eaves) * Math.min(1, d / this.deep));
  }
  under(): number { return Infinity; }
  push(x: number, z: number, y: number, r: number, out: Push): boolean {
    if (y > this.data.base + this.data.eaves - 0.05 || y < this.data.base - 3) return false;
    const d = this.inside(x, z); if (d < -r) return false;
    const e = 0.05, gx = this.inside(x + e, z) - this.inside(x - e, z), gz = this.inside(x, z + e) - this.inside(x, z - e), l = Math.hypot(gx, gz) || 1;
    out.x = -gx / l; out.z = -gz / l; out.depth = d + r; return true;
  }
}

/** A strip carried over lower ground: a road over a cart tunnel, or a bridge. */
export class Deck implements Solid {
  readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number;
  readonly kind: 'path' | 'rough';
  private readonly along: number[] = [0];
  constructor(readonly data: DeckData) {
    const l = data.line, r = data.width / 2 + 1, xs = l.map((p) => p[0]), zs = l.map((p) => p[1]);
    this.minX = Math.min(...xs) - r; this.maxX = Math.max(...xs) + r; this.minZ = Math.min(...zs) - r; this.maxZ = Math.max(...zs) + r;
    this.kind = data.kind === 'grass' ? 'rough' : 'path';
    for (let i = 1; i < l.length; i++) this.along.push(this.along[i - 1] + Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]));
  }
  /** Distance from the centre line (left negative), and height of the top there. */
  at(x: number, z: number): { off: number; top: number; end: number } {
    const l = this.data.line, t = this.data.top; let best = Infinity, off = 0, top = 0, end = 0;
    for (let i = 1; i < l.length; i++) {
      const [ax, az] = l[i - 1], ex = l[i][0] - ax, ez = l[i][1] - az, q = ex * ex + ez * ez, raw = ((x - ax) * ex + (z - az) * ez) / q, k = Math.max(0, Math.min(1, raw));
      const dx = x - ax - ex * k, dz = z - az - ez * k, d = Math.hypot(dx, dz);
      if (d < best) { best = d; off = Math.sign(ex * dz - ez * dx) * d; top = t[i - 1] + (t[i] - t[i - 1]) * k; end = i === 1 && raw < 0 ? -raw * Math.sqrt(q) : i === l.length - 1 && raw > 1 ? (raw - 1) * Math.sqrt(q) : 0; }
    }
    return { off, top, end };
  }
  top(x: number, z: number): number | null { const a = this.at(x, z); return a.end > 0.01 || Math.abs(a.off) > this.data.width / 2 ? null : a.top; }
  under(x: number, z: number): number { const t = this.top(x, z); return t === null ? Infinity : t - this.data.thick; }
  push(x: number, z: number, y: number, r: number, out: Push): boolean {
    const a = this.at(x, z), half = this.data.width / 2;
    if (this.data.rail && a.end < 0.01 && y > a.top - 0.4 && y < a.top + this.data.rail && Math.abs(Math.abs(a.off) - half) < r + 0.05) {
      const e = 0.05, s = Math.sign(a.off) * (Math.abs(a.off) < half ? -1 : 1), gx = this.at(x + e, z).off - this.at(x - e, z).off, gz = this.at(x, z + e).off - this.at(x, z - e).off, l = Math.hypot(gx, gz) || 1;
      out.x = (gx / l) * s; out.z = (gz / l) * s; out.depth = r + 0.05 - Math.abs(Math.abs(a.off) - half); return true;
    }
    // Below the top it is earth and masonry, apart from the passage cut through it.
    const p = this.data.passage; if (!p || y > a.top - this.data.thick * 0.5 || a.end > r || Math.abs(a.off) > half + r) return false;
    const [ax, az] = p.line[0], [bx, bz] = p.line[1], l = Math.hypot(bx - ax, bz - az), fx = (bx - ax) / l, fz = (bz - az) / l, side = (x - ax) * -fz + (z - az) * fx, room = p.width / 2 - r;
    if (Math.abs(side) <= room) return false;
    // Someone in the mouth is pushed back into the passage; anyone further out is pushed off the face of the wall.
    if (Math.abs(side) < p.width / 2 + 0.6) { const s = Math.sign(side); out.x = fz * s; out.z = -fx * s; out.depth = Math.abs(side) - room; return true; }
    const s = Math.sign(a.off) || 1, e = 0.05, gx = this.at(x + e, z).off - this.at(x - e, z).off, gz = this.at(x, z + e).off - this.at(x, z - e).off, g = Math.hypot(gx, gz) || 1;
    out.x = (gx / g) * s; out.z = (gz / g) * s; out.depth = half + r - Math.abs(a.off); return out.depth > 0;
  }
}
/** `bounce` is the share of its speed a ball keeps, where a wall says so itself. */
export interface Push { x: number; z: number; depth: number; bounce?: number }

const CELL = 8, STEP = 0.7;
/** Finds what is built near a spot. Where nothing is, `near` is a single array lookup. */
export class Structures {
  readonly decks: Deck[]; readonly buildings: Building[];
  private readonly map = new Map<number, Solid[]>();
  constructor(buildings: readonly BuildingData[], decks: readonly DeckData[], mini: Solid | null = null) {
    this.buildings = buildings.map((b) => new Building(b)); this.decks = decks.map((d) => new Deck(d));
    for (const s of [...this.buildings, ...this.decks, ...(mini ? [mini] : [])]) this.add(s);
  }
  private cells(s: Solid, each: (k: number) => void): void { for (let ix = Math.floor((s.minX - 2) / CELL); ix <= Math.floor((s.maxX + 2) / CELL); ix++) for (let iz = Math.floor((s.minZ - 2) / CELL); iz <= Math.floor((s.maxZ + 2) / CELL); iz++) each(ix * 8192 + iz); }
  /** Puts up something that is not there all year round, and takes it down again. */
  add(s: Solid): void { this.cells(s, (k) => { const l = this.map.get(k); if (l) l.push(s); else this.map.set(k, [s]); }); }
  remove(s: Solid): void { this.cells(s, (k) => { const l = this.map.get(k)?.filter((q) => q !== s); if (l?.length) this.map.set(k, l); else this.map.delete(k); }); }
  private at(x: number, z: number): Solid[] | undefined { return this.map.get(Math.floor(x / CELL) * 8192 + Math.floor(z / CELL)); }
  near(x: number, z: number): boolean { return this.at(x, z) !== undefined; }
  /** The top that something at height `y` is on or above. */
  floor(x: number, z: number, y: number): { y: number; kind: Solid['kind'] } | null {
    let best: { y: number; kind: Solid['kind'] } | null = null;
    for (const s of this.at(x, z) ?? []) { const t = s.top(x, z); if (t !== null && t < y + STEP && (!best || t > best.y)) best = { y: t, kind: s.kind }; }
    return best;
  }
  /** Underside of whatever is overhead. */
  ceiling(x: number, z: number, y: number): number { let low = Infinity; for (const s of this.at(x, z) ?? []) { const t = s.top(x, z); if (t !== null && t >= y + STEP) low = Math.min(low, s.under(x, z)); } return low; }
  /** Fills `out` with the way out of a wall that a ball or body of radius `r` is touching. */
  push(x: number, z: number, y: number, r: number, out: Push): boolean { for (const s of this.at(x, z) ?? []) if (s.push(x, z, y, r, out)) return true; return false; }
}
