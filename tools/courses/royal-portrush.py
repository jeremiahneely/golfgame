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
    # Low shrubs are drawn by the links renderer, without tree colliders.
    return np.empty((0, 4))


def dem(west, south, east, north):
    return ground[int(survey.NORTH - north):int(survey.NORTH - south),
                  int(west - survey.WEST):int(east - survey.WEST)]


def plant(turf, built, hard, edge):
    """Read long grass and thicket patterns from DAERA. Keep the game's ordinary rough lie."""
    from rasterio.features import rasterize
    from rasterio.transform import from_origin
    from scipy import ndimage as nd
    from shapely import LineString, Polygon

    transform = from_origin(survey.WEST - survey.ORIGIN[0], survey.ORIGIN[1] - survey.NORTH, 1, -1)
    def mask(shapes):
        return rasterize(shapes, survey.SHAPE, transform=transform, all_touched=True).astype(bool)

    sand = mask([Polygon(p) for p in mapping['add']['bunker']])
    paths = mask([LineString(p['line']).buffer(p['width'] / 2) for p in mapping['paths']])
    close = nd.distance_transform_edt(~(turf | built | paths | hard | wet))
    lip = nd.distance_transform_edt(~sand)
    red, green, blue = np.moveaxis(survey.ortho(), 2, 0)
    valid = (green > 28) & (blue > 20)
    # Dark, contiguous evergreen patches. Exclude isolated shadow, pale tracks and open sand.
    dark = valid & (green < 77) & (green > red + 2) & (green > blue + 3)
    cover = nd.gaussian_filter(dark.astype(np.float32), 1.6)
    scrub = (cover > .54) & (close > 5) & (lip > 5) & mask([edge.buffer(18)])
    # Keep a low, open band around the short grass. Exposed crests catch more tawny seed heads.
    crest = np.clip((ground - nd.gaussian_filter(ground, 14)) / 2, 0, 1)
    straw = nd.gaussian_filter(np.where(valid, np.clip((red - 78) / 56, 0, 1), .38), 2)
    depth = (.095 + .105 * straw + .10 * crest) * np.clip((close - 1) / 5, 0, 1)
    depth[(lip > 0) & (lip < 2.4) & (close > 1.5)] = .25
    depth[sand | (valid & (red > 158) & (green > 145))] = 0
    # Seed the existing gorse renderer in irregular groups. Radius and species are inferred.
    rng = np.random.default_rng(149)
    spots = []
    taken = np.zeros_like(scrub)
    for i, j in rng.permutation(np.argwhere(scrub)):
        if taken[i, j]:
            continue
        radius = .52 + .45 * float(cover[i, j]) * rng.uniform(.55, 1)
        spots.append((float(j + transform.c + .5), float(i + transform.f + .5), round(radius, 2)))
        taken[max(0, i-2):i+3, max(0, j-2):j+3] = True
    print('Dunluce scrub groups', len(spots))
    # Below 10 cm even after encoding. Taller stems intercept shots in Ball.hitGrass.
    return np.minimum(depth * .48, .094).astype(np.float32), spots


def around(e, n):
    """Horizon triangles straddle the survey edge. Give their inner vertices the same measured surface."""
    from scipy import ndimage as nd

    inside = (e >= survey.WEST) & (e <= survey.EAST) & (n >= survey.SOUTH) & (n <= survey.NORTH)
    heights = nd.map_coordinates(ground, [survey.NORTH - n - .5, e - survey.WEST - .5], order=1, mode='nearest')
    return np.where(inside, heights, survey.offshore(e, n))


for label, spots in [(str(i), [hole['green'], *hole['tees']]) for i, hole in enumerate(HOLES, 1)] + [
    ('practice', [*mapping['practice']['putting'], *mapping['practice']['chipping'], mapping['practice']['range']['tee']])
]:
    for x, z in spots:
        row = int(survey.NORTH - survey.ORIGIN[1] + z)
        col = int(survey.ORIGIN[0] - survey.WEST + x)
        if missing[row, col]:
            raise ValueError(f'Hole or practice {label} has a tee or green outside the measured terrain')


COURSE = dict(
    name='Royal Portrush', place='Portrush, Northern Ireland',
    blurb='Dunluce Links winds through the dunes of the Causeway Coast, from White Rocks to the ravine at Calamity Corner.',
    order=17, opening=16, epsg=29902, origin=survey.ORIGIN,
    toward=(survey.ORIGIN[0], survey.ORIGIN[1] + 1),
    extent=survey.EXTENT, cell=1.25, sea=survey.SEA, clear_paths=True,
    look=dict(region='dunes', fescue=True, moor=True, surf=(-150, -674, 730, -507),
              tint=dict(mown=[.65, .91, .69], rough=[.68, .78, .62]),
              sand='#d9c29d', native=False, reeds=False, birds=True, flag='#f4f2ea'),
    teeNames=['Blue', 'White', 'Red'], stimp=10, species=[['elm-a']], treeSets=['trees'],
    paint={(-559.2, 376.5): dict(kind='clubhouse')},
    trees=[(-580, 182, 5.5, 2.8, 0)],
    add={**mapping['add'], 'sea': list(survey.sea_polygons(wet)), 'waste': [survey.strand(ground)]},
    grounds=[[(-600, 327), (-510, 327), (-510, 407), (-600, 407)]],
    bounds=mapping['bounds'], paths=mapping['paths'], practice=mapping['practice'],
    credits='Lidar and aerial photography: DAERA and Bluesky (2021), and OSNI (2010). Contains public sector information licensed under the Open Government Licence v3.0. Course outlines: © OpenStreetMap contributors, ODbL. Buildings and roads: Overture Maps. Horizon: Terrain Tiles, AWS.',
)
