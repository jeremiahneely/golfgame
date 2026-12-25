import { describe, expect, it } from 'vitest';
import { houseOf, doorstep } from '../src/course/bars';
import { ITEMS, affected, airshot, conditionFrom, consume, fresh, hunger, luck, mood, refused, stage, strength, sway, wearOff, type Condition } from '../src/physics/refreshment';
import { SCRATCH } from '../src/physics/player';
import { COURSES, held, loadCourse } from './helpers';

const item = (id: string) => ITEMS.get(id)!;
const after = (n: number, id = 'beer', c: Condition = { ...fresh(), empty: 3 }): Condition => { for (let i = 0; i < n; i++) c = consume(c, item(id)); return c; };

describe('drink', () => {
  it('makes a golfer luckier for a drink or two, then takes it away', () => {
    expect(luck(fresh())).toBe(0); expect(luck(after(2))).toBeGreaterThan(luck(after(1))); expect(luck(after(6))).toBeLessThan(0.1);
  });
  it('costs a little strength with every drink', () => {
    const left = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => strength(after(n)));
    left.slice(1).forEach((v, i) => expect(v).toBeLessThan(left[i])); expect(left[2]).toBeGreaterThan(0.95); expect(left[7]).toBeLessThan(0.75);
  });
  it('leaves balance alone at first and wrecks it in the end', () => {
    expect(sway(after(2))).toBe(0); expect(airshot(after(3))).toBe(0); expect(sway(after(7))).toBeGreaterThan(0.85); expect(airshot(after(7))).toBeGreaterThan(0.1); expect(stage(after(7))).toBe(4);
  });
  it('is refused in the end, and wears off', () => {
    expect(refused(after(3), item('beer'))).toBe(''); expect(refused(after(7), item('beer'))).not.toBe(''); expect(refused(after(7), item('water'))).toBe('');
    expect(wearOff(after(2), 3).drink).toBe(0);
  });
  it('hits harder on an empty stomach', () => { expect(after(1, 'beer', { ...fresh(), empty: 16 }).drink).toBeGreaterThan(after(1, 'beer', fresh()).drink); });
});

describe('hunger', () => {
  it('builds over a full round without food, and shows most on the greens', () => {
    const at = (holes: number) => wearOff(fresh(), holes);
    expect(hunger(at(4))).toBe(0); expect(hunger(at(9))).toBeGreaterThan(0.2); expect(hunger(at(17))).toBe(1); expect(mood(at(17))).toContain('Starving');
    const p = affected(SCRATCH, at(17)); expect(p.putt / SCRATCH.putt).toBeGreaterThan(2); expect(p.aim / SCRATCH.aim).toBeLessThan(1.2); expect(p.speed).toBeLessThan(SCRATCH.speed);
  });
  it('is put right by eating at the turn', () => { const fed = consume(wearOff(fresh(), 9), item('hotdog')); expect(hunger(wearOff(fed, 5))).toBe(0); expect(hunger(wearOff(fed, 8))).toBeLessThan(0.3); });
});

it('throws out nonsense read back from storage', () => {
  expect(conditionFrom(null)).toEqual(fresh()); expect(conditionFrom({ drink: -4, empty: 'x', cooler: ['beer', 'gravel'], tab: 12 })).toEqual({ ...fresh(), cooler: ['beer'], tab: 12 });
});

describe.each(COURSES)('bars at %s', (id) => {
  const at = held(() => ({ course: loadCourse(id) })), house = houseOf(id)!;
  it('has a clubhouse to walk into, with food and drink that exist', () => {
    const { course } = at;
    expect(course.bars.length).toBe(house.bars.length); expect(course.bars.some((b) => b.kind === 'room')).toBe(true);
    for (const b of course.bars) { const all = Object.keys(b.menu).map((k) => ITEMS.get(k)); expect(all.every(Boolean)).toBe(true); expect(all.some((i) => i!.alcohol)).toBe(true); expect(all.some((i) => (i!.food ?? 0) >= 8)).toBe(true); }
  });
  it('can be reached on foot from the first tee', () => {
    const { course } = at;
    // A flood over metre squares, as someone walks.
    const t = course.holes[0].tees[0], push = { x: 0, z: 0, depth: 0 }, seen = new Set<number>(), key = (x: number, z: number) => (x + 4096) * 16384 + (z + 8192), queue: [number, number][] = [[Math.round(t.x), Math.round(t.z)]]; seen.add(key(...queue[0]));
    for (let i = 0; i < queue.length; i++) { const [x, z] = queue[i]; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = x + dx, b = z + dz, k = key(a, b); if (seen.has(k)) continue; const s = course.structures; if (course.outOfBounds(a, b) || (course.fields.water.bilinear(a, b) > -0.35 && !(s.near(a, b) && s.floor(a, b, course.height(a, b) + 3))) || (s.near(a, b) && s.push(a, b, course.height(a, b) + 0.9, 0.3, push))) continue; seen.add(k); queue.push([a, b]); } }
    for (const b of course.bars) { const d = doorstep(b), near = [0, 1, -1].some((i) => [0, 1, -1].some((j) => seen.has(key(Math.round(d.x) + i, Math.round(d.z) + j)))); expect(near, b.name).toBe(true); }
  });
});
