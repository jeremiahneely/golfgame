const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);

/** What drink does to balance, on foot, at the wheel and in the eyes. `sway` is 0 when steady and 1 when plastered, and `wheel` is the same for driving, which goes sooner than balance does. */
export class Stagger {
  sway = 0; wheel = 0; private t = Math.random() * 90; private helm = 0; private pedal = 0; private eased = 0; private dulled = 0;
  update(dt: number): void { this.t += dt; this.eased += (this.sway - this.eased) * ease(1.5, dt); this.dulled += (this.wheel - this.dulled) * ease(1.5, dt); }
  /** Two slow waves that never quite repeat, from -1 to 1. */
  private drift(rate: number, phase = 0): number { const t = this.t * rate + phase; return Math.sin(t) * 0.6 + Math.sin(t * 1.73 + 1.3) * 0.4; }
  /** Radians off the way the player meant to walk. */
  get veer(): number { return this.drift(1.5) * 0.95 * this.eased; }
  get pace(): number { return 1 - this.eased * (0.28 + 0.24 * this.drift(2.3, 2)); }
  get lean(): number { return this.drift(1.9, 4) * 0.13 * this.eased; }
  get bank(): number { return this.drift(1.5, 0.8) * 0.17 * this.eased; }
  /** Roll of the head and how far apart the two pictures are, both 0 when sober. */
  get roll(): number { return this.drift(0.9, 1) * 0.075 * this.eased; }
  get nod(): number { return this.drift(0.7, 5) * 0.022 * this.eased; }
  get double(): number { return Math.max(0, this.eased - 0.15) * (0.75 + 0.25 * this.drift(1.1, 3)); }
  /** Chance a second of going over, for somebody walking at `speed`. */
  tripping(speed: number): number { return this.sway < 0.55 || speed < 0.6 ? 0 : (this.sway - 0.5) * (0.08 + 0.075 * speed); }
  /** What the cart does with what the driver wanted: late, too much, and not quite straight. */
  drive(dt: number, ahead: number, right: number, speed: number): { ahead: number; right: number } {
    const k = this.dulled; if (k < 0.01) { this.helm = right; this.pedal = ahead; return { ahead, right }; }
    this.helm += (right - this.helm) * ease(14 - 11.5 * k, dt); this.pedal += (ahead - this.pedal) * ease(ahead < this.pedal ? 12 - 10.5 * k : 12 - 5 * k, dt);
    const wander = this.drift(1.7, 2.5) * 0.75 * k * Math.min(1, speed / 5); return { ahead: Math.max(-1, Math.min(1, this.pedal)), right: Math.max(-1, Math.min(1, this.helm * (1 + 0.25 * k) + wander)) };
  }
}
