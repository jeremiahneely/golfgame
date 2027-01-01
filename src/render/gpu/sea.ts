import { BufferAttribute, BufferGeometry, Mesh, RepeatWrapping, Vector4, type Texture, type Vector3 } from 'three';
import type { Course } from '../../course/course';
import type { GroundUniforms } from '../ground';
import { coastDistance, foamCells } from '../sea';
import { rippleNormals } from '../sky';
import type { GroundNodes } from './ground';
import { NaturalMaterial, live } from './material';
import { finer } from './steady';
import { Fn, cameraPosition, dFdx, dFdy, float, positionGeometry, positionLocal, sampler, texture, transformNormalToView, uniform, varying, vec2, vec4, wgsl, wgslFn } from './tsl';
import { TURF } from './turf';

const RINGS = 150, SPOKES = 220;

/**
 * The shape of the water. Out at sea fourteen trains of waves from half the points of the compass cross each other, each moving at the speed water
 * gives a wave of its length, so that no pattern ever comes round again. Toward land they shrink to the depth they have and one swell turns to meet the shore,
 * steepens, topples and runs up as foam.
 */
const WAVES = wgsl(/* wgsl */`
struct Water { lift: vec3f, slope: vec2f, foam: f32, steep: f32 };
// Depth of water and distance from land. Laser surveys often record the surface for the bed, so the depth is never less than a gentle beach would give.
fn floorAt(p: vec2f, sea: vec4f, area: vec4f, coastArea: vec4f, surf: vec4f, height: texture_2d<f32>, heightS: sampler, coast: texture_2d<f32>, coastS: sampler) -> vec3f {
  let open = surf.w > 0.5; let offshore = dot(p, surf.xy) - surf.z; let uv = (p - area.xy) * area.zw; let e = min(uv, vec2f(1.0) - uv) / area.zw; let known = smoothstep(2.0, 40.0, min(e.x, e.y));
  // Past the edge of the survey the water goes on getting deeper with the distance, whichever way the beach faces.
  let past = length(max(-e, vec2f(0.0))); let near = textureSampleLevel(coast, coastS, (p - coastArea.xy) * coastArea.zw, 0.0).r;
  var away = select(max(430.0, near + past), max(offshore, near + past), open); var bed = select(11.0, max(0.026 * offshore, 0.2), open);
  if (known > 0.0) { away = mix(away, near, known); bed = mix(bed, sea.x - textureSampleLevel(height, heightS, uv, 0.0).r, known); }
  if (open) { away = max(away, offshore - 42.0); }
  return vec3f(max(bed, max(away - 5.0, 0.0) * select(0.053, 0.027, open)), away, known);
}
fn waterAt(p: vec2f, t: f32, bed: vec3f, foot: f32, surf: vec4f, wind: vec2f, noise: texture_2d<f32>, noiseS: sampler) -> Water {
  var w: Water; let deep = bed.x; let group = textureSampleLevel(noise, noiseS, turned(p, 0.88, 0.47) / 357.3 + t * vec2f(0.0017, -0.001), 0.0); let local = textureSampleLevel(noise, noiseS, turned(p, 0.35, -0.94) / 91.7 - t * vec2f(0.002, 0.0013), 0.0);
  let sheltered = smoothstep(0.2, 6.0, deep); var length_ = 61.0; var bearing = atan2(wind.y, wind.x);
  for (var i = 0; i < 14; i++) {
    let f = f32(i); let k = 6.2831853 / length_; let a = bearing + sin(f * 2.399 + 0.7) * mix(0.5, 1.25, f / 13.0); let d = vec2f(cos(a), sin(a));
    // Sets of larger waves come and go. A train is left out where its crests would fall between points or pixels.
    let group_ = 0.55 + 0.9 * select(local.r, group.g, i < 6) ; let seen = 1.0 - smoothstep(length_ * 0.16, length_ * 0.42, foot); let high = length_ * 0.0052 * group_ * mix(sheltered, 1.0, smoothstep(length_ * 0.3, 0.0, length_ - deep * 2.0)) * seen;
    // Deep water needs no more than this, and graphics chips overflow on large numbers here.
    let ph = k * dot(p, d) - sqrt(9.81 * k * tanh(min(k * max(deep, 0.15), 9.0))) * t + f * 1.93 + (group.r - 0.5) * 5.0; let s = sin(ph); let c = cos(ph);
    // Crests are sharper than troughs.
    w.lift += vec3f(-d.x * s * 0.75, c, -d.y * s * 0.75) * high; w.slope += -d * k * high * s * (1.0 + 0.6 * c); w.steep += k * high * max(c, 0.0); length_ *= 0.735;
  }
  w.foam = smoothstep(0.17, 0.32, w.steep) * smoothstep(0.42, 0.7, local.b * 0.6 + group.a * 0.4);
  // Near land: a swell that follows the shoreline in.
  if (bed.y < 120.0) {
    let along = dot(p, vec2f(-surf.y, surf.x)) + p.x * 0.6 * (1.0 - surf.w); let bend = (group.b - 0.5) * 16.0 + (local.r - 0.5) * 9.0; let run = sqrt(max(bed.y + bend * 0.5 + 9.0, 0.5)); let ph = run * 1.08 + t * 0.125 + (group.r - 0.5) * 1.6; let id = floor(ph); let f = fract(ph);
    let size = 0.45 + 0.75 * fract(sin(id * 29.67 + 1.17) * 43758.5) ; let gap = smoothstep(0.24, 0.62, local.g * 0.55 + group.a * 0.35 + 0.18 * sin(along * 0.03 + id * 2.2)); let on = smoothstep(120.0, 60.0, bed.y) * smoothstep(0.0, 0.5, deep) * size * gap;
    // Steep on the side it runs toward, and drawn out behind.
    let crest = select(exp(-(1.0 - f) * 22.0), exp(-f * 7.0), f < 0.5); let high = on * mix(0.55, 0.16, smoothstep(1.2, 5.0, deep)) * min(1.0, deep * 0.9); w.lift.y += crest * high;
    let k = 1.08 * 0.5 / run; let rise = select(crest * 22.0, -crest * 7.0, f < 0.5) * high * k;
    let e = 1.5; w.slope += surf.xy * surf.w * clamp(rise, -0.5, 0.6);
    // It breaks where it is as high as the water is deep, and leaves lace that fades until the next one comes.
    let breaks = smoothstep(2.6, 1.1, deep) * on * smoothstep(75.0, 40.0, bed.y); let tiny = 1.0 - smoothstep(0.12, 0.6, foot); // A crest narrower than a pixel would be a row of dots.
    w.foam = max(w.foam, breaks * tiny * (smoothstep(0.95, 0.99, f) + exp(-f * 8.5) * 0.72)); w.steep += crest * high;
  }
  return w;
}`, [TURF]);

const LIFT = wgslFn(/* wgsl */`
fn seaLift(p: vec2f, r: f32, t: f32, sea: vec4f, area: vec4f, coastArea: vec4f, surf: vec4f, wind: vec2f, height: texture_2d<f32>, heightS: sampler, coast: texture_2d<f32>, coastS: sampler, noise: texture_2d<f32>, noiseS: sampler) -> vec3f {
  let bed = floorAt(p, sea, area, coastArea, surf, height, heightS, coast, coastS); let w = waterAt(p, t, bed, r * 0.03, surf, wind, noise, noiseS); return w.lift * smoothstep(-0.05, 0.6, bed.x);
}`, [WAVES]);

const SHADE = wgslFn(/* wgsl */`
fn seaSurface(p: vec2f, at: vec3f, eye: vec3f, dx: vec2f, dy: vec2f, t: f32, sea: vec4f, rocky: f32, area: vec4f, coastArea: vec4f, surf: vec4f, wind: vec2f, height: texture_2d<f32>, heightS: sampler, coast: texture_2d<f32>, coastS: sampler, noise: texture_2d<f32>, noiseS: sampler, ripple: texture_2d<f32>, rippleS: sampler, foams: texture_2d<f32>, foamsS: sampler) -> mat4x4f {
  let toEye = eye - at; let dist = length(toEye); let v = toEye / dist; let foot = max(length(dx), length(dy)); let bed = floorAt(p, sea, area, coastArea, surf, height, heightS, coast, coastS); let w = waterAt(p, t, bed, foot, surf, wind, noise, noiseS);
  let far = smoothstep(120.0, 1400.0, dist); let fine = 1.0 - smoothstep(0.15, 2.2, foot);
  let broad = textureSampleLevel(noise, noiseS, turned(p, 0.6, 0.8) / 613.0 + t * 0.0009, 0.0); let patches = textureSampleLevel(noise, noiseS, turned(p, 0.93, -0.37) / 143.0 - t * 0.0016, 0.0);
  // Cat's paws: the wind roughens the water in moving patches and leaves glassy lanes between them.
  let paws = mix(0.45, 1.35, smoothstep(0.3, 0.7, broad.r * 0.5 + patches.g * 0.5)); let q = p + (patches.rg - 0.5) * 11.0;
  let r1 = textureSampleGrad(ripple, rippleS, turned(q, 0.94, 0.33) / 11.3 + t * vec2f(0.031, -0.016), dx / 11.3, dy / 11.3).xy * 2.0 - 1.0; let r2 = textureSampleGrad(ripple, rippleS, turned(q, 0.64, -0.77) / 3.97 - t * vec2f(0.052, 0.036), dx / 3.97, dy / 3.97).xy * 2.0 - 1.0; let r3 = textureSampleGrad(ripple, rippleS, turned(q, -0.36, 0.93) / 1.31 + t * vec2f(-0.09, 0.07), dx / 1.31, dy / 1.31).xy * 2.0 - 1.0;
  var slope = w.slope + (r1 * 0.13 + r2 * 0.12 + r3 * 0.10 * fine) * paws * smoothstep(0.0, 0.8, bed.x);
  var n = normalize(vec3f(-slope.x, 1.0, -slope.y));
  // A wave seen from low down hides whatever part of it would mirror the ground.
  var r = reflect(-v, n); if (r.y < 0.05) { r.y = 0.05 + (0.05 - r.y) * 0.35; n = normalize(v + normalize(r)); }
  // Sunlight goes down, is scattered by the water and thrown back by the bed, losing its red first.
  let path = bed.x * 2.1; let sand = select(lin(176., 164., 138.), lin(96., 88., 68.), rocky > 0.5); let weed = smoothstep(0.52, 0.74, textureSampleLevel(noise, noiseS, p / 47.0, 0.0).g * 0.6 + patches.b * 0.4) * smoothstep(0.5, 1.6, bed.x) * smoothstep(9.0, 4.0, bed.x);
  let murk = mix(vec3f(0.007, 0.024, 0.037), vec3f(0.012, 0.036, 0.045), broad.g * 0.6 + patches.r * 0.4) + vec3f(0.014, 0.036, 0.030) * smoothstep(9.0, 1.0, bed.x);
  // The Eden brings silt down to the links of St Andrews, so its water is grey and hides the sand within a metre.
  let silt = sea.z; let clear = exp(-path * mix(vec3f(0.62, 0.24, 0.20) * mix(1.0, 1.5, surf.w), vec3f(1.7, 1.5, 1.55), silt)); var c = mix(mix(murk, vec3f(0.030, 0.043, 0.046) * (0.8 + 0.4 * patches.r), silt), sand * mix(1.0, 0.25, weed), clear);
  // The thin top of a steep wave lets light through.
  c += vec3f(0.010, 0.075, 0.060) * smoothstep(0.12, 0.45, w.steep) * smoothstep(8.0, 1.0, bed.x) * (0.4 + 0.6 * max(dot(v.xz, -wind), 0.0)); c *= 1.0 + (patches.b - 0.5) * 0.35;
  // Foam. Fresh, it is solid; older, it opens into a net; last of all only the threads are left.
  let tear = textureSampleGrad(noise, noiseS, turned(q, 0.8, 0.6) / 13.7 + t * 0.012, dx / 13.7, dy / 13.7); let net = textureSampleGrad(foams, foamsS, (q + (tear.rg - 0.5) * 5.0) / 8.7, dx / 8.7, dy / 8.7).r; let small = textureSampleGrad(foams, foamsS, turned(q, 0.7, 0.71) / 3.1, dx / 3.1, dy / 3.1).r; let web = max(net * 0.8, small * 0.62);
  // The last of each wave slides up the beach, in step with the wet edge that the ground draws.
  let pulse = 0.5 + 0.5 * sin(t * 0.66 + patches.r * 6.28 + broad.b * 9.0); let edge = bed.z * smoothstep(0.55 + pulse * 0.6, 0.05, bed.x) * smoothstep(46.0, 16.0, bed.y);
  let wash = edge * (0.18 + 0.5 * pulse) + rocky * bed.z * smoothstep(1.9, 0.3, bed.x) * smoothstep(0.4, 0.62, tear.g * 0.6 + patches.a * 0.4) * (0.2 + 0.45 * pulse);
  let much = clamp(max(w.foam, wash), 0.0, 1.0); let foam = smoothstep(1.0 - much, 1.42 - much * 0.8, web * 0.66 + tear.b * 0.42 + much * 0.22) * smoothstep(0.02, 0.2, much);
  c = mix(c, vec3f(0.62, 0.66, 0.66) * (0.6 + 0.45 * tear.a + 0.25 * net), foam); n = normalize(mix(n, vec3f((tear.rg - 0.5) * 0.7, 1.0).xzy, foam * 0.7));
  let rough = mix(mix(mix(0.07, 0.13, paws - 0.45), 0.42, far), 0.92, foam);
  // Seen edge on, a rough sea is mostly the near faces of waves, so it never becomes a perfect mirror.
  return mat4x4f(vec4f(c, rough), vec4f(n, mix(mix(1.0, 0.62, max(far, smoothstep(0.05, 0.6, foot))), 0.1, foam)), vec4f(smoothstep(0.0, mix(0.16, 0.5, surf.w), bed.x + 0.03 * much), foam, 0.0, 0.0), vec4f(0.0));
}`, [WAVES]);

/** Open water to the horizon, on a net that is fine at the eye and wide far off. */
export class GpuSea {
  readonly mesh: Mesh; private readonly pictures: Texture[];
  constructor(private readonly course: Course, u: GroundUniforms, g: GroundNodes, wind: { x: number; z: number }) {
    const surfing = course.data.look?.surf, run = surfing ? Math.hypot(surfing[2] - surfing[0], surfing[3] - surfing[1]) : 0, out = new Vector4();
    if (surfing && run) { out.set((surfing[3] - surfing[1]) / run, -(surfing[2] - surfing[0]) / run, 0, 1); out.z = surfing[0] * out.x + surfing[1] * out.y; }
    const pos = new Float32Array((RINGS * SPOKES + 1) * 3), index: number[] = [];
    for (let i = 0, k = 3; i < RINGS; i++) for (let j = 0; j < SPOKES; j++, k += 3) {
      const r = 0.6 * (52000 / 0.6) ** ((i / (RINGS - 1)) ** 0.92), a = ((j + (i % 2) * 0.5) / SPOKES) * Math.PI * 2, p = 1 + i * SPOKES + j, q = 1 + i * SPOKES + ((j + 1) % SPOKES); pos[k] = Math.sin(a) * r; pos[k + 1] = 0; pos[k + 2] = -Math.cos(a) * r;
      if (!i) index.push(0, q, p); else { const a0 = p - SPOKES, b0 = q - SPOKES; if (i % 2) index.push(a0, b0, p, b0, q, p); else index.push(a0, q, p, a0, b0, q); }
    }
    const shape = new BufferGeometry(); shape.setAttribute('position', new BufferAttribute(pos, 3)); shape.setIndex(new BufferAttribute(new Uint32Array(index), 1));
    const ripple = rippleNormals(), foam = foamCells(), distance = coastDistance(course); ripple.wrapS = ripple.wrapT = RepeatWrapping; this.pictures = [ripple, foam, distance.map];
    const m = new NaturalMaterial(), speed = Math.hypot(wind.x, wind.z) || 1, way = surfing ? vec2(-out.x, -out.y) : vec2(wind.x / speed, wind.z / speed), t = live(u.uSeaTime, 'float'), surf = uniform(out), coastArea = uniform(distance.area), coast = texture(distance.map), rip = texture(ripple), foams = texture(foam);
    const eye = cameraPosition.xz, spot = positionGeometry.xz.add(eye), r = positionGeometry.xz.length(), shared = { sea: g.sea, area: g.area, coastArea, surf, wind: way, height: g.height, heightS: sampler(g.height), coast, coastS: sampler(coast), noise: g.noise, noiseS: sampler(g.noise), t };
    const lift = Fn(() => LIFT({ p: spot, r, ...shared }).toVar('lifted'))();
    // The world curves away under it.
    m.positionNode = vec4(spot.x.add(lift.x), lift.y.add(g.sea.x).sub(r.mul(r).div(2 * 6371000 * 1.16)), spot.y.add(lift.z), 1).xyz;
    const p = varying(spot, 'vSea'), at = varying(positionLocal, 'vSeaAt'), s = SHADE({ p, at, eye: cameraPosition, dx: dFdx(p).mul(finer), dy: dFdy(p).mul(finer), rocky: g.flags.w, ripple: rip, rippleS: sampler(rip), foams, foamsS: sampler(foams), ...shared }).toVar('water');
    m.colorNode = vec4(s.element(0).xyz, 1); m.opacityNode = s.element(2).x; m.transparent = true; m.depthWrite = true; m.roughnessNode = s.element(0).w; m.metalnessNode = float(0); m.normalNode = transformNormalToView(s.element(1).xyz); m.specularNode = float(0.55); m.edgeNode = s.element(1).w;
    this.mesh = new Mesh(shape, m); this.mesh.frustumCulled = false; this.mesh.layers.set(1); this.mesh.receiveShadow = true; this.mesh.renderOrder = -2; this.mesh.matrixAutoUpdate = false;
  }
  update(eye: Vector3): void { this.mesh.visible = eye.y > this.course.data.sea! - 3; }
  dispose(): void { for (const t of this.pictures) t.dispose(); }
}
