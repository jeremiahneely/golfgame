# Cape Kidnappers, Hawke's Bay, Aotearoa New Zealand

Tom Doak's 18-hole Cape Kidnappers. Five sets of tees, 71 par, practice range,
chipping and putting greens, woolshed clubhouse, three mapped ravine bridges,
the coastal cliffs and the actual pasture and woodland terrain. Opening
scenic hole 15 (Pirate's Plank). Golf carts are available in real life.

## Data and references

* Toitū Te Whenua Land Information New Zealand: [1 m national elevation
  model](https://registry.opendata.aws/nz-elevation/) and corresponding
  1 m surface model, EPSG:2193; attribution CC BY 4.0. Blocks BK39/BK40.
* Hawke's Bay Regional Council / Woolpert / LINZ:
  [2025–26 aerial imagery](https://registry.opendata.aws/nz-imagery/),
  RGB 20 cm, CC BY 4.0. A 50 cm mosaic was used to cross-check holes,
  paths, fairways, tee pads, woodland and ravine bridge placement. The
  actual orthophotography is not distributed in this game.
* OpenStreetMap contributors: [ODbL](https://www.openstreetmap.org/copyright)
  mapped routing, tees, fairways, greens, bunkers, paths and buildings.
  Filtered map snapshot dated 2026-12-23 is included. The course rendering
  is a derived representation, not an official resort product.
* [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) Terrarium
  regional terrain for the distant horizon, elevations sampled at zoom 10,
  12 and 14; native LINZ terrain overrides covered local cells.
* [Official resort golf](https://www.rosewoodhotels.com/en/cape-kidnappers/experiences/golf),
  [Doak Golf](https://doakgolf.com/courses/cape-kidnappers),
  [practice facilities](https://www.robertsonlodges.com/cape-kidnappers/practice-facilities),
  [course reference](https://www.robertsonlodges.com/cape-kidnappers/the-course),
  [2024 resort golf fact sheet](https://www.rosewoodhotels.com/content/dam/rosewoodhotels/property/rosewood-cape-kidnappers/en/documents/RWNCK_Cape%20Kidnappers%20Golf%20Fact%20Sheet_2024.pdf),
  [Golfify scorecard](https://www.golfify.io/courses/cape-kidnappers-golf-club)
  and [GolfTraxx yardages](https://golftraxx.com/scorecard?course_name=Cape+Kidnappers&static=true&zipcode=NEW+ZEA).
  Resort photography was reference only, not copied.

## Reconstruction and limitations

The course grid samples native 1 m bare-earth terrain at 1.8 m spacing.
Coastal water, steep rock and vegetation use the measured terrain rather
than artificial hills. All playable areas are mapped and surveyed. The
mapped tee pads are gently graded locally for play; greens retain surveyed
contours. Markers/pins are representative positions, not daily resort
locations. Blue tees measure 7,162 yd vs the 2024 published 7,187 yd
(0.35% difference). Some yardages and women's tees have changed or share
pads; #7 Yellow shares Red's mapped pad (313 yd; GolfTraxx older 276,
Golfify 318); #10 and #13 forward markers were inferred from aerial pads.
The four pin choices are game placements. No survey of current daily pin or
green speed was available. Vegetation uses 3,133 surveyed canopy proxies;
existing game species serve as visual surrogates for native scrub and mixed
woodland. No trees are randomly placed on fairways. The clubhouse's barn
shape follows the footprint and reference photos, not architectural
drawings. Bridge decks use mapped endpoints and measured adjacent elevation.
Horizon tiles have some high-zoom gaps filled by lower-zoom measurements.

## Regenerate

Use Python (numpy, scipy, rasterio, shapely, pyproj, Pillow) and GDAL.
From a separate input directory:

```sh
export GDAL_DISABLE_READDIR_ON_OPEN=EMPTY_DIR CPL_VSIL_CURL_ALLOWED_EXTENSIONS=.tiff
root=https://nz-elevation.s3.ap-southeast-2.amazonaws.com/new-zealand/new-zealand
for kind in dem dsm; do
  gdalwarp -overwrite -te 1944800 5600700 1949400 5605200 -tr 1 1 -tap -r near -co COMPRESS=DEFLATE -co PREDICTOR=3 -co TILED=YES -dstnodata -9999 "/vsicurl/$root/${kind}_1m/2193/BK39.tiff" "/vsicurl/$root/${kind}_1m/2193/BK40.tiff" "cape-${kind}-1m.tif"
done
root=https://nz-imagery.s3.ap-southeast-2.amazonaws.com/hawkes-bay/hawkes-bay_2025-2026_0.2m/rgb/2193
gdalwarp -overwrite -te 1945900 5601400 1948400 5604200 -tr .5 .5 -t_srs EPSG:2193 -r bilinear -co COMPRESS=DEFLATE -co TILED=YES -co PREDICTOR=2 "/vsicurl/$root/BK39_5000_0510.tiff" "/vsicurl/$root/BK39_5000_0610.tiff" "/vsicurl/$root/BK40_5000_0501.tiff" "/vsicurl/$root/BK40_5000_0601.tiff" aerial.tif
python /path/to/repo/tools/courses/cape_kidnappers_horizon.py
python /path/to/repo/tools/courses/cape-kidnappers.py "$PWD"
```

Run `npx vitest run --maxWorkers=1 test/cape-kidnappers.test.ts`.
The targeted tests audit all 90 tee surfaces and launch corridors, all pins,
practice areas, solid clubhouse and three ravine bridges. Every tee is
tested through the actual Caddie/ball model with four seeded launches and
a straight reference shot. The genuine cliff/ravine hazards remain.
