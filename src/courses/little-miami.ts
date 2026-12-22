import { Group, type Object3D } from 'three';
import type { Course } from '../course/course';
import { BALL_RADIUS } from '../physics/types';
import { Kit } from './kit';

const TIMBER = 0x7a5f45, STEEL = 0x5b6560, SHEET = 0x4f6a5a, UNDER = 0xcfc8b8, MAT = 0x2e5a3c, RUBBER = 0x24262a, BUCKET = 0x2c4a36;
/** The survey's cross-section of the range roof: metres in front of its middle, and metres over the ground. */
const FRONT = { out: 3.75, up: 3.75 }, RIDGE = { out: 0.75, up: 5.2 }, BACK = { out: -3.75, up: 3.0 };
/** Middle to middle of the hitting bays. */
const BAY = 3.2;

export function build(course: Course): Object3D {
  const group = new Group(), kit = new Kit(); coveredRange(kit, course); fence(kit, course); group.add(kit.build()); return group;
}

/** The long curved roof over the hitting bays, open toward the range. Its deck in the course file stops balls and shades nothing itself. */
function coveredRange(kit: Kit, course: Course): void {
  const deck = course.data.decks.find((d) => d.hidden)!, l = deck.line, floor = deck.top[0] - RIDGE.up;
  // The outline of the roof at each corner, square to the way the building bends there.
  const corner = l.map((p, i) => {
    const a = l[Math.max(0, i - 1)], b = l[Math.min(l.length - 1, i + 1)], n = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return (q: { out: number; up: number }, lift = 0) => [p[0] + ((b[1] - a[1]) / n) * q.out, floor + q.up + lift, p[1] - ((b[0] - a[0]) / n) * q.out];
  });
  for (let i = 1; i < l.length; i++) {
    const [a, b] = [corner[i - 1], corner[i]];
    kit.at(0, 0, 0, 0).faces([[b(FRONT), a(FRONT), a(RIDGE), b(RIDGE)].reverse(), [a(BACK), b(BACK), b(RIDGE), a(RIDGE)].reverse()], SHEET);
    kit.faces([[b(FRONT, -0.12), a(FRONT, -0.12), a(RIDGE, -0.12), b(RIDGE, -0.12)], [a(BACK, -0.12), b(BACK, -0.12), b(RIDGE, -0.12), a(RIDGE, -0.12)]], UNDER);
    kit.faces([[a(FRONT, -0.26), b(FRONT, -0.26), b(FRONT, 0.02), a(FRONT, 0.02)].reverse(), [b(BACK, -0.26), a(BACK, -0.26), a(BACK, 0.02), b(BACK, 0.02)].reverse()], TIMBER);
    const ax = l[i - 1][0], az = l[i - 1][1], ex = l[i][0] - ax, ez = l[i][1] - az, long = Math.hypot(ex, ez), n = Math.max(1, Math.round(long / BAY)), turn = Math.atan2(-ez, ex);
    // Across each stretch: x runs along the bays and -z out to the range.
    for (let k = 0; k <= n; k++) {
      const t = k / n; kit.at(ax + ex * t, floor, az + ez * t, turn);
      if (k < n || i === l.length - 1) kit.pole(0, -3.35, -0.2, 3.66, 0.055, STEEL, 8).pole(0, 3.35, -0.2, 3.05, 0.055, STEEL, 8).box(-0.04, 0.04, 2.98, 3.1, -3.4, 3.4, TIMBER);
      if (k < n && k > 0) kit.box(-0.025, 0.025, 0.05, 0.95, -2.6, -0.9, UNDER);
    }
    kit.at(ax + ex / 2, floor, az + ez / 2, turn).box(-long / 2, long / 2, -0.2, 2.98, 3.4, 3.5, UNDER);
    kit.box(-long / 2 - 0.2, long / 2 + 0.2, -0.3, 0.012, -3.3, 3.4, 0x9b968b);
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n; kit.at(ax + ex * t, floor, az + ez * t, turn);
      kit.box(-0.75, 0.75, 0, 0.035, -2.9, -1.4, MAT).box(-0.75, 0.75, 0, 0.03, -1.4, -1.3, RUBBER).pole(1.05, -2.4, 0, 0.3, 0.11, BUCKET, 12, 0.14).box(-0.9, 0.9, 0.4, 0.46, 2.5, 2.9, TIMBER).box(-0.8, -0.72, 0, 0.4, 2.55, 2.85, TIMBER).box(0.72, 0.8, 0, 0.4, 2.55, 2.85, TIMBER);
      // A radiant heater hangs over each bay: the range is heated in winter.
      kit.box(-0.6, 0.6, 3.25, 3.33, -2.2, -2.02, STEEL).box(-0.55, 0.55, 3.22, 3.25, -2.18, -2.04, 0xd98a4a).box(-0.02, 0.02, 3.33, 4.1, -2.13, -2.09, STEEL);
      for (let b = 0; b < 4; b++) kit.pole(1.05 + Math.cos(b * 1.7) * 0.05, -2.4 + Math.sin(b * 1.7) * 0.05, 0.28, 0.28 + BALL_RADIUS * 2, BALL_RADIUS, 0xf2f1ea, 7);
    }
  }
}

/** The fence the survey shows down the east side of the mini golf. */
function fence(kit: Kit, course: Course): void {
  const m = course.mini; if (!m) return;
  // Beside the 7th to the 11th, which run down that side.
  const [a, b] = [m.lanes[6].data.tee, m.lanes[9].data.cup], l = Math.hypot(b[0] - a[0], b[1] - a[1]), fx = (b[0] - a[0]) / l, fz = (b[1] - a[1]) / l, off = 3.55, n = 17, from = 4;
  const at = (s: number) => { const x = a[0] + fx * s - fz * off, z = a[1] + fz * s + fx * off; return { x, z, y: course.height(x, z) }; };
  for (let i = 0; i <= n; i++) {
    const s = from + (i * (l + 6 - from)) / n, p = at(s); kit.at(p.x, p.y, p.z, 0).pole(0, 0, -0.3, 1.1, 0.05, TIMBER, 6);
    if (i === n) break;
    const q = at(s + (l + 6 - from) / n), long = Math.hypot(q.x - p.x, q.z - p.z), turn = Math.atan2(p.z - q.z, q.x - p.x), y = (p.y + q.y) / 2;
    kit.at((p.x + q.x) / 2, y, (p.z + q.z) / 2, turn); for (const h of [0.35, 0.68, 1.0]) kit.box(-long / 2, long / 2, h - 0.05, h + 0.05, -0.018, 0.018, TIMBER);
  }
}
