import { Euler, MathUtils, Matrix4, Vector3 } from 'three';
import { rushAt } from '../render/rush';
import { AXLE_FRONT, AXLE_REAR, TRACK, WHEEL, type Cart } from '../actors/cart';
import type { Golfer } from '../actors/golfer';
import type { Ragdoll } from '../actors/ragdoll';
import type { Course } from '../course/course';
import { CLOUT, SWIPE } from '../people/acts';
import { walkingOnly } from '../course/walking';
import { severity, type CrashKind } from '../physics/injury';
import type { SurfaceId } from '../physics/types';
import type { CameraRig } from './camera';
import { Stagger } from './stagger';
import { Surroundings, Wreck } from './wreck';

export interface Steering { ahead: number; right: number; sprint: boolean; lookX: number; lookY: number }
type Spot = { x: number; z: number; y?: number };

const TOP_SPEED = 22, REVERSE = 4, WHEELBASE = AXLE_FRONT - AXLE_REAR;
/** Turns by the shorter way round. */
const turnTo = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const smooth = (a: number, b: number, v: number): number => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);

/** What is left of the cart's health after a knock at `v` metres a second. Below 3 it only scuffs. */
const wear = (v: number): number => Math.max(0, (v - 3) / 14) ** 1.3;
/**
 * How close a cart is to tipping over: 1 lifts its inside wheels, and much more puts it on its side.
 * `pull` is the sideways pull of the turn, and `slope` how steeply the ground falls away to the outside of it.
 * Only a hard turn at speed does it on the level. Across a hill much less will.
 */
export function tipping(speed: number, pull: number, slope: number): number {
  const s = Math.max(-0.2, Math.min(0.55, slope));
  return Math.min(1.45, (Math.abs(pull) * smooth(10 - 14 * s, 17 - 20 * s, speed)) / (21.5 * Math.max(0.12, 1 - s / 0.6)) + (speed > 2 ? smooth(0.5, 0.85, slope) * 1.3 : 0));
}
/** How the cart holds the ground, against a dry day: 1 is all the grip there is. `top` is how fast it can go there, and `drag` how soon it rolls to a stop. */
export interface Footing { grip: number; top: number; drag: number }
/**
 * What rain and snow, each from 0 to 1, make of the ground under a cart. Wet ground is slippery, and grass more so than a path. Snow holds a cart back hard, and where
 * it has been cleared, off the paths and tees, it leaves ice. The crew sweeps the greens.
 */
export function footing(s: SurfaceId, wet: number, snow: number): Footing {
  const paved = s === 'path' || s === 'rock' || s === 'tee', swept = s === 'green' || s === 'fringe';
  const grip = 1 - wet * (paved ? 0.3 : 0.42) - snow * (paved ? 0.5 : swept ? 0.3 : 0.35), deep = paved || swept ? 0 : snow;
  return { grip, top: 1 - 0.1 * wet * (paved ? 0 : 1) - 0.55 * deep, drag: 1 + 0.4 * wet * (paved ? 0 : 1) + 2 * deep - 0.5 * (paved ? snow : 0) };
}
/** How a crash went, for whoever has to describe it. `bad` is 1 or more when nobody could have lived. */
export interface Crash { kind: CrashKind; bad: number; speed: number; swam: boolean;
  /** Only a stumble, with nothing worse than grass stains. */
  trip?: boolean;
  /** Somebody else's doing, which never kills. */
  mercy: boolean;
  /** What did it, when that was not a golf cart. */
  by?: string }
/** Something solid that gets about. `met` hears how hard the cart ran into it and which way that pushes it. */
export interface Solid { x: number; z: number; r: number; vx?: number; vz?: number; met?: (speed: number, x: number, z: number) => void }
export type CartState = 'fine' | 'over' | 'gone';

/**
 * Third-person movement between shots: a golfer who walks, jogs and sprints where the camera points,
 * a cart with weight and grip, and an orbiting camera that settles in behind whichever is moving.
 */
export class Explorer {
  /** `y` is the height of whatever is underfoot, so a bridge and the path below it are told apart. */
  readonly at = { x: 0, y: 0, z: 0 };
  mode: 'foot' | 'cart' | 'crash' = 'foot';
  /** Metres per second: of the golfer on foot, or of the cart. */
  speed = 0;
  /** Which club is in the golfer's hand on foot. */
  club: string | null = null;
  onStep: ((s: SurfaceId, run: boolean, side: number) => void) | null = null;
  /** Called for each wheel, every `step` metres it rolls. `slip` is 0 rolling freely to 1 sliding or spinning. */
  onWheel: ((x: number, z: number, angle: number, step: number, s: SurfaceId, slip: number, speed: number) => void) | null = null;
  onBump: ((speed: number) => void) | null = null;
  /** People about. The golfer walks round them, and carts are their own lookout. */
  folk: () => readonly Spot[] = () => [];
  /** Called when the cart rolls somewhere it will leave a mess. */
  onKeepOff: ((s: SurfaceId) => void) | null = null;
  /** The driver has lost it. */
  onCrash: ((kind: CrashKind) => void) | null = null;
  /** The cart met something at `speed`, at `at` in the world. */
  onKnock: ((speed: number, at: Vector3, solid: boolean) => void) | null = null;
  /** The golfer has stopped moving. Returning true means they are not getting up. */
  onDown: ((c: Crash) => boolean) | null = null;
  /** Back on their feet after a crash. */
  onUp: (() => void) | null = null;
  onSplash: ((x: number, y: number, z: number, speed: number) => void) | null = null;
  /** What lies on the ground today. */
  sky: () => { wet?: number; snow?: number } = () => ({});
  /** Called now and then with where smoke or bubbles are coming from. */
  onFume: ((x: number, y: number, z: number, wet: boolean) => void) | null = null;
  /** Tyres on their way over: 0 to 1. */
  squeal = 0;

  private yaw = 0; private lean = 0; private bank = 0;
  private orbit = 0; private tilt = 0.14; private idleLook = 9; private reach = 4;
  private readonly wall = { x: 0, z: 0, depth: 0 };
  private readonly car = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, steer: 0, roll: 0, lift: 0, liftV: 0, sway: 0, swayV: 0, dive: 0, diveV: 0, bumped: 0, warned: false, health: 1, tip: 0, tipV: 0, side: 0, vy: 0, air: 0, dead: false };
  /** What drink is doing to the golfer's balance. */
  readonly stagger = new Stagger();
  /** How fast this golfer runs, against the usual. */
  pace = 1;
  readonly round: Surroundings;
  /** The cart while nobody is in control of it, and afterwards where it came to rest. */
  private wreck: Wreck | null = null;
  private crash: { kind: CrashKind; bad: number; speed: number; t: number; aboard: boolean; mercy: boolean; body: Ragdoll | null; stage: 'fall' | 'rise' | 'dead'; hold: number;
    /** How far round the eye still has to go to see past the cart. */
    swing: number; trip?: boolean; by?: string } | null = null;
  private fume = 0;
  /** The pro shop will send no more carts, so once this one is gone the golfer walks. */
  barred = false;
  /** A cart has just been written off. Called once for each. */
  onWrecked: (() => void) | null = null;
  /** True while a wrecked cart has to stay where it lies, because the golfer is only away for a while. */
  leave = false;
  /** Other machines about, which neither the golfer nor the cart can go through. */
  others: () => readonly Solid[] = () => [];
  /** Which of several carts this is, so that friends do not park on top of each other. */
  slot = 0;
  /** The club has come round in front of the golfer, who faces `yaw`. */
  onSwipe: ((yaw: number) => void) | null = null;
  /** Seconds since the golfer began swinging at something, or null. */
  swiping: number | null = null;
  /** How the golfer was last thrown, in metres a second. */
  readonly thrown = new Vector3();
  private readonly frame = new Matrix4();
  private settled = false;
  /** A course where everybody walks. The cart is never brought out. */
  readonly walkingOnly: boolean;
  /** Where the caddie is there, who carries what a cart would. */
  readonly porter = { x: 0, z: 0 };

  constructor(private readonly course: Course, private readonly golfer: Golfer, private readonly cart: Cart, private readonly rig: CameraRig) {
    this.round = new Surroundings(course);
    this.walkingOnly = walkingOnly(course.data.id); if (this.walkingOnly) cart.group.visible = false;
    golfer.gait.onStep = () => { this.foot = -this.foot; this.onStep?.(this.under(this.at), this.speed > 2.6, this.foot); };
  }

  private foot = 1; private rolled = 0;
  get facing(): number { return this.yaw; }
  private under(p: { x: number; y: number; z: number }): SurfaceId { const b = this.course.structures; return (b.near(p.x, p.z) ? b.floor(p.x, p.z, p.y)?.kind : undefined) ?? this.course.surface(p.x, p.z); }
  /** What the golfer or the cart is on. */
  get ground(): SurfaceId { return this.under(this.at); }
  /** How fast an overturned cart is sliding, and on what. */
  get slide(): number { return this.wreck && !this.wreck.rested && !this.wreck.under ? this.wreck.slide : 0; }
  get beneath(): SurfaceId { return this.under(this.car); }
  get driving(): boolean { return this.mode === 'cart'; }
  /** The cart as it is drawn. */
  get cartBody() { return this.cart.group; }
  get cartSpeed(): number { return Math.hypot(this.car.vx, this.car.vz); }
  /** Where the cart is and which way it faces. */
  get body(): { readonly x: number; readonly y: number; readonly z: number; readonly yaw: number } { return this.car; }
  /** Where the food and drink are: on the cart, or with the caddie. */
  get cartAt(): Spot { return this.walkingOnly ? this.porter : this.car; }
  get nearCart(): boolean { return !this.walkingOnly && this.mode === 'foot' && Math.hypot(this.car.x - this.at.x, this.car.z - this.at.z) < 2.5; }
  get crashing(): boolean { return this.mode === 'crash'; }
  /** 1 is new and 0 is scrap. */
  get health(): number { return this.car.health; }
  /** Standing ready, lying on its side or roof but fit to drive, or never moving again. */
  get cartState(): CartState { return this.car.dead ? 'gone' : this.wreck ? 'over' : 'fine'; }
  /** The bottom of the pond is no longer in sight. */
  get sunk(): boolean { return !!this.wreck && this.wreck.under > 0.97; }

  /** Takes over a golfer who is standing at `x, z` facing `yaw`, with the camera looking along `view`. */
  start(x: number, y: number, z: number, yaw: number, view: number): void {
    this.at.x = x; this.at.z = z; this.at.y = this.course.stand(x, z, y); this.yaw = yaw; this.speed = 0; this.mode = 'foot'; this.swiping = null; this.climb = null; this.orbit = view; this.tilt = 0.14; this.idleLook = 9; this.reach = 4;
  }

  /** Where the golfer and the cart are, to come back to later. */
  save(): { at: { x: number; y: number; z: number }; yaw: number; orbit: number; club: string | null; car: object | null } { return { at: { ...this.at }, yaw: this.yaw, orbit: this.orbit, club: this.club, car: this.wreck || this.car.dead ? null : { ...this.car } }; }
  restore(s: ReturnType<Explorer['save']>): void { this.start(s.at.x, s.at.y, s.at.z, s.yaw, s.orbit); this.club = s.club; if (s.car && !this.wreck && !this.car.dead) Object.assign(this.car, s.car, { health: this.car.health }); this.settled = false; this.easeIn = 0; }

  /** Forgets any crash and has a new cart ready, for a fresh start. */
  reset(): void { this.climb = null; this.mode = 'foot'; this.leave = false; this.crash = null; this.wreck = null; if (this.barred) this.remove(); else this.fresh(); this.settled = false; }
  /** No cart at all: out of sight, and too far off to be walked into. */
  private remove(): void { this.cart.group.visible = false; this.cart.group.position.set(FAR, 0, FAR); this.cart.group.updateMatrixWorld(true); Object.assign(this.car, { x: FAR, y: 0, z: FAR, vx: 0, vz: 0, health: 0, dead: true }); }
  private scrap(): void { const c = this.car; c.health = 0; if (c.dead) return; c.dead = true; this.onWrecked?.(); }
  private fresh(): void { this.cart.group.visible = !this.walkingOnly; this.cart.mend(); Object.assign(this.car, { health: 1, dead: false, tip: 0, tipV: 0, side: 0, vy: 0, air: 0 }); }
  /** Has a new cart brought to wherever the golfer is. False when nobody could get one there. */
  call(): boolean { const x = this.car.x, z = this.car.z; this.park(this.at, Math.PI - this.yaw, 3.5); return x !== this.car.x || z !== this.car.z; }
  /** Heaves the cart back onto its wheels where it lies. */
  heave(): boolean {
    const w = this.wreck; if (!w || !this.nearCart || this.car.dead) return false;
    Object.assign(this.car, { x: w.at.x, z: w.at.z, y: this.course.stand(w.at.x, w.at.z, w.at.y), vx: 0, vz: 0, vy: 0, air: 0, tip: 0, tipV: 0, sway: 0, swayV: w.up < 0 ? 3 : 2, steer: 0 }); this.wreck = null; this.settled = false; return true;
  }

  // ------------------------------------------------------------------- crashes

  /** Takes the wheel away. `spin` starts it turning, in radians a second about its nose, its up and its side. */
  private lose(kind: CrashKind, speed: number, spin: [roll: number, yaw: number, pitch: number] = [0, 0, 0]): void {
    if (this.wreck) return;
    const c = this.car, w = this.wreck = new Wreck(this.round, this.cart.group.matrixWorld, c.vx, c.air > 0 ? c.vy : 0, c.vz), m = this.cart.group.matrixWorld, fore = new Vector3().setFromMatrixColumn(m, 2), up = new Vector3().setFromMatrixColumn(m, 1), side = new Vector3().setFromMatrixColumn(m, 0);
    w.w.addScaledVector(fore, spin[0]).addScaledVector(up, spin[1]).addScaledVector(side, spin[2]); w.onHit = (v, at, push, solid) => this.knock(v, at, push, solid);
    this.cart.bodywork.position.y = 0; this.cart.bodywork.rotation.set(0, 0, 0); c.tip = c.tipV = c.sway = c.dive = c.lift = 0; this.squeal = 0;
    if (this.mode !== 'cart') return;
    this.mode = 'crash'; this.stopping = false; this.crash = { kind, bad: kind === 'fall' ? 0 : severity(kind, speed), speed, t: 0, aboard: true, mercy: this.blameless > 0 && !this.grim, by: this.blameless > 0 || this.grim ? this.by : undefined, body: null, stage: 'fall', hold: 0, swing: kind === 'sink' ? 0 : this.clearSide() };
    this.onCrash?.(kind); if (kind === 'hit' || kind === 'roll') this.throwOut(kind === 'hit' ? 1 : 0.8);
  }
  private by: string | undefined;
  /** Whoever ran into the cart meant nothing by it, and it can kill all the same. */
  private grim = false;
  /** Keeps whoever has been knocked down out of something solid. `out` moves a part of them, of this radius, to where it can be. */
  fend(out: (q: Vector3, r: number) => void): void { const b = this.crash?.body; if (b) b.clear = out; }
  /** Somebody's ball, cart or club has found the golfer, who goes down. `vx, vz` is the way it was going. */
  struck(vx: number, vz: number, bad: number, kind: 'ball' | 'run' | 'club' = 'ball', by?: string, mercy = true): void {
    if (this.mode !== 'foot' || this.crash) return; this.climb = null; const v = Math.hypot(vx, vz) || 1, dir = new Vector3(vx / v, 0, vz / v), far = kind === 'ball' ? 1.7 : kind === 'club' ? 2.3 : Math.max(2, Math.min(v > 25 ? 13 : 9, v * 0.6)); this.thrown.copy(dir).multiplyScalar(far).setY(kind === 'run' ? 1.9 + v * 0.1 : 1.9); this.swiping = null; this.yaw = Math.atan2(-dir.x, -dir.z);
    this.mode = 'crash'; this.crash = { kind, bad, speed: v, t: 0, aboard: false, mercy, by, body: this.golfer.fling(this.round, this.thrown.clone(), new Vector3().crossVectors(UP, dir).multiplyScalar(kind === 'run' ? 2.6 : 1.9)), stage: 'fall', hold: 0, swing: this.clearSide() }; this.onCrash?.(kind);
  }
  /** Too much to drink: down they go, and up again. */
  trip(): void {
    if (this.mode !== 'foot' || this.crash) return; const dir = new Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)), side = new Vector3(dir.z, 0, -dir.x).multiplyScalar(Math.random() * 1.4 - 0.7);
    this.thrown.copy(dir).multiplyScalar(0.9 + this.speed * 0.7).add(side).setY(0.7); this.swiping = null;
    this.mode = 'crash'; this.crash = { kind: 'ball', trip: true, bad: 0, speed: this.speed, t: 0, aboard: false, mercy: true, body: this.golfer.fling(this.round, this.thrown.clone(), new Vector3().crossVectors(UP, dir).multiplyScalar(2.4)), stage: 'fall', hold: 0, swing: 0 }; this.onCrash?.('ball');
  }
  /** Which way to swing the eye round for a view of a crash from the side, away from trees. */
  private clearSide(): number {
    const seen = [0.95, -0.95].map((a) => { let n = 0; for (let d = 1.5; d < 8; d += 1.5) { const x = this.at.x - Math.sin(this.orbit + a) * d, z = this.at.z + Math.cos(this.orbit + a) * d; for (const t of this.course.treesNear(x, z)) if (Math.hypot(t.x - x, t.z - z) < t.canopyRadius && t.canopyBottom < 3.5) n++; } return n; });
    return seen[0] <= seen[1] ? 0.95 : -0.95;
  }
  /** Nobody wears a belt in a golf cart. `keep` is the share of its speed the golfer leaves with. */
  private throwOut(keep: number): void {
    const k = this.crash, w = this.wreck; if (!k?.aboard || !w) return;
    const fast = Math.hypot(w.v.x, w.v.z), fore = new Vector3(0, 0, 1).applyQuaternion(w.turn), v = new Vector3(w.v.x * keep, Math.max(0, w.v.y) + 1.6 + fast * 0.13, w.v.z * keep);
    // Out over the bonnet, or off the side it is falling toward.
    const spin = new Vector3().crossVectors(UP, v).normalize().multiplyScalar(2 + fast * 0.22); if (k.kind === 'roll') { const roll = w.w.dot(fore), off = new Vector3().crossVectors(UP, fore).multiplyScalar(-Math.sign(roll)); v.addScaledVector(off, 1.6); spin.addScaledVector(fore, roll * 0.8); }
    k.aboard = false; this.thrown.copy(v); this.yaw = Math.atan2(-v.x, -v.z); k.body = this.golfer.fling(this.round, v, spin);
    // Once clear of the seat, nobody ends up inside or underneath the cart.
    const body = k.body, at = new Vector3(), box = new Matrix4(); body.clear = (q, r) => {
      if (body.time < 0.45) return; at.copy(q).applyMatrix4(box.copy(this.cart.group.matrixWorld).invert()); const x = 0.62 + r - Math.abs(at.x), y = 1 + r - at.y, z = 1.25 + r - Math.abs(at.z); if (x < 0 || z < 0 || y < 0 || at.y < -r) return;
      if (y < x && y < z) at.y += Math.min(y, 0.03); else if (x < z) at.x += Math.sign(at.x || 1) * Math.min(x, 0.03); else at.z += Math.sign(at.z) * Math.min(z, 0.03); q.copy(at.applyMatrix4(this.cart.group.matrixWorld));
    };
  }
  private knock(v: number, at: Vector3, push: Vector3, solid: boolean): void {
    const k = this.crash, world = at.clone().applyMatrix4(this.cart.group.matrixWorld);
    this.hurtCart(wear(v) * (solid ? 1 : 0.7)); if (v > 3.5) this.cart.dent(at, push, Math.min(0.42, (v - 2) * 0.022)); this.onKnock?.(v, world, solid);
    if (!k?.aboard || k.kind === 'sink' || v < 5) return;
    k.bad = Math.max(k.bad, severity(solid ? 'hit' : 'fall', v)); k.speed = Math.max(k.speed, v); if (solid) k.kind = 'hit'; this.throwOut(0.8);
  }
  private hurtCart(by: number): void { const c = this.car; c.health = Math.max(0, c.health - by); if (c.health < 0.12) this.scrap(); }

  /** Moves a cart that nobody is driving, until it lies still. */
  private tumble(dt: number): void {
    const w = this.wreck!, c = this.car, g = this.cart.group, wet = w.wet > 0;
    if (!w.rested) {
      const deep = w.under; w.step(dt); w.place(g.position, g.quaternion); g.updateMatrixWorld(true);
      if (!wet && w.wet > 0) { const v = w.v.length(); this.onSplash?.(w.at.x, w.level, w.at.z, v); this.drown(v); } else if (w.wet > 0 && deep < 0.97 && w.under >= 0.97) this.onSplash?.(w.at.x, w.level, w.at.z, 2);
      c.x = w.at.x; c.y = g.position.y; c.z = w.at.z; const f = FORE.set(0, 0, 1).applyQuaternion(w.turn); if (Math.hypot(f.x, f.z) > 0.3) c.yaw = Math.atan2(f.x, f.z);
      if (w.wet > 1.2 && w.under > 0.12) this.scrap();
      if (w.rested) {
        if (this.course.fenced(c.x, c.z)) this.scrap();
        // Landed on its wheels after all, so it stands like any other parked cart.
        if (w.up > 0.8 && !w.under && !this.course.structures.near(c.x, c.z)) { this.wreck = null; Object.assign(c, { vx: 0, vz: 0, vy: 0, air: 0, steer: 0, y: this.course.stand(c.x, c.z, c.y) }); this.settled = false; }
      }
    }
  }
  /** Water finds the driver whatever else went wrong. */
  private drown(v: number): void { const k = this.crash; if (!k?.aboard) return; k.bad = Math.max(k.bad, severity('sink', v)); if (k.kind === 'fall' && k.bad < 0.4) k.kind = 'sink'; }

  /** The nearest dry spot with room to stand, looking further and further out. */
  private ashore(x0: number, z0: number): Spot {
    for (let r = 0; r < 120; r += 1) for (let a = 0; a < 20; a++) {
      const x = x0 + Math.cos((a / 20) * 2 * Math.PI) * r, z = z0 + Math.sin((a / 20) * 2 * Math.PI) * r, c = this.course;
      if (this.dry(x, z, 0.8) && !c.treesNear(x, z).some((t) => Math.hypot(t.x - x, t.z - z) < t.trunkRadius + 0.5) && !(c.structures.near(x, z) && c.structures.push(x, z, c.height(x, z) + 0.9, 0.4, this.wall)) && Math.hypot(x - c.pin.x, z - c.pin.z) > 1 && Math.hypot(x - this.car.x, z - this.car.z) > 1.9) return { x, z };
      if (!r) break;
    }
    return { x: x0, z: z0 };
  }

  private suffer(real: number): void {
    const k = this.crash!, w = this.wreck; k.t += real;
    // The worst moment goes by slowly.
    const dt = real * (k.kind !== 'sink' && !k.trip && k.t < 1.5 ? 0.42 : k.stage === 'dead' ? 0.5 : 1); if (w) this.tumble(dt); else this.idleCart(dt);
    let x = this.at.x, y = this.at.y, z = this.at.z;
    if (k.aboard) {
      this.golfer.drive(dt, this.frame.copy(this.cart.bodywork.matrixWorld), this.car.steer, 0, 3); x = this.car.x; z = this.car.z; y = this.car.y;
      if (!w || (w.rolling && k.t > 0.5 && !w.under)) { this.regain(); return; }
      if (w.under ? w.wet > (w.under > 0.6 ? 2.4 : 3.2) : k.t > 7 || w.rested) this.settle(true);
      else if (!w.under && w.up < 0.3) { k.kind = 'roll'; k.bad = Math.max(k.bad, severity('roll', Math.hypot(w.v.x, w.v.z))); this.throwOut(0.8); }
    } else if (k.stage === 'fall' || k.stage === 'dead') {
      const b = k.body!, dry = !b.swam; b.step(dt); this.golfer.flop(real, b); const h = b.hips; x = h.x; z = h.z; y = h.y - 0.5;
      if (dry && b.swam) this.onSplash?.(h.x, h.y, h.z, 5);
      if (k.stage === 'fall' && (b.rested || k.t > 8) && k.t > 2) this.settle(false);
    } else if (k.stage === 'rise') {
      k.hold += real; this.golfer.rise(real, this.at.x, this.at.y, this.at.z, this.yaw);
      if (k.hold > 1.05) { this.crash = null; this.mode = 'foot'; this.speed = 0; this.onUp?.(); return; }
    }
    if (k.stage !== 'rise') { const e = ease(k.t < 0.1 ? 30 : 9, real); this.at.x += (x - this.at.x) * e; this.at.y += (y - this.at.y) * e; this.at.z += (z - this.at.z) * e; }
    const round = k.swing * ease(1.6, real); this.orbit += round; k.swing -= round;
    if (k.stage === 'dead') { this.orbit += real * 0.1 * Math.sign(k.swing || 1); this.tilt += (0.34 - this.tilt) * ease(0.7, real); }
    this.speed = 0;
  }
  /** Down on four wheels with the driver still in the seat. */
  private regain(): void {
    const w = this.wreck, c = this.car; this.crash = null; this.mode = 'cart';
    if (w) { Object.assign(c, { x: w.at.x, z: w.at.z, vx: w.v.x, vz: w.v.z, vy: 0, air: 0, y: this.course.stand(w.at.x, w.at.z, w.at.y) }); this.wreck = null; }
    this.onUp?.();
  }
  /** Everything has stopped: find out what it cost. `swim` when the cart went down with its driver. */
  private settle(swim: boolean): void {
    const k = this.crash!, b = k.body, wet = swim ? !!this.wreck?.under : b!.swam;
    // The ground is one thing. A tree on the way there is another.
    if (b) k.bad = Math.max(k.bad, k.kind === 'ball' || k.kind === 'club' ? 0 : severity('hit', b.struck) * 0.95); k.aboard = false;
    if (this.onDown?.({ kind: k.kind, bad: k.bad, speed: k.speed, swam: wet, mercy: k.mercy, trip: k.trip, by: k.by })) { k.stage = 'dead'; if (!b) { k.body = this.golfer.fling(this.round, new Vector3(0, 1, 0), new Vector3()); } return; }
    const from = b ? b.hips : new Vector3(this.car.x, 0, this.car.z), to = this.dry(from.x, from.z, 0.5) && !wet && b && Math.hypot(from.x - this.car.x, from.z - this.car.z) > 1.9 ? { x: from.x, z: from.z } : this.ashore(from.x, from.z);
    const face = b ? b.p[12] : from, dx = to.x - face.x, dz = to.z - face.z; this.yaw = wet ? Math.atan2(dx, dz) : Math.atan2(-dx, -dz);
    this.at.x = to.x; this.at.z = to.z; this.at.y = this.course.stand(to.x, to.z, b && !wet ? b.hips.y : this.car.y + 2); k.stage = 'rise';
    if (wet) { this.golfer.cut(); this.orbit = Math.atan2(from.x - to.x, to.z - from.z); this.tilt = 0.2; this.rig.cut(); }
  }

  // -------------------------------------------------------------------- cart

  /** Moves a body out of any wall it is touching. */
  private clear(p: { x: number; y: number; z: number }, r: number): { x: number; z: number } | null {
    const b = this.course.structures, w = this.wall; if (!b.near(p.x, p.z) || !b.push(p.x, p.z, p.y + 0.9, r, w)) return null;
    p.x += w.x * w.depth; p.z += w.z * w.depth; return w;
  }
  /** Ground, or a bridge that something at height `y` is on, that is clear of water and inside the course. */
  private dry(x: number, z: number, margin: number, y = -Infinity): boolean {
    const c = this.course; if (c.fenced(x, z)) return false;
    return c.fields.water.bilinear(x, z) < -margin || (c.structures.near(x, z) && c.structures.floor(x, z, y) !== null);
  }

  /** Parks the cart on good ground beside `spot`, clear of the line toward `aim` (radians) and of the view behind it. */
  park(spot: Spot, aim: number, near = 6.5): void {
    if (this.leave || this.walkingOnly || (this.barred && this.car.dead)) return;
    const c = this.course, fx = Math.sin(aim), fz = -Math.cos(aim);
    for (let r = near + this.slot * 3.2; r < 60; r += 1.5) for (const side of [1, -1]) for (const back of [0.5, 2, -1.5, 4]) {
      const x = spot.x - fz * side * r - fx * back, z = spot.z + fx * side * r - fz * back, s = c.surface(x, z);
      if (s === 'green' || s === 'sand' || s === 'tee' || s === 'fringe' || (s === 'prairie' && r < 25) || !this.dry(x, z, 2.5) || c.structures.near(x, z) || c.roads?.at(x, c.height(x, z), z, 2)) continue;
      if (Math.hypot(x - c.pin.x, z - c.pin.z) < 9 || c.treesNear(x, z).some((t) => Math.hypot(t.x - x, t.z - z) < t.trunkRadius + 2) || this.others().some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 2.4)) continue;
      if (Math.abs(c.height(x + 1, z) - c.height(x - 1, z)) > 0.5 || Math.abs(c.height(x, z + 1) - c.height(x, z - 1)) > 0.5) continue;
      if (this.car.dead) this.fresh(); this.wreck = null;
      Object.assign(this.car, { x, y: c.height(x, z), z, yaw: Math.PI - aim + side * 0.35, vx: 0, vz: 0, vy: 0, air: 0, tip: 0, tipV: 0, steer: 0.25 * side, sway: 0, dive: 0, lift: 0 });
      this.settled = false; this.idleCart(0.001); return;
    }
  }
  /** Moves the cart if it stands in the way of a shot from `spot`, or was left far behind. */
  tidy(spot: Spot, aim: number, limit: number): void {
    if (this.crash) return;
    const dx = this.car.x - spot.x, dz = this.car.z - spot.z, ahead = dx * Math.sin(aim) - dz * Math.cos(aim), across = Math.abs(dx * Math.cos(aim) + dz * Math.sin(aim));
    const blocking = ahead > -9 && ahead < 60 && across < 2.6 + Math.max(0, ahead) * 0.04 && Math.hypot(dx, dz) < 60;
    if (blocking || Math.hypot(dx, dz) > limit || ['green', 'fringe', 'sand'].includes(this.course.surface(this.car.x, this.car.z))) this.park(spot, aim, this.course.surface(spot.x, spot.z) === 'green' ? 12 : 6.5);
  }

  enter(): void { if (!this.nearCart || this.golfer.busy || this.swiping !== null || this.cartState !== 'fine') return; this.mode = 'cart'; this.stopping = false; this.idleLook = 9; this.car.vx = this.car.vz = 0; }
  /** Puts the cart at `x, z`, standing still, with the golfer at the wheel. */
  seat(x: number, z: number, yaw: number): void { Object.assign(this.car, { x, z, y: this.course.stand(x, z, this.course.height(x, z) + 1), yaw, vx: 0, vz: 0, vy: 0, air: 0, tip: 0, tipV: 0, steer: 0, sway: 0, dive: 0, lift: 0 }); this.start(x, this.car.y, z, yaw, Math.PI - yaw); this.mode = 'cart'; this.stopping = false; this.settled = false; }
  private stopping = false;
  /** True once a cart asked to stop has slowed enough to step out of. */
  get stopped(): boolean { return this.stopping && this.mode === 'cart' && this.cartSpeed <= 1.5; }
  exit(): boolean {
    if (this.mode !== 'cart' || this.golfer.busy) return false;
    // Asked for at speed, the cart brakes to a stop first.
    if (this.cartSpeed > 1.5) { this.stopping = true; return false; }
    this.stopping = false;
    const c = this.car;
    // Either side of the seats, or failing that anywhere close with room to stand.
    const spots = [[1, 0], [-1, 0], ...[0.4, 0.8, -0.8, 1.6, 2.4, 3.2].map((a) => [Math.cos(a), Math.sin(a)])];
    for (const far of [1.25, 1.9, 3, 5, 8]) for (const [side, end] of spots) {
      const x = c.x + (Math.cos(c.yaw) * side + Math.sin(c.yaw) * end) * far, z = c.z + (Math.cos(c.yaw) * end - Math.sin(c.yaw) * side) * far;
      if (!this.dry(x, z, 0.4) || this.course.treesNear(x, z).some((t) => Math.hypot(t.x - x, t.z - z) < t.trunkRadius + 0.4)) continue;
      this.at.x = x; this.at.z = z; this.at.y = this.course.stand(x, z, c.y); this.yaw = c.yaw; this.speed = 0; this.mode = 'foot'; c.vx = c.vz = 0; return true;
    }
    return false;
  }

  private rollCart(dt: number, ahead: number, right: number): void {
    const c = this.car, g = this.course, sin = Math.sin(c.yaw), cos = Math.cos(c.yaw);
    let along = c.vx * sin + c.vz * cos; if (this.stopping) ahead = -Math.sign(along);
    let across = c.vx * cos - c.vz * sin;
    if (c.dead) ahead = Math.min(0, ahead) * 0.3;
    // Worn-out motors are slow, and bent axles pull to one side.
    const fit = c.health > 0.85 ? 1 : 0.5 + 0.5 * (c.health / 0.85), TOP = TOP_SPEED * fit, held = c.air > 0.12, ford = this.round.depth(c.x, c.z);
    const fording = ford > 0.05 && c.y < g.waterLevel(c.x, c.z); if (held) { ahead = 0; right = 0; }
    const s = this.under(c), soft = s === 'sand' ? 0.3 : s === 'green' || s === 'fringe' ? 0.6 : s === 'waste' ? 0.7 : s === 'rock' ? 0.45 : s === 'prairie' ? 0.62 : s === 'rough' || s === 'straw' || s === 'native' ? 0.86 : 1, { wet = 0, snow = 0 } = this.sky(), on = footing(s, wet, snow), top = TOP * (fording ? 0.3 : soft * on.top), bite = 0.35 + 0.65 * on.grip;
    if (s === 'green' || s === 'sand') { if (!c.warned) { c.warned = true; this.onKeepOff?.(s); } } else if (s === 'fairway' || s === 'rough') c.warned = false;
    const slope = (g.stand(c.x + sin * 0.8, c.z + cos * 0.8, c.y) - g.stand(c.x - sin * 0.8, c.z - cos * 0.8, c.y)) / 1.6, was = along;
    if (Math.abs(ahead) < 0.06) along -= Math.sign(along) * Math.min(Math.abs(along), 2.4 * on.drag * dt);
    else if (ahead > 0) along += (along < 0 ? 11 * on.grip : 8.5 * bite * fit * Math.max(0, 1 - along / top)) * ahead * dt;
    else along += (along > 0.1 ? 12 * on.grip : 4 * Math.max(0, 1 + along / REVERSE)) * ahead * dt;
    if (along > top && !held) along -= Math.min(along - top, (fording ? 16 : 9) * dt);
    if (Math.abs(along) > 0.3) along -= slope * 3.2 * dt;
    // Tyres pull the sideways slide back into line, a little late on grass.
    across *= Math.exp(-dt * (held ? 0 : (s === 'green' || s === 'sand' ? 4 : 6.5) * on.grip ** 1.4));
    const limit = MathUtils.lerp(0.58, 0.085, Math.min(1, Math.abs(along) / TOP_SPEED)), turn = -right * limit + (1 - fit) * 0.05 * smooth(2, 8, Math.abs(along));
    c.steer += Math.max(-2.6 * dt, Math.min(2.6 * dt, turn - c.steer));
    const spin = (along / WHEELBASE) * Math.tan(c.steer);
    c.vx = along * sin + across * cos; c.vz = along * cos - across * sin; c.yaw += spin * dt;
    // Turning throws the weight outward. The ground falling away that side helps it over.
    const out = Math.sign(spin) || 1, lie = Math.atan2(g.stand(c.x + cos * TRACK, c.z - sin * TRACK, c.y) - g.stand(c.x - cos * TRACK, c.z + sin * TRACK, c.y), TRACK * 2);
    c.side += (lie - c.side) * ease(7, dt); const slant = Math.tan(c.side), swing = along * spin, down = Math.abs(slant) > 0.5 && slant * out < 0 ? -out : out, load = held ? 0 : tipping(Math.abs(along), down === out ? swing * on.grip : 0, slant * down);
    if (load > 1 || c.tip * down > 0.02) c.tipV += (load - 1) * (load > 1 ? 9.5 : 16) * down * dt; else { c.tip *= Math.exp(-9 * dt); c.tipV *= Math.exp(-12 * dt); }
    c.tip += c.tipV * dt; if (c.tip * down < 0) { c.tip = 0; c.tipV = 0; } this.squeal = held ? 0 : smooth(0.6, 1.05, load) * smooth(4, 9, Math.abs(along));
    if (Math.abs(c.tip) > 0.58) { const v = Math.abs(along); this.lose('roll', v, [Math.sign(c.tip) * (2.4 + v * 0.2) + c.tipV * 0.5, spin * 0.6, 0]); return; }
    let nx = c.x + c.vx * dt, nz = c.z + c.vz * dt;
    // Two circles stand in for the body.
    for (const end of [0.75, -0.75]) {
      const px = nx + sin * end, pz = nz + cos * end;
      for (const t of g.treesNear(px, pz)) {
        const ox = px - t.x, oz = pz - t.z, d = Math.hypot(ox, oz) || 1, r = t.trunkRadius + 0.62;
        if (d < r) { nx += (ox / d) * (r - d); nz += (oz / d) * (r - d); if (this.hitSomething(ox / d, oz / d, 0.35, t.trunkRadius > 0)) return; }
      }
      for (const o of this.others()) { const ox = px - o.x, oz = pz - o.z, d = Math.hypot(ox, oz) || 1, r = o.r + 0.6; if (d < r) { nx += (ox / d) * (r - d); nz += (oz / d) * (r - d); if (this.hitSomething(ox / d, oz / d, 0.35, true, o)) return; } }
      const body = { x: px, y: c.y, z: pz }, wall = this.clear(body, 0.62); if (wall) { nx += body.x - px; nz += body.z - pz; if (this.hitSomething(wall.x, wall.z)) return; }
      // The edge of the property turns the cart back without hurting it.
      if (g.fenced(px, pz)) { nx = c.x; nz = c.z; c.vx *= -0.2; c.vz *= -0.2; }
    }
    // Over a crest or off a drop the wheels leave the ground.
    const floor = g.stand(nx, nz, c.y), fallen = c.vy - 13 * dt, flown = c.y + fallen * dt;
    if (flown > floor + 0.05 && Math.abs(along) > 5) {
      c.vy = fallen; c.air = flown - floor; c.y = flown; c.x = nx; c.z = nz;
      if (c.air > 1.15) { this.idleCart(dt); this.lose('fall', Math.abs(along), [0, 0, 0.35]); return; }
    } else {
      const climb = (floor - c.y) / Math.max(dt, 0.004), blow = c.air > 0 ? climb - c.vy : 0; if (blow > 3.5) { c.liftV -= blow * 0.12; this.onBump?.(blow * 0.6); if (blow > 6.5) this.hurtCart(wear(blow) * 0.6); }
      c.vy += (Math.max(-9, Math.min(6, climb)) - c.vy) * ease(16, dt); c.air = 0; c.x = nx; c.z = nz; c.y = floor;
    }
    // A creek can be driven through. Anything up to the seats stops the motor for good.
    const deep = c.air > 0 ? 0 : this.round.depth(nx, nz), sea = g.waterLevel(nx, nz); if (deep > 0.08 && c.y < sea) {
      if (!this.wading) this.onSplash?.(nx, sea, nz, Math.abs(along)); this.wading = true;
      if (deep > 0.55) { this.idleCart(dt); this.lose('sink', Math.abs(along)); this.drown(Math.abs(along)); return; }
    } else this.wading = false;
    c.roll += (along * dt) / WHEEL; c.bumped -= dt;
    this.speed = Math.abs(along); this.rolled += Math.hypot(c.vx, c.vz) * dt;
    const every = s === 'sand' || s === 'green' || s === 'fringe' ? 0.2 : 0.4;
    if (this.rolled > every && this.onWheel) {
      // Wheels spin when the pedal is stamped on, and slide when the cart is thrown about.
      const slip = Math.min(1, Math.max(0, Math.abs(across) - 0.35) * 0.45 + Math.max(0, Math.abs(along - was) / Math.max(dt, 0.001) - 6.5) * 0.14), angle = Math.atan2(c.vz, c.vx);
      for (const end of Math.abs(c.steer) > 0.12 ? [AXLE_REAR, AXLE_FRONT] : [AXLE_REAR]) for (const side of [TRACK, -TRACK]) {
        const x = c.x + cos * side + sin * end, z = c.z - sin * side + cos * end; this.onWheel(x, z, angle, this.rolled, this.under({ x, y: c.y, z }), slip, this.speed);
      }
      this.rolled = 0;
    }
    // Springs: the body leans out of turns, dips under braking and bobs over bumps.
    const push = Math.max(-3, Math.min(3, along * spin)), pull = Math.max(-6, Math.min(6, (along - was) / Math.max(dt, 0.001)));
    c.swayV += (-90 * c.sway - 9 * c.swayV + push * 0.95) * dt; c.sway += c.swayV * dt;
    c.diveV += (-90 * c.dive - 9 * c.diveV - pull * 0.75) * dt; c.dive += c.diveV * dt;
    this.settled = false;
  }
  private wading = false;
  /** True when it was hard enough to end the drive. */
  private hitSomething(nx: number, nz: number, bounce = 0.35, hard = true, o: Solid | null = null): boolean {
    const c = this.car, into = -((c.vx - (o?.vx ?? 0)) * nx + (c.vz - (o?.vz ?? 0)) * nz); if (into <= 0) return false;
    // Two carts share a blow between them.
    if (o?.met) { if (into > 0.6) o.met(into, -nx, -nz); this.blameless = 1; if (hard && into > 8) { c.vx += nx * into * 0.55; c.vz += nz * into * 0.55; } else bounce = -0.35; }
    if (hard && into > 8) { this.idleCart(0.001); this.lose('hit', into); return true; }
    if (hard && into > 3 && c.bumped < 0) {
      const at = new Vector3(-nx, 0, -nz).applyQuaternion(this.cart.group.quaternion.clone().invert()), push = at.clone().negate(); at.multiplyScalar(at.z * at.z > 0.4 ? 1.2 : 0.6).setY(0.55);
      this.hurtCart(wear(into)); this.cart.dent(at, push, (into - 2) * 0.02);
    }
    c.vx += nx * into * (1 + bounce); c.vz += nz * into * (1 + bounce);
    if (into > 0.8 && c.bumped < 0) { this.onBump?.(into); c.diveV += into * 0.3; c.bumped = 0.4; }
    return false;
  }

  /** Seconds in which any crash is put down to somebody else's cart. */
  private blameless = 0;
  /** Another cart has run into this one at `speed`, pushing it along `x, z`. A parked one is shoved, or sent rolling. */
  rammed(speed: number, x: number, z: number, by?: string, mercy = true): void {
    const c = this.car; if (this.wreck || c.dead || this.crash) return; this.by = by; this.blameless = mercy ? 1 : 0; const share = mercy ? 0.65 : 0.85; c.vx += x * speed * share; c.vz += z * speed * share;
    if (speed > 8 || (this.mode !== 'cart' && speed > 5)) { this.idleCart(0.001); this.grim = !mercy; this.lose('hit', speed); this.grim = false; return; }
    const at = new Vector3(-x, 0, -z).applyQuaternion(this.cart.group.quaternion.clone().invert()), push = at.clone().negate(); at.multiplyScalar(at.z * at.z > 0.4 ? 1.2 : 0.6).setY(0.55); this.settled = false;
    if (speed > 3) { this.hurtCart(wear(speed)); this.cart.dent(at, push, (speed - 2) * 0.02); } this.onBump?.(speed); c.swayV += speed * 0.25;
  }
  /** Swings the club at whatever is in front. False when the golfer cannot just now. */
  swipe(): boolean { if (this.mode !== 'foot' || this.crash || this.swiping !== null) return false; this.swiping = 0; return true; }
  /** The cart and how it is posed, for friends to see. */
  get machine(): { place: Matrix4; roll: number; steer: number } { return { place: this.cart.group.matrixWorld, roll: this.car.roll, steer: this.car.steer }; }
  /** How long the golfer has been down, or on the way up again. Null when they are neither. */
  get down(): { up: boolean; time: number; aboard: boolean } | null { const k = this.crash; return k && { up: k.stage === 'rise', time: k.stage === 'rise' ? k.hold : k.t, aboard: k.aboard }; }

  /** Rests the four wheels on the ground. */
  private idleCart(dt: number): void {
    if (this.walkingOnly || this.car.x === FAR) return;
    if (this.wreck) { this.tumble(dt); return; }
    if (this.settled) return;
    const c = this.car, g = this.course, sin = Math.sin(c.yaw), cos = Math.cos(c.yaw), h = (side: number, end: number) => g.stand(c.x + cos * side + sin * end, c.z - sin * side + cos * end, c.y);
    const fl = h(TRACK, AXLE_FRONT), fr = h(-TRACK, AXLE_FRONT), rl = h(TRACK, AXLE_REAR), rr = h(-TRACK, AXLE_REAR), y = (fl + fr + rl + rr) / 4;
    const pitch = Math.atan2((rl + rr - fl - fr) / 2, WHEELBASE), roll = Math.atan2((fl + rl - fr - rr) / 2, TRACK * 2);
    // Tipping turns it about whichever wheels are still down.
    const tip = c.tip, s = Math.sign(tip), up = TRACK * Math.sin(Math.abs(tip)), over = -s * TRACK * (1 - Math.cos(tip));
    this.cart.group.position.set(c.x + cos * over, y + up + Math.max(0, c.air), c.z - sin * over); this.cart.group.quaternion.setFromEuler(new Euler(pitch, c.yaw, roll + tip, 'YXZ'));
    const jolt = Math.abs(fl + rr - fr - rl) * 0.4 + (this.speed > 0.5 ? Math.sin(c.roll * 1.9) * 0.0035 * Math.min(1, this.speed / 4) : 0);
    c.liftV += (-140 * (c.lift - jolt) - 11 * c.liftV) * dt; c.lift += c.liftV * dt;
    this.cart.bodywork.position.y = c.lift; this.cart.bodywork.rotation.set(c.dive, 0, c.sway);
    this.cart.pose(c.roll, c.steer);
    this.cart.group.updateMatrixWorld(true);
    if (this.mode === 'foot') this.settled = true;
  }

  // -------------------------------------------------------------------- foot

  private leant = 0; private climb: { t: number; x: number; z: number; dx: number; dz: number } | null = null;
  /** Up and over a wall, for a second. */
  private scale(dt: number): void {
    const k = this.climb!, t = Math.min(1, (k.t += dt / 0.95)); this.at.x = k.x + k.dx * t; this.at.z = k.z + k.dz * t; this.speed = 0.8; this.lean = 0.12 * Math.sin(t * Math.PI);
    this.at.y = this.course.stand(this.at.x, this.at.z, this.at.y) + 1.02 * Math.min(1, Math.sin(t * Math.PI) * 1.5); if (t === 1) this.climb = null;
  }
  private walk(dt: number, i: Steering): void {
    if (this.climb) { this.scale(dt); return; }
    const c = this.course, l = Math.min(1, Math.hypot(i.ahead, i.right));
    let want = 0;
    if (l > 0.08) {
      want = i.sprint ? 4.2 * this.pace : l < 0.55 ? 0.7 + l * 0.9 : 1.55;
      const s = c.surface(this.at.x, this.at.z); if (s === 'sand') want *= 0.62; else if (s === 'rough') want *= 0.94;
      want *= this.stagger.pace; const heading = this.orbit + Math.atan2(i.right, i.ahead) + this.stagger.veer, facing = Math.PI - heading, turn = turnTo(this.yaw, facing), rate = MathUtils.lerp(11, 6.5, Math.min(1, this.speed / 6));
      const step = turn * ease(rate, dt); this.yaw += step;
      this.bank += (Math.max(-0.22, Math.min(0.22, (step / Math.max(dt, 0.001)) * this.speed * 0.012)) - this.bank) * ease(8, dt);
      // Slow for sharp turns rather than skating round them.
      want *= 1 - 0.55 * Math.min(1, Math.abs(turn) / 2.2);
    } else this.bank *= Math.exp(-8 * dt);
    const was = this.speed, k = want > this.speed ? 7.5 : 11;
    this.speed += Math.max(-k * dt, Math.min(k * dt, want - this.speed));
    this.lean += (Math.max(-0.12, Math.min(0.12, ((this.speed - was) / Math.max(dt, 0.001)) * 0.014)) - this.lean) * ease(9, dt);
    if (this.speed < 0.02) return;
    let dx = Math.sin(this.yaw) * this.speed * dt, dz = Math.cos(this.yaw) * this.speed * dt;
    // Water stops the golfer, unless they are already in it and heading out.
    const depth = (x: number, z: number) => c.fields.water.bilinear(x, z), now = depth(this.at.x, this.at.z);
    const wet = (x: number, z: number) => !this.dry(x, z, 0.35, this.at.y) && !(now > -0.35 && depth(x, z) < now);
    if (wet(this.at.x + dx, this.at.z)) dx = 0; if (wet(this.at.x + dx, this.at.z + dz)) dz = 0;
    this.at.x += dx; this.at.z += dz;
    for (const t of c.treesNear(this.at.x, this.at.z)) this.keepOut(t.x, t.z, t.trunkRadius + 0.32);
    this.keepOut(c.pin.x, c.pin.z, 0.25); for (const o of this.others()) this.keepOut(o.x, o.z, o.r + 0.3); for (const p of this.folk()) this.keepOut(p.x, p.z, 0.55);
    // Around the cart, which is a box.
    const q = this.car, sin = Math.sin(q.yaw), cos = Math.cos(q.yaw), rx = this.at.x - q.x, rz = this.at.z - q.z, side = rx * cos - rz * sin, end = rx * sin + rz * cos, W = 0.95, L = 1.6;
    if (!this.walkingOnly && Math.abs(side) < W && Math.abs(end) < L) {
      let s = side, e = end; if (W - Math.abs(side) < L - Math.abs(end)) s = Math.sign(side) * W; else e = Math.sign(end) * L;
      this.at.x = q.x + s * cos + e * sin; this.at.z = q.z - s * sin + e * cos;
    }
    const wall = this.clear(this.at, 0.3); this.at.y = c.stand(this.at.x, this.at.z, this.at.y);
    // Whoever leans on the wall beside a road for a moment climbs over it.
    const into = wall && c.roads?.at(this.at.x, this.at.y, this.at.z)?.road.data.walls ? -(wall.x * Math.sin(this.yaw) + wall.z * Math.cos(this.yaw)) : 0; this.leant = into > 0.5 && l > 0.08 ? this.leant + dt : 0;
    if (this.leant > 0.2) { this.leant = 0; this.climb = { t: 0, x: this.at.x, z: this.at.z, dx: -wall!.x * 1.15, dz: -wall!.z * 1.15 }; }
  }
  private keepOut(x: number, z: number, r: number): void {
    const ox = this.at.x - x, oz = this.at.z - z, d = Math.hypot(ox, oz);
    if (d < r && d > 0) { this.at.x = x + (ox / d) * r; this.at.z = z + (oz / d) * r; }
  }

  // -------------------------------------------------------------- frame loop

  /** Lets the scene keep the parked cart still while other things happen. */
  rest(dt: number): void { this.idleCart(dt); }

  update(dt: number, i: Steering): void {
    this.vapour(dt); this.blameless -= dt; this.stagger.update(dt); if (this.mode === 'foot' && this.swiping === null && Math.random() < this.stagger.tripping(this.speed) * dt) this.trip(); if (this.crash) { this.suffer(dt); this.look(dt, i); return; }
    const locked = this.golfer.busy && this.mode === 'cart';
    if (this.mode === 'cart') {
      const w = this.stagger.drive(dt, locked ? 0 : i.ahead, locked ? 0 : i.right, this.speed); this.rollCart(dt, w.ahead, w.right); if (this.crash) { this.suffer(0.001); this.look(dt, i); return; } this.idleCart(dt);
      this.at.x = this.car.x; this.at.y = this.car.y; this.at.z = this.car.z; this.yaw = this.car.yaw;
      this.golfer.drive(dt, this.frame.copy(this.cart.bodywork.matrixWorld), this.car.steer, this.car.sway * 0.8, this.speed);
    } else {
      this.idleCart(dt); this.walk(dt, i);
      const s = { speed: this.speed, lean: this.lean + this.stagger.lean, bank: this.bank + this.stagger.bank }, was = this.swiping;
      if (was === null) this.golfer.move(dt, this.at.x, this.at.z, this.yaw, s, this.club);
      else {
        const t = this.swiping = was + dt; this.golfer.swipe(dt, this.at.x, this.at.z, this.yaw, s, this.club ?? '7i', t); if (was < CLOUT && t >= CLOUT) this.onSwipe?.(this.yaw); if (t > SWIPE) this.swiping = null;
      }
    }
    this.look(dt, i);
  }

  /** Smoke from a tired motor, or bubbles from a drowned one. */
  private vapour(dt: number): void {
    const c = this.car, w = this.wreck; this.fume -= dt; if (this.fume > 0 || (w ? w.wet > 0 && (w.wet > 14 || w.under < 0.6) : c.health > 0.5) || Math.hypot(c.x - this.at.x, c.z - this.at.z) > 90) return;
    const wet = !!w?.wet, p = FORE.set((Math.random() - 0.5) * 0.7, wet ? 0 : 0.75, wet ? (Math.random() - 0.5) * 1.6 : -0.6).applyMatrix4(this.cart.group.matrixWorld);
    this.fume = wet ? 0.07 + w!.wet * 0.02 : 0.1 + c.health * 0.35; if (!wet && w && w.under > 0) return; this.onFume?.(p.x, wet ? w!.level : p.y, p.z, wet);
  }

  private look(dt: number, i: Steering): void {
    const cart = this.mode !== 'foot', view = Math.PI - this.yaw;
    if (i.lookX || i.lookY) { this.orbit += i.lookX; this.tilt = Math.max(-0.22, Math.min(0.95, this.tilt + i.lookY)); this.idleLook = 0; } else this.idleLook += dt;
    // Swing back behind once the player stops looking around. Running at the camera leaves it alone.
    if (this.idleLook > 1.1 && this.speed > 0.6) {
      const off = turnTo(this.orbit, cart && this.car.vx * Math.sin(this.car.yaw) + this.car.vz * Math.cos(this.car.yaw) < -0.4 ? view + Math.PI : view), k = cart ? 1 : Math.max(0, Math.cos(off / 2)) ** 2;
      this.orbit += off * k * ease((cart ? 2.6 : 1.1) * Math.min(1, this.speed / 3), dt); this.tilt += ((cart ? 0.2 : 0.14) - this.tilt) * ease(0.8, dt);
    }
    const fast = Math.min(1, this.speed / (cart ? TOP_SPEED : 4.2)), fx = Math.sin(this.orbit), fz = -Math.cos(this.orbit), base = this.crash ? Math.max(this.at.y, this.course.waterLevel(this.at.x, this.at.z) - 0.3) : this.at.y, built = this.course.structures;
    // At speed the cart's lens opens wide and the eye moves in, so the cart stays about its size while the ground stretches away and the edges rush past.
    const zoom = cart && !this.crash && !STILL_EYES?.matches ? rushAt(this.speed) : 0;
    const long = this.crash ? 6.4 : cart ? 5.6 - zoom * 1.2 : 3.5 + fast * 0.7, high = this.crash ? 0.95 : cart ? 1.55 : 1.42, shoulder = cart ? 0 : 0.42, up = Math.sin(this.tilt), flat = Math.cos(this.tilt);
    // The point looked at sits by the golfer's shoulder, so the way ahead stays open.
    const px = this.at.x - fz * shoulder, pz = this.at.z + fx * shoulder, py = base + high;
    let clear = long;
    for (let d = 0.6; d <= long; d += 0.3) {
      const x = px - fx * flat * d, z = pz - fz * flat * d, y = py + up * d;
      const solid = built.near(x, z) && (y > built.ceiling(x, z, base) - 0.25 || built.push(x, z, y, 0.2, this.wall));
      if (solid || this.course.bars.some((b) => { const out = (x - b.x) * b.out[0] + (z - b.z) * b.out[1], along = (x - b.x) * b.out[1] - (z - b.z) * b.out[0]; return out > -1 && out < (b.stand ?? 0) + 0.25 && Math.abs(along) < 2; }) || y < this.course.stand(x, z, base) + 0.28 || this.course.treesNear(x, z).some((t) => Math.hypot(t.x - x, t.z - z) < t.trunkRadius + 0.2)) { clear = Math.max(0.8, d - 0.3); break; }
    }
    this.reach += (clear - this.reach) * (clear < this.reach ? ease(18, dt) : ease(3, dt));
    const x = px - fx * flat * this.reach, z = pz - fz * flat * this.reach, y = py + up * this.reach;
    this.rig.want(x, y - Math.max(this.course.height(x, z), this.course.waterLevel(x, z)), z, { x: px + fx * 6, y: py - up * 4.2, z: pz + fz * 6 }, cart ? 54 + zoom * 22 : 52 + fast * 7);
    this.rig.update(dt, this.easeIn > 0 ? 5 : 16, this.easeIn > 0 ? 6 : 18); this.easeIn -= dt;
  }
  /** The cart's own speed over the ground. */
  get velocity(): { vx: number; vz: number } { return { vx: this.car.vx, vz: this.car.vz }; }
  /** Seconds left of a gentler camera, for taking over from another view. */
  easeIn = 0;
}
/** Where a cart that nobody has is kept. */
const FAR = 1e6;
const UP = new Vector3(0, 1, 0), FORE = new Vector3();
/** People who have asked their device for less movement get a steady lens. */
const STILL_EYES = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
