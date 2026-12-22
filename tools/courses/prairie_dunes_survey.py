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
