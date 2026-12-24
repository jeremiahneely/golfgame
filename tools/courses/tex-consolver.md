# Tex Consolver, Wichita, Kansas

The 1970 municipal course was designed by Bob Dunning and named for the late Beal “Tex” Consolver in 1999. It stretches along the east edge of Pawnee Prairie Park, beside Eisenhower National Airport; its front nine has open prairie fairways around the ponds and its back nine is more wooded. Hole 9, a 433-yard par 4 with a left dogleg around the pond with tree-lined landing corridors, is the menu opening. The [July 3, 2023 firsthand round report](https://virginiagolfguy.com/tex-consolver-golf-course-wichita-ks-on-07-03-23/) identifies this as the signature; the original embedded photo links returned a not-found page, so its precise appearance was checked against the actual georeferenced aerial rather than claiming to have seen those photos. The [Visit Wichita page](https://www.visitwichita.com/listing/tex-consolver-golf-course/26604/) and [City course page](https://www.golfwichita.com/Facilities/Facility/Details/Tex-Consolver-Golf-Course-151) provide course/context photos and the official scorecard.

## Measured sources and choices

- **Terrain:** USGS 3DEP 1-metre bare-earth lidar DEM, Kansas Statewide 2018 A18. The National Map image server was exported in NAD83 UTM Zone 14N (EPSG:26914), at exact metre cells, a complete 1310 × 2260 raster without missing values. The game uses a 1.25 m terrain grid. Terrain within the course is not synthesized or flattened to fit a scorecard. Teeing platforms and green contours use this terrain.
- **Canopy:** USGS public `KS_Statewide_B5_2018` Entwine Point Tiles, depth 9. 3,658,660 laser returns fall within the survey bounds. The classified ground median agrees with the DTM within 0.001 metre; vegetation roofs and tree heights are obtained from sampled elevated returns. Crowns are represented with the existing cottonwood, elm/hardwood and cedar tree models; precise species and trunks remain approximations. Tree proxies are excluded from mapped playable turf and water, and farther park forest is thinned for rendering efficiency.
- **Outlines:** OpenStreetMap contributors, ODbL, 23 December 2026 snapshot, local OSM API bounding box -97.460,37.647,-97.437,37.669 (archive included). OSM's `golf=rough` polygons visibly correspond to the close-mown fairway stripes in USGS NAIP ortho; larger outlines are mapped to fairway. OSM hole ways, teeing strips, greens, bunkers, pond and paths were checked against the georeferenced 0.5 m NAIP aerial (full-color USGS NAIP imagery ImageServer; exact tile capture date not supplied by export metadata). Long tee strips contain multiple game markers inferred from official yardages and available pad geometry, not separately surveyed coloured markers. Four principal Blue/White/Gold/Red sets; newer family and silver short markers are omitted because their physical positions were not delineated.
- **Course card:** [Official Wichita scorecard](https://www.golfwichita.com/Facilities/Facility/Details/Tex-Consolver-Golf-Course-151): Blue 7,361 / White 6,863 / Gold 6,398 / Red 5,928 yards, par 72. Correct handicap indices from the city rather than the duplicate/mistyped OSM hole 9 index. Dogleg turns are along visible fairways. Where the measured physical strips are shorter than card length, retain actual boundaries instead of placing tees in bushes or creating new pads. Individual card distances are recorded in the map and can differ by a few yards; 11, 15 and 17 back tee routes differ by approximately 22, 23 and 34 yards.
- **Practice:** Real grass driving range on the east side of the fifth hole, actual large tee strip; its six target flags are positions in the visible range grass, not claimed to be surveyed flags. Two actual putting/chipping green outlines beside the clubhouse. The third mapped practice-green outline remains on the property.
- **Clubhouse and context:** Actual OSM building footprints and road/path outlines; generic architectural models approximate roof profile/facade. Clubhouse follows its precise mapped footprint, with low broad roof and approximate neutral masonry. Airport-side industrial buildings and Pawnee Prairie forest appear in the survey's landscape; no airport aircraft or terminals are simulated.
- **Horizon:** AWS public Terrain Tiles z12 and z10. Some z14 near-horizon tiles were unavailable while building; the course-local compiler wrapper offers z12 for that tier, with authoritative 1m DTM overriding near samples inside the measured window. Land beyond detailed terrain is therefore coarser, not invented mountain scenery.

## Reproduce

Use the Python dependencies listed in the parent `tools/fetch_course.py`. Archive and derived geometry are checked in; raw lidar and NAIP files are not. Place the following in a local directory pointed to by `TEX_SURVEY`.

`dem.tif`:
https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?bbox=636245,4167845,637555,4170105&bboxSR=26914&imageSR=26914&size=1310,2260&format=tiff&pixelType=F32&f=image

`naip-4167845.tif` and `naip-4168975.tif` use
https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/exportImage
with `bbox=636245,S,637555,S+1130&bboxSR=26914&imageSR=26914&size=2620,2260&format=tiff&pixelType=U8&f=image`, for S = 4167845, 4168975.

From the local survey input directory run `python /path/to/repo/tools/courses/tex_consolver_ept.py 9`; it fetches hierarchy nodes intersecting the survey window and writes `pts.npy`. EPT endpoint https://usgs-lidar-public.s3.amazonaws.com/KS_Statewide_B5_2018/ept.json . A raw full tile is not needed; depth 9 sampling is sufficient to locate the crowns and accurately measure representative canopy heights.

```sh
python tools/courses/tex_consolver_mapping.py
TEX_SURVEY=/path/to/survey TEX_COARSE_HORIZON=1 python tools/courses/tex_consolver_compile.py
npm run assets:menu
COURSE=tex-consolver npm test -- test/tex-consolver.test.ts test/round.test.ts test/practice.test.ts
```

The optional `TEX_COARSE_HORIZON=1` reproduces the coarser near horizon used here; leave it out to fetch native close-range terrain tiles. Attribution is in the generated course metadata. No reference photos are supplied as game texture assets.

## Clubhouse roof

The 2018 lidar shows three hipped wings, about 3.3 m at the eaves and 6.6 m at the ridges, meeting under a small raised roof 9.5 m up. Wall colours are estimates.
