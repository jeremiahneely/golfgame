import { describe, expect, it } from 'vitest';
import { Group, PerspectiveCamera, Vector3 } from 'three';
import { Rush, rushAt } from '../src/render/rush';

describe('motion blur in the cart', () => {
  it('comes only with speed', () => {
    expect(rushAt(0)).toBe(0); expect(rushAt(8)).toBe(0); expect(rushAt(22)).toBe(1);
    expect(rushAt(14)).toBeGreaterThan(0.3); expect(rushAt(14)).toBeLessThan(0.7);
  });
  it('knows which way the eye travels and where the cart is, and goes at once on getting out', () => {
    const rush = new Rush(), cart = new Group(), camera = new PerspectiveCamera(65, 0.46, 0.1, 1000);
    camera.position.set(0, 2, -6); camera.lookAt(0, 2, 6);
    for (let i = 0; i < 120; i++) rush.aim(1 / 60, camera, { cart, vx: 0, vz: 22 });
    expect(rush.strength).toBeGreaterThan(0.98);
    // Straight ahead, which to the eye is down its -z, about 22 m/s for a 30th of a second.
    expect(rush.travel.z).toBeCloseTo(-22 / 30, 1); expect(Math.hypot(rush.travel.x, rush.travel.y)).toBeLessThan(0.01);
    const within = (x: number, y: number, z: number): boolean => { const p = new Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(rush.cart); return Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) < 1; };
    expect(within(0, 1, 0)).toBe(true); expect(within(0.5, 1.9, -1.1)).toBe(true);
    // The ground under it and whatever is beside it stream by.
    expect(within(0, 0, 0)).toBe(false); expect(within(1.2, 1, 0)).toBe(false); expect(within(0, 1, 3)).toBe(false);
    rush.aim(1 / 60, camera, null); expect(rush.strength).toBe(0);
  });
});
