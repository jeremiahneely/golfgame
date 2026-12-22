import { describe, expect, it } from 'vitest';
import { BallSim, type BallEvent } from '../src/physics/ball';
import { CLUBS, PERFECT, SHOT_TYPES, judgeLie, launchConditions, runToRest } from '../src/physics/shot';
import { SCRATCH } from '../src/physics/player';
import { airDensity, type Conditions, type SurfaceId } from '../src/physics/types';
import { COURSES, dice, loadCourse } from './helpers';

describe.skipIf(!COURSES.includes('prairie-dunes'))('tall prairie grass', () => {
  const course = loadCourse('prairie-dunes'), cond: Conditions = { windX: 0, windZ: 0, stimp: 11, firmness: 0.5, airDensity: airDensity(course.data.elevation, 22) };
  const spots = (surface: SurfaceId, n: number) => {
    const h = course.heights, random = dice(), out: { x: number; z: number }[] = [];
    while (out.length < n) { const x = h.minX + 60 + random() * ((h.nx - 1) * h.cell - 120), z = h.minZ + 60 + random() * ((h.nz - 1) * h.cell - 120); if (course.surface(x, z) === surface && !course.treesNear(x, z).length && !course.structures.near(x, z)) out.push({ x, z }); }
    return out;
  };
  const skim = (p: { x: number; z: number }) => {
    const sim = new BallSim(course, cond), events: BallEvent['kind'][] = []; sim.onEvent = (e) => { events.push(e.kind); };
    sim.place(p.x, p.z); sim.launch({ x: 18, y: 1.5, z: 0 }, { x: 0, y: 0, z: 0 }, false); runToRest(sim); return { run: Math.hypot(sim.pos.x - p.x, sim.pos.z - p.z), events };
  };
  it('stops a low ball that would run on through rough', () => {
    const mean = (s: SurfaceId) => { const all = spots(s, 40).map((p) => skim(p)); return all.reduce((a, b) => a + b.run, 0) / all.length; };
    expect(mean('prairie')).toBeLessThan(mean('rough') * 0.65);
    expect(spots('prairie', 40).some((p) => skim(p).events.includes('grass'))).toBe(true);
  });
  it('costs distance from every lie in it', () => {
    const fly = (surface: SurfaceId, luck: number) => { const v = launchConditions({ player: SCRATCH, club: CLUBS.find((c) => c.id === '9i')!, type: SHOT_TYPES[0], lie: judgeLie(surface, 0, () => luck), aim: 0, power: 1, shape: 0, shapeOffset: 0, slopeAlong: 0, slopeAcross: 0 }, PERFECT).vel; return Math.hypot(v.x, v.y, v.z); };
    for (const luck of [0.1, 0.5, 0.9]) expect(fly('prairie', luck)).toBeLessThan(fly('rough', 0.5));
  });
  it('leaves greens, fairways, tees and paths clear', () => {
    for (const s of ['green', 'fairway', 'tee', 'path'] as const) for (const p of spots(s, 60)) expect(course.tall(p.x, p.z), s).toBeLessThan(0.3);
  });
  it('grows on no other course', () => { for (const id of COURSES) if (id !== 'prairie-dunes') expect(loadCourse(id).prairie, id).toBeNull(); });
});
