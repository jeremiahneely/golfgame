import { CanvasTexture, Color, ExtrudeGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, Shape, SphereGeometry, SRGBColorSpace } from 'three';
import type { Course } from '../course/course';
import { GLASS, Kit } from './kit';

const SANDSTONE = 0xc6b48f, DRESSED = 0xd6c8a8, RED = 0x8c5848, BAND = 0xb98d74, SLATE = 0x50565e, LEAD = 0x7d868a, CREAM = 0xe4d9bf, TRIM = 0xf0eee6, TAR = 0x23292a, IRON = 0x2b3230;
/** Weathered grey over the picture of brown stone. The picture is dark, so these are brighter than white. */
const RUBBLE = new Color(1.75, 1.85, 1.95), COPE = new Color(2.1, 2.15, 2.2);

/**
 * The landmarks of the Old Course, on their mapped footprints and at the heights of the laser survey: the Swilcan Bridge, the Royal and
 * Ancient clubhouse, Hamilton Grand, the Old Course Hotel and its railway sheds, the caddies' and starter's buildings, the stone walls and
 * the white rails by the last hole, and the spires of the town. The clubhouse follows its listing; windows, colours and trim elsewhere are
 * drawn from descriptions.
 */
export function build(course: Course): Group {
  const kit = new Kit(), group = new Group(), turn = (course.data.heading * Math.PI) / 180, sin = Math.sin(turn), cos = Math.cos(turn);
  /** Metres east and north of the grid square at 349000, 717000, as in tools/courses/st-andrews.py. */
  const at: At = (e, n) => { const a = e - 1459, b = n - 41; return [a * cos - b * sin, -(a * sin + b * cos)]; };
  const front: Front = (p, q, floor = null) => {
    const [ax, az] = at(...p), [bx, bz] = at(...q), x = (ax + bx) / 2, z = (az + bz) / 2, w = Math.hypot(bx - ax, bz - az);
    kit.at(x, floor ?? Math.max(course.height(ax, az), course.height(bx, bz)), z, Math.atan2(az - bz, bx - ax)); return w;
  };
  swilcan(kit, course, at, front);
  clubhouse(kit, front);
  hamilton(kit, front);
  caddies(kit, front);
  const signs = hotel(kit, front);
  walls(kit, course);
  rails(kit, course, at);
  group.add(kit.build(), signs);
  // The town's skyline is far off, and out of view from most of the course.
  const far = new Kit(); spires(far, at); group.add(far.build());
  return group;
}
export type At = (e: number, n: number) => [number, number];
/** Moves the kit to the middle of a wall from p to q, facing out to the right of someone walking that way. Returns its length. */
export type Front = (p: [number, number], q: [number, number], floor?: number | null) => number;

/** Seven centuries old: one low arch of rubble with a paved back and shallow kerbs. */
function swilcan(kit: Kit, course: Course, at: At, front: Front): void {
  const deck = course.data.decks.find((d) => d.hidden)!, top = deck.top, [x, z] = at(1212, 47.55);
  const w = front([1207.6, 44.8], [1216.4, 50.3], (top[0] + top[4]) / 2);
  kit.bridge(w, deck.width + 0.5, top[2] - (top[0] + top[4]) / 2, Math.max(0.35, (top[0] + top[4]) / 2 - course.waterLevel(x, z) - 0.05), 1, 0.2, 0xa9a08e, top[4] - top[0], RUBBLE);
}

/** A tall sash window with a stone surround: one frame, one pane, one glazing bar. */
function sash(kit: Kit, x: number, y: number, z: number, w: number, h: number, surround: number, bar = TRIM): void {
  kit.box(x - w / 2 - 0.16, x + w / 2 + 0.16, y - 0.2, y + h + 0.18, z - 0.05, z + 0.07, surround).box(x - w / 2, x + w / 2, y, y + h, z, z + 0.09, GLASS, 'glass')
    .box(x - w / 2, x + w / 2, y + h / 2 - 0.04, y + h / 2 + 0.04, z, z + 0.12, bar);
}
function stack(kit: Kit, x: number, z: number, y0: number, y1: number, colour: number, w = 1.9): void {
  kit.box(x - w / 2, x + w / 2, y0, y1, z - 0.45, z + 0.45, colour).box(x - w / 2 - 0.1, x + w / 2 + 0.1, y1 - 0.3, y1, z - 0.55, z + 0.55, colour);
  for (let i = -1; i <= 1; i++) kit.pole(x + (i * w) / 3.2, z, y1, y1 + 0.6, 0.15, 0xb0704e, 6);
}
/** A triangular pediment over a `w` wide front at `z`. */
function pediment(kit: Kit, x: number, w: number, y: number, rise: number, z: number, deep: number, colour: number, roof: number): void {
  kit.within(x, 0, z - deep / 2, 0, () => {
    const a = w / 2, f = deep / 2;
    kit.faces([[[-a, y, f], [a, y, f], [0, y + rise, f]], [[a, y, -f], [-a, y, -f], [0, y + rise, -f]]], colour);
    kit.faces([[[a + 0.2, y - 0.05, f + 0.2], [a + 0.2, y - 0.05, -f], [0, y + rise + 0.12, -f], [0, y + rise + 0.12, f + 0.2]], [[-a - 0.2, y - 0.05, -f], [-a - 0.2, y - 0.05, f + 0.2], [0, y + rise + 0.12, f + 0.2], [0, y + rise + 0.12, -f]]], roof);
    kit.box(-a - 0.2, a + 0.2, y - 0.3, y, f - 0.1, f + 0.22, DRESSED);
  });
}
/** A stone balustrade along x. */
function balustrade(kit: Kit, x0: number, x1: number, y: number, z: number, colour: number): void {
  kit.box(x0, x1, y, y + 0.18, z - 0.16, z + 0.16, colour).box(x0, x1, y + 0.78, y + 0.94, z - 0.16, z + 0.16, colour);
  for (let x = x0 + 0.2; x < x1; x += 0.42) kit.box(x - 0.08, x + 0.08, y + 0.18, y + 0.78, z - 0.08, z + 0.08, colour);
}

/** The Royal and Ancient's clubhouse of 1854, looking west down the first fairway. North is to the left of its front. */
export function clubhouse(kit: Kit, front: Front): void {
  const L = front([1490.2, 107.6], [1489.9, 74.9]) / 2, D = 22.4, TOP = 9.4;
  kit.within(0, 0, -D / 2, 0, () => {
    const F = D / 2;
    kit.box(-L, L, -3, TOP, -F, F, SANDSTONE).box(-L - 0.12, L + 0.12, -3, 0.7, -F - 0.12, F + 0.12, DRESSED).box(-L - 0.1, L + 0.1, 4.75, 5, -F - 0.1, F + 0.1, DRESSED).box(-L - 0.3, L + 0.3, TOP - 0.35, TOP, -F - 0.3, F + 0.3, DRESSED);
    kit.box(-L + 0.4, L - 0.4, TOP, TOP + 0.12, -F + 0.4, F - 0.4, LEAD);
    kit.around(L * 2, D, (w, z) => balustrade(kit, -w / 2, w / 2, TOP, z - 0.15, DRESSED));
    // The taller north end, under slate.
    kit.within(-L + 5, 0, 0, 0, () => { kit.box(-5.05, 4.6, 0, 11, -F - 0.05, F + 0.05, SANDSTONE).box(-5.3, 4.85, 10.7, 11, -F - 0.3, F + 0.3, DRESSED).within(-0.2, 0, 0, 0, () => kit.hip(10.2, D + 0.7, 11, 14.4, 1, D - 9, SLATE)); });
    stack(kit, -L + 4.8, 6, 11, 16, SANDSTONE); stack(kit, -L + 4.8, -5, 11, 16, SANDSTONE); stack(kit, 5.5, -F + 1.2, TOP, 12.6, SANDSTONE); stack(kit, L - 1.6, -3, TOP, 12.6, SANDSTONE);
    // Windows all round; the west front's middle belongs to the great bay.
    kit.around(L * 2, D, (w, z, side) => {
      const n = Math.round(w / 3.3);
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + ((i + 0.5) * w) / n; if (side === 0 && x > -2.4 && x < 13) continue;
        sash(kit, x, 1.35, z, 1.25, 2.7, DRESSED); sash(kit, x, 5.8, z, 1.15, 2.2, DRESSED);
      }
    });
    // Lit from above by two glazed lanterns behind the parapet.
    for (const x of [-1.5, 7]) kit.within(x, TOP, -1.5, 0, () => { kit.box(-2.3, 2.3, 0, 1.9, -2.3, 2.3, TRIM); kit.around(4.6, 4.6, (_w, z) => { for (let i = -1; i <= 1; i++) kit.box(i * 1.45 - 0.62, i * 1.45 + 0.62, 0.35, 1.7, z, z + 0.05, GLASS, 'glass'); }); kit.hip(5, 5, 1.9, 3.1, 1.2, 1.2, LEAD); });
    // The pedimented bay with its lunette.
    kit.box(-5.2, -0.6, 0, 10.2, F, F + 0.55, SANDSTONE); pediment(kit, -2.9, 4.6, 10.2, 1.7, F + 0.55, 3, SANDSTONE, SLATE);
    sash(kit, -2.9, 1.35, F + 0.55, 2.6, 2.7, DRESSED); for (const x of [-3.9, -1.9]) sash(kit, x, 5.8, F + 0.55, 1.05, 2.3, DRESSED);
    lunette(kit, -2.9, 9, F + 0.58);
    // The big room: seven windows between stone mullions, and a covered iron balcony on top.
    const B = 4.2, x0 = 4.2, out = 3.3, bay = new Shape(); bay.moveTo(-B, 0); bay.lineTo(-B + 1.9, -out); bay.lineTo(B - 1.9, -out); bay.lineTo(B, 0); bay.closePath();
    const slab = (y: number, h: number, grow: number, colour: number) => { const g = new ExtrudeGeometry(bay, { depth: h, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.scale(grow, 1, grow); g.translate(x0, y, F - 0.05); kit.add(g, colour); };
    slab(-3, 3.9, 1.03, DRESSED); slab(0.9, 3.5, 0.97, GLASS); slab(4.4, 0.6, 1.05, DRESSED); slab(8.05, 0.16, 1.08, LEAD);
    const edge: [number, number, number, number][] = [[-B, 0, -B + 1.9, out], [-B + 1.9, out, B - 1.9, out], [B - 1.9, out, B, 0]];
    for (const [ax, az, bx, bz] of edge) {
      const l = Math.hypot(bx - ax, bz - az), parts = ax === -B + 1.9 ? 3 : 2;
      kit.within(x0 + (ax + bx) / 2, 0, F + (az + bz) / 2, Math.atan2(az - bz, bx - ax), () => {
        for (let i = 0; i <= parts; i++) { const u = -l / 2 + (i * l) / parts; kit.box(u - 0.19, u + 0.19, 0.8, 4.5, -0.3, 0.1, DRESSED).box(u - 0.05, u + 0.05, 5, 8.05, -0.12, -0.02, IRON).box(u - 0.4, u + 0.4, 7.75, 7.95, -0.09, -0.05, IRON); }
        for (let i = 0; i < parts; i++) { const u = -l / 2 + ((i + 0.5) * l) / parts; kit.box(u - 0.03, u + 0.03, 0.9, 4.4, -0.12, 0.02, TRIM); }
        kit.box(-l / 2, l / 2, 3.2, 3.3, -0.12, 0.03, TRIM).box(-l / 2, l / 2, 5.9, 5.98, -0.12, -0.02, IRON);
        for (let u = -l / 2; u < l / 2; u += 0.16) kit.box(u - 0.012, u + 0.012, 5, 5.9, -0.08, -0.055, IRON);
      });
    }
    for (const x of [1.6, 4.2, 6.8]) sash(kit, x, 5.2, F, 1.5, 2.6, DRESSED);
    // The little tower with the clock, to the right of the bay.
    kit.within(10.8, 0, F - 1.2, 0, () => {
      kit.box(-1.8, 1.8, 0, 12.2, -1.8, 1.8, SANDSTONE).box(-1.95, 1.95, 9.2, 9.5, -1.95, 1.95, DRESSED).box(-2, 2, 11.9, 12.2, -2, 2, DRESSED).hip(4, 4, 12.2, 13.9, 0.4, 0.4, SLATE);
      kit.around(3.6, 3.6, (_w, z) => { pediment(kit, 0, 3.2, 12.2, 0.9, z + 0.1, 0.9, SANDSTONE, SLATE); for (const x of [-0.7, 0.7]) sash(kit, x, 9.9, z, 0.7, 1.5, DRESSED); });
      sash(kit, 0, 1.35, 1.8, 1.3, 2.7, DRESSED);
      const dial = (r: number, z: number, colour: number) => { const g = new ExtrudeGeometry(new Shape().absarc(0, 0, r, 0, Math.PI * 2), { depth: 0.05, bevelEnabled: false, curveSegments: 14 }); g.translate(0, 6.9, z); kit.add(g, colour); };
      dial(0.88, 1.8, DRESSED); dial(0.74, 1.84, 0x16191c); kit.box(-0.03, 0.03, 6.9, 7.5, 1.88, 1.92, 0xd8b45a).within(0, 6.9, 1.9, 0, () => kit.box(0, 0.4, -0.03, 0.03, -0.02, 0.02, 0xd8b45a));
    });
    // Steps down to the first tee, and the flagstaff.
    kit.box(-8.2, -6.4, 0, 0.7, F, F + 1.6, DRESSED).box(-8.2, -6.4, 0, 0.35, F + 1.6, F + 2.2, DRESSED);
    kit.pole(12.4, F + 6.5, -1, 15, 0.13, TRIM, 8, 0.05).box(12.45, 14.6, 13.5, 14.7, F + 6.48, F + 6.52, 0x1f2f5c);
  });
}
function lunette(kit: Kit, x: number, y: number, z: number): void {
  const s = new Shape(); s.moveTo(-0.85, 0); s.lineTo(0.85, 0); s.absarc(0, 0, 0.85, 0, Math.PI, false);
  const g = new ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false, curveSegments: 8 }); g.translate(x, y, z - 0.03); kit.add(g, GLASS, 'glass');
}

/** The red sandstone block behind the last green, opened in 1895 as the Grand Hotel, with a domed turret on the corner nearest the sea. */
function hamilton(kit: Kit, front: Front): void {
  const L = front([1518.3, 35.6], [1514.9, 4.2]) / 2, D = 25.6, EAVE = 19.2, FLOOR = 3.8;
  kit.within(0, 0, -D / 2, 0, () => {
    const F = D / 2;
    kit.box(-L, L, -3, EAVE, -F, F, RED);
    for (let i = 0; i < 5; i++) kit.box(-L - 0.12, L + 0.12, i * FLOOR + 3.55, i * FLOOR + 3.8, -F - 0.12, F + 0.12, BAND);
    kit.box(-L - 0.1, L + 0.1, -3, 0.9, -F - 0.1, F + 0.1, BAND).box(-L - 0.45, L + 0.45, EAVE - 0.4, EAVE, -F - 0.45, F + 0.45, BAND);
    kit.around(L * 2, D, (w, z) => balustrade(kit, -w / 2, w / 2, EAVE, z - 0.1, BAND));
    // A steep slate roof with two rows of dormers and a flat top.
    kit.hip(L * 2 - 1.4, D - 1.4, EAVE, 26.6, L * 2 - 9, D - 9, SLATE).box(-L + 4.2, L - 4.2, 26.5, 26.8, -F + 4.2, F - 4.2, LEAD);
    kit.around(L * 2, D, (w, z) => {
      const n = Math.round(w / 3.5);
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + ((i + 0.5) * w) / n;
        for (let f = 0; f < 5; f++) sash(kit, x, f * FLOOR + (f ? 1 : 1.2), z, f ? 1.3 : 1.6, f ? 2.1 : 2.2, BAND);
        // Every third bay stands forward and ends in a gable.
        if (i % 3 === 1) { kit.box(x - 1.7, x + 1.7, 0, EAVE + 2.3, z, z + 0.9, RED); for (let f = 0; f < 6; f++) for (const s of [-0.75, 0.75]) sash(kit, x + s, f * FLOOR + 1 - (f === 5 ? 0.5 : 0), z + 0.9, 1, f === 5 ? 1.6 : 2.1, BAND); for (let f = 0; f < 5; f++) kit.box(x - 1.8, x + 1.8, f * FLOOR + 3.55, f * FLOOR + 3.8, z, z + 1, BAND); pediment(kit, x, 3.4, EAVE + 2.3, 1.9, z + 0.9, 4, RED, SLATE); }
        else kit.box(x - 0.8, x + 0.8, EAVE + 1, EAVE + 3.3, z - 3, z - 1.3, RED).box(x - 0.55, x + 0.55, EAVE + 1.3, EAVE + 2.9, z - 1.3, z - 1.24, GLASS, 'glass').within(x, EAVE + 3.3, z - 2.2, 0, () => kit.hip(2, 2.2, 0, 0.9, 0.2, 0.2, SLATE));
      }
    });
    for (const [x, z] of [[-6, -2], [5, 2], [L - 4, -6], [L - 5, 7]]) stack(kit, x, z, 24, 29.4, RED, 2.6);
    kit.within(-L + 1.2, 0, F - 1.2, 0, () => {
      kit.pole(0, 0, -3, 23.4, 3.5, RED, 16);
      for (let f = 0; f < 6; f++) kit.pole(0, 0, f * FLOOR + 3.55, f * FLOOR + 3.8, 3.65, BAND, 16);
      for (let a = 0; a < 8; a++) kit.within(0, 0, 0, (a * Math.PI) / 4, () => { for (let f = 0; f < 6; f++) sash(kit, 0, f * FLOOR + 1, 3.45, 1.1, 2.1, BAND); });
      kit.pole(0, 0, 23.1, 23.6, 3.95, BAND, 16);
      const dome = new SphereGeometry(3.6, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2); dome.scale(1, 1.35, 1); dome.translate(0, 23.6, 0); kit.add(dome, LEAD);
      kit.pole(0, 0, 28.2, 30.1, 0.85, TRIM, 8).pole(0, 0, 30.1, 31.4, 1, LEAD, 8, 0.05).pole(0, 0, 31.3, 33, 0.05, LEAD, 5);
    });
  });
}

/** The caddies' pavilion by the first fairway, and the starter's box beside its tee. */
function caddies(kit: Kit, front: Front): void {
  const w = front([1238.3, 192.2], [1246.4, 182.3]), d = 8.2;
  kit.within(0, 0, -d / 2, 0, () => {
    kit.box(-w / 2, w / 2, -2, 3.1, -d / 2, d / 2, SANDSTONE).hip(w + 1.6, d + 1.6, 3.1, 4.9, w - 6, 0.6, SLATE);
    kit.around(w, d, (l, z) => { for (let i = 0; i < Math.round(l / 2.6); i++) sash(kit, -l / 2 + ((i + 0.5) * l) / Math.round(l / 2.6), 0.9, z, 1.5, 1.6, DRESSED); });
  });
  front([1480.4, 104.6], [1480.4, 101.6]);
  kit.within(0, 0, -1.5, 0, () => {
    kit.box(-1.5, 1.5, -1, 2.5, -1.5, 1.5, TRIM).hip(3.8, 3.8, 2.5, 3.9, 0.3, 0.3, SLATE);
    kit.around(3, 3, (_w, z) => { kit.window(0, 1, z, 1.9, 1.2, false, [3, 1]); kit.box(-1.5, 1.5, 0, 0.35, z, z + 0.04, 0x20402f); });
  });
}

/** The Old Course Hotel, wing by wing from the survey's roof heights. x runs north-west along it and z out toward the 17th fairway. */
export function hotel(kit: Kit, front: Front): Mesh {
  const point = (u: number, v: number): [number, number] => [921 - 0.447 * u + 0.894 * v, 216 + 0.894 * u + 0.447 * v], u0 = -100, u1 = 119, mid = (u0 + u1) / 2;
  const place = (build: () => void) => { front(point(u0, 0), point(u1, 0)); kit.within(-mid, 0.1, 0, 0, build); };
  const wing = (a: number, b: number, c: number, d: number, top: number, balconies: boolean) => kit.within((a + b) / 2, 0, (c + d) / 2, 0, () => {
    const w = b - a, deep = d - c, floors = Math.max(1, Math.floor(top / 3.15));
    kit.box(-w / 2, w / 2, -3, top - 0.9, -deep / 2, deep / 2, CREAM).box(-w / 2 - 0.35, w / 2 + 0.35, top - 0.95, top - 0.7, -deep / 2 - 0.35, deep / 2 + 0.35, TRIM);
    kit.hip(w + 0.5, deep + 0.5, top - 0.7, top + 0.5, w - 3, deep - 3, SLATE);
    kit.around(w, deep, (l, z, side) => {
      const n = Math.max(1, Math.round(l / 4.3));
      for (let i = 0; i < n; i++) for (let f = 0; f < floors; f++) {
        const x = -l / 2 + ((i + 0.5) * l) / n, y = f * 3.15 + 0.35; if (y + 2.4 > top - 0.9) continue;
        if (balconies && !(side % 2) && f) kit.box(x - 1.2, x + 1.2, y, y + 2.2, z, z + 0.04, GLASS, 'glass').box(x - 0.04, x + 0.04, y, y + 2.2, z, z + 0.07).box(x - 1.65, x + 1.65, y - 0.28, y - 0.08, z, z + 1.2, TRIM).box(x - 1.65, x + 1.65, y - 0.08, y + 0.85, z + 1.12, z + 1.18, i % 2 ? CREAM : 0xd8ccb0);
        else kit.box(x - 0.95, x + 0.95, y + 0.4, y + 2.1, z - 0.02, z + 0.05, TRIM).box(x - 0.82, x + 0.82, y + 0.53, y + 1.97, z, z + 0.07, GLASS, 'glass');
      }
    });
  });
  place(() => {
    wing(-34, 22, 4, 24, 20.6, true); wing(-62, -34, -4, 24, 13.6, true); wing(-100, -62, -11, 12, 8.6, false); wing(22, 36, 5, 23, 14.6, true); wing(36, 53, -4, 20, 16.6, true); wing(-75, 53, -14, 3.9, 4.3, false);
    kit.box(-6, 3, 20, 24.6, 9, 16, CREAM).box(-58, -53, 12, 16.4, -3, 4, CREAM);
    // The low rooms on the garden side.
    wing(53, 83, 14, 39, 4.1, false);
    // Two long sheds under one skin of tarred boards, as the railway left them.
    kit.box(53, 119, -3, 9.6, -8, 12, TAR);
    for (const v of [-3, 7]) kit.within(86, 0, v, 0, () => kit.gable(66, 10, 9.6, 12.6, 0.3, 0x31433a, TAR));
    for (let u = 54; u < 119; u += 1.1) kit.box(u - 0.04, u + 0.04, 0, 9.6, -8.05, 12.05, 0x2f3737);
  });
  // The lettering that players take their line from.
  const c = document.createElement('canvas'); c.width = 1024; c.height = 96; const g = c.getContext('2d')!;
  g.fillStyle = '#23292a'; g.fillRect(0, 0, 1024, 96); g.fillStyle = '#ece9df'; g.font = '700 70px Archivo, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('OLD COURSE HOTEL', 512, 52, 990);
  const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace; map.anisotropy = 8;
  front(point(u0, 0), point(u1, 0)); const from = kit.spot, long = new PlaneGeometry(32, 3);
  long.translate(86 - mid, 7, 12.12); long.applyMatrix4(from);
  const end = new PlaneGeometry(19, 1.8); end.rotateY(Math.PI / 2); end.translate(119.1 - mid, 7.6, 2); end.applyMatrix4(from);
  const material = new MeshStandardMaterial({ map, roughness: 0.9 }), a = new Mesh(long, material); a.add(new Mesh(end, material)); return a;
}

/** Rubble walls with a rounded cope, along the lengths that tools/courses/st-andrews.py makes solid. */
function walls(kit: Kit, course: Course): void {
  for (const b of course.data.buildings) if (b.kind === 'wall') rubble(kit, course, b.outline);
}
/** One length of it on its outline, `high` metres to the top of its cope. */
export function rubble(kit: Kit, course: Course, outline: readonly (readonly number[])[], high = 1.3): void {
  const [p, q, r] = outline, w = Math.hypot(q[0] - p[0], q[1] - p[1]) + 0.3, t = Math.hypot(r[0] - q[0], r[1] - q[1]) / 2, a = Math.atan2(p[1] - q[1], q[0] - p[0]), x = (p[0] + r[0]) / 2, z = (p[1] + r[1]) / 2;
  const n = Math.max(1, Math.round(w / 3)), ux = Math.cos(a), uz = -Math.sin(a);
  for (let i = 0; i < n; i++) {
    const u = -w / 2 + ((i + 0.5) * w) / n, px = x + ux * u, pz = z + uz * u, l = w / n / 2 + 0.02;
    kit.at(px, course.height(px, pz), pz, a).box(-l, l, -0.8, high - 0.15, -t, t, RUBBLE, 'stone').box(-l, l, high - 0.15, high, -t - 0.05, t + 0.05, COPE, 'stone');
  }
}

/** White posts and rails between the last fairway and the street. */
function rails(kit: Kit, course: Course, at: At): void {
  const line: [number, number][] = [[1484, 63], [1483, 14], [1422, 15], [1346, 17]], rest: [number, number][] = [[1336, 17], [1251, 19], [1242, 18], [1237, 15], [1230, 8], [1211, 14], [1170, 23]];
  for (const l of [line, rest]) for (let i = 1; i < l.length; i++) {
    const [ax, az] = at(...l[i - 1]), [bx, bz] = at(...l[i]), d = Math.hypot(bx - ax, bz - az), n = Math.round(d / 2.6), a = Math.atan2(az - bz, bx - ax);
    for (let k = 0; k <= n; k++) {
      const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n, y = course.height(x, z); kit.at(x, y, z, a).box(-0.06, 0.06, -0.3, 0.98, -0.06, 0.06, TRIM);
      if (k === n) continue;
      const y1 = course.height(x + (bx - ax) / n, z + (bz - az) / n) - y, s = d / n;
      for (const h of [0.45, 0.86]) kit.faces([[[0, h, 0.05], [s, h + y1, 0.05], [s, h + y1 + 0.1, 0.05], [0, h + 0.1, 0.05]], [[s, h + y1, -0.01], [0, h, -0.01], [0, h + 0.1, -0.01], [s, h + y1 + 0.1, -0.01]], [[0, h + 0.1, 0.05], [s, h + y1 + 0.1, 0.05], [s, h + y1 + 0.1, -0.01], [0, h + 0.1, -0.01]]], TRIM);
    }
  }
}

/** St Salvator's, Holy Trinity, St Rule's, the cathedral's gable and Hope Park, by their surveyed heights. */
function spires(kit: Kit, at: At, elevationOffset = 0): void {
  const tower = (e: number, n: number, ground: number, wide: number, shaft: number, top: number, colour = 0x9d927d) => {
    const [x, z] = at(e, n), w = wide / 2; kit.at(x, ground + elevationOffset, z, 0.3).box(-w, w, -3, shaft, -w, w, colour).box(-w - 0.3, w + 0.3, shaft - 0.9, shaft, -w - 0.3, w + 0.3, colour);
    kit.around(wide, wide, (_w, q) => kit.box(-w * 0.35, w * 0.35, shaft - 7, shaft - 2.2, q, q + 0.05, 0x2a2c2e)); if (top > shaft) kit.pole(0, 0, shaft, top, w * 0.95, 0x8d8575, 8, 0.1);
  };
  tower(1974, -159, 14.5, 8, 30, 44.7); tower(1895, -342, 16, 7, 24, 34.8); tower(2390, -340, 13, 6.4, 33, 33); tower(1527, -270, 14.7, 5.5, 19, 30.9);
  for (const s of [-5.5, 5.5]) tower(2347 + s * 0.3, -319 + s, 13.3, 2.4, 27, 30.9);
}

/** The same measured town landmarks are visible from the rest of the resort.
 *  Grid origin is given in OS National Grid metres, and the datum of the
 *  original Old Course survey is 5 m above sea level. */
export function resortSkyline(course: Course, east: number, north: number): Group {
  const theta = course.data.heading * Math.PI / 180, sin = Math.sin(theta), cos = Math.cos(theta);
  const at: At = (e, n) => {
    const a = 349000 + e - east, b = 717000 + n - north;
    return [a * cos - b * sin, -(a * sin + b * cos)];
  };
  const kit = new Kit();
  spires(kit, at, 5 - course.data.elevation);
  return kit.build();
}
