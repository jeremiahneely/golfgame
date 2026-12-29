import {
  BALL_MASS, BALL_RADIUS as R, G, HOLE_DEPTH, HOLE_RADIUS, FOOT, PIN_HEIGHT, PIN_RADIUS, rng,
  type Conditions, type SurfaceId, type V3, type World,
} from './types';
import type { Blight } from '../course/blight';

export type BallMode = 'air' | 'ground' | 'cup' | 'rest' | 'holed' | 'water' | 'ob';
export type BallEvent =
  | { kind: 'bounce'; surface: SurfaceId; speed: number }
  | { kind: 'tree'; part: 'trunk' | 'leaves'; speed: number }
  | { kind: 'wall'; speed: number }
  | { kind: 'grass'; speed: number }
  | { kind: 'pin'; speed: number }
  | { kind: 'lip'; speed: number }
  | { kind: 'splash' }
  | { kind: 'holed' };

/** Multiplied by air density, drag or lift coefficient and speed squared. */
const AREA_OVER_MASS = (0.5 * Math.PI * R * R) / BALL_MASS;

/**
 * Drag and lift against spin ratio, fitted to published Trackman PGA Tour
 * averages (test/flight.test.ts holds the table and the tolerance).
 */
const DRAG_BASE = 0.2276, DRAG_SPIN = 0.1715;
const LIFT_SCALE = 0.5341, LIFT_POWER = 0.4817, LIFT_MAX = 0.2946;
/** Below this speed the boundary layer turns laminar and drag climbs. */
const DRAG_CRISIS_SPEED = 37.7, DRAG_CRISIS = 0.3;
const SPIN_DECAY = 40;
/**
 * A very fast ball launched with little spin, which is a long hitter's drive, meets less drag than the fit above gives it.
 * Without this a tour drive carries 15 yards short of what is measured. It is judged once, off the club: speeds in m/s,
 * spin in rpm, and the drag taken off.
 */
const FAST_FROM = 71, FAST_FULL = 76, SPIN_NONE = 3600, SPIN_FULL = 3100, FAST_RELIEF = 0.023;

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

interface SurfaceProps {
  /** Rolling deceleration in m/s². Greens and fringe derive from the stimp. */
  roll: number;
  /** Multiplier on restitution. */
  bounce: number;
  /** How far the turf deforms under the ball (Penner's critical angle). */
  give: number;
  friction: number;
  /** Share of its speed along the ground that a ball keeps when long grass or loose ground grabs it as it lands. All of it when left out. */
  keep?: number;
}

const SURFACES: Record<SurfaceId, SurfaceProps> = {
  green: { roll: 0, bounce: 1, give: 1, friction: 0.4 },
  fringe: { roll: 1.4, bounce: 0.95, give: 1, friction: 0.42 },
  tee: { roll: 0.95, bounce: 0.95, give: 1, friction: 0.42 },
  // Watered turf: a drive runs a dozen yards on the level, and a side slope does not carry it off into the rough.
  fairway: { roll: 3.2, bounce: 0.9, give: 1.05, friction: 0.44, keep: 0.93 },
  rough: { roll: 9, bounce: 0.5, give: 1.3, friction: 0.6, keep: 0.7 },
  straw: { roll: 4.5, bounce: 0.65, give: 1.1, friction: 0.5, keep: 0.8 },
  native: { roll: 9.5, bounce: 0.45, give: 1.3, friction: 0.6, keep: 0.58 },
  // Stems as thick as straw, standing knee to waist deep: a ball drops in and stays.
  prairie: { roll: 13, bounce: 0.3, give: 1.5, friction: 0.7, keep: 0.5 },
  // Very fine gravel: hardly better than a bunker.
  waste: { roll: 9, bounce: 0.25, give: 1.5, friction: 0.75, keep: 0.5 },
  // Sea cliffs and boulders: hard, and never level.
  rock: { roll: 2.4, bounce: 1.3, give: 0.15, friction: 0.45, keep: 0.85 },
  path: { roll: 0.7, bounce: 1.35, give: 0.15, friction: 0.35 },
  // Mini golf carpet runs at the speed of the greens.
  carpet: { roll: 0, bounce: 0.9, give: 0.4, friction: 0.4 },
  roof: { roll: 1.2, bounce: 1, give: 0.2, friction: 0.5 },
  sand: { roll: 8, bounce: 0.18, give: 1.6, friction: 0.8, keep: 0.45 },
  water: { roll: 8, bounce: 0, give: 1, friction: 1 },
};

/** Championship rough is denser without changing any surveyed course boundaries. */
const DEEP_ROUGH: Partial<Record<SurfaceId, SurfaceProps>> = {
  rough: { roll: 13.5, bounce: 0.32, give: 1.5, friction: 0.73, keep: 0.50 },
  native: { roll: 13.8, bounce: 0.30, give: 1.5, friction: 0.73, keep: 0.43 },
  prairie: { roll: 16.5, bounce: 0.22, give: 1.6, friction: 0.78, keep: 0.38 },
};

/** Short grass, where the patches of a course in poor condition show and matter. */
const MOWN: readonly SurfaceId[] = ['green', 'fringe', 'fairway', 'tee'];

/** Links turf is thin and dry over sand, so the ball bounds and runs on where the ground sends it. */
const LINKS: Partial<Record<SurfaceId, SurfaceProps>> = {
  fringe: { roll: 0.95, bounce: 0.95, give: 1, friction: 0.42 },
  fairway: { roll: 1.25, bounce: 0.95, give: 1.05, friction: 0.42 },
};

/** v0²/2d for a ball leaving the stimpmeter at 1.83 m/s. */
/** Greens and carpet have their own speed for the day, and greens are swept clear of snow. */
const SHELTERED: readonly SurfaceId[] = ['green', 'carpet', 'roof', 'water'];
/** Wet grass drags on a rolling ball. A few centimetres of snow stop it where it lands, or nearly. */
const weathered = (p: SurfaceProps, wet: number, snow: number): SurfaceProps => ({
  ...p, roll: Math.max(p.roll * (1 + 0.3 * wet), 7 * snow), bounce: p.bounce * (1 - 0.5 * snow), give: p.give * (1 + 0.3 * snow), keep: Math.min(p.keep ?? 1, 1 - 0.4 * snow),
});

export function stimpDeceleration(stimp: number): number {
  return (1.83 * 1.83) / (2 * stimp * 0.3048);
}

/** Wind relative to the reading on the tee: slower at grass height, stronger above the trees. */
export function windFactor(heightAboveGround: number): number {
  const t = Math.min(1, Math.max(0, heightAboveGround / 24));
  return 0.55 + 0.7 * t * t * (3 - 2 * t);
}

export class BallSim {
  readonly pos: V3 = { x: 0, y: 0, z: 0 };
  readonly vel: V3 = { x: 0, y: 0, z: 0 };
  readonly spin: V3 = { x: 0, y: 0, z: 0 };
  mode: BallMode = 'rest';
  time = 0;
  /** Where the ball first touched down, for carry and safe drops. */
  firstLanding: V3 | null = null;
  /** Last dry point under the ball's path, used for water drops. */
  readonly lastDry: V3 = { x: 0, y: 0, z: 0 };
  onEvent: ((e: BallEvent) => void) | null = null;
  apex = 0;
  /** Steepness and speed of the last landing, used to judge a plugged lie. */
  lastImpact = 0;
  private readonly grad: V3 = { x: 0, y: 0, z: 0 };
  private random: () => number;
  private stillTime = 0;
  private ticks = 0;
  private leafDistance = 0;
  /** Where the shot started, and whether the ball is brushing through tall grass. */
  private readonly from: V3 = { x: 0, y: 0, z: 0 };
  private brushing = false;
  private tap: { x: number; z: number; roll: number } | null = null;

  private readonly aero: number;

  constructor(readonly world: World, readonly cond: Conditions, seed = 1) {
    this.aero = AREA_OVER_MASS * cond.airDensity;
    this.random = rng(seed);
  }

  /** `y` tells a spot on a bridge from the one underneath it. */
  place(x: number, z: number, y?: number): void {
    this.tap = null;
    this.pos.x = x; this.pos.z = z; this.pos.y = y ?? this.world.height(x, z); this.pos.y = this.floor(x, z) + R;
    set(this.vel, 0, 0, 0); set(this.spin, 0, 0, 0);
    this.mode = 'rest';
  }

  private relief = 0;
  launch(vel: V3, spin: V3, onGround: boolean): void {
    this.tap = null;
    set(this.vel, vel.x, vel.y, vel.z);
    set(this.spin, spin.x, spin.y, spin.z);
    this.mode = onGround ? 'ground' : 'air';
    this.time = 0; this.stillTime = 0; this.firstLanding = null; this.brushing = false; set(this.from, this.pos.x, this.pos.y, this.pos.z);
    this.apex = this.pos.y;
    const fast = clamp01((Math.hypot(vel.x, vel.y, vel.z) - FAST_FROM) / (FAST_FULL - FAST_FROM));
    const flat = clamp01((SPIN_NONE - (Math.hypot(spin.x, spin.y, spin.z) * 30) / Math.PI) / (SPIN_NONE - SPIN_FULL));
    this.relief = onGround ? 0 : FAST_RELIEF * fast * flat;
    set(this.lastDry, this.pos.x, this.pos.y, this.pos.z);
  }

  /** Ground, deck or roof under a spot, for a ball at its present height. */
  private floor(x: number, z: number): number { const b = this.world.structures; return (b?.near(x, z) ? b.floor(x, z, this.pos.y)?.y : undefined) ?? this.world.height(x, z); }
  private slope(x: number, z: number, out: V3): void {
    const b = this.world.structures;
    if (!b?.near(x, z) || !b.floor(x, z, this.pos.y)) { this.world.gradient(x, z, out); return; }
    const e = 0.1, here = this.floor(x, z), rise = (a: number, c: number) => { const d = this.floor(a, c) - here; return Math.abs(d) > 0.15 ? 0 : d / e; };
    out.x = rise(x + e, z); out.z = rise(x, z + e);
  }
  private under(x: number, z: number): SurfaceId { const b = this.world.structures; return (b?.near(x, z) ? b.floor(x, z, this.pos.y)?.kind : undefined) ?? this.world.surface(x, z); }
  /** What the ball is on, whether that is ground or something built. */
  get resting(): SurfaceId { return this.under(this.pos.x, this.pos.z); }
  private readonly wall: { x: number; z: number; depth: number; bounce?: number } = { x: 0, z: 0, depth: 0 };
  /** Bounces off walls, and off the underside of anything overhead. */
  private hitWalls(): void {
    const b = this.world.structures, p = this.pos, v = this.vel; if (!b?.near(p.x, p.z)) return;
    const n = this.wall; n.bounce = undefined;
    if (b.push(p.x, p.z, p.y, R, n)) {
      const into = v.x * n.x + v.z * n.z; p.x += n.x * n.depth; p.z += n.z * n.depth;
      if (into < 0 && n.bounce !== undefined) {
        // A kerb gives most of the speed back, but stops the roll toward it, which then drags on the way out.
        if (into < -0.15) this.onEvent?.({ kind: 'wall', speed: -into });
        const w = this.spin, roll = w.x * n.z - w.z * n.x; v.x -= (1 + n.bounce) * into * n.x; v.z -= (1 + n.bounce) * into * n.z; w.x -= roll * n.z; w.z += roll * n.x;
      } else if (into < 0) { if (into < -0.5) this.onEvent?.({ kind: 'wall', speed: -into }); v.x -= 1.55 * into * n.x; v.z -= 1.55 * into * n.z; v.x *= 0.85; v.z *= 0.85; this.damp(0.4); }
    }
    const roof = b.ceiling(p.x, p.z, p.y); if (p.y + R > roof && v.y > 0) { p.y = roof - R; this.onEvent?.({ kind: 'wall', speed: v.y }); v.y *= -0.5; }
  }

  get speed(): number { return Math.hypot(this.vel.x, this.vel.y, this.vel.z); }
  get moving(): boolean { return this.mode === 'air' || this.mode === 'ground' || this.mode === 'cup'; }

  /** A tap-in is a deliberate, one-stroke convenience for a resting ball inside one foot on the green. */
  get canTapIn(): boolean { return this.mode === 'rest' && this.resting === 'green' && Math.hypot(this.pos.x - this.world.pin.x, this.pos.z - this.world.pin.z) < FOOT; }
  tapIn(): boolean {
    if (!this.canTapIn) return false;
    const p = this.pos, pin = this.world.pin, distance = Math.hypot(pin.x - p.x, pin.z - p.z), roll = .22 + distance * .9;
    const vx = (pin.x - p.x) / roll, vz = (pin.z - p.z) / roll;
    this.tap = { x: p.x, z: p.z, roll }; this.time = 0; this.mode = 'ground';
    this.firstLanding = { ...p }; set(this.vel, vx, 0, vz); set(this.spin, vz / R, 0, -vx / R);
    return true;
  }
  /** Animate the gentle roll and drop rather than teleporting the ball or playing a risky normal shot. */
  private advanceTap(dt: number): void {
    const t = this.tap!, pin = this.world.pin, p = this.pos, drop = .18;
    this.time += dt;
    const along = Math.min(1, this.time / t.roll);
    p.x = t.x + (pin.x - t.x) * along; p.z = t.z + (pin.z - t.z) * along;
    p.y = this.floor(p.x, p.z) + R;
    if (along === 1) {
      this.mode = 'cup'; set(this.vel, 0, -HOLE_DEPTH / drop, 0); set(this.spin, 0, 0, 0);
      p.y = this.world.height(pin.x, pin.z) + R - HOLE_DEPTH * Math.min(1, (this.time - t.roll) / drop);
    }
    if (this.time >= t.roll + drop) { this.tap = null; this.mode = 'holed'; set(this.vel, 0, 0, 0); this.onEvent?.({kind:'holed'}); }
  }

  /** Advances by dt, choosing sub-steps to suit what the ball is doing. */
  advance(dt: number): void {
    if (this.tap) { this.advanceTap(dt); return; }
    let left = dt;
    while (left > 1e-9 && this.moving) {
      const h = Math.min(left, this.stepSize());
      this.step(h);
      left -= h;
    }
  }

  private stepSize(): number {
    if (this.mode === 'cup') return 1 / 2000;
    const near = Math.hypot(this.pos.x - this.world.pin.x, this.pos.z - this.world.pin.z) < 0.6;
    if (this.mode === 'ground') return near ? 1 / 1000 : 1 / 300;
    if (near) return 1 / 1000;
    const clearance = this.pos.y - this.floor(this.pos.x, this.pos.z);
    return clearance < 1.5 ? 1 / 400 : 1 / 120;
  }

  private step(dt: number): void {
    this.time += dt;
    if (this.time > 90) { this.mode = 'rest'; return; }
    if (this.mode === 'air') this.fly(dt);
    else if (this.mode === 'ground') this.roll(dt);
    else this.cup(dt);
    if (!this.moving) return;
    this.hitPin(); this.hitWalls();
    // Only where the ball ends up counts: one that curls back in over the fence, or bounces back, is still in play.
    if (this.mode === 'ground' && this.world.outOfBounds(this.pos.x, this.pos.z) && !this.world.loose?.(this.pos.x, this.pos.z)) this.mode = 'ob';
  }

  private fly(dt: number): void {
    const p = this.pos, v = this.vel, w = this.spin;
    const ground = this.floor(p.x, p.z);
    const gust = 1 + 0.14 * Math.sin(this.time * 1.7) * Math.sin(this.time * 0.6 + 1);
    const wf = windFactor(p.y - ground) * gust;
    const wx = this.cond.windX * wf, wz = this.cond.windZ * wf;
    const omega = Math.hypot(w.x, w.y, w.z);

    // Midpoint integration.
    const a1 = this.accel(v.x, v.y, v.z, wx, wz, omega);
    const a1x = a1.x, a1y = a1.y, a1z = a1.z;
    const a2 = this.accel(v.x + a1x * dt / 2, v.y + a1y * dt / 2, v.z + a1z * dt / 2, wx, wz, omega);
    p.x += (v.x + a1x * dt / 2) * dt;
    p.y += (v.y + a1y * dt / 2) * dt;
    p.z += (v.z + a1z * dt / 2) * dt;
    v.x += a2.x * dt; v.y += a2.y * dt; v.z += a2.z * dt;
    const decay = Math.exp(-dt / SPIN_DECAY);
    w.x *= decay; w.y *= decay; w.z *= decay;
    if (p.y > this.apex) this.apex = p.y;

    this.hitTrees(dt); this.hitGrass(dt, ground);
    // Remember where the ball last crossed dry land, for taking a drop.
    if ((this.ticks++ & 7) === 0 && this.under(p.x, p.z) !== 'water') set(this.lastDry, p.x, ground, p.z);

    const pin = this.world.pin;
    const holeDist = Math.hypot(p.x - pin.x, p.z - pin.z);
    const floor = this.floor(p.x, p.z) + R;
    if (p.y > floor) return;
    if (holeDist < HOLE_RADIUS) { this.mode = 'cup'; return; }
    const surface = this.under(p.x, p.z);
    if (surface === 'water') {
      // The bed is below the surface, so the ball has already gone under.
      this.enterWater();
      return;
    }
    p.y = floor;
    this.bounce(surface);
  }

  /** Tall stems take speed off a ball for every metre it cuts through them. The lie already allows for the grass it starts in. */
  private hitGrass(dt: number, ground: number): void {
    const p = this.pos, deep = this.world.tall?.(p.x, p.z) ?? 0, up = p.y - ground;
    if (deep < 0.1 || up > deep || Math.hypot(p.x - this.from.x, p.z - this.from.z) < 2.5) { this.brushing = false; return; }
    const speed = this.speed; if (!this.brushing) { this.brushing = true; if (speed > 4) this.onEvent?.({ kind: 'grass', speed }); }
    // Stems are dense at the foot and thin out toward the seed heads.
    const v = this.vel, keep = Math.exp(-(this.cond.deepRough ? 1.45 : 1.1) * (1 - 0.75 * (up / deep)) * speed * dt);
    v.x *= keep; v.y *= keep; v.z *= keep; this.damp(keep);
  }

  private readonly acc: V3 = { x: 0, y: 0, z: 0 };
  private accel(vx: number, vy: number, vz: number, wx: number, wz: number, omega: number): V3 {
    const ax = vx - wx, az = vz - wz;
    const speed = Math.hypot(ax, vy, az) + 1e-9;
    const ratio = (omega * R) / speed;
    const cd = DRAG_BASE + DRAG_SPIN * Math.min(ratio, 1.2)
      + DRAG_CRISIS * Math.max(0, 1 - speed / DRAG_CRISIS_SPEED)
      - this.relief;
    const cl = Math.min(LIFT_MAX, LIFT_SCALE * Math.pow(ratio, LIFT_POWER));
    const drag = this.aero * cd * speed;
    const o = this.acc;
    o.x = -drag * ax; o.y = -G - drag * vy; o.z = -drag * az;
    if (omega > 1) {
      const w = this.spin;
      // Lift acts along spin × airspeed.
      const lift = (this.aero * cl * speed) / omega;
      o.x += lift * (w.y * az - w.z * vy);
      o.y += lift * (w.z * ax - w.x * az);
      o.z += lift * (w.x * vy - w.y * ax);
    }
    return o;
  }

  /**
   * Penner, "The run of a golf ball" (2002): the turf gives under the ball, so
   * it rebounds as if from a slope tilted back toward where it came from.
   */
  private bounce(surface: SurfaceId): void {
    const v = this.vel, w = this.spin;
    const props = this.turf(surface);
    const speed = this.speed;
    this.slope(this.pos.x, this.pos.z, this.grad);
    // A boulder can send it anywhere.
    if (surface === 'rock') { this.grad.x += (this.random() - 0.5) * 0.9; this.grad.z += (this.random() - 0.5) * 0.9; }
    // On poor turf a ball kicks off lumps that nobody could have seen, most of all where the grass is dead or gone to weeds.
    const ill = this.ailing(surface); if (ill) { const kick = 0.16 + 0.3 * Math.max(ill.thin, ill.weed); this.grad.x += (this.random() - 0.5) * kick; this.grad.z += (this.random() - 0.5) * kick; }
    let nx = -this.grad.x, ny = 1, nz = -this.grad.z;
    const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
    let vn = -(v.x * nx + v.y * ny + v.z * nz);
    if (vn <= 0) { this.mode = 'air'; this.pos.y += 1e-4; return; }
    if (!this.firstLanding) this.firstLanding = { x: this.pos.x, y: this.pos.y, z: this.pos.z };
    this.lastImpact = vn;
    this.onEvent?.({ kind: 'bounce', surface, speed: vn });

    let tx = v.x + vn * nx, ty = v.y + vn * ny, tz = v.z + vn * nz;
    const vt = Math.hypot(tx, ty, tz);
    if (vt > 1e-6) {
      const incidence = Math.atan2(vt, vn) * (180 / Math.PI);
      const give = props.give * (1.25 - 0.5 * this.cond.firmness) * (ill ? 1 - 0.55 * ill.bare + 0.3 * ill.weed : 1);
      const tilt = Math.min(24, 15.4 * (speed / 18.6) * (incidence / 44.4) * give) * (Math.PI / 180);
      const c = Math.cos(tilt), s = Math.sin(tilt);
      nx = c * nx - (s * tx) / vt; ny = c * ny - (s * ty) / vt; nz = c * nz - (s * tz) / vt;
      vn = -(v.x * nx + v.y * ny + v.z * nz);
      tx = v.x + vn * nx; ty = v.y + vn * ny; tz = v.z + vn * nz;
    }
    const e0 = vn <= 20 ? 0.51 - 0.0375 * vn + 0.000903 * vn * vn : 0.12;
    const e = e0 * props.bounce * (0.85 + 0.3 * this.cond.firmness) * (ill ? 1 + 0.35 * ill.bare - 0.4 * ill.weed : 1);

    // Friction either stops the contact point slipping or saturates.
    const ux = tx - R * (w.y * nz - w.z * ny);
    const uy = ty - R * (w.z * nx - w.x * nz);
    const uz = tz - R * (w.x * ny - w.y * nx);
    const u = Math.hypot(ux, uy, uz);
    const dv = Math.min(props.friction * (1 + e) * vn, (2 / 7) * u);
    if (u > 1e-6) {
      const fx = ux / u, fy = uy / u, fz = uz / u;
      tx -= dv * fx; ty -= dv * fy; tz -= dv * fz;
      const k = (5 / (2 * R)) * dv;
      w.x += k * (ny * fz - nz * fy);
      w.y += k * (nz * fx - nx * fz);
      w.z += k * (nx * fy - ny * fx);
    }
    v.x = tx + e * vn * nx; v.y = ty + e * vn * ny; v.z = tz + e * vn * nz;
    if (props.keep !== undefined) { v.x *= props.keep; v.z *= props.keep; this.damp(props.keep ** 2); }

    const g = this.grad;
    const lift = v.y - (g.x * v.x + g.z * v.z);
    if (lift < 0.32) { this.mode = 'ground'; w.y *= 0.3; }
  }

  private readonly softened: [Partial<Record<SurfaceId, SurfaceProps>>, Partial<Record<SurfaceId, SurfaceProps>>] = [{}, {}];
  private turf(surface: SurfaceId): SurfaceProps {
    const links = this.world.links && !this.world.parkland?.(this.pos.x, this.pos.z), dry = (this.cond.deepRough && DEEP_ROUGH[surface]) || (links && LINKS[surface]) || SURFACES[surface], { wet = 0, snow = 0 } = this.cond; if ((!wet && !snow) || SHELTERED.includes(surface)) return dry;
    return this.softened[links ? 1 : 0][surface] ??= weathered(dry, wet, snow);
  }
  private readonly ill: Blight = { thin: 0, bare: 0, weed: 0 };
  /** What ails the turf under the ball, on a course in poor condition. */
  private ailing(surface: SurfaceId): Blight | null { const b = this.cond.poor && MOWN.includes(surface) ? this.world.blight : undefined; return b ? b.at(this.pos.x, this.pos.z, this.ill) : null; }
  private rollDeceleration(surface: SurfaceId): number {
    const green = stimpDeceleration(this.cond.stimp);
    return surface === 'green' || surface === 'carpet' ? green : Math.max(green, this.turf(surface).roll);
  }

  private roll(dt: number): void {
    const p = this.pos, v = this.vel, w = this.spin, g = this.grad;
    const pin = this.world.pin;
    if (Math.hypot(p.x - pin.x, p.z - pin.z) < HOLE_RADIUS) {
      this.slope(p.x, p.z, g);
      v.y = g.x * v.x + g.z * v.z;
      this.mode = 'cup';
      return;
    }
    const surface = this.under(p.x, p.z);
    if (surface === 'water' && p.y - R < this.world.waterLevel(p.x, p.z)) { this.enterWater(); return; }
    set(this.lastDry, p.x, p.y, p.z);
    this.slope(p.x, p.z, g); this.world.wear?.tilt(p.x, p.z, g);
    const ill = this.ailing(surface); if (ill) this.world.blight!.tilt(p.x, p.z, g);
    const slope = 1 / (1 + g.x * g.x + g.z * g.z);
    const gx = -G * g.x * slope, gz = -G * g.z * slope;
    // Weeds grab the ball, and bare soil lets it run.
    const resist = this.rollDeceleration(surface) * (ill ? 1 + 1.5 * ill.weed - 0.3 * ill.bare : 1);

    // Slip at the contact patch: zero once the ball is truly rolling.
    const ux = v.x + R * w.z, uz = v.z - R * w.x;
    const slip = Math.hypot(ux, uz);
    const mu = this.turf(surface).friction * G;
    if (slip > 3.5 * mu * dt + 1e-3) {
      const fx = (-mu * ux) / slip, fz = (-mu * uz) / slip;
      v.x += (fx + gx) * dt; v.z += (fz + gz) * dt;
      const k = 5 / (2 * R);
      w.x -= k * fz * dt; w.z += k * fx * dt;
      const drag = Math.max(0, 1 - ((resist * 0.5) / (Math.hypot(v.x, v.z) + 1e-6)) * dt);
      v.x *= drag; v.z *= drag;
    } else {
      v.x += (5 / 7) * gx * dt; v.z += (5 / 7) * gz * dt;
      const speed = Math.hypot(v.x, v.z);
      const keep = speed > resist * dt ? 1 - (resist * dt) / speed : 0;
      v.x *= keep; v.z *= keep;
      w.z = -v.x / R; w.x = v.z / R;
    }
    w.y *= Math.exp(-dt * 2);

    p.x += v.x * dt; p.z += v.z * dt;
    const floor = this.floor(p.x, p.z) + R;
    const ballistic = p.y + v.y * dt - 0.5 * G * dt * dt;
    if (ballistic > floor + 0.004 && surface !== 'green') {
      // The ground has dropped away faster than the ball can fall.
      p.y = ballistic; v.y -= G * dt; this.mode = 'air';
      return;
    }
    p.y = floor;
    v.y = g.x * v.x + g.z * v.z;

    const speed = Math.hypot(v.x, v.z);
    const pull = (5 / 7) * Math.hypot(gx, gz);
    if (speed < 0.012 && pull <= resist * 1.02) this.stillTime += dt; else this.stillTime = 0;
    if (this.stillTime > 0.08) { this.mode = surface === 'roof' ? 'ob' : 'rest'; set(v, 0, 0, 0); set(w, 0, 0, 0); }
  }

  /** Ball over the hole: it can drop, rattle, ride the rim or lip out. */
  private cup(dt: number): void {
    const p = this.pos, v = this.vel, pin = this.world.pin;
    const rimY = this.world.height(pin.x, pin.z);
    v.y -= G * dt;
    p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;
    const dx = p.x - pin.x, dz = p.z - pin.z;
    const d = Math.hypot(dx, dz) + 1e-9;
    const ox = dx / d, oz = dz / d;

    if (p.y >= rimY) {
      if (d >= HOLE_RADIUS) {
        if (p.y <= rimY + R + 0.002) {
          p.y = this.floor(p.x, p.z) + R;
          v.y = 0;
          this.mode = 'ground';
          this.onEvent?.({ kind: 'lip', speed: this.speed });
        } else this.mode = 'air';
        return;
      }
      // Nearest point on the rim, treated as a sharp edge.
      const ex = (d - HOLE_RADIUS) * ox, ey = p.y - rimY, ez = (d - HOLE_RADIUS) * oz;
      const gap = Math.hypot(ex, ey, ez);
      if (gap < R && gap > 1e-6) {
        const nx = ex / gap, ny = ey / gap, nz = ez / gap;
        const vn = v.x * nx + v.y * ny + v.z * nz;
        if (vn < 0) {
          const j = -vn * (vn < -0.3 ? 1.3 : 1);
          v.x += j * nx; v.y += j * ny; v.z += j * nz;
        }
        const push = R - gap;
        p.x += push * nx; p.y += push * ny; p.z += push * nz;
      }
      return;
    }

    const wall = HOLE_RADIUS - R;
    if (d > wall) {
      p.x = pin.x + ox * wall; p.z = pin.z + oz * wall;
      const vr = v.x * ox + v.z * oz;
      if (vr > 0) {
        if (vr > 0.25) this.onEvent?.({ kind: 'lip', speed: vr });
        v.x -= 1.35 * vr * ox; v.z -= 1.35 * vr * oz;
      }
    }
    const bottom = rimY - HOLE_DEPTH + R;
    if (p.y < bottom) {
      p.y = bottom;
      if (Math.abs(v.y) < 0.35) {
        this.mode = 'holed'; set(v, 0, 0, 0); set(this.spin, 0, 0, 0);
        this.onEvent?.({ kind: 'holed' });
        return;
      }
      v.y *= -0.3; v.x *= 0.6; v.z *= 0.6;
    }
  }

  private hitPin(): void {
    if (this.world.pin.bare) return;
    const p = this.pos, v = this.vel, pin = this.world.pin;
    const dx = p.x - pin.x, dz = p.z - pin.z;
    const reach = R + PIN_RADIUS;
    if (Math.abs(dx) > reach || Math.abs(dz) > reach) return;
    const d = Math.hypot(dx, dz);
    if (d >= reach || p.y > this.world.height(pin.x, pin.z) + PIN_HEIGHT) return;
    const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0;
    p.x = pin.x + nx * reach; p.z = pin.z + nz * reach;
    const vn = v.x * nx + v.z * nz;
    if (vn >= 0) return;
    if (vn < -0.3) this.onEvent?.({ kind: 'pin', speed: -vn });
    // The stick flexes, so it takes most of the ball's energy.
    v.x -= 1.3 * vn * nx; v.z -= 1.3 * vn * nz;
    v.x *= 0.85; v.z *= 0.85;
    this.spin.x *= 0.6; this.spin.z *= 0.6;
  }

  private hitTrees(dt: number): void {
    const p = this.pos, v = this.vel;
    const trees = this.world.treesNear(p.x, p.z);
    for (let i = 0; i < trees.length; i++) {
      const t = trees[i];
      const dx = p.x - t.x, dz = p.z - t.z;
      const d = Math.hypot(dx, dz);
      const y = p.y - t.base;
      if (y < (t.trunkTop ?? t.canopyTop) && d < t.trunkRadius + R) {
        const nx = dx / (d + 1e-9), nz = dz / (d + 1e-9);
        const vn = v.x * nx + v.z * nz;
        if (vn < 0) {
          this.onEvent?.({ kind: 'tree', part: 'trunk', speed: -vn });
          v.x -= 1.5 * vn * nx; v.z -= 1.5 * vn * nz;
          v.x *= 0.7; v.z *= 0.7;
          p.x = t.x + nx * (t.trunkRadius + R); p.z = t.z + nz * (t.trunkRadius + R);
          this.damp(0.3);
        }
        return;
      }
      if (y < t.canopyBottom || y > t.canopyTop) continue;
      const half = (t.canopyTop - t.canopyBottom) / 2;
      const k = (y - t.canopyBottom - half) / half;
      if ((t.leanX === undefined ? d : Math.hypot(dx - t.leanX, dz - t.leanZ!)) > t.canopyRadius * Math.sqrt(Math.max(0, 1 - k * k))) continue;
      // Roughly one solid contact for every few metres of foliage.
      this.leafDistance -= this.speed * dt;
      if (this.leafDistance > 0) return;
      this.leafDistance = 1.2 + 5 * this.random();
      const speed = this.speed;
      this.onEvent?.({ kind: 'tree', part: 'leaves', speed });
      const keep = 0.3 + 0.5 * this.random();
      v.x = v.x * keep + (this.random() - 0.5) * speed * 0.35;
      v.y = v.y * keep + (this.random() - 0.6) * speed * 0.2;
      v.z = v.z * keep + (this.random() - 0.5) * speed * 0.35;
      this.damp(0.5);
      return;
    }
  }

  private damp(k: number): void { this.spin.x *= k; this.spin.y *= k; this.spin.z *= k; }

  /** Bounces the ball off something that is not part of the course. The normal points away from it, `deep` is how far in the ball got and `keep` the share of its speed it comes back with. */
  ricochet(n: V3, deep: number, keep: number): void {
    const v = this.vel, into = v.x * n.x + v.y * n.y + v.z * n.z;
    this.pos.x += n.x * deep; this.pos.y += n.y * deep; this.pos.z += n.z * deep; if (into >= 0) return;
    const j = -(1 + keep) * into; v.x = (v.x + j * n.x) * 0.85; v.y = (v.y + j * n.y) * 0.85; v.z = (v.z + j * n.z) * 0.85; this.damp(0.25);
    if (this.mode === 'ground' && n.y > 0.5) this.mode = 'air';
  }

  private enterWater(): void {
    this.pos.y = this.world.waterLevel(this.pos.x, this.pos.z);
    if (!this.firstLanding) this.firstLanding = { x: this.pos.x, y: this.pos.y, z: this.pos.z };
    this.mode = 'water';
    this.onEvent?.({ kind: 'splash' });
  }
}

function set(v: V3, x: number, y: number, z: number): void { v.x = x; v.y = y; v.z = z; }
