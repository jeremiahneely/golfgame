import { type BufferGeometry, DirectionalLight, type InstancedBufferGeometry, type InstancedMesh, Object3D, SkinnedMesh, Vector2, Vector3, type OrthographicCamera } from 'three';
import { type DepthTexture, type DirectionalLightShadow, type Mesh, type Renderer, RenderTarget, type Scene } from 'three/webgpu';
import { type Node, Fn, If, Loop, cos, cameraPosition, clamp, float, ivec2, max, min, mix, positionWorld, shadow, sin, smoothstep, sqrt, texture, textureLoad, uniform, vec2, vec3, wgslFn } from './tsl';
import { simpler } from '../../actors/body';
import { grain } from './steady';

/** Layers that only one shadow map sees, for things that cast a simpler shape than they show. */
export const CASTS = { near: 8, wide: 9 };
const ACTOR = 5, STILL = 7;

/** Stands in for a light, because each shadow map wants one of its own to be aimed by. */
class Lamp extends Object3D { readonly target = new Object3D(); shadow!: DirectionalLightShadow }

/** How many triangles go into a map that is being redrawn behind the one on show, in one frame. */
const SLICE = 80000;
/** How many triangles a mesh draws. */
export const triangles = (o: Object3D, g: BufferGeometry): number => {
  const all = g.index?.count ?? g.getAttribute('position')?.count ?? 0, several = (g as InstancedBufferGeometry).isInstancedBufferGeometry ? (g as InstancedBufferGeometry).instanceCount : 1;
  return (Math.min(all, g.drawRange.count) / 3) * ((o as InstancedMesh).isInstancedMesh ? (o as InstancedMesh).count : several);
};
/** Lets through, each frame, the next things of a scene up to a number of triangles, until each has had its turn. The first always goes, however large it is. */
export class Turns {
  private readonly had = new Set<object>(); private readonly now = new Set<object>(); private spent = 0;
  /** Set when something had to wait for the next frame. */
  more = false;
  start(): void { this.spent = 0; this.more = false; this.now.clear(); }
  next(o: object, cost: number, most: number): boolean {
    if (this.now.has(o)) return true; if (this.had.has(o)) return false;
    if (this.spent && this.spent + cost > most) { this.more = true; return false; }
    this.had.add(o); this.now.add(o); this.spent += cost; return true;
  }
}
/* eslint-disable @typescript-eslint/no-explicit-any */
type Shadow = { shadowMap: RenderTarget; renderShadow(frame: { renderer: Renderer; scene: Scene }): void };

/** One shadow map: a square of ground seen from the sun. */
class Map {
  readonly lamp = new Lamp();
  readonly node: Node;
  /** Set while there is anything in it. */
  readonly on = uniform(1);
  readonly width: Node; private readonly depth: Node;
  constructor(light: DirectionalLight, pixels: number, public half: number, private readonly range: number, taps: Node, soft: number, bias: number, lean: boolean) {
    const s = this.lamp.shadow = light.shadow.clone() as unknown as DirectionalLightShadow, eye = s.camera as OrthographicCamera;
    s.mapSize = new Vector2(pixels, pixels); s.autoUpdate = false; s.needsUpdate = true; s.bias = -bias / range; s.normalBias = bias * 0.8;
    eye.left = eye.bottom = -half; eye.right = eye.top = half; eye.near = 0.5; eye.far = range; eye.updateProjectionMatrix();
    this.width = uniform(half * 2); this.depth = uniform(range);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (s as any).filterNode = filter(this.width, this.depth, taps, soft, lean);
    this.node = shadow(this.lamp, s); const own = this.node as unknown as Shadow, whole = own.renderShadow.bind(own); own.renderShadow = (f) => { if (this.turns) this.part(own, f.renderer, f.scene); else whole(f); };
  }
  /** What the next picture is drawn from, and how far it has come. Until it is finished the last one stays on show. */
  private readonly to = new Lamp(); private turns: Turns | null = null; private behind: RenderTarget | null = null;
  get busy(): boolean { return !!this.turns; }
  /** Draws the next few things. All of them at once are more work than a whole ordinary frame, and made the picture stutter on a phone at every few steps. */
  private part(own: Shadow, renderer: Renderer, scene: Scene): void {
    const s = this.lamp.shadow, turns = this.turns!, shown = own.shadowMap, { width, height } = s.mapSize; let to = this.behind;
    if (!to || to.width !== width) { to?.dispose(); to = this.behind = new RenderTarget(width, height, { count: 0 }); const d = to.depthTexture = (shown.depthTexture as DepthTexture).clone(); d.name = 'Shadow / Behind'; d.image = { width, height, depth: 1 }; d.compareFunction = shown.depthTexture!.compareFunction; }
    const draw = renderer.getRenderObjectFunction() as any, clears = renderer.autoClear; turns.start();
    renderer.setRenderObjectFunction(((o: Mesh, sc: Scene, c: any, g: BufferGeometry, ...rest: any[]) => { if (o.castShadow && turns.next(o, triangles(o, g), SLICE)) draw(o, sc, c, g, ...rest); }) as any);
    s.updateMatrices(this.to as any); renderer.setRenderTarget(to); renderer.autoClear = !this.begun; renderer.render(scene, s.camera); renderer.autoClear = clears; this.begun = true;
    if (!turns.more) { renderer.copyTextureToTexture(to.depthTexture!, shown.depthTexture!); this.place(this.to.position, this.to.target.position); this.turns = null; }
    s.updateMatrices(this.lamp as any);
  }
  private begun = false;
  private place(from: Vector3, at: Vector3): void { const { lamp } = this; lamp.position.copy(from); lamp.target.position.copy(at); lamp.updateMatrixWorld(); lamp.target.updateMatrixWorld(); }
  dispose(): void { this.lamp.shadow.dispose(); this.behind?.dispose(); }
  get eye(): OrthographicCamera { return this.lamp.shadow.camera as OrthographicCamera; }
  resize(pixels: number): void { this.turns = null; this.lamp.shadow.mapSize.set(pixels, pixels); this.redraw(); }
  redraw(): void { this.lamp.shadow.needsUpdate = true; }
  /**
   * Centres it on a spot. The centre moves in whole pixels, so a still leaf keeps its shadow's edge. With `slowly` the map is redrawn over several frames, and moves when it is done:
   * call `redraw` in each of them while it is `busy`.
   */
  aim(at: Vector3, sun: Vector3, slowly = false): void {
    const across = ACROSS.set(sun.z, 0, -sun.x).normalize(), up = UP.crossVectors(sun, across).normalize(), texel = (this.half * 2) / this.lamp.shadow.mapSize.x, to = this.to.target.position.copy(at);
    for (const axis of [across, up]) { const v = to.dot(axis); to.addScaledVector(axis, Math.round(v / texel) * texel - v); }
    this.to.position.copy(to).addScaledVector(sun, this.range / 2); this.to.updateMatrixWorld(); this.to.target.updateMatrixWorld(); this.begun = false;
    this.turns = slowly ? new Turns() : null; if (!slowly) this.place(this.to.position, to); this.redraw();
  }
}
const ACROSS = new Vector3(), UP = new Vector3(), AT = new Vector3();

/** Marks the material whose shadows are looked at closest, the ground's, which keeps the full filter on phones too. */
export const GROUND = 'ground';
type Seen = { object: Object3D; material: { transparent: boolean; userData: Record<string, unknown>; receivedShadowPositionNode?: Node } };

/**
 * The sun is a disc, so a shadow is crisp where it touches what casts it and spreads the further it falls. This is written out anew for every map in every material,
 * and a phone took the best part of a minute to build them all. So there (`lean`) only the ground near by works out how far each shadow fell; the rest have an even, narrow edge.
 */
const filter = (width: Node, depth: Node, taps: Node, soft: number, lean: boolean): Node => Fn(({ depthTexture, shadowCoord, shadow: s }: { depthTexture: Node; shadowCoord: Node; shadow: DirectionalLightShadow }, builder: Seen) => {
  // Under a low sun a map's square of ground runs on past the far end of what it can measure, where the number goes below nothing.
  // Held just above it, such ground is lit unless something in the map stands in the way.
  const at = vec3(shadowCoord.xy, max(shadowCoord.z, 1e-6));
  if (lean && !(builder.material.userData[GROUND] && soft < 0.08)) {
    const here = at.toVar(), a = grain(builder).mul(6.2832).toVar(), r = max(float(0.02).div(width), float(0.75).div(float(s.mapSize.x)));
    const d = vec2(cos(a), sin(a)).mul(r).toVar(), e = vec2(d.y, d.x.negate()).mul(0.55).toVar(), look = (o: Node): Node => texture(depthTexture, here.xy.add(o)).compare(here.z);
    return look(d).add(look(d.negate())).add(look(e)).add(look(e.negate())).mul(0.25);
  }
  const size = float(s.mapSize.x).toVar(), here = at.toVar(), spin = grain(builder).mul(6.2832).toVar();
  const reach = min(float(soft * 9).div(width), 0.02), found = float(0).toVar(), gap = float(0).toVar();
  // On a phone some twenty frames make one picture, each with its grain turned, so few looks a frame are enough.
  const looks = lean ? 3 : 5;
  Loop(looks, ({ i }: { i: Node }) => {
    const a = float(i).mul(2.4).add(spin), r = sqrt(float(i).add(0.5).div(looks)).mul(reach), at = here.xy.add(vec2(cos(a), sin(a)).mul(r));
    const z = textureLoad(depthTexture, ivec2(clamp(at, 0, 0.9999).mul(size))).r.toVar();
    // The nearer to the sun, the larger the number.
    If(z.greaterThan(here.z), () => { found.addAssign(1); gap.addAssign(z.sub(here.z)); });
  });
  const lit = float(1).toVar();
  If(found.greaterThan(0), () => {
    const spread = max(gap.div(found).mul(depth).mul(0.022).add(0.012), width.div(size).mul(0.75)).div(width).toVar(), sum = float(0).toVar();
    Loop({ start: 0, end: taps, type: 'int', condition: '<' }, ({ i }: { i: Node }) => {
      const a = float(i).mul(2.4).add(spin), r = sqrt(float(i).add(0.5).div(float(taps))).mul(min(spread, float(soft * 14).div(width)));
      sum.addAssign(texture(depthTexture, here.xy.add(vec2(cos(a), sin(a)).mul(r))).compare(here.z));
    });
    lit.assign(sum.div(float(taps)));
  });
  return lit;
});

/**
 * The sun and everything that stands in its way: a sharp map near the player, a wide one round it, one for each thing that moves,
 * drifting clouds, and past all of them the shade of trees worked out when the course was loaded.
 */
export class Sunlight {
  readonly light: DirectionalLight;
  readonly near: Map; readonly wide: Map;
  /** Drift of the clouds in x and z, how dark their shadows are, and the distance at which they start. */
  readonly cloud = uniform(0.55); readonly drift = uniform(new Vector2());
  private readonly movers: { object: Object3D; map: Map; lift: number; size: number; drawn: string }[] = [];
  private readonly spare: Map[];
  /** How many times each pixel looks into a shadow map, near and far. */
  private readonly taps = uniform(9, 'int'); private readonly tapsFar = uniform(6, 'int');
  /** What moves has no frames before it to even its shadow out, so each pixel looks more often. Only the soft edge of a shadow does, a small part of the picture. */
  private readonly tapsOwn = uniform(16, 'int');
  private readonly spot = new Vector3(1e9, 0, 0); private readonly far = new Vector3(1e9, 0, 0);

  /** Across and along the squares of ground that the maps cover. */
  private readonly x = uniform(new Vector3()); private readonly y = uniform(new Vector3());
  /** Turns everything to where the sun stands now, in its light of the moment. */
  shine(color: DirectionalLight['color'], power: number, clouds: number): void {
    const l = this.light; l.color.copy(color); l.intensity = power; this.cloud.value = clouds; l.position.copy(this.sun).multiplyScalar(200); l.updateMatrixWorld();
    this.x.value.set(this.sun.z, 0, -this.sun.x).normalize(); this.y.value.crossVectors(this.sun, this.x.value).normalize(); this.stale();
  }

  constructor(private readonly scene: Object3D, private readonly sun: Vector3, color: DirectionalLight['color'], power: number, pixels: number, actor: number, taps: number, lean: boolean, distant: (p: Node) => Node) {
    this.soften(taps); const l = this.light = new DirectionalLight(color, power); l.castShadow = true; l.layers.enableAll(); l.position.copy(sun).multiplyScalar(200);
    this.near = new Map(l, pixels, 34, 170, this.taps, 0.03, 0.05, lean); this.wide = new Map(l, pixels, 150, 460, this.tapsFar, 0.08, 0.16, lean);
    this.near.eye.layers.set(STILL); this.wide.eye.layers.set(STILL); this.near.eye.layers.enable(CASTS.near); this.wide.eye.layers.enable(CASTS.wide);
    // Shaders are built once, so the maps of things that join later exist from the start.
    this.spare = [0, 1].map((i) => { const m = new Map(l, actor, 2.4, 14, this.tapsOwn, 0.012, 0.012, lean); m.eye.layers.set(ACTOR + i); m.on.value = 0; m.lamp.shadow.needsUpdate = false; return m; });
    scene.add(l, l.target); for (const m of [this.near, this.wide, ...this.spare]) scene.add(m.lamp, m.lamp.target);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (l.shadow as any).shadowNode = this.shade(distant, lean); this.shine(color, power, this.cloud.value);
  }

  private shade(distant: (p: Node) => Node, lean: boolean): Node {
    return Fn((builder: Seen) => {
      const all = float(1).toVar(); If(this.off.lessThan(0.5), () => { all.assign(this.lit(distant, lean, builder)); }); return all;
    })();
  }
  /** Set by `?bench` to leave the shadows out and see what looking them up costs. */
  readonly off = uniform(0);
  private lit(distant: (p: Node) => Node, lean: boolean, builder: Seen): Node {
      // A flat picture of a tree says where in the crown each leaf really is.
      const p = builder.material.receivedShadowPositionNode ?? positionWorld, off = (m: Map): Node => { const c = uniform(new Vector3()).onRenderUpdate(() => m.lamp.target.position); return p.sub(c); };
      const { x, y } = this;
      const inside = (m: Map): Node => { const d = off(m).toVar(); return max(d.dot(x).abs(), d.dot(y).abs()).mul(2).div(m.width); };
      const lit = float(1).toVar(), n = inside(this.near).toVar(), w = inside(this.wide).toVar();
      If(n.lessThan(0.97), () => { lit.assign(this.near.node); });
      If(n.greaterThan(0.86).and(w.lessThan(0.99)), () => { lit.assign(mix(lit, this.wide.node, smoothstep(0.86, 0.97, n))); });
      If(w.greaterThan(0.9), () => { lit.assign(mix(lit, distant(p), smoothstep(0.9, 0.99, w))); });
      // Golfers and carts cast none into the crowns of trees that anyone would notice.
      if (!(lean && builder.material.receivedShadowPositionNode)) for (const m of this.spare) If(m.on.greaterThan(0.5).and(inside(m).lessThan(0.98)), () => { lit.assign(min(lit, m.node)); });
      const away = smoothstep(60, 240, p.xz.distance(cameraPosition.xz)).toVar();
      If(away.greaterThan(0), () => { lit.mulAssign(float(1).sub(clouds(p.xz.add(this.drift).div(230)).mul(this.cloud).mul(away))); });
      return lit;
  }

  /** Gives something that moves a map of its own. `size` is how many metres it covers, `lift` how far above the object's foot it is centred. */
  add(object: Object3D, size: number, lift: number): void {
    const i = this.movers.length, map = this.spare[i]; if (!map) return;
    const e = map.eye; map.half = size / 2; map.width.value = size; e.left = e.bottom = -size / 2; e.right = e.top = size / 2; e.updateProjectionMatrix();
    const bodies: SkinnedMesh[] = [];
    object.traverse((o) => { if (o.castShadow) { o.layers.enable(ACTOR + i); o.layers.disable(STILL); o.userData.mover = true; if ((o as SkinnedMesh).isSkinnedMesh) bodies.push(o as SkinnedMesh); } });
    // A body is drawn twice, and its shadow is a few hundred spots across. A simpler shape casts the same one.
    for (const of of bodies) {
      const by = new SkinnedMesh(simpler(of.geometry), of.material); by.bind(of.skeleton, of.bindMatrix); by.name = of.name; by.castShadow = true; by.receiveShadow = of.receiveShadow; by.frustumCulled = false; by.userData.mover = true; by.layers.set(ACTOR + i);
      of.userData.casts = of.layers.mask; of.layers.disable(ACTOR + i); of.parent!.add(by); this.stand.push({ of, by });
    }
    this.movers.push({ object, map, lift, size, drawn: '' });
  }
  /** What casts each body's shadow in its place. */
  private readonly stand: { of: SkinnedMesh; by: SkinnedMesh }[] = [];
  indoors(_: Object3D, yes: boolean): void { if (yes) for (const m of this.movers) m.map.on.value = 0; }
  soften(taps: number): void { this.taps.value = taps; this.tapsFar.value = Math.max(4, taps - 3); this.tapsOwn.value = Math.max(16, taps); }
  resize(pixels: number, actor: number): void { this.near.resize(pixels); this.wide.resize(pixels); for (const m of this.spare) m.resize(actor); this.stale(); }
  /** Has everything drawn again. */
  stale(): void { this.spot.set(1e9, 0, 0); this.far.set(1e9, 0, 0); for (const m of this.movers) m.drawn = ''; }

  /** Marks what stands still, so that the two large maps leave out the things that have a map of their own. */
  private sortCasters(): void { this.scene.traverse((o) => { if (o.castShadow && !o.userData.mover && o.layers.isEnabled(0)) o.layers.enable(STILL); }); }

  /** Leaves every map as it was last drawn, for `?bench`. */
  still = false;
  /** Moves the maps with the eye. Nothing that stands still is drawn again until the eye has gone some way. `prepare` sets out what the trees cast. */
  update(eye: Vector3, ahead: Vector3, ground: number, parked: (o: Object3D) => boolean, prepare: (map: 'near' | 'wide', at: Vector3, half: number) => void): void {
    if (this.still) return; const flat = Math.hypot(ahead.x, ahead.z) || 1, ax = ahead.x / flat, az = ahead.z / flat;
    // Only one of the two large maps is redrawn at a time. A jump to somewhere else is drawn at once, as the old map says nothing about the new place.
    const { near, wide } = this; for (const m of [near, wide]) if (m.busy) m.redraw();
    AT.set(eye.x + ax * 16, ground, eye.z + az * 16); let gone = Math.hypot(AT.x - this.spot.x, AT.z - this.spot.z);
    if (gone > 9 && (gone > 40 || !(near.busy || wide.busy))) { this.spot.copy(AT); this.sortCasters(); prepare('near', AT, 34); near.aim(AT, this.sun, gone < 40); }
    AT.set(eye.x + ax * 70, ground, eye.z + az * 70); gone = Math.hypot(AT.x - this.far.x, AT.z - this.far.z);
    if (gone > 45 && (gone > 160 || !(near.busy || wide.busy))) { this.far.copy(AT); prepare('wide', AT, 150); wide.aim(AT, this.sun, gone < 160); }
    for (const { of, by } of this.stand) { by.geometry = simpler(of.geometry); by.visible = of.visible; }
    for (const m of this.movers) {
      const seen = m.object.visible && m.object.position.distanceToSquared(eye) < 140 ** 2; m.map.on.value = seen ? 1 : 0; if (!seen) continue;
      m.object.updateWorldMatrix(true, false); const key = parked(m.object) ? m.object.matrixWorld.elements.join() : ''; if (key && key === m.drawn) continue;
      m.drawn = key; m.object.getWorldPosition(AT); AT.y += m.lift; m.map.aim(AT, this.sun);
    }
  }
  dispose(): void { for (const m of [this.near, this.wide, ...this.spare]) m.dispose(); }
}

/** Soft noise for the clouds. The four corners of a cell are worked out together, because this is part of every lit shader. */
const NOISE: Node = wgslFn(/* wgsl */`
fn cloudNoise(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f); let k = vec2f(0.1031, 0.103);
  let a = fract(i * k); let b = fract((i + 1.0) * k); let x = vec4f(a.x, b.x, a.x, b.x); let y = vec4f(a.y, a.y, b.y, b.y);
  let d = x * (y + 33.33) + y * (x + 33.33); let h = fract((x + d + y + d) * (x + d)); let v = mix(h.xy, h.zw, u.y); return mix(v.x, v.y, u.x);
}`);
export const soft2 = (p: Node): Node => NOISE({ p });
/** 1 under the middle of a cloud. */
const clouds = Fn(([p]: Node[]) => smoothstep(0.5, 0.64, soft2(p).mul(0.6).add(soft2(p.mul(2.3).add(7)).mul(0.27)).add(soft2(p.mul(5.1).add(3)).mul(0.13))));
