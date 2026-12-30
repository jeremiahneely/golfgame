"""Draws the picture that the brush of the high desert is made of: public/assets/brush-desert.webp.

    python tools/bake-desert-brush.py        (needs numpy, pillow and scipy)

Sage, saltbush and chamisa, laid out as the links gorse is (tools/bake-links-gorse.py), so the game builds its bushes the same way.
Six squares, three across. Top: two sprays of sage, small grey leaves along fine stems, and a solid mass of them for the body of a bush.
Bottom: chamisa, thin upright wands, first bare of flower, then with its yellow heads, then as a mass in flower. All of it is drawn here.
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

OUT = Path(__file__).resolve().parent.parent / 'public/assets/brush-desert.webp'
CELL, KEEP = 1024, 512          # drawn at twice the size it is kept at. A square is some 0.8 m of bush
TWIG = np.array([112, 94, 72])
SAGE = [np.array(c) for c in ([128, 138, 104], [146, 154, 122], [164, 168, 136], [108, 118, 86])]
CHAMISA = [np.array(c) for c in ([120, 136, 82], [138, 154, 94], [158, 168, 108], [102, 118, 70])]
GOLD = [np.array(c) for c in ([232, 186, 28], [244, 204, 44], [208, 158, 24])]


def ink(c, k=1.0):
    return (*(int(v) for v in np.clip(np.asarray(c) * k, 0, 255)), 255)


def leaf(d, x, y, angle, long, wide, tone, light):
    """A small blunt leaf from its stalk at (x, y), one half catching more light than the other."""
    along, side = np.array([np.sin(angle), -np.cos(angle)]), np.array([np.cos(angle), np.sin(angle)])
    base = np.array([x, y])
    edge = lambda s: [tuple(base + along * long * t + side * s * wide * w) for t, w in ((0, 0), (.25, .65), (.65, 1), (.9, .75), (1, 0))]
    d.polygon(edge(1) + [tuple(base)], fill=ink(tone, light * 1.1))
    d.polygon(edge(-1) + [tuple(base)], fill=ink(tone, light * .86))


def heads(d, r, x, y, light, size=1.):
    """A flat cluster of chamisa's small yellow flowers."""
    for _ in range(34):
        px, py, s = x + r.normal(0, 17 * size), y + r.normal(0, 10 * size), size * r.uniform(4.5, 7.5)
        d.ellipse([px - s, py - s, px + s, py + s], fill=ink(GOLD[r.integers(3)], min(1.15, .55 + .55 * light) * r.uniform(.85, 1.15)))


def sage(d, r, x, y, angle, long, light, bloom, size=1.):
    """A fine stem crowded with little leaves, with a few side shoots."""
    def stem(x, y, angle, long, deep):
        bend, n = r.normal(0, .4), max(4, int(long / (15 * size)))
        for i in range(n):
            t = i / (n - 1)
            a = angle + bend * t
            nx, ny = x + np.sin(a) * long / n, y - np.cos(a) * long / n
            d.line([(x, y), (nx, ny)], fill=ink(TWIG, .5 + .55 * light), width=max(2, int(5 * size * (1 - t))))
            x, y = nx, ny
            for way in (-1, 1):
                leaf(d, x, y, a + way * r.uniform(.25, 1.1), size * r.uniform(24, 40), size * r.uniform(5, 8), SAGE[r.integers(4)], min(1.2, light * (.7 + .45 * t)) * r.uniform(.84, 1.16))
            if not deep and i % 3 == 1:
                stem(x, y, a + r.choice([-1, 1]) * r.uniform(.5, 1.0), long * .4, 1)
        leaf(d, x, y, angle + bend, size * 34, size * 7, SAGE[2], min(1.2, light * 1.15))
    stem(x, y, angle, long, 0)


def chamisa(d, r, x, y, angle, long, light, bloom, size=1.):
    """A wand with thin leaves held close to it, and now and then a head of flowers at its tip."""
    bend, n = r.normal(0, .25), max(6, int(long / (13 * size)))
    for i in range(n):
        t = i / (n - 1)
        a = angle + bend * t
        nx, ny = x + np.sin(a) * long / n, y - np.cos(a) * long / n
        d.line([(x, y), (nx, ny)], fill=ink(CHAMISA[3], .55 + .6 * light), width=max(3, int(6 * size * (1 - t))))
        x, y = nx, ny
        for way in (-1, 1):
            leaf(d, x, y, a + way * r.uniform(.2, .75), size * r.uniform(36, 62), size * r.uniform(3.4, 5), CHAMISA[r.integers(4)], min(1.2, light * (.7 + .45 * t)) * r.uniform(.85, 1.15))
    if r.random() < bloom:
        heads(d, r, x, y, light, size)


def pile(layers, gloom=1.):
    """Lays sheets of shoots over one another, each throwing a soft shadow on those behind it."""
    rgb, a = np.zeros((CELL, CELL, 3), np.float32), np.zeros((CELL, CELL), np.float32)
    for draw in layers:
        im = Image.new('RGBA', (CELL, CELL))
        draw(ImageDraw.Draw(im))
        p = np.asarray(im).astype(np.float32)
        on = p[..., 3] / 255
        rgb *= (1 - .55 * gloom * np.clip(nd.shift(nd.gaussian_filter(on, 13 * gloom), (16 * gloom, -7 * gloom), order=0) * 1.25, 0, 1))[..., None]
        rgb = rgb * (1 - on[..., None]) + p[..., :3] * on[..., None]
        a = np.maximum(a, on)
    return rgb, a


def spray(seed, shoot, bloom):
    r = np.random.default_rng(seed)
    # A ragged clump whose top is a handful of shoulders, narrower above than below, as the card it goes on is.
    lobes = [(r.uniform(.28, .72), r.uniform(.6, .86), r.uniform(.1, .18)) for _ in range(6)] + [(.5, .74, .24)]
    top = lambda x: max(h * np.exp(-(((x - c) / w) ** 2) * .55) for c, h, w in lobes) * np.clip(5 * min(x, 1 - x) - .5, 0, 1)
    layers = []
    for k in range(6):
        todo = []
        for _ in range(22 if shoot is sage else 28):
            x = float(np.clip(r.normal(.5, .17), .2, .8))
            tip = top(x) * (1 - .1 * k) * r.uniform(.62, 1.02)
            long = r.uniform(170, 290)
            lean = (x - .5) * 1.8 + r.normal(0, .35)
            foot = max(.03, tip - long * np.cos(lean) / CELL)
            todo.append((x - np.sin(lean) * long * .5 / CELL, foot, lean, long, float(np.clip(.4 + .6 * tip + .06 * k + r.normal(0, .12), .25, 1.12))))
        todo.sort(key=lambda s: -s[1])
        layers.append(lambda d, todo=todo, k=k: [shoot(d, r, x * CELL, CELL * (1 - y), a, l, li, bloom * (.25 + k / 5)) for x, y, a, l, li in todo])
    rgb, a = pile(layers, .8)
    edge = np.ones((CELL, CELL)); edge[:10] = edge[-10:] = 0; edge[:, :10] = edge[:, -10:] = 0
    return rgb, a * edge


def mass(seed, shoot, bloom):
    """The body of a bush from above, laid out flat: its top in the middle, and the ground all round."""
    r = np.random.default_rng(seed)
    layers = [lambda d: d.rectangle([0, 0, CELL, CELL], fill=ink((SAGE if shoot is sage else CHAMISA)[3], .62))]
    for k in range(6):
        todo = []
        for _ in range(190 if shoot is sage else 240):
            x, y = r.uniform(-.02, 1.02, 2) * CELL
            out = np.hypot(x - CELL / 2, y - CELL / 2) / (CELL / 2)
            up = np.arctan2(CELL / 2 - x, y - CELL / 2) if out > .12 else r.uniform(-3.1, 3.1)
            todo.append((out, x, y, up + r.normal(0, .8), r.uniform(80, 150), .5 + .08 * k + r.uniform(0, .25)))
        todo.sort(key=lambda s: s[0])
        layers.append(lambda d, todo=todo, k=k: [shoot(d, r, x, y, a, l, li, bloom * (k / 5) ** 2, .62) for _, x, y, a, l, li in todo])
    return pile(layers, .5)


def shrink(rgb, a):
    """Halves a square, then spreads the leaf colour into its empty parts, so small copies pick up no black edge."""
    half = lambda v: v.reshape(KEEP, 2, KEEP, 2, -1).mean((1, 3))
    a = half(a[..., None])
    rgb = half(rgb)
    fill, done = np.zeros_like(rgb), np.zeros_like(a)
    for s in (2, 8, 30, 90):
        w = nd.gaussian_filter(a[..., 0], s)[..., None]
        v = np.dstack([nd.gaussian_filter(rgb[..., k], s) for k in range(3)]) / np.maximum(w, 1e-3)
        t = np.clip(w * 30, 0, 1) * (1 - done)
        fill, done = fill + v * t, done + t
    fill += (1 - done) * rgb.sum((0, 1)) / a.sum()
    return np.dstack([rgb + fill * (1 - a), a * 255])


squares = [spray(5, sage, 0), spray(11, sage, 0), mass(3, sage, 0), spray(23, chamisa, 0), spray(31, chamisa, .7), mass(7, chamisa, .5)]
cells = [shrink(*s) for s in squares]
out = np.vstack([np.hstack(cells[:3]), np.hstack(cells[3:])])
Image.fromarray(np.uint8(np.clip(out, 0, 255))).save(OUT, quality=82, method=6, exact=True)
print(OUT.name, OUT.stat().st_size, 'cover', [round(float(c[..., 3].mean() / 255), 2) for c in cells])
