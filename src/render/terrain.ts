import { BufferAttribute, BufferGeometry, Frustum, Group, Matrix4, Mesh, Sphere, Vector3, type MeshStandardMaterial, type PerspectiveCamera } from 'three';
import type { Course } from '../course/course';

/** Smallest tile, in metres. A big course has larger ones, so that it takes no more draw calls. */
const TILE = 48, MOST = 420;
/** Mesh spacing in metres past the closest tiles, and the distance from the eye at which each takes over. */
const COARSE = [{ from: 90, step: 1.5 }, { from: 230, step: 4 }];
/** Vertical curtain round each tile that hides hairline gaps where spacings meet. */
const SKIRT = 0.7;

interface Tile { x: number; z: number; sphere: Sphere; meshes: (Mesh | null)[]; used: number }

/** The ground in square tiles, finely meshed near the eye and coarser further off. Fine tiles are built as they are needed. */
export class Terrain {
  readonly group = new Group();
  private readonly tiles: Tile[] = [];
  private readonly steps: number[];
  private readonly size: number;
  private readonly frustum = new Frustum();
  private readonly matrix = new Matrix4();
  private frame = 0;
  private readonly far = { x: 0, z: 0 };

  constructor(private readonly course: Course, private readonly material: MeshStandardMaterial, detail: number) {
    this.steps = [detail, ...COARSE.map((c) => c.step)];
    const h = course.heights; this.far.x = h.minX + (h.nx - 1) * h.cell; this.far.z = h.minZ + (h.nz - 1) * h.cell;
    this.size = Math.min(88, Math.max(TILE, Math.sqrt(((this.far.x - h.minX) * (this.far.z - h.minZ)) / MOST)));
    for (let z = h.minZ; z < this.far.z - 1e-6; z += this.size) for (let x = h.minX; x < this.far.x - 1e-6; x += this.size) {
      const tile: Tile = { x, z, sphere: new Sphere(), meshes: [null, null, null], used: 0 };
      this.build(tile, 2); this.tiles.push(tile);
    }
  }

  private build(tile: Tile, level: number): Mesh {
    const c = this.course, step = this.steps[level], w = Math.min(this.size, this.far.x - tile.x), d = Math.min(this.size, this.far.z - tile.z);
    // One extra row all round hangs down as the skirt.
    const cols = Math.max(1, Math.round(w / step)) + 3, rows = Math.max(1, Math.round(d / step)) + 3, g = { x: 0, y: 0, z: 0 };
    const pos = new Float32Array(cols * rows * 3), nor = new Int8Array(cols * rows * 4);
    for (let j = 0, k = 0, n = 0; j < rows; j++) for (let i = 0; i < cols; i++, k += 3, n += 4) {
      const u = Math.max(0, Math.min(cols - 3, i - 1)), v = Math.max(0, Math.min(rows - 3, j - 1)), skirt = u !== i - 1 || v !== j - 1;
      const x = tile.x + (u * w) / (cols - 3), z = tile.z + (v * d) / (rows - 3);
      c.gradient(x, z, g);
      const l = 127 / Math.hypot(g.x, 1, g.z);
      pos[k] = x; pos[k + 1] = c.height(x, z) - (skirt ? SKIRT : 0); pos[k + 2] = z;
      nor[n] = -g.x * l; nor[n + 1] = l; nor[n + 2] = -g.z * l;
    }
    const index = new Uint16Array((cols - 1) * (rows - 1) * 6);
    for (let j = 0, k = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
      const a = j * cols + i, b = a + 1, e = a + cols, f = e + 1;
      index[k++] = a; index[k++] = e; index[k++] = b; index[k++] = b; index[k++] = e; index[k++] = f;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(pos, 3)); geometry.setAttribute('normal', new BufferAttribute(nor, 4, true)); geometry.setIndex(new BufferAttribute(index, 1));
    geometry.computeBoundingSphere(); if (level === 2) tile.sphere.copy(geometry.boundingSphere!);
    const mesh = new Mesh(geometry, this.material); mesh.receiveShadow = true; mesh.visible = false; mesh.matrixAutoUpdate = false;
    tile.meshes[level] = mesh; this.group.add(mesh);
    return mesh;
  }

  /** Changes how finely the ground near the eye is meshed, in metres. */
  detail(step: number): void {
    this.steps[0] = step;
    for (const t of this.tiles) { const m = t.meshes[0]; if (m) { this.group.remove(m); m.geometry.dispose(); t.meshes[0] = null; } }
  }

  /** Picks a mesh for every tile. At most a couple of new ones are built a frame, unless the view has just jumped. */
  update(camera: PerspectiveCamera, jumped: boolean): void {
    const eye = camera.getWorldPosition(EYE); this.frame++;
    this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let budget = jumped ? 1000 : 2;
    for (const t of this.tiles) {
      const d = Math.hypot(Math.max(t.x - eye.x, 0, eye.x - t.x - this.size), Math.max(t.z - eye.z, 0, eye.z - t.z - this.size)) + Math.max(0, eye.y - t.sphere.center.y - 12);
      let level = d < COARSE[0].from ? 0 : d < COARSE[1].from ? 1 : 2;
      if (!t.meshes[level]) {
        if (budget > 0 && (d < 30 || this.frustum.intersectsSphere(t.sphere))) { this.build(t, level); budget--; }
        while (!t.meshes[level]) level = level === 0 && t.meshes[1] ? 1 : 2;
      }
      if (level === 0) t.used = this.frame;
      t.meshes.forEach((m, i) => { if (m) m.visible = i === level; });
      // Fine meshes left far behind give their memory back.
      const fine = t.meshes[0];
      if (fine && d > 260 && this.frame - t.used > 600) { this.group.remove(fine); fine.geometry.dispose(); t.meshes[0] = null; }
    }
  }
}
const EYE = new Vector3();
