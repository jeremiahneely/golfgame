"""Royal County Down, Newcastle, Northern Ireland: the Championship Links, under Slieve Donard on Dundrum Bay.

Points are given as `at(e, n)`, metres east and north of the Irish Grid's (337000, 331000), EPSG:29902.

The map has every green, tee, fairway and bunker of the Championship Links to within a metre of the 2021 photograph, but numbers
none of them. Holes were matched to the club's card by length: each lies within a few yards of it. The Annesley Links share the
ground; the map has only their greens, so their fairways and bunkers are traced from the photograph as scenery.
royal_county_down_survey.py makes the ground and the planting; royal-county-down.md has the sources and the guesses.
"""
import json, math, sys
from pathlib import Path

import numpy as np, shapely

sys.path.insert(0, str(Path(__file__).resolve().parent))
import royal_county_down_survey as survey

def at(e, n): return (round(e - 1600, 1), round(1500 - n, 1))
def ring(*points): return [at(*p) for p in points]
def oval(e, n, a, b, turn=0, wave=.08, count=22):
    """An egg of half-widths a and b, for sand and greens traced from the photograph; `turn` is degrees anticlockwise from east."""
    out = []
    for k in range(count):
        t = 2 * math.pi * k / count; r = 1 + wave * math.sin(2 * t + e) + wave * .6 * math.sin(3 * t + n); u, v = a * r * math.cos(t), b * r * math.sin(t); c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
        out.append(at(e + u * c - v * s, n + u * s + v * c))
    return out

dem, around, cloud = survey.dem, survey.around, survey.cloud
def plant(turf, built, hard, edge):
    sand = [shapely.Polygon([(x + survey.X0, survey.Y0 - z) for x, z in o]) for o in ADD['bunker']]
    for r in np.load(survey.CACHE / 'land.npy', allow_pickle=True):
        if r is not None and r['class'] == 'bunker': sand.append(shapely.transform(shapely.from_wkb(r['geometry']), survey.grid))
    return survey.plant(turf, built, hard, edge, sand, [h['green'] for h in HOLES])

TEE_NAMES = ['Blue', 'White', 'Yellow', 'Red']
def hole(par, index, card, green, tees, *line, **more): return dict(par=par, index=index, card=card, green=at(*green), tees=[at(*t) for t in tees], line=[at(*p) for p in line], exact=True, **more)
HOLES = [
    hole(5, 13, (539, 523, 503, 483), (1528, 1220), ((1190, 855), (1213, 888), (1223, 877), (1237, 891)), (1425, 1100)),
    hole(4, 9, (444, 424, 387, 344), (1768, 1473), ((1535, 1149), (1549, 1162), (1551, 1199), (1566, 1237)), (1660, 1300)),
    hole(4, 3, (475, 475, 455, 423), (1983, 1735), ((1748.5, 1369), (1749, 1371), (1756, 1386), (1760, 1419)), (1880, 1580)),
    hole(3, 15, (229, 215, 202, 159), (1832, 1726), ((1979, 1871), (1967, 1866), (1953, 1858), (1955, 1807))),
    hole(4, 7, (440, 429, 419, 395), (1626, 1403), ((1804, 1740), (1802, 1731), (1800, 1715), (1840, 1690)), (1775, 1560)),
    hole(4, 11, (396, 369, 355, 338), (1773, 1743), ((1594, 1433), (1616, 1451), (1621, 1459), (1636, 1473)), (1710, 1600)),
    hole(3, 17, (144, 135, 125, 113), (1640, 1641), ((1727, 1733), (1723, 1724), (1719, 1713), (1712, 1702))),
    hole(4, 1, (429, 424, 414, 405), (1470, 1302), ((1621, 1660), (1610, 1658), (1602, 1652), (1594, 1642)), (1535, 1450)),
    hole(4, 5, (483, 427, 427, 429), (1238, 952), ((1503, 1300), (1477, 1259), (1474, 1256), (1464, 1264)), (1335, 1110)),
    hole(3, 18, (196, 188, 180, 172), (1213, 1133), ((1148, 966), (1150, 973), (1152, 981), (1144, 991))),
    hole(4, 8, (442, 430, 430, 389), (1436, 1431), ((1237.5, 1091), (1241, 1100), (1243, 1104), (1241, 1143)), (1300, 1215)),
    hole(5, 16, (545, 478, 469, 455), (1585, 1768), ((1422, 1298), (1444, 1358), (1447, 1365), (1464, 1370)), (1530, 1560)),
    hole(4, 2, (446, 423, 423, 409), (1788, 2040), ((1629, 1679), (1644, 1695), (1647, 1699), (1648, 1707)), (1690, 1850)),
    hole(3, 12, (212, 202, 202, 195), (1847, 2254), ((1839, 2061), (1835, 2069), (1836, 2073), (1837, 2078))),
    hole(4, 4, (468, 454, 420, 410), (1584, 2018), ((1818, 2349), (1824, 2332), (1843, 2295), (1842, 2288)), (1720, 2150)),
    hole(4, 14, (337, 318, 300, 276), (1399, 1828), ((1550, 2088), (1552, 2066), (1550, 2046), (1540, 2030))),
    hole(4, 10, (433, 416, 402, 374), (1336, 1556), ((1365, 1949), (1358, 1932), (1348, 1919), (1339, 1896)), (1345, 1740)),
    hole(5, 6, (548, 548, 528, 480), (1111, 1046), ((1351, 1479), (1350, 1475), (1338, 1467), (1311, 1434)), (1230, 1300)),
]

# Scenery and practice ground that the map lacks, traced from the photograph.
ANNESLEY = [
    ring((1895, 2195), (1925, 2185), (1965, 2145), (2005, 2110), (2045, 2062), (2060, 2048), (2035, 2040), (2005, 2062), (1965, 2095), (1930, 2130), (1900, 2160)),
    ring((1795, 1925), (1815, 1960), (1850, 1985), (1890, 2005), (1950, 2018), (1985, 2020), (1985, 2000), (1930, 1990), (1880, 1965), (1840, 1935), (1815, 1918)),
    ring((1975, 1945), (2010, 1962), (2060, 1975), (2110, 2000), (2135, 1995), (2120, 1965), (2080, 1940), (2030, 1932), (1985, 1930)),
    ring((2020, 1765), (2010, 1830), (2015, 1860), (2040, 1885), (2055, 1870), (2035, 1830), (2040, 1790), (2040, 1765)),
    ring((2035, 1690), (2060, 1725), (2105, 1765), (2150, 1795), (2170, 1790), (2120, 1745), (2070, 1700)),
    ring((1600, 1850), (1598, 1875), (1612, 1910), (1628, 1945), (1650, 1945), (1652, 1910), (1642, 1870), (1620, 1840)),
    ring((1500, 1810), (1530, 1865), (1560, 1890), (1572, 1870), (1555, 1835), (1530, 1805)),
    ring((1425, 1680), (1420, 1700), (1435, 1735), (1447, 1730), (1442, 1690)),
    ring((1445, 1600), (1450, 1670), (1475, 1680), (1480, 1660), (1465, 1590), (1460, 1540), (1447, 1520), (1440, 1560)),
    ring((1358, 1525), (1385, 1570), (1395, 1620), (1415, 1660), (1430, 1650), (1420, 1590), (1400, 1540), (1385, 1500), (1362, 1500)),
    ring((1155, 1530), (1190, 1590), (1225, 1600), (1250, 1590), (1245, 1550), (1210, 1525), (1170, 1515)),
    ring((1055, 1070), (1060, 1130), (1080, 1140), (1088, 1110), (1085, 1060), (1070, 1050)),
]
RANGE = ring((1085, 1262), (1100, 1340), (1130, 1385), (1180, 1435), (1230, 1490), (1255, 1535), (1285, 1530), (1265, 1490), (1215, 1440), (1170, 1385), (1140, 1320), (1122, 1252))
LAWN = ring((1125, 872), (1131, 900), (1142, 915), (1158, 926), (1165, 918), (1190, 915), (1205, 905), (1203, 880), (1185, 862), (1150, 858), (1132, 862))
PITS = [ring((1590, 1800), (1600, 1812), (1640, 1805), (1655, 1800), (1640, 1780), (1622, 1762), (1608, 1768)), oval(1789, 1834, 22, 24), ring((1716, 1348), (1713, 1360), (1735, 1372), (1744, 1364), (1735, 1346)),
        ring((1850, 1862), (1852, 1900), (1868, 1915), (1875, 1890), (1868, 1862)), ring((1205, 825), (1235, 850), (1258, 864), (1262, 857), (1240, 835), (1215, 815))]
def beach():
    """Shingle under the bank, then sand to the water."""
    a = survey.grids(); return [[tuple(np.round(survey.frame(*p), 1)) for p in list(q.exterior.coords)[:-1]] for q in survey.outlines(~a['wet'] & (a['offshore'] > 1.5), 1.2, 5000)]
ADD = dict(
    tee=[ring((1072, 1256), (1130, 1238), (1127, 1229), (1069, 1247))],
    green=[oval(1180.5, 939, 15, 5.6, 56, .03), oval(1168, 888, 8, 6.5, 30)],
    fairway=[*ANNESLEY, RANGE, LAWN],
    bunker=[oval(1138, 872, 2.4, 4.6, 5), *(oval(e, n, 3, 2.6, e) for e, n in ((1243, 1621), (1258, 1611), (1197, 1601), (1174, 1561), (1218, 1563), (1273, 1664), (1268, 1523), (1264, 1515), (1170, 1333), (1195, 1330), (1221, 1332), (1071, 1211), (1376, 1569), (1398, 1563), (1384, 1524), (1384, 1516), (1413, 1489)))],
    sea=[[tuple(np.round(survey.frame(*p), 1)) for p in list(q.exterior.coords)[:-1]] for q in survey.sea()],
    waste=[*PITS, *beach()],
)

# The road along the course's west and north sides, as (z, x). Jeremiah, who knows the place, says that what stands tall on the course side of it
# is gorse and not trees, but for the grove behind the first tee. The survey calls it trees because it is over 5 m in the 2010 lidar.
ROAD = [(-875, 230), (-790, 120), (-690, 0), (-617, -129), (-480, -225), (-396, -308), (-300, -345), (-187, -406), (-100, -440), (-4, -474), (103, -514), (195, -555), (321, -582), (390, -612), (470, -630), (600, -640)]
def on_course(x, z):
    if z > 600: return x > -385  # west of this is the grove, the hotel and the town
    if z < -750 and x > 330: return False  # the caravan park
    return x > np.interp(z, *zip(*ROAD))
GORSE = json.loads((Path(__file__).parent / 'royal-county-down-gorse.json').read_text())  # bushes where those 'trees' stood

def species(x, z, height, radius, solid):
    """Dark pines behind the first tee; the gardens of Newcastle beyond the road. Gorse is `plant`'s."""
    if height < 3.6 or radius < 1 or on_course(x, z): return None
    e, n = x + 1600, 1500 - z; inside = e > 950 + max(0, n - 900) * .42 and n > 800
    if not inside and np.random.default_rng(int(abs(x) * 7919 + abs(z) * 104729)).random() > .45: return None
    return 0 if inside or solid > .7 else 1

CLUBHOUSE, HUT = at(1125, 945), at(1231, 869)
COURSE = dict(
    name='Royal County Down', place='Newcastle, Northern Ireland',
    blurb='Blind drives over gorse and heather dunes to fairways below the Mountains of Mourne, and bunkers bearded with marram.',
    order=16, opening=9, epsg=29902, origin=(survey.X0, survey.Y0), toward=(survey.X0, survey.Y0 + 1),
    extent=(-650, 560, -900, 830), cell=1.25, rings=170, sea=survey.SEA, level_tees=True, tee_slide=1, min_tree=3.6, max_tree=26, strict=True, lots=True, clear_paths=True,
    # The first is a real pine that stood across the drive from the back tee of the 1st. The rest stand in the 2010 lidar where the 2021
    # photograph shows sand, marram, turf or a roof.
    felled=[(-397.5, 637.5),
            (433.0, -809.5), (115.0, -784.0), (103.0, -659.5), (90.5, -641.5), (-110.5, -605.0), (-118.0, -579.0), (-161.5, -554.5), (-162.0, -520.5),
            (-179.0, -506.5), (-145.5, -256.5), (-151.0, -254.0), (-144.5, -232.0), (-151.5, -229.0), (-270.0, 282.5), (-371.0, 304.5), (-324.5, 332.5),
            (-333.0, 336.0), (-334.5, 364.5), (-340.0, 373.0), (-346.0, 375.0), (-506.0, 521.5), (-576.0, 540.0), (-272.5, 570.5), (-491.5, 580.5),
            (-301.0, 581.0), (-306.0, 585.0), (-316.0, 587.5), (-320.5, 590.5), (-328.5, 592.5), (-314.5, 599.0), (-340.5, 614.5), (-525.0, 622.0),
            (-357.0, 625.5), (-334.5, 641.5), (-344.5, 646.0), (-357.5, 646.5), (-350.5, 648.5), (-553.0, 649.5), (-355.0, 652.0), (-360.5, 656.0),
            (-367.5, 661.0), (-372.5, 665.5), (-374.5, 670.5), (-570.0, 691.5), (-624.5, 737.5), (-432.5, 738.5)],
    species=[['pine-b', 'monterey-b', 'pine-a'], ['elm-a', 'elm-b']], treeSets=['trees', 'trees-cypress'],
    look=dict(region='dunes', fescue=True, moor=True, tint=dict(mown=[.76, 1.0, .72], rough=[.88, .98, .78]), leaf=[.6, .68, .6], surf=(-560, 830, 560, -330), sand='#c6a583', native=False, reeds=False, birds=True, farTrees=['pine-b', 'elm-a'], flag='#f4f2ea'),
    teeNames=TEE_NAMES, stimp=10.5,
    shrubs=GORSE,
    paint={CLUBHOUSE: dict(hidden=True, kind='clubhouse'), HUT: dict(hidden=True)},  # drawn by src/courses/royal-county-down.ts
    add=ADD,
    practice=dict(range=dict(tee=at(1100, 1243), toward=at(1182, 1480), width=44, flags=[(75, -8), (110, 9), (150, -10), (200, 6), (240, -4)]), putting=[at(1180.5, 939)], chipping=[at(1168, 888)]),
    credits='Elevation and photographs: NI 3D Coastal Survey 2021, DAERA, and OSNI river basin lidar 2010, both © Crown copyright and database right, Open Government Licence v3.0. Course outlines, paths and buildings: © OpenStreetMap contributors, Overture Maps Foundation. Horizon: Terrain Tiles, AWS.',
)
