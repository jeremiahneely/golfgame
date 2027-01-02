import type { Gate, Loop } from '../course/loop';
import type { WeatherId } from '../course/weather';
import type { RunCard, RunEnding } from '../net/run';
import { TELLS } from '../physics/refreshment';

type Spot = { x: number; y: number; z: number };
/** What the cart is on: a path, anything else, or a stretch where there is no path to be on. */
export type Under = 'path' | 'off' | 'gap';

/** A gate lets this much more through than its posts show. */
const SLACK = 0.6;
/** Past a gate by this much without having gone through, it counts as missed until the driver has been back. */
const PAST = 5;

/** One run round a course by cart, against the clock. It knows nothing of screens or pictures. */
export class Trial {
  /** Which gate is to be driven through next. At 0 the clock has not started. */
  next = 0;
  /** Seconds: on the clock, and driven on the path, off it, and where there is none. */
  time = 0; path = 0; off = 0; gap = 0;
  /** The fastest yet, in metres a second. */
  top = 0;
  /** The most alcohol in the driver's blood while it told on the driving, in percent. */
  bac = 0;
  /** Seconds on and off the path on each hole, for the squares of the recap. */
  readonly holes: { path: number; off: number }[] = [];
  missed = false; ending: RunEnding | null = null;
  /** What the cart was on a moment ago. */
  under: Under = 'path';
  private was: Spot | null = null;

  constructor(readonly loop: Loop) {}

  get started(): boolean { return this.next > 0; }
  get over(): boolean { return this.ending !== null; }
  get gate(): Gate | null { return this.loop.gates[this.next] ?? null; }
  /** How much of the loop is behind the driver, 0 to 1. Only the whole of it is 1. */
  get done(): number { return this.ending === 'done' ? 1 : this.next ? this.loop.gates[this.next - 1].s / this.loop.length : 0; }
  /** The hole being driven, counted from 0. */
  get hole(): number { return (this.gate ?? this.loop.gates[this.loop.gates.length - 1]).hole; }
  /** Share of the driving that was on the path, of all that could have been. */
  get share(): number { const all = this.path + this.off; return all ? this.path / all : 1; }

  /** Moves the clock on. `driving` is false while the cart lies on its side or the driver is out of it. Returns the gate just driven through. */
  update(dt: number, at: Spot, driving: boolean, paved: boolean, speed: number): Gate | null {
    if (this.over) return null; const g = this.gate!, was = this.was; this.was = { x: at.x, y: at.y, z: at.z };
    this.under = g.gap ? 'gap' : paved ? 'path' : 'off';
    if (this.started) { this.time += dt; if (driving) { this[this.under] += dt; const h = (this.holes[g.hole] ??= { path: 0, off: 0 }); if (this.under !== 'gap') h[this.under] += dt; this.top = Math.max(this.top, speed); } }
    if (!driving || !was) return null;
    const a = along(g, was), b = along(g, at); let through = false;
    if (a < 0 !== b < 0 && Math.abs(b - a) < 8) { const t = a / (a - b), side = Math.abs(across(g, was) * (1 - t) + across(g, at) * t); through = side < g.half + SLACK && Math.abs(at.y - g.y) < 3; }
    if (!through) { if (b > PAST && b < 40 && Math.hypot(at.x - g.x, at.z - g.z) < 40 && a <= PAST) this.missed = this.started; return null; }
    this.missed = false; this.next++; if (this.next === this.loop.gates.length) this.ending = 'done'; return g;
  }
  /** Takes note of the driver's blood alcohol, when there is enough of it to matter. */
  drank(bac: number): void { if (bac >= TELLS) this.bac = Math.max(this.bac, bac); }
  stop(how: RunEnding): void { this.ending ??= how; }
  /** How far it is along the route to the next place where a fast cart would leave the ground, or null when there is none close ahead. */
  drop(at: Spot): number | null {
    const g = this.gate; if (!g || !this.started) return null; const here = g.s + along(g, at), d = this.loop.drops.find((s) => s > here - 3 && s < here + 60); return d === undefined ? null : Math.max(0, d - here);
  }
  /** The run as the leaderboard keeps it. */
  card(id: string, name: string, course: string, holes: number, now: number, weather: WeatherId): RunCard {
    const ms = (s: number) => Math.round(s * 1000), done = this.ending === 'done';
    return { id, name, course, holes, ending: this.ending ?? 'quit', gates: this.loop.gates.length, passed: this.next, done: done ? 1000 : Math.min(999, Math.floor(this.done * 1000)), metres: Math.round(this.loop.length),
      time: ms(this.time), path: ms(this.path), off: ms(this.off), gap: ms(this.gap), top: Math.round(this.top * 10), weather, bac: Math.min(999, Math.round(this.bac * 1000)), at: now };
  }
}
const along = (g: Gate, p: { x: number; z: number }): number => (p.x - g.x) * g.ux + (p.z - g.z) * g.uz;
const across = (g: Gate, p: { x: number; z: number }): number => (p.x - g.x) * g.uz - (p.z - g.z) * g.ux;
