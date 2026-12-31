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
  [0,  0, 20, -1,  0, 0, 0,  4, 34, -9,  -0.06, -0.973, 0.224,  0.997,  -0.3404, 0.0102, 0.0204, 0.94,  0.985, 0.107, -0.135,  -0.916, -0.279, 0.289,  0.39, 0.52, -0.03, 0.02],
  [12,  -2, 20, 0,  -0.3, 0, 0,  0, 34, -6,  -0.242, -0.958, 0.153,  0.996,  -0.3343, 0.0711, -0.0973, 0.9347,  0.987, 0.065, -0.144,  -0.995, -0.087, 0.053,  0.05, 0.06, -0.07, 0.04],
  [25,  -8, 20, 2,  -0.8, 0, 0,  -14, 33, 4,  -0.377, -0.91, 0.175,  0.997,  -0.3455, -0.277, -0.2742, 0.8537,  0.995, 0.035, -0.092,  -0.99, -0.117, 0.076,  0.04, 0.02, -0.02, 0.01],
  [42,  -22, 18, 6,  -1.2, -0.1, 0,  -42, 25, 20,  -0.837, -0.488, 0.246,  0.996,  -0.5204, -0.5166, -0.5038, 0.4566,  0.998, -0.002, -0.062,  -1, -0.015, -0.027,  0.21, 0.14, 0.08, -0.05],
  [58,  -33, 15, 9,  -1.2, -0.3, 0,  -72, 13, 31,  -0.951, 0.099, 0.294,  0.996,  -0.7113, -0.2783, -0.6452, 0.0146,  0.983, -0.034, -0.182,  -0.993, 0.007, 0.114,  0.16, -0.04, 0.52, -0.16],
  [74,  -40, 13, 10,  -1, -0.5, 0,  -90, 5, 36,  -0.791, 0.603, -0.106,  0.995,  -0.5556, -0.032, -0.7503, -0.3568,  0.995, -0.055, -0.079,  -0.999, 0.001, -0.038,  0.32, 0.21, 0.57, 0.09],
  [90,  -42, 13, 10,  -0.6, -0.8, 0,  -98, 1, 38,  -0.697, 0.648, -0.308,  0.99,  -0.352, 0.0572, -0.7351, -0.5765,  0.973, 0.144, -0.178,  -0.976, -0.172, 0.137,  0.84, 0.16, 0.78, 0.07],
  [97,  -26, 17, 8,  0, -1.4, 0,  -89, 8, 37,  -0.773, 0.618, -0.145,  0.993,  -0.4108, -0.0574, -0.7493, -0.5162,  0.989, -0.013, -0.148,  -0.996, -0.084, 0.02,  0.62, 0.26, 0.75, 0.09],
  [104,  0, 21, 4,  0.9, -1.8, 0,  -61, 22, 20,  -0.955, 0.204, 0.216,  0.993,  -0.7329, -0.1307, -0.5889, -0.3146,  0.958, -0.049, -0.284,  -0.99, 0.062, 0.128,  -0.18, 0.09, 0.57, 0.16],
  [109,  17, 21, 0,  1.5, -1.7, 0.2,  -35, 32, 6,  -0.918, -0.159, 0.364,  0.994,  -0.8794, -0.0061, -0.476, 0.0032,  0.991, -0.004, -0.137,  -0.996, 0.079, -0.045,  0.16, 0.02, 0.62, -0.05],
  [113,  27, 18, -3,  2, -1.4, 0.4,  -12, 37, -8,  -0.711, -0.458, 0.533,  0.997,  -0.5629, -0.2178, -0.7267, 0.3281,  1, -0.005, -0.026,  -0.958, 0.066, -0.278,  0.43, 0.28, 0.92, -0.09],
  [117,  34.5, 13, -6,  2.4, -1.1, 0.6,  8, 36, -21,  -0.354, -0.775, 0.523,  0.999,  -0.3737, -0.4566, -0.4869, 0.6441,  1, -0.012, -0.014,  -0.962, 0.028, -0.273,  0.26, 0.22, 1.63, 0.56],
  [121,  41, 8, -9,  2.8, -0.7, 0.9,  24, 28, -30,  0.028, -0.954, 0.299,  0.999,  -0.3284, -0.0091, 0.0032, 0.9445,  0.999, -0.009, -0.032,  -0.997, -0.058, 0.043,  0.45, 0.49, 1.25, 0.79],
  [125,  48, 3, -10,  3.2, -0.5, 1.1,  38, 17, -34,  0.291, -0.926, 0.241,  0.994,  -0.468, 0.4966, 0.421, 0.5977,  0.999, 0.002, -0.047,  -0.937, -0.175, 0.302,  -0.17, 0.21, 0.39, 0.45],
  [130,  57, -1, -9,  3.7, -0.3, 1.4,  56, 4, -36,  0.674, -0.678, 0.293,  0.981,  -0.6727, 0.2047, 0.6985, 0.1331,  0.997, 0.025, -0.07,  -0.958, -0.148, 0.246,  -1.01, 0.65, -0.69, 0.9],
  [138,  71, -4, -6,  4.6, -0.1, 1.8,  82, -8, -30,  0.943, -0.16, 0.291,  0.902,  -0.8928, 0.2134, 0.2911, -0.2694,  0.997, 0.003, -0.083,  -0.997, 0.08, 0.013,  -0.31, -0.12, 0.8, -0.55],
  [150,  85, -5, -3,  5.8, 0.2, 2.4,  107, -11, -17,  0.987, 0.035, -0.158,  0.791,  -0.5687, 0.0266, 0.644, -0.511,  0.998, -0.025, -0.055,  -1, 0.003, -0.013,  -0.68, -0.21, 0.4, -0.39],
  [170,  95, -4, 0,  6.8, 0.6, 3,  122, -8, -7,  0.392, 0.889, -0.237,  0.669,  -0.4216, -0.7164, 0.5181, -0.2015,  0.998, -0.011, -0.058,  -1, 0.003, -0.031,  -0.38, 0.4, -0.09, 0.68],
  [200,  98, -2, 0,  7.1, 0.6, 3.2,  126, -3, -1,  0.147, 0.957, -0.248,  0.604,  -0.2701, -0.7935, 0.5389, -0.0832,  0.993, -0.114, 0.012,  -0.999, -0.008, 0.047,  -0.21, 0.56, -0.33, 1.04],
  [241,  98, -2, 0,  7.1, 0.6, 3.2,  126, -1, 0,  0.127, 0.955, -0.269,  0.611,  -0.2662, -0.7949, 0.5399, -0.0752,  0.959, -0.279, 0.049,  -0.999, -0.011, 0.047,  -0.21, 0.56, -0.34, 1.03],
// driver ends
  ],
  iron: [
// iron begins
  [0,  0, 23, 0,  0, 0, 0,  3, 40, -6,  -0.109, -0.994, 0.026,  0.996,  -0.2441, -0.0038, -0.0222, 0.9695,  0.975, 0.099, -0.197,  -0.942, -0.267, 0.205,  0.32, 0.66, -0.01, 0.01],
  [12,  -2, 23, 1,  -0.2, 0, 0,  0, 40, -4,  -0.242, -0.97, 0,  0.996,  -0.2446, 0.0578, -0.1409, 0.9576,  0.99, 0.068, -0.124,  -0.992, -0.111, 0.052,  0.16, 0.2, -0.02, 0.02],
  [25,  -8, 23, 3,  -0.5, 0, 0,  -14, 38, 6,  -0.4, -0.906, 0.138,  0.997,  -0.3268, -0.2935, -0.3087, 0.8436,  0.995, 0.021, -0.096,  -0.995, -0.082, 0.049,  0.11, 0.07, -0.03, 0.01],
  [42,  -21, 20, 7,  -0.7, -0.1, 0,  -40, 29, 22,  -0.836, -0.464, 0.292,  0.996,  -0.5802, -0.5688, -0.435, 0.3881,  0.998, 0.001, -0.061,  -0.999, -0.022, -0.025,  0.11, 0.07, 0.17, -0.07],
  [58,  -32, 17, 10,  -0.7, -0.3, 0,  -68, 16, 34,  -0.943, 0.079, 0.325,  0.996,  -0.7126, -0.283, -0.6415, 0.0247,  0.992, -0.024, -0.127,  -0.998, 0.001, 0.068,  0.2, 0.02, 0.57, -0.19],
  [74,  -38, 15, 11,  -0.5, -0.5, 0,  -85, 8, 39,  -0.811, 0.582, -0.054,  0.995,  -0.6352, -0.0418, -0.7011, -0.3213,  0.997, -0.034, -0.071,  -0.999, -0.008, -0.041,  0.03, 0.2, 0.47, 0.11],
  [90,  -40, 15, 11,  -0.2, -0.7, 0,  -91, 4, 41,  -0.759, 0.583, -0.289,  0.993,  -0.4881, 0.0891, -0.7246, -0.4783,  0.997, 0.042, -0.058,  -0.997, -0.075, -0.003,  0.27, 0.14, 0.97, -0.17],
  [97,  -25, 19, 9,  0.3, -1.2, 0,  -83, 11, 41,  -0.839, 0.535, -0.102,  0.994,  -0.4695, -0.0935, -0.7512, -0.4544,  0.994, -0.015, -0.107,  -0.995, -0.086, -0.048,  0.27, 0.23, 0.95, -0.13],
  [104,  0, 23, 5,  1.1, -1.5, 0,  -57, 25, 25,  -0.939, 0.208, 0.273,  0.994,  -0.7872, -0.1343, -0.5288, -0.2875,  0.972, 0.012, -0.233,  -0.994, 0.049, 0.101,  -0.27, 0.03, 0.7, 0.1],
  [109,  16, 23, 2,  1.6, -1.4, 0.2,  -33, 36, 11,  -0.886, -0.11, 0.45,  0.995,  -0.8312, 0.0047, -0.5559, 0.0041,  0.994, -0.005, -0.113,  -0.995, 0.069, -0.078,  0.05, 0.07, 0.57, 0.07],
  [113,  26, 20, -1,  2, -1.1, 0.4,  -11, 41, -4,  -0.712, -0.455, 0.535,  0.997,  -0.6131, -0.174, -0.6936, 0.3358,  1, -0.004, -0.025,  -0.944, 0.092, -0.316,  0.35, 0.18, 0.8, 0.16],
  [117,  33.5, 15, -4,  2.4, -0.8, 0.6,  9, 41, -17,  -0.399, -0.812, 0.427,  1,  -0.3759, -0.4106, -0.5306, 0.6392,  1, -0.014, -0.014,  -0.942, 0.063, -0.329,  -0.1, 0.1, 1.24, 0.46],
  [121,  40, 10, -7,  2.7, -0.5, 0.9,  26, 34, -27,  -0.048, -0.991, 0.127,  0.999,  -0.229, -0.0291, -0.0493, 0.9718,  0.999, -0.008, -0.032,  -0.997, -0.074, 0.009,  -1.41, 0.51, 1.15, 0.63],
  [125,  47, 5, -8,  3.1, -0.3, 1.1,  40, 23, -32,  0.217, -0.965, 0.146,  0.994,  -0.4088, 0.4261, 0.4102, 0.695,  0.999, 0.002, -0.047,  -0.937, -0.21, 0.278,  -0.77, 0.19, 0.45, 0.43],
  [130,  56, 1, -7,  3.5, -0.1, 1.4,  57, 9, -34,  0.599, -0.735, 0.318,  0.983,  -0.6942, 0.2804, 0.6351, 0.1903,  0.997, 0.025, -0.07,  -0.973, -0.144, 0.182,  -0.87, 0.04, -0.55, 0.73],
  [138,  70, -3, -5,  4.3, 0.1, 1.8,  81, -4, -28,  0.914, -0.221, 0.34,  0.917,  -0.8316, 0.2586, 0.4426, -0.2137,  0.997, 0.003, -0.083,  -1, 0.009, 0.026,  -0.31, -0.1, -0.86, 0.51],
  [150,  84, -4, -2,  5.3, 0.4, 2.4,  105, -8, -16,  0.969, 0.225, -0.107,  0.795,  -0.7225, -0.1505, 0.4738, -0.4806,  0.998, -0.025, -0.055,  -1, -0.006, -0.025,  -0.45, -0.03, -0.49, 0.27],
  [170,  94, -3, 0,  6.3, 0.6, 3,  120, -6, -6,  0.302, 0.932, -0.2,  0.669,  -0.456, -0.7258, 0.4923, -0.1512,  0.998, -0.011, -0.058,  -0.999, -0.001, -0.034,  -0.26, 0.45, -0.01, 0.75],
  [200,  97, -2, 0,  6.6, 0.6, 3.2,  124, -2, -1,  0.162, 0.955, -0.248,  0.603,  -0.2754, -0.7885, 0.5422, -0.0918,  0.993, -0.114, 0.012,  -0.998, -0.001, 0.065,  -0.21, 0.56, -0.33, 1.05],
  [241,  97, -2, 0,  6.6, 0.6, 3.2,  124, 0, 0,  0.14, 0.953, -0.269,  0.611,  -0.2755, -0.7917, 0.5399, -0.0768,  0.959, -0.28, 0.049,  -0.997, -0.012, 0.07,  -0.2, 0.57, -0.33, 1.04],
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
