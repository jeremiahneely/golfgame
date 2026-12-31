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
  [0,  0, 20, -1,  0, 0, 0,  4, 34, -9,  -0.055, -0.974, 0.218,  0.996,  -0.3418, 0.01, 0.0196, 0.9395,  0.983, 0.105, -0.152,  -0.918, -0.281, 0.28,  0.37, 0.45, -0.01, 0.01],
  [12,  -2, 20, 0,  -0.3, 0, 0,  0, 34, -6,  -0.244, -0.955, 0.172,  0.997,  -0.3368, 0.0672, -0.0982, 0.934,  0.988, 0.057, -0.143,  -0.994, -0.088, 0.063,  0.12, 0.12, -0.11, 0.06],
  [25,  -8, 20, 2,  -0.8, 0, 0,  -14, 33, 4,  -0.403, -0.903, 0.152,  0.997,  -0.3316, -0.2147, -0.2929, 0.8707,  0.997, 0.014, -0.076,  -0.996, -0.087, 0.034,  0.13, 0.11, 0.02, 0],
  [42,  -22, 18, 6,  -1.2, -0.1, -0.1,  -42, 25, 20,  -0.829, -0.559, 0.003,  0.996,  -0.4671, -0.4739, -0.55, 0.5048,  0.999, -0.002, -0.044,  -0.999, -0.014, -0.036,  0.07, 0.06, -0.05, -0.02],
  [58,  -33, 15, 9,  -1.2, -0.3, -0.2,  -72, 13, 31,  -0.959, -0.059, -0.276,  0.996,  -0.5479, -0.3161, -0.7735, 0.0394,  1, -0.018, -0.008,  -0.998, -0.013, -0.056,  -0.03, -0.02, 0.38, 0.03],
  [74,  -40, 13, 10,  -1, -0.5, -0.3,  -90, 5, 38,  -0.793, 0.365, -0.487,  0.995,  -0.4473, -0.0831, -0.8128, -0.3638,  0.999, -0.025, -0.038,  -0.996, -0.026, -0.091,  0.01, 0.01, 1.02, 0.15],
  [90,  -42, 13, 10,  -0.6, -0.8, -0.4,  -98, 1, 40,  -0.578, 0.555, -0.598,  0.992,  -0.3883, 0.1387, -0.7054, -0.5765,  0.983, 0.179, 0.04,  -0.973, -0.199, -0.116,  0.6, 0.54, 1.89, -0.05],
  [97,  -28.5, 16, 9,  0, -1.4, -0.5,  -91, 5, 40,  -0.666, 0.605, -0.435,  0.992,  -0.4648, 0.0996, -0.7185, -0.5078,  0.996, 0.086, 0.002,  -0.98, -0.122, -0.16,  0.17, 0.17, 1.08, 0.05],
  [104,  -4, 20, 6,  0.9, -1.8, -0.6,  -69, 18, 32,  -0.869, 0.414, -0.273,  0.996,  -0.5316, -0.1139, -0.7811, -0.307,  0.999, 0.029, 0.025,  -0.931, -0.058, -0.36,  -0.05, -0.15, 0.76, 0.24],
  [109,  14, 21, 1.5,  1.5, -1.7, -0.6,  -40, 32, 16,  -0.996, 0.048, -0.073,  0.997,  -0.566, -0.3719, -0.7279, -0.1072,  0.976, -0.021, 0.217,  -0.895, 0.02, -0.447,  -0.03, -0.13, 0.7, 0.43],
  [113,  26, 18.5, -2.5,  2, -1.4, -0.5,  -17, 36, 0,  -0.931, -0.335, 0.143,  0.997,  -0.5729, -0.4521, -0.6376, 0.2467,  0.959, -0.036, 0.28,  -0.928, 0.057, -0.368,  0.01, 0.21, 0.71, 0.56],
  [117,  34, 13.5, -6,  2.4, -1.1, -0.2,  4, 34, -15,  -0.566, -0.781, 0.264,  0.999,  -0.4386, -0.4968, -0.3871, 0.6411,  0.977, 0.006, 0.215,  -0.984, 0.011, -0.177,  0.56, 0.93, 1.1, 0.55],
  [121,  41, 8, -9,  2.8, -0.7, 0.2,  23, 28, -28,  -0.001, -0.964, 0.268,  0.998,  -0.3341, 0.0117, -0.0021, 0.9425,  0.994, 0.083, 0.064,  -0.99, -0.112, 0.086,  0.73, 1.67, 1.47, 0.7],
  [125,  48, 3, -10,  3.2, -0.5, 0.5,  38, 17, -34,  0.387, -0.901, 0.197,  0.999,  -0.4988, 0.499, 0.3475, 0.6177,  0.982, 0.147, -0.122,  -0.93, -0.228, 0.289,  -0.54, 0.46, 0.59, 0.47],
  [130,  57, -1, -9,  3.7, -0.3, 0.9,  56, 4, -36,  0.699, -0.703, 0.131,  0.981,  -0.6365, 0.4834, 0.5969, 0.0701,  0.935, 0.164, -0.314,  -0.918, -0.219, 0.331,  -0.82, 0.5, -0.07, 1.57],
  [138,  71, -4, -6,  4.6, -0.1, 1.5,  82, -8, -30,  0.983, 0.092, 0.16,  0.917,  -0.8584, 0.0119, 0.4229, -0.2901,  0.918, 0.108, -0.381,  -0.976, -0.042, 0.213,  -0.18, 0.28, -0.38, 0.87],
  [150,  85, -5, -3,  5.8, 0.2, 2.3,  107, -11, -17,  0.391, 0.876, 0.284,  0.84,  -0.8257, -0.5177, 0.0772, -0.2103,  0.989, -0.027, -0.148,  -0.996, 0.089, -0.024,  0.17, 0.45, 0.07, 0.76],
  [170,  95, -4, 0,  6.8, 0.6, 3,  122, -8, -7,  -0.352, 0.823, 0.446,  0.702,  -0.5357, -0.7717, 0.3134, 0.1388,  0.996, -0.062, -0.064,  -0.999, -0.006, -0.054,  0.41, 0.7, 0.79, 0.73],
  [200,  98, -2, 0,  7.1, 0.6, 3.2,  126, -3, -1,  0.175, 0.946, -0.271,  0.606,  -0.2721, -0.7899, 0.5466, -0.0568,  0.99, -0.122, -0.072,  -0.998, -0.009, 0.055,  -0.16, 0.5, -0.26, 1.01],
  [241,  98, -2, 0,  7.1, 0.6, 3.2,  126, -1, 0,  0.164, 0.947, -0.276,  0.602,  -0.278, -0.796, 0.5334, -0.0678,  0.992, -0.124, -0.023,  -0.998, -0.015, 0.064,  -0.16, 0.5, -0.28, 1.01],
// driver ends
  ],
  iron: [
// iron begins
  [0,  0, 23, 0,  0, 0, 0,  3, 40, -6,  -0.109, -0.994, 0.028,  0.996,  -0.2471, -0.0039, -0.0222, 0.9687,  0.975, 0.096, -0.201,  -0.942, -0.268, 0.202,  0.32, 0.65, -0.01, 0.01],
  [12,  -2, 23, 1,  -0.2, 0, 0,  0, 40, -4,  -0.231, -0.972, 0.045,  0.997,  -0.2534, 0.0475, -0.1429, 0.9556,  0.986, 0.071, -0.15,  -0.992, -0.108, 0.067,  0.27, 0.38, -0.07, 0.04],
  [25,  -8, 23, 3,  -0.5, 0, 0,  -14, 38, 6,  -0.412, -0.902, 0.13,  0.997,  -0.3265, -0.2775, -0.3144, 0.8471,  0.997, 0.006, -0.077,  -0.996, -0.084, 0.036,  0.12, 0.09, 0.01, 0.01],
  [42,  -21, 20, 7,  -0.7, -0.1, -0.1,  -40, 29, 22,  -0.831, -0.557, 0.006,  0.996,  -0.4951, -0.4976, -0.5272, 0.4788,  0.999, -0.002, -0.049,  -0.999, -0.014, -0.039,  0.03, 0.02, -0.01, -0.04],
  [58,  -32, 17, 10,  -0.7, -0.3, -0.2,  -68, 16, 34,  -0.964, -0.068, -0.259,  0.996,  -0.5651, -0.3243, -0.7573, 0.0447,  0.999, -0.029, 0.022,  -0.997, -0.009, -0.071,  -0.05, -0.04, 0.47, 0.09],
  [74,  -38, 15, 11,  -0.5, -0.5, -0.3,  -85, 9, 40,  -0.823, 0.336, -0.458,  0.995,  -0.4934, -0.0972, -0.8034, -0.3188,  1, -0.01, -0.003,  -0.993, -0.014, -0.119,  -0.03, -0.03, 0.96, 0.17],
  [90,  -40, 15, 11,  -0.2, -0.7, -0.4,  -91, 5, 43,  -0.644, 0.472, -0.602,  0.993,  -0.4466, 0.0573, -0.7449, -0.4924,  0.997, -0.003, 0.08,  -0.982, -0.058, -0.177,  0.07, 0.08, 1.55, 0.72],
  [97,  -27.5, 18, 10,  0.3, -1.2, -0.5,  -85, 8, 42,  -0.736, 0.537, -0.413,  0.992,  -0.5185, 0.0853, -0.7257, -0.444,  0.998, 0.052, 0.028,  -0.967, -0.089, -0.238,  0.01, 0.03, 1.08, 0.5],
  [104,  -4, 22, 7,  1.1, -1.5, -0.6,  -66, 21, 34,  -0.881, 0.394, -0.26,  0.995,  -0.5874, -0.0956, -0.7595, -0.2625,  0.997, 0.028, 0.075,  -0.921, -0.047, -0.386,  -0.08, -0.19, 0.64, 0.37],
  [109,  13, 23, 3,  1.6, -1.4, -0.6,  -38, 34, 19,  -0.996, 0.036, -0.078,  0.996,  -0.6144, -0.3341, -0.7113, -0.0708,  0.963, -0.082, 0.257,  -0.893, 0.064, -0.445,  -0.07, -0.28, 0.59, 0.34],
  [113,  24.5, 20.5, -0.5,  2, -1.1, -0.5,  -15, 40, 3,  -0.93, -0.353, 0.1,  0.998,  -0.5784, -0.407, -0.6503, 0.2774,  0.95, -0.099, 0.297,  -0.92, 0.112, -0.376,  -0.08, 0.3, 0.54, 0.54],
  [117,  32.5, 15.5, -4,  2.4, -0.8, -0.2,  6, 38, -12,  -0.609, -0.777, 0.16,  1,  -0.4147, -0.5162, -0.4202, 0.6205,  0.975, -0.042, 0.219,  -0.983, 0.049, -0.179,  0.97, 0.61, 0.92, 0.47],
  [121,  40, 10, -7,  2.7, -0.5, 0.2,  24, 33, -24,  -0.097, -0.988, 0.119,  1.003,  -0.2364, -0.0022, -0.0524, 0.9702,  0.995, 0.045, 0.085,  -0.991, -0.094, 0.094,  0.08, 0.62, 1.19, 0.7],
  [125,  47, 5, -8,  3.1, -0.3, 0.5,  40, 23, -32,  0.293, -0.95, 0.109,  0.996,  -0.4176, 0.4875, 0.3306, 0.6918,  0.988, 0.121, -0.093,  -0.928, -0.216, 0.302,  -2.14, -0.01, 0.69, 0.46],
  [130,  56, 1, -7,  3.5, -0.1, 0.9,  57, 9, -34,  0.691, -0.668, 0.276,  0.985,  -0.7094, 0.4462, 0.5144, 0.1818,  0.956, 0.133, -0.261,  -0.929, -0.191, 0.318,  -1.15, -0.61, -0.62, 0.93],
  [138,  70, -3, -5,  4.3, 0.1, 1.5,  81, -4, -28,  0.985, -0.03, 0.172,  0.913,  -0.8345, 0.1319, 0.4315, -0.3162,  0.936, 0.007, -0.353,  -0.97, -0.003, 0.242,  -0.25, -0.01, -0.92, 0.73],
  [150,  84, -4, -2,  5.3, 0.4, 2.3,  105, -8, -16,  0.697, 0.716, 0.044,  0.838,  -0.8064, -0.3961, 0.2704, -0.3459,  0.972, -0.033, -0.231,  -0.994, 0.105, 0.044,  -0.06, 0.42, -0.07, 0.55],
  [170,  94, -3, 0,  6.3, 0.6, 3,  120, -6, -6,  -0.095, 0.979, 0.178,  0.702,  -0.5314, -0.7637, 0.3608, 0.0648,  0.999, -0.013, -0.043,  -0.998, 0.002, -0.055,  0.16, 0.58, 0.59, 0.71],
  [200,  97, -2, 0,  6.6, 0.6, 3.2,  124, -2, -1,  0.186, 0.945, -0.268,  0.605,  -0.2712, -0.7892, 0.5451, -0.0806,  0.988, -0.139, -0.061,  -0.998, 0.001, 0.071,  -0.2, 0.54, -0.32, 1.05],
  [241,  97, -2, 0,  6.6, 0.6, 3.2,  124, 0, 0,  0.185, 0.942, -0.28,  0.601,  -0.2812, -0.7932, 0.5348, -0.0754,  0.991, -0.13, -0.029,  -0.996, -0.005, 0.089,  -0.2, 0.53, -0.31, 1.05],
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
