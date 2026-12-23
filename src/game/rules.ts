import type { SurfaceId } from '../physics/types';
import { YARD, FOOT } from '../physics/types';

/**
 * Average strokes to hole out for a tour player, by distance (yards, or feet
 * when putting), after Broadie's published strokes-gained baselines.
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

/** What a shot was worth: the strokes it saved from where it was played to where the next one is played, less those it used, penalties included. */
export const strokesGained = (before: number, after: number, used = 1): number => before - after - used;

export type WindPreset = 'calm' | 'breezy' | 'windy';
export type DayId = 'easy' | 'fair' | 'tough';
export interface DaySetup { name: string; hint: string; wind: WindPreset; stimp: number; firmness: number; pins: readonly string[] }

/** Course conditions for a round. Pins are dealt out over the holes from the list. */
export const DAYS: Record<DayId, DaySetup> = {
  easy: { name: 'Easy', hint: 'Little wind, soft greens, pins in the middle or at the front.', wind: 'calm', stimp: 9.5, firmness: 0.4, pins: ['middle', 'front', 'middle'] },
  fair: { name: 'Fair', hint: 'A breeze, and pins all over the greens.', wind: 'breezy', stimp: 10, firmness: 0.5, pins: ['middle', 'left', 'front', 'right'] },
  tough: { name: 'Tough', hint: 'Real wind, fast firm greens, pins tucked in the corners.', wind: 'windy', stimp: 11, firmness: 0.7, pins: ['left', 'right', 'left', 'right', 'front'] },
};
const WIND_MPH: Record<WindPreset, [number, number]> = { calm: [0, 4], breezy: [6, 12], windy: [14, 21] };

/** Picks a wind that comes from around the compass bearing `usual`. Albuquerque's is from the west and southwest. */
export function rollWind(preset: WindPreset, heading: number, random: () => number, usual = 245): { mph: number; windX: number; windZ: number } {
  const [lo, hi] = WIND_MPH[preset];
  const mph = lo + (hi - lo) * random();
  const from = usual + (random() + random() + random() - 1.5) * 130;
  const toward = ((from + 180 - heading) * Math.PI) / 180, speed = mph * 0.44704;
  return { mph, windX: speed * Math.sin(toward), windZ: -speed * Math.cos(toward) };
}

/** Everything about a round that is left to chance: its wind, and a pin for each hole. The same numbers always give the same round. */
export function dealRound(id: DayId, holes: number, course: { heading: number; windFrom?: number }, random: () => number): { pins: string[]; mph: number; windX: number; windZ: number } {
  const day = DAYS[id], turn = (random() * day.pins.length) | 0; return { pins: Array.from({ length: holes }, (_, i) => day.pins[(i + turn) % day.pins.length]), ...rollWind(day.wind, course.heading, random, course.windFrom) };
}

export function scoreName(strokes: number, par: number): string {
  if (strokes === 1) return 'Hole in one';
  const d = strokes - par;
  return ({ '-2': 'Eagle', '-1': 'Birdie', 0: 'Par', 1: 'Bogey', 2: 'Double bogey', 3: 'Triple bogey' } as Record<string, string>)[d] ?? `${d} over par`;
}
export const toPar = (n: number): string => (n === 0 ? 'E' : n > 0 ? `+${n}` : `${n}`);
/** 1st, 2nd, 3rd and so on. */
export const nth = (n: number): string => `${n}${(n > 10 && n < 14 ? '' : ['', 'st', 'nd', 'rd'][n % 10]) || 'th'}`;
