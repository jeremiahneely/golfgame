/**
 * Size of each baked tree at scale 1, in metres. tools/bake-trees.mjs builds
 * the models to these heights and prints the canopy it measured.
 */
export interface TreeSpec { id: string; evergreen: boolean; height: number; trunkRadius: number; canopyBottom: number; canopyRadius: number;
  /** Low and soft all the way down: no trunk to hit, and no needles underneath. */
  shrub?: boolean;
  /** File in public/assets that holds the model, `trees` unless it says otherwise. */
  set?: string }

export const TREE_SPECS: readonly TreeSpec[] = [
  { id: 'pine-a', evergreen: true, height: 14, trunkRadius: 0.2, canopyBottom: 2, canopyRadius: 3 },
  { id: 'pine-b', evergreen: true, height: 11, trunkRadius: 0.17, canopyBottom: 1.4, canopyRadius: 2.6 },
  { id: 'elm-a', evergreen: false, height: 13, trunkRadius: 0.24, canopyBottom: 3.2, canopyRadius: 4.3 },
  { id: 'elm-b', evergreen: false, height: 11, trunkRadius: 0.2, canopyBottom: 2.6, canopyRadius: 3.6 },
  { id: 'cottonwood', evergreen: false, height: 15, trunkRadius: 0.32, canopyBottom: 3, canopyRadius: 5.2 },
  { id: 'juniper-a', evergreen: true, height: 3, trunkRadius: 0.1, canopyBottom: 0.2, canopyRadius: 1.8, shrub: true, set: 'trees-juniper' },
  { id: 'juniper-b', evergreen: true, height: 4.2, trunkRadius: 0.12, canopyBottom: 0.2, canopyRadius: 1.7, shrub: true, set: 'trees-juniper' },
  { id: 'juniper-c', evergreen: true, height: 2.2, trunkRadius: 0.08, canopyBottom: 0.2, canopyRadius: 1.6, shrub: true, set: 'trees-juniper' },
];
