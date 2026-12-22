import { appendFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MOST_STROKES } from '../src/course/minigolf';
import { BallSim, stimpDeceleration } from '../src/physics/ball';
import { PERFECT, PUTTER, SHOT_TYPES, judgeLie, puttLaunch, puttSpeed, runToRest } from '../src/physics/shot';
import { BALL_RADIUS, HOLE_RADIUS, airDensity, type Conditions } from '../src/physics/types';
import { Caddie, type Spot } from '../src/game/caddie';
import { COURSES, loadCourse } from './helpers';

void HOLE_RADIUS; void PERFECT; void PUTTER; void SHOT_TYPES; void judgeLie; void Caddie;
describe.runIf(COURSES.includes('little-miami'))('mini golf at Little Miami', () => {
  const course = loadCourse('little-miami'), mini = course.mini!;
  const cond: Conditions = { windX: 0, windZ: 0, stimp: course.data.stimp ?? 10, firmness: 0.5, airDensity: airDensity(150, 22) };
  const roll = (from: Spot, aim: number, pace: number) => {
    const s = new BallSim(course, cond); s.place(from.x, from.z); const { vel, spin } = puttLaunch(puttSpeed(pace, stimpDeceleration(cond.stimp)), aim); s.launch(vel, spin, true); runToRest(s); return s;
  };
  const heading = (a: Spot, b: Spot) => (Math.atan2(b.x - a.x, a.z - b.z) * 180) / Math.PI;
  const choose = (i: number) => { const h = mini.holes[i]; course.practise(h, h.pins[0]); };
  it.each(mini.lanes.map((l, i) => [i + 1, l.data.par] as const))('hole %i can be holed', (n) => {
    const i = n - 1; choose(i); const log: string[] = []; let ones = 0;
    for (const at of mini.spots(i)) {
      const toward = heading(at, mini.target(i, at)); const hits: string[] = [];
      for (let off = -40; off <= 40; off += 1) for (const pace of [2, 3, 4.5, 6.5, 9, 12]) { const s = roll(at, toward + off, pace); if (s.mode === 'holed') { ones++; hits.push(`${off}/${pace}`); } }
      log.push(hits.join(' '));
    }
    appendFileSync('/tmp/lm/ones.txt', `${n} ${ones} ${log.join(' | ')}\n`);
    void MOST_STROKES; void BALL_RADIUS; expect(ones).toBeGreaterThan(0);
  });
});
