import { describe, expect, it } from 'vitest';
import { BallSim } from '../src/physics/ball';
import { airDensity } from '../src/physics/types';
import { loadCourse } from './helpers';

const c = loadCourse('tpc-scottsdale'), a = c.coliseum!;
const ball = () => new BallSim(c, { windX: 0, windZ: 0, stimp: 10, firmness: 0.5, airDensity: airDensity(0, 22) }, 1);

describe('the stadium round the 16th', () => {
  it('leaves every tee, the green and the line between them clear', () => {
    const h = c.holes[a.hole - 1];
    expect(a.hole).toBe(16);
    for (const t of h.tees) {
      expect(a.holds(t, 2), t.name).toBe(false);
      for (let k = 0; k <= 1; k += 0.02) expect(a.holds({ x: t.x + (h.centre.x - t.x) * k, z: t.z + (h.centre.z - t.z) * k }, 6)).toBe(false);
    }
    for (const p of h.pins) expect(a.holds(p, 6)).toBe(false);
  });
  it('closes the hole in on both sides and behind', () => {
    const h = c.holes[a.hole - 1], t = h.tees[0], l = Math.hypot(h.centre.x - t.x, h.centre.z - t.z), fx = (h.centre.x - t.x) / l, fz = (h.centre.z - t.z) / l;
    for (const [dx, dz, from] of [[-fz, fx, 0.5], [fz, -fx, 0.5], [fx, fz, 1]] as const) {
      const x = t.x + (h.centre.x - t.x) * from, z = t.z + (h.centre.z - t.z) * from;
      expect(Array.from({ length: 160 }, (_, i) => i / 2).some((d) => a.holds({ x: x + dx * d, z: z + dz * d }, 0))).toBe(true);
    }
  });
  it('catches a ball that drops into the seats, and stops one that runs into the wall', () => {
    const run = a.runs[0], mid = run.at(run.len / 2, run.stand.depth - 2), b = ball();
    b.place(mid.x, mid.z, c.height(mid.x, mid.z) + 30); b.launch({ x: 0, y: 0.1, z: 0 }, { x: 0, y: 0, z: 0 }, false);
    for (let i = 0; i < 3000 && b.moving; i++) b.advance(1 / 60);
    expect(b.mode).toBe('rest'); expect(a.holds(b.pos)).toBe(true); expect(b.pos.y).toBeGreaterThan(c.height(b.pos.x, b.pos.z) + 0.5);
    const out = run.at(run.len / 2, -3), roll = ball();
    roll.place(out.x, out.z); roll.launch({ x: run.nx * 9, y: 0, z: run.nz * 9 }, { x: 0, y: 0, z: 0 }, true);
    for (let i = 0; i < 1200 && roll.moving; i++) roll.advance(1 / 60);
    expect(run.local(roll.pos.x, roll.pos.z).d).toBeLessThan(0.1);
  });
  it('has a seat for thousands, none of them over the grass of the hole', () => {
    const seats = a.seats(); expect(seats.length).toBeGreaterThan(3500);
    for (const s of seats) expect(c.surface(s.x, s.z)).not.toBe('green');
  });
  it('roars for a hole in one, cheers a green and boos a miss from the tee', () => {
    const shot = { holed: false, lost: false, tee: true, onGreen: true, left: 5, over: 0 };
    expect(a.react({ ...shot, holed: true, over: -2 }, 0)).toMatchObject({ kind: 'cheer', size: 1 });
    expect(a.react({ ...shot, left: 1 }, 0)!.kind).toBe('cheer');
    expect(a.react({ ...shot, onGreen: false }, 0)!.kind).toBe('boo');
    expect(a.react({ ...shot, lost: true, onGreen: false }, 0)).toMatchObject({ kind: 'boo', size: 1 });
    expect(a.react({ ...shot, tee: false, onGreen: false }, 0)).toBeNull();
    expect(a.react({ ...shot, tee: false, holed: true, over: 2 }, 0)).toBeNull();
  });
});
