import { Vector3, type Bone, type Vector4 } from 'three';

/**
 * Folds that come and go with the joints. On the trousers they are a picture, golfer-folds.webp, of how draped cloth changes when the
 * knees or the hips bend (tools/golfer-folds.py), mixed in as far as each leg is bent. On the polo it is the pull from one shoulder to
 * the opposite hip when the chest turns against the hips, worked out on the standing body in metres as a height and, from that, a
 * shade. The WebGPU versions are in render/gpu/people.ts.
 */
export const LEGS = /* glsl */`
uniform vec4 uFolds; uniform sampler2D uLegs;
/** What the bends add to the cloth: how far it leans along u and v, and its shade. The left leg has x above zero. */
vec3 legFolds(vec2 at, float x) {
  vec2 bend = mix(uFolds.yw, uFolds.xz, smoothstep(-0.012, 0.012, x)), p = vec2(clamp(at.x / 1.6, 0.002, 0.498), at.y / 0.61);
  vec3 knee = texture2D(uLegs, p).xyz, hip = texture2D(uLegs, p + vec2(0.5, 0.0)).xyz;
  return ((knee - 0.50196) * bend.x + (hip - 0.50196) * bend.y) * vec3(2.4, 2.4, 1.0);
}
/** Both directions of the picture count at full length, however far the leg stretches the cloth, or each row of triangles at a bent knee shows. */
vec3 leaning(mat3 frame, vec2 lean) {
  vec3 t = frame[0] * inversesqrt(max(dot(frame[0], frame[0]), 1e-12)), b = frame[1] * inversesqrt(max(dot(frame[1], frame[1]), 1e-12));
  return normalize(frame[2] + t * lean.x + b * lean.y);
}`;
export const CREASES = /* glsl */`
uniform vec4 uFolds;
float ridge(float t) { return pow(0.5 + 0.5 * cos(6.2831853 * t), 2.2) - 0.36; }
float pullFolds(vec3 p, vec4 k) {
  float twist = smoothstep(0.3, 1.0, abs(k.x)), x = p.x * sign(k.x), s = x * 0.78 - (p.y - 1.27) * 0.62, t = x * 0.62 + (p.y - 1.27) * 0.78;
  float torso = 1.0 - smoothstep(0.16, 0.2, abs(p.x)), front = smoothstep(-0.02, 0.06, p.z), run = smoothstep(-0.27, -0.12, t) * (1.0 - smoothstep(0.1, 0.24, t));
  float open = 0.05 + 0.05 * abs(t);
  return 0.0058 * twist * torso * front * run * ridge((s + 0.008 * sin(t * 21.0) + 0.004 * sin(p.x * 57.0)) / open) * exp(-s * s / 0.011);
}
vec3 creased(vec3 n, vec3 at, float h) {
  vec2 rise = vec2(dFdx(h), dFdy(h)); vec3 px = dFdx(at), py = dFdy(at), rx = cross(py, n), ry = cross(n, px); float area = dot(px, rx);
  // Cloth seen edge-on, or pinched to nothing in a bent knee, would tilt without end.
  vec3 g = sign(area) * (rise.x * rx + rise.y * ry) / max(abs(area), 1e-12); return normalize(n - g * min(1.0, 0.9 / max(length(g), 1e-6)));
}`;
const thigh = new Vector3(), clamp = (v: number): number => Math.min(1.1, Math.max(0, v));
/** How far a knee is bent, as a share of the 60 degrees it was draped at. */
const knee = (b: Bone): number => clamp((2 * Math.acos(Math.min(1, Math.abs(b.quaternion.w)))) / 1.0472);
/** How far a thigh is raised in front of the hips, as a share of 45 degrees. A leg turned or stretched back does not fold the cloth. */
const hip = (b: Bone): number => { thigh.set(0, -1, 0).applyQuaternion(b.quaternion); return clamp(Math.atan2(thigh.z, -thigh.y) / 0.7854); };
/** Reads the bends off the skeleton: knees and hips, left before right, and how far the chest is turned against the hips. */
export function fold(bones: Record<string, Bone>, legs: Vector4, trunk: Vector4): void {
  legs.set(knee(bones['lowerleg01.L']), knee(bones['lowerleg01.R']), hip(bones['upperleg01.L']), hip(bones['upperleg01.R']));
  let turn = 0; for (const n of ['spine05', 'spine03', 'spine01']) { const q = bones[n].quaternion; turn += 2 * Math.atan2(q.y, q.w); }
  trunk.set(turn, 0, 0, 0);
}
