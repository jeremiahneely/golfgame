import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, InstancedMesh, LOD, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import type { Course } from '../course/course';
import { rng } from '../physics/types';

const TILE = 80, NEAR = 45;
/** Chamisa, sage, saltbush and dry snakeweed. */
const TINTS = ['#7d8462', '#8d9374', '#6d7552', '#9a9468', '#848a6e', '#747a5c'];

/** Low desert brush standing where the aerial photograph shows it. It is only for looks: balls and feet pass through it. */
export function createShrubs(course: Course): Group {
  const group = new Group(), list = course.data.shrubs ?? []; if (!list.length) return group;
  const random = rng(9173), tiles = new Map<string, { m: Matrix4; c: Color }[]>(), up = new Vector3(0, 1, 0);
  for (const [x, z, r] of list) {
    const y = course.height(x, z), tall = r * (0.75 + random() * 0.45), key = `${Math.floor(x / TILE)},${Math.floor(z / TILE)}`;
    const m = new Matrix4().compose(new Vector3(x, y - 0.06, z), new Quaternion().setFromAxisAngle(up, random() * 6.283), new Vector3(r * (0.85 + random() * 0.3), tall, r));
    const c = new Color(TINTS[(random() * TINTS.length) | 0]).multiplyScalar(0.8 + random() * 0.45), t = tiles.get(key); if (t) t.push({ m, c }); else tiles.set(key, [{ m, c }]);
  }
  const leafy = brush(random, 260, 0.17), sparse = brush(random, 42, 0.44), material = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.95, envMapIntensity: 0.7 });
  for (const items of tiles.values()) {
    const lod = new LOD(), at = new Vector3(); for (const { m } of items) at.add(new Vector3().setFromMatrixPosition(m)); at.divideScalar(items.length); lod.position.copy(at);
    const back = new Matrix4().makeTranslation(-at.x, -at.y, -at.z);
    for (const [g, from] of [[leafy, 0], [sparse, NEAR + TILE / 2]] as const) {
      const mesh = new InstancedMesh(g, material, items.length);
      items.forEach(({ m, c }, i) => { mesh.setMatrixAt(i, new Matrix4().multiplyMatrices(back, m)); mesh.setColorAt(i, c); });
      mesh.castShadow = mesh.receiveShadow = true; mesh.computeBoundingSphere(); lod.addLevel(mesh, from);
    }
    group.add(lod);
  }
  return group;
}

/** A metre-wide bush: small leafy tufts through a low dome, darker toward the middle and the ground. */
function brush(random: () => number, tufts: number, size: number): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], v = () => new Vector3(random() - 0.5, random() - 0.35, random() - 0.5).normalize();
  // Bushes are lopsided: a few lobes, each its own small dome.
  const lobes = Array.from({ length: 6 }, (_, i) => { const a = i * 1.05 + random() * 0.6, d = i ? 0.42 + random() * 0.18 : 0; return { x: Math.cos(a) * d, z: Math.sin(a) * d, r: i ? 0.4 + random() * 0.16 : 0.58, h: i ? 0.5 + random() * 0.32 : 0.95 }; });
  for (let i = 0; i < tufts; i++) {
    const o = lobes[i % lobes.length], a = random() * 6.283, up = random(), k = Math.sqrt(1 - up * up), out = 0.7 + 0.32 * Math.sqrt(random());
    const n = new Vector3(Math.cos(a) * k, up, Math.sin(a) * k), at = new Vector3(o.x + n.x * o.r * out, Math.max(0.03, n.y * o.h * out), o.z + n.z * o.r * out);
    const tip = n.clone().multiplyScalar(0.8).add(v()).normalize(), side = new Vector3().crossVectors(tip, v()).normalize(), l = size * (0.7 + random() * 0.8), w = l * 0.24, soft = n.clone().setY(n.y + 0.5).normalize();
    const shade = (0.34 + 0.66 * Math.min(1, at.y * 1.25)) * (0.8 + random() * 0.4), put = (q: Vector3, light: number) => { pos.push(q.x, Math.max(0, q.y), q.z); nor.push(soft.x, soft.y, soft.z); col.push(shade * light, shade * light, shade * light * 0.94); };
    for (const turn of [-1, 0, 1]) {
      const d = tip.clone().addScaledVector(side, turn * 0.7).normalize();
      put(at.clone().addScaledVector(side, -w), 0.75); put(at.clone().addScaledVector(side, w), 0.75); put(at.clone().addScaledVector(d, l), 1.12);
    }
  }
  return pack(pos, nor, col);
}
function pack(pos: number[], nor: number[], col: number[]): BufferGeometry {
  const g = new BufferGeometry(); for (const [n, d] of [['position', pos], ['normal', nor], ['color', col]] as const) g.setAttribute(n, new BufferAttribute(new Float32Array(d), 3));
  return g;
}
