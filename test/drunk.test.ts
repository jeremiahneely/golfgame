import { PerspectiveCamera } from 'three';
import { expect, it } from 'vitest';
import { Cart } from '../src/actors/cart';
import { Golfer } from '../src/actors/golfer';
import { CameraRig } from '../src/game/camera';
import { Explorer, type Crash } from '../src/game/explore';
import { golferAssets } from './golferFixture';
import { loadCourse } from './helpers';

const DT = 1 / 60, course = loadCourse('dam9'), golfer: Golfer = new Golfer(golferAssets(), { height: (x, z) => course.stand(x, z, golfer.group.position.y) }), e = new Explorer(course, golfer, new Cart(), new CameraRig(new PerspectiveCamera(), course));
const car = e.cartAt as { x: number; y: number; z: number; yaw: number; vx: number; vz: number }, OPEN = { x: -195, z: -540, yaw: 4.68 };
const downs: Crash[] = []; e.onDown = (c) => { downs.push(c); return false; };
/** Drives along a line for some seconds, steering back to it as a careful player would, and tells how far off it the cart got and whether it crashed. */
function along(sway: number, throttle: number, seconds = 7): { off: number; crashed: boolean } {
  e.reset(); e.stagger.sway = sway; for (let t = 0; t < 4; t += DT) e.stagger.update(DT); Object.assign(car, { x: OPEN.x, z: OPEN.z, y: course.height(OPEN.x, OPEN.z), yaw: OPEN.yaw, vx: 0, vz: 0, steer: 0 }); e.start(OPEN.x + 1.3, 0, OPEN.z, OPEN.yaw, 0); golfer.cut(); e.update(DT, { ahead: 0, right: 0, sprint: false, lookX: 0, lookY: 0 }); e.enter(); golfer.cut();
  const sx = Math.sin(OPEN.yaw), sz = Math.cos(OPEN.yaw); let off = 0;
  for (let t = 0; t < seconds; t += DT) { const side = (car.x - OPEN.x) * sz - (car.z - OPEN.z) * sx, turn = Math.sin(car.yaw - OPEN.yaw); off = Math.max(off, Math.abs(side)); e.update(DT, { ahead: throttle, right: Math.max(-1, Math.min(1, side * 0.12 + turn * 2.2)), sprint: false, lookX: 0, lookY: 0 }); if (e.crashing) return { off, crashed: true }; }
  return { off, crashed: false };
}
it('leaves a sober driver and a birdie juiced one alone, and wanders more with every drink', () => {
  expect(along(0, 1).off).toBeLessThan(0.6);
  const mean = (sway: number) => { const runs = Array.from({ length: 6 }, () => along(sway, 0.7)); return { off: runs.reduce((n, r) => n + r.off, 0) / 6, crashes: runs.filter((r) => r.crashed).length }; }, tipsy = mean(0.3), gone = mean(1);
  if (process.env.SHOW) console.log(tipsy, gone);
  expect(tipsy.off).toBeGreaterThan(0.5); expect(tipsy.crashes).toBe(0); expect(gone.off).toBeGreaterThan(tipsy.off * 1.8);
});
it('puts a plastered golfer on the ground now and then, unhurt, and back up again', () => {
  const go = { ahead: 1, right: 0, sprint: false, lookX: 0, lookY: 0 }; e.reset(); e.stagger.sway = 1; e.start(OPEN.x, course.height(OPEN.x, OPEN.z), OPEN.z, OPEN.yaw, Math.PI - OPEN.yaw); golfer.cut(); let falls = 0, down = false; downs.length = 0;
  for (let t = 0; t < 60; t += DT) { e.update(DT, go); if (e.crashing && !down) falls++; down = e.crashing; if (Math.hypot(e.at.x - OPEN.x, e.at.z - OPEN.z) > 40 && !down) e.start(OPEN.x, course.height(OPEN.x, OPEN.z), OPEN.z, OPEN.yaw, Math.PI - OPEN.yaw); }
  if (process.env.SHOW) console.log('falls in a minute', falls);
  e.stagger.sway = 0; for (let t = 0; t < 10 && e.crashing; t += DT) e.update(DT, { ...go, ahead: 0 });
  expect(e.crashing).toBe(false); expect(downs.every((c) => c.trip && c.bad === 0)).toBe(true); expect(downs.length).toBe(falls);
  downs.length = 0; e.trip(); for (let t = 0; t < 12 && e.crashing; t += DT) e.update(DT, { ...go, ahead: 0 }); expect(e.mode).toBe('foot'); expect(downs).toHaveLength(1);
});
