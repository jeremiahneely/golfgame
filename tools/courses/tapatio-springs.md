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
python tools/courses/tapatio_springs_tee_crowns.py
MENU_COURSES=tapatio-springs npm run assets:menu
COURSE=tapatio-springs npm test
```

## Mapped card versus official card

Measured game routing follows physical tee pads, fairway turning points, and mapped green centroids. It is not scaled artificially to a printed number. Total game distances: Black 6,346 (−131), Gold 5,952 (−125), White 5,541 (−122), Green 4,901 (−96) yards. The Black tee per-hole comparisons (game / official yards) are:

| Hole | Game | Official | Difference |
|---:|---:|---:|---:|
|1|483|487|−4|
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

## First-tee correction (December 2026)

A golfer's [December 17 public first-round photo set](https://www.dropbox.com/scl/fo/umq2026ku9lbg04rvvz96/AKISGLYvZiUG3chdAuyFiZY?rlkey=dy3e3r22es9vs79lbq26gslb1&st=ztuapslx&dl=0) (first-tee view `20261217_072320.jpg`, posted on [GolfWRX](https://forums.golfwrx.com/profile/161342-argonne69/content/?change_section=1&type=forums_topic_post)) confirms a narrow but open launch chute between a broad, low-branch live-oak grove left and a mature overhanging oak to the right. The [2019 resort routing map](https://www.tapatiosprings.com/wp-content/uploads/2025/07/2019-updated-course-map-from-visage-64fb7044a602d.jpg), raw local classified laser returns, and visible flat pads were compared against this view. The older model incorrectly placed rear/intermediate tees behind the left grove by roughly 15–25 m. The revised rear, middle and forward tee platform locations follow the reference corridor and surveyed ground; colored marker positions remain estimates within those pads, not surveyed markers.

Three individual trees around the tee were also refined: two nearby tall crown proxies retain their observed heights with narrower 6m crown radii; the smaller grove-edge proxy moves roughly 3m toward the central observed crown returns and uses a 4.6m radius. In the existing engine this uses an open-understorey hardwood variant to avoid artificially wide low branches on these three records only. All 5,823 trees remain; the other 5,820 tuples and their order are exactly unchanged. No shared tree rendering, collision or physics changed.

Run the course-local crown refinement immediately after terrain generation:

```
TAPATIO_SURVEY=/path/to/survey python tools/fetch_course.py tapatio-springs
python tools/courses/tapatio_springs_tee_crowns.py
MENU_COURSES=tapatio-springs npm run assets:menu
```

Hole 1 now measures 483/456/443/406 yd (Black/Gold/White/Green) vs. 487/474/464/410 printed. Updated course totals: 6,346/5,952/5,541/4,901 yd. All other holes' yardages and shapes remain unchanged. Public photographs are reference only; none are distributed with the game.

## Course-wide tee survey correction (December 2026)

Following reports of misplaced sand and trees on the 4th, 7th, 9th and 13th teeing grounds, all 72 game tee markers were audited using the actual 2019 resort routing plan, the USGS NAIP aerial, the local 2018–19 laser ground and canopy survey, and the public December 17 photograph references above. In particular, the #4 tee photo is `20261217_075619.jpg`, #7 is `20261217_082433.jpg`, #9 is `20261217_084135.jpg`, #13 is `20261217_092217.jpg`, #17 is `20261217_100223.jpg`, and #18 is `20261217_100829.jpg`. These images are references only; they are not redistributed.

* The 4th's wrongly placed 27m² sand overlap is relocated to the pale real sand patch beside the 3rd green, visible on both the aerial and resort plan. Two presumed bunkers on #13 are removed (the plan shows green tee turf there); another false sand overlap on #18 is removed. 
* Tee footprints and markers are retraced on #5, #7, #8, #9, #11, #12, #13, #16, #17 and #18. In particular, #7's pads are west of the old markers and its oak crown, and #9's four distinct pads follow the official map and actual tee photograph instead of sitting behind/in the wooded strip. The #8 and #11 pads are on surveyed dry terraces beside the lake rather than on the bank or lake bed; #18's rear pads are in the long actual grassy opening between the oaks. Local water-outline corrections restore false cutouts and keep the real dry tee platforms out of the water.
* The #9 and #10 opening lines are corrected within the mapped fairway; the #9 Gold tee still requires the correct angle to the right of a genuine oak. The #18 rear tee chute remains a real tight tree-lined approach, and the caddie plays around the oak crowns; deliberately driving through them stays a bad shot. No generic tree renderer or physics changes. Existing first-tee corrections remain. The revised masks retain over 5,800 survey-derived canopy proxies and suppress false roof detections exposed by the updated turf masks; real mapped buildings remain. No green outlines are changed.
* The game now measures a total 6,433 / 6,079 / 5,716 / 5,064 yards (Black/Gold/White/Green); distances remain approximate on individual holes. Both the physical pads and their colored-marker placements take precedence over forcing agreement with the printed card. Corrected #7 and #9 rear distances are 196 and 375 yards against 197 and 376 printed; #12 is 298 against 296; #10 is 503 against 504. #13 and #5 still differ more substantially (588 vs 553 and 339 vs 377); the precise official yardage measurement path is unverified.
* Regression checks use the game's own sand/water distance fields inside all 72 used tee platforms, trunk collision near each marker, and the game's actual BallSim/Caddie. All four tees on the reported holes are tested with ordinary full shots; #9 Gold uses the actual game's recommended aim around its real oak. A course-wide caddie-guided drive check covers every tee set on all 18 holes. Straight-line mis-aims into genuine oaks or actual hazards remain possible.

The resort plan also confirms that #13's fairway is **two pieces separated by the creek**, not one uninterrupted strip under the trees. The previous outline incorrectly classed the creek banks and the wooded north approach edge as fairway. Those outlines are cut back to the actual aerial grass boundary and the grove's real surveyed trees remain, so the creek crossing plays as the natural terrain around it.

The remaining tree-in-fairway reports prompted a systematic **fairway interior audit**. The resort's 2019 layout was registered to the NAIP image and its distinct mown regions identified, checked against the visible turf and survey crowns. Old overly long or offset synthetic strips on holes 1, 2, 4, 6, 12, 14, 15 and 16 are replaced by the corresponding actual mown outlines, with label gaps joined and two genuine edge-tree trunk areas retained as natural rough. Most notably the 14th's fairway actually begins farther forward on the south/right side of the old strip and the 15th's begins beyond the tee-side tree row and bends toward the green. The actual trees remain. Distinct real sand, water, green, and tee outlines are not replaced by artwork; only the locally traced geographic mown areas are corrected. These remain approximations to visible boundaries and the course’s actual mowing can vary seasonally.

### 18th aiming-line correction

The final hole's former routing line tracked the rough/tree row west of the actual fairway rather than the proper landing corridor. The route now turns through the center of the genuine right-hand fairway, following the aerial and the same public player's tee photograph `20261217_100829.jpg` and approach photograph `20261217_101222.jpg`. The real signature oak and surveyed tree-line remain. The four standard perfect driver launches now travel approximately 247–248 m onto fairway without a blocked starting line; the caddie-guided sample drives travel 225–235 m. Its measured rear-tee length is about 486 yards against 496 on the printed card.

## Landmarks

`src/courses/tapatio-springs.ts` draws the rock waterfall between the practice green and the 9th and 18th greens, the pampas grass, and the clubhouse's chimneys and cedar patio, from the photographs on [GolfPass](https://www.golfpass.com/travel-advisor/articles/new-look-tapatio-springs-has-plenty-to-offer-golfers-in-the-san-antonio-resort-market). The clubhouse has cream walls and a low clay-tile roof; its north side was moved off the practice green to the edge of its surveyed pad. The patio's exact spot, the chimneys and the outline's detail are estimates.
