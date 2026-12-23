"""Grows the plants of Arizona's Sonoran desert as a tree set of their own, in the format of bake-foliage.py.

    python tools/bake-sonoran.py

Writes leaf-paloverde.webp, skin-saguaro.webp, trees-sonoran.json and trees-sonoran.b64.txt. Everything is drawn here: no scan or
photograph is used. Heights and crown sizes must match src/course/treeSpecs.ts.
"""
import base64, json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

OUT = Path(__file__).resolve().parent.parent / 'public/assets'
CELL = 512
rng = np.random.default_rng(1986)


def paloverde_sprays():
    """Green twigs, fine as wire, that carry leaflets a few millimetres long: a crown the sky shows through."""
    im = Image.new('RGBA', (CELL * 2, CELL * 2))
    for i in range(4):
        big = CELL * 3
        c = Image.new('RGBA', (big, big))
        d = ImageDraw.Draw(c)
        for layer in range(3):
            tone = .62 + .2 * layer

            def shoot(x, y, a, length, width, deep):
                pts = [(x, y)]
                for _ in range(9):
                    a += rng.normal(0, .09)
                    x, y = x + np.sin(a) * length / 9, y - np.cos(a) * length / 9
                    pts.append((x, y))
                    if deep < 2 and rng.random() < .75:
                        shoot(x, y, a + rng.choice((-1, 1)) * rng.uniform(.35, .85), length * rng.uniform(.35, .55), width * .6, deep + 1)
                d.line(pts, fill=tuple(int(v * tone) for v in (142, 152, 74)) + (255,), width=max(3, int(width)), joint='curve')
                if not deep:
                    return
                for (px, py), (qx, qy) in zip(pts, pts[1:]):
                    for _ in range(7):
                        t, w, r = rng.random(), rng.normal(0, 15), rng.uniform(6, 13)
                        X, Y = px + (qx - px) * t + w, py + (qy - py) * t + rng.normal(0, 15)
                        lit = tone * rng.uniform(.75, 1.3)
                        d.ellipse([X - r, Y - r * .6, X + r, Y + r * .6], fill=tuple(int(min(255, v * lit)) for v in (150, 168, 72)) + (255,))
            for _ in range(3):
                shoot(big * (.5 + rng.normal(0, .02)), big * .97, rng.normal((layer - 1) * .3, .3), big * rng.uniform(.6, .8), 11, 0)
        im.paste(c.resize((CELL, CELL), Image.LANCZOS), (i % 2 * CELL, i // 2 * CELL))
    d = np.asarray(im).astype(float)
    for y in (0, CELL):                                         # keep the rim of each picture clear
        for x in (0, CELL):
            for s in (np.s_[y:y + 6, x:x + CELL], np.s_[y + CELL - 6:y + CELL, x:x + CELL], np.s_[y:y + CELL, x:x + 6], np.s_[y:y + CELL, x + CELL - 6:x + CELL]):
                d[(*s, 3)] = 0
    a = d[..., 3:] / 255
    flat = (d[..., :3] * a).sum((0, 1)) / a.sum()               # small mips must not pick up black from the empty area
    d[..., :3] = d[..., :3] * a + flat * (1 - a)
    Image.fromarray(np.uint8(np.clip(d, 0, 255))).save(OUT / 'leaf-paloverde.webp', quality=82, method=6, exact=True)
    print('coverage', a.mean().round(2))


RIBS = 14
def saguaro_skin():
    """One rib across and a metre up: waxy green, darker in the pleat, with a row of pale spines along the crest."""
    n = 256
    y, x = np.mgrid[0:n, 0:n] / n
    crest = np.abs(x - .5) * 2                                  # 0 on the crest, 1 in the pleat
    mottle = nd.gaussian_filter(rng.normal(0, 1, (n, n)), 9, mode='wrap') * 14
    rgb = np.array([134, 156, 100])[None, None] * (1.12 - .55 * crest[..., None] ** 1.6) + mottle[..., None] * [5, 5, 3.5]
    im = Image.fromarray(np.uint8(np.clip(rgb, 0, 255))).resize((n * 3, n * 3))
    d = ImageDraw.Draw(im)
    for k in range(18):                                         # a cluster every five or six centimetres
        cy = (k + .5) * n * 3 / 18
        d.ellipse([n * 1.5 - 26, cy - 9, n * 1.5 + 26, cy + 9], fill=(120, 108, 82))
        for _ in range(15):
            a, r = rng.uniform(0, 6.28), rng.uniform(60, 180)
            d.line([(n * 1.5, cy), (n * 1.5 + np.cos(a) * r, cy + np.sin(a) * r * .16)], fill=tuple(int(v) for v in np.array([206, 196, 166]) * rng.uniform(.75, 1.1)), width=5)
    im.resize((n, n), Image.LANCZOS).save(OUT / 'skin-saguaro.webp', quality=84, method=6)


def tube(points, radii, sides, ribs=0, along0=0.0, cap=False):
    """A tapering tube along a path; with `ribs`, pleated like a cactus."""
    points = np.array(points, float)
    along = along0 + np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))])
    P, N, U, A, I = [], [], [], [], []
    a = None
    for i, (p, r) in enumerate(zip(points, radii)):
        t = points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]
        t /= np.linalg.norm(t)
        a = np.cross(t, [.3, .1, 1]) if a is None else a - t * (a @ t)   # carried along, so the pleats do not twist
        a /= np.linalg.norm(a); b = np.cross(t, a)
        slope = (radii[max(i - 1, 0)] - radii[min(i + 1, len(radii) - 1)]) / max(.02, np.linalg.norm(points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]))
        for k in range(sides + 1):
            w = k / sides * 2 * np.pi
            out = a * np.cos(w) + b * np.sin(w)
            deep = .5 + .5 * np.cos(w * ribs) if ribs else 0      # 1 in the pleat
            n = out + t * np.clip(slope, 0, 3)
            if ribs: n = n + (b * np.cos(w) - a * np.sin(w)) * .55 * -np.sin(w * ribs)
            P.append(p + out * r * (1 - .13 * deep)); N.append(n / np.linalg.norm(n)); A.append(1 - .45 * deep if ribs else .8)
            U.append([k / sides * (ribs or 1), along[i] / (1.0 if ribs else 1.2)])
        if i:
            q, s = (i - 1) * (sides + 1), sides + 1
            for k in range(sides):
                I += [q + k, q + k + s, q + k + 1, q + k + 1, q + k + s, q + k + s + 1]
    return np.array(P), np.array(N), np.array(U), np.array(A), np.array(I)


blob, meta = bytearray(), []


def store(a):
    at = len(blob)
    blob.extend(np.ascontiguousarray(a).tobytes())
    while len(blob) % 4:
        blob.append(0)
    return dict(offset=at, length=int(a.size))


def bark(parts):
    P, N, U, A, I, n = [], [], [], [], [], 0
    for p, q, u, a, i in parts:
        P.append(p); N.append(q); U.append(u); A.append(a); I.append(i + n); n += len(p)
    P, N, U, A, I = map(np.concatenate, (P, N, U, A, I))
    assert n < 65536
    return dict(count=n, wide=False, position=store(np.round(P * 1000).astype('<i2')), normal=store(np.round(N * 127).astype('i1')), uv=store(U.astype('<f4')),
                ao=store(np.round(np.clip(A, 0, 1) * 255).astype('u1')), index=store(I.astype('<u2'))), len(I) // 3


def sprays(c, up, side, size, cell, ao):
    rec = np.zeros(len(c), dtype=[('c', '<i2', 3), ('u', 'i1', 3), ('s', 'i1', 3), ('size', 'u1'), ('cell', 'u1'), ('ao', 'u1'), ('pad', 'u1')])
    rec['c'], rec['u'], rec['s'] = np.round(c * 1000), np.round(up * 127), np.round(side * 127)
    rec['size'], rec['cell'], rec['ao'] = np.round(np.broadcast_to(size, len(c)) * 100), cell, np.round(np.clip(ao, 0, 1) * 255)
    at = len(blob); blob.extend(rec.tobytes())
    return dict(offset=at, length=len(c))


def unit(v): return v / np.maximum(1e-6, np.linalg.norm(v, axis=-1, keepdims=True))


def tree(name, height, radius, stems, count, size, low, extra, trunk=.13):
    """Several leaning stems from the ground that fork again and again into a wide, flat-bottomed crown."""
    parts, tips = [], []

    def grow(p, d, length, r, deep):
        pts, rs = [p], [r]
        for i in range(4):
            d = unit(d + rng.normal(0, .13, 3) + [0, .05, 0])
            p = p + d * length / 4
            pts.append(p); rs.append(r * (1 - .1 * (i + 1)))
        parts.append(tube(pts, rs, 9 if deep == 0 else 6 if deep == 1 else 4))
        if deep == 3: tips.append(p); return
        for k in range(3 if deep else 4):
            a = rng.uniform(0, 2 * np.pi)
            grow(p, unit(d * .8 + np.array([np.cos(a), rng.uniform(-.1, .45), np.sin(a)]) * .75), length * rng.uniform(.6, .85), rs[-1] * .66, deep + 1)
        if deep: tips.append(p)
    for k in range(stems):
        a = 2 * np.pi * k / stems + rng.uniform(-.4, .4)
        grow(np.array([np.cos(a) * .1, -.15, np.sin(a) * .1]), unit(np.array([np.cos(a) * .55, 1, np.sin(a) * .55])), height * .26, trunk * rng.uniform(.8, 1.1), 0)
    tips = np.array(tips)
    # Fit the branches to the size wanted, foliage included.
    fit = np.array([radius * .9 / np.percentile(np.hypot(tips[:, 0], tips[:, 2]), 90), height * .92 / tips[:, 1].max(), 0]); fit[2] = fit[0]
    parts = [(p * np.where(p[:, 1:2] < 0, 1, 1) * fit, unit(n / fit), u, a, i) for p, n, u, a, i in parts]
    tips *= fit
    own = rng.integers(len(tips), size=count)
    c = tips[own] + rng.normal(0, 1, (count, 3)) * radius * [.13, .08, .13]
    c[:, 1] = np.clip(c[:, 1], low, height - size * .35)
    lo = np.percentile(c[:, 1], 2)
    mid, r90 = np.array([0, (lo + height) / 2, 0]), np.percentile(np.hypot(c[:, 0], c[:, 2]), 90)
    rel = (c - mid) / [r90, (height - lo) / 2, r90]
    up = unit(unit(rel) + rng.normal(0, .55, (count, 3)) + [0, .1, 0])
    side = unit(np.cross(up, rng.normal(0, .8, (count, 3)) + [0, .8, 0]))
    ao = np.clip(.45 + .42 * np.clip(np.linalg.norm(rel, axis=1), 0, 1) ** 1.5 + .16 * rel[:, 1] + rng.normal(0, .08, count), .3, 1)
    b, tris = bark(parts)
    leaves = sprays(c, up, side, size * rng.uniform(.65, 1.25, count), rng.integers(4, size=count), ao)
    meta.append(dict(id=name, height=height, bark=b, sprays=leaves, crown=[round(float(v), 2) for v in (mid[1], r90, (height - lo) / 2)], **extra))
    print(name, 'tris', tris + count * 2, 'canopy from', round(float(lo), 2), 'radius', round(float(r90), 2))


def saguaro(name, height, r, arms):
    """A pleated column, thickest above the waist, with arms that go out and turn up. `arms`: height, direction, reach, length."""
    def column(length, r, base):
        ys = np.concatenate([np.linspace(0, length - r * 1.1, 9), length - r * 1.1 + r * 1.1 * np.array([.35, .62, .82, .94, 1])])
        body = r * np.interp(ys / length, [0, .12, .5, .8, 1], [base, .9, 1.04, .96, .9])
        dome = np.sqrt(np.clip(1 - np.clip((ys - (length - r * 1.1)) / (r * 1.1), 0, 1) ** 2, .0004, 1))
        return ys, body * dome
    ys, rs = column(height + .15, r, .8)
    parts = [tube(np.c_[0 * ys, ys - .15, 0 * ys], rs, RIBS * 3, RIBS)]
    for y, turn, reach, length in arms:
        d, ar = np.array([np.cos(turn), 0, np.sin(turn)]), r * .72
        elbow = [np.array([0, y, 0]) + d * (r * .4), np.array([0, y, 0]) + d * (r + reach * .3), *(np.array([0, y + reach * .55 * (1 - np.cos(q)), 0]) + d * (r + reach * (.45 + .55 * np.sin(q))) for q in np.linspace(.3, np.pi / 2, 5))]
        ys, rs = column(length, ar, 1)
        path = elbow + [elbow[-1] + [0, v, 0] for v in ys[1:]]
        parts.append(tube(path, [ar * .62, ar * .8, ar * .9, ar * .95, ar, ar, ar, *rs[1:]], (RIBS - 4) * 2, RIBS - 4))
    b, tris = bark(parts)
    wide = max([r] + [r * 2 + a[2] for a in arms])
    hidden = sprays(np.array([[0, height * .5, 0]]), np.array([[0, 1., 0]]), np.array([[1., 0, 0]]), .02, np.array([0]), np.array([1.]))  # it has no leaves, but a model must
    meta.append(dict(id=name, kind='locust', skin='skin-saguaro', leaf='leaf-paloverde', height=height, bark=b, sprays=hidden, crown=[height / 2, round(wide, 2), height / 2]))
    print(name, 'tris', tris, 'radius', round(wide, 2))


def ocotillo(name, height, wands):
    """Thorny canes that fan out of one root, sleeved in small leaves, with a red flame of flowers at some tips."""
    parts, c, up = [], [], []
    for k in range(wands):
        a, lean = rng.uniform(0, 2 * np.pi), rng.uniform(.12, .62)
        d, long = np.array([np.cos(a), 0, np.sin(a)]), height * rng.uniform(.72, 1)
        t = np.linspace(0, 1, 7)
        path = np.array([d * (.06 + long * lean * (v ** .85) * .8) + [0, long * v * (1 - .12 * lean * v) - .05, 0] for v in t]) + rng.normal(0, .025, (7, 3)) * t[:, None]
        parts.append(tube(path, np.linspace(.03, .012, 7), 5))
        for v in rng.uniform(.12, 1, 26):
            i = min(5, int(v * 6)); p = path[i] + (path[i + 1] - path[i]) * (v * 6 - i)
            c.append(p); up.append(unit(unit(path[i + 1] - path[i]) * 1.1 + rng.normal(0, .6, 3)))
    c, up = np.array(c), np.array(up)
    top = c[:, 1].max(); side = unit(np.cross(up, rng.normal(0, 1, up.shape)))
    b, tris = bark(parts)
    leaves = sprays(c, up, side, .17 * rng.uniform(.7, 1.3, len(c)), rng.integers(4, size=len(c)), rng.uniform(.6, 1, len(c)))
    r90 = np.percentile(np.hypot(c[:, 0], c[:, 2]), 90)
    meta.append(dict(id=name, kind='locust', leaf='leaf-paloverde', tint=[.62, .74, .5], barkTint=[.95, .95, .8], height=height, bark=b, sprays=leaves, crown=[height / 2, round(float(r90), 2), height / 2]))
    print(name, 'tris', tris + 2 * len(c), 'top', top.round(2), 'radius', round(float(r90), 2))


paloverde_sprays()
saguaro_skin()
GREEN = dict(kind='locust', leaf='leaf-paloverde', tint=[.72, .78, .56], barkTint=[1.05, 1.35, .62])
tree('paloverde-a', 6.0, 3.6, 4, 3000, .62, 1.3, GREEN)
tree('paloverde-b', 4.6, 3.0, 5, 2300, .56, .8, GREEN, .1)
DARK = dict(kind='locust', tint=[.6, .66, .42], barkTint=[.62, .58, .54])
tree('mesquite-a', 6.5, 4.2, 3, 3000, .62, 1.7, DARK, .2)
tree('mesquite-b', 8.5, 4.4, 2, 3300, .66, 2.4, DARK, .24)
saguaro('saguaro-a', 6.5, .27, [(2.3, .4, .42, 2.2), (2.9, 3.4, .4, 1.6)])
saguaro('saguaro-b', 4.5, .23, [])
saguaro('saguaro-c', 7.5, .3, [(2.4, 0, .5, 3.0), (2.9, 2.2, .45, 2.1), (3.3, 4.1, .42, 2.6), (3.9, 5.4, .35, .9)])
ocotillo('ocotillo', 3.4, 17)
(OUT / 'trees-sonoran.json').write_text(json.dumps(meta, separators=(',', ':')))
(OUT / 'trees-sonoran.b64.txt').write_text(base64.b64encode(blob).decode())
print('bytes', len(blob))
