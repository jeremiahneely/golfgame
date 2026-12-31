import { Quaternion, Vector3 } from 'three';

/**
 * A full driver swing, as a table of moments. Hips and chest follow published averages of tour players: turns, bends and side
 * bends from Sportsbox AI, sway from GEARS. The arms, wrists and club between them were then solved offline by tools/swing/solve.py,
 * which looks for the smoothest motion that keeps every joint within a person's range, the lead arm straight to the ball and the
 * shaft on plane. It is no one player's swing. Each row holds, in order:
 *
 * the moment, in hundredths of a second (the top is at 90 and the ball at 121);
 * pelvis turn, bend and side bend, in degrees, open to the target and leaning toward it being positive;
 * how far the hips have moved toward the target, up and toward the ball, in inches;
 * chest turn, bend and side bend;
 * the lead arm from shoulder to wrist, with length 1 when straight;
 * the club's rotation from hanging straight down;
 * where the lead and the trail collarbones point, seen from the chest;
 * and how far each elbow points out and forward from hanging.
 */
export const TOP = 90, IMPACT = 121, RATE = 100, FRAMES = 242;
const KEYS = [
  [0,  0, 20, -1,  0, 0, 0,  4, 34, -9,  -0.095, -0.964, 0.245,  -0.3535, 0.0099, 0.0194, 0.9352,  0.97, 0.124, -0.211,  -0.957, -0.207, 0.203,  0.11, 0.08, -0.02, 0.01],
  [12,  -2, 20, 0,  -0.3, 0, 0,  0, 34, -6,  -0.315, -0.932, 0.172,  -0.3291, 0.0265, -0.1505, 0.9318,  0.997, 0.012, -0.077,  -0.999, -0.032, -0.015,  0.03, 0.02, -0.01, 0.01],
  [25,  -8, 20, 2,  -0.8, 0, 0,  -14, 33, 4,  -0.458, -0.862, 0.215,  -0.3644, -0.3375, -0.2962, 0.8158,  0.998, 0.006, -0.069,  -0.999, -0.037, -0.007,  0.02, 0.02, -0.06, 0.02],
  [42,  -22, 18, 6,  -1.2, 0, 0,  -42, 25, 20,  -0.806, -0.516, 0.28,  -0.5544, -0.5515, -0.4585, 0.4223,  0.997, 0.003, -0.082,  -1, -0.03, 0,  0.13, 0.07, 0.21, -0.08],
  [58,  -33, 15, 9,  -1.2, -0.1, 0,  -72, 13, 31,  -0.95, 0.081, 0.291,  -0.6796, -0.2789, -0.6778, 0.0298,  0.982, -0.039, -0.185,  -0.995, 0.007, 0.096,  0.21, -0.01, 0.53, -0.24],
  [74,  -40, 13, 10,  -0.9, -0.3, 0,  -90, 5, 36,  -0.812, 0.569, -0.081,  -0.6073, -0.075, -0.7395, -0.2805,  0.998, -0.031, -0.063,  -0.999, -0.003, -0.037,  0.25, 0.02, 0.54, -0.11],
  [90,  -42, 13, 10,  -0.3, -0.6, 0,  -98, 1, 38,  -0.688, 0.639, -0.304,  -0.328, 0.0533, -0.7349, -0.5912,  0.972, 0.115, -0.206,  -0.978, -0.108, 0.176,  0.98, -0.33, 0.63, -0.2],
  [97,  -30, 17, 8,  0.6, -1.3, 0,  -92, 7, 36,  -0.744, 0.648, -0.071,  -0.4576, 0.0025, -0.7371, -0.4972,  0.988, -0.021, -0.15,  -0.999, -0.024, 0.041,  0.5, -0.47, 0.39, -0.3],
  [104,  -10, 21, 4,  2, -1.7, 0,  -66, 21, 29,  -0.911, 0.244, 0.318,  -0.6458, -0.1549, -0.7038, -0.2524,  0.975, -0.025, -0.221,  -0.999, -0.004, 0.042,  0.25, -0.13, 0.43, -0.09],
  [109,  6, 22, 0,  2.9, -1.4, 0.2,  -44, 31, 17,  -0.882, -0.225, 0.408,  -0.6641, -0.2473, -0.7052, 0.0222,  0.995, -0.004, -0.103,  -1, 0, -0.028,  0.02, 0.05, 0.63, -0.15],
  [113,  19, 18, -3,  3.5, -0.9, 0.4,  -24, 37, 2,  -0.724, -0.59, 0.352,  -0.481, -0.4322, -0.7039, 0.294,  1, -0.004, -0.029,  -0.998, 0.004, -0.057,  0.29, 0.2, 1, 0.06],
  [117,  31, 13, -6,  4, -0.2, 0.6,  -2, 36, -15,  -0.39, -0.857, 0.332,  -0.367, -0.4698, -0.4331, 0.6761,  1, -0.012, -0.014,  -0.999, -0.003, -0.044,  0.07, 0.05, 1.13, 0.44],
  [121,  40, 8, -9,  4.4, 0.4, 0.9,  21, 28, -30,  0.004, -0.96, 0.279,  -0.3462, 0.0004, -0.0019, 0.9382,  0.999, -0.009, -0.032,  -1, -0.028, -0.001,  -0.28, -0.16, 1.18, 0.81],
  [125,  49, 3, -10,  4.7, 0.6, 1.1,  43, 16, -37,  0.268, -0.928, 0.255,  -0.4678, 0.4975, 0.3847, 0.621,  0.999, 0.002, -0.047,  -0.997, -0.063, 0.039,  -0.08, -0.03, 0.74, 0.58],
  [130,  58, -1, -9,  5, 0.7, 1.4,  67, 1, -37,  0.637, -0.707, 0.298,  -0.5828, 0.3757, 0.6749, 0.2523,  0.997, 0.025, -0.07,  -0.998, -0.056, 0.013,  -0.11, -0.1, 0.27, -0.18],
  [138,  71, -4, -6,  5.5, 0.8, 1.8,  93, -10, -29,  0.88, -0.022, 0.161,  -0.9368, 0.1515, 0.0797, -0.3051,  0.997, 0.003, -0.083,  -1, -0.018, -0.01,  -0.27, -0.02, 0.08, 0.04],
  [150,  85, -5, -3,  6.2, 1.1, 2.4,  114, -11, -16,  0.66, 0.129, -0.265,  -0.5213, 0.0141, 0.6594, -0.5415,  0.998, -0.025, -0.055,  -1, -0.01, -0.018,  -0.62, -0.15, -0.23, 0.07],
  [170,  95, -4, 0,  6.9, 1.3, 3,  124, -7, -6,  0.166, 0.655, -0.186,  -0.4778, -0.725, 0.4765, -0.1376,  0.998, -0.011, -0.058,  -0.999, -0.006, -0.038,  -0.5, 0.23, -0.42, 0.27],
  [200,  98, -2, 0,  7.1, 1.4, 3.2,  126, -3, -1,  0.037, 0.306, -0.128,  0.1951, -0.5364, 0.5477, -0.6118,  0.993, -0.114, 0.012,  -0.991, -0.13, -0.013,  -0.78, 0.17, -0.98, 0.61],
  [241,  98, -2, 0,  7.1, 1.4, 3.2,  126, -1, 0,  -0.003, 0.394, -0.148,  -0.1334, -0.7879, 0.5656, -0.2036,  0.959, -0.279, 0.049,  -0.988, -0.151, -0.042,  -0.63, 0.34, -0.93, 0.63],
];
const COLUMNS = KEYS[0].length - 1, TIMES = KEYS.map((k) => k[0]);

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
const CURVE = Array.from({ length: COLUMNS }, (_, c) => {
  const n = KEYS.length, y = (i: number) => KEYS[i][c + 1], h = (i: number) => TIMES[i + 1] - TIMES[i], up: number[] = [], out: number[] = [];
  for (let i = 0; i < n; i++) {
    const before = i ? h(i - 1) : 0, after = i < n - 1 ? h(i) : 0, slope = (i < n - 1 ? (y(i + 1) - y(i)) / after : 0) - (i ? (y(i) - y(i - 1)) / before : 0);
    const pivot = 2 * (before + after) - (i ? before * up[i - 1] : 0); up[i] = after / pivot; out[i] = (6 * slope - (i ? before * out[i - 1] : 0)) / pivot;
  }
  for (let i = n - 2; i >= 0; i--) out[i] -= up[i] * out[i + 1];
  return out;
});

const RAD = Math.PI / 180, INCH = 0.0254, X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
/** A trunk that has turned, then bent forward and then to the side about its own axes. */
export const bent = (turn: number, forward: number, side: number): Quaternion => { const q = new Quaternion(), r = new Quaternion(); return q.setFromAxisAngle(Y, turn * RAD).multiply(r.setFromAxisAngle(X, forward * RAD)).multiply(r.setFromAxisAngle(Z, -side * RAD)); };

/** The swing at any moment between address and the finish. */
export function frameAt(time: number): Frame {
  const t = Math.min(FRAMES - 1, Math.max(0, time)); let i = 0; while (i < TIMES.length - 2 && TIMES[i + 1] < t) i++;
  const h = TIMES[i + 1] - TIMES[i], b = (t - TIMES[i]) / h, a = 1 - b; let c = 0;
  const n = () => { const m = CURVE[c++]; return a * KEYS[i][c] + b * KEYS[i + 1][c] + (((a ** 3 - a) * m[i] + (b ** 3 - b) * m[i + 1]) * h * h) / 6; }, v = () => new Vector3(n(), n(), n());
  const turn = n(), pelvis = bent(turn, n(), n()), hip = v().multiplyScalar(INCH), chest = bent(n(), n(), n()), arm = v(), club = new Quaternion(n(), n(), n(), n()).normalize(), collars: Frame['collars'] = [v().normalize(), v().normalize()];
  return { pelvis, hip, chest, arm, club, collars, turn: turn * RAD, elbows: [new Vector3(0.45 + n(), -0.8, -0.4 + n()), new Vector3(-0.45 + n(), -0.8, -0.4 + n())] };
}
export function mixed(a: Frame, b: Frame, k: number): Frame {
  const v = (p: Vector3, q: Vector3) => p.clone().lerp(q, k), q = (p: Quaternion, r: Quaternion) => p.clone().slerp(r, k), two = (p: [Vector3, Vector3], r: [Vector3, Vector3]): [Vector3, Vector3] => [v(p[0], r[0]), v(p[1], r[1])];
  return { hip: v(a.hip, b.hip), pelvis: q(a.pelvis, b.pelvis), chest: q(a.chest, b.chest), club: q(a.club, b.club), arm: v(a.arm, b.arm), elbows: two(a.elbows, b.elbows), collars: two(a.collars, b.collars), turn: a.turn + (b.turn - a.turn) * k };
}
