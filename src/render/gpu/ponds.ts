import { Frustum, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix4, PerspectiveCamera, Plane, RepeatWrapping, Vector2, Vector3, Vector4, WebGPUCoordinateSystem, type Mesh, type Scene, type Texture } from 'three';
import { NodeMaterial, RenderTarget, type WebGPURenderer } from 'three/webgpu';
import type { Course } from '../../course/course';
import type { GroundUniforms } from '../ground';
import { MIRROR } from '../scatter';
import { rippleNormals } from '../sky';
import { airOf } from '../sun';
import { live } from './material';
import { pondSheets } from '../water';
import type { GroundNodes } from './ground';
import { finer } from './steady';
import { Fn, cameraPosition, dFdx, dFdy, positionWorld, sampler, texture, uniform, vec3, vec4, wgslFn } from './tsl';
import { TURF } from './turf';

const POND = wgslFn(/* wgsl */`
fn pondSurface(w: vec3f, eye: vec3f, sun: vec3f, sunColor: vec3f, dx: vec2f, dy: vec2f, t: f32, wind: vec2f, still: f32, ring: vec4f, seen: vec4f, area: vec4f, mirror: texture_2d<f32>, mirrorS: sampler, ripple: texture_2d<f32>, rippleS: sampler, shapes: texture_2d<f32>, shapesS: sampler, cover: texture_2d_array<f32>, coverS: sampler, height: texture_2d<f32>, heightS: sampler, noise: texture_2d<f32>, noiseS: sampler) -> vec4f {
  let p = w.xz; let toEye = eye - w; let dist = length(toEye); let v = toEye / dist; let uv = (p - area.xy) * area.zw; let foot = max(length(dx), length(dy));
  let shore = textureSampleLevel(shapes, shapesS, uv, 0.0).a; let depth = max(0.0, w.y - textureSampleLevel(height, heightS, uv, 0.0).r); let light = 1.0 - 0.78 * textureSampleLevel(cover, coverS, uv, 0, 0.0).a;
  let speed = length(wind); let drift = select(vec2f(0.86, 0.51), wind / max(speed, 0.01), speed > 0.01); let weather = textureSampleLevel(noise, noiseS, turned(p - drift * t * 0.55, 0.83, 0.56) / 61.7, 0.0); let near = textureSampleLevel(noise, noiseS, turned(p - drift * t * 0.8, 0.71, -0.7) / 17.2, 0.0);
  // Gusts darken the water in patches. Between them, and in the lee of the bank, it lies smooth.
  let gust = smoothstep(0.34, 0.72, weather.r * 0.65 + near.g * 0.35) * clamp(0.25 + speed / 7.0, 0.25, 1.0) * mix(1.0, 0.3, still) * mix(0.35, 1.0, smoothstep(0.0, 7.0, shore));
  let q = p + (weather.gb - 0.5) * 7.0; let calm = 0.012 + 0.11 * gust;
  let a = textureSampleGrad(ripple, rippleS, turned(q - drift * t * 0.16, 0.94, 0.33) / 2.61, dx / 2.61, dy / 2.61).xy * 2.0 - 1.0; let b = textureSampleGrad(ripple, rippleS, turned(q - drift * t * 0.24, 0.64, -0.77) / 7.18, dx / 7.18, dy / 7.18).xy * 2.0 - 1.0; let c0 = textureSampleGrad(ripple, rippleS, turned(q - drift * t * 0.11, 0.36, 0.93) / 0.917, dx / 0.917, dy / 0.917).xy * 2.0 - 1.0;
  var tilt = (a + b * 1.1 + c0 * 0.55) * calm; let away = p - ring.xy; let rr = length(away); let age = t - ring.z;
  if (age > 0.0 && age < 9.0) { tilt += normalize(away + 1e-4) * sin((rr - age * 1.5) * 11.0) * exp(-abs(rr - age * 1.5) * 1.6) * exp(-age * 0.8) * ring.w * 0.4; }
  let n = normalize(vec3f(tilt.x, 1.0, tilt.y)); let facing = clamp(dot(v, n), 0.002, 1.0); let fresnel = 0.0204 + 0.9796 * pow(1.0 - facing, 5.0);
  // Ripples smear what is mirrored up and down much more than sideways.
  let at = seen.xy / seen.w; let blur = clamp(log2(1.0 + (calm * 26.0 + smoothstep(20.0, 160.0, dist) * 1.5)), 0.0, 4.0); var sky = vec3f(0.0); let fall = calm * 0.10;
  for (var i = -2; i <= 2; i++) { let k = f32(i); sky += textureSampleLevel(mirror, mirrorS, clamp(at + tilt * vec2f(0.05, 0.11) + vec2f(0.0, k * fall * 0.4), vec2f(0.002), vec2f(0.998)), blur).rgb * (0.3 - 0.05 * k * k); }
  let ray = refract(-v, n, 1.0 / 1.333); let travel = min(15.0, depth / max(0.12, -ray.y)); let under = p + ray.xz * travel; let gone = exp(-travel * vec3f(1.15, 0.66, 0.56));
  let mud = textureSampleLevel(noise, noiseS, under / 1.2, 0.0); let bed = lin(106., 95., 73.) * (0.6 + 0.8 * mud.r); let dance = pow(max(0.0, 0.5 + 0.25 * (sin(dot(under, vec2f(12.4, 5.9)) + a.x * 1.8 + t * 0.9) + sin(dot(under, vec2f(-5.1, 13.5)) + b.y * 2.1 - t * 0.65))), 8.0);
  // Parkland ponds are green with algae, a little more so in some corners than others.
  let murk = mix(vec3f(0.021, 0.040, 0.024), vec3f(0.036, 0.052, 0.026), weather.a); let day = 0.26 + 2.04 * pow(light, 1.4); let body = bed * gone * day * (1.0 + dance * 0.5 * exp(-depth * 2.0) * light) + murk * (1.0 - gone) * day;
  let h = normalize(v + sun); let nh = max(dot(n, h), 0.0); let rough = 0.05 + 0.07 * gust + smoothstep(15.0, 150.0, dist) * 0.08; let a2 = rough * rough; let den = nh * nh * (a2 - 1.0) + 1.0;
  let glint = min(16.0, a2 / max(3.14159 * den * den, 1e-5) * (0.0204 + 0.9796 * pow(1.0 - max(dot(v, h), 0.0), 5.0)) * 8.6 * light * 0.25);
  // A line of scum and wet at the very edge, then clear shallows.
  return vec4f(mix(body, sky, fresnel) + sunColor * glint, smoothstep(-0.12, 0.25, shore) * smoothstep(0.0, 0.09, depth));
}`, [TURF]);

/** Ponds: the world upside down in them, broken by ripples that gusts drive across, and a muddy bed that shows through at the edge. */
export class GpuPonds {
  readonly meshes: Mesh[]; /** The outline of each pond, pulled tight round it, as x and z. */ private readonly outlines: number[][]; /** Some hundred spots of water of each, as x and z, to tell how far off it is. */ private readonly spots: number[][]; private readonly target: RenderTarget; private readonly mirror = new PerspectiveCamera(); private readonly into = uniform(new Matrix4()); private readonly time = uniform(0); private readonly wind = uniform(new Vector2(2, 1)); private readonly ring = uniform(new Vector4(0, 0, -100, 0));
  private readonly ripple: Texture; private level = 0; /** The level and the lens that the last mirrored picture was drawn for, and the part of it that was drawn. */ private drawn = { level: 0, fov: 0, part: [0, 0, 0, 0] }; private readonly seen = new Matrix4(); private age = 99; private readonly frustum = new Frustum(); private readonly plain: { value: number };

  constructor(course: Course, u: GroundUniforms, g: GroundNodes, sun: Vector3, private size: number) {
    this.mirror.layers.enable(MIRROR);
    // With as many samples as the scene, a phone's small mirror can use the shaders already built for it instead of a second set.
    this.plain = u.uPlain as { value: number }; const t = this.target = new RenderTarget(16, 16, { samples: size < 700 ? 4 : 0, storeMultisampledColorBuffer: false, storeMultisampledDepthBuffer: false, type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter }), r = this.ripple = rippleNormals(); r.wrapS = r.wrapT = RepeatWrapping;
    const m = new NodeMaterial(), mirror = texture(t.texture), ripple = texture(r); m.transparent = true;
    // The mirrored picture is looked up where the mirrored ray is 40 m past the water. From where it was drawn that is the same spot as the water itself, and after a step from there it is where the trees on the far bank have gone.
    const past = positionWorld.add(positionWorld.sub(cameraPosition).normalize().mul(vec3(40, -40, 40)));
    const c = Fn(() => POND({ w: positionWorld, eye: cameraPosition, sun: uniform(sun), sunColor: live({ value: airOf(course.data).light.color }, 'color').mul(live(airOf(course.data).look, 'vec4').z), dx: dFdx(positionWorld.xz).mul(finer), dy: dFdy(positionWorld.xz).mul(finer), t: this.time, wind: this.wind, still: uniform(course.data.look?.stillWater ? 1 : 0), ring: this.ring, seen: this.into.mul(vec4(past, 1)), area: g.area, mirror, mirrorS: sampler(mirror), ripple, rippleS: sampler(ripple), shapes: g.shapes, shapesS: sampler(g.shapes), cover: g.cover, coverS: sampler(g.cover), height: g.height, heightS: sampler(g.height), noise: g.noise, noiseS: sampler(g.noise) }).toVar('pond'))();
    m.colorNode = vec4(vec3(c.xyz), 1); m.opacityNode = c.w; this.meshes = pondSheets(course, m);
    this.outlines = this.meshes.map((w) => { const at = w.geometry.getAttribute('position'), all: [number, number][] = []; for (let i = 0; i < at.count; i++) all.push([at.getX(i) + w.position.x, at.getZ(i) + w.position.z]); return hull(all).flat(); });
    this.spots = this.meshes.map((w) => { const at = w.geometry.getAttribute('position'), out: number[] = []; for (let i = 0; i < at.count; i += Math.max(1, Math.floor(at.count / 200))) out.push(at.getX(i) + w.position.x, at.getZ(i) + w.position.z); return out; });
  }
  resize(size: number): void { this.size = size; this.age = 99; this.seen.elements[0] = 9; }
  splash(x: number, z: number, time: number): void { this.ring.value.set(x, z, time, 1); }

  off = false;
  /** Draws the mirrored scene if a pond is in view and the last one will no longer do, but never sooner than after `every` pictures. Things on layer 1 are left out. */
  update(renderer: WebGPURenderer, scene: Scene, camera: PerspectiveCamera, time: number, wind: { windX: number; windZ: number }, every: number): void {
    this.time.value = time; this.wind.value.set(wind.windX, wind.windZ); this.age++; if (this.age < every || this.off || !this.meshes.length) return;
    this.frustum.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth); let near = 260; const box = [1, 1, 0, 0];
    for (const [i, w] of this.meshes.entries()) { if (!this.frustum.intersectsObject(w)) continue; within(box, this.outlines[i], w.position.y, M); const s = w.geometry.boundingSphere!, d = Math.hypot(s.center.x - camera.position.x, s.center.z - camera.position.z) - s.radius; if (d < near) { near = d; this.level = w.position.y; } }
    if (near === 260 || camera.position.y < this.level + 0.05 || (this.age < (this.seen.equals(camera.matrixWorld) ? OLD * 2 : OLD) && !this.stale(camera) && this.holds(box))) return; this.age = 0; this.seen.copy(camera.matrixWorld);
    const h = Math.round(this.size * 0.7), wide = Math.round(h * camera.aspect); this.target.setSize(wide, h);
    // Only the part of the picture with water in it is ever looked up, give or take the ripples and a quick turn of the head, so nothing else is drawn or even sent.
    const part = cut(box, wide, h, ROOM), [x0, y0, x1, y1] = part; this.drawn = { level: this.level, fov: camera.fov, part }; if (x1 <= x0 || y1 <= y0) return;
    const m = this.mirror; turnOver(m, camera, this.level); m.view = camera.view; m.fov = camera.fov; m.aspect = camera.aspect; m.near = camera.near; m.far = camera.far;
    // Told beforehand how this renderer counts depth, or three would work the matrix out again and lose the cut made below.
    m.coordinateSystem = WebGPUCoordinateSystem; (m as unknown as { _reversedDepth: boolean })._reversedDepth = true; m.updateProjectionMatrix(); m.updateMatrixWorld();
    this.into.value.set(0.5, 0, 0, 0.5, 0, -0.5, 0, 0.5, 0, 0, 1, 0, 0, 0, 0, 1).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
    // The near plane is laid on the water, so that nothing under it is mirrored. Depth here runs from one at the eye to nothing far away.
    const plane = new Plane(new Vector3(0, 1, 0), -this.level + 0.02).applyMatrix4(m.matrixWorldInverse), c = plane.normal, e = m.projectionMatrix.elements, D = m.far;
    const a = D / ((c.x * (Math.sign(c.x) + e[8]) * D) / e[0] + (c.y * (Math.sign(c.y) + e[9]) * D) / e[5] - c.z * D + plane.constant);
    e[2] = -a * c.x; e[6] = -a * c.y; e[10] = -1 - a * c.z; e[14] = -a * plane.constant;
    const sx = wide / (x1 - x0), sy = h / (y1 - y0); m.projectionMatrix.premultiply(CROP.set(sx, 0, 0, sx - (2 * x0 * sx) / wide - 1, 0, sy, 0, 1 - sy + (2 * y0 * sy) / h, 0, 0, 1, 0, 0, 0, 0, 1)); this.target.viewport.set(x0, y0, x1 - x0, y1 - y0);
    m.projectionMatrixInverse.copy(m.projectionMatrix).invert();
    const was = renderer.getRenderTarget(); for (const w of this.meshes) w.visible = false; const plain = this.plain.value; this.plain.value = 1; renderer.setRenderTarget(this.target); renderer.render(scene, m); renderer.setRenderTarget(was); this.plain.value = plain; for (const w of this.meshes) w.visible = true;
  }
  /** Whether the last mirrored picture has all the water in `box`, with room to spare. */
  private holds(box: number[]): boolean {
    const [x0, y0, x1, y1] = cut(box, this.target.width, this.target.height, ROOM / 2), p = this.drawn.part; return x0 >= p[0] && y0 >= p[1] && x1 <= p[2] && y1 <= p[3];
  }
  /**
   * Whether the eye has moved too much for the last mirrored picture, over the nearest water in view. The water looks things up by where they were in it, so a turn only brings in
   * what was past its edge. A step shifts what is mirrored by the step over its distance, and that is at least as far off as the water.
   */
  private stale({ matrixWorld: { elements: now }, fov }: PerspectiveCamera): boolean {
    if (this.drawn.level !== this.level || Math.abs(this.drawn.fov - fov) > 1) return true; const was = this.seen.elements, turn = Math.hypot(now[8] - was[8], now[9] - was[9], now[10] - was[10]) + Math.abs(now[1] - was[1]), step = Math.hypot(now[12] - was[12], now[13] - was[13], now[14] - was[14]); if (turn > TURN) return true;
    let near = 1e9; for (const [i, w] of this.meshes.entries()) { if (!this.frustum.intersectsObject(w)) continue; const s = this.spots[i]; for (let k = 0; k < s.length; k += 2) near = Math.min(near, Math.hypot(s[k] - now[12], s[k + 1] - now[14])); } return step > (near + 8) * STEP;
  }
  dispose(): void { this.target.dispose(); this.ripple.dispose(); }
}
const M = new Matrix4(), CROP = new Matrix4();
/** How far beside the water the mirrored picture may be looked up, as a share of its size. */
const ROOM = 0.1;
/** A mirrored picture serves for this many pictures at most, for the sake of what moves in it, and until the eye has turned by this, in radians, or gone this share of the way to the water. */
const OLD = 5, TURN = 0.02, STEP = 0.004;

/** Puts the camera `m` where `camera` would be if the water at height `level` were a pane of glass and the eye stood below it. It sees left and right the other way round. */
export function turnOver(m: PerspectiveCamera, camera: PerspectiveCamera, level: number): void {
  const pos = new Vector3().setFromMatrixPosition(camera.matrixWorld), look = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion).add(pos), up = new Vector3(0, 1, 0).applyQuaternion(camera.quaternion), two = 2 * level;
  m.position.set(pos.x, two - pos.y, pos.z); m.up.set(up.x, -up.y, up.z); m.lookAt(look.x, two - look.y, look.z);
}
/** The pixels (left, top, right, bottom) of the mirrored picture that the water in `box` looks up, with `room` beside it, `box` being where it is on the screen. What is on the left there is on the right in the mirrored picture. */
export function cut(box: number[], wide: number, high: number, room: number): [number, number, number, number] {
  return [Math.max(0, Math.floor((1 - box[2] - room) * wide)), Math.max(0, Math.floor((box[1] - room) * high)), Math.min(wide, Math.ceil((1 - box[0] + room) * wide)), Math.min(high, Math.ceil((box[3] + room) * high))];
}

/** The tightest outline without dents round some points. */
export function hull(points: [number, number][]): [number, number][] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (p.length < 4) return p;
  const half = (from: [number, number][]) => { const out: [number, number][] = []; for (const c of from) { for (;;) { const b = out.at(-1), a = out.at(-2); if (!a || !b || (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0) break; out.pop(); } out.push(c); } out.pop(); return out; };
  return [...half(p), ...half(p.reverse())];
}
/** Widens `box` (left, top, right, bottom, from 0 to 1 across the screen) until it holds a flat outline at height `y`, as `view` shows it. What lies behind the eye is cut off. */
export function within(box: number[], outline: number[], y: number, view: Matrix4): void {
  const e = view.elements, n = outline.length, at = (i: number) => { const x = outline[i % n], z = outline[(i + 1) % n]; return [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[3] * x + e[7] * y + e[11] * z + e[15]]; };
  const put = (x: number, v: number, w: number) => { const u = (x / w) * 0.5 + 0.5, t = 0.5 - (v / w) * 0.5; box[0] = Math.min(box[0], u); box[1] = Math.min(box[1], t); box[2] = Math.max(box[2], u); box[3] = Math.max(box[3], t); };
  for (let i = 0; i < n; i += 2) {
    const a = at(i), b = at(i + 2); if (a[2] >= NEAR) put(a[0], a[1], a[2]);
    if (a[2] >= NEAR !== b[2] >= NEAR) { const k = (NEAR - a[2]) / (b[2] - a[2]); put(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, NEAR); }
  }
}
const NEAR = 0.05;
