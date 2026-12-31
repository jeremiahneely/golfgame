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
  [0,  0, 20, -1,  0, 0, 0,  4, 34, -9,  -0.05, -0.969, 0.242,  0.997,  -0.3514, 0.0099, 0.0189, 0.936,  0.978, 0.121, -0.17,  -0.921, -0.265, 0.284,  0.37, 0.42, -0.02, 0.01],
  [12,  -2, 20, 0,  -0.3, 0, 0,  0, 34, -6,  -0.246, -0.954, 0.171,  0.996,  -0.3446, 0.0696, -0.0973, 0.9311,  0.989, 0.055, -0.136,  -0.994, -0.09, 0.06,  0.03, 0.04, -0.06, 0.04],
  [25,  -8, 20, 2,  -0.8, 0, 0,  -14, 33, 4,  -0.374, -0.91, 0.177,  0.997,  -0.3453, -0.2767, -0.2734, 0.8541,  0.994, 0.046, -0.097,  -0.991, -0.113, 0.073,  0.05, 0.04, -0.02, 0.01],
  [42,  -22, 18, 6,  -1.2, -0.1, 0,  -42, 25, 20,  -0.834, -0.492, 0.251,  0.996,  -0.5164, -0.5124, -0.5083, 0.4608,  0.998, -0.006, -0.055,  -0.999, -0.01, -0.036,  0.21, 0.14, 0.11, -0.05],
  [58,  -33, 15, 9,  -1.2, -0.3, 0,  -72, 13, 31,  -0.95, 0.103, 0.295,  0.996,  -0.7308, -0.2792, -0.6229, 0.0041,  0.982, -0.039, -0.182,  -0.993, 0.004, 0.12,  0.1, -0.03, 0.55, -0.25],
  [74,  -40, 13, 10,  -0.9, -0.5, 0,  -90, 5, 36,  -0.77, 0.634, -0.067,  0.995,  -0.5518, -0.028, -0.7559, -0.3512,  0.995, -0.053, -0.079,  -0.999, -0.006, -0.048,  0.4, 0.22, 0.6, 0.15],
  [90,  -42, 13, 10,  -0.3, -0.8, 0,  -98, 1, 38,  -0.698, 0.646, -0.309,  0.99,  -0.3501, 0.0595, -0.7341, -0.5788,  0.977, 0.105, -0.186,  -0.984, -0.09, 0.156,  0.84, 0.16, 0.79, 0.03],
  [97,  -26, 17, 8,  0.6, -1.4, 0,  -89, 8, 36,  -0.751, 0.654, -0.091,  0.993,  -0.5223, 0.0205, -0.6899, -0.5008,  0.989, -0.005, -0.145,  -0.998, -0.007, 0.058,  0.32, 0.33, 0.82, 0.11],
  [104,  0, 21, 4,  2, -1.8, 0,  -61, 22, 28,  -0.862, 0.292, 0.413,  0.992,  -0.8691, 0.0157, -0.4129, -0.2718,  0.969, -0.001, -0.248,  -0.996, 0.045, 0.074,  -0.28, 0.13, 0.57, 0.17],
  [109,  17, 21, 0,  2.9, -1.6, 0.2,  -35, 32, 15,  -0.887, -0.186, 0.423,  0.996,  -0.7467, -0.0898, -0.6519, 0.0966,  0.992, -0.002, -0.129,  -0.991, 0.042, -0.131,  -0.22, -0.11, 0.88, 0.09],
  [113,  27, 18, -3,  3.5, -1.4, 0.4,  -12, 37, 0,  -0.815, -0.511, 0.275,  0.998,  -0.4432, -0.3626, -0.766, 0.2921,  1, -0.005, -0.026,  -0.972, 0.059, -0.226,  0.27, 0.4, 1.33, 0.55],
  [117,  34.5, 13, -6,  4, -0.9, 0.6,  8, 36, -15,  -0.517, -0.811, 0.275,  0.999,  -0.3439, -0.4951, -0.4548, 0.6556,  1, -0.012, -0.014,  -0.989, 0.027, -0.145,  0.16, 0.12, 0.93, 0.99],
  [121,  41, 8, -9,  4.4, -0.5, 0.9,  24, 28, -28,  -0.044, -0.959, 0.281,  0.999,  -0.3541, 0.0085, -0.0046, 0.9352,  0.999, -0.009, -0.032,  -0.996, -0.074, 0.05,  -0.84, -0.09, 1.17, 0.9],
  [125,  48, 3, -10,  4.7, -0.1, 1.1,  38, 17, -35,  0.288, -0.912, 0.292,  0.994,  -0.4407, 0.5014, 0.4257, 0.6108,  0.999, 0.002, -0.047,  -0.958, -0.183, 0.222,  -1.38, 0.49, 1, 0.55],
  [130,  57, -1, -9,  5, 0.1, 1.4,  56, 4, -36,  0.666, -0.666, 0.336,  0.981,  -0.6543, 0.2357, 0.7063, 0.1326,  0.997, 0.025, -0.07,  -0.972, -0.164, 0.171,  -1.45, 0.72, -0.01, -0.04],
  [138,  71, -4, -6,  5.5, 0.4, 1.8,  82, -8, -29,  0.952, -0.138, 0.274,  0.923,  -0.9095, 0.1526, 0.0122, -0.3864,  0.997, 0.003, -0.083,  -0.999, -0.031, 0.032,  -0.45, -0.06, 0.02, -0.03],
  [150,  85, -5, -3,  6.2, 0.7, 2.4,  107, -11, -17,  0.969, -0.083, -0.234,  0.797,  -0.512, 0.065, 0.6748, -0.5276,  0.998, -0.025, -0.055,  -0.999, -0.008, -0.031,  -0.86, -0.09, -0.09, 0.09],
  [170,  95, -4, 0,  6.9, 0.8, 3,  122, -8, -7,  0.371, 0.89, -0.265,  0.67,  -0.4, -0.6978, 0.5475, -0.2309,  0.998, -0.011, -0.058,  -1, -0.008, -0.02,  -0.42, 0.42, -0.11, 0.7],
  [200,  98, -2, 0,  7.1, 0.9, 3.2,  126, -3, -1,  0.149, 0.958, -0.245,  0.602,  -0.2691, -0.7962, 0.5361, -0.0795,  0.993, -0.114, 0.012,  -0.999, 0.012, 0.043,  -0.2, 0.55, -0.32, 1.03],
  [241,  98, -2, 0,  7.1, 0.9, 3.2,  126, -1, 0,  0.127, 0.955, -0.266,  0.61,  -0.2654, -0.7964, 0.5384, -0.0734,  0.959, -0.279, 0.049,  -0.999, 0.009, 0.044,  -0.2, 0.56, -0.33, 1.03],
// driver ends
  ],
  iron: [
// iron begins
  [0,  0, 23, 0,  0, 0, 0,  3, 40, -6,  -0.105, -0.993, 0.05,  0.996,  -0.2548, -0.0039, -0.0223, 0.9667,  0.967, 0.136, -0.215,  -0.952, -0.241, 0.189,  0.34, 0.65, -0.01, 0.01],
  [12,  -2, 23, 1,  -0.2, 0, 0,  0, 40, -4,  -0.239, -0.971, 0.013,  0.996,  -0.2503, 0.0552, -0.1412, 0.9562,  0.99, 0.07, -0.125,  -0.992, -0.111, 0.059,  0.17, 0.21, -0.02, 0.02],
  [25,  -8, 23, 3,  -0.5, 0, 0,  -14, 38, 6,  -0.4, -0.906, 0.142,  0.997,  -0.3303, -0.3017, -0.3057, 0.8405,  0.995, 0.023, -0.095,  -0.995, -0.087, 0.05,  0.1, 0.06, -0.04, 0.02],
  [42,  -21, 20, 7,  -0.7, -0.1, 0,  -40, 29, 22,  -0.833, -0.468, 0.295,  0.996,  -0.5771, -0.5652, -0.4397, 0.3926,  0.998, -0.002, -0.056,  -0.999, -0.016, -0.035,  0.12, 0.07, 0.2, -0.06],
  [58,  -32, 17, 10,  -0.6, -0.3, 0,  -68, 16, 34,  -0.942, 0.079, 0.326,  0.996,  -0.7237, -0.283, -0.6291, 0.017,  0.992, -0.025, -0.126,  -0.997, -0.005, 0.071,  0.16, 0, 0.63, -0.24],
  [74,  -38, 15, 11,  -0.3, -0.5, 0,  -85, 8, 39,  -0.788, 0.615, -0.02,  0.995,  -0.6354, -0.039, -0.7034, -0.3162,  0.997, -0.029, -0.07,  -0.999, -0.011, -0.044,  0.14, 0.26, 0.56, 0.16],
  [90,  -40, 15, 11,  0.2, -0.7, 0,  -91, 4, 41,  -0.759, 0.584, -0.289,  0.993,  -0.4627, 0.0737, -0.7404, -0.482,  0.997, 0.039, -0.067,  -0.999, -0.048, -0.004,  0.33, 0.17, 1.02, -0.18],
  [97,  -25, 19, 9,  0.9, -1.2, 0,  -83, 11, 39,  -0.798, 0.6, -0.053,  0.993,  -0.5811, -0.0311, -0.6912, -0.4285,  0.993, -0.011, -0.114,  -1, -0.009, 0.007,  0.13, 0.29, 0.99, -0.01],
  [104,  0, 23, 5,  2, -1.5, 0,  -57, 25, 31,  -0.839, 0.263, 0.477,  0.993,  -0.9045, 0.0045, -0.3421, -0.2547,  0.979, 0.014, -0.202,  -0.998, 0.039, 0.058,  -0.31, 0.12, 0.64, 0.15],
  [109,  16, 23, 2,  2.7, -1.4, 0.2,  -33, 36, 18,  -0.875, -0.175, 0.452,  0.996,  -0.7377, -0.0666, -0.6629, 0.1094,  0.994, -0.005, -0.112,  -0.987, 0.052, -0.149,  -0.18, -0.06, 0.98, 0.3],
  [113,  26, 20, -1,  3.2, -1.1, 0.4,  -11, 41, 4,  -0.848, -0.481, 0.221,  0.998,  -0.5133, -0.3355, -0.7449, 0.263,  1, -0.004, -0.025,  -0.968, 0.073, -0.24,  0.23, 0.33, 1.43, 0.85],
  [117,  33.5, 15, -4,  3.6, -0.7, 0.6,  9, 41, -10,  -0.592, -0.794, 0.138,  0.998,  -0.348, -0.4616, -0.4949, 0.6487,  1, -0.014, -0.014,  -0.989, 0.025, -0.143,  -0.3, 0, 0.93, 1.01],
  [121,  40, 10, -7,  3.9, -0.3, 0.9,  26, 34, -21,  -0.143, -0.979, 0.148,  0.997,  -0.2515, -0.0045, -0.0525, 0.9664,  0.999, -0.008, -0.032,  -0.99, -0.112, 0.082,  -1.72, 0.59, 1.28, 0.84],
  [125,  47, 5, -8,  4.2, 0, 1.1,  40, 23, -28,  0.206, -0.945, 0.253,  0.992,  -0.3916, 0.4341, 0.4074, 0.7016,  0.999, 0.002, -0.047,  -0.94, -0.227, 0.254,  -1.75, 0.86, 0.95, 0.56],
  [130,  56, 1, -7,  4.5, 0.3, 1.4,  57, 9, -31,  0.587, -0.701, 0.405,  0.984,  -0.6752, 0.3005, 0.6441, 0.1972,  0.997, 0.025, -0.07,  -0.977, -0.149, 0.15,  -1.23, 0.37, -0.05, -0.05],
  [138,  70, -3, -5,  5, 0.5, 1.8,  81, -4, -27,  0.934, -0.183, 0.307,  0.924,  -0.9063, 0.1947, 0.2242, -0.3008,  0.997, 0.003, -0.083,  -1, -0.008, -0.005,  -0.32, -0.1, -0.12, 0.05],
  [150,  84, -4, -2,  5.7, 0.8, 2.4,  105, -8, -16,  0.963, 0.203, -0.175,  0.797,  -0.7265, -0.1345, 0.4543, -0.4977,  0.998, -0.025, -0.055,  -1, -0.008, -0.001,  -0.47, -0.05, 0.02, 0.1],
  [170,  94, -3, 0,  6.4, 1, 3,  120, -6, -6,  0.296, 0.923, -0.245,  0.67,  -0.4046, -0.71, 0.5341, -0.2167,  0.998, -0.011, -0.058,  -1, 0.001, -0.027,  -0.35, 0.46, -0.13, 0.82],
  [200,  97, -2, 0,  6.6, 1.1, 3.2,  124, -2, -1,  0.17, 0.953, -0.252,  0.598,  -0.245, -0.787, 0.5483, -0.1414,  0.993, -0.114, 0.012,  -0.998, 0.004, 0.066,  -0.27, 0.6, -0.56, 1.17],
  [241,  97, -2, 0,  6.6, 1.1, 3.2,  124, 0, 0,  0.133, 0.952, -0.275,  0.611,  -0.2416, -0.7826, 0.556, -0.1419,  0.959, -0.28, 0.049,  -0.995, -0.076, 0.06,  -0.27, 0.61, -0.58, 1.18],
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
