# Bandon Preserve

13 par-3 holes, par 39. Bill Coore and Ben Crenshaw, opened 2012. This course shares
the resort practice center and the original Bandon Dunes metre frame. It is walking-only.

## Survey and routing

* Ground and highest surface: Oregon DOGAMI 3-foot lidar mosaics, exported in UTM
  zone 10N on a 1 m grid by the shared `bandon_resort_export.py`. Primarily the 2020 North project with 2009 fallback. Different mosaic cells
  can originate from different survey vintages; the present surfaces may not agree
  exactly with the map or today's pin/tee locations.
* Map: [OpenStreetMap](https://www.openstreetmap.org/way/674855473), ODbL. Extract
  from the OSM 0.6 map service, bbox -124.400,43.178,-124.387,43.195 on 2026-12-23.
  Each of the 13 numbered hole ways supplies the actual direction of play. The outline
  tagged Bandon Preserve follows the tightly mown turf; additional map outlines supply
  all greens, bunker shapes, neighboring courses, and paths and buildings. The 4th/7th
  greens are mapped as adjacent surfaces but form a single L-shaped double green, so
  they are merged. The shared practice center geometry traces USDA/USGS photography
  used for the existing Bandon Dunes course in the repository.
* Source map: `bandon-preserve-map.json` records the converted outlines, official card,
  tee choices, and boundary. Back tee distances: 134, 150, 87, 118, 142, 131, 147, 63,
  134, 120, 142, 132, 109 yd. Front: 90, 93, 65, 83, 95, 77, 119, 40, 88, 93, 95,
  108, 75 yd. The exact pad locations are inferred within mown areas where OSM does
  not have individual tees. Stroke indexes are hole order on this unrated short course.
* Current pin positions, green speeds, tree species, near-ground vegetation heights,
  and bunker finishing are estimates. Short turf and gorse/marram dune rough are
  distinguished with mapped turf and the measured lidar canopy; the ocean penalty
  area and exposed beach follow the low coastal survey. The shore below the toe of
  the bluff is not a surveyed underwater surface.

## Reference checks

* [Official resort course overview](https://bandondunesgolf.com/golf/golf-courses/bandon-preserve-golf-course/).
* [Published front/back card and Jon Cavalier's hole-by-hole photos](https://geekedongolf.com/2016/01/bandon-preserve-course-tour-by-jon-cavalier/).
  These confirm the L-shaped 4/7 double green, the 8th's short punchbowl, the 9th's
  westward ocean view, the 7th's blind uphill approach and the roll-down possibility
  on the 5th and 13th. The real contours and mapped connecting turf are preserved.
* [Graylyn Loomis's hole-by-hole photos](https://www.graylynloomis.com/bandon-preserve-photo-tour/)
  and [No Laying Up's Preserve course photos](https://nolayingup.com/blog/bandon-experience-bandon-preserve).
  These inform the exposed low windswept pines, strong undulations, narrow mown
  corridors, gold beach grass and dense dark-green gorse. Images are references only,
  not copied into the game.

The mapped starter shack beside hole 1 has a surveyed footprint (OSM way 832457616), approximate roof and trim. It is drawn explicitly because the automatic roof fit excluded its narrow footprint.

The 6th front tee is estimated at the mapped narrow mown strip near the published 77-yard
distance. The original tee point was retained after checking the 2024 aerial and lidar:
moving it east would put it on a steep, unmown dune and moving it back would lengthen
the short tee substantially. The automatic caddie benchmark averaged 6.25 strokes for
this hole because its default lob-wedge suggestion repeatedly finishes short in the
real front bunker; the other twelve holes meet the par benchmark (hole 2 rerun with
a longer timeout). This is a limitation of the caddie's club selection, not an absent
green, blocked route or impossible shot. The genuine bunkers and green relief have
not been softened to improve the benchmark.
