import type { StadiumData } from './coliseum';
import type { Point } from './shapes';

export interface Outline { outline: Point[]; hole?: string; colour?: string;
  /** A bunker with sloping banks on a course whose others are revetted. */
  soft?: boolean;
  /** How far a bunker's sand is stained orange, 0 to 1, where `look.clay` gives the stain. */
  clay?: number }

/** One hole of the course. `green` counts into `CourseData.greens`; tees run from the longest to the shortest. */
export interface HoleData {
  number: number; par: number;
  /** Difficulty rank from the scorecard: 1 is the hardest. */
  index: number;
  green: number; tees: Point[]; name?: string;
  /** The way the hole is meant to be played, between the tees and the green. */
  line: Point[];
  /** This hole's own part of a green it shares with another. */
  at?: Point;
  /** Colour of the cloth on this hole, as #rrggbb. */
  flag?: string;
}

/** `eaves` and `ridge` are heights above `base`. A flat roof stops at the eaves and has a parapet. */
export interface BuildingData {
  outline: Point[]; base: number; eaves: number; ridge: number; roof: 'flat' | 'hip'; kind: string;
  /** Colours as #rrggbb; left out, they are picked to suit the region. */
  wall?: string; roofColour?: string; trim?: string;
  /** Solid but not drawn, for shapes a course's own scenery draws. */
  hidden?: boolean;
}
/** A road, lawn or bridge carried over lower ground. The survey grid holds the ground underneath. */
export interface DeckData {
  line: Point[]; width: number;
  /** Height of the top at each point of the line, and how thick it is. */
  top: number[]; thick: number;
  kind: 'road' | 'grass' | 'cart' | 'wood' | 'stone';
  /** Height of a railing or parapet along both sides. */
  rail?: number;
  /** A tunnel through earth or masonry. Without it the space below is open, as under a bridge. */
  passage?: { line: [Point, Point]; width: number };
  hidden?: boolean;
}
/** Turn in radians, which sides slope down to an eave (bits 1, 2, 4 and 8 for the least and greatest across and along), the four edges of the roof, the height of its eave above `base`, and its pitch. */
export type HomeBlock = [number, number, number, number, number, number, number, number];
/** A house whose roof was fitted to the survey: blocks with hipped, gabled, lean-to or flat tops that run into each other. `src/render/homes.ts` draws it. */
export interface HomeData {
  base: number; blocks: HomeBlock[]; wall: string; roof: string; trim: string; kind?: 'shed' | 'clubhouse';
  /** A point on the wall that has each: garage doors, the front door, and glass doors to the garden. */
  garage?: Point[]; door?: Point; glass?: Point[];
  /** Roofs on posts over a patio, and a grill at x, z, facing `turn` radians round from +z toward +x. */
  cover?: HomeBlock[]; grill?: [number, number, number];
}
/** One mini golf hole. Heights are in the frame, distances run from the tee straight toward the cup. */
export interface MiniHoleData {
  par: number; name?: string;
  /** Edge of the carpet, with square corners kept square. */
  outline: Point[]; tee: Point; cup: Point; line: Point[];
  /** Height of the carpet at the tee and at the cup, and what a mound or ramp adds: (metres along, metres up). */
  level: [number, number]; rise: [number, number][];
  /** `turn` is in degrees counter-clockwise from above. */
  rocks: { at: Point; size: [number, number]; turn: number; height: number }[];
  /** Something to putt through: `gap` is the width of the way through it. */
  house?: { at: Point; size: [number, number]; turn: number; gap: number; eaves: number; ridge: number; kind: 'house' | 'arch' };
  post?: Point;
}
/** `concrete` is one outline with the holes in it, told apart by counting edges. */
export interface MiniData { concrete: Point[][]; holes: MiniHoleData[] }
/** Where a round is warmed up for. Every course has at least a putting green. */
export interface PracticeData {
  /** Balls are hit from `tee`, the middle of a line `width` metres long, toward `toward`. `green` counts into `CourseData.greens` where a flag has one. */
  range?: { tee: Point; toward: Point; width: number; targets: { x: number; z: number; green?: number }[] };
  /** Greens to putt on and to chip to, counted into `CourseData.greens`. One green can be both. */
  putting?: number[]; chipping?: number[];
}
/** A public road with traffic on it, found by tools/roads.py. */
export interface RoadData {
  name: string;
  /** Its middle, and half its width. */
  line: Point[]; half: number;
  /** Metres a second, and seconds between vehicles in one lane. */
  speed: number; gap: number;
  /** Middles of the lanes, in metres to the right of the line. Those on its left run against it, unless the road is `single`: one way, along the line. */
  lanes: number[]; single?: boolean;
  /** True where people drive on the left. */
  left?: boolean;
  /** True where tractor-trailers use it. */
  big?: boolean;
  /** True where the course's own rules make it part of the course, so that a ball on it gets no free drop. */
  whole?: boolean;
  /** Stands on a level bed of its own, drawn by the course's scenery, with concrete walls this far to the right of its middle. */
  raised?: boolean; walls?: number[];
}
export interface PathData { line: Point[]; width: number; kind: 'cart' | 'dirt' | 'road' }
/** What a region looks like. Everything left out is New Mexico. */
export interface Look {
  /** True where the course is played after dark under its own floodlights, `CourseData.lights`. */
  night?: boolean;
  /** Set where the lights are hired towers that the course's own scenery draws, not poles: their strength beside an ordinary park floodlight's, and the share of it they spill behind them. */
  towers?: [number, number];
  /** What grows in the sand: the high desert's brush when left out. `bluestem` is a parkland course kept in stripes, whose fescue turns to russet bluestem where it is tallest. `wiregrass` is the Carolina sandhills: pale sand, wiregrass and pine straw between dry-edged fairways. */
  plants?: 'sonoran' | 'wiregrass' | 'bluestem';
  /** `links` and `dunes` both roll like a links; `dunes` has American coastal dunes, marram and forest in place of Fife. */
  region?: 'desert' | 'woods' | 'prairie' | 'links' | 'dunes';
  /** Where the water's edge runs on an open beach, as x and z of two points with the sea on the left going from one to the other: rows of breakers roll in to it. */
  surf?: [number, number, number, number];
  /** Sand in the bunkers, as #rrggbb. */
  sand?: string;
  /** False where the banks and far corners stay green. */
  native?: boolean;
  reeds?: boolean; birds?: boolean;
  /** True where fairway fades into rough over some metres, as on a modest municipal course, not at a mown line. Only for looks. */
  softEdge?: boolean;
  /** Colours of the cloth and the stick in the hole, as #rrggbb. */
  flag?: string; stick?: string;
  /** True where the cloth is checkered in white. */
  checks?: boolean;
  /** Colours of the cloth for a front, middle and back pin, where the club tells them apart that way. */
  flags?: [string, string, string];
  /** True for a shaded creek, dark and hardly rippled. */
  stillWater?: boolean;
  /** True where the land just past the surveyed ground is dry too, not more golf course. */
  bareEdge?: boolean;
  /** True where oak woods cover the hills: forest to the horizon, and fallen leaves and bare rock in the names of lies. `pine` keeps the pine straw. */
  forest?: boolean | 'pine';
  /** Autumn is early October: cottonwoods and other broadleaf trees turning gold, flowering chamisa, and gold along the Rio Grande. */
  season?: 'autumn';
  /**
   * True during the Albuquerque International Balloon Fiesta, early in October: a clear mid-morning sky, and hot air balloons where they fly from Balloon Fiesta Park.
   * `ascent` is on the launch field itself, just after sunrise, with the mass ascension going up all round (src/course/ascent.ts).
   */
  balloons?: boolean | 'ascent';
  /** True on the high side of the desert: brown soil, juniper and pinon thick on the hills, and dark forest up the mountains. */
  pinon?: boolean;
  /** Species ids for trees beyond the surveyed ground. */
  farTrees?: string[];
  /** True where the long grass is golden fescue, with woods, shore and town out to the horizon. */
  fescue?: boolean;
  /** Multiplies the colour of the grass, where a course is greener or browner than its region: mown turf, and everything left long. */
  tint?: { mown?: [number, number, number]; rough?: [number, number, number] };
  /** Multiplies the colour of the needles, where the woods are darker than the tree models are. */
  leaf?: [number, number, number];
  /** How well kept the course looks, from 1 (thin, weedy, bare in places) to 5 (tournament condition, and the value when left out). Looks only: the ball plays the same. */
  stars?: number;
  /** True on heathland, where purple-brown heather grows in drifts through the rough. */
  heather?: boolean;
  /** True on the coast of County Down: green fields, white houses, and heather moor on the mountains above. */
  moor?: boolean;
  /** Wooded country with gorse beside its holes, where the survey found shrubs. */
  gorse?: boolean;
  /** What iron-stained clay does to the colour of `sand` where it is strongest, as multipliers. Each bunker's `clay` says how much of it that one has; its steep faces have more. */
  clay?: [number, number, number];
  /** True where the exposed rock is black volcanic basalt. */
  basalt?: boolean;
  /** True where bunkers have upright faces of stacked turf. */
  revetted?: boolean;
  /** Parts of a links whose turf is ordinary parkland, mown in stripes and slower underfoot, on a course made up of holes from both. */
  lawns?: Point[][];
  /** True on a rocky ocean coast: bare ground is beach where `beach` says so and rock elsewhere, and surf breaks along it. */
  shore?: boolean;
  /** Exposed glacial bedrock and tight boulder fields, rather than turf-draped sedimentary cliff brows. */
  bareCoast?: boolean;
}

/** A course as written by tools/fetch_course.py, in metres in one frame that every hole shares. */
export interface CourseData {
  id: string; name: string; place: string;
  /** The hole the menus offer first when playing only one; the 1st when left out. */
  opening?: number;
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
  /** Height of high water, on a course beside the sea. */
  sea?: number;
  /** What each spot of the horizon is, ring by ring: 0 grass, 1 beach, 2 wood, 3 farmland, 4 town. */
  lie?: string;
  /** Coarse map of how green the ground is, 0 bare to 255 watered turf. */
  cover: { x: number; z: number; nx: number; nz: number; cell: number };
  /** Height of tall prairie grass, in steps of `scale` metres; only where a course has any. */
  prairie?: { x: number; z: number; nx: number; nz: number; cell: number; scale: number };
  greens: Outline[]; fairways: Outline[]; bunkers: Outline[]; tees: Outline[];
  practice: PracticeData;
  mini?: MiniData;
  /** Stands round a hole that are there all year. */
  stadium?: StadiumData;
  /** Ponds, and on a coast the open sea, which has no mesh or bed of its own here. `walled` ponds have upright timber for banks, drawn by src/render/bulkhead.ts. */
  water: { outline: Point[]; level: number; walled?: boolean; sea?: boolean }[];
  /** The arroyo: sand and brush, with water only after a storm. */
  washes: Point[][];
  /** Pine needles, and extra bare ground, as outlines. */
  straw: Point[][]; waste: Point[][];
  /** On a rocky coast, the parts of the bare ground that are sand. */
  beach?: Point[][];
  /** Dry, grassed hazards (not sand); only named outlines, never the greens. */
  dryRough?: Point[][];
  /** Public roads, and the land off the course that is open all the same: those roads and the strips beside them. */
  roads?: RoadData[]; verge?: Point[][];
  paths: PathData[]; buildings: BuildingData[]; decks: DeckData[];
  /** Walls of stacked railway sleepers at the water's edge: x, z and height of the top along each. */
  sleepers?: [number, number, number][][];
  /** Beside a residential course: its houses, garden fences as x, z, x, z and height (low ones are post and rail, the rest boards), swimming pools, and concrete too broad to be a path. */
  homes?: HomeData[]; fences?: [number, number, number, number, number][]; pools?: Outline[]; paving?: Point[][];
  /** Names of the sets of tees, longest first. */
  teeNames?: string[];
  /** Lists of tree species ids; the last number of each tree picks a list. */
  species?: string[][];
  /** Tree model files to load, without extension. */
  treeSets?: string[];
  look?: Look;
  /** Floodlight poles: x, z, height of the lamps, and the x and z they are aimed at. Lit when `look.night`. */
  lights?: [number, number, number, number, number][];
  /** Green speed on an ordinary day, in feet on the stimpmeter. */
  stimp?: number;
  /** x, z, height, crown radius, which list in `species`. */
  /** x, z, height, crown radius, species list, and for a tree that leans the direction it leans in, in radians from +x toward -z. */
  trees: [number, number, number, number, number, number?][];
  /** Desert shrubs seen from the air: x, z, radius. */
  shrubs?: [number, number, number][];
  /** x, z, base, length, width, angle, height. */
  town: [number, number, number, number, number, number, number][];
  credits: string;
}
export interface CourseAsset { data: CourseData; heights: Int16Array; horizon: Int16Array; cover: Uint8Array; prairie?: Uint8Array }

export function parseCourse(data: CourseData, bin: ArrayBuffer): CourseAsset {
  const n = data.grid.nx * data.grid.nz, m = data.horizon.rings * data.horizon.spokes;
  const at = (n + m) * 2, k = data.cover.nx * data.cover.nz, p = data.prairie;
  return { data, heights: new Int16Array(bin, 0, n), horizon: new Int16Array(bin, n * 2, m), cover: new Uint8Array(bin, at, k), prairie: p && new Uint8Array(bin, at + k, p.nx * p.nz) };
}

export interface Pin { id: string; name: string; x: number; z: number; note: string;
  /** A cup with no flagstick in it. */
  bare?: boolean;
  /** Which third of the green it is in, from the front, for the colour of its flag. */
  third?: 0 | 1 | 2;
  /** How hard it is to get close to, for ranking a green's pins against each other. */
  hard?: number }
export interface Tee { id: string; name: string; x: number; z: number }
