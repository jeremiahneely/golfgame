import { describe, expect, it } from 'vitest';
import { BallSim } from '../src/physics/ball';
import { CLUBS, PERFECT, SHOT_TYPES, judgeLie, launchConditions, runToRest, type ShotPlan } from '../src/physics/shot';
import { SCRATCH } from '../src/physics/player';
import { YARD, airDensity, type Conditions } from '../src/physics/types';
import { loadCourse } from './helpers';

const course = loadCourse(); course.play(6);
const cond: Conditions = { windX: 0, windZ: 0, stimp: 10, firmness: 0.55, airDensity: airDensity(course.data.elevation, 22) };

function hit(club: string, tee: { x: number; z: number }, off = 0) {
  const c = course.greenCentre;
  const plan: ShotPlan = {
    player: SCRATCH, club: CLUBS.find((k) => k.id === club)!, type: SHOT_TYPES[0], lie: judgeLie('tee', 0, () => 0.5),
    aim: (Math.atan2(c.x - tee.x, tee.z - c.z) * 180) / Math.PI + off,
    power: 1, shape: 0, shapeOffset: 0, slopeAlong: 0, slopeAcross: 0,
  };
  const sim = new BallSim(course, cond);
  sim.place(tee.x, tee.z);
  const { vel, spin } = launchConditions(plan, PERFECT);
  sim.launch(vel, spin, false);
  return { ...runToRest(sim), sim };
}

describe('Dam 9, 6th', () => {
  it('measures what the scorecard says from the back tee', () => {
    const t = course.tees[0], c = course.greenCentre;
    expect(Math.hypot(t.x - c.x, t.z - c.z) / YARD).toBeCloseTo(160, -1);
    expect(course.tees.map((k) => k.id)).toEqual(['back', 'middle', 'front']);
  });
  it('cuts four pins on ground that holds a ball', () => {
    const g = { x: 0, y: 0, z: 0 };
    for (const p of course.pins) {
      expect(course.surface(p.x, p.z)).toBe('green');
      course.gradient(p.x, p.z, g);
      expect(Math.hypot(g.x, g.z)).toBeLessThan(0.035);
    }
    const [a, , b, c] = course.pins;
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(8);
    expect(Math.hypot(b.x - c.x, b.z - c.z)).toBeGreaterThan(6);
  });
  it('can be reached from every tee', () => {
    for (const tee of course.tees) {
      const hits = CLUBS.filter((c) => c.loft > 20).filter((c) => {
        const { end } = hit(c.id, tee);
        return course.surface(end.x, end.z) === 'green';
      });
      expect(hits.length, tee.id).toBeGreaterThan(0);
    }
  });
  it('has water both sides', () => {
    expect(hit('pw', course.tees[0], -11).sim.mode).toBe('water');
    expect(hit('pw', course.tees[0], 15).sim.mode).toBe('water');
  });
});
