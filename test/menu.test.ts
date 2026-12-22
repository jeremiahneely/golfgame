import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Caddie } from '../src/game/caddie';
import type { MenuData } from '../src/menu/data';
import json from '../src/menu/menu-data.json';
import { PLAYERS } from '../src/physics/player';
import { CLUBS, SHOT_TYPES, judgeLie } from '../src/physics/shot';
import { YARD, airDensity } from '../src/physics/types';
import { COURSES, loadCourse } from './helpers';

const data = json as unknown as MenuData;
describe.each(COURSES)('menus on %s', (id) => {
  const course = loadCourse(id), info = data.courses[id];
  it('shows the course as it plays (if not, run npm run assets:menu)', () => {
    expect(info.tees.map((t) => t.id)).toEqual(course.holes[0].tees.map((t) => t.id));
    expect(info.pins.map((p) => p.id)).toEqual(course.holes[0].pins.map((p) => p.id));
    expect(info.holes.map((h) => [h.number, h.par, h.index, h.name, h.yards])).toEqual(course.holes.map((h) => [h.number, h.par, h.index, h.name, course.holes[0].tees.map((t) => Math.round(h.length(t.id) / YARD))]));
  });
  it('shows the practice ground', () => {
    expect(info.practice.areas.map((a) => [a.kind, a.name])).toEqual(course.areas.map((a) => [a.kind, a.name]));
    const range = course.data.practice.range; if (range) expect(info.practice.areas[0].hint).toContain(`with ${range.targets.length} `);
  });
  it('tells the truth about distances', () => {
    const c = new Caddie(course, { windX: 0, windZ: 0, stimp: 10, firmness: 0.5, airDensity: airDensity(course.data.elevation, 22) }), lie = judgeLie('tee', 0, () => 0.5);
    for (const p of PLAYERS) { c.player = p; expect(info.carries[p.id][0], p.id).toBe(Math.round(c.stockCarry(CLUBS[0], SHOT_TYPES[0], 1, lie) / YARD)); }
  });
  it('has every picture', () => {
    for (const kind of ['view', 'view-tall', 'golfer', 'golfer-tall', 'thumb']) expect(existsSync(new URL(`../public/menu/${id}-${kind}.webp`, import.meta.url)), kind).toBe(true);
  });
});
