import { type Texture, BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { send } from './trees';
import { BRUSH, overhangs, pathsNear } from '../course/clearance';
import type { Course } from '../course/course';
import type { CourseData } from '../course/data';
import { noise } from '../course/coast';
import { smoothstep } from '../course/shapes';
import { rng } from '../physics/types';
import { face } from './cliffs';
import { Gorse, gorseMaterial, mound, type Sheet } from './gorse';
import { port } from './port';
import { Wiregrass } from './wiregrass';

/**
 * The picture the brush is made of (tools/bake-desert-brush.py): sage, then chamisa bare and in flower. Brittlebush is sage's grey
 * leaves with the yellow heads over them.
 */
const SAGE: Sheet = { across: 3, plain: [0, 1], flowers: [1], body: 2, round: true, wrap: true }, CHAMISA: Sheet = { across: 3, plain: [3, 3], flowers: [4], body: 5, round: true, wrap: true };
const BRITTLE: Sheet = { across: 3, plain: [0, 1], flowers: [4], body: 2, round: true, wrap: true };
/** Sage, saltbush and chamisa differ in shade. */
const SHADES = ['#ffffff', '#e8ecd8', '#d6d8bc', '#f2e6c0', '#cfd6c4'];
/** Coyote brush, sagebrush and lizard tail on sea cliffs are a darker green than sage. */
const COASTAL = new Color('#8f9c78');
/** Whether a course has brush drawn from that picture: not where wiregrass, gorse or the prairie's thickets are all there is. */
export function needsBrush(look: CourseData['look']): boolean {
  const land = look?.region;
  if (look?.plants === 'wiregrass' || land === 'prairie' || land === 'dunes') return false;
  return !!look?.shore || (land !== 'woods' && land !== 'links' && !look?.gorse);
}
const CELL = 8, UP = new Vector3(0, 1, 0);
interface Plant { kind: number; x: number; z: number; matrix: Matrix4; tint: Color }

/** Sagebrush, chamisa, bunchgrass and stones over bare desert, planted as the viewer comes near. Balls and feet pass through. */
export class Scrub {
  readonly group = new Group();
  private readonly cells = new Map<number, Plant[]>();
  private readonly meshes: InstancedMesh[] = [];
  /** The larger brush, standing where the aerial photograph shows it, and its meshes from full to sparse. */
  private readonly mapped: { kind: number; x: number; z: number; far: number; matrix: Matrix4; tint: Color }[] = [];
  private readonly brush: InstancedMesh[] = [];
  private readonly focus = { value: new Vector3() };
  /** Gorse, which has a class of its own. */
  private readonly thickets: Gorse | null = null;
  private readonly wiregrass: Wiregrass | null = null;
  private lastX = 1e9; private lastZ = 1e9;

  constructor(private readonly course: Course, trees: number, gorse?: Texture, brush?: Texture) {
    this.range = trees;
    if (course.data.look?.plants === 'wiregrass') { this.group.add((this.wiregrass = new Wiregrass(course, leafMaterial(), trees)).group); return; }
    // The prairie's only brush is its thickets of plum and sumac. Its bare sand stays bare.
    if (course.data.look?.region === 'prairie') { if (gorse) this.group.add((this.thickets = new Gorse(course, gorse, trees)).group); return; }
    const heath = course.data.look?.gorse; if (course.data.look?.region === 'woods' && !course.shore && !heath) return;
    const besides = (x: number, z: number) => beside(course, x, z, 60); // in a wood, what grows far from the holes is only undergrowth
    if (course.links || heath) { if (gorse) this.group.add((this.thickets = new Gorse(course, gorse, trees, heath ? besides : undefined)).group); if (course.shore && !course.dunes && brush) this.map(course, brush, brow(course), []); return; }
    if (course.shore) { if (brush) this.map(course, brush, brow(course)); return; }
    const leafy = leafMaterial();
    const random = rng(90), most = 2600, stone = new MeshStandardMaterial({ roughness: 1, flatShading: true });
    // The low desert of Arizona has brittlebush in yellow flower and prickly pear where the high desert has sage and chamisa.
    const sonoran = course.data.look?.plants === 'sonoran';
    // The bushes are cards from the picture; pear, grass and stones are plain shapes.
    const leaves = brush ? gorseMaterial(brush, this.focus) : null, small = (sheet: Sheet, bloom: number, tall = 1) => mound(random, 7, 2, 22, 0.38, bloom, sheet).scale(1, tall, 1);
    const autumn = course.data.look?.season === 'autumn';
    const shapes = sonoran ? [small(BRITTLE, 0.45), pricklyPear(random), tuft(random), rock(random)]
      : [small(SAGE, 0), small(CHAMISA, autumn ? 0.75 : 0, 1.15), tuft(random), rock(random)];
    shapes.forEach((g, i) => { const m = new InstancedMesh(g, i === 3 ? stone : i === 0 || (i === 1 && !sonoran) ? (leaves ?? leafy) : leafy, most); m.instanceMatrix.setUsage(DynamicDrawUsage); m.setColorAt(0, new Color()); m.count = 0; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.layers.set(1); this.meshes.push(m); this.group.add(m); });
    if (brush) this.map(course, brush);
  }

  private map(course: Course, picture: Texture, more: readonly V[] = [], shrubs = course.data.shrubs ?? []): void {
    const random = rng(9173), f = course.fields, pathNear = pathsNear(course.data.paths);
    for (const [x, z, r] of shrubs) {
      if (f.water.bilinear(x, z) > -r) continue;
      let wide = r * 2.2, tall = r * (1.28 + random() * 0.76);
      // Beside a cart path it is kept low enough to see over, and off the pavement.
      const path = overhangs(pathNear, x, z, wide, tall); if (path) { tall = BRUSH; wide = Math.min(wide, Math.max(1, 2 * path.gap)); }
      const matrix = new Matrix4().compose(new Vector3(x, course.height(x, z) - 0.06, z), new Quaternion().setFromAxisAngle(UP, random() * 6.283), new Vector3(wide * (0.74 + random() * 0.48), tall, wide * (0.8 + random() * 0.36)));
      this.mapped.push({ kind: 0, x, z, far: r * 330, matrix, tint: new Color(SHADES[(random() * SHADES.length) | 0]).multiplyScalar(0.75 + random() * 0.4) });
      if (course.shore) this.mapped[this.mapped.length - 1].tint.multiply(COASTAL);
    }
    for (const { x, y, z } of more) {
      const s = random(), r = 0.45 + 0.7 * s * s, matrix = new Matrix4().compose(new Vector3(x, y - 0.12, z), new Quaternion().setFromAxisAngle(UP, random() * 6.283), new Vector3(r * 2.4 * (0.8 + random() * 0.5), r * (1 + random() * 0.6), r * 2.4));
      this.mapped.push({ kind: 0, x, z, far: 260 + r * 330, matrix, tint: new Color(BROWS[(random() * BROWS.length) | 0]).multiplyScalar(0.75 + random() * 0.45).multiply(COASTAL) });
    }
    if (!this.mapped.length) return;
    // In autumn one bush in four is chamisa, out in flower.
    const autumn = course.data.look?.season === 'autumn' && !course.shore;
    if (autumn) for (const p of this.mapped) if ((Math.abs(Math.round(p.x * 13 + p.z * 7)) % 4) === 0) p.kind = 1;
    const material = gorseMaterial(picture, this.focus);
    for (const [sheet, bloom] of autumn ? [[SAGE, 0], [CHAMISA, 0.7]] as const : [[SAGE, 0]] as const) {
      const count = this.mapped.filter((p) => p.kind === this.brush.length / 3).length;
      // Three shapes of each, from a few dozen sprays close by to a handful far off.
      [mound(random, 8, 4, 110, 0.27, bloom, sheet), mound(random, 8, 3, 34, 0.36, bloom, sheet), mound(random, 6, 2, 7, 0.46, bloom, sheet)].forEach((g, i) => {
        const m = new InstancedMesh(g, material, Math.max(1, count)); m.instanceMatrix.setUsage(DynamicDrawUsage); m.setColorAt(0, WHITE); m.count = 0; m.castShadow = i < 2; m.receiveShadow = true; m.frustumCulled = false; m.layers.set(1); this.brush.push(m); this.group.add(m);
      });
    }
  }

  private reach = 60;
  /** Set from how far off trees are drawn in full. */
  set range(trees: number) { if (this.wiregrass) this.wiregrass.range = trees; this.reach = Math.max(55, Math.min(140, 25 + trees * 1.4)); this.lastX = 1e9; }

  private plant(cx: number, cz: number): Plant[] {
    const c = this.course, f = c.fields, h = c.heights, out: Plant[] = [], x0 = cx * CELL, z0 = cz * CELL;
    if (x0 < h.minX || z0 < h.minZ || x0 + CELL > h.minX + (h.nx - 1) * h.cell || z0 + CELL > h.minZ + (h.nz - 1) * h.cell) return out;
    if (f.waste.bilinear(x0, z0) + f.waste.bilinear(x0 + CELL, z0) + f.waste.bilinear(x0, z0 + CELL) + f.waste.bilinear(x0 + CELL, z0 + CELL) + f.waste.bilinear(x0 + CELL / 2, z0 + CELL / 2) < 0.4) return out;
    const random = rng((Math.imul(cx, 40503) ^ Math.imul(cz, 82492671)) >>> 0);
    // Thickets and open sand, in patches some twenty metres across.
    // Non-periodic seed field, warped on two scales. A repeating sine
    // budget produces obvious checker-like islands of dense vegetation.
    const u = x0 + 11 * (noise(x0 / 53, 81, z0 / 47) - 0.5), v = z0 + 11 * (noise(x0 / 47, 17, z0 / 59) - 0.5);
    const thicket = 0.64 * noise(u / 28, 7, v / 22) + 0.36 * noise(u / 10, 13, v / 12);
    const n = Math.round((3.5 + 14 * smoothstep(0.29, 0.80, thicket)) * (0.5 + random()));
    for (let i = 0; i < n; i++) {
      const x = x0 + random() * CELL, z = z0 + random() * CELL, r = random(), s = random(), a = random() * 6.283, t = 0.8 + 0.4 * random();
      if (f.waste.bilinear(x, z) < 0.55 || f.path.bilinear(x, z) > -0.9 || f.water.bilinear(x, z) > -1 || f.sand.bilinear(x, z) > -1 || c.structures.near(x, z)) continue;
      const kind = r < 0.3 ? 0 : r < 0.42 ? 1 : r < 0.8 ? 2 : 3, size = kind === 3 ? 0.05 + 0.22 * s ** 5 : kind === 2 ? 0.55 + 0.5 * s : 0.45 + 0.75 * s;
      out.push({ kind, x, z, tint: new Color(t, t * (0.96 + 0.06 * s), t * 0.96).multiply(kind === 3 ? STONE : WHITE), matrix: new Matrix4().compose(new Vector3(x, c.height(x, z) - (kind === 3 ? size * 0.35 : 0.02), z), new Quaternion().setFromAxisAngle(UP, a), new Vector3(size * (0.78 + 0.44 * s), size * (kind === 3 ? 0.62 : 0.8 + 0.35 * r), size * (1.20 - 0.33 * s))) });
    }
    return out;
  }

  update(eye: { x: number; z: number }, focus?: Vector3): void {
    if (focus) { this.thickets?.look(focus); this.focus.value.copy(focus); }
    if (this.wiregrass) { this.wiregrass.update(eye); return; }
    if ((!this.meshes.length && !this.brush.length && !this.thickets) || Math.hypot(eye.x - this.lastX, eye.z - this.lastZ) < 4) return;
    this.lastX = eye.x; this.lastZ = eye.z; this.thickets?.update(eye, this.reach);
    const counts = [0, 0, 0, 0], r = this.reach, most = this.meshes[0]?.instanceMatrix.count ?? 0;
    if (most) for (let cx = Math.floor((eye.x - r) / CELL); cx <= (eye.x + r) / CELL; cx++) for (let cz = Math.floor((eye.z - r) / CELL); cz <= (eye.z + r) / CELL; cz++) {
      const far = Math.hypot((cx + 0.5) * CELL - eye.x, (cz + 0.5) * CELL - eye.z); if (far > r) continue;
      const k = cx * 65536 + cz; let list = this.cells.get(k); if (!list) this.cells.set(k, list = this.plant(cx, cz));
      for (const p of list) {
        // Stones and grass are too small to see further out.
        if ((p.kind > 1 && far > r * 0.55) || counts[p.kind] >= most) continue;
        const m = this.meshes[p.kind], i = counts[p.kind]++; m.setMatrixAt(i, p.matrix); m.setColorAt(i, p.tint);
      }
    }
    this.meshes.forEach((m, i) => { m.count = counts[i]; send(m.instanceMatrix, counts[i]); send(m.instanceColor!, counts[i]); });
    if (!this.brush.length) return;
    const shown = this.brush.map(() => 0);
    for (const p of this.mapped) {
      const d = Math.hypot(p.x - eye.x, p.z - eye.z), k = d < r * 0.4 ? 0 : d < r * 1.3 ? 1 : 2; if (d > p.far) continue;
      const n = p.kind * 3 + k, m = this.brush[n], i = shown[n]++; m.setMatrixAt(i, p.matrix); m.setColorAt(i, p.tint);
    }
    this.brush.forEach((m, i) => { m.count = shown[i]; send(m.instanceMatrix, shown[i]); send(m.instanceColor!, shown[i]); });
  }
}
const BROWS = ['#ffffff', '#dfe6c4', '#f4dcae', '#c9d0b4', '#ffe6b8'], STONE = new Color('#a8927a'), WHITE = new Color('#ffffff');

interface V { x: number; y: number; z: number }
/** True within `reach` metres of a hole's line of play. */
function beside(course: Course, x: number, z: number, reach: number): boolean {
  return course.data.holes.some((h) => {
    const g = course.data.greens[h.green].outline, line = [h.tees[0], ...h.line, [g.reduce((s, p) => s + p[0], 0) / g.length, g.reduce((s, p) => s + p[1], 0) / g.length]];
    return line.some((b, i) => { if (!i) return false; const a = line[i - 1], ex = b[0] - a[0], ez = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1))); return Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t) < reach; });
  });
}
/** The brush of a sea cliff: thick along the brow, thinning down the face, in drifts. */
function brow(course: Course): V[] {
  const h = course.heights, random = rng(4471), out: V[] = [], g = { x: 0, y: 0, z: 0 }, sea = course.data.sea!, STEP = 1.7;
  for (let z0 = h.minZ + 8; z0 < h.minZ + (h.nz - 1) * h.cell - 8; z0 += STEP) for (let x0 = h.minX + 8; x0 < h.minX + (h.nx - 1) * h.cell - 8; x0 += STEP) {
    const x = x0 + random() * STEP, z = z0 + random() * STEP, chance = random(); if (course.stony(x, z) < 0.5 || course.crag(x, z) < 0.5 || course.fields.water.bilinear(x, z) > -2) continue;
    course.groundGradient(x, z, g); const slope = Math.hypot(g.x, g.z), up = course.ground(x, z) - sea; if (up < 3.5 || slope > 2.2) continue;
    // How far below the top this is.
    const l = slope || 1, over = course.ground(x + (g.x / l) * 5, z + (g.z / l) * 5) - sea - up, drift = smoothstep(0.32, 0.55, noise(x / 11, 31, z / 11));
    if (chance > drift * smoothstep(7, 2, over) * smoothstep(2.2, 1, slope) || course.structures.near(x, z)) continue;
    const p = { x: 0, y: 0, z: 0 }; face(course, x, z, p); out.push(p);
  }
  return out;
}

function leafMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 1 });
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;').replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 0.3; material.specularF90 = 0.1;'); };
  m.customProgramCacheKey = () => 'scrub'; return port(m, 'scrub');
}

/** Flat oval pads growing one out of another, about a metre across. */
function pricklyPear(random: () => number): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], green = new Color('#8a9d6c'), c = new Color(), SIDES = 8;
  const pad = (base: Vector3, up: Vector3, size: number, deep: number): void => {
    const across = new Vector3(random() - 0.5, 0, random() - 0.5).cross(up).normalize(), n = across.clone().cross(up).normalize(), mid = base.clone().addScaledVector(up, size * 0.55), tone = 0.8 + 0.35 * random();
    for (const face of [1, -1]) for (let i = 0; i < SIDES; i++) {
      const rim = (k: number) => { const a = (k / SIDES) * 6.283; return mid.clone().addScaledVector(across, Math.cos(a) * size * 0.4).addScaledVector(up, Math.sin(a) * size * 0.55); };
      for (const [p, lift] of [[mid.clone().addScaledVector(n, face * size * 0.09), 1.1], [rim(i), 0.82], [rim(i + 1), 0.82]] as const) { pos.push(p.x, p.y, p.z); nor.push(n.x * face, n.y * face + 0.35, n.z * face); c.copy(green).multiplyScalar(tone * lift); col.push(c.r, c.g, c.b); }
    }
    if (deep < 2) for (let k = 0; k < 2; k++) if (random() < 0.75) { const lean = up.clone().addScaledVector(across, (k ? 1 : -1) * (0.4 + random() * 0.5)).addScaledVector(n, random() - 0.5).normalize(); pad(mid.clone().addScaledVector(lean, size * 0.45), lean, size * (0.72 + 0.2 * random()), deep + 1); }
  };
  for (let i = 0; i < 4; i++) { const a = i * 1.7 + random(); pad(new Vector3(Math.cos(a) * 0.18, -0.03, Math.sin(a) * 0.18), new Vector3(Math.cos(a) * 0.35, 1, Math.sin(a) * 0.35).normalize(), 0.3 + 0.08 * random(), 0); }
  return build(pos, nor, col);
}

function build(pos: number[], nor: number[], col: number[]): BufferGeometry {
  const g = new BufferGeometry(); for (const [name, data] of [['position', pos], ['normal', nor], ['color', col]] as const) g.setAttribute(name, new BufferAttribute(new Float32Array(data), 3)); return g;
}

/** Grama and dropseed: a fistful of fine dry stems. */
function tuft(random: () => number): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], low = new Color('#7d7146'), high = new Color('#dcc894');
  for (let i = 0; i < 80; i++) {
    const a = random() * 6.283, r = random() * 0.08, lean = 0.12 + random() * 0.32, h = 0.24 + random() * 0.32, x = Math.cos(a), z = Math.sin(a), w = 0.0035 + random() * 0.003;
    pos.push(x * r - z * w, 0, z * r + x * w, x * r + z * w, 0, z * r - x * w, x * (r + lean * h * 1.4), h, z * (r + lean * h * 1.4));
    for (let k = 0; k < 3; k++) { nor.push(x * 0.4, 0.9, z * 0.4); const c = k < 2 ? low : high; col.push(c.r, c.g, c.b); }
  }
  return build(pos, nor, col);
}
function rock(random: () => number): BufferGeometry {
  const g = new IcosahedronGeometry(1, 1), p = g.attributes.position as BufferAttribute, bump = new Map<string, number>();
  for (let i = 0; i < p.count; i++) { const k = `${p.getX(i).toFixed(2)},${p.getY(i).toFixed(2)},${p.getZ(i).toFixed(2)}`; let s = bump.get(k); if (!s) bump.set(k, s = 0.74 + random() * 0.4); p.setXYZ(i, p.getX(i) * s * 1.25, p.getY(i) * s, p.getZ(i) * s); }
  g.computeVertexNormals(); return g;
}
