import type { Part } from './round';
import type { DayId, WindPreset } from './rules';
import type { SwingStyle } from './swing';

export type Help = 'full' | 'numbers' | 'off';
/** Everything the player has chosen, remembered between visits. */
export interface Options { swing: SwingStyle; between: 'walk' | 'skip'; help: Help; sound: 'on' | 'off'; player: string; part: Part; tee: string; day: DayId; hole: number; pin: string; wind: WindPreset; bests: Record<string, number> }
const DEFAULTS: Options = { swing: 'drag', between: 'walk', help: 'numbers', sound: 'on', player: 'scratch', part: 'all', tee: 'middle', day: 'fair', hole: 1, pin: 'middle', wind: 'breezy', bests: {} };

export function loadOptions(): Options {
  try {
    const now = localStorage.getItem('veeter'); if (now) return { ...DEFAULTS, ...(JSON.parse(now) as Partial<Options>) };
    // Settings from when the Dam 9 was the only course, with best scores kept by tee alone.
    const old = JSON.parse(localStorage.getItem('dam9') ?? '{}') as Partial<Options>;
    return { ...DEFAULTS, ...old, bests: Object.fromEntries(Object.entries(old.bests ?? {}).map(([tee, n]) => [`dam9|all|${tee}|scratch`, n])) };
  } catch { return { ...DEFAULTS }; }
}
export function saveOptions(o: Options): void { try { localStorage.setItem('veeter', JSON.stringify(o)); } catch { /* private windows */ } }

/** Which best score a round counts towards. */
export function record(course: string, r: { player: string; part: Part; tee: string }): string { return [course, r.part, r.tee, r.player].join('|'); }
