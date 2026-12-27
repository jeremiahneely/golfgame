import type { Look } from '../people/look';

/**
 * Courses that are walked in real life. They have no golf carts and no drinks carts: a caddie follows
 * with the clubs, and carries the food and drink. Each is named by its course id.
 */
const caddie = (name: string, shirt: number, trousers: number, hatColour: number, sleeve: number): Look => ({
  name, woman: false, tall: 1, belly: 0.15, skin: 0xeccfb4, hair: 0x6a4a33, beard: 0, hat: 'cap', hatColour, glasses: false,
  shirt, trim: 0xf4f2ea, pattern: 0, sleeve, trousers, plaid: false, shoes: 0xffffff,
});

const WALKING: Readonly<Record<string, Look>> = {
  // A pitch and putt: nobody drives it.
  'balloon-fiesta-park': caddie('Rudy', 0xc8452c, 0x6b6350, 0xf4f2ea, 0xc8452c),
  'kawana-fuji': { ...caddie('Aki', 0xf1eee4, 0x526168, 0x405260, 0x48635c), skin: 0xc8a183, hair: 0x272728 },
  'sunningdale-old': caddie('Edward', 0x314132, 0x69655c, 0x314132, 0x314132),
  // Augusta's caddies wear white coveralls and a green cap.
  augusta: { ...caddie('Carl', 0xf4f4f0, 0xf4f4f0, 0x1f5b3a, 0xf4f4f0), skin: 0x9a7254, hair: 0x2a2320 },
  'st-andrews': { ...caddie('Archie', 0x1f2c4d, 0x2a3140, 0x1f2c4d, 0x1f2c4d), beard: 0.4, hair: 0xc8c6c2 },
  'st-andrews-new': caddie('Archie', 0x1f2c4d, 0x2a3140, 0x1f2c4d, 0x1f2c4d),
  'st-andrews-jubilee': caddie('Archie', 0x1f2c4d, 0x2a3140, 0x1f2c4d, 0x1f2c4d),
  'st-andrews-eden': caddie('Archie', 0x1f2c4d, 0x2a3140, 0x1f2c4d, 0x1f2c4d),
  'st-andrews-strathtyrum': caddie('Archie', 0x1f2c4d, 0x2a3140, 0x1f2c4d, 0x1f2c4d),
  'st-andrews-balgove': caddie('Archie', 0x1f2c4d, 0x2a3140, 0x1f2c4d, 0x1f2c4d),
  'st-andrews-castle': caddie('Archie', 0x1f2c4d, 0x2a3140, 0x1f2c4d, 0x1f2c4d),
  // The caddies at Newcastle wear red jackets under a dark vest.
  'royal-county-down': caddie('Seamus', 0xb3262c, 0x2b2d33, 0xb3262c, 0x1b1c1e),
  'royal-portrush': caddie('Declan', 0x23406b, 0x33363c, 0x23406b, 0x23406b),
  'royal-portrush-valley': caddie('Declan', 0x23406b, 0x33363c, 0x23406b, 0x23406b),
  // The state park keeps carts for its other four courses. Its caddies wear white bibs over a dark shirt.
  'bethpage-black': caddie('Vinnie', 0xf1f0ea, 0x3b3d42, 0x1b1c1e, 0x26272b),
  'bandon-dunes': caddie('Mac', 0x2f4a3a, 0x6d7278, 0x26262a, 0x2f4a3a),
  'pacific-dunes': caddie('Mac', 0x2f4a3a, 0x6d7278, 0x26262a, 0x2f4a3a),
  'bandon-trails': caddie('Mac', 0x2f4a3a, 0x6d7278, 0x26262a, 0x2f4a3a),
  'old-macdonald': caddie('Mac', 0x2f4a3a, 0x6d7278, 0x26262a, 0x2f4a3a),
  'sheep-ranch': caddie('Mac', 0x2f4a3a, 0x6d7278, 0x26262a, 0x2f4a3a),
  'bandon-preserve': caddie('Mac', 0x2f4a3a, 0x6d7278, 0x26262a, 0x2f4a3a),
  'shortys': caddie('Mac', 0x2f4a3a, 0x6d7278, 0x26262a, 0x2f4a3a),
};

export const walkingOnly = (course: string): boolean => course in WALKING;
export const caddieLook = (course: string): Look => WALKING[course];

type Spot = { x: number; z: number };
/** Near enough to a tee, or to the green just left, to step over for something. */
const BY_TEE = 160, BY_GREEN = 130;
/**
 * Where in a round there is food and drink to be had: `i` in the set means before teeing off on the
 * `i`th of `holes`, counting from 0. A count equal to the number of holes means only after the round.
 */
export function stops(holes: readonly { tee: Spot; green: Spot }[], bars: readonly Spot[]): Set<number> {
  const out = new Set<number>(), near = (a: Spot, b: Spot, within: number) => Math.hypot(a.x - b.x, a.z - b.z) < within;
  holes.forEach((h, i) => { for (const b of bars) { if (near(h.tee, b, BY_TEE)) out.add(i); if (near(h.green, b, BY_GREEN)) out.add(i + 1); } });
  return out;
}
