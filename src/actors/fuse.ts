import { BufferAttribute, Group, Mesh, type BufferGeometry, type Material } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Joins everything in a rigid group into one mesh per material, so it costs a few draw calls instead of dozens. */
export function fuse(group: Group): Group {
  const parts = new Map<Material, BufferGeometry[]>(), out = new Group();
  group.updateMatrixWorld(true);
  group.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const source = o.geometry as BufferGeometry, g = source.index ? source.toNonIndexed() : source.clone(), m = o.material as Material;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.getAttribute('uv')) g.setAttribute('uv', new BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
    g.applyMatrix4(o.matrixWorld);
    if (parts.has(m)) parts.get(m)!.push(g); else parts.set(m, [g]);
  });
  parts.forEach((list, m) => { const mesh = new Mesh(mergeGeometries(list), m); mesh.castShadow = mesh.receiveShadow = true; out.add(mesh); });
  return out;
}
