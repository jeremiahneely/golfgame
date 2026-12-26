import { PerspectiveCamera } from 'three';
import { expect, it } from 'vitest';
import { Cart } from '../src/actors/cart';
import { Golfer } from '../src/actors/golfer';
import type { Course } from '../src/course/course';
import type { Road } from '../src/course/roads';
import { CameraRig } from '../src/game/camera';
import { Explorer, type Crash } from '../src/game/explore';
import { BallSim } from '../src/physics/ball';
import { golferAssets } from './golferFixture';
import { conditions, held, loadCourse } from './helpers';

const DT = 1 / 60;
const oakmont = held(() => outside('oakmont')), links = held(() => ({ course: loadCourse('st-andrews') })), shinnecock = held(() => ({ course: loadCourse('shinnecock') }));
/** Somebody with a cart who can go where they like. */
function outside(id: string) {
  const c = loadCourse(id), golfer: Golfer = new Golfer(golferAssets(), { height: (x, z) => c.stand(x, z, golfer.group.position.y) }), e = new Explorer(c, golfer, new Cart(), new CameraRig(new PerspectiveCamera(), c)), downs: Crash[] = []; e.onDown = (k) => { downs.push(k); return true; };
  const car = e.cartAt as { x: number; y: number; z: number; yaw: number; vx: number; vz: number };
  return { course: c, e, car, golfer, downs, run: (seconds: number, ahead = 0) => { for (let t = 0; t < seconds; t += DT) e.update(DT, { ahead, right: 0, sprint: false, lookX: 0, lookY: 0 }); } };
}
const named = (c: Course, name: string): Road => c.roads!.list.find((r) => r.data.name === name)!;
/** A spot on a road, `r` metres to the right of its middle. */
function on(road: Road, s: number, r: number) { const q = road.way.at(s); return { x: q.x - q.uz * r, y: road.level(s), z: q.z + q.ux * r, ux: q.ux, uz: q.uz }; }
/** Drops a ball a little way above a spot and lets it settle. */
function settle(c: Course, p: { x: number; y: number; z: number }): BallSim { const b = new BallSim(c, conditions(c), 1); b.place(p.x, p.z, p.y + 1); b.launch({ x: 0, y: 0.1, z: 0 }, { x: 0, y: 0, z: 0 }, false); for (let i = 0; i < 1800 && b.moving; i++) b.advance(1 / 60); return b; }

it('lets a golfer walk out of Oakmont, over the wall and into the lanes of the turnpike', () => {
  const { e, run, course: c, downs } = oakmont, road = named(c, 'the turnpike'), s = 430, p = on(road, s, 5); downs.length = 0; e.reset();
  expect(c.outOfBounds(p.x, p.z)).toBe(true); expect(c.fenced(p.x, p.z)).toBe(false);
  // Off the shoulder and through the wall down the middle, across the traffic. `yaw` 0 faces +z.
  const yaw = Math.atan2(p.uz, -p.ux); e.start(p.x, p.y, p.z, yaw, Math.PI - yaw); let top = 0; const from = road.locate(e.at.x, e.at.z).r;
  for (let i = 0; i < 14 * 60; i++) { run(DT, 1); top = Math.max(top, e.at.y - road.level(road.locate(e.at.x, e.at.z).s)); }
  expect(Math.abs(road.locate(e.at.x, e.at.z).r - from)).toBeGreaterThan(8); expect(top).toBeGreaterThan(0.7); expect(downs).toEqual([]);
});
it('kills whoever a truck runs over, and spares nobody who is hit at speed in a cart', () => {
  const { e, run, course: c, downs, car, golfer } = oakmont, road = named(c, 'the turnpike'), p = on(road, 430, 5); e.reset(); downs.length = 0; e.start(p.x, p.y, p.z, 0, 0); run(DT);
  e.struck(p.ux * 28, p.uz * 28, 1, 'run', 'a truck', false); run(6); expect(downs).toHaveLength(1); expect(downs[0].by).toBe('a truck'); expect(downs[0].bad).toBeGreaterThanOrEqual(0.95);
  e.reset(); downs.length = 0; Object.assign(car, { x: p.x, z: p.z, y: p.y, yaw: 0, vx: 0, vz: 0, steer: 0 }); e.start(p.x + 1.3, p.y, p.z, 0, 0); golfer.cut(); run(DT); e.enter(); golfer.cut(); run(DT); expect(e.driving).toBe(true);
  e.rammed(28, p.ux, p.uz, 'a truck', false); run(8); expect(downs).toHaveLength(1); expect(downs[0].bad).toBeGreaterThan(0.6);
});
it('finds the player in the lane and the cart left standing in it, and nobody beside the road', () => {
  const { course: c } = oakmont, t = c.roads!.traffic; t.care = null; let hits = 0, off = 0;
  const road = named(c, 'the turnpike'), lane = on(road, 430, 4.4), verge = on(road, 430, 18); for (let now = 0; now < 60; now += 1 / 60) { t.update(now); if (t.hits(lane, 0.3)) hits++; if (t.hits(verge, 0.3)) off++; }
  expect(hits).toBeGreaterThan(5); expect(off).toBe(0); t.update();
});
it('has drivers go round a golfer who stands over a ball', () => {
  const { course: c } = oakmont, t = c.roads!.traffic, road = named(c, 'the turnpike'), lane = on(road, 430, 4.4); let hits = 0, wary = 0; t.care = { x: lane.x, y: lane.y, z: lane.z };
  for (let now = 0; now < 90; now += 1 / 30) { t.update(now); if (t.vehicles.some((v) => v.wary)) wary++; if (now > 6 && t.hits(lane, 0.3)) hits++; } t.care = null; t.update();
  expect(wary).toBeGreaterThan(30); expect(hits).toBe(0);
});
it('leaves a ball on the turnpike in play, for the player to choose, and one past it out of bounds', () => {
  const { course: c } = oakmont, road = named(c, 'the turnpike'), b = settle(c, on(road, 430, 6)); expect(b.mode).toBe('rest'); expect(c.astray(b.pos)).toBe(true); expect(c.roads!.at(b.pos.x, b.pos.y, b.pos.z)?.road).toBe(road);
  const lost = c.data.bounds, west = Math.min(...lost.map((q) => q[0])) - 14; expect(c.fenced(west, lost.find((q) => q[0] === west + 14)![1])).toBe(true);
});
it('counts the road behind the Road Hole and Grannie Clark’s Wynd as part of the Old Course', () => {
  const { course: c } = links; for (const name of ['Old Station Road', 'Grannie Clark’s Wynd']) expect(named(c, name).data.whole, name).toBe(true);
  // Behind the 17th green, a ball on the road is close to the pin and in play.
  const road = named(c, 'Old Station Road'), pin = c.holes[16].pins[0], { s, far } = road.locate(pin.x, pin.z); expect(far).toBeLessThan(30); const p = on(road, s, 0), b = settle(c, p); expect(b.mode).toBe('rest'); expect(c.fenced(b.pos.x, b.pos.z)).toBe(false);
});
it('has Tuckahoe Road in play at Shinnecock Hills', () => {
  const { course: c } = shinnecock, road = named(c, 'Tuckahoe Road'); expect(road.through).toBe(true); expect(road.data.whole).toBeFalsy(); let inside = 0; for (let s = 0; s < road.way.length; s += 2) { const q = road.way.at(s); if (!c.outOfBounds(q.x, q.z)) inside++; } expect(inside).toBeGreaterThan(20);
});
it('stops the traffic through a course while a tournament has it, and not the traffic beside it', () => {
  const { course: c } = shinnecock, t = c.roads!.traffic; t.closed = true; let through = 0, beside = 0; for (let now = 0; now < 120; now += 1) { t.update(now); for (const v of t.vehicles) if (v.out) { if (v.road.through) through++; else beside++; } } t.closed = false; t.update(); expect(through).toBe(0); expect(beside).toBeGreaterThan(0);
});
