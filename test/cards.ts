/** What the printed scorecard of a course says, as far as it is known. */
export interface Card {
  /** One digit a hole, or only what they add up to. */
  pars?: string; par?: number;
  /** Stroke indexes. */
  index?: number[];
  tees?: string[];
  /** Lengths from the first set of tees, in yards or metres. 0 where the real tee is not on the map. */
  long?: number[]; metres?: boolean;
  /** How far a hole may be off that: yards or metres, or below 1 a part of its length. */
  within: number;
}

const RESORT = ['Black', 'Green', 'Gold', 'Orange', 'Royal Blue'];

export const CARDS: Record<string, Card> = {
  'wynn': { pars: '435434354353544443', index: [11, 9, 5, 7, 17, 13, 15, 3, 1, 10, 6, 16, 12, 4, 18, 2, 14, 8], tees: ['Black', 'Gold', 'Platinum', 'Bronze'], within: 7,
    long: [431, 192, 515, 420, 147, 375, 157, 536, 464, 233, 591, 209, 520, 442, 360, 486, 395, 249] },
  'arthur-b-sim': { pars: '444443544443343455', index: [7, 5, 9, 13, 11, 17, 1, 15, 3, 6, 8, 14, 18, 10, 16, 12, 4, 2], tees: ['Blue', 'White', 'Gold', 'Red'], within: 50, // the 11th's blue marker is not where the card has it
    long: [370, 387, 369, 354, 359, 157, 543, 316, 388, 369, 358, 236, 141, 350, 184, 332, 557, 561] },
  'auburn-hills': { pars: '445344345543444345', index: [17, 15, 1, 7, 3, 11, 13, 5, 9, 4, 16, 12, 14, 6, 18, 10, 8, 2], tees: ['Black', 'Blue', 'White', 'Gold', 'Red'], within: 4,
    long: [390, 457, 536, 207, 432, 430, 178, 464, 541, 575, 365, 201, 342, 404, 356, 235, 446, 597] },
  'bad-little-nine': { pars: '333333333', within: 0 },
  'balloon-fiesta-park': { pars: '333333', within: 3, long: [185, 145, 65, 85, 120, 105] },
  'bandon-dunes': { within: 20, long: [398, 220, 563, 443, 445, 217, 411, 385, 585, 380, 452, 238, 553, 390, 206, 363, 405, 558] },
  'bandon-preserve': { pars: '3333333333333', tees: ['Back', 'Front'], within: 18, long: [134, 150, 87, 118, 142, 131, 147, 63, 134, 120, 142, 132, 109] },
  'bandon-trails': { par: 71, tees: RESORT, within: 18, long: [392, 214, 549, 408, 133, 395, 440, 321, 567, 418, 445, 242, 401, 325, 406, 530, 182, 420] },
  'winged-foot-west': { pars: '443454345' + '345344544', index: [3, 9, 11, 7, 5, 13, 17, 1, 15, 14, 12, 6, 16, 10, 4, 18, 2, 8], tees: ['Blue', 'Black', 'White', 'Green'], within: 10, long: [451, 475, 243, 461, 516, 321, 167, 493, 572, 194, 384, 633, 219, 452, 426, 490, 469, 460] },
  oakmont: { pars: '444543435445344344', index: [5, 9, 1, 13, 7, 15, 3, 11, 17, 6, 14, 8, 18, 12, 2, 16, 10, 4], tees: ['Championship', 'Green', 'Blue', 'White'], within: 10, long: [482, 346, 467, 612, 410, 203, 487, 293, 475, 460, 398, 663, 186, 381, 509, 237, 317, 505] },
  'paradise-hills': { pars: '453444354445344354', index: [5, 17, 9, 13, 3, 11, 7, 15, 1, 4, 18, 12, 10, 6, 8, 14, 16, 2], tees: ['Blue', 'White', 'Silver', 'Red'], within: 40, long: [384, 502, 198, 376, 445, 374, 227, 545, 446, 408, 344, 549, 197, 380, 421, 200, 585, 459] },
  'royal-portrush': { pars: '453443544455344344', index: [7, 13, 17, 1, 15, 11, 5, 9, 3, 16, 8, 12, 18, 2, 10, 4, 14, 6], tees: ['Blue', 'White', 'Red'], within: 20, long: [416, 572, 174, 479, 382, 189, 590, 430, 431, 456, 475, 530, 191, 470, 418, 236, 405, 473] },
  'royal-portrush-valley': { pars: '443544453454343534', index: [7, 3, 17, 11, 1, 5, 13, 9, 15, 2, 18, 4, 16, 12, 8, 14, 10, 6], tees: ['Championship', 'Medal'], within: 20, long: [349, 385, 141, 534, 443, 409, 320, 496, 150, 465, 486, 421, 165, 391, 171, 493, 194, 333] },
  'royal-county-down': { pars: '544344344345434445', index: [13, 9, 3, 15, 7, 11, 17, 1, 5, 18, 8, 16, 2, 12, 4, 14, 10, 6], tees: ['Blue', 'White', 'Yellow', 'Red'], within: 18, long: [539, 444, 475, 229, 440, 396, 144, 429, 483, 196, 442, 545, 446, 212, 468, 337, 433, 548] },
  'bethpage-black': { pars: '443544534444534434', index: [8, 16, 18, 2, 4, 10, 6, 14, 12, 9, 11, 7, 3, 17, 1, 5, 13, 15], tees: ['Blue', 'White', 'Red'], within: 9, long: [430, 389, 230, 517, 478, 408, 553, 210, 460, 502, 435, 501, 608, 161, 478, 490, 207, 411] },
  'fantasy-links': { pars: '454534434533435445', index: [7, 13, 3, 11, 17, 1, 9, 15, 5, 10, 18, 4, 2, 8, 12, 16, 6, 14], tees: ['Championship', 'Medal', 'Forward'], within: 1, long: [420, 471, 435, 602, 118, 479, 396, 109, 415, 568, 192, 233, 490, 227, 567, 387, 498, 540] },
  'cape-kidnappers': { pars: '453543434434345544', index: [8, 18, 16, 10, 6, 4, 2, 14, 12, 9, 7, 13, 17, 11, 1, 15, 3, 5], tees: ['Blue', 'White', 'Green', 'Red', 'Yellow'], within: 0 },
  'crans-sur-sierre': { pars: '443444435434355344', tees: ['Black', 'White', 'Yellow', 'Blue', 'Red'], within: 0.18, long: [530, 446, 178, 497, 364, 324, 347, 166, 633, 418, 200, 417, 195, 552, 566, 198, 397, 402] },
  dam9: { par: 36, tees: ['Back', 'Middle', 'Front'], within: 0.18, long: [388, 388, 548, 175, 381, 183, 420, 402, 513] },
  // Eighteen holes from eighteen cards: the lengths are those the clubs or championships print. The indexes and the tees' names are made up.
  'fantasy-parkland': { pars: '443544345543544344', index: [11, 7, 15, 5, 9, 1, 17, 13, 3, 8, 2, 18, 6, 12, 14, 16, 10, 4], tees: ['Championship', 'Members', 'Forward'], within: 26, // the 15th's back tee is 25 yards short of the card at Crans, the 10th's 21 short of Kawana's
    long: [428, 507, 192, 517, 462, 521, 199, 315, 636, 619, 520, 155, 545, 467, 347, 137, 454, 460] },
  'kawana-fuji': { pars: '445534434354445344', index: [9, 15, 3, 1, 13, 7, 5, 11, 17, 16, 4, 10, 8, 14, 2, 12, 6, 18], tees: ['Black', 'Blue', 'White', 'Brown'], within: 0.12,
    long: [415, 411, 450, 482, 181, 434, 393, 150, 367, 143, 619, 404, 395, 416, 480, 185, 410, 366] },
  lafortune: { par: 72, within: 0 },
  // The 11th's mapped tees all stand about 25 yards short of the card; every other hole is within 20.
  ...Object.fromEntries(['shadow-creek', 'shadow-creek-night'].map((id) => [id, { pars: '444534534444344535', index: [13, 9, 3, 7, 15, 1, 11, 17, 5, 12, 18, 14, 8, 4, 2, 6, 16, 10],
    long: [415, 435, 486, 581, 202, 507, 571, 200, 460, 437, 324, 405, 257, 493, 482, 622, 154, 529], within: 28 }])),
  'lafortune-par3': { pars: '333333333333333333', within: 10, long: [120, 158, 169, 138, 122, 104, 155, 119, 137, 101, 140, 112, 130, 148, 96, 184, 143, 125] },
  'lofoten-links': { pars: '434443554443544434', index: [15, 7, 13, 11, 9, 17, 3, 1, 5, 10, 8, 6, 16, 2, 14, 4, 18, 12], tees: ['61', '55', '48', '42'], within: 0.12, metres: true,
    long: [301, 138, 420, 375, 344, 149, 481, 518, 321, 343, 383, 222, 478, 381, 319, 430, 146, 343] },
  macdonald: { pars: '534445443543544434', index: [5, 13, 15, 17, 7, 3, 11, 9, 1, 18, 14, 8, 10, 6, 16, 2, 12, 4], tees: ['Blue', 'White', 'Gold', 'Red', 'Silver'], within: 0.14,
    long: [505, 215, 415, 361, 432, 515, 386, 387, 217, 524, 396, 195, 573, 422, 389, 440, 173, 413] },
  'old-macdonald': { pars: '434435434443445454', tees: RESORT, within: 22, long: [341, 200, 375, 504, 175, 555, 363, 181, 416, 465, 445, 237, 346, 370, 535, 455, 546, 469] },
  'pacific-dunes': { pars: '445434444335435435', tees: RESORT, within: 20, long: [370, 368, 499, 463, 199, 316, 464, 400, 406, 206, 148, 529, 444, 145, 539, 338, 208, 591] },
  'pebble-beach': { within: 15, long: [378, 509, 397, 333, 189, 498, 107, 416, 483, 444, 370, 202, 401, 559, 393, 400, 182, 541] },
  // The back tees on the card of the 7th, 497 yards, and the 16th, 404, are not on the ground: see tools/courses/lost-marsh.md.
  'lost-marsh': { pars: '434544534' + '534454434', index: [13, 15, 1, 3, 11, 7, 9, 17, 5, 2, 18, 12, 10, 8, 6, 16, 14, 4], tees: ['Tournament', 'Championship', 'Player', 'Regular'], within: 21, long: [340, 189, 474, 510, 266, 402, 0, 180, 445, 554, 171, 386, 393, 507, 404, 0, 212, 469] },
  // The air survey measures most of its par fours and fives well short of the card, and the 16th 64 yards short: see tools/courses/tobacco-road.md.
  'tobacco-road': { pars: '543543434' + '454534434', index: [3, 11, 17, 9, 15, 13, 7, 5, 1, 6, 10, 14, 2, 8, 12, 16, 18, 4], tees: ['Ripper', 'Disc', 'Plow', 'Points', 'Cultivator'], within: 42, long: [558, 392, 152, 535, 333, 148, 411, 178, 427, 441, 531, 419, 573, 194, 365, 0, 142, 432] },
  'pinehurst-2': { within: 25, long: [402, 507, 387, 529, 588, 228, 424, 502, 191, 617, 483, 484, 385, 473, 202, 530, 207, 451] },
  'sheep-ranch': { pars: '543434344454544345', tees: RESORT, within: 27, long: [549, 318, 120, 474, 198, 460, 155, 429, 399, 390, 529, 440, 510, 403, 321, 151, 326, 464] },
  shortys: { pars: '3333333333333333333', tees: ['Back', 'Middle', 'Front', 'Putting'], within: 6.1, long: [119, 124, 85, 80, 117, 84, 114, 104, 72, 101, 148, 133, 152, 161, 51, 123, 80, 92, 57] },
  'st-andrews': { par: 72, within: 22, long: [375, 452, 398, 480, 570, 416, 371, 187, 352, 386, 174, 351, 0, 614, 455, 418, 495, 365] },
  'st-andrews-new': { par: 71, within: 0 }, 'st-andrews-jubilee': { par: 72, within: 0 }, 'st-andrews-eden': { par: 70, within: 0 }, 'st-andrews-strathtyrum': { par: 69, within: 0 },
  'st-andrews-balgove': { par: 30, within: 0 }, 'st-andrews-castle': { par: 71, within: 0 }, 'st-andrews-craigtoun': { par: 71, within: 0 },
  'sunningdale-old': { pars: '544344434444353444', index: [8, 4, 12, 16, 2, 10, 6, 18, 14, 7, 15, 1, 17, 5, 11, 3, 13, 9], tees: ['White', 'Yellow', 'Red'], within: 18,
    long: [492, 470, 292, 157, 400, 386, 393, 168, 267, 467, 298, 416, 173, 477, 222, 423, 417, 411] },
  'tapatio-springs': { pars: '543444344534544435', index: [15, 1, 17, 13, 5, 9, 7, 3, 11, 18, 8, 16, 4, 10, 2, 6, 12, 14], tees: ['Black', 'Gold', 'White', 'Green'], within: 0.12,
    long: [487, 391, 130, 345, 377, 384, 197, 428, 376, 504, 154, 296, 553, 398, 421, 378, 162, 496] },
  'tex-consolver': { pars: '443454534543544344', index: [5, 7, 17, 11, 3, 13, 1, 15, 9, 4, 10, 18, 2, 6, 8, 16, 14, 12], tees: ['Blue', 'White', 'Gold', 'Red'], within: 0.105,
    long: [452, 440, 178, 434, 558, 413, 577, 218, 433, 545, 423, 204, 600, 431, 423, 194, 418, 420] },
  'westman-islands': { pars: '434544344443434535', index: [12, 4, 14, 10, 16, 8, 2, 18, 6, 17, 5, 7, 1, 15, 11, 9, 3, 13], tees: ['White', 'Yellow', 'Blue', 'Red'], within: 0.13, metres: true,
    long: [388, 139, 311, 515, 319, 392, 198, 247, 354, 300, 416, 150, 355, 118, 260, 473, 133, 435] },
};
