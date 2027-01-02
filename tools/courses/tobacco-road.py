"""Tobacco Road Golf Club, Sanford, North Carolina: Mike Strantz, 1998, in an old sand quarry and tobacco fields.

Points are given as `at(e, n)`, metres east and north of UTM 17N (661000, 3917000).

OpenStreetMap has every green, bunker and nearly every tee but numbers no holes, and it took a few teeing grounds for fairway. The numbers
come from the scorecard, the club's own account of each hole and photographs, and all eighteen fit. See `tobacco-road.md`.
"""
import math, random, sys
from pathlib import Path

import numpy as np, shapely

sys.path.insert(0, str(Path(__file__).resolve().parent))
import tobacco_road_survey as survey

X0, Y0 = survey.X0, survey.Y0
def at(e, n): return (round(e + survey.E0 - X0, 2), round(Y0 - survey.N0 - n, 2))
def back(x, z): return x + X0 - survey.E0, Y0 - survey.N0 - z
survey.to_photo = lambda p: shapely.transform(p, lambda a: np.c_[a[:, 0] + X0 - survey.E0, Y0 - survey.N0 - a[:, 1]])
cover = survey.cover  # grass, or open sand and the floor of the woods
plant = survey.plant  # broomsedge and lovegrass
def dem(W, S, E, N): return survey.ground(W, S, E, N)

def pad(e, n, turn, long=8, wide=6.5):
    a = math.radians(turn); return shapely.Polygon([(e + u * math.sin(a) + v * math.cos(a), n + u * math.cos(a) - v * math.sin(a)) for u, v in ((-long / 2, -wide / 2), (-long / 2, wide / 2), (long / 2, wide / 2), (long / 2, -wide / 2))])
def ring(e, n, r, k=18): return [(e + r * math.cos(i / k * math.tau), n + r * math.sin(i / k * math.tau)) for i in range(k)]

# par, stroke index, lengths of the five tees, green, corners, and a point on each teeing ground that belongs to the hole.
CARD = [
    (5, 3, (558, 547, 521, 478, 315), (1229, 1823), [(1172, 1480), (1222, 1640)], [(1139, 1350), (1137, 1372), (1128, 1406), (1139, 1431)]),
    (4, 11, (392, 377, 344, 301, 280), (1598, 1665), [(1400, 1725)], [(1290, 1816), (1323, 1791), (1332, 1803), (1355, 1700), (1383, 1696)]),
    (3, 17, (152, 147, 125, 112, 91), (1690, 1747), [], [(1563, 1736), (1588, 1737), (1610, 1742)]),
    (5, 9, (535, 507, 478, 466, 368), (1279, 1965), [(1480, 1950), (1440, 2030), (1330, 2060)], [(1559, 1813), (1568, 1795), (1591, 1768)]),
    (4, 15, (333, 322, 315, 309, 297), (1162, 2249), [(1285, 2160)], [(1265, 2035), (1244, 2031)]),
    (3, 13, (148, 143, 133, 107, 107), (1151, 2340), [], [(1232, 2430), (1253, 2359), (1261, 2294), (1256, 2307)]),
    (4, 7, (411, 401, 383, 353, 248), (1060, 2013), [(1075, 2150)], [(1119, 2327), (1119, 2340), (1133, 2363)]),
    (3, 5, (178, 173, 152, 142, 132), (1097, 1909), [], [(986, 1998), (968, 2009), (993, 1976)]),
    (4, 1, (427, 415, 394, 364, 269), (1153, 1554), [(1130, 1750), (1135, 1680)], [(1140, 1912), (1121, 1884), (1093, 1845)]),
    (4, 6, (441, 421, 398, 365, 242), (1421, 1629), [(1265, 1510)], [(1219, 1331), (1223, 1363), (1227, 1379), (1203, 1398)]),
    (5, 10, (531, 511, 486, 361, 290), (1468, 1366), [(1600, 1590), (1640, 1450), (1570, 1345)], [(1535, 1672), (1535, 1639), (1664, 1482)]),
    (4, 14, (419, 412, 380, 347, 291), (1299, 1016), [(1300, 1175)], [(1442, 1289), (1410, 1285), (1357, 1257)]),
    (5, 2, (573, 536, 497, 455, 429), (746, 1154), [(930, 1010), (890, 1090), (790, 1150)], [(1161, 1136), (1117, 1148), (1132, 1120), (1113, 1110), (1103, 1098), (1093, 1108), (1085, 1091), (1050, 1109), (1076, 1064), (1053, 1042)]),
    (3, 8, (194, 178, 152, 111, 96), (920, 1239), [], [(750, 1196), (767, 1200), (785, 1201), (800, 1200), (817, 1194), (820, 1223), (831, 1230)]),
    (4, 12, (365, 358, 351, 311, 267), (1013, 1650), [(900, 1590)], [(765, 1466), (764, 1449), (776, 1437)]),
    (4, 16, (326, 321, 281, 266, 248), (902, 1380), [(905, 1470)], [(1018, 1560), (1008, 1557), (999, 1537), (987, 1516)]),
    (3, 18, (142, 134, 127, 102, 84), (1048, 1401), [], [(938, 1386), (957, 1412), (974, 1419)]),
    (4, 4, (432, 414, 369, 352, 242), (1254, 1226), [(1130, 1215)], [(913, 1354), (931, 1342), (947, 1336), (962, 1313), (977, 1305)]),
]
# Teeing grounds that the map takes for fairway: those of the 1st and 10th, each beside the other hole.
MISTAKEN = [(1139, 1350), (1137, 1372), (1128, 1406), (1219, 1331), (1223, 1363), (1203, 1398), (904, 1562)]
EXTRA = [q for q in survey.turf('fairway') if any(q.contains(shapely.Point(p)) for p in MISTAKEN[:6])]

ONLY = {(6, 1): (1232, 2430)}  # the pad for (hole, set of tees) where the nearest length would jump about

def tees():
    """Where each set of markers stands. The card measures most par fours and fives longer than the air survey does, so the longest tee goes
    on the far end of the hole's own ground and the others follow by the card's steps between them. Where the map has no teeing ground near
    that length, the markers stand on the fairway, as the photographs show of the forward ones."""
    grounds = [*survey.turf('tee'), *EXTRA]; grass = [q for q in survey.turf('fairway') if not any(q.contains(shapely.Point(p)) for p in MISTAKEN)]; out, new = [], []
    def cells(g, *rims):
        core = next((q for q in (g.buffer(-b) for b in rims) if not q.is_empty and q.area > 1), g)
        return [(float(x), float(y), g.exterior.distance(shapely.Point(x, y))) for x in np.arange(core.bounds[0], core.bounds[2], .5) for y in np.arange(core.bounds[1], core.bounds[3], .5) if core.contains(shapely.Point(x, y))]
    for number, (_, _, card, green, line, spots) in enumerate(CARD, 1):
        mine = [g for g in grounds if any(g.buffer(.5).contains(shapely.Point(p)) for p in spots)]; row = []
        if not mine: out.append([tuple(spots[0])] * 5); continue  # before the map is fetched
        way = [spots[0], *line, green]; path = shapely.LineString(way); along = np.cumsum([0, *(math.dist(a, b) for a, b in zip(way, way[1:]))])
        def left(x, y):  # the way to the green round the corners still ahead, as the game measures it
            s = path.project(shapely.Point(x, y)); i = next((i for i in range(1, len(way) - 1) if along[i] > s + 1), len(way) - 1); return math.dist((x, y), way[i]) + along[-1] - along[i]
        pads = [(x, y, left(x, y), rim, g) for g in mine for x, y, rim in cells(g, 1.6, 1.1, .6, 0)]
        start = min(max(c[2] for c in pads) - 1, card[0] * .9144)
        for k, yards in enumerate(card):
            want = start - (card[0] - yards) * .9144; some = [c for c in pads if (number, k) not in ONLY or c[4].distance(shapely.Point(ONLY[number, k])) < 2]
            x, y, l, *_ = min(some, key=lambda c: abs(c[2] - want) - .5 * min(c[3], 3))
            if abs(l - want) > 13:
                p = path.interpolate(along[-1] - want); around = p.buffer(26)
                near = [(a, b) for g in grass if g.intersects(around) for a, b, _ in cells(g.intersection(around), 4) if g.buffer(-3.6).contains(shapely.Point(a, b))]
                if near:
                    x, y = min(near, key=lambda c: abs(left(*c) - want) + .4 * p.distance(shapely.Point(c))); to = way[next((i for i in range(1, len(way) - 1) if along[i] > path.project(shapely.Point(x, y)) + 1), len(way) - 1)]
                    new.append(pad(x, y, math.degrees(math.atan2(to[0] - x, to[1] - y)), 5.5, 5)); print('new', end=' ')
            row.append((x, y))
        print(f'hole {number}:', [round(left(*p) / .9144) - y for p, y in zip(row, card)], [(round(a), round(b)) for a, b in row]); out.append(row)
    return out, new
SPOTS, FORWARD = tees()
HOLES = [dict(par=par, index=index, card=card, green=at(*green), tees=[at(*t) for t in row], line=[at(*p) for p in line], exact=True) for (par, index, card, green, line, _), row in zip(CARD, SPOTS)]
WAYS = shapely.union_all([shapely.LineString([h[5][0], *h[4], h[3]]) for h in CARD]); shapely.prepare(WAYS)

PINES = shapely.union_all([shapely.Point(HERE).buffer(90) for h in (3, 5, 8, 11, 12, 18) for HERE in [CARD[h - 1][3]]]); shapely.prepare(PINES)
def trees():
    """Loblolly pines with oaks and gums among them, from the photograph, thinned out where nobody sees one trunk behind another."""
    spots = survey.crowns(); rng = random.Random(1998); far = shapely.distance(WAYS, shapely.points(spots[:, 0], spots[:, 1])); out = []
    mown = shapely.union_all([p.buffer(-1) for p in survey.turf('fairway', 'green')]); shapely.prepare(mown); green = np.percentile(spots[:, 4], 76); depth = survey.nd.distance_transform_edt(survey.wood()[::2, ::2])
    for (e, n, tall, r, hue, alone), d in zip(spots, far):
        if shapely.contains_xy(mown, e, n) or d > 110 and rng.random() < (.2 if d < 160 else .55 if d < 260 else .72): continue
        # Nobody sees one trunk behind another from outside a wood, so its middle is thinner than its edge.
        if depth[int(survey.NORTH - n), int(e - survey.WEST)] > 32 and rng.random() < .45: continue
        if alone and r < 1.4: continue  # a bush, or a shadow
        kind = 3 if hue > green else 0 if tall > 23 else 1 if tall > 16 else 2
        if kind == 3 and PINES.covers(shapely.Point(e, n)): kind = 0 if tall > 21 else 1  # dark walls of pine in the photographs
        out.append((*at(e, n), round(tall, 1), round(r, 1), kind))
    # Crowns that touch look like one from the air. Along the edges that face the holes the gaps are filled with more pines, as the walls of trunks in the photographs are.
    from scipy.spatial import cKDTree
    have = cKDTree([back(t[0], t[1]) for t in out]); edge = np.argwhere((depth > 1.5) & (depth < 24)); rng.shuffle(edge := edge.tolist()); new = []
    for i, j in edge:
        e, n = survey.WEST + j + rng.random(), survey.NORTH - i - rng.random()
        if have.query((e, n))[0] < 3.1 or WAYS.distance(shapely.Point(e, n)) > 95 or shapely.contains_xy(mown, e, n) or any(math.hypot(e - a, n - b) < 3.4 for a, b in new): continue
        new.append((e, n)); tall = rng.uniform(17, 27); out.append((*at(e, n), round(tall, 1), round(rng.uniform(2.2, 3.4), 1), 0 if tall > 22 else 1))
        if len(new) >= 1300: break
    return out
# Creeping junipers on the bank behind the 6th green and on the brow over its pits, where the photographs have them.
JUNIPERS = [(*at(e, n), h, r, 4) for e, n, h, r in [(1138.5, 2358, 1.3, 2.2), (1136.5, 2361.5, 1.5, 2.0), (1139.5, 2354.8, 1.1, 1.8), (1134.5, 2356, 1.4, 1.9), (1134.5, 2339, 1.3, 1.9), (1133, 2344.5, 1.5, 2.1), (1133.5, 2335, 1.1, 1.7), (1140, 2375.5, 1.4, 2.0), (1145, 2378, 1.2, 1.8), (1135.5, 2370, 1.3, 1.9), (1138.5, 2331.5, 1.0, 1.6), (1149, 2311.5, 1.2, 1.9), (1152.5, 2309.8, 1.1, 1.6)]]
def bushes():
    """Dark young pines, knee to head high, on the islands of the great sands of the 5th, 13th, 17th and 18th. The photographs show their kind and number, not each spot."""
    rng = random.Random(5); out = []
    for near, count in (((1219, 2134), 16), ((955, 1060), 7), ((1004, 1288), 9), ((1009, 1401), 4), ((845, 1545), 6), ((1203, 2339), 6)):
        pit = min(survey.sands(), key=lambda p: p.centroid.distance(shapely.Point(near)), default=None)
        for r_ in rng.sample(list(pit.interiors), min(len(pit.interiors), count)) if pit is not None else ():
            q = shapely.Polygon(r_); c = q.representative_point()
            for _ in range(1 + (q.area > 90)): out.append((*at(c.x + rng.uniform(-1.5, 1.5), c.y + rng.uniform(-1.5, 1.5)), round(rng.uniform(1.6, 3.2), 1), round(rng.uniform(.8, 1.4), 1), 2))
    return out
# Single trees that golfers know by sight: the pine in the sand of the 4th, the oak behind the 7th green, the little one in the sand of the 2nd.
KNOWN = [(*at(1488, 1976), 27, 4.6, 0), (*at(1053, 1988), 17, 7.6, 3), (*at(1519, 1762), 5, 1.9, 2)]

# How orange the sand of each bunker is, 0 to 1. The photograph from the air gives it, save for pits whose sunlit floors look paler from above than
# their walls do from the ground: those follow photographs taken on the course.
STAINS = {(1492, 1385): 1, (1551, 1425): .45, (1389, 1400): .2, (1071, 1889): .55, (1031, 1972): .6, (815, 1158): .7, (1272, 1174): .7, (1230, 1178): .9, (1195, 1220): 1, (1004, 1288): 1, (1009, 1401): .85, (844, 1545): .6}
def clay(x, z):
    p = shapely.Point(back(x, z)); near = min(STAINS, key=lambda q: p.distance(shapely.Point(q)))
    return round(max(STAINS[near] if p.distance(shapely.Point(near)) < 30 else 0, float(np.clip((survey.orange(p) - .026) / .062, 0, 1))), 2)
def cloud(W, S, E, N, roofs): return np.array([[W - 50, S - 50, 0, 2.]])
def species(x, z, height, radius, solid): return None

BASE = 129.858  # the frame's zero, in metres above the sea
def walk(line, rise, width=3):
    """A timber causeway over wet ground: level with the path at both ends, and `rise` over the ground between."""
    way = shapely.LineString(line); n = round(way.length / 2.2); spots = [way.interpolate(i / n, normalized=True) for i in range(n + 1)]
    low = [float(survey.ground(survey.E0 + p.x - 1, survey.N0 + p.y - 1, survey.E0 + p.x + 1, survey.N0 + p.y + 1).mean()) for p in spots]; ends = low[0], low[-1]
    top = [max(a + rise * min(1, i / 3, (n - i) / 3), ends[0] + (ends[1] - ends[0]) * i / n) + .06 - BASE for i, a in enumerate(low)]
    return dict(line=[at(p.x, p.y) for p in spots], width=width, top=[round(t, 2) for t in top], thick=.3, kind='wood', rail=.45)
# The boardwalk that snakes from the 11th tees across the bog, and the one over the stream on the way to the 4th fairway.
WALKS = [walk([(1555.5, 1618.3), (1558.0, 1615.5), (1560.5, 1609.5), (1561.7, 1604.3), (1564.2, 1600.4), (1570.3, 1596.7), (1577, 1594.4)], .9), walk([(1577.0, 1822.9), (1574.5, 1827.1), (1571.8, 1838.0), (1570.6, 1847.9), (1573.0, 1861.6), (1576.4, 1870.7)], .8)]

# Buildings that src/courses/tobacco-road.ts draws: middle, size across and deep, height, and the bearing their fronts face.
def house(e, n, wide, deep, above, facing, kind='house', **more):
    a = math.radians(facing); fx, fy = math.sin(a), math.cos(a); return dict(outline=[at(e + u * fy + v * fx, n - u * fx + v * fy) for u, v in ((-wide / 2, -deep / 2), (wide / 2, -deep / 2), (wide / 2, deep / 2), (-wide / 2, deep / 2))], above=above, kind=kind, hidden=True, **more)
HOUSES = [house(1201.3, 1260.9, 19.6, 15.2, 9, 300.3, 'clubhouse'), house(965, 1238.4, 12, 8, 4.5, 202), house(1279.2, 1318.9, 37.6, 13.4, 4, 24), house(986.2, 1217.6, 4.6, 5.8, 2.6, 202), house(638, 1222, 7, 7, 24, 0, 'wall'), house(650, 1214, 7, 7, 20, 0, 'wall')]

# The practice tee, which the map leaves inside the range, and the chipping green beside it.
RANGE_TEE = pad(1318, 1323, 45, 12, 44)
CHIPPING = ring(1276, 1343, 6.5)

COURSE = dict(
    name='Tobacco Road', place='Sanford, North Carolina',
    blurb='Mike Strantz’s wild ride through an old sand quarry: blind shots over dunes, orange cliffs, and greens that hide until the last step.',
    order=3, opening=1, epsg=26917, origin=(X0, Y0), toward=(X0, Y0 + 1),
    extent=(-600, 585, -890, 690), cell=1.05,
    dem=[], ept=[], lots=True, max_tree=36, level_tees=True, tee_slide=0, clear_paths=True, paths_in=True, detail=60, felled=[(-391.8, 403.2), (300.8, -263.1), (330.9, -242.3), (331.2, -236.2), (340.6, -285.9), (342.2, -270.2), (-424.2, 402.8), (-172.2, 315.2), (-123.0, 540.7), (44.5, 201.0), (49.2, 176.8), (338.3, -260.7), (352.2, -235.1), (136.2, 294.2), (-137.2, -452.8), (-120.8, -469.2), (-130.2, -460.8), (-119.8, -455.8), (-414.8, 154.2), (346.2, -17.2), (352.2, -11.8), (355.8, 1.2), (-175.8, 547.2), (-158.2, 548.2), (-190.2, 559.2), (-409.8, 151.8), (-378.8, 110.2), (-98.2, -220.2), (-90.8, -200.2)],
    trees=trees() + KNOWN + JUNIPERS + bushes(),
    species=[['loblolly-a', 'loblolly-b'], ['loblolly-b', 'loblolly-c'], ['loblolly-c'], ['hardwood-a', 'hardwood-b'], ['juniper-a', 'juniper-c']], treeSets=['trees', 'trees-georgia', 'trees-juniper'],
    look=dict(region='woods', forest='pine', fescue=True, plants='bluestem', sand='#e6cfa6', flag='#f2c21a', stick='#e9e5d8', native=False, reeds=False, birds=True, farTrees=['loblolly-a', 'loblolly-b', 'hardwood-a'], stars=4, clay=[.88, .46, .21]),
    teeNames=['Ripper', 'Disc', 'Plow', 'Points', 'Cultivator'], stimp=10.5, windFrom=225,
    buildings=HOUSES, decks=WALKS,
    paint={at(1189.4, 1246.5): dict(kind='house', wall='#6a5341', roofColour='#8a4436', trim='#f0ede4'), at(962.8, 1261.7): dict(kind='house', wall='#6a5341', roofColour='#8a4436', trim='#4a3a2e'), at(1124.4, 1337.7): dict(kind='house', wall='#6a5341', roofColour='#8a4436', trim='#f0ede4'), at(763.9, 1427.6): dict(kind='house', wall='#6a5341', roofColour='#8a4436', trim='#f0ede4')},
    drop=dict(building=[at(1201.3, 1260.9), at(965, 1238), at(1279.2, 1318.9), at(986.2, 1217.6)], fairway=[at(*p) for p in MISTAKEN], bunker=[at(*p.representative_point().coords[0]) for p in survey.turf('bunker')]),
    add=dict(tee=[[at(*p) for p in list(q.exterior.coords)[:-1]] for q in [*EXTRA, *FORWARD, RANGE_TEE]], green=[[at(*p) for p in CHIPPING]],
             fairway=[[at(*p) for p in list(q.buffer(-1).exterior.coords)[:-1]] for q in survey.turf('driving_range')],
             bunker=[[at(*p) for p in survey.keyhole(q)] for q in [*survey.sands(), *survey.stained()]], water=[[at(*p) for p in survey.LAKE]],
             straw=[[at(*p) for p in list(q.exterior.coords)[:-1]] for q in survey.straw()]),
    practice=dict(range=dict(tee=at(1318, 1323), toward=at(1465, 1530), width=36, flags=[(75, -12), (120, 14), (165, -14), (215, 8)]), putting=[at(1180, 1334)], chipping=[at(1276, 1343)]),
    credits='Elevation: North Carolina Emergency Management and USGS 3DEP lidar (2015). Sand, tall grass and trees: USDA NAIP photograph (2022), USGS. Course outlines, paths and buildings: © OpenStreetMap contributors, Overture Maps Foundation. Horizon: Terrain Tiles, AWS.',
)
