import { BufferAttribute, DataTexture, DoubleSide, Group, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, NoColorSpace, RGBAFormat, UnsignedByteType, Vector2, Vector4, type Vector3 } from 'three';
import { StorageInstancedBufferAttribute, type ComputeNode, type WebGPURenderer } from 'three/webgpu';
import { rng } from '../../physics/types';
import { TALL } from '../ground';
import { Count } from './count';
import type { GpuGrass } from './grass';
import { NaturalMaterial } from './material';
import { Fn, If, atomicAdd, atomicStore, attribute, float, fwidth, instanceIndex, int, mix, sampler, saturate, smoothstep, storage, texture, transformNormalToView, uint, uniform, varying, vec2, vec4, wgslFn, type Node } from './tsl';
import { grain } from './steady';
import { TURF } from './turf';

/**
 * Tall grass too far off for its blades to be told apart. There each tussock is one small card that faces the eye, with a picture of a hundred blades.
 * The picture shrinks as pictures do, to the right share of light let through, where single blades thinner than a pixel would flicker.
 */

/** Points across and up the picture, and how many tussocks it holds side by side. */
export const PICTURE = { wide: 512, high: 128, kinds: 4 };
/** The nearest and the furthest, in metres, that cards take over from blades, and how many pixels tall half a metre of grass is where they do. */
const NEAREST = 52, FURTHEST = 83, SMALL = 9;
/** Blades thin out over the last sixth of their reach, so they are drawn this much further than the handover. */
const THINNING = 0.84;

/** Where blades hand over to cards, in metres. `pixels` is how many of them a metre spans a metre from the eye. Without cards, blades would reach to `reach`. */
export function handover(pixels: number, reach: number): number { return Math.min(reach * THINNING, FURTHEST, Math.max(NEAREST, (pixels * 0.5) / SMALL)); }
/** Where the last blade stands, given the handover. */
export const lastBlade = (hand: number): number => hand / THINNING;
/** The furthest that any blade of tall grass is ever drawn. */
export const BLADES_END = FURTHEST / THINNING;

/** Four tussocks. Red says how bright each blade is, green whether it is a seed stem, blue how far up its own length a spot is, and alpha what it covers. */
export function tussocks(): Uint8Array {
  const FINE = 3, w = PICTURE.wide * FINE, h = PICTURE.high * FINE, each = w / PICTURE.kinds, random = rng(4127), found = new Uint8Array(w * h * 4);
  for (let kind = 0; kind < PICTURE.kinds; kind++) for (let b = 0; b < 170; b++) {
    // The back of the tussock first. Blades fan out from its foot, tallest in the middle, so it is a ragged dome and never a wall,
    // and thin stems stand out above the leaves.
    const out = (random() + random() - 1) * 0.98, stem = random() < 0.26, tall = stem ? (1 - 0.25 * out * out) * (0.62 + 0.36 * random()) : (1 - 0.45 * out * out) * (0.34 + 0.38 * random());
    const foot = 0.5 + out * 0.27, tip = Math.min(0.97, Math.max(0.03, 0.5 + out * 0.46 + (random() - 0.5) * 0.12)), wide = (stem ? 0.8 : 1.3 + 0.8 * random()) * FINE, shade = random();
    for (let y = 0; y < tall * h; y++) {
      const u = y / (tall * h), middle = (foot + (tip - foot) * (0.4 * u + 0.6 * u * u)) * each, half = Math.max(0.6, wide * (stem ? (u > 0.8 ? 1.25 : 0.75) : 1 - 0.72 * u * u));
      for (let i = Math.max(1, Math.round(middle - half)); i <= Math.min(each - 2, middle + half); i++) found.set([shade * 255, stem ? 255 : 0, u * 255, 255], (y * w + kind * each + i) * 4);
    }
  }
  const out = new Uint8Array(PICTURE.wide * PICTURE.high * 4);
  for (let y = 0; y < PICTURE.high; y++) for (let x = 0; x < PICTURE.wide; x++) {
    const sum = [0, 0, 0, 0]; for (let j = 0; j < FINE; j++) for (let i = 0; i < FINE; i++) { const k = ((y * FINE + j) * w + x * FINE + i) * 4; if (found[k + 3]) { for (let c = 0; c < 3; c++) sum[c] += found[k + c]; sum[3]++; } }
    // Between blades the colour runs on, so that no dark rim creeps in as the picture shrinks.
    const k = (y * PICTURE.wide + x) * 4, n = sum[3]; out.set(n ? [sum[0] / n, sum[1] / n, sum[2] / n, (n / FINE ** 2) * 255] : [128, 60, ((y + 0.5) / PICTURE.high) * 255, 0], k);
  }
  return out;
}

/** What stands on one square: where and how tall; its colour and a number of its own; how deep the stand is and how much of the card shows. The last says whether to keep it. */
const SOW = wgslFn(/* wgsl */`
fn sowFar(cell: vec2f, gap: f32, ring: vec4f, wide: f32, eye: vec3f, look: mat4x4f, b0: vec4f, b1: vec4f, b2: vec4f, area: vec4f, flags: vec4f, mownTint: vec4f, roughTint: vec4f,
  shapes: texture_2d<f32>, shapesS: sampler, cover: texture_2d_array<f32>, coverS: sampler, noise: texture_2d<f32>, noiseS: sampler, height: texture_2d<f32>, heightS: sampler) -> mat4x4f {
  let none = mat4x4f(); let luck = strewn(vec2i(cell)); let h = luck.x; let h2 = luck.y;
  let p = (cell + vec2f(h, h2)) * gap; let d = distance(eye.xz, p);
  // One ring fades in while the one before it fades out.
  let shown = smoothstep(ring.x, ring.y, d) * (1.0 - smoothstep(ring.z, ring.w, d)); if (shown < 0.02) { return none; }
  let uv = (p - area.xy) * area.zw; if (any(uv < vec2f(0.004)) || any(uv > vec2f(0.996))) { return none; }
  let y = textureSampleLevel(height, heightS, uv, 0.0).r; let q = look * vec4f(p.x, y + 0.3, p.y, 1.0); let across = length(vec3f(look[0].x, look[1].x, look[2].x));
  if (q.w < 1.0 || abs(q.x) > q.w * 1.02 + wide * 0.5 * across || abs(q.y) > q.w * 1.02 + 3.0) { return none; }
  let g = textureSampleLevel(cover, coverS, uv, 1, 0.0); if (g.a * ${TALL.toFixed(2)} < 0.08) { return none; }
  let a = textureSampleLevel(shapes, shapesS, uv, 0.0); let b = textureSampleLevel(cover, coverS, uv, 0, 0.0); let n1 = noiseAt(noise, noiseS, p, 0); let n2 = noiseAt(noise, noiseS, p, 1); let n3 = noiseAt(noise, noiseS, p, 2);
  // Two more than it stands for a course in poor condition, whose sick patches are on mown turf alone.
  let worn = mownTint.w - 2.0 * step(1.5, mownTint.w);
  let t = turfOf(p, a, b, g, n1, n2, n3, vec4f(0.5), vec4f(0.5), flags, vec4f(mownTint.rgb, worn), roughTint, vec4f(0.0)); if (a.a > -0.35 || t.prairie < 0.3 || max(max(t.green, t.sand), t.path) > 0.4) { return none; }
  // As tall as the blades would be.
  var len = t.deep * (0.55 + 0.75 * n3.r) * (0.7 + 0.8 * h2 * h2) * (1.0 - flags.x * mix(0.75 * smoothstep(0.72, 0.95, t.deep), 0.5 * smoothstep(0.8, 1.05, t.deep), flags.y));
  for (var i = 0; i < 3; i++) { let body = select(select(b2, b1, i == 1), b0, i == 0); len *= 1.0 - 0.8 * (1.0 - smoothstep(body.z * 0.55, body.z + wide * 0.4, distance(p, body.xy))); }
  // Gorse stands on the deepest ground of the dunes, and hides what grass there is.
  len *= 1.0 - flags.x * flags.y * smoothstep(0.72, 0.88, t.deep); if (len < 0.05) { return none; }
  return mat4x4f(vec4f(p.x, y, p.y, len), vec4f(t.color, luck.z), vec4f(t.deep, shown, luck.w, textureSampleLevel(cover, coverS, uv, 2, 0.0).r), vec4f(1.0));
}`, [TURF, wgslFn(/* wgsl */`
// The hash the blades use leaves neighbouring rows a little alike. Cards are wide enough for that to show from above, as combed lines.
fn strewn(cell: vec2i) -> vec4f {
  var v = vec4u(bitcast<vec2u>(cell), 0x9e3779b9u, 0x85ebca77u) * 1664525u + 1013904223u; v += v.yzxy * v.wxyz; v ^= v >> vec4u(16u); v += v.yzxy * v.wxyz;
  return vec4f(v >> vec4u(8u)) / 16777216.0;
}`)]);

/** One point of a card. Column 0: where, and how much of its top shows. Column 1: which way it faces, and how the gust brightens it. Column 2: its colour, and how much of it shows. Column 3: the colour of its tips and their share. */
const CARD = wgslFn(/* wgsl */`
fn card(root: vec4f, tone: vec4f, state: vec4f, corner: vec2f, wide: f32, eye: vec3f, time: f32, gust: vec4f, wind: vec4f, flags: vec4f, area: vec4f,
  shapes: texture_2d<f32>, shapesS: sampler, cover: texture_2d_array<f32>, coverS: sampler, noise: texture_2d<f32>, noiseS: sampler, height: texture_2d<f32>, heightS: sampler) -> mat4x4f {
  let toEye = eye - root.xyz; let d = max(length(toEye.xz), 0.1); let away = -toEye.xz / d; let yaw = (tone.w - 0.5) * 1.1; let c = cos(yaw); let s = sin(yaw);
  let along = vec2f(-away.y * c - away.x * s, away.x * c - away.y * s); let v = corner.y;
  // Every part of a card stands on the ground under it, and is only as tall as the grass that grows there, so none hangs out over a fairway or a path.
  let p = root.xz + along * (corner.x - 0.5) * wide * clamp(root.w * 1.9, 0.4, 1.15); let uv = clamp((p - area.xy) * area.zw, vec2f(0.002), vec2f(0.998));
  let a = textureSampleLevel(shapes, shapesS, uv, 0.0); let b = textureSampleLevel(cover, coverS, uv, 0, 0.0); let g = textureSampleLevel(cover, coverS, uv, 1, 0.0); let y = textureSampleLevel(height, heightS, uv, 0.0).r;
  let deep = g.a * ${TALL.toFixed(2)}; let clear = smoothstep(0.05, -0.55, max(max(max(a.r, a.g), max(a.b, a.a)), max((b.r - 0.5) * 8.0, (g.g - 0.5) * 6.0)));
  let high = root.w * clear * smoothstep(0.08, 0.26, deep) * clamp(deep / state.x, 0.0, 1.35) * 1.45;
  let blow = textureSampleLevel(noise, noiseS, (p - gust.xy) / 47.0, 0.0).r;
  let bend = wind.z * (0.18 + 1.15 * smoothstep(0.3, 0.8, blow)) * 0.8 + sin(time * 2.4 + p.x * 0.9 + p.y * 0.7) * (0.02 + 0.04 * wind.z);
  let sweep = wind.xy * bend * v * v * high; let above = clamp(toEye.y / length(toEye), 0.0, 1.0);
  // How much of its top a stand shows: all from overhead, and a good deal on a bank that faces the eye.
  let up = clamp((p + away * 1.5 - area.xy) * area.zw, vec2f(0.002), vec2f(0.998)); let open = clamp(above * 1.6 + (textureSampleLevel(height, heightS, up, 0.0).r - y) / 1.5, 0.0, 1.0);
  // Seen from above, a stand shows its tops, so the card leans back.
  let at = vec3f(p.x + sweep.x + away.x * v * high * above * 1.1, y - 0.03 + v * high * (1.0 - 0.28 * bend * bend * v), p.y + sweep.y + away.y * v * high * above * 1.1);
  let n = normalize(vec3f(sweep / max(high, 0.05) * 0.6 - away * 0.12 + along * (corner.x - 0.5) * 0.3, 0.95).xzy);
  let tips = mix(mix(lin(214., 186., 120.), mix(lin(178., 142., 98.), lin(140., 88., 60.), smoothstep(0.62, 0.86, state.x)), parkOf(flags)), lin(188., 150., 102.), flags.x);
  return mat4x4f(vec4f(at, open), vec4f(n, 0.9 + 0.8 * (blow - 0.5) * wind.z), vec4f(tone.rgb, state.y * smoothstep(0.03, 0.12, high)), vec4f(tips, flags.y * (1.0 - flags.x * smoothstep(0.34, 0.6, state.x)) * 0.6));
}`, [TURF]);
const COLOUR = wgslFn(/* wgsl */`
fn cardColour(tint: vec3f, bright: f32, tips: vec4f, blade: vec4f, open: f32) -> vec3f {
  // A far blade is a sliver: broad and green at the foot, pale and next to nothing at the tip. So what one sees of a stand is mostly the green of it.
  let u = blade.b; let c = tint * (0.68 + 0.64 * blade.r); let ripe = mix(c, mix(lin(206., 178., 122.), lin(184., 138., 102.), 0.55), blade.g * 0.8);
  return mix(c * vec3f(0.78, 1.12, 0.62), mix(ripe, tips.rgb, tips.a), 0.55 * u) * bright * mix(0.34 + 0.9 * sqrt(u), 0.76 + 0.24 * u, 0.6 * open);
}`, [TURF]);

/** One grid of cards: how far apart they stand, and how wide each is. */
interface Row { gap: number; wide: number; reach: number }

class Cards {
  readonly mesh: Mesh; readonly jobs: ComputeNode[]; readonly count: Count; private readonly corner = uniform(new Vector2()); private readonly side: number;
  constructor(private readonly row: Row, ring: Node, picture: Node, grass: GpuGrass) {
    const { gap, wide, reach } = row, side = this.side = Math.ceil((reach * 2) / gap / 16) * 16, room = Math.ceil(side * side * 0.5), shape = card(wide > 1.8 ? 2 : 1), g = grass.nodes, { shapes, shapesS, cover, coverS } = g.maps;
    this.count = new Count(shape, room); const count = storage(this.count.buffer, 'uint', 5).toAtomic(), cells = new StorageInstancedBufferAttribute(room * 3, 4), out = storage(cells, 'vec4', room * 3);
    const height = texture(g.height.value).level(0), noise = g.noise, maps = { shapes, shapesS, cover, coverS, noise, noiseS: sampler(noise), height, heightS: sampler(height) };
    const sow = Fn(() => {
      const i = instanceIndex, cell = vec2(float(i.mod(uint(side))), float(i.div(uint(side)))).add(this.corner);
      const s = SOW({ cell, gap: float(gap), ring, wide: float(wide), eye: grass.eye, look: grass.look, b0: grass.bodies.element(int(0)), b1: grass.bodies.element(int(1)), b2: grass.bodies.element(int(2)), area: g.area, flags: g.flags, mownTint: g.mownTint, roughTint: g.roughTint, ...maps }).toVar('stand');
      If(s.element(3).x.greaterThan(0.5), () => { const n = atomicAdd(count.element(uint(1)), uint(1)).toVar(); If(n.lessThan(uint(room)), () => { const k = n.mul(3).toVar(); for (let c = 0; c < 3; c++) out.element(k.add(c)).assign(s.element(c)); }); });
    })().compute(side * side, [8, 8, 1] as never);
    this.jobs = [Fn(() => { atomicStore(count.element(uint(1)), uint(0)); })().compute(1), sow] as ComputeNode[];

    const m = new NaturalMaterial(), k = instanceIndex.mul(3), read = storage(cells, 'vec4', room * 3).toReadOnly(), corner = attribute('aCorner', 'vec2');
    const s = CARD({ root: read.element(k), tone: read.element(k.add(1)), state: read.element(k.add(2)), corner, wide: float(wide), eye: grass.eye, time: grass.time, gust: g.gust, wind: g.wind, flags: g.flags, area: g.area, ...maps }).toVar('stood');
    m.side = DoubleSide; m.alphaToCoverage = true; m.positionNode = Fn(() => s.element(0).xyz)();
    const face = varying(s.element(1), 'vFace'), tint = varying(s.element(2), 'vStand'), tips = varying(s.element(3), 'vTips'), at = varying(vec2(corner.x.add(read.element(k.add(2)).z.mul(PICTURE.kinds).floor()).div(PICTURE.kinds), corner.y), 'vAcross'), open = varying(s.element(0).w, 'vOpen');
    // Crisp where the picture is larger than its points. Smaller, its own blur is the share of the light that the grass stops.
    const blade = texture(picture, at).toVar(), dots = fwidth(at).mul(vec2(PICTURE.wide, PICTURE.high)).length(), sharp = blade.a.sub(0.45).div(fwidth(blade.a).max(0.05)).add(0.5);
    // The card keeps only four levels of cover, so a little grain stands for those in between.
    const cover_ = saturate(mix(sharp, blade.a, smoothstep(0.7, 1.8, dots))).mul(tint.w).add(grain().sub(0.5).mul(0.2)).toVar();
    m.maskNode = cover_.greaterThan(0.1); m.opacityNode = saturate(cover_);
    const c = COLOUR({ tint: tint.xyz, bright: face.w, tips, blade, open }).toVar(), up = blade.b;
    m.colorNode = vec4(c, 1); m.normalNode = transformNormalToView(face.xyz.normalize()); m.roughnessNode = float(0.62); m.metalnessNode = float(0); m.specularNode = up.mul(0.5); m.edgeNode = float(0.2); m.aoNode = up.mul(0.6).add(0.45).mul(varying(read.element(k.add(2)).w, 'vRoof').oneMinus());
    m.throughNode = c.mul(vec4(1.1, 1.2, 0.42, 1).xyz).mul(up.mul(0.4).add(0.2));
    this.mesh = new Mesh(shape, m); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.layers.set(1); this.mesh.matrixAutoUpdate = false;
  }
  aim(eye: Vector3): void { const g = this.row.gap; this.corner.value.set(Math.floor(eye.x / g) - this.side / 2, Math.floor(eye.z / g) - this.side / 2); }
  dispose(): void { this.mesh.geometry.dispose(); (this.mesh.material as NaturalMaterial).dispose(); for (const j of this.jobs) (j as unknown as { dispose(): void }).dispose(); }
}

/** An upright card in `parts` pieces, so that it can follow the ground. */
export function card(parts: number): InstancedBufferGeometry {
  const corner: number[] = [], index: number[] = [], n = (parts + 1) * 2;
  for (let i = 0; i <= parts; i++) { corner.push(i / parts, 0, i / parts, 1); if (i) { const k = i * 2; index.push(k - 2, k, k + 1, k - 2, k + 1, k - 1); } }
  const g = new InstancedBufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aCorner', new BufferAttribute(new Float32Array(corner), 2)); g.setIndex(index); return g;
}

/** Fescue, marram and prairie from where their blades are lost to sight out to a quarter of a kilometre and more. Nothing of it stands any nearer. */
export class FarGrass {
  readonly group = new Group(); private readonly rows: Cards[]; private readonly rings: Node[]; private readonly picture: DataTexture; private at = 0; private readonly end: number;
  constructor(grass: GpuGrass, density: number) {
    const p = this.picture = new DataTexture(tussocks(), PICTURE.wide, PICTURE.high, RGBAFormat, UnsignedByteType); p.magFilter = LinearFilter; p.minFilter = LinearMipmapLinearFilter; p.generateMipmaps = true; p.anisotropy = 2; p.colorSpace = NoColorSpace; p.needsUpdate = true;
    const k = density > 0.6 ? 1 : 1.2, rows: Row[] = [{ gap: 0.98 * k, wide: 1.3 * k, reach: 150 }, { gap: 2.05 * k, wide: 2.3 * k, reach: density > 0.6 ? 300 : 240 }];
    this.end = rows[1].reach; this.rings = rows.map(() => uniform(new Vector4())); this.rows = rows.map((r, i) => new Cards(r, this.rings[i], p, grass)); for (const r of this.rows) this.group.add(r.mesh);
  }
  /** Moves the handover. Cards fade in over the stretch in which the last blades go. */
  set from(metres: number) {
    if (metres === this.at) return; this.at = metres; const [a, b] = this.rings.map((r) => r.value), turn = Math.min(125, metres * 1.7);
    a.set(metres * 0.92, metres * 1.12, turn * 0.92, turn * 1.18); b.set(turn * 0.88, turn * 1.12, this.end * 0.74, this.end * 0.98);
  }
  plant(r: WebGPURenderer, eye: Vector3): void { for (const s of this.rows) { s.aim(eye); r.compute(s.jobs as never); s.count.read(r); } }
  dispose(): void { for (const s of this.rows) s.dispose(); this.picture.dispose(); }
}
