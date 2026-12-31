import { Frustum, Group, Matrix4, type PerspectiveCamera, Quaternion, Sphere, Vector3 } from 'three';
import { COUNTER, DrinksCartModel, SHELL } from '../actors/drinksCart';
import type { Golfer } from '../actors/golfer';
import type { Pose, Rig } from '../actors/rig';
import { cartBar, houseOf, type Bar } from '../course/bars';
import type { Course } from '../course/course';
import type { Van } from '../net/friend';
import { gesture } from '../people/acts';
import type { Look } from '../people/look';
import { Trolley, driver, type Scene, type Told } from '../people/trolley';
import type { BallSim } from '../physics/ball';
import { BALL_RADIUS } from '../physics/types';
import { sunDirection } from '../render/sun';
import type { Solid } from './explore';

type Spot = { x: number; z: number };
/** Further than this from the eye a cart is not drawn, and a driver not made. */
const SIGHT = 420, MAKE = 90;
const STILL = { speed: 0, lean: 0, bank: 0 }, UP = new Vector3(0, 1, 0), N = new Vector3(), P = new Vector3(), Q = new Quaternion(), TILT = { x: 0, y: 0, z: 0 }, VIEW = new Frustum(), LENS = new Matrix4(), ROOM = new Sphere(new Vector3(), 1.6);
const smooth = (a: number, b: number, v: number): number => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** One drinks cart as it is seen, whoever's game is in charge of it. */
export class Stall {
  readonly model: DrinksCartModel; look: Look; person: Golfer | null = null; at: Van;
  /** Seconds since the driver last handed something over, was last hit, and since the cart pulled up. */
  sold = 9; sore = 9; here = 0;
  private roll = 0; private readonly inverse = new Matrix4(); private seed = -1; private facing = 0; private fit = false;

  constructor(private readonly course: Course, readonly colour: number, private readonly crew: Crew, private readonly sun: Vector3, readonly seat: number | null) { this.model = new DrinksCartModel(colour); this.look = driver(0, colour); this.at = { x: 0, y: 0, z: 0, yaw: 0, speed: 0, steer: 0, mode: 'away', seed: 0, out: false, foe: null }; }
  get open(): boolean { return this.at.mode === 'serving' && this.at.out && this.here > 0.5; }
  /** Where the driver stands to serve somebody at `you`. */
  private counter(you: Spot): { x: number; z: number; yaw: number } {
    const { x, z, yaw } = this.at, f = Math.sin(yaw), g = Math.cos(yaw), side = (you.x - x) * g - (you.z - z) * f < 0 ? -1 : 1, px = x + g * side * COUNTER.x + f * COUNTER.z, pz = z - f * side * COUNTER.x + g * COUNTER.z; return { x: px, z: pz, yaw: Math.atan2(you.x - px, you.z - pz) };
  }
  readonly stand = { x: 0, z: 0 };

  update(dt: number, v: Van, eye: Spot, you: Spot): void {
    const { group, shade } = this.model, far = Math.hypot(v.x - eye.x, v.z - eye.z), seen = v.mode !== 'away' && far < SIGHT, was = this.at; this.at = v; this.here = v.mode === 'serving' && v.out ? this.here + dt : 0; this.sold += dt; this.sore += dt;
    group.visible = shade.visible = seen; if (!seen) { this.quit(); return; }
    this.roll += (v.speed * dt) / 0.23; this.course.gradient(v.x, v.z, TILT); N.set(-TILT.x, 1, -TILT.z).normalize();
    group.position.set(v.x, v.y, v.z); group.quaternion.setFromUnitVectors(UP, N).multiply(Q.setFromAxisAngle(UP, v.yaw)); group.updateMatrixWorld(true); this.inverse.copy(group.matrixWorld).invert(); this.model.pose(this.roll, v.steer);
    shade.position.set(v.x - this.sun.x * 0.8, 0, v.z - this.sun.z * 0.8); shade.position.y = this.course.height(shade.position.x, shade.position.z) + 0.035; shade.quaternion.copy(group.quaternion); shade.scale.set(2.7, 1, 4.6);
    if (v.seed !== this.seed) { this.quit(); this.seed = v.seed; this.look = driver(v.seed, this.colour); }
    if (!this.person) { if (far > MAKE) return; this.person = this.crew.hire(v.seed, this.look); this.person.gesture = (p, rig) => this.act(p, rig); this.person.cut(); this.fit = false; }
    const p = this.person, c = this.counter(you); if (v.out) { if (!was.out || !this.fit) { Object.assign(this.stand, { x: c.x, z: c.z }); this.facing = c.yaw; }
      const to = Math.atan2(you.x - this.stand.x, you.z - this.stand.z); this.facing += Math.atan2(Math.sin(to - this.facing), Math.cos(to - this.facing)) * Math.min(1, dt * 3); p.floor = this.course.height(this.stand.x, this.stand.z); p.move(dt, this.stand.x, this.stand.z, this.facing, STILL, null);
    } else p.drive(dt, group.matrixWorld, v.steer, 0, v.speed);
    this.fit = true;
  }
  /** The driver goes off to work on another cart. */
  private quit(): void { if (!this.person) return; this.crew.release(this.person); this.person = null; }

  private act(p: Pose, rig: Rig): void {
    const v = this.at; if (v.mode === 'cross' && this.sore < 3 && v.out) { gesture(p, rig, 'rant', this.sore); return; }
    if (!v.out) { if (v.mode === 'cross') this.fist(p, rig); return; }
    const t = this.here; if (this.sold < 1.3) this.reach(p, rig, smooth(0, 0.35, this.sold) * smooth(1.3, 0.9, this.sold)); else if (t > 0.9 && t < 4.4) gesture(p, rig, 'wave', Math.min(t - 0.9, (4.4 - t) * 0.5));
  }
  private arm(p: Pose, rig: Rig, i: number, k: number, forward: number, out: number, bend: number, curl: number): void { const made = rig.pose().copy(p); rig.swingArm(made, i, forward, out, bend); const h = p.hands[i], w = made.hands[i]; h.at.lerp(w.at, k); h.turn.slerp(w.turn, k); h.elbow.lerp(w.elbow, k); h.curl += (curl - h.curl) * k; h.collar.lerp(w.collar, k); }
  /** Holds something out across the grass. */
  private reach(p: Pose, rig: Rig, k: number): void { this.arm(p, rig, 1, k, 1.25, 0.12, 0.45, 0.55); }
  /** One hand for the wheel and one for you. */
  private fist(p: Pose, rig: Rig): void { const t = this.sore, pump = Math.sin(t * 13); this.arm(p, rig, 0, Math.min(1, smooth(1, 1.6, t)), 1.9 + pump * 0.16, 0.45, 1 + pump * 0.4, 0.95); }

  covers(p: Spot, pad: number): boolean { const { x, z, yaw } = this.at, dx = p.x - x, dz = p.z - z, f = Math.sin(yaw), g = Math.cos(yaw), on = dx * f + dz * g, off = Math.abs(dx * g - dz * f); return off < SHELL[0] + pad && on < SHELL[4] + pad && on > SHELL[3] - pad; }
  /** Whether the ball is touching the cart or its driver, and the way out. */
  touch(ball: BallSim, pad: number): { n: Vector3; deep: number; person: boolean } | null {
    const b = ball.pos, v = this.at; if (!this.model.group.visible || Math.abs(b.x - v.x) + Math.abs(b.z - v.z) > 6 || b.y > v.y + 3) return null;
    if (v.out && this.person) { const dx = b.x - this.stand.x, dz = b.z - this.stand.z, d = Math.hypot(dx, dz) || 1e-3, r = 0.27 + pad; if (d < r && b.y < this.person.group.position.y + 1.8 + pad && dx * ball.vel.x + dz * ball.vel.z < 0) return { n: new Vector3(dx / d, 0.1, dz / d), deep: Math.min(0.3, r - d), person: true }; }
    const p = P.set(b.x, b.y, b.z).applyMatrix4(this.inverse), w = N.set(ball.vel.x, ball.vel.y, ball.vel.z).applyQuaternion(Q.copy(this.model.group.quaternion).invert()), r = BALL_RADIUS + pad, [x, y0, y1, z0, z1] = SHELL;
    if (Math.abs(p.x) > x + r || p.y < y0 - r || p.y > y1 + r || p.z < z0 - r || p.z > z1 + r) return null;
    const faces: [number, number, number, number][] = [[Math.sign(p.x) || 1, 0, 0, x + r - Math.abs(p.x)], [0, 1, 0, y1 + r - p.y], [0, 0, 1, z1 + r - p.z], [0, 0, -1, p.z - z0 + r]];
    const best = faces.filter(([a, c, d]) => a * w.x + c * w.y + d * w.z < 0).sort((a, c) => a[3] - c[3])[0]; if (!best) return null;
    return { n: new Vector3(best[0], best[1], best[2]).applyQuaternion(this.model.group.quaternion), deep: Math.min(best[3], 0.6), person: false };
  }
  /** Solid circles for whoever walks or drives about. */
  get rounds(): { x: number; z: number; r: number }[] { const v = this.at, f = Math.sin(v.yaw), g = Math.cos(v.yaw), on = (d: number, r: number) => ({ x: v.x + f * d, z: v.z + g * d, r }); return [on(0.75, 0.62), on(-0.3, 0.66), on(-1.3, 0.7), ...(v.out ? [{ ...this.stand, r: 0.28 }] : [])]; }
  /** Where to look to see how the driver is taking it. */
  get face(): Spot & { y: number } { const v = this.at; return v.out ? { x: this.stand.x, y: v.y + 1.25, z: this.stand.z } : { x: v.x, y: v.y + 1.15, z: v.z }; }
}

/** The people who drive the drinks carts. Nobody is taken on before they are needed, and few stay for long. */
class Crew {
  private readonly list: { seed: number; golfer: Golfer; used: number; busy: boolean }[] = []; private clock = 0;
  constructor(private readonly make: (l: Look) => Golfer, private readonly scene: Group) {}
  hire(seed: number, look: Look): Golfer {
    let e = this.list.find((q) => q.seed === seed && !q.busy); if (!e) {
      const idle = this.list.filter((q) => !q.busy).sort((a, b) => a.used - b.used)[0]; if (idle && this.list.length > 1) { this.scene.remove(idle.golfer.group); idle.golfer.dispose(); this.list.splice(this.list.indexOf(idle), 1); }
      e = { seed, golfer: this.make(look), used: 0, busy: false }; e.golfer.group.traverse((o) => { o.layers.set(1); o.castShadow = false; }); this.list.push(e); this.scene.add(e.golfer.group);
    }
    e.used = ++this.clock; e.busy = true; e.golfer.group.visible = true; return e.golfer;
  }
  release(g: Golfer): void { g.group.visible = false; g.gesture = null; const e = this.list.find((q) => q.golfer === g); if (e) e.busy = false; }
  dispose(): void { for (const e of this.list) e.golfer.dispose(); this.list.length = 0; }
}

/** Every drinks cart about: the player's own, and in a round with friends theirs too. */
export class Drinks {
  readonly group = new Group(); readonly own: Trolley; readonly bar: Bar | null;
  onTell: (t: Told) => void = () => {};
  private readonly stalls = new Map<number | null, Stall>(); private readonly crew: Crew; private readonly colour: number; private readonly sun: Vector3; private holes = 1; private due = -1;

  constructor(private readonly course: Course, make: (l: Look) => Golfer) {
    this.group.userData.moves = true; const house = houseOf(course.data.id); this.colour = parseInt((house?.decor.awning ?? '#355441').slice(1), 16); this.bar = cartBar(course.data.id); this.sun = sunDirection(course.data); this.crew = new Crew(make, this.group);
    this.own = new Trolley(course, (Math.random() * 16) | 0, Math.random); this.own.onTell = (t) => this.onTell(t);
  }
  /** Whoever drives the player's own cart. */
  get name(): string { return driver(this.own.seed, this.colour).name; }
  clear(): void { this.own.clear(); this.holes = 1; this.due = -1; }
  /** Another hole. The cart comes by every third, and sooner for somebody who needs feeding. */
  hole(hunger: number, wanted: boolean): void { this.holes++; if (wanted && !this.own.here && this.holes >= (hunger > 0.3 ? 1 : hunger ? 2 : 3)) this.due = 9 + Math.random() * 22; }
  private seen = false;
  /** Sends for the cart now. */
  call(): boolean { this.due = -1; this.arrive(); return this.own.send(true); }
  /** A different driver from last time: women and men take turns. */
  private arrive(): void { this.holes = 0; if (!this.own.here && this.seen) this.own.relieve(); this.seen = true; }

  /** `friends` holds the carts that other people's games are in charge of, by seat. */
  update(dt: number, w: Scene, you: Spot, friends: ReadonlyMap<number, Van> | null): void {
    if (this.due > 0 && (this.due -= dt) <= 0) { this.arrive(); this.own.send(false); }
    const o = this.own; o.update(dt, w); this.show(null, dt, { x: o.x, y: o.y, z: o.z, yaw: o.yaw, speed: o.speed, steer: o.steer, mode: o.mode, seed: o.seed, out: o.out, foe: null }, w.eye, you);
    for (const s of this.stalls.keys()) if (s !== null && !friends?.has(s)) { const t = this.stalls.get(s)!; t.update(dt, { ...t.at, mode: 'away' }, w.eye, you); } if (friends) for (const [seat, v] of friends) this.show(seat, dt, v, w.eye, you);
  }
  private show(seat: number | null, dt: number, v: Van, eye: Spot, you: Spot): void {
    let s = this.stalls.get(seat); if (!s) { if (v.mode === 'away' || Math.hypot(v.x - eye.x, v.z - eye.z) > SIGHT) return; s = new Stall(this.course, this.colour, this.crew, this.sun, seat); this.group.add(s.model.group, s.model.shade); for (const g of [s.model.group, s.model.shade]) g.traverse((o) => { o.layers.set(1); o.castShadow = false; }); s.model.shade.renderOrder = -1; this.stalls.set(seat, s); }
    s.update(dt, v, eye, you);
  }
  get all(): Stall[] { return [...this.stalls.values()].filter((s) => s.at.mode !== 'away'); }
  /** The nearest cart that is serving within `reach` of `p`. */
  near(p: Spot, reach: number): Stall | null { let best: Stall | null = null, d = reach; for (const s of this.all) { const far = Math.hypot(s.at.x - p.x, s.at.z - p.z); if (s.open && far < d) { d = far; best = s; } } return best; }

  /** Lets the ball meet a cart or its driver. */
  strike(ball: BallSim, first: boolean): { stall: Stall; person: boolean; speed: number } | null {
    for (const stall of this.all) { const speed = ball.speed, hit = stall.touch(ball, ball.mode === 'air' && first && speed > 8 ? 0.35 : 0.03); if (!hit) continue; ball.ricochet(hit.n, hit.deep, hit.person ? 0.12 : 0.42); if (first && speed > 1.5) return { stall, person: hit.person, speed }; }
    return null;
  }
  /** What stands in the way of the player. `foe` picks out carts that are out to get them, which are dealt with elsewhere. `met` hears of a collision. */
  solids(foe: (s: Stall) => boolean, met: (s: Stall, speed: number) => void): Solid[] { return this.all.filter((s) => s.model.group.visible && !foe(s)).flatMap((s) => { const vx = Math.sin(s.at.yaw) * s.at.speed, vz = Math.cos(s.at.yaw) * s.at.speed; return s.rounds.map((r) => ({ ...r, vx, vz, met: (v: number) => met(s, v) })); }); }
  /** Called with the eye, so that distant drivers are drawn cheaply and those out of view not at all. */
  seenFrom(cam: PerspectiveCamera): void { cam.updateMatrixWorld(); VIEW.setFromProjectionMatrix(LENS.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); for (const s of this.all) { const p = s.person; if (!p) continue; const at = p.group.position; p.far(cam.position.distanceTo(at) > 20); ROOM.center.set(at.x, at.y + 0.9, at.z); p.group.visible = VIEW.intersectsSphere(ROOM); } }
  dispose(): void { this.crew.dispose(); }
}
