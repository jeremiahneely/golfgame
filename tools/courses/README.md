# Course files: the reference

New here? Start with [docs/adding-a-course.md](../../docs/adding-a-course.md), which has the whole way from finding data to the pull request. This page explains every key, and is for searching.

1. Write `tools/courses/<id>.py` with a `COURSE` dictionary, including its practice ground, and a `HOLES` list. `dam9.py` is the smallest complete example.
2. Run `python tools/fetch_course.py <id>`. Downloads are kept in `/tmp/course-cache/<id>`; delete a file there to fetch it again.
3. It writes `public/assets/<id>.json`, `public/assets/<id>.b64.txt` and `src/courses/<id>.json`. The picker finds the last one by itself.
4. Run `npm run assets:menu` and take the menu pictures (see Menus in the main README).
5. Play it at `?course=<id>`, try every part of its practice ground, and run `COURSE=<id> npm test`.

Only the chosen course is downloaded by a player. A course should stay under about 6 MB in all; use a larger `cell` or a tighter `extent` if it does not.

## The frame

Everything is in metres. `origin` is the zero point and -z runs toward `toward`, so a point is (x to the right, z behind).
With `lonlat=True` every point in the config is (longitude, latitude) instead; `origin`, `toward` and `extent` never change meaning.
Heights are metres above the ground at `toward`.

## COURSE

| Key | Meaning |
| --- | --- |
| `name`, `place`, `blurb`, `order` | Shown in the picker, sorted by `order` |
| `opening` | Number of the hole behind the opening screen |
| `epsg` | A local projection in metres, such as UTM 13N, 26913 |
| `origin`, `toward` | Easting and northing of the frame's zero and of a point straight ahead |
| `extent` | Detailed ground: x min, x max, z min, z max. Beyond it is a coarse horizon |
| `cell` | Metres between ground samples, 1 unless given |
| `dem` | USGS elevation files (path under `StagedProducts/Elevation`, without `.tif`) or any raster path. Or define `dem(W, S, E, N)` in the config, returning rows from the north at 1 m |
| `ept` | USGS lidar clouds, for trees and roof heights |
| `sentinel` | Sentinel-2 tile, such as `13/S/CU`: finds where the ground is watered |
| `aerial` | USGS US Topo map name, such as `NM_Alameda_20230714`: its photograph sharpens the turf edge. Leave out both on a course that is green everywhere |
| `roof_tint` | False to leave roofs to the region's colours, not the photograph's |
| `lonlat` | True when points are in degrees |
| `add`, `drop` | Corrections to the map, by kind: `green`, `fairway`, `bunker`, `tee`, `water`, `wash`, `straw`, `waste`, `turf`, `beach` (sand by the sea) and `sea` (ocean, a penalty area that leaves the ground as surveyed). `add` takes outlines; `drop` takes a point inside the feature, and also knows `building` and `path` |
| `practice` | Required: the driving range, putting green and chipping area, below |
| `water_classes` | Mapped water to fill besides golf hazards, such as `('river', 'lake')`. A creek works best as a chain of up to about 60 short ponds, each level |
| `bounds` | Out-of-bounds edge, when the mapped property is wrong |
| `grounds` | Outlines added to the mapped property, such as round a clubhouse that stands just outside it |
| `path_kind` | What mapped walking paths are made of, `cart` (concrete) unless given; `dirt` for sandy tracks |
| `outside` | Outlines cut out of the bounds, such as houses inside the property |
| `paths_in` | True to widen the bounds round cart paths that leave the property, such as at a road crossing. Carts can't cross the edge |
| `paths`, `buildings`, `decks`, `trees` | More of each, in the shapes below |
| `mapped` | `False` leaves out every golf, water and path outline of the map services, where all of it was traced by hand |
| `detail` | Buildings farther than this many metres from the property are drawn as plain town houses, which cost far less. Left out, all within the surveyed ground are drawn in full |
| `homes`, `fences`, `pools`, `paving`, `sleepers` | A residential course: houses built up from roof blocks fitted to the survey, garden fences (below 1.55 m they are open rails, above it boards), swimming pools, concrete, and walls of railway sleepers at the water. The shapes are in `src/course/data.ts`; `bailey-ranch.py` has them all |
| `walled` | Outlines of water with upright timber for banks; drawn by `src/render/bulkhead.ts`. `tpc-sawgrass.py` finds them in its survey |
| `level_ponds` | True where water is mapped or added in pieces that meet, so they share one level |
| `floor` | Lowest height above the sea's datum on the coarse horizon, for elevation tiles that hold the sea bed |
| `clear_paths` | True to plant no trunk on a cart path. Not needed to keep the view open: `src/course/clearance.ts` does that for every course when it loads, by lifting low crowns over a cart path, cutting desert and dune growth beside it down to brush, and stepping trunks off the pavement. It needs `paths` to be complete, with real roads marked `road` |
| `stadium` | Stands round one hole, such as the 16th at TPC Scottsdale: the hole, its middle, and each stand as a line of points with its depth, levels and suites. `src/course/coliseum.ts` makes them solid and fills the seats |
| `join_water` | Closes gaps up to this many metres in mapped water, for a stream drawn in pieces between its bridges |
| `sea` | Height of the sea above the survey's datum, in metres. Draws it to the horizon. With `look.shore`, a rocky ocean coast, as at Pebble Beach (`pebble_beach_survey.py`) |
| `rings` | Number of rings in the coarse horizon; more where a coast or a town is near |
| `strict` | True to drop mapped buildings that the survey did not find standing |
| `paint` | `{(x, z): dict(...)}`: overrides keys of the mapped building there, or `dict(drop=True)` to remove it |
| `lots` | True to lay asphalt on mapped car parks |
| `shrubs` | Desert brush, each `(x, z, radius)`, drawn by `src/render/scrub.ts`. Only for looks |
| `clear` | `{hole: metres}`: keeps tree crowns that far off the opening drive |
| `min_tree` | Shortest tree planted, 2.5 m unless given |
| `lone_echoes` | Metres within which an echo above 2 m needs five others to count, for surveys full of strays. Off unless given |
| `felled` | Spots, as (x, z), of trees to leave out because they hang over a tee or stand square in front of one |
| `max_tree` | Tallest tree believed, 32 m unless given. Higher returns are birds and noise |
| `teeNames` | Names of the tee sets, longest first. Any number; every hole needs that many tees |
| `species`, `treeSets` | Which trees grow here, below |
| `look` | `checks` (a flag checkered in white), `region` (`desert`, `woods`, `prairie`, `links`, or `dunes`, a links on American coastal dunes; `links` and `dunes` both give fairways links roll), `surf` (two points on the water's edge of an open beach, sea on the left, for rows of breakers), `revetted` (true for bunkers walled in stacked turf), `sand` (#rrggbb), `native`, `reeds`, `birds` (false turns each off), `plants` (`sonoran` for Sonoran desert brush and prickly pear, `wiregrass` for the clumps, tan sand and pine cones of the Carolina sandhills), `flag` and `stick` (#rrggbb), `flags` (three colours, for a front, middle and back pin), `softEdge` (true where fairway fades gradually into rough), `stillWater` (dark, hardly rippled), `bareEdge` (true where the land just past `extent` is dry), `season` (`autumn` turns part of the cottonwoods and other broadleaf trees gold, in early October), `balloons` (true during the Balloon Fiesta: a clear mid-morning sky and hot air balloons, placed by the course's own latitude and longitude), `farTrees` (species for trees beyond the ground), `fescue` (golden fescue rough, with woods, shore and town to the horizon), `forest` (woods to the horizon, with leaves and bare ground in the names of lies; `'pine'` keeps the pine straw name), `pinon` (brown soil, hills thick with juniper, forest up the mountains) |
| `look.lawns`, `soft` | For a links that holds some ordinary turf: areas, as rings, that are mown in stripes and roll like parkland, and areas whose bunkers have sloping banks though `revetted` is on |
| `lights` | Floodlight poles, each `(x, z, height, aim_x, aim_z)`. Drawn and solid on any course; they shine when `look.night` is true, and ground they miss is nearly black. The lighting is one picture worked out at load (`src/course/lamps.ts`), so their number costs no frame time |
| `mini` | A mini golf course, below |
| `stimp` | Green speed on an ordinary day, 10 unless given |
| `credits` | Replaces the credit line when the sources differ |

### The practice ground

Every course has one, modelled on the real one. Look for it near the clubhouse on the map and the aerial photograph, make `extent` reach the far end of the range, and trace into `add` whatever the map leaves out: the range tee (`tee`), its mown landing area (`fairway`), and the putting and chipping greens (`green`). Then name the parts:

`practice=dict(range=dict(tee=(x, z), toward=(x, z), width=66, flags=[(75, -16), (150, 12)]), putting=[(x, z)], chipping=[(x, z)])`

- `tee` is where balls are hit from, inside a `tee` outline. `toward` is the far end of the range, and `width` is how many metres of tee the row of baskets and bag stands covers.
- `flags` are (yards from the tee, metres right of the middle line). They must lie inside the property and clear of trees. Give `greens=[(x, z), ...]`, a point in each, where the range has real target greens.
- `putting` and `chipping` each list a point inside every green used for it. One green can be in both.
- Leave out only what the real course does not have, and add the course to `PUTTING_ONLY` in `test/practice.test.ts` if all it has is a putting green.

### Turf, desert, straw

Ground is turf where `sentinel` and `aerial` show it green and desert where they show it bare. A config may say it itself instead: `cover(e, n)` gets eastings and northings and returns 1 for turf and 0 for bare ground, as `pinehurst-2.py` does from a colour and infrared photograph.
`add['turf']` outlines replace that answer: inside is turf, outside is desert.
`add['grass']` outlines are turf whatever the pictures show, such as where a bunker has been grassed over since, and change nothing outside them.
`add['waste']` outlines are always desert and `add['straw']` outlines are pine needles. Greens, fairways, tees and bunkers always win over all of these.

### Paths

`dict(line=[(x, z), ...], width=2.4, kind='cart')`. `kind` is `cart` (concrete), `dirt` or `road` (asphalt). A ball at rest on any of them gets a free drop.

### Public roads

Paths with `kind='road'` are only asphalt until they have traffic. Once the course has been fetched:

1. Add its projection and origin to `FRAMES` in `tools/roads.py`, the same as in its config.
2. Run `python3 tools/roads.py <id>`. It takes about half a minute and writes `roads` and `verge` into `public/assets/<id>.json`. A fresh fetch leaves both out, so run it again after one. It skips roads that the course does not draw, and takes out trees that stand in the asphalt.
3. Read what it prints. `OURS` drops roads that are not public or names one that is part of the course (`whole`, no free drop); look up the course's local rules for that. `TWEAK` changes a road's speed or traffic, or trims an end.
4. `COURSE=<id> npx vitest run every-course` checks that nothing collides, floats or blocks the way.

A course with no public road needs none of this.

### Buildings

Mapped buildings near the course arrive with heights measured from the lidar. Add or replace one with
`dict(outline=[...], base=0.0, eaves=6.5, ridge=6.5, roof='flat', kind='clubhouse', wall='#c9ab84', roofColour='#8a6a55', trim='#5d4a3a')`.

- `base` is the height of the ground at the walls in the frame; `eaves` and `ridge` are heights above `base`.
- `roof` is `flat` (a parapet at the eaves) or `hip`. `kind` `shed` has no windows; anything else gets windows and a door.
- Overlapping outlines are fine, so a stepped pueblo-style hotel is several flat blocks of different heights.
- `above=4.5` in place of the three heights gives a flat top that far over the highest ground at the walls. `kind='wall'` is for thin garden walls.
- `hidden=True` keeps it solid without drawing it, for something the course's own scenery draws.
- Resting on a roof is out of bounds; walls bounce balls, golfers and carts.

### Bridges and tunnels

The ground grid holds the **lower** surface: under a road crossing, make sure `dem` gives the level of the cart path, not of the road.
What passes over it is a deck:

`dict(line=[(x, z), (x, z)], width=11, top=[4.2, 4.3], thick=0.8, kind='road', rail=0.9, passage=dict(line=[(x, z), (x, z)], width=4))`

- `top` gives the height of the deck in the frame at each point of `line`, so it can slope. `width` is measured across `line`.
- `kind` is `road`, `grass`, `cart`, `wood` or `stone`. `rail` is the height of a parapet or railing on both sides.
- `passage` makes it a tunnel: earth and masonry fill the space below apart from a way through along `passage['line']`, `passage['width']` across. Leave it out for a bridge that is open underneath.
- Extend each end of `line` until `top` meets the ground, so carts can roll on and off.
- Balls, golfers, carts and the camera all go over and under.

### Trees

`species` is a list of lists of ids from `src/course/treeSpecs.ts`. Each surveyed tree names a list by number (0 broadleaf, 1 evergreen, unless `species(x, z, h, r, solid)` in the config picks one) and one of its species is planted.
The usual lists are `[['elm-a', 'elm-b', 'cottonwood'], ['pine-a', 'pine-b']]`.
A course that adds its own list of `trees`, as Augusta does, can define `species` to return None, and the lidar search plants none.
A tree in `trees` may end with the direction it leans in, in radians from +x toward -z. Such a trunk is taken as surveyed and stays where it is, even beside a path. `prairie-dunes.py` plants the cottonwoods of the 12th and 15th so.
New species: bake them into their own `public/assets/<set>.json` and `.b64.txt`, add their sizes to `treeSpecs.ts` with `set: '<set>'`, and list the sets the course needs in `treeSets`, such as `['trees', 'pines']`.

## A map that sits off the ground

Outlines traced from a poorly placed photograph can miss the survey by several metres, and a tee then lies on the slope beside its pad. Check with the slope under each tee. A config may define `settle(e, n)`, which moves eastings and northings from the map onto the ground: outlines of turf and sand, paths and every point the config gives are passed through it, and buildings, roads and trees are not. `prairie_dunes_survey.py` shows how to measure the shift.
`level_tees=True` slides each tee up to 4 m onto the flattest ground and levels it. `tee_slide` changes that distance; 0 keeps them where mapped.

## Tall grass

A config that defines `plant(turf, built, hard, edge)` and `survey` (with `BOX` and `SHAPE`) has prairie. It gets rasters of the mapped turf, buildings and hard ground, and the outline of the property, and returns the grass height in metres, 0 where it is mown, and a list of thickets as `(x, z, radius)`. `prairie-dunes.py` is the example.
`look=dict(region='prairie')` gives farmland on the horizon and painted houses. `windFrom` is the bearing the wind usually blows from, 245 if left out.

A config for a place without USGS data defines its own readers, as `st-andrews.py` does: `dem(W, S, E, N)`, `around(...)` for the land beyond, and `cloud(W, S, E, N, roofs)` for tree and roof returns.

## Mini golf
`mini=dict(holes=[...], concrete=[...], datum=151)`. `concrete` lists outlines that are joined into one slab, and `datum` is the height that levels are given from, in metres. `little-miami.py` has a `carpet()` helper that measures along the yard instead of the frame. Each hole has:

- `par`, `name` (may be empty), `outline`, `tee` and `cup`. Outlines must lie inside the concrete.
- `level`: heights of the carpet at the tee and at the cup. It slopes evenly between them.
- `rise`: (metres from the tee, extra height) pairs, for ramps and humps.
- `line`: corners the first putt should aim for, when the cup is round a bend.
- `rocks`: each `dict(at, size=[length, width], turn, height)`, with `turn` in degrees counter-clockwise from above.
- `house`: a building with a way through, `kind` `house` or `arch`. `post`: a post to putt round.

`npm test` fails if any hole can't be holed from its tee.

## HOLES

One `dict` a hole, in playing order: `par`, `index` (stroke index), `card` (yardages, longest first), `green` (a point inside it), `tees` (a point inside each, longest first), `line` (the corners between tee and green, `[]` on a par 3) and, if it has one, `name`. The ball is teed in the middle of each tee, or at the very points in `tees` with `exact=True`.
Two holes can share a green: give each a point in its own part of it, and pins stay near that point. `flag` (#rrggbb) colours one hole's flag.
The script prints each hole's length beside the card's; check they agree.

## Landmarks

A bridge with arches, a sign or anything else that belongs to one course goes in `src/courses/<id>.ts`, which exports `build(course): Object3D`. It is only downloaded with that course.
Use `course.height(x, z)` for the ground. Give anything solid a matching `hidden` building or deck in the config.

## Greens older than their course
`grade_greens=True` in `COURSE` runs `tools/grade_greens.py` after the build. Some Bandon lidar was flown before the course was built. Greens there take the heights of a 2014 survey where it reaches them, and only a green that is still raw dune (over 11% on average) is eased. Steep greens that a survey flown after opening confirms, such as those of the Bad Little Nine, are real: leave them.

## Look
`look.night` plays the course after dark under its `lights`.

`look` takes `stars`, how well kept the course looks, from 1 (thin, weedy, bare in places) to 5 (tournament condition, and the value when left out). Halves are fine. It changes only the picture, never how the ball plays; `wornBy` in `src/render/ground.ts` turns it into the shaders' wear.

`look` also takes `tint` (multipliers for the colour of mown and long grass), `leaf` (the same for needles), `heather` (purple drifts in the rough), `gorse` (flowering gorse where the survey found shrubs beside the holes of a wooded course) and `basalt` (black volcanic rock).

`clay` in `look` is the colour of clay that stains bunker sand, as multipliers of the sand's own colour. How much of it each bunker has, from 0 to 1, comes from a function `clay(x, z)` in the config, asked at one point inside each bunker. Steep faces take more of it than the floor. Only `tobacco-road.py` uses it.
