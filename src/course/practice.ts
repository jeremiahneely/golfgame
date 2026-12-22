import { YARD } from '../physics/types';
import type { Course } from './course';
import { Hole } from './hole';

export type AreaKind = 'range' | 'putting' | 'chipping';
/** One part of the practice ground. Each flag or green to play to is a `Hole` of its own, so planning, the caddie and the map work there as they do on the course. */
export interface Area { kind: AreaKind; name: string; holes: Hole[] }

export const AREA_NAMES: Record<AreaKind, string> = { range: 'Driving range', putting: 'Putting green', chipping: 'Chipping green' };

export function practiceAreas(course: Course): Area[] {
  const { range, putting = [], chipping = [] } = course.data.practice, greens = course.data.greens, out: Area[] = [];
  const target = (name: string, green: number, tee: { x: number; z: number }, outline = greens[green].outline, pins?: ConstructorParameters<typeof Hole>[3]) =>
    new Hole(course, { number: 0, par: 3, index: 0, green, tees: [[tee.x, tee.z]], line: [], name }, outline, pins);
  if (range) {
    const [x, z] = range.tee;
    out.push({
      kind: 'range', name: AREA_NAMES.range,
      holes: range.targets.map((t) => {
        const name = `${Math.round(Math.hypot(t.x - x, t.z - z) / YARD / 5) * 5} yard ${t.green === undefined ? 'flag' : 'green'}`;
        // A flag in the grass counts as the middle of a small green, for the map and the numbers.
        const round = Array.from({ length: 8 }, (_, i) => [t.x + 6 * Math.cos((i * Math.PI) / 4), t.z + 6 * Math.sin((i * Math.PI) / 4)] as const);
        return target(name, t.green ?? 0, { x, z }, t.green === undefined ? [...round] : greens[t.green].outline, t.green === undefined ? [{ id: 'middle', name: 'Middle', note: '', x: t.x, z: t.z }] : undefined);
      }),
    });
  }
  for (const [kind, list] of [['putting', putting], ['chipping', chipping]] as const) {
    if (list.length) out.push({ kind, name: AREA_NAMES[kind], holes: list.map((g) => { const [x, z] = greens[g].outline[0]; return target(AREA_NAMES[kind], g, { x, z }); }) });
  }
  return out;
}

/** The range as a line of play: unit vectors along it and to its right, and its length. */
export function rangeLine(course: Course): { x: number; z: number; fx: number; fz: number; reach: number; width: number } | null {
  const r = course.data.practice.range; if (!r) return null;
  const dx = r.toward[0] - r.tee[0], dz = r.toward[1] - r.tee[1], reach = Math.hypot(dx, dz);
  return { x: r.tee[0], z: r.tee[1], fx: dx / reach, fz: dz / reach, reach, width: r.width };
}
