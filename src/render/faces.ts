import { BufferAttribute, BufferGeometry, type Color } from 'three';
import type { Point } from '../course/shapes';

/** What a face is made of. The shader draws each from its size in metres. */
export const PLAIN = 0, WALL = 1, SHINGLE = 2, GRAVEL = 3, PLANKS = 4, ASPHALT = 5, LAWN = 6, DOOR = 7, STONE = 8;
/** Brick with windows, with a front door, with garage doors and with glass doors; lapped boards with no windows; an upright board fence; and pool water. */
export const BRICK = 9, BRICK_DOOR = 10, GARAGE = 11, GLASS = 12, SIDING = 13, FENCE = 14, POOL = 15;
export type P3 = [number, number, number];

/** Collects faces of every material into one mesh. */
export class Faces {
  readonly pos: number[] = []; readonly nor: number[] = []; readonly col: number[] = []; readonly uv: number[] = []; readonly info: number[] = [];
  tri(a: P3, b: P3, c: P3, n: P3, color: Color, style: number, uv: [number, number][], length = 0, height = 0): void {
    // Wound to face the way the normal does, or the far side of a double-sided face is lit from below.
    if (dot(cross(sub(b, a), sub(c, a)), n) < 0) { [b, c] = [c, b]; uv = [uv[0], uv[2], uv[1]]; }
    for (const [i, p] of [a, b, c].entries()) { this.pos.push(...p); this.nor.push(...n); this.col.push(color.r, color.g, color.b); this.uv.push(...uv[i]); this.info.push(style, length, height); }
  }
  /** Corners run round the face; `u` metres along the first edge and `v` metres up the second. */
  quad(a: P3, b: P3, c: P3, d: P3, color: Color, style = PLAIN, length = 0, height = 0, v0 = 0): void {
    const e = sub(b, a), f = sub(d, a), n = unit(cross(e, f)), u = len(e), v = len(f), k = dot(f, unit(e));
    this.tri(a, b, c, n, color, style, [[0, v0], [u, v0], [k + len(sub(c, d)), v0 + v]], length, height);
    this.tri(a, c, d, n, color, style, [[0, v0], [k + len(sub(c, d)), v0 + v], [k, v0 + v]], length, height);
  }
  /** A post, rail or kerb: a box `w` wide and `h` tall along a line. */
  beam(a: P3, b: P3, w: number, h: number, color: Color, style = PLAIN): void {
    const e = unit(sub(b, a)), s: P3 = Math.abs(e[1]) > 0.9 ? [w / 2, 0, 0] : scale(unit(cross(e, [0, 1, 0])), w / 2), t: P3 = Math.abs(e[1]) > 0.9 ? [0, 0, h / 2] : scale(unit(cross(s, e)), h / 2);
    const at = (p: P3, i: number, j: number): P3 => [p[0] + s[0] * i + t[0] * j, p[1] + s[1] * i + t[1] * j, p[2] + s[2] * i + t[2] * j];
    for (const [i, j, k, l] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]]) this.quad(at(a, i, j), at(b, i, j), at(b, k, l), at(a, k, l), color, style);
    this.quad(at(a, -1, -1), at(a, -1, 1), at(a, 1, 1), at(a, 1, -1), color, style); this.quad(at(b, -1, 1), at(b, -1, -1), at(b, 1, -1), at(b, 1, 1), color, style);
  }
  geometry(): BufferGeometry {
    const g = new BufferGeometry(), put = (name: string, data: number[], n: number) => g.setAttribute(name, new BufferAttribute(new Float32Array(data), n));
    put('position', this.pos, 3); put('normal', this.nor, 3); put('color', this.col, 3); put('aUv', this.uv, 2); put('aInfo', this.info, 3);
    return g;
  }
}
export const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], scale = (a: P3, k: number): P3 => [a[0] * k, a[1] * k, a[2] * k];
export const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: P3, b: P3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a: P3): number => Math.hypot(...a), unit = (a: P3): P3 => scale(a, 1 / (len(a) || 1));

/** Keeps the part of a polygon where `side` is positive. */
export function clip(p: readonly Point[], side: (q: Point) => number): Point[] {
  const out: Point[] = [];
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length], s = side(a), t = side(b);
    if (s >= 0) out.push(a);
    if (s * t < 0) { const k = s / (s - t); out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]); }
  });
  return out;
}
