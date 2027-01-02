const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);

/** How long a driver at the far end of it takes to act, in seconds, over and above a sober one, and how far past full lock they can go. Both are guesses. */
const LATE = 0.4, OVER = 0.3;

/** What drink does to balance, on foot, at the wheel and in the eyes. `sway` is 0 when steady and 1 when plastered, and `wheel` is the same for driving, which goes sooner than balance does. */
export class Stagger {
  sway = 0; wheel = 0; private t = Math.random() * 90; private helm = 0; private pedal = 0; private readonly wants: { t: number; ahead: number; right: number }[] = []; private eased = 0; private dulled = 0;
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
  /**
   * What reaches the wheel and the pedals of what the driver wants: late, and then more or less of it than was meant. Nothing turns the cart by itself, so it runs
   * straight and fast until the driver has to do something about it.
   */
  drive(dt: number, ahead: number, right: number, speed: number): { ahead: number; right: number } {
    const k = this.dulled; if (k < 0.01) { this.wants.length = 0; this.helm = right; this.pedal = ahead; return { ahead, right }; }
    const q = this.wants, now = this.t; if (q.length && now - q[q.length - 1].t > 0.25) q.length = 0; if (!q.length) { this.helm = this.pedal = 0; } q.push({ t: now, ahead, right });
    while (q.length > 1 && q[1].t <= now - LATE * k) q.shift(); const due = q[0].t <= now - LATE * k ? q[0] : null;
    this.helm += ((due?.right ?? 0) - this.helm) * ease(14 - 7 * k, dt); this.pedal += ((due?.ahead ?? 0) - this.pedal) * ease(12 - 6 * k, dt);
    // At speed a clumsy hand can turn the wheel further than a steady one ever would.
    const most = 1 + OVER * k * Math.min(1, speed / 8), amount = 1 + k * (0.1 + 0.65 * this.drift(2.1, 2.5)); return { ahead: this.pedal, right: Math.max(-most, Math.min(most, this.helm * amount)) };
  }
}
