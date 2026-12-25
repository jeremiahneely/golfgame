/**
 * Writes src/menu/menu-data.json: what the menus show of each course before any of it is loaded. That is the scorecard
 * and how far each golfer hits it there. A light drawing of each layout goes in src/menu/maps/. Run `npm run assets:menu` after changing a
 * course, a golfer or the ball flight.
 */
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { Course } from '../src/course/course';
import { parseCourse } from '../src/course/data';
import { closedCurve } from '../src/course/shapes';
import { Caddie } from '../src/game/caddie';
import type { CourseInfo, GolferInfo, Maps, MenuData, Outlines } from '../src/menu/data';
import { PLAYERS } from '../src/physics/player';
import { CLUBS, SHOT_TYPES, judgeLie } from '../src/physics/shot';
import { YARD, airDensity, type Conditions } from '../src/physics/types';

type P = [number, number];
const tee = judgeLie('tee', 0, () => 0.5), iron = CLUBS.find((c) => c.id === '7i')!;
const still = (elevation: number): Conditions => ({ windX: 0, windZ: 0, stimp: 10, firmness: 0.5, airDensity: airDensity(elevation, 22) });
const yards = (m: number) => Math.round(m / YARD);

/** Drops points that lie within `slack` metres of the line through their neighbours. */
function thin(points: P[], slack: number): P[] {
  if (points.length < 3) return points;
  const [a, b] = [points[0], points[points.length - 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let far = 0, at = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i], d = l < 1e-6 ? Math.hypot(p[0] - a[0], p[1] - a[1]) : Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / l;
    if (d > far) { far = d; at = i; }
  }
  return far <= slack ? [a, b] : [...thin(points.slice(0, at + 1), slack).slice(0, -1), ...thin(points.slice(at), slack)];
}

function read(id: string): Course {
  const base = `public/assets/${id}`, bin = Buffer.from(readFileSync(`${base}.b64.txt`, 'utf8'), 'base64');
  return new Course(parseCourse(JSON.parse(readFileSync(`${base}.json`, 'utf8')), bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length) as ArrayBuffer));
}

function describe(course: Course): { info: CourseInfo; maps: Maps } {
  const d = course.data, id = d.id;
  const a = (d.heading * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  // North at the top of the page.
  const turn = (x: number, z: number): P => [Math.round(x * cos - z * sin), Math.round(x * sin + z * cos)];
  const shape = (outline: readonly (readonly [number, number])[], slack = 1): number[] => {
    const c = closedCurve(outline, 4), pts: P[] = []; for (let i = 0; i < c.length; i += 2) pts.push(turn(c[i], c[i + 1]));
    const half = pts.length >> 1; return [...thin(pts.slice(0, half + 1), slack).slice(0, -1), ...thin([...pts.slice(half), pts[0]], slack).slice(0, -1)].flat();
  };
  const fine = (o: readonly (readonly [number, number])[]) => o.flatMap(([x, z]) => [x * cos - z * sin, x * sin + z * cos].map((v) => Math.round(v * 10) / 10));
  // A club can have ground the round never visits, such as a short course. Only what lies along the holes is drawn.
  const legs = course.holes.flatMap((h) => { const l = [h.tees[0], ...d.holes[h.number - 1].line.map(([x, z]) => ({ x, z })), h.centre]; return l.slice(1).map((b, i) => [l[i], b] as const); });
  const near = (o: readonly (readonly [number, number])[]) => o.some(([x, z]) => legs.some(([a, b]) => {
    const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(a.x + dx * t - x, a.z + dz * t - z) < 45;
  }));
  const areas = course.areas.map((a) => {
    const range = d.practice.range, n = a.holes.length, wide = (h: (typeof a.holes)[number]) => { const x = h.outline.map((p) => p[0]), z = h.outline.map((p) => p[1]); return Math.max(Math.max(...x) - Math.min(...x), Math.max(...z) - Math.min(...z)); };
    if (a.kind === 'range') {
      const r = range!, far = yards(Math.hypot(r.toward[0] - r.tee[0], r.toward[1] - r.tee[1]));
      return { kind: a.kind, name: a.name, hint: `${Math.round(far / 5) * 5} yards, with ${n} ${r.targets.some((t) => t.green !== undefined) ? 'greens' : 'flags'} to aim at.`, at: turn(...(r.tee as P)), to: turn(...(r.toward as P)) };
    }
    const size = `${n > 1 ? `${n} greens, the larger` : 'A green'} ${Math.max(...a.holes.map((h) => yards(wide(h))))} yards long`;
    return { kind: a.kind, name: a.name, hint: `${size}, with ${n > 1 ? 'four holes each' : 'four holes'}.`, at: turn(a.holes[0].centre.x, a.holes[0].centre.z) };
  });
  const spots = course.areas.flatMap((a) => a.holes.flatMap((h) => [h.centre, h.tees[0]])), beside = (o: readonly (readonly [number, number])[]) => o.some(([x, z]) => spots.some((p) => Math.hypot(p.x - x, p.z - z) < 50));
  const outlines = (keep: typeof near): Outlines => ({
    fairway: d.fairways.filter((o) => keep(o.outline)).map((o) => shape(o.outline)), green: d.greens.filter((o) => keep(o.outline)).map((o) => shape(o.outline, 0.6)), sand: d.bunkers.filter((o) => keep(o.outline)).map((o) => shape(o.outline, 0.6)), water: d.water.filter((w) => keep(w.outline)).map((w) => shape(w.outline)),
  });
  const caddie = new Caddie(course, still(d.elevation));
  const info: CourseInfo = {
    id, signature: d.opening ?? 1, elevation: Math.round(d.elevation / 0.3048), credits: d.credits, at: [d.latitude, d.longitude],
    tees: course.holes[0].tees.map((t) => ({ id: t.id, name: t.name })),
    pins: course.holes[0].pins.map((p) => ({ id: p.id, name: p.name })),
    holes: course.holes.map((h) => ({
      number: h.number, par: h.par, index: h.index, name: h.name, yards: course.holes[0].tees.map((t) => yards(h.length(t.id))),
      line: [h.tees[0], ...d.holes[h.number - 1].line.map(([x, z]) => ({ x, z })), h.centre].flatMap((p) => turn(p.x, p.z)),
    })),
    carries: Object.fromEntries(PLAYERS.map((p) => { caddie.player = p; return [p.id, [CLUBS[0], iron].map((c) => yards(caddie.stockCarry(c, SHOT_TYPES[0], 1, tee)))]; })),
    practice: { areas },
  };
  return { info, maps: { course: outlines(near), practice: outlines(beside) } };
}

/** What a golfer carries at sea level. */
function golfer(course: Course, p: (typeof PLAYERS)[number]): GolferInfo {
  const c = new Caddie(course, still(0), p);
  return { drive: yards(c.stockCarry(CLUBS[0], SHOT_TYPES[0], 1, tee)), iron: yards(c.stockCarry(iron, SHOT_TYPES[0], 1, tee)) };
}

const ids = readdirSync('src/courses').filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
// A full build processes each large terrain separately; a course-only update
// preserves the previously generated records for unchanged courses.
const selected = process.env.MENU_COURSES?.split(',').filter(Boolean);
const data: MenuData = selected
  ? JSON.parse(readFileSync('src/menu/menu-data.json', 'utf8')) as MenuData
  : { courses: {}, golfers: {} };
if (!selected) { rmSync('src/menu/maps', { recursive: true, force: true }); const first = read(ids[0]); data.golfers = Object.fromEntries(PLAYERS.map((p) => [p.id, golfer(first, p)])); }
mkdirSync('src/menu/maps', { recursive: true });
for (const id of selected ?? ids) {
  if (!ids.includes(id)) throw new Error(`Unknown course ${id}`);
  const { info, maps } = describe(read(id)); data.courses[id] = info; writeFileSync(`src/menu/maps/${id}.json`, `${JSON.stringify(maps)}\n`);
}
writeFileSync('src/menu/menu-data.json', `${JSON.stringify(data)}\n`);
for (const c of Object.values(data.courses)) console.log(c.id, c.holes.length, 'holes', JSON.stringify(c).length, 'bytes', c.tees.map((t, i) => `${t.name} ${c.holes.reduce((n, h) => n + h.yards[i], 0)}`).join(', '));
