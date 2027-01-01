import {
  MathUtils,
  Bone, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Matrix4, MeshPhysicalMaterial, MeshStandardMaterial, Skeleton, SkinnedMesh, Sphere, Vector3, Vector4, type IUniform, type Mesh, type Texture,
} from 'three';
import { CREASES, LEGS, fold } from './creases';
import { STITCH, PANELS, leather, tailor } from './kit';
import { makeUp, portraitMaterials, shapePortrait } from './portrait';
import type { Look } from '../people/look';
import { grown } from './tresses';
import { BUILD, Fabrics, OTHERS, bareheaded, flesh, headwear } from './wardrobe';
import { fitted, modelled, reversed } from './build';
import { Skull, tucked } from './hair';
import { smooth } from './smooth';
import { bendPalm, knuckles } from './knuckles';
import { port } from '../render/port';

type Slice = [offset: number, length: number];
type Moves = [at: number, size: number, step: number];
interface PartData { name: string; position: Slice; normal: Slice; uv: Slice; bone: Slice; weight: Slice; index: Slice }
export interface GolferData {
  bones: [name: string, parent: number, hx: number, hy: number, hz: number, tx: number, ty: number, tz: number][];
  parts: PartData[];
  /** A cut of hair, as `tools/hair` left it. */
  hair?: { points: number; tufts: number; hairs: number; at: Slice; deep: Slice; card: Slice; tuft: Slice; coat: Slice };
  /** Whole faces: how far each point above 1.5 m moves, in steps of the last number of metres, and for the eyes their growth and where the left one was and is. */
  faces: Record<string, { skin: Moves; brows: Moves; lashes: Moves; eyes: number[] }>;
}
export interface GolferAssets {
  data: GolferData; bin: ArrayBuffer;
  tex: Record<'skin' | 'shoes' | 'hair' | 'eyes' | 'brows' | 'lashes' | 'cloth' | 'clothNormal' | 'folds' | 'knit', Texture>;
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
    grown(assets.data, assets.bin);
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
      m.bind(skeleton, new Matrix4()); m.boundingSphere = new Sphere(new Vector3(0, 0.9, 0), ROOM); m.name = name;
      this.group.add(m); this.meshes.push(m); this.shape.set(m, geometry);
      if (FACE.includes(name)) this.headParts.push(m);
    }
    if (look) this.dress(look);
  }
  /** The shape a mesh starts from: the one everybody shares, or that of a face modelled for this golfer. */
  private own(m: SkinnedMesh, look: Look): BufferGeometry { const base = this.shape.get(m)!, face = look.face; return face ? modelled(base, m.name, this.assets, face) : base; }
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
      const base = this.own(m, look), brim = m.name === 'cap' && base.attributes.position.getZ(0) > 0.11;
      m.geometry = m.name === 'cap' && look.hat === 'backward' ? reversed(base) : look.face ? fitted(base, m.name, look) : base;
      // What is not worn leaves the list as well, or showing the face again would bring it back.
      const on = m.name === 'cap' ? cap && (brim || !visor) : m.name === 'hair' ? !bare && !tucked(look) && look.cut !== 'shaved' : m.name === 'collar' ? look.pattern !== 8 : true, i = this.headParts.indexOf(m);
      m.visible = on; if (on && i < 0 && FACE.includes(m.name)) this.headParts.push(m); else if (!on && i >= 0) this.headParts.splice(i, 1);
    }
    // Hats and hair fall under the same shadows as the shirt.
    const like = this.meshes.find((m) => m.name === 'shirt')!;
    for (const { mesh, bone } of headwear(look, this.rest, fabric, skin, () => skullOf(this.own(skin, look)))) {
      if (mesh.castShadow) mesh.layers.mask = (like.userData.casts as number | undefined) ?? like.layers.mask; mesh.castShadow = mesh.castShadow && (like.castShadow || like.layers.mask === 1); this.bones[bone].add(mesh); this.worn.push(mesh); if (bone === 'head') this.headParts.push(mesh);
    }
    if (far) this.far(true);
  }
  /** Takes off everything that belongs to one golfer alone. */
  private strip(): void {
    // A body far off is drawn with a simpler shape that everyone without a face of their own shares. It has to be put back first, or the lines below take that shape to pieces for all of them.
    this.far(false);
    for (const m of this.worn) { m.removeFromParent(); m.geometry.dispose(); const i = this.headParts.indexOf(m); if (i >= 0) this.headParts.splice(i, 1); } this.worn.length = 0;
    // Whatever a fitted mesh shares with the other golfers is let go first, so that only its own numbers leave the graphics card.
    for (const m of this.meshes) { const base = this.shape.get(m)!, g = m.geometry; if (g === base) continue; m.geometry = base; if (g.userData.shared) continue; const all = new Set(Object.values(base.attributes)); for (const [k, a] of Object.entries(g.attributes)) if (all.has(a)) g.deleteAttribute(k); g.setIndex(null); g.dispose(); }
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
  /** Creases the clothes where the body is bent just now. */
  crease(): void {
    if (this.fine.size) return; const of = (name: string): Vector4 | undefined => (this.meshes.find((m) => m.name === name)?.material as MeshStandardMaterial | undefined)?.userData.bends as Vector4 | undefined, legs = of('trousers'), trunk = of('shirt');
    if (legs && trunk) fold(this.bones, legs, trunk);
  }
  private readonly clean = new Map<MeshStandardMaterial, Color>();
  soot(k: number): void {
    for (const { material: m } of this.meshes) if (m instanceof MeshStandardMaterial) { if (!this.clean.has(m)) this.clean.set(m, m.color.clone()); m.color.copy(this.clean.get(m)!).multiplyScalar(1 - 0.86 * k); }
  }
}
const FACE = ['cap', 'hair', 'eyes', 'brows', 'lashes', 'collar'];
const SKULLS = new WeakMap<BufferGeometry, Skull>();
function skullOf(skin: BufferGeometry): Skull { let s = SKULLS.get(skin); if (!s) SKULLS.set(skin, s = new Skull(skin)); return s; }
/** Room round a golfer's feet, in metres, that holds them in any pose, club arm and all. */
const ROOM = 3;
const COARSE = new WeakMap<BufferGeometry, BufferGeometry>(), CAST = new WeakMap<BufferGeometry, BufferGeometry>();
/** The shape that casts a body's shadow: nothing moves by more than a spot or two of the shadow map. */
export const simpler = (g: BufferGeometry): BufferGeometry => coarse(g, 0.011, CAST);
/** The same surface with every point within a small cell drawn at one of them. Made once for each shape. */
function coarse(g: BufferGeometry, cell = 0.022, kept = COARSE): BufferGeometry {
  const known = kept.get(g); if (known) return known;
  const p = g.attributes.position, seen = new Map<string, number>(), to = Array.from({ length: p.count }, (_, i) => { const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v / cell)).join(); if (!seen.has(k)) seen.set(k, i); return seen.get(k)!; });
  const index: number[] = [], from = g.index!.array; for (let i = 0; i < from.length; i += 3) { const a = to[from[i]], b = to[from[i + 1]], c = to[from[i + 2]]; if (a !== b && b !== c && c !== a) index.push(a, b, c); }
  const out = new BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) out.setAttribute(k, a); out.setIndex(index);
  // The eyelid's movement comes along unused, because a shape without it would need a shader of its own.
  out.morphAttributes = g.morphAttributes; out.morphTargetsRelative = g.morphTargetsRelative; kept.set(g, out); return out;
}
/** Colours of a golfer's clothes, for anyone who is not the player. */
export interface Wear { shirt: number; cap: number; trousers: number; collar: number }

type Shape = { name: string; geometry: BufferGeometry };
const MADE = new WeakMap<GolferAssets, Shape[]>();
/** The fitted meshes, worked out once however many golfers there are. */
export function shapes(assets: GolferAssets, data: GolferData, rest: Body['rest']): Shape[] {
  const done = MADE.get(assets); if (done) return done;
  const { bin } = assets, out: Shape[] = [], index = (n: string) => data.bones.findIndex((b) => b[0] === n), axis = rest['wrist.L'].head.clone().sub(rest['lowerarm02.L'].head).normalize();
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
    if (['cap', 'glove'].includes(p.name)) smooth(g);
    if (p.name === 'glove') cuff(g, rest['wrist.L'].head, axis, index('wrist.L'), ['lowerarm01.L', 'lowerarm02.L'].map(index));
    tailor(g, p.name);
    shapePortrait(g, p.name);
    // Where each point was before anybody's figure moved it, which is where seams, prints and beards are drawn.
    g.setAttribute('rest', g.attributes.position);
    out.push({ name: p.name, geometry: g });
  }
  MADE.set(assets, out); return out;
}

/** Finishes the glove with a rounded band round the wrist. The band follows the glove's own outline and covers its ragged edge.
 * The sleeve runs on inside it. */
function cuff(g: BufferGeometry, wrist: Vector3, axis: Vector3, bone: number, fore: number[]): void {
  const AROUND = 28, pos = g.attributes.position, p = new Vector3(), side = new Vector3(0, 1, 0).cross(axis).normalize(), up = new Vector3().crossVectors(axis, side);
  let end = Infinity; const from: { along: number; angle: number; r: number; i: number }[] = [];
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).sub(wrist); const along = p.dot(axis); end = Math.min(end, along);
    if (along < 0.05) from.push({ along, angle: Math.atan2(p.dot(up), p.dot(side)), r: p.addScaledVector(axis, -along).length(), i });
  }
  // How far out the hand is in each direction, close to the edge, smoothed round the wrist.
  const outline = (at: number) => Array.from({ length: AROUND }, (_, k) => { const a = (k / AROUND) * Math.PI * 2; let sum = 0, w = 0; for (const v of from) { const d = Math.atan2(Math.sin(v.angle - a), Math.cos(v.angle - a)), c = Math.exp(-((d / 0.25) ** 2) - ((v.along - end - at) / 0.01) ** 2); sum += v.r * c; w += c; } return sum / w; });
  const nearest = (q: Vector3) => { let best = 0, d = Infinity; for (const v of from) { const e = p.fromBufferAttribute(pos, v.i).distanceToSquared(q); if (e < d) { d = e; best = v.i; } } return best; };
  // Outline of the band: distance along the arm, and how far it stands off the hand.
  const rows = [[-0.003, -0.016], [-0.0055, 0.0018], [-0.004, 0.0036], [0.006, 0.0032], [0.02, 0.0027], [0.0245, 0.002], [0.026, -0.006]], base = pos.count;
  const grown = (name: string) => { const a = g.attributes[name] as BufferAttribute, more = new (a.array.constructor as new (n: number) => typeof a.array)(a.array.length + rows.length * AROUND * a.itemSize); more.set(a.array as never); const b = new BufferAttribute(more, a.itemSize, a.normalized); g.setAttribute(name, b); return { a, b }; };
  const ring: Vector3[] = [], near: number[] = [];
  for (const [along, off] of rows) { const reach = outline(Math.max(0.008, along)); for (let k = 0; k < AROUND; k++) {
    const a = (k / AROUND) * Math.PI * 2, r = (reach[(k + 1) % AROUND] + reach[k] * 2 + reach[(k + AROUND - 1) % AROUND]) / 4 + off;
    const q = wrist.clone().addScaledVector(axis, end + along).addScaledVector(side, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r); ring.push(q); near.push(nearest(q));
  } }
  const position = grown('position').b, normal = grown('normal').b; ring.forEach((q, i) => position.setXYZ(base + i, q.x, q.y, q.z));
  for (const name of ['uv', 'skinIndex', 'skinWeight']) { const { a, b } = grown(name); near.forEach((n, i) => { for (let c = 0; c < a.itemSize; c++) b.array[(base + i) * a.itemSize + c] = a.array[n * a.itemSize + c]; }); }
  const index: number[] = [...g.index!.array];
  for (let j = 0; j < rows.length - 1; j++) for (let k = 0; k < AROUND; k++) { const a = base + j * AROUND + k, b = base + j * AROUND + ((k + 1) % AROUND); index.push(a, b, a + AROUND, b, b + AROUND, a + AROUND); }
  g.setIndex(index);
  for (let j = 0; j < rows.length; j++) for (let k = 0; k < AROUND; k++) {
    const i = j * AROUND + k, along = ring[Math.min(rows.length - 1, j + 1) * AROUND + k].clone().sub(ring[Math.max(0, j - 1) * AROUND + k]), round = ring[j * AROUND + ((k + 1) % AROUND)].clone().sub(ring[j * AROUND + ((k + AROUND - 1) % AROUND)]);
    const n = round.cross(along).normalize(); if (n.dot(ring[i].clone().sub(wrist)) < 0 && j > 0 && j < rows.length - 1) n.negate(); normal.setXYZ(base + i, n.x, n.y, n.z);
  }
  // The glove goes with the hand, and near its edge a little with the forearm too, so that a bent wrist stays in the middle of the band.
  const joint = g.attributes.skinIndex as BufferAttribute, weight = g.attributes.skinWeight as BufferAttribute, bones = [0, 0, 0, 0], shares = [0, 0, 0, 0];
  for (let i = 0; i < position.count; i++) {
    const along = p.fromBufferAttribute(position, i).sub(wrist).dot(axis), loose = 0.5 * (1 - MathUtils.smoothstep(along, end - 0.004, end + 0.034));
    for (let k = 0; k < 4; k++) { bones[k] = joint.getComponent(i, k); shares[k] = weight.getComponent(i, k); if (fore.includes(bones[k])) bones[k] = bone; }
    if (loose > 0.004) { bones.splice(0, 4, bone, fore[1], bone, bone); shares.splice(0, 4, 1 - loose, loose, 0, 0); }
    joint.setXYZW(i, bones[0], bones[1], bones[2], bones[3]); weight.setXYZW(i, shares[0], shares[1], shares[2], shares[3]);
  }
}

/** The panels of a cap, worked out from where each point sits on the standing body (metres, y up). The folds of the clothes are in their pictures. */
const CAP_SEAMS = /* glsl */`
float line(float d, float w) { return 1.0 - smoothstep(0.0, w, abs(d)); }
float capSeam(vec3 p) { vec2 c = p.xz - vec2(0.0, 0.056); float r = length(c), a = atan(c.x, c.y) / 1.0471976; return line(fract(a + 0.5) - 0.5, 0.0018 / max(r, 0.012)) * step(0.0085, r) * step(r, 0.112) * step(1.752, p.y); }
float capHeight(vec3 p) { return -0.0007 * capSeam(p) * (1.0 - smoothstep(0.0006, 0.0016, max(fwidth(p.x), max(fwidth(p.y), fwidth(p.z))))); }
/** Seams with a row of stitches either side, an eyelet in every panel, the sweatband's edge and rows of stitching along the peak. */
float capShade(vec3 p) {
  vec2 c = p.xz - vec2(0.0, 0.056); float r = length(c), a = atan(c.x, c.y) / 1.0471976, crown = step(1.752, p.y) * step(r, 0.112), fine = 1.0 - smoothstep(0.0012, 0.0036, fwidth(p.x) + fwidth(p.y) + fwidth(p.z));
  float side = abs(fract(a + 0.5) - 0.5) * 1.047 * r, hole = length(vec2((fract(a) - 0.5) * 1.047 * r, p.y - 1.826)), peak = step(0.1, p.z) * step(p.y, 1.767) * step(1.0, length(vec2(p.x / 0.0905, (p.z - 0.056) / 0.107))), edge = length(vec2(p.x * 1.08, p.z - 0.157));
  float rows = line(edge - 0.077, 0.0007) + line(edge - 0.071, 0.0007) + line(edge - 0.065, 0.0007) + line(edge - 0.059, 0.0007);
  return 1.0 - 0.2 * capSeam(p) - fine * crown * (0.1 * line(side - 0.0048, 0.0006) * step(0.02, r) + 0.5 * line(hole, 0.0028)) - 0.1 * line(p.y - 1.75, 0.004) - 0.13 * fine * peak * rows;
}`;

/** Fine cloth weave over the baked folds, plus the soft edge light that cotton has. */
function cloth(tex: GolferAssets['tex'], color: number, weave: number, sheen: number, folds = true, kind: 'shirt' | 'trousers' | 'cap' | 'plain' = 'plain', panel: keyof typeof PANELS = kind, look?: Look): MeshPhysicalMaterial {
  const m = new MeshPhysicalMaterial({
    color, map: folds ? tex.cloth : null, normalMap: folds ? tex.clothNormal : null, roughness: 0.94, specularIntensity: 0.5, side: DoubleSide,
    sheen, sheenRoughness: 0.55, sheenColor: new Color(color).lerp(new Color(0xffffff), 0.5),
  });
  const own = look && OTHERS.uniforms(look), pattern = look ? OTHERS.panels[kind] : PANELS[panel];
  const pull = kind === 'shirt', legs = kind === 'trousers', bends = { value: new Vector4() }; m.userData.bends = bends.value;
  m.onBeforeCompile = (s) => {
    s.uniforms.uKnit = { value: tex.knit }; if (pull || legs) s.uniforms.uFolds = bends; if (legs) s.uniforms.uLegs = { value: tex.folds }; if (look) Object.assign(s.uniforms, own);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec2 vCloth; varying vec3 vRest;${look ? ' attribute vec3 rest;' : ''}`).replace('#include <uv_vertex>', `#include <uv_vertex>\nvCloth = uv; vRest = ${look ? 'rest' : 'position'};`);
    if (look) s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform vec2 uBuild;\n${BUILD}`).replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = shaped(transformed, uBuild);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vCloth; varying vec3 vRest; uniform sampler2D uKnit;\n${look ? OTHERS.head : ''}${STITCH}${kind === 'cap' ? CAP_SEAMS : ''}${pull ? CREASES : legs ? LEGS : ''}`)
      .replace('#include <normal_fragment_maps>', /* glsl */`#include <normal_fragment_maps>
${legs ? 'normal = leaning(tbn, mapN.xy / max(mapN.z, 0.2) + bent.xy);' : ''}
vec2 knit = (texture2D(uKnit, vCloth * ${weave.toFixed(1)}).xy * 2.0 - 1.0) * (1.0 - smoothstep(1.0, 5.0, length(vViewPosition)));
float threads = max(fwidth(vCloth.x), fwidth(vCloth.y)) * ${weave.toFixed(1)} * 8.0;
normal = normalize(normal + vec3(knit * 0.11 * (1.0 - smoothstep(0.14, 0.5, threads)), 0.0));
${pull ? 'normal = creased(normal, -vViewPosition, pullFolds(vRest, uFolds));' : ''}
${kind !== 'cap' ? '' : `float fold = capHeight(vRest); vec2 rise = vec2(dFdx(fold), dFdy(fold));
vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), rx = cross(py, normal), ry = cross(normal, px); float area = dot(px, rx);
vec3 slope = sign(area) * (rise.x * rx + rise.y * ry);
normal = normalize(abs(area) * normal - slope);`}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${kind === 'cap' ? 'diffuseColor.rgb *= capShade(vRest);' : pull ? 'diffuseColor.rgb *= 1.0 + 200.0 * min(0.0, pullFolds(vRest, uFolds));' : legs ? 'vec3 bent = legFolds(vCloth, vRest.x); diffuseColor.rgb *= 1.0 + bent.z;' : ''}\n{ vec3 p = vRest; ${pattern} }`);
  };
  m.customProgramCacheKey = () => `cloth${weave}${folds}${panel}${look ? 'other' : ''}`;
  m.userData.own = own; return port(m, 'cloth', { kind, panel, weave, knit: tex.knit, folds: tex.folds, own, bends });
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
