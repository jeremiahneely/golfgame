import { CustomBlending, DataTexture, LinearFilter, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, RGBAFormat, SrcColorFactor, Vector3, ZeroFactor } from 'three';
import { Cart, type Twin } from '../actors/cart';
import { walkingOnly } from '../course/walking';
import type { Short } from '../actors/finesse';
import { Golfer } from '../actors/golfer';
import type { Course } from '../course/course';
import type { Hole } from '../course/hole';
import { Track, type Shown, type Van } from '../net/friend';
import type { Link } from '../net/link';
import { carry } from '../net/voice';
import { standing, type Blow, type Member, type Move, type View } from '../net/protocol';
import { FALL, JOG, WALK, type Act, type Stroke } from '../people/acts';
import { Person, type Group } from '../people/field';
import { CREW_COLOURS, rowOf } from '../people/look';
import { playerBy } from '../physics/player';
import type { Others } from '../people/others';
import { CLUBS } from '../physics/shot';
import { YARD } from '../physics/types';
import type { View as WorldView } from '../render/view';
import type { Sound } from './audio';
import type { Solid } from './explore';
import type { Spot } from './caddie';
import { toPar } from './rules';

/** What the player is doing, for the friends to see. The party adds the time, and leaves out whatever has not changed. */
export type Doing = Omit<Move, 't' | 'c' | 'b' | 'd' | 'v'> & { v: NonNullable<Move['v']> | null; d: NonNullable<Move['d']>; c: NonNullable<Move['c']>; b: Move['b'] };
/** What the player's own cart is up to, for working out who it runs over. */
export interface Driving { x: number; z: number; vx: number; vz: number }
/** A friend's name and how they are getting on, for the corner of the screen. */
export interface Row { name: string; colour: string; note: string; score: string; away: boolean;
  /** In the voice call, and how. */
  voice?: 'muted' | 'open' | 'talking' }
/** A name to show over a friend's head. */
export interface Label { name: string; colour: string; x: number; y: number; z: number; far: number }

interface Mate { seat: number; name: string; person: Person; track: Track; shown: Shown | null; cart: Twin; shade: Mesh; struck: string; rammed: number; ran: number; ball: boolean; deaths: number; spite: number }

/** Milliseconds between messages while something moves. */
const EVERY = 125;
export const colourOf = (seat: number): string => `#${CREW_COLOURS[seat % CREW_COLOURS.length].toString(16).padStart(6, '0')}`;
const SHORTS: readonly string[] = ['chip', 'pitch', 'flop', 'splash'] satisfies Short['kind'][], round = (v: number, k = 100): number => Math.round(v * k) / k;

/** The friends in an online round: where they are, what they do to each other, and what the others get to hear. */
export class Party {
  readonly mates = new Map<number, Mate>();
  /** Which of the room's rounds this is. */
  readonly round: number;
  private readonly group: Group; private readonly barn = new Cart(); private readonly shadow = shade();
  private last: (Doing & { key: string; at: number }) | null = null; private force = true; private here = new Set<number>(); private asked = 0; private told = '';

  constructor(readonly link: Link, private readonly course: Course, private readonly view: WorldView, private readonly others: Others, private readonly sound: Sound) {
    this.round = link.view!.round; this.group = others.befriend(); others.balls = () => this.balls();
    link.onMove = (seat, m) => { const mate = this.mates.get(seat); if (!mate) return; mate.track.push(m, performance.now()); if (Array.isArray(m?.h) && m.h[0] === link.you && m.h[1] !== mate.spite) { mate.spite = m.h[1]; this.onSpite(seat); } }; this.sync(link.view!);
  }
  /** A friend has hit the drinks cart that this game is in charge of. */
  onSpite: (seat: number) => void = () => {};
  /** The drinks carts that friends' games are in charge of. */
  get vans(): Map<number, Van> { const out = new Map<number, Van>(); for (const m of this.mates.values()) if (m.shown?.van) out.set(m.seat, m.shown.van); return out; }
  /** Whether this player is the one whose drinks cart comes round by itself. */
  get host(): boolean { return this.link.view!.members.every((m) => m.seat >= this.link.you || !m.here); }
  get me(): Member { return this.link.mine!; }

  /** Makes sure everybody in the room is on the course, and nobody else. */
  sync(v: View): void {
    for (const m of v.members) {
      if (m.seat === this.link.you) continue; let mate = this.mates.get(m.seat);
      // Seen as whoever they have chosen to play.
      const row = rowOf(playerBy(m.golfer).id); if (mate && (mate.name !== m.name || mate.person.who !== row)) { this.drop(mate); mate = undefined; }
      if (!mate) {
        const cart = this.barn.twin(CREW_COLOURS[m.seat]), dark = new Mesh(SHEET, this.shadow); dark.renderOrder = -1; dark.layers.set(1); dark.visible = cart.group.visible = false; this.view.join(cart.group); this.view.scene.add(cart.group, dark);
        this.mates.set(m.seat, { seat: m.seat, name: m.name, person: new Person(row, this.group, m.name), track: new Track(), shown: null, cart, shade: dark, struck: '', rammed: 0, ran: 0, ball: false, deaths: m.deaths ?? 0, spite: 0 });
      } else { if ((m.deaths ?? 0) > mate.deaths) this.onDeath(m.name); mate.deaths = m.deaths ?? 0; }
      // Whoever has just arrived has seen nothing yet.
      if (m.here && !this.here.has(m.seat)) this.force = true;
    }
    this.here = new Set(v.members.filter((m) => m.here).map((m) => m.seat)); for (const mate of [...this.mates.values()]) if (!v.members.some((m) => m.seat === mate.seat)) this.drop(mate);
  }
  private drop(m: Mate): void { this.view.scene.remove(m.cart.group, m.shade); m.cart.dispose(); this.mates.delete(m.seat); this.others.seats.delete(m.person); this.group.people.splice(0, Infinity, ...this.group.people.filter((p) => p !== m.person)); }
  close(): void { this.link.voice.gather(); for (const m of [...this.mates.values()]) this.drop(m); this.shadow.map!.dispose(); this.shadow.dispose(); this.others.balls = () => []; this.others.clear(); this.link.onMove = () => {}; }

  // ------------------------------------------------------------------ friends

  /** Moves everybody to where they are now. */
  update(dt: number): void {
    const now = performance.now(), { people } = this.group; people.length = 0;
    for (const m of this.mates.values()) {
      const member = this.link.view?.members.find((q) => q.seat === m.seat), s = m.shown = member?.counts ? m.track.at(now) : null; m.cart.group.visible = m.shade.visible = false; if (!s) continue;
      if (!s.inside) people.push(m.person); this.place(m, s, dt); if (s.cart && !walkingOnly(this.course.data.id)) this.wheel(m, s.cart);
      const had = m.ball; m.ball = !!s.ball; if (had && !m.ball && s.over && Math.hypot(this.course.pin.x - s.x, this.course.pin.z - s.z) < 60) this.sound.cup(this.course.pin);
    }
  }
  /** Puts friends' voices where they are. `me` is where the golfer stands, however far off the camera is. */
  voices(me: Spot, inside: boolean, right: Spot, everywhere: boolean): void {
    for (const m of this.mates.values()) {
      if (!this.link.voice.joined(m.seat)) continue; const s = m.shown; if (!s) { this.link.voice.place(m.seat, 1, 0, false); continue; }
      const dx = s.x - me.x, dz = s.z - me.z, d = Math.hypot(dx, dz), walled = !everywhere && s.inside !== inside;
      this.link.voice.place(m.seat, everywhere ? 1 : carry(d) * (walled ? 0.35 : 1), d > 1 && !inside ? ((dx * right.x + dz * right.z) / d) * 0.6 : 0, walled);
    }
  }
  private place(m: Mate, s: Shown, dt: number): void {
    const p = m.person, over = s.over, rolled = !!over?.c.endsWith('~'), club = CLUBS.find((c) => c.id === (rolled ? over!.c.slice(0, -1) : over?.c)) ?? CLUBS.find((c) => c.id === '7i')!, u = over?.u, short = u && SHORTS.includes(u[0]) ? { kind: u[0] as Short['kind'], ball: u[1], hands: u[2], face: u[3] } : undefined;
    p.x = s.x; p.z = s.z; p.y = s.y; p.yaw = s.yaw; p.speed = s.speed; p.over = null; p.stroke = null; p.tipsy = s.tipsy; p.item = s.item; p.thrown = s.thrown ?? null; p.exact = { id: rolled ? `${club.id}~` : club.id, loft: club.loft, length: over ? Math.max(0.05, Math.min(1, over.r || 0.5)) : 1, short }; p.ball = null;
    const act = (a: Act, t: number) => { p.act = a; p.t = t; }, go = (a: Act, rate: number) => { if (p.act !== a) act(a, 0); p.t += dt * rate; };
    switch (s.act) {
      case 'address': case 'swing': {
        if (!over) { go('stand', 1); break; } const kind: Stroke = club.id === 'pt' || rolled ? 'putt' : short ? 'chip' : club.loft < 21 ? 'drive' : 'iron', [x, y, z] = over.b, heading = (over.h * Math.PI) / 180, hit = Golfer.impact(kind === 'putt', p.exact.length, short);
        p.stroke = { kind, ball: { x, y, z }, heading, hit, end: hit + 3, shot: { from: over.b && { x, y, z }, to: p, rest: p, air: 0, high: 0, roll: 0, holed: false, meant: false, spare: true } }; act(kind, s.act === 'address' ? -1 : s.time);
        // Heard once for each swing, wherever in the backswing the first message caught it.
        const key = `${x} ${z} ${over.h}`; if (s.act === 'address') m.struck = ''; else if (s.time >= hit && m.struck !== key) { m.struck = key; if (s.time < hit + 0.7) { if (kind === 'putt') this.sound.putt(s.ball?.v ?? 2, p); else this.sound.strike(club.id, short ? 0.35 : 0.9 * p.exact.length, this.course.surface(x, z), 0.95, p); } } break;
      }
      case 'ride': act('ride', 0); break;
      // The hips are what is sent. The far figures fall away from where their feet were.
      case 'fall': { const k = Math.min(1, s.time / FALL) * this.others.field.tumble; p.x += Math.sin(p.yaw) * k; p.z += Math.cos(p.yaw) * k; p.y = this.course.stand(p.x, p.z, s.y + 0.8); act('fall', s.time); break; }
      case 'rise': case 'swipe': act(s.act, s.time); break;
      default: if (s.speed < 0.15) go('stand', 1); else if (s.speed > 2.3) go('jog', s.speed / JOG); else go('walk', s.speed / WALK);
    }
  }
  private wheel(m: Mate, c: NonNullable<Shown['cart']>): void {
    const g = m.cart.group, eye = this.view.camera.position; g.position.set(c.x, c.y, c.z); g.quaternion.set(...c.q); m.cart.pose(c.roll, c.steer); g.visible = Math.hypot(c.x - eye.x, c.z - eye.z) < 380; g.updateMatrixWorld(true);
    m.shade.visible = g.visible && Math.abs(UP.set(0, 1, 0).applyQuaternion(g.quaternion).y) > 0.8; m.shade.position.copy(g.position).addScaledVector(UP, 0.035); m.shade.quaternion.copy(g.quaternion);
    if (m.shown!.act === 'ride') { this.others.seats.set(m.person, { frame: SEATED.get(m.person) ?? SEATED.set(m.person, new Matrix4()).get(m.person)!, steer: c.steer, speed: m.shown!.speed }); SEATED.get(m.person)!.copy(g.matrixWorld); }
  }
  private balls(): { x: number; y: number; z: number }[] { const eye = this.view.camera.position; return [...this.mates.values()].flatMap((m) => { const b = m.shown?.ball; return b && (b.v > 0.5 || Math.hypot(b.x - eye.x, b.z - eye.z) < 90) ? [{ x: b.x, y: b.y, z: b.z }] : []; }); }
  /** The friend somebody on the course is, if they are one. */
  seatOf(p: Person): number | null { for (const m of this.mates.values()) if (m.person === p) return m.seat; return null; }
  nameOf(seat: number): string { return this.link.view?.members.find((m) => m.seat === seat)?.name ?? 'Somebody'; }

  // ------------------------------------------------------------------- damage

  hurt(to: number, what: Blow['what'], vx: number, vz: number, v: number): void { this.link.send({ k: 'blow', to, what, vx: round(vx), vz: round(vz), v: round(v) }); }
  /** Friends' carts, two circles to each, for the player and their cart to run into. */
  solids(): Solid[] {
    return [...this.mates.values()].flatMap((m) => {
      const c = m.shown?.cart; if (!c || !m.cart.group.visible) return []; const f = UP.set(0, 0, 1).applyQuaternion(m.cart.group.quaternion), met = (v: number, x: number, z: number) => { const now = performance.now(); if (now - m.rammed < 1000) return; m.rammed = now; this.hurt(m.seat, 'ram', x, z, v); };
      return [0.75, -0.75].map((k) => ({ x: c.x + f.x * k, z: c.z + f.z * k, r: 0.6, vx: c.vx, vz: c.vz, met }));
    });
  }
  /** True when a friend with an earlier seat has parked on this spot. */
  crowded(at: Spot): boolean { return [...this.mates.values()].some((m) => { const c = m.seat < this.link.you ? m.shown?.cart : null; return !!c && !c.vx && !c.vz && Math.hypot(c.x - at.x, c.z - at.z) < 2.3; }); }
  /** False for a collision that this game has already dealt with. */
  collided(from: number): boolean { const m = this.mates.get(from), now = performance.now(); if (!m || now - m.rammed < 1000) return false; m.rammed = now; return true; }
  /** Anybody the player's cart is running over. */
  runOver(c: Driving): Mate | null {
    const v = Math.hypot(c.vx, c.vz); if (v < 3) return null; const fx = c.vx / v, fz = c.vz / v, now = performance.now();
    for (const m of this.mates.values()) {
      const p = m.person, s = m.shown; if (!s || s.inside || s.act === 'ride' || s.act === 'fall' || s.act === 'rise' || now - m.ran < 2500) continue; const dx = p.x - c.x, dz = p.z - c.z, on = dx * fx + dz * fz;
      if (on > -0.8 && on < 1.8 && Math.abs(dx * -fz + dz * fx) < 0.95) { m.ran = now; this.hurt(m.seat, 'cart', c.vx, c.vz, v); return m; }
    } return null;
  }

  // ----------------------------------------------------------------- telling

  /** Tells the others what the player is up to: at once when they do something new, and otherwise only while they move. */
  tell(d: Doing, key: string): void {
    const now = performance.now(), l = this.last, fresh = !l || this.force || l.key !== key; if (!this.link.on || (!fresh && now - l!.at < EVERY)) return;
    const near = (a: readonly number[], b: readonly number[], by: number) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < by), cart = fresh || !near(l!.c, d.c, 0.012), ball = fresh || (l!.b === null) !== (d.b === null) || (!!l!.b && !!d.b && !near(l!.b, d.b, 0.01)), over = fresh || JSON.stringify(l!.s) !== JSON.stringify(d.s), fed = fresh || Math.abs(l!.d[0] - d.d[0]) > 0.02 || l!.d[1] !== d.d[1] || l!.d[2] !== d.d[2], van = fresh || (l!.v === null) !== (d.v === null) || (!!l!.v && !!d.v && !near(l!.v, d.v, 0.012)), spite = !!d.h && l?.h?.[1] !== d.h[1];
    if (!cart && !ball && !over && !fed && !van && !spite && near(l!.p, d.p, 0.012)) return;
    const { c, b, s, d: had, v, h, ...rest } = d; this.link.move({ ...rest, t: Math.round(now), ...(over && s ? { s } : {}), ...(fed ? { d: had } : {}), ...(van ? { v } : {}), ...(spite ? { h } : {}), ...(cart ? { c } : {}), ...(ball ? { b: b && (b.map((v) => round(v)) as NonNullable<Move['b']>) } : {}) }); this.last = { ...d, d: fed ? had : l!.d, v: van ? v : l!.v, key, at: now }; this.force = false;
  }
  /** Where the player's ball lies, so that a lost connection costs them nothing. */
  lies(hole: number, strokes: number, fines: number, b: Spot, left: number): void { const key = `${hole} ${strokes} ${fines} ${b.x.toFixed(1)} ${b.z.toFixed(1)}`; if (key === this.told || !this.link.on) return; this.told = key; this.link.send({ k: 'place', place: { hole, strokes, fines, x: b.x, z: b.z, left: round(left) } }); }
  /** Hands in a score, and again every few seconds until the room has it. */
  score(hole: number, strokes: number, picked: boolean): void { const now = performance.now(), v = this.link.view!; if (v.phase !== 'play' || v.hole !== hole || this.me.scores.length > hole || now - this.asked < 2500) return; this.asked = now; this.link.send({ k: 'score', hole, strokes, picked }); }
  /** Hears about a friend who has just been killed. */
  onDeath: (name: string) => void = () => {};
  /** A finished hole that dying has made dearer, until the room knows. */
  private dearer: { hole: number; strokes: number } | null = null; private pleaded = -1e9;
  owe(hole: number, strokes: number): void { this.dearer = { hole, strokes }; this.pleaded = -1e9; }
  settle(): void {
    const d = this.dearer, now = performance.now(); if (!d) return; if ((this.me.scores[d.hole] ?? 0) >= d.strokes) { this.dearer = null; return; }
    if (now - this.pleaded < 2500 || !this.link.on) return; this.pleaded = now; this.link.send({ k: 'died', ...d });
  }
  /** Lets the next score go straight away. */
  fresh(): void { this.asked = -1e9; this.told = ''; }

  // ----------------------------------------------------------------- the card

  /** Everybody who still has to finish the hole and is being waited for. */
  waitingFor(): Member[] { const v = this.link.view!; return v.phase !== 'play' ? [] : v.members.filter((m) => m.seat !== this.link.you && m.counts && m.scores.length <= v.hole); }
  rows(): Row[] {
    const v = this.link.view!, pars = v.setup!.pars; return v.members.filter((m) => m.seat !== this.link.you && (m.counts || m.scores.length)).map((m) => {
      const n = m.scores.filter((s) => s !== null).length, last = m.scores[v.hole], p = m.place, note = !m.counts ? 'Left' : !m.here ? 'Reconnecting' : this.mates.get(m.seat)?.shown?.inside ? 'In the clubhouse' : last !== undefined && last !== null ? `In for ${last}` : !p || p.strokes === (p.fines ?? 0) ? 'On the tee' : `${p.strokes} ${p.strokes === 1 ? 'shot' : 'shots'}, ${p.left < 25 ? `${Math.round(p.left / 0.3048)} ft` : `${Math.round(p.left / YARD)} yd`}`;
      return { name: m.name, colour: colourOf(m.seat), note, score: n ? toPar(standing(m, pars)) : '', away: !m.here, voice: !m.voice ? undefined : !m.voice.mic ? 'muted' : this.link.voice.talking(m.seat) ? 'talking' : 'open' };
    });
  }
  labels(): Label[] { return [...this.mates.values()].flatMap((m) => { const s = m.shown; return s ? [{ name: m.name, colour: colourOf(m.seat), x: m.person.x, y: m.person.y + (s.act === 'fall' ? 0.7 : s.act === 'ride' ? 2.2 : 2.05), z: m.person.z, far: 0 }] : []; }); }
}
const UP = new Vector3(), SEATED = new WeakMap<Person, Matrix4>();
export const SHEET = new PlaneGeometry(1.75, 3).rotateX(-Math.PI / 2);

/** The dark patch under a cart, which has no real shadow of its own. */
export function shade(): MeshBasicMaterial {
  const n = 32, d = new Uint8Array(n * n * 4), edge = (v: number) => { const t = Math.max(0, Math.min(1, (1 - Math.abs(v)) / 0.45)); return t * t * (3 - 2 * t); };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const k = edge(((x + 0.5) / n) * 2 - 1) * edge(((y + 0.5) / n) * 2 - 1); d.set([255 - 170 * k, 255 - 158 * k, 255 - 135 * k, 255], (y * n + x) * 4); }
  const map = new DataTexture(d, n, n, RGBAFormat); map.minFilter = map.magFilter = LinearFilter; map.needsUpdate = true;
  return new MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: ZeroFactor, blendDst: SrcColorFactor, toneMapped: false, fog: false });
}

/** Where each of a group tees up: side by side, on the tee where there is room, and never in front of one another. */
export function teeSpots(course: Course, hole: Hole, id: string, seats: number): Spot[] {
  const t = hole.tee(id), a = hole.heading(t), rx = Math.cos(a), rz = Math.sin(a), out: Spot[] = [{ x: t.x, z: t.z }], ok = (x: number, z: number) => !course.outOfBounds(x, z) && course.fields.water.bilinear(x, z) < -1.5 && !course.structures.near(x, z) && !course.treesNear(x, z).some((q) => Math.hypot(q.x - x, q.z - z) < q.trunkRadius + 1.6);
  const sides = [2.6, -2.6, 5.2, -5.2, 7.8, -7.8], tries = [true, false].flatMap((tee) => [0, -2.5, -5].flatMap((back) => sides.map((side) => ({ tee, back, side }))));
  for (const { tee, back, side } of tries) {
    if (out.length >= seats) break; const x = t.x + rx * side + Math.sin(a) * back, z = t.z + rz * side - Math.cos(a) * back;
    if (ok(x, z) && (!tee || course.surface(x, z) === 'tee') && out.every((s) => Math.abs((s.x - x) * rx + (s.z - z) * rz) > 2.4)) out.push({ x, z });
  }
  while (out.length < seats) out.push({ x: t.x + rx * sides[out.length - 1], z: t.z + rz * sides[out.length - 1] }); return out;
}
/** Turns a rotation into the seven numbers a cart is sent as. */
export function cartMove(place: Matrix4, roll: number, steer: number): NonNullable<Move['c']> { place.decompose(AT, TURN, SIZE); return [round(AT.x), round(AT.y), round(AT.z), round(TURN.x, 1e4), round(TURN.y, 1e4), round(TURN.z, 1e4), round(TURN.w, 1e4), round(roll), round(steer)]; }
const AT = new Vector3(), SIZE = new Vector3(), TURN = new Quaternion();
