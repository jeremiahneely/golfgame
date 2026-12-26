import type { Course } from '../course/course';
import { Traffic } from '../course/roads';
import { rng } from '../physics/types';
import { lookFor, type Look } from './look';
import { drivable, open, politeToll, route, wildToll, type Spot } from './way';

/** What the drinks cart is up to. `cross` is angry and coming for somebody. */
export type Mode = 'away' | 'coming' | 'serving' | 'leaving' | 'cross';
/** How things stand around the cart, told to it every frame. */
export interface Scene {
  /** Where the customer will be wanting lunch, and the way they are about to hit the ball, in radians, if they are. */
  goal: Spot & { aim: number | null };
  /** Whoever the driver is angry with, how fast they go, and whether it would be fair to run them over now. */
  foe: (Spot & { vx: number; vz: number; fair: boolean; down: boolean }) | null;
  /** Somebody is ordering, or on their way over. */
  busy: boolean;
  /** Whoever the cart must not run over while its driver is calm, and parked carts. */
  about: readonly Spot[];
  /** The eye, and which way it looks. */
  eye: Spot & { fx: number; fz: number };
}
export type Told = 'came' | 'left' | 'honk' | 'rant' | 'charge' | 'over' | 'lost';

/** How fast the cart goes calmly, and in anger. */
export const CALM = 6.5, FURY = 11;
/** Half its width, and its ends in its own frame. */
export const HALF = 0.68, NOSE = 1.27, TAIL = -1.86;
const BASE = 1.66, LOCK = 0.62;
/** Seconds to climb in or out. */
const CLIMB = 1.1;
/** Seconds it waits for a customer who came to it or called it, for one who did not ask, and after a sale. */
const PATIENCE = { called: 100, passing: 45, sold: 22 };
/** Closer than this a cart would be seen turning up out of nowhere. */
const HIDDEN = 40, FAR = 130;

const turnTo = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const dist = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.z - b.z);
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
/** Whether something at `p` would be noticed from the eye. */
export const inView = (p: Spot, eye: Scene['eye']): boolean => { const dx = p.x - eye.x, dz = p.z - eye.z, d = Math.hypot(dx, dz) || 1; return d < 14 || (d < 260 && (dx * eye.fx + dz * eye.fz) / d > 0.62); };

const GIRLS = ['Rosa', 'Kayla', 'Brooke', 'Marisol', 'Jess', 'Tori', 'Annie', 'Dani'], BOYS = ['Tyler', 'Mateo', 'Cody', 'Jamal', 'Finn', 'Diego', 'Ben', 'Nate'];
/** The driver a number stands for: even ones are women and odd ones men, all in the club's colours. */
export function driver(seed: number, colour: number): Look {
  const woman = seed % 2 === 0; let k = seed * 13 + 5, l = lookFor(k); while (l.woman !== woman) l = lookFor(++k); const r = rng(seed * 101 + 3), names = woman ? GIRLS : BOYS;
  return { ...l, name: names[(seed >> 1) % names.length], belly: Math.min(l.belly, 0.25), hair: woman ? ([0xb98e6c, 0x9a7254, 0x836047].includes(l.skin) ? 0x2a2320 : [0xe6cf9e, 0x8a5a38, 0x3b2a20, 0xb39b81][(seed >> 1) % 4]) : l.hair === 0xc8c6c2 || l.hair === 0xf0efec ? 0x3b2a20 : l.hair, glasses: false, bare: true, mane: woman, beard: woman ? 0 : Math.min(l.beard, 0.5), hat: woman || r() < 0.6 ? 'cap' : 'none', hatColour: colour, shirt: 0xf6f3ea, trim: colour, pattern: 3, sleeve: null, trousers: 0xc9b58e, plaid: false, shoes: 0xffffff };
}

/** Somewhere to stop by a customer: off everything that matters, level, and out of the way of the shot. `keep` is what else is parked there. */
export function stopBy(c: Course, goal: Scene['goal'], keep: readonly Spot[]): Spot | null {
  const a = goal.aim ?? 0, ok = (x: number, z: number, room: number) => { for (const [dx, dz] of [[0, 0], [room, 0], [-room, 0], [0, room], [0, -room]]) if (!(politeToll(c, x + dx, z + dz) < 6)) return false; return true; };
  for (let r = 6; r < 75; r += r < 14 ? 1 : 2.5) {
    // A little ahead and to one side is where the customer sees it best. Behind will do.
    for (const off of goal.aim === null ? [0.6, -0.6, 1.4, -1.4, 2.3, -2.3, Math.PI] : [1.15, -1.15, 1.5, -1.5, 2, -2, 2.5]) {
      const x = goal.x + Math.sin(a + off) * r, z = goal.z - Math.cos(a + off) * r;
      if (Math.hypot(x - c.pin.x, z - c.pin.z) < 9 || keep.some((k) => Math.hypot(k.x - x, k.z - z) < 4) || !ok(x, z, 1.2)) continue;
      return { x, z };
    }
  }
  return null;
}

/**
 * One drinks cart going about its business: it turns up, finds a customer, serves, and goes away. It only knows where things are, not how they look.
 * A woman who is hit gets back in and comes for whoever did it. A man who is hit does nothing about it.
 */
export class Trolley {
  mode: Mode = 'away'; x = 0; y = 0; z = 0; yaw = 0; speed = 0; steer = 0; roll = 0;
  /** Who is driving, and whether they have got out. */
  seed: number; out = false;
  /** Seconds since the cart began what it is doing. */
  time = 0;
  /** The seat of whoever she is after, or null for the player whose cart this is. */
  foe: number | null = null; onTell: (t: Told) => void = () => {};
  private called = false; private line: Spot[] = []; private s = 0; private goal: Spot | null = null; private wait = 0; private climb = 0; private tries = 0; private think = 0; private back = 0; private stuck = 0; private honked = 0; private blocked = 0; private hunt = 0; private swung = 0; private turns = 0; private reached = -1;

  constructor(private readonly course: Course, seed: number, private readonly random: () => number) { this.seed = seed; }
  get woman(): boolean { return this.seed % 2 === 0; }
  get here(): boolean { return this.mode !== 'away'; }
  /** Parked with the driver out and ready to sell something. */
  get open(): boolean { return this.mode === 'serving' && this.out && this.time > 0.6; }
  /** Metres still to drive. */
  get left(): number { return this.line.length ? this.rest(this.s) : 0; }

  /** Sends for the cart. `asked` when the customer wants it, rather than it happening by. False when it cannot come just now. */
  send(asked: boolean): boolean {
    if (this.mode === 'cross') return false; this.called ||= asked; if (this.mode === 'coming' || (this.mode === 'serving' && this.time < 1e4)) { this.wait = 0; return true; }
    if (this.mode === 'away') this.speed = 0; this.go('coming'); this.goal = null; this.tries = 0; return true;
  }
  /** Straight off the course, as though it had never been there. */
  clear(): void { this.mode = 'away'; this.line = []; this.out = false; this.speed = 0; this.called = false; this.foe = null; }
  private go(m: Mode): void { this.mode = m; this.time = 0; this.think = 0; this.blocked = 0; this.stuck = 0; this.back = 0; if (m === 'leaving' || m === 'cross') this.called = false; }
  sold(): void { this.called = false; this.wait = PATIENCE.passing - PATIENCE.sold; }

  /** Somebody has hit the driver or the cart. True when that has made an enemy. */
  hit(by: number | null): boolean {
    if (!this.here || !this.woman) return false; const was = this.mode === 'cross'; this.foe = by; if (was) { this.hunt = 0; this.reached = -1; return true; }
    this.go('cross'); this.hunt = 0; this.reached = -1; this.line = []; this.climb = this.out ? CLIMB : 0; this.onTell('rant'); return true;
  }
  /** Whether the cart covers `p`, give or take `pad`. */
  covers(p: Spot, pad: number): boolean { const dx = p.x - this.x, dz = p.z - this.z, f = Math.sin(this.yaw), g = Math.cos(this.yaw), on = dx * f + dz * g, off = Math.abs(dx * g - dz * f); return off < HALF + pad && on < NOSE + pad && on > TAIL - pad; }

  update(dt: number, w: Scene): void {
    if (this.mode === 'away') return; this.time += dt;
    switch (this.mode) {
      case 'coming': this.come(dt, w); break; case 'serving': this.serve(dt, w); break; case 'leaving': this.leave(dt, w); break; case 'cross': this.chase(dt, w); break;
    }
    this.y = this.course.stand(this.x, this.z, this.y);
  }

  // ----------------------------------------------------------------- errands

  private placed = false;
  private come(dt: number, w: Scene): void {
    const { goal } = w; if (this.climb > 0) this.climb -= dt; if (this.out) { this.out = false; this.climb = CLIMB; }
    if (!this.goal) { this.speed = Math.max(0, this.speed - 5 * dt); this.time = 0; if ((this.think -= dt) <= 0) { this.think = 0.12; this.find(w); } return; }
    // A customer who has moved on is worth following, up to a point.
    if (dist(this.goal, goal) > 25) { if (dist(this, goal) > 260) { if (!this.called) { this.go('leaving'); return; } if (inView(this, w.eye)) return; this.placed = false; } this.goal = null; this.tries = 0; return; }
    if (this.climb <= 0) this.drive(dt, CALM, w); const end = this.line[this.line.length - 1];
    if (dist(this, end) < 0.7 || (this.rest(this.s) < 0.6 && this.speed < 0.3) || (dist(this, end) < 3.5 && this.time > 6 && this.speed < 0.1 && this.blocked > 1.5)) { this.go('serving'); this.wait = 0; }
    else if (this.stuck > 9) {
      // If a narrow path or obstacle defeats the last turn, serve from the closest safe stopping point instead of clipping through it.
      this.stuck = 0;
      if (dist(this, goal) < 40 && drivable(this.course, this.x, this.z, 0.75, 2) && !['green', 'tee', 'sand', 'water'].includes(this.course.surface(this.x, this.z))) { this.go('serving'); this.wait = 0; }
      else { this.goal = null; this.placed = false; }
    }
  }
  /** Looks for somewhere to stop and a way there. One try at a time, because a long way round takes some working out. */
  private find(w: Scene): void {
    const { goal } = w, c = this.course, stop = stopBy(c, goal, w.about), k = this.tries++; if (!stop) { if (k > 6) { const asked = this.called; this.clear(); if (asked) this.onTell('lost'); } return; }
    let from: Spot = this; if (!this.placed) {
      const spots: { x: number; z: number; good: number }[] = [], near = k > 5;
      for (let i = 0; i < 40; i++) {
        const a = this.random() * Math.PI * 2, r = near ? 28 + this.random() * 60 : (this.called ? 55 : 85) + this.random() * 55, x = goal.x + Math.sin(a) * r, z = goal.z + Math.cos(a) * r; if (!(politeToll(c, x, z) < 5) || (inView({ x, z }, w.eye) && (near ? k < 14 : r < FAR)) || w.about.some((p) => Math.hypot(p.x - x, p.z - z) < 12)) continue;
        spots.push({ x, z, good: (c.fields.path.bilinear(x, z) > -1 ? 40 : 0) - r * 0.3 + this.random() * 30 });
      }
      const best = spots.sort((p, q) => q.good - p.good)[0]; if (!best) { if (k > 24) this.drop(stop, goal); return; } from = best;
    }
    const line = route(c, from, stop, politeToll, 3.6, 0.8), long = line ? [from, ...line].reduce((n, p, i, l) => (i ? n + dist(l[i - 1], p) : 0), 0) : Infinity;
    if (!line || (k < 12 && long > (this.placed ? 420 : 2.4 * dist(from, stop) + 30))) { if (this.placed && k > 3 && !inView(this, w.eye)) this.placed = false; else if (k > 24) this.drop(stop, goal); return; }
    if (!this.placed) { this.x = from.x; this.z = from.z; this.y = c.height(from.x, from.z); this.yaw = Math.atan2(line[0].x - from.x, line[0].z - from.z); this.speed = CALM; this.placed = true; this.out = false; this.climb = 0; }
    this.take(line, politeToll); this.goal = { x: goal.x, z: goal.z }; this.time = 0;
  }
  /** Nowhere to come from, so it has been there all along. */
  private drop(stop: Spot, goal: Spot): void { this.x = stop.x; this.z = stop.z; this.y = this.course.height(stop.x, stop.z); this.yaw = Math.atan2(goal.x - stop.x, goal.z - stop.z) + 1.2; this.speed = 0; this.placed = true; this.line = [stop]; this.s = 0; this.goal = { x: goal.x, z: goal.z }; this.go('serving'); this.wait = 0; }

  private serve(dt: number, w: Scene): void {
    this.speed = 0; this.steer *= Math.exp(-3 * dt); if (!this.out) { if (this.time > 0.5) { this.out = true; this.time = 0; this.wait = 0; this.onTell('came'); } return; }
    if (this.goal && dist(this.goal, w.goal) > 25 && !w.busy && dist(this, w.goal) > 30) { this.goal = null; if (this.called) { this.go('coming'); this.tries = 0; } else { this.go('leaving'); this.onTell('left'); } return; }
    if (w.busy) { this.called = false; this.wait = Math.min(this.wait, PATIENCE.passing - PATIENCE.sold); return; } this.wait += dt; if (this.wait > (this.called ? PATIENCE.called : PATIENCE.passing)) { this.go('leaving'); this.onTell('left'); }
  }

  private leave(dt: number, w: Scene): void {
    if (this.out) { this.out = false; this.climb = CLIMB; this.line = []; } if ((this.climb -= dt) > 0) return;
    if (!this.line.length || this.goal) {
      this.goal = null; this.speed = Math.max(0, this.speed - 4 * dt); if ((this.think -= dt) > 0) return; this.think = 0.15; const c = this.course;
      for (let i = 0; i < 24; i++) {
        const a = this.random() * Math.PI * 2, r = 90 + this.random() * 70, p = { x: this.x + Math.sin(a) * r, z: this.z + Math.cos(a) * r }; if (!(politeToll(c, p.x, p.z) < 5) || dist(p, w.eye) < dist(this, w.eye) + 30) continue;
        const line = route(c, this, p, politeToll, 3.6, 0.8); if (line) this.take(line, politeToll); break;
      }
    } else { this.drive(dt, CALM, w); if (this.stuck > 9) { this.stuck = 0; this.line = []; } }
    const d = dist(this, w.eye); if (d > 330 || (d > HIDDEN && this.time > 4 && !inView(this, w.eye)) || (this.time > 70 && !inView(this, w.eye)) || this.time > 150) { this.clear(); this.placed = false; }
  }

  // ------------------------------------------------------------------- anger

  private chase(dt: number, w: Scene): void {
    const { foe } = w, c = this.course; this.placed = true; if (this.time < (this.climb ? 1.7 : 0.5)) { this.speed = Math.max(0, this.speed - 9 * dt); return; }
    if (this.out) { this.out = false; return; } if ((this.climb -= dt) > 0) return;
    if (this.swung === 0) { this.swung = 1; this.onTell('charge'); }
    this.hunt += dt * (foe?.fair ? 1 : 0.35); if (!foe || this.hunt > 50 || this.time > 170) { this.calm(); return; }
    // Got them. A moment to make sure, and then off before anybody writes down the number on the cart.
    if (foe.down || (this.reached >= 0 && foe.fair && (this.reached += dt) > 1.6)) { if (foe.down) { this.calm(); return; } this.reached = -1; }
    const d = dist(this, foe), lead = clamp(d / FURY, 0, 1.1) * 0.8, at = { x: foe.x + foe.vx * lead, z: foe.z + foe.vz * lead };
    if ((this.think -= dt) <= 0) {
      const clear = d < 45 && open(c, this, at, wildToll, 9); this.think = clear ? 0.12 : 1.1; if (clear) { this.line = [{ x: this.x, z: this.z }, at, { x: at.x + (at.x - this.x) / (d || 1) * 6, z: at.z + (at.z - this.z) / (d || 1) * 6 }]; this.s = 0; }
      else { const l = route(c, this, at, wildToll, 9); if (l) this.take(l, wildToll); else { this.line = [{ x: this.x, z: this.z }, at]; this.s = 0; } }
    }
    // Nobody is run over while they are watching their ball. She waits, and leans on the horn.
    const hold = !foe.fair && d < 16; if (hold) { this.speed = Math.max(0, this.speed - 8 * dt); this.move(dt); } else this.drive(dt, FURY, w);
    if ((this.honked -= dt) < 0) { this.honked = 2.2 + this.random() * 2; this.onTell('honk'); }
  }
  /** What the owner's game thinks: she has driven into them. */
  met(): void { if (this.reached < 0) this.reached = 0; }
  /** It is over, one way or the other. The next driver to come round is somebody else. */
  private calm(): void { this.go('leaving'); this.line = []; this.swung = 0; this.foe = null; this.onTell('over'); }
  /** Changes the driver, while nobody is looking. */
  relieve(): void { if (this.mode === 'away') { this.seed++; this.swung = 0; } }

  // ----------------------------------------------------------------- driving

  /** Takes up a new line, with its corners rounded wherever there is room for that. */
  private take(line: readonly Spot[], cost: typeof politeToll): void {
    const all: Spot[] = [{ x: this.x, z: this.z }, ...line], out: Spot[] = [all[0]];
    for (let i = 1; i < all.length - 1; i++) {
      const a = all[i - 1], b = all[i], c = all[i + 1], r = Math.min(4.5, dist(a, b) * 0.45, dist(b, c) * 0.45), p = { x: b.x + ((a.x - b.x) / (dist(a, b) || 1)) * r, z: b.z + ((a.z - b.z) / (dist(a, b) || 1)) * r }, q = { x: b.x + ((c.x - b.x) / (dist(b, c) || 1)) * r, z: b.z + ((c.z - b.z) / (dist(b, c) || 1)) * r }, m = { x: (p.x + q.x) / 4 + b.x / 2, z: (p.z + q.z) / 4 + b.z / 2 };
      if (cost(this.course, m.x, m.z) < Infinity && cost(this.course, (p.x + m.x) / 2, (p.z + m.z) / 2) < Infinity && cost(this.course, (q.x + m.x) / 2, (q.z + m.z) / 2) < Infinity) out.push(p, m, q); else out.push(b);
    }
    if (all.length > 1) out.push(all[all.length - 1]); this.line = out; this.s = 0;
  }
  /** The point this far along the line. */
  private on(s: number): Spot { let left = s; const l = this.line; for (let i = 1; i < l.length; i++) { const d = dist(l[i - 1], l[i]); if (left <= d) { const k = d ? left / d : 0; return { x: l[i - 1].x + (l[i].x - l[i - 1].x) * k, z: l[i - 1].z + (l[i].z - l[i - 1].z) * k }; } left -= d; } return l[l.length - 1]; }
  private rest(s: number): number { let n = 0; for (let i = 1; i < this.line.length; i++) n += dist(this.line[i - 1], this.line[i]); return Math.max(0, n - s); }

  /** Steers along the line, slowing for bends, for its end and for anybody in the way. */
  /** Seconds spent waiting for a gap in the traffic before crossing a road. */
  private kerb = 0;
  private drive(dt: number, top: number, w: Scene): void {
    if (!this.line.length) return; const mad = this.mode === 'cross', long = this.rest(0), look = (mad ? 2.6 : 2) + 0.34 * Math.abs(this.speed);
    while (this.s < long && dist(this.on(this.s), this) < look) this.s += 0.25; const to = this.on(Math.min(this.s, long)), left = Math.max(this.rest(this.s), 0) + dist(to, this), off = turnTo(this.yaw, Math.atan2(to.x - this.x, to.z - this.z));
    // Too close to turn into somebody: back off, bringing the nose round, and have another go.
    if (mad && w.foe && this.back <= 0 && this.reached < 0 && Math.abs(off) > 0.55 && dist(this, w.foe) < 11 && this.turns < 3) { this.back = 1.5; this.turns++; } else if (Math.abs(off) < 0.3 || this.back > 0) this.turns = Math.max(0, this.turns - dt * 0.4);
    if (this.back > 0) { this.back -= dt; this.steer += clamp(-Math.sign(off) * LOCK - this.steer, -3 * dt, 3 * dt); this.speed += clamp((mad ? -4 : -2.2) - this.speed, (mad ? -12 : -7) * dt, 7 * dt); this.move(dt); return; }
    const lock = LOCK * Math.min(1, 6.5 / Math.max(6.5, Math.abs(this.speed))) ** 1.6, want = clamp(Math.atan2(2 * BASE * Math.sin(off), dist(to, this)), -lock, lock); this.steer += clamp((Math.abs(off) > 1.5 ? Math.sign(off) * lock : want) - this.steer, -3.2 * dt, 3.2 * dt);
    const f = { x: Math.sin(this.yaw), z: Math.cos(this.yaw) }, inWay = !mad && w.about.some((p) => { const dx = p.x - this.x, dz = p.z - this.z, on = dx * f.x + dz * f.z; return on > 0 && on < 2.6 + this.speed * 0.9 && Math.abs(dx * f.z - dz * f.x) < 1.5; });
    let v = Math.min(top * (1 - 0.6 * Math.min(1, Math.abs(this.steer) / LOCK)), mad ? top : Math.sqrt(2 * 2 * Math.max(0, left - 0.35))); if (mad && Math.abs(off) > 1) v = Math.min(v, 4.5);
    if (inWay && this.blocked < 5) { v = 0; this.blocked += dt; if (this.blocked > 2.2 && (this.honked -= dt) < 0) { this.honked = 4; this.onTell('honk'); } } else if (!inWay) this.blocked = Math.max(0, this.blocked - dt);
    const ahead = 2.4 + this.speed * 0.45; const held = !mad && this.kerb >= 0 && !!this.course.roads?.traffic.wait(this, this.x + f.x * ahead, this.z + f.z * ahead); this.kerb = Traffic.patience(this.kerb, held, dt); if (held) v = 0;
    this.speed += clamp(v - this.speed, -7 * dt, (mad ? 5 : 2.6) * dt); this.move(dt);
  }
  private move(dt: number): void {
    const nx = this.x + Math.sin(this.yaw) * this.speed * dt, nz = this.z + Math.cos(this.yaw) * this.speed * dt, c = this.course, was = drivable(c, this.x, this.z, 0.75, 2);
    // Never drive through a solid obstacle to escape an awkward turn. come() already replans after repeated stalls.
    if (was && this.speed && !drivable(c, nx, nz, 0.75, 2)) { this.back = this.back > 0 ? 0 : 1.1; this.speed = 0; this.stuck += 1.6; return; }
    this.x = nx; this.z = nz; this.yaw += ((this.speed * dt) / BASE) * Math.tan(this.steer); this.roll += (this.speed * dt) / 0.23; if (this.back <= 0 && this.speed > 2) this.stuck = Math.max(0, this.stuck - dt * 0.4);
  }
}
