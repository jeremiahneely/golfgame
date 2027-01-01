import { NoColorSpace, RepeatWrapping, Vector2, Vector4, type Vector3 } from 'three';
import { StorageArrayTexture, type WebGPURenderer } from 'three/webgpu';
import type { GroundNodes } from './ground';
import { type Node, Fn, globalId, ownUniform, storageTexture, textureStore, uvec2, vec2, wgslFn } from './tsl';
import { TURF } from './turf';

/** Spots along a side of each window, and how wide a spot of each is in metres: the ground underfoot, and the ground out to where a pixel covers far more than one. */
export const KEPT = { size: 1024, spot: [0.016, 0.064], layers: 5 } as const;
/** A window moves on in steps of this many spots, and only once the eye is this many of them from its middle. Work is handed out in squares of 8. */
const STEP = 8, SLACK = 3;
/** The eye's height over the ground, in metres, above which a window is no longer kept. */
const HIGH = [9, 45];
/** A window drawn from nothing takes this many frames. */
const PARTS = 4;

/** What grows at a spot, before anything that depends on where it is seen from or on a closer photograph. */
const LAY = wgslFn(/* wgsl */`
fn layTurf(p: vec2f, spot: f32, area: vec4f, flags: vec4f, mownTint: vec4f, roughTint: vec4f, shapes: texture_2d<f32>, shapesS: sampler, cover: texture_2d_array<f32>, coverS: sampler, noise: texture_2d<f32>, noiseS: sampler) -> mat4x4f {
  let uv = (p - area.xy) * area.zw; let a = textureSampleLevel(shapes, shapesS, uv, 0.0); let b = textureSampleLevel(cover, coverS, uv, 0, 0.0); let g = textureSampleLevel(cover, coverS, uv, 1, 0.0);
  let n1 = noiseAt(noise, noiseS, p, 0); let n2 = freely(noise, noiseS, turned(p, 0.62, -0.78) / 23.1 + vec2f(0.37, 0.82), spot / 23.1); let n3 = textureSampleLevel(noise, noiseS, turned(p, 0.80, 0.60) / 2.97 + vec2f(0.71, 0.23), levelOf(noise, spot / 2.97));
  let poor = step(1.5, mownTint.w); let worn = mownTint.w - 2.0 * poor;
  var wide = vec4f(0.5); var near = vec4f(0.5); if (worn > 0.0) { wide = wearAt(noise, noiseS, p, 0, spot); near = wearAt(noise, noiseS, p, 1, spot); }
  var ill = vec4f(0.0); if (poor > 0.5) { ill = vec4f(blightSeen(p, spot * 0.5), 1.0); }
  let t = turfOf(p, a, b, g, n1, n2, n3, wide, near, flags, vec4f(mownTint.rgb, worn), roughTint, ill);
  // Plain grass, most of a course, is marked by a nothing here, and two more looks are saved where it is read.
  let plain = max(max(t.sand, max(t.duff, t.bald)), max(max(t.dry, t.waste), max(max(t.path, t.prairie), max(t.rock, t.tee)))) < 0.004;
  return mat4x4f(vec4f(sqrt(max(t.color, vec3f(0.0))), select(0.2 + 0.8 * t.sand, 0.0, plain)), vec4f(t.trim, t.green, t.nap * 0.5 + 0.5), vec4f(t.duff, t.bald, t.dry, t.waste), vec4f(t.path, t.prairie, t.rock, select(t.tee * 0.5, 0.5 + 0.5 * t.tarmac, t.path > 0.01)));
}`, [TURF]);
const TUFTS = wgslFn(/* wgsl */`
fn layTufts(p: vec2f, spot: f32, noise: texture_2d<f32>, noiseS: sampler) -> vec4f { return freely(noise, noiseS, turned(p, 0.36, 0.93) / 9.7 + vec2f(0.19, 0.57), spot / 9.7); }`, [TURF]);

/** Reads a spot back. Wrapping round does the rest: a place has the same spot in the picture wherever the window stands. */
export const KEPT_WGSL = /* wgsl */`
// Which window holds a spot, or -1 for neither. Near its edge a window gives way to the next a pixel here and a pixel there, and frame blending evens that out.
fn keptIn(p: vec2f, at: vec4f, half: vec2f, dots: f32) -> i32 {
  let n = max(abs(p.x - at.x), abs(p.y - at.y)); if (n < half.x * (0.8 + 0.2 * dots)) { return 0; }
  let f = max(abs(p.x - at.z), abs(p.y - at.w)); if (f < half.y * (0.8 + 0.2 * dots)) { return 1; } return -1;
}
fn keptAt(t: texture_2d_array<f32>, s: sampler, p: vec2f, window: i32, layer: i32) -> vec4f {
  return textureSampleLevel(t, s, p / select(${(KEPT.size * KEPT.spot[1]).toFixed(3)}, ${(KEPT.size * KEPT.spot[0]).toFixed(3)}, window == 0), window * ${KEPT.layers} + layer, 0.0);
}
fn turfKept(t: texture_2d_array<f32>, s: sampler, p: vec2f, w: i32) -> Turf {
  let c = keptAt(t, s, p, w, 0); let m = keptAt(t, s, p, w, 1); var o: Turf;
  o.color = c.rgb * c.rgb; o.trim = m.r; o.green = m.g; o.nap = m.ba * 2.0 - 1.0; if (c.a <= 0.0) { return o; }
  let u = keptAt(t, s, p, w, 2); let v = keptAt(t, s, p, w, 3); o.sand = clamp(c.a * 1.25 - 0.25, 0.0, 1.0); o.duff = u.r; o.bald = u.g; o.dry = u.b; o.waste = u.a; o.path = v.r; o.prairie = v.g; o.rock = v.b;
  o.tee = clamp(v.a * 2.0, 0.0, 1.0); o.tarmac = clamp(v.a * 2.0 - 1.0, 0.0, 1.0); return o;
}`;

interface Window { /** The corner, in spots. */ x: number; z: number; /** How many parts of it are drawn. */ done: number }

/**
 * The ground's surface, worked out once for each spot and kept in a picture, in two windows that follow the eye. What grows at a spot takes some fifteen reads of the course's maps and is
 * the same in every frame. As the eye moves on, only the strip that comes into a window is worked out.
 */
export class Kept {
  readonly picture: StorageArrayTexture;
  /** The middles of the two windows, and how far each is good on every side: 0 while it is not. */
  readonly at = new Vector4(); readonly half = new Vector2();
  private readonly windows: Window[] = KEPT.spot.map(() => ({ x: 0, z: 0, done: 0 }));
  private readonly corner = ownUniform(new Vector2()); private readonly spot = ownUniform(1); private readonly first = ownUniform(0, 'int'); private readonly job: Node; private state = NaN;

  constructor(private readonly renderer: WebGPURenderer, private readonly ground: GroundNodes) {
    const t = this.picture = new StorageArrayTexture(KEPT.size, KEPT.size, KEPT.layers * 2); t.wrapS = t.wrapT = RepeatWrapping; t.colorSpace = NoColorSpace; t.generateMipmaps = false; t.name = 'kept turf';
    const g = ground, { shapes, shapesS, cover, coverS, noise, noiseS } = g.maps, out = (layer: Node): Node => storageTexture(t).depth(layer);
    this.job = Fn(() => {
      const spot = vec2(globalId.xy).add(this.corner).toVar('spotAt'), p = spot.add(0.5).mul(this.spot).toVar('laidAt'), to = uvec2(spot.mod(KEPT.size)).toVar('laidTo');
      const m = LAY({ p, spot: this.spot, area: g.area, flags: g.flags, mownTint: g.mownTint, roughTint: g.roughTint, shapes, shapesS, cover, coverS, noise, noiseS }).toVar('laid');
      for (let i = 0; i < 4; i++) textureStore(out(this.first.add(i)), to, m.element(i));
      textureStore(out(this.first.add(4)), to, TUFTS({ p, spot: this.spot, noise, noiseS }));
    })().computeKernel([STEP, STEP, 1]);
  }
  /** Works out a piece of a window, `wide` by `deep` spots from a corner. */
  private lay(w: number, x: number, z: number, wide: number, deep: number): void {
    this.corner.value.set(x, z); this.spot.value = KEPT.spot[w]; this.first.value = w * KEPT.layers; this.renderer.compute(this.job, [wide / STEP, deep / STEP, 1]);
  }
  /** Moves the windows with the eye, `high` metres over the ground. */
  follow(eye: Vector3, high: number): void {
    const { size, spot } = KEPT, state = (this.ground.mownTint.value as Vector4).w; let busy = false; if (state !== this.state) { this.state = state; for (const w of this.windows) w.done = 0; }
    for (let i = spot.length - 1; i >= 0; i--) {
      const w = this.windows[i], to = (v: number): number => Math.round(v / spot[i] / STEP) * STEP - size / 2, x = to(eye.x), z = to(eye.z), dx = x - w.x, dz = z - w.z, off = Math.max(Math.abs(dx), Math.abs(dz));
      if (high > HIGH[i] || off > size / 4) w.done = 0;
      if (high <= HIGH[i]) {
        if (w.done < PARTS) { if (!busy) { if (!w.done) { w.x = x; w.z = z; } this.lay(i, w.x, w.z + (w.done++ * size) / PARTS, size, size / PARTS); busy = true; } }
        else if (off > SLACK * STEP) {
          if (dx) this.lay(i, dx > 0 ? w.x + size : x, z, Math.abs(dx), size); if (dz) this.lay(i, x, dz > 0 ? w.z + size : z, size, Math.abs(dz)); w.x = x; w.z = z;
        }
      }
      const good = w.done === PARTS; this.half.setComponent(i, good ? (size / 2 - 2) * spot[i] : 0); if (good) { this.at.setComponent(i * 2, (w.x + size / 2) * spot[i]); this.at.setComponent(i * 2 + 1, (w.z + size / 2) * spot[i]); }
    }
  }
  dispose(): void { this.picture.dispose(); this.job.dispose(); }
}
