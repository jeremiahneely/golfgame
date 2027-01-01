"""Shadow Creek's ground, creeks and planting, as the survey, the map and an aerial photograph show them. Writes shadow-creek-survey.json.

    python3 tools/courses/shadow_creek_survey.py

It reads the map that `fetch_course.py shadow-creek` leaves in the course cache, so run that once first, and again afterwards.

Elevation: USGS 3DEP, NV_ClarkCounty_B22, 1 m. Photograph: USDA NAIP, 60 cm, colour and near infrared. Map: OpenStreetMap through Overture.

The creeks are stored as short reaches, each level, because the game's water is level; where one reach drops to the next the game's scenery draws
white water. Points are metres east and south of UTM 11N (670120, 4014230).
"""
import io, json, math, os, sys, urllib.parse, urllib.request
from functools import cache
from pathlib import Path

import numpy as np, rasterio, shapely
from PIL import Image
from pyproj import Transformer
from rasterio.features import shapes
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject
from scipy import ndimage as nd

HERE = Path(__file__).resolve().parent
X0, Y0 = 670120, 4014230  # the frame's zero; north is straight ahead
DEM = '/vsicurl/https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1m/Projects/NV_ClarkCounty_B22/TIFF/USGS_1M_11_x%dy402_NV_ClarkCounty_B22.tif'
EPT, DEEP = 'https://s3-us-west-2.amazonaws.com/usgs-lidar-public/NV_ClarkCo_2_B22/', 11
NAIP = 'https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage?'
CACHE = Path(os.environ.get('COURSE_CACHE', '/tmp/course-cache')) / 'shadow-creek'; CACHE.mkdir(parents=True, exist_ok=True)
OUT = HERE / 'shadow-creek-survey.json'
UTM = Transformer.from_crs(4326, 26911, always_xy=True)
BOX = (-740, -480, 740, 500)  # x min, z min, x max, z max of what this file looks at
HALF = 1.5  # half the width of the creeks; the photograph shows 2 to 4 m of water among the stones

# Where a creek goes through a pipe: under the back drive, and under the cart path beside the 17th's falls.
PIPES = shapely.union_all([shapely.LineString([(146, -62), (125.1, -50.5), (114.7, -42.8), (100, -35)]).buffer(6.3), shapely.LineString([(469, 179.6), (465.7, 177.2), (462.5, 176.1), (448.7, 176.7)]).buffer(2.4)])

@cache
def mapped(table):
    """Rows of the map that fetch_course.py has fetched, as (class, shape) in the frame."""
    f = CACHE / f'{table}.npy'
    if not f.exists(): return []
    out = []
    for r in np.load(f, allow_pickle=True):
        if r is None: continue
        g = shapely.from_wkb(r['geometry'])
        for p in getattr(g, 'geoms', [g]):
            p = shapely.transform(p, lambda a: np.c_[UTM.transform(a[:, 0], a[:, 1])] * (1, -1) + (-X0, Y0))
            if p.intersects(shapely.box(*BOX)): out.append((r['class'], p))
    return out
@cache
def turf(*kinds): return [p for k, p in mapped('land') if k in kinds and p.geom_type == 'Polygon']

@cache
def raw():
    """Heights above the sea over BOX at 1 m, rows from the north."""
    f = CACHE / 'raw.npy'
    if f.exists(): return np.load(f)
    x0, z0, x1, z1 = BOX; out = np.full((z1 - z0, x1 - x0), np.nan, np.float32)
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR'):
        for tile in (66, 67):
            part = np.full(out.shape, np.nan, np.float32)
            with rasterio.open(DEM % tile) as d: reproject(rasterio.band(d, 1), part, dst_transform=from_origin(X0 + x0, Y0 - z0, 1, 1), dst_crs='EPSG:26911', dst_nodata=np.nan, resampling=Resampling.bilinear)
            out = np.where(np.isnan(out), part, out)
    assert not np.isnan(out).any(); np.save(f, out); return out
def look(a, x, z): return nd.map_coordinates(a, [np.atleast_1d(z) - BOX[1] - .5, np.atleast_1d(x) - BOX[0] - .5], order=1, mode='nearest')

def cut(a):
    """The survey with the creek beds cut to an even width, and the bridge of the drive left out, so that the creek runs under it."""
    a = a.astype(np.float64).copy(); xx, zz = np.meshgrid(np.arange(BOX[0], BOX[2]) + .5, np.arange(BOX[1], BOX[3]) + .5)
    for r in json.loads(OUT.read_text())['creek'] if OUT.exists() else []:
        l = shapely.LineString(r['line']); w, n, e, s = l.bounds; k = np.s_[int(n - 7 - BOX[1]):int(s + 8 - BOX[1]), int(w - 7 - BOX[0]):int(e + 8 - BOX[0])]
        off = shapely.distance(l, shapely.points(xx[k], zz[k])); piped = shapely.contains_xy(PIPES, xx[k], zz[k]); a[k] = np.where(piped, a[k], np.minimum(a[k], r['level'] - .35 + np.maximum(0, off - HALF * .6) * .7))
    return a.astype(np.float32)
@cache
def ground(): return cut(raw())
def dem(W, S, E, N):
    x0, z0 = int(W - X0) - BOX[0], int(Y0 - N) - BOX[1]; assert x0 >= 0 and z0 >= 0
    return ground()[z0:z0 + int(N - S), x0:x0 + int(E - W)]

@cache
def photo():
    """Red, green, blue and near infrared at half a metre over BOX, rows from the north."""
    f = CACHE / 'naip.npy'
    if f.exists(): return np.load(f)
    x0, z0, x1, z1 = BOX; parts = []
    for bands in ('0,1,2', '3,0,1'):
        q = dict(bbox=f'{X0 + x0},{Y0 - z1},{X0 + x1},{Y0 - z0}', bboxSR=26911, imageSR=26911, size=f'{(x1 - x0) * 2},{(z1 - z0) * 2}', format='png', f='image', interpolation='RSP_BilinearInterpolation', bandIds=bands)
        parts.append(np.asarray(Image.open(io.BytesIO(urllib.request.urlopen(NAIP + urllib.parse.urlencode(q), timeout=200).read())).convert('RGB')))
    out = np.dstack([parts[0], parts[1][..., 0]]); np.save(f, out); return out
@cache
def growth():
    """How green each half metre is (NDVI), and how bright."""
    a = photo().astype(np.float32); return (a[..., 3] - a[..., 0]) / (a[..., 3] + a[..., 0] + 1), a[..., :3].mean(2)
def at_photo(a, x, z): return nd.map_coordinates(a, [(np.atleast_1d(z) - BOX[1]) * 2 - .5, (np.atleast_1d(x) - BOX[0]) * 2 - .5], order=1, mode='nearest')

@cache
def points():
    """The lidar cloud as eastings, northings, heights and classes. The survey has some forty echoes a square metre: the deepest levels are left out."""
    import laspy, time
    from concurrent.futures import ThreadPoolExecutor
    f = CACHE / 'points.npy'
    if f.exists(): return np.load(f)
    def fetch(url):
        for attempt in range(6):
            try: return urllib.request.urlopen(url, timeout=90).read()
            except Exception:
                if attempt == 5: raise
                time.sleep(1 + attempt)
    merc = Transformer.from_crs(26911, 3857, always_xy=True); b = json.loads(fetch(EPT + 'ept.json'))['bounds']; x0, z0, x1, z1 = BOX
    mx, my = merc.transform([X0 + x0, X0 + x0, X0 + x1, X0 + x1], [Y0 - z0, Y0 - z1, Y0 - z0, Y0 - z1]); tree, keys, stack = json.loads(fetch(EPT + 'ept-hierarchy/0-0-0-0.json')), [], ['0-0-0-0']
    while stack:
        k = stack.pop(); d, x, y, z = map(int, k.split('-')); s = (b[3] - b[0]) / 2 ** d
        if k not in tree or b[0] + x * s > max(mx) or b[0] + (x + 1) * s < min(mx) or b[1] + y * s > max(my) or b[1] + (y + 1) * s < min(my): continue
        if tree[k] == -1: tree.update(json.loads(fetch(f'{EPT}ept-hierarchy/{k}.json')))
        if tree[k] > 0: keys.append((k, tree[k]))
        if d < DEEP: stack += [f'{d + 1}-{2 * x + i}-{2 * y + j}-{2 * z + l}' for i in (0, 1) for j in (0, 1) for l in (0, 1)]
    def read(k):
        p = laspy.read(io.BytesIO(fetch(f'{EPT}ept-data/{k[0]}.laz'))); x, y = np.array(p.x), np.array(p.y); m = (x > min(mx)) & (x < max(mx)) & (y > min(my)) & (y < max(my))
        return np.c_[x[m], y[m], np.array(p.z)[m], np.array(p.classification)[m]]
    with ThreadPoolExecutor(16) as ex: P = np.concatenate(list(ex.map(read, keys)))
    P[:, 0], P[:, 1] = merc.transform(P[:, 0], P[:, 1], direction='INVERSE'); print('lidar', len(P), 'points, by level', {d: sum(n for k, n in keys if k.startswith(f'{d}-')) for d in range(DEEP + 1)}, 'classes', np.unique(P[:, 3], return_counts=True)); np.save(f, P); return P
def cloud(W, S, E, N, roofs): P = points(); return P[(P[:, 0] > W) & (P[:, 0] < E) & (P[:, 1] > S) & (P[:, 1] < N)]

def creeks():
    """The mapped creeks as reaches: a line and the level of its water. Each vertex is first moved onto the bottom of the bed the survey shows."""
    z = raw(); low = nd.minimum_filter(z, 3); out, falls = [], []
    ponds = shapely.union_all([p for k, p in mapped('water') if k in ('water', 'pond') and p.geom_type == 'Polygon'])
    lines = [np.array(p.coords)[:, :2] for k, p in mapped('water') if k == 'stream' and p.geom_type == 'LineString' and p.intersects(shapely.box(-680, -340, 640, 380))]
    # The short piece under the back drive joins the two beside it.
    merged = shapely.line_merge(shapely.MultiLineString([shapely.LineString(c) for c in lines])); lines = [np.array(l.coords) for l in getattr(merged, 'geoms', [merged])]
    for c in lines:
        l = shapely.LineString(c); n = max(3, int(l.length / 2)); c = np.array([l.interpolate(t, normalized=True).coords[0] for t in np.linspace(0, 1, n)])
        d = np.gradient(c, axis=0); d /= np.linalg.norm(d, axis=1)[:, None]; side = np.c_[-d[:, 1], d[:, 0]]; steps = np.arange(-4, 4.5, .5)
        depth = np.array([look(low, *(c + side * s).T) + .03 * abs(s) for s in steps]); shift = nd.gaussian_filter1d(nd.median_filter(steps[depth.argmin(0)], 7), 2); c = c + side * shift[:, None]
        bed = look(low, *c.T)
        if bed[:5].mean() < bed[-5:].mean(): c, bed = c[::-1], bed[::-1]
        bed = np.minimum.accumulate(nd.minimum_filter1d(nd.uniform_filter1d(bed, 3, mode='nearest'), 3)); level = bed + .3; start = 0
        for i in range(1, n):
            if i == n - 1 or level[start] - level[i] > .45 or i - start > 30:
                line = shapely.LineString(c[start:i + 1]); wet = line.buffer(HALF, cap_style='flat', join_style='round').difference(ponds.buffer(.3)); flat = float(level[max(start, i - 1)])
                for q in getattr(wet, 'geoms', [wet]):
                    if q.geom_type == 'Polygon' and q.area > 5: out.append(dict(line=[[round(float(a), 1), round(float(b), 1)] for a, b in line.simplify(.25).coords], level=round(flat, 2), outline=[[round(a, 1), round(b, 1)] for a, b in q.simplify(.12).exterior.coords[:-1]]))
                drop = level[i - 1] - level[min(i + 1, n - 1)]
                if drop > .15 and i < n - 1: falls.append([*(round(float(v), 1) for v in c[i]), *(round(float(v), 3) for v in d[i] * (1 if (c[i] - c[i - 1]) @ d[i] > 0 else -1)), round(flat, 2), round(float(drop), 2)])
                start = i
    return out, falls

def woods():
    """Ground under and between close trees, where the photograph shows mulch and needles and no grass: outlines without holes, cut into squares."""
    ndvi, light = growth(); tall = nd.zoom(canopy(), 2, order=1) > 2.5
    mown = np.zeros(tall.shape, bool); xx, zz = np.meshgrid(np.arange(BOX[0], BOX[2], .5) + .25, np.arange(BOX[1], BOX[3], .5) + .25)
    keep = shapely.union_all([p.buffer(r) for kinds, r in ((('fairway',), 7), (('green', 'tee'), 5), (('bunker',), 4)) for p in turf(*kinds)]); shapely.prepare(keep); mown = shapely.contains_xy(keep, xx, zz)
    inside = shapely.contains_xy(shapely.union_all(turf('golf_course')), xx, zz)
    wood = nd.binary_opening(nd.binary_closing(tall, iterations=5), iterations=5) & ~mown & inside
    y, x = np.ogrid[:wood.shape[0], :wood.shape[1]]; out = []
    for k in range(2):
        for j in range(2):
            m = wood & ((y // 120) % 2 == k) & ((x // 120) % 2 == j)
            for g, v in shapes(m.astype(np.uint8), mask=m, transform=from_origin(0, 0, .5, -.5)):
                p = shapely.transform(shapely.Polygon(g['coordinates'][0]), lambda a: a + (BOX[0], BOX[1])).simplify(1.2).buffer(0)
                out += [[[round(a, 1), round(b, 1)] for a, b in q.exterior.coords[:-1]] for q in getattr(p, 'geoms', [p]) if q.area > 120]
    return out
@cache
def canopy():
    """Height of what stands over the ground, at 1 m, from the lidar."""
    P = points(); x, z = P[:, 0] - X0, Y0 - P[:, 1]; ok = (x > BOX[0]) & (x < BOX[2]) & (z > BOX[1]) & (z < BOX[3]) & ~np.isin(P[:, 3], (6, 7, 18)); x, z, h = x[ok], z[ok], P[ok, 2]
    up = h - look(raw(), x, z); up[(up > 26) | (up < 0)] = 0; out = np.zeros(raw().shape, np.float32); np.maximum.at(out, ((z - BOX[1]).astype(int), (x - BOX[0]).astype(int)), up); return nd.grey_closing(out, 3)

def cover(e, n):
    """1 where the ground is green, 0 where it is bare or tan. Under trees the photograph sees only crowns, so there the land round about decides."""
    ndvi, light = growth(); x, z = np.asarray(e) - X0, Y0 - np.asarray(n); tall = nd.zoom(canopy(), 2, order=1) > 2
    w = nd.gaussian_filter((~tall).astype(np.float32), 5); g = nd.gaussian_filter(np.where(tall, 0, ndvi), 5) / np.maximum(w, .02); near = nd.gaussian_filter(ndvi, 1.5)
    green = at_photo(np.clip(((np.where(tall, g, near)) - .12) / .16, 0, 1), x, z)
    # Inside the property what is not green is long tan grass, as the photographs taken there show, and hardly anywhere open soil. Outside is desert.
    club = shapely.union_all(turf('golf_course')).buffer(3); shapely.prepare(club); return np.where(shapely.contains_xy(club, x, z), .7 + .3 * green, green)

if __name__ == '__main__':
    creek, falls = creeks(); OUT.write_text(json.dumps(dict(creek=creek, falls=falls, straw=woods()), separators=(',', ':')) + '\n')
    for f in CACHE.glob('dem-*.npy'): f.unlink()  # the ground changes with the creek
    print('reaches', len(creek), 'falls', len(falls), [(f[:2], f[4:]) for f in falls], 'straw', len(json.loads(OUT.read_text())['straw']))
    for p in (10, 30, 50, 70, 90): print(p, np.percentile(growth()[0][280:1780, 200:2700], p).round(2), end=' ')
