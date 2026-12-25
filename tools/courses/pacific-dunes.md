# Pacific Dunes

Tom Doak's 2001 course, 18 holes, par 71. Its five official tee sets are Black (6,633 yards), Green (6,142), Gold (5,775), Orange (5,088), and Royal Blue (3,920). Hole 9 has two real greens. Both are mapped, with surveyed centers of about 41m (upper) and 36m (lower) above datum. The 406-yard routed OSM hole selects the upper one; the lower is physically present but the game does not yet alternate targets on a single hole. The route is distinctive: the back nine has consecutive par threes at 10 and 11, and another two at 14 and 17. Holes 4, 11 and 13 have local-rule no-play zones adjoining the ocean; the sea and sandy coastline are mapped, but the exact green-topped red stake lines are not surveyed independently.

## Sources

- [Official course overview and hole-by-hole photos/descriptions](https://bandondunesgolf.com/golf/golf-courses/pacific-dunes-golf-course/)
- [Official 2026 scorecard](https://bandondunesgolf.com/wp-content/uploads/2026/03/Website-PAC-Scorecard-2026.jpg)
- [Official aerial map](https://bandondunesgolf.com/wp-content/uploads/2022/03/PD_AerialMap.jpg), checked against hole sequence and orientation. The 1st and 18th are by the clubhouse/Punchbowl; 4, 10, 11 and 13 face the ocean; 15 and 18 come back inland.
- [OpenStreetMap Pacific Dunes relation 21826241](https://www.openstreetmap.org/relation/21826241), and map extract bounding box -124.408,43.191,-124.377,43.224 (© OpenStreetMap contributors, ODbL). Actual green/fairway/tee/bunker outlines, hole lines, shoreline, paths and buildings.
- [Oregon Department of Geology and Mineral Industries lidar services](https://gis.dogami.oregon.gov/arcgis/rest/services/lidar/), state bare-earth and highest-return mosaics (2020 north, 2009 where newer survey coverage is absent; see shared bandon_resort_survey.py). Terrain is measured; tree/brush species, precise pin positions, bunker wall details and playing conditions are modeled.
- The shared resort practice center geometry is reused from the original Bandon Dunes reconstruction: mapped putting green and photographed practice tee, chipping greens, bunkers, fairway. The mapped [Punchbowl putting surface](https://bandondunesgolf.com/golf/practice/punchbowl-bandon-dunes/) is also included as a practice green (actual resort daily changing 18-hole routings are not simulated).

In maps where several tee positions share a pad, positions remain separately spaced. Where a mapped pad is missing, a small teeing ground is laid at the published distance along the mapped hole direction, avoiding mapped sand/greens. The 4th's Orange tee uses the mapped teeing ground on top of the bluff; its first pad was laid ten metres down the face. The longest-tee route measurements were cross-checked against the official card (maximum difference 11 yards before terrain settling).

The 2024 public-domain USGS Bullards Topo orthophoto was georeferenced and used to verify OSM polygons against the surveyed landscape and infer natural sand, gorse and marram; its RGB pixels do not ship. The official photos and aerial map informed the configuration; they are references, not redistributed game assets.

Build sources: `pacific_dunes_mapping.py` generates the stored course map from the local OSM XML extract; `bandon_osm.py` generates the map caches; `pacific_dunes_vegetation.py` generates natural-sand geometry and the vegetation raster from the public aerial and DEM/DSM. Then run `python tools/fetch_course.py pacific-dunes`.
