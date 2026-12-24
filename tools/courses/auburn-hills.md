# Auburn Hills Golf Course — Wichita, Kansas

The city-owned Perry Dye course opened in 2001, with an 18-hole par-72 routing between wetlands and residential streets. The city guide describes zoysia tees and fairways, bentgrass greens and the challenging 16th, which serves as the opening view.

## Sources

- Official hole-by-hole scorecard (six listed colours): https://www.golfwichita.com/Pages/AuburnHills.aspx — use its pars, handicap order, hole distances (Black 7,156 yd). The 2026 guide gives slightly different aggregate yardages (Black 7,169 yd), but not hole-by-hole figures. Use the official hole-specific card rather than inferring missing lengths.
- City 2026 Golf Guide, Auburn Hills profile: https://www.wichita.gov/DocumentCenter/View/36684/2026GolfGuide#page=8 — the professional identifies the 16th as a particularly challenging hole; design, turf and standard/family tee descriptions.
- Ground: USGS 3DEP lidar-derived bare-earth elevation exported on a **1 m** NAD83 UTM zone 14N (EPSG 26914) grid from the National Map 3DEPElevation ImageServer. Terrain extends ~3.27 x 1.46 km, sampled to **1.5 m** in the game; no fabricated hill undulations.
- Canopy and roof heights: USGS public-domain KS Statewide B5 2018 EPT lidar, https://usgs-lidar-public.s3.amazonaws.com/KS_Statewide_B5_2018/ept.json , selected intersecting tiles through octree depth 9, retaining highest returns in each one-metre grid cell. Individual trees are approximate crown proxies; unmapped near-course roof outlines are derived from rectangular elevated, nonvegetated patches in the aligned NAIP and laser survey, not arbitrary house placement. The EPT point classification did not label roofs separately, so the footprint mask identifies likely roofs; the laser survey is not a current species/individual-trunk inventory.
- OSM source: https://www.openstreetmap.org/relation/1975329, https://www.openstreetmap.org/api/0.6/map?bbox=-97.52,37.66,-97.48,37.69 (retrieved 23 Dec 2026); golf polygons, numbered hole lines, building footprints, paths, tagged bridges/underpass. OpenStreetMap contributors, ODbL https://www.openstreetmap.org/copyright. The projected feature extraction is preserved in auburn-hills-map.json.
- Georeferenced USGS NAIP aerial imagery, 0.5 m exports from USGSNAIPImagery ImageServer (same local grid): visual check of greens, tees, thin fairway corridors, tree/pond relationships, residential context, range, clubhouse and cart staging. Underlying aerial imagery is not bundled.
- Horizon: AWS Terrain Tiles (Terrarium).

## Layout and limitations

The five conventional tee colours (Black, Blue, White, Gold, Red) are placed **inside observed tee platforms**. Many share a plate; their exact day-to-day markers are not known, so matching official length within surveyed pad boundaries gives a useful, repeatable placement. The 90-marker audit is in auburn-hills-tee-qa.csv. The 18th's Gold and Red advertised distances are shorter than any mapped or visually identifiable dedicated forward pad; both use the actual forward teeing ground, not a fabricated platform. The silver/family tees (Gold Family and Blue Family shown in 2026 city guide) are omitted because their physical daily markers cannot be distinguished confidently from the fairways. 
Every measured putting surface corresponds to a mapped green; three additional practice greens, the broad north-facing range and cart staging area near the clubhouse are included. The range is broad mown rough rather than a regulation striped fairway; avoid a false continuous fairway polygon through the surveyed row of peripheral trees. Range target flags are practical distance markers rather than claimed measured flags.
Natural hazards, cart paths and the actual tunnel under S 135th Street W are included, with the surveyed portal ground and road deck preserved. The precise interior tunnel cross-section and bridge railings are approximations; the earth is only carved within the mapped passage, since lidar sees the road above the tunnel rather than the ground under it. Houses and clubhouse architecture use the game’s proxy models. No private yards are treated as intentionally playable golf.
October 21, 2025 city board minutes mention a proposed fill/regrade of a nonfunctional bunker on the 16th (https://www.wichita.gov/AgendaCenter/ViewFile/Minutes/_10212025-2941#page=3). The current sourced aerial shows sand flanking the hole; later completion was not confirmed. Retain the observed hazard instead of assuming construction occurred.

## Reproduction

Use the dependencies listed by tools/fetch_course.py (numpy, scipy, rasterio, pyproj, shapely, pyarrow, laspy, lazrs, pillow). 
Create a survey directory and work from it. Run tools/courses/auburn_hills_fetch.py to export the exact DEM and NAIP windows. Save the OSM extract as auburn.osm, and download the public root EPT hierarchy:

```sh
curl -fL 'https://www.openstreetmap.org/api/0.6/map?bbox=-97.52,37.66,-97.48,37.69' -o auburn.osm
curl -fL 'https://usgs-lidar-public.s3.amazonaws.com/KS_Statewide_B5_2018/ept-hierarchy/0-0-0-0.json' -o hierarchy.json
python /path/to/golfgame/tools/courses/auburn_hills_lidar.py
python /path/to/golfgame/tools/courses/auburn_hills_map.py
# After the config creates its 1m aerial mosaic, auburn_hills_roofs.py can refresh the
# supplemental residential outlines; the checked-in auburn-hills-roofs.json is used as-is.
```

The final map and QA CSV are already present in the repository, so the last (map regeneration) step is only needed to refresh the imported outlines. Copy those refreshed files from the survey directory to tools/courses as appropriate, not the imagery or raw LAS. Set AUBURN_HILLS_SURVEY to the working survey directory and run:

```sh
AUBURN_HILLS_SURVEY=/path/to/survey python tools/fetch_course.py auburn-hills
COURSE=auburn-hills npm test
npm run assets:menu
```

Use the menu renders workflow for the course view, golfer and thumbnail, and capture the 16th at player-ground height (not aerial only).
