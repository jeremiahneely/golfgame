import type { Career, CareerEvent, CareerLevel, CareerResult } from './careerState';
import type { CareerEntry } from './tournament';
import type { Item } from '../physics/refreshment';
import type { Player } from '../physics/player';

/** All values are fictional US-dollar cents. Fixed game rates keep saves deterministic. */
const rates: Record<string, number> = { '$': 1, '£': 1.3, 'NZ$': .60, 'CHF': 1.12, 'NOK': .095, 'kr': .0072, '¥': .0068 };
export const ROUND_ALLOWANCE = 1200;
export const START_CASH = 40000, PRO_START_CASH = 80000;
const grants: Record<CareerLevel, number> = { amateur: 6000, developmental: 12000, professional: 20000 };
export interface RefreshmentSpend { cents: number; allowanceUsed: number; day: number }
export const UPGRADE_CATALOG = {
  driver: { name: 'Driver fitting', kind: 'Equipment', cost: 18000, detail: 'More driver ball speed and tighter tee-shot dispersion.' },
  irons: { name: 'Iron fitting', kind: 'Equipment', cost: 20000, detail: 'Tighter iron dispersion and more consistent approach shots.' },
  wedges: { name: 'Wedge fitting', kind: 'Equipment', cost: 14000, detail: 'More consistent wedge strikes and distance control.' },
  putter: { name: 'Putter fitting', kind: 'Equipment', cost: 14000, detail: 'Improved starting line and pace on the greens.' },
  swing: { name: 'Full-swing lessons', kind: 'Lessons', cost: 12000, detail: 'Better aim, strike and distance control throughout the bag.' },
  shortGame: { name: 'Short-game lessons', kind: 'Lessons', cost: 12000, detail: 'More reliable wedges, bunker shots and bad-lie escapes.' },
  putting: { name: 'Putting lessons', kind: 'Lessons', cost: 10000, detail: 'More consistent putting line and pace.' },
} as const;
export type UpgradeId = keyof typeof UPGRADE_CATALOG;
export type Upgrades = Partial<Record<UpgradeId, number>>;
export const MAX_UPGRADE = 5;
export const upgradeLevel = (upgrades: Upgrades | undefined, id: UpgradeId): number => Math.min(MAX_UPGRADE, Math.max(0, Math.floor(upgrades?.[id] ?? 0) || 0));
export const upgradeCost = (id: UpgradeId, level: number): number => UPGRADE_CATALOG[id].cost * (level + 1);
export const upgradeTotal = (upgrades?: Upgrades): number => (Object.keys(UPGRADE_CATALOG) as UpgradeId[]).reduce((sum, id) => sum + UPGRADE_CATALOG[id].cost * upgradeLevel(upgrades, id) * (upgradeLevel(upgrades, id) + 1) / 2, 0);
export const eventAllowance = (level: CareerLevel): number => grants[level];
/** Reward performance independently of real tournament purse earnings. Only a completed finish earns an allowance. */
export function performanceAllowance(r: Pick<CareerResult, 'event' | 'status' | 'place'>): number {
  if (r.status !== 'played' && r.status !== 'simulated') return 0;
  const base = eventAllowance(r.event.level);
  const p = r.place;
  if (p === null || p < 1) return 0;
  return Math.round(base * (p === 1 ? 3 : p <= 3 ? 2 : p <= 10 ? 1.5 : p <= 20 ? 1.25 : 1));
}
/** Muni events are free; qualifying school and higher circuits require an entry fee. */
export const eventEntryFee = (e: Pick<CareerEvent, 'level' | 'qualifying'>): number => e.level === 'professional' || (e.level === 'developmental' && e.qualifying) ? 10000 : e.level === 'developmental' || e.qualifying ? 5000 : 0;
/** Old completed rounds and already-entered tournaments are grandfathered. */
export const entryFeeTotal = (c: Career): number => c.history.reduce((sum, r) => sum + (r.entryFeeCents ?? 0), 0) + (c.active?.career?.entryFeeCents ?? 0);
export const allowanceTotal = (c: Career): number => c.history.reduce((sum, r) => sum + performanceAllowance(r), 0);
export const refreshmentTotal = (c: Career): number => c.history.reduce((sum, r) => sum + (r.refreshmentCents ?? 0), 0) + (c.active?.career?.refreshments?.cents ?? 0);
/** This allowance is separate from the professional purse, sponsors and travel ledger. */
export const careerCash = (c: Career): number => (c.mode === 'full' ? START_CASH : PRO_START_CASH) + allowanceTotal(c) - entryFeeTotal(c) - refreshmentTotal(c) - upgradeTotal(c.upgrades);
export const dollars = (cents: number): string => (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
export function purchaseUpgrade(c: Career, id: UpgradeId): boolean {
  if (c.active || !Object.hasOwn(UPGRADE_CATALOG, id)) return false;
  const level = upgradeLevel(c.upgrades, id);
  if (level >= MAX_UPGRADE || upgradeCost(id, level) > careerCash(c)) return false;
  c.upgrades = { ...c.upgrades, [id]: level + 1 };
  return true;
}
/** Career-only physics modifiers, applied to a fresh player copy rather than the global roster. */
export function upgradedPlayer(base: Player, up?: Upgrades): Player {
  if (!up) return base;
  const l = (id: UpgradeId) => upgradeLevel(up, id);
  return { ...base, long: base.long * (1 + .015 * l('driver')), driver: base.driver * .95 ** l('driver'),
    irons: base.irons * .94 ** l('irons'), wedges: base.wedges * .95 ** l('wedges') * .94 ** l('shortGame'),
    aim: base.aim * .96 ** l('swing'), strike: base.strike * .96 ** l('swing'), length: base.length * .97 ** l('swing'),
    sand: base.sand * .94 ** l('shortGame'), escape: base.escape * .95 ** l('shortGame'),
    putt: base.putt * .96 ** l('putter') * .94 ** l('putting') };
}
/** Simulated player cards receive the same direction of improvement, not rival cards. */
export function upgradeSimulation(up?: Upgrades) {
  const l = (id: UpgradeId) => upgradeLevel(up, id);
  return { strokes: .009 * (l('driver') + l('irons') + l('wedges') + l('putter')) + .016 * (l('swing') + l('shortGame') + l('putting')),
    spread: .99 ** (l('driver') + l('irons') + l('wedges') + l('putter')) * .985 ** (l('swing') + l('shortGame') + l('putting')) };
}
/** Approximate game handicap, not an official handicap index. Use the same expected
 * 18-hole improvement as the simulated career and preserve the original golfer profile. */
export function careerHandicap(base: number, up?: Upgrades): number {
  return Math.round((base - 18 * upgradeSimulation(up).strokes) * 10) / 10;
}
export function roundSpending(entry: CareerEntry, day: number): RefreshmentSpend {
  const old = entry.refreshments;
  return { cents: old?.cents ?? 0, allowanceUsed: old?.day === day ? old.allowanceUsed : 0, day };
}
export function refreshmentQuote(entry: CareerEntry, day: number, item: Item, price: number, currency: string) {
  const spend = roundSpending(entry, day), cents = Math.max(0, Math.round(price * (rates[currency.trim()] ?? 1) * 100));
  const basic = !item.alcohol && (cents <= 500 || ['water', 'coffee', 'tea', 'crisps', 'candy', 'sports', 'soda'].includes(item.id));
  const covered = basic ? Math.min(cents, Math.max(0, ROUND_ALLOWANCE - spend.allowanceUsed)) : 0;
  return { basic, covered, charge: cents - covered };
}
export function recordRefreshment(entry: CareerEntry, day: number, item: Item, price: number, currency: string): number {
  const spend = roundSpending(entry, day), quote = refreshmentQuote(entry, day, item, price, currency);
  entry.refreshments = { ...spend, cents: spend.cents + quote.charge, allowanceUsed: spend.allowanceUsed + quote.covered };
  return quote.charge;
}
