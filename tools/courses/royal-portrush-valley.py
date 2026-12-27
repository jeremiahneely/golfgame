"""Royal Portrush, Valley Links: the holes of 2018 to 2021, on the same surveys as the Dunluce Links beside it."""
import json
import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import royal_portrush_survey as survey

EXTENT = (-1130, 235, -580, 412)
survey.window('royal-portrush-valley', (286330, 439940, 288395, 441045), EXTENT)
mapping = json.loads(Path(__file__).with_name('royal-portrush-map.json').read_text())
ground, wet, missing = survey.surfaces()


def cloud(west, south, east, north, roofs):
    return np.empty((0, 4))  # no raw echoes were published, see royal-portrush.py


def dem(west, south, east, north):
    return ground[int(survey.NORTH - north):int(survey.NORTH - south), int(west - survey.WEST):int(east - survey.WEST)]


def around(e, n):
    return survey.around(e, n, ground)


# Name, par, stroke index, yards from the Championship and the Medal tees, both tees, the corners between tee and green, and the green.
# The names, pars and yards are those of the card of 2018 to 2021. See royal-portrush-valley.md for how the greens were matched to it.
CARD = [
    ("Zara Bolton's", 4, 7, 349, 339, (-987, 180.5), (-980.5, 179), [], (-684, 153)),
    ('Green Lane', 4, 3, 385, 374, (-722.9, 109.2), (-714, 112.2), [(-590, 193)], (-412, 114)),
    ('Fairy Ring', 3, 17, 141, 135, (-337.5, 117), (-343, 112), [], (-264, 17)),
    ('War Hollow', 5, 11, 534, 520, (-253.1, -36.7), (-249.1, -41.2), [], (129, -337)),
    ('Prospect', 4, 1, 443, 419, (152, -392.7), (128.2, -387.6), [], (-187, -172)),
    ("Patrick's", 4, 5, 409, 399, (-188.5, -133.5), (-195.5, -132), [(-420, 28)], (-501, 66)),
    ('Cradle', 4, 13, 320, 311, (-531, 57.4), (-538, 63), [], (-814, 87)),
    ('Switch Back', 5, 9, 496, 489, (-930.9, 78.6), (-924.4, 78.1), [], (-486, -10)),
    ("Mann's", 3, 15, 150, 140, (-413.2, -13.8), (-404.2, -20.6), [], (-369, -144)),
    ('Middle Green', 4, 2, 465, 452, (-315.3, -148.5), (-305.1, -157.4), [(-130, -265)], (16, -409)),
    ('Right About', 5, 18, 486, 478, (15.8, -449.2), (10.3, -444.2), [(-130, -300)], (-344, -200)),
    ('St Andrews', 4, 4, 421, 412, (-408.6, -194.6), (-402.6, -195.1), [], (-110, -432)),
    ('Recess', 3, 16, 165, 155, (-93, -465), (-101, -462), [], (-238, -422)),
    ("Giant's Elbow", 4, 12, 391, 349, (-240, -462.4), (-266.9, -437.5), [(-385, -340)], (-452, -188)),
    ("Bunker's Hill", 3, 8, 171, 165, (-512.5, -134.2), (-509.5, -139.2), [], (-479, -287)),
    ('Valley', 5, 14, 493, 469, (-444.3, -362), (-459.3, -345.9), [(-560, -225)], (-822, -153)),
    ('Saucer', 3, 10, 194, 178, (-782, -119), (-797, -120.3), [], (-960, -120)),
    ('Home', 4, 6, 333, 323, (-1000.5, -153.8), (-997.5, -145), [], (-1005, 142)),
]
HOLES = [dict(name=name, par=par, index=index, card=[long, medal], tees=[blue, white], line=line, green=green)
         for name, par, index, long, medal, blue, white, line, green in CARD]


def plant(turf, built, hard, edge):
    """Marram, fescue and thickets from the photographs, by the rules of the Dunluce Links."""
    from rasterio.features import rasterize
    from rasterio.transform import from_origin
    from shapely import LineString, Polygon

    transform = from_origin(survey.WEST - survey.ORIGIN[0], survey.ORIGIN[1] - survey.NORTH, 1, -1)

    def mask(shapes):
        return rasterize(shapes, survey.SHAPE, transform=transform, all_touched=True).astype(bool)

    sand = mask([Polygon(p) for p in mapping['add']['bunker']])
    paths = mask([LineString(p['line']).buffer(p['width'] / 2) for p in mapping['paths']])
    return survey.plant(turf, built, hard, edge, sand, paths, [h['green'] for h in HOLES], ground, wet)


def near(kind, x, z, reach=30):
    """The mapped outline of a kind whose middle lies there."""
    from shapely import Point, Polygon

    return min((p for p in mapping['add'][kind] if Polygon(p).centroid.distance(Point(x, z)) < reach), key=lambda p: Polygon(p).centroid.distance(Point(x, z)))


def ring(x, z, a, b, turn=0, n=20):
    """An oval, for what the map lacks and the photograph shows."""
    c, s = math.cos(turn), math.sin(turn)
    return [(round(x + a * math.cos(t) * c - b * math.sin(t) * s, 2), round(z + a * math.cos(t) * s + b * math.sin(t) * c, 2)) for t in np.linspace(0, 2 * math.pi, n, endpoint=False)]


RATHMORE, HUT = (-1011, 242), (-879, 88)
COURSE = dict(
    name='Royal Portrush, Valley Links', place='Portrush, Northern Ireland',
    blurb='The other links of Royal Portrush, down in the bowl between the great dunes of the Dunluce and the East Strand.',
    order=17.1, opening=15, epsg=29902, origin=survey.ORIGIN,
    toward=(survey.ORIGIN[0], survey.ORIGIN[1] + 1),
    extent=EXTENT, cell=1.25, rings=170, sea=survey.SEA, clear_paths=True, lots=True, detail=70,
    look=dict(survey.LOOK, surf=(-1000, -330, 100, -640), flag='#f2f2ee', checks=False),
    teeNames=['Championship', 'Medal'], stimp=9.5,
    species=[['pine-b', 'monterey-b', 'pine-a'], ['elm-a', 'elm-b']], treeSets=['trees', 'trees-cypress'],
    paint={**survey.PAINT, HUT: dict(kind='shed', wall='#e6dcc4', roofColour='#4a4c50', eaves=2.3, ridge=3.3),
           RATHMORE: dict(kind='clubhouse', wall='#ece7da', roof='gable', roofColour='#55585c', eaves=3.4, ridge=6.6)},
    # Wind-bent sycamores behind the 7th green, by the starter's hut, and in a hollow left of the 8th. Dark clumps in the photograph; heights judged.
    trees=[(-872, 97, 5.5, 3.2, 1), (-868, 103, 6, 3.4, 1), (-874, 106, 5, 3, 1), (-866, 110, 5.5, 3.1, 1), (-872, 114, 4.6, 2.8, 1), (-862, 105, 4.8, 2.8, 1),
           (-703, -24, 4.8, 3, 1), (-697, -21, 5.2, 3.2, 1), (-690, -19, 4.6, 2.8, 1), (-710, -27, 4.2, 2.6, 1)],
    add=dict(
        # Two tees are mapped as greens. The map has lost the fairway of the 2nd since the photograph, and never had the range and the little green by the last.
        fairway=[near('fairway', -478, 153), near('fairway', -205, 87)],
        tee=[near('tee', -301, 140), [(-921.04, 80.41), (-920.7, 76.51), (-925.19, 74.32), (-929.93, 72.06), (-934.05, 71.74), (-936.96, 74.2), (-937.74, 79.93), (-935.87, 84.07), (-928.78, 84.29)], near('green', -656, 166, 6)], bunker=[near('bunker', -430, 109, 12)],
        green=[ring(-948.5, 141, 11, 9.5)],
        sea=list(survey.sea_polygons(wet)), waste=[survey.strand(ground)],
    ),
    drop=dict(path=[(-362.95, -562.11)], green=[(-930, 78), (-656, 166)]),
    grounds=[[(-1040, 214), (-986, 214), (-986, 262), (-1040, 262)], [(-600, 327), (-510, 327), (-510, 407), (-600, 407)]],
    bounds=mapping['bounds'], paths=mapping['paths'],
    practice=dict(mapping['practice'], putting=[(-980, 238)], chipping=[(-948.5, 141)]),
    credits=survey.CREDITS,
)
