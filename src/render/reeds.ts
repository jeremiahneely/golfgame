import { BufferAttribute, BufferGeometry, Color, DoubleSide, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import type { Course } from '../course/course';
import { rng } from '../physics/types';
import { port } from './port';

const UP = new Vector3(0, 1, 0);

/** Tall grass in broken drifts along the pond banks. It is only for looks: balls and feet pass through it. */
export function createReeds(course: Course, density: number, time: { value: number }): InstancedMesh {
  const random = rng(4117), water = course.fields.water, spots: Matrix4[] = [], tints: Color[] = [], h = course.heights, tees = course.holes.flatMap((k) => k.tees);
  const step = 0.55 / Math.sqrt(density), maxX = h.minX + (h.nx - 1) * h.cell - 2, maxZ = h.minZ + (h.nz - 1) * h.cell - 2;
  // Drifts come from a slow wave along the bank, so stretches stay open to the water.
  const drift = (x: number, z: number) => Math.sin(x * 0.13 + 1.7) * Math.sin(z * 0.11 + 0.4) + 0.45 * Math.sin(x * 0.37 - z * 0.29);
  for (const pond of course.data.look?.reeds === false ? [] : course.data.water) {
    const xs = pond.outline.map((p) => p[0]), zs = pond.outline.map((p) => p[1]);
    for (let x = Math.max(h.minX, Math.min(...xs) - 2); x < Math.min(maxX, Math.max(...xs) + 2); x += step) for (let z = Math.max(h.minZ, Math.min(...zs) - 2); z < Math.min(maxZ, Math.max(...zs) + 2); z += step) {
      const px = x + (random() - 0.5) * step, pz = z + (random() - 0.5) * step, edge = water.bilinear(px, pz);
      if (edge < -1.1 || edge > 0.35 || drift(px, pz) < 0.34 + random() * 0.3 || course.surface(px, pz) === 'fairway') continue;
      const tee = tees.some((t) => Math.hypot(px - t.x, pz - t.z) < 9), s = (0.6 + random() * 0.75) * (edge < -0.6 ? 0.7 : 1);
      if (tee) continue;
      spots.push(new Matrix4().compose(new Vector3(px, course.height(px, pz) - 0.05, pz), new Quaternion().setFromAxisAngle(UP, random() * 6.283), new Vector3(s, s * (0.85 + random() * 0.4), s)));
      tints.push(new Color(0.62 + random() * 0.3, 0.64 + random() * 0.22, 0.36 + random() * 0.14));
    }
  }
  const m = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.85 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uReedTime = time;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uReedTime;').replace('#include <begin_vertex>', /* glsl */`vec3 transformed = position;
vec3 root = instanceMatrix[3].xyz; float sway = position.y * position.y;
transformed.x += sway * (sin(uReedTime * 1.7 + root.x * 0.4 + root.z * 0.3) * 0.07 + sin(uReedTime * 4.1 + root.x * 2.0) * 0.02);
transformed.z += sway * sin(uReedTime * 1.3 + root.z * 0.5) * 0.05;`);
  };
  m.customProgramCacheKey = () => 'reeds';
  port(m, 'reeds', { time });
  const mesh = new InstancedMesh(clump(random), m, Math.max(1, spots.length));
  spots.forEach((p, i) => { mesh.setMatrixAt(i, p); mesh.setColorAt(i, tints[i]); });
  mesh.count = spots.length; mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
  return mesh;
}

/** Sixteen bent blades and a few seed heads. */
function clump(random: () => number): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], index: number[] = [], base = new Color(0.16, 0.2, 0.07), mid = new Color(0.36, 0.42, 0.16), tip = new Color(0.66, 0.56, 0.3), c = new Color();
  for (let b = 0; b < 16; b++) {
    const a = random() * 6.283, r = Math.sqrt(random()) * 0.2, x0 = Math.cos(a) * r, z0 = Math.sin(a) * r, tall = 0.7 + random() * 0.6, lean = 0.1 + random() * 0.45, dir = a + (random() - 0.5), width = 0.009 + random() * 0.008, head = b % 5 === 0, seg = 5, at = pos.length / 3;
    for (let i = 0; i <= seg; i++) {
      const u = i / seg, out = lean * u * u * tall, y = tall * (u - 0.18 * lean * u * u), w = head && u > 0.75 ? 0.017 * (1.05 - Math.abs(u - 0.88) * 5) : width * (1 - u * 0.92);
      for (const s of [-1, 1]) {
        pos.push(x0 + Math.cos(dir) * out - Math.sin(dir) * w * s, y, z0 + Math.sin(dir) * out + Math.cos(dir) * w * s);
        // Lit like a soft tuft rather than as flat strips.
        const n = new Vector3(Math.cos(dir) * 0.5, 0.85, Math.sin(dir) * 0.5).normalize(); nor.push(n.x, n.y, n.z);
        if (u < 0.5) c.copy(base).lerp(mid, u * 2); else c.copy(mid).lerp(tip, (u - 0.5) * 2); col.push(c.r, c.g, c.b);
      }
      if (i < seg) { const k = at + i * 2; index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3)); g.setIndex(index);
  return g;
}
