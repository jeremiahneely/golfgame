import { FogExp2, type Light, Group, LinearSRGBColorSpace, Mesh, NoToneMapping, PCFShadowMap, PerspectiveCamera, Scene, Vector3, type Vector4, setConsoleFunction, type BufferAttribute, type Material, type Object3D, type Texture } from 'three';
import { PMREMGenerator, WebGPURenderer } from 'three/webgpu';
import { Unfit } from '../backend';
import type { Trial } from '../bench';
import type { Bar } from '../../course/bars';
import type { Course } from '../../course/course';
import type { Pin } from '../../course/data';
import type { Hole } from '../../course/hole';
import type { Assets } from '../assets';
import { AscentView } from '../ascent';
import { Balloons } from '../balloons';
import { createBars } from '../bars';
import { createBuildings } from '../buildings';
import { createCliffs } from '../cliffs';
import { Debris } from '../debris';
import { drawRatio, type Settings } from '../graphics';
import { Backlog } from '../pace';
import { neglected, groundUniforms, type GroundUniforms } from '../ground';
import { MiniGolfView } from '../minigolf';
import { PracticeGround } from '../practice';
import { AimGuide, BallView, Flag, SlopeBeads, Tracer, teeMarkers } from '../props';
import { createReeds } from '../reeds';
import type { Room } from '../room';
import { createHorizon, createTown } from '../scenery';
import { Cells } from '../cells';
import { Scrub } from '../scrub';
import { Lamps, nightLight } from '../lamps';
import type { Weather } from '../../course/weather';
import { Falling } from '../falling';
import { HAZE_DENSITY, airOf, lightOf, setAir, sunDirection } from '../sun';
import { Terrain } from '../terrain';
import type { Painter, View } from '../view';
import './cliffs';
import './ports-all';
import { GpuGrass } from './grass';
import { awaySince } from '../away';
import { Gauge } from './gauge';
import { Crew, crewAsked, crewCut, crewFailed, crewSize } from './crew';
import { Film } from './film';
import { Bundle } from './bundle';
import { readCounts } from './count';
import { Kept } from './kept';
import { groundNodes, terrainMaterial, treeShade, type GroundNodes } from './ground';
import { GpuMarks } from './marks';
import { evenNoise } from './noise';
import { GpuPonds } from './ponds';
import { outdoors } from './material';
import { keepShare, moves } from './steady';
import { dryIn } from '../actorShadow';
import { dress } from './ports';
import { GpuSea } from './sea';
import type { Body } from '../prairie';
import { Skylight, airFog, createSky } from './sky';
import { Sunlight } from './sunlight';
import { GpuTrees, sameEverywhere } from './trees';
import { builtinAOContext, builtinShadowContext, context, positionWorld } from './tsl';

/** Sunlight against skylight. The sun is a good deal stronger than in the WebGL picture, which is what makes shade look like shade. */
const SUN = 9.4, SKY = 0.98;

/** The same course as render/world.ts, drawn with WebGPU. Built only when the player asks for it, from a file of its own. */
export class GpuWorldView implements View {
  readonly backend = 'webgpu';
  readonly scene = new Scene(); readonly camera = new PerspectiveCamera(50, 1, 0.06, 60000);
  private readonly flag = new Flag(); private readonly others: Flag[];
  private readonly terrain: Terrain;
  readonly ball: BallView; readonly tracer = new Tracer(); readonly guide: AimGuide; readonly beads: SlopeBeads; readonly practice: PracticeGround; readonly debris: Debris; private readonly lamps: Lamps;
  readonly water: GpuPonds; private readonly sea: GpuSea | null;
  private readonly marks: GpuMarks; private readonly mini: MiniGolfView | null; private readonly scrub: Scrub; private readonly trees: GpuTrees; private grass: GpuGrass; private readonly balloons: Balloons | null; readonly ascent: AscentView | null;
  private readonly actors: Object3D[] = [];
  private readonly uniforms: GroundUniforms; private readonly ground: GroundNodes; private readonly kept: Kept; private readonly sun: Vector3; private readonly skylight: Skylight; private readonly falling: Falling; private readonly sunlight: Sunlight; readonly post: Film;
  private readonly pictures: Texture[] = [];
  private scale = 1; private readonly reedTime = { value: 0 }; time = 0;
  private readonly last = new Vector3(1e9, 0, 0);
  /** Called if the graphics device goes away. */
  lost: (why: string) => void = () => {};
  private readonly health: Health;
  /** Background helpers that build shaders while the course opens, where they are of use. */
  private crew: Crew | null = null;
  private readonly restore: () => void;

  /** Starts the device before building anything, so that a browser without a working one costs no more than the attempt. */
  static async open(canvas: HTMLCanvasElement, course: Course, assets: Assets, settings: Settings): Promise<GpuWorldView> {
    // Without `alpha` the browser need not blend the picture with the page behind it.
    const r = new WebGPURenderer({ canvas, antialias: false, depth: false, powerPreference: 'high-performance', reversedDepthBuffer: true, forceWebGL: false, alpha: false });
    await r.init();
    // Three quietly falls back to a WebGL of its own. This game has a better one.
    if (!(r.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend) { r.dispose(); throw new Error('no WebGPU device'); }
    const { device } = r.backend as unknown as { device: GPUDevice }, size = crewSize(), crew = size ? new Crew(device, size, crewAsked() !== null) : null;
    const health = new Health(r);
    try {
      const v = new GpuWorldView(r, course, assets, settings, health); v.crew = crew; return v;
    } catch (e) { crew?.end(); health.end(); r.dispose(); throw e; }
  }

  private constructor(readonly renderer: WebGPURenderer, private readonly course: Course, private readonly assets: Assets, private settings: Settings, health: Health) {
    const r = renderer, q = settings, { device } = r.backend as unknown as { device: GPUDevice }; sameEverywhere(device); this.bundle = new Bundle(device);
    this.health = health; health.broke = (why) => { if (this.crew?.working) crewFailed(); this.lost(why); };
    r.outputColorSpace = LinearSRGBColorSpace; r.toneMapping = NoToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = PCFShadowMap; r.info.autoReset = false;
    this.restore = keepNumbers(r); sendWhole(r); tellApart(r); keepShare(r); r.setClearColor(0x000000, 1); r.setPixelRatio(Math.min(devicePixelRatio, q.canvas)); dress(r, this.time_);
    this.post = new Film(r, 4, q.occlusion, airOf(course.data)); this.post.blend = true; this.post.crisp = q.crisp;
    this.sun = sunDirection(course.data);
    const sky = createSky(assets.tex.sky, course.data, this.sun); outdoors(airOf(course.data)); this.skylight = new Skylight(r, sky); this.scene.environment = this.skylight.texture; const day = lightOf(course.data); this.scene.environmentIntensity = SKY * day.ambient; this.scene.add(sky.mesh);
    // The sky that lights the shaded sides is taken by day; the one on show turns to dusk after.
    const night = nightLight(course); if (night) { this.post.night(night); sky.night.value = 1; }
    // Shared scenery asks for the haze's colour; the air itself is worked out in sky.ts.
    this.scene.fog = new FogExp2(day.haze.getHex(), HAZE_DENSITY); this.scene.fog.color.copy(day.haze); (this.scene as { fogNode?: unknown }).fogNode = airFog(course.data, course.height(course.pin.x, course.pin.z), !!course.data.look?.night);

    this.uniforms = groundUniforms(course, this.sun, true); (this.uniforms.uNoise.value as Texture).dispose(); this.uniforms.uNoise.value = evenNoise(q.compact ? 256 : 512); this.pictures.push(this.uniforms.uNoise.value as Texture); this.marks = new GpuMarks(course.wear, q.treeRange > 60 ? 1536 : 1024); Object.assign(this.uniforms, this.marks.uniforms); this.ground = groundNodes(this.uniforms);
    this.sunlight = new Sunlight(this.scene, this.sun, day.color, SUN * day.sun, q.shadow / 2, q.actor, taps(q), q.compact, treeShade(this.ground)); if (course.data.look?.balloons || night) this.sunlight.cloud.value = 0;
    const near = this.post.shadeAt(positionWorld).toVar('nearShade'); r.contextNode = context({ ...builtinAOContext(near.x).value, ...builtinShadowContext(near.y, this.sunlight.light).value });

    this.practice = new PracticeGround(course); this.others = [...course.holes, ...rangeFlags(course)].map(() => new Flag()); this.debris = new Debris(course, 700);
    this.kept = new Kept(r, this.ground); const soil = terrainMaterial(assets, course, this.uniforms, this.ground, q.compact ? 512 : 1024, q.compact, this.kept); this.pictures.push(...soil.pictures);
    this.terrain = new Terrain(course, soil.material as never, q.terrain); this.terrain.last = true; this.scene.add(this.terrain.group);
    this.scene.add(this.cells.cut(createHorizon(assets, this.uniforms, course)), this.cells.cut(createTown(course), Infinity, 2500), this.cells.within(createBuildings(course, assets)), createBars(course), createCliffs(course, assets, this.uniforms, q.compact));
    this.ball = new BallView(course, this.sun); this.guide = new AimGuide(course); this.beads = new SlopeBeads(course);
    this.scene.add(this.ball.group, this.flag.group, ...this.others.map((f) => f.group), this.cells.cut(teeMarkers(course), 400, 1500), this.tracer.mesh, this.guide.group, this.beads.mesh);
    this.water = new GpuPonds(course, this.uniforms, this.ground, this.sun, q.mirror); this.sea = course.data.sea === undefined ? null : new GpuSea(course, this.uniforms, this.ground, { x: 2, z: 1 }); for (const m of this.water.meshes) this.scene.add(m); if (this.sea) this.scene.add(this.sea.mesh);
    this.trees = new GpuTrees(r, course, assets, q.treeRange, q.card); this.grass = new GpuGrass(r, course, this.uniforms, this.ground, q.grass); this.scene.add(this.trees.group, this.grass.group);
    this.scrub = new Scrub(course, q.treeRange, assets.gorse, assets.brush);
    this.balloons = course.data.look?.balloons === true ? new Balloons(course, assets.course.horizon, this.sun, q.compact ? 220 : 340) : null; if (this.balloons) this.scene.add(this.balloons.group);
    this.ascent = course.data.look?.balloons === 'ascent' ? new AscentView(course, assets.course.horizon, this.sun) : null; if (this.ascent) this.scene.add(this.ascent.group);
    this.lamps = new Lamps(course); this.scene.add(this.lamps.group);
    this.scene.add(this.practice.group, this.debris.group, this.scrub.group, this.cells.cut(createReeds(course, q.grass, this.reedTime), Infinity, 2500));
    this.mini = course.mini && new MiniGolfView(course.mini); if (this.mini) this.scene.add(this.mini.group);
    this.falling = new Falling(q.compact); this.scene.add(this.falling.mesh);
    this.camera.layers.enable(1); this.guide.group.visible = false; this.beads.mesh.visible = false; this.movePin();
  }
  /** Seconds since the course opened, for anything that moves by itself. */
  private readonly time_ = { value: 0 };

  private readonly bundle: Bundle; private readonly cells = new Cells();
  place(o: Object3D): void { this.scene.add(this.cells.within(o)); }
  addActor(o: Object3D, size: number, lift: number): void { o.userData.dry = true; this.scene.add(o); this.actors.push(o); this.sunlight.add(o, size, lift); }
  parked: (o: Object3D) => boolean = () => false;
  before: ((r: Painter) => void) | null = null;
  /** Builds what a newcomer needs beside the running game, a piece at a time. */
  async join(o: Object3D): Promise<void> { o.updateMatrixWorld(true); const all = samples(o); for (let i = 0; i < all.length; i += 2) await this.prepare(all.slice(i, i + 2)); }

  /**
   * Hands a few things to the graphics card before they are first drawn: their shaders, shapes and pictures. Keep the lots small, so that a phone is
   * never asked to hold hundreds of half-built shaders at once.
   */
  private prepare(some: Object3D[], scene: Scene = this.scene): Promise<void> {
    // A stand-in parent that the real ones never hear of. Things out of sight or not shown yet are built too, or they would stop the game when they come.
    const r = this.renderer, lot = new Group(), were = some.map((o) => [o.visible, o.frustumCulled]), depth = r.depth, target = r.getRenderTarget(); lot.children = some; lot.matrixWorldAutoUpdate = false; lot.layers.enableAll();
    for (const o of some) { o.visible = true; o.frustumCulled = false; }
    // Three takes "has a depth buffer" from the canvas here, not from the target. Left at that, it would build every shader again for the first frame.
    // It lists what there is to do before it first pauses, so everything can go straight back.
    r.depth = true; r.setRenderTarget(this.post.target);
    try { return r.compileAsync(lot, this.camera, scene); } finally { r.setRenderTarget(target); r.depth = depth; some.forEach((o, k) => { [o.visible, o.frustumCulled] = were[k]; }); }
  }

  /** Scenery within `reach` metres of the hole that the graphics card has not been given yet, the nearest last. */
  private unseen(reach: number): Mesh[] {
    const { hole } = this.course, play = Array.from({ length: 9 }, (_, i) => hole.point((hole.total * i) / 8)), far = new Map<Mesh, number>(), at = new Vector3();
    this.scene.traverseVisible((o) => {
      const m = o as Mesh; if (!m.isMesh || !m.frustumCulled || this.given.has(m)) return; if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
      const { center, radius } = m.geometry.boundingSphere!; at.copy(center).applyMatrix4(m.matrixWorld); const d = Math.min(...play.map((p) => Math.hypot(p.x - at.x, p.z - at.z))) - radius; if (d < reach) far.set(m, d);
    });
    return [...far.keys()].sort((a, b) => far.get(b)! - far.get(a)!);
  }
  /** Scenery that the graphics card has not been given yet, and what it has been given. */
  private ahead: Mesh[] = []; private readonly given = new WeakSet<Object3D>(); private wait = 20; private giving = false;
  /**
   * Sends the scenery ahead of its first sight, a little at a time and the nearest to the hole first. All that comes into view when the camera follows a ball can be
   * twenty megabytes, and a phone stops for a second or two to take that in at once.
   */
  private send(): void {
    if (this.giving || --this.wait > 0) return; this.wait = 1;
    if (!this.ahead.length) { this.ahead = this.unseen(1500); if (!this.ahead.length) { this.wait = 90; return; } }
    const lot: Mesh[] = [], weight = (m: Mesh): number => [...Object.values(m.geometry.attributes), m.geometry.index].reduce((n, a) => n + (a?.array.byteLength ?? 0), 0); let bytes = 0;
    while (lot.length < 8 && this.ahead.length) { const m = this.ahead[this.ahead.length - 1]; if (!m.parent || this.given.has(m)) { this.ahead.pop(); continue; } const more = weight(m); if (lot.length && bytes + more > LOAD) break; this.ahead.pop(); this.given.add(m); lot.push(m); bytes += more; }
    // What is heavy by itself goes alone, and the frames after it get a rest.
    this.wait = Math.max(1, Math.ceil(bytes / LOAD));
    if (!lot.length) return; const done = () => { this.giving = false; }; this.giving = true; this.prepare(lot).then(done, done);
  }
  /**
   * Builds every shader ahead of time, which saves a stop at the first sight of each thing, and then draws the course once and looks at the
   * result. A phone's browser can accept all of this and still show nothing, and a black screen is worse than the WebGL picture.
   */
  async actorsReady(progress: (f: number) => void = () => {}, later: Object3D[] = []): Promise<void> {
    // Only the helpers can build beside the game. Without them, a shader built in play would stop it.
    const { health, crew } = this, rest = crew?.working ? later.flatMap((o) => samples(o)) : [], all = samples(this.scene, rest.length ? later : []), LOT = 6, SHADERS = 0.75; this.scene.updateMatrixWorld(true);
    const cut = crewCut(); if (cut) this.loading.push(cut);
    let since = performance.now(); const lap = (): string => { const now = performance.now(), took = now - since; since = now; return `${(took / 1000).toFixed(1)} s`; }, slow: { took: number; name: string }[] = [];
    await health.within(this.finished(), 'preparing the course'); this.loading.push(`Course handed over in ${lap()}`);
    for (let i = 0; i < all.length;) {
      // With helpers at work a lot is large, so that they seldom run out of work at the end of one. Three has no more than 16 on the way at a time.
      const from = performance.now(), many = !!crew?.working, lot = all.slice(i, i + (many ? LOT * 8 : LOT)); let made = 0;
      if (crew) crew.done = () => { progress((SHADERS * (i + Math.min(++made, lot.length - 1))) / all.length); };
      await health.within(briskly(() => this.prepare(lot)), 'building shaders', many ? PATIENCE * 2 : PATIENCE); slow.push({ took: performance.now() - from, name: lot.slice(0, LOT).map(called).join(' ') }); i += lot.length; progress((SHADERS * i) / all.length);
    }
    if (crew) crew.done = () => {};
    if (rest.length) for (const o of later) o.visible = false;
    health.check('building shaders'); this.loading.push(`${all.length} kinds of thing made ready in ${lap()}`, ...slow.sort((a, b) => b.took - a.took).slice(0, 4).map((s) => `${(s.took / 1000).toFixed(1)} s for ${s.name}`));
    const c = this.course, { centre } = c.hole, cam = this.camera, height = c.height(centre.x, centre.z);
    this.resize(innerWidth, innerHeight); cam.position.set(centre.x, height + 6, centre.z); cam.lookAt(c.pin.x, c.height(c.pin.x, c.pin.z) + 1, c.pin.z);
    for (let i = 0; i < 2; i++) { this.render(0.016, { windX: 2, windZ: 1 }); await health.within(this.finished(), 'drawing the first picture'); progress(SHADERS + (i + 1) * 0.12); }
    health.check('drawing the first picture'); this.loading.push(`First pictures drawn in ${lap()}`);
    // What stands along the hole goes over now, and the rest while the game runs.
    const near = this.unseen(60); for (const m of near) this.given.add(m); for (let i = 0; i < near.length; i += LOT * 2) { await health.within(briskly(() => this.prepare(near.slice(i, i + LOT * 2))), 'sending the scenery'); }
    if (await health.within(this.post.dark(), 'reading the first picture')) throw new Unfit('WebGPU drew only a black picture here, so WebGL draws instead.');
    await this.checkLeaves(); this.last.set(1e9, 0, 0); this.relight(); this.open = true;
    if (crew) void this.finish(crew, rest);
  }
  /** Trees are drawn in two steps that have to meet to the last digit (`Outline` in trees.ts). Where a device cannot do that they are drawn the slower way. */
  private async checkLeaves(): Promise<void> {
    const near = await this.missed(false), far = await this.missed(true), tell = (m: number | null): string => (m === null ? 'not seen' : `${(m * 100).toFixed(1)}%`); this.loading.push(`Leaves missed by their light: ${tell(near)}, far trees ${tell(far)}`); if (Math.max(near ?? 0, far ?? 0) < 0.01) return;
    const again = this.trees.eachByItself(); for (let i = 0; i < again.length; i += 4) await this.health.within(briskly(() => this.prepare(again.slice(i, i + 4))), 'building shaders'); this.loading.push('Leaves drawn the slower way');
  }
  /** The share of leaves that their light misses, on trees close by or on the pictures of them that stand far off. */
  private async missed(far: boolean): Promise<number | null> {
    const { scene, camera: cam, renderer: r } = this, ahead = cam.getWorldDirection(new Vector3()).setY(0).normalize(), to = cam.position.clone().add(ahead), turn = cam.quaternion.clone(), end = this.trees.rehearse(cam.position, ahead, far); if (!end) return null;
    const hidden = scene.children.filter((o) => o.visible && o !== this.trees.group && !(o as Light).isLight), target = r.getRenderTarget();
    try { for (const o of hidden) o.visible = false; cam.lookAt(to); cam.updateMatrixWorld(); r.setRenderTarget(this.post.target); r.render(scene, cam); return await this.health.within(this.post.missed(), 'looking at the leaves'); }
    finally { r.setRenderTarget(target); for (const o of hidden) o.visible = true; cam.quaternion.copy(turn); cam.updateMatrixWorld(); end(); }
  }
  /** Builds what the game could start without, a few things at a time, and sends the helpers home. */
  private async finish(crew: Crew, rest: Object3D[]): Promise<void> {
    const from = performance.now(); try { for (let i = 0; i < rest.length; i += 4) await this.prepare(rest.slice(i, i + 4)); } catch { /* then they are built when they are first seen */ }
    this.loading.push(`${rest.length} more in ${((performance.now() - from) / 1000).toFixed(1)} s, beside the game`, crew.report()); crew.end();
  }
  private open = false;
  readonly loading: string[] = [];
  roomLight(stage: Scene): { texture: Texture; dispose(): void } { const p = new PMREMGenerator(this.renderer), t = p.fromScene(stage, 0.04); p.dispose(); return t; }

  private room: Room | null = null;
  goIn(r: Room | null, who: Object3D): void { const was = this.room; this.room = r; if (r === was) return; (r ? r.scene : this.scene).add(who); this.sunlight.indoors(who, !!r); this.relight(); }
  /** Clubhouses whose shaders are built, and the one being built. */
  private readonly furnished = new WeakSet<Room>(); private furnishing: Room | null = null;
  indoorsReady(): boolean { return !!this.room && this.furnished.has(this.room); }
  /**
   * Builds the clubhouse's shaders a few at a time, as the course's were. Left to the first frame indoors, they are all built in one go, and Safari
   * ends its graphics process when that takes more than three seconds.
   */
  private async furnish(room: Room): Promise<void> {
    this.furnishing = room; room.scene.updateMatrixWorld(true); const all = samples(room.scene);
    try { for (let i = 0; i < all.length; i += 4) await this.prepare(all.slice(i, i + 4), room.scene); } catch { /* then they are built when they are first seen */ }
    this.furnished.add(room); if (this.furnishing === room) this.furnishing = null;
  }
  lookOut(r: Room, bar: Bar): void { r.lookOut(this.renderer as unknown as Painter, this.scene, bar, [...this.actors, this.guide.group, this.beads.mesh, this.tracer.mesh]); }

  movePin(): void {
    const c = this.course, range = rangeFlags(c), colour = (h: Hole, pin: Pin) => { const i = range.indexOf(h); return i < 0 ? h.flag ?? c.data.look?.flags?.[pin.third ?? 1] : c.data.practice.range!.targets[i].green !== undefined ? undefined : FLAGS[i % FLAGS.length]; };
    this.flag.place(c, c.pin, colour(c.hole, c.pin)); this.beads.place(); this.practice.setPin(c.pin);
    const rest = [...c.holes, ...range].filter((h) => Math.hypot(h.centre.x - c.hole.centre.x, h.centre.z - c.hole.centre.z) > 4);
    this.others.forEach((f, i) => { f.group.visible = i < rest.length; if (rest[i]) { const pin = rest[i].pins[1] ?? rest[i].pins[0]; f.place(c, pin, colour(rest[i], pin)); } });
    this.terrain.pierce(c.pin.x, c.pin.z); this.relight();
  }
  relight(): void { this.sunlight.stale(); }
  condition(poor: boolean): void { neglected(this.uniforms, this.course, poor); (this.ground.mownTint.value as Vector4).w = this.uniforms.uWorn.value + 2 * this.uniforms.uPoor.value; }
  weather(w: Weather, balloons: boolean): void {
    if (this.balloons) this.balloons.group.visible = balloons; this.falling.set(w); this.ball.seen(w.id === 'snow'); outdoors(airOf(this.course.data));
    if (!setAir(this.course.data, w)) return; const { light: day, clouds, look } = airOf(this.course.data);
    this.sunlight.shine(day.color, SUN * day.sun, 0.78 * clouds); this.scene.environmentIntensity = SKY * day.ambient; (this.scene.fog as FogExp2).color.copy(day.haze); this.post.glare = look.value.z ** 2; this.skylight.paint(); this.relight();
  }

  apply(next: Settings): void {
    const was = this.settings; this.settings = next; this.post.crisp = next.crisp; this.renderer.setPixelRatio(Math.min(devicePixelRatio, next.canvas));
    if (next.occlusion !== was.occlusion) this.post.occlusion = next.occlusion;
    if (next.shadow !== was.shadow || next.actor !== was.actor) { this.sunlight.resize(next.shadow / 2, next.actor); this.sunlight.soften(taps(next)); }
    if (next.terrain !== was.terrain) this.terrain.detail(next.terrain);
    if (next.grass !== was.grass) { this.scene.remove(this.grass.group); this.grass.dispose(); this.grass = new GpuGrass(this.renderer, this.course, this.uniforms, this.ground, next.grass); this.scene.add(this.grass.group); }
    if (next.mirror !== was.mirror) this.water.resize(next.mirror);
    this.scrub.range = this.trees.range = next.treeRange; this.last.set(1e9, 0, 0);
  }
  focus(distance: number | null, blur = 0.012): void {
    const l = this.post.lens; if (distance === null || !this.settings.lens) { l.y = Math.max(0, l.y - 0.0008); return; }
    l.x = l.y ? l.x + (distance - l.x) * 0.15 : distance; l.y = Math.min(blur, l.y + 0.0008);
  }
  fail(why: string): void { this.health.fail(why); }
  dispose(): void {
    this.lost = () => {}; this.crew?.end(); this.health.end(); const seen = new Set<Material>();
    this.scene.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); for (const m of [o.material].flat() as Material[]) seen.add(m); } }); for (const m of seen) m.dispose();
    for (const t of [...this.pictures, ...Object.values(this.assets.tex), ...Object.values(this.assets.golfer.tex), ...Object.values(this.assets.rock ?? {}), ...(this.assets.gorse ? [this.assets.gorse] : []), ...(this.assets.brush ? [this.assets.brush] : [])]) t.dispose();
    this.skylight.dispose(); this.sunlight.dispose(); this.marks.dispose(); this.kept.dispose(); this.trees.dispose(); this.grass.dispose(); this.water.dispose(); this.sea?.dispose(); this.post.dispose(); this.bundle.dispose(); this.renderer.dispose(); this.restore();
  }
  set painted(_metres: number) { /* its haze belongs to each material, and painted scenery asks for none */ }
  set double(k: number) { this.post.double = k; }
  get rush() { return this.post.rush; }
  set grid(v: number) { this.uniforms.uGrid.value = v; }

  private readonly fitted = { x: 0, y: 0 };
  resize(width: number, height: number): void {
    // Setting the canvas's size, even to what it was, wipes it and holds up the next frame.
    if (this.fitted.x !== width || this.fitted.y !== height) { this.fitted.x = width; this.fitted.y = height; this.renderer.setSize(width, height, false); }
    const { picture, share, pixels } = this.settings, part = share < 1, k = drawRatio({ pixelRatio: picture, pixels }, devicePixelRatio, width, height) * (part ? 1 : this.scale);
    // Where the scene is smaller than the picture, a phone that runs slow draws a smaller scene still, and the picture keeps its size.
    this.post.resize(width * k, height * k, part ? share : 1); if (part) this.post.narrow(this.scale);
    this.camera.aspect = width / height; this.camera.updateProjectionMatrix();
  }
  scaleResolution(k: number): void { this.scale = k; }
  stats(): ReturnType<View['stats']> { const { render: i, memory: m } = this.renderer.info as unknown as { render: { drawCalls: number; triangles: number }; memory: { geometries: number; textures: number; total: number } }; return { calls: i.drawCalls, triangles: i.triangles, geometries: m.geometries, textures: m.textures, bytes: m.total }; }
  /** Settles once the graphics card has done everything asked of it. */
  finished(): Promise<void> { return (this.renderer.backend as unknown as { device: GPUDevice }).device.queue.onSubmittedWorkDone().then(() => undefined); }
  drawn(): { x: number; y: number } { return this.post.size; }
  trials(): Trial[] {
    const hide = (name: string, things: Object3D[]): Trial => { let was: boolean[] = []; return { name, off: () => { was = things.map((o) => o.visible); for (const o of things) o.visible = false; }, on: () => { things.forEach((o, i) => { o.visible = was[i]; }); } }; };
    // Grass, water and trees set their own visibility every frame, so they leave the scene instead.
    const take = (name: string, things: Object3D[]): Trial => ({ name, off: () => { this.scene.remove(...things); }, on: () => { this.scene.add(...things); } });
    const known = new Set<Object3D>([this.trees.group, this.grass.group, this.terrain.group, ...this.actors, ...this.water.meshes, ...(this.sea ? [this.sea.mesh] : [])]);
    const { x, y } = this.post.whole, { share } = this.post, size = (name: string, k: number): Trial => ({ name, off: () => { this.post.resize(x * k, y * k, share); }, on: () => { this.post.resize(x, y, share); } }), nothing = this.scene.children.filter((o) => (o as Mesh).isMesh || (o as Group).isGroup);
    return [
      take('trees', [this.trees.group]), take('grass', [this.grass.group]), take('the ground', [this.terrain.group]), take('golfer and cart', this.actors), take('water', [...this.water.meshes, ...(this.sea ? [this.sea.mesh] : [])]),
      { name: 'reflections', off: () => { this.water.off = true; }, on: () => { this.water.off = false; } }, hide('everything else', nothing.filter((o) => !known.has(o))),
      { name: 'working out the turf', off: () => { this.uniforms.uPlain.value = 2; }, on: () => { this.uniforms.uPlain.value = 0; } }, { name: 'looking up shadows', off: () => { this.sunlight.off.value = 1; }, on: () => { this.sunlight.off.value = 0; } },
      { name: 'redrawing shadows', off: () => { this.sunlight.still = true; }, on: () => { this.sunlight.still = false; } }, { name: 'planting grass', off: () => { this.grass.rest = true; }, on: () => { this.grass.rest = false; } }, { name: 'frame blending', off: () => { this.post.blend = false; }, on: () => { this.post.blend = true; } }, { name: 'effects', off: () => { this.post.plain = true; }, on: () => { this.post.plain = false; } }, size('half the pixels', Math.SQRT1_2), size('nine tenths of the pixels', Math.sqrt(0.1)), take('anything at all', nothing),
    ];
  }
  /** Frames handed over and not yet drawn. Safari ends the whole graphics process when work has waited for three seconds. */
  private readonly backlog = new Backlog();
  busy(): boolean { return this.backlog.busy(); }
  chip(): number { return this.backlog.took; }
  private gauge_: Gauge | null = null;
  async gauge(): Promise<number> { const { device } = this.renderer.backend as unknown as { device: GPUDevice }; return (this.gauge_ ??= new Gauge(device)).time(); }

  /** Tall grass gives way to the golfer, the cart and a ball lying in it, and never stands between the eye and the golfer. */
  private part(eye: Vector3, dt: number, wind: { windX: number; windZ: number }): void {
    const [golfer, cart] = this.actors, ball = this.ball.mesh.position, bodies: Body[] = [];
    if (ball.y - this.course.height(ball.x, ball.z) < 0.3) bodies.push({ x: ball.x, z: ball.z, r: 0.5 });
    if (golfer?.visible) bodies.push({ x: golfer.position.x, z: golfer.position.z, r: 0.95 }); if (cart?.visible) bodies.push({ x: cart.position.x, z: cart.position.z, r: 2.1 });
    if (golfer?.visible && golfer.position.distanceTo(eye) < 14) FOCUS.copy(golfer.position).setY(golfer.position.y + 0.9); else FOCUS.copy(ball.distanceTo(eye) < 45 ? ball : eye);
    this.grass.update(this.camera, this.post.whole.y / (this.settings.share < 1 ? 1 : this.scale), this.time, dt, wind, bodies, FOCUS);
  }

  render(dt: number, wind: { windX: number; windZ: number }): void { this.bundle.frame(() => { this.picture(dt, wind); }); readCounts(this.renderer); }
  private picture(dt: number, wind: { windX: number; windZ: number }): void {
    const cam = this.camera, r = this.renderer; r.info.reset();
    this.time += dt; this.reedTime.value = this.time_.value = this.uniforms.uSeaTime.value = this.time; cam.updateMatrixWorld();
    if (this.room) { this.room.update(dt); if (!this.furnished.has(this.room)) { if (this.room.ready && this.furnishing !== this.room) void this.furnish(this.room); return; } this.post.render(this.room.scene, cam, cam.getWorldDirection(AHEAD).negate(), this.time); return; }
    const pixel = (2 * Math.tan((cam.fov * Math.PI) / 360)) / Math.max(1, r.domElement.clientHeight);
    this.flag.update(this.time, wind.windX, wind.windZ, cam.position, pixel); if (this.beads.mesh.visible) this.beads.update(this.time);
    for (const f of this.others) f.update(this.time, wind.windX, wind.windZ, cam.position, pixel);
    this.terrain.update(cam, cam.position.distanceToSquared(this.last) > 400); this.last.copy(cam.position);
    const ahead = cam.getWorldDirection(AHEAD), flat = Math.hypot(ahead.x, ahead.z) || 1; this.marks.follow(r, cam.position.x, cam.position.z, ahead.x / flat, ahead.z / flat);
    this.kept.follow(cam.position, cam.position.y - this.course.height(cam.position.x, cam.position.z));
    this.lamps.update(cam); this.cells.look(cam.position); this.practice.look(cam.position); this.mini?.update(cam.position); this.debris.update(dt, cam); this.scrub.update(cam.position, FOCUS); this.balloons?.update(cam.position, this.time); this.ascent?.update(cam, this.time);
    this.part(cam.position, dt, wind); this.trees.update(cam.position, this.time, cam, this.post.whole.y);
    this.sunlight.drift.value.set(this.time * 3.1, this.time * 1.4);
    this.sunlight.update(cam.position, ahead, this.course.height(cam.position.x, cam.position.z), this.parked, (map, at, half) => this.trees.cast(map, at, half, this.sun));
    this.falling.update(dt, cam, this.post.whole.y); this.sea?.update(cam.position); this.water.update(r, this.scene, cam, this.time, wind, this.settings.mirror < 1000 ? 2 : 1);
    this.before?.(r as unknown as Painter);
    this.post.render(this.scene, cam, this.sun, this.time); if (this.open) this.send(); this.backlog.sent(this.finished());
  }
}
/** How finely shadows are softened: the lower the level, the fewer looks. */
const taps = (q: Settings): number => (q.share < 1 ? 3 : q.shadow <= 1536 ? 4 : q.shadow <= 2048 ? 5 : q.compact ? 6 : 9);
const AHEAD = new Vector3(), FOCUS = new Vector3();
const FLAGS = ['#c92f25', '#f2efe2', '#2456a8', '#f2c81a', '#1d1e22', '#e8762c'];
const rangeFlags = (c: Course): readonly Hole[] => c.areas.find((a) => a.kind === 'range')?.holes ?? [];

/**
 * Three works out a shader once for everything of one material and one kind of shape, and takes it from a list after that. What moves or stays dry has a shader of its own here,
 * which three cannot know, so it is told apart in the name. For the list to work at all a material must not change while its shader is worked out: three counts every field of it
 * but those that begin with a line (`_lies` in material.ts).
 */
function tellApart(r: WebGPURenderer): void {
  type Drawn = { object: Object3D; initialCacheKey: number }; const names = new WeakMap<Drawn, string>();
  (r as unknown as { _nodes: { getForRenderCacheKey(o: Drawn): unknown } })._nodes.getForRenderCacheKey = (o) => { let n = names.get(o); if (!n) names.set(o, n = `${o.initialCacheKey}${dryIn(o.object) ? 'd' : moves(o.object) ? 'm' : ''}`); return n; };
}
/**
 * Three sends each changed number of a uniform buffer by itself. The buffers are small and every upload costs far more than its bytes, above all in
 * Safari, so a buffer with more than one change goes in one piece.
 */
function sendWhole(r: WebGPURenderer): void {
  const backend = r.backend as unknown as { updateBinding(b: { updateRanges: unknown[]; clearUpdateRanges(): void }): void }, send = backend.updateBinding.bind(backend);
  backend.updateBinding = (b) => { if (b.updateRanges.length > 1) b.clearUpdateRanges(); send(b); };
}

/**
 * WebGPU has no 8 or 16 bit whole numbers in a vertex, so Three widens them in place, in models that every course and both renderers share.
 * WebGL then reads the bones wrongly and the golfer is not drawn. This remembers what they were, and returns a function that puts them back.
 */
function keepNumbers(r: WebGPURenderer): () => void {
  type Numbers = Pick<BufferAttribute, 'array' | 'itemSize'>;
  const backend = r.backend as unknown as { createAttribute(a: Numbers & { data?: Numbers }): void }, make = backend.createAttribute.bind(backend), before = new Map<Numbers, Numbers>();
  backend.createAttribute = (a) => {
    const own = a.data ?? a, { array, itemSize } = own; make(a);
    if (own.array !== array && !before.has(own)) before.set(own, { array, itemSize });
  };
  return () => { for (const [own, was] of before) Object.assign(own, was); before.clear(); };
}

/** A short name for a thing, for the loading times. */
const called = (o: Object3D): string => { const m = [(o as Mesh).material].flat()[0]; return o.name || o.parent?.name || `${m.name || m.type.replace(/^Mesh|Material$/g, '')}${m.id}`; };

/** One thing of each kind that needs a shader of its own: a material, on a mesh of a certain make. Leaves out all that is in `but`. */
function samples(scene: Object3D, but: Object3D[] = []): Object3D[] {
  const found = new Map<string, Object3D>(), left = new Set<Object3D>(); for (const b of but) b.traverse((o) => { left.add(o); });
  scene.traverse((o) => {
    if (left.has(o)) return;
    const { material, geometry } = o as Mesh; if (!material || !geometry) return;
    const { type, receiveShadow } = o, many = (o as { isInstancedMesh?: boolean }).isInstancedMesh, colours = !!(o as { instanceColor?: unknown }).instanceColor;
    const key = [type, many, colours, receiveShadow, [material].flat().map((m) => m.id), Object.entries(geometry.attributes).map(([n, a]) => n + a.itemSize)].join(); if (!found.has(key)) found.set(key, o);
  });
  return [...found.values()];
}

/**
 * Runs a build with a quick way to let the browser breathe. Three pauses often while it builds shaders, and where a browser has no `scheduler.yield`,
 * Safari for one, each pause waits for a whole frame.
 */
async function briskly<T>(build: () => Promise<T>): Promise<T> {
  const g = globalThis as { scheduler?: unknown }; if (g.scheduler) return build();
  const { port1, port2 } = new MessageChannel(), turns: (() => void)[] = []; port1.onmessage = () => turns.shift()?.();
  g.scheduler = { yield: () => new Promise<void>((done) => { turns.push(done); port2.postMessage(0); }) };
  try { return await build(); } finally { delete g.scheduler; port1.close(); }
}

/** Longest that any one step of opening a course may take before the graphics card counts as stuck. */
const PATIENCE = 60000;
/** How much scenery goes over in one frame, in bytes, short of a single thing that weighs more. */
const LOAD = 4e5;

/** Watches the graphics device: whether it is still there, and what it has complained about. */
class Health {
  broke: (why: string) => void = () => {};
  private down: string | null = null; private over = false; private readonly errors: string[] = [];
  private readonly stop: Promise<never>; private halt: (e: Error) => void = () => {};
  constructor(r: WebGPURenderer) {
    this.stop = new Promise<never>((_, no) => { this.halt = no; }); this.stop.catch(() => {});
    // Three passes over a loss that is called "destroyed", which is what Safari calls it when its graphics process crashes. So this asks the device itself.
    const { device } = r.backend as unknown as { device: GPUDevice };
    void device.lost.then((i) => this.fail(`The browser's graphics process stopped (${[i.reason, i.message].filter(Boolean).join(': ') || 'no reason given'}).`));
    setConsoleFunction((type, message, ...rest) => { if (type === 'error') this.note(message); console[type](message, ...rest); });
  }
  private note(text: string): void { if (this.errors.length < 8) this.errors.push(text.replace(/^THREE\.(WebGPURenderer: )?/, '').slice(0, 220)); }
  fail(why: string): void {
    if (this.over || this.down) return; this.down = `${why}${this.errors.length ? ` First error: ${this.errors[0]}` : ''}`;
    console.warn(`WebGPU stopped. ${this.down}`); this.halt(new Unfit(this.down)); this.broke(this.down);
  }
  /** Waits for a step of opening the course, unless the device goes away or never answers. */
  async within<T>(step: Promise<T>, doing: string, patience = PATIENCE): Promise<T> {
    // A phone holds everything up while the game is out of sight, so then the wait starts over.
    let timer = 0, from = performance.now(); const late = new Promise<never>((_, no) => { const wait = (): void => { timer = window.setTimeout(() => { if (awaySince(from)) { from = performance.now(); wait(); return; } no(new Unfit(`WebGPU got stuck while ${doing}.${this.errors[0] ? ` First error: ${this.errors[0]}` : ''}`)); }, patience); }; wait(); });
    try { return await Promise.race([step, late, this.stop]); } catch (e) { throw e instanceof Unfit ? Object.assign(new Unfit(`${e.message}${e.message.includes(doing) ? '' : ` It was ${doing}.`}`), { excused: e.excused }) : new Unfit(`WebGPU failed while ${doing}: ${e instanceof Error ? e.message : String(e)}`); } finally { clearTimeout(timer); }
  }
  check(doing: string): void { if (this.errors.length) throw new Unfit(`WebGPU reported ${this.errors.length} error${this.errors.length > 1 ? 's' : ''} while ${doing}. First error: ${this.errors[0]}`); }
  end(): void { this.over = true; setConsoleFunction(null as never); }
}
