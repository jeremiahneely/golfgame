"""Oakmont Country Club, near Pittsburgh: Henry Fownes, 1903, restored by Gil Hanse and Jim Wagner in 2023, as it was for the U.S. Open of 2025.

Points are metres east and south of UTM 17N (599600, 4487200): x to the right, y down on a map with north up. The frame of the game is the same.
`oakmont_survey.py` traces the course into `oakmont-map.json`; `oakmont.md` says what is measured and what is guessed.
"""
import math, sys
from pathlib import Path

import numpy as np, shapely

sys.path.insert(0, str(Path(__file__).resolve().parent))
import oakmont_survey as survey
plant, dem = survey.plant, survey.dem
MAP = survey.MAP

# par, stroke index, lengths from the Championship, Green, Blue and White tees, green, corners of the line of play, and a point in each teeing ground.
CARD = [
    (4, 5, (482, 465, 445, 420), (221, 336), [(40, 398)], [(-204, 452), (-188, 448), (-169, 441), (-149, 436)]),
    (4, 9, (346, 345, 335, 320), (635, 158), [(530, 222)], [(352, 310), (375, 300)]),
    (4, 1, (467, 460, 415, 380), (549, -253), [(598, -95)], [(660, 160), (654, 130), (635, 104)]),
    (5, 13, (612, 560, 535, 470), (437, 182), [(528, -60), (495, 110)], [(500, -350), (500, -335), (505, -297), (501, -269), (504, -244)]),
    (4, 7, (410, 405, 370, 350), (479, -130), [(440, 10)], [(396.5, 232), (399, 211), (402, 189)]),
    (3, 15, (203, 195, 180, 165), (425, -242), [], [(428, -61), (426, -90)]),
    (4, 3, (487, 435, 390, 370), (316, 43), [(340, -110)], [(412, -380), (405, -343), (394.5, -319), (392, -290)]),
    (3, 11, (293, 250, 225, 205), (361, 255), [], [(370, -7), (367, 29), (363, 55)]),
    (5, 17, (475, 475, 460, 440), (-172, 380), [(20, 338)], [(233, 274)]),
    (4, 6, (460, 460, 445, 435), (174, 199), [(-80, 292)], [(-227, 328), (-207, 321)]),
    (4, 14, (398, 380, 355, 315), (-139, 236), [(-10, 183)], [(187, 111), (183, 114), (132, 133)]),
    (5, 8, (663, 615, 590, 555), (145, -144), [(-70, 90), (0, -5)], [(-227, 328), (-212, 298), (-197, 274), (-187, 256), (-178, 240)]),
    (3, 18, (186, 175, 155, 140), (17, -99), [], [(147, -197), (133, -182), (118, -171)]),
    (4, 12, (381, 380, 360, 345), (-201, 192), [(-135, 45)], [(-45, -124), (-57, -84)]),
    (4, 2, (509, 485, 460, 430), (-190, -232), [(-217, -30)], [(-226.6, 227), (-226, 213), (-223, 185), (-222, 155)]),
    (3, 16, (237, 230, 210, 185), (-367, -231), [], [(-168, -280), (-184, -276), (-201, -273)]),
    (4, 10, (317, 315, 295, 270), (-303, -85), [(-385, -140)], [(-505, -275), (-491, -258), (-475, -238)]),
    (4, 4, (505, 500, 450, 420), (-255, 312), [(-262, 90)], [(-270.5, -147), (-270, -132), (-266, -94), (-266, -72)]),
]


def tees():
    """Where each set of markers stands: on the hole's own teeing grounds, at the card's distance along the line of play."""
    grounds = [shapely.Polygon(o) for o in MAP['tees']]; out = []
    for number, (_, _, card, green, line, spots) in enumerate(CARD, 1):
        mine = {i: g for i, g in enumerate(grounds) if any(g.distance(shapely.Point(p)) < 1 for p in spots)}; middle = min((shapely.Polygon(o) for o in MAP['greens']), key=lambda g: g.distance(shapely.Point(green))).centroid.coords[0]
        way = [*line, middle]; rest = sum(math.dist(a, b) for a, b in zip(way, way[1:])); row = []
        cells = [(x, y, g.exterior.distance(shapely.Point(x, y))) for g in mine.values() for x in np.arange(g.bounds[0], g.bounds[2], .5) for y in np.arange(g.bounds[1], g.bounds[3], .5) if g.buffer(-1.3).contains(shapely.Point(x, y))]
        for yards in card:
            x, y, _ = min(cells, key=lambda c: abs(math.dist(c[:2], way[0]) + rest - yards * .9144) - .25 * min(c[2], 3) + sum(20 for q in row if .1 < math.dist(q, c[:2]) < 1)); row.append((round(float(x), 2), round(float(y), 2)))
            off = (math.dist((x, y), way[0]) + rest) / .9144 - yards
            if abs(off) > 6: print(f'hole {number}: the {yards} yard tee measures {off:+.0f}')
        out.append(row)
    return out
HOLES = [dict(par=par, index=index, card=card, green=green, tees=row, line=line, exact=True) for (par, index, card, green, line, _), row in zip(CARD, tees())]
WAYS = shapely.union_all([shapely.LineString([h[5][0], *h[4], h[3]]) for h in CARD]); shapely.prepare(WAYS)


# The middle of the turnpike; the map has a line for each carriageway.
TURNPIKE = [(193, -462), (201, -388), (206.5, -350), (209, -314), (210, -236), (210, -166), (211.5, -28), (212.5, 2), (215, 24), (218, 58), (223, 90), (229.5, 117), (237, 145), (243.5, 173), (260.5, 230), (285, 308), (310.5, 395), (326, 445), (342, 495)]
BRIDGES = [[(229.7, 232.4), (309.8, 210.7)], [(252.4, 287.5), (318, 262.8)], [(274, 371.8), (299, 363.2), (360.3, 342)]]
CLEAR = shapely.union_all([shapely.LineString(TURNPIKE).buffer(14.5), *(shapely.LineString(b).buffer(w) for b, w in zip(BRIDGES, (2, 2, 7)))]); shapely.prepare(CLEAR)


def species(x, z, height, radius, solid):
    """Oaks, maples and ashes on the hillsides; what the survey, flown before the leaves were out, could not see through is a white pine or a spruce."""
    far = WAYS.distance(shapely.Point(x, z))
    if CLEAR.distance(shapely.Point(x, z)) < max(1.5, .8 * radius): return None  # over the turnpike or a bridge
    # Deep in the woods, and among the houses, nobody sees one trunk behind another.
    if far > 70 and hash((round(x * 10), round(z * 10))) % 100 < (35 if far < 120 else 62): return None
    if radius < 1.2 and height > 9: return None  # poles and wires
    if solid > .8 and height > 5: return 2 if height > 13 else 3
    return 0 if height > 14 else 1


def ribbon(line, w): return [list(p) for p in shapely.LineString(line).buffer(w, cap_style='flat').exterior.coords[:-1]]
# The turnpike splits the course in two. Its cutting is out of bounds; two footbridges join the halves.
WEST = [(-540, 505), (-540, -300), (-520, -318), (-330, -305), (-160, -305), (-140, -210), (-60, -190), (60, -215), (160, -225), (186, -170), (186, -40), (203, 60), (214, 130), (218, 200), (228, 238), (246, 262), (252, 290), (262, 340), (262, 366), (140, 402), (20, 435), (-90, 463), (-190, 500)]
EAST = [(345, 330), (322, 270), (312, 215), (300, 130), (290, 40), (287, -60), (290, -150), (320, -230), (345, -320), (395, -420), (480, -420), (560, -330), (610, -280), (650, -120), (690, 60), (700, 190), (680, 225), (600, 245), (470, 285), (380, 318)]
LINK = [ribbon([(205, 237), (318, 208)], 9), ribbon([(240, 289), (328, 259)], 9)]
BOUNDS = shapely.union_all([shapely.Polygon(o) for o in (WEST, EAST, *LINK)])
E = [list(p) for p in shapely.geometry.polygon.orient(shapely.Polygon(BOUNDS.exterior), -1).exterior.coords[:-1]]


# The clubhouse stands 16.5 degrees off the grid; `house` reads its own plan, metres north along the front and out toward the course, as src/courses/oakmont-clubhouse.ts does.
TURN = math.pi / 2 + .288
def house(x, z, ox=-232, oz=393, turn=TURN): return (ox + x * math.cos(turn) + z * math.sin(turn), oz - x * math.sin(turn) + z * math.cos(turn))
def solid(x0, x1, z0, z1, base, high, kind='clubhouse', **at): return dict(outline=[house(x, z, **at) for x, z in ((x0, z0), (x1, z0), (x1, z1), (x0, z1))], base=base, eaves=round(high - base, 2), ridge=round(high - base, 2), roof='flat', kind=kind, hidden=True)
HOUSE = [solid(-18.9, 20.4, -19.2, -.8, 17, 27.5), solid(4.9, 22.2, -66, -10.5, 16, 26.5), solid(-21, 23.7, -10.4, 4.6, 17, 23.2), solid(-56.6, -21, -19.6, 4.7, 15, 24.5), solid(-32.6, -21.6, -38, -19.6, 17, 25), solid(-21.4, 5.2, -36.2, -10, 17, 23.2),
         solid(37.8, 56.6, -50, -20.4, 14, 22.05, 'house'), solid(-11.2, 11.2, -8.3, 8.6, 11.5, 22, 'house', ox=-301.6, oz=327.6), solid(-11.2, 11.2, -8.3, 8.6, 10, 20.5, 'house', ox=-303.4, oz=298, turn=math.pi / 2)]
# Asphalt of the car park, the drive and its oval, from the aerial photograph.
DRIVES = [([(-322, 283), (-321, 400), (-320, 505)], 23), ([(-312, 345), (-284, 345), (-266, 342)], 9), ([(-262, 345), (-257, 356), (-246, 363), (-232, 364), (-224, 372), (-217, 398), (-207, 436), (-208, 444), (-216, 449)], 3), ([(-310, 415), (-297, 418), (-284, 432), (-262, 446)], 13),
          ([(-262, 446), (-278, 462), (-290, 492)], 20), ([(-306, 420), (-303, 450)], 14)]
SHELTERS = [(-291, -147), (324, -205), (474, -181), (381, 16), (-33, -42), (581, 103)]


COURSE = dict(
    name='Oakmont', place='Oakmont, Pennsylvania',
    blurb='The hardest course in America: the Church Pews, deep ditches and the fastest greens anywhere, with the turnpike running through the middle.',
    order=4, opening=3, epsg=26917, origin=(survey.E0, survey.N0), toward=(survey.E0, survey.N0 + 100), extent=(-545, 745, -462, 495), cell=1,
    ept=[survey.LIDAR], lots=True, min_tree=3, max_tree=36, lone_echoes=1.5, level_tees=True, tee_slide=0, clear_paths=True, detail=45, bounds=E,
    species=[['hardwood-a', 'hardwood-b'], ['elm-a', 'elm-b', 'hardwood-b'], ['pine-a'], ['pine-b']], treeSets=['trees', 'trees-georgia'],
    look=dict(region='woods', fescue=True, forest=True, plants='bluestem', leaf=[.78, .84, .7], sand='#efeadf', flag='#c22a2e', native=False, reeds=False, birds=True, farTrees=['hardwood-a', 'elm-a', 'hardwood-b'], stars=5),
    teeNames=['Championship', 'Green', 'Blue', 'White'], stimp=13.5,
    drop={**MAP['drop'], 'path': [(200, -100), (217, 10), (220, 40), (-218, 366), (270, 221.7), (285, 275.4)]},
    paths=[dict(line=TURNPIKE, width=29), *(dict(line=q, width=w, kind='road') for q, w in DRIVES), *(dict(line=q, width=3) for q in ([(211, 236), (222, 234.6), (231, 232)], [(307, 211.5), (311, 210.4)], [(249, 289), (254, 287)], [(316, 263.6), (320.5, 262)]))],
    # The survey is of bare earth: two footbridges for the players and Hulton Road cross the cutting.
    decks=[
        dict(line=BRIDGES[0], width=3.6, top=[-2.73, -3.28], thick=.35, kind='cart', rail=1.15), dict(line=BRIDGES[1], width=3.6, top=[-3.62, -4.24], thick=.35, kind='cart', rail=1.15),
        dict(line=BRIDGES[2], width=13.5, top=[-.15, -.75, -2.15], thick=.5, kind='road', rail=.95),
    ],
    buildings=HOUSE, paint={**{p: dict(drop=True) for p in ((-306.5, 298), (-296, 339), (-278, 356), (-280, 390), (-255, 401))}, **{p: dict(hidden=True, kind='shelter') for p in SHELTERS}, (-196, 342): dict(hidden=True, kind='starter'), **{p: dict(wall='#40664b', roofColour='#6a6d72', trim='#f2f1ea') for p in ((224, 226), (-15, -222))}},
    felled=[(-218.5, 402)],
    add=dict(tee=MAP['tees'] + MAP['range'], bunker=[[list(p) for p in survey.keyhole(o)] for o in MAP['bunkers']], fairway=MAP['fairways'], green=MAP['greens']),
    practice=dict(range=dict(tee=(-372, 141), toward=(-440, -70), width=56, flags=[(75, -12), (115, 14), (150, -8), (190, 10)]), putting=[(-206, 385), (-324, 165)], chipping=[(-493, 62)]),
    credits='Elevation and trees: USGS 3DEP lidar (2024, 2019). Fescue: USDA NAIP photograph. Course outlines, paths and buildings: © OpenStreetMap contributors, Overture Maps Foundation. Horizon: Terrain Tiles, AWS.',
)
