"""Turns Poly Haven photographs (CC0) into the game's sky and ground textures.

    pip install numpy scipy pillow
    python tools/photo-assets.py [download cache dir]
"""
import sys, urllib.request
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as nd

CACHE = Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/polyhaven')
OUT = Path(__file__).resolve().parent.parent / 'public/assets'
SITE = 'https://dl.polyhaven.org/file/ph-assets/'
SKY = 'kloofendal_48d_partly_cloudy_puresky'
SUN_AZIMUTH = 128           # must match src/render/sun.ts


def fetch(path):
    f = CACHE / path.split('/')[-1]
    if not f.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        f.write_bytes(urllib.request.urlopen(urllib.request.Request(SITE + path, headers={'User-Agent': 'curl/8'})).read())
    return f


def read_hdr(path):
    b = path.read_bytes()
    i = b.index(b'\n\n') + 2
    j = b.index(b'\n', i)
    _, h, _, w = b[i:j].split()
    h, w, k = int(h), int(w), j + 1
    out = np.zeros((h // 2, w, 4), np.uint8)        # only the half above the horizon
    for y in range(h // 2):
        k += 4
        for c in range(4):
            row = bytearray()
            while len(row) < w:
                n = b[k]
                if n > 128:
                    row += b[k + 1:k + 2] * (n - 128)
                    k += 2
                else:
                    row += b[k + 1:k + 1 + n]
                    k += 1 + n
            out[y, :, c] = np.frombuffer(bytes(row), np.uint8)
    return out[..., :3] * np.exp2(out[..., 3:].astype(np.float32) - 136)


def sky():
    a = read_hdr(fetch(f'HDRIs/hdr/8k/{SKY}_8k.hdr'))
    h, w = a.shape[:2]
    y, x = np.unravel_index(nd.gaussian_filter(a.sum(2), 6).argmax(), (h, w))
    print('sun elevation', 90 * (1 - y / h))
    a = np.roll(a, int(w * SUN_AZIMUTH / 360) - x, 1)
    a *= .42 / np.median(a[h // 4:]) * np.array([.96, 1.03, 1.0], np.float32)      # lift out the camera's violet cast
    # The game draws its own sun, so soften the one in the photograph.
    a = np.minimum(a, 14)
    for width, name in ((8192, 'sky-hd.webp'), (4096, 'sky.webp')):
        rows = width // 4
        v = 1 - (np.arange(rows) + .5) / rows                 # texture rows spend more on the horizon
        at = np.clip((1 - v ** 2) * h - .5, 0, h - 1)
        i = at.astype(int)
        f = (at - i)[:, None, None]
        s = a[i] * (1 - f) + a[np.minimum(i + 1, h - 1)] * f
        if width < w:
            s = s.reshape(rows, width, w // width, 3).mean(2)
        Image.fromarray(np.uint8(np.sqrt(s / (1 + s)) * 255 + .5)).save(OUT / name, quality=86 if width > 5000 else 88, method=6)
        print(name, (OUT / name).stat().st_size, 'horizon', s[-rows // 24:].mean((0, 1)))


def texture(slug, kind):
    return np.asarray(Image.open(fetch(f'Textures/jpg/1k/{slug}/{slug}_{kind}_1k.jpg')).convert('RGB'), np.float32) / 255


def detail(slug, name, sigma, contrast, saturation):
    """The terrain shader supplies the colour, so keep only each photograph's variation around mid grey."""
    a = texture(slug, 'diff')
    d = a / np.maximum(np.stack([nd.gaussian_filter(a[..., i], sigma, mode='wrap') for i in range(3)], -1), .02)
    g = d.mean(-1, keepdims=True)
    Image.fromarray(np.uint8(np.clip(.5 * (1 + (g - 1 + (d - g) * saturation) * contrast), 0, 1) * 255)).save(OUT / name, quality=86)


sky()
detail('gravelly_sand', 'sand.webp', 60, .8, .3)
Image.fromarray(np.uint8(texture('park_sand', 'nor_gl') * 255)).save(OUT / 'sand-normal.webp', quality=88)
detail('withered_grass', 'dry.webp', 140, .8, .5)
