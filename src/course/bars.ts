import type { Course } from './course';
import type { BuildingData } from './data';
import { signedDistance, type Point } from './shapes';

/** Somewhere that serves: a clubhouse to walk into, or a window to walk up to. */
export interface BarData { kind: 'room' | 'window'; name: string;
  /** A spot in or by the building, and one its door looks toward. */
  at: Point; toward: Point;
  /** What is on the menu, by id, with its price. */
  menu: Record<string, number>;
  /** How far the door's surround stands out from a wall with something of its own in the way. */
  stand?: number }
export interface House { currency: string; decor: Decor; bars: BarData[];
  /** Ground in front of a clubhouse that stands just outside the mapped property. */
  apron?: Point[] }
/** Colours inside, as #rrggbb. */
export interface Decor { wall: string; panel: string; wood: string; floor: string; seat: string; awning: string; beams: boolean }

/** A bar in its place. `yaw` turns +z to face the way its door does. */
export interface Bar extends BarData { x: number; z: number; y: number; yaw: number; out: Point; id: number }

const DESERT: Decor = { wall: '#d9c3a0', panel: '#b98d62', wood: '#6b4128', floor: '#96604a', seat: '#6b2a1c', awning: '#8c3a26', beams: true };
const PRAIRIE: Decor = { wall: '#e6dfcd', panel: '#7d6a50', wood: '#59402b', floor: '#8a6a4a', seat: '#5f2f24', awning: '#355441', beams: false };
const TURN = { hotdog: 5, crisps: 2, candy: 2, water: 2, sports: 3, soda: 2, coffee: 2, beer: 5 };

const SCOTLAND: Decor = { wall: '#efe6d2', panel: '#6a4327', wood: '#4a2b18', floor: '#5b3f2a', seat: '#24375c', awning: '#24375c', beams: false };
const SCOTS_MENU = { haggisroll: 6, macpie: 5, soup: 6, club: 14, crisps: 2, water: 2, tea: 3, coffee: 4, ale: 6, wine: 8, whisky: 9 };
function scotsHouse(name: string, at: Point, toward: Point, apron?: Point[]): House {
  return { currency: '£', decor: SCOTLAND, ...(apron ? { apron } : {}), bars: [{ kind: 'room', name, at, toward, menu: SCOTS_MENU }] };
}

/** The city opened a cantina with a patio in the clubhouse in 2024; what it serves here is a guess. Both of Ladera's courses use it. */
const LADERA: House = { currency: '$', decor: { ...DESERT, wall: '#e3b9a6', panel: '#a8634f', seat: '#8f2f2a', awning: '#9c4a3c' }, bars: [
  { kind: 'room', name: 'The cantina', at: [373, -204], toward: [345, -200], menu: { burger: 12, burrito: 9, fritopie: 9, hotdog: 5, crisps: 2, water: 2, sports: 3, coffee: 2, beer: 5, margarita: 9, transfusion: 9 } },
] };

/** Shadow Creek's clubhouse, by day and by night. Reviewers mention the grill and its hot dogs ordered from a telephone box; the rest, and the prices, are guesses. */
const SHADOW: House = { currency: '$', decor: { ...PRAIRIE, wall: '#ece8dc', panel: '#5a3a24', wood: '#4a2b18', floor: '#6b4a30', seat: '#14523a', awning: '#0f6b4a' }, bars: [
  { kind: 'room', name: 'The clubhouse grill', at: [93, 34], toward: [125, 34], menu: { burger: 24, club: 22, hotdog: 9, crisps: 4, candy: 4, water: 4, sports: 5, soda: 4, coffee: 5, beer: 9, wine: 16, margarita: 17, transfusion: 17 } },
] };

/** The LaFortune Grill, shared by the main 18 and the par 3 course; what it serves here, and for how much, is a guess. */
const LAFORTUNE: House = { currency: '$', decor: { ...PRAIRIE, wall: '#d9cdb8', seat: '#2f4a36', awning: '#2f5a3c' }, bars: [
  { kind: 'room', name: 'LaFortune Grill', at: [-193, 19], toward: [-180, 27], menu: { burger: 11, club: 10, barbecue: 10, hotdog: 5, crisps: 2, candy: 2, water: 2, sports: 3, soda: 2, coffee: 2, beer: 5, seltzer: 6, transfusion: 8 } },
] };

/** Where each course serves. The README says which of these are real and which are made up. */
const HOUSES: Record<string, House> = {
  'auburn-hills': { currency: '$', decor: PRAIRIE, bars: [{ kind: 'room', name: 'Auburn Hills clubhouse', at: [1376, 1302], toward: [1348, 1275], menu: { ...TURN, burger: 12, club: 11, bratwurst: 7, seltzer: 5 } }] },
  'arthur-b-sim': { currency: '$', decor: PRAIRIE, bars: [{ kind: 'room', name: 'Arthur B. Sim clubhouse', at: [726, 886], toward: [697, 903], menu: { ...TURN, burger: 12, club: 11, bratwurst: 7, seltzer: 5 } }] },
  'macdonald': { currency: '$', decor: PRAIRIE, apron: [[550,1224],[595,1224],[602,1230],[604,1268],[567,1292],[552,1274],[549,1254],[558,1244],[550,1235]], bars: [{ kind: 'room', name: 'MacDonald clubhouse', at: [577.5, 1260.5], toward: [599, 1253], menu: { ...TURN, burger: 12, club: 11, bratwurst: 7, seltzer: 5 } }] },
  'tex-consolver': { currency: '$', decor: PRAIRIE, bars: [{ kind: 'room', name: 'Tex Consolver clubhouse', at: [889.7, 975.4], toward: [850, 954], menu: { ...TURN, burger: 12, club: 11, bratwurst: 7, seltzer: 5 } }] },
  'crans-sur-sierre': { currency: 'CHF ', decor: { wall: '#e6dbc8', panel: '#80634e', wood: '#523a2d', floor: '#956f50', seat: '#7d2935', awning: '#8c2b37', beams: true }, bars: [
    { kind: 'room', name: 'Le Sporting', at: [255,-25], toward: [220,-32], menu: { club: 19, bratwurst: 12, soup: 11, crisps: 4, water: 4, sports: 5, coffee: 5, tea: 5, beer: 7, wine: 9 } },
    { kind: 'window', name: 'Buvette du Driving', at: [-370,235], toward: [-360,250], menu: { bratwurst: 11, club: 15, crisps: 4, water: 4, sports: 5, coffee: 5, beer: 7 } },
  ] },
  'lofoten-links': { currency: 'NOK ', decor: { wall: '#ded9c8', panel: '#8b7055', wood: '#65503b', floor: '#8d765c', seat: '#42575e', awning: '#42575e', beams: true }, bars: [
    { kind: 'room', name: 'Lofoten Links Clubhouse', at: [-284, 76], toward: [-285, 51], menu: { soup: 140, club: 160, burger: 225, crisps: 35, water: 35, coffee: 42, beer: 109, wine: 130, whisky: 145 } },
  ] },
  'westman-islands': { currency: 'kr ', decor: { wall: '#e2dfd7', panel: '#6c685e', wood: '#6f6659', floor: '#a69c8b', seat: '#23465c', awning: '#23465c', beams: false }, bars: [
    { kind: 'room', name: 'Golfskálinn', at: [704, 769], toward: [724, 787], menu: { soup: 1800, burger: 2650, club: 2200, crisps: 450, water: 350, coffee: 500, beer: 1200, wine: 1550 } },
  ] },
  // The clubhouse is Winged Foot's and the hut Sunningdale's, but what they serve here is made up.
  'fantasy-parkland': { currency: '$', decor: { wall: '#e9e1cc', panel: '#5a3b26', wood: '#3f281a', floor: '#6b472e', seat: '#23422f', awning: '#26352d', beams: true }, bars: [
    { kind: 'room', name: 'The Grill Room', at: [-53, -177], toward: [-24, -177], menu: { club: 17, burger: 18, soup: 9, hotdog: 8, crisps: 3, water: 3, tea: 4, coffee: 4, beer: 8, wine: 13, whisky: 15, transfusion: 14 } },
    { kind: 'window', name: 'The halfway hut', at: [-628.8, -414.1], toward: [-628.5, -381], menu: { ...TURN, soup: 6, tea: 3, transfusion: 12 } },
  ] },
  'kawana-fuji': { currency: '¥', decor: { wall: '#efe7d7', panel: '#8b7357', wood: '#594532', floor: '#645442', seat: '#274b4b', awning: '#31524b', beams: false }, bars: [{ kind: 'room', name: 'Kawana Clubhouse', at: [689, 1594], toward: [730, 1530], menu: { club: 1800, soup: 800, crisps: 350, water: 300, sports: 400, tea: 550, coffee: 650, beer: 850 } }] },
  'sunningdale-old': { currency: '£', decor: { ...SCOTLAND, seat: '#33432d', awning: '#33432d' }, bars: [
    { kind: 'room', name: 'Sunningdale clubhouse', at: [330.2, -413.58], toward: [323.7, -363.3], menu: { club: 14, soup: 6, crisps: 2, water: 2, tea: 3, coffee: 4, ale: 6, wine: 8 } },
    { kind: 'window', name: 'Halfway Hut', at: [-295.9, 693.1], toward: [-296.8, 727.4], menu: { bratwurst: 6, club: 7, crisps: 2, water: 2, tea: 3, coffee: 4, ale: 6 } },
  ] },
  'royal-portrush': { currency: '£', decor: SCOTLAND, bars: [
    { kind: 'room', name: 'Royal Portrush clubhouse', at: [-559.2, 376.5], toward: [-550, 350], menu: { club: 13, soup: 7, crisps: 2, water: 2, tea: 3, coffee: 4, ale: 6, wine: 8, whisky: 9 } },
  ] },
  'royal-portrush-valley': { currency: '£', decor: { ...SCOTLAND, seat: '#2c4468', awning: '#2c4468' }, bars: [
    { kind: 'room', name: 'Valley clubhouse', at: [-1011, 242], toward: [-990, 205], menu: { club: 10, soup: 6, crisps: 2, water: 2, tea: 2, coffee: 3, ale: 5, wine: 7, whisky: 7 } },
  ] },
  'royal-county-down': { currency: '£', decor: { ...SCOTLAND, seat: '#7c2429', awning: '#7c2429' }, bars: [
    { kind: 'room', name: 'Royal County Down clubhouse', at: [-470.9, 571.1], toward: [-450, 595], menu: { club: 13, soup: 7, crisps: 2, water: 2, tea: 3, coffee: 4, ale: 6, wine: 8, whisky: 9 } },
  ] },
  'fantasy-links': scotsHouse('The Clubhouse', [81.6, 71.5], [88.1, 95.6]),
  'cape-kidnappers': { currency: 'NZ$', decor: { wall: '#e6e1d6', panel: '#8f7d65', wood: '#554335', floor: '#706352', seat: '#44534b', awning: '#394b4b', beams: true }, bars: [{ kind: 'room', name: 'Cape Kidnappers Clubhouse', at: [1026.05, 1466.64], toward: [1048, 1422], menu: { club: 22, burger: 26, soup: 15, crisps: 4, water: 4, coffee: 6, tea: 5, beer: 12, wine: 16 } }] },
  'paradise-hills': { currency: '$', decor: DESERT, bars: [
    { kind: 'room', name: 'The Office Bar & Grill', at: [261.8, -142.4], toward: [291, -110], menu: { burger: 14, burrito: 10, club: 12, hotdog: 6, crisps: 3, water: 2, sports: 4, coffee: 3, beer: 6, seltzer: 6, transfusion: 9 } },
  ] },
  'arroyo-del-oso': { currency: '$', decor: DESERT, bars: [
    { kind: 'room', name: 'Clubhouse', at: [92, 367], toward: [50, 350], menu: { burger: 12, burrito: 8, hotdog: 5, crisps: 2, water: 2, sports: 3, coffee: 2, beer: 5, seltzer: 6, transfusion: 9, fireball: 6 } },
  ] },
  dam9: { currency: '$', decor: DESERT, bars: [
    { kind: 'room', name: 'Clubhouse', at: [-411, -342], toward: [-400, -262], menu: { burger: 12, burrito: 8, hotdog: 5, crisps: 2, water: 2, sports: 3, coffee: 2, beer: 5, seltzer: 6, transfusion: 9, fireball: 6 } },
  ] },
  'tapatio-springs': { currency: '$', decor: { wall: '#e3d6bf', panel: '#8a684c', wood: '#6d4d32', floor: '#a6805d', seat: '#31596a', awning: '#31596a', beams: true }, bars: [
    { kind: 'room', name: 'La Cascada Table & Bar', at: [1535, 1533], toward: [1528, 1491], menu: { ...TURN, burger: 17, club: 16, barbecue: 15, margarita: 12, wine: 10, transfusion: 10 } },
  ] },
  'shadow-creek': SHADOW, 'shadow-creek-night': SHADOW,
  lafortune: LAFORTUNE, 'lafortune-par3': LAFORTUNE,
  ladera: LADERA, 'ladera-executive': LADERA,
  'unm-north': { currency: '$', decor: DESERT, apron: [[-12, 484], [42, 476], [26, 496], [1, 502], [-13, 505]], bars: [
    { kind: 'room', name: 'Clubhouse', at: [5, 503], toward: [15, 460], menu: { burrito: 7, ...TURN, seltzer: 6 } },
  ] },
  'puerto-del-sol': { currency: '$', decor: { ...DESERT, seat: '#2f5a74', awning: '#2f5a74' }, bars: [
    { kind: 'room', name: 'Clubhouse', at: [-146, 242], toward: [-112, 228], menu: { burger: 9, burrito: 7, ...TURN } },
  ] },
  'wynn': { currency: '$', decor: { wall: '#eadcc2', panel: '#7c2a28', wood: '#4a2a1a', floor: '#7a4a36', seat: '#6e1c22', awning: '#8a2128', beams: false }, bars: [
    { kind: 'room', name: 'The Country Club', at: [-324, -50], toward: [-258, -54], menu: { burger: 26, club: 24, hotdog: 16, crisps: 6, water: 8, sports: 9, coffee: 8, beer: 14, wine: 19, whisky: 24, transfusion: 21 } },
    { kind: 'window', name: 'Tee House', at: [282, -99], toward: [300, -95], menu: { hotdog: 14, burrito: 15, crisps: 6, candy: 5, water: 8, sports: 9, soda: 7, coffee: 8, beer: 14, seltzer: 15 } },
  ] },
  'tpc-scottsdale': { currency: '$', decor: { ...DESERT, wall: '#d9c29c', panel: '#8a6a4a' }, bars: [
    { kind: 'room', name: 'Clubhouse grill', stand: 0.5, at: [653, -32], toward: [545, -41], menu: { burger: 18, burrito: 12, hotdog: 8, club: 17, water: 4, sports: 5, coffee: 4, beer: 9, seltzer: 10, margarita: 14, transfusion: 14 } },
  ] },
  'los-altos': { currency: '$', decor: DESERT, bars: [
    { kind: 'room', name: 'Los Altos grill', at: [276, -117], toward: [262, -85], menu: { burger: 11, burrito: 8, fritopie: 8, ...TURN, seltzer: 6 } },
  ] },
  'los-altos-short': { currency: '$', decor: DESERT, bars: [
    { kind: 'room', name: 'Los Altos grill', at: [276, -117], toward: [262, -85], menu: { burger: 11, burrito: 8, fritopie: 8, ...TURN, seltzer: 6 } },
  ] },
  'unm-championship': { currency: '$', decor: { ...DESERT, seat: '#8c1f33', awning: '#8c1f33' }, bars: [
    { kind: 'room', name: 'Lobo Grill', at: [222, 476], toward: [200, 455], menu: { burger: 13, burrito: 9, fritopie: 9, club: 12, hotdog: 5, crisps: 2, water: 2, sports: 3, coffee: 2, beer: 6, margarita: 9, transfusion: 9 } },
  ] },
  sandia: { currency: '$', decor: { ...DESERT, wall: '#cfb48e', panel: '#8a5f3e' }, bars: [
    { kind: 'room', name: 'Clubhouse grille', stand: 0.4, at: [78, 241], toward: [84, 190], menu: { burger: 19, burrito: 9, fritopie: 13, hotdog: 9, bratwurst: 10, club: 19, water: 3, coffee: 4, beer: 7, margarita: 12, wine: 11, transfusion: 12 } },
  ] },
  cochiti: { currency: '$', decor: DESERT, bars: [
    { kind: 'room', name: 'Clubhouse grill', stand: 0.6, at: [35, 127], toward: [66, 40], menu: { burger: 13, burrito: 8, hotdog: 5, crisps: 2, water: 2, sports: 3, coffee: 2, beer: 5, margarita: 9, transfusion: 9 } },
    { kind: 'window', name: 'The turn window', at: [35, 127], toward: [-42, 133], menu: TURN },
  ] },
  augusta: { currency: '$', decor: { wall: '#ece7d8', panel: '#f3efe4', wood: '#5a3220', floor: '#7a5233', seat: '#1f5138', awning: '#1f5138', beams: false }, bars: [
    { kind: 'room', name: 'Clubhouse', at: [313, -206], toward: [285, -105], menu: { club: 3, barbecue: 3, pimento: 1.5, eggsalad: 1.5, peach: 3, water: 2, tea: 2, coffee: 2, beer: 6, wine: 6, whisky: 12, transfusion: 12 } },
    { kind: 'window', name: 'Concessions', at: [71, 159], toward: [110, 120], menu: { pimento: 1.5, eggsalad: 1.5, barbecue: 3, peach: 3, crisps: 1.5, water: 2, tea: 2, soda: 2, beer: 6, wine: 6 } },
    { kind: 'window', name: 'Concessions', at: [17, 533], toward: [-20, 480], menu: { pimento: 1.5, eggsalad: 1.5, barbecue: 3, peach: 3, crisps: 1.5, water: 2, tea: 2, soda: 2, beer: 6, wine: 6 } },
  ] },
  // The terrace under the striped awning, over the 9th and 18th greens. The menu and prices are a guess.
  'winged-foot-west': { currency: '$', decor: { wall: '#e8e0d0', panel: '#5b4532', wood: '#3f2817', floor: '#6e4c33', seat: '#23345e', awning: '#23345e', beams: true }, bars: [
    { kind: 'room', name: 'The clubhouse', at: [39.0, 474.7], toward: [21.3, 452.5], menu: { club: 19, burger: 21, soup: 11, hotdog: 9, crisps: 4, water: 3, tea: 4, coffee: 5, beer: 10, wine: 15, whisky: 18, transfusion: 16 } },
  ] },
  // The 19th Hole is the real bar at the clubhouse. The menus and prices are a guess, and so is what the hut by the 13th tee sells.
  oakmont: { currency: '$', decor: { wall: '#eee9da', panel: '#23493a', wood: '#4a2f1d', floor: '#7d5a3c', seat: '#1d4334', awning: '#1c6b5c', beams: true }, bars: [
    { kind: 'room', name: 'The clubhouse', at: [-232.4, 391.6], toward: [-203.7, 383.0], menu: { club: 18, burger: 19, soup: 9, hotdog: 8, crisps: 3, water: 3, tea: 4, coffee: 4, beer: 8, wine: 13, whisky: 15, transfusion: 14 } },
    { kind: 'window', name: 'The bridge hut', at: [223.7, 226.3], toward: [212, 229], menu: { ...TURN, hotdog: 7, beer: 8, transfusion: 12 } },
  ] },
  'bethpage-black': { currency: '$', decor: { wall: '#e9e2d0', panel: '#6a4630', wood: '#4a2c1a', floor: '#7a5236', seat: '#1b1c1e', awning: '#1f4f3c', beams: true }, bars: [
    { kind: 'room', name: 'The 19th Hole', at: [-35.9, 924.6], toward: [-37.5, 898.7], menu: { burger: 17, club: 16, hotdog: 8, bratwurst: 11, crisps: 3, water: 3, sports: 4, coffee: 3, beer: 9, wine: 12, whisky: 13, transfusion: 13 } },
    { kind: 'window', name: 'Halfway hut', at: [-212.8, -511.2], toward: [-207.9, -496.4], menu: { ...TURN, hotdog: 7, beer: 8, transfusion: 12 } },
  ] },
  // The Deuce is the real bar over the 18th green. Its menu and prices are a guess.
  'pinehurst-2': { currency: '$', decor: { wall: '#efe9da', panel: '#f6f2e8', wood: '#5a3722', floor: '#8a5a3c', seat: '#1f4634', awning: '#1f5b48', beams: false }, bars: [
    { kind: 'room', name: 'The Deuce', at: [-435.9, 205.5], toward: [-426.1, 202.2], menu: { barbecue: 16, burger: 19, club: 18, pimento: 12, crisps: 4, water: 3, tea: 4, coffee: 4, beer: 9, wine: 13, whisky: 15, transfusion: 15 } },
  ] },
  'tobacco-road': { currency: '$', decor: { wall: '#b08a5e', panel: '#6a4a33', wood: '#4a3526', floor: '#7d5b3c', seat: '#7a2f26', awning: '#a84a3c', beams: true }, bars: [
    { kind: 'room', name: 'The clubhouse', at: [1.3, 339.1], toward: [-16, 329], menu: { barbecue: 12, burger: 12, club: 11, hotdog: 6, pimento: 7, crisps: 2, candy: 2, water: 2, sports: 3, tea: 2, coffee: 2, beer: 5, whisky: 9, transfusion: 9 } },
  ] },
  'prairie-dunes': { currency: '$', decor: PRAIRIE, bars: [
    { kind: 'room', name: 'Clubhouse', at: [54, 217], toward: [-4, 190], menu: { club: 14, burger: 15, bratwurst: 9, crisps: 3, water: 2, coffee: 3, beer: 6, wine: 9, whisky: 11, transfusion: 10 } },
    { kind: 'window', name: 'The turn', at: [78, 245], toward: [86, 232], menu: { ...TURN, bratwurst: 8, transfusion: 10 } },
  ] },
  'tpc-sawgrass': { currency: '$', decor: { wall: '#e8dcc0', panel: '#7a5236', wood: '#4d2c18', floor: '#8a5a3a', seat: '#1f4a3c', awning: '#1f4a3c', beams: true }, bars: [
    { kind: 'room', name: 'Clubhouse', at: [-239, -186], toward: [-224, -148], menu: { club: 17, burger: 18, hotdog: 9, crisps: 3, water: 3, sports: 4, coffee: 4, beer: 8, wine: 13, whisky: 14, transfusion: 13 } },
  ] },
  shinnecock: { currency: '$', decor: { ...PRAIRIE, wall: '#e9e6dc', panel: '#f1efe8', seat: '#24375c', awning: '#24375c' }, bars: [
    { kind: 'room', name: 'Clubhouse', at: [72, 243], toward: [80, 300], menu: { club: 18, burger: 19, soup: 9, crisps: 3, water: 3, tea: 4, coffee: 4, beer: 8, wine: 13, whisky: 16, transfusion: 14 } },
    { kind: 'window', name: 'The turn', at: [72, 243], toward: [-20, 250], menu: { ...TURN, club: 16, transfusion: 14 } },
  ] },
  'bad-little-nine': { currency: '$', decor: DESERT, bars: [
    { kind: 'room', name: 'Clubhouse', at: [85, 245], toward: [117, 224], menu: { burger: 18, club: 16, ...TURN, margarita: 12, transfusion: 12 } },
  ] },
  'balloon-fiesta-park': { currency: '$', decor: DESERT, bars: [
    { kind: 'room', name: 'Golf center', at: [26, 211], toward: [40, 175], menu: { burrito: 7, ...TURN, seltzer: 6 } },
  ] },
  'little-miami': { currency: '$', decor: { ...PRAIRIE, wall: '#dfe3dc', seat: '#2f4d6b', awning: '#2f4d6b' }, bars: [
    { kind: 'room', name: 'Clubhouse', at: [-1, -7], toward: [40, 20], menu: { ...TURN, bratwurst: 7, seltzer: 6 } },
  ] },
  'st-andrews': { currency: '£', decor: { wall: '#efe6d2', panel: '#6a4327', wood: '#4a2b18', floor: '#5b3f2a', seat: '#24375c', awning: '#24375c', beams: false }, bars: [
    { kind: 'room', name: 'Clubhouse', at: [56, -14], toward: [30, -40], menu: { haggisroll: 6, macpie: 5, soup: 6, club: 14, crisps: 2, water: 2, tea: 3, coffee: 4, ale: 6, wine: 8, whisky: 9 } },
    { kind: 'window', name: 'The Halfway House', at: [143, -1853], toward: [120, -1870], menu: { haggisroll: 6, macpie: 5, soup: 5, crisps: 2, candy: 2, water: 2, tea: 3, coffee: 4, ale: 6, whisky: 8 } },
  ] },
  'st-andrews-new': scotsHouse('Tom Morris Bar & Grill', [117.1, -24.6], [77, 1]),
  'st-andrews-jubilee': scotsHouse('Tom Morris Bar & Grill', [-32.9, 25.4], [-35, -9]),
  'st-andrews-eden': scotsHouse('Eden Clubhouse', [-1.2, 20.7], [62, 28]),
  'st-andrews-strathtyrum': scotsHouse('Eden Clubhouse', [29.3, 73.8], [90, 35]),
  'st-andrews-balgove': scotsHouse('Eden Clubhouse', [273.8, -129.3], [175, -49], [[239.1,-97.1],[245.2,-76.7],[243.8,-70.1],[223.7,-55],[195.5,-28],[194.1,-23],[197,-18.8],[203.7,-19.3],[231.5,-45.8],[254.6,-63.1],[257.4,-76.3],[252.3,-96.5],[266.6,-111.7],[273,-106.9],[278.3,-109.6],[279.3,-104.8],[305.7,-103.1],[304.8,-137.1],[285.9,-137.6],[260,-161.8],[240.5,-143.5],[243.3,-139.9],[236.3,-130.5],[234.4,-118.9],[241.4,-102]]),
  'st-andrews-castle': scotsHouse('Rock & Spindle', [-29.5, -100.2], [-29, 25]),
  'st-andrews-craigtoun': scotsHouse('The Craigtoun Clubhouse', [19, 15], [-47, 30]),
  'southern-hills': { currency: '$', decor: { wall: '#e8d6cb', panel: '#f1e9dd', wood: '#3f2a1e', floor: '#6e4a32', seat: '#24345a', awning: '#24345a', beams: true }, bars: [
    { kind: 'room', name: 'Golf shop grill', at: [150, 255], toward: [150, 225], menu: { burger: 18, club: 16, bratwurst: 9, crisps: 3, water: 3, sports: 4, coffee: 4, beer: 8, wine: 12, whisky: 14, transfusion: 13 } },
    { kind: 'window', name: 'The shelter window', at: [232, 270], toward: [232, 235], menu: { ...TURN, transfusion: 12 } },
  ] },
  'bandon-dunes': { currency: '$', decor: { wall: '#dcd3bf', panel: '#a98a64', wood: '#5c4029', floor: '#7a5636', seat: '#2f4a45', awning: '#2f4a45', beams: true }, bars: [
    { kind: 'room', name: 'The Lodge', at: [437, 186], toward: [400, 202], menu: { soup: 11, club: 18, burger: 20, crisps: 4, water: 3, coffee: 4, beer: 8, wine: 13, whisky: 16, transfusion: 14 } },
    { kind: 'window', name: 'The turn', at: [-9, -390], toward: [0, -275], menu: { ...TURN, soup: 9, bratwurst: 9, transfusion: 13 } },
  ] },
  'bandon-trails': { currency: '$', decor: { wall: '#dcd3bf', panel: '#a98a64', wood: '#5c4029', floor: '#7a5636', seat: '#2f4a45', awning: '#2f4a45', beams: true }, bars: [
    { kind: 'room', name: 'Trails End', at: [347.9, 532.5], toward: [335, 533], menu: { soup: 11, club: 18, burger: 20, crisps: 4, water: 3, coffee: 4, beer: 8, wine: 13, whisky: 16, transfusion: 14 } },
  ] },
  'bandon-preserve': { currency: '$', decor: { wall: '#dcd3bf', panel: '#a98a64', wood: '#5c4029', floor: '#7a5636', seat: '#2f4a45', awning: '#2f4a45', beams: true }, bars: [
    { kind: 'room', name: 'Trails End', at: [347.9, 532.5], toward: [335, 533], menu: { soup: 11, club: 18, burger: 20, crisps: 4, water: 3, coffee: 4, beer: 8, wine: 13, whisky: 16, transfusion: 14 } },
  ] },
  'old-macdonald': { currency: '$', decor: { wall: '#dcd3bf', panel: '#a98a64', wood: '#5c4029', floor: '#7a5636', seat: '#2f4a45', awning: '#2f4a45', beams: true }, bars: [
    { kind: 'room', name: 'Ghost Tree Grill', at: [459.1, 226.1], toward: [472.2, 141.5], menu: { soup: 11, club: 18, burger: 20, crisps: 4, water: 3, coffee: 4, beer: 8, wine: 13, whisky: 16, transfusion: 14 } },
    { kind: 'window', name: 'The turnstand', at: [-411.6, -426.7], toward: [-390, -410], menu: { ...TURN, soup: 9, transfusion: 13 } },
  ] },
  'sheep-ranch': { currency: '$', decor: { wall: '#dcd3bf', panel: '#a98a64', wood: '#5c4029', floor: '#7a5636', seat: '#2f4a45', awning: '#2f4a45', beams: true }, bars: [
    { kind: 'room', name: 'Clubhouse', at: [200.1, -328.7], toward: [196.5, -367.2], menu: { soup: 11, club: 18, burger: 20, crisps: 4, water: 3, coffee: 4, beer: 8, wine: 13, whisky: 16, transfusion: 14 } },
    { kind: 'window', name: 'The turnstand', at: [-139.34, 192.44], toward: [-120, 180], menu: { ...TURN, soup: 9, transfusion: 13 } },
  ] },
  shortys: { currency: '$', decor: { wall: '#dcd3bf', panel: '#a98a64', wood: '#5c4029', floor: '#7a5636', seat: '#2f4a45', awning: '#2f4a45', beams: true }, bars: [
    { kind: 'room', name: 'Shorty’s', at: [124.97, 1488.01], toward: [122, 1494], menu: { soup: 11, club: 18, burger: 20, crisps: 4, water: 3, coffee: 4, beer: 8, wine: 13, whisky: 16, transfusion: 14 } },
  ] },
  'pacific-dunes': { currency: '$', decor: { wall: '#dcd3bf', panel: '#a98a64', wood: '#5c4029', floor: '#7a5636', seat: '#2f4a45', awning: '#2f4a45', beams: true }, bars: [
    { kind: 'room', name: 'Pacific Grill', at: [164.9, 749.1], toward: [130, 725], menu: { soup: 11, club: 18, burger: 20, crisps: 4, water: 3, coffee: 4, beer: 8, wine: 13, whisky: 16, transfusion: 14 } },
    { kind: 'window', name: 'The turnstand', at: [-228.5, -295.3], toward: [-220, -280], menu: { ...TURN, soup: 9, transfusion: 13 } },
  ] },
  'pebble-beach': { currency: '$', decor: { wall: '#ece5d5', panel: '#8a6a47', wood: '#5a3a24', floor: '#6b4a30', seat: '#23445a', awning: '#23445a', beams: true }, bars: [
    { kind: 'room', name: 'Clubhouse', at: [-155, -702], toward: [-66, -734], menu: { club: 22, burger: 24, soup: 12, crisps: 4, water: 4, coffee: 6, beer: 11, wine: 16, whisky: 18, transfusion: 17 } },
    { kind: 'window', name: 'The turn', at: [260, 1081], toward: [216, 990], menu: { ...TURN, soup: 10 } },
  ] },
  'paako-ridge': { currency: '$', decor: { ...DESERT, wall: '#d9c2a0', seat: '#1f5f63', awning: '#1f5f63' }, bars: [
    { kind: 'room', name: 'Clubhouse grill', at: [840, -300], toward: [805, -300], menu: { burrito: 11, burger: 15, club: 14, hotdog: 7, crisps: 3, water: 2, sports: 4, coffee: 3, beer: 6, seltzer: 7, wine: 9, transfusion: 11 } },
  ] },
  'bailey-ranch': { currency: '$', decor: { ...PRAIRIE, wall: '#ddd3bf', seat: '#27452f', awning: '#27452f' }, bars: [
    { kind: 'room', name: 'The Grill', at: [-172, -225], toward: [-140, -219], menu: { burger: 11, club: 11, barbecue: 12, hotdog: 5, crisps: 2, water: 2, sports: 3, coffee: 2, beer: 5, seltzer: 6, transfusion: 9 } },
  ] },
  'blackjack-ridge': { currency: '$', decor: { ...PRAIRIE, wall: '#d8cbb2', seat: '#7b2f26', awning: '#7b2f26' }, bars: [
    { kind: 'room', name: 'Clubhouse grill', at: [-384, -103], toward: [-377, -59], menu: { burger: 12, club: 12, bratwurst: 7, hotdog: 5, crisps: 2, water: 2, sports: 3, coffee: 2, beer: 5, seltzer: 6, transfusion: 9, fireball: 6 } },
  ] },
  // The menu and prices are guesses. The house stands east of the range, stone under a metal roof.
  'canyon-springs': { currency: '$', decor: { ...PRAIRIE, wall: '#d8ccb0', seat: '#5a2f20', awning: '#5a2f20' }, bars: [
    { kind: 'room', name: 'Clubhouse grill', at: [780, 221], toward: [752, 228], menu: { burger: 13, club: 12, barbecue: 14, hotdog: 6, crisps: 2, water: 2, sports: 4, coffee: 3, beer: 6, seltzer: 7, transfusion: 10 } },
    ] },
  // The restaurant's name is from the local paper; its menu and prices here are guesses.
  'carroll-national': { currency: '$', decor: { ...PRAIRIE, seat: '#7a1f24', awning: '#7a1f24' }, bars: [
    { kind: 'room', name: 'Mac & Rita’s', at: [373, -392], toward: [340, -390], menu: { burger: 11, club: 10, bratwurst: 6, hotdog: 4, crisps: 2, water: 2, sports: 3, coffee: 2, beer: 4, seltzer: 6, transfusion: 9 } },
  ] },
  // The clubhouse has a restaurant and bar over the pro shop; its menu and prices here are guesses.
  'lost-marsh': { currency: '$', decor: { ...PRAIRIE, seat: '#2b5a3c', awning: '#2b5a3c' }, bars: [
    { kind: 'room', name: 'Clubhouse grill', at: [-308, 426], toward: [-270, 410], menu: { burger: 12, club: 12, bratwurst: 8, hotdog: 6, crisps: 2, water: 2, sports: 3, coffee: 2, beer: 5, seltzer: 6, transfusion: 10 } },
  ] },
  // The course has a restaurant; its menu and prices here are guesses.
  'south-lakes': { currency: '$', decor: { ...PRAIRIE, seat: '#2f4a3a', awning: '#2f4a3a' }, bars: [
    { kind: 'room', name: 'Clubhouse grill', at: [-324, -354], toward: [-300, -328], menu: { burger: 10, club: 10, bratwurst: 6, hotdog: 5, crisps: 2, water: 2, sports: 3, coffee: 2, beer: 4, seltzer: 6, transfusion: 9 } },
  ] },
};
/** What travels well on a cart, best sellers first. */
const FOODS = ['hotdog', 'burrito', 'bratwurst', 'pimento', 'eggsalad', 'barbecue', 'haggisroll', 'macpie', 'club', 'crisps', 'candy'], DRINKS = ['water', 'sports', 'soda', 'tea', 'coffee', 'beer', 'ale', 'seltzer', 'transfusion', 'fireball', 'wine', 'whisky'];
/** The drinks cart sells the best of what the course's own bars do, at the same prices. It has no place of its own. */
export function cartBar(course: string): Bar | null {
  const h = HOUSES[course]; if (!h) return null; const all: Record<string, number> = Object.assign({}, ...h.bars.map((b) => b.menu)), some = (ids: readonly string[], most: number) => ids.filter((i) => i in all).slice(0, most).map((i) => [i, all[i]] as const);
  return { kind: 'window', name: 'Drinks cart', at: [0, 0], toward: [0, 1], menu: Object.fromEntries([...some(FOODS, 4), ...some(DRINKS, 7)]), x: 0, y: 0, z: 0, yaw: 0, out: [0, 1], id: -1 };
}
export const houseOf = (course: string): House | null => HOUSES[course] ?? null;

/** How wide a door or a window is, and how far a window stands out from its wall. */
export const WIDE = { room: 2.4, window: 3 }, BAY = 1.15;

/** Finds the best stretch of wall for every door and window: facing the right way, long enough, on open and fairly level ground. */
export function placeBars(c: Course): Bar[] {
  const walls = c.data.buildings.map((b) => ({ b, poly: Float64Array.from(b.outline.flat()) })), out: Bar[] = [];
  for (const bar of houseOf(c.data.id)?.bars ?? []) {
    const own = walls.reduce((a, b) => (signedDistance(b.poly, ...bar.at) > signedDistance(a.poly, ...bar.at) ? b : a)), half = WIDE[bar.kind] / 2 + 0.35;
    let best: Bar | null = null, least = Infinity;
    const p = own.b.outline;
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < half * 2) return;
      const ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l; let nx = uz, nz = -ux; if (signedDistance(own.poly, (a[0] + b[0]) / 2 + nx * 0.2, (a[1] + b[1]) / 2 + nz * 0.2) > 0) { nx = -nx; nz = -nz; }
      for (let s = half; s <= l - half + 1e-6; s += 0.5) {
        const x = a[0] + ux * s, z = a[1] + uz * s, clear = (d: number, side: number): boolean => {
          const px = x + nx * d + ux * side, pz = z + nz * d + uz * side;
          return !c.outOfBounds(px, pz) && c.fields.water.bilinear(px, pz) < -0.5 && !c.treesNear(px, pz).some((t) => Math.hypot(t.x - px, t.z - pz) < t.trunkRadius + 0.6) && walls.every((w) => (w === own && d < 0.6) || signedDistance(w.poly, px, pz) < -0.35);
        };
        if (![0.5, 1.5, 2.6, 4].every((d) => [-1.2, 0, 1.2].every((side) => clear(d, side)))) continue;
        if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 7)) continue;
        const front = c.height(x + nx * 1.2, z + nz * 1.2), tilt = Math.max(...[-1.2, 1.2].map((side) => Math.abs(c.height(x + nx * 1.2 + ux * side, z + nz * 1.2 + uz * side) - front)));
        // Nor is one behind a bank, or in among low branches.
        const bank = Math.max(...[-2.5, 0, 2.5].map((side) => Math.abs(c.height(x + nx * 4.5 + ux * side, z + nz * 4.5 + uz * side) - front))), leafy = c.treesNear(x + nx * 4, z + nz * 4).some((t) => Math.hypot(t.x - x - nx * 4, t.z - z - nz * 4) < t.canopyRadius + 1 && t.canopyBottom < 3.2) ? 14 : 0;
        const dx = bar.toward[0] - x, dz = bar.toward[1] - z, d = Math.hypot(dx, dz), facing = (dx * nx + dz * nz) / (d || 1);
        // A door halfway up a wall, or halfway down one, is no use to anybody.
        const sill = Math.abs(front - own.b.base), cost = d + (1 - facing) * 14 + tilt * 25 + Math.max(0, bank - 0.5) * 12 + leafy + Math.max(0, sill - 0.3) * 20 + (own.b.base + own.b.eaves - front < 2.5 ? 40 : 0);
        if (cost < least) { least = cost; best = { ...bar, x, z, y: front, yaw: Math.atan2(nx, nz), out: [nx, nz], id: out.length }; }
      }
    });
    if (best) out.push(best);
  }
  return out;
}
/** The solid part of a serving window, which stands out from the wall. */
export function bayOf(b: Bar): BuildingData {
  const [nx, nz] = b.out, w = WIDE.window / 2, at = (s: number, d: number): Point => [b.x - nz * s + nx * d, b.z + nx * s + nz * d];
  return { outline: [at(-w, -0.1), at(w, -0.1), at(w, BAY), at(-w, BAY)], base: b.y, eaves: 2.6, ridge: 2.6, roof: 'flat', kind: 'bar', hidden: true };
}
/** Where a customer stands. */
export const doorstep = (b: Bar): { x: number; z: number } => { const d = b.kind === 'window' ? BAY + 0.55 : 0.9; return { x: b.x + b.out[0] * d, z: b.z + b.out[1] * d }; };
