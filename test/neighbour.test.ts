import { describe, expect, it } from 'vitest';
import { Neighbour, RAGE, YARDS, trespass, type Foe, type Told } from '../src/people/neighbour';
import { Home } from '../src/course/homes';
import { COURSES, loadCourse } from './helpers';

const c = loadCourse('bailey-ranch'), yard = YARDS['bailey-ranch'], PUSH = { x: 0, z: 0, depth: 0 }, DT = 1 / 60;
const still = (x: number, z: number, fair = true): Foe => ({ x, z, vx: 0, vz: 0, fair });
/** Runs the car until it covers the foe. Seconds taken, or null. */
function run(foe: (t: number) => Foe, limit = 90): { t: number; car: Neighbour; told: Told[]; fast: number } | null {
  c.play(2); const car = new Neighbour(c, yard, () => 0.5), told: Told[] = []; car.onTell = (t) => told.push(t); car.anger(); let fast = 0;
  for (let t = 0; t < limit; t += DT) { const f = foe(t); car.update(DT, f); fast = Math.max(fast, car.speed); if (car.mode === 'chase' && f.fair && car.speed >= 3 && car.covers(f, 0.3)) return { t, car, told, fast }; } return null;
}

describe.skipIf(!COURSES.includes('bailey-ranch'))('the homeowner on the 2nd at Bailey Ranch', () => {
  it('minds about one yard and no other', () => {
    expect(trespass(yard, 275, -362)).toBe(true); expect(trespass(yard, 252, -362)).toBe(true); expect(trespass(yard, 285, -375)).toBe(false); expect(trespass(yard, 270, -340)).toBe(false); expect(trespass(yard, 310, -360)).toBe(false);
    // The house itself is on the plot, and most of the garden is outside the course.
    expect(c.structures.near(252, -362)).toBe(true); expect(c.outOfBounds(275, -362)).toBe(true);
  });
  it('gets out of the garden without driving through a house or a tree', () => {
    const car = new Neighbour(c, yard, () => 0.5), told: Told[] = []; car.onTell = (t) => told.push(t); car.anger(); let t = 0;
    while (car.mode === 'out' && t < 15) {
      car.update(DT, still(370, -100)); t += DT; const f = Math.sin(car.yaw), g = Math.cos(car.yaw);
      for (const d of [-1.6, 0, 1.6]) { const x = car.x + f * d, z = car.z + g * d; expect(c.structures.push(x, z, c.height(x, z) + 2.4, 0.8, PUSH), `house at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBe(false); for (const q of c.treesNear(x, z)) expect(Math.hypot(q.x - x, q.z - z), `tree at ${q.x}, ${q.z}`).toBeGreaterThan(q.trunkRadius + 0.7); }
    }
    expect(car.mode).toBe('chase'); expect(t).toBeLessThan(9); expect(told).toContain('fence'); expect(told).toContain('charge');
  });
  it('finds the golfer wherever they are on the hole', () => {
    c.play(2); const h = c.hole, spots = [...h.tees.map((t) => ({ x: t.x, z: t.z })), ...[0.2, 0.4, 0.6, 0.8].map((k) => { const a = h.tees[0], b = h.centre; return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k }; }), { x: h.centre.x, z: h.centre.z }, { x: 300, z: -365 }];
    for (const s of spots) { const got = run(() => still(s.x, s.z)); expect(got, `${s.x.toFixed(0)}, ${s.z.toFixed(0)}`).not.toBeNull(); expect(got!.t).toBeLessThan(60); expect(got!.fast).toBeLessThan(RAGE + 0.1); }
  });
  it('catches somebody running away', () => { expect(run((t) => ({ x: 320 + 3 * Math.sin(t), z: -300 - Math.min(80, t * 4), vx: 3 * Math.cos(t), vz: t < 20 ? -4 : 0, fair: true }))).not.toBeNull(); });
  it('stops short while the golfer is busy, and comes on afterward', () => {
    const car = new Neighbour(c, yard, () => 0.5), at = { x: 330, z: -300 }; car.anger(); for (let t = 0; t < 40; t += DT) { car.update(DT, still(at.x, at.z, false)); expect(car.covers(at, 0.5)).toBe(false); }
    expect(Math.hypot(car.x - at.x, car.z - at.z)).toBeLessThan(30); let hit = false; for (let t = 0; t < 40 && !hit; t += DT) { car.update(DT, still(at.x, at.z)); hit = car.speed >= 3 && car.covers(at, 0.3); } expect(hit).toBe(true);
  });
  it('has a covered patio, a grill and a pool behind the house, out of the way of the car', () => {
    const { homes = [], pools = [] } = c.data, h = homes.find((q) => q.cover)!, home = new Home(h), roof = home.cover[0], [x, z] = roof.out((roof.u0 + roof.u1) / 2, roof.v0 + 1.5), tall = home.top(x, z)! - c.height(x, z);
    expect(trespass(yard, x, z)).toBe(true); expect(tall).toBeGreaterThan(2.2); expect(tall).toBeLessThan(4.5); expect(c.structures.push(x, z, c.height(x, z) + 0.9, 0.3, PUSH)).toBe(false);
    expect(trespass(yard, h.grill![0], h.grill![1])).toBe(true); expect(home.top(h.grill![0], h.grill![1])).toBeNull();
    const pool = pools.find((p) => p.outline.every(([a, b]) => trespass(yard, a, b)))!; expect(pool).toBeDefined();
    const car = new Neighbour(c, yard, () => 0.5); car.anger(); for (let t = 0; t < 12 && car.mode === 'out'; t += DT) { car.update(DT, still(370, -100)); for (const [a, b] of pool.outline) expect(car.covers({ x: a, z: b }, 0.4)).toBe(false); }
  });
  it('goes home when it is done', () => { const got = run(() => still(330, -300))!; got.car.met(); for (let t = 0; t < 95; t += DT) got.car.update(DT, still(330, -300)); expect(got.car.mode).toBe('parked'); expect(got.car.x).toBeCloseTo(yard.out[0][0], 1); });
});
