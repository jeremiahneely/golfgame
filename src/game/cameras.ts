import type { Course } from '../course/course';
import type { V3 } from '../physics/types';
import type { CameraRig } from './camera';

/** Where the camera stands once the player has stepped up: wherever the director likes, one of the places television uses, or behind the ball as while planning. */
export type Stance = 'tv' | 'line' | 'face' | 'high' | 'own';
export const STANCES: readonly (readonly [Stance, string])[] = [['tv', 'Auto'], ['line', 'Behind'], ['face', 'Side'], ['high', 'Tower'], ['own', 'Player']];
type Spot = { x: number; z: number };
type Eye = V3;
/** Cameras on a golfer at address. `hole` looks back at them from beyond the flag. */
export type Near = 'line' | 'face' | 'high' | 'hole' | 'own';
/** Cameras on a ball coming down: up a tower past the green or beside it, straight across its path, on somebody's shoulder, in the air, or left running behind the golfer with a long lens. */
export type Far = 'tower' | 'cross' | 'ground' | 'drone' | 'tee';
/** A shot about to be played. `aim` is in radians. `things` are what must not stand in front of the lens. */
export interface Setting { ball: V3; aim: number; left: boolean; putting: boolean; tee: boolean; par: number; seed: number; things: readonly Spot[] }
/** One in the air. `path` is where the ball will be, thirty times a second. */
export interface Flight { path: readonly V3[]; landing: Spot; hang: number; /** Towers that are really there, with people on them. */ posts?: readonly Eye[]; /** Whether spectators are in the way of a spot. */ taken?: (at: Eye) => boolean }
interface View { at: Eye; look: Eye; fov: number; kind: Near }

const RAD = Math.PI / 180, mix = (a: number, b: number, k: number): number => a + (b - a) * k, clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const turn = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a)), gap = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.z - b.z);
/** The same number from the same seed, from 0 to 1. */
const chance = (seed: number, n: number): number => { const s = Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453; return s - Math.floor(s); };
/** Shots shorter than this are watched from one place all the way. */
const SHORT = 45;
/** The widest lens used on a ball in the air. */
const WIDEST = 32;

/** True when nothing stands between an eye and what it looks at. */
export function sees(c: Course, from: Eye, to: Eye): boolean {
  const d = gap(from, to), n = Math.max(2, Math.ceil(d / 2.5)); if (c.structures.near(from.x, from.z) && c.structures.ceiling(from.x, from.z, from.y - 1.5) < from.y + 3) return false;
  for (let i = 0; i < n; i++) {
    const k = i / n, x = mix(from.x, to.x, k), y = mix(from.y, to.y, k), z = mix(from.z, to.z, k); if (c.height(x, z) > y - 0.15) return false;
    const s = c.structures.floor(x, z, 1e6); if (s && s.y > y && i) return false;
    if (c.treesNear(x, z).some((t) => { const q = Math.hypot(t.x - x, t.z - z), base = c.height(t.x, t.z); return q < t.trunkRadius + 0.4 || (q < t.canopyRadius + (i ? 0 : 1.5) && y > base + t.canopyBottom - 0.4 && y < base + t.canopyTop + 0.4); })) return false;
  }
  return true;
}

/**
 * The director of an ordinary broadcast: says which camera is on, and keeps the ball in its picture the way an operator does. A camera stands still and holds on where
 * the ball is going, and turns only as far as it must to keep it in the frame. That is also what shows how fast a ball is: one held in the middle against the sky seems to hang.
 */
export class Director {
  private near: View | null = null; private far: { at: Eye; kind: Far; from: number } | null = null;
  private set: Setting | null = null; private flight: Flight | null = null; private cutTo: 'near' | 'far' | null = null; private seen = false;
  private held: Eye | null = null; private fov = 30; private last: Far[] = [];
  constructor(private readonly course: Course, private readonly rig: CameraRig) {}

  /** What is on screen now, and where its microphone stands. */
  get on(): Near | Far | null { return !this.seen ? null : this.cutTo === 'far' ? this.far!.kind : this.near?.kind ?? null; }
  get mic(): Spot | null {
    const v = this.seen ? (this.cutTo === 'far' ? { at: this.far!.at, to: this.flight!.landing, by: 14 } : this.near && this.set ? { at: this.near.at, to: this.set.ball, by: 3.5 } : null) : null; if (!v) return null;
    const d = gap(v.at, v.to) || 1, k = Math.min(1, v.by / d); return { x: mix(v.to.x, v.at.x, k), z: mix(v.to.z, v.at.z, k) };
  }
  /** Another camera, or none of these, has the picture. */
  off(): void { this.seen = false; }
  clear(): void { this.off(); this.near = this.far = null; this.set = this.flight = null; this.cutTo = null; }

  // ---------------------------------------------------------------- at address

  /** Chooses where a player is watched from as they step up. False when they are better off with their own eyes. */
  stepUp(want: Stance, s: Setting): boolean {
    this.clear(); this.set = s; if (want === 'own') return false;
    for (const kind of want === 'tv' ? this.likes(s) : [want]) { const v = this.stand(kind, s); if (v) { this.near = v; return true; } } return false;
  }
  private likes(s: Setting): Near[] {
    const r = chance(s.seed, 1), d = gap(s.ball, this.course.pin);
    if (s.putting) return d < 2.2 ? ['face', 'line'] : r < 0.65 ? ['hole', 'line', 'face'] : ['line', 'hole', 'face'];
    if (d < SHORT) return r < 0.6 ? ['hole', 'line', 'face'] : ['line', 'face', 'hole'];
    if (s.tee) return s.par === 3 ? (r < 0.6 ? ['high', 'line', 'face'] : ['line', 'high', 'face']) : r < 0.4 ? ['high', 'line', 'face'] : r < 0.75 ? ['line', 'high', 'face'] : ['face', 'high', 'line'];
    return r < 0.55 ? ['line', 'high', 'face'] : r < 0.8 ? ['high', 'line', 'face'] : ['face', 'line', 'high'];
  }
  /** One camera on the golfer, in the first of its usual places with a clear view. */
  private stand(kind: Near, s: Setting): View | null {
    const c = this.course, b = s.ball, fx = Math.sin(s.aim), fz = -Math.cos(s.aim), side = s.left ? -1 : 1, tall = this.rig.aspect < 1, pin = c.pin, d = gap(b, pin), y = (x: number, z: number, up: number) => Math.max(c.height(x, z), c.waterLevel(x, z)) + up;
    const at = (on: number, right: number): Spot => ({ x: b.x + fx * on - fz * right, z: b.z + fz * on + fx * right }), chest = { ...at(0, -0.5 * side), y: b.y + 1.1 }, out: View[] = [];
    if (kind === 'line') for (const back of s.putting ? [6, 4.6] : [10.5, 8.5, 6.5]) for (const right of [0.45, 1.1, -0.2]) {
      const p = at(-back, right * side), up = s.putting ? 1.25 : 1.6, e = { ...p, y: Math.max(b.y + up, y(p.x, p.z, 0.9)) }, l = at(30, tall ? -2.3 * side : s.left ? 0 : 2.6), fov = (s.putting ? 24 : 21.5) * (back > 7 ? 1 : 1.25);
      // The golfer's shoes stand a fifth of the way up, and the hole runs away above them.
      out.push({ at: e, look: { ...l, y: e.y - Math.tan(Math.atan2(e.y - b.y, back) - fov * 0.3 * RAD) * (30 + back) }, fov, kind });
    } else if (kind === 'high') for (const back of s.putting ? [8, 6.5] : [15, 12, 9.5]) for (const right of [1.4, 0.2, 2.8]) {
      const p = at(-back, right * side), up = s.putting ? 3 : back * 0.29, e = { ...p, y: Math.max(b.y + up, y(p.x, p.z, 2.2)) }, l = at(30, tall ? -2.6 * side : s.left ? 0 : 3.4), fov = s.putting ? 30 : 25;
      out.push({ at: e, look: { ...l, y: e.y - Math.tan(Math.atan2(e.y - b.y, back) - fov * 0.34 * RAD) * (30 + back) }, fov, kind });
    } else if (kind === 'face') for (const away of s.putting ? [6, 4.8] : [8, 6.5, 5.2]) for (const on of [0.6, -1.4, 2.6]) {
      const p = at(on, away * side), e = { ...p, y: Math.max(b.y + 1.2, y(p.x, p.z, 0.9)) };
      // A wide picture has the swing on its right, so the golfer stands to the left of the middle.
      const over = (tall ? 0 : 0.85) * side; out.push({ at: e, look: { x: chest.x + fx * over, y: b.y + 1.02, z: chest.z + fz * over }, fov: clamp((Math.atan(1.62 / away) * 2) / RAD, 20, 40), kind });
    } else if (kind === 'hole') {
      if (d < 1.5 || d > SHORT + 15) return null; const ux = (pin.x - b.x) / d, uz = (pin.z - b.z) / d, far = clamp(2.6 + d * 0.3, 3.2, 14);
      for (const a of tall ? [0.14, -0.14, 0.26, -0.26] : [0.3, -0.3, 0.5, -0.5, 0.15]) for (const k of [1, 0.7]) {
        const x = pin.x + (ux * Math.cos(a) - uz * Math.sin(a)) * far * k, z = pin.z + (uz * Math.cos(a) + ux * Math.sin(a)) * far * k, e = { x, y: Math.max(y(x, z, s.putting ? 1 : 1.5), c.height(pin.x, pin.z) + 0.9), z };
        // Wide enough for the golfer's head and the hole both.
        const v = [chest.y + 0.95, b.y - 0.1].map((h) => Math.atan2(h - e.y, gap(e, b))), low = Math.atan2(c.height(pin.x, pin.z) - 0.1 - e.y, gap(e, pin)), hi = Math.max(...v), lo = Math.min(...v, low), to = Math.atan2(b.x - e.x, b.z - e.z), yaw = turn(Math.atan2(pin.x - e.x, pin.z - e.z) - to);
        const fov = this.rig.unlens(clamp(Math.max((hi - lo) * 1.22, 2 * Math.atan(Math.tan(Math.min(1.2, Math.abs(yaw) * 0.5 + Math.atan(0.8 / gap(e, b)) + 0.02)) / this.rig.aspect)) / RAD, 12, 62)), h = (hi + lo) / 2, mid = { x: e.x + Math.sin(to + yaw / 2) * 20, z: e.z + Math.cos(to + yaw / 2) * 20 }; out.push({ at: e, look: { x: mid.x, y: e.y + Math.tan(h) * gap(e, mid), z: mid.z }, fov, kind });
      }
    }
    // With nobody else in the picture if that can be had, and never with anybody across the golfer.
    const good = out.filter((v) => this.fits(v.at, 'near') && sees(c, v.at, chest) && sees(c, v.at, { ...b, y: b.y + 0.35 }) && s.things.every((t) => off(t, v.at, b) > 1.5)); return good.find((v) => s.things.every((t) => off(t, v.at, b) > 0.36 * Math.min(gap(t, v.at), 9))) ?? good[0] ?? null;
  }
  /** Somewhere that a person, or a small tower, could be put up. */
  private fits(p: Eye, how: 'near' | 'low' | 'high' | 'air'): boolean {
    const c = this.course; if (c.margin(p.x, p.z)) return false; if (how === 'air') return true;
    if (c.fields.water.bilinear(p.x, p.z) > -0.3 || c.structures.near(p.x, p.z)) return false;
    if (c.treesNear(p.x, p.z).some((t) => Math.hypot(t.x - p.x, t.z - p.z) < t.trunkRadius + 0.8)) return false;
    // Long grass and gorse right in front of a low lens would be all there is to see.
    return how === 'high' || c.tall(p.x, p.z) < p.y - c.height(p.x, p.z) - 0.7;
  }
  /** Shows the golfer before the strike. False leaves it to the player's own view. */
  address(dt: number): boolean {
    const v = this.near; if (!v) return false; if (!this.seen) { this.rig.cut(); this.seen = true; this.cutTo = 'near'; } this.held = v.look; this.fov = v.fov;
    this.rig.put(v.at.x, v.at.y, v.at.z, v.look, v.fov); this.rig.update(dt, 8, 8); return true;
  }

  // -------------------------------------------------------------------- flight

  /** The ball is away. `path` decides which cameras will see it come down. */
  launch(f: Flight): void {
    const s = this.set; if (!s) return; this.flight = f; this.far = null; const total = gap(f.landing, s.ball);
    if (!this.near) {
      // From the player's own view the eye stays by the ball.
      const ux = Math.sin(s.aim), uz = -Math.cos(s.aim), back = this.rig.room(s.ball, ux, uz, 4.9, 0.4), x = s.ball.x - ux * back - uz * 0.4, z = s.ball.z - uz * back + ux * 0.4;
      this.near = { at: { x, y: Math.max(s.ball.y + 1.85, this.course.height(x, z) + 1), z }, look: { x: s.ball.x + ux * 60, y: s.ball.y + 3, z: s.ball.z + uz * 60 }, fov: 42, kind: 'own' };
    }
    if (!s.putting && total >= SHORT) this.far = this.choose(f, s, total);
  }
  private choose(f: Flight, s: Setting, total: number): { at: Eye; kind: Far; from: number } | null {
    const c = this.course, L = f.landing, end = f.path[f.path.length - 1], ux = (L.x - s.ball.x) / total, uz = (L.z - s.ball.z) / total, mid = c.hole.centre, home = gap(end, mid) < 32 || gap(L, mid) < 26, focus = home ? mid : { x: mix(L.x, end.x, 0.5), z: mix(L.z, end.z, 0.5) };
    const ground = (x: number, z: number) => Math.max(c.height(x, z), c.waterLevel(x, z)), at = (on: number, right: number, up: number): Eye => { const x = focus.x + ux * on - uz * right, z = focus.z + uz * on + ux * right; return { x, y: Math.max(ground(x, z), ground(focus.x, focus.z) - 2) + up, z }; };
    const l = { x: L.x, y: c.height(L.x, L.z) + 0.7, z: L.z }, e = { x: end.x, y: Math.max(end.y, c.height(end.x, end.z)) + 0.35, z: end.z }, late = f.path.filter((_, i) => i % 9 === 0 && i / 30 > f.hang * 0.5 && i / 30 < f.hang - 0.15);
    const clear = (p: Eye, how: 'low' | 'high' | 'air'): boolean => this.fits(p, how) && sees(c, p, l) && sees(c, p, e) && !f.taken?.(p) && late.filter((q) => sees(c, p, q)).length >= late.length * 0.65;
    // Which side of the hole there is more to look at from: with the green beyond the ball.
    const first = (L.x - c.hole.centre.x) * -uz + (L.z - c.hole.centre.z) * ux > 0 ? -1 : 1, sides = chance(s.seed, 2) < 0.5 && home ? [-first, first] : [first, -first], all = (ons: number[], rights: number[], up: number): Eye[] => ons.flatMap((on) => rights.flatMap((r) => sides.map((k) => at(on, r * k, up))));
    // The middle of a flight is where a ball seems to hang: near its line it hardly moves against the sky. Cameras to the side of it and above it show its speed, so they come first.
    const upright = this.rig.aspect < 1, near = this.near!.kind, wet = [0, 1, 2, 3, 4, 5, 6, 7].some((i) => c.fields.water.bilinear(focus.x + Math.sin(i * 0.785) * 24, focus.z + Math.cos(i * 0.785) * 24) > 0), drop = s.ball.y - c.height(focus.x, focus.z);
    const plans: { kind: Far; like: number; spots: () => Eye[]; how: 'low' | 'high' | 'air' }[] = home ? [
      { kind: 'tower', like: upright ? 0.7 : 0.9, how: 'high', spots: () => [...(f.posts ?? []).filter((p) => gap(p, focus) < 85), ...all([30, 24, 36], [18, 24, 12], 7)] },
      { kind: 'cross', like: 1, how: 'high', spots: () => all([6, -4, 14], [38, 30, 46], 5) },
      { kind: 'ground', like: 0.5, how: 'low', spots: () => all([20, 25, 16], [13, 18, 9], 1.75) },
      { kind: 'drone', like: wet ? 1.1 : 0.75, how: 'air', spots: () => all([-46, -56], [24, 34], 27) },
      // The long lens from the tee, which is how a par 3 over water or down a hill is always shown.
      ...(near === 'high' || near === 'line' ? [{ kind: 'tee' as const, like: total > 230 ? -2 : (s.tee ? 0.8 : 0.45) - (near === 'line' ? 0.3 : 0) + (wet ? 0.25 : 0) + (drop > 8 ? 0.35 : 0), how: 'high' as const, spots: () => [this.near!.at] }] : []),
    ] : [
      { kind: 'tower', like: upright ? 0.6 : 0.8, how: 'high', spots: () => [...(f.posts ?? []).filter((p) => gap(p, focus) < 85), ...all([48, 38, 60], [30, 24, 38], 8)] },
      { kind: 'cross', like: 1.05, how: 'high', spots: () => all([12, 2, 22], [46, 38, 56], 6) },
      { kind: 'ground', like: 0.55, how: 'low', spots: () => all([32, 40, 25], [15, 20, 11], 1.75) },
      { kind: 'drone', like: s.par === 5 || wet ? 1.15 : 0.9, how: 'air', spots: () => all([-62, -74], [20, 30], 32) },
    ];
    // Never the same camera twice running when another will do.
    const order = plans.map((p, i) => ({ ...p, like: p.like + chance(s.seed, 10 + i) * 0.8 - (p.kind === this.last[0] ? 0.7 : p.kind === this.last[1] ? 0.3 : 0) })).filter((p) => p.like > -0.5 && (p.kind !== 'drone' || near !== 'face')).sort((a, b) => b.like - a.like);
    for (const p of order) { const spot = p.spots().find((q) => (p.kind === 'tee' ? sees(c, q, l) && sees(c, q, e) : clear(q, p.how))); if (spot) { 
      this.last = [p.kind, ...this.last.slice(0, 1)]; let from = p.kind === 'tee' ? clamp(f.hang * 0.3, 0.9, 1.6) : near === 'face' ? 0.95 : clamp(f.hang * (p.kind === 'ground' ? 0.5 : p.kind === 'cross' ? 0.28 : 0.34), 0.9, p.kind === 'ground' ? 3 : 2);
      // Stays with the golfer until the ball and the place it will come down both fit in the next picture.
      if (p.kind !== 'tee' && p.kind !== 'cross' && near !== 'face') while (from < f.hang * (p.kind === 'tower' ? 0.44 : 0.52) && this.both(spot, l, f.path[Math.round(from * 30)] ?? e, 0.78) > WIDEST) from += 0.1;
      return { at: spot, kind: p.kind, from };
    } }
    return null;
  }

  /** Turns from what is being held no further than keeps `ball` inside the middle part of the picture, `zone` of the way to its edges. `low` is how far below the middle the thing held sits. */
  private frame(at: Eye, hold: Eye, ball: Eye, fov: number, zone: number, low = 0): Eye {
    const v = (this.rig.lens(fov) * RAD) / 2, h = Math.atan(Math.tan(v) * this.rig.aspect), dir = (p: Eye) => { const d = gap(p, at); return { yaw: Math.atan2(p.x - at.x, p.z - at.z), up: Math.atan2(p.y - at.y, d) }; }, a = dir(hold), b = dir(ball), over = (off: number, room: number) => off - clamp(off, -room, room);
    const yaw = a.yaw + over(turn(b.yaw - a.yaw), h * zone), level = a.up + v * low, up = clamp(level + over(b.up - level, v * zone), -1.45, 1.45), flat = Math.cos(up) * 100; return { x: at.x + Math.sin(yaw) * flat, y: at.y + Math.sin(up) * 100, z: at.z + Math.cos(yaw) * flat };
  }
  /** The lens that has both `a` and `b` in the picture. */
  private both(at: Eye, a: Eye, b: Eye, zone: number): number {
    const up = (p: Eye) => Math.atan2(p.y - at.y, gap(p, at)), v = Math.abs(up(a) - up(b)), h = Math.abs(turn(Math.atan2(a.x - at.x, a.z - at.z) - Math.atan2(b.x - at.x, b.z - at.z))), half = Math.max(v, h > 1.4 ? 9 : Math.atan(Math.tan(h) / this.rig.aspect)) / (1 + zone); return this.rig.unlens((half * 2) / RAD);
  }

  /** Follows the ball. `time` is seconds since it was struck. False when there is nothing to follow it with. */
  film(dt: number, ball: V3, time: number, moving: boolean): boolean {
    const n = this.near, f = this.flight, s = this.set; if (n && !f) return this.address(dt); if (!n || !f || !s) return false; const c = this.course, far = this.far, pin = c.pin, on = far && time >= far.from ? 'far' : 'near';
    if (!this.seen || on !== this.cutTo) { const was = this.seen; this.seen = true; this.cutTo = on; if (on === 'far' && far!.kind === 'tee' && was) this.held = this.held ?? n.look; else { this.rig.cut(); this.held = null; } }
    if (on === 'near') {
      const at = n.at;
      if (s.putting || !far) {
        // One camera for the whole of a putt or a chip: it shows ball and flag together for as long as they fit.
        const k = n.kind === 'hole' ? 1 : clamp(gap(ball, s.ball) / 3, 0, 1), flag = { x: pin.x, y: c.height(pin.x, pin.z) + 0.3, z: pin.z }, goal = { x: mix(ball.x, flag.x, 0.4), y: mix(ball.y, flag.y, 0.4) + (n.kind === 'hole' ? 0.1 : 0), z: mix(ball.z, flag.z, 0.4) }, d = Math.max(3, gap(at, ball)), least = clamp((Math.atan(1.5 / d) * 2) / RAD, 9, 34);
        const fov = n.kind === 'hole' && time < 0.7 ? n.fov : clamp(Math.max(this.both(at, ball, flag, 0.5), least), least, n.kind === 'hole' ? Math.max(n.fov, 30) : 44), held = n.kind === 'hole' && time < 0.7 ? n.look : { x: mix(n.look.x, goal.x, k), y: mix(n.look.y, goal.y, k), z: mix(n.look.z, goal.z, k) };
        this.rig.put(at.x, at.y, at.z, this.frame(at, held, ball, this.fov, n.kind === 'hole' && time < 0.7 ? 0.95 : 0.7), fov); this.fov = fov; this.rig.update(dt, 1.6, 5); return true;
      }
      // From the side the picture stays on the swing, and the ball is simply gone.
      if (n.kind === 'face') { this.rig.put(at.x, at.y, at.z, n.look, n.fov); this.rig.update(dt, 8, 8); return true; }
      this.held = this.frame(at, n.look, ball, n.fov, 0.72); this.rig.put(at.x, at.y, at.z, this.held, n.fov); this.rig.update(dt, 8, 12); return true;
    }
    const at = far!.at, down = time - f.hang, L = f.landing, land = { x: L.x, y: c.height(L.x, L.z) + 0.8, z: L.z }, low = far!.kind === 'drone' ? 0 : 0.3, home = gap(ball, pin) < 28 || gap(L, c.hole.centre) < 26, flag = { x: pin.x, y: c.height(pin.x, pin.z) + 0.9, z: pin.z };
    const goal = home ? { x: mix(land.x, flag.x, 0.4), y: mix(land.y, flag.y, 0.4), z: mix(land.z, flag.z, 0.4) } : land, d = gap(at, goal);
    if (down < 0) {
      const wide = (Math.atan((home ? 9 : far!.kind === 'drone' ? 21 : 11) / d) * 2) / RAD, need = Math.max(wide, home ? this.both(at, land, flag, 0.1) : 0), fit = clamp(this.both(at, goal, ball, 0.78), need, Math.max(need, far!.kind === 'tee' ? n.fov : WIDEST));
      this.held = this.frame(at, goal, ball, fit, this.rig.aspect < 1 ? 0.6 : 0.8, low); this.fov = fit; this.rig.put(at.x, at.y, at.z, this.held, fit); this.rig.update(dt, far!.kind === 'tee' ? 1.8 : 3, far!.kind === 'tee' ? 4 : 12); return true;
    }
    // Down: with the ball as it bounds and runs, then close in on where it lies, keeping the flag when it is near.
    const close = home && gap(ball, pin) < 22, spot = close ? { x: mix(ball.x, flag.x, 0.42), y: mix(ball.y, flag.y, 0.42), z: mix(ball.z, flag.z, 0.42) } : ball, k = clamp(down / 0.9, 0, 1), hold = { x: mix(goal.x, spot.x, k), y: mix(goal.y, spot.y, k), z: mix(goal.z, spot.z, k) };
    const tight = (Math.atan((far!.kind === 'drone' && !home ? 15 : moving ? 6.5 : home ? 3.2 : 5) / Math.max(4, gap(at, ball))) * 2) / RAD, fov = clamp(close ? Math.max(tight, this.both(at, ball, flag, 0.45)) : tight, 5, 40); this.fov = fov;
    this.rig.put(at.x, at.y, at.z, this.frame(at, hold, ball, fov, 0.6, low), fov); this.rig.update(dt, 1.3, 9); return true;
  }
}
/** How far something is from the line between an eye and what it looks at. */
function off(t: Spot, a: Spot, b: Spot): number { const dx = b.x - a.x, dz = b.z - a.z, k = clamp(((t.x - a.x) * dx + (t.z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1); return Math.hypot(a.x + dx * k - t.x, a.z + dz * k - t.z); }
