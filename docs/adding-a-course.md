# Adding a course

Everything needed to take a real course from nothing to a pull request, for a person or for any coding agent. Read this page once; open other files only where it sends you.

**What you send** is a pull request with one course. **What happens then:** free checks run on it, the owner's agent reads it and sends them a summary, and the owner says yes or no. Nothing goes live before that. [Sending it](#9-send-it) has the details.

**Time:** the machine's part is short, 1 minute to fetch and 7 seconds to test. Nearly all the work is in finding data, tracing, and comparing with photographs.

## The short version

1. **Look for data before writing anything** ([sources](#2-find-the-data)). Stop and tell your person if there is no elevation at 2 m or finer.
2. Copy the config of the [most similar course](#1-start-from-the-most-similar-course) to `tools/courses/<id>.py` and rewrite it.
3. `python3 tools/fetch_course.py <id>` and compare each hole's printed length with the card.
4. Build the [practice ground](#5-the-practice-ground), then the [landmarks](#6-what-makes-it-this-course-and-no-other).
5. Join the [lists](#7-join-the-lists), then ask `node tools/course-check.mjs <id>` what is missing until nothing is.
6. [Look at every hole](#8-look-at-it) beside photographs and fix what differs.
7. Write down what is real and what is guessed. Open the pull request.

## 0. Set up

Node 22, Python 3.11 or later, and about 2 GB of disk.

```sh
npm ci
python3 -m venv /tmp/venv && . /tmp/venv/bin/activate
pip install numpy scipy rasterio pyproj shapely pyarrow laspy lazrs pillow pymupdf   # and lerc for ArcGIS elevation tiles
```

For pictures: Playwright and its Chromium, installed outside this repository, such as `npm i --prefix /tmp/pw playwright && npx --prefix /tmp/pw playwright install chromium`. The tools below take the path of the module, here `/tmp/pw/node_modules/playwright/index.js`.

The id is lower case with hyphens, such as `royal-county-down`. Work on a branch called `course/<id>`.

## 1. Start from the most similar course

Read **one** model config, not several. Its `<id>.md`, where there is one, says how it was made.

| Your course | Model in `tools/courses/` | Why |
| --- | --- | --- |
| United States, parkland | `southern-hills.py` | USGS data, trees from lidar |
| United States, restored or changed lately | `oakmont.py` | bunkers traced from a newer survey than the map |
| Links or dunes, outside the United States | `royal-county-down.py` | own readers for foreign data, gorse, marram, heather, sea, blind drives |
| Links with shared greens | `st-andrews.py` | |
| Rocky coast | `pebble-beach.py` | cliffs, surf |
| Desert | `tpc-scottsdale.py`, `paako-ridge.py` | desert brush, a stadium |
| Prairie, tall grass | `prairie-dunes.py` | |
| Sandhills, pines | `pinehurst-2.py` | wiregrass, longleaf, `cover` from infrared |
| Houses all round | `bailey-ranch.py` | houses, fences, pools |
| Lakes and timber walls | `tpc-sawgrass.py` | |
| Nine holes or a small local course | `dam9.py` | the smallest complete example |
| Short course, floodlit | `lafortune-par3.py` | `lights` |

[tools/courses/README.md](../tools/courses/README.md) is the reference for every key. Search it; do not read it through.

## 2. Find the data

Four things, in this order. The first decides whether the course can be built at all.

**Elevation**, bare earth, 1 m if possible and 2 m at worst, newer than the last rebuilding of the course.

| Where | Source |
| --- | --- |
| United States | USGS 3DEP, 1 m elevation (`dem`) and lidar clouds (`ept`). Built in. Find names in `StagedProducts/Elevation/1m/Projects` on `prd-tnm.s3.amazonaws.com` |
| US coasts | NOAA coastal lidar, `noaa-nos-coastal-lidar-pds.s3.amazonaws.com`, often newer than USGS |
| Texas | `tnris-data-warehouse.s3.us-east-1.amazonaws.com` |
| Scotland | `srsp-open-data.s3.eu-west-2.amazonaws.com`, see `st-andrews.py` |
| Northern Ireland | NI 3D Coastal Survey 2021 on ArcGIS tiles, and OpenDataNI lidar, see `royal_county_down_survey.py` |
| England, Wales, rest of Europe | the national open lidar service (Environment Agency, DataMapWales, IGN, AHN and so on) with your own `dem`, as `sunningdale-old.py` does |
| Japan | `virtual-shizuoka` and other prefectures, see `kawana-fuji-dem.ts` and its config |
| Anywhere, for the horizon only | Terrain Tiles on AWS. Built in, too coarse to play on |

**Outlines** of greens, tees, fairways and bunkers come from OpenStreetMap through Overture. The fetch does this by itself. Often a hole number, a few bunkers, forward tees or the whole practice ground are missing: trace those from the photograph.

**An aerial photograph**, for tracing and for telling turf from sand: NAIP at `imagery.nationalmap.gov`, or `tools/fetch_aerial.py` for the USGS topographic sheets; elsewhere the national survey's. Sentinel-2 (`sentinel`) shows only what is watered, at 10 m.

**The club's scorecard**, for pars, stroke indices and yardages from every tee, and **photographs from the ground** (the club, GolfPass, golf.com, golfclubatlas.com). Look at these; never put them in the game or copy a drawing of the course.

Check each licence before you build on it. Allowed: public domain, CC0, CC BY, OGL, ODbL, all with credit. Not allowed: Google, Bing or Esri imagery, anything marked non-commercial or without a licence.

## 3. Write the config

`COURSE` and `HOLES`, as the reference describes. What most often goes wrong:

- **Match holes to the card by length.** Print every tee-to-green distance, compare with the card, and the order falls out. Most should agree within 10 yards and all within 20. A larger gap is a wrong tee, a moved green or a missing corner in `line`.
- `exact=True` tees must lie **inside** their mapped pads. Check all of them in one script.
- `extent` must reach the far end of the driving range. `cell` 1 to 1.25 for a full course; data under 6 MB in all, as phones download it.
- Give the course a fair number of stars with `look.stars`, 1 to 5. A muni with bare patches is a 2 or a 3; only leave it out for the very best kept.
- `look.region` `links` and `dunes` also make fairways run fast. Use them only for real links or dunes, and say so in the pull request, because the owner decides that.
- Species must exist in the `treeSets` you name: `trees` (pine-a, pine-b, elm-a, elm-b, cottonwood), `trees-cypress` (cypress-a, b, c, monterey-a, b), `trees-georgia` (loblolly-a, b, c, magnolia, hardwood-a, b, live-oak, dogwood, azaleas). The rest are in `src/course/treeSpecs.ts`.
- `paths` must be complete, with public roads marked `kind='road'`. The game trims trees back from cart paths by itself, but only from paths it knows.

If your data needs its own reader, put it in `tools/courses/<id_with_underscores>_survey.py`.

## 4. Fetch it

```sh
python3 tools/fetch_course.py <id> > /tmp/fetch.log; tail -8 /tmp/fetch.log   # a minute; prints each hole beside its card
python3 tools/roads.py <id>                                                   # after EVERY fetch, which drops the roads' traffic
MENU_COURSES=<id> npm run assets:menu                                         # seconds; the game cannot open the course without it
```

Downloads stay in `/tmp/course-cache/<id>`. After changing how the ground is made, delete `dem-*.npy` there, or the old ground comes back. Never edit the files in `public/assets` by hand: the next fetch undoes it.

Traps that cost earlier courses hours:

- A lake with islands must be cut into pieces that overlap by 10 m or more, or brown lines show in the water. Then turn `look.reeds` off: each piece plants reeds over its whole box, which cost one course 250 draw calls. `walled` water also needs `createBulkheads(course)` in the scenery. See `lost-marsh.ts`.
- The map can sit up to 5 m off the ground. A tee on the slope beside its pad shows it. `settle`, `level_tees` and `tee_slide` put it right.
- If the map is older than a restoration, trace from the newest elevation: bunkers, ditches and new tees show clearly in the slope.
- A topographic sheet dated this year can carry a photograph from before a restoration. Compare its bunkers with the hollows in the survey.
- Two courses on one property are not told apart on the map. Chain the holes: each tee stands beside the green before it, at the card's distance from its own.
- Lidar finds "trees" in power lines, over water and in birds; photographs show shadows as trees.
- Grandstands from a tournament are often mapped as buildings (`strict=True`).
- Where a survey ends at the course's edge, do not carry its last heights outward: a hill beside the course turns flat, and houses mapped on it stand as towers. Pass over into Terrain Tiles, as `royal_portrush_survey.py` does.
- Pieces of one pond must overlap (`level_ponds`), and a course holds at most 127.
- `look.shore` and tall grass share a slot in the ground's shader: a course gets one or the other. With both a sea and tall grass, leave `shore` out and draw the cliffs as a mesh of their own.
- Feature numbers such as `tees:71` belong to one course. When a course borrows holes from several, always check the course as well.
- Leave steep greens alone unless you know that the survey is wrong.
- Tile services often have different deepest zoom levels for elevation and for photographs. An empty result usually means one level too deep.
- A list of `[x, z]` points cannot say that an outline has a hole in it. A ring of rock round an island fills the whole island: cut such shapes into pieces first (`whole` in `tools/courses/fantasy_links_survey.py`).
- Lidar is level where it found water. A mapped coast often leaves coves out, and they then look like flat wet beaches; take the sea from where the survey is level too.

## 5. The practice ground

Every course has a driving range, a putting green and a chipping green, modelled on the real ones, and all three must be reachable on foot. If the club really lacks one, the tests have a list for it (`GROUNDS` in `test/every-course.ts`); if you had to place one yourself, say so in the notes.

## 6. What makes it this course and no other

This is where a good course and a great one part. **List at least one thing for every hole** that somebody who has played there would know it by, and more where the hole has more: a bunker, a bridge, a wall, a lone tree, a hill that hides the green, the way the ground tilts. Add what belongs to the whole course, such as the clubhouse, the hills behind and the plants in the rough. Find a photograph of each, build those before anything else, and keep the list in the course's notes: the table in `tools/courses/tobacco-road.md` is an example.

- Put them in `src/courses/<id>.ts`, exporting `build(course)`. `src/courses/kit.ts` makes walls, roofs and windows; `src/courses/plan.ts` raises a building from its plan. `src/courses/royal-county-down.ts` and `oakmont-clubhouse.ts` are good examples.
- **Measure buildings** from lidar and the photograph above, and take doors, windows and colours from photographs on the ground.
- Give anything solid a `hidden` building in the config, so that balls and people meet it.
- Repeated things are one `InstancedMesh`, split into tiles of 150 to 260 m so that what is out of view costs nothing.
- Hills painted on the horizon: set `group.userData.painted` to the distance in metres where they start, or the haze turns them grey. A material with `fog: false` needs `userData.far = true`.
- Stones, clumps of grass and other small things that stand all over the course go into a `Scatter` (`src/render/scatter.ts`), with plainer shapes for further off. Put into an `InstancedMesh`, every copy is drawn in full at any distance.
- Only `.json` files that are courses may lie directly in `src/courses/`; put other data in a folder below it, such as `src/courses/planting/`.
- Lean low plants with the slope they stand on, or they look like stepping stones.
- A creek that runs through a pipe under a road or path must not be cut through it. Leave the ground there as surveyed, or traffic drops into the bed (`PIPES` in `shadow_creek_survey.py`).
- A tee can match the card's yards and still belong to no hole. Look from it: if a wood stands in front, match it again.
- The same course by day and by night is two thin configs over one shared file, as `shadow-creek.py` and `shadow-creek-night.py`.
- The game draws with WebGPU by default and falls back to WebGL. The tour uses WebGL, which is quicker without a graphics card; the menu pictures use WebGPU, so look at those with the same care.
- No test compiles the WebGPU shaders. A mistake in one passes every test, and the game quietly falls back to WebGL. After touching a shader, run `tools/menu-pictures.mjs` on one course: it stops if the picture was not drawn with WebGPU.
- A new material with its own shader needs a second version for WebGPU. Avoid it: a plain material with vertex colours and a texture the game already has does nearly everything.

No club logos or crests, no names of living players, nothing about people who live beside the course.

## 7. Join the lists

`node tools/course-check.mjs <id>` names each one still missing. Copy the line of a similar course and change it.

| File | What to add |
| --- | --- |
| `tools/roads.py` | projection and origin in `FRAMES`; also `LEFT` where people drive on the left |
| `src/course/weather.ts` | its town in `PLACES`. New climate: a line in `tools/climate.py` too, run it, and keep only your own block of `climate.json` |
| `src/course/bars.ts` | where its clubhouse serves, and a menu that fits the place |
| `src/tour/events.ts` | an invented tournament, never a real one's name |
| `src/menu/places.ts` | its region in `WORLD`, only where no course is near yet |
| `src/course/walking.ts`, `test/walking.test.ts` | only if carts are not allowed there |
| `test/cards.ts` | the scorecard, typed from the card and not from the config, so that one checks the other |
| `test/every-course.ts` | `LINKS`, `GROUNDS`, `SHORT_RANGE` or `CLEAR`, only if it is that kind |
| `tools/menu-pictures.mjs` | in `SHOTS`: the hole the golfer tees off on, the green to show, and the view |
| `README.md` | a few lines under "What is measured and what is inferred", and its name in the tournament table |
| `tools/courses/<id>.md` | sources with links and licences, how holes were matched, and **every guess** |

Write a test of your own (`test/courses/<id>.ts`) only for something true of this course alone. The general ones already cover the rest.

## 8. Look at it

```sh
npm run build && npx vite preview --port 4173 &
node tools/course-tour.mjs <playwright module> /tmp/tour <id> tees          # one sheet with the view from every tee
node tools/course-tour.mjs <playwright module> /tmp/tour <id> approaches    # then greens, then above
```

A sheet takes one to three minutes without a graphics card. Run one at a time: two at once take longer than one after the other. Do not rebuild while one runs. `TOUR_VIEWS` takes pictures from any spot, to set beside a photograph taken there.

Look for, on **every** hole: can you see where to hit; does the ground roll as in the photographs; does anything float, sink or stand on a tee; are the colours of grass, sand and rough right under this sky; are the hills behind it in the right place.

The tool prints how heavy the picture is. Most courses stay under 2 million triangles and 220 calls at medium; stay under 3 million, or phones struggle.

**Then play it** (`npm run dev`, `?course=<id>`): three holes, the range, both greens, and a walk or a drive from the last green to the clubhouse.

Menu pictures, last of all (5 to 10 minutes without a graphics card):

```sh
MENU_SCALE=2 node tools/menu-pictures.mjs <playwright module> /tmp/menu <id>
python3 tools/menu-pictures.py /tmp/menu
```

If your machine cannot draw them, say so in the pull request and leave them out; the owner's agent will take them.

## 9. Send it

1. Fork the repository on GitHub, push your branch to the fork, and open a pull request against `main`. You need no access to this repository.
2. `node tools/course-check.mjs <id>` must say that nothing is missing and that both checks pass. Then run `npm test` once.
3. `node tools/course-check.mjs --review main` shows what the reviewer will see. Under "ANYTHING ELSE" there should be nothing. If your course truly needs a change to the engine, open a separate pull request for that first.
4. Fill in the form the pull request opens with, and attach the sheets of tees and greens as pictures.

One course a pull request. Changes to rendering, physics, menus or packages in a course's pull request get it sent back.

## The bar

A course is ready when all of these are true:

- Somebody who has played there would name the hole from its tee picture.
- Every hole is within 20 yards of the card from every tee, with the right par and index.
- Greens, bunkers and ground come from a survey, not from the imagination.
- Every hole has the feature you listed for it in step 6, and each looks like its photograph.
- The practice ground works, the bar serves, the roads have traffic, and nobody walks through a wall.
- The notes list every guess.

## Spending less

For agents, and for whoever pays for them.

- `AGENTS.md` names the files never to open: some are 12 MB on one line.
- Settle data and licences first. Most wasted work was building on a survey that turned out to be older than the course.
- Make pictures of the whole course on one sheet, rather than one picture a hole. Look at a sheet once, write down everything wrong, fix it all, then draw again.
- Run only your course's tests until the end, and the whole suite once.
- Send long output to a file and read its last lines.
- Use a cheaper model for typing in cards, lists and notes, and a stronger one for tracing, landmarks and judging pictures.
