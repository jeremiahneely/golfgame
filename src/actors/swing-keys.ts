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
  [0,  0, 20, -1,  0, 0, 0,  4, 34, -9,  -0.05, -0.982, 0.181,  0.996,  -0.337, 0.0089, 0.0195, 0.9413,  0.974, 0.094, -0.206,  -0.93, -0.275, 0.245,  0.27, 0.27, -0.01, 0.01],
  [12,  -2, 20, 0,  -0.3, 0, 0,  0, 34, -6,  -0.24, -0.96, 0.141,  0.996,  -0.3284, 0.0727, -0.0975, 0.9367,  0.988, 0.066, -0.141,  -0.995, -0.091, 0.052,  0.03, 0.02, -0.05, 0.03],
  [25,  -8, 20, 2,  -0.8, 0, 0,  -14, 33, 4,  -0.378, -0.91, 0.171,  0.997,  -0.3459, -0.2784, -0.2736, 0.8532,  0.995, 0.029, -0.095,  -0.99, -0.116, 0.075,  0.05, 0.03, -0.02, 0.01],
  [42,  -22, 18, 6,  -1.2, -0.1, 0,  -42, 25, 20,  -0.838, -0.487, 0.247,  0.996,  -0.5206, -0.5169, -0.5036, 0.4564,  0.998, 0, -0.06,  -1, -0.014, -0.028,  0.21, 0.13, 0.08, -0.05],
  [58,  -33, 15, 9,  -1.2, -0.3, 0,  -72, 13, 31,  -0.951, 0.098, 0.294,  0.996,  -0.7107, -0.2783, -0.6459, 0.0151,  0.982, -0.036, -0.184,  -0.993, 0.006, 0.114,  0.16, -0.04, 0.51, -0.16],
  [74,  -40, 13, 10,  -1, -0.5, 0,  -90, 5, 36,  -0.791, 0.604, -0.104,  0.995,  -0.5589, -0.0303, -0.7479, -0.3569,  0.996, -0.051, -0.077,  -0.999, 0.001, -0.037,  0.31, 0.21, 0.56, 0.1],
  [90,  -42, 13, 10,  -0.6, -0.8, 0,  -98, 1, 38,  -0.697, 0.647, -0.309,  0.99,  -0.3469, 0.0527, -0.7372, -0.5775,  0.971, 0.168, -0.171,  -0.976, -0.158, 0.148,  0.85, 0.15, 0.78, 0.07],
  [97,  -26, 17, 8,  0, -1.4, 0,  -89, 8, 37,  -0.769, 0.619, -0.162,  0.993,  -0.4084, -0.0613, -0.7481, -0.5195,  0.993, 0.01, -0.116,  -0.997, -0.077, 0.022,  0.6, 0.27, 0.76, 0.09],
  [104,  0, 21, 4,  0.9, -1.8, 0,  -61, 22, 20,  -0.958, 0.196, 0.211,  0.994,  -0.7082, -0.1471, -0.6177, -0.3086,  0.96, -0.105, -0.259,  -0.994, 0.059, 0.094,  -0.17, 0.08, 0.58, 0.14],
  [109,  17, 21, 0,  1.5, -1.7, 0.2,  -35, 32, 6,  -0.92, -0.161, 0.356,  0.993,  -0.865, -0.0034, -0.5018, -0.0013,  0.994, -0.05, -0.093,  -0.994, 0.086, -0.065,  0.2, 0.07, 0.63, -0.07],
  [113,  27, 18, -3,  2, -1.4, 0.4,  -12, 37, -8,  -0.711, -0.462, 0.529,  0.997,  -0.5632, -0.2044, -0.7313, 0.326,  0.997, -0.024, 0.073,  -0.98, 0.065, -0.186,  0.58, 0.34, 0.91, -0.17],
  [117,  34.5, 13, -6,  2.4, -1.1, 0.6,  8, 36, -21,  -0.353, -0.768, 0.535,  0.996,  -0.4004, -0.4883, -0.4711, 0.6159,  0.995, 0.004, 0.104,  -0.989, 0.021, -0.149,  0.13, 0.16, 1.48, 0.28],
  [121,  41, 8, -9,  2.8, -0.7, 0.9,  24, 28, -30,  0.023, -0.98, 0.197,  0.997,  -0.3288, 0.0033, 0.0024, 0.9444,  0.997, 0.071, 0.01,  -0.998, -0.06, 0.036,  2.21, 0.57, 1.28, 0.52],
  [125,  48, 3, -10,  3.2, -0.5, 1.1,  38, 17, -34,  0.389, -0.896, 0.215,  1,  -0.5297, 0.4942, 0.3562, 0.5902,  0.97, 0.164, -0.18,  -0.951, -0.171, 0.257,  -0.14, 0.48, 0.58, 0.5],
  [130,  57, -1, -9,  3.7, -0.3, 1.4,  56, 4, -36,  0.782, -0.462, 0.418,  0.987,  -0.837, 0.1783, 0.4839, 0.1828,  0.958, 0.144, -0.25,  -0.954, -0.155, 0.255,  -0.83, 0.89, -0.35, 0.42],
  [138,  71, -4, -6,  4.6, -0.1, 1.8,  82, -8, -30,  0.96, 0.013, 0.28,  0.906,  -0.8072, 0.1761, 0.3591, -0.4342,  0.975, -0.08, -0.205,  -0.991, 0.042, 0.126,  -0.52, 0, 1.08, -0.56],
  [150,  85, -5, -3,  5.8, 0.2, 2.4,  107, -11, -17,  0.84, 0.52, -0.158,  0.828,  -0.6442, -0.3364, 0.3993, -0.5589,  0.969, -0.144, -0.201,  -0.994, 0.095, 0.046,  -0.65, 0, 0.03, 0.33],
  [170,  95, -4, 0,  6.8, 0.6, 3,  122, -8, -7,  0.089, 0.996, -0.003,  0.701,  -0.5057, -0.7128, 0.4815, 0.0656,  0.997, -0.067, -0.047,  -0.999, 0.032, -0.032,  -0.09, 0.6, 0.33, 0.7],
  [200,  98, -2, 0,  7.1, 0.6, 3.2,  126, -3, -1,  0.173, 0.947, -0.271,  0.604,  -0.2621, -0.8007, 0.5335, -0.0746,  0.993, -0.084, -0.087,  -0.997, 0, 0.072,  -0.25, 0.54, -0.33, 1.05],
  [241,  98, -2, 0,  7.1, 0.6, 3.2,  126, -1, 0,  0.183, 0.939, -0.29,  0.601,  -0.271, -0.7964, 0.5348, -0.0787,  0.994, -0.084, -0.077,  -0.998, -0.009, 0.061,  -0.23, 0.54, -0.33, 1.04],
// driver ends
  ],
  iron: [
// iron begins
  [0,  0, 23, 0,  0, 0, 0,  3, 40, -6,  -0.109, -0.994, 0.012,  0.996,  -0.2407, -0.0038, -0.0221, 0.9704,  0.974, 0.096, -0.207,  -0.943, -0.268, 0.196,  0.32, 0.6, -0.01, 0.01],
  [12,  -2, 23, 1,  -0.2, 0, 0,  0, 40, -4,  -0.241, -0.971, -0.004,  0.996,  -0.2424, 0.0602, -0.1412, 0.958,  0.989, 0.069, -0.127,  -0.993, -0.109, 0.052,  0.16, 0.19, -0.02, 0.01],
  [25,  -8, 23, 3,  -0.5, 0, 0,  -14, 38, 6,  -0.398, -0.907, 0.138,  0.997,  -0.3282, -0.2983, -0.3072, 0.842,  0.995, 0.018, -0.094,  -0.995, -0.091, 0.051,  0.11, 0.07, -0.04, 0.01],
  [42,  -21, 20, 7,  -0.7, -0.1, 0,  -40, 29, 22,  -0.836, -0.466, 0.29,  0.996,  -0.5782, -0.5672, -0.4375, 0.3907,  0.998, 0.001, -0.06,  -1, -0.016, -0.028,  0.11, 0.07, 0.17, -0.06],
  [58,  -32, 17, 10,  -0.7, -0.3, 0,  -68, 16, 34,  -0.942, 0.077, 0.325,  0.996,  -0.7143, -0.2833, -0.6395, 0.0247,  0.991, -0.027, -0.128,  -0.997, -0.002, 0.074,  0.2, 0.02, 0.57, -0.19],
  [74,  -38, 15, 11,  -0.5, -0.5, 0,  -85, 8, 39,  -0.815, 0.576, -0.054,  0.995,  -0.6339, -0.0438, -0.7016, -0.3226,  0.997, -0.023, -0.068,  -0.999, -0.008, -0.044,  0, 0.18, 0.48, 0.1],
  [90,  -40, 15, 11,  -0.2, -0.7, 0,  -91, 4, 41,  -0.759, 0.583, -0.29,  0.993,  -0.5029, 0.096, -0.7148, -0.4765,  0.998, 0.032, -0.061,  -0.998, -0.069, 0.014,  0.24, 0.14, 1, -0.19],
  [97,  -25, 19, 9,  0.3, -1.2, 0,  -83, 11, 41,  -0.839, 0.525, -0.144,  0.994,  -0.4269, -0.1191, -0.7754, -0.4498,  0.999, 0.006, -0.051,  -0.993, -0.09, -0.07,  0.5, 0.21, 0.96, -0.16],
  [104,  0, 23, 5,  1.1, -1.5, 0,  -57, 25, 25,  -0.949, 0.181, 0.259,  0.994,  -0.7141, -0.1805, -0.6208, -0.2685,  0.981, -0.053, -0.189,  -0.999, 0.022, 0.037,  -0.03, 0.1, 0.7, 0],
  [109,  16, 23, 2,  1.6, -1.4, 0.2,  -33, 36, 11,  -0.874, -0.123, 0.47,  0.994,  -0.771, -0.0012, -0.6366, -0.0176,  0.997, -0.019, -0.076,  -0.995, 0.076, -0.067,  0.15, 0.2, 0.53, 0.02],
  [113,  26, 20, -1,  2, -1.1, 0.4,  -11, 41, -4,  -0.687, -0.468, 0.556,  0.997,  -0.6377, -0.1466, -0.6796, 0.3317,  0.999, -0.015, 0.049,  -0.985, 0.071, -0.16,  0.41, 0.39, 0.74, 0.05],
  [117,  33.5, 15, -4,  2.4, -0.8, 0.6,  9, 41, -17,  -0.359, -0.82, 0.446,  1,  -0.4028, -0.4304, -0.5275, 0.6117,  0.996, -0.016, 0.091,  -0.988, 0.021, -0.151,  0.01, -0.76, 1.19, 0.27],
  [121,  40, 10, -7,  2.7, -0.5, 0.9,  26, 34, -27,  -0.063, -0.995, 0.082,  1.002,  -0.2281, -0.0219, -0.048, 0.9722,  0.999, 0.036, 0.015,  -0.997, -0.072, 0.022,  -1.71, 0.6, 1.24, 0.43],
  [125,  47, 5, -8,  3.1, -0.3, 1.1,  40, 23, -32,  0.268, -0.951, 0.157,  0.989,  -0.4725, 0.4461, 0.3378, 0.6809,  0.987, 0.103, -0.121,  -0.97, -0.15, 0.192,  -2, 0.68, 0.44, 0.4],
  [130,  56, 1, -7,  3.5, -0.1, 1.4,  57, 9, -34,  0.677, -0.524, 0.517,  0.988,  -0.839, 0.3114, 0.3861, 0.2237,  0.978, 0.093, -0.185,  -0.975, -0.122, 0.188,  -0.84, 0.66, -0.49, 0.64],
  [138,  70, -3, -5,  4.3, 0.1, 1.8,  81, -4, -28,  0.955, -0.064, 0.29,  0.922,  -0.8191, 0.1874, 0.4179, -0.3455,  0.972, -0.032, -0.235,  -0.99, 0.022, 0.137,  -0.42, -0.1, -1.28, 0.56],
  [150,  84, -4, -2,  5.3, 0.4, 2.4,  105, -8, -16,  0.751, 0.66, 0.003,  0.844,  -0.7191, -0.3988, 0.3513, -0.4478,  0.979, -0.09, -0.184,  -0.998, 0.055, 0.031,  -0.38, 0.21, -0.35, 0.55],
  [170,  94, -3, 0,  6.3, 0.6, 3,  120, -6, -6,  -0.008, 0.997, 0.072,  0.702,  -0.4625, -0.7588, 0.4556, 0.0522,  0.999, -0.023, -0.042,  -0.999, 0.019, -0.041,  0.04, 0.59, 0.51, 0.75],
  [200,  97, -2, 0,  6.6, 0.6, 3.2,  124, -2, -1,  0.188, 0.944, -0.269,  0.605,  -0.2652, -0.7918, 0.5425, -0.092,  0.991, -0.108, -0.083,  -0.997, -0.002, 0.073,  -0.22, 0.54, -0.36, 1.07],
  [241,  97, -2, 0,  6.6, 0.6, 3.2,  124, 0, 0,  0.192, 0.939, -0.286,  0.602,  -0.2753, -0.7925, 0.5379, -0.0823,  0.992, -0.103, -0.072,  -0.997, 0, 0.075,  -0.22, 0.54, -0.34, 1.07],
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
