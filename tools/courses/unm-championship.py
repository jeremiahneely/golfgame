"""The Championship Course at the University of New Mexico, Albuquerque: Robert "Red" Lawrence, 1966, 18 holes on the mesa by the airport.

The map has only the front nine, the 18th and a few tees, so the whole course is traced again from the 2023 photograph in the
USGS topographic map: a classifier taught on the mapped holes found the greens, bunkers, fairways and the edge of the watered
ground everywhere else. unm-championship-outlines.json holds the result.
Tees stand on the level pads that the 2018 lidar shows, each set where its length matches the card. The two back tees out in the
desert, on the 5th and 7th, are watered pads in the photograph.
The water's edge of the ponds is where the lidar has no echo; the brush is every dark spot on bare ground in the photograph.
"""
import json, math
from pathlib import Path

TRACED = json.loads(Path(__file__).with_name('unm-championship-outlines.json').read_text())
POND = ((-154, 80), (-155, 50), (-133, 28), (-119, 5), (-125, -18), (-146, -36))  # middle of the 15th's pond


def species(x, z, height, radius, solid):
    """Black pines keep their needles in the March survey. The great cottonwoods lean over the 15th's pond."""
    # A crown drawn over a tee hides the hole, and the real boxes are cut clear of branches.
    if any(math.dist((x, z), t) < radius + 6 for h in HOLES for t in h['tees']): return None
    if solid > .62: return 1
    if height > 9 and min(math.dist((x, z), p) for p in POND) < 30: return 2
    return 3 if height < 7 else 0


COURSE = dict(
    name='UNM Championship', place='University of New Mexico, Albuquerque',
    blurb='The Lobos\' home course by Red Lawrence: big greens and long par fours over the mesa, high above the valley.',
    order=2.5, opening=15, epsg=26913,                            # UTM zone 13N, metres
    origin=(351000.0, 3878250.0), toward=(351000.0, 3878350.0),   # north up, so x is east and z is south
    extent=(-440, 460, -960, 780), cell=1.25,
    clear={n: 3 for n in range(1, 19)},
    dem=['1m/Projects/NM_MRCOG_2018_C20/TIFF/USGS_1M_13_x35y388_NM_MRCOG_2018_C20'],
    ept=['https://usgs-lidar-public.s3.amazonaws.com/NM_MRCOG_B1_2018/'],
    teeNames=['Lobo', 'Gold', 'Blue', 'White', 'Silver'], stimp=10.5, lots=True,
    species=[['elm-a', 'elm-b', 'cottonwood'], ['pine-a', 'pine-b'], ['cottonwood-broad', 'cottonwood-vase'], ['elm-b']], treeSets=['trees', 'trees-cottonwood'],
    look=dict(stars=4, region='desert', bareEdge=True, reeds=False, sand='#d0b49d', season='autumn', balloons=True),
    windFrom=10,
    add={k: TRACED[k] for k in ('green', 'bunker', 'fairway', 'tee', 'turf', 'waste', 'water')},
    drop=TRACED['drop'], paths=TRACED['paths'], shrubs=TRACED['shrubs'],
    # The range runs west from terraced tees below the clubhouse. Of the greens beside the 1st tee two are for putting, and the small one with the bunker for chipping.
    practice=dict(range=dict(tee=(135, 425), toward=(-165, 405), width=84, flags=[(75, -10), (100, 14), (150, -18), (200, 12), (250, -10), (300, 8)]), putting=[(197, 447), (158, 479)], chipping=[(171, 437)]),
    paint={(232, 476): dict(kind='clubhouse', wall='#c4a98a', roofColour='#dcdcd8', trim='#6a4a38'), (268, 429): dict(kind='pavilion', wall='#c4a98a', roofColour='#d9cfba', trim='#6a4a38'), (194, 510): dict(kind='shed', wall='#b89c80', roofColour='#a98f78', trim='#6a4a38')},
    credits='Elevation and trees: USGS 3DEP. Course outlines traced from a USGS aerial photograph (2023). Buildings and roads: © OpenStreetMap contributors, Overture Maps Foundation. Horizon: Terrain Tiles, AWS.',
)

# Pars, men's stroke indexes and yardages are from the club's scorecard as listed by GolfPass. The sixth set of tees, Cherry, is left out.
HOLES = [
    dict(par=5, index=11, card=(544, 535, 527, 506, 489), green=(134.2, -78.0), tees=((192.0, 397.7), (192.0, 389.5), (192.0, 382.2), (195.0, 363.1), (195.0, 347.5)), line=[(203, 247), (225, 145), (186, 18)], exact=True),
    dict(par=4, index=13, card=(454, 432, 422, 397, 372), green=(-113.7, -435.6), tees=((98.2, -88.0), (86.9, -105.1), (82.0, -112.9), (72.8, -133.8), (53.6, -151.4)), line=[(25, -254), (-17, -339), (-68, -407)], exact=True),
    dict(par=3, index=17, card=(163, 154, 147, 141, 136), green=(-86.2, -537.2), tees=((-211.9, -457.2), (-205.3, -462.3), (-200.2, -466.2), (-196.0, -469.5), (-192.2, -472.4)), line=[], exact=True),
    dict(par=4, index=15, card=(376, 363, 357, 349, 342), green=(53.5, -816.9), tees=((-153.8, -555.3), (-148.3, -565.9), (-145.8, -570.9), (-142.4, -577.4), (-139.6, -583.0)), line=[(-90, -670), (-52, -743), (16, -802)], exact=True),
    dict(par=4, index=3, card=(492, 459, 413, 404, 370), green=(13.6, -426.5), tees=((112.4, -859.8), (105.3, -828.7), (90.0, -791.0), (89.4, -789.7), (69.7, -756.6)), line=[(38, -662), (14, -570)], exact=True),
    dict(par=4, index=5, card=(428, 414, 404, 386, 315), green=(147.1, -798.3), tees=((78.2, -414.5), (80.0, -426.2), (81.3, -435.3), (82.0, -451.7), (95.9, -516.1)), line=[(93, -535), (114, -662), (135, -747)], exact=True),
    dict(par=4, index=1, card=(520, 483, 460, 425, 375), green=(169.1, -413.0), tees=((239.0, -882.4), (226.7, -843.5), (223.8, -829.5), (193.6, -798.7), (223.3, -749.1)), line=[(203, -705), (186, -603), (169, -458)], exact=True),
    dict(par=3, index=9, card=(267, 251, 231, 170, 139), green=(207.4, -173.1), tees=((242.9, -413.5), (223.7, -402.0), (223.7, -383.7), (242.3, -324.6), (239.2, -296.2)), line=[], exact=True),
    dict(par=5, index=7, card=(606, 580, 573, 549, 474), green=(226.7, 392.8), tees=((225.6, -116.6), (231.9, -94.9), (236.4, -89.9), (273.7, -80.6), (292.5, -14.4)), line=[(301, 35), (331, 111), (305, 205), (263, 324)], exact=True),
    dict(par=4, index=2, card=(517, 480, 456, 451, 407), green=(-207.1, 688.1), tees=((187.6, 491.1), (156.3, 508.1), (143.4, 525.9), (140.5, 529.5), (125.9, 573.2)), line=[(63, 617), (-35, 691), (-150, 682)], exact=True),
    dict(par=3, index=16, card=(220, 207, 189, 155, 144), green=(-293.7, 532.5), tees=((-260.6, 725.5), (-258.9, 718.5), (-255.2, 701.0), (-276.1, 673.1), (-277.8, 663.2)), line=[], exact=True),
    dict(par=4, index=10, card=(402, 393, 385, 378, 326), green=(-307.7, 185.3), tees=((-225.5, 539.8), (-228.0, 531.9), (-230.2, 524.8), (-231.6, 520.4), (-253.0, 475.9)), line=[(-274, 426), (-290, 375), (-302, 239)], exact=True),
    dict(par=4, index=4, card=(508, 458, 443, 388, 374), green=(-274.4, -260.4), tees=((-270.0, 199.5), (-268.0, 157.3), (-268.0, 143.4), (-268.0, 93.1), (-268.0, 80.2)), line=[(-277, -8), (-285, -110), (-281, -220)], exact=True),
    dict(par=5, index=6, card=(579, 557, 536, 508, 497), green=(-219.4, 217.8), tees=((-218.5, -309.5), (-241.8, -285.7), (-228.5, -268.7), (-220.6, -244.0), (-220.1, -239.5)), line=[(-204, -122), (-196, -50), (-217, 154)], exact=True),
    dict(par=4, index=8, card=(360, 349, 341, 336, 274), green=(-112.6, -60.3), tees=((-177.9, 240.1), (-173.3, 231.0), (-170.8, 224.1), (-169.5, 220.4), (-153.5, 164.6)), line=[(-141, 133), (-120, 60), (-81, 5)], exact=True),
    dict(par=3, index=18, card=(198, 196, 184, 178, 153), green=(-174.3, -277.6), tees=((-94.9, -114.9), (-94.7, -117.4), (-93.6, -130.1), (-93.1, -135.5), (-112.1, -152.3)), line=[], exact=True),
    dict(par=4, index=14, card=(377, 368, 358, 343, 301), green=(-52.3, -103.9), tees=((-220.3, -368.5), (-213.4, -364.2), (-205.5, -359.4), (-193.8, -352.2), (-162.6, -329.8)), line=[(-107, -288), (-51, -220), (-43, -143)], exact=True),
    dict(par=5, index=12, card=(544, 522, 487, 475, 422), green=(154.0, 333.1), tees=((-19.7, -84.8), (-25.2, -64.7), (-43.5, -30.9), (-39.0, -20.5), (-25.4, 26.8)), line=[(-22, 95), (33, 205), (93, 265), (152, 286)], exact=True),
]


def grade_tees(heights, gx, gz):
    """Level the three mapped tee pads on hole 6, preserving their separate elevations.

    Lobo, Gold and Blue share one pad; White and Silver each have their own.
    Extend the plateau just past the mown boundary for grid interpolation, then
    feather to the surveyed terrain by six metres. No tee markers are moved.
    """
    import numpy as np

    for index in (13, 14, 15):
        outline = np.asarray(TRACED['tee'][index], dtype=float)
        lo, hi = outline.min(axis=0) - 6, outline.max(axis=0) + 6
        keep = (gx >= lo[0]) & (gx <= hi[0]) & (gz >= lo[1]) & (gz <= hi[1])
        x, z = gx[keep], gz[keep]
        inside = np.zeros(x.shape, dtype=bool)
        distance = np.full(x.shape, np.inf)
        for a, b in zip(outline, np.roll(outline, -1, axis=0)):
            dx, dz = b - a
            if dx == 0 and dz == 0:
                continue
            t = np.clip(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1)
            distance = np.minimum(distance, np.hypot(x - a[0] - t * dx, z - a[1] - t * dz))
            if dz != 0:
                inside ^= ((a[1] > z) != (b[1] > z)) & (x < a[0] + (z - a[1]) * dx / dz)
        distance[inside] = 0
        level = float(np.median(heights[keep][inside]))
        mix = np.clip((6 - distance) / 4, 0, 1)
        mix = mix * mix * (3 - 2 * mix)
        heights[keep] = heights[keep] * (1 - mix) + level * mix
