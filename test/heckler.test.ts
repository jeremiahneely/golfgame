import { describe, expect, it } from 'vitest';
import { rng } from '../src/physics/types';
import { STROKES } from '../src/people/acts';
import { Field, type News, type You } from '../src/people/field';
import { HAUNTS, line, visit, type Cue } from '../src/people/heckler';
import { CAST, HECKLER } from '../src/people/look';
import { walkable } from '../src/people/way';
import { Golfer } from '../src/actors/golfer';
import { COURSES, loadCourse } from './helpers';
import { golferAssets } from './golferFixture';

const course = loadCourse('macdonald'), golfer = new Golfer(golferAssets(), { height: () => 0 });
const make = (seed: number) => {
  const f = new Field(course, (s, b, a) => golfer.stance(STROKES[s].id, STROKES[s].loft, b, (a * 180) / Math.PI, STROKES[s].short), () => [1, 3], rng(seed)), news: News[] = []; f.onNews = (n) => news.push(n); return { f, news };
};
const yells = (news: News[]): Cue[] => news.flatMap((n) => (n.kind === 'yell' ? [n.cue] : []));
const run = (f: Field, seconds: number, you: You) => { for (let t = 0; t < seconds; t += 0.05) f.update(0.05, you); };

describe('the Wichita heckler', () => {
  it('haunts courses that exist, once a round at most, for a hole or two, never from the first tee', () => {
    for (const id of HAUNTS) expect(COURSES).toContain(id);
    const random = rng(1); let rounds = 0;
    for (let i = 0; i < 1000; i++) { const v = visit(18, random); if (!v) continue; rounds++; expect(v.from).toBeGreaterThan(0); expect(v.from).toBeLessThan(17); expect([1, 2]).toContain(v.holes); }
    expect(rounds).toBeGreaterThan(750); expect(rounds).toBeLessThan(950); expect(visit(1, () => 0)!.from).toBe(0);
    expect(CAST[HECKLER].name).toBe('Sleepless Dale');
  });
  it('does not repeat himself until a set is used up', () => {
    const random = rng(2), four = new Set([line('aim', random), line('aim', random), line('aim', random), line('aim', random)]); expect(four.size).toBe(4);
  });
  it('follows the player about, shouting, keeps out of the way of the shot and never hurts them, then goes', () => {
    const { f, news } = make(3); course.play(2, course.holes[1].pins[0].name ?? '');
    const h = course.holes[1], tee = h.tee('middle'), aim = h.heading(tee);
    const you: You = { x: tee.x, z: tee.z, y: course.height(tee.x, tee.z), hole: 2, open: true, aiming: { x: tee.x, z: tee.z, aim }, cart: null };
    const p = f.heckle(tee, aim); run(f, 40, you);
    expect(yells(news)[0]).toBe('arrive'); expect(yells(news).length).toBeGreaterThan(2);
    const dx = p.x - tee.x, dz = p.z - tee.z, on = dx * Math.sin(aim) - dz * Math.cos(aim), off = dx * Math.cos(aim) + dz * Math.sin(aim);
    expect(Math.hypot(dx, dz)).toBeLessThan(15); expect(on).toBeGreaterThan(0); expect(Math.abs(off)).toBeGreaterThan(2);
    const far = h.toward(tee, 150), there: You = { ...you, x: far.x, z: far.z, y: course.height(far.x, far.z), aiming: null };
    run(f, 1, there); expect(yells(news)).toContain('shot'); run(f, 90, there);
    expect(Math.hypot(p.x - far.x, p.z - far.z)).toBeLessThan(10); expect(walkable(course, p.x, p.z, 0)).toBe(true);
    f.dismiss(); expect(yells(news).at(-1)).toBe('leave'); run(f, 90, there); expect(f.people).not.toContain(p);
    expect(news.some((n) => n.kind === 'struck' || n.kind === 'fore')).toBe(false);
  }, 30000);
  it('is not somebody the others wait for or play through', () => {
    const { f } = make(4); const h = course.holes[0], tee = h.tee('middle'); course.play(1, h.pins[0].name ?? ''); f.heckle(tee, h.heading(tee));
    expect(f.ahead(tee, 1, h.heading(tee), 260)).toBeNull();
  });
});
