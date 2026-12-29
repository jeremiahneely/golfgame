import { isWeather, type WeatherId } from '../course/weather';
import { fromDay, isGround, isPins, type GroundId, type PinsId } from '../game/rules';
import { levelHandicap, levelName, handicap } from '../physics/player';
import { TAB_MOST } from '../physics/refreshment';
import { tidyName, whole, word } from './protocol';

// What a finished round on the friends' leaderboard looks like. The server checks cards with the same rules, so nothing here needs a browser.

/** One finished round. */
export interface Card {
  /** Makes sending it twice harmless. */
  id: string; name: string; course: string; part: 'all' | 'front' | 'back'; holes: number; tee: string; golfer: string; help: 'full' | 'numbers' | 'off';
  weather?: WeatherId; pins?: PinsId; ground?: GroundId; /** One of three levels that stood for all of that in older rounds. */ day?: 'easy' | 'fair' | 'tough';
  careerEvent?: string; careerMajor?: 'masters' | 'pga' | 'us-open' | 'open'; careerUpgradeLevels?: number; careerHandicap?: number;
  strokes: number; par: number; /** What was spent on food and drink, and in what money. */ spent: number; money: string; /** When it was finished. */ at: number;
}
/** A course somebody has a round on. */
export interface Played { course: string; rounds: number; last: number }

export const HELP_NAMES: Record<Card['help'], string> = { full: 'Full', numbers: 'Numbers', off: 'None' };
export const isCareerCard = (c: Card): boolean => c.careerEvent !== undefined || c.careerMajor !== undefined;
/** Old career cards contain only the base handicap bucket and total upgrades.
 * Approximate their improvement using the mean per-level benefit of the seven paths. */
export function cardHandicap(c: Card): number {
  const base = levelHandicap(c.golfer);
  if (!isCareerCard(c)) return base;
  return c.careerHandicap ?? Math.round((base - (c.careerUpgradeLevels ?? 0) * 18 * (.009 * 4 + .016 * 3) / 7) * 10) / 10;
}
export const cardGolferLabel = (c: Card): string => isCareerCard(c) ? `Career mode · approx. ${handicap(cardHandicap(c))} handicap` : levelName(c.golfer);
export const cardGolferKey = (c: Card): string => isCareerCard(c) ? `career:${cardHandicap(c)}` : c.golfer;
export const overOf = (c: Card): number => c.strokes - c.par;
const PARTS: Record<Card['part'], string> = { all: '', front: 'Front nine', back: 'Back nine' };
/** 9 and 18 holes, and either nine of an 18, are told apart. */
export const lengthOf = (c: Card): string => PARTS[c.part] || `${c.holes} holes`;

/** US dollars to one unit of what the courses charge in: the UK government's consular rates for December 2026, rounded. Only used to put spending in order. */
const DOLLARS: Record<string, number> = { $: 1, '£': 1.36, '¥': 0.0062, 'CHF ': 1.19, 'NOK ': 0.1, 'NZ$': 0.55, 'kr ': 0.008 };
export const dollarsOf = (c: Card): number => c.spent * (DOLLARS[c.money] ?? 1);
/** A new fleet cart for a golf course, in US dollars: what councils buying them in 2024 and 2025 paid came to about $6,000 each. */
const CART_DOLLARS = 6000;
/** What a wrecked cart costs to replace in the money a course charges in. */
export const cartPrice = (money: string): number => Math.round(CART_DOLLARS / (DOLLARS[money] ?? 1) / 10) * 10;

/** The orders that all rounds can be put in. */
export const SORTS = { best: 'Best score', worst: 'Worst score', most: 'Most spent', least: 'Least spent', new: 'Newest' } as const;
export type Sort = keyof typeof SORTS;
export const LASTS = [10, 25, 50, 100] as const, SIZES = [5, 10, 25, 50] as const;
/** A page of rounds from all courses. `last` keeps only that many of the newest before anything else; 0 keeps them all. */
export interface Query { sort: Sort; last: number; size: number; page: number; course: string; length: string }
/** One page, how many rounds there are over all pages, and which lengths can be chosen. */
export interface Page { rounds: Card[]; total: number; page: number; lengths: string[] }

/** A query with everything in order, whatever was asked. */
export function queryFrom(get: (key: string) => string | null): Query {
  const sort = get('sort') ?? '', last = Number(get('last')), size = Number(get('size')), page = Math.floor(Number(get('page')));
  return { sort: Object.hasOwn(SORTS, sort) ? sort as Sort : 'new', last: (LASTS as readonly number[]).includes(last) ? last : 0, size: (SIZES as readonly number[]).includes(size) ? size : 10, page: page > 1 ? page : 1, course: (get('course') ?? '').slice(0, 24), length: (get('length') ?? '').slice(0, 12) };
}

/** Rounds that compare equal come newest first. A page past the end gives the last one. */
export function pageOf(cards: readonly Card[], q: Query): Page {
  const newest = cards.filter((c) => !q.course || c.course === q.course).sort((a, b) => b.at - a.at), recent = q.last ? newest.slice(0, q.last) : newest;
  const lengths = [...new Set(recent.map(lengthOf))].sort((a, b) => parseInt(a) - parseInt(b) || a.localeCompare(b));
  const by: Record<Sort, (a: Card, b: Card) => number> = { new: () => 0, best: (a, b) => overOf(a) - overOf(b), worst: (a, b) => overOf(b) - overOf(a), most: (a, b) => dollarsOf(b) - dollarsOf(a), least: (a, b) => dollarsOf(a) - dollarsOf(b) };
  const rows = recent.filter((c) => !q.length || lengthOf(c) === q.length).sort(by[q.sort]), page = Math.min(q.page, Math.max(1, Math.ceil(rows.length / q.size)));
  return { rounds: rows.slice((page - 1) * q.size, page * q.size), total: rows.length, page, lengths };
}


/** A card with everything in order, or null. Anybody can send anything. */
export function cardFrom(v: unknown, now: number): Card | null {
  const c = v as Card; if (!c || typeof c !== 'object' || typeof c.id !== 'string' || !/^[a-z0-9-]{8,64}$/i.test(c.id) || typeof c.name !== 'string') return null;
  const name = tidyName(c.name);
  if (c.careerEvent !== undefined && (typeof c.careerEvent !== 'string' || !c.careerEvent.trim() || c.careerEvent.length > 80 || /[\x00-\x1f<>]/.test(c.careerEvent))) return null;
  if (c.careerMajor !== undefined && !['masters', 'pga', 'us-open', 'open'].includes(c.careerMajor)) return null;
  const career = c.careerEvent !== undefined || c.careerMajor !== undefined;
  if (career ? !whole(c.careerUpgradeLevels, 0, 35) : c.careerUpgradeLevels !== undefined) return null;
  if (c.careerHandicap !== undefined && (!career || typeof c.careerHandicap !== 'number' || !Number.isFinite(c.careerHandicap) || c.careerHandicap < -20 || c.careerHandicap > 54)) return null;
  if (!name || !word(c.course) || !['all', 'front', 'back'].includes(c.part) || !word(c.tee) || !word(c.golfer) || !['full', 'numbers', 'off'].includes(c.help)) return null;
  const set = isWeather(c.weather) && isPins(c.pins) && isGround(c.ground); if (!set && !fromDay(c.day)) return null;
  if (!whole(c.holes, 1, 19) || !whole(c.strokes, c.holes, c.holes * 30) || !whole(c.par, c.holes * 2, c.holes * 7)) return null;
  if (typeof c.spent !== 'number' || !(c.spent >= 0 && c.spent <= TAB_MOST) || typeof c.money !== 'string' || c.money.length > 4 || !Number.isFinite(c.at)) return null;
  return { id: c.id, name, ...(career ? { ...(c.careerEvent ? { careerEvent: c.careerEvent.trim() } : {}), ...(c.careerMajor ? { careerMajor: c.careerMajor } : {}), careerUpgradeLevels: c.careerUpgradeLevels, ...(c.careerHandicap !== undefined ? { careerHandicap: Math.round(c.careerHandicap * 10) / 10 } : {}) } : {}), course: c.course, part: c.part, holes: c.holes, tee: c.tee, ...(set ? { weather: c.weather, pins: c.pins, ground: c.ground } : { day: c.day }), golfer: c.golfer, help: c.help, strokes: c.strokes, par: c.par, spent: Math.round(c.spent * 100) / 100, money: c.money, at: Math.min(now, Math.max(0, c.at)) };
}
