import { PerspectiveCamera } from 'three';
import { expect, it } from 'vitest';
import { Cart } from '../src/actors/cart';
import { Golfer } from '../src/actors/golfer';
import { CameraRig } from '../src/game/camera';
import { Explorer, type Crash } from '../src/game/explore';
import { golferAssets } from './golferFixture';
import { Stagger } from '../src/game/stagger';
import { impaired } from '../src/physics/refreshment';
import { loadCourse } from './helpers';

const DT = 1 / 60, course = loadCourse('dam9'), golfer: Golfer = new Golfer(golferAssets(), { height: (x, z) => course.stand(x, z, golfer.group.position.y) }), e = new Explorer(course, golfer, new Cart(), new CameraRig(new PerspectiveCamera(), course));
const car = e.cartAt as { x: number; y: number; z: number; yaw: number; vx: number; vz: number }, OPEN = { x: -195, z: -540, yaw: 4.68 };
const downs: Crash[] = []; e.onDown = (c) => { downs.push(c); return false; };
/** Drives along a line for some seconds, steering back to it as a careful player would, and tells how far off it the cart got and whether it crashed. */
function along(sway: number, throttle: number, seconds = 7): { off: number; crashed: boolean } {
  e.reset(); e.stagger.wheel = sway; for (let t = 0; t < 4; t += DT) e.stagger.update(DT); Object.assign(car, { x: OPEN.x, z: OPEN.z, y: course.height(OPEN.x, OPEN.z), yaw: OPEN.yaw, vx: 0, vz: 0, steer: 0 }); e.start(OPEN.x + 1.3, 0, OPEN.z, OPEN.yaw, 0); golfer.cut(); e.update(DT, { ahead: 0, right: 0, sprint: false, lookX: 0, lookY: 0 }); e.enter(); golfer.cut();
  const sx = Math.sin(OPEN.yaw), sz = Math.cos(OPEN.yaw); let off = 0;
  for (let t = 0; t < seconds; t += DT) { const side = (car.x - OPEN.x) * sz - (car.z - OPEN.z) * sx, turn = Math.sin(car.yaw - OPEN.yaw); off = Math.max(off, Math.abs(side)); e.update(DT, { ahead: throttle, right: Math.max(-1, Math.min(1, side * 0.12 + turn * 2.2)), sprint: false, lookX: 0, lookY: 0 }); if (e.crashing) return { off, crashed: true }; }
  return { off, crashed: false };
}
it('hardly touches a driver after one beer, and never turns the wheel by itself', () => {
  expect(along(0, 1).off).toBeLessThan(0.6); expect(along(impaired(0.025), 1).off).toBeLessThan(0.9); expect(along(1, 1).off).toBeLessThan(0.6);
});
it('steers and brakes later, and by a less certain amount, with more to drink', () => {
  /** When the wheel gets half of a full turn, and how different ten turns alike come out. */
  const turn = (wheel: number): { late: number; spread: number } => {
    const s = new Stagger(); s.wheel = wheel; for (let t = 0; t < 5; t += DT) s.update(DT); const got: number[] = []; let late = 0;
    for (let n = 0; n < 10; n++) { for (let t = 0; t < 1.5; t += DT) { s.update(DT); expect(Math.abs(s.drive(DT, 1, 0, 20).right)).toBeLessThan(t < 1 ? 2 : 0.05); } let w = 0, half = -1; for (let t = 0; t < 1.5; t += DT) { s.update(DT); w = s.drive(DT, 1, 0.5, 20).right; if (half < 0 && w > 0.2) half = t; } late += half / 10; got.push(w); }
    return { late, spread: Math.max(...got) - Math.min(...got) };
  }, sober = turn(0), over = turn(impaired(0.08)), gone = turn(1);
  expect(sober).toEqual({ late: 0, spread: 0 }); expect(over.late).toBeGreaterThan(0.1); expect(gone.late).toBeGreaterThan(over.late + 0.15); expect(gone.late).toBeLessThan(0.9); expect(over.spread).toBeGreaterThan(0.03); expect(gone.spread).toBeGreaterThan(over.spread);
  const s = new Stagger(); s.wheel = 1; for (let t = 0; t < 5; t += DT) { s.update(DT); s.drive(DT, 1, 0, 20); } expect(s.drive(DT, 1, 0, 20).ahead).toBeGreaterThan(0.95); expect(s.drive(DT, -1, 0, 20).ahead).toBeGreaterThan(0.9);
});
it('puts a plastered golfer on the ground now and then, unhurt, and back up again', () => {
  const go = { ahead: 1, right: 0, sprint: false, lookX: 0, lookY: 0 }; e.reset(); e.stagger.sway = 1; e.start(OPEN.x, course.height(OPEN.x, OPEN.z), OPEN.z, OPEN.yaw, Math.PI - OPEN.yaw); golfer.cut(); let falls = 0, down = false; downs.length = 0;
  for (let t = 0; t < 60; t += DT) { e.update(DT, go); if (e.crashing && !down) falls++; down = e.crashing; if (Math.hypot(e.at.x - OPEN.x, e.at.z - OPEN.z) > 40 && !down) e.start(OPEN.x, course.height(OPEN.x, OPEN.z), OPEN.z, OPEN.yaw, Math.PI - OPEN.yaw); }
  e.stagger.sway = 0; for (let t = 0; t < 10 && e.crashing; t += DT) e.update(DT, { ...go, ahead: 0 });
  expect(e.crashing).toBe(false); expect(downs.every((c) => c.trip && c.bad === 0)).toBe(true); expect(downs.length).toBe(falls);
  downs.length = 0; e.trip(); for (let t = 0; t < 12 && e.crashing; t += DT) e.update(DT, { ...go, ahead: 0 }); expect(e.mode).toBe('foot'); expect(downs).toHaveLength(1);
});
