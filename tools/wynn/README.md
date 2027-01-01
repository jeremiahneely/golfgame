# The Wynn's scenery and survey notes

The course itself is described in [tools/courses/wynn.md](../courses/wynn.md). This folder makes what stands round it.

    python3 tools/wynn/pack.py     # needs bpy (Blender as a module), pyproj, rasterio and Pillow

## What is here
| File | What it is |
| --- | --- |
| `pack.py` | writes `public/assets/wynn-scenery.b64.txt`, `wynn-sphere.webp` and `src/courses/wynn/floors.json` |
| `skyline.py`, `skyline.json` | Blender script and mapped footprints for the Strip |
| `course.py` | Blender script for the event pavilion |
| `sphere_art.py` | 24 pictures for the Sphere, kept in `out/sphere.webp` |
| `routing.json` | the order of the holes as first worked out; `tools/courses/wynn.py` is what the game uses |

## Real and guessed
- Building footprints and most heights are from Overture Maps (ODbL). Low buildings without a height are drawn 11 m high.
- Colours, window lines, the High Roller, Strat, Eiffel tower, guitar tower and Sphere base are drawn by eye. No signs,
  logos or names are put on anything.
- The guitar tower topped out in June 2026 and is due to open late in 2027; it is drawn finished, about 200 m high.
- The waterfall (`src/courses/wynn/falls.ts`) is 35 ft by 100 ft as published, laid on the surveyed ground; its rock is invented. The pavilion's width is from the photograph, its heights guessed.

## The Sphere
Jeremiah kept the golf ball, sunglasses, yawn, side eye, gopher, "outlook: slice", "fore!" and handicap loading pictures,
and turned down the eyeball, the wince, the snowman and the "do not hit" sign. The golf ball is the idle one. Pictures are drawn
small on a canvas, so that pixels show, and rock and hop as they go. Which picture
follows which shot is in `sphere()` of `src/courses/wynn.ts`.
