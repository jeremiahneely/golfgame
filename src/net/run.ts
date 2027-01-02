import { isWeather, type WeatherId } from '../course/weather';
import { tidyName, whole, word } from './protocol';

// What a run over the cart paths of a course looks like on the leaderboard. The server checks runs with the same rules, so nothing here needs a browser.

/** How a run ended: round the whole loop, with the cart beyond repair, with the driver beyond it, or given up. */
export const ENDINGS = { done: 'Finished', wreck: 'Wrecked the cart', dead: 'Did not survive', quit: 'Gave up' } as const;
export type RunEnding = keyof typeof ENDINGS;
/** One run. Times are in milliseconds and `metres` is the length of the whole loop. */
export interface RunCard {
  /** Makes sending it twice harmless. */
  id: string; name: string; course: string; holes: number; ending: RunEnding;
  gates: number; passed: number; /** How much of the loop was driven, in thousandths. Only a finished run has all 1000. */ done: number; metres: number;
  time: number; /** Of the driving: on the cart path, off it, and where there is no path to be on. */ path: number; off: number; gap: number;
  /** The fastest the cart went, in tenths of a metre a second. */ top: number; weather: WeatherId;
  /** Blood alcohol in thousandths of a percent, or 0 when there was too little to affect the driving. */ bac: number; /** When it ended. */ at: number;
}

/** Finished runs by time, then the others by how far they got. */
export const ahead = (a: RunCard, b: RunCard): number => b.done - a.done || a.time - b.time || a.at - b.at;
/** Where a course's fastest run is kept among the player's own bests, in tenths of a second. */
export const trialRecord = (course: string): string => `${course}|trial`;
/** Share of the driving that was on the path, of all that could have been, 0 to 1. */
export const onPath = (r: { path: number; off: number }): number => (r.path + r.off ? r.path / (r.path + r.off) : 1);
/** Milliseconds as a stopwatch shows them. */
export const clock = (ms: number): string => { const t = Math.floor(ms / 100 + 1e-6), m = Math.floor(t / 600), r = t - m * 600; return `${m}:${String(Math.floor(r / 10)).padStart(2, '0')}.${r % 10}`; };
/** The fastest the cart went, in miles an hour. */
export const topMph = (r: { top: number }): number => Math.round((r.top / 10) * 2.23694);
/** How much of the loop was driven, in words. What is left of an unfinished run never rounds up to all of it. */
export const portion = (r: { done: number }): string => `${Math.floor(r.done / 10)}%`;
/** Blood alcohol the way it is written on a charge sheet. */
export const bacText = (r: { bac: number }): string => `${(r.bac / 1000).toFixed(2)}%`;

const DAY = 24 * 3600_000;
/** No cart goes faster, in metres a second. */
const FASTEST = 30;
/** A run with everything in order, or null. Anybody can send anything. */
export function runFrom(v: unknown, now: number): RunCard | null {
  const r = v as RunCard; if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !/^[a-z0-9-]{8,64}$/i.test(r.id) || typeof r.name !== 'string' || !Number.isFinite(r.at)) return null;
  const name = tidyName(r.name); if (!name || !word(r.course) || typeof r.ending !== 'string' || !Object.hasOwn(ENDINGS, r.ending) || !isWeather(r.weather)) return null;
  if (!whole(r.holes, 1, 19) || !whole(r.gates, 2, 2000) || !whole(r.passed, 1, r.gates) || !whole(r.done, 0, 1000) || !whole(r.metres, 100, 60_000) || !whole(r.top, 0, FASTEST * 10) || !whole(r.bac, 0, 999)) return null;
  for (const t of [r.time, r.path, r.off, r.gap]) if (!whole(t, 0, DAY)) return null;
  // All the gates and nothing less is a finished run, and nobody drives further than a cart can in the time.
  const all = r.ending === 'done'; if (all !== (r.passed === r.gates) || all !== (r.done === 1000) || r.path + r.off + r.gap > r.time + 1000 || (r.metres * r.done) / 1000 > (r.time / 1000) * FASTEST + 50) return null;
  return { id: r.id, name, course: r.course, holes: r.holes, ending: r.ending, gates: r.gates, passed: r.passed, done: r.done, metres: r.metres, time: r.time, path: r.path, off: r.off, gap: r.gap, top: r.top, weather: r.weather, bac: r.bac, at: Math.min(now, Math.max(0, r.at)) };
}
