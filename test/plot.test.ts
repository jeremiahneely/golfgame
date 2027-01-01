import { PerspectiveCamera, Quaternion, Vector3, Vector4 } from 'three';
import { describe, expect, it } from 'vitest';
import { Plot, wider } from '../src/render/gpu/grass';

const UP = new Vector3(0, 1, 0);
const sight = (over: object = {}) => ({ eye: new Vector3(10, 2, 5), turn: new Quaternion(), fov: 50, aspect: 0.46, hand: 60, bodies: [] as { x: number; z: number; r: number }[], focus: null, key: '', ...over });

describe('when the grass is planted again', () => {
  it('rests while the camera only stirs, and plants after a step or a turn', () => {
    const p = new Plot(); expect(p.stale(sight(), 0.3)).toBe(true); expect(p.stale(sight(), 0.3)).toBe(false);
    expect(p.stale(sight({ eye: new Vector3(10.1, 2, 5.1), turn: new Quaternion().setFromAxisAngle(UP, 0.02) }), 0.3)).toBe(false);
    expect(p.stale(sight({ eye: new Vector3(10.4, 2, 5) }), 0.3)).toBe(true); expect(p.stale(sight({ eye: new Vector3(10.4, 2, 5), turn: new Quaternion().setFromAxisAngle(UP, 0.05) }), 0.3)).toBe(true);
  });
  it('adds small steps up, so a slow walk plants too', () => {
    const p = new Plot(); let n = 0; for (let i = 0; i < 120; i++) if (p.stale(sight({ eye: new Vector3(10 + i * 0.025, 2, 5) }), 0.3)) n++;
    expect(n).toBeGreaterThan(8); expect(n).toBeLessThan(13);
  });
  it('plants when somebody in it moves, a mark window slides or the lens changes', () => {
    const p = new Plot(), at = (x: number) => [{ x, z: 0, r: 0.95 }]; p.stale(sight({ bodies: at(0) }), 0.3);
    expect(p.stale(sight({ bodies: at(0.05) }), 0.3)).toBe(false); expect(p.stale(sight({ bodies: at(0.2) }), 0.3)).toBe(true); expect(p.stale(sight({ bodies: at(0.2), key: 'x' }), 0.3)).toBe(true); expect(p.stale(sight({ bodies: at(0.2), key: 'x', fov: 40 }), 0.3)).toBe(true);
  });
  it('covers all that the camera can see before it is planted again', () => {
    const c = new PerspectiveCamera(50, 0.46, 0.1, 1000), m = wider(c, 0.056);
    for (const turn of [-0.044, 0.044]) for (const [x, y] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const seen = new Vector3(x, y, 0.5).unproject(c).applyAxisAngle(y ? new Vector3(1, 0, 0) : UP, turn), q = new Vector4(seen.x, seen.y, seen.z, 1).applyMatrix4(m);
      expect(Math.abs(q.x)).toBeLessThanOrEqual(q.w); expect(Math.abs(q.y)).toBeLessThanOrEqual(q.w);
    }
  });
});
