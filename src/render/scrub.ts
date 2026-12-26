import { type Texture, BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { send } from './trees';
import { BRUSH, overhangs, pathsNear } from '../course/clearance';
import type { Course } from '../course/course';
import { noise } from '../course/coast';
import { smoothstep } from '../course/shapes';
import { rng } from '../physics/types';
import { face } from './cliffs';
import { Gorse } from './gorse';
import { engine, port } from './port';
import { Wiregrass } from './wiregrass';

/** Sandhill plum and sumac: green below, reddening leaves at the top. */
const THICKET = ['#46532c', '#71803f', '#a0764a'];
/** Gorse: dark spines, paler new growth, and a scatter of the yellow flowers it never quite loses. */
const GORSE = ['#2b3a1c', '#4b5f2b', '#728342'], BLOOM = new Color('#f0bf1c');
/** Sage, saltbush and chamisa differ in shade. */
const SHADES = ['#ffffff', '#e8ecd8', '#d6d8bc', '#f2e6c0', '#cfd6c4'], SAGE = ['#565a41', '#858a68', '#a5a684'];
/** Coyote brush, sagebrush and lizard tail on sea cliffs: grey-green, dry at the tips. */
const COASTAL = ['#363e29', '#667049', '#929069'];
const CELL = 8, UP = new Vector3(0, 1, 0);
interface Plant { kind: number; x: number; z: number; matrix: Matrix4; tint: Color }

/** Sagebrush, chamisa, bunchgrass and stones over bare desert, planted as the viewer comes near. Balls and feet pass through. */
export class Scrub {
  readonly group = new Group();
  private readonly cells = new Map<number, Plant[]>();
  private readonly meshes: InstancedMesh[] = [];
  /** The larger brush, standing where the aerial photograph shows it, and its meshes from full to sparse. */
  private readonly mapped: { x: number; z: number; far: number; matrix: Matrix4; tint: Color }[] = [];
  private readonly brush: InstancedMesh[] = [];
  /** The thickets of the American dunes, which have a class of their own. */
  private readonly thickets: Gorse | null = null;
  private readonly wiregrass: Wiregrass | null = null;
  private lastX = 1e9; private lastZ = 1e9;
  private coarseGorse = false;

  constructor(private readonly course: Course, trees: number, gorse?: Texture) {
    this.range = trees;
    if (course.data.look?.plants === 'wiregrass') { this.group.add((this.wiregrass = new Wiregrass(course, leafMaterial(), trees)).group); return; }
    const heath = course.data.look?.gorse; if (course.data.look?.region === 'woods' && !course.shore && !heath) return;
    if (course.dunes) { if (gorse) this.group.add((this.thickets = new Gorse(course, gorse, trees)).group); return; }
    const leafy = leafMaterial(); if (heath) { this.map(course, leafy); return; } if (course.shore) { this.map(course, leafy, brow(course)); return; }
    if (course.links) { this.map(course, leafy); return; }
    const random = rng(90), most = 2600, stone = new MeshStandardMaterial({ roughness: 1, flatShading: true });
    // The low desert of Arizona has brittlebush in yellow flower and prickly pear where the high desert has sage and chamisa.
    const sonoran = course.data.look?.plants === 'sonoran';
    const shapes = sonoran ? [bush(random, ['#59654a', '#93a27c', '#bdc7a2'], 0.9, 330, 1, 0.16), pricklyPear(random), tuft(random), rock(random)]
      : [bush(random, ['#565a41', '#858a68', '#a5a684'], 1), bush(random, ['#59683a', '#8a9a4c', '#c9ab3d'], 1.15, 330, 1, course.data.look?.season === 'autumn' ? 0.6 : 0), tuft(random), rock(random)];
    shapes.forEach((g, i) => { const m = new InstancedMesh(g, i === 3 ? stone : leafy, most); m.instanceMatrix.setUsage(DynamicDrawUsage); m.setColorAt(0, new Color()); m.count = 0; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.layers.set(1); this.meshes.push(m); this.group.add(m); });
    this.map(course, leafy);
  }

  private map(course: Course, leafy: MeshStandardMaterial, more: readonly V[] = []): void {
    const random = rng(9173), heath = !!course.data.look?.gorse, links = course.links || heath, gorse = heath || (links && !course.shore), f = course.fields, pathNear = pathsNear(course.data.paths);
    this.coarseGorse = gorse && engine.gpu;
    for (const [x, z, r] of course.data.shrubs ?? []) {
      // In a wood, what grows far from the holes is only undergrowth.
      if (f.water.bilinear(x, z) > -r || (heath && !beside(course, x, z, 60))) continue;
      let wide = r * (gorse ? 3.5 : links ? 3.1 : 2.2), tall = r * (1.28 + random() * 0.76) * (gorse ? 1.3 : 1);
      // Beside a cart path it is kept low enough to see over, and off the pavement.
      const path = overhangs(pathNear, x, z, wide, tall); if (path) { tall = BRUSH; wide = Math.min(wide, Math.max(1, 2 * path.gap)); }
      const matrix = new Matrix4().compose(new Vector3(x, course.height(x, z) - 0.06, z), new Quaternion().setFromAxisAngle(UP, random() * 6.283), new Vector3(wide * (0.74 + random() * 0.48), tall, wide * (0.8 + random() * 0.36)));
      this.mapped.push({ x, z, far: r * 330, matrix, tint: new Color(SHADES[(random() * SHADES.length) | 0]).multiplyScalar(0.75 + random() * 0.4) });
    }
    for (const { x, y, z } of more) {
      const s = random(), r = 0.45 + 0.7 * s * s, matrix = new Matrix4().compose(new Vector3(x, y - 0.12, z), new Quaternion().setFromAxisAngle(UP, random() * 6.283), new Vector3(r * 2.4 * (0.8 + random() * 0.5), r * (1 + random() * 0.6), r * 2.4));
      this.mapped.push({ x, z, far: 260 + r * 330, matrix, tint: new Color(BROWS[(random() * BROWS.length) | 0]).multiplyScalar(0.75 + random() * 0.45) });
    }
    if (!this.mapped.length) return;
    const leaves = course.shore ? COASTAL : links ? GORSE : course.data.look?.region === 'prairie' ? THICKET : SAGE, bloom = links ? (gorse ? 0.5 : 0.2) : course.data.look?.season === 'autumn' ? 0.16 : 0;
    (gorse ? [bush(random, leaves, 1, 2600, 0.8, bloom, 3), bush(random, leaves, 1, 620, 1.5, bloom, 2), (engine.gpu ? bush(random, leaves, 1, 0, 1, bloom, 1, true) : bush(random, leaves, 1, 56, 4.6, bloom, 0.5))]
      : [bush(random, leaves, 1, 1100, 0.62, bloom), bush(random, leaves, 1, 260, 1.35, bloom), course.shore ? bush(random, leaves, 1, 64, 5.2) : bush(random, leaves, 1, 36, 4.2, bloom * 0.5)]).forEach((g, i) => {
      const m = new InstancedMesh(g, leafy, this.mapped.length); m.instanceMatrix.setUsage(DynamicDrawUsage); m.setColorAt(0, WHITE); m.count = 0; m.castShadow = i < 2; m.receiveShadow = true; m.frustumCulled = false; m.layers.set(1); this.brush.push(m); this.group.add(m);
    });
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
    if (focus) this.thickets?.look(focus);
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
    const shown = [0, 0, 0];
    for (const p of this.mapped) {
      const d = Math.hypot(p.x - eye.x, p.z - eye.z), stagger = this.coarseGorse ? 0.87 + 0.26 * (Math.sin(p.x * 17.17 + p.z * 31.71) * 0.5 + 0.5) : 1, k = d < r * 0.4 ? 0 : d < r * 1.3 * stagger ? 1 : 2; if (d > p.far) continue;
      const m = this.brush[k], i = shown[k]++; m.setMatrixAt(i, p.matrix); m.setColorAt(i, p.tint);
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

/** A dome of small leafy sprigs on woody stems, about a metre across. A bush that is scaled up needs more and smaller sprigs; one seen from afar, fewer and larger. */
function bush(random: () => number, colours: string[], tall: number, sprigs = 330, sprig = 1, bloom = 0, body = 0, mass = false): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], [dark, mid, tip] = colours.map((c) => new Color(c)), wood = new Color('#6b5743'), c = new Color();
  for (let i = 0; i < sprigs; i++) {
    const a = random() * 6.283, up = random() ** 0.65, flat = Math.sqrt(1 - up * up * 0.86), r = 0.46 * (body ? 0.72 + 0.28 * random() : 0.55 + 0.45 * random()) * (1 + 0.22 * Math.sin(a * 3 + 1)), d = new Vector3(Math.cos(a) * flat, up * tall, Math.sin(a) * flat), root = d.clone().multiplyScalar(r); root.y = Math.max(0.03, root.y * 1.35);
    const dir = d.clone().add(new Vector3(random() - 0.5, 0.35 + random() * 0.5, random() - 0.5)).normalize(), side = new Vector3(random() - 0.5, random() - 0.5, random() - 0.5).cross(dir).normalize(), long = (0.06 + random() * 0.1) * Math.min(1.5, sprig), wide = (0.005 + random() * 0.008) * sprig, end = root.clone().addScaledVector(dir, long), n = d.clone().normalize(); n.y += 0.35; n.normalize();
    const inner = Math.min(1, r / 0.46), flower = bloom > 0 && random() < (body ? bloom * (0.35 + 1.3 * smoothstep(-0.3, 0.6, Math.sin(d.x * 5 + 2) * Math.sin(d.z * 6 + d.y * 4))) * (0.3 + up) : bloom) && inner > (body ? 0.7 : 0.75);
    for (const [p, t] of [[root.clone().addScaledVector(side, wide), 0], [root.clone().addScaledVector(side, -wide), 0], [end, 1]] as const) { pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); c.copy(dark).multiplyScalar(0.45 + 0.55 * inner * (0.4 + up)).lerp(t ? (flower ? BLOOM : tip) : mid, t ? 0.85 : 0.35 * inner); if (flower && body) c.lerp(BLOOM, t ? 0.7 : 0.55); col.push(c.r, c.g, c.b); }
  }
  for (let i = 0; i < (mass ? 0 : 9); i++) { const a = random() * 6.283, x = Math.cos(a) * 0.26, z = Math.sin(a) * 0.26, s = 0.009; pos.push(-z * s * 4, 0, x * s * 4, z * s * 4, 0, -x * s * 4, x, 0.36 * tall, z); nor.push(x, 0.5, z, x, 0.5, z, x, 0.5, z); for (let k = 0; k < 3; k++) col.push(wood.r * 0.6, wood.g * 0.6, wood.b * 0.6); }
  // Gorse is too dense to see through: a lumpy dark body, more finely cut the nearer it is seen, inside a thick coat of sprigs.
  if (body) {
    const g = new IcosahedronGeometry(1, Math.floor(body)), p = g.attributes.position as BufferAttribute, at = new Vector3(), n = new Vector3(), lump = (v: Vector3) => (mass ? 0.47 : 0.34) * (1 + 0.13 * Math.sin(v.x * 7 + v.z * 3) + 0.11 * Math.sin(v.z * 8 - v.y * 5) + 0.22 * Math.sin(Math.atan2(v.z, v.x) * 3 + 1) * (1 - Math.abs(v.y)));
    for (let i = 0; i < p.count; i++) {
      at.fromBufferAttribute(p, i); if (at.y < -0.25) at.y = -0.25; n.copy(at).setY(at.y + 0.35).normalize(); const r = lump(at);
      pos.push(at.x * r, Math.max(0, at.y * r * 1.35 * tall + 0.05), at.z * r); nor.push(n.x, n.y, n.z);
      c.copy(dark).lerp(mid, (mass ? 0.68 : 0.3) * Math.max(0, at.y)).multiplyScalar((mass ? 0.76 : 0.5) + 0.4 * Math.max(0, at.y));
      if (mass) c.lerp(tip, 0.28 * smoothstep(0.15, 0.85, at.y)).lerp(BLOOM, bloom * 0.22 * smoothstep(0.0, 1.0, at.y) * (0.5 + 0.5 * Math.sin(at.x * 8 + at.z * 4)));
      col.push(c.r, c.g, c.b);
    }
  }
  return build(pos, nor, col);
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
