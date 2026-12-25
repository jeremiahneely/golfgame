import type { AreaKind } from '../course/practice';
import type { Part } from './round';
import type { DayId, WindPreset } from './rules';
import type { SwingStyle } from './swing';
import type { Format, Rivals } from '../tour/tournament';

/** How far from the hole practice putts and chips are played. */
export type Drill = 'short' | 'medium' | 'long' | 'mixed';
export const DRILLS: readonly (readonly [Drill, string])[] = [['short', 'Short'], ['medium', 'Medium'], ['long', 'Long'], ['mixed', 'Mixed']];
/** How much of a tournament is seen the way television would show it. */
export type Coverage = 'full' | 'shots' | 'off';
/** How somebody has done in one tournament. */
export interface Cup { played: number; wins: number; best: number }
export type Help = 'full' | 'numbers' | 'off';
/** Everything the player has chosen, remembered between visits. */
export interface Options { swing: SwingStyle; between: 'walk' | 'skip'; help: Help; sound: 'on' | 'off'; others: 'on' | 'off'; /** The reminder to pack food and drink on courses without carts. */ stockUp: 'on' | 'off'; /** Which friends are heard on the course. */ voices: 'near' | 'all'; name: string; player: string; part: Part; tee: string; day: DayId; hole: number; pin: string; wind: WindPreset; area: AreaKind; drill: Drill; bests: Record<string, number>; tv: Coverage; format: Format; rivals: Rivals; /** Tournaments finished, by course. */ cups: Record<string, Cup> }
const DEFAULTS: Options = { swing: 'drag', between: 'walk', help: 'numbers', sound: 'on', others: 'on', stockUp: 'on', voices: 'near', name: '', player: 'scratch', part: 'all', tee: 'middle', day: 'fair', hole: 1, pin: 'middle', wind: 'breezy', area: 'range', drill: 'mixed', bests: {}, tv: 'full', format: 'final', rivals: 'level', cups: {} };

/** Settings from when the Dam 9 was the only course, with best scores kept by tee alone. */
export const fromDam9 = (old: Partial<Options>): Partial<Options> => ({ ...old, bests: Object.fromEntries(Object.entries(old.bests ?? {}).map(([tee, n]) => [`dam9|all|${tee}|scratch`, n])) });

type Obj = Record<string, unknown>;
const object = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const one = (...of: string[]) => (v: unknown): boolean => of.includes(v as string), word = (v: unknown): boolean => typeof v === 'string' && v.length < 40, count = (v: unknown): boolean => Number.isFinite(v);
/** What each saved choice may be. An old, damaged or hand-made save must not stop the game. */
const FITS: Record<Exclude<keyof Options, 'bests' | 'cups'>, (v: unknown) => boolean> = {
  swing: one('drag', 'tap'), between: one('walk', 'skip'), help: one('full', 'numbers', 'off'), sound: one('on', 'off'), others: one('on', 'off'), stockUp: one('on', 'off'), voices: one('near', 'all'), name: word, player: word,
  part: one('all', 'front', 'back'), tee: word, day: one('easy', 'fair', 'tough'), hole: (v) => Number.isInteger(v) && (v as number) > 0, pin: word, wind: one('calm', 'breezy', 'windy'), area: one('range', 'putting', 'chipping'), drill: one(...DRILLS.map(([d]) => d)),
  tv: one('full', 'shots', 'off'), format: one('final', 'full'), rivals: one('relaxed', 'level', 'fierce'),
};
/** Saved settings, with the usual ones in place of any that make no sense. */
export function optionsFrom(saved: unknown): Options {
  const s = object(saved) ? saved : {}, kept = Object.entries(FITS).filter(([k, fits]) => fits(s[k])).map(([k]) => [k, s[k]]);
  const bests = Object.entries(object(s.bests) ? s.bests : {}).filter(([, n]) => count(n)), cups = Object.entries(object(s.cups) ? s.cups : {}).filter(([, c]) => object(c) && count(c.played) && count(c.wins) && count(c.best));
  return { ...DEFAULTS, ...Object.fromEntries(kept), bests: Object.fromEntries(bests), cups: Object.fromEntries(cups) } as Options;
}
export function loadOptions(): Options {
  try { const now = localStorage.getItem('veeter'); return optionsFrom(now ? JSON.parse(now) : fromDam9(JSON.parse(localStorage.getItem('dam9') ?? '{}') as Partial<Options>)); } catch { return optionsFrom(null); }
}
export function saveOptions(o: Options): void { try { localStorage.setItem('veeter', JSON.stringify(o)); } catch { /* private windows */ } }

/** Which best score a round counts towards. */
export function record(course: string, r: { player: string; part: Part; tee: string }): string { return [course, r.part, r.tee, r.player].join('|'); }
