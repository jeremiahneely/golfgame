import { describe, expect, it } from 'vitest';
import { BLACKOUT, FINISHED, ITEMS, affected, airshot, bloodAlcohol, conditionFrom, consume, felt, fresh, hunger, impaired, jitters, luck, stuffed, tiredness, mood, refused, stage, strength, sway, wearOff, type Condition } from '../src/physics/refreshment';
import { AVERAGE_WEIGHT, PLAYERS, SCRATCH, playerBy } from '../src/physics/player';

const item = (id: string) => ITEMS.get(id)!;
const after = (n: number, id = 'beer', c: Condition = { ...fresh(), empty: 3 }): Condition => { for (let i = 0; i < n; i++) c = consume(c, item(id)); return c; };

describe('drink', () => {
  it('makes a golfer luckier for a drink or two, then takes it away', () => {
    expect(luck(fresh())).toBe(0); expect(luck(after(2))).toBeGreaterThan(luck(after(1))); expect(luck(after(6))).toBeLessThan(0.1);
  });
  it('loses the luck long before the drink', () => {
    const later = wearOff(after(3), 5); expect(luck(after(3))).toBeGreaterThan(0.6); expect(luck(later)).toBeLessThan(0.1); expect(later.drink).toBeGreaterThan(1.5); expect(mood(after(2))).toContain('Birdie juice'); expect(mood(later)).not.toContain('Birdie juice'); expect(luck(after(1, 'beer', later))).toBeGreaterThan(0.3);
  });
  it('costs a little strength with every drink', () => {
    const left = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => strength(after(n)));
    left.slice(1).forEach((v, i) => expect(v).toBeLessThan(left[i])); expect(left[2]).toBeGreaterThan(0.95); expect(left[7]).toBeLessThan(0.75);
  });
  it('leaves balance alone at first and wrecks it in the end', () => {
    expect(sway(after(2))).toBe(0); expect(airshot(after(3))).toBe(0); expect(sway(after(7))).toBeGreaterThan(0.85); expect(airshot(after(7))).toBeGreaterThan(0.1); expect(stage(after(7))).toBe(4);
  });
  it('puts blood alcohol where Widmark would, and lets coffee change none of it', () => {
    const two = after(2); expect(bloodAlcohol(two)).toBeCloseTo(0.05, 1); expect(bloodAlcohol(two, true)).toBeGreaterThan(bloodAlcohol(two)); expect(bloodAlcohol(consume(two, ITEMS.get('coffee')!))).toBe(bloodAlcohol(two));
    expect(impaired(0.01)).toBe(0); const at = [0.02, 0.05, 0.08, 0.1, 0.15, 0.2].map(impaired); at.forEach((v, i) => expect(v).toBeGreaterThan(at[i - 1] ?? 0));
  });
  it('wears off with holes played, and with nothing else', () => {
    const d = after(4).drink;
    for (const id of ['water', 'sports', 'coffee', 'tea', 'soup', 'burger', 'club']) expect(after(1, id, after(4)).drink).toBe(d);
    expect(wearOff(after(4)).drink).toBeCloseTo(d - 0.25); expect(wearOff(after(2), 4).drink).toBeCloseTo(after(2).drink - 1); expect(wearOff(after(2), 8).drink).toBe(0);
  });
  it('puts a golfer out, and then out for good', () => {
    expect(after(BLACKOUT - 1).due).toBe(0); expect(after(BLACKOUT).due).toBe(1); expect(after(FINISHED - 1).due).toBe(1); expect(after(FINISHED).due).toBe(2); expect(after(12, 'water', after(BLACKOUT - 1)).due).toBe(0);
    expect(refused(after(12), item('beer'))).toBe('');
  });
  it('keeps four whiskeys from ending play even for the lightest hungry golfer', () => {
    for (const p of PLAYERS) for (const id of ['whisky', 'fireball']) for (const empty of [0, 3, 17]) {
      let c = { ...fresh(), empty };
      for (let n = 0; n < 4; n++) c = consume(c, item(id), p.weight);
      expect(c.due).toBe(0);
      expect(strength(c)).toBeLessThan(strength({ ...fresh(), empty }));
    }
    const four = after(4, 'whisky');
    expect(four.drink).toBeCloseTo(5.2);
    expect(stage(four)).toBe(3);
    expect(sway(four)).toBeGreaterThan(0.5);
    expect(strength(four)).toBeLessThan(0.85);
    // A familiar drink load is still just as severe; it simply no longer forces sleep.
    const severe = after(8);
    expect(severe.due).toBe(0);
    expect(stage(severe)).toBe(4);
    expect(airshot(severe)).toBeCloseTo(0.24);
    expect(sway(severe)).toBe(1);
    expect(strength(severe)).toBeCloseTo(0.66 * Math.exp(-0.1));
    expect(affected(SCRATCH, severe).aim).toBeCloseTo(SCRATCH.aim * 3.4);
  });
  it('retains the higher pass-out and round-ending boundaries for actual menu drinks', () => {
    const whisky = item('whisky');
    const at = (drink: number) => consume({ ...fresh(), empty: 3, drink }, whisky, AVERAGE_WEIGHT);
    expect(at(BLACKOUT - 1.31).due).toBe(0);
    expect(at(BLACKOUT - 1.29).due).toBe(1);
    expect(at(FINISHED - 1.31).due).toBe(1);
    expect(at(FINISHED - 1.29).due).toBe(2);
  });
  it('has no floor under the strength it takes', () => {
    expect(strength(after(16))).toBeLessThan(strength(after(12))); expect(strength(after(30))).toBeLessThan(0.1); expect(strength(after(30))).toBeGreaterThan(0);
  });
  it('is hidden a little by coffee, though not from the liver', () => {
    const drunk = after(5), with1 = after(1, 'coffee', drunk), with9 = after(9, 'coffee', drunk);
    expect(with1.drink).toBe(drunk.drink); expect(sway(with1)).toBeLessThan(sway(drunk)); expect(strength(with1)).toBeGreaterThan(strength(drunk)); expect(felt(with9)).toBeCloseTo(drunk.drink - 0.7);
    expect(after(9, 'coffee', after(BLACKOUT)).due).toBe(1);
  });
  it('hits harder on an empty stomach', () => { expect(after(1, 'beer', { ...fresh(), empty: 16 }).drink).toBeGreaterThan(after(1, 'beer', fresh()).drink); });
});

describe('hunger', () => {
  it('builds over a full round without food, and shows most on the greens', () => {
    const at = (holes: number) => wearOff(fresh(), holes);
    expect(hunger(at(4))).toBe(0); expect(hunger(at(9))).toBeGreaterThan(0.2); expect(hunger(at(17))).toBe(1); expect(mood(at(17))).toContain('Starving');
    const p = affected(SCRATCH, at(17)); expect(p.putt / SCRATCH.putt).toBeGreaterThan(2); expect(p.aim / SCRATCH.aim).toBeLessThan(1.2); expect(p.speed).toBeLessThan(SCRATCH.speed);
  });
  it('is put right by eating at the turn', () => { const fed = consume(wearOff(fresh(), 9), item('hotdog')); expect(hunger(wearOff(fed, 5))).toBe(0); expect(hunger(wearOff(fed, 8))).toBeLessThan(0.3); });
});

describe('caffeine', () => {
  it('gives the shakes, most to somebody sober', () => {
    expect(jitters(after(1, 'coffee'))).toBe(0); expect(jitters(after(3, 'coffee'))).toBeGreaterThan(0.5); expect(jitters(after(3, 'coffee', after(3)))).toBeLessThan(jitters(after(3, 'coffee')));
    const p = affected(SCRATCH, after(3, 'coffee')); expect(p.putt).toBeGreaterThan(SCRATCH.putt * 1.5); expect(p.jitter).toBeGreaterThan(0.5); expect(p.aim).toBe(SCRATCH.aim);
  });
  it('wakes an amateur who is up early, and pros need none', () => {
    const am = { hcp: 0 }, pro = { hcp: -5 };
    expect(tiredness(fresh(), am, 7, 7)).toBe(1); expect(tiredness(fresh(), am, 9.8, 9.8)).toBe(0); expect(tiredness(fresh(), am, 7, 11)).toBe(0); expect(tiredness(fresh(), pro, 7, 7)).toBe(0);
    expect(tiredness(after(1, 'coffee'), am, 7, 7)).toBe(0); expect(tiredness(after(1, 'tea'), am, 7, 7)).toBeLessThan(0.2);
    expect(affected(SCRATCH, fresh(), 1).putt).toBeGreaterThan(SCRATCH.putt); expect(mood(fresh(), 1)).toContain('Tired');
  });
});

describe('eating too much', () => {
  it('makes a golfer sluggish, and in the end nothing more goes down', () => {
    expect(stuffed(after(1, 'burger'))).toBe(0); const heavy = after(3, 'burger'); expect(stuffed(heavy)).toBeGreaterThan(0.5); expect(strength(heavy)).toBeLessThan(0.95); expect(mood(heavy)).toContain('Bloated');
    expect(refused(after(4, 'burger'), item('burger'))).toBe(''); const full = after(5, 'burger'); expect(refused(full, item('burger'))).not.toBe(''); expect(refused(full, item('coffee'))).toBe(''); expect(stuffed(wearOff(full, 16))).toBe(0);
  });
});

describe('weight', () => {
  const down = (who: string, id: string, n: number): Condition => { let c: Condition = { ...fresh(), empty: 3 }; for (let i = 0; i < n; i++) c = consume(c, item(id), playerBy(who).weight); return c; };
  it('lets a heavy golfer drink and eat more than a light one', () => {
    for (const light of ['priya', 'trevor']) {
      expect(down('tank', 'beer', 9).due).toBe(0); expect(down(light, 'beer', 9).due).toBe(1);
      expect(refused(down('tank', 'burger', 6), item('burger'))).toBe(''); expect(refused(down(light, 'burger', 4), item('burger'))).not.toBe('');
    }
  });
});

it('throws out nonsense read back from storage', () => {
  expect(conditionFrom(null)).toEqual(fresh()); expect(conditionFrom({ drink: -4, empty: 'x', cooler: ['beer', 'gravel'], tab: 12 })).toEqual({ ...fresh(), cooler: ['beer'], tab: 12 });
});

it('has room for far more drink than anybody would want, but not for any amount', () => {
  // The dearest trick on the tab: drink after drink with nothing in between.
  let c = fresh(), n = 0; while (!refused(c, item('water')) && n < 99) { c = consume(c, item('water')); n++; }
  expect(n).toBe(20); for (const id of ['sports', 'coffee', 'soda', 'tea', 'beer']) expect(refused(c, item(id))).not.toBe(''); expect(refused(c, item('burger'))).toBe('');
  expect(stuffed(c)).toBe(0); expect(refused(wearOff(c), item('water'))).toBe(''); expect(wearOff(c, 10).fluid).toBe(0);
  // Three drinks a hole, every hole, is never turned away until well past the tenth.
  let d = fresh(); for (let hole = 0; hole < 18; hole++) { for (let i = 0; i < 2; i++) { expect(refused(d, item('water'))).toBe(''); d = consume(d, item('water')); } d = wearOff(d); }
});
