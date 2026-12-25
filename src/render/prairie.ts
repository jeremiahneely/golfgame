import {
  BufferAttribute, DoubleSide, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshStandardMaterial, Sphere, Vector3, Vector4, type PerspectiveCamera,
} from 'three';
import type { Course } from '../course/course';
import { rng } from '../physics/types';
import { GROUND_GLSL, type GroundUniforms } from './ground';
import { writePatch } from './patchPattern';
import { MARKS_GLSL } from './marks';

/** One distance band: square patches of ready-made tufts, each planted on whatever prairie lies under it. */
interface Band { from: number; to: number; patch: number; tufts: number; blades: number;
  /** Points up each blade, and how wide it is at the foot in metres. */
  levels: number; width: number }
interface Ring { band: Band; mesh: Mesh; offsets: InstancedBufferAttribute; spots: number[]; lastX: number; lastZ: number }
/** Something standing in the grass: where, and how far round it the stems are pushed aside. */
export interface Body { x: number; z: number; r: number }
const BODIES = 3, LOOK = new Vector3();

/**
 * Bluestem, switchgrass and Indiangrass up to a metre and a half tall, moving with the wind.
 * Close by, tufts are made of single blades and seed stems. Further out each blade stands for several, and past the last band
 * the ground itself takes the colour of the canopy. Tufts are opaque triangles without textures, which phones draw cheaply.
 */
export class Prairie {
  readonly group = new Group();
  private readonly rings: Ring[] = [];
  private readonly time = { value: 0 }; private readonly eye = { value: new Vector3() };
  private readonly focus = { value: new Vector3() };
  private readonly bodies = { value: Array.from({ length: BODIES }, () => new Vector4(1e6, 1e6, 1, 0)) };
  private readonly gust: Vector4; private readonly wind: Vector4;

  constructor(private readonly course: Course, uniforms: GroundUniforms, density: number) {
    this.gust = uniforms.uGust.value as Vector4; this.wind = uniforms.uWind.value as Vector4;
    if (!course.prairie) return;
    const k = 0.5 + 0.5 * Math.min(1.5, density / 0.8), far = density > 0.6 ? 170 : density > 0.35 ? 135 : 100;
    this.gust.w = far;
    for (const band of [
      { from: 0, to: 15, patch: 2, tufts: Math.round(21 * k), blades: 30, levels: 4, width: 0.0036 },
      { from: 15, to: 46, patch: 4, tufts: Math.round(64 * k), blades: 10, levels: 2, width: 0.02 },
      { from: 46, to: far, patch: 12, tufts: Math.round(260 * k), blades: 10, levels: 2, width: 0.044 },
    ]) this.add(uniforms, band);
  }

  private add(uniforms: GroundUniforms, band: Band): void {
    const random = rng(band.patch * 71 + 5), { tufts, blades, levels, patch } = band, verts = levels * 2 - 1, n = tufts * blades * verts;
    // position: the tuft's middle and how far out the blade grows. aBlade: side, height along, angle, size. aKind: 0 leaf, 1 seed stem, 2 and 3 flowers; then lean.
    const pos = new Float32Array(n * 3), blade = new Float32Array(n * 4), kinds = new Float32Array(n * 2), index: number[] = [];
    for (let t = 0, v = 0; t < tufts; t++) {
      const x = random() * patch, z = random() * patch, big = 0.7 + 0.6 * random(), flower = levels > 2 && random() < 0.035 ? (random() < 0.6 ? 2 : 3) : 0;
      for (let b = 0; b < blades; b++) {
        const stem = b % 5 === 0, kind = stem ? (flower && b < 10 ? flower : 1) : 0, turn = random() * 6.2832, out = (patch < 4 ? 0.17 : patch < 12 ? 0.34 : 0.75) * Math.sqrt(random()) * big;
        const size = big * (stem ? 1.05 + 0.35 * random() : 0.55 + 0.45 * random()), lean = stem ? 0.05 + 0.16 * random() : 0.16 + 0.5 * random() ** 1.5, start = v;
        for (let i = 0; i < verts; i++, v++) {
          const tip = i === verts - 1, row = i >> 1;
          // A seed head swells just below the tip.
          const up = tip ? 1 : levels === 2 ? 0 : stem ? (kind > 1 ? [0, 0.91, 0.955] : [0, 0.7, 0.86])[row] : row / (levels - 1);
          pos.set([x, out, z], v * 3); blade.set([tip ? 0 : i % 2 ? 1 : -1, up, turn, size], v * 4); kinds.set([kind, lean], v * 2);
          if (i >= 2) index.push(start + i - 2, start + i - 1, start + i);
        }
      }
    }
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aBlade', new BufferAttribute(blade, 4)); g.setAttribute('aKind', new BufferAttribute(kinds, 2)); g.setIndex(new BufferAttribute(new Uint32Array(index), 1));
    const side = Math.ceil(band.to / patch) * 2 + 3, offsets = new InstancedBufferAttribute(new Float32Array(side * side * 4), 4);
    offsets.setUsage(DynamicDrawUsage); g.setAttribute('aPatch', offsets); g.instanceCount = 0; g.boundingSphere = new Sphere(new Vector3(), 1e5);
    const mesh = new Mesh(g, this.material(uniforms, band)); mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.layers.set(1);
    this.group.add(mesh); this.rings.push({ band, mesh, offsets, spots: [], lastX: 1e9, lastZ: 1e9 });
  }

  private material(uniforms: GroundUniforms, { from, to, patch, width, levels }: Band): MeshStandardMaterial {
    const m = new MeshStandardMaterial({ roughness: 0.9, side: DoubleSide }), close = levels > 2, blur = Math.max(1.5, to * 0.14), f = (v: number) => v.toFixed(4);
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uniforms, { uTime: this.time, uEye: this.eye, uFocus: this.focus, uBodies: this.bodies });
      s.vertexShader = s.vertexShader.replace('#include <common>', /* glsl */`#include <common>
attribute vec4 aBlade, aPatch; attribute vec2 aKind;
uniform sampler2D uHeight; uniform float uTime; uniform vec3 uEye, uFocus; uniform vec4 uBodies[${BODIES}];
varying vec3 vTint; varying float vUp;
${GROUND_GLSL}
${close ? MARKS_GLSL : ''}`)
        .replace('#include <beginnormal_vertex>', /* glsl */`
vec2 patchCoord = aPatch.z < 0.0 ? position.zx : position.xz;
if (aPatch.w < 0.0) patchCoord.x = ${f(patch)} - patchCoord.x;
vec2 spot = aPatch.xy + mod(patchCoord + abs(aPatch.zw), ${f(patch)}), dir = vec2(cos(aBlade.z), sin(aBlade.z)), toEye = uEye.xz - spot;
float eyeDist = length(toEye), seed = fract(aBlade.z * 7.31 + aBlade.w * 13.7 + abs(aPatch.z)*0.73 + abs(aPatch.w)*1.17), deep = texture(uFieldB, vec3(fieldUv(spot), 1.0)).a * PRAIRIE_TALL;
// Bands hand over to each other a tuft at a time.
float turnOf = fract(dot(spot, vec2(17.13, 31.71))) * ${f(blur)};
float show = step(0.08, deep) * step(eyeDist, ${f(to)} - turnOf) * step(${from ? `${f(from)} - fract(dot(spot, vec2(17.13, 31.71))) * ${f(Math.max(1.5, from * 0.14))}` : '0.0'}, eyeDist);
${from > 30 ? `show *= smoothstep(${f(to)}, ${f(to * 0.72)}, eyeDist + turnOf);` : ''}
vec3 objectNormal = vec3(0.0, 1.0, 0.0); vec2 sweep = vec2(0.0), across = vec2(0.0); float len = 0.0, ground = 0.0, bend = 0.0; vTint = vec3(0.0); vUp = aBlade.y;
if (show > 0.0) {
ground = texture2D(uHeight, fieldUv(spot)).r;
vec4 n1, n2, n3; turfNoise(spot, n1, n2, n3);
len = deep * (0.7 + 0.6 * n3.r) * aBlade.w * show * (1.0 - uLinks * mix(0.75 * smoothstep(0.72, 0.95, deep), 0.5 * smoothstep(0.8, 1.05, deep), uFescue));  // gorse shades out the grass under it
// Stems part round whoever stands in them, under the eye, and where they would hide the golfer.
vec2 push = vec2(0.0);
for (int i = 0; i < ${BODIES}; i++) { vec2 q = spot - uBodies[i].xy; float d = length(q), s = 1.0 - smoothstep(uBodies[i].z * 0.55, uBodies[i].z, d); push += q / max(d, 0.05) * s * 0.55; len *= 1.0 - 0.8 * s; }
len *= 1.0 - 0.9 * (1.0 - smoothstep(0.8, 2.2, eyeDist));
vec2 way = uFocus.xz - uEye.xz; float along = clamp(-dot(toEye, way) / max(dot(way, way), 0.01), 0.0, 1.0), off = length(-toEye - way * along);
len = mix(min(len, max(0.1, mix(uEye.y, uFocus.y, along) - ground - 0.3)), len, smoothstep(0.7, 1.7, off));
${close ? 'vec4 mk = marksAt(spot); len *= 1.0 - 0.82 * clamp(mk.b, 0.0, 1.0); push += (dir * 0.5) * clamp(mk.b, 0.0, 1.0);' : ''}
// Gusts cross the prairie as waves.
float gust = texture2D(uNoise, (spot - uGust.xy) / 47.0).r;
bend = uWind.z * (0.18 + 1.15 * smoothstep(0.3, 0.8, gust)) + sin(uTime * (2.1 + seed) + spot.x * 0.9 + spot.y * 0.7 + seed * 6.0) * (0.025 + 0.06 * uWind.z);
float curve = aBlade.y * aBlade.y;
sweep = (dir * aKind.y * mix(aBlade.y, curve, 0.6) + push * curve + uWind.xy * bend * curve) * len;
across = normalize(mix(vec2(-dir.y, dir.x), vec2(-toEye.y, toEye.x) / max(eyeDist, 0.01), 0.65) + 1e-4);
float thick = ${f(width)} * (0.65 + 0.7 * seed) * (1.0 + eyeDist * ${close ? '0.045' : '0.012'});
if (aKind.x > 0.5) thick *= ${close ? 'aBlade.y > 0.8 ? (aKind.x > 1.5 ? 3.2 : 1.45) : 0.5' : '0.6'}; else thick *= 1.0 - 0.55 * aBlade.y;
across *= thick;
objectNormal = normalize(vec3(sweep.x / max(len, 0.01) * 0.9 + dir.x * 0.3, 0.9, sweep.y / max(len, 0.01) * 0.9 + dir.y * 0.3));
vec3 canopy = prairieColor(deep, n1, n2, n3);
vTint = mix(canopy * lin(218., 255., 176.) * 1.25, canopy, smoothstep(0.1, 0.75, aBlade.y + (seed - 0.5) * 0.5)) * (0.7 + 0.6 * seed) * (0.9 + 0.4 * (gust - 0.5) * uWind.z * 2.0);
// Leaves stay greener low down; stems and seed heads dry to straw, rust and plum.
vec3 ripe = mix(lin(206., 178., 122.), seed < 0.5 ? lin(168., 112., 76.) : lin(196., 160., 128.), 0.55);
if (aKind.x > 0.5) vTint = mix(vTint, ripe * (0.8 + 0.4 * n3.g), 0.35 + 0.45 * smoothstep(0.55, 0.9, aBlade.y));
vTint = mix(vTint, mix(lin(214., 186., 120.), lin(188., 150., 102.), uLinks) * (0.75 + 0.5 * n3.g), uFescue * (1.0 - uLinks * smoothstep(0.34, 0.6, deep)) * smoothstep(0.25, 0.8, aBlade.y) * 0.7);
vTint = mix(vTint, mix(lin(178., 142., 98.), lin(168., 96., 60.), smoothstep(0.62, 0.86, deep)) * (0.7 + 0.5 * n3.g), park() * smoothstep(0.2, 0.8, aBlade.y) * 0.75);
if (aKind.x > 1.5 && aBlade.y > 0.8 && uFescue < 0.5) vTint = aKind.x > 2.5 ? lin(150., 96., 168.) : lin(232., 182., 40.);
}`)
        .replace('#include <begin_vertex>', /* glsl */`
vec2 foot = spot + dir * position.y;
vec3 transformed = show > 0.0 ? vec3(foot.x + across.x * aBlade.x + sweep.x, ground - 0.03 + len * aBlade.y * (1.0 - 0.14 * aBlade.y * aKind.y - 0.3 * bend * bend * aBlade.y), foot.y + across.y * aBlade.x + sweep.y) : vec3(spot.x, -1000.0, spot.y);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTint; varying float vUp;')
        .replace('#include <map_fragment>', `diffuseColor.rgb = vTint * mix(${close ? '0.2, 1.3' : '0.34, 1.22'}, sqrt(max(vUp, 0.0)));`)
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 0.4; material.specularF90 = 0.2;')
        .replace('#include <aomap_fragment>', /* glsl */`
#if NUM_DIR_LIGHTS > 0
// Dry stems glow when the sun is behind them.
float glow = pow(max(0.0, dot(normalize(vViewPosition), -directionalLights[0].direction)), 3.0);
reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.2, 1.05, 0.62) * directLight.color * (0.1 + glow * 0.7) * vUp * RECIPROCAL_PI;
#endif`);
    };
    m.customProgramCacheKey = () => `prairie${from}-${to}`;
    return m;
  }

  dispose(): void { for (const r of this.rings) { r.mesh.geometry.dispose(); (r.mesh.material as MeshStandardMaterial).dispose(); } }

  /** `focus` is what the eye is on, which grass in between must not hide. */
  update(camera: PerspectiveCamera, time: number, dt: number, wind: { windX: number; windZ: number }, bodies: readonly Body[], focus: Vector3): void {
    if (!this.rings.length) return;
    const eye = camera.position, speed = Math.hypot(wind.windX, wind.windZ);
    // Waves travel a little slower than the wind. The pattern repeats, so the distance can too.
    this.gust.x = (this.gust.x + wind.windX * 0.85 * dt) % 47; this.gust.y = (this.gust.y + wind.windZ * 0.85 * dt) % 47;
    this.wind.set(wind.windX / (speed || 1), wind.windZ / (speed || 1), Math.min(1, 0.12 + speed / 11), 0);
    this.group.visible = eye.y - this.course.height(eye.x, eye.z) < 70; if (!this.group.visible) return;
    this.time.value = time; this.eye.value.copy(eye); this.focus.value.copy(focus);
    this.bodies.value.forEach((v, i) => { const b = bodies[i]; if (b) v.set(b.x, b.z, b.r, 0); else v.set(1e6, 1e6, 1, 0); });
    let moved = false;
    for (const r of this.rings) if (Math.hypot(eye.x - r.lastX, eye.z - r.lastZ) >= r.band.patch * 0.25) { this.lay(r, eye); moved = true; }
    const look = camera.getWorldDirection(LOOK), wide = Math.atan(Math.hypot(1, camera.aspect) * Math.tan((camera.fov * Math.PI) / 360));
    if (!moved && look.dot(this.ahead) > 0.9986 && Math.abs(wide - this.wide) < 0.02) return;
    this.ahead.copy(look); this.wide = wide;
    const flat = Math.hypot(look.x, look.z), lx = look.x / (flat || 1), lz = look.z / (flat || 1), all = flat < 0.5 || wide > 1.2, open = Math.cos(Math.min(1.5, wide / Math.max(0.5, flat) + 0.07));
    for (const r of this.rings) {
      const half = r.band.patch / 2, reach = half * 1.6, o = r.offsets.array as Float32Array; let n = 0;
      for (let i = 0; i < r.spots.length; i += 2) {
        const dx = r.spots[i] + half - eye.x, dz = r.spots[i + 1] + half - eye.z, d = Math.hypot(dx, dz);
        if (!all && d > reach * 2 && dx * lx + dz * lz < d * open - reach) continue;
        writePatch(o, n++, r.spots[i], r.spots[i + 1], r.band.patch);
      }
      (r.mesh.geometry as InstancedBufferGeometry).instanceCount = n; r.mesh.visible = n > 0;
      r.offsets.clearUpdateRanges(); if (n) { r.offsets.addUpdateRange(0, n * 4); r.offsets.needsUpdate = true; }
    }
  }
  private readonly ahead = new Vector3(); private wide = 0;

  /** Lists the patches of a band that have prairie in them. */
  private lay(r: Ring, eye: Vector3): void {
    r.lastX = eye.x; r.lastZ = eye.z; r.spots.length = 0;
    const { patch, from, to } = r.band, h = this.course.heights, maxX = h.minX + (h.nx - 1) * h.cell, maxZ = h.minZ + (h.nz - 1) * h.cell, slack = patch * 0.75, max = r.offsets.count, inner = from - Math.max(1.5, from * 0.14);
    for (let x = Math.floor((eye.x - to) / patch) * patch; x < eye.x + to; x += patch) for (let z = Math.floor((eye.z - to) / patch) * patch; z < eye.z + to; z += patch) {
      const d = Math.hypot(x + patch / 2 - eye.x, z + patch / 2 - eye.z);
      if (d > to + slack || d < inner - slack || x < h.minX || z < h.minZ || x + patch > maxX || z + patch > maxZ || r.spots.length >= max * 2 || !this.grown(x, z, patch)) continue;
      r.spots.push(x, z);
    }
  }
  private readonly known = new Map<number, boolean>();
  private grown(x: number, z: number, patch: number): boolean {
    const key = (x + 4096) * 65536 + (z + 4096) * 8 + (patch === 2 ? 0 : patch === 4 ? 1 : 2), was = this.known.get(key); if (was !== undefined) return was;
    let any = false; for (let i = 0; i <= 4 && !any; i++) for (let j = 0; j <= 4 && !any; j++) any = this.course.tall(x + (patch * i) / 4, z + (patch * j) / 4) > 0.08;
    this.known.set(key, any); return any;
  }
}
