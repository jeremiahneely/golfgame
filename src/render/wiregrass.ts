import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Group, InstancedMesh, type Material, Matrix4, Quaternion, Vector3 } from 'three';
import type { Course } from '../course/course';
import { noise } from '../course/coast';
import { smoothstep } from '../course/shapes';
import { rng } from '../physics/types';
import { send } from './trees';

const CELL = 8, UP = new Vector3(0, 1, 0), FLOATS = 16;
/** Most plants drawn at each level of detail: whole clumps, thinner ones, and tufts far off; then pine cones. */
const MOST = [900, 6500, 18000, 500];
/** Where each level gives way to the next, as shares of the reach. */
const STEPS = [0.13, 0.42, 1];
interface Patch { count: number; matrices: Float32Array; tints: Float32Array; cones: number }

/**
 * The sand of the Carolina sandhills: clumps of wiregrass, fine as wire and knee high, thick in some places and sparse in others, and the great
 * cones of the longleaf pines. Each patch of ground is planted once, when the viewer first comes near. Balls and feet pass through.
 */
export class Wiregrass {
  readonly group = new Group();
  private readonly patches = new Map<number, Patch>();
  private readonly meshes: InstancedMesh[];
  private reach = 100;
  private lastX = 1e9; private lastZ = 1e9;

  constructor(private readonly course: Course, material: Material, trees: number) {
    const random = rng(1907);
    this.meshes = [clump(random, 96, 0.0038), clump(random, 26, 0.0105), clump(random, 9, 0.028), cone()].map((g, i) => {
      const m = new InstancedMesh(g, material, MOST[i]); m.instanceMatrix.setUsage(DynamicDrawUsage); m.setColorAt(0, new Color()); m.instanceColor!.setUsage(DynamicDrawUsage);
      m.count = 0; m.castShadow = i === 0; m.receiveShadow = true; m.frustumCulled = false; m.layers.set(1); this.group.add(m); return m;
    });
    this.range = trees;
  }

  /** Set from how far off trees are drawn in full. */
  set range(trees: number) { this.reach = Math.max(80, Math.min(190, 48 + trees * 1.7)); this.lastX = 1e9; }

  private plant(cx: number, cz: number): Patch | null {
    const c = this.course, f = c.fields, h = c.heights, x0 = cx * CELL, z0 = cz * CELL;
    if (x0 < h.minX || z0 < h.minZ || x0 + CELL > h.minX + (h.nx - 1) * h.cell || z0 + CELL > h.minZ + (h.nz - 1) * h.cell) return null;
    let open = 0; for (let i = 0; i < 9; i++) open += f.waste.bilinear(x0 + (i % 3) * 4, z0 + Math.floor(i / 3) * 4); if (open < 0.3) return null;
    const random = rng((Math.imul(cx, 40503) ^ Math.imul(cz, 82492671)) >>> 0), at: number[] = [], tint: number[] = [], pines: number[] = [], pinesTint: number[] = [];
    const matrix = new Matrix4(), place = new Vector3(), turn = new Quaternion(), size = new Vector3();
    for (let i = 0; i < 64; i++) {
      const x = x0 + random() * CELL, z = z0 + random() * CELL, chance = random(), s = random(), a = random() * 6.283, t = random();
      const mown = Math.max(f.fairway.bilinear(x, z), f.green.bilinear(x, z), f.tee.bilinear(x, z)), sand = f.sand.bilinear(x, z);
      if (f.waste.bilinear(x, z) < 0.5 || mown > -0.7 || f.path.bilinear(x, z) > -0.7 || f.water.bilinear(x, z) > -0.8 || sand > -0.25 || c.structures.near(x, z)) continue;
      // Drifts some ten metres across, open sand along the fairways, and a fringe on the lips of the bunkers. Needles smother it under the pines.
      const drift = 0.6 * noise(x / 15, 7, z / 12) + 0.4 * noise(x / 5, 13, z / 6), duff = f.duff.bilinear(x, z);
      const thick = Math.max(0.2 + 0.8 * smoothstep(0.26, 0.52, drift) * smoothstep(0.4, 4, -mown), 0.6 * smoothstep(-2.4, -0.6, sand)) * (1 - 0.72 * duff);
      if (duff > 0.4 && i % 21 === 0) {
        matrix.compose(place.set(x, c.height(x, z) + 0.035, z), turn.setFromAxisAngle(size.set(Math.cos(a), 0, Math.sin(a)), 1.45), size.setScalar(0.75 + 0.5 * s)); pines.push(...matrix.elements); pinesTint.push(0.8 + 0.4 * t, 0.8 + 0.4 * t, 0.8 + 0.4 * t); continue;
      }
      if (chance > thick) continue;
      const tall = 0.7 + 1.25 * s * s, wide = tall * (0.85 + 0.5 * t), shade = 0.78 + 0.4 * random(), dry = random();
      matrix.compose(place.set(x, c.height(x, z) - 0.03, z), turn.setFromAxisAngle(UP, a), size.set(wide, tall, wide)); at.push(...matrix.elements);
      // Some are green at heart, and some have gone the colour of straw.
      tint.push(shade * (0.9 + 0.22 * dry), shade * (0.98 + 0.04 * dry), shade * (1 - 0.14 * dry));
    }
    return { count: at.length / FLOATS, matrices: new Float32Array([...at, ...pines]), tints: new Float32Array([...tint, ...pinesTint]), cones: pines.length / FLOATS };
  }

  update(eye: { x: number; z: number }): void {
    if (Math.hypot(eye.x - this.lastX, eye.z - this.lastZ) < 3) return;
    this.lastX = eye.x; this.lastZ = eye.z;
    const counts = [0, 0, 0, 0], r = this.reach, add = (k: number, p: Patch, from: number, n: number): void => {
      const m = this.meshes[k], room = Math.min(n, MOST[k] - counts[k]); if (room <= 0) return;
      (m.instanceMatrix.array as Float32Array).set(p.matrices.subarray(from * FLOATS, (from + room) * FLOATS), counts[k] * FLOATS);
      (m.instanceColor!.array as Float32Array).set(p.tints.subarray(from * 3, (from + room) * 3), counts[k] * 3); counts[k] += room;
    };
    const span = Math.ceil(r / CELL), ex = Math.floor(eye.x / CELL), ez = Math.floor(eye.z / CELL);
    // Rings outward, so that if there is ever too much, the farthest goes without.
    for (let ring = 0; ring <= span; ring++) for (let i = -ring; i <= ring; i++) for (let j = -ring; j <= ring; j += Math.abs(i) === ring ? 1 : 2 * ring || 1) {
      const cx = ex + i, cz = ez + j, far = Math.hypot((cx + 0.5) * CELL - eye.x, (cz + 0.5) * CELL - eye.z); if (far > r) continue;
      const key = cx * 65536 + cz; let p = this.patches.get(key); if (p === undefined) { p = this.plant(cx, cz) ?? NOTHING; this.patches.set(key, p); }
      if (p.count) add(far < r * STEPS[0] ? 0 : far < r * STEPS[1] ? 1 : 2, p, 0, p.count);
      if (p.cones && far < r * 0.35) add(3, p, p.count, p.cones);
    }
    this.meshes.forEach((m, i) => { m.count = counts[i]; send(m.instanceMatrix, counts[i]); send(m.instanceColor!, counts[i]); });
  }
}
const NOTHING: Patch = { count: 0, matrices: new Float32Array(0), tints: new Float32Array(0), cones: 0 };

/** A fountain of wiry leaves from one tight foot, arching over at the tips, half a metre tall. Seen from afar it has fewer, broader leaves. */
function clump(random: () => number, leaves: number, wide: number): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], foot = new Color('#5d5a30'), green = new Color('#8b8a4b'), straw = new Color('#d3b985'), c = new Color(), steps = leaves > 60 ? 3 : leaves > 20 ? 2 : 1;
  for (let i = 0; i < leaves; i++) {
    const a = i * 2.39996 + random() * 0.5, lean = 0.08 + 0.95 * Math.sqrt(random()), long = 0.38 + 0.26 * random(), x = Math.cos(a), z = Math.sin(a), r = 0.05 * random(), dry = random();
    // Each leaf turns its flat side a different way, so that no clump thins out from any one side.
    const b = a + (random() - 0.5) * 2.4 + 1.57, sx = Math.cos(b) * wide, sz = Math.sin(b) * wide;
    const spot = (t: number): [number, number] => [r + long * lean * (0.35 * t + 0.6 * t * t), long * (t - (0.18 + 0.4 * lean) * t * t)];
    const tone = (t: number): Color => c.copy(foot).lerp(green, Math.min(1, t * 1.7)).lerp(straw, t * (0.4 + 0.6 * dry)).multiplyScalar(0.55 + 0.5 * t);
    for (let s = 0; s < steps; s++) {
      const t0 = s / steps, t1 = (s + 1) / steps, [o0, y0] = spot(t0), [o1, y1] = spot(t1), w0 = 1 - 0.45 * t0, w1 = 1 - 0.45 * t1, last = s === steps - 1;
      const p = [[x * o0 - sx * w0, y0, z * o0 - sz * w0, t0], [x * o0 + sx * w0, y0, z * o0 + sz * w0, t0], [x * o1 + sx * w1, y1, z * o1 + sz * w1, t1], [x * o1 - sx * w1, y1, z * o1 - sz * w1, t1]];
      for (const k of last ? [0, 1, 2] : [0, 1, 2, 0, 2, 3]) { const [px, py, pz, t] = last && k === 2 ? [x * o1, y1, z * o1, 1] : p[k]; pos.push(px, py, pz); nor.push(x * 0.45, 0.89, z * 0.45); tone(t); col.push(c.r, c.g, c.b); }
    }
  }
  return build(pos, nor, col);
}

/** The cone of a longleaf pine, the length of a hand: open woody scales in rings about a core. It stands on +y and is laid on its side when planted. */
function cone(): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], dark = new Color('#4a3423'), pale = new Color('#a88560');
  for (let ring = 0; ring < 7; ring++) for (let i = 0; i < 7; i++) {
    const a = ((i + (ring % 2) / 2) / 7) * 6.283, y = -0.09 + ring * 0.028, out = 0.052 * Math.sin(((ring + 1.4) / 8.6) * Math.PI) + 0.012, w = 0.36, tip = y + 0.012;
    for (const [px, py, pz, shade] of [[Math.cos(a - w) * out * 0.35, y, Math.sin(a - w) * out * 0.35, dark], [Math.cos(a + w) * out * 0.35, y, Math.sin(a + w) * out * 0.35, dark], [Math.cos(a) * out * 1.25, tip, Math.sin(a) * out * 1.25, pale]] as const) {
      pos.push(px, py, pz); nor.push(Math.cos(a), 0.4, Math.sin(a)); col.push(shade.r, shade.g, shade.b);
    }
  }
  return build(pos, nor, col);
}

function build(pos: number[], nor: number[], col: number[]): BufferGeometry {
  const g = new BufferGeometry(); for (const [name, data] of [['position', pos], ['normal', nor], ['color', col]] as const) g.setAttribute(name, new BufferAttribute(new Float32Array(data), 3)); return g;
}
