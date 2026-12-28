# Greatest Hits: Parkland

Eighteen famous inland holes set side by side on an island in the North Atlantic that does not exist. Each hole keeps its real outline, direction of play and,
where a survey is open to use, its measured ground. Everything between the holes is made up. Par 72, 7,384 yards from the Championship tees.

| # | Hole | Ground | Outlines and trees |
| ---: | --- | --- | --- |
| 1 | Royal Melbourne West, 6th | **shaped from photographs** on Geoscience Australia's 5 m survey | OpenStreetMap; trees placed by eye |
| 2 | Pinehurst No. 2, 2nd | North Carolina's lidar, 2015 | the game's own Pinehurst |
| 3 | Banff Springs, 4th (Devil's Cauldron) | **shaped from photographs** on Mapterhorn's terrain, which shows nothing smaller than about 20 m there | OpenStreetMap; trees where an aerial photograph shows crowns |
| 4 | Bethpage Black, 4th | USGS lidar, 1 m | the game's own Bethpage |
| 5 | Oakmont, 3rd | USGS lidar, 2024 | the game's own Oakmont, Church Pews and all |
| 6 | Merion East, 18th | USGS lidar, 1 m | OpenStreetMap; trees from the lidar cloud |
| 7, 8 | Riviera, 6th and 10th | USGS lidar, 1 m | OpenStreetMap; trees from the lidar cloud |
| 9 | Pine Valley, 7th | USGS lidar, 1 m | OpenStreetMap; trees from the lidar cloud |
| 10 | Kawana Fuji, 11th | Virtual Shizuoka lidar | the game's own Kawana |
| 11 to 13 | Augusta National, 11th to 13th | USGS lidar, as one piece | the game's own Augusta |
| 14 | Sunningdale Old, 10th | Environment Agency lidar | the game's own Sunningdale |
| 15 | Crans-sur-Sierre, 7th | swissALTI3D | the game's own Crans |
| 16 | TPC Sawgrass, 17th | USGS lidar | the game's own Sawgrass |
| 17 | Valderrama, 18th | Spain's national lidar, by way of Mapterhorn | OpenStreetMap; trees where an aerial photograph shows crowns |
| 18 | Winged Foot West, 18th | USGS lidar, 1 m | OpenStreetMap; trees from the lidar cloud |

## Sources and licences

- **USGS 3DEP** elevation and lidar clouds: public domain. **North Carolina Emergency Management** lidar: free to use, with credit.
- **Virtual Shizuoka**: CC BY 4.0. **swisstopo** swissALTI3D: open data, with credit. **Environment Agency**: Open Government Licence v3.0.
- **Geoscience Australia** 5 m elevation: CC BY 4.0. **[Mapterhorn](https://mapterhorn.com)** tiles: for Valderrama, Spain's MDT02,
  CC-BY 4.0 scne.es; for Banff, Natural Resources Canada, Open Government Licence - Canada. Its [list of sources](https://mapterhorn.com/attribution) names no other for either place at that detail.
- **OpenStreetMap** contributors, ODbL: greens, bunkers, tees, fairways, water, and the plan of Winged Foot's clubhouse.
- **Climate**: NOAA's station at Santa Maria in the Azores, the nearest one with weather like the place would have.
- **Aerial and other photographs** were looked at, to see where trees stand and what things look like. None is in the game.
- The lengths in `test/cards.ts` are the clubs' and championships' own. Every hole is within 17 yards of them from the back, but for the 10th (598 against 619) and the 15th (322 against 347).

## What is made up

- **The island:** its coast, cliffs, hills and woods, the mountain behind the 3rd (`mountain` in the landmarks file, with Mount Rundle in mind), the creek above and below Augusta's holes, the car park and
  its private drive. There is no public road.
- **How the holes lie:** each was moved, turned and lifted or lowered as a whole to meet its neighbours. None was stretched, mirrored or tilted. Where two surveys
  met in a wall, `eased` lets the ground slump, away from tees, fairways, greens and bunkers. Banks beside ponds are eased in the same way.
- **The 1st and 3rd:** the lie of the land is measured only coarsely. The shape of the greens, the depth and lips of the bunkers, the ridge at Melbourne's corner and the bowl round Banff's
  green are read from photographs (`sculpt`). They are estimates, not survey.
- **Riviera's 10th fairway** was not on the map and is traced by eye from an aerial photograph.
- **The small bunker in Riviera's 6th green** has its floor raised by 0.3 m, because the game deepens every bunker. It still plays hard, as it should: `HARD` in `test/every-course.ts` lets it.
- **Wiregrass and scrub** in the sand of the 2nd and 9th: where each tuft stands is invented. So is the long grass on the cliffs.
- **Winged Foot's back tee** on the 18th is played out of a grove. The trees stand where the lidar found them and are as tall; their bare trunks and high, thin crowns follow a photograph taken from the tee, and no crown crosses the line of play (`GROVES`).
- **Valderrama's cork oaks** on the 17th stand where the aerial photograph shows crowns (`canopy`), told from shaded grass by their colour and from the shadow beside a wood by the way that shadows fall. None reaches past the edge of its wood. Their exact spots within the wood and their heights, about 9 to 14 m, are guesses. Beside the tee shot they have short trunks on the left and leaves down to the ground on the right, as in a picture from the tee (`SKIRTED`); from the start of the fairway on, their crowns start a third of the way up (`live-oak-limbed`), as in photographs of the course. The lone oak left of the back tee stands 10 m further on than in life, clear of the game's cart path.
- **Kinds of tree** come from the height and width of each crown and from photographs. The game has no eucalyptus; Riviera's are drawn as oaks and cypresses.
- **Tees:** the back ones are the staged ones. Members and Forward stand on the holes' real tee pads, but which pad is chosen here. So are the order of difficulty, the pins and the green speed.
- **The clubhouse** (`src/courses/fantasy-parkland.ts`): Winged Foot's, on its mapped plan, with roofs as high as the lidar found them. Stone, windows, chimneys and the striped awning follow
  photographs; the terrace, the barn doors and the porch are guesses.
- **Landmarks:** Hogan's and Nelson's bridges, Kawana's lighthouse, Sunningdale's halfway hut, Sawgrass's timber walls and Merion's plaque stand where they stand at home. Their heights are estimates.
- **The practice ground** borrows Augusta's shape. The menus, the hut's food, the tournament and the caddie's notes are invented.
- No club had a part in this, and none endorses it.

## Building it again

The holes and their places were staged on another branch. Two folders are needed besides the repository:

```sh
mkdir -p /tmp/staging && git archive origin/staging/fantasy-composite-surveys tools/courses/fantasy-staging | tar x -C /tmp/staging
mkdir -p /tmp/work/z && unzip /tmp/staging/tools/courses/fantasy-staging/hole-aerials.zip -d /tmp/work/z   # only to see where trees stand
python3 tools/fetch_course.py fantasy-parkland
```

- `fantasy_parkland_survey.py` makes the ground, `fantasy_parkland_woods.py` the trees and `fantasy_parkland_paths.py` the paths. Their work is kept in `/tmp/course-cache/fantasy-parkland-ground`:
  delete `ground.npy` there, and `/tmp/course-cache/fantasy-parkland/dem-*.npy`, after changing the ground, and `paths.pkl` after changing tees, buildings or paths.
- The trees, bunkers and tees of the game's own courses are read from `public/assets`. After one of those is fetched again, fetch this one too.
- Ids like `tees:71` are numbers in one course's list and mean something else in another's.
- `look.shore` is left out although there is a sea: the ground's shader has either shore or tall grass. The cliffs are a mesh of their own.

## What to look for

- The Devil's Cauldron under its mountain, and the boulder in the water before the green.
- Amen Corner whole, with both bridges.
- The grass rows of the Church Pews, and the bunker in the middle of a green two holes later.
- The sea beyond the 1st and 10th greens, and the lighthouse on its cliff.
- The plaque in the 6th fairway.
- The clubhouse and its awning, all the way up the 18th.
