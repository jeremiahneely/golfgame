import { expect, it } from 'vitest';
import { loadCourse, onFoot } from './helpers';

it('lets the golfer walk from every green to the next tee', () => {
  const c = loadCourse(), reached = onFoot(c);
  const shut = c.holes.flatMap((o) => [...(['back', 'middle', 'front'] as const).map((t) => [`tee ${o.number} ${t}`, o.tee(t)] as const), [`green ${o.number}`, o.centre] as const]).filter(([, p]) => !reached(p)).map(([n]) => n);
  expect(shut).toEqual([]);
}, 30_000);
