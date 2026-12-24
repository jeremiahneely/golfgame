import {
  BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry, DoubleSide, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, LatheGeometry, Matrix4, MeshStandardMaterial,
  SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { OUTLINE } from '../course/ascent';
import type { Course } from '../course/course';
import { rng } from '../physics/types';
import { port } from './port';

/** The launch field of Balloon Fiesta Park, from the Fiesta's operations manual: 35° 11.8' N, 106° 35.8' W, 5,073 feet up. */
export const PARK = { latitude: 35 + 11.8 / 60, longitude: -(106 + 35.8 / 60), elevation: 1546 };
/** Pilots stay at least 200 feet above Sandia Pueblo. Balloons over a course keep higher than that, clear of any golf shot. */
export const CLEARANCE = 95;

/** East and north of the course's origin, in metres. */
export interface Spot { east: number; north: number; up: number; full: number }
export interface Flight {
  /** Metres across the envelope. */
  size: number; period: number; offset: number;
  /** Middle of the loop, how far it reaches south and north of there, and how far the balloon strays east and west. */
  east: number; north: number; south: number; back: number; stray: number; low: number; high: number;
  /** Lifts off from the field and lands, rather than being aloft all the while. */
  lands: boolean;
}

/** Where the park lies from a course: metres east and north. */
export function parkFrom(c: { latitude: number; longitude: number }): { east: number; north: number } {
  return { east: (PARK.longitude - c.longitude) * 111320 * Math.cos((c.latitude * Math.PI) / 180), north: (PARK.latitude - c.latitude) * 110950 };
}

/**
 * A morning's flights. Most lift off from the park and ride the Albuquerque box: south on the cool air that drains down the valley, then up
 * into the wind that blows the other way, and back north. The last few drift over the land round the course, wherever that is.
 */
export function flights(c: { latitude: number; longitude: number }, count: number, random: () => number = rng(1972)): Flight[] {
  const park = parkFrom(c), near = Math.round(count * 0.15), away = Math.hypot(park.east, park.north), out: Flight[] = [];
  for (let i = 0; i < count; i++) {
    const size = 16 + 6 * random() ** 1.6, offset = random();
    if (i < near) {
      // Sooner on the park's side of the course than past it.
      const r = 320 + 2100 * random() ** 0.9, a = Math.atan2(park.north, park.east) + (random() - 0.5) * (random() < 0.7 ? 2.6 : 6.28), span = 250 + 500 * random();
      out.push({ size, offset, period: 1500 + 1100 * random(), east: Math.cos(a) * r, north: Math.sin(a) * r, south: span, back: span, stray: 60 + 160 * random(), low: CLEARANCE + 60 * random(), high: 230 + 330 * random(), lands: false });
    } else {
      // A third of the rest have crossed toward the course's side, as far as the air took them.
      const lean = random() < 0.34 ? Math.min(1500, away * 0.4) * random() * Math.sign(-park.east || 1) : 0;
      out.push({ size, offset, period: 2600 + 1700 * random(), east: park.east + (random() - 0.5) * 420, north: park.north + (random() - 0.5) * 900, south: 500 + 3600 * random() ** 1.4, back: 200 + 2600 * random() ** 1.5, stray: lean + (random() - 0.5) * 1300, low: 45 + 130 * random(), high: 260 + 560 * random(), lands: true });
    }
  }
  return out;
}

const smooth = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Where a balloon is, `seconds` into the day. `up` is above the ground there and `full` how far it is inflated. */
export function fly(f: Flight, seconds: number, out: Spot): Spot {
  const p = (((seconds / f.period + f.offset) % 1) + 1) % 1;
  if (!f.lands) {
    // Down one side of the box and back up the other, for ever.
    const a = p * 2 * Math.PI, side = Math.cos(a);
    out.north = f.north + f.south * Math.max(-1, Math.min(1, side * 1.25)); out.east = f.east + f.stray * Math.sin(a * 2 + f.offset * 6); out.up = f.low + (f.high - f.low) * smooth(-0.55, 0.55, -Math.sin(a)); out.full = 1; return out;
  }
  const south = smooth(0.06, 0.5, p), north = smooth(0.5, 0.95, p);
  out.full = smooth(0, 0.025, p) * (1 - smooth(0.985, 1, p));
  out.north = f.north - f.south * south + (f.south + f.back) * north; out.east = f.east + f.stray * smooth(0.08, 0.9, p);
  out.up = f.low * smooth(0.05, 0.16, p) + (f.high - f.low) * smooth(0.38, 0.6, p) - f.high * smooth(0.72, 0.97, p); return out;
}

/** Height of the land out past the course, read from the survey rings that draw it. */
export function landHeight(c: Course, land: ArrayLike<number>, x: number, z: number): number {
  const h = c.heights; if (x > h.minX && z > h.minZ && x < h.minX + (h.nx - 1) * h.cell && z < h.minZ + (h.nz - 1) * h.cell) return c.height(x, z);
  const { rings, spokes, r0, r1, x: cx, z: cz, scale } = c.data.horizon, r = Math.hypot(x - cx, z - cz);
  const i = Math.max(0, Math.min(rings - 1.001, (Math.log(r / r0) / Math.log(r1 / r0)) * (rings - 1))), j = ((Math.atan2(x - cx, cz - z) / (2 * Math.PI) + 1) % 1) * spokes, a = i | 0, b = j | 0, u = i - a, v = j - b;
  const at = (p: number, q: number) => land[p * spokes + (q % spokes)];
  return ((at(a, b) * (1 - v) + at(a, b + 1) * v) * (1 - u) + (at(a + 1, b) * (1 - v) + at(a + 1, b + 1) * v) * u) * scale;
}

/** Nylon colours, as sRGB. */
const DYES = ['#d3202b', '#f2c21b', '#1f4ea8', '#f4f1ea', '#ee6a1f', '#6a2a8c', '#148a4a', '#17191f', '#e2458c', '#27a5c9', '#8c1530', '#f7dc6a'];
const PATTERNS = 8;

/** What one balloon looks like: three colours, then its pattern, how many gores it is sewn from, a number of its own and which way it twists. */
export function livery(random: () => number): { dyes: Color[]; style: number[] } {
  const pick = () => new Color(DYES[(random() * DYES.length) | 0]), a = pick(); let b = pick(), c = pick();
  while (b.equals(a)) b = pick(); while (c.equals(a) || c.equals(b)) c = pick();
  // One in a while flies New Mexico's flag: a red sun on yellow.
  const flag = random() < 0.03, dyes = flag ? [new Color('#f6c419'), new Color('#c4202c'), new Color('#f6c419')] : [a, b, c];
  return { dyes, style: [flag ? PATTERNS : (random() * PATTERNS) | 0, 2 * Math.round(6 + random() * 6), random(), random() < 0.5 ? 1 : -1] };
}

/** Hot air balloons over the valley. Each kind of envelope is drawn in one go; far ones are plainer. */
export class Balloons {
  readonly group = new Group();
  private readonly flights: Flight[];
  private readonly near: InstancedMesh; private readonly far: InstancedMesh; private readonly shapes: InstancedMesh[];
  private readonly dyes: Color[][] = []; private readonly styles: number[][] = [];
  private readonly time = { value: 0 };
  private readonly spot: Spot = { east: 0, north: 0, up: 0, full: 1 };
  private readonly sin: number; private readonly cos: number;

  constructor(private readonly course: Course, private readonly land: ArrayLike<number>, sun: Vector3, count: number) {
    const random = rng(2026), h = (course.data.heading * Math.PI) / 180; this.sin = Math.sin(h); this.cos = Math.cos(h);
    this.flights = flights(course.data, count);
    for (let i = 0; i < count; i++) { const l = livery(random); this.dyes.push(l.dyes); this.styles.push(l.style); }
    const cloth = fabric(sun, this.time), mesh = (g: BufferGeometry) => {
      const m = new InstancedMesh(g, cloth, count); m.instanceMatrix.setUsage(DynamicDrawUsage); m.count = 0; m.frustumCulled = false;
      for (const [name, size] of [['aDyeA', 3], ['aDyeB', 3], ['aDyeC', 3], ['aStyle', 4]] as const) { const a = new InstancedBufferAttribute(new Float32Array(count * size), size); a.setUsage(DynamicDrawUsage); g.setAttribute(name, a); }
      this.group.add(m); return m;
    };
    this.near = mesh(envelope(48, 22, true)); this.far = mesh(envelope(14, 9, false));
    const painted = new MeshStandardMaterial({ vertexColors: true, roughness: 0.65, side: DoubleSide });
    this.shapes = [chile(), saguaro(), bee()].map((g) => { const m = new InstancedMesh(g, painted, 3); m.count = 0; m.instanceMatrix.setUsage(DynamicDrawUsage); m.frustumCulled = false; this.group.add(m); return m; });
  }

  update(eye: Vector3, time: number): void {
    this.time.value = time;
    // By the clock on the wall, so that friends on one course see the same balloons.
    const now = (Date.now() / 1000) % 1e6, s = this.spot; let n = 0, f = 0; const shown = [0, 0, 0];
    for (let i = 0; i < this.flights.length; i++) {
      const flight = this.flights[i]; fly(flight, now, s); if (s.full < 0.03) continue;
      const x = s.east * this.cos - s.north * this.sin, z = -(s.east * this.sin + s.north * this.cos), y = landHeight(this.course, this.land, x, z) + s.up;
      const special = i % 24 === 5 ? ((i / 24) | 0) : -1, wide = flight.size, turn = this.styles[i][2] * 6.28 + now * 0.004 * this.styles[i][3];
      M.makeRotationY(turn).scale(S.set(wide, wide * (0.15 + 0.85 * s.full), wide)).setPosition(x, y, z);
      if (special >= 0 && special < 9) { const m = this.shapes[special % 3]; if (shown[special % 3] < 3) { M.scale(S.setScalar(1.25)); m.setMatrixAt(shown[special % 3]++, M); } continue; }
      const close = Math.hypot(x - eye.x, y - eye.y, z - eye.z) < 1300, m = close ? this.near : this.far, k = close ? n++ : f++, g = m.geometry.attributes;
      m.setMatrixAt(k, M); const [a, b, c] = this.dyes[i], t = this.styles[i];
      (g.aDyeA as InstancedBufferAttribute).setXYZ(k, a.r, a.g, a.b); (g.aDyeB as InstancedBufferAttribute).setXYZ(k, b.r, b.g, b.b); (g.aDyeC as InstancedBufferAttribute).setXYZ(k, c.r, c.g, c.b); (g.aStyle as InstancedBufferAttribute).setXYZW(k, t[0], t[1], t[2], t[3]);
    }
    for (const [m, k] of [[this.near, n], [this.far, f], ...this.shapes.map((m, i) => [m, shown[i]] as const)] as const) {
      m.count = k; m.visible = k > 0; const all = m === this.near || m === this.far ? [m.instanceMatrix, ...['aDyeA', 'aDyeB', 'aDyeC', 'aStyle'].map((name) => m.geometry.attributes[name] as InstancedBufferAttribute)] : [m.instanceMatrix];
      for (const a of all) { a.clearUpdateRanges(); a.addUpdateRange(0, k * a.itemSize); a.needsUpdate = true; }
    }
  }
}
const M = new Matrix4(), S = new Vector3();

/** An envelope a metre across with its basket. A `full` one has lines, burner and people, which a `plain` one leaves out but for the skirt and flame. `aPart` is 0 for cloth, 1 for the basket and its lines, 2 for the flame, 3 for the skirt. */
export function envelope(round: number, rows: number, full: boolean, plain = false): BufferGeometry {
  const curve = new CatmullRomCurve3(OUTLINE.map(([r, y]) => new Vector3(r, y, 0))), parts: BufferGeometry[] = [];
  const add = (g: BufferGeometry, part: number) => { const p = g.index ? g.toNonIndexed() : g; p.deleteAttribute('uv'); p.setAttribute('aPart', new BufferAttribute(new Float32Array(p.attributes.position.count).fill(part), 1)); parts.push(p); };
  add(new LatheGeometry(curve.getPoints(rows).map((p) => new Vector2(Math.max(0, p.x), p.y)), round), 0);
  add(new BoxGeometry(0.085, 0.066, 0.07).translate(0, 0.033, 0), 1);
  if (full) {
    add(new CylinderGeometry(0.086, 0.062, 0.06, 16, 1, true).translate(0, 0.245, 0), 3);
    if (!plain) for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const from = new Vector3(x * 0.04, 0.06, z * 0.033), to = new Vector3(x * 0.058, 0.275, z * 0.058), long = from.distanceTo(to);
      const g = new CylinderGeometry(0.0016, 0.0016, long, 4, 1, true).translate(0, long / 2, 0), dir = to.sub(from).normalize(); g.applyMatrix4(new Matrix4().makeRotationAxis(new Vector3(dir.z, 0, -dir.x).normalize(), Math.acos(dir.y)).setPosition(from)); add(g, 1);
    }
    // Two or three heads show over the rim, and the burner hangs above them.
    if (!plain) for (const [x, z, y] of [[-0.018, 0.008, 0.088], [0.02, -0.01, 0.084], [0.004, 0.018, 0.08]]) add(new SphereGeometry(0.008, 8, 6).translate(x, y, z), 1);
    add(new BoxGeometry(0.03, 0.02, 0.016).translate(0, 0.145, 0), 1); add(new ConeGeometry(0.014, 0.17, 8, 1, true).translate(0, 0.24, 0), 2);
  }
  return mergeGeometries(parts);
}

/** The third colour's spare number holds two things: how much the cloth flutters, and how far it is ripped, in twentieths. */
export const packed = (flap: number, tear: number): number => Math.round(tear * 20) + flap * 0.9;
/**
 * Bends an envelope that is not standing full. `limp` is how wide it is, how flat it lies, how much it flutters and how far it is ripped, sent along with the three colours
 * because WebGPU takes no more than eight lists a shape. It lies along +y with the ground on its +x side. gpu/things.ts has the same in WGSL.
 */
const LIMP = /* glsl */`
varying float vTear; uniform float uBurn;
vec3 slack(vec3 p, float own, vec4 limp) {
  float r = length(p.xz), up = smoothstep(0.27, 0.45, p.y), a = atan(p.z, p.x), thin = 1.0 - limp.x;
  // Loose cloth hangs in folds from the crown to the mouth.
  float folds = sin(a * 9.0 + own * 20.0) * 0.5 + sin(a * 5.0 - p.y * 7.0 + own * 9.0) * 0.5; p.xz *= mix(1.0, limp.x * (1.0 + 0.55 * thin * folds), up);
  float t = uBurn * 7.0 + own * 30.0, blow = limp.z * smoothstep(0.3, 1.3, p.y); p.xz += blow * 0.05 * vec2(sin(t + p.y * 9.0 + a), cos(t * 0.83 + p.y * 11.0 - a)); p.y += blow * 0.03 * sin(t * 1.3 + a * 3.0);
  // Flat on the ground, with a few bubbles of air left in it.
  float wide = r * limp.x, lump = 0.10 + 0.09 * sin(p.y * 13.0 + own * 40.0) * sin(p.z * 15.0 + own * 11.0); p.x = mix(p.x, 0.045 - (wide - p.x) * lump, limp.y * up); p.z *= 1.0 + 0.55 * limp.y * up * thin;
  return p;
}`;

/** Sewn nylon that the sun shines through, cut and coloured by each balloon's own pattern. With `limp`, it can also hang loose, lie on the ground and rip. */
export function fabric(sun: Vector3, time: { value: number }, limp = false): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: 0.6, side: DoubleSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uSunward: { value: sun }, uBurn: time });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aPart; attribute vec3 aDyeA, aDyeB, aDyeC; attribute vec4 aStyle;\nvarying vec3 vBag, vDyeA, vDyeB, vDyeC, vOut; varying float vPart; flat varying vec4 vStyle;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBag = position; vDyeA = aDyeA; vDyeB = aDyeB; vDyeC = aDyeC; vPart = aPart; vStyle = aStyle; vOut = mat3(instanceMatrix) * normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
uniform vec3 uSunward; uniform float uBurn; varying vec3 vBag, vDyeA, vDyeB, vDyeC, vOut; varying float vPart; flat varying vec4 vStyle;
vec3 bagPick(float i) { i = mod(floor(i + 0.01), 3.0); return i < 0.5 ? vDyeA : i < 1.5 ? vDyeB : vDyeC; }
/** The colour of the cloth: \`a\` counts gores round the envelope and \`v\` runs from the mouth to the crown. */
vec3 bagColor(float a, float v) {
  float k = vStyle.x, n = vStyle.y, g = floor(a), zig = abs(fract(a * 0.5) - 0.5) * 2.0;
  if (k < 0.5) return bagPick(g);
  if (k < 1.5) return bagPick(v * 9.0);
  if (k < 2.5) return bagPick(a + v * n * 0.55 * vStyle.w);
  if (k < 3.5) return bagPick(v * 10.0 + zig * 1.6);
  if (k < 4.5) return mod(g + floor(v * 13.0), 2.0) < 0.5 ? vDyeA : vDyeB;
  if (k < 5.5) return v > 0.44 && v < 0.62 ? bagPick(1.0 + mod(floor(a), 2.0)) : vDyeA;
  if (k < 6.5) { float d = abs(v - 0.55) * 4.4 + zig * 0.9; return d < 0.75 ? vDyeC : d < 1.35 ? vDyeB : vDyeA; }
  if (k < 7.5) return v < 0.3 + zig * 0.1 ? vDyeB : v < 0.42 + zig * 0.1 ? vDyeC : mod(g, 4.0) < 1.0 ? vDyeC : vDyeA;
  // The Zia sun, once on each side: a ring with four rays each way.
  vec2 p = vec2((abs(fract(a / n * 2.0) - 0.5)) * 1.57, abs(v - 0.56) * 1.18); float ring = abs(length(p) - 0.115), rays = 0.0;
  vec2 q = p.x > p.y ? p.xy : p.yx; for (int i = 0; i < 2; i++) { float at_ = i == 0 ? 0.017 : 0.052; rays = max(rays, step(abs(q.y - at_), 0.0095) * step(0.14, q.x) * step(q.x, i == 0 ? 0.31 : 0.265)); }
  return mix(vDyeA, vDyeB, max(rays, step(ring, 0.017)));
}`)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
float gores = vStyle.y, spin = atan(vBag.z, vBag.x) / 6.2831853 + 0.5, around = spin * gores, high = clamp((vBag.y - 0.27) / 1.1, 0.0, 1.0);
bool cloth = vPart < 0.5;
if (cloth) {
  // Far off, one pixel covers several gores, so it takes their mean.
  float blur = length(fwidth(vBag)) * max(gores / max(6.2831853 * length(vBag.xz), 0.4), 11.0);
  vec3 mean = vStyle.x > 7.5 || (vStyle.x > 4.5 && vStyle.x < 5.5) ? vDyeA : vDyeA * 0.76 + vDyeB * 0.24;
  vec3 dye = blur > 2.2 ? mean : mix(0.25 * (bagColor(around, high) + bagColor(around + dFdx(vBag.y) , high + 0.5 * dFdx(vBag.y)) + bagColor(around, high + 0.45 * dFdy(vBag.y)) + bagColor(around, high - 0.45 * dFdy(vBag.y))), mean, smoothstep(1.0, 2.2, blur));
  if (high > 0.975) dye = vDyeC;
  // Tapes run up every seam.
  float seam = abs(fract(around) - 0.5); dye *= 1.0 - 0.22 * smoothstep(0.44, 0.49, seam) * (1.0 - smoothstep(0.1, 0.4, blur));
  diffuseColor.rgb = dye * 0.62;
} else if (vPart < 1.5) diffuseColor.rgb = vBag.y < 0.067 ? mix(vec3(0.20, 0.115, 0.052), vec3(0.055, 0.03, 0.018), step(0.8, fract(vBag.y * 90.0)) + step(0.056, vBag.y)) : vec3(0.07, 0.06, 0.055);
else if (vPart > 2.5) diffuseColor.rgb = vDyeC * 0.5;`)
      // Each gore bellies out between its tapes.
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
if (cloth) { vec3 way = normalize(cross(vec3(0.0, 1.0, 0.0), vOut) + 1e-5); normal = normalize(normal + mat3(viewMatrix) * way * (fract(around) - 0.5) * -0.55 * (1.0 - smoothstep(0.1, 0.5, blurOf)) * (gl_FrontFacing ? 1.0 : -1.0)); }`)
      .replace('#include <emissivemap_fragment>', /* glsl */`#include <emissivemap_fragment>
// Sunlight comes through the cloth, and more through the crown than the thicker mouth.
if (cloth) totalEmissiveRadiance += diffuseColor.rgb * (0.10 + 0.95 * max(0.0, -dot(normalize(vOut), uSunward)));
float burn = step(0.72, sin(uBurn * 0.42 + vStyle.z * 40.0)) * step(-0.4, sin(uBurn * 1.9 + vStyle.z * 9.0));
if (cloth) totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.72, 0.4) * burn * 0.7 * (1.0 - smoothstep(0.0, 0.55, high));
if (vPart > 1.5 && vPart < 2.5) { if (burn < 0.5) discard; totalEmissiveRadiance += vec3(5.0, 2.6, 1.0); }`)
      .replace('float gores = vStyle.y', 'float blurOf = length(fwidth(vBag)) * vStyle.y;\nfloat gores = vStyle.y');
    if (!limp) return;
    s.vertexShader = s.vertexShader.replace('attribute vec3 aDyeA', 'attribute vec4 aDyeA').replace('varying vec3 vBag', `${LIMP}\nvarying vec3 vBag`)
      .replace('#include <beginnormal_vertex>', /* glsl */`vec4 limp = vec4(aDyeA.w, aDyeB.w, fract(aDyeC.w) / 0.9, floor(aDyeC.w + 0.001) / 20.0); vec3 bagAt = position, objectNormal = normal; vTear = limp.w;
if (aPart < 0.5 && (limp.x < 0.999 || limp.y > 0.0 || limp.z > 0.0)) {
  // The cloth's new slope, from two spots beside this one.
  vec3 side = normalize(vec3(-normal.z, 0.0, normal.x) + vec3(1e-4, 0.0, 0.0)), rise = cross(normal, side); bagAt = slack(position, aStyle.z, limp);
  vec3 bent = cross(slack(position + rise * 0.02, aStyle.z, limp) - bagAt, slack(position + side * 0.02, aStyle.z, limp) - bagAt); if (dot(bent, bent) > 1e-12) objectNormal = -normalize(bent);
}`)
      .replace('#include <begin_vertex>', 'vec3 transformed = bagAt;').replace('vOut = mat3(instanceMatrix) * normal;', 'vOut = mat3(instanceMatrix) * objectNormal;').replace('vDyeA = aDyeA; vDyeB = aDyeB; vDyeC = aDyeC;', 'vDyeA = aDyeA.rgb; vDyeB = aDyeB.rgb; vDyeC = aDyeC.rgb;');
    s.fragmentShader = s.fragmentShader.replace('varying vec3 vBag', 'varying float vTear; varying vec3 vBag')
      // Ripped along a seam or two, from near the crown down.
      .replace('if (cloth) {', `if (cloth && vTear > 0.0) { float rip = abs(fract(spin * 2.0 + vStyle.z) - 0.5) + 0.012 * sin(high * 70.0) + 0.02 * sin(high * 23.0); if (rip < 0.11 * vTear * smoothstep(0.2, 0.55, high) * smoothstep(1.0, 0.9, high)) discard; }\nif (vPart > 1.5 && vPart < 2.5 && vTear > 0.0) discard;\nif (cloth) {`);
  };
  m.customProgramCacheKey = () => (limp ? 'balloon-limp' : 'balloon'); return port(m, 'balloon', { sun, time, limp });
}

// ------------------------------------------------------------------ special shapes, each about a metre and a half tall over its basket

function paint(g: BufferGeometry, colour: string | ((x: number, y: number, z: number) => string)): BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g, p = out.attributes.position, col = new Float32Array(p.count * 3), c = new Color(); out.deleteAttribute('uv');
  for (let i = 0; i < p.count; i += 3) {
    c.set(typeof colour === 'string' ? colour : colour((p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3)); for (let k = 0; k < 3; k++) c.toArray(col, (i + k) * 3);
  }
  out.setAttribute('color', new BufferAttribute(col, 3)); return out;
}
const basket = () => [paint(new BoxGeometry(0.085, 0.066, 0.07).translate(0, 0.033, 0), '#6b4a2c'), ...[[-1, -1], [1, 1], [1, -1], [-1, 1]].map(([x, z]) => paint(new CylinderGeometry(0.002, 0.002, 0.24, 4, 1, true).translate(x * 0.045, 0.17, z * 0.04), '#3a3028'))];
/** New Mexico's red chile, stem up. */
function chile(): BufferGeometry {
  const path = new CatmullRomCurve3([[0.02, 0.26], [0.03, 0.5], [0.0, 0.8], [-0.03, 1.12], [0, 1.42]].map(([x, y]) => new Vector3(x, y, 0))), g = new TubeGeometry(path, 30, 1, 20, false), p = g.attributes.position as BufferAttribute, at = new Vector3();
  for (let i = 0; i < p.count; i++) { const u = Math.floor(i / 21) / 30, c = path.getPoint(u); at.fromBufferAttribute(p, i).sub(c).multiplyScalar(0.07 + 0.27 * Math.sin(Math.min(1, u * 1.08) * 1.75) ** 0.9 * (u > 0.93 ? Math.sqrt(Math.max(0, (1.0001 - u) / 0.07)) : 1)).add(c); p.setXYZ(i, at.x, at.y, at.z); }
  g.computeVertexNormals();
  const stem = new TubeGeometry(new CatmullRomCurve3([[0, 1.42], [0.02, 1.55], [0.1, 1.64], [0.2, 1.66]].map(([x, y]) => new Vector3(x, y, 0))), 10, 0.035, 8, true);
  return mergeGeometries([paint(g, '#c81a1c'), paint(new SphereGeometry(0.23, 20, 8, 0, 6.2832, 0, 1.3).scale(1, 0.5, 1).translate(0, 1.36, 0), '#3f7d2c'), paint(stem, '#356b26'), ...basket()]);
}
function saguaro(): BufferGeometry {
  const green = '#2f8f45', limb = (x: number, y: number, z: number, r: number, long: number) => paint(new CapsuleGeometry(r, long, 8, 18).translate(x, y, z), (px, _y, pz) => (Math.floor(((Math.atan2(pz - z, px - x) + 3.1416) / 6.2832) * 18) % 2 ? green : '#3faa57'));
  const arm = (s: number, y: number) => [paint(new TorusGeometry(0.2, 0.085, 10, 12, Math.PI / 2).rotateZ(-Math.PI / 2).scale(s, 1, 1).translate(s * 0.2, y + 0.2, 0), green), limb(s * 0.4, y + 0.36, 0, 0.095, 0.26)];
  return mergeGeometries([limb(0, 0.92, 0, 0.21, 0.86), ...arm(-1, 0.62), ...arm(1, 0.78), ...[0, 1, 2, 3, 4].map((i) => paint(new SphereGeometry(0.06, 8, 6).translate(Math.cos(i * 1.257) * 0.1, 1.56, Math.sin(i * 1.257) * 0.1), i % 2 ? '#f7e6ef' : '#e2458c')), ...basket()]);
}
function bee(): BufferGeometry {
  const body = paint(new SphereGeometry(0.42, 24, 20).scale(1, 1.18, 1).translate(0, 0.76, 0), (_x, y) => (Math.floor(y * 7.2) % 2 ? '#f4bf1a' : '#1a1a1e'));
  const eyes = [-1, 1].flatMap((s) => [paint(new SphereGeometry(0.095, 12, 10).translate(s * 0.13, 1.36, 0.26), '#fbfbf7'), paint(new SphereGeometry(0.045, 8, 8).translate(s * 0.12, 1.36, 0.34), '#15151a'), paint(new SphereGeometry(0.05, 8, 6).translate(s * 0.17, 1.72, 0.05), '#1a1a1e'), paint(new CylinderGeometry(0.014, 0.014, 0.2, 6).translate(s * 0.15, 1.6, 0.03), '#1a1a1e'), paint(new SphereGeometry(0.26, 14, 10).scale(1, 0.62, 0.16).rotateZ(s * 0.5).translate(s * 0.52, 1.02, -0.16), '#dfeaf2')]);
  return mergeGeometries([body, paint(new SphereGeometry(0.29, 20, 16).translate(0, 1.33, 0), '#f4bf1a'), ...eyes, ...basket()]);
}
