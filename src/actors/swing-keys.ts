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
  [0,  0, 20, -1,  0, 0, 0,  4, 34, -9,  -0.06, -0.968, 0.243,  0.997,  -0.3408, 0.0108, 0.0204, 0.9398,  0.984, 0.107, -0.139,  -0.915, -0.276, 0.294,  0.41, 0.55, -0.04, 0.03],
  [12,  -2, 20, 0,  -0.3, 0, 0,  0, 34, -6,  -0.246, -0.957, 0.156,  0.996,  -0.3386, 0.0705, -0.0968, 0.9333,  0.99, 0.049, -0.131,  -0.994, -0.094, 0.064,  0.04, 0.06, -0.06, 0.04],
  [25,  -8, 20, 2,  -0.8, 0, 0,  -14, 33, 4,  -0.375, -0.91, 0.178,  0.997,  -0.3447, -0.2754, -0.2747, 0.8543,  0.995, 0.044, -0.093,  -0.991, -0.117, 0.073,  0.05, 0.03, -0.02, 0.01],
  [42,  -22, 18, 6,  -1.2, -0.1, 0,  -42, 25, 20,  -0.837, -0.489, 0.245,  0.996,  -0.5175, -0.5137, -0.507, 0.4597,  0.998, -0.006, -0.06,  -0.999, -0.011, -0.03,  0.21, 0.14, 0.11, -0.05],
  [58,  -33, 15, 9,  -1.2, -0.3, 0,  -72, 13, 31,  -0.951, 0.1, 0.294,  0.996,  -0.7213, -0.2786, -0.634, 0.008,  0.982, -0.036, -0.186,  -0.993, 0.005, 0.119,  0.13, -0.04, 0.51, -0.23],
  [74,  -40, 13, 10,  -1, -0.5, 0,  -90, 5, 36,  -0.774, 0.624, -0.106,  0.995,  -0.5545, -0.0344, -0.7512, -0.3565,  0.995, -0.057, -0.077,  -0.999, 0.001, -0.04,  0.34, 0.23, 0.57, 0.14],
  [90,  -42, 13, 10,  -0.6, -0.8, 0,  -98, 1, 38,  -0.697, 0.647, -0.309,  0.99,  -0.3485, 0.0576, -0.7345, -0.5794,  0.972, 0.139, -0.187,  -0.98, -0.142, 0.137,  0.85, 0.16, 0.77, 0.06],
  [97,  -26, 17, 8,  0, -1.4, 0,  -89, 8, 37,  -0.766, 0.633, -0.114,  0.992,  -0.4575, -0.0067, -0.7299, -0.5078,  0.989, -0.014, -0.147,  -0.999, -0.022, 0.05,  0.5, 0.29, 0.71, 0.13],
  [104,  0, 21, 4,  0.9, -1.8, 0,  -61, 22, 20,  -0.937, 0.24, 0.253,  0.992,  -0.8174, -0.0312, -0.4871, -0.3058,  0.957, -0.049, -0.284,  -0.978, 0.131, 0.161,  -0.18, 0.11, 0.57, 0.11],
  [109,  17, 21, 0,  1.5, -1.7, 0.2,  -35, 32, 6,  -0.92, -0.18, 0.348,  0.995,  -0.7896, -0.0431, -0.6091, 0.0603,  0.991, -0.004, -0.137,  -0.988, 0.086, -0.125,  -0.07, -0.05, 0.77, 0.02],
  [113,  27, 18, -3,  2, -1.4, 0.4,  -12, 37, -8,  -0.743, -0.507, 0.436,  0.999,  -0.4477, -0.3157, -0.7726, 0.321,  1, -0.005, -0.026,  -0.922, 0.065, -0.383,  0.21, 0.18, 1.14, 0.4],
  [117,  34.5, 13, -6,  2.4, -1.1, 0.6,  8, 36, -21,  -0.409, -0.803, 0.434,  0.999,  -0.3438, -0.4807, -0.467, 0.6578,  1, -0.012, -0.014,  -0.948, 0.028, -0.316,  0.17, 0.12, 1.37, 0.87],
  [121,  41, 8, -9,  2.8, -0.7, 0.9,  24, 28, -30,  0.03, -0.948, 0.317,  0.999,  -0.3289, 0.0021, 0.001, 0.9444,  0.999, -0.009, -0.032,  -0.996, -0.086, 0.004,  -1.07, 0, 1.42, 1.07],
  [125,  48, 3, -10,  3.2, -0.5, 1.1,  38, 17, -34,  0.296, -0.914, 0.277,  0.995,  -0.4395, 0.4982, 0.4345, 0.6081,  0.999, 0.002, -0.047,  -0.955, -0.184, 0.235,  -1.17, 0.43, 0.99, 0.55],
  [130,  57, -1, -9,  3.7, -0.3, 1.4,  56, 4, -36,  0.677, -0.659, 0.328,  0.982,  -0.6658, 0.2215, 0.7004, 0.1307,  0.997, 0.025, -0.07,  -0.972, -0.151, 0.177,  -1.29, 0.59, -0.42, 0.11],
  [138,  71, -4, -6,  4.6, -0.1, 1.8,  82, -8, -30,  0.956, -0.127, 0.265,  0.92,  -0.9142, 0.1701, 0.0662, -0.3617,  0.997, 0.003, -0.083,  -1, 0.007, 0.017,  -0.38, -0.05, -0.03, 0.01],
  [150,  85, -5, -3,  5.8, 0.2, 2.4,  107, -11, -17,  0.971, -0.097, -0.22,  0.797,  -0.5267, 0.0537, 0.6704, -0.5199,  0.998, -0.025, -0.055,  -0.999, 0.007, -0.037,  -0.84, -0.08, 0, 0.04],
  [170,  95, -4, 0,  6.8, 0.6, 3,  122, -8, -7,  0.392, 0.882, -0.261,  0.669,  -0.3984, -0.7027, 0.5424, -0.2309,  0.998, -0.011, -0.058,  -1, -0.006, -0.015,  -0.42, 0.41, -0.11, 0.69],
  [200,  98, -2, 0,  7.1, 0.6, 3.2,  126, -3, -1,  0.148, 0.958, -0.246,  0.603,  -0.2706, -0.7945, 0.5375, -0.0812,  0.993, -0.114, 0.012,  -0.999, -0.001, 0.041,  -0.2, 0.56, -0.32, 1.04],
  [241,  98, -2, 0,  7.1, 0.6, 3.2,  126, -1, 0,  0.127, 0.955, -0.267,  0.611,  -0.2665, -0.7952, 0.5395, -0.0747,  0.959, -0.279, 0.049,  -0.999, -0.005, 0.043,  -0.2, 0.56, -0.33, 1.03],
// driver ends
  ],
  iron: [
// iron begins
  [0,  0, 23, 0,  0, 0, 0,  3, 40, -6,  -0.109, -0.993, 0.042,  0.997,  -0.2469, -0.0041, -0.0222, 0.9688,  0.976, 0.106, -0.189,  -0.94, -0.267, 0.213,  0.34, 0.69, -0.01, 0.01],
  [12,  -2, 23, 1,  -0.2, 0, 0,  0, 40, -4,  -0.238, -0.971, 0.008,  0.996,  -0.2477, 0.0555, -0.1411, 0.9569,  0.99, 0.066, -0.122,  -0.991, -0.116, 0.063,  0.17, 0.22, -0.03, 0.02],
  [25,  -8, 23, 3,  -0.5, 0, 0,  -14, 38, 6,  -0.4, -0.905, 0.141,  0.997,  -0.3297, -0.3007, -0.3064, 0.8408,  0.995, 0.022, -0.093,  -0.995, -0.087, 0.05,  0.09, 0.06, -0.04, 0.01],
  [42,  -21, 20, 7,  -0.7, -0.1, 0,  -40, 29, 22,  -0.836, -0.466, 0.291,  0.996,  -0.5779, -0.5663, -0.4385, 0.3913,  0.998, -0.001, -0.062,  -0.999, -0.017, -0.028,  0.12, 0.07, 0.18, -0.05],
  [58,  -32, 17, 10,  -0.7, -0.3, 0,  -68, 16, 34,  -0.942, 0.079, 0.325,  0.996,  -0.7201, -0.283, -0.6332, 0.0186,  0.991, -0.024, -0.132,  -0.998, 0.001, 0.07,  0.17, 0.02, 0.58, -0.24],
  [74,  -38, 15, 11,  -0.5, -0.5, 0,  -85, 8, 39,  -0.795, 0.605, -0.04,  0.995,  -0.6363, -0.0393, -0.7005, -0.3207,  0.997, -0.035, -0.067,  -0.999, -0.007, -0.044,  0.1, 0.24, 0.5, 0.16],
  [90,  -40, 15, 11,  -0.2, -0.7, 0,  -91, 4, 41,  -0.759, 0.584, -0.289,  0.993,  -0.4647, 0.078, -0.7378, -0.4833,  0.998, 0.036, -0.057,  -0.998, -0.064, -0.016,  0.31, 0.17, 0.98, -0.17],
  [97,  -25, 19, 9,  0.3, -1.2, 0,  -83, 11, 41,  -0.822, 0.566, -0.059,  0.993,  -0.5487, -0.0487, -0.7031, -0.4496,  0.994, -0.014, -0.108,  -1, -0.001, 0.013,  0.15, 0.24, 0.92, -0.03],
  [104,  0, 23, 5,  1.1, -1.5, 0,  -57, 25, 25,  -0.896, 0.262, 0.358,  0.992,  -0.8742, -0.0055, -0.3986, -0.2771,  0.973, 0.011, -0.232,  -0.967, 0.178, 0.185,  -0.27, 0.12, 0.62, 0.15],
  [109,  16, 23, 2,  1.6, -1.4, 0.2,  -33, 36, 11,  -0.891, -0.167, 0.422,  0.996,  -0.7395, -0.0503, -0.6669, 0.076,  0.994, -0.005, -0.113,  -0.976, 0.14, -0.164,  -0.14, -0.03, 0.82, 0.23],
  [113,  26, 20, -1,  2, -1.1, 0.4,  -11, 41, -4,  -0.744, -0.581, 0.331,  0.999,  -0.5175, -0.3371, -0.7468, 0.2467,  1, -0.004, -0.025,  -0.897, 0.141, -0.419,  0.09, 0.14, 1.14, 0.64],
  [117,  33.5, 15, -4,  2.4, -0.8, 0.6,  9, 41, -17,  -0.481, -0.848, 0.221,  1,  -0.3462, -0.4606, -0.5015, 0.6453,  1, -0.014, -0.014,  -0.932, 0.125, -0.34,  -0.07, -0.02, 0.92, 1],
  [121,  40, 10, -7,  2.7, -0.5, 0.9,  26, 34, -27,  -0.063, -0.986, 0.152,  0.998,  -0.2293, -0.014, -0.05, 0.972,  0.999, -0.008, -0.032,  -1, -0.027, -0.008,  -1.69, 0.61, 1.29, 0.85],
  [125,  47, 5, -8,  3.1, -0.3, 1.1,  40, 23, -32,  0.224, -0.947, 0.231,  0.993,  -0.3866, 0.4323, 0.4159, 0.7005,  0.999, 0.002, -0.047,  -0.962, -0.176, 0.21,  -1.74, 0.79, 0.96, 0.61],
  [130,  56, 1, -7,  3.5, -0.1, 1.4,  57, 9, -34,  0.601, -0.697, 0.391,  0.984,  -0.6801, 0.2927, 0.6427, 0.197,  0.997, 0.025, -0.07,  -0.985, -0.12, 0.121,  -1.06, 0.17, -0.37, -0.05],
  [138,  70, -3, -5,  4.3, 0.1, 1.8,  81, -4, -28,  0.938, -0.175, 0.301,  0.923,  -0.9019, 0.2036, 0.2456, -0.2912,  0.997, 0.003, -0.083,  -1, -0.006, -0.009,  -0.31, -0.08, -0.16, 0.06],
  [150,  84, -4, -2,  5.3, 0.4, 2.4,  105, -8, -16,  0.972, 0.178, -0.153,  0.798,  -0.7252, -0.1348, 0.4564, -0.4977,  0.998, -0.025, -0.055,  -1, -0.007, 0,  -0.49, -0.04, 0.04, 0.11],
  [170,  94, -3, 0,  6.3, 0.6, 3,  120, -6, -6,  0.325, 0.917, -0.231,  0.669,  -0.4076, -0.7157, 0.5264, -0.2112,  0.998, -0.011, -0.058,  -1, 0.009, -0.02,  -0.35, 0.46, -0.12, 0.8],
  [200,  97, -2, 0,  6.6, 0.6, 3.2,  124, -2, -1,  0.165, 0.953, -0.252,  0.6,  -0.247, -0.7877, 0.5478, -0.1363,  0.993, -0.114, 0.012,  -0.998, 0.015, 0.066,  -0.27, 0.6, -0.52, 1.15],
  [241,  97, -2, 0,  6.6, 0.6, 3.2,  124, 0, 0,  0.144, 0.951, -0.275,  0.609,  -0.2438, -0.7909, 0.5476, -0.123,  0.959, -0.28, 0.049,  -0.998, 0.007, 0.066,  -0.26, 0.6, -0.52, 1.14],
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
