"""Composes leaf sprays from Poly Haven leaf scans (CC0) and hangs them on the skeletons from bake-trees.mjs.

    python tools/bake-foliage.py <folder written by bake-trees.mjs> [download cache dir] [set] [--trees-only]

Writes leaf-*.webp, and trees.json + trees.b64.txt where each spray is 16 bytes: centre, two axes, size, picture and shade.
"""
import base64, json, sys, urllib.request
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

ARGS = [a for a in sys.argv[1:] if not a.startswith('--')]
RAW = Path(ARGS[0])
CACHE = Path(ARGS[1] if len(ARGS) > 1 else '/tmp/polyhaven')
SET = ARGS[2] if len(ARGS) > 2 else 'high-desert'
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


CELL, PAD = 1024, 200


def stamp(canvas, piece, x, y, length, angle, shade=1.0, hue=(1, 1, 1), squash=1.0):
    """Places a piece with its stem at x, y, pointing `angle` radians clockwise from up. `squash` turns it away from the viewer."""
    k = length / piece.height
    p = piece.resize((max(2, int(piece.width * k * squash)), max(2, int(length))), Image.LANCZOS)
    m = int(length) + 4
    pad = Image.new('RGBA', (m * 2, m * 2))
    pad.paste(p, (m - p.width // 2, m - p.height))
    d = np.asarray(pad.rotate(-np.degrees(angle), resample=Image.BICUBIC)).astype(np.float32)
    d[..., :3] = np.clip(d[..., :3] * shade * np.array(hue, np.float32), 0, 255)
    x, y = int(x - m), int(y - m)
    if x > 0 and y > 0 and x + 2 * m < canvas.width and y + 2 * m < canvas.height:
        canvas.alpha_composite(Image.fromarray(np.uint8(d)), (x, y))


def board():
    return Image.new('RGBA', (CELL + 2 * PAD,) * 2)


def deepen(back, front, reach=9, dark=.55):
    """Lays one layer of leaves over another, which it shades."""
    a = nd.gaussian_filter(np.roll(np.asarray(front)[..., 3].astype(np.float32), (reach, reach // 2), (0, 1)), reach) / 255
    d = np.asarray(back).astype(np.float32)
    d[..., :3] *= 1 - dark * np.clip(a * 1.3, 0, 1)[..., None]
    out = Image.fromarray(np.uint8(d))
    out.alpha_composite(front)
    return out


def twig(canvas, points, width, colour):
    d = ImageDraw.Draw(canvas)
    for i in range(len(points) - 1):
        d.line([points[i], points[i + 1]], fill=(*colour, 255), width=max(2, int(width * (1 - .7 * i / len(points)))))


def grow(x, y, angle, length, bend, step=14):
    """A gently curving stem as a list of points, with the direction at each."""
    pts = [(x, y, angle)]
    for _ in range(int(length / step)):
        angle += bend + rng.normal(0, .035)
        x += np.sin(angle) * step
        y -= np.cos(angle) * step
        pts.append((x, y, angle))
    return pts


def finish(cells, name, size=1536):
    im = Image.new('RGBA', (CELL * 2, CELL * 2))
    for i, c in enumerate(cells):
        im.paste(c.crop((PAD, PAD, PAD + CELL, PAD + CELL)), (i % 2 * CELL, i // 2 * CELL))
    im = im.resize((size, size), Image.LANCZOS)
    d = np.asarray(im).astype(np.float32)
    a = d[..., 3:] / 255
    # Spread leaf colour into the empty area so small mips do not pick up black.
    rgb, fill = d[..., :3] * a, np.zeros_like(d[..., :3])
    done = np.zeros(a.shape, np.float32)
    for s in (2, 6, 18, 60):
        w = nd.gaussian_filter(a[..., 0], s)[..., None]
        v = np.stack([nd.gaussian_filter(rgb[..., k], s) for k in range(3)], -1) / np.maximum(w, 1e-4)
        t = np.clip(w * 40, 0, 1) * (1 - done)
        fill += v * t
        done += t
    fill += (1 - done) * (rgb.sum((0, 1)) / a.sum())
    d[..., :3] = d[..., :3] * a + fill * (1 - a)
    Image.fromarray(np.uint8(np.clip(d, 0, 255))).save(OUT / name, quality=80, method=6, exact=True)
    print(name, (OUT / name).stat().st_size, 'coverage', a.mean().round(2))


def sprays_broad(name='leaf-oak.webp', hue=(.86, 1.0, .82), leaf=(46, 74), side=(5, 8)):
    """The leafy end of a branch: twigs off a stem, leaves off the twigs, in three layers that shade each other."""
    s = scan('island_tree_02', 'leaves')
    leaves = [cut(s, b, t) for b, t in (((.0, .0, .17, .42), 0), ((.16, .0, .35, .4), 0), ((.51, .0, .66, .38), 0), ((.0, .6, .2, 1), 0), ((.2, .55, .38, 1), 0), ((.4, .58, .58, 1), 0))]
    out = []
    for i in range(4):
        c = board()
        for layer in range(3):
            top, wood = board(), board()
            stem = grow(PAD + CELL / 2 + rng.normal(0, 30), PAD + CELL - 6, rng.normal((layer - 1) * .3, .12), rng.uniform(560, 760), rng.normal(0, .012))
            twig(wood, [q[:2] for q in stem], 9, (74, 62, 48))
            todo = []
            for k in range(3, len(stem), max(1, len(stem) // rng.integers(*side))):
                for way in (-1, 1):
                    x, y, a = stem[k]
                    branch = grow(x, y, a + way * rng.uniform(.45, 1.15), rng.uniform(150, 330) * (1.15 - .5 * k / len(stem)), way * rng.uniform(-.03, .015))
                    twig(wood, [q[:2] for q in branch], 5, (84, 74, 52))
                    todo += [(*q, w) for q in branch[1:] for w in (-1, 1) if rng.random() < .8] + [(*branch[-1], 0)]
            rng.shuffle(todo)
            for n, (x, y, a, w) in enumerate(todo):
                tone = .56 + .16 * layer + .34 * n / len(todo) + rng.normal(0, .07)
                warm = rng.normal(0, .06)
                stamp(top, leaves[rng.integers(len(leaves))], x, y, rng.uniform(*leaf), a + w * rng.uniform(.5, 1.3), tone, (hue[0] + warm, hue[1], hue[2] - warm), rng.uniform(.45, 1))
            wood.alpha_composite(top)
            c = deepen(c, wood)
        out.append(c)
    finish(out, name)


def sprays_locust():
    s = scan('jacaranda_tree', 'leaves')
    fronds = [cut(s, (.15, .0, 1, .48), 90), cut(s, (.0, .3, .43, .72), 90), cut(s, (.22, .56, 1, 1), -90)]
    out = []
    for i in range(4):
        c = board()
        for layer in range(3):
            top = board()
            stem = grow(PAD + CELL / 2, PAD + CELL - 6, rng.normal((layer - 1) * .35, .1), rng.uniform(430, 620), rng.normal(0, .012))
            twig(top, [q[:2] for q in stem], 8, (78, 70, 50))
            for n, k in enumerate(range(2, len(stem), 3)):
                x, y, a = stem[k]
                for way in (-1, 1):
                    stamp(top, fronds[rng.integers(3)], x, y, rng.uniform(210, 330), a + way * rng.uniform(.5, 1.2), .6 + .14 * layer + rng.uniform(0, .25), (.95 + rng.normal(0, .05), 1, .85), rng.uniform(.55, 1))
            stamp(top, fronds[rng.integers(3)], *stem[-1][:2], 260, stem[-1][2], .95)
            c = deepen(c, top)
        out.append(c)
    finish(out, 'leaf-locust.webp')


def sprays_pine():
    """Long-needled tufts along a branch that forks, denser at the tips."""
    p, f = scan('pine_tree_01', 'twig'), scan('fir_tree_01', 'twig')
    twigs = [cut(p, (.02, .03, .23, .45), 0), cut(p, (.64, .33, .95, .53), 80), cut(p, (.02, .03, .23, .45), 0), cut(f, (.3, .39, .65, .79), 0)]
    out = []
    for i in range(4):
        c = board()
        for layer in range(3):
            top = board()
            stem = grow(PAD + CELL / 2, PAD + CELL - 6, rng.normal((layer - 1) * .28, .1), rng.uniform(520, 720), rng.normal(0, .01))
            twig(top, [q[:2] for q in stem], 11, (70, 52, 38))
            tufts = [(*q, .8) for q in stem[8::4]]
            for k in range(6, len(stem), 7):
                for way in (-1, 1):
                    x, y, a = stem[k]
                    b = grow(x, y, a + way * rng.uniform(.5, .95), rng.uniform(140, 300) * (1.2 - .6 * k / len(stem)), -way * .02)
                    twig(top, [q[:2] for q in b], 6, (74, 56, 40))
                    tufts += [(*q, 1) for q in b[2::3]] + [(*b[-1], 1.1)]
            rng.shuffle(tufts)
            for n, (x, y, a, big) in enumerate(tufts):
                stamp(top, twigs[rng.integers(4)], x, y, rng.uniform(120, 185) * big, a + rng.normal(0, .5), .62 + .15 * layer + .25 * n / len(tufts), (.84, 1.02, .9), rng.uniform(.7, 1))
            c = deepen(c, top, 11, .6)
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


def sprays_longleaf():
    """Needles as long as a forearm, bursting from the twig ends in round, drooping mops. Drawn, like the loblolly's."""
    out, big = [], CELL * 3
    for i in range(4):
        im = Image.new('RGBA', (big, big))
        d = ImageDraw.Draw(im)
        tufts = [(rng.uniform(.4, .6), rng.uniform(.36, .5))] if i < 2 else [(rng.uniform(.29, .36), rng.uniform(.44, .56)), (rng.uniform(.64, .71), rng.uniform(.3, .42))]
        for tx, ty in tufts:
            d.line([(big * .5, big * .99), (big * (.5 + tx) / 2 + rng.normal(0, 24), big * (.95 + ty) / 2), (big * tx, big * ty)], fill=(104, 80, 58, 255), width=20)
        for tx, ty in tufts:
            out_dir, reach = np.arctan2(tx - .5, .95 - ty), .3 if len(tufts) == 1 else .235
            for k in range(300 if len(tufts) == 1 else 210):
                turn = rng.normal(0, 1.05); a, length = out_dir + turn, big * reach * rng.uniform(.72, 1.12)
                x, y = big * tx - np.sin(out_dir) * big * rng.uniform(0, .05), big * ty + np.cos(out_dir) * big * rng.uniform(0, .05)
                sag = rng.uniform(.05, .42)                     # the long needles bow under their own weight
                pts = [(x + np.sin(a) * length * t, y - np.cos(a) * length * t + sag * length * t * t) for t in (0, .25, .5, .75, 1)]
                hue = np.array([74, 98, 50]) * rng.uniform(.6, 1.2) * (.78 + .34 * k / 300) + rng.normal(0, 7, 3)
                d.line(pts, fill=tuple(int(v) for v in np.clip(hue, 0, 255)) + (255,), width=int(rng.integers(7, 12)), joint='curve')
        out.append(im.resize((CELL, CELL), Image.LANCZOS))
    finish(out, 'leaf-longleaf.webp')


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


if '--trees-only' in sys.argv:
    pass
elif SET == 'georgia':
    sprays_loblolly()
    sprays_magnolia()
    sprays_azalea()
elif SET == 'longleaf':
    sprays_longleaf()
else:
    sprays_broad()
    sprays_locust()
    sprays_pine()

# --------------------------------------------------------------------- trees
raw, src = (RAW / 'trees.bin').read_bytes(), json.loads((RAW / 'trees.json').read_text())
#            sprays, size in metres, how far apart from the skeleton's own leaf cards
PLAN = {'pine-a': (6200, .8, .4), 'pine-b': (5200, .72, .4), 'elm-a': (6400, .82, .7), 'elm-b': (4800, .85, .65), 'cottonwood': (7400, .86, .75),
        'loblolly-a': (4300, .74, .45), 'loblolly-b': (4600, .74, .45), 'loblolly-c': (4200, .66, .4), 'longleaf-a': (2300, 1.2, .3), 'longleaf-b': (2300, 1.2, .3), 'longleaf-c': (1900, 1.1, .28), 'magnolia': (3800, .95, .4),
        'hardwood-a': (7600, 1.0, .75), 'hardwood-b': (6400, .95, .7), 'live-oak': (9500, 1.1, .75), 'dogwood': (1100, .6, .35),
        'cottonwood-fork': (6400, .98, .75), 'cottonwood-tall': (6000, .98, .75), 'cottonwood-lean': (4800, .98, .75), 'cottonwood-broad': (9200, .92, 1.1), 'cottonwood-vase': (8000, .92, 1.1),
        'azalea-pink': (420, .48, .1), 'azalea-magenta': (420, .48, .1), 'azalea-white': (420, .48, .1)}
# Leaf picture and colour for kinds the engine has no texture of its own for.
LOOK = {'loblolly': dict(leaf='leaf-loblolly', trunk='pine', barkTint=[1.05, 1.35, 1.6], tint=[1.0, 1.04, .86]), 'longleaf': dict(leaf='leaf-longleaf', trunk='pine', barkTint=[1.12, 1.2, 1.3], tint=[.43, .52, .45]), 'magnolia': dict(leaf='leaf-magnolia', trunk='oak', tint=[.5, .66, .42]),
        'cottonwood': dict(tint=[1.0, 1.02, .78], barkTint=[.58, .52, .46]),
        **dict.fromkeys(('cottonwood-broad', 'cottonwood-vase'), dict(tint=[1.2, 1.2, .8])),
        'azalea': dict(leaf='leaf-azalea', trunk='oak', tint=[.95, .92, .92])}
FLOWER = {'dogwood': 2, 'azalea-pink': 0, 'azalea-magenta': 1, 'azalea-white': 2}
KIND = {'elm-b': 'locust', **dict.fromkeys(('cottonwood-fork', 'cottonwood-tall', 'cottonwood-lean', 'cottonwood-broad', 'cottonwood-vase'), 'oak')}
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
    pine = t['kind'] in ('pine', 'loblolly', 'longleaf')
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
    if t['kind'] == 'cottonwood':                        # these lean, so the crown is off to one side of the foot
        mid[[0, 2]] = c[:, [0, 2]].mean(0)
    r90 = np.percentile(np.hypot(c[:, 0] - mid[0], c[:, 2] - mid[2]), 90)
    print(t['id'], 'crown from', low.round(1), 'radius', r90.round(1), 'middle', mid.round(1))
    rel = (c - mid) / [r90, (high - low) / 2, r90]
    away = (c - mid) * [1, 0, 1]
    away /= np.maximum(.2, np.linalg.norm(away, axis=1, keepdims=True))
    up = away * (1.0 if pine else .55) + rng.normal(0, .5 if pine else .75, (count, 3)) + [0, .25 if pine else .15, 0]       # the way the spray grows
    up /= np.linalg.norm(up, axis=1, keepdims=True)
    side = np.cross(up, rng.normal(0, .8, (count, 3)) + [0, 1.2 if pine else .15, 0])
    if t['id'].startswith('azalea'):                     # flowers face outward
        up = np.cross(d + rng.normal(0, .35, d.shape), rng.normal(0, 1, d.shape))
        up /= np.linalg.norm(up, axis=1, keepdims=True)
        side = np.cross(up, d)
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    s = size * rng.uniform(.55, 1.3, count)
    # Shade: dark in the heart of the crown and underneath, bright on the skin.
    depth = np.clip(np.linalg.norm(rel, axis=1), 0, 1)
    ao = np.clip(.36 + .6 * depth ** 1.5 + .14 * rel[:, 1] + rng.normal(0, .1, count), .24, 1)
    rec = np.zeros(count, dtype=[('c', '<i2', 3), ('u', 'i1', 3), ('s', 'i1', 3), ('size', 'u1'), ('cell', 'u1'), ('ao', 'u1'), ('pad', 'u1')])
    rec['c'], rec['u'], rec['s'] = np.round(c * 1000), np.round(up * 127), np.round(side * 127)
    cell = rng.integers(4, size=count)
    if t['id'] in FLOWER:
        cell = np.where(rng.uniform(size=count) < .8, FLOWER[t['id']], 3)
    rec['size'], rec['cell'], rec['ao'] = np.round(s * 100), cell, np.round(ao * 255)
    at = len(blob)
    blob.extend(rec.tobytes())
    meta.append(dict(id=t['id'], kind=KIND.get(t['id'], t['kind']), height=t['height'], bark=bark, sprays=dict(offset=at, length=count),
                     **{**LOOK.get(t['kind'], {}), **LOOK.get(t['id'], {})}, crown=[round(float(v), 2) for v in (mid[1], r90, (high - low) / 2, *(mid[[0, 2]] if t['kind'] == 'cottonwood' else ()))]))
NAME = 'trees' if SET == 'high-desert' else f'trees-{SET}'
(OUT / f'{NAME}.json').write_text(json.dumps(meta, separators=(',', ':')))
(OUT / f'{NAME}.b64.txt').write_text(base64.b64encode(blob).decode())
print('trees', len(blob))
