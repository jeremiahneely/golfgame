"""Bandon Dunes, Oregon: David McLay Kidd's course of 1999, the first at the resort. Eighteen holes in fescue and gorse on a bluff over the Pacific.

Points are given as `at(e, n)`, metres east and north of UTM 10N (386000, 4782000).

The map has every green, fairway and bunker of the resort's courses but numbers none of them. Greens and tees were matched to the
published card by length; every hole measures within a few yards of it but the 18th. Forward tees that the map lacks are squares laid
at the card's distance from the green. bandon_dunes_survey.py makes the ground and the planting, bandon_dunes_shore.py the open sand.
"""
import math, sys
from pathlib import Path

import numpy as np, shapely

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bandon_dunes_shore as shore, bandon_dunes_survey as survey

def at(e, n): return (round(e - 600, 1), round(800 - n, 1))
def ring(*points): return [at(*p) for p in points]
def oval(e, n, a, b, turn=0, wave=.08, count=22):
    """An egg of half-widths a and b, for sand and greens traced from the photograph."""
    out = []
    for k in range(count):
        t = 2 * math.pi * k / count; r = 1 + wave * math.sin(2 * t + e) + wave * .6 * math.sin(3 * t + n); u, v = a * r * math.cos(t), b * r * math.sin(t); c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
        out.append(at(e + u * c - v * s, n + u * s + v * c))
    return out

dem, around, cloud, plant = survey.dem, survey.around, survey.cloud, survey.plant

BOUNDS = ring((-100, 1574), (532, 1574), (540, 1490), (528, 1440), (610, 1412), (640, 1446), (780, 1466), (875, 1420), (930, 1408), (938, 1345), (930, 1290), (948, 1205), (965, 1172), (1080, 1162), (1228, 1158),
              (1222, 1060), (1196, 985), (1180, 880), (1128, 818), (1122, 640), (1110, 545), (1060, 528), (1010, 500), (905, 440), (850, 398), (800, 336), (745, 290), (705, 252), (650, 212), (560, 192), (500, 176), (400, 184), (330, 212), (250, 252), (200, 215), (-100, 215))
# The road from the lodge to the practice center, and the center itself.
ROAD = [at(*p) for p in [(1088, 556), (1150, 572), (1232, 612), (1262, 700), (1222, 790), (1236, 880), (1290, 1010), (1352, 1085), (1378, 1180), (1392, 1260), (1384, 1360), (1398, 1430), (1440, 1480)]]
# A way on foot between the lodges, which stand across the road's strip.
BETWEEN = [at(*p) for p in [(1310, 1045), (1316, 1083), (1322, 1100), (1350, 1100)]]
CENTER = ring((1400, 1574), (1404, 1440), (1408, 1330), (1396, 1210), (1402, 1168), (1480, 1150), (1560, 1140), (1650, 1165), (1722, 1240), (1732, 1400), (1665, 1430), (1625, 1500), (1630, 1574))

_home = shapely.Polygon(BOUNDS).union(shapely.LineString(ROAD).buffer(16)).union(shapely.Polygon(CENTER)); shapely.prepare(_home)
_dark = None
def species(x, z, height, radius, solid):
    """Shore pine that the wind keeps low near the sea, tall spruce, fir and pine inland. Gorse, anything lower, is `plant`'s."""
    global _dark
    if _dark is None: _dark = survey.nd.binary_dilation(survey.cover()[1], iterations=3) & ~survey.spread(survey.grids()['wet'], 60)
    e, n = shore.utm(x, z); r, c = int(survey.N - n), int(e - survey.W)
    # The laser survey is from 2008. Much has been cleared since, and the photograph of 2024 shows what still stands.
    if height < 3.8 or radius < 1 or not _dark[r, c]: return None
    out = _home.distance(shapely.Point(x, z))
    # Woods well beyond the course are thinned, more the further off.
    if out > 25 and np.random.default_rng(int(abs(x) * 7919 + abs(z) * 104729)).random() > (.62 if out < 90 else .34): return None
    return 0 if height < 9.5 or e < 386760 else 1

TEE_NAMES = ['Tournament', 'Black', 'Green', 'Gold', 'Orange']
LAID = []  # tees that the map lacks
def hole(par, index, card, green, tees, *line, laid=()):
    """`laid` numbers the tees, from 0, that need ground of their own."""
    aim = line[0] if line else green
    for k in laid:
        (e, n), d = tees[k], math.dist(tees[k], aim); u = ((aim[0] - e) / d, (aim[1] - n) / d); LAID.append(ring(*((e + u[0] * a - u[1] * b, n + u[1] * a + u[0] * b) for a, b in ((-5, -3.2), (-5, 3.2), (5, 3.2), (5, -3.2)))))
    return dict(par=par, index=index, card=card, green=at(*green), tees=[at(*t) for t in tees], line=[at(*p) for p in line], exact=True)
HOLES = [
    hole(4, 13, (398, 386, 352, 332, 293), (1105, 931), ((926, 613), (945, 625), (968, 640), (978, 657), (985, 690)), (1012, 765), laid=(2, 3, 4)),
    hole(3, 15, (220, 189, 155, 136, 117), (1165, 1068), ((1137, 870), (1145, 889), (1152, 927), (1160, 945), (1169, 962)), laid=(3,)),
    hole(5, 3, (563, 543, 489, 467, 351), (686, 1091), ((1196, 1120), (1175, 1127), (1124, 1136), (1103, 1133), (1005, 1136)), (930, 1095), (800, 1078)),
    hole(4, 5, (443, 410, 362, 340, 308), (333, 885), ((571, 1190), (575, 1150), (537, 1125), (547, 1097), (521, 1077)), (478, 985)),
    hole(4, 1, (445, 428, 400, 374, 321), (461, 1316), ((335, 944), (341, 961), (363, 979), (362, 1009), (380, 1035)), (425, 1150), laid=(4,)),
    hole(3, 17, (217, 161, 153, 126, 111), (481, 1533), ((425, 1343), (440, 1391), (443, 1398), (466, 1419), (472, 1432))),
    hole(4, 7, (411, 383, 372, 332, 317), (846, 1381), ((479, 1417), (499, 1382), (508, 1353), (550, 1331), (567, 1324)), (700, 1366)),
    hole(4, 11, (385, 359, 342, 321, 290), (594, 1230), ((918, 1344), (905, 1328), (891, 1318), (867, 1315), (846, 1295)), (715, 1240)),
    hole(5, 9, (585, 558, 520, 510, 464), (915, 669), ((600, 1075), (621, 1061), (649, 1053), (663, 1041), (719, 1018)), (790, 905), (880, 775)),
    hole(4, 8, (380, 362, 339, 302, 251), (636, 530), ((963, 612), (948, 627), (930, 615), (908, 605), (867, 600)), (765, 552), laid=(0,)),
    hole(4, 2, (452, 384, 351, 315, 284), (496, 832), ((623, 431), (597, 498), (590, 525), (588, 560), (613, 605)), (556, 640), laid=(1, 2, 3)),
    hole(3, 18, (238, 199, 153, 129, 98), (311, 773), ((482, 908), (454, 885), (435, 848), (418, 832), (395, 808))),
    hole(5, 6, (553, 553, 537, 498, 447), (581, 324), ((414, 792), (415, 778), (414, 772), (406, 735), (408, 686)), (465, 590), (505, 440)),
    hole(4, 16, (390, 359, 332, 320, 288), (406, 502), ((678, 268), (636, 249), (601, 254), (582, 279), (542, 280)), (471, 390)),
    hole(3, 14, (206, 163, 131, 113, 102), (306, 698), ((380, 526), (372, 565), (372, 596), (369, 612), (365, 628))),
    hole(4, 10, (363, 363, 345, 301, 250), (217, 392), ((264, 689), (263, 672), (263, 655), (263, 637), (257, 614)), (285, 520)),
    hole(4, 12, (405, 389, 375, 329, 324), (550, 223), ((209, 364), (218, 350), (232, 334), (255, 317), (250, 291)), (415, 262), laid=(3, 4)),
    hole(5, 4, (558, 543, 513, 471, 424), (977, 541), ((595, 228), (595, 228), (613, 237), (636, 249), (678, 268)), (765, 362), (850, 470)),
]

LODGE = at(1035, 620)
COURSE = dict(
    name='Bandon Dunes', place='Bandon, Oregon',
    blurb='Fescue fairways through gorse and dunes to the edge of a bluff over the Pacific, where the wind has the last word.',
    order=15, opening=16, epsg=26910, origin=(shore.X0, shore.Y0), toward=(shore.X0, shore.Y0 + 1),
    extent=(-710, 1135, -780, 670), cell=1.3, rings=150, sea=survey.SEA, level_tees=True, min_tree=3.8, max_tree=34, strict=True, lots=True, path_kind='dirt', lone_echoes=1.6,
    aerial='OR_Bullards_20240515', roof_tint=False,  # the metal roofs shine in the photograph
    drop=dict(path=[(-425.42, 171.53)]),  # a right of way along the beach, which the tide keeps clear
    bounds=BOUNDS, grounds=[[tuple(np.round(p, 1)) for p in list(shapely.LineString(ROAD).buffer(16).exterior.coords)[:-1]], [tuple(np.round(p, 1)) for p in list(shapely.LineString(BETWEEN).buffer(5).exterior.coords)[:-1]], CENTER],
    species=[['cypress-c', 'pine-b'], ['pine-a', 'pine-b', 'pine-a', 'monterey-b']], treeSets=['trees', 'trees-cypress'],
    look=dict(region='dunes', fescue=True, tint=dict(mown=[.8, .97, .78], rough=[.95, .98, .95]), leaf=[.66, .72, .66], surf=(-648, 670, -291, -780), sand='#dfd0b4', native=False, reeds=False, birds=True, farTrees=['pine-a', 'pine-b', 'monterey-b']),
    teeNames=TEE_NAMES, stimp=10,
    windFrom=340,  # the summer wind comes down the coast from the north
    paint={LODGE: dict(hidden=True)},  # drawn by src/courses/bandon-dunes.ts
    add=dict(
        tee=[*LAID, ring((1504, 1458), (1586, 1490), (1591, 1478), (1509, 1446))],
        green=[oval(1464, 1413, 12, 18, 10), oval(1435, 1350, 10, 17, -8)],
        fairway=[ring((1500, 1440), (1595, 1472), (1640, 1448), (1700, 1405), (1705, 1330), (1690, 1260), (1650, 1215), (1580, 1185), (1500, 1190), (1440, 1215), (1430, 1290), (1424, 1360), (1428, 1430), (1446, 1446))],
        bunker=[oval(1460, 1433, 3.4, 7, -30), oval(1449, 1413, 7, 4, 40), oval(1476, 1381, 4, 7, 10), oval(1483, 1358, 6, 5), oval(1449, 1346, 4.5, 8, -10), oval(1558, 1333, 3, 4), oval(1561, 1206, 5, 8, -20), oval(1597, 1227, 4, 5), oval(1625, 1237, 4, 3), oval(1557, 1402, 3, 2.4)],
        sea=[[tuple(np.round(shore.frame(*p), 1)) for p in list(q.exterior.coords)[:-1]] for q in survey.sea()], waste=shore.rings(),
    ),
    practice=dict(range=dict(tee=at(1547, 1468), toward=at(1612, 1200), width=60, flags=[(75, -10), (110, 14), (150, -16), (200, 10), (250, -6)]),
                  putting=[at(1473, 1510), at(1016, 584)], chipping=[at(1464, 1413), at(1435, 1350)]),
    credits='Elevation and trees: Oregon Department of Geology and Mineral Industries lidar 2008, NOAA Digital Coast. Course outlines, paths and buildings: © OpenStreetMap contributors, Overture Maps Foundation. Photo: USGS US Topo. Horizon: Terrain Tiles, AWS.',
)
