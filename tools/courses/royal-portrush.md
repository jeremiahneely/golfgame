# Royal Portrush, Dunluce Links

The club’s regular 18-hole, par-72 layout, with Blue, White and Red tees. This foundation uses the men's stroke indexes and a common par for all tees. The [club hole guide](https://www.royalportrushgolfclub.com/courses/the-dunluce/) lists the Red tee at holes 4 and 9 as par 5, while the [2025 Open guide](https://www.theopen.com/previous-opens/royal-portrush-153rd-open/course-guide) describes the separate par-71 tournament card. Club yardages are in yards.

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

For the outer edges of the terrain, nearest surveyed heights carry across gaps outside the hole corridors and mown features. The sea uses an approximate tide and an estimated bed outside the survey. The course uses the game’s links vegetation with the planting described below. The clubhouse is based on the mapped building, with an estimated doorway, and the menu and tournament are fictional.

Rebuild with the dependencies in [the course guide](../../docs/adding-a-course.md), plus `lerc`. Run `python tools/fetch_course.py royal-portrush`, `python tools/roads.py royal-portrush`, then `MENU_COURSES=royal-portrush npm run assets:menu`. Source tiles and the regional archive are cached under `COURSE_CACHE` or `/tmp/course-cache`.

## East Strand and the Dunluce rough

The [club aerial](https://www.royalportrushgolfclub.com/wp-content/uploads/2025/03/Dunluce-Highlight.jpg) and [low-light course view](https://www.royalportrushgolfclub.com/wp-content/uploads/2025/03/Dunluce-Course-1.jpg) informed the palette and the contrast between scrub, dune crests and cut turf. Neither photograph is distributed. The fifth green sits above a sandy bank. The white limestone farther east is outside the detailed survey window.

The sand line follows the first sustained rise of the coastal lidar, approximated by the 3.15 m contour and smoothed alongshore. The game represents that out-of-bounds strand as waste sand. The surf direction approximates the eastern stretch of the curved beach. The Overture ocean polygon masks spurious offshore hills in Terrain Tiles beyond the lidar window. No detailed height sample changes.

The DAERA 2021 Lot1_Ortho_NI MapServer tiles at level 17 provide a colour sample for each 1 m terrain cell. Dark coherent patches away from playing surfaces are interpreted as scrub and drawn with the existing gorse model. Shadows and vegetation can be confused. Species, radii and individual clump positions are estimates. Grass uses the aerial colour and local relief, with a narrow fringe around unmown bunker lips. Its encoded height stays below the 10 cm threshold for intercepting shots. No revetting switch is used because that would reshape the surveyed bunker floors. The club buildings still use generic models.
