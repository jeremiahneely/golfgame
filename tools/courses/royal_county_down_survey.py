"""The ground, gorse, heather and shore of Royal County Down, from Northern Ireland's open surveys.

Two surveys, both under the Open Government Licence v3:
- the NI 3D Coastal Survey, flown in the dry July of 2021 for DAERA: bare ground at half a metre, and photographs in plain
  colour and in colour-infrared, all served as tiles;
- the 2010 river-basin lidar of Newcastle (OSNI), whose points give the height of trees and roofs and whose 1 m ground fills
  the 2021 survey's gaps, at the clubhouse car park and beyond the old railway.

Heights are metres above the Belfast datum. The sea bed is invented. Everything works on 1 m cells over BOX in the Irish Grid
(EPSG:29902), rows running north to south.
"""
import io, math, os, sys, urllib.error, urllib.request, zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as nd

TILES = 'https://tiles-eu1.arcgis.com/kswen6BYexuc1SUk/arcgis/rest/services/'
GROUND, COLOUR, INFRARED = 'Full_NI_Elevation/ImageServer', 'Lot1_Ortho_NI/MapServer', 'Topographic_LiDAR_4_Band_Orthophotgraphy/MapServer'
LIDAR = 'https://opendatani.blob.core.windows.net/lpslidar/Newcastle_15_03_2010.zip'
BOX = W, S, E, N = 337700, 331450, 339400, 333450
SHAPE = (N - S, E - W)
X0, Y0 = 338600.0, 332500.0  # the frame's zero; north is straight ahead
SEA = -.6  # below mean sea level: the tide is out and the sands show
CACHE = Path(os.environ.get('COURSE_CACHE', '/tmp/course-cache')) / 'royal-county-down'; CACHE.mkdir(parents=True, exist_ok=True)
HEATHER = Path(__file__).resolve().parents[2] / 'src/courses/planting/royal-county-down.json'

def frame(e, n): return e - X0, Y0 - n
def utm(x, z): return x + X0, Y0 - z
def grid(a):
    """Longitude and latitude, as rows, on the Irish Grid."""
    from pyproj import Transformer
    return np.c_[Transformer.from_crs(4326, 29902, always_xy=True).transform(a[:, 0], a[:, 1])]
def spread(m, d): return nd.distance_transform_edt(~m) <= d
def noise(size, seed): v = nd.gaussian_filter(np.random.default_rng(seed).normal(size=SHAPE).astype(np.float32), size); return v / v.std()


def fetch(url):
    for turn in range(4):
        try: return urllib.request.urlopen(url, timeout=90).read()
        except urllib.error.HTTPError as x:
            if x.code == 404: return None
            last = x
        except OSError as x: last = x
    raise last


def tiles(service):
    """One of the coastal survey's layers on BOX's cells. The service has Web Mercator tiles; level 18 is a third of a metre here."""
    f = CACHE / f'{service.split("/")[0]}.npy'
    if f.exists(): return np.load(f)
    from pyproj import Transformer
    half = 20037508.342787; res = 2 * half / 256 / 2 ** 18; span = res * 256; high = 'Elevation' in service
    at = Transformer.from_crs(29902, 3857, always_xy=True); x, y = at.transform([W, W, E, E], [S, N, S, N])
    c0, c1 = int((min(x) + half) / span), int((max(x) + half) / span); r0, r1 = int((half - max(y)) / span), int((half - min(y)) / span)
    def one(rc):
        b = fetch(f'{TILES}{service}/tile/18/{rc[0]}/{rc[1]}')
        if b is None: return rc, None
        if not high: return rc, np.asarray(Image.open(io.BytesIO(b)).convert('RGB'), np.float32)
        import lerc
        _, a, m = lerc.decode(b)[:3]; a = np.array(a, np.float32)[:256, :256]
        if m is not None: a[~np.asarray(m, bool)[:256, :256]] = np.nan
        return rc, a[..., None]
    sheet = np.full(((r1 - r0 + 1) * 256, (c1 - c0 + 1) * 256, 1 if high else 3), np.nan if high else 0, np.float32)
    with ThreadPoolExecutor(24) as ex:
        for (r, c), a in ex.map(one, [(r, c) for r in range(r0, r1 + 1) for c in range(c0, c1 + 1)]):
            if a is not None: sheet[(r - r0) * 256:(r - r0 + 1) * 256, (c - c0) * 256:(c - c0 + 1) * 256] = a
    if not high: sheet = nd.uniform_filter(sheet, (3, 3, 1))
    gx, gy = np.meshgrid(np.arange(W, E) + .5, N - np.arange(N - S) - .5); mx, my = at.transform(gx, gy)
    spot = [(half - r0 * span - my) / res - .5, (mx - c0 * span + half) / res - .5]
    out = np.stack([nd.map_coordinates(sheet[..., k], spot, order=1, mode='nearest') for k in range(sheet.shape[2])], -1).squeeze().astype(np.float32)
    np.save(f, out); return out


def lidar():
    """The 2010 survey: its ground on BOX's cells, and its points."""
    f, g = CACHE / 'points.npy', CACHE / 'ground2010.npy'
    if not f.exists():
        out = np.full(SHAPE, np.nan, np.float32); clouds = []
        sheet = CACHE / 'newcastle-2010.zip'  # 560 MB, needed only once
        if not sheet.exists(): urllib.request.urlretrieve(LIDAR, sheet.with_suffix('.part')); sheet.with_suffix('.part').replace(sheet)
        with zipfile.ZipFile(sheet) as z:
            for name in z.namelist():
                low = name.lower()
                if low.endswith('.asc'):
                    text = z.read(name).decode('latin-1').split('\n', 6); h = {k.lower(): float(v) for k, v in (l.split()[:2] for l in text[:6])}
                    a = np.array(text[6].split(), np.float32).reshape(int(h['nrows']), int(h['ncols'])); a[a == h['nodata_value']] = np.nan
                    # Some headers give the corner of the first cell and some its middle; middles sit on whole metres.
                    x0 = round(h['xllcenter'] - .5 if 'xllcenter' in h else h['xllcorner'] + .5); y0 = round(h['yllcenter'] - .5 if 'yllcenter' in h else h['yllcorner'] + .5)
                    r, c = np.nonzero(np.isfinite(a)); i, j = N - (y0 + a.shape[0] - r) + 1, x0 + c - W; m = (i >= 0) & (i < SHAPE[0]) & (j >= 0) & (j < SHAPE[1]); out[i[m], j[m]] = a[r[m], c[m]]
                elif low.endswith('_raw.xyz'):
                    import pyarrow.csv as csv
                    t = csv.read_csv(io.BytesIO(z.read(name)), read_options=csv.ReadOptions(column_names=['x', 'y', 'z']), parse_options=csv.ParseOptions(delimiter=' '))
                    p = np.c_[tuple(np.asarray(t[k], np.float64) for k in 'xyz')]; clouds.append(p[(p[:, 0] > W) & (p[:, 0] < E) & (p[:, 1] > S) & (p[:, 1] < N)])
        np.save(g, out); np.save(f, np.concatenate(clouds))
    return np.load(g), np.load(f, mmap_mode='r')


def cloud(w, s, e, n, roofs):
    """What stood on the ground in 2010. The points have no classes, so those on a mapped house are called roof here."""
    p = lidar()[1]; p = np.array(p[(p[:, 0] > w) & (p[:, 0] < e) & (p[:, 1] > s) & (p[:, 1] < n)]); on = roofs(p[:, 0], p[:, 1])
    return np.c_[p, np.where(on, 6, 1)]


_ready = {}
def grids():
    """Ground with a sea bed, where the sea is, the height of what stood on the ground, and what the photographs show growing."""
    if _ready: return _ready
    new = tiles(GROUND); old, p = lidar(); rgb, cir = tiles(COLOUR), tiles(INFRARED); seen = rgb.sum(-1) > 12
    i, j = (N - p[:, 1]).astype(int).clip(0, SHAPE[0] - 1), (p[:, 0] - W).astype(int).clip(0, SHAPE[1] - 1)
    top = np.full(SHAPE, -99, np.float32); np.maximum.at(top, (i, j), p[:, 2].astype(np.float32)); up = np.where((top > -90) & np.isfinite(old), top - old, 0).clip(0, 40)
    # The newer ground still holds the foot of a wall or a hedge here and there, where the older one is clean.
    g = np.where(np.isnan(new) | (new > old + .5) & (nd.maximum_filter(up, 5) > 2), old, new); hole = np.isnan(g)
    smooth = lambda a, s: nd.gaussian_filter(a, (s, s, 0)); a, b = smooth(rgb, 1.2), smooth(cir, 1.2)
    light = a.sum(-1) + 1; leaf = (b[..., 0] - b[..., 1]) / (b[..., 0] + b[..., 1] + 1); green = (a[..., 1] - a[..., 0]) / light
    # Gorse is dark and very much alive; heather is brown and dark; everything else that grows is grass.
    bush = seen & (light < 250) & (green > .022) & (leaf > .4); gorse = nd.binary_opening(bush | seen & (light < 95) & nd.binary_dilation(bush, iterations=3)); gorse = nd.binary_closing(gorse)
    lab, _ = nd.label(gorse); gorse &= np.bincount(lab.ravel())[lab] > 14
    heather = nd.binary_opening(seen & ~gorse & (light < 285) & (green < .018) & (leaf > .15) & (leaf < .55))
    pale = seen & (light > 500) & (leaf < .14); worn = seen & (light > 335) & (leaf < .2)
    # Under a thicket the survey guesses, and leaves lumps the size of a bush.
    calm = nd.gaussian_filter(np.where(hole, 0, g), 2.2) / np.maximum(nd.gaussian_filter((~hole).astype(np.float32), 2.2), 1e-3); deep = nd.gaussian_filter(gorse.astype(np.float32), 1.2)
    g = np.where(hole, g, g * (1 - deep) + calm * deep)
    ee, nn = np.meshgrid(np.arange(W, E) + .5, N - np.arange(N - S) - .5)
    # Seaward of a line down the beach: positive metres out from the retaining wall that runs the length of the links.
    offshore = ((ee - 338204) * .711 - (nn - 331775) * .703)
    low = (np.isnan(g) | (g < SEA)) & (offshore > 40); lab, _ = nd.label(nd.binary_opening(low, iterations=3)); size = np.bincount(lab.ravel()); size[0] = 0
    wet = nd.gaussian_filter((lab == size.argmax()).astype(np.float32), 8) > .5
    out, inland = nd.distance_transform_edt(wet), nd.distance_transform_edt(~wet)
    bed = SEA - .02 - .014 * out + .35 * np.exp(-((out - 70 - 14 * noise(45, 1)) / 22) ** 2) + .8 * np.exp(-((out - 170) / 34) ** 2) * (out > 60)
    near = nd.distance_transform_edt(np.isnan(g), return_distances=False, return_indices=True); full = g[tuple(near)]
    shore = np.maximum(full, SEA + .02 + .003 * np.minimum(inland, 80))
    ground = np.where(wet, np.minimum(bed, SEA - .03), np.where(offshore > 0, shore, full)).astype(np.float32)
    _ready.update(ground=ground, wet=wet, up=up, inland=inland, offshore=offshore, gorse=gorse & (offshore < 6), heather=heather & (offshore < 0), pale=pale, worn=worn, light=light, leaf=leaf, seen=seen)
    return _ready


def dem(w, s, e, n): return grids()['ground'][int(N - n):int(N - s), int(w - W):int(e - W)]


def around(e, n):
    """Ground beyond the detailed part, or nan past the edge of the survey."""
    v = nd.map_coordinates(grids()['ground'], [N - n - .5, e - W - .5], order=1, mode='nearest')
    return np.where((e > W + 5) & (e < E - 5) & (n > S + 5) & (n < N - 5), v, np.nan)


def outlines(mask, slack, least):
    """A mask on the survey's cells as polygons on the grid, without holes."""
    import shapely
    from rasterio.features import shapes
    from rasterio.transform import from_origin
    out = []
    for s, _ in shapes(mask.astype(np.uint8), mask=mask, transform=from_origin(W, N, 1, 1)):
        p = shapely.Polygon(shapely.geometry.shape(s).exterior).buffer(1).buffer(-1).simplify(slack)
        out += [q for q in getattr(p, 'geoms', [p]) if q.geom_type == 'Polygon' and q.area > least]
    return out


def onto(polygons):
    from rasterio.features import rasterize
    from rasterio.transform import from_origin
    polygons = [p for p in polygons if not p.is_empty]
    return rasterize(polygons, SHAPE, transform=from_origin(W, N, 1, 1), all_touched=True).astype(bool) if polygons else np.zeros(SHAPE, bool)


def sea(): return outlines(grids()['wet'], .8, 400)


GORSE, MARRAM = 1.15, .8  # how deep a ball or a leg sinks in them
def plant(turf, built, hard, edge, bunkers, greens):
    """Depth of the long grass on BOX's cells, and the gorse as x, z and radius in the frame. Notes where the heather is for the game to plant."""
    import base64, json, shapely
    a = grids(); g = a['ground']; near = onto([shapely.transform(edge, lambda v: np.c_[utm(v[:, 0], v[:, 1])])]); clear = nd.distance_transform_edt(~turf); house = spread(built, 3)
    sand = onto(bunkers); lip = nd.distance_transform_edt(~sand); land = a['offshore'] < 4
    bush = a['gorse'] & land & ~house & ~spread(hard, 1) & (clear > 2) & (lip > 2.5); wood = nd.uniform_filter((a['up'] > 5).astype(np.float32), 7) > .25
    # Everybody walks round the greens, so gorse is cut back a little further there and the grass stays down.
    x, z = frame(W, N); rows, cols = np.mgrid[:SHAPE[0], :SHAPE[1]]; by = np.min([np.hypot(cols - (gx - x), rows - (gz - z)) for gx, gz in greens], axis=0); bush &= (by > 45) | (clear > 7)
    drift = noise(7, 3); fine = noise(2.5, 9); hump = np.clip((g - nd.gaussian_filter(g, 9)) / .7, -.6, 1.6)
    fescue = np.clip(.27 + .13 * hump + .08 * drift + .05 * fine, .13, .55) * np.clip((clear - 2) / 4, 0, 1); fescue[fescue < .12] = 0
    marram = MARRAM * np.clip(.6 + .2 * hump + .25 * drift, .25, 1) * np.clip((clear - 1.5) / 3, 0, 1)
    # Marram holds the crests of the high dunes and the bank above the beach; tawny fescue has the rest.
    crest = nd.gaussian_filter(np.clip((g - nd.gaussian_filter(g, 22)) / 2.2, 0, 1), 3); shore = np.clip((a['offshore'] + 34) / 20, 0, 1)
    share = np.clip(np.maximum(crest * 1.1 - .25, shore), 0, 1); depth = fescue * (1 - share) + np.maximum(marram, fescue) * share
    heather = a['heather'] & land & ~house & ~spread(hard, 1) & (clear > 1.6) & (lip > .8) & ~bush & ~wood
    heather |= (lip > .9) & (lip < 3.2) & (clear > 2.2) & (noise(3, 21) > .25) & land & ~house & ~bush  # it hangs over the bunkers too
    depth = np.where(heather, np.clip(depth * .7, .2, .36), depth)
    # The trodden ways between the holes show pale in the dry summer's photograph.
    depth[a['worn'] & (clear > 1) & ~heather] *= .22
    depth = np.minimum(depth, .18 + 2 * np.clip((by - 38) / 14, 0, 1))
    # The bunkers' famous beards: marram and fescue hanging over every lip that is not mown.
    beard = (lip > 0) & (lip < 2.8) & (clear > .7); depth = np.where(beard, np.maximum(depth, .74 + .14 * fine.clip(-1.2, 1.2)), depth); depth[sand] = 0
    depth[bush & ~wood] = GORSE; depth[house | hard | a['wet'] | ~land] = 0
    rng = np.random.default_rng(3); far = nd.distance_transform_edt(~near)
    tall = np.where(bush & ~wood, np.clip(nd.maximum_filter(np.where(a['up'] < 4, a['up'], 0), 3), 1.15, 2.6), 0) * (.8 + .2 * np.clip(noise(3, 5), -1, 1))
    # Deep inside a thicket only its top is ever seen, so bushes stand further apart there.
    taken = np.zeros(SHAPE, bool); spots = []; deep = nd.distance_transform_edt(tall > 0)
    for k in np.argsort(-tall, axis=None)[:int((tall > 0).sum())]:
        r, c = divmod(int(k), SHAPE[1])
        if taken[r, c] or far[r, c] > 4: continue
        wide = max(.8, float(tall[r, c]) * .74); q = int(np.ceil(wide * (1.8 if deep[r, c] < 5 else 2.9))); wide *= 1 if deep[r, c] < 5 else 1.5; taken[max(0, r - q):r + q + 1, max(0, c - q):c + q + 1] = True
        x, z = frame(W + c + .5 + rng.uniform(-.5, .5), N - r - .5 + rng.uniform(-.5, .5)); spots.append((round(x, 1), round(z, 1), round(wide, 2)))
    # Heather as runs of cells two metres wide, off then on by turns, for src/courses/royal-county-down.ts.
    m = (heather & (far < 30)).astype(np.float32).reshape(SHAPE[0] // 2, 2, SHAPE[1] // 2, 2).mean((1, 3)) >= .5; flat = np.r_[False, m.ravel(), False]; edges = np.flatnonzero(flat[1:] != flat[:-1]); runs = []
    for n_ in np.diff(np.r_[0, edges]):
        while n_ > 254: runs.append(255); n_ -= 255
        runs.append(int(n_))
    x, z = frame(W, N); HEATHER.write_text(json.dumps(dict(x=x, z=z, cell=2, nx=m.shape[1], nz=m.shape[0], runs=base64.b64encode(bytes(runs)).decode()), separators=(',', ':')) + '\n')
    print('gorse', len(spots), 'heather', int(m.sum() * 4), 'm2'); return nd.gaussian_filter(depth, .6).astype(np.float32), spots
