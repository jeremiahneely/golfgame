import { Vector3 } from 'three';
import { X, about, trunk, type Pose, type Rig } from './rig';

const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
const ease = (a: number, b: number, v: number): number => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2, RAD = Math.PI / 180;

export interface Stride {
  /** Metres per second over the ground. */
  speed: number;
  /** Forward lean from speeding up and sideways lean from turning, in radians. */
  lean: number; bank: number;
  /** Ground height at a point in the golfer's space. */
  ground: (x: number, z: number) => number;
}

/**
 * Walking and running from one set of curves. A planted foot moves back exactly as fast as the body moves
 * forward, so feet never slide; everything else follows the timing people really use.
 */
export class Gait {
  /** Share of a full two-step cycle completed. */
  phase = 0;
  /** Called with 0 (left) or 1 (right) as each foot lands. */
  onStep: ((foot: number) => void) | null = null;
  private time = 0;
  /** Where each sole belongs in the golfer's space, how far through its swing it is, from 0 to 1, or -1 on the ground, and how high. */
  readonly base = [new Vector3(), new Vector3()]; readonly air = [-1, -1]; readonly up = [0, 0];
  /** Sets off with one foot, 0 for the left, just about to leave the ground. */
  lead(foot: number): void { this.phase = foot ? 0.1 : 0.6; }

  /** Sets off from feet side by side: `foot` swings through from where it is while the body passes over the other. */
  start(foot: number): void { this.phase = foot ? 0.31 : 0.81; }

  constructor(private readonly rig: Rig) {}

  static cycle(speed: number): number { const r = ease(2.1, 3.3, speed); return mix(0.62 + 0.55 * speed, 1.15 + 0.38 * speed, r); }

  advance(dt: number, speed: number, wait = false): void {
    this.time += dt; if (wait && speed < 1) return;
    const before = this.phase; this.phase = (this.phase + (speed * dt) / Gait.cycle(speed)) % 1;
    if (speed < 0.25) return;
    if (this.phase < before) this.onStep?.(0);
    if (before < 0.5 && this.phase >= 0.5) this.onStep?.(1);
  }

  pose(p: Pose, s: Stride): void {
    const v = s.speed, run = ease(2.1, 3.3, v), going = ease(0.05, 0.9, v), L = Gait.cycle(v), duty = mix(0.62, mix(0.4, 0.31, ease(3, 7, v)), run), S = duty * L * ease(0, 0.4, v);
    const a = this.rig.ankle, rest = this.rig.body.rest, wide = mix(0.13, mix(0.085, 0.055, run), going), mid = duty / 2, breath = Math.sin(this.time * 1.5);
    const feet = [this.phase, (this.phase + 0.5) % 1], sink: number[] = [];
    feet.forEach((f, i) => {
      const side = i ? -1 : 1, foot = p.feet[i]; let z: number, up = 0, pitch: number;
      if (f < duty) {
        const u = f / duty; z = S * (0.5 - u);
        pitch = mix(-0.34, -0.05, run) * (1 - ease(0, 0.16, u)) + mix(0.62, 0.75, run) * ease(0.58, 1, u);
      } else {
        const u = (f - duty) / (1 - duty), e = u - Math.sin(TAU * u) / (TAU * 1.25); z = S * (-0.5 + e);
        up = mix(0.035, mix(0.2, 0.36, ease(3, 7, v)), run) * Math.sin(Math.PI * Math.min(1, u * mix(1, 1.18, run)) ** mix(0.9, 0.8, run)) ** 1.3;
        pitch = mix(mix(0.62, 0.75, run) + mix(0.1, 0.75, run) * Math.sin(Math.PI * Math.min(1, u * 1.6)), mix(-0.34, -0.05, run), ease(0.12, mix(0.8, 0.95, run), u));
      }
      z += mix(0.03, -0.1, run) * going; pitch *= going; up *= going;
      const flare = side * mix(0.2, 0.09, going), x = side * wide, turn = about(new Vector3(0, 1, 0), flare).multiply(about(X, pitch));
      // Roll over the ball of the foot when the heel is up, and over the heel when the toes are.
      const pivot = pitch > 0 ? 0.15 : -0.05, ankle = new Vector3(0, a, -pivot).applyQuaternion(turn), g = s.ground(x, z); sink[i] = g; this.base[i].set(x, 0, z); this.air[i] = f < duty ? -1 : (f - duty) / (1 - duty); this.up[i] = up;
      foot.at.set(x + ankle.x + Math.sin(flare) * pivot, g + up + ankle.y, z + ankle.z + Math.cos(flare) * pivot); foot.turn.copy(turn); foot.toe = pitch > 0 && f < duty ? pitch * 0.85 : 0; foot.knee.set(side * mix(0.12, 0.05, run), 0, 1);
    });
    const beat = Math.cos(2 * TAU * (this.phase - mid)), bob = mix(0.017 * beat, -0.042 * beat - 0.01, run) * going, crouch = mix(0.006, mix(0.028, 0.06, run), going);
    const lead = Math.cos(TAU * this.phase), over = Math.cos(TAU * (this.phase - mid));
    const low = Math.min(sink[0], sink[1]), level = mix(Math.min(low + 0.03, (sink[0] + sink[1]) / 2), 0, run * 0.5);
    p.hip.set(over * mix(0.022, 0.012, run) * going + breath * 0.004 * (1 - going), rest.root.head.y - crouch + bob + level, -0.004 + mix(0, 0.01, run));
    const lean = mix(0.02, mix(0.05, 0.16 + 0.012 * v, run), going) + s.lean, twist = mix(7, 9, run) * RAD * going;
    p.pelvis.copy(trunk(lean * 0.6, -lead * twist, -over * 0.035 * going - s.bank * 0.7));
    p.chest.copy(trunk(lean + breath * 0.006, lead * twist * mix(0.8, 1.5, run), -s.bank));
    p.head.copy(trunk(lean * 0.25 + 0.03, lead * twist * 0.1, -s.bank * 0.4));
    for (const i of [0, 1]) {
      const w = (i ? 1 : -1) * Math.cos(TAU * (this.phase - 0.03)), reach = mix(0.06, mix(w * mix(0.3, 0.42, ease(1, 2, v)) + 0.06, w * mix(0.62, 0.95, ease(3, 7, v)) - 0.12, run), going);
      const bend = mix(0.22, mix(0.3 + 0.16 * Math.max(0, w), 1.5 + 0.35 * w, run), going);
      this.rig.swingArm(p, i, reach, mix(0.15, mix(0.17, 0.2, run), going) + this.rig.girth, bend, mix(0.05, mix(0.1, 0.32, run), going)); p.hands[i].curl = mix(mix(0.46, 0.4, going), 0.64, run);
    }
  }
}
