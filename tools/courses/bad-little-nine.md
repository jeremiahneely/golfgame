# The Bad Little Nine — reference and accuracy notes

Scottsdale National's 17-acre, nine-hole par-3 course was built by Jackson Kahn Design and opened in 2016. This reproduction is a single continuous surveyed course and practice complex, not nine fabricated islands. No photograph or course logo is included in the game.

## Sources

- [Scottsdale National: The Bad Little Nine](https://sngc.com/the-bad-little-nine/) — design intent, green size and difficulty.
- [Scottsdale National: designing holes 5 and 6](https://sngc.com/this-is-going-to-sting-a-little-designing-hole-5-and-6-at-sngc/) — Shotgun's raised knobs and Stinger's raised green and trenches.
- [Golf Club Atlas course profile](https://golfclubatlas.com/course-profile/scottsdale-national-other-and-bad-little-nine/) — comparative hole descriptions, site vegetation, yardage and contour observations.
- [Golfify scorecard](https://www.golfify.io/courses/scottsdale-national-golf-club-bad-little-nine) — listed nine yardages (972 yd, par 27). Course architect and opening date on Golfify are wrong; the club and designer are authoritative.
- [Jackson Kahn Design](https://www.jacksonkahndesign.com/sngc) — course architecture.
- [PJ Koenig aerial course photographs](https://www.pjkoenig.com/scottsdale-national-bad-little-nine) and [GolfPass close-up of Shotgun](https://www.golfpass.com/travel-advisor/articles/cool-golf-things-scottsdale-national-bad-little-nine) — visual reference for green shapes, knobby rough, bunkers, rock and saguaros.
- [OpenStreetMap Bad Little Nine](https://www.openstreetmap.org/way/1585709493) — 2026-12-23 extract, ODbL 1.0 © OpenStreetMap contributors. Numbered hole centerlines, tee pads, greens, sand, rough, cart paths, property and practice grounds; geometry snapshot is stored in bad-little-nine-map.json. Other holes on the club property appear as scenery only.
- [USGS 3DEP](https://www.usgs.gov/3d-elevation-program), Maricopa/Pinal 2020 bare-earth DEM, UTM 12N, 1 m. Actual elevation, including green undulations and sub-meter changes limited by the 1 m sample.
- USGS EPT AZ_MaricopaPinal_1_2020 — surveyed vegetation and roof returns. Tall, compact returns interpreted as saguaros; species identification and arm form are estimates.
- [USGS 2021 McDowell Peak US Topo map](https://prd-tnm.s3.amazonaws.com/StagedProducts/Maps/USTopo/PDF/AZ/AZ_McDowell_Peak_20210902_TM_geo.pdf) — public domain aerial photo used to classify extra turf. Modern imagery and photos were used visually to check it, not published as textures.
- AWS elevation terrain tiles for the surrounding mountain horizon.

## Hole details

| Hole | Published yards | Mapped/surveyed tee to green center | Identifying features |
|---:|---:|---:|---|
| 1 | 101 | 101 | Boot Camp, uphill narrow approach and deeper sand alongside |
| 2 | 126 | 125 | Waterboard, rear portion of the green slopes away |
| 3 | 136 | 139 | Uphill, bent green with pronounced inner bunker |
| 4 | 104 | 94 | Gitmo, broad green and narrow severe sand hazards |
| 5 | 86 | 87 | Shotgun, earth knobs in and around the putting complex |
| 6 | 79 | 80 | Stinger, raised irregular green, winding trenches |
| 7 | 153 | 143 | Narrow long green complex, sand along its right/back edge |
| 8 | 88 | 119 | White Dog, sweeping slopes and cluster of small bunkers |
| 9 | 99 | 99 | Grey Dog, 999 sq ft perched green encircled by sand |

Measured game yardages reflect the mapped tee pads and green outlines, not forcibly stretching or relocating the course to match a card. The 4th, 7th and especially 8th differ from the published card. The course has one White tee set. No unverified hole names are invented.

The aerial and survey show several features originally tagged as sand at 5/6 are grassed earth knobs; those tags are corrected. The central mound has a small cutout from the putting surface. Where the one-metre survey smooths their relief, the mapped Shotgun knobs are restored locally to at least roughly 0.85 m above their immediate surroundings, consistent with published photographs and the reported two-to-three-foot knobs; their dry grass is handled as rough rather than sand. The original map omits most of the Stinger trench complex, so the edges are approximated using the visible exposed ground and survey contours. The 9th outline retains the mapped shape, scaled uniformly to the club's 999 sq ft figure. Bunker lips, pins, green speed (12), exact tee-marker locations, some ground classifications, tree and saguaro species, building styles, cart path widths, range flags, clubhouse interior/menu and the game tournament are estimated. Pins are selected from actual green surfaces by the game, not asserted to be the course's exact Challenge Friday locations.

The real range is modelled, with a putting green and two short-game greens. The caddie, multiplayer, scoring and existing controls all use the normal course data and do not need a separate simulation.

## Rebuild

From the repo root, install the existing fetch_course.py dependencies, then `python tools/fetch_course.py bad-little-nine`. The course snapshot seeds the normal outline caches in the course configuration; DEM and lidar use their public sources as for other courses. The current main branch’s native Sonoran plant mesh set is shared with TPC Scottsdale; its palo verdes, mesquites and saguaros replace the initial generic tree and cactus meshes. Run `npm run assets:menu` and use the existing menu-pictures scripts to update the five images.
