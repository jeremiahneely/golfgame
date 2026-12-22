"""Composes leaf sprays from Poly Haven leaf scans (CC0) and hangs them on the skeletons from bake-trees.mjs.

    python tools/bake-foliage.py <folder written by bake-trees.mjs> [download cache dir] [set]

Writes leaf-*.webp, and trees.json + trees.b64.txt where each spray is 16 bytes: centre, two axes, size, picture and shade.
"""
import base64, json, sys, urllib.request
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

RAW = Path(sys.argv[1])
CACHE = Path(sys.argv[2] if len(sys.argv) > 2 else '/tmp/polyhaven')
SET = sys.argv[3] if len(sys.argv) > 3 else 'high-desert'
OUT = Path(__file__).resolve().parent.parent / 'public/assets'
SITE = 'https://dl.polyhaven.org/file/ph-assets/Models/png/1k/'
rng = np.random.default_rng(12)


def fetch(path):
    f = CACHE / path.split('/')[-1]
    if not f.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        f.write_bytes(urllib.request.urlopen(urllib.request.Request(SITE + path, headers={'User-Agent': 'curl/8'})).read())
    return Image.open(f)


def scan(model, part=None):
    name = f'{model}/{model}_{part}' if part else f'{model}/{model}'
    rgb = np.asarray(fetch(f'{name}_diff_1k.png').convert('RGB'))
    a = np.asarray(fetch(f'{name}_alpha_1k.png'))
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


def sprays_loblolly():
    """Needles a hand long, in tufts at the ends of the twigs. Drawn, as no scan of this pine is free to use."""
    out, big = [], CELL * 3
    for i in range(4):
        im = Image.new('RGBA', (big, big))
        d = ImageDraw.Draw(im)
        tufts = [(rng.uniform(.14, .86), rng.uniform(.14, .72)) for _ in range(6)]
        for tx, ty in tufts:                                # twigs first, needles over them
            d.line([(big * .5, big * .99), (big * (.5 + tx) / 2 + rng.normal(0, 20), big * (.9 + ty) / 2), (big * tx, big * ty)], fill=(92, 72, 50, 255), width=11)
        for k, (tx, ty) in enumerate(sorted(tufts, key=lambda t: -t[1])):
            out_dir = np.arctan2(tx - .5, .95 - ty)
            for _ in range(95):
                back = rng.uniform(0, .13)
                x, y = big * (tx - np.sin(out_dir) * back), big * (ty + np.cos(out_dir) * back)
                a, length = out_dir + rng.normal(0, .95), big * rng.uniform(.12, .2)
                bend, lit = rng.normal(0, .22), rng.uniform(.55, 1.12) * (.78 + .035 * k)
                pts = [(x + np.sin(a + bend * t) * length * t, y - np.cos(a + bend * t) * length * t) for t in (0, .35, .7, 1)]
                hue = np.array([86, 122, 56]) * lit + rng.normal(0, 7, 3)
                d.line(pts, fill=tuple(int(v) for v in np.clip(hue, 0, 255)) + (255,), width=int(rng.integers(5, 8)), joint='curve')
        out.append(im.resize((CELL, CELL), Image.LANCZOS))
    finish(out, 'leaf-loblolly.webp')


def sprays_magnolia():
    s = scan('pachira_aquatica_01', 'leaves')
    whorls = [cut(s, b, t) for b, t in (((.0, .0, .5, .5), 0), ((.48, .0, .92, .45), 0), ((.0, .45, .5, 1), 0), ((.48, .45, .92, .9), 0))]
    out = []
    for i in range(4):
        c = Image.new('RGBA', (CELL, CELL))
        for n in range(11):
            stamp(c, whorls[rng.integers(4)], rng.uniform(.25, .75) * CELL, rng.uniform(.5, 1) * CELL, rng.uniform(170, 235), rng.uniform(-1.6, 1.6), .5 + .05 * n, (.95, .95, .9))
        out.append(c)
    finish(out, 'leaf-magnolia.webp')


def blossom(colour, size=96):
    """One open flower of five ruffled petals, with a blotch and stamens."""
    n = size * 3
    y, x = np.mgrid[0:n, 0:n] / (n / 2) - 1
    r, a = np.hypot(x, y), np.arctan2(y, x) + rng.uniform(0, 6.28)
    petal = np.abs(((a / (2 * np.pi / 5)) % 1) - .5) * 2                    # 0 down the middle of a petal, 1 between two
    edge = .93 - .34 * petal ** 3 + .025 * np.sin(a * 23)
    light = .72 + .34 * np.clip(r, 0, 1) - .2 * petal ** 4 + .05 * np.sin(petal * 9)
    rgb = np.array(colour)[None, None] * light[..., None]
    throat = np.clip(1 - r / .3, 0, 1)[..., None]
    rgb = rgb * (1 - .45 * throat) + np.array([150, 40, 70]) * .45 * throat
    for _ in range(7):
        t, q = rng.uniform(0, 6.28), rng.uniform(.2, .42)
        rgb[np.hypot(x - np.cos(t) * q, y - np.sin(t) * q) < .035] = (240, 225, 190)
    d = np.dstack([np.clip(rgb, 0, 255), 255 * np.clip((edge - r) * 40, 0, 1)])
    return Image.fromarray(np.uint8(d)).resize((size, size), Image.LANCZOS)


def sprays_azalea():
    """Pictures 0 to 2 are pink, magenta and white flowers over leaves; 3 is leaves alone."""
    leaf = [cut(scan('shrub_04'), b, t) for b, t in (((.24, .62, .34, .92), 0), ((.38, .7, .5, .95), 0), ((.53, .67, .65, .9), 0))]
    out = []
    for i, colour in enumerate(((246, 128, 168), (214, 40, 122), (250, 246, 240), None)):
        c = Image.new('RGBA', (CELL, CELL))
        for n in range(120 if colour is None else 60):
            stamp(c, leaf[rng.integers(3)], rng.uniform(.1, .9) * CELL, rng.uniform(.2, .98) * CELL, rng.uniform(70, 110), rng.normal(0, .9), .55 + .5 * n / 120, (.72, 1.0, .5))
        if colour is not None:
            for n in range(72):
                a, q = rng.uniform(0, 6.28), .4 * np.sqrt(rng.uniform())
                size = int(rng.uniform(66, 98))
                f = blossom(np.array(colour) * rng.uniform(.8, 1.04), size).resize((size, int(size * rng.uniform(.65, 1))))
                f = f.rotate(rng.uniform(0, 360), expand=True, resample=Image.BICUBIC)
                c.alpha_composite(f, (int(np.clip(CELL * (.5 + q * np.cos(a)) - f.width / 2, 0, CELL - f.width)), int(np.clip(CELL * (.47 + q * np.sin(a)) - f.height / 2, 0, CELL - f.height))))
        out.append(c)
    finish(out, 'leaf-azalea.webp')


if SET == 'georgia':
    sprays_loblolly()
    sprays_magnolia()
    sprays_azalea()
else:
    sprays_broad()
    sprays_locust()
    sprays_pine()

# --------------------------------------------------------------------- trees
raw, src = (RAW / 'trees.bin').read_bytes(), json.loads((RAW / 'trees.json').read_text())
#            sprays, size in metres, how far apart from the skeleton's own leaf cards
PLAN = {'pine-a': (4600, .9, .5), 'pine-b': (3900, .85, .5), 'elm-a': (3600, 1.1, .5), 'elm-b': (3000, 1.15, .5), 'cottonwood': (4000, 1.2, .5),
        'loblolly-a': (4300, .74, .45), 'loblolly-b': (4600, .74, .45), 'loblolly-c': (4200, .66, .4), 'magnolia': (3800, .95, .4),
        'hardwood-a': (4200, 1.5, .6), 'hardwood-b': (3800, 1.35, .6), 'live-oak': (6500, 1.4, .6), 'dogwood': (1100, .6, .35),
        'azalea-pink': (420, .48, .1), 'azalea-magenta': (420, .48, .1), 'azalea-white': (420, .48, .1)}
# Leaf picture and colour for kinds the engine has no texture of its own for.
LOOK = {'loblolly': dict(leaf='leaf-loblolly', trunk='pine', tint=[1.05, 1.08, .95]), 'magnolia': dict(leaf='leaf-magnolia', trunk='oak', tint=[.85, .95, .8]),
        'azalea': dict(leaf='leaf-azalea', trunk='oak', tint=[1.15, 1.12, 1.12])}
FLOWER = {'dogwood': 2, 'azalea-pink': 0, 'azalea-magenta': 1, 'azalea-white': 2}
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
    pine = t['kind'] in ('pine', 'loblolly')
    bark = dict(count=b['count'], wide=False, position=store(part(b, 'position', '<i2', 3)), normal=store(part(b, 'normal', 'i1', 3)),
                uv=store(part(b, 'uv', '<f4', 2)), ao=store(part(b, 'ao', 'u1', 1)), index=store(part(b, 'index', '<u2', 1)))
    old = part(t['leaves'], 'position', '<i2', 3).reshape(-1, 4, 3) / 1000
    # Leave some of the skeleton's twigs bare so sky shows through the crown.
    full = rng.permutation(len(old))[:int(len(old) * (.75 if pine else .5))]
    pick = rng.choice(full, count)
    mix = rng.dirichlet([1, 1, 1, 1], count)
    c = (old[pick] * mix[..., None]).sum(1) + rng.normal(0, loose * .35, (count, 3))
    if t['id'].startswith('azalea'):                     # a clipped mound, leafy to the ground
        d = rng.normal(0, 1, (count, 3)); d[:, 1] = np.abs(d[:, 1]) - .25
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        lump = 1 + .13 * np.sin(d[:, 0] * 5 + 1) * np.sin(d[:, 2] * 6)
        c = d * rng.uniform(.72, 1, (count, 1)) * lump[:, None] * [1.35, t['height'] * .8, 1.35] + [0, t['height'] * .16, 0]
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
    if t['id'].startswith('azalea'):                     # flowers face outward
        up = np.cross(d + rng.normal(0, .35, d.shape), rng.normal(0, 1, d.shape))
        up /= np.linalg.norm(up, axis=1, keepdims=True)
        side = np.cross(up, d)
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    s = size * rng.uniform(.7, 1.25, count)
    # Shade: dark in the heart of the crown and underneath, bright on the skin.
    depth = np.clip(np.linalg.norm(rel, axis=1), 0, 1)
    ao = np.clip(.3 + .6 * depth ** 1.6 + .14 * rel[:, 1], .2, 1)
    rec = np.zeros(count, dtype=[('c', '<i2', 3), ('u', 'i1', 3), ('s', 'i1', 3), ('size', 'u1'), ('cell', 'u1'), ('ao', 'u1'), ('pad', 'u1')])
    rec['c'], rec['u'], rec['s'] = np.round(c * 1000), np.round(up * 127), np.round(side * 127)
    cell = rng.integers(4, size=count)
    if t['id'] in FLOWER:
        cell = np.where(rng.uniform(size=count) < .8, FLOWER[t['id']], 3)
    rec['size'], rec['cell'], rec['ao'] = np.round(s * 100), cell, np.round(ao * 255)
    at = len(blob)
    blob.extend(rec.tobytes())
    meta.append(dict(id=t['id'], kind=KIND.get(t['id'], t['kind']), height=t['height'], bark=bark, sprays=dict(offset=at, length=count),
                     **LOOK.get(t['kind'], {}), crown=[round(float(v), 2) for v in (mid[1], r90, (high - low) / 2)]))
NAME = 'trees' if SET == 'high-desert' else f'trees-{SET}'
(OUT / f'{NAME}.json').write_text(json.dumps(meta, separators=(',', ':')))
(OUT / f'{NAME}.b64.txt').write_text(base64.b64encode(blob).decode())
print('trees', len(blob))
