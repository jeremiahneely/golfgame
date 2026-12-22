# Veeter Golf+

A realistic 3D golf game for the browser. It plays the nine holes of the Dam 9 at Arroyo del Oso, Albuquerque, as one continuous course built from public elevation, lidar and map data.

```sh
npm install
npm run dev      # play at the address it prints
npm test         # ball flight, course and caddie tests
npm run build    # type check, then a static site in dist/
```

Add `?q=low`, `?q=medium` or `?q=high` to the address to fix the graphics quality; otherwise the game picks one. `?manual` stops the frame loop and exposes `window.golf` for scripted play.

## Layout

- `src/physics` ball flight, bounce, roll and shot execution, in SI units with no rendering code
- `src/course` course data, ground lookups, tree positions, and each hole's tees, pins and line of play
- `src/actors` the golfer (skinned body, inverse kinematics, swing, walk and run), clubs and cart
- `src/render` three.js scene
- `src/game` planning, caddie, swing, third-person movement, sound, scoring and screens
- `tools` scripts that make the files in `public/assets`

## Rebuilding assets

`tools/fetch_course.py` downloads the survey data and writes `dam9.json` and `dam9.b64.txt`. The holes are listed at its top: par, stroke index, where to find each tee and green, and the line the hole is played on. It prints each hole's length beside the scorecard's. `npm run assets:trees` grows the trees and dresses them in photographed leaves; tree heights in `tools/bake-trees.mjs` must match `src/course/treeSpecs.ts`. Both tree scripts take a set as their last argument: `high-desert` (the default) or `georgia`, which holds the loblolly pines, magnolia, dogwood, live oak and azaleas of Augusta National. `tools/photo-assets.py` prepares the sky, sand and dry grass; the sky and `src/render/sun.ts` must agree on the sun's position. `node tools/bake-turf.mjs <playwright module> <work dir>` grows the mown and rough turf textures blade by blade. `tools/build-golfer.py` builds the golfer from the npm package `ara3d-data`, and `tools/build-sounds.py` makes the sounds, using the club strikes in `tools/recordings`.

## How the golfer moves

`src/actors/strokes.ts` plays back a real professional's swing. `src/actors/swing-data.ts` holds the recording: hips, chest, head, collarbones, lead arm, elbows, knees and club, 100 times a second, from the MultiSenseGolf motion capture set. A 20 degree tilt in the sensors is already taken out. On top of that the code adds wrist hinge so the longer clubs reach parallel, stands the shaft up halfway back, wraps the club behind the neck at the finish, re-times the way down so the clubhead gathers speed to the ball (the sensors blur the fastest part), and nudges the hips and hands a few centimetres so each club meets the ball. Shorter shots use less of the recording. `src/actors/grip.ts` is how both hands hold a club, solved against the grip's surface from photographs of good grips. When changing any of this, check clubhead speed over time as well as still frames. The swing runs on its own clock: the golfer waits at address while the player drags or taps, then swings at a real golfer's pace whatever the player's timing. `src/actors/gait.ts` walks and runs from one set of curves with planted feet. `src/actors/rig.ts` turns either into bone rotations.

## How a frame is drawn

`src/render/post.ts` draws the scene in high dynamic range, adds soft shading where surfaces meet, glow and a film grade, then sharpens onto a full-resolution canvas. Only the scene behind it drops resolution when the frame rate falls.

## How the big course stays fast

All nine holes share one frame of metres, with the origin on the back tee of the 6th. `src/render/terrain.ts` meshes the ground finely near the camera and coarsely far away. `WorldView` draws one shadow map around the camera and redraws it only when the view leaves it; past its edge, `distantShade` in `src/render/ground.ts` supplies tree shade worked out at load time.

## What is measured and what is inferred

Ground shape comes from the USGS 1 m elevation model and tree positions from USGS lidar. Greens, bunkers, water and buildings come from map outlines. Lengths follow the mapped tees and come within 5% of the scorecard, except the 2nd and 6th, whose back tees are mapped well forward of their scorecard yardage. The arroyo is drawn as dry sand and grass. Bunker depth, pond beds, pin positions, lines of play, tree species, pond reeds and green speeds are estimates.

### Augusta National

`tools/courses/augusta_survey.py` plants the trees from lidar (flown in November 2018), fits the azaleas under them, cuts the two creeks into level reaches and places the landmarks; its answer is kept in `augusta-survey.json` and read by `augusta.py`. `src/courses/augusta.ts` draws the clubhouse, cabins, stone bridges, scoreboards and flower circle. Footprints, bridge positions and roof heights are surveyed or mapped. Estimated: windows, trim and colours, the bridges' arches, tree species, the azaleas along the 13th's creek and behind the 12th green, lines of play, pins, bunker depth and green speed. Names on the scoreboards are invented and the club's logo is not used.

## Credits

Elevation and lidar: USGS 3DEP. Outlines and buildings: © OpenStreetMap contributors (ODbL), through Overture Maps Foundation. Horizon: Terrain Tiles on AWS. Tree shapes: EZ-Tree (MIT, see `public/assets/ez-tree-LICENSE.txt`). Golfer: MakeHuman (CC0). Swing: MultiSenseGolf, Harvard Dataverse, doi:10.7910/DVN/LCCLLW (CC0). Sky, leaves, stone, sand and dry grass: Poly Haven (CC0). Splash and cart latch recordings: SFX Kit by Wyzowl (CC0). Club strikes: recorded by the game's owner. Robin: National Park Service. Red-winged blackbird: U.S. Fish and Wildlife Service (both public domain). Font: Archivo (OFL).
