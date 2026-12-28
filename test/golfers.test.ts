import { expect, it } from 'vitest';
import { Caddie } from '../src/game/caddie';
import { PLAYERS, playerBy, typicalPlayer } from '../src/physics/player';
import { CLUBS, judgeLie, typeBy } from '../src/physics/shot';
import { YARD } from '../src/physics/types';
import { conditions, loadCourse, play } from './helpers';

it('gives every golfer a driver pattern like the ones measured for their handicap', () => {
  const course = loadCourse(); course.play(1);
  const calm = { ...conditions(course), windX: 0, windZ: 0 }, tee = course.tees[0], lie = judgeLie('tee', 0, () => 0.5);
  const widths = [-5, 0, 5, 10, 18, 28].map(typicalPlayer).map((who) => {
    const caddie = new Caddie(course, calm, who), driver = caddie.firstGuess(tee, lie);
    const shots = Array.from({ length: 160 }, (_, i) => { const o = caddie.sample(driver, tee, lie, false, i).carry; return caddie.headingTo(tee, o) - driver.aim; });
    const mean = shots.reduce((a, b) => a + b, 0) / shots.length; return Math.sqrt(shots.reduce((a, b) => a + (b - mean) ** 2, 0) / shots.length);
  });
  // Broadie's amateurs miss by 4 degrees at tour level and 8 at a high handicap; the player's own swing adds to these.
  expect(widths[1]).toBeGreaterThan(2.2); expect(widths[1]).toBeLessThan(3.6); expect(widths[5]).toBeLessThan(8.5);
  for (let i = 1; i < widths.length; i++) expect(widths[i]).toBeGreaterThan(widths[i - 1]);
});

it('hits tour golfers as far as their real counterparts', () => {
  const course = loadCourse(), caddie = new Caddie(course, { ...conditions(course), windX: 0, windZ: 0, airDensity: 1.21 }), lie = judgeLie('tee', 0, () => 0.5);
  const carry = (who: string, club: string) => { caddie.player = playerBy(who); return caddie.stockCarry(CLUBS.find((c) => c.id === club)!, typeBy('full'), 1, lie) / YARD; };
  // Carry in yards at sea level: Trackman's PGA Tour average, then published stock yardages for two of today's best.
  for (const [who, driver, seven] of [['soren', 282, 176], ['cormac', 320, 195], ['wes', 300, 184]] as const) {
    expect(Math.abs(carry(who, 'dr') - driver), who).toBeLessThan(7); expect(Math.abs(carry(who, '7i') - seven), who).toBeLessThan(4);
  }
});

it('scores worse as the handicap rises', () => {
  const course = loadCourse(), over = [0, 10, 28].map(typicalPlayer).map((who) => { const caddie = new Caddie(course, conditions(course), who); let n = 0; for (const h of course.holes) for (const seed of [1, 2, 3]) n += play(course, caddie, h.number, seed).strokes - h.par; return n; });
  expect(over).toEqual([...over].sort((a, b) => a - b)); expect(new Set(over).size, String(over)).toBe(3);
});

it('offers twenty golfers, and files a round under the handicap alone', () => {
  expect(PLAYERS).toHaveLength(20); expect(new Set(PLAYERS.map((p) => p.id)).size).toBe(20);
  expect([...PLAYERS].sort((a, b) => a.hcp - b.hcp)).toEqual(PLAYERS); expect(PLAYERS.filter((p) => p.left).length).toBeLessThan(10);
  // Levels from before golfers had names still mean what they meant.
  for (const level of ['tour', 'scratch', 'five', 'ten', 'eighteen', 'high']) expect(playerBy(level).level).toBe(level);
  expect(playerBy('trevor').hcp).toBe(Math.max(...PLAYERS.map((p) => p.hcp)));
});
