import { Color, Group, InstancedMesh, LOD, Matrix4, Quaternion, Vector3 } from 'three';
import type { Course } from '../course/course';
import { rng } from '../physics/types';
import { bush, leafMaterial } from './scrub';

const TILE = 120, NEAR = 30;
/** Sage, saltbush and chamisa differ in shade. */
const TINTS = ['#ffffff', '#e8ecd8', '#d6d8bc', '#f2e6c0', '#cfd6c4'], LEAVES = ['#565a41', '#858a68', '#a5a684'];

/** The larger desert brush, standing where the aerial photograph shows it; `Scrub` fills in the small stuff between. It is only for looks: balls and feet pass through it. */
export function createShrubs(course: Course): Group {
  const group = new Group(), list = course.data.shrubs ?? []; if (!list.length) return group;
  const random = rng(9173), tiles = new Map<string, { m: Matrix4; c: Color }[]>(), up = new Vector3(0, 1, 0);
  for (const [x, z, r] of list) {
    if (course.fields.water.bilinear(x, z) > -r) continue;
    const y = course.height(x, z), tall = r * (0.75 + random() * 0.45), key = `${Math.floor(x / TILE)},${Math.floor(z / TILE)}`;
    const m = new Matrix4().compose(new Vector3(x, y - 0.06, z), new Quaternion().setFromAxisAngle(up, random() * 6.283), new Vector3(r * 2.2 * (0.85 + random() * 0.3), tall * 1.7, r * 2.2));
    const c = new Color(TINTS[(random() * TINTS.length) | 0]).multiplyScalar(0.75 + random() * 0.4), t = tiles.get(key); if (t) t.push({ m, c }); else tiles.set(key, [{ m, c }]);
  }
  const leafy = bush(random, LEAVES, 1, 1100, 0.62), sparse = bush(random, LEAVES, 1, 90, 2.6), material = leafMaterial();
  for (const items of tiles.values()) {
    const lod = new LOD(), at = new Vector3(); for (const { m } of items) at.add(new Vector3().setFromMatrixPosition(m)); at.divideScalar(items.length); lod.position.copy(at);
    const back = new Matrix4().makeTranslation(-at.x, -at.y, -at.z);
    for (const [g, from] of [[leafy, 0], [sparse, NEAR + TILE / 2]] as const) {
      const mesh = new InstancedMesh(g, material, items.length);
      items.forEach(({ m, c }, i) => { mesh.setMatrixAt(i, new Matrix4().multiplyMatrices(back, m)); mesh.setColorAt(i, c); });
      mesh.castShadow = mesh.receiveShadow = !from; mesh.computeBoundingSphere(); lod.addLevel(mesh, from);
    }
    group.add(lod);
  }
  return group;
}
