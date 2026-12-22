import type { SurfaceId } from '../physics/types';
import { YARD, FOOT } from '../physics/types';

/**
 * Average strokes to hole out for a tour player, by distance (yards, or feet
 * when putting), after Broadie's published strokes-gained baselines.
 */
const TABLES: Record<'tee' | 'fairway' | 'rough' | 'sand', [number, number][]> = {
  tee: [[80, 2.75], [100, 2.92], [120, 2.99], [140, 2.97], [160, 2.99], [180, 3.05], [200, 3.12], [240, 3.25]],
  fairway: [[0, 1.6], [10, 2.18], [20, 2.4], [40, 2.6], [60, 2.7], [80, 2.75], [100, 2.8], [120, 2.85], [140, 2.91], [160, 2.98], [180, 3.08], [200, 3.19], [240, 3.45]],
  rough: [[0, 1.8], [10, 2.34], [20, 2.59], [40, 2.78], [60, 2.91], [80, 2.96], [100, 3.02], [120, 3.08], [140, 3.15], [160, 3.23], [180, 3.31], [200, 3.42], [240, 3.64]],
  sand: [[0, 2.1], [10, 2.43], [20, 2.53], [40, 2.82], [60, 3.15], [80, 3.24], [100, 3.23], [120, 3.21], [140, 3.22], [160, 3.28], [180, 3.4], [200, 3.55]],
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
  if (surface === 'green') return lookup(PUTTS, metres / FOOT);
  const yards = metres / YARD;
  if (surface === 'tee') return lookup(TABLES.tee, yards);
  if (surface === 'sand') return lookup(TABLES.sand, yards);
  if (surface === 'fairway' || surface === 'fringe') return lookup(TABLES.fairway, yards);
  return lookup(TABLES.rough, yards);
}

export type WindPreset = 'calm' | 'breezy' | 'windy';
export interface DaySetup { name: string; pin: string; wind: WindPreset; stimp: number; firmness: number }

/** One hole, four days: the pin, wind and greens get harder toward Sunday. */
export const FOUR_DAYS: readonly DaySetup[] = [
  { name: 'Thursday', pin: 'middle', wind: 'calm', stimp: 9.5, firmness: 0.4 },
  { name: 'Friday', pin: 'front', wind: 'breezy', stimp: 10, firmness: 0.5 },
  { name: 'Saturday', pin: 'right', wind: 'breezy', stimp: 10.5, firmness: 0.6 },
  { name: 'Sunday', pin: 'left', wind: 'windy', stimp: 11, firmness: 0.7 },
];
const WIND_MPH: Record<WindPreset, [number, number]> = { calm: [0, 4], breezy: [6, 12], windy: [14, 21] };

/** Picks a wind. Albuquerque's usually comes from the west and southwest. */
export function rollWind(preset: WindPreset, heading: number, random: () => number): { mph: number; windX: number; windZ: number } {
  const [lo, hi] = WIND_MPH[preset];
  const mph = lo + (hi - lo) * random();
  const from = 245 + (random() + random() + random() - 1.5) * 130;
  const toward = ((from + 180 - heading) * Math.PI) / 180, speed = mph * 0.44704;
  return { mph, windX: speed * Math.sin(toward), windZ: -speed * Math.cos(toward) };
}

export function scoreName(strokes: number, par: number): string {
  if (strokes === 1) return 'Hole in one';
  const d = strokes - par;
  return ({ '-2': 'Eagle', '-1': 'Birdie', 0: 'Par', 1: 'Bogey', 2: 'Double bogey', 3: 'Triple bogey' } as Record<string, string>)[d] ?? `${d} over par`;
}
export const toPar = (n: number): string => (n === 0 ? 'E' : n > 0 ? `+${n}` : `${n}`);
