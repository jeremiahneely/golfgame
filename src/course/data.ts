import type { Point } from './shapes';

export interface Outline { outline: Point[]; hole?: string; colour?: string }

/** One hole as written by tools/fetch_course.py, in metres in the hole frame. */
export interface HoleData {
  number: number; name: string; par: number;
  /** Height of the green above sea level; thinner air up here means longer shots. */
  elevation: number;
  /** Compass bearing of the line from the back tee to the green. */
  heading: number;
  latitude: number; longitude: number;
  grid: { x: number; z: number; nx: number; nz: number; cell: number; scale: number };
  horizon: { rings: number; spokes: number; r0: number; r1: number; z: number; scale: number };
  greens: Outline[]; fairways: Outline[]; bunkers: Outline[]; tees: Outline[];
  water: { outline: Point[]; level: number }[];
  /** x, z, height, crown radius, 1 for evergreen. */
  trees: [number, number, number, number, number][];
  /** x, z, base, length, width, angle, height. */
  town: [number, number, number, number, number, number, number][];
  credits: string;
}
export interface HoleAsset { data: HoleData; heights: Int16Array; horizon: Int16Array }

export function parseHole(data: HoleData, bin: ArrayBuffer): HoleAsset {
  const n = data.grid.nx * data.grid.nz;
  return { data, heights: new Int16Array(bin, 0, n), horizon: new Int16Array(bin, n * 2, data.horizon.rings * data.horizon.spokes) };
}

export interface Pin { id: string; name: string; x: number; z: number; note: string }
export interface Tee { id: string; name: string; x: number; z: number }
