import { isWeather, type WeatherId } from '../course/weather';
import { fromDay, isGround, isPins, type GroundId, type PinsId } from '../game/rules';
import { tidyName, whole, word } from './protocol';

// What a finished round on the friends' leaderboard looks like. The server checks cards with the same rules, so nothing here needs a browser.

/** One finished round. */
export interface Card {
  /** Makes sending it twice harmless. */
  id: string; name: string; course: string; part: 'all' | 'front' | 'back'; holes: number; tee: string; golfer: string; help: 'full' | 'numbers' | 'off';
  weather?: WeatherId; pins?: PinsId; ground?: GroundId; /** One of three levels that stood for all of that in older rounds. */ day?: 'easy' | 'fair' | 'tough';
  strokes: number; par: number; /** What was spent on food and drink, and in what money. */ spent: number; money: string; /** When it was finished. */ at: number;
}
/** A course somebody has a round on. */
export interface Played { course: string; rounds: number; last: number }

export const HELP_NAMES: Record<Card['help'], string> = { full: 'Full', numbers: 'Numbers', off: 'None' };
export const overOf = (c: Card): number => c.strokes - c.par;


/** A card with everything in order, or null. Anybody can send anything. */
export function cardFrom(v: unknown, now: number): Card | null {
  const c = v as Card; if (!c || typeof c !== 'object' || typeof c.id !== 'string' || !/^[a-z0-9-]{8,64}$/i.test(c.id) || typeof c.name !== 'string') return null;
  const name = tidyName(c.name);
  if (!name || !word(c.course) || !['all', 'front', 'back'].includes(c.part) || !word(c.tee) || !word(c.golfer) || !['full', 'numbers', 'off'].includes(c.help)) return null;
  const set = isWeather(c.weather) && isPins(c.pins) && isGround(c.ground); if (!set && !fromDay(c.day)) return null;
  if (!whole(c.holes, 1, 19) || !whole(c.strokes, c.holes, c.holes * 30) || !whole(c.par, c.holes * 2, c.holes * 7)) return null;
  if (typeof c.spent !== 'number' || !(c.spent >= 0 && c.spent <= 100_000) || typeof c.money !== 'string' || c.money.length > 3 || !Number.isFinite(c.at)) return null;
  return { id: c.id, name, course: c.course, part: c.part, holes: c.holes, tee: c.tee, ...(set ? { weather: c.weather, pins: c.pins, ground: c.ground } : { day: c.day }), golfer: c.golfer, help: c.help, strokes: c.strokes, par: c.par, spent: Math.round(c.spent * 100) / 100, money: c.money, at: Math.min(now, Math.max(0, c.at)) };
}
