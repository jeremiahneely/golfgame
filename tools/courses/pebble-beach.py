"""Pebble Beach Golf Links, California: eighteen holes along the cliffs of Carmel Bay, with the bay itself as the hazard.

Points are in the frame of the game: metres from a spot by the 4th hole, z running south-east along the shore and x inland. The map has
every green, tee and bunker but numbers none of them, so greens and tees were matched to the card by length. Bounds, the beaches and
the tops of the cliffs come from the survey; see pebble_beach_survey.py.
"""
import json, math, sys
from pathlib import Path

import numpy as np, shapely

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pebble_beach_survey as survey

ORIGIN, TURN = (594600.0, 4047200.0), math.radians(140)  # UTM zone 10, and which way -z runs, from east toward north
_f = (math.cos(TURN), math.sin(TURN))
def frame(e, n): a, b = e - ORIGIN[0], n - ORIGIN[1]; return a * _f[1] - b * _f[0], -(a * _f[0] + b * _f[1])
def utm(x, z): return ORIGIN[0] + x * _f[1] - z * _f[0], ORIGIN[1] - x * _f[0] - z * _f[1]

dem = survey.dem
def around(e, n):
    """Ground beyond the detailed part, or nan past the edge of the survey."""
    w, s, e1, n1 = survey.BOX; g = survey.grids()['ground']; from scipy import ndimage as nd
    v = nd.map_coordinates(g, [n1 - n - .5, e - w - .5], order=1, mode='nearest')
    return np.where((e > w) & (e < e1) & (n > s) & (n < n1), v, np.nan)

EXTENT = (-360, 545, -1405, 1425)
_window = shapely.Polygon([utm(x, z) for x, z in ((EXTENT[0], EXTENT[2]), (EXTENT[1], EXTENT[2]), (EXTENT[1], EXTENT[3]), (EXTENT[0], EXTENT[3]))])
_map = json.loads((Path(__file__).parent / 'pebble-beach-shore.json').read_text())
def framed(polygons): return [[tuple(np.round(frame(*p), 1)) for p in list(q.exterior.coords)[:-1]] for q in polygons]
_grow = lambda rings: [shapely.Polygon([utm(*p) for p in r]) for r in rings]

def species(x, z, height, radius, solid):
    """Cypress along the shore, Monterey pine and a few oaks behind it."""
    if height < 3.2: return None
    shore = survey_distance(x, z)
    # Over the water the survey has only spray and kelp.
    if shore == 0: return None
    if shore < 70 or (radius > 5 and height < 15 and shore < 330): return 0
    return 1 if height > 9 or radius < 3 else 2
def survey_distance(x, z):
    """Metres to the sea."""
    global _far
    if '_far' not in globals():
        from scipy import ndimage as nd
        _far = nd.distance_transform_edt(~survey.grids()['wet'])
    e, n = utm(x, z); return _far[min(survey.BOX[3] - survey.BOX[1] - 1, max(0, int(survey.BOX[3] - n))), min(survey.BOX[2] - survey.BOX[0] - 1, max(0, int(e - survey.BOX[0])))]

COURSE = dict(
    name='Pebble Beach', place='Pebble Beach, California',
    blurb='Golf on the cliffs above Carmel Bay. The tiny 7th on its rocky point, the 8th over a chasm, and the 18th along the sea wall.',
    order=9, opening=7, epsg=26910, origin=ORIGIN, toward=utm(0, -500),
    extent=EXTENT, cell=1.25, rings=150, sea=survey.SEA, level_tees=True, paths_in=True, strict=True, min_tree=3, lots=True, max_tree=38,
    aerial='CA_Monterey_20211122', ept=['https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_FEMA_Z4_B1_2018/'],
    bounds=_map['bounds'], outside=_map['outside'],
    species=[['cypress-a', 'cypress-b', 'cypress-c'], ['monterey-a', 'monterey-b'], ['cypress-c'], ['cypress-d']], treeSets=['trees-cypress'],
    look=dict(region='woods', sand='#dcd3bd', reeds=False, birds=True, shore=True, farTrees=['monterey-a', 'monterey-b', 'cypress-b']),
    # Nothing grows round the 18th's tees. By its green stands one tall cypress, a landmark, which the lidar search found as two crowns.
    felled=[(-129.5, -189), (-144.5, -176.5), (-148, -169), (-155, -162), (-194.5, -611), (-197, -606.5)],
    trees=[(-196, -608.5, 20, 6.5, 3)],
    teeNames=['Blue', 'White', 'Red'], stimp=10.5, windFrom=290,
    # The map draws the coves' beaches as bunkers. They are the shore, and part of the bay's hazard.
    drop=dict(bunker=_map['beach_bunkers']),
    add=dict(beach=_map['beaches'], sea=framed(survey.sea(_window)), waste=framed(survey.shore(_grow(_map['beaches']), _grow(_map['turf']), _window)),
             tee=[[(119, -1172), (125, -1172), (127, -1122), (120, -1122)]]),
    practice=dict(range=dict(tee=(123, -1146), toward=(-110, -1290), width=38, greens=[(51, -1162), (49, -1231), (10, -1214), (-7, -1258), (-92, -1232), (-59, -1310)]),
                  putting=[(-126, -740), (151, -1037)], chipping=[(173, -1142), (185, -1167), (211, -1092)]),
    credits='Elevation and trees: USGS 3DEP and FEMA, 2017-2018. Course outlines, paths and buildings: © OpenStreetMap contributors, Overture Maps Foundation. Photo: USGS US Topo. Horizon: Terrain Tiles, AWS.',
)

# Yardages are the blue card's, and stroke indexes the men's.
def hole(par, index, card, green, tees, *line, exact=False): return dict(par=par, index=index, card=(card,), green=green, tees=list(tees), line=list(line), exact=exact)
HOLES = [
    hole(4, 6, 378, (229, -592), ((-66, -734), (-31, -730), (-6, -720)), (118, -700)),
    hole(5, 10, 509, (384, -230), ((154, -634), (178, -595), (218, -514)), (292, -420)),
    hole(4, 12, 397, (59, -257), ((395, -157), (373, -175), (321, -236)), (200, -262)),
    hole(4, 16, 333, (165, 86), ((86, -208), (96, -181), (144, -95))),
    hole(3, 14, 189, (158, 272), ((187, 100), (173, 148), (169, 170))),
    hole(5, 2, 498, (-126, 432), ((306, 304), (280, 312), (237, 310)), (90, 372)),
    hole(3, 18, 107, (-214, 468), ((-147, 397), (-158, 405), (-178, 495))),
    hole(4, 4, 416, (156, 606), ((-202, 487), (-178, 495), (-143, 467)), (-2, 530)),
    hole(4, 8, 483, (144, 1027), ((187, 592), (193, 635), (210, 710)), (170, 800)),
    hole(4, 3, 444, (22, 1319), ((216, 966), (208, 999), (203, 1067)), (118, 1180)),
    hole(4, 9, 370, (369, 1249), ((55, 1362), (85, 1364), (107, 1324)), (230, 1292)),
    hole(3, 17, 202, (342, 1090), ((408, 1264), (401, 1248), (400, 1236))),
    hole(4, 7, 401, (261, 720), ((296, 1089), (293, 1057), (300, 989)), (262, 880)),
    hole(5, 1, 559, (450, 257), ((210, 710), (228, 673), (220, 607)), (282, 455)),
    hole(4, 13, 393, (460, -78), ((470, 284), (468, 240), (480, 231))),
    hole(4, 11, 400, (164, -198), ((510, -101), (484, -108), (440, -121)), (330, -140)),
    hole(3, 15, 182, (-103, -164), ((58, -201), (45, -199), (28, -200))),
    hole(5, 5, 541, (-226, -613), ((-133, -162), (-128, -180), (-110, -236)), (-105, -380), (-160, -560)),
]
