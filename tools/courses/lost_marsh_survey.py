"""The ground, the lake, its timber walls, the bridges and the tall grass of Lost Marsh, from the survey.

The course was laid in 2003 over a hill of steelworks slag and out into the south half of George Lake. Its fairways on the lake are fill held
up by low timber walls. The USGS elevation model is level wherever it found water, and it took two islands of tees for water as well, so those
are put back here from the lidar's own echoes. A metre of survey smears each timber wall into a slope: the lawn is brought back to its edge.

Everything works on 1 m cells over BOX, UTM 16N, rows running north to south. Downloads stay in the course cache.
"""
import io, json, os, urllib.request
from concurrent.futures import ThreadPoolExecutor
from functools import cache
from pathlib import Path

import laspy, numpy as np, rasterio, shapely
from pyproj import Transformer
from rasterio.features import rasterize, shapes
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject
from scipy import ndimage as nd

LIDAR = 'https://usgs-lidar-public.s3.amazonaws.com/IN_Statewide_Opt2_B1_2017/'
DEM = '/vsicurl/https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1m/Projects/IN_Indiana_Statewide_LiDAR_2017_B17/TIFF/USGS_1M_16_x45y462_IN_Indiana_Statewide_LiDAR_2017_B17.tif'
E0, N0 = 457000, 4612000
X0, Y0 = 458250.0, 4612900.0  # the frame's zero, in the lake; north is straight ahead
BOX = W, S, E, N = 457500, 4612040, 459050, 4613800
SHAPE = (N - S, E - W); AT = from_origin(W, N, 1, 1)
LAKE = 177.333  # the survey's own level of George Lake
CACHE = Path(os.environ.get('COURSE_CACHE', '/tmp/course-cache')) / 'lost-marsh'; CACHE.mkdir(parents=True, exist_ok=True)
MERC = Transformer.from_crs(26916, 3857, always_xy=True); UTM = Transformer.from_crs(4326, 26916, always_xy=True)

def _get(url):
    for k in range(4):
        try: return urllib.request.urlopen(url, timeout=90).read()
        except OSError:
            if k == 3: raise
@cache
def raw():
    f = CACHE / 'survey-dem.npy'
    if f.exists(): return np.load(f)
    out = np.full(SHAPE, np.nan, np.float32)
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR'), rasterio.open(DEM) as d:
        reproject(rasterio.band(d, 1), out, dst_transform=AT, dst_crs=26916, dst_nodata=np.nan, resampling=Resampling.bilinear)
    assert not np.isnan(out).any(); np.save(f, out); return out
@cache
def echoes():
    """x, y, z and class of every lidar echo in BOX."""
    f = CACHE / 'survey-points.npy'
    if f.exists(): return np.load(f)
    b = json.loads(_get(LIDAR + 'ept.json'))['bounds']; mx, my = MERC.transform([W, W, E, E], [S, N, S, N]); x0, x1, y0, y1 = min(mx), max(mx), min(my), max(my)
    tree, stack, keys = {}, ['0-0-0-0'], []
    def load(k): tree.update({a: c for a, c in json.loads(_get(f'{LIDAR}ept-hierarchy/{k}.json')).items() if a not in tree or c != -1})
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
        p = laspy.read(io.BytesIO(_get(f'{LIDAR}ept-data/{k}.laz'))); x, y = np.array(p.x), np.array(p.y); m = (x > x0) & (x < x1) & (y > y0) & (y < y1)
        return np.c_[x[m], y[m], np.array(p.z)[m], np.array(p.classification)[m]].astype(np.float64)
    with ThreadPoolExecutor(24) as ex: P = np.concatenate(list(ex.map(read, keys)))
    P[:, 0], P[:, 1] = MERC.transform(P[:, 0], P[:, 1], direction='INVERSE')
    P = P[(P[:, 0] > W) & (P[:, 0] < E) & (P[:, 1] > S) & (P[:, 1] < N) & ~np.isin(P[:, 3], (7, 18))]
    np.save(f, P); return P

# ---------------------------------------------------------------- the map, as fetch_course.py left it in the cache
@cache
def mapped(table):
    f = CACHE / f'{table}.npy'
    if not f.exists(): return []
    return [(r['class'], dict(r.get('source_tags') or []), shapely.transform(shapely.from_wkb(r['geometry']), lambda a: np.c_[UTM.transform(a[:, 0], a[:, 1])])) for r in np.load(f, allow_pickle=True) if r is not None]
@cache
def turf(*kinds): return [p.buffer(0) for k, _, g in mapped('land') if k in kinds for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon' and p.intersects(shapely.box(*BOX))]
def cells(polys): polys = [p for p in polys if not p.is_empty]; return rasterize(polys, SHAPE, transform=AT).astype(bool) if polys else np.zeros(SHAPE, bool)
def cell(e, n): return int(N - n), int(e - W)

# ---------------------------------------------------------------- water
TEES2, TEES11 = (457888, 4612800), (458318, 4612796)  # the island of tees of the 2nd, and that of the 11th
def islands():
    """The two islands of tees, which the map has as tees and fairway: each with a metre and a half of grass to its wall."""
    lawn = shapely.union_all([p for p in turf('fairway', 'tee') if any(p.distance(shapely.Point(q)) < 30 for q in (TEES2, TEES11)) and p.area < 3500])
    return [p.buffer(1.5) for p in getattr(lawn, 'geoms', [lawn]) if p.area > 300]
def pieces(mask, smooth=.45):
    """A raster as outlines, its stairs smoothed."""
    return [q for g, v in shapes(mask.astype(np.uint8), mask, transform=AT) for p in [shapely.geometry.shape(g).buffer(1.2).buffer(-2.4).buffer(1.2).simplify(smooth)] for q in getattr(p, 'geoms', [p]) if q.geom_type == 'Polygon' and q.area > 60]
def flow(ring, step=1.5, size=2.2):
    """A shore without the one metre steps of the raster it was read from: a running mean over about six metres."""
    n = max(8, round(ring.length / step)); c = np.array([ring.interpolate(i / n, normalized=True).coords[0] for i in range(n)])
    return shapely.LinearRing(nd.gaussian_filter1d(c, size, axis=0, mode='wrap')).simplify(.08)
def split(p, overlap):
    """A shape with islands in it as plain pieces: cut through each island, with patches laid over the cut so that no seam shows."""
    gaps = [r for r in p.interiors if shapely.Polygon(r).area > 6]
    if not gaps: return [shapely.Polygon(p.exterior)]
    isle = shapely.Polygon(gaps[0]); x, y = isle.centroid.coords[0]; a, b, c, d = p.bounds; out = []
    for part in (shapely.box(x - overlap, b - 1, x + overlap, y), shapely.box(x - overlap, y, x + overlap, d + 1), shapely.box(a - 1, b - 1, x, d + 1), shapely.box(x, b - 1, c + 1, d + 1)):
        q = p.intersection(part); out += [s for q in getattr(q, 'geoms', [q]) if q.geom_type == 'Polygon' and q.area > 1 for s in split(q, overlap)]
    return out
@cache
def lakes():
    """The two halves of George Lake, with their shores as surveyed."""
    z = raw(); calm = nd.maximum_filter(np.hypot(*np.gradient(z)), 3) < .004; isle = cells(islands())
    wet = nd.binary_opening(nd.binary_dilation(calm & (abs(z - LAKE) < .03), iterations=1) & (z < LAKE + .12), iterations=1) & ~isle
    # Level water stops short of a timber wall by the two metres over which the model climbs it.
    wet |= nd.binary_dilation(wet, iterations=3) & (z < LAKE + .4) & cells([walls()]) & ~isle
    return [shapely.Polygon(flow(p.exterior), [flow(r) for r in p.interiors if shapely.Polygon(r).area > 60]).buffer(0) for p in pieces(wet) if p.area > 900]
@cache
def walls():
    """The water within a few metres of the lawns on the lake, whose edges are timber."""
    lawn = [p for p in turf('fairway', 'green', 'tee', 'bunker') if p.centroid.y > 4612765 and p.centroid.x < 458450] + islands()
    first = [p for p in turf('fairway', 'green') if p.bounds[3] > 4612700 and p.centroid.distance(shapely.Point(457960, 4612760)) < 110]
    return shapely.union_all([p.buffer(18) for p in lawn + first])
@cache
def water():
    """Every piece of water as (outline, whether its banks are timber). Pieces of one lake overlap."""
    lake = lakes(); near = walls(); out = []
    for p in lake:
        for part, timber in ((p.intersection(near), True), (p.difference(near.buffer(-10)), False)):
            for q in getattr(part, 'geoms', [part]):
                if q.geom_type == 'Polygon' and q.area > 45: out += [(s.simplify(.12).segmentize(5 if timber else 15), timber) for s in split(q, 10)]  # even steps, as the game draws a smooth curve through them
    return out

# ---------------------------------------------------------------- ground
@cache
def ground():
    z = raw().astype(np.float64).copy(); P = echoes()
    for q in islands():
        m = shapely.contains_xy(q.buffer(-1), P[:, 0], P[:, 1]) & (P[:, 2] > LAKE + .25) & (P[:, 2] < LAKE + 3); x, y, h = P[m, 0], P[m, 1], P[m, 2]
        from scipy.interpolate import NearestNDInterpolator
        on = cells([q.buffer(1)]); r, c = np.nonzero(on); flat = np.zeros(SHAPE); near = NearestNDInterpolator(np.c_[x, y], h)(W + c + .5, N - r - .5)
        patch = np.full(SHAPE, np.nan); patch[r, c] = near; weight = nd.gaussian_filter(on.astype(float), 2); flat = nd.gaussian_filter(np.where(on, np.nan_to_num(patch), 0), 2) / np.maximum(weight, 1e-6); z[on] = flat[on]
        print('island', round(q.area), 'm2,', round(float(np.median(h) - LAKE), 2), 'm over the lake')
    wet = cells([p for p, timber in water() if timber]); calm = cells([p for p, _ in water()])
    # Lifts the last two metres of lawn, which the survey rounds off, back to the top of the timber.
    r, c = np.mgrid[0:SHAPE[0], 0:SHAPE[1]].astype(np.float32); back = 2.6; dry, near = nd.distance_transform_edt(~wet, return_indices=True); k = (dry > 0) & (dry <= back) & ~calm
    away = np.stack([r - near[0], c - near[1]])[:, k] / dry[k]; lawn = nd.map_coordinates(z, [r[k] + away[0] * (back - dry[k]), c[k] + away[1] * (back - dry[k])], order=1, mode='nearest')
    z[k] = np.maximum(z[k], np.minimum(lawn, z[k] + 1)); deep, edge = nd.distance_transform_edt(wet, return_indices=True); k = (deep > 0) & (deep <= 2); z[k] = np.maximum(z[k], z[edge[0][k], edge[1][k]])
    return z.astype(np.float32)
def height(e, n): return float(nd.map_coordinates(ground(), [[N - n - .5], [e - W - .5]], order=1)[0])

# ---------------------------------------------------------------- bridges
def bridges():
    """A timber deck wherever a mapped path crosses the lake: (line, height of the deck above the sea at each point, width)."""
    wet = shapely.union_all([p for p in lakes()] + [shapely.Point(0, 0)]); out = []
    for k, _, l in mapped('ways'):
        if k not in ('path', 'footway', 'track', 'cycleway', 'service') or not l.intersects(wet): continue
        cut = l.intersection(wet)
        for s in getattr(shapely.line_merge(cut) if cut.geom_type == 'MultiLineString' else cut, 'geoms', [cut]):
            if s.geom_type != 'LineString' or s.length < 4: continue
            if s.centroid.distance(shapely.Point(458420, 4612950)) < 40: continue  # the fishing pier, which the course file lays whole
            a, b = np.array(s.coords[0]), np.array(s.coords[-1]); u = (b - a) / max(np.linalg.norm(b - a), .1); a, b = a - u * 2.6, b + u * 2.6; way = shapely.LineString([a, *s.simplify(.5).coords[1:-1], b])
            ends = [max(height(*a), LAKE + .25) + .05, max(height(*b), LAKE + .25) + .05]; stops = [0, min(5, way.length / 3), max(way.length - 5, way.length * 2 / 3), way.length]; stops = sorted({*stops, *(way.project(shapely.Point(c)) for c in way.coords)})
            tops = [LAKE + 1.15 if 0 < t < way.length else ends[t > 0] for t in stops]; out.append(([way.interpolate(t).coords[0] for t in stops], tops, 3.2))
    return out

# ---------------------------------------------------------------- tall grass
def noise(size, seed): a = nd.gaussian_filter(np.random.default_rng(seed).standard_normal(SHAPE), size); return a / a.std()
to_utm = None  # set by the course file
def plant(turf_, built, hard, edge):
    """Height of what is never mown, in metres, 0 elsewhere. Reeds and brush stand as high as the lidar found them; the golden tops of the
    ridges between the holes on the hill are knee high, as the photographs show."""
    z = raw(); P = echoes(); far = nd.distance_transform_edt(~turf_); inside = cells([shapely.transform(edge, lambda a: np.c_[a[:, 0] + X0, Y0 - a[:, 1]])])
    r, c = (N - P[:, 1]).astype(int).clip(0, SHAPE[0] - 1), (P[:, 0] - W).astype(int).clip(0, SHAPE[1] - 1); up = P[:, 2] - z[r, c]; top, low = np.zeros(SHAPE), np.zeros(SHAPE); total = np.zeros(SHAPE)
    np.maximum.at(top, (r, c), np.where(up < 30, up, 0)); m = (up > .35) & (up < 2.6); np.add.at(low, (r[m], c[m]), 1); np.add.at(total, (r, c), 1)
    thick = nd.gaussian_filter(low, 2) / np.maximum(nd.gaussian_filter(total, 2), .1); wood = nd.gaussian_filter((top > 3.5).astype(float), 3) > .3
    reed = np.where((thick > .22) & ~wood, np.clip(.5 + thick * 1.5 + .15 * noise(3, 4), .5, 1.55), 0)
    crest = z - nd.gaussian_filter(z, 14); hill = (z > 179.6) & (far > 7); fescue = np.where(hill, np.clip((crest - .1) * 1.3, 0, 1), 0) * (.42 + .1 * noise(6, 7))
    fescue = np.where(fescue > .1, np.clip(fescue, .16, .6), 0)
    grass = np.maximum(reed * (far > 4), fescue); mown = (far < 3.5) | nd.binary_dilation(built, iterations=5) | nd.binary_dilation(hard, iterations=1) | ~inside | cells([p for p, _ in water()])
    return nd.gaussian_filter(np.where(mown, 0, grass), .7).astype(np.float32), []
