import { Color, CylinderGeometry, DoubleSide, LatheGeometry, Mesh, MeshStandardMaterial, SphereGeometry, TorusGeometry, Vector2, BufferGeometry, Float32BufferAttribute, type IUniform, type Object3D, type Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Look } from '../people/look';

/**
 * Changes a figure on its standing body, before the bones move it. `b.x` is the belly from 0 to 1, `b.y` is 1 for a woman.
 * Near and far golfers use the same code, so nobody changes shape on the way.
 */
export const BUILD = /* glsl */`
vec3 shaped(vec3 p, vec2 b) {
  float trunk = smoothstep(0.27, 0.19, abs(p.x)), front = smoothstep(-0.03, 0.12, p.z);
  float gut = exp(-pow((p.y - 1.13) / 0.115, 2.0)) * trunk * b.x;
  p.z += gut * (0.115 * front - 0.012 * (1.0 - front)); p.x *= 1.0 + gut * 0.17;
  float waist = exp(-pow((p.y - 1.17) / 0.07, 2.0)) * trunk, hips = exp(-pow((p.y - 0.95) / 0.09, 2.0)) * trunk;
  float bust = exp(-pow((p.y - 1.315) / 0.055, 2.0)) * exp(-pow((abs(p.x) - 0.075) / 0.055, 2.0)) * front;
  p.x *= 1.0 + b.y * (0.13 * hips - 0.17 * waist - 0.06 * smoothstep(1.2, 1.3, p.y) * trunk); p.z += b.y * (0.044 * bust - 0.012 * waist * front);
  float s = abs(p.x); p.x -= sign(p.x) * b.y * 0.05 * smoothstep(0.08, 0.2, s) * (1.0 - smoothstep(0.24, 0.4, s));
  // A slighter arm, drawn in toward the bone from the sleeve to the wrist.
  vec3 q = vec3(abs(p.x), p.y, p.z), a = s < 0.389 ? vec3(0.215, 1.492, 0.023) : vec3(0.389, 1.29, 0.022), d = s < 0.389 ? vec3(0.652, -0.758, -0.004) : vec3(0.505, -0.487, 0.713);
  vec3 off = q - a; off -= d * dot(off, d); off *= b.y * 0.26 * smoothstep(0.235, 0.3, s) * (1.0 - smoothstep(0.47, 0.53, s)); p -= vec3(off.x * sign(p.x), off.yz);
  return p;
}`;

const SHIRT = /* glsl */`
  float arm = abs(p.x), hem = dot(vec2(arm, -p.y) - vec2(0.215, -1.492), vec2(0.65, 0.76)), sleeve = smoothstep(0.231, 0.257, arm);
  vec3 dye = uDye;
  if (uCut < 0.5) {}
  else if (uCut < 1.5) dye = mix(dye, uTrim, hoop(p.y * 9.0, 0.2));
  else if (uCut < 2.5) dye = mix(dye, uTrim, hoop(p.y * 60.0, 0.17));
  else if (uCut < 3.5) dye = mix(dye, uTrim, smoothstep(1.4, 1.404, p.y - 0.13 * arm));
  else { vec2 q = vec2(p.x, p.y) * vec2(9.0, 6.0); float d = abs(fract(q.x) - 0.5) + abs(fract(q.y) - 0.5); dye = mix(dye, uTrim, smoothstep(0.5, 0.48, d) * (1.0 - sleeve) * step(0.0, p.z) * 0.85); }
  float cuff = smoothstep(0.162, 0.166, hem) * sleeve;
  dye = mix(dye, uTrim, sleeve * stripe(hem - 0.158, 0.004));
  dye = mix(dye, uArm, cuff);
  // Bare skin has no folds.
  clothed = 1.0 - cuff * uBare;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), cuff * uBare); diffuseColor.rgb *= dye;`;
const TROUSERS = /* glsl */`
  if (uPlaid > 0.5) {
    vec2 q = vec2(atan(p.z - 0.02, abs(p.x) - 0.1) * 0.09, p.y) * 14.0;
    float warp = hoop(q.x, 0.2) + hoop(q.y, 0.2), line = hoop(q.x + 0.5, 0.03) + hoop(q.y + 0.5, 0.03);
    diffuseColor.rgb = mix(mix(diffuseColor.rgb, diffuseColor.rgb * uDye * 1.3, warp * 0.5), uTrim, min(1.0, line) * 0.7);
  }
  float y = p.y - 1.049, belt = stripe(y, 0.018), buckle = stripe(y, 0.016) * stripe(p.x, 0.026) * step(0.11, p.z);
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.05, 0.03, 0.02), vec3(0.43, 0.49, 0.51), buckle), belt);`;

const linear = (hex: number): Color => new Color(hex);
export const OTHERS = {
  head: 'uniform vec3 uDye, uTrim, uArm; uniform float uCut, uBare, uPlaid; float clothed = 1.0;\n/** Bands that repeat every 1 and are `half_` wide either side of the middle, fading to their average far away. */\nfloat hoop(float x, float half_) { float w = fwidth(x), d = abs(fract(x) - 0.5); return mix(1.0 - smoothstep(half_ - 0.6 * w, half_ + 0.6 * w, d), half_ * 2.0, smoothstep(0.35, 0.9, w)); }\n',
  panels: { shirt: SHIRT, trousers: TROUSERS, cap: 'float bill = step(0.115, p.z) * (1.0 - step(1.767, p.y)); diffuseColor.rgb *= 1.0 - 0.18 * bill;', plain: '' } as Record<'shirt' | 'trousers' | 'cap' | 'plain', string>,
  uniforms: (l: Look): Record<string, IUniform> => ({
    uDye: { value: linear(l.shirt) }, uTrim: { value: linear(l.trim) }, uArm: { value: bareArm(l) }, uBare: { value: l.sleeve === null ? 1 : 0 }, uCut: { value: l.pattern }, uPlaid: { value: l.plaid ? 1 : 0 },
    uBuild: { value: new Vector2(l.belly, l.woman ? 1 : 0) },
  }),
};
/** What the skin picture looks like on average, under this golfer's tint. */
export const flesh = (l: Look): Color => new Color(0.57, 0.28, 0.165).multiply(new Color(l.skin));
export const bareArm = (l: Look): Color => (l.sleeve === null ? flesh(l) : new Color(l.sleeve));

/** Hats that are not the cap, sunglasses and long hair, worn on the head bone. `pivot` is where that bone turns. */
export function headwear(l: Look, pivot: Vector3): Object3D[] {
  const out: Object3D[] = [], put = (g: BufferGeometry, m: MeshStandardMaterial, name: string) => { g.translate(-pivot.x, -pivot.y, -pivot.z); const o = new Mesh(g, m); o.name = name; o.receiveShadow = true; out.push(o); };
  const hat = hatShape(l); if (hat) put(hat, new MeshStandardMaterial({ color: l.hat === 'straw' ? 0xdcc48c : l.hatColour, roughness: 0.95, side: DoubleSide }), 'hat');
  if (l.glasses) put(shades(), new MeshStandardMaterial({ color: 0x08090c, roughness: 0.12, metalness: 0.3 }), 'glasses');
  if (l.mane) put(mane(), new MeshStandardMaterial({ color: new Color(l.hair).multiplyScalar(0.42), roughness: 0.92, vertexColors: true, side: DoubleSide }), 'mane');
  else if (l.woman) put(tailShape(), new MeshStandardMaterial({ color: new Color(l.hair).multiplyScalar(0.5), roughness: 0.75 }), 'tail');
  return out;
}
export function hatShape(l: Look, around = 28): BufferGeometry | null {
  if (l.hat !== 'bucket' && l.hat !== 'straw') return null;
  const straw = l.hat === 'straw', rows: [number, number][] = straw ? [[0, 0.118], [0.04, 0.12], [0.072, 0.112], [0.084, 0.09], [0.09, 0.02], [0.094, 0.004], [0.13, -0.003], [0.172, 0.004]] : [[0, 0.108], [0.05, 0.106], [0.078, 0.095], [0.088, 0.05], [0.093, 0.004], [0.112, -0.022], [0.134, -0.045]];
  const g = new LatheGeometry(rows.map(([r, y]) => new Vector2(r, y)).reverse(), around); g.scale(1, 1, 1.2); g.rotateX(-0.08); g.translate(0, 1.768, 0.054); return g;
}
function shades(): BufferGeometry {
  const lens = [1, -1].map((s) => { const g = new SphereGeometry(1, 14, 10); g.scale(0.026, 0.019, 0.006); g.rotateY(s * 0.24); g.translate(s * 0.033, 1.737, 0.151); return g; });
  const arms = [1, -1].map((s) => { const g = new CylinderGeometry(0.002, 0.002, 0.1, 6); g.rotateX(Math.PI / 2); g.rotateY(-s * 0.1); g.translate(s * 0.068, 1.74, 0.097); return g; });
  const bridge = new TorusGeometry(0.009, 0.002, 6, 10, Math.PI); bridge.translate(0, 1.737, 0.157); return mergeGeometries([...lens, ...arms, bridge])!;
}
/** Hair down to the shoulders: round the back of the head and forward of the ears, open at the face. */
function mane(around = 56, down = 16): BufferGeometry {
  const at: number[] = [], tint: number[] = [], index: number[] = [];
  for (let j = 0; j <= down; j++) for (let i = 0; i <= around; i++) {
    const v = j / down, u = (i / around) * 2 - 1, wide = (2.02 + 0.22 * Math.sin(Math.min(1, v * 1.5) * Math.PI)) * u, long = 0.262 + 0.03 * Math.cos(u * 2.6) + 0.008 * Math.sin(i * 2.3), y = 1.792 - v * long;
    const wave = 0.004 * Math.sin(i * 1.1 + v * 5) + 0.006 * v * Math.sin(v * 9 + u * 3), top = Math.min(1, v * 5), rx = 0.064 + 0.026 * Math.sin(top * Math.PI * 0.5) + 0.011 * Math.sin(v * 2.6) + wave, rz = 0.082 + 0.03 * Math.sin(top * Math.PI * 0.5) - 0.014 * v + wave;
    // The front edges turn in toward the jaw.
    const edge = Math.max(0, Math.abs(u) - 0.8) * 5, r = 1 - 0.1 * edge * edge; at.push(Math.sin(wide) * rx * r, y, 0.042 - 0.004 * v - Math.cos(wide) * rz * r); const k = 0.82 + 0.3 * Math.abs(Math.sin(i * 1.93 + 0.5 * Math.sin(v * 3))) - 0.25 * (1 - top); tint.push(k, k, k);
  }
  for (let j = 0; j < down; j++) for (let i = 0; i < around; i++) { const a = j * (around + 1) + i, b = a + around + 1; index.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(at, 3)); g.setAttribute('color', new Float32BufferAttribute(tint, 3)); g.setIndex(index); g.computeVertexNormals(); return g;
}
export function tailShape(around = 12, down = 14): BufferGeometry {
  const g = new SphereGeometry(1, around, down), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), fall = (1 - y) / 2, r = 0.031 * (1 - 0.45 * fall); p.setXYZ(i, p.getX(i) * r, 1.73 - fall * 0.24, -0.052 - Math.sin(fall * 2.1) * 0.035 + p.getZ(i) * r); }
  g.computeVertexNormals(); return g;
}
