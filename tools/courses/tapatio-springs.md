# Tapatio Springs — Hill Country Resort Course

18 holes, par 72. Bill Johnston (1981), Tripp Davis's 2015 redesign. The June 2025 official scorecard has Black 6,477 yd, Gold 6,077, White 5,663, Green 4,997, and men's stroke indexes as listed in the config. Some mapped tee/green centres do not exactly match the published measured yardage; these are reported by the build, not silently replaced by artificial geography.

## Source facts and approximations

* **Measured height:** public USGS 3DEP bare-earth image service, near-native one-metre terrain, and the classified post-redesign 2018–19 Texas Hurricane B2 laser tiles (14RNT160925, 160940, 175925, 175940), metre elevations. The original bare-earth surface is retained and classified ground returns make a bounded, smoothed sub-metre refinement. No template greens or speculative green contours were substituted. The game uses a 1.25m grid. The slopes are a reproduction of the survey date, not a current survey of every cup; pins are the game's playable estimates.
* **Measured vegetation:** individual highest observed laser returns at one-metre cells, converted through the engine's existing crown algorithm. Live oaks, mixed hardwoods and Ashe juniper are represented by existing meshes, not surveyed species classifications.
* **Mapping:** OpenStreetMap snapshot dated 23 Dec 2026, ODbL attribution. Seven independent OSM green centroids match the official 2019 routing map registration with about four metres maximum residual. Missing green/tee/fairway outlines, hazards and paths were measured/approximated from the public USGS NAIP orthophoto and checked against the scorecard/map. The 18 numbered greens are distinct. Where mapped fairways/tee pads exist they are used; forward markers not separately mapped are inferred within teeing corridors from the card. Some sand outlines are approximate, and water boundaries are corrected where stale mapped polygons overlap tee/green grass. Pond depths are estimates. Neither official map artwork nor photos are reproduced.
* **Buildings:** some mapped, supplementary rectangular roof footprints detected from the orthophoto and actual lidar elevations, with current clubhouse/resort lodging footprints traced from aerials. Heights of new buildings and materials/architectural details are estimates. The on-course restaurant name is real; game food/pricing and tournament are fictional. Cart travels on existing engine, with aerial-checked connecting paths. No change to rendering or physics.
* Practice includes the actual range and two green areas, flags and precise cup placements estimated. Landscape has surveyed white limestone hills and mature oak cover; look uses the existing forest region, no new common renderer shaders.

## References (reference only; no third-party images redistributed)

- Official golf information and photographs: https://www.tapatiosprings.com/golf/
- Official June 2025 card: https://www.tapatiosprings.com/wp-content/uploads/2025/07/tapatio_springs_tx_5_28-685d7a889a70b.pdf
- Official 2019 routing reference: https://www.tapatiosprings.com/wp-content/uploads/2025/07/2019-updated-course-map-from-visage-64fb7044a602d.jpg
- Architect's plan, compared only: https://tdagolf.net/images/TDA_TapatioSprings_Aerial_Master-Plan_v8-%28cropped-out-scorecard%29.jpg
- Director of Golf interview (2025), playing character and greens slopes: https://www.texasgolf.com/articles/golf-course-overview-tapatio-springs-resort
- OpenStreetMap contributors © ODbL, API box -98.828,29.758,-98.79,29.793; reconciled outline snapshot in tapatio-springs-map.json.
- USGS National Map 3DEP/NAIP public-domain data, elevation.nationalmap.gov and imagery.nationalmap.gov; lidar download inventory title TX_Hurricane_2018_D18_SUPPLEMENTAL_DRRA / TX_Hurricane_B2_2018.
- Horizon: AWS Terrain Tiles; existing game tree assets as credited in README.

## Reproduction

The survey inputs are deliberately not checked in. Place 'dem_service.tif', four LAZ files, and the NAIP tiles named 'naip-{W}-{S}.tif' in the directory identified by TAPATIO_SURVEY; tool reads exact georeferencing, not hardcoded pixels. Fetch DTM from public URL:
https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?bbox=-98.825,29.772,-98.803,29.786&bboxSR=4326&imageSR=32614&size=2300,1800&format=tiff&pixelType=F32&f=image

LAZ files are listed by TNM access API for Lidar Point Cloud (LPC), bounding box above. Their URLs are:
'https://rockyweb.usgs.gov/vdelivery/Datasets/Staged/Elevation/LPC/Projects/TX_Hurricane_2018_D18_SUPPLEMENTAL_DRRA/TX_Hurricane_B2_2018/LAZ/USGS_LPC_TX_Hurricane_2018_D18_SUPPLEMENTAL_DRRA_14RNT{tile}.laz'

Use native LAS compression, not the preview. The NAIP ImageServer exports the same 1,000m tiles at size 2000,2000 and format tiff with bboxSR=imageSR=32614 and pixelType=U8. Tile origins W=516000, 517000, 518000; S=3293500, 3294500. Fetch with bounding box W,S,W+1000,S+1000 from https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/exportImage . Do not redistribute the underlying map references.

Run with the generator's normal dependencies:
```
TAPATIO_SURVEY=/path/to/survey python tools/fetch_course.py tapatio-springs
MENU_COURSES=tapatio-springs npm run assets:menu
COURSE=tapatio-springs npm test
```

## Mapped card versus official card

Measured game routing follows physical tee pads, fairway turning points, and mapped green centroids. It is not scaled artificially to a printed number. Total game distances: Black 6,329 (−148), Gold 5,946 (−131), White 5,540 (−123), Green 4,885 (−112) yards. The Black tee per-hole comparisons (game / official yards) are:

| Hole | Game | Official | Difference |
|---:|---:|---:|---:|
|1|466|487|−21|
|2|399|391|+8|
|3|130|130|0|
|4|342|345|−3|
|5|348|377|−29|
|6|372|384|−12|
|7|190|197|−7|
|8|407|428|−21|
|9|366|376|−10|
|10|484|504|−20|
|11|148|154|−6|
|12|275|296|−21|
|13|573|553|+20|
|14|403|398|+5|
|15|410|421|−11|
|16|372|378|−6|
|17|153|162|−9|
|18|491|496|−5|

The printed yardage measurement points are not available as a geospatial survey, so remaining discrepancies are explicitly retained.
