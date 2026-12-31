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
/** The opening over the cup, in metres from its middle, and the corners its rim is drawn with. */
const CUT = 0.054, RIM = 24;
/** Vertical curtain round each tile that hides hairline gaps where spacings meet. */
const SKIRT = 0.7;

/** Tiles along one side of a block. Where all of a block is far away it is drawn as one mesh, which saves most of the ground's draw calls. */
const BLOCK = 4;

/**
 * Blocks further off than `from` metres leave out every other line of the mesh wherever the ground is so even that nothing moves by more than `off` metres, a good deal less than a pixel
 * there, or turns its slope by more than `turn` of 127. Triangles thinner than a pixel cost a phone more than the ground they show.
 */
const THIN = { from: 450, off: 0.1, turn: 5 };

interface Block { tiles: Tile[]; mesh: Mesh | null; thin: Mesh | null }
interface Tile { x: number; z: number; sphere: Sphere; meshes: (Mesh | null)[]; used: number; level: number; away: number; cols: number }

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
      const tile: Tile = { x, z, sphere: new Sphere(), meshes: [null, null, null], used: 0, level: 2, away: 0, cols: 0 };
      this.build(tile, 2); this.tiles.push(tile); (blocks[((j / BLOCK) | 0) * (across + 1) + ((i / BLOCK) | 0)] ??= { tiles: [], mesh: null, thin: null }).tiles.push(tile);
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

  /**
   * Draws the ground after everything else that is solid, the nearest of it first. Working out a spot of ground costs more than anything that stands on it, and this way none is
   * worked out for a spot that grass, a tree or a golfer covers. The picture is the same in any order. WebGL keeps the order it had.
   */
  last = false;
  /** The far mesh of a block with its even parts drawn in larger triangles. It shares the block's corners and leaves most of them out. */
  private thin(b: Block): Mesh {
    const from = (b.mesh ?? this.join(b)).geometry, pos = from.attributes.position.array, nor = from.attributes.normal.array, out: number[] = []; let base = 0;
    const near = (x: number, z: number) => b.tiles.find((t) => Math.abs(t.x - x) < 1 && Math.abs(t.z - z) < 1), rowsOf = (t: Tile) => t.meshes[2]!.geometry.attributes.position.count / t.cols, mixed = (m: number, p: number, q: number) => {
      if (Math.abs(pos[m * 3 + 1] - (pos[p * 3 + 1] + pos[q * 3 + 1]) / 2) > THIN.off) return true;
      for (let k = 0; k < 3; k++) if (Math.abs(nor[m * 4 + k] - (nor[p * 4 + k] + nor[q * 4 + k]) / 2) > THIN.turn) return true; return false;
    };
    for (const t of b.tiles) {
      const cols = t.cols, rows = rowsOf(t), count = cols * rows, at = (i: number, j: number) => base + j * cols + i, cell = (i: number, j: number) => { const a = at(i, j), e = at(i, j + 1); out.push(a, e, a + 1, a + 1, e, e + 1); };
      // The curtain is only needed round the outside of the block. Where it hangs, the edge keeps all its corners.
      const before = near(t.x - this.size, t.z), above = near(t.x, t.z - this.size), left = !before, right = !near(t.x + this.size, t.z), top = !above, bottom = !near(t.x, t.z + this.size), n = cols - 3, m = rows - 3, evenX = n - (n % 2), evenZ = m - (m % 2);
      // A row of cells left over at the end of a tile keeps its corners, and so must whatever meets it there.
      const west = !before || before.cols % 2 === 0, north = !above || rowsOf(above) % 2 === 0;
      for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
        const hangs = (i === 0 && left) || (i === cols - 2 && right) || (j === 0 && top) || (j === rows - 2 && bottom), inner = i > 0 && i < cols - 2 && j > 0 && j < rows - 2;
        if (inner ? i > evenX || j > evenZ : hangs) cell(i, j);
      }
      for (let j = 1; j <= evenZ; j += 2) for (let i = 1; i <= evenX; i += 2) {
        const a = at(i, j), h = at(i + 2, j), e = at(i, j + 2), f = at(i + 2, j + 2), mid = at(i + 1, j + 1), ring = [a];
        // Two cells that share an edge judge it alike, so no gap opens between them.
        if ((i === 1 && west) || mixed(at(i, j + 1), a, e)) ring.push(at(i, j + 1)); ring.push(e);
        if ((j + 2 > evenZ && (bottom || evenZ < m)) || mixed(at(i + 1, j + 2), e, f)) ring.push(at(i + 1, j + 2)); ring.push(f);
        if ((i + 2 > evenX && (right || evenX < n)) || mixed(at(i + 2, j + 1), h, f)) ring.push(at(i + 2, j + 1)); ring.push(h);
        if ((j === 1 && north) || mixed(at(i + 1, j), a, h)) ring.push(at(i + 1, j));
        if (ring.length === 4 && !mixed(mid, h, e)) out.push(a, e, h, h, e, f); else for (let k = 0; k < ring.length; k++) out.push(ring[k], ring[(k + 1) % ring.length], mid);
      }
      base += count;
    }
    const g = new BufferGeometry(); g.setAttribute('position', from.attributes.position); g.setAttribute('normal', from.attributes.normal); g.setIndex(new BufferAttribute(base > 65535 ? new Uint32Array(out) : new Uint16Array(out), 1)); g.boundingSphere = from.boundingSphere;
    const mesh = b.thin = new Mesh(g, this.material); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; this.group.add(mesh); return mesh;
  }

  private hole: { x: number; z: number } | null = null;
  /**
   * Opens the ground over the cup, in the finest mesh only; from further off nobody sees it. The WebGL picture leaves the opening out pixel by pixel instead, but a
   * surface that may leave pixels out can hide nothing behind it from a phone's graphics chip until each of its pixels has been worked out.
   */
  pierce(x: number, z: number): void {
    const old = this.hole; this.hole = { x, z };
    for (const t of this.tiles) if (t.meshes[0] && ((old && this.over(t, old)) || this.over(t, this.hole))) { this.group.remove(t.meshes[0]); t.meshes[0].geometry.dispose(); t.meshes[0] = null; }
  }
  private over(t: Tile, p: { x: number; z: number }): boolean { return p.x + CUT > t.x && p.x - CUT < t.x + this.size && p.z + CUT > t.z && p.z - CUT < t.z + this.size; }

  private build(tile: Tile, level: number): Mesh {
    const c = this.course, step = this.steps[level], w = Math.min(this.size, this.far.x - tile.x), d = Math.min(this.size, this.far.z - tile.z);
    // One extra row all round hangs down as the skirt.
    const cols = Math.max(1, Math.round(w / step)) + 3, rows = Math.max(1, Math.round(d / step)) + 3, g = { x: 0, y: 0, z: 0 };
    const wide = cols - 1, side = SPLIT + 1, o = !level && this.hole && this.over(tile, this.hole) ? this.hole : null, dx = w / (cols - 3), dz = d / (rows - 3);
    // The cells the cup reaches into, counted as the index buffer counts them. They give way to a ring of triangles.
    const cut = o && { left: Math.floor((o.x - CUT - tile.x) / dx) + 1, right: Math.floor((o.x + CUT - tile.x) / dx) + 1, top: Math.floor((o.z - CUT - tile.z) / dz) + 1, bottom: Math.floor((o.z + CUT - tile.z) / dz) + 1 };
    const open = (i: number, j: number) => !!cut && i >= cut.left && i <= cut.right && j >= cut.top && j <= cut.bottom;
    const bent = level ? [] : this.bends(tile, cols - 3, rows - 3, w, d).filter((cell) => !open(cell % wide, Math.floor(cell / wide))), rim = cols * rows + bent.length * side * side, total = rim + (o ? RIM : 0), split = new Set(bent);
    const pos = new Float32Array(total * 3), nor = new Int8Array(total * 4);
    for (let j = 0, k = 0, n = 0; j < rows; j++) for (let i = 0; i < cols; i++, k += 3, n += 4) {
      const u = Math.max(0, Math.min(cols - 3, i - 1)), v = Math.max(0, Math.min(rows - 3, j - 1)), skirt = u !== i - 1 || v !== j - 1;
      const x = tile.x + (u * w) / (cols - 3), z = tile.z + (v * d) / (rows - 3);
      c.groundGradient(x, z, g);
      const l = 127 / Math.hypot(g.x, 1, g.z);
      pos[k] = x; pos[k + 1] = c.ground(x, z) - (skirt ? SKIRT : 0) - (c.shore ? LET_DOWN * Math.hypot(g.x, 1, g.z) * smoothstep(0.45, 0.95, c.crag(x, z)) : 0); pos[k + 2] = z;
      nor[n] = -g.x * l; nor[n + 1] = l; nor[n + 2] = -g.z * l;
    }
    const ring = o ? this.ring(tile, o, cut!, cols, rows, rim, pos, nor, w, d) : [];
    let gone = 0; if (cut) for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) if (open(i, j)) gone++;
    const index = new (total > 65535 ? Uint32Array : Uint16Array)(((cols - 1) * (rows - 1) - gone - bent.length + bent.length * SPLIT * SPLIT) * 6 + ring.length); index.set(ring); let k = ring.length;
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
      if (split.has(j * wide + i) || open(i, j)) continue;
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
    geometry.computeBoundingSphere(); if (level === 2) { tile.sphere.copy(geometry.boundingSphere!); tile.cols = cols; }
    const mesh = new Mesh(geometry, this.material); mesh.receiveShadow = true; mesh.visible = false; mesh.matrixAutoUpdate = false;
    tile.meshes[level] = mesh; this.group.add(mesh);
    return mesh;
  }

  /** Triangles from the rim of the cup out to the corners of the cells it lies in. Puts the rim's own corners into `pos` and `nor` from `rim` on. */
  private ring(tile: Tile, o: { x: number; z: number }, cut: { left: number; right: number; top: number; bottom: number }, cols: number, rows: number, rim: number, pos: Float32Array, nor: Int8Array, w: number, d: number): number[] {
    const c = this.course, g = { x: 0, y: 0, z: 0 }, left = Math.max(1, cut.left), right = Math.min(cols - 3, cut.right) + 1, top = Math.max(1, cut.top), bottom = Math.min(rows - 3, cut.bottom) + 1;
    const inner: number[] = [], outer: number[] = [];
    // Both loops run anticlockwise as seen from above. A cup on the seam between two tiles is cut in two along it.
    for (let i = 0; i < RIM; i++) {
      const a = (-i / RIM) * Math.PI * 2, x = Math.min(tile.x + w, Math.max(tile.x, o.x + Math.cos(a) * CUT)), z = Math.min(tile.z + d, Math.max(tile.z, o.z + Math.sin(a) * CUT)), n = rim + i; c.groundGradient(x, z, g);
      const l = 127 / Math.hypot(g.x, 1, g.z); pos[n * 3] = x; pos[n * 3 + 1] = c.ground(x, z); pos[n * 3 + 2] = z; nor[n * 4] = -g.x * l; nor[n * 4 + 1] = l; nor[n * 4 + 2] = -g.z * l; inner.push(n);
    }
    for (let j = bottom; j > top; j--) outer.push(j * cols + right); for (let i = right; i > left; i--) outer.push(top * cols + i); for (let j = top; j < bottom; j++) outer.push(j * cols + left); for (let i = left; i < right; i++) outer.push(bottom * cols + i);
    // Each side of the rim is joined to whichever corner lies furthest out from it, so no triangle ever faces down, wherever in its cell the cup is.
    const out: number[] = [], all = outer.length, at = (n: number, part: number) => pos[n * 3 + part]; let a = 0, steps = 0, first = -1;
    for (let b = 0; b < RIM; b++) {
      const B = inner[b], Bn = inner[(b + 1) % RIM], ox = at(Bn, 2) - at(B, 2), oz = at(B, 0) - at(Bn, 0), far = (i: number) => (at(outer[i % all], 0) - at(B, 0)) * -ox + (at(outer[i % all], 2) - at(B, 2)) * -oz;
      if (Math.hypot(ox, oz) < 1e-5) continue;
      if (first < 0) { for (let i = 1; i < all; i++) if (far(i) > far(a)) a = i; first = b; }
      while (steps < all && far(a + 1) > far(a) + 1e-7) { out.push(outer[a % all], outer[(a + 1) % all], B); a++; steps++; }
      out.push(outer[a % all], Bn, B);
    }
    for (; steps < all; a++, steps++) out.push(outer[a % all], outer[(a + 1) % all], inner[first]);
    return out;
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
      if (level === 0) t.used = this.frame; t.level = level; t.away = d;
      // Fine meshes left far behind give their memory back.
      const fine = t.meshes[0];
      if (fine && d > 260 && this.frame - t.used > 600) { this.group.remove(fine); fine.geometry.dispose(); t.meshes[0] = null; }
    }
    for (const b of this.blocks) {
      if (this.last) for (const t of b.tiles) { const order = LAST + Math.hypot(t.x + this.size / 2 - eye.x, t.z + this.size / 2 - eye.z) * 1e-5; for (const m of t.meshes) if (m) m.renderOrder = order; for (const m of [b.mesh, b.thin]) if (m) m.renderOrder = order; }
      const whole = b.tiles.length > 1 && b.tiles.every((t) => t.level === 2); const sparse = whole && this.last && b.tiles.every((t) => t.away > THIN.from); if (whole && !b.mesh) this.join(b); if (sparse && !b.thin) this.thin(b);
      if (b.mesh) b.mesh.visible = whole && !sparse; if (b.thin) b.thin.visible = sparse;
      for (const t of b.tiles) t.meshes.forEach((m, i) => { if (m) m.visible = !whole && i === t.level; });
    }
  }
}
const EYE = new Vector3();
/** Later than any other solid thing is asked to be drawn. */
const LAST = 0.5;
