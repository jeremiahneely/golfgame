import { describe, expect, it } from 'vitest';
import { cardFrom, type Card } from '../src/net/board';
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
});
