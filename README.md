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
- `src/render` three.js scene
- `src/game` planning, caddie, swing, walking, scoring and screens
- `tools` scripts that make the files in `public/assets`

## Rebuilding assets

`tools/fetch_course.py` downloads the survey data and writes `dam9-6.json` and `dam9-6.b64.txt`. `npm run assets:trees` and `npm run assets:sky` bake the trees and sky. The sky bake and `src/render/sun.ts` must agree on the sun's position, and tree heights in `tools/bake-trees.mjs` must match `src/course/treeSpecs.ts`.

## What is measured and what is inferred

Ground shape comes from the USGS 1 m elevation model and tree positions from USGS lidar. Greens, bunkers, water and buildings come from map outlines. Bunker depth, pond beds, pin positions, tree species and green speeds are estimates.

## Credits

Elevation and lidar: USGS 3DEP. Outlines and buildings: © OpenStreetMap contributors (ODbL), through Overture Maps Foundation. Horizon: Terrain Tiles on AWS. Tree models: EZ-Tree (MIT, see `public/assets/ez-tree-LICENSE.txt`). Font: Archivo (OFL).
