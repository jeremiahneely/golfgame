# Oakmont

Henry Fownes laid out Oakmont above the Allegheny River in 1903, and it has held more U.S. Opens than any other course. Gil Hanse and Jim Wagner restored it in 2023.
The build shows it as it was for the U.S. Open of 2025: almost no trees, bigger greens, the Church Pews and the Piano Keys, ditches, and the turnpike through the middle.

## Sources

- **Ground:** the USGS survey of seventeen Pennsylvania counties of 2024 at 1 m (public domain), flown after the restoration. The range was a building site that year, so the ground under it is from the 2019 survey.
- **Bunkers, pews, ditches and new tees:** `oakmont_survey.py` traces them from the hollows and ridges of that same survey, because the map and the aerial photograph still show the course as it was before 2023. It writes
  `oakmont-map.json`: 164 pits of sand and 22 islands of grass, thirteen of them the Church Pews and eight the Piano Keys.
- **Trees and roofs:** the lidar cloud of western Pennsylvania of 2019, also USGS.
- **Fescue:** the USDA's NAIP photograph of 2022 (public domain) and the edge of the mown rough in OpenStreetMap.
- **Greens, fairways, paths, buildings:** OpenStreetMap contributors through Overture Maps. The greens are let out by about 15%, as the restoration did, and never into sand.
- **Card:** the club's four sets of tees, par 71. From the Championship tees every hole measures within 9 yards of its card.
- **Weather and wind:** Allegheny County Airport, April to November (`tools/climate.py`).
- **Look:** photographs of the course in 2025 at golfpass.com, compared by eye and not used in the game.

## The clubhouse

By Edward Stotz, 1904. `src/courses/oakmont-clubhouse.ts` takes the plan and the height of every ridge, eave, dormer and chimney from the lidar and the aerial photograph. The front follows a photograph from the course by Lee Paxton
(Wikimedia Commons, OakmontCountryClub.jpg, 2009) and one of 2025 at golf.com, taken square to it: green boards, white and green half-timbered gables, the windows of each floor, the dormers, the long glazed veranda, the pediment over the door, and the white south wing.
A second photograph at golf.com (2025, from beyond the 9th green) shows the north side: the terrace room under its awning, the dining room's four great windows, two rows of dormers, the great chimney, the pro shop with its porch, and the starter's
hut. Its camera was worked out from the flagpole and the chimneys, to within 5 pixels in 1,400, and places along the walls were read off through it. Neither photograph is used in the game.
The green awnings are in the aerial photograph of 2022 and not in the older one. The flagpole's height is measured from its shadow.

## What is worked out or guessed

- No photograph found shows the entrance side of the clubhouse, the south side of its bedroom wing or the court. Their roofs are measured; their walls and windows repeat the front. So do the sides of the pro shop toward the car park.
- The two lodges by the 18th green stand on their true plans, with walls in the clubhouse's style; the photograph shows one corner of one. The northern lodge was rebuilt after the lidar was flown, so its heights copy its neighbour's.
- The White markers of the 4th stand 16 yards long and the Blue of the 11th 13 yards short: which pad those lengths mean is not on the map.
- The rain shelters have the size and height of the real ones, and a guessed design. So have the girders and piers of the bridges.
- Whether the bridge hut sells food, both menus and the tournament are made up.
- Tree kinds follow the shape of each crown: mostly oaks and maples, with a few white pines and spruces.

## What to look for

- The Church Pews between the 3rd and 4th fairways, and the Piano Keys between the 15th and 18th.
- The 8th, a par 3 of 293 yards past the Sahara bunker.
- The greens of the 1st, 10th and 12th, which fall away from the player.
- Traffic on the Pennsylvania Turnpike, from either footbridge or from the road itself: it can be walked and driven on. Its line, lanes and walls are in `OURS` in `tools/roads.py`.
