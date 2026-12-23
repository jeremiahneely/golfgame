"""Prairie Dunes Country Club, Hutchinson, Kansas: Perry Maxwell, 1937, and Press Maxwell, 1957. Eighteen holes in tall prairie.

Points are given as `at(e, n)`, metres east and north of UTM 14N (600000, 4216000).

The map has every green, fairway, tee, bunker and range green but numbers no holes. Greens were matched to the scorecard by
length and by published descriptions, and all 18 fit: most tees measure within a few yards of the card.
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import prairie_dunes_survey as survey

X0, Y0 = 601000.0, 4216800.0  # the frame's zero, beside the clubhouse; north is straight ahead
def at(e, n): return (round(e - 1000, 1), round(800 - n, 1))
def frame(e, n): return (round(e - X0, 1), round(Y0 - n, 1))

settle = survey.settle  # the map sits up to 5 m off the ground

PROPERTY = None  # set by plant(), the mapped edge of the club

def plant(turf, built, hard, edge):
    """Called with rasters of the mapped outlines on the survey's cells. Returns the grass height, its corner and the thickets."""
    global PROPERTY
    PROPERTY = edge; tall = survey.grass(turf, built, hard)
    near = edge.buffer(25)
    import shapely; shapely.prepare(near)
    # A thicket is several bushes about chest high.
    rng = np.random.default_rng(6); shrubs = []
    for e, n, r in survey.thickets(tall):
        if not near.contains(shapely.Point(*frame(e, n))): continue
        turn = rng.uniform(0, 2 * np.pi)
        for k in range(3 if r > 1.9 else 2):
            a = turn + k * 2 * np.pi / (3 if r > 1.9 else 2) + rng.uniform(-.4, .4); out = r * rng.uniform(.4, .62)
            shrubs.append((*frame(e + np.cos(a) * out, n + np.sin(a) * out), round(float(rng.uniform(.65, 1.15)), 1)))
    return tall, shrubs

# The cottonwoods the 15th is played through. A lean trunk or a forked one has no crown above its foot, so tree tops say little
# about where they stand: these feet are lidar returns between 1 and 10 m up, and match a photograph from the back tee.
# Metres down the hole from the back tee, metres right of its line, height, crown radius, model, and the way it leans in
# degrees, 0 down the hole and 90 to the right. Crowns next to the gap lean away from it, which keeps it open to the sky.
CHUTE, ON, RIGHT = np.array((1757.7, 1055.3)), np.array((-.9707, .2402)), np.array((.2402, .9707))
FORK, TALL, LEAN = 3, 4, 5
GROVE = [
    (29.9, -.5, 30, 5.4, TALL, 75), (44, 4.4, 29, 6, LEAN, 95), (60.3, 1.8, 29, 5.6, TALL, 90), (50, 8.6, 30, 6.5, TALL, 60), (52, 17, 27, 6, LEAN, 60),
    (72.5, 12.8, 26, 7, FORK, 110), (83.4, 6.6, 23, 5.5, LEAN, 85), (91.7, 13, 22, 6, TALL, 90), (72.6, 25.5, 25, 6, TALL, 40), (66.4, 21, 26, 7, FORK, 60),
    (15.4, 3.2, 28, 6, LEAN, 118), (24.3, 5.6, 27, 6, TALL, 100), (20.2, 22.6, 29, 7.5, FORK, 90), (8.2, 9.8, 27, 6, LEAN, 130), (6.5, 13, 27, 6, TALL, 80),
    (1.4, 15, 26, 7, FORK, 100), (15.3, 20.5, 29, 6, TALL, 90), (-5, 17.4, 24, 5.5, LEAN, 80),
    (30.3, -12.8, 29, 7.6, FORK, 238), (29, -16.2, 27, 6, TALL, 270), (38.6, -14.4, 28, 6, LEAN, 262), (41.3, -17.4, 28, 6, TALL, 270), (45.5, -24, 27, 6.5, TALL, 200),
    (51, -24.4, 27, 6, LEAN, 275), (55, -28, 26, 7, FORK, 300), (64, -23.5, 24, 6, TALL, 270), (17.5, -17, 28, 7, FORK, 262)]
def grove():
    out = []
    for on, right, height, radius, model, lean in GROVE:
        way = np.cos(np.radians(lean)) * ON + np.sin(np.radians(lean)) * RIGHT
        out.append((*at(*(CHUTE + on * ON + right * RIGHT)), height, radius, model, float(np.arctan2(way[1], way[0]))))
    return out
# The 12th's cottonwoods stand in the open, one by one along both sides of the fairway, broad and low. Their feet come from the
# same low returns, and agree with an aerial photograph from above the fairway. Easting, northing, height, crown radius, model, and
# the way the crown lies from the foot in degrees, 0 east and 90 north.
BROAD, VASE = 7, 8
BRIAR = [
    (1268.5, 1410.8, 21.5, 9, VASE, 20), (1257.2, 1422, 23.4, 9.2, BROAD, 300), (1256, 1438, 21.5, 7, VASE, 60), (1257.8, 1463.3, 20.8, 8.5, BROAD, 150), (1260.6, 1457.9, 19, 7.4, VASE, 330),  # right
    (1241.1, 1365, 22, 9.6, BROAD, 190), (1243.6, 1334.7, 15.5, 6.4, VASE, 170), (1221, 1381, 18, 7.8, BROAD, 60), (1225.6, 1420.6, 21.7, 8.6, VASE, 230), (1215.4, 1427, 21.5, 8, BROAD, 170),  # left
    (1211.2, 1445, 17.5, 7.6, VASE, 200), (1193.3, 1435.3, 19.3, 7.5, BROAD, 200),
    (1269.3, 1210.5, 20.8, 9, BROAD, 120), (1263.5, 1203, 16, 6.4, VASE, 200), (1319.6, 1173.6, 22, 9.6, BROAD, 60), (1313.5, 1151.5, 18.8, 7.6, VASE, 160), (1327.1, 1147.6, 18, 7.4, VASE, 300), (1342.6, 1139.6, 16, 6.2, VASE, 0)]  # by the tees
def briar(): return [(*at(e, n), height, radius, model, float(np.radians(way))) for e, n, height, radius, model, way in BRIAR]
def in_briar(x, z): return any(np.hypot(x + 1000 - e, 800 - z - n) < radius + 2.5 for e, n, _, radius, _, _ in BRIAR)

def in_grove(x, z):
    d = np.array((x + 1000, 800 - z)) - CHUTE
    return -12 < d @ ON < 98 and abs(d @ RIGHT) < 31

def species(x, z, height, radius, solid):
    """Cottonwoods where trees are tall, eastern red cedar where a small crown stops the lidar, elm and hackberry elsewhere."""
    import shapely
    far = PROPERTY.distance(shapely.Point(x, z))
    if radius < 1.7 and (far > 45 or height > 12): return None  # power lines and flagpoles
    # The woods and gardens beyond the fence are only ever seen from afar, so every second tree does.
    if far > 45 and (height < 4.5 or (int(x * 7) + int(z * 3)) % (3 if far > 160 else 2)): return None
    if in_grove(x, z) or height > 6 and in_briar(x, z): return None  # planted by hand, above
    if height > 20: return 6
    if height > 14: return 2
    return 1 if solid > .7 and height < 8.5 else 0

COURSE = dict(
    name='Prairie Dunes', place='Hutchinson, Kansas',
    blurb='Eighteen holes in sand dunes and waist-high prairie grass, where the wind never rests.',
    order=6, opening=8, epsg=26914, origin=(X0, Y0), toward=(X0, Y0 + 1),
    extent=(-645, 860, -830, 785), cell=1.25,
    dem=['1m/Projects/KS_Statewide_2018_A18/TIFF/USGS_1M_14_x60y422_KS_Statewide_2018_A18'],
    ept=[survey.EPT], lots=True, min_tree=2.6, level_tees=True,
    species=[['elm-a', 'elm-b'], ['juniper-b', 'juniper-a'], ['cottonwood', 'cottonwood', 'elm-a'],
             ['cottonwood-fork'], ['cottonwood-tall'], ['cottonwood-lean'], ['cottonwood-fork', 'cottonwood-tall', 'cottonwood-tall', 'cottonwood-lean'], ['cottonwood-broad'], ['cottonwood-vase']],
    treeSets=['trees', 'trees-juniper', 'trees-cottonwood'], trees=grove() + briar(),
    look=dict(region='prairie', sand='#d9c6a3', native=False, reeds=False, birds=True, bareEdge=True, farTrees=['elm-a', 'elm-b', 'cottonwood']),
    teeNames=['Gold', 'Blue', 'White', 'Silver', 'Bronze'], stimp=11,
    windFrom=180,  # the wind blows from the south here most days
    add=dict(
        green=[[at(*p) for p in ((901, 471), (903, 480), (910, 486), (917, 485), (925, 478), (927, 470), (921, 460), (915, 454), (906, 455), (902, 462))]],  # a small green in the prairie beside the range
        # Sand laid bare by the wind and by diggers, from the photograph.
        waste=[[at(*p) for p in ((1553, 1291), (1562, 1288), (1580, 1279), (1597, 1272), (1596, 1258), (1589, 1245), (1577, 1244), (1570, 1262), (1558, 1277))]]),
    practice=dict(range=dict(tee=at(861, 416), toward=at(825, 190), width=46, greens=[at(818, 372), at(816, 333), at(868, 336), at(857, 280), at(803, 244)]), putting=[at(1015, 537)], chipping=[at(986, 717)]),
    credits='Elevation and trees: USGS 3DEP. Prairie and turf: USGS lidar (2018) and aerial photograph (2022). Course outlines, paths and buildings: © OpenStreetMap contributors, Overture Maps Foundation. Horizon: Terrain Tiles, AWS.',
)

# Pars, stroke indexes and yardages are from the club's scorecard as listed by GolfPass. Names are from GolfClubAtlas, which gives none for the last.
def hole(name, par, index, card, green, tees, *line): return dict(**({'name': name} if name else {}), par=par, index=index, card=card, green=at(*green), tees=[at(*t) for t in tees], line=[at(*p) for p in line])
HOLES = [
    hole('Carey Lane', 4, 7, (467, 445, 401, 390, 385), (703, 323), ((999.6, 583.5), (980.8, 577.2), (939.5, 588), (931, 573), (929.1, 570.7)), (795, 505), (722, 400)),
    hole('Willow', 3, 15, (170, 170, 142, 138, 138), (580, 220), ((707.4, 288.5), (706.4, 288), (698.3, 266.7), (696.8, 266.7), (696.3, 266.7))),
    hole('Wild Plum', 4, 13, (365, 330, 308, 272, 202), (686, 535), ((551.4, 249), (584.7, 262.4), (594.2, 280.4), (611, 305.7), (660.4, 353.6)), (684, 415)),
    hole('Hill Top', 3, 17, (174, 174, 150, 134, 134), (631, 629), ((745.9, 522.9), (745.4, 523.4), (742.1, 542.2), (721.4, 547.2), (720.9, 547.4))),
    hole('Quail Ridge', 4, 3, (482, 430, 402, 391, 365), (488, 228), ((579, 653.1), (597.5, 603.5), (583.2, 581.6), (587.7, 569.1), (581, 525.5)), (530, 430)),
    hole('Cedar', 4, 11, (403, 385, 360, 324, 275), (869, 146), ((519.4, 203), (526.4, 200.5), (536.3, 170.2), (583.4, 164.7), (586.2, 166)), (740, 137)),
    hole('South Wind', 5, 9, (521, 521, 487, 429, 429), (983, 530), ((930.4, 66.9), (930.4, 67.4), (929.9, 90.4), (907.7, 146), (907.7, 146.5)), (940, 330), (955, 440)),
    hole('Dunes', 4, 1, (471, 440, 417, 359, 291), (632, 767), ((989.4, 594.5), (964, 587), (935.1, 571.7), (893.2, 597.6), (742.1, 542.7)), (765, 635), (690, 672)),
    hole('Meadow Lark', 4, 5, (474, 430, 400, 320, 320), (978, 639), ((603.1, 815.9), (640.8, 819.9), (656.3, 810.7), (719.4, 765.5), (719.4, 765)), (800, 745), (900, 695)),
    hole('Yucca', 3, 16, (185, 175, 160, 128, 85), (1185, 705), ((1086.2, 567.9), (1089.2, 576.9), (1090.2, 593.4), (1101.4, 621.3), (1101.6, 621.7))),
    hole('Honey Locust', 4, 2, (538, 495, 426, 415, 347), (1308, 1138), ((1213.8, 670.5), (1296.1, 711.6), (1251.2, 759.4), (1245.2, 772), (1275.3, 835.1)), (1297, 905), (1325, 1010)),
    hole('Briar Patch', 4, 8, (395, 395, 371, 323, 249), (1222, 1481), ((1367.9, 1152.1), (1367.4, 1152.3), (1354.9, 1177.4), (1305.6, 1198.6), (1298.2, 1258.4)), (1285, 1310), (1262, 1390)),
    hole('Sumac', 4, 10, (452, 395, 357, 276, 276), (1508, 1305), ((1219.1, 1557.9), (1239.5, 1523.8), (1262.4, 1495.5), (1295.3, 1428.4), (1295.6, 1427.9)), (1362, 1358), (1440, 1328)),
    hole('Cottonwood', 4, 12, (409, 375, 324, 281, 257), (1731, 1115), ((1501.2, 1369.7), (1518.2, 1353.6), (1548, 1306.7), (1557.5, 1262.8), (1548.2, 1239.2)), (1598, 1158)),
    hole('The Chute', 3, 18, (204, 180, 169, 134, 134), (1582, 1098), ((1755.9, 1055.8), (1736.7, 1054.9), (1730.2, 1055.9), (1699.6, 1065.2), (1699.1, 1065.4))),
    hole('Blue Stem', 4, 4, (431, 420, 396, 349, 249), (1315, 801), ((1519.8, 1120.9), (1519, 1118.5), (1535.5, 1087.2), (1523.3, 1039), (1489.9, 943.2)), (1425, 912)),
    hole('Pheasant Hollow', 5, 6, (531, 500, 477, 447, 447), (1239, 316), ((1351.6, 776), (1324.9, 764.9), (1318.4, 744.9), (1294.1, 721.1), (1294.3, 720.6)), (1285, 600), (1256, 430)),
    hole('', 4, 14, (396, 396, 372, 352, 284), (1135, 580), ((1195.7, 225.9), (1195.7, 226.4), (1177.1, 245.9), (1186.3, 265.4), (1154.7, 312.6)), (1140, 420)),
]
# The back markers stand where the photograph was taken from, clear of the big cottonwood on the right.
HOLES[14]['exact'] = True
