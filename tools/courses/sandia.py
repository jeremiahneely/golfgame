"""Sandia Golf Club, Pueblo of Sandia, New Mexico: 18 holes round the Sandia Resort.

The public elevation model leaves out the pueblo's land, so sandia_survey.py grids the ground from an older lidar scan.
Points here are given as `at(e, n)`, metres east and north of UTM 13N (356400, 3896300).
"""
import math, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import sandia_resort as resort, sandia_survey as survey

X0, Y0 = 357600.0, 3897280.0  # the frame's zero; north is straight ahead
def at(e, n): return (e - 1200, 980 - n)
def utm(x, y): return (x - X0, Y0 - y)
def step(p, d, s): return (p[0] + d[0] * s, p[1] + d[1] * s)

# ---------------------------------------------------------------- roads over the cart path
# Deck heights above sea level, spans and widths are measured from the lidar for the first four. The road at the last one
# is newer: its place comes from the 2023 photograph and its height is an estimate that leaves 3 m of headroom.
# `spot` is where the centre lines cross, `road` and `cart` their directions, `span` along the road, `across` along the path.
CROSSINGS = [
    dict(name='Rainbow Road, out', spot=(357276, 3896734), road=(.05, 1), cart=(.993, -.12), span=(-20, 0, 16), top=(1627.42, 1627.5, 1627.32), across=(-4, 7.2)),
    dict(name='Rainbow Road, in', spot=(357259, 3896736), road=(.01, 1), cart=(.993, -.12), span=(-19, 0, 14.5), top=(1626.92, 1626.86, 1626.75), across=(-5.2, 6.2)),
    dict(name='Hummingbird Road, west', spot=(356844, 3896890), road=(-.14, .99), cart=(.993, .12), span=(-25, -5, 14.5), top=(1612.85, 1613.0, 1612.8), across=(-6.5, 8.7)),
    dict(name='Hummingbird Road, east', spot=(357984, 3896821), road=(.15, .99), cart=(.998, .06), span=(-7, 0, 19), top=(1650.33, 1650.33, 1650.0), across=(-8, 10.5), tunnel=5, lane=9),
    dict(name='Jaral Canyon Road', spot=(357006, 3897524.5), road=(-.23, .97), cart=(.969, .245), span=(-6, 0, 6), top=(1613.74, 1613.7, 1613.65), across=(-9.5, 9.5), tunnel=5, lane=9, wings=9),
]
# Jaral Canyon Road comes down off the hill and runs north on a bank.
BANK = dict(line=[(357021, 3897461), (357009.5, 3897510), (357002.8, 3897538), (356986, 3897618)], top=[1614.0, 1613.7, 1613.55, 1609.3], half=9.8)

def _unit(d): l = math.hypot(*d); return (d[0] / l, d[1] / l)
def _decks(zero):
    out = []
    for c in CROSSINGS:
        road, cart = _unit(c['road']), _unit(c['cart']); (a, b) = c['across']; mid = step(c['spot'], cart, (a + b) / 2)
        line = [utm(*step(mid, road, s)) for s in c['span']]; top = [round(t - zero + .03, 2) for t in c['top']]
        if 'tunnel' not in c: out.append(dict(line=line, width=b - a, top=top, thick=.8, kind='road', rail=.85)); continue
        # The road is narrower than the bank it crosses, so it lies as a strip on a wider plastered deck.
        way = dict(line=[utm(*step(c['spot'], cart, a)), utm(*step(c['spot'], cart, b))], width=c['tunnel'])
        out += [dict(line=line, width=b - a, top=top, thick=.6, kind='cart', rail=1, passage=way), dict(line=line, width=c['lane'], top=[round(t + .05, 2) for t in top], thick=.05, kind='road')]
    return out

def dem(w, s, e, n):
    cuts = []
    for c in CROSSINGS:
        cart = _unit(c['cart']); a, b = c['across']; a -= c.get('wings', 0); b += c.get('wings', 0)  # the way in is dug through the foot of the bank
        cuts.append(((step(c['spot'], cart, a - .5), step(c['spot'], cart, b + .5)), c.get('tunnel', 0) / 2 + 2.4 if 'tunnel' in c else 27))
    D = survey.ground(cuts, BANK); r, k = int(survey.N - n), int(w - survey.W)
    return D[r:r + int(n - s), k:k + int(e - w)]

ZERO = float(survey.bare_ground()[int(survey.N - Y0 - 1), int(X0 - survey.W)])  # height of the frame's zero above the sea

# ---------------------------------------------------------------- buildings
LOOK = dict(  # wall, trim; drawn by src/render/pueblo.ts
    hotel=('#c3a184', '#8a6a52'), casino=('#b9957a', '#83624c'), lodge=('#bb9476', '#785842'), porch=('#b28d70', '#73553f'),
    wall=('#b88d68', '#8a6246'), garage=('#b9a48a', '#8d7a64'))
def _building(outline, base, height, kind):
    wall, trim = LOOK[kind]
    return dict(outline=outline, base=round(base, 2), eaves=round(height, 2), ridge=round(height, 2), roof='flat', kind=kind, hidden=True, wall=wall, trim=trim, roofColour='#b9b3a6')
def _foot(outline):
    g = survey.bare_ground(); return min(float(g[int(survey.N - y), int(x - survey.W)]) for x, y in outline)
BUILDINGS = [_building([utm(*p) for p in o], _foot(o) - ZERO, top - _foot(o), kind) for o, top, kind in resort.BLOCKS]
BUILDINGS += [_building([utm(*p) for p in o], _foot(o) - ZERO, h, kind) for o, h, kind in resort.NEWER]

# ---------------------------------------------------------------- plants
def _plants():
    """Splits what the photograph shows into trees and shrubs. Trees throw a deep shadow; its 1.5 m detail swells both."""
    trees, shrubs = [], []
    for x, y, r, light in survey.plants():
        spot = round(x - X0, 1), round(Y0 - y, 1); evergreen = (int(x * 7) + int(y * 3)) % 5 == 0
        if light < 56 and r >= 2: r -= .5; trees.append((*spot, round(min(9.5, 1.8 + 1.8 * r), 1), round(r, 1), int(evergreen)))
        elif r >= 1: shrubs.append((*spot, round(max(.5, min(1.5, r - .9)), 1)))
    return trees, shrubs
TREES, SHRUBS = _plants()

def _oval(x, z, a, b, turn=0):
    c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn)); ring = [(a * math.cos(i * math.pi / 6), b * math.sin(i * math.pi / 6)) for i in range(12)]
    return [(round(x + u * c - v * s, 1), round(z + u * s + v * c, 1)) for u, v in ring]
# The practice ground north of the resort, traced from the 2023 photograph; the map leaves it out.
PRACTICE = dict(
    tee=[[(-74, 3), (-70, -19), (-22, -9), (26, 2), (25, 27), (-20, 21)]],
    fairway=[[(-62, -60), (-60, -200), (-54, -312), (26, -314), (38, -252), (58, -192), (84, -160), (52, -116), (42, -62), (28, -4), (-22, -14), (-66, -24)]],
    green=[_oval(46, 29, 14, 16), _oval(-90, -38, 12, 8, 20)],
    bunker=[_oval(8, -90, 3.5, 7, -35), _oval(13, -112, 3.6, 3.6), _oval(-11.5, -145, 4.5, 10, 20), _oval(27, -198, 4.5, 4.5), _oval(25, -215, 6, 4, -35), _oval(-2, -244, 5.5, 4, -20), _oval(-14, -258, 4, 3.5),
            [(-91, -26), (-85, -23), (-73, -20.5), (-71.5, -15), (-80, -15.5), (-90.5, -21)]])

COURSE = dict(
    name='Sandia Golf Club', place='Pueblo of Sandia, New Mexico',
    blurb='Eighteen holes of desert round the Sandia Resort, with waterfalls at the last and cart tunnels under the roads.',
    order=3, opening=18, epsg=26913, origin=(X0, Y0), toward=(X0, Y0 + 1),
    extent=(-912, 981, -699, 720), cell=1.5,
    ept=['https://usgs-lidar-public.s3.amazonaws.com/NM_Albuquerque_2010/'],
    sentinel='13/S/CU', aerial='NM_Alameda_20230714',
    clear={5: 2, 7: 2, 11: 2.5, 15: 2, 17: 5},
    lots=True, paths_in=True, look=dict(stars=4.5, region='desert', bareEdge=True, balloons=True, season='autumn'), windFrom=10,
    teeNames=['Professional', 'Championship', 'Club', 'Resort', 'Forward'],
    min_tree=99,  # none from the lidar, which is older than most of the planting
    # The last deck is a footbridge over the stream.
    decks=_decks(ZERO) + [dict(line=[(-64.6, 151.6), (-65.6, 157), (-67.2, 165.8)], width=3, top=[-5.35, -5.2, -5.35], thick=.3, kind='wood', rail=1)], buildings=BUILDINGS, trees=TREES, shrubs=SHRUBS,
    practice=dict(range=dict(tee=(-12, 7), toward=(-10, -310), width=66, flags=[(75, -16), (110, 30), (150, -24), (200, 12), (250, -14), (300, 6)]), putting=[(46, 29)], chipping=[(-90, -38)]),
    add=dict(**PRACTICE, water=[[utm(356600 + (800 + x) / 2, 3898050 - (1000 + y) / 2) for x, y in ((1045, 705), (1073, 700), (1081, 740), (1064, 795), (1052, 843), (1022, 850), (1012, 812), (1030, 752))],
        # Two pools on the channel the lidar shows running from the 18th's pond to the hotel's.
        [(-35.2, 158.2), (-34.8, 161.4), (-40, 162.6), (-46, 162.2), (-50.5, 161.6), (-50.6, 159), (-45, 158), (-40, 157.4)],
        [(-54, 158.6), (-53.8, 161.8), (-60, 163), (-66, 162.4), (-71, 160.6), (-71.6, 157.8), (-65, 157), (-59, 157.4)]]),
    drop=dict(building=[utm(*p) for p in resort.REPLACED]),
    credits='Elevation: USGS 3DEP lidar (2010). Trees and turf: USGS aerial photograph (2023) and modified Copernicus Sentinel data 2025-2026. Course outlines, roads and buildings: © OpenStreetMap contributors, Overture Maps Foundation. Horizon: Terrain Tiles, AWS.',
)

# Pars, stroke indexes and yardages are from the club's scorecard as listed by GolfPass. The map has no hole numbers here:
# each hole was found by matching tee-to-green lengths to the card, and all 18 fit.
def hole(par, index, card, green, tees, *line): return dict(par=par, index=index, card=card, green=at(*green), tees=[at(*t) for t in tees], line=[at(*p) for p in line])
HOLES = [
    hole(4, 11, (380, 337, 325, 305, 256), (1615, 704), ((1284, 800), (1326, 773), (1330, 771), (1335, 768), (1386, 738)), (1453, 739)),
    hole(4, 3, (459, 413, 373, 332, 275), (1962, 515), ((1620, 748), (1671, 751), (1698, 722), (1735, 706), (1775, 675)), (1844, 602)),
    hole(3, 17, (189, 179, 179, 152, 132), (2108, 505), ((1965, 588), (1968, 586), (1970, 584), (1990, 562), (2017, 573))),
    hole(4, 15, (515, 449, 406, 363, 300), (1655, 523), ((2111, 453), (2048, 447), (2005, 439), (1967, 449), (1898, 431)), (1870, 470), (1784, 516)),
    hole(5, 5, (662, 637, 610, 557, 501), (971, 377), ((1563, 468), (1541, 452), (1515, 460), (1463, 457), (1412, 463)), (1330, 450), (1204, 414), (1090, 375)),
    hole(4, 1, (403, 374, 374, 338, 281), (521, 513), ((833, 453), (810, 476), (808, 474), (793, 508), (746, 534)), (650, 575)),
    hole(5, 9, (592, 568, 507, 468, 443), (397, 1097), ((360, 572), (370, 594), (364, 650), (373, 672), (373, 716)), (390, 824), (440, 960)),
    hole(3, 13, (191, 181, 165, 155, 110), (553, 1161), ((389, 1172), (412, 1186), (416, 1186), (441, 1192), (461, 1186))),
    hole(4, 7, (480, 421, 395, 354, 272), (971, 1055), ((586, 1190), (640, 1183), (664, 1191), (709, 1219), (803, 1230)), (829, 1184), (925, 1126)),
    hole(4, 12, (421, 402, 350, 322, 280), (1601, 1058), ((1274, 957), (1278, 959), (1287, 1044), (1313, 1074), (1356, 1107)), (1420, 1110)),
    hole(5, 2, (655, 630, 591, 490, 458), (1146, 1491), ((1592, 1112), (1562, 1119), (1526, 1141), (1519, 1253), (1507, 1290)), (1470, 1295), (1349, 1371), (1222, 1463)),
    hole(3, 18, (178, 171, 141, 123, 87), (1219, 1581), ((1070, 1542), (1071, 1567), (1104, 1588), (1111, 1590), (1153, 1600))),
    hole(4, 16, (387, 348, 348, 289, 220), (1561, 1541), ((1222, 1521), (1253, 1541), (1257, 1543), (1307, 1575), (1372, 1597)), (1440, 1590)),
    hole(4, 4, (457, 416, 353, 281, 223), (1593, 1179), ((1609, 1582), (1610, 1544), (1609, 1484), (1540, 1425), (1519, 1378)), (1555, 1330)),
    hole(4, 8, (472, 449, 435, 398, 364), (1995, 1134), ((1592, 1112), (1617, 1096), (1621, 1094), (1646, 1083), (1680, 1059)), (1841, 1027)),
    hole(3, 10, (208, 175, 175, 168, 145), (2104, 998), ((2030, 1164), (2066, 1146), (2070, 1146), (2097, 1142), (2075, 1120))),
    hole(5, 14, (601, 539, 479, 479, 409), (1604, 975), ((2132, 957), (2089, 929), (2034, 922), (2030, 922), (1966, 926)), (1900, 950), (1750, 975)),
    hole(4, 6, (505, 465, 465, 434, 337), (1205, 861), ((1651, 879), (1615, 876), (1611, 876), (1587, 872), (1500, 867)), (1381, 826)),
]
