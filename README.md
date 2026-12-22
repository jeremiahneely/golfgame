# golfgame

A realistic 3D golf game for the browser. One hole so far: the par 3 6th at the Arroyo del Oso Dam 9, Albuquerque, built from public elevation, lidar and map data.

```sh
npm install
npm run dev      # play at the address it prints
npm test         # ball flight, course and caddie tests
npm run build    # type check, then a static site in dist/
```

Add `?q=low`, `?q=medium` or `?q=high` to the address to fix the graphics quality; otherwise the game picks one. `?manual` stops the frame loop and exposes `window.golf` for scripted play.

## Layout

- `src/physics` ball flight, bounce, roll and shot execution, in SI units with no rendering code
- `src/course` hole data, ground lookups and tree positions
- `src/actors` the golfer (skinned body, inverse kinematics, swing, walk and run), clubs and cart
- `src/render` three.js scene
- `src/game` planning, caddie, swing, third-person movement, sound, scoring and screens
- `tools` scripts that make the files in `public/assets`

## Rebuilding assets

`tools/fetch_course.py` downloads the survey data and writes `dam9-6.json` and `dam9-6.b64.txt`. `npm run assets:trees` grows the trees and dresses them in photographed leaves; tree heights in `tools/bake-trees.mjs` must match `src/course/treeSpecs.ts`. `tools/photo-assets.py` prepares the sky, sand and dry grass; the sky and `src/render/sun.ts` must agree on the sun's position. `node tools/bake-turf.mjs <playwright module> <work dir>` grows the mown and rough turf textures blade by blade. `tools/build-golfer.py` builds the golfer from the npm package `ara3d-data`, and `tools/build-sounds.py` makes the sounds, using the club strikes in `tools/recordings`.

## How the golfer moves

`src/actors/strokes.ts` holds the swing as the positions coaches check, written as plain angles: the lead arm, the shaft's swing round its plane, and the turn and tilt of the body. Posture at address and impact is solved for each club so the lead arm just reaches, and timing so the clubhead gathers speed into the ball. The model is Rory McIlroy: a full shoulder turn (about 115 degrees at the top against 48 for the hips), a straight lead arm, the shaft at parallel, and a strong lead hand with a slightly weak trail hand. `Rig.wrap` closes the fingers round the grip, and `Rig.settleElbow` puts each elbow where the wrist can bend comfortably; check wrist angles when changing a position. Tempo and finish follow film of a real driver and iron swing. The swing runs on its own clock: the golfer waits at address while the player drags or taps, then swings at a real golfer's pace whatever the player's timing. `src/actors/gait.ts` walks and runs from one set of curves with planted feet. `src/actors/rig.ts` turns either into bone rotations.

## How a frame is drawn

`src/render/post.ts` draws the scene in high dynamic range, adds soft shading where surfaces meet, glow and a film grade, then sharpens onto a full-resolution canvas. Only the scene behind it drops resolution when the frame rate falls.

## What is measured and what is inferred

Ground shape comes from the USGS 1 m elevation model and tree positions from USGS lidar. Greens, bunkers, water and buildings come from map outlines. Bunker depth, pond beds, pin positions, tree species, pond reeds and green speeds are estimates.

## Credits

Elevation and lidar: USGS 3DEP. Outlines and buildings: © OpenStreetMap contributors (ODbL), through Overture Maps Foundation. Horizon: Terrain Tiles on AWS. Tree shapes: EZ-Tree (MIT, see `public/assets/ez-tree-LICENSE.txt`). Golfer: MakeHuman (CC0). Sky, leaves, sand and dry grass: Poly Haven (CC0). Splash and cart latch recordings: SFX Kit by Wyzowl (CC0). Club strikes: recorded by the game's owner. Robin: National Park Service. Red-winged blackbird: U.S. Fish and Wildlife Service (both public domain). Font: Archivo (OFL).
