# Greatest Hits: Links

Eighteen real seaside holes on one headland that does not exist. Par 72, 7,151 yards. **The holes are surveyed; everything between them is invented.** Nothing in the game says otherwise, and no club has any part in it.

| Hole | From | Par | Turf |
| --- | --- | --- | --- |
| 1 | Machrihanish 1 | 4 | links |
| 2 | Lahinch 4 | 5 | links |
| 3 | Royal Dornoch 14 | 4 | links |
| 4 | Cape Kidnappers 15 | 5 | links |
| 5 | Royal Troon 8 | 3 | links |
| 6 | Royal County Down 9 | 4 | links |
| 7 | Ballybunion 11 | 4 | links |
| 8, 9 | Pebble Beach 7, 8 | 3, 4 | parkland |
| 10 | Carnoustie 6 | 5 | links |
| 11 | Cabot Cliffs 16 | 3 | links |
| 12 | Cypress Point 16 | 3 | parkland |
| 13 | Carnoustie 18 | 4 | links |
| 14 | Royal Portrush 16 | 3 | links |
| 15 | Turnberry 10 | 5 | links |
| 16 | North Berwick 13 | 4 | links |
| 17 | St Andrews 17 | 4 | links |
| 18 | Pebble Beach 18 | 5 | parkland |

The owner of the game asked that the links holes play on links turf and the others as they do in life. Links turf runs further and shows no stripes; `lawns` marks the rest, which is mown in stripes, slower. Bunkers are walled in stacked turf but for the parkland holes, Royal County Down, Cape Kidnappers and Cabot Cliffs, whose banks slope as in life (`soft`). Cape Kidnappers and Cabot Cliffs count as links because the one already does in this game and the other is fescue on a sea cliff.

## Sources

The input is not in this folder. `fantasy_links_survey.py` reads it from commit `581a37f` of the branch `staging/fantasy-composite-surveys`, folder `tools/courses/fantasy-staging`: routing, outlines and a height grid for each hole. **Keep that branch**, or the course cannot be rebuilt; the finished course does not need it.

| Holes | Ground | Licence |
| --- | --- | --- |
| Machrihanish, Dornoch, Troon, Carnoustie, Turnberry, North Berwick, St Andrews | Scottish Government lidar (national, coastal 2025-26, and phases 2 to 4 with Fugro and SEPA) | OGL v3.0 |
| Lahinch, Ballybunion | Office of Public Works, Ireland, coastal lidar 2021 | CC BY 4.0 |
| Royal County Down, Royal Portrush | DAERA NI 3D Coastal Survey 2021, OSNI lidar 2010 | OGL v3.0 |
| Cape Kidnappers | LINZ and Hawke's Bay Regional Council | CC BY 4.0 |
| Cabot Cliffs | Natural Resources Canada HRDEM | OGL Canada |
| Pebble Beach, Cypress Point | USGS 3DEP | public domain |
| Practice range (Bandon Dunes), Punchbowl (Pacific Dunes) | Oregon DOGAMI and USGS | public domain |

Outlines of greens, fairways, tees, bunkers and water: © OpenStreetMap contributors, ODbL. The holes that come from courses already in the game bring their thickets, long grass and trees from there; their notes say how each was read.

Photographs were looked at, and none is shipped.

## What was changed

- **Every hole is turned and moved, never stretched.** Heights within a hole are the survey's. Whole holes were raised or lowered to share one sea (`LIFT`): Kidnappers comes down 97 m, so its green stands 48 m above the water and not 145; Dornoch goes up 30 m, Troon 14, Royal County Down 5, the others less than 1.5 m.
- **The water** in the coves of Cypress Point, Pebble Beach and Cabot Cliffs is wherever their surveys are level with the sea. Depths are guessed, and tides are not modelled.

## What is guessed

- All ground between the holes, its dunes, the coast there, the island, and the plants on it.
- Yardages are measured on the ground from the mapped tees. They are not any club's card. Stroke indexes are invented.
- Tees: Ballybunion's and Cabot's pads were traced from aerial photographs, as were the fairways at Dornoch, Cypress Point and Cabot. Forward tees use pads that exist. The 6th has no pad much shorter than the middle one, so its two forward sets are nearly alike.
- Bunker depths and faces, green speeds, pins, wall heights, tracks, and three bridges. The longest, about 87 m, takes golfers from the 4th to the 5th.
- The Barry Burn at Carnoustie's 18th is mapped; its levels are stepped by hand.
- Out of bounds on the left of Hogan's Alley, the 10th, is drawn as a fence only. The game has one boundary for a whole course, and it cannot run between two holes.
- Weather is that of Royal Portrush. The frame lies in the open Atlantic at 54 N, 28 W, which sets only the sun.

## Landmarks

`src/courses/fantasy-links.ts` draws them; plans are mapped, and fronts follow photographs.

- **R&A clubhouse** as this course's own, by the first tee; the model of the Old Course, turned round.
- **Old Course Hotel, railway sheds, road and wall** on the 17th, from the Old Course.
- **Slieve Donard hotel** behind the 6th green, on an island, as the headland ends there.
- **Carnoustie's hotel** behind the 13th: plan mapped, heights and back guessed.
- **Turnberry lighthouse** and the castle's ruins by the 15th: site mapped, building after photographs. **Ailsa Craig** stands in the sea, its outline drawn by eye.
- Stone walls at Lahinch and North Berwick, and the sea wall and pines at Pebble Beach's 18th.

## Practice

The range of Bandon Dunes, 302 yards, with its Big Putt and two chipping greens, and the Punchbowl of Pacific Dunes. All four are surveyed.

## Rebuild

`python tools/fetch_course.py fantasy-links`, then `MENU_COURSES=fantasy-links npm run assets:menu`. There are no public roads, so `tools/roads.py` has nothing to do. Delete `dem-*` in the cache after any change to the ground.

Golf carts are allowed, as the owner asked, and a test drives one over each bridge.

The course has been seen only in software rendering. Nobody has played it on a phone or a graphics card.
