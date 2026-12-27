import { describe, expect, it } from 'vitest';
import { caddieLook, stops, walkingOnly } from '../src/course/walking';
import { COURSES } from './helpers';

describe('walking-only courses', () => {
  it('are the ones that are walked in real life', () => {
    const walked = ['augusta', 'balloon-fiesta-park', 'bandon-dunes', 'bandon-preserve', 'bandon-trails', 'bethpage-black', 'kawana-fuji', 'old-macdonald', 'pacific-dunes', 'royal-county-down', 'royal-portrush-valley', 'royal-portrush', 'sheep-ranch', 'shortys', 'st-andrews-balgove', 'st-andrews-castle', 'st-andrews-eden', 'st-andrews-jubilee', 'st-andrews-new', 'st-andrews-strathtyrum', 'st-andrews', 'sunningdale-old'];
    expect(COURSES.filter(walkingOnly)).toEqual(walked.filter((id) => COURSES.includes(id))); for (const id of walked) expect(caddieLook(id).name).toBeTruthy();
  });
  it('knows where in a round there is food', () => {
    const at = (x: number) => ({ x, z: 0 }), holes = [0, 1, 2, 3].map((i) => ({ tee: at(i * 1000), green: at(i * 1000 + 600) }));
    expect([...stops(holes, [at(60)])]).toEqual([0]);
    expect([...stops(holes, [at(1650)])]).toEqual([2]);
    expect([...stops(holes, [at(3600)])]).toEqual([4]);
  });
});
