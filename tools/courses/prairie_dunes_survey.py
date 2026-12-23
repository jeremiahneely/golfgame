"""Where the tall prairie grass, the plum thickets and the trees stand at Prairie Dunes.

The lidar was flown on 30 April 2018, a few weeks after a prescribed burn. In the strength of its ground echo the burned
prairie is nearly black and the irrigated turf nearly white, so the edge between mown and unmown grass can be read to
about a metre. A USGS aerial photograph of 2022 shows where the grass is lush and where it is thin.

Everything works on 1 m cells over BOX, UTM 14N, rows running north to south.
"""
import io, json, os, subprocess, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import laspy, numpy as np
from PIL import Image
from pyproj import Transformer
from scipy import ndimage as nd

EPT = 'https://usgs-lidar-public.s3.amazonaws.com/KS_Statewide_B8A_2018/'
BOX = W, S, E, N = 600340, 4215990, 601880, 4217650
SHAPE = (N - S, E - W)
CACHE = Path(os.environ.get('COURSE_CACHE', '/tmp/course-cache')) / 'prairie-dunes'; CACHE.mkdir(parents=True, exist_ok=True)
MERC = Transformer.from_crs(26914, 3857, always_xy=True)
MOWN = 36000  # echo strength between unmown grass, burned or not, and watered turf

def _cached(name, make):
    f = CACHE / f'{name}.npy'
    if not f.exists(): np.save(f, make())
    return np.load(f)
def _get(url): return urllib.request.urlopen(url, timeout=90).read()

def points():
    """x, y, z, class, intensity for every return in the box."""
    def make():
        b = json.loads(_get(EPT + 'ept.json'))['bounds']; mx, my = MERC.transform([W, W, E, E], [S, N, S, N]); x0, x1, y0, y1 = min(mx), max(mx), min(my), max(my)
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
        return P[(P[:, 0] > W) & (P[:, 0] < E) & (P[:, 1] > S) & (P[:, 1] < N) & (P[:, 3] != 7)]
    return _cached('points', make)

def _sum(v, m, cell): return np.bincount(cell[m], v[m], SHAPE[0] * SHAPE[1]).reshape(SHAPE)
def _maps():
    """Ground height, echo strength of the ground, and the tallest return above it."""
    P = points(); cell = np.floor(N - P[:, 1]).astype(int) * SHAPE[1] + np.floor(P[:, 0] - W).astype(int); g = P[:, 3] == 2; one = np.ones(len(P))
    def smooth(v, s): n = nd.gaussian_filter(_sum(one, g, cell), s); return nd.gaussian_filter(_sum(v, g, cell), s) / np.maximum(n, 1e-4)
    base = P[:, 2].min(); fine, wide = smooth(P[:, 2] - base, .8), smooth(P[:, 2] - base, 6); known = nd.gaussian_filter(_sum(one, g, cell), .8) > .02
    ground = np.where(known, fine, wide); up = P[:, 2] - base - ground.ravel()[cell]; top = np.zeros(SHAPE[0] * SHAPE[1]); ok = up < 30
    np.maximum.at(top, cell[ok], up[ok]); return np.stack([ground, smooth(P[:, 4], 1), top.reshape(SHAPE)]).astype(np.float32)
def maps(): return _cached('maps', _maps)

def photo():
    """The aerial photograph, one pixel a metre."""
    def make():
        out = CACHE / 'photo.png'; tool = Path(__file__).resolve().parent.parent / 'fetch_aerial.py'
        subprocess.run([sys.executable, '-I', str(tool), 'KS_Hutchinson_SE_20220329', '26914', *map(str, BOX), str(out)], check=True)
        return np.asarray(Image.open(out).convert('RGB').resize(SHAPE[::-1], Image.BOX))
    return _cached('photo1m', make)

def spread(m, d): return nd.distance_transform_edt(~m) <= d

def grass(turf, built, hard):
    """Height of the prairie grass in metres, 0 where the ground is mown, bare or built on.

    `turf` is the mapped greens, fairways and tees, `built` the buildings and `hard` the roads and car parks, each on the cells of BOX.
    """
    ground, echo, top = maps(); a = photo().astype(np.float32); shade = a.sum(-1)
    lawn = nd.binary_opening(echo > MOWN) | turf; labels, _ = nd.label(lawn); lawn &= np.isin(labels, np.unique(labels[turf]))  # only what joins onto the course
    lawn = nd.binary_opening(nd.binary_closing(lawn, iterations=2), iterations=2) | spread(turf, 2.6) | spread(built, 11) | spread(hard, 1.6)
    # Lush where the photograph is green and dark, thin and short where it is pale, and shorter on the crests of the dunes.
    tint = nd.gaussian_filter((a[..., 1] - a[..., 0]) / (shade + 1), 3); lush = np.clip((tint - .005) / .055, 0, 1); pale = np.clip((nd.gaussian_filter(shade, 2) - 330) / 160, 0, 1)
    crest = np.clip((ground - nd.gaussian_filter(ground, 14)) / 1.6, -1, 1)
    tall = .72 + .38 * lush - .3 * pale - .16 * crest
    tall = np.where(nd.gaussian_filter(np.minimum(top, 6), 2) > 2, np.minimum(tall, .45), tall)  # thinner in the shade of trees
    return nd.gaussian_filter(np.where(lawn, 0, tall), .7).astype(np.float32)

def thickets(tall):
    """Sand plum and sumac: easting, northing, radius. They stand waist to head high in the lidar, or dark in the photograph."""
    _, _, top = maps(); a = photo().astype(np.float32); light = nd.gaussian_filter(a.sum(-1), 1)
    low = (nd.maximum_filter(top, 5) < 3.2); stand = nd.gaussian_filter(((top > .55) & (top < 3)).astype(np.float32), 1.3)
    dark = np.clip((nd.uniform_filter(light, 31) - light - 26) / 40, 0, 1); bush = np.where(low & (tall > .3), np.maximum(stand * 1.3, dark), 0)
    m = nd.binary_opening(bush > .42); depth = nd.distance_transform_edt(m); out = []
    peak = (depth == nd.maximum_filter(depth, 3)) & (depth >= 1); order = np.argsort(-depth[peak], kind='stable'); rows, cols = np.nonzero(peak); taken = np.zeros(SHAPE, bool)
    for r, c in zip(rows[order], cols[order]):
        if taken[r, c]: continue
        size = float(min(2.2, depth[r, c] * .9 + .3)); out.append((W + c + .5, N - r - .5, size)); k = int(size * 1.2)
        taken[max(0, r - k):r + k + 1, max(0, c - k):c + k + 1] = True
    return out


# ---------------------------------------------------------------- where the mapped outlines really lie
# The map was traced from a photograph that sat up to 5 m off the ground, by a different amount in different places. The lidar shows
# where each feature is: greens and tees are level and their echo is bright, sand is dark, paths are pale in the photograph.
SHIFT = Path(__file__).with_name('prairie_dunes_shift.json')
REACH = np.arange(-8, 9)

def register():
    """Writes SHIFT: metres east and north to move the map by, on a 60 m grid over BOX. Needs the outlines fetch_course.py caches."""
    import shapely
    to = Transformer.from_crs(4326, 26914, always_xy=True); ground, echo, _ = maps(); echo = echo / 10000
    gy, gx = np.gradient(nd.gaussian_filter(ground, .7)); slope = np.hypot(gx, gy); light = nd.gaussian_filter(photo().astype(np.float32).sum(-1), .7) / 100
    # The photograph lies 3 m west and north of the lidar, as its bunkers show.
    light = nd.shift(light, (3, 3), order=1); pale = np.clip(light - nd.gaussian_filter(light, 5), -.8, .8)
    def parts(row, kind): g = shapely.from_wkb(row['geometry']); return [np.c_[to.transform(*np.array((p.exterior if kind == 'Polygon' else p).coords)[:, :2].T)] for p in getattr(g, 'geoms', [g]) if p.geom_type == kind]
    def look(f, q): return np.array([[nd.map_coordinates(f, [N - q[:, 1] - y - .5, q[:, 0] + x - W - .5], order=1, mode='nearest').mean() for x in REACH] for y in REACH])
    def inside(p): x0, y0, x1, y1 = p.bounds; X, Y = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1)); k = shapely.contains_xy(p, X, Y); return np.c_[X[k], Y[k]]
    def rim(p): e = p.buffer(3).exterior; return np.array([e.interpolate(t, normalized=True).coords[0] for t in np.arange(0, 1, 1 / 60)])
    seen = []  # where a feature is, and how well it fits at every shift
    for row in np.load(CACHE / 'land.npy', allow_pickle=True):
        if row is None or row['class'] not in ('green', 'tee', 'bunker'): continue
        for o in parts(row, 'Polygon'):
            p = shapely.Polygon(o)
            if not W + 10 < p.centroid.x < E - 10 or not S + 10 < p.centroid.y < N - 10: continue
            q, r = inside(p), rim(p); edge = look(echo, q) - look(echo, r)
            seen.append((p.centroid.coords[0], {'green': lambda: edge - 25 * look(slope, q), 'tee': lambda: .3 * edge - 40 * look(slope, q), 'bunker': lambda: .6 * (look(light, q) - look(light, r)) - edge}[row['class']]()))
    for row in np.load(CACHE / 'ways.npy', allow_pickle=True):
        if row is None or row['class'] not in ('path', 'footway', 'service', 'track'): continue
        for o in parts(row, 'LineString'):
            l = shapely.LineString(o)
            for at in np.arange(0, l.length - 20, 40):
                q = np.array([l.interpolate(t).coords[0] for t in np.arange(at, min(at + 40, l.length), 2)])
                if (q.min(0) > (W + 10, S + 10)).all() and (q.max(0) < (E - 10, N - 10)).all(): seen.append((tuple(q.mean(0)), 4 * look(pale, q)))
    at = np.array([p for p, _ in seen]); fit = np.stack([np.clip(f - np.median(f), -3, 3) for _, f in seen]); X, Y = np.meshgrid(REACH, REACH)
    def best(score): i = np.unravel_index(score.argmax(), score.shape); return float(REACH[i[1]]), float(REACH[i[0]])
    mid = best(fit.sum(0)); print(len(seen), 'features, moved together by', mid)
    es, ns = np.arange(W, E + 60, 60), np.arange(S, N + 60, 60); out = np.zeros((len(ns), len(es), 2))
    for i, n in enumerate(ns):
        for j, e in enumerate(es):
            # The features near a spot decide its shift. Far from any, the average holds.
            wide, close = (np.exp(-((at - (e, n)) ** 2).sum(1) / 2 / s ** 2) for s in (230, 75)); far = best((wide[:, None, None] * fit).sum(0) - .15 * ((X - mid[0]) ** 2 + (Y - mid[1]) ** 2))
            out[i, j] = best((close[:, None, None] * fit).sum(0) - .12 * ((X - far[0]) ** 2 + (Y - far[1]) ** 2))
    out = nd.gaussian_filter(out, (.8, .8, 0)) + (-1, 1)  # the elevation model lies a metre west and north of the lidar's own cells
    SHIFT.write_text(json.dumps(dict(west=W, south=S, cell=60, shift=out.round(1).tolist()))); return seen, out

_shift = None
def settle(e, n):
    """Moves mapped points onto the surveyed ground."""
    global _shift
    if _shift is None: d = json.loads(SHIFT.read_text()); _shift = np.array(d['shift']), d['west'], d['south'], d['cell']
    a, w, s, c = _shift; e, n = np.atleast_1d(e).astype(float), np.atleast_1d(n).astype(float); at = [(n - s) / c, (e - w) / c]
    return e + nd.map_coordinates(a[..., 0], at, order=1, mode='nearest'), n + nd.map_coordinates(a[..., 1], at, order=1, mode='nearest')

if __name__ == '__main__':
    register()
