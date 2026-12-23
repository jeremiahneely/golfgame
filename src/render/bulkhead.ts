import { BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshStandardMaterial } from 'three';
import type { Course } from '../course/course';
import { closedCurve } from '../course/shapes';
import { rng } from '../physics/types';

/** Upright timber holding the banks of a walled pond: planks with a capping board along the lawn, and a round pile every few metres. */
export function createBulkheads(course: Course): Group {
  const group = new Group(), random = rng(1717), material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
  const timber = new Color(0x6d5a45), cap = new Color(0x8a785f), pale = new Color();
  const wet = (x: number, z: number) => course.fields.water.bilinear(x, z) > 0;
  for (const pond of course.data.water) {
    if (!pond.walled) continue;
    const line = closedCurve(pond.outline, 3), pos: number[] = [], nor: number[] = [], col: number[] = [];
    const quad = (a: number[], b: number[], c: number[], d: number[], n: number[], tone: Color) => {
      for (const p of [a, b, c, a, c, d]) { pos.push(...p); nor.push(...n); col.push(tone.r, tone.g, tone.b); }
    };
    let run = 0;
    for (let i = 0; i < line.length; i += 2) {
      const j = (i + 2) % line.length, ax = line[i], az = line[i + 1], ex = line[j] - ax, ez = line[j + 1] - az, long = Math.hypot(ex, ez); if (long < 0.01) continue;
      const tx = ex / long, tz = ez / long; let nx = -tz, nz = tx; // toward the water
      if (!wet(ax + ex / 2 + nx * 0.9, az + ez / 2 + nz * 0.9)) { nx = -nx; nz = -nz; }
      const planks = Math.max(1, Math.round(long / 0.34));
      for (let k = 0; k < planks; k++) {
        const s = (long * k) / planks, t = (long * (k + 1)) / planks, m = (s + t) / 2, mx = ax + tx * m, mz = az + tz * m;
        // A shore, not a seam between two pieces of one pond.
        if (!wet(mx + nx * 0.9, mz + nz * 0.9) || wet(mx - nx * 0.9, mz - nz * 0.9)) { run = 0; continue; }
        const top = Math.min(pond.level + 1.9, Math.max(pond.level + 0.3, course.height(mx - nx * 0.9, mz - nz * 0.9) + 0.03)), foot = pond.level - 0.5;
        const out = 0.34 + random() * 0.05, at = (d: number, side: number, y: number) => [ax + tx * side + nx * d, y, az + tz * side + nz * d];
        pale.copy(timber).multiplyScalar(0.72 + random() * 0.55);
        quad(at(out, s, foot), at(out, t - 0.025, foot), at(out, t - 0.025, top), at(out, s, top), [nx, 0, nz], pale);
        quad(at(out - 0.04, t - 0.025, foot), at(out - 0.04, t, foot), at(out - 0.04, t, top), at(out - 0.04, t - 0.025, top), [nx, 0, nz], pale.multiplyScalar(0.35));
        pale.copy(cap).multiplyScalar(0.85 + random() * 0.3);
        quad(at(out + 0.07, s, top + 0.06), at(out + 0.07, t, top + 0.06), at(-0.75, t, top + 0.06), at(-0.75, s, top + 0.06), [0, 1, 0], pale);
        quad(at(out + 0.07, s, top - 0.09), at(out + 0.07, t, top - 0.09), at(out + 0.07, t, top + 0.06), at(out + 0.07, s, top + 0.06), [nx, 0, nz], pale);
        if ((run += t - s) > 2.4) {
          run = 0;
          const cx = ax + tx * m + nx * (out + 0.08), cz = az + tz * m + nz * (out + 0.08), ring = (q: number, y: number) => [cx + Math.cos(q) * 0.13, y, cz + Math.sin(q) * 0.13];
          pale.copy(timber).multiplyScalar(0.6 + random() * 0.3);
          for (let q = 0; q < 6; q++) { const a0 = (q / 6) * Math.PI * 2, a1 = ((q + 1) / 6) * Math.PI * 2, am = (a0 + a1) / 2; quad(ring(a0, foot), ring(a1, foot), ring(a1, top + 0.12), ring(a0, top + 0.12), [Math.cos(am), 0, Math.sin(am)], pale); }
        }
      }
    }
    if (!pos.length) continue;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
    g.computeBoundingSphere();
    const mesh = new Mesh(g, material); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh);
  }
  material.side = 2;
  return group;
}
