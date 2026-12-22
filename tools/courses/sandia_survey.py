"""Ground, turf and trees for Sandia Golf Club from the 2010 Albuquerque lidar.

The USGS 1 m elevation model is blank over the Pueblo of Sandia, so the ground is gridded here from the public
point cloud NM_Albuquerque_2010 (about 1.6 ground points a square metre, flown after the course opened in 2005).
The same scan records how brightly the ground reflects near infrared. Watered grass is bright and desert is dull,
which shows exactly where the turf stops.

Everything works on 1 m cells over BOX, UTM 13N, rows running north to south.
"""
import io, json, os, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import laspy, numpy as np, rasterio.features, shapely
from affine import Affine
from pyproj import Transformer
from scipy import ndimage as nd

EPT = 'https://usgs-lidar-public.s3.amazonaws.com/NM_Albuquerque_2010/'
BOX = W, S, E, N = 356400, 3896300, 358900, 3898200
SHAPE = (N - S, E - W)
CACHE = Path(os.environ.get('COURSE_CACHE', '/tmp/course-cache')) / 'sandia'; CACHE.mkdir(parents=True, exist_ok=True)
MERC = Transformer.from_crs(26913, 3857, always_xy=True)

def _cached(name, make):
    f = CACHE / f'{name}.npy'
    if not f.exists(): np.save(f, make())
    return np.load(f)
def _get(url): return urllib.request.urlopen(url, timeout=90).read()

def points():
    """x, y, z, class, intensity for every return in the box."""
    def make():
        b = json.loads(_get(EPT + 'ept.json'))['bounds']; (x0, y0), (x1, y1) = MERC.transform(W, S), MERC.transform(E, N)
        tree, stack, keys = {}, ['0-0-0-0'], []
        def load(k): tree.update({a: c for a, c in json.loads(_get(f'{EPT}ept-hierarchy/{k}.json')).items() if a not in tree or c != -1})
        load('0-0-0-0')
        while stack:
            k = stack.pop()
            if k not in tree: continue
            d, x, y, z = map(int, k.split('-')); s = (b[3] - b[0]) / 2 ** d
            if b[0] + x * s > x1 or b[0] + (x + 1) * s < x0 or b[1] + y * s > y1 or b[1] + (y + 1) * s < y0: continue
            if tree[k] == -1: load(k)
            if tree.get(k, 0) > 0: keys.append(k)
            stack += [f'{d+1}-{2*x+i}-{2*y+j}-{2*z+l}' for i in (0, 1) for j in (0, 1) for l in (0, 1)]
        def read(k):
            p = laspy.read(io.BytesIO(_get(f'{EPT}ept-data/{k}.laz')))
            x, y = np.array(p.x), np.array(p.y); m = (x > x0) & (x < x1) & (y > y0) & (y < y1)
            return np.c_[x[m], y[m], np.array(p.z)[m], np.array(p.classification)[m], np.array(p.intensity)[m]]
        with ThreadPoolExecutor(24) as ex: P = np.concatenate(list(ex.map(read, keys)))
        P[:, 0], P[:, 1] = MERC.transform(P[:, 0], P[:, 1], direction='INVERSE')
        return P
    return _cached('points', make)

def _cells(P): return (N - P[:, 1]).astype(int).clip(0, SHAPE[0] - 1) * SHAPE[1] + (P[:, 0] - W).astype(int).clip(0, SHAPE[1] - 1)

def _blur(a, s): return nd.gaussian_filter(a.astype(np.float32), s)

def bare_ground():
    """The ground class on 1 m cells. Bridges are not in that class, so the cart path runs clear underneath them."""
    def make():
        P = points(); P = P[P[:, 3] == 2]
        fx, fy = P[:, 0] - W - .5, N - P[:, 1] - .5; ix, iy = np.floor(fx).astype(int), np.floor(fy).astype(int); fx -= ix; fy -= iy
        total, weight = np.zeros(SHAPE[0] * SHAPE[1]), np.zeros(SHAPE[0] * SHAPE[1])
        for dx in (0, 1):
            for dy in (0, 1):
                k = (fx if dx else 1 - fx) * (fy if dy else 1 - fy); a, b = ix + dx, iy + dy
                m = (a >= 0) & (a < SHAPE[1]) & (b >= 0) & (b < SHAPE[0]); i = b[m] * SHAPE[1] + a[m]
                total += np.bincount(i, (k * P[:, 2])[m], len(total)); weight += np.bincount(i, k[m], len(total))
        total, weight = total.reshape(SHAPE), weight.reshape(SHAPE)
        out = np.where(weight > .25, total / np.maximum(weight, 1e-9), np.nan)
        for s in (1, 2, 4, 8, 16, 40):  # holes take the average of the nearest ground
            hole = np.isnan(out)
            if hole.any(): out = np.where(hole & (_blur(weight, s) > .02), _blur(total - 1600 * weight, s) / np.maximum(_blur(weight, s), 1e-9) + 1600, out)
        return out.astype(np.float32)
    return _cached('ground', make)

def raster(polys):
    """True in every cell whose centre is inside one of the polygons (UTM)."""
    polys = [p for p in polys if not p.is_empty]
    if not polys: return np.zeros(SHAPE, bool)
    return rasterio.features.rasterize(polys, SHAPE, transform=Affine(1, 0, W, 0, -1, N)).astype(bool)

def outlines(mask, smallest, tolerance=.6):
    out = []
    for g, _ in rasterio.features.shapes(mask.astype(np.uint8), mask=mask, transform=Affine(1, 0, W, 0, -1, N)):
        p = shapely.geometry.shape(g).buffer(0)
        if p.area >= smallest: out.append(p.buffer(1.2).buffer(-1.2).simplify(tolerance))
    return out

def brightness():
    def make():
        P = points(); c = _cells(P); n = np.bincount(c, minlength=SHAPE[0] * SHAPE[1]).reshape(SHAPE); v = np.bincount(c, P[:, 4], SHAPE[0] * SHAPE[1]).reshape(SHAPE)
        k = _blur(n > 0, 1.5); s = _blur(v / np.maximum(n, 1), 1.5) / np.maximum(k, 1e-3); s[k < .1] = 0
        return s
    return _cached('brightness', make)

def turf(mown, kept, water, seeds):
    """Where grass is watered. `mown` are fairways and greens, `kept` tees and bunkers, `seeds` the practice ground."""
    s = brightness(); f, k, w = raster(mown), raster(kept), raster(water); seed = f | raster(kept) | raster(seeds)
    def level(m): return _blur(np.where(m, s, 0), 45) / np.maximum(_blur(m, 45), 1e-6)
    # Each flight strip has its own brightness, so grass and desert are compared with their neighbours.
    grass, desert = level(nd.binary_erosion(f, iterations=3)), level(~nd.binary_dilation(f | k, iterations=70) & (s > 0))
    m = nd.binary_opening(s > np.maximum(.55 * grass + .45 * desert, 132), iterations=2) | f | k | w
    m = nd.binary_closing(m, iterations=3) & nd.binary_dilation(seed, iterations=75)
    # Bright desert has ragged edges and does not survive this.
    m &= nd.binary_dilation(nd.binary_opening(m, iterations=5), iterations=2) | nd.binary_dilation(f | k, iterations=10)
    labels, _ = nd.label(m); keep = np.unique(labels[seed & m]); m = np.isin(labels, keep[keep > 0])
    full = nd.binary_fill_holes(m); m = full & ~nd.binary_opening(full & ~m, iterations=6)
    return _blur(m, 2) > .5
