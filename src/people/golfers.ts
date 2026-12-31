import type { Look } from './look';

/** Everything a look has to say, for a man in plain clothes. Each golfer below changes what makes them who they are. */
const PLAIN: Look = {
  name: '', woman: false, tall: 1, belly: 0, skin: 0xf6dfd0, hair: 0x6a4a33, beard: 0, hat: 'none', hatColour: 0xf3f1e9, glasses: false,
  shirt: 0xf4f2ea, trim: 0x23364f, pattern: 0, sleeve: null, trousers: 0xc9b58e, plaid: false, shoes: 0xffffff, face: {}, shaven: 0.75,
};
const who = (name: string, l: Partial<Look>): Look => ({ ...PLAIN, ...l, name });

/**
 * How each golfer in physics/player.ts looks, by id. All of them are invented. They should be told apart from across a green by
 * the head and the shirt alone, and are kept clear of the likeness of any real player.
 */
export const GOLFER_LOOKS: Readonly<Record<string, Look>> = {
  jaylen: who('Jaylen', { tall: 1.03, broad: 0.55, skin: 0xa08474, hair: 0x2a2320, cut: 'fade', hat: 'cap', hatColour: 0xf6f2ea, iris: 0x4a2c18, shirt: 0xb4231f, trim: 0xf6f2ea, trousers: 0xeceae2, crest: true, face: { jaw: 0.4, cheeks: -0.2, nose: 0.7, bridge: -0.2, lips: 0.9 } }),
  wes: who('Wes', { tall: 1.06, broad: 0.35, skin: 0xeccfb4, hair: 0x7a5236, whiskers: 9, beard: 0.7, hat: 'straw', hatColour: 0xffffff, iris: 0x4f7a96, shirt: 0xeef1f0, trim: 0x4d7ea8, pattern: 2, trousers: 0x3c4450, shoes: 0x5a4636, age: 0.15, face: { jaw: 0.5, chin: 0.3, bridge: 0.4 } }),
  cormac: who('Cormac', { tall: 0.95, broad: 0.4, skin: 0xffe6da, hair: 0x33241c, cut: 'curls', beard: 0.12, iris: 0x5a86a0, shirt: 0x1f6f63, trim: 0xf2efe4, trousers: 0x8d9298, crest: true, age: 0.25, face: { jaw: 0.2, chin: -0.4, cheeks: 0.6, nose: 0.1 } }),
  soren: who('Soren', { tall: 1.07, skin: 0xffebe0, hair: 0xfff0c4, cut: 'swept', iris: 0x5f95bb, shaven: 1, shirt: 0x1b2a49, trim: 0x2d4470, trousers: 0x18233c, crest: false, shoes: 0xffffff, face: { jaw: -0.3, chin: 0.6, cheeks: -0.7, bridge: 0.6, nose: -0.3 } }),
  imani: who('Imani', { woman: true, tall: 0.98, skin: 0x957b6c, hair: 0x2a2320, cut: 'braids', hat: 'visor', hatColour: 0xf7f5ee, iris: 0x3c2413, shirt: 0xf0a22e, trim: 0xfdf6e8, pattern: 3, trousers: 0xf2f0e8, earrings: 0xe2b34a, face: { nose: 0.5, lips: 0.9, cheeks: 0.2, bridge: -0.4 } }),
  mateo: who('Mateo', { left: true, tall: 0.99, skin: 0xe0bfa8, hair: 0x2c211c, cut: 'mop', beard: 0.18, iris: 0x4a2c18, shirt: 0x0f7f8c, trim: 0xff7f66, accent: 0x9fdc6a, pattern: 5, trousers: 0xf0ece0, face: { jaw: -0.2, nose: 0.3, lips: 0.4, cheeks: 0.1 } }),
  grace: who('Grace', { woman: true, tall: 0.94, skin: 0xf7dfc8, hair: 0x2a2220, cut: 'back', hat: 'bucket', hatColour: 0x20365c, iris: 0x35210f, shirt: 0xf5f3ee, trim: 0x20365c, pattern: 1, trousers: 0x20365c, face: { jaw: -0.2, chin: -0.4, cheeks: 0.7, nose: 0.1, bridge: -0.8 } }),
  declan: who('Declan', { tall: 1.0, belly: 0.25, broad: 0.2, skin: 0xffe0d2, hair: 0xc0562a, whiskers: 13, beard: 0.8, hat: 'beanie', hatColour: 0x2f4a3c, accent: 0xe8dfc6, iris: 0x5c8a78, shirt: 0xe9e0c8, trim: 0xe0d5b8, sleeve: 0xe9e0c8, pattern: 6, trousers: 0x5b5442, shoes: 0x5a4636, age: 0.5, face: { jaw: 0.3, cheeks: 0.4, nose: 0.4 } }),
  walt: who('Walt', { tall: 0.98, belly: 0.3, skin: 0xcdab97, hair: 0xf4f3f0, cut: 'short', hat: 'bucket', hatColour: 0xf1ebdc, iris: 0x3c2413, shaven: 1, shirt: 0x5d83ab, trim: 0xf1ebdc, trousers: 0xcdbb98, shoes: 0x5a4636, watch: 0x1fb5b0, age: 0.85, face: { jaw: 0.4, cheeks: 0.3, nose: 0.5, bridge: 0.5 } }),
  priya: who('Priya', { left: true, woman: true, tall: 0.95, skin: 0xcdaa94, hair: 0x2a211e, cut: 'long', hat: 'visor', hatColour: 0xf7e9ef, specs: 0x2a1c18, iris: 0x3c2413, shirt: 0x8d3f7d, trim: 0xf7e9ef, trousers: 0x2b2f3a, crest: true, earrings: 0xe2b34a, face: { nose: 0.1, bridge: 0.4, lips: 0.4, cheeks: 0.2 } }),
  tank: who('Tank', { tall: 1.07, belly: 0.55, broad: 1, skin: 0xf4d6c4, hair: 0x5a4030, cut: 'shaved', hat: 'cap', hatColour: 0x2b2d31, beard: 0.5, whiskers: 4, iris: 0x5a7486, shirt: 0x2b2d31, trim: 0xe0a526, pattern: 1, trousers: 0x8b8f94, shoes: 0x35363a, age: 0.3, face: { jaw: 1, chin: 0.3, cheeks: 0.7, nose: 0.6 } }),
  colette: who('Colette', { woman: true, tall: 0.97, skin: 0xffe7da, hair: 0xf7f6f4, cut: 'bob', hat: 'visor', hatColour: 0x1c2b45, iris: 0x55705f, shirt: 0xfbfaf6, trim: 0x1c2b45, trousers: 0xf7f5ef, earrings: 0xf3efe6, age: 0.4, face: { jaw: -0.3, cheeks: -0.3, bridge: 0.5, nose: -0.3 } }),
  dale: who('Dale', { tall: 1.01, belly: 0.75, skin: 0xf2cdb6, hair: 0xb9b2a8, moustache: 9, hat: 'trucker', hatColour: 0xf4f1e8, iris: 0x5a7486, shirt: 0xd8b98a, trim: 0x9c2f24, accent: 0x9c2f24, pattern: 10, trousers: 0x3e5678, shoes: 0x5a4636, age: 0.8, face: { jaw: 0.2, cheeks: 0.6, nose: 0.5 } }),
  kenji: who('Kenji', { tall: 0.98, skin: 0xf3d9bd, hair: 0x2a2422, cut: 'short', iris: 0x35210f, shaven: 1, hat: 'cap', hatColour: 0x9d94cf, shirt: 0x9d94cf, trim: 0xf4f1fa, accent: 0x1d1d24, pattern: 7, trousers: 0x9d94cf, crest: true, age: 0.2, face: { jaw: 0.1, chin: -0.2, cheeks: 0.3, nose: 0.1, bridge: -0.6 } }),
  bev: who('Bev', { woman: true, tall: 0.93, belly: 0.3, skin: 0xffe0d4, hair: 0xd9cfc6, cut: 'set', hat: 'visor', hatColour: 0xf08cae, specs: 0xa23a5c, iris: 0x5f95bb, shirt: 0xfdf6f4, trim: 0xe87ea3, accent: 0x7fae86, pattern: 5, trousers: 0xf5b8cb, age: 0.8, earrings: 0xf3efe6, face: { cheeks: 0.7, nose: 0.2 } }),
  tyler: who('Tyler', { left: true, tall: 1.01, skin: 0xfbdcc8, hair: 0x8c6a44, hat: 'backward', hatColour: 0x26262a, beard: 0.1, iris: 0x5d7f58, shirt: 0x8a9099, trim: 0xf4f2ec, sleeve: 0x8a9099, pattern: 8, trousers: 0x25272d, bare: true, face: { jaw: -0.5, chin: 0.1, cheeks: 0.1 } }),
  gus: who('Gus', { tall: 0.95, belly: 1.2, skin: 0xe6bfa0, hair: 0xf6f5f2, cut: 'ring', moustache: 11, specs: 0x6b5a3c, iris: 0x3c2413, shirt: 0xf3efe2, trim: 0xe2dac6, accent: 0xa3231f, pattern: 9, trousers: 0x6d5f49, shoes: 0x5a4636, bare: true, age: 1, face: { jaw: 0.6, cheeks: 1, nose: 0.8, bridge: 0.6 } }),
  jerry: who('Jerry', { tall: 0.985, skin: 0xfdeee6, hair: 0xbb9c7c, cut: 'swept', hat: 'cap', hatColour: 0xf6f4ee, iris: 0x787d7e, shaven: 1, shirt: 0x1f5443, trim: 0xa4c9aa, accent: 0xe9f0e8, pattern: 11, trousers: 0xcbb891, crest: true, face: { model: 'jerry' } }),
  micah: who('Micah', { left: true, tall: 1.0, skin: 0xe9c6a8, hair: 0x30241d, whiskers: 4, beard: 0.6, hat: 'cap', hatColour: 0x2b3a34, iris: 0x4a2c18, shirt: 0x7fa58c, trim: 0xf4f2ea, trousers: 0x565c64, crest: true, face: { jaw: -0.2, cheeks: 0.35, nose: 0.3 } }),
  trevor: who('Trevor', { tall: 0.99, belly: 0.4, skin: 0xffcfc0, hair: 0xa9794a, cut: 'messy', beard: 0.22, hat: 'bucket', hatColour: 0xcfc3a2, tilt: 0.12, iris: 0x7a6a45, shirt: 0xd9a63a, trim: 0x7a4a2c, pattern: 1, trousers: 0x7c8a63, plaid: true, shoes: 0xcfc8b8, face: { jaw: -0.6, chin: -0.9, cheeks: 0.8, nose: 0.6, lips: 0.2 } }),
};
