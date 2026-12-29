import type { Career } from './careerState';
import type { CareerEntry } from './tournament';
import type { Item } from '../physics/refreshment';

/** All values are fictional US-dollar cents. Fixed game rates keep saves deterministic. */
const rates: Record<string, number> = { '$': 1, '£': 1.3, 'NZ$': .60, 'CHF': 1.12, 'NOK': .095, 'kr': .0072, '¥': .0068 };
export const ROUND_ALLOWANCE = 1200;
export const START_CASH = 100000, PRO_START_CASH = 1000000;
export interface RefreshmentSpend { cents: number; allowanceUsed: number; day: number }
export const careerCash = (c: Career): number => (c.mode === 'full' ? START_CASH : PRO_START_CASH) + c.history.reduce((sum, r) => sum + 100 * (r.earnings + r.sponsorship - r.cost) - (r.refreshmentCents ?? 0), 0) - (c.active?.career?.refreshments?.cents ?? 0);
export const dollars = (cents: number): string => (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
export function roundSpending(entry: CareerEntry, day: number): RefreshmentSpend {
  const old = entry.refreshments;
  return { cents: old?.cents ?? 0, allowanceUsed: old?.day === day ? old.allowanceUsed : 0, day };
}
export function refreshmentQuote(entry: CareerEntry, day: number, item: Item, price: number, currency: string) {
  const spend = roundSpending(entry, day), cents = Math.max(0, Math.round(price * (rates[currency.trim()] ?? 1) * 100));
  // A modest snack, basic drink or cheap meal qualifies. Alcohol never does.
  const basic = !item.alcohol && (cents <= 500 || ['water', 'coffee', 'tea', 'crisps', 'candy', 'sports', 'soda'].includes(item.id));
  const covered = basic ? Math.min(cents, Math.max(0, ROUND_ALLOWANCE - spend.allowanceUsed)) : 0;
  return { basic, covered, charge: cents - covered };
}
export function recordRefreshment(entry: CareerEntry, day: number, item: Item, price: number, currency: string): number {
  const spend = roundSpending(entry, day), quote = refreshmentQuote(entry, day, item, price, currency);
  entry.refreshments = { ...spend, cents: spend.cents + quote.charge, allowanceUsed: spend.allowanceUsed + quote.covered };
  return quote.charge;
}
