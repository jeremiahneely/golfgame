# Shorty's, Bandon Dunes Resort, Oregon (2024)

Course by Rod Whitman, Dave Axland and Keith Cutten, 19 par-3 holes.
The scorecard gives four sets of tees: Back (1,997 yards), Middle
(1,673), Front (1,309), Putting (979). All are represented. There
is no official stroke index, so the game uses hole order.

## Sources and fidelity

- [Official course page](https://bandondunesgolf.com/golf/golf-courses/shortys/)
  and [official 2024 scorecard](https://bandondunesgolf.com/wp-content/uploads/2024/04/2024-Shortys-Scorecard-3-13-24.jpg):
  hole lengths, four tee sets, green shape/character and photographs. The
  2024 card's tabular distances are used when its illustrations differ.
- [OpenStreetMap, Shorty's](https://www.openstreetmap.org/way/1540940976);
  [GolfCourseGeek ODbL mirror](https://golfcoursegeek-data.s3.amazonaws.com/v/2026-11-13/courses/w1540940976.geojson)
  (snapshot November 13, 2026). OSM supplies all numbered hole axes,
  tee pad, bunker, green and boundary outlines and paths. The app uses
  the local metre frame shared with Bandon Dunes; routes are not
  separate disconnected hole maps. The OSM 7th is incorrectly tagged
  as a par 4; the game uses the par 3 confirmed by the resort.
  Greens 6/18 and 9/13 are each a single shared surface, with separate
  centers and pins. Green 2 was missing from the OSM extract.
- [Oregon Statewide Imagery Program 2024](https://imagery.oregonexplorer.info/arcgis/rest/services/OSIP_2024/OSIP_2024_SL/ImageServer):
  1-foot orthoimagery acquired June–August 2024, after the course opened.
  The terrain frame (UTM zone 10N EPSG 26910) image window was
  386350,4781100 to 387050,4782200; output 1400×2200 pixels at 0.5 m.
  Shorty's new mown ground was segmented in that image, simplified to
  42 turf polygons with interior dune islands preserved as boundary
  breaks. The missing 2nd green was manually traced against the
  same orthophoto. Eighty-six open-sand polygons and 91 canopy
  polygons distinguish dry, exposed dunes from the still-wooded areas.
  These are visual classifications, not independently surveyed grass
  or hazard edges. No source imagery is bundled.
- [DOGAMI lidar](https://gis.dogami.oregon.gov/arcgis/rest/services/lidar/):
  terrain and highest-return mosaic, exported at one metre by the
  shared resort survey helper. It predates the new course; the vast
  dune ridges and surrounding elevations are real measured terrain,
  but local putting surfaces and tees necessarily approximate their
  2024 shaping. Greens are locally softened while retaining surrounding
  dune relief and broad measured slopes; tees use the builder's usual
  leveling. The older canopy is filtered inside Shorty's based on
  the 2024 orthoimage so clearance does not leave phantom trees.
- [Clubhouse official reference](https://bandondunesgolf.com/dining/restaurants/shortys-clubhouse/):
  OSM ways 1540940974 (turnstand) and 1540940975 (clubhouse) give the
  small building footprints. The two low dark metal-clad structures,
  cedar panel, windows and shared wood-table patio follow reference
  photos in shape and palette; details and height are estimated.
- The local practice putting green beside the clubhouse, plus the
  actual shared resort range, chipping greens and putting greens,
  are in the same terrain. Existing Bandon Dunes practice geometry
  is reused and connected by a walkable resort corridor.

## Rebuild

The transformed map and photo-derived vector outlines are in
`shortys-map.json`, and the course setup in `shortys.py`. Seed the
OSM caches with the resort's geographic extract using the shared
`bandon_osm.py`, obtain the lidar mosaics using the shared resort
export script, then run `python tools/fetch_course.py shortys`.
The generated output uses the ordinary course reader, not a new game
engine, so hazards, putting, full swing and practice share the existing
game mechanics.
