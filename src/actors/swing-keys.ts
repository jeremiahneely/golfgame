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
  [0,  0, 20, -1,  0, 0, 0,  4, 34, -9,  -0.051, -0.979, 0.197,  0.996,  -0.338, 0.0092, 0.0194, 0.9409,  0.979, 0.096, -0.182,  -0.924, -0.279, 0.263,  0.32, 0.35, -0.01, 0.01],
  [12,  -2, 20, 0,  -0.3, 0, 0,  0, 34, -6,  -0.244, -0.959, 0.146,  0.996,  -0.3322, 0.0729, -0.0972, 0.9353,  0.989, 0.058, -0.138,  -0.994, -0.091, 0.054,  0.02, 0.03, -0.06, 0.04],
  [25,  -8, 20, 2,  -0.8, 0, 0,  -14, 33, 4,  -0.375, -0.911, 0.173,  0.997,  -0.3451, -0.2783, -0.2736, 0.8536,  0.994, 0.039, -0.099,  -0.991, -0.116, 0.073,  0.05, 0.03, -0.02, 0.01],
  [42,  -22, 18, 6,  -1.2, -0.1, 0,  -42, 25, 20,  -0.838, -0.487, 0.246,  0.996,  -0.5192, -0.5155, -0.505, 0.4578,  0.998, -0.004, -0.059,  -1, -0.013, -0.029,  0.21, 0.14, 0.09, -0.05],
  [58,  -33, 15, 9,  -1.2, -0.3, 0,  -72, 13, 31,  -0.951, 0.099, 0.293,  0.996,  -0.7134, -0.2786, -0.6429, 0.0133,  0.982, -0.036, -0.183,  -0.993, 0.005, 0.115,  0.15, -0.04, 0.52, -0.16],
  [74,  -40, 13, 10,  -1, -0.5, 0,  -90, 5, 36,  -0.789, 0.606, -0.105,  0.995,  -0.5567, -0.0299, -0.7502, -0.3555,  0.996, -0.052, -0.078,  -0.999, 0.002, -0.036,  0.33, 0.22, 0.55, 0.11],
  [90,  -42, 13, 10,  -0.6, -0.8, 0,  -98, 1, 38,  -0.697, 0.647, -0.308,  0.99,  -0.3363, 0.0465, -0.7413, -0.579,  0.971, 0.168, -0.172,  -0.977, -0.158, 0.142,  0.87, 0.15, 0.76, 0.08],
  [97,  -26, 17, 8,  0, -1.4, 0,  -89, 8, 37,  -0.768, 0.623, -0.15,  0.993,  -0.4239, -0.0419, -0.7433, -0.5158,  0.993, 0.001, -0.122,  -0.998, -0.063, 0.026,  0.59, 0.28, 0.73, 0.12],
  [104,  0, 21, 4,  0.9, -1.8, 0,  -61, 22, 20,  -0.955, 0.194, 0.222,  0.993,  -0.7282, -0.1345, -0.5957, -0.311,  0.955, -0.104, -0.278,  -0.991, 0.051, 0.122,  -0.16, 0.08, 0.58, 0.15],
  [109,  17, 21, 0,  1.5, -1.7, 0.2,  -35, 32, 6,  -0.915, -0.185, 0.358,  0.994,  -0.8766, -0.0191, -0.4807, 0.01,  0.993, -0.039, -0.114,  -0.997, 0.066, -0.034,  0.12, 0.03, 0.64, -0.08],
  [113,  27, 18, -3,  2, -1.4, 0.4,  -12, 37, -8,  -0.735, -0.479, 0.48,  0.997,  -0.536, -0.2158, -0.7452, 0.3329,  0.993, 0.006, 0.12,  -0.969, 0.064, -0.24,  0.48, 0.28, 0.96, 0.16],
  [117,  34.5, 13, -6,  2.4, -1.1, 0.6,  8, 36, -21,  -0.429, -0.773, 0.467,  0.996,  -0.4025, -0.4896, -0.4631, 0.6196,  0.984, 0.01, 0.177,  -0.969, 0.058, -0.239,  0.04, 0.38, 1.47, 0.4],
  [121,  41, 8, -9,  2.8, -0.7, 0.9,  24, 28, -30,  -0.015, -0.976, 0.218,  0.998,  -0.3277, 0.0018, 0.0005, 0.9448,  0.995, 0.095, 0.028,  -1, 0.012, 0.004,  1.82, 0.35, 1.31, 0.55],
  [125,  48, 3, -10,  3.2, -0.5, 1.1,  38, 17, -34,  0.439, -0.874, 0.207,  1,  -0.5123, 0.4793, 0.3593, 0.6154,  0.941, 0.23, -0.25,  -0.938, -0.139, 0.319,  -0.16, 0.45, 0.72, 0.47],
  [130,  57, -1, -9,  3.7, -0.3, 1.4,  56, 4, -36,  0.823, -0.391, 0.413,  0.987,  -0.8375, 0.1697, 0.472, 0.2168,  0.915, 0.192, -0.354,  -0.942, -0.116, 0.315,  -0.66, 0.87, 0.04, 0.24],
  [138,  71, -4, -6,  4.6, -0.1, 1.8,  82, -8, -30,  0.946, 0.099, 0.31,  0.899,  -0.8052, 0.2238, 0.2902, -0.4662,  0.97, -0.142, -0.198,  -0.97, 0.104, 0.219,  -0.53, 0.11, 1.08, -0.99],
  [150,  85, -5, -3,  5.8, 0.2, 2.4,  107, -11, -17,  0.921, 0.296, -0.255,  0.832,  -0.5405, -0.1612, 0.605, -0.562,  0.948, -0.132, -0.29,  -0.989, 0.099, 0.106,  -0.81, -0.18, 0.03, 0.02],
  [170,  95, -4, 0,  6.8, 0.6, 3,  122, -8, -7,  -0.062, 0.986, 0.155,  0.701,  -0.4768, -0.7688, 0.4246, 0.037,  0.997, -0.075, -0.029,  -0.999, -0.002, -0.037,  0.14, 0.93, 0.41, 0.82],
  [200,  98, -2, 0,  7.1, 0.6, 3.2,  126, -3, -1,  0.171, 0.949, -0.265,  0.601,  -0.2524, -0.8023, 0.5345, -0.0833,  0.994, -0.073, -0.086,  -0.997, 0.003, 0.074,  -0.23, 0.6, -0.36, 1.08],
  [241,  98, -2, 0,  7.1, 0.6, 3.2,  126, -1, 0,  0.168, 0.945, -0.279,  0.6,  -0.2645, -0.7949, 0.5397, -0.0829,  0.995, -0.084, -0.06,  -0.998, -0.009, 0.056,  -0.22, 0.6, -0.35, 1.07],
// driver ends
  ],
  iron: [
// iron begins
  [0,  0, 23, 0,  0, 0, 0,  3, 40, -6,  -0.11, -0.994, 0.014,  0.996,  -0.2403, -0.0037, -0.022, 0.9704,  0.975, 0.092, -0.2,  -0.941, -0.273, 0.2,  0.32, 0.63, -0.01, 0],
  [12,  -2, 23, 1,  -0.2, 0, 0,  0, 40, -4,  -0.24, -0.971, -0.003,  0.996,  -0.2425, 0.0602, -0.1412, 0.9579,  0.989, 0.07, -0.13,  -0.993, -0.108, 0.051,  0.16, 0.2, -0.01, 0.01],
  [25,  -8, 23, 3,  -0.5, 0, 0,  -14, 38, 6,  -0.399, -0.907, 0.137,  0.997,  -0.3274, -0.2965, -0.3077, 0.8427,  0.996, 0.016, -0.09,  -0.994, -0.093, 0.052,  0.11, 0.07, -0.04, 0.01],
  [42,  -21, 20, 7,  -0.7, -0.1, 0,  -40, 29, 22,  -0.836, -0.466, 0.29,  0.996,  -0.5782, -0.5672, -0.4374, 0.3907,  0.998, 0.002, -0.059,  -1, -0.015, -0.027,  0.12, 0.07, 0.17, -0.06],
  [58,  -32, 17, 10,  -0.7, -0.3, 0,  -68, 16, 34,  -0.942, 0.077, 0.325,  0.996,  -0.7141, -0.2832, -0.6397, 0.0245,  0.991, -0.028, -0.128,  -0.997, -0.002, 0.074,  0.2, 0.02, 0.57, -0.19],
  [74,  -38, 15, 11,  -0.5, -0.5, 0,  -85, 8, 39,  -0.813, 0.579, -0.055,  0.995,  -0.6356, -0.0428, -0.7002, -0.3222,  0.998, -0.018, -0.068,  -0.999, -0.011, -0.044,  -0.01, 0.18, 0.48, 0.11],
  [90,  -40, 15, 11,  -0.2, -0.7, 0,  -91, 4, 41,  -0.759, 0.584, -0.289,  0.993,  -0.496, 0.0935, -0.7194, -0.4773,  0.998, 0.031, -0.045,  -0.997, -0.068, 0.022,  0.26, 0.13, 0.99, -0.17],
  [97,  -25, 19, 9,  0.3, -1.2, 0,  -83, 11, 41,  -0.837, 0.53, -0.135,  0.994,  -0.4422, -0.1065, -0.7672, -0.4523,  0.998, 0.004, -0.066,  -0.994, -0.087, -0.069,  0.45, 0.21, 0.95, -0.14],
  [104,  0, 23, 5,  1.1, -1.5, 0,  -57, 25, 25,  -0.947, 0.18, 0.267,  0.994,  -0.7358, -0.1722, -0.5937, -0.2764,  0.977, -0.049, -0.209,  -0.998, 0.013, 0.062,  -0.11, 0.07, 0.74, 0.04],
  [109,  16, 23, 2,  1.6, -1.4, 0.2,  -33, 36, 11,  -0.871, -0.137, 0.472,  0.995,  -0.8044, -0.0121, -0.5939, -0.0078,  0.995, -0.009, -0.1,  -0.998, 0.05, -0.036,  0.08, 0.12, 0.56, 0.04],
  [113,  26, 20, -1,  2, -1.1, 0.4,  -11, 41, -4,  -0.713, -0.46, 0.528,  0.997,  -0.6268, -0.1594, -0.6847, 0.336,  0.997, 0.012, 0.077,  -0.975, 0.075, -0.209,  0.36, 0.29, 0.76, 0.25],
  [117,  33.5, 15, -4,  2.4, -0.8, 0.6,  9, 41, -17,  -0.453, -0.791, 0.411,  1,  -0.4093, -0.4286, -0.511, 0.6227,  0.987, -0.028, 0.156,  -0.966, 0.068, -0.249,  0.06, -0.3, 1.1, 0.35],
  [121,  40, 10, -7,  2.7, -0.5, 0.9,  26, 34, -27,  -0.104, -0.992, 0.076,  1.001,  -0.2278, -0.0234, -0.0497, 0.9722,  0.998, 0.03, 0.059,  -0.999, -0.027, 0.023,  -1.45, 0.42, 1.23, 0.41],
  [125,  47, 5, -8,  3.1, -0.3, 1.1,  40, 23, -32,  0.321, -0.939, 0.121,  0.993,  -0.4363, 0.4289, 0.3454, 0.7116,  0.977, 0.143, -0.157,  -0.935, -0.162, 0.314,  -1.76, 0.77, 0.6, 0.33],
  [130,  56, 1, -7,  3.5, -0.1, 1.4,  57, 9, -34,  0.731, -0.5, 0.464,  0.989,  -0.8176, 0.2876, 0.4074, 0.288,  0.96, 0.148, -0.237,  -0.945, -0.135, 0.299,  -0.79, 0.8, -0.2, 0.38],
  [138,  70, -3, -5,  4.3, 0.1, 1.8,  81, -4, -28,  0.965, -0.027, 0.262,  0.924,  -0.8259, 0.2343, 0.3871, -0.3365,  0.954, -0.054, -0.295,  -0.966, 0.072, 0.249,  -0.35, 0.09, -1.31, 0.73],
  [150,  84, -4, -2,  5.3, 0.4, 2.4,  105, -8, -16,  0.821, 0.563, -0.098,  0.836,  -0.658, -0.3376, 0.4258, -0.5213,  0.967, -0.124, -0.224,  -0.996, 0.067, 0.065,  -0.57, 0.23, -0.56, 0.61],
  [170,  94, -3, 0,  6.3, 0.6, 3,  120, -6, -6,  0.044, 0.999, 0.021,  0.7,  -0.4005, -0.7425, 0.5357, 0.0368,  0.998, -0.001, -0.061,  -0.999, 0.041, -0.021,  -0.06, 0.64, 0.39, 0.75],
  [200,  97, -2, 0,  6.6, 0.6, 3.2,  124, -2, -1,  0.183, 0.947, -0.265,  0.605,  -0.2666, -0.7944, 0.5381, -0.0912,  0.991, -0.112, -0.079,  -0.997, -0.002, 0.073,  -0.23, 0.55, -0.35, 1.07],
  [241,  97, -2, 0,  6.6, 0.6, 3.2,  124, 0, 0,  0.191, 0.94, -0.283,  0.602,  -0.2761, -0.7933, 0.5368, -0.0796,  0.992, -0.106, -0.07,  -0.997, 0, 0.076,  -0.22, 0.55, -0.34, 1.06],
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
export function mixed(a: Frame, b: Frame, k: number): Frame {
  const v = (p: Vector3, q: Vector3) => p.clone().lerp(q, k), q = (p: Quaternion, r: Quaternion) => p.clone().slerp(r, k), two = (p: [Vector3, Vector3], r: [Vector3, Vector3]): [Vector3, Vector3] => [v(p[0], r[0]), v(p[1], r[1])];
  return { hip: v(a.hip, b.hip), pelvis: q(a.pelvis, b.pelvis), chest: q(a.chest, b.chest), club: q(a.club, b.club), arm: v(a.arm, b.arm), elbows: two(a.elbows, b.elbows), collars: two(a.collars, b.collars), turn: a.turn + (b.turn - a.turn) * k };
}
