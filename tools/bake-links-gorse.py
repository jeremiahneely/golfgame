"""Draws the picture that the gorse of the Scottish links is made of: public/assets/gorse-links.webp.

    python tools/bake-links-gorse.py        (needs numpy, pillow and scipy)

Six squares, three across. Top: two green sprays of spiny shoots, and a solid mass of shoots for the body of a bush. Bottom: a spray
with some flowers, one thick with them, and a mass in flower. All of it is drawn here, spine by spine and petal by petal, so nobody
else's picture is in it.
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

OUT = Path(__file__).resolve().parent.parent / 'public/assets/gorse-links.webp'
CELL, KEEP = 1024, 512          # drawn at twice the size it is kept at. A square is some 0.8 m of bush
DEEP, GREEN, NEW = np.array([22, 29, 17]), np.array([58, 74, 36]), np.array([128, 142, 72])
PETAL, GOLD, SHADE = np.array([255, 226, 62]), np.array([244, 200, 34]), np.array([168, 132, 22])


def ink(c, k=1.0):
    return (*(int(v) for v in np.clip(np.asarray(c) * k, 0, 255)), 255)


def shoot(d, r, x, y, angle, long, wide, light, flower, size=1.):
    """A shoot: a stem bristling with long spines, fresh green at the tip, its flowers crowded below that."""
    bend, n = r.normal(0, .3), max(9, int(long / 5.5))
    warm = r.uniform(-1, 1) * np.array([7, 2, -5])
    blooms = []
    for i in range(n):
        t = i / (n - 1)
        a = angle + bend * t
        x, y = x + np.sin(a) * long / n, y - np.cos(a) * long / n
        body = DEEP + (GREEN + warm - DEEP) * min(1, light * (.55 + .6 * t))
        tone = body + (NEW - body) * np.clip(light * 1.3 - .35, 0, 1) * t ** 1.5
        d.line([(x, y), (x - np.sin(a) * long / n, y + np.cos(a) * long / n)], fill=ink(tone, .8), width=5 if size == 1 else 3)
        for way in (-1, 1, r.choice([-1, 1])):
            b, l = a + way * r.uniform(.3, 1.15), wide * r.uniform(.6, 1.15) * (1 - .5 * t * t)
            d.line([(x, y), (x + np.sin(b) * l, y - np.cos(b) * l)], fill=ink(tone, r.uniform(.78, 1.2) * (1.12 if np.cos(b) > .3 else .78)), width=2 if size < 1 else 3 if r.random() < .7 else 4)
        if flower and .22 < t < .93 and r.random() < flower:
            for _ in range(r.integers(1, 4)):
                blooms.append((x + r.normal(0, wide * .42), y + r.normal(0, wide * .35), size * r.uniform(5.5, 9)))
    d.line([(x, y), (x + np.sin(a) * wide * .8, y - np.cos(a) * wide * .8)], fill=ink(tone, 1.15), width=3)
    # A pea flower: a dark throat, two wings and a bright standard over them.
    for px, py, s in blooms:
        k, tilt = r.uniform(.82, 1.06) * (.62 + .42 * min(1, light)), r.uniform(-.5, .5) * s
        d.ellipse([px - s * .8, py - s * .2, px + s * .8, py + s], fill=ink(SHADE, k))
        d.ellipse([px - s + tilt, py - s * .5, px + s * .3 + tilt, py + s * .55], fill=ink(GOLD, k))
        d.ellipse([px - s * .7 - tilt * .4, py - s, px + s * .9 - tilt * .4, py + s * .25], fill=ink(PETAL, k))


def pile(size, layers, gloom=1.):
    """Lays sheets of shoots over one another, each throwing a soft shadow on those behind it."""
    rgb, a = np.zeros((size, size, 3), np.float32), np.zeros((size, size), np.float32)
    for draw in layers:
        im = Image.new('RGBA', (size, size))
        draw(ImageDraw.Draw(im))
        p = np.asarray(im).astype(np.float32)
        on = p[..., 3] / 255
        rgb *= (1 - .62 * gloom * np.clip(nd.shift(nd.gaussian_filter(on, 13 * gloom), (16 * gloom, -7 * gloom), order=0) * 1.25, 0, 1))[..., None]
        rgb = rgb * (1 - on[..., None]) + p[..., :3] * on[..., None]
        a = np.maximum(a, on)
    return rgb, a


def spray(seed, flower):
    r = np.random.default_rng(seed)
    # A ragged clump: its top is a handful of shoulders, so that no two of them make a fan.
    lobes = [(r.uniform(.2, .8), r.uniform(.6, .9), r.uniform(.12, .2)) for _ in range(6)] + [(.5, .8, .24)]
    top = lambda x: max(h * np.exp(-(((x - c) / w) ** 2) * .55) for c, h, w in lobes) * np.clip(6 * min(x, 1 - x) - .5, 0, 1)
    layers = []
    for k in range(7):
        todo = []
        for _ in range(38):
            x = float(np.clip(r.normal(.5, .19), .15, .85) + r.normal(0, .015))
            tip = top(x) * (1 - .1 * k) * r.uniform(.62, 1.04)
            long = r.uniform(120, 230)
            lean = (x - .5) * 1.5 + r.normal(0, .3)
            foot = max(.035, tip - long * np.cos(lean) / CELL)
            todo.append((x - np.sin(lean) * long * .5 / CELL, foot, lean, long, r.uniform(17, 27), np.clip(.12 + .75 * tip + .045 * k + r.normal(0, .12), .05, 1.1)))
        todo.sort(key=lambda s: -s[1])
        layers.append(lambda d, todo=todo: [shoot(d, r, x * CELL, CELL * (1 - y), a, l, w, li, flower * min(1, .25 + y * 1.6)) for x, y, a, l, w, li in todo])
    rgb, a = pile(CELL, layers)
    edge = np.ones((CELL, CELL)); edge[:10] = edge[-10:] = 0; edge[:, :10] = edge[:, -10:] = 0
    return rgb, a * edge


def mass(seed, flower):
    """The body of a bush from above, laid out flat: its top in the middle, and the ground all round. Every shoot points up the bush."""
    r = np.random.default_rng(seed)
    layers = [lambda d: d.rectangle([0, 0, CELL, CELL], fill=ink(GREEN, .5))]
    for k in range(7):
        todo = []
        for _ in range(430):
            x, y = r.uniform(-.02, 1.02, 2) * CELL
            out = np.hypot(x - CELL / 2, y - CELL / 2) / (CELL / 2)
            up = np.arctan2(CELL / 2 - x, y - CELL / 2) if out > .12 else r.uniform(-3.1, 3.1)
            todo.append((out, x, y, up + r.normal(0, .5), r.uniform(48, 88), r.uniform(8, 13), .36 + .07 * k + r.uniform(0, .25)))
        # The higher on the bush, the later: each row hangs over the feet of the one above it.
        todo.sort(key=lambda s: s[0])
        layers.append(lambda d, todo=todo, k=k: [shoot(d, r, x, y, a, l, w, li, flower * (.45 + .09 * k), .55) for _, x, y, a, l, w, li in todo])
    return pile(CELL, layers, .45)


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


squares = [spray(5, 0), spray(11, 0), mass(3, 0), spray(23, .3), spray(31, .85), mass(7, .75)]
cells = [shrink(*s) for s in squares]
out = np.vstack([np.hstack(cells[:3]), np.hstack(cells[3:])])
Image.fromarray(np.uint8(np.clip(out, 0, 255))).save(OUT, quality=82, method=6, exact=True)
print(OUT.name, OUT.stat().st_size, 'cover', [round(float(c[..., 3].mean() / 255), 2) for c in cells])
