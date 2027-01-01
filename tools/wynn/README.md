# Wynn Golf Club: preparation

Made on 2027-01-01, before the course is built. Nothing here is wired into the game yet.
Follow `docs/adding-a-course.md` for the build.

## Sources
- Elevation and trees: USGS lidar, `NV_ClarkCo_1_B22` and `NV_ClarkCo_2_B22` (2022), Entwine tiles on `usgs-lidar-public`. Public domain.
- Photograph: USDA NAIP from `USGSNAIPPlus` on `imagery.nationalmap.gov`. Public domain. The Sphere is still being built in it.
- Outlines, buildings, water, paths, monorail: Overture Maps 2026-12-16 (OpenStreetMap among others), ODbL, needs credit.
- Card: GolfPass. Par 70; Black 6,722, Gold 6,272, Platinum 5,868, Bronze 4,810. Its stroke indexes differ from 18Birdies'.
  Greenskeeper's 7,042 yard card is the course before 2019.
- Looked at only: GolfPass photographs, golfadelphia.com's hole descriptions, golfcoursearchitecture.net on the 2019 redesign.

## What is here
| File | What it is |
| --- | --- |
| `routing.json` | the 18 holes: green and tee positions, worked out from card lengths, doglegs and water. Not from an official map |
| `skyline.py`, `skyline.json` | Blender script and footprints for the surroundings |
| `sphere_art.py` | 24 pictures for the Sphere |
| `course.py` | Blender script for the 18th's waterfall and the event pavilion |
| `out/` | what they make. The `.bin` layout is described at `export` in `skyline.py` |

## Real and guessed
- Building outlines and most heights are mapped. Low buildings without a height are drawn 11 m high.
- Colours, window lines, the High Roller, Strat, Eiffel tower, guitar tower and Sphere base are drawn by eye.
- The guitar tower topped out in June 2026 and is due to open late in 2027; it is drawn finished, about 200 m high.
- The waterfall is 35 ft by 100 ft as published; its rock is invented. The pavilion's width is from the photograph, its heights guessed.

## For the build
- 18's back tee read off the map is about 20 yards short of 249. Holes 4 and 12 share a cluster of tee pads.
- The green near the first tee that no hole uses is taken for the practice putting green. No driving range is mapped.
- The skyline is about 68,000 triangles and 1.4 MB, more than it needs to be: window lines as a small texture would cut
  most of it. Check the camera's far distance: the Strat is 2.4 km out.
- Sphere: Jeremiah kept the golf ball, sunglasses, yawn, side eye, gopher, "outlook: slice", "fore!" and handicap loading
  pictures, and turned down the eyeball, the wince, the snowman and the "do not hit" sign. The golf ball is the idle one.
  Reactions: shock or the duck for water, hearts for close to the pin, sunglasses or jackpot for a birdie, ace for a hole
  in one, the yawn for slow play.
- Not yet made: the clubhouse, whose outside I found no photograph of.
