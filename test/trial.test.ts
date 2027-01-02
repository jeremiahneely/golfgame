import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { Cart } from '../src/actors/cart';
import { Golfer } from '../src/actors/golfer';
import { loopOf, type Gate, type Loop } from '../src/course/loop';
import { CameraRig } from '../src/game/camera';
import { Explorer } from '../src/game/explore';
import { HOME, trialRecap } from '../src/game/recap';
import { Trial } from '../src/game/trial';
import { bacText, ahead, clock, onPath, portion, runFrom, type RunCard } from '../src/net/run';
import { golferAssets } from './golferFixture';
import { loadCourse } from './helpers';

const gate = (z: number, kind: Gate['kind'], gap = false): Gate => ({ x: 0, y: 0, z, ux: 0, uz: 1, half: 2, kind, s: z, hole: 0, gap });
const line: Loop = { points: [], gates: [gate(0, 'start'), gate(50, 'leave'), gate(80, 'join', true), gate(100, 'finish')], length: 100, grass: 30, drops: [70] };
/** Drives from `a` to `b` at 10 metres a second. */
const drive = (t: Trial, a: [number, number], b: [number, number], paved = true): void => { const far = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(far * 4); for (let i = 0; i <= n; i++) t.update(1 / 40, { x: a[0] + ((b[0] - a[0]) * i) / n, y: 0, z: a[1] + ((b[1] - a[1]) * i) / n }, true, paved, 10); };

describe('a cart path time trial', () => {
  it('starts its clock at the first gate and counts path, grass and gaps apart', () => {
    const t = new Trial(line); drive(t, [0, -20], [0, -1]); expect(t.time).toBe(0); expect(t.started).toBe(false);
    drive(t, [0, -1], [0, 30]); drive(t, [0, 30], [0, 49], false); drive(t, [0, 49], [0, 79], false); expect(t.under).toBe('gap'); expect(t.drop({ x: 0, y: 0, z: 60 })).toBeCloseTo(10); drive(t, [0, 79], [0, 101]);
    expect(t.ending).toBe('done'); expect(t.done).toBe(1); expect(t.time).toBeCloseTo(10, 0); expect(t.off).toBeCloseTo(2, 0); expect(t.gap).toBeCloseTo(3, 0); expect(t.path).toBeCloseTo(5, 0); expect(t.path + t.off + t.gap).toBeCloseTo(t.time, 5);
    expect(runFrom(t.card('a-run-of-it', 'Ann', 'dam9', 9, 1000, 'sunny'), 2000)).not.toBeNull();
  });
  it('sends the driver back for a gate that was missed', () => {
    const t = new Trial(line); drive(t, [0, -5], [0, 40]); drive(t, [0, 40], [8, 45]); drive(t, [8, 45], [8, 60]); expect(t.next).toBe(1); expect(t.missed).toBe(true);
    drive(t, [8, 60], [0, 45]); drive(t, [0, 45], [0, 52]); expect(t.next).toBe(2); expect(t.missed).toBe(false);
  });
  it('gives an unfinished run the share of the loop behind it', () => {
    const t = new Trial(line); drive(t, [0, -5], [0, 60]); t.drank(0.012); expect(t.bac).toBe(0); t.drank(0.0812); t.drank(0.05); t.stop('wreck'); const c = t.card('a-run-of-it', 'Ann', 'dam9', 9, 1000, 'sunny'); expect([c.ending, c.done, c.passed, portion(c), bacText(c)]).toEqual(['wreck', 500, 2, '50%', '0.08%']); drive(t, [0, 60], [0, 101]); expect(t.next).toBe(2);
  });
  it('is shared with a square for each hole', () => {
    const t = new Trial({ ...line, gates: line.gates.map((g, i) => ({ ...g, hole: i })) }); drive(t, [0, -5], [0, 30]); drive(t, [0, 30], [0, 60], false); t.stop('wreck'); const c = { ...t.card('a-run-of-it', 'Ann', 'dam9', 9, 1000, 'snow'), bac: 97 };
    expect(t.hole).toBe(2); const said = trialRecap(c, 'Dam 9', t.holes, t.hole).split('\n');
    expect(said).toEqual(['Realm Golf+ 🏁 Dam 9 · Cart path time trial', `Wrecked the cart · 50% of the way in ${clock(c.time)}`, `${Math.round(onPath(c) * 100)}% on the path · Top 22 mph · Snow · BAC 0.10%`, '🟩🟨💥⬜⬜⬜⬜⬜⬜', HOME]);
    const whole = trialRecap({ ...c, ending: 'done', holes: 18, bac: 0 }, 'Dam 9', [{ path: 1, off: 9 }], 17).split('\n'); expect(whole[1]).toBe(clock(c.time)); expect(whole[2]).not.toContain('BAC'); expect(whole.slice(3, 5)).toEqual(['🟥🟩🟩🟩🟩🟩🟩🟩🟩', '🟩🟩🟩🟩🟩🟩🟩🟩🟩']);
  });
  it('can be driven round a real course', () => {
    const course = loadCourse('dam9'), loop = loopOf(course)!, golfer: Golfer = new Golfer(golferAssets(), { height: (x, z) => course.stand(x, z, golfer.group.position.y) }), e = new Explorer(course, golfer, new Cart(), new CameraRig(new PerspectiveCamera(), course)), P = loop.points, t = new Trial(loop), g = loop.gates[0], car = e.body;
    e.reset(); e.seat(g.x - g.ux * 5, g.z - g.uz * 5, Math.atan2(g.ux, g.uz)); let at = 0;
    for (let n = 0; n < 40 * 900 && !t.over; n++) {
      let best = Infinity; for (let k = at, from = at; k < Math.min(P.length, from + 14); k++) { const d = Math.hypot(P[k].x - car.x, P[k].z - car.z); if (d < best) { best = d; at = k; } }
      const v = e.cartSpeed; let k = at; while (k < P.length - 1 && P[k].s - P[at].s < 4 + v * 0.45) k++; const end = loop.gates[loop.gates.length - 1], to = k === P.length - 1 ? { x: end.x + end.ux * 6, z: end.z + end.uz * 6 } : P[k];
      const off = Math.atan2(to.x - car.x, to.z - car.z) - car.yaw, a = Math.atan2(Math.sin(off), Math.cos(off)), steer = Math.abs(a) > 1.6 ? Math.sign(a) : Math.atan((3.3 * Math.sin(a)) / Math.hypot(to.x - car.x, to.z - car.z)), limit = 0.58 - 0.495 * Math.min(1, v / 22);
      e.update(1 / 40, { ahead: v < (Math.abs(a) > 0.5 ? 3 : 7) ? 1 : v > 8 || (Math.abs(a) > 0.5 && v > 4) ? -0.5 : 0, right: Math.max(-1, Math.min(1, -steer / limit)), sprint: false, lookX: 0, lookY: 0 }); t.update(1 / 40, car, e.driving, e.beneath === 'path', e.speed);
      if (e.crashing) break;
    }
    expect([t.next, t.ending]).toEqual([loop.gates.length, 'done']); expect(t.share).toBeGreaterThan(0.7);
  });
});

describe('the time trial board', () => {
  const run: RunCard = { id: 'run-0001', name: 'Ann', course: 'dam9', holes: 9, ending: 'done', gates: 46, passed: 46, done: 1000, metres: 2832, time: 400_000, path: 300_000, off: 50_000, gap: 50_000, top: 180, weather: 'sunny', bac: 0, at: 1000 };
  it('takes an honest run and nothing that cannot be', () => {
    expect(runFrom({ ...run, extra: 1, at: 9e12 }, 5000)).toEqual({ ...run, at: 5000 });
    for (const bad of [null, 'x', { ...run, name: ' ' }, { ...run, ending: 'constructor' }, { ...run, done: 990 }, { ...run, passed: 45 }, { ...run, time: 20_000, path: 1, off: 1, gap: 1 }, { ...run, path: 500_000 }, { ...run, top: 400 }, { ...run, weather: 'hail' }, { ...run, bac: -1 }, { ...run, bac: undefined }, { ...run, time: 1.5 }]) expect(runFrom(bad, 5000), JSON.stringify(bad)).toBeNull();
  });
  it('puts finished runs first, by time, then whoever got furthest', () => {
    const half = { ...run, ending: 'wreck' as const, done: 500 }, far = { ...half, done: 900, time: 900_000 }, slow = { ...run, time: 500_000 }; expect([half, far, slow, run].sort(ahead)).toEqual([run, slow, far, half]);
  });
  it('reads its numbers out plainly', () => { expect(clock(61_290)).toBe('1:01.2'); expect(portion({ done: 999 })).toBe('99%'); expect(onPath({ path: 0, off: 0 })).toBe(1); });
});
