import { Quaternion, Vector3 } from 'three';

/**
 * Two full swings, driver and iron, each a table of moments. Hips and chest follow published averages of tour players: turns, bends
 * and side bends from Sportsbox AI, sway from GEARS. The arms, wrists and club between them are solved offline by tools/swing/solve.py,
 * which looks for the smoothest motion that keeps every joint within a person's range, the lead arm straight to the ball and the
 * shaft on plane. Neither is any one player's swing. Each row holds, in order:
 *
 * the moment, in hundredths of a second (the top is at 90 and the ball at 121);
 * pelvis turn, bend and side bend, in degrees, open to the target and leaning toward it being positive;
 * how far the hips have moved toward the target, up and toward the ball, in inches;
 * chest turn, bend and side bend;
 * where the lead arm points from shoulder to wrist, and how long it is, with 1 when straight;
 * the club's rotation from hanging straight down;
 * where the lead and the trail collarbones point, seen from the chest;
 * and how far each elbow points out and forward from hanging.
 */
export const TOP = 90, IMPACT = 121, RATE = 100, FRAMES = 242;
/** The driver is swept up off its tee from a wide stance; an iron stands steeper, stops shorter and strikes down with the hands ahead. */
export type Swing = 'driver' | 'iron';
const KEYS: Record<Swing, number[][]> = {
  driver: [
// driver begins
  [0,  0, 20, -0.9,  0, 0, 0,  4, 33, -9,  -0.043, -0.976, 0.214,  0.996,  -0.3395, 0.0094, 0.017, 0.9404,  0.984, 0.079, -0.16,  -0.903, -0.18, 0.39,  0.34, 0.65, 0, -0.01],
  [12,  -2, 20, -0.3,  -0.3, 0, 0,  0, 33, -7,  -0.11, -0.965, 0.237,  0.996,  -0.3402, 0.0471, -0.0787, 0.9359,  0.979, 0.104, -0.174,  -0.949, -0.093, 0.3,  0.45, 0.69, -0.02, 0.04],
  [25,  -8, 19.9, 1.8,  -0.8, 0, 0,  -14, 34, 1,  -0.333, -0.933, 0.132,  0.999,  -0.2851, -0.0638, -0.2212, 0.9304,  0.996, 0.09, -0.023,  -0.979, -0.065, 0.195,  0.1, 0.26, -0.11, 0.02],
  [42,  -24, 19.1, 6.3,  -1.2, -0.1, -0.1,  -42, 30, 16,  -0.779, -0.625, 0.051,  0.998,  -0.4165, -0.6072, -0.4342, 0.519,  1, 0.02, 0.01,  -0.997, -0.012, -0.07,  -0.64, -0.2, 0.53, 0.02],
  [58,  -37, 17, 9,  -1.2, -0.3, -0.2,  -71, 18, 29,  -0.957, -0.15, -0.248,  0.996,  -0.5352, -0.4679, -0.7024, 0.0364,  0.999, -0.041, -0.025,  -0.992, -0.004, -0.127,  0.07, 0.03, 0.73, 0.07],
  [74,  -44, 15.1, 10.3,  -1, -0.5, -0.3,  -88, 8, 33,  -0.8, 0.283, -0.53,  0.995,  -0.4566, -0.1602, -0.808, -0.3362,  0.995, -0.022, 0.093,  -0.989, -0.025, -0.147,  -0.03, -0.02, 1.01, 0.22],
  [90,  -46, 14.8, 10.8,  -0.6, -0.8, -0.4,  -95, 4, 34,  -0.615, 0.5, -0.61,  0.992,  -0.2922, -0.0119, -0.7758, -0.5591,  0.987, 0.008, 0.163,  -0.982, -0.159, -0.107,  0.15, 0.16, 1.49, 0.07],
  [97,  -36, 16.9, 10.8,  -0.2, -1.2, -0.5,  -90, 7, 33,  -0.683, 0.463, -0.565,  0.993,  -0.3402, -0.0778, -0.7893, -0.5052,  0.991, -0.013, 0.137,  -0.979, -0.079, -0.189,  0.07, 0.1, 1.12, 0.28],
  [104,  -12, 21.2, 6.3,  0.5, -1.6, -0.6,  -67, 20, 28,  -0.861, 0.31, -0.404,  0.995,  -0.4293, -0.2531, -0.7813, -0.3758,  0.955, -0.049, 0.293,  -0.944, 0.004, -0.33,  -0.01, -0.02, 0.87, 0.58],
  [109,  7, 22.2, 0.1,  1.1, -1.7, -0.6,  -40, 30, 17,  -0.985, 0.021, -0.17,  0.998,  -0.4952, -0.4409, -0.7352, -0.1407,  0.9, -0.068, 0.431,  -0.933, 0.103, -0.344,  -0.02, -0.11, 0.82, 0.6],
  [113,  20, 20.3, -4.2,  1.6, -1.6, -0.6,  -18, 34, 4,  -0.938, -0.346, 0.022,  0.995,  -0.5345, -0.4936, -0.6489, 0.2226,  0.897, -0.01, 0.442,  -0.934, 0.196, -0.298,  0.02, 0.44, 0.67, 0.38],
  [117,  31, 15.6, -8.1,  2, -1.2, -0.3,  5, 33, -9,  -0.656, -0.737, 0.163,  0.996,  -0.4145, -0.4302, -0.4182, 0.6843,  0.929, 0.093, 0.359,  -0.967, 0.217, -0.132,  -0.75, 1.78, 0.47, 0.12],
  [121,  40, 9.8, -9.4,  2.5, -0.7, 0.2,  24, 29, -20,  -0.148, -0.961, 0.232,  0.999,  -0.3323, 0.0152, 0.0083, 0.943,  0.964, 0.216, 0.156,  -0.98, 0.113, 0.162,  -0.29, 0.92, -0.05, 0.2],
  [125,  49.5, 4.3, -9.5,  2.9, -0.5, 0.5,  43, 20, -27,  0.366, -0.885, 0.287,  0.999,  -0.4706, 0.4815, 0.3812, 0.6335,  0.945, 0.297, -0.139,  -0.916, -0.04, 0.4,  -0.97, -0.23, -0.39, 1.08],
  [130,  62, -0.5, -7.6,  3.4, -0.3, 0.9,  64, 9, -29,  0.824, -0.498, 0.271,  0.986,  -0.6469, 0.5247, 0.5527, 0.028,  0.872, 0.236, -0.428,  -0.89, -0.065, 0.452,  -0.71, -0.28, -0.9, 1.8],
  [138,  81, -4.6, -2.7,  4.6, -0.1, 1.5,  94, -6, -23,  0.975, -0.003, -0.223,  0.912,  -0.6577, 0.2142, 0.5473, -0.4711,  0.854, -0.009, -0.52,  -0.896, 0.025, 0.443,  -0.33, 0.25, -0.65, 0.84],
  [150,  95, -4.9, 1.9,  5.8, 0.2, 2.3,  122, -8, -10,  0.678, 0.285, -0.677,  0.915,  -0.4952, -0.2394, 0.7163, -0.4293,  0.853, -0.103, -0.511,  -0.904, 0.062, 0.422,  -0.53, 0.13, -0.59, 0.39],
  [170,  101, -3.2, 4.7,  6.8, 0.6, 3,  129, -2, -1,  0.414, 0.611, -0.675,  0.771,  -0.3515, -0.6568, 0.6667, -0.0223,  0.853, -0.12, -0.508,  -0.911, -0.072, 0.406,  -0.36, 0.1, -0.19, 0.71],
  [200,  102, -1.9, 5.5,  7.1, 0.6, 3.2,  130, 1, 2,  0.258, 0.801, -0.541,  0.643,  -0.2216, -0.8129, 0.5268, -0.1121,  0.855, -0.362, -0.372,  -0.968, -0.107, 0.226,  -0.34, 0.39, -0.54, 1.13],
  [241,  102, -1.9, 5.5,  7.1, 0.6, 3.2,  130, 1, 3,  0.256, 0.807, -0.532,  0.655,  -0.2261, -0.8086, 0.532, -0.1094,  0.853, -0.203, -0.48,  -0.987, -0.076, 0.139,  -0.34, 0.39, -0.54, 1.14],
// driver ends
  ],
  iron: [
// iron begins
  [0,  0, 24, 0,  0, 0, 0,  3, 38, -7,  -0.095, -0.993, 0.068,  0.995,  -0.2466, -0.0034, -0.0244, 0.9688,  0.985, 0.095, -0.147,  -0.924, -0.176, 0.341,  0.12, 1.19, -0.01, -0.01],
  [12,  -2, 24, 0.8,  -0.2, 0, 0,  0, 38, -5,  -0.135, -0.987, 0.081,  0.995,  -0.2458, 0.0247, -0.0991, 0.9639,  0.985, 0.085, -0.147,  -0.947, -0.122, 0.296,  0.13, 1.26, 0.02, 0.02],
  [25,  -8, 23.8, 3.2,  -0.5, 0, 0,  -14, 38, 4,  -0.365, -0.931, -0.001,  0.999,  -0.2049, -0.0091, -0.2378, 0.9494,  0.996, 0.076, 0.046,  -0.979, -0.055, 0.195,  0.12, 0.66, -0.17, 0.03],
  [42,  -23, 22.6, 8.3,  -0.7, -0.1, -0.1,  -40, 33, 19,  -0.785, -0.619, 0.038,  0.999,  -0.406, -0.5899, -0.4462, 0.5367,  0.999, 0.005, 0.05,  -0.997, -0.01, -0.081,  -0.62, -0.24, 0.56, 0.08],
  [58,  -35, 20.2, 11.4,  -0.7, -0.3, -0.2,  -68, 21, 32,  -0.96, -0.151, -0.237,  0.996,  -0.5355, -0.4721, -0.6987, 0.0461,  0.998, -0.026, 0.052,  -0.994, 0, -0.112,  0.06, 0.03, 0.81, 0.09],
  [74,  -42, 17.5, 12.8,  -0.5, -0.5, -0.3,  -84, 10, 35,  -0.831, 0.26, -0.492,  0.995,  -0.4755, -0.1749, -0.8087, -0.2987,  0.987, -0.014, 0.161,  -0.992, -0.023, -0.12,  -0.02, -0.02, 1, 0.28],
  [90,  -44, 17.1, 13.4,  -0.2, -0.7, -0.4,  -90, 6, 36,  -0.69, 0.451, -0.566,  0.992,  -0.319, -0.0271, -0.8122, -0.4876,  0.985, 0.046, 0.168,  -0.985, -0.127, -0.119,  0.17, 0.19, 1.17, 0.21],
  [97,  -34, 20.3, 13.1,  0.1, -1.1, -0.5,  -84, 9, 36,  -0.74, 0.435, -0.512,  0.993,  -0.381, -0.0743, -0.8141, -0.432,  0.983, -0.02, 0.181,  -0.98, -0.052, -0.19,  0.05, 0.05, 0.87, 0.54],
  [104,  -11, 25.6, 7.5,  0.8, -1.4, -0.6,  -63, 22, 31,  -0.884, 0.318, -0.344,  0.995,  -0.4676, -0.2621, -0.7592, -0.3692,  0.936, -0.06, 0.346,  -0.947, 0.012, -0.32,  -0.01, 0.03, 0.96, 0.59],
  [109,  7.5, 26.7, 0.2,  1.3, -1.5, -0.6,  -36, 33, 19,  -0.993, 0.053, -0.108,  0.998,  -0.5306, -0.4445, -0.7076, -0.1419,  0.893, -0.074, 0.444,  -0.923, 0.122, -0.366,  -0.03, -0.16, 1, 0.53],
  [113,  20, 24.2, -5.1,  1.7, -1.3, -0.6,  -14, 37, 6,  -0.947, -0.317, 0.047,  0.999,  -0.5275, -0.4743, -0.6614, 0.2438,  0.893, -0.011, 0.45,  -0.915, 0.239, -0.324,  0.02, 0.37, 0.73, 0.3],
  [117,  30.5, 18.8, -8.6,  2.2, -0.9, -0.3,  7, 37, -8,  -0.689, -0.717, 0.107,  0.999,  -0.3965, -0.3984, -0.4523, 0.6924,  0.906, 0.107, 0.409,  -0.955, 0.256, -0.147,  0.84, 0.9, 0.47, 0.14],
  [121,  39.5, 12.5, -10.1,  2.7, -0.5, 0.2,  26, 33, -20,  -0.207, -0.973, 0.104,  1.002,  -0.2356, -0.0083, -0.039, 0.971,  0.937, 0.237, 0.256,  -0.979, 0.122, 0.165,  0, 0.54, 0.07, 0.19],
  [125,  49, 6.5, -10.3,  3.1, -0.3, 0.5,  44, 24, -28,  0.278, -0.941, 0.192,  0.997,  -0.3811, 0.4405, 0.3702, 0.7236,  0.959, 0.285, -0.004,  -0.914, -0.05, 0.402,  -1.95, 0.28, -0.18, 1.03],
  [130,  61, 1.3, -8.4,  3.5, -0.1, 0.9,  65, 11, -31,  0.765, -0.589, 0.262,  0.988,  -0.601, 0.5602, 0.554, 0.1341,  0.922, 0.207, -0.326,  -0.891, -0.082, 0.447,  -0.99, -0.88, -1.05, 1.83],
  [138,  80, -3.4, -3.6,  4.3, 0.1, 1.5,  94, -5, -26,  0.985, -0.041, -0.169,  0.936,  -0.6522, 0.2888, 0.5802, -0.3933,  0.867, 0, -0.499,  -0.894, 0.018, 0.447,  -0.25, -0.48, -0.86, 0.7],
  [150,  94, -3.9, 1.3,  5.3, 0.4, 2.3,  120, -8, -11,  0.7, 0.27, -0.661,  0.911,  -0.538, -0.2282, 0.6907, -0.426,  0.854, -0.072, -0.516,  -0.896, 0.073, 0.437,  -0.38, 0.32, -0.57, 0.34],
  [170,  100, -2.3, 4.5,  6.3, 0.6, 3,  128, -3, -2,  0.438, 0.617, -0.653,  0.774,  -0.381, -0.6497, 0.6571, -0.0312,  0.87, -0.154, -0.469,  -0.921, -0.056, 0.385,  -0.32, 0.25, -0.18, 0.67],
  [200,  101, -2, 5.5,  6.6, 0.6, 3.2,  128, 0, 1,  0.282, 0.811, -0.513,  0.642,  -0.2307, -0.8048, 0.5343, -0.1163,  0.855, -0.339, -0.393,  -0.971, -0.128, 0.204,  -0.32, 0.36, -0.49, 1.12],
  [241,  101, -2, 5.5,  6.6, 0.6, 3.2,  128, 0, 2,  0.28, 0.809, -0.517,  0.655,  -0.2373, -0.8084, 0.5305, -0.0937,  0.855, -0.206, -0.476,  -0.975, -0.07, 0.21,  -0.32, 0.36, -0.48, 1.12],
// iron ends
  ],
};
const COLUMNS = KEYS.driver[0].length - 1, TIMES = KEYS.driver.map((k) => k[0]);

/** One moment of the swing, in the golfer's space: the target is toward +x and the ball is out along +z. */
export interface Frame {
  /** How far the hips have moved since address, in metres. */
  hip: Vector3;
  pelvis: Quaternion; chest: Quaternion; club: Quaternion;
  /** Lead arm: its direction from the shoulder, with length 1 when straight. */
  arm: Vector3;
  /** Which way the elbows point, seen from the chest. Index 0 is the lead side. */
  elbows: [Vector3, Vector3];
  /** Which way the collarbones point, seen from the chest. */
  collars: [Vector3, Vector3];
  /** Which way the hips face, in radians. */
  turn: number;
}

/** How fast the slope of each column changes at each moment: a cubic spline that starts and ends at rest. */
const curve = (keys: number[][]) => Array.from({ length: COLUMNS }, (_, c) => {
  const n = keys.length, y = (i: number) => keys[i][c + 1], h = (i: number) => TIMES[i + 1] - TIMES[i], up: number[] = [], out: number[] = [];
  for (let i = 0; i < n; i++) {
    const before = i ? h(i - 1) : 0, after = i < n - 1 ? h(i) : 0, slope = (i < n - 1 ? (y(i + 1) - y(i)) / after : 0) - (i ? (y(i) - y(i - 1)) / before : 0);
    const pivot = 2 * (before + after) - (i ? before * up[i - 1] : 0); up[i] = after / pivot; out[i] = (6 * slope - (i ? before * out[i - 1] : 0)) / pivot;
  }
  for (let i = n - 2; i >= 0; i--) out[i] -= up[i] * out[i + 1];
  return out;
});
const CURVE: Record<Swing, number[][]> = { driver: curve(KEYS.driver), iron: curve(KEYS.iron) };

const RAD = Math.PI / 180, INCH = 0.0254, X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
/** A trunk that has turned, then bent forward and then to the side about its own axes. */
export const bent = (turn: number, forward: number, side: number): Quaternion => { const q = new Quaternion(), r = new Quaternion(); return q.setFromAxisAngle(Y, turn * RAD).multiply(r.setFromAxisAngle(X, forward * RAD)).multiply(r.setFromAxisAngle(Z, -side * RAD)); };

/** The swing at any moment between address and the finish. */
export function frameAt(swing: Swing, time: number): Frame {
  const keys = KEYS[swing], bends = CURVE[swing];
  const t = Math.min(FRAMES - 1, Math.max(0, time)); let i = 0; while (i < TIMES.length - 2 && TIMES[i + 1] < t) i++;
  const h = TIMES[i + 1] - TIMES[i], b = (t - TIMES[i]) / h, a = 1 - b; let c = 0;
  const n = () => { const m = bends[c++]; return a * keys[i][c] + b * keys[i + 1][c] + (((a ** 3 - a) * m[i] + (b ** 3 - b) * m[i + 1]) * h * h) / 6; }, v = () => new Vector3(n(), n(), n());
  const turn = n(), pelvis = bent(turn, n(), n()), hip = v().multiplyScalar(INCH), chest = bent(n(), n(), n()), arm = v().normalize().multiplyScalar(n()), club = new Quaternion(n(), n(), n(), n()).normalize(), collars: Frame['collars'] = [v().normalize(), v().normalize()];
  return { pelvis, hip, chest, arm, club, collars, turn: turn * RAD, elbows: [new Vector3(0.45 + n(), -0.8, -0.4 + n()), new Vector3(-0.45 + n(), -0.8, -0.4 + n())] };
}
/** `f`, moved by a share `k` of the way from one moment to another. */
export function shifted(f: Frame, from: Frame, to: Frame, k: number): Frame {
  const v = (p: Vector3, a: Vector3, b: Vector3) => p.clone().addScaledVector(b, k).addScaledVector(a, -k), q = (p: Quaternion, a: Quaternion, b: Quaternion) => new Quaternion().slerp(b.clone().multiply(a.clone().invert()), k).multiply(p);
  const two = (p: [Vector3, Vector3], a: [Vector3, Vector3], b: [Vector3, Vector3]): [Vector3, Vector3] => [v(p[0], a[0], b[0]), v(p[1], a[1], b[1])], swung = new Quaternion().slerp(new Quaternion().setFromUnitVectors(from.arm.clone().normalize(), to.arm.clone().normalize()), k);
  return { hip: v(f.hip, from.hip, to.hip), pelvis: q(f.pelvis, from.pelvis, to.pelvis), chest: q(f.chest, from.chest, to.chest), club: q(f.club, from.club, to.club), arm: f.arm.clone().applyQuaternion(swung).setLength(f.arm.length() + k * (to.arm.length() - from.arm.length())), elbows: two(f.elbows, from.elbows, to.elbows), collars: two(f.collars, from.collars, to.collars), turn: f.turn + (to.turn - from.turn) * k };
}
export function mixed(a: Frame, b: Frame, k: number): Frame {
  const v = (p: Vector3, q: Vector3) => p.clone().lerp(q, k), q = (p: Quaternion, r: Quaternion) => p.clone().slerp(r, k), two = (p: [Vector3, Vector3], r: [Vector3, Vector3]): [Vector3, Vector3] => [v(p[0], r[0]), v(p[1], r[1])];
  return { hip: v(a.hip, b.hip), pelvis: q(a.pelvis, b.pelvis), chest: q(a.chest, b.chest), club: q(a.club, b.club), arm: v(a.arm, b.arm).setLength(a.arm.length() * (1 - k) + b.arm.length() * k), elbows: two(a.elbows, b.elbows), collars: two(a.collars, b.collars), turn: a.turn + (b.turn - a.turn) * k };
}
