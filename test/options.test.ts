import { describe, expect, it } from 'vitest';
import { optionsFrom } from '../src/game/options';

describe('saved settings', () => {
  const usual = optionsFrom(null);
  it('come back as they were', () => {
    const mine = { ...usual, swing: 'tap', name: 'Ann', player: 'walt', part: 'back', tee: 'forward', time: 'dawn', weather: 'frost', pins: 'sunday', ground: 'fast', hole: 7, area: 'chipping', drill: 'long', tv: 'off', format: 'full', rivals: 'fierce', bests: { 'dam9|all|middle|scratch': -2 }, cups: { augusta: { played: 3, wins: 1, best: 1 } } };
    expect(optionsFrom(JSON.parse(JSON.stringify(mine)))).toEqual(mine);
  });
  it('give a level chosen before golfers had names to the golfer who stands for it', () => { expect(optionsFrom({ player: 'five' }).player).toBe('walt'); expect(optionsFrom({ player: 'nobody' }).player).toBe('grace'); });
  it('turn the old three levels into pins and ground', () => { expect(optionsFrom({ day: 'tough', wind: 'calm' })).toEqual({ ...usual, pins: 'hard', ground: 'firm' }); });
  it('fall back to the usual ones where a save is damaged', () => {
    for (const bad of [undefined, 1, 'x', [], { swing: 'kick', hole: 0, bests: null, cups: 5, name: 4, day: null, time: 'noonish', weather: 'hail', pins: 3, ground: 'toString' }]) expect(optionsFrom(bad)).toEqual(usual);
    expect(optionsFrom({ sound: 'off', hole: 'x', bests: { a: 3, b: 'x', c: null }, cups: { a: null, b: { played: 1, wins: 0, best: 4 } } })).toEqual({ ...usual, sound: 'off', bests: { a: 3 }, cups: { b: { played: 1, wins: 0, best: 4 } } });
  });
});
