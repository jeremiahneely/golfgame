"""The Old Course at St Andrews, Fife: eighteen holes out along the shore and home again, on eleven greens.

Points are given as `at(e, n)`, metres east and north of the British National Grid square at 349000, 717000. The frame is turned so
that straight ahead runs from the 18th green to the far end of the links.

The map has every green, tee and bunker, and names the green or tee of most holes. Seven greens are shared by two holes each, one
going out and one coming home; `green` is each hole's own part of it, chosen so that the hole measures what the card says.
"""
import json, math, sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import st_andrews_survey as survey

ORIGIN, FAR = (350459.0, 717041.0), (349147.0, 718940.0)  # the 18th green, and the 11th
_l = math.hypot(FAR[0] - ORIGIN[0], FAR[1] - ORIGIN[1]); _f = ((FAR[0] - ORIGIN[0]) / _l, (FAR[1] - ORIGIN[1]) / _l)
def frame(e, n): a, b = e - ORIGIN[0], n - ORIGIN[1]; return (round(a * _f[1] - b * _f[0], 1), round(-(a * _f[0] + b * _f[1]), 1))
def at(e, n): return frame(349000 + e, 717000 + n)

dem, around = survey.dem, survey.around
def cloud(W, S, E, N, roofs): return survey.cloud(W, S, E, N, roofs)

def plant(turf, built, hard, edge):
    """Called with rasters of the mapped outlines on the survey's cells. Returns the depth of the grass and the gorse."""
    import shapely
    from rasterio.features import rasterize
    from rasterio.transform import from_origin
    w, s, e, n = survey.BOX
    # Marram holds the dunes together between the links and the beach.
    strip = shapely.Polygon([(349880, 719050), (349945, 719050), (350040, 718400), (350150, 717850), (350230, 717350), (350290, 717330), (350300, 717260), (350250, 717210), (350225, 717330), (350120, 717850), (349990, 718400)])
    tall, bushes = survey.links(turf, built, hard, rasterize([strip], survey.SHAPE, transform=from_origin(w, n, 1, 1)).astype(bool))
    near = edge.buffer(45); shapely.prepare(near); out = []
    for i, (x, y, r) in enumerate(bushes):
        p = frame(x, y)
        if near.contains(shapely.Point(p)) or (r > 1 and i % 2 == 0): out.append((*p, round(r, 2)))
    return tall, out

def species(x, z, height, radius, solid):
    """Trees are few and stand by the houses and roads. Anything lower than 4 m is gorse, which `plant` places."""
    return 0 if height > 4 and radius > 1.4 else None

def hotel(u, v):
    """Metres north-west along the Old Course Hotel, and out from it toward the 17th fairway."""
    return at(921 - .447 * u + .894 * v, 216 + .894 * u + .447 * v)
def solid(above, *corners, kind='house'): return dict(outline=list(corners), above=above, kind=kind, hidden=True)
def block(above, u0, u1, v0, v1): return solid(above, *(hotel(u, v) for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))))
def wall(*line, high=1.25, thick=.5):
    """A stone wall in straight lengths, which src/courses/st-andrews.ts draws."""
    for a, b in zip(line, line[1:]):
        l = math.dist(a, b); e, n = (b[1] - a[1]) / l * thick / 2, (a[0] - b[0]) / l * thick / 2
        yield solid(high, at(a[0] + e, a[1] + n), at(b[0] + e, b[1] + n), at(b[0] - e, b[1] - n), at(a[0] - e, a[1] - n), kind='wall')

STONE, PALE, RED, SLATE = '#b3a78f', '#c9bfa8', '#9c5f49', '#5b5f66'
COURSE = dict(
    name='Old Course', place='St Andrews, Scotland',
    blurb='Where golf began. Double greens, hidden pot bunkers and the Road Hole, with the old grey town at both ends of the round.',
    order=7, opening=17, epsg=27700, origin=ORIGIN, toward=FAR,
    extent=(-545, 200, -2400, 100), cell=1.1, rings=150, sea=survey.SEA, join_water=5, strict=True, min_tree=4, lots=True,
    bounds=[at(*p) for p in json.loads((Path(__file__).parent / 'st-andrews-bounds.json').read_text())],
    species=[['elm-a', 'elm-b']], treeSets=['trees'],
    look=dict(region='links', sand='#d9caa6', reeds=False, birds=True, farTrees=['elm-a', 'elm-b'], revetted=True),
    teeNames=['Championship', 'Medal', 'Forward'], stimp=10,
    windFrom=245,
    paint={
        # Drawn by src/courses/st-andrews.ts on these footprints.
        at(1501, 91): dict(hidden=True), at(1530, 20): dict(hidden=True), at(921, 216): dict(drop=True), at(922, 195): dict(drop=True), at(1246, 190): dict(hidden=True),
        at(1373, -14): dict(wall='#b9ab90', roofColour=SLATE), at(1308, -3): dict(wall=PALE), at(1440, -9): dict(wall='#c4b797'), at(1428, -9): dict(wall='#a99d86'), at(1400, -6): dict(wall='#cfc6b0'),
        at(1117, 325): dict(wall='#d8cfb8', roofColour='#6b6f73'), at(975, 147): dict(wall='#efece2', roofColour=SLATE), at(1207, 222): dict(wall='#e9e6dc', roofColour='#596a5c'),
        at(622, 567): dict(wall='#a88a62', roofColour='#5f666a'), at(1452, 137): dict(wall='#ece7da', roofColour='#7a4a3c'),
    },
    buildings=[
        # The hotel by its survey heights, wing by wing, and the railway sheds that the 17th plays over.
        block(20.5, -34, 22, 4, 24), block(13.5, -62, -34, -4, 24), block(8.5, -100, -62, -11, 12), block(14.5, 22, 36, 5, 23), block(16.5, 36, 53, -4, 20), block(4.2, -75, 53, -14, 4), block(4, 53, 83, 14, 39),
        block(12.4, 53, 119, -8, 12),
        solid(3, at(1480.4, 101.6), at(1483.4, 101.6), at(1483.4, 104.6), at(1480.4, 104.6)),  # the starter's box
        *wall((1002, 68), (1034, 55), (1042, 52), (1070, 41), (1095, 31), (1113, 25), (1132, 19), (1168, 11)),
        *wall((990, 89), (976, 180), (970, 186), (972, 190), (960, 234), (949, 267), (945, 282), (932, 291)),
    ],
    paths=[dict(line=[at(1331, -33), at(1338, 1), at(1341, 13), at(1348, 44), at(1351, 90), at(1348, 135), at(1347, 160)], width=4.2, kind='road')],  # Grannie Clark's Wynd, a public road across the 1st and 18th
    decks=[
        # The Swilcan Bridge, and the plainer ones over the burn. Tops are heights above the ground at the 11th green.
        dict(line=[at(1207.6, 44.8), at(1210, 46.3), at(1212, 47.55), at(1214, 48.8), at(1216.4, 50.3)], width=2.4, top=[-1.2, -.62, -.40, -.62, -1.12], thick=.5, kind='stone', hidden=True),
        dict(line=[at(1161, 80), at(1171, 80)], width=2.6, top=[-1.1, -1.16], thick=.3, kind='wood'),
        dict(line=[at(1177, 131.5), at(1178, 141)], width=2.6, top=[-1.18, -1.28], thick=.3, kind='wood'),
        dict(line=[at(1226, 27.4), at(1233, 22.6)], width=2.6, top=[-1.22, -1.24], thick=.3, kind='wood'),
        dict(line=[at(1256.5, 163.5), at(1262.5, 157.5)], width=3, top=[-1.08, -1.12], thick=.3, kind='wood'),
    ],
    add=dict(waste=[[at(*p) for p in ((1190, 600), (1215, 420), (1245, 335), (1300, 320), (1310, 260), (1275, 215), (1262, 200), (1275, 192), (1390, 186), (1600, 230), (1600, 900), (1130, 900))]]),  # the West Sands
    practice=dict(range=dict(tee=at(741, 610), toward=at(690, 325), width=34, flags=[(75, 8), (110, -12), (150, 10), (200, -8), (250, 6)]),
                  putting=[at(1463, 118), at(1172, 188), at(1158, 258)], chipping=[at(662, 740), at(687, 691), at(698, 671), at(715, 646)]),
    credits='Elevation, gorse and roof heights: © Crown copyright Scottish Government and Fugro (2021), Open Government Licence v3.0. Course outlines, paths and buildings: © OpenStreetMap contributors, Overture Maps Foundation. Horizon: Terrain Tiles, AWS.',
)

# Yardages are the championship card of 2022, from golf.com. Stroke indexes are the club card's, as two published guides give them.
WHITE, RED_FLAG = '#f1efe6', '#c8202c'  # white flags going out, red coming home, and white again on the last
def hole(name, par, index, card, green, tees, *line):
    return dict(name=name, par=par, index=index, card=(card,), green=at(*green), tees=[at(*t) for t in tees], line=[at(*p) for p in line])
HOLES = [
    hole('Burn', 4, 10, 375, (1143, 119), ((1475, 90), (1465, 90), (1455, 90)), (1290, 92)),
    hole('Dyke', 4, 6, 452, (905, 398), ((1204, 134), (1157, 145), (1145, 150)), (1005, 285)),
    hole('Cartgate (Out)', 4, 16, 398, (812, 690), ((976, 368), (957, 387), (953.5, 393.3)), (885, 545)),
    hole('Ginger Beer', 4, 8, 480, (702, 1010), ((881, 620), (857, 668), (853, 680)), (785, 855)),
    hole("Hole O'Cross (Out)", 5, 2, 570, (450, 1408), ((764, 985), (736, 1019), (732, 1031)), (580, 1195), (505, 1310)),
    hole('Heathery (Out)', 4, 12, 416, (213, 1630), ((501.7, 1398.7), (469, 1425), (461, 1434)), (318, 1548)),
    hole('High (Out)', 4, 4, 371, (165, 1958), ((266, 1644.4), (257, 1657), (248, 1671)), (197, 1825)),
    hole('Short', 3, 14, 187, (283, 1893), ((166, 2014.3), (181, 2003), (193, 1991))),
    hole('End', 4, 18, 352, (460, 1717), ((266, 1970), (273, 1975), (316, 1916)), (375, 1805)),
    hole('Bobby Jones', 4, 15, 386, (248, 1875), ((497, 1631), (467, 1652), (450, 1673)), (365, 1765)),
    hole('High (In)', 3, 7, 174, (124, 1922), ((240, 1812), (233, 1817), (226, 1821))),
    hole('Heathery (In)', 4, 3, 351, (163, 1613), ((96.5, 1925.3), (103, 1891), (103, 1885)), (113, 1760)),
    hole("Hole O'Cross (In)", 4, 11, 465, (430, 1388), ((109.4, 1614.4), (117, 1605), (123, 1599)), (318, 1498)),
    hole('Long', 5, 1, 614, (649, 1003), ((235, 1405), (370.9, 1377.6), (382.8, 1361.8)), (445, 1203)),
    hole('Cartgate (In)', 4, 9, 455, (777, 692), ((579.4, 1045.9), (603.8, 1020.6), (617, 1000)), (690, 850)),
    hole('Corner of the Dyke', 4, 13, 418, (860, 392), ((725.7, 745.9), (740.5, 708.3), (753, 673)), (788, 565)),
    hole('Road', 4, 5, 495, (1106, 54), ((823, 398), (860, 358), (866, 352)), (968, 235), (1030, 110)),
    hole('Tom Morris', 4, 17, 365, (1459, 41), ((1117, 76), (1124, 73), (1131, 70)), (1290, 62)),
]
for _i, _h in enumerate(HOLES): _h['flag'] = WHITE if _i < 9 or _i == 17 else RED_FLAG
