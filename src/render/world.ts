import {
  ACESFilmicToneMapping, DirectionalLight, FogExp2, PCFShadowMap, PerspectiveCamera, SRGBColorSpace, Scene, WebGLRenderer, type Mesh, type Vector3,
} from 'three';
import type { Course } from '../course/course';
import type { Object3D } from 'three';
import { ActorShadows } from './actorShadow';
import type { Assets } from './assets';
import { Grass } from './grass';
import { createTerrain, groundUniforms, type GroundUniforms } from './ground';
import { AimGuide, BallView, Flag, SlopeBeads, Tracer, teeMarkers } from './props';
import { createReeds } from './reeds';
import { createHorizon, createTown } from './scenery';
import { createSky, rippleNormals, skyEnvironment } from './sky';
import { HAZE, HAZE_DENSITY, SUN_COLOR, SUN_INTENSITY, sunDirection } from './sun';
import { Trees } from './trees';
import { Water } from './water';

export type Quality = 'low' | 'medium' | 'high';
interface Settings { pixelRatio: number; terrain: number; grass: number; treeRange: number; shadow: number; mirror: number; actor: number }
const SETTINGS: Record<Quality, Settings> = {
  low: { pixelRatio: 1.25, terrain: 1, grass: 0.35, treeRange: 26, shadow: 2048, mirror: 512, actor: 512 },
  medium: { pixelRatio: 1.5, terrain: 0.6, grass: 0.7, treeRange: 45, shadow: 4096, mirror: 768, actor: 1024 },
  high: { pixelRatio: 2, terrain: 0.5, grass: 1.25, treeRange: 85, shadow: 4096, mirror: 1280, actor: 1024 },
};

/** Owns the scene. Knows nothing about the rules of golf. */
export class WorldView {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(50, 1, 0.06, 60000);
  readonly renderer: WebGLRenderer;
  readonly flag = new Flag();
  readonly ball: BallView;
  readonly tracer = new Tracer();
  readonly guide: AimGuide;
  readonly beads: SlopeBeads;
  readonly water: Water;
  private readonly trees: Trees;
  private readonly grass: Grass;
  private readonly uniforms: GroundUniforms;
  private readonly sun: Vector3;
  private readonly sky: Mesh;
  private readonly settings: Settings;
  private readonly actorShadows: ActorShadows;
  private readonly reedTime = { value: 0 };
  time = 0;

  constructor(canvas: HTMLCanvasElement, private readonly course: Course, assets: Assets, quality: Quality) {
    const q = this.settings = SETTINGS[quality];
    const r = this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', logarithmicDepthBuffer: false, reversedDepthBuffer: true });
    r.outputColorSpace = SRGBColorSpace; r.toneMapping = ACESFilmicToneMapping; r.toneMappingExposure = 0.82;
    r.shadowMap.enabled = true; r.shadowMap.type = PCFShadowMap; r.shadowMap.autoUpdate = false;
    r.setPixelRatio(Math.min(devicePixelRatio, q.pixelRatio));

    const heading = course.data.heading;
    this.sun = sunDirection(heading);
    this.sky = createSky(assets.tex.sky, heading);
    this.scene.environment = skyEnvironment(r, this.sky);
    this.scene.environmentIntensity = 0.95;
    this.scene.add(this.sky);
    this.scene.fog = new FogExp2(HAZE.getHex(), HAZE_DENSITY); this.scene.fog.color.copy(HAZE);

    const light = new DirectionalLight(SUN_COLOR, SUN_INTENSITY);
    const c = { x: 0, z: -78 };
    light.position.set(c.x + this.sun.x * 200, this.sun.y * 200, c.z + this.sun.z * 200);
    light.target.position.set(c.x, 0, c.z);
    light.castShadow = true; light.shadow.mapSize.set(q.shadow, q.shadow);
    const s = light.shadow.camera; s.left = s.bottom = -115; s.right = s.top = 115; s.near = 20; s.far = 380;
    light.shadow.bias = -0.0004; light.shadow.normalBias = 0.05; light.shadow.radius = 2;
    this.scene.add(light, light.target);

    this.uniforms = groundUniforms(course);
    this.scene.add(createTerrain(course, assets, this.uniforms, q.terrain).group);
    this.scene.add(createHorizon(assets, this.uniforms, course), createTown(assets));
    this.trees = new Trees(r, course, assets, assets.trees, q.treeRange);
    this.grass = new Grass(course, this.uniforms, q.grass);
    this.water = new Water(course, this.uniforms, rippleNormals(), this.sun, q.mirror);
    this.ball = new BallView(course, this.sun);
    this.guide = new AimGuide(course); this.beads = new SlopeBeads(course);
    this.scene.add(this.trees.group, this.grass.group, ...this.water.meshes, this.ball.group, this.flag.group, teeMarkers(course), this.tracer.mesh, this.guide.group, this.beads.mesh);
    this.scene.add(createReeds(course, q.grass, this.reedTime));
    this.camera.layers.enable(1);
    this.actorShadows = new ActorShadows(this.sun, q.actor);
    this.guide.group.visible = false; this.beads.mesh.visible = false;
    this.movePin();
  }

  /** Adds something that moves. `size` is the width in metres its shadow map covers, centred `lift` above its origin. */
  addActor(o: Object3D, size: number, lift: number): void { this.scene.add(o); this.actorShadows.add(o, size, lift); }
  /** Call once every actor is in. */
  actorsReady(): void { this.actorShadows.install(this.scene); }

  movePin(): void {
    this.flag.place(this.course);
    this.uniforms.uPin.value.set(this.course.pin.x, this.course.pin.z);
    this.bakeShadows = true;
  }
  private bakeShadows = true;

  set grid(v: number) { this.uniforms.uGrid.value = v; }

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }
  /** Drops resolution when the device cannot keep up. */
  scaleResolution(k: number): void { this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.settings.pixelRatio) * k); }

  render(dt: number, wind: { windX: number; windZ: number }): void {
    this.time += dt; this.reedTime.value = this.time;
    const cam = this.camera;
    cam.updateMatrixWorld();
    const pixel = (2 * Math.tan((cam.fov * Math.PI) / 360)) / Math.max(1, this.renderer.domElement.clientHeight);
    this.flag.update(this.time, wind.windX, wind.windZ, cam.position, pixel);
    if (this.beads.mesh.visible) this.beads.update(this.time);
    if (this.bakeShadows) {
      // Trees do not move, so their shadows are drawn once with every tree at full detail.
      this.trees.showAll(); this.renderer.shadowMap.needsUpdate = true; this.bakeShadows = false;
      this.renderer.render(this.scene, cam);
    }
    this.trees.update(cam.position, this.time);
    this.actorShadows.render(this.renderer, this.scene);
    this.grass.update(cam, cam.position, this.time, true);
    this.water.update(this.renderer, this.scene, cam, this.time);
    this.renderer.render(this.scene, cam);
  }
}
