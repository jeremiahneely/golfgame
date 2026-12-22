import { expect, it } from 'vitest';
import { loadCourse } from './helpers';

it('lets the golfer walk from every green to the next tee', () => {
  const c = loadCourse(), h = c.heights, cell = 1, nx = Math.floor(((h.nx - 1) * h.cell) / cell), nz = Math.floor(((h.nz - 1) * h.cell) / cell);
  const at = (x: number, z: number) => Math.round((z - h.minZ) / cell) * nx + Math.round((x - h.minX) / cell);
  const open = (x: number, z: number): boolean => {
    if (c.outOfBounds(x, z) || c.treesNear(x, z).some((t) => Math.hypot(t.x - x, t.z - z) < t.trunkRadius + 0.32)) return false;
    return c.fields.water.bilinear(x, z) <= -0.35 || (c.structures.near(x, z) && c.structures.floor(x, z, 1e3)?.y !== undefined);
  };
  // Everything that can be reached from the first tee.
  const seen = new Uint8Array(nx * nz), start = c.holes[0].tee('middle'), todo = [at(start.x, start.z)]; seen[todo[0]] = 1;
  while (todo.length) {
    const k = todo.pop()!, i = k % nx, j = (k - i) / nx;
    for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
      const n = b * nx + a; if (a < 1 || b < 1 || a >= nx - 1 || b >= nz - 1 || seen[n]) continue;
      if (open(h.minX + a * cell, h.minZ + b * cell)) { seen[n] = 1; todo.push(n); }
    }
  }
  const shut = c.holes.flatMap((o) => [...(['back', 'middle', 'front'] as const).map((t) => [`tee ${o.number} ${t}`, o.tee(t)] as const), [`green ${o.number}`, o.centre] as const]).filter(([, p]) => !seen[at(p.x, p.z)]).map(([n]) => n);
  expect(shut).toEqual([]);
}, 30_000);
