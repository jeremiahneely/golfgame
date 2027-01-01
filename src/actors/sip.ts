import { Matrix4, Mesh, Vector3, type Group, type Material, type Object3D } from 'three';
import { ITEMS } from '../physics/refreshment';
import { serving } from '../render/serving';
import { trunk, type Pose, type Rig } from './rig';

const smooth = (a: number, b: number, v: number): number => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Seconds that a mouthful takes, from picking it up to putting it away. */
export const SIP = 3.4;

/** Something to eat or drink in the left hand, and the lifting of it. It goes over whatever else the golfer is doing. */
export class Sip {
  /** What is in hand, by id, or null. */
  id: string | null = null; private t = 0; private stays = false; private prop: Group | null = null;
  constructor(private readonly body: Object3D) {}
  /** Takes hold of something. One that `stays` is kept in hand and sipped again each time `lift` is called. */
  take(id: string, stays = false): void { this.drop(); this.id = id; this.t = stays ? SIP : 0; this.stays = stays; this.prop = serving(id); if (this.prop) { this.prop.visible = false; this.body.add(this.prop); } }
  /** On the way to the mouth or back, and not just held. */
  get lifting(): boolean { return !!this.id && this.t < SIP; }
  lift(): void { if (this.id) this.t = 0; }
  drop(): void { const p = this.prop; this.id = null; this.prop = null; if (!p) return; this.body.remove(p); p.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); (o.material as Material).dispose(); } }); }
  update(dt: number): void { if (!this.id) return; this.t += dt; if (this.t > SIP && !this.stays) this.drop(); }
  /** For `Golfer.gesture`. */
  pose(p: Pose, rig: Rig): void {
    if (!this.id || !this.prop) return; const t = this.t, k = smooth(0, 0.4, t) * (this.stays ? 1 : smooth(SIP, SIP - 0.45, t)), up = smooth(0.5, 1.05, t) * smooth(SIP - 0.6, SIP - 1.15, t), hold = this.stays ? 1 : k, eats = ['wrap', 'bag'].includes(ITEMS.get(this.id)!.kind), h = p.hands[0], w = MADE ??= rig.pose();
    w.copy(p); rig.swingArm(w, 0, 0.25 + 0.62 * up, 0.1 - 0.42 * up, 1.35 + 0.93 * up, 0.25 * up); const n = w.hands[0], neck = rig.shoulder(p, 0); LIPS.set(0.085, neck.y + (eats ? 0.05 : 0.055), neck.z + 0.155).sub(n.at); n.at.addScaledVector(LIPS, up); if (up) n.elbow.lerp(OUT, up); h.at.lerp(n.at, hold); h.turn.slerp(n.turn, hold); h.elbow.lerp(n.elbow, hold); h.collar.lerp(n.collar, hold); h.curl += (0.72 - h.curl) * hold; h.joined = 0;
    p.head.slerp(trunk(eats ? 0.12 + 0.03 * Math.sin(t * 11) : -0.2, 0), up * 0.7);
    // Upright until it is tipped at the lips.
    const at = rig.held(0, h), tip = eats ? 0.15 : 0.95 * up; this.prop.visible = hold > 0.3; UP.set(0, Math.cos(tip), -Math.sin(tip)); AHEAD.set(0, Math.sin(tip), Math.cos(tip)); this.prop.matrix.copy(M.makeBasis(SIDE, UP, AHEAD)); this.prop.quaternion.setFromRotationMatrix(M); this.prop.position.copy(at.at).addScaledVector(at.palm, 0.035).addScaledVector(UP, -0.06);
  }
}
let MADE: Pose | undefined; const M = new Matrix4(), UP = new Vector3(), AHEAD = new Vector3(), SIDE = new Vector3(1, 0, 0), LIPS = new Vector3(), OUT = new Vector3(0.75, -0.65, -0.1);
