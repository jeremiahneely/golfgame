# Shadow Creek, by day and at night

North Las Vegas, Nevada. Tom Fazio built it out of flat desert in 1989 and lengthened it in 2008. Par 72, 7,560 yards from the Championship tees. Private to guests of its owner.
`shadow-creek.py` is the course by day and `shadow-creek-night.py` the same ground under lights, as for The Showdown of December 2024. Both share `shadow_creek_common.py`.

## Sources

- **Ground:** USGS 1 m elevation, `NV_ClarkCounty_B22`, tiles x66y402 and x67y402 (public domain).
- **Trees:** the USGS lidar cloud `NV_ClarkCo_2_B22` (public domain). It has no class for buildings or trees: crowns are what stands over the ground.
- **Ground cover:** USDA NAIP colour and infrared, through USGSNAIPPlus (public domain).
- **Greens, fairways, bunkers, tees, paths, creeks, ponds, buildings:** OpenStreetMap contributors through Overture Maps (ODbL).
- **Card:** GolfPass, course 15949. Only this one source was found.
- **Weather:** Las Vegas airport, all year.
- **Looked at, never used:** golf.com and tigergolftraveler.com photographs of all 18 holes and the clubhouse, and Musco's photographs and facts of the lights.

## How it is made

1. `shadow_creek_survey.py` reads the ground, lidar and photograph, lays the creeks as 70 level reaches with a fall between, cuts their beds and finds the ground under close trees. It writes `shadow-creek-survey.json`.
2. `fetch_course.py shadow-creek`, then `shadow_creek_planting.py`: stones, ledges, grasses, log paths, light towers and city lights, by rule. Then fetch both courses, and run `tools/roads.py` for both.
3. `bake-shadow-creek.py <folder> --game` builds the small models in Blender and packs them for `src/courses/shadow-creek.ts`.

## How the holes were matched

The map numbers no holes. They were matched by the card's three sets of yards. Against the Championship card 17 holes are within 14 yards.
The 11th is not: its three mapped tees all stand 23 to 28 yards short. They are left where they are.
Some forward tees are short too: the White tee of the 12th by 32 yards and of the 18th by 18.
The 18th was first matched to a pad further east, behind a wood. Photographs from the tee show the pond straight ahead, which settles it on the row of pads beside the pond.

## What is real in place, and only drawn to match photographs

The falls of the 17th and 18th, the creeks, the drive's stone bridge, the clubhouse's plan and ridge, and the willow beside the 18th's falls and the two at the 4th (round crowns in the aerial photograph).
The bridge's arch, the clubhouse's windows, awnings, dormers, porch and bay follow three photographs; its north side follows none.

## Guesses

- Every single stone, clump of grass and pampas, and which tees have a log-edged path. Photographs show their kind and where they are thickest.
- The wall of dark rock behind the 17th: the survey gives its place and height, photographs from the tee its width, strands and colour. Each strand and block is invented.
- The red ledges run where photographs show them, at heights taken from the bank behind.
- The exact spot of the two red telephone boxes, by the 9th and 17th tees.
- The gatehouse: white with a green band in a photograph, but which side of the drive it stands on is a guess.
- The starter's hut: a white roof in the aerial photograph, a small hut with a green top in another. Its size and face are guessed.
- Which of the smaller greens are for putting and which for chipping, and which are the range's targets.
- Tree kinds: pines unless the infrared shows a bright crown.
- Tan ground inside the property is drawn as long dry grass, not bare soil.
- Pins, lines of play, green speed (12), the clubhouse menu and prices, and both tournaments, whose names are invented.
- The low front light on the ball, the glowing tee markers and the screens of The Showdown are left out.

## Night

The Showdown lit holes 5 to 18 with 332 LED heads on 87 scaffold towers, wrapped in dark screening. Neither their places nor their heights were published.
Here **all 18 holes, the range and the practice greens are lit, by 144 towers**. `shadow_creek_planting.py` places them beside the play, clear of tees, greens, paths and water, until no spot on a line of play is dim. Their 15 m is judged against the pines in Musco's photographs.
They are stronger than a park's floodlights and throw hardly any light behind them (`look.towers`), so the woods between holes stay dark.
The lights of Las Vegas on the horizon follow the valley's mile grid, with the Strip, its tall tower and downtown roughly in place. Single lamps are random.

