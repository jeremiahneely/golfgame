import {
  BufferAttribute, BufferGeometry, ClampToEdgeWrapping, DataTexture, DataUtils, Group, HalfFloatType, LinearFilter, LinearMipmapLinearFilter,
  Mesh, MeshStandardMaterial, NoColorSpace, RGBAFormat, RedFormat, RepeatWrapping, UnsignedByteType, Vector2, Vector4, type IUniform, type Texture,
} from 'three';
import type { Course, FieldName } from '../course/course';
import type { Assets } from './assets';

/** Shared by the terrain and the grass blades, so blades grow out of matching turf. */
export const GROUND_GLSL = /* glsl */`
uniform sampler2D uFieldA, uFieldB, uNoise;
uniform vec4 uArea;
vec2 fieldUv(vec2 p) { return (p - uArea.xy) * uArea.zw; }
struct Turf { vec3 color; float green, short_, sand, dry, duff, tee; };
vec3 lin(float r, float g, float b) { return pow(vec3(r, g, b) / 255.0, vec3(2.2)); }
Turf turfAt(vec2 p) {
  vec2 uv = fieldUv(p);
  vec4 a = texture2D(uFieldA, uv), b = texture2D(uFieldB, uv);
  vec4 n1 = texture2D(uNoise, p / 61.0), n2 = texture2D(uNoise, p / 11.3 + 0.37), n3 = texture2D(uNoise, p / 1.9);
  float wob = (n3.r - 0.5) * 0.35;
  Turf t;
  t.green = smoothstep(-0.05, 0.05, a.r + wob * 0.25);
  float fringe = smoothstep(-0.05, 0.05, a.r + 1.4 + wob * 0.5);
  float fair = smoothstep(-0.12, 0.12, a.g + wob);
  t.tee = smoothstep(-0.05, 0.05, b.r + wob * 0.3);
  t.sand = smoothstep(-0.03, 0.05, a.b + wob * 0.45);
  t.duff = b.b * smoothstep(0.25, 0.6, n2.g * 0.6 + n3.g * 0.4 + b.b * 0.35);
  t.dry = clamp(b.g * 1.25 + (n2.b - 0.5) * 0.5 * step(0.05, b.g), 0.0, 1.0);
  float macro = (n1.r - 0.5) * 0.8 + (n2.r - 0.5) * 0.6 + (n3.b - 0.5) * 0.35;

  vec3 rough = mix(lin(72., 93., 42.), lin(112., 122., 62.), clamp(0.42 + macro * 1.1, 0.0, 1.0));
  rough *= 0.80 + 0.40 * n3.r;
  rough = mix(rough, lin(142., 134., 80.), smoothstep(0.58, 0.85, n2.a * 0.6 + n1.g * 0.45) * 0.45);
  float stripe = smoothstep(-0.12, 0.12, sin(p.x * 3.14159 / 2.6 + (n1.b - 0.5) * 1.2));
  vec3 fairway = mix(lin(80., 101., 47.), lin(100., 120., 60.), 0.42 * stripe + 0.3 + macro * 0.7);
  float cutA = smoothstep(-0.2, 0.2, sin((p.x * 0.8 + p.y * 0.6) * 3.14159 / 0.62));
  float cutB = smoothstep(-0.2, 0.2, sin((p.x * 0.6 - p.y * 0.8) * 3.14159 / 0.62));
  vec3 green = mix(lin(98., 121., 66.), lin(113., 135., 79.), 0.25 + 0.3 * cutA + 0.3 * cutB + macro * 0.5);
  vec3 collar = lin(82., 104., 50.) * (1.0 + macro * 0.25);
  vec3 teeC = mix(lin(86., 107., 53.), lin(102., 123., 64.), 0.5 * cutA + macro * 0.6);

  t.short_ = max(max(fair, fringe), t.tee);
  t.dry *= 1.0 - max(t.short_, t.green);
  vec3 c = mix(rough, lin(176., 158., 112.) * (0.85 + 0.4 * n2.b), t.dry);
  c = mix(c, fairway, fair);
  c = mix(c, collar, fringe);
  c = mix(c, teeC, t.tee);
  c = mix(c, green, t.green);
  t.duff *= 1.0 - max(t.short_, t.green);
  t.color = c;
  return t;
}`;

export interface GroundUniforms { [name: string]: IUniform }

/** Uploads the course's distance fields and heights for shaders to read. */
export function groundUniforms(course: Course): GroundUniforms {
  const h = course.heights, n = h.nx * h.nz;
  const pack = (names: (FieldName | null)[]): DataTexture => {
    const data = new Uint16Array(n * 4);
    names.forEach((name, c) => {
      if (!name) return;
      const src = course.fields[name].data;
      for (let i = 0; i < n; i++) data[i * 4 + c] = DataUtils.toHalfFloat(src[i]);
    });
    const t = new DataTexture(data, h.nx, h.nz, RGBAFormat, HalfFloatType);
    t.minFilter = t.magFilter = LinearFilter; t.wrapS = t.wrapT = ClampToEdgeWrapping; t.needsUpdate = true;
    return t;
  };
  const half = new Uint16Array(n);
  for (let i = 0; i < n; i++) half[i] = DataUtils.toHalfFloat(h.data[i]);
  const heightMap = new DataTexture(half, h.nx, h.nz, RedFormat, HalfFloatType);
  heightMap.minFilter = heightMap.magFilter = LinearFilter; heightMap.needsUpdate = true;
  const sx = 1 / (h.nx * h.cell), sz = 1 / (h.nz * h.cell);
  return {
    uFieldA: { value: pack(['green', 'fairway', 'sand', 'water']) },
    uFieldB: { value: pack(['tee', 'dry', 'duff', null]) },
    uHeight: { value: heightMap },
    uNoise: { value: noiseTexture() },
    uArea: { value: new Vector4(h.minX - h.cell / 2, h.minZ - h.cell / 2, sx, sz) },
    uPin: { value: new Vector2(course.pin.x, course.pin.z) },
  };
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

/** Grid lines: fine around the hole being played, coarser out to the sides. */
function axis(min: number, max: number, fineFrom: number, fineTo: number, fine: number, coarse: number): number[] {
  const out: number[] = [];
  let v = min;
  while (v < max - 1e-6) { out.push(v); v += v >= fineFrom && v < fineTo ? fine : coarse; }
  out.push(max);
  return out;
}

export function createTerrain(course: Course, assets: Assets, uniforms: GroundUniforms, detail: number): { group: Group; material: MeshStandardMaterial } {
  const h = course.heights;
  const maxX = h.minX + (h.nx - 1) * h.cell, maxZ = h.minZ + (h.nz - 1) * h.cell;
  const xs = axis(h.minX, maxX, -32, 32, detail, detail * 3), zs = axis(h.minZ, maxZ, -176, 8, detail, detail * 3);
  const material = terrainMaterial(assets, uniforms);
  const group = new Group();
  const CHUNK = 64;
  const grad = { x: 0, y: 0, z: 0 };
  for (let z0 = 0; z0 < zs.length - 1; z0 += CHUNK) for (let x0 = 0; x0 < xs.length - 1; x0 += CHUNK) {
    const nx = Math.min(CHUNK, xs.length - 1 - x0) + 1, nz = Math.min(CHUNK, zs.length - 1 - z0) + 1;
    const pos = new Float32Array(nx * nz * 3), nor = new Float32Array(nx * nz * 3);
    for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k += 3) {
      const x = xs[x0 + i], z = zs[z0 + j];
      course.gradient(x, z, grad);
      const l = Math.hypot(grad.x, 1, grad.z);
      // Tuck the outer edge under the coarser land beyond.
      const rim = x === h.minX || x === maxX || z === h.minZ || z === maxZ;
      pos[k] = x; pos[k + 1] = course.height(x, z) - (rim ? 4 : 0); pos[k + 2] = z;
      nor[k] = -grad.x / l; nor[k + 1] = 1 / l; nor[k + 2] = -grad.z / l;
    }
    const index = new Uint16Array((nx - 1) * (nz - 1) * 6);
    for (let j = 0, k = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      index[k++] = a; index[k++] = c; index[k++] = b; index[k++] = b; index[k++] = c; index[k++] = d;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('normal', new BufferAttribute(nor, 3));
    g.setIndex(new BufferAttribute(index, 1));
    const mesh = new Mesh(g, material);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return { group, material };
}

function terrainMaterial(assets: Assets, uniforms: GroundUniforms): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 1 });
  const t = assets.tex;
  const own: Record<string, { value: Texture | number }> = {
    uMown: { value: t.mown }, uMownN: { value: t.mownNormal }, uRough: { value: t.rough }, uRoughN: { value: t.roughNormal }, uSand: { value: t.sand }, uSandN: { value: t.sandNormal }, uDuff: { value: t.duff }, uDry: { value: t.dry },
  };
  const grid = uniforms.uGrid ?? (uniforms.uGrid = { value: 0 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms, own, { uGrid: grid });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vGround;
uniform sampler2D uMown, uMownN, uRough, uRoughN, uSand, uSandN, uDuff, uDry, uHeight;
uniform vec2 uPin; uniform float uGrid;
${GROUND_GLSL}
vec3 gNormal; float gRough;`)
      .replace('#include <map_fragment>', /* glsl */`
vec2 p = vGround.xz;
if (distance(p, uPin) < 0.054) discard;
Turf turf = turfAt(p);
float dist = length(vViewPosition);
float mid = smoothstep(6.0, 30.0, dist), far = smoothstep(30.0, 110.0, dist);
// Repeat each texture at two unrelated scales and angles so the tiling never lines up.
mat2 turn = mat2(0.8, 0.6, -0.6, 0.8);
vec3 r1 = texture2D(uRough, p / 1.6).rgb, r2 = texture2D(uRough, turn * p / 4.3).rgb, d2 = r2;
vec3 m1 = texture2D(uMown, p / 0.8).rgb, m2 = texture2D(uMown, turn * p / 2.3).rgb;
float trim = max(turf.short_, turf.green);
vec3 grain = mix(mix(r1, r2, 0.25 + 0.35 * mid), mix(m1, m2, 0.3 + 0.4 * mid), trim) * 2.0;
// Past the distance where single blades can be seen, what is left is tufts and thin patches.
vec4 t1 = texture2D(uNoise, p / 1.15), t2 = texture2D(uNoise, turn * p / 3.4), t3 = texture2D(uNoise, turn * p / 0.43);
float tuft = (t3.r - 0.5) * 0.5 * (1.0 - far) + (t1.g - 0.5) * 0.8 + (t2.b - 0.5) * 0.7;
grain *= 1.0 + tuft * mix(0.62, 0.17, trim);
vec3 c = turf.color * mix(vec3(1.0), grain, mix(1.0, 0.75, far));
c = mix(c, c * vec3(1.28, 1.06, 0.82), smoothstep(0.1, 0.5, (t2.r - 0.5) + (t1.a - 0.5) * 0.6) * mix(0.55, 0.16, trim));
vec3 dryT = texture2D(uDry, p / 3.1).rgb * 2.0;
c = mix(c, c * dryT, turf.dry * 0.8);
vec3 duffC = lin(134., 100., 66.) * texture2D(uDuff, p / 1.7).rgb * 2.0;
c = mix(c, duffC, turf.duff * 0.8);
vec4 fa = texture2D(uFieldA, fieldUv(p));
vec3 sandC = lin(196., 174., 138.) * mix(texture2D(uSand, p / 0.9).rgb, texture2D(uSand, p / 3.7).rgb, 0.4) * 2.0;
// Rake lines follow the bunker's edge.
sandC *= 0.97 + 0.06 * sin(fa.b * 95.0 + texture2D(uNoise, p / 5.0).r * 9.0) * (1.0 - far) * smoothstep(0.3, 0.7, fa.b);
c = mix(c, sandC, turf.sand);
c *= 1.0 - 0.5 * smoothstep(0.32, 0.02, abs(fa.b + 0.04)) * (1.0 - turf.sand * 0.6);
// Damp, bare bank at the waterline.
float bank = smoothstep(-0.75, -0.1, fa.a + (texture2D(uNoise, p / 2.3).g - 0.5) * 0.9);
c = mix(c, lin(96., 84., 60.) * (0.7 + d2 * 0.6), bank * 0.85);
if (uGrid > 0.0 && fa.r > -1.4) {
  vec2 w = fwidth(p);
  vec2 g = abs(fract(p - 0.5) - 0.5) / max(w, vec2(1e-4));
  float line = 1.0 - min(min(g.x, g.y) / 1.3, 1.0);
  c = mix(c, vec3(0.85, 0.95, 0.9), line * 0.17 * uGrid * smoothstep(40.0, 20.0, dist));
}
diffuseColor.rgb = c;
vec3 nt = mix(mix(texture2D(uRoughN, p / 1.6).xyz, texture2D(uMownN, p / 0.8).xyz, trim), texture2D(uSandN, p / 1.6).xyz, max(turf.sand, turf.duff)) * 2.0 - 1.0;
float bump = mix(0.6, 0.38, trim) * (1.0 - mid * 0.75);
bump = mix(bump, 0.75 * (1.0 - far), turf.sand);
gNormal = vec3(nt.x, 0.0, nt.y) * bump;
gRough = mix(0.93, 1.0, turf.sand);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(gNormal, 0.0)).xyz);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 0.35;')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= 1.0 - 0.45 * turf.duff;');
  };
  return m;
}
