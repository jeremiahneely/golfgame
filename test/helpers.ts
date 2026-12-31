import { readFileSync, readdirSync } from 'node:fs';
import { afterAll, beforeAll } from 'vitest';
import { Course } from '../src/course/course';
import { parseCourse } from '../src/course/data';
import { Caddie, type Decision } from '../src/game/caddie';
import { clearSpot } from '../src/game/drops';
import type { Scene } from '../src/people/trolley';
import { BallSim } from '../src/physics/ball';
import { CLUBS, PERFECT, PUTTER, SHOT_TYPES, judgeLie, runToRest, type Lie } from '../src/physics/shot';
import { airDensity, rng, type Conditions } from '../src/physics/types';

/** What a course's files say, without building the course, which takes seconds. */
export function courseData(id: string): ReturnType<typeof parseCourse> {
  const base = new URL(`../public/assets/${id}`, import.meta.url).pathname;
  const bin = Buffer.from(readFileSync(`${base}.b64.txt`, 'utf8'), 'base64');
  return parseCourse(JSON.parse(readFileSync(`${base}.json`, 'utf8')), bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length) as ArrayBuffer);
}
export function loadCourse(id = 'dam9'): Course { return new Course(courseData(id)); }
/**
 * A course, and whatever else is worked out from it, for the tests of one `describe`. It is in memory only while they run: all the courses at once take several gigabytes.
 * What it returns is empty until then, so it can only be used inside a test.
 */
export function held<T extends { course: Course }>(make: () => T): T {
  const it = {} as T; beforeAll(() => { Object.assign(it, make()); }, 60_000); afterAll(() => { for (const k in it) delete it[k]; }); return it;
}
/** What is true of one course alone: what each check is called, and the check. */
export type Facts = Record<string, (course: Course) => void>;
/** Every course, or only the one named by COURSE=<id>. */
export const COURSES = readdirSync(new URL('../src/courses', import.meta.url)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).filter((id) => !process.env.COURSE || id === process.env.COURSE);
/** What the golfer can get to on foot from the first tee. */
export function onFoot(c: Course): (p: { x: number; z: number }) => boolean {
  const h = c.heights, cell = 1, nx = Math.floor(((h.nx - 1) * h.cell) / cell), nz = Math.floor(((h.nz - 1) * h.cell) / cell);
  const at = (x: number, z: number) => Math.round((z - h.minZ) / cell) * nx + Math.round((x - h.minX) / cell);
  const push = { x: 0, z: 0, depth: 0 };
  const open = (x: number, z: number): boolean => {
    if (c.structures.near(x, z) && c.structures.push(x, z, c.height(x, z) + 0.9, 0.3, push)) return false;
    if (c.outOfBounds(x, z) || c.treesNear(x, z).some((t) => Math.hypot(t.x - x, t.z - z) < t.trunkRadius + 0.32)) return false;
    return c.fields.water.bilinear(x, z) <= -0.35 || (c.structures.near(x, z) && c.structures.floor(x, z, 1e3)?.y !== undefined);
  };
  // Everything that can be reached from the first tee.
  const seen = new Uint8Array(nx * nz), start = c.holes[0].tee('middle'), todo = [at(start.x, start.z)]; seen[todo[0]] = 1;
  while (todo.length) {
    const k = todo.pop()!, i = k % nx, j = (k - i) / nx;
    for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
      const n = b * nx + a; if (a < 1 || b < 1 || a >= nx - 1 || b >= nz - 1 || seen[n]) continue;
      if (open(h.minX + a * cell, h.minZ + b * cell)) { seen[n] = 1; todo.push(n); }
    }
  }
  return (p) => !!seen[at(p.x, p.z)];
}

/** A light breeze over a course, at its height and with its greens. */
export const conditions = (course: Course): Conditions => ({ windX: 2, windZ: 1, stimp: course.data.stimp ?? 10, firmness: 0.5, airDensity: airDensity(course.data.elevation, 22) });
/** How steep the ground is at a spot, as rise over run. */
export function steepness(c: Course, p: { x: number; z: number }): number { const g = { x: 0, y: 0, z: 0 }; c.gradient(p.x, p.z, g); return Math.hypot(g.x, g.z); }
/** Seconds in one step of the drinks cart. */
export const STEP = 1 / 30;
/** A customer for the drinks cart, about to play towards `aim`. */
export const sceneAt = (x: number, z: number, aim: number): Scene => ({ goal: { x, z, aim }, foe: null, busy: false, about: [], eye: { x: x - Math.sin(aim) * 5, z: z + Math.cos(aim) * 5, fx: Math.sin(aim), fz: -Math.cos(aim) } });

/** Plays a hole by taking the caddie's opening suggestion every time, with ordinary mis-hits. `drive` is that suggestion for the tee, which is the same every time. */
export function play(course: Course, caddie: Caddie, number: number, seed: number, drive?: Decision): { strokes: number; log: string[]; drive?: Decision } {
  course.play(number);
  const { cond } = caddie, random = rng(seed * 101 + number), log: string[] = [];
  let at = { x: course.hole.tee('middle').x, z: course.hole.tee('middle').z }, lie: Lie = judgeLie('tee', 0, random), strokes = 0;
  while (strokes < 14) {
    const d = strokes || !drive ? caddie.firstGuess(at, lie) : drive; if (!strokes) drive = d;
    if (d.club === PUTTER) {
      // Read the break the way a person would: roll it, see where it goes, allow for it.
      for (let i = 0; i < 4; i++) {
        const o = caddie.simulate(d, at, lie, { power: 0, face: 0, path: 0, strike: 1 }, cond); if (o.mode === 'holed') break;
        const want = Math.hypot(course.pin.x - at.x, course.pin.z - at.z), got = Math.hypot(o.end.x - at.x, o.end.z - at.z);
        const off = caddie.headingTo(at, course.pin) - caddie.headingTo(at, o.end); d.aim += Math.atan2(Math.sin((off * Math.PI) / 180), Math.cos((off * Math.PI) / 180)) * 57.3 * 0.8; d.pace *= Math.max(0.6, Math.min(1.5, (want + 0.35) / got)) ** 0.8;
      }
    }
    const o = caddie.simulate(d, at, lie, caddie.naturalError(d, at, lie, random, 0.7), cond, (random() * 1e9) | 0);
    strokes++; log.push(`${d.club.short} ${lie.surface} ${Math.round(Math.hypot(course.pin.x - at.x, course.pin.z - at.z))}m ${o.mode}`);
    if (o.mode === 'holed') return { strokes, log, drive };
    if (o.mode === 'water' || o.mode === 'ob') {
      strokes++; if (lie.surface === 'rough') lie = judgeLie('rough', 0, () => 0.6);  // a dropped ball is never buried
      // At the foot of a sea cliff the game offers a drop for a stroke, and one try from the rocks is enough to take it.
      const drop = lie.surface === 'rock' ? clearSpot(course, at).back : null; if (drop) { strokes++; at = drop; lie = judgeLie('rough', 0, () => 0.6); log.push('dropped'); }
      continue;
    }
    at = { x: o.end.x, z: o.end.z }; lie = judgeLie(course.surface(at.x, at.z), 5, random);
  }
  return { strokes, log, drive };
}

/** Trees that a ball meets within `clear` metres when it is struck well and straight down a hole, or `offs` degrees beside that, from any tee: with the driver, or on a par 3 with the caddie's club. */
export function straight(course: Course, clear: number, offs = [0], holes = course.holes.map((h) => h.number)): string[] {
  const still = { ...conditions(course), windX: 0, windZ: 0 }, caddie = new Caddie(course, still), lie = judgeLie('tee', 0, () => 0.5), blocked: string[] = [];
  for (const n of holes) {
    course.play(n); const h = course.hole, [x, z] = (h.par > 3 && course.data.holes[n - 1].line[0]) || [h.centre.x, h.centre.z];
    for (const t of h.tees) {
      const d = h.par > 3 ? { club: CLUBS[0], type: SHOT_TYPES[0], shape: 0, power: 1, pace: 1 } : caddie.firstGuess(t, lie);
      for (const off of offs) {
        const sim = new BallSim(course, still); let at = Infinity; sim.place(t.x, t.z); sim.onEvent = (e) => { if (e.kind === 'tree') at = Math.min(at, Math.hypot(sim.pos.x - t.x, sim.pos.z - t.z)); };
        caddie.strike(sim, { ...d, aim: caddie.headingTo(t, { x, z }) + off }, t, lie, PERFECT); runToRest(sim, true); if (at < clear) blocked.push(`${n} ${t.name}, ${off} degrees: tree at ${at.toFixed(0)} m`);
      }
    }
  }
  return blocked;
}
