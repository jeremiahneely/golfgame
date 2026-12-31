import { Matrix4, Quaternion, Vector3 } from 'three';
import { Y, about, type FootPose, type Pose } from './rig';

const smooth = (u: number): number => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
/** How far a foot may be left behind the walk before it is pulled along, and before it steps to catch up, on the ground or when it should be in the air already, and how far off its place, in metres and radians, one resettles when standing. */
const SLACK = 0.6, REACH = 0.26, LATE = 0.08, OFF = 0.045, TWISTED = 0.4;
/** Seconds one short step takes, and how high it lifts. */
const STEP = 0.3, LIFT = 0.045;
/** Below this speed the golfer is standing, and both feet are on the ground. */
export const STANDING = 0.25;

/** How far the ball of the foot, which stays down when the heel comes up, is ahead of the ankle. */
const BALL = 0.15;
const ball = (f: FootPose, ankle: number): Vector3 => new Vector3(0, -ankle, BALL).applyQuaternion(f.turn).add(f.at);
/** Puts a foot whose heel is coming down where `to` has it, turning about the ball of the foot. */
export function roll(f: FootPose, to: FootPose, ankle: number): void { const at = ball(to, ankle); f.at.copy(at).sub(new Vector3(0, -ankle, BALL).applyQuaternion(f.turn)); }

interface Foot { /** Where it is planted in the world, and which way it points. */ at: Vector3; way: Vector3; /** What is left between that and where the walk wants it. */ off: Vector3; twist: number; step: number; from: Vector3; turn: number }

/**
 * Keeps a planted foot where it landed. A walk works out its feet from the speed, so slowing down, stopping and turning on the
 * spot would slide them; here a foot that ends up away from its place is lifted and put down again, one at a time.
 */
export class Steps {
  private readonly feet: Foot[] = [0, 1].map(() => ({ at: new Vector3(), way: new Vector3(), off: new Vector3(), twist: 0, step: -1, from: new Vector3(), turn: 0 }));
  private set = false;

  /** Forgets where the feet were. */
  lift(): void { this.set = false; }
  /** Starts from feet that already stand somewhere: a pose in the golfer's space, and the place of that space in the world. */
  stand(pose: Pose, place: Matrix4, ankle: number): void {
    this.feet.forEach((f, i) => { const p = pose.feet[i], way = new Vector3(0, 0, 1).applyQuaternion(p.turn).setY(0).normalize(), at = ball(p, ankle).addScaledVector(way, -BALL); f.at.set(at.x, 0, at.z).applyMatrix4(place); f.way.copy(way).transformDirection(place); f.step = -1; f.off.set(0, 0, 0); f.twist = 0; });
    this.set = true;
  }

  /** `base` is where the walk puts each sole, in the golfer's space, and `down` whether it is on the ground. */
  hold(dt: number, pose: Pose, place: Matrix4, base: readonly Vector3[], down: readonly boolean[], speed: number): void {
    const still = speed < STANDING, back = place.clone().invert(), way = (i: number) => new Vector3(0, 0, 1).applyQuaternion(pose.feet[i].turn).setY(0).normalize();
    this.feet.forEach((f, i) => {
      const p = pose.feet[i], to = way(i);
      if (!this.set) { f.off.set(0, 0, 0); f.twist = 0; f.step = -1; }
      else if (f.step >= 0) {
        // On its way back to where it belongs.
        f.step += dt / STEP; const k = smooth(f.step); f.off.copy(f.from).multiplyScalar(1 - k); f.twist = f.turn * (1 - k);
        p.at.y += LIFT * Math.sin(Math.PI * Math.min(1, f.step)) ** 1.3; if (f.step >= 1) f.step = -1;
      } else if (still || down[i] || f.off.length() > LATE) {
        const at = f.at.clone().applyMatrix4(back), w = f.way.clone().transformDirection(back);
        f.off.set(at.x - base[i].x, 0, at.z - base[i].z); f.twist = Math.atan2(to.z * w.x - to.x * w.z, to.x * w.x + to.z * w.z);
        // Somewhere else altogether: put there, not walked there.
        if (f.off.length() > 1.2) f.off.set(0, 0, 0); f.off.clampLength(0, SLACK);
        const other = this.feet[1 - i], far = (g: Foot) => g.off.length() + Math.abs(g.twist) * 0.11;
        if (other.step < 0 && (f.off.length() > (down[i] || still ? REACH : LATE) || Math.abs(f.twist) > 2 * TWISTED || (still && far(f) >= far(other) - 0.001 && (f.off.length() > OFF || Math.abs(f.twist) > TWISTED)))) { f.step = 0; f.from.copy(f.off); f.turn = f.twist; }
      } else { const k = Math.exp(-dt * 11); f.off.multiplyScalar(k); f.twist *= k; }
      p.at.x += f.off.x; p.at.z += f.off.z; if (f.twist) p.turn.premultiply(about(Y, f.twist));
      f.at.set(base[i].x + f.off.x, 0, base[i].z + f.off.z).applyMatrix4(place); f.way.copy(to).applyQuaternion(new Quaternion().setFromAxisAngle(Y, f.twist)).transformDirection(place);
    });
    this.set = true;
    // The hips stay between the feet.
    pose.hip.x += (this.feet[0].off.x + this.feet[1].off.x) * 0.3; pose.hip.z += (this.feet[0].off.z + this.feet[1].off.z) * 0.3;
  }
}

/** Takes the feet from one stance to another one at a time while the body moves over, `u` from 0 to 1. The foot already in the air goes first. */
export function shuffle(shown: Pose, from: Pose, want: Pose, u: number): void {
  const far = [0, 1].map((i) => Math.hypot(want.feet[i].at.x - from.feet[i].at.x, want.feet[i].at.z - from.feet[i].at.z)), up = from.feet[0].at.y - from.feet[1].at.y;
  const first = Math.abs(up) > 0.02 ? (up > 0 ? 0 : 1) : far[0] >= far[1] ? 0 : 1;
  for (const i of [0, 1]) {
    const t = Math.min(1, Math.max(0, i === first ? u / 0.55 : (u - 0.45) / 0.55)), k = smooth(t), a = from.feet[i], b = want.feet[i], f = shown.feet[i];
    f.at.lerpVectors(a.at, b.at, k); f.turn.slerpQuaternions(a.turn, b.turn, k); f.toe = a.toe + (b.toe - a.toe) * k; f.knee.lerpVectors(a.knee, b.knee, k);
    f.at.y += Math.min(0.06, far[i] * 0.45) * Math.sin(Math.PI * t);
  }
}
