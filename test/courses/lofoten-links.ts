import { expect } from 'vitest';
import type { Facts } from '../helpers';

export default {
  'lies on its beaches by the sea': ({ data }) => { expect(data.water.some((p) => p.sea)).toBe(true); expect(data.beach!.length).toBeGreaterThan(1); },
  'keeps Arholmen bare rock round its green': (course) => {
    expect(course.data.look?.bareCoast).toBe(true); expect(course.surface(-354.52, -329.07)).toBe('green');
    for (const [x, z] of [[-350, -350], [-375, -315], [-335, -320]]) { expect(course.crag(x, z), `${x}, ${z}`).toBeGreaterThan(0.5); expect(course.tall(x, z), `${x}, ${z}`).toBeLessThan(0.13); }
  },
} satisfies Facts;
