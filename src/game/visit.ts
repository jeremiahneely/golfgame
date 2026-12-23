import { Vector3 } from 'three';
import type { Golfer } from '../actors/golfer';
import { BLOCKS, COUNTER, REGULAR, ROOM } from '../render/room';
import type { CameraRig } from './camera';
import type { Steering } from './explore';
import { Stagger } from './stagger';

const turnTo = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from)), ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);

/** Walking about inside a clubhouse, with the eye kept between the walls. */
export class Visit {
  readonly at = { x: 0, z: ROOM.z - 0.9 }; yaw = Math.PI; speed = 0; club: string | null = null;
  private orbit = 0; private tilt = 0.12; private idle = 9; private bank = 0; private readonly eye = new Vector3();
  constructor(private readonly golfer: Golfer, private readonly rig: CameraRig, private readonly stagger: Stagger) {}

  /** Just inside the door, looking at the bar. */
  enter(): void { Object.assign(this.at, { x: 0, z: ROOM.z - 2.1 }); this.yaw = Math.PI; this.speed = 0; this.orbit = 0; this.tilt = 0.12; this.idle = 9; this.rig.level = 0; this.golfer.floor = 0; this.golfer.cut(); this.rig.cut(); }
  leave(): void { this.rig.level = null; this.golfer.floor = null; this.golfer.cut(); this.rig.cut(); }
  /** Close enough to the bar to order, or to the door to go. */
  get atBar(): boolean { return this.at.z < COUNTER.front + 1.15 && Math.abs(this.at.x) < COUNTER.half + 0.3; }
  get atDoor(): boolean { return this.at.z > ROOM.z - 0.75 && Math.abs(this.at.x) < 1; }

  update(dt: number, i: Steering): void {
    const l = Math.min(1, Math.hypot(i.ahead, i.right)), drunk = this.stagger; let want = 0;
    if (l > 0.08) {
      want = (i.sprint ? 2.4 : l < 0.55 ? 0.7 + l * 0.9 : 1.5) * drunk.pace; const heading = this.orbit + Math.atan2(i.right, i.ahead) + drunk.veer, turn = turnTo(this.yaw, Math.PI - heading), step = turn * ease(10, dt); this.yaw += step; want *= 1 - 0.55 * Math.min(1, Math.abs(turn) / 2.2);
      this.bank += (Math.max(-0.2, Math.min(0.2, (step / Math.max(dt, 0.001)) * this.speed * 0.012)) - this.bank) * ease(8, dt);
    } else this.bank *= Math.exp(-8 * dt);
    const k = want > this.speed ? 7.5 : 11; this.speed += Math.max(-k * dt, Math.min(k * dt, want - this.speed)); const p = this.at;
    p.x += Math.sin(this.yaw) * this.speed * dt; p.z += Math.cos(this.yaw) * this.speed * dt;
    const r = 0.3; for (const [x, z, b] of [...BLOCKS, [REGULAR.x, REGULAR.z, 0.3] as const]) { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz) || 1, out = b + r - 0.06; if (d < out) { p.x = x + (dx / d) * out; p.z = z + (dz / d) * out; } }
    p.x = Math.max(-ROOM.x + r, Math.min(ROOM.x - r, p.x)); p.z = Math.max(COUNTER.front + r, Math.min(ROOM.z - r, p.z));
    this.golfer.move(dt, p.x, p.z, this.yaw, { speed: this.speed, lean: drunk.lean, bank: this.bank + drunk.bank }, this.club);
    this.look(dt, i);
  }
  private look(dt: number, i: Steering): void {
    if (i.lookX || i.lookY) { this.orbit += i.lookX; this.tilt = Math.max(-0.35, Math.min(0.6, this.tilt + i.lookY)); this.idle = 0; } else this.idle += dt;
    if (this.idle > 1.4 && this.speed > 0.5) { const off = turnTo(this.orbit, Math.PI - this.yaw); this.orbit += off * Math.max(0, Math.cos(off / 2)) ** 2 * ease(1.1, dt); }
    const fx = Math.sin(this.orbit), fz = -Math.cos(this.orbit), flat = Math.cos(this.tilt), up = Math.sin(this.tilt), px = this.at.x - fz * 0.4, pz = this.at.z + fx * 0.4, py = 1.5, m = 0.25;
    let back = 2.9; for (const [p, f, edge] of [[px, fx, ROOM.x - m], [pz, fz, ROOM.z - m]] as const) if (Math.abs(f * flat) > 1e-3) back = Math.min(back, Math.max(0.5, (edge + Math.sign(f) * p) / Math.abs(f * flat))); if (up > 0.01) back = Math.min(back, (ROOM.high - 0.4 - py) / up);
    const e = this.eye.set(px - fx * flat * back, py + up * back, pz - fz * flat * back); e.x = Math.max(-ROOM.x + m, Math.min(ROOM.x - m, e.x)); e.z = Math.max(-ROOM.z + m, Math.min(ROOM.z - m, e.z));
    this.rig.want(e.x, e.y, e.z, { x: px + fx * 5, y: py - up * 4, z: pz + fz * 5 }, 58); this.rig.update(dt, 13, 15); this.golfer.faceless = Math.hypot(e.x - this.at.x, e.z - this.at.z) < 0.45;
  }
}
