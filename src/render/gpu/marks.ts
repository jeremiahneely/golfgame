import { CustomBlending, HalfFloatType, LinearFilter, Mesh, OneFactor, type Vector4 } from 'three';
import { NodeMaterial, RenderTarget, type WebGPURenderer } from 'three/webgpu';
import type { Wear } from '../../course/wear';
import { Marks } from '../marks';
import type { Painter } from '../view';
import { live } from './material';
import { type Node, Fn, attribute, cos, positionGeometry, select, sin, varying, vec2, vec4, wgslFn } from './tsl';
import { MARKS } from './turf';

/** Divots, craters, footprints and wheel tracks, drawn into two layers of one picture: the ground by the player's feet, and a wide window round it. */
export class GpuMarks extends Marks {
  private readonly layers: RenderTarget;
  constructor(wear: Wear, pixels: number) {
    super(wear, pixels); this.target.dispose();
    this.layers = new RenderTarget(pixels, pixels, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, depth: 2 });
    this.uniforms.uMarks.value = this.layers.texture;
    const place = attribute('aPlace', 'vec4'), size = attribute('aSize', 'vec4'), tone = attribute('aTone', 'vec4'), window = live(this.window, 'vec4'), m = new NodeMaterial();
    const room = vec2(1).add(vec2(0.035).div(size.xy)).add(0.9), wide = positionGeometry.xy.mul(room), at: Node = vec2(select(place.w.greaterThan(3.5), positionGeometry.x, wide.x), wide.y);
    m.vertexNode = Fn(() => { const q = at.mul(size.xy), c = cos(place.z), s = sin(place.z); return vec4(place.xy.add(vec2(q.x.mul(c).sub(q.y.mul(s)), q.x.mul(s).add(q.y.mul(c)))).sub(window.xy).mul(window.z).mul(2), 0, 1); })();
    m.fragmentNode = SHAPE({ q: varying(at), size: varying(size), tone: varying(tone), shape: varying(place.w) });
    m.depthTest = m.depthWrite = false; m.transparent = true; m.blending = CustomBlending; m.blendSrc = m.blendDst = m.blendSrcAlpha = m.blendDstAlpha = OneFactor; m.fog = false;
    const mesh = this.scene.children[0] as Mesh; (mesh.material as { dispose(): void }).dispose(); mesh.material = m;
  }
  /** Follows the eye, drawing again only when it has moved on or something has been marked. */
  follow(r: WebGPURenderer, x: number, z: number, aheadX: number, aheadZ: number): void {
    const at = this.uniforms.uMarksAt.value as Vector4, far = MARKS.far, near = MARKS.near, to = [x + aheadX * near * 0.3, z + aheadZ * near * 0.3, x + aheadX * far * 0.3, z + aheadZ * far * 0.3], changed = this.version !== this.wear.version; this.version = this.wear.version;
    const snap = (v: number, span: number) => { const k = span / this.pixels; return Math.round(v / k) * k; }, was = r.getRenderTarget(), alpha = r.getClearAlpha(); r.setClearAlpha(0);
    const closeBy = Math.max(Math.abs(to[0] - at.x), Math.abs(to[1] - at.y)) > 1, wide = Math.max(Math.abs(to[2] - at.z), Math.abs(to[3] - at.w)) > 7;
    if (closeBy) { at.x = snap(to[0], near); at.y = snap(to[1], near); } if (wide) { at.z = snap(to[2], far); at.w = snap(to[3], far); }
    const one = (cx: number, cz: number, span: number, layer: number) => { this.fill(cx, cz, span); r.setRenderTarget(this.layers, layer); r.render(this.scene, this.camera); };
    if (closeBy || changed) one(at.x, at.y, near, 0); if (wide || changed) one(at.z, at.w, far, 1);
    r.setRenderTarget(was); r.setClearAlpha(alpha);
  }
  update(_: Painter): void { throw new Error('Use follow()'); }
  dispose(): void { this.layers.dispose(); this.geometry.dispose(); }
}

const SHAPE = wgslFn(/* wgsl */`
fn markShape(q: vec2f, size: vec4f, tone: vec4f, shape: f32) -> vec4f {
  let m = q * size.xy; let kind = i32(shape + 0.5); let cm = size.z * 100.0; var inside = 0.0; var height = 0.0; let seed = size.w;
  if (kind == 0) {
    // Cut clean where the club entered, ragged down the sides and torn at the far end.
    let rag = (markNoise(m * 90.0, seed) - 0.5) * 0.34 + (markNoise(m * 260.0, seed) - 0.5) * 0.16; let r = pow(pow(abs(q.x), 2.6) + pow(abs(q.y), 2.4), 0.4) + rag * (0.6 + 0.6 * smoothstep(-0.6, 1.0, q.x));
    inside = 1.0 - smoothstep(0.86, 1.02, r);
    height = -cm * inside * (0.7 + 0.5 * markNoise(m * 130.0, seed)) * smoothstep(-1.05, -0.2, q.x) + cm * 0.4 * bell(r - 1.12, 0.16) * smoothstep(0.1, 1.0, q.x);
  } else if (kind == 1) {
    let r = length(q) + (markNoise(m * 160.0, seed) - 0.5) * 0.25; inside = 1.0 - smoothstep(0.55, 1.05, r);
    height = -cm * bell(r, 0.62) + cm * 0.55 * bell(r - 1.15, 0.26) * (0.55 + 0.6 * smoothstep(-1.0, 1.0, q.x));
  } else if (kind == 2) {
    let r = length(q) + (markNoise(m * 38.0, seed) - 0.5) * 0.4; inside = 1.0 - smoothstep(0.6, 1.5, r);
    height = -cm * bell(r, 0.62) + cm * 0.42 * bell(r - 1.1, 0.3) + (markNoise(m * 120.0, seed) - 0.5) * cm * 0.3 * bell(r - 1.0, 0.5);
  } else if (kind == 3) {
    // A shoe: ball of the foot, waist and heel.
    let waist = 1.0 - 0.32 * bell(q.x + 0.28, 0.3) - 0.12 * smoothstep(0.0, -1.0, q.x); let r = max(pow(abs(q.x), 3.0) + pow(abs(q.y / waist), 2.2), 0.0);
    inside = 1.0 - smoothstep(0.8, 1.06, r); let c = fract(m / 0.024) - 0.5;
    height = -cm * inside * (0.85 + 0.3 * smoothstep(0.3, 0.1, length(c))) + cm * 0.35 * bell(r - 1.35, 0.35);
  } else {
    // Short lengths laid end over end; each fades out as the next takes over.
    let t = abs(q.y) + (markNoise(m * 60.0, seed) - 0.5) * 0.12; let run = 1.0 - abs(q.x); inside = (1.0 - smoothstep(0.75, 1.15, t)) * run;
    let bars = smoothstep(-0.2, 0.2, sin(m.x * 150.0 + abs(m.y) * 95.0 + seed * 6.2831853)) * smoothstep(0.95, 0.7, t) * run;
    height = cm * (-inside + 0.45 * bell(t - 1.3, 0.28) * run) + min(cm, 0.7) * 0.35 * bars;
    inside *= 0.72 + 0.5 * markNoise(m * 21.0, seed);
  }
  return vec4f(height, tone.x * inside, tone.y * inside, tone.z * inside * (0.75 + 0.5 * markNoise(m * 140.0, seed)));
}`, [wgslFn('fn bell(x: f32, w: f32) -> f32 { return exp(-x * x / (w * w)); }'), wgslFn(/* wgsl */`
fn markNoise(p: vec2f, seed: f32) -> f32 {
  let i = floor(p); var f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(markHash(i, seed), markHash(i + vec2f(1.0, 0.0), seed), f.x), mix(markHash(i + vec2f(0.0, 1.0), seed), markHash(i + 1.0, seed), f.x), f.y);
}`, [wgslFn('fn markHash(p: vec2f, seed: f32) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7)) + seed * 91.7) * 43758.5453); }')])]);
