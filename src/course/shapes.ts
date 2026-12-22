export type Point = readonly [number, number];

/** Closed Catmull-Rom curve through the points, as a flat polyline [x0,z0,x1,z1,…]. */
export function closedCurve(points: readonly Point[], perSegment = 8): Float64Array {
  const n = points.length;
  const out = new Float64Array(n * perSegment * 2);
  let k = 0;
  for (let i = 0; i < n; i++) {
    const a = points[(i + n - 1) % n], b = points[i], c = points[(i + 1) % n], d = points[(i + 2) % n];
    for (let j = 0; j < perSegment; j++) {
      const t = j / perSegment, t2 = t * t, t3 = t2 * t;
      for (let axis = 0; axis < 2; axis++) {
        out[k++] = 0.5 * (2 * b[axis] + (c[axis] - a[axis]) * t
          + (2 * a[axis] - 5 * b[axis] + 4 * c[axis] - d[axis]) * t2
          + (3 * b[axis] - a[axis] - 3 * c[axis] + d[axis]) * t3);
      }
    }
  }
  return out;
}

/** Smooth open curve through the points, as a flat polyline. */
export function openCurve(points: readonly Point[], perSegment = 4): Float64Array {
  const n = points.length, out: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const b = points[i], c = points[i + 1], a = points[i - 1] ?? b, d = points[i + 2] ?? c, l = Math.hypot(c[0] - b[0], c[1] - b[1]);
    // Handles no longer than the piece they bend, so a sharp corner beside a long straight cannot loop.
    const pull = (p: Point, q: Point): [number, number] => { const dx = (q[0] - p[0]) / 2, dz = (q[1] - p[1]) / 2, k = Math.min(1, l / (Math.hypot(dx, dz) + 1e-9)); return [dx * k, dz * k]; };
    const u = pull(a, c), v = pull(b, d);
    for (let j = 0; j < perSegment; j++) {
      const t = j / perSegment, t2 = t * t, t3 = t2 * t;
      for (const k of [0, 1] as const) out.push((2 * t3 - 3 * t2 + 1) * b[k] + (t3 - 2 * t2 + t) * u[k] + (3 * t2 - 2 * t3) * c[k] + (t3 - t2) * v[k]);
    }
  }
  out.push(points[n - 1][0], points[n - 1][1]);
  return Float64Array.from(out);
}

/** Signed distance to a closed polyline: positive inside. */
export function signedDistance(poly: Float64Array, x: number, z: number): number {
  let best = Infinity, inside = false;
  const n = poly.length;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
    const ax = poly[j], az = poly[j + 1], bx = poly[i], bz = poly[i + 1];
    const ex = bx - ax, ez = bz - az, px = x - ax, pz = z - az;
    const t = Math.max(0, Math.min(1, (px * ex + pz * ez) / (ex * ex + ez * ez + 1e-12)));
    const dx = px - t * ex, dz = pz - t * ez;
    const d = dx * dx + dz * dz;
    if (d < best) best = d;
    if ((az > z) !== (bz > z) && x < (ex * (z - az)) / ez + ax) inside = !inside;
  }
  return inside ? Math.sqrt(best) : -Math.sqrt(best);
}

export function smoothstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

function hash(x: number, z: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth value noise in [-1, 1]. */
export function noise(x: number, z: number): number {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return 2 * mix(mix(a, b, u), mix(c, d, u), v) - 1;
}
export function fbm(x: number, z: number, octaves = 4): number {
  let sum = 0, amp = 0.5;
  for (let i = 0; i < octaves; i++) { sum += amp * noise(x, z); x = x * 2.03 + 17.1; z = z * 2.03 - 9.7; amp *= 0.5; }
  return sum;
}
