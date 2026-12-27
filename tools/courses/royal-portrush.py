"""Royal Portrush, Dunluce Links, from the open DAERA and OSNI surveys."""
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import royal_portrush_survey as survey

mapping = json.loads(Path(__file__).with_name('royal-portrush-map.json').read_text())
HOLES = mapping['holes']
ground, wet, missing = survey.surfaces()


def cloud(west, south, east, north, roofs):
    # Neither survey published its raw echoes, so nothing here can find trees or roof heights: the woods are planted below.
    return np.empty((0, 4))


def dem(west, south, east, north):
    return ground[int(survey.NORTH - north):int(survey.NORTH - south),
                  int(west - survey.WEST):int(east - survey.WEST)]


def around(e, n):
    """The horizon joins the measured ground, the cliffs of the White Rocks and the Skerries."""
    return survey.around(e, n, ground)


def plant(turf, built, hard, edge):
    """Long grass and thickets from the photographs. Writes the coast for the game's scenery, and paints the caravan park, on the way."""
    from rasterio.features import rasterize
    from rasterio.transform import from_origin
    from shapely import LineString, Polygon

    transform = from_origin(survey.WEST - survey.ORIGIN[0], survey.ORIGIN[1] - survey.NORTH, 1, -1)

    def mask(shapes):
        return rasterize(shapes, survey.SHAPE, transform=transform, all_touched=True).astype(bool)

    survey.coast()
    COURSE['paint'].update(survey.caravans(mapping['bounds']))
    sand = mask([Polygon(p) for p in mapping['add']['bunker']])
    paths = mask([LineString(p['line']).buffer(p['width'] / 2) for p in mapping['paths']])
    return survey.plant(turf, built, hard, edge, sand, paths, [h['green'] for h in HOLES], ground, wet)


for label, spots in [(str(i), [hole['green'], *hole['tees']]) for i, hole in enumerate(HOLES, 1)] + [
    ('practice', [*mapping['practice']['putting'], *mapping['practice']['chipping'], mapping['practice']['range']['tee']])
]:
    for x, z in spots:
        row = int(survey.NORTH - survey.ORIGIN[1] + z)
        col = int(survey.ORIGIN[0] - survey.WEST + x)
        if missing[row, col]:
            raise ValueError(f'Hole or practice {label} has a tee or green outside the measured terrain')


# The two mapped woods (OpenStreetMap) on the hill to the right of the 3rd and 4th.
WOODS = [
    [(666, 38), (680, 61), (699, 52), (715, 36), (753, 4), (778, 12), (789, 24), (791, 62), (788, 73), (733, 116), (744, 150), (807, 96), (845, 37), (803, -1), (806, -5), (774, -43), (739, -8)],
    [(570, 107), (608, 163), (673, 215), (674, 205), (686, 179), (683, 176), (672, 177), (659, 171), (700, 134), (672, 109), (654, 127), (639, 112), (654, 88), (652, 81), (634, 58)],
]
CLUBHOUSE, LODGE, CAFE = (-559.2, 376.5), (-538, 257), (874, -310)
BARN, SHED = (-5, -41), (-361, 148)  # the greenkeepers' sheds
# Stands and tents of a championship that the map still has. None of them is in the photograph of 2021.
STANDS = [(-446, 376), (-372, 274), (-257, 288), (-248, 60), (-269, 83), (-284, 96), (-127, 51), (-138, 388), (-67, 174), (-288, -146)]

COURSE = dict(
    name='Royal Portrush', place='Portrush, Northern Ireland',
    blurb='Dunluce Links winds through the dunes of the Causeway Coast, from White Rocks to the ravine at Calamity Corner.',
    order=17, opening=16, epsg=29902, origin=survey.ORIGIN,
    toward=(survey.ORIGIN[0], survey.ORIGIN[1] + 1),
    extent=survey.EXTENT, cell=1.25, rings=170, sea=survey.SEA, clear_paths=True, lots=True,
    look=dict(region='dunes', fescue=True, moor=True, surf=(-150, -674, 730, -507),
              tint=dict(mown=[.72, .98, .70], rough=[.88, .98, .78]), leaf=[.6, .68, .6], farTrees=['pine-b', 'elm-a'],
              sand='#cfb18c', native=False, reeds=False, birds=True, flag='#1b1c1e', checks=True),
    teeNames=['Blue', 'White', 'Red'], stimp=10,
    species=[['pine-b', 'monterey-b', 'pine-a'], ['elm-a', 'elm-b']], treeSets=['trees', 'trees-cypress'],
    # src/courses/royal-portrush.ts draws the hidden ones.
    paint={CLUBHOUSE: dict(kind='clubhouse', hidden=True, roof='hip', eaves=6.4, ridge=12), LODGE: dict(hidden=True, eaves=2.9, ridge=5.4),
           BARN: dict(kind='shed', wall='#7f8d84', roofColour='#8b988f'), SHED: dict(kind='shed', wall='#8a9189', roofColour='#c3c8c2'),
           CAFE: dict(wall='#f3f2ec', roofColour='#5b6066'), **{at: dict(drop=True) for at in STANDS}},
    trees=survey.pines(WOODS),
    add={**mapping['add'], 'sea': list(survey.sea_polygons(wet)), 'waste': [survey.strand(ground)]},
    drop=dict(path=[(710.34, -451.76), (-362.95, -562.11)]),  # the walk along the strand is sand, not asphalt
    grounds=[[(-600, 327), (-510, 327), (-510, 407), (-600, 407)]],
    bounds=mapping['bounds'], paths=mapping['paths'], practice=mapping['practice'],
    credits='Lidar and aerial photography: DAERA and Bluesky (2021), and OSNI (2010). Contains public sector information licensed under the Open Government Licence v3.0. Course outlines: © OpenStreetMap contributors, ODbL. Buildings and roads: Overture Maps. Horizon: Terrain Tiles, AWS.',
)
