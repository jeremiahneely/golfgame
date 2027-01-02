import {
  BufferAttribute, BufferGeometry, DataTexture, DoubleSide, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, RepeatWrapping, RGBAFormat, SRGBColorSpace, CanvasTexture, type Material, type Object3D,
} from 'three';
import type { Course } from '../course/course';
import { Kit } from './kit';
import { falls } from './wynn/falls';
import STYLES from './wynn/floors.json';

/** Where things stand, in metres east and south of the course's zero: as in tools/courses/wynn.py. */
const TENT = { x: -156, z: 135 }, CLUB = { x0: -334, x1: -324, z0: -66, z1: -34 }, TEE_HOUSE = { x: 282, z: -102 };
const STONE = 0xe9d3a0, TILE = 0xa9745a, CREAM = 0xe9dcc0, BRONZE = 0x6a4a30, RED = 0x8a2128, SLATE = 0x4a4642, TRIM = 0xf3ecdd;

/**
 * The Strip round the course (the Wynn's and Encore's towers, the Sphere, the High Roller, the Strat and their neighbours),
 * the waterfall behind the 18th green, the white event pavilion, the clubhouse front and the Tee House. Footprints and heights
 * are mapped; the shapes are modelled in Blender (tools/wynn) and the colours are by eye from photographs.
 */
export function build(course: Course): Object3D {
  const group = new Group(), kit = new Kit();
  clubhouse(kit, course); teeHouse(kit, course);
  group.add(kit.build(), falls(course));
  void fetch('./assets/wynn-scenery.b64.txt').then(async (r) => { if (r.ok) for (const m of unpack(await r.text(), course)) group.add(m); }).catch(() => undefined);
  return group;
}

/** The lowest ground along the front of something `wide` across, so that it never floats. */
const footing = (course: Course, x: number, z: number, wide: number): number => Math.min(...[-0.5, -0.25, 0, 0.25, 0.5].map((k) => course.height(x + k * wide, z)));

/** The parts of the scenery file: see `export` in tools/wynn/skyline.py for its layout. */
function unpack(text: string, course: Course): Mesh[] {
  const bytes = Uint8Array.from(atob(text.trim()), (c) => c.charCodeAt(0)), data = new DataView(bytes.buffer), out: Mesh[] = [];
  const screen = sphere(course);
  const solid = new MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }), glass = new MeshStandardMaterial({ map: floors(), roughness: 0.25, metalness: 0.12 });
  const tent = new MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: DoubleSide });
  let at = 8;
  const pad = (): void => { at += (4 - (at % 4)) % 4; };
  for (let part = data.getUint32(4, true); part > 0; part--) {
    const name = String.fromCharCode(...bytes.subarray(at, at + 8)).replace(/\0+$/, ''), n = data.getUint32(at + 8, true), m = data.getUint32(at + 12, true), mapped = data.getUint32(at + 16, true) === 1;
    at += 20;
    const position = new Float32Array(n * 3), colour = new Float32Array(n * 3), uv = new Float32Array(n * 2), index = new Uint16Array(m);
    for (let i = 0; i < n * 3; i++, at += 2) position[i] = data.getInt16(at, true) / 4;
    pad();
    // Colours are mixed in linear light.
    for (let i = 0; i < n * 3; i++) colour[i] = (bytes[at++] / 255) ** 2.2;
    pad();
    if (mapped) for (let i = 0; i < n * 2; i++, at += 2) uv[i] = data.getUint16(at, true) / 65535;
    for (let i = 0; i < m; i++, at += 2) index[i] = data.getUint16(at, true);
    pad();
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(position, 3)); g.setIndex(new BufferAttribute(index, 1));
    if (name === 'tent' || name === 'tentwall') g.translate(TENT.x, footing(course, TENT.x, TENT.z, 40) - 0.1, TENT.z);
    if (name === 'screen') wrap(g);
    else if (name === 'glass') g.setAttribute('uv', new BufferAttribute(uv.map((v, i) => (i % 2 ? v * 64 : v)), 2));
    else g.setAttribute('color', new BufferAttribute(colour, 3));
    // Both sides of the pavilion can be seen; each part faces the way Blender built it.
    g.computeVertexNormals();
    const material: Material = name === 'screen' ? screen.material : name === 'glass' ? glass : name.startsWith('tent') ? tent : solid;
    const mesh = new Mesh(g, material);
    if (name === 'screen') mesh.onBeforeRender = screen.show;
    // The far towers stand outside the reach of the shadows.
    mesh.castShadow = name.startsWith('tent'); mesh.receiveShadow = mesh.castShadow;
    out.push(mesh);
  }
  return out;
}

/** A column of the picture for each kind of tower: four floors of glass, each under a line at its slab. */
function floors(): DataTexture {
  const WIDE = 64, ROWS = 16, w = 16 * WIDE, h = 4 * ROWS, data = new Uint8Array(w * h * 4);
  const parts = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  (STYLES as [string, string, number][]).forEach(([glass, line, share], column) => {
    for (let y = 0; y < h; y++) {
      const slab = (y % ROWS) / ROWS >= 1 - share, shade = slab ? 1 : [0.94, 1.05, 0.98, 1.08][Math.floor(y / ROWS)];
      const [r, g, b] = parts(slab ? line : glass).map((v) => Math.min(255, v * shade));
      for (let x = column * WIDE; x < (column + 1) * WIDE; x++) data.set([r, g, b, 255], (y * w + x) * 4);
    }
  });
  const t = new DataTexture(data, w, h, RGBAFormat);
  t.colorSpace = SRGBColorSpace; t.wrapT = RepeatWrapping; t.repeat.set(1, 1 / 4); t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

/** The pictures of tools/wynn/sphere_art.py, by name: four to a row. */
const P = {
  ball: 0, cool: 1, yawn: 2, sideEye: 3, gopher: 4, eightBall: 5, fore: 6, loading: 7, shock: 8, love: 9, jackpot: 10, ace: 11, dice: 12, vegas: 13,
  judges: 14, drinksCart: 15, patience: 16, mulligan: 17, download: 18, missing: 19, news: 20, duck: 21, fairway: 22, witnesses: 23,
};
const ACROSS = 4;
/** What the Sphere does when nothing is happening, between long looks like a golf ball. */
const IDLE = [P.yawn, P.sideEye, P.cool, P.gopher, P.loading, P.eightBall, P.dice, P.vegas, P.drinksCart, P.patience, P.download, P.news, P.witnesses];
const LOST = [P.fore, P.shock, P.duck, P.witnesses, P.missing, P.fairway];

/** The screen is a picture of this many pixels a side, over 180 degrees each way, with one LED to every `PITCH` of them. */
const SCREEN = 672, PITCH = 7;
/** How much of it a picture covers, and the height on the ball that its middle sits at. */
const WIDE = SCREEN * 125 / 180, HIGH = SCREEN * 115 / 180, LIFT = (23 * Math.PI) / 180;

/** Wraps the screen round the side of the ball that faces the course, by angle, so that pictures foreshorten toward the edges. */
function wrap(g: BufferGeometry): void {
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!, r = (max.x - min.x) / 2, cx = min.x + r, cy = max.y - r, cz = (min.z + max.z) / 2, l = Math.hypot(cx, cz), fx = -cx / l, fz = -cz / l;
  const p = g.getAttribute('position'), uv = new Float32Array(p.count * 2), clamp = (v: number): number => Math.min(1, Math.max(0, v));
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) - cx, y = p.getY(i) - cy, z = p.getZ(i) - cz, n = Math.hypot(x, y, z);
    uv.set([clamp(0.5 + Math.atan2(x * fz - z * fx, x * fx + z * fz) / Math.PI), clamp(0.5 + (Math.asin(y / n) - LIFT) / Math.PI)], i * 2);
  }
  g.setAttribute('uv', new BufferAttribute(uv, 2));
}

/** The face of the screen, laid over whatever is showing: round lamps in rows, with dark between them. It stays put while the picture moves. */
function lamps(): HTMLCanvasElement {
  const tile = document.createElement('canvas'), face = document.createElement('canvas');
  tile.width = tile.height = PITCH; face.width = face.height = SCREEN;
  const t = tile.getContext('2d')!, f = face.getContext('2d')!, mid = PITCH / 2;
  t.fillStyle = 'rgba(8,10,14,0.55)'; t.fillRect(0, 0, PITCH, PITCH);
  t.globalCompositeOperation = 'destination-out'; t.beginPath(); t.arc(mid, mid, PITCH * 0.46, 0, Math.PI * 2); t.fill();
  f.fillStyle = f.createPattern(tile, 'repeat')!; f.fillRect(0, 0, SCREEN, SCREEN);
  return face;
}

/** The Sphere watches the golf: it passes its time as it pleases, and has something to say about most shots. */
function sphere(course: Course): { material: Material; show: () => void } {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = SCREEN;
  const pen = canvas.getContext('2d')!, pictures = new Image(), face = lamps();
  pen.fillStyle = '#d9dde0'; pen.fillRect(0, 0, SCREEN, SCREEN); pen.drawImage(face, 0, 0); pictures.src = './assets/wynn-sphere.webp';
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace; map.anisotropy = 8;
  /** Draws picture `i` as it moves: rocking, drifting and hopping a little. */
  const draw = (i: number, t: number): void => {
    if (!pictures.complete || !pictures.naturalWidth) return;
    const side = pictures.naturalWidth / ACROSS, sx = (i % ACROSS) * side, sy = Math.floor(i / ACROSS) * side;
    // The ground round the picture is the colour of its corner. The golf ball is all dimples, drawn big enough to fill the screen.
    const big = i === P.ball ? 1.45 : 1;
    pen.drawImage(pictures, sx + 2, sy + 2, 1, 1, 0, 0, SCREEN, SCREEN);
    pen.save();
    pen.translate(SCREEN / 2 + SCREEN * 0.035 * Math.sin(t * 0.8), SCREEN / 2 - SCREEN * 0.055 * Math.abs(Math.sin(t * 2.1)));
    pen.rotate(0.1 * Math.sin(t * 1.15) + 0.035 * Math.sin(t * 2.9));
    pen.drawImage(pictures, sx, sy, side, side, (-WIDE * big) / 2, (-HIGH * big) / 2, WIDE * big, HIGH * big);
    pen.restore();
    pen.drawImage(face, 0, 0);
    map.needsUpdate = true;
  };
  const now = (): number => performance.now() / 1000, pick = (from: number[]): number => from[Math.floor(Math.random() * from.length)];
  let remark = P.ball, until = 0, idle = P.ball, next = now() + 15;
  course.onShot = (v) => {
    const chosen = v.lost ? pick(LOST)
      : v.holed ? (v.over <= -2 ? P.ace : v.over === -1 ? P.jackpot : v.over === 0 ? P.cool : v.over === 1 ? pick([P.mulligan, P.sideEye]) : pick([P.judges, P.patience, P.yawn]))
        : v.onGreen ? (v.left < 2.5 ? P.love : null) : null;
    if (chosen !== null) { remark = chosen; until = now() + 14; }
  };
  let drawn = 0;
  const show = (): void => {
    const t = now();
    // Twelve pictures a second is plenty for a screen this far off.
    if (t - drawn < 1 / 12) return;
    drawn = t;
    // A golf ball for twenty seconds, then something else for twelve.
    if (t > next) { idle = idle === P.ball ? pick(IDLE) : P.ball; next = t + (idle === P.ball ? 20 : 12); }
    const i = t < until ? remark : idle;
    draw(i, t);
  };
  // The sun lights and shades it like any ball its size, and the screen's own glow keeps the picture readable on the shaded side.
  return { material: new MeshStandardMaterial({ map, color: 0x8c8c8c, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.65, roughness: 0.6, metalness: 0.15 }), show };
}

/** The clubhouse front that looks over the 18th: cream walls, tall bronze windows, a red awning and a terrace. */
function clubhouse(kit: Kit, course: Course): void {
  const wide = CLUB.z1 - CLUB.z0, deep = CLUB.x1 - CLUB.x0, floor = Math.min(...[CLUB.z0, (CLUB.z0 + CLUB.z1) / 2, CLUB.z1].map((z) => course.height(CLUB.x1, z)));
  // The kit's front faces +z: turned a quarter so that it faces east, over the course.
  kit.at((CLUB.x0 + CLUB.x1) / 2, floor, (CLUB.z0 + CLUB.z1) / 2, Math.PI / 2);
  kit.box(-wide / 2, wide / 2, -3, 4.5, -deep / 2, deep / 2, CREAM).box(-wide / 2 - 0.2, wide / 2 + 0.2, 4.4, 4.75, -deep / 2 - 0.2, deep / 2 + 0.2, TRIM);
  for (let x = -wide / 2 + 2; x <= wide / 2 - 2; x += 3.4) {
    kit.box(x - 1.15, x + 1.15, 0.15, 3, deep / 2, deep / 2 + 0.06, BRONZE).box(x - 1, x + 1, 0.25, 2.9, deep / 2 + 0.06, deep / 2 + 0.09, 0x18212a, 'glass');
  }
  // An upper floor set back behind a balustrade, under a low tiled roof.
  kit.box(-wide / 2 + 2, wide / 2 - 2, 4.75, 8.5, -deep / 2, deep / 2 - 2.5, STONE);
  for (let x = -wide / 2 + 4; x <= wide / 2 - 4; x += 3.4) kit.box(x - 0.8, x + 0.8, 5.2, 7.6, deep / 2 - 2.5, deep / 2 - 2.44, 0x18212a, 'glass');
  kit.box(-wide / 2, wide / 2, 5.55, 5.75, deep / 2 - 0.25, deep / 2 - 0.05, TRIM);
  for (let x = -wide / 2 + 0.3; x <= wide / 2 - 0.3; x += 1.2) kit.box(x - 0.08, x + 0.08, 4.75, 5.6, deep / 2 - 0.22, deep / 2 - 0.08, TRIM);
  kit.hip(wide - 3, deep - 1.5, 8.5, 10, wide - 8, 0, TILE);
  kit.faces([[[-wide / 2, 3.25, deep / 2 + 1.5], [wide / 2, 3.25, deep / 2 + 1.5], [wide / 2, 3.9, deep / 2 + 0.05], [-wide / 2, 3.9, deep / 2 + 0.05]]], RED);
}

/** The halfway house by the 10th tee. */
function teeHouse(kit: Kit, course: Course): void {
  const floor = footing(course, TEE_HOUSE.x, TEE_HOUSE.z + 3, 12);
  kit.at(TEE_HOUSE.x, floor, TEE_HOUSE.z, 0);
  kit.box(-6, 6, -2, 3, -3, 3, CREAM);
  kit.hip(13.4, 7.4, 3, 4.6, 0, 0, SLATE);
  for (const x of [-3.6, 3.6]) kit.window(x, 1, 3, 2, 1.4, false, [3, 2]);
}
