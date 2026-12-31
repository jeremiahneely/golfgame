import { Quaternion, Vector3 } from 'three';

/**
 * Two full swings, driver and iron, each a table of moments. Hips and chest follow published averages of tour players: turns, bends
 * and side bends from Sportsbox AI, sway from GEARS. The arms, wrists and club between them are solved offline by tools/swing/solve.py,
 * which looks for the smoothest motion that keeps every joint within a person's range, the lead arm straight to the ball and the
 * shaft on plane. From the ball to the finish the clubhead follows a recorded swing (MultiSenseGolf, CC0 1.0). Each row holds, in order:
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
  [0,  0, 20, -0.9,  0, 0, 0,  4, 33, -9,  -0.063, -0.953, 0.296,  1,  -0.3504, 0.0114, 0.0237, 0.9362,  0.952, 0.286, 0.108,  -0.885, -0.245, 0.395,  0.31, 0.39, -0.04, 0.02],
  [12,  -2, 20, -0.3,  -0.3, 0, 0,  0, 33, -7,  -0.116, -0.956, 0.269,  0.997,  -0.3525, 0.0529, -0.0834, 0.9306,  0.975, 0.127, -0.183,  -0.957, -0.066, 0.282,  0.47, 0.65, -0.07, 0.07],
  [25,  -8, 19.9, 1.8,  -0.8, -0.1, 0,  -14, 34, 1,  -0.325, -0.933, 0.153,  0.999,  -0.2937, -0.0816, -0.2184, 0.927,  0.991, 0.117, -0.06,  -0.982, -0.056, 0.179,  0.14, 0.3, -0.09, 0.02],
  [42,  -24, 19.1, 6.3,  -1.2, -0.4, -0.1,  -42, 30, 16,  -0.774, -0.632, 0.038,  0.998,  -0.4035, -0.5921, -0.4456, 0.5367,  1, 0.024, 0.012,  -0.997, -0.005, -0.076,  -0.59, -0.22, 0.5, 0.02],
  [58,  -37, 17, 9,  -1.2, -0.7, -0.2,  -71, 18, 29,  -0.957, -0.144, -0.252,  0.996,  -0.5443, -0.468, -0.6956, 0.0299,  0.999, -0.041, -0.003,  -0.992, -0.006, -0.13,  0.06, 0.02, 0.75, 0.05],
  [74,  -44, 15.1, 10.3,  -1, -0.9, -0.3,  -88, 8, 33,  -0.802, 0.288, -0.524,  0.995,  -0.4509, -0.1588, -0.8123, -0.3341,  0.995, -0.017, 0.099,  -0.989, -0.032, -0.142,  -0.02, -0.01, 0.99, 0.2],
  [90,  -46, 14.8, 10.8,  -0.6, -1.1, -0.4,  -95, 4, 34,  -0.63, 0.509, -0.586,  0.993,  -0.2804, -0.0171, -0.7819, -0.5565,  0.995, 0.011, 0.103,  -0.968, -0.225, -0.108,  0.24, 0.23, 1.25, 0.07],
  [97,  -36, 16.9, 10.8,  -0.2, -1.4, -0.5,  -90, 7, 33,  -0.704, 0.478, -0.525,  0.993,  -0.3534, -0.0578, -0.787, -0.5024,  0.997, -0.028, 0.067,  -0.975, -0.127, -0.183,  0.22, 0.21, 1, 0.25],
  [104,  -9.5, 21.4, 5.4,  0.5, -1.7, -0.6,  -64, 21, 27,  -0.887, 0.321, -0.332,  0.995,  -0.4736, -0.2309, -0.7587, -0.3831,  0.985, -0.046, 0.168,  -0.912, -0.04, -0.408,  0.06, 0.11, 0.91, 0.37],
  [109,  11, 22.1, -1.4,  1.1, -1.7, -0.6,  -40, 30, 17,  -0.996, 0.025, -0.084,  0.998,  -0.5256, -0.4237, -0.7236, -0.1437,  0.954, -0.039, 0.299,  -0.909, 0.089, -0.406,  -0.1, 0.04, 0.81, 0.57],
  [113,  24.5, 19.9, -5.8,  1.6, -1.6, -0.6,  -14, 34, 2,  -0.936, -0.329, 0.123,  0.994,  -0.5587, -0.505, -0.6252, 0.2049,  0.924, 0.001, 0.382,  -0.906, 0.229, -0.356,  0.54, 0.12, 0.67, 0.45],
  [117,  37, 14.7, -9.7,  2, -1.2, -0.3,  12, 32, -13,  -0.649, -0.711, 0.271,  0.995,  -0.4198, -0.4325, -0.4149, 0.6816,  0.896, 0.085, 0.435,  -0.932, 0.31, -0.188,  -0.6, 2.04, 0.5, 0.09],
  [121,  47, 8.6, -10.5,  2.5, -0.7, 0.2,  36, 25, -24,  -0.169, -0.898, 0.407,  1,  -0.3501, 0.0182, 0.0027, 0.9365,  0.901, 0.134, 0.412,  -0.955, 0.277, 0.107,  -0.48, 1.13, -0.05, 0.03],
  [125,  57, 3, -10,  2.9, -0.5, 0.5,  56, 17, -29,  0.305, -0.827, 0.473,  0.995,  -0.4594, 0.5977, 0.2917, 0.5888,  0.94, 0.078, 0.332,  -0.916, 0.169, 0.363,  0.05, -0.85, -0.79, 1.05],
  [130,  69.5, -1.5, -7.5,  3.4, -0.3, 0.9,  76, 6, -30,  0.783, -0.382, 0.49,  0.968,  -0.5961, 0.6722, 0.4378, -0.0353,  0.975, -0.059, 0.214,  -0.894, 0.153, 0.422,  -0.65, -0.19, -1.47, 1.06],
  [138,  87, -4.9, -2.3,  4.6, -0.1, 1.5,  104, -7, -23,  0.996, 0.082, -0.043,  0.958,  -0.5005, 0.2652, 0.7067, -0.424,  0.99, -0.14, -0.003,  -0.898, 0.186, 0.398,  -0.9, 0.22, -0.77, 0.37],
  [150,  99, -4.7, 2.3,  5.8, 0.2, 2.3,  130, -8, -10,  0.574, 0.193, -0.796,  0.892,  -0.1867, -0.1815, 0.8574, -0.444,  0.87, -0.033, -0.493,  -0.894, 0.051, 0.445,  -0.93, -0.11, -0.33, 0.54],
  [160,  101, -3.9, 3.5,  6.3, 0.4, 2.6,  131, -5, -5,  0.27, 0.156, -0.95,  0.682,  -0.118, -0.4695, 0.8407, -0.2427,  0.88, -0.204, -0.429,  -0.891, -0.09, 0.445,  -0.6, 0.34, -0.56, 0.87],
  [170,  101, -3.2, 4.7,  6.8, 0.6, 3,  130, -1, -2,  0.166, 0.529, -0.833,  0.566,  -0.0659, -0.6358, 0.763, -0.0964,  0.883, -0.322, -0.343,  -0.89, -0.114, 0.441,  -0.41, 0.64, -0.44, 1.13],
  [200,  102, -1.9, 5.5,  7.1, 0.6, 3.2,  130, 1, 2,  0.168, 0.538, -0.826,  0.542,  -0.1901, -0.6957, 0.692, -0.0323,  0.882, -0.034, -0.471,  -0.895, -0.003, 0.447,  -0.41, 0.64, -0.44, 1.13],
  [241,  102, -1.9, 5.5,  7.1, 0.6, 3.2,  130, 2, 3,  0.181, 0.572, -0.8,  0.53,  -0.1893, -0.7051, 0.6822, -0.0397,  0.906, 0.144, -0.398,  -0.896, -0.006, 0.444,  -0.4, 0.63, -0.44, 1.13],
// driver ends
  ],
  iron: [
// iron begins
  [0,  0, 24, 0,  0, 0, 0,  3, 38, -7,  -0.101, -0.984, 0.148,  0.996,  -0.2701, -0.0023, -0.0222, 0.9626,  0.974, 0.205, 0.1,  -0.887, -0.25, 0.388,  0.16, 1.34, -0.01, 0],
  [12,  -2, 24, 0.8,  -0.2, 0, 0,  0, 38, -5,  -0.124, -0.988, 0.097,  0.995,  -0.2502, 0.0298, -0.1002, 0.9625,  0.981, 0.105, -0.165,  -0.948, -0.112, 0.298,  0.18, 1.3, 0.01, 0.03],
  [25,  -8, 23.8, 3.2,  -0.5, -0.2, 0,  -14, 38, 4,  -0.357, -0.934, -0.001,  0.999,  -0.2041, -0.0076, -0.2378, 0.9496,  0.996, 0.075, 0.052,  -0.974, -0.059, 0.217,  0.1, 0.58, -0.17, 0.03],
  [42,  -23, 22.6, 8.3,  -0.7, -0.5, -0.1,  -40, 33, 19,  -0.783, -0.62, 0.047,  0.998,  -0.4079, -0.5927, -0.4436, 0.5344,  1, 0.013, 0.023,  -0.995, -0.019, -0.103,  -0.58, -0.23, 0.57, 0.08],
  [58,  -35, 20.2, 11.4,  -0.7, -0.8, -0.2,  -68, 21, 32,  -0.96, -0.156, -0.234,  0.996,  -0.5341, -0.4724, -0.6995, 0.0469,  0.998, -0.032, 0.046,  -0.995, 0.014, -0.103,  0.06, 0.03, 0.82, 0.05],
  [74,  -42, 17.5, 12.8,  -0.5, -1.1, -0.3,  -84, 10, 35,  -0.822, 0.234, -0.519,  0.995,  -0.4465, -0.181, -0.8267, -0.2905,  0.973, -0.028, 0.231,  -0.996, -0.037, -0.082,  0, 0.01, 1.01, 0.29],
  [90,  -44, 17.1, 13.4,  -0.2, -1.3, -0.4,  -90, 6, 36,  -0.713, 0.439, -0.547,  0.992,  -0.2739, -0.0509, -0.8276, -0.4873,  0.982, 0.043, 0.183,  -0.988, -0.137, -0.065,  0.39, 0.39, 1.23, 0.29],
  [97,  -34, 20.3, 13.1,  0.1, -1.4, -0.5,  -84, 9, 36,  -0.77, 0.413, -0.485,  0.992,  -0.3748, -0.0585, -0.8189, -0.4306,  0.983, -0.038, 0.177,  -0.991, 0.013, -0.132,  0.13, 0.12, 1.1, 0.67],
  [104,  -9.5, 25.8, 6.9,  0.8, -1.6, -0.6,  -60, 24, 30,  -0.911, 0.259, -0.321,  0.996,  -0.4661, -0.2446, -0.7752, -0.3493,  0.944, -0.063, 0.325,  -0.929, 0.205, -0.309,  0.07, 0.14, 1.15, 1.1],
  [109,  11, 26.7, -1.4,  1.3, -1.5, -0.6,  -36, 33, 19,  -0.995, -0.029, -0.099,  1,  -0.4862, -0.4592, -0.7308, -0.1365,  0.914, -0.089, 0.396,  -0.916, 0.33, -0.229,  0.16, 0.57, 1.21, 1.1],
  [113,  24.5, 23.8, -7,  1.7, -1.3, -0.6,  -10, 37, 4,  -0.931, -0.337, 0.14,  0.996,  -0.5471, -0.5167, -0.6275, 0.1999,  0.895, -0.097, 0.436,  -0.9, 0.407, -0.154,  0.46, 0.15, 0.89, 0.72],
  [117,  37, 17.7, -10.6,  2.2, -0.9, -0.3,  16, 36, -13,  -0.656, -0.702, 0.277,  0.996,  -0.4185, -0.4093, -0.4438, 0.6785,  0.892, -0.033, 0.451,  -0.907, 0.418, -0.036,  0.26, 1.62, 0.56, 0.27],
  [121,  47, 11.1, -11.6,  2.7, -0.5, 0.2,  39, 28, -26,  -0.186, -0.927, 0.324,  1,  -0.2535, 0.0028, -0.0442, 0.9663,  0.892, 0.049, 0.45,  -0.928, 0.323, 0.186,  -0.54, 1.37, 0.1, 0.21],
  [125,  57, 4.9, -11.1,  3.1, -0.3, 0.5,  59, 18, -32,  0.31, -0.879, 0.362,  0.996,  -0.3875, 0.5792, 0.2967, 0.653,  0.929, 0.091, 0.359,  -0.908, 0.19, 0.373,  -0.04, -1.34, -0.53, 1.15],
  [130,  69.5, 0, -8.5,  3.5, -0.1, 0.9,  78, 5, -33,  0.808, -0.401, 0.431,  0.973,  -0.5839, 0.672, 0.4547, 0.0264,  0.99, 0.056, 0.13,  -0.895, 0.151, 0.42,  -0.84, -0.11, -1.95, 1.17],
  [138,  87, -3.8, -3.2,  4.3, 0.1, 1.5,  104, -7, -25,  0.983, 0.144, -0.118,  0.966,  -0.5389, 0.2545, 0.7083, -0.3784,  0.952, -0.01, -0.306,  -0.895, 0.179, 0.408,  -0.57, 0.59, -1.3, 0.43],
  [150,  99, -3.8, 1.6,  5.3, 0.4, 2.3,  128, -9, -11,  0.513, 0.315, -0.798,  0.861,  -0.3194, -0.2553, 0.8193, -0.4019,  0.855, -0.054, -0.515,  -0.894, 0.134, 0.428,  -0.45, 0.02, -0.15, 0.54],
  [160,  101, -3, 3.1,  5.8, 0.5, 2.6,  129, -5, -6,  0.147, 0.369, -0.918,  0.639,  -0.2851, -0.5286, 0.7851, -0.1516,  0.923, -0.225, -0.313,  -0.893, 0.018, 0.449,  -0.27, 0.22, -0.28, 1.11],
  [170,  100, -2.3, 4.5,  6.3, 0.6, 3,  128, -2, -2,  -0.01, 0.677, -0.736,  0.551,  -0.1817, -0.6551, 0.7328, -0.0272,  0.919, -0.275, -0.284,  -0.892, -0.038, 0.45,  -0.33, 0.43, -0.29, 1.28],
  [200,  101, -2, 5.5,  6.6, 0.6, 3.2,  128, 0, 1,  -0.005, 0.686, -0.728,  0.535,  -0.19, -0.7142, 0.6736, -0.0145,  0.87, -0.083, -0.487,  -0.907, 0.037, 0.419,  -0.33, 0.43, -0.29, 1.27],
  [241,  101, -2, 5.5,  6.6, 0.6, 3.2,  128, 1, 2,  0.017, 0.719, -0.695,  0.528,  -0.1986, -0.7182, 0.6667, -0.017,  0.902, 0.002, -0.431,  -0.925, 0.011, 0.381,  -0.33, 0.43, -0.28, 1.26],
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
