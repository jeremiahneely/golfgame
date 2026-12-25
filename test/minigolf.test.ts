import { describe, expect, it } from 'vitest';
import { MOST_STROKES } from '../src/course/minigolf';
import { MiniGame, loadMini, miniOver, saveMini } from '../src/game/minigolf';
import type { Spot } from '../src/game/caddie';
import { BallSim, stimpDeceleration } from '../src/physics/ball';
import { puttLaunch, puttSpeed, runToRest } from '../src/physics/shot';
import { airDensity, type Conditions } from '../src/physics/types';
import { CARDS } from '../src/course/catalogue';
import menu from '../src/menu/menu-data.json';
import { COURSES, loadCourse, onFoot } from './helpers';

describe.runIf(COURSES.includes('little-miami'))('mini golf at Little Miami', () => {
  const course = loadCourse('little-miami'), mini = course.mini!;
  const cond: Conditions = { windX: 0, windZ: 0, stimp: course.data.stimp ?? 10, firmness: 0.5, airDensity: airDensity(150, 22) };
  const roll = (from: Spot, aim: number, pace: number) => {
    const s = new BallSim(course, cond); s.place(from.x, from.z); const { vel, spin } = puttLaunch(puttSpeed(pace, stimpDeceleration(cond.stimp)), aim); s.launch(vel, spin, true); runToRest(s); return s;
  };
  const heading = (a: Spot, b: Spot) => (Math.atan2(b.x - a.x, a.z - b.z) * 180) / Math.PI;
  const choose = (i: number) => { const h = mini.holes[i]; course.practise(h, h.pins[0]); };

  it('has eighteen holes', () => { expect(mini.holes.length).toBe(18); });

  it('can be walked to from the course', () => { const reached = onFoot(course); for (const l of mini.lanes) expect(reached({ x: l.data.tee[0], z: l.data.tee[1] })).toBe(true); });
  it('is a secret: nothing the menus show mentions it', () => { expect(JSON.stringify([CARDS, menu])).not.toMatch(/mini.?golf|"mini"/i); });

  it('can be holed in one on every hole', () => {
    const holed = (i: number): boolean => { for (const at of mini.spots(i)) { const toward = heading(at, mini.target(i, at)); for (let off = 0; off <= 40; off++) for (const side of off ? [-off, off] : [0]) for (const pace of [4.5, 6.5, 9, 3, 12, 2]) if (roll(at, toward + side, pace).mode === 'holed') return true; } return false; };
    expect(mini.holes.filter((_, i) => { choose(i); return !holed(i); }).map((h) => h.number)).toEqual([]);
  });

  it('keeps a sensible putt on its carpet, whichever way it goes', () => {
    const lost: string[] = [];
    mini.lanes.forEach((lane, i) => { choose(i); const at = mini.spots(i)[0]; for (let aim = 0; aim < 360; aim += 24) { const s = roll(at, aim, 8); if (s.mode !== 'holed' && mini.lane(s.pos.x, s.pos.z) !== lane) lost.push(`hole ${i + 1}, aim ${aim}`); } });
    expect(lost).toEqual([]);
  });

  it('counts a penalty off the carpet, picks up at the limit and keeps score', () => {
    const g = new MiniGame(mini); g.next(); const tee = g.spot(), away = { x: mini.maxX + 5, z: mini.maxZ + 5 };
    expect(g.settle({ ...tee, holed: false }, 1)).toMatchObject({ strokes: 1, done: false, off: false, to: null });
    expect(g.settle({ ...away, holed: false }, 1)).toMatchObject({ strokes: 2, done: false, off: true });
    expect(g.settle({ ...tee, holed: false }, MOST_STROKES)).toMatchObject({ strokes: MOST_STROKES, done: true });
    expect(g.settle({ ...tee, holed: true }, 2)).toMatchObject({ strokes: 2, done: true });
    g.finish(3); expect(g.over).toBe(3 - g.pars[0]); g.next(); expect(g.at).toBe(1); expect(g.finished).toBe(false);
    expect(miniOver([2, 3, 2], [1, 3])).toBe(-1);
    const last = new MiniGame(mini, g.pars.slice(0, 17)); last.next(); last.finish(2); expect(last.finished).toBe(true); expect(last.over).toBe(2 - g.pars[17]);
  });

  it('offers three spots across each tee, all on the carpet', () => {
    mini.lanes.forEach((l, i) => { const s = mini.spots(i); expect(s.length).toBe(3); for (const p of s) expect(mini.lane(p.x, p.z)).toBe(l); });
  });

  it('gives a free drop to a ball that stops inside the house', () => {
    const i = mini.lanes.findIndex((l) => l.data.house?.kind === 'house'), l = mini.lanes[i], [x, z] = l.data.house!.at, to = mini.clear(i, { x, z });
    expect(to).not.toBeNull(); expect(mini.lane(to!.x, to!.z)).toBe(l); expect(mini.clear(i, to!)).toBeNull();
  });

  it('keeps an unfinished game and nothing that makes no sense', () => {
    const kept = new Map<string, string>(), was = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) } });
    try {
      saveMini('x', [2, 3]); expect(loadMini('x', 18)).toEqual({ mini: [2, 3] }); expect(loadMini('x', 2)).toBeNull();
      kept.set('veeter-mini-x', '[2,99]'); expect(loadMini('x', 18)).toBeNull();
      saveMini('x', null); expect(loadMini('x', 18)).toBeNull();
    } finally { Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: was }); }
  });
});
