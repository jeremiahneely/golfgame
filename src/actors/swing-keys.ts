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
  [0,  0, 20, -1,  0, 0, 0,  4, 34, -9,  -0.054, -0.969, 0.242,  0.997,  -0.3447, 0.0103, 0.0183, 0.9385,  0.992, 0.093, -0.083,  -0.888, -0.244, 0.391,  0.4, 0.58, -0.01, 0.01],
  [12,  -2, 20, 0,  -0.3, 0, 0,  0, 34, -6,  -0.151, -0.965, 0.217,  0.996,  -0.3392, 0.035, -0.0983, 0.9349,  0.989, 0.083, -0.124,  -0.955, -0.1, 0.28,  0.35, 0.5, -0.06, 0.04],
  [25,  -8, 20, 2,  -0.8, 0, 0,  -14, 33, 4,  -0.359, -0.913, 0.195,  0.997,  -0.3503, -0.2825, -0.268, 0.8519,  0.998, 0.036, -0.049,  -0.975, -0.086, 0.204,  0.19, 0.16, 0.01, 0],
  [42,  -22, 18, 6,  -1.2, -0.1, -0.1,  -42, 25, 20,  -0.828, -0.549, 0.11,  0.996,  -0.4951, -0.4606, -0.5313, 0.5104,  1, 0.018, -0.012,  -0.999, -0.019, -0.029,  0.14, 0.1, -0.02, -0.01],
  [58,  -33, 15, 9,  -1.2, -0.3, -0.2,  -72, 13, 31,  -0.982, -0.06, -0.18,  0.996,  -0.5921, -0.3185, -0.74, 0.0218,  1, -0.019, -0.01,  -0.998, -0.012, -0.058,  -0.05, -0.04, 0.48, 0],
  [74,  -40, 13, 10,  -1, -0.5, -0.3,  -90, 5, 38,  -0.79, 0.378, -0.482,  0.995,  -0.4386, -0.0873, -0.8209, -0.3551,  0.999, -0.01, -0.037,  -0.992, -0.038, -0.124,  0.05, 0.04, 0.9, 0.1],
  [90,  -42, 13, 10,  -0.6, -0.8, -0.4,  -98, 1, 40,  -0.578, 0.555, -0.598,  0.992,  -0.3288, 0.0971, -0.7326, -0.588,  0.956, 0.274, 0.106,  -0.962, -0.269, -0.041,  0.6, 0.56, 1.67, -0.17],
  [97,  -28.5, 16, 9,  0, -1.4, -0.5,  -91, 5, 40,  -0.649, 0.596, -0.473,  0.993,  -0.3929, 0.0456, -0.762, -0.5127,  0.993, 0.117, 0.001,  -0.957, -0.117, -0.265,  0.19, 0.17, 1.04, 0.11],
  [104,  -4, 20, 6,  0.9, -1.8, -0.6,  -69, 18, 32,  -0.845, 0.423, -0.327,  0.996,  -0.4465, -0.1484, -0.8344, -0.287,  0.996, -0.001, 0.09,  -0.878, -0.012, -0.478,  0.07, 0.27, 0.76, 0.35],
  [109,  14, 21, 1.5,  1.5, -1.7, -0.6,  -40, 32, 16,  -0.985, 0.079, -0.153,  0.998,  -0.4932, -0.3776, -0.781, -0.065,  0.934, -0.033, 0.355,  -0.864, 0.045, -0.502,  0.16, 0.22, 0.79, 0.54],
  [113,  26, 18.5, -2.5,  2, -1.4, -0.5,  -17, 36, 0,  -0.955, -0.282, 0.091,  0.995,  -0.536, -0.4398, -0.6699, 0.2653,  0.894, -0.003, 0.449,  -0.927, 0.069, -0.369,  0.05, 0.22, 0.77, 0.71],
  [117,  34, 13.5, -6,  2.4, -1.1, -0.2,  4, 34, -15,  -0.606, -0.756, 0.246,  1,  -0.4198, -0.456, -0.4113, 0.6683,  0.912, 0.083, 0.403,  -0.991, 0.026, -0.131,  1.04, 0.46, 1.12, 0.79],
  [121,  41, 8, -9,  2.8, -0.7, 0.2,  23, 28, -28,  0.007, -0.966, 0.258,  0.998,  -0.3347, 0.011, -0.0044, 0.9423,  0.955, 0.196, 0.222,  -0.981, -0.093, 0.17,  -0.14, 2.6, 1.56, 0.75],
  [125,  48, 3, -10,  3.2, -0.5, 0.5,  38, 17, -34,  0.424, -0.892, 0.158,  0.993,  -0.486, 0.5033, 0.362, 0.616,  0.955, 0.294, -0.044,  -0.905, -0.196, 0.377,  0.13, 1.43, 0.63, 0.21],
  [130,  57, -1, -9,  3.7, -0.3, 0.9,  56, 4, -36,  0.786, -0.588, 0.192,  0.986,  -0.678, 0.4768, 0.5583, 0.0352,  0.886, 0.297, -0.357,  -0.887, -0.166, 0.43,  -0.24, 0.53, -0.35, 1.5],
  [138,  71, -4, -6,  4.6, -0.1, 1.5,  82, -8, -30,  0.985, 0.161, 0.06,  0.929,  -0.8548, -0.0055, 0.4629, -0.2347,  0.856, 0.091, -0.509,  -0.91, -0.008, 0.415,  0.29, 1.31, -0.44, 0.69],
  [150,  85, -5, -3,  5.8, 0.2, 2.3,  107, -11, -17,  0.799, 0.405, -0.444,  0.802,  -0.6913, -0.3561, 0.4129, -0.4741,  0.854, -0.091, -0.513,  -0.895, 0.158, 0.417,  -0.43, 0.29, 0, 0.14],
  [170,  95, -4, 0,  6.8, 0.6, 3,  122, -8, -7,  0.443, 0.68, -0.584,  0.682,  -0.2278, -0.6515, 0.6158, -0.3801,  0.856, -0.149, -0.495,  -0.973, -0.007, 0.232,  -0.81, 0.25, -0.46, 0.94],
  [200,  98, -2, 0,  7.1, 0.6, 3.2,  126, -3, -1,  0.328, 0.855, -0.402,  0.61,  -0.2383, -0.7951, 0.5473, -0.1073,  0.972, -0.107, -0.211,  -0.956, -0.051, 0.289,  -0.28, 0.4, -0.4, 1.04],
  [241,  98, -2, 0,  7.1, 0.6, 3.2,  126, -1, 0,  0.322, 0.855, -0.406,  0.607,  -0.255, -0.796, 0.541, -0.0927,  0.983, -0.062, -0.17,  -0.955, -0.052, 0.292,  -0.28, 0.4, -0.4, 1.04],
// driver ends
  ],
  iron: [
// iron begins
  [0,  0, 23, 0,  0, 0, 0,  3, 40, -6,  -0.107, -0.991, 0.086,  0.996,  -0.257, -0.0039, -0.0242, 0.9661,  0.988, 0.047, -0.144,  -0.902, -0.179, 0.393,  0.1, 1.19, 0, 0],
  [12,  -2, 23, 1,  -0.2, 0, 0,  0, 40, -4,  -0.143, -0.985, 0.099,  0.996,  -0.2604, 0.0108, -0.1437, 0.9547,  0.983, 0.091, -0.16,  -0.96, -0.11, 0.256,  0.28, 0.87, -0.01, 0],
  [25,  -8, 23, 3,  -0.5, 0, 0,  -14, 38, 6,  -0.377, -0.91, 0.175,  0.997,  -0.355, -0.3737, -0.2769, 0.8109,  0.997, 0.02, -0.075,  -0.979, -0.088, 0.183,  0.14, 0.08, 0.01, 0.01],
  [42,  -21, 20, 7,  -0.7, -0.1, -0.1,  -40, 29, 22,  -0.829, -0.547, 0.116,  0.996,  -0.5239, -0.4863, -0.5039, 0.4849,  1, 0.012, -0.029,  -1, -0.012, -0.025,  0.1, 0.08, -0.02, -0.03],
  [58,  -32, 17, 10,  -0.7, -0.3, -0.2,  -68, 16, 34,  -0.983, -0.065, -0.172,  0.996,  -0.582, -0.3243, -0.7447, 0.038,  0.997, -0.025, 0.067,  -0.998, -0.02, -0.06,  -0.03, -0.02, 0.53, 0.08],
  [74,  -38, 15, 11,  -0.5, -0.5, -0.3,  -85, 9, 40,  -0.804, 0.372, -0.464,  0.995,  -0.4922, -0.103, -0.8061, -0.312,  0.997, 0.011, 0.079,  -0.988, -0.008, -0.153,  0, -0.01, 0.88, 0.17],
  [90,  -40, 15, 11,  -0.2, -0.7, -0.4,  -91, 5, 43,  -0.641, 0.476, -0.602,  0.993,  -0.4265, 0.0463, -0.7552, -0.4957,  0.969, 0.05, 0.24,  -0.996, -0.071, -0.046,  -0.02, -0.03, 1.51, 0.73],
  [97,  -27.5, 18, 10,  0.3, -1.2, -0.5,  -85, 8, 42,  -0.702, 0.552, -0.45,  0.993,  -0.463, 0.0564, -0.7626, -0.4482,  0.989, 0.086, 0.117,  -0.956, -0.081, -0.282,  0.03, 0.02, 1.03, 0.42],
  [104,  -4, 22, 7,  1.1, -1.5, -0.6,  -66, 21, 34,  -0.854, 0.419, -0.309,  0.995,  -0.5028, -0.1236, -0.8192, -0.2466,  0.988, 0.074, 0.138,  -0.873, -0.038, -0.487,  0.13, 0.32, 0.73, 0.42],
  [109,  13, 23, 3,  1.6, -1.4, -0.6,  -38, 34, 19,  -0.988, 0.091, -0.123,  0.996,  -0.5456, -0.3356, -0.7671, -0.0345,  0.929, -0.003, 0.37,  -0.858, 0.068, -0.51,  0.21, 0.38, 0.77, 0.56],
  [113,  24.5, 20.5, -0.5,  2, -1.1, -0.5,  -15, 40, 3,  -0.955, -0.274, 0.112,  0.998,  -0.5491, -0.3998, -0.6776, 0.2821,  0.893, -0.001, 0.449,  -0.916, 0.126, -0.38,  0.1, 0.17, 0.72, 0.84],
  [117,  32.5, 15.5, -4,  2.4, -0.8, -0.2,  6, 38, -12,  -0.635, -0.747, 0.196,  1,  -0.4015, -0.4675, -0.4463, 0.6489,  0.901, 0.076, 0.428,  -0.989, 0.09, -0.114,  0.88, 0.78, 1.05, 0.91],
  [121,  40, 10, -7,  2.7, -0.5, 0.2,  24, 33, -24,  -0.088, -0.987, 0.137,  1.002,  -0.2368, -0.0067, -0.0536, 0.9701,  0.937, 0.194, 0.289,  -0.977, -0.048, 0.21,  0.09, 0.48, 1.28, 0.85],
  [125,  47, 5, -8,  3.1, -0.3, 0.5,  40, 23, -32,  0.334, -0.935, 0.118,  0.997,  -0.4067, 0.4621, 0.3518, 0.7052,  0.954, 0.299, 0.03,  -0.897, -0.166, 0.409,  -2.33, 0.55, 0.71, 0.48],
  [130,  56, 1, -7,  3.5, -0.1, 0.9,  57, 9, -34,  0.749, -0.599, 0.284,  0.99,  -0.6999, 0.437, 0.5291, 0.1981,  0.91, 0.289, -0.296,  -0.89, -0.15, 0.43,  -1.06, -0.87, -0.67, 0.83],
  [138,  70, -3, -5,  4.3, 0.1, 1.5,  81, -4, -28,  0.998, -0.025, 0.063,  0.927,  -0.7981, 0.1795, 0.4966, -0.2902,  0.869, 0.047, -0.493,  -0.897, -0.014, 0.442,  -0.14, -0.3, -0.86, 1.11],
  [150,  84, -4, -2,  5.3, 0.4, 2.3,  105, -8, -16,  0.862, 0.23, -0.451,  0.812,  -0.6582, -0.2422, 0.537, -0.4687,  0.854, -0.069, -0.516,  -0.896, 0.059, 0.439,  -0.48, 0.28, -0.68, 0.84],
  [170,  94, -3, 0,  6.3, 0.6, 3,  120, -6, -6,  0.436, 0.731, -0.524,  0.683,  -0.3935, -0.7405, 0.5129, -0.1837,  0.905, -0.105, -0.411,  -0.978, 0.004, 0.208,  -0.48, 0.29, -0.38, 0.89],
  [200,  97, -2, 0,  6.6, 0.6, 3.2,  124, -2, -1,  0.344, 0.852, -0.395,  0.61,  -0.2497, -0.7873, 0.5548, -0.1004,  0.971, -0.109, -0.211,  -0.952, -0.068, 0.299,  -0.29, 0.41, -0.4, 1.05],
  [241,  97, -2, 0,  6.6, 0.6, 3.2,  124, 0, 0,  0.338, 0.852, -0.399,  0.607,  -0.262, -0.7906, 0.5468, -0.0861,  0.986, -0.074, -0.153,  -0.942, -0.045, 0.333,  -0.29, 0.41, -0.4, 1.05],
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
