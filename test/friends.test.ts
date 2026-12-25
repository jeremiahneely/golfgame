import { describe, expect, it } from 'vitest';
import { teeSpots } from '../src/game/party';
import { rollDay } from '../src/course/weather';
import { dealPins } from '../src/game/rules';
import { BEHIND, Track } from '../src/net/friend';
import { blowFrom, moveFrom, type Move } from '../src/net/protocol';
import { Field } from '../src/people/field';
import { add, piled, severity, type Injury } from '../src/physics/injury';
import { rng } from '../src/physics/types';
import { loadCourse } from './helpers';

const course = loadCourse('dam9');
const walk = (t: number, x: number, more: Partial<Move> = {}): Move => ({ t, a: 'foot', n: 0, p: [x, 0, 0, 0, 4], ...more });

describe('seeing a friend', () => {
  it('moves evenly between messages that arrive unevenly', () => {
    const k = new Track(), late = [0, 60, 10, 90, 20, 70, 0, 40, 80, 10], post = late.map((d, i) => ({ at: 5000 + i * 125 + d, m: walk(i * 125, i * 0.5) })); let before = -1, steps = 0;
    for (let now = 5000; now < 6100; now += 16) {
      for (const p of post) if (p.at <= now && p.at > now - 16) k.push(p.m, now);
      const s = k.at(now); if (!s || now < 5400) { before = s?.x ?? before; continue; }
      expect(s.x).toBeGreaterThanOrEqual(before - 0.02); expect(s.x - before).toBeLessThan(0.2); before = s.x; steps++;
    }
    expect(steps).toBeGreaterThan(30);
  });
  it('holds a friend still when the messages stop', () => {
    const k = new Track(); for (let i = 0; i < 8; i++) k.push(walk(i * 125, i * 0.5), 1000 + i * 125);
    const a = k.at(5000)!, b = k.at(9000)!; expect(a.x).toBe(b.x); expect(a.x).toBeLessThan(3.5 + 1.3); expect(b.speed).toBe(0);
  });
  it('does not slide somebody across the course when they take a short cut', () => {
    const k = new Track(); k.push(walk(0, 0), 1000); k.push(walk(125, 300), 1125);
    for (let now = 1000; now < 1125 + BEHIND; now += 10) { const x = k.at(now)!.x; expect(x < 1 || x > 299).toBe(true); }
    expect(k.at(1125 + BEHIND + 20)!.x).toBeGreaterThan(299);
  });
  it('remembers what they are having until told otherwise', () => {
    const k = new Track(); k.push(walk(0, 0, { d: [0.6, 'beer', 0] }), 1000); k.push(walk(125, 0.5), 1125); k.push(walk(250, 1, { d: 'rubbish' as never }), 1250); expect(k.at(1250 + BEHIND)).toMatchObject({ tipsy: 0.6, item: 'beer', inside: false });
    k.push(walk(375, 1, { d: [7, '', 1] }), 1375); expect(k.at(1375 + BEHIND + 5)).toMatchObject({ tipsy: 1, item: '', inside: true }); const old = new Track(); old.push(walk(0, 0), 0); expect(old.at(BEHIND)).toMatchObject({ tipsy: 0, item: '', inside: false });
  });
  it('ignores a message that makes no sense', () => { const k = new Track(); k.push({ ...walk(0, 0), p: [NaN, 0, 0, 0, 0] }, 0); k.push({ t: 1 } as unknown as Move, 0); expect(k.any).toBe(false); });
  it('leaves out the parts of a message that make no sense, and always has numbers to draw', () => {
    const junk: unknown[] = [null, 7, 'x', [], [NaN], {}, { c: 1 }, { c: '7i', b: null }, { c: '7i', b: [1, 2, 3], h: 'x', r: 1 }, { c: '7i', b: [1, 2, 3], h: 1, r: 1, u: [] }, Array(12).fill('1'), Array(12).fill(null)];
    const real = (v: unknown): void => { if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true); else if (v && typeof v === 'object') Object.values(v).forEach(real); };
    for (const bad of junk) for (const key of ['s', 'c', 'b', 'f', 'd', 'v', 'h', 'n']) {
      const k = new Track(); k.push(walk(0, 0, { b: [0, 0, 0, 0, 0, 0], c: [0, 0, 0, 0, 0, 0, 1, 0, 0] }), 1000); k.push(walk(125, 1, { [key]: bad }), 1125); k.push(walk(600, 2, { [key]: bad }), 1600);
      for (let now = 1000; now < 2200; now += 40) real(k.at(now));
    }
    expect(moveFrom({ ...walk(0, 0), a: 'fly' })).toBeNull(); expect(moveFrom(null)).toBeNull(); expect(moveFrom([])).toBeNull();
    const all: Move = { ...walk(5, 1), n: 2, a: 'swing', s: { c: '7i', b: [1, 2, 3], h: 90, r: 0.5, u: ['chip', 1, 2, 3] }, c: [1, 2, 3, 0, 0, 0, 1, 4, 5], b: null, f: [1, 2, 3], d: [0.5, 'beer', 1], v: [1, 2, 3, 4, 5, 6, 1, 8, 0, -1], h: [1, 2] }; expect(moveFrom(all)).toEqual(all);
  });
  it('takes only blows that could have happened', () => {
    const blow = { to: 1, what: 'club' as const, vx: 1, vz: -2, v: 9 }; expect(blowFrom({ k: 'blow', from: 0, ...blow })).toEqual(blow); expect(blowFrom({ ...blow, vx: -1e9, v: 1e9 })).toEqual({ ...blow, vx: -120, v: 120 });
    for (const bad of [null, 1, {}, { ...blow, what: 'bomb' }, { ...blow, v: '9' }, { ...blow, vx: null }]) expect(blowFrom(bad)).toBeNull();
  });
});

describe('a round with friends', () => {
  it('is dealt the same for everybody', () => {
    const deal = () => { const r = rng(77); return { day: rollDay('dam9', 'morning', 'forecast', 9, r), pins: dealPins(course.holes, 'fair', r) }; }; expect(deal()).toEqual(deal()); expect(deal().pins).toHaveLength(9);
  });
  it('gives four players room to swing on every tee', () => {
    for (const h of course.holes) for (const tee of ['back', 'middle', 'forward']) {
      const s = teeSpots(course, h, tee, 4); expect(s).toHaveLength(4); expect(teeSpots(course, h, tee, 2)).toEqual(s.slice(0, 2));
      for (let i = 0; i < 4; i++) { expect(course.outOfBounds(s[i].x, s[i].z), `${h.number} ${tee}`).toBe(false); for (let j = 0; j < i; j++) expect(Math.hypot(s[i].x - s[j].x, s[i].z - s[j].z)).toBeGreaterThan(2.3); }
    }
  });
  it('lets friends kill one another, with some effort', () => {
    expect(severity('run', 22)).toBeGreaterThan(1); expect(severity('run', 15)).toBeLessThan(0.85); expect(severity('run', 20)).toBeGreaterThan(severity('run', 5)); expect(severity('ball', 75)).toBeLessThan(0.7);
    const blows = (kind: 'club' | 'ball', bad: number) => { let all: readonly Injury[] = [], n = 0; for (;;) { const sum = piled(all, kind, bad); n++; if (sum >= 1 || n > 20) return n; all = add(all.filter((i) => i.kind !== kind), kind, sum); } };
    expect(blows('club', severity('club', 10))).toBe(5); expect(blows('ball', severity('ball', 70))).toBe(2);
  });
});

describe('the club swing', () => {
  it('reaches only somebody close by and in front, and puts them down', () => {
    const f = new Field(course, () => ({ x: 0, z: 0, yaw: 0 }), () => ({ hit: 1, end: 2 }) as never, rng(5)); f.populate(1, 8);
    const p = f.people[0], from = { x: p.x - 1.2, z: p.z }, to = Math.PI / 2; for (const q of f.people) if (q !== p) { q.x += 500; }
    expect(f.within(from, to)).toBe(p); expect(f.within(from, -to)).toBeNull(); expect(f.within({ x: p.x - 4, z: p.z }, to)).toBeNull();
    f.clout(p, 3, 0); expect(p.over?.what).toBe('fall'); expect(p.group.mood).toBe(0);
  });
});
