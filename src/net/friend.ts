import type { Mode } from '../people/trolley';
import type { Move } from './protocol';

/** Milliseconds a friend is shown behind the truth, which hides uneven delivery. */
export const BEHIND = 170;
/** How long a missing message is guessed over before the friend is held still. */
const GUESS = 260;
const turn = (a: number, b: number, k: number): number => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k, mix = (a: number, b: number, k: number): number => a + (b - a) * k;

/** What a friend is doing at this moment, worked out from the messages either side of it. */
export interface Shown {
  act: Move['a']; /** Seconds they have been at it. */ time: number;
  x: number; y: number; z: number; yaw: number; speed: number;
  over: Move['s'] | null; thrown: Move['f'] | null;
  /** From 0 to 1. */ tipsy: number; /** The food or drink in hand, by id. */ item: string; inside: boolean;
  cart: { x: number; y: number; z: number; q: [number, number, number, number]; roll: number; steer: number; vx: number; vz: number } | null;
  ball: { x: number; y: number; z: number; v: number } | null;
  van: Van | null;
}
/** A drinks cart at this moment. `foe` is the seat of whoever its driver is after. */
export interface Van { x: number; y: number; z: number; yaw: number; speed: number; steer: number; mode: Mode; seed: number; out: boolean; foe: number | null }
/** What a drinks cart can be doing, in the order that messages number it. */
export const MODES: readonly Mode[] = ['away', 'coming', 'serving', 'leaving', 'cross'];
type Full = Move & { got: number };

/** Turns eight messages a second into smooth movement. */
export class Track {
  private readonly list: Full[] = []; private lag = Infinity;
  /** Takes in a message that arrived at `now`, on this device's own clock. */
  push(m: Move, now: number): void {
    if (!Array.isArray(m.p) || !m.p.every(Number.isFinite) || !Number.isFinite(m.t)) return; const last = this.list[this.list.length - 1]; if (last && m.t <= last.t) { if (m.t > last.t - 60_000) return; this.list.length = 0; this.lag = Infinity; }
    if (m.d !== undefined && !(Array.isArray(m.d) && Number.isFinite(m.d[0]) && typeof m.d[1] === 'string')) m.d = undefined;
    if (m.v && !(Array.isArray(m.v) && m.v.length > 9 && m.v.every(Number.isFinite))) m.v = undefined;
    // The quickest delivery tells how the two clocks compare. It is let go of slowly, in case they drift.
    this.lag = Math.min(this.lag + 0.4, now - m.t);
    if (last) {
      if (m.c === undefined) m.c = last.c; if (m.b === undefined) m.b = last.b; if (m.d === undefined) m.d = last.d; if (m.v === undefined) m.v = last.v; if (m.s === undefined && m.a === last.a) m.s = last.s;
      // Nothing is sent while somebody stands still, so the last place holds until just before they move.
      if (m.t - last.t > 220) this.list.push({ ...last, ...(last.a === m.a ? { n: last.n + (m.t - 130 - last.t) / 1000 } : {}), t: m.t - 130, p: still(last), got: now });
    }
    this.list.push({ ...m, got: now }); if (this.list.length > 24) this.list.shift();
  }
  get any(): boolean { return this.list.length > 0; }
  at(now: number): Shown | null {
    const l = this.list; if (!l.length) return null; const t = now - this.lag - BEHIND; while (l.length > 2 && l[1].t <= t) l.shift();
    const a = l[0], b = l[1] && l[0].t <= t ? l[1] : null, base = b && b.t <= t ? b : a, span = b ? b.t - a.t : 0;
    // Past the newest message, carry on the same way for a moment.
    const k = !b || !span ? 0 : Math.max(0, Math.min((t - a.t) / span, 1 + (going(b) ? GUESS / span : 0))), q = b ?? a, far = b ? Math.hypot(b.p[0] - a.p[0], b.p[2] - a.p[2]) : 0, jump = far > Math.max(3, (span / 1000) * 45), at = jump ? (k >= 1 ? 1 : 0) : k, kc = Math.min(1.6, k);
    let cart: Shown['cart'] = null;
    if (a.c && q.c) {
      const c = a.c, d = q.c, hop = Math.hypot(d[0] - c[0], d[2] - c[2]) > Math.max(4, (span / 1000) * 45), e = hop ? (k >= 1 ? 1 : 0) : kc, s = c[3] * d[3] + c[4] * d[4] + c[5] * d[5] + c[6] * d[6] < 0 ? -1 : 1, e1 = Math.min(1, e), r = [3, 4, 5, 6].map((i) => mix(c[i], d[i] * s, e1)), n = Math.hypot(...r) || 1, moving = !hop && span > 0 && t < q.t + GUESS;
      cart = { x: mix(c[0], d[0], e), y: mix(c[1], d[1], e1), z: mix(c[2], d[2], e), q: r.map((v) => v / n) as [number, number, number, number], roll: mix(c[7], d[7], e), steer: mix(c[8], d[8], e1), vx: moving ? ((d[0] - c[0]) / span) * 1000 : 0, vz: moving ? ((d[2] - c[2]) / span) * 1000 : 0 };
    } else if (base.c) cart = { x: base.c[0], y: base.c[1], z: base.c[2], q: [base.c[3], base.c[4], base.c[5], base.c[6]], roll: base.c[7], steer: base.c[8], vx: 0, vz: 0 };
    let ball: Shown['ball'] = null; const m = a.b, n = q.b;
    if (m && n && b && Math.hypot(n[0] - m[0], n[2] - m[2]) < (span / 1000) * 110 + 0.5) {
      // A curve that leaves and arrives at the right speeds follows a ball's arc between two messages.
      const u = Math.min(1, k), d = span / 1000, h = [2 * u ** 3 - 3 * u * u + 1, (u ** 3 - 2 * u * u + u) * d, 3 * u * u - 2 * u ** 3, (u ** 3 - u * u) * d], on = Math.min(GUESS / 1000, Math.max(0, (t - q.t) / 1000)), c = (i: number) => h[0] * m[i] + h[1] * m[i + 3] + h[2] * n[i] + h[3] * n[i + 3] + n[i + 3] * on; ball = { x: c(0), y: c(1), z: c(2), v: mix(Math.hypot(m[3], m[4], m[5]), Math.hypot(n[3], n[4], n[5]), u) };
    } else { const e = base.b; if (e) ball = { x: e[0], y: e[1], z: e[2], v: Math.hypot(e[3], e[4], e[5]) }; }
    return { act: base.a, time: Math.max(0, base.n + (t - base.t) / 1000), x: mix(a.p[0], q.p[0], at), y: mix(a.p[1], q.p[1], Math.min(1, at)), z: mix(a.p[2], q.p[2], at), yaw: turn(a.p[3], q.p[3], Math.min(1, k)), speed: b && t > b.t + GUESS ? 0 : mix(a.p[4], q.p[4], Math.min(1, k)), over: base.s ?? null, thrown: base.f ?? null, tipsy: Math.max(0, Math.min(1, base.d?.[0] ?? 0)), item: base.d?.[1] ?? '', inside: base.d?.[2] === 1, cart, ball, van: van(a.v, q.v, base.v, kc, span) };
  }
}
function van(a: Move['v'], b: Move['v'], now: Move['v'], k: number, span: number): Van | null {
  if (!now) return null; const u = a && b && Math.hypot(a[0] - b[0], a[2] - b[2]) < Math.max(4, (span / 1000) * 30) ? k : null, at = (i: number): number => (u === null ? now[i] : mix(a![i], b![i], u));
  return { x: at(0), y: at(1), z: at(2), yaw: u === null ? now[3] : turn(a![3], b![3], Math.min(1, u)), speed: at(4), steer: at(5), mode: MODES[now[6]] ?? 'away', seed: now[7], out: now[8] === 1, foe: now[9] < 0 ? null : now[9] };
}
const still = (m: Move): Move['p'] => [m.p[0], m.p[1], m.p[2], m.p[3], 0];
const going = (m: Move): boolean => m.p[4] > 0.1;
