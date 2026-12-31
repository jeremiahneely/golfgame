import { BackSide, ClampToEdgeWrapping, LinearFilter, Mesh, RepeatWrapping, Scene, SphereGeometry, type Texture, type Vector3 } from 'three';
import { NodeMaterial, PMREMGenerator, type CubeRenderTarget, type WebGPURenderer } from 'three/webgpu';
import type { CourseData } from '../../course/data';
import { airOf, type Air } from '../sun';
import { live } from './material';
import { NIGHT_AIR } from '../lamps';
import { type Node, Fn, asin, atan, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, dot, exp, float, fog, fract, mat3, max, min, mix, modelWorldMatrix, normalize, positionGeometry, positionWorld, pow, select, sin, smoothstep, sqrt, step, texture, uniform, varying, vec2, vec3, vec4, wgslFn } from './tsl';

/** The numbers of the air over a course, as nodes. */
const airNodes = (a: Air) => ({ turn: live(a.turn, 'float'), lift: live(a.lift, 'vec3'), look: live(a.look, 'vec4'), veil: live(a.veil, 'vec4'), thickHaze: live(a.haze, 'vec4'), thick: live(a.thick, 'float'), cover: live(a.cover, 'vec4'), mood: live(a.mood, 'vec3'), sun: uniform(a.sun) });

/** Lays the weather over a colour of the photographed sky: the same as SKY_GLSL in sun.ts. */
const SKY_WEATHER: Node = wgslFn(/* wgsl */`
fn skyWeather(photo: vec3f, d: vec3f, sun: vec3f, look: vec4f, veil: vec4f, haze: vec4f, mood: vec3f) -> vec3f {
  let h = max(d.y, 0.0); let m = max(dot(d, sun), 0.0);
  var c = mix(photo, mix(vec3f(0.07, 0.15, 0.34), vec3f(0.56, 0.72, 0.92), exp(-h * 5.5)) + vec3f(0.5, 0.44, 0.34) * pow(m, 14.0) * 0.5, look.x);
  c *= mix(vec3f(1.0), vec3f(0.56, 0.72, 0.90), mood.x * smoothstep(0.02, 0.75, h) * (1.0 - 0.8 * m * m));
  let round = dot(d, sun) * 0.5 + 0.5; let bright = smoothstep(0.35, 1.1, dot(c, vec3f(0.33)));
  c = c * mix(vec3f(1.0), mix(vec3f(0.66, 0.72, 0.86), mix(vec3f(1.10, 0.80, 0.78), vec3f(1.45, 0.95, 0.60), round * round), bright), look.y)
    + look.y * exp(-h * 5.0) * (vec3f(1.0, 0.45, 0.14) * (0.14 + 0.95 * m * m * m) + vec3f(0.26, 0.13, 0.15) * (1.0 - round));
  if (veil.a > 0.0) {
    let q = d.xz / (h + 0.16) * 1.7; let n = skyNoise(q + 40.0) * 0.55 + skyNoise(q * 2.3 + 71.0) * 0.28 + skyNoise(q * 5.1 + 13.0) * 0.17;
    c = mix(c, veil.rgb * (0.86 + 0.26 * h) * (1.0 + (n - 0.5) * 0.62 * smoothstep(0.02, 0.3, h)) * (1.0 + 0.35 * pow(m, 5.0)), veil.a);
  }
  return mix(c, haze.rgb, haze.a * exp(-h * look.w));
}`, [wgslFn(/* wgsl */`
fn skyNoise(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f); let k = vec2f(0.1031, 0.103);
  let a = fract(i * k); let b = fract((i + 1.0) * k); let x = vec4f(a.x, b.x, a.x, b.x); let y = vec4f(a.y, a.y, b.y, b.y);
  let d = x * (y + 33.33) + y * (x + 33.33); let h = fract((x + d + y + d) * (x + d)); let v = mix(h.xy, h.zw, u.y); return mix(v.x, v.y, u.x);
}`)]);

/** The photographed sky in a direction, with its sun where the real one stands, and the weather laid over it. Its brightness was packed into eight bits when it was baked. */
export function skyAt(map: Texture, course: CourseData): { photo(d: Node, level?: Node): Node; weather(c: Node, d: Node): Node } {
  const { turn, lift, look, veil, thickHaze, mood, sun } = airNodes(airOf(course));
  return {
    photo: (d, level = float(0)) => {
      const e = asin(clamp(d.y, 0, 1)).div(1.5707963).toVar(), row = select(e.lessThan(lift.x), e.mul(lift.y), float(1).sub(float(1).sub(e).mul(lift.z)));
      const s = texture(map, vec2(atan(d.x, d.z.negate()).div(6.2831853).add(turn), clamp(sqrt(row), 0.002, 0.998))).level(level).rgb.toVar();
      s.mulAssign(s); return min(s.div(max(s.oneMinus(), 0.004)), 40).mul(vec3(0.93, 1.02, 1.07));
    },
    weather: (c, d) => SKY_WEATHER({ photo: c, d, sun, look, veil, haze: thickHaze, mood }),
  };
}

/** `lit` leaves the sun's disc out of what lights the scene, because the lamp already stands for it. */
export function createSky(map: Texture, course: CourseData, sun: Vector3): { mesh: Mesh; disc: { value: number }; night: { value: number } } {
  map.minFilter = LinearFilter; map.generateMipmaps = false; map.wrapS = RepeatWrapping; map.wrapT = ClampToEdgeWrapping;
  const m = new NodeMaterial(), at = skyAt(map, course), { look, veil, cover, mood } = airNodes(airOf(course)), disc = uniform(1), night = uniform(0), dir = varying(modelWorldMatrix.mul(vec4(positionGeometry, 0)).xyz, 'vSkyDir'), toSun = uniform(sun);
  m.side = BackSide; m.depthWrite = m.depthTest = false; m.fog = false;
  // The far end of the depth range is zero.
  m.vertexNode = Fn(() => { const p = cameraProjectionMatrix.mul(vec4(mat3(cameraViewMatrix).mul(dir), 1)); return vec4(p.xy, 0, p.w); })();
  m.fragmentNode = Fn(() => {
    const d = normalize(dir).toVar(), c = at.weather(at.photo(d), d).toVar(), s = max(dot(d, toSun), 0).toVar();
    c.addAssign(vec3(1, 0.93, 0.8).mul(mix(vec3(1), vec3(1, 0.75, 0.45), look.y)).mul(smoothstep(0.99994, 0.99997, s).mul(60).add(pow(s, 900).mul(2.5))).mul(disc).mul(look.z.mul(look.z)));
    const low = exp(max(d.y, 0).mul(-30));
    c.assign(mix(c, haze(d, toSun, look.y), low.mul(0.55).mul(look.z)));
    // The blue hour: deep blue overhead, a last warmth low in the west, and the first stars.
    const h = max(d.y, 0).toVar(), west = max(normalize(d.xz.add(1e-5)).x.negate(), 0);
    const dusk = mix(vec3(0.055, 0.12, 0.36), vec3(0.006, 0.022, 0.13), pow(h, 0.5)).add(vec3(0.55, 0.17, 0.05).mul(pow(west, 2.5)).mul(exp(h.mul(-13)))).add(vec3(0.05, 0.04, 0.03).mul(exp(h.mul(-22))));
    const spot = vec2(atan(d.x, d.z.negate()), d.y).mul(170).toVar(), pick = fract(sin(dot(spot.floor(), vec2(12.9898, 78.233))).mul(43758.5453)).toVar();
    const star = step(0.996, pick).mul(float(1).sub(smoothstep(0.08, 0.32, fract(spot).distance(vec2(0.5)))));
    c.assign(mix(c, dusk.add(vec3(0.8, 0.88, 1).mul(star).mul(pick.sub(0.996).mul(175).add(0.3)).mul(smoothstep(0.1, 0.5, h))), night));
    // Below the horizon is what the ground throws back up.
    // Snow throws back most of what falls on it, and under thick cloud there is less to throw back.
    const up = mix(mix(mix(vec3(0.20, 0.23, 0.12), vec3(0.11, 0.135, 0.065), smoothstep(0.05, 0.85, d.y.negate())), veil.rgb.mul(vec3(0.20, 0.22, 0.13)), veil.a), veil.rgb.mul(0.62), cover.x);
    c.assign(mix(c, up, smoothstep(0, 0.075, d.y.negate())));
    // What the sky lights is cooler than the sky on show, so that shade turns blue against a gold sun.
    c.mulAssign(mix(vec3(1), mix(vec3(0.95, 1, 1.08), vec3(0.88, 0.97, 1.17), look.y), disc.oneMinus().mul(mood.x).mul(veil.a.oneMinus())));
    return vec4(c, 1);
  })();
  const mesh = new Mesh(new SphereGeometry(1, 48, 24), m); mesh.frustumCulled = false; mesh.renderOrder = -10; return { mesh, disc, night };
}

/** Colour of a great depth of air in a direction: blue away from the sun, pale and warm toward it. */
const haze = (d: Node, sun: Node, low: Node): Node => { const m = max(dot(d, sun), 0).toVar(); return mix(mix(vec3(0.33, 0.46, 0.65), vec3(1.0, 0.85, 0.64), pow(m, 4).mul(0.7)), mix(vec3(0.46, 0.42, 0.52), vec3(1.3, 0.78, 0.38), m.mul(m).mul(m)), low.mul(0.85)); };

/** Air between the eye and every surface, thicker near the ground. It is part of each surface's own colour, so the edges of leaves stay clean. */
export function airFog(course: CourseData, ground: number, night = false): Node {
  const { sun: toSun, look, thickHaze, thick, mood } = airNodes(airOf(course));
  const dark = uniform(night ? 1 : 0);
  // Numbers from outside: written into the shader, the height would make every shader in the game a new one on each course and hole.
  const low = uniform(ground);
  const amount = Fn(() => {
    const to = positionWorld.sub(cameraPosition).toVar(), far = to.length().toVar(), rise = to.y.div(max(far, 0.01)).toVar();
    // Density falls away with height, over about 160 metres.
    const deep = rise.mul(far).div(160).toVar(), mean = exp(max(cameraPosition.y.sub(low), 0).div(-160)).mul(deep.abs().lessThan(0.01).select(float(1), float(1).sub(exp(deep.negate())).div(deep)));
    // Mist lies in the low ground, thinning out over some nine metres. It starts well past the ball and never hides a flag.
    const foot = max(cameraPosition.y.sub(low), -6).div(9).toVar(), top = max(positionWorld.y.sub(low), -6).div(9).toVar(), step_ = top.sub(foot).toVar();
    const lying = step_.abs().lessThan(0.02).select(exp(foot.negate()), exp(foot.negate()).sub(exp(top.negate())).div(step_)), mist = lying.mul(mood.y).mul(max(far.sub(60), 0)).mul(0.0022);
    const air = float(1).sub(exp(max(far.sub(15), 0).mul(-0.0003).mul(clamp(mean, 0, 1.6)).mul(thick).mul(mood.x.mul(0.35).add(1)))).mul(mix(0.93, 1, thickHaze.a));
    return max(air, float(1).sub(air.oneMinus().mul(exp(mist.min(0.8).negate()))));
  })();
  return fog(mix(mix(haze(normalize(positionWorld.sub(cameraPosition)), toSun, look.y), thickHaze.rgb, thickHaze.a), vec3(...NIGHT_AIR), dark), amount);
}

/** Lights the scene from the sky. The picture is painted over when the sky changes: a new one would have every shader built again. */
export class Skylight {
  private readonly scene = new Scene(); private readonly pmrem: PMREMGenerator; private readonly target: CubeRenderTarget;
  constructor(renderer: WebGPURenderer, private readonly sky: { mesh: Mesh; disc: { value: number } }) { this.pmrem = new PMREMGenerator(renderer); this.target = this.paint(); }
  get texture(): Texture { return this.target.texture; }
  paint(): CubeRenderTarget {
    const { mesh, disc } = this.sky, home = mesh.parent; this.scene.add(mesh); disc.value = 0;
    const t = this.pmrem.fromScene(this.scene, 0, 0.1, 10, this.target ? { renderTarget: this.target } : {}) as unknown as CubeRenderTarget; disc.value = 1; if (home) home.add(mesh); else this.scene.remove(mesh); return t;
  }
  dispose(): void { this.target.dispose(); this.pmrem.dispose(); }
}
