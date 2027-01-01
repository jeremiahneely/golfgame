import {
  DirectionalLight, NoToneMapping, FogExp2, PCFShadowMap, PerspectiveCamera, PMREMGenerator, LinearSRGBColorSpace, Scene, Vector3, WebGLRenderTarget, WebGLRenderer, Mesh, type Material, type ShaderMaterial, type Texture,
} from 'three';
import type { Bar } from '../course/bars';
import type { Course } from '../course/course';
import type { Pin } from '../course/data';
import type { Hole } from '../course/hole';
import type { Camera, Object3D } from 'three';
import { ActorShadows } from './actorShadow';
import type { Assets } from './assets';
import { SHADE } from './gallery';
import { Grass } from './grass';
import { drawRatio, type Settings } from './graphics';
import { neglected, groundUniforms, terrainMaterial, type GroundUniforms } from './ground';
import { AimGuide, BallView, Flag, SlopeBeads, Tracer, teeMarkers } from './props';
import { PracticeGround } from './practice';
import { MiniGolfView } from './minigolf';
import { Post } from './post';
import { Debris } from './debris';
import { Marks } from './marks';
import { Prairie, type Body } from './prairie';
import { createReeds } from './reeds';
import { createCliffs } from './cliffs';
import { createBars } from './bars';
import { AscentView } from './ascent';
import { Balloons } from './balloons';
import { createBuildings } from './buildings';
import { createHorizon, createTown } from './scenery';
import { Cells } from './cells';
import type { Room } from './room';
import { Sea } from './sea';
import { Scrub } from './scrub';
import { createSky, rippleNormals, skyEnvironment } from './sky';
import { Lamps, nightLight } from './lamps';
import type { Weather } from '../course/weather';
import { Falling } from './falling';
import { HAZE_DENSITY, SUN_INTENSITY, airOf, lightOf, setAir, sunDirection, type Air } from './sun';
import { Terrain } from './terrain';
import { Trees } from './trees';
import type { View } from './view';
import { Water } from './water';

/** Half the width in metres of the ground the shadow map covers. */
const SHADOW = 115;

/** Owns the scene and draws it with WebGL. Knows nothing about the rules of golf. gpu/world.ts does the same with WebGPU. */
export class WorldView implements View {
  readonly backend = 'webgl';
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(50, 1, 0.06, 60000);
  readonly renderer: WebGLRenderer;
  readonly flag = new Flag();
  /** Flags on the greens not being played. */
  private readonly others: Flag[] = [];
  private readonly light: DirectionalLight;
  private readonly terrain: Terrain;
  readonly ball: BallView;
  readonly tracer = new Tracer();
  readonly guide: AimGuide;
  readonly beads: SlopeBeads;
  readonly water: Water;
  private readonly sea: Sea | null;
  private readonly trees: Trees;
  private readonly marks: Marks;
  readonly practice: PracticeGround;
  private readonly mini: MiniGolfView | null;
  private readonly scrub: Scrub;
  private readonly balloons: Balloons | null; readonly ascent: AscentView | null;
  /** Sand, soil and dust thrown up by clubs, balls and wheels. */
  readonly debris: Debris; private readonly lamps: Lamps;
  private grass: Grass; private prairie: Prairie;
  /** Everything that moves: the golfer first, then the cart. */
  private readonly actors: Object3D[] = [];
  private readonly uniforms: GroundUniforms;
  private readonly sun: Vector3;
  private readonly sky: Mesh; private readonly air: Air; private skylight: WebGLRenderTarget; private readonly falling: Falling;
  private settings: Settings;
  private readonly actorShadows: ActorShadows;
  private readonly post: Post;
  private scale = 1; private frame = 0;
  private readonly reedTime = { value: 0 };
  time = 0;

  constructor(canvas: HTMLCanvasElement, private readonly course: Course, private readonly assets: Assets, settings: Settings) {
    const q = this.settings = settings;
    const r = this.renderer = new WebGLRenderer({ canvas, antialias: false, depth: false, powerPreference: 'high-performance', logarithmicDepthBuffer: false, reversedDepthBuffer: true });
    // The post stage does the film response and colour encoding itself.
    r.outputColorSpace = LinearSRGBColorSpace; r.toneMapping = NoToneMapping;
    // Reading back each shader's messages stalls the game, so only do it while developing.
    r.debug.checkShaderErrors = import.meta.env.DEV;
    r.info.autoReset = false;
    r.shadowMap.enabled = true; r.shadowMap.type = PCFShadowMap; r.shadowMap.autoUpdate = false;
    const maps = r.shadowMap as typeof r.shadowMap & { render(lights: unknown, scene: Scene, camera: Camera): void }, fill = maps.render;
    maps.render = (lights, scene, camera) => { fill.call(maps, lights, scene, camera); if (camera === this.shadowEye) camera.layers.disableAll(); };
    r.setPixelRatio(Math.min(devicePixelRatio, q.canvas));
    this.post = new Post(r, 4, q.occlusion, this.air = airOf(course.data), q.compact);

    this.sun = sunDirection(course.data);
    this.sky = createSky(assets.tex.sky, course.data);
    this.skylight = skyEnvironment(r, this.sky); this.scene.environment = this.skylight.texture;
    // The sky that lights the shaded sides is taken by day; the one on show turns to dusk after.
    const night = nightLight(course); if (night) { this.post.night(night); (this.sky.material as ShaderMaterial).uniforms.uNight.value = 1; }
    const day = lightOf(course.data); this.scene.environmentIntensity = 0.95 * day.ambient;
    this.scene.add(this.sky);
    this.scene.fog = new FogExp2(day.haze.getHex(), HAZE_DENSITY); this.scene.fog.color.copy(day.haze);

    const light = this.light = new DirectionalLight(day.color, SUN_INTENSITY * day.sun);
    light.castShadow = true; light.shadow.mapSize.set(q.shadow, q.shadow);
    const s = light.shadow.camera; s.left = s.bottom = -SHADOW; s.right = s.top = SHADOW; s.near = 10; s.far = 420;
    // A roughly 13 cm penumbra in course units at every graphics level,
    // rather than changing the apparent sun size with the atlas resolution.
    light.shadow.bias = -0.00028; light.shadow.normalBias = 0.045;
    light.shadow.radius = Math.max(1.3, q.shadow * 0.13 / (SHADOW * 2));
    // Lit for every camera. A pass that saw no light would make three look up every material's program again, each frame.
    light.layers.enableAll();
    this.scene.add(light, light.target);

    this.uniforms = groundUniforms(course, this.sun);
    this.marks = new Marks(course.wear, q.treeRange > 60 ? 1536 : 1024); Object.assign(this.uniforms, this.marks.uniforms);
    this.practice = new PracticeGround(course); this.others = [...course.holes, ...rangeFlags(course)].map(() => new Flag());
    this.debris = new Debris(course, 700);
    this.terrain = new Terrain(course, terrainMaterial(assets, this.uniforms, q.compact), q.terrain); this.scene.add(this.terrain.group);
    this.scene.add(this.cells.cut(createHorizon(assets, this.uniforms, course)), this.cells.cut(createTown(course), Infinity, 2500), this.cells.within(createBuildings(course, assets)), createBars(course), createCliffs(course, assets, this.uniforms, q.compact));
    this.trees = new Trees(r, course, assets, assets.trees, q.treeRange, q.card, { value: light.shadow.matrix });
    this.grass = new Grass(course, this.uniforms, q.grass); this.prairie = new Prairie(course, this.uniforms, q.grass);
    this.water = new Water(course, this.uniforms, rippleNormals(), this.sun, q.mirror);
    this.sea = course.data.sea === undefined ? null : new Sea(course, assets, this.uniforms, this.sun); if (this.sea) this.scene.add(this.sea.mesh);
    this.ball = new BallView(course, this.sun);
    this.guide = new AimGuide(course); this.beads = new SlopeBeads(course);
    this.scene.add(this.trees.group, this.grass.group, this.prairie.group, ...this.water.meshes, this.ball.group, this.flag.group, ...this.others.map((f) => f.group), this.cells.cut(teeMarkers(course), 400, 1500), this.tracer.mesh, this.guide.group, this.beads.mesh);
    this.scrub = new Scrub(course, q.treeRange, assets.gorse, assets.brush);
    this.balloons = course.data.look?.balloons === true ? new Balloons(course, assets.course.horizon, this.sun, q.compact ? 220 : 340) : null; if (this.balloons) this.scene.add(this.balloons.group);
    this.ascent = course.data.look?.balloons === 'ascent' ? new AscentView(course, assets.course.horizon, this.sun) : null; if (this.ascent) this.scene.add(this.ascent.group);
    this.lamps = new Lamps(course); this.scene.add(this.lamps.group);
    this.scene.add(this.practice.group, this.debris.group, this.scrub.group, this.cells.cut(createReeds(course, q.grass, this.reedTime), Infinity, 2500));
    this.mini = course.mini && new MiniGolfView(course.mini); if (this.mini) this.scene.add(this.mini.group);
    this.falling = new Falling(q.compact); this.scene.add(this.falling.mesh);
    this.camera.layers.enable(1);
    this.actorShadows = new ActorShadows(this.sun, q.actor, this.air.cover); if (course.data.look?.balloons || night) this.actorShadows.cloud.z = 0;
    this.guide.group.visible = false; this.beads.mesh.visible = false;
    this.movePin();
  }

  private readonly cells = new Cells();
  place(o: Object3D): void { this.scene.add(this.cells.within(o)); }
  /** Adds something that moves. `size` is the width in metres its shadow map covers, centred `lift` above its origin. */
  addActor(o: Object3D, size: number, lift: number): void { o.userData.dry = true; this.scene.add(o); this.actors.push(o); this.actorShadows.add(o, size, lift); }
  /** Tells which of the moving things are standing still in one shape. */
  parked: (o: Object3D) => boolean = () => false;
  /** Draws anything that has a picture of its own to make before the scene. */
  before: View['before'] = null;
  /** Lets something that joins the scene later read the golfer's and the cart's shadows, with the shaders that are already built. */
  join(o: Object3D): void { this.actorShadows.install(o); }
  /** The room the player is in, drawn instead of the course. */
  private room: Room | null = null;
  roomLight(stage: Scene): { texture: Texture; dispose(): void } { const p = new PMREMGenerator(this.renderer), t = p.fromScene(stage, 0.04); p.dispose(); return t; }
  /** Goes indoors with the golfer, or comes out again. The room is kept for the next visit to the same door. */
  goIn(r: Room | null, who: Object3D): void {
    const was = this.room; this.room = r; if (r === was) return; (r ? r.scene : this.scene).add(who); this.actorShadows.indoors(who, !!r); this.lit.set(1e9, 0, 0);
  }
  /** Takes the picture that a room's windows show. */
  lookOut(r: Room, bar: Bar): void { this.trees.update(this.camera.position, this.time); r.lookOut(this.renderer, this.scene, bar, [...this.actors, this.guide.group, this.beads.mesh, this.tracer.mesh]); }
  /** Call once every actor is in. */
  actorsReady(): void { this.actorShadows.install(this.scene); this.post.prepare(this.scene, this.camera); }

  weather(w: Weather, balloons: boolean): void {
    if (this.balloons) this.balloons.group.visible = balloons; this.falling.set(w); this.ball.seen(w.id === 'snow');
    if (!setAir(this.course.data, w)) return; const { light: day, clouds } = this.air, was = this.skylight;
    this.light.color.copy(day.color); this.light.intensity = SUN_INTENSITY * day.sun; this.scene.environmentIntensity = 0.95 * day.ambient; (this.scene.fog as FogExp2).color.copy(day.haze); this.actorShadows.cloud.z = 0.8 * clouds;
    this.skylight = skyEnvironment(this.renderer, this.sky); this.scene.environment = this.skylight.texture; this.scene.add(this.sky); was.dispose(); this.actorShadows.stale(); this.lit.set(1e9, 0, 0);
  }

  condition(poor: boolean): void { neglected(this.uniforms, this.course, poor); }

  movePin(): void {
    const c = this.course;
    const range = rangeFlags(c), colour = (h: Hole, pin: Pin) => { const i = range.indexOf(h); return i < 0 ? h.flag ?? c.data.look?.flags?.[pin.third ?? 1] : c.data.practice.range!.targets[i].green !== undefined ? undefined : FLAGS[i % FLAGS.length]; };
    this.flag.place(c, c.pin, colour(c.hole, c.pin)); this.beads.place(); this.practice.setPin(c.pin);
    // Nine-hole courses can share a green between two tees, which then has a single pin.
    const rest = [...c.holes, ...range].filter((h) => Math.hypot(h.centre.x - c.hole.centre.x, h.centre.z - c.hole.centre.z) > 4);
    this.others.forEach((f, i) => { f.group.visible = i < rest.length; if (rest[i]) { const pin = rest[i].pins[1] ?? rest[i].pins[0]; f.place(c, pin, colour(rest[i], pin)); } });
    this.uniforms.uPin.value.set(this.course.pin.x, this.course.pin.z);
    this.lit.set(1e9, 0, 0);
  }
  /** Has the shadows of everything that stands still drawn again. */
  relight(): void { this.lit.set(1e9, 0, 0); }
  /** Where the shadow map is centred. Trees do not move, so it is only drawn again when the view leaves it. */
  private readonly lit = new Vector3(1e9, 0, 0);
  private readonly spare = new WebGLRenderTarget(4, 4);
  private readonly last = new Vector3(1e9, 0, 0);

  private readonly shadowEye = new PerspectiveCamera();

  private bakeShadows(): void {
    const cam = this.camera, ahead = cam.getWorldDirection(new Vector3()).setY(0).normalize();
    const x = cam.position.x + ahead.x * 45, z = cam.position.z + ahead.z * 45;
    if (Math.hypot(x - this.lit.x, z - this.lit.z) < 50) return;
    this.lit.set(x, this.course.height(cam.position.x, cam.position.z), z);
    // Snap the sun's orthographic image to its world-space texel grid.
    // Moving the shadow camera no longer re-phases a leaf edge by a fraction
    // of a texel across the whole fairway.
    const across = new Vector3(this.sun.z, 0, -this.sun.x).normalize();
    const upward = new Vector3().crossVectors(this.sun, across).normalize();
    const texel = SHADOW * 2 / this.settings.shadow;
    for (const axis of [across, upward]) {
      const along = this.lit.dot(axis);
      this.lit.addScaledVector(axis, Math.round(along / texel) * texel - along);
    }
    this.light.target.position.copy(this.lit); this.light.position.copy(this.lit).addScaledVector(this.sun, 200); this.light.updateMatrixWorld(); this.light.target.updateMatrixWorld();
    this.trees.showAll(this.lit, this.sun, SHADOW, cam.position); this.renderer.shadowMap.needsUpdate = true;
    // Drawing the scene is what fills the map. This camera goes blind once that is done, so the scene itself is not drawn as well.
    const target = this.renderer.getRenderTarget(), eye = this.shadowEye; eye.copy(cam, false); eye.layers.enable(SHADE); eye.updateMatrixWorld();
    this.renderer.setRenderTarget(this.spare); this.renderer.render(this.scene, eye); this.renderer.setRenderTarget(target);
  }

  /** Switches to other picture settings while the game runs. Tree pictures keep the size they were made at. */
  apply(next: Settings): void {
    const was = this.settings, shadow = this.light.shadow; this.settings = next;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, next.canvas));
    if (next.occlusion !== was.occlusion) this.post.occlusion = next.occlusion;
    if (next.shadow !== was.shadow) { shadow.radius = Math.max(1.3, next.shadow * 0.13 / (SHADOW * 2)); shadow.mapSize.set(next.shadow, next.shadow); shadow.map?.dispose(); shadow.map = null; this.lit.set(1e9, 0, 0); }
    if (next.actor !== was.actor) this.actorShadows.resize(next.actor);
    if (next.mirror !== was.mirror) this.water.resize(next.mirror);
    if (next.terrain !== was.terrain) this.terrain.detail(next.terrain);
    this.trees.range = next.treeRange; this.scrub.range = next.treeRange;
    if (next.grass !== was.grass) {
      this.scene.remove(this.grass.group, this.prairie.group); this.grass.dispose(); this.prairie.dispose();
      this.grass = new Grass(this.course, this.uniforms, next.grass); this.prairie = new Prairie(this.course, this.uniforms, next.grass); this.scene.add(this.grass.group, this.prairie.group); this.actorShadows.install(this.grass.group); this.actorShadows.install(this.prairie.group);
    }
    this.last.set(1e9, 0, 0);
  }
  /** Focuses the lens on something `distance` metres away and blurs what lies well behind it, or with null keeps everything sharp. */
  focus(distance: number | null, blur = 0.012): void {
    const l = this.post.lens; if (distance === null || !this.settings.lens) { l.y = Math.max(0, l.y - 0.0008); return; }
    l.x = l.y ? l.x + (distance - l.x) * 0.15 : distance; l.y = Math.min(blur, l.y + 0.0008);
  }

  /** Frees everything on the graphics card. The textures every course shares are uploaded again by the next view. */
  dispose(): void {
    this.sea?.dispose();
    this.scene.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); for (const m of [o.material].flat() as Material[]) m.dispose(); } });
    for (const t of [...Object.values(this.assets.tex), ...Object.values(this.assets.golfer.tex), ...Object.values(this.assets.rock ?? {}), ...(this.assets.gorse ? [this.assets.gorse] : []), ...(this.assets.brush ? [this.assets.brush] : [])]) t.dispose();
    this.trees.dispose(); this.marks.dispose(); this.skylight.dispose(); this.post.dispose(); this.renderer.dispose(); this.renderer.forceContextLoss();
  }

  /** Double vision, from 0 for none to 1. */
  /** Shows a scenery's own painted distance through the haze: see `painted` in post.ts. The WebGPU picture leaves such materials out of its fog by itself. */
  set painted(metres: number) { this.post.painted = metres; }
  set double(k: number) { this.post.double = k; }
  get rush() { return this.post.rush; }
  set grid(v: number) { this.uniforms.uGrid.value = v; }

  stats(): ReturnType<View['stats']> { const i = this.renderer.info; return { calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures }; }
  resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    const k = drawRatio(this.settings, devicePixelRatio, width, height) * this.scale; this.post.resize(width * k, height * k);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }
  /** Tall grass gives way to the golfer, the cart and a ball lying in it, and never stands between the eye and the golfer. */
  private part(eye: Vector3, dt: number, wind: { windX: number; windZ: number }): void {
    const [golfer, cart] = this.actors, ball = this.ball.mesh.position, bodies: Body[] = [];
    if (golfer?.visible) bodies.push({ x: golfer.position.x, z: golfer.position.z, r: 0.95 }); if (cart?.visible) bodies.push({ x: cart.position.x, z: cart.position.z, r: 2.1 });
    if (ball.y - this.course.height(ball.x, ball.z) < 0.3) bodies.push({ x: ball.x, z: ball.z, r: 0.5 });
    const near = golfer?.visible && golfer.position.distanceTo(eye) < 14; if (near) FOCUS.copy(golfer.position).setY(golfer.position.y + 0.9); else if (ball.distanceTo(eye) < 45) FOCUS.copy(ball); else FOCUS.copy(eye);
    this.prairie.update(this.camera, this.time, dt, wind, bodies, FOCUS);
  }

  /** Draws the scene smaller or larger to suit the device; the canvas and its panels stay sharp. */
  scaleResolution(k: number): void { this.scale = k; }

  render(dt: number, wind: { windX: number; windZ: number }): void {
    this.time += dt; this.reedTime.value = this.time; this.renderer.info.reset();
    const cam = this.camera;
    cam.updateMatrixWorld();
    if (this.room) { this.room.update(dt); this.renderer.shadowMap.needsUpdate = true; this.post.render(this.room.scene, cam, cam.getWorldDirection(AHEAD).negate(), this.time); return; }
    const pixel = (2 * Math.tan((cam.fov * Math.PI) / 360)) / Math.max(1, this.renderer.domElement.clientHeight);
    this.flag.update(this.time, wind.windX, wind.windZ, cam.position, pixel);
    if (this.beads.mesh.visible) this.beads.update(this.time);
    for (const f of this.others) f.update(this.time, wind.windX, wind.windZ, cam.position, pixel);
    this.terrain.update(cam, cam.position.distanceToSquared(this.last) > 400); this.last.copy(cam.position);
    const ahead = cam.getWorldDirection(AHEAD), flat = Math.hypot(ahead.x, ahead.z) || 1; this.marks.update(this.renderer, cam.position.x, cam.position.z, ahead.x / flat, ahead.z / flat);
    this.lamps.update(cam); this.cells.look(cam.position); this.practice.look(cam.position); this.mini?.update(cam.position); this.debris.update(dt, cam); this.scrub.update(cam.position, FOCUS); this.balloons?.update(cam.position, this.time); this.ascent?.update(cam, this.time);
    this.bakeShadows();
    this.trees.update(cam.position, this.time, cam, this.renderer.domElement.clientHeight);
    this.actorShadows.cloud.x = this.time * 3.1; this.actorShadows.cloud.y = this.time * 1.4;
    this.actorShadows.render(this.renderer, this.scene, cam.position, this.parked);
    this.before?.(this.renderer);
    this.grass.update(cam, cam.position, this.time, true);
    if (this.course.prairie) this.part(cam.position, dt, wind);
    this.sea?.update(this.time); this.falling.update(dt, cam, this.renderer.domElement.height * this.scale);
    // Phones redraw the reflection every other frame.
    this.water.update(this.renderer, this.scene, cam, this.time, this.settings.mirror < 1000 && this.frame++ % 2 === 1, wind);
    this.post.render(this.scene, cam, this.sun, this.time);
  }
}
const AHEAD = new Vector3(), FOCUS = new Vector3();
/** Range flags change colour with distance, the way ranges tell them apart. */
const FLAGS = ['#c92f25', '#f2efe2', '#2456a8', '#f2c81a', '#1d1e22', '#e8762c'];
const rangeFlags = (c: Course): readonly Hole[] => c.areas.find((a) => a.kind === 'range')?.holes ?? [];
