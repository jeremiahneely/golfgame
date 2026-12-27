import { describe, expect, it } from 'vitest';
import { Caddie } from '../src/game/caddie';
import { judgeLie } from '../src/physics/shot';
import { BallSim } from '../src/physics/ball';
import { CLUBS, PERFECT, SHOT_TYPES, launchConditions, runToRest, typeBy } from '../src/physics/shot';
import { SCRATCH } from '../src/physics/player';
import { YARD, rng, type Conditions, type SurfaceId, type World } from '../src/physics/types';
import { COURSES, loadCourse } from './helpers';

const still: Conditions = { windX: 0, windZ: 0, airDensity: 1.21, stimp: 10, firmness: 0.5 };
/** Ground falling away across the shot, with fairway for the first `mown` metres of it and `beyond` after. */
const land = (beyond: SurfaceId, { links = false, mown = 0, side = 0 } = {}): World => ({
  links, height: (x) => side * x, gradient: (_x, _z, o) => { o.x = side; o.z = 0; }, surface: (_x, z) => (-z < mown ? 'fairway' : beyond),
  waterLevel: () => -1e3, pin: { x: 1e4, z: 1e4 }, treesNear: () => [], outOfBounds: () => false,
});
const lie = (s: SurfaceId, luck = 0.5) => judgeLie(s, 0, () => luck);
/** Yards a full shot runs on after it lands. */
function run(id: string, world: World): number {
  const sim = new BallSim(world, still); sim.place(0, 0);
  const { vel, spin } = launchConditions({ player: SCRATCH, club: CLUBS.find((c) => c.id === id)!, type: SHOT_TYPES[0], lie: lie('tee'), aim: 0, power: 1, shape: 0, shapeOffset: 0, slopeAlong: 0, slopeAcross: 0 }, PERFECT);
  sim.launch(vel, spin, false); const { carry, end } = runToRest(sim); return Math.hypot(end.x - carry.x, end.z - carry.z) / YARD;
}
/** Metres a ball rolls on after leaving the fairway at a brisk 5 m/s. */
function trickle(world: World): number {
  const sim = new BallSim(world, still); sim.place(0, 0); sim.launch({ x: 0, y: 0, z: -5 }, { x: -5 / 0.021335, y: 0, z: 0 }, true); runToRest(sim); return Math.hypot(sim.pos.x, sim.pos.z);
}

describe('how the ground takes a ball', () => {
  it('lets a drive run a little on watered fairway, and on and on over links', () => {
    const park = run('dr', land('fairway')), links = run('dr', land('fairway', { links: true }));
    expect(park).toBeGreaterThan(6); expect(park).toBeLessThan(14); expect(links).toBeGreaterThan(park * 1.7);
  });
  it('kills a drive in the rough, and even sooner in the desert', () => {
    expect(run('dr', land('rough'))).toBeLessThan(6); expect(run('dr', land('waste'))).toBeLessThan(4);
  });
  it('stops a ball rolling into rough or desert within a couple of paces', () => {
    for (const s of ['rough', 'native', 'waste'] as const) for (const links of [false, true]) expect(trickle(land(s, { links })), s).toBeLessThan(1.8);
  });
  it('holds a ball on a side slope that links turf would send away', () => {
    // An 18% slope is steeper than all but the wildest fairways.
    expect(trickle(land('fairway', { side: 0.18 }))).toBeLessThan(6); expect(trickle(land('fairway', { side: 0.18, links: true }))).toBeGreaterThan(20);
  });
});

describe('a course of holes from links and from parkland', () => {
  it('gives each its own turf, on dry days and wet', () => {
    const mixed = { ...land('fairway', { links: true }), parkland: () => true }; expect(run('dr', mixed)).toBeCloseTo(run('dr', land('fairway')), 6); expect(trickle(mixed)).toBeCloseTo(trickle(land('fairway')), 6);
    // One ball crossing from links turf to parkland in the rain must not carry the softness of the one over to the other.
    const roll = (split: number): number => { const sim = new BallSim({ ...land('fairway', { links: true }), parkland: (_x, z) => -z > split }, { ...still, wet: 0.6 }); sim.place(0, 0); sim.launch({ x: 0, y: 0, z: -5 }, { x: -5 / 0.021335, y: 0, z: 0 }, true); runToRest(sim); return Math.hypot(sim.pos.x, sim.pos.z); };
    expect(roll(3)).toBeGreaterThan(roll(-1) + 0.3); expect(roll(3)).toBeLessThan(roll(1e3) - 0.3);
  });
  it('plays the Pebble Beach and Cypress Point holes of Greatest Hits: Links as parkland and the other fourteen as links', () => {
    const course = loadCourse('fantasy-links'), park = course.holes.filter((h) => course.parkland(h.centre.x, h.centre.z)).map((h) => h.number); expect(course.links).toBe(true); expect(park).toEqual([8, 9, 12, 18]);
    for (const h of course.holes) { const t = h.tees[0]; expect(course.parkland(t.x, t.z), `the ${h.number}th tee`).toBe(park.includes(h.number)); }
    expect(loadCourse('st-andrews').parkland(0, 0)).toBe(false);
  });
});

describe('playing out of the desert', () => {
  const caddie = new Caddie(loadCourse(), still), reach = (l: ReturnType<typeof lie>) => caddie.stockCarry(CLUBS.find((c) => c.id === '7i')!, SHOT_TYPES[0], 1, l);
  it('costs about what sand does, and more when the ball sits down', () => {
    const turf = reach(lie('fairway')), gravel = reach(lie('waste', 0.3)), deep = reach(lie('waste', 0.9)), sand = reach(lie('sand'));
    expect(gravel).toBeLessThan(turf * 0.97); expect(Math.abs(gravel - sand) / sand).toBeLessThan(0.06); expect(deep).toBeLessThan(gravel * 0.92);
  });
  it('offers the splash shot, which gets a short one out and stops it', () => {
    const c = caddie, sw = CLUBS.find((k) => k.id === 'sw')!; expect(c.allowedTypes(sw, lie('waste')).map((t) => t.id)).toContain('splash');
    const t = c.touch({ club: sw, type: typeBy('splash'), setup: { face: 12, ball: 1, hands: 0 }, aim: 0, power: 0.8, shape: 0, pace: 1 }, lie('waste', 0.3));
    expect(t.carry).toBeGreaterThan(8); expect(t.launch).toBeGreaterThan(25); expect(t.roll).toBeLessThan(t.carry);
  });
  it.skipIf(!COURSES.includes('sandia'))('has the caddie get a player out of it near the green', () => {
    const course = loadCourse('sandia'), c = new Caddie(course, still), random = rng(5); let tried = 0, closer = 0;
    for (const h of course.holes) { course.play(h.number); const pin = course.pin;
      for (let n = 0; n < 40; n++) { const a = random() * Math.PI * 2, r = 16 + random() * 26, p = { x: pin.x + Math.cos(a) * r, z: pin.z + Math.sin(a) * r }; if (course.surface(p.x, p.z) !== 'waste' || course.treesNear(p.x, p.z).length) continue;
        const l = lie('waste', random()), o = c.sample(c.firstGuess(p, l), p, l, false, n + 1); tried++; if (o.mode !== 'ob' && Math.hypot(o.end.x - pin.x, o.end.z - pin.z) < r * 0.6) closer++; if (tried % 4 === 0) break; } }
    expect(tried).toBeGreaterThan(5); expect(closer / tried).toBeGreaterThan(0.7);
  });
});
