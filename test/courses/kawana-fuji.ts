import { expect } from 'vitest';
import { build } from '../../src/courses/kawana-fuji';
import { straight, type Facts } from '../helpers';

export default {
  'has its cliffs, both sets of greens and Mount Fuji': (course) => {
    const { bunkers, greens, sea, tees, trees, water } = course.data, landmarks = build(course);
    expect([greens.length, bunkers.length, tees.length, sea]).toEqual([26, 72, 62, -60]); expect(water.every((w) => w.sea)).toBe(true); expect(trees.length).toBeGreaterThan(5000);
    expect(landmarks.getObjectByName('Mount Fuji – angular, measured terrain skyline')).toBeDefined(); expect(landmarks.children.length).toBeGreaterThan(10);
  },
  'has palms only where the aerial photos show them, along the 11th and 12th': (course) => {
    const palms = course.data.trees.filter((t) => t[4] >= 2);
    expect(palms).toHaveLength(21); expect(course.data.treeSets).toContain('trees-florida'); expect(course.data.species?.slice(2)).toEqual([['palm-a'], ['palm-b'], ['palm-c']]);
    expect(palms.some((t) => Math.hypot(t[0] - 1289, t[1] - 150) < 0.2)).toBe(true);
    for (const [x, z] of palms) {
      expect(course.surface(x, z)).not.toMatch(/fairway|tee|green|sand|water/);
      expect(course.treesNear(x, z).some((t) => Math.hypot(t.x - x, t.z - z) < 0.15 && t.trunkRadius < 0.5 && t.canopyRadius < 3.5)).toBe(true);
    }
  },
  // Jeremiah's drives kept hitting trees by the tees that are not there in real life.
  'leaves a way out from every tee for a ball hit straight down the hole': (course) => { expect(straight(course, 150, [-3, -1.5, 0, 1.5, 3])).toEqual([]); },
} satisfies Facts;
