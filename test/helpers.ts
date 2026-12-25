import { readFileSync, readdirSync } from 'node:fs';
import { afterAll, beforeAll } from 'vitest';
import { Course } from '../src/course/course';
import { parseCourse } from '../src/course/data';

export function loadCourse(id = 'dam9'): Course {
  const base = new URL(`../public/assets/${id}`, import.meta.url).pathname;
  const bin = Buffer.from(readFileSync(`${base}.b64.txt`, 'utf8'), 'base64');
  return new Course(parseCourse(JSON.parse(readFileSync(`${base}.json`, 'utf8')),
    bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length) as ArrayBuffer));
}
/**
 * A course, and whatever else is worked out from it, for the tests of one `describe`. It is in memory only while they run: all the courses at once take several gigabytes.
 * What it returns is empty until then, so it can only be used inside a test.
 */
export function held<T extends { course: Course }>(make: () => T): T {
  const it = {} as T; beforeAll(() => { Object.assign(it, make()); }, 60_000); afterAll(() => { for (const k in it) delete it[k]; }); return it;
}
/** The holes of a course, from its file alone. */
export const holesOf = (id: string): { number: number; par: number }[] => (JSON.parse(readFileSync(new URL(`../public/assets/${id}.json`, import.meta.url), 'utf8')) as { holes: { number: number; par: number }[] }).holes;
/** Every course, or only the one named by COURSE=<id>. */
export const COURSES = readdirSync(new URL('../src/courses', import.meta.url)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).filter((id) => !process.env.COURSE || id === process.env.COURSE);
/** What the golfer can get to on foot from the first tee. */
export function onFoot(c: Course): (p: { x: number; z: number }) => boolean {
  const h = c.heights, cell = 1, nx = Math.floor(((h.nx - 1) * h.cell) / cell), nz = Math.floor(((h.nz - 1) * h.cell) / cell);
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
  return (p) => !!seen[at(p.x, p.z)];
}
