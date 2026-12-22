/**
 * How the hands hold a club, solved against the club's surface from photographs of good golfers' grips.
 * Lead hand first. Lengths are metres in the club's own frame, and turns are quaternions (x, y, z, w):
 * x is toward the target, y away from the player and z down the shaft from the butt. Joints turn from the open hand.
 */
export interface HandGrip { wrist: number[]; turn: number[]; joints: Record<string, number[]> }
export const CLUB_GRIP: [HandGrip, HandGrip] = [
  {
    wrist: [0.0184, 0.0837, 0.0013], turn: [0.0779, 0.063, -0.2533, 0.9622],
    joints: {
      'finger1-1': [0.0943, 0.1151, 0.2226, 0.9635], 'finger1-2': [-0.1082, -0.0225, -0.0718, 0.9913], 'finger1-3': [-0.1278, -0.0263, -0.1021, 0.9862],
      'finger2-1': [0.1176, 0.0031, 0.0151, 0.9929], 'finger2-2': [0.1678, -0.1933, -0.1668, 0.9522], 'finger2-3': [0.2442, -0.2813, -0.2427, 0.8957],
      'finger3-1': [0.0522, -0.1315, -0.2001, 0.9695], 'finger3-2': [0.2145, -0.25, -0.3476, 0.8779], 'finger3-3': [0.173, -0.2016, -0.2803, 0.9224],
      'finger4-1': [0.0748, -0.1958, -0.3793, 0.9012], 'finger4-2': [0.1114, -0.1315, -0.2651, 0.9487], 'finger4-3': [0.1314, -0.1551, -0.3128, 0.9278],
      'finger5-1': [0.0392, -0.2, -0.4725, 0.8575], 'finger5-2': [0.0365, -0.0438, -0.1174, 0.9914], 'finger5-3': [0.0552, -0.0661, -0.1774, 0.9804],
    },
  },
  {
    wrist: [-0.0494, 0.0648, 0.0213], turn: [0.0333, -0.0469, 0.4588, 0.8867],
    joints: {
      'finger1-1': [0.0655, -0.1609, -0.1605, 0.9716], 'finger1-2': [0.0264, 0.051, -0.0247, 0.998], 'finger1-3': [-0.0588, 0.1047, 0.019, 0.9926],
      'finger2-1': [0.112, -0.0108, -0.0187, 0.9935], 'finger2-2': [0.0717, 0.0826, 0.0712, 0.9914], 'finger2-3': [0.2667, 0.3073, 0.2651, 0.8742],
      'finger3-1': [-0.0008, 0.0843, 0.1629, 0.983], 'finger3-2': [0.1927, 0.2245, 0.3121, 0.9028], 'finger3-3': [0.1815, 0.2115, 0.2941, 0.9142],
      'finger4-1': [0.0343, 0.18, 0.3395, 0.9226], 'finger4-2': [0.1228, 0.145, 0.2923, 0.9373], 'finger4-3': [0.1255, 0.1483, 0.2989, 0.9343],
      'finger5-1': [-0.0404, 0.0994, 0.2282, 0.9677], 'finger5-2': [0.087, 0.1043, 0.2798, 0.9504], 'finger5-3': [0.0679, 0.0813, 0.2182, 0.9701],
    },
  },
];
