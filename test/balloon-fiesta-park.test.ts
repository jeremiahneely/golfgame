import { describe, expect, it } from 'vitest';
import { cardFrom, type Card } from '../src/net/card';
import { recap } from '../src/game/recap';
import { holesOf } from '../src/game/round';
import { loadCourse } from './helpers';

describe('the pitch and putt at Balloon Fiesta Park', () => {
  const course = loadCourse('balloon-fiesta-park'), scores = [3, 2, 3, 4, 3, 5], pars = course.holes.map((h) => h.par);
  it('has six par 3s at the lengths on the card', () => {
    expect(pars).toEqual([3, 3, 3, 3, 3, 3]);
    [185, 145, 65, 85, 120, 105].forEach((yards, i) => expect(Math.abs(course.holes[i].length('middle') / 0.9144 - yards), `hole ${i + 1}`).toBeLessThan(3));
  });
  it('keeps the water off the four open holes and brings it into the last two', () => {
    const wet = course.holes.map((h) => { const t = h.tee('middle'); let near = Infinity; for (let i = 0; i <= 60; i++) { const x = t.x + ((h.centre.x - t.x) * i) / 60, z = t.z + ((h.centre.z - t.z) * i) / 60; for (let a = 0; a < 12; a++) for (let r = 0; r < 25; r += 1) if (course.fields.water.bilinear(x + Math.cos(a / 12 * 2 * Math.PI) * r, z + Math.sin(a / 12 * 2 * Math.PI) * r) > 0) near = Math.min(near, r); } return near; });
    for (const d of wet.slice(1, 4)) expect(d).toBe(Infinity); expect(wet[4]).toBeLessThan(25); expect(wet[5]).toBe(0);
  });
  it('makes a whole round of six holes, on the leaderboard and in the recap', () => {
    expect(holesOf(course.holes, 'all')).toHaveLength(6);
    const card: Card = { id: 'abcdefgh-6666', name: 'Ann', course: 'balloon-fiesta-park', part: 'all', holes: 6, tee: 'middle', day: 'fair', golfer: 'ten', help: 'numbers', strokes: 20, par: 18, spent: 0, money: '$', at: 1000 };
    expect(cardFrom(card, 5000)).toEqual(card);
    expect(recap(card, 'Balloon Fiesta Park', scores, pars).split('\n').slice(3, 5)).toEqual(['🟩🐦🟩🟨🟩🟥', 'https://veeter-golf.jeremiah-neely.workers.dev']);
  });
});
