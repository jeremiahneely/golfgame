"""Ground, gorse, trees and roofs for the Old Course, from the Scottish Government's lidar of 2020 and 2021.

The survey comes as two grids at half a metre: bare ground (DTM) and the top of everything (DSM). Their difference is what
stands on the links. Both are under the Open Government Licence. Heights are metres above Ordnance Datum.
"""
import json, os, urllib.request
from pathlib import Path

import numpy as np
import rasterio
from rasterio.windows import from_bounds
from scipy import ndimage as nd

URL = '/vsicurl/https://srsp-open-data.s3.eu-west-2.amazonaws.com/lidar/phase-5/{0}/27700/gridded/{1}_50CM_{2}_PHASE5.tif'
AREA = (348600, 716600, 351400, 719900)  # British National Grid: west, south, east, north
SEA = 2.2  # high water; at low tide the estuary beside the 11th is bare mud
CACHE = Path(os.environ.get('COURSE_CACHE', '/tmp/course-cache')) / 'st-andrews'
GORSE, MARRAM = 1.15, .7  # how deep a ball or a leg sinks in them


def layer(kind):
    """One of the two grids over the whole area, rows from the north."""
    f = CACHE / f'{kind}.npy'
    if not f.exists():
        CACHE.mkdir(parents=True, exist_ok=True); w, s, e, n = AREA; parts = []
        with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR'):
            for tile, a, b in (('NO41NE', w, 350000), ('NO51NW', 350000, e)):
                with rasterio.open(URL.format(kind, tile, kind.upper())) as d:
                    v = d.read(1, window=from_bounds(a, s, b, n, d.transform)).astype(np.float32); v[(v == d.nodata) | (v < -50)] = np.nan; parts.append(v)
        np.save(f, np.hstack(parts))
    return np.load(f)


_ready = {}
def grids():
    """Ground with the sea bed filled in, and the height of what stands on it."""
    if not _ready:
        g, top = layer('dtm'), layer('dsm'); wet = np.isnan(g)
        g = np.where(wet, SEA - 2.5, g); _ready.update(ground=g, wet=wet, above=np.where(wet, 0, np.nan_to_num(top - g)).astype(np.float32))
    return _ready


def dem(W, S, E, N):
    """Rows from the north at 1 m, each the mean of four samples."""
    g = grids()['ground']; r, c = int((AREA[3] - N) * 2), int((W - AREA[0]) * 2); h, w = int(N - S), int(E - W)
    return g[r:r + 2 * h, c:c + 2 * w].reshape(h, 2, w, 2).mean((1, 3))


def around(e, n):
    """Ground beyond the detailed part, or nan past the edge of the survey."""
    g = grids()['ground'][::4, ::4]
    v = nd.map_coordinates(g, [(AREA[3] - n) / 2 - .25, (e - AREA[0]) / 2 - .25], order=1, mode='nearest')
    return np.where((e > AREA[0]) & (e < AREA[2]) & (n > AREA[1]) & (n < AREA[3]), v, np.nan)


def cloud(W, S, E, N, roofs):
    """Everything standing over a metre high as points: easting, northing, height and class, 6 on a roof and 5 elsewhere."""
    a = grids(); r0, c0 = int((AREA[3] - N) * 2), int((W - AREA[0]) * 2); part = (slice(r0, r0 + int((N - S) * 2)), slice(c0, c0 + int((E - W) * 2)))
    up, g = a['above'][part], a['ground'][part]; r, c = np.nonzero(up > 1)
    e, n = W + c / 2 + .25, N - r / 2 - .25; on = roofs(e, n)
    return np.c_[e, n, g[r, c] + up[r, c], np.where(on, 6, 5)]


BOX = AREA; SHAPE = (AREA[3] - AREA[1], AREA[2] - AREA[0])


def links(turf, built, hard, dunes):
    """Depth of the long grass on 1 m cells, and the gorse as eastings, northings and radii."""
    up = grids()['above'].reshape(SHAPE[0], 2, SHAPE[1], 2).max((1, 3)); wet = grids()['wet'][::2, ::2]
    g = grids()['ground'].reshape(SHAPE[0], 2, SHAPE[1], 2).mean((1, 3))
    clear = nd.distance_transform_edt(~turf); house = nd.binary_dilation(built, iterations=2)
    bush = (up > .55) & (up < 3.6) & ~house & ~hard & (clear > 1.5)
    # A lone return is a flag, a sign or a walker, not a bush.
    bush &= nd.uniform_filter(bush.astype(np.float32), 5) > .3
    # Hummocks carry the wispiest grass: mowers keep to the hollows between them.
    hump = g - nd.gaussian_filter(g, 9); rng = np.random.default_rng(3)
    drift = nd.gaussian_filter(rng.normal(size=SHAPE).astype(np.float32), 7); drift /= drift.std()
    fescue = np.clip(.16 + .22 * hump / .6 + .07 * drift, 0, .42) * np.clip((clear - 3) / 5, 0, 1)
    fescue[fescue < .13] = 0
    sandy = dunes & (up < 1.2); depth = np.where(sandy, MARRAM * np.clip(.55 + .25 * drift, .2, 1), fescue)
    depth[bush] = GORSE; depth[house | hard | wet | (g < SEA + 1)] = 0
    spots = []; left = np.where(bush, nd.gaussian_filter(up, 1), 0)
    # Bushes stand close enough to close their tops, the tallest first.
    order = np.argsort(-left, axis=None)[:int(bush.sum())]; taken = np.zeros(SHAPE, bool)
    for k in order:
        r, c = divmod(int(k), SHAPE[1])
        if taken[r, c]: continue
        tall = float(np.clip(up[max(0, r - 1):r + 2, max(0, c - 1):c + 2].max(), .8, 2.6)); wide = max(.75, tall * .62); q = int(np.ceil(wide * 1.25))
        taken[max(0, r - q):r + q + 1, max(0, c - q):c + q + 1] = True
        spots.append((AREA[0] + c + .5 + rng.uniform(-.4, .4), AREA[3] - r - .5 + rng.uniform(-.4, .4), wide))
    return depth.astype(np.float32), spots
