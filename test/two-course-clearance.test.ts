import { expect, it } from 'vitest';
import { loadCourse, straight } from './helpers';
import { openCurve } from '../src/course/shapes';
import trace from '../tools/courses/los-altos-hole8-path.json';

it('Los Altos #8 keeps the traced cart path and connecting spur continuous', () => {
  const course = loadCourse('los-altos');
  // Only the hole 8 stretch of the existing loop was traced; the rest is untouched.
  for (const path of [trace.paths[0].line.slice(124, 169), trace.paths[1].line]) {
    const line = openCurve(path as [number, number][], 10);
    const faults: string[] = [];
    for (let i = 2; i < line.length; i += 2) {
      const ax = line[i - 2], az = line[i - 1], bx = line[i], bz = line[i + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5));
      for (let j = 0; j < n; j++) {
        const x = ax + (bx - ax) * j / n, z = az + (bz - az) * j / n;
        if (course.surface(x, z) !== 'path') faults.push(`${x.toFixed(2)},${z.toFixed(2)}: ${course.surface(x, z)}`);
      }
    }
    expect(faults).toEqual([]);
  }
});

it('Canyon Springs #4 keeps the championship tee clear without removing the surveyed oaks', () => {
  const course = loadCourse('canyon-springs');
  course.play(4);
  const tee = course.hole.tees[0];
  const nearby = course.treesNear(tee.x, tee.z).filter(tree => Math.hypot(tree.x - tee.x, tree.z - tee.z) < tree.canopyRadius + 2);
  expect(nearby.length).toBeGreaterThan(0);
  expect(nearby.every(tree => tree.canopyBottom > 3)).toBe(true);
  expect(straight(course, 100, [-5, -3, 0, 3, 5], [4])).toEqual([]);
});


it('Canyon Springs #11 keeps the championship tee camera clear of the oak behind it', () => {
  const course = loadCourse('canyon-springs');
  course.play(11);
  const tee = course.hole.tees[0], a = course.hole.heading(tee);
  const eye = { x: tee.x - Math.sin(a) * 3, z: tee.z + Math.cos(a) * 3 };
  const tree = course.treesNear(eye.x, eye.z).find(oak => Math.hypot(oak.x - 642.5, oak.z + 201.5) < 0.2);
  expect(tree).toBeDefined();
  expect(tree!.canopyBottom).toBeGreaterThan(3);
  expect(straight(course, 100, [-5, -3, 0, 3, 5], [11])).toEqual([]);
});

it('Canyon Springs hole 15 levels the Black/Blue tee and keeps the camera and drive clear', () => {
  const course = loadCourse('canyon-springs');
  course.play(15);
  const [black, blue] = course.hole.tees;
  for (const tee of [black, blue]) {
    const slope = { x: 0, y: 0, z: 0 };
    course.gradient(tee.x, tee.z, slope);
    expect(Math.hypot(slope.x, slope.z)).toBeLessThan(0.015);
  }
  const a = course.hole.heading(black);
  const eye = { x: black.x - Math.sin(a) * 3, z: black.z + Math.cos(a) * 3 };
  const tree = course.treesNear(eye.x, eye.z).find(oak => Math.hypot(oak.x + 585, oak.z + 586.5) < 0.2);
  expect(tree).toBeDefined();
  expect(tree!.canopyBottom).toBeGreaterThan(3);
  expect(straight(course, 100, [-5, -3, 0, 3, 5], [15])).toEqual([]);
});

it('UNM Championship hole 6 levels all five tee markers in their original three pads', () => {
  const course = loadCourse('unm-championship');
  course.play(6);
  for (const tee of course.hole.tees) {
    for (const [dx, dz] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const slope = { x: 0, y: 0, z: 0 };
      course.gradient(tee.x + dx, tee.z + dz, slope);
      expect(Math.hypot(slope.x, slope.z)).toBeLessThan(0.015);
    }
  }
  expect(straight(course, 100, [-5, -3, 0, 3, 5], [6])).toEqual([]);
});
