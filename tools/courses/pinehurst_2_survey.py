"""What the air survey and the aerial photograph say about Pinehurst No. 2: its ground, its sand, its lawns and its pines.

`pinehurst-2.py` calls this; nothing here needs running by hand. Downloads are kept in the course cache.

The 2011 restoration turned some 35 acres of rough back to sand, wiregrass and pine straw, so the course has two mowing heights and no rough.
The map has the outline of what is mown. Everything the photograph does not show as lawn is sand, and under the pines it is straw.

Elevation: North Carolina's 2015 lidar, after the restoration, in the state's own grid and in US survey feet.
Photograph: USDA NAIP, 30 May 2022, 60 cm, in colour and near infrared.
Points are metres from UTM 17N (639000, 3894000).
"""
import io, os, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from functools import cache
from pathlib import Path

import numpy as np, rasterio, shapely
from PIL import Image
from pyproj import Transformer
from rasterio.features import shapes
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject
from scipy import ndimage as nd

E0, N0 = 639000, 3894000
X0, Y0 = 639950.0, 3895350.0  # the frame's zero; north is straight ahead
BOX = (370, 490, 1890, 2300)  # west, south, east, north of the ground this file looks at
FOOT = 1200 / 3937
DEM = '/vsicurl/https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/OPR/Projects/NC_2015Phase3_ContributedProcessing_D25/NC_2015Phase3CP_3_D25/NC_2015Phase3CP_3_D25.vrt'
NAIP = 'https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage?'
CACHE = Path(os.environ.get('COURSE_CACHE', '/tmp/course-cache')) / 'pinehurst-2'; CACHE.mkdir(parents=True, exist_ok=True)
UTM = Transformer.from_crs(4326, 26917, always_xy=True)


@cache
def turf(*kinds):
    """Outlines of the map, once `fetch_course.py` has fetched it, in metres from (E0, N0)."""
    f = CACHE / 'land.npy'; rows = [r for r in np.load(f, allow_pickle=True) if r is not None and r['class'] in kinds] if f.exists() else []
    return [shapely.transform(p, lambda a: np.c_[UTM.transform(a[:, 0], a[:, 1])] - (E0, N0)) for r in rows for g in [shapely.from_wkb(r['geometry'])] for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon']


def ground(W, S, E, N):
    """Heights in metres at every metre, rows from the north."""
    out = np.full((int(N - S), int(E - W)), np.nan, np.float32)
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR'), rasterio.open(DEM) as d:
        reproject(rasterio.band(d, 1), out, src_nodata=-999999, dst_nodata=np.nan, dst_transform=from_origin(W, N, 1, 1), dst_crs=26917, resampling=Resampling.average)
    out *= FOOT; gaps = np.isnan(out)
    return out[tuple(nd.distance_transform_edt(gaps, return_distances=False, return_indices=True))] if gaps.any() else out


@cache
def photo():
    """Red, green, blue and near infrared at half a metre over BOX, rows from the north."""
    f = CACHE / 'naip.npy'
    if f.exists(): return np.load(f)
    w, s, e, n = BOX; STEP = 760; out = np.zeros(((n - s) * 2, (e - w) * 2, 4), np.uint8)
    def get(job):
        a, b, bands = job; a1, b1 = min(a + STEP, e), min(b + STEP, n)
        q = dict(bbox=f'{a + E0},{b + N0},{a1 + E0},{b1 + N0}', bboxSR=26917, imageSR=26917, size=f'{(a1 - a) * 2},{(b1 - b) * 2}', format='png', f='image', interpolation='RSP_BilinearInterpolation', bandIds=bands)
        for attempt in range(4):
            try: return job, np.asarray(Image.open(io.BytesIO(urllib.request.urlopen(NAIP + urllib.parse.urlencode(q), timeout=100).read())).convert('RGB'))
            except OSError:
                if attempt == 3: raise
    with ThreadPoolExecutor(6) as ex:
        for (a, b, bands), im in ex.map(get, [(a, b, k) for a in range(w, e, STEP) for b in range(s, n, STEP) for k in ('0,1,2', '3,0,1')]):
            i, j = (n - min(b + STEP, n)) * 2, (a - w) * 2; at = np.s_[i:i + im.shape[0], j:j + im.shape[1]]
            if bands[0] == '0': out[at][..., :3] = im
            else: out[at][..., 3] = im[..., 0]
    np.save(f, out); return out


@cache
def kinds():
    """Where the photograph shows lawn, and where it shows trees or their shade."""
    a = photo().astype(np.float32); light = a[..., :3].mean(2); soft = nd.gaussian_filter(light, 1.2)
    green = nd.gaussian_filter(a[..., 1] - a[..., 0], 1.2) / (3 * soft + 1)
    mean = nd.uniform_filter(light, 9); rough = np.sqrt(np.maximum(0, nd.uniform_filter(light * light, 9) - mean * mean))
    tree = nd.binary_opening(nd.gaussian_filter(light, 1) < 112)
    lawn = nd.binary_closing(nd.binary_opening((green > .0115) & (soft > 112) & (soft < 192) & (rough < 9), iterations=3), iterations=5)
    label, _ = nd.label(lawn); big = np.bincount(label.ravel()) > 1400; big[0] = False
    return big[label], tree


def sample(mask, e, n):
    """A picture of BOX read at eastings and northings; what lies past its edge takes the value at the edge."""
    return nd.map_coordinates(mask, [(BOX[3] + N0 - n) * 2 - .5, (e - E0 - BOX[0]) * 2 - .5], order=1, mode='nearest')


def lawns(e, n): return sample(nd.gaussian_filter(kinds()[0].astype(np.float32), 1.5), e, n)


def outlines(mask, least, smooth=1.0):
    """A mask over BOX as outlines without holes in them, in metres from (E0, N0)."""
    at = from_origin(BOX[0], BOX[3], .5, .5); out = []
    for g, v in shapes(mask.astype(np.uint8), mask=mask, transform=at):
        p = shapely.Polygon(g['coordinates'][0]).simplify(smooth).buffer(0)
        out += [q for q in getattr(p, 'geoms', [p]) if q.area >= least]
    return out


def straw():
    """The floor of the pine woods: where trees stand close, with the gaps between their crowns."""
    lawn, tree = kinds(); wood = nd.binary_opening(nd.binary_closing(tree, iterations=7), iterations=9) & ~nd.binary_dilation(lawn, iterations=3)
    # Cut into squares, so that no outline has to go round a clearing.
    y, x = np.ogrid[:wood.shape[0], :wood.shape[1]]; out = []
    for k in range(2):
        for j in range(2): out += outlines(wood & ((y // 140) % 2 == k) & ((x // 140) % 2 == j), 150, 1.6)
    return out


def crowns():
    """Each tree the photograph shows, as (easting, northing, height, radius, broadleaf). Heights follow from the width of the crown, as this
    photograph has no third dimension."""
    a = photo().astype(np.float32); _, tree = kinds()
    light = a[..., :3].mean(2); ndvi = (a[..., 3] - a[..., 0]) / (a[..., 3] + a[..., 0] + 1)
    # Needles shine in the infrared, their shadows less so, and grass is left out by the mask of trees.
    alive = nd.binary_opening((nd.gaussian_filter(light, .8) < 122) & (ndvi > .12)); w = nd.gaussian_filter(alive.astype(np.float32), 1.7); lit = nd.gaussian_filter(a[..., 3] * alive, 1.7)
    level = nd.uniform_filter(a[..., 3] * alive, 61) / np.maximum(nd.uniform_filter(alive.astype(np.float32), 61), .02)
    top = (lit == nd.maximum_filter(lit, size=9)) & alive & (w > .55) & (lit > .74 * level)
    label, count = nd.label(top); ids = np.arange(1, count + 1); at = np.array(nd.center_of_mass(top, label, ids))
    far, (iy, ix) = nd.distance_transform_edt(~top, return_indices=True); own = label[iy, ix] * (alive & (far < 9) & (a[..., 3] > .8 * level))
    area = np.bincount(own.ravel(), minlength=count + 1)[1:] * .25; r = np.sqrt(area / np.pi).clip(1.2, 5.5)
    g = nd.gaussian_filter(ndvi, 3)[tuple(at.astype(int).T)]; red = nd.gaussian_filter(a[..., 1] - a[..., 2], 3)[tuple(at.astype(int).T)]
    e, n = BOX[0] + (at[:, 1] + .5) / 2, BOX[3] - (at[:, 0] + .5) / 2
    return np.c_[e, n, 7 + 4.3 * r, r, (g > .5) & (red > 34)], area
