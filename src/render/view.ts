import type { Object3D, PerspectiveCamera, Scene, Texture, WebGLRenderer } from 'three';
import type { Bar } from '../course/bars';
import type { Weather } from '../course/weather';
import type { Trial } from './bench';
import type { AscentView } from './ascent';
import type { Debris } from './debris';
import type { Settings } from './graphics';
import type { PracticeGround } from './practice';
import type { AimGuide, BallView, SlopeBeads, Tracer } from './props';
import type { Room } from './room';
import type { Rush } from './rush';

export type Backend = 'webgl' | 'webgpu';
/** The calls that a picture drawn ahead of the scene makes. Both renderers answer them alike. */
export type Painter = Pick<WebGLRenderer, 'getRenderTarget' | 'setRenderTarget' | 'getClearColor' | 'setClearColor' | 'getClearAlpha' | 'setClearAlpha' | 'clear' | 'render' | 'autoClear'> & { shadowMap: { enabled: boolean; needsUpdate?: boolean } };

/** What the game asks of whatever draws it. It never learns which renderer that is. */
export interface View {
  readonly backend: Backend;
  readonly scene: Scene; readonly camera: PerspectiveCamera;
  /** The streaks of speed in a fast cart. */
  readonly rush: Rush;
  readonly ball: BallView; readonly tracer: Tracer; readonly guide: AimGuide; readonly beads: SlopeBeads; readonly practice: PracticeGround; readonly debris: Debris;
  /** The balloons going up from the field beside the course, where they do. */
  readonly ascent: AscentView | null;
  readonly water: { splash(x: number, z: number, time: number): void };
  time: number;
  /** Tells which of the moving things are standing still in one shape. */
  parked: (o: Object3D) => boolean;
  /** Draws anything that has a picture of its own to make before the scene. */
  before: ((r: Painter) => void) | null;
  /** Double vision, from 0 for none to 1. */
  set double(k: number); set painted(metres: number); set grid(v: number);
  /** Adds scenery that stands still, cut up so that only what is in view is drawn. */
  place(o: Object3D): void;
  /** Adds something that moves. `size` is the width in metres its shadow map covers, centred `lift` above its origin. */
  addActor(o: Object3D, size: number, lift: number): void;
  /** Gets something that joins the scene later ready to be drawn. Where that takes more than a moment, what comes back settles when it is. */
  join(o: Object3D): void | Promise<void>;
  /**
   * Call once every actor is in. Settles when the first frame can be drawn without a stop. Things in `later` are not needed yet: where shaders are slow to build,
   * theirs are finished while the game runs.
   */
  actorsReady(progress?: (f: number) => void, later?: Object3D[]): void | Promise<void>;
  /** True while the graphics card is still busy with earlier frames, so that another would only queue behind them. */
  busy?(): boolean;
  /** Milliseconds that a frame lately kept the graphics card busy. */
  chip?(): number;
  /** Times a fixed piece of work on the graphics card that has nothing to do with the picture, to tell how fast the card itself runs just now. */
  gauge?(): Promise<number>;
  /** Settles once everything asked of the graphics card is done. */
  finished?(): Promise<void>;
  /** Where the time went while loading, for `?bench`. */
  loading?: string[];
  /** The parts of the picture that `?bench` leaves out in turn, and the size it is drawn at. */
  trials?(): Trial[]; drawn?(): { x: number; y: number };
  /** Stops a picture that has gone wrong, and says what happened. */
  fail?(why: string): void;
  /** Light for the inside of a room, from a small lit stage. */
  roomLight(stage: Scene): { texture: Texture; dispose(): void };
  goIn(r: Room | null, who: Object3D): void; lookOut(r: Room, bar: Bar): void;
  /** Whether the room gone into can be drawn yet. Left out where the first frame can simply be waited for. */
  indoorsReady?(): boolean;
  /** Changes the weather that is seen: sky, light, haze, what falls and what lies on the ground. */
  weather(w: Weather, balloons: boolean): void;
  /** Whether the course is in poor condition: patchy greens, bare soil and weeds. */
  condition(poor: boolean): void;
  movePin(): void; relight(): void;
  apply(next: Settings): void; focus(distance: number | null, blur?: number): void;
  resize(width: number, height: number): void; scaleResolution(k: number): void;
  render(dt: number, wind: { windX: number; windZ: number }): void;
  dispose(): void;
  /** Work done for the last frame, where the renderer counts it. */
  stats(): { calls: number; triangles: number; geometries: number; textures: number; bytes?: number };
}
