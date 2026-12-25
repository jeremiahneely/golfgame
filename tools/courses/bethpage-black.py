"""Bethpage Black, Farmingdale, New York: A. W. Tillinghast and Joseph Burbeck, 1936, restored by Rees Jones.

Points are given as `at(x, y)`, metres east of 628600 and south of 4513200, UTM 18N, so they read off a map with north up. The frame itself is
turned to face north-east, the way the course runs from the clubhouse.

OpenStreetMap has every green, tee, bunker and fairway of the five courses of the park but numbers no holes. The Black's were found from
the scorecard's lengths and descriptions of each hole, and all eighteen fit: see `bethpage-black.md`.
"""
import math, sys
from pathlib import Path

import numpy as np, shapely

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bethpage_black_survey as survey

E0, N0 = survey.E0, survey.N0
X0, Y0, C = 2500.0, 1250.0, math.sqrt(.5)  # the frame's zero, and how it is turned: ahead is north-east
def at(x, y): x, y = x - X0, y - Y0; return round((x + y) * C, 2), round((y - x) * C, 2)
def back(x, z): return X0 + (x - z) * C, Y0 + (x + z) * C
survey.to_photo = lambda p: shapely.transform(p, lambda a: np.c_[back(a[:, 0], a[:, 1])])
plant = survey.plant

# Teeing grounds of the map, and two more that only the photograph shows.
def pad(x, y, long, wide, turn):
    a = math.radians(turn); return [(x + u * math.cos(a) - v * math.sin(a), y + u * math.sin(a) + v * math.cos(a)) for u, v in ((-long / 2, -wide / 2), (long / 2, -wide / 2), (long / 2, wide / 2), (-long / 2, wide / 2))]
PADS = [pad(2645, 863, 15, 15, 3), pad(2846, 787, 10, 9, 40)]
# The practice green west of the clubhouse, which the map lacks.
CHIPPING = [(1757.5 + 11.5 * math.cos(a / 8 * math.pi), 1916 + 13 * math.sin(a / 8 * math.pi)) for a in range(16)]

# par, stroke index, lengths from the Blue, White and Red tees, green, corners of the line of play, and a point in each teeing ground.
CARD = [
    (4, 8, (430, 429, 426), (2142, 1588), [(2006, 1614)], [(1878, 1823)]),
    (4, 16, (389, 354, 346), (2492, 1434), [(2402, 1578)], [(2243, 1666), (2269, 1655)]),
    (3, 18, (230, 158, 128), (2502, 1621), [], [(2525, 1410), (2523, 1433), (2517, 1463), (2499, 1477), (2499, 1496)]),
    (5, 2, (517, 461, 438), (2792, 1206), [(2682, 1450), (2745, 1290)], [(2532, 1589), (2553, 1566), (2568, 1551), (2582, 1537)]),
    (4, 4, (478, 423, 401), (2826, 834), [(2759, 1035)], [(2739, 1262), (2743, 1243), (2749, 1210), (2735, 1190)]),
    (4, 10, (408, 386, 376), (3115, 1026), [(2945, 935)], [(2846, 787), (2858, 803)]),
    (5, 6, (553, 502, 489), (3353, 669), [(3138, 880), (3190, 775)], [(3191, 1074), (3149, 1064), (3164, 1027)]),
    (3, 14, (210, 191, 152), (3458, 520), [], [(3413, 706), (3418, 691), (3422, 676), (3426, 659)]),
    (4, 12, (460, 385, 293), (3189, 669), [(3275, 518)], [(3513, 446), (3475, 453), (3449, 468), (3375, 512)]),
    (4, 9, (502, 434, 377), (2975, 315), [(3065, 445)], [(3152, 730), (3142, 703), (3134, 674), (3132, 594)]),
    (4, 11, (435, 421, 412), (3063, 673), [(2982, 480)], [(2922, 301), (2928, 322)]),
    (4, 7, (501, 432, 403), (2716, 852), [(2905, 693)], [(3130, 716), (3110, 716), (3079, 717), (3053, 715), (3012, 688)]),
    (5, 3, (608, 554, 472), (2469, 1258), [(2625, 950), (2525, 1110)], [(2709, 763), (2701, 775), (2656, 793), (2645, 863)]),
    (3, 17, (161, 152, 138), (2334, 1381), [], [(2397, 1261)]),
    (4, 1, (478, 430, 417), (2076, 1082), [(2154, 1260)], [(2153, 1517), (2168, 1524), (2178, 1529)]),
    (4, 5, (490, 457, 431), (2154, 1460), [(2065, 1270)], [(1983, 1055), (1993, 1083), (2000, 1104)]),
    (3, 13, (207, 195, 178), (2011, 1447), [], [(2197, 1435), (2200, 1475), (2199, 1495)]),
    (4, 15, (411, 394, 345), (1842, 1767), [(1890, 1610)], [(1965, 1411), (1952, 1448), (1942, 1475), (1972, 1350)]),
]

def tees():
    """Where each set of markers stands: on the hole's own teeing grounds, at the card's distance along the line of play."""
    grounds = [*survey.turf('tee'), *map(shapely.Polygon, PADS)]; out = []
    for number, (_, _, card, green, line, spots) in enumerate(CARD, 1):
        mine = [g for g in grounds if any(g.contains(shapely.Point(p)) for p in spots)]; way = [*line, green]; rest = sum(math.dist(a, b) for a, b in zip(way, way[1:])); row = []
        cells = [(x, y, g.exterior.distance(shapely.Point(x, y))) for g in mine for x in np.arange(g.bounds[0], g.bounds[2], .5) for y in np.arange(g.bounds[1], g.bounds[3], .5) if g.buffer(-1.3).contains(shapely.Point(x, y))]
        if not cells: row = [tuple(spots[0])] * 3  # before the map is fetched
        for yards in card if cells else ():
            x, y, _ = min(cells, key=lambda c: abs(math.dist(c[:2], way[0]) + rest - yards * .9144) - .25 * min(c[2], 3)); row.append((float(x), float(y)))
            off = (math.dist((x, y), way[0]) + rest) / .9144 - yards
            if abs(off) > 6: print(f'hole {number}: the {yards} yard tee measures {off:+.0f}')
        out.append(row)
    return out
HOLES = [dict(par=par, index=index, card=card, green=at(*green), tees=[at(*t) for t in row], line=[at(*p) for p in line], exact=True) for (par, index, card, green, line, _), row in zip(CARD, tees())]
WAYS = shapely.union_all([shapely.LineString([h[5][0], *h[4], h[3]]) for h in CARD]); shapely.prepare(WAYS)

def species(x, z, height, radius, solid):
    """Oaks and hickories, most of them tall. A crown the winter survey could not see through is a white pine, or a cedar if it is low."""
    p = back(x, z); far = WAYS.distance(shapely.Point(p))
    # Deep in the woods nobody sees one trunk behind another.
    if far > 75 and hash((round(x * 10), round(z * 10))) % 100 < (45 if far < 130 else 72): return None
    if radius < 1.2 and height > 9: return None  # poles and wires
    if solid > .78 and height > 5: return 2 if height > 13 else 3
    return 0 if height > 14 else 1

RANGE = [(1797, 2006), (1822, 1998), (1862, 2030), (1905, 2040), (1955, 2046), (1965, 2075), (1966, 2112), (1960, 2156), (1938, 2192), (1908, 2186), (1880, 2160), (1862, 2130), (1845, 2088), (1810, 2062), (1787, 2043)]
COURSE = dict(
    name='Bethpage Black', place='Farmingdale, New York',
    blurb='A public course with a warning at the first tee: huge bunkers, high greens and tall fescue through the oak woods of Long Island.',
    order=4, opening=4, epsg=26918, origin=(E0 + X0, N0 - Y0), toward=(E0 + X0 + 100, N0 - Y0 + 100),
    extent=(-560, 560, -1330, 1130), cell=1.4,
    dem=['1m/Projects/NY_LongIsland_A24/TIFF/USGS_1M_18_x62y452_NY_LongIsland_A24', '1m/Projects/NY_LongIsland_A24/TIFF/USGS_1M_18_x63y452_NY_LongIsland_A24'],
    ept=[survey.LIDAR], lots=True, min_tree=3, max_tree=36, lone_echoes=1.5, level_tees=True, tee_slide=0, clear_paths=True, detail=60,
    species=[['hardwood-a', 'hardwood-b'], ['elm-a', 'elm-b', 'hardwood-b'], ['pine-a'], ['pine-b']], treeSets=['trees', 'trees-georgia'],
    look=dict(region='woods', fescue=True, forest=True, plants='bluestem', leaf=[.74, .8, .7], sand='#efe9dc', flag='#f4f4ee', checks=True, native=False, reeds=True, birds=True, farTrees=['hardwood-a', 'elm-a', 'hardwood-b'], stars=5),
    teeNames=['Blue', 'White', 'Red'], stimp=12,
    paint={at(1815, 1892): dict(hidden=True, kind='clubhouse'), **{at(*p): dict(kind='shed', wall='#5f4836', roofColour='#85755e', trim='#3c2d21') for p in ((2837, 801), (2713, 739), (2683, 979), (1788, 2012), (1837, 1950))}},
    # The asphalt of the car court and the brick between the putting green and the 1st tee.
    paths=[dict(line=[at(1807.6 + 12.4 * math.cos(a / 16 * math.pi), 1926 + 12.4 * math.sin(a / 16 * math.pi)) for a in range(33)], width=12.3), dict(line=[at(1866, 1833), at(1888, 1853)], width=8)],
    # Trunks on the edge of a tee, and crowns that hang over the way out from one.
    felled=[(-78, 86.5), (347.5, -618), (-71.5, 109), (111.5, -215), (257.5, 210), (342.5, -612.5), (347, -614)],
    drop=dict(green=[at(1886, 2095)]),
    add=dict(tee=[[at(*p) for p in o] for o in [*PADS, pad(1801, 2023, 46, 5, -45)]], bunker=[[at(*p) for p in survey.keyhole(q)] for q in survey.sand()], fairway=[[at(*p) for p in RANGE]], green=[[at(*p) for p in CHIPPING]]),
    practice=dict(range=dict(tee=at(1801, 2023), toward=at(1932, 2154), width=40, flags=[(60, -8), (95, 10), (130, -9), (165, 6)]), putting=[at(1862, 1864), at(1904, 1913)], chipping=[at(1757, 1915)]),
    credits='Elevation and trees: USGS 3DEP lidar (2024, 2014). Sand and native grass: USDA NAIP photograph. Course outlines, paths and buildings: © OpenStreetMap contributors, Overture Maps Foundation. Horizon: Terrain Tiles, AWS.',
)
