import { BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, Matrix4, MeshStandardMaterial, Vector3, type Texture } from 'three';
import { BRUSH, overhangs, pathsNear } from '../course/clearance';
import type { Course } from '../course/course';
import { noise } from '../course/coast';
import { rng } from '../physics/types';
import { engine, port } from './port';
import { coverage, send } from './trees';

/** How round a bush is seen: its clumps one by one, then the whole of it as one mound, then a plain mound with a ragged top, or in WebGPU a thicket of several crowns. */
const CLOSE = 0, WHOLE = 1, FAR = 2;
/** In WebGPU a simpler thicket takes over again where a bush is a few pixels high. */
const DISTANT = 3, FAINT = 230;
/** Metres between the bushes of a thicket, and how deep the course's long grass is, in metres, where the ground belongs to gorse. */
const STEP = 3.4, THICK = 0.8;
/** Where the squares of a picture are, counted along its rows: sprays without flowers and with them, and the solid mass for the body, which is `round` when it is drawn as the whole bush from above. */
export interface Sheet { across: number; plain: readonly number[]; flowers: readonly number[]; body: number; round?: boolean; /** The body is wrapped round its sides even so: a bush looked down on close by shows them. */ wrap?: boolean }
const DUNES: Sheet = { across: 2, plain: [0, 1], flowers: [2], body: 3 };
/** The links' own picture (tools/bake-links-gorse.py), as used by a bush with a few flowers and by one covered in them. */
const GREEN: Sheet = { across: 3, plain: [0, 1], flowers: [3], body: 2, round: true }, GOLD: Sheet = { across: 3, plain: [3, 0], flowers: [4, 3, 4], body: 5, round: true };
/** The prairie's picture (tools/bake-prairie-thicket.py): sandhill plum, and sumac turning red here and there. */
const PLUM: Sheet = { across: 3, plain: [0, 1], flowers: [1], body: 2, round: true }, SUMAC: Sheet = { across: 3, plain: [3, 0], flowers: [4, 3], body: 5, round: true };
interface Bush { x: number; z: number; r: number; wide: number; seed: number; tint: Color; gold: boolean; lift: number; matrix: Matrix4; clumps?: Matrix4[] }
/** On the links the picture brings the colour, and a green tint would only sour the flowers. */
const LINKS = ['#ffffff', '#f6f0dc', '#e9f0dc', '#fff6e0', '#e4e6d2'].map((c) => new Color(c));
/**
 * A corner of a card, across and up. The links' sprays are narrow at the top, and so is the card they are on: the empty corners of a square cost
 * a phone as much as the spray itself, wherever many lie over one another.
 */
const corner = (k: number, sheet: Sheet): [number, number] => sheet.round ? [[0.02, 0.03], [0.98, 0.03], [0.7, 0.88], [0.3, 0.88]][k] as [number, number] : [k === 1 || k === 2 ? 1 : 0, k > 1 ? 1 : 0];
/** Bushes differ a little: older ones browner, young ones fresher. */
const SHADES = ['#e2eee0', '#d8dcc4', '#c8d6bd', '#e6e2c4', '#c2ccba'].map((c) => new Color(c));

/**
 * Gorse: dense dark mounds that run together into thickets, bristling at the edge. Each is a solid body in a picture of massed
 * shoots, which nobody can see through, with cards of single sprays standing out of it. The pictures are drawn by tools/bake-gorse.py
 * and, for the links of Scotland, where whole drifts of it stand in flower, tools/bake-links-gorse.py.
 * The prairie's thickets of plum and sumac are built the same way from a picture of their own, and stand only where the survey found them.
 * Balls and feet pass through; a ball in it lies in the deepest grass.
 */
export class Gorse {
  readonly group = new Group();
  private readonly bushes: Bush[] = [];
  private readonly meshes: InstancedMesh[] = [];
  private drawn = 0; private lastX = 0; private lastZ = 0;
  private readonly focus = { value: new Vector3() };
  /** How many shapes each kind of bush is drawn in. */
  private readonly shapes = engine.gpu ? 4 : 3;

  /** `trees` is how far off trees are drawn in full, which tells a phone's settings from a computer's. `grows` says where a bush may stand. */
  constructor(private readonly course: Course, map: Texture, trees = 50, grows: (x: number, z: number) => boolean = () => true) {
    const prairie = course.data.look?.region === 'prairie', links = !course.dunes && !prairie, shades = course.dunes ? SHADES : LINKS;
    const random = rng(9173), heights = course.heights, taken = new Set<number>(), cell = (x: number, z: number) => Math.floor(x / STEP) * 65536 + Math.floor(z / STEP), pathNear = pathsNear(course.data.paths);
    // Those the survey found, nudged off the even rows some of them were noted in, and never over mown grass, sand or a path.
    const add = (x: number, z: number, r: number, least: number, shy: number): void => {
      const room = -Math.max(...(['fairway', 'green', 'tee', 'sand', 'path'] as const).map((k) => course.fields[k].bilinear(x, z))); if (room < shy || course.fields.water.bilinear(x, z) > -r || !grows(x, z)) return;
      let wide = Math.max(r * least, Math.min(r * (prairie ? 2.4 + random() * 0.8 : 3.7 + random() * 0.9), 2 * room)), tall = r * (1.35 + random() * 0.7), lift = links ? 1.3 : 1; tall *= lift; // the Scottish survey notes how high each bush stands
      const shade = 0.78 + random() * 0.36;
      // Beside a cart path it is kept low enough to see over. The clumps seen close up grow from `r`, so that is cut down too.
      const path = overhangs(pathNear, x, z, wide, tall); if (path) { tall = BRUSH; lift = 1; r = Math.min(r, 0.55); wide = Math.min(wide, Math.max(1.2, 2 * path.gap)); }
      this.bushes.push({ x, z, r, wide, lift, seed: (random() * 1e9) | 0, gold: (links || prairie) && noise(x / 31, 5, z / 27) + 0.9 * (noise(x / 6, 11, z / 6) - 0.5) > 0.49, tint: shades[(random() * shades.length) | 0].clone().multiplyScalar(shade), matrix: this.stand(x, z, wide, tall, wide * (0.85 + random() * 0.3), random() * 6.283) });
      for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) if (!i || !j) taken.add(cell(x + i * 1.2, z + j * 1.2));
    };
    for (const [x, z, r] of course.data.shrubs ?? []) { const a = x + (random() - 0.5) * 1.6, b = z + (random() - 0.5) * 1.6, moved = course.tall(a, b) > 0.6; add(moved ? a : x, moved ? b : z, r, 2.3, -9); }
    // The survey marks the ground under a thicket as deep, but notes only some of its bushes. The rest close the gaps.
    // On the prairie the deep ground is grass.
    if (!prairie) for (let z0 = heights.minZ + 6; z0 < heights.minZ + (heights.nz - 1) * heights.cell - 6; z0 += STEP) for (let x0 = heights.minX + 6; x0 < heights.minX + (heights.nx - 1) * heights.cell - 6; x0 += STEP) {
      const x = x0 + random() * STEP * 0.8, z = z0 + random() * STEP * 0.8, deep = course.tall(x, z); if (deep < THICK || taken.has(cell(x, z)) || course.structures.near(x, z)) continue;
      add(x, z, 0.7 + 0.35 * random() + 0.6 * (deep - THICK), 2.6, 1.2);
    }
    if (!this.bushes.length) return;
    const material = gorseMaterial(map, this.focus), n = this.bushes.length, full = trees > 30;
    // A bush close by is three to a dozen clumps.
    const kind = (sheet: Sheet, bloom: number, far: number): BufferGeometry[] => [mound(random, 8, 4, full ? 64 : links ? 20 : 34, full ? 0.36 : links ? 0.46 : 0.4, bloom, sheet), mound(random, 8, 3, full ? 30 : 18, full ? 0.36 : 0.42, links ? bloom : bloom * 0.6, sheet),
      ...(engine.gpu ? [crown(random, 4, 1, sheet), crown(random, 3, 1, sheet)] : [mound(random, 6, 2, 4, 0.46, far, sheet)])];
    (prairie ? [...kind(PLUM, 0, 0), ...kind(SUMAC, 0.2, 0.2)] : links ? [...kind(GREEN, 0.14, 0.14), ...kind(GOLD, 0.7, 0.7)] : kind(DUNES, 0.03, 0)).forEach((g, i) => {
      const k = i % this.shapes, m = new InstancedMesh(g, material, k === CLOSE ? Math.min(6000, n * 14) : n); m.instanceMatrix.setUsage(DynamicDrawUsage); m.setColorAt(0, SHADES[0]); m.count = 0;
      m.castShadow = k < FAR; m.receiveShadow = true; m.frustumCulled = false; m.layers.set(1); this.meshes.push(m); this.group.add(m);
    });
  }

  /** Stands a mound on the ground, leaning with the slope as a thicket does. */
  private stand(x: number, z: number, wide: number, tall: number, deep: number, turn: number): Matrix4 {
    const g = { x: 0, y: 0, z: 0 }; this.course.groundGradient(x, z, g); const c = Math.cos(turn), s = Math.sin(turn), l = Math.max(1, Math.hypot(g.x, g.z) / 0.9), gx = g.x / l, gz = g.z / l;
    const ax = c * wide, az = -s * wide, bx = s * deep, bz = c * deep;
    return new Matrix4().set(ax, 0, bx, x, ax * gx + az * gz, tall, bx * gx + bz * gz, this.course.height(x, z) - 0.05 * tall, az, 0, bz, z, 0, 0, 0, 1);
  }

  private clumps(b: Bush): Matrix4[] {
    if (b.clumps) return b.clumps;
    const random = rng(b.seed), n = Math.max(3, Math.min(14, Math.round(0.36 * b.wide ** 1.75))), out: Matrix4[] = [];
    for (let i = 0; i < n; i++) {
      // Spread by the golden angle: tallest in the middle, lower and smaller out to the edge.
      const t = Math.sqrt((i + 0.3) / n), a = i * 2.4 + random() * 0.9 + b.seed, d = t * b.wide * 0.4, wide = Math.min(2.5, 1.15 + b.r * 0.55) * (0.85 + random() * 0.4), tall = b.lift * Math.min(b.r, 0.8 + b.r * 0.35) * (1.95 - 0.75 * t) * (0.8 + random() * 0.45);
      out.push(this.stand(b.x + Math.cos(a) * d, b.z + Math.sin(a) * d, wide, tall, wide * (0.85 + random() * 0.3), random() * 6.283));
    }
    return (b.clumps = out);
  }

  /** `reach` is how far off the smaller plants are drawn, which follows the graphics level. */
  update(eye: { x: number; z: number }, reach: number): void {
    if (!this.meshes.length || (this.drawn === reach && Math.hypot(eye.x - this.lastX, eye.z - this.lastZ) < 7)) return;
    this.drawn = reach; this.lastX = eye.x; this.lastZ = eye.z;
    const shown = this.meshes.map(() => 0), room = this.meshes[CLOSE].instanceMatrix.count, near = reach * (this.course.dunes || reach > 70 ? 0.42 : 0.24), mid = reach * 1.35;
    // Nearest first, so that what a bush hides is never worked out.
    const seen: { b: Bush; d: number }[] = []; for (const b of this.bushes) { const d = Math.hypot(b.x - eye.x, b.z - eye.z); if (d < 200 + b.r * 200) seen.push({ b, d }); }
    seen.sort((p, q) => p.d - q.d);
    for (const { b, d } of seen) {
      const own = b.gold ? this.shapes : 0, close = own + CLOSE;
      if (d < near && shown[close] < room - 14) { for (const c of this.clumps(b)) { this.meshes[close].setMatrixAt(shown[close], c); this.meshes[close].setColorAt(shown[close]++, b.tint); } continue; }
      // In WebGPU the change to the furthest shape is strewn over a stretch, always further out, so that no line of it runs across a hillside.
      const k = own + (d < (engine.gpu ? mid * (1 + 0.1 * ((b.seed % 97) / 97)) : mid) ? WHOLE : engine.gpu && d > FAINT ? DISTANT : FAR); this.meshes[k].setMatrixAt(shown[k], b.matrix); this.meshes[k].setColorAt(shown[k]++, b.tint);
    }
    this.meshes.forEach((m, i) => { m.count = shown[i]; m.visible = shown[i] > 0; send(m.instanceMatrix, shown[i]); send(m.instanceColor!, shown[i]); });
  }
  /** What the eye is on, which no bush in between may hide. */
  look(at: Vector3): void { this.focus.value.copy(at); }
}

/**
 * A mound a metre across and 0.6 high: a body of `round` by `rows` faces, then `cards` sprays of about `size` over it. Everything is lit
 * as one rounded mass, and darkens toward the ground.
 */
export function mound(random: () => number, round: number, rows: number, cards: number, size: number, bloom: number, sheet = DUNES): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], ao: number[] = [], index: number[] = [], out = new Vector3(), up = new Vector3(), side = new Vector3();
  // On the links the mass sits deeper under its shoots, or a low bush would look bald.
  const girth = sheet.round && cards > 10 ? 0.35 : 0.42, lump = Array.from({ length: (rows + 1) * round }, () => 0.84 + random() * 0.3), at = (i: number, k: number) => {
    const e = (k / rows) * Math.PI * 0.5, a = (i / round) * 6.2832, l = k === rows ? 1 : lump[k * round + (i % round)]; return [Math.cos(a) * Math.cos(e) * girth * l, Math.sin(e) * (girth + 0.05) * l - (k ? 0 : 0.12), Math.sin(a) * Math.cos(e) * girth * l] as const;
  };
  // The solid mass is one square of the picture, folded back and forth on its way round so that it has no seam, or laid over the bush from its top down.
  const left = sheet.body % sheet.across, foot = sheet.body < sheet.across ? 0.5 : 0, fold = round % 4 ? [0.012, 0.988] : [0.012, 0.5, 0.988, 0.5];
  for (let k = 0; k <= rows; k++) for (let i = 0; i <= round; i++) {
    const [x, y, z] = at(i, k); out.set(x, y * 0.8 + 0.12, z).normalize(); pos.push(x, y, z); nor.push(out.x, out.y, out.z); const turn = (i / round) * 6.2832, away = 0.49 * (1 - k / rows); if (sheet.round && !sheet.wrap) uv.push((left + 0.5 + Math.cos(turn) * away) / sheet.across, foot + (0.5 + Math.sin(turn) * away) / 2); else uv.push((left + fold[i % fold.length]) / sheet.across, foot + 0.012 + 0.47 * (k / rows)); ao.push(0.34 + 0.4 * (k / rows));
    if (k < rows && i < round) { const j = k * (round + 1) + i, u = j + round + 1; index.push(j, u, j + 1); if (k < rows - 1) index.push(j + 1, u, u + 1); }
  }
  for (let c = 0; c < cards; c++) {
    const e = Math.asin(Math.min(1, ((c + random()) / cards) * 0.98)), a = c * 2.39996 + random() * 0.7, r = 0.8 + random() * 0.2, s = size * (0.75 + random() * 0.5), low = Math.sin(e);
    out.set(Math.cos(a) * Math.cos(e), low, Math.sin(a) * Math.cos(e));
    // Shoots reach up and out. Every other card stands on the bush and makes its edge; the rest lie over its face like thatch, or the middle of it would look bare.
    if (c % 2) { up.copy(out).multiplyScalar(0.75).add(side.set((random() - 0.5) * 0.5, 0.55 + random() * 0.35, (random() - 0.5) * 0.5)).normalize(); side.set(random() - 0.5, (random() - 0.5) * 0.5, random() - 0.5).cross(up).normalize(); }
    else { up.set((random() - 0.5) * 0.7, 1, (random() - 0.5) * 0.7).addScaledVector(out, 0.35 - low).normalize(); side.copy(out).cross(up).normalize(); up.addScaledVector(out, 0.25 + random() * 0.3).normalize(); }
    const px = out.x * 0.47 * r - up.x * s * 0.52, py = Math.max(-0.02, low * 0.5 * r - up.y * s * 0.52), pz = out.z * 0.47 * r - up.z * s * 0.52, cell = random() < bloom ? sheet.flowers[(c >> 1) % sheet.flowers.length] : sheet.plain[random() < 0.5 ? 0 : 1], flip = random() < 0.5, j = pos.length / 3;
    for (let k = 0; k < 4; k++) {
      const [u, v] = corner(k, sheet), w = (u - 0.5) * s; pos.push(px + side.x * w + up.x * v * s, py + side.y * w + up.y * v * s, pz + side.z * w + up.z * v * s);
      const n = new Vector3(out.x + side.x * (u - 0.5) * 0.7, out.y * 0.8 + 0.3 + side.y * (u - 0.5) * 0.4, out.z + side.z * (u - 0.5) * 0.7).normalize(); nor.push(n.x, n.y, n.z);
      uv.push((cell % sheet.across + 0.006 + (flip ? 1 - u : u) * 0.988) / sheet.across, 1 - (Math.floor(cell / sheet.across) + 0.006 + (1 - v) * 0.988) / 2); ao.push(Math.min(1, (0.42 + 0.5 * low + 0.12 * random()) * (k > 1 ? 1.12 : rows > 3 ? 0.72 : 0.9)));
    }
    index.push(j, j + 1, j + 2, j, j + 2, j + 3);
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setAttribute('ao', new BufferAttribute(new Float32Array(ao), 1)); g.setIndex(index); return g;
}

/**
 * A thicket seen from afar, to the same measure as a mound: three crowns of different heights grown together, each of `sides` faces with `sprays`, standing out of its top, and dark where they
 * meet. A single dome turns into a ball there, however ragged its edge.
 */
export function crown(random: () => number, sides: number, sprays: number, sheet = DUNES): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], ao: number[] = [], index: number[] = [], out = new Vector3(), up = new Vector3(), side = new Vector3();
  const heads = [[0.06, 0.06, 0.28, 0.55], [-0.22, 0.08, 0.23, 0.43], [0.10, -0.22, 0.22, 0.35]], n = sides + 1, broad = 1 + 0.16 / sprays, left = sheet.body % sheet.across, foot = sheet.body < sheet.across ? 0.5 : 0;
  heads.forEach(([x, z, r, tall], h) => {
    // A wall, a shoulder and a tip. No spray is wider than the shoulder under it, or the bush would look like a parasol.
    const first = pos.length / 3, turn = h * 1.9;
    for (let k = 0; k < 2; k++) for (let i = 0; i <= sides; i++) {
      const a = turn + ((i % sides) / sides) * 6.2832, l = r * (k ? 0.88 : 1.08) * (0.86 + 0.28 * Math.abs(Math.sin((i % sides) * 2.3 + h + k))), y = k ? tall * 0.66 : -0.1; out.set(Math.cos(a) * 0.9 + x * 1.4, k ? 0.75 : 0.3, Math.sin(a) * 0.9 + z * 1.4).normalize();
      pos.push(x + Math.cos(a) * l, y, z + Math.sin(a) * l); nor.push(out.x, out.y, out.z); const away = k ? 0.26 : 0.49; if (sheet.round) uv.push((left + 0.5 + Math.cos(a) * away) / sheet.across, foot + (0.5 + Math.sin(a) * away) / 2); else uv.push((left + 0.02 + 0.96 * Math.abs(((i / sides + h * 0.37) % 1) * 2 - 1)) / sheet.across, foot + 0.012 + (k ? 0.33 : 0)); ao.push(k ? 0.66 : 0.22);
      if (i < sides) { if (k) { index.push(first + n + i, first + n * 2, first + n + 1 + i); continue; } const j = first + i, u = j + n; index.push(j, u, j + 1, j + 1, u, u + 1); }
    }
    pos.push(x, tall, z); nor.push(x * 0.5, 1, z * 0.5); uv.push((left + 0.5) / sheet.across, foot + (sheet.round ? 0.25 : 0.47)); ao.push(0.86);
    // One spray on top, and others round the shoulder, leaning out.
    for (let c = 0; c < sprays; c++) {
      const a = turn + c * 2.1 + random() * 0.8, lean = c ? 0.75 : 0.15, s = r * (1.2 + random() * 0.35), j = pos.length / 3; out.set(Math.cos(a) * lean, 1, Math.sin(a) * lean).normalize(); up.copy(out); side.set(-Math.sin(a), 0, Math.cos(a));
      const px = x + Math.cos(a) * r * lean * 0.55, pz = z + Math.sin(a) * r * lean * 0.55, py = tall * (c ? 0.36 : 0.5), cell = sheet === DUNES ? c % 2 : (sheet === GOLD ? sheet.flowers : sheet.plain)[(h + c) % 2];
      for (let k = 0; k < 4; k++) { const [u, v] = corner(k, sheet), w = (u - 0.5) * s, t = v * s * 0.82; pos.push(px + side.x * w + up.x * t, py + up.y * t, pz + side.z * w + up.z * t); nor.push(out.x * 0.7 + side.x * (u - 0.5) * 0.6, 0.75, out.z * 0.7 + side.z * (u - 0.5) * 0.6); uv.push((cell % sheet.across + 0.006 + u * 0.988) / sheet.across, (cell < sheet.across ? 0.5 : 0) + (0.006 + v * 0.988) / 2); ao.push(k > 1 ? 0.95 : 0.5); }
      index.push(j, j + 1, j + 2, j, j + 2, j + 3);
    }
  });
  // Fewer sprays make a narrower bush, and it has to stand as broad as the shape before it.
  for (let i = 0; i < pos.length; i += 3) { pos[i] *= broad; pos[i + 2] *= broad; }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setAttribute('ao', new BufferAttribute(new Float32Array(ao), 1)); g.setIndex(index); return g;
}

/** Also what the desert's brush is drawn with (scrub.ts). */
export function gorseMaterial(map: Texture, focus: { value: Vector3 }): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ map, side: DoubleSide, roughness: 0.85, alphaTest: 0.4, alphaToCoverage: true });
  m.onBeforeCompile = (s) => {
    s.uniforms.uFocus = focus;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float ao; varying float vAo;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAo = ao;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAo; uniform vec3 uFocus;')
      .replace('#include <map_fragment>', 'vec4 spray = texture2D(map, vMapUv, -0.5); diffuseColor *= vec4(spray.rgb * (0.3 + 0.95 * vAo), spray.a);')
      .replace('#include <alphatest_fragment>', /* glsl */`${coverage('vMapUv * vec2(textureSize(map, 0))', '3.0', '1.6')}
// Shoots thin out right in front of the lens, and wherever they would hide the golfer.
vec3 here = -vViewPosition, goal = (viewMatrix * vec4(uFocus, 1.0)).xyz; float broad = smoothstep(0.08, 0.32, abs(dot(normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))), normalize(vViewPosition)))); // a spray seen edge on would be a streak
float along = clamp(dot(here, goal) / max(dot(goal, goal), 0.01), 0.0, 1.0);
if (min(broad, min(smoothstep(0.5, 2.0, length(here)), smoothstep(0.55, 1.15, length(here - goal * along)))) < grit) discard;`)
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 0.4; material.specularF90 = 0.12;')
      .replace('#include <aomap_fragment>', /* glsl */`
reflectedLight.indirectDiffuse *= 0.4 + 0.75 * vAo;
#if NUM_DIR_LIGHTS > 0
float glow = pow(max(0.0, dot(normalize(vViewPosition), -directionalLights[0].direction)), 3.0);
reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 1.05, 0.5) * directLight.color * (0.04 + glow * 0.4) * vAo * RECIPROCAL_PI;
#endif`);
  };
  m.customProgramCacheKey = () => 'gorse'; return port(m, 'gorse', { map, focus });
}
