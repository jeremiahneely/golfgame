"""Prepares ground textures for the terrain shader. The shader supplies the colour, so
each texture is flattened to an even mid-grey average that keeps only its detail.

    python tools/prep-textures.py <ez-tree package dir> <aframe-enviropacks package dir>

grass.jpg, dirt_*: @dgreenheck/ez-tree (MIT). The two 2k sets are Poly Haven scans
(CC0) redistributed in aframe-enviropacks.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as nd

ez, packs = Path(sys.argv[1]) / 'src/app/public', Path(sys.argv[2]) / 'asset'
out = Path(__file__).resolve().parent.parent / 'public/assets'
def load(p, size=1024): return np.asarray(Image.open(p).convert('RGB').resize((size, size), Image.LANCZOS)).astype(np.float32) / 255
def save(a, name, q=86): Image.fromarray((a.clip(0, 1) * 255 + .5).astype(np.uint8)).save(out / name, quality=q)
def flatten(a, sigma, contrast=1.0, saturation=1.0):
    low = np.stack([nd.gaussian_filter(a[..., i], sigma, mode='wrap') for i in range(3)], -1)
    d = a / np.maximum(low, .02); g = d.mean(-1, keepdims=True)
    return .5 * (1 + ((g + (d - g) * saturation) - 1) * contrast)
def normals(a, strength):
    h = nd.gaussian_filter(a.mean(-1), .8, mode='wrap')
    x = (np.roll(h, 1, 1) - np.roll(h, -1, 1)) * strength; y = (np.roll(h, 1, 0) - np.roll(h, -1, 0)) * strength
    n = np.stack([x, y, np.ones_like(x)], -1); return n / np.linalg.norm(n, axis=-1, keepdims=True) * .5 + .5

turf = flatten(load(ez / 'grass.jpg'), 40, .75, .6); save(turf, 'turf.webp'); save(normals(turf, 3), 'turf-normal.webp')
save(flatten(load(ez / 'dirt_color.jpg'), 30, .35, .2), 'sand.webp'); save(load(ez / 'dirt_normal.jpg'), 'sand-normal.webp')
save(flatten(load(packs / 'forrest_ground_03_2k_jpg/forrest_ground_03_diff_2k.jpg'), 60, 1, .8), 'duff.webp')
save(flatten(load(packs / 'aerial_grass_rock_2k_jpg/aerial_grass_rock_diff_2k.jpg'), 120, .8, .6), 'dry.webp')
