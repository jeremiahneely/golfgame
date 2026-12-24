"""The Canyons at Blackjack Ridge, Sand Springs, Oklahoma: Floyd Farley, 1958, reworked by Randy Heckenkemper. A city course on a ridge
above canyons of oak woods, with downtown Tulsa on the horizon ten kilometres to the east.

Points are given as `at(e, n)`, metres east and north of UTM 14N (760000, 4005000).

OpenStreetMap has every green, fairway and tee but numbers no holes. The numbers come from the course map on the back of the scorecard
(thecanyonsatblackjackridge.com, "Scorecard"): laid over the survey, all eighteen of its flags fall within about eight metres of a green.
Forward tees fit within a few yards all through the card. Some back tees do not: see the README.
"""
import json, math, sys
from pathlib import Path
import shapely

sys.path.insert(0, str(Path(__file__).resolve().parent))
import blackjack_ridge_survey as survey

X0, Y0 = survey.X0, survey.Y0  # the frame's zero, in the middle of the course; north is straight ahead
def at(e, n): return (round(e + 760000 - X0, 1), round(Y0 - 4005000 - n, 1))
FOUND = json.loads(survey.OUT.read_text()) if survey.OUT.exists() else dict(woods=[], rock=[], creek=[])
PROPERTY = [at(*p) for p in survey.PROPERTY]
WOODS = shapely.union_all([shapely.Polygon(w).buffer(0) for w in FOUND['woods']])

def bunker(e, n, long, short, turn):
    """A bunker newer than the map, placed from the club's own photographs. `turn` is the compass bearing of its long side."""
    a = math.radians(turn); return [at(e + long * c * math.sin(a) + short * s * math.cos(a), n + long * c * math.cos(a) - short * s * math.sin(a))
        for c, s in ((math.cos(t * math.pi / 5) / 2, math.sin(t * math.pi / 5) / 2) for t in range(10))]
NEW_BUNKERS = [bunker(1368.5, 875, 8, 4.5, 328), bunker(959, 718.7, 7, 5, 75), bunker(1163, 803.4, 8, 4.5, 41), bunker(918.5, 952, 5.5, 4.5, 80)]  # 4th, 11th, 15th, 16th
SAND = shapely.union_all([shapely.Polygon(b) for b in NEW_BUNKERS])

def plant(turf, built, hard, edge):
    """Tall grass on the banks too steep to mow. No thickets."""
    return survey.weeds(turf, built, hard), []

def species(x, z, height, radius, solid):
    """Oaks, bare when the survey was flown in winter, and eastern red cedar where a small crown stopped the lidar even so."""
    far = shapely.Polygon(PROPERTY).distance(shapely.Point(x, z))
    if radius < 1.5 and far > 40: return None  # poles
    # Deep in the woods past the edge only one crown in two or three is ever seen.
    if far > 40 and (height < 5 or (int(x * 7) + int(z * 3)) % (3 if far > 140 else 2)): return None
    # The tall evergreens are the pines that line the 1st and 10th in players' photographs.
    if SAND.distance(shapely.Point(x, z)) < 3: return None
    if math.dist((x, z), at(997, 739)) < 2: return None  # it would stand between the camera and the back tee of the 12th
    if solid <= .6: return 0
    if height < 9: return 1
    return 2 if radius < 6.1 and not WOODS.contains(shapely.Point(x, z)) else 0  # in the woods and in wide crowns, oaks that kept their leaves

POND = [at(*p) for p in ((1368.5, 607.8), (1364.1, 599.7), (1364.8, 592.6), (1395.8, 565.1), (1402.1, 566.7), (1410.9, 566.5), (1418.6, 572.5), (1417.2, 586.4), (1421.1, 594.2), (1425.7, 600.6), (1421.6, 606.5), (1419.8, 612.0), (1416.0, 614.3), (1412.4, 607.9), (1407.0, 611.4), (1400.9, 613.3), (1391.7, 615.2), (1378.5, 607.9))]  # the water itself beside the 6th

COURSE = dict(
    name='The Canyons at Blackjack Ridge', place='Sand Springs, Oklahoma',
    blurb='Oak canyons, rock ledges and a par 3 off a cliff, with the Tulsa skyline on the horizon.',
    order=10, opening=12, epsg=26914, origin=(X0, Y0), toward=(X0, Y0 + 1),
    extent=(-610, 660, -510, 510), cell=1.25,
    dem=['1m/Projects/OK_Woodward_UTM15_B6_2016/TIFF/USGS_one_meter_x22y401_OK_Woodward_UTM15_B6_2016', '1m/Projects/OK_Woodward_UTM15_B3_2016/TIFF/USGS_one_meter_x22y401_OK_Woodward_UTM15_B3_2016'],
    ept=[survey.LIDAR % f for f in reversed(survey.FLIGHTS)], lots=True, min_tree=3, max_tree=20, lone_echoes=1.2,
    species=[['elm-a', 'elm-b', 'elm-a'], ['juniper-b', 'juniper-a'], ['pine-a', 'pine-b']], treeSets=['trees', 'trees-juniper'],
    look=dict(stars=3.5, region='woods', forest=True, sand='#efeae0', flag='#c4242b', flags=['#c4242b', '#e8c51f', '#1f4fc0'], stick='#e2c02c', native=False, reeds=False, birds=True, farTrees=['elm-a', 'elm-b']),
    teeNames=['Black', 'Gold', 'Silver', 'Red'], stimp=9.5, windFrom=180,
    paint={at(521, 955): dict(kind='clubhouse', wall='#776d60', roofColour='#4f4841', trim='#4b3527')},
    bounds=PROPERTY, paths_in=True, clear={8: 5, 11: 10, 12: 9, 18: 6},
    # The map's creek runs downhill in one piece, so the survey's level reaches replace it. Its hazard line at the 6th takes in the bank.
    drop=dict(water=[at(1395, 600), at(1217.0, 607.1), at(1144.8, 763.0), at(1181.1, 755.6), at(1047.4, 1051.1), at(1115.6, 964.6)]),
    add=dict(straw=FOUND['woods'], waste=FOUND['rock'], water=[*FOUND['creek'], POND],
             fairway=[[at(*p) for p in ((582, 978), (606, 980), (600, 1100), (588, 1140), (562, 1172), (548, 1204), (500, 1204), (478, 1176), (500, 1110), (545, 1040))]],  # the range
             bunker=NEW_BUNKERS),
    practice=dict(range=dict(tee=at(601, 956.5), toward=at(533, 1200), width=22, flags=[(75, 0), (125, -9), (175, 9), (225, -4)]), putting=[at(567, 950)], chipping=[at(567, 950)]),
    credits='Elevation and trees: USGS 3DEP. Numbers and card: The Canyons at Blackjack Ridge. Woods and rock: USGS lidar (2016-17) and aerial photograph (2022). Course outlines, paths and buildings: © OpenStreetMap contributors, Overture Maps Foundation. Horizon: Terrain Tiles, AWS.',
)

# Pars and yardages are from the club's scorecard of June 2018. It ranks the holes twice, once for the black tees and once for gold and
# silver; these are the gold and silver stroke indexes, which 18Birdies and Hole19 use for every tee.
def hole(par, index, card, green, tees, *line): return dict(par=par, index=index, card=card, green=at(*green), tees=[at(*t) for t in tees], line=[at(*p) for p in line])
HOLES = [
    hole(4, 12, (360, 352, 341, 290), (813, 832), ((531.6, 886.1), (547.1, 872.4), (557.5, 861.9), (571.7, 858.2)), (690, 824)),
    hole(3, 17, (158, 148, 139, 122), (730, 967), ((868, 917), (861.3, 920.9), (848.1, 932.7), (840.4, 938.6))),
    hole(4, 16, (420, 400, 391, 290), (1090, 942), ((758.4, 995.4), (776.7, 1006), (782.2, 1003), (862, 1024.4)), (975, 1036), (1056, 1000)),
    hole(4, 7, (336, 326, 315, 216), (1377, 884), ((1117.5, 943.1), (1125, 941.1), (1134, 931.6), (1138.7, 930.3)), (1250, 922)),
    hole(5, 10, (510, 500, 480, 403), (1477, 553), ((1412.1, 932.9), (1410.1, 925.9), (1414.1, 916.5), (1410.6, 914.5)), (1390, 770), (1415, 660)),
    hole(3, 18, (167, 157, 145, 135), (1342, 627), ((1455, 529.5), (1447, 543), (1440.9, 555.3), (1431.2, 551.6))),
    hole(4, 3, (414, 399, 370, 360), (1114, 900), ((1343.8, 647.9), (1347.4, 671), (1348.6, 689.6), (1348.1, 702.8)), (1333, 725), (1275, 845), (1185, 890)),
    hole(5, 2, (540, 470, 445, 380), (745, 1072), ((1135.2, 929.1), (1109.2, 1009), (1097.7, 1037.3), (1057.9, 1087.4)), (1025, 1100), (960, 1128), (860, 1136)),
    hole(3, 6, (180, 146, 135, 119), (661, 955), ((637.2, 1115.8), (640.5, 1087), (640.3, 1073.8), (638.8, 1058.7))),
    hole(4, 13, (360, 345, 325, 293), (831, 895), ((522.5, 908.6), (537.5, 903.3), (547.2, 905.7), (562.7, 894.7)), (700, 899)),
    hole(4, 15, (310, 285, 275, 212), (955, 706), ((863.2, 901.4), (861.3, 884.1), (860.8, 866.6), (860.8, 849.7)), (867, 744), (902, 714)),
    hole(3, 9, (169, 156, 147, 138), (1142, 783), ((1002.9, 737.3), (1015.8, 729), (1014.6, 755.1), (1024.5, 747.7))),
    hole(5, 1, (474, 462, 440, 374), (1366, 407), ((1158.4, 749.4), (1167.9, 738.1), (1174.1, 728.6), (1185.2, 719.9)), (1228, 655), (1295, 515)),
    hole(3, 14, (194, 154, 135, 88), (1336, 568), ((1433.5, 426.2), (1421.7, 444.2), (1409, 463.5), (1396.5, 522.3))),
    hole(4, 8, (330, 320, 303, 280), (1162, 822), ((1313.7, 602.7), (1305.7, 615.7), (1311.9, 630.2), (1306.4, 649)), (1282, 692)),
    hole(4, 11, (320, 310, 270, 258), (908, 948), ((1164.4, 857.1), (1146.4, 856.1), (1129.7, 849), (1081.5, 849.5)), (1080, 868), (985, 872)),
    hole(5, 5, (511, 499, 440, 406), (399, 622), ((822.6, 761.5), (809.1, 760.8), (784.8, 776), (721.4, 764.2)), (620, 756), (520, 712)),
    hole(4, 4, (380, 370, 350, 300), (493, 880), ((345.8, 648.7), (355.1, 654), (375.6, 667.3), (389.5, 676.8)), (440, 715), (505, 785)),
]
