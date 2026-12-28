import { describe, expect, it } from 'vitest';
import { SlopeBeads } from '../src/render/props';
import { loadCourse } from './helpers';

describe('the green map', () => {
  it('has a bead all over a big green, such as the 3rd at Oakmont', () => {
    const c = loadCourse('oakmont'); c.play(3);
    const map = new SlopeBeads(c), beads = map.mesh; map.update(0);
    const at = [...Array(beads.count)].map((_, i) => beads.instanceMatrix.array.slice(i * 16 + 12, i * 16 + 15));
    const g = c.greenCentre, green = c.fields.green;
    for (let x = -30; x <= 30; x += 3) for (let z = -30; z <= 30; z += 3) {
      if (green.bilinear(g.x + x, g.z + z) < 1) continue;
      expect(at.some(([bx, , bz]) => Math.hypot(bx - g.x - x, bz - g.z - z) < 1.5), `${x}, ${z}`).toBe(true);
    }
  });
});
