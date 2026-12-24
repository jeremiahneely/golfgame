# Bailey Ranch Golf Club, Owasso, Oklahoma

Opened 1993, designed by Bland Pittman. Par 72, 6,726 yards from the back. Everything is in `bailey-ranch-map.json`, which `bailey-ranch.py` reads.

## Sources
- Ground, trees, rooflines, fences: USGS 3DEP lidar, OK_Woodward_UTM15, blocks B3 and B6, flown 2016 (1 m ground model and point cloud).
- Greens, tees, bunkers, fairways, lakes, pools, concrete, roof colours, dry grass: USDA NAIP aerial photograph, 60 cm, 2021.
- Building outlines, some paths and lakes: Overture and OpenStreetMap.
- Six photographs from golf reviews (greens of the 8th, 12th, 16th and 17th among them) for the flags, rail fences, sleeper wall and tall grass.

## The houses
611 buildings, 572 of them houses, stand beside the course or in sight of it.

| Part | How it is known |
|---|---|
| Place, size, height, every ridge, hip, gable and valley | Fitted to the lidar; the middle error is 5 cm |
| Roof colour | The aerial photograph |
| Garage side | The driveway in the photograph, on 215 houses. On the others no garage is drawn |
| Front and back doors | Guessed: front toward the street, glass doors toward the course |
| Brick, wall and trim colours, windows, chimneys left out | Guessed: no street photograph was available |
| Fences | 1,471 runs, about 20 km, from the lidar. Below 1.4 m they are drawn as open rails, as the photographs show along the holes; above it as boards. Which material each one really has is a guess |
| Pools | 81, one of them drawn by hand and the rest traced from the photograph |

The survey is from 2016 and the photograph from 2021. A house built since is missing, and about 600 trees and echoes of wires that the photograph does not show were left out.

One garden, left of the 2nd, was filled in by hand at the owner of the game's request: `cover` and `grill` on its house, and the last entries of `pools` and `paving`. Its brick, slim patio posts, pool with cut corners, and the bushes and low hedges round it (`bushes`) follow the photographs of a public sale listing from 2022; the aerial photograph and the lidar place the pool and the patio roof. Distances between them are judged by eye, and the grill was asked for. Two short runs of fence that crossed the patio were left out.

No names, addresses or owners are stored.

## Estimates
- The back tees of the 14th and 15th, and the outline of the small putting green.
- The 2nd and 3rd play 10 to 20 yards short of the card. The other holes are within 10 yards of it.
- The sleeper wall stands at the 17th green, the one green where the ground drops straight into the lake; its height comes from the lidar.
- Two pylons and the poles of the power line stand where the lidar has them. Their shape is a guess.
