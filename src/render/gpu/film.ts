import { DataTexture, DepthTexture, FloatType, HalfFloatType, LinearFilter, Matrix4, NearestFilter, NoBlending, RedFormat, RGBAFormat, Vector2, Vector3, Vector4, type Object3D, type PerspectiveCamera, type Scene } from 'three';
import { NodeMaterial, QuadMesh, RenderTarget, type WebGPURenderer } from 'three/webgpu';
import { type Node, Fn, If, Loop, abs, clamp, cos, cross, dot, exp, float, floor, fract, interleavedGradientNoise, ivec2, length, log2, mat3, max, min, mix, normalize, pow, saturate, screenCoordinate, select, sin, smoothstep, sqrt, step, texture, textureLoad, uniform, uv, vec2, vec3, vec4 } from './tsl';
import { GROUND } from './sunlight';
import { moves, rest, step as stepAside } from './steady';
import { Rush } from '../rush';
import type { Air } from '../sun';
import { live } from './material';
import { GLARE, LIT, UNLIT, type NightLight } from '../lamps';

const LEVELS = 5;
/** How much of the way to the sun is left after each look along a shaft of light. */
const SHARE = 0.74;

/** Film response after Troy Sobotka's AgX, printed with a little more contrast. Out comes a colour ready for the screen. */
const film = Fn(([light, mood]: Node[]) => {
  const into = mat3(vec3(0.842479062253094, 0.0423282422610123, 0.0423756549057051), vec3(0.0784335999999992, 0.878468636469772, 0.0784336), vec3(0.0792237451477643, 0.0791661274605434, 0.879142973793104));
  const back = mat3(vec3(1.19687900512017, -0.0528968517574562, -0.0529716355144438), vec3(-0.0980208811401368, 1.15190312990417, -0.0980434501171241), vec3(-0.0990297440797205, -0.0989611768448433, 1.15107367264116));
  const c = clamp(log2(max(into.mul(light), 1e-6)).add(12.47393).div(16.5), 0, 1).toVar(), x2 = c.mul(c).toVar(), x4 = x2.mul(x2).toVar();
  const s = x4.mul(x2).mul(15.5).sub(x4.mul(c).mul(40.14)).add(x4.mul(31.96)).sub(x2.mul(c).mul(6.868)).add(x2.mul(0.4298)).add(c.mul(0.1191)).sub(0.00232).toVar();
  s.assign(pow(max(s, 0), vec3(1.3)).mul(1.04));
  const l = dot(s, vec3(0.2126, 0.7152, 0.0722)).toVar();
  s.assign(max(vec3(0), l.add(s.sub(l).mul(mix(1.12, 1.0, smoothstep(0.6, 0.95, l))))));
  s.mulAssign(mix(vec3(0.985, 1.0, 1.02), vec3(1.012, 1.0, 0.985), smoothstep(0.08, 0.7, l)));
  // The print: teal in the shade and warm in the light, more of both as the sun goes down, turf a little less green, and more depth between. The same as in post.ts.
  const lum = dot(s, vec3(0.2126, 0.7152, 0.0722)).toVar(), green = saturate(s.g.sub(max(s.r, s.b)).mul(3)), p = mix(s, mix(vec3(lum), s.mul(vec3(1.1, 0.97, 0.9)), 0.93), green.mul(mood.z.mul(-0.8).add(1))).toVar();
  p.mulAssign(mix(mix(vec3(0.96, 1, 1.05), vec3(1.04, 1, 0.94), smoothstep(0.08, 0.62, lum)), mix(vec3(0.98, 0.99, 1.05), vec3(1.06, 1, 0.91), smoothstep(0.08, 0.55, lum)), mood.z));
  p.assign(mix(p, p.mul(p).mul(float(3).sub(min(p, 1).mul(2))), smoothstep(0.08, 0.35, lum).mul(0.26)));
  return back.mul(mix(s, p, mood.x));
});

/**
 * Everything between the scene and the screen. The scene is drawn in high dynamic range. Its depth gives the soft shading where
 * surfaces meet and the short shadows under small things, which the next frame's surfaces read as they are lit, so that shade
 * takes away skylight and a shadow takes away sunlight. After that come glow, focus, the film response and a touch of sharpening.
 */
export class Film {
  private readonly scene: RenderTarget; private readonly flat: RenderTarget; private readonly rawShade: RenderTarget; private readonly shade: RenderTarget; private readonly soft: RenderTarget; private readonly streaks: RenderTarget; private readonly beams: [RenderTarget, RenderTarget];
  private readonly glow: RenderTarget[] = []; private readonly glowUp: RenderTarget[] = [];
  /** Where the lens is focused in metres, and how wide the blur behind that grows as a share of the picture's height. */
  readonly lens = new Vector2(10, 0);
  /** Pixels of the scene, and of the picture made from it. They differ where `share` is under one: see `rise`. */
  readonly size = new Vector2(1, 1); readonly whole = new Vector2(1, 1); share = 1;
  readonly exposure = uniform(1.1);
  /** The streaks of speed in a fast cart, and what the shader is told of them. */
  readonly rush = new Rush();
  private readonly fast = { much: uniform(0), travel: uniform(new Vector3()), cart: uniform(new Matrix4()) };
  /** The last two blended pictures, each made from the one before, and what the later passes read: the newest of them, or the scene itself where `?bench` leaves blending out. */
  private readonly past: RenderTarget[]; private readonly older: Node; private readonly picture: Node; private readonly again = uniform(new Matrix4()); private readonly kept = uniform(0);
  private readonly was = { view: new Matrix4(), eye: new Vector3(), ahead: new Vector3(), scene: null as Scene | null }; private turn = 0; private age = 0; private blending = false;
  /** The floodlights' picture, for a night course. */
  private readonly lamps = texture(new DataTexture(new Uint8Array([255, 0, 0, 0]), 1, 1));
  private readonly lamp = { on: uniform(0), area: uniform(new Vector4()), world: uniform(new Matrix4()) };
  private nightMap: DataTexture | null = null;
  night(light: NightLight): void { this.nightMap = light.map; this.lamps.value = light.map; this.lamp.on.value = 1; this.lamp.area.value.copy(light.area); }
  private readonly quad = new QuadMesh(undefined as never); private readonly jobs: Record<'settle' | 'rise' | 'streak' | 'flat' | 'occlude' | 'smooth' | 'blur' | 'gather' | 'spread' | 'show', NodeMaterial>; private readonly downs: NodeMaterial[] = []; private readonly ups: NodeMaterial[] = [];
  private readonly u = { /** How many of its pixels the shade is read to the side by. */ loose: uniform(0), /** How quickly a sample counts for less with its distance, in the scene's pixels: about half a pixel of the picture. */ tight: uniform(-2), /** Moves the grain of the soft shade on with every frame, where many frames make one picture. Standing still it would show as a comb. */ turn: uniform(0), unproject: uniform(new Matrix4()), project: uniform(new Matrix4()), sunView: uniform(new Vector3()), clip: uniform(new Vector2()), lens: uniform(this.lens), aspect: uniform(1), sunAt: uniform(new Vector3()), beams: uniform(0), time: uniform(0), double: uniform(0), steps: uniform(8), sharp: uniform(1), late: uniform(1), aside: uniform(new Vector2()), young: uniform(1), /** 1 where the picture is one of the blended ones, which are kept squeezed (`lay`), and 0 where it is the scene itself. */ laid: uniform(0) };
  /** The view the shade was made for, to find each point again a frame later. */
  private readonly before = uniform(new Matrix4()); private readonly eyeBefore = uniform(new Vector3()); private readonly shadeOn = uniform(0);

  constructor(private readonly renderer: WebGPURenderer, samples: number, steps: number, air: Air) {
    const mood = live(air.mood, 'vec3'), look = live(air.look, 'vec4');
    const target = (o: object = {}) => new RenderTarget(1, 1, { type: HalfFloatType, format: RGBAFormat, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter, ...o });
    this.scene = target({ depthBuffer: true, samples, storeMultisampledColorBuffer: false, depthTexture: new DepthTexture(1, 1, FloatType) }); const depth = this.scene.depthTexture!; depth.minFilter = depth.magFilter = NearestFilter;
    this.flat = target({ type: FloatType, format: RedFormat, minFilter: NearestFilter, magFilter: NearestFilter }); this.rawShade = target(); this.shade = target({ minFilter: NearestFilter, magFilter: NearestFilter }); this.soft = target(); this.streaks = target(); this.beams = [target(), target()];
    for (let i = 0; i < LEVELS; i++) { this.glow.push(target()); this.glowUp.push(target()); }
    this.past = [target(), target()]; for (const t of this.past) t.texture.internalFormat = 'rgb10a2unorm' as never; this.older = texture(this.past[1].texture); this.picture = texture(this.scene.texture);
    this.occlusion = steps; this.mood = air.mood.value;
    const u = this.u, pass = (fragment: Node): NodeMaterial => { const m = new NodeMaterial(); m.fragmentNode = fragment; m.depthTest = m.depthWrite = false; m.blending = NoBlending; m.fog = false; return m; };

    // Distance ahead of the eye, at half size.
    const distanceOf = (raw: Node): Node => u.clip.y.div(max(raw.add(u.clip.x), 1e-9));
    const flat = pass(Fn(() => vec4(min(distanceOf(textureLoad(depth, ivec2(screenCoordinate.xy.floor().mul(2).mul(vec2(this.full).div(vec2(this.room))))).r), 6e4), 0, 0, 1))());
    const flatAt = (at: Node): Node => texture(this.flat.texture, clamp(at, 0.001, 0.999)).level(0).r;
    // A point in front of the eye, from where it is in the picture and how far off.
    const point = (at: Node, z: Node): Node => { const q = u.unproject.mul(vec4(at.x.mul(2).sub(1), float(1).sub(at.y.mul(2)), 0.5, 1)); const d = q.xyz.div(q.w); return d.mul(z.div(d.z.negate())); };
    const where = (p: Node): Node => { const q = u.project.mul(vec4(p, 1)); return vec2(q.x.div(q.w).mul(0.5).add(0.5), float(0.5).sub(q.y.div(q.w).mul(0.5))); };

    const occlude = pass(Fn(() => {
      // What moves casts none of this on what stands still. It is read a frame late and blended over many, so it would trail behind them; people and carts have true shadows and a soft
      // edge at the foot of their own. Beside the shade and the distance goes whether this is part of something that moves.
      const here = uv(), z = flatAt(here).toVar(), still = (at: Node): Node => step(0.9, textureLoad(this.scene.texture, ivec2(clamp(at, 0.001, 0.999).mul(this.full))).a), stands = still(here).toVar(), out = vec4(1, 1, z, stands.oneMinus()).toVar();
      const counts = (at: Node): Node => max(stands.oneMinus(), still(at));
      If(z.greaterThan(0.08).and(z.lessThan(220)), () => {
        const px = vec2(1).div(vec2(this.pixels)).toVar(), p = point(here, z).toVar();
        const side = (o: Node): Node => { const at = here.add(o); return point(at, flatAt(at)); };
        const r = side(vec2(px.x, 0)).sub(p).toVar(), l = p.sub(side(vec2(px.x.negate(), 0))).toVar(), t = side(vec2(0, px.y.negate())).sub(p).toVar(), b = p.sub(side(vec2(0, px.y))).toVar();
        const n = normalize(cross(select(abs(r.z).lessThan(abs(l.z)), r, l), select(abs(t.z).lessThan(abs(b.z)), t, b))).toVar();
        const spin = interleavedGradientNoise(screenCoordinate.xy.add(u.turn)).mul(6.2832).toVar(), sum = float(0).toVar(), reach = z.mul(0.03).add(0.35).toVar();
        const wide = clamp(reach.mul(u.project.element(1).y).mul(0.5).div(z), px.y.mul(3), 0.16).toVar();
        Loop({ start: 0, end: u.steps.toInt(), type: 'int' }, ({ i }: { i: Node }) => {
          const k = float(i).add(0.5).div(u.steps), a = float(i).mul(2.39996).add(spin), at = here.add(vec2(cos(a).div(u.aspect), sin(a)).mul(wide).mul(k.mul(k).mul(0.8).add(k.mul(0.2)))).toVar();
          const v = point(at, flatAt(at)).sub(p).toVar(), d = length(v).toVar();
          const part = max(0, dot(v, n).div(max(d, 0.01)).sub(z.mul(0.0004).add(0.06))).mul(float(1).sub(smoothstep(reach.mul(0.5), reach.mul(1.4), d))).toVar();
          If(part.greaterThan(0), () => { sum.addAssign(part.mul(counts(at))); });
        });
        out.x.assign(mix(saturate(float(1).sub(sum.mul(2.3).div(u.steps))), 1, smoothstep(120, 220, z)));
        // A short walk toward the sun finds what the shadow maps are too coarse for: the ball, blades, the lip of a bunker.
        const far = z.mul(0.035).add(0.06).min(1.4).toVar(), hit = float(0).toVar(), dither = interleavedGradientNoise(screenCoordinate.yx.add(17).add(u.turn)).toVar();
        Loop(7, ({ i }: { i: Node }) => {
          const q = p.add(n.mul(z.mul(0.0015))).add(u.sunView.mul(far.mul(float(i).add(dither).add(0.15).div(7)))).toVar(), at = where(q), behind = q.z.negate().sub(flatAt(at)).toVar();
          If(behind.greaterThan(z.mul(0.0012).add(0.002)).and(behind.lessThan(far.mul(0.6).add(0.03))), () => { hit.assign(max(hit, float(1).sub(float(i).div(9)).mul(counts(at)))); });
        });
        out.y.assign(float(1).sub(hit.mul(float(1).sub(smoothstep(30, 70, z)))));
      });
      return out;
    })());
    // Nearest neighbours of the same distance share their noise out between them.
    const smooth = pass(Fn(() => {
      const here = uv(), px = vec2(1).div(vec2(this.pixels)), mid = texture(this.rawShade.texture, here).toVar(), sum = vec2(0).toVar(), total = float(0).toVar();
      Loop({ start: -2, end: 1, type: 'int', condition: '<=', name: 'x' }, { start: -2, end: 1, type: 'int', condition: '<=', name: 'y' }, ({ x, y }: { x: Node; y: Node }) => {
        const s = texture(this.rawShade.texture, here.add(vec2(float(x).add(0.5), float(y).add(0.5)).mul(px))).level(0).toVar(), w = max(float(1).sub(abs(s.z.sub(mid.z)).div(mid.z.mul(0.04).add(0.03))), 0.001).mul(max(float(1).sub(abs(s.w.sub(mid.w))), 0.001));
        sum.addAssign(s.xy.mul(w)); total.addAssign(w);
      });
      return vec4(sum.div(total), mid.z, mid.w);
    })());

    // The blended pictures hold each colour as a share of the brightest there can be, and as a root, which spends its steps where the eye sees them. Ten bits are then enough, in half the
    // memory of half floats. On a phone, moving pictures in and out of memory costs as much heat as working them out.
    const squeeze = (c: Node): Node => c.div(max(c.r, max(c.g, c.b)).add(1)), spread_ = (s: Node): Node => s.div(max(float(1).sub(max(s.r, max(s.g, s.b))), 0.016));
    const look_ = (at: Node): Node => this.picture.sample(at).level(0), shareOf = (v: Node): Node => select(u.laid.greaterThan(0.5), v.mul(v), squeeze(clamp(v, 0, 60))), light = (at: Node): Node => spread_(shareOf(look_(at).rgb));
    let from: Node = this.picture;
    this.glow.forEach((g, i) => {
      const map = from, first = i === 0, read = (at: Node): Node => (first ? map.sample(at) : texture(map, at)), px = uniform(new Vector2()).onRenderUpdate(() => { const { image } = first ? this.scene.texture : map; return PIXEL.set(1 / image.width, 1 / image.height); });
      this.downs.push(pass(Fn(() => {
        const tap = (x: number, y: number): Node => { const c = read(uv().add(vec2(x, y).mul(px))).rgb; return first ? min(shareOf(c), 0.96) : clamp(c, 0, 24); };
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
    const blurry = (at: Node): Node => saturate(flatAt(at).sub(u.lens.x).div(u.lens.x.mul(1.5).add(4)));
    const blur = pass(Fn(() => {
      const here = blurry(uv()).toVar(), spin = interleavedGradientNoise(screenCoordinate.xy).mul(6.2832).toVar(), sum = vec4(0, 0, 0, 0.001).toVar();
      Loop(26, ({ i }: { i: Node }) => {
        const r = sqrt(float(i).add(0.5).div(26)), a = float(i).mul(2.39996).add(spin), at = uv().add(vec2(cos(a).div(u.aspect), sin(a)).mul(r).mul(u.lens.y).mul(here)).toVar();
        const c = clamp(light(at), 0, 9).toVar(), w = smoothstep(0, 0.25, blurry(at)).mul(dot(c, vec3(0.2)).add(1));
        sum.addAssign(vec4(c.mul(w), w));
      });
      return vec4(sum.rgb.div(sum.a), smoothstep(0.02, 0.3, here));
    })());

    // Shafts of light: how much open sky lies on the way from each spot to the sun. Eight looks, each a fixed share nearer than the last, then eight between each two of those, are as good as 64: with even steps instead, the two would not fit together and leave a grid.
    const gather = pass(Fn(() => {
      const from = uv().sub(u.sunAt.xy).toVar(), sum = float(0).toVar();
      Loop(8, ({ i }: { i: Node }) => {
        const spot = u.sunAt.xy.add(from.mul(pow(float(SHARE), float(i)))).toVar(), inside = step(abs(spot.x.sub(0.5)), 0.5).mul(step(abs(spot.y.sub(0.5)), 0.5));
        // Four looks a few pixels apart, or single leaves would comb the light into stripes.
        const near = ivec2(clamp(spot, 0.004, 0.996).mul(this.full)), bare = (x: number, y: number): Node => step(textureLoad(depth, near.add(ivec2(x, y)).max(ivec2(0))).r, 0.0000003);
        const open = bare(0, 0).add(bare(2, -1)).add(bare(-1, -2)).add(bare(1, 2)).mul(0.25), d = spot.sub(u.sunAt.xy).mul(vec2(u.aspect, 1));
        // Past the edge of the picture nobody knows, so it counts as a quarter open. Any more veils the trees and takes their depth away.
        sum.addAssign(mix(float(0.25), open, inside).mul(exp(dot(d, d).mul(-3.2))));
      });
      return vec4(vec3(sum.div(8)), 1);
    })());
    const spread = pass(Fn(() => {
      const from = uv().sub(u.sunAt.xy).toVar(), sum = float(0).toVar();
      Loop(8, ({ i }: { i: Node }) => { sum.addAssign(texture(this.beams[0].texture, clamp(u.sunAt.xy.add(from.mul(pow(float(SHARE), float(i).div(8)))), 0.001, 0.999)).level(0).r); });
      return vec4(vec3(sum.div(8)), 1);
    })());

    // Where a spot of the picture is in front of the eye, and whether that is part of the cart.
    const spotAt = (at: Node): Node => point(at, distanceOf(textureLoad(depth, ivec2(at.mul(this.full))).r));
    const inCart = (p: Node): Node => { const q = abs(this.fast.cart.mul(vec4(p, 1)).xyz).toVar(); return q.x.lessThan(1).and(q.y.lessThan(1)).and(q.z.lessThan(1)); };
    // The light the shafts add at a point of the picture. It is blended with the scene where frames are blended, and added at the grade where they are not.
    const shafts = (at: Node): Node => mix(vec3(1, 0.88, 0.7), vec3(1, 0.66, 0.34), look.y).mul(texture(this.beams[1].texture, at).level(0).r).mul(u.beams);
    // The streaks of speed, at half the picture's width and height: what is smeared over dozens of pixels needs no more. How far a spot is taken over by them goes along, and is counted in already, so that what stands still beside them gets no dark rim.
    const streak = pass(Fn(() => {
      const at = uv(), p = spotAt(at).toVar(), was = p.add(this.fast.travel).toVar(); was.z.assign(min(was.z, -0.3));
      // Where this spot was on the screen as the shutter opened, the eye not yet having travelled so far.
      const way = where(was).sub(at).toVar(), len = length(way).toVar(), out = vec4(0).toVar(); way.mulAssign(min(1, float(0.09).div(max(len, 1e-5))));
      If(len.greaterThan(0.0015), () => {
        // The cart is left out, so that it never smears over the ground.
        const jitter = interleavedGradientNoise(screenCoordinate.xy).toVar(), sum = light(at).mul(0.001).toVar(), total = float(0.001).toVar();
        Loop(12, ({ i }: { i: Node }) => {
          const spot = at.add(way.mul(float(i).add(jitter).div(12).sub(0.5))).toVar(), w = select(inCart(spotAt(spot)), float(0), float(1)).toVar();
          sum.addAssign(light(spot).mul(w)); total.addAssign(w);
        });
        const much = smoothstep(0.0015, 0.005, len).toVar(); out.assign(vec4(sum.div(total).mul(much), much));
      });
      return out;
    })());
    // The last pass: a touch of sharpening, the glow, the film response and a little grain, all in one, so that the whole picture is written only once more.
    const show = pass(Fn(() => {
      // Sharpened in a squeezed scale near to what the eye sees, by as much as the local contrast leaves room for, so edges never ring. What already stands out, a leaf against the sky or a stem of tall grass, is
      // left nearly alone: sharpened as much as turf it would break into steps and dots.
      const at = uv(), dot1 = vec2(1).div(vec2(this.out)), tap = (x: number, y: number): Node => look_(at.add(vec2(x, y).mul(dot1)));
      const mid = tap(0, 0).toVar(), c = mid.rgb.toVar(), n = tap(0, -1).rgb.toVar(), s = tap(0, 1).rgb.toVar(), e = tap(1, 0).rgb.toVar(), w = tap(-1, 0).rgb.toVar();
      If(u.laid.lessThan(0.5), () => { for (const v of [c, n, s, e, w]) v.assign(sqrt(squeeze(clamp(v, 0, 60)))); });
      const lo = min(c, min(min(n, s), min(e, w))), hi = max(c, max(max(n, s), max(e, w))), gap = hi.sub(lo).toVar();
      const room = sqrt(saturate(min(lo, float(1).sub(hi)).div(max(hi, 1e-3)))).mul(-0.1).mul(mix(mix(min(u.sharp, 1.7), u.sharp, mid.a), min(u.sharp, 0.9), smoothstep(0.12, 0.4, max(gap.r, max(gap.g, gap.b))))).toVar(); c.assign(saturate(c.add(n.add(s).add(e).add(w).mul(room)).div(room.mul(4).add(1)))); c.mulAssign(c); c.divAssign(max(float(1).sub(max(c.r, max(c.g, c.b))), 0.016));
      // After one too many there are two of everything.
      If(u.double.greaterThan(0), () => {
        const o = vec2(0.028, sin(u.time.mul(0.02)).mul(0.006)).mul(u.double);
        c.assign(mix(c, light(at.add(o)).add(light(at.sub(o.mul(0.6)))).mul(0.5), min(0.62, u.double)));
      });
      // The cart travels with the eye and stays sharp. Everything else takes its streaks from the smaller picture of them.
      If(this.fast.much.greaterThan(0), () => { If(inCart(spotAt(at)).not(), () => { const s = texture(this.streaks.texture, at).level(0).toVar(); c.assign(c.mul(s.a.oneMinus()).add(s.rgb)); }); });
      const raw = float(1).toVar(), sky = raw.lessThanEqual(0.0000003); If(this.lamp.on.greaterThan(0.5), () => { raw.assign(textureLoad(depth, ivec2(at.mul(this.full))).r); });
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
      c.addAssign(texture(this.glowUp[0].texture, at).rgb.mul(mix(0.045, 0.07, mood.x)));
      const d = at.sub(u.sunAt.xy).mul(vec2(u.aspect, 1)); c.addAssign(vec3(1, 0.9, 0.77).mul(u.sunAt.z).mul(mix(0.05, 0.02, mood.x)).mul(exp(dot(d, d).mul(-2.4))));
      If(u.beams.greaterThan(0).and(u.late.greaterThan(0.5)), () => { c.addAssign(shafts(at)); });
      const q = at.sub(0.5); c.mulAssign(float(1).sub(dot(q, q).mul(mix(0.2, 0.42, mood.x))));
      // The eye opens up in deep shade, so that however strong the sun, the lie of a ball in the shadow of a tree can still be read.
      const opened = smoothstep(0, 0.16, dot(c, vec3(0.2126, 0.7152, 0.0722))).oneMinus().mul(mood.x).mul(0.3).add(1);
      return vec4(saturate(film(c.mul(this.exposure).mul(opened), mood)).add(fract(sin(dot(screenCoordinate.xy.add(u.time), vec2(12.9898, 78.233))).mul(43758.5453)).sub(0.5).mul(0.006)), 1);
    })());

    // A picture's colours, squeezed so that no single bright spot outweighs the rest, as brightness and two shades. Differences in shade then count apart from those in light.
    const shades = (s: Node): Node => vec3(dot(s, vec3(0.25, 0.5, 0.25)), dot(s, vec3(0.5, 0, -0.5)), dot(s, vec3(-0.25, 0.5, -0.25))), pack = (c: Node): Node => shades(squeeze(c));
    /** Such a colour as the blended picture keeps it. Grain less than one of its steps, other for every frame, keeps slow changes from getting stuck between two of them. What a mover had any share in is marked down, as only four steps are left for that. */
    const lay = (p: Node, still: Node): Node => {
      const s = max(vec3(p.x.add(p.y).sub(p.z), p.x.add(p.z), p.x.sub(p.y).sub(p.z)), 0), at = screenCoordinate.xy.add(u.time), g = vec3(interleavedGradientNoise(at), interleavedGradientNoise(at.add(vec2(47, 17))), interleavedGradientNoise(at.add(vec2(13, 71)))).sub(0.5);
      return vec4(sqrt(s).add(g.div(1023)), select(still.greaterThan(0.95), 1, still.mul(0.66)));
    };
    /** The old picture at a place, and how much of what was read there stood still. */
    const before = (then: Node, size: Node): [Node, Node] => {
      // Read with a curve through its neighbours. Read plainly, it would grow softer with every frame of a moving view.
      const p = then.mul(size).toVar(), mid = p.sub(0.5).floor().add(0.5).toVar(), f = p.sub(mid).toVar();
      const w0 = f.mul(f.mul(float(1).sub(f.mul(0.5))).sub(0.5)).toVar(), w1 = f.mul(f).mul(f.mul(1.5).sub(2.5)).add(1).toVar(), w3 = f.mul(f).mul(f.mul(0.5).sub(0.5)).toVar(), w12 = float(1).sub(w0).sub(w3).toVar(), w2 = w12.sub(w1);
      const a = mid.sub(1).div(size).toVar(), b = mid.add(w2.div(w12)).div(size).toVar(), c = mid.add(2).div(size).toVar(), read = (u_: Node, v: Node): Node => this.older.sample(vec2(u_, v)).level(0);
      const parts: [Node, Node][] = [[read(b.x, b.y), w12.x.mul(w12.y)], [read(a.x, b.y), w0.x.mul(w12.y)], [read(c.x, b.y), w3.x.mul(w12.y)], [read(b.x, a.y), w12.x.mul(w0.y)], [read(b.x, c.y), w12.x.mul(w3.y)]];
      // A part of the old picture that something moving had any share in is left out altogether. A rim or a thin club shaft covers only some of a pixel, and taking the
      // rest of it on would carry its colour forward frame after frame, as a trail.
      const sum = vec4(0).toVar(), total = float(0).toVar(), calm = float(1).toVar(); for (const [s, w] of parts) { const k = w.toVar(), t = s.toVar(); sum.addAssign(t.mul(k)); total.addAssign(k); calm.assign(min(calm, t.a)); } sum.divAssign(total);
      return [sum.rgb, calm];
    };
    const settle = pass(Fn(() => {
      const spot = ivec2(screenCoordinate.xy).toVar(), end = ivec2(this.full).sub(1).toVar(), now = textureLoad(this.scene.texture, spot).toVar();
      // The shafts go in before the blending, the same light on the spot and on its neighbours, which they are too wide to tell apart.
      const lit = vec3(0).toVar(); If(u.beams.greaterThan(0), () => { lit.assign(shafts(uv())); }); now.rgb.addAssign(lit);
      const here = pack(clamp(now.rgb, 0, 60)).toVar();
      const mean = here.toVar(), square = here.mul(here).toVar(), depth_ = float(0).toVar();
      // The nearest of five depths, so that the rim of a trunk goes with the trunk. The nearer, the larger the number.
      for (const [x, y] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) depth_.assign(max(depth_, textureLoad(depth, spot.add(ivec2(x, y)).clamp(ivec2(0), end)).r));
      for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) { const c = pack(clamp(textureLoad(this.scene.texture, spot.add(ivec2(x, y)).clamp(ivec2(0), end)).rgb.add(lit), 0, 60)).toVar(); mean.addAssign(c); square.addAssign(c.mul(c)); }
      const at = uv(), q = this.again.mul(vec4(at.x.mul(2).sub(1), float(1).sub(at.y.mul(2)), depth_, 1)).toVar(), then = vec2(q.x.div(q.w).mul(0.5).add(0.5), float(0.5).sub(q.y.div(q.w).mul(0.5))).toVar();
      const inside = step(abs(then.x.sub(0.5)), 0.5).mul(step(abs(then.y.sub(0.5)), 0.5)).mul(step(0, q.w)), out = here.toVar();
      If(this.kept.mul(inside).mul(now.a).greaterThan(0.01), () => {
        const [seen, calm] = before(then, vec2(this.full));
        // What the old picture shows is held to the colours that are round this spot now, so that nothing which has gone lingers.
        mean.divAssign(9); const wide = sqrt(max(square.div(9).sub(mean.mul(mean)), 0)).mul(1.25).add(0.002).toVar(), old = shades(max(seen, 0).mul(max(seen, 0))).sub(mean).toVar(), past = abs(old).div(wide).toVar();
        old.assign(mean.add(old.div(max(1, max(past.x, max(past.y, past.z))))));
        const moved = length(then.sub(at).mul(vec2(this.full))), share = mix(0.92, 0.84, smoothstep(0.5, 12, moved)).mul(this.kept).mul(now.a).mul(smoothstep(0.9, 0.99, calm));
        out.assign(mix(here, old, share));
      });
      return lay(out, now.a);
    })());
    /**
     * The same for a scene smaller than the picture, as on a phone. Every frame is drawn a different part of a pixel aside, so over some twenty of them each spot of the picture is hit by
     * samples of its own. A frame counts for the more the nearer its sample fell, and a spot with nothing before it is filled in from the nine around it.
     */
    const rise = pass(Fn(() => {
      const at = uv(), low = vec2(this.full), end = ivec2(this.full).sub(1).toVar(), spot = at.mul(low).toVar(), base = floor(spot.sub(u.aside)).toVar(), mid = ivec2(base).clamp(ivec2(0), end).toVar();
      const lit = vec3(0).toVar(); If(u.beams.greaterThan(0), () => { lit.assign(shafts(at)); });
      const mean = vec3(0).toVar(), square = vec3(0).toVar(), least = vec3(9).toVar(), most = vec3(-9).toVar(), sum = vec3(0).toVar(), total = float(0).toVar(), even = vec3(0).toVar(), calm = float(0).toVar(), shares = float(0).toVar(), near = float(0).toVar(), depth_ = float(0).toVar();
      // A curve through the samples that keeps edges crisp.
      const curve = (d: Node): Node => { const x = min(abs(d), 2).toVar(), x2 = x.mul(x).toVar(); return mix(x2.mul(x).mul(-0.5).add(x2.mul(2.5)).sub(x.mul(4)).add(2), x2.mul(x).mul(1.5).sub(x2.mul(2.5)).add(1), step(x, 1)); };
      const rim: [Node, Node][] = [];
      // Nine samples in even rows, so their weights are worked out three along and three down instead of nine times over, which was most of what this pass cost.
      // What moves by itself was not drawn aside. Here the middle one answers for all nine; only at the rim of somebody moving do they differ, and that is drawn again below.
      const stands = textureLoad(this.scene.texture, mid).a.toVar(), first = base.sub(0.5).add(u.aside.mul(stands)).sub(spot).toVar(), X = vec3(first.x, first.x.add(1), first.x.add(2)).toVar(), Y = vec3(first.y, first.y.add(1), first.y.add(2)).toVar(), X2 = X.mul(X).toVar(), Y2 = Y.mul(Y).toVar();
      const kx = curve(X).toVar(), ky = curve(Y).toVar(), gx = exp(X2.mul(-2.5)).toVar(), gy = exp(Y2.mul(-2.5)).toVar(), of = (v: Node, n: number): Node => [v.x, v.y, v.z][n + 1];
      for (const [x, y] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const s = textureLoad(this.scene.texture, mid.add(ivec2(x, y)).clamp(ivec2(0), end)).toVar(), c = pack(clamp(s.rgb.add(lit), 0, 60)).toVar(), g = of(gx, x).mul(of(gy, y)).toVar();
        rim.push([c, base.add(vec2(x + 0.5, y + 0.5)).add(u.aside.mul(s.a)).sub(spot)]);
        sum.addAssign(c.mul(of(kx, x).mul(of(ky, y)))); even.addAssign(c.mul(g)); calm.addAssign(s.a.mul(g)); mean.addAssign(c); square.addAssign(c.mul(c)); least.assign(min(least, c)); most.assign(max(most, c));
      }
      total.assign(dot(kx, vec3(1)).mul(dot(ky, vec3(1)))); shares.assign(dot(gx, vec3(1)).mul(dot(gy, vec3(1))));
      near.assign(exp(min(X2.x, min(X2.y, X2.z)).add(min(Y2.x, min(Y2.y, Y2.z))).mul(u.tight)));
      // The nearest of the four depths round the spot, in one look.
      const four = texture(depth, spot.sub(u.aside).div(vec2(this.room))).gather(0).toVar(); depth_.assign(max(max(four.x, four.y), max(four.z, four.w)));
      const still = calm.div(shares).toVar(), here = clamp(sum.div(total), least, most).toVar();
      // The rim of somebody moving has only this frame to go by, and the crisp curve would show it as steps.
      // It is drawn along the edge instead: far along it, and only a little way across.
      If(still.lessThan(0.99), () => {
        const light = (i: number): Node => rim[i][0].x, gx = light(1).sub(light(2)).mul(2).add(light(5)).add(light(7)).sub(light(6)).sub(light(8)), gy = light(3).sub(light(4)).mul(2).add(light(5)).add(light(6)).sub(light(7)).sub(light(8));
        const slope = vec2(gx, gy).toVar(), steep = length(slope).toVar(), over = slope.div(max(steep, 1e-4)).toVar(), edge = smoothstep(0.08, 0.5, steep).toVar(), all = vec3(0).toVar(), weight = float(0).toVar();
        for (const [c, at_] of rim) { const off = at_.toVar(), across = dot(off, over), along = off.x.mul(over.y).sub(off.y.mul(over.x)), k = exp(across.mul(across).mul(mix(3.2, 5, edge)).add(along.mul(along).mul(mix(3.2, 0.8, edge))).negate()).toVar(); all.addAssign(c.mul(k)); weight.addAssign(k); }
        here.assign(mix(here, all.div(weight), max(edge, smoothstep(0, 0.25, still).mul(smoothstep(0, 0.25, still.oneMinus())))));
      });
      // A spot with little before it to go by shows mostly this frame's few samples, and the crisp curve would turn blades of grass into dots. It is read more evenly.
      const alone = float(1).toVar(), old_ = vec3(0).toVar(), share = float(0).toVar(); even.divAssign(shares);
      const q = this.again.mul(vec4(at.x.mul(2).sub(1), float(1).sub(at.y.mul(2)), depth_, 1)).toVar(), then = vec2(q.x.div(q.w).mul(0.5).add(0.5), float(0.5).sub(q.y.div(q.w).mul(0.5))).toVar();
      const inside = step(abs(then.x.sub(0.5)), 0.5).mul(step(abs(then.y.sub(0.5)), 0.5)).mul(step(0, q.w));
      If(this.kept.mul(inside).mul(still).greaterThan(0.01), () => {
        const [seen, calmed] = before(then, vec2(this.out)), moved = length(then.sub(at).mul(vec2(this.out))).toVar(); mean.divAssign(9);
        const wide = sqrt(max(square.div(9).sub(mean.mul(mean)), 0)).mul(mix(1.8, 1.25, smoothstep(0.1, 1.5, moved))).add(0.002).toVar(), old = shades(max(seen, 0).mul(max(seen, 0))).sub(mean).toVar(), past = abs(old).div(wide).toVar(); const strange = max(past.x, max(past.y, past.z)).toVar(); old.assign(mean.add(old.div(max(1, strange))));
        // Where what was there does not fit what is there now, blades in the wind for one, all nine samples count at once. One here and one there would look like grit.
        // In a fast turn no spot is looked at twice, so all count alike.
        const fast = smoothstep(12, 40, moved).toVar(), fresh = max(smoothstep(0.8, 2.2, strange).mul(0.3), max(mix(0.1, 0.18, smoothstep(0.5, 12, moved)), u.young).mul(mix(near.mul(0.95).add(0.05), 1, fast)));
        old_.assign(old); share.assign(fresh.oneMinus().mul(this.kept).mul(still).mul(smoothstep(0.9, 0.99, calmed))); alone.assign(max(smoothstep(0.18, 0.32, share.oneMinus()), fast));
      });
      here.assign(mix(mix(here, even, alone.mul(smoothstep(0.9, 1, still))), old_, share));
      return lay(here, still);
    })());
    this.jobs = { settle, rise, streak, flat, occlude, smooth, blur, gather, spread, show };
  }
  private readonly pixels = uniform(new Vector2(1, 1)); private readonly full = uniform(new Vector2(1, 1)); /** Pixels that there is room for in the scene's target, of which `full` are drawn. */ private readonly room = uniform(new Vector2(1, 1)); private readonly out = uniform(new Vector2(1, 1));

  /**
   * Soft shade and short shadows at a point of the scene, from the frame before: x for skylight, y for sunlight. Ground that was behind somebody then, or outside the picture, takes the
   * shade of the ground around it. Under a low sun all rough is shaded this way, and left alone such ground would show as a bright copy of whoever moved.
   */
  shadeAt(world: Node): Node {
    return Fn((builder: { object: Object3D; material: { userData: Record<string, unknown> } }) => {
      const out = vec2(1).toVar(), mover = moves(builder.object);
      If(this.shadeOn.greaterThan(0.5), () => {
        const q = this.before.mul(vec4(world, 1)).toVar(), at = vec2(q.x.div(q.w).mul(0.5).add(0.5), float(0.5).sub(q.y.div(q.w).mul(0.5))).toVar(), read = (p: Node): Node => texture(this.shade.texture, p).level(0);
        // The shade has half the scene's pixels, and read straight its squares would show in a picture finer than both. On the ground each pixel looks a little to one side, and the frames together smooth it.
        if (builder.material.userData[GROUND]) at.addAssign(vec2(interleavedGradientNoise(screenCoordinate.xy.add(this.u.turn)), interleavedGradientNoise(screenCoordinate.yx.add(this.u.turn).add(31))).sub(0.5).mul(this.u.loose).div(vec2(this.pixels)));
        const s = read(at).toVar(), z = q.w, off = (v: Node): Node => abs(v.z.sub(z)).div(z.add(0.4)), seen = step(abs(at.x.sub(0.5)), 0.5).mul(step(abs(at.y.sub(0.5)), 0.5)).mul(step(0, z)).mul(float(1).sub(smoothstep(0.05, 0.12, off(s)))).toVar();
        if (!mover) {
          seen.mulAssign(s.w.oneMinus());
          If(seen.lessThan(0.99).and(z.greaterThan(0.1)).and(z.lessThan(60)), () => {
            // Far enough round the spot to look past a person, some 70 cm.
            const wide = clamp(this.u.project.element(1).y.mul(0.35).div(z), 0.02, 0.2).toVar(), sum = vec2(0).toVar(), total = float(0).toVar();
            Loop(8, ({ i }: { i: Node }) => {
              const a = float(i).mul(2.39996), r = sqrt(float(i).add(0.5).div(8)).mul(wide), t = read(clamp(at.add(vec2(cos(a).div(this.u.aspect), sin(a)).mul(r)), 0.004, 0.996)).toVar();
              const w = float(1).sub(smoothstep(0.1, 0.35, off(t))).mul(t.w.oneMinus()).toVar(); sum.addAssign(t.xy.mul(w)); total.addAssign(w);
            });
            out.assign(select(total.greaterThan(0.01), sum.div(max(total, 0.01)), vec2(1)));
          });
        }
        out.assign(mix(out, s.xy, seen));
      });
      return out;
    })();
  }

  private readonly mood: Vector3;
  set double(k: number) { this.u.double.value = k; }
  private steps = 0;
  /** Samples of soft shading a pixel; 0 leaves it out. */
  set occlusion(n: number) { this.steps = n; this.u.steps.value = Math.max(1, n); if (!n) this.shadeOn.value = 0; }
  get target(): RenderTarget { return this.scene; }
  /** Lays each picture over the ones before it. Always on in play; `?bench` turns it off to see what it costs. */
  set blend(on: boolean) { if (this.blending === on) return; this.blending = on; this.u.sharp.value = on ? 1.3 : 1; this.was.scene = null; this.fit(); if (!on) { this.picture.value = this.scene.texture; this.u.laid.value = 0; } }
  private fit(): void { for (const t of this.past) t.setSize(this.blending ? this.whole.x : 1, this.blending ? this.whole.y : 1); }
  /** Forgets the old pictures, for a view that has nothing to do with the last. */
  cut(): void { this.was.scene = null; }


  /** `width` and `height` are the picture's. The scene is drawn at `share` of them. */
  resize(width: number, height: number, share = 1): void {
    const even = (v: number) => Math.max(16, Math.round(v)), W = even(width), H = even(height), w = even(width * share), h = even(height * share); if (this.scene.width === w && this.scene.height === h && this.whole.x === W && this.whole.y === H) return;
    this.whole.set(W, H); this.out.value.set(W, H);
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
    this.pixels.value.set(hw, hh); this.room.value.set(w, h); this.scene.setSize(w, h); this.most = share; this.narrow(1);
    this.streaks.setSize(Math.ceil(W / 2), Math.ceil(H / 2)); this.fit(); this.cut(); for (const t of [this.flat, this.rawShade, this.shade, this.soft]) t.setSize(hw, hh); for (const t of this.beams) t.setSize(Math.ceil(w / 4), Math.ceil(h / 4));
    this.glow.forEach((g, i) => { for (const t of [g, this.glowUp[i]]) t.setSize(Math.max(4, w >> (i + 2)), Math.max(4, h >> (i + 2))); });
  }

  private most = 1; /** How much a picture made from a smaller scene is sharpened. */ crisp = 1.9;
  /**
   * Draws the scene at `k` of its size from now on, in a corner of its target. Nothing is made anew, so a phone can do this at any time without holding up a frame: with targets
   * of another size it has some fourteen pictures to set up, and over a hundred lists that name them. All that is made from the scene keeps its size.
   */
  narrow(k: number): void {
    const { x, y } = this.room.value as Vector2, w = Math.max(16, Math.round(x * k)), h = Math.max(16, Math.round(y * k)); this.share = this.most * k; this.u.tight.value = -2 / this.share ** 2;
    this.size.set(w, h); this.full.value.set(w, h); this.scene.viewport.set(0, 0, w, h);
  }

  private draw(m: NodeMaterial, to: RenderTarget | null): void { this.quad.material = m; this.renderer.setRenderTarget(to); this.quad.render(this.renderer); }

  /** Leaves out everything after the scene but the film itself, to see what it costs. */
  plain = false;

  /** How much of the sun gets through to dazzle the lens. */
  glare = 1;
  /** Times the streaks were drawn. The first two are for nothing, so that their shader is not built in play. */
  private ready = 0; private warm = 2; private first: Scene | null = null;
  render(scene: Scene, camera: PerspectiveCamera, sun: Vector3, time: number): void {
    this.first ??= scene; const r = this.renderer, u = this.u, j = this.jobs;
    if (this.blending) { const [x, y] = stepAside(this.turn, this.size.x, this.size.y, this.share); u.aside.value.set(-x, y); u.sharp.value = this.share < 1 ? this.crisp : 1.3; u.turn.value = this.share < 1 ? (this.turn % 64) * 5.588238 : 0; u.loose.value = this.share < 1 ? 1.5 : 0; }
    r.setRenderTarget(this.scene); try { r.render(scene, camera); } finally { rest(); }
    const e = camera.projectionMatrix.elements;
    // Distance is k / (z + j) for the projection three makes.
    u.clip.value.set(e[10], e[14]); u.unproject.value.copy(camera.projectionMatrixInverse); u.project.value.copy(camera.projectionMatrix); u.aspect.value = this.size.x / this.size.y; u.time.value = (time * 60) % 97; u.sunView.value.copy(sun).transformDirection(camera.matrixWorldInverse);
    if (this.plain) { u.beams.value = 0; if (this.blending) this.settle(scene, camera); this.draw(j.show, null); return; }
    const lens = this.lens.y > 0;
    const at = SCRATCH.copy(sun).multiplyScalar(1000).add(camera.position), facing = sun.dot(camera.getWorldDirection(AHEAD)); at.project(camera); u.sunAt.value.set(at.x * 0.5 + 0.5, 0.5 - at.y * 0.5, this.nightMap ? 0 : Math.max(0, facing) * this.glare); this.lamp.world.value.copy(camera.matrixWorld);
    // The beams fade out as the sun leaves the picture. Both passes run in the first frames whatever the view, so that no shader is built in play.
    const { mood } = this, on = scene === this.first ? mood.x * u.sunAt.value.z * fade(0.35, 0.85, facing) * (0.04 + 0.06 * mood.z + 0.06 * mood.y) : 0; u.beams.value = on;
    if (on > 0.001 || this.warm > 0) { this.warm--; this.draw(j.gather, this.beams[0]); this.draw(j.spread, this.beams[1]); }
    u.late.value = this.blending ? 0 : 1; if (this.blending) this.settle(scene, camera);
    if (this.steps || lens) this.draw(j.flat, this.flat);
    if (this.steps) { this.draw(j.occlude, this.rawShade); this.draw(j.smooth, this.shade); this.before.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.eyeBefore.value.copy(camera.position); this.shadeOn.value = 1; }
    this.downs.forEach((m, i) => this.draw(m, this.glow[i])); for (let i = LEVELS - 2; i >= 0; i--) this.draw(this.ups[i], this.glowUp[i]);
    if (lens) this.draw(j.blur, this.soft);
    const { strength, travel, cart } = this.rush, f = this.fast; f.much.value = strength;
    if (strength || this.ready < 2) { this.ready++; f.travel.value.copy(travel); f.cart.value.copy(cart); this.draw(j.streak, this.streaks); }
    this.draw(j.show, null);
  }
  /** Blends the scene just drawn with the picture before it, each point found again by where it was then. */
  private settle(scene: Scene, camera: PerspectiveCamera): void {
    const { was } = this, ahead = camera.getWorldDirection(AHEAD), [to, from] = this.turn++ % 2 ? [this.past[1], this.past[0]] : this.past;
    // A jump to another view has no picture before it.
    this.kept.value = was.scene === scene && was.eye.distanceTo(camera.position) < JUMP && was.ahead.dot(ahead) > 0.8 ? 1 : 0;
    // The first pictures after a cut count for more, so that it fills in at once.
    this.age = this.kept.value ? this.age + 1 : 0; this.u.young.value = 1 / (this.age + 1);
    NOW.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.again.value.copy(NOW).invert().premultiply(was.view); was.view.copy(NOW); was.eye.copy(camera.position); was.ahead.copy(ahead); was.scene = scene;
    this.older.value = from.texture; this.draw(this.share < 1 ? this.jobs.rise : this.jobs.settle, to); this.picture.value = to.texture; this.u.laid.value = 1;
  }
  /** Whether the sky or the ground of the last picture came out black. Both are looked at along one line across it. */
  async dark(): Promise<boolean> {
    const from = this.blending ? this.past[this.turn % 2 ? 0 : 1] : this.scene, { width: w, height: h } = from, lit = async (y: number): Promise<boolean> => {
      const p = await this.renderer.readRenderTargetPixelsAsync(from, 0, Math.floor(h * y), w, 1); let n = 0;
      // Ten bits a colour, of which the lowest may be grain.
      if (p instanceof Uint32Array) { for (let i = 0; i < w; i++) if (p[i] & 0x3fcff3fc) n += 3; } else for (let i = 0; i < w * 4; i++) if (i % 4 < 3 && p[i] && !((p[i] as number & 0x7c00) === 0x7c00)) n++; return n > w * 0.1;
    };
    return !(await lit(0.15) && await lit(0.85));
  }
  /** The share of the leaves in the scene just drawn that were missed by their light, or nothing where too few are to be seen to tell. */
  async missed(): Promise<number | null> {
    const p = await this.renderer.readRenderTargetPixelsAsync(this.scene, 0, 0, this.size.x, this.size.y) as Uint16Array; let red = 0, lit = 0;
    // Half floats in a row, of which 0x5640 is 100. No leaf is half as bright.
    for (let i = 0; i < p.length; i += 4) if (p[i] > 0x5640 && p[i] < 0x8000) red++; else if (p[i + 1]) lit++; return red + lit > 200 ? red / (red + lit) : null;
  }
  dispose(): void { this.nightMap?.dispose(); for (const t of [this.scene, ...this.past, this.flat, this.rawShade, this.shade, this.soft, this.streaks, ...this.beams, ...this.glow, ...this.glowUp]) t.dispose(); }
}
const fade = (lo: number, hi: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - lo) / (hi - lo))); return t * t * (3 - 2 * t); };
const SCRATCH = new Vector3(), AHEAD = new Vector3(), PIXEL = new Vector2(), NOW = new Matrix4();
/** The camera never travels this far in one frame, in metres. */
const JUMP = 6;
