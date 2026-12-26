import {
  Bone, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Matrix4, MeshPhysicalMaterial, MeshStandardMaterial, Skeleton, SkinnedMesh, Vector3, type IUniform, type Mesh, type Texture,
} from 'three';
import { lengthen, tuck } from './sleeve';
import { STITCH, PANELS, leather, tailor } from './kit';
import { makeUp, portraitMaterials, shapePortrait } from './portrait';
import type { Look } from '../people/look';
import { BUILD, Fabrics, OTHERS, bareheaded, flesh, headwear } from './wardrobe';
import { fitted, reversed } from './build';
import { Skull } from './hair';
import { smooth } from './smooth';
import { bendPalm, knuckles } from './knuckles';
import { port } from '../render/port';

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
  readonly headParts: Mesh[] = [];

  /** Every golfer shares one set of shapes and pictures, so `like` is only a promise. Without `wear` this is the player; with a `Look` it is somebody else altogether. */
  constructor(private readonly assets: GolferAssets, _like?: Body, wear?: Wear | Look) {
    const data = { ...assets.data, bones: knuckles(assets.data.bones) }, list: Bone[] = [], look = wear && 'name' in wear ? wear : undefined, work = wear && !look ? wear as Wear : undefined;
    data.bones.forEach(([name, parent, hx, hy, hz, tx, ty, tz], i) => {
      const b = new Bone(); b.name = name;
      this.rest[name] = { head: new Vector3(hx, hy, hz), tail: new Vector3(tx, ty, tz) };
      const p = parent >= 0 ? data.bones[parent] : null;
      b.position.set(hx - (p ? p[2] : 0), hy - (p ? p[3] : 0), hz - (p ? p[4] : 0));
      if (p) list[parent].add(b); else this.group.add(b);
      list[i] = b; this.bones[name] = b;
    });
    const inverses = data.bones.map((b) => new Matrix4().makeTranslation(-b[2], -b[3], -b[4]));
    const skeleton = new Skeleton(list, inverses), material = look ? {} : materials(assets, undefined, work);
    for (const { name, geometry } of shapes(assets, data, this.rest)) {
      const m = new SkinnedMesh(geometry, material[name]);
      m.bind(skeleton, new Matrix4()); m.frustumCulled = false; m.name = name;
      this.group.add(m); this.meshes.push(m); this.shape.set(m, geometry);
      if (FACE.includes(name)) this.headParts.push(m);
    }
    if (look) this.dress(look);
  }
  /** The shared shape of each mesh, whatever this golfer has made of it. */
  private readonly shape = new Map<SkinnedMesh, BufferGeometry>();
  private readonly worn: Mesh[] = [];
  private fabric: Fabrics | null = null; private kit: Record<string, MeshStandardMaterial> | null = null;

  /**
   * Turns this body into a golfer, in place and as often as needed. The first time replaces the materials, and later times only change
   * their colours, so no shader has to be built again. With WebGL, whatever casts light on the scene has to be shown the new materials
   * (`view.join`) if the body is already in it.
   */
  dress(look: Look): void {
    const far = !!this.fine.size; this.far(false); this.soot(0); this.clean.clear(); this.strip();
    const first = !this.kit, kit = this.kit ??= materials(this.assets, look), fabric = this.fabric ??= new Fabrics(); if (!first) recolour(kit, look);
    const visor = look.hat === 'visor', cap = visor || ['cap', 'trucker', 'backward'].includes(look.hat), bare = bareheaded(look), skin = this.meshes.find((m) => m.name === 'skin')!;
    for (const m of this.meshes) {
      if (first) { const old = m.material as MeshStandardMaterial | undefined; m.material = kit[m.name]; if (old && !Object.values(kit).includes(old)) old.dispose(); }
      const base = this.shape.get(m)!, brim = m.name === 'cap' && base.attributes.position.getZ(0) > 0.11;
      m.geometry = m.name === 'cap' && look.hat === 'backward' ? reversed(base) : look.face ? fitted(base, m.name, look) : base;
      // What is not worn leaves the list as well, or showing the face again would bring it back.
      const on = m.name === 'cap' ? cap && (brim || !visor) : m.name === 'hair' ? !bare && look.cut !== 'shaved' : m.name === 'collar' ? look.pattern !== 8 : true, i = this.headParts.indexOf(m);
      m.visible = on; if (on && i < 0 && FACE.includes(m.name)) this.headParts.push(m); else if (!on && i >= 0) this.headParts.splice(i, 1);
    }
    // Hats and hair fall under the same shadows as the shirt.
    const like = this.meshes.find((m) => m.name === 'shirt')!;
    for (const { mesh, bone } of headwear(look, this.rest, fabric, skin, () => skullOf(this.shape.get(skin)!))) {
      if (mesh.castShadow) mesh.layers.mask = like.layers.mask; mesh.castShadow = mesh.castShadow && (like.castShadow || like.layers.mask === 1); this.bones[bone].add(mesh); this.worn.push(mesh); if (bone === 'head') this.headParts.push(mesh);
    }
    if (far) this.far(true);
  }
  /** Takes off everything that belongs to one golfer alone. */
  private strip(): void {
    // A body far off is drawn with a simpler shape that everyone without a face of their own shares. It has to be put back first, or the lines below take that shape to pieces for all of them.
    this.far(false);
    for (const m of this.worn) { m.removeFromParent(); m.geometry.dispose(); const i = this.headParts.indexOf(m); if (i >= 0) this.headParts.splice(i, 1); } this.worn.length = 0;
    // Whatever a fitted mesh shares with the other golfers is let go first, so that only its own numbers leave the graphics card.
    for (const m of this.meshes) { const base = this.shape.get(m)!, g = m.geometry; if (g === base) continue; m.geometry = base; const all = new Set(Object.values(base.attributes)); for (const [k, a] of Object.entries(g.attributes)) if (all.has(a)) g.deleteAttribute(k); g.setIndex(null); g.dispose(); }
  }
  /** Lets go of all that this body does not share with others. */
  dispose(): void { this.strip(); this.fabric?.dispose(); this.fabric = null; for (const m of this.meshes) { (m.material as MeshStandardMaterial).dispose(); m.skeleton.dispose(); } }
  private fine = new Map<SkinnedMesh, BufferGeometry>();
  /** Draws a body that is far off with about a fifth of the triangles, and without eyes. */
  far(yes: boolean): void {
    if (yes === !!this.fine.size) return;
    for (const m of this.meshes) if (yes) { this.fine.set(m, m.geometry); m.geometry = coarse(m.geometry); } else m.geometry = this.fine.get(m)!;
    for (const m of this.meshes) if (['eyes', 'brows', 'lashes'].includes(m.name)) m.visible = !yes;
    if (!yes) this.fine.clear();
  }
  private readonly clean = new Map<MeshStandardMaterial, Color>();
  soot(k: number): void {
    for (const { material: m } of this.meshes) if (m instanceof MeshStandardMaterial) { if (!this.clean.has(m)) this.clean.set(m, m.color.clone()); m.color.copy(this.clean.get(m)!).multiplyScalar(1 - 0.86 * k); }
  }
}
const FACE = ['cap', 'hair', 'eyes', 'brows', 'lashes', 'collar'];
const SKULLS = new WeakMap<BufferGeometry, Skull>();
function skullOf(skin: BufferGeometry): Skull { let s = SKULLS.get(skin); if (!s) SKULLS.set(skin, s = new Skull(skin)); return s; }
const COARSE = new WeakMap<BufferGeometry, BufferGeometry>();
/** The same surface with every point within a small cell drawn at one of them. Made once for each shape. */
function coarse(g: BufferGeometry, cell = 0.022): BufferGeometry {
  const known = COARSE.get(g); if (known) return known;
  const p = g.attributes.position, seen = new Map<string, number>(), to = Array.from({ length: p.count }, (_, i) => { const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v / cell)).join(); if (!seen.has(k)) seen.set(k, i); return seen.get(k)!; });
  const index: number[] = [], from = g.index!.array; for (let i = 0; i < from.length; i += 3) { const a = to[from[i]], b = to[from[i + 1]], c = to[from[i + 2]]; if (a !== b && b !== c && c !== a) index.push(a, b, c); }
  const out = new BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) out.setAttribute(k, a); out.setIndex(index);
  // The eyelid's movement comes along unused, because a shape without it would need a shader of its own.
  out.morphAttributes = g.morphAttributes; out.morphTargetsRelative = g.morphTargetsRelative; COARSE.set(g, out); return out;
}
/** Colours of a golfer's clothes, for anyone who is not the player. */
export interface Wear { shirt: number; cap: number; trousers: number; collar: number }

type Shape = { name: string; geometry: BufferGeometry };
const MADE = new WeakMap<GolferAssets, Shape[]>();
/** The fitted meshes, worked out once however many golfers there are. */
export function shapes(assets: GolferAssets, data: GolferData, rest: Body['rest']): Shape[] {
  const done = MADE.get(assets); if (done) return done;
  const { bin } = assets, out: Shape[] = [], index = (n: string) => data.bones.findIndex((b) => b[0] === n), axis = rest['wrist.L'].head.clone().sub(rest['lowerarm02.L'].head).normalize(); let flesh: BufferGeometry | null = null;
  for (const p of data.parts) {
    const g = new BufferGeometry(), raw = new Int16Array(bin, p.position[0], p.position[1]), pos = new Float32Array(raw.length);
    for (let i = 0; i < raw.length; i++) pos[i] = raw[i] / 16000;
    // Copies, because fitting changes them and the file may be read again.
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('normal', new BufferAttribute(new Int8Array(bin, p.normal[0], p.normal[1]).slice(), 3, true));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(bin, p.uv[0], p.uv[1]).slice(), 2));
    g.setAttribute('skinIndex', new BufferAttribute(new Uint8Array(bin, p.bone[0], p.bone[1]).slice(), 4));
    g.setAttribute('skinWeight', new BufferAttribute(new Uint8Array(bin, p.weight[0], p.weight[1]).slice(), 4, true));
    g.setIndex(new BufferAttribute(new Uint16Array(bin, p.index[0], p.index[1]), 1));
    if (p.name === 'glove') bendPalm(g, data.bones, '.L');
    if (p.name === 'skin') bendPalm(g, data.bones, '.R');
    // Skin comes first in the data: the sleeves take their shape from it.
    if (p.name === 'skin') { flesh = g.clone(); tuck(g, rest); covered(g); }
    if (p.name === 'shirt' && flesh) lengthen(g, flesh, rest, data.bones.map((b) => b[0]));
    if (['shirt', 'trousers', 'collar', 'cap', 'glove'].includes(p.name)) smooth(g);
    if (p.name === 'glove') cuff(g, rest['wrist.L'].head, axis, index('wrist.L'), ['lowerarm01.L', 'lowerarm02.L'].map(index));
    tailor(g, p.name);
    shapePortrait(g, p.name);
    // Where each point was before anybody's figure moved it, which is where seams, prints and beards are drawn.
    g.setAttribute('rest', g.attributes.position);
    out.push({ name: p.name, geometry: g });
  }
  MADE.set(assets, out); return out;
}

/** Leaves out the legs inside the trousers, which came through the cloth at the shin in some strides. */
function covered(g: BufferGeometry): void {
  const p = g.attributes.position, inside = (i: number) => p.getY(i) > 0.13 && p.getY(i) < 0.78 && Math.abs(p.getX(i)) < 0.32, from = g.index!.array, index: number[] = [];
  for (let i = 0; i < from.length; i += 3) if (!(inside(from[i]) && inside(from[i + 1]) && inside(from[i + 2]))) index.push(from[i], from[i + 1], from[i + 2]); g.setIndex(index);
}

/** Finishes the glove with a rounded band round the wrist. The band follows the glove's own outline and covers its ragged edge.
 * The sleeve runs on inside it. */
function cuff(g: BufferGeometry, wrist: Vector3, axis: Vector3, bone: number, fore: number[]): void {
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
  const rows = [[-0.003, -0.016], [-0.0055, 0.0018], [-0.004, 0.0036], [0.006, 0.0032], [0.02, 0.0027], [0.0245, 0.002], [0.026, -0.006]], base = pos.count;
  const grown = (name: string) => { const a = g.attributes[name] as BufferAttribute, more = new (a.array.constructor as new (n: number) => typeof a.array)(a.array.length + rows.length * AROUND * a.itemSize); more.set(a.array as never); const b = new BufferAttribute(more, a.itemSize, a.normalized); g.setAttribute(name, b); return { a, b }; };
  const ring: Vector3[] = [], near: number[] = [];
  for (const [along, off] of rows) for (let k = 0; k < AROUND; k++) {
    const a = (k / AROUND) * Math.PI * 2, r = (reach[(k + 1) % AROUND] + reach[k] * 2 + reach[(k + AROUND - 1) % AROUND]) / 4 + off;
    const q = wrist.clone().addScaledVector(axis, end + along).addScaledVector(side, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r); ring.push(q); near.push(nearest(q));
  }
  const position = grown('position').b, normal = grown('normal').b; ring.forEach((q, i) => position.setXYZ(base + i, q.x, q.y, q.z));
  for (const name of ['uv', 'skinIndex', 'skinWeight']) { const { a, b } = grown(name); near.forEach((n, i) => { for (let c = 0; c < a.itemSize; c++) b.array[(base + i) * a.itemSize + c] = a.array[n * a.itemSize + c]; }); }
  const index: number[] = [...g.index!.array];
  for (let j = 0; j < rows.length - 1; j++) for (let k = 0; k < AROUND; k++) { const a = base + j * AROUND + k, b = base + j * AROUND + ((k + 1) % AROUND); index.push(a, b, a + AROUND, b, b + AROUND, a + AROUND); }
  // The band moves as one piece with the hand, so the forearm turns inside it.
  for (let i = 0; i < near.length; i++) { (g.attributes.skinIndex as BufferAttribute).setXYZW(base + i, bone, 0, 0, 0); (g.attributes.skinWeight as BufferAttribute).setXYZW(base + i, 1, 0, 0, 0); }
  g.setIndex(index);
  for (let j = 0; j < rows.length; j++) for (let k = 0; k < AROUND; k++) {
    const i = j * AROUND + k, along = ring[Math.min(rows.length - 1, j + 1) * AROUND + k].clone().sub(ring[Math.max(0, j - 1) * AROUND + k]), round = ring[j * AROUND + ((k + 1) % AROUND)].clone().sub(ring[j * AROUND + ((k + AROUND - 1) % AROUND)]);
    const n = round.cross(along).normalize(); if (n.dot(ring[i].clone().sub(wrist)) < 0 && j > 0 && j < rows.length - 1) n.negate(); normal.setXYZ(base + i, n.x, n.y, n.z);
  }
  // The glove bends only with the hand, so no gap opens at its edge.
  const joint = g.attributes.skinIndex as BufferAttribute; for (let i = 0; i < base * 4; i++) if (fore.includes(joint.array[i])) joint.array[i] = bone;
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
float line(float d, float w) { return 1.0 - smoothstep(0.0, w, abs(d)); }
float trousersFolds(vec3 p) {
  float leg = abs(p.x), knee = 1.0 - smoothstep(0.0, 0.2, abs(p.y - 0.56)), hem = 1.0 - smoothstep(0.1, 0.32, p.y), seat = smoothstep(0.75, 0.95, p.y);
  float down = ridge(vec3(p.x * 16.0, p.y * 3.2, p.z * 16.0)), across = ridge(vec3(p.x * 7.0, p.y * 21.0 + p.z * 13.0, p.z * 7.0));
  return mix(down * 0.55, across, clamp(knee * 0.8 + hem + seat * 0.65, 0.0, 1.0));
}
float trousersHeight(vec3 p) { return trousersFolds(p) * 0.0085 + 0.0012 * line(abs(p.x) - 0.112, 0.004) * step(0.02, p.z) * step(p.y, 0.86); }
float trousersShade(vec3 p) { return 0.76 + 0.32 * trousersFolds(p) - 0.14 * line(p.z - 0.018, 0.0016) * step(p.y, 1.0); }
float capSeam(vec3 p) { vec2 c = p.xz - vec2(0.0, 0.056); float a = atan(c.x, c.y) / 1.0471976; return line(fract(a + 0.5) - 0.5, 0.0022 / max(length(c), 0.012)) * step(length(c), 0.112) * step(1.752, p.y); }
float capHeight(vec3 p) { return -0.0009 * capSeam(p); }
float capShade(vec3 p) { return 1.0 - 0.22 * capSeam(p) - 0.12 * (1.0 - smoothstep(0.0, 0.004, abs(p.y - 1.75))); }`;

/**
 * The shirt's creases, with their slope in xyz and height in w. The slope is worked out from the noise itself instead of
 * from neighbouring pixels: on an iPhone's graphics chip those neighbours are wrong along the edge of every triangle,
 * which drew the mesh over the shirt in dark dots. Each kind of crease is worked out only where it shows.
 */
const SHIRT_CREASES = /* glsl */`
vec4 puffSlope(vec3 p) { vec3 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f), a = fract(i * 0.3183099 + 0.1) * 17.0, b = fract((i + 1.0) * 0.3183099 + 0.1) * 17.0;
  vec4 x = vec4(a.x, b.x, a.x, b.x), y = vec4(a.y, a.y, b.y, b.y), near = fract(x * y * a.z * (x + y + a.z)), deep = fract(x * y * b.z * (x + y + b.z)) - near, h = near + deep * u.z;
  vec2 k = mix(h.xy, h.zw, u.y), d = mix(deep.xy, deep.zw, u.y);
  return vec4(vec3(k.y - k.x, mix(h.z - h.x, h.w - h.y, u.x), mix(d.x, d.y, u.x)) * 6.0 * f * (1.0 - f), mix(k.x, k.y, u.x)); }
vec4 crestSlope(vec4 n) { float m = n.w * 2.0 - 1.0, t = clamp((0.9 - abs(m)) / 0.95, 0.0, 1.0); return vec4(n.xyz * sign(m) * -12.0 * t * (1.0 - t) / 0.95, t * t * (3.0 - 2.0 * t)); }
vec4 ridgeSlope(vec3 p0) { vec4 bend = puffSlope(p0 * 0.45); vec3 p = p0 + (bend.w - 0.5) * 1.6;
  vec4 r = crestSlope(puffSlope(p)) * 0.72 + crestSlope(puffSlope(p * 2.1 + 9.0)) * vec4(vec3(2.1), 1.0) * 0.28;
  return vec4(r.xyz + bend.xyz * 0.72 * (r.x + r.y + r.z), r.w); }
vec4 shirtFolds(vec3 p) {
  vec4 n = puffSlope(p * vec3(5.0, 4.0, 5.0)), low = vec4(0.0), pull = low, bunch = low, r; float side = abs(p.x) + (n.w - 0.5) * 0.16; vec3 away = vec3(sign(p.x), 0.0, 0.0) + n.xyz * vec3(0.8, 0.64, 0.8);
  float w = clamp((p.y - 1.06) / 0.2, 0.0, 1.0), waist = 1.0 - w * w * (3.0 - 2.0 * w), a = clamp((side - 0.19) / 0.06, 0.0, 1.0), arm = a * a * (3.0 - 2.0 * a);
  // Gathered across the waist, pulled from chest to shoulder, bunched in the sleeve.
  if (arm < 1.0 && waist > 0.0) { r = ridgeSlope(vec3(p.x * 6.0, p.y * 17.0 + side * 9.0, p.z * 6.0)); low = vec4(r.xyz * vec3(6.0, 17.0, 6.0) + away * 9.0 * r.y, r.w); }
  if (arm < 1.0 && waist < 1.0) { r = ridgeSlope(vec3(p.x * 7.0 + p.y * 6.0, p.y * 6.0 - side * 13.0, p.z * 7.0)); pull = (vec4(r.x * 7.0, (r.x + r.y) * 6.0, r.z * 7.0, r.w) - vec4(away * 13.0 * r.y, 0.0)) * 0.55; }
  if (arm > 0.0) { r = ridgeSlope(vec3(side * 14.0 - p.y * 9.0, p.y * 9.0, p.z * 9.0)); bunch = vec4(vec3(0.0, r.y - r.x, r.z) * 9.0 + away * 14.0 * r.x, r.w) * 0.8; }
  vec4 body = mix(pull, low, waist); body.y -= 30.0 * w * (1.0 - w) * (low.w - pull.w);
  return mix(body, bunch, arm) + vec4(away * 100.0 * a * (1.0 - a) * (bunch.w - body.w), 0.0);
}
float shirtShade(vec3 p, float folds) { return 0.69 + 0.49 * folds - 0.12 * line(p.y - 1.05, 0.0025); }`;

/** Fine cloth weave over the baked folds, plus the soft edge light that cotton has. */
function cloth(tex: GolferAssets['tex'], color: number, weave: number, sheen: number, folds = true, kind: 'shirt' | 'trousers' | 'cap' | 'plain' = 'plain', panel: keyof typeof PANELS = kind, look?: Look): MeshPhysicalMaterial {
  const m = new MeshPhysicalMaterial({
    color, map: folds ? tex.cloth : null, normalMap: folds ? tex.clothNormal : null, roughness: 0.94, specularIntensity: 0.5, side: DoubleSide,
    sheen, sheenRoughness: 0.55, sheenColor: new Color(color).lerp(new Color(0xffffff), 0.5),
  });
  const own = look && OTHERS.uniforms(look), pattern = look ? OTHERS.panels[kind] : PANELS[panel];
  m.onBeforeCompile = (s) => {
    s.uniforms.uKnit = { value: tex.knit }; if (look) Object.assign(s.uniforms, own);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec2 vCloth; varying vec3 vRest;${look ? ' attribute vec3 rest;' : ''}`).replace('#include <uv_vertex>', `#include <uv_vertex>\nvCloth = uv; vRest = ${look ? 'rest' : 'position'};`);
    if (look) s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform vec2 uBuild;\n${BUILD}`).replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = shaped(transformed, uBuild);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vCloth; varying vec3 vRest; uniform sampler2D uKnit;\n${look ? OTHERS.head : ''}${STITCH}\n${CREASES}${kind === 'shirt' ? SHIRT_CREASES : ''}`)
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
vec2 knit = (texture2D(uKnit, vCloth * ${weave.toFixed(1)}).xy * 2.0 - 1.0) * (1.0 - smoothstep(1.0, 5.0, length(vViewPosition)));
float threads = max(fwidth(vCloth.x), fwidth(vCloth.y)) * ${weave.toFixed(1)} * 8.0;
normal = normalize(normal + vec3(knit * 0.11 * (1.0 - smoothstep(0.14, 0.5, threads)), 0.0));
${kind === 'plain' ? '' : `${kind === 'shirt' ? `vec2 rise = vec2(dot(creases.xyz, dFdx(vRest)), dot(creases.xyz, dFdy(vRest))) * 0.0085${look ? ' * clothed' : ''};` : `float fold = ${kind}Height(vRest); vec2 rise = vec2(dFdx(fold), dFdy(fold));`}
vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), rx = cross(py, normal), ry = cross(normal, px); float area = dot(px, rx);
vec3 slope = sign(area) * (rise.x * rx + rise.y * ry);
normal = normalize(abs(area) * normal - slope);${kind === 'shirt' && look ? '\nnormal = normalize(mix(nonPerturbedNormal, normal, clothed));' : ''}`}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${kind === 'plain' ? '' : kind === 'shirt' ? 'vec4 creases = shirtFolds(vRest); diffuseColor.rgb *= shirtShade(vRest, creases.w);' : `diffuseColor.rgb *= ${kind}Shade(vRest);`}\n{ vec3 p = vRest; ${pattern} }`);
  };
  m.customProgramCacheKey = () => `cloth${weave}${folds}${panel}${look ? 'other' : ''}`;
  m.userData.own = own; return port(m, 'cloth', { kind, panel, weave, knit: tex.knit, own });
}

/** Dyes clothes that were made for one look to suit another. */
function recolour(kit: Record<string, MeshStandardMaterial>, l: Look): void {
  makeUp(kit, l); kit.shoes.color.set(l.shoes); if (l.bare) kit.glove.color.copy(flesh(l)); else kit.glove.color.set(0xe5e7e1); const next = OTHERS.uniforms(l);
  for (const [name, colour] of [['shirt', 0xffffff], ['collar', l.trim], ['trousers', l.trousers], ['cap', l.hatColour]] as const) {
    const m = kit[name] as MeshPhysicalMaterial, own = m.userData.own as Record<string, IUniform>; m.color.set(colour); m.sheenColor.set(colour).lerp(new Color(0xffffff), 0.5); for (const [k, u] of Object.entries(next)) own[k].value = u.value;
  }
}

function materials({ tex }: GolferAssets, look?: Look, own?: Wear): Record<string, MeshStandardMaterial> {
  const wear = own ?? { shirt: 0xffffff, cap: 0xf3f1e9, trousers: 0x535e69, collar: 0x133449 };
  const shoes = leather(tex.shoes); if (look) shoes.color.set(look.shoes); const glove = leather(); if (look?.bare) glove.color.copy(flesh(look));
  return {
    ...portraitMaterials(tex, look),
    glove, shoes,
    shirt: cloth(tex, wear.shirt, 95, 0.025, true, 'shirt', own ? 'work' : 'shirt', look),
    collar: cloth(tex, look ? look.trim : wear.collar, 24, 0.035, false, 'plain', 'plain', look),
    trousers: cloth(tex, look ? look.trousers : wear.trousers, 130, 0.045, true, 'trousers', 'trousers', look),
    cap: cloth(tex, look ? look.hatColour : wear.cap, 20, 0.07, false, 'cap', 'cap', look),
  };
}
