import { describe, expect, it } from 'vitest';
import { lampLight, lampMap, type Lamp } from '../src/course/lamps';
import { COURSES, loadCourse } from './helpers';

const length = (h: { tees: { x: number; z: number }[]; centre: { x: number; z: number } }, t: number): number => Math.hypot(h.tees[t].x - h.centre.x, h.tees[t].z - h.centre.z) / 0.9144;

describe('floodlights', () => {
  const lamp: Lamp = [0, 0, 20, 30, 0], map = lampMap([lamp], -200, -200, 400, 400);
  it('light what they are aimed at, more than what is behind them, and nothing far off', () => {
    expect(lampLight(map, 25, 0)).toBeGreaterThan(lampLight(map, -25, 0) * 1.5); expect(lampLight(map, 60, 0)).toBeLessThan(lampLight(map, 20, 0)); expect(lampLight(map, 180, 180)).toBe(0);
  });
  it('add up where two reach', () => { const both = lampMap([lamp, [50, 0, 20, 20, 0]], -200, -200, 400, 400); expect(lampLight(both, 25, 0)).toBeGreaterThan(lampLight(map, 25, 0)); });
});

describe.skipIf(!COURSES.includes('lafortune-par3'))('LaFortune par 3 at night', () => {
  const course = loadCourse('lafortune-par3'), h = course.heights, lights = course.data.lights!, map = lampMap(lights, h.minX, h.minZ, 1500, 1700);
  it('has eighteen par 3s, each as long as the scorecard says from the blue tees', () => {
    const card = [120, 158, 169, 138, 122, 104, 155, 119, 137, 101, 140, 112, 130, 148, 96, 184, 143, 125]; expect(course.holes.every((x) => x.par === 3)).toBe(true); expect(course.holes).toHaveLength(18);
    course.holes.forEach((x, i) => expect(Math.abs(length(x, 0) - card[i]), `hole ${i + 1}`).toBeLessThan(10));
  });
  it('lights every green and every tee, and leaves the far fairways of the main course dark', () => {
    expect(course.data.look?.night).toBe(true);
    for (const x of course.holes) { expect(lampLight(map, x.centre.x, x.centre.z), `green ${x.number}`).toBeGreaterThan(0.5); for (const t of x.tees) expect(lampLight(map, t.x, t.z), `tee ${x.number}`).toBeGreaterThan(0.3); }
    expect(lampLight(map, 361, 622)).toBeLessThan(0.05);
  });
  it('keeps the poles off the greens, tees and sand', () => { for (const [x, z] of lights) expect(['green', 'tee', 'sand', 'water'], `pole at ${x}, ${z}`).not.toContain(course.surface(x, z)); });
});

describe.skipIf(!COURSES.includes('lafortune'))('LaFortune, the main 18', () => {
  const course = loadCourse('lafortune');
  it('is a par 72 that starts and ends each nine by the clubhouse, in daylight', () => {
    expect(course.holes.reduce((n, x) => n + x.par, 0)).toBe(72); expect(course.data.look?.night).toBeFalsy();
    const house = { x: -205, z: 16 }; for (const p of [course.holes[0].tees[0], course.holes[9].tees[0], course.holes[8].centre, course.holes[17].centre]) expect(Math.hypot(p.x - house.x, p.z - house.z)).toBeLessThan(260);
    expect(course.holes.map((x) => x.index).sort((a, b) => a - b)).toEqual(course.holes.map((_, i) => i + 1));
  });
});
