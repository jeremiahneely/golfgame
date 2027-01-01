import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import type { Course } from '../../course/course';
import { fbm } from '../../course/shapes';
import { rng } from '../../physics/types';
import { boulder, createCascades, waterfall } from '../../render/cascade';

/**
 * The waterfall behind the 18th green: a cliff of layered rock, 100 ft wide, with water coming down it ledge by ledge.
 * The survey has the shape of the ground there (a shelf some 10 m above the pool), so the rock is laid on that.
 */
const WEST = -272, EAST = -216, STEP = 0.8, FOOT = -0.9;
/** The heights of the ledges, as parts of the way from the pool to the lip. */
const LEDGES = [0, 0.3, 0.55, 0.78, 1];

/** Going south from the shelf, the last spot before the ground drops below `y`, at `x`: never further out than the pool's head. */
function front(course: Course, x: number, y: number): number {
  let z = -108;
  while (z < -82 && course.height(x, z + 0.4) >= y) z += 0.4;
  return z;
}

/** For each column across the cliff: the height of its lip, and how far south each ledge's face stands. */
function columns(course: Course): { x: number; top: number; z: number[] }[] {
  const n = Math.round((EAST - WEST) / STEP) + 1, raw = Array.from({ length: n }, (_, i) => {
    const x = WEST + i * STEP, end = Math.min(1, Math.min(x - WEST, EAST - x) / 9);
    const top = 2.5 + (10.4 - 2.5) * end ** 0.6 + (fbm(x * 0.23, 7.7, 2) - 0.5) * 1.6;
    // The foot stands where the ground meets the pool, and each layer above it steps back, but never behind the ground.
    const foot = front(course, x, 1.5);
    return { x, top, z: LEDGES.slice(0, -1).map((k, j) => Math.max(foot - j * 1.9, front(course, x, Math.min(top - 0.6, 0.3 + k * top)) + 0.4)) };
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
    const y0 = k ? LEDGES[k] * c.top : FOOT, y1 = LEDGES[k + 1] * c.top, lumpy = 0.5 + fbm(c.x * 0.31, k * 9.1, 3) * 1.6;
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
      tint.set(band < 0.42 ? '#96806a' : band < 0.5 ? '#bd9a76' : band < 0.58 ? '#d4bb9c' : '#aa9886').multiplyScalar((0.8 + speck * 0.45) * (y < 0.7 ? 0.5 : 1));
      for (let k = 0; k < 3; k++) colour.push(tint.r, tint.g, tint.b);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(colour), 3)); g.computeVertexNormals();
  const mesh = new Mesh(g, new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true, side: DoubleSide }));
  mesh.castShadow = mesh.receiveShadow = true; return mesh;
}

/** Where the water comes over: [from, to] across the course's x, and how far out it is thrown. */
const STREAMS: [number, number, number, number][] = [
  // [from, to, how far out it is thrown, how many ledges it comes down]. The main fall is a ragged curtain of strands.
  [-258.4, -256.6, 0.35, 3], [-256.8, -253.9, 0.5, 4], [-254.6, -253.4, 0.75, 4], [-253, -250.4, 0.35, 4], [-250.9, -249.9, 0.6, 3],
  [-248.6, -245.6, 0.55, 4], [-246.2, -244.9, 0.85, 4], [-244.6, -241.9, 0.4, 4], [-242.6, -241.2, 0.7, 3], [-240.6, -237.6, 0.5, 4],
  [-238.4, -237.2, 0.8, 2], [-236.4, -234.4, 0.35, 3],
  // And thin spills at the sides.
  [-263.4, -262.4, 0.25, 4], [-229.4, -228.6, 0.25, 3],
];

/** One stream: level along each ledge, then a thrown sheet down to the next, widening as it goes. */
function stream(cols: Column[], from: number, to: number, out: number, ledges: number, seed: number): BufferGeometry {
  const random = rng(seed), wide = Math.max(3, Math.round((to - from) / 0.25)), position: number[] = [], uv: number[] = [], index: number[] = [];
  const along: [number, number][][] = [];
  for (let j = 0; j <= wide; j++) {
    const x = from + ((to - from) * j) / wide, i = Math.max(0, Math.min(cols.length - 2, Math.floor((x - WEST) / STEP))), t = (x - cols[i].x) / STEP;
    const a = profile(cols[i]), b = profile(cols[i + 1]), at = (r: number): [number, number] => [a[r][0] + (b[r][0] - a[r][0]) * t, a[r][1] + (b[r][1] - a[r][1]) * t];
    const path: [number, number][] = [], lip = at(ledges * 4 - 1), throwing = out * (0.8 + random() * 0.4);
    path.push([lip[0] + 0.2, lip[1] - 2], [lip[0] + 0.25, lip[1]], [lip[0] + 0.18, lip[1] + 0.5]);
    for (let k = ledges - 1; k >= 0; k--) {
      const top = at(k * 4 + 3), low = at(k * 4), edge = path[path.length - 1];
      // A short arc out from the edge, then down the face, kept clear of the rock.
      // Ragged: no two threads of a strand are thrown alike.
      const clear = Math.max(edge[1], low[1] + 0.9) + throwing * (0.75 + random() * 0.5);
      for (const s of [0.15, 0.35, 0.6, 1]) path.push([edge[0] + (low[0] + 0.25 - edge[0]) * s, edge[1] + (clear - edge[1]) * Math.sqrt(s)]);
      if (k) { const next = at(k * 4 - 1); path.push([next[0] + 0.22, Math.max(clear, next[1] + 0.4)], [next[0] + 0.18, Math.max(clear + 0.5, next[1] + 1)]); }
      else path.push([FOOT + 0.2, Math.max(clear + 0.3, top[1] + 1)]);
    }
    along.push(path);
  }
  const rows = along[0].length, mid = (from + to) / 2;
  for (let r = 0; r < rows; r++) {
    for (let j = 0, run = 0; j <= wide; j++) {
      // Each strand spreads as it comes down.
      const [y, z] = along[j][r], x = from + ((to - from) * j) / wide, spread = 1 + 0.7 * (r / rows) ** 1.5;
      run = 0; for (let q = 1; q <= r; q++) run += Math.hypot(along[j][q][0] - along[j][q - 1][0], along[j][q][1] - along[j][q - 1][1]);
      position.push(mid + (x - mid) * spread, y - (j === 0 || j === wide ? 0.1 : 0), z); uv.push((x - from) * 3.5 + seed, run * 0.55);
      if (r && j) { const o = r * (wide + 1) + j; index.push(o - wide - 2, o - wide - 1, o, o - wide - 2, o, o - 1); }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setIndex(index); g.computeVertexNormals();
  return g;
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
  const group = new Group(), cols = columns(course), flow = { value: 0 }, water = waterfall(flow);
  group.add(cliff(cols), boulders(cols));
  STREAMS.forEach(([from, to, out, ledges], i) => {
    const mesh = new Mesh(stream(cols, from, to, out, ledges, 11 + i), water);
    mesh.renderOrder = 3; mesh.onBeforeRender = () => { flow.value = (performance.now() / 1000) % 1000; };
    group.add(mesh);
  });
  // Mist where it lands.
  const mist = [-252, -242].map((x) => { const c = cols[Math.round((x - WEST) / STEP)]; return { x, z: c.z[0] + 1.6, level: -0.4, tall: 1.1, wide: 3.5 }; });
  group.add(createCascades(course, [], mist));
  return group;
}
