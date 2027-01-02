"""The North Course at the University of New Mexico, Albuquerque: nine holes from 1942 between the medical campus and Netherwood.

The map has one set of tees, some off their pads and numbered for the wrong hole, so all three sets are placed here instead.
The 1 m elevation model shows most tees as raised, level pads, and each one below sits on the pad that matches the card's yardage.
No pad shows for the red tees of the 1st, 2nd and 3rd; those three are set by yardage alone.
"""
import math

COURSE = dict(
    name='UNM North', place='University of New Mexico, Albuquerque',
    blurb='Nine holes from 1942: green corridors through bare desert, lined with old trees.',
    order=2, opening=3, epsg=26913,                            # UTM zone 13N, metres
    origin=(352300.0, 3885000.0), toward=(352300.0, 3885100.0),  # north up, so x is east and z is south
    extent=(-330, 280, -565, 560),
    dem=['1m/Projects/NM_MRCOG_2018_C20/TIFF/USGS_1M_13_x35y389_NM_MRCOG_2018_C20'],
    ept=['https://usgs-lidar-public.s3.amazonaws.com/NM_MRCOG_B1_2018/'],
    sentinel='13/S/CU', aerial='NM_Albuquerque_East_20230714',
    teeNames=['Blue', 'White', 'Red'],
    look=dict(stars=4, bareEdge=True, reeds=False),                     # the reservoir is lined, and desert runs on past the fence
    # Car parks beside the course, as short wide roads.
    paths=[dict(line=l, width=w, kind='road') for l, w in (
        (((-12, 447), (-21, 486)), 32), (((-50, 402), (-74, 500)), 26), (((-46, 300), (-37, 370)), 26), (((236, 312), (236, 440)), 36),
        (((244, 503), (172, 503)), 66), (((95, 516), (157, 517)), 34), (((84, 535), (28, 534)), 20), (((-176, 383), (-153, 380)), 22))],
    practice=dict(putting=[(21.5, 462)]),                      # no range here, only a small putting green by the 1st tee
    water_classes=('pond',),                                   # the irrigation reservoir inside the 7th, 8th and 9th
)

# Pars, men's stroke indexes and card yardages (blue, white, red) are as listed by GolfPass.
HOLES = [
    dict(par=4, index=11, card=(449, 416, 331), green=(-88, 34), tees=((5, 440), (5, 417), (-4, 336)), line=((0, 290), (-35, 150))),
    dict(par=3, index=17, card=(153, 143, 117), green=(-261, -1), tees=((-138, -55), (-140, -31), (-163, -30)), line=[]),
    dict(par=4, index=13, card=(370, 336, 283), green=(-230, -501), tees=((-256, -163), (-265.7, -191.9), (-262, -251)), line=((-262, -330),)),
    dict(par=4, index=1, card=(434, 402, 343), green=(-199, -126), tees=((-163, -524), (-166, -490), (-171, -437)), line=((-182, -330),)),
    dict(par=4, index=7, card=(412, 387, 337), green=(192, -107), tees=((-162, -115), (-151, -116), (-114, -119)), line=((20, -105),)),
    dict(par=4, index=3, card=(430, 392, 340), green=(209, 280), tees=((234, -101), (228, -72), (226, -27)), line=((220, 60),)),
    dict(par=4, index=15, card=(336, 324, 284), green=(158, -36), tees=((143, 274), (140, 260), (137.7, 228.5)), line=((142, 150),)),
    dict(par=3, index=9, card=(212, 164, 103), green=(-96, -58), tees=((101, -52), (58, -50), (4, -35)), line=[]),
    dict(par=5, index=5, card=(509, 499, 407), green=(68, 435), tees=((-59, -9), (-49, 9), (-9.5, 74)), line=((38, 128), (70, 225))),
]

# The running trail round the course and the track between the 5th and 8th are packed dirt; the map does not say so.
TRAILS = [
    [(-307, -250), (-293, -338), (-300, -434), (-283, -496)],
    [(-126, -548), (-145, -542), (-190, -538), (-239, -529), (-267, -515), (-294, -487), (-302, -462), (-307, -373), (-309, -309), (-306, -237), (-313, -163), (-308, -86), (-295, -18), (-287, 12), (-278, 21), (-287, 72), (-285, 95), (-270, 219), (-257, 289), (-246, 332), (-235, 349), (-215, 365), (-190, 367), (-127, 362), (-95, 372), (-89, 377), (-52, 387), (-18, 393)],
    [(-137, -142), (-157, -137), (-170, -131), (-172, -117), (-153, -87), (-156, -79), (-167, -71), (-195, -60), (-282, -34), (-297, -26)],
    [(-137, -321), (-128, -321)],
    [(-131, -545), (-133, -458)],
    [(240, 330), (241, 322), (245, 175), (253, -15), (251, -84), (244, -113), (231, -127), (201, -135), (116, -141), (-53, -140), (-139, -144), (-139, -239), (-132, -443), (-133, -458), (-145, -488), (-148, -531), (-160, -540)],
    [(-158, -97), (-92, -94), (-39, -78), (1, -73), (127, -74), (183, -69)],
    [(241, 322), (181, 293), (158, 280), (91, 279), (86, 477), (46, 474), (15, 483), (10, 480), (7, 470), (6, 454), (-18, 426), (-17, 346), (-41, 215), (-58, 159), (-108, 102), (-116, 86), (-124, 44), (-125, 7), (-131, -10), (-149, -14), (-258, 23), (-278, 21)],
    [(-31, 271), (-38, 270)],
    [(231, -127), (262, -137)],
]
COURSE['paths'] += [dict(line=t, width=2.2, kind='dirt') for t in TRAILS]


def pad(at, to, length=9, width=7):
    """A teeing ground round `at`, square to a shot at `to`."""
    a = math.atan2(to[1] - at[1], to[0] - at[0]); c, s = math.cos(a), math.sin(a)
    return [(at[0] + u * length / 2 * c - v * width / 2 * s, at[1] + u * length / 2 * s + v * width / 2 * c) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))]


def oval(x, z, a, b, turn=0):
    t, n = math.radians(turn), 14
    return [(x + a * math.cos(i / n * 2 * math.pi) * math.cos(t) - b * math.sin(i / n * 2 * math.pi) * math.sin(t),
             z + a * math.cos(i / n * 2 * math.pi) * math.sin(t) + b * math.sin(i / n * 2 * math.pi) * math.cos(t)) for i in range(n)]


COURSE['add'] = dict(
    tee=[pad(t, (h['line'] or [h['green']])[0]) for h in HOLES for i, t in enumerate(h['tees'])],
    green=[oval(21.5, 462, 11, 10), oval(-18, 527, 13, 8)],    # the two practice greens by the clubhouse
)
COURSE['drop'] = dict(
    path=[(-296, -374), (-299, -43), (-181, -66), (-132, -321), (-132, -502), (76, -140), (11, -73), (-18, 367), (-34, 270), (246, -132)],  # replaced by TRAILS
    green=[(-18, 527)],                                        # mapped as the whole lawn round it
    # Every mapped tee: those off their pads, and the practice green that is tagged as one.
    tee=[(-168, -492), (-266, -189), (-158, -115), (229, -72), (63, -50), (-143, -37), (-48, 10), (148, 246), (137, 229), (6, 413), (24, 462)],
)

# Trees the March 2018 survey has that are not there: checked against USDA's aerial photograph (NAIP).
# The first two, on the left of the 7th, are one big crown that the survey search counted as three, reaching into the fairway.
COURSE['felled'] = [(142.5, 35.5), (133.5, 32.5),
    # Open grass, bare ground, roofs or parked cars in the photograph.
    (235, 137.5), (114, -505.5), (171.5, -504.5), (119.5, -504), (160.5, -504), (222.5, -404),
    (-76, -378.5), (-140.5, -341.5), (-111.5, -327.5), (-295, -283.5), (143.5, -268), (146, -227),
    (122.5, -198.5), (-30.5, -147.5), (237, -143), (-274, -116), (-211.5, -81), (-304.5, -67),
    (-303.5, -59), (-284.5, -58), (-303, -7), (-254.5, 55.5), (-95, 106), (-266.5, 120),
    (-141, 161), (-257.5, 198), (-235, 228.5), (-277.5, 233.5), (-141, 239), (-272.5, 281),
    (-283, 301), (-289.5, 328.5), (-279, 347.5), (-278.5, 351.5), (-260, 361.5), (-261, 375),
    (-262, 377.5), (-243.5, 392.5), (-291.5, 395)]
