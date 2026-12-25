import { describe, expect, it } from 'vitest';
import { EVENTS } from '../src/tour/events';
import { layOut } from '../src/tour/gallery';
import { BallSim } from '../src/physics/ball';
import { airDensity } from '../src/physics/types';
import { COURSES, held, loadCourse } from './helpers';

describe.each(COURSES)('spectators on %s', (id) => {
  const { tier } = EVENTS[id], at = held(() => { const c = loadCourse(id); return { course: c, all: c.holes.map((h, i) => ({ h, last: i === c.holes.length - 1, g: layOut(c, h, h.tee('middle'), tier, i === c.holes.length - 1, 3) })) }; });
  it('come out on every hole, as many as the event is worth', () => { const { course: c, all } = at;
    const counts = all.map((a) => a.g.fans.length), [lo, hi] = { major: [150, 1700], tour: [30, 1100], regional: [12, 260], local: [3, 16] }[tier]; for (const [i, n] of counts.entries()) { if (c.coliseum?.hole === i + 1) { expect(c.coliseum.seats().length).toBeGreaterThan(lo); continue; } /* a stadium's own crowd is there instead */ expect(n, `${i + 1}: ${counts}`).toBeGreaterThanOrEqual(lo); expect(n, `${i + 1}`).toBeLessThanOrEqual(hi); }
  });
  it('stand on dry, level, open ground out of the way', () => { const { course: c, all } = at;
    for (const { g } of all) for (const f of g.fans) {
      if (f.how === 'seat') continue; const s = c.surface(f.x, f.z); expect(['rough', 'native', 'straw', 'waste', 'prairie', 'fairway'], s).toContain(s); expect(c.structures.near(f.x, f.z)).toBe(false); expect(Math.abs(f.y - c.height(f.x, f.z))).toBeLessThan(0.01); expect(c.treesNear(f.x, f.z).some((t) => Math.hypot(t.x - f.x, t.z - f.z) < t.trunkRadius + 0.5)).toBe(false);
    }
  });
  it('leave the tee shot its line', () => { const { all } = at; for (const { h, g } of all) { const t = h.tee('middle'), a = h.heading(t), fx = Math.sin(a), fz = -Math.cos(a); for (const f of g.fans) { const on = (f.x - t.x) * fx + (f.z - t.z) * fz; if (on > 0 && on < 120) expect(Math.abs((f.z - t.z) * fx - (f.x - t.x) * fz)).toBeGreaterThan(5); expect(Math.hypot(f.x - t.x, f.z - t.z)).toBeGreaterThan(5); } } });
  it('gives the last hole its grandstand, clear of the ground and of trees', () => { const { course: c, all } = at;
    const last = all[all.length - 1].g; if (tier === 'local') { expect(last.stands).toHaveLength(0); expect(last.fans.some((f) => f.how === 'chair')).toBe(true); return; } expect(last.stands.length, 'on the last').toBeGreaterThan(0);
    for (const { g } of all) for (const s of g.stands) for (let u = -0.5; u <= 0.5; u += 0.25) for (let b = 0; b <= 1; b += 0.25) { const p = s.out(u * s.wide, b * s.deep); expect(c.height(p.x, p.z)).toBeLessThan(s.y + 0.6 + b * s.rows * 0.42); }
    expect(all.filter((a) => a.g.tower).length).toBeGreaterThan(all.length * 0.6); expect(all.filter((a) => a.g.board).length).toBeGreaterThan(tier === 'regional' ? 1 : all.length * 0.5);
  });
  it('lets a ball come to rest on a stand, and takes it down again', () => { const { course: c, all } = at;
    const { g } = all[all.length - 1], s = g.stands[0]; if (!s) return; c.structures.add(s); const p = s.out(0.3, s.deep * 0.5), b = new BallSim(c, { windX: 0, windZ: 0, stimp: 10, firmness: 0.5, airDensity: airDensity(0, 22) }, 1); expect(c.structures.floor(p.x, p.z, 1e3)!.y).toBeGreaterThan(s.y);
    b.place(p.x, p.z, s.y + 9); b.launch({ x: 0, y: 0.1, z: 0 }, { x: 0, y: 0, z: 0 }, false); for (let i = 0; i < 1500 && b.moving; i++) b.advance(1 / 60); expect(b.moving).toBe(false); expect(Number.isFinite(b.pos.y)).toBe(true); c.structures.remove(s); expect(c.structures.near(s.x, s.z)).toBe(false);
  });
});
