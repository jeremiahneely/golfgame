import type { Player } from './player';

export type ItemKind = 'can' | 'pint' | 'glass' | 'dram' | 'cup' | 'bottle' | 'wrap' | 'bag';
/** Something to eat or drink. */
export interface Item { id: string; name: string; kind: ItemKind; note: string;
  /** Alcohol, where an ordinary beer is 1. */
  alcohol?: number;
  /** How many holes it keeps a golfer going. */
  food?: number;
  /** How much of the drink in someone it helps to clear. */
  clears?: number }

const list: Item[] = [
  { id: 'beer', name: 'Beer', kind: 'can', note: 'The original birdie juice.', alcohol: 1 },
  { id: 'ale', name: 'Pint of ale', kind: 'pint', note: 'Local, and not in a hurry.', alcohol: 1.1 },
  { id: 'seltzer', name: 'Hard seltzer', kind: 'can', note: 'Tastes of nothing, works like beer.', alcohol: 1 },
  { id: 'transfusion', name: 'Transfusion', kind: 'glass', note: 'Vodka, ginger ale and grape juice.', alcohol: 1.4 },
  { id: 'margarita', name: 'Margarita', kind: 'glass', note: 'On the rocks, with salt.', alcohol: 1.5 },
  { id: 'wine', name: 'Glass of wine', kind: 'glass', note: 'For a more refined slice.', alcohol: 1.2 },
  { id: 'whisky', name: 'Dram of whisky', kind: 'dram', note: 'Neat. Small, and it means it.', alcohol: 1.3 },
  { id: 'fireball', name: 'Cinnamon whiskey', kind: 'dram', note: 'Always somebody’s idea.', alcohol: 1.3 },
  { id: 'water', name: 'Water', kind: 'bottle', note: 'Clears the head a little.', clears: 0.5 },
  { id: 'sports', name: 'Sports drink', kind: 'bottle', note: 'Sugar for a hole or two.', food: 2, clears: 0.4 },
  { id: 'soda', name: 'Soft drink', kind: 'cup', note: 'Sugar for a hole or two.', food: 2 },
  { id: 'coffee', name: 'Coffee', kind: 'cup', note: 'Clears the head a little.', clears: 0.5 },
  { id: 'tea', name: 'Tea', kind: 'cup', note: 'Clears the head a little.', clears: 0.5 },
  { id: 'hotdog', name: 'Hot dog', kind: 'wrap', note: 'The turn, in a bun.', food: 9 },
  { id: 'burger', name: 'Green chile cheeseburger', kind: 'wrap', note: 'New Mexico’s answer to everything.', food: 14 },
  { id: 'burrito', name: 'Breakfast burrito', kind: 'wrap', note: 'Egg, potato and green chile.', food: 13 },
  { id: 'fritopie', name: 'Frito pie', kind: 'bag', note: 'Red chile, straight in the bag.', food: 11 },
  { id: 'pimento', name: 'Pimento cheese sandwich', kind: 'wrap', note: 'In green paper, as it must be.', food: 8 },
  { id: 'eggsalad', name: 'Egg salad sandwich', kind: 'wrap', note: 'Soft, white and gone in four bites.', food: 8 },
  { id: 'barbecue', name: 'Pork barbecue', kind: 'wrap', note: 'Pulled, on a bun.', food: 12 },
  { id: 'peach', name: 'Peach ice cream sandwich', kind: 'wrap', note: 'Will not survive the cooler.', food: 4 },
  { id: 'club', name: 'Club sandwich', kind: 'wrap', note: 'Toothpicks included.', food: 13 },
  { id: 'bratwurst', name: 'Bratwurst', kind: 'wrap', note: 'Mustard, no questions.', food: 11 },
  { id: 'haggisroll', name: 'Pork and haggis sausage roll', kind: 'wrap', note: 'The Old Course’s own.', food: 9 },
  { id: 'macpie', name: 'Macaroni pie', kind: 'wrap', note: 'Pasta in pastry. Do not argue.', food: 11 },
  { id: 'soup', name: 'Soup of the day', kind: 'cup', note: 'In a cup, the way the caddies have it.', food: 7, clears: 0.2 },
  { id: 'crisps', name: 'Chips', kind: 'bag', note: 'Better than nothing.', food: 4 },
  { id: 'candy', name: 'Candy bar', kind: 'bag', note: 'Better than nothing.', food: 4 },
];
export const ITEMS: ReadonlyMap<string, Item> = new Map(list.map((i) => [i.id, i]));

/** How somebody is doing: what is in their blood, how long since they ate, what is in the cooler on the cart, and what they owe. */
export interface Condition { drink: number; empty: number; cooler: string[]; tab: number; had: number }
export const fresh = (): Condition => ({ drink: 0, empty: 0, cooler: [], tab: 0, had: 0 });
/** Most the cooler on a cart holds. */
export const COOLER = 8;
/** The most drink anyone holds, and where the bar stops serving. */
const FULL = 9, REFUSED = 6.5;

/** A straight line through each pair of points. */
function along(points: readonly (readonly [number, number])[], x: number): number {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) { const [a, p] = points[i - 1], [b, q] = points[i]; if (x <= b) return p + ((q - p) * (x - a)) / (b - a); }
  return points[points.length - 1][1];
}
/** Chance that a shot gets the better of a few fates. Two or three drinks is as lucky as it gets. */
const LUCK = [[0, 0], [1, 0.4], [2, 0.7], [3, 0.8], [4.5, 0.4], [6, 0.08], [7, 0]] as const;
const POWER = [[0, 1], [1, 0.985], [2, 0.965], [3, 0.935], [4.5, 0.88], [6, 0.79], [7.5, 0.66]] as const;
/** Misses against the same golfer sober. */
const WILD = [[0, 1], [2, 1], [3, 1.1], [4.5, 1.5], [6, 2.3], [7.5, 3.4]] as const;
/** Loose balance: nothing for a drink or two, everything when plastered. */
const SWAY = [[2.4, 0], [4, 0.3], [6, 0.72], [7.5, 1]] as const;

/** Holes without food before it starts to tell, and the number at which it is as bad as it gets. */
const PECKISH = 5, STARVED = 17;
/** 0 for a full stomach and 1 for the last hole of a round without a bite. */
export const hunger = (c: Condition): number => Math.max(0, Math.min(1, (c.empty - PECKISH) / (STARVED - PECKISH)));

export const luck = (c: Condition): number => along(LUCK, c.drink);
export const sway = (c: Condition): number => along(SWAY, c.drink);
/** Share of every distance that drink and hunger leave. */
export const strength = (c: Condition): number => along(POWER, c.drink) * (1 - 0.12 * hunger(c));
/** Chance of missing the ball altogether. */
export const airshot = (c: Condition): number => (c.drink < 6 ? 0 : 0.08 + 0.08 * Math.min(1.5, c.drink - 6));

/** Sober, on birdie juice, tipsy, drunk or plastered. */
export type Stage = 0 | 1 | 2 | 3 | 4;
export const stage = (c: Condition): Stage => (c.drink < 0.4 ? 0 : c.drink < 3.1 ? 1 : c.drink < 4.5 ? 2 : c.drink < 6 ? 3 : 4);
const STAGES = ['', 'Birdie juice', 'Tipsy', 'Drunk', 'Plastered'] as const;
/** A few words for the corner of the screen, or nothing when all is well. */
export function mood(c: Condition): string {
  const h = hunger(c), out = [STAGES[stage(c)], h > 0.66 ? 'Starving' : h > 0.3 ? 'Hungry' : h > 0 ? 'Peckish' : ''].filter(Boolean);
  if (!out.length) return '';
  const off = Math.round((1 - strength(c)) * 100), said = out.join(', ').toLowerCase(); return `${said[0].toUpperCase()}${said.slice(1)}${off ? `, ${off}% shorter` : ''}`;
}

/** Why the bar will not sell this, or an empty string. */
export const refused = (c: Condition, i: Item): string => (i.alcohol && c.drink >= REFUSED ? 'You are cut off' : '');
/** Swallows something. Drink goes further on an empty stomach, and less far on a full one. */
export function consume(c: Condition, i: Item): Condition {
  const h = hunger(c), hit = (i.alcohol ?? 0) * (c.empty < 2 ? 0.85 : 1 + 0.3 * h);
  // Food soaks up a little of what is already there.
  const clears = (i.clears ?? 0) + (i.food ?? 0) * 0.03;
  return { ...c, drink: Math.max(0, Math.min(FULL, c.drink + hit - Math.min(clears, c.drink))), empty: Math.max(0, Math.min(c.empty, STARVED) - (i.food ?? 0)), had: c.had + (i.alcohol ? 1 : 0) };
}
/** Another hole on. */
export const wearOff = (c: Condition, holes = 1): Condition => ({ ...c, drink: Math.max(0, c.drink - 0.7 * holes), empty: c.empty + holes });

/** Carry grows with the ball speed to about this power. */
const CARRY = 1.85;
/** The same golfer in this condition. Hunger is worst on the greens, where hands shake. */
export function affected(p: Player, c: Condition): Player {
  const h = hunger(c), wild = along(WILD, c.drink); if (!h && c.drink <= 0) return p;
  return { ...p, speed: p.speed * strength(c) ** (1 / CARRY), aim: p.aim * wild * (1 + 0.15 * h), strike: p.strike * wild * (1 + 0.15 * h), length: p.length * wild * (1 + 0.2 * h), putt: p.putt * wild * (1 + 2.6 * h) };
}

/** Read back from storage, leaving out anything that makes no sense. */
export function conditionFrom(v: unknown): Condition {
  const c = (v ?? {}) as Partial<Condition>, n = (x: unknown, most: number) => (typeof x === 'number' && x > 0 ? Math.min(most, x) : 0);
  return { drink: n(c.drink, FULL), empty: n(c.empty, 99), tab: n(c.tab, 1e4), had: Math.round(n(c.had, 999)), cooler: Array.isArray(c.cooler) ? c.cooler.filter((i) => ITEMS.has(i)).slice(0, COOLER) : [] };
}
