import { DataTexture, DepthTexture, FloatType, HalfFloatType, LinearFilter, Matrix4, NearestFilter, NoBlending, NormalBlending, RedFormat, RGBAFormat, UnsignedByteType, Vector2, Vector3, Vector4, type Object3D, type PerspectiveCamera, type Scene } from 'three';
import { BlendMode, NodeMaterial, QuadMesh, RenderTarget, type WebGPURenderer } from 'three/webgpu';
import { mrt, uniform as objectUniform } from 'three/tsl';
import { type Node, Fn, If, Loop, abs, clamp, cos, cross, dot, exp, float, fract, interleavedGradientNoise, ivec2, length, log2, mat3, max, min, mix, normalize, pow, saturate, screenCoordinate, select, sin, smoothstep, sqrt, step, texture, textureLoad, uniform, uv, vec2, vec3, vec4 } from './tsl';
import { GLARE, LIT, UNLIT, type NightLight } from '../lamps';

const LEVELS = 5;

/** Film response after Troy Sobotka's AgX, printed with a little more contrast. Out comes a colour ready for the screen. */
const film = Fn(([light]: Node[]) => {
  const into = mat3(vec3(0.842479062253094, 0.0423282422610123, 0.0423756549057051), vec3(0.0784335999999992, 0.878468636469772, 0.0784336), vec3(0.0792237451477643, 0.0791661274605434, 0.879142973793104));
  const back = mat3(vec3(1.19687900512017, -0.0528968517574562, -0.0529716355144438), vec3(-0.0980208811401368, 1.15190312990417, -0.0980434501171241), vec3(-0.0990297440797205, -0.0989611768448433, 1.15107367264116));
  const c = clamp(log2(max(into.mul(light), 1e-6)).add(12.47393).div(16.5), 0, 1).toVar(), x2 = c.mul(c).toVar(), x4 = x2.mul(x2).toVar();
  const s = x4.mul(x2).mul(15.5).sub(x4.mul(c).mul(40.14)).add(x4.mul(31.96)).sub(x2.mul(c).mul(6.868)).add(x2.mul(0.4298)).add(c.mul(0.1191)).sub(0.00232).toVar();
  s.assign(pow(max(s, 0), vec3(1.3)).mul(1.04));
  const l = dot(s, vec3(0.2126, 0.7152, 0.0722)).toVar();
  s.assign(max(vec3(0), l.add(s.sub(l).mul(mix(1.12, 1.0, smoothstep(0.6, 0.95, l))))));
  s.mulAssign(mix(vec3(0.985, 1.0, 1.02), vec3(1.012, 1.0, 0.985), smoothstep(0.08, 0.7, l)));
  return back.mul(s);
});

/**
 * Everything between the scene and the screen. The scene is drawn in high dynamic range. Its depth gives the soft shading where
 * surfaces meet and the short shadows under small things, which the next frame's surfaces read as they are lit, so that shade
 * takes away skylight and a shadow takes away sunlight. After that come glow, focus, the film response and a touch of sharpening.
 */
export class Film {
  private readonly scene: RenderTarget; private readonly flat: RenderTarget; private readonly rawShade: RenderTarget; private readonly shade: RenderTarget; private readonly graded: RenderTarget; private readonly soft: RenderTarget;
  private readonly glow: RenderTarget[] = []; private readonly glowUp: RenderTarget[] = [];
  /** Where the lens is focused in metres, and how wide the blur behind that grows as a share of the picture's height. */
  readonly lens = new Vector2(10, 0);
  readonly size = new Vector2(1, 1);
  readonly exposure = uniform(1.1);
  /** The floodlights' picture, for a night course. */
  private readonly lamps = texture(new DataTexture(new Uint8Array([255, 0, 0, 0]), 1, 1));
  private readonly lamp = { on: uniform(0), area: uniform(new Vector4()), world: uniform(new Matrix4()) };
  private nightMap: DataTexture | null = null;
  night(light: NightLight): void { this.nightMap = light.map; this.lamps.value = light.map; this.lamp.on.value = 1; this.lamp.area.value.copy(light.area); }
  private readonly quad = new QuadMesh(undefined as never); private readonly jobs: Record<'flat' | 'occlude' | 'smooth' | 'blur' | 'grade' | 'finish', NodeMaterial>; private readonly downs: NodeMaterial[] = []; private readonly ups: NodeMaterial[] = [];
  private readonly u = { unproject: uniform(new Matrix4()), project: uniform(new Matrix4()), sunView: uniform(new Vector3()), clip: uniform(new Vector2()), lens: uniform(this.lens), aspect: uniform(1), sunAt: uniform(new Vector3()), time: uniform(0), double: uniform(0), steps: uniform(8), sharp: uniform(1) };
  /** The view the shade was made for, to find each point again a frame later. */
  private readonly before = uniform(new Matrix4()); private readonly shadeOn = uniform(0);
  private previousScene: Scene | null = null;
  private readonly actors = new WeakSet<Object3D>();
  private readonly actor = objectUniform(0).onObjectUpdate(({ object }) => {
    for (let o: Object3D | null = object; o; o = o.parent) if (this.actors.has(o)) return 1;
    return 0;
  });
  private readonly sceneOutputs = mrt({
    // Only surfaces that write depth can replace the label for a sample.
    actorMask: Fn((builder: { material: NodeMaterial }) => builder.material.depthWrite ? vec4(this.actor, 0, 0, 1) : vec4(0))(),
  }).setBlendMode('actorMask', new BlendMode(NormalBlending)).setClearColor('actorMask', 0x000000);

  trackActor(root: Object3D): void { this.actors.add(root); }

  constructor(private readonly renderer: WebGPURenderer, samples: number, steps: number) {
    const target = (o: object = {}) => new RenderTarget(1, 1, { type: HalfFloatType, format: RGBAFormat, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter, ...o });
    this.scene = target({ count: 2, depthBuffer: true, samples, depthTexture: new DepthTexture(1, 1, FloatType) }); const depth = this.scene.depthTexture!; depth.minFilter = depth.magFilter = NearestFilter;
    this.scene.texture.name = 'output';
    const mask = this.scene.textures[1];
    mask.name = 'actorMask'; mask.type = UnsignedByteType;
    // The fragment output needs alpha for blending, but the mask itself uses one byte per sample.
    Object.assign(mask, { internalFormat: 'r8unorm' satisfies GPUTextureFormat });
    this.flat = target({ type: FloatType, format: RedFormat, minFilter: NearestFilter, magFilter: NearestFilter }); this.rawShade = target(); this.shade = target({ minFilter: NearestFilter, magFilter: NearestFilter }); this.graded = target(); this.soft = target();
    for (let i = 0; i < LEVELS; i++) { this.glow.push(target()); this.glowUp.push(target()); }
    this.occlusion = steps;
    const u = this.u, pass = (fragment: Node): NodeMaterial => { const m = new NodeMaterial(); m.fragmentNode = fragment; m.depthTest = m.depthWrite = false; m.blending = NoBlending; m.fog = false; return m; };

    // Distance ahead of the eye, at half size. A negative value tags a footprint with any actor coverage.
    const distanceOf = (raw: Node): Node => u.clip.y.div(max(raw.add(u.clip.x), 1e-9));
    const flat = pass(Fn(() => {
      const at = ivec2(screenCoordinate.xy.floor().mul(2)).toVar(), last = ivec2(this.full).sub(1);
      const covered = (x: number, y: number): Node => textureLoad(mask, min(at.add(ivec2(x, y)), last)).r.greaterThan(0);
      const actor = covered(0, 0).or(covered(1, 0)).or(covered(0, 1)).or(covered(1, 1));
      const z = min(distanceOf(textureLoad(depth, at).r), 6e4);
      return vec4(select(actor, z.negate(), z), 0, 0, 1);
    })());
    const flatAt = (at: Node): Node => texture(this.flat.texture, clamp(at, 0.001, 0.999)).level(0).r;
    // A point in front of the eye, from where it is in the picture and how far off.
    const point = (at: Node, z: Node): Node => { const q = u.unproject.mul(vec4(at.x.mul(2).sub(1), float(1).sub(at.y.mul(2)), 0.5, 1)); const d = q.xyz.div(q.w); return d.mul(z.div(d.z.negate())); };
    const where = (p: Node): Node => { const q = u.project.mul(vec4(p, 1)); return vec2(q.x.div(q.w).mul(0.5).add(0.5), float(0.5).sub(q.y.div(q.w).mul(0.5))); };

    const occlude = pass(Fn(() => {
      const here = uv(), z = flatAt(here).toVar(), out = vec4(1, 1, abs(z), step(0, z)).toVar();
      If(z.greaterThan(0.08).and(z.lessThan(220)), () => {
        const px = vec2(1).div(vec2(this.pixels)).toVar(), p = point(here, z).toVar();
        const tangent = (offset: Node): Node => {
          const a = here.add(offset), b = here.sub(offset);
          const za = flatAt(a).toVar(), zb = flatAt(b).toVar();
          // Ignore actors when estimating the normal. If neither neighbour is static, use the centre depth.
          const useB = zb.greaterThan(0).and(za.lessThan(0).or(abs(zb.sub(z)).lessThanEqual(abs(za.sub(z))))).toVar();
          const depth = select(useB, zb, select(za.greaterThan(0), za, z));
          const side = point(select(useB, b, a), depth).sub(p).toVar();
          return select(useB, side.negate(), side);
        };
        const n = normalize(cross(tangent(vec2(px.x, 0)), tangent(vec2(0, px.y.negate())))).toVar();
        const spin = interleavedGradientNoise(screenCoordinate.xy).mul(6.2832).toVar(), sum = float(0).toVar(), reach = z.mul(0.03).add(0.35).toVar();
        const wide = clamp(reach.mul(u.project.element(1).y).mul(0.5).div(z), px.y.mul(3), 0.16).toVar();
        Loop({ start: 0, end: u.steps.toInt(), type: 'int' }, ({ i }: { i: Node }) => {
          const k = float(i).add(0.5).div(u.steps), a = float(i).mul(2.39996).add(spin), at = here.add(vec2(cos(a).div(u.aspect), sin(a)).mul(wide).mul(k.mul(k).mul(0.8).add(k.mul(0.2)))).toVar();
          const sampled = flatAt(at).toVar();
          If(sampled.greaterThan(0), () => {
            const v = point(at, sampled).sub(p).toVar(), d = length(v).toVar();
            sum.addAssign(max(0, dot(v, n).div(max(d, 0.01)).sub(z.mul(0.0004).add(0.06))).mul(float(1).sub(smoothstep(reach.mul(0.5), reach.mul(1.4), d))));
          });
        });
        out.x.assign(mix(saturate(float(1).sub(sum.mul(2.3).div(u.steps))), 1, smoothstep(120, 220, z)));
        // A short walk toward the sun finds what the shadow maps are too coarse for: the ball, blades, the lip of a bunker.
        const far = z.mul(0.035).add(0.06).min(1.4).toVar(), hit = float(0).toVar(), dither = interleavedGradientNoise(screenCoordinate.yx.add(17)).toVar();
        Loop(7, ({ i }: { i: Node }) => {
          const q = p.add(n.mul(z.mul(0.0015))).add(u.sunView.mul(far.mul(float(i).add(dither).add(0.15).div(7)))).toVar();
          const sampled = flatAt(where(q)).toVar(), behind = q.z.negate().sub(sampled).toVar();
          If(sampled.greaterThan(0).and(behind.greaterThan(z.mul(0.0012).add(0.002))).and(behind.lessThan(far.mul(0.6).add(0.03))), () => { hit.assign(max(hit, float(1).sub(float(i).div(9)))); });
        });
        out.y.assign(float(1).sub(hit.mul(float(1).sub(smoothstep(30, 70, z)))));
      });
      return out;
    })());
    // Nearest neighbours of the same distance share their noise out between them.
    const smooth = pass(Fn(() => {
      const here = uv(), px = vec2(1).div(vec2(this.pixels)), mid = textureLoad(this.rawShade.texture, ivec2(screenCoordinate.xy)).toVar(), sum = vec2(0).toVar(), total = float(0).toVar();
      Loop({ start: -2, end: 1, type: 'int', condition: '<=', name: 'x' }, { start: -2, end: 1, type: 'int', condition: '<=', name: 'y' }, ({ x, y }: { x: Node; y: Node }) => {
        const s = texture(this.rawShade.texture, here.add(vec2(float(x).add(0.5), float(y).add(0.5)).mul(px))).level(0).toVar();
        const w = max(float(1).sub(abs(s.z.sub(mid.z)).div(mid.z.mul(0.04).add(0.03))), 0.001).mul(step(0.999, s.a));
        sum.addAssign(s.xy.mul(w)); total.addAssign(w);
      });
      return vec4(select(total.greaterThan(0), sum.div(max(total, 0.001)), vec2(1)), mid.z, mid.a);
    })());

    let from: Node = this.scene.texture;
    this.glow.forEach((g, i) => {
      const map = from, first = i === 0, px = uniform(new Vector2()).onRenderUpdate(() => PIXEL.set(1 / map.image.width, 1 / map.image.height));
      this.downs.push(pass(Fn(() => {
        const tap = (x: number, y: number): Node => { const c = clamp(texture(map, uv().add(vec2(x, y).mul(px))).rgb, 0, 24); return first ? c.div(max(c.r, max(c.g, c.b)).add(1)) : c; };
        const c = tap(0, 0).mul(0.25).add(tap(-1, 1).add(tap(1, 1)).add(tap(-1, -1)).add(tap(1, -1)).mul(0.125)).add(tap(-2, 0).add(tap(2, 0)).add(tap(0, 2)).add(tap(0, -2)).mul(0.0625)).toVar();
        if (first) { c.divAssign(max(0.05, float(1).sub(max(c.r, max(c.g, c.b))))); c.mulAssign(smoothstep(1.4, 5, max(c.r, max(c.g, c.b)))); }
        return vec4(c, 1);
      })()));
      from = g.texture;
    });
    for (let i = LEVELS - 2; i >= 0; i--) {
      const small = i === LEVELS - 2 ? this.glow[i + 1] : this.glowUp[i + 1], same = this.glow[i], px = uniform(new Vector2()).onRenderUpdate(() => PIXEL.set(1 / small.width, 1 / small.height));
      this.ups[i] = pass(Fn(() => {
        const t = (x: number, y: number): Node => texture(small.texture, uv().add(vec2(x, y).mul(px))).rgb;
        return vec4(texture(same.texture, uv()).rgb.add(t(0.5, 0.5).add(t(-0.5, 0.5)).add(t(0.5, -0.5)).add(t(-0.5, -0.5)).mul(0.22)), 1);
      })());
    }

    // How far out of focus a distance is, 0 to 1. Only what lies behind the subject softens.
    const blurry = (at: Node): Node => saturate(abs(flatAt(at)).sub(u.lens.x).div(u.lens.x.mul(1.5).add(4)));
    const blur = pass(Fn(() => {
      const here = blurry(uv()).toVar(), spin = interleavedGradientNoise(screenCoordinate.xy).mul(6.2832).toVar(), sum = vec4(0, 0, 0, 0.001).toVar();
      Loop(26, ({ i }: { i: Node }) => {
        const r = sqrt(float(i).add(0.5).div(26)), a = float(i).mul(2.39996).add(spin), at = uv().add(vec2(cos(a).div(u.aspect), sin(a)).mul(r).mul(u.lens.y).mul(here)).toVar();
        const c = clamp(texture(this.scene.texture, at).level(0).rgb, 0, 9).toVar(), w = smoothstep(0, 0.25, blurry(at)).mul(dot(c, vec3(0.2)).add(1));
        sum.addAssign(vec4(c.mul(w), w));
      });
      return vec4(sum.rgb.div(sum.a), smoothstep(0.02, 0.3, here));
    })());

    const grade = pass(Fn(() => {
      const at = uv(), c = clamp(texture(this.scene.texture, at).rgb, 0, 60).toVar();
      const raw = float(1).toVar(), sky = raw.lessThanEqual(0.0000003); If(this.lamp.on.greaterThan(0.5), () => { raw.assign(textureLoad(depth, ivec2(screenCoordinate.xy)).r); });
      // At night the lens leaves the sky sharp: what it spreads there from the trees has not been dimmed yet, and would ring them with light.
      If(u.lens.y.greaterThan(0).and(this.lamp.on.lessThan(0.5).or(sky.not())), () => { const b = texture(this.soft.texture, at); c.assign(mix(c, b.rgb, b.a)); });
      // Floodlit night: each point gets the light that reaches its spot on the ground. The sky and the lamps themselves are left alone.
      If(this.lamp.on.greaterThan(0.5), () => {
        If(sky.not().and(max(c.r, max(c.g, c.b)).lessThan(GLARE)), () => {
          const spot = this.lamp.world.mul(vec4(point(at, distanceOf(raw)), 1)).xz;
          const lit = this.lamps.sample(spot.sub(this.lamp.area.xy).mul(this.lamp.area.zw)).level(0).r;
          c.mulAssign(mix(vec3(...UNLIT), vec3(...LIT), lit));
        });
      });
      c.addAssign(texture(this.glowUp[0].texture, at).rgb.mul(0.045));
      const d = at.sub(u.sunAt.xy).mul(vec2(u.aspect, 1)); c.addAssign(vec3(1, 0.9, 0.77).mul(u.sunAt.z).mul(0.05).mul(exp(dot(d, d).mul(-2.4))));
      const q = at.sub(0.5); c.mulAssign(float(1).sub(dot(q, q).mul(0.2)));
      return vec4(saturate(film(c.mul(this.exposure))), 1);
    })());

    const finish = pass(Fn(() => {
      const at = uv(), px = vec2(1).div(vec2(this.full)), t = (x: number, y: number): Node => texture(this.graded.texture, at.add(vec2(x, y).mul(px))).rgb;
      const c = t(0, 0).toVar(), n = t(0, -1).toVar(), s = t(0, 1).toVar(), e = t(1, 0).toVar(), w = t(-1, 0).toVar();
      const lo = min(c, min(min(n, s), min(e, w))), hi = max(c, max(max(n, s), max(e, w)));
      // Sharpen by as much as the local contrast leaves room for, so edges never ring.
      const room = sqrt(saturate(min(lo, float(1).sub(hi)).div(max(hi, 1e-3)))).mul(-0.1).mul(u.sharp).toVar();
      c.assign(saturate(c.add(n.add(s).add(e).add(w).mul(room)).div(room.mul(4).add(1))));
      // After one too many there are two of everything.
      If(u.double.greaterThan(0), () => {
        const o = vec2(0.028, sin(u.time.mul(0.02)).mul(0.006)).mul(u.double);
        c.assign(mix(c, texture(this.graded.texture, at.add(o)).level(0).rgb.add(texture(this.graded.texture, at.sub(o.mul(0.6))).level(0).rgb).mul(0.5), min(0.62, u.double)));
      });
      return vec4(c.add(fract(sin(dot(screenCoordinate.xy.add(u.time), vec2(12.9898, 78.233))).mul(43758.5453)).sub(0.5).mul(0.006)), 1);
    })());
    this.jobs = { flat, occlude, smooth, blur, grade, finish };
  }
  private readonly pixels = uniform(new Vector2(1, 1)); private readonly full = uniform(new Vector2(1, 1));

  /** Soft shade and short shadows at a point of the scene, from the frame before: x for skylight, y for sunlight. Anything that was hidden then is left alone. */
  shadeAt(world: Node): Node {
    return Fn(() => {
      const out = vec2(1).toVar();
      // Actors are lit by the current frame's shadow maps. Their world positions cannot reproject a previous pose.
      If(this.shadeOn.greaterThan(0.5).and(this.actor.lessThan(0.5)), () => {
        const q = this.before.mul(vec4(world, 1)).toVar(), at = vec2(q.x.div(q.w).mul(0.5).add(0.5), float(0.5).sub(q.y.div(q.w).mul(0.5))).toVar();
        const s = texture(this.shade.texture, at).level(0).toVar(), z = q.w, seen = step(abs(at.x.sub(0.5)), 0.5).mul(step(abs(at.y.sub(0.5)), 0.5)).mul(step(0, z)).mul(float(1).sub(smoothstep(0.05, 0.12, abs(s.z.sub(z)).div(z.add(0.4)))));
        out.assign(mix(vec2(1), s.xy, seen.mul(s.a)));
      });
      return out;
    })();
  }

  set double(k: number) { this.u.double.value = k; }
  private steps = 0;
  /** Samples of soft shading a pixel; 0 leaves it out. */
  set occlusion(n: number) { this.steps = n; this.u.steps.value = Math.max(1, n); if (!n) this.shadeOn.value = 0; }
  /** Uses the same colour and actor outputs for drawing and shader preparation. */
  withSceneTarget<T>(draw: () => T): T {
    const r = this.renderer, target = r.getRenderTarget(), outputs = r.getMRT();
    const face = r.getActiveCubeFace(), level = r.getActiveMipmapLevel();
    r.setRenderTarget(this.scene); r.setMRT(this.sceneOutputs);
    try { return draw(); } finally { r.setMRT(outputs); r.setRenderTarget(target, face, level); }
  }

  resize(width: number, height: number): void {
    const w = Math.max(16, Math.round(width)), h = Math.max(16, Math.round(height)); if (this.size.x === w && this.size.y === h) return;
    this.shadeOn.value = 0;
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
    this.size.set(w, h); this.full.value.set(w, h); this.pixels.value.set(hw, hh); this.scene.setSize(w, h); this.graded.setSize(w, h);
    for (const t of [this.flat, this.rawShade, this.shade, this.soft]) t.setSize(hw, hh);
    this.glow.forEach((g, i) => { for (const t of [g, this.glowUp[i]]) t.setSize(Math.max(4, w >> (i + 2)), Math.max(4, h >> (i + 2))); });
  }

  private draw(m: NodeMaterial, to: RenderTarget | null): void { this.quad.material = m; this.renderer.setRenderTarget(to); this.quad.render(this.renderer); }

  /** Leaves out everything after the scene but the film itself, to see what it costs. */
  plain = false;

  /** How much of the sun gets through to dazzle the lens. */
  glare = 1;
  render(scene: Scene, camera: PerspectiveCamera, sun: Vector3, time: number): void {
    const u = this.u, j = this.jobs;
    if (this.plain || this.previousScene !== scene) this.shadeOn.value = 0;
    this.withSceneTarget(() => this.renderer.render(scene, camera));
    const e = camera.projectionMatrix.elements;
    // Distance is k / (z + j) for the projection three makes.
    u.clip.value.set(e[10], e[14]); u.unproject.value.copy(camera.projectionMatrixInverse); u.project.value.copy(camera.projectionMatrix); u.aspect.value = this.size.x / this.size.y; u.time.value = (time * 60) % 97; u.sunView.value.copy(sun).transformDirection(camera.matrixWorldInverse);
    if (this.plain) { this.draw(j.grade, null); return; }
    const lens = this.lens.y > 0;
    if (this.steps || lens) this.draw(j.flat, this.flat);
    if (this.steps) { this.draw(j.occlude, this.rawShade); this.draw(j.smooth, this.shade); this.before.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.previousScene = scene; this.shadeOn.value = 1; }
    this.downs.forEach((m, i) => this.draw(m, this.glow[i])); for (let i = LEVELS - 2; i >= 0; i--) this.draw(this.ups[i], this.glowUp[i]);
    if (lens) this.draw(j.blur, this.soft);
    const at = SCRATCH.copy(sun).multiplyScalar(1000).add(camera.position), facing = sun.dot(camera.getWorldDirection(AHEAD)); at.project(camera); u.sunAt.value.set(at.x * 0.5 + 0.5, 0.5 - at.y * 0.5, this.nightMap ? 0 : Math.max(0, facing) * this.glare); this.lamp.world.value.copy(camera.matrixWorld);
    this.draw(j.grade, this.graded); this.draw(j.finish, null);
  }
  /** Whether the sky or the ground of the last picture came out black. Both are looked at along one line across it. */
  async dark(): Promise<boolean> {
    const { x: w, y: h } = this.size, lit = async (y: number): Promise<boolean> => {
      const p = await this.renderer.readRenderTargetPixelsAsync(this.graded, 0, Math.floor(h * y), w, 1); let n = 0; for (let i = 0; i < w * 4; i++) if (i % 4 < 3 && p[i]) n++; return n > w * 0.1;
    };
    return !(await lit(0.15) && await lit(0.85));
  }
  dispose(): void { this.nightMap?.dispose(); for (const t of [this.scene, this.flat, this.rawShade, this.shade, this.graded, this.soft, ...this.glow, ...this.glowUp]) t.dispose(); }
}
const SCRATCH = new Vector3(), AHEAD = new Vector3(), PIXEL = new Vector2();
