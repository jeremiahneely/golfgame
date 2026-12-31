import { rng } from '../physics/types';
import { GOLFER_LOOKS } from './golfers';

export type Hat = 'cap' | 'bucket' | 'straw' | 'none' | 'visor' | 'trucker' | 'backward' | 'beanie';
/** A haircut of its own, for a head that shows it. `ring` is what is left round a bald crown, `set` is short and curled, and `back` is drawn back into a ponytail. */
export type Cut = 'fade' | 'short' | 'swept' | 'messy' | 'curls' | 'mop' | 'set' | 'ring' | 'back' | 'braids' | 'bob' | 'long' | 'shaved';
/** What makes a face somebody's own, each from about -1 to 1 with 0 for the shared one. */
export interface Face { jaw?: number; chin?: number; cheeks?: number; nose?: number; bridge?: number; lips?: number;
  /** The name of a whole face modelled for this golfer alone (`FACES` in tools/build-golfer.py). */
  model?: string }
/** What one golfer looks like. Colours are sRGB numbers. */
export interface Look {
  /** First name, for messages. */
  name: string;
  woman: boolean;
  /** Plays left-handed. */
  left?: boolean;
  /** Wears her hair down, not in a ponytail. */
  mane?: boolean;
  /** Has no use for a golf glove. */
  bare?: boolean;
  /** Against the player's own height. */
  tall: number;
  /** 0 is trim and 1 has enjoyed the clubhouse. */
  belly: number;
  skin: number; hair: number; beard: number;
  hat: Hat; hatColour: number; glasses: boolean;
  shirt: number; trim: number;
  /** 0 plain, 1 wide hoops, 2 fine stripes, 3 a contrast yoke, 4 argyle, 5 a loud print, 6 cable knit, 7 cut on the slant, 8 a hooded top, 9 braces over a plain shirt, 10 a windowpane check, 11 club stripes edged in the accent, collar and all. */
  pattern: number;
  /** Forearms: bare, or in sleeves of this colour. */
  sleeve: number | null;
  trousers: number; plaid: boolean;
  shoes: number;
  // The rest is only for the golfers to choose from, who are seen close up.
  cut?: Cut; face?: Face; iris?: number;
  /** How wide in the shoulder and thick in the arm, from 0 to 1. */
  broad?: number;
  /** Lines in the face, from 0 to 1. */
  age?: number;
  /** How close the shave is, from 0 for the picture's own shadow of a beard to 1. */
  shaven?: number;
  /** Length in millimetres of a real beard and of a moustache. */
  whiskers?: number; moustache?: number;
  /** Colour of the frames of a pair of clear glasses. */
  specs?: number;
  /** A third colour, for prints and piping. */
  accent?: number;
  /** The game's mark on the chest and hat. */
  crest?: boolean;
  /** Colour of the stones in a watchband, and of earrings. */
  watch?: number; earrings?: number;
  /** Radians the hat sits crooked. */
  tilt?: number;
}

const SKIN = [0xffffff, 0xf6dfd0, 0xeccfb4, 0xd8b090, 0xb98e6c, 0x9a7254, 0x836047];
const HAIR = [0xb39b81, 0x6a4a33, 0x3b2a20, 0x2a2320, 0xe6cf9e, 0xc8c6c2, 0xf0efec, 0xa8583a];
const SHIRTS: readonly [number, number][] = [[0xf4f2ea, 0x23364f], [0xb9322c, 0xf4efe2], [0x23364f, 0xe8e4d8], [0xe8c04a, 0x2b2b30], [0x7fb0d6, 0xf6f4ee], [0x2f6b4a, 0xf0e8d2], [0xe58aa0, 0xfbf6f0], [0x38383e, 0xc7cbd0], [0xe8703a, 0xfaf3e6], [0x8a78b8, 0xf4f0fa], [0x9fd0b8, 0x2c4a58], [0x6d1f2e, 0xe9d6b2]];
const TROUSERS = [0xc9b58e, 0xe9e5da, 0x2a3140, 0x6d7278, 0x8a7a5e, 0x3f4a3c, 0xd9cfc0, 0x1f2024];
const HATS = [0xf3f1e9, 0x23364f, 0xb9322c, 0x26262a, 0xc9b58e, 0x2f6b4a];
const MEN = ['Gary', 'Doug', 'Ray', 'Marcus', 'Luis', 'Kenji', 'Walt', 'Dev', 'Hank', 'Terrence', 'Ruben', 'Stan', 'Colin', 'Omar', 'Phil', 'Earl', 'Mateo', 'Vince'];
const WOMEN = ['Linda', 'Carla', 'Denise', 'Mei', 'Rosa', 'Barb', 'Priya', 'Joan', 'Tanya', 'Elena', 'Gwen', 'Nadia'];

/** The same number always gives the same person. */
export function lookFor(seed: number): Look {
  const r = rng(seed * 7919 + 11), one = <T>(l: readonly T[]): T => l[(r() * l.length) | 0];
  const woman = r() < 0.32, old = r() < 0.35, tone = one(SKIN), dark = SKIN.indexOf(tone) > 3, [shirt, trim] = one(SHIRTS), k = r();
  const pattern = r() < 0.4 ? 0 : 1 + ((r() * 4) | 0), sleeve = r();
  return {
    name: one(woman ? WOMEN : MEN), woman, tall: (woman ? 0.93 : 0.985) + 0.055 * (r() * 2 - 1), belly: woman ? r() * 0.25 : r() ** 1.6,
    skin: tone, hair: old ? one([HAIR[5], HAIR[6]]) : dark ? HAIR[3] : one(HAIR.slice(0, 5).concat(HAIR[7])), beard: !woman && r() < 0.38 ? (old ? 0.3 : 0.45) + r() * (old ? 0.25 : 0.5) : 0,
    hat: k < 0.62 ? 'cap' : k < 0.8 ? 'bucket' : 'straw', hatColour: one(HATS), glasses: r() < 0.42,
    shirt, trim, pattern, sleeve: sleeve < 0.66 ? null : sleeve < 0.83 ? 0xf2f2f0 : 0x1f2228,
    trousers: one(TROUSERS), plaid: !woman && r() < 0.14, shoes: one([0xffffff, 0xffffff, 0x5a4636, 0x35363a]),
  };
}
/** Sixteen tee sheets' worth of regulars. Far golfers read their colours from a table with a row for each. */
export const REGULARS = 40;
/** Friends who play online, one look for each seat. Their shirts tell them apart from across a fairway, and `CREW_COLOURS` marks them everywhere else. */
export const CREW_COLOURS = [0xff5a33, 0x3f9ae0, 0xf2c230, 0x9a6be0] as const;
const CREW: readonly Look[] = ([['cap', 0xf3f1e9, 0x2a3140, 1, 0x6a4a33], ['bucket', 0xf3f1e9, 0xe9e5da, 3, 0x3b2a20], ['straw', 0xdcc48c, 0x1f2024, 0, 0xe6cf9e], ['cap', 0x26262a, 0xc9b58e, 4, 0x2a2320]] as const).map(([hat, hatColour, trousers, pattern, hair], i) => ({
  name: `Player ${i + 1}`, woman: false, tall: 1, belly: 0, skin: SKIN[[1, 3, 0, 5][i]], hair, beard: i === 2 ? 0.7 : 0, hat, hatColour, glasses: i === 1 || i === 3, shirt: CREW_COLOURS[i], trim: 0xf6f4ee, pattern, sleeve: null, trousers, plaid: false, shoes: 0xffffff,
}));
/** The man in `heckler.ts`. */
const DAVE: Look = { name: 'Sleepless Dave', woman: false, bare: true, tall: 1.02, belly: 0, skin: 0xd9a88c, hair: 0x7a6a52, beard: 0.55, hat: 'cap', hatColour: 0x6b7a4a, glasses: false, shirt: 0xb9b39a, trim: 0x8a7f63, pattern: 0, sleeve: null, trousers: 0x5d6470, plaid: false, shoes: 0xd8d2c4 };
const CHOSEN = Object.keys(GOLFER_LOOKS);
/** The regulars, then the crew from `REGULARS` on, then the heckler, then the golfers to choose from. */
export const CAST: readonly Look[] = [...Array.from({ length: REGULARS }, (_, i) => lookFor(i + 1)), ...CREW, DAVE, ...Object.values(GOLFER_LOOKS)];
export const HECKLER = REGULARS + CREW.length;
/** The row of `CAST` that a golfer from the menu is on. Somebody unknown gets the first of the crew. */
export const rowOf = (golferId: string): number => { const i = CHOSEN.indexOf(golferId); return i < 0 ? REGULARS : HECKLER + 1 + i; };
