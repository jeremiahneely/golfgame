# Tobacco Road Golf Club, Sanford, North Carolina

Par 71, 6,557 yards from the Ripper tees. Mike Strantz, 1998, in old sand quarries.

Build: `python3 tools/fetch_course.py tobacco-road`, then `python3 tools/roads.py tobacco-road`. Config: `tobacco-road.py`. Everything read from the survey or the photograph: `tobacco_road_survey.py`. Scenery: `src/courses/tobacco-road.ts`.

## Sources
- Ground: North Carolina's lidar of 2015 as the USGS 1 m DEM `NC_2015Phase3CP_3_D25` (feet, turned into metres). Public domain.
- Photograph: USGS topo sheet `NC_Sanford_20220825`, about 1.5 m detail. Public domain. It gives the islands in the sand, the woods, the broomsedge, the bare ground and the orange of the sand.
- Outlines, lake, paths and buildings: Overture Maps, from OpenStreetMap. ODbL.
- Card: the published scorecard, all five tees.
- Looked at only: GolfPass photographs, and hole by hole photographs on golf architecture sites.

## What each hole is known for
| Hole | Built |
| --- | --- |
| 1 | Two sedge-covered hills that leave a V for the drive; the bell past them |
| 2 | The carry over sedge to a ridge of sand; a long scar of a bunker by the green |
| 3 | The green about 60 yards long with a lip across it |
| 4 | The fairway bending round a great sand; the lone tall pine; the boardwalk and bell |
| 5 | The sea of sand with islands that a brave drive crosses |
| 6 | Junipers creeping over the sand wall behind the green; two leaning posts |
| 7 | The marsh before the green; the lone oak behind it |
| 8 | The green sunk before a steep bank, orange sand in front |
| 9 | The green high over a wall of sand, with the twin sleeper stairs and lovegrass |
| 10 | The long white sand beside a fairway that curls round it |
| 11 | The deep orange pit beside the green, its stairs and paling; the winding boardwalk from the tees |
| 12 | The green across a saddle, and the timber steps up to it |
| 13 | The green hidden behind dunes; the silos over it; the bell |
| 14 | The lake, the log house and the steps |
| 15 | The mound of spoil and the sand before the green; its stairs |
| 16 | The blind drive over a berm; the green below the fairway; the bell |
| 17 | The shallow green beyond a field of orange sand and islands, from a high tee |
| 18 | The drive over the quarry and its clay cliffs, up to the clubhouse |

## Guesses
- **Tees.** The map has no pad for the forward tees of holes 1, 4, 7, 9, 10, 11, 12 and 18, so a small one lies on the fairway at the card's distance. On the 4th three sets share one pad, as do the last two on the 6th and the 15th.
- **Lengths.** Measured along the ground the Ripper course is 6,307 yards, 250 under the card. The 16th is the worst, about 60 yards short from every tee: the card is generous there, or the line of play is longer than any the map allows. Then the 12th (39), the 9th (32) and the 1st (23). From the forward tees the 12th is up to 64 short, and the 4th and 15th up to 70 long.
- **Trees.** Places come from crowns in the photograph, heights and kinds from their size and colour. Gaps along the edges of the woods are filled with pines. About twenty that stood in the way of a tee are taken out.
- **The walls** of the 18th's quarry and of the 11th's pit are sand wherever the survey is steep there; the map leaves them as grass. Six low ridges in the sand of the 17th are drawn by hand over faint marks in the photograph.
- **How orange** each bunker is: from the photograph, set by hand from ground photographs where shade or glare hid it (`STAINS`).
- **Buildings.** Plans are mapped. Heights, dormers, porches, colours and insides are from ground photographs or invented. The silos stand where the photograph shows them; their heights are by eye.
- The places of the bells, stairs, posts, paling and clumps of lovegrass are by eye.
- The boardwalks follow the mapped path; their height is invented.
- The chipping green is part of the practice ground beside the range; its edge is a guess.
- Green speed, the clubhouse menu and the tournament are invented.

## Traps
- The map joins the sand of holes 4 and 5 into one piece without its islands. All mapped bunkers are replaced by `sands()`.
- Several pads are mapped as fairway: see `MISTAKEN` and `EXTRA`.
- The 11th's pit is drawn twice, the second time only to give it a deeper orange than the sand it runs into.
- Ground cells are 1.09 m: at 1.05 the download passes the 6 MB limit.
- Reeds are off: photographs of the lake show none, and they cost 50 draw calls.
