"""Pinehurst No. 2, Pinehurst, North Carolina: Donald Ross, 1907 to 1948, restored by Bill Coore and Ben Crenshaw in 2010 and 2011.

Points are given as `at(e, n)`, metres east and north of UTM 17N (639000, 3894000).

OpenStreetMap has every green, fairway and bunker but numbers no holes. The numbers come from the scorecard's lengths and the resort's account
of each hole, and all eighteen fit. The tees were found by laying the card's lengths along each hole and taking the flat ground there in
the survey: see `pinehurst-2.md`.
"""
import math, random, sys
from pathlib import Path

import numpy as np, shapely

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pinehurst_2_survey as survey

X0, Y0 = survey.X0, survey.Y0
def at(e, n): return (round(e + 639000 - X0, 1), round(Y0 - 3894000 - n, 1))
# The brick terrace round the clubhouse, on the house's own axes as in src/courses/pinehurst-2.ts, and the way from there to eastings and northings.
def on_house(x, z): return 492 - .319 * x + .948 * z, 1136 + .948 * x + .319 * z
TERRACE = shapely.Polygon([on_house(*p) for p in [[-60, -36], [-50, -44], [-26, -46], [-26, -31], [7, -31], [7, -13], [31, -14], [38, -27], [48, -27], [55, -14], [68, -14], [75, 7], [75, 17], [69, 24], [59, 24], [58, 32], [50, 40.5], [38, 40.5], [30, 32], [30, 29], [7, 29], [5, 34], [-14, 36.5], [-34, 36.5], [-40, 40], [-50, 40], [-60, 34]]])
def dem(W, S, E, N):
    """The survey, with the ground made level under the terrace, whose brick the survey took for a slope."""
    z = survey.ground(W, S, E, N).copy(); shape = shapely.transform(TERRACE, lambda a: a + (survey.E0, survey.N0)); w, s, e, n = (int(v) for v in shape.buffer(6).bounds)
    if W < w and S < s and E > e and N > n:
        i, j = np.mgrid[int(N) - n:int(N) - s, w - int(W):e - int(W)]; far = shapely.distance(shape, shapely.points(W + j + .5, N - i - .5)); at_ = z[i, j]
        level = z[int(N) - survey.N0 - 1128, survey.E0 + 531 - int(W)]; z[i, j] = np.where(far < 1.8, level + (at_ - level) * (far / 1.8), at_)  # the ground at the door, and the steps down
    return z
cover = survey.lawns  # lawn, or sand and wiregrass

def pad(e, n, turn, long=8, wide=6.5):
    a = math.radians(turn); return shapely.Polygon([(e + u * math.sin(a) + v * math.cos(a), n + u * math.cos(a) - v * math.sin(a)) for u, v in ((-long / 2, -wide / 2), (-long / 2, wide / 2), (long / 2, wide / 2), (long / 2, -wide / 2))])

# par, stroke index, lengths of the U.S. Open and the four resort tees, green, corners, and each tee with the bearing it faces.
CARD = [
    (4, 11, (402, 393, 376, 366, 340), (718, 1510), [], [(499, 1223, 37), (501, 1226, 37), (513, 1240, 37), (515, 1244, 37), (529, 1263, 37)]),
    (4, 3, (507, 439, 411, 390, 342), (958, 1850), [(850, 1680)], [(733, 1452, 27), (757, 1499, 27), (769, 1521, 27), (778, 1543, 27), (801, 1580, 27)]),
    (4, 9, (387, 350, 330, 309, 283), (1275, 1970), [], [(936, 1885, 77), (969, 1893, 77), (981, 1902, 77), (1000, 1907, 77), (1016, 1907, 77)]),
    (4, 1, (529, 474, 434, 326, 316), (1712, 2115), [(1500, 2005)], [(1270, 1931, 74), (1322, 1942, 74), (1348, 1945, 73), (1444, 1979, 74), (1454, 1982, 74)]),
    (5, 15, (588, 508, 462, 432, 417), (1330, 1985), [(1510, 2110), (1390, 2060)], [(1798, 2177, 256), (1743, 2166, 256), (1698, 2154, 256), (1677, 2147, 256), (1666, 2143, 256)]),
    (3, 5, (228, 203, 178, 170, 116), (1078, 1885), [], [(1291, 1932, 257), (1257, 1922, 257), (1234, 1917, 257), (1227, 1916, 257), (1180, 1910, 257)]),
    (4, 7, (424, 393, 385, 313, 306), (865, 1575), [(1005, 1625)], [(1052, 1860, 191), (1048, 1835, 191), (1046, 1822, 191), (1050, 1757, 193), (1050, 1748, 193)]),
    (5, 17, (502, 469, 440, 419, 400), (1165, 1310), [(960, 1500)], [(801, 1589, 119), (828, 1566, 119), (853, 1558, 119), (871, 1545, 119), (884, 1539, 119)]),
    (3, 13, (191, 174, 148, 140, 124), (1220, 1455), [], [(1166, 1282, 17), (1183, 1289, 14), (1194, 1313, 12), (1196, 1325, 12), (1192, 1335, 14)]),
    (5, 18, (617, 580, 455, 438, 421), (1290, 905), [(1235, 1130)], [(1247, 1461, 182), (1250, 1432, 182), (1248, 1319, 182), (1248, 1303, 182), (1246, 1281, 182)]),
    (4, 8, (483, 455, 375, 358, 320), (940, 640), [(1130, 720)], [(1321, 844, 237), (1305, 832, 237), (1238, 801, 235), (1228, 791, 235), (1190, 769, 231)]),
    (4, 10, (484, 419, 360, 336, 293), (1155, 882), [], [(852, 560, 43), (885, 605, 44), (917, 666, 47), (926, 674, 47), (968, 694, 44)]),
    (4, 6, (385, 375, 358, 327, 278), (805, 980), [(960, 920)], [(1149, 927, 267), (1134, 912, 273), (1118, 912, 273), (1093, 912, 273), (1042, 904, 279)]),
    (4, 2, (473, 433, 419, 347, 337), (1178, 955), [], [(749, 1010, 97), (786, 1013, 99), (799, 1015, 99), (856, 1010, 101), (868, 1013, 101)]),
    (3, 12, (202, 183, 170, 153, 124), (1070, 1135), [], [(1176, 986, 325), (1169, 1001, 326), (1163, 1008, 326), (1153, 1020, 326), (1138, 1043, 324)]),
    (5, 16, (530, 513, 478, 437, 411), (865, 1487), [(985, 1330)], [(1039, 1049, 349), (1040, 1059, 349), (1033, 1098, 349), (1022, 1132, 349), (1018, 1156, 349)]),
    (3, 14, (207, 185, 162, 152, 145), (882, 1365), [], [(812, 1536, 156), (816, 1524, 157), (822, 1506, 158), (831, 1494, 158), (832, 1484, 158)]),
    (4, 4, (451, 415, 366, 358, 329), (548, 1165), [(740, 1240)], [(917, 1337, 240), (890, 1325, 240), (844, 1313, 236), (837, 1308, 236), (813, 1298, 233)]),
]
# Tees that touch are one teeing ground.
PADS = shapely.union_all([pad(*t).buffer(.8, join_style='mitre') for h in CARD for t in h[5]]).buffer(-.8, join_style='mitre')
TEES = [[at(*p) for p in list(q.exterior.coords)[:-1]] for q in PADS.geoms]

# Thistle Dhu, the great putting course on the lawn below the clubhouse.
THISTLE = [(486, 1060), (512, 1070), (545, 1081), (559, 1077), (566, 1060), (577, 1037), (590, 1026), (604, 1018), (604, 1007), (585, 998), (562, 985), (540, 981), (516, 985), (509, 1000), (501, 1017), (489, 1029), (483, 1045)]
# The practice ground lies on sand too, mown where the photograph shows grass.
RANGE = shapely.Polygon([(683, 1022), (706, 1020), (740, 1040), (758, 1072), (800, 1062), (812, 1081), (840, 1064), (868, 1070), (892, 1091), (930, 1065), (962, 1063), (985, 1050), (1000, 1052), (1000, 1132), (965, 1195), (938, 1240), (915, 1260), (900, 1262), (870, 1255), (855, 1247), (822, 1216), (800, 1202), (770, 1192), (731, 1172), (728, 1155), (734, 1140), (700, 1130), (684, 1127), (672, 1142), (664, 1140), (664, 1115), (670, 1075)])
MOWN = [q for p in survey.outlines(survey.kinds()[0], 200, .8) for q in getattr(p.intersection(RANGE), 'geoms', [p.intersection(RANGE)]) if q.geom_type == 'Polygon' and q.area > 150]

# The property as mapped, with the clubhouse lawn, Thistle Dhu and the U.S. Open tee of the 12th.
GROUNDS = [[at(*p) for p in o] for o in ([(436, 1215), (436, 1058), (470, 1040), (478, 975), (560, 970), (625, 1000), (690, 1000), (690, 1030), (560, 1110), (500, 1230)], [(838, 552), (858, 545), (905, 590), (890, 640), (862, 640)])]

def trees():
    """The pines, from the photograph, thinned out with distance from the holes. Oaks where the crown is a brighter green."""
    spots, _ = survey.crowns(); rng = random.Random(1907); out = []
    keep = shapely.union_all([shapely.LineString([h[5][0][:2], *h[4], h[3]]) for h in CARD]); shapely.prepare(keep)
    far = shapely.distance(keep, shapely.points(spots[:, 0], spots[:, 1]))
    # On the fairways the photograph has only the shadows of trees.
    shade = shapely.contains_xy(shapely.union_all([p.buffer(-1.5) for p in survey.turf('fairway', 'green')]), spots[:, 0], spots[:, 1])
    for (e, n, tall, r, broad), d in zip(spots[~shade], far[~shade]):
        if d > 110 and rng.random() < (.35 if d < 190 else .68): continue
        kind = 3 if broad else 0 if tall > 21 else 1 if tall > 15 else 2
        out.append((*at(e, n), round(tall * rng.uniform(.9, 1.1), 1), round(r, 1), kind))
    return out
TREES = trees()
# Pines the photograph puts a stride or two into the line of a tee shot, as (x, z). Leaning crowns and long shadows can move them that far.
IN_THE_WAY = [(-216.2, -109.8), (-172.8, -183.8), (-170.2, 64.8), (-162.2, 60.2), (-134.8, -271.8), (-128.8, -276.2), (-125.2, -284.2), (-119.8, -226.2), (-102.8, -216.2), (-94.2, 781.2), (-89.2, 783.8), (-76.8, -34.2), (-73.8, -365.2), (133.2, 426.2), (148.8, 626.2), (160.8, -571.2), (165.8, -573.2), (168.2, 424.8), (168.2, 427.8), (178.2, -578.2), (182.8, -582.2), (183.8, -577.8), (188.8, -580.8), (195.2, -588.8), (204.2, -582.8), (211.8, -586.2), (215.8, -590.2), (223.2, -591.2), (229.8, -590.2), (230.2, 19.2), (233.8, 18.2), (234.8, 23.2), (238.8, 19.8), (242.2, 9.2), (242.8, 5.8), (243.8, -2.8), (249.2, -33.8), (288.8, -35.2), (289.8, -44.8), (293.8, -24.8), (294.2, -44.2), (323.8, 532.8), (341.8, 525.8), (409.2, -613.8), (414.8, -615.2), (424.8, -616.2), (642.8, -704.8), (824.8, -824.8)]
def cloud(W, S, E, N, roofs): return np.array([[W - 50, S - 50, 0, 2.]])
def species(x, z, height, radius, solid): return None


COURSE = dict(
    name='Pinehurst No. 2', place='Pinehurst, North Carolina',
    blurb='Donald Ross’s crowned greens among longleaf pines, sand and wiregrass, with no rough and nowhere easy to miss.',
    order=3, opening=18, epsg=26917, origin=(X0, Y0), toward=(X0, Y0 + 1),
    extent=(-550, 910, -920, 830), cell=1.3,
    # The Putter Boy's pedestal and the starter's hut, solid but drawn in src/courses/pinehurst-2.ts, and the brick to walk on outside the clubhouse.
    buildings=[dict(outline=[at(e + a * r, n + b * r) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], above=h, kind='wall', hidden=True) for e, n, r, h in ((528, 1046, .5, 1.5), (489, 1221.5, 1.7, 2.6))],
    paths=[dict(line=[at(*on_house(*q)) for q in l], width=4.6, kind='cart') for l in (((-57, -36), (-57.2, 32), (-52, 37.6)), ((-13, 33.4), (3, 32), (28, 31.4)))],
    dem=[], ept=[], lots=True, max_tree=36, level_tees=True, felled=IN_THE_WAY, tee_slide=0, clear_paths=True, paths_in=True, detail=70,
    trees=TREES, species=[['longleaf-a', 'longleaf-b'], ['longleaf-b', 'longleaf-c'], ['longleaf-c'], ['elm-a', 'elm-b']], treeSets=['trees', 'trees-longleaf'],
    look=dict(region='woods', forest='pine', plants='wiregrass', sand='#e2d4b8', flag='#f4f4ee', stick='#e9e5d8', native=False, reeds=False, birds=True, tint=dict(rough=[1.45, 1.12, .82]), farTrees=['longleaf-a', 'longleaf-b']),
    teeNames=['U.S. Open', 'Blue', 'White', 'Green', 'Red'], stimp=12, windFrom=225,
    drop=dict(fairway=[at(840, 1130)]),
    add=dict(tee=TEES, green=[[at(*p) for p in THISTLE]], fairway=[[at(*p) for p in list(q.exterior.coords)[:-1]] for q in MOWN],
             straw=[[at(*p) for p in list(q.exterior.coords)[:-1]] for q in survey.straw()]),
    grounds=GROUNDS,
    # The clubhouse and the learning centre are drawn by src/courses/pinehurst-2.ts.
    paint={at(492, 1136): dict(hidden=True, kind='clubhouse'), at(986, 1083): dict(hidden=True),
           **{at(*p): dict(kind='house', wall='#e6dfcb', roofColour=c, trim='#f3efe4') for p, c in (((610, 1049), '#6d6c66'), ((608, 1094), '#2f3b36'), ((430, 1258), '#9a4a35'), ((716, 1154), '#6d6c66'), ((684, 1001), '#6d6c66'), ((417, 1038), '#6d6c66'), ((408, 1068), '#6d6c66'))}},
    practice=dict(range=dict(tee=at(648, 1085), toward=at(925, 1135), width=70, flags=[(75, -14), (125, 16), (165, -20), (210, 12), (255, -6)]),
                  putting=[at(530, 1214), at(545, 1035)], chipping=[at(582, 1227), at(955, 1160), at(975, 1130)]),
    credits='Elevation: North Carolina Emergency Management and USGS 3DEP lidar (2015). Sand, lawns and trees: USDA NAIP photograph (2022). Course outlines, paths and buildings: © OpenStreetMap contributors, Overture Maps Foundation. Horizon: Terrain Tiles, AWS.',
)

HOLES = [dict(par=par, index=index, card=card, green=at(*green), tees=[at(*t[:2]) for t in tees], line=[at(*p) for p in line], exact=True) for par, index, card, green, line, tees in CARD]
