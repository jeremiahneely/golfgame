import { CatmullRomCurve3, Group, Mesh, MeshStandardMaterial, TubeGeometry, Vector3 } from 'three';
import { golfBag } from '../actors/cart';
import type { Golfer } from '../actors/golfer';
import type { Pose, Rig } from '../actors/rig';
import type { Course } from '../course/course';
import { Traffic } from '../course/roads';
import { open, walkable, way, type Spot } from '../people/way';

/** Fastest the caddie goes, a little quicker than the golfer can sprint. */
const QUICKEST = 4.8;
/** Further behind than this, the golfer has skipped ahead and the caddie is simply there. */
const LOST = 28;
const turn = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/**
 * The caddie on a course without carts, who carries the bag and keeps up. (`caddie.ts` is the advice;
 * this is the person.) `Looper.beside` and `Looper.behind` say where to stand, and `update` gets there.
 */
export class Looper {
  readonly at = { x: 0, z: 0 };
  private yaw = 0; private speed = 0;
  private path: Spot[] = []; private goal: Spot = { x: 0, z: 0 };
  private placed = false;
  /** Set once somebody is far enough behind to be worth walking to, until they have been reached. */
  private going = false;

  constructor(private readonly course: Course, readonly person: Golfer) {
    const bag = golfBag(); bag.position.set(0.14, 0.66, -0.25); bag.rotation.set(-0.08, 0, 0.42);
    const strap = new Mesh(new TubeGeometry(new CatmullRomCurve3([[-0.02, 1.27, -0.22], [-0.15, 1.53, -0.08], [-0.16, 1.5, 0.1], [-0.11, 1.3, 0.17], [0.06, 1.1, 0.16], [0.19, 0.95, -0.02], [0.16, 0.9, -0.18]].map((p) => new Vector3(...p))), 32, 0.016, 6), new MeshStandardMaterial({ color: 0x1b1c1e, roughness: 0.8 }));
    // These props are authored in the standing golfer's space, not the chest's.
    // Convert that space to the shoulder-bearing spine bone's rest frame once.
    // Both the bag and strap then follow the animated chest, including the gait's
    // vertical bob, twist and lean, instead of gliding with the upright actor root.
    const { body } = person.figure, chest = body.bones.spine01;
    const carried = new Group(); carried.name = 'caddie-bag';
    carried.position.copy(body.rest.spine01.head).negate();
    bag.name = 'golf-bag'; strap.name = 'bag-strap';
    carried.add(bag, strap); carried.traverse((o) => o.layers.set(1));
    chest.add(carried); person.gesture = (p, rig) => this.hold(p, rig);
  }

  /** Seconds spent waiting for a gap in the traffic. */
  private kerb = 0;
  /** One thumb in the strap. */
  private hold(p: Pose, rig: Rig): void {
    const made = rig.pose().copy(p); rig.swingArm(made, 1, 0.05, 0.02, 2.05);
    const h = p.hands[1], w = made.hands[1]; h.at.copy(w.at); h.turn.copy(w.turn); h.elbow.copy(w.elbow); h.collar.copy(w.collar); h.curl = 0.8; h.joined = 0;
  }

  /** The first of these spots with room to stand, or the golfer's own. */
  private room(spots: readonly Spot[], otherwise: Spot): Spot { return spots.find((s) => walkable(this.course, s.x, s.z)) ?? otherwise; }
  /** Well clear of the swing for a shot from `ball` along `aim` (radians): out on the golfer's side, where the eye behind the ball still sees. */
  beside(ball: Spot, aim: number, narrow = false): Spot {
    const fx = Math.sin(aim), fz = -Math.cos(aim), at = (left: number, on: number): Spot => ({ x: ball.x + fz * left + fx * on, z: ball.z - fx * left + fz * on });
    // An upright phone sees only a slim slice to either side, so there the caddie waits further on.
    return this.room([...(narrow ? [at(2.4, 6.5), at(2.8, 5)] : []), at(3.1, 1.2), at(3.6, -0.6), at(-3.2, 1), at(4.5, 3), at(2.8, -2.5)], ball);
  }
  /** A couple of paces back from a golfer on the move, facing `yaw`. */
  behind(golfer: Spot, yaw: number): Spot {
    const fx = Math.sin(yaw), fz = Math.cos(yaw), at = (back: number, side: number): Spot => ({ x: golfer.x - fx * back + fz * side, z: golfer.z - fz * back - fx * side });
    return this.room([at(0.5, -1.35), at(0.5, 1.35), at(1.8, -0.6), at(2.4, 0), at(-0.4, -1.4)], golfer);
  }

  /**
   * Gets on toward `to`. `pace` is how fast the golfer is walking, so that the caddie keeps step, or 0.
   * `look` is what to face on arrival.
   */
  update(dt: number, to: Spot, pace: number, look: Spot, golfer: Spot): void {
    const following = pace > 0.2;
    const far = Math.hypot(to.x - this.at.x, to.z - this.at.z);
    if (!this.placed || far > LOST) { this.placed = true; this.at.x = to.x; this.at.z = to.z; this.yaw = Math.atan2(look.x - to.x, look.z - to.z); this.speed = 0; this.path = []; this.going = false; this.person.cut(); }
    if (far > (following ? 0.3 : 0.25)) this.going = true; else if (far < 0.15) this.going = false;
    let want = 0, heading = Math.atan2(look.x - this.at.x, look.z - this.at.z);
    if (this.going) {
      if (!this.path.length || Math.hypot(to.x - this.goal.x, to.z - this.goal.z) > 2.5) { this.goal = { ...to }; this.path = open(this.course, this.at, to) ? [] : way(this.course, this.at, to); }
      while (this.path.length > 1 && Math.hypot(this.path[0].x - this.at.x, this.path[0].z - this.at.z) < 0.8) this.path.shift();
      const next = this.path.length > 1 ? this.path[0] : to; heading = Math.atan2(next.x - this.at.x, next.z - this.at.z);
      want = Math.min(QUICKEST, following ? pace + far * 1.4 : far < 2 ? 0.35 + far * 0.55 : 1.55 + Math.max(0, far - 3) * 0.7);
    } else this.path = [];
    this.speed += Math.max(-9 * dt, Math.min(5 * dt, want - this.speed));
    this.yaw += turn(this.yaw, heading) * Math.min(1, dt * (this.going ? 9 : 3));
    const step = Math.min(this.speed * dt, far);
    const held = step > 0 && this.kerb >= 0 && !!this.course.roads?.traffic.wait(this.at, this.at.x + Math.sin(this.yaw) * 0.9, this.at.z + Math.cos(this.yaw) * 0.9); this.kerb = Traffic.patience(this.kerb, held, dt); if (held) this.speed = 0;
    if (step > 0 && this.speed) {
      this.at.x += Math.sin(this.yaw) * step; this.at.z += Math.cos(this.yaw) * step;
      // Never through the golfer.
      const dx = this.at.x - golfer.x, dz = this.at.z - golfer.z, d = Math.hypot(dx, dz); if (d < 0.8 && d > 1e-3) { this.at.x = golfer.x + (dx / d) * 0.8; this.at.z = golfer.z + (dz / d) * 0.8; }
    }
    this.person.move(dt, this.at.x, this.at.z, this.yaw, { speed: this.speed < 0.15 ? 0 : this.speed, lean: 0, bank: 0 }, null);
  }
}
