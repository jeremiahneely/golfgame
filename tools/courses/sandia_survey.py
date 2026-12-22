"""Ground, turf and trees for Sandia Golf Club from the 2010 Albuquerque lidar.

The USGS 1 m elevation model is blank over the Pueblo of Sandia, so the ground is gridded here from the public
point cloud NM_Albuquerque_2010 (about 1.6 ground points a square metre, flown after the course opened in 2005).
Trees and shrubs have grown and been planted since, so they come from the 2023 aerial photograph instead.

Everything works on 1 m cells over BOX, UTM 13N, rows running north to south.
"""
import io, json, os, subprocess, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import laspy, numpy as np
from PIL import Image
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

# ---------------------------------------------------------------- the ground, put right where the scan is not enough
def _grid(): return np.meshgrid(np.arange(W, E) + .5, N - np.arange(0, N - S) - .5)

def _along(x, y, a, b):
    """How far each spot lies along and to the right of the line a-b."""
    d = np.array(b, float) - a; l = np.hypot(*d); d /= l
    return (x - a[0]) * d[0] + (y - a[1]) * d[1], (x - a[0]) * d[1] - (y - a[1]) * d[0], l

def ground(crossings, bank):
    """Bare ground with the space under each road opened up, and the newer road's bank added.

    `crossings` are (cart path from one mouth to the other, half the width to clear): between the mouths the ground runs
    straight from one to the other, whatever its shape across. `bank` is dict(line, top, half): a bank raised to `top`
    along `line`, flat for `half` either side, then falling one in two.
    """
    D = bare_ground().copy(); x, y = _grid()
    grass = nd.gaussian_filter(lawn().astype(np.float32), 1) > .5
    D = np.where(grass, nd.gaussian_filter(D, 1.4), D)  # evens out a few centimetres of scanner noise on mown ground
    line, top = bank['line'], bank['top']
    for i in range(1, len(line)):
        t, off, l = _along(x, y, line[i - 1], line[i]); k = np.clip(t / l, 0, 1); h = top[i - 1] + (top[i] - top[i - 1]) * k
        away = np.hypot(off, np.where(t < 0, t, np.where(t > l, t - l, 0)))
        D = np.maximum(D, np.where(away < 60, h - np.maximum(0, away - bank['half']) / 2, -1e9))
    for (a, b), half in crossings:
        t, off, l = _along(x, y, a, b); d = (np.array(b, float) - a) / l
        def at(s): return nd.map_coordinates(D0, [N - (a[1] + d[1] * s - d[0] * off) - .5, a[0] + d[0] * s + d[1] * off - W - .5], order=1, mode='nearest')
        D0 = nd.gaussian_filter(bare_ground(), .8); inside = (t > 0) & (t < l) & (np.abs(off) < half)
        if half < 5: off = off * np.clip(1 - np.minimum(t, l - t) / 4, 0, 1)  # a tunnel's floor is flat from side to side
        D = np.where(inside, at(-.5) + (at(l + .5) - at(-.5)) * np.clip(t / l, 0, 1), D)
    return D.astype(np.float32)

# ---------------------------------------------------------------- what grows
def _photo():
    """Half a metre to the pixel over the box."""
    out = CACHE / 'photo.png'
    if not out.exists():
        tool = Path(__file__).resolve().parent.parent / 'fetch_aerial.py'
        subprocess.run([sys.executable, '-I', str(tool), 'NM_Alameda_20230714', '26913', *map(str, BOX), str(out)], check=True)
    return np.asarray(Image.open(out).convert('RGB')).astype(np.float32)

def _green(a, least):
    """Lawns of at least `least` square metres, on the photograph's pixels."""
    s = nd.uniform_filter(a, (3, 3, 1)); m = (s[..., 1] - s[..., 0] > 6) & (s[..., 1] - s[..., 2] > -5) & (s[..., 1] < 130)
    m = nd.binary_closing(nd.binary_opening(m, iterations=3), iterations=3); labels, _ = nd.label(m)
    return (np.bincount(labels.ravel()) >= least * 4)[labels] & m

def lawn():
    """Watered grass on 1 m cells."""
    return _cached('lawn', lambda: _green(_photo(), 60)[::2, ::2])

def plants():
    """Trees and shrubs seen in the photograph as dark spots: easting, northing, crown radius, brightness (0 to 255)."""
    RING = np.rint(np.hypot(*np.mgrid[-14:15, -14:15])).astype(int).clip(0, 14).ravel()
    def make():
        a = _photo(); s = nd.gaussian_filter(a, (1, 1, 0)); light = s @ np.array([.3, .59, .11], np.float32)
        grass = nd.binary_dilation(_green(a, 200), iterations=6); around = nd.uniform_filter(light, 41)
        dark = np.clip(around - light, 0, None); tint = s[..., 1] - s[..., 0]; grey = (np.abs(s[..., 2] - s[..., 0]) < 14) & (tint < 3)
        spot = (light < 88) & (tint > -9) & (dark > 18) & ~grass & ~grey | grass & (light < 50) & (dark > 10)
        peak = (nd.maximum_filter(dark * spot, 9) == dark) & spot; out = []
        for r, c in zip(*np.nonzero(peak)):
            if min(r, c) < 14 or r > a.shape[0] - 15 or c > a.shape[1] - 15: continue
            # The crown ends where the shade averages half its deepest, a ring at a time.
            ring = np.bincount(RING, dark[r - 14:r + 15, c - 14:c + 15].ravel(), 15) / np.bincount(RING, minlength=15); size = int(np.argmax(ring < .5 * dark[r, c]))
            out.append((W + c / 2 + .25, N - r / 2 - .25, min(5.5, .5 * size), light[r, c]))
        return np.array(out)
    return _cached('plants', make)
