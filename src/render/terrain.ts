import { BufferAttribute, BufferGeometry, Frustum, Group, Matrix4, Mesh, Sphere, Vector3, type MeshStandardMaterial, type PerspectiveCamera } from 'three';
import type { Course } from '../course/course';
import { smoothstep } from '../course/shapes';
import { LET_DOWN } from './cliffs';

/** Smallest tile, in metres. A big course has larger ones, so that it takes no more draw calls. */
const TILE = 48, MOST = 420;
/** Mesh spacing in metres past the closest tiles, and the distance from the eye at which each takes over. */
const COARSE = [{ from: 90, step: 1.5 }, { from: 230, step: 4 }];
/** Near the eye, bunker cells whose flat triangles would sit this far off the real ground are split, so the bowl can't cover the ball. */
const BEND = 0.012, SPLIT = 4;
/** Vertical curtain round each tile that hides hairline gaps where spacings meet. */
const SKIRT = 0.7;

/** Tiles along one side of a block. Where all of a block is far away it is drawn as one mesh, which saves most of the ground's draw calls. */
const BLOCK = 4;

interface Block { tiles: Tile[]; mesh: Mesh | null }
interface Tile { x: number; z: number; sphere: Sphere; meshes: (Mesh | null)[]; used: number; level: number }

/** The ground in square tiles, finely meshed near the eye and coarser further off. Fine tiles are built as they are needed. */
export class Terrain {
  readonly group = new Group();
  private readonly tiles: Tile[] = []; private readonly blocks: Block[] = [];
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
    const across = Math.ceil((this.far.x - 1e-6 - h.minX) / this.size / BLOCK), blocks: Block[] = [];
    for (let z = h.minZ, j = 0; z < this.far.z - 1e-6; z += this.size, j++) for (let x = h.minX, i = 0; x < this.far.x - 1e-6; x += this.size, i++) {
      const tile: Tile = { x, z, sphere: new Sphere(), meshes: [null, null, null], used: 0, level: 2 };
      this.build(tile, 2); this.tiles.push(tile); (blocks[((j / BLOCK) | 0) * (across + 1) + ((i / BLOCK) | 0)] ??= { tiles: [], mesh: null }).tiles.push(tile);
    }
    this.blocks.push(...blocks.filter(Boolean));
  }

  /** The far meshes of a block's tiles as one. Made the first time it is needed. */
  private join(b: Block): Mesh {
    const parts = b.tiles.map((t) => t.meshes[2]!.geometry), sum = (f: (g: BufferGeometry) => number) => parts.reduce((n, g) => n + f(g), 0), total = sum((g) => g.attributes.position.count);
    const pos = new Float32Array(total * 3), nor = new Int8Array(total * 4), index = new (total > 65535 ? Uint32Array : Uint16Array)(sum((g) => g.index!.count)); let at = 0, k = 0;
    for (const g of parts) { pos.set(g.attributes.position.array, at * 3); nor.set(g.attributes.normal.array, at * 4); for (const i of g.index!.array) index[k++] = i + at; at += g.attributes.position.count; }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('normal', new BufferAttribute(nor, 4, true)); g.setIndex(new BufferAttribute(index, 1)); g.computeBoundingSphere();
    const mesh = b.mesh = new Mesh(g, this.material); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; this.group.add(mesh); return mesh;
  }

  private build(tile: Tile, level: number): Mesh {
    const c = this.course, step = this.steps[level], w = Math.min(this.size, this.far.x - tile.x), d = Math.min(this.size, this.far.z - tile.z);
    // One extra row all round hangs down as the skirt.
    const cols = Math.max(1, Math.round(w / step)) + 3, rows = Math.max(1, Math.round(d / step)) + 3, g = { x: 0, y: 0, z: 0 };
    const bent = level ? [] : this.bends(tile, cols - 3, rows - 3, w, d), wide = cols - 1, side = SPLIT + 1, total = cols * rows + bent.length * side * side, split = new Set(bent);
    const pos = new Float32Array(total * 3), nor = new Int8Array(total * 4);
    for (let j = 0, k = 0, n = 0; j < rows; j++) for (let i = 0; i < cols; i++, k += 3, n += 4) {
      const u = Math.max(0, Math.min(cols - 3, i - 1)), v = Math.max(0, Math.min(rows - 3, j - 1)), skirt = u !== i - 1 || v !== j - 1;
      const x = tile.x + (u * w) / (cols - 3), z = tile.z + (v * d) / (rows - 3);
      c.groundGradient(x, z, g);
      const l = 127 / Math.hypot(g.x, 1, g.z);
      pos[k] = x; pos[k + 1] = c.ground(x, z) - (skirt ? SKIRT : 0) - (c.shore ? LET_DOWN * Math.hypot(g.x, 1, g.z) * smoothstep(0.45, 0.95, c.crag(x, z)) : 0); pos[k + 2] = z;
      nor[n] = -g.x * l; nor[n + 1] = l; nor[n + 2] = -g.z * l;
    }
    const index = new (total > 65535 ? Uint32Array : Uint16Array)(((cols - 1) * (rows - 1) - bent.length + bent.length * SPLIT * SPLIT) * 6); let k = 0;
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
      if (split.has(j * wide + i)) continue;
      const a = j * cols + i, b = a + 1, e = a + cols, f = e + 1;
      index[k++] = a; index[k++] = e; index[k++] = b; index[k++] = b; index[k++] = e; index[k++] = f;
    }
    bent.forEach((cell, q) => {
      const i = cell % wide, j = (cell - i) / wide, base = cols * rows + q * side * side, corner = [j * cols + i, j * cols + i + 1, (j + 1) * cols + i, (j + 1) * cols + i + 1];
      const flat = (u: number, v: number, part: number) => (1 - v) * ((1 - u) * pos[corner[0] * 3 + part] + u * pos[corner[1] * 3 + part]) + v * ((1 - u) * pos[corner[2] * 3 + part] + u * pos[corner[3] * 3 + part]);
      // An edge shared with a whole cell stays straight, so no gap opens along it.
      const loose = { left: split.has(cell - 1), right: split.has(cell + 1), top: split.has(cell - wide), bottom: split.has(cell + wide) };
      for (let b = 0; b <= SPLIT; b++) for (let a = 0; a <= SPLIT; a++) {
        const u = a / SPLIT, v = b / SPLIT, x = flat(u, v, 0), z = flat(u, v, 2), n = base + b * side + a; c.groundGradient(x, z, g);
        const straight = (a === 0 && !loose.left) || (a === SPLIT && !loose.right) || (b === 0 && !loose.top) || (b === SPLIT && !loose.bottom), l = 127 / Math.hypot(g.x, 1, g.z);
        pos[n * 3] = x; pos[n * 3 + 1] = straight ? flat(u, v, 1) : c.ground(x, z); pos[n * 3 + 2] = z;
        nor[n * 4] = -g.x * l; nor[n * 4 + 1] = l; nor[n * 4 + 2] = -g.z * l;
        if (a < SPLIT && b < SPLIT) { const e = n + side; index[k++] = n; index[k++] = e; index[k++] = n + 1; index[k++] = n + 1; index[k++] = e; index[k++] = e + 1; }
      }
    });
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(pos, 3)); geometry.setAttribute('normal', new BufferAttribute(nor, 4, true)); geometry.setIndex(new BufferAttribute(index, 1));
    geometry.computeBoundingSphere(); if (level === 2) tile.sphere.copy(geometry.boundingSphere!);
    const mesh = new Mesh(geometry, this.material); mesh.receiveShadow = true; mesh.visible = false; mesh.matrixAutoUpdate = false;
    tile.meshes[level] = mesh; this.group.add(mesh);
    return mesh;
  }

  /** The bunker cells of a fine tile that curve too much to be drawn as two flat triangles, numbered as the index buffer counts them. */
  private bends(tile: Tile, nx: number, nz: number, w: number, d: number): number[] {
    const c = this.course, out: number[] = [], at = new Float32Array((nx + 1) * (nz + 1)), wide = nx + 2;
    for (let j = 0, k = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) at[k++] = c.ground(tile.x + (i * w) / nx, tile.z + (j * d) / nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      if (c.fields.sand.bilinear(tile.x + ((i + 0.5) * w) / nx, tile.z + ((j + 0.5) * d) / nz) < -0.6) continue;
      const a = j * (nx + 1) + i, middle = c.ground(tile.x + ((i + 0.5) * w) / nx, tile.z + ((j + 0.5) * d) / nz);
      if (Math.abs((at[a + 1] + at[a + nx + 1]) / 2 - middle) > BEND || Math.abs((at[a] + at[a + nx + 2]) / 2 - middle) > BEND) out.push((j + 1) * wide + i + 1);
    }
    return out;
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
      if (level === 0) t.used = this.frame; t.level = level;
      // Fine meshes left far behind give their memory back.
      const fine = t.meshes[0];
      if (fine && d > 260 && this.frame - t.used > 600) { this.group.remove(fine); fine.geometry.dispose(); t.meshes[0] = null; }
    }
    for (const b of this.blocks) {
      const whole = b.tiles.length > 1 && b.tiles.every((t) => t.level === 2); if (whole && !b.mesh) this.join(b); if (b.mesh) b.mesh.visible = whole;
      for (const t of b.tiles) t.meshes.forEach((m, i) => { if (m) m.visible = !whole && i === t.level; });
    }
  }
}
const EYE = new Vector3();
