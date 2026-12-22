import type { Point } from './shapes';

export interface Outline { outline: Point[]; hole?: string; colour?: string }

/** One hole of the course. `green` counts into `CourseData.greens`; tees run back, middle, front. */
export interface HoleData {
  number: number; par: number;
  /** Difficulty rank from the scorecard: 1 is the hardest. */
  index: number;
  green: number; tees: [Point, Point, Point];
  /** The way the hole is meant to be played, between the tees and the green. */
  line: Point[];
}

/** A course as written by tools/fetch_course.py, in metres in one frame that every hole shares. */
export interface CourseData {
  name: string;
  holes: HoleData[];
  /** Edge of the golf course; past it is out of bounds. */
  bounds: Point[];
  /** Height of zero above sea level; thinner air up here means longer shots. */
  elevation: number;
  /** Compass bearing of -z. */
  heading: number;
  latitude: number; longitude: number;
  grid: { x: number; z: number; nx: number; nz: number; cell: number; scale: number };
  horizon: { rings: number; spokes: number; r0: number; r1: number; x: number; z: number; scale: number };
  greens: Outline[]; fairways: Outline[]; bunkers: Outline[]; tees: Outline[];
  water: { outline: Point[]; level: number }[];
  /** The arroyo: sand and brush, with water only after a storm. */
  washes: Point[][];
  /** x, z, height, crown radius, 1 for evergreen. */
  trees: [number, number, number, number, number][];
  /** x, z, base, length, width, angle, height. */
  town: [number, number, number, number, number, number, number][];
  credits: string;
}
export interface CourseAsset { data: CourseData; heights: Int16Array; horizon: Int16Array }

export function parseCourse(data: CourseData, bin: ArrayBuffer): CourseAsset {
  const n = data.grid.nx * data.grid.nz;
  return { data, heights: new Int16Array(bin, 0, n), horizon: new Int16Array(bin, n * 2, data.horizon.rings * data.horizon.spokes) };
}

export interface Pin { id: string; name: string; x: number; z: number; note: string }
export interface Tee { id: string; name: string; x: number; z: number }
