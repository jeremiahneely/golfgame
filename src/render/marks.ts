import {
  CustomBlending, DynamicDrawUsage, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, BufferAttribute, LinearFilter, Mesh, OneFactor, RGBAFormat,
  OrthographicCamera, Scene, ShaderMaterial, Vector4, WebGLRenderTarget, type IUniform,
} from 'three';
import { SHAPE, type Mark, type Wear } from '../course/wear';
import type { Painter } from './view';

/** Two square windows on the ground, side by side in one texture: a sharp one by the player's feet and a wide one round it. */
const NEAR = 11, FAR = 72, MOST = 7000;

/** Reads the marks at a spot: height in centimetres, bare earth, pressed flat, old scar. */
export const MARKS_GLSL = /* glsl */`
uniform sampler2D uMarks; uniform vec4 uMarksAt;
vec4 marksAt(vec2 p) {
  vec2 n = (p - uMarksAt.xy) / ${NEAR.toFixed(1)}, f = (p - uMarksAt.zw) / ${FAR.toFixed(1)};
  float close = smoothstep(0.495, 0.42, max(abs(n.x), abs(n.y)));
  float wide = max(abs(f.x), abs(f.y));
  if (wide > 0.495) return vec4(0.0);
  vec4 b = textureLod(uMarks, vec2(f.x * 0.5 + 0.75, f.y + 0.5), 0.0) * smoothstep(0.495, 0.4, wide);
  return close > 0.0 ? mix(b, textureLod(uMarks, vec2(n.x * 0.5 + 0.25, n.y + 0.5), 0.0), close) : b;
}
// Rise over run of the marked ground, from its height half a finger's width either side.
vec2 marksTilt(vec2 p, float e) {
  return vec2(marksAt(p + vec2(e, 0.0)).r - marksAt(p - vec2(e, 0.0)).r, marksAt(p + vec2(0.0, e)).r - marksAt(p - vec2(0.0, e)).r) * 0.01 / (2.0 * e);
}`;

/** Draws divots, craters, footprints and wheel tracks from above into a texture that the ground and the grass read. */
export class Marks {
  readonly uniforms: Record<string, IUniform>;
  protected readonly target: WebGLRenderTarget;
  protected readonly scene = new Scene();
  protected readonly camera = new OrthographicCamera();
  protected readonly geometry = new InstancedBufferGeometry();
  protected readonly place: InstancedBufferAttribute; protected readonly size: InstancedBufferAttribute; protected readonly tone: InstancedBufferAttribute;
  protected readonly window = { value: new Vector4() };
  protected version = -1;
  protected readonly seen: Mark[] = [];

  constructor(protected readonly wear: Wear, protected readonly pixels: number) {
    this.target = new WebGLRenderTarget(pixels * 2, pixels, { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
    this.uniforms = { uMarks: { value: this.target.texture }, uMarksAt: { value: new Vector4(1e6, 1e6, 1e6, 1e6) } };
    const g = this.geometry; g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const attribute = (name: string) => { const a = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4); a.setUsage(DynamicDrawUsage); g.setAttribute(name, a); return a; };
    this.place = attribute('aPlace'); this.size = attribute('aSize'); this.tone = attribute('aTone');
    const mesh = new Mesh(g, new ShaderMaterial({
      uniforms: { uWindow: this.window }, depthTest: false, depthWrite: false, transparent: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneFactor,
      vertexShader: /* glsl */`
attribute vec4 aPlace, aSize, aTone; uniform vec4 uWindow; varying vec2 vAt; varying vec4 vSize, vTone; varying float vShape;
void main() {
  // Room round the shape for the lip it throws up.
  vec2 room = vec2(1.0) + vec2(0.035, 0.035) / aSize.xy + 0.9, at = position.xy * room;
  if (aPlace.w > 3.5) at.x = position.x;
  vec2 m = at * aSize.xy, w = aPlace.xy + vec2(m.x * cos(aPlace.z) - m.y * sin(aPlace.z), m.x * sin(aPlace.z) + m.y * cos(aPlace.z));
  vAt = at; vSize = aSize; vTone = aTone; vShape = aPlace.w;
  gl_Position = vec4((w - uWindow.xy) * uWindow.z * 2.0, 0.0, 1.0);
}`,
      fragmentShader: /* glsl */`
varying vec2 vAt; varying vec4 vSize, vTone; varying float vShape;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7)) + vSize.w * 91.7) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float bell(float x, float w) { return exp(-x * x / (w * w)); }
void main() {
  vec2 q = vAt, m = q * vSize.xy; int shape = int(vShape + 0.5);
  float cm = vSize.z * 100.0, inside, height;
  if (shape == 0) {
    // Cut clean where the club entered, ragged down the sides and torn at the far end.
    float rag = (noise(m * 90.0) - 0.5) * 0.34 + (noise(m * 260.0) - 0.5) * 0.16, r = pow(pow(abs(q.x), 2.6) + pow(abs(q.y), 2.4), 0.4) + rag * (0.6 + 0.6 * smoothstep(-0.6, 1.0, q.x));
    inside = 1.0 - smoothstep(0.86, 1.02, r);
    height = -cm * inside * (0.7 + 0.5 * noise(m * 130.0)) * smoothstep(-1.05, -0.2, q.x) + cm * 0.4 * bell(r - 1.12, 0.16) * smoothstep(0.1, 1.0, q.x);
  } else if (shape == 1) {
    float r = length(q) + (noise(m * 160.0) - 0.5) * 0.25; inside = 1.0 - smoothstep(0.55, 1.05, r);
    height = -cm * bell(r, 0.62) + cm * 0.55 * bell(r - 1.15, 0.26) * (0.55 + 0.6 * smoothstep(-1.0, 1.0, q.x));
  } else if (shape == 2) {
    float r = length(q) + (noise(m * 38.0) - 0.5) * 0.4; inside = 1.0 - smoothstep(0.6, 1.5, r);
    height = -cm * bell(r, 0.62) + cm * 0.42 * bell(r - 1.1, 0.3) + (noise(m * 120.0) - 0.5) * cm * 0.3 * bell(r - 1.0, 0.5);
  } else if (shape == 3) {
    // A shoe: ball of the foot, waist and heel.
    float waist = 1.0 - 0.32 * bell(q.x + 0.28, 0.3) - 0.12 * smoothstep(0.0, -1.0, q.x), r = max(pow(abs(q.x), 3.0) + pow(abs(q.y / waist), 2.2), 0.0);
    inside = 1.0 - smoothstep(0.8, 1.06, r); vec2 c = fract(m / 0.024) - 0.5;
    height = -cm * inside * (0.85 + 0.3 * smoothstep(0.3, 0.1, length(c))) + cm * 0.35 * bell(r - 1.35, 0.35);
  } else {
    // Short lengths laid end over end; each fades out as the next takes over.
    float t = abs(q.y) + (noise(m * 60.0) - 0.5) * 0.12, run = 1.0 - abs(q.x); inside = (1.0 - smoothstep(0.75, 1.15, t)) * run;
    float bars = smoothstep(-0.2, 0.2, sin(m.x * 150.0 + abs(m.y) * 95.0 + vSize.w * 6.2831853)) * smoothstep(0.95, 0.7, t) * run;
    height = cm * (-inside + 0.45 * bell(t - 1.3, 0.28) * run) + min(cm, 0.7) * 0.35 * bars;
    inside *= 0.72 + 0.5 * noise(m * 21.0);
  }
  gl_FragColor = vec4(height, vTone.x * inside, vTone.y * inside, vTone.z * inside * (0.75 + 0.5 * noise(m * 140.0)));
}`,
    }));
    mesh.frustumCulled = false; this.scene.add(mesh);
  }

  /** Follows the eye, drawing again only when it has moved on or something has been marked. */
  update(r: Painter, x: number, z: number, aheadX: number, aheadZ: number): void {
    const at = this.uniforms.uMarksAt.value as Vector4, nx = x + aheadX * NEAR * 0.3, nz = z + aheadZ * NEAR * 0.3, fx = x + aheadX * FAR * 0.3, fz = z + aheadZ * FAR * 0.3;
    const near = Math.max(Math.abs(nx - at.x), Math.abs(nz - at.y)) > 1, far = Math.max(Math.abs(fx - at.z), Math.abs(fz - at.w)) > 7, changed = this.version !== this.wear.version;
    if (!near && !far && !changed) return;
    this.version = this.wear.version;
    // Whole pixels, so standing marks do not shimmer as the windows slide.
    const snap = (v: number, span: number) => { const k = span / this.pixels; return Math.round(v / k) * k; };
    if (near) { at.x = snap(nx, NEAR); at.y = snap(nz, NEAR); } if (far) { at.z = snap(fx, FAR); at.w = snap(fz, FAR); }
    const target = r.getRenderTarget(), clear = r.autoClear, alpha = r.getClearAlpha(); r.autoClear = false; r.setClearAlpha(0);
    r.setRenderTarget(this.target);
    if (near || changed) this.draw(r, at.x, at.y, NEAR, 0); if (far || changed) this.draw(r, at.z, at.w, FAR, this.pixels);
    this.target.scissorTest = false; r.setRenderTarget(target); r.autoClear = clear; r.setClearAlpha(alpha);
  }

  /** Sets out the marks in one window. */
  protected fill(x: number, z: number, span: number): void {
    this.seen.length = 0; const all = this.wear.near(x, z, span / 2 + 0.5, this.seen), n = Math.min(all.length, MOST), small = (span / this.pixels) * 0.5, { place, size, tone } = this;
    for (let i = 0; i < n; i++) {
      // Newest first when there are too many. Marks finer than the wide window's pixels are widened and lightened to match.
      const m = all[all.length - n + i], long = Math.max(m.long, small), wide = Math.max(m.wide, small), thin = (m.long * m.wide) / (long * wide);
      place.setXYZW(i, m.x, m.z, m.angle, SHAPE[m.shape]); size.setXYZW(i, long, wide, m.deep * thin, m.seed); tone.setXYZW(i, m.bare * thin, m.press * thin, m.scar * thin, 0);
    }
    for (const a of [place, size, tone]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
    this.geometry.instanceCount = n; this.window.value.set(x, z, 1 / span, 0);
  }
  protected draw(r: Painter, x: number, z: number, span: number, left: number): void {
    this.fill(x, z, span);
    const t = this.target; t.viewport.set(left, 0, this.pixels, this.pixels); t.scissor.set(left, 0, this.pixels, this.pixels); t.scissorTest = true;
    r.setRenderTarget(t); r.clear(true, false, false); r.render(this.scene, this.camera);
  }
  dispose(): void { this.target.dispose(); this.geometry.dispose(); }
}
