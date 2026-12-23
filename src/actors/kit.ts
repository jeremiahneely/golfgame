import { DoubleSide, MathUtils, MeshStandardMaterial, type BufferGeometry, type Texture } from 'three';
import { port } from '../render/port';

const { smoothstep, lerp } = MathUtils;

/** Fit the two existing pattern pieces against a common waist ring. Work in
 * bind space so the belt bends with the same bones as the tucked polo. */
export function tailor(g: BufferGeometry, part: string): void {
  if (!['shirt', 'trousers', 'cap', 'shoes'].includes(part)) return;
  const { position: p, normal, skinIndex, skinWeight } = g.attributes;
  const brim = part === 'cap' && p.getZ(0) > 0.11;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (part === 'shoes') {
      // Taper the socks inside the hem, including when the foot rolls onto its toe.
      const taper = 0.42 * smoothstep(y, 0.094, 0.155);
      p.setXYZ(i, lerp(x, Math.sign(x) * 0.2, taper), y, lerp(z, 0.021, taper));
      continue;
    }
    if (part === 'cap') {
      // Nest the peak inside the sweatband. The bare corners used to float
      // under the cap when viewed from below.
      if (brim) {
        const rim = 1 - smoothstep(z + 6 * x * x, 0.168, 0.207);
        p.setXYZ(i, x * (1 - 0.04 * rim), y + rim * (0.002 + 1.12 * x * x), z - 0.006 * rim);
      } else {
        const crown = smoothstep(y, 1.76, 1.82);
        p.setXYZ(i, x * 1.025, y + 0.006 * crown, z + 0.003 * crown);
      }
      continue;
    }
    if (part === 'trousers' && y < 0.56) {
      const taper = 1 - smoothstep(y, 0.09, 0.56);
      const axis = Math.sign(x) * lerp(0.154, 0.201, taper);
      p.setXYZ(i, lerp(x, axis, 0.14 * taper), y + 0.013 * taper, lerp(z, 0.03, 0.105 * taper));
    }
    if (y < 0.965 || y > 1.171 || Math.abs(x) > 0.225) continue;
    const shirt = part === 'shirt';
    const fit = shirt ? 1 - smoothstep(y, 1.072, 1.171) : smoothstep(y, 0.965, 1.04);
    const waist = Math.atan2(x / 0.171, (z - 0.027) / 0.122);
    const tuck = shirt ? lerp(-0.009, 0.006, smoothstep(y, 1.057, 1.084))
      : lerp(0.002, -0.015, smoothstep(y, 1.066, 1.087));
    p.setXYZ(i, lerp(x, Math.sin(waist) * (0.171 + tuck), fit), y,
      lerp(z, 0.027 + Math.cos(waist) * (0.122 + tuck), fit));
    // Both pieces are root/spine weighted at the waistband. A thigh pulling
    // on just one side opens the shirt when the trail knee drives forward.
    const root = 0, spine = 1;
    if (fit > 0) {
      const w = [0, 1, 2, 3].map(k => skinWeight.getComponent(i, k) * (1 - fit));
      for (const [bone, share] of [[root, 0.45], [spine, 0.55]]) {
        const slot = w.findIndex((_, k) => skinIndex.getComponent(i, k) === bone);
        if (slot >= 0) w[slot] += share * fit;
        else {
          const k = w.indexOf(Math.min(...w));
          skinIndex.setComponent(i, k, bone); w[k] = share * fit;
        }
      }
      const total = w[0] + w[1] + w[2] + w[3];
      w.forEach((v, k) => skinWeight.setComponent(i, k, v / total));
      normal.setY(i, normal.getY(i) * (1 - fit * 0.7));
    }
  }
}

// Material coordinates are metres on the unposed suit. Use screen-space
// derivatives to filter narrow piping, embroidery and perforations at distance.
export const STITCH = /* glsl */`
float stripe(float d, float halfWidth) {
  float aa = max(0.00005, 0.55 * fwidth(d));
  return 1.0 - smoothstep(halfWidth - aa, halfWidth + aa, abs(d));
}
float monogram(vec2 p) {
  float edge = abs(p.x - p.y * 0.14) - p.y * 0.71;
  return stripe(edge - 0.0028, 0.0032) * stripe(p.y - 0.008, 0.008)
    * (1.0 - stripe(p.x + p.y * 0.36 - 0.003, 0.0011));
}
`;

const SHIRT = /* glsl */`
  // Ocean panel, shadowed underarm gussets, fine engineered horizontal ribs.
  float arm = abs(p.x), hem = dot(vec2(arm, -p.y) - vec2(0.215, -1.492), vec2(0.65, 0.76));
  float under = stripe(p.z - 0.025, 0.045) * smoothstep(0.117, 0.15, arm)
    * (1.0 - smoothstep(0.182, 0.21, arm)) * (1.0 - smoothstep(1.32, 1.4, p.y));
  float course = p.y - 0.13 * arm;
  float band = smoothstep(1.11, 1.48, course);
  vec3 dye = mix(vec3(0.007, 0.029, 0.052), vec3(0.012, 0.205, 0.222), band) * (1.0 - 0.55 * under);
  float rib = 0.5 + 0.5 * cos(course * 418.88);
  dye *= 1.0 + 0.25 * band * rib * rib * (1.0 - smoothstep(0.002, 0.009, fwidth(course)));
  // The fitted sun sleeves start below the rib-knit polo cuff.
  float sleeve = smoothstep(0.231, 0.257, arm);
  float cuff = smoothstep(0.162, 0.166, hem);
  dye = mix(dye, vec3(0.009, 0.025, 0.044), sleeve * cuff);
  dye = mix(dye, vec3(0.29, 0.69, 0.56), sleeve * stripe(hem - 0.179, 0.002));
  dye = mix(dye, vec3(0.51, 0.63, 0.68), sleeve * smoothstep(0.19, 0.193, hem));
  float wrist = dot(vec3(arm, p.yz) - vec3(0.527, 1.157, 0.218), vec3(-0.505, 0.483, -0.716));
  dye *= 1.0 - sleeve * (0.16 * stripe(wrist - 0.046, 0.016) + 0.25 * stripe(wrist - 0.058, 0.001));
  float mark = monogram((p.xy - vec2(0.094, 1.438)) * 0.63) * step(0.103, p.z);
  dye = mix(dye, vec3(0.88, 0.96, 0.89), mark);
  diffuseColor.rgb *= dye;
`;

const TROUSERS = /* glsl */`
  float y = p.y - 1.049;
  float loop = stripe(sin(atan(p.x, p.z - 0.027) * 4.0 + 1.57), 0.17);
  float belt = stripe(y, 0.018) * (1.0 - loop);
  vec3 leather = vec3(0.009, 0.014, 0.022) + 0.036 * stripe(abs(y) - 0.014, 0.0007);
  float buckle = stripe(y, 0.016) * stripe(p.x, 0.026) * step(0.11, p.z);
  leather = mix(leather, vec3(0.43, 0.49, 0.51), buckle * (1.0 - 0.58 * stripe(y, 0.012) * stripe(p.x, 0.022)));
  diffuseColor.rgb = mix(diffuseColor.rgb, leather, belt);
  diffuseColor.rgb *= 1.0 - 0.18 * stripe(abs(y) - 0.021, 0.0013);
`;

const CAP = /* glsl */`
  float bill = step(0.115, p.z) * (1.0 - step(1.767, p.y));
  float edge = length(vec2(p.x * 1.08, p.z - 0.157));
  float piping = stripe(edge - 0.079, 0.0008) + stripe(edge - 0.074, 0.0006);
  vec3 ink = vec3(0.006, 0.033, 0.05);
  float mark = monogram((p.xy - vec2(0.0, 1.787)) * 0.54) * step(0.136, p.z);
  diffuseColor.rgb *= 1.0 - 0.27 * bill * piping;
  diffuseColor.rgb = mix(diffuseColor.rgb, ink, max(mark, bill * (gl_FrontFacing ? 0.0 : 1.0)));
`;

/** A plain work shirt in the cloth's own colour, with reflective tape round the chest and the arms. */
const WORK = /* glsl */`
  float arm = abs(p.x), sleeve = smoothstep(0.231, 0.257, arm), hem = dot(vec2(arm, -p.y) - vec2(0.215, -1.492), vec2(0.65, 0.76));
  float tape = max((1.0 - sleeve) * stripe(p.y - 1.2, 0.02), sleeve * stripe(hem - 0.13, 0.018)), edge = max((1.0 - sleeve) * stripe(p.y - 1.2, 0.032), sleeve * stripe(hem - 0.13, 0.03));
  diffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(0.02, 0.024, 0.03), edge), vec3(0.62, 0.65, 0.66), tape);
`;

export const PANELS = { shirt: SHIRT, work: WORK, cap: CAP, trousers: TROUSERS,
  plain: 'diffuseColor.rgb *= 1.0 + vec3(1.6, 4.2, 2.1) * stripe(vCloth.y - 0.456, 0.013);' };

const GLOVE = /* glsl */`
  vec3 hand = p - vec3(0.52704, 1.15746, 0.21769);
  float along = dot(hand, vec3(0.5052, -0.4825, 0.7155));
  float across = dot(hand, vec3(-0.43, 0.59, 0.68));
  float side = dot(hand, vec3(0.75, 0.66, -0.08));
  float cuff = stripe(along - 0.009, 0.015);
  float seam = stripe(along - 0.022, 0.001) + stripe(along + 0.002, 0.001);
  vec2 lattice = vec2(across, along + 0.18 * across) / 0.005;
  float panel = smoothstep(0.013, 0.025, side) * (1.0 - smoothstep(0.096, 0.115, along));
  float fade = 1.0 - smoothstep(0.3, 0.95, max(fwidth(lattice.x), fwidth(lattice.y)));
  float holes = 1.0 - smoothstep(0.065, 0.18, length(fract(lattice) - 0.5));
  diffuseColor.rgb *= 1.0 - 0.45 * panel * fade * holes * (1.0 - cuff) - 0.28 * seam;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.047, 0.065), stripe(along - 0.003, 0.003));
`;

const SHOE = /* glsl */`
  float sole = p.y - 0.004 * cos(31.0 * p.z);
  float tread = 1.0 - smoothstep(0.011, 0.014, sole);
  vec3 rubber = mix(vec3(0.74, 0.76, 0.72), vec3(0.01, 0.027, 0.038), tread);
  rubber *= 1.0 - 0.28 * stripe(sole - 0.025, 0.001);
  diffuseColor.rgb = mix(min(vec3(0.9), diffuseColor.rgb * 1.34), rubber, 1.0 - smoothstep(0.029, 0.031, sole));
  float counter = stripe(p.y + 0.45 * p.z - 0.056, 0.007) * (1.0 - smoothstep(-0.01, 0.03, p.z));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.01, 0.27, 0.24), counter);
`;

/** Add leather detailing in the existing draw calls, using the original shoe atlas. */
export function leather(map?: Texture): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ map: map ?? null, color: map ? 0xffffff : 0xe5e7e1, roughness: map ? 0.48 : 0.64, side: DoubleSide });
  m.customProgramCacheKey = () => map ? 'golf-shoe' : 'golf-glove';
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRest;\n${STITCH}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n{ vec3 p = vRest; ${map ? SHOE : GLOVE} }`);
  };
  return port(m, map ? 'shoe' : 'glove');
}
