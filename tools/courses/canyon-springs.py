"""Canyon Springs Golf Club, San Antonio, Texas: a Hill Country residential course, with every house, fence and pool that lines it.

canyon-springs-map.json holds what was traced and fitted; canyon-springs.md says from what, how well, and what is a guess.
"""
import json, math, sys
from pathlib import Path

import numpy as np, shapely

sys.path.insert(0, str(Path(__file__).resolve().parent))
import canyon_springs_survey as survey

MAP = json.loads((Path(__file__).resolve().parent / 'canyon-springs-map.json').read_text())
X0, Y0 = 550500, 3282650
dem, cloud = survey.dem, survey.cloud


def plant(turf, built, hard, edge):
    """The knee-high native grass of the dry ground between holes, where the aerial photograph shows it."""
    from rasterio.features import rasterize
    from rasterio.transform import from_origin
    from scipy import ndimage as nd
    w, _, _, n = survey.BOX
    dry = rasterize([shapely.transform(shapely.Polygon(o), lambda c: c * (1, -1) + (X0, Y0)) for o in MAP['dry']], survey.SHAPE, transform=from_origin(w, n, 1, 1)).astype(bool)
    room = np.clip((nd.distance_transform_edt(~(turf | built | hard)) - 3) / 3, 0, 1)
    rng = np.random.default_rng(18)
    clumps = nd.gaussian_filter(rng.random(survey.SHAPE), 2.5)
    clumps = np.clip((clumps - clumps.mean()) / clumps.std(), -2, 2)
    return (dry * room * (0.55 + 0.17 * clumps)).astype(np.float32), []

turf = shapely.union_all([shapely.Polygon(o).buffer(b) for k, b in (('greens', 1.5), ('fairways', .3), ('tees', 1.2), ('bunkers', .8), ('water', .2)) for o in MAP[k]])
# A fence traced from the lidar along a bank can wander into the pond.
wet = shapely.union_all([shapely.Polygon(o).buffer(1.5) for o in MAP['water']])
paved = shapely.union_all([shapely.Polygon(o).buffer(0) for o in MAP['paving']] + [shapely.LineString(p).buffer(1.6) for p in MAP['paths']] + [shapely.LineString(l).buffer(w / 2) for w, l in MAP['roads']])
edge = shapely.Polygon(MAP['bounds']).buffer(0)
MOWN = shapely.union_all([shapely.Polygon(o) for k in ('greens', 'fairways', 'tees') for o in MAP[k]])
shapely.prepare(MOWN)
drives = []  # nothing grows in front of a tee
for h in MAP['holes']:
    for t in h['tees']:
        to = h['line'][0] if h['line'] else h['green']
        d = (to[0] - t[0], to[1] - t[1]); l = (d[0] ** 2 + d[1] ** 2) ** .5
        drives.append(shapely.LineString([t, (t[0] + d[0] / l * min(60, l), t[1] + d[1] / l * min(60, l))]).buffer(4.5))
drives = shapely.union_all(drives)
# The wall behind the 18th green and its falls are seen from the fairway, so no tree stands before them.
GX, GZ = MAP['holes'][17]['green']
view = shapely.Polygon([(GX - 12, GZ + 8), (GX + 12, GZ + 8), (GX + 45, GZ + 88), (GX - 30, GZ + 88)])
for g in (turf, paved, edge, drives, view): shapely.prepare(g)


def species(x, z, h, r, solid):
    p = shapely.Point(x, z)
    if turf.contains(p) or paved.contains(p) or drives.contains(p) or view.contains(p) or r < 1.2 or h < 2.4: return None
    # Surveyed live oaks beside the championship tees of holes 4, 11 and 15 need limbing up.
    # Keep their trunks and crown sizes, but give the tee and opening drive clearance.
    if any(math.hypot(x - a, z - b) < 0.8 for a, b in ((-11, 554.5), (0.5, 554.5), (642.5, -201.5), (-585, -586.5))): return 2
    far = edge.distance(p)
    # Nobody walks the woods well beyond the property: a third of those trees stand for the rest. The gardens along it keep all theirs.
    if far > 100 and (int(x * 7) + int(z * 3)) % 3: return None
    if far > 60 and h < 3.5: return None
    # Deep woods out of play, inside the property too: half are enough to close the canopy.
    if edge.contains(p) and not MOWN.intersects(p.buffer(45, quad_segs=2)) and (int(x * 3) + int(z * 5)) % 2: return None
    if h < 5.5 and r < 2.6: return 1  # the Ashe juniper the Hill Country calls cedar
    return 0


COURSE = dict(
    name='Canyon Springs', place='San Antonio, Texas', order=37, opening=18,
    blurb='A Hill Country par 72 through live oaks and limestone, between the houses of Stone Oak, finishing below a canyon wall and its waterfalls.',
    epsg=26914, origin=(X0, Y0), toward=(X0, Y0 + 1), extent=(-1080, 1100, -900, 880), cell=2, town_radius=1700,
    mapped=False, detail=80, bounds=MAP['bounds'],
    add=dict(green=MAP['greens'], fairway=MAP['fairways'], tee=MAP['tees'], bunker=MAP['bunkers'], water=MAP['water']),
    paths=[dict(line=l, width=2.5) for l in MAP['paths']] + [dict(line=l, width=w, kind='road') for w, l in MAP['roads']],
    homes=MAP['homes'], fences=[f for f in MAP['fences'] if not wet.intersects(shapely.LineString([f[:2], f[2:4]]))], pools=MAP['pools'], paving=MAP['paving'],
    practice=dict(range=dict(tee=tuple(MAP['practice']['tee']), toward=tuple(MAP['practice']['toward']), width=40, flags=[(75, -10), (125, 8), (175, -4)]), putting=[tuple(MAP['practice']['putting'])], chipping=[tuple(MAP['practice']['chipping'])]),
    species=[['live-oak'], ['juniper-a', 'juniper-b', 'juniper-c'], ['live-oak-up']],
    treeSets=['trees-georgia', 'trees-juniper'], min_tree=2.4, max_tree=20, clear_paths=True, level_tees=False, level_ponds=False,
    look=dict(stars=3.5, region='woods', native=False, birds=True, sand='#dcc9a4', tint=dict(mown=(1.05, 1.0, .9), rough=(1.14, 1.0, .82)), farTrees=['live-oak']),
    teeNames=['Black', 'Blue', 'White', 'Gold', 'Red'], stimp=10, windFrom=150,
    credits='Ground, trees and every roofline: Texas StratMap lidar, 2021 (TxGIO). Greens, tees, bunkers, fairways, water and paths: © OpenStreetMap contributors, Overture Maps Foundation. Pools, streets and dry grass: USDA NAIP aerial photograph, 2022. Horizon: Terrain Tiles, AWS.',
)
HOLES = [dict(par=h['par'], index=h['index'], card=h['card'], green=tuple(h['green']), tees=[tuple(t) for t in h['tees']], line=[tuple(p) for p in h['line']], exact=True) for h in MAP['holes']]


def grade_tees(heights, gx, gz):
    """Level only hole 15's shared Black/Blue pad. Feather the grade back to survey.

    The 2 m terrain grid smooths the steep back edge into the Black tee, so the
    flat plateau needs to extend three metres past the mapped mown edge before
    a four-metre smooth runout. Preserve the neighbouring White pad and all
    terrain beyond seven metres of this pad. No marker or routing moves.
    """
    tee = shapely.Point(HOLES[14]['tees'][0])
    pad = next(shapely.Polygon(o) for o in MAP['tees'] if shapely.Polygon(o).contains(tee))
    x0, z0, x1, z1 = pad.bounds
    k = (gx >= x0 - 7) & (gx <= x1 + 7) & (gz >= z0 - 7) & (gz <= z1 + 7)
    off = shapely.distance(pad, shapely.points(gx[k], gz[k]))
    level = float(np.median(heights[k][off == 0]))
    mix = np.clip((7 - off) / 4, 0, 1)
    mix = mix * mix * (3 - 2 * mix)
    heights[k] = heights[k] * (1 - mix) + level * mix
