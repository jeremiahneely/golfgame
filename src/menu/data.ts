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
  tees: { id: string; name: string }[]; pins: { id: string; name: string }[];
  holes: HoleInfo[];
  /** Yards each golfer carries a clean drive and a 7 iron here. */
  carries: Record<string, number[]>;
  /** Outlines as x, y pairs in metres with north up. */
  map: Record<'fairway' | 'green' | 'sand' | 'water', number[][]>;
}
/** Yards carried at sea level. */
export interface GolferInfo { drive: number; iron: number }
export interface MenuData { courses: Record<string, CourseInfo>; golfers: Record<string, GolferInfo> }
