import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { doorstep, houseOf } from '../src/course/bars';
import { BRUSH, HEADROOM, pathsNear } from '../src/course/clearance';
import { drivable as clearOfAll, laps } from '../src/course/collecting';
import type { Course } from '../src/course/course';
import { rangeLine } from '../src/course/practice';
import { Caddie, type Decision } from '../src/game/caddie';
import type { Drill } from '../src/game/options';
import { Practice } from '../src/game/practice';
import type { Maps, MenuData } from '../src/menu/data';
import json from '../src/menu/menu-data.json';
import { Trolley } from '../src/people/trolley';
import { drivable } from '../src/people/way';
import { hasLoop, loopOf } from '../src/course/loop';
import { BallSim } from '../src/physics/ball';
import { PLAYERS, SCRATCH } from '../src/physics/player';
import { ITEMS } from '../src/physics/refreshment';
import { CLUBS, PERFECT, PUTTER, SHOT_TYPES, judgeLie, runToRest } from '../src/physics/shot';
import { YARD, rng } from '../src/physics/types';
import { SHAPE, type Vehicle } from '../src/course/roads';
import { TREE_SPECS } from '../src/course/treeSpecs';
import { stops, walkingOnly } from '../src/course/walking';
import { EVENTS } from '../src/tour/events';
import { layOut } from '../src/tour/gallery';
import { CARDS } from './cards';
import { COURSES, STEP, conditions, held, loadCourse, onFoot, play, sceneAt, steepness, type Facts } from './helpers';

/*
 * What has to be true of every course, whoever built it. A course is loaded once and everything about it is checked in one go, its own facts from test/courses/<id>.ts included.
 * The checks gather what is wrong in a list, so that one run names every fault. The courses are dealt out over a few files because Vitest runs files side by side.
 */
const FACTS = import.meta.glob<{ default: Facts }>('./courses/*.ts', { eager: true });
const MENU = json as unknown as MenuData;
/** Courses that let a ball run on as links turf does. */
const LINKS = ['fantasy-links', 'royal-portrush', 'royal-portrush-valley', 'st-andrews', 'st-andrews-new', 'st-andrews-jubilee', 'st-andrews-eden', 'st-andrews-strathtyrum', 'st-andrews-balgove', 'st-andrews-castle', 'bandon-dunes', 'pacific-dunes', 'bandon-trails', 'old-macdonald', 'sheep-ranch', 'bandon-preserve', 'shortys', 'cape-kidnappers', 'lofoten-links', 'westman-islands', 'royal-county-down'];
/** The parts of a practice ground the real course has, where that is not all of them. */
const GROUNDS: Record<string, string[]> = { 'unm-north': ['putting'], 'kawana-fuji': ['putting'], 'arthur-b-sim': ['putting', 'chipping'], 'wynn': ['putting', 'chipping'] };
/** Real ranges that are this short, in yards. */
const SHORT_RANGE: Record<string, number> = { 'westman-islands': 95, 'carroll-national': 95, 'winged-foot-west': 95 };
/** Courses whose surveyed trees all stand clear of the mown turf. The others have real ones there, or a neighbour's green in the survey. */
const CLEAR = ['arthur-b-sim', 'auburn-hills', 'cape-kidnappers', 'crans-sur-sierre', 'kawana-fuji', 'lofoten-links', 'macdonald', 'sunningdale-old', 'tapatio-springs', 'tex-consolver'];
/** Walked courses that sell food along the way, since there is no cart to carry a cooler. */
const FED = ['augusta', 'st-andrews'];
/** Faults that are known and still to be put right, by course. Take a line out once its course is mended: a check fails when a fault listed here is gone. */
const KNOWN: Record<string, string[]> = {};
/** Holes that are hard on purpose, by course: Riviera's 6th has a bunker in the middle of its green, and the player below putts straight through it. */
const HARD: Record<string, number[]> = { 'fantasy-parkland': [7] };

export function checkEveryCourse(part: number, parts: number): void {
  const ids = COURSES.filter((_, i) => i % parts === part); if (!ids.length) it.skip('has no course to check', () => {});
  if (ids.length) describe.each(ids)('%s', (id) => {
    const at = held(() => ({ course: loadCourse(id) })), listed = new Set(KNOWN[id]);
    const sound = (wrong: string[]) => { const news = wrong.filter((w) => !listed.delete(w)); expect(news, news.join('\n')).toEqual([]); };
    it('is as its scorecard says', () => { sound(card(id, at.course)); expect(at.course.links).toBe(LINKS.includes(id)); });
    it('has tees, pins and fairways that can be played', () => { sound([...tees(at.course), ...pins(at.course), ...trees(at.course)]); });
    it('has a way round by cart, marked by gates', () => { sound(trialFaults(at.course)); });
    // One pushed off a path may, rarely, come to rest beside another.
    it('has cart paths with a clear view ahead', () => { const wrong = blocked(at.course); expect(wrong.length, wrong.join('\n')).toBeLessThanOrEqual(1); });
    it('can be got away from every tee', () => { sound(openings(at.course)); });
    it('can be played in about par', () => { sound(rounds(at.course)); });
    it('has its practice ground and its bar within reach on foot', () => { expect(at.course.areas.map((a) => a.kind)).toEqual(GROUNDS[id] ?? ['range', 'putting', 'chipping']); sound(onTheWay(at.course)); });
    it('has a fair practice ground', () => { sound([...greens(at.course), ...range(at.course)]); });
    if (!walkingOnly(id)) it('lets the drinks cart find a customer, and catch one', () => { sound(drinks(at.course)); });
    it('has roads, if any, with traffic that runs into nothing', () => { sound(traffic(at.course)); });
    it('has room for its spectators', () => { sound(crowd(at.course)); });
    if (listed.size) it('still has the faults listed for it', () => { expect([...listed]).toEqual([]); });
    it('is in the menus as it plays (if not, run npm run assets:menu)', () => { menu(at.course); });
    for (const [name, check] of Object.entries(FACTS[`./courses/${id}.ts`]?.default ?? {})) it(name, () => check(at.course));
  });
}

type Spot = { x: number; z: number };
/** Courses with carts whose paths are too short to drive round on. */
const NO_LOOP = ['paradise-hills'];
/** The route of the cart path time trial: gates close enough to follow, one at each end of every stretch without a path, and nothing in the way of a cart. */
function trialFaults(c: Course): string[] {
  if (!hasLoop(c)) return []; const l = loopOf(c), wrong: string[] = []; if (!l) return NO_LOOP.includes(c.data.id) ? [] : ['no way round']; const { gates, points } = l;
  if (gates[0].kind !== 'start' || gates[gates.length - 1].kind !== 'finish') wrong.push('it does not go from a start to a finish');
  gates.forEach((g, i) => { const was = gates[i - 1]; if (!was) return; if (g.s <= was.s) wrong.push(`gate ${i + 1} comes before gate ${i}`); if (g.s - was.s > 130) wrong.push(`${Math.round(g.s - was.s)} m from gate ${i} to gate ${i + 1}`);
    if (g.gap !== was.gap && i > 1 && !['leave', 'start'].includes(was.kind) && g.gap) wrong.push(`no gate where the path stops before gate ${i + 1}`); });
  // Little par threes can share a stretch of path.
  if (new Set(points.map((p) => p.hole)).size < c.holes.length - (c.holes.length <= 9 ? 2 : 0) || points.some((p, i) => i && p.hole < points[i - 1].hole)) wrong.push('it misses a hole');
  for (const p of points) if (c.fenced(p.x, p.z) || c.treesNear(p.x, p.z).some((t) => t.trunkRadius > 0 && Math.hypot(t.x - p.x, t.z - p.z) < t.trunkRadius + 0.55)) wrong.push(`something in the way at ${Math.round(p.x)}, ${Math.round(p.z)}`);
  points.forEach((p, i) => { const a = points[i - 1]; for (let d = 0.5; a && d < p.s - a.s; d += 0.5) { const t = d / (p.s - a.s), x = a.x + (p.x - a.x) * t, z = a.z + (p.z - a.z) * t; if (c.fenced(x, z)) { wrong.push(`the edge of the course runs across it at ${Math.round(x)}, ${Math.round(z)}`); return; } } });
  // It starts by the first tee, and comes back the way it went only where there is no other path. Some courses have only parts of their paths mapped.
  const off = Math.min(...c.holes[0].tees.map((t) => apart(t, points[0]))), back = doubled(points), most = l.grass < 0.1 * l.length ? 0.1 : 0.25; if (off > 70) wrong.push(`it starts ${Math.round(off)} m from the first tee`);
  if (back > most * l.length) wrong.push(`it drives ${Math.round(back)} m of ${Math.round(l.length)} back the way it came`);
  return wrong;
}
/** How many metres of a route go back along a stretch driven before. */
function doubled(points: readonly { x: number; z: number; s: number }[]): number {
  const seen = new Map<string, { s: number; ux: number; uz: number; x: number; z: number }[]>(); let sum = 0;
  points.forEach((p, i) => { const a = points[i - 1]; if (!a) return; const l = p.s - a.s || 1, ux = (p.x - a.x) / l, uz = (p.z - a.z) / l, cx = Math.floor(p.x / 4), cz = Math.floor(p.z / 4); let hit = false;
    for (let b = -1; b <= 1; b++) for (let d = -1; d <= 1; d++) hit ||= (seen.get(`${cx + b},${cz + d}`) ?? []).some((q) => p.s - q.s > 15 && apart(p, q) < 2.5 && q.ux * ux + q.uz * uz < -0.8);
    if (hit) sum += l; const k = `${cx},${cz}`; seen.set(k, [...(seen.get(k) ?? []), { s: p.s, ux, uz, x: p.x, z: p.z }]); });
  return sum;
}
/** Trees that stand on a cart path, or whose crowns hang between the driver and the way ahead: neither looked over nor driven under. */
function blocked(c: Course): string[] {
  const near = pathsNear(c.data.paths);
  return c.trees.flatMap((t) => {
    const p = near(t.x, t.z), s = TREE_SPECS[t.variant], tall = s.height * t.scale; if (!p || tall <= BRUSH + 0.01) return [];
    const foot = t.y - c.height(p.x, p.z), hides = p.gap < s.canopyRadius * t.scale * t.spread && foot + s.canopyBottom * t.scale < HEADROOM - 0.2 && foot + tall > BRUSH + 0.3;
    return hides || p.gap < 0 ? [`${s.id} at ${t.x.toFixed(1)}, ${t.z.toFixed(1)} blocks a cart path`] : [];
  });
}
const apart = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.z - b.z);
const trunkBy = (c: Course, p: Spot, room: number): boolean => c.treesNear(p.x, p.z).some((t) => apart(t, p) < t.trunkRadius + room);

/** Holes, pars, stroke indexes, tees and lengths against the printed card. */
function card(id: string, c: Course): string[] {
  const wrong: string[] = [], known = CARDS[id], say = (what: string, got: unknown, want: unknown) => { if (JSON.stringify(got) !== JSON.stringify(want)) wrong.push(`${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`); };
  say('different stroke indexes', new Set(c.holes.map((h) => h.index)).size, c.holes.length);
  if (!known) return wrong;
  if (known.pars) say('pars', c.holes.map((h) => h.par).join(''), known.pars);
  if (known.par) say('par', c.holes.reduce((n, h) => n + h.par, 0), known.par);
  if (known.index) say('indexes', c.holes.map((h) => h.index), known.index);
  if (known.tees) for (const h of c.holes) say(`tees of ${h.number}`, h.tees.map((t) => t.name), known.tees);
  known.long?.forEach((want, i) => {
    const h = c.holes[i], got = h.length(h.tees[0].id) / (known.metres ? 1 : YARD); if (want && !(Math.abs(got - want) < (known.within < 1 ? known.within * want : known.within))) wrong.push(`hole ${i + 1} is ${got.toFixed(0)} long, not ${want}`);
  });
  return wrong;
}

function tees(c: Course): string[] {
  const wrong: string[] = [], { tee, sand, water } = c.fields;
  for (const h of c.holes) for (const t of h.tees) {
    const say = (what: string) => wrong.push(`hole ${h.number}, ${t.name} tee: ${what}`);
    if (c.outOfBounds(t.x, t.z)) say('out of bounds'); if (c.surface(t.x, t.z) !== 'tee') say(`on ${c.surface(t.x, t.z)}`);
    if (steepness(c, t) > 0.3) say(`slopes ${steepness(c, t).toFixed(2)}`); if (trunkBy(c, t, 0.5)) say('a trunk on the marker');
    // Nothing else may be drawn over the pad.
    let over = false; for (let x = t.x - 8; x <= t.x + 8 && !over; x++) for (let z = t.z - 8; z <= t.z + 8 && !over; z++) over = tee.bilinear(x, z) > 0.8 && (sand.bilinear(x, z) > 0.35 || water.bilinear(x, z) > 0.35);
    if (over) say('sand or water over the pad');
  }
  return wrong;
}

function pins(c: Course): string[] {
  const wrong: string[] = [];
  for (const h of c.holes) for (const p of h.pins) {
    const say = (what: string) => wrong.push(`hole ${h.number}, ${p.id} pin: ${what}`);
    if (c.outOfBounds(p.x, p.z)) say('out of bounds'); if (c.surface(p.x, p.z) !== 'green') say(`on ${c.surface(p.x, p.z)}`); if (steepness(c, p) > 0.18) say(`slopes ${steepness(c, p).toFixed(2)}`);
  }
  return wrong;
}

/** Trunks in the turf, and trees in the way of a swing or a drive: one over a forward tee went unseen for a long time. */
function trees(c: Course): string[] {
  const wrong: string[] = [], { fairway, green, tee } = c.fields, all = c.data.trees, clear = CLEAR.includes(c.data.id);
  for (const [x, z] of all) { const on = tee.bilinear(x, z) > 1.3 ? 'tee' : !clear ? '' : fairway.bilinear(x, z) > 1 ? 'fairway' : green.bilinear(x, z) > 0.8 ? 'green' : ''; if (on) wrong.push(`a trunk on the ${on} at ${x}, ${z}`); }
  for (const h of c.holes) for (const t of h.tees) {
    // A trunk on the line of the first 25 m has to be low enough for a mid-iron, which is about 5 m up after 15 m.
    const a = h.heading(t), y = c.height(t.x, t.z);
    for (let s = 2; s <= 25; s++) { const x = t.x + Math.sin(a) * s, z = t.z - Math.cos(a) * s; for (const k of c.treesNear(x, z)) if (Math.hypot(k.x - x, k.z - z) < k.trunkRadius + 0.3 && k.base + k.canopyTop >= y + s * 0.33) wrong.push(`hole ${h.number}, ${t.name} tee: a trunk ${s} m out`); }
    const line = c.data.holes[h.number - 1].line.map(([x, z]) => ({ x, z })), far = [...line, h.centre].find((p) => apart(p, t) > 120) ?? h.centre, to = h.par === 3 ? h.centre : far, l = apart(to, t), ux = (to.x - t.x) / l, uz = (to.z - t.z) / l;
    for (const [x, z, , r] of all) {
      const dx = x - t.x, dz = z - t.z; if (Math.abs(dx) > 16 || Math.abs(dz) > 16) continue;
      const ahead = dx * ux + dz * uz, aside = Math.abs(dx * uz - dz * ux); if (Math.hypot(dx, dz) < 3.5 || (ahead > 0 && ahead < 16 && aside < r * 0.4)) wrong.push(`hole ${h.number}, ${t.name} tee: a tree in the way at ${x}, ${z}`);
    }
  }
  return wrong;
}

/** A ball struck well and near enough straight gets away from every tee of every hole. Where it does not, the caddie has to know a shot that does, and that goes down the hole: round a corner that may be well off the straight line. */
function openings(c: Course): string[] {
  const wrong: string[] = [], still = { ...conditions(c), windX: 0, windZ: 0 }, caddie = new Caddie(c, still, SCRATCH), lie = judgeLie('tee', 0, () => 0.5);
  for (const h of c.holes) {
    c.play(h.number);
    for (const t of h.tees) {
      const long = apart(t, h.centre), least = Math.min(long * 0.5, h.par === 3 ? 45 : 100), aim = (h.heading(t) * 180) / Math.PI, club = h.par > 3 ? CLUBS[0] : [...CLUBS].reverse().find((k) => k !== PUTTER && caddie.stockCarry(k, SHOT_TYPES[0], 1, lie) > long - 8) ?? CLUBS[0];
      const away = (d: Decision, on = 0): string => {
        const sim = new BallSim(c, still); let tree = Infinity; sim.place(t.x, t.z); sim.onEvent = (e) => { if (e.kind === 'tree') tree = Math.min(tree, apart(sim.pos, t)); };
        caddie.strike(sim, d, t, lie, PERFECT); const { end } = runToRest(sim), far = apart(end, t); return tree < 30 ? `a tree at ${tree.toFixed(0)} m` : far < least ? `only ${far.toFixed(0)} m, ${sim.mode}` : h.left(t) - h.left(end) < far * on ? 'the only way out is sideways' : '';
      };
      if ([0, 3, -3].every((off) => away({ club, type: SHOT_TYPES[0], shape: 0, power: 1, pace: 1, aim: aim + off }))) { const why = away(caddie.firstGuess(t, lie), 0.6); if (why) wrong.push(`hole ${h.number}, ${t.name} tee: ${why}`); }
    }
  }
  return wrong;
}

/** The caddie's advice, with ordinary mis-hits, gets round. One round in par settles it, or two that are close; a hole that starts badly gets eight. */
function rounds(c: Course): string[] {
  const wrong: string[] = [], caddie = new Caddie(c, conditions(c), SCRATCH);
  for (const h of c.holes) {
    const cards: ReturnType<typeof play>[] = [], over = () => cards.reduce((n, k) => n + k.strokes, 0) / cards.length - h.par;
    // This player reads every putt perfectly, so only the upper end says anything about the hole.
    while (!cards.length || (cards.length < 8 && over() > (cards.length > 1 ? 0.5 : 0))) cards.push(play(c, caddie, h.number, cards.length + 1, cards[0]?.drive));
    if (over() >= (HARD[c.data.id]?.includes(h.number) ? 2.5 : 1.5)) wrong.push(`hole ${h.number} takes ${over().toFixed(1)} over par`); for (const k of cards) if (k.strokes >= 14) wrong.push(`hole ${h.number} never ends: ${k.log.join(', ')}`);
  }
  return wrong;
}

function onTheWay(c: Course): string[] {
  const wrong: string[] = [], reached = onFoot(c), house = houseOf(c.data.id)!;
  for (const a of c.areas) if (!reached(new Practice(c, a.kind, () => 'mixed', rng(7)).spot())) wrong.push(`${a.name} is out of reach`);
  for (const b of c.bars) {
    const d = doorstep(b); if (![-1, 0, 1].some((i) => [-1, 0, 1].some((j) => reached({ x: d.x + i, z: d.z + j })))) wrong.push(`${b.name} is out of reach`);
    const menu = Object.keys(b.menu).map((k) => ITEMS.get(k)); if (!menu.every(Boolean) || !menu.some((i) => i!.alcohol) || !menu.some((i) => (i!.food ?? 0) >= 8)) wrong.push(`${b.name} has no proper menu`);
  }
  if (c.bars.length !== house.bars.length || !c.bars.some((b) => b.kind === 'room')) wrong.push('no clubhouse to walk into');
  if (FED.includes(c.data.id) && ![...stops(c.holes.map((h) => ({ tee: h.tee('middle'), green: h.centre })), c.bars)].some((k) => k > 0 && k < 18)) wrong.push('no food along the way');
  return wrong;
}

function greens(c: Course): string[] {
  const wrong = new Set<string>();
  for (const kind of ['putting', 'chipping'] as const) if (c.areas.some((a) => a.kind === kind)) for (const drill of ['short', 'medium', 'long', 'mixed'] satisfies Drill[]) {
    const session = new Practice(c, kind, () => drill, rng(7));
    for (let i = 0; i < 40; i++) {
      const s = session.spot(), on = c.surface(s.x, s.z), d = apart(s, session.pin);
      if (c.surface(session.pin.x, session.pin.z) !== 'green') wrong.add(`${kind}: a hole off the green`); if (!(kind === 'putting' ? ['green'] : ['rough', 'fairway', 'sand']).includes(on)) wrong.add(`${kind}: a ball on ${on}`);
      if (d < 0.4 || d > 60) wrong.add(`${kind}: ${d.toFixed(1)} m away`); session.change();
    }
  }
  return [...wrong];
}

/** Room to hit, flags in the open, and a clear round for each of the two ball collectors. */
function range(c: Course): string[] {
  const l = rangeLine(c), routes = laps(c), wrong = new Set<string>(); if (!l) return routes.length ? ['ball collectors without a range'] : [];
  const short = SHORT_RANGE[c.data.id], session = new Practice(c, 'range', () => 'mixed', rng(7)), out = (p: Spot) => (p.x - l.x) * l.fx + (p.z - l.z) * l.fz;
  if (l.reach / YARD < (short ?? 200)) wrong.add(`the range is ${(l.reach / YARD).toFixed(0)} yards`);
  for (let i = 0; i < 40; i++) { const s = session.spot(); if (c.surface(s.x, s.z) !== 'tee') wrong.add(`a range ball on ${c.surface(s.x, s.z)}`); session.finish({ club: CLUBS[0].name, from: s, carry: s, end: s, aim: 0, holed: false, lost: false }); }
  for (const { name, pins: [p] } of session.area.holes) if (out(p) < (short ? 20 : 40) || out(p) > l.reach + 1e-6 || c.outOfBounds(p.x, p.z) || c.fields.water.bilinear(p.x, p.z) >= 0 || trunkBy(c, p, 1)) wrong.add(`${name} is no place for a flag`);
  if (routes.length !== 2) return [...wrong, `${routes.length} ball collectors`];
  for (const r of routes) {
    // A short range only has room for a short lap.
    if (r.length <= Math.min(250, l.reach * 2)) wrong.add(`a lap of ${r.length.toFixed(0)} m`);
    for (let s = 0; s < r.length; s += 0.5) { const p = r.at(s); if (!clearOfAll(c, p.x, p.z, 1.6) || out(p) <= 44 || out(p) >= l.reach) wrong.add(`a collector in the way of something at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`); }
  }
  const [a, b] = routes.map((r) => Array.from({ length: Math.floor(r.length / 2) }, (_, i) => r.at(i * 2))); if (a.some((p) => b.some((q) => apart(p, q) <= 4.5))) wrong.add('the collectors meet');
  return [...wrong];
}

/** Called to a tee, a fairway or a green it comes, over ground it may use; and it runs down whoever hits its driver. */
function drinks(c: Course): string[] {
  const wrong = new Set<string>(), off = ['green', 'sand', 'tee', 'water']; let tried = 0, missed = 0;
  for (const h of c.holes) {
    const tee = h.tee('middle'), pin = h.centre, aim = Math.atan2(pin.x - tee.x, tee.z - pin.z), way = (k: number) => ({ x: tee.x + (pin.x - tee.x) * k, z: tee.z + (pin.z - tee.z) * k });
    for (const [k, p] of [tee, way(0.55), { x: pin.x + 6, z: pin.z }].entries()) {
      if (c.outOfBounds(p.x, p.z) || c.fields.water.bilinear(p.x, p.z) > 0) continue;
      const t = new Trolley(c, 0, rng(h.number * 10 + k)), w = sceneAt(p.x, p.z, aim), name = `hole ${h.number}, ${['tee', 'fairway', 'green'][k]}`; t.send(true);
      for (let time = 0; time < 90 && !t.open; time += STEP) { c.roads?.traffic.update(time); t.update(STEP, w); if (t.speed > 0 && (off.includes(c.surface(t.x, t.z)) || !drivable(c, t.x, t.z, 0.6, 2))) wrong.add(`${name}: drives over ${c.surface(t.x, t.z)}`); }
      if (!t.open) { wrong.add(`${name}: ${t.mode}, ${t.left.toFixed(0)} m short`); continue; } if (apart(t, p) > 60) wrong.add(`${name}: stops ${apart(t, p).toFixed(0)} m away`);
      // Somebody stands still beside it, on a different side each time.
      const a = k * 2 + h.number, foe = { x: t.x + Math.sin(a) * 2.2, z: t.z + Math.cos(a) * 2.2, vx: 0, vz: 0, fair: true, down: false }; if (h.number > 9 || !drivable(c, foe.x, foe.z, 0.9)) continue;
      w.foe = foe; t.hit(null); tried++; let time = 0; for (; time < 45; time += STEP) { t.update(STEP, w); if (t.mode === 'cross' && t.speed > 2.2 && t.covers(foe, 0.3)) break; } if (time >= 45) missed++;
    }
  }
  if (tried < 9 || missed > tried * 0.1) wrong.add(`caught ${tried - missed} of ${tried}`);
  return [...wrong];
}

function crowd(c: Course): string[] {
  const wrong = new Set<string>(), { tier } = EVENTS[c.data.id], [least, most] = { major: [150, 1700], tour: [30, 1100], regional: [12, 260], local: [3, 16] }[tier];
  const all = c.holes.map((h, i) => ({ h, g: layOut(c, h, h.tee('middle'), tier, i === c.holes.length - 1, 3) })), last = all[all.length - 1].g;
  for (const { h, g } of all) {
    const say = (what: string) => wrong.add(`hole ${h.number}: ${what}`), t = h.tee('middle'), a = h.heading(t), fx = Math.sin(a), fz = -Math.cos(a);
    if (c.coliseum?.hole === h.number) { if (c.coliseum.seats().length <= least) say('an empty stadium'); } else if (g.fans.length < least || g.fans.length > most) say(`${g.fans.length} people`);
    for (const f of g.fans) {
      const on = (f.x - t.x) * fx + (f.z - t.z) * fz, s = c.surface(f.x, f.z);
      if (apart(f, t) <= 5 || (on > 0 && on < 120 && Math.abs((f.z - t.z) * fx - (f.x - t.x) * fz) <= 5)) say('somebody in the way of the tee shot'); if (f.how === 'seat') continue;
      if (!['rough', 'native', 'straw', 'waste', 'prairie', 'fairway'].includes(s) || c.structures.near(f.x, f.z) || trunkBy(c, f, 0.5)) say(`somebody stands on ${s} or in something`); if (Math.abs(f.y - c.height(f.x, f.z)) >= 0.01) say('somebody off the ground');
    }
    for (const s of g.stands) for (let u = -0.5; u <= 0.5; u += 0.25) for (let b = 0; b <= 1; b += 0.25) { const p = s.out(u * s.wide, b * s.deep); if (c.height(p.x, p.z) >= s.y + 0.6 + b * s.rows * 0.42) say('a stand in the ground'); }
  }
  if (tier === 'local') { if (last.stands.length || !last.fans.some((f) => f.how === 'chair')) wrong.add('the last hole: not a few chairs'); return [...wrong]; }
  if (!last.stands.length) return [...wrong, 'the last hole: no grandstand'];
  if (all.filter((a) => a.g.tower).length <= all.length * 0.6) wrong.add('too few towers'); if (all.filter((a) => a.g.board).length <= (tier === 'regional' ? 1 : all.length * 0.5)) wrong.add('too few boards');
  // A ball comes to rest on the stand, which can be taken down again.
  const s = last.stands[0], p = s.out(0.3, s.deep * 0.5), b = new BallSim(c, conditions(c), 1); c.structures.add(s); if (!((c.structures.floor(p.x, p.z, 1e3)?.y ?? -1e9) > s.y)) wrong.add('a stand without a floor');
  b.place(p.x, p.z, s.y + 9); b.launch({ x: 0, y: 0.1, z: 0 }, { x: 0, y: 0, z: 0 }, false); for (let i = 0; i < 1500 && b.moving; i++) b.advance(1 / 60); if (b.moving || !Number.isFinite(b.pos.y)) wrong.add('a ball never settles on the stand');
  c.structures.remove(s); if (c.structures.near(s.x, s.z)) wrong.add('a stand that stays');
  return [...wrong];
}

/** Three minutes on every public road: nobody floats, sinks, drives through a wall or a trunk, or runs into somebody else, and golfers can get to it. */
function traffic(c: Course): string[] {
  const r = c.roads, wrong = new Set<string>(); if (!r) return []; const t = r.traffic;
  const along = (v: Vehicle): Spot[] => { const s = SHAPE[v.kind], n = Math.ceil((s.nose - s.tail) / 1.4); return Array.from({ length: n + 1 }, (_, i) => { const on = s.tail + ((s.nose - s.tail) * i) / n; return { x: v.x + v.ux * on, z: v.z + v.uz * on }; }); };
  for (const road of r.list) { const { name } = road.data; if (!t.vehicles.some((v) => v.road === road)) wrong.add(`${name}: nobody drives there`); }
  if (!r.list.some((road) => road.way.fine.some(([x, z]) => !c.fenced(x, z)))) wrong.add('no way out to any road');
  for (let now = 0; now < 180; now += 0.5) {
    t.update(now); const out = t.vehicles.filter((v) => v.out), bodies = out.map(along);
    out.forEach((v, i) => {
      const say = (what: string) => wrong.add(`${v.road.data.name}: ${what}`); if (!Number.isFinite(v.x + v.y + v.z + v.yaw + v.pitch + v.roll)) say('somebody is nowhere'); if (Math.abs(v.pitch) > 0.25) say('too steep');
      for (let j = i + 1; j < out.length; j++) { const o = out[j], room = SHAPE[v.kind].half + SHAPE[o.kind].half - 0.15; if (apart(v, o) < 20 && Math.abs(v.y - o.y) < 3 && bodies[i].some((p) => bodies[j].some((q) => apart(p, q) < room))) say(`a collision near ${Math.round(v.x)}, ${Math.round(v.z)}`); }
      if (c.fenced(v.x, v.z)) return; if (Math.abs(c.stand(v.x, v.z, v.y + 0.5) - v.y) > 0.8) say(`off the ground near ${Math.round(v.x)}, ${Math.round(v.z)}`);
      for (const p of bodies[i]) { if (trunkBy(c, p, 0.8)) say('a tree in the way'); if (c.structures.near(p.x, p.z) && c.structures.push(p.x, p.z, v.y + 0.9, 0.8, { x: 0, z: 0, depth: 0 })) say(`a wall in the way near ${Math.round(p.x)}, ${Math.round(p.z)}`); }
    });
  }
  t.update(); return [...wrong];
}

function menu(c: Course): void {
  const { id } = c.data, info = MENU.courses[id], sets = c.holes[0].tees, range = c.data.practice.range;
  expect(info.tees.map((t) => t.id)).toEqual(sets.map((t) => t.id)); expect(info.pins.map((p) => p.id)).toEqual(c.holes[0].pins.map((p) => p.id));
  expect(info.holes.map((h) => [h.number, h.par, h.index, h.name, h.yards])).toEqual(c.holes.map((h) => [h.number, h.par, h.index, h.name, sets.map((t) => Math.round(h.length(t.id) / YARD))]));
  expect(info.practice.areas.map((a) => [a.kind, a.name])).toEqual(c.areas.map((a) => [a.kind, a.name])); if (range) expect(info.practice.areas[0].hint).toContain(`with ${range.targets.length} `);
  const caddie = new Caddie(c, { ...conditions(c), windX: 0, windZ: 0, stimp: 10 }), lie = judgeLie('tee', 0, () => 0.5);
  for (const p of PLAYERS) { caddie.player = p; expect(info.carries[p.id][0], p.id).toBe(Math.round(caddie.stockCarry(CLUBS[0], SHOT_TYPES[0], 1, lie) / YARD)); }
  const maps = JSON.parse(readFileSync(new URL(`../src/menu/maps/${id}.json`, import.meta.url), 'utf8')) as Maps; expect(maps.course.green.length).toBeGreaterThan(0);
  for (const o of [maps.course, maps.practice]) for (const kind of ['fairway', 'green', 'sand', 'water'] as const) expect(o[kind].every((p) => p.length % 2 === 0), kind).toBe(true);
  expect(['view', 'view-tall', 'golfer', 'golfer-tall', 'thumb'].filter((kind) => !existsSync(new URL(`../public/menu/${id}-${kind}.webp`, import.meta.url)))).toEqual([]);
}
