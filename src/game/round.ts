import { box, el } from '../menu/parts';
import { conditionFrom, type Condition } from '../physics/refreshment';
import { injuriesFrom, type Injury } from '../physics/injury';
import { dayFrom, type Day } from '../course/weather';
import { fromDay, isGround, isPins, toPar, type GroundId, type PinsId } from './rules';
import type { Help } from './options';

export type Part = 'all' | 'front' | 'back';
/** A round in progress. Weather and pins are fixed when it starts, so coming back later finds the same day. */
export interface Round {
  /** The caddie help in use, fixed from the first shot to the last. */
  help?: Help; player: string; tee: string; part: Part; /** The weather it was given, which moves on hole by hole. */ day: Day; ground: GroundId; /** How hard the pins are, and where each one is. */ level: PinsId; pins: string[]; scores: number[];
  /** What the golfer has done to themselves so far, and how many carts they have written off. */
  hurts?: Injury[]; carts?: number;
  /** What they have had to eat and drink, and what is in the cooler. */
  fare?: Condition;
  /** Some of the holes were slept through, so it counts for no records. */
  blacked?: boolean;
  /** When a hole was last finished. */
  at?: number }

/** Puts a saved round in order, or gives null where it cannot be played on. Those from before weather, pins and ground were set apart keep their wind. */
export function settled(r: Round, holes: number): Round | null {
  const old = r as unknown as { day?: unknown; mph: number; windX: number; windZ: number }, was = fromDay(old.day);
  if (was) { r.day = { id: old.mph >= 18 ? 'windy' : 'cloudy', start: 14.7, pace: 0, luck: [0.5, 0.5, 0.5, 0.5], fixed: { mph: old.mph, windX: old.windX, windZ: old.windZ } }; r.ground = was.ground; r.level = was.pins; }
  const day = dayFrom(r.day); if (!day || !isGround(r.ground) || !isPins(r.level) || !Array.isArray(r.scores) || !r.scores.every(Number.isFinite) || !Array.isArray(r.pins) || r.pins.length !== holes) return null;
  r.day = day; r.hurts = injuriesFrom(r.hurts); r.carts = Number(r.carts) || 0; r.fare = conditionFrom(r.fare); if (r.help && !['full', 'numbers', 'off'].includes(r.help)) delete r.help; return r;
}

const key = (course: string): string => `veeter-round-${course}`;
export function saveRound(course: string, r: Round | null): void { try { if (r) localStorage.setItem(key(course), JSON.stringify({ ...r, at: Date.now() })); else { localStorage.removeItem(key(course)); if (course === 'dam9') localStorage.removeItem('dam9-round'); } } catch { /* private windows */ } }
/** The round left unfinished on a course with these holes. */
export function loadRound(course: string, holes: readonly unknown[]): Round | null {
  try {
    // Rounds of the Dam 9 were kept under another name before there were other courses.
    const text = localStorage.getItem(key(course)) ?? (course === 'dam9' ? localStorage.getItem('dam9-round') : null);
    const r = { player: 'scratch', part: 'all', ...JSON.parse(text ?? 'null') } as Round, n = holesOf(holes, r.part).length;
    return settled(r, n) && r.scores.length > 0 && r.scores.length < n ? r : null;
  } catch { return null; }
}

/** The holes a round takes in, in order. */
export function holesOf<H>(holes: readonly H[], part: Part): readonly H[] { return part === 'all' ? holes : part === 'front' ? holes.slice(0, 9) : holes.slice(9); }
export function overPar(holes: readonly { par: number }[], r: Round): number { const h = holesOf(holes, r.part); return r.scores.reduce((n, s, i) => n + s - h[i].par, 0); }

export interface CardHole { number: number; par: number; yards: number }
/** A scorecard, nine holes to a row, with under-par holes ringed and over-par holes boxed the way golfers mark them. */
export function scorecard(all: readonly CardHole[], scores: readonly number[] | null): HTMLElement {
  const out = box('cardbox'), sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
  for (let from = 0; from < all.length; from += 9) {
    const holes = all.slice(from, from + 9), made = scores?.slice(from, from + 9) ?? [], table = el('table', '', 'scorecard num');
    const line = (name: string, cells: (string | HTMLElement)[], end: string, tag: 'td' | 'th' = 'td') => {
      const tr = el('tr', '', name.toLowerCase()); tr.append(el('th', name)); for (const c of cells) { const d = el(tag); d.append(c); tr.append(d); } tr.append(el(tag, end)); table.append(tr);
    };
    const yards = holes.map((h) => h.yards), pars = holes.map((h) => h.par);
    line('Hole', holes.map((h) => String(h.number)), all.length !== 18 ? 'Total' : from ? 'In' : 'Out', 'th');
    line('Yards', yards.map(String), String(sum(yards)));
    line('Par', pars.map(String), String(sum(pars)));
    if (scores) line('Score', holes.map((h, i) => {
      const s = made[i]; if (s === undefined) return '';
      const d = s - h.par; return el('i', String(s), d < 0 ? 'under' : d > 0 ? 'over' : '');
    }), made.length ? String(sum(made)) : '');
    out.append(table);
  }
  if (scores?.length) { const over = scores.reduce((n, s, i) => n + s - all[i].par, 0); out.append(el('p', `${over === 0 ? 'Level par' : toPar(over)} after ${scores.length === 1 ? 'one hole' : `${scores.length} holes`}, ${sum([...scores])} ${sum([...scores]) === 1 ? 'stroke' : 'strokes'}.`)); }
  return out;
}
