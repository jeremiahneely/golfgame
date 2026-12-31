import { describe, expect, it } from 'vitest';
import { Group, PerspectiveCamera } from 'three';
import { Rush, rushAt } from '../src/render/rush';

describe('speed streaks in the cart', () => {
  it('come only with speed, and only looking the way of travel', () => {
    expect(rushAt(0, 1)).toBe(0); expect(rushAt(8, 1)).toBe(0); expect(rushAt(22, 1)).toBe(1);
    expect(rushAt(16, 1)).toBeGreaterThan(0.3); expect(rushAt(16, 1)).toBeLessThan(0.7);
    expect(rushAt(22, 0)).toBe(0); expect(rushAt(22, -1)).toBe(0);
  });
  it('build up, keep the cart in its patch and go at once on getting out', () => {
    const rush = new Rush(), cart = new Group(), camera = new PerspectiveCamera(65, 0.46, 0.1, 1000);
    camera.position.set(0, 3, -6.5); camera.lookAt(0, 1, 6);
    for (let i = 0; i < 120; i++) rush.aim(1 / 60, camera, { cart, vx: 0, vz: 22 });
    expect(rush.strength).toBeGreaterThan(0.98);
    // It runs from straight ahead, above the cart, which sits low in the middle of the screen.
    expect(Math.abs(rush.from.x)).toBeLessThan(0.01); expect(rush.from.y).toBeGreaterThan(rush.patch.y);
    expect(Math.abs(rush.patch.x)).toBeLessThan(0.01); expect(rush.reach).toBeGreaterThan(6.5); expect(rush.reach).toBeLessThan(10);
    rush.aim(1 / 60, camera, null); expect(rush.strength).toBe(0);
  });
});
