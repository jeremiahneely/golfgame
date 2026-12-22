import { CanvasTexture, CircleGeometry, ConeGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import type { Course } from '../course/course';
import { BRICK, Kit, LAWN, ROOF, SHUTTER, WHITE } from './kit';

/** Turns a map bearing, in degrees counter-clockwise from east, into the angle a front along it needs. */
const along = (degrees: number) => (degrees * Math.PI) / 180;

/**
 * Augusta National's landmarks, on their mapped footprints: the 1854 clubhouse, the cabins, the stone bridges, the hand-operated
 * scoreboards, the oak's umbrellas and the circle at the end of Magnolia Lane. Heights come from the lidar survey and the clubhouse's
 * proportions from its National Register nomination. Windows, colours and trim are drawn from descriptions.
 */
export function build(course: Course): Group {
  const kit = new Kit(), group = new Group();
  /** Stands a building on the highest ground under it. `x` east and `n` north of the course's origin. */
  const stand = (x: number, n: number, w: number, d: number, degrees: number): number => {
    const c = Math.cos(along(degrees)), s = Math.sin(along(degrees)); let top = -Infinity, low = Infinity;
    for (const u of [-0.5, 0, 0.5]) for (const v of [-0.5, 0, 0.5]) { const h = course.height(x + u * w * c + v * d * s, -(n + u * w * s - v * d * c)); top = Math.max(top, h); low = Math.min(low, h); }
    const floor = low + Math.min(1.5, top - low);
    kit.at(x, floor + 0.12, -n, along(degrees)); return floor;
  };
  const footing = (w: number, d: number) => kit.box(-w / 2, w / 2, -4, 0.12, -d / 2, d / 2, 0xb9b4a8);

  clubhouse(kit, stand, footing);
  for (const c of CABINS) { stand(c.x, c.n, c.w, c.d, c.turn); footing(c.w, c.d); cottage(kit, c); }
  bridges(kit, course);
  terrace(kit, course);
  group.add(kit.build(), ...scoreboards(course), ...circle(course));
  return group;
}

type Stand = (x: number, n: number, w: number, d: number, degrees: number) => number;

/** The old indigo plantation house, with twenty square pillars round two floors of gallery, and its two low wings. */
function clubhouse(kit: Kit, stand: Stand, footing: (w: number, d: number) => void): void {
  stand(286, 207.3, 22, 22, -32); footing(22.4, 22.4);
  const W = 15.4, D = 16.4, G = 21.4, UP = 3.75, TOP = 6.75;
  kit.box(-W / 2, W / 2, 0, TOP, -D / 2, D / 2);
  kit.box(-G / 2, G / 2, UP - 0.35, UP, -G / 2, G / 2).box(-G / 2 - 0.25, G / 2 + 0.25, TOP - 0.1, TOP + 0.35, -G / 2 - 0.25, G / 2 + 0.25);
  kit.around(G, G, (w, z) => {
    for (let i = 0; i < 5; i++) {
      const x = -w / 2 + 0.3 + (i * (w - 0.6)) / 5;
      kit.box(x - 0.21, x + 0.21, 0, TOP - 0.1, z - 0.51, z - 0.09).box(x - 0.29, x + 0.29, 0, 0.2, z - 0.59, z - 0.01).box(x - 0.29, x + 0.29, TOP - 0.35, TOP - 0.1, z - 0.59, z - 0.01);
    }
    // A white balustrade round the upper gallery.
    kit.box(-w / 2, w / 2, UP + 0.92, UP + 1.0, z - 0.36, z - 0.24).box(-w / 2, w / 2, UP + 0.12, UP + 0.18, z - 0.34, z - 0.26);
    for (let x = -w / 2 + 0.3; x < w / 2; x += 0.21) kit.box(x - 0.02, x + 0.02, UP + 0.15, UP + 0.95, z - 0.32, z - 0.28);
  });
  kit.around(W, D, (w, z, side) => {
    for (let i = -2; i <= 2; i++) {
      const x = (i * w) / 5.4, door = i === 0 && side % 2 === 0;
      kit.window(x, door ? 0.05 : 0.55, z, door ? 1.7 : 1.05, door ? 2.7 : 2.1, true, door ? [4, 4] : [2, 4]).window(x, UP + (i % 2 ? 0.6 : 0.08), z, 1.0, i % 2 ? 1.6 : 2.15, true, [2, 4]);
    }
  });
  kit.hip(G + 0.9, G + 0.9, TOP + 0.35, TOP + 2.9, 3.6, 3.6);
  // The Crow's Nest: an eleven-foot cupola with a pair of windows on each side.
  kit.box(-1.68, 1.68, TOP + 2.4, TOP + 4.55, -1.68, 1.68).hip(4.1, 4.1, TOP + 4.5, TOP + 5.5).pole(0, 0, TOP + 5.4, TOP + 6.6, 0.03, 0x777777);
  kit.around(3.36, 3.36, (_w, z) => { for (const x of [-0.62, 0.62]) kit.window(x, TOP + 3.15, z, 0.85, 1.1, false, [3, 4]); for (const x of [-1.38, 1.38]) kit.box(x - 0.16, x + 0.16, TOP + 3.1, TOP + 4.3, z, z + 0.05, SHUTTER); });
  for (const x of [-3.4, 3.4]) kit.box(x - 0.45, x + 0.45, TOP + 1, TOP + 4.2, -0.6, 0.6, BRICK).box(x - 0.55, x + 0.55, TOP + 4.05, TOP + 4.25, -0.7, 0.7, BRICK);

  const wing = (x: number, n: number, w: number, d: number, degrees: number, dormers: number, porch: boolean) => {
    stand(x, n, w, d, degrees); footing(w + (porch ? 0 : 0), d);
    const eave = 3.3, ridge = 6.4, inner = porch ? d - 2.6 : d, back = -d / 2;
    kit.within(0, 0, back + inner / 2, 0, () => {
      kit.box(-w / 2, w / 2, 0, eave, -inner / 2, inner / 2).gable(w, inner, eave, ridge);
      for (let i = 0; i < Math.round(w / 3.4); i++) {
        const p = -w / 2 + 1.7 + i * ((w - 3.4) / Math.max(1, Math.round(w / 3.4) - 1));
        kit.window(p, 0.6, inner / 2, 1.05, 1.9); kit.within(0, 0, 0, Math.PI, () => kit.window(p, 0.8, inner / 2, 1.0, 1.6));
      }
      for (let i = 0; i < dormers; i++) for (const turn of [0, Math.PI]) kit.within(0, 0, 0, turn, () => dormer(kit, -w / 2 + ((i + 0.5) * w) / dormers, inner, eave, ridge));
      for (const e of [-1, 1]) kit.within(0, 0, 0, (e * Math.PI) / 2, () => kit.window(0, 4.0, w / 2, 1, 1.2));
    });
    if (!porch) return;
    kit.faces([[[-w / 2 - 0.3, 2.75, d / 2 + 0.3], [w / 2 + 0.3, 2.75, d / 2 + 0.3], [w / 2 + 0.3, 3.5, d / 2 - 2.7], [-w / 2 - 0.3, 3.5, d / 2 - 2.7]]], ROOF);
    kit.box(-w / 2, w / 2, 2.55, 2.75, d / 2 - 0.35, d / 2 - 0.1);
    for (let i = 0; i <= Math.round(w / 3.2); i++) { const p = -w / 2 + 0.2 + (i * (w - 0.4)) / Math.round(w / 3.2); kit.box(p - 0.11, p + 0.11, 0, 2.6, d / 2 - 0.34, d / 2 - 0.12); }
  };
  wing(252, 227, 40, 15, -32, 6, true); wing(316, 193.5, 44, 13, -32, 6, true); wing(345, 206, 30, 24, 58, 4, false); wing(328, 206, 18, 12, -32, 2, false);
}

function dormer(kit: Kit, x: number, depth: number, eave: number, ridge: number): void {
  const z = depth / 2 - 1.3, base = eave + ((ridge - eave) * 1.3) / (depth / 2);
  kit.within(x, 0, z, 0, () => {
    kit.box(-0.75, 0.75, base - 0.3, base + 1.25, -1.6, 0).window(0, base + 0.12, 0, 0.8, 1.0, false);
    kit.within(0, 0, -0.9, Math.PI / 2, () => kit.gable(2.2, 1.5, base + 1.25, base + 1.95, 0.18));
  });
}

interface Cabin { x: number; n: number; w: number; d: number; turn: number; eave: number; ridge: number; portico?: 'columns' | 'porch'; dormers?: number }
/** Mapped cabins. `turn` is the bearing of the long side, chosen so that the front looks the way its path does. */
const CABINS: Cabin[] = [
  // Butler Cabin, where the winner gets the jacket: two dormers, a white chimney and a path to the door.
  { x: 384.5, n: 170, w: 22, d: 13, turn: -69, eave: 3.4, ridge: 8.2, portico: 'porch', dormers: 2 },
  // Eisenhower Cabin: a pediment on four square columns, looking out over the 10th tee.
  { x: 350, n: 118.4, w: 26, d: 10, turn: -99.3, eave: 4.1, ridge: 8.3, portico: 'columns', dormers: 4 },
  { x: 217.5, n: 243, w: 26, d: 17, turn: -31.2, eave: 3.2, ridge: 6.6, portico: 'porch', dormers: 4 },
  { x: 197, n: 259.8, w: 27.5, d: 13.5, turn: -121.2, eave: 3.3, ridge: 6.8, dormers: 3 },
  { x: 363.5, n: 65.5, w: 16, d: 11.9, turn: -104.4, eave: 3.2, ridge: 7.3, portico: 'porch', dormers: 2 },
  { x: 298.3, n: 65.7, w: 17.5, d: 8, turn: 77.1, eave: 3, ridge: 5.6, portico: 'porch', dormers: 2 },
  { x: 292.6, n: 32.8, w: 18, d: 13, turn: 98.3, eave: 3, ridge: 6, portico: 'porch', dormers: 2 },
  { x: 295.1, n: 3.3, w: 19, d: 15, turn: 108.3, eave: 3.2, ridge: 6.6, portico: 'columns', dormers: 2 },
  { x: 364.5, n: 28.5, w: 15, d: 13, turn: -104.5, eave: 3.4, ridge: 7.6, portico: 'porch', dormers: 2 },
  { x: 363.8, n: 0.8, w: 21, d: 14, turn: -129.7, eave: 3.8, ridge: 8.6, portico: 'columns', dormers: 2 },
  { x: 328.3, n: -12.7, w: 35.5, d: 13.5, turn: 185.7, eave: 4.6, ridge: 9.4, portico: 'porch', dormers: 5 },
  { x: 309.5, n: -185.9, w: 24, d: 18, turn: -75.1, eave: 3.6, ridge: 8, portico: 'columns', dormers: 2 },
  { x: 307, n: -150.8, w: 24, d: 19, turn: -106.2, eave: 3.6, ridge: 8, portico: 'porch', dormers: 3 },
  { x: 323.7, n: -122.8, w: 22.5, d: 18, turn: -48, eave: 3.6, ridge: 7.6, portico: 'porch', dormers: 2 },
];

function cottage(kit: Kit, { w, d, eave, ridge, portico, dormers = 0 }: Cabin): void {
  const body = portico === 'porch' ? d - 2.2 : d, back = -d / 2;
  kit.within(0, 0, back + body / 2, 0, () => {
    kit.box(-w / 2, w / 2, 0, eave, -body / 2, body / 2).gable(w, body, eave, ridge);
    const n = Math.max(2, Math.round(w / 3.3) | 1);
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + ((i + 0.5) * w) / n, mid = i === (n - 1) / 2;
      if (mid) kit.box(x - 0.55, x + 0.55, 0, 2.25, body / 2, body / 2 + 0.05, SHUTTER).window(x, 2.35, body / 2, 1.1, 0.35, false, [4, 1]); else kit.window(x, 0.8, body / 2, 1.0, 1.65);
      kit.within(0, 0, 0, Math.PI, () => kit.window(x, 0.8, body / 2, 1.0, 1.65));
    }
    for (const e of [-1, 1]) kit.within(0, 0, 0, (e * Math.PI) / 2, () => { for (const x of [-body / 4, body / 4]) kit.window(x, 0.8, w / 2, 1, 1.65); kit.window(0, eave + 0.5, w / 2, 0.9, 1.3); });
    for (let i = 0; i < dormers; i++) for (const turn of [0, Math.PI]) if (portico !== 'columns' || turn || Math.abs((i + 0.5) / dormers - 0.5) > 0.2) kit.within(0, 0, 0, turn, () => dormer(kit, -w / 2 + ((i + 0.5) * w) / dormers, body, eave, ridge));
    for (const x of [-w / 2 + 0.7, w / 2 - 0.7]) kit.box(x - 0.45, x + 0.45, eave, ridge + 1.1, -0.35, 0.35).box(x - 0.52, x + 0.52, ridge + 0.95, ridge + 1.15, -0.42, 0.42, 0x6b6a66);
  });
  if (portico === 'porch') {
    kit.faces([[[-w / 2 - 0.3, 2.6, d / 2 + 0.35], [w / 2 + 0.3, 2.6, d / 2 + 0.35], [w / 2 + 0.3, 3.15, d / 2 - 2.3], [-w / 2 - 0.3, 3.15, d / 2 - 2.3]]], ROOF);
    const n = Math.round(w / 3); kit.box(-w / 2, w / 2, 2.4, 2.6, d / 2 - 0.3, d / 2 - 0.08);
    for (let i = 0; i <= n; i++) { const x = -w / 2 + 0.15 + (i * (w - 0.3)) / n; kit.box(x - 0.1, x + 0.1, 0, 2.45, d / 2 - 0.29, d / 2 - 0.09); }
  } else if (portico === 'columns') {
    const p = Math.min(8, w * 0.42), z = d / 2 + 2.4;
    kit.box(-p / 2, p / 2, -4, 0.12, d / 2, z, 0xb9b4a8).box(-p / 2 - 0.1, p / 2 + 0.1, eave - 0.45, eave, d / 2 - 0.1, z);
    for (let i = 0; i < 4; i++) { const x = -p / 2 + 0.25 + (i * (p - 0.5)) / 3; kit.box(x - 0.2, x + 0.2, 0, eave - 0.45, z - 0.45, z - 0.05); }
    kit.within(0, 0, z - 3.2, -Math.PI / 2, () => kit.gable(6.4, p, eave, eave + p * 0.27, 0.3));
  }
}

/** Mapped bridges. Hogan and Nelson cross Rae's Creek, Sarazen the pond on 15, and two small ones the tributary at the 13th green. */
export const BRIDGES = [
  { name: 'Hogan', x: 2.5, n: -692.5, length: 24.7, width: 3.4, dir: -82.7, rise: 0.85, arches: 3, kerb: 0.16, path: 0x4f7a35 },
  { name: 'Nelson', x: -98.2, n: -707.8, length: 18.3, width: 2.8, dir: -66.2, rise: 0.75, arches: 2, kerb: 0.5, path: 0x4f7a35 },
  { name: 'Sarazen', x: -259, n: -269.4, length: 15.3, width: 2.4, dir: 144.4, rise: 0.28, arches: 3, kerb: 0.1, path: 0x9a948a },
  { name: 'Thirteenth, near', x: -238.5, n: -461.3, length: 7, width: 2.6, dir: 35.8, rise: 0.35, arches: 1, kerb: 0.18, path: 0x4f7a35 },
  { name: 'Thirteenth, far', x: -274.8, n: -404.4, length: 7.4, width: 2.6, dir: 57.9, rise: 0.35, arches: 1, kerb: 0.18, path: 0x4f7a35 },
];
function bridges(kit: Kit, course: Course): void {
  for (const b of BRIDGES) {
    // The course data holds the walkable decks, so the stonework is fitted to them.
    const deck = course.data.decks.find((d) => { const m = d.line[(d.line.length - 1) / 2]; return Math.hypot(m[0] - b.x, m[1] + b.n) < 1; }); if (!deck) continue;
    const from = deck.top[0], to = deck.top[deck.top.length - 1], ends = (from + to) / 2, water = course.waterLevel(b.x, -b.n);
    kit.at(b.x, ends, -b.n, along(b.dir)).bridge(b.length, b.width, b.rise, water > -900 ? Math.max(0.3, ends - water - 0.1) : 1, b.arches, b.kerb, b.path, to - from);
  }
}

/** Green and white umbrellas on the lawn under the big oak. */
function terrace(kit: Kit, course: Course): void {
  for (let i = 0; i < 11; i++) {
    const t = i / 10, x = 262 + 24 * t + (i % 2) * 3.4, n = 190 - 14 * t - (i % 2) * 4.2;
    kit.at(x, course.height(x, -n), -n, i);
    kit.pole(0, 0, 0, 2.55, 0.03, 0xdddddd, 6).pole(0, 0, 0.7, 0.75, 0.6, WHITE, 16);
    for (let k = 0; k < 8; k++) { const g = new ConeGeometry(1.55, 0.6, 1, 1, true, (k * Math.PI) / 4, Math.PI / 4); g.translate(0, 2.45, 0); kit.add(g, k % 2 ? WHITE : 0x1d5a38); }
    for (let k = 0; k < 4; k++) kit.within(0, 0, 0, (k * Math.PI) / 2, () => { kit.box(-0.23, 0.23, 0.42, 0.47, 0.85, 1.3); kit.box(-0.23, 0.23, 0.47, 0.95, 1.27, 1.31); for (const u of [-0.2, 0.2]) for (const v of [0.88, 1.27]) kit.box(u - 0.015, u + 0.015, 0, 0.45, v - 0.015, v + 0.015); });
  }
}

/** Where the scoreboards stand on the map, and the bearing each one faces. */
const BOARDS: [x: number, n: number, facing: number, main?: boolean][] = [
  [145, 264, 130, true], [-123, 285, 40], [-318, 23, 50], [205, 34, 20], [-270, -186, 20], [-270, -186, 200], [-399, -255, 250], [-4, -191, 310], [241, -286, 240], [85, -651, 350],
];
/** Invented names: no real player is shown. */
const FIELD = ['HOLLOWAY', 'BRANNICK', 'OKEDARA', 'LINDQVIST', 'TARRANT', 'MOSELEY', 'VANCE', 'ESTRADA', 'KIRWAN', 'ABERNETHY'];

function boardFace(main: boolean): CanvasTexture {
  const c = document.createElement('canvas'); c.width = 1024; c.height = main ? 640 : 560;
  const g = c.getContext('2d')!, rows = main ? 10 : 8, top = 104, left = 250, w = (c.width - left - 14) / 18, h = (c.height - top - 60) / rows;
  g.fillStyle = '#f3f2ea'; g.fillRect(0, 0, c.width, c.height); g.strokeStyle = '#1d4a30'; g.lineWidth = 12; g.strokeRect(6, 6, c.width - 12, c.height - 12);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#1d4a30'; g.font = '700 54px Georgia, serif'; g.fillText('L E A D E R S', c.width / 2, 44);
  g.font = '600 22px Arial'; g.textAlign = 'left'; g.fillText('HOLE', 24, 88); g.fillText('PAR', 24, top + 18);
  const par = [4, 5, 4, 3, 4, 3, 4, 5, 4, 4, 4, 3, 5, 4, 5, 3, 4, 4];
  g.textAlign = 'center';
  par.forEach((p, i) => { g.fillText(String(i + 1), left + (i + 0.5) * w, 88); g.fillText(String(p), left + (i + 0.5) * w, top + 18); });
  g.lineWidth = 2; g.strokeStyle = '#1b1b1b';
  for (let r = 0; r <= rows; r++) { g.beginPath(); g.moveTo(14, top + 40 + r * h); g.lineTo(c.width - 14, top + 40 + r * h); g.stroke(); }
  for (let i = 0; i <= 18; i++) { g.beginPath(); g.moveTo(left + i * w, 74); g.lineTo(left + i * w, top + 40 + rows * h); g.stroke(); }
  for (let r = 0; r < rows; r++) {
    const y = top + 40 + (r + 0.5) * h; let score = 9 - r;
    g.textAlign = 'left'; g.font = `700 ${h * 0.6}px Arial`; g.fillStyle = '#151515'; g.fillText(FIELD[r], 24, y); g.textAlign = 'center';
    for (let i = 0; i < 18 - (r % 4) * 2; i++) {
      const roll = (r * 7 + i * 11 + ((r * i) % 5) * 3) % 13; score += roll < 3 ? 1 : roll > 10 ? -1 : 0;
      g.fillStyle = score > 0 ? '#c22026' : '#17643a'; g.fillText(String(Math.abs(score)), left + (i + 0.5) * w, y);
    }
  }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t;
}

function scoreboards(course: Course): Mesh[] {
  const kit = new Kit(), faces = [true, false].map((m) => new MeshStandardMaterial({ map: boardFace(m), roughness: 0.75 })), out: Mesh[] = [];
  for (const [x, n, facing, main] of BOARDS) {
    // A bearing is clockwise from north; a front turned by `a` looks toward east sin a, north -cos a.
    const a = Math.PI - (facing * Math.PI) / 180, w = main ? 9.6 : 7.2, h = main ? 6 : 3.9, y = course.height(x, -n) + (main ? 1.5 : 2);
    kit.at(x, y, -n, a).box(-w / 2 - 0.15, w / 2 + 0.15, -0.15, h + 0.15, -0.3, 0, 0x1d4a30);
    for (const s of [-0.42, 0, 0.42]) kit.box(s * w - 0.12, s * w + 0.12, -4, 0, -0.27, -0.03, 0x1d4a30);
    const face = new Mesh(new PlaneGeometry(w, h), faces[main ? 0 : 1]);
    face.position.set(x + Math.sin(a) * 0.03, y + h / 2, -n + Math.cos(a) * 0.03); face.rotation.y = a; face.receiveShadow = true; out.push(face);
  }
  return [...(kit.build().children as Mesh[]), ...out];
}

/** The lawn, yellow flower bed and flagpole at the end of Magnolia Lane. */
function circle(course: Course): Mesh[] {
  const x = 309.5, n = 247, c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d')!; g.fillStyle = '#3c5a22'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) { const a = i * 2.39996, r = Math.sqrt(i / 2600) * 126; g.fillStyle = ['#f4c81e', '#f9dc4a', '#e2a90f', '#5f7d2a'][(Math.imul(i, 2654435761) >>> 28) % 4]; g.beginPath(); g.arc(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 2.6, 0, 7); g.fill(); }
  const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace;
  const disc = new CircleGeometry(3.1, 40); disc.rotateX(-Math.PI / 2);
  const p = disc.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setY(i, 0.16 + course.height(x + p.getX(i), -n + p.getZ(i)) - course.height(x, -n));
  disc.computeVertexNormals();
  const bed = new Mesh(disc, new MeshStandardMaterial({ map, roughness: 0.95 })); bed.position.set(x, course.height(x, -n), -n); bed.receiveShadow = true;
  const kit = new Kit(), px = 312.5, pn = 255, y = course.height(px, -pn);
  kit.at(px, y, -pn, 0).pole(0, 0, 0, 13, 0.09, 0xf0f0f0, 10, 0.045).pole(0, 0, 0, 0.3, 0.5, 0xc9c5ba, 16);
  for (let i = 0; i < 44; i++) { const a = (i / 44) * Math.PI * 2, r = 3.3; kit.at(x + Math.cos(a) * r, course.height(x + Math.cos(a) * r, -n + Math.sin(a) * r), -n + Math.sin(a) * r, -a).box(-0.2, 0.2, -0.1, 0.28, -0.26, 0.26, LAWN); }
  const f = document.createElement('canvas'); f.width = 380; f.height = 200; const s = f.getContext('2d')!;
  for (let i = 0; i < 13; i++) { s.fillStyle = i % 2 ? '#ffffff' : '#b22234'; s.fillRect(0, (i * 200) / 13, 380, 200 / 13 + 1); }
  s.fillStyle = '#3c3b6e'; s.fillRect(0, 0, 152, 108); s.fillStyle = '#fff';
  for (let r = 0; r < 9; r++) for (let k = 0; k < (r % 2 ? 5 : 6); k++) { s.beginPath(); s.arc(13 + k * 25 + (r % 2 ? 12.5 : 0), 12 + r * 10.5, 3.2, 0, 7); s.fill(); }
  const cloth = new CanvasTexture(f); cloth.colorSpace = SRGBColorSpace;
  const sheet = new PlaneGeometry(2.8, 1.5, 24, 6), q = sheet.getAttribute('position');
  for (let i = 0; i < q.count; i++) { const u = q.getX(i) + 1.4; q.setZ(i, Math.sin(u * 3.2) * 0.13 * u * 0.6); q.setY(i, q.getY(i) - u * 0.12); }
  sheet.computeVertexNormals();
  const flag = new Mesh(sheet, new MeshStandardMaterial({ map: cloth, side: DoubleSide, roughness: 0.8 })); flag.position.set(px + 1.48, y + 12, -pn); flag.castShadow = true;
  return [bed, flag, ...(kit.build().children as Mesh[])];
}
