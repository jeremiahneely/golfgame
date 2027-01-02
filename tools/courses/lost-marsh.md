# Lost Marsh Golf Course, Hammond, Indiana

Par 72, 6,803 yards on the card from the Tournament tees, 6,679 as it stands on the ground. Charles Howard, opened 2003, on a hill of steelworks slag and along the shore of George Lake. Chicago stands on the horizon.

Build: `python3 tools/fetch_course.py lost-marsh`, then `python3 tools/roads.py lost-marsh`. Config: `lost-marsh.py`. Everything read from the survey: `lost_marsh_survey.py`. Scenery: `src/courses/lost-marsh.ts`.

## Sources
- Ground: USGS 1 m DEM `IN_Indiana_Statewide_LiDAR_2017_B17`, tile `x45y462`. Public domain. Trees, reeds, tee islands and the plans and heights of buildings: USGS lidar `IN_Statewide_Opt2_B1_2017`. Public domain.
- Photograph: USDA NAIP, 60 cm. Public domain. Read for colours, bunkers, the par-3 course and the fishing pier.
- Outlines, lake, paths, buildings and roads: Overture Maps, from OpenStreetMap. ODbL.
- Card, tee names and course map: the club's website, lostmarshgolf.com. The map settles which hole is which.
- Weather: NOAA, Gary and Chicago Midway.
- Looked at only: 37 photographs on the club's website, three of them from a drone, and nine by visitors on GolfPass.

## What each hole is known for
| Hole | Built |
| --- | --- |
| 1 | The high tee on the slag hill; a green on a timber-walled peninsula with four white bunkers; the white rail beside the path |
| 2 | The island of tees and its boardwalks; the whole shot over water |
| 3 | The island fairway, a carry on and a carry off; the long timber bridge |
| 4 | Three carries over water, beside a causeway of trees |
| 5 | The green on a knob that is nearly an island |
| 6 | The fishing pier and the marsh |
| 7 | The bend through woods and mounds |
| 8 | The corridor through the woods, from a back tee in a clearing |
| 9 | The long way uphill to the clubhouse |
| 10 | The tee on the ridge, the lake on the left behind a beach of white slag, two bunkers across the front |
| 11 | The walled island tee and its bridge; over the lake to a green in the trees with a bunker on each side |
| 12 | The avenue of trees |
| 13 | The hollow before the green |
| 14 | The sweep round the wetland |
| 15 | The pond beside the green, the tank farm behind |
| 16 | The drive over a stone-edged pond |
| 17 | The carry over a wooded ravine |
| 18 | The climb to the clubhouse |

From nearly everywhere: the bell tower of Whiting, the oil tanks, the steel pylons along 129th Street, the refinery, Chicago.

## Guesses
- **The clubhouse.** Plan and heights are from the lidar; brick, panels, eaves, chimney, balconies and terrace from the club's photographs. Windows are spaced by eye and the inside is invented.
- **Tees.** The 7th's back tee is 464 yards, the card says 497, and the 16th's 335 against 404: there is no tee that far back on the ground or in the photograph. Every other back tee is within 6 yards. Three forward tees are out by 10 to 20 yards (6 Player, 10 and 14 Regular). The 14th's forward tee is a pad laid by hand. So is the 8th's back tee, in a clearing in the woods that the photograph shows at the card's distance.
- **Timber walls.** Where they stand is from the photographs of holes 1 to 5 and carried on round every lawn in the lake. Their height follows the survey's lawn edge.
- **The tee islands** of the 2nd and 11th are missing from the DEM, which flattens the lake. Their height (1.2 m and 0.9 m) is from the lidar points.
- **Golden grass** on the ridges: where it grows follows the shape of the ridges, its height the photographs.
- **Tee posts** are seen in photographs of the 1st only. The white rail is traced from one photograph.
- **Far things.** Refinery stacks and the towers of Chicago are placed by eye; tank colours are from the air. Swans are invented.
- **The par-3 course** next door is scenery: its eight greens are traced by eye from the air and cannot be played.
- Which green is for chipping, tree kinds, the green speed, the grill's menu and the tournament are guesses or invented.

## Traps
- George Lake is one lake with islands, so it is cut into plain pieces that overlap. An overlap under 10 m leaves a brown line in the water, because the bed rises toward the edge of each piece.
- `look.reeds` is off. The game plants reeds pond by pond, and two dozen overlapping pieces planted each spot several times: 250 draw calls. `rushes()` in the scenery plants them once.
- `walled` water is only marked in the data. The scenery must call `createBulkheads`, or no wall appears. Around islands its boards face the bank and look black, which `walls()` turns round.
- The 18th's green is mapped as a tee.
- The 8th and 11th are par threes that start from nearly the same place, and their lengths fit either way round. Only the club's map and its green diagrams tell them apart.
- The photographs show a tall radio mast by the clubhouse. The lidar of 2017 finds none, so it is left out.
- Carts cannot cross to the 11th's island. Its markers keep to the shore's side so that the drinks cart can come within reach.
