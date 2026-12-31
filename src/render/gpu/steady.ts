import { CustomBlending, HalfFloatType, NoBlending, NormalBlending, OneFactor, OneMinusSrcAlphaFactor, SrcAlphaFactor, Vector2, ZeroFactor, type AdditiveBlending, type Material, type Object3D } from 'three';
import { NodeMaterial, type WebGPURenderer } from 'three/webgpu';
import { dryIn } from '../actorShadow';
import { type Node, interleavedGradientNoise, screenCoordinate, uniform, vec2, vec4 } from './tsl';

/**
 * Frame blending: each picture is laid over the ones before it, so that what differs from frame to frame evens out. To gain from that, the grain in soft shadows and
 * thinning leaves changes with every frame, and everything that stands still is drawn a fraction of a pixel aside. Both are numbers that stay at nothing in every other picture,
 * such as a mirror, so the same shaders serve there.
 *
 * What moves by itself is never blended: people, balls, clubs, carts, water, rain. It would leave a trail. The fourth channel of the scene says how much of a pixel
 * may be blended, and those write nothing there.
 */
const TURN = uniform(0), SHIFT = uniform(new Vector2());

/** Even grain over the picture, 0 to 1, for sharing few looks out between neighbours. On what is never blended it stays put, or it would crawl. */
export const grain = (by?: { object: Object3D; material: { transparent: boolean } }): Node => interleavedGradientNoise(by && (by.material.transparent || moves(by.object)) ? screenCoordinate.xy : screenCoordinate.xy.add(TURN));

/** Frames before the pattern of small shifts starts over. */
export const ROUND = 8;
const halton = (i: number, base: number): number => { let f = 1, r = 0; for (; i > 0; i = Math.floor(i / base)) { f /= base; r += f * (i % base); } return r; };
/** How far aside frame `n` is drawn, in pixels. Four samples a pixel already smooth the edges, so this stays well within one. */
export const shiftOf = (n: number): [number, number] => { const i = (n % ROUND) + 1; return [(halton(i, 2) - 0.5) * SPREAD, (halton(i, 3) - 0.5) * SPREAD]; };
const SPREAD = 0.7;
export function step(n: number, width: number, height: number): void { const [x, y] = shiftOf(n); TURN.value = (n % 64) * 5.588238; SHIFT.value.set((2 * x) / width, (2 * y) / height); }
export function rest(): void { TURN.value = 0; SHIFT.value.set(0, 0); }

/** Whether something moves by itself: whatever is kept out of the weather, and what says so. */
export const moves = (o: Object3D | null): boolean => { if (dryIn(o)) return true; for (let p = o; p; p = p.parent) if (p.userData.moves) return true; return false; };

type Built = { object: Object3D };
type Any = Material & { isShadowPassMaterial?: boolean; setupVertex(b: Built): Node; setupOutput(b: Built, o: Node): Node };
{
  const p = NodeMaterial.prototype as unknown as Any, { setupVertex: vertex, setupOutput: output } = p;
  p.setupVertex = function (b) {
    const at = vertex.call(this, b); if (this.transparent || this.blending === NoBlending || this.isShadowPassMaterial || moves(b.object)) return at;
    const clip = at.toVar(); return vec4(clip.xy.add(vec2(SHIFT).mul(clip.w)), clip.zw);
  };
  p.setupOutput = function (b, o) {
    const out = output.call(this, b, o); return this.transparent || this.alphaToCoverage || this.blending !== NormalBlending || !moves(b.object) ? out : vec4(out.rgb, 0);
  };
}

const ADDITIVE: typeof AdditiveBlending = 2;
type Drawn = { material: Material; object: Object3D; context: { depth: boolean; textures: { type: number }[] | null } };
type Pipes = { createRenderPipeline(d: Drawn, promises: unknown): void; _getColorWriteMask(m: Material): number };
/** Has everything see-through take its share out of the scene's fourth channel, and keeps leaves, whose own fourth number is how much of a pixel they cover, from writing there. */
export function keepShare(r: WebGPURenderer): void {
  const pipes = (r.backend as unknown as { pipelineUtils: Pipes }).pipelineUtils, make = pipes.createRenderPipeline.bind(pipes), mask = pipes._getColorWriteMask.bind(pipes); let leaf = false;
  pipes._getColorWriteMask = (m) => (leaf ? mask(m) & 7 : mask(m));
  pipes.createRenderPipeline = (d, promises) => {
    const m = d.material, was = { blending: m.blending, blendSrc: m.blendSrc, blendDst: m.blendDst, blendSrcAlpha: m.blendSrcAlpha, blendDstAlpha: m.blendDstAlpha }, scene = d.context.depth && d.context.textures?.[0]?.type === HalfFloatType;
    const with_ = (src: Material['blendSrc'], dst: Material['blendDst'], keep: Material['blendDst']) => Object.assign(m, { blending: CustomBlending, blendSrc: src, blendDst: dst, blendSrcAlpha: ZeroFactor, blendDstAlpha: keep });
    if (scene && m.transparent && !m.premultipliedAlpha) { if (m.blending === NormalBlending) with_(SrcAlphaFactor, OneMinusSrcAlphaFactor, OneMinusSrcAlphaFactor); else if (m.blending === ADDITIVE) with_(SrcAlphaFactor, OneFactor, OneMinusSrcAlphaFactor); }
    else if (scene && !m.transparent && m.alphaToCoverage) { if (moves(d.object)) with_(OneFactor, ZeroFactor, ZeroFactor); else leaf = true; }
    // The description of a pipeline is read before this returns.
    try { make(d, promises); } finally { Object.assign(m, was); leaf = false; }
  };
}
