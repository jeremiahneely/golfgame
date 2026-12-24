"""Bailey Ranch Golf Club, Owasso, Oklahoma: a residential course, with every house, fence and pool that lines it.

bailey-ranch-map.json holds what was traced and fitted; bailey-ranch.md says from what, how well, and what is a guess.
"""
import json
from pathlib import Path

import numpy as np, rasterio, shapely
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject
from scipy import ndimage as nd

MAP = json.loads((Path(__file__).resolve().parent / 'bailey-ranch-map.json').read_text())
X0, Y0 = 243000, 4019000
SURVEY = '/vsicurl/https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1m/Projects/OK_Woodward_UTM15_%s_2016/TIFF/USGS_one_meter_x24y40%d_OK_Woodward_UTM15_%s_2016.tif'
# The cart tunnel under East 86th Street North, on the way from the 10th to the 11th tee. The survey shows both mouths.
TUNNEL, FLOOR = ((-238.2, 326), (-238.2, 364)), (182.2, 181.9)


def dem(W, S, E, N):
    out = np.full((int(N - S), int(E - W)), np.nan, np.float32)
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR'):
        for part in ('B3', 'B6'):
            for row in (2, 3):
                got = np.full(out.shape, np.nan, np.float32)
                with rasterio.open(SURVEY % (part, row, part)) as d:
                    reproject(rasterio.band(d, 1), got, dst_transform=from_origin(W, N, 1, 1), dst_crs=26915, dst_nodata=np.nan, resampling=Resampling.bilinear)
                out[np.isnan(out)] = got[np.isnan(out)]
    gaps = np.isnan(out)
    if gaps.any(): out = out[tuple(nd.distance_transform_edt(gaps, return_distances=False, return_indices=True))]
    # The ground holds the lower surface, so the road over the tunnel is cut away and laid again as a deck.
    z, x = np.mgrid[0:out.shape[0], 0:out.shape[1]]; x = x + W - X0 + .5; z = z + Y0 - N + .5
    (ax, a), (_, b) = TUNNEL; along = np.clip((z - a) / (b - a), 0, 1); floor = FLOOR[0] + (FLOOR[1] - FLOOR[0]) * along
    blend = np.clip((3.6 - np.abs(x - ax)) / 1.4, 0, 1) * ((z > a - 1) & (z < b + 1))
    out = out * (1 - blend) + np.minimum(out, floor) * blend
    # Behind the sleeper wall at the 17th green the lawn is level with its top; from the air it reads as a slope.
    wall = np.array(MAP['sleepers'])
    near = (x > wall[:, 0].min() - 6) & (x < wall[:, 0].max() + 6) & (z > wall[:, 1].min() - 6) & (z < wall[:, 1].max() + 1)
    for i, j in zip(*np.nonzero(near)):
        d = np.hypot(wall[:, 0] - x[i, j], wall[:, 1] - z[i, j]); k = int(d.argmin())
        if d[k] < 4 and 0 < k < len(wall) - 1: out[i, j] = max(out[i, j], wall[k, 2] - .08)
    return out.astype(np.float32)


turf = shapely.union_all([shapely.Polygon(o).buffer(b) for k, b in (('fairways', .3), ('tees', 1.2), ('bunkers', .8), ('water', .2)) for o in MAP[k]] + [shapely.Polygon(o).buffer(1.5) for o in MAP['greens'].values()])
paved = shapely.union_all([shapely.Polygon(o).buffer(0) for o in MAP['paving']] + [shapely.LineString(p).buffer(1.6) for p in MAP['paths']])
edge = shapely.Polygon(MAP['bounds']).buffer(0)
# Wires, and rails and fences beside the cutting, stand far above the ground under them, but they are no trees.
WIRES = shapely.MultiLineString([[(-335, -67), (-41.5, -35)], [(-335, -33), (-41.5, -27)], [(-41.5, -31), (325.5, -19), (440, -15)]]).buffer(6)
CUTTING = shapely.union_all([shapely.LineString(TUNNEL).buffer(9), shapely.Point(-41.5, -31).buffer(8), shapely.Point(325.5, -18.8).buffer(8)])
drives = []  # nothing grows in front of a tee
for h in MAP['holes']:
    for t in h['tees']:
        to = np.array(h['line'][0] if h['line'] else h['green']) - t; l = np.hypot(*to)
        drives.append(shapely.LineString([t, np.array(t) + to / l * min(60, l)]).buffer(4.5))
drives = shapely.union_all(drives)
for g in (turf, paved, edge, drives): shapely.prepare(g)


# Echoes that were wires over the streets and across the 1st, 10th and 18th, and trees cut down between the survey and the 2021 photograph.
gone = shapely.MultiPoint(MAP['gone']).buffer(.8); shapely.prepare(gone)


def species(x, z, h, r, solid):
    p = shapely.Point(x, z)
    if turf.contains(p) or paved.contains(p) or drives.contains(p) or gone.contains(p) or CUTTING.contains(p) or (h > 13.5 and WIRES.contains(p)) or r < 1.2 or h < 3: return None
    far = edge.distance(p)
    # Nobody walks in the woods across the railway or the streets beyond: a third of those trees stand for the rest.
    if far > 90 and (int(x * 7) + int(z * 3)) % 3: return None
    if far > 40 and h < 4.5: return None
    if h < 11 and solid > .72 and r / h < .36: return 1  # junipers and the like, dense and narrow
    if h > 15: return 2
    return 3 if h < 7.5 else 0


COURSE = dict(
    name='Bailey Ranch', place='Owasso, Oklahoma', order=36, opening=7,
    blurb='A rolling Oklahoma par 72 that winds between the back yards of Owasso, past ponds, garden fences and swimming pools.',
    epsg=26915, origin=(X0, Y0), toward=(X0, Y0 + 1), extent=(-460, 440, -1330, 1500), cell=1.5,
    ept=['https://s3-us-west-2.amazonaws.com/usgs-lidar-public/USGS_LPC_OK_Woodward_UTM15_B3_2016__LAS_2018/', 'https://s3-us-west-2.amazonaws.com/usgs-lidar-public/USGS_LPC_OK_Woodward_UTM15_B6_2016_LAS_2019/'],
    mapped=False, detail=135, bounds=MAP['bounds'],
    add=dict(green=list(MAP['greens'].values()), fairway=MAP['fairways'], tee=MAP['tees'], bunker=MAP['bunkers'], water=MAP['water'], dryRough=MAP['dry']),
    paths=[dict(line=l, width=2.5) for l in MAP['paths']],
    trees=[(x, z, h, r, 1, 0) for x, z, h, r in MAP['bushes']],
    homes=MAP['homes'], fences=MAP['fences'], pools=MAP['pools'], paving=MAP['paving'],
    sleepers=[[[x, z, round(h - 194.82217, 2)] for x, z, h in MAP['sleepers']]],
    buildings=[dict(outline=MAP['clubhouse'], base=6.14, eaves=3.1, ridge=3.1, roof='flat', kind='clubhouse', hidden=True)],
    # The street over the cart tunnel, the same street over the creek, and the wooden bridges.
    decks=[
        dict(line=[(-249, 346), (-227, 346.6)], width=25, top=[-8.33, -8.22], thick=.9, kind='cart', rail=.8, passage=dict(line=[(-238.2, 332), (-238.2, 361)], width=3.6)),
        dict(line=[(-81, 351), (-48, 351.8)], width=25, top=[-9.02, -9.47], thick=.9, kind='cart', rail=.8),
        dict(line=[(-126.5, 452), (-111.5, 461.2)], width=3.2, top=[-10.82, -11.12], thick=.35, kind='wood', rail=1.0),
        dict(line=[(-68.5, 529.5), (-68.5, 553)], width=2.6, top=[-10.82, -10.97], thick=.3, kind='wood', rail=1.0),
        dict(line=[(-330, -1137), (-315, -1150.6)], width=2.2, top=[4.48, 3.98], thick=.3, kind='wood', rail=.9),
    ],
    practice=dict(range=dict(tee=(-151, -289), toward=(-151, -590), width=44, flags=[(100, -14), (150, 12), (200, -8), (250, 10)]), putting=[(-140, -255), (-154, -93)], chipping=[(-213, -309)]),
    species=[['elm-a', 'elm-b', 'hardwood-a', 'hardwood-b'], ['juniper-a', 'juniper-b'], ['cottonwood', 'elm-a', 'hardwood-a'], ['elm-b', 'hardwood-b']],
    treeSets=['trees', 'trees-georgia', 'trees-juniper'], min_tree=3, clear={15: 1.5}, max_tree=27, clear_paths=True, level_tees=False, level_ponds=False,
    look=dict(stars=3.5, flag='#17181a', checks=True, region='woods', native=False, birds=True, sand='#dcc7a0', tint=dict(mown=(1.07, 1.0, .9), rough=(1.13, 1.0, .86)), farTrees=['elm-a', 'elm-b', 'cottonwood']),
    teeNames=['Black', 'Blue', 'White', 'Green'], stimp=9.5, windFrom=180,
    credits='Ground, trees and every roofline: USGS 3DEP lidar, Oklahoma, 2016. Greens, tees, bunkers, fences, pools and streets: traced from USDA NAIP aerial photographs, 2021. Cart paths, some fairways and lakes: © OpenStreetMap contributors, Overture Maps Foundation. Horizon: Terrain Tiles, AWS.',
)
HOLES = [dict(par=h['par'], index=h['index'], card=h['card'], green=tuple(h['green']), tees=[tuple(t) for t in h['tees']], line=[tuple(p) for p in h['line']], exact=True) for h in MAP['holes']]
