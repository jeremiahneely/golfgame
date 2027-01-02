# Wynn Golf Club, Las Vegas

Par 70; Black 6,722, Gold 6,272, Platinum 5,868, Bronze 4,810 (GolfPass). Tom Fazio, 2005; redone with Logan Fazio, reopened 2019.

Build: `python3 tools/fetch_course.py wynn`, then `python3 tools/roads.py wynn`. Scenery: `python3 tools/wynn/pack.py`.

## Sources
- Ground: USGS 1 m DEM `NV_ClarkCounty_B22` (EPSG 26911). Trees: lidar `NV_ClarkCo_2_B22` (`_1_B22` does not cover the course).
- Photograph: USDA NAIP, for mulch beds and ground cover. Public domain.
- Outlines, buildings, water, monorail: Overture Maps 2026-12-16, ODbL.
- Looked at only: GolfPass photographs, golfadelphia.com's hole descriptions, golfcoursearchitecture.net on 2019.
- Scenery: [tools/wynn/README.md](../wynn/README.md).

## Guesses
- The waterfall's rock and water (`src/courses/wynn/falls.ts`) are laid on the surveyed shelf; the ledges, the water and the mist are modelled by eye from photographs, and the trees to its right are placed by hand. The water's shader follows MistFall (MIT, `public/third-party.txt`).
- The order of the holes. No map numbers them and no official plan was found.
- Tees the map lacks (`PADS` in `wynn.py`). Chipping shares the practice green. The club has no driving range, only putting, chipping and a net.
- Stroke indexes differ between GolfPass (used) and 18Birdies.
- Six small bridges where the streams cut the cart paths (`decks` in `wynn.py`). The map has no bridges there, and a cart would sink: that they exist, and their look, is a guess.
- The clubhouse front is a low wing against the resort's east face: no photograph of its outside was found.

## Traps
- The older 7,042-yard cards are the course before 2019.
- Every mapped building is dropped in the fetch (`wynn-buildings.json`) and drawn by `src/courses/wynn.ts`, so anything a
  ball can hit needs its own `hidden` building in `wynn.py`.
