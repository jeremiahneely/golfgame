# Royal County Down, Championship Links

Newcastle, Northern Ireland: 18 holes, par 71, with the range, a putting green and a chipping green. Walking only, as at the club. Also the model for a links outside the United States.

## Sources

| What | From | Licence |
| --- | --- | --- |
| Ground, 0.5 m tiles taken at 1 m | [NI 3D Coastal Survey 2021](https://www.daera-ni.gov.uk/), DAERA, elevation tiles | OGL v3 |
| Photographs, colour and infrared | the same survey, for tracing, gorse, heather and sand | OGL v3 |
| Trees, roofs, and ground west of the 2021 survey | [OSNI lidar for Newcastle, 15 March 2010](https://www.opendatani.gov.uk/) | OGL v3 |
| Greens, tees, fairways, bunkers, paths, buildings | OpenStreetMap through Overture Maps | ODbL |
| Mournes and the far shore | Terrain Tiles on AWS | see their list |
| Card | [royalcountydown.org](https://www.royalcountydown.org/) | facts only |
| Weather | NOAA ISD, Belfast City and Aldergrove airports | public domain |
| Looks | photographs on golfclubatlas.com and the 2021 aerials, looked at only | not in the game |

`royal_county_down_survey.py` reads all of it; a first run downloads about 600 MB to `/tmp/course-cache/royal-county-down` and later ones take half a minute.

## How it was made

- **Holes:** the map numbers none. They were matched to the card by length. All come within 18 yards of it; the 13th and 15th measure shortest against the card, because their lines have only one corner.
- **Gorse, heather, marram, fescue:** gorse is dark and very green in the infrared, heather dark and brown. Marram is put on crests and along the shore, fescue elsewhere. Gorse has its height from the 2010 lidar.
- **Heather** is stored as runs of 2 m cells in `src/courses/planting/royal-county-down.json` and planted by `src/courses/royal-county-down.ts`. About a quarter of the clumps are left out so that grass shows between them.
- **Bunkers** have marram and fescue hanging over every lip that is not mown.
- **Clubhouse, starter's hut, Slieve Donard hotel:** plans and heights from the surveys.
- **Mournes:** `look.moor` colours the horizon with green fields, dark woods, heather moor and screes. `userData.painted` keeps the game's own haze off them.

## Guesses

- The chipping green is invented; the club's short-game area is not mapped. Flags on the range are too.
- Where the forward tees stand on their pads. Hole locations, as everywhere in the game.
- The fairways and bunkers of the Annesley Links, which are scenery, are traced by eye.
- Doors, windows and small details of the clubhouse and the hotel, and which nations' flags fly on the terrace.
- The striped aiming posts of the 2nd, 5th, 6th, 9th, 11th, 13th and 15th: that they stand there is known, but the exact spots are worked out from the line of play.
- Depth of the sea bed and the state of the tide. Trees are as they were in 2010.
- Gorse is cut back to 7 m from the greens, a little more than it is.
- On the course side of the road, only the grove behind the first tee is trees. Everything else the lidar had tall is gorse, on the word of the owner, who knows the place; its bushes are in `royal-county-down-gorse.json`. That includes the tall belt along the western boundary, which casts long shadows on the 2021 photograph and may well be pines.
- A pine that does stand by the front of the back tee on the 1st is left out, because in the game its crown filled the drive.
- The climate is Belfast's, 45 km away. The bar's menu and the tournament are invented.
- Fairways roll like a links; the owner approved it.
