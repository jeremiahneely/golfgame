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
    (5, 13, (612, 560, 535, 470), (437, 182), [(528, -60), (495, 110)], [(494, -357), (500, -335), (505, -297), (501, -269), (504, -244)]),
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


def species(x, z, height, radius, solid):
    """Oaks, maples and ashes on the hillsides; what the survey, flown before the leaves were out, could not see through is a white pine or a spruce."""
    far = WAYS.distance(shapely.Point(x, z))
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


COURSE = dict(
    name='Oakmont', place='Oakmont, Pennsylvania',
    blurb='The hardest course in America: the Church Pews, deep ditches and the fastest greens anywhere, with the turnpike running through the middle.',
    order=4, opening=3, epsg=26917, origin=(survey.E0, survey.N0), toward=(survey.E0, survey.N0 + 100), extent=(-545, 745, -462, 495), cell=1,
    ept=[survey.LIDAR], lots=True, min_tree=3, max_tree=36, lone_echoes=1.5, level_tees=True, tee_slide=0, clear_paths=True, detail=45, bounds=E,
    species=[['hardwood-a', 'hardwood-b'], ['elm-a', 'elm-b', 'hardwood-b'], ['pine-a'], ['pine-b']], treeSets=['trees', 'trees-georgia'],
    look=dict(region='woods', fescue=True, forest=True, plants='bluestem', leaf=[.78, .84, .7], sand='#efeadf', flag='#c22a2e', native=False, reeds=False, birds=True, farTrees=['hardwood-a', 'elm-a', 'hardwood-b'], stars=5),
    teeNames=['Championship', 'Green', 'Blue', 'White'], stimp=13.5,
    drop=MAP['drop'],
    add=dict(tee=MAP['tees'] + MAP['range'], bunker=[[list(p) for p in survey.keyhole(o)] for o in MAP['bunkers']], fairway=MAP['fairways'], green=MAP['greens']),
    practice=dict(range=dict(tee=(-372, 141), toward=(-440, -70), width=56, flags=[(75, -12), (115, 14), (150, -8), (190, 10)]), putting=[(-206, 385), (-324, 165)], chipping=[(-493, 62)]),
    credits='Elevation and trees: USGS 3DEP lidar (2024, 2019). Fescue: USDA NAIP photograph. Course outlines, paths and buildings: © OpenStreetMap contributors, Overture Maps Foundation. Horizon: Terrain Tiles, AWS.',
)
