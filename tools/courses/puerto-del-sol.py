"""Puerto del Sol, Albuquerque: the city's nine-hole course on Girard Boulevard, south of the university.

The map has every green, fairway, bunker and tee of the nine holes. Added here from the 2023 aerial photograph: the putting
green by the clubhouse, the curved grass range tee, the bare ground, the asphalt cart paths and the water tank on the hill.
The mapped tees hold one marker each, so the three sets are set out along them by the card's yardages, measured back from
the green. The 2nd's back tee stands on a short pad of its own past the mapped one. The 8th's back tee would fall outside
the property, so from the back it plays about 465 yards, not the card's 495.
"""


# Frame: x is metres east of (353100 E), z metres south of (3881100 N).
def frame(x, y):
    """A point on the half-metre aerial cut-outs the outlines were traced from."""
    return (round(x / 4 - 214.5, 1), round(y / 4 - 425, 1))


def lower(x, y): return (round(x / 4 - 214.5, 1), round(y / 4 - 21, 1))


def chart(x, y):
    """A point on the range cut-out."""
    return (round(x / 5 - 210, 1), round(-10 + y / 5, 1))


def box(at, to, length, width):
    import math
    a = math.atan2(to[1] - at[1], to[0] - at[0]); c, s = math.cos(a), math.sin(a)
    return [(round(at[0] + u * length / 2 * c - v * width / 2 * s, 1), round(at[1] + u * length / 2 * s + v * width / 2 * c, 1)) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))]


def disc(x, z, r, n=24):
    import math
    return [(round(x + r * math.cos(i / n * 2 * math.pi), 1), round(z + r * math.sin(i / n * 2 * math.pi), 1)) for i in range(n)]


TANK = (1.0, -231.5)
LIGHTS = [(-156.6, 55.1, 13.3), (-159.5, 129.2, 11.8)]             # floodlights behind the range tee: x, z and height, from the lidar
# Echoes the tree search takes for trees: a mast on the putting green, and a sapling between the 4th's markers.
NOT_TREES = [(-146.5, 209.0), (-92.5, -258.5)] + [p[:2] for p in LIGHTS]


def species(x, z, h, r, solid):
    """Nothing where a pole or lamp stands; otherwise what leaves no light through is an evergreen."""
    if any(abs(x - a) < 3 and abs(z - b) < 3 for a, b in NOT_TREES) or (h > 6 and r < 1.2): return None
    return int(solid > .62)


COURSE = dict(
    name='Puerto del Sol', place='Albuquerque, New Mexico',
    blurb='The city’s short, friendly nine off Girard: broad turf round a big water tank, with the Sandias to the east.',
    order=3, opening=5, epsg=26913,                                # UTM zone 13N, metres
    origin=(353100.0, 3881100.0), toward=(353100.0, 3881200.0),    # north up, so x is east and z is south
    extent=(-235, 225, -440, 395),
    dem=['1m/Projects/NM_MRCOG_2018_C20/TIFF/USGS_1M_13_x35y389_NM_MRCOG_2018_C20'],
    ept=['https://usgs-lidar-public.s3.amazonaws.com/NM_MRCOG_B1_2018/'],
    sentinel='13/S/CU', aerial='NM_Albuquerque_East_20230714',
    teeNames=['Championship', 'Regulation', 'Forward'],
    look=dict(bareEdge=True, reeds=False, stars=2, softEdge=True),   # upkeep as rated by Jeremiah; the photograph shows no crisp edges
    lots=True,
    water_classes=('pond',),                                       # the irrigation pond on the west side
    practice=dict(
        range=dict(tee=(-122.0, 166.0), toward=(34.0, 6.0), width=36, flags=[(50, -8), (100, 10), (150, -10), (200, 6)], greens=[(34.0, 6.0)]),
        putting=[chart(310, 1070)], chipping=[(-86.0, 262.0)]),
    paint={(-32.0, -258.0): dict(kind='shed', wall='#cbc3b2', roofColour='#e4e2da')},   # the pump house: no windows, white roof from the air
    drop=dict(building=[TANK]),                                    # the tank is drawn by src/courses/puerto-del-sol.ts
    buildings=[dict(outline=disc(*TANK, 19.4), above=8.0, kind='wall', hidden=True)]
        + [dict(outline=[(x - .25, z - .25), (x + .25, z - .25), (x + .25, z + .25), (x - .25, z + .25)], above=h, kind='wall', hidden=True) for x, z, h in LIGHTS],
    add=dict(
        green=[[chart(*p) for p in ((232, 985), (275, 975), (320, 1000), (360, 1035), (398, 1070), (395, 1110), (370, 1150), (330, 1170), (280, 1160), (240, 1120), (225, 1060))]],
        tee=[  # the range's curved grass tee, and the 2nd's back pad
            [chart(*p) for p in ((265, 215), (262, 600), (300, 730), (370, 840), (450, 920), (530, 985), (640, 1040), (780, 1070),
                                 (780, 1015), (655, 975), (550, 915), (460, 830), (405, 740), (385, 640), (390, 215))],
            box((77.5, 322.0), (100.0, 100.0), 9, 8),
        ],
        # Grass covers nearly all of the property, thin and brown in places; without this those patches would play as desert.
        # Left out: the dirt along the north fence, the yard by the pond and the paving round the clubhouse.
        turf=[[frame(*p) for p in ((108, 70), (560, 75), (1000, 118), (1390, 140), (1400, 180), (1510, 250), (1505, 700), (1490, 1330), (1650, 1310))]
              + [lower(*p) for p in ((1650, 50), (1630, 1440), (1600, 1480), (1625, 1540), (1620, 1610), (40, 1555), (38, 1195), (150, 1190), (230, 1145), (320, 1110), (380, 1060), (345, 990),
                                     (290, 992), (130, 998), (150, 790), (170, 200), (170, 95), (240, 95), (300, 130), (380, 130), (490, 0))]
              + [frame(*p) for p in ((460, 1600), (410, 1480), (395, 1400), (160, 1340), (140, 1180), (100, 1130), (95, 500))]],
        waste=[  # bare ground: east of the 3rd, and round the tank's hill
            [frame(*p) for p in ((1100, 480), (1250, 500), (1270, 700), (1255, 900), (1190, 912), (1140, 760), (1095, 600))],
            [frame(*p) for p in ((600, 610), (720, 598), (860, 605), (955, 665), (992, 755), (978, 840), (890, 903), (800, 862), (735, 760), (640, 690))],
            [frame(*p) for p in ((420, 335), (525, 325), (545, 440), (470, 500), (430, 445))],
        ],
    ),
)

COURSE['paths'] = [dict(line=l, width=2.4, kind='cart') for l in (
    [frame(*p) for p in ((140, 215), (225, 172), (330, 195), (430, 245), (520, 320), (545, 390), (545, 500), (600, 560), (650, 650), (720, 720))],
    [frame(*p) for p in ((545, 500), (600, 565), (690, 580), (800, 570))],
    [frame(*p) for p in ((1320, 365), (1340, 400), (1420, 440), (1480, 490), (1490, 560), (1455, 600), (1445, 680))],
    [frame(*p) for p in ((1170, 1190), (1230, 1340), (1330, 1470), (1360, 1520))],
    [frame(*p) for p in ((1455, 1150), (1420, 1270), (1365, 1400), (1300, 1520))],
    [frame(*p) for p in ((1230, 1345), (1350, 1405), (1450, 1412))],
    [frame(*p) for p in ((1395, 1290), (1440, 1350), (1520, 1450), (1600, 1520))],
    [frame(*p) for p in ((460, 1400), (480, 1430), (500, 1600))],
    [frame(*p) for p in ((700, 1460), (800, 1505), (900, 1560))],
    [lower(*p) for p in ((1175, 1095), (1160, 1180), (1158, 1250), (1050, 1258), (975, 1235))],
    [lower(*p) for p in ((1545, 1360), (1555, 1440), (1530, 1520), (1490, 1585), (1380, 1580), (1250, 1555), (1130, 1500))],
)]

# Pars, men's stroke indexes and yardages (championship, regulation, forward) are as listed by GolfPass.
HOLES = [
    dict(par=3, index=16, card=(182, 160, 135), green=(45.3, 262.3), tees=((-112.5, 227.8), (-97.7, 231.3), (-75.4, 236.2)), line=[], exact=True),
    dict(par=4, index=10, card=(394, 364, 343), green=(95.3, -36.5), tees=((77.5, 322.0), (80.4, 295.3), (82.3, 276.2)), line=((100.0, 100.0),), exact=True),
    dict(par=4, index=14, card=(327, 300, 278), green=(-43.5, -303.9), tees=((87.0, -69.5), (81.9, -86.3), (76.7, -105.7)), line=((56.0, -184.0), (30.0, -268.0), (-4.0, -298.0)), exact=True),
    dict(par=4, index=4, card=(325, 295, 274), green=(41.6, -37.1), tees=((-99.3, -280.9), (-92.6, -268.5), (-80.1, -253.9)), line=((-48.0, -216.0), (4.0, -132.0)), exact=True),
    dict(par=4, index=2, card=(372, 357, 342), green=(-146.6, -324.9), tees=((-0.3, -48.7), (-7.5, -53.2), (-18.5, -61.4)), line=((-76.0, -104.0), (-134.0, -184.0), (-148.0, -252.0)), exact=True),
    dict(par=4, index=8, card=(341, 320, 298), green=(130.0, -344.7), tees=((-169.4, -392.0), (-157.4, -390.7), (-138.1, -385.1)), line=((-80.0, -368.0), (28.0, -348.0)), exact=True),
    dict(par=3, index=18, card=(184, 164, 115), green=(112.4, -129.4), tees=((147.5, -293.9), (143.7, -276.0), (139.1, -248.6)), line=[], exact=True),
    dict(par=5, index=6, card=(495, 459, 402), green=(150.3, 340.4), tees=((182.1, -81.8), (183.4, -76.3), (180.7, -57.6)), line=((166.0, -20.0), (160.0, 120.0)), exact=True),
    dict(par=4, index=12, card=(347, 326, 305), green=(-168.8, 319.9), tees=((144.6, 368.6), (125.6, 365.6), (106.6, 362.6)), line=((40.0, 352.0), (-68.0, 340.0)), exact=True),
]
