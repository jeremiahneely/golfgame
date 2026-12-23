import {
  ClampToEdgeWrapping, DataArrayTexture, DataTexture, DataUtils, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, NoColorSpace, RGBAFormat,
  Color, RedFormat, RepeatWrapping, UnsignedByteType, Vector2, Vector4, type IUniform, type Texture, type Vector3,
} from 'three';
import type { Course } from '../course/course';
import { TREE_SPECS } from '../course/treeSpecs';
import { smoothstep } from '../course/shapes';
import type { Assets } from './assets';
import { MARKS_GLSL } from './marks';

/** Height in metres of the tallest prairie grass the shaders can be told of. */
export const TALL = 1.6;

/** Shared by the terrain and the grass blades, so blades grow out of matching turf. */
export const GROUND_GLSL = /* glsl */`
uniform sampler2D uFieldA, uNoise;
// Layer 0: tee, dry grass, needles, tree shade. Layer 1: desert, path, tarmac, height of prairie grass.
uniform highp sampler2DArray uFieldB;
uniform vec4 uArea;
// 1 on a links or among dunes: paler sand, and fescue in place of prairie.
uniform float uLinks;
// 1 where the long grass is golden fescue.
uniform float uFescue;
// 1 among oak woods, where bare ground is brown clay and sandstone.
uniform float uForest;
// 1 on a rocky ocean coast, where the last channel of the second layer says how far bare ground is rock.
uniform float uShore;
vec2 fieldUv(vec2 p) { return (p - uArea.xy) * uArea.zw; }
struct Turf { vec3 color; vec2 nap; float green, short_, sand, dry, duff, tee, waste, path, tarmac, prairie, rock; };
vec3 lin(float r, float g, float b) { return pow(vec3(r, g, b) / 255.0, vec3(2.2)); }
// Prairie: metres at full scale, how far gusts have travelled with where the tufts end, and the wind's direction and strength.
const float PRAIRIE_TALL = ${TALL.toFixed(2)}; uniform vec4 uGust, uWind;
/** Drifts of straw, rust and olive, greener where the grass is lush. n1, n2 and n3 are the noise of turfAt. */
vec3 prairieColor(float deep, vec4 n1, vec4 n2, vec4 n3) {
  vec3 c = mix(lin(104., 116., 56.), lin(164., 146., 88.), smoothstep(0.34, 0.66, n1.r * 0.45 + n2.b * 0.55));
  c = mix(c, lin(146., 98., 66.), smoothstep(0.5, 0.74, n2.r * 0.6 + n1.a * 0.4) * 0.6);
  c = mix(c, lin(88., 106., 52.), smoothstep(0.75, 1.15, deep + (n2.g - 0.5) * 0.3) * 0.65);
  c = mix(c, mix(lin(126., 128., 70.), lin(186., 170., 116.), smoothstep(0.3, 0.7, n1.r * 0.4 + n2.b * 0.6)), uLinks * 0.8);
  c = mix(c, lin(74., 80., 42.), uLinks * 0.8 * smoothstep(0.72, 1.0, deep));  // under gorse
  // Wispy golden fescue: tan and straw, with a little olive low down and russet seed heads in drifts.
  c = mix(c, mix(mix(lin(150., 138., 82.), lin(204., 178., 112.), smoothstep(0.3, 0.7, n1.r * 0.45 + n2.b * 0.55)), lin(168., 126., 78.), smoothstep(0.55, 0.78, n2.r * 0.6 + n1.a * 0.4) * 0.55), uFescue);
  // Dunes have both: pale grey-green marram where the grass is deeper, and gorse where it is deepest.
  float dune = uLinks * uFescue;
  c = mix(c, lin(158., 108., 72.), dune * 0.5 * smoothstep(0.46, 0.7, n1.g * 0.55 + n2.a * 0.45));
  c = mix(c, mix(lin(118., 126., 82.), lin(190., 184., 136.), smoothstep(0.3, 0.7, n1.r * 0.35 + n2.b * 0.65)), dune * smoothstep(0.36, 0.58, deep) * 0.85);
  c = mix(c, mix(lin(40., 54., 28.), lin(66., 80., 42.), n2.g), dune * smoothstep(0.82, 1.02, deep)); c *= 1.0 - 0.10 * dune;
  return c * (0.82 + 0.36 * n3.r);
}
Turf turfAt(vec2 p) {
  vec2 uv = fieldUv(p);
  vec4 a = texture2D(uFieldA, uv), b = texture(uFieldB, vec3(uv, 0.0)), g = texture(uFieldB, vec3(uv, 1.0));
  vec4 n1 = texture2D(uNoise, p / 61.0), n2 = texture2D(uNoise, p / 11.3 + 0.37), n3 = texture2D(uNoise, p / 1.9);
  float wob = (n3.r - 0.5) * 0.35;
  Turf t;
  t.green = smoothstep(-0.05, 0.05, a.r + wob * 0.25);
  float fringe = smoothstep(-0.05, 0.05, a.r + 1.4 + wob * 0.5);
  float fair = smoothstep(-0.12, 0.12, a.g + wob);
  t.tee = smoothstep(-0.05, 0.05, (b.r - 0.5) * 8.0 + wob * 0.3);
  t.sand = smoothstep(-0.03, 0.05, a.b + wob * 0.45);
  t.duff = b.b * smoothstep(0.25, 0.6, n2.g * 0.6 + n3.g * 0.4 + b.b * 0.35);
  t.dry = clamp(b.g * 1.25 + (n2.b - 0.5) * 0.5 * step(0.05, b.g), 0.0, 1.0);
  // Desert breaks into the turf in ragged tongues, and paths have crumbling edges.
  t.waste = smoothstep(0.38, 0.62, g.r + (n2.r - 0.5) * 0.5 + (n3.g - 0.5) * 0.35);
  t.path = smoothstep(-0.03, 0.05, (g.g - 0.5) * 6.0 + wob * 0.35); t.tarmac = g.b;
  float macro = (n1.r - 0.5) * 0.8 + (n2.r - 0.5) * 0.6 + (n3.b - 0.5) * 0.35;

  vec3 rough = mix(lin(58., 79., 36.), lin(98., 110., 54.), clamp(0.40 + macro * 1.1, 0.0, 1.0));
  rough *= 0.78 + 0.44 * n3.r;
  rough = mix(rough, lin(142., 130., 78.), smoothstep(0.56, 0.85, n2.a * 0.6 + n1.g * 0.45) * 0.5);
  float stripe = smoothstep(-0.12, 0.12, sin(p.x * 3.14159 / 2.6 + (n1.b - 0.5) * 1.2));
  // Mowers lay the grass over, one way then the other, so a stripe is mostly a difference in how it catches the light.
  float weave = sin(dot(p, vec2(0.819, 0.574)) * 3.14159 / 2.6 + (n1.a - 0.5) * 1.2);
  vec3 fairway = mix(lin(68., 90., 42.), lin(88., 109., 53.), 0.12 * stripe + 0.4 + macro * 0.75);
  // Fescue on sand is thinner, drier and mown any way that suits, so stripes hardly show.
  fairway = mix(fairway, mix(lin(92., 103., 52.), lin(133., 130., 76.), smoothstep(0.35, 0.7, n1.r * 0.4 + n2.b * 0.35 + n3.g * 0.25)), uLinks * 0.62);
  float cutA = smoothstep(-0.2, 0.2, sin((p.x * 0.8 + p.y * 0.6) * 3.14159 / 0.62));
  float cutB = smoothstep(-0.2, 0.2, sin((p.x * 0.6 - p.y * 0.8) * 3.14159 / 0.62));
  vec3 green = mix(lin(82., 107., 56.), lin(99., 123., 68.), 0.35 + 0.12 * cutA + 0.12 * cutB + macro * 0.6);
  vec3 collar = lin(69., 91., 43.) * (1.0 + macro * 0.25);
  vec3 teeC = mix(lin(72., 95., 45.), lin(90., 113., 57.), 0.4 + 0.12 * cutA + macro * 0.6);

  // On the Oregon dunes tees, fairways and greens are all one dry fescue, olive going to gold, and the rough about them is tawny.
  float dune = uLinks * uFescue, parch = smoothstep(0.32, 0.72, n1.r * 0.35 + n2.b * 0.4 + n3.g * 0.25);
  if (dune > 0.5) {
    fairway = mix(fairway, mix(lin(104., 110., 48.), lin(150., 140., 74.), parch), 0.72);
    green = mix(green, mix(lin(108., 119., 54.), lin(136., 136., 70.), parch), 0.68); collar = mix(collar, fairway, 0.75); teeC = mix(teeC, fairway, 0.75);
    rough = mix(rough, mix(lin(106., 108., 52.), lin(160., 140., 86.), smoothstep(0.3, 0.7, n1.g * 0.35 + n2.r * 0.4 + n3.b * 0.25)), 0.72) * (0.88 + 0.24 * n3.r);
  }

  t.short_ = max(max(fair, fringe), t.tee);
  t.path *= 1.0 - max(max(t.short_ * (1.0 - t.tarmac * uLinks), t.green), t.sand); t.waste *= 1.0 - max(max(t.short_, t.green), t.path);
  t.dry *= (1.0 - max(t.short_, t.green)) * (1.0 - t.waste) * (1.0 - t.path);
  vec3 c = mix(rough, lin(176., 158., 112.) * (0.85 + 0.4 * n2.b), t.dry);
  c = mix(c, fairway, fair);
  c = mix(c, collar, fringe);
  c = mix(c, teeC, t.tee);
  c = mix(c, green, t.green);
  t.duff *= 1.0 - max(t.short_, t.green);
  vec3 dirt = mix(lin(176., 150., 118.), lin(203., 178., 144.), clamp(0.5 + macro * 1.3, 0.0, 1.0));
  dirt = mix(dirt, mix(lin(112., 90., 66.), lin(160., 134., 102.), clamp(0.5 + macro * 1.5, 0.0, 1.0)), uForest);
  c = mix(c, mix(dirt, mix(lin(206., 190., 154.), lin(222., 208., 176.), n2.r), uLinks), t.waste);
  if (uShore > 0.5) {
    // Pale granite sand, and tawny rock mottled with darker seams.
    vec3 stone = mix(lin(70., 62., 50.), lin(122., 108., 86.), smoothstep(0.3, 0.72, n2.g * 0.55 + n3.b * 0.45)) * (0.82 + 0.36 * n1.r);
    stone = mix(stone, lin(120., 116., 68.), smoothstep(0.62, 0.8, n2.b) * 0.45);
    c = mix(c, mix(mix(lin(146., 135., 114.), lin(176., 164., 140.), n2.r), stone, smoothstep(0.2, 0.52, t.rock + (n3.r - 0.5) * 0.4)), t.waste);
  }
  // Paths are concrete, except the tracks of sand and earth that run through fescue.
  c = mix(c, mix(mix(lin(168., 158., 142.), lin(178., 156., 116.), uFescue) * (0.94 + 0.12 * n3.r), lin(92., 91., 92.) * (0.92 + 0.16 * n3.r), t.tarmac), t.path);
  t.duff *= 1.0 - max(t.path, t.waste * 0.6);
  t.nap = vec2(0.0, 1.0) * (stripe * 2.0 - 1.0) * 0.8 + vec2(0.574, -0.819) * smoothstep(-0.15, 0.15, weave) * 0.45;
  t.nap = mix(t.nap * fair, vec2(-0.6, 0.8) * (cutA * 2.0 - 1.0) * 0.75, t.tee);
  t.nap = mix(t.nap, vec2(-0.6, 0.8) * (cutA * 2.0 - 1.0) * 0.45 + vec2(0.8, 0.6) * (cutB * 2.0 - 1.0) * 0.45, t.green) * (1.0 - t.sand);
  t.nap *= 1.0 - 0.6 * uLinks - 0.25 * dune;
  t.rock = g.a * uShore;
  float deep = g.a * PRAIRIE_TALL * (1.0 - uShore); t.prairie = smoothstep(0.1, 0.32, deep + wob * 0.22) * step(0.004, deep);
  if (t.prairie > 0.0) c = mix(c, prairieColor(deep, n1, n2, n3), t.prairie);
  t.color = c;
  return t;
}
/** Brightness of mown grass seen along toEye: pale where the blades lean away from the viewer and show their backs, dark where they point at them. */
float napLight(vec2 nap, vec3 toEye) { float low = 1.0 - toEye.y; return 1.0 - dot(nap, normalize(toEye.xz + 1e-4)) * (0.10 + 0.20 * low * low); }`;

export interface GroundUniforms { [name: string]: IUniform }

/** Uploads the course's distance fields and heights for shaders to read. */
export function groundUniforms(course: Course, sun: Vector3): GroundUniforms {
  const h = course.heights, n = h.nx * h.nz;
  const f = course.fields, map = (data: Uint16Array<ArrayBuffer>, type: typeof HalfFloatType): DataTexture => {
    const t = new DataTexture(data, h.nx, h.nz, RGBAFormat, type);
    t.minFilter = t.magFilter = LinearFilter; t.wrapS = t.wrapT = ClampToEdgeWrapping; t.needsUpdate = true;
    return t;
  };
  const shapes = new Uint16Array(n * 4);
  [f.green, f.fairway, f.sand, f.water].forEach((g, c) => { for (let i = 0; i < n; i++) shapes[i * 4 + c] = DataUtils.toHalfFloat(g.get(i)); });
  // Tee distance to four metres either side, dry grass, needles, and tree shade for ground too far off for the shadow map.
  const cover = new Uint8Array(n * 8), shade = distantShade(course, sun);
  for (let i = 0; i < n; i++) {
    cover[i * 4] = Math.max(0, Math.min(255, (f.tee.get(i) / 8 + 0.5) * 255)); cover[i * 4 + 1] = f.dry.get(i) * 255; cover[i * 4 + 2] = f.duff.get(i) * 255; cover[i * 4 + 3] = shade[i];
    const k = (n + i) * 4; cover[k] = f.waste.get(i) * 255; cover[k + 1] = Math.max(0, Math.min(255, (f.path.get(i) / 6 + 0.5) * 255)); cover[k + 2] = f.tarmac.get(i) * 255; if (course.prairie) cover[k + 3] = Math.min(255, (course.prairie.get(i) / TALL) * 255);
  }
  if (course.rock) for (let i = 0; i < n; i++) cover[(n + i) * 4 + 3] = Math.min(255, course.rock.get(i) * 255);
  const layers = new DataArrayTexture(cover, h.nx, h.nz, 2); layers.minFilter = layers.magFilter = LinearFilter; layers.needsUpdate = true;
  const half = new Uint16Array(n);
  for (let i = 0; i < n; i++) half[i] = DataUtils.toHalfFloat(h.data[i]);
  const heightMap = new DataTexture(half, h.nx, h.nz, RedFormat, HalfFloatType);
  heightMap.minFilter = heightMap.magFilter = LinearFilter; heightMap.needsUpdate = true;
  const sx = 1 / (h.nx * h.cell), sz = 1 / (h.nz * h.cell);
  return {
    uFieldA: { value: map(shapes, HalfFloatType) },
    uFieldB: { value: layers },
    uHeight: { value: heightMap },
    uNoise: { value: noiseTexture() },
    uArea: { value: new Vector4(h.minX - h.cell / 2, h.minZ - h.cell / 2, sx, sz) },
    uPin: { value: new Vector2(course.pin.x, course.pin.z) },
    uPlain: { value: 0 }, uLinks: { value: course.links || course.dunes ? 1 : 0 }, uForest: { value: course.data.look?.forest ? 1 : course.data.look?.pinon ? 0.7 : 0 }, uRevet: { value: course.data.look?.revetted ? 1 : 0 }, uFescue: { value: course.data.look?.fescue ? 1 : 0 }, uShore: { value: course.shore ? 1 : 0 }, uTide: { value: course.data.sea ?? -1e3 },
    uGust: { value: new Vector4(0, 0, 0, 100) }, uWind: { value: new Vector4(1, 0, 0, 0) },
  };
}

/** Soft shadows of every tree crown laid along the ground, 255 where the sun is hidden. */
function distantShade(course: Course, sun: Vector3): Uint8Array {
  const h = course.heights, out = new Uint8Array(h.nx * h.nz), flat = Math.hypot(sun.x, sun.z), cot = flat / sun.y, ax = -sun.x / flat, az = -sun.z / flat;
  for (const t of course.trees) {
    const s = TREE_SPECS[t.variant], r = s.canopyRadius * t.scale * t.spread, low = s.canopyBottom * t.scale, high = s.height * t.scale;
    const at = ((low + high) / 2) * cot, long = Math.hypot(r, ((high - low) / 2) * cot), off = (s.lean ?? 0) * t.scale * t.spread, cx = t.x + Math.cos(t.rotation) * off + ax * at, cz = t.z - Math.sin(t.rotation) * off + az * at, reach = long * 1.15;
    const x0 = Math.max(0, Math.floor((cx - reach - h.minX) / h.cell)), x1 = Math.min(h.nx - 1, Math.ceil((cx + reach - h.minX) / h.cell));
    const z0 = Math.max(0, Math.floor((cz - reach - h.minZ) / h.cell)), z1 = Math.min(h.nz - 1, Math.ceil((cz + reach - h.minZ) / h.cell));
    for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
      const dx = h.minX + ix * h.cell - cx, dz = h.minZ + iz * h.cell - cz, q = Math.hypot((dx * ax + dz * az) / long, (dx * az - dz * ax) / r), i = iz * h.nx + ix;
      const dark = 225 * smoothstep(1.12, 0.62, q); if (dark > out[i]) out[i] = dark;
    }
  }
  return out;
}

/** Four independent channels of tileable fractal noise. */
function noiseTexture(size = 256): DataTexture {
  const out = new Uint8Array(size * size * 4);
  let seed = 9;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (let c = 0; c < 4; c++) {
    const acc = new Float32Array(size * size);
    for (let cells = 4, amp = 1; cells <= 128; cells *= 2, amp *= 0.56) {
      const lattice = Float32Array.from({ length: cells * cells }, random), k = cells / size;
      for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
        const gx = x * k, gy = y * k, ix = gx | 0, iy = gy | 0, fx = gx - ix, fy = gy - iy;
        const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), jx = (ix + 1) % cells, jy = (iy + 1) % cells;
        const a = lattice[iy * cells + ix], b = lattice[iy * cells + jx], p = lattice[jy * cells + ix], q = lattice[jy * cells + jx];
        acc[i] += amp * (a + (b - a) * u + (p - a + (a - b - p + q) * u) * v);
      }
    }
    let lo = Infinity, hi = -Infinity;
    for (const v of acc) { if (v < lo) lo = v; if (v > hi) hi = v; }
    for (let i = 0; i < acc.length; i++) out[i * 4 + c] = ((acc[i] - lo) / (hi - lo)) * 255;
  }
  const t = new DataTexture(out, size, size, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.colorSpace = NoColorSpace; t.needsUpdate = true;
  return t;
}

export function terrainMaterial(assets: Assets, uniforms: GroundUniforms, lean = false): MeshStandardMaterial {
  const sand = new Color(assets.course.data.look?.sand ?? '#c4ae8a');
  const m = new MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 1 });
  if (lean) m.defines = { ...m.defines, LEAN: '' };
  const t = assets.tex;
  const own: Record<string, { value: Texture | number | Color }> = {
    uMown: { value: t.mown }, uMownN: { value: t.mownNormal }, uRough: { value: t.rough }, uRoughN: { value: t.roughNormal }, uSand: { value: t.sand }, uSandN: { value: t.sandNormal }, uEarth: { value: t.earth }, uSandColor: { value: sand },
  };
  const grid = uniforms.uGrid ?? (uniforms.uGrid = { value: 0 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms, own, { uGrid: grid });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vGround;
uniform sampler2D uMown, uMownN, uRough, uRoughN, uSand, uSandN, uEarth;
uniform vec3 uSandColor;
uniform vec2 uPin; uniform float uGrid, uPlain, uRevet, uTide;
vec2 gX, gY; float gMip;
#ifdef LEAN
// On a phone each spot reads only the textures it shows, once each. The mip level leans toward the sharp side of the
// stretched pixel, which looks close to the eight reads a graphics card would otherwise take along the ground.
#define WHEN(shown) (shown)
vec4 read(sampler2D map, vec2 p, float size) { return textureLod(map, p / size, gMip + log2(float(textureSize(map, 0).x) / size)); }
#else
#define WHEN(shown) true
vec4 read(sampler2D map, vec2 p, float size) { return texture2D(map, p / size); }
#endif
vec4 readTurned(sampler2D map, vec2 p, float size) { return read(map, mat2(0.8, 0.6, -0.6, 0.8) * p, size); }
${GROUND_GLSL}
${MARKS_GLSL}
vec3 gNormal; float gRough;`)
      .replace('#include <map_fragment>', /* glsl */`
vec2 p = vGround.xz;
if (distance(p, uPin) < 0.054) discard;
Turf turf = turfAt(p);
float dist = length(vViewPosition);
float mid = smoothstep(6.0, 30.0, dist), far = smoothstep(30.0, 110.0, dist);
gX = dFdx(p); gY = dFdy(p); float wideAt = max(max(length(gX), length(gY)), 1e-6), thinAt = max(abs(gX.x * gY.y - gX.y * gY.x) / wideAt, wideAt / 8.0); gMip = mix(log2(wideAt), log2(thinAt), 0.4);
vec4 fa = texture2D(uFieldA, fieldUv(p)); vec2 fall = vec2(dFdx(fa.b), dFdy(fa.b));
// The upright face of a revetted bunker is stacked turf, not sand.
float wall = uRevet * smoothstep(-0.3, -0.05, fa.b) * smoothstep(1.35, 0.95, fa.b) * smoothstep(0.9, 0.74, (normalize(vNormal) * mat3(viewMatrix)).y);
turf.sand *= 1.0 - wall;
mat2 turn = mat2(0.8, 0.6, -0.6, 0.8);
float trim = max(turf.short_, turf.green), bare = max(turf.waste, turf.path), loose = max(turf.sand, turf.waste);
// The reflection in a pond is small and rippled, so it goes without the fine detail.
bool fine = uPlain < 0.5;
vec4 mk = fine ? marksAt(p) : vec4(0.0); bool marked = WHEN(dot(abs(mk), vec4(1.0)) > 0.0);
// Repeat each texture at two unrelated scales and angles so the tiling never lines up.
vec3 grain = vec3(1.0);
if (fine && WHEN(turf.sand < 1.0)) {
  vec3 long_ = vec3(0.0), mown = vec3(0.0);
  if (WHEN(trim < 1.0)) long_ = mix(read(uRough, p, 1.6).rgb, readTurned(uRough, p, 4.3).rgb, 0.25 + 0.35 * mid);
  if (WHEN(trim > 0.0)) mown = mix(read(uMown, p, 0.8).rgb, readTurned(uMown, p, 2.3).rgb, 0.3 + 0.4 * mid);
  grain = mix(long_, mown, trim) * 2.0;
}
// Past the distance where single blades can be seen, what is left is tufts and thin patches.
vec4 t1 = texture2D(uNoise, p / 1.15), t2 = texture2D(uNoise, turn * p / 3.4), t3 = vec4(0.5);
if (fine && WHEN(far < 1.0)) t3 = readTurned(uNoise, p, 0.43);
float tuft = (t3.r - 0.5) * 0.5 * (1.0 - far) + (t1.g - 0.5) * 0.8 + (t2.b - 0.5) * 0.7;
grain *= 1.0 + tuft * mix(0.62, 0.17, trim);
grain = mix(grain, vec3(1.0), bare);
// Close up, light catches the tips of mown grass and leaves the gaps between them dark.
grain = mix(grain, pow(max(grain, 0.0), vec3(1.7)), trim * (1.0 - mid) * 0.85);
vec3 c = turf.color * mix(vec3(1.0), grain, mix(1.0, 0.75, far));
c *= napLight(turf.nap, normalize(cameraPosition - vGround));
c = mix(c, c * vec3(1.28, 1.06, 0.82), smoothstep(0.1, 0.5, (t2.r - 0.5) + (t1.a - 0.5) * 0.6) * mix(0.55, 0.16, trim) * (1.0 - bare));
if (WHEN(turf.prairie > 0.0)) {
  // Thatch in the shade between the tufts close by. Where tufts are no longer drawn, the canopy itself, rippling with the gusts.
  float open = smoothstep(8.0, uGust.w * 0.75, dist), gust = read(uNoise, p - uGust.xy, 47.0).r;
  c *= mix(1.0, mix(0.4, 1.0 + (t2.g - 0.5) * 0.9 + (t1.r - 0.5) * 0.5 + (gust - 0.5) * 0.9 * uWind.z, open), turf.prairie);
}
vec4 earth = vec4(0.5);
if (WHEN(bare + turf.duff + mk.g > 0.0)) earth = read(uEarth, p, 1.7);
// Desert floor: gravel over sand, with darker crust in the hollows.
if (WHEN(turf.waste > 0.0)) c = mix(c, c * mix(earth.b, readTurned(uEarth, p, 6.1).b, 0.45) * 2.0 * (0.86 + 0.28 * t2.g), turf.waste);
c = mix(c, c * (0.9 + 0.2 * mix(earth.b, 0.5, far)), turf.path);
if (WHEN(turf.dry > 0.0)) c = mix(c, c * read(uEarth, p, 3.1).g * 2.0, turf.dry * 0.8);
vec3 duffC = lin(134., 100., 66.) * earth.r * 2.0;
c = mix(c, duffC, turf.duff * 0.8);
if (WHEN(turf.rock * turf.waste > 0.02)) {
  // Cliffs stand upright, so their beds and cracks are read down the face, not from above.
  vec3 face = read(uNoise, vec2((p.x + p.y) * 0.7, vGround.y * 3.2), 11.0).rgb;
  float upright = 1.0 - smoothstep(0.68, 0.94, (normalize(vNormal) * mat3(viewMatrix)).y), bed = sin(vGround.y * 4.2 + face.r * 7.0);
  vec3 cliff = mix(lin(50., 42., 34.), lin(126., 110., 88.), smoothstep(0.25, 0.75, face.g)) * (0.86 + 0.14 * bed) * mix(0.55, 1.1, smoothstep(0.3, 0.5, face.b));
  c = mix(c, cliff, upright * turf.rock * turf.waste);
}
// The tide leaves the foot of the shore dark and wet, with weed on the rocks.
if (WHEN(vGround.y < uTide + 1.6 && turf.waste > 0.02)) {
  float wet = smoothstep(1.4, 0.2, vGround.y - uTide + (t1.g - 0.5) * 0.7) * turf.waste;
  c = mix(c, c * mix(vec3(0.55, 0.52, 0.46), vec3(0.24, 0.23, 0.15), turf.rock * smoothstep(0.4, 0.7, t2.g)), wet);
}
float furrow = 0.0, raked = 0.0;
if (WHEN(turf.sand > 0.0)) {
vec3 sandC = uSandColor * mix(read(uSand, p, 0.9).rgb, read(uSand, p, 3.7).rgb, 0.4) * 2.0;
// Rake lines follow the bunker's edge.
furrow = fa.b * 118.0 + read(uNoise, p, 5.0).r * 14.0; raked = turf.sand * smoothstep(0.12, 0.5, fa.b) * smoothstep(0.35, 0.6, read(uNoise, p, 7.3).b + 0.25);
sandC *= 1.0 + 0.045 * sin(furrow) * (1.0 - mid) * raked;
sandC *= 0.92 + 0.16 * read(uNoise, p, 3.1).a;
c = mix(c, sandC, turf.sand);
}
if (WHEN(wall > 0.0)) {
  // Sods as thick as a hand, each fringed with grass over a dark joint.
  float row = vGround.y / 0.085 + (t2.r - 0.5) * 0.7, at = fract(row), id = fract(sin(floor(row) * 12.9898) * 43758.5453), plain = smoothstep(0.02, 0.09, fwidth(row) * 0.12);
  vec3 sod = mix(lin(84., 82., 48.), lin(116., 122., 62.), 0.35 * id + 0.65 * t1.r) * mix(mix(0.42, 1.18, smoothstep(0.05, 0.5, at)), 0.88, plain);
  c = mix(c, sod, wall);
}
// Divots, craters, footprints and ruts: earth laid bare, turf pressed flat, old scars, and shade in the hollows.
if (marked) {
vec3 soil = mix(lin(66., 53., 38.), lin(104., 86., 63.), t1.g) * (0.5 + 1.0 * earth.b);
c = mix(c, mix(soil, c * 0.8, loose), clamp(mk.g, 0.0, 1.0));
c *= 1.0 - mix(0.26, 0.08, loose) * clamp(mk.b, 0.0, 1.0);
c = mix(c, mix(lin(190., 172., 134.), lin(136., 128., 76.), turf.green) * (0.8 + 0.4 * t3.r), clamp(mk.a, 0.0, 1.0) * (1.0 - loose));
c *= clamp(1.0 + mk.r * mix(0.34, 0.15, loose), 0.45, 1.06);
}
c *= 1.0 - 0.5 * smoothstep(0.32, 0.02, abs(fa.b + 0.04)) * (1.0 - turf.sand * 0.6);
// Damp, bare bank at the waterline.
if (WHEN(fa.a > -1.2 && uShore < 0.5)) {
  float bank = smoothstep(-0.75, -0.1, fa.a + (read(uNoise, p, 2.3).g - 0.5) * 0.9);
  c = mix(c, lin(96., 84., 60.) * (0.7 + readTurned(uRough, p, 4.3).rgb * 0.6), bank * 0.85);
}
if (uGrid > 0.0 && fa.r > -1.4) {
  vec2 w = fwidth(p);
  vec2 g = abs(fract(p - 0.5) - 0.5) / max(w, vec2(1e-4));
  float line = 1.0 - min(min(g.x, g.y) / 1.3, 1.0);
  c = mix(c, vec3(0.85, 0.95, 0.9), line * 0.17 * uGrid * smoothstep(40.0, 20.0, dist));
}
diffuseColor.rgb = c;
gNormal = vec3(0.0); gRough = mix(0.93, 1.0, turf.sand);
if (fine) {
float crumbs = max(loose, turf.duff); vec3 nt = vec3(0.5);
if (WHEN(crumbs < 1.0)) {
  vec3 a = vec3(0.0), b = vec3(0.0);
  if (WHEN(trim < 1.0)) a = read(uRoughN, p, 1.6).xyz;
  if (WHEN(trim > 0.0)) b = read(uMownN, p, 0.8).xyz;
  nt = mix(a, b, trim);
}
if (WHEN(crumbs > 0.0)) { vec3 s = read(uSandN, p, 1.6).xyz; if (WHEN(turf.sand > 0.0)) s = mix(s, read(uSandN, p, 0.55).xyz * 0.55 + 0.225, turf.sand); nt = mix(nt, s, crumbs); }
nt = nt * 2.0 - 1.0;
float bump = mix(0.6, 0.38, trim) * (1.0 - mid * 0.75);
bump = mix(bump, 0.75 * (1.0 - far), loose) * (1.0 - turf.path * 0.8);
bump = mix(bump, 0.9 * (1.0 - far * 0.6), turf.rock * turf.waste);
if (turf.rock * turf.waste > 0.02) nt.xy += (read(uNoise, p, 2.6).rg - 0.5) * 0.9 * turf.rock;
vec2 cut = marked ? marksTilt(p, mix(0.009, 0.075, smoothstep(3.5, 8.0, dist))) : vec2(0.0);
gNormal = vec3(nt.x, 0.0, nt.y) * bump - vec3(cut.x, 0.0, cut.y);
// The rake's teeth leave ridges across the way the sand falls from the lip.
if (raked > 0.0) {
float area = gX.x * gY.y - gX.y * gY.x;
vec2 away = abs(area) > 1e-9 ? vec2(fall.x * gY.y - fall.y * gX.y, fall.y * gX.x - fall.x * gY.x) / area : vec2(0.0);
gNormal.xz -= away / max(length(away), 1.0) * cos(furrow) * 0.24 * raked * (1.0 - clamp(mk.g * 1.4 + mk.b, 0.0, 1.0)) * (1.0 - smoothstep(3.0, 22.0, dist));
}
// Long grass and mown turf roll in small hummocks that break up the light far beyond single blades.
vec4 h1 = read(uNoise, p, 4.7), h2 = readTurned(uNoise, p, 1.9);
gNormal.xz += ((h1.rg - 0.5) * 0.34 + (h2.gb - 0.5) * 0.22) * mix(0.85, 0.16, trim) * (1.0 - max(turf.sand, turf.path));
}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(gNormal, 0.0)).xyz);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 0.35; material.specularF90 = 0.3;')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= 1.0 - 0.45 * turf.duff;')
      .replace('#include <lights_fragment_begin>', /* glsl */`#include <lights_fragment_begin>
#if NUM_DIR_LIGHT_SHADOWS > 0
// The shadow map covers the ground nearby. Past its edge, trees cast the shade worked out in advance.
vec2 rim = abs(vDirectionalShadowCoord[0].xy - 0.5);
float past = smoothstep(0.45, 0.5, max(rim.x, rim.y));
if (past > 0.0) reflectedLight.directDiffuse *= 1.0 - textureLod(uFieldB, vec3(fieldUv(p), 0.0), 0.0).a * past;
#endif`);
  };
  return m;
}
