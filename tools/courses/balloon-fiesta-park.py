"""The pitch and putt at the Golf Center at Balloon Fiesta Park, Albuquerque: six par 3s of 65 to 185 yards beside the launch field.

No map numbers its holes, and OpenStreetMap has no golf features here at all. The bunkers, the chain of pools and most greens were
traced from the USGS aerial of 2020 and the 2018 lidar; which green each hole plays to, and every tee, are guesses that fit the
city's six lengths and the only description found of the layout: four open holes, then two with water in play.
Lengths are from the scorecard listed by TheGrint. The city's page gives the range of 35 lit tees and says putting and chipping
are practised on the pitch and putt greens.
"""
import math

import shapely
import shapely.ops

E0, N0 = 354380.0, 3895750.0  # UTM 13N; the frame's zero, in the middle of the course, with north straight ahead
def at(e, n): return (round(e - E0, 2), round(N0 - n, 2))
def px(x, y): return at(354270 + x / 5, 3895970 - y / 5)  # a spot on the 2020 aerial, enlarged to five pixels to the metre


def oval(c, a, b, turn=0):
    t, n = math.radians(turn), 14
    return [(c[0] + a * math.cos(i / n * 2 * math.pi) * math.cos(t) - b * math.sin(i / n * 2 * math.pi) * math.sin(t),
             c[1] + a * math.cos(i / n * 2 * math.pi) * math.sin(t) + b * math.sin(i / n * 2 * math.pi) * math.cos(t)) for i in range(n)]


def pad(c, to, length=6, width=5):
    """A teeing ground round `c`, square to a shot at `to`."""
    a = math.atan2(to[1] - c[1], to[0] - c[0]); co, s = math.cos(a), math.sin(a)
    return [(c[0] + u * length / 2 * co - v * width / 2 * s, c[1] + u * length / 2 * s + v * width / 2 * co) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))]


# Greens: (centre, half width, half depth, turn). The first six are the holes in order; the last is for practice only.
EAST, NORTHWEST, NORTHEAST = at(354430, 3895843), at(354366, 3895936), at(354440, 3895915)
WEST, SOUTHWEST, SOUTH, PRACTICE = at(354360, 3895870), at(354308, 3895761), at(354362, 3895676), at(354363, 3895837)
NORTH = at(354396, 3895940)
GREENS = [(EAST, 11, 9, 0), (NORTHWEST, 7.5, 11, 20), (NORTHEAST, 8.5, 8, 0), (WEST, 10, 8, 0), (SOUTHWEST, 8, 9, 0), (SOUTH, 8.5, 8, 0), (PRACTICE, 9, 8, 0), (NORTH, 5, 5, 0)]
TEES = [at(354385, 3895680), at(354424.5, 3895817), at(354382, 3895928), at(354429, 3895906), at(354366, 3895854), at(354299, 3895748)]

# The chain of pools that winds down the west side, as stretches of one stream.
STREAM = [px(*p) for p in ((345, 950), (300, 1000), (280, 1030), (295, 1085), (305, 1150), (335, 1215), (340, 1275), (345, 1325), (365, 1370), (340, 1425), (362, 1460), (378, 1495))]
def pools(line, width=4.2, piece=9):
    s = shapely.LineString(line); n = math.ceil(s.length / piece); out = []
    for i in range(n):
        part = shapely.ops.substring(s, i * s.length / n, min(s.length, (i + 1) * s.length / n + .6))
        out.append([tuple(map(float, p)) for p in part.buffer(width / 2 * (1 + .25 * math.sin(i * 2.4)), quad_segs=3).exterior.coords][:-1])
    return out

BUNKERS = [[px(*p) for p in o] for o in (
    ((245, 640), (300, 632), (352, 642), (402, 680), (420, 728), (448, 750), (442, 785), (410, 815), (376, 808), (384, 765), (342, 752), (318, 730), (346, 702), (322, 678), (262, 678)),
    ((150, 870), (188, 852), (226, 866), (212, 897), (176, 916), (150, 902)),
    ((244, 892), (281, 892), (286, 950), (252, 956)),
    ((322, 955), (326, 968), (300, 978), (268, 1008), (272, 1045), (276, 1088), (248, 1082), (234, 1000), (256, 984), (288, 968)),
    ((330, 1113), (388, 1113), (390, 1196), (376, 1202), (398, 1218), (422, 1250), (422, 1304), (396, 1312), (378, 1268), (366, 1202), (346, 1180)),
)]

# The range is hit north-north-east up the launch field from the curved edge by the pro shop.
BAY = at(354455, 3895579)
BEARING = math.radians(19)
FAR = at(354455 + 366 * math.sin(BEARING), 3895579 + 366 * math.cos(BEARING))
def along(out, side):
    """`out` metres down the range and `side` metres right of its middle line."""
    s, c = math.sin(BEARING), math.cos(BEARING)
    return at(354455 + out * s + side * c, 3895579 + out * c - side * s)

# The golf ground: the launch field's south-west corner, from the levee across to the road on the east.
EDGE = [(354345, 3895600), (354318, 3895627), (354298, 3895660), (354288, 3895700), (354283, 3895750), (354292, 3895800), (354312, 3895860), (354338, 3895925),
        (354356, 3895978), (354450, 3895968), (354530, 3895975), (354635, 3895950), (354625, 3895820), (354602, 3895730), (354555, 3895590)]
# The rest of the launch field's lawn, up to its round north end, clockwise from the north-west.
FIELD = [(354358, 3895975), (354455, 3896218), (354490, 3896310), (354512, 3896350), (354560, 3896378), (354645, 3896391), (354725, 3896388), (354800, 3896372), (354840, 3896345), (354882, 3896328),
         (354850, 3896180), (354800, 3896050), (354725, 3895830), (354690, 3895722), (354612, 3895706), (354555, 3895590)]
SOUTH_EDGE = [(354535, 3895567), (354500, 3895560), (354455, 3895560), (354420, 3895566), (354385, 3895578), (354360, 3895590)]

COURSE = dict(
    name='Balloon Fiesta Park', place='Balloon Fiesta Park, Albuquerque',
    blurb='A six-hole pitch and putt beside the launch field, at sunrise on a mass ascension morning. Mind the balloons.',
    order=5, opening=3, epsg=26913, origin=(E0, N0), toward=(E0, N0 + 100),
    extent=(-160, 510, -660, 280), cell=1,
    dem=['1m/Projects/NM_MRCOG_2018_C20/TIFF/USGS_1M_13_x35y390_NM_MRCOG_2018_C20'],
    ept=['https://usgs-lidar-public.s3.amazonaws.com/NM_MRCOG_B1_2018/'],
    teeNames=['White'], level_tees=True, stimp=9, lots=True,
    look=dict(region='desert', bareEdge=True, reeds=False, stars=1, season='autumn', balloons='ascent'),
    bounds=[at(*p) for p in EDGE + SOUTH_EDGE], grounds=[[at(*p) for p in ((354362, 3895590), (354390, 3895515), (354440, 3895505), (354480, 3895545), (354420, 3895567))]],
    add=dict(
        turf=[[at(*p) for p in EDGE[:8] + FIELD + SOUTH_EDGE]],
        green=[oval(c, a, b, t) for c, a, b, t in GREENS],
        tee=[pad(t, GREENS[i][0]) for i, t in enumerate(TEES)] + [[along(o, s) for o, s in ((-5, -30), (3, -30), (3, 30), (-5, 30))]],
        fairway=[[along(o, s) for o, s in ((12, -32), (200, -38), (335, -30), (335, 30), (200, 38), (12, 32))]],
        bunker=BUNKERS,
        water=pools(STREAM),
    ),
    # The gravel lanes that cut the lawn into squares; the map has them as asphalt streets.
    drop=dict(path=[(50, -29), (40, -199), (200, -140), (147, -288), (129, -423), (279, -368), (233, -520), (326, -220), (320, -94), (419, -469)]),
    paths=[dict(line=[at(*p) for p in line], width=7, kind='dirt') for line in (
        ((354346, 3895603), (354374, 3895628), (354380, 3895642), (354420, 3895748), (354485, 3895924), (354565, 3896147), (354647, 3896388)),
        ((354562, 3895610), (354612, 3895712), (354660, 3895862), (354745, 3896091), (354842, 3896348)),
        ((354356, 3895973), (354485, 3895924), (354660, 3895862), (354725, 3895834)),
        ((354456, 3896200), (354565, 3896147), (354745, 3896091), (354812, 3896062)),
    )],
    practice=dict(range=dict(tee=BAY, toward=FAR, width=56, flags=[(75, -9), (125, 14), (175, -12), (225, 10), (275, -8), (325, 6)]),
                  putting=[PRACTICE], chipping=[PRACTICE, NORTH]),
)

def hole(index, card, green, tee): return dict(par=3, index=index, card=(card,), green=green, tees=[tee], line=[])
HOLES = [hole(i + 1, y, GREENS[i][0], TEES[i]) for i, y in enumerate((185, 145, 65, 85, 120, 105))]
