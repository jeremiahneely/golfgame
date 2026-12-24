import { Color, ShapeUtils, Vector2 } from 'three';
import type { Course } from '../course/course';
import type { HomeData, Outline } from '../course/data';
import { BACK, Block, EAVES, FRONT, Home, LEFT, RIGHT, stretches } from '../course/homes';
import type { Point } from '../course/shapes';
import { BRICK, BRICK_DOOR, clip, FENCE, GARAGE, GLASS, GRAVEL, PLAIN, POOL, SHINGLE, SIDING, unit, type Faces, type P3 } from './faces';

const FASCIA = 0.2;
/** Chance from 0 to 1 that belongs to a spot, so that a house looks the same every time. */
const chance = (x: number, z: number): number => { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); };

/** A house from its surveyed roof: every block is a solid of its own, and where two meet the higher one hides the other, as the real roofs do. */
export function raiseHome(f: Faces, course: Course, h: HomeData): void {
  const home = new Home(h), wall = new Color(h.wall), roof = new Color(h.roof), trim = new Color(h.trim), shed = h.kind === 'shed', first = home.blocks[0];
  const gable = shed || chance(first.u0, first.v0) < 0.55 ? { color: trim, style: SIDING } : { color: wall, style: BRICK };
  let low = h.base; for (const b of home.blocks) for (const [u, v] of b.walls()) { const [x, z] = b.out(u, v); low = Math.min(low, course.height(x, z)); }
  const floor = low - 0.35, on = (b: Block, u: number, v: number, y: number): P3 => { const [x, z] = b.out(u, v); return [x, y, z]; };
  const features: [Point, number][] = [...(h.garage ?? []).map((p): [Point, number] => [p, GARAGE]), ...(h.door ? [[h.door, BRICK_DOOR] as [Point, number]] : []), ...(h.glass ?? []).map((p): [Point, number] => [p, GLASS])];

  for (const b of home.cover) raiseCover(f, course, h, b);
  if (h.grill) standGrill(f, course, h.grill);
  for (const s of stretches(home)) {
    const b = s.block, top = h.base + b.eave + b.pitch * EAVES, tall = top - h.base;
    let style = shed ? PLAIN : BRICK;
    for (const [p, kind] of features) {
      const u = b.u(p[0], p[1]), v = b.v(p[0], p[1]), along = ((u - s.a[0]) * (s.b[0] - s.a[0]) + (v - s.a[1]) * (s.b[1] - s.a[1])) / s.long, off = (u - s.a[0]) * s.n[0] + (v - s.a[1]) * s.n[1];
      if (Math.abs(off) < 0.3 && along > 0.2 && along < s.long - 0.2) { style = kind; break; }
    }
    f.quad(on(b, ...s.b, floor), on(b, ...s.a, floor), on(b, ...s.a, top), on(b, ...s.b, top), wall, style, s.long, tall, floor - h.base);
  }
  for (const b of home.blocks) {
    const corners: [number, number][] = [[b.u0, b.v0], [b.u1, b.v0], [b.u1, b.v1], [b.u0, b.v1]], y = (p: readonly [number, number]) => h.base + b.roof(p[0], p[1]);
    const sides = [LEFT, RIGHT, FRONT, BACK].filter((s) => b.sides & s), far = (s: number, p: readonly [number, number]) => (s === LEFT ? p[0] - b.u0 : s === RIGHT ? b.u1 - p[0] : s === FRONT ? p[1] - b.v0 : b.v1 - p[1]);
    if (!sides.length) { for (const t of [[0, 1, 2], [0, 2, 3]]) f.tri(...(t.map((i) => on(b, ...corners[i], y(corners[i]))) as [P3, P3, P3]), [0, 1, 0], roof, GRAVEL, t.map((i): [number, number] => [...corners[i]])); }
    // Each side that slopes covers the part of the plan that lies nearer to it than to any other.
    for (const s of sides) {
      let part: Point[] = corners.map((c): Point => [c[0], c[1]]); for (const o of sides) if (o !== s && part.length) part = clip(part, (q) => far(o, q) - far(s, q));
      const [du, dv] = s === LEFT ? [-1, 0] : s === RIGHT ? [1, 0] : s === FRONT ? [0, -1] : [0, 1], [nx, nz] = b.out(du, dv), n = unit([nx * b.pitch, 1, nz * b.pitch]), run = Math.hypot(1, b.pitch), uv = (q: Point): [number, number] => [du ? q[1] : q[0], far(s, q) * run];
      for (let m = 1; m + 1 < part.length; m++) { const t = [part[0], part[m], part[m + 1]]; f.tri(...(t.map((q) => on(b, q[0], q[1], y(q))) as [P3, P3, P3]), n, roof, SHINGLE, t.map(uv)); }
    }
    // Round the edge of the roof: a board under an eave, a sloping one up a gable, and the wall that fills the gable.
    corners.forEach((c, i) => {
      const e = corners[(i + 1) % 4], long = Math.hypot(e[0] - c[0], e[1] - c[1]), axis = c[0] === e[0] ? 1 : 0, stops = new Set([0, 1]);
      if (sides.length) for (const p of [0.5, ...sides.map((s) => (axis ? (s === LEFT || s === RIGHT ? b.u1 - b.u0 : 0) : (s === FRONT || s === BACK ? b.v1 - b.v0 : 0)) / long).flatMap((k) => [k, 1 - k])]) if (p > 0.001 && p < 0.999) stops.add(p);
      const at = (k: number): [number, number] => [c[0] + (e[0] - c[0]) * k, c[1] + (e[1] - c[1]) * k];
      let list = [...stops].sort((p, q) => p - q); list = list.filter((k, j) => j === 0 || j === list.length - 1 || Math.abs(y(at(k)) - (y(at(list[j - 1])) + ((y(at(list[j + 1])) - y(at(list[j - 1]))) * (k - list[j - 1])) / (list[j + 1] - list[j - 1]))) > 0.01);
      for (let j = 1; j < list.length; j++) { const p = at(list[j - 1]), q = at(list[j]); f.quad(on(b, ...q, y(q) - FASCIA), on(b, ...p, y(p) - FASCIA), on(b, ...p, y(p)), on(b, ...q, y(q)), trim); }
      const flat = list.length === 2 && Math.abs(y(c) - y(e)) < 0.01, w = b.solid ? b.walls() : null; if (!w) return;
      if (flat && b.roof((c[0] + e[0]) / 2, (c[1] + e[1]) / 2) < b.eave + 0.02) { f.quad(on(b, ...c, y(c) - FASCIA), on(b, ...e, y(e) - FASCIA), on(b, ...w[(i + 1) % 4], y(e) - FASCIA), on(b, ...w[i], y(c) - FASCIA), trim); return; }
      const p = w[i], q = w[(i + 1) % 4], span = Math.hypot(q[0] - p[0], q[1] - p[1]), foot = b.eave + b.pitch * EAVES, line: [number, number][] = [[span, foot], [0, foot]];
      for (const k of [0, ...list.slice(1, -1).map((k) => (k * long - EAVES) / span), 1]) if (k >= 0 && k <= 1) line.push([k * span, Math.max(foot, b.roof(p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k) - 0.03)]);
      const spot = ([a, t]: [number, number]): P3 => on(b, p[0] + ((q[0] - p[0]) * a) / span, p[1] + ((q[1] - p[1]) * a) / span, h.base + t), [nx, nz] = b.out(axis ? (c[0] === b.u0 ? -1 : 1) : 0, axis ? 0 : (c[1] === b.v0 ? -1 : 1));
      for (let m = 1; m + 1 < line.length; m++) { const t = [line[0], line[m], line[m + 1]]; if (Math.max(...t.map((v) => v[1])) - foot > 0.05) f.tri(...(t.map(spot) as [P3, P3, P3]), [nx, 0, nz], gable.color, gable.style, t.map((v): [number, number] => [v[0], v[1]]), span, foot); }
    });
  }
}

/** A roof over a patio: boards on posts, open at the sides, with a beam along the edge the posts hold up. */
function raiseCover(f: Faces, course: Course, h: HomeData, b: Block): void {
  const roof = new Color(h.roof), trim = new Color(h.trim), y = (u: number, v: number) => h.base + b.roof(u, v), at = (u: number, v: number, up: number): P3 => { const [x, z] = b.out(u, v); return [x, up, z]; }, n = unit([b.out(0, -1)[0] * b.pitch, 1, b.out(0, -1)[1] * b.pitch]), thick = 0.16;
  const c: [number, number][] = [[b.u0, b.v0], [b.u1, b.v0], [b.u1, b.v1], [b.u0, b.v1]], top = c.map(([u, v]) => at(u, v, y(u, v))), low = c.map(([u, v]) => at(u, v, y(u, v) - thick)), run = Math.hypot(1, b.pitch);
  for (const t of [[0, 1, 2], [0, 2, 3]]) { f.tri(...(t.map((i) => top[i]) as [P3, P3, P3]), n, roof, SHINGLE, t.map((i): [number, number] => [c[i][0], (c[i][1] - b.v0) * run])); f.tri(...(t.map((i) => low[i]) as [P3, P3, P3]), [-n[0], -n[1], -n[2]], trim, PLAIN, t.map((i): [number, number] => [...c[i]])); }
  c.forEach((_, i) => { const j = (i + 1) % 4; f.quad(low[j], low[i], top[i], top[j], trim); });
  // Brick to the waist and a white post above, as on the houses round here.
  const box = (u: number, v: number, half: number, from: number, to: number, colour: Color, style = PLAIN) => { const q: [number, number][] = [[u - half, v - half], [u + half, v - half], [u + half, v + half], [u - half, v + half]]; q.forEach((p, i) => { const e = q[(i + 1) % 4]; f.quad(at(...e, from), at(...p, from), at(...p, to), at(...e, to), colour, style, half * 2, to - from, 0); }); };
  for (const k of [0, 0.5, 1]) { const u = b.u0 + 0.3 + (b.u1 - b.u0 - 0.6) * k, v = b.v0 + 0.3, [x, z] = b.out(u, v), foot = course.height(x, z) - 0.1, head = y(u, v) - thick - 0.2; box(u, v, 0.11, foot, head, trim); box(u, v, 0.2, foot, foot + 1, new Color(h.wall)); const cap = foot + 1; f.quad(at(u - 0.23, v - 0.23, cap), at(u - 0.23, v + 0.23, cap), at(u + 0.23, v + 0.23, cap), at(u + 0.23, v - 0.23, cap), trim); }
  const v = b.v0 + 0.3, up = y(b.u0, v) - thick, side = (off: number, a: number, e: number) => f.quad(at(e, v + off, up - 0.22), at(a, v + off, up - 0.22), at(a, v + off, up), at(e, v + off, up), trim); side(-0.08, b.u0 + 0.1, b.u1 - 0.1); side(0.08, b.u1 - 0.1, b.u0 + 0.1);
}
const STEEL = new Color('#b4b9bd'), DARK = new Color('#24272a'), KNOB = new Color('#0c0d0e');
/** A gas grill on its cart, lid down, facing the way `turn` points. */
function standGrill(f: Faces, course: Course, [x, z, turn]: readonly [number, number, number]): void {
  const s = Math.sin(turn), c = Math.cos(turn), g = course.height(x, z) + 0.03, at = (a: number, up: number, o: number): P3 => [x + a * c + o * s, g + up, z - a * s + o * c];
  const box = (a0: number, a1: number, y0: number, y1: number, o0: number, o1: number, colour: Color) => {
    f.quad(at(a0, y0, o1), at(a1, y0, o1), at(a1, y1, o1), at(a0, y1, o1), colour); f.quad(at(a1, y0, o0), at(a0, y0, o0), at(a0, y1, o0), at(a1, y1, o0), colour); f.quad(at(a1, y0, o1), at(a1, y0, o0), at(a1, y1, o0), at(a1, y1, o1), colour); f.quad(at(a0, y0, o0), at(a0, y0, o1), at(a0, y1, o1), at(a0, y1, o0), colour); f.quad(at(a0, y1, o1), at(a1, y1, o1), at(a1, y1, o0), at(a0, y1, o0), colour);
  };
  box(-0.4, 0.4, 0.1, 0.72, -0.27, 0.27, DARK); box(-0.38, -0.02, 0.15, 0.68, 0.27, 0.285, STEEL); box(0.02, 0.38, 0.15, 0.68, 0.27, 0.285, STEEL); box(-0.43, 0.43, 0.72, 0.9, -0.29, 0.31, STEEL); box(-0.85, -0.43, 0.83, 0.87, -0.25, 0.27, STEEL); box(0.43, 0.85, 0.83, 0.87, -0.25, 0.27, STEEL);
  for (const a of [-0.3, -0.1, 0.1, 0.3]) box(a - 0.028, a + 0.028, 0.78, 0.836, 0.31, 0.345, KNOB); for (const [a, o] of [[-0.34, -0.2], [0.34, -0.2], [-0.34, 0.2], [0.34, 0.2]]) box(a - 0.03, a + 0.03, 0, 0.1, o - 0.04, o + 0.04, KNOB);
  // The lid, rolled back over the fire in five flats, with a bar to lift it by.
  const n = 6, arc = (i: number): [number, number] => { const t = (i / n) * Math.PI; return [0.9 + 0.33 * Math.sin(t), 0.28 * Math.cos(t)]; };
  for (let i = 0; i < n; i++) { const [y0, o0] = arc(i), [y1, o1] = arc(i + 1); f.quad(at(-0.4, y0, o0), at(0.4, y0, o0), at(0.4, y1, o1), at(-0.4, y1, o1), STEEL); for (const e of [-0.4, 0.4]) { const l = at(e, 0.9, 0), p = at(e, y0, o0), q = at(e, y1, o1); f.tri(...(e < 0 ? [l, p, q] : [l, q, p]) as [P3, P3, P3], [e < 0 ? -c : c, 0, e < 0 ? s : -s], DARK, PLAIN, [[0, 0], [0, 1], [1, 1]]); } }
  box(-0.3, 0.3, 1.02, 1.05, 0.29, 0.33, KNOB);
}

const BOARDS = ['#8d7a66', '#9b8468', '#7f7468', '#a08a70', '#8a8279', '#93775a'].map((c) => new Color(c));
const RAILS = ['#6f5f4e', '#7d6c58', '#645a50'].map((c) => new Color(c)), OPEN = 1.55;
/** A garden fence that follows the ground: three open rails where the survey found a low one, as along most of the holes, or else boards. One face thick, because nobody can tell from either side. */
export function raiseFence(f: Faces, course: Course, [ax, az, bx, bz, tall]: readonly [number, number, number, number, number]): void {
  const long = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(long / 6)), color = BOARDS[(chance(ax, bz) * BOARDS.length) | 0], y = (k: number) => course.height(ax + (bx - ax) * k, az + (bz - az) * k);
  if (tall < OPEN) {
    const wood = RAILS[(chance(ax, bz) * RAILS.length) | 0], posts = Math.max(1, Math.round(long / 2.4)), at = (k: number, h: number, off = 0): P3 => [ax + (bx - ax) * k + ((az - bz) / long) * off, y(k) + h, az + (bz - az) * k + ((bx - ax) / long) * off], half = 0.055 / long;
    for (let i = 0; i <= posts; i++) {
      const k = i / posts, foot = -0.2, head = tall + 0.05;
      f.quad(at(k - half, foot), at(k + half, foot), at(k + half, head), at(k - half, head), wood); f.quad(at(k, foot, -0.055), at(k, foot, 0.055), at(k, head, 0.055), at(k, head, -0.055), wood);
      if (i < posts) for (const h of [0.3, 0.63, 0.96]) { const e = (i + 1) / posts, low = tall * h - 0.07, high = tall * h + 0.07; f.quad(at(k, low), at(e, low), at(e, high), at(k, high), wood); }
    }
    return;
  }
  for (let i = 0; i < n; i++) {
    const a = i / n, b = (i + 1) / n, ya = y(a), yb = y(b), at = (k: number, h: number): P3 => [ax + (bx - ax) * k, h, az + (bz - az) * k];
    f.quad(at(a, ya - 0.12), at(b, yb - 0.12), at(b, yb + tall), at(a, ya + tall), color, FENCE, long, tall, -0.12);
  }
}

const SLEEPERS = ['#4b423a', '#5a5047', '#3f3832', '#6a5f53', '#544940'].map((c) => new Color(c)), COURSE_TALL = 0.2;
/** A wall of old railway sleepers, laid like bricks, that holds a green above the water. */
export function raiseSleepers(f: Faces, course: Course, line: readonly [number, number, number][]): void {
  const wet = course.fields.water, [p, q] = [line[line.length >> 1], line[(line.length >> 1) + 1]], l = Math.hypot(q[0] - p[0], q[1] - p[1]), nx = -(q[1] - p[1]) / l, nz = (q[0] - p[0]) / l;
  const side = wet.bilinear(p[0] + nx * 2, p[1] + nz * 2) > wet.bilinear(p[0] - nx * 2, p[1] - nz * 2) ? 1 : -1, foot = Math.min(...line.map(([x, z]) => course.height(x + nx * side * 2, z + nz * side * 2))) - 0.2, lap = 2;
  const out = (i: number, d: number, h: number): P3 => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], s = Math.hypot(b[0] - a[0], b[1] - a[1]) / side; return [line[i][0] - ((b[1] - a[1]) / s) * d, h, line[i][1] + ((b[0] - a[0]) / s) * d]; };
  for (let row = 0; row < 24; row++) for (let i = row % 2 ? 1 - lap : 0; i < line.length - 1; i += lap) {
    const a = Math.max(0, i), b = Math.min(line.length - 1, i + lap), base = foot + row * COURSE_TALL, top = Math.min(line[a][2], line[b][2]) + 0.04; if (a >= b || base > top - 0.05) continue;
    const r = chance(line[a][0] + row, line[a][1] - row * 3.7), wood = SLEEPERS[(r * SLEEPERS.length) | 0], face = 0.75 + r * 0.05, head = base + COURSE_TALL - 0.015;
    f.quad(out(a, face, base), out(b, face, base), out(b, face, head), out(a, face, head), wood); f.quad(out(a, face, head), out(b, face, head), out(b, -0.5, head), out(a, -0.5, head), wood);
  }
}

const COPING = new Color('#cfc6b4');
/** A swimming pool: water a hand below a pale stone edge. */
export function sinkPool(f: Faces, course: Course, { outline, colour }: Outline): void {
  const n = outline.length, cx = outline.reduce((s, p) => s + p[0], 0) / n, cz = outline.reduce((s, p) => s + p[1], 0) / n, water = new Color(colour ?? '#59b3c9').lerp(new Color('#4fb6d0'), 0.45);
  const rim = outline.map(([x, z]): Point => { const l = Math.hypot(x - cx, z - cz) || 1; return [x + ((x - cx) / l) * 0.4, z + ((z - cz) / l) * 0.4]; });
  const top = Math.max(course.height(cx, cz), ...rim.map(([x, z]) => course.height(x, z))) + 0.07;
  for (const t of ShapeUtils.triangulateShape(outline.map(([x, z]) => new Vector2(x, z)), [])) f.tri(...(t.map((i): P3 => [outline[i][0], top - 0.03, outline[i][1]]) as [P3, P3, P3]), [0, 1, 0], water, POOL, t.map((i): [number, number] => [outline[i][0] - cx, outline[i][1] - cz]));
  rim.forEach((r, i) => {
    const j = (i + 1) % n, s = rim[j], a = outline[i], b = outline[j];
    for (const t of [[r, s, b], [r, b, a]]) f.tri(...(t.map((p): P3 => [p[0], top, p[1]]) as [P3, P3, P3]), [0, 1, 0], COPING, PLAIN, t.map((p): [number, number] => [p[0], p[1]]));
    const [nx, , nz] = unit([(r[0] + s[0]) / 2 - cx, 0, (r[1] + s[1]) / 2 - cz]), q: P3[] = [[r[0], top - 0.9, r[1]], [s[0], top - 0.9, s[1]], [s[0], top, s[1]], [r[0], top, r[1]]];
    for (const t of [[0, 1, 2], [0, 2, 3]]) f.tri(q[t[0]], q[t[1]], q[t[2]], [nx, 0, nz], COPING, PLAIN, t.map((k): [number, number] => [k * 0.3, q[k][1]]));
  });
}
