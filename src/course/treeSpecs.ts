/**
 * Size of each baked tree at scale 1, in metres. tools/bake-trees.mjs builds
 * the models to these heights and prints the canopy it measured.
 */
export interface TreeSpec { id: string; evergreen: boolean; height: number; trunkRadius: number; canopyBottom: number; canopyRadius: number;
  /** Low and soft all the way down: no trunk to hit, and no needles underneath. */
  shrub?: boolean;
  /** How far the middle of the crown stands off the foot of a tree that leans, toward +x, and how high its lowest trunk is a single stem worth hitting. */
  lean?: number; bole?: number;
  /** Drawn in full from this many times further off than other trees. */
  near?: number;
  /** File in public/assets that holds the model, `trees` unless it says otherwise. */
  set?: string;
  /** The species this one is a copy of, with its crown lifted onto a longer trunk. */
  from?: string;
  /** The share of the leaves a copy keeps, for a crown that shows sky. All of them when left out. */
  leaves?: number }

/** How far up its height the crown of a lifted tree starts. */
export const LIFTED = 0.55;

const GROWN: readonly TreeSpec[] = [
  { id: 'pine-a', evergreen: true, height: 14, trunkRadius: 0.2, canopyBottom: 2, canopyRadius: 3 },
  { id: 'pine-b', evergreen: true, height: 11, trunkRadius: 0.17, canopyBottom: 1.4, canopyRadius: 2.6 },
  { id: 'elm-a', evergreen: false, height: 13, trunkRadius: 0.24, canopyBottom: 3.2, canopyRadius: 4.3 },
  { id: 'elm-b', evergreen: false, height: 11, trunkRadius: 0.2, canopyBottom: 2.6, canopyRadius: 3.6 },
  { id: 'cottonwood', evergreen: false, height: 15, trunkRadius: 0.32, canopyBottom: 3, canopyRadius: 5.2 },
  { id: 'loblolly-a', evergreen: true, height: 30, trunkRadius: 0.4, canopyBottom: 14.3, canopyRadius: 5.3, set: 'trees-georgia' },
  { id: 'loblolly-b', evergreen: true, height: 27, trunkRadius: 0.36, canopyBottom: 10.6, canopyRadius: 5.3, set: 'trees-georgia' },
  { id: 'loblolly-c', evergreen: true, height: 20, trunkRadius: 0.26, canopyBottom: 5.7, canopyRadius: 4.3, set: 'trees-georgia' },
  { id: 'longleaf-a', evergreen: true, height: 26, trunkRadius: 0.34, canopyBottom: 12.9, canopyRadius: 5, set: 'trees-longleaf' },
  { id: 'longleaf-b', evergreen: true, height: 22, trunkRadius: 0.3, canopyBottom: 8.4, canopyRadius: 4.8, set: 'trees-longleaf' },
  { id: 'longleaf-c', evergreen: true, height: 14, trunkRadius: 0.18, canopyBottom: 4.1, canopyRadius: 2.5, set: 'trees-longleaf' },
  { id: 'magnolia', evergreen: true, height: 14, trunkRadius: 0.29, canopyBottom: 2, canopyRadius: 4.6, set: 'trees-georgia' },
  { id: 'hardwood-a', evergreen: false, height: 21, trunkRadius: 0.47, canopyBottom: 4.4, canopyRadius: 7.9, set: 'trees-georgia' },
  { id: 'hardwood-b', evergreen: false, height: 17, trunkRadius: 0.35, canopyBottom: 3.1, canopyRadius: 5.6, set: 'trees-georgia' },
  { id: 'live-oak', evergreen: false, height: 15, trunkRadius: 0.68, canopyBottom: 1.5, canopyRadius: 8.6, set: 'trees-georgia' },
  { id: 'dogwood', evergreen: false, height: 6, trunkRadius: 0.17, canopyBottom: 1.6, canopyRadius: 2.3, set: 'trees-georgia' },
  { id: 'azalea-pink', evergreen: false, height: 2, trunkRadius: 0.05, canopyBottom: 0, canopyRadius: 1.35, shrub: true, set: 'trees-georgia' },
  { id: 'azalea-magenta', evergreen: false, height: 2, trunkRadius: 0.05, canopyBottom: 0, canopyRadius: 1.35, shrub: true, set: 'trees-georgia' },
  { id: 'azalea-white', evergreen: false, height: 2, trunkRadius: 0.05, canopyBottom: 0, canopyRadius: 1.35, shrub: true, set: 'trees-georgia' },
  { id: 'cottonwood-fork', evergreen: false, height: 28, trunkRadius: 0.8, canopyBottom: 13.5, canopyRadius: 8.6, lean: 3.1, bole: 3, near: 1.8, set: 'trees-cottonwood' },
  { id: 'cottonwood-tall', evergreen: false, height: 30, trunkRadius: 0.64, canopyBottom: 17.5, canopyRadius: 6.3, lean: 3.5, bole: 9, near: 1.8, set: 'trees-cottonwood' },
  { id: 'cottonwood-lean', evergreen: false, height: 27, trunkRadius: 0.56, canopyBottom: 15.5, canopyRadius: 6.1, lean: 4.8, bole: 4, near: 1.8, set: 'trees-cottonwood' },
  { id: 'cottonwood-broad', evergreen: false, height: 22, trunkRadius: 0.95, canopyBottom: 8.1, canopyRadius: 9.1, lean: 0.5, bole: 2.5, near: 1.8, set: 'trees-cottonwood' },
  { id: 'cottonwood-vase', evergreen: false, height: 22, trunkRadius: 0.58, canopyBottom: 8.6, canopyRadius: 7.2, lean: 0.9, bole: 4, near: 1.8, set: 'trees-cottonwood' },
  { id: 'palm-a', evergreen: false, height: 13, trunkRadius: 0.19, canopyBottom: 10.2, canopyRadius: 1.9, set: 'trees-florida' },
  { id: 'palm-b', evergreen: false, height: 10, trunkRadius: 0.19, canopyBottom: 7.2, canopyRadius: 1.9, set: 'trees-florida' },
  { id: 'palm-c', evergreen: false, height: 7, trunkRadius: 0.19, canopyBottom: 4.3, canopyRadius: 1.9, set: 'trees-florida' },
  { id: 'live-oak-moss', evergreen: false, height: 15, trunkRadius: 0.68, canopyBottom: 1.5, canopyRadius: 8.6, set: 'trees-florida' },
  { id: 'juniper-a', evergreen: true, height: 3, trunkRadius: 0.1, canopyBottom: 0.2, canopyRadius: 1.8, shrub: true, set: 'trees-juniper' },
  { id: 'juniper-b', evergreen: true, height: 4.2, trunkRadius: 0.12, canopyBottom: 0.2, canopyRadius: 1.7, shrub: true, set: 'trees-juniper' },
  { id: 'juniper-c', evergreen: true, height: 2.2, trunkRadius: 0.08, canopyBottom: 0.2, canopyRadius: 1.6, shrub: true, set: 'trees-juniper' },
  { id: 'paloverde-a', evergreen: false, height: 6, trunkRadius: 0.3, canopyBottom: 2.3, canopyRadius: 3.5, set: 'trees-sonoran' },
  { id: 'paloverde-b', evergreen: false, height: 4.6, trunkRadius: 0.24, canopyBottom: 1.6, canopyRadius: 2.7, set: 'trees-sonoran' },
  { id: 'mesquite-a', evergreen: false, height: 6.5, trunkRadius: 0.34, canopyBottom: 2.5, canopyRadius: 4, set: 'trees-sonoran' },
  { id: 'mesquite-b', evergreen: false, height: 8.5, trunkRadius: 0.36, canopyBottom: 3.8, canopyRadius: 4.4, set: 'trees-sonoran' },
  { id: 'saguaro-a', evergreen: false, height: 6.5, trunkRadius: 0.27, canopyBottom: 6.5, canopyRadius: 1.1, set: 'trees-sonoran' },
  { id: 'saguaro-b', evergreen: false, height: 4.5, trunkRadius: 0.23, canopyBottom: 4.5, canopyRadius: 0.3, set: 'trees-sonoran' },
  { id: 'saguaro-c', evergreen: false, height: 7.5, trunkRadius: 0.3, canopyBottom: 7.5, canopyRadius: 1.2, set: 'trees-sonoran' },
  { id: 'ocotillo', evergreen: false, height: 3.4, trunkRadius: 0.05, canopyBottom: 0, canopyRadius: 1.4, shrub: true, set: 'trees-sonoran' },
  { id: 'cypress-a', evergreen: true, height: 12, trunkRadius: 0.48, canopyBottom: 6.2, canopyRadius: 5.6, lean: 2.4, bole: 5, near: 1.4, set: 'trees-cypress' },
  { id: 'cypress-b', evergreen: true, height: 18, trunkRadius: 0.75, canopyBottom: 4.9, canopyRadius: 6.7, lean: 0.6, bole: 5, near: 1.4, set: 'trees-cypress' },
  { id: 'cypress-c', evergreen: true, height: 7, trunkRadius: 0.3, canopyBottom: 1, canopyRadius: 3.35, lean: 0.4, bole: 2.2, set: 'trees-cypress' },
  { id: 'monterey-a', evergreen: true, height: 25, trunkRadius: 0.4, canopyBottom: 11.6, canopyRadius: 4.2, lean: 0.4, bole: 16, set: 'trees-cypress' },
  { id: 'monterey-b', evergreen: true, height: 18, trunkRadius: 0.32, canopyBottom: 6, canopyRadius: 4.15, lean: 0.4, bole: 12, set: 'trees-cypress' },
  { id: 'cypress-d', evergreen: true, height: 20, trunkRadius: 0.62, canopyBottom: 7.4, canopyRadius: 5.5, near: 1.4, set: 'trees-cypress' },
];

/** Every species, then the lifted copies that stand beside cart paths: the same crown, squeezed up clear of a cart. */
export const TREE_SPECS: readonly TreeSpec[] = [...GROWN, ...GROWN.filter((s) => !s.shrub && s.canopyBottom < s.height * LIFTED)
  .map((s) => ({ ...s, id: `${s.id}-up`, from: s.id, canopyBottom: s.height * LIFTED })),
  // Old hardwoods limbed up a third of their height, as groundsmen keep them round a tee. A course names these itself.
  ...GROWN.filter((s) => /^hardwood-[ab]$/.test(s.id)).map((s) => ({ ...s, id: `${s.id}-limbed`, from: s.id, canopyBottom: s.height * 0.4, leaves: 0.55 })),
  // Cork oaks, pruned so that a golfer sees and swings beneath them, and ones with a short trunk.
  ...GROWN.filter((s) => s.id === 'live-oak').map((s) => ({ ...s, id: `${s.id}-limbed`, from: s.id, canopyBottom: s.height * 0.36 })),
  ...GROWN.filter((s) => s.id === 'live-oak').map((s) => ({ ...s, id: `${s.id}-low`, from: s.id, canopyBottom: s.height * 0.2 }))];
