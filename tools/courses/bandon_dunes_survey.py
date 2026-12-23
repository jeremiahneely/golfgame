"""The ground, gorse and shore of Bandon Dunes, from Oregon's 2008 lidar of its south coast.

The USGS elevation model stops short of this coast, so the ground is gridded here from the survey's own points: the state's
geology department flew it in 2008, nine years after the course opened, and NOAA hosts it. It ends near the water's edge, so
the sea bed and the last of the wet sand are invented. Heights are metres above NAVD 88.

Everything works on 1 m cells over BOX, UTM zone 10N, rows running north to south.
"""
import io, json, os, subprocess, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import laspy, numpy as np
from PIL import Image
from scipy import ndimage as nd

EPT = 'https://noaa-nos-coastal-lidar-pds.s3.amazonaws.com/entwine/geoid18/519/'
BOX = W, S, E, N = 385850, 4782050, 387850, 4783700
SHAPE = (N - S, E - W)
SEA = 1.2  # near half tide, a little above mean sea level
CACHE = Path(os.environ.get('COURSE_CACHE', '/tmp/course-cache')) / 'bandon-dunes'; CACHE.mkdir(parents=True, exist_ok=True)


def points():
    """Easting, northing, height, class and strength of every return in the box."""
    f = CACHE / 'points.npy'
    if f.exists(): return np.load(f, mmap_mode='r')
    def fetch(u):
        for _ in range(4):
            try: return urllib.request.urlopen(u, timeout=90).read()
            except OSError as e: last = e
        raise last
    b = json.loads(fetch(EPT + 'ept.json'))['bounds']; tree = {}; keys = []; stack = ['0-0-0-0']
    def load(k): tree.update({a: c for a, c in json.loads(fetch(f'{EPT}ept-hierarchy/{k}.json')).items() if a not in tree or c != -1})
    load('0-0-0-0')
    while stack:
        k = stack.pop()
        if k not in tree: continue
        d, x, y, z = map(int, k.split('-')); s = (b[3] - b[0]) / 2 ** d
        if b[0] + x * s > E or b[0] + (x + 1) * s < W or b[1] + y * s > N or b[1] + (y + 1) * s < S: continue
        if tree[k] == -1: load(k)
        if tree.get(k, 0) > 0: keys.append(k)
        stack += [f'{d+1}-{2*x+i}-{2*y+j}-{2*z+l}' for i in (0, 1) for j in (0, 1) for l in (0, 1)]
    def read(k):
        p = laspy.read(io.BytesIO(fetch(f'{EPT}ept-data/{k}.laz'))); x, y = np.array(p.x), np.array(p.y); m = (x > W) & (x < E) & (y > S) & (y < N)
        return np.c_[x[m], y[m], np.array(p.z)[m], np.array(p.classification)[m], np.array(p.intensity)[m]]
    with ThreadPoolExecutor(12) as ex: P = np.concatenate(list(ex.map(read, keys)))
    np.save(f, P); return P


def cloud(w, s, e, n, roofs):
    P = points(); m = (P[:, 0] > w) & (P[:, 0] < e) & (P[:, 1] > s) & (P[:, 1] < n); return np.array(P[m, :4])


def survey():
    """Bare ground at 1 m, nan where the survey has none within reach, such as out on the water."""
    f = CACHE / 'survey.npy'
    if not f.exists():
        P = points(); P = np.array(P[P[:, 3] == 2]); i, j = (N - P[:, 1]).astype(int).clip(0, SHAPE[0] - 1), (P[:, 0] - W).astype(int).clip(0, SHAPE[1] - 1); at = i * SHAPE[1] + j
        many = np.bincount(at, minlength=SHAPE[0] * SHAPE[1]).reshape(SHAPE).astype(np.float32); high = np.bincount(at, P[:, 2], SHAPE[0] * SHAPE[1]).reshape(SHAPE).astype(np.float32)
        out = np.full(SHAPE, np.nan, np.float32)
        # Each cell takes the finest average that has a few points in it; gorse and pines leave gaps of several metres.
        for reach in (.45, .8, 1.4, 2.5, 5, 10):
            weight = nd.gaussian_filter(many, reach); full = np.isnan(out) & (weight * 2 * np.pi * reach ** 2 > 1.2)
            out[full] = nd.gaussian_filter(high, reach)[full] / weight[full]
        np.save(f, out)
    return np.load(f)


def spread(m, d): return nd.distance_transform_edt(~m) <= d
def noise(size, seed): v = nd.gaussian_filter(np.random.default_rng(seed).normal(size=SHAPE).astype(np.float32), size); return v / v.std()


_ready = {}
def grids():
    """Ground with a sea bed, where the sea is, what stood on the ground in 2008, and the aerial photograph of 2023."""
    if _ready: return _ready
    g = survey(); low = np.isnan(g) | (g < SEA); lab, _ = nd.label(nd.binary_opening(low, iterations=3)); size = np.bincount(lab.ravel()); size[0] = 0
    # The water's edge on an open beach is one smooth line, not every runnel the tide left.
    wet = nd.gaussian_filter((lab == size.argmax()).astype(np.float32), 6) > .5
    out = nd.distance_transform_edt(wet); inland = nd.distance_transform_edt(~wet)
    # A shelving bottom with two bars across it, where the swell stands up and breaks.
    bed = SEA - .02 - .016 * out + .45 * np.exp(-((out - 85 - 14 * noise(45, 1)) / 22) ** 2) + 1.0 * np.exp(-((out - 190) / 34) ** 2) * (out > 60)
    sand = np.maximum(np.nan_to_num(g, nan=SEA), SEA + .02 + .004 * np.minimum(inland, 60))
    ground = np.where(wet, np.minimum(bed, SEA - .03), np.where(inland < 90, sand, np.nan_to_num(g, nan=SEA))).astype(np.float32)
    f = CACHE / 'tops.npy'
    if not f.exists():
        P = points(); m = P[:, 3] != 2; i, j = (N - P[m, 1]).astype(int).clip(0, SHAPE[0] - 1), (P[m, 0] - W).astype(int).clip(0, SHAPE[1] - 1)
        top = np.zeros(SHAPE, np.float32); up = P[m, 2] - ground[i, j]; ok = up < 32; np.maximum.at(top, (i[ok], j[ok]), up[ok]); np.save(f, top)
    f2 = CACHE / 'photo1m.npy'
    if not f2.exists():
        tool = Path(__file__).resolve().parent.parent / 'fetch_aerial.py'; png = CACHE / 'photo.png'
        subprocess.run([sys.executable, '-I', str(tool), 'OR_Bullards_20240515', '26910', *map(str, BOX), str(png)], check=True)
        np.save(f2, np.asarray(Image.open(png).convert('RGB').resize(SHAPE[::-1], Image.BOX)))
    _ready.update(ground=ground, wet=wet, up=np.load(f), photo=np.load(f2), inland=inland)
    return _ready


def dem(w, s, e, n): return grids()['ground'][int(N - n):int(N - s), int(w - W):int(e - W)]


def around(e, n):
    """Ground beyond the detailed part, or nan past the edge of the survey."""
    v = nd.map_coordinates(grids()['ground'], [N - n - .5, e - W - .5], order=1, mode='nearest')
    return np.where((e > W) & (e < E) & (n > S) & (n < N), v, np.nan)


def cover():
    """Bare sand and dark brush, as the photograph shows them."""
    a = grids(); p = nd.gaussian_filter(a['photo'].astype(np.float32), (.8, .8, 0)); red, green, blue = p[..., 0], p[..., 1], p[..., 2]; light = p.sum(-1)
    pale = (light > 480) & (red - blue < 62) & (green - red < 4)
    dark = (light < 285) & (green > red - 4)
    return pale & ~a['wet'], dark & ~a['wet']


def outlines(mask, slack, least):
    """A mask on the survey's cells as polygons in UTM, without holes."""
    import shapely
    from rasterio.features import shapes
    from rasterio.transform import from_origin
    out = []
    for s, v in shapes(mask.astype(np.uint8), mask=mask, transform=from_origin(W, N, 1, 1)):
        p = shapely.Polygon(shapely.geometry.shape(s).exterior).buffer(1).buffer(-1).simplify(slack)
        out += [q for q in getattr(p, 'geoms', [p]) if q.geom_type == 'Polygon' and q.area > least]
    return out


def sea(): return outlines(grids()['wet'], .8, 400)


def onto(polygons):
    from rasterio.features import rasterize
    from rasterio.transform import from_origin
    polygons = [p for p in polygons if not p.is_empty]
    return rasterize(polygons, SHAPE, transform=from_origin(W, N, 1, 1), all_touched=True).astype(bool) if polygons else np.zeros(SHAPE, bool)


GORSE, MARRAM = 1.15, .72  # how deep a ball or a leg sinks in them
def plant(turf, built, hard, edge):
    """Depth of the long grass on BOX's cells, and the gorse as x, z and radius in the frame."""
    from bandon_dunes_shore import frame
    a = grids(); g = a['ground']; pale, dark = cover(); clear = nd.distance_transform_edt(~turf); house = spread(built, 3); sandy = spread(pale, 9)
    # Dark ground in the photograph is brush, or a crown that `species` plants; flat dark ground with nothing on it is water.
    ripple = np.sqrt(np.maximum(nd.uniform_filter(g * g, 9) - nd.uniform_filter(g, 9) ** 2, 0)); still = nd.binary_opening((ripple < .03) & dark, iterations=6)
    bush = nd.binary_opening(dark & ~spread(still, 9), iterations=1) & ~house & ~spread(hard, 1) & (clear > 2.5); wood = nd.uniform_filter((a['up'] > 5).astype(np.float32), 7) > .25
    drift = noise(7, 3); hump = np.clip((g - nd.gaussian_filter(g, 9)) / .7, -.6, 1.6)
    # Two grasses: pale marram on the dunes and about the sand, thin tawny fescue everywhere else that mowers leave.
    fescue = np.clip(.25 + .13 * hump + .07 * drift, .13, .5) * np.clip((clear - 2.5) / 5, 0, 1); fescue[fescue < .12] = 0
    marram = MARRAM * np.clip(.62 + .22 * hump + .25 * drift, .25, 1) * np.clip((clear - 1.5) / 3, 0, 1)
    depth = np.where(sandy | (a['inland'] < 175) & (g > 7), marram, fescue)
    bare = pale & (nd.uniform_filter(pale.astype(np.float32), 9) > .55); depth[bare] = 0
    depth[bush & ~wood] = GORSE; depth[house | hard | a['wet'] | still | (g < 5.5) & (a['inland'] < 170)] = 0
    rng = np.random.default_rng(3); near = shapely_mask(edge); far = nd.distance_transform_edt(~near)
    tall = np.where(bush & ~wood, np.clip(nd.maximum_filter(np.where(a['up'] < 4, a['up'], 0), 3), 1.1, 2.7), 0) * (.8 + .2 * np.clip(noise(3, 5), -1, 1))
    # Deep inside a thicket only its top is ever seen, so bushes stand further apart there.
    taken = np.zeros(SHAPE, bool); spots = []; deep = nd.distance_transform_edt(tall > 0)
    for k in np.argsort(-tall, axis=None)[:int((tall > 0).sum())]:
        r, c = divmod(int(k), SHAPE[1])
        if taken[r, c] or far[r, c] > 4: continue
        wide = max(.8, float(tall[r, c]) * .74); q = int(np.ceil(wide * (1.8 if deep[r, c] < 5 else 2.9))); wide *= 1 if deep[r, c] < 5 else 1.5; taken[max(0, r - q):r + q + 1, max(0, c - q):c + q + 1] = True
        x, z = frame(W + c + .5 + rng.uniform(-.5, .5), N - r - .5 + rng.uniform(-.5, .5)); spots.append((round(x, 1), round(z, 1), round(wide, 2)))
    print('gorse', len(spots)); return nd.gaussian_filter(depth, .7).astype(np.float32), spots


def shapely_mask(edge):
    import shapely
    from bandon_dunes_shore import utm
    return onto([shapely.transform(edge, lambda a: np.c_[utm(a[:, 0], a[:, 1])])])
