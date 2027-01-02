import { BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from 'three';
import type { Course } from '../../course/course';
import { fbm } from '../../course/shapes';
import { rng } from '../../physics/types';
import { boulder, createCascades, silk } from '../../render/cascade';

/**
 * The waterfall behind the 18th green: a cliff of layered rock, 100 ft wide, with water coming down it ledge by ledge.
 * The survey has the shape of the ground there (a shelf some 10 m above the pool), so the rock is laid on that.
 */
const WEST = -272, EAST = -216, STEP = 0.8, FOOT = -0.9;
/** The heights of the ledges, as parts of the way from the pool to the lip. */
const LEDGES = [0, 0.15, 0.29, 0.43, 0.57, 0.71, 0.85, 1];
const TIERS = LEDGES.length - 1;

/** Going south from the shelf, the last spot before the ground drops below `y`, at `x`: never further out than the pool's head. */
function front(course: Course, x: number, y: number): number {
  let z = -108;
  while (z < -82 && course.height(x, z + 0.4) >= y) z += 0.4;
  return z;
}

/** For each column across the cliff: the height of its lip, and how far south each ledge's face stands. */
function columns(course: Course): { x: number; top: number; h: number[]; z: number[] }[] {
  const n = Math.round((EAST - WEST) / STEP) + 1, raw = Array.from({ length: n }, (_, i) => {
    const x = WEST + i * STEP, end = Math.min(1, Math.min(x - WEST, EAST - x) / 9);
    const top = 2.5 + (10.4 - 2.5) * end ** 0.6 + (fbm(x * 0.23, 7.7, 2) - 0.5) * 1.6;
    // The foot stands where the ground meets the pool, and each layer above it steps back, but never behind the ground.
    const foot = front(course, x, 1.5);
    // The height of each lip, never quite level with its neighbours'.
    const h = LEDGES.map((k, j) => k * top + (j && j < TIERS ? (fbm(x * 0.33, j * 5.7, 2) - 0.5) * 1.9 : 0));
    return { x, top, h, z: LEDGES.slice(0, -1).map((k, j) => Math.max(foot - j * 1.1, front(course, x, Math.min(top - 0.6, 0.3 + k * top)) + 0.4)) };
  });
  // The survey's edge is ragged: each face takes the average of its neighbours.
  return raw.map((c, i) => ({ ...c, z: c.z.map((_, k) => {
    const near = raw.slice(Math.max(0, i - 5), i + 6).map((o) => o.z[k]);
    return Math.max(c.z[k], near.reduce((a, b) => a + b, 0) / near.length) + 0.3;
  }) }));
}

type Column = ReturnType<typeof columns>[number];

/** The face of one column as (height, south) pairs from the pool up: a wall and a ledge for each layer. */
function profile(c: Column): [number, number][] {
  const out: [number, number][] = [];
  c.z.forEach((z, k) => {
    // The rock only ever stands out from the ground, and no face stands south of the one under it unless the ground does.
    const y0 = k ? c.h[k] : FOOT, y1 = c.h[k + 1], lumpy = 0.5 + fbm(c.x * 0.31, k * 9.1, 3) * 1.6;
    const south = Math.max(z + 0.5, Math.min(z + lumpy, k ? out[out.length - 1][1] - 0.4 : Infinity));
    for (let i = 0; i <= 3; i++) out.push([y0 + ((y1 - y0) * i) / 3, south - (i / 3) * 0.35]);
  });
  // Back over the lip to the shelf behind.
  out.push([c.top + 0.1, out[out.length - 1][1] - 3], [c.top - 1.5, out[out.length - 1][1] - 6]);
  return out;
}

function cliff(cols: Column[]): Mesh {
  const faces = cols.map(profile), rows = faces[0].length, position: number[] = [], colour: number[] = [], tint = new Color();
  const corner = (i: number, j: number): number[] => {
    const [y, z] = faces[i][j], x = cols[i].x;
    return [x + (fbm(x * 0.9, y * 0.9, 2) - 0.5) * 0.7, y + (fbm(x * 0.5 + 40, y * 2 + z, 2) - 0.5) * 0.45, z + fbm(x * 0.8, y * 1.3 + 11, 3) * 0.9];
  };
  for (let i = 0; i + 1 < cols.length; i++) for (let j = 0; j + 1 < rows; j++) {
    const a = corner(i, j), b = corner(i + 1, j), c = corner(i + 1, j + 1), d = corner(i, j + 1);
    for (const tri of [[a, b, c], [a, c, d]]) {
      position.push(...tri.flat());
      // Bands of tan, rust and grey stone, dark where the pool wets it.
      const y = (tri[0][1] + tri[1][1] + tri[2][1]) / 3, x = tri[0][0], band = fbm(x * 0.07, y * 1.1, 3), speck = fbm(x * 1.7, y * 1.7 + 3, 2);
      tint.set(band < 0.42 ? '#96806a' : band < 0.5 ? '#bd9a76' : band < 0.58 ? '#d4bb9c' : '#aa9886').multiplyScalar((0.8 + speck * 0.45) * (y < 0.7 ? 0.5 : x > -260 && x < -233 ? 0.62 : 1));
      for (let k = 0; k < 3; k++) colour.push(tint.r, tint.g, tint.b);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(colour), 3)); g.computeVertexNormals();
  const mesh = new Mesh(g, new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true, side: DoubleSide }));
  mesh.castShadow = mesh.receiveShadow = true; return mesh;
}

/** Where the water comes over: [from, to] across the course's x, and how far out it is thrown. */
const SHEETS: [number, number, number][] = [
  // Three broad curtains lapping over each other, thinner veils thrown further in front of them, and spills at the sides.
  [-258.8, -249.6, 0.35], [-252.4, -242.4, 0.4], [-245, -234.2, 0.35],
  [-256.5, -252.5, 0.85], [-249.5, -244, 0.95], [-241.5, -237, 0.8],
  [-264, -262.2, 0.25], [-230.2, -228.4, 0.25],
];

/** One point down a sheet: where it is, and how near it is to landing (0 at a lip, 1 where it hits; below 0, thinner). */
interface Drop { y: number; z: number; foam: number }

function geometry(rows: { x: number; y: number; z: number; u: number; run: number; foam: number }[][], seed: number): BufferGeometry {
  const position: number[] = [], normal: number[] = [], fall: number[] = [], index: number[] = [], wide = rows[0].length - 1;
  rows.forEach((row, r) => row.forEach((p, j) => {
    position.push(p.x, p.y, p.z); normal.push(0, 0.7, 0.714); fall.push(p.u, p.x + seed * 13.7, p.run, p.foam);
    if (r && j) { const o = r * (wide + 1) + j; index.push(o - wide - 2, o - wide - 1, o, o - wide - 2, o, o - 1); }
  }));
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3)); g.setAttribute('aFall', new BufferAttribute(new Float32Array(fall), 4)); g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}

/** One curtain: level along each ledge, then thrown in an arc down to the next, breaking white where it lands. */
function curtain(cols: Column[], from: number, to: number, out: number, seed: number): BufferGeometry {
  const wide = Math.max(4, Math.round((to - from) / 0.35)), along: Drop[][] = [];
  for (let j = 0; j <= wide; j++) {
    const x = from + ((to - from) * j) / wide, i = Math.max(0, Math.min(cols.length - 2, Math.floor((x - WEST) / STEP))), t = (x - cols[i].x) / STEP;
    const a = profile(cols[i]), b = profile(cols[i + 1]), at = (r: number): [number, number] => [a[r][0] + (b[r][0] - a[r][0]) * t, a[r][1] + (b[r][1] - a[r][1]) * t];
    const lip = at(TIERS * 4 - 1), path: Drop[] = [{ y: lip[0] - 0.1, z: lip[1] - 1.2, foam: -1 }, { y: lip[0] + 0.18, z: lip[1], foam: -0.6 }];
    for (let k = TIERS - 1; k >= 0; k--) {
      const low = at(k * 4), edge = path[path.length - 1];
      // Thin where it lies on a ledge, so that the lips do not draw lines across the fall.
      // No two threads are thrown alike, and each stays clear of the rock.
      const clear = Math.max(edge.z, low[1] + 0.5) + out * (0.5 + fbm(x * 1.4 + seed, k * 3.3, 2));
      for (const q of [0.2, 0.45, 0.72, 1]) path.push({ y: edge.y + (low[0] + 0.15 - edge.y) * q * q, z: edge.z + (clear - edge.z) * Math.sqrt(q), foam: q * q * Math.max(0, Math.min(0.85, fbm(x * 1.1 + seed, k * 2.1, 2) * 3 - 1)) });
      if (k) { const next = at(k * 4 - 1); path.push({ y: next[0] + 0.14, z: Math.max(clear + 0.15, next[1] + 0.3), foam: -0.6 }); }
      else path.push({ y: FOOT + 0.3, z: clear + 0.2, foam: 1 });
    }
    along.push(path);
  }
  const run = along.map(() => 0);
  return geometry(along[0].map((_, r) => along.map((path, j) => {
    const p = path[r];
    if (r) run[j] += Math.hypot(p.y - path[r - 1].y, p.z - path[r - 1].z);
    return { x: from + ((to - from) * j) / wide, y: p.y, z: p.z, u: j / wide, run: run[j], foam: p.foam };
  })), seed);
}

/** White water lying on the pool where the curtain lands, spreading outward. */
function froth(cols: Column[], from: number, to: number): BufferGeometry {
  const wide = Math.round((to - from) / 0.5);
  return geometry([0, 1, 2, 3, 4].map((r) => Array.from({ length: wide + 1 }, (_, j) => {
    const x = from + ((to - from) * j) / wide, c = cols[Math.round((x - WEST) / STEP)], out = r / 4;
    // Across the sheet's soft edges here is from the rock out to open water, and into the ends.
    const end = Math.min(1, Math.min(j, wide - j) / 5);
    return { x, y: -0.42 - r * 0.004, z: c.z[0] + 0.3 + out * (2.6 + fbm(x * 0.6, 3, 2) * 2), u: (0.15 + out * 0.85) * end, run: out * 5, foam: 1 - out * 0.65 };
  })), 5);
}

/** A soft ragged puff, for the mist at the foot. */
function puff(seed: number): CanvasTexture {
  const size = 64, canvas = document.createElement('canvas'), g = (canvas.width = canvas.height = size, canvas.getContext('2d')!), random = rng(seed);
  for (let i = 0; i < 26; i++) {
    const x = size / 2 + (random() - 0.5) * size * 0.5, y = size / 2 + (random() - 0.5) * size * 0.35, r = size * (0.08 + random() * 0.17), soft = g.createRadialGradient(x, y, 0, x, y, r);
    soft.addColorStop(0, 'rgba(255,255,255,0.3)'); soft.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = soft; g.fillRect(0, 0, size, size);
  }
  const t = new CanvasTexture(canvas); t.colorSpace = SRGBColorSpace; return t;
}

function mist(cols: Column[]): Sprite[] {
  const random = rng(81), looks = [puff(3), puff(9)].map((map) => new SpriteMaterial({ map, color: '#dde6ec', transparent: true, opacity: 0.38, depthWrite: false }));
  return Array.from({ length: 11 }, (_, i) => {
    const x = -257 + i * 2.2 + random(), z = cols[Math.round((x - WEST) / STEP)].z[0] + 1.2 + random() * 1.4, s = 2.6 + random() * 2.4, sprite = new Sprite(looks[i % 2]);
    sprite.renderOrder = 4;
    sprite.onBeforeRender = () => {
      const t = performance.now() / 1000 + i * 1.9, pulse = 1 + 0.12 * Math.sin(t * 1.3);
      sprite.position.set(x + Math.sin(t * 0.4) * 0.3, 0.1 + 0.25 * Math.sin(t * 0.9), z); sprite.scale.set(s * pulse, s * 0.62 * pulse, 1); sprite.updateMatrixWorld();
    };
    sprite.position.set(x, 0.1, z); sprite.scale.set(s, s * 0.62, 1);
    return sprite;
  });
}

/** Boulders in the pool at the foot and heaped at both ends. */
function boulders(cols: Column[]): InstancedMesh {
  const random = rng(35), placed: { m: Matrix4; c: Color }[] = [];
  const put = (x: number, y: number, z: number, r: number) => {
    const q = new Quaternion().setFromAxisAngle(new Vector3(random() - 0.5, random() + 0.3, random() - 0.5).normalize(), random() * 6.283);
    placed.push({ m: new Matrix4().compose(new Vector3(x, y, z), q, new Vector3(r * (0.9 + random() * 0.6), r * (0.5 + random() * 0.4), r)), c: new Color(['#c3a88b', '#a8978a', '#cfb596', '#937d68'][(random() * 4) | 0]).multiplyScalar(0.75 + random() * 0.35) });
  };
  for (let i = 0; i < 70; i++) { const c = cols[(random() * cols.length) | 0]; put(c.x + random() - 0.5, -0.5 + random() * 0.35, c.z[0] + 0.6 + random() * 2.2, 0.3 + random() ** 2 * 1.1); }
  for (const c of [...cols.slice(0, 9), ...cols.slice(-9)]) for (let i = 0; i < 3; i++) put(c.x + random() - 0.5, random() * c.top * 0.8, c.z[i] + random() - 0.3, 0.7 + random() * 1.1);
  const mesh = new InstancedMesh(boulder(1), new MeshStandardMaterial({ roughness: 0.92, flatShading: true }), placed.length);
  placed.forEach(({ m, c }, i) => { mesh.setMatrixAt(i, m); mesh.setColorAt(i, c); }); mesh.castShadow = mesh.receiveShadow = true; mesh.computeBoundingSphere();
  return mesh;
}

export function falls(course: Course): Group {
  const group = new Group(), cols = columns(course), flow = { value: 0 }, water = silk(flow);
  group.add(cliff(cols), boulders(cols));
  [froth(cols, -262, -231), ...SHEETS.map(([from, to, out], i) => curtain(cols, from, to, out, 11 + i))].forEach((g, i) => {
    const mesh = new Mesh(g, water);
    mesh.renderOrder = 3 + i * 0.01; mesh.onBeforeRender = () => { flow.value = (performance.now() / 1000) % 1000; };
    group.add(mesh);
  });
  group.add(...mist(cols));
  // Drops thrown up where it lands.
  group.add(createCascades(course, [], [-252, -242].map((x) => ({ x, z: cols[Math.round((x - WEST) / STEP)].z[0] + 1.6, level: -0.4, tall: 1.1, wide: 3.5 }))));
  return group;
}
