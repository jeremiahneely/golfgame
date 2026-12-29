import { rollDay, weatherAt, type Day } from '../course/weather';
import { byHandicap, playerBy, PLAYERS } from '../physics/player';
import { YARD, rng } from '../physics/types';
import { settled, type Round } from '../game/round';
import { PIN_LEVELS, expectedStrokes, hardship, type GroundId, type PinsId } from '../game/rules';
import { REGULARS, lookFor } from '../people/look';
import { eventOf, type TourEvent } from './events';
import { saveCareerTour, type CareerLevel } from './careerState';
import { upgradeSimulation, type RefreshmentSpend, type Upgrades } from './careerSpending';

/** The last round alone, close behind the leader, or every round from the start. */
export type Format = 'final' | 'full';
export type Rivals = 'relaxed' | 'level' | 'fierce';
/** Strokes a hole added to every rival. */
const EASE: Record<Rivals, number> = { relaxed: 0.24, level: 0.08, fierce: -0.07 };

/** A tournament being played. The rivals' scores all follow from the seed, so only the player's are kept. */
export interface CareerRival { id: number; name: string; short: string; who: number; from: string; player: string; skill: number }
export interface CareerEntry { id: string; eventId: string; name: string; event: TourEvent; field: CareerRival[]; simulated?: boolean; refreshments?: RefreshmentSpend; entryFeeCents?: number; upgrades?: Upgrades }
export interface Tour {
  course: string; seed: number; format: Format; rivals: Rivals; player: string; tee: string;
  /** Which round is being played, from 0. */
  day: number;
  /** The player's finished rounds against par. In a tournament picked up on its last day the first one stands for all before it. */
  past: number[];
  /** Today's round, once it has been drawn. */
  round: Round | null;
  /** The rivals still tied with the player, and holes of the playoff so far. */
  extra?: { ids: number[]; played: number } | null;
  at?: number; career?: CareerEntry;
}
export const eventForTour = (t: Tour): TourEvent => t.career?.event ?? eventOf(t.course);
export interface TourHole { par: number; yards: number }
export interface Rival { id: number; name: string; short: string; who: number; from: string;
  /** Holes ahead of the player on the course today; negative is behind. */
  ahead: number;
  /** Every score, by day and hole. */
  cards: number[][] }
export interface Row { id: number; name: string; short: string; from: string; who: number; you: boolean;
  /** Against par: for the tournament, and today. */
  total: number; today: number;
  /** Holes finished today. */
  thru: number; place: number; tied: boolean }
export const YOU = -1;

const SURNAMES = ['Tillery', 'Okonjo', 'Brannick', 'Lindqvist', 'Marchetti', 'Vandermeer', 'Achterberg', 'Castellane', 'Dunmore', 'Eastwick', 'Fairbourne', 'Granthorpe', 'Haverlock', 'Ibarrola', 'Jessopp', 'Kowalik', 'Larkspur', 'Montano', 'Nakahara', 'Ostrander', 'Pemberley', 'Quintero', 'Rasmus', 'Sandovar', 'Thackeray', 'Underhill', 'Villareal', 'Whitlow', 'Yarborough', 'Zelinka', 'Abernath', 'Blackmoor', 'Corrigan', 'Delacroix', 'Espinel', 'Fenwick', 'Galloway', 'Hathorne', 'Ingersoll', 'Jaramillo'];
const MEN = ['Anders', 'Beck', 'Caleb', 'Dario', 'Emmett', 'Felix', 'Grant', 'Hideo', 'Ivan', 'Jonah', 'Kofi', 'Lars', 'Marcus', 'Nico', 'Owen', 'Pablo', 'Quinn', 'Rafael', 'Seth', 'Tomas', 'Umar', 'Victor', 'Wesley', 'Xavi', 'Yusuf', 'Zane', 'Alec', 'Bruno', 'Callum', 'Desmond', 'Elias', 'Finn', 'Gideon', 'Hugo', 'Isaac', 'Joaquin', 'Kenji', 'Liam', 'Malik', 'Niall'];
const WOMEN = ['Annika', 'Bea', 'Camila', 'Dana', 'Elena', 'Freya', 'Grace', 'Hana', 'Ines', 'Jade', 'Keiko', 'Lucia', 'Maya', 'Nadia', 'Olive', 'Paula', 'Rosa', 'Sofia', 'Tess', 'Uma', 'Vera', 'Willa', 'Yara', 'Zoe', 'Astrid', 'Bianca', 'Carmen', 'Daphne', 'Esme', 'Fiona', 'Greta', 'Holly', 'Imani', 'Joy', 'Kira', 'Lena', 'Mina', 'Nora', 'Paige', 'Renee'];
/** Career golfers have fixed names and skill, independent of the player's selected profile. */
export function careerRoster(seed: number, level: CareerLevel): CareerRival[] {
  const group = ['amateur', 'developmental', 'professional'].indexOf(level), r = rng((seed ^ Math.imul(group + 1, 0x85ebca6b)) >>> 0);
  const first = level === 'professional' ? 0 : level === 'developmental' ? 4 : 7;
  const limit = level === 'professional' ? 7 : level === 'developmental' ? 10 : 16;
  const countries = ['USA', 'ENG', 'IRL', 'SCO', 'JPN', 'AUS', 'CAN', 'SWE', 'NZL', 'ESP', 'MEX', 'NOR'];
  const rotation = (r() * REGULARS) | 0;
  return Array.from({ length: REGULARS }, (_, i) => {
    const who = (i + rotation) % REGULARS, short = SURNAMES[(i + 13 * group) % SURNAMES.length];
    const name = (lookFor(who + 1).woman ? WOMEN : MEN)[(i + 7 * group) % REGULARS] + ' ' + short;
    return { id: group * REGULARS + i, name, short, who, from: countries[(r() * countries.length) | 0],
      player: PLAYERS[first + ((r() * (limit - first)) | 0)].id, skill: (r() - 0.5) * 0.16 };
  });
}

/** Strokes a hole over a tour player's average, and how much one hole differs from the next, for each golfer. Measured by letting the caddie play the courses. */
/** Handicap, what rivals of that level take over an expert on a hole, and how far their scores spread. */
const LEVEL: readonly (readonly [hcp: number, extra: number, spread: number])[] = [[-5, 0.15, 0.66], [0, 0.38, 0.7], [5, 0.5, 0.74], [10, 0.62, 0.78], [18, 0.95, 0.92], [28, 1.45, 1.05], [36, 1.85, 1.15]];
function levelOf(player: string): [extra: number, spread: number] {
  const { hcp } = playerBy(player); return [byHandicap(hcp, LEVEL.map((l) => [l[0], l[1]] as const)), byHandicap(hcp, LEVEL.map((l) => [l[0], l[2]] as const))];
}

const bell = (r: () => number): number => Math.sqrt(-2 * Math.log(1 - r() * 0.999999)) * Math.cos(2 * Math.PI * r());
/** What a golfer of this level takes on a hole on average. `harder` is what the day adds. */
export function typical(e: TourEvent, h: TourHole, player: string, harder: number): number {
  const [extra] = levelOf(player); return expectedStrokes('tee', h.yards * YARD) + e.hard + extra * Math.max(0.4, Math.min(1.15, 0.35 + (0.65 * h.yards) / 420)) + harder;
}
function score(mean: number, spread: number, par: number, r: () => number): number { return Math.max(par === 5 ? 3 : 2, Math.min(par + 5, Math.round(mean + spread * bell(r)))); }

export function careerCard(e: TourEvent, holes: readonly TourHole[], t: Tour, player: string, skill: number, id: number, day: number): number[] {
  const r = rng((t.seed ^ Math.imul(id + 243, 0x9e3779b1) ^ Math.imul(day + 1, 0x85ebca6b)) >>> 0);
  const [, spread] = levelOf(player), form = 0.05 * bell(r), harder = harderOn(e, t, day), improvement = upgradeSimulation(id === YOU ? t.career?.upgrades : undefined);
  return holes.map((h) => score(typical(e, h, player, harder) + skill + form - improvement.strokes, spread * improvement.spread * (h.par === 3 ? 0.88 : 1), h.par, r));
}

export const roundsOf = (e: TourEvent, f: Format): number => (f === 'full' ? e.rounds : 1);
/** The pins get harder as a tournament goes on: over all four levels in four days. */
export const pinsOn = (e: TourEvent, day: number): PinsId => (e.rounds === 4 ? PIN_LEVELS[day] : day ? 'hard' : 'fair');
/** The course is kept the same all week, and the greatest tournaments like it firm. */
export const groundFor = (e: TourEvent): GroundId => (e.setup === 'open' ? 'open-championship' : e.tier === 'major' ? 'firm' : 'normal');
/** Each day's weather is whatever comes, for everybody alike. Nobody would play a tournament in snow. */
export const dayOf = (t: Pick<Tour, 'course' | 'seed'>, day: number, tee: number, holes: number): Day => rollDay(t.course, tee, 'forecast', holes, rng(t.seed + day * 101 + 7), ['snow', 'frost']);
/** Taken at noon for everybody. */
const harderOn = (e: TourEvent, t: Tour, day: number): number => hardship(pinsOn(e, day), groundFor(e), weatherAt({ id: t.course, heading: 0 }, dayOf(t, day, 12, 1)));

export function newTour(course: string, e: TourEvent, o: { format: Format; rivals: Rivals; player: string; tee: string }, holes: readonly TourHole[], seed: number): Tour {
  const format = e.rounds === 1 ? 'full' : o.format, t: Tour = { course, seed, format, rivals: o.rivals, player: o.player, tee: o.tee, day: format === 'final' ? e.rounds - 1 : 0, past: [], round: null };
  // Close enough to win, and far enough back to have to go and get it.
  if (format === 'final') { const lead = Math.min(...new Field(e, holes, t).rivals.map((r) => r.cards.slice(0, t.day).flat().reduce((a, b) => a + b, 0))) - t.day * parOf(holes); t.past = [lead + (e.rounds === 4 ? 3 : 2)]; }
  return t;
}
/** Hours between one pair and the next, and when the leaders go off on a day that ends with them, by the sun. */
const GAP = 1 / 6, LAST = 13.6;
const parOf = (holes: readonly TourHole[]): number => holes.reduce((n, h) => n + h.par, 0), sum = (l: readonly number[]): number => l.reduce((a, b) => a + b, 0);

/** Everybody else in the tournament, with every shot they will ever play already decided. */
export class Field {
  readonly rivals: Rival[];
  private readonly n: number; private readonly par: number;
  constructor(readonly event: TourEvent, private readonly holes: readonly TourHole[], private readonly tour: Tour) {
    this.n = holes.length; this.par = parOf(holes); const r = rng(tour.seed), deal = <T>(l: readonly T[]): T[] => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = (r() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const whos = deal(Array.from({ length: REGULARS }, (_, i) => i)), last = deal(SURNAMES), men = deal(MEN), women = deal(WOMEN), [, spread] = levelOf(tour.player), all: Rival[] = [];
    if (tour.career) {
      for (const q of tour.career.field) {
        const cards = Array.from({ length: event.rounds }, (_, d) => careerCard(event, holes, tour, q.player, q.skill + EASE[tour.rivals], q.id, d));
        all.push({ id: q.id, name: q.name, short: q.short, who: q.who, from: q.from, ahead: 0, cards });
      }
    } else for (let id = 0; id < event.field; id++) {
      const first = (lookFor(whos[id] + 1).woman ? women : men)[id], skill = 0.062 * bell(r) + EASE[tour.rivals], own = rng((tour.seed ^ Math.imul(id + 1, 0x9e3779b1)) >>> 0);
      const cards = Array.from({ length: event.rounds }, (_, d) => { const form = 0.05 * bell(own), harder = harderOn(event, tour, d); return holes.map((h) => score(typical(event, h, tour.player, harder) + skill + form, spread * (h.par === 3 ? 0.88 : 1), h.par, own)); });
      all.push({ id, name: `${first} ${last[id]}`, short: last[id], who: whos[id], from: event.from[(r() * event.from.length) | 0], ahead: 0, cards });
    }
    // Half of them go home after two rounds of four.
    this.line = event.rounds === 4 && tour.day > 1 ? this.cutAt(all) : null; this.rivals = this.line === null ? all : all.filter((q) => this.over(q, 2) <= this.line!); this.pair();
  }
  /** The score that made the cut, once it has been made. */
  readonly line: number | null;
  private cutAt(all: readonly Rival[]): number { return all.map((q) => this.over(q, 2)).sort((a, b) => a - b)[Math.ceil(all.length / 2) - 1]; }
  /** Where the cut would fall after the second round. */
  get cut(): number { return this.cutAt(this.rivals); }
  /** A rival's score against par for the days before `day`. */
  private over(q: Rival, day: number): number { return sum(q.cards.slice(0, day).flat()) - day * this.par; }
  /** When the player goes off today, by the sun. */
  tee = 9;
  /**
   * Sends everybody out in twos, ten minutes apart. The tee times are given out as they are in life: before the cut half the field goes in the morning
   * and half after lunch, and they change places the next day. After it, and on the last day of any tournament, the leaders go last.
   */
  private pair(): void {
    const { day, seed } = this.tour, pairs = Math.ceil((this.rivals.length + 1) / 2);
    if (!day || (this.event.rounds === 4 && day === 1)) {
      const draw = rng(seed + 5), r = rng(seed + 5 + day), slot = (draw() * (pairs / 2)) | 0, early = this.event.rounds < 4 || (draw() < 0.5) !== (day === 1), first = early ? 7.8 : 12;
      this.tee = first + slot * GAP; for (const q of this.rivals) q.ahead = Math.round((r() - 0.42) * Math.min(12, this.n)); return;
    }
    const list = [...this.rivals.map((q) => ({ q, s: this.over(q, day) })), { q: null, s: this.before }].sort((a, b) => a.s - b.s), me = list.findIndex((x) => !x.q);
    this.tee = LAST - (me >> 1) * GAP;
    list.forEach((x, i) => { if (x.q) x.q.ahead = Math.round((((i >> 1) - (me >> 1)) * 10) / 13); });
  }
  /** What the player brought into today. */
  get before(): number { return sum(this.tour.past); }

  /** Holes a rival has finished by the time the player has finished `done`, and is `part` of the way down the next. */
  thru(q: Rival, done: number, part = 0): number { return Math.max(0, Math.min(this.n, Math.floor(done + Math.min(0.99, part) + q.ahead + ((q.id * 0.37) % 1) * 0.98))); }
  /** The leaderboard at a moment of today's round. `all` lets everybody finish. */
  board(scores: readonly number[], part = 0, all = false): Row[] {
    const { day } = this.tour, today = (card: readonly number[], n: number) => { let s = 0; for (let i = 0; i < n; i++) s += card[i] - this.holes[i].par; return s; };
    const rows: Row[] = this.rivals.map((q) => { const n = all ? this.n : this.thru(q, scores.length, part), t = today(q.cards[day], n); return { id: q.id, name: q.name, short: q.short, from: q.from, who: q.who, you: false, total: this.over(q, day) + t, today: t, thru: n, place: 0, tied: false }; });
    const mine = today(scores, scores.length); rows.push({ id: YOU, name: 'You', short: 'You', from: '', who: -1, you: true, total: this.before + mine, today: mine, thru: scores.length, place: 0, tied: false });
    return rank(rows);
  }
  /** What a rival takes in the `k`th hole of a playoff, which goes back to the last. */
  extra(id: number, k: number): number { const h = this.holes[this.n - 1], profile = this.tour.career?.field.find((q) => q.id === id), player = profile?.player ?? this.tour.player, [, spread] = levelOf(player); return score(typical(this.event, h, player, harderOn(this.event, this.tour, this.tour.day)) + (profile?.skill ?? 0) + EASE[this.tour.rivals], spread, h.par, rng((this.tour.seed ^ Math.imul(id + 7, 0x85ebca6b) ^ Math.imul(k + 1, 0xc2b2ae35)) >>> 0)); }
  /** A rival worth going over to see: near the top, and just finished a hole in a way worth showing. */
  story(scores: readonly number[], seen: ReadonlySet<string>): { rival: Rival; hole: number; score: number; row: Row } | null {
    const rows = this.board(scores), top = rows.filter((r) => !r.you && r.place <= 8 && r.thru > 0); let best: { rival: Rival; hole: number; score: number; row: Row } | null = null, most = -Infinity;
    for (const row of top) { const rival = this.rivals.find((q) => q.id === row.id)!, hole = row.thru - 1, s = rival.cards[this.tour.day][hole], d = s - this.holes[hole].par, w = (d < 0 ? 3 - d : d > 0 ? 1.6 : 0) - row.place * 0.35; if (!seen.has(`${row.id} ${hole}`) && w > most) { most = w; best = { rival, hole, score: s, row }; } }
    return best;
  }
}
/** Puts rows in order and gives out the places. */
export function rank(rows: Row[]): Row[] {
  rows.sort((a, b) => a.total - b.total || b.thru - a.thru || (a.you ? -1 : b.you ? 1 : a.id - b.id));
  for (const r of rows) { r.place = 1 + rows.filter((q) => q.total < r.total).length; r.tied = rows.some((q) => q !== r && q.total === r.total); } return rows;
}
export const placed = (r: { place: number; tied: boolean }): string => `${r.tied ? 'T' : ''}${r.place}`;

export type Outcome = { what: 'next' | 'cut' | 'won' | 'over' | 'playoff'; rows: Row[]; place: Row; line?: number;
  /** Who beat the player, or was beaten in the end. */
  winner: string };
/** Brings the round to its end once the player's card is full, and says where that leaves them. The tournament moves on to the next day by itself. */
export function endDay(t: Tour, f: Field, e: TourEvent): Outcome {
  const rows = f.board(t.round!.scores, 0, true), place = rows.find((r) => r.you)!, first = rows.filter((r) => r.place === 1), out = (what: Outcome['what'], line?: number): Outcome => ({ what, rows, place, line, winner: first.find((r) => !r.you)?.name ?? '' });
  if (t.day < e.rounds - 1) {
    const line = e.rounds === 4 && t.day === 1 ? f.cut : undefined; if (line !== undefined && place.total > line) return out('cut', line);
    t.past.push(place.today); t.day++; t.round = null; return out('next', line);
  }
  if (place.place > 1) return out('over'); if (first.length < 2) return out('won');
  t.extra = { ids: first.filter((r) => !r.you).map((r) => r.id), played: 0 }; return out('playoff');
}
/** One more hole of sudden death: who is left after the player's `strokes`. */
export function suddenDeath(t: Tour, f: Field, strokes: number): { what: 'won' | 'lost' | 'again'; scores: { name: string; strokes: number }[]; winner: string } {
  const x = t.extra!, made = x.ids.map((id) => ({ id, name: f.rivals.find((q) => q.id === id)!.name, strokes: f.extra(id, x.played) })), best = Math.min(strokes, ...made.map((m) => m.strokes)), left = made.filter((m) => m.strokes === best); x.played++;
  const scores = made.map(({ name, strokes: s }) => ({ name, strokes: s })); if (strokes > best) return { what: 'lost', scores, winner: left[0].name }; if (!left.length) return { what: 'won', scores, winner: '' }; x.ids = left.map((m) => m.id); return { what: 'again', scores, winner: '' };
}

const key = (course: string): string => `veeter-tour-${course}`;
export function saveTour(course: string, t: Tour | null): void { if (t?.career) { saveCareerTour(t); return; } try { if (t) localStorage.setItem(key(course), JSON.stringify({ ...t, at: Date.now() })); else localStorage.removeItem(key(course)); } catch { /* private windows */ } }
/** The tournament left unfinished on a course. */
export function loadTour(course: string, e: TourEvent, holes: number): Tour | null {
  try {
    const t = JSON.parse(localStorage.getItem(key(course)) ?? 'null') as Tour | null; if (!t || t.course !== course || !Number.isInteger(t.seed) || !(t.rivals in EASE) || !(t.day >= 0 && t.day < e.rounds) || !Array.isArray(t.past)) return null;
    const r = t.round; if (r) { if (!settled(r, holes) || r.scores.length > holes || (r.scores.length === holes && !t.extra)) return null; }
    return t;
  } catch { return null; }
}
