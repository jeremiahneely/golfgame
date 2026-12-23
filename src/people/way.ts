import type { Course } from '../course/course';

export type Spot = { x: number; z: number };
const PUSH = { x: 0, z: 0, depth: 0 };

/** Whether somebody could stand here without getting wet, trespassing or being inside a wall. */
export function walkable(c: Course, x: number, z: number, room = 0.5): boolean {
  if (c.outOfBounds(x, z)) return false;
  const built = c.structures.near(x, z); if (built && c.structures.push(x, z, c.height(x, z) + 0.9, room, PUSH)) return false;
  return c.fields.water.bilinear(x, z) < -room || (built && c.structures.floor(x, z, Infinity) !== null);
}
/** What a step costs. People keep off sand and other groups' greens, and round tree trunks. */
function toll(c: Course, x: number, z: number): number {
  if (!walkable(c, x, z)) return Infinity;
  let k = 1; if (c.fields.sand.bilinear(x, z) > -0.5) k += 5; if (c.tall(x, z) > 0.3) k += 2; if (c.fields.green.bilinear(x, z) > 0) k += 1.2; for (const t of c.treesNear(x, z)) if (Math.hypot(t.x - x, t.z - z) < t.trunkRadius + 1.4) k += 3; return k;
}
/** What a step costs somebody, or Infinity where they cannot go. */
export type Toll = (c: Course, x: number, z: number) => number;
/** Whether a cart could stand here at all: dry, inside the course, and clear of trunks and walls. */
export function drivable(c: Course, x: number, z: number, room = 1.4, steep = 0.7): boolean {
  if (c.outOfBounds(x, z) || c.fields.water.bilinear(x, z) > -room - 0.4) return false;
  if (c.structures.near(x, z) && c.structures.push(x, z, c.height(x, z) + 0.9, room, PUSH)) return false;
  for (const t of c.treesNear(x, z)) if (t.trunkRadius && Math.hypot(t.x - x, t.z - z) < t.trunkRadius + room) return false;
  c.gradient(x, z, SLOPE); return Math.hypot(SLOPE.x, SLOPE.z) < steep;
}
const SLOPE = { x: 0, y: 0, z: 0 };
/** Carts keep to the path where there is one, and never go on a green, a tee or sand. */
export const politeToll: Toll = (c, x, z) => {
  const f = c.fields; if (!drivable(c, x, z) || f.green.bilinear(x, z) > -2.5 || f.sand.bilinear(x, z) > -1.2 || f.tee.bilinear(x, z) > -0.8) return Infinity;
  if (f.path.bilinear(x, z) > 0) return 1; const steep = Math.hypot(SLOPE.x, SLOPE.z); return 1.5 + (c.tall(x, z) > 0.3 ? 2 : 0) + (f.waste.bilinear(x, z) > 0.5 ? 1 : 0) + Math.max(0, steep - 0.25) * 8;
};
/** Somebody angry at the wheel only cares about what would stop them. */
export const wildToll: Toll = (c, x, z) => (drivable(c, x, z, 1.1) ? 1 + (c.fields.sand.bilinear(x, z) > 0 ? 1.5 : 0) : Infinity);

export function open(c: Course, a: Spot, b: Spot, cost: Toll = toll, most = 3.9, step = 1.5): boolean {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / step); for (let i = 1; i < n; i++) { const k = i / n; if (cost(c, a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k) > most) return false; } return true;
}

/** A walk from one place to another round water, walls and bunkers. When there is no way it goes straight, because nobody may be left standing. */
export const way = (c: Course, a: Spot, b: Spot): Spot[] => route(c, a, b, toll, 3.9) ?? [b];
/** The way by some measure of what is hard going, or null when there is none. Straight stretches may cost up to `most` a metre. */
export function route(c: Course, a: Spot, b: Spot, toll: Toll, most: number, step = 1.5): Spot[] | null {
  const far = Math.hypot(b.x - a.x, b.z - a.z); if (far < 2.5 || open(c, a, b, toll, most, step)) return [b];
  const side = 60, x0 = Math.min(a.x, b.x) - side, z0 = Math.min(a.z, b.z) - side, w = Math.abs(a.x - b.x) + side * 2, d = Math.abs(a.z - b.z) + side * 2, cell = Math.max(3, Math.sqrt((w * d) / 6000)), nx = Math.ceil(w / cell) + 1, nz = Math.ceil(d / cell) + 1;
  const cost = new Float32Array(nx * nz).fill(-1), best = new Float64Array(nx * nz).fill(Infinity), from = new Int32Array(nx * nz).fill(-1), at = (p: Spot) => Math.round((p.x - x0) / cell) * nz + Math.round((p.z - z0) / cell), spot = (i: number): Spot => ({ x: x0 + Math.floor(i / nz) * cell, z: z0 + (i % nz) * cell });
  const start = at(a), goal = at(b), end = spot(goal), heap: [number, number][] = [[0, start]]; best[start] = 0;
  const push = (e: [number, number]) => { let i = heap.length; heap.push(e); while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = (): [number, number] => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { let m = i; for (const k of [2 * i + 1, 2 * i + 2]) if (k < heap.length && heap[k][0] < heap[m][0]) m = k; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  while (heap.length) {
    const [f, i] = pop(); if (i === goal) break; const p = spot(i), ix = Math.floor(i / nz), iz = i % nz; if (f > best[i] + Math.hypot(p.x - end.x, p.z - end.z) + 0.01) continue;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const jx = ix + dx, jz = iz + dz; if ((!dx && !dz) || jx < 0 || jz < 0 || jx >= nx || jz >= nz) continue;
      const j = jx * nz + jz, q = spot(j); if (cost[j] < 0) cost[j] = j === goal ? 1 : toll(c, q.x, q.z); const g = best[i] + cost[j] * cell * Math.hypot(dx, dz); if (g < best[j] && (!dx || !dz || toll(c, (p.x + q.x) / 2, (p.z + q.z) / 2) < Infinity)) { best[j] = g; from[j] = i; push([g + Math.hypot(q.x - end.x, q.z - end.z), j]); }
    }
  }
  if (from[goal] < 0) return null;
  const line: Spot[] = [b]; for (let i = from[goal]; i >= 0 && i !== start; i = from[i]) line.push(spot(i)); line.reverse();
  // Straighten it wherever the direct line is clear.
  const out: Spot[] = []; let p = a; for (let i = 0; i < line.length;) { let j = i; for (let k = Math.min(line.length - 1, i + 24); k > i; k--) if (open(c, p, line[k], toll, most, step)) { j = k; break; } out.push(line[j]); p = line[j]; i = j + 1; } return out;
}
