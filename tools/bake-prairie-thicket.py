"""Draws the picture that the thickets of the prairie are made of: public/assets/thicket-prairie.webp.

    python tools/bake-prairie-thicket.py        (needs numpy, pillow and scipy)

Sandhill plum and sumac, laid out as the links gorse is (tools/bake-links-gorse.py), so the game builds its bushes the same way.
Six squares, three across. Top: two sprays of plum, narrow leaves along dark twigs, and a solid mass of them for the body of a bush.
Bottom: the same for sumac, long leaves of paired leaflets, a few turning red, with its dark red seed heads. All of it is drawn here.
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

OUT = Path(__file__).resolve().parent.parent / 'public/assets/thicket-prairie.webp'
CELL, KEEP = 1024, 512          # drawn at twice the size it is kept at. A square is some 0.8 m of bush
TWIG = np.array([74, 56, 40])
PLUM = [np.array(c) for c in ([76, 92, 48], [92, 108, 56], [110, 122, 68], [62, 78, 42])]
SUMAC = [np.array(c) for c in ([70, 90, 42], [88, 104, 48], [106, 116, 56], [58, 76, 38])]
TURNED = [np.array(c) for c in ([150, 62, 36], [168, 98, 38], [124, 46, 34])]
SEED = np.array([112, 34, 30])


def ink(c, k=1.0):
    return (*(int(v) for v in np.clip(np.asarray(c) * k, 0, 255)), 255)


def leaf(d, x, y, angle, long, wide, tone, light):
    """A pointed leaf from its stalk at (x, y): one half catches more light than the other, with a pale midrib."""
    along, side = np.array([np.sin(angle), -np.cos(angle)]), np.array([np.cos(angle), np.sin(angle)])
    base = np.array([x, y])
    edge = lambda s: [tuple(base + along * long * t + side * s * wide * w) for t, w in ((0, 0), (.2, .8), (.45, 1), (.72, .72), (1, 0))]
    d.polygon(edge(1) + [tuple(base)], fill=ink(tone, light * 1.1))
    d.polygon(edge(-1) + [tuple(base)], fill=ink(tone, light * .84))
    d.line([tuple(base), tuple(base + along * long * .85)], fill=ink(tone, light * 1.35), width=2)


def plum(d, r, x, y, angle, long, light, red, size=1.):
    """A twig with leaves turn and turn about, and a tuft at its tip."""
    bend, n = r.normal(0, .35), max(6, int(long / (20 * size)))
    for i in range(n):
        t = i / (n - 1)
        a = angle + bend * t
        nx, ny = x + np.sin(a) * long / n, y - np.cos(a) * long / n
        d.line([(x, y), (nx, ny)], fill=ink(TWIG, .55 + .6 * light), width=max(2, int(6 * size * (1 - t))))
        x, y = nx, ny
        for way in ((-1, 1) if i == n - 1 or r.random() < .55 else ((-1,) if i % 2 else (1,))):
            tone = TURNED[r.integers(3)] if r.random() < red else PLUM[r.integers(4)]
            leaf(d, x, y, a + way * r.uniform(.35, 1.25), size * r.uniform(34, 56), size * r.uniform(8, 12.5), tone, min(1.2, light * (.7 + .45 * t)) * r.uniform(.85, 1.15))
    leaf(d, x, y, angle + bend, size * 44, size * 10, PLUM[2], min(1.2, light * 1.1))


def sumac(d, r, x, y, angle, long, light, red, size=1.):
    """A compound leaf: leaflets in pairs down a reddish stalk that droops toward its end."""
    droop, n = r.normal(0, .55), max(4, int(long / (30 * size)))
    turned = r.random() < red
    base = SUMAC[r.integers(4)]
    for i in range(n):
        t = i / (n - 1)
        a = angle + droop * t * t
        nx, ny = x + np.sin(a) * long / n, y - np.cos(a) * long / n
        d.line([(x, y), (nx, ny)], fill=ink([112, 62, 44], .5 + .6 * light), width=max(2, int(5 * size * (1 - t))))
        x, y = nx, ny
        for way in (-1, 1):
            tone = TURNED[r.integers(3)] if turned or r.random() < red * .25 else base
            leaf(d, x, y, a + way * r.uniform(.7, 1.15), size * r.uniform(54, 76) * (1 - .25 * t), size * r.uniform(9, 13), tone, min(1.2, light * (.75 + .4 * t)) * r.uniform(.88, 1.12))
    leaf(d, x, y, angle + droop, size * 58, size * 11, base, min(1.2, light * 1.15))


def seeds(d, r, x, y, size=1.):
    """A cone of small dark red fruit that stands up out of the leaves."""
    for _ in range(140):
        t = r.random()
        px, py, s = x + r.normal(0, 17 * size * (1 - t) + 3), y - t * 92 * size, size * r.uniform(4, 6.5)
        d.ellipse([px - s, py - s, px + s, py + s], fill=ink(SEED, r.uniform(.6, 1.35)))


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


def spray(seed, kind, red, heads=0):
    r = np.random.default_rng(seed)
    shoot = plum if kind == 'plum' else sumac
    # A ragged clump whose top is a handful of shoulders, narrower above than below, as the card it goes on is.
    lobes = [(r.uniform(.28, .72), r.uniform(.6, .86), r.uniform(.1, .18)) for _ in range(6)] + [(.5, .74, .24)]
    top = lambda x: max(h * np.exp(-(((x - c) / w) ** 2) * .55) for c, h, w in lobes) * np.clip(5 * min(x, 1 - x) - .5, 0, 1)
    layers = []
    for k in range(6):
        todo = []
        for _ in range(30 if kind == 'plum' else 17):
            x = float(np.clip(r.normal(.5, .17), .2, .8))
            tip = top(x) * (1 - .1 * k) * r.uniform(.62, 1.02)
            long = r.uniform(150, 260)
            lean = (x - .5) * 2.0 + r.normal(0, .4)
            foot = max(.03, tip - long * np.cos(lean) / CELL)
            todo.append((x - np.sin(lean) * long * .5 / CELL, foot, lean, long, float(np.clip(.4 + .6 * tip + .06 * k + r.normal(0, .12), .25, 1.12))))
        todo.sort(key=lambda s: -s[1])
        layers.append(lambda d, todo=todo: [shoot(d, r, x * CELL, CELL * (1 - y), a, l, li, red) for x, y, a, l, li in todo])
    if heads:
        layers.append(lambda d: [seeds(d, r, x * CELL, CELL * (1 - top(x) * .84)) for x in r.uniform(.36, .66, heads)])
    rgb, a = pile(layers)
    edge = np.ones((CELL, CELL)); edge[:10] = edge[-10:] = 0; edge[:, :10] = edge[:, -10:] = 0
    return rgb, a * edge


def mass(seed, kind, red, heads=0):
    """The body of a bush from above, laid out flat: its top in the middle, and the ground all round."""
    r = np.random.default_rng(seed)
    shoot, count = (plum, 300) if kind == 'plum' else (sumac, 170)
    layers = [lambda d: d.rectangle([0, 0, CELL, CELL], fill=ink([50, 62, 30]))]
    for k in range(6):
        todo = []
        for _ in range(count):
            x, y = r.uniform(-.02, 1.02, 2) * CELL
            out = np.hypot(x - CELL / 2, y - CELL / 2) / (CELL / 2)
            up = np.arctan2(CELL / 2 - x, y - CELL / 2) if out > .12 else r.uniform(-3.1, 3.1)
            todo.append((out, x, y, up + r.normal(0, .8), r.uniform(70, 130), .5 + .08 * k + r.uniform(0, .25)))
        todo.sort(key=lambda s: s[0])
        layers.append(lambda d, todo=todo: [shoot(d, r, x, y, a, l, li, red, .62) for _, x, y, a, l, li in todo])
    if heads:
        layers.append(lambda d: [seeds(d, r, *(r.uniform(.2, .8, 2) * CELL), .55) for _ in range(heads)])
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


squares = [spray(5, 'plum', .03), spray(11, 'plum', .05), mass(3, 'plum', .03), spray(23, 'sumac', .08), spray(31, 'sumac', .12, 3), mass(7, 'sumac', .09, 9)]
cells = [shrink(*s) for s in squares]
out = np.vstack([np.hstack(cells[:3]), np.hstack(cells[3:])])
Image.fromarray(np.uint8(np.clip(out, 0, 255))).save(OUT, quality=82, method=6, exact=True)
print(OUT.name, OUT.stat().st_size, 'cover', [round(float(c[..., 3].mean() / 255), 2) for c in cells])
