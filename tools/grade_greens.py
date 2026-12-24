#!/usr/bin/env python3
"""Corrects greens whose survey is older than the course: python tools/grade_greens.py <id>...

The Oregon mosaic is lidar from about 2008, flown before some Bandon courses were built. Where the
Army Corps' survey of September 2014 (NOAA Digital Coast 4906) reaches a green built by then, its
heights are used. A green no later survey reaches is left alone, however quirky, unless its slope averages
over STEEP: that is raw dune. It is laid to a plane with half its own relief, eased into the ground
round it. Steep greens a later survey confirms are real and stay. tools/fetch_course.py runs this
for a course whose COURSE has grade_greens=True.
"""
import base64, functools, io, json, sys, urllib.request
from pathlib import Path
import numpy as np
from scipy import ndimage as nd
from scipy.interpolate import LinearNDInterpolator
import shapely

ASSETS = Path(__file__).resolve().parent.parent / 'public/assets'
# The steepest green the 2014 survey found at Bandon averages 10.6%.
STEEP, TILT, KEEP, APRON = .11, .05, .5, 8.0
SURVEY = 'https://noaa-nos-coastal-lidar-pds.s3.amazonaws.com/entwine/geoid18/4906/'
# Courses open by 2014, and where x = z = 0 is in UTM 10N.
FRAMES = {'bandon-preserve': (386600, 4782800), 'old-macdonald': (387200, 4784500)}
# Banks on a range that a ball collector's route crosses, smoothed over: (x, z) in the frame.
SPOTS = {'bandon-preserve': [(984, -577)], 'pacific-dunes': [(656, 598)]}

def fetch(path):
    with urllib.request.urlopen(SURVEY + path, timeout=60) as r: return r.read()
@functools.lru_cache(None)
def tree(key): return json.loads(fetch(f'ept-hierarchy/{key}.json'))
@functools.lru_cache(None)
def root(): return json.loads(fetch('ept.json'))['bounds']
@functools.lru_cache(256)
def points(key):
    import laspy
    f = laspy.read(io.BytesIO(fetch(f'ept-data/{key}.laz'))); ground = np.asarray(f.classification) == 2
    return np.c_[f.x, f.y, f.z][ground]

def ground(w, s, e, n):
    """Ground returns of the 2014 survey in a box."""
    b, out, todo = root(), [], [(0, 0, 0, 0, tree('0-0-0-0'))]
    while todo:
        d, i, j, k, known = todo.pop(); key, side = f'{d}-{i}-{j}-{k}', (b[3] - b[0]) / 2 ** d
        if b[0] + i * side > e or b[0] + (i + 1) * side < w or b[1] + j * side > n or b[1] + (j + 1) * side < s or key not in known: continue
        if known[key] < 0: known = tree(key)
        if known[key] > 0:
            p = points(key); out.append(p[(p[:, 0] >= w) & (p[:, 0] <= e) & (p[:, 1] >= s) & (p[:, 1] <= n)])
        todo += [(d + 1, 2 * i + (c & 1), 2 * j + (c >> 1 & 1), 2 * k + (c >> 2), known) for c in range(8)]
    return np.concatenate(out) if out else np.zeros((0, 3))

def apply(course):
    data = json.loads((ASSETS / f'{course}.json').read_text())
    raw = bytearray(base64.b64decode((ASSETS / f'{course}.b64.txt').read_text()))
    g = data['grid']; n = g['nx'] * g['nz']
    heights = np.frombuffer(raw, '<i2', n).reshape(g['nz'], g['nx']) * g['scale']
    x, z = g['x'] + np.arange(g['nx']) * g['cell'], g['z'] + np.arange(g['nz']) * g['cell']
    own = {h['green'] for h in data['holes']}; graded, surveyed = [], []
    for k, green in enumerate(data['greens']):
        ring = np.array(green['outline']); shape = shapely.Polygon(ring).buffer(0)
        def window(pad):
            i0, i1 = np.searchsorted(x, [ring[:, 0].min() - pad, ring[:, 0].max() + pad]); j0, j1 = np.searchsorted(z, [ring[:, 1].min() - pad, ring[:, 1].max() + pad])
            xx, zz = np.meshgrid(x[i0:i1], z[j0:j1]); return np.s_[j0:j1, i0:i1], xx, zz, shapely.contains_xy(shape, xx, zz)
        at, xx, zz, inside = window(APRON + 2)
        if k not in own or inside.sum() < 8: continue
        h = heights[at]
        if course in FRAMES:
            ox, oy = FRAMES[course]; p = ground(ox + xx.min() - 3, oy - zz.max() - 3, ox + xx.max() + 3, oy - zz.min() + 3)
            if len(p) > 200:
                new = LinearNDInterpolator(np.c_[p[:, 0] - ox, oy - p[:, 1]], p[:, 2])(xx, zz) - data['elevation']; known = np.isfinite(new)
                # Water and gaps leave long flat triangles, so the points have to be close by too.
                count = np.histogram2d(oy - p[:, 1], p[:, 0] - ox, [np.arange(zz.min() - 3, zz.max() + 6, 3), np.arange(xx.min() - 3, xx.max() + 6, 3)])[0]
                jj, ii = ((zz - zz.min() + 3) / 3).astype(int), ((xx - xx.min() + 3) / 3).astype(int)
                if known[inside].all() and (count[jj, ii][inside] > 0).mean() > .9:
                    change = np.where(known, nd.gaussian_filter(np.where(known, new, h), .7) - h, 0); shift = np.median(change[known & ~inside]); shift = 0 if abs(shift) > .3 else shift
                    mix = np.clip(1 - nd.distance_transform_edt(~inside, sampling=g['cell']) / APRON, 0, 1); mix = mix * mix * (3 - 2 * mix)
                    heights[at] = h + (change - shift) * mix; surveyed.append(k); continue
        dz, dx = np.gradient(h, g['cell'])
        if np.hypot(dx, dz)[inside].mean() <= STEEP: continue
        a, b, c = np.linalg.lstsq(np.c_[xx[inside], zz[inside], np.ones(inside.sum())], h[inside], rcond=None)[0]
        cx, cz = xx[inside].mean(), zz[inside].mean(); middle = a * cx + b * cz + c; ease = min(1, TILT / max(np.hypot(a, b), 1e-9))
        def laid(h, xx, zz):
            relief = nd.gaussian_filter(h - (a * xx + b * zz + c), 2.0 / g['cell'])
            return middle + ease * (a * (xx - cx) + b * (zz - cz)) + KEEP * np.clip(relief, -.6, .6)
        # The apron widens where the cut or fill is deep, so its bank stays walkable.
        apron = max(APRON, 2.5 * np.abs(laid(h, xx, zz) - h)[inside].max())
        at, xx, zz, inside = window(apron + 2); h = heights[at]
        off, near = nd.distance_transform_edt(~inside, sampling=g['cell'], return_indices=True)
        mix = np.clip(1 - off / apron, 0, 1); mix = mix * mix * (3 - 2 * mix)
        # Beyond the green the change fades from what it was at the nearest point of the edge.
        heights[at] = h + (laid(h, xx, zz) - h)[near[0], near[1]] * mix
        graded.append(k)
    xx, zz = np.meshgrid(x, z)
    for px, pz in SPOTS.get(course, []):
        mix = np.clip((12 - np.hypot(xx - px, zz - pz)) / 7, 0, 1)
        heights = heights * (1 - mix) + nd.gaussian_filter(heights, 4 / g['cell']) * mix
    raw[:n * 2] = np.round(heights / g['scale']).clip(-32767, 32767).astype('<i2').tobytes()
    (ASSETS / f'{course}.b64.txt').write_text(base64.b64encode(bytes(raw)).decode())
    holes = lambda ks: [h['number'] for h in data['holes'] if h['green'] in ks]
    print(course, '| 2014 survey used on holes', holes(surveyed), '| graded holes', holes(graded))

if __name__ == '__main__':
    for name in sys.argv[1:]: apply(name)
