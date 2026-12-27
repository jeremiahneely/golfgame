# Royal Portrush, Dunluce Links

The club’s regular 18-hole, par-72 layout, with Blue, White and Red tees. It uses the men's stroke indexes and a common par for all tees. The [club hole guide](https://www.royalportrushgolfclub.com/courses/the-dunluce/) lists the Red tee at holes 4 and 9 as par 5, while the [2025 Open guide](https://www.theopen.com/previous-opens/royal-portrush-153rd-open/course-guide) describes the separate par-71 tournament card. Club yardages are in yards.

| Material | Source |
| --- | --- |
| Main elevation | [DAERA and Bluesky 2021 NI 3D Coastal Survey elevation layer](https://www.arcgis.com/home/item.html?id=442cbde42ebe49a3b0d46cd7ce5c8ea2), OGL v3. Level 18 LERC, approximately 0.34 m pixel spacing on the ground, sampled on a 1 m Irish Grid. |
| Supplemental elevation | [OSNI River Basin lidar](https://www.opendatani.gov.uk/dataset/osni-open-data-river-basin-lidar-2010-dtms-and-dsms), OGL v3. 1 m bare-earth grid from the Coleraine-Portstewart-Portrush survey of 15 March 2010. |
| Ortho checked during tracing | [2021 DAERA natural colour orthophotography](https://www.data.gov.uk/dataset/9bf7e18d-cb19-4c21-81a4-0baecdda3b52/2021-ni-3d-coastal-survey-topographic-lidar-orthophotography-natural-colour11), OGL v3. The imagery is a reference and is omitted from the game download. |
| Routing and feature outlines | [OpenStreetMap](https://www.openstreetmap.org/way/1413316756), ODbL. Routes, tees, greens, fairways, bunkers and other map features extracted through Overpass and Overture. |
| Weather | NOAA ISD observations from Londonderry/Eglinton, 2018–23. The airfield is inland of the links. |
| Distant terrain | AWS Terrain Tiles. |

The full-use survey window is 286755–288395 E and 439805–441045 N, EPSG:29902. Points and polygons are in metres from (287500, 440400) with north at negative z. Coverage was checked at 25 intervals along each map route, with 318 samples inside the two mapped range areas. DAERA covered all of those samples except five on hole 1. The 2010 grid covered those five. After correcting the routing and choosing the tee positions, all 18 corridors (25 m either side of the line) and all stored tee, green, fairway and bunker polygons had measured elevation at every 1 m sample.

The manifest stores mapped feature geometry and tee positions chosen on the mapped pads using the club yardages and inspection of the 2021 ortho. OSM ways for 13, 16 and 17 ran in the opposite direction and were reversed. Routes on 5, 11 and 17 use intermediate fairway points. The small differences between the club yardages and the generated distances represent differences in the measuring point and line. Day-to-day tee marker locations and pins are estimates.

The 2021 surface predates changes covered by [planning case LA01/2023/0815/F](https://causewaycoastandglens.gov.uk/uploads/general/231122_PC_Item_5.4_Major_Item_LA01.2023.0815.F_Royal_Portrush.pdf) and the [2025 superintendent factsheet](https://pgatourmedia.pgatourhq.com/static-assets/page/files/tours/2025/pgatour/theopenchampionship/gCAAFactsSheet/GCSAA.pdf). The Blue tee on 4 follows the regular club card at 479 yards. The added 2025 championship tee and revised contouring on the seventh green need later survey data. The range uses the mapped area northeast of the clubhouse. Its hitting strip and target flags are approximations on measured ground. The [club’s practice page](https://www.royalportrushgolfclub.com/courses/practice/) confirms a long-game area, a putting green and two short-game greens.

The putting green is the one in front of the clubhouse, and the chipping green the bunkered one by the 18th, which is how photographs and the 2021 image show them. Both of the club's courses are [walking only](https://www.royalportrushgolfclub.com/?p=52) but for golfers with a medical note, so the game gives a caddie and no carts. The menu and the tournament are invented.

The 2021 survey ends at the course's edge on the south and east. Within 110 m of it the ground passes over into Terrain Tiles, some 30 m fine, so the caravan park and the hill beside the 3rd and 4th have the right shape and no detail. No green, tee, fairway or bunker lies there. The sea uses an approximate tide and an estimated bed.

Rebuild with the dependencies in [the course guide](../../docs/adding-a-course.md), plus `lerc`. Run `python tools/fetch_course.py royal-portrush`, `python tools/roads.py royal-portrush`, then `MENU_COURSES=royal-portrush npm run assets:menu`. Source tiles and the regional archive are cached under `COURSE_CACHE` or `/tmp/course-cache`.

## East Strand and the Dunluce rough

The palette and the planting were set beside the [club aerial](https://www.royalportrushgolfclub.com/wp-content/uploads/2025/03/Dunluce-Highlight.jpg) and [GolfPass's pictures of all eighteen holes](https://www.golfpass.com/travel-advisor/photo-galleries/hole-by-hole-tour-of-royal-portrushs-dunluce-links-site-of-the-2019-open-championship). No photograph is distributed.

The sand line follows the first sustained rise of the coastal lidar, approximated by the 3.15 m contour and smoothed alongshore. The game represents that out-of-bounds strand as waste sand. The surf direction approximates the eastern stretch of the curved beach. The Overture ocean polygon masks spurious offshore hills in Terrain Tiles beyond the lidar window. The map's footpath along the beach is left out, as the game would lay it in asphalt.

Long grass comes from the shape of the ground: marram on the crests and along the strand, tawny fescue on the slopes, lower round the greens. Thickets are where the 2021 colour image is dark and green and its infrared band bright; they are drawn as gorse, though many are bramble or buckthorn. Heights, species and single plants are estimates, as neither survey published its raw echoes. The woods on the hill are mapped, and each tree in them is placed by rule.

## Buildings and coast

`src/courses/royal-portrush.ts` draws these.

- **Clubhouse:** its plan is mapped (OpenStreetMap). The north front, with its arches, bands of glass, terraces, chimneys and clay roofs, follows a photograph. Heights are judged from it. The other three sides are guessed.
- **Lodge by the 1st tee:** plan mapped; walls, roof and white lantern after a photograph seen from the road.
- **White Rocks, the cliffs to Dunluce and the Skerries:** heights of the 2021 survey on 2 m cells, thinned to the corners that keep every edge within 0.26 m near the course and 2.2 m at Dunluce (`survey.coast`), stored in `src/courses/planting/royal-portrush.json`. The turf above the cliffs carries the survey's own photograph, `royal-portrush-coast.webp`, with its shadows lifted. Bare rock is drawn in facets under `cliff.webp`, a tile of joints and ledges drawn by rule (`survey.cliff_face`), in the colour of its stone: white limestone low down for the first mile and dark basalt above and beyond. Where one gives way to the other, and the pale scars on the hill, are guesses after a photograph from the 6th green.
- **Dunluce Castle:** placed from the photograph above, about a mile and a half from the 5th green, and only a rough outline of walls and towers.
- **Striped poles** behind the 10th and 17th greens and **white stones** at the 5th and 10th are named in the club's guide or seen in photographs. Their exact spots are guessed.
- **Caravans** across Dunluce Road are the mapped plans, painted white.
- Ten mapped buildings are left out (`survey.STANDS`): championship stands and tents that the 2021 photograph does not show.

The course was compared with photographs hole by hole in software rendering. It has not been tried on a phone or a graphics card.
