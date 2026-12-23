import type { Scene } from 'three';
import type { Golfer } from '../actors/golfer';
import { SIP, Sip } from '../actors/sip';
import type { Bar } from '../course/bars';
import { lookFor, type Look } from '../people/look';
import { REGULAR, SERVER_Z, type Room } from '../render/room';

const STILL = { speed: 0, lean: 0, bank: 0 };
/** Whoever is serving, at a window or behind the bar, and the regular who never seems to leave. Neither is made until somebody comes near. */
export class Staff {
  private server: Golfer | null = null; private regular: Golfer | null = null; private glass: Sip | null = null; private x = 0; private next = 5; private place: Bar | Room | null = null;
  private readonly look: Look; private readonly other: Look;
  constructor(private readonly make: (look: Look) => Golfer, private readonly scene: Scene, seed: number) { this.look = { ...lookFor(seed + 60), hat: 'none', pattern: 0, shirt: 0x1f2428, trim: 0xf4f2ea, plaid: false }; this.other = lookFor(seed + 90); }
  get name(): string { return this.look.name; }
  private put(where: Bar | Room | null): void {
    if (where === this.place) return; this.place = where; if (where && !this.server) this.server = this.make(this.look); const s = this.server; if (!s) return;
    s.group.visible = !!where; s.cut(); this.x = 0; if (this.regular) this.regular.group.visible = false; if (!where) return;
    if ('scene' in where) {
      where.scene.add(s.group); s.floor = 0; if (!this.regular) { this.regular = this.make(this.other); const g = this.glass = new Sip(this.regular.group); g.take('beer', true); this.regular.gesture = (p, rig) => g.pose(p, rig); } this.regular.group.visible = true; this.regular.floor = 0; where.scene.add(this.regular.group);
    } else { this.scene.add(s.group); s.floor = where.y; }
  }
  /** `bars` are the course's, `eye` is where they are seen from, and `room` is the clubhouse the player is in. */
  update(dt: number, bars: readonly Bar[], eye: { x: number; z: number }, room: Room | null, you: { x: number }): void {
    this.put(room ?? bars.find((b) => b.kind === 'window' && Math.hypot(b.x - eye.x, b.z - eye.z) < 40) ?? null); const p = this.place, s = this.server; if (!p || !s) return;
    if (!('scene' in p)) { s.move(dt, p.x + p.out[0] * 0.4, p.z + p.out[1] * 0.4, p.yaw, STILL, null); return; }
    // Follows the customer along the bar.
    const want = Math.max(-2.7, Math.min(2.7, you.x)), off = want - this.x, v = Math.abs(off) < 0.35 && !this.moving ? 0 : Math.sign(off) * Math.min(1.1, Math.abs(off) * 2.5); this.moving = Math.abs(off) > 0.08 && v !== 0; this.x += v * dt; const turn = Math.min(1, Math.abs(v) / 0.5) * Math.sign(v) * 1.35;
    s.move(dt, this.x, SERVER_Z, turn, { ...STILL, speed: Math.abs(v) }, null);
    this.next -= dt; if (this.next < 0) { this.next = SIP + 5 + Math.random() * 9; this.glass!.lift(); } this.glass!.update(dt); this.regular!.move(dt, REGULAR.x, REGULAR.z, Math.PI - 0.35, STILL, null);
  }
  private moving = false;
  dispose(): void { this.server?.dispose(); this.regular?.dispose(); this.glass?.drop(); }
}
