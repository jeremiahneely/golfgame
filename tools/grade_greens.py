#!/usr/bin/env python3
"""Grades greens that a survey leaves too steep to hold a ball: python tools/grade_greens.py <id>...

The Oregon mosaic mixes lidar flown before some Bandon courses were built, so their "greens" are raw
dune, and a few other greens fall more than any putting surface. Each green whose slope averages
over STEEP is laid to a gently tilted plane with a share of its own relief, eased into the ground
round it. Greens already puttable are left exactly as surveyed. tools/fetch_course.py runs this for
a course whose COURSE has grade_greens=True.
"""
import base64, json, sys
from pathlib import Path
import numpy as np
from scipy import ndimage as nd
import shapely

ASSETS = Path(__file__).resolve().parent.parent / 'public/assets'
STEEP, TILT, KEEP, APRON = .06, .025, .2, 7.0
# Banks on a range that a ball collector's route crosses, smoothed over: (x, z) in the frame.
SPOTS = {'bandon-preserve': [(984, -577)], 'pacific-dunes': [(656, 598)]}

def apply(course):
    data = json.loads((ASSETS / f'{course}.json').read_text())
    raw = bytearray(base64.b64decode((ASSETS / f'{course}.b64.txt').read_text()))
    g = data['grid']; n = g['nx'] * g['nz']
    heights = np.frombuffer(raw, '<i2', n).reshape(g['nz'], g['nx']) * g['scale']
    x, z = g['x'] + np.arange(g['nx']) * g['cell'], g['z'] + np.arange(g['nz']) * g['cell']
    graded = []
    for k, green in enumerate(data['greens']):
        ring = np.array(green['outline']); pad = APRON + 2
        i0, i1 = np.searchsorted(x, [ring[:, 0].min() - pad, ring[:, 0].max() + pad])
        j0, j1 = np.searchsorted(z, [ring[:, 1].min() - pad, ring[:, 1].max() + pad])
        xx, zz = np.meshgrid(x[i0:i1], z[j0:j1])
        inside = shapely.contains_xy(shapely.Polygon(ring).buffer(0), xx, zz)
        if inside.sum() < 8: continue
        h = heights[j0:j1, i0:i1]
        dz, dx = np.gradient(h, g['cell'])
        if np.hypot(dx, dz)[inside].mean() <= STEEP: continue
        A = np.c_[xx[inside], zz[inside], np.ones(inside.sum())]
        a, b, c = np.linalg.lstsq(A, h[inside], rcond=None)[0]
        cx, cz = xx[inside].mean(), zz[inside].mean(); middle = a * cx + b * cz + c
        fall = max(np.hypot(a, b), 1e-9); ease = min(1, TILT / fall)
        plane = middle + ease * (a * (xx - cx) + b * (zz - cz))
        relief = nd.gaussian_filter(h - (a * xx + b * zz + c), 2.0 / g['cell'])
        target = plane + KEEP * np.clip(relief, -.6, .6)
        # The apron widens where the cut or fill is deep, so its bank stays walkable.
        deep = np.abs(target - h)[inside].max(); apron = max(APRON, 2.5 * deep)
        pad = apron + 2
        i0b, i1b = np.searchsorted(x, [ring[:, 0].min() - pad, ring[:, 0].max() + pad])
        j0b, j1b = np.searchsorted(z, [ring[:, 1].min() - pad, ring[:, 1].max() + pad])
        xx, zz = np.meshgrid(x[i0b:i1b], z[j0b:j1b]); h = heights[j0b:j1b, i0b:i1b]
        inside = shapely.contains_xy(shapely.Polygon(ring).buffer(0), xx, zz)
        off, near = nd.distance_transform_edt(~inside, sampling=g['cell'], return_indices=True)
        plane = middle + ease * (a * (xx - cx) + b * (zz - cz))
        relief = nd.gaussian_filter(h - (a * xx + b * zz + c), 2.0 / g['cell'])
        target = plane + KEEP * np.clip(relief, -.6, .6)
        mix = np.clip(1 - off / apron, 0, 1); mix = mix * mix * (3 - 2 * mix)
        # Beyond the green the change fades from what it was at the nearest point of the edge.
        change = (target - h)[near[0], near[1]]
        heights[j0b:j1b, i0b:i1b] = h + change * mix
        graded.append(k)
    xx, zz = np.meshgrid(x, z)
    for px, pz in SPOTS.get(course, []):
        mix = np.clip((12 - np.hypot(xx - px, zz - pz)) / 7, 0, 1)
        heights = heights * (1 - mix) + nd.gaussian_filter(heights, 4 / g['cell']) * mix
    raw[:n * 2] = np.round(heights / g['scale']).clip(-32767, 32767).astype('<i2').tobytes()
    (ASSETS / f'{course}.b64.txt').write_text(base64.b64encode(bytes(raw)).decode())
    print(course, 'graded', len(graded), 'of', len(data['greens']), 'greens')

if __name__ == '__main__':
    for name in sys.argv[1:]: apply(name)
