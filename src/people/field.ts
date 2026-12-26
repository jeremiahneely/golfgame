import type { Course } from '../course/course';
import { Traffic } from '../course/roads';
import type { Hole } from '../course/hole';
import { rangeLine } from '../course/practice';
import { BALL_RADIUS } from '../physics/types';
import { FALL, JOG, RISE, WALK, isStroke, type Act, type Stroke } from './acts';
import { CAST, HECKLER, REGULARS, type Look } from './look';
import type { Cue } from './heckler';
import type { Short } from '../actors/finesse';
import { walkable, way, type Spot } from './way';

/** Where and how the player is, as far as the others care. */
export interface You {
  x: number; y: number; z: number;
  /** The hole being played, or null when the player is not playing one. */
  hole: number | null;
  /** True while a ball could hit the player and they could do something about it. */
  open: boolean;
  /** Standing over a ball there, aiming along `aim` radians. */
  aiming: { x: number; z: number; aim: number } | null;
  /** The cart, when the player is driving it. */
  cart: { x: number; z: number; vx: number; vz: number } | null;
}
export type News =
  | { kind: 'yell'; by: Person; cue: Cue }
  | { kind: 'fore' | 'hey' | 'ow' | 'step'; by: Person } | { kind: 'swing'; by: Person; stroke: Stroke } | { kind: 'cup'; at: Spot } | { kind: 'land'; at: Spot }
  /** A ball has hit the player, or the roof of the cart they are in. */
  | { kind: 'struck'; by: Person; vx: number; vz: number; speed: number; meant: boolean };
/** Where somebody stands to play a ball, from the golfer's own setup. */
export type Stance = (stroke: Stroke, ball: { x: number; y: number; z: number }, heading: number) => { x: number; z: number; yaw: number };

/** Metres a scratch man gets out of a driver and a long iron. */
const DRIVE = 218, IRON = 168;
const HOLED = 0.06, turnTo = (a: number, b: number): number => Math.atan2(Math.sin(b - a), Math.cos(b - a)), gap = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.z - b.z);
/** How far `p` is along a line that leaves `o` on `heading`, and how far to its right. */
const along = (o: Spot, heading: number, p: Spot): [number, number] => { const s = Math.sin(heading), c = -Math.cos(heading), dx = p.x - o.x, dz = p.z - o.z; return [dx * s + dz * c, dx * -c + dz * s]; };
const headingTo = (a: Spot, b: Spot): number => Math.atan2(b.x - a.x, a.z - b.z);

export class Person {
  x = 0; y = 0; z = 0; yaw = 0; speed = 0;
  act: Act = 'stand'; t = 0;
  /** Where their ball lies, and whether it is on its way there. */
  ball: Spot | null = null; flying = false; strokes = 0; done = false;
  path: Spot[] = []; pace = WALK; face: number | null = null; wait = 0; stuck = 0;
  /** The stroke being played. `to` is where the ball will come down and `rest` where it will stop. */
  stroke: { kind: Stroke; ball: { x: number; y: number; z: number }; heading: number; hit: number; end: number; shot: Omit<Shot, 'x' | 'y' | 'z' | 't' | 'by'> } | null = null;
  /** How hard a friend was thrown when they fell. */
  thrown: [number, number, number] | null = null;
  /** Seconds spent waiting at the side of a road. */
  kerb = 0;
  /** Which club a friend is really using, for `stroke`. */
  exact: { id: string; loft: number; length: number; short?: Short } | null = null;
  /** How drunk a friend is, from 0 to 1, and what they are having, by id. */
  tipsy = 0; item = '';
  /** Something that has got in the way of the game. */
  over: { what: 'fall' | 'lie' | 'rise' | 'rant' | 'duck' | 'wave' | 'dodge'; t: number; until: number; dx: number; dz: number } | null = null;
  /** The bay or green they are practising at. */
  spot: { x: number; z: number; heading: number } | null = null; green: Hole | null = null;
  /** Seconds before a ball is sent back at whoever hit into them. */
  revenge = -1;
  readonly look: Look;
  constructor(readonly who: number, readonly group: Group, name?: string) { this.look = name ? { ...CAST[who], name } : CAST[who]; }
  get power(): number { return (this.look.woman ? 0.78 : 0.96) - 0.12 * this.look.belly; }
}
export class Group {
  readonly people: Person[] = [];
  /** `friends` are real people, whose own games decide what they do. */
  phase: 'walk' | 'tee' | 'play' | 'practice' | 'friends' | 'heckle' = 'walk';
  turn = 0; putting: Person | null = null; wait = 0;
  /** From 0, furious, to 1. */
  mood = 1;
  /** Seconds spent waiting for the player, and how many they can stand. */
  held = 0; patience = 80;
  /** Seconds since they stood aside to let the player through, or null. */
  aside: number | null = null; asked = -99;
  constructor(readonly course: Course, public at: number) {}
  get hole(): Hole { return this.course.holes[this.at % this.course.holes.length]; }
}
/** A ball in the air or rolling: an arc to `to`, then along the ground to `rest`. */
export interface Shot { x: number; y: number; z: number; from: { x: number; y: number; z: number }; to: Spot; rest: Spot; air: number; high: number; roll: number; t: number; by: Person; holed: boolean; meant: boolean; spare: boolean }

/** Everybody else on the course: who they are, how their holes are going and what they think of the player. It draws nothing. */
export class Field {
  groups: Group[] = []; readonly shots: Shot[] = [];
  onNews: (n: News) => void = () => {};
  private now = 0;

  constructor(private readonly course: Course, private readonly stance: Stance, private readonly contact: (s: Stroke) => [hit: number, end: number], private readonly random: () => number = Math.random) {}

  get people(): Person[] { return this.groups.flatMap((g) => g.people); }
  clear(): void { this.groups = []; this.shots.length = 0; this.haunt = null; }
  /** Has the course to itself but for the friends in the group that comes back, which starts empty. */
  befriend(): Group { this.clear(); const g = new Group(this.course, 0); g.phase = 'friends'; this.groups.push(g); return g; }

  // --------------------------------------------------------------- who is out

  /** Fills the course around the hole the player starts on, or only the practice ground. `most` is how many people the device can take. */
  populate(hole: number | null, most: number, keep = false): void {
    const stay = keep ? this.groups.filter((g) => g.phase === 'practice') : [], known = new Set(stay.flatMap((g) => g.people.map((p) => p.who)));
    this.clear(); this.groups.push(...stay); const n = this.course.holes.length, free = Array.from({ length: REGULARS }, (_, i) => i).filter((i) => !known.has(i)).sort(() => this.random() - 0.5); let left = Math.min(most, REGULARS);
    if (!stay.length) this.practise(free, Math.min(left, hole === null ? 6 : most < 10 ? 2 : 4)); left -= this.people.length; if (hole === null) return;
    const here = this.course.holes.findIndex((h) => h.number === hole), taken = new Set<number>();
    for (const [step, how] of [[0, 0.5 + 0.35 * this.random()], [-1, 0.72 + 0.24 * this.random()], [1, 0.7 * this.random()], [-2, 0.6], [2, 0.6 * this.random()], [4, 0.4], [-4, 0.5], [6, 0.3], [-6, 0.6]] as const) {
      if (left < 2) break; const at = (((here + step) % n) + n) % n; if (taken.has(at) || (step === 0 && this.random() < 0.2)) continue; taken.add(at);
      const size = Math.min(left, 2 + Math.floor(this.random() * 2.6)); this.seat(at, size, how, free); left -= size;
    }
  }
  /** Four people in the same shirt would look like a team, so nobody wears what a partner has on. */
  private enlist(g: Group, free: number[]): Person { let i = free.findIndex((w) => !g.people.some((p) => p.look.shirt === CAST[w].shirt || p.look.name === CAST[w].name)); if (i < 0) i = 0; const p = new Person(free.splice(i, 1)[0], g); g.people.push(p); return p; }
  /** Puts a group part of the way along a hole. */
  private seat(at: number, size: number, how: number, free: number[]): void {
    const g = new Group(this.course, at), h = g.hole, tee = h.tee('middle'), long = h.left(tee); g.patience = 110 + 80 * this.random(); g.mood = 0.55 + 0.45 * this.random(); this.groups.push(g);
    for (let i = 0; i < size; i++) {
      const p = this.enlist(g, free);
      if (how < 0.15) { const w = this.waiting(h, i); this.put(p, w); continue; }
      g.phase = 'play'; const line = h.toward(tee, long * Math.min(0.97, how + 0.06 * this.random())), b = this.fair({ x: line.x + (this.random() - 0.5) * 24, z: line.z + (this.random() - 0.5) * 24 }, h, tee); p.ball = b; p.strokes = how > 0.75 ? 2 : 1;
      this.put(p, this.dryNear({ x: b.x + (this.random() - 0.5) * 8, z: b.z + (this.random() - 0.5) * 8 }));
    }
  }
  private put(p: Person, s: Spot): void { p.x = s.x; p.z = s.z; p.y = this.course.stand(s.x, s.z, Infinity); p.yaw = this.random() * 6.28; p.t = this.random() * 3; }
  private practise(free: number[], most: number): void {
    const c = this.course, l = rangeLine(c), g = new Group(c, 0); g.phase = 'practice'; g.patience = Infinity;
    if (l) {
      // The player has the middle bay.
      const bays = [1, -1, 2, -2, 3, -3].filter((k) => Math.abs(k * 4) < l.width / 2 - 1).sort(() => this.random() - 0.5).slice(0, Math.max(1, most - 2)), heading = Math.atan2(l.fx, -l.fz);
      for (const k of bays) { const p = this.enlist(g, free); p.spot = { x: l.x - l.fz * 4 * k, z: l.z + l.fx * 4 * k, heading }; p.ball = p.spot; const s = this.stanceAt('iron', p.ball, heading); this.put(p, s); p.yaw = s.yaw; p.wait = -this.random() * 6; }
    }
    const green = c.areas.find((a) => a.kind === 'putting'); if (green) for (let i = 0; i < 2 && g.people.length < most; i++) { const p = this.enlist(g, free); p.green = green.holes[i % green.holes.length]; this.newPutt(p); this.put(p, p.ball!); }
    if (g.people.length) this.groups.push(g);
  }
  private newPutt(p: Person): void {
    const h = p.green!, pin = this.practicePin(p); p.strokes = 0;
    for (let k = 0; k < 40; k++) { const a = this.random() * 6.28, r = 2 + this.random() * 7, b = { x: pin.x + Math.cos(a) * r, z: pin.z + Math.sin(a) * r }; if (this.course.fields.green.bilinear(b.x, b.z) > 0.6) { p.ball = b; return; } } p.ball = { x: h.centre.x, z: h.centre.z };
  }
  private practicePin(p: Person): Spot { const pins = p.green!.pins; return pins[p.who % pins.length]; }

  // ---------------------------------------------------------------- the heckler

  /** The one person who is not here to play: when he next shouts, and whether he is on his way off. */
  private haunt: { p: Person; yell: number; path: number; met: boolean; aimed: boolean; shot: boolean; leaving: boolean } | null = null;
  /** Brings him out beside the tee at `tee`, for a hole that is played toward `heading`. */
  heckle(tee: Spot, heading: number): Person {
    this.unheckle(); const g = new Group(this.course, Math.max(0, this.course.holes.indexOf(this.course.hole))), p = new Person(HECKLER, g); g.phase = 'heckle'; g.patience = Infinity; g.people.push(p); this.groups.push(g);
    const s = Math.sin(heading), c = -Math.cos(heading); this.put(p, this.dryNear({ x: tee.x + s * 12 - c * 9, z: tee.z + c * 12 + s * 9 }));
    this.haunt = { p, yell: 5.5, path: 0, met: false, aimed: false, shot: false, leaving: false }; return p;
  }
  get haunted(): boolean { return !!this.haunt; }
  /** Sends him off, with a parting word. */
  dismiss(): void {
    const h = this.haunt; if (!h || h.leaving) return; h.leaving = true; h.path = 0; this.onNews({ kind: 'yell', by: h.p, cue: 'leave' });
  }
  private unheckle(): void { this.groups = this.groups.filter((g) => g.phase !== 'heckle'); this.haunt = null; }
  /** He keeps close, stands where he can be seen but not in the way, and has something to say. */
  private pester(dt: number, you: You): void {
    const h = this.haunt; if (!h) return; const p = h.p, a = you.aiming, d = gap(p, you); h.yell -= dt; h.path -= dt;
    // A shot just hit is worth remarking on almost at once.
    if (h.aimed && !a && !you.cart) { h.shot = true; h.yell = Math.min(h.yell, 0.8); }
    if (a || you.cart) h.shot = false; h.aimed = !!a;
    if (p.over || p.stroke) return;
    if (h.leaving) {
      if (d > 70) { this.unheckle(); return; }
      if (h.path <= 0) { h.path = 1; const k = (d || 1); this.go(p, this.dryNear({ x: p.x + ((p.x - you.x) / k) * 15, z: p.z + ((p.z - you.z) / k) * 15 }), JOG); } return;
    }
    // Left far behind, as by a skipped walk, he simply turns up again.
    if (d > 90) { const t = this.course.hole.tee('middle'), k = gap(you, t) || 1; this.put(p, this.dryNear({ x: you.x + ((t.x - you.x) / k) * 18 + 6, z: you.z + ((t.z - you.z) / k) * 18 })); p.path = []; }
    let to: Spot | null = null;
    if (a) {
      // Up the line and off to the side away from the golfer, where the camera cannot miss him.
      const [, off] = along(a, a.aim, you), s = Math.sin(a.aim), c = -Math.cos(a.aim), at = (side: number) => ({ x: a.x + s * 11 - c * side * 2.8, z: a.z + c * 11 + s * side * 2.8 }), side = off >= 0 ? -1 : 1;
      to = walkable(this.course, at(side).x, at(side).z) ? at(side) : this.dryNear(at(-side));
    } else if (d > 5.5) to = { x: you.x + ((p.x - you.x) / d) * 3.5, z: you.z + ((p.z - you.z) / d) * 3.5 };
    if (to && h.path <= 0 && gap(p, to) > 1) { h.path = 1; this.go(p, to, gap(p, to) > 4 ? JOG : WALK); }
    if (!p.path.length) p.face = Math.atan2(you.x - p.x, you.z - p.z);
    if (h.yell > 0 || d > 45) return;
    const cue: Cue = !h.met ? 'arrive' : you.cart ? 'cart' : h.shot ? 'shot' : a && this.random() < 0.4 ? 'aim' : 'idle';
    h.met = true; h.shot = false; h.yell = 7 + 4 * this.random(); if (!p.path.length) this.act(p, 'rant', 2.8); this.onNews({ kind: 'yell', by: p, cue });
  }

  // ------------------------------------------------------------ odds and ends

  private stanceAt(kind: Stroke, b: Spot, heading: number): { x: number; z: number; yaw: number } { return this.stance(kind, { x: b.x, y: this.course.height(b.x, b.z) + BALL_RADIUS, z: b.z }, heading); }
  private pin(h: Hole): Spot { return this.course.hole === h ? this.course.pin : h.pins[1] ?? h.pins[0]; }
  private dryNear(s: Spot): Spot { for (let r = 0; r < 60; r += 2) for (let a = 0; a < 12; a++) { const x = s.x + Math.cos(a * 0.5236) * r, z = s.z + Math.sin(a * 0.5236) * r; if (walkable(this.course, x, z)) return { x, z }; if (!r) break; } return s; }
  /** Where a group stands while the tee is busy: behind it and off to the side. */
  private waiting(h: Hole, i: number): Spot { const t = h.tee('middle'), a = h.heading(t), s = Math.sin(a), c = -Math.cos(a), back = 9 + (i % 2) * 1.8, out = 5 + i * 1.6; return this.dryNear({ x: t.x - s * back - c * out, z: t.z - c * back + s * out }); }
  /** A place for a ball that somebody could play from, coming in toward the middle of the hole if need be. */
  private fair(s: Spot, h: Hole, from: Spot): Spot {
    const c = this.course, mid = h.toward(from, gap(from, s));
    for (let k = 0; k <= 12; k++) { const x = s.x + (mid.x - s.x) * (k / 12) + (k ? (this.random() - 0.5) * 6 : 0), z = s.z + (mid.z - s.z) * (k / 12) + (k ? (this.random() - 0.5) * 6 : 0); if (!c.outOfBounds(x, z) && c.fields.water.bilinear(x, z) < -1.8 && !c.structures.near(x, z) && c.tall(x, z) < 0.5 && !c.treesNear(x, z).some((t) => Math.hypot(t.x - x, t.z - z) < t.trunkRadius + 0.9)) return { x, z }; }
    return this.dryNear(mid);
  }
  private onGreen(b: Spot): boolean { return this.course.fields.green.bilinear(b.x, b.z) > -0.4; }
  private asked = 1;
  private go(p: Person, to: Spot, pace = WALK): void { p.pace = pace; const end = p.path[p.path.length - 1]; if (end && gap(end, to) < 0.3) return; if (gap(p, to) < 0.12) { p.path = []; return; }
    // Finding a way takes a few milliseconds, so only one person a frame gets to. The rest ask again.
    if (gap(p, to) > 6 && this.asked-- <= 0) return; p.path = way(this.course, p, to); p.stuck = 0; }

  // -------------------------------------------------------------- frame loop

  /** Moves everyone on by `dt` seconds. Groups that nobody can see get on with it. */
  update(dt: number, you: You): void {
    this.now += dt; this.asked = 1;
    for (const g of this.groups) {
      if (g.phase === 'friends') continue; let near = Infinity; for (const p of g.people) near = Math.min(near, gap(p, you));
      const quick = g.phase === 'practice' ? 1 : near > 260 ? 3 : near > 190 ? 2 : 1;
      for (let k = 0; k < quick; k++) {
        if (g.aside !== null) this.standAside(g, dt, you); else if (g.phase === 'practice') g.people.forEach((p) => this.rehearse(p, dt)); else if (g.phase === 'heckle') this.pester(dt, you); else if (g.phase === 'play') this.playHole(g, dt, you); else this.teeOff(g, dt, you);
        for (const p of g.people) this.move(p, dt, you);
      }
      g.mood = Math.min(1, g.mood + dt * 0.0012);
    }
    for (let i = this.shots.length - 1; i >= 0; i--) if (this.fly(this.shots[i], dt, you)) this.shots.splice(i, 1);
  }

  // ---------------------------------------------------------------- the group

  /** Waits for the tee and then plays from it one at a time. */
  private teeOff(g: Group, dt: number, you: You): void {
    const h = g.hole, tee = h.tee('middle');
    if (g.phase === 'walk') {
      let here = 0; g.people.forEach((p, i) => { if (p.over || p.stroke) return; const w = this.waiting(h, i); if (gap(p, w) < 1.5) { here++; p.face ??= -h.heading(tee) + Math.PI; } else if (!p.path.length) this.go(p, w); });
      if (here < g.people.length) return; const busy = this.teeBusy(g, h, tee, you); if (busy === 'you') { if (!this.fedUp(g, dt, you, tee)) return; } else if (busy) return;
      g.phase = 'tee'; g.turn = 0; g.wait = 0; for (const p of g.people) { p.ball = null; p.strokes = 0; p.done = false; p.face = null; } return;
    }
    const p = g.people[g.turn]; if (!p) { g.phase = 'play'; return; }
    if (p.over || p.flying) return;
    if (p.stroke) return;
    if (p.strokes) { const w = this.waiting(h, g.turn); this.go(p, w); g.turn++; g.wait = 0; return; }
    if (!p.ball) {
      // Room is left for the player, whose own ball may be on the same tee.
      const a = h.heading(tee), out = (g.turn % 2 ? 1 : -1) * 1.1, spot = { x: tee.x + Math.cos(a) * out, z: tee.z + Math.sin(a) * out }, b = you.aiming; if (b && gap(b, spot) < 3.5) { spot.x += Math.cos(a) * 3.8; spot.z += Math.sin(a) * 3.8; } p.ball = spot;
    }
    this.address(g, p, dt, you, 1.3);
  }
  private teeBusy(g: Group, h: Hole, tee: Spot, you: You): 'you' | 'group' | null {
    if (you.hole === h.number && gap(tee, you) < 235) return 'you'; const at = g.at % this.course.holes.length;
    return this.groups.some((o) => o !== g && o.phase !== 'practice' && o.at % this.course.holes.length === at && (o.phase === 'tee' || (o.phase === 'play' && o.aside === null && o.people.some((q) => gap(q, tee) < 235)) || (o.phase === 'walk' && this.groups.indexOf(o) < this.groups.indexOf(g) && o.people.every((q) => gap(q, tee) < 25)))) ? 'group' : null;
  }
  /** Everyone goes to their own ball and plays when it is clear, until all have holed out. */
  private playHole(g: Group, dt: number, you: You): void {
    const h = g.hole, pin = this.pin(h), left = g.people.filter((p) => !p.done);
    if (!left.length) { g.at = (g.at + 1) % this.course.holes.length; g.phase = 'walk'; g.putting = null; g.held = 0; for (const p of g.people) { p.face = null; p.wait = 0; } return; }
    const putts = left.filter((p) => p.ball && !p.flying && this.onGreen(p.ball)), away = left.filter((p) => !putts.includes(p)); g.wait += dt;
    if (g.putting && (g.putting.done || !putts.includes(g.putting)) && !g.putting.stroke && !g.putting.flying) g.putting = null;
    if (!g.putting && putts.length && !left.some((p) => p.flying && gap(p.ball!, pin) < 40) && (!away.length || g.wait > 45)) { g.putting = putts.reduce((a, b) => (gap(b.ball!, pin) > gap(a.ball!, pin) ? b : a)); }
    for (const p of g.people) {
      if (p.over || p.stroke || p.flying) continue;
      if (p.done) { const a = headingTo(pin, h.tee('middle')) + 0.5 + g.people.indexOf(p) * 0.35, r = 13 + g.people.indexOf(p); if (!p.path.length && gap(p, pin) < 8) this.go(p, this.dryNear({ x: pin.x + Math.sin(a) * r, z: pin.z - Math.cos(a) * r })); continue; }
      if (!p.ball) { p.done = true; continue; }
      if (p.strokes > h.par + 4) { p.done = true; p.ball = null; continue; }
      if (putts.includes(p) && g.putting !== p) {
        // Waits beside the ball on the far side from the hole.
        const b = p.ball, d = Math.max(0.1, gap(b, pin)), w = { x: b.x + ((b.x - pin.x) / d) * 1.7, z: b.z + ((b.z - pin.z) / d) * 1.7 }; if (gap(p, w) > 0.7) this.go(p, w); else p.face = Math.atan2(pin.x - p.x, pin.z - p.z); continue;
      }
      this.address(g, p, dt, you, putts.includes(p) ? 1.1 : 1.5);
    }
  }
  /** Walks up to the ball, waits until it is clear and plays. */
  private address(g: Group, p: Person, dt: number, you: You, think: number): void {
    const b = p.ball!, plan = this.plan(g, p), s = this.stanceAt(plan.kind, b, plan.heading), room = g.people.length > 1 && plan.kind !== 'putt';
    if (this.inTheWay(you, s)) return;
    if (gap(p, s) > 0.15) { p.wait = 0; this.go(p, s); return; }
    p.path = []; p.x = s.x; p.z = s.z; p.face = s.yaw; p.wait += dt; if (p.wait < think || Math.abs(turnTo(p.yaw, s.yaw)) > 0.05) return;
    const blocked = plan.kind === 'putt' ? null : this.blocked(g, p, plan, you);
    if (blocked === 'you') { if (this.fedUp(g, dt, you, b)) this.warn(p, you, b); return; }
    if (blocked === 'group' || (blocked === 'mate' && room && p.wait < think + 11)) return;
    this.begin(p, plan.kind, b, plan.heading, plan); p.wait = 0; g.wait = 0;
  }
  /** Who is standing where the ball will go. */
  private blocked(g: Group, p: Person, plan: ReturnType<Field['plan']>, you: You): 'you' | 'group' | 'mate' | null {
    const b = p.ball!, reach = gap(b, plan.rest), inLine = (q: Spot, wide: number, extra: number) => { const [on, off] = along(b, plan.heading, q); return on > 2.5 && on < reach + extra && Math.abs(off) < wide + on * 0.06; };
    if (you.hole === g.hole.number && inLine(you, 9, 25)) return 'you';
    if (this.groups.some((o) => o !== g && o.phase !== 'practice' && o.phase !== 'heckle' && o.hole === g.hole && o.aside === null && o.people.some((q) => inLine(q, 9, 25)))) return 'group';
    return g.people.some((q) => q !== p && ((inLine(q, 2.5, 0) && gap(q, b) < 55) || gap(q, plan.to) < 9)) ? 'mate' : null;
  }
  /** Counts the seconds a group is held up. True when it has had enough and somebody is about to do something they will not regret. */
  private fedUp(g: Group, dt: number, you: You, from: Spot): boolean {
    g.held += dt; g.mood = Math.max(0, g.mood - dt * 0.002); const d = gap(from, you); if (g.held < g.patience * (0.4 + 0.6 * g.mood) || !you.open || d < 45 || d > 205) return false;
    g.held = -g.patience * 2; return true;
  }
  /** A shot at the player's back, with a shout first. */
  private warn(p: Person, you: You, from: Spot, spare = false): void {
    const d = gap(from, you), heading = headingTo(from, you), kind: Stroke = d > 175 ? 'drive' : 'iron', sharp = this.random() < 0.34 + 0.2 * (1 - p.group.mood), a = this.random() * 6.28, r = sharp ? 0 : 3.5 + this.random() * 9;
    const to = { x: you.x + Math.cos(a) * r, z: you.z + Math.sin(a) * r }, on = headingTo(from, to), far = gap(from, to), end = { x: to.x + Math.sin(on) * far * 0.012, z: to.z - Math.cos(on) * far * 0.012 }, rest = this.fair({ x: end.x + Math.sin(on) * 9, z: end.z - Math.cos(on) * 9 }, p.group.hole, from);
    this.begin(p, kind, from, spare ? on : heading, { to: end, rest, air: 1.2 + far * 0.022, high: far * 0.19, roll: 1.6, holed: false }, { meant: true, spare }); this.onNews({ kind: 'fore', by: p });
  }
  /** What a sensible golfer would do from here, and what will come of it. */
  private plan(g: Group, p: Person): { kind: Stroke; heading: number; to: Spot; rest: Spot; air: number; high: number; roll: number; holed: boolean } {
    const known = this.plans.get(p); if (known && known.b === p.ball) return known.plan;
    const h = g.hole, b = p.ball!, pin = this.pin(h), straight = gap(b, pin), wild = () => (this.random() + this.random() + this.random() - 1.5) * 1.15; let plan: ReturnType<Field['plan']>;
    if (p.strokes && this.onGreen(b)) plan = this.putt(b, pin);
    else {
      const chip = straight < 34, reach = (p.strokes || h.par === 3 ? IRON : DRIVE) * p.power, on = straight <= reach * 1.02, kind: Stroke = chip ? 'chip' : !p.strokes && h.par > 3 ? 'drive' : 'iron', aim = on || chip ? pin : h.toward(b, reach), d = gap(b, aim), heading = headingTo(b, aim);
      const long = d * (1 + wild() * (chip ? 0.22 : 0.09)), off = d * wild() * (chip ? 0.12 : 0.09), rest = this.fair({ x: b.x + Math.sin(heading) * long + Math.cos(heading) * off, z: b.z - Math.cos(heading) * long + Math.sin(heading) * off }, h, b), share = chip ? 0.55 : kind === 'drive' ? 0.9 : 0.95, real = headingTo(b, rest), far = gap(b, rest) * share;
      plan = { kind, heading: real, to: { x: b.x + Math.sin(real) * far, z: b.z - Math.cos(real) * far }, rest, air: chip ? 0.7 + far * 0.045 : 1.2 + far * 0.022, high: far * (chip ? 0.17 : kind === 'drive' ? 0.12 : 0.19), roll: chip ? 1.5 : 2.2, holed: false };
    }
    this.plans.set(p, { b, plan }); return plan;
  }
  private readonly plans = new WeakMap<Person, { b: Spot | null; plan: ReturnType<Field['plan']> }>();
  private putt(b: Spot, pin: Spot): ReturnType<Field['plan']> {
    const d = gap(b, pin), holed = this.random() < (d < 0.7 ? 1 : Math.min(0.95, 1.35 / d)), a = this.random() * 6.28, r = Math.min(1.6, 0.16 + d * 0.07 * (0.5 + this.random())), rest = holed ? { x: pin.x, z: pin.z } : { x: pin.x + Math.cos(a) * r, z: pin.z + Math.sin(a) * r };
    return { kind: 'putt', heading: headingTo(b, rest), to: b, rest, air: 0, high: 0, roll: 0.9 + Math.sqrt(d) * 0.75, holed };
  }
  private begin(p: Person, kind: Stroke, b: Spot, heading: number, shot: Pick<Shot, 'to' | 'rest' | 'air' | 'high' | 'roll' | 'holed'>, how = { meant: false, spare: false }): void {
    const [hit, end] = this.contact(kind), y = this.course.height(b.x, b.z) + BALL_RADIUS, from = { x: b.x, y, z: b.z }, s = this.stance(kind, from, heading); p.yaw = s.yaw; p.x = s.x; p.z = s.z; p.face = s.yaw; p.path = []; p.act = kind; p.t = 0;
    p.stroke = { kind, ball: from, heading, hit, end, shot: { from, ...shot, ...how } };
  }

  // ----------------------------------------------------------------- practice

  private rehearse(p: Person, dt: number): void {
    if (p.over || p.stroke) return; p.wait += dt;
    if (p.spot) {
      const l = p.spot, long = this.random() < 0.35, s = this.stanceAt(long ? 'drive' : 'iron', l, l.heading); if (gap(p, s) > 0.6) { this.go(p, s); return; } if (p.wait < 3.5) { p.face = s.yaw; return; }
      const d = (long ? DRIVE : 90 + 70 * this.random()) * p.power, a = l.heading + (this.random() - 0.5) * 0.2, to = { x: l.x + Math.sin(a) * d, z: l.z - Math.cos(a) * d }, rest = { x: to.x + Math.sin(a) * 6, z: to.z - Math.cos(a) * 6 };
      this.begin(p, long ? 'drive' : 'iron', l, a, { to, rest, air: 1.2 + d * 0.022, high: d * (long ? 0.12 : 0.19), roll: 1.5, holed: false }, { meant: false, spare: true }); p.wait = -this.random() * 5; return;
    }
    if (p.flying) return; const pin = this.practicePin(p); if (!p.ball || p.done) { p.done = false; this.newPutt(p); }
    const k = this.plans.get(p), plan = k && k.b === p.ball ? k.plan : this.putt(p.ball!, pin); this.plans.set(p, { b: p.ball, plan }); const s = this.stanceAt('putt', p.ball!, plan.heading);
    if (gap(p, s) > 0.15) { p.wait = 0; this.go(p, s); return; } p.x = s.x; p.z = s.z; p.face = s.yaw; if (p.wait > 1.6 && Math.abs(turnTo(p.yaw, s.yaw)) < 0.05) { this.begin(p, 'putt', p.ball!, plan.heading, plan); p.wait = 0; }
  }

  // ----------------------------------------------------------------- the player

  /** The group ahead of a ball that the player could reach from here, if there is one. */
  ahead(you: Spot, hole: number, heading: number, reach: number): Group | null {
    let best: Group | null = null, near = Infinity;
    for (const g of this.groups) if (g.phase !== 'practice' && g.phase !== 'friends' && g.phase !== 'heckle' && g.aside === null && g.hole.number === hole && !(g.phase === 'walk')) for (const p of g.people) { const [on, off] = along(you, heading, p); if (on > 4 && on < reach + 22 && Math.abs(off) < 16 + on * 0.12 && on < near) { near = on; best = g; } }
    return best;
  }
  /** Asks to be let through. */
  ask(g: Group): 'yes' | 'no' | 'again' {
    if (this.now - g.asked < 45) return 'again'; g.asked = this.now; const like = g.mood > 0.6 ? 0.88 : g.mood > 0.32 ? 0.45 : 0;
    if (this.random() >= like) { g.mood = Math.max(0, g.mood - 0.08); const p = g.people.find((q) => !q.stroke && !q.over); if (p) this.act(p, 'rant', 1.8); return 'no'; }
    g.aside = 0; g.held = 0; g.putting = null; return 'yes';
  }
  private standAside(g: Group, dt: number, you: You): void {
    const h = g.hole, t = (g.aside! += dt), mine = Math.min(...g.people.map((p) => h.left(p)));
    if (you.hole !== h.number || t > 420 || (h.left(you) < mine - 45 && !g.people.some((p) => gap(p, you) < 40))) { g.aside = null; for (const p of g.people) { p.face = null; p.wait = 0; } return; }
    g.people.forEach((p, i) => {
      if (p.over || p.stroke) return; const to = this.asides.get(p) ?? this.edge(g, p, i); if (t < dt * 1.5) this.asides.set(p, this.edge(g, p, i));
      if (gap(p, to) > 1.2) { if (!p.path.length) this.go(p, to, JOG * 0.75); return; } p.face = Math.atan2(you.x - p.x, you.z - p.z); if (i === 0 && !p.wait) { p.wait = 1; this.act(p, 'wave', 4); }
    });
  }
  private readonly asides = new WeakMap<Person, Spot>();
  /** Off to whichever side of the hole they are already on, clear of the line and in the shade if there is any. */
  private edge(g: Group, p: Person, i: number): Spot {
    const h = g.hole, on = h.toward(p, 25), back = headingTo(p, on), mid = h.toward(h.tee('middle'), gap(h.tee('middle'), p)), [, off] = along(mid, back, p), side = off >= 0 ? 1 : -1, green = gap(p, h.centre) < 30;
    for (const s of [side, -side]) for (let r = green ? 24 : 30; r > 14; r -= 3) { const q = { x: mid.x + Math.cos(back) * s * r + Math.sin(back) * i * 1.7, z: mid.z + Math.sin(back) * s * r - Math.cos(back) * i * 1.7 }; if (walkable(this.course, q.x, q.z) && !['green', 'sand', 'tee'].includes(this.course.surface(q.x, q.z))) return q; }
    return this.dryNear({ x: p.x + Math.cos(back) * side * 16, z: p.z + Math.sin(back) * side * 16 });
  }

  /** What the player's ball did to anyone between two moments of its flight. Fresh shots start a new count of who has been scared. */
  meet(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, v: { x: number; y: number; z: number }): { who: Person; x: number; y: number; z: number; speed: number; hard: boolean } | null {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = dx * dx + dz * dz, speed = Math.hypot(v.x, v.y, v.z); if (speed < 2.5) return null;
    for (const p of this.people) {
      if (p.group.phase === 'friends') {
        // A cart roof keeps the ball off whoever is under it. Their own game says what a hit does to them.
        if (p.act === 'fall') continue; const roof = p.act === 'ride', k = l > 1e-9 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l)) : 0, x = a.x + dx * k, y = a.y + dy * k, z = a.z + dz * k, up = y - p.y;
        if (Math.hypot(x - p.x, z - p.z) < (roof ? 1 : 0.3) && up > -0.1 && up < (roof ? 2.1 : 1.84)) { if (!roof) this.onNews({ kind: 'ow', by: p }); return { who: p, x, y, z, speed, hard: speed > 11 && !roof }; } continue;
      }
      if (p.over && p.over.what !== 'rant' && p.over.what !== 'wave' && p.over.what !== 'duck') continue;
      const k = l > 1e-9 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l)) : 0, x = a.x + dx * k, y = a.y + dy * k, z = a.z + dz * k, d = Math.hypot(x - p.x, z - p.z), up = y - p.y;
      if (d < 0.3 && up > -0.1 && up < 1.84 * p.look.tall) {
        const hard = speed > 11; p.group.mood = Math.max(0, p.group.mood - (hard ? 0.6 : 0.3)); if (hard) this.knock(p, v.x, v.z); else this.act(p, 'rant', 2.6); this.onNews({ kind: 'ow', by: p }); if (hard) this.answer(p.group); this.scared.add(p.group); return { who: p, x, y, z, speed, hard };
      }
      if (d < 7 && up < 4 && speed > 9 && !this.scared.has(p.group)) { this.scared.add(p.group); p.group.mood = Math.max(0, p.group.mood - 0.28); for (const q of p.group.people) if (gap(q, p) < 12 && !q.over && !q.stroke) this.act(q, 'duck', 1.1 + this.random() * 0.5); if (p.group.phase !== 'heckle') this.close = p; this.answer(p.group); }
    }
    return null;
  }
  private readonly scared = new Set<Group>();
  /** Somebody a ball has just missed, until the game has heard about it. */
  close: Person | null = null;
  freshBall(): void { this.scared.clear(); this.close = null; }
  /** An angry group sends one back. */
  private answer(g: Group): void { if (g.mood > 0.42 || g.phase === 'practice' || g.phase === 'heckle') return; const p = g.people.find((q) => !q.over || q.over.what === 'duck'); if (p && p.revenge < 0) p.revenge = 5 + this.random() * 4; }

  /** Knocks somebody off their feet, the way `vx, vz` was going. */
  knock(p: Person, vx: number, vz: number): void { p.stroke = null; p.path = []; p.revenge = -1; p.yaw = Math.atan2(-vx, -vz); p.over = { what: 'fall', t: 0, until: FALL, dx: vx, dz: vz }; }
  /** Whoever is nearest in front of a club swung from `at`, facing `yaw`. */
  within(at: Spot, yaw: number, reach = 2, wide = 1.15): Person | null {
    let best: Person | null = null, near = reach; for (const p of this.people) { const d = gap(at, p); if (d < near && p.act !== 'fall' && p.act !== 'ride' && Math.abs(turnTo(yaw, Math.atan2(p.x - at.x, p.z - at.z))) < wide) { near = d; best = p; } } return best;
  }
  /** One of the regulars has been hit with a club. They will not forget it. */
  clout(p: Person, vx: number, vz: number): void { p.group.mood = 0; this.knock(p, vx, vz); this.onNews({ kind: 'ow', by: p }); for (const q of p.group.people) if (q !== p && gap(p, q) < 14 && !q.over) this.act(q, 'rant', 2.6 + this.random()); }
  private act(p: Person, what: 'rant' | 'duck' | 'wave', until: number): void { if (p.stroke) return; p.over = { what, t: 0, until, dx: 0, dz: 0 }; }
  /** How far a fall carries somebody backward, from the poses. */
  tumble = 1.2;

  /** True for a spot where standing would spoil the player's shot. */
  private inTheWay(you: You, s: Spot): boolean { const a = you.aiming; if (!a) return false; const [on, off] = along(a, a.aim, s); return gap(a, s) < 2.4 || (on > 0 && on < 14 && Math.abs(off) < 2.4) || (on > -7 && on <= 0 && Math.abs(off) < 1.6); }

  // ------------------------------------------------------------------ moving

  private move(p: Person, dt: number, you: You): void {
    const c = this.course; if (p.revenge > 0) { p.revenge -= dt; if (p.revenge <= 0) { p.revenge = -1; this.strikeBack(p, you); } }
    this.mindTheCart(p, you);
    const o = p.over;
    if (o) {
      o.t += dt;
      if (o.what === 'dodge') { p.x += o.dx * dt; p.z += o.dz * dt; p.speed = JOG; p.act = 'jog'; p.t += dt; p.yaw += turnTo(p.yaw, Math.atan2(o.dx, o.dz)) * Math.min(1, dt * 12); this.keepOut(p); }
      else { p.speed = 0; p.act = o.what === 'lie' ? 'fall' : o.what; p.t = o.what === 'lie' ? FALL : o.t; if (o.what === 'rant' || o.what === 'wave') p.yaw += turnTo(p.yaw, Math.atan2(you.x - p.x, you.z - p.z)) * Math.min(1, dt * 5); }
      p.y = c.stand(p.x, p.z, p.y); if (o.t < o.until) return;
      if (o.what === 'fall') p.over = { ...o, what: 'lie', t: 0, until: 1.3 + this.random() };
      else if (o.what === 'lie') { const x = p.x - Math.sin(p.yaw) * this.tumble, z = p.z - Math.cos(p.yaw) * this.tumble; if (walkable(c, x, z, 0.2)) { p.x = x; p.z = z; } p.over = { ...o, what: 'rise', t: 0, until: RISE }; }
      else if (o.what === 'rise') { this.act(p, 'rant', 3.4); this.onNews({ kind: 'hey', by: p }); }
      else { p.over = null; p.act = 'stand'; p.t = 0; }
      return;
    }
    const s = p.stroke;
    if (s) {
      const was = p.t; p.t += dt; p.speed = 0;
      if (was < s.hit && p.t >= s.hit) {
        this.shots.push({ ...s.shot, x: s.ball.x, y: s.ball.y, z: s.ball.z, t: 0, by: p }); if (!s.shot.spare) { p.strokes++; p.ball = s.shot.rest; p.flying = true; } this.onNews({ kind: 'swing', by: p, stroke: s.kind });
      }
      if (p.t >= s.end) { p.stroke = null; p.act = 'stand'; p.t = 0; p.face = null; } return;
    }
    if (this.inTheWay(you, p) && !p.path.length) { const a = you.aiming!, [, off] = along(a, a.aim, p), k = (off >= 0 ? 1 : -1) * 3.6, to = { x: p.x + Math.cos(a.aim) * k, z: p.z + Math.sin(a.aim) * k }; p.path = [walkable(c, to.x, to.z) ? to : { x: 2 * a.x - to.x, z: 2 * a.z - to.z }]; p.pace = WALK; }
    const to = p.path[0], traffic = c.roads?.traffic;
    // Lets the traffic go by before crossing a road, though not for ever.
    const kerb = !!to && !!traffic && p.kerb >= 0 && traffic.wait(p, p.x + ((to.x - p.x) / (gap(p, to) || 1)) * 0.9, p.z + ((to.z - p.z) / (gap(p, to) || 1)) * 0.9); p.kerb = Traffic.patience(p.kerb, kerb, dt);
    if (to && !kerb) {
      const d = gap(p, to), last = p.path.length === 1, step = p.pace * dt; p.speed = p.pace; if (isStroke(p.act) || p.act === 'stand') p.t = 0; p.act = p.pace > 2.2 ? 'jog' : 'walk'; p.t += (dt * p.pace) / (p.act === 'jog' ? JOG : WALK);
      if (d <= step || (!last && d < 0.5)) { if (last) { p.x = to.x; p.z = to.z; } p.path.shift(); }
      else {
        const bx = p.x, bz = p.z; p.yaw += turnTo(p.yaw, Math.atan2(to.x - p.x, to.z - p.z)) * Math.min(1, dt * 7); p.x += ((to.x - p.x) / d) * step; p.z += ((to.z - p.z) / d) * step; this.keepOut(p);
        // Pushed back as fast as they walk, they go through in the end. Nobody is ever stuck for good.
        p.stuck = d - gap(p, to) < step * 0.3 ? p.stuck + dt : Math.max(0, p.stuck - dt * 0.5); if (p.stuck > 2) { p.x = bx + ((to.x - bx) / d) * step; p.z = bz + ((to.z - bz) / d) * step; }
      }
    } else { p.speed = 0; if (p.act !== 'stand') { p.act = 'stand'; p.t = 0; } p.t += dt; if (p.face !== null && !kerb) p.yaw += turnTo(p.yaw, p.face) * Math.min(1, dt * 6); }
    p.y = c.stand(p.x, p.z, p.y);
  }
  private keepOut(p: Person): void {
    const c = this.course; for (const t of c.treesNear(p.x, p.z)) { const dx = p.x - t.x, dz = p.z - t.z, d = Math.hypot(dx, dz) || 1e-3, r = t.trunkRadius + 0.35; if (t.trunkRadius && d < r) { p.x = t.x + (dx / d) * r - (dz / d) * 0.03; p.z = t.z + (dz / d) * r + (dx / d) * 0.03; } }
    for (const q of p.group.people) if (q !== p && !q.stroke) { const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz) || 1e-3; if (d < 0.75) { p.x += (dx / d) * (0.75 - d) * 0.3; p.z += (dz / d) * (0.75 - d) * 0.3; } }
  }
  private strikeBack(p: Person, you: You): void {
    const d = gap(p, you); if (p.over || p.stroke || !you.open || d < 40 || d > 200) return;
    // The ball goes down where they already stand.
    const heading = headingTo(p, you), s = this.stanceAt('iron', p, heading), ball = { x: p.x * 2 - s.x, z: p.z * 2 - s.z }; this.warn(p, you, ball, true); p.group.mood = Math.min(1, p.group.mood + 0.25);
  }
  /** People get out of the way of a cart if they are given the chance. */
  private mindTheCart(p: Person, you: You): void {
    const c = you.cart; if (!c || (p.over && p.over.what !== 'rant' && p.over.what !== 'wave')) return; const v = Math.hypot(c.vx, c.vz); if (v < 1.5) return;
    const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz); if (d > 26) return; const fx = c.vx / v, fz = c.vz / v, on = dx * fx + dz * fz, off = dx * -fz + dz * fx;
    if (on > -0.8 && on < 1.8 && Math.abs(off) < 0.95 && v > 3) { p.group.mood = Math.max(0, p.group.mood - 0.7); this.knock(p, c.vx, c.vz); this.onNews({ kind: 'ow', by: p }); this.ran = p; return; }
    if (on > 0 && on / v < 0.75 && Math.abs(off) < 1.7 && !p.stroke) { const s = off >= 0 ? 1 : -1; p.path = []; p.over = { what: 'dodge', t: 0, until: 0.65, dx: -fz * s * 3.4, dz: fx * s * 3.4 }; p.group.mood = Math.max(0, p.group.mood - 0.12); }
  }
  /** Somebody the cart has just run down, until the game has heard about it. */
  ran: Person | null = null;

  // ------------------------------------------------------------------- balls

  /** Moves a ball along. True when it has stopped. */
  private fly(s: Shot, dt: number, you: You): boolean {
    const c = this.course, close = you.open && gap(s, you) < 45, n = close ? Math.max(1, Math.ceil(dt / 0.004)) : 1;
    for (let k = 0; k < n; k++) {
      const was = { x: s.x, z: s.z }; s.t += dt / n;
      if (s.t < s.air) {
        const u = s.t / s.air, a = s.from.y, b = c.height(s.to.x, s.to.z); s.x = s.from.x + (s.to.x - s.from.x) * u; s.z = s.from.z + (s.to.z - s.from.z) * u; s.y = a + (b - a) * u + 4 * s.high * u * (1 - u);
        if (close && Math.hypot(s.x - you.x, s.z - you.z) < (you.cart ? 1 : 0.36) && s.y > you.y - 0.1 && s.y < you.y + (you.cart ? 2.1 : 1.84)) {
          const speed = Math.hypot(s.x - was.x, s.z - was.z) / (dt / n), vx = (s.x - was.x) / (dt / n), vz = (s.z - was.z) / (dt / n); this.onNews({ kind: 'struck', by: s.by, vx, vz, speed, meant: s.meant }); this.stop(s); return true;
        }
      } else {
        if (s.t - dt / n < s.air && s.air) this.onNews({ kind: 'land', at: s });
        const u = Math.min(1, (s.t - s.air) / s.roll), e = 1 - (1 - u) ** 2; s.x = s.to.x + (s.rest.x - s.to.x) * e; s.z = s.to.z + (s.rest.z - s.to.z) * e; const bounce = s.air ? Math.abs(Math.sin(u * 9)) * (1 - u) ** 3 * Math.min(1.6, s.high * 0.08) : 0; s.y = c.height(s.x, s.z) + BALL_RADIUS + bounce;
        if (u >= 1) { if (s.holed && gap(s, s.rest) < HOLED) this.onNews({ kind: 'cup', at: s }); this.stop(s); return true; }
      }
    }
    return false;
  }
  private stop(s: Shot): void { const p = s.by; if (s.spare) return; p.flying = false; if (s.holed) { p.done = true; p.ball = null; } }
}
