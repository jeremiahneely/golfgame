import { Vector4, type Bone } from 'three';

/**
 * Creases that come and go with the joints: behind a bent knee, across the front of a bent hip, and the pull of a polo from one
 * shoulder to the opposite hip when the chest turns against the hips. Worked out on the standing body in metres, as a height and,
 * from that, a shade. The WebGPU version is in render/gpu/people.ts.
 */
export const CREASES = /* glsl */`
uniform vec4 uFolds;
float ridge(float t) { return pow(0.5 + 0.5 * cos(6.2831853 * t), 2.2) - 0.36; }
float kneeFolds(vec3 p, vec4 k) {
  bool l = p.x > 0.0; float knee = smoothstep(0.3, 1.0, l ? k.x : k.y), hip = smoothstep(0.3, 1.2, l ? k.z : k.w), x = abs(p.x), wave = 0.007 * sin(p.x * 38.0 + p.z * 26.0) + 0.004 * sin(p.x * 23.0 - p.y * 31.0);
  float q = p.y - 0.565, aside = x - 0.155, back = smoothstep(-0.7, 0.6, (0.03 - p.z) / 0.075);
  float behind = ridge((q + wave + 6.0 * aside * aside * q / (abs(q) + 0.025)) / (0.03 + 0.12 * abs(q))) * exp(-q * q / 0.0085) * back;
  float c = p.y - 0.945 - 0.42 * (x - 0.07), front = smoothstep(0.015, 0.075, p.z);
  float groin = ridge((c + wave) / 0.031) * exp(-c * c / 0.0021) * front * smoothstep(0.012, 0.04, x);
  return 0.0048 * knee * behind + 0.0055 * hip * groin;
}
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
/** Which of the two a piece of clothing has. */
export const FOLDS = { shirt: 'pullFolds', trousers: 'kneeFolds' } as const;

const bent = (b: Bone): number => 2 * Math.acos(Math.min(1, Math.abs(b.quaternion.w)));
/** Reads the bends off the skeleton: knees and hips, and how far the chest is turned against the hips. */
export function fold(bones: Record<string, Bone>, legs: Vector4, trunk: Vector4): void {
  legs.set(bent(bones['lowerleg01.L']), bent(bones['lowerleg01.R']), bent(bones['upperleg01.L']), bent(bones['upperleg01.R']));
  let turn = 0; for (const n of ['spine05', 'spine03', 'spine01']) { const q = bones[n].quaternion; turn += 2 * Math.atan2(q.y, q.w); }
  trunk.set(turn, 0, 0, 0);
}
