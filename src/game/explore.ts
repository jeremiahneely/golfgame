import { Euler, MathUtils, Matrix4 } from 'three';
import { AXLE_FRONT, AXLE_REAR, TRACK, WHEEL, type Cart } from '../actors/cart';
import type { Golfer } from '../actors/golfer';
import type { Course } from '../course/course';
import type { SurfaceId } from '../physics/types';
import type { CameraRig } from './camera';

export interface Steering { ahead: number; right: number; sprint: boolean; lookX: number; lookY: number }
type Spot = { x: number; z: number; y?: number };

const TOP_SPEED = 22, REVERSE = 4, WHEELBASE = AXLE_FRONT - AXLE_REAR;
/** Turns by the shorter way round. */
const turnTo = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);

/**
 * Third-person movement between shots: a golfer who walks, jogs and sprints where the camera points,
 * a cart with weight and grip, and an orbiting camera that settles in behind whichever is moving.
 */
export class Explorer {
  /** `y` is the height of whatever is underfoot, so a bridge and the path below it are told apart. */
  readonly at = { x: 0, y: 0, z: 0 };
  mode: 'foot' | 'cart' = 'foot';
  /** Metres per second: of the golfer on foot, or of the cart. */
  speed = 0;
  /** Which club is in the golfer's hand on foot. */
  club: string | null = null;
  onStep: ((s: SurfaceId, run: boolean, side: number) => void) | null = null;
  /** Called for each wheel, every `step` metres it rolls. `slip` is 0 rolling freely to 1 sliding or spinning. */
  onWheel: ((x: number, z: number, angle: number, step: number, s: SurfaceId, slip: number, speed: number) => void) | null = null;
  onBump: ((speed: number) => void) | null = null;
  /** Called when the cart rolls somewhere it will leave a mess. */
  onKeepOff: ((s: SurfaceId) => void) | null = null;

  private yaw = 0; private lean = 0; private bank = 0;
  private orbit = 0; private tilt = 0.14; private idleLook = 9; private reach = 4;
  private readonly wall = { x: 0, z: 0, depth: 0 };
  private readonly car = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, steer: 0, roll: 0, lift: 0, liftV: 0, sway: 0, swayV: 0, dive: 0, diveV: 0, bumped: 0, warned: false };
  private readonly frame = new Matrix4();
  private settled = false;

  constructor(private readonly course: Course, private readonly golfer: Golfer, private readonly cart: Cart, private readonly rig: CameraRig) {
    golfer.gait.onStep = () => { this.foot = -this.foot; this.onStep?.(this.under(this.at), this.speed > 2.6, this.foot); };
  }

  private foot = 1; private rolled = 0;
  get facing(): number { return this.yaw; }
  private under(p: { x: number; y: number; z: number }): SurfaceId { const b = this.course.structures; return (b.near(p.x, p.z) ? b.floor(p.x, p.z, p.y)?.kind : undefined) ?? this.course.surface(p.x, p.z); }
  /** What the golfer or the cart is on. */
  get ground(): SurfaceId { return this.under(this.at); }
  get driving(): boolean { return this.mode === 'cart'; }
  get cartSpeed(): number { return Math.hypot(this.car.vx, this.car.vz); }
  get cartAt(): Spot { return this.car; }
  get nearCart(): boolean { return this.mode === 'foot' && Math.hypot(this.car.x - this.at.x, this.car.z - this.at.z) < 2.5; }

  /** Takes over a golfer who is standing at `x, z` facing `yaw`, with the camera looking along `view`. */
  start(x: number, y: number, z: number, yaw: number, view: number): void {
    this.at.x = x; this.at.z = z; this.at.y = this.course.stand(x, z, y); this.yaw = yaw; this.speed = 0; this.mode = 'foot'; this.orbit = view; this.tilt = 0.14; this.idleLook = 9; this.reach = 4;
  }

  /** Where the golfer and the cart are, to come back to later. */
  save(): { at: { x: number; y: number; z: number }; yaw: number; orbit: number; club: string | null; car: object } { return { at: { ...this.at }, yaw: this.yaw, orbit: this.orbit, club: this.club, car: { ...this.car } }; }
  restore(s: ReturnType<Explorer['save']>): void { this.start(s.at.x, s.at.y, s.at.z, s.yaw, s.orbit); this.club = s.club; Object.assign(this.car, s.car); this.settled = false; this.easeIn = 0; }

  // -------------------------------------------------------------------- cart

  /** Moves a body out of any wall it is touching. */
  private clear(p: { x: number; y: number; z: number }, r: number): { x: number; z: number } | null {
    const b = this.course.structures, w = this.wall; if (!b.near(p.x, p.z) || !b.push(p.x, p.z, p.y + 0.9, r, w)) return null;
    p.x += w.x * w.depth; p.z += w.z * w.depth; return w;
  }
  /** Ground, or a bridge that something at height `y` is on, that is clear of water and inside the course. */
  private dry(x: number, z: number, margin: number, y = -Infinity): boolean {
    const c = this.course; if (c.outOfBounds(x, z)) return false;
    return c.fields.water.bilinear(x, z) < -margin || (c.structures.near(x, z) && c.structures.floor(x, z, y) !== null);
  }

  /** Parks the cart on good ground beside `spot`, clear of the line toward `aim` (radians) and of the view behind it. */
  park(spot: Spot, aim: number, near = 6.5): void {
    const c = this.course, fx = Math.sin(aim), fz = -Math.cos(aim);
    for (let r = near; r < 60; r += 1.5) for (const side of [1, -1]) for (const back of [0.5, 2, -1.5, 4]) {
      const x = spot.x - fz * side * r - fx * back, z = spot.z + fx * side * r - fz * back, s = c.surface(x, z);
      if (s === 'green' || s === 'sand' || s === 'tee' || s === 'fringe' || (s === 'prairie' && r < 25) || !this.dry(x, z, 2.5) || c.structures.near(x, z)) continue;
      if (Math.hypot(x - c.pin.x, z - c.pin.z) < 9 || c.treesNear(x, z).some((t) => Math.hypot(t.x - x, t.z - z) < t.trunkRadius + 2)) continue;
      if (Math.abs(c.height(x + 1, z) - c.height(x - 1, z)) > 0.5 || Math.abs(c.height(x, z + 1) - c.height(x, z - 1)) > 0.5) continue;
      Object.assign(this.car, { x, y: c.height(x, z), z, yaw: Math.PI - aim + side * 0.35, vx: 0, vz: 0, steer: 0.25 * side, sway: 0, dive: 0, lift: 0 });
      this.settled = false; this.idleCart(0.001); return;
    }
  }
  /** Moves the cart if it stands in the way of a shot from `spot`, or was left far behind. */
  tidy(spot: Spot, aim: number, limit: number): void {
    const dx = this.car.x - spot.x, dz = this.car.z - spot.z, ahead = dx * Math.sin(aim) - dz * Math.cos(aim), across = Math.abs(dx * Math.cos(aim) + dz * Math.sin(aim));
    const blocking = ahead > -9 && ahead < 60 && across < 2.6 + Math.max(0, ahead) * 0.04 && Math.hypot(dx, dz) < 60;
    if (blocking || Math.hypot(dx, dz) > limit || ['green', 'fringe', 'sand'].includes(this.course.surface(this.car.x, this.car.z))) this.park(spot, aim, this.course.surface(spot.x, spot.z) === 'green' ? 12 : 6.5);
  }

  enter(): void { if (!this.nearCart || this.golfer.busy) return; this.mode = 'cart'; this.stopping = false; this.idleLook = 9; this.car.vx = this.car.vz = 0; }
  private stopping = false;
  /** True once a cart asked to stop has slowed enough to step out of. */
  get stopped(): boolean { return this.stopping && this.mode === 'cart' && this.cartSpeed <= 1.5; }
  exit(): boolean {
    if (this.mode !== 'cart' || this.golfer.busy) return false;
    // Asked for at speed, the cart brakes to a stop first.
    if (this.cartSpeed > 1.5) { this.stopping = true; return false; }
    this.stopping = false;
    const c = this.car;
    for (const side of [1, -1]) {
      const x = c.x + Math.cos(c.yaw) * side * 1.25, z = c.z - Math.sin(c.yaw) * side * 1.25;
      if (!this.dry(x, z, 0.4) || this.course.treesNear(x, z).some((t) => Math.hypot(t.x - x, t.z - z) < t.trunkRadius + 0.4)) continue;
      this.at.x = x; this.at.z = z; this.at.y = this.course.stand(x, z, c.y); this.yaw = c.yaw; this.speed = 0; this.mode = 'foot'; c.vx = c.vz = 0; return true;
    }
    return false;
  }

  private rollCart(dt: number, ahead: number, right: number): void {
    const c = this.car, g = this.course, sin = Math.sin(c.yaw), cos = Math.cos(c.yaw);
    let along = c.vx * sin + c.vz * cos; if (this.stopping) ahead = -Math.sign(along);
    let across = c.vx * cos - c.vz * sin;
    const s = this.under(c), soft = s === 'sand' ? 0.3 : s === 'green' || s === 'fringe' ? 0.6 : s === 'waste' ? 0.7 : s === 'prairie' ? 0.62 : s === 'rough' || s === 'straw' || s === 'native' ? 0.86 : 1;
    if (s === 'green' || s === 'sand') { if (!c.warned) { c.warned = true; this.onKeepOff?.(s); } } else if (s === 'fairway' || s === 'rough') c.warned = false;
    const slope = (g.stand(c.x + sin * 0.8, c.z + cos * 0.8, c.y) - g.stand(c.x - sin * 0.8, c.z - cos * 0.8, c.y)) / 1.6, was = along;
    if (Math.abs(ahead) < 0.06) along -= Math.sign(along) * Math.min(Math.abs(along), 2.4 * dt);
    else if (ahead > 0) along += (along < 0 ? 11 : 8.5 * Math.max(0, 1 - along / (TOP_SPEED * soft))) * ahead * dt;
    else along += (along > 0.1 ? 12 : 4 * Math.max(0, 1 + along / REVERSE)) * ahead * dt;
    if (along > TOP_SPEED * soft) along -= Math.min(along - TOP_SPEED * soft, 9 * dt);
    if (Math.abs(along) > 0.3) along -= slope * 3.2 * dt;
    // Tyres pull the sideways slide back into line, a little late on grass.
    across *= Math.exp(-dt * (s === 'green' || s === 'sand' ? 4 : 6.5));
    const limit = MathUtils.lerp(0.58, 0.085, Math.min(1, Math.abs(along) / TOP_SPEED)), turn = -right * limit;
    c.steer += Math.max(-2.6 * dt, Math.min(2.6 * dt, turn - c.steer));
    const spin = (along / WHEELBASE) * Math.tan(c.steer);
    c.vx = along * sin + across * cos; c.vz = along * cos - across * sin; c.yaw += spin * dt;
    let nx = c.x + c.vx * dt, nz = c.z + c.vz * dt;
    // Two circles stand in for the body.
    for (const end of [0.75, -0.75]) {
      const px = nx + sin * end, pz = nz + cos * end;
      for (const t of g.treesNear(px, pz)) {
        const ox = px - t.x, oz = pz - t.z, d = Math.hypot(ox, oz) || 1, r = t.trunkRadius + 0.62;
        if (d < r) { nx += (ox / d) * (r - d); nz += (oz / d) * (r - d); this.hitSomething(ox / d, oz / d); }
      }
      const body = { x: px, y: c.y, z: pz }, wall = this.clear(body, 0.62); if (wall) { nx += body.x - px; nz += body.z - pz; this.hitSomething(wall.x, wall.z); }
      if (!this.dry(px, pz, 0.75, c.y)) {
        const e = 0.6, f = g.fields.water, wx = f.bilinear(px + e, pz) - f.bilinear(px - e, pz), wz = f.bilinear(px, pz + e) - f.bilinear(px, pz - e), l = Math.hypot(wx, wz) || 1;
        nx = c.x; nz = c.z; this.hitSomething(-wx / l, -wz / l, 0.15);
      }
    }
    c.x = nx; c.z = nz; c.y = g.stand(nx, nz, c.y); c.roll += (along * dt) / WHEEL; c.bumped -= dt;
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
  private hitSomething(nx: number, nz: number, bounce = 0.35): void {
    const c = this.car, into = -(c.vx * nx + c.vz * nz); if (into <= 0) return;
    c.vx += nx * into * (1 + bounce); c.vz += nz * into * (1 + bounce);
    if (into > 0.8 && c.bumped < 0) { this.onBump?.(into); c.diveV += into * 0.3; c.bumped = 0.4; }
  }

  /** Rests the four wheels on the ground. */
  private idleCart(dt: number): void {
    if (this.settled) return;
    const c = this.car, g = this.course, sin = Math.sin(c.yaw), cos = Math.cos(c.yaw), h = (side: number, end: number) => g.stand(c.x + cos * side + sin * end, c.z - sin * side + cos * end, c.y);
    const fl = h(TRACK, AXLE_FRONT), fr = h(-TRACK, AXLE_FRONT), rl = h(TRACK, AXLE_REAR), rr = h(-TRACK, AXLE_REAR), y = (fl + fr + rl + rr) / 4;
    const pitch = Math.atan2((rl + rr - fl - fr) / 2, WHEELBASE), roll = Math.atan2((fl + rl - fr - rr) / 2, TRACK * 2);
    this.cart.group.position.set(c.x, y, c.z); this.cart.group.quaternion.setFromEuler(new Euler(pitch, c.yaw, roll, 'YXZ'));
    const jolt = Math.abs(fl + rr - fr - rl) * 0.4 + (this.speed > 0.5 ? Math.sin(c.roll * 1.9) * 0.0035 * Math.min(1, this.speed / 4) : 0);
    c.liftV += (-140 * (c.lift - jolt) - 11 * c.liftV) * dt; c.lift += c.liftV * dt;
    this.cart.bodywork.position.y = c.lift; this.cart.bodywork.rotation.set(c.dive, 0, c.sway);
    this.cart.pose(c.roll, c.steer);
    this.cart.group.updateMatrixWorld(true);
    if (this.mode === 'foot') this.settled = true;
  }

  // -------------------------------------------------------------------- foot

  private walk(dt: number, i: Steering): void {
    const c = this.course, l = Math.min(1, Math.hypot(i.ahead, i.right));
    let want = 0;
    if (l > 0.08) {
      want = i.sprint ? 4.2 : l < 0.55 ? 0.7 + l * 0.9 : 1.55;
      const s = c.surface(this.at.x, this.at.z); if (s === 'sand') want *= 0.62; else if (s === 'rough') want *= 0.94;
      const heading = this.orbit + Math.atan2(i.right, i.ahead), facing = Math.PI - heading, turn = turnTo(this.yaw, facing), rate = MathUtils.lerp(11, 6.5, Math.min(1, this.speed / 6));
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
    this.keepOut(c.pin.x, c.pin.z, 0.25);
    // Around the cart, which is a box.
    const q = this.car, sin = Math.sin(q.yaw), cos = Math.cos(q.yaw), rx = this.at.x - q.x, rz = this.at.z - q.z, side = rx * cos - rz * sin, end = rx * sin + rz * cos, W = 0.95, L = 1.6;
    if (Math.abs(side) < W && Math.abs(end) < L) {
      let s = side, e = end; if (W - Math.abs(side) < L - Math.abs(end)) s = Math.sign(side) * W; else e = Math.sign(end) * L;
      this.at.x = q.x + s * cos + e * sin; this.at.z = q.z - s * sin + e * cos;
    }
    this.clear(this.at, 0.3); this.at.y = c.stand(this.at.x, this.at.z, this.at.y);
  }
  private keepOut(x: number, z: number, r: number): void {
    const ox = this.at.x - x, oz = this.at.z - z, d = Math.hypot(ox, oz);
    if (d < r && d > 0) { this.at.x = x + (ox / d) * r; this.at.z = z + (oz / d) * r; }
  }

  // -------------------------------------------------------------- frame loop

  /** Lets the scene keep the parked cart still while other things happen. */
  rest(dt: number): void { this.idleCart(dt); }

  update(dt: number, i: Steering): void {
    const locked = this.golfer.busy && this.mode === 'cart';
    if (this.mode === 'cart') {
      this.rollCart(dt, locked ? 0 : i.ahead, locked ? 0 : i.right); this.idleCart(dt);
      this.at.x = this.car.x; this.at.y = this.car.y; this.at.z = this.car.z; this.yaw = this.car.yaw;
      this.golfer.drive(dt, this.frame.copy(this.cart.bodywork.matrixWorld), this.car.steer, this.car.sway * 0.8, this.speed);
    } else {
      this.idleCart(dt); this.walk(dt, i);
      this.golfer.move(dt, this.at.x, this.at.z, this.yaw, { speed: this.speed, lean: this.lean, bank: this.bank }, this.club);
    }
    this.look(dt, i);
  }

  private look(dt: number, i: Steering): void {
    const cart = this.mode === 'cart', view = Math.PI - this.yaw;
    if (i.lookX || i.lookY) { this.orbit += i.lookX; this.tilt = Math.max(-0.22, Math.min(0.95, this.tilt + i.lookY)); this.idleLook = 0; } else this.idleLook += dt;
    // Swing back behind once the player stops looking around. Running at the camera leaves it alone.
    if (this.idleLook > 1.1 && this.speed > 0.6) {
      const off = turnTo(this.orbit, cart && this.car.vx * Math.sin(this.car.yaw) + this.car.vz * Math.cos(this.car.yaw) < -0.4 ? view + Math.PI : view), k = cart ? 1 : Math.max(0, Math.cos(off / 2)) ** 2;
      this.orbit += off * k * ease((cart ? 2.6 : 1.1) * Math.min(1, this.speed / 3), dt); this.tilt += ((cart ? 0.2 : 0.14) - this.tilt) * ease(0.8, dt);
    }
    const fast = Math.min(1, this.speed / (cart ? TOP_SPEED : 4.2)), fx = Math.sin(this.orbit), fz = -Math.cos(this.orbit), base = this.at.y, built = this.course.structures;
    const long = cart ? 5.6 + fast * 0.9 : 3.5 + fast * 0.7, high = cart ? 1.55 : 1.42, shoulder = cart ? 0 : 0.42, up = Math.sin(this.tilt), flat = Math.cos(this.tilt);
    // The point looked at sits by the golfer's shoulder, so the way ahead stays open.
    const px = this.at.x - fz * shoulder, pz = this.at.z + fx * shoulder, py = base + high;
    let clear = long;
    for (let d = 0.6; d <= long; d += 0.3) {
      const x = px - fx * flat * d, z = pz - fz * flat * d, y = py + up * d;
      const solid = built.near(x, z) && (y > built.ceiling(x, z, base) - 0.25 || built.push(x, z, y, 0.2, this.wall));
      if (solid || y < this.course.stand(x, z, base) + 0.28 || this.course.treesNear(x, z).some((t) => Math.hypot(t.x - x, t.z - z) < t.trunkRadius + 0.2)) { clear = Math.max(0.8, d - 0.3); break; }
    }
    this.reach += (clear - this.reach) * (clear < this.reach ? ease(18, dt) : ease(3, dt));
    const x = px - fx * flat * this.reach, z = pz - fz * flat * this.reach, y = py + up * this.reach;
    this.rig.want(x, y - this.course.height(x, z), z, { x: px + fx * 6, y: py - up * 4.2, z: pz + fz * 6 }, (cart ? 54 : 52) + fast * (cart ? 11 : 7));
    this.rig.update(dt, this.easeIn > 0 ? 5 : 16, this.easeIn > 0 ? 6 : 18); this.easeIn -= dt;
  }
  /** Seconds left of a gentler camera, for taking over from another view. */
  easeIn = 0;
}
