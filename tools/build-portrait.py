"""Bake the face on the golfer's existing UVs, after build-golfer.py.

    npm pack ara3d-data@1.4.0 && tar xzf ara3d-data-1.4.0.tgz
    python tools/build-portrait.py package/assets

Requires numpy, scipy, pillow. Only uses the MakeHuman CC0 skin maps, as
documented in package/assets/LICENSE.txt. All extra surface detail is procedural.
"""
import base64
import json
from pathlib import Path
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as nd
from scipy.spatial import cKDTree

OUT = Path(__file__).resolve().parent.parent / 'public' / 'assets'
SOURCE = Path(sys.argv[1]) / 'textures'
SIZE = 1536
rng = np.random.default_rng(185)


def skin(name):
    path = SOURCE / ('skin_' + name + '_caucasian_male.jpg')
    return np.asarray(Image.open(path).convert('RGB').resize((SIZE, SIZE), Image.Resampling.LANCZOS), float)


def head():
    """Position in mm and local occlusion of each texel in the face island."""
    part = next(p for p in json.loads((OUT / 'golfer.json').read_text())['parts'] if p['name'] == 'skin')
    blob = base64.b64decode((OUT / 'golfer.b64.txt').read_text())

    def read(name, dtype, width=3):
        offset, n = part[name]
        return np.frombuffer(blob, dtype, n, offset).reshape(-1, width)

    pos, normal, uv = read('position', '<i2') / 16, read('normal', 'i1') / 127, read('uv', '<f4', 2)
    # The head is its own island. Retain padding for mip filtering.
    face = (uv[:, 0] > .66) & (uv[:, 1] > .14) & (uv[:, 1] < .83) & (pos[:, 1] > 1610)
    tri = read('index', '<u2')
    tri = tri[face[tri].all(axis=1)]
    uv = (uv * [1, -1] + [0, 1]) * SIZE - .5
    left, top = uv[face].min(0).astype(int) - 5
    right, bottom = uv[face].max(0).astype(int) + 6
    uv -= (left, top)

    # For each vertex, how much do nearby surfaces face back into it?
    # Integrate projected triangle area inside 20 mm with a soft distance falloff.
    a, b, c = pos[tri].transpose(1, 0, 2)
    area = np.cross(b - a, c - a) / 2
    centre = (a + b + c) / 3
    i, j = cKDTree(pos).sparse_distance_matrix(cKDTree(centre), 20, output_type='coo_matrix').nonzero()
    ray = centre[j] - pos[i]
    d2 = (ray * ray).sum(1)
    form = np.maximum(0, (ray * normal[i]).sum(1)) * np.maximum(0, -(ray * area[j]).sum(1))
    cavity = np.bincount(i, weights=form / ((d2 + 1) ** 2 * np.pi), minlength=len(pos)).clip(0, .75)
    values = np.c_[pos, cavity]
    grid = np.zeros((bottom - top, right - left, 4))
    for f in tri:
        p = uv[f]
        x0, y0 = p.min(0).astype(int)
        x1, y1 = p.max(0).astype(int) + 1
        yy, xx = np.mgrid[y0:y1, x0:x1]
        basis = (p[1:] - p[0]).T
        if abs(np.linalg.det(basis)) < 1e-6:
            continue
        u, v = np.moveaxis((np.stack([xx, yy], -1) - p[0]) @ np.linalg.inv(basis).T, -1, 0)
        w = np.stack([1 - u - v, u, v], -1)
        mask = w.min(-1) >= 0
        grid[yy[mask], xx[mask]] = w[mask] @ values[f]
    dist, at = nd.distance_transform_edt(grid[..., 1] == 0, return_indices=True)
    return np.s_[top:bottom, left:right], dist < 4, np.moveaxis(grid[tuple(at)], -1, 0)


out = skin('middleage')
tile, mask, (side, y, z, cavity) = head()
x = abs(side)
rgb = out[tile].copy()


def noise(sigma):
    n = nd.gaussian_filter(rng.standard_normal(x.shape), sigma)
    return n / n.std()


def ramp(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def oval(cx, cy, w, h):
    return np.exp(-((x - cx) / w) ** 2 - ((y - cy) / h) ** 2)


# Retain the player's colouring. Borrow only fine creases from a second CC0 map.
front = ramp((z - 60) / 45)
fine = skin('old')[tile]
rgb += (fine - nd.gaussian_filter(fine, (2, 2, 0))) * (.33 * front)[..., None]
rgb *= (1 - nd.gaussian_filter(cavity, .68)[..., None] * [.44, .59, .65])
warmth = oval(43, 1711, 22, 15) + oval(0, 1699, 17, 12)
rgb += (warmth * front)[..., None] * [6, -5, -3]
rgb -= (oval(32, 1739, 20, 10) * front)[..., None] * [16, 16, 12]
rgb += noise(4)[..., None] * [2.8, 2, 1.5] + noise(.3)[..., None] * 2.6

# Trimmed stubble with an irregular cheek line, separate moustache and soul patch.
line = 1650 + .39 * x + .009 * x ** 2 + noise(5) * 1.3
jaw = ramp((line - y) / 13) * ramp((z - 34) / 28)
lip = ramp((1688 - y - .014 * x ** 2) / 5) * ramp((y - 1673 + .017 * x ** 2) / 4)
beard = np.maximum.reduce([jaw, lip * .83, oval(0, 1651, 9, 5) * .93])
beard *= ramp((z - 65) / 30) * ramp((y - 1615) / 9)
beard *= 1 - ramp((1.08 - ((x / 27) ** 2 + ((y - 1666) / 11) ** 2)) / .4)
beard *= np.clip(1 + noise(6) * .08, 0, 1)
fibres = nd.gaussian_filter((rng.random(x.shape) < .24).astype(float), (.38, .57))
rgb -= (beard * (.55 + .98 * fibres))[..., None] * [51, 42, 32]
# Occlude the lip closure and fade from fine whiskers to temple hair.
mouth = oval(0, 1667.2 - (x / 18) ** 2, 24, 1.3) * front
inside = ramp((164 - z) / 5) * ramp((z - 114) / 16) * oval(0, 1667, 20, 3)
rgb *= 1 - np.maximum(.64 * mouth, .85 * inside)[..., None]
temple = ramp((y - 1686) / 43) * ramp((x - 64) / 11) * ramp((100 - z) / 27) * ramp((z - 47) / 21)
rgb *= 1 - temple[..., None] * (.38 + .18 * fibres[..., None])
out[tile][mask] = rgb[mask]
Image.fromarray(np.uint8(np.clip(out, 0, 255))).save(OUT / 'golfer-skin.webp', quality=89, method=6)
