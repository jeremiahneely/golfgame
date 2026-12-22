"""Composes leaf sprays from Poly Haven leaf scans (CC0) and hangs them on the skeletons from bake-trees.mjs.

    python tools/bake-foliage.py <folder written by bake-trees.mjs> [download cache dir]

Writes leaf-*.webp, and trees.json + trees.b64.txt where each spray is 16 bytes: centre, two axes, size, picture and shade.
"""
import base64, json, sys, urllib.request
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as nd

RAW = Path(sys.argv[1])
CACHE = Path(sys.argv[2] if len(sys.argv) > 2 else '/tmp/polyhaven')
OUT = Path(__file__).resolve().parent.parent / 'public/assets'
SITE = 'https://dl.polyhaven.org/file/ph-assets/Models/png/1k/'
rng = np.random.default_rng(12)


def fetch(path):
    f = CACHE / path.split('/')[-1]
    if not f.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        f.write_bytes(urllib.request.urlopen(urllib.request.Request(SITE + path, headers={'User-Agent': 'curl/8'})).read())
    return Image.open(f)


def scan(model, part):
    rgb = np.asarray(fetch(f'{model}/{model}_{part}_diff_1k.png').convert('RGB'))
    a = np.asarray(fetch(f'{model}/{model}_{part}_alpha_1k.png'))
    a = (a if a.ndim == 2 else a[..., 0]).astype(float)
    a /= 65535 if a.max() > 255 else 255
    return Image.fromarray(np.dstack([rgb, np.uint8(a * 255)]))


def cut(im, box, turn=0):
    """A piece of a scan, turned so its stem is at the bottom centre."""
    w, h = im.size
    c = im.crop([int(v * s) for v, s in zip(box, (w, h, w, h))]).rotate(turn, expand=True, resample=Image.BICUBIC)
    a = np.asarray(c)[..., 3]
    lab, n = nd.label(a > 90)
    if n > 1:                                   # drop scraps of neighbouring pieces
        keep = lab == 1 + np.argmax(nd.sum(a > 90, lab, range(1, n + 1)))
        d = np.asarray(c).copy()
        d[..., 3] = np.where(nd.binary_dilation(keep, iterations=2), a, 0)
        c = Image.fromarray(d)
    return c.crop(c.getbbox())


CELL = 512


def stamp(canvas, piece, x, y, length, angle, shade=1.0, hue=(1, 1, 1)):
    """Places a piece with its stem at x, y, pointing `angle` radians clockwise from up."""
    k = length / piece.height
    p = piece.resize((max(2, int(piece.width * k)), max(2, int(length))), Image.LANCZOS)
    pad = Image.new('RGBA', (int(length * 2 + 8),) * 2)
    m = pad.width // 2
    pad.paste(p, (m - p.width // 2, m - p.height))
    pad = pad.rotate(-np.degrees(angle), resample=Image.BICUBIC)
    d = np.asarray(pad).astype(float)
    d[..., :3] = np.clip(d[..., :3] * shade * np.array(hue), 0, 255)
    layer = Image.new('RGBA', canvas.size)
    layer.paste(Image.fromarray(np.uint8(d)), (int(x - m), int(y - m)))
    canvas.alpha_composite(layer)


def finish(cells, name, size=1024):
    im = Image.new('RGBA', (CELL * 2, CELL * 2))
    for i, c in enumerate(cells):
        im.paste(c, (i % 2 * CELL, i // 2 * CELL))
    d = np.asarray(im).astype(float)
    a = d[..., 3:] / 255
    # Spread leaf colour into the empty area so small mips do not pick up black.
    rgb, fill = d[..., :3] * a, np.zeros_like(d[..., :3])
    done = np.zeros(a.shape)
    for s in (2, 6, 18, 60):
        w = nd.gaussian_filter(a[..., 0], s)[..., None]
        v = np.stack([nd.gaussian_filter(rgb[..., k], s) for k in range(3)], -1) / np.maximum(w, 1e-4)
        t = np.clip(w * 40, 0, 1) * (1 - done)
        fill += v * t
        done += t
    fill += (1 - done) * (rgb.sum((0, 1)) / a.sum())
    d[..., :3] = d[..., :3] * a + fill * (1 - a)
    Image.fromarray(np.uint8(np.clip(d, 0, 255))).resize((size, size), Image.LANCZOS).save(OUT / name, quality=84, method=6, exact=True)
    print(name, (OUT / name).stat().st_size, 'coverage', a.mean().round(2))


def sprays_broad():
    s = scan('island_tree_02', 'leaves')
    leaves = [cut(s, b, t) for b, t in (((.0, .0, .17, .42), 0), ((.16, .0, .35, .4), 0), ((.51, .0, .66, .38), 0), ((.0, .6, .2, 1), 0), ((.2, .55, .38, 1), 0), ((.4, .58, .58, 1), 0))]
    out = []
    for i in range(4):
        c = Image.new('RGBA', (CELL, CELL))
        todo = []
        for _ in range(3):                              # a few twigs from one stem
            a0, x, y, bend = rng.normal(0, .5), CELL / 2, CELL - 4., rng.normal(0, .05)
            for k in range(11):
                x += np.sin(a0) * 40; y -= np.cos(a0) * 40; a0 += bend
                if not (30 < x < CELL - 30 and y > 40):
                    break
                for side in (-1, 1):
                    todo.append((x, y, a0 + side * rng.uniform(.5, 1.25)))
        rng.shuffle(todo)
        for n, (x, y, a) in enumerate(todo):
            stamp(c, leaves[rng.integers(len(leaves))], x, y, rng.uniform(62, 92), a, .62 + .5 * n / len(todo) + rng.normal(0, .05), (.92, 1.02, .8))
        out.append(c)
    finish(out, 'leaf-oak.webp')


def sprays_locust():
    s = scan('jacaranda_tree', 'leaves')
    fronds = [cut(s, (.15, .0, 1, .48), 90), cut(s, (.0, .3, .43, .72), 90), cut(s, (.22, .56, 1, 1), -90)]
    out = []
    for i in range(4):
        c = Image.new('RGBA', (CELL, CELL))
        for n, a in enumerate(rng.permutation(np.linspace(-1.15, 1.15, 7)) + rng.normal(0, .1, 7)):
            stamp(c, fronds[rng.integers(3)], CELL / 2 + rng.normal(0, 8), CELL - rng.uniform(6, 120), rng.uniform(240, 330), a, .7 + .07 * n)
        out.append(c)
    finish(out, 'leaf-locust.webp')


def sprays_pine():
    p, f = scan('pine_tree_01', 'twig'), scan('fir_tree_01', 'twig')
    twigs = [cut(p, (.02, .03, .23, .45), 0), cut(p, (.64, .33, .95, .53), 80), cut(f, (.3, .39, .65, .79), 0), cut(f, (.62, .44, .96, .85), 0)]
    out = []
    for i in range(4):
        c = Image.new('RGBA', (CELL, CELL))
        for n in range(17):
            along = rng.uniform(0, 1)
            a = rng.normal(0, 1.0 - .45 * along)
            stamp(c, twigs[rng.integers(4)], CELL / 2 + rng.normal(0, 22), CELL - 4 - along * 250, rng.uniform(150, 235), a, .85 + .03 * n, (.92, 1.08, .9))
        out.append(c)
    finish(out, 'leaf-pine.webp')


sprays_broad()
sprays_locust()
sprays_pine()

# --------------------------------------------------------------------- trees
raw, src = (RAW / 'trees.bin').read_bytes(), json.loads((RAW / 'trees.json').read_text())
#            sprays, size in metres, how far apart from the skeleton's own leaf cards
PLAN = {'pine-a': (4600, .9, .5), 'pine-b': (3900, .85, .5), 'elm-a': (3600, 1.1, .5), 'elm-b': (3000, 1.15, .5), 'cottonwood': (4000, 1.2, .5)}
KIND = {'elm-b': 'locust'}
blob, meta = bytearray(), []


def store(a):
    at = len(blob)
    blob.extend(np.ascontiguousarray(a).tobytes())
    while len(blob) % 4:
        blob.append(0)
    return dict(offset=at, length=int(a.size))


def part(m, k, dtype, n):
    return np.frombuffer(raw, dtype, m[k]['length'], m[k]['offset']).reshape(-1, n)


for t in src:
    b, count, size, loose = t['bark'], *PLAN[t['id']]
    pine = t['kind'] == 'pine'
    bark = dict(count=b['count'], wide=False, position=store(part(b, 'position', '<i2', 3)), normal=store(part(b, 'normal', 'i1', 3)),
                uv=store(part(b, 'uv', '<f4', 2)), ao=store(part(b, 'ao', 'u1', 1)), index=store(part(b, 'index', '<u2', 1)))
    old = part(t['leaves'], 'position', '<i2', 3).reshape(-1, 4, 3) / 1000
    # Leave some of the skeleton's twigs bare so sky shows through the crown.
    full = rng.permutation(len(old))[:int(len(old) * (.75 if pine else .5))]
    pick = rng.choice(full, count)
    mix = rng.dirichlet([1, 1, 1, 1], count)
    c = (old[pick] * mix[..., None]).sum(1) + rng.normal(0, loose * .35, (count, 3))
    low, high = np.percentile(c[:, 1], 2), t['height']
    c[:, 1] = np.clip(c[:, 1], low * .8, high - size * .3)
    mid = np.array([0, (low + high) / 2, 0])
    r90 = np.percentile(np.hypot(c[:, 0], c[:, 2]), 90)
    rel = (c - mid) / [r90, (high - low) / 2, r90]
    away = c * [1, 0, 1]
    away /= np.maximum(.2, np.linalg.norm(away, axis=1, keepdims=True))
    up = away * (1.0 if pine else .7) + rng.normal(0, .5, (count, 3)) + [0, .25 if pine else .15, 0]       # the way the spray grows
    up /= np.linalg.norm(up, axis=1, keepdims=True)
    side = np.cross(up, rng.normal(0, .8, (count, 3)) + [0, 1.2, 0])
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    s = size * rng.uniform(.7, 1.25, count)
    # Shade: dark in the heart of the crown and underneath, bright on the skin.
    depth = np.clip(np.linalg.norm(rel, axis=1), 0, 1)
    ao = np.clip(.3 + .6 * depth ** 1.6 + .14 * rel[:, 1], .2, 1)
    rec = np.zeros(count, dtype=[('c', '<i2', 3), ('u', 'i1', 3), ('s', 'i1', 3), ('size', 'u1'), ('cell', 'u1'), ('ao', 'u1'), ('pad', 'u1')])
    rec['c'], rec['u'], rec['s'] = np.round(c * 1000), np.round(up * 127), np.round(side * 127)
    rec['size'], rec['cell'], rec['ao'] = np.round(s * 100), rng.integers(4, size=count), np.round(ao * 255)
    at = len(blob)
    blob.extend(rec.tobytes())
    meta.append(dict(id=t['id'], kind=KIND.get(t['id'], t['kind']), height=t['height'], bark=bark, sprays=dict(offset=at, length=count),
                     crown=[round(float(v), 2) for v in (mid[1], r90, (high - low) / 2)]))
(OUT / 'trees.json').write_text(json.dumps(meta, separators=(',', ':')))
(OUT / 'trees.b64.txt').write_text(base64.b64encode(blob).decode())
print('trees', len(blob))
