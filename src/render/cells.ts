import { BufferAttribute, BufferGeometry, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, Sphere, Vector3, type Object3D } from 'three';

/** A piece goes on being halved while it has more triangles than this and is more than this many metres wide. */
const MOST = 5000, LEAST = 12;
/** Room round a piece, in metres, for what the wind moves. */
const SLACK = 0.6;

/** Halves a lot of things along its longer side until each piece is small. `heavy` is how many triangles one of them has. */
export function halves(x: Float32Array, z: Float32Array, heavy: number, most = MOST): Uint32Array[] {
  const out: Uint32Array[] = [], cut = (ids: Uint32Array): void => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const i of ids) { x0 = Math.min(x0, x[i]); x1 = Math.max(x1, x[i]); z0 = Math.min(z0, z[i]); z1 = Math.max(z1, z[i]); }
    if (ids.length < 2 || ids.length * heavy <= most || Math.max(x1 - x0, z1 - z0) < LEAST) { out.push(ids.sort()); return; }
    const along = x1 - x0 > z1 - z0 ? x : z, half = ids.length >> 1; ids.sort((a, b) => along[a] - along[b]); cut(ids.slice(0, half)); cut(ids.slice(half));
  };
  if (x.length) cut(Uint32Array.from(x, (_, i) => i)); return out;
}

/**
 * Scenery that stands still, in pieces that are each drawn only when they are in view. A whole town, every reed of a course or a large clubhouse in one piece would be drawn in full
 * whenever any of it could be seen, or always. The pieces share the shapes, materials and shaders of the whole.
 */
export class Cells {
  private readonly reaches: { mesh: Mesh; at: Sphere; reach: number }[] = [];

  /** Cuts one mesh. Further off than `reach` metres its pieces are left out: give it only where the things are then well below a pixel. */
  cut(mesh: Mesh, reach = Infinity, most = MOST): Object3D {
    const many = (mesh as InstancedMesh).isInstancedMesh ? mesh as InstancedMesh : null, parts = many ? this.instances(many, most) : this.triangles(mesh, most);
    if (reach < Infinity) for (const m of parts) this.reaches.push({ mesh: m, at: (m as InstancedMesh).boundingSphere ?? m.geometry.boundingSphere!, reach });
    if (!many) return mesh;
    const g = new Group(); g.name = mesh.name; if (parts.length) g.add(...parts); many.dispose(); return g;
  }
  /** Cuts every large still mesh of a landmark, in place. */
  within<T extends Object3D>(root: T): T {
    const large: Mesh[] = []; root.traverse((o) => {
      const m = o as Mesh, g = m.geometry; if (!m.isMesh || (m as InstancedMesh).isInstancedMesh || (m as { isSkinnedMesh?: boolean }).isSkinnedMesh || Array.isArray(m.material) || m.material.transparent || !m.frustumCulled || g.morphAttributes.position || g.drawRange.count !== Infinity) return;
      if ((g.index ?? g.attributes.position).count / 3 > MOST) large.push(m);
    });
    for (const m of large) this.cut(m); return root;
  }
  /** Hides what is too far off to show. */
  look(eye: Vector3): void { for (const { mesh, at, reach } of this.reaches) mesh.visible = at.center.distanceTo(eye) - at.radius < reach; }

  /** The mesh keeps the first piece and carries the rest, so that whoever holds it can still hide or move all of it. */
  private triangles(mesh: Mesh, most: number): Mesh[] {
    const from = mesh.geometry, pos = from.attributes.position, index = from.index, n = Math.floor((index ?? pos).count / 3), corner = (i: number): number => index ? index.getX(i) : i, x = new Float32Array(n), z = new Float32Array(n);
    for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) { const v = corner(t * 3 + k); x[t] += pos.getX(v) / 3; z[t] += pos.getZ(v) / 3; }
    const lots = halves(x, z, 1, most); if (lots.length < 2) { if (!from.boundingSphere) from.computeBoundingSphere(); mesh.frustumCulled = true; return [mesh]; }
    const shapes = lots.map((ids) => {
      const g = new BufferGeometry(), list = new (pos.count > 65535 ? Uint32Array : Uint16Array)(ids.length * 3), lo = new Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate(), p = new Vector3();
      ids.forEach((t, i) => { for (let k = 0; k < 3; k++) { const v = corner(t * 3 + k); list[i * 3 + k] = v; p.fromBufferAttribute(pos, v); lo.min(p); hi.max(p); } });
      for (const [k, a] of Object.entries(from.attributes)) g.setAttribute(k, a); g.setIndex(new BufferAttribute(list, 1));
      g.boundingSphere = new Sphere(lo.clone().add(hi).multiplyScalar(0.5), lo.distanceTo(hi) / 2 + SLACK); return g;
    });
    const rest = shapes.slice(1).map((g) => {
      const m = new Mesh(g, mesh.material); m.name = mesh.name; m.castShadow = mesh.castShadow; m.receiveShadow = mesh.receiveShadow; m.renderOrder = mesh.renderOrder; m.layers.mask = mesh.layers.mask; m.userData = mesh.userData; m.matrixAutoUpdate = false; return m;
    });
    mesh.geometry = shapes[0]; mesh.frustumCulled = true; mesh.add(...rest); return [mesh, ...rest];
  }
  private instances(mesh: InstancedMesh, most: number): InstancedMesh[] {
    const n = mesh.count, g = mesh.geometry, m = new Matrix4(), x = new Float32Array(n), z = new Float32Array(n); for (let i = 0; i < n; i++) { mesh.getMatrixAt(i, m); x[i] = m.elements[12]; z[i] = m.elements[14]; }
    return halves(x, z, (g.index ?? g.attributes.position).count / 3, most).map((ids) => {
      const part = new InstancedMesh(g, mesh.material, ids.length), from = mesh.instanceMatrix.array, tint = mesh.instanceColor; if (tint) part.instanceColor = new InstancedBufferAttribute(new Float32Array(ids.length * 3), 3);
      ids.forEach((id, i) => { part.instanceMatrix.array.set(from.subarray(id * 16, id * 16 + 16), i * 16); if (tint) part.instanceColor!.array.set(tint.array.subarray(id * 3, id * 3 + 3), i * 3); });
      part.name = mesh.name; part.castShadow = mesh.castShadow; part.receiveShadow = mesh.receiveShadow; part.renderOrder = mesh.renderOrder; part.layers.mask = mesh.layers.mask; part.userData = mesh.userData; part.matrixAutoUpdate = false;
      part.computeBoundingSphere(); part.boundingSphere!.radius += SLACK; return part;
    });
  }
}
