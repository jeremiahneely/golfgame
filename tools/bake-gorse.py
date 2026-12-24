"""Draws the picture that gorse bushes are made of: public/assets/gorse.webp.

    python tools/bake-gorse.py

Four squares. Top: two plain sprays of spiny shoots. Bottom left: a spray in flower. Bottom right: a solid mass of shoots
that repeats, for the body of the bush. All of it is drawn here, spine by spine, so nobody else's picture is in it.
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

OUT = Path(__file__).resolve().parent.parent / 'public/assets/gorse.webp'
CELL, SIZE = 1024, 1024          # drawn at twice the size it is kept at
rng = np.random.default_rng(41)
DEEP, GREEN, NEW = np.array([29, 33, 20]), np.array([66, 77, 42]), np.array([126, 132, 76])
PETAL, SHADE = np.array([238, 190, 38]), np.array([190, 134, 24])


def ink(c, k=1.0):
    return (*np.uint8(np.clip(c * k, 0, 255)), 255)


def shoot(d, x, y, angle, long, wide, light, flower=0.0):
    """One bottlebrush of a shoot: a stem hidden in spines, paler toward its tip."""
    bend, n = rng.normal(0, .25), max(8, int(long / 2.6))
    for i in range(n):
        t = i / (n - 1)
        a = angle + bend * t
        x, y = x + np.sin(a) * long / n, y - np.cos(a) * long / n
        body = DEEP + (GREEN - DEEP) * min(1, light + .25 * t)
        tone = body + (NEW - body) * max(0, light * 1.25 - .45) * t
        for way in (-1, 1):
            for _ in range(2):
                b, l = a + way * rng.uniform(.35, 1.25), wide * rng.uniform(.55, 1.1) * (1 - .55 * t * t)
                # The sun is above, so spines on the upper side are lighter.
                d.line([(x, y), (x + np.sin(b) * l, y - np.cos(b) * l)], fill=ink(tone, rng.uniform(.72, 1.15) * (1.1 if np.cos(b) > .2 else .8)), width=2 if rng.random() < .6 else 3)
        if flower and t > .3 and rng.random() < flower:
            for _ in range(3):
                r, px, py = rng.uniform(2.6, 5), x + rng.normal(0, wide * .4), y + rng.normal(0, wide * .4)
                d.ellipse([px - r, py - r * .8, px + r, py + r * .8], fill=ink(PETAL if rng.random() < .75 else SHADE, rng.uniform(.88, 1.05)))
    d.line([(x, y), (x + np.sin(a) * wide * .7, y - np.cos(a) * wide * .7)], fill=ink(tone, 1.1), width=3)


def spray(flower=0.0):
    im = Image.new('RGBA', (CELL, CELL))
    d = ImageDraw.Draw(im)
    foot = np.array([CELL / 2, CELL - 14.])
    for _ in range(9):                          # wood
        a = rng.uniform(-.8, .8)
        d.line([tuple(foot), tuple(foot + [np.sin(a) * 520, -np.cos(a) * 520])], fill=(58, 48, 36, 255), width=7)
    todo = []
    for _ in range(620):
        a, r = rng.normal(0, .6), CELL * .74 * np.sqrt(rng.uniform(.02, 1))
        a = np.clip(a, -.98, .98)
        r *= 1 - .24 * abs(a)
        todo.append((r, a))
    # Inner shoots first and darkest; outer ones lie over them in the light.
    for r, a in sorted(todo):
        x, y = foot + [np.sin(a) * r * .92, -np.cos(a) * r]
        light = np.clip(.12 + .95 * (r / (CELL * .74)) ** 1.3 + rng.normal(0, .12), 0, 1)
        shoot(d, x, y, a * .9 + rng.normal(0, .3), rng.uniform(55, 115), rng.uniform(9, 15), light, flower if r > CELL * .3 else 0)
    # Nothing may touch the edge of its square, or a neighbour would show through.
    m = np.asarray(im).copy()
    m[:8], m[:, :8], m[:, -8:] = 0, 0, 0
    return Image.fromarray(m)


def mass():
    big = Image.new('RGB', (CELL * 3, CELL * 3), ink(DEEP, .8)[:3])
    d = ImageDraw.Draw(big)
    todo = [(rng.uniform(0, 1), rng.uniform(0, CELL), rng.uniform(0, CELL), rng.normal(0, .7), rng.uniform(55, 105), rng.uniform(9, 15), rng.integers(1 << 30)) for _ in range(2600)]
    for light, x, y, a, l, w, seed in sorted(todo):
        for ox in (0, 1, 2):
            for oy in (0, 1, 2):
                if not (CELL - 260 < x + ox * CELL < 2 * CELL + 260 and CELL - 260 < y + oy * CELL < 2 * CELL + 260):
                    continue
                globals()['rng'] = np.random.default_rng(seed)     # the same shoot on both sides of the seam
                shoot(d, x + ox * CELL, y + oy * CELL, a, l, w, .05 + .8 * light)
    return big.crop((CELL, CELL, CELL * 2, CELL * 2)).convert('RGBA')


sheet = Image.new('RGBA', (CELL * 2, CELL * 2))
for i, cell in enumerate([spray(), spray(), spray(.2), mass()]):
    sheet.paste(cell, (i % 2 * CELL, i // 2 * CELL))
# Premultiply while shrinking, then spread the leaf colour into the empty parts, so small copies pick up no black edge.
p = np.asarray(sheet).astype(np.float32)
p[..., :3] *= p[..., 3:] / 255
p = np.dstack([np.asarray(Image.fromarray(p[..., k]).resize((SIZE, SIZE), Image.BOX)) for k in range(4)])
a, rgb, fill, done = p[..., 3:] / 255, p[..., :3], np.zeros_like(p[..., :3]), 0
for r in (2, 8, 30):
    w = nd.gaussian_filter(a[..., 0], r)[..., None]
    v = np.dstack([nd.gaussian_filter(rgb[..., k], r) for k in range(3)]) / np.maximum(w, 1e-3)
    t = np.clip(w * 30, 0, 1) * (1 - done)
    fill, done = fill + v * t, done + t
fill += (1 - done) * rgb.sum((0, 1)) / a.sum()
out = np.dstack([rgb + fill * (1 - a), p[..., 3]])
Image.fromarray(np.uint8(np.clip(out, 0, 255))).save(OUT, quality=82, method=6, exact=True)
print(OUT.name, OUT.stat().st_size, 'cover', a.mean().round(2))
