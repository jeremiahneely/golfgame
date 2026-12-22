import { describe, expect, it } from 'vitest';
import { rng } from '../src/physics/types';
import { STROKES } from '../src/people/acts';
import { Field, type News, type You } from '../src/people/field';
import { walkable, way } from '../src/people/way';
import { Golfer } from '../src/actors/golfer';
import { loadCourse } from './helpers';
import { golferAssets } from './golferFixture';
import { PLAYERS } from '../src/physics/player';
import { WORST_BALL, add, hurt, severity } from '../src/physics/injury';

const course = loadCourse('dam9'), golfer = new Golfer(golferAssets(), { height: () => 0 });
const make = (seed: number) => {
  const f = new Field(course, (s, b, a) => golfer.stance(STROKES[s].id, STROKES[s].loft, b, (a * 180) / Math.PI, STROKES[s].short), (s) => { const hit = Golfer.impact(s === 'putt', STROKES[s].length, STROKES[s].short); return [hit, hit + 2]; }, rng(seed)), news: News[] = []; f.onNews = (n) => news.push(n); return { f, news };
};
const nobody: You = { x: 9999, y: 0, z: 9999, hole: null, open: false, aiming: null, cart: null };
const run = (f: Field, seconds: number, you: You | (() => You), each?: () => boolean | void) => { for (let t = 0; t < seconds; t += 0.05) { f.update(0.05, typeof you === 'function' ? you() : you); if (each?.()) return t; } return seconds; };
/** A player standing somewhere on a hole. */
const at = (n: number, reach: number): You => { const h = course.holes[n - 1], p = h.toward(h.tee('middle'), reach); return { x: p.x, z: p.z, y: course.height(p.x, p.z), hole: n, open: true, aiming: null, cart: null }; };

describe('other golfers', () => {
  it('play on round the course without anyone getting stuck, wet or left behind', () => {
    const { f, news } = make(3); f.populate(1, 24); expect(f.groups.length).toBeGreaterThan(4);
    const played = new Map(f.groups.map((g) => [g, 0])), was = new Map(f.groups.map((g) => [g, g.at])); let wet = 0;
    run(f, 1500, nobody, () => { for (const g of f.groups) if (g.at !== was.get(g)) { was.set(g, g.at); played.set(g, played.get(g)! + 1); } for (const p of f.people) if (!walkable(course, p.x, p.z, 0)) wet++; });
    for (const [g, n] of played) if (g.phase !== 'practice') expect(n, `${g.phase} on ${g.hole.number}`).toBeGreaterThan(2);
    expect(wet / (30000 * f.people.length)).toBeLessThan(0.01); expect(news.some((n) => n.kind === 'cup')).toBe(true);
  }, 60000);
  it('finds a way round water', () => {
    const h = course.holes; for (let i = 0; i < 9; i++) { const a = h[i].centre, b = h[(i + 1) % 9].tee('middle'), w = way(course, a, b); expect(w[w.length - 1]).toEqual(b); }
  });
  it('let the player through when they are in a good mood, and never when they are furious', () => {
    const { f } = make(5); f.populate(4, 20); const g = f.groups.find((q) => q.hole.number === 4)!; expect(g).toBeTruthy();
    const h = g.hole, tee = h.tee('middle'), you: You = { ...at(4, 5), x: tee.x, z: tee.z }; g.mood = 0; expect(f.ask(g)).toBe('no'); g.mood = 1; g.asked = -99; let said = f.ask(g); if (said === 'no') { g.asked = -99; g.mood = 1; said = f.ask(g); } expect(said).toBe('yes');
    expect(f.ahead(tee, 4, h.heading(tee), 260)).toBeNull(); run(f, 60, you); expect(g.aside).not.toBeNull();
    // Once the player is by, they carry on.
    const past = at(4, 1000); run(f, 5, { ...past, x: h.centre.x, z: h.centre.z }); run(f, 1, nobody); expect(g.aside).toBeNull();
  }, 30000);
  it('hit up on somebody who holds them up, and shout first', () => {
    let hits = 0, shouts = 0;
    for (let seed = 1; seed < 26; seed++) {
      const { f, news } = make(seed); f.populate(5, 20); f.groups = f.groups.filter((g) => g.hole.number === 4); if (!f.groups.length) continue; const g = f.groups[0], you = at(5, 150); g.mood = 0.1;
      run(f, 900, () => you, () => news.some((n) => n.kind === 'struck') || news.filter((n) => n.kind === 'fore').length > 1);
      const fore = news.findIndex((n) => n.kind === 'fore'), hit = news.findIndex((n) => n.kind === 'struck'); if (fore >= 0) shouts++; if (hit >= 0) { hits++; expect(fore).toBeGreaterThanOrEqual(0); expect(fore).toBeLessThan(hit); }
    }
    process.stdout.write(`shouts ${shouts} hits ${hits}\n`); expect(shouts).toBeGreaterThan(15); expect(hits).toBeGreaterThan(3); expect(hits).toBeLessThan(shouts * 0.85);
  }, 60000);
  it('are knocked down by a hard shot, get up again and may send one back', () => {
    const { f, news } = make(5); f.populate(4, 20); const g = f.groups.find((q) => q.hole.number === 4)!, p = g.people[0]; p.stroke = null; p.over = null;
    const hit = f.meet({ x: p.x - 3, y: p.y + 1.2, z: p.z }, { x: p.x + 3, y: p.y + 1.1, z: p.z }, { x: 50, y: 0, z: 0 }); expect(hit?.who).toBe(p); expect(hit?.hard).toBe(true); expect((p.over as { what: string } | null)?.what).toBe('fall');
    run(f, 9, nobody); expect(p.over as unknown).toBeNull(); expect(news.some((n) => n.kind === 'ow')).toBe(true); expect(f.meet({ x: p.x - 3, y: p.y + 4, z: p.z }, { x: p.x + 3, y: p.y + 4, z: p.z }, { x: 50, y: 0, z: 0 })).toBeNull();
  });
  it('step out of the way of a cart that gives them the time', () => {
    const { f } = make(2); f.populate(null, 6); const p = f.people[0]; p.stroke = null; const c = { x: p.x - 14, z: p.z, vx: 8, vz: 0 }; run(f, 4, () => { c.x += c.vx * 0.05; return { ...nobody, x: c.x, z: c.z, cart: c }; }); expect(f.ran).toBeNull();
  });
});

describe('being hit by a ball', () => {
  it('hurts more the faster it comes, shortens every shot for a while and is never fatal', () => {
    expect(severity('ball', 60)).toBeGreaterThan(severity('ball', 25)); const pro = PLAYERS[0]; let hurts = add([], 'ball', severity('ball', 25)); expect(hurt(pro, hurts).speed).toBeLessThan(pro.speed);
    for (let i = 0; i < 12; i++) hurts = add(hurts, 'ball', Math.min(WORST_BALL, severity('ball', 90))); expect(WORST_BALL).toBeLessThan(1); expect(hurts.every((h) => h.bad < 1)).toBe(true); expect(hurt(pro, hurts).speed).toBeGreaterThan(pro.speed * 0.3);
  });
});
