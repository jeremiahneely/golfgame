# Canyon Springs Golf Club, San Antonio, Texas

Opened 1998, designed by Thomas Walker. Par 72, 7,077 yards from the back. `canyon-springs.py` reads `canyon-springs-map.json`; `canyon_springs_survey.py` fetches the lidar.

## Sources
- Ground, trees, rooflines, fences: Texas StratMap 2021 lidar for Bexar and Travis counties (TxGIO, `tnris-data-warehouse.s3.amazonaws.com`).
- Greens, tees, bunkers, fairways, water, cart paths, streets: OpenStreetMap through Overture, which maps this course well.
- Pools, concrete, roof colours, dry grass: USDA NAIP 60 cm aerial photograph, 2022.
- Scorecard and about 30 photographs: GolfPass.

## The houses
| Part | How it is known |
|---|---|
| Place, size, height, roof shape | Fitted to the lidar; the middle error is about 9 cm. 497 houses near the course |
| Roof colour | The aerial photograph |
| Pools | 101, traced from the photograph |
| Garage side | 86 houses whose driveway shows |
| Fences | About 3.3 km, from the lidar. The material is a guess |
| Wall and trim colours (limestone, tan brick, stucco), doors, windows | Guessed: no street photograph was available |

Houses more than about 75 m from the property are plain. Yard trees are sparser than in the photograph far from the course. No names, addresses or owners are stored.

## The 18th
`src/courses/canyon-springs.ts` draws the limestone wall and two waterfalls on the surveyed cliff behind the green. The height of the cliff comes from the lidar; the rock and the fall positions are judged from photographs.

## Estimates and gaps
- The 10th plays about 60 yards short of the card and the 9th about 35: their back tees are not mapped. The 11th and 16th are about 20 short. The others are within about 15. The 10th's Red tee plays 462 yards against 445: the pad nearest that length is under the practice chipping green.
- Not modelled: the longhorn pen, snack shack, the wishing well on the 2nd, and the clubhouse tower.
- Clubhouse menu and prices are invented.
- Conditioning is 3.5 stars, as at Bailey Ranch.
- `bounds` in `canyon-springs-map.json` is widened by hand, 7 m to each side of the cart path, where a path left the mapped property for a few metres. A cart stops at that edge, and the way from the 10th to the 11th was closed. The same goes for a fresh map.
