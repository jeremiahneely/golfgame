"""What the aerial photograph says about Bethpage Black: its sand with the grass islands in it, its native grass, and its woods.

`bethpage-black.py` calls this; nothing here needs running by hand. Downloads are kept in the course cache.

Photograph: USDA NAIP, 60 cm, in colour and near infrared, from the USGS image service. Points are metres east of 628600 and south of
4513200, UTM 18N, so that they read like a map: x to the right, y down.
"""
import io, os, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from functools import cache
from pathlib import Path

import numpy as np, shapely
from PIL import Image
from pyproj import Transformer
from rasterio.features import rasterize, shapes
from rasterio.transform import from_origin
from scipy import ndimage as nd

E0, N0 = 628600, 4513200
BOX = W, S, E, N = E0 + 1450, N0 - 2350, E0 + 3850, N0 - 50
SHAPE = (N - S, E - W)
LIDAR = 'https://usgs-lidar-public.s3.amazonaws.com/USGS_LPC_NY_LongIsland_Z18_2014_LAS_2015/'
NAIP = 'https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage?'
CACHE = Path(os.environ.get('COURSE_CACHE', '/tmp/course-cache')) / 'bethpage-black'; CACHE.mkdir(parents=True, exist_ok=True)
UTM = Transformer.from_crs(4326, 26918, always_xy=True)


@cache
def photo():
    """Red, green, blue and near infrared at half a metre over BOX, rows from the north."""
    f = CACHE / 'naip.npy'
    if f.exists(): return np.load(f)
    STEP = 800; out = np.zeros((SHAPE[0] * 2, SHAPE[1] * 2, 4), np.uint8)
    def get(job):
        a, b, bands = job; a1, b1 = min(a + STEP, E), min(b + STEP, N)
        q = dict(bbox=f'{a},{b},{a1},{b1}', bboxSR=26918, imageSR=26918, size=f'{(a1 - a) * 2},{(b1 - b) * 2}', format='png', f='image', interpolation='RSP_BilinearInterpolation', bandIds=bands)
        for attempt in range(7):
            try: return job, np.asarray(Image.open(io.BytesIO(urllib.request.urlopen(NAIP + urllib.parse.urlencode(q), timeout=100).read())).convert('RGB'))
            except OSError:  # the service turns people away when it is busy
                if attempt == 6: raise
                time.sleep(3 * (attempt + 1))
    with ThreadPoolExecutor(3) as ex:
        for (a, b, bands), im in ex.map(get, [(a, b, k) for a in range(W, E, STEP) for b in range(S, N, STEP) for k in ('0,1,2', '3,0,1')]):
            i, j = (N - min(b + STEP, N)) * 2, (a - W) * 2; at = np.s_[i:i + im.shape[0], j:j + im.shape[1]]
            if bands[0] == '0': out[at][..., :3] = im
            else: out[at][..., 3] = im[..., 0]
    np.save(f, out); return out


@cache
def turf(*kinds):
    """Outlines of the map, once `fetch_course.py` has fetched it, as x and y."""
    f = CACHE / 'land.npy'; rows = [r for r in np.load(f, allow_pickle=True) if r is not None and r['class'] in kinds] if f.exists() else []
    def flat(a): e, n = UTM.transform(a[:, 0], a[:, 1]); return np.c_[e - E0, N0 - n]
    return [shapely.transform(p, flat) for r in rows for g in [shapely.from_wkb(r['geometry'])] for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon']


def burn(polys, cell=.5):
    """Outlines given as x and y, as a mask over BOX."""
    at = from_origin(W - E0, N0 - N, cell, -cell); shape = (round(SHAPE[0] / cell), round(SHAPE[1] / cell))
    return rasterize(polys, shape, transform=at).astype(bool) if polys else np.zeros(shape, bool)


@cache
def light(): return nd.gaussian_filter(photo()[..., :3].astype(np.float32).mean(2), .8)


def keyhole(p):
    """One outline for sand with islands of grass in it: a slit of no width runs in to each island, round it, and back."""
    edge = list(p.exterior.coords)[:-1]
    for ring in sorted(p.interiors, key=lambda r: shapely.LineString(edge).distance(shapely.Polygon(r))):
        hole = list(ring.coords)[:-1]; d = np.hypot(*(np.array(edge)[:, None] - np.array(hole)[None]).transpose(2, 0, 1)); i, j = np.unravel_index(d.argmin(), d.shape)
        edge = edge[:i + 1] + hole[j:] + hole[:j + 1] + edge[i:]
    return edge


# Bunkers the photograph shows and the map leaves out: right of the 12th green, and above the cross bunker of the 4th.
UNMAPPED = [(2745, 845), (2692, 832), (2887, 1287)]

@cache
def sand():
    """Every bunker: the map's outline where trees shade it, the photograph's edge where the sun is on it, less the islands of grass."""
    mapped = turf('bunker')
    if not mapped: return []
    bright = light() > 186; a = photo().astype(np.float32); bright &= (a[..., 0] - a[..., 2]) < 42
    bright = nd.binary_opening(bright, iterations=1); known = burn(mapped); label, _ = nd.label(bright | known)
    hit = set(np.unique(label[known])) | {label[int((y - (N0 - N)) * 2), int((x - (W - E0)) * 2)] for x, y in UNMAPPED}; hit.discard(0)
    whole = np.isin(label, list(hit)) & (known | (bright & nd.binary_dilation(known | burn([shapely.Point(p).buffer(26) for p in UNMAPPED]), iterations=8)))
    whole = nd.binary_closing(whole, iterations=2); island = whole & ~(light() > 160) & (light() > 88) & nd.binary_erosion(whole, iterations=3)
    island = nd.binary_opening(island, iterations=2); whole &= ~nd.binary_dilation(island, iterations=1); out = []
    for g, _v in shapes(whole.astype(np.uint8), mask=whole, transform=from_origin(W - E0, N0 - N, .5, -.5)):
        p = shapely.Polygon(g['coordinates'][0], [r for r in g['coordinates'][1:] if shapely.Polygon(r).area > 8]).simplify(.35)
        p = p.buffer(.8).buffer(-1.6).buffer(.8).simplify(.18)  # the stair of the pixels, rounded off
        out += [q for q in getattr(p, 'geoms', [p]) if q.area > 9]
    return out


@cache
def native():
    """0 where grass is mown or green, 1 where it is let grow, tan and dry; and where trees and their shade are."""
    a = nd.gaussian_filter(photo().astype(np.float32), (1.6, 1.6, 0)); s = a[..., :3].sum(2) + 1
    tan = np.clip(((a[..., 0] - a[..., 1]) / s + .012) / .05, 0, 1); dark = nd.gaussian_filter(light(), 2) < 78
    woods = nd.binary_dilation(nd.binary_opening(dark, iterations=4), iterations=4)
    # The brick terraces, walks and car courts of the clubhouse are just as tan.
    tan[(1795 - 50) * 2:(2060 - 50) * 2, (1735 - 1450) * 2:(1905 - 1450) * 2] = 0
    return tan[::2, ::2], woods[::2, ::2]


def noise(s, seed): n = nd.gaussian_filter(np.random.default_rng(seed).standard_normal(SHAPE), s); return n / n.std()


def near_far(m): return nd.distance_transform_edt(~m)


def plant(turf_, built, hard, edge):
    """Height of the native grass in metres on BOX's cells, 0 where mown. It is knee high over the tan ground, and stands tall and russet
    on the shoulders and islands of the bunkers, which is the mark of the course."""
    def near(m, d): return near_far(m) <= d
    tan, woods = native(); s = [q for q in sand()]; pits = burn(s, 1); far = nd.distance_transform_edt(~pits); inside = burn([to_photo(edge)], 1)
    knee = np.clip(.40 + .10 * noise(8, 18) + .07 * noise(2.2, 19), .22, .66) * nd.gaussian_filter(np.clip(tan * 1.8 - .16, 0, 1), .8)
    # Bluestem: thick within some four metres of sand where the photograph shows dry grass, everywhere on the islands.
    closed = nd.binary_closing(np.pad(pits, 12), nd.generate_binary_structure(2, 1), iterations=7)[12:-12, 12:-12] & ~pits & ~near(turf_, 3)
    ringed = burn([shapely.Polygon(q.exterior) for q in s], 1) & ~pits
    # Most lips carry it in clumps even where the photograph, taken early in the season, still shows them green.
    lip = np.clip(1.25 - far / 5.5, 0, 1) * np.where(noise(3, 20) > .55 - 1.6 * tan, 1, 0) * np.clip(near_far(turf_) / 5 - .7, 0, 1); tall = np.where(ringed | closed, .95, lip * .92)
    grass = np.maximum(knee, tall * (1 + .10 * noise(2, 21)))
    mown = near(turf_, 2.2) | near(built, 6) | near(hard, .8) | pits | (woods & ~ringed) | ~inside
    return nd.gaussian_filter(np.where(mown, 0, grass), .55).astype(np.float32), []


to_photo = None  # set by the course file: its frame to x and y
