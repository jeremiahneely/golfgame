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
function open(c: Course, a: Spot, b: Spot): boolean {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 1.5); for (let i = 1; i < n; i++) { const k = i / n; if (toll(c, a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k) > 3.9) return false; } return true;
}

/** A walk from one place to another round water, walls and bunkers. When there is no way it goes straight, because nobody may be left standing. */
export function way(c: Course, a: Spot, b: Spot): Spot[] {
  const far = Math.hypot(b.x - a.x, b.z - a.z); if (far < 2.5 || open(c, a, b)) return [b];
  const side = 60, x0 = Math.min(a.x, b.x) - side, z0 = Math.min(a.z, b.z) - side, w = Math.abs(a.x - b.x) + side * 2, d = Math.abs(a.z - b.z) + side * 2, cell = Math.max(3, Math.sqrt((w * d) / 6000)), nx = Math.ceil(w / cell) + 1, nz = Math.ceil(d / cell) + 1;
  const cost = new Float32Array(nx * nz).fill(-1), best = new Float64Array(nx * nz).fill(Infinity), from = new Int32Array(nx * nz).fill(-1), at = (p: Spot) => Math.round((p.x - x0) / cell) * nz + Math.round((p.z - z0) / cell), spot = (i: number): Spot => ({ x: x0 + Math.floor(i / nz) * cell, z: z0 + (i % nz) * cell });
  const start = at(a), goal = at(b), end = spot(goal), heap: [number, number][] = [[0, start]]; best[start] = 0;
  const push = (e: [number, number]) => { let i = heap.length; heap.push(e); while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = (): [number, number] => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { let m = i; for (const k of [2 * i + 1, 2 * i + 2]) if (k < heap.length && heap[k][0] < heap[m][0]) m = k; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  while (heap.length) {
    const [f, i] = pop(); if (i === goal) break; const p = spot(i), ix = Math.floor(i / nz), iz = i % nz; if (f > best[i] + Math.hypot(p.x - end.x, p.z - end.z) + 0.01) continue;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const jx = ix + dx, jz = iz + dz; if ((!dx && !dz) || jx < 0 || jz < 0 || jx >= nx || jz >= nz) continue;
      const j = jx * nz + jz, q = spot(j); if (cost[j] < 0) cost[j] = j === goal ? 1 : toll(c, q.x, q.z); const g = best[i] + cost[j] * cell * Math.hypot(dx, dz); if (g < best[j]) { best[j] = g; from[j] = i; push([g + Math.hypot(q.x - end.x, q.z - end.z), j]); }
    }
  }
  if (from[goal] < 0) return [b];
  const line: Spot[] = [b]; for (let i = from[goal]; i >= 0 && i !== start; i = from[i]) line.push(spot(i)); line.reverse();
  // Straighten it wherever the direct line is clear.
  const out: Spot[] = []; let p = a; for (let i = 0; i < line.length;) { let j = i; for (let k = Math.min(line.length - 1, i + 24); k > i; k--) if (open(c, p, line[k])) { j = k; break; } out.push(line[j]); p = line[j]; i = j + 1; } return out;
}
