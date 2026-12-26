import { BufferAttribute, DoubleSide, Group, InstancedBufferGeometry, Matrix4, Mesh, Vector2, Vector3, Vector4, type DataTexture, type PerspectiveCamera } from 'three';
import { IndirectStorageBufferAttribute, StorageInstancedBufferAttribute, type ComputeNode, type WebGPURenderer } from 'three/webgpu';
import type { Course } from '../../course/course';
import { rng } from '../../physics/types';
import type { GroundUniforms } from '../ground';
import type { Body } from '../prairie';
import type { GroundNodes } from './ground';
import { NaturalMaterial } from './material';
import { canopyBands, canopyGeometry, canopyPicture } from './canopy';
import { Fn, If, atomicAdd, atomicStore, atomicMin, attribute, cameraPosition, float, fwidth, max, mix, saturate, smoothstep, instanceIndex, int, sampler, storage, texture, transformNormalToView, uint, uniform, uniformArray, varying, vec2, vec4, wgslFn, type Node } from './tsl';
import { TURF } from './turf';

/** One belt round the eye: how far apart its tufts stand, how many blades each has, points up a blade, and a blade's width at the foot. */
interface Belt { from: number; to: number; gap: number; blades: number; rows: number; width: number; tall: number; mode?: 1 | 2 }
const BODIES = 3, ROOM = 60000;

/**
 * Decides what stands on one square of the belt's grid. Column 0: where, and how long. Column 1: colour and a number of its own.
 * Column 2: which way it is pushed, how tall the prairie is here (0 for lawn) and how close it was mown. Column 3: 1 to keep it.
 */
const SOW = wgslFn(/* wgsl */`
fn sow(cell: vec2f, gap: f32, ring: vec4f, mode: f32, eye: vec3f, look: mat4x4f, focus: vec3f, b0: vec4f, b1: vec4f, b2: vec4f, area: vec4f, flags: vec4f, mownTint: vec4f, roughTint: vec4f, window: vec4f,
  shapes: texture_2d<f32>, shapesS: sampler, cover: texture_2d_array<f32>, coverS: sampler, noise: texture_2d<f32>, noiseS: sampler, height: texture_2d<f32>, heightS: sampler, marks: texture_2d_array<f32>, marksS: sampler) -> mat4x4f {
  let none = mat4x4f(); let near = cell - floor(cell / 4096.0) * 4096.0; let h = hash21(near + 0.37); let h2 = hash21(near.yx + 17.71); let h3 = hash21(near + 91.13);
  let p = (cell + vec2f(h, h2)) * gap; let off = eye.xz - p; let d = length(off);
  if (mode == 2.0) { if (d > ring.y || d < ring.x) { return none; } }
  else if (d > ring.y * (1.0 - 0.16 * h3) || d < ring.x * (1.0 - 0.16 * h3)) { return none; }
  let uv = (p - area.xy) * area.zw; if (any(uv < vec2f(0.002)) || any(uv > vec2f(0.998))) { return none; }
  let y = textureSampleLevel(height, heightS, uv, 0.0).r; let q = look * vec4f(p.x, y + 0.1, p.y, 1.0); let slack = 0.9 + ring.w * 1.3 + select(0.0, gap, mode == 2.0);
  // A tuft reaches some way (slack) past its foot. The first row's length turns that into widths of the picture, whichever way the eye faces.
  let wide = length(vec3f(look[0].x, look[1].x, look[2].x));
  if (d > 1.5 && (q.w < -slack || abs(q.x) > q.w * 1.03 + slack * wide * 1.2 || q.y < -q.w * 1.03 - slack * 2.0 - 0.6)) { return none; }
  let a = textureSampleLevel(shapes, shapesS, uv, 0.0); let b = textureSampleLevel(cover, coverS, uv, 0, 0.0); let g = textureSampleLevel(cover, coverS, uv, 1, 0.0);
  let n1 = noiseAt(noise, noiseS, p, 0); let n2 = noiseAt(noise, noiseS, p, 1); let n3 = noiseAt(noise, noiseS, p, 2); 
  var broad = vec4f(0.5); var close = vec4f(0.5); if (mownTint.w > 0.0) { broad = wearAt(noise, noiseS, p, 0, 0.0); close = wearAt(noise, noiseS, p, 1, 0.0); }
  let t = turfOf(p, a, b, g, n1, n2, n3, broad, close, flags, mownTint, roughTint);
  if (a.a > -0.35 || t.green > 0.4 || t.sand > 0.4 || t.path > 0.4) { return none; }
  let clump = textureSampleLevel(noise, noiseS, turned(p, 0.88, 0.47) / 1.71, 0.0); var push = vec2f(0.0); var len = 0.0; var deep = 0.0; var color = t.color;
  let outer = smoothstep(ring.z, ring.z * 0.7, d);
  if (t.prairie > 0.3) {
    if (mode == 1.0) { return none; }
    // Tall grass needs far fewer tufts than lawn, and they part round whoever stands in them, under the eye, and where they would hide the golfer.
    if (h3 > ring.w) { return none; }
    deep = t.deep; len = deep * (0.55 + 0.75 * n3.r) * (0.8 + 0.45 * h) * (1.0 - flags.x * mix(0.75 * smoothstep(0.72, 0.95, deep), 0.5 * smoothstep(0.8, 1.05, deep), flags.y));
    for (var i = 0; i < 3; i++) { let body = select(select(b2, b1, i == 1), b0, i == 0); let r = p - body.xy; let l = length(r); let s = 1.0 - smoothstep(body.z * 0.55, body.z, l); push += r / max(l, 0.05) * s * 0.55; len *= 1.0 - 0.8 * s; }
    len *= 1.0 - 0.9 * (1.0 - smoothstep(0.8, 2.2, d)); let way = focus.xz - eye.xz; let along = clamp(dot(-off, way) / max(dot(way, way), 0.01), 0.0, 1.0); let side = length(-off - way * along);
    len = mix(min(len, max(0.1, mix(eye.y, focus.y, along) - y - 0.3)), len, smoothstep(0.7, 1.7, side)); if (mode != 2.0) { len *= smoothstep(ring.y, ring.y * 0.72, d) * step(100.0, ring.y) + step(ring.y, 100.0); }
  } else {
    if (mode == 2.0 || ring.x > 50.0) { return none; }
    // Rough stands in clumps, longest where no mower comes. Close-cut turf is only a nap, and is drawn no further than it can be made out.
    let wild = 0.030 + 0.085 * clump.r * n2.g * 1.7 + 0.02 * h3; len = mix(wild * (1.0 + 0.5 * mownTint.w * clump.g), 0.012 + 0.010 * mownTint.w * clump.g, t.trim); len = mix(len, 0.09 + 0.14 * clump.g, t.dry * 0.75); len += 0.05 * smoothstep(-0.6, -0.05, a.b) * (1.0 - t.sand) * (1.0 - t.trim);
    let scrap = t.waste * max(flags.x * flags.y, step(0.07, clump.a * clump.a));
    if (h3 < max(max(max(t.duff * 0.85, t.bald * 0.92), scrap), max(t.rock * t.waste, t.tee * 0.5))) { return none; }
    if (t.trim > 0.5 && (d > 7.0 || (t.tee > 0.6 && d > 5.0))) { return none; }
    len *= mix(outer, smoothstep(7.0, 3.5, d), t.trim); push = (vec2f(n2.a, n3.a) - 0.5) * 1.3 + (clump.gb - 0.5) * 0.9;
    for (var i = 0; i < 3; i++) { let body = select(select(b2, b1, i == 1), b0, i == 0); if (body.w > 0.5) { let r = p - body.xy; let s = smoothstep(0.075, 0.02, length(r)); push += r * 12.0 * s; len *= 1.0 - 0.6 * s; } }
    color *= napLight(t.nap, normalize(vec3f(off.x, eye.y - y, off.y))); color *= 0.74 + 0.56 * clump.b;
  }
  if (d < 36.0) { let mk = marksAt(marks, marksS, window, p); if (mk.g + mk.a > 0.35) { return none; } len *= 1.0 - 0.75 * clamp(mk.b, 0.0, 1.0); }
  if (len < 0.004) { return none; }
  // Tall patches keep their height instead of shrinking into the ground. The outer ring fades in coverage.
  let handover = smoothstep(ring.z * 0.88, ring.z * 1.12, d);
  let patchFade = select(smoothstep(15.0, 19.0, d) * (1.0 - handover), handover * (1.0 - smoothstep(ring.z * 2.3, ring.z * 2.9, d)), ring.y > ring.z * 1.5);
  let coverFade = select(t.trim, patchFade, mode == 2.0);
  // Keep the wide proxy out of mown grass, bunkers, water and paths. Its root has already
  // been checked; a proxy beside a boundary has a narrower footprint than an interior patch.
  if (mode == 2.0) {
    let boundary = max(max(max(a.r, a.g), max(a.b, a.a)), max((b.r - 0.5) * 8.0, (g.g - 0.5) * 6.0));
    push.x = clamp(-boundary / max(gap * 0.75, 0.01), 0.35, 1.0);
  }
  return mat4x4f(vec4f(p.x, y, p.y, len), vec4f(color, h), vec4f(push, deep, coverFade), vec4f(1.0));
}`, [TURF]);

/** Bends one point of one blade. Column 0: where. Column 1: which way it faces. Column 2: its colour, and how high up the blade it is. */
const BLADE = wgslFn(/* wgsl */`
fn blade(root: vec4f, tone: vec4f, state: vec4f, blade: vec4f, kind: vec2f, eye: vec3f, time: f32, width: f32, spread: f32, gust: vec4f, wind: vec4f, flags: vec4f, noise: texture_2d<f32>, noiseS: sampler) -> mat4x4f {
  let turn = blade.z + tone.w * 6.2832; let dir = vec2f(cos(turn), sin(turn)); let toEye = eye.xz - root.xz; let d = length(toEye); let tall = step(0.01, state.z); let u = blade.y; let curve = u * u;
  let seed = fract(blade.z * 7.31 + tone.w * 13.7 + blade.w * 3.1); let stem = kind.x * tall; let len = root.w * blade.w * mix(1.0, 1.0 + 0.3 * stem, tall);
  let blow = textureSampleLevel(noise, noiseS, (root.xz - gust.xy) / 47.0, 0.0).r;
  // Gusts cross tall grass as waves. Lawn only shivers.
  let bend = mix(0.05 + 0.10 * wind.z * blow * 2.0, wind.z * (0.18 + 1.15 * smoothstep(0.3, 0.8, blow)), tall) + sin(time * (2.1 + seed) + root.x * 0.9 + root.z * 0.7 + seed * 6.0) * (0.025 + 0.06 * wind.z);
  let lean = mix(0.35 + 0.8 * seed, mix(0.16 + 0.5 * seed, 0.10, stem), tall); let sweep = (dir * lean * mix(u, curve, 0.65) + state.xy * curve + wind.xy * bend * curve) * len;
  let across = normalize(mix(vec2f(-dir.y, dir.x), vec2f(-toEye.y, toEye.x) / max(d, 0.01), 0.6) + 1e-4);
  var thick = width * (0.65 + 0.7 * seed) * (1.0 + d * 0.012) * mix(1.0 - 0.75 * curve, mix(1.0 - 0.55 * u, select(0.4, 1.5, u > 0.8), stem), tall) * mix(1.0, select(1.25, 1.7, width < 0.004), tall) * mix(1.0, 0.72, state.w); 
  let foot = root.xz + dir * kind.y * spread * mix(1.0, 2.2, tall); let drop = 1.0 - 0.18 * u * min(1.0, lean + length(state.xy)) - 0.3 * bend * bend * u;
  let at = vec3f(foot.x + across.x * blade.x * thick + sweep.x, root.y - 0.004 - 0.02 * tall + len * u * drop, foot.y + across.y * blade.x * thick + sweep.y);
  // A blade is folded along its middle, so its two halves catch the light differently.
  let n = normalize(vec3f(sweep / max(len, 0.004) * 0.7 + dir * 0.42 + across * blade.x * 0.4, 0.95).xzy);
  var c = tone.rgb * (0.68 + 0.64 * seed);
  if (tall > 0.5) {
    c = mix(c * vec3f(0.78, 1.12, 0.62), c, smoothstep(0.1, 0.75, u + (seed - 0.5) * 0.5)) * (0.9 + 0.8 * (blow - 0.5) * wind.z);
    let ripe = mix(lin(206., 178., 122.), select(lin(196., 160., 128.), lin(168., 112., 76.), seed < 0.5), 0.55); c = mix(c, ripe, stem * (0.35 + 0.45 * smoothstep(0.55, 0.9, u)));
    c = mix(c, mix(mix(lin(214., 186., 120.), mix(lin(178., 142., 98.), lin(140., 88., 60.), smoothstep(0.62, 0.86, state.z)), parkOf(flags)), lin(188., 150., 102.), flags.x), flags.y * (1.0 - flags.x * smoothstep(0.34, 0.6, state.z)) * smoothstep(0.25, 0.8, u) * 0.6);
  } else {
    // Cool and warm blades mix, their tips are paler, and one in ten or so has dried.
    c *= mix(vec3f(1.0), mix(vec3f(0.8, 1.0, 0.86), vec3f(1.2, 1.05, 0.72), fract(seed * 7.7)), 0.85 - 0.4 * state.w); c = mix(c, vec3f(dot(c, vec3f(0.3, 0.6, 0.1))) * vec3f(2.2, 1.75, 0.95), step(0.9, seed) * (1.0 - 0.9 * state.w) * smoothstep(0.1, 0.7, u));
  }
  return mat4x4f(vec4f(at, 1.0), vec4f(n, 0.0), vec4f(c, mix(u, 0.5 + 0.5 * u, state.w)), vec4f(0.0));
}`, [TURF]);


// A clump is represented by a textured volume, not by widening a handful of visible blades.
// Its shade and bend are coarse and coherent, and its silhouette stays tall up to the last fade.
const PATCH = wgslFn(/* wgsl */`
fn canopyPatch(root: vec4f, tone: vec4f, state: vec4f, card: vec4f, gap: f32, time: f32, gust: vec4f, wind: vec4f, flags: vec4f, area: vec4f, noise: texture_2d<f32>, noiseS: sampler, terrain: texture_2d<f32>, terrainS: sampler) -> mat4x4f {
  let u = card.x; let v = card.y; let turn = card.z + tone.w * 6.2832; let dir = vec2f(cos(turn), sin(turn)); let across = vec2f(-dir.y, dir.x);
  let span = gap * (1.28 + 0.32 * tone.w) * state.x; let high = root.w * (0.93 + 0.15 * tone.w);
  let windWave = textureSampleLevel(noise, noiseS, (root.xz - gust.xy) / 47.0, 0.0).r;
  let bend = wind.xy * wind.z * (0.12 + 0.24 * windWave + 0.04 * sin(time * 1.7 + root.x * 0.3 + root.z * 0.2)) * high;
  let up = mix(v, 0.47 + 0.48 * v, card.w);
  let at = root.xz + dir * (u - 0.5) * span + across * (v - 0.5) * span * card.w * 0.85 + bend * up * up;
  let n = normalize(vec3f(across * (u - 0.5) * 0.48 + dir * (0.18 - 0.36 * v), 0.96).xzy);
  let c = mix(tone.rgb, mix(lin(202., 176., 118.), lin(168., 128., 89.), parkOf(flags)), flags.y * 0.20 * smoothstep(0.4, 0.95, up));
  // Ground every side of a wide patch on the local slope, not only its centre.
  let ground = textureSampleLevel(terrain, terrainS, clamp((at - area.xy) * area.zw, vec2f(0.002), vec2f(0.998)), 0.0).r;
  return mat4x4f(vec4f(at.x, ground - 0.045 + high * up, at.y, 1.0), vec4f(n, up), vec4f(c * (0.9 + 0.2 * tone.w), state.w), vec4f(select(u, 1.0-u, tone.w > 0.5), v, 0., 0.));
}`, [TURF]);

/**
 * Apple's browser engine, which every browser on an iPhone uses. Before Safari 27.3, drawing again and again with a count that the graphics card
 * wrote itself could hang it. There the count is read back and the draw is an ordinary one, a frame or two behind.
 */
const APPLE = typeof navigator !== 'undefined' && !!navigator.vendor?.startsWith('Apple');

class Ring {
  private readonly counter: IndirectStorageBufferAttribute; private readonly room: number; private asking = false; private again = false;
  readonly mesh: Mesh; readonly jobs: ComputeNode[]; private readonly corner = uniform(new Vector2()); readonly side: number;
  constructor(readonly belt: Belt, grass: GpuGrass) {
    const { from, to, gap, blades, rows, width } = belt, side = this.side = Math.ceil((to * 2) / gap / 16) * 16, room = Math.min(ROOM, Math.ceil(side * side * (belt.mode === 2 ? 0.8 : 0.42))), g = belt.mode === 2 ? canopyGeometry() : tuft(blades, rows, gap), g3 = grass.nodes;
    const draw = new IndirectStorageBufferAttribute(new Uint32Array([g.index!.count, 0, 0, 0, 0]), 5), count = storage(draw, 'uint', 5).toAtomic();
    const cells = new StorageInstancedBufferAttribute(room * 3, 4), out = storage(cells, 'vec4', room * 3), corner = this.corner;
    const height = texture(g3.height.value).level(0);
    const sow = Fn(() => {
      const i = instanceIndex, cell = vec2(float(i.mod(uint(side))), float(i.div(uint(side)))).add(corner);
      const s = SOW({ cell, gap: float(gap), ring: vec4(from, to, grass.reach, belt.tall), mode: float(belt.mode ?? 0), eye: grass.eye, look: grass.look, focus: grass.focus, b0: grass.bodies.element(int(0)), b1: grass.bodies.element(int(1)), b2: grass.bodies.element(int(2)), area: g3.area, flags: g3.flags, mownTint: g3.mownTint, roughTint: g3.roughTint, window: g3.window, ...g3.maps, height, heightS: sampler(height) }).toVar('tuft');
      If(s.element(3).x.greaterThan(0.5), () => { const n = atomicAdd(count.element(uint(1)), uint(1)).toVar(); If(n.lessThan(uint(room)), () => { const k = n.mul(3).toVar(); out.element(k).assign(s.element(0)); out.element(k.add(1)).assign(s.element(1)); out.element(k.add(2)).assign(s.element(2)); }); });
    })().compute(side * side, [8, 8, 1] as never);
    const reset = Fn(() => { atomicStore(count.element(uint(1)), uint(0)); })().compute(1); // The patch grid can be almost completely visible from above. Clamp its indirect instance count
    // to the written storage even when the budget is saturated; no unwritten instances are drawn.
    const bound = belt.mode === 2 ? Fn(() => { atomicMin(count.element(uint(1)), uint(room)); })().compute(1) : null;
    this.jobs = (bound ? [reset, sow, bound] : [reset, sow]) as ComputeNode[];

    const m = new NaturalMaterial(), k = instanceIndex.mul(3), read = storage(cells, 'vec4', room * 3).toReadOnly(), noise = g3.noise;
    // The counter may run past the end when the whole belt is in view from above. What was not written is drawn as nothing.
    if (belt.mode === 2 && grass.canopy) {
      const b = PATCH({ root: read.element(k), tone: read.element(k.add(1)), state: read.element(k.add(2)), card: attribute('aCanopy', 'vec4'), gap: uniform(gap), time: grass.time, gust: g3.gust, wind: g3.wind, flags: g3.flags, area: g3.area, noise, noiseS: sampler(noise), terrain: height, terrainS: sampler(height) }).toVar('canopyPlaced');
      m.side = DoubleSide; m.alphaToCoverage = true; m.positionNode = Fn(() => b.element(0).xyz)();
      const face = varying(b.element(1), 'vCanopyFace'), tint = varying(b.element(2), 'vCanopyTint'), at = varying(b.element(3).xy, 'vCanopyUv');
      const pic = texture(grass.canopy, at).toVar(), cut = pic.a.sub(0.28).div(max(fwidth(pic.a), 0.04)).add(0.5);
      // At minification, retain the pixel's average coverage instead of thresholding it away.
      const coverage = saturate(mix(cut, pic.a, smoothstep(0.8, 2.5, fwidth(at).length().mul(64)))).mul(tint.w).toVar();
      m.maskNode = coverage.greaterThan(0.035); m.opacityNode = coverage;
      const c = tint.xyz.mul(pic.r).mul(face.w.mul(0.42).add(0.77));
      m.colorNode = vec4(c, 1); m.normalNode = transformNormalToView(face.xyz.normalize()); m.roughnessNode = float(0.85); m.metalnessNode = float(0); m.specularNode = float(0.28); m.edgeNode = float(0.12); m.aoNode = face.w.mul(0.28).add(0.75);
      m.throughNode = c.mul(vec4(1.1, 1.2, 0.42, 1).xyz).mul(0.55);
    } else {
      const b = BLADE({ root: read.element(k), tone: read.element(k.add(1)), state: read.element(k.add(2)), blade: attribute('aBlade', 'vec4'), kind: attribute('aKind', 'vec2'), eye: cameraPosition, time: grass.time, width: uniform(width), spread: uniform(gap), gust: g3.gust, wind: g3.wind, flags: g3.flags, noise, noiseS: sampler(noise) }).toVar('bent');
      m.side = DoubleSide; m.positionNode = Fn(() => b.element(0).xyz)(); const tint = varying(b.element(2), 'vBlade'), n = varying(b.element(1).xyz, 'vLean'), up = tint.w;
      m.colorNode = vec4(tint.xyz.mul(up.sqrt().mul(1.02).add(0.3)), 1); m.normalNode = transformNormalToView(n.normalize()); m.roughnessNode = float(0.62); m.metalnessNode = float(0); m.specularNode = up.mul(0.75); m.edgeNode = float(0.3); m.aoNode = up.mul(0.6).add(0.45);
      m.throughNode = tint.xyz.mul(vec4(1.1, 1.2, 0.42, 1).xyz).mul(up.mul(0.9).add(0.1));
    }
    this.counter = draw; this.room = room; if (APPLE) g.instanceCount = 0; else g.setIndirect(draw);
    this.mesh = new Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.layers.set(1); this.mesh.matrixAutoUpdate = false;
  }
  /** Asks how many tufts were planted. Those left over from the frame before stand where grass stood then, so a late answer shows only as a blade or two. */
  recount(r: WebGPURenderer): void {
    if (!APPLE) return; if (this.asking) { this.again = true; return; }
    this.asking = true; this.again = false;
    r.getArrayBufferAsync(this.counter).then((b) => { (this.mesh.geometry as InstancedBufferGeometry).instanceCount = Math.min(this.room, new Uint32Array(b as ArrayBuffer)[1]); }, () => {}).finally(() => { this.asking = false; if (this.again) this.recount(r); });
  }
  aim(eye: Vector3): void { const g = this.belt.gap; this.corner.value.set(Math.floor(eye.x / g) - this.side / 2, Math.floor(eye.z / g) - this.side / 2); }
  dispose(): void { this.mesh.geometry.dispose(); (this.mesh.material as NaturalMaterial).dispose(); for (const j of this.jobs) (j as unknown as { dispose(): void }).dispose(); }
}

function tuft(blades: number, rows: number, gap: number): InstancedBufferGeometry {
  const random = rng(Math.round(gap * 1000) + 3), verts = rows * 2 - 1, n = blades * verts, blade = new Float32Array(n * 4), kind = new Float32Array(n * 2), index: number[] = []; let v = 0;
  for (let b = 0; b < blades; b++) {
    const stem = b % 4 === 3 ? 1 : 0, turn = (b / blades) * 6.2832 + random(), size = 0.6 + 0.55 * random(), out = Math.sqrt((b + 0.5) / blades) * 0.75, first = v;
    for (let i = 0; i < verts; i++, v++) { const tip = i === verts - 1; blade.set([tip ? 0 : i % 2 ? 1 : -1, tip ? 1 : (i >> 1) / (rows - 1), turn, size], v * 4); kind.set([stem, out], v * 2); if (i >= 2) index.push(...(i % 2 ? [first + i - 1, first + i - 2, first + i] : [first + i - 2, first + i - 1, first + i])); }
  }
  const g = new InstancedBufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aBlade', new BufferAttribute(blade, 4)); g.setAttribute('aKind', new BufferAttribute(kind, 2)); g.setIndex(new BufferAttribute(new Uint16Array(index), 1)); return g;
}

/**
 * Rough, the nap of fairways underfoot, and prairie and fescue to shoulder height. The graphics card itself plants it, straight from the course's
 * maps, whenever the eye moves: it looks at every square of successive grids, each coarser than the last, keeps those in view that grass grows on, and draws
 * exactly as many tufts as it kept. Nothing about single blades is ever sent to it.
 */
export class GpuGrass {
  readonly group = new Group(); private readonly rings: Ring[];
  readonly eye = uniform(new Vector3()); readonly look = uniform(new Matrix4()); readonly focus = uniform(new Vector3()); readonly time = uniform(0); readonly reach: number; readonly canopy: DataTexture | null;
  private readonly spots = Array.from({ length: BODIES }, () => new Vector4(1e6, 1e6, 1, 0)); readonly bodies: Node = uniformArray(this.spots as never, 'vec4'); private seen = '';

  constructor(private readonly renderer: WebGPURenderer, private readonly course: Course, private readonly uniforms: GroundUniforms, readonly nodes: GroundNodes, density: number) {
    const k = Math.sqrt(0.8 / density), far = density > 0.6 ? 55 : density > 0.35 ? 36 : 22; this.reach = far; this.canopy = course.prairie ? canopyPicture() : null;
    const belts: Belt[] = [{ from: 0, to: 7.5, gap: 0.048 * k, blades: 4, rows: 3, width: 0.0021 * k, tall: density > 0.35 ? 0.2 : 0.15 }, { from: 7.5, to: 20, gap: 0.115 * k, blades: 6, rows: 2, width: 0.0075 * k, tall: 0.38 }, { from: 20, to: far, gap: 0.27 * k, blades: 7, rows: 2, width: 0.024 * k, tall: 0.7, mode: course.prairie ? 1 : undefined }];
    if (course.prairie) for (const b of canopyBands(far, density)) belts.push({ ...b, blades: 0, rows: 0, width: 0, tall: 1, mode: 2 }); (uniforms.uGust.value as Vector4).w = course.prairie ? far * 2.9 : far;
    this.rings = belts.map((b) => new Ring(b, this)); for (const r of this.rings) this.group.add(r.mesh);
  }
  update(camera: PerspectiveCamera, time: number, dt: number, wind: { windX: number; windZ: number }, bodies: readonly Body[], focus: Vector3): void {
    const eye = camera.position, speed = Math.hypot(wind.windX, wind.windZ), gust = this.uniforms.uGust.value as Vector4, blow = this.uniforms.uWind.value as Vector4;
    // Waves travel a little slower than the wind. The pattern repeats, so the distance can too.
    gust.x = (gust.x + wind.windX * 0.85 * dt) % 47; gust.y = (gust.y + wind.windZ * 0.85 * dt) % 47; blow.set(wind.windX / (speed || 1), wind.windZ / (speed || 1), Math.min(1, 0.12 + speed / 11), 0); this.time.value = time;
    this.group.visible = eye.y - this.course.height(eye.x, eye.z) < (this.course.prairie ? 70 : 28); if (!this.group.visible) return;
    this.spots.forEach((v, i) => { const b = bodies[i]; if (b) v.set(b.x, b.z, b.r, b.r < 0.6 ? 1 : 0); else v.set(1e6, 1e6, 1, 0); });
    this.focus.value.copy(focus); this.eye.value.copy(eye); this.look.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    // Only a change of view, or of who stands in the grass, plants it afresh.
    const now = [...this.look.value.elements.map((v: number) => v.toFixed(3)), ...bodies.flatMap((b) => [b.x.toFixed(2), b.z.toFixed(2)]), (this.uniforms.uMarksAt.value as Vector4).x].join(); if (now === this.seen) return; this.seen = now;
    for (const r of this.rings) { r.aim(eye); this.renderer.compute(r.jobs as never); r.recount(this.renderer); }
  }
  dispose(): void { for (const r of this.rings) r.dispose(); this.canopy?.dispose(); }
}
