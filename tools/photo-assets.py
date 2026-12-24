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
CLEAR_SKY = 'kloofendal_43d_clear_puresky'       # for courses with look.balloons
DAWN_SKY = 'mpumalanga_veld_puresky'             # for courses with look.balloons = 'ascent'
SUN_AZIMUTH, SUN_ELEVATION, DAWN_ELEVATION = 214, 38, 11           # must match src/render/sun.ts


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


def sky(slug=SKY, size='8k', sizes=((8192, 'sky-hd.webp'), (6144, 'sky.webp')), grade=0, elevation=SUN_ELEVATION, glow=0):
    a = read_hdr(fetch(f'HDRIs/hdr/{size}/{slug}_{size}.hdr'))
    h, w = a.shape[:2]
    y, x = np.unravel_index(nd.gaussian_filter(a.sum(2), 6).argmax(), (h, w))
    photographed = 1 - y / h
    # Lower the sun for longer shadows by squeezing the sky toward the horizon, most of all where clouds are flattest anyway.
    squeeze = np.log(photographed) / np.log(elevation / 90)
    print('sun elevation', 90 * photographed, 'drawn at', elevation)
    a = np.roll(a, int(w * SUN_AZIMUTH / 360) - x, 1)
    a *= .4 / np.median(a[h // 4:])
    if grade:  # the deep blue of dry air a mile up, where the photograph was taken low and hazy
        light = a.mean(-1, keepdims=True); grade = grade * np.clip(.3 + 2.4 * (1 - np.arange(h) / h), 0, 1)[:, None, None]; a = np.maximum(light + (a - light) * (1 + grade), light * .12) * np.concatenate([1 - .4 * grade, 1 - .05 * grade, 1 + .2 * grade], -1)
    if glow:  # the band of peach along the horizon just after sunrise, strongest round the sun but there all the way about
        up = 90 * (1 - np.arange(h) / h)[:, None]; away = np.abs((np.arange(w) - w * SUN_AZIMUTH / 360 + w / 2) % w - w / 2) / w * 360
        k = glow * (np.exp(-up / 11) * (.55 + .45 * np.exp(-(away / 70) ** 2)) + .5 * np.exp(-((up - elevation) ** 2 + away ** 2) / 900))[..., None]; a = a * (1 + np.clip(k, 0, 1) * (np.array([1.12, .8, .5], np.float32) - 1))
    # The game draws its own sun, so soften the one in the photograph.
    a = np.minimum(a, 14)
    for width, name in sizes:
        rows = width // 4
        v = 1 - (np.arange(rows) + .5) / rows                 # texture rows spend more on the horizon
        at = np.clip((1 - v ** (2 * squeeze)) * h - .5, 0, h - 1)
        i = at.astype(int)
        f = (at - i)[:, None, None]
        s = a[i] * (1 - f) + a[np.minimum(i + 1, h - 1)] * f
        picture = Image.fromarray(np.uint8(np.sqrt(s / (1 + s)) * 255 + .5))
        if width < w:
            picture = picture.resize((width, rows), Image.LANCZOS)
        picture.save(OUT / name, quality=90, method=6)
        print(name, (OUT / name).stat().st_size, 'horizon', s[-rows // 24:].mean((0, 1)))


def texture(slug, kind):
    return np.asarray(Image.open(fetch(f'Textures/jpg/1k/{slug}/{slug}_{kind}_1k.jpg')).convert('RGB'), np.float32) / 255


def detail(slug, name, sigma, contrast, saturation):
    """The terrain shader supplies the colour, so keep only each photograph's variation around mid grey."""
    a = texture(slug, 'diff')
    d = a / np.maximum(np.stack([nd.gaussian_filter(a[..., i], sigma, mode='wrap') for i in range(3)], -1), .02)
    g = d.mean(-1, keepdims=True)
    Image.fromarray(np.uint8(np.clip(.5 * (1 + (g - 1 + (d - g) * saturation) * contrast), 0, 1) * 255)).save(OUT / name, quality=86)


def rock(slug, name, sigma):
    """Two channels of slope and one of light and shade, for src/render/cliffs.ts, which colours the rock itself."""
    n, a = texture(slug, 'nor_gl'), texture(slug, 'diff').mean(-1) * (.35 + .65 * texture(slug, 'ao').mean(-1))
    d = np.clip(.5 * a / np.maximum(nd.gaussian_filter(a, sigma, mode='wrap'), .02), 0, 1)
    Image.fromarray(np.uint8(np.dstack([n[..., 0], n[..., 1], d]) * 255)).save(OUT / name, quality=88)


sky()
sky(CLEAR_SKY, '4k', ((4096, 'sky-clear.webp'),), grade=.75)
sky(DAWN_SKY, '4k', ((4096, 'sky-dawn.webp'),), grade=.35, elevation=DAWN_ELEVATION, glow=1)
detail('gravelly_sand', 'sand.webp', 60, .8, .3)
Image.fromarray(np.uint8(texture('park_sand', 'nor_gl') * 255)).save(OUT / 'sand-normal.webp', quality=88)
detail('withered_grass', 'dry.webp', 140, .8, .5)
detail('dry_ground_rocks', 'gravel.webp', 70, .75, .3)
rock('aerial_rocks_02', 'rock-broad.webp', 90)
rock('rock_face_03', 'rock-close.webp', 120)
