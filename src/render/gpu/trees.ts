import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, EqualDepth, LessEqualDepth, Group, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, NoBlending, OrthographicCamera, PlaneGeometry, Scene, UnsignedByteType, Vector3, Vector4, type PerspectiveCamera, type Texture,
} from 'three';
import { NodeMaterial, RenderTarget, type WebGPURenderer } from 'three/webgpu';
import type { Course, PlacedTree } from '../../course/course';
import { TREE_SPECS } from '../../course/treeSpecs';
import { rng } from '../../physics/types';
import type { Assets, TreeModel } from '../assets';
import { GOLD, brightness, frame, leafMap, leafTint, send, townTrees, turned } from '../trees';
import { NaturalMaterial } from './material';
import { CASTS } from './sunlight';
import { CORNERS, trimmed, type Corner } from './trim';
import { Discard, Fn, type Node, atan, attribute, cameraPosition, clamp, cos, cross, dFdx, dFdy, dot, exp, float, floor, fract, fwidth, length, max, min, mix, mod, normalize, positionGeometry, pow, positionView, positionViewDirection, positionWorld, saturate, sin, smoothstep, step, texture, transformNormalToView, uniform, uv, varying, vec2, vec3, vec4 } from './tsl';
import { finer, grain } from './steady';

/** The most of a tree each of the three bands draws, as a share of its sprays and branches. */
const BANDS = [1, 0.45, 0.26], VIEWS = 8, TURN = (Math.PI * 2) / VIEWS;
interface Stand extends PlacedTree { far: boolean; tint: number; turn: number; size: number; row: number; full: boolean; /** What its picture needs: root, form and crown. */ card: Float32Array }
/** One draw of one part of one species: its trees' places, sizes and how much of each to show. */
class Batch {
  readonly mesh: Mesh; count = 0; readonly root: InstancedBufferAttribute; readonly form: InstancedBufferAttribute;
  constructor(from: BufferGeometry, material: NodeMaterial, room: number, readonly share: number, readonly most: number) {
    const g = new InstancedBufferGeometry(); g.index = from.index; for (const [k, a] of Object.entries(from.attributes)) g.setAttribute(k, a);
    g.setAttribute('iRoot', this.root = new InstancedBufferAttribute(new Float32Array(room * 4), 4)); g.setAttribute('iForm', this.form = new InstancedBufferAttribute(new Float32Array(room * 4), 4));
    g.setDrawRange(0, Math.ceil((from.index!.count * share) / SPRAY) * SPRAY); g.instanceCount = 0;
    this.mesh = new Mesh(g, material); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.matrixAutoUpdate = false;
  }
  /** `show` is the share of the tree drawn, plus twice how far it has faded into its picture. */
  put(t: Stand, show: number): void { if (this.count >= this.most) return; const i = this.count++; this.root.setXYZW(i, t.x, t.y, t.z, t.rotation); this.form.setXYZW(i, t.scale * t.spread, t.scale, show, t.tint * 0.98 + Math.round(t.turn * 20)); }
  send(): void { (this.mesh.geometry as InstancedBufferGeometry).instanceCount = this.count; this.mesh.visible = this.count > 0; send(this.root, this.count); send(this.form, this.count); }
}
/**
 * Lays down where the leaves are before any is lit. A crown is many leaves deep, and each has holes, so a phone cannot tell which will show: on an iPhone every layer was lit in full,
 * some five for each spot of the picture, and that was two thirds of a frame. Only what this leaves in the depth picture is lit after it, by a material that draws
 * where the distance is the very same and so needs no holes of its own. Both must place a leaf alike to the last digit (`sameEverywhere`).
 */
class Outline extends NodeMaterial {
  constructor(of: NaturalMaterial) {
    super(); this.side = of.side; this.positionNode = of.positionNode; this.maskNode = of.maskNode; this.opacityNode = of.opacityNode; this.colorNode = vec4(0, 0, 0, 1);
    this.alphaToCoverage = true; this.colorWrite = false; this.fog = this.lights = false;
    of.maskNode = of.opacityNode = null; of.alphaToCoverage = false; of.depthWrite = false; of.depthFunc = EqualDepth;
  }
  /** The same outline in a glaring red, which stays to be seen wherever the lit leaf misses it. */
  glaring(): NodeMaterial { const k = new NodeMaterial(); k.side = this.side; k.positionNode = this.positionNode; k.maskNode = this.maskNode; k.opacityNode = this.opacityNode; k.colorNode = vec4(1000, 0, 0, 1); k.alphaToCoverage = true; k.fog = k.lights = false; return k; }
  /** Gives the lit material its holes back, to be drawn by itself as before. */
  undo(of: NodeMaterial): void { of.maskNode = this.maskNode; of.opacityNode = this.opacityNode; of.alphaToCoverage = of.depthWrite = true; of.depthFunc = LessEqualDepth; of.needsUpdate = true; }
}
/** Gives a mesh of leaves its outline, which shares its places and comes and goes with it. */
function outlined(mesh: Mesh, outline: Outline): void { const o = new Mesh(mesh.geometry, outline); o.frustumCulled = false; o.matrixAutoUpdate = false; o.renderOrder = -1; o.layers.mask = mesh.layers.mask; mesh.add(o); }
/** Has the graphics card work out the place of a leaf the same way in every shader, or the lit one would miss its own outline here and there. */
export function sameEverywhere(device: GPUDevice): void {
  const make = device.createShaderModule.bind(device);
  device.createShaderModule = (d) => make(/@vertex/.test(d.code) && /\biForm\b/.test(d.code) ? { ...d, code: d.code.replace(/(@builtin\(\s*position\s*\)\s*\w+\s*:)/, '@invariant $1') } : d);
}
/** The rounded mass of a crown, in metres on its model: its middle, half its height and its radius. */
interface Crown { middle: Vector3; half: number; radius: number }
const crowns = new WeakMap<TreeModel, Crown>();
function crownOf(m: TreeModel): Crown {
  let c = crowns.get(m); if (c) return c;
  const p = m.leaves.getAttribute('position'), n = p.count, middle = new Vector3(), at = new Vector3(), ys = new Float32Array(n), rs = new Float32Array(n);
  for (let i = 0; i < n; i++) { middle.add(at.fromBufferAttribute(p, i)); ys[i] = at.y; } middle.divideScalar(Math.max(1, n));
  for (let i = 0; i < n; i++) rs[i] = Math.hypot(p.getX(i) - middle.x, p.getZ(i) - middle.z); ys.sort(); rs.sort();
  const low = ys[Math.floor(n * 0.03)] ?? 0, high = ys[Math.floor(n * 0.97)] ?? 1; middle.y = (low + high) / 2;
  crowns.set(m, c = { middle, half: Math.max(0.2, (high - low) / 2), radius: Math.max(0.2, rs[Math.floor(n * 0.92)] ?? 1) }); return c;
}
/**
 * How much sun is left at `q`, once it has come in along `sun` through the leaves. A crown is taken for a soft ball of radius 1, thickest in the middle, so there is
 * no edge to it: its near side is bright, and the light dies away inside and behind.
 */
const sunIn = (q: Node, sun: Node): Node => {
  const to = normalize(sun), along = dot(q, to).toVar(), aside = max(dot(q, q).sub(along.mul(along)), 0);
  return exp(exp(aside.mul(-1.5)).div(exp(along.mul(3)).add(1)).mul(-3));
};
/** How open a leaf at `q` lies to the sky: what the model says of its own bough, less the further in it is. */
const openAt = (q: Node, ao: Node): Node => ao.mul(mix(0.3, 1, smoothstep(0.35, 1.05, length(q))));
/** Where a spot on a model lies in its crown, whose edge is 1 from the middle. */
const inCrown = (c: Crown): Node => positionGeometry.sub(uniform(c.middle)).div(uniform(new Vector3(c.radius, c.half, c.radius)));
interface Kind { row: number; model: TreeModel; leaves: Batch[]; bark: Batch[]; near: [Batch, Batch]; wide: [Batch, Batch]; triangles: number }

/**
 * Every tree on the course. Close ones are built of leaf sprays and branches. With distance a tree sheds sprays one at a time and those that
 * stay grow to cover for them, so it never changes all at once, and past a point it is a photograph of itself that knows which way each leaf
 * faces and how deep it sits. The number of triangles is held to a budget whatever stands in view.
 */
export class GpuTrees {
  readonly group = new Group();
  private readonly spots: Stand[]; private readonly kinds: (Kind | undefined)[] = []; private readonly rows: number[];
  private readonly cards: Mesh; private readonly cardRoot: InstancedBufferAttribute; private readonly cardForm: InstancedBufferAttribute;
  private readonly atlas: RenderTarget[] = []; private readonly time = uniform(0); private readonly last = new Vector3(1e9, 0, 0); private readonly facing = new Vector3(); private fov = 0; private high = 0;
  private readonly sun = uniform(new Vector3(0, 1, 0)); private readonly cardCrown: InstancedBufferAttribute;
  /** The pictures chosen, in rings by how far off they stand: the first tree of each ring, the one behind it, and how much of its picture shows. */
  private readonly ring = new Int32Array(256); private readonly behind: Int32Array; private readonly shown: Float32Array;
  private readonly yard: { box: Vector4; top: number } | null = null;

  constructor(renderer: WebGPURenderer, course: Course, assets: Assets, public range: number, private readonly cell: number) {
    if (course.mini) { const m = course.mini; this.yard = { box: new Vector4(m.minX - 4, m.minZ - 4, m.maxX + 4, m.maxZ + 4), top: Math.max(...m.lanes.map((l) => l.height(...l.data.tee))) + 3.4 }; }
    const random = rng(77), fall = rng(1010), autumn = course.data.look?.season === 'autumn', models = assets.trees;
    const all = [...course.trees.map((t) => ({ t, far: false })), ...townTrees(course, assets).map((t) => ({ t, far: true }))]; this.rows = [...new Set(all.map((a) => a.t.variant))].sort((a, b) => a - b);
    for (const k of this.rows) if (!models[k]) throw new Error(`${TREE_SPECS[k].id} grows here, but none of the course's tree sets holds it`);
    this.spots = all.map(({ t, far }) => ({ ...t, far, tint: random(), turn: autumn ? turned(TREE_SPECS[t.variant].id, fall) : 0, size: frame(models[t.variant]!) * t.scale, row: this.rows.indexOf(t.variant), full: false, card: new Float32Array(12) }));
    for (const t of this.spots) { const c = crownOf(models[t.variant]!); t.card.set([t.x, t.y, t.z, t.rotation, t.size * t.spread, t.size, t.row, t.tint * 0.98 + Math.round(t.turn * 20), c.radius * t.scale * t.spread, c.half * t.scale, c.middle.y * t.scale, 0]); }
    this.behind = new Int32Array(this.spots.length); this.shown = new Float32Array(this.spots.length);
    this.rows.forEach((k, row) => {
      const m = models[k]!, total = Math.max(1, course.trees.filter((t) => t.variant === k).length), leafShape = sprays(m.leaves, k, trimmed(leafMap(m, assets))), barkShape = limbs(m.bark);
      const leaf = this.leafMaterial(m, assets, autumn), skin = this.barkMaterial(m, assets), shade = this.shadeMaterial(leafMap(m, assets)), post = this.shadeMaterial(null);
      const batches = (g: BufferGeometry, mat: NodeMaterial) => BANDS.map((b, i) => { const n = Math.min(total, [90, 260, 700][i]); return new Batch(g, mat, n, b, n); });
      const leaves = batches(leafShape, leaf), bark = batches(barkShape, skin);
      const cast = (layer: number, share: number, room: number): [Batch, Batch] => { const n = Math.min(total, room), c: [Batch, Batch] = [new Batch(leafShape, shade, n, share, n), new Batch(barkShape, post, n, share, n)]; for (const b of c) { b.mesh.layers.set(layer); b.mesh.castShadow = true; } return c; };
      const kind: Kind = { row, model: m, leaves, bark, near: cast(CASTS.near, 0.5, 200), wide: cast(CASTS.wide, 0.13, 900), triangles: (leafShape.index!.count / SPRAY) * 2 + barkShape.index!.count / 3 };
      for (const b of [...leaves, ...bark]) { b.mesh.receiveShadow = true; this.group.add(b.mesh); } const outline = new Outline(leaf); for (const b of leaves) outlined(b.mesh, outline); for (const b of [...kind.near, ...kind.wide]) this.group.add(b.mesh);
      this.kinds[k] = kind;
    });
    const { colour, shape } = this.photograph(renderer, assets), plane = new PlaneGeometry(1, 1), g = new InstancedBufferGeometry(); plane.translate(0, 0.5, 0); g.index = plane.index; for (const [k, a] of Object.entries(plane.attributes)) g.setAttribute(k, a);
    g.setAttribute('iRoot', this.cardRoot = new InstancedBufferAttribute(new Float32Array(this.spots.length * 4), 4)); g.setAttribute('iForm', this.cardForm = new InstancedBufferAttribute(new Float32Array(this.spots.length * 4), 4)); g.setAttribute('iCrown', this.cardCrown = new InstancedBufferAttribute(new Float32Array(this.spots.length * 4), 4)); g.instanceCount = 0;
    this.cards = new Mesh(g, this.cardMaterial(colour, shape, autumn)); this.cards.frustumCulled = false; this.cards.receiveShadow = true; this.group.add(this.cards); outlined(this.cards, new Outline(this.cards.material as NaturalMaterial));
  }

  /** Where a spot on a model stands in the world, and which way it faces there. `alive` is false for sprays this tree has shed. */
  private stand(leaf: boolean, still = false): { place: Node; face: Node; seen: Node; grow: Node } {
    const root = attribute('iRoot', 'vec4'), form = attribute('iForm', 'vec4'), c = cos(root.w), s = sin(root.w), share = mod(form.z, 2).toVar();
    const turnBy = (v: Node): Node => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));
    let p: Node = positionGeometry, seen: Node = float(1);
    if (leaf) {
      // Sprays go in an order of their own. The last few on show are part way in or out.
      const centre = attribute('centre', 'vec4'), grow = min(float(1).div(share.sqrt()), 1.8); seen = saturate(share.mul(1.1).sub(centre.w).div(share.mul(0.1)));
      p = centre.xyz.add(positionGeometry.sub(centre.xyz).mul(grow).mul(seen));
    }
    // The trunk goes on below the ground, which may slope away from it.
    if (!leaf) p = vec3(p.x, p.y.sub(smoothstep(0.3, 0, p.y).mul(0.7)), p.z);
    const h = max(p.y, 0).mul(form.y), crown = smoothstep(1, 9, h), ph = root.x.add(root.z), t = still ? float(0) : this.time;
    // The whole crown leans with the gusts, boughs sway across them, and leaves tremble.
    const gust = sin(t.mul(0.85).add(ph.mul(0.045)).add(p.y.mul(0.22))), move = vec2(0.06, 0.035).mul(gust).add(vec2(sin(t.mul(3.1).add(p.x.mul(2)).add(ph)), cos(t.mul(2.4).add(p.z.mul(1.9)).add(ph))).mul(leaf ? 0.02 : 0.006)).add(vec2(sin(ph.mul(0.071)), cos(ph.mul(0.093))).mul(h).mul(0.024)).mul(crown);
    const w = turnBy(p.mul(vec3(form.x, form.y, form.x))).add(root.xyz), n = attribute('normal', 'vec3');
    return { place: w.add(vec3(move.x, 0, move.y)), face: normalize(turnBy(n)), seen, grow: varying(floor(form.z.mul(0.5)).div(100), 'vGone') };
  }
  /** Which way a spray faces, leaning toward the way its part of the crown does. Left to itself, every spray would catch the light alone, and the crown would fall apart into flecks. */
  private rounded(face: Node, crown: Crown): Node {
    const w = attribute('iRoot', 'vec4').w, c = cos(w), s = sin(w), o = inCrown(crown);
    return normalize(face.add(vec3(o.x.mul(c).add(o.z.mul(s)), o.y, o.z.mul(c).sub(o.x.mul(s))).mul(0.8)));
  }
  /** Over a mini golf course the low branches are sawn off, up to a height people can walk and putt under. */
  private sawn(): Node | null {
    const y = this.yard; if (!y) return null; const p = positionWorld, off = varying(length(p.xz.sub(attribute('iRoot', 'vec4').xz)), 'vOff'), b = uniform(y.box);
    return p.y.lessThan(y.top).and(off.greaterThan(0.75)).and(p.x.greaterThan(b.x)).and(p.z.greaterThan(b.y)).and(p.x.lessThan(b.z)).and(p.z.lessThan(b.w));
  }

  private leafMaterial(m: TreeModel, assets: Assets, autumn: boolean): NaturalMaterial {
    const map = leafMap(m, assets), k = new NaturalMaterial(), { place, face, grow } = this.stand(true), crown = crownOf(m), form = attribute('iForm', 'vec4'), spec = TREE_SPECS.find((s) => s.id === m.id)!;
    k.side = DoubleSide; k.alphaToCoverage = true; k.positionNode = place; k.metalnessNode = float(0);
    const at = varying(uv(), 'vLeafUv'), pic = texture(map, at).bias(-0.9).toVar(), size = vec2((map.image as ImageBitmap).width, (map.image as ImageBitmap).height), shrunk = length(fwidth(at.mul(size))).toVar();
    // Crisp edges where a leaf is wider than a pixel. Smaller than that, the picture's own blur stands for the share of light that gets through.
    const cut = pic.a.sub(0.42).div(max(fwidth(pic.a), 0.02)).add(0.5), grit = grain();
    const close = smoothstep(0.8, 2.3, length(positionWorld.sub(cameraPosition)));
    // A spray seen edge on would be a streak, so it is left out.
    const flat = normalize(cross(dFdx(positionView), dFdy(positionView))), broad = smoothstep(0.1, 0.34, dot(flat, positionViewDirection).abs());
    const cover = saturate(mix(cut, pic.a.mul(1.45), smoothstep(3, 9, shrunk))).mul(broad).mul(step(grit, close.mul(1.001))).mul(step(grow, grit)).toVar();
    const sawn = this.sawn(); k.maskNode = sawn ? cover.greaterThan(0.06).and(sawn.not()) : cover.greaterThan(0.06); k.opacityNode = cover;
    // Leaves of one tree differ: new growth at the ends is paler, inner ones are older and darker, and here and there one has dried.
    const ao = varying(attribute('ao', 'float'), 'vAo'), own = varying(fract(attribute('centre', 'vec4').w.mul(57.31)), 'vOwn'), tint = varying(form.w.fract(), 'vTint'), hue = sin(tint.mul(42.73)), base = leafTint(m), needles = spec.evergreen && m.kind !== 'oak';
    const vein = dot(pic.rgb, vec3(0.3, 0.6, 0.1)).mul(uniform(1 / brightness(map))), tone = float(0.8).add(tint.mul(0.4));
    let c: Node = pic.rgb.mul(clamp(mix(float(0.8), vein, 0.62), 0.5, 1.5)).mul(uniform(base)).mul(vec3(hue.mul(0.045).add(1.04), 1, hue.mul(-0.055).add(0.92))).mul(tone);
    const fresh = smoothstep(0.55, 1, ao).mul(own); c = mix(c, c.mul(needles ? vec3(1.12, 1.1, 0.92) : vec3(1.28, 1.18, 0.78)), fresh.mul(0.6)); c = c.mul(mix(vec3(0.84, 0.95, needles ? 1.16 : 1.0), vec3(1), smoothstep(0.2, 0.75, ao)));
    if (!needles) c = mix(c, c.mul(vec3(1.5, 1.04, 0.7)), step(0.975, own).mul(0.55));
    // Needles are greyer than leaves: a waxy bloom lies on them.
    c = mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, needles ? 0.72 : 0.86);
    if (autumn) c = c.mul(mix(vec3(1), uniform(GOLD), varying(floor(form.w).div(20), 'vTurn')));
    const lit = c.toVar(); k.colorNode = vec4(lit.mul(mix(0.68, 1.06, ao)), 1); k.roughnessNode = float(needles ? 0.76 : 0.72).add(own.mul(0.12));
    // The brighter parts of the picture stand out toward the eye, so single leaves catch the light.
    const l = vein, bump = vec3(dFdx(l), dFdy(l), 0).mul(-0.22).mul(smoothstep(5, 1.5, shrunk)), n = varying(this.rounded(face, crown), 'vFace');
    // The rounded mass of the crown shows in how the sun comes through it: bright on the near side, dying away inside and behind.
    const turn = attribute('iRoot', 'vec4').w, cs = cos(turn), sn = sin(turn), s = this.sun, mass = uniform(new Vector3(crown.radius, crown.half, crown.radius));
    const inward = vec3(s.x.mul(cs).sub(s.z.mul(sn)), s.y, s.x.mul(sn).add(s.z.mul(cs))).div(mass.mul(form.xyx)), q = inCrown(crown);
    k.sunNode = varying(sunIn(q, inward), 'vSunIn'); const open = varying(openAt(q, attribute('ao', 'float')), 'vOpen'); k.aoNode = mix(0.4, 1.2, open);
    k.throughNode = lit.mul(needles ? vec3(0.8, 0.95, 0.42) : vec3(1.05, 1.25, 0.4)).mul(mix(0.12, needles ? 0.62 : 1, open));
    k.normalNode = normalize(transformNormalToView(normalize(n)).add(clamp(bump, -0.6, 0.6)));
    k.specularNode = mix(0.12, needles ? 0.5 : 0.45, ao); k.edgeNode = float(0.1);
    return k;
  }

  private barkMaterial(m: TreeModel, assets: Assets): NaturalMaterial {
    const t = assets.tex, pine = m.trunk === 'pine', k = new NaturalMaterial(), { place, face, grow } = this.stand(false); k.positionNode = place;
    const at = varying(uv(), 'vBarkUv'), map = texture(m.skin ?? (pine ? t.barkPine : t.barkOak), at), tint = new Color(m.skin ? 0xffffff : pine ? 0xb8a594 : 0xa8a29a).multiply(new Color(...m.barkTint ?? [1, 1, 1]));
    const ao = varying(attribute('ao', 'float'), 'vBarkAo'), n = varying(face, 'vBarkFace'), high = varying(positionGeometry.y, 'vHigh'), l = dot(map.rgb, vec3(0.33)).toVar();
    // Moss and damp darken the foot, and the shaded side keeps a little green.
    k.colorNode = vec4(map.rgb.mul(uniform(tint)).mul(mix(0.62, 1.12, smoothstep(0.12, 0.5, l))).mul(mix(vec3(0.72, 0.76, 0.66), vec3(1), smoothstep(0, 1.6, high))), 1);
    k.roughnessNode = float(m.skin ? 0.75 : 0.92); k.metalnessNode = float(0); k.aoNode = mix(0.6, 1.2, ao);
    const bump = m.skin ? vec3(0) : vec3(dFdx(l), dFdy(l), 0).mul(-2.6); k.normalNode = normalize(transformNormalToView(normalize(n)).add(clamp(bump, -0.75, 0.75)));
    k.specularNode = float(0.5); k.edgeNode = float(0.35);
    const sawn = this.sawn(), here = grow.lessThan(grain()); k.maskNode = sawn ? here.and(sawn.not()) : here; return k;
  }
  /** What the sun's camera sees of a tree. */
  private shadeMaterial(map: Texture | null): NodeMaterial {
    const k = new NodeMaterial(); k.side = DoubleSide; k.positionNode = this.stand(!!map, true).place; const sawn = this.sawn(), leaf = map && texture(map, varying(uv(), 'vCastUv')).bias(-0.5).a.greaterThan(0.36);
    const seen = leaf && sawn ? leaf.and(sawn.not()) : leaf ?? sawn?.not(); if (seen) k.maskNode = seen; return k;
  }

  /** Photographs each species from eight sides into two pictures: colour, and which way each leaf faces with how near it is. */
  private photograph(renderer: WebGPURenderer, assets: Assets): { colour: Texture; shape: Texture } {
    const cell = Math.min(this.cell, Math.floor(8192 / Math.max(VIEWS, this.rows.length))), target = () => { const t = new RenderTarget(VIEWS * cell, this.rows.length * cell, { type: UnsignedByteType, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, depthBuffer: false, count: 1 }); t.texture.anisotropy = 4; return t; };
    const colour = target(), shape = target(); this.atlas.push(colour, shape);
    // Each is taken in a small smoothed frame and copied over. Smoothing the whole sheet at once would take over a gigabyte.
    const film = new RenderTarget(cell, cell, { type: UnsignedByteType, samples: 4, generateMipmaps: false }), print = new NodeMaterial(); print.fragmentNode = texture(film.texture, vec2(uv().x, uv().y.oneMinus())); print.depthTest = print.depthWrite = false; print.blending = NoBlending;
    const sheet = new Mesh(new PlaneGeometry(2, 2), print), flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1), scene = new Scene(), eye = new OrthographicCamera(-0.5, 0.5, 1, 0, 0.1, 200); sheet.frustumCulled = false; flat.position.z = 0.5;
    const paint = (mode: number, map: Texture, leaf: boolean, tint: Color, crown: Crown): NodeMaterial => {
      const k = new NodeMaterial(), t = texture(map, uv()).bias(-0.7), ao = varying(attribute('ao', 'float')); k.side = DoubleSide; k.blending = NoBlending;
      const vein = leaf ? clamp(mix(float(0.8), dot(t.rgb, vec3(0.3, 0.6, 0.1)).mul(uniform(1 / brightness(map))), 0.62), 0.5, 1.5) : float(1);
      const out = inCrown(crown), normal = attribute('normal', 'vec3');
      const seen: Node = mode ? vec4(normalize(varying(leaf ? normalize(normal.add(out.mul(0.8))) : normal)).mul(leaf ? mix(0.3, 1, varying(openAt(out, attribute('ao', 'float')))) : float(0.6)).mul(0.5).add(0.5), 1) : vec4(t.rgb.mul(uniform(tint)).mul(vein).mul(leaf ? mix(0.68, 1.06, ao) : float(0.75)).sqrt(), 1);
      // A material with a fragment of its own ignores `maskNode`, and every spray would come out as a solid square.
      k.fragmentNode = leaf ? Fn(() => { Discard(t.a.lessThan(0.4)); return seen; })() : seen; return k;
    };
    // Kept until all are taken, because a shader lasts only as long as something uses it, and every species is painted by the same few.
    const done: NodeMaterial[] = [];
    const was = renderer.getRenderTarget(), clear = renderer.getClearColor(new Color()) as unknown as Color, alpha = renderer.getClearAlpha(), auto = renderer.autoClear;
    [colour, shape].forEach((to, mode) => this.rows.forEach((k, row) => {
      const m = assets.trees[k]!, pine = m.trunk === 'pine', s = frame(m), t = assets.tex;
      const parts = [new Mesh(m.bark, paint(mode, m.skin ?? (pine ? t.barkPine : t.barkOak), false, m.skin ? new Color(1.15, 1.15, 1.1) : new Color(0.7, 0.62, 0.56).multiply(new Color(...m.barkTint ?? [1, 1, 1])), crownOf(m))), new Mesh(m.leaves, paint(mode, leafMap(m, assets), true, leafTint(m), crownOf(m)))];
      scene.add(...parts); eye.left = -s / 2; eye.right = s / 2; eye.top = s; eye.bottom = 0; eye.updateProjectionMatrix();
      for (let v = 0; v < VIEWS; v++) {
        const a = v * TURN; eye.position.set(Math.sin(a) * 60, 0, Math.cos(a) * 60); eye.lookAt(0, 0, 0); eye.updateMatrixWorld();
        renderer.autoClear = true; renderer.setClearColor(0x000000, 0); renderer.setRenderTarget(film); renderer.render(scene, eye);
        to.texture.generateMipmaps = row === this.rows.length - 1 && v === VIEWS - 1; to.viewport.set(v * cell, row * cell, cell, cell); renderer.autoClear = row + v === 0; renderer.setRenderTarget(to); renderer.render(sheet, flat);
      }
      scene.remove(...parts); done.push(...parts.map((p) => p.material as NodeMaterial));
    }));
    renderer.autoClear = auto; renderer.setRenderTarget(was); renderer.setClearColor(clear, alpha); film.dispose(); for (const k of [print, ...done]) k.dispose(); sheet.geometry.dispose();
    return { colour: colour.texture, shape: shape.texture };
  }

  private cardMaterial(colour: Texture, shape: Texture, autumn: boolean): NaturalMaterial {
    const k = new NaturalMaterial(), rows = Math.max(1, this.rows.length), root = attribute('iRoot', 'vec4'), form = attribute('iForm', 'vec4'), q = positionGeometry;
    const to = normalize(vec3(cameraPosition.x.sub(root.x), 0, cameraPosition.z.sub(root.z))), side = vec3(to.z, 0, to.x.negate()), wide = form.x, high = form.y;
    k.positionNode = root.xyz.add(side.mul(wide).mul(q.x)).add(vec3(0, q.y.mul(high), 0)); k.alphaToCoverage = true; k.metalnessNode = float(0);
    // Between two of the photographs the tree shows a mix of both.
    const turn = varying(atan(to.x, to.z).sub(root.w).div(TURN).add(VIEWS * 4), 'vView').toVar(), grit = grain().toVar(), view = floor(turn).toVar(), blend = smoothstep(0.2, 0.8, turn.sub(view)).toVar();
    const spot = varying(vec2(q.x.mul(0.996).add(0.5), float(1).sub(clamp(q.y, 0.003, 0.997))), 'vSpot'), row = varying(floor(form.z), 'vRow'), at = (v: Node): Node => vec2(mod(v, VIEWS).add(spot.x).div(VIEWS), row.add(spot.y).div(rows));
    // The step from one picture to the next must not look like a tiny tree to the sampler, so its slope is taken before the step.
    const scale = vec2(1 / VIEWS, 1 / rows), gx = dFdx(spot).mul(scale).mul(finer).mul(0.72), gy = dFdy(spot).mul(scale).mul(finer).mul(0.72), look = (t: Texture): Node => mix(texture(t, at(view)).grad(gx, gy), texture(t, at(view.add(1))).grad(gx, gy), blend);
    const pic = look(colour).toVar(), way = look(shape).toVar(), shrunk = length(fwidth(spot).mul(this.cell));
    const rim = min(spot.x, spot.x.oneMinus()).div(max(fwidth(spot.x), 0.001)).min(spot.y.div(max(fwidth(spot.y), 0.001))), cut = pic.a.sub(0.45).div(max(fwidth(pic.a), 0.02)).add(0.5);
    const cover = saturate(mix(cut, pic.a.mul(1.3), smoothstep(0.8, 1.8, shrunk))).mul(smoothstep(0.6, 1.6, rim)), here = smoothstep(0.3, 1, varying(form.z.fract(), 'vHere')).toVar(), kept = saturate(cover.mul(here).add(grit.sub(0.5).mul(here.oneMinus()).mul(0.3))).toVar(); k.opacityNode = kept; k.maskNode = kept.greaterThan(0.06);
    // Edges are blended with empty black, so the share of leaf is divided back out.
    const leaf = pic.rgb.div(max(pic.a, 0.05)).toVar(), tint = varying(form.w.fract(), 'vCardTint'), hue = sin(tint.mul(42.73)); let c: Node = leaf.mul(leaf).mul(vec3(hue.mul(0.045).add(1.04), 1, hue.mul(-0.055).add(0.92))).mul(float(0.8).add(tint.mul(0.4)));
    if (autumn) c = c.mul(mix(vec3(1), uniform(GOLD), varying(floor(form.w).div(20), 'vCardTurn').mul(smoothstep(0.92, 1.12, leaf.g.div(max(leaf.r, 0.01))))));
    c = mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, 0.8);
    const lit = c.toVar(), deep = way.xyz.div(max(way.a, 0.05)).mul(2).sub(1).toVar(), raw = normalize(deep), cs = varying(cos(root.w), 'vCos'), sn = varying(sin(root.w), 'vSin'), n = vec3(raw.x.mul(cs).add(raw.z.mul(sn)), raw.y, raw.z.mul(cs).sub(raw.x.mul(sn))).toVar();
    // Light in a crown falls off from its sunny side and top inward. How deep a leaf sits is kept in the length of its direction.
    const inner = saturate(length(deep).sub(0.3).div(0.7)).toVar();
    k.colorNode = vec4(lit, 1); k.normalNode = transformNormalToView(n); k.roughnessNode = float(0.8); k.specularNode = mix(0.1, 0.4, inner); k.edgeNode = float(0.08); k.aoNode = mix(0.52, 1.2, inner); k.throughNode = lit.mul(vec3(1, 1.2, 0.42)).mul(mix(0.08, 0.5, inner));
    // The same way in for the sun as in a tree close by. What one sees of a crown is the side toward the eye.
    const crown = varying(attribute('iCrown', 'vec4'), 'vCrown'), s = this.sun, ray = varying(vec3(dot(s, side), s.y, dot(s, to)), 'vRay'), cx = varying(q.x.mul(wide), 'vCardX').div(crown.x), cy = varying(q.y.mul(high), 'vCardY').sub(crown.z).div(crown.y);
    const front = max(float(1).sub(cx.mul(cx)).sub(cy.mul(cy)), 0).sqrt().mul(mix(0.1, 0.95, inner));
    // Boughs shade their own far side too, which a flat picture cannot cast on itself.
    k.sunNode = pow(sunIn(vec3(cx, cy, front), ray.div(crown.xyx)), 1.5).mul(mix(0.22, 1, smoothstep(-0.55, 0.75, dot(n, s))));
    // The leaf stands about as far out from the trunk as it faces outward.
    k.receivedShadowPositionNode = positionWorld.add(n.mul(varying(wide.mul(0.3), 'vReach')).mul(vec3(1, 0.4, 1))); return k;
  }

  /** Chooses how much of each tree to draw. Called every frame, but works only once the eye has moved or turned. */
  update(eye: Vector3, time: number, camera: PerspectiveCamera, height: number): void {
    this.time.value = time; camera.getWorldDirection(AHEAD).setY(0).normalize();
    if (this.last.distanceToSquared(eye) < 2.2 && this.facing.dot(AHEAD) > 0.985 && camera.fov === this.fov && height === this.high) return;
    this.last.copy(eye); this.facing.copy(AHEAD); this.fov = camera.fov; this.high = height;
    const pixels = Math.min(height, 1100) / (2 * Math.tan((camera.fov * Math.PI) / 360)), cone = Math.cos(Math.min(3, Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect) + 0.24));
    const reach = this.range * 1.9, budget = this.range <= 18 ? 220000 : this.range <= 30 ? 420000 : this.range <= 50 ? 850000 : 1700000, close: { i: number; t: Stand; d: number; away: number; share: number }[] = []; let want = 0, cards = 0;
    for (const k of this.kinds) if (k) for (const b of [...k.leaves, ...k.bark]) b.count = 0;
    const { ring, behind, shown, spots } = this; ring.fill(-1);
    const card = (i: number, here: number, d: number): void => { const r = Math.min(255, (Math.sqrt(d) * 8) | 0); behind[i] = ring[r]; ring[r] = i; shown[i] = Math.min(0.99, here); };
    for (let i = 0; i < spots.length; i++) {
      const t = spots[i];
      const dx = t.x - eye.x, dz = t.z - eye.z, d = Math.hypot(dx, dz), wide = t.size * t.spread; if (d > wide + 4 && (dx * AHEAD.x + dz * AHEAD.z + wide) / d < cone) continue;
      const near = reach * (TREE_SPECS[t.variant].near ?? 1) * Math.min(1.25, Math.max(0.4, t.size / 11)); if (t.far || d > near) { card(i, 1, d); continue; }
      // Sprays are shed as each gets smaller in the picture.
      const share = Math.min(1, Math.max(0.2, ((t.scale * pixels) / Math.max(d, 1) / 24) ** 1.5)); want += share * this.kinds[t.variant]!.triangles; close.push({ i, t, d: d / near, away: d, share });
    }
    const spare = Math.min(1, budget / Math.max(want, 1));
    // The nearest first, so that what they hide is never worked out.
    close.sort((a, b) => a.away - b.away);
    for (const { i, t, d, away, share } of close) {
      const k = this.kinds[t.variant]!, f = Math.max(0.12, share * (share > 0.7 && spare > 0.5 ? Math.sqrt(spare) : spare)), band = f > BANDS[1] / 1.1 ? 0 : f > BANDS[2] / 1.1 ? 1 : 2, gone = Math.max(0, Math.min(1, (d - 0.86) / 0.14));
      // The picture comes up behind the whole tree before the tree goes, so the sky never shows through a crown half way.
      if (gone > 0) card(i, Math.min(1, gone * 2), away); const show = Math.min(1, f) * 0.999 + 2 * Math.floor(Math.max(0, gone * 2 - 1) * 99); if (k.leaves[band].count >= k.leaves[band].most) { if (!gone) card(i, 1, away); continue; }
      k.leaves[band].put(t, show); k.bark[band].put(t, show);
    }
    // The pictures go in the same order, ring by ring.
    const root = this.cardRoot.array, form = this.cardForm.array, crown = this.cardCrown.array;
    for (const first of ring) for (let i = first; i >= 0; i = behind[i]) {
      const c = spots[i].card, o = cards++ * 4; for (let k = 0; k < 4; k++) { root[o + k] = c[k]; form[o + k] = c[k + 4]; crown[o + k] = c[k + 8]; } form[o + 2] += shown[i];
    }
    for (const k of this.kinds) if (k) for (const b of [...k.leaves, ...k.bark]) b.send();
    (this.cards.geometry as InstancedBufferGeometry).instanceCount = cards; this.cards.visible = cards > 0; send(this.cardRoot, cards); send(this.cardForm, cards); send(this.cardCrown, cards);
  }
  /** Sets out what casts a shadow into one of the sun's maps, a square `half` metres to each side of `at`. */
  cast(map: 'near' | 'wide', at: Vector3, half: number, sun: Vector3): void {
    this.sun.value.copy(sun).normalize();
    const flat = Math.hypot(sun.x, sun.z) || 1, sx = sun.x / flat, sz = sun.z / flat, lean = flat / Math.max(sun.y, 0.15), share = map === 'near' ? (this.range <= 30 ? 0.28 : 0.5) : 0.13;
    for (const k of this.kinds) if (k) for (const b of k[map]) b.count = 0;
    for (const t of this.spots) {
      if (t.far) continue; const dx = t.x - at.x, dz = t.z - at.z, r = t.size * t.spread * 0.5; if (Math.abs(-dx * sz + dz * sx) > half + r) continue;
      // A tall tree outside the square still throws its shade in.
      const along = dx * sx + dz * sz, reach = half / Math.max(sun.y, 0.3); if (along < -reach - r || along > reach + r + t.size * lean) continue;
      for (const b of this.kinds[t.variant]![map]) b.put(t, Math.min(share, b.share));
    }
    for (const k of this.kinds) if (k) for (const b of k[map]) b.send();
  }
  /**
   * Stands a few trees alone before the eye, or the pictures of them that stand far off, their outlines in red, to see whether this device puts a leaf in the same place twice. Gives back what ends it, or nothing where no tree
   * grows. Were the two to differ, the leaves would be gone or flicker.
   */
  rehearse(eye: Vector3, ahead: Vector3, far: boolean): (() => void) | null {
    const k = this.kinds.find((k) => k); if (!k) return null; const b = k.leaves[0], t = this.spots.find((t) => this.kinds[t.variant] === k)!, stands = this.group.children.filter((o) => o.visible), lit = far ? this.cards : b.mesh, mesh = lit.children[0] as Mesh, was = mesh.material as Outline, red = was.glaring();
    for (const o of stands) o.visible = false; b.count = 0; let cards = 0;
    for (const [away, side] of [[1.2, 0], [4, -1], [9, 3]]) {
      const d = away * t.size, x = eye.x + ahead.x * d - ahead.z * side * t.size, y = eye.y - t.size * 0.5, z = eye.z + ahead.z * d + ahead.x * side * t.size; if (!far) { b.put({ ...t, x, y, z }, 0.999); continue; }
      if (cards >= this.spots.length) break; const c = t.card, i = cards++; this.cardRoot.setXYZW(i, x, y, z, c[3]); this.cardForm.setXYZW(i, c[4], c[5], c[6] + 0.99, c[7]); this.cardCrown.setXYZW(i, c[8], c[9], c[10], 0);
    }
    const give = (n: number): void => { (this.cards.geometry as InstancedBufferGeometry).instanceCount = n; this.cards.visible = n > 0; for (const a of [this.cardRoot, this.cardForm, this.cardCrown]) send(a, n); };
    b.send(); give(cards); mesh.material = red; return () => { mesh.material = was; red.dispose(); b.count = 0; b.send(); give(0); for (const o of stands) o.visible = true; this.last.set(1e9, 0, 0); };
  }
  /** Goes back to lighting every layer of leaves, each with its own holes, and says which things need their shaders again. */
  eachByItself(): Mesh[] {
    const all = [...this.kinds.flatMap((k) => (k ? k.leaves.map((b) => b.mesh) : [])), this.cards], done = new Set<unknown>();
    return all.filter((m) => { const o = m.children[0] as Mesh, lit = m.material as NodeMaterial; m.remove(o); if (done.has(lit)) return false; done.add(lit); (o.material as Outline).undo(lit); return true; });
  }
  dispose(): void { for (const t of this.atlas) t.dispose(); }
}
const AHEAD = new Vector3();

/** How many numbers a spray's triangles take in the index. */
const SPRAY = (CORNERS - 2) * 3;
/**
 * Shuffles a crown's sprays, so that the first few hundred of them already make the whole crown, and notes for each where it grows from and its turn. Each comes as a square with
 * a quarter of the leaf picture on it, and is cut close round its leaves (`cuts`).
 */
function sprays(from: BufferGeometry, seed: number, cuts: Corner[][]): BufferGeometry {
  const was = { p: from.getAttribute('position'), n: from.getAttribute('normal'), uv: from.getAttribute('uv'), ao: from.getAttribute('ao') }, n = was.p.count / 4, order = Array.from({ length: n }, (_, i) => i), random = rng(900 + seed); for (let i = n - 1; i > 0; i--) { const j = (random() * (i + 1)) | 0; [order[i], order[j]] = [order[j], order[i]]; }
  const K = CORNERS, p = new Float32Array(n * K * 3), N = new Int8Array(n * K * 4), at = new Float32Array(n * K * 2), ao = new Float32Array(n * K), centre = new Float32Array(n * K * 4), index = new Uint32Array(n * SPRAY), c = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const q = order[i] * 4, us = [0, 1, 2, 3].map((v) => was.uv.getX(q + v)), vs = [0, 1, 2, 3].map((v) => was.uv.getY(q + v)), u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs);
    const cut = cuts[(u0 + u1 > 1 ? 1 : 0) + (v0 + v1 > 1 ? 2 : 0)];
    for (let k = 0; k < 3; k++) c[k] = (was.p.getComponent(q, k) + was.p.getComponent(q + 1, k)) * 0.3 + (was.p.getComponent(q + 2, k) + was.p.getComponent(q + 3, k)) * 0.2;
    for (let v = 0; v < K; v++) {
      // A cut with fewer corners says its last one again. The triangles between are nothing.
      const [x, y] = cut[Math.min(v, cut.length - 1)], o = i * K + v, w = us.map((u, e) => (u > (u0 + u1) / 2 ? x : 1 - x) * (vs[e] > (v0 + v1) / 2 ? y : 1 - y)), mixed = (a: { getComponent(i: number, k: number): number }, k: number): number => w.reduce((sum, share, e) => sum + share * a.getComponent(q + e, k), 0);
      for (let k = 0; k < 3; k++) { p[o * 3 + k] = mixed(was.p, k); N[o * 4 + k] = mixed(was.n, k) * 127; centre[o * 4 + k] = c[k]; } centre[o * 4 + 3] = i / n; at[o * 2] = mixed(was.uv, 0); at[o * 2 + 1] = mixed(was.uv, 1); ao[o] = mixed(was.ao, 0);
      if (v > 1) index.set([i * K, o - 1, o], i * SPRAY + (v - 2) * 3);
    }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(p, 3)); g.setAttribute('normal', new BufferAttribute(N, 4, true)); g.setAttribute('uv', new BufferAttribute(at, 2)); g.setAttribute('ao', new BufferAttribute(ao, 1)); g.setAttribute('centre', new BufferAttribute(centre, 4)); g.setIndex(new BufferAttribute(index, 1)); return g;
}
/** Sorts a tree's wood by size, so that drawing only the start of it leaves out the twigs. */
function limbs(from: BufferGeometry): BufferGeometry {
  const p = from.getAttribute('position'), ix = from.index!, n = ix.count / 3, area = new Float32Array(n), a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (let i = 0; i < n; i++) { a.fromBufferAttribute(p, ix.getX(i * 3)); b.fromBufferAttribute(p, ix.getX(i * 3 + 1)); c.fromBufferAttribute(p, ix.getX(i * 3 + 2)); area[i] = b.sub(a).cross(c.sub(a)).length(); }
  const order = Array.from({ length: n }, (_, i) => i).sort((x, y) => area[y] - area[x]), index = new Uint32Array(n * 3); order.forEach((t, i) => { for (let k = 0; k < 3; k++) index[i * 3 + k] = ix.getX(t * 3 + k); });
  const g = new BufferGeometry(); for (const name of ['position', 'uv'] as const) g.setAttribute(name, from.getAttribute(name));
  const N = from.getAttribute('normal'), four = new Int8Array(p.count * 4), shade = new Float32Array(p.count), ao = from.getAttribute('ao'); for (let i = 0; i < p.count; i++) { for (let k = 0; k < 3; k++) four[i * 4 + k] = N.getComponent(i, k) * 127; shade[i] = ao.getX(i); }
  g.setAttribute('normal', new BufferAttribute(four, 4, true)); g.setAttribute('ao', new BufferAttribute(shade, 1)); g.setIndex(new BufferAttribute(index, 1)); return g;
}
