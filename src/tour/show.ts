import { Golfer } from '../actors/golfer';
import type { Course } from '../course/course';
import { clockAt, type Weather } from '../course/weather';
import type { Sound } from '../game/audio';
import type { CameraRig } from '../game/camera';
import type { Caddie, Spot } from '../game/caddie';
import type { Options } from '../game/options';
import { holesOf, type Round } from '../game/round';
import { dealPins, nth, scoreName } from '../game/rules';
import type { Others } from '../people/others';
import { lookFor } from '../people/look';
import { BallSim } from '../physics/ball';
import { CLUBS, PUTTER } from '../physics/shot';
import { BALL_RADIUS, FOOT, YARD, rng, type V3 } from '../physics/types';
import type { View as WorldView } from '../render/view';
import { Broadcast, leaderboard, score, type Lower } from './broadcast';
import { CLASSIC, type TourEvent } from './events';
import { layOut, type Fan, type Ground } from './gallery';
import { Field, eventForTour, groundFor, newTour, pinsOn, placed, roundsOf, type Row, type Tour, type TourHole, dayOf } from './tournament';

/** What the cameras need to know about the shot being played. */
export interface Shot { ball: V3; from: V3; landing: Spot; putting: boolean; time: number; resting: boolean; moving: boolean }
/** How a shot turned out, for the crowd. `over` is the score against par once the ball is in. */
export interface Result { kind: 'holed' | 'lost' | 'shot'; gained: number; left: number; over: number; on: string }
type Eye = { x: number; y: number; z: number };
/** Something the television shows by itself, for so many seconds. `draw` places the camera, and `end` tidies up. */
interface Scene { seconds: number; start?(): void; draw(t: number, dt: number): void; end?(): void }

const ease = (t: number): number => t * t * (3 - 2 * t), mix = (a: number, b: number, k: number): number => a + (b - a) * k;
/** The holes of a course as a tournament counts them. */
export const tourHoles = (holes: Course['holes'], tee: string): TourHole[] => holes.map((h) => ({ par: h.par, yards: Math.round(h.length(tee) / YARD) }));

/** A tournament while it is being played: its field, the people who came to watch, and the television. */
export class Show {
  readonly event: TourEvent; readonly field: Field; readonly air: Broadcast; readonly holes: TourHole[];
  private ground: Ground | null = null; private readonly solids: Ground['stands'] = []; private rows: Row[] = [];
  private readonly seen = new Set<string>(); private shown = -1; private stories = 0;
  private scenes: Scene[] = []; private clock = 0; private begun = false;
  /** The rival on screen, and a ball of theirs. */
  private rival: Golfer | null = null; private stage: V3 | null = null;
  private eye: { a: Eye | null; b: Eye | null; tower: boolean; cut: boolean; low: Eye | null } | null = null; private cheer: { from: number; until: number; at: Eye; look: Eye } | null = null;
  private now = 0; private warned = false; private bumped = -9;

  constructor(readonly tour: Tour, private readonly course: Course, private readonly view: WorldView, private readonly others: Others, private readonly sound: Sound, private readonly rig: CameraRig, private readonly caddie: () => Caddie, private readonly options: Options, private readonly weather: () => Weather, open: () => void) {
    this.event = eventForTour(tour); this.holes = tourHoles(course.holes, tour.tee); this.field = new Field(this.event, this.holes, tour); this.air = new Broadcast(this.event, this.me, this.holes.length, open); view.tracer.colour = this.options.tv === 'off' ? null : this.event.mark;
    // A canvas does not wait for its lettering, so the boards are written again once it is here.
    if (this.event.classic) void Promise.all(['700', 'italic 700'].map((f) => document.fonts.load(`${f} 40px ${CLASSIC}`))).then(() => { if (this.ground) this.post(); }, () => undefined);
  }
  get me(): string { return this.tour.career?.name || this.options.name || 'You'; }
  /** Today's round, drawn the first time it is asked for. */
  get round(): Round {
    const t = this.tour; if (t.round) return t.round; const level = pinsOn(this.event, t.day);
    // Every hole draws once for the whole tournament, so its pin is never in the same place on two days.
    return t.round = { player: t.player, part: 'all', tee: t.tee, scores: [], level, ground: groundFor(this.event), day: dayOf(t, t.day, this.field.tee, this.course.holes.length), pins: dealPins(holesOf(this.course.holes, 'all'), level, rng(t.seed + 3)) };
  }
  get last(): boolean { return this.course.hole === this.course.holes[this.course.holes.length - 1]; }
  /** "Round 2 of 4", or what stands in for it. Nothing when there is only the one. */
  get title(): string { const t = this.tour, n = this.event.rounds; return t.extra ? 'Playoff' : n === 1 ? '' : t.day === n - 1 ? 'Final round' : `Round ${t.day + 1} of ${n}`; }
  get heading(): string { return `${this.event.name}${this.title && `, ${this.title.toLowerCase()}`}`; }
  /** The same tournament again, with somebody else's luck. */
  again(seed: number): Tour { const t = this.tour; return newTour(t.course, this.event, t, this.holes, seed); }

  // -------------------------------------------------------------- the leaderboard

  board(part = 0, all = false): Row[] { return this.field.board(this.round.scores, part, all); }
  /** The final board after a playoff, which leaves one of those who tied in front. */
  settled(x: { what: string; winner: string }): Row[] { const rows = this.board(0, true), first = rows.filter((r) => r.place === 1), best = first.find((r) => (x.what === 'won' ? r.you : r.name === x.winner))!; for (const r of first) { r.place = r === best ? 1 : 2; r.tied = r !== best && first.length > 2; } return [best, ...rows.filter((r) => r !== best)]; }
  get place(): Row { return this.rows.find((r) => r.you)!; }
  /** Works the leaderboard out afresh and puts it up everywhere. `part` is how much of the hole has been played. */
  post(part = 0): void {
    this.rows = this.board(part); this.air.board(this.rows); const n = this.holes.length, at = this.rows.findIndex((r) => r.you), top = this.rows.slice(0, 7); if (at > 6) top[6] = this.rows[at];
    this.others.gallery.post(this.event, top.map((r) => ({ place: placed(r), name: r.you ? this.me : r.short, total: score(r.total), thru: r.thru >= n ? 'F' : r.thru ? String(r.thru) : '–', you: r.you })));
  }
  table(n = Infinity, line: number | null = null, rows = this.rows): HTMLElement { return leaderboard(rows, this.me, this.event, n, line, this.holes.length); }
  /** How exciting it is to watch the player, from 0 to 1: close to the lead, and late in the day. */
  private get heat(): number { const me = this.place, lead = Math.min(...this.rows.map((r) => r.total)), near = Math.max(0, 1 - (me.total - lead) / 9), late = this.round.scores.length / this.holes.length; return Math.min(1, near * (0.55 + 0.35 * late + 0.1 * (this.tour.day / Math.max(1, this.event.rounds - 1)))); }

  // -------------------------------------------------------------- the crowd

  /** Puts up the hole in play: people, ropes, stands and boards. */
  hole(): void {
    this.strike(); const c = this.course, h = c.hole, g = this.ground = layOut(c, h, h.tee(this.tour.tee), this.event.tier, this.last, this.tour.seed), { gallery } = this.others;
    for (const s of g.stands) { c.structures.add(s); this.solids.push(s); } gallery.set(g, c, this.event); this.post(); gallery.fill(0.55 + 0.45 * this.heat); this.eye = null; this.cheer = null; this.view.relight();
  }
  /** Takes it all down again. */
  strike(): void { for (const s of this.solids) this.course.structures.remove(s); this.solids.length = 0; this.others.gallery.set(null, this.course, this.event); this.ground = null; }
  get size(): number { return this.ground ? this.others.gallery.crowd.length : 0; }
  /** Somewhere to stand, and to leave the cart. */
  room(ball: Spot, aim: number, cart: Spot): void { const { gallery } = this.others; if (!this.ground) return; const a = gallery.part(ball.x, ball.z, aim, (x, z) => this.course.height(x, z)), b = gallery.empty(cart.x, cart.z, 1.7); if (a || b) this.view.relight(); }
  near(p: Spot, r: number): Fan[] { return this.ground ? this.others.gallery.about(p.x, p.z, r) : []; }
  /** Whether a spot is in, on or right up against one of the stands. */
  stands(p: Spot): boolean { return this.solids.some((s) => s.top(p.x, p.z) !== null || [0, 1, 2, 3, 4, 5, 6, 7].some((i) => s.top(p.x + Math.sin(i * 0.785) * 0.9, p.z + Math.cos(i * 0.785) * 0.9) !== null)); }
  nameOf(f: Fan): string { return lookFor(900 + f.look).name; }
  knock(f: Fan, vx: number, vz: number): void { this.others.gallery.topple(f, vx, vz); this.air.stir('hit', 3); }
  /** The first of the crowd that a ball met on its way from `a` to `b`. */
  meet(a: V3, b: V3): Fan | null {
    if (!this.ground || b.y - this.course.height(b.x, b.z) > 14) return null; const r = Math.hypot(b.x - a.x, b.z - a.z) + 0.6;
    for (const f of this.near(b, r)) { const dx = b.x - a.x, dz = b.z - a.z, l = dx * dx + dz * dz || 1, k = Math.max(0, Math.min(1, ((f.x - a.x) * dx + (f.z - a.z) * dz) / l)), y = a.y + (b.y - a.y) * k - f.y; if (Math.hypot(a.x + dx * k - f.x, a.z + dz * k - f.z) < 0.27 && y > 0 && y < (f.how === 'stands' ? 1.72 : 1.25) * f.tall) return f; }
    return null;
  }
  /** Somebody the cart has just run into. */
  bump(cart: Spot, speed: number): Fan | null { if (this.now - this.bumped < 0.25 || speed < 2.4) return null; const f = this.near(cart, 1.5).find((q) => q.how !== 'seat' && Math.hypot(q.x - cart.x, q.z - cart.z) < 1.4) ?? null; if (f) this.bumped = this.now; return f; }

  /** The crowd's opinion of a shot. Returns how much longer to stay with it. */
  react(r: Result, taken: number, now: number): number {
    const { gallery } = this.others, big = Math.min(1, this.size / 260), loud = this.event.tier === 'local' ? 0 : big, fine = r.kind === 'holed' ? (r.over < 0 ? 1 : r.over === 0 ? 0.55 : 0.3) : r.kind === 'lost' ? -1 : Math.max(-1, Math.min(1, r.gained * 1.6 + (r.on === 'green' && r.left < 3.5 ? 0.35 : 0)));
    if (fine > 0.18) { gallery.applaud(Math.min(1, 0.45 + fine * 0.55), fine > 0.62 ? (fine - 0.5) * 1.3 : 0, 2.2 + fine * 2.6); this.sound.applause(big, fine); } else if (fine < -0.35) this.sound.groan(loud, r.kind === 'lost' ? 1 : -fine);
    this.air.stir(r.kind === 'lost' ? 'wet' : fine > 0.3 ? 'good' : fine < -0.3 ? 'bad' : 'swing', fine > 0.6 || r.kind === 'lost' ? 4 : 2);
    const left = r.kind === 'holed' ? `${scoreName(taken, this.course.hole.par)} on the ${nth(this.course.hole.number)}` : r.kind === 'lost' ? `Penalty stroke on the ${nth(this.course.hole.number)}` : `${far(r.left, r.on)} left after ${taken}`;
    this.strip({ line: left }, r.kind === 'holed' ? r.over : 0); if (this.options.tv === 'off' || r.kind !== 'holed' || r.over >= 0) return 0;
    const at = this.crowdShot(); if (!at) return 1; this.cheer = { ...at, from: now + 1.3, until: now + 4.4 }; return 2.3;
  }
  /** A good look at the people nearest the green: a full row of seats, or the thickest of the crowd on foot. */
  private crowdShot(): { at: Eye; look: Eye } | null {
    const fans = this.others.gallery.crowd.filter((f) => Math.hypot(f.x - this.course.hole.centre.x, f.z - this.course.hole.centre.z) < 75); if (!fans.length) return null; let best: Fan | null = null, most = 0;
    for (let i = 0; i < Math.min(26, fans.length); i++) { const f = fans[Math.floor((i / Math.min(26, fans.length)) * fans.length)], n = fans.filter((q) => Math.hypot(q.x - f.x, q.z - f.z) < 5).length; if (n > most) { most = n; best = f; } }
    const f = best!, close = fans.filter((q) => Math.hypot(q.x - f.x, q.z - f.z) < 5), mean = (k: 'x' | 'y' | 'z') => close.reduce((n, q) => n + q[k], 0) / close.length, look = { x: mean('x'), y: mean('y') + 1.1, z: mean('z') }, back = close.length < 6 ? 6 : 12.5;
    const yaw = Math.atan2(this.course.hole.centre.x - look.x, this.course.hole.centre.z - look.z); for (const a of [0.35, -0.35, 0.8, -0.8, 0]) { const x = look.x + Math.sin(yaw + a) * back, z = look.z + Math.cos(yaw + a) * back, at = { x, y: Math.max(this.course.height(x, z) + 1.7, look.y + 0.5), z }; if (this.sees(at, look)) return { at, look }; } return null;
  }

  // -------------------------------------------------------------- television

  /** The strip with the player on it. `extra` counts strokes that are not on the card yet. */
  strip(l: { line: string }, extra = 0): void { if (this.options.tv === 'off') return; const me = this.place, total = me.total + extra, place = extra ? undefined : placed(me); this.air.strip({ name: this.me, place, total, line: l.line } satisfies Lower); }
  /** The player is about to hit. */
  strikes(taken: number, left: number, on: string, shot: { putting: boolean }): void { this.eye = null; this.warned = false; this.cheer = null; this.air.stir('swing', 1); if (this.options.tv === 'off') return; this.air.filming(true); this.strip({ line: `${shot.putting ? 'Putting' : `Stroke ${taken}`}, ${far(left, on)} to the hole` }); }
  /** Back to the player's own eyes. */
  hand(): void { this.others.gallery.close = false; this.eye = null; this.cheer = null; this.air.filming(false); }

  /** True when nothing stands between an eye and what it looks at. */
  private sees(from: Eye, to: Eye): boolean {
    const c = this.course, d = Math.hypot(to.x - from.x, to.z - from.z), n = Math.max(2, Math.ceil(d / 2.5)); if (c.structures.near(from.x, from.z) && c.structures.ceiling(from.x, from.z, from.y - 1.5) < from.y + 3) return false;
    for (let i = 0; i < n; i++) { const k = i / n, x = mix(from.x, to.x, k), y = mix(from.y, to.y, k), z = mix(from.z, to.z, k); if (c.height(x, z) > y - 0.15) return false; const s = c.structures.floor(x, z, 1e6); if (s && s.y > y && i) return false; if (c.treesNear(x, z).some((t) => { const q = Math.hypot(t.x - x, t.z - z), base = c.height(t.x, t.z); return q < t.trunkRadius + 0.4 || (q < t.canopyRadius + (i ? 0 : 1.5) && y > base + t.canopyBottom - 0.4 && y < base + t.canopyTop + 0.4); })) return false; }
    return true;
  }
  private wobble(p: Eye, k: number): Eye { const t = this.now; return { x: p.x + (Math.sin(t * 1.7) + Math.sin(t * 2.9 + 1) * 0.6) * k, y: p.y + (Math.sin(t * 2.3 + 2) + Math.sin(t * 3.7) * 0.5) * k * 0.7, z: p.z + Math.cos(t * 1.3) * k }; }
  /** Follows a shot from the cameras of whoever is showing it. False leaves it to the game's own. */
  film(dt: number, s: Shot): boolean {
    if (this.options.tv === 'off') return false; const c = this.course, phone = this.event.tier === 'local', p = s.ball, tall = innerWidth < innerHeight;
    const k = this.cheer; if (k && s.resting && this.now > k.from) { if (this.now > k.until) { this.cheer = null; this.others.gallery.close = false; } else { this.others.gallery.close = true; if (this.clock !== -1) { this.clock = -1; this.rig.cut(); } const t = this.now - k.from, dx = (k.look.x - k.at.x) * t * 0.012, dz = (k.look.z - k.at.z) * t * 0.012; this.rig.put(k.at.x + dx, k.at.y, k.at.z + dz, phone ? this.wobble(k.look, 0.05) : k.look, 40); this.rig.update(dt, 9, 9); return true; } } this.clock = 0;
    const total = Math.hypot(s.landing.x - s.from.x, s.landing.z - s.from.z), gone = Math.hypot(p.x - s.from.x, p.z - s.from.z);
    if (s.putting) {
      const pin = c.pin, d = Math.hypot(pin.x - s.from.x, pin.z - s.from.z); if (d < 4) return false;
      // Low behind the hole, with the golfer beyond and the ball coming.
      if (!this.eye) { const ux = (pin.x - s.from.x) / d, uz = (pin.z - s.from.z) / d, spots = [0.5, -0.5, 1, -1].map((side) => { const x = pin.x + ux * 3.1 - uz * side, z = pin.z + uz * 3.1 + ux * side; return { x, y: c.height(x, z) + 0.75, z }; }); this.eye = { a: null, b: null, tower: false, cut: false, low: spots.find((q) => this.sees(q, { x: s.from.x, y: s.from.y + 0.7, z: s.from.z })) ?? null }; if (this.eye.low) this.rig.cut(); }
      const e = this.eye.low; if (!e) return false; const near = Math.hypot(p.x - pin.x, p.z - pin.z), on = tall ? 0.45 : 0.75, look = { x: mix(pin.x, p.x, on), y: p.y + Math.min(0.55, near * 0.05), z: mix(pin.z, p.z, on) }; this.rig.put(e.x, e.y, e.z, phone ? this.wobble(look, 0.02) : look, Math.max(24, Math.min(46, 56 - d * 1.6))); this.rig.update(dt, 3, 7); return true;
    }
    if (total < 45) return false;
    if (!this.eye) {
      const ux = (s.landing.x - s.from.x) / total, uz = (s.landing.z - s.from.z) / total, back = this.rig.room(s.from, ux, uz, phone ? 5.6 : tall ? 8 : 7.2, 0.5), x = s.from.x - ux * back - uz * (phone ? 1.4 : 0.6), z = s.from.z - uz * back + ux * (phone ? 1.4 : 0.6), up = Math.max(s.from.y + (phone ? 1.75 : 3.3), c.height(x, z) + 1.2), a = { x, y: up, z };
      const land = { x: s.landing.x, y: c.height(s.landing.x, s.landing.z) + 1, z: s.landing.z }, t = this.ground?.tower, spot = (x1: number, z1: number, h: number) => ({ x: x1, y: c.height(x1, z1) + h, z: z1 }), list: { at: Eye; tower: boolean }[] = [], high = this.event.tier === 'regional' ? 3.4 : 5.6;
      if (t && Math.hypot(t.x - land.x, t.z - land.z) < 85) list.push({ at: { x: t.x + Math.sin(t.yaw) * 1.7, y: t.y + high + 1.35, z: t.z + Math.cos(t.yaw) * 1.7 }, tower: true });
      const third = this.ground?.tripod; if (third && Math.hypot(third.x - land.x, third.z - land.z) < 60) list.push({ at: { x: third.x, y: third.y + 1.55, z: third.z }, tower: true });
      for (const on of [26, 34, 18]) for (const side of [11, -11]) list.push({ at: spot(land.x + ux * on - uz * side, land.z + uz * on + ux * side, phone ? 1.7 : 4.2), tower: false });
      const b = list.find((q) => this.sees(q.at, land) && this.sees(q.at, { x: land.x - ux * 8, y: land.y + 7, z: land.z - uz * 8 }) && !this.near(q.at, 1.6).length); this.eye = { a: this.sees(a, { x: s.from.x, y: s.from.y + 1.2, z: s.from.z }) ? a : null, b: b?.at ?? null, tower: !!b?.tower, cut: false, low: null }; if (this.eye.a) this.rig.cut();
    }
    const e = this.eye; if (gone < total * 0.56) { if (!e.a) return false; const zoom = phone ? Math.max(30, 48 - gone * 0.12) : Math.max(tall ? 26 : 19, 46 - gone * 0.2), high = Math.atan2(p.y - e.a.y, Math.max(1, Math.hypot(p.x - e.a.x, p.z - e.a.z))) - ((zoom * Math.PI) / 180) * (tall ? 0.42 : 0.33), d0 = Math.hypot(p.x - e.a.x, p.z - e.a.z), eyes = { x: p.x, y: gone < 6 ? p.y : Math.min(p.y, e.a.y + Math.tan(Math.max(0.02, high)) * d0), z: p.z }; // The ball rides high in the picture, with some of the course below it.
      this.rig.put(e.a.x, e.a.y, e.a.z, phone ? this.wobble(eyes, 0.05 + gone * 0.004) : eyes, zoom); this.rig.update(dt, 2, s.time < 0.5 ? 4 : 11); return true; }
    if (!e.b) return false; if (!e.cut) { e.cut = true; this.rig.cut(); }
    const d = Math.hypot(p.x - e.b.x, p.z - e.b.z), wide = p.y - c.height(p.x, p.z) > 4 ? 15 : s.moving ? 9 : 6.5, fov = Math.max(phone ? 26 : 9, Math.min(46, (2 * Math.atan(wide / Math.max(4, d)) * 180) / Math.PI)); this.rig.put(e.b.x, e.b.y, e.b.z, phone ? this.wobble(p, 0.04 + d * 0.002) : p, fov); this.rig.update(dt, 1.6, 12); return true;
  }

  // ---------------------------------------------------- what happens between shots

  /** Lines up what the television shows before a hole. False when there is nothing. */
  open(from: V3): boolean {
    const n = this.tour.extra ? 100 + this.tour.extra.played : this.round.scores.length; if (this.options.tv !== 'full' || this.shown === n) return false; this.shown = n; this.scenes = [];
    const story = n && n < 100 && n - this.stories > 1 ? this.story(n) : null; if (story) { this.stories = n; this.scenes.push(story); } this.scenes.push(this.event.tier === 'local' ? this.stroll(from) : this.flyover(from)); this.begun = false; this.air.filming(true, true); this.air.stir('hello', 2); return true;
  }
  /** Plays whatever is lined up. False once it is over. */
  play(dt: number): boolean {
    const s = this.scenes[0]; if (!s) return false; if (!this.begun) { this.begun = true; this.clock = 0; s.start?.(); this.rig.cut(); } this.clock += dt; s.draw(Math.min(1, this.clock / s.seconds), dt); this.rig.update(dt, 60, 60);
    if (this.clock < s.seconds) return true; s.end?.(); this.scenes.shift(); this.begun = false; if (this.scenes.length) return true; this.air.filming(false); return false;
  }
  /** Goes straight to the player. */
  skip(): void { if (this.begun) this.scenes[0]?.end?.(); this.scenes = []; this.begun = false; this.air.filming(false); }
  /** The ball the cameras are on, when it is not the player's. */
  get staged(): V3 | null { return this.stage; }

  private get facts(): { over: string; title: string; facts: string[] } { const h = this.course.hole, wind = Math.round(this.weather().mph); return { over: this.heading, title: h.name ? `${nth(h.number)}, ${h.name}` : `${nth(h.number)} hole`, facts: [`Par ${h.par}`, `${this.holes[this.course.holes.indexOf(h)].yards} yards`, wind ? `Wind ${wind} mph` : 'No wind'] }; }
  /** From above the tee to the green along the line of the hole. */
  private flyover(from: V3): Scene {
    const c = this.course, h = c.hole, total = h.total, begin = Math.max(0, h.progress(from) - 6), end = Math.max(begin + 20, total - 62), y0 = from.y + 10, y1 = c.height(h.centre.x, h.centre.z) + 15, smooth = (s: number) => { let x = 0, z = 0; for (let i = -3; i <= 3; i++) { const p = h.point(Math.max(0, Math.min(total, s + i * 11))); x += p.x / 7; z += p.z / 7; } return { x, z }; };
    // High enough to clear whatever stands on the line.
    let clear = 0; for (let k = 0; k <= 24; k++) { const p = smooth(mix(begin, end, k / 24)), y = mix(y0, y1, k / 24); for (const t of c.treesNear(p.x, p.z)) if (Math.hypot(t.x - p.x, t.z - p.z) < t.canopyRadius + 3) clear = Math.max(clear, c.height(t.x, t.z) + t.canopyTop + 3 - y); clear = Math.max(clear, c.height(p.x, p.z) + 9 - y); } clear = Math.min(24, clear);
    return { seconds: Math.min(7.2, 4.4 + total / 190), start: () => { this.air.card(this.facts); },
      draw: (t) => { const k = ease(t), p = smooth(mix(begin, end, k)), q = smooth(Math.min(total, mix(begin, end, k) + 85)), g = c.height(q.x, q.z), y = mix(y0, y1, k) + clear * Math.sin(Math.PI * Math.min(1, k * 1.2 + 0.05)) ** 0.5; this.rig.put(p.x, y, p.z, { x: q.x, y: mix(g + 1, c.height(h.centre.x, h.centre.z) + 1, k), z: q.z }, 52); if (t > 0.72 && !this.named) { this.named = true; this.air.card(null); this.strip({ line: this.standing }); } }, end: () => { this.named = false; } };
  }
  private named = false;
  private get standing(): string { const me = this.place, lead = this.rows.find((r) => !r.you)!, d = me.total - lead.total; return this.tour.extra ? 'Sudden death' : me.thru === 0 && !this.tour.day ? 'Teeing off' : d < 0 ? `Leads by ${-d}` : d === 0 ? 'Shares the lead' : `${d} back of ${lead.short}`; }
  /** Somebody's phone, held up beside the tee. */
  private stroll(from: V3): Scene {
    const c = this.course, h = c.hole, a = h.heading(from), fx = Math.sin(a), fz = -Math.cos(a), at = (on: number, off: number) => ({ x: from.x + fx * on - fz * off, z: from.z + fz * on + fx * off }), back = this.rig.room(from, fx, fz, 7.5, 1.8), aim = this.course.hole.toward(from, 150);
    return { seconds: 4.6, start: () => { this.air.card(this.facts); }, draw: (t) => { const p = at(mix(-back, -back + 2.2, t), 1.8 - t * 0.5), side = at(6, 9 * (1 - ease(Math.min(1, t * 1.6)))), k = ease(Math.min(1, t * 1.5)), look = { x: mix(side.x, aim.x, k), y: mix(from.y + 1, c.height(aim.x, aim.z) + 3, k), z: mix(side.z, aim.z, k) }, d = Math.hypot(look.x - p.x, look.z - p.z); this.rig.put(p.x, Math.max(from.y, c.height(p.x, p.z)) + 1.65 + Math.abs(Math.sin(this.now * 5.2)) * 0.03, p.z, this.wobble(look, d * 0.006), 54); } };
  }
  /** A rival near the top of the board, holing out on this green a few minutes ago for the score on their card. */
  private story(n: number): Scene | null {
    const day = this.tour.day, par = this.holes[n].par, pick = this.rows.filter((r) => !r.you && r.place <= 10 && r.thru > n && !this.seen.has(`${r.id} ${n}`)).map((row) => ({ row, q: this.field.rivals.find((x) => x.id === row.id)! })).map((x) => ({ ...x, s: x.q.cards[day][n] })).filter((x) => Math.abs(x.s - par) <= 2).sort((a, b) => worth(b.s - par, b.row.place) - worth(a.s - par, a.row.place))[0]; if (!pick) return null;
    const putt = this.holed(pick.q.id + n * 41); if (!putt) return null; const { row, s } = pick, c = this.course, from = putt.path[0], pin = c.pin, d = Math.hypot(pin.x - from.x, pin.z - from.z), ux = (pin.x - from.x) / d, uz = (pin.z - from.z) / d;
    const eyes = [1, -1].flatMap((side) => [0.5, 1.4].map((k) => { const over = innerWidth < innerHeight ? 0.9 : 2.4, x = pin.x + ux * 3 * k - uz * over * side, z = pin.z + uz * 3 * k + ux * over * side; return { x, y: c.height(x, z) + 1.35, z }; })), eye = eyes.find((e) => this.sees(e, { x: from.x, y: from.y + 1, z: from.z })); if (!eye) return null; this.seen.add(`${row.id} ${n}`);
    const reach = 0.35 + 0.65 * Math.min(1, d / 18), hit = Golfer.impact(true, reach), set = 1.1, roll = (putt.path.length - 1) / 60, tag = Array.from({ length: n + 1 }, (_, i) => pick.q.cards[day][i] - this.holes[i].par).reduce((x, y) => x + y, 0), rest = row.total - row.today, name = `${scoreName(s, par)} on the ${nth(c.hole.number)}`; let in_ = false, was = 0;
    return { seconds: set + hit + roll + 2.3, start: () => { this.rival?.dispose(); if (this.rival) this.view.scene.remove(this.rival.group); const g = this.rival = this.others.person(lookFor(row.who + 1)); this.view.scene.add(g.group); this.stage = { ...from }; this.air.strip({ name: row.name, from: row.from, total: rest + tag - (s - par), line: `Moments ago on the ${nth(c.hole.number)}, ${far(d, 'green')} for ${scoreName(s, par).toLowerCase()}` }); },
      draw: (_, dt) => {
        const t = this.clock, swing = t < set ? null : t - set, on = Math.max(0, Math.min(putt.path.length - 1, Math.floor((t - set - hit) * 60))), p = putt.path[on]; this.stage = { ...p }; this.rival!.play(dt, PUTTER.id, PUTTER.loft, from, putt.aim, reach, swing, 0); if (was < set + hit && t >= set + hit) this.sound.putt(1.8, from); was = t;
        if (!in_ && on === putt.path.length - 1) { in_ = true; this.sound.cup(pin); const fine = s < par ? 1 : s === par ? 0.5 : 0.25; this.others.gallery.applaud(0.4 + fine * 0.6, fine > 0.9 ? 0.5 : 0, 3); this.sound.applause(Math.min(1, this.size / 260), fine); this.air.strip({ name: row.name, from: row.from, total: rest + tag, line: name }); this.air.stir('good', 2); }
        const tall = innerWidth < innerHeight, look = tall ? { x: (from.x + pin.x) / 2, y: from.y + 0.35, z: (from.z + pin.z) / 2 } : { x: mix(p.x, from.x, 0.3), y: p.y + 0.55, z: mix(p.z, from.z, 0.3) }; this.rig.put(eye.x, eye.y, eye.z, this.event.tier === 'local' ? this.wobble(look, 0.04) : look, Math.max(30, 50 - d * 1.2));
      }, end: () => { if (this.rival) { this.view.scene.remove(this.rival.group); this.rival.dispose(); this.rival = null; } this.stage = null; } };
  }
  /** A putt on this green that goes in, found by trying lines and paces the way a caddie would. */
  private holed(seed: number): { path: V3[]; aim: number } | null {
    const c = this.course, r = rng(seed), pin = c.pin, caddie = this.caddie(), cond = caddie.cond, putter = CLUBS.indexOf(PUTTER); if (putter < 0) return null;
    for (let tries = 0; tries < 8; tries++) {
      const a = r() * 6.283, d = 2.2 + r() * 4.2, x = pin.x + Math.sin(a) * d, z = pin.z + Math.cos(a) * d; if (c.surface(x, z) !== 'green' || c.surface(x + Math.sin(a), z + Math.cos(a)) !== 'green') continue; const start = c.height(x, z) + BALL_RADIUS, lie = { surface: 'green' } as Parameters<Caddie['firstGuess']>[1], guess = caddie.firstGuess({ x, z }, lie), straight = caddie.headingTo({ x, z }, pin);
      for (const pace of [1.12, 1.25, 1, 1.4, 0.88]) for (let k = 0; k < 17; k++) {
        const aim = straight + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.9, sim = new BallSim(c, cond, 5); sim.place(x, z); caddie.strike(sim, { ...guess, club: PUTTER, aim, pace: d * pace }, { x, z }, lie, PERFECT); const path: V3[] = [{ x, y: start, z }]; while (sim.moving && path.length < 600) { sim.advance(1 / 60); path.push({ ...sim.pos }); }
        if (sim.mode === 'holed') return { path, aim };
      }
    }
    return null;
  }

  /** Moves the crowd on. `ball` is what they are watching. */
  update(dt: number, ball: V3, live: boolean, landing: Spot | null): void {
    this.now += dt; this.air.update(dt); if (!this.ground) return; const { gallery } = this.others, p = this.stage ?? ball;
    // A ball coming down on people gives them a second or so to look after themselves.
    if (live && landing && !this.warned && Math.hypot(p.x - landing.x, p.z - landing.z) < 34) { this.warned = true; const f = this.near(landing, 7)[0]; if (f) { gallery.scatter(landing.x, landing.z, 9); this.sound.fore(f, 1); } }
    gallery.update(dt, p, live || !!this.stage, this.view.camera); this.sound.crowd(Math.min(1, this.size / 260) * (live ? 0.45 : 1), this.now);
  }
  close(): void { this.skip(); this.strike(); this.air.close(); this.sound.crowd(0, this.now); this.view.tracer.colour = null; }
  /** How many rounds there are to play in this one. */
  get rounds(): number { return roundsOf(this.event, this.tour.format); }
  /** Where a putt or a chip would be from: exported for the pause screen's line about today. */
  /** When the player goes off today, on the course's own clocks. */
  get teeTime(): string { return clockAt(this.course.data.id, this.round.day.start); }
  get summary(): string { const me = this.place; return `${this.title && `${this.title}. `}${me.place === 1 ? (me.tied ? 'You share the lead' : 'You lead') : `You are ${me.tied ? 'tied for ' : ''}${nth(me.place)}`} on ${me.total ? score(me.total) : 'level par'}.`; }
}
const PERFECT = { power: 0, face: 0, path: 0, strike: 1 };
const worth = (d: number, place: number): number => (d < 0 ? 3 - d : d > 0 ? 1.6 : 0.4) - place * 0.2;
const far = (d: number, on: string): string => (on === 'green' || d < 15 ? `${Math.max(1, Math.round(d / FOOT))} feet` : `${Math.round(d / YARD)} yards`);
