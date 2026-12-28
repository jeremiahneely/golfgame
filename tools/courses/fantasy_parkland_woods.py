"""The trees of Greatest Hits: Parkland: the surveyed ones of each hole, moved with it, and an invented wood between the holes.

Where the hole comes from a course that the game already has, its trees are that course's own. Merion, Riviera, Pine Valley and Winged
Foot are read from USGS lidar here, and the woods of Banff and Valderrama from an aerial photograph. Royal Melbourne's are placed by eye.
"""
import io, json, math, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np, shapely, shapely.geometry as sg
from scipy import ndimage as nd
from scipy.spatial import cKDTree

import fantasy_parkland_survey as land

ASSETS = Path(__file__).resolve().parents[2] / 'public/assets'
LIDAR = 'https://s3-us-west-2.amazonaws.com/usgs-lidar-public/'
CLOUDS = {'merion-18': 'USGS_LPC_DE_DelawareValley_HD_2015_LAS_2017', 'pine-valley-07': 'USGS_LPC_DE_DelawareValley_HD_2015_LAS_2017', 'riviera-06': 'USGS_LPC_CA_LosAngeles_2016_LAS_2018',
          'riviera-10': 'USGS_LPC_CA_LosAngeles_2016_LAS_2018', 'winged-foot-18': 'NY_FEMAR2_Central_B1_2018'}
PHOTOS = Path('/tmp/work/z/hole-aerials/rasters')
# Lists of species, and what each source course's own lists become here.
OAK, ELM, PINE, TALL_PINE, SPRUCE, CYPRESS, LIVE_OAK, MOSS_OAK, PALM, MAGNOLIA, DOGWOOD, PINK, MAGENTA, WHITE, LIMBED, CORK_OAK, LOW_CORK_OAK = range(17)
SPECIES = [['hardwood-a', 'hardwood-b'], ['elm-a', 'elm-b', 'hardwood-b'], ['loblolly-a', 'loblolly-b'], ['loblolly-c'], ['pine-a', 'pine-b'], ['monterey-a', 'monterey-b', 'cypress-b'], ['live-oak'], ['live-oak-moss'],
           ['palm-a', 'palm-b'], ['magnolia'], ['dogwood'], ['azalea-pink'], ['azalea-magenta'], ['azalea-white'], ['hardwood-a-limbed', 'hardwood-b-limbed'], ['live-oak-limbed'], ['live-oak-low']]
GAME = {'augusta': (('augusta-11', 'augusta-12', 'augusta-13'), [PINE, TALL_PINE, MAGNOLIA, OAK, LIVE_OAK, DOGWOOD, PINK, MAGENTA, WHITE]), 'pinehurst-2': (('pinehurst-2-02',), [PINE, TALL_PINE, TALL_PINE, ELM]),
        'bethpage-black': (('bethpage-black-04',), [OAK, ELM, SPRUCE, SPRUCE]), 'oakmont': (('oakmont-03',), [OAK, ELM, SPRUCE, SPRUCE]), 'sunningdale-old': (('sunningdale-old-10',), [ELM, PINE, LIVE_OAK]),
        'crans-sur-sierre': (('crans-sur-sierre-07',), [SPRUCE, ELM]), 'tpc-sawgrass': (('tpc-sawgrass-17',), [MOSS_OAK, PINE, PALM, PINK, MAGNOLIA]), 'kawana-fuji': (('kawana-fuji-11',), [ELM, CYPRESS, PALM, PALM, PALM])}
HOLE = {h['id']: h for h in land.HOLES}


def game_course(name): return json.loads((ASSETS / f'{name}.json').read_text())


def moved(key, points):
    """Points of a course in the game, given as its own x and z, on the property."""
    M, t = land.to_source(key); return (np.asarray(points, float) * (1, -1) - t) @ np.linalg.inv(M)


def fetch(url):
    for attempt in range(4):
        try: return urllib.request.urlopen(url, timeout=90).read()
        except OSError:
            if attempt == 3: raise


def cloud(key, area):
    """The lidar points over a piece of the property, as x, y, height above the ground and class."""
    f = land.CACHE / f'cloud-{key}.npy'
    if f.exists(): return np.load(f)
    import laspy
    from pyproj import Transformer
    ept = LIDAR + CLOUDS[key] + '/'; M, t = land.to_source(key); back = Transformer.from_crs(land.SOURCE[key]['source_crs'], 3857, always_xy=True)
    rim = np.array(back.transform(*(np.array(area.exterior.coords) @ M + t).T)); x0, y0 = rim.min(1); x1, y1 = rim.max(1)
    b = json.loads(fetch(ept + 'ept.json'))['bounds']; tree = json.loads(fetch(ept + 'ept-hierarchy/0-0-0-0.json')); stack, keys = ['0-0-0-0'], []
    while stack:
        k = stack.pop()
        if k not in tree: continue
        d, x, y, z = map(int, k.split('-')); s = (b[3] - b[0]) / 2 ** d
        if b[0] + x * s > x1 or b[0] + (x + 1) * s < x0 or b[1] + y * s > y1 or b[1] + (y + 1) * s < y0: continue
        if tree[k] == -1: tree.update(json.loads(fetch(f'{ept}ept-hierarchy/{k}.json')))
        if tree.get(k, 0) > 0: keys.append(k)
        stack += [f'{d+1}-{2*x+i}-{2*y+j}-{2*z+l}' for i in (0, 1) for j in (0, 1) for l in (0, 1)]

    def read(k):
        p = laspy.read(io.BytesIO(fetch(f'{ept}ept-data/{k}.laz'))); x, y = np.array(p.x), np.array(p.y); m = (x > x0) & (x < x1) & (y > y0) & (y < y1)
        return np.c_[x[m], y[m], np.array(p.z)[m], np.array(p.classification)[m]]
    with ThreadPoolExecutor(16) as pool: P = np.concatenate(list(pool.map(read, keys)))
    e, n = back.transform(P[:, 0], P[:, 1], direction='INVERSE'); P[:, :2] = (np.c_[e, n] - t) @ np.linalg.inv(M); P = P[shapely.contains_xy(area, P[:, 0], P[:, 1]) & ~np.isin(P[:, 3], (7, 18))]
    # The ground from the survey's own ground returns, on 2 m squares.
    g = P[P[:, 3] == 2]; o = P[:, :2].min(0); shape = tuple(((P[:, :2].max(0) - o) / 2).astype(int) + 1); low = np.full(shape, np.inf); np.minimum.at(low, tuple(((g[:, :2] - o) / 2).astype(int).T), g[:, 2])
    low = low[tuple(nd.distance_transform_edt(np.isinf(low), return_distances=False, return_indices=True))]; low = nd.gaussian_filter(low, 1); P[:, 2] -= nd.map_coordinates(low, ((P[:, :2] - o) / 2 - .5).T, order=1, mode='nearest')
    np.save(f, P.astype(np.float32)); return P


def crowns(P, least=2.6, most=38):
    """Trunks, heights and radii of the trees in a cloud, and how thick each crown is."""
    CELL = .5; P = P[(P[:, 2] < most) & (P[:, 3] != 6)]; o = P[:, :2].min(0); at = ((P[:, :2] - o) / CELL).astype(int); top = np.zeros(at.max(0) + 1); np.maximum.at(top, tuple(at.T), np.maximum(P[:, 2], 0))
    top = nd.grey_closing(top, size=5); smooth = nd.gaussian_filter(top, 1.7); peaks = (smooth == nd.maximum_filter(smooth, size=9)) & (smooth > least * .75); labels, count = nd.label(peaks)
    owner = labels[tuple(nd.distance_transform_edt(labels == 0, return_distances=False, return_indices=True))] * (smooth > 1.2); ids = range(1, count + 1)
    spots = np.array(nd.center_of_mass(peaks, labels, ids)) * CELL + o; tall = nd.maximum(top, owner, ids); wide = np.sqrt(np.bincount(owner.ravel(), minlength=count + 1)[1:] * CELL ** 2 / math.pi)
    tree = cKDTree(P[:, :2]); out = []
    for (x, y), h, r in zip(spots, tall, wide):
        if h < least or r < .8: continue
        near = tree.query_ball_point((x, y), r * .7); out.append((x, y, float(h), float(min(r, 7.5)), float((P[near, 2] > 1.5).mean())))
    return out


def aerial(key, x, y):
    """The staged photograph of a hole at spots of the property. Only read for where trees stand; no picture goes into the game."""
    import rasterio
    from pyproj import Transformer
    t = land.INDEX[key]['transform']; a = t['composite_to_aerial_source_projected']; p = np.stack([x, y], -1) @ np.array(a['row_matrix']) + np.array(a['translation_m'])
    with rasterio.open(PHOTOS / f'{key}.tif') as d:
        c, r = ~d.transform * Transformer.from_crs(t['aerial_source_projected_epsg'], d.crs, always_xy=True).transform(p[..., 0], p[..., 1]); return np.stack([nd.map_coordinates(b.astype(np.float32), [r - .5, c - .5], order=1, cval=255) for b in d.read([1, 2, 3])], -1)


SHADE = (-4, -.7)  # Valderrama's, measured on the property


def canopy(key, area, cell=.5):
    """How far inside the tree cover of the photograph a spot is, in metres, 0 in the open. Crowns are dark and grey; mown grass in the shade is as dark, but green, and a single dark pixel means nothing. `SHADE` is how far, east and north, the shadows in the photograph fall."""
    x0, y0, x1, y1 = area.bounds; xx, yy = np.meshgrid(np.arange(x0, x1, cell), np.arange(y0, y1, cell)); c = aerial(key, xx, yy); light = c.sum(-1); soft = lambda a: nd.gaussian_filter(a, 1 / cell)
    cover = (soft(light) < 215) & (soft((2 * c[..., 1] - c[..., 0] - c[..., 2]) / np.maximum(light, 1)) < .13)
    cover &= ~shapely.contains_xy(shapely.union_all([q.buffer(3) for f, q in land.features(HOLE[key]) if f['kind'] == 'water']), xx, yy)  # a pond is dark too
    cover &= nd.shift(cover, (-SHADE[1] / cell, -SHADE[0] / cell), order=0, mode='nearest')  # the dark band beside a wood is its shadow: only a crown has more dark beyond it on that side
    deep = nd.distance_transform_edt(nd.binary_opening(cover, iterations=2)) * cell
    return lambda x, y: nd.map_coordinates(deep, [(y - y0) / cell, (x - x0) / cell], order=1, mode='constant')


def scattered(area, gap, rng, keep=lambda x, y: np.ones(len(x), bool)):
    """Spots at least `gap` apart all over an area, in no pattern."""
    x0, y0, x1, y1 = area.bounds; n = int((x1 - x0) * (y1 - y0) / gap ** 2 * 5); p = rng.uniform((x0, y0), (x1, y1), (n, 2)); p = p[shapely.contains_xy(area, p[:, 0], p[:, 1])]; p = p[keep(p[:, 0], p[:, 1])]
    pairs = cKDTree(p).query_pairs(gap, output_type='ndarray'); out = np.zeros(len(p), bool)  # of two that stand too close, the earlier one stays
    near = [[] for _ in p]
    for a, b in pairs: near[b].append(a)
    for i in range(len(p)): out[i] = not any(out[j] for j in near[i])
    return p[out]


def of_hole(key, area):
    """The trees that stand round one hole at home: x, y, height, crown radius, list."""
    rng = np.random.default_rng(abs(hash(key)) % 2 ** 32 if False else sum(map(ord, key)))
    if key in CLOUDS:
        out = []
        for x, y, h, r, solid in crowns(cloud(key, area)):
            if key.startswith('riviera'): kind = PALM if h > 11 and r < 2.6 else LIVE_OAK if h < 11 else CYPRESS if rng.random() < .3 else OAK  # the tall ones are eucalyptus, for which the game has no tree
            elif key == 'pine-valley-07': kind = OAK if solid < .55 or rng.random() < .3 else PINE
            elif key == 'merion-18': kind = OAK if h > 13 else ELM if solid < .8 else SPRUCE
            else: kind = ELM if rng.random() < .35 else OAK
            out.append((x, y, h, r, kind))
        return out
    if key == 'banff-springs-04':
        dark = lambda x, y: (lambda c: (c.sum(-1) < 235) & (c[..., 1] >= c[..., 0] - 4) & (c[..., 2] < c[..., 1] + 22))(aerial(key, x, y))
        p = scattered(area, 3.9, rng, dark); return [(x, y, h, .17 * h + .35, SPRUCE) for (x, y), h in zip(p, 9 + 15 * rng.beta(3, 2, len(p)))]
    if key == 'valderrama-18':
        inside = canopy(key, area); p = scattered(area, 6.4, rng, lambda x, y: inside(x, y) > 3.3)
        # The game draws no live oak narrower than .46 of its height, so one near the edge of its wood is a lower tree.
        wide = np.minimum(.46 * (9 + 5 * rng.random(len(p))), inside(p[:, 0], p[:, 1]) + .8); return [(x, y, r / .46, r, CORK_OAK) for (x, y), r in zip(p, wide)]
    if key == 'royal-melbourne-06':
        mown = shapely.union_all([q for f, q in land.features(HOLE[key]) if f['kind'] in ('fairway', 'green', 'tee', 'bunker')]).buffer(13)
        p = scattered(area.difference(mown), 8.5, rng, lambda x, y: land.noise(x, y, 31, 4) > -.05); return [(x, y, h, .4 * h, CYPRESS if u < .45 else LIVE_OAK) for (x, y), h, u in zip(p, 4 + 9 * rng.random(len(p)) ** 1.6, rng.random(len(p)))]
    name = next(n for n, (keys, _) in GAME.items() if key in keys); lists = GAME[name][1]; t = game_course(name)['trees']; p = moved(key, [q[:2] for q in t]); m = shapely.contains_xy(area, p[:, 0], p[:, 1])
    return [(x, y, q[2], q[3], lists[q[4]]) for (x, y), q, ok in zip(p, t, m) if ok]


# What grows between the holes: how likely each list is near each of them, how tall and how close together.
MIX = {'royal-melbourne-06': ({CYPRESS: .6, LIVE_OAK: .4}, 9, 11), 'pinehurst-2-02': ({PINE: .45, TALL_PINE: .55}, 21, 10.5), 'banff-springs-04': ({SPRUCE: 1}, 19, 6.2), 'bethpage-black-04': ({OAK: .55, ELM: .35, PINE: .1}, 19, 10.5),
       'oakmont-03': ({OAK: .7, ELM: .3}, 18, 13), 'merion-18': ({OAK: .7, ELM: .3}, 20, 11), 'riviera-06': ({LIVE_OAK: .6, CYPRESS: .3, PALM: .1}, 14, 12), 'riviera-10': ({LIVE_OAK: .6, CYPRESS: .3, PALM: .1}, 14, 12),
       'pine-valley-07': ({PINE: .5, OAK: .5}, 18, 9.5), 'kawana-fuji-11': ({CYPRESS: .8, ELM: .2}, 11, 11), 'augusta-11': ({PINE: .5, TALL_PINE: .3, OAK: .1, DOGWOOD: .1}, 25, 10), 'sunningdale-old-10': ({PINE: .6, ELM: .4}, 17, 10),
       'crans-sur-sierre-07': ({SPRUCE: .85, ELM: .15}, 18, 8), 'tpc-sawgrass-17': ({MOSS_OAK: .5, PINE: .35, PALM: .15}, 15, 10.5), 'valderrama-18': ({CORK_OAK: 1}, 11.5, 9), 'winged-foot-18': ({OAK: .6, ELM: .4}, 18, 13)}
MIX['augusta-12'] = MIX['augusta-13'] = MIX['augusta-11']
WIDTH = {OAK: .29, ELM: .28, PINE: .19, TALL_PINE: .18, SPRUCE: .17, CYPRESS: .4, LIVE_OAK: .47, CORK_OAK: .47, MOSS_OAK: .45, PALM: .19, DOGWOOD: .5}


def between(area, open_, coast):
    """The invented wood: `area` is where it may stand, `open_` thins it out from 0 to 1, and `coast` is the distance to the sea."""
    rng = np.random.default_rng(41); p = scattered(area, 6.2, rng); q = shapely.points(p); keys = list(MIX); hulls = [sg.shape(HOLE[k]['envelope']) for k in keys]
    # The nearest hole says what grows, but the woods reach into one another like fingers.
    d = np.stack([shapely.distance(h, q) + 26 * land.noise(p[:, 0], p[:, 1], 47, i % 9) + 14 * rng.standard_normal(len(p)) for i, h in enumerate(hulls)]); near = d.argmin(0); thin, sea = open_(p[:, 0], p[:, 1]), coast(p[:, 0], p[:, 1]); out = []
    for (x, y), k, o, s, a, b, c in zip(p, near, thin, sea, rng.random(len(p)), rng.random(len(p)), rng.standard_normal(len(p))):
        mix, tall, gap = MIX[keys[k]]
        if a > (6.2 / gap) ** 2 * 1.15 * (1 - o): continue
        if s < 75: mix, tall = {CYPRESS: 1}, min(tall, 5 + s * .1)  # nothing else stands in salt wind
        kind = list(mix)[int(np.searchsorted(np.cumsum(list(mix.values())), b * .9999))]
        if kind == DOGWOOD: tall = 6
        h = max(3.5, tall * (1 + .2 * c)); out.append((float(x), float(y), h, max(1.6, h * WIDTH[kind] * (1 + .12 * c)), kind))
    return out
