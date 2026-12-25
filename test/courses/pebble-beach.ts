import { expect } from 'vitest';
import { clearSpot } from '../../src/game/drops';
import type { Facts } from '../helpers';

export default {
  'is on the sea and has rock and beach': (course) => {
    expect(course.shore).toBe(true);
    const found = new Set<string>();
    for (let x = -350; x <= 530; x += 6) for (let z = -900; z <= 900; z += 6) found.add(course.surface(x, z));
    for (const surface of ['rock', 'waste', 'water', 'fairway', 'green']) expect(found, surface).toContain(surface);
  },
  'puts water between the tee and the 8th green': (course) => {
    course.play(8);
    const line = Array.from({ length: 400 }, (_, i) => course.hole.toward(course.hole.tee('middle'), i));
    expect(line.some((p) => course.surface(p.x, p.z) === 'water' || course.surface(p.x, p.z) === 'waste')).toBe(true);
  },
  'has rocks standing out of the sea that a ball can come to rest on, and a way back up from them': (course) => {
    course.play(8); const reefs: { x: number; z: number }[] = [];
    for (let x = -330; x <= 180; x += 3) for (let z = 330; z <= 840; z += 3) if (course.fields.water.bilinear(x, z) > 0 && course.surface(x, z) === 'rock') reefs.push({ x, z });
    expect(reefs.length).toBeGreaterThan(100);
    for (const r of reefs) expect(course.height(r.x, r.z)).toBeGreaterThan(course.data.sea!);
    const drop = clearSpot(course, { x: 31, z: 548 }).back!;
    expect(course.crag(drop.x, drop.z)).toBe(0); expect(Math.hypot(drop.x - course.pin.x, drop.z - course.pin.z)).toBeGreaterThan(138);
  },
  'leaves every tee, fairway and green as surveyed, clear of the rock': (course) => {
    for (const h of course.holes) for (const p of [...h.tees, h.centre]) expect(course.crag(p.x, p.z), `hole ${h.number}`).toBe(0);
  },
} satisfies Facts;
