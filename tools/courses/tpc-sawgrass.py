"""TPC Sawgrass, Ponte Vedra Beach, Florida: the Players Stadium Course, Pete Dye, 1980.

Points are given as `at(e, n)`, metres east and north of UTM 17N (460800, 3339700).

OpenStreetMap has every hole, most of them numbered, and which banks are held up with timber. The map is older than the back tees built for
2025 on the 2nd, 6th, 11th and 16th, so those four are placed here from the 2024 aerial photograph and the yardages they were built to.
"""
import json, math, sys
from pathlib import Path
import numpy as np, shapely

sys.path.insert(0, str(Path(__file__).resolve().parent))
import tpc_sawgrass_survey as survey

X0, Y0 = survey.X0, survey.Y0
def at(e, n): return (round(e + 460800 - X0, 2), round(Y0 - 3339700 - n, 2))
FOUND = survey.found()
WOODS = shapely.union_all([shapely.Polygon(w).buffer(0) for w in FOUND['woods']] or [shapely.Point(1e6, 1e6)]); shapely.prepare(WOODS)

BASE = survey.base()

def oval(e, n, long, short, turn):
    """An oval with its long side on the compass bearing `turn`."""
    a = math.radians(turn); return [at(e + long * c * math.sin(a) + short * s * math.cos(a), n + long * c * math.cos(a) - short * s * math.sin(a))
        for c, s in ((math.cos(t * math.pi / 6) / 2, math.sin(t * math.pi / 6) / 2) for t in range(12))]

# The stadium course only: Dye's Valley, which shares the property, stays outside.
PROPERTY = [at(*p) for p in ((1029, 1715), (1048, 1780), (1081, 1812), (1140, 1826), (1221, 1781), (1272, 1656), (1257, 1553), (1230, 1435), (1222, 1330), (1243, 1262), (1279, 1212), (1397, 1222), (1529, 1262), (1662, 1384), (1750, 1487), (1868, 1534), (2015, 1470), (2041, 1435),
    (2076, 1259), (2058, 1185), (2030, 1082), (1985, 979), (1925, 862), (1905, 729), (1780, 582), (1720, 520), (1691, 450), (1560, 426), (1471, 412), (1323, 380), (1220, 362), (1125, 325), (1085, 312), (1040, 282), (1000, 262), (955, 245), (915, 245), (862, 290), (832, 391), (850, 450), (885, 490),
    (980, 560), (1060, 600), (1108, 588), (1100, 640), (1060, 695), (980, 742), (900, 745), (800, 757), (785, 780), (787, 818), (792, 979), (768, 1170), (762, 1240), (775, 1312), (860, 1318), (960, 1314), (1002, 1345), (984, 1435), (1003, 1582))]
EDGE = shapely.Polygon(PROPERTY)

def dem(W, S, E, N): g = survey.ground(); return g[int(survey.N - N):int(survey.N - S), int(W - survey.W):int(E - survey.W)]
def cloud(W, S, E, N, roofs):
    P = survey.points()[:, :4]; P = P[(P[:, 0] > W) & (P[:, 0] < E) & (P[:, 1] > S) & (P[:, 1] < N)]
    # Outside the course the survey takes many a dense crown for a roof, and the map has all the houses.
    roof = np.flatnonzero(P[:, 3] == 6); e, n = P[roof, 0], P[roof, 1]; P[roof[~roofs(e, n) & ~shapely.contains_xy(EDGE, e - X0, Y0 - n)], 3] = 1; return P

def species(x, z, height, radius, solid):
    """Loblolly and slash pine in the woods, live oaks with moss about the edges, and cabbage palms where a tall thin crown stands on the grass."""
    p = shapely.Point(x, z); far = EDGE.distance(p); wood = WOODS.contains(p)
    if far > 30 and (height < 7 or (int(x * 7) + int(z * 3)) % (2 if far < 90 else 4)): return None
    if height < 3.5 and wood: return None
    if any(math.dist((x, z), t[:2]) < 7 for t in TREES if t[4] < 3) or CLEAR.distance(p) < 3: return None
    if not wood and height > 5 and height < 17 and radius < 2.7 and height / radius > 3: return 2
    if height < 5: return 4
    if height > 17.5: return 1
    return 1 if solid < .42 + .1 * wood or (wood and (int(x * 5) + int(z * 11)) % 3) else 0

def beds(points, step=1.7, kind=3):
    """A hedge of azaleas along a line."""
    l = shapely.LineString([at(*p) for p in points]); return [(round(q.x, 1), round(q.y, 1), 1.15 + .25 * ((i * 7) % 5) / 4, 1.0, kind) for i in range(int(l.length / step) + 1) for q in [l.interpolate(i * step)]]
ISLET = (1625.8, 701.5)  # the little island with one tree on it, off the front of the 17th
TREES = [
    (*at(*ISLET), 13, 5.4, 0),
    (*at(1683.5, 741.5), 15.5, 8.2, 0),  # the oak in the sand by the 16th green
    (*at(1187.0, 590.5), 16.5, 7.6, 0),  # the oak put back in 2024 to hang over the 6th tee
    *[(round(at(*ISLET)[0] + 5.6 * math.cos(i * math.pi / 9), 1), round(at(*ISLET)[1] + 5.6 * math.sin(i * math.pi / 9), 1), 1.1, .9, 3) for i in range(18)],
    # Flower beds in the grass banks above the 17th, and along its shore, where the aerial photograph shows them.
    *beds(((1520, 687.5), (1532.5, 676), (1537.5, 665), (1534.5, 655))), *beds(((1544, 640), (1552.5, 631), (1556, 620))), *beds(((1567.5, 607.5), (1580, 600), (1587.5, 590))),
    *beds(((1538.5, 714), (1551, 697), (1563, 680), (1568, 663)), 1.5), *beds(((1658, 647), (1668, 653), (1685, 653.5), (1705, 658.5)), 1.5),
]
CLEAR = shapely.union_all([shapely.Polygon([at(e + dx, n + dy) for dx, dy in ((-r, -r), (r, -r), (r, r), (-r, r))]) for e, n, r in ((1126, 1801, 8), (1196, 607, 9), (1893, 1491, 8), (1480, 1117, 7), (1822, 978, 9), (1576, 718, 16), (1648, 605, 15))])

COURSE = dict(
    name='TPC Sawgrass', place='Ponte Vedra Beach, Florida',
    blurb="Pete Dye's Stadium Course: timber walls, water on every hole, and the island green at the 17th.",
    order=11, opening=17, epsg=26917, origin=(X0, Y0), toward=(X0, Y0 + 1),
    extent=(-680, 680, -820, 820), cell=1.25, lots=True, strict=True, level_ponds=True, clear_paths=True, min_tree=3, max_tree=36, town_radius=1700, floor=1,
    species=[['live-oak-moss', 'live-oak-moss', 'live-oak'], ['loblolly-a', 'loblolly-b', 'loblolly-c'], ['palm-a', 'palm-b', 'palm-c'], ['azalea-pink', 'azalea-magenta'], ['magnolia']],
    treeSets=['trees-georgia', 'trees-florida'],
    look=dict(region='woods', forest='pine', sand='#f3efe6', flag='#e8c21a', flags=['#c4242b', '#f2efe2', '#e8c21a'], stick='#e8c21a', native=False, reeds=False, birds=True, farTrees=['loblolly-a', 'loblolly-b', 'live-oak']),
    teeNames=['The Players', 'Blue', 'White', 'Green'], stimp=12, windFrom=90,
    bounds=PROPERTY, clear={1: 7, 2: 7, 3: 7, 5: 7, 6: 0.4, 7: 7, 12: 7, 13: 7, 17: 9, 10: 7, 11: 8, 14: 8, 15: 7, 16: 7, 18: 8}, trees=TREES,
    walled=FOUND['walled'],
    buildings=[dict(outline=[at(*p) for p in ((1172.3, 1215.5), (1166.3, 1230.5), (1157.2, 1226.9), (1143.4, 1200.7), (1156.6, 1166.4), (1175.2, 1173.9), (1179, 1164.6), (1209.3, 1181.5), (1227.8, 1185), (1238.6, 1200.7), (1225.5, 1233.2), (1202.1, 1244.9), (1191.6, 1240.7), (1197.7, 1225.5), (1191.1, 1227.1))], above=11, hidden=True, kind='clubhouse')],
    drop=dict(bunker=FOUND['islands'], building=[at(1517, 644), at(1633, 566), at(1538, 752), at(1443, 1063), at(1191, 1201), at(1698, 634)]),
    add=dict(water=FOUND['water'], straw=FOUND['woods'], bunker=FOUND['bunkers'],
             tee=[oval(1126, 1801, 11, 8, 15), oval(1196, 607, 13, 8, 60), oval(1893, 1491.5, 11, 7, 25), oval(1480, 1117, 11, 7, 345), oval(1822, 978, 11, 8, 40),
                  [at(*p) for p in ((925, 1150), (960, 1158), (1000, 1160), (1052, 1152), (1055, 1166), (1002, 1175), (958, 1173), (922, 1165))]]),  # the last is the range
    decks=[dict(line=d['line'], width=7 if d['road'] else 3, top=[round(max(t, 0) - BASE + .12, 2) for t in d['top']], thick=.35, kind='road' if d['road'] else 'wood', rail=.9) for d in FOUND['decks']],
    practice=dict(range=dict(tee=at(990, 1167), toward=at(1005, 878), width=84, greens=[at(1052, 1040), at(957.5, 1022.6), at(1044, 980), at(996, 941.7)], flags=[(290, 6)]),
                  putting=[at(1090, 1264), at(1096.8, 1187)], chipping=[at(1097.6, 1127), at(1079.3, 913.4)]),
    credits='Elevation, trees and roofs: USGS 3DEP (2018). Card: TPC Sawgrass. Course outlines, walls, paths and buildings: © OpenStreetMap contributors, Overture Maps Foundation. Horizon: Terrain Tiles, AWS.',
)

# Yardages and stroke indexes from the club's scorecard; White and Blue blended with each other are left out.
def hole(par, index, card, green, tees, *line, **more): return dict(par=par, index=index, card=card, green=at(*green), tees=[at(*t) for t in tees], line=[at(*p) for p in line], **more)
HOLES = [
    hole(4, 11, (424, 394, 360, 292), (1188.6, 1715.6), ((1145.3, 1339.8), (1146.2, 1366.3), (1142.7, 1405.7), (1138, 1455.9)), (1172, 1590)),
    hole(5, 15, (555, 507, 469, 381), (1040.4, 1308.6), ((1126, 1801), (1115.1, 1759.1), (1098.2, 1717.9), (1095.4, 1650.9)), (1080, 1520), (1052, 1400)),
    hole(3, 17, (182, 160, 134, 97), (863.8, 1289.7), ((1019.6, 1251), (999.2, 1256.7), (976.6, 1263), (951.1, 1281))),
    hole(4, 9, (387, 359, 324, 263), (890.6, 884.7), ((792.4, 1220.1), (801.6, 1190.7), (819.2, 1160.3), (837.1, 1116.7)), (858, 1010)),
    hole(4, 3, (469, 446, 422, 360), (1210.3, 675.1), ((812.5, 788.6), (833.3, 786.5), (859.8, 782.7), (915.7, 801.7)), (1035, 762)),
    hole(4, 13, (413, 360, 333, 269), (904.8, 378), ((1196, 607), (1153.5, 582.8), (1128.7, 571.4), (1084.1, 539.3)), (1000, 475)),
    hole(4, 1, (450, 407, 382, 329), (1278.9, 527.4), ((943.5, 302.1), (978.5, 319.2), (998.2, 329.7), (1046.5, 360)), (1150, 418)),
    hole(3, 7, (236, 195, 168, 121), (1472.4, 475.6), ((1268.2, 432.2), (1297.2, 438), (1332, 446.3), (1363.6, 458))),
    hole(5, 5, (601, 546, 522, 453), (1195.4, 986.9), ((1454.1, 533.7), (1432, 552), (1411, 580), (1366.8, 617.7)), (1290, 680), (1225, 900)),
    hole(4, 12, (419, 392, 351, 247), (1747.8, 1398.2), ((1467.2, 1168.6), (1493.9, 1182.9), (1525, 1191.5), (1531, 1195.5)), (1655, 1272)),
    hole(5, 8, (573, 519, 469, 395), (1730.8, 995.7), ((1893, 1491.5), (1866.6, 1448.4), (1830.6, 1398.2), (1810.5, 1339.8)), (1766, 1235)),
    hole(4, 16, (365, 332, 296, 243), (1892.7, 1288.8), ((1822, 978), (1866.3, 1013.9), (1856.5, 1037.1), (1859.3, 1093.7)), (1880, 1150)),
    hole(3, 18, (183, 156, 141, 109), (1997.4, 1281), ((1988.5, 1441.5), (1996.5, 1423), (1981.4, 1408.6), (1977.2, 1379.7))),
    hole(4, 4, (485, 436, 377, 334), (1868.7, 856.6), ((2038.1, 1247), (2023.3, 1222.6), (1989.2, 1172.9), (1976.9, 1136.8)), (1950, 1010)),
    hole(4, 6, (470, 421, 366, 288), (1603.4, 1063.9), ((1870.2, 761.3), (1841.5, 781.4), (1790.5, 806.8), (1740.7, 840.2)), (1690, 900)),
    hole(5, 10, (537, 486, 470, 410), (1689.9, 690.1), ((1480, 1117), (1483.5, 1101.2), (1486.7, 1071.2), (1489.1, 1041.1)), (1560, 900), (1640, 780)),
    hole(3, 14, (141, 128, 115, 92), (1575.9, 717.4), ((1646, 609), (1641, 620), (1604.5, 615.5), (1592, 635.5)), name='Island Green', exact=True),
    hole(4, 2, (462, 426, 387, 336), (1283.2, 1053.6), ((1487.3, 711.9), (1477.4, 739.7), (1468.9, 779), (1456.9, 816.6)), (1395, 900)),
]
