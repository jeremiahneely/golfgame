import { Color, CylinderGeometry, DoubleSide, LatheGeometry, Mesh, MeshStandardMaterial, SphereGeometry, TorusGeometry, Quaternion, Vector2, Vector3, BufferGeometry, Float32BufferAttribute, type IUniform } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Look } from '../people/look';
import { band, beanie, hairColour, coatMaterial, comb, combed, hairdo, tucked, ponytail, ropes, strandMaterial, Tail, whiskers, type Skull } from './hair';
import { Tresses, tressMaterial } from './tresses';

/**
 * Changes a figure on its standing body, before the bones move it. `b.x` is the belly from 0 to 1, `b.y` is 1 for a woman.
 * Near and far golfers use the same code, so nobody changes shape on the way.
 */
export const BUILD = /* glsl */`
vec3 shaped(vec3 p, vec2 b) {
  float trunk = smoothstep(0.27, 0.19, abs(p.x)), front = smoothstep(-0.03, 0.12, p.z);
  float gut = exp(-pow(abs(p.y - 1.17) / (p.y < 1.17 ? 0.1 : 0.17), 2.7)) * trunk * b.x;
  p.z += gut * (0.092 * front - 0.012 * (1.0 - front)); p.x *= 1.0 + gut * 0.17;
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
  float arm = abs(p.x), hem = dot(vec2(arm, -p.y) - vec2(0.215, -1.492), vec2(0.65, 0.76)), sleeve = smoothstep(0.231, 0.257, arm), lay = stripeAlong(vCloth, hem);
  vec3 dye = uDye;
  if (uCut < 0.5) {}
  else if (uCut < 1.5) dye = mix(dye, uTrim, hoop(lay * 9.0, 0.2));
  else if (uCut < 2.5) dye = mix(dye, uTrim, hoop(lay * 60.0, 0.17));
  else if (uCut < 3.5) dye = mix(dye, uTrim, smoothstep(1.4, 1.404, p.y - 0.13 * arm));
  else if (uCut < 4.5) { vec2 q = vec2(p.x, p.y) * vec2(9.0, 6.0); float d = abs(fract(q.x) - 0.5) + abs(fract(q.y) - 0.5); dye = mix(dye, uTrim, smoothstep(0.5, 0.48, d) * (1.0 - sleeve) * step(0.0, p.z) * 0.85); }
  else if (uCut < 5.5) dye = blooms(vec2(p.x + 0.7 * p.z * sign(p.x), p.y), dye, uTrim, uAccent);
  else if (uCut < 6.5) { float c = abs(sin(arm * 95.0 + 1.1 * sin(p.y * 120.0))); dye *= mix(1.0, 0.72 + 0.4 * c, 1.0 - smoothstep(0.004, 0.012, fwidth(arm))) * (1.0 - 0.25 * hoop(p.y * 150.0, 0.25) * step(p.y, 1.1)); }
  else if (uCut < 7.5) { float d = p.y + 0.62 * p.x - 1.3; dye = mix(dye, uTrim, smoothstep(-0.0008, 0.0008, d)); dye = mix(dye, uAccent, stripe(d + 0.022, 0.0055)); }
  else if (uCut < 8.5) {
    float front = step(0.03, p.z), pocket = max(stripe(p.y - 1.215, 0.0016) * step(arm, 0.075), stripe(arm - 0.075 - 0.45 * max(0.0, 1.215 - p.y), 0.0016) * step(p.y, 1.215) * step(1.1, p.y));
    dye *= 1.0 - 0.45 * pocket * front - 0.22 * hoop(arm * 160.0, 0.25) * step(p.y, 1.095) * (1.0 - sleeve);
    dye = mix(dye, uTrim, front * stripe(arm - 0.026 - 0.05 * (1.52 - p.y), 0.0028) * step(1.36 + 0.02 * step(0.0, p.x), p.y) * step(p.y, 1.53));
  }
  else if (uCut < 9.5) { float strap = stripe(arm - 0.082 - 0.05 * smoothstep(1.3, 1.5, p.y), 0.0145) * (1.0 - sleeve), edge = stripe(arm - 0.082 - 0.05 * smoothstep(1.3, 1.5, p.y), 0.0115); dye = mix(dye, uAccent * (0.72 + 0.28 * edge), strap); dye = mix(dye, vec3(0.55, 0.42, 0.16), strap * stripe(p.y - 1.088, 0.01)); }
  else if (uCut > 10.5) dye = club(lay * 71.0, dye);
  else { float x = hoop(p.x * 19.0, 0.035) + hoop(p.y * 19.0, 0.035), y = hoop(p.x * 19.0 + 0.5, 0.03) + hoop(p.y * 19.0 + 0.5, 0.03); dye = mix(mix(dye, uTrim, min(1.0, x)), uAccent, min(1.0, y) * 0.8); }
  // The game's mark, and the fine rib of a good polo.
  dye *= 1.0 + 0.16 * uCrest * pow(0.5 + 0.5 * cos(p.y * 418.88), 2.0) * (1.0 - smoothstep(0.002, 0.009, fwidth(p.y)));
  dye = mix(dye, uCut > 10.5 ? vec3(0.83, 0.64, 0.05) : uTrim, uCrest * monogram((p.xy - vec2(0.094, 1.438)) * (uCut > 10.5 ? 0.64 : 0.8)) * step(0.103, p.z));
  // A knitted top has no buttons.
  if (uCut > 5.5 && uCut < 6.5 || uCut > 7.5 && uCut < 8.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92), smoothstep(0.036, 0.024, arm) * step(1.36, p.y) * step(0.0, p.z));
  // Buttons of mother-of-pearl.
  else dye = mix(dye, vec3(0.78, 0.77, 0.72), smoothstep(0.0058, 0.0050, min(length(p.xy - vec2(0.0, 1.405)), min(length(p.xy - vec2(0.0, 1.445)), length(p.xy - vec2(0.0, 1.485))))) * step(0.05, p.z));
  // A long sleeve has its edge at the wrist, on the arm that portrait.ts paints.
  dye = mix(dye, uTrim, sleeve * stripe(hem - 0.1685, 0.0045) * uHem);
  diffuseColor.rgb *= dye;`;
const TROUSERS = /* glsl */`
  if (uPlaid > 0.5) {
    vec2 q = vec2(atan(p.z - 0.02, abs(p.x) - 0.1) * 0.09, p.y) * 14.0;
    float warp = hoop(q.x, 0.2) + hoop(q.y, 0.2), line = hoop(q.x + 0.5, 0.03) + hoop(q.y + 0.5, 0.03);
    diffuseColor.rgb = mix(mix(diffuseColor.rgb, diffuseColor.rgb * uDye * 1.3, warp * 0.5), uTrim, min(1.0, line) * 0.7);
  }
  float y = p.y - 1.049, belt = stripe(y, 0.018), buckle = stripe(y, 0.0165) * stripe(p.x, 0.021) * step(0.11, p.z) * max(1.0 - stripe(y, 0.0122) * stripe(p.x + 0.001, 0.0158), stripe(y, 0.0016) * stripe(p.x, 0.018));
  if (uCut > 6.5 && uCut < 7.5) diffuseColor.rgb = mix(diffuseColor.rgb, uAccent, stripe(p.z - 0.022, 0.006) * step(0.1, abs(p.x)) * step(p.y, 1.02));
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.05, 0.03, 0.02) * (1.0 - 0.45 * stripe(abs(y) - 0.0148, 0.0008)), vec3(0.4, 0.43, 0.44), buckle), belt * uBelt);`;
/** `uMesh` is for a trucker's hat: foam in front and netting behind. */
const CAP = /* glsl */`
  float bill = step(0.1, p.z) * step(p.y, 1.767) * step(1.0, length(vec2(p.x / 0.0905, (p.z - 0.056) / 0.107))); vec2 net = vec2(atan(p.x, p.z - 0.056) * 34.0, p.y * 330.0); float far = 1.0 - smoothstep(0.3, 0.9, fwidth(net.y));
  vec3 mesh = uTrim * (1.0 - 0.6 * far * (1.0 - smoothstep(0.12, 0.34, length(fract(net) - 0.5))));
  diffuseColor.rgb = mix(diffuseColor.rgb, mesh, max(0.0, uMesh) * (1.0 - smoothstep(0.093, 0.0945, p.z)) * step(1.752, p.y)); diffuseColor.rgb = mix(diffuseColor.rgb, uTrim, max(0.0, uMesh) * bill);
  diffuseColor.rgb = mix(diffuseColor.rgb, uTrim, uCrest * monogram((p.xy - vec2(0.0, 1.787)) * 0.54) * step(0.136, p.z));
  // The gap above the strap, which shows the forehead when the cap is on backward.
  if (uMesh < -0.5 && p.z < 0.0 && length(vec2(p.x / 0.036, max(0.0, p.y - 1.757) / 0.034)) < 1.0 && p.y > 1.757) discard;
  diffuseColor.rgb *= 1.0 - 0.18 * bill;`;

/** Big flowers and leaves, each cell of the print a little different. */
const BLOOMS = /* glsl */`
vec3 blooms(vec2 p, vec3 ground, vec3 petal, vec3 leaf) {
  vec3 c = ground; float soft = max(0.012, fwidth(p.y) * 14.0);
  for (int layer = 0; layer < 2; layer++) {
    vec2 q = p * (layer == 0 ? 17.0 : 12.5) + float(layer) * vec2(0.37, 0.61); q.x += 0.5 * mod(floor(q.y), 2.0); vec2 id = floor(q), f = fract(q) - 0.5; float h = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453), a = atan(f.y, f.x) + h * 6.283, r = length(f);
    if (layer == 0) { float blade = 0.42 * pow(abs(cos(a * 1.5)), 0.6); c = mix(c, leaf, smoothstep(soft, -soft, r - blade)); }
    else if (h > 0.25) { float edge = 0.36 * (0.72 + 0.28 * abs(cos(a * 2.5))); c = mix(c, petal * (0.75 + 0.5 * r / 0.36), smoothstep(soft, -soft, r - edge)); c = mix(c, vec3(0.75, 0.5, 0.06), smoothstep(soft, -soft, r - 0.075)); }
  }
  return c;
}
`;
/** Stripes that run with the cloth: over the shoulders by the shirt's own pattern pieces, back and front, and round the sleeves. In metres. */
const STRIPES = /* glsl */`
float stripeAlong(vec2 cloth, float hem) { return cloth.x > 0.715 ? hem : cloth.x > 0.36 ? 1.8 * cloth.y - 0.1166 : 1.7 * cloth.y - 0.0464; }
/** A light band with a paler thread along each edge. */
vec3 club(float x, vec3 ground) { return mix(mix(ground, uAccent, hoop(x, 0.165)), uTrim, hoop(x, 0.115)); }
`;
/** A collar cut from the same striped cloth as its shirt. The others are plain. */
const COLLAR = 'if (uCut > 10.5) diffuseColor.rgb = club(vCloth.y * 11.0 - 0.18, uDye);';
const linear = (hex: number): Color => new Color(hex);
/** Whether a golfer has a figure and face of their own, made in build.ts. */
export const own = (l: Look): boolean => !!l.face;
export const OTHERS = {
  head: 'uniform vec3 uDye, uTrim, uAccent; uniform float uCut, uPlaid, uCrest, uHem, uBelt, uMesh;\n/** Bands that repeat every 1 and are `half_` wide either side of the middle, fading to their average far away. */\nfloat hoop(float x, float half_) { float w = fwidth(x), d = abs(fract(x) - 0.5); return mix(1.0 - smoothstep(half_ - 0.6 * w, half_ + 0.6 * w, d), half_ * 2.0, smoothstep(0.35, 0.9, w)); }\n' + BLOOMS + STRIPES,
  panels: { shirt: SHIRT, trousers: TROUSERS, cap: CAP, plain: COLLAR } as Record<'shirt' | 'trousers' | 'cap' | 'plain', string>,
  uniforms: (l: Look): Record<string, IUniform> => ({
    uDye: { value: linear(l.shirt) }, uTrim: { value: linear(l.trim) }, uCut: { value: l.pattern }, uPlaid: { value: l.plaid ? 1 : 0 },
    uAccent: { value: linear(l.accent ?? l.trim) }, uCrest: { value: l.crest ? 1 : 0 }, uHem: { value: l.pattern === 11 || l.sleeve !== null && l.sleeve === l.shirt ? 0 : 1 }, uBelt: { value: l.pattern === 9 ? 0 : 1 }, uMesh: { value: l.hat === 'trucker' ? 1 : l.hat === 'backward' ? -1 : 0 },
    // A golfer whose shape has already been changed point by point needs no more of it here.
    uBuild: { value: own(l) ? new Vector2() : new Vector2(l.belly, l.woman ? 1 : 0) },
  }),
};
/** What the skin picture looks like on average, under this golfer's tint. */
export const flesh = (l: Look): Color => new Color(0.63, 0.4, 0.31).multiply(new Color(l.skin));
export const bareArm = (l: Look): Color => (l.sleeve === null ? flesh(l) : new Color(l.sleeve));

/** The few materials that everything worn on the head and wrists is made of. They are kept from one golfer to the next. */
export class Fabrics {
  readonly felt = new MeshStandardMaterial({ roughness: 0.95, side: DoubleSide }); readonly knit = new MeshStandardMaterial({ roughness: 0.96, side: DoubleSide, vertexColors: true });
  readonly dark = new MeshStandardMaterial({ color: 0x08090c, roughness: 0.12, metalness: 0.3 }); readonly metal = new MeshStandardMaterial({ roughness: 0.32, metalness: 0.45, vertexColors: true }); readonly strands = strandMaterial(); readonly tress = tressMaterial(); readonly coat = coatMaterial();
  dispose(): void { for (const m of [this.felt, this.knit, this.dark, this.metal, this.strands, this.tress, this.coat]) m.dispose(); }
}
export interface Extra { mesh: Mesh; bone: string }
/** Whether the top of the head shows. */
export const bareheaded = (l: Look): boolean => !!l.cut && (l.hat === 'none' || l.hat === 'visor');

/** Hats that are not the cap, glasses, hair, beards and watches. Each hangs on one bone, and `rest` is where the bones turn. */
export function headwear(l: Look, rest: Record<string, { head: Vector3; tail: Vector3 }>, fabric: Fabrics, skin: Mesh, skull: () => Skull): Extra[] {
  const out: Extra[] = [], put = (g: BufferGeometry, m: MeshStandardMaterial, name: string, bone = 'head') => { const { head } = rest[bone]; g.translate(-head.x, -head.y, -head.z); const mesh = name === 'tail' ? new Tail(g, m) : name === 'tresses' ? new Tresses(g, m) : new Mesh(g, m); mesh.name = name; mesh.receiveShadow = true; mesh.castShadow = !['glasses', 'whiskers', 'earrings', 'tresses'].includes(name); mesh.frustumCulled = false; out.push({ mesh, bone }); };
  const tied = (g: BufferGeometry, y: number, z: number) => { put(g, fabric.strands, 'tail'); (out[out.length - 1].mesh as Tail).knot.set(0, y, z).sub(rest.head.head); };
  const hat = hatShape(l), hair = hairColour(l); fabric.strands.color.copy(hair);
  if (hat) { if (l.tilt) { hat.translate(0, -1.8, -0.055); hat.scale(1.06, 1.05, 1.06); hat.rotateZ(l.tilt); hat.rotateX(-0.6 * Math.abs(l.tilt)); hat.translate(0.05 * l.tilt, 1.8, 0.055); } fabric.felt.color.set(l.hat === 'straw' ? l.hatColour === 0xffffff ? 0xe9e2cc : 0xdcc48c : l.hatColour); put(hat, fabric.felt, 'hat'); }
  if (l.hat === 'beanie') put(beanie(skull(), new Color(l.hatColour), new Color(l.accent ?? l.hatColour)), fabric.knit, 'hat');
  if (l.hat === 'visor') put(band(skull(), new Color(l.hatColour)), fabric.knit, 'hat');
  if (l.glasses) put(shades(), fabric.dark, 'glasses');
  if (l.specs !== undefined) { const g = frames(new Color(l.specs)); g.translate(0, 0, perched(skin.geometry)); put(g, fabric.metal, 'glasses'); }
  if (bareheaded(l)) { put(skull().scalp(), skin.material as MeshStandardMaterial, 'scalp'); const cut = combed(l) ? null : hairdo(l, skull()); if (cut) put(cut, fabric.strands, 'hairdo'); }
  if (tucked(l) || combed(l)) { const { hairs, coat } = comb(l, skull(), tucked(l)); fabric.tress.color.copy(hair); fabric.coat.color.copy(hair); put(coat, fabric.coat, 'hairdo'); put(hairs, fabric.tress, 'tresses'); }
  if (l.mane) put(mane(), fabric.strands, 'mane'); else if (l.cut === 'braids') tied(ropes(), 1.768, -0.058); else if (l.cut === 'back' || (l.woman && !l.cut)) tied(ponytail(), 1.735, -0.05);
  const beard = whiskers(l, skin.geometry); if (beard) put(beard, fabric.strands, 'whiskers');
  if (l.earrings !== undefined) put(studs(new Color(l.earrings)), fabric.metal, 'earrings');
  if (l.pattern === 8) { const g = hood(new Color(l.shirt)); put(g, fabric.knit, 'hood', 'spine01'); }
  if (l.watch !== undefined) put(watchband(rest['lowerarm02.R'].head, rest['wrist.R'].head, new Color(l.watch)), fabric.metal, 'watch', 'lowerarm02.R');
  return out;
}
const dyed = (g: BufferGeometry, c: Color, k = 1): BufferGeometry => { const n = g.attributes.position.count, d = new Float32Array(n * 3); for (let i = 0; i < n; i++) d.set([c.r * k, c.g * k, c.b * k], i * 3); g.setAttribute('color', new Float32BufferAttribute(d, 3)); g.deleteAttribute('uv'); return g; };
/** How far forward glasses have to sit to stay clear of the brow and the bridge of the nose. */
function perched(skin: BufferGeometry): number {
  const p = skin.attributes.position; let out = 0; for (let i = 0; i < p.count; i++) {
    const x = Math.abs(p.getX(i)), y = p.getY(i); if (x > 0.056 || y < 1.7185 || y > 1.7545) continue;
    const rim = x > 0.0095, z = rim ? 0.1575 - 0.2 * (x - 0.0325) : 0.1625; if (rim || y > 1.742) out = Math.max(out, p.getZ(i) + 0.0015 - z);
  }
  return Math.min(out, 0.02);
}
/** The frames of a pair of clear glasses. */
function frames(c: Color): BufferGeometry {
  const all: BufferGeometry[] = []; for (const s of [1, -1]) {
    const rim = new TorusGeometry(1, 0.075, 8, 40), p = rim.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), a = Math.atan2(y, x), r = Math.pow(Math.abs(Math.cos(a)) ** 3.2 + Math.abs(Math.sin(a)) ** 3.2, -1 / 3.2); p.setXY(i, x * r * 0.0235, y * r * 0.0172); p.setZ(i, p.getZ(i) * 0.02); } rim.computeVertexNormals(); rim.rotateY(s * 0.2); rim.translate(s * 0.0325, 1.7355, 0.157); all.push(rim);
    const arm = new CylinderGeometry(0.0016, 0.0016, 0.1, 6); arm.scale(1, 1, 1.6); arm.rotateX(Math.PI / 2); arm.rotateY(-s * 0.16); arm.translate(s * 0.0665, 1.741, 0.1); all.push(arm);
  }
  const bridge = new TorusGeometry(0.0095, 0.0015, 6, 12, Math.PI); bridge.translate(0, 1.7365, 0.1625); all.push(bridge); return mergeGeometries(all.map((g) => dyed(g.toNonIndexed(), c)))!;
}
function studs(c: Color): BufferGeometry { return mergeGeometries([1, -1].map((s) => { const g = new SphereGeometry(0.0042, 10, 8); g.translate(s * 0.0835, 1.6975, 0.052); return dyed(g, c); }))!; }
/** A silver band set with stones, on the forearm just above the wrist. */
function watchband(elbow: Vector3, wrist: Vector3, c: Color): BufferGeometry {
  const along = wrist.clone().sub(elbow).normalize(), at = elbow.clone().lerp(wrist, 0.86), turn = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), along), all: BufferGeometry[] = [], silver = new Color(0.62, 0.63, 0.64), W = 0.0275, H = 0.0275;
  const ring = new CylinderGeometry(1, 1, 0.011, 40, 1, true); ring.rotateX(Math.PI / 2); ring.scale(W, H, 1); all.push(dyed(ring, silver));
  for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2, stone = new SphereGeometry(1, 10, 8); stone.scale(0.0022, 0.0049, 0.0048); stone.rotateZ(a); stone.translate(Math.cos(a) * W, Math.sin(a) * H, 0); all.push(dyed(stone, c, i % 2 ? 1 : 0.85)); }
  const dial = new CylinderGeometry(0.0145, 0.0155, 0.007, 24); dial.rotateX(Math.PI / 2); dial.rotateY(Math.PI / 2); const up = new Vector3(0, 1, 0).applyQuaternion(turn.clone().invert()), a = Math.atan2(up.y, up.x); dial.translate(W + 0.002, 0, 0); dial.rotateZ(a); all.push(dyed(dial, silver, 0.9));
  const glass = new CylinderGeometry(0.0118, 0.0118, 0.001, 24); glass.rotateX(Math.PI / 2); glass.rotateY(Math.PI / 2); glass.translate(W + 0.0062, 0, 0); glass.rotateZ(a); all.push(dyed(glass, new Color(0.03, 0.04, 0.05)));
  const g = mergeGeometries(all.map((q) => q.toNonIndexed()))!; g.applyQuaternion(turn); g.translate(at.x, at.y, at.z); return g;
}
/** A hood lying on the shoulders, with its neckline running round to the throat. */
function hood(c: Color, around = 48, tube = 14): BufferGeometry {
  const at: number[] = [], tint: number[] = [], index: number[] = [];
  for (let i = 0; i <= around; i++) for (let j = 0; j <= tube; j++) {
    const a = (i / around) * Math.PI * 2, back = 0.5 - 0.5 * Math.cos(a), b = (j / tube) * Math.PI * 2, full = back ** 1.6, rx = 0.074 + 0.02 * back, w = 0.0125 + 0.026 * full, h = 0.015 + 0.036 * full, y = 1.531 + 0.052 * back ** 0.7 - 0.012 * full, fold = 1 + 0.12 * full * Math.sin(b * 3 + a * 2);
    const out = Math.cos(b) * w * fold + 0.5 * w, dir = [Math.sin(a), Math.cos(a)]; at.push(dir[0] * (rx + out), y + Math.sin(b) * h * fold - 0.35 * out * full, 0.02 + dir[1] * (0.074 + out) - 0.026 * back); const k = 0.86 + 0.14 * Math.sin(b * 0.5); tint.push(c.r * k, c.g * k, c.b * k, 1);
  }
  for (let i = 0; i < around; i++) for (let j = 0; j < tube; j++) { const a = i * (tube + 1) + j, b = a + tube + 1; index.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(at, 3)); g.setAttribute('color', new Float32BufferAttribute(tint, 4)); g.setIndex(index); g.computeVertexNormals(); return g;
}
export function hatShape(l: Look, around = 28): BufferGeometry | null {
  if (l.hat !== 'bucket' && l.hat !== 'straw') return null;
  const straw = l.hat === 'straw'; if (l.face) return straw ? western(around * 2) : brimmed(around * 2);
  const rows: [number, number][] = straw ? [[0, 0.118], [0.04, 0.12], [0.072, 0.112], [0.084, 0.09], [0.09, 0.02], [0.094, 0.004], [0.13, -0.003], [0.172, 0.004]] : [[0, 0.108], [0.05, 0.106], [0.078, 0.095], [0.088, 0.05], [0.093, 0.004], [0.112, -0.022], [0.134, -0.045]];
  const g = new LatheGeometry(rows.map(([r, y]) => new Vector2(r, y)).reverse(), around); g.scale(1, 1, 1.2); g.rotateX(-0.08); g.translate(0, 1.768, 0.054); return g;
}
/** A straw hat with a pinched crown, a dark band and a brim that turns up at the sides. */
function western(around: number): BufferGeometry {
  const rows: [number, number][] = [[0, 0.1], [0.03, 0.102], [0.058, 0.101], [0.074, 0.094], [0.083, 0.078], [0.089, 0.04], [0.0925, 0.014], [0.094, 0.006], [0.105, 0.002], [0.13, 0], [0.155, 0.001], [0.171, 0.004], [0.172, 0.0015]], g = new LatheGeometry(rows.map(([r, y]) => new Vector2(r, y)).reverse(), around), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.hypot(x, z), brim = Math.max(0, r - 0.096) / 0.075, up = (x / (r || 1)) ** 2, top = Math.max(0, (y - 0.045) / 0.041); p.setXYZ(i, x * (1 - 0.1 * brim * up) * (1 - 0.16 * Math.min(1, top) * Math.max(0, z / 0.09)), y + 0.034 * up * brim ** 1.6 - 0.012 * brim * (1 - up) - 0.011 * Math.min(1, top) * Math.exp(-((x / 0.022) ** 2)) * (r < 0.078 ? 1 : 0), z * 1.2); }
  g.computeVertexNormals(); g.rotateX(-0.05); g.translate(0, 1.768, 0.055); return g;
}
/** A bucket hat that leaves the eyes in view. */
function brimmed(around: number): BufferGeometry {
  const rows: [number, number][] = [[0, 0.098], [0.035, 0.098], [0.066, 0.094], [0.077, 0.087], [0.083, 0.066], [0.09, 0.03], [0.0935, 0.008], [0.096, 0.002], [0.112, -0.01], [0.13, -0.021], [0.142, -0.027], [0.1425, -0.0295]], g = new LatheGeometry(rows.map(([r, y]) => new Vector2(r, y)).reverse(), around), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getX(i), p.getZ(i)), r = Math.hypot(p.getX(i), p.getZ(i)); p.setY(i, p.getY(i) + 0.003 * Math.sin(a * 5) * Math.max(0, r - 0.1) / 0.04); }
  g.scale(1, 1, 1.18); g.computeVertexNormals(); g.rotateX(-0.1); g.translate(0, 1.764, 0.054); return g;
}
function shades(): BufferGeometry {
  const lens = [1, -1].map((s) => { const g = new SphereGeometry(1, 14, 10); g.scale(0.026, 0.019, 0.006); g.rotateY(s * 0.24); g.translate(s * 0.033, 1.737, 0.151); return g; });
  const arms = [1, -1].map((s) => { const g = new CylinderGeometry(0.002, 0.002, 0.1, 6); g.rotateX(Math.PI / 2); g.rotateY(-s * 0.1); g.translate(s * 0.068, 1.74, 0.097); return g; });
  const bridge = new TorusGeometry(0.009, 0.002, 6, 10, Math.PI); bridge.translate(0, 1.737, 0.157); return mergeGeometries([...lens, ...arms, bridge])!;
}
/** Hair down to the shoulders: round the back of the head and forward of the ears, open at the face. */
function mane(around = 56, down = 16): BufferGeometry {
  const at: number[] = [], tint: number[] = [], uv: number[] = [], index: number[] = [];
  for (let j = 0; j <= down; j++) for (let i = 0; i <= around; i++) {
    const v = j / down, u = (i / around) * 2 - 1, wide = (2.02 + 0.22 * Math.sin(Math.min(1, v * 1.5) * Math.PI)) * u, long = 0.262 + 0.03 * Math.cos(u * 2.6) + 0.008 * Math.sin(i * 2.3), y = 1.792 - v * long;
    const wave = 0.004 * Math.sin(i * 1.1 + v * 5) + 0.006 * v * Math.sin(v * 9 + u * 3), top = Math.min(1, v * 5), rx = 0.064 + 0.026 * Math.sin(top * Math.PI * 0.5) + 0.011 * Math.sin(v * 2.6) + wave, rz = 0.082 + 0.03 * Math.sin(top * Math.PI * 0.5) - 0.014 * v + wave;
    // The front edges turn in toward the jaw.
    const edge = Math.max(0, Math.abs(u) - 0.8) * 5, r = 1 - 0.1 * edge * edge; at.push(Math.sin(wide) * rx * r, y, 0.042 - 0.004 * v - Math.cos(wide) * rz * r); const k = 0.82 + 0.3 * Math.abs(Math.sin(i * 1.93 + 0.5 * Math.sin(v * 3))) - 0.25 * (1 - top); tint.push(k, k, k, 1 - 0.6 * Math.max(0, v - 0.9) * 10); uv.push(u * 3, v * 1.6);
  }
  for (let j = 0; j < down; j++) for (let i = 0; i < around; i++) { const a = j * (around + 1) + i, b = a + around + 1; index.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(at, 3)); g.setAttribute('color', new Float32BufferAttribute(tint, 4)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2)); g.setIndex(index); g.computeVertexNormals(); return g;
}
/** The ponytail of somebody far off. */
export function tailShape(around = 12, down = 14): BufferGeometry {
  const g = new SphereGeometry(1, around, down), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), fall = (1 - y) / 2, r = 0.031 * (1 - 0.45 * fall); p.setXYZ(i, p.getX(i) * r, 1.73 - fall * 0.24, -0.052 - Math.sin(fall * 2.1) * 0.035 + p.getZ(i) * r); }
  g.computeVertexNormals(); return g;
}
