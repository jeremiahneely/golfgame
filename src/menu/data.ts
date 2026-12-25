import type { AreaKind } from '../course/practice';

/** What tools/menu-data.ts writes for the menus, so a course can be shown and set up without loading it. */
export interface HoleInfo {
  number: number; par: number; index: number; name?: string;
  /** From each set of tees, in the order of `CourseInfo.tees`. */
  yards: number[];
  /** Back tee, corners, middle of the green, as x, y pairs in metres with north up. */
  line: number[];
}
export interface CourseInfo {
  id: string;
  /** The hole to offer first when only one is played. */
  signature: number;
  /** Feet above the sea. */
  elevation: number;
  credits: string;
  /** Latitude and longitude, for the globe. */
  at: [number, number];
  tees: { id: string; name: string }[]; pins: { id: string; name: string }[];
  holes: HoleInfo[];
  /** Yards each golfer carries a clean drive and a 7 iron here. */
  carries: Record<string, number[]>;
  practice: { areas: AreaInfo[] };
}
/** Outlines as x, y pairs in metres with north up. */
export type Outlines = Record<'fairway' | 'green' | 'sand' | 'water', number[][]>;
/** The drawings of one course. They are most of the data and only one course is set up at a time, so each has its own file in maps/. */
export interface Maps { course: Outlines; practice: Outlines }
/** One part of the practice ground, placed like `HoleInfo.line`; a range also has where its far end lies. */
export interface AreaInfo { kind: AreaKind; name: string; hint: string; at: number[]; to?: number[] }
/** Yards carried at sea level. */
export interface GolferInfo { drive: number; iron: number }
export interface MenuData { courses: Record<string, CourseInfo>; golfers: Record<string, GolferInfo> }
