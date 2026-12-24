import type { Course } from '../course/course';
import { drivable, open, route, wildToll, type Spot } from './way';

/** A house on a course whose owner has had enough of golf balls. Nobody real: the yard is on the map, whoever lives there is made up. */
export interface Yard {
  /** The only hole on which anybody minds. */
  hole: number;
  /** The plot, as corners. A ball that comes down inside it is one too many. */
  plot: readonly (readonly [number, number])[];
  /** Where the car is parked, and the way out past the house and onto the course. */
  out: readonly (readonly [number, number])[];
  /** From where the player watches it come. */
  eye: readonly [number, number];
}
export const YARDS: Readonly<Record<string, Yard>> = {
  'bailey-ranch': { hole: 2, plot: [[228, -350.5], [290.5, -350.5], [290.5, -359], [261, -376], [247, -376], [228, -372]], out: [[244.5, -380], [251.5, -379.2], [258.5, -377.6], [264.4, -375.2], [270, -372.2], [276.5, -369.2], [284, -366], [292, -363], [301, -360]], eye: [281.5, -359.5] },
};
/** Whether a spot is on the plot. */
export function trespass(y: Yard, x: number, z: number): boolean {
  let inside = false; const p = y.plot; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > z !== p[j][1] > z && x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) inside = !inside; return inside;
}

/** What the car is up to: `out` is on its way through the garden, `chase` on the course after the golfer, `done` the moment after, `home` on the way back. */
export type Mode = 'parked' | 'out' | 'chase' | 'done' | 'home';
export type Told = 'start' | 'fence' | 'honk' | 'charge' | 'home';
/** Whoever hit the ball: how they are moving, and whether it would be fair to run them over now. */
export interface Foe extends Spot { vx: number; vz: number; fair: boolean }

/** Half its width, and its ends in its own frame. */
const HALF = 0.92, NOSE = 2.41, TAIL = -2.41, BASE = 2.745, LOCK = 0.62, TYRE = 0.362, ROOM = 0.95;
/** Metres a second through the garden, at somebody, and going home. */
export const GARDEN = 9, RAGE = 19, CALM = 11;
/** Seconds of shouting before the engine starts. */
const FUSE = 1.1;

const dist = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.z - b.z);
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const cross = (ax: number, az: number, bx: number, bz: number): number => ax * bz - az * bx;

/** The homeowner's car: where it is and where it wants to be. It draws nothing. */
export class Neighbour {
  mode: Mode = 'parked'; x = 0; y = 0; z = 0; yaw = 0; speed = 0; steer = 0; roll = 0;
  /** Seconds since it began what it is doing. */
  time = 0; onTell: (t: Told, at: Spot) => void = () => {};
  private readonly out: Spot[]; private line: Spot[] = []; private s = 0; private think = 0; private back = 0; private honked = 0; private stuck = 0; private through = 0;

  constructor(private readonly course: Course, readonly yard: Yard, private readonly random: () => number = Math.random) { this.out = yard.out.map(([x, z]) => ({ x, z })); this.park(); }
  get hunting(): boolean { return this.mode === 'out' || this.mode === 'chase'; }

  /** Back in the drive, as if nothing had happened. */
  park(): void { const [a, b] = this.out; this.go('parked'); this.x = a.x; this.z = a.z; this.y = this.course.height(a.x, a.z); this.yaw = Math.atan2(b.x - a.x, b.z - a.z); this.speed = this.steer = 0; this.line = []; }
  private go(m: Mode): void { this.mode = m; this.time = 0; this.think = 0; this.back = 0; this.stuck = 0; this.through = 0; }
  /** Somebody has put a ball in the yard. */
  anger(): void { this.park(); this.go('out'); this.take(this.out); }
  /** The bumper has found them, and takes most of the speed out of the car, more of it when they were in a cart. */
  met(cart = false): void { this.go('done'); this.speed = Math.min(this.speed, cart ? 4.5 : 8.5); }
  /** Whether the car covers `p`, give or take `pad`. */
  covers(p: Spot, pad: number): boolean { const dx = p.x - this.x, dz = p.z - this.z, f = Math.sin(this.yaw), g = Math.cos(this.yaw), on = dx * f + dz * g, off = Math.abs(dx * g - dz * f); return off < HALF + pad && on < NOSE + pad && on > TAIL - pad; }
  /** Moves something of radius `r` out of the car: up onto the bonnet, ahead of the bumper or off to the side, whichever is nearest. What is flat on the grass goes underneath. */
  shove(q: { x: number; y: number; z: number }, r: number): void {
    const dx = q.x - this.x, dz = q.z - this.z, f = Math.sin(this.yaw), g = Math.cos(this.yaw), on = dx * f + dz * g, off = dx * g - dz * f, h = q.y - this.y, top = on > 1.05 ? 1.0 : on > 0.2 ? 1.0 + (1.05 - on) * 0.72 : on > -1.8 ? 1.62 : 1.1;
    const up = top + r - h, fore = NOSE + r - on, side = HALF + r - Math.abs(off); if (h < 0.28 || up <= 0 || fore <= 0 || side <= 0 || on < TAIL - r) return;
    if (up < fore && up < side) q.y += up; else if (fore < side) { q.x += f * fore; q.z += g * fore; } else { const s = Math.sign(off) * side; q.x += g * s; q.z -= f * s; }
  }
  /** Solid circles for whoever walks or drives into it. */
  get rounds(): { x: number; z: number; r: number }[] { const f = Math.sin(this.yaw), g = Math.cos(this.yaw); return [1.5, 0.5, -0.5, -1.5].map((d) => ({ x: this.x + f * d, z: this.z + g * d, r: 0.95 })); }

  update(dt: number, foe: Foe): void {
    if (this.mode === 'parked') return; this.time += dt;
    switch (this.mode) {
      case 'out': {
        if (this.time < FUSE) return; if (this.time - dt < FUSE) this.onTell('start', this);
        const was = { x: this.x, z: this.z }; this.drive(dt, GARDEN); this.smash(was);
        if (dist(this, this.out[this.out.length - 1]) < 5) { this.go('chase'); this.onTell('charge', this); } break;
      }
      case 'chase': this.chase(dt, foe); break;
      case 'done': this.steer *= Math.exp(-4 * dt); this.speed = Math.max(0, this.speed - (this.time < 0.4 ? 2 : 8) * dt); this.move(dt); if (this.time > 3.4) { this.go('home'); this.line = []; this.onTell('home', this); } break;
      case 'home': this.home(dt); break;
    }
    this.y = this.course.stand(this.x, this.z, this.y);
  }
  /** Tells of a garden fence that the car has just gone through. */
  private smash(was: Spot): void {
    const nose = (p: Spot): Spot => ({ x: p.x + Math.sin(this.yaw) * NOSE, z: p.z + Math.cos(this.yaw) * NOSE }), a = nose(was), b = nose(this), ex = b.x - a.x, ez = b.z - a.z;
    for (const [px, pz, qx, qz] of this.course.data.fences ?? []) {
      const fx = qx - px, fz = qz - pz, k = cross(ex, ez, fx, fz); if (!k) continue; const t = cross(px - a.x, pz - a.z, fx, fz) / k, u = cross(px - a.x, pz - a.z, ex, ez) / k, wide = 1.2 / Math.hypot(fx, fz);
      if (t >= 0 && t < 1 && u > -wide && u < 1 + wide) this.onTell('fence', b);
    }
  }

  private chase(dt: number, foe: Foe): void {
    const c = this.course, d = dist(this, foe), lead = clamp(d / RAGE, 0, 1.2) * 0.85, at = { x: foe.x + foe.vx * lead, z: foe.z + foe.vz * lead };
    if ((this.think -= dt) <= 0) {
      const clear = d < 90 && open(c, this, at, wildToll, 9); this.think = clear ? 0.1 : 1.2; const on = (d2: number): Spot => ({ x: at.x + ((at.x - this.x) / (d || 1)) * d2, z: at.z + ((at.z - this.z) / (d || 1)) * d2 });
      if (clear) this.take([at, on(8)], false); else { const l = route(c, this, at, wildToll, 9); this.take(l ?? [at, on(8)], !!l); if (!l) this.through = 1.5; }
    }
    // Nobody is run over with a menu up or a ball in the air. The car stops short and leans on the horn.
    if (!foe.fair && d < 22) { this.speed = Math.max(0, this.speed - 12 * dt); this.move(dt); } else this.drive(dt, RAGE + (this.time > 45 ? 4 : 0), foe);
    if ((this.honked -= dt) < 0) { this.honked = 1.6 + this.random() * 2; if (d < 120) this.onTell('honk', this); }
  }
  private home(dt: number): void {
    const gate = this.out[this.out.length - 1]; if (!this.line.length) { const l = route(this.course, this, gate, wildToll, 9) ?? [gate]; this.take([...l, ...[...this.out].reverse().slice(1)]); }
    this.drive(dt, CALM); if (dist(this, this.out[0]) < 4 || this.time > 90) this.park();
  }

  // ----------------------------------------------------------------- driving

  /** Takes up a new line, with its corners rounded. */
  private take(line: readonly Spot[], round = true): void {
    const all = [{ x: this.x, z: this.z }, ...line], out = [all[0]];
    for (let i = 1; i < all.length - 1; i++) {
      const [a, b, c] = [all[i - 1], all[i], all[i + 1]], la = dist(a, b) || 1, lc = dist(b, c) || 1, r = round ? Math.min(4, la * 0.4, lc * 0.4) : 0; if (r < 0.3) { out.push(b); continue; }
      const p = { x: b.x + ((a.x - b.x) / la) * r, z: b.z + ((a.z - b.z) / la) * r }, q = { x: b.x + ((c.x - b.x) / lc) * r, z: b.z + ((c.z - b.z) / lc) * r }; out.push(p, { x: (p.x + q.x) / 4 + b.x / 2, z: (p.z + q.z) / 4 + b.z / 2 }, q);
    }
    out.push(all[all.length - 1]); this.line = out; this.s = 0;
  }
  private on(s: number): Spot { let left = s; const l = this.line; for (let i = 1; i < l.length; i++) { const d = dist(l[i - 1], l[i]); if (left <= d) { const k = d ? left / d : 0; return { x: l[i - 1].x + (l[i].x - l[i - 1].x) * k, z: l[i - 1].z + (l[i].z - l[i - 1].z) * k }; } left -= d; } return l[l.length - 1]; }
  private get long(): number { let n = 0; for (let i = 1; i < this.line.length; i++) n += dist(this.line[i - 1], this.line[i]); return n; }
  private aim(to: Spot): number { const a = Math.atan2(to.x - this.x, to.z - this.z) - this.yaw; return Math.atan2(Math.sin(a), Math.cos(a)); }

  /** Steers along the line, slowing for bends. Too close to turn into `foe`, it backs off and lines up again. */
  private drive(dt: number, top: number, foe: Foe | null = null): void {
    if (!this.line.length) return; const long = this.long, look = 3 + 0.38 * Math.abs(this.speed); while (this.s < long && dist(this.on(this.s), this) < look) this.s += 0.3;
    const to = this.on(Math.min(this.s, long)), off = this.aim(to);
    if (foe && this.back <= 0 && dist(this, foe) < 13 && Math.abs(this.aim(foe)) > 0.6 && this.speed < 9) this.back = 1.3;
    if (this.back > 0) { this.back -= dt; this.steer += clamp(-Math.sign(off) * LOCK - this.steer, -4 * dt, 4 * dt); this.speed += clamp(-6 - this.speed, -14 * dt, 10 * dt); this.move(dt); return; }
    // How sharply it can turn falls off with speed, so it is quick in a straight line and clumsy in a corner.
    const lock = LOCK * Math.min(1, (6 / Math.max(6, Math.abs(this.speed))) ** 1.5), want = Math.atan2(2 * BASE * Math.sin(off), Math.max(1, dist(to, this))); this.steer += clamp(clamp(Math.abs(off) > 1.5 ? Math.sign(off) * lock : want, -lock, lock) - this.steer, -3 * dt, 3 * dt);
    const ahead = this.aim(this.on(Math.min(this.s + this.speed * 0.9, long))), v = top * clamp(1.15 - Math.max(Math.abs(off), Math.abs(ahead) * 0.8) * 0.95, 0.3, 1);
    this.speed += clamp(v - this.speed, -11 * dt, 6.5 * dt); this.move(dt);
  }
  private move(dt: number): void {
    const nx = this.x + Math.sin(this.yaw) * this.speed * dt, nz = this.z + Math.cos(this.yaw) * this.speed * dt, c = this.course, wild = this.mode === 'chase' || this.mode === 'done'; this.through -= dt;
    // Trees, ponds and houses stop it on the course. Wedged for too long, it finds a way.
    if (wild && this.speed && this.through <= 0 && drivable(c, this.x, this.z, ROOM, 2) && !drivable(c, nx, nz, ROOM, 2)) { this.back = this.back > 0 ? 0 : 1; this.speed = 0; if (++this.stuck > 4) { this.stuck = 0; this.through = 1.5; } return; }
    this.x = nx; this.z = nz; this.yaw += ((this.speed * dt) / BASE) * Math.tan(this.steer); this.roll += (this.speed * dt) / TYRE; if (this.speed > 6) this.stuck = Math.max(0, this.stuck - dt * 0.5);
  }
}

type Said = { title: string; body: string };
const pick = <T>(l: readonly T[]): T => l[Math.floor(Math.random() * l.length)];
export const IRATE = (): Said => ({ title: 'That was somebody’s yard', body: pick(['“That went in my POOL! Turn off the grill! Get my KEYS!”', '“AGAIN?! That is IT! Where are my KEYS?!”', '“I JUST replaced that window! Honey, start the Outback!”', '“Eleven years! ELEVEN YEARS of this! Get the keys!”', '“You want to play THROUGH? I’ll show you playing through!”']) });
export const LOOSE = (): Said => ({ title: 'There is a car on the course', body: pick(['The homeowner has brought the Outback. All-wheel drive. Run.', 'The homeowner is not here to give the ball back. Run.', 'It is blue, it is a Subaru and it is coming for you.']) });
export const CAR = 'a blue Subaru Outback';
export const GOT = (): string => pick(['The homeowner has made their point.', 'The homeowner did not even brake.', 'The homeowner says the ball is theirs now.', 'That is what symmetrical all-wheel drive is for.']);
