"""Winged Foot Golf Club, West Course, Mamaroneck, New York: A. W. Tillinghast, 1923, restored by Gil Hanse and Jim Wagner in 2017.

Points are metres east and south of UTM 18N (604850, 4535300): x to the right, y down on a map with north up. The frame of the game is the same.
The East Course shares the grounds, so its greens, fairways and bunkers are drawn too. `winged-foot-west.md` says what is measured and what is guessed.
"""
import math

import numpy as np, shapely, shapely.ops

E0, N0 = 604850, 4535300

# par, stroke index, lengths from the Blue, Black, White and Green tees, green, corners of the line of play, and a point in each teeing ground.
CARD = [
    (4, 3, (451, 429, 405, 386), (74, 6), [(117, 170)], [(106, 353), (105, 371), (104, 400)]),
    (4, 9, (475, 404, 375, 349), (120, -418), [(90, -255)], [(127, -3), (123, -68), (117, -105)]),
    (3, 11, (243, 218, 192, 169), (178, -620), [], [(149, -398), (152, -420), (155, -444), (145, -468)]),
    (4, 7, (461, 428, 415, 361), (-101, -892), [(35, -742)], [(122, -564), (92, -625)]),
    (5, 5, (516, 497, 484, 472), (113, -483), [(-21, -637)], [(-125, -860), (-137, -834), (-116, -812)]),
    (4, 13, (321, 321, 313, 296), (-121, -639), [(-45, -546)], [(90, -437), (83, -429), (72, -453)]),
    (3, 17, (167, 159, 148, 133), (-74, -451), [], [(-150, -564)]),
    (4, 1, (493, 471, 423, 380), (70, -78), [(21, -287), (57, -132)], [(-118, -462), (-86, -422), (-35, -378)]),
    (5, 15, (572, 513, 458, 433), (70, 380), [(47, 110), (57, 270)], [(10, -129), (7, -101), (5, -81), (3, -61), (26, -87), (35, -13), (33, -36), (30, 11)]),
    (3, 14, (194, 187, 180, 169), (-165, 617), [], [(-32, 510), (-32, 536), (-50, 547)]),
    (4, 12, (384, 376, 369, 311), (-186, 252), [], [(-205, 598), (-201, 536), (-211, 503)]),
    (5, 6, (633, 562, 511, 450), (-214, -209), [(-201, 118), (-175, -30)], [(-272, 350), (-255, 289), (-242, 244), (-220, 192)]),
    (3, 16, (219, 210, 201, 182), (-248, -31), [], [(-246, -198), (-246, -222), (-158, -209), (-239, -166)]),
    (4, 10, (452, 416, 374, 348), (-357, -345), [(-297, -208)], [(-292, 51), (-292, 19), (-290, -21), (-287, -48)]),
    (4, 4, (426, 414, 396, 371), (-366, -616), [(-400, -480)], [(-404, -235), (-403, -259), (-402, -280), (-396, -310)]),
    (5, 18, (490, 460, 436, 414), (-232, -271), [(-331, -480), (-310, -388)], [(-315, -691), (-319, -642), (-318, -664), (-321, -623), (-337, -595)]),
    (4, 2, (469, 442, 428, 404), (-116, 107), [(-128, -100)], [(-220, -345), (-213, -301), (-201, -273), (-183, -250)]),
    (4, 8, (460, 430, 414, 391), (-25, 463), [(-138, 270), (-110, 356)], [(-156, 82), (-152, 117), (-150, 144)]),
]
NAMES = ['Genesis', 'Elm', 'Pinnacle', 'Sound View', 'Long Lane', 'El', 'Babe-in-the-Woods', 'Arena', 'Meadow', 'Pulpit', 'Billows', 'Cape', 'White Mule', 'Shamrock', 'Pyramids', "Hells' Bells", 'Well-Well', 'Revelations']


def ring(*p): return [list(q) for q in p]
# What the map leaves out: the 4th green, and bunkers there and in the short-game area, all from the shapes of the 2018 survey, flown after the restoration
# (the aerial photograph still shows the old ones); and the practice range on the field beside the car park.
GREEN4 = [[-114.0, -899.0], [-120.7, -892.1], [-120.7, -891.2], [-118.1, -885.2], [-112.2, -879.7], [-103.9, -877.0], [-97.1, -872.6], [-90.1, -872.7], [-86.2, -877.8], [-86.6, -885.3], [-91.0, -893.5], [-96.1, -900.4], [-96.7, -901.7], [-98.8, -903.8], [-99.1, -904.8], [-99.1, -906.4], [-100.3, -907.8], [-104.2, -907.3]]
SURVEYED = [[(-96.6, -907.3), (-97.6, -905.1), (-97.5, -904.6), (-95.2, -902.6), (-94.9, -901.5), (-92.2, -898.3), (-90.8, -897.5), (-89.4, -897.4), (-88.1, -896.5), (-88.0, -893.8), (-86.9, -891.1), (-84.6, -889.1), (-83.5, -886.3), (-82.1, -884.7), (-79.8, -883.5), (-78.4, -883.5), (-76.2, -884.9), (-75.6, -887.3), (-76.1, -889.9), (-79.8, -893.4), (-81.2, -896.1), (-82.3, -896.9), (-82.7, -898.1), (-83.9, -899.1), (-84.1, -900.1), (-85.8, -901.4), (-86.1, -902.5), (-88.3, -904.4), (-88.7, -905.3), (-90.5, -906.9), (-91.5, -907.2), (-92.2, -908.0), (-94.2, -908.4)], [(-111.1, -873.7), (-111.5, -873.1), (-111.4, -871.1), (-110.2, -870.1), (-109.8, -868.9), (-107.8, -867.2), (-106.6, -865.7), (-104.4, -865.5), (-103.2, -866.5), (-103.0, -867.2), (-103.5, -868.8), (-104.6, -870.4), (-104.9, -871.6), (-106.9, -873.8), (-107.9, -874.1), (-108.5, -874.9), (-109.1, -875.0)], [(122.2, 530.4), (121.6, 531.9), (122.0, 533.9), (123.3, 534.9), (123.6, 536.0), (126.4, 539.3), (128.7, 539.5), (130.3, 538.3), (131.5, 535.6), (131.1, 529.5), (131.5, 528.8), (132.0, 526.6), (134.0, 524.8), (134.0, 523.7), (133.3, 522.4), (132.6, 522.0), (130.6, 522.2), (128.6, 524.0), (128.1, 525.6), (126.6, 527.3), (125.0, 528.0), (123.6, 529.8)], [(153.2, 532.8), (153.0, 534.3), (155.4, 538.9), (155.5, 540.7), (156.1, 541.5), (156.7, 544.3), (157.6, 544.7), (158.4, 545.8), (158.9, 546.0), (162.7, 546.0), (163.6, 545.1), (164.8, 545.0), (165.3, 544.6), (166.3, 541.8), (166.0, 539.3), (165.0, 536.4), (165.0, 534.3), (164.4, 532.6), (163.8, 531.4), (162.7, 530.8), (162.1, 530.0), (162.4, 526.0), (161.6, 524.7), (159.3, 523.8), (157.3, 525.3), (156.8, 527.4), (154.6, 528.3), (154.2, 529.1), (154.0, 531.5)]]
RANGE_TEE = ring((166, 331), (191, 340), (188, 347), (163, 338))
RANGE_FIELD = ring((165, 326), (188, 334), (200, 300), (186, 240), (166, 180), (146, 180), (146, 240), (155, 290))

# The creek that curls round the 6th green and runs down the left of the 15th, from the map. It falls as it goes, so it is cut into short pieces, each with a level of its own.
CREEKS = [[(-179, -778), (-183, -756), (-165, -731), (-147, -718), (-135, -689), (-131, -682), (-143, -678), (-143, -667), (-148, -651), (-158, -642), (-143, -634), (-137, -626), (-150, -615), (-159, -602), (-167, -586)],
          [(-233, -594), (-245, -587), (-258, -578), (-269, -565), (-295, -558), (-321, -560), (-343, -544), (-353, -534), (-381, -527), (-411, -524), (-428, -526), (-423, -499), (-441, -484), (-477, -481)]]
def pieces(line, step=14, half=1.1):
    way = shapely.LineString(line); n = max(1, round(way.length / step)); out = []
    for i in range(n):
        part = shapely.ops.substring(way, way.length * i / n, min(way.length, way.length * (i + 1) / n + .8))
        out.append([(round(x, 2), round(y, 2)) for x, y in list(part.buffer(half, cap_style='flat').exterior.coords)[:-1]])
    return out


ADDED = dict(green=[GREEN4], bunker=SURVEYED, tee=[RANGE_TEE], fairway=[RANGE_FIELD], water=[p for line in CREEKS for p in pieces(line)])


# The clubhouse stands along its drive, 38.5 degrees off the grid: u runs toward the entrance at the north-east end and v out to the drive; the terrace and the 18th are at -v.
TURN = .672
def house(u, v): return (round(40 + u * math.cos(TURN) + v * math.sin(TURN), 2), round(476 - u * math.sin(TURN) + v * math.cos(TURN), 2))
def solid(u0, u1, v0, v1, high, kind='clubhouse'): return dict(outline=[house(u, v) for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))], above=high, kind=kind, hidden=True)
HOUSE = [solid(-39, -9, 3.5, 17.5, 8), solid(-11, 8, -1, 13, 9), solid(8, 20, 4, 16.2, 8), solid(-31.5, -20, -7, 28.5, 8), solid(18.5, 31, -3.5, 25, 10), solid(20.5, 29, 25, 29, 4.7), solid(17, 30.6, -17, -3.5, 5.5), solid(25, 32, 6, 16, 8),
         solid(32, 37.5, 7, 15, 5), solid(-20, -13.5, -7, 3.6, 3.6), solid(-51, -39, 6.5, 14.5, 4), solid(-71, -51, .2, 16.2, 4)]


def teeing():
    """The mapped teeing grounds, read from the fetch's cache once there is one."""
    import os
    from pathlib import Path
    from pyproj import Transformer
    f = Path(os.environ.get('COURSE_CACHE', '/tmp/course-cache')) / 'winged-foot-west/land.npy'
    if not f.exists(): return None
    t = Transformer.from_crs(4326, 26918, always_xy=True); out = []
    for r in np.load(f, allow_pickle=True):
        if r is None or r['class'] != 'tee': continue
        g = shapely.from_wkb(r['geometry'])
        for p in getattr(g, 'geoms', [g]):
            if p.geom_type == 'Polygon': e, n = t.transform(*np.array(p.exterior.coords)[:, :2].T); out.append(shapely.Polygon(np.c_[e - E0, N0 - n]))
    return out


def tees():
    """Where each set of markers stands: on the hole's own teeing grounds, at the card's distance along the line of play."""
    grounds = teeing(); out = []
    for number, (_, _, card, green, line, spots) in enumerate(CARD, 1):
        if grounds is None: out.append([spots[min(i, len(spots) - 1)] for i in range(4)]); continue
        mine = {i: g for i, g in enumerate(grounds) if any(g.distance(shapely.Point(p)) < 2 for p in spots)}
        way = [*line, green]; rest = sum(math.dist(a, b) for a, b in zip(way, way[1:])); row = []
        cells = [(x, y, g.exterior.distance(shapely.Point(x, y))) for g in mine.values() for x in np.arange(g.bounds[0], g.bounds[2], .5) for y in np.arange(g.bounds[1], g.bounds[3], .5) if g.buffer(-1).contains(shapely.Point(x, y))]
        for yards in card:
            x, y, _ = min(cells, key=lambda c: abs(math.dist(c[:2], way[0]) + rest - yards * .9144) - .25 * min(c[2], 3) + sum(20 for q in row if .1 < math.dist(q, c[:2]) < 1)); row.append((round(float(x), 2), round(float(y), 2)))
            off = (math.dist((x, y), way[0]) + rest) / .9144 - yards
            if abs(off) > 6: print(f'hole {number}: the {yards} yard tee measures {off:+.0f}')
        out.append(row)
    return out


HOLES = [dict(par=par, index=index, card=card, green=green, tees=row, line=line, exact=True, name=name) for (par, index, card, green, line, _), row, name in zip(CARD, tees(), NAMES)]

# The asphalt of the drive, its ovals and the way to the car parks, which the map calls service roads and the game would pave as cart paths.
DRIVES = [
    [(100.5, 439.0), (259.5, 296.9), (269.3, 288.9), (276.4, 285.2), (290.5, 281.8), (305.0, 283.2), (339.4, 294.9), (360.4, 297.3), (374.3, 296.8), (389.3, 293.8), (402.7, 290.1), (415.6, 283.9), (440.6, 263.9), (450.1, 252.7), (459.9, 236.5), (469.3, 224.7), (489.2, 203.2), (498.9, 191.1)],
    [(-19.2, 597.8), (-29.5, 591.3)],
    [(45.8, 517.0), (48.1, 498.5), (50.2, 490.6), (55.8, 487.9), (62.3, 488.8), (66.3, 492.4), (71.8, 503.7)],
    [(102.1, 445.3), (100.5, 439.0), (90.0, 435.7), (85.6, 434.9), (78.5, 434.8), (73.1, 438.2), (69.5, 442.3), (67.7, 446.9), (68.0, 451.4), (71.2, 459.1)],
    [(71.2, 459.1), (75.2, 464.7), (81.2, 470.2), (84.1, 471.6), (90.6, 472.3), (97.0, 470.0), (102.4, 463.9), (103.2, 457.6), (103.3, 451.3), (102.1, 445.3)],
    [(98.8, 478.8), (102.4, 463.9)],
    [(-15.6, 809.7), (-52.3, 769.1), (-68.2, 744.2), (-99.0, 712.1), (-104.3, 703.1), (-105.9, 697.7), (-106.5, 692.6), (-106.1, 685.9), (-103.8, 679.1), (-98.8, 672.3), (-92.1, 665.8), (-69.0, 647.9), (-36.9, 625.0), (-30.5, 619.4), (-23.9, 609.0), (-17.9, 594.7), (-9.4, 571.8), (-2.9, 557.5), (6.0, 545.0), (16.0, 536.1), (53.8, 512.0), (72.9, 503.2), (85.5, 498.1), (92.8, 493.6), (96.3, 487.1), (98.8, 478.8), (102.1, 473.3), (127.8, 452.3)],
    [(-68.1, 629.8), (-29.5, 591.3)],
    [(-29.5, 591.3), (-38.1, 580.8), (-70.9, 613.7), (-68.1, 629.8)],
]


WAYS = shapely.union_all([shapely.LineString([h[5][0], *h[4], h[3]]) for h in CARD]); shapely.prepare(WAYS)


def species(x, z, height, radius, solid):
    """Oaks, maples and elms of an old parkland; what the survey could not see through is a pine or a spruce. The woods round the edge are thinned."""
    far = WAYS.distance(shapely.Point(x, z))
    if far > 70 and hash((round(x * 10), round(z * 10))) % 100 < (40 if far < 120 else 70): return None
    if radius < 1.2 and height > 9: return None  # poles and wires
    if solid > .8 and height > 5: return 2 if height > 13 else 3
    return 0 if height > 14 else 1


COURSE = dict(
    name='Winged Foot West', place='Mamaroneck, New York',
    blurb='Tillinghast’s toughest: deep bunkers, tilted greens and old trees, with a stone clubhouse behind the last green.',
    order=4, opening=10, epsg=26918, origin=(E0, N0), toward=(E0, N0 + 100), extent=(-500, 520, -960, 830), cell=1.25,
    dem=['1m/Projects/NY_FEMAR2_Central_2018_D19/TIFF/USGS_1M_18_x60y454_NY_FEMAR2_Central_2018_D19'],
    ept=['https://usgs-lidar-public.s3.amazonaws.com/NY_FEMAR2_Central_B1_2018/'], lots=True, min_tree=3, max_tree=36, lone_echoes=1.5, level_tees=True, tee_slide=0, clear_paths=True, detail=45,
    species=[['hardwood-a', 'hardwood-b'], ['elm-a', 'elm-b', 'hardwood-b'], ['pine-a'], ['pine-b']], treeSets=['trees', 'trees-georgia'],
    look=dict(region='woods', forest=True, tint=dict(mown=[.96, 1.1, .92], rough=[.7, .9, .74]), leaf=[.8, .9, .72], sand='#ece3cf', flag='#e8c02c', native=False, reeds=False, birds=True, farTrees=['hardwood-a', 'elm-a', 'hardwood-b'], stars=5),
    teeNames=['Blue', 'Black', 'White', 'Green'], stimp=12.5,
    # Crowns that hung over a tee or stood in the first of the line from it, looking from each one.
    paths=[dict(line=l, width=6, kind='road') for l in DRIVES],
    felled=[(-314, -649), (-414.0, -302.5), (-312.0, -657.5), (-310.0, -661.0), (-309.5, -671.5), (-309.5, -644.5), (-307.5, -628.5), (-163.0, 80.5), (-160.5, 118.0), (-149.0, 71.5), (-147.5, 86.5), (-147.0, 109.5), (-116.5, -533.5), (-75.5, -394.0), (71.5, -467.0), (115.5, 357.0), (132.0, -140.5)],
    add=ADDED, water_classes=('pond',), buildings=HOUSE, paint={p: dict(drop=True) for p in ((54, 471), (45, 480), (28, 497), (10, 513), (-1, 521), (-15, 549), (63, 464))},
    practice=dict(range=dict(tee=(178, 340), toward=(154, 184), width=24, flags=[(60, -9), (100, 9), (140, 0)]), putting=[(135, 389)], chipping=[(120, 496)]),
    credits='Elevation and trees: USGS 3DEP lidar (2018). Aerial checks: USGS US Topo (USDA NAIP). Course outlines, paths and buildings: © OpenStreetMap contributors, Overture Maps Foundation. Horizon: Terrain Tiles, AWS.',
)
