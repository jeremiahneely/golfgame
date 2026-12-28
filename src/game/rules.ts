import type { Hole } from '../course/hole';
import { WEATHER, weatherName, type Weather, type WeatherId } from '../course/weather';
import { FOOT, YARD, airDensity, type Conditions, type SurfaceId } from '../physics/types';

/**
 * Average strokes to hole out for a tour player, by distance (yards, or feet
 * when putting), after Broadie's published PGA Tour benchmarks.
 */
const TABLES: Record<'tee' | 'fairway' | 'rough' | 'sand', [number, number][]> = {
  tee: [[80, 2.75], [100, 2.92], [120, 2.99], [140, 2.97], [160, 2.99], [180, 3.05], [200, 3.12], [240, 3.25], [280, 3.65], [300, 3.71], [340, 3.86], [380, 3.96], [420, 4.02], [460, 4.17], [500, 4.41], [540, 4.65], [580, 4.79]],
  fairway: [[0, 1.6], [10, 2.18], [20, 2.4], [40, 2.6], [60, 2.7], [80, 2.75], [100, 2.8], [120, 2.85], [140, 2.91], [160, 2.98], [180, 3.08], [200, 3.19], [240, 3.45], [280, 3.69], [320, 3.84], [360, 3.95], [400, 4.11], [440, 4.2], [480, 4.4], [520, 4.66], [560, 4.86]],
  rough: [[0, 1.8], [10, 2.34], [20, 2.59], [40, 2.78], [60, 2.91], [80, 2.96], [100, 3.02], [120, 3.08], [140, 3.15], [160, 3.23], [180, 3.31], [200, 3.42], [240, 3.64], [280, 3.83], [320, 3.95], [360, 4.11], [400, 4.3], [440, 4.39], [480, 4.59], [520, 4.85], [560, 5.04]],
  sand: [[0, 2.1], [10, 2.43], [20, 2.53], [40, 2.82], [60, 3.15], [80, 3.24], [100, 3.23], [120, 3.21], [140, 3.22], [160, 3.28], [180, 3.4], [200, 3.55], [240, 3.84], [280, 4], [320, 4.12], [360, 4.41], [400, 4.69], [440, 4.83]],
};
const PUTTS: [number, number][] = [[0, 1], [2, 1.01], [3, 1.04], [4, 1.13], [5, 1.23], [6, 1.34], [7, 1.42], [8, 1.5], [10, 1.61], [15, 1.78], [20, 1.87], [30, 1.98], [40, 2.06], [60, 2.21], [90, 2.4]];

function lookup(table: [number, number][], d: number): number {
  if (d <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    const [x1, y1] = table[i], [x0, y0] = table[i - 1];
    if (d <= x1) return y0 + ((y1 - y0) * (d - x0)) / (x1 - x0);
  }
  return table[table.length - 1][1];
}

export function expectedStrokes(surface: SurfaceId, metres: number): number {
  if (surface === 'green' || surface === 'carpet') return lookup(PUTTS, metres / FOOT);
  const yards = metres / YARD;
  if (surface === 'tee') return lookup(TABLES.tee, yards);
  if (surface === 'sand' || surface === 'waste') return lookup(TABLES.sand, yards);
  if (surface === 'fairway' || surface === 'fringe') return lookup(TABLES.fairway, yards);
  // From tall grass most players first have to get back in play.
  if (surface === 'prairie' || surface === 'rock') return lookup(TABLES.rough, yards) + 0.45;
  return lookup(TABLES.rough, yards);
}

/** How hard the pins are to get at. The four are also the four days of a tournament. */
export type PinsId = 'easy' | 'fair' | 'hard' | 'sunday';
export const PINS: Record<PinsId, { name: string; hint: string; hard: number }> = {
  easy: { name: 'Easy', hint: 'The simplest spots on each green, like the first day of a tournament.', hard: -0.03 },
  fair: { name: 'Fair', hint: 'All over the greens.', hard: 0 },
  hard: { name: 'Hard', hint: 'Near the edges, with trouble on one side.', hard: 0.02 },
  sunday: { name: 'Sunday', hint: 'Tucked by the sand and water, like the last day of a tournament.', hard: 0.045 },
};
export const PIN_LEVELS = Object.keys(PINS) as PinsId[];
/** How the course has been set up, whatever the weather then does to it. */
export type NormalGroundId = 'poor' | 'soft' | 'normal' | 'firm' | 'fast';
export type GroundId = NormalGroundId | 'open-championship';
export const NORMAL_GROUNDS: Record<NormalGroundId, { name: string; hint: string; stimp: number; firmness: number; hard: number; poor?: boolean }> = {
  poor: { name: 'Poor', hint: 'Patchy, neglected greens that knock putts off line, and turf that sends shots anywhere.', stimp: 8.5, firmness: 0.45, hard: 0.06, poor: true },
  soft: { name: 'Soft', hint: 'Slow greens that hold any shot, and little run on the fairways.', stimp: 9, firmness: 0.3, hard: -0.02 },
  normal: { name: 'Normal', hint: 'An ordinary day.', stimp: 10, firmness: 0.5, hard: 0 },
  firm: { name: 'Firm', hint: 'Quicker greens. Shots bounce on and run out.', stimp: 11, firmness: 0.7, hard: 0.02 },
  fast: { name: 'Fast', hint: 'Baked hard and very quick, as for a major.', stimp: 12, firmness: 0.85, hard: 0.04 },
};
/** Reserved for the U.S. Open and The Open in career play. Never offered as ordinary setup. */
export const GROUNDS = { ...NORMAL_GROUNDS, 'open-championship': { name: 'Open championship', hint: 'Heavy championship rough and exceptionally fast greens.', stimp: 14.5, firmness: 0.85, hard: 0.20 } };

/** Pins for each hole, by name. A hole has more spots than there are levels, so each hole draws which of its harder or easier ones it uses. The same numbers give the same pins, and the same draw on another level never gives the same pin twice. */
export function dealPins(holes: readonly Pick<Hole, 'ranked'>[], level: PinsId, random: () => number): string[] {
  return holes.map((h) => { const pins = h.ranked, spare = random() < 0.5 ? 0 : 1; return pins[Math.min(pins.length - 1, PIN_LEVELS.indexOf(level) + spare)].id; });
}

/** Everything a shot meets on a course with this weather, ground and greens. */
export function conditionsOn(course: { elevation: number; stimp?: number }, ground: GroundId, w: Weather): Conditions {
  const g = GROUNDS[ground], k = WEATHER[w.id], open = ground === 'open-championship';
  return { windX: w.windX, windZ: w.windZ, airDensity: airDensity(course.elevation, (w.f - 32) / 1.8), wet: w.id === 'frost' ? 0.35 * (1 - w.much) : (k.wet ?? 0) * w.much, snow: k.snow ?? 0,
    stimp: Math.round(Math.max(open ? 13.2 : 7, Math.min(open ? 15.5 : 13, g.stimp + (course.stimp ?? 10) - 10 + (k.stimp ?? 0) * w.much)) * 10) / 10, firmness: Math.max(0.05, Math.min(0.95, g.firmness + (k.firm ?? 0) * w.much)), poor: 'poor' in g && !!g.poor, ...(open ? { deepRough: true } : {}) };
}
/** Strokes a hole that a day costs everybody, over an ordinary one with a breeze. */
export const hardship = (pins: PinsId, ground: GroundId, w: Pick<Weather, 'id' | 'mph'>): number => PINS[pins].hard + GROUNDS[ground].hard + (WEATHER[w.id].hard ?? 0) + 0.006 * (Math.min(35, w.mph) - 9);

/** The three levels there were before weather, pins and ground were set apart, for whatever was saved then. */
const OLD_DAYS: Record<string, { pins: PinsId; ground: GroundId }> = { easy: { pins: 'easy', ground: 'soft' }, fair: { pins: 'fair', ground: 'normal' }, tough: { pins: 'hard', ground: 'firm' } };
export const fromDay = (day: unknown): { pins: PinsId; ground: GroundId } | null => (typeof day === 'string' && Object.hasOwn(OLD_DAYS, day) ? OLD_DAYS[day] : null);
/** The day a finished round was played on, in a few words. */
export function dayWords(c: { course: string; weather?: WeatherId; pins?: PinsId; ground?: GroundId; day?: string }): string {
  return c.weather && c.pins && c.ground ? `${weatherName(c.weather, c.course)} · ${PINS[c.pins].name} pins · ${GROUNDS[c.ground].name} course` : `${{ easy: 'Easy', tough: 'Tough' }[c.day ?? ''] ?? 'Fair'} conditions`;
}
export const isPins = (v: unknown): v is PinsId => PIN_LEVELS.includes(v as PinsId);
export const isGround = (v: unknown): v is GroundId => typeof v === 'string' && Object.hasOwn(GROUNDS, v);
export const isNormalGround = (v: unknown): v is NormalGroundId => typeof v === 'string' && Object.hasOwn(NORMAL_GROUNDS, v);

export function scoreName(strokes: number, par: number): string {
  if (strokes === 1) return 'Hole in one';
  const d = strokes - par;
  return ({ '-2': 'Eagle', '-1': 'Birdie', 0: 'Par', 1: 'Bogey', 2: 'Double bogey', 3: 'Triple bogey' } as Record<string, string>)[d] ?? `${d} over par`;
}
export const toPar = (n: number): string => (n === 0 ? 'E' : n > 0 ? `+${n}` : `${n}`);
/** 1st, 2nd, 3rd and so on. */
export const nth = (n: number): string => `${n}${(n > 10 && n < 14 ? '' : ['', 'st', 'nd', 'rd'][n % 10]) || 'th'}`;
