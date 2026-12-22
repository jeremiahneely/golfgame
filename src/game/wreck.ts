import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Course } from '../course/course';
import { G } from '../physics/types';

/** What a tumbling cart or golfer runs into. */
export class Surroundings {
  private readonly wall = { x: 0, z: 0, depth: 0 }; private readonly slope = { x: 0, y: 0, z: 0 };
  constructor(readonly course: Course) {}

  /** Depth of water over the bed, 0 on dry land. Well out from the bank ponds go deeper than the bed that is drawn, which nobody can see. */
  depth(x: number, z: number): number { const l = this.course.waterLevel(x, z); return l < -900 || this.course.fields.water.bilinear(x, z) <= 0 ? 0 : Math.max(0, l - this.floor(x, z, -Infinity)); }
  /** The ground, bed, deck or roof under something at height `y`. */
  floor(x: number, z: number, y: number): number {
    const c = this.course, out = c.fields.water.bilinear(x, z), h = c.stand(x, z, y);
    return out > OUT && c.waterLevel(x, z) > h ? h - Math.min(2.4, (out - OUT) * 0.7) : h;
  }
  normal(x: number, z: number, y: number, out: Vector3): Vector3 {
    const c = this.course; if (c.structures.near(x, z) && c.structures.floor(x, z, y)) return out.set(0, 1, 0);
    c.gradient(x, z, this.slope); return out.set(-this.slope.x, 1, -this.slope.z).normalize();
  }
  /** The way out of any trunk or wall that a ball of radius `r` touches, and how far. */
  side(x: number, y: number, z: number, r: number): { x: number; z: number; depth: number } | null {
    const c = this.course, w = this.wall;
    for (const t of c.treesNear(x, z)) {
      if (!t.trunkRadius || y > t.base + t.canopyTop * 0.8) continue;
      const ox = x - t.x, oz = z - t.z, d = Math.hypot(ox, oz) || 1e-3, reach = t.trunkRadius + r; if (d < reach) { w.x = ox / d; w.z = oz / d; w.depth = reach - d; return w; }
    }
    return c.structures.near(x, z) && c.structures.push(x, z, y, r, w) ? w : null;
  }
}
/** How far out from the bank the drawn bed stops falling. */
const OUT = 4;

/** Centre of mass above the ground the wheels stand on. */
const HEIGHT = 0.6;
const SPIN = new Vector3(1 / 0.72, 1 / 0.6, 1 / 0.36);
/** Corners that can touch the ground, from the wheels' point of contact. The first four are the wheels. */
const CORNERS = [[0.5, 0, 0.83], [-0.5, 0, 0.83], [0.5, 0, -0.83], [-0.5, 0, -0.83], [0.52, 0.45, 1.2], [-0.52, 0.45, 1.2], [0.58, 0.5, -1.18], [-0.58, 0.5, -1.18], [0.6, 0.9, 0], [-0.6, 0.9, 0], [0.6, 1.88, 0.85], [-0.6, 1.88, 0.85], [0.6, 1.88, -0.9], [-0.6, 1.88, -0.9], [0.24, 1.5, -1.1]]
  .map(([x, y, z]) => new Vector3(x, y - HEIGHT, z));
/** Balls that stand in for its body against trunks and walls. */
const BALLS = [[0, 0.1, 0.72], [0, 0.2, 0], [0, 0.1, -0.72], [0, 1.1, 0.35], [0, 1.1, -0.4]].map(([x, y, z]) => new Vector3(x, y, z)), BALL = 0.55, STEP = 1 / 240;

/** A cart nobody is in control of: a rigid body that slides, tumbles, bounces off things, floats for a moment and sinks. */
export class Wreck {
  readonly at = new Vector3(); readonly v = new Vector3(); readonly w = new Vector3(); readonly turn = new Quaternion();
  rested = false; time = 0;
  /** Seconds in the water. */
  wet = 0;
  /** Called for each hard knock with its speed, the place and the way it pushed, both in the cart's own frame, and whether it was a trunk or wall. */
  onHit: ((speed: number, at: Vector3, push: Vector3, solid: boolean) => void) | null = null;
  /** How fast bodywork is being dragged over whatever it touches, in metres a second. */
  slide = 0;
  private still = 0; private spare = 0; private readonly quiet = [0, 0]; private wheels = 0;

  constructor(private readonly round: Surroundings, place: Matrix4, vx: number, vy: number, vz: number) {
    place.decompose(this.at, this.turn, new Vector3()); this.at.add(P.set(0, HEIGHT, 0).applyQuaternion(this.turn)); this.v.set(vx, vy, vz);
  }
  /** How upright it is: 1 on its wheels, 0 on its side, -1 on its roof. */
  get up(): number { return P.set(0, 1, 0).applyQuaternion(this.turn).y; }
  /** True when all four wheels are down and it could be steered again. */
  get rolling(): boolean { return this.wheels === 4 && this.up > 0.85 && this.w.length() < 2.2; }
  get level(): number { return this.round.course.waterLevel(this.at.x, this.at.z); }
  /** How much of it is under water, 0 to 1. */
  get under(): number { return this.round.depth(this.at.x, this.at.z) > 0 ? Math.max(0, Math.min(1, (this.level - this.at.y + HEIGHT) / 1.9)) : 0; }
  /** Where the cart's model goes. */
  place(at: Vector3, turn: Quaternion): void { turn.copy(this.turn); at.copy(this.at).sub(P.set(0, HEIGHT, 0).applyQuaternion(turn)); }

  /** Applies a push at `r` from the centre along `n`, and drags on whatever slides across it. */
  private knock(r: Vector3, n: Vector3, bounce: number, grip: number, roll: Vector3 | null, slot: number, solid: boolean): void {
    const u = U.crossVectors(this.w, r).add(this.v), into = -u.dot(n); if (into <= 0) return;
    if (into > 2 && this.quiet[slot] <= 0 && this.onHit) { this.quiet[slot] = 0.12; const back = Q.copy(this.turn).invert(); this.onHit(into, r.clone().applyQuaternion(back).add(P.set(0, HEIGHT, 0)), n.clone().applyQuaternion(back), solid); }
    const give = (d: Vector3) => 1 + A.crossVectors(this.spin(A.crossVectors(r, d)), r).dot(d);
    const j = (into * (1 + (into > 1 ? bounce : 0))) / give(n); this.push(r, n, j);
    // Friction, except the way a wheel rolls.
    const s = U.crossVectors(this.w, r).add(this.v); s.addScaledVector(n, -s.dot(n)); if (roll) s.addScaledVector(roll, -s.dot(roll) * 0.94);
    const fast = s.length(); if (!roll) this.slide = Math.max(this.slide, fast); if (fast < 1e-3) return; s.multiplyScalar(-1 / fast); S.copy(s); this.push(r, S, Math.min(grip * j, fast / give(S)));
  }
  private spin(t: Vector3): Vector3 { return t.applyQuaternion(Q.copy(this.turn).invert()).multiply(SPIN).applyQuaternion(this.turn); }
  private push(r: Vector3, d: Vector3, j: number): void { this.v.addScaledVector(d, j); this.w.add(this.spin(B.crossVectors(r, d).multiplyScalar(j))); }

  step(dt: number): void {
    if (this.rested) return;
    this.time += dt; this.spare += dt; for (const i of [0, 1]) this.quiet[i] -= dt;
    this.slide = 0; while (this.spare >= STEP) { this.spare -= STEP; this.tick(STEP); }
    this.still = this.v.length() < 0.3 && this.w.length() < 0.5 ? this.still + dt : 0;
    if ((this.still > 0.5 && (!this.wet || this.wet > 5)) || this.time > 14) this.rested = true;
  }
  private tick(dt: number): void {
    const o = this.round, f = this.under;
    this.v.y -= G * dt;
    if (f > 0) {
      // Air trapped under the bonnet and the seats keeps it up for a few seconds, longest at the back, where the motor is not.
      this.wet += dt; const lift = G * Math.min(1, f * 1.7) * Math.max(0.35, 1.25 - this.wet * 0.26), k = Math.exp(-2.1 * f * dt);
      this.v.x *= k; this.v.z *= k; this.v.y = (this.v.y + lift * dt) * Math.exp(-2.6 * f * dt); this.w.multiplyScalar(Math.exp(-2.4 * f * dt));
      const fore = P.set(0, 0, 1).applyQuaternion(this.turn), dive = this.wet > 1 ? 0.35 : 0; this.w.addScaledVector(B.crossVectors(fore, UP).normalize(), -(dive + fore.y) * 1.8 * f * dt);
      B.crossVectors(P.set(0, 1, 0).applyQuaternion(this.turn), UP); this.w.addScaledVector(B, 2.5 * f * dt);
    }
    this.at.addScaledVector(this.v, dt);
    const spin = this.w.length(); if (spin > 1e-4) this.turn.premultiply(Q.setFromAxisAngle(P.copy(this.w).divideScalar(spin), spin * dt)).normalize(); if (spin > 11) this.w.multiplyScalar(11 / spin);
    const roll = F.set(0, 0, 1).applyQuaternion(this.turn); let deep = 0; this.wheels = 0;
    CORNERS.forEach((c, i) => {
      const r = R.copy(c).applyQuaternion(this.turn), x = this.at.x + r.x, y = this.at.y + r.y, z = this.at.z + r.z, h = o.floor(x, z, y), pen = h - y; if (pen < -0.02) return;
      if (i < 4) this.wheels++; if (pen <= 0) return;
      deep = Math.max(deep, pen); this.knock(r, o.normal(x, z, y, N), i < 4 ? 0.12 : 0.24, i < 4 ? 0.8 : 0.55, i < 4 ? roll : null, 0, false);
    });
    if (deep > 0) this.at.y += Math.min(deep, 0.3) * 0.25;
    for (const b of BALLS) {
      const r = R.copy(b).applyQuaternion(this.turn), hit = o.side(this.at.x + r.x, this.at.y + r.y, this.at.z + r.z, BALL); if (!hit) continue;
      N.set(hit.x, 0, hit.z); this.at.addScaledVector(N, Math.min(hit.depth, 0.4) * 0.5); this.knock(r.addScaledVector(N, -BALL), N, 0.18, 0.35, null, 1, true);
    }
    // The world ends at the fence.
    const c = o.course; if (c.outOfBounds(this.at.x, this.at.z)) { this.v.x *= 0.96; this.v.z *= 0.96; }
  }
}
const UP = new Vector3(0, 1, 0), P = new Vector3(), Q = new Quaternion(), A = new Vector3(), B = new Vector3(), U = new Vector3(), S = new Vector3(), R = new Vector3(), N = new Vector3(), F = new Vector3();
