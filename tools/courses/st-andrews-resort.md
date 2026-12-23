# St Andrews Links resort: seven additional courses

New, Jubilee, Eden, Strathtyrum, Balgove, Castle and Craigtoun are all playable in this expansion. Together with the existing Old Course there are eight courses and 135 holes. The Old Course's existing 2022 layout is not replaced.

## Source data
- Scottish Government and Fugro, [Scottish Public Sector LiDAR Phase 5](https://registry.opendata.aws/scottish-lidar/), 2020–21, 50 cm DTM and DSM, Crown copyright under [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). The detailed ground is averaged to 1 m and canopy max-pooled to 1 m, then sampled onto each game's 1.25–2.1 m grid. Aerial photographs are used as references rather than bundled textures.
- Golf features, roads, vegetation areas, town footprints and other mapped features: [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. The compressed public source extracts and map JSONs are available in this directory under the ODbL; the derived visual course data includes attribution. OSM updates and survey dates differ, so tee and pin markers, bunker depths, vegetation density/species and architectural details are estimates.
- The horizon uses AWS Terrain Tiles. The coastline is derived from connected low ground, with inferred shallow sea beds beyond the lidar. The tide is static. Jubilee's dune recharge reflects the 2025 Outhead restoration plan and approximate finished crest.
- Individual notes describe the scorecard sources, mapped fixtures and every substantial yardage discrepancy. Courses report the actual game distances rather than forcing exact card numbers by moving real tee pads into rough. 
- Modern facilities: shared Links Clubhouse/Tom Morris Bar & Grill for New/Jubilee; Eden Clubhouse for Eden/Strathtyrum/Balgove; Rock & Spindle at Castle; Craigtoun Clubhouse at the former Duke's. In-game food, drink prices and interior layouts are invented as in the existing game.

## Rebuild
Install the Python dependencies used by `fetch_course.py` (numpy, scipy, shapely, pyproj, rasterio, requests, pyarrow, laspy, lazrs, Pillow), set a writable `COURSE_CACHE`, and run from repository root:
```sh
gzip -dc tools/courses/st-andrews-links.osm.gz > /tmp/st-andrews-links.osm
python tools/courses/bandon_osm.py st-andrews-new /tmp/st-andrews-links.osm st-andrews-jubilee st-andrews-eden st-andrews-strathtyrum st-andrews-balgove
gzip -dc tools/courses/st-andrews-craigtoun.osm.gz > /tmp/st-andrews-craigtoun.osm
python tools/courses/st_andrews_craigtoun_map.py /tmp/st-andrews-craigtoun.osm
python tools/courses/st_andrews_resort_survey.py
for course in new jubilee eden strathtyrum balgove castle craigtoun; do
    python tools/fetch_course.py st-andrews-$course
done
MENU_COURSES=st-andrews-new,st-andrews-jubilee,st-andrews-eden,st-andrews-strathtyrum,st-andrews-balgove,st-andrews-castle,st-andrews-craigtoun npm run assets:menu
```
The Castle configuration seeds its own OSM cache from its saved map. To rebuild the original Scottish survey mosaics, the survey downloader reads only the needed TIFF window ranges from Scottish open data. Horizon tile caches are shared among nearby courses.
