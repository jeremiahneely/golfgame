import { AVERAGE_WEIGHT, type Player } from './player';

export type ItemKind = 'can' | 'pint' | 'glass' | 'dram' | 'cup' | 'bottle' | 'wrap' | 'bag';
/** Something to eat or drink. */
export interface Item { id: string; name: string; kind: ItemKind; note: string;
  /** Alcohol, where an ordinary beer is 1. */
  alcohol?: number;
  /** How many holes it keeps a golfer going. */
  food?: number;
  /** Caffeine, where a cup of coffee is 1. */
  caffeine?: number }

const list: Item[] = [
  { id: 'beer', name: 'Beer', kind: 'can', note: 'The original birdie juice.', alcohol: 1 },
  { id: 'ale', name: 'Pint of ale', kind: 'pint', note: 'Local, and not in a hurry.', alcohol: 1.1 },
  { id: 'seltzer', name: 'Hard seltzer', kind: 'can', note: 'Tastes of nothing, works like beer.', alcohol: 1 },
  { id: 'transfusion', name: 'Transfusion', kind: 'glass', note: 'Vodka, ginger ale and grape juice.', alcohol: 1.4 },
  { id: 'margarita', name: 'Margarita', kind: 'glass', note: 'On the rocks, with salt.', alcohol: 1.5 },
  { id: 'wine', name: 'Glass of wine', kind: 'glass', note: 'For a more refined slice.', alcohol: 1.2 },
  { id: 'whisky', name: 'Dram of whisky', kind: 'dram', note: 'Neat. Small, and it means it.', alcohol: 1.3 },
  { id: 'fireball', name: 'Cinnamon whiskey', kind: 'dram', note: 'Always somebody’s idea.', alcohol: 1.3 },
  { id: 'water', name: 'Water', kind: 'bottle', note: 'Good for you. Does nothing about the drink.' },
  { id: 'sports', name: 'Sports drink', kind: 'bottle', note: 'Sugar for a hole or two.', food: 2 },
  { id: 'soda', name: 'Soft drink', kind: 'cup', note: 'Sugar for a hole or two.', food: 2, caffeine: 0.35 },
  { id: 'coffee', name: 'Coffee', kind: 'cup', note: 'Wakes you up. Too much gives you the shakes.', caffeine: 1 },
  { id: 'tea', name: 'Tea', kind: 'cup', note: 'A gentler lift than coffee.', caffeine: 0.5 },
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
  { id: 'soup', name: 'Soup of the day', kind: 'cup', note: 'In a cup, the way the caddies have it.', food: 7 },
  { id: 'crisps', name: 'Chips', kind: 'bag', note: 'Better than nothing.', food: 4 },
  { id: 'candy', name: 'Candy bar', kind: 'bag', note: 'Better than nothing.', food: 4 },
];
export const ITEMS: ReadonlyMap<string, Item> = new Map(list.map((i) => [i.id, i]));

/** How somebody is doing: what is in their blood, how long since they ate, what is in the cooler on the cart, and what they owe. */
export interface Condition { drink: number; empty: number; cooler: string[]; tab: number; had: number; caffeine: number;
  /** What is still being digested, in the same measure as `food`. */
  belly: number;
  /** Drinks still sloshing about, of any sort. */
  fluid: number;
  /** What is left of the lift from the latest drinks, which goes long before they do. */
  buzz: number;
  /** Drunk too much just now and about to find out: 1 to pass out, 2 for the end of the round. */
  due: 0 | 1 | 2;
  /** Holes still to be slept through, where friends have to wait for each one. */
  asleep: number }
export const fresh = (): Condition => ({ drink: 0, empty: 0, cooler: [], tab: 0, had: 0, caffeine: 0, belly: 0, fluid: 0, buzz: 0, due: 0, asleep: 0 });
/** Far past any real tab, a wrecked cart priced in yen included. */
export const TAB_MOST = 1e7;
/** Most the cooler on a cart holds. */
export const COOLER = 8;
/** In-game pass-out and round-ending thresholds. Keep these separate from the impairment curves below. */
export const BLACKOUT = 11, FINISHED = 14;
/** The most caffeine that does anything, and the most that is read back from storage. */
const WIRED = 8, ABSURD = 99;
/** What a hole walked off takes away. A liver clears about one drink an hour, and a hole takes about a quarter of one. */
const SOBERS = 0.25, CALMS = 0.12;
/** The lift from a drink fades faster than the drink, and there is no use for more of it than the luckiest amount. */
const FADES = 0.6, LIFT = 3;

/** A straight line through each pair of points. */
function along(points: readonly (readonly [number, number])[], x: number): number {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) { const [a, p] = points[i - 1], [b, q] = points[i]; if (x <= b) return p + ((q - p) * (x - a)) / (b - a); }
  return points[points.length - 1][1];
}
/** Chance that a shot gets the better of a few fates. Two or three drinks is as lucky as it gets. */
const LUCK = [[0, 0], [1, 0.4], [2, 0.7], [3, 0.8], [4.5, 0.4], [6, 0.08], [7, 0]] as const;
const POWER = [[0, 1], [1, 0.985], [2, 0.965], [3, 0.935], [4.5, 0.88], [6, 0.79], [7.5, 0.66]] as const;
/** Past the end of that table every further drink takes a share of what is left, so there is no floor. */
const DRAINS = 0.2;
/** Misses against the same golfer sober. */
const WILD = [[0, 1], [2, 1], [3, 1.1], [4.5, 1.5], [6, 2.3], [7.5, 3.4]] as const;
/** Loose balance: nothing for a drink or two, everything when plastered. */
const SWAY = [[2.4, 0], [4, 0.3], [6, 0.72], [7.5, 1]] as const;

/** What a hole digests, the load at which a golfer starts to drag, the one where it is as bad as it gets, and the one past which nothing more goes down. */
const DIGESTS = 3, HEAVY = 24, BLOATED = 50, BURSTING = 60;
/** The most drinks the stomach holds at once, and how many a hole makes room for. Set far above a thirsty round, so that it only stops somebody buying drinks to run up the tab. */
const HOLDS = 20, DRAINS_OFF = 2;
/** No room for another drink. */
export const brimming = (c: Condition): boolean => c.fluid >= HOLDS;
/** 0 for comfortable and 1 for barely able to turn. */
export const stuffed = (c: Condition): number => Math.max(0, Math.min(1, (c.belly - HEAVY) / (BLOATED - HEAVY)));
/** A meal, as against a drink with sugar in it. */
export const solid = (i: Item): boolean => (i.food ?? 0) > 2;
/** Why this will not go down, or an empty string. */
export const refused = (c: Condition, i: Item): string => (solid(i) ? (c.belly >= BURSTING ? 'Not another bite' : '') : brimming(c) ? 'Not another drop' : '');
/** Holes without food before it starts to tell, and the number at which it is as bad as it gets. */
const PECKISH = 5, STARVED = 17;
/** 0 for a full stomach and 1 for the last hole of a round without a bite. */
export const hunger = (c: Condition): number => Math.max(0, Math.min(1, (c.empty - PECKISH) / (STARVED - PECKISH)));

/** The drink as it shows. A little caffeine hides some of it, though not from the liver. */
export const felt = (c: Condition): number => Math.max(0, c.drink - 0.35 * Math.min(2, c.caffeine));
/** 0 for steady hands and 1 for the worst of the shakes. A couple of drinks settle some of it. */
export const jitters = (c: Condition): number => Math.max(0, Math.min(1, (c.caffeine - 1.5 - 0.5 * Math.min(3, c.drink)) / 2));

/** A golfer of this handicap or better plays for a living and is up early for it. */
const PRO = -4;
/** A tee time before this, by the clock, is an early one, and by this the sleep is out of anybody's eyes. */
const EARLY = 9, AWAKE = 10.5;
/** How much an amateur is still asleep, from 0 to 1, given when the round began and what the clock says now. Caffeine sees to it. */
export function tiredness(c: Condition, p: Pick<Player, 'hcp'>, start: number, now: number): number {
  if (p.hcp <= PRO || start >= EARLY) return 0;
  return Math.max(0, Math.min(1, (AWAKE - now) / (AWAKE - EARLY))) * Math.max(0, 1 - c.caffeine / 0.6);
}

export const luck = (c: Condition): number => Math.min(along(LUCK, c.drink), along(LUCK, c.buzz));
export const sway = (c: Condition): number => along(SWAY, felt(c));
/** Blood alcohol in percent for each standard drink, by Widmark's rule: 14 g over a golfer of average weight times 0.7 for a man and 0.6 for a woman. What a golfer weighs is already in `drink`. */
const PERCENT = { man: 0.0245, woman: 0.0286 };
/** Blood alcohol in percent. Caffeine makes no difference to it. */
export const bloodAlcohol = (c: Condition, woman = false): number => c.drink * (woman ? PERCENT.woman : PERCENT.man);
/** The least blood alcohol that tells on a driver. */
export const TELLS = 0.02;
/** How much of a driver's control it takes away. The steps are the US road safety agency's (NHTSA): attention slips at 0.02, steering gets harder at 0.05, speed control at 0.08, keeping a line and braking at 0.10, and little is left at 0.15. The amounts are a guess. */
const WHEEL = [[0.015, 0], [TELLS, 0.03], [0.05, 0.15], [0.08, 0.32], [0.1, 0.48], [0.15, 0.8], [0.2, 1]] as const;
/** From 0 for a sober driver to 1 for one who can hardly drive at all. */
export const impaired = (bac: number): number => along(WHEEL, bac);
/** Share of every distance that drink, hunger and an early start leave. */
export const strength = (c: Condition, tired = 0): number => { const d = felt(c); return along(POWER, d) * Math.exp(-DRAINS * Math.max(0, d - 7.5)) * (1 - 0.12 * hunger(c)) * (1 - 0.12 * stuffed(c)) * (1 - 0.04 * tired); };
/** Chance of missing the ball altogether. */
export const airshot = (c: Condition): number => { const d = felt(c); return d < 6 ? 0 : Math.min(0.6, 0.08 + 0.08 * (d - 6)); };

/** Sober, on birdie juice, tipsy, drunk or plastered. */
export type Stage = 0 | 1 | 2 | 3 | 4;
export const stage = (c: Condition): Stage => { const d = felt(c); return d < 0.4 ? 0 : d < 3.1 ? 1 : d < 4.5 ? 2 : d < 6 ? 3 : 4; };
const STAGES = ['', 'Birdie juice', 'Tipsy', 'Drunk', 'Plastered'] as const;
/** A few words for the corner of the screen, or nothing when all is well. */
export function mood(c: Condition, tired = 0): string {
  const h = hunger(c), j = jitters(c), s = stuffed(c), out = [stage(c) === 1 && luck(c) < 0.1 ? '' : STAGES[stage(c)], h > 0.66 ? 'Starving' : h > 0.3 ? 'Hungry' : h > 0 ? 'Peckish' : s > 0.5 ? 'Bloated' : s > 0 ? 'Sluggish' : '', tired > 0.15 ? 'Tired' : '', j > 0.5 ? 'Shaking' : j > 0 ? 'Jittery' : ''].filter(Boolean);
  if (!out.length) return '';
  const off = Math.round((1 - strength(c, tired)) * 100), said = out.join(', ').toLowerCase(); return `${said[0].toUpperCase()}${said.slice(1)}${off ? `, ${off}% shorter` : ''}`;
}

/** Swallows something. Drink goes further on an empty stomach, and less far on a full one. Both drink and food go further in a light golfer than a heavy one. Nothing but time takes it away again. */
export function consume(c: Condition, i: Item, weight = AVERAGE_WEIGHT): Condition {
  const share = AVERAGE_WEIGHT / weight;
  const h = hunger(c), hit = (i.alcohol ?? 0) * share * (c.empty < 2 ? 0.85 : 1 + 0.3 * h), drink = c.drink + hit;
  const due = !i.alcohol ? c.due : drink >= FINISHED ? 2 : drink >= BLACKOUT && c.due < 1 ? 1 : c.due;
  return { ...c, drink, due, buzz: Math.min(LIFT, c.buzz + hit), caffeine: Math.min(WIRED, c.caffeine + (i.caffeine ?? 0)), belly: c.belly + (i.food ?? 0) * share, fluid: c.fluid + (solid(i) ? 0 : share), empty: Math.max(0, Math.min(c.empty, STARVED) - (i.food ?? 0)), had: c.had + (i.alcohol ? 1 : 0) };
}
/** Another hole on. */
export const wearOff = (c: Condition, holes = 1): Condition => ({ ...c, drink: Math.max(0, c.drink - SOBERS * holes), buzz: Math.max(0, c.buzz - FADES * holes), caffeine: Math.max(0, c.caffeine - CALMS * holes), belly: Math.max(0, c.belly - DIGESTS * holes), fluid: Math.max(0, c.fluid - DRAINS_OFF * holes), empty: c.empty + holes });

/** Carry grows with the ball speed to about this power. */
const CARRY = 1.85;
/** The same golfer in this condition. Hunger is worst on the greens, where hands shake. */
export function affected(p: Player, c: Condition, tired = 0): Player {
  const h = hunger(c), j = jitters(c), s = stuffed(c), wild = along(WILD, felt(c)) * (1 + 0.25 * tired) * (1 + 0.2 * s); if (!h && !j && !s && !tired && c.drink <= 0) return p;
  return { ...p, speed: p.speed * strength(c, tired) ** (1 / CARRY), aim: p.aim * wild * (1 + 0.15 * h), strike: p.strike * wild * (1 + 0.15 * h), length: p.length * wild * (1 + 0.2 * h), putt: p.putt * wild * (1 + 2.6 * h) * (1 + 1.6 * j), jitter: j };
}

/** Read back from storage, leaving out anything that makes no sense. */
export function conditionFrom(v: unknown): Condition {
  const c = (v ?? {}) as Partial<Condition>, n = (x: unknown, most: number) => (typeof x === 'number' && x > 0 ? Math.min(most, x) : 0);
  return { drink: n(c.drink, ABSURD), belly: n(c.belly, ABSURD), fluid: n(c.fluid, ABSURD), buzz: n(c.buzz, LIFT), caffeine: n(c.caffeine, WIRED), due: c.due === 1 || c.due === 2 ? c.due : 0, asleep: Math.round(n(c.asleep, 99)), empty: n(c.empty, 99), tab: n(c.tab, TAB_MOST), had: Math.round(n(c.had, 999)), cooler: Array.isArray(c.cooler) ? c.cooler.filter((i) => ITEMS.has(i)).slice(0, COOLER) : [] };
}
