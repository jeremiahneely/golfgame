import { describe, expect, it } from 'vitest';
import { BallSim, type BallEvent } from '../src/physics/ball';
import { CLUBS, PERFECT, SHOT_TYPES, judgeLie, launchConditions, runToRest } from '../src/physics/shot';
import { SCRATCH } from '../src/physics/player';
import { airDensity, rng, type Conditions, type SurfaceId } from '../src/physics/types';
import { COURSES, loadCourse } from './helpers';

describe.skipIf(!COURSES.includes('prairie-dunes'))('tall prairie grass', () => {
  const course = loadCourse('prairie-dunes'), cond: Conditions = { windX: 0, windZ: 0, stimp: 11, firmness: 0.5, airDensity: airDensity(course.data.elevation, 22) };
  const spots = (surface: SurfaceId, n: number) => {
    const h = course.heights, random = rng(4), out: { x: number; z: number }[] = [];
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
  it('lets a tee shot through the cottonwoods on the 15th from every tee', () => {
    course.play(15); const g = course.greenCentre, hit: string[] = [];
    for (const t of course.hole.tees) for (const off of [-3, -2, -1, 0, 1, 2, 3]) {
      const far = Math.hypot(t.x - g.x, t.z - g.z) / 0.9144, club = CLUBS.find((c) => c.id === (far > 185 ? '4i' : far > 170 ? '5i' : far > 155 ? '6i' : far > 140 ? '7i' : '8i')) ?? CLUBS.find((c) => c.id === '5i')!;
      const { vel, spin } = launchConditions({ player: SCRATCH, club, type: SHOT_TYPES[0], lie: judgeLie('tee', 0, () => 0.5), aim: (Math.atan2(g.x - t.x, t.z - g.z) * 180) / Math.PI + off, power: 1, shape: 0, shapeOffset: 0, slopeAlong: 0, slopeAcross: 0 }, PERFECT);
      const sim = new BallSim(course, cond); sim.onEvent = (e) => { if (e.kind === 'tree') hit.push(`${t.id} ${club.id} ${off} at ${Math.round(Math.hypot(sim.pos.x - t.x, sim.pos.z - t.z))} m, ${Math.round(sim.pos.y - course.height(sim.pos.x, sim.pos.z))} m up`); };
      sim.place(t.x, t.z); sim.launch(vel, spin, false); runToRest(sim);
    }
    expect(hit).toEqual([]);
    // It is still a chute: a wild one finds the trees.
    expect(course.treesNear(course.hole.tees[0].x - 28, course.hole.tees[0].z - 12).length).toBeGreaterThan(0);
  });
  it('has level tees on every hole', () => {
    for (let n = 1; n <= 18; n++) { course.play(n); for (const t of course.hole.tees) {
      const at = (dx: number, dz: number) => course.height(t.x + dx, t.z + dz), slope = Math.max(Math.abs(at(1.5, 0) - at(-1.5, 0)), Math.abs(at(0, 1.5) - at(0, -1.5))) / 3;
      expect(course.surface(t.x, t.z), `${n} ${t.id}`).toBe('tee'); expect(slope, `${n} ${t.id}`).toBeLessThan(0.02);
    } }
  });
  it('keeps the cottonwoods on the 12th out of a good drive and a good approach', () => {
    course.play(12); const g = course.greenCentre, hit: string[] = [];
    const strike = (from: { x: number; z: number }, to: { x: number; z: number }, off: number, id: string, name: string) => {
      const { vel, spin } = launchConditions({ player: SCRATCH, club: CLUBS.find((c) => c.id === id)!, type: SHOT_TYPES[0], lie: judgeLie(name === 'approach' ? 'fairway' : 'tee', 0, () => 0.5), aim: (Math.atan2(to.x - from.x, from.z - to.z) * 180) / Math.PI + off, power: 1, shape: 0, shapeOffset: 0, slopeAlong: 0, slopeAcross: 0 }, PERFECT);
      const sim = new BallSim(course, cond); sim.onEvent = (e) => { if (e.kind === 'tree') hit.push(`${name} ${id} ${off} at ${Math.round(sim.pos.x)}, ${Math.round(sim.pos.z)}, ${Math.round(sim.pos.y - course.height(sim.pos.x, sim.pos.z))} m up`); };
      sim.place(from.x, from.z); sim.launch(vel, spin, false); runToRest(sim);
    };
    for (const t of course.hole.tees) for (const off of [-3, 0, 3]) strike(t, { x: 276, z: -560 }, off, t.z < -430 ? '7i' : '3w', t.id);
    for (const [x, id] of [[278, '8i'], [270, '9i'], [262, 'pw']] as const) for (const off of [-2, 0, 2]) strike({ x, z: x === 278 ? -545 : x === 270 ? -558 : -572 }, g, off, id, 'approach');
    expect(hit).toEqual([]);
  });
  it('grows only where a course has it', () => { expect(loadCourse('dam9').prairie).toBeNull(); });
});
