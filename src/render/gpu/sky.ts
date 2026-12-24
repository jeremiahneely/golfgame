import { BackSide, ClampToEdgeWrapping, LinearFilter, Mesh, RepeatWrapping, Scene, SphereGeometry, type Texture, type Vector3 } from 'three';
import { NodeMaterial, PMREMGenerator, type WebGPURenderer } from 'three/webgpu';
import type { CourseData } from '../../course/data';
import { skyTurn } from '../sun';
import { NIGHT_AIR } from '../lamps';
import { type Node, Fn, asin, atan, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, dot, exp, float, fog, fract, mat3, max, min, mix, modelWorldMatrix, normalize, positionGeometry, positionWorld, pow, sin, smoothstep, sqrt, step, texture, uniform, varying, vec2, vec3, vec4 } from './tsl';

/** The photographed sky in a direction. Its brightness was packed into eight bits when it was baked. */
export function skyAt(map: Texture, course: CourseData): (d: Node, level?: Node) => Node {
  const turn = skyTurn(course);
  return (d, level = float(0)) => {
    const s = texture(map, vec2(atan(d.x, d.z.negate()).div(6.2831853).add(turn), clamp(sqrt(asin(clamp(d.y, 0, 1)).div(1.5707963)), 0.002, 0.998))).level(level).rgb.toVar();
    s.mulAssign(s); return min(s.div(max(s.oneMinus(), 0.004)), 40).mul(vec3(0.93, 1.02, 1.07));
  };
}

/** `lit` leaves the sun's disc out of what lights the scene, because the lamp already stands for it. */
export function createSky(map: Texture, course: CourseData, sun: Vector3): { mesh: Mesh; disc: { value: number }; night: { value: number } } {
  map.minFilter = LinearFilter; map.generateMipmaps = false; map.wrapS = RepeatWrapping; map.wrapT = ClampToEdgeWrapping;
  const m = new NodeMaterial(), at = skyAt(map, course), disc = uniform(1), night = uniform(0), dir = varying(modelWorldMatrix.mul(vec4(positionGeometry, 0)).xyz, 'vSkyDir'), toSun = uniform(sun);
  m.side = BackSide; m.depthWrite = m.depthTest = false; m.fog = false;
  // The far end of the depth range is zero.
  m.vertexNode = Fn(() => { const p = cameraProjectionMatrix.mul(vec4(mat3(cameraViewMatrix).mul(dir), 1)); return vec4(p.xy, 0, p.w); })();
  m.fragmentNode = Fn(() => {
    const d = normalize(dir).toVar(), c = at(d).toVar(), s = max(dot(d, toSun), 0).toVar();
    c.addAssign(vec3(1, 0.93, 0.8).mul(smoothstep(0.99994, 0.99997, s).mul(60).add(pow(s, 900).mul(2.5))).mul(disc));
    const low = exp(max(d.y, 0).mul(-30));
    c.assign(mix(c, haze(d, toSun), low.mul(0.55)));
    // The blue hour: deep blue overhead, a last warmth low in the west, and the first stars.
    const h = max(d.y, 0).toVar(), west = max(normalize(d.xz.add(1e-5)).x.negate(), 0);
    const dusk = mix(vec3(0.055, 0.12, 0.36), vec3(0.006, 0.022, 0.13), pow(h, 0.5)).add(vec3(0.55, 0.17, 0.05).mul(pow(west, 2.5)).mul(exp(h.mul(-13)))).add(vec3(0.05, 0.04, 0.03).mul(exp(h.mul(-22))));
    const spot = vec2(atan(d.x, d.z.negate()), d.y).mul(170).toVar(), pick = fract(sin(dot(spot.floor(), vec2(12.9898, 78.233))).mul(43758.5453)).toVar();
    const star = step(0.996, pick).mul(float(1).sub(smoothstep(0.08, 0.32, fract(spot).distance(vec2(0.5)))));
    c.assign(mix(c, dusk.add(vec3(0.8, 0.88, 1).mul(star).mul(pick.sub(0.996).mul(175).add(0.3)).mul(smoothstep(0.1, 0.5, h))), night));
    // Below the horizon is what the ground throws back up.
    c.assign(mix(c, mix(vec3(0.20, 0.23, 0.12), vec3(0.11, 0.135, 0.065), smoothstep(0.05, 0.85, d.y.negate())), smoothstep(0, 0.075, d.y.negate())));
    return vec4(c, 1);
  })();
  const mesh = new Mesh(new SphereGeometry(1, 48, 24), m); mesh.frustumCulled = false; mesh.renderOrder = -10; return { mesh, disc, night };
}

/** Colour of a great depth of air in a direction: blue away from the sun, pale and warm toward it. */
const haze = (d: Node, sun: Node): Node => mix(vec3(0.36, 0.47, 0.62), vec3(0.92, 0.82, 0.68), pow(max(dot(d, sun), 0), 5).mul(0.6));

/** Air between the eye and every surface, thicker near the ground. It is part of each surface's own colour, so the edges of leaves stay clean. */
export function airFog(sun: Vector3, ground: number, night = false): Node {
  const dark = uniform(night ? 1 : 0);
  // Numbers from outside: written into the shader, the height would make every shader in the game a new one on each course and hole.
  const toSun = uniform(sun), low = uniform(ground);
  const amount = Fn(() => {
    const to = positionWorld.sub(cameraPosition).toVar(), far = to.length().toVar(), rise = to.y.div(max(far, 0.01)).toVar();
    // Density falls away with height, over about 160 metres.
    const deep = rise.mul(far).div(160).toVar(), mean = exp(max(cameraPosition.y.sub(low), 0).div(-160)).mul(deep.abs().lessThan(0.01).select(float(1), float(1).sub(exp(deep.negate())).div(deep)));
    return float(1).sub(exp(max(far.sub(15), 0).mul(-0.0003).mul(clamp(mean, 0, 1.6)))).mul(0.93);
  })();
  return fog(mix(haze(normalize(positionWorld.sub(cameraPosition)), toSun), vec3(...NIGHT_AIR), dark), amount);
}

export function skyLight(renderer: WebGPURenderer, sky: { mesh: Mesh; disc: { value: number } }): Texture {
  const scene = new Scene(), pmrem = new PMREMGenerator(renderer); scene.add(sky.mesh); sky.disc.value = 0;
  const env = pmrem.fromScene(scene, 0, 0.1, 10).texture; sky.disc.value = 1; scene.remove(sky.mesh); pmrem.dispose(); return env;
}
