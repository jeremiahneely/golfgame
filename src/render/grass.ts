import {
  BufferAttribute, DoubleSide, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshStandardMaterial, Sphere, Vector3, type PerspectiveCamera,
} from 'three';
import type { Course } from '../course/course';
import { rng } from '../physics/types';
import { writePatch } from './patchPattern';
import { MARKS_GLSL } from './marks';
import { GROUND_GLSL, type GroundUniforms } from './ground';

const PATCH = 2;

/** Real blades near the camera, in patches that follow it around. */
export class Grass {
  readonly group = new Group();
  private readonly rings: { mesh: Mesh; offsets: InstancedBufferAttribute; spots: number[]; from: number; to: number; max: number }[] = [];
  private readonly time = { value: 0 };
  private readonly eye = { value: new Vector3() };
  private lastX = 1e9;
  private lastZ = 1e9;

  constructor(private readonly course: Course, uniforms: GroundUniforms, density: number) {
    this.addRing(uniforms, Math.round(5200 * density), 5, 0, 7, 0.0034);
    this.addRing(uniforms, Math.round(2600 * density), 3, 7, 17, 0.0043);
    this.addRing(uniforms, Math.round(520 * density), 1, 17, density > 0.6 ? 40 : 30, 0.0115);
    if (density > 1) this.addRing(uniforms, Math.round(130 * density), 1, 40, 85, 0.03);
  }

  private addRing(uniforms: GroundUniforms, blades: number, tris: number, from: number, to: number, width: number): void {
    const random = rng(blades + tris);
    const verts = tris + 2;
    // x, z: root inside the patch. aBlade: side, height along, lean angle, size.
    const pos = new Float32Array(blades * verts * 3), blade = new Float32Array(blades * verts * 4);
    const index: number[] = [];
    for (let b = 0, v = 0; b < blades; b++) {
      const x = random() * PATCH, z = random() * PATCH, turn = random() * Math.PI * 2, size = 0.55 + 0.75 * random();
      const start = v;
      for (let i = 0; i < verts; i++, v++) {
        const tip = i === verts - 1;
        const up = tip ? 1 : Math.floor(i / 2) / ((verts - 1) / 2);
        pos.set([x, 0, z], v * 3);
        blade.set([tip ? 0 : i % 2 ? 1 : -1, up, turn, size], v * 4);
        if (i >= 2) index.push(start + i - 2, start + i - 1, start + i);
      }
    }
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    // Present so three treats the shader's own normals as smooth.
    g.setAttribute('normal', new BufferAttribute(new Float32Array(pos.length), 3));
    g.setAttribute('aBlade', new BufferAttribute(blade, 4));
    g.setIndex(new BufferAttribute(new Uint32Array(index), 1));
    const side = Math.ceil(to / PATCH) * 2 + 3, max = side * side;
    const offsets = new InstancedBufferAttribute(new Float32Array(max * 4), 4);
    offsets.setUsage(DynamicDrawUsage);
    g.setAttribute('aPatch', offsets);
    g.instanceCount = 0;
    g.boundingSphere = new Sphere(new Vector3(), 1e5);
    const mesh = new Mesh(g, this.material(uniforms, width, from, to));
    mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.layers.set(1);
    this.group.add(mesh);
    this.rings.push({ mesh, offsets, spots: [], from, to, max });
  }

  private material(uniforms: GroundUniforms, width: number, from: number, to: number): MeshStandardMaterial {
    const m = new MeshStandardMaterial({ roughness: 0.85, side: DoubleSide });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uniforms, { uTime: this.time, uEye: this.eye });
      s.vertexShader = s.vertexShader.replace('#include <common>', /* glsl */`#include <common>
attribute vec4 aBlade; attribute vec4 aPatch;
uniform sampler2D uHeight; uniform float uTime; uniform vec3 uEye;
varying vec3 vTint; varying float vUp;
${GROUND_GLSL}
${MARKS_GLSL}`)
        .replace('#include <beginnormal_vertex>', /* glsl */`
vec2 patchCoord = aPatch.z < 0.0 ? position.zx : position.xz;
if (aPatch.w < 0.0) patchCoord.x = 2.0 - patchCoord.x;
vec2 root = aPatch.xy + mod(patchCoord + abs(aPatch.zw), 2.0);
float eyeDist = distance(root, uEye.xz);
Turf turf = turfAt(root);
vec4 edge = texture2D(uFieldA, fieldUv(root));
vec4 clump = texture2D(uNoise, root / 1.7), wide = texture2D(uNoise, root / 7.0);
float tall = mix((0.034 + 0.075 * clump.r * wide.g * 2.0) * (1.0 + 0.5 * uWorn * clump.g), 0.017 + 0.012 * uWorn * clump.g, turf.short_);
tall = mix(tall, 0.10 + 0.13 * clump.g, turf.dry * 0.75);
tall += 0.05 * smoothstep(-0.6, -0.05, edge.b) * (1.0 - turf.sand) * (1.0 - turf.short_);
float keep = (1.0 - smoothstep(0.1, 0.5, turf.sand)) * (1.0 - smoothstep(0.2, 0.7, turf.path)) * (1.0 - turf.waste * max(uLinks * uFescue, step(0.06, clump.a * clump.a))) * (1.0 - turf.green * (1.0 - turf.weed)) * (1.0 - turf.rock * turf.waste) * (1.0 - turf.tee) * (1.0 - turf.duff * 0.85) * (1.0 - turf.bald * 0.9) * (1.0 - turf.prairie) * step(edge.a, -0.35);
keep *= smoothstep(${to.toFixed(1)}, ${(to * 0.62).toFixed(1)}, eyeDist) * step(${(from - 0.5).toFixed(1)}, eyeDist);
keep *= mix(1.0, smoothstep(12.0, 6.0, eyeDist), turf.short_);
// Nothing stands in a divot, and wheels lay the blades flat.
vec4 mk = marksAt(root); keep *= 1.0 - smoothstep(0.12, 0.5, mk.g + mk.a); tall *= 1.0 - 0.72 * clamp(mk.b, 0.0, 1.0);
float len = tall * aBlade.w * keep;
float phase = root.x * 0.7 + root.y * 0.5;
float sway = (sin(uTime * 1.9 + phase) + 0.5 * sin(uTime * 4.3 + phase * 2.1)) * 0.10;
vec2 dir = vec2(cos(aBlade.z), sin(aBlade.z));
vec2 lean = (vec2(cos(wide.r * 9.0), sin(wide.r * 9.0)) * 0.45 + dir * 0.55 + vec2(sway)) * len * 0.75 * aBlade.y * aBlade.y;
// Turn the blade's flat side toward the camera enough to stay visible.
vec2 view = normalize(uEye.xz - root + 1e-4);
vec2 across = normalize(mix(vec2(-dir.y, dir.x), vec2(-view.y, view.x), 0.55) + 1e-4);
float w = ${width.toFixed(4)} * (0.7 + 0.6 * aBlade.w) * (1.0 - 0.85 * aBlade.y * aBlade.y) * (1.0 + eyeDist * 0.02) * step(0.0005, len);
vec3 objectNormal = normalize(vec3(lean.x * 4.0 + dir.x * 0.35, 1.0, lean.y * 4.0 + dir.y * 0.35));
vUp = aBlade.y;
// Every tenth blade or so has dried out.
float seed = fract(aBlade.z * 7.31 + aBlade.w * 13.7 + abs(aPatch.z) * 0.73 + abs(aPatch.w) * 1.17);
vTint = turf.color * (0.75 + 0.5 * clump.b) * (0.72 + 0.6 * seed) * mix(vec3(1.0), vec3(1.9, 1.35, 1.1), step(0.92, seed) * (1.0 - 0.92 * turf.short_));
vTint *= mix(vec3(1.0), mix(vec3(0.86, 1.0, 0.92), vec3(1.14, 1.03, 0.8), fract(seed * 7.7)), 0.8) * napLight(turf.nap, normalize(uEye - vec3(root.x, uEye.y - 1.7, root.y)));
vUp = mix(vUp, 0.45 + vUp * 0.55, turf.short_);`)
        .replace('#include <begin_vertex>', /* glsl */`
float ground = texture2D(uHeight, fieldUv(root)).r;
vec3 transformed = vec3(root.x + across.x * aBlade.x * w + lean.x, ground - 0.004 + len * aBlade.y * (1.0 - 0.2 * aBlade.y), root.y + across.y * aBlade.x * w + lean.y);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTint; varying float vUp;')
        .replace('#include <map_fragment>', 'diffuseColor.rgb = vTint * mix(0.34, 1.42, vUp);')
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 0.6; material.specularF90 = 0.4;')
        .replace('#include <aomap_fragment>', /* glsl */`
#if NUM_DIR_LIGHTS > 0
// Low sun shining through the blades toward the camera.
float glow = pow(max(0.0, dot(normalize(vViewPosition), -directionalLights[0].direction)), 4.0);
reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.1, 1.15, 0.4) * directLight.color * (0.12 + glow * 0.5) * vUp * RECIPROCAL_PI;
#endif`);
    };
    m.customProgramCacheKey = () => `grass${from}`;
    return m;
  }

  dispose(): void { for (const r of this.rings) { r.mesh.geometry.dispose(); (r.mesh.material as MeshStandardMaterial).dispose(); } }

  update(camera: PerspectiveCamera, eye: Vector3, time: number, enabled: boolean): void {
    this.group.visible = enabled && eye.y - this.course.height(eye.x, eye.z) < 22;
    if (!this.group.visible) return;
    this.time.value = time; this.eye.value.copy(eye);
    if (Math.hypot(eye.x - this.lastX, eye.z - this.lastZ) >= 0.5) { this.lay(eye); this.ahead.set(0, 0, 0); }
    // Only what is in view is drawn, so the pick changes when the view turns. A few degrees to spare save doing it every frame.
    const look = camera.getWorldDirection(LOOK), wide = Math.atan(Math.hypot(1, camera.aspect) * Math.tan((camera.fov * Math.PI) / 360));
    if (look.dot(this.ahead) > 0.9986 && Math.abs(wide - this.wide) < 0.02) return;
    this.ahead.copy(look); this.wide = wide;
    // Seen from above, the cone of view covers ground on every side of the eye.
    const flat = Math.hypot(look.x, look.z), lx = look.x / (flat || 1), lz = look.z / (flat || 1), all = flat < 0.5 || wide > 1.2, open = Math.cos(Math.min(1.5, wide / Math.max(0.5, flat) + 0.07));
    for (const r of this.rings) {
      let n = 0; const o = r.offsets.array as Float32Array;
      for (let i = 0; i < r.spots.length; i += 2) {
        const dx = r.spots[i] + 1 - eye.x, dz = r.spots[i + 1] + 1 - eye.z, d = Math.hypot(dx, dz);
        if (!all && d > 4.5 && dx * lx + dz * lz < d * open - 1.6) continue;
        writePatch(o, n++, r.spots[i], r.spots[i + 1], PATCH);
      }
      (r.mesh.geometry as InstancedBufferGeometry).instanceCount = n; r.mesh.visible = n > 0;
      r.offsets.clearUpdateRanges(); if (n) { r.offsets.addUpdateRange(0, n * 4); r.offsets.needsUpdate = true; }
    }
  }
  private readonly ahead = new Vector3();
  private wide = 0;

  /** Lists the patches round the eye that have grass on them. */
  private lay(eye: Vector3): void {
    this.lastX = eye.x; this.lastZ = eye.z;
    const f = this.course.fields, b = this.course.heights;
    const maxX = b.minX + (b.nx - 1) * b.cell, maxZ = b.minZ + (b.nz - 1) * b.cell;
    for (const r of this.rings) {
      let n = 0; r.spots.length = 0;
      const x0 = Math.floor((eye.x - r.to) / PATCH) * PATCH, z0 = Math.floor((eye.z - r.to) / PATCH) * PATCH;
      for (let x = x0; x < eye.x + r.to; x += PATCH) for (let z = z0; z < eye.z + r.to; z += PATCH) {
        const cx = x + 1, cz = z + 1, d = Math.hypot(cx - eye.x, cz - eye.z);
        if (d > r.to + 1.5 || d < r.from - 1.5 || x < b.minX || z < b.minZ || x > maxX - 2 || z > maxZ - 2) continue;
        if (f.water.bilinear(cx, cz) > 1.5 || f.green.bilinear(cx, cz) > 1.5 || f.sand.bilinear(cx, cz) > 1.8 || f.tee.bilinear(cx, cz) > 1.5) continue;
        if (this.course.tall(cx, cz) > 0.5) continue;  // prairie.ts draws the tall grass
        if (r.from > 0 && f.fairway.bilinear(cx, cz) > 1.6) continue;
        if (n < r.max) { r.spots.push(x, z); n++; }
      }
    }
  }
}
const LOOK = new Vector3();
