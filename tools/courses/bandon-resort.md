# Bandon resort expansion

The original Bandon Dunes course is unchanged. Pacific Dunes, Bandon Trails,
Old Macdonald, Sheep Ranch, Bandon Preserve and Shorty's use one shared
public lidar mosaic, georeferenced hole routing and ground features. The
course-specific notes state the scorecard, imagery, map and interpretation
used for each; no reference photographs are redistributed in the game.

## Rebuild data

- Oregon DOGAMI [bare-earth](https://gis.dogami.oregon.gov/arcgis/rest/services/lidar/DIGITAL_TERRAIN_MODEL_MOSAIC/ImageServer)
  and [highest-hit](https://gis.dogami.oregon.gov/arcgis/rest/services/lidar/DIGITAL_SURFACE_MODEL_MOSAIC/ImageServer)
  mosaics, at 3 ft native resolution, exported at 1 m to UTM 10N.
  The catalog's Bandon record identifies the 2020 South Coast 3DEP North
  survey and 2009 fallback. Elevations in feet are converted to metres.
  The DSM is a surface grid, not a raw point cloud. Estimated tree crowns
  use the difference between these rasters, with local map/imagery corrections.
  The survey predates Shorty's construction, so its present-day playing
  surface detail cannot be claimed as a surveyed contour after 2024.
- Run `python tools/courses/bandon_resort_export.py` to obtain the local
  ground and surface rasters. They are not shipped with the game.
- Original ground-source metadata: [NOAA 2020 DOGAMI South Coast DEM](https://www.fisheries.noaa.gov/inport/item/74853).
- OpenStreetMap contributors (ODbL) provided mapped golf features and hole
  axes; the course map files preserve mapped/inferred local geometry.
  Use the provided OSM cache builder and a local XML extract matching the
  course's bounds where applicable. Maps can change. 
- The [resort's official course pages](https://bandondunesgolf.com/golf/golf-courses/)
  provide scorecards, reference photos and hole descriptions.
- The real resort is walking-only; all seven game courses at Bandon use the
  existing walking and caddie system. The 13- and 19-hole short courses
  keep their actual hole counts rather than being forced into 9/18.
