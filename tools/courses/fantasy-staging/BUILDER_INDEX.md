# Builder index — start here

Data-only handoff. **Do not start construction until each hole’s fine-terrain gate is satisfied.** The [builder-index.json](builder-index.json) joins all 36 holes, source geometry, arrays, aerial/photo pointers, architecture/landmarks and exact coordinate transforms. It contains diagnostic seam risks and individual construction gates.

## Workflow

1. Select the composite course and hole number below. Search its unique source ID in builder-index.json. The index points to the terrain ZIP member, aerial ZIP member or precise source extent, source-provenance geometry, landmark/camera notes and exact photos.
2. Use the per-hole composite-to-source-terrain row matrix plus translation to sample source arrays. Use the separate composite-to-aerial-source-projected transform to align imagery. Reproject to the aerial GeoTIFF CRS when needed. Both were numerically matched to the recorded route points (sub-centimeter residual across all 36). Do not confuse source asset x,-z, UTM and property metres.
3. Paint only intended source surfaces; excluded/context records are historical provenance. Preserve green interior rings, Church Pews, actual hazards and landmarks.
4. Finalize source surfaces, then blend only invented inter-hole terrain. Read vertical audits and architecture fit conflicts. Road Hole stays 17; Amen Corner 11–13 stays together; the 11 links ocean features share one exterior sea.
5. Open [PHOTO-SOURCES.md](PHOTO-SOURCES.md) for exact-hole photographs; [LANDMARKS.md](LANDMARKS.md) gives the visual camera checklist. Reusable photos in [licensed-landmark-photos.zip](licensed-landmark-photos.zip); other photos are observation-only linked references, not game textures.

## First resolve these six source-data gates

- **Fine DTM missing (do not build):** Royal Melbourne West #6, Banff #4, Valderrama #18. The two official 5 m planning surveys are supplements, not build terrain.
- **Missing outlines:** Royal Dornoch #14 fairway, Ballybunion #11 tee pads, Riviera #10 fairway. Do not borrow neighboring surfaces.
- **Layout/grade:** Resolve Cape Kidnappers cliff/transition and steep neighboring grades, Carnoustie hotel and Pebble Lodge overlap with other reserved holes, single sea datum, and Parkland #9→10 elevated access. Preserve original hole slopes.

## Links

[Routing map](links-coastal-map.png) · [Editable routing](links-routing.json) · [Terrain archive](links-survey-terrain.zip) · [Vertical audit](links-vertical-audit.json)

| # | Source ID | Elevation | Aerial | Photo refs | Special gates |
| ---: | --- | --- | --- | ---: | --- |
| 1 | machrihanish-01 | Fine survey | Provider reference | 1 | Architecture fit |
| 2 | lahinch-04 | Fine survey | GeoTIFF | 1 | Grade |
| 3 | royal-dornoch-14 | Fine survey | Provider reference | 2 | fairway, Grade |
| 4 | cape-kidnappers-15 | Fine survey | GeoTIFF | 3 | Grade |
| 5 | royal-troon-08 | Fine survey | Provider reference | 2 | Grade |
| 6 | royal-county-down-09 | Fine survey | GeoTIFF | 2 | Architecture fit |
| 7 | ballybunion-11 | Fine survey | GeoTIFF | 2 | tee pads |
| 8 | pebble-beach-07 | Fine survey | GeoTIFF | 1 | Source QA |
| 9 | pebble-beach-08 | Fine survey | GeoTIFF | 2 | Source QA |
| 10 | carnoustie-06 | Fine survey | Provider reference | 1 | Source QA |
| 11 | cabot-cliffs-16 | Fine survey | Provider reference | 2 | Grade |
| 12 | cypress-point-16 | Fine survey | GeoTIFF | 1 | Grade |
| 13 | carnoustie-18 | Fine survey | Provider reference | 1 | Architecture fit |
| 14 | royal-portrush-16 | Fine survey | GeoTIFF | 2 | Source QA |
| 15 | turnberry-10 | Fine survey | Provider reference | 1 | Architecture fit |
| 16 | north-berwick-13 | Fine survey | Provider reference | 1 | Source QA |
| 17 | st-andrews-17 | Fine survey | Provider reference | 2 | Source QA |
| 18 | pebble-beach-18 | Fine survey | GeoTIFF | 2 | Architecture fit |

Practice: bandon-practice-center, bandon-punchbowl. Terrain in practice-terrain.zip; aerials in hole-aerials.zip. Geometry in course routing record.

## Parkland

[Routing map](parkland-coastal-map.png) · [Editable routing](parkland-routing.json) · [Terrain archive](parkland-survey-terrain.zip) · [Vertical audit](parkland-vertical-audit.json)

| # | Source ID | Elevation | Aerial | Photo refs | Special gates |
| ---: | --- | --- | --- | ---: | --- |
| 1 | royal-melbourne-06 | **BLOCKED** | Provider reference | 2 | Fine DTM |
| 2 | pinehurst-2-02 | Fine survey | GeoTIFF | 2 | Source QA |
| 3 | banff-springs-04 | **BLOCKED** | GeoTIFF | 2 | Fine DTM |
| 4 | bethpage-black-04 | Fine survey | GeoTIFF | 2 | Source QA |
| 5 | oakmont-03 | Fine survey | GeoTIFF | 2 | Source QA |
| 6 | merion-18 | Fine survey | GeoTIFF | 1 | Source QA |
| 7 | riviera-06 | Fine survey | GeoTIFF | 2 | Source QA |
| 8 | riviera-10 | Fine survey | GeoTIFF | 2 | fairway |
| 9 | pine-valley-07 | Fine survey | GeoTIFF | 1 | Grade |
| 10 | kawana-fuji-11 | Fine survey | GeoTIFF | 1 | Grade |
| 11 | augusta-11 | Fine survey | GeoTIFF | 2 | Architecture fit |
| 12 | augusta-12 | Fine survey | GeoTIFF | 1 | Source QA |
| 13 | augusta-13 | Fine survey | GeoTIFF | 3 | Source QA |
| 14 | sunningdale-old-10 | Fine survey | Provider reference | 2 | Source QA |
| 15 | crans-sur-sierre-07 | Fine survey | GeoTIFF | 2 | Architecture fit |
| 16 | tpc-sawgrass-17 | Fine survey | GeoTIFF | 2 | Source QA |
| 17 | valderrama-18 | **BLOCKED** | GeoTIFF | 1 | Fine DTM |
| 18 | winged-foot-18 | Fine survey | GeoTIFF | 1 | Source QA |

Practice: augusta-tournament-practice. Terrain in practice-terrain.zip; aerials in hole-aerials.zip. Geometry in course routing record.

