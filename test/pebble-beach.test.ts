import { describe, expect, it } from 'vitest';
import menu from '../src/menu/menu-data.json';
import { COURSES, loadCourse } from './helpers';

describe.runIf(COURSES.includes('pebble-beach'))('Pebble Beach', () => {
  const course = loadCourse('pebble-beach');
  const json = menu.courses['pebble-beach'];

  it('has all 18 holes near the lengths on the card', () => {
    const card = [378, 509, 397, 333, 189, 498, 107, 416, 483, 444, 370, 202, 401, 559, 393, 400, 182, 541];
    card.forEach((yards, i) => {
      expect(Math.abs(json.holes[i].yards[0] - yards), `hole ${i + 1}`).toBeLessThan(15);
    });
  });

  it('is on the sea, rolls like any parkland course and has rock and beach', () => {
    expect(course.shore).toBe(true);
    expect(course.links).toBe(false);
    const found = new Set<string>();
    for (let x = -350; x <= 530; x += 6) for (let z = -900; z <= 900; z += 6) found.add(course.surface(x, z));
    for (const surface of ['rock', 'waste', 'water', 'fairway', 'green']) expect(found, surface).toContain(surface);
  });

  it('puts water between the tee and the 8th green', () => {
    course.play(8);
    const line = Array.from({ length: 400 }, (_, i) => course.hole.toward(course.hole.tee('middle'), i));
    expect(line.some((p) => course.surface(p.x, p.z) === 'water' || course.surface(p.x, p.z) === 'waste')).toBe(true);
  });
});
