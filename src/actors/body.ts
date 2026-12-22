import {
  Bone, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Matrix4, MeshPhysicalMaterial, MeshStandardMaterial, Skeleton, SkinnedMesh, Vector3, type Texture,
} from 'three';
import { smooth } from './smooth';

type Slice = [offset: number, length: number];
interface PartData { name: string; position: Slice; normal: Slice; uv: Slice; bone: Slice; weight: Slice; index: Slice }
export interface GolferData {
  bones: [name: string, parent: number, hx: number, hy: number, hz: number, tx: number, ty: number, tz: number][];
  parts: PartData[];
}
export interface GolferAssets {
  data: GolferData; bin: ArrayBuffer;
  tex: Record<'skin' | 'shoes' | 'hair' | 'eyes' | 'brows' | 'lashes' | 'cloth' | 'clothNormal' | 'knit', Texture>;
}

/**
 * The golfer's skinned body. It faces +z with its left hand toward +x, feet on y = 0.
 * Bones carry no rest rotation, so a bone's rotation is simply how far it has turned from the standing pose.
 */
export class Body {
  readonly group = new Group();
  readonly bones: Record<string, Bone> = {};
  readonly rest: Record<string, { head: Vector3; tail: Vector3 }> = {};
  readonly meshes: SkinnedMesh[] = [];
  /** Hidden when the camera sits inside the head. */
  readonly headParts: SkinnedMesh[] = [];

  constructor(assets: GolferAssets) {
    const { data, bin } = assets, list: Bone[] = [];
    data.bones.forEach(([name, parent, hx, hy, hz, tx, ty, tz], i) => {
      const b = new Bone(); b.name = name;
      this.rest[name] = { head: new Vector3(hx, hy, hz), tail: new Vector3(tx, ty, tz) };
      const p = parent >= 0 ? data.bones[parent] : null;
      b.position.set(hx - (p ? p[2] : 0), hy - (p ? p[3] : 0), hz - (p ? p[4] : 0));
      if (p) list[parent].add(b); else this.group.add(b);
      list[i] = b; this.bones[name] = b;
    });
    const inverses = data.bones.map((b) => new Matrix4().makeTranslation(-b[2], -b[3], -b[4]));
    const skeleton = new Skeleton(list, inverses), axis = this.rest['wrist.L'].head.clone().sub(this.rest['lowerarm02.L'].head).normalize();
    const material = materials(assets);
    for (const p of data.parts) {
      const g = new BufferGeometry(), raw = new Int16Array(bin, p.position[0], p.position[1]), pos = new Float32Array(raw.length);
      for (let i = 0; i < raw.length; i++) pos[i] = raw[i] / 16000;
      g.setAttribute('position', new BufferAttribute(pos, 3));
      g.setAttribute('normal', new BufferAttribute(new Int8Array(bin, p.normal[0], p.normal[1]), 3, true));
      g.setAttribute('uv', new BufferAttribute(new Float32Array(bin, p.uv[0], p.uv[1]), 2));
      g.setAttribute('skinIndex', new BufferAttribute(new Uint8Array(bin, p.bone[0], p.bone[1]), 4));
      g.setAttribute('skinWeight', new BufferAttribute(new Uint8Array(bin, p.weight[0], p.weight[1]), 4, true));
      g.setIndex(new BufferAttribute(new Uint16Array(bin, p.index[0], p.index[1]), 1));
      if (p.name === 'skin') tuck(g, this.rest);
      if (['shirt', 'trousers', 'collar', 'cap', 'glove'].includes(p.name)) smooth(g);
      const under = p.name === 'glove' && cuff(g, this.rest['wrist.L'].head, axis, list.indexOf(this.bones['wrist.L']), ['lowerarm01.L', 'lowerarm02.L'].map((n) => list.indexOf(this.bones[n])));
      const m = new SkinnedMesh(g, material[p.name]);
      m.bind(skeleton, new Matrix4()); m.frustumCulled = false; m.name = p.name;
      this.group.add(m); this.meshes.push(m);
      if (under) { const wristSkin = new SkinnedMesh(under, material.skin); wristSkin.bind(skeleton, new Matrix4()); wristSkin.frustumCulled = false; wristSkin.name = 'skin'; this.group.add(wristSkin); this.meshes.push(wristSkin); }
      if (['cap', 'hair', 'eyes', 'brows', 'lashes', 'collar'].includes(p.name)) this.headParts.push(m);
    }
  }
}

/** Leaves out the part of each arm that a sleeve always hides, so skin never shows through the cloth as the shoulder moves. */
function tuck(g: BufferGeometry, rest: Body['rest']): void {
  const pos = g.attributes.position, p = new Vector3(), hidden = new Uint8Array(pos.count);
  for (const s of ['.L', '.R']) {
    const from = rest['upperarm01' + s].head, line = rest['lowerarm01' + s].head.clone().sub(from).normalize();
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).sub(from); const along = p.dot(line); p.addScaledVector(line, -along); const r = p.length(); if (r > 0.1 || along < -0.05 || along > 0.16) continue;
      if (along < 0.125) hidden[i] = 1; else { const k = (0.16 - along) / 0.035; p.multiplyScalar(1 - (0.008 * k) / r).addScaledVector(line, along).add(from); pos.setXYZ(i, p.x, p.y, p.z); }
    }
  }
  const all = g.index!.array, kept: number[] = [];
  for (let i = 0; i < all.length; i += 3) if (!(hidden[all[i]] && hidden[all[i + 1]] && hidden[all[i + 2]])) kept.push(all[i], all[i + 1], all[i + 2]);
  g.setIndex(kept);
}

/** Finishes the glove with a rounded band round the wrist. The band follows the glove's own outline and covers its ragged edge.
 * The same patch is returned again to be drawn as the skin inside it. */
function cuff(g: BufferGeometry, wrist: Vector3, axis: Vector3, bone: number, fore: number[]): BufferGeometry {
  const AROUND = 28, pos = g.attributes.position, p = new Vector3(), side = new Vector3(0, 1, 0).cross(axis).normalize(), up = new Vector3().crossVectors(axis, side);
  let end = Infinity; const from: { along: number; angle: number; r: number; i: number }[] = [];
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).sub(wrist); const along = p.dot(axis); end = Math.min(end, along);
    if (along < 0.03) from.push({ along, angle: Math.atan2(p.dot(up), p.dot(side)), r: p.addScaledVector(axis, -along).length(), i });
  }
  // How far out the hand is in each direction, close to the edge, smoothed round the wrist.
  const reach = Array.from({ length: AROUND }, (_, k) => { const a = (k / AROUND) * Math.PI * 2; let sum = 0, w = 0; for (const v of from) { const d = Math.atan2(Math.sin(v.angle - a), Math.cos(v.angle - a)), c = Math.exp(-((d / 0.25) ** 2) - ((v.along - end - 0.008) / 0.01) ** 2); sum += v.r * c; w += c; } return sum / w; });
  const nearest = (q: Vector3) => { let best = 0, d = Infinity; for (const v of from) { const e = p.fromBufferAttribute(pos, v.i).distanceToSquared(q); if (e < d) { d = e; best = v.i; } } return best; };
  // Outline of the band: distance along the arm, and how far it stands off the hand.
  const rows = [[-0.004, -0.002], [-0.0055, 0.0018], [-0.004, 0.0036], [0.006, 0.0032], [0.02, 0.0027], [0.0245, 0.002], [0.026, -0.0015]], base = pos.count;
  const grown = (name: string) => { const a = g.attributes[name] as BufferAttribute, more = new (a.array.constructor as new (n: number) => typeof a.array)(a.array.length + rows.length * AROUND * a.itemSize); more.set(a.array as never); const b = new BufferAttribute(more, a.itemSize, a.normalized); g.setAttribute(name, b); return { a, b }; };
  const ring: Vector3[] = [], near: number[] = [];
  for (const [along, off] of rows) for (let k = 0; k < AROUND; k++) {
    const a = (k / AROUND) * Math.PI * 2, r = (reach[(k + 1) % AROUND] + reach[k] * 2 + reach[(k + AROUND - 1) % AROUND]) / 4 + off;
    const q = wrist.clone().addScaledVector(axis, end + along).addScaledVector(side, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r); ring.push(q); near.push(nearest(q));
  }
  const position = grown('position').b, normal = grown('normal').b; ring.forEach((q, i) => position.setXYZ(base + i, q.x, q.y, q.z));
  for (const name of ['uv', 'skinIndex', 'skinWeight']) { const { a, b } = grown(name); near.forEach((n, i) => { for (let c = 0; c < a.itemSize; c++) b.array[(base + i) * a.itemSize + c] = a.array[n * a.itemSize + c]; }); }
  const index: number[] = [], bare: number[] = [], all = g.index!.array, edge = (i: number) => p.fromBufferAttribute(position, i).sub(wrist).dot(axis) < end + 0.016;
  for (let i = 0; i < all.length; i += 3) { index.push(all[i], all[i + 1], all[i + 2]); if (edge(all[i]) || edge(all[i + 1]) || edge(all[i + 2])) bare.push(all[i], all[i + 1], all[i + 2]); }
  for (let j = 0; j < rows.length - 1; j++) for (let k = 0; k < AROUND; k++) { const a = base + j * AROUND + k, b = base + j * AROUND + ((k + 1) % AROUND); index.push(a, b, a + AROUND, b, b + AROUND, a + AROUND); }
  // The band moves as one piece with the hand, so the forearm turns inside it.
  for (let i = 0; i < near.length; i++) { (g.attributes.skinIndex as BufferAttribute).setXYZW(base + i, bone, 0, 0, 0); (g.attributes.skinWeight as BufferAttribute).setXYZW(base + i, 1, 0, 0, 0); }
  g.setIndex(index);
  for (let j = 0; j < rows.length; j++) for (let k = 0; k < AROUND; k++) {
    const i = j * AROUND + k, along = ring[Math.min(rows.length - 1, j + 1) * AROUND + k].clone().sub(ring[Math.max(0, j - 1) * AROUND + k]), round = ring[j * AROUND + ((k + 1) % AROUND)].clone().sub(ring[j * AROUND + ((k + AROUND - 1) % AROUND)]);
    const n = round.cross(along).normalize(); if (n.dot(ring[i].clone().sub(wrist)) < 0 && j > 0 && j < rows.length - 1) n.negate(); normal.setXYZ(base + i, n.x, n.y, n.z);
  }
  const under = new BufferGeometry(); for (const name of ['position', 'normal', 'uv', 'skinIndex', 'skinWeight']) under.setAttribute(name, g.attributes[name].clone());
  // The skin at the wrist bends with the arm, just inside the glove. The glove itself bends only with the hand, so no gap opens at its edge.
  for (let i = 0; i < base; i++) { p.fromBufferAttribute(pos, i).sub(wrist); const along = p.dot(axis); p.addScaledVector(axis, -along).multiplyScalar(0.8).addScaledVector(axis, along).add(wrist); if (along > end + 0.004) under.attributes.position.setXYZ(i, p.x, p.y, p.z); }
  const joint = g.attributes.skinIndex as BufferAttribute; for (let i = 0; i < base * 4; i++) if (fore.includes(joint.array[i])) joint.array[i] = bone;
  return under.setIndex(bare);
}

/**
 * Creases and seams, worked out from where each point sits on the standing body (metres, y up).
 * `...Height` is how far the cloth stands proud; `...Shade` darkens the bottoms of folds and the stitching.
 */
const CREASES = /* glsl */`
float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float puff(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
// Ridges with soft crests, bent out of line by slower noise.
float ridge(vec3 p) { p += (puff(p * 0.45) - 0.5) * 1.6; float a = 1.0 - abs(puff(p) * 2.0 - 1.0), b = 1.0 - abs(puff(p * 2.1 + 9.0) * 2.0 - 1.0); return smoothstep(0.1, 1.05, a) * 0.72 + smoothstep(0.1, 1.05, b) * 0.28; }
float line(float d, float w) { return smoothstep(w, 0.0, abs(d)); }
float shirtFolds(vec3 p) {
  float side = abs(p.x) + (puff(p * vec3(5.0, 4.0, 5.0)) - 0.5) * 0.16, waist = smoothstep(1.26, 1.06, p.y), arm = smoothstep(0.19, 0.25, side);
  // Gathered across the waist, pulled from chest to shoulder, bunched in the sleeve.
  float low = ridge(vec3(p.x * 6.0, p.y * 17.0 + side * 9.0, p.z * 6.0)), pull = ridge(vec3(p.x * 7.0 + p.y * 6.0, p.y * 6.0 - side * 13.0, p.z * 7.0));
  return mix(low * waist + pull * 0.55 * (1.0 - waist), ridge(vec3(side * 14.0 - p.y * 9.0, p.y * 9.0, p.z * 9.0)) * 0.8, arm);
}
float shirtHeight(vec3 p) { float side = abs(p.x); return shirtFolds(p) * 0.0085 - 0.0011 * line(p.y - 1.05, 0.004) - 0.001 * line(side * 0.72 + (1.53 - p.y) * 0.7 - 0.2425, 0.003); }
float shirtShade(vec3 p) { return 0.72 + 0.4 * shirtFolds(p) - 0.12 * line(p.y - 1.05, 0.0025); }
float trousersFolds(vec3 p) {
  float leg = abs(p.x), knee = smoothstep(0.2, 0.0, abs(p.y - 0.56)), hem = smoothstep(0.32, 0.1, p.y), seat = smoothstep(0.75, 0.95, p.y);
  float down = ridge(vec3(p.x * 16.0, p.y * 3.2, p.z * 16.0)), across = ridge(vec3(p.x * 7.0, p.y * 21.0 + p.z * 13.0, p.z * 7.0));
  return mix(down * 0.55, across, clamp(knee * 0.8 + hem + seat * 0.65, 0.0, 1.0));
}
float trousersHeight(vec3 p) { return trousersFolds(p) * 0.0085 + 0.0012 * line(abs(p.x) - 0.112, 0.004) * step(0.02, p.z) * step(p.y, 0.86); }
float trousersShade(vec3 p) { return 0.76 + 0.32 * trousersFolds(p) - 0.14 * line(p.z - 0.018, 0.0016) * step(p.y, 1.0); }
float capSeam(vec3 p) { vec2 c = p.xz - vec2(0.0, 0.056); float a = atan(c.x, c.y) / 1.0471976; return line(fract(a + 0.5) - 0.5, 0.0022 / max(length(c), 0.012)) * step(length(c), 0.112) * step(1.752, p.y); }
float capHeight(vec3 p) { return -0.0009 * capSeam(p); }
float capShade(vec3 p) { return 1.0 - 0.22 * capSeam(p) - 0.12 * smoothstep(0.004, 0.0, abs(p.y - 1.75)); }`;

/** Fine cloth weave over the baked folds, plus the soft edge light that cotton has. */
function cloth(tex: GolferAssets['tex'], color: number, weave: number, sheen: number, folds = true, kind: 'shirt' | 'trousers' | 'cap' | 'plain' = 'plain'): MeshPhysicalMaterial {
  const m = new MeshPhysicalMaterial({
    color, map: folds ? tex.cloth : null, normalMap: folds ? tex.clothNormal : null, roughness: 0.88, side: DoubleSide,
    sheen, sheenRoughness: 0.55, sheenColor: new Color(color).lerp(new Color(0xffffff), 0.5),
  });
  m.onBeforeCompile = (s) => {
    s.uniforms.uKnit = { value: tex.knit };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vCloth; varying vec3 vRest;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvCloth = uv; vRest = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vCloth; varying vec3 vRest; uniform sampler2D uKnit;\n${CREASES}`)
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
vec2 knit = (texture2D(uKnit, vCloth * ${weave.toFixed(1)}).xy * 2.0 - 1.0) * smoothstep(5.0, 1.0, length(vViewPosition));
normal = normalize(normal + vec3(knit * 0.35, 0.0));
${kind === 'plain' ? '' : `float fold = ${kind}Height(vRest);
vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), rx = cross(py, normal), ry = cross(normal, px); float area = dot(px, rx);
vec3 slope = sign(area) * (dFdx(fold) * rx + dFdy(fold) * ry);
normal = normalize(abs(area) * normal - slope);`}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${kind === 'plain' ? '' : `diffuseColor.rgb *= ${kind}Shade(vRest);`}`);
  };
  m.customProgramCacheKey = () => `cloth${weave}${folds}${kind}`;
  return m;
}

function materials({ tex }: GolferAssets): Record<string, MeshStandardMaterial> {
  const skin = new MeshPhysicalMaterial({ map: tex.skin, roughness: 0.52, color: 0xf0dccf, sheen: 0.25, sheenRoughness: 0.5, sheenColor: new Color(0.9, 0.35, 0.22) });
  return {
    skin,
    glove: new MeshStandardMaterial({ color: 0xe9e8e4, roughness: 0.7, side: DoubleSide }),
    shoes: new MeshStandardMaterial({ map: tex.shoes, color: 0xffffff, roughness: 0.5 }),
    eyes: new MeshStandardMaterial({ map: tex.eyes, roughness: 0.12, transparent: false }),
    brows: new MeshStandardMaterial({ map: tex.brows, color: 0x8a6a52, transparent: true, depthWrite: false, roughness: 0.9 }),
    lashes: new MeshStandardMaterial({ map: tex.lashes, transparent: true, depthWrite: false, roughness: 0.9, side: DoubleSide }),
    hair: new MeshStandardMaterial({ map: tex.hair, alphaTest: 0.35, alphaToCoverage: true, roughness: 0.62, side: DoubleSide, color: 0xb9a596 }),
    shirt: cloth(tex, 0xb23a34, 60, 0.12, true, 'shirt'),
    collar: cloth(tex, 0xa8342f, 24, 0.12, false),
    trousers: cloth(tex, 0xd3cab6, 130, 0.12, true, 'trousers'),
    cap: cloth(tex, 0xf1efe9, 20, 0.15, false, 'cap'),
  };
}
