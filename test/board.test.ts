import { describe, expect, it } from 'vitest';
import { cardFrom, cardGolferLabel, cardGolferKey, cardHandicap, pageOf, queryFrom, type Card } from '../src/net/board';
import { HOME, recap } from '../src/game/recap';

const card: Card = { id: 'abcdefgh-1234', name: 'Ann', course: 'dam9', part: 'all', holes: 9, tee: 'middle', weather: 'rain', pins: 'sunday', ground: 'firm', golfer: 'ten', help: 'numbers', strokes: 38, par: 36, spent: 12, money: '$', at: 1000 };

describe('the leaderboard', () => {
  it('takes a good card, tidies it and keeps the time honest', () => {
    expect(cardFrom(card, 5000)).toEqual(card);
    expect(cardFrom({ ...card, name: '  Ann  ', at: 9e12, extra: 1 }, 5000)).toEqual({ ...card, at: 5000 });
  });
  it('still takes and shows rounds from when there were three levels', () => {
    const { weather, pins, ground, ...rest } = card, old: Card = { ...rest, day: 'tough' }; expect([weather, pins, ground]).toHaveLength(3); expect(cardFrom(old, 5000)).toEqual(old); expect(cardFrom(rest, 5000)).toBeNull(); expect(recap(old, 'Sandia', [4], [4]).split('\n')[2]).toMatch(/^Tough conditions/);
  });
  it('preserves career-event provenance and upgrade count, and rejects invalid tags', () => {
    for (const careerMajor of ['masters', 'pga', 'us-open', 'open'] as const) {
      const c = { ...card, careerMajor, careerUpgradeLevels: 4 };
      expect(cardFrom(c, 5000)).toEqual(c);
    }
    expect(cardFrom({ ...card, careerEvent:'The Dam 9 Shootout', careerUpgradeLevels:3 }, 5000)).toEqual({ ...card, careerEvent:'The Dam 9 Shootout', careerUpgradeLevels:3 });
    expect(cardFrom({ ...card, careerEvent:'The Masters', careerMajor:'masters', careerUpgradeLevels:35 }, 5000)).toEqual({ ...card, careerEvent:'The Masters', careerMajor:'masters', careerUpgradeLevels:35 });
    for (const bad of [{ careerEvent:'<bad>', careerUpgradeLevels:0 }, { careerEvent:'', careerUpgradeLevels:0 }, { careerEvent:'Local event' }, { careerMajor: 'muni', careerUpgradeLevels: 0 }, { careerMajor: 'masters', careerUpgradeLevels: 36 }, { careerUpgradeLevels: 0 }]) expect(cardFrom({ ...card, ...bad }, 5000)).toBeNull();
  });
  it('labels career mode with the estimated handicap rather than the upgrade count', () => {
    const legacy = {...card, careerMajor: 'masters' as const, careerUpgradeLevels: 3};
    const modern = {...card, careerEvent:'The Masters', careerMajor:'masters' as const, careerUpgradeLevels:35, careerHandicap:-7.6};
    expect(cardGolferLabel(card)).toBe('10 handicap');
    expect(cardGolferLabel(legacy)).toBe('Career mode · approx. 9.4 handicap');
    expect(cardGolferLabel(modern)).toBe('Career mode · approx. +7.6 handicap');
    expect(cardGolferKey(modern)).toBe('career:-7.6');
    expect(cardHandicap(modern)).toBe(-7.6);
    expect(cardFrom(modern, 5000)).toEqual(modern);
    for (const bad of [{...card,careerHandicap:0},{...modern,careerHandicap:99},{...modern,careerHandicap:NaN}]) expect(cardFrom(bad,5000)).toBeNull();
  });
  it('turns away nonsense', () => {
    for (const bad of [{ name: '' }, { course: '<b>' }, { weather: 'silly' }, { pins: undefined }, { help: 'all' }, { strokes: 3 }, { strokes: 38.5 }, { holes: 40 }, { spent: -1 }, { id: 'x' }]) expect(cardFrom({ ...card, ...bad }, 5000)).toBeNull();
    expect(cardFrom(null, 0)).toBeNull();
  });
  it('writes a recap with a row for each nine and the link to the game', () => {
    const scores = [4, 3, 4, 5, 6, 1, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 8];
    const text = recap({ ...card, holes: 18, strokes: 75, par: 72 }, 'Sandia', scores, Array(18).fill(4), [17]).split('\n');
    expect(text[0]).toBe('Realm Golf+ ⛳ Sandia'); expect(text[1]).toBe('75 (+3) · 10 handicap'); expect(text[2]).toBe('Rain · Sunday pins · Firm course · Caddie: Numbers · Spent $12');
    expect(text.slice(3, 5)).toEqual(['🟩🐦🟩🟨🟥🦅🟩🟩🟩', '🟩🟩🟩🟩🟩🟩🟩🟩⬛']); expect(text[5]).toMatch(/^https:\/\//);
  });
  it('takes a whole round of the six holes at Balloon Fiesta Park', () => {
    const six: Card = { ...card, id: 'abcdefgh-6666', course: 'balloon-fiesta-park', holes: 6, strokes: 20, par: 18, spent: 0 }; expect(cardFrom(six, 5000)).toEqual(six);
    expect(recap(six, 'Balloon Fiesta Park', [3, 2, 3, 4, 3, 5], Array(6).fill(3)).split('\n').slice(3, 5)).toEqual(['🟩🐦🟩🟨🟩🟥', HOME]);
  });
  it('takes what every course charges in', () => {
    for (const money of ['$', '£', '¥', 'CHF ', 'NOK ', 'NZ$', 'kr ']) expect(cardFrom({ ...card, money }, 5000)).toEqual({ ...card, money });
  });
  it('pages the latest rounds and puts all of them in order', () => {
    const r = (id: string, at: number, strokes: number, spent: number, money: string, more: Partial<Card> = {}): Card => ({ ...card, id, at, strokes, spent, money, ...more });
    const all = [r('a', 1, 40, 2000, 'kr '), r('b', 2, 34, 12, '£'), r('c', 3, 36, 15, '$'), r('d', 4, 36, 0, '$', { course: 'sandia', holes: 18, par: 36 }), r('e', 5, 45, 1800, '¥')];
    const ask = (q: Record<string, string>) => pageOf(all, queryFrom((k) => q[k] ?? null)), ids = (q: Record<string, string>) => ask(q).rounds.map((c) => c.id).join('');
    expect(ids({})).toBe('edcba'); expect(ids({ sort: 'best' })).toBe('bdcae'); expect(ids({ sort: 'worst' })).toBe('eadcb');
    // 2000 kr is $16, £12 is $16.32 and ¥1800 is $11.16.
    expect(ids({ sort: 'most' })).toBe('baced'); expect(ids({ sort: 'least' })).toBe('decab');
    expect(ids({ size: '5', page: '9' })).toBe('edcba'); expect(ask({ size: '5', page: '9' }).page).toBe(1);
    expect(ids({ course: 'sandia' })).toBe('d'); expect(ids({ length: '9 holes', sort: 'best' })).toBe('bcae'); expect(ask({}).lengths).toEqual(['9 holes', '18 holes']);
    const many = Array.from({ length: 30 }, (_, i) => r(`m${i}`, i, 36, 0, '$')), third = pageOf(many, queryFrom((k) => ({ last: '25', size: '10', page: '3' })[k] ?? null));
    expect([third.total, third.page, third.rounds.length, third.rounds[0].at]).toEqual([25, 3, 5, 9]);
    expect(queryFrom((k) => ({ sort: 'toString', last: '7', size: '9999', page: '-2' })[k] ?? null)).toEqual({ sort: 'new', last: 0, size: 10, page: 1, course: '', length: '' });
  });
});
