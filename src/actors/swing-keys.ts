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
  [0,  0, 20, -1,  0, 0, 0,  4, 34, -9,  -0.041, -0.978, 0.203,  0.996,  -0.3385, 0.0087, 0.0171, 0.9408,  0.979, 0.085, -0.186,  -0.905, -0.164, 0.393,  0.37, 0.65, 0.01, 0],
  [12,  -2, 20, 0,  -0.3, 0, 0,  0, 34, -6,  -0.145, -0.967, 0.207,  0.996,  -0.3328, 0.0348, -0.0984, 0.9372,  0.987, 0.096, -0.13,  -0.957, -0.102, 0.273,  0.36, 0.56, -0.1, 0.05],
  [25,  -8, 20, 2,  -0.8, 0, 0,  -14, 33, 4,  -0.361, -0.914, 0.187,  0.997,  -0.3465, -0.2724, -0.2706, 0.8559,  0.999, 0.028, -0.042,  -0.975, -0.095, 0.199,  0.21, 0.18, 0.14, -0.02],
  [42,  -22, 18, 6,  -1.2, -0.1, -0.1,  -42, 25, 20,  -0.824, -0.555, 0.114,  0.996,  -0.488, -0.4535, -0.5361, 0.5184,  1, 0.008, -0.005,  -1, -0.02, -0.009,  0.13, 0.1, 0.26, -0.08],
  [58,  -33, 15, 9,  -1.2, -0.3, -0.2,  -72, 13, 31,  -0.983, -0.082, -0.161,  0.996,  -0.5938, -0.3179, -0.7389, 0.0208,  0.999, -0.021, 0.044,  -0.999, -0.013, -0.035,  -0.06, -0.04, 0.6, 0],
  [74,  -40, 13, 10,  -1, -0.5, -0.3,  -90, 5, 38,  -0.803, 0.355, -0.479,  0.995,  -0.4302, -0.0878, -0.8259, -0.3537,  1, -0.01, 0.021,  -0.998, -0.042, -0.054,  0.08, 0.07, 1.05, 0.12],
  [90,  -42, 13, 10,  -0.6, -0.8, -0.4,  -98, 1, 40,  -0.582, 0.557, -0.593,  0.993,  -0.3223, 0.0726, -0.7457, -0.5787,  0.977, 0.173, 0.124,  -0.961, -0.272, -0.039,  0.45, 0.42, 1.51, 0.07],
  [97,  -31.5, 15.4, 9.4,  -0.2, -1.2, -0.5,  -92, 4, 40,  -0.64, 0.548, -0.538,  0.993,  -0.3908, 0.0036, -0.7695, -0.5051,  0.994, 0.036, 0.108,  -0.981, -0.109, -0.162,  0.04, 0.06, 1.21, 0.06],
  [104,  -7.8, 18.6, 7.6,  0.5, -1.6, -0.6,  -71, 17, 33,  -0.852, 0.329, -0.407,  0.994,  -0.4607, -0.1594, -0.8136, -0.317,  0.983, -0.059, 0.173,  -0.944, 0.029, -0.329,  0.1, 0.17, 0.76, 0.41],
  [109,  9.4, 19.8, 5,  1.1, -1.7, -0.6,  -45, 30, 20,  -0.98, -0.013, -0.197,  0.996,  -0.5165, -0.3354, -0.7844, -0.0736,  0.943, -0.107, 0.316,  -0.935, 0.097, -0.341,  0.14, 0.2, 0.55, 0.62],
  [113,  21.8, 18.4, 1.6,  1.6, -1.6, -0.6,  -21, 36, 3,  -0.916, -0.4, -0.007,  0.995,  -0.5344, -0.448, -0.6741, 0.2435,  0.927, -0.064, 0.37,  -0.948, 0.143, -0.284,  -0.02, 0.18, 0.58, 0.4],
  [117,  32.2, 14.4, -2.8,  2.2, -1.2, -0.3,  2, 35, -14,  -0.594, -0.791, 0.146,  0.999,  -0.4269, -0.4518, -0.4137, 0.6652,  0.947, 0.032, 0.32,  -0.984, 0.132, -0.118,  0.85, 0.68, 0.5, 0.1],
  [121,  41, 9, -6.8,  2.8, -0.7, 0.2,  23, 28, -28,  -0.05, -0.981, 0.185,  0.998,  -0.3361, -0.0117, 0.0108, 0.9417,  0.973, 0.145, 0.178,  -0.99, 0.025, 0.139,  -0.56, 2.73, -0.18, 0.24],
  [125,  48.4, 4.6, -9,  3.2, -0.5, 0.5,  38, 17, -34,  0.387, -0.91, 0.147,  0.994,  -0.4648, 0.4755, 0.3954, 0.6336,  0.964, 0.258, -0.061,  -0.921, -0.14, 0.363,  0.05, 1.61, -0.31, 1.29],
  [130,  57, 0, -9.2,  3.7, -0.3, 0.9,  56, 4, -36,  0.793, -0.58, 0.186,  0.987,  -0.6588, 0.4718, 0.5843, 0.0432,  0.886, 0.285, -0.365,  -0.887, -0.163, 0.431,  -0.19, 0.49, 0.14, 2.04],
  [138,  71, -4, -6,  4.6, -0.1, 1.5,  82, -8, -30,  0.984, 0.178, 0.019,  0.925,  -0.8363, 0.0035, 0.4889, -0.2482,  0.856, 0.11, -0.504,  -0.904, -0.047, 0.425,  0.32, 1.27, -0.58, 0.73],
  [150,  85, -5, -3,  5.8, 0.2, 2.3,  107, -11, -17,  0.789, 0.348, -0.506,  0.814,  -0.6365, -0.2918, 0.4864, -0.5225,  0.855, -0.044, -0.516,  -0.897, 0.055, 0.438,  -0.55, 0.2, -1.13, 1.14],
  [170,  95, -4, 0,  6.8, 0.6, 3,  122, -8, -7,  0.431, 0.662, -0.613,  0.682,  -0.2142, -0.6338, 0.6238, -0.404,  0.856, -0.111, -0.506,  -0.971, -0.022, 0.237,  -0.83, 0.27, -0.7, 1.31],
  [200,  98, -2, 0,  7.1, 0.6, 3.2,  126, -3, -1,  0.325, 0.856, -0.402,  0.61,  -0.2355, -0.7946, 0.5488, -0.1097,  0.97, -0.111, -0.215,  -0.956, -0.049, 0.29,  -0.28, 0.42, -0.38, 1.04],
  [241,  98, -2, 0,  7.1, 0.6, 3.2,  126, -1, 0,  0.32, 0.856, -0.406,  0.607,  -0.2525, -0.7962, 0.5419, -0.0933,  0.984, -0.062, -0.169,  -0.951, -0.056, 0.304,  -0.28, 0.42, -0.38, 1.04],
// driver ends
  ],
  iron: [
// iron begins
  [0,  0, 23, 0,  0, 0, 0,  3, 40, -6,  -0.101, -0.994, 0.05,  0.995,  -0.2444, -0.0042, -0.0246, 0.9694,  0.979, 0.098, -0.176,  -0.924, -0.166, 0.345,  0.11, 1.2, 0.02, 0],
  [12,  -2, 23, 1,  -0.2, 0, 0,  0, 40, -4,  -0.144, -0.986, 0.088,  0.996,  -0.2582, -0.0061, -0.1388, 0.956,  0.984, 0.093, -0.151,  -0.959, -0.116, 0.26,  0.26, 0.89, 0.01, -0.05],
  [25,  -8, 23, 3,  -0.5, 0, 0,  -14, 38, 6,  -0.377, -0.911, 0.169,  0.997,  -0.3465, -0.3489, -0.2857, 0.8225,  0.997, 0.019, -0.073,  -0.981, -0.084, 0.174,  0.17, 0.11, 0.29, -0.05],
  [42,  -21, 20, 7,  -0.7, -0.1, -0.1,  -40, 29, 22,  -0.831, -0.544, 0.114,  0.996,  -0.5154, -0.478, -0.5107, 0.495,  1, 0.012, -0.027,  -0.999, -0.015, -0.028,  0.11, 0.08, 0.4, -0.07],
  [58,  -32, 17, 10,  -0.7, -0.3, -0.2,  -68, 16, 34,  -0.984, -0.081, -0.161,  0.996,  -0.5792, -0.3235, -0.7473, 0.0376,  0.995, -0.031, 0.096,  -0.999, -0.017, -0.042,  -0.02, -0.01, 0.62, 0.07],
  [74,  -38, 15, 11,  -0.5, -0.5, -0.3,  -85, 9, 40,  -0.837, 0.368, -0.404,  0.995,  -0.5012, -0.0998, -0.7988, -0.3175,  0.998, 0.032, 0.047,  -0.992, -0.024, -0.122,  0, 0, 0.91, 0.12],
  [90,  -40, 15, 11,  -0.2, -0.7, -0.4,  -91, 5, 43,  -0.638, 0.488, -0.596,  0.993,  -0.4039, 0.03, -0.7733, -0.4879,  0.964, 0.164, 0.209,  -0.989, -0.098, -0.109,  -0.01, -0.02, 1.22, 0.55],
  [97,  -29.8, 17.4, 10.4,  0.1, -1.1, -0.5,  -86, 8, 43,  -0.682, 0.501, -0.534,  0.993,  -0.4374, 0.0002, -0.7921, -0.4258,  0.973, 0.013, 0.229,  -0.979, -0.056, -0.194,  -0.01, -0.01, 0.95, 0.42],
  [104,  -6.8, 20.4, 8.5,  0.8, -1.4, -0.6,  -65, 21, 34,  -0.873, 0.293, -0.391,  0.995,  -0.4873, -0.1558, -0.8136, -0.2761,  0.958, -0.055, 0.281,  -0.933, 0.017, -0.36,  0.1, 0.18, 0.71, 0.45],
  [109,  9.6, 21.6, 6,  1.3, -1.5, -0.6,  -41, 33, 21,  -0.982, -0.024, -0.188,  0.995,  -0.5343, -0.2859, -0.7952, -0.0218,  0.917, -0.1, 0.386,  -0.914, 0.122, -0.387,  0.14, 0.25, 0.51, 0.5],
  [113,  21.4, 20, 2.9,  1.7, -1.3, -0.6,  -18, 39, 5,  -0.923, -0.384, -0.031,  0.998,  -0.5202, -0.4015, -0.7006, 0.2782,  0.893, -0.063, 0.447,  -0.94, 0.177, -0.293,  -0.02, 0.26, 0.61, 0.3],
  [117,  31.4, 16, -1,  2.2, -0.9, -0.3,  4, 39, -11,  -0.638, -0.766, 0.079,  0.999,  -0.3993, -0.4345, -0.4547, 0.6671,  0.907, 0.039, 0.419,  -0.983, 0.163, -0.085,  0.78, 0.61, 0.64, -0.08],
  [121,  40, 10.8, -4.8,  2.7, -0.5, 0.2,  24, 33, -24,  -0.148, -0.987, 0.067,  1.002,  -0.2378, -0.0197, -0.0414, 0.9702,  0.938, 0.171, 0.3,  -0.978, 0.041, 0.204,  0.05, 0.37, -0.1, 0.03],
  [125,  47.3, 6.2, -7,  3.1, -0.3, 0.5,  40, 23, -32,  0.29, -0.95, 0.113,  0.997,  -0.3832, 0.4405, 0.3798, 0.7176,  0.956, 0.287, 0.068,  -0.906, -0.12, 0.407,  -2.44, 0.55, -0.19, 1.13],
  [130,  56, 1.6, -7.2,  3.5, -0.1, 0.9,  57, 9, -34,  0.748, -0.601, 0.282,  0.988,  -0.6735, 0.4266, 0.5652, 0.2119,  0.923, 0.281, -0.264,  -0.89, -0.147, 0.432,  -1.19, -0.76, -0.51, 1.3],
  [138,  70, -3, -5,  4.3, 0.1, 1.5,  81, -4, -28,  0.999, -0.019, 0.033,  0.929,  -0.7732, 0.195, 0.5311, -0.2863,  0.874, 0.048, -0.484,  -0.896, -0.03, 0.442,  -0.17, -0.3, -0.68, 0.89],
  [150,  84, -4, -2,  5.3, 0.4, 2.3,  105, -8, -16,  0.836, 0.219, -0.504,  0.822,  -0.6136, -0.204, 0.5825, -0.4926,  0.854, -0.058, -0.517,  -0.896, 0.033, 0.443,  -0.53, 0.25, -0.76, 0.91],
  [170,  94, -3, 0,  6.3, 0.6, 3,  120, -6, -6,  0.416, 0.726, -0.548,  0.683,  -0.3798, -0.731, 0.5269, -0.2089,  0.913, -0.096, -0.396,  -0.979, -0.01, 0.204,  -0.49, 0.28, -0.45, 1.01],
  [200,  97, -2, 0,  6.6, 0.6, 3.2,  124, -2, -1,  0.343, 0.852, -0.395,  0.61,  -0.2514, -0.7877, 0.5536, -0.0998,  0.971, -0.108, -0.214,  -0.953, -0.064, 0.295,  -0.29, 0.41, -0.4, 1.05],
  [241,  97, -2, 0,  6.6, 0.6, 3.2,  124, 0, 0,  0.337, 0.853, -0.398,  0.607,  -0.263, -0.7908, 0.546, -0.0851,  0.987, -0.073, -0.146,  -0.939, -0.046, 0.34,  -0.28, 0.41, -0.39, 1.05],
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
  return { hip: v(f.hip, from.hip, to.hip), pelvis: q(f.pelvis, from.pelvis, to.pelvis), chest: q(f.chest, from.chest, to.chest), club: q(f.club, from.club, to.club), arm: f.arm.clone().applyQuaternion(swung), elbows: two(f.elbows, from.elbows, to.elbows), collars: two(f.collars, from.collars, to.collars), turn: f.turn + (to.turn - from.turn) * k };
}
export function mixed(a: Frame, b: Frame, k: number): Frame {
  const v = (p: Vector3, q: Vector3) => p.clone().lerp(q, k), q = (p: Quaternion, r: Quaternion) => p.clone().slerp(r, k), two = (p: [Vector3, Vector3], r: [Vector3, Vector3]): [Vector3, Vector3] => [v(p[0], r[0]), v(p[1], r[1])];
  return { hip: v(a.hip, b.hip), pelvis: q(a.pelvis, b.pelvis), chest: q(a.chest, b.chest), club: q(a.club, b.club), arm: v(a.arm, b.arm).setLength(a.arm.length() * (1 - k) + b.arm.length() * k), elbows: two(a.elbows, b.elbows), collars: two(a.collars, b.collars), turn: a.turn + (b.turn - a.turn) * k };
}
