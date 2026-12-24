"""Paako Ridge Golf Club, Sandia Park, New Mexico: Ken Dye, 2000. The original eighteen, at 2,000 m on the east side of the Sandias.

Points are given as `at(e, n)`, metres east and north of UTM 13N (370000, 3890000).

OpenStreetMap has every green, tee, fairway and bunker and the edge of the watered grass, but numbers no holes. They were found by matching
lengths to the scorecard: from the back tees all eighteen measure within 16 yards of it, and the tees in front of them follow.
It also fits what golfers write: a 4th green 85 m long in tiers, the 9th and 15th with ponds at the green, the 16th over water, and
the back tee of the 17th on the side of a granite knob, 25 m above its green. The third nine, of 2005, begins beyond the edge of this ground.
"""
import json, sys
from pathlib import Path
import shapely

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
X0, Y0 = 379200.0, 3896500.0  # the frame's zero; north is straight ahead
def at(e, n): return (round(e - 9200, 1), round(6500 - n, 1))
FOUND = HERE / 'paako-ridge-survey.json'  # written by paako_ridge_survey.py from the same map
FOUND = json.loads(FOUND.read_text()) if FOUND.exists() else dict(turf=[], bounds=None)
GRASS = shapely.union_all([shapely.Polygon(t).buffer(0) for t in FOUND['turf']]); shapely.prepare(GRASS)

def species(x, z, height, radius, solid):
    """Rocky Mountain juniper and pinon, and ponderosas in the draws."""
    far = GRASS.distance(shapely.Point(x, z))
    # The brush goes on for a mile. Away from the holes one plant in two or three stands for it, so that phones can draw it.
    if far > 45 and (int(x * 7) + int(z * 3)) % (4 if far > 110 else 2): return None
    if height > 7.5: return 2
    return 1 if height > 2 * radius * .95 or (height > 3.6 and int(x * 3) % 3 == 0) else 0  # pinons, darker and more upright

def ring(e, n, r): return [at(e + r * a, n + r * b) for a, b in ((1, 0), (.7, .7), (0, 1), (-.7, .7), (-1, 0), (-.7, -.7), (0, -1), (.7, -.7))]
# The practice ground is not on the map. It is traced from the 2023 photograph.
RANGE_TEE = [at(*p) for p in ((10055, 6983), (10067, 6996), (10107, 6981), (10158, 6985), (10161, 6960), (10148, 6930), (10115, 6925), (10081, 6935), (10058, 6952))]
RANGE = [at(*p) for p in ((10067, 6997), (10084, 7023), (10104, 7088), (10134, 7135), (10169, 7181), (10188, 7224), (10220, 7229), (10248, 7212), (10262, 7185), (10257, 7150), (10227, 7112), (10219, 7077), (10192, 7058), (10178, 7000), (10160, 6986), (10107, 6982))]
CHIPPING = [at(*p) for p in ((9999, 6949), (10006, 6956), (10017, 6962), (10025, 6960), (10026, 6953), (10019, 6944.5), (10008, 6939.5), (10001, 6942))]
CHIP_SAND = [at(*p) for p in ((10008.5, 6935.5), (10021, 6941), (10023, 6939.5), (10017, 6936), (10010, 6933.5))]
CHIP_GRASS = [at(*p) for p in ((9995, 6949), (10003, 6959), (10016, 6967), (10030, 6974), (10033, 6960), (10027, 6944), (10024, 6936), (10010, 6930), (9998, 6936))]
def wide(p, by): return [(round(x, 1), round(z, 1)) for x, z in shapely.Polygon(p).buffer(by).simplify(.3).exterior.coords[:-1]]

COURSE = dict(felled=[(475.5, -139.0)],
    name='Paako Ridge', place='Sandia Park, New Mexico',
    blurb='Ken Dye\'s fairways through juniper and granite on the high side of the Sandias, with a tee on top of a crag.',
    order=5, opening=17, epsg=26913, origin=(X0, Y0), toward=(X0, Y0 + 1),
    extent=(-985, 1130, -755, 655), cell=1.5,
    dem=['1m/Projects/NM_North_Central_FEMA_R6_Lidar_2016_D17/TIFF/USGS_1M_13_x37y390_NM_North_Central_FEMA_R6_Lidar_2016_D17',
         '1m/Projects/NM_North_Central_FEMA_R6_Lidar_2016_D17/TIFF/USGS_1M_13_x38y390_NM_North_Central_FEMA_R6_Lidar_2016_D17'],
    ept=['https://usgs-lidar-public.s3.amazonaws.com/NM_NorthCentral_B2_2016/'],
    teeNames=['Black', 'Blue', 'Green', 'Brown', 'Gray'], stimp=10.5, min_tree=2, level_tees=True, lots=True, paths_in=True, bounds=FOUND['bounds'],
    clear={3: 4, 7: 3, 9: 4, 11: 5, 12: 6, 13: 5, 16: 6, 17: 4},
    species=[['juniper-a', 'juniper-c'], ['juniper-b', 'juniper-a'], ['pine-a', 'pine-b']], treeSets=['trees', 'trees-juniper'],
    look=dict(stars=4.5, region='desert', bareEdge=True, pinon=True, sand='#dccdae', reeds=False, farTrees=['juniper-a', 'juniper-b', 'juniper-c']),
    paint={at(10045, 6798): dict(kind='clubhouse', roof='flat', eaves=5.6, ridge=5.6, wall='#b89a78', trim='#5a4433', roofColour='#cfc9bd'),
           at(10034, 6845): dict(wall='#b3957a', trim='#5a4433', roofColour='#b39a80'), at(10203, 6819): dict(kind='shed', wall='#c9bda4', roofColour='#d8ceb4')},
    add=dict(turf=[*FOUND['turf'], wide(RANGE + RANGE_TEE[2:], 3), wide(RANGE_TEE, 3), CHIP_GRASS], tee=[RANGE_TEE, ring(8672, 6181, 4)], fairway=[RANGE], green=[CHIPPING], bunker=[CHIP_SAND]),
    practice=dict(range=dict(tee=at(10110, 6956), toward=at(10222, 7212), width=60, flags=[(75, -8), (110, 14), (150, -14), (190, 12), (225, -10), (260, 6)]), putting=[at(9995, 6864)], chipping=[at(10012, 6951)]),
    credits='Elevation and trees: USGS 3DEP. Practice ground: USGS aerial photograph (2023). Course outlines, paths and buildings: © OpenStreetMap contributors, Overture Maps Foundation. Horizon: Terrain Tiles, AWS.',
)

# Pars, stroke indexes and yardages (black, blue, green, brown, gray) are the club's, as listed by GolfPass for its first two nines.
# It ranks each nine apart, odd numbers on the first and even on the second, so together they make a card for eighteen.
def hole(par, index, card, green, tees, *line): return dict(par=par, index=index, card=card, green=at(*green), tees=[at(*t) for t in tees], line=[at(*p) for p in line])
HOLES = [
    hole(4, 13, (433, 414, 371, 349, 330), (9609, 6836), ((9990.1, 6892.3), (9973.8, 6892), (9951.1, 6901.9), (9913, 6906.5), (9895.2, 6907.7)), (9757, 6899)),
    hole(4, 11, (399, 385, 360, 335, 315), (9200, 6651), ((9556.1, 6713.7), (9541, 6712.4), (9519.2, 6711.3), (9495.5, 6707), (9476, 6711.3)), (9335, 6694)),
    hole(5, 5, (608, 577, 542, 517, 452), (8640, 6353), ((9094.8, 6649.4), (9069.3, 6641.3), (9042.6, 6622.3), (9022.3, 6609.1), (8966.4, 6589.3)), (8854, 6567), (8703, 6470)),
    hole(3, 17, (182, 166, 149, 123, 77), (8425, 6475), ((8560.8, 6373.1), (8550, 6380), (8538.6, 6388.1), (8517.1, 6406.3), (8469.7, 6417.4))),
    hole(5, 7, (554, 542, 522, 504, 487), (8640, 6868), ((8314.1, 6497.4), (8319.8, 6509), (8317.4, 6529.6), (8326.2, 6549.8), (8332.7, 6564.1)), (8412, 6697), (8514, 6832)),
    hole(4, 15, (330, 312, 297, 280, 262), (8875, 7079), ((8687.5, 6848), (8696.1, 6858.7), (8707.1, 6873.8), (8717.5, 6888.1), (8725.1, 6898)), (8822, 7032)),
    hole(4, 1, (493, 480, 448, 423, 409), (9230, 6879), ((8952, 7183.4), (8955.6, 7147.4), (8964.4, 7130.2), (8967.2, 7119.5), (8972.9, 7105.5)), (9024, 6955), (9075, 6930)),
    hole(3, 9, (266, 255, 237, 216, 200), (9525, 6798), ((9290.7, 6878.1), (9303.6, 6880.6), (9324.8, 6885.9), (9344.2, 6880.7), (9358.7, 6875.5))),
    hole(4, 3, (462, 443, 425, 395, 371), (9966, 6804), ((9541.8, 6757.3), (9559.5, 6760.5), (9587.2, 6767.6), (9613.8, 6784), (9633.3, 6787.5)), (9816, 6812)),
    hole(4, 10, (415, 404, 381, 360, 339), (9559, 6640), ((9917.4, 6743.2), (9902, 6739.8), (9881.8, 6736.2), (9864.4, 6731.3), (9846.1, 6729)), (9690, 6714)),
    hole(4, 2, (453, 430, 370, 350, 335), (9235, 6326), ((9546.1, 6585.9), (9534.3, 6567.7), (9495.4, 6555.8), (9501.3, 6520.8), (9483.9, 6499.2)), (9350, 6440)),
    hole(5, 14, (545, 527, 499, 478, 435), (8737, 6049), ((9173.1, 6271.4), (9165.9, 6260.3), (9146.4, 6235.7), (9128.8, 6216.1), (9097.1, 6211.3)), (9010, 6165), (8862, 6100)),
    hole(4, 16, (386, 367, 340, 317, 280), (8304, 5915), ((8630.1, 6028.3), (8615, 6017.7), (8591.4, 6007.8), (8574.5, 5997.1), (8546.9, 5973.3)), (8452, 5950)),
    hole(3, 8, (271, 245, 224, 200, 176), (8538, 6052), ((8302.9, 5988.5), (8328.1, 5994.2), (8350.1, 5999.3), (8368, 6001.3), (8387, 6009.2))),
    hole(5, 4, (640, 624, 582, 545, 494), (8948, 6496), ((8643.3, 6056), (8644.8, 6070.5), (8655.8, 6099.3), (8666.7, 6137.1), (8672, 6181)), (8695, 6262), (8792, 6440)),
    hole(3, 18, (230, 175, 154, 123, 104), (9038, 6447), ((8873, 6325.6), (8909, 6353.5), (8927.9, 6363.8), (8950.5, 6376), (8956.5, 6386))),
    hole(4, 12, (421, 408, 393, 356, 345), (9482, 6652), ((9126.3, 6517.3), (9137.8, 6520.9), (9150.7, 6523.5), (9183.7, 6536.7), (9194.2, 6541.7)), (9345, 6594)),
    hole(4, 6, (474, 464, 433, 394, 344), (10001, 6737), ((9607.4, 6614.9), (9628, 6622), (9643, 6628.7), (9674.6, 6632.6), (9722.1, 6635.8)), (9845, 6628)),
]
