"""Shadow Creek, North Las Vegas: what the course by day (shadow-creek.py) and under lights (shadow-creek-night.py) share. See shadow-creek.md.

Points are metres east and south of UTM 11N (670120, 4014230); north is straight ahead.
OpenStreetMap has every green, tee, fairway, bunker, pond and creek but numbers no holes. The card's three sets of yardages settle the order.
"""
import json
import math
import sys
from pathlib import Path

import numpy as np
import shapely

sys.path.insert(0, str(Path(__file__).resolve().parent))
import shadow_creek_survey as survey

ROOT = Path(__file__).resolve().parents[2]
X0, Y0 = survey.X0, survey.Y0
FOUND = json.loads(survey.OUT.read_text()) if survey.OUT.exists() else dict(creek=[], falls=[], straw=[])
BASE = float(survey.look(survey.raw(), 0, 0)[0])

def hole(par, index, card, green, tees, *line, **more): return dict(par=par, index=index, card=card, green=green, tees=list(tees), line=list(line), **more)
HOLES = [
    hole(4, 13, (415, 393, 344), (-277, -313), ((-93.6, -18.6), (-86.5, -47.2), (-92.6, -88.7)), (-112, -190), (-190, -275)),
    hole(4, 9, (435, 402, 381), (-166, -20), ((-402.4, -330.8), (-364.3, -325.7), (-352.9, -310.2)), (-262, -180)),
    hole(4, 3, (486, 471, 449), (-479, -303), ((-249, 59.8), (-237.3, 36.1), (-242.4, 14.3)), (-345, -95), (-440, -205)),
    hole(5, 7, (581, 558, 512), (-296, 48), ((-569.2, -314.8), (-572.3, -294.6), (-567.5, -252.5)), (-560, -90), (-470, 10)),
    hole(3, 15, (202, 158, 140), (-160, 214), ((-225.8, 48.8), (-199.1, 76.2), (-222, 107.8))),
    hole(4, 1, (507, 470, 442), (-509, 176), ((-68.9, 291), (-103, 285), (-126.4, 280.5)), (-310, 275)),
    hole(5, 11, (571, 528, 490), (-153, 346), ((-614.1, 190), (-591.6, 208), (-581.2, 264)), (-470, 320)),
    hole(3, 17, (200, 183, 162), (62, 345), ((-115.9, 332.1), (-102.2, 334.3), (-84, 330.7))),
    hole(4, 5, (460, 423, 391), (-21, 58), ((255.4, 364.3), (227.8, 345.7), (202.9, 329.7)), (80, 210), (38, 110)),
    hole(4, 12, (437, 419, 394), (290, -352), ((75.8, -48), (79.5, -61.6), (91.9, -81.9)), (130, -250), (190, -310)),
    hole(4, 18, (324, 303, 284), (592, -222), ((354.5, -358.4), (369.7, -353.5), (388.5, -345.4)), (480, -285)),
    hole(4, 14, (405, 381, 355), (332, -307), ((632.5, -100.1), (612.6, -116.9), (585.2, -159)), (450, -240)),
    hole(3, 8, (257, 224, 203), (188, -102), ((293.5, -309.6), (272.9, -283.7), (262.9, -266.6))),
    hole(4, 4, (493, 463, 442), (396, 252), ((291.6, -175.5), (296.6, -149.4), (302.4, -128.2)), (385, 60)),
    hole(4, 2, (482, 459, 433), (342.5, -162.5), ((534.4, 224), (531.6, 207), (524.5, 185.2)), (450, 0), (390, -100)),
    hole(5, 6, (622, 600, 561), (579, 313), ((407.9, -186.7), (419.3, -177.6), (446.1, -151.3)), (575, 10), (592, 180)),
    hole(3, 16, (154, 151, 140), (481, 226), ((531.4, 352.7), (515.4, 357.4), (499.6, 347.3))),
    hole(5, 10, (529, 516, 503), (187, -32), ((417.3, 343.2), (392.2, 341.1), (368, 346)), (230, 225), (205, 60)),
]

def species(x, z, height, radius, solid):
    """Mostly Aleppo and Mondell pines, kept bushy by water; elms, ash and cottonwoods where the photograph shows a bright crown."""
    if not (-690 < x < 640 and -345 < z < 385):  # the town's street trees
        return None if height < 4 or (int(x * 7) + int(z * 3)) % 2 else 0
    ndvi, light = survey.growth(); g, l = (float(survey.at_photo(a, x, z)[0]) for a in (ndvi, light))
    if height < 4.2 and radius < 2.4: return 2
    return 0 if g > .42 and l > 88 else 1

BRIDGE = dict(line=[(-108, 13), (-80.5, .5)], width=9.4, thick=.6, kind='road', rail=.7)  # the drive over the creek
BRIDGE['top'] = [round(float(survey.look(survey.raw(), *p)[0]) - BASE + .05, 2) for p in BRIDGE['line']]

PLANT = ROOT / 'src/courses/planting/shadow-creek.json'; PLANTED = dict(logs=[], telephones=[], gate=(-604, 78, 0)) | (json.loads(PLANT.read_text()) if PLANT.exists() else {})
def block(x0, x1, z0, z1, **more): return dict(outline=[(x0, z0), (x1, z0), (x1, z1), (x0, z1)], hidden=True, kind='clubhouse', **more)
# The clubhouse in the blocks that shadow-creek.ts draws, so that a ball meets the walls it sees.
SOLID = [block(80.5, 98, -17, 39, above=5), block(61, 82, -17, -4.5, above=5), block(67.5, 90, 30.5, 46, above=5), block(112.5, 119.5, 27, 31, above=3), *(block(x - .5, x + .5, z - .5, z + .5, above=2.3) for x, z, _ in PLANTED['telephones']), block(PLANTED['gate'][0] - 2, PLANTED['gate'][0] + 2, PLANTED['gate'][1] - 2, PLANTED['gate'][1] + 2, above=5)]
LOOK = dict(region='woods', stars=5, sand='#f1ece0', flag='#f2d22e', stick='#f2efe2', reeds=False, birds=True, farTrees=['pine-a', 'pine-b'], bareEdge=True)
SHARED = dict(
    place='North Las Vegas, Nevada', epsg=26911, origin=(X0, Y0), toward=(X0, Y0 + 1), extent=(-700, 715, -430, 450), cell=1,
    dem=[], ept=[], min_tree=3, max_tree=26, lone_echoes=1.2, level_tees=True, clear_paths=True, lots=True,
    detail=10, species=[['elm-a', 'elm-b', 'cottonwood'], ['pine-a', 'pine-b', 'pine-a'], ['juniper-a', 'juniper-b', 'juniper-c']], treeSets=['trees', 'trees-juniper'],
    water_classes=('water', 'pond'), teeNames=['Championship', 'Blue', 'White'], stimp=12,
    add=dict(water=[[[round(a, 2), round(b, 2)] for a, b in q.exterior.coords[:-1]] for r in FOUND['creek'] for p in [shapely.Polygon(r['outline']).buffer(0).difference(survey.PIPES)] for q in getattr(p, 'geoms', [p]) if q.area > 3], straw=[[[round(a, 2), round(b, 2)] for a, b in q.exterior.coords[:-1]] for o in FOUND['straw'] for p in [shapely.Polygon(o).buffer(0).buffer(-2).buffer(.6).simplify(.15)] for q in getattr(p, 'geoms', [p]) if q.area > 60]), decks=[BRIDGE], buildings=SOLID, paint={(90, 10): dict(drop=True)}, lamp_post=1.0, clear={3: 3, 7: 3, 14: 2}, felled=[(-253, 48.5), (-193.5, 88.0), (459.5, 343.0)],
    paths=[dict(line=l, width=1.7, kind='dirt') for l in PLANTED['logs']],
    practice=dict(range=dict(tee=(3, -91), toward=(8, -330), width=56, greens=[(-21, -176), (15, -196), (39, -152.5), (26, -235), (-13, -299), (70, -270)]), putting=[(-45, -59), (-77, 83)], chipping=[(-34, 209), (-57, 166), (-79.5, 207), (-34, 260)]),
    credits='Elevation and trees: USGS 3DEP (Clark County, 2022). Ground cover: USDA NAIP. Card: GolfPass. Course outlines, creeks, paths and buildings: © OpenStreetMap contributors, Overture Maps Foundation. Horizon: Terrain Tiles, AWS.',
)
dem, cover, cloud = survey.dem, survey.cover, survey.cloud
