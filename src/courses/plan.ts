import { BoxGeometry, CylinderGeometry, SphereGeometry } from 'three';
import { GLASS, type Kit } from './kit';

/** Buildings drawn from their plan: outlines raised into walls, and windows set along them. */
export const TRIM = 0xf3efe4, PAVING = 0x86523f;
/** Metres right and toward the viewer, in the kit's current place. */
export type Spot = readonly [number, number];

/** A closed outline as walls or a slab from `y0` to `y1`. Corners go round as seen on a map with x to the right and z down. */
export function prism(kit: Kit, outline: readonly Spot[], y0: number, y1: number, colour: number, lid = true, brick = colour === PAVING): void {
  const n = outline.length, faces: number[][][] = outline.map((a, i) => { const b = outline[(i + 1) % n]; return [[a[0], y0, a[1]], [a[0], y1, a[1]], [b[0], y1, b[1]], [b[0], y0, b[1]]]; });
  if (lid) faces.push(outline.map(([x, z]) => [x, y1, z]).reverse());
  const out = area(outline) > 0 ? faces : faces.map((f) => f.slice().reverse()); if (brick) kit.clad(out, colour, 'brick'); else kit.faces(out, colour);
}
export function area(o: readonly Spot[]): number { return o.reduce((s, a, i) => { const b = o[(i + 1) % o.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0); }
/** An outline drawn in, or let out, by `d` metres on every side. */
export function inset(o: readonly Spot[], d: number): Spot[] {
  const way = area(o) > 0 ? 1 : -1;
  return o.map((p, i) => {
    const a = o[(i + o.length - 1) % o.length], b = o[(i + 1) % o.length], u = [p[0] - a[0], p[1] - a[1]], v = [b[0] - p[0], b[1] - p[1]], lu = Math.hypot(...u), lv = Math.hypot(...v);
    const n = [-u[1] / lu * way, u[0] / lu * way], m = [-v[1] / lv * way, v[0] / lv * way], k = d / Math.max(0.3, 1 + n[0] * m[0] + n[1] * m[1]);
    return [p[0] + (n[0] + m[0]) * k, p[1] + (n[1] + m[1]) * k];
  });
}
export const oblong = (x0: number, x1: number, z0: number, z1: number): Spot[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
export const ring = (x: number, z: number, r: number, sides = 8, turn = Math.PI / 8): Spot[] => Array.from({ length: sides }, (_, i) => [x + Math.cos(turn + (i / sides) * 6.2832) * r, z + Math.sin(turn + (i / sides) * 6.2832) * r]);


/** Works along a wall from `a` to `b`: x runs its length and +z faces out, toward the right of someone walking it. */
export function along(kit: Kit, a: Spot, b: Spot, build: (length: number) => void): void {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
  kit.within((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, Math.atan2(-dz, dx), () => build(l));
}


/** Tall windows and glazed doors along a wall. */
export function windows(kit: Kit, a: Spot, b: Spot, y: number, h: number, w: number, gap: number, shutters = false): void {
  along(kit, a, b, (l) => { const n = Math.floor((l - 0.8 + gap) / (w + gap)), span = n * (w + gap) - gap; for (let i = 0; i < n; i++) kit.window(-span / 2 + w / 2 + i * (w + gap), y, 0, w, h, shutters, [2, 3]); });
}


/** A round table under an umbrella, with four chairs. */
export function table(kit: Kit, x: number, z: number, cloth: number): void {
  kit.pole(x, z, 0, 2.5, 0.03, 0x5a4630, 6); const top = new CylinderGeometry(0.05, 1.45, 0.5, 8); top.translate(x, 2.4, z); kit.add(top, cloth);
  const board = new CylinderGeometry(0.55, 0.55, 0.05, 12); board.translate(x, 0.73, z); kit.add(board, 0x8a6238);
  for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.4, u = x + Math.cos(a) * 0.95, v = z + Math.sin(a) * 0.95; kit.box(u - 0.22, u + 0.22, 0.4, 0.46, v - 0.22, v + 0.22, 0x8a6238).box(u - 0.2, u + 0.2, 0, 0.4, v - 0.2, v + 0.2, 0x5e452b); }
}

export function ball(kit: Kit, at: readonly number[], size: readonly [number, number, number], colour: number): void { const s = new SphereGeometry(1, 14, 10); s.scale(...size); s.translate(at[0], at[1], at[2]); kit.add(s, colour); }

/** Panes between `x0` and `x1`, divided by `across` and `up`. */
export function light(kit: Kit, x0: number, x1: number, y0: number, y1: number, z: number, across: number, up: number, wood = 0xf1f1ec): void {
  kit.box(x0 - 0.045, x1 + 0.045, y0 - 0.045, y1 + 0.045, z - 0.03, z + 0.012, wood).box(x0, x1, y0, y1, z, z + 0.02, GLASS, 'glass');
  for (let i = 1; i < across; i++) { const x = x0 + ((x1 - x0) * i) / across; kit.box(x - 0.014, x + 0.014, y0, y1, z, z + 0.035, wood); }
  for (let i = 1; i < up; i++) { const y = y0 + ((y1 - y0) * i) / up; kit.box(x0, x1, y - 0.014, y + 0.014, z, z + 0.035, wood); }
}
/** A square bar in a wall's own plane, from `a` to `b`. */
export function bar(kit: Kit, a: Spot, b: Spot, t: number, z: number, colour: number): void { const dx = b[0] - a[0], dy = b[1] - a[1], g = new BoxGeometry(Math.hypot(dx, dy), t, t); g.rotateZ(Math.atan2(dy, dx)); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z); kit.add(g, colour); }
