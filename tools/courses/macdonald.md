# MacDonald Golf Course, Wichita, Kansas
Current City of Wichita 18-hole par-72 course. Its mature cottonwoods over narrow parkland fairways, small greens and interconnected ponds are defining features. The 17th is the opening preview because the City's 2026 golf guide itself highlights its pond view.

## Sources and methods
- The [official City of Wichita course page](https://www.wichita.gov/facilities/facility/details/MacDonald-Golf-Course-149) gives all 18 pars and men's handicap indexes, five tee colours, and published lengths: Blue 6,958; White 6,378; Gold 5,451; Red 5,191; Silver 3,980 yards. The [municipal silver-tee page](https://www.golfwichita.com/1433/Silver-Tees) confirms the short family tees. The 2020 Steve Hatchett Youth Golf Campus and eastward shift of hole 3's fairway are confirmed on the course page.
- OpenStreetMap contributors © ODbL, map API retrieved 23 December 2026, bbox -97.30,37.694,-97.276,37.714. The actual all-18 routing, green/tee/fairway/bunker/pond and clubhouse footprints and paths are in `macdonald-map.json`. Some OSM fairway and tee polygons contain narrow connecting ribbons that are not visible mown turf. Those were split by opening the polygon with 3m and 1.6m buffers respectively, checked against aerial imagery. Physical blue/white/gold/red pad placement is approximate within the actual mapped platform; silver markers, when not mapped, are estimated from published yardage and clear mown ground. Where an expected yardage lands in water, a suitable dry spot takes precedence.
- USGS 3DEP 1m terrain model, KS Statewide 2018 A18 (public domain), NAD83 UTM 14, NAVD88. Detailed game grid 1.25m. Georeferenced lidar bare-earth elevations are retained; no artificial green undulations are added. Horizon is the public AWS Terrain Tiles terrain model.
- USGS NAIP imagery (public-domain USGS service, downloaded 23 Dec 2026, 0.5m target grid). The image is used only to trace practice targets and compare visible tee platforms, mown surfaces, clubhouse roof and real paths; not redistributed.
- Meta & World Resources Institute (WRI), High Resolution Canopy Height Maps v2, [AWS Open Data](https://registry.opendata.aws/dataforgood-fb-forests/), tile 0231103211. CHM CC BY 4.0, source imagery © Maxar/Vantor. Accessed Dec 23, 2026. Converted canopy raster to local crown peaks, estimated tree height/radius and selected existing cottonwood and elm models; positions are derived from canopy estimates, not claimed to locate individual measured trunks. Trees are removed from golf surfaces and the open youth driving range, checked against NAIP. Heights and species are approximations, not a botanical survey. The measured 2018 classified point cloud was requested separately but downloading all relevant files was impractical; the game terrain is lidar-measured and the continuous canopy model is used for trees.
- [First Tee Greater Wichita driving range](https://firstteegreaterwichita.org/drivingrange/), opened May 2020: existing grass/all-season tee faces north, five visible target greens traced from imagery, bunker targets beside them. Clubhouse putting and chipping greens are the actual mapped shapes. The newer campus's exact short-game alterations beyond the captured aerial are not verified.
- [2026 Golf Guide](https://www.golfwichita.com/DocumentCenter/View/36684/2026GolfGuide#page=11) and [Travel Kansas reference photography](https://www.travelks.com/listing/macdonald-golf-course/1178/) used for trees/parkland appearance. Photographs not redistributed.
- Three OSM-marked cartpath bridges over the real drainage/pond connections are reproduced with estimated wooden decks supported at measured bank elevations. Roof shapes and decorative clubhouse interior are approximate.

## Reproduction
With normal generation dependencies (rasterio, numpy, scipy, pyproj, shapely, pillow, laspy, pyarrow):
```sh
MACDONALD_SURVEY=/path/to/raw python tools/courses/macdonald_fetch.py
MACDONALD_SURVEY=/path/to/raw python tools/fetch_course.py macdonald
MENU_COURSES=macdonald npm run assets:menu
COURSE=macdonald npm test
```
The raw data (NAIP image mosaic, DEM and canopy array) remains outside the repository. The mapped features file records all accepted placements. The generic generator fetches its own AWS horizon tiles.

### Silver tee recheck
The 14th's original estimated forward tee at (928.75, 322.42) admitted a safe intentional wedge layup, but its direct approach was unnecessarily obstructed around the inside of the dogleg by existing trees. Aerial imagery confirms the mown fairway continues north. The estimated forward tee is shifted just 3m north within that same mown strip, preserving the genuine tree line, contours and remaining markers. Its modeled yardage is 262 against the City's published 260. The four seeded ordinary opening drives from the revised marker all finished at rest 219–246m from the tee. All 90 tees were rechecked using ordinary caddie opening samples.

## Clubhouse roof

The 2018 lidar shows a flat roof about 4.2 m up with a raised, pitched hall 6.9 m high at the north end. Wall colours are estimates.
