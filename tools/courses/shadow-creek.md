# Shadow Creek: research notes (course not built yet)

North Las Vegas, Nevada. Tom Fazio, opened 1989 or 1990, lengthened 2008. Private to guests of its owner.
Gathered 2027-01-01. Nothing here is in the game. The build waits for the speed work to be merged.

## Data, all checked to exist

- Frame: `epsg` 26911 (UTM 11N). Property polygon in Overture, about 669470 to 670780 E, 4013830 to 4014630 N.
- Elevation: USGS 1 m, `NV_ClarkCounty_B22`, tiles `x66y402` and `x67y402` (both are needed). Whole property covered, 588 to 616 m.
  `NV_Las_Vegas_Region_2016_A16` agrees to a few centimetres (3% of the window differs by over 0.6 m).
- Lidar cloud: `usgs-lidar-public/NV_ClarkCo_2_B22/ept.json`, for tree and roof heights. Its classes were not looked at yet.
- Outlines (Overture 2026-12-16.0): 30 greens, 75 tees, 28 fairways, 89 bunkers, 57 rough areas, 4 water hazards. This includes the practice ground. No hole numbers were seen: match by length.
- Aerial: NAIP 1 m from `imagery.nationalmap.gov` (USGSNAIPPlus `exportImage`).
- Climate: nearest long-record airport is Las Vegas (KLAS). The Wynn course is in the same city, so one place in `weather.ts` should serve both.

## Card (GolfPass course 15949, to be checked against a second source)

Championship 7,560, rating 74.5, slope 145; Blue 7,102; White 6,626. Par 72.

| Hole | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Par | 4 | 4 | 4 | 5 | 3 | 4 | 5 | 3 | 4 | 4 | 4 | 4 | 3 | 4 | 4 | 5 | 3 | 5 |
| Index | 13 | 9 | 3 | 7 | 15 | 1 | 11 | 17 | 5 | 12 | 18 | 14 | 8 | 4 | 2 | 6 | 16 | 10 |
| Championship | 415 | 435 | 486 | 581 | 202 | 507 | 571 | 200 | 460 | 437 | 324 | 405 | 257 | 493 | 482 | 622 | 154 | 529 |
| Blue | 393 | 402 | 471 | 558 | 158 | 470 | 528 | 183 | 423 | 419 | 303 | 381 | 224 | 463 | 459 | 600 | 151 | 516 |
| White | 344 | 381 | 449 | 512 | 140 | 442 | 490 | 162 | 391 | 394 | 284 | 355 | 203 | 442 | 433 | 561 | 140 | 503 |

## What somebody who played it looks for

1. The 17th: short par 3 over a pond, red rock and a waterfall behind the green.
2. The 18th: pools and a stacked red-stone ledge down the right, a pitch over water to the green.
3. Creeks with round boulders (1, 9, 15), fieldstone arch bridges, a culvert bridge before the 15th green.
4. Dense pines walling every hole off from the next, red mulch under them, pampas and tan grasses on the banks, willows (4, 18), bare mountains beyond.
5. White clubhouse with grey roof, dormers and green awnings; white gatehouse; red telephone boxes by the 9th and 17th; log-edged tee paths.

Mown in stripes, very green: five stars. Autumn pictures show yellow and orange deciduous trees.

## Night, as at The Showdown (December 2024)

- Musco lit the last 14 holes (5 to 18) with 332 LED fixtures on 87 temporary scaffold towers, plus low lights that pick out the ball in the air. No heights published.
- Play began 4 pm; sunset about half an hour later, pink and violet over the mountains. Then even white light on the turf, trees nearly black behind, cold (mid 40s F).
- Also there: square tee markers that glow, small screens by tees, a crowd along the ropes, carts with heaters.
- Musco's photographs (`musco.com/wp-content/uploads/2025/07/show-down_1.jpg`, `_2`, `_4`, `_5`, and `2025/02/shadow-creek_1920x1080.jpg`): towers wrapped in dark screening with about four heads held out at the top; turf, sand and tan banks bright and near white-green; water black with lamp reflections; the city's orange lights along the horizon.
- Plan: a day course and a night one (as `lafortune` and `lafortune-par3`), both from one shared config. The night one uses `look=dict(night=True)` and `lights` (README, "Playing under the lights"). Lamp positions will be guesses, about 87 of them. Check that the lamp map holds that many and stays sharp over 1.3 km before relying on it. Lighting all 18 is a choice to make: the event lit 14.

## Assets

`tools/bake-shadow-creek.py <folder> --preview` (pip install bpy) writes the waterfall, stone ledge, arch bridge, telephone box, log edging, pampas, light tower, clubhouse front and gatehouse as .glb with vertex colours. Copies are in the project folder `shadow-creek/`. The game has no .glb loader yet: the build either adds three's `GLTFLoader` or turns these into its own geometry. Sizes are judged by eye. No species for willow was found in `treeSpecs.ts` (only pine names were searched with it).

## Pictures to look at (never to ship)

- <https://golf.com/travel/8-things-noticed-visiting-shadow-creek-first-time-photos/> (files under `golf.com/wp-content/uploads/2020/10/`)
- <https://tigergolftraveler.com/2015/06/01/shadow-creek/> (all 18 holes)
- Night: <https://golf.com/news/rory-mcilroy-the-showdown-9-things-we-learned/>, and `golf.com/wp-content/uploads/2024/12/sunset.jpg`, `brysonpunch.jpg`, `theshowdowngolf.jpg`
- Lighting facts: <https://www.musco.com/project/showdown-shadow-creek/>
