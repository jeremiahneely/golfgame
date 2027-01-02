import { Color, Group, InstancedMesh, type BufferGeometry, type Camera, type Material, type Matrix4 } from 'three';
import { send } from './trees';

/** Seen only by the mirror of the ponds, which draws a small picture and leaves out what is on layer 1. */
export const MIRROR = 2;
/** How far the eye goes before the levels of detail are sorted out anew, in metres. */
const STEP = 3;
/** What looks smaller than this, as a share of its distance, is less than a pixel wide and left out. */
const SPECK = 0.0012;
const CELL = 16;

/**
 * Many copies of one small thing about a course, each drawn in as much detail as its distance asks for. Copies that are merely put into an `InstancedMesh` are all drawn in full,
 * even those that fill a few pixels: that came to three quarters of a picture's triangles on Shadow Creek.
 */
export class Scatter extends Group {
  private readonly meshes: InstancedMesh[]; /** The nearest ones once more, in less detail, for the mirror. */ private readonly twin: InstancedMesh;
  private readonly levels: Uint8Array; private readonly reach: Float32Array; private readonly order: Uint32Array; private x = 1e9; private z = 1e9;

  /** `levels` holds the shapes, finest first, and how far off each is used, in metres. The last is used for all beyond. */
  constructor(private readonly shapes: [BufferGeometry, number][], material: Material, private readonly spots: Matrix4[], private readonly tints: Color[] | undefined, shade: boolean) {
    super(); const n = spots.length, make = (g: BufferGeometry): InstancedMesh => {
      const m = new InstancedMesh(g, material, n); spots.forEach((s, i) => { m.setMatrixAt(i, s); if (tints) m.setColorAt(i, tints[i]); });
      // Sorted out as it is drawn, so it must never be passed over for where it stood.
      m.receiveShadow = true; m.frustumCulled = false; m.onBeforeRender = (_r, _s, camera) => this.follow(camera); this.add(m); return m;
    };
    this.meshes = shapes.map(([g]) => make(g)); this.meshes[0].layers.set(1); this.meshes.forEach((m, i) => { m.castShadow = shade && i < 2; });
    this.twin = make(shapes[Math.min(1, shapes.length - 1)][0]); this.twin.layers.set(MIRROR);
    let size = 0; for (const [g] of shapes) { g.computeBoundingSphere(); size = Math.max(size, g.boundingSphere!.radius + g.boundingSphere!.center.length()); }
    this.reach = Float32Array.from(spots, (s) => (size * s.getMaxScaleOnAxis()) / SPECK); this.levels = new Uint8Array(n);
    // Neighbours lie together, so that what is sent for one step is close to what was sent for the last.
    const key = (m: Matrix4) => Math.floor(m.elements[12] / CELL) * 4096 + Math.floor(m.elements[14] / CELL); this.order = Uint32Array.from(spots.keys()).sort((a, b) => key(spots[a]) - key(spots[b]));
  }

  private follow(camera: Camera): void { if ((camera as { isPerspectiveCamera?: boolean }).isPerspectiveCamera) this.sort(camera.matrixWorld.elements[12], camera.matrixWorld.elements[14]); }

  /** Gives each copy its level for an eye at `x`, `z`. */
  sort(x: number, z: number): void {
    if (Math.hypot(x - this.x, z - this.z) < STEP) return; const first = this.x === 1e9; this.x = x; this.z = z; const last = this.shapes.length - 1; let changed = first;
    for (const i of this.order) {
      const e = this.spots[i].elements, d = Math.hypot(e[12] - x, e[14] - z); let k = 0; while (k < last && d > this.shapes[k][1]) k++; if (d > this.reach[i]) k = 255;
      if (this.levels[i] !== k) { this.levels[i] = k; changed = true; }
    }
    if (!changed) return;
    const counts = this.meshes.map(() => 0); let near = 0;
    for (const i of this.order) { const k = this.levels[i]; if (k === 255) continue; this.put(this.meshes[k], counts[k]++, i); if (!k) this.put(this.twin, near++, i); }
    [...this.meshes, this.twin].forEach((m, k) => { const n = counts[k] ?? near; m.count = n; send(m.instanceMatrix, n); if (m.instanceColor) send(m.instanceColor, n); });
  }
  private put(m: InstancedMesh, to: number, i: number): void { m.setMatrixAt(to, this.spots[i]); if (this.tints) m.setColorAt(to, this.tints[i]); }
}
