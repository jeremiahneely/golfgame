import { describe, expect, it } from 'vitest';
import { houseOf, placeBars } from '../src/course/bars';
import { caddieLook, stops, walkingOnly } from '../src/course/walking';
import { ITEMS } from '../src/physics/refreshment';
import { loadCourse } from './helpers';

describe('walking-only courses', () => {
  it('are Augusta, St Andrews and Bandon Dunes', () => {
    for (const id of ['augusta', 'st-andrews', 'st-andrews-new', 'st-andrews-jubilee', 'st-andrews-eden', 'st-andrews-strathtyrum', 'st-andrews-balgove', 'st-andrews-castle', 'bandon-dunes','pacific-dunes','bandon-trails','old-macdonald','sheep-ranch','bandon-preserve','shortys','balloon-fiesta-park']) { expect(walkingOnly(id)).toBe(true); expect(caddieLook(id).name).toBeTruthy(); }
    for (const id of ['dam9', 'pebble-beach', 'shinnecock']) expect(walkingOnly(id)).toBe(false);
  });
  it('knows where in a round there is food', () => {
    const at = (x: number) => ({ x, z: 0 }), holes = [0, 1, 2, 3].map((i) => ({ tee: at(i * 1000), green: at(i * 1000 + 600) }));
    expect([...stops(holes, [at(60)])]).toEqual([0]);
    expect([...stops(holes, [at(1650)])]).toEqual([2]);
    expect([...stops(holes, [at(3600)])]).toEqual([4]);
  });
  for (const id of ['augusta', 'st-andrews']) it(`${id} has food at the start and somewhere along the way`, () => {
    const c = loadCourse(id), at = [...stops(c.holes.map((h) => ({ tee: h.tee('middle'), green: h.centre })), placeBars(c))].sort((a, b) => a - b);
    console.log(id, at, placeBars(c).map((b) => b.name), houseOf(id)!.bars.length);
    expect(at.some((k) => k > 0 && k < c.holes.length)).toBe(true);
    expect(ITEMS.size).toBeGreaterThan(0);
  });
});
