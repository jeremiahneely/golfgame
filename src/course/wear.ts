import { rng } from '../physics/types';
import type { Course } from './course';

/** Shapes the ground can be marked with. The number is what src/render/marks.ts draws. */
export const SHAPE = { divot: 0, pitch: 1, crater: 2, print: 3, track: 4 } as const;
export type Shape = keyof typeof SHAPE;

/** One mark in the ground. Lengths are in metres, `angle` turns its long side from +x toward +z. */
export interface Mark {
  shape: Shape; x: number; z: number; angle: number;
  /** Half its length and width, and how deep it is. */
  long: number; wide: number; deep: number;
  /** 0 to 1: earth laid bare, turf or sand pressed flat, and an old scar healed over or filled with sand. */
  bare: number; press: number; scar: number;
  seed: number;
}

const CELL = 4, MOST = 9000;
const key = (x: number, z: number): number => Math.floor(x / CELL) * 65536 + Math.floor(z / CELL);

/**
 * Everything that has been done to the ground: divots, pitch marks, craters in the sand, footprints and wheel tracks.
 * Marks made in play last until the course is left. Old ones, from the players who came before, are the same every time.
 */
export class Wear {
  private readonly cells = new Map<number, Mark[]>();
  private readonly old = new Map<number, Mark[]>();
  private readonly order: Mark[] = [];
  /** Goes up whenever anything changes, so the drawing knows to start again. */
  version = 0;
  constructor(private readonly course: Course) {}

  private neglected = false;
  /** On a course in poor condition nobody mends pitch marks, and nobody fills divots. */
  get poor(): boolean { return this.neglected; }
  set poor(v: boolean) { if (v !== this.neglected) { this.neglected = v; this.old.clear(); this.version++; } }

  add(m: Mark): Mark {
    const k = key(m.x, m.z), l = this.cells.get(k); if (l) l.push(m); else this.cells.set(k, [m]);
    this.order.push(m); this.version++;
    if (this.order.length > MOST) this.remove(this.order[0]);
    return m;
  }
  remove(m: Mark): void {
    const l = this.cells.get(key(m.x, m.z)), i = l?.indexOf(m) ?? -1; if (l && i >= 0) l.splice(i, 1);
    const j = this.order.indexOf(m); if (j >= 0) this.order.splice(j, 1); this.version++;
  }

  /** Puts right everything done in play. */
  clear(): void { this.cells.clear(); this.order.length = 0; this.version++; }

  /** Every mark, old and new, within `r` of a spot along either axis. */
  near(x: number, z: number, r: number, out: Mark[] = []): Mark[] {
    for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++) for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) {
      const k = cx * 65536 + cz; let past = this.old.get(k); if (!past) this.old.set(k, past = this.history(cx, cz));
      out.push(...past, ...(this.cells.get(k) ?? []));
    }
    return out;
  }
  /** The mark a ball at rest here is sitting in. */
  under(x: number, z: number, except?: ReadonlySet<Mark>): Mark | null {
    let found: Mark | null = null;
    for (const m of this.near(x, z, 0.01)) if (m.deep > 0.0025 && m.shape !== 'pitch' && !except?.has(m)) {
      const c = Math.cos(m.angle), s = Math.sin(m.angle), dx = x - m.x, dz = z - m.z, u = (dx * c + dz * s) / m.long, v = (dz * c - dx * s) / m.wide;
      if (u * u + v * v < 0.8) found = m;
    }
    return found;
  }

  /** Adds the tilt of wheel ruts to the slope a rolling ball feels. */
  tilt(x: number, z: number, out: { x: number; z: number }): void {
    for (let cx = Math.floor((x - 0.5) / CELL); cx <= Math.floor((x + 0.5) / CELL); cx++) for (let cz = Math.floor((z - 0.5) / CELL); cz <= Math.floor((z + 0.5) / CELL); cz++) for (const m of this.cells.get(cx * 65536 + cz) ?? []) {
      if (m.shape !== 'track' || m.deep < 0.004) continue;
      const c = Math.cos(m.angle), s = Math.sin(m.angle), dx = x - m.x, dz = z - m.z, u = Math.abs(dx * c + dz * s) / m.long, v = (dz * c - dx * s) / m.wide;
      if (u >= 1 || Math.abs(v) > 2.2) continue;
      // Steepest at the shoulders of the rut, level along the bottom.
      const e = 0.05, profile = (q: number) => rut(q) * m.deep * (1 - u), rise = (profile(v + e) - profile(v - e)) / (2 * e * m.wide);
      out.x += -s * rise; out.z += c * rise;
    }
  }

  /** What earlier players left in one square: filled divots on tees and fairways, healed pitch marks on greens. */
  private history(cx: number, cz: number): Mark[] {
    const c = this.course, f = c.fields, x0 = cx * CELL, z0 = cz * CELL, out: Mark[] = [], mx = x0 + CELL / 2, mz = z0 + CELL / 2;
    const h = c.heights; if (mx < h.minX || mz < h.minZ || mx > h.minX + (h.nx - 1) * h.cell || mz > h.minZ + (h.nz - 1) * h.cell) return out;
    if (Math.max(f.green.bilinear(mx, mz), f.fairway.bilinear(mx, mz), f.tee.bilinear(mx, mz)) < -3) return out;
    const random = rng((Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) >>> 0);
    // Divots gather where approach shots are played from.
    let approach = Infinity; for (const o of c.holes) approach = Math.min(approach, Math.hypot(o.centre.x - mx, o.centre.z - mz));
    const busy = Math.exp(-(((approach - 95) / 55) ** 2));
    for (let i = 0; i < 9; i++) {
      const x = x0 + random() * CELL, z = z0 + random() * CELL, r = random(), a = random() * Math.PI * 2, seed = random();
      const green = f.green.bilinear(x, z), tee = f.tee.bilinear(x, z), fairway = f.fairway.bilinear(x, z);
      if (green > 0.6) { if (this.neglected && r < 0.45) out.push({ shape: 'pitch', x, z, angle: a, long: 0.026 + 0.016 * seed, wide: 0.022 + 0.012 * seed, deep: 0.003 + 0.003 * seed, bare: 0.55 * seed, press: 0, scar: 0.3 * (1 - seed), seed }); else if (r < 0.2) out.push({ shape: 'pitch', x, z, angle: a, long: 0.02 + 0.014 * seed, wide: 0.018 + 0.01 * seed, deep: 0.0006, bare: 0, press: 0, scar: 0.35 + 0.4 * seed, seed }); }
      else if (tee > 0.5) { if (r < 0.2) out.push(this.scar(x, z, seed, random())); }
      else if (fairway > 0.8 && r < 0.012 + 0.07 * busy) out.push(this.scar(x, z, seed, random()));
    }
    return out;
  }
  private scar(x: number, z: number, seed: number, fresh: number): Mark {
    let best = this.course.holes[0], d = Infinity; for (const h of this.course.holes) { const q = Math.min(...h.tees.map((t) => Math.hypot(t.x - x, t.z - z)), Math.hypot(h.centre.x - x, h.centre.z - z)); if (q < d) { d = q; best = h; } }
    const to = Math.hypot(best.centre.x - x, best.centre.z - z) < 30 ? 0 : Math.atan2(best.centre.z - z, best.centre.x - x);
    return { shape: 'divot', x, z, angle: to + (seed - 0.5) * 0.7, long: 0.06 + 0.06 * seed, wide: 0.034 + 0.018 * fresh, deep: 0.003, bare: fresh > (this.neglected ? 0.3 : 0.8) ? 0.6 : 0, press: 0, scar: fresh > (this.neglected ? 0.3 : 0.8) ? 0.2 : 0.4 + 0.5 * fresh, seed };
  }
}

/** Height across a wheel rut, against its depth: a flat trough with a ridge pushed up along each side. */
export function rut(v: number): number {
  const q = Math.abs(v), t = Math.max(0, Math.min(1, (q - 0.75) / 0.4)), floor = -(1 - t * t * (3 - 2 * t));
  return floor + 0.45 * Math.exp(-(((q - 1.3) / 0.28) ** 2));
}
